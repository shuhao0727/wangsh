"""信息技术会考 — 概览、防重抽题、判分交互、草稿续考、交卷复盘与错题本"""

import base64
from datetime import datetime, timezone
import random
from typing import Any, Optional
import zlib

from fastapi import HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.it.exam import (
    ItExamAttempt,
    ItExamKnowledgePoint,
    ItExamPaper,
    ItExamQuestion,
    ItExamStudentMastery,
)
from app.schemas.it.exam import DrawPracticeRequest, SaveDraftRequest
from app.services.it_exam.attempts import auto_settle_expired_mock_if_needed
from app.services.it_exam.draft_versioning import (
    build_draft_response,
    check_draft_staleness,
    compute_authoritative_elapsed,
    compute_remaining_seconds,
    compute_server_elapsed_float,
    get_attempt_question_writers,
    get_draft_meta,
    get_draft_revision,
    is_non_empty_answer,
    merge_draft_payload,
    resolve_mock_duration_minutes,
    resolve_protection_reason,
)
from app.services.it_exam.seed_sync import ensure_seeded
from app.services.it_exam.serializers import (
    build_mock_blind_office_receipt,
    compute_kp_question_counts,
    ensure_exam_enabled,
    load_attempt_questions,
    serialize_question_snapshot,
    strip_internal_grade_fields,
    to_public_question,
)

MOCK_REQUIRED_COUNTS = (
    ("选择题", 25),
    ("Python操作题", 2),
    ("Office操作题", 1),
    ("综合分析题", 1),
)


async def _load_bank_stats(db: AsyncSession) -> dict[str, int]:
    type_rows = (
        await db.execute(
            select(
                ItExamQuestion.section_type,
                ItExamQuestion.question_type,
                func.count(ItExamQuestion.id),
                func.sum(ItExamQuestion.appear_count),
            )
            .where(ItExamQuestion.is_active.is_(True))
            .group_by(ItExamQuestion.section_type, ItExamQuestion.question_type)
        )
    ).all()
    stats = {
        "choice": 0,
        "operation": 0,
        "op_python": 0,
        "op_excel": 0,
        "op_access": 0,
        "comprehensive": 0,
        "total_unique": 0,
        "total_raw_appearances": 0,
    }
    for sec, qtype, cnt, app_sum in type_rows:
        c = int(cnt or 0)
        stats["total_unique"] += c
        stats["total_raw_appearances"] += int(app_sum or c)
        if sec in stats:
            stats[sec] += c
        if qtype in stats:
            stats[qtype] += c
    return stats


async def _collect_active_drafts(db: AsyncSession, user_id: int) -> tuple[dict[str, dict], list[int]]:
    stmt = select(ItExamAttempt).where(ItExamAttempt.user_id == user_id, ItExamAttempt.status == "in_progress").order_by(ItExamAttempt.id.desc()).limit(200)
    in_progress = (await db.scalars(stmt)).all()
    active_by_tab, active_attempt_ids = {}, []
    for att in in_progress:
        if await auto_settle_expired_mock_if_needed(db, att, user_id) is not None:
            continue
        active_attempt_ids.append(int(att.id))
        tab_key = "mock" if att.mode in ("mock_random", "mock_paper") else att.mode
        if tab_key in active_by_tab:
            continue
        ans_json = att.answers_json if isinstance(att.answers_json, dict) else {}
        answered = sum(1 for v in (ans_json.get("submitted_answers") or {}).values() if is_non_empty_answer(v))
        mins = await resolve_mock_duration_minutes(db, att, ans_json)
        now = datetime.now(timezone.utc)
        elapsed_float = compute_server_elapsed_float(att, now)
        elapsed = compute_authoritative_elapsed(att, mins, now=now)
        active_by_tab[tab_key] = {
            "attempt_id": att.id, "mode": att.mode, "title": att.title, "paper_code": att.paper_code,
            "total_questions": len(att.questions_snapshot_json or []), "answered_count": answered,
            "duration_seconds": elapsed, "elapsed_seconds": elapsed, "duration_minutes": mins,
            "remaining_seconds": compute_remaining_seconds(mins, elapsed_float),
            "draft_revision": get_draft_revision(ans_json), "started_at": att.started_at,
        }
    return active_by_tab, active_attempt_ids


async def _fill_mock_summary(db: AsyncSession, user_id: int, summary: dict) -> None:
    mock_attempts = (
        await db.scalars(
            select(ItExamAttempt).where(
                ItExamAttempt.user_id == user_id,
                ItExamAttempt.status == "submitted",
                ItExamAttempt.mode.in_(["mock_random", "mock_paper"]),
            )
        )
    ).all()
    if mock_attempts:
        scores = [a.earned_score for a in mock_attempts]
        summary["mock_attempt_count"] = len(scores)
        summary["best_mock_score"] = max(scores)
        summary["avg_mock_score"] = round(sum(scores) / len(scores), 1)


async def _load_student_overview(db: AsyncSession, user_id: Optional[int]) -> tuple[dict, dict[str, dict], list[int]]:
    summary = {
        "practiced_questions": 0,
        "wrong_book_count": 0,
        "mock_attempt_count": 0,
        "best_mock_score": 0,
        "avg_mock_score": 0.0,
    }
    if not user_id:
        return summary, {}, []
    mastery_rows = (
        await db.scalars(select(ItExamStudentMastery).where(ItExamStudentMastery.user_id == user_id))
    ).all()
    summary["practiced_questions"] = len(mastery_rows)
    summary["wrong_book_count"] = sum(1 for m in mastery_rows if m.is_wrong_book)

    active_by_tab, active_attempt_ids = await _collect_active_drafts(db, user_id)
    await _fill_mock_summary(db, user_id, summary)
    return summary, active_by_tab, active_attempt_ids


async def get_overview(db: AsyncSession, user_id: Optional[int] = None) -> dict:
    """获取三大去重题库统计、常考知识点列表、套卷列表及当前学生个人概览"""
    await ensure_seeded(db)
    await ensure_exam_enabled(db)

    stats = await _load_bank_stats(db)
    kps = list(
        (await db.scalars(select(ItExamKnowledgePoint).order_by(ItExamKnowledgePoint.sort_order.asc()))).all()
    )
    kp_counts, kp_choice_counts = await compute_kp_question_counts(db, kps)
    papers = (await db.scalars(select(ItExamPaper).order_by(ItExamPaper.code.desc()))).all()
    student_summary, active_drafts, active_attempt_ids = await _load_student_overview(db, user_id)

    return {
        "bank_stats": stats,
        "knowledge_points": [
            {
                "id": kp.id,
                "code": kp.code,
                "module_name": kp.module_name,
                "title": kp.title,
                "category": kp.category,
                "summary_md": kp.summary_md,
                "sort_order": kp.sort_order,
                "question_count": kp_counts.get(kp.id, 0),
                "choice_count": kp_choice_counts.get(kp.id, 0),
            }
            for kp in kps
        ],
        "papers": [
            {
                "id": p.id,
                "code": p.code,
                "title": p.title,
                "year_label": p.year_label,
                "duration_minutes": p.duration_minutes,
                "total_score": p.total_score,
                "question_count": len(p.question_ids_json or []),
            }
            for p in papers
        ],
        "student_summary": student_summary,
        "active_mock_attempt": active_drafts.get("mock"),
        "active_drafts": active_drafts,
        "active_attempt_ids": active_attempt_ids,
    }


def _select_anti_duplicate(
    candidates: list[ItExamQuestion],
    mastery_map: dict[int, ItExamStudentMastery],
    count: int,
) -> list[ItExamQuestion]:
    """按『未做新题 > 历史错题 > 最早做过的题』优先级随机无重复抽题"""
    if len(candidates) <= count:
        shuffled = list(candidates)
        random.shuffle(shuffled)
        return shuffled

    tier_unseen: list[ItExamQuestion] = []
    tier_wrong: list[ItExamQuestion] = []
    tier_seen: list[tuple[float, ItExamQuestion]] = []

    for q in candidates:
        m = mastery_map.get(q.id)
        if m is None or m.attempt_count == 0:
            tier_unseen.append(q)
        elif m.is_wrong_book:
            tier_wrong.append(q)
        else:
            ts = m.last_practiced_at.timestamp() if m.last_practiced_at else 0.0
            tier_seen.append((ts, q))

    random.shuffle(tier_unseen)
    random.shuffle(tier_wrong)
    tier_seen.sort(key=lambda x: x[0])
    return (tier_unseen + tier_wrong + [q for _, q in tier_seen])[:count]


async def _pick_mock_paper(db: AsyncSession, paper_code: Optional[str]) -> tuple[list[ItExamQuestion], str, int]:
    if not paper_code:
        raise HTTPException(status_code=400, detail="请指定模拟套卷编号")
    paper = await db.scalar(select(ItExamPaper).where(ItExamPaper.code == paper_code))
    if not paper:
        raise HTTPException(status_code=404, detail=f"未找到套卷 {paper_code}")
    q_ids = paper.question_ids_json or []
    q_rows = (
        await db.scalars(
            select(ItExamQuestion).where(ItExamQuestion.id.in_(q_ids), ItExamQuestion.is_active.is_(True))
        )
    ).all()
    by_id = {q.id: q for q in q_rows}
    selected = [by_id[qid] for qid in q_ids if qid in by_id]
    if not q_ids or len(set(q_ids)) != len(q_ids) or len(selected) < len(q_ids):
        raise HTTPException(
            status_code=400,
            detail=f"套卷 {paper_code} 存在缺失或已停用题目（应有 {len(q_ids)} 题，当前仅 {len(selected)} 题），暂不可开考",
        )
    actual_score = sum(int(q.score or 0) for q in selected)
    if paper.total_score and actual_score != int(paper.total_score):
        raise HTTPException(
            status_code=400,
            detail=f"套卷 {paper_code} 实际总分（{actual_score} 分）与卷面定义总分（{paper.total_score} 分）不一致，暂不可开考",
        )
    return selected, paper.title, int(paper.duration_minutes or 45)


async def _pick_mock_random(
    db: AsyncSession, mastery_map: dict[int, ItExamStudentMastery]
) -> tuple[list[ItExamQuestion], str, int]:
    async def fetch_pool(cond: Any) -> list[ItExamQuestion]:
        return list((await db.scalars(select(ItExamQuestion).where(ItExamQuestion.is_active.is_(True), cond))).all())

    pools = [
        await fetch_pool(ItExamQuestion.section_type == "choice"),
        await fetch_pool(ItExamQuestion.question_type == "op_python"),
        await fetch_pool(ItExamQuestion.question_type.in_(["op_excel", "op_access"])),
        await fetch_pool(ItExamQuestion.section_type == "comprehensive"),
    ]
    shortages = [
        f"{label}需{need}道（当前仅{len(pool)}道）"
        for (label, need), pool in zip(MOCK_REQUIRED_COUNTS, pools)
        if len(pool) < need
    ]
    if shortages:
        raise HTTPException(status_code=400, detail=f"随机模拟组卷题库不足：{'，'.join(shortages)}")

    selected: list[ItExamQuestion] = []
    for (_label, need), pool in zip(MOCK_REQUIRED_COUNTS, pools):
        selected.extend(_select_anti_duplicate(pool, mastery_map, need))
    return selected, "全真随机模拟考试（100分标准卷）", 45


async def _resolve_wrong_retry_target(db: AsyncSession, question_id: Optional[int]) -> Optional[ItExamQuestion]:
    if not question_id:
        return None
    candidate = await db.get(ItExamQuestion, question_id)
    if not candidate or not candidate.is_active:
        raise HTTPException(status_code=404, detail="指定的错题不存在或已停用")
    return candidate


def _build_wrong_retry_stmt(wrong_ids: list[int], req: DrawPracticeRequest, target_q: Optional[ItExamQuestion]) -> Any:
    stmt = select(ItExamQuestion).where(ItExamQuestion.is_active.is_(True), ItExamQuestion.id.in_(wrong_ids))
    if target_q is not None:
        return stmt.where(ItExamQuestion.section_type == target_q.section_type)
    if req.question_type == "op_office":
        return stmt.where(ItExamQuestion.question_type.in_(["op_excel", "op_access"]))
    if req.question_type:
        return stmt.where(ItExamQuestion.question_type == req.question_type)
    return stmt


async def _pick_wrong_retry(
    db: AsyncSession, req: DrawPracticeRequest, mastery_map: dict[int, ItExamStudentMastery]
) -> tuple[list[ItExamQuestion], str, int]:
    wrong_ids = [qid for qid, m in mastery_map.items() if m.is_wrong_book]
    target_q = await _resolve_wrong_retry_target(db, req.question_id)
    if not wrong_ids and target_q is None:
        raise HTTPException(status_code=404, detail="当前错题本为空，暂无待重练的错题")

    pool = list((await db.scalars(_build_wrong_retry_stmt(wrong_ids, req, target_q))).all()) if wrong_ids else []
    if target_q is not None:
        others = [q for q in pool if q.id != target_q.id]
        extra = _select_anti_duplicate(others, mastery_map, max(0, req.count - 1)) if req.count > 1 else []
        return [target_q, *extra], f"错题重做：{target_q.title[:32]}", 0

    return _select_anti_duplicate(pool, mastery_map, req.count), "错题本专项消灭练习", 0


async def _pick_section_practice(
    db: AsyncSession, req: DrawPracticeRequest, mastery_map: dict[int, ItExamStudentMastery]
) -> tuple[list[ItExamQuestion], str, int]:
    stmt = select(ItExamQuestion).where(ItExamQuestion.is_active.is_(True), ItExamQuestion.section_type == req.mode)
    if req.question_type == "op_office":
        stmt = stmt.where(ItExamQuestion.question_type.in_(["op_excel", "op_access"]))
    elif req.question_type:
        stmt = stmt.where(ItExamQuestion.question_type == req.question_type)
    if req.knowledge_tag:
        stmt = stmt.where(ItExamQuestion.knowledge_tag.ilike(f"%{req.knowledge_tag}%"))
    pool = list((await db.scalars(stmt)).all())
    labels = {"choice": "选择题库专项练习", "operation": "操作题库专项实训", "comprehensive": "综合分析题库专项练习"}
    title = labels.get(req.mode, "信息技术会考专项练习")
    if req.knowledge_tag:
        title = f"{title}（{req.knowledge_tag}）"
    return _select_anti_duplicate(pool, mastery_map, req.count), title, 0


async def draw_practice_or_exam(db: AsyncSession, user_id: int, req: DrawPracticeRequest) -> dict:
    """按模式（选择/操作/综合分析/随机模拟考/套卷模拟考/错题重练）抽题并创建答题会话"""
    await ensure_seeded(db)
    await ensure_exam_enabled(db)

    mastery_rows = (
        await db.scalars(select(ItExamStudentMastery).where(ItExamStudentMastery.user_id == user_id))
    ).all()
    mastery_map = {m.question_id: m for m in mastery_rows}

    if req.mode == "mock_paper":
        selected_questions, title, duration_mins = await _pick_mock_paper(db, req.paper_code)
    elif req.mode == "mock_random":
        selected_questions, title, duration_mins = await _pick_mock_random(db, mastery_map)
    elif req.mode == "wrong_retry":
        selected_questions, title, duration_mins = await _pick_wrong_retry(db, req, mastery_map)
    else:
        selected_questions, title, duration_mins = await _pick_section_practice(db, req, mastery_map)

    if not selected_questions:
        raise HTTPException(status_code=404, detail="当前筛选条件下暂无可用题目")

    public_list = [to_public_question(q) for q in selected_questions]
    attempt = ItExamAttempt(
        user_id=user_id,
        mode=req.mode,
        paper_code=req.paper_code,
        title=title,
        status="in_progress",
        total_score=sum(q.score for q in selected_questions),
        earned_score=0,
        duration_seconds=0,
        questions_snapshot_json=[serialize_question_snapshot(q) for q in selected_questions],
        answers_json={"submitted_answers": {}, "graded_items": {}, "mastery_recorded_ids": [], "flagged_ids": [], "_meta": {"duration_minutes": int(duration_mins or 0), "draft_revision": 0}},
    )
    db.add(attempt)
    await db.commit()
    await db.refresh(attempt)
    return {
        "attempt_id": attempt.id, "mode": attempt.mode, "title": attempt.title, "total_score": attempt.total_score,
        "duration_minutes": duration_mins, "elapsed_seconds": 0,
        "remaining_seconds": compute_remaining_seconds(int(duration_mins or 0), 0),
        "started_at": attempt.started_at, "draft_revision": 0, "questions": public_list, "draft_answers": {}, "flagged_ids": [],
    }


def _sanitize_active_graded_items(
    is_mock: bool,
    raw_graded: dict[str, Any],
    sub_map: dict[str, Any],
    by_id: dict[int, Any],
) -> dict[str, Any]:
    if not is_mock:
        return {str(k): strip_internal_grade_fields(v) for k, v in raw_graded.items()}
    sanitized: dict[str, Any] = {}
    for qid_str in raw_graded:
        q = by_id.get(int(qid_str)) if str(qid_str).isdigit() else None
        if not q or q.question_type not in ("op_excel", "op_access"):
            continue
        sub = sub_map.get(str(qid_str))
        filename = str(sub.get("uploaded_filename") or "已上传文件") if isinstance(sub, dict) else "已上传文件"
        sanitized[str(qid_str)] = build_mock_blind_office_receipt(q, filename)
    return sanitized


async def _select_active_attempt(
    db: AsyncSession,
    user_id: int,
    mode: Optional[str] = None,
    attempt_id: Optional[int] = None,
) -> Optional[ItExamAttempt]:
    if attempt_id is not None:
        return await db.scalar(
            select(ItExamAttempt).where(
                ItExamAttempt.id == attempt_id,
                ItExamAttempt.user_id == user_id,
                ItExamAttempt.status == "in_progress",
            )
        )
    mode_filter = ["mock_random", "mock_paper"] if not mode or mode == "mock" else [mode]
    return await db.scalar(
        select(ItExamAttempt)
        .where(
            ItExamAttempt.user_id == user_id,
            ItExamAttempt.status == "in_progress",
            ItExamAttempt.mode.in_(mode_filter),
        )
        .order_by(ItExamAttempt.id.desc())
        .limit(1)
    )


async def get_active_attempt(
    db: AsyncSession,
    user_id: int,
    mode: Optional[str] = None,
    attempt_id: Optional[int] = None,
) -> Optional[dict]:
    """恢复当前登录用户最近一场（或指定 attempt_id）未交卷的模拟考或专项练习（断点续考）"""
    await ensure_exam_enabled(db)
    attempt = await _select_active_attempt(db, user_id, mode=mode, attempt_id=attempt_id)
    if not attempt:
        return None
    if await auto_settle_expired_mock_if_needed(db, attempt, user_id) is not None:
        return None
    q_ids, by_id = await load_attempt_questions(db, attempt.questions_snapshot_json, include_assets=False)
    ordered_qs = [to_public_question(by_id[qid]) for qid in q_ids if qid in by_id]
    ans_data = attempt.answers_json if isinstance(attempt.answers_json, dict) else {}
    sub_map = ans_data.get("submitted_answers") or {}
    raw_graded = ans_data.get("graded_items") or {}
    is_mock = attempt.mode in ("mock_random", "mock_paper")
    mins = await resolve_mock_duration_minutes(db, attempt, ans_data)
    now = datetime.now(timezone.utc)
    elapsed_float = compute_server_elapsed_float(attempt, now)
    elapsed = compute_authoritative_elapsed(attempt, mins, now=now)
    return {
        "attempt_id": attempt.id, "mode": attempt.mode, "title": attempt.title, "total_score": attempt.total_score,
        "duration_minutes": mins, "elapsed_seconds": elapsed, "remaining_seconds": compute_remaining_seconds(mins, elapsed_float),
        "started_at": attempt.started_at, "draft_revision": get_draft_revision(ans_data), "questions": ordered_qs,
        "draft_answers": sub_map, "graded_items": _sanitize_active_graded_items(is_mock, raw_graded, sub_map, by_id),
        "flagged_ids": ans_data.get("flagged_ids") or [], "current_index": int(ans_data.get("current_index") or 0),
        "question_writers": get_attempt_question_writers(ans_data, list(by_id)),
    }


async def _load_editable_attempt(db: AsyncSession, user_id: int, attempt_id: int) -> ItExamAttempt:
    attempt = await db.scalar(select(ItExamAttempt).where(ItExamAttempt.id == attempt_id, ItExamAttempt.user_id == user_id).with_for_update())
    if not attempt:
        raise HTTPException(status_code=404, detail="未找到答题记录")
    if attempt.status != "in_progress":
        raise HTTPException(status_code=400, detail="该答卷已结束，无法暂存草稿")
    if await auto_settle_expired_mock_if_needed(db, attempt, user_id) is not None:
        raise HTTPException(status_code=400, detail="模考已超过规定时长，系统已按截止前草稿自动交卷结算，无法继续暂存")
    return attempt


async def save_attempt_draft(db: AsyncSession, user_id: int, attempt_id: int, req: SaveDraftRequest) -> dict:
    """实时暂存答题草稿、存疑题号与已用时，防止刷新丢失模拟考进度与过期草稿覆盖新答卷"""
    await ensure_exam_enabled(db)
    attempt = await _load_editable_attempt(db, user_id, attempt_id)
    raw_ans = attempt.answers_json if isinstance(attempt.answers_json, dict) else {}
    meta = get_draft_meta(raw_ans)
    mins = await resolve_mock_duration_minutes(db, attempt, raw_ans)
    now = datetime.now(timezone.utc)
    elapsed_float = compute_server_elapsed_float(attempt, now)
    cur_dur = compute_authoritative_elapsed(attempt, mins, now=now)
    stale_reason = check_draft_staleness(meta, req)
    if stale_reason is not None:
        return build_draft_response(
            attempt.id,
            cur_dur,
            mins,
            int(meta.get("draft_revision") or 0),
            saved=False,
            reason=stale_reason,
            elapsed_float=elapsed_float,
        )
    new_dur = compute_authoritative_elapsed(
        attempt, mins, client_duration_seconds=req.duration_seconds, now=now
    )
    ans_data, protected, applied = merge_draft_payload(
        raw_ans, req, authoritative_duration=new_dur
    )
    if not applied:
        prot_reason = resolve_protection_reason(
            meta,
            protected,
            dict(raw_ans.get("submitted_answers") or {}),
            dict(raw_ans.get("graded_items") or {}),
        )
        return build_draft_response(
            attempt.id,
            cur_dur,
            mins,
            int(meta.get("draft_revision") or 0),
            saved=False,
            reason=prot_reason,
            protected=protected,
            elapsed_float=elapsed_float,
        )
    upd = await db.execute(
        update(ItExamAttempt)
        .where(ItExamAttempt.id == attempt.id, ItExamAttempt.status == "in_progress")
        .values(answers_json=ans_data, duration_seconds=new_dur)
    )
    if (upd.rowcount or 0) == 0:
        await db.rollback()
        raise HTTPException(status_code=400, detail="该答卷已结束，无法暂存草稿")
    await db.commit()
    return build_draft_response(
        attempt.id,
        new_dur,
        mins,
        get_draft_revision(ans_data),
        saved=True,
        protected=protected,
        elapsed_float=elapsed_float,
    )


async def discard_active_attempt(db: AsyncSession, user_id: int, attempt_id: int) -> dict:
    """放弃未交卷的模拟考草稿，方便重新开考"""
    await ensure_exam_enabled(db)
    attempt = await db.scalar(select(ItExamAttempt).where(ItExamAttempt.id == attempt_id, ItExamAttempt.user_id == user_id).with_for_update())
    if not attempt:
        raise HTTPException(status_code=404, detail="未找到答题记录")
    if attempt.status == "submitted":
        raise HTTPException(status_code=400, detail="已交卷的记录不可放弃")
    if await auto_settle_expired_mock_if_needed(db, attempt, user_id) is not None:
        raise HTTPException(status_code=400, detail="模考已超过规定时长并已自动交卷结算，不可放弃")
    upd = await db.execute(update(ItExamAttempt).where(ItExamAttempt.id == attempt.id, ItExamAttempt.status == "in_progress").values(status="abandoned"))
    if (upd.rowcount or 0) == 0:
        await db.rollback()
        raise HTTPException(status_code=400, detail="已交卷或已结束的记录不可放弃")
    await db.commit()
    return {"discarded": True, "attempt_id": attempt.id}


async def _resolve_asset_source(
    db: AsyncSession,
    question_id: int,
    attempt_id: Optional[int],
    user_id: Optional[int],
    is_admin: bool,
) -> Optional[Any]:
    if attempt_id is not None:
        att = await db.get(ItExamAttempt, attempt_id)
        if not att or (not is_admin and user_id is not None and att.user_id != user_id):
            raise HTTPException(status_code=404, detail="未找到对应的答卷会话")
        _, by_id = await load_attempt_questions(db, att.questions_snapshot_json)
        snap_q = by_id.get(question_id)
        if snap_q and getattr(snap_q, "asset_blob_b64", None) and getattr(snap_q, "asset_filename", None):
            return snap_q
    return await db.get(ItExamQuestion, question_id)


async def get_question_asset(
    db: AsyncSession,
    question_id: int,
    *,
    attempt_id: Optional[int] = None,
    user_id: Optional[int] = None,
    is_admin: bool = False,
) -> tuple[str, bytes]:
    """在内存中解压并返回操作题原始素材文件字节流（若传 attempt_id 则优先读取答卷冻结快照）"""
    await ensure_exam_enabled(db)
    q = await _resolve_asset_source(db, question_id, attempt_id, user_id, is_admin)
    if not q or not q.asset_blob_b64 or not q.asset_filename:
        raise HTTPException(status_code=404, detail="该题目不包含可下载的操作素材文件")
    try:
        raw_bytes = zlib.decompress(base64.b64decode(q.asset_blob_b64))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"解压题库素材失败: {exc}") from exc
    return q.asset_filename, raw_bytes
