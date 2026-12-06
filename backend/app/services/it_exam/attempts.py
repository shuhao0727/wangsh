"""信息技术会考 — 单题判分、上传阅卷、交卷汇总、逐题复盘与个人错题记录"""

import copy
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.it.exam import ItExamAttempt, ItExamQuestion, ItExamStudentMastery
from app.schemas.it.exam import SubmitAttemptRequest
from app.services.it_exam.attempt_merge import (
    apply_mastery_counts,
    build_attempt_detail_payload,
    build_student_records_payload,
    build_submit_summary,
    can_reuse_cached_grade,
    ensure_interaction_not_stale,
    is_office_parse_error,
    merge_submit_answers,
    resolve_prev_mastery_state,
)
from app.services.it_exam.draft_versioning import (
    bump_confirmed_meta,
    compute_authoritative_elapsed,
    get_draft_meta,
    get_draft_revision,
    is_mock_expired,
    resolve_mock_duration_minutes,
)
from app.services.it_exam.grading import (
    grade_choice_question,
    grade_comprehensive_question,
    grade_python_question,
    grade_uploaded_office_file,
)
from app.services.it_exam.serializers import (
    build_mock_blind_office_receipt,
    ensure_exam_enabled,
    extract_snapshot_question_ids,
    get_active_grading_agent_id,
    load_attempt_questions,
    strip_internal_grade_fields,
)

MOCK_SUBMIT_GRACE_SECONDS = 0
_merge_submit_answers = merge_submit_answers


async def _insert_student_mastery(
    db: AsyncSession,
    user_id: int,
    question: Any,
    earned: int,
    max_sc: int,
    is_corr: bool,
    feedback: str,
    now: datetime,
) -> bool:
    if await db.get(ItExamQuestion, question.id) is None:
        return True
    try:
        async with db.begin_nested():
            db.add(
                ItExamStudentMastery(
                    user_id=user_id,
                    question_id=question.id,
                    knowledge_tag=question.knowledge_tag,
                    section_type=question.section_type,
                    attempt_count=1,
                    correct_count=1 if is_corr else 0,
                    wrong_count=0 if is_corr else 1,
                    last_score=earned,
                    max_score=max_sc,
                    is_wrong_book=not is_corr,
                    last_feedback=feedback,
                    last_practiced_at=now,
                )
            )
            await db.flush()
        return True
    except IntegrityError:
        return False


async def _update_student_mastery(
    db: AsyncSession,
    user_id: int,
    question: Any,
    grade_res: dict,
    *,
    prev_state: Optional[dict] = None,
) -> dict:
    earned = int(grade_res.get("earned_score", 0))
    max_sc = int(grade_res.get("max_score", question.score))
    is_corr = bool(grade_res.get("is_correct", earned >= max_sc))
    feedback = str(grade_res.get("feedback") or "")[:500]
    new_state = {"is_correct": is_corr, "earned_score": earned}
    stmt = (
        select(ItExamStudentMastery)
        .where(ItExamStudentMastery.user_id == user_id, ItExamStudentMastery.question_id == question.id)
        .with_for_update()
    )
    m = await db.scalar(stmt)
    now = datetime.now(timezone.utc)
    if not m:
        if await _insert_student_mastery(db, user_id, question, earned, max_sc, is_corr, feedback, now):
            return new_state
        m = await db.scalar(stmt)
        if not m:
            return new_state

    apply_mastery_counts(m, is_corr, prev_state)
    m.is_wrong_book = not is_corr
    m.last_score = earned
    m.max_score = max_sc
    m.last_feedback = feedback
    m.last_practiced_at = now
    return new_state


async def _validate_attempt_for_interaction(
    db: AsyncSession, user_id: int, question_id: int, attempt_id: Optional[int], allow_mock_in_progress: bool
) -> Optional[ItExamAttempt]:
    if attempt_id is not None:
        attempt = await db.scalar(
            select(ItExamAttempt).where(ItExamAttempt.id == attempt_id, ItExamAttempt.user_id == user_id)
        )
        if not attempt:
            raise HTTPException(status_code=404, detail="未找到对应的答卷会话")
        if attempt.status != "in_progress":
            raise HTTPException(status_code=400, detail="该答卷已结束，不可继续作答或覆盖")
        if question_id not in extract_snapshot_question_ids(attempt.questions_snapshot_json):
            raise HTTPException(status_code=400, detail="该题目不属于当前答卷会话")
        if not allow_mock_in_progress and attempt.mode in ("mock_random", "mock_paper"):
            raise HTTPException(status_code=403, detail="模拟考试进行中禁止单题验答与提前查看答案")
        return attempt

    if not allow_mock_in_progress:
        recent_mock = await db.scalar(
            select(ItExamAttempt)
            .where(
                ItExamAttempt.user_id == user_id,
                ItExamAttempt.status == "in_progress",
                ItExamAttempt.mode.in_(["mock_random", "mock_paper"]),
            )
            .order_by(ItExamAttempt.id.desc())
            .limit(1)
        )
        if recent_mock and question_id in extract_snapshot_question_ids(recent_mock.questions_snapshot_json):
            raise HTTPException(status_code=403, detail="模拟考试进行中禁止单题验答与提前查看答案")
    return None


async def _reload_interaction_attempt(
    db: AsyncSession, attempt_id: int, user_id: int, interaction_kind: str
) -> ItExamAttempt:
    fresh = await db.scalar(
        select(ItExamAttempt)
        .where(ItExamAttempt.id == attempt_id, ItExamAttempt.user_id == user_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if not fresh or fresh.status != "in_progress":
        raise HTTPException(status_code=400, detail="该答卷已结束，不可继续作答或覆盖")
    if interaction_kind == "office" and await auto_settle_expired_mock_if_needed(db, fresh, user_id) is not None:
        raise HTTPException(
            status_code=400,
            detail="模考已超过规定时长，系统已按截止前暂存进度自动交卷结算，无法继续上传文件",
        )
    return fresh


async def _record_attempt_interaction(
    db: AsyncSession,
    attempt: Optional[ItExamAttempt],
    user_id: int,
    q: ItExamQuestion,
    submitted_payload: Any,
    res: dict,
    record_mastery: bool,
    interaction_kind: str = "check",
    *,
    base_revision: Optional[int] = None,
    client_seq: Optional[int] = None,
    client_session_id: Optional[str] = None,
    snapshot_revision: Optional[int] = None,
) -> tuple[Optional[int], bool]:
    if attempt is None:
        if record_mastery:
            await _update_student_mastery(db, user_id, q, res)
        return None, False
    fresh_attempt = await _reload_interaction_attempt(db, attempt.id, user_id, interaction_kind)
    qid_str = str(q.id)
    ensure_interaction_not_stale(
        fresh_attempt,
        qid_str,
        base_revision=base_revision,
        client_seq=client_seq,
        client_session_id=client_session_id,
        snapshot_revision=snapshot_revision,
    )
    ans_data = dict(
        fresh_attempt.answers_json or {"submitted_answers": {}, "graded_items": {}, "mastery_recorded_ids": []}
    )
    sub_map = dict(ans_data.get("submitted_answers") or {})
    grd_map = dict(ans_data.get("graded_items") or {})
    recorded = list(ans_data.get("mastery_recorded_ids") or [])
    states = dict(ans_data.get("mastery_recorded_states") or {})
    if record_mastery:
        prev_state = resolve_prev_mastery_state(qid_str, set(recorded), states, grd_map.get(qid_str))
        states[qid_str] = await _update_student_mastery(db, user_id, q, res, prev_state=prev_state)
        if qid_str not in recorded:
            recorded.append(qid_str)
    sub_map[qid_str] = submitted_payload
    grd_map[qid_str] = res
    duration_mins = await resolve_mock_duration_minutes(db, fresh_attempt, ans_data)
    next_rev = bump_confirmed_meta(
        fresh_attempt,
        ans_data,
        qid_str,
        interaction_kind,
        duration_mins,
        base_revision=base_revision,
        client_seq=client_seq,
        client_session_id=client_session_id,
    )
    ans_data.update(
        {
            "submitted_answers": sub_map,
            "graded_items": grd_map,
            "mastery_recorded_ids": recorded,
            "mastery_recorded_states": states,
        }
    )
    fresh_attempt.answers_json = ans_data
    return next_rev, False


async def _resolve_interaction_question(
    db: AsyncSession, attempt: Optional[ItExamAttempt], question_id: int
) -> Optional[Any]:
    if attempt is not None:
        _, by_id = await load_attempt_questions(db, attempt.questions_snapshot_json)
        if question_id in by_id:
            return by_id[question_id]
    q = await db.get(ItExamQuestion, question_id)
    return q if (q and q.is_active) else None


async def check_single_question(
    db: AsyncSession,
    user_id: int,
    question_id: int,
    answer: Any,
    attempt_id: Optional[int] = None,
    base_revision: Optional[int] = None,
    client_seq: Optional[int] = None,
    client_session_id: Optional[str] = None,
) -> dict:
    """单题即时验证、计分与讲解（仅限专项练习模式；模拟考试考中严禁提前看答案）"""
    await ensure_exam_enabled(db)
    attempt = await _validate_attempt_for_interaction(db, user_id, question_id, attempt_id, False)
    snapshot_rev: Optional[int] = None
    if attempt is not None:
        snapshot_rev = get_draft_revision(attempt.answers_json)
        ensure_interaction_not_stale(
            attempt,
            str(question_id),
            base_revision=base_revision,
            client_seq=client_seq,
            client_session_id=client_session_id,
        )
    q = await _resolve_interaction_question(db, attempt, question_id)
    if not q:
        raise HTTPException(status_code=404, detail="题目不存在")
    agent_id = await get_active_grading_agent_id(db)
    if q.section_type == "choice":
        res = grade_choice_question(q, answer)
    elif q.question_type == "op_python":
        res = await grade_python_question(db, q, answer, agent_id=agent_id)
    elif q.section_type == "comprehensive":
        res = await grade_comprehensive_question(db, q, answer, agent_id=agent_id)
    else:
        raise HTTPException(status_code=400, detail="Excel/Access 操作题请通过上传作答文件接口判分")

    cached_res = {**res, "_graded_answer": copy.deepcopy(answer)}
    new_rev, stale_base_rev = await _record_attempt_interaction(
        db,
        attempt,
        user_id,
        q,
        answer,
        cached_res,
        True,
        "check",
        base_revision=base_revision,
        client_seq=client_seq,
        client_session_id=client_session_id,
        snapshot_revision=snapshot_rev,
    )
    await db.commit()
    out = strip_internal_grade_fields(res)
    if new_rev is not None:
        return {**out, "draft_revision": new_rev, "stale_base_revision": stale_base_rev}
    return out


async def grade_office_upload(
    db: AsyncSession,
    user_id: int,
    question_id: int,
    filename: str,
    file_bytes: bytes,
    attempt_id: Optional[int] = None,
    base_revision: Optional[int] = None,
    client_seq: Optional[int] = None,
    client_session_id: Optional[str] = None,
) -> dict:
    """对学生上传的 Excel / Access 文件在内存中即判即焚；模拟考试未交卷时隐藏得分与解析"""
    await ensure_exam_enabled(db)
    attempt = await _validate_attempt_for_interaction(db, user_id, question_id, attempt_id, True)
    if attempt is not None and await auto_settle_expired_mock_if_needed(db, attempt, user_id) is not None:
        raise HTTPException(
            status_code=400,
            detail="模考已超过规定时长，系统已按截止前暂存进度自动交卷结算，无法继续上传文件",
        )
    snapshot_rev: Optional[int] = None
    if attempt is not None:
        snapshot_rev = get_draft_revision(attempt.answers_json)
        ensure_interaction_not_stale(
            attempt,
            str(question_id),
            base_revision=base_revision,
            client_seq=client_seq,
            client_session_id=client_session_id,
        )
    q = await _resolve_interaction_question(db, attempt, question_id)
    if not q or q.question_type not in ("op_excel", "op_access"):
        raise HTTPException(status_code=404, detail="未找到对应的 Excel/Access 操作题")
    agent_id = await get_active_grading_agent_id(db)
    res = await grade_uploaded_office_file(db, question=q, filename=filename, file_bytes=file_bytes, agent_id=agent_id)
    if is_office_parse_error(res):
        raise HTTPException(
            status_code=400,
            detail=str(res.get("feedback") or "无法解析上传的操作题文件，原有有效作答未被覆盖。"),
        )

    is_mock_blind = bool(attempt and attempt.mode in ("mock_random", "mock_paper"))
    payload = {"uploaded_filename": filename, "file_retained": False, "graded": True}
    new_rev, stale_base_rev = await _record_attempt_interaction(
        db,
        attempt,
        user_id,
        q,
        payload,
        res,
        not is_mock_blind,
        "office",
        base_revision=base_revision,
        client_seq=client_seq,
        client_session_id=client_session_id,
        snapshot_revision=snapshot_rev,
    )
    await db.commit()
    out = build_mock_blind_office_receipt(q, filename) if is_mock_blind else strip_internal_grade_fields(res)
    if new_rev is not None:
        return {**out, "draft_revision": new_rev, "stale_base_revision": stale_base_rev}
    return out


async def _grade_fresh_question(db: AsyncSession, q: Any, stu_ans: Any, agent_id: Optional[int]) -> dict:
    if q.section_type == "choice":
        return grade_choice_question(q, stu_ans)
    if q.question_type == "op_python":
        return await grade_python_question(db, q, stu_ans, agent_id=agent_id)
    if q.section_type == "comprehensive":
        return await grade_comprehensive_question(db, q, stu_ans, agent_id=agent_id)
    return {
        "question_id": q.id,
        "section_type": "operation",
        "question_type": q.question_type,
        "earned_score": 0,
        "max_score": q.score,
        "is_correct": False,
        "step_results": [],
        "feedback": "未上传作答后的操作题文件。",
        "analysis_md": q.analysis_md or "",
        "knowledge_tag": q.knowledge_tag,
    }


async def _grade_one_for_submit(
    db: AsyncSession,
    user_id: int,
    q: Any,
    stu_ans: Any,
    cached_graded: dict[str, dict],
    mastery_recorded_ids: set[str],
    mastery_states: dict[str, dict],
    agent_id: Optional[int],
) -> dict:
    qid_str = str(q.id)
    cached_entry = cached_graded.get(qid_str)
    reused = can_reuse_cached_grade(q, stu_ans, cached_entry)
    g_res = strip_internal_grade_fields(cached_entry) if reused else await _grade_fresh_question(db, q, stu_ans, agent_id)
    prev_state = resolve_prev_mastery_state(qid_str, mastery_recorded_ids, mastery_states, cached_entry)
    cur_earned = int(g_res.get("earned_score", 0))
    cur_corr = bool(g_res.get("is_correct", cur_earned >= int(g_res.get("max_score", q.score))))
    needs_sync = prev_state is None or prev_state.get("earned_score") != cur_earned or bool(prev_state.get("is_correct")) != cur_corr
    if needs_sync:
        mastery_states[qid_str] = await _update_student_mastery(db, user_id, q, g_res, prev_state=prev_state)
        mastery_recorded_ids.add(qid_str)
    return g_res


async def _grade_all_for_submit(
    db: AsyncSession,
    user_id: int,
    q_ids: list[int],
    by_id: dict[int, ItExamQuestion],
    submitted_map: dict[str, Any],
    cached_graded: dict[str, dict],
    recorded: set[str],
    mastery_states: dict[str, dict],
    agent_id: Optional[int],
) -> tuple[list[dict], int, dict[str, dict[str, int]], dict[str, int]]:
    graded_list: list[dict] = []
    earned_sum = 0
    sec_breakdown = {k: {"earned": 0, "total": 0} for k in ("choice", "operation", "comprehensive")}
    weak_tags: dict[str, int] = {}
    for qid in q_ids:
        q = by_id.get(qid)
        if not q:
            continue
        qid_str = str(qid)
        g_res = await _grade_one_for_submit(
            db, user_id, q, submitted_map.get(qid_str), cached_graded, recorded, mastery_states, agent_id
        )
        cached_graded[qid_str] = g_res
        graded_list.append(g_res)
        sc_e, sc_m = int(g_res.get("earned_score", 0)), int(g_res.get("max_score", q.score))
        earned_sum += sc_e
        if q.section_type in sec_breakdown:
            sec_breakdown[q.section_type]["earned"] += sc_e
            sec_breakdown[q.section_type]["total"] += sc_m
        if sc_e < sc_m and q.knowledge_tag:
            mod = q.knowledge_tag.split("·")[0].strip()
            weak_tags[mod] = weak_tags.get(mod, 0) + (sc_m - sc_e)
    return graded_list, earned_sum, sec_breakdown, weak_tags


async def _load_submittable_attempt(db: AsyncSession, user_id: int, attempt_id: int) -> ItExamAttempt:
    attempt = await db.scalar(
        select(ItExamAttempt)
        .where(ItExamAttempt.id == attempt_id, ItExamAttempt.user_id == user_id)
        .with_for_update()
    )
    if not attempt:
        raise HTTPException(status_code=404, detail="未找到答题记录")
    if attempt.status != "in_progress":
        raise HTTPException(status_code=400, detail="该答卷已提交或已放弃，请勿重复交卷")
    return attempt


async def _claim_attempt_for_settlement(db: AsyncSession, attempt_id: int) -> Optional[ItExamAttempt]:
    stmt = update(ItExamAttempt).where(ItExamAttempt.id == attempt_id, ItExamAttempt.status == "in_progress").values(status="settling")
    if ((await db.execute(stmt)).rowcount or 0) == 0:
        return None
    return await db.scalar(select(ItExamAttempt).where(ItExamAttempt.id == attempt_id).execution_options(populate_existing=True))


async def _check_mock_deadline_status(
    db: AsyncSession, attempt: ItExamAttempt, ans_data: dict[str, Any], now: datetime
) -> tuple[bool, int, int]:
    duration_minutes = await resolve_mock_duration_minutes(db, attempt, ans_data)
    expired, exact_elapsed = is_mock_expired(
        attempt, duration_minutes, grace_seconds=MOCK_SUBMIT_GRACE_SECONDS, now=now
    )
    return expired, int(exact_elapsed), duration_minutes


async def _finalize_attempt_submission(
    db: AsyncSession,
    attempt: ItExamAttempt,
    user_id: int,
    ans_data: dict[str, Any],
    submitted_map: dict[str, Any],
    *,
    effective_duration: int,
    duration_minutes: int,
    now: datetime,
    auto_settled_timeout: bool = False,
) -> dict:
    q_ids, by_id = await load_attempt_questions(db, attempt.questions_snapshot_json, include_assets=False)
    cached_graded: dict[str, dict] = dict(ans_data.get("graded_items") or {})
    recorded: set[str] = {str(x) for x in (ans_data.get("mastery_recorded_ids") or [])}
    mastery_states: dict[str, dict] = dict(ans_data.get("mastery_recorded_states") or {})

    agent_id = await get_active_grading_agent_id(db)
    graded_list, earned_sum, sec_breakdown, weak_tags = await _grade_all_for_submit(
        db, user_id, q_ids, by_id, submitted_map, cached_graded, recorded, mastery_states, agent_id
    )
    clean_graded = {k: strip_internal_grade_fields(v) for k, v in cached_graded.items()}
    clean_list = [strip_internal_grade_fields(item) for item in graded_list]

    summary = build_submit_summary(earned_sum, attempt.total_score, weak_tags)
    if auto_settled_timeout:
        summary = f"【已超时自动按截止前云端草稿结算】{summary}"
    attempt.status = "submitted"
    attempt.earned_score = earned_sum
    attempt.duration_seconds = effective_duration
    attempt.submitted_at = now
    attempt.ai_summary = summary
    attempt.answers_json = {
        "submitted_answers": submitted_map,
        "graded_items": clean_graded,
        "mastery_recorded_ids": sorted(recorded),
        "mastery_recorded_states": mastery_states,
        "section_breakdown": sec_breakdown,
        "_meta": ans_data.get("_meta") or {"duration_minutes": duration_minutes},
    }
    await db.commit()
    return {
        "attempt_id": attempt.id,
        "title": attempt.title,
        "mode": attempt.mode,
        "status": attempt.status,
        "earned_score": attempt.earned_score,
        "total_score": attempt.total_score,
        "duration_seconds": attempt.duration_seconds,
        "ai_summary": attempt.ai_summary,
        "section_breakdown": sec_breakdown,
        "graded_items": clean_list,
        "submitted_answers": submitted_map,
        "auto_settled_timeout": auto_settled_timeout,
    }


async def auto_settle_expired_mock_if_needed(
    db: AsyncSession, attempt: ItExamAttempt, user_id: int, now: Optional[datetime] = None
) -> Optional[dict]:
    """若模拟考已超时且仍为进行中，原子认领并仅依据截止前已保存草稿自动判分结算一次"""
    if attempt.status != "in_progress" or attempt.mode not in ("mock_random", "mock_paper"):
        return None
    curr = now or datetime.now(timezone.utc)
    ans_data = dict(attempt.answers_json or {"submitted_answers": {}, "graded_items": {}, "mastery_recorded_ids": []})
    expired, _, duration_minutes = await _check_mock_deadline_status(db, attempt, ans_data, curr)
    if not expired:
        return None
    claimed = await _claim_attempt_for_settlement(db, attempt.id)
    if claimed is None:
        fresh = await db.scalar(
            select(ItExamAttempt).where(ItExamAttempt.id == attempt.id).execution_options(populate_existing=True)
        )
        return {"attempt_id": attempt.id, "status": fresh.status if fresh else "submitted", "already_settled": True}
    fresh_ans = dict(claimed.answers_json or {"submitted_answers": {}, "graded_items": {}, "mastery_recorded_ids": []})
    persisted_map: dict[str, Any] = dict(fresh_ans.get("submitted_answers") or {})
    return await _finalize_attempt_submission(
        db, claimed, user_id, fresh_ans, persisted_map,
        effective_duration=duration_minutes * 60, duration_minutes=duration_minutes,
        now=curr, auto_settled_timeout=True,
    )


async def submit_attempt(db: AsyncSession, user_id: int, attempt_id: int, req: SubmitAttemptRequest) -> dict:
    """整卷/整组提交判分，原子防并发重复结算（超时模考按截止前草稿自动结算）"""
    await ensure_exam_enabled(db)
    attempt = await _load_submittable_attempt(db, user_id, attempt_id)
    claimed = await _claim_attempt_for_settlement(db, attempt.id)
    if claimed is None:
        raise HTTPException(status_code=400, detail="该答卷已提交或已放弃，请勿重复交卷")
    ans_data = dict(claimed.answers_json or {"submitted_answers": {}, "graded_items": {}, "mastery_recorded_ids": []})
    now = datetime.now(timezone.utc)
    expired, _server_elapsed, duration_minutes = await _check_mock_deadline_status(db, claimed, ans_data, now)
    prev_map: dict[str, Any] = dict(ans_data.get("submitted_answers") or {})
    if expired:
        return await _finalize_attempt_submission(
            db, claimed, user_id, ans_data, prev_map,
            effective_duration=duration_minutes * 60, duration_minutes=duration_minutes,
            now=now, auto_settled_timeout=True,
        )
    submitted_map = merge_submit_answers(
        prev_map,
        req.answers or {},
        meta=get_draft_meta(ans_data),
        grd_map=dict(ans_data.get("graded_items") or {}),
        base_revision=req.base_revision,
        client_seq=req.client_seq,
        client_session_id=req.client_session_id,
    )
    eff_duration = compute_authoritative_elapsed(
        claimed, duration_minutes, client_duration_seconds=req.duration_seconds, now=now
    )
    return await _finalize_attempt_submission(
        db, claimed, user_id, ans_data, submitted_map,
        effective_duration=eff_duration, duration_minutes=duration_minutes,
        now=now, auto_settled_timeout=False,
    )


async def _ensure_attempt_reviewable(db: AsyncSession, attempt: Optional[ItExamAttempt], user_id: int, is_staff: bool) -> ItExamAttempt:
    if not attempt or (not is_staff and attempt.user_id != user_id):
        raise HTTPException(status_code=404, detail="未找到答卷记录")
    if attempt.status == "abandoned":
        raise HTTPException(status_code=400, detail="该答卷已放弃，无法复盘")
    if attempt.status == "in_progress" and await auto_settle_expired_mock_if_needed(db, attempt, attempt.user_id) is not None:
        await db.refresh(attempt)
    if attempt.status != "submitted":
        raise HTTPException(status_code=400, detail="仅支持复盘已交卷的答卷记录")
    return attempt


async def get_attempt_detail(
    db: AsyncSession, attempt_id: int, user_id: int, is_staff: bool = False
) -> dict:
    """获取单次已交卷答卷的完整逐题复盘详情（含原题、学生作答、标准答案、得分与解析）"""
    if not is_staff:
        await ensure_exam_enabled(db)
    attempt = await _ensure_attempt_reviewable(db, await db.get(ItExamAttempt, attempt_id), user_id, is_staff)
    q_ids, by_id = await load_attempt_questions(db, attempt.questions_snapshot_json, include_assets=False)
    return build_attempt_detail_payload(attempt, q_ids, by_id)


async def resolve_wrong_book_item(db: AsyncSession, user_id: int, question_id: int) -> dict:
    """将指定错题标记为已掌握，移出个人错题本"""
    await ensure_exam_enabled(db)
    m = await db.scalar(
        select(ItExamStudentMastery).where(
            ItExamStudentMastery.user_id == user_id,
            ItExamStudentMastery.question_id == question_id,
        )
    )
    if not m:
        raise HTTPException(status_code=404, detail="未在错题本中找到该题目")
    m.is_wrong_book = False
    await db.commit()
    return {"resolved": True, "question_id": question_id}


async def get_student_records(db: AsyncSession, user_id: int) -> dict:
    """获取当前登录学生的历史答卷、知识点掌握度与错题本列表"""
    await ensure_exam_enabled(db)
    attempts = (
        await db.scalars(
            select(ItExamAttempt)
            .where(ItExamAttempt.user_id == user_id, ItExamAttempt.status == "submitted")
            .order_by(ItExamAttempt.submitted_at.desc())
            .limit(200)
        )
    ).all()

    mastery_rows = (
        await db.execute(
            select(ItExamStudentMastery, ItExamQuestion)
            .join(ItExamQuestion, ItExamStudentMastery.question_id == ItExamQuestion.id)
            .where(ItExamStudentMastery.user_id == user_id)
            .order_by(ItExamStudentMastery.last_practiced_at.desc())
        )
    ).all()

    return build_student_records_payload(attempts, mastery_rows)
