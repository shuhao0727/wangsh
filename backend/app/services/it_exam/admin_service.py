"""信息技术会考 — 管理后台服务（题库、知识点、白名单沉淀、学情统计与 Excel 导出）"""

import hashlib
import io
import json
import re
from typing import Any, Optional

from fastapi import HTTPException
import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill
from sqlalchemy import desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.core import User
from app.models.it.exam import (
    ItExamAttempt,
    ItExamKnowledgePoint,
    ItExamPaper,
    ItExamQuestion,
    ItExamStudentMastery,
)
from app.schemas.it.exam import AcceptAnswerRequest, KnowledgePointUpdate, QuestionCreateOrUpdate
from app.services.it_exam.seed_sync import (
    _attach_seed_meta,
    _extract_seed_meta,
    _is_question_needs_review,
    ensure_seeded,
)
from app.services.it_exam.serializers import (
    compute_kp_question_counts,
    strip_internal_rubric_meta,
    to_admin_question,
)


async def list_admin_questions(
    db: AsyncSession,
    section_type: Optional[str] = None,
    question_type: Optional[str] = None,
    knowledge_tag: Optional[str] = None,
    search: Optional[str] = None,
    page: int = 1,
    size: int = 20,
) -> dict:
    await ensure_seeded(db)
    stmt = select(ItExamQuestion)
    count_stmt = select(func.count(ItExamQuestion.id))
    filters = [ItExamQuestion.is_active.is_(True)]
    if section_type:
        filters.append(ItExamQuestion.section_type == section_type)
    if question_type:
        filters.append(ItExamQuestion.question_type == question_type)
    if knowledge_tag:
        filters.append(ItExamQuestion.knowledge_tag.ilike(f"%{knowledge_tag}%"))
    if search:
        kw = f"%{search.strip()}%"
        filters.append(or_(ItExamQuestion.title.ilike(kw), ItExamQuestion.stem_md.ilike(kw)))
    for cond in filters:
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total = await db.scalar(count_stmt) or 0
    rows = (
        await db.scalars(
            stmt.order_by(ItExamQuestion.appear_count.desc(), ItExamQuestion.id.asc())
            .offset((page - 1) * size)
            .limit(size)
        )
    ).all()
    return {"total": total, "page": page, "size": size, "items": [to_admin_question(q) for q in rows]}


def _compute_admin_question_hash(data: QuestionCreateOrUpdate) -> str:
    opts_raw = json.dumps(data.options_json, ensure_ascii=False, sort_keys=True) if data.options_json else ""
    norm_raw = re.sub(
        r"\s+", "", f"{data.question_type}|{data.stem_md or ''}|{data.code_template or ''}|{opts_raw}"
    ).lower()
    return f"adm_{hashlib.md5(norm_raw.encode('utf-8')).hexdigest()}"


_OFFICE_BASELINE_RUBRIC_KEYS = (
    "initial_sha256",
    "initial_sheets",
    "initial_snapshot",
    "initial_token_sample",
    "initial_size",
)


def _merge_office_rubric_baseline(existing_rubric: Any, incoming_rubric: Any, question_type: str) -> Any:
    if question_type not in ("op_excel", "op_access"):
        return incoming_rubric
    if not isinstance(existing_rubric, dict):
        return incoming_rubric
    if incoming_rubric is None:
        return dict(existing_rubric)
    if not isinstance(incoming_rubric, dict):
        return incoming_rubric
    merged = dict(incoming_rubric)
    for key in _OFFICE_BASELINE_RUBRIC_KEYS:
        if key in existing_rubric and key not in merged:
            merged[key] = existing_rubric[key]
    return merged


_MANUAL_TRACKED_FIELDS = (
    "title",
    "knowledge_tag",
    "difficulty",
    "score",
    "stem_md",
    "code_template",
    "options_json",
    "answer_json",
    "analysis_md",
)


def _update_active_seed_meta(
    meta: dict[str, Any], manual_fields: set[str], q: ItExamQuestion, data: QuestionCreateOrUpdate
) -> None:
    incoming_incomplete = _is_question_needs_review(
        {
            "section_type": data.section_type,
            "question_type": data.question_type,
            "options_json": data.options_json,
            "answer_json": data.answer_json,
            "asset_blob_b64": q.asset_blob_b64,
        }
    )
    if data.is_active is False and (q.is_active is True or not incoming_incomplete):
        manual_fields.add("is_active")
        meta["manual_disabled"] = True
        meta["disabled_by_seed"] = False
    elif data.is_active is True and q.is_active is False:
        manual_fields.add("is_active")
        meta["manual_disabled"] = False
        meta["disabled_by_seed"] = False


def _build_updated_seed_meta(q: ItExamQuestion, data: QuestionCreateOrUpdate, new_clean_rubric: Any) -> dict[str, Any]:
    meta = _extract_seed_meta(q.grading_rubric_json)
    manual_fields = set(meta.get("manual_fields") or [])
    whitelist_fields = set(meta.get("whitelist_fields") or [])
    wl_entries = dict(meta.get("whitelist_entries") or {}) if isinstance(meta.get("whitelist_entries"), dict) else {}
    for fname in _MANUAL_TRACKED_FIELDS:
        if getattr(data, fname) != getattr(q, fname):
            manual_fields.add(fname)
            whitelist_fields.discard(fname)
            wl_entries.pop(fname, None)
    if strip_internal_rubric_meta(q.grading_rubric_json) != new_clean_rubric:
        manual_fields.add("grading_rubric_json")
    _update_active_seed_meta(meta, manual_fields, q, data)
    if manual_fields:
        meta["manual_fields"] = sorted(manual_fields)
    if not whitelist_fields:
        meta.pop("whitelist_fields", None)
        meta.pop("whitelist_entries", None)
        return meta
    meta["whitelist_fields"] = sorted(whitelist_fields)
    if wl_entries:
        meta["whitelist_entries"] = wl_entries
    else:
        meta.pop("whitelist_entries", None)
    return meta


def _assign_question_from_schema(
    q: ItExamQuestion, data: QuestionCreateOrUpdate, *, track_manual: bool = False
) -> None:
    prev_clean_rubric = strip_internal_rubric_meta(q.grading_rubric_json)
    new_clean_rubric = _merge_office_rubric_baseline(
        prev_clean_rubric, strip_internal_rubric_meta(data.grading_rubric_json), data.question_type
    )
    meta = _build_updated_seed_meta(q, data, new_clean_rubric) if track_manual else {}
    q.section_type = data.section_type
    q.question_type = data.question_type
    q.title = data.title
    q.knowledge_tag = data.knowledge_tag
    q.difficulty = data.difficulty
    q.score = data.score
    q.stem_md = data.stem_md
    q.code_template = data.code_template
    q.options_json = data.options_json
    q.answer_json = data.answer_json
    q.grading_rubric_json = _attach_seed_meta(new_clean_rubric, meta)
    q.analysis_md = data.analysis_md
    q.is_active = data.is_active


def _recalc_one_paper_total(
    paper: ItExamPaper, question_id: int, score_delta: int, q_scores: dict[int, int]
) -> None:
    q_ids = paper.question_ids_json or []
    occurrences = sum(1 for qid in q_ids if qid == question_id)
    all_exist = bool(q_ids) and all(qid in q_scores for qid in q_ids)
    new_db_sum = sum(q_scores.get(qid, 0) for qid in q_ids)
    old_db_sum = new_db_sum - score_delta * occurrences
    curr_total = int(paper.total_score or 0)
    if curr_total <= 0 or (all_exist and curr_total == old_db_sum):
        paper.total_score = max(0, new_db_sum)
    elif score_delta:
        paper.total_score = max(0, curr_total + score_delta * occurrences)


async def _sync_paper_scores_for_question(db: AsyncSession, question_id: int, score_delta: int) -> None:
    await db.flush()
    papers = [
        paper
        for paper in (await db.scalars(select(ItExamPaper))).all()
        if question_id in (paper.question_ids_json or [])
    ]
    if not papers:
        return
    all_qids = {qid for paper in papers for qid in (paper.question_ids_json or [])}
    rows = (
        await db.execute(select(ItExamQuestion.id, ItExamQuestion.score).where(ItExamQuestion.id.in_(all_qids)))
    ).all()
    q_scores = {qid: int(sc or 0) for qid, sc in rows}
    for paper in papers:
        _recalc_one_paper_total(paper, question_id, score_delta, q_scores)


async def upsert_admin_question(
    db: AsyncSession, data: QuestionCreateOrUpdate, question_id: Optional[int] = None
) -> dict:
    chash = _compute_admin_question_hash(data)
    if question_id:
        q = await db.get(ItExamQuestion, question_id)
        if not q:
            raise HTTPException(status_code=404, detail="题目不存在")
        old_score = int(q.score or 0)
        _assign_question_from_schema(q, data, track_manual=True)
        new_score = int(q.score or 0)
        await _sync_paper_scores_for_question(db, q.id, new_score - old_score)
    else:
        existing = await db.scalar(select(ItExamQuestion).where(ItExamQuestion.content_hash == chash))
        if existing:
            existing.appear_count = (existing.appear_count or 1) + 1
            await db.commit()
            return {"deduplicated": True, "item": to_admin_question(existing)}
        q = ItExamQuestion(
            content_hash=chash,
            source_refs=["后台录入"],
            appear_count=1,
            section_type=data.section_type,
            question_type=data.question_type,
            title=data.title,
            stem_md=data.stem_md,
            answer_json=data.answer_json,
        )
        _assign_question_from_schema(q, data)
        db.add(q)

    await db.commit()
    await db.refresh(q)
    return {"deduplicated": False, "item": to_admin_question(q)}


async def delete_admin_question(db: AsyncSession, question_id: int) -> dict:
    q = await db.get(ItExamQuestion, question_id)
    if not q:
        raise HTTPException(status_code=404, detail="题目不存在")
    affected_papers = [
        p.code
        for p in (await db.scalars(select(ItExamPaper))).all()
        if question_id in (p.question_ids_json or [])
    ]
    await db.delete(q)
    await db.commit()
    return {"deleted": True, "id": question_id, "affected_paper_codes": affected_papers}


async def list_admin_knowledge_points(db: AsyncSession) -> list[dict]:
    """获取管理端常考知识点列表（含各模块关联母题数量）"""
    await ensure_seeded(db)
    kps = list(
        (await db.scalars(select(ItExamKnowledgePoint).order_by(ItExamKnowledgePoint.sort_order.asc()))).all()
    )
    kp_counts, kp_choice_counts = await compute_kp_question_counts(db, kps)
    items = [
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
    ]
    return items


async def update_knowledge_point(db: AsyncSession, kp_id: int, data: KnowledgePointUpdate) -> dict:
    kp = await db.get(ItExamKnowledgePoint, kp_id)
    if not kp:
        raise HTTPException(status_code=404, detail="知识点不存在")
    for field in ("module_name", "title", "category", "summary_md", "sort_order"):
        val = getattr(data, field)
        if val is not None:
            setattr(kp, field, val)
    await db.commit()
    await db.refresh(kp)
    return {
        "id": kp.id,
        "code": kp.code,
        "module_name": kp.module_name,
        "title": kp.title,
        "category": kp.category,
        "summary_md": kp.summary_md,
        "sort_order": kp.sort_order,
    }


def _append_python_whitelist(q: ItExamQuestion, answer_text: str, blank_index: int) -> str:
    ans = dict(q.answer_json) if isinstance(q.answer_json, dict) else {}
    blanks = [dict(b) for b in (ans.get("blanks") or []) if isinstance(b, dict)]
    target = next((b for b in blanks if int(b.get("index", 0)) == blank_index), None)
    if not target:
        raise HTTPException(status_code=400, detail=f"未找到第 {blank_index} 个代码填空项")
    answers = list(target.get("answers") or [])
    if answer_text not in answers:
        answers.append(answer_text)
    target["answers"] = answers
    ans["blanks"] = blanks
    q.answer_json = ans
    return str(blank_index)


def _merge_synonym_answer(current: str, answer_text: str) -> str:
    curr = current.strip()
    existing = [p.strip() for p in curr.split("、") if p.strip()]
    if answer_text in existing:
        return curr
    return f"{curr}、{answer_text}" if curr else answer_text


def _append_comp_whitelist(q: ItExamQuestion, answer_text: str, sub_number: int, blank_index: int) -> str:
    subs = [dict(s) for s in (q.options_json or []) if isinstance(s, dict)]
    target = next((s for s in subs if int(s.get("sub_number", 0)) == sub_number), None)
    if not target or target.get("type") != "fill":
        raise HTTPException(status_code=400, detail=f"未找到第 {sub_number} 题的填空子题")
    raw_ans = target.get("answer")
    ans_list = list(raw_ans) if isinstance(raw_ans, list) else [str(raw_ans or "")]
    if not ans_list:
        ans_list = [""]
    idx = max(0, min(len(ans_list) - 1, blank_index - 1))
    ans_list[idx] = _merge_synonym_answer(str(ans_list[idx] or ""), answer_text)
    target["answer"] = ans_list
    q.options_json = subs
    return f"{sub_number}:{idx + 1}"


def _record_whitelist_entry(meta: dict[str, Any], field_name: str, entry_key: str, answer_text: str) -> None:
    if not entry_key or not answer_text:
        return
    wl_entries = dict(meta.get("whitelist_entries") or {}) if isinstance(meta.get("whitelist_entries"), dict) else {}
    field_map = dict(wl_entries.get(field_name) or {}) if isinstance(wl_entries.get(field_name), dict) else {}
    terms = list(field_map.get(entry_key) or [])
    if answer_text not in terms:
        terms.append(answer_text)
    field_map[entry_key] = terms
    wl_entries[field_name] = field_map
    meta["whitelist_entries"] = wl_entries


def _mark_whitelist_field(
    q: ItExamQuestion, field_name: str, entry_key: str = "", answer_text: str = ""
) -> None:
    meta = _extract_seed_meta(q.grading_rubric_json)
    if field_name in set(meta.get("manual_fields") or []):
        return
    whitelist_fields = set(meta.get("whitelist_fields") or [])
    whitelist_fields.add(field_name)
    meta["whitelist_fields"] = sorted(whitelist_fields)
    _record_whitelist_entry(meta, field_name, entry_key, answer_text)
    clean_rubric = strip_internal_rubric_meta(q.grading_rubric_json)
    q.grading_rubric_json = _attach_seed_meta(clean_rubric, meta)


async def append_accepted_answer(db: AsyncSession, question_id: int, req: AcceptAnswerRequest) -> dict:
    """将 AI 判定的等价写法或同义词沉淀入该题白名单，后续学生秒判"""
    q = await db.get(ItExamQuestion, question_id)
    if not q:
        raise HTTPException(status_code=404, detail="题目不存在")
    text_clean = req.answer_text.strip()
    if q.question_type == "op_python":
        entry_key = _append_python_whitelist(q, text_clean, req.blank_index or 1)
        _mark_whitelist_field(q, "answer_json", entry_key, text_clean)
    elif q.section_type == "comprehensive":
        entry_key = _append_comp_whitelist(q, text_clean, req.sub_number or 1, req.blank_index or 1)
        _mark_whitelist_field(q, "options_json", entry_key, text_clean)
    else:
        raise HTTPException(status_code=400, detail="仅 Python 填空题与综合分析填空题支持沉淀等价答案白名单")
    await db.commit()
    await db.refresh(q)
    return {"updated": True, "item": to_admin_question(q)}


async def _load_analytics_filters(db: AsyncSession) -> tuple[list[dict], list[str]]:
    rows = (
        await db.execute(
            select(User.study_year, User.class_name)
            .where(User.class_name.is_not(None))
            .distinct()
            .order_by(User.study_year.desc(), User.class_name.asc())
        )
    ).all()
    classes = [{"study_year": r[0] or "", "class_name": r[1] or ""} for r in rows if r[1]]
    years = sorted({c["study_year"] for c in classes if c["study_year"]}, reverse=True)
    return classes, years


UNSET_STUDY_YEAR_TOKEN = "__UNSET__"
ANALYTICS_EXPORT_BATCH_SIZE = 500


def _apply_study_year_filter(stmt: Any, study_year: Optional[str]) -> Any:
    if study_year == UNSET_STUDY_YEAR_TOKEN:
        return stmt.where(or_(User.study_year.is_(None), User.study_year == ""))
    if study_year:
        return stmt.where(User.study_year == study_year)
    return stmt


def _apply_attempt_scope_filters(
    stmt: Any, class_name: Optional[str], study_year: Optional[str], mode: Optional[str]
) -> Any:
    if class_name:
        stmt = stmt.where(User.class_name == class_name)
    stmt = _apply_study_year_filter(stmt, study_year)
    if mode == "mock":
        stmt = stmt.where(ItExamAttempt.mode.in_(["mock_random", "mock_paper"]))
    elif mode:
        stmt = stmt.where(ItExamAttempt.mode == mode)
    return stmt


def _build_summary_and_trend(stat_rows: list[Any]) -> tuple[dict, list[dict]]:
    all_scores: list[float] = []
    trend_buckets: dict[str, list[float]] = {}
    for earned_score, total_score, submitted_at in stat_rows:
        pct = round(earned_score * 100.0 / total_score, 1) if total_score else 0.0
        all_scores.append(pct)
        if submitted_at:
            trend_buckets.setdefault(submitted_at.strftime("%Y-%m-%d"), []).append(pct)
    total_n = len(all_scores)
    summary = {
        "total_submissions": total_n,
        "avg_score_percent": round(sum(all_scores) / total_n, 1) if total_n else 0.0,
        "max_score_percent": max(all_scores) if total_n else 0.0,
        "pass_rate": round(sum(1 for s in all_scores if s >= 60.0) * 100.0 / total_n, 1) if total_n else 0.0,
    }
    daily_trend = [
        {"date": d[5:], "avg_percent": round(sum(vals) / len(vals), 1), "count": len(vals)}
        for d, vals in sorted(trend_buckets.items())[-14:]
    ]
    return summary, daily_trend


def _serialize_student_record_row(row: Any) -> dict:
    (
        attempt_id,
        user_id,
        mode,
        title,
        earned_score,
        total_score,
        duration_seconds,
        ai_summary,
        submitted_at,
        student_id,
        username,
        full_name,
        class_name,
        study_year,
    ) = row
    pct = round(earned_score * 100.0 / total_score, 1) if total_score else 0.0
    return {
        "attempt_id": attempt_id,
        "user_id": user_id,
        "student_id": student_id or username or str(user_id),
        "full_name": full_name or username or "未命名",
        "class_name": class_name or "未分班",
        "study_year": study_year or "",
        "mode": mode,
        "title": title,
        "earned_score": earned_score,
        "total_score": total_score,
        "score_percent": pct,
        "duration_seconds": duration_seconds,
        "ai_summary": ai_summary,
        "submitted_at": submitted_at,
    }


async def _fetch_student_records(
    db: AsyncSession,
    class_name: Optional[str],
    study_year: Optional[str],
    mode: Optional[str],
    page: Optional[int] = None,
    page_size: Optional[int] = None,
) -> list[dict]:
    """仅投影成绩明细必需列，避免把答卷快照（含 Office 二进制基线）整行读入内存"""
    stmt = (
        select(
            ItExamAttempt.id,
            ItExamAttempt.user_id,
            ItExamAttempt.mode,
            ItExamAttempt.title,
            ItExamAttempt.earned_score,
            ItExamAttempt.total_score,
            ItExamAttempt.duration_seconds,
            ItExamAttempt.ai_summary,
            ItExamAttempt.submitted_at,
            User.student_id,
            User.username,
            User.full_name,
            User.class_name,
            User.study_year,
        )
        .join(User, ItExamAttempt.user_id == User.id)
        .where(ItExamAttempt.status == "submitted")
    )
    stmt = _apply_attempt_scope_filters(stmt, class_name, study_year, mode)
    stmt = stmt.order_by(ItExamAttempt.submitted_at.desc(), ItExamAttempt.id.desc())
    if page is not None and page_size is not None:
        safe_page = max(1, page)
        stmt = stmt.offset((safe_page - 1) * page_size).limit(page_size)
    rows = (await db.execute(stmt)).all()
    return [_serialize_student_record_row(r) for r in rows]


async def _load_class_mastery_and_wrong(
    db: AsyncSession, class_name: Optional[str], study_year: Optional[str]
) -> tuple[list[dict], list[dict]]:
    wrong_stmt = (
        select(
            ItExamQuestion.id,
            ItExamQuestion.title,
            ItExamQuestion.section_type,
            ItExamQuestion.question_type,
            ItExamQuestion.knowledge_tag,
            func.sum(ItExamStudentMastery.wrong_count).label("w_sum"),
            func.sum(ItExamStudentMastery.attempt_count).label("a_sum"),
        )
        .join(ItExamQuestion, ItExamStudentMastery.question_id == ItExamQuestion.id)
        .join(User, ItExamStudentMastery.user_id == User.id)
        .where(ItExamStudentMastery.wrong_count > 0)
    )
    mod_stmt = (
        select(
            ItExamQuestion.knowledge_tag,
            func.sum(ItExamStudentMastery.correct_count),
            func.sum(ItExamStudentMastery.attempt_count),
        )
        .join(ItExamQuestion, ItExamStudentMastery.question_id == ItExamQuestion.id)
        .join(User, ItExamStudentMastery.user_id == User.id)
    )
    if class_name:
        wrong_stmt = wrong_stmt.where(User.class_name == class_name)
        mod_stmt = mod_stmt.where(User.class_name == class_name)
    wrong_stmt = _apply_study_year_filter(wrong_stmt, study_year)
    mod_stmt = _apply_study_year_filter(mod_stmt, study_year)

    top_rows = (await db.execute(wrong_stmt.group_by(ItExamQuestion.id).order_by(desc("w_sum")).limit(20))).all()
    top_wrong = [
        {
            "question_id": r[0],
            "title": r[1],
            "section_type": r[2],
            "question_type": r[3],
            "knowledge_tag": r[4],
            "wrong_count": int(r[5] or 0),
            "attempt_count": int(r[6] or 0),
        }
        for r in top_rows
    ]
    mod_buckets: dict[str, dict[str, int]] = {}
    for tag, corr_s, att_s in (await db.execute(mod_stmt.group_by(ItExamQuestion.knowledge_tag))).all():
        mod = (tag or "其他").split("·")[0].strip()
        b = mod_buckets.setdefault(mod, {"correct": 0, "attempts": 0})
        b["correct"] += int(corr_s or 0)
        b["attempts"] += int(att_s or 0)
    module_mastery = [
        {
            "module": mod,
            "attempts": v["attempts"],
            "rate": round(v["correct"] * 100.0 / v["attempts"], 1) if v["attempts"] else 0.0,
        }
        for mod, v in sorted(mod_buckets.items())
    ]
    return top_wrong, module_mastery


async def get_admin_analytics(
    db: AsyncSession,
    class_name: Optional[str] = None,
    study_year: Optional[str] = None,
    mode: Optional[str] = None,
    page: Optional[int] = None,
    page_size: Optional[int] = None,
) -> dict:
    """关联 sys_users 查询学生会考成绩单（支持服务端分页）、班级模块掌握度、得分趋势与高频错题 TOP 20"""
    available_classes, study_years = await _load_analytics_filters(db)
    stat_stmt = (
        select(ItExamAttempt.earned_score, ItExamAttempt.total_score, ItExamAttempt.submitted_at)
        .join(User, ItExamAttempt.user_id == User.id)
        .where(ItExamAttempt.status == "submitted")
    )
    stat_stmt = _apply_attempt_scope_filters(stat_stmt, class_name, study_year, mode)
    stat_rows = (await db.execute(stat_stmt)).all()
    summary, daily_trend = _build_summary_and_trend(stat_rows)
    student_records = await _fetch_student_records(
        db, class_name, study_year, mode, page=page, page_size=page_size
    )
    top_wrong, module_mastery = await _load_class_mastery_and_wrong(db, class_name, study_year)

    total_n = summary["total_submissions"]
    return {
        "summary": summary,
        "available_classes": available_classes,
        "study_years": study_years,
        "student_records": student_records,
        "total_records": total_n,
        "page": max(1, page) if page is not None else 1,
        "page_size": page_size if page_size is not None else total_n,
        "top_wrong_questions": top_wrong,
        "module_mastery": module_mastery,
        "daily_trend": daily_trend,
    }


def _style_header_row(ws: openpyxl.worksheet.worksheet.Worksheet, headers: list[str]) -> None:
    ws.append(headers)
    fill = PatternFill(start_color="0D9488", end_color="0D9488", fill_type="solid")
    font = Font(bold=True, color="FFFFFF")
    for cell in ws[1]:
        cell.fill = fill
        cell.font = font
        cell.alignment = Alignment(horizontal="center", vertical="center")


async def export_admin_analytics_excel(
    db: AsyncSession,
    class_name: Optional[str] = None,
    study_year: Optional[str] = None,
    mode: Optional[str] = None,
) -> tuple[str, bytes]:
    """按学年/班级/模式分批读取轻量列并生成多工作表 Excel 成绩与学情报告"""
    top_wrong, module_mastery = await _load_class_mastery_and_wrong(db, class_name, study_year)
    wb = openpyxl.Workbook()

    ws_rec = wb.active
    ws_rec.title = "学生成绩单"
    _style_header_row(ws_rec, ["学年", "班级", "学号", "姓名", "试卷/模式", "得分", "满分", "得分率(%)", "用时(秒)", "交卷时间", "诊断摘要"])
    batch_page = 1
    while True:
        batch = await _fetch_student_records(
            db, class_name, study_year, mode, page=batch_page, page_size=ANALYTICS_EXPORT_BATCH_SIZE
        )
        if not batch:
            break
        for r in batch:
            sub_at = r["submitted_at"].strftime("%Y-%m-%d %H:%M") if r["submitted_at"] else ""
            ws_rec.append([
                r["study_year"], r["class_name"], r["student_id"], r["full_name"],
                r["title"], r["earned_score"], r["total_score"], r["score_percent"],
                r["duration_seconds"], sub_at, r["ai_summary"] or "",
            ])
        if len(batch) < ANALYTICS_EXPORT_BATCH_SIZE:
            break
        batch_page += 1

    ws_mod = wb.create_sheet("知识模块掌握度")
    _style_header_row(ws_mod, ["知识模块", "作答总人次", "正确掌握率(%)"])
    for m in module_mastery:
        ws_mod.append([m["module"], m["attempts"], m["rate"]])

    ws_wrong = wb.create_sheet("高频错题TOP20")
    _style_header_row(ws_wrong, ["题号ID", "题目标题", "所属知识点", "题型", "错误次数", "总作答次数"])
    for w in top_wrong:
        ws_wrong.append([w["question_id"], w["title"], w["knowledge_tag"] or "", w["question_type"], w["wrong_count"], w["attempt_count"]])

    buf = io.BytesIO()
    wb.save(buf)
    year_label = "未设学年" if study_year == UNSET_STUDY_YEAR_TOKEN else study_year
    scope_tag = "_".join(p for p in [year_label, class_name] if p) or "全校"
    return f"信息技术会考成绩单_{scope_tag}.xlsx", buf.getvalue()
