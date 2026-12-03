"""信息技术会考 — 交卷答案合并、交互乐观锁冲突检测与掌握度纯辅助函数"""

from dataclasses import dataclass
from typing import Any, NoReturn, Optional

from fastapi import HTTPException

from app.models.it.exam import ItExamAttempt, ItExamStudentMastery
from app.services.it_exam.draft_versioning import (
    get_draft_meta,
    has_versioned_writes,
    is_non_empty_answer,
    is_protected_office,
)
from app.services.it_exam.serializers import strip_internal_grade_fields, to_public_question

_OFFICE_PARSE_ERROR_HINTS = ("文件为空", "压缩包", "安全上限", "无法解析", "无法读取", "损坏", "格式", "未找到")


def is_office_parse_error(res: dict[str, Any]) -> bool:
    if res.get("parse_error") is True:
        return True
    if res.get("step_results") or int(res.get("earned_score") or 0) > 0:
        return False
    fb = str(res.get("feedback") or "")
    return any(tok in fb for tok in _OFFICE_PARSE_ERROR_HINTS)


def apply_mastery_counts(m: ItExamStudentMastery, is_corr: bool, prev_state: Optional[dict]) -> None:
    if prev_state is None:
        m.attempt_count = (m.attempt_count or 0) + 1
        m.correct_count = (m.correct_count or 0) + (1 if is_corr else 0)
        m.wrong_count = (m.wrong_count or 0) + (0 if is_corr else 1)
        return
    prev_corr = bool(prev_state.get("is_correct"))
    if prev_corr == is_corr:
        return
    if is_corr:
        m.wrong_count = max(0, (m.wrong_count or 0) - 1)
        m.correct_count = (m.correct_count or 0) + 1
    else:
        m.correct_count = max(0, (m.correct_count or 0) - 1)
        m.wrong_count = (m.wrong_count or 0) + 1


def can_reuse_cached_grade(q: Any, stu_ans: Any, cached_entry: Optional[dict]) -> bool:
    if not isinstance(cached_entry, dict):
        return False
    if q.question_type in ("op_excel", "op_access"):
        return True
    if q.section_type == "choice":
        return False
    return "_graded_answer" in cached_entry and cached_entry["_graded_answer"] == stu_ans


def resolve_prev_mastery_state(
    qid_str: str,
    mastery_recorded_ids: set[str],
    mastery_states: dict[str, dict],
    cached_entry: Optional[dict],
) -> Optional[dict]:
    if qid_str in mastery_states:
        return mastery_states[qid_str]
    if qid_str not in mastery_recorded_ids:
        return None
    if isinstance(cached_entry, dict):
        return {
            "is_correct": bool(cached_entry.get("is_correct", False)),
            "earned_score": int(cached_entry.get("earned_score", 0)),
        }
    return {"is_correct": False, "earned_score": 0}


def build_submit_summary(earned_sum: int, total_score: int, weak_tags: dict[str, int]) -> str:
    weak_sorted = [k for k, _ in sorted(weak_tags.items(), key=lambda x: x[1], reverse=True)[:3]]
    if not weak_sorted:
        return f"本次作答表现优异，总分 {earned_sum}/{total_score} 分，各知识模块掌握扎实！"
    return f"本次得分 {earned_sum}/{total_score} 分。建议重点巩固以下失分知识点：{'、'.join(weak_sorted)}。"


def _raise_revision_conflict(prev_rev: int, message: str) -> NoReturn:
    raise HTTPException(
        status_code=409,
        detail={
            "code": "draft_revision_conflict",
            "message": message,
            "current_draft_revision": prev_rev,
        },
    )


def _is_stale_client_seq(meta: dict[str, Any], client_seq: Optional[int], client_session_id: Optional[str]) -> bool:
    if client_seq is None:
        return False
    client_seqs = meta.get("client_seqs")
    if not isinstance(client_seqs, dict):
        return False
    skey = (client_session_id or "").strip() or "_default"
    if skey not in client_seqs:
        return False
    return int(client_seq) <= int(client_seqs.get(skey, 0) or 0)


def _is_unversioned_interaction_conflict(meta: dict[str, Any], ans_data: dict[str, Any], qid_str: str) -> bool:
    if not has_versioned_writes(meta):
        return False
    question_revisions = meta.get("question_revisions") or {}
    if int(question_revisions.get(qid_str) or 0) > 0:
        return True
    conf_map = meta.get("confirmed_questions")
    if isinstance(conf_map, dict) and isinstance(conf_map.get(qid_str), dict):
        return True
    sub_map = ans_data.get("submitted_answers") or {}
    grd_map = ans_data.get("graded_items") or {}
    return is_protected_office(sub_map.get(qid_str), grd_map.get(qid_str))


def ensure_interaction_not_stale(
    attempt: ItExamAttempt,
    qid_str: str,
    *,
    base_revision: Optional[int] = None,
    client_seq: Optional[int] = None,
    client_session_id: Optional[str] = None,
    snapshot_revision: Optional[int] = None,
) -> None:
    """校验单题验答 / Office 上传是否基于最新草稿版本，过期或并发冲突请求直接抛出 HTTP 409 拒绝覆盖"""
    ans_data = attempt.answers_json if isinstance(attempt.answers_json, dict) else {}
    meta = get_draft_meta(ans_data)
    prev_rev = int(meta.get("draft_revision") or 0)
    if base_revision is not None and base_revision != prev_rev:
        _raise_revision_conflict(prev_rev, "云端作答进度已有更新，请先同步最新版本后再判分或上传文件")
    if snapshot_revision is not None and prev_rev != snapshot_revision:
        _raise_revision_conflict(prev_rev, "判分期间云端作答进度已发生变化，请先同步最新版本后重试")
    if _is_stale_client_seq(meta, client_seq, client_session_id):
        _raise_revision_conflict(prev_rev, "检测到乱序或过期的客户端提交序号，请同步云端进度后重试")
    if base_revision is None and _is_unversioned_interaction_conflict(meta, ans_data, qid_str):
        _raise_revision_conflict(prev_rev, "该题目已有较新的作答记录，请同步最新版本后重试")


@dataclass(frozen=True)
class _SubmitMergeCtx:
    base_revision: Optional[int]
    invalid_future_rev: bool
    is_stale_or_unversioned: bool
    eff_base_rev: int
    norm_session: str
    client_seq: Optional[int]
    same_session_ok: bool
    conf_map: dict[str, Any]
    q_revs: dict[str, Any]
    q_writers: dict[str, Any]
    grd_map: dict[str, Any]


def _can_same_session_supersede(
    meta: dict[str, Any],
    base_revision: Optional[int],
    invalid_future_rev: bool,
    norm_session: str,
    client_seq: Optional[int],
) -> bool:
    if base_revision is None or invalid_future_rev:
        return False
    if not norm_session or norm_session == "_default" or client_seq is None:
        return False
    client_seqs = meta.get("client_seqs")
    if isinstance(client_seqs, dict) and norm_session in client_seqs:
        return int(client_seq) > int(client_seqs.get(norm_session, 0) or 0)
    return True


def _build_submit_merge_ctx(
    meta: Optional[dict[str, Any]],
    grd_map: Optional[dict[str, Any]],
    base_revision: Optional[int],
    client_seq: Optional[int],
    client_session_id: Optional[str],
) -> _SubmitMergeCtx:
    m = meta if isinstance(meta, dict) else {}
    g = grd_map if isinstance(grd_map, dict) else {}
    cur_rev = int(m.get("draft_revision") or 0)
    invalid_future_rev = base_revision is not None and base_revision > cur_rev
    is_stale = invalid_future_rev or (
        base_revision < cur_rev if base_revision is not None else cur_rev > 0
    )
    eff_base = 0 if (base_revision is None or invalid_future_rev) else int(base_revision)
    norm_session = (client_session_id or "").strip()
    return _SubmitMergeCtx(
        base_revision=base_revision,
        invalid_future_rev=invalid_future_rev,
        is_stale_or_unversioned=is_stale,
        eff_base_rev=eff_base,
        norm_session=norm_session,
        client_seq=client_seq,
        same_session_ok=_can_same_session_supersede(
            m, base_revision, invalid_future_rev, norm_session, client_seq
        ),
        conf_map=m.get("confirmed_questions") if isinstance(m.get("confirmed_questions"), dict) else {},
        q_revs=m.get("question_revisions") if isinstance(m.get("question_revisions"), dict) else {},
        q_writers=m.get("question_writers") if isinstance(m.get("question_writers"), dict) else {},
        grd_map=g,
    )


def _writer_matches_same_session(
    writer: Any, ctx: _SubmitMergeCtx, expected_rev: int
) -> bool:
    if not ctx.same_session_ok or not isinstance(writer, dict):
        return False
    if writer.get("session") != ctx.norm_session:
        return False
    writer_seq = writer.get("seq")
    if not isinstance(writer_seq, int) or isinstance(writer_seq, bool):
        return False
    if ctx.client_seq is None or int(ctx.client_seq) <= writer_seq:
        return False
    recorded_rev = int(writer.get("rev") or writer.get("revision") or 0)
    return expected_rev <= 0 or recorded_rev == expected_rev


def _is_confirmed_blocked(key: str, ctx: _SubmitMergeCtx) -> bool:
    conf_info = ctx.conf_map.get(key)
    if not isinstance(conf_info, dict):
        return False
    if conf_info.get("kind") == "office":
        return True
    conf_rev = int(conf_info.get("revision") or 0)
    if ctx.base_revision is not None and not ctx.invalid_future_rev and ctx.base_revision >= conf_rev:
        return False
    return not _writer_matches_same_session(conf_info, ctx, conf_rev)


def _is_stale_question_blocked(key: str, val: Any, prev: Any, ctx: _SubmitMergeCtx) -> bool:
    if not ctx.is_stale_or_unversioned:
        return False
    q_rev = int(ctx.q_revs.get(key, 0) or 0)
    if _writer_matches_same_session(ctx.q_writers.get(key), ctx, q_rev):
        return False
    if q_rev > ctx.eff_base_rev:
        return True
    if not ctx.q_revs and is_non_empty_answer(prev):
        return True
    return not is_non_empty_answer(val) and is_non_empty_answer(prev)


def merge_submit_answers(
    prev_map: dict[str, Any],
    incoming: dict[str, Any],
    *,
    meta: Optional[dict[str, Any]] = None,
    grd_map: Optional[dict[str, Any]] = None,
    base_revision: Optional[int] = None,
    client_seq: Optional[int] = None,
    client_session_id: Optional[str] = None,
) -> dict[str, Any]:
    """合并交卷答案：保护已阅卷 Office、已确认题与跨会话更新，同时放行同会话更高序号对未回执自动暂存的合法改写"""
    merged = dict(prev_map)
    ctx = _build_submit_merge_ctx(meta, grd_map, base_revision, client_seq, client_session_id)
    for k, v in (incoming or {}).items():
        key = str(k)
        prev = prev_map.get(key)
        if is_protected_office(prev, ctx.grd_map.get(key)):
            continue
        if _is_confirmed_blocked(key, ctx):
            continue
        if _is_stale_question_blocked(key, v, prev, ctx):
            continue
        if is_non_empty_answer(v):
            merged[key] = v
        else:
            merged.pop(key, None)
    return merged


def build_attempt_detail_payload(
    attempt: ItExamAttempt,
    q_ids: list[int],
    by_id: dict[int, Any],
) -> dict[str, Any]:
    ans_data = attempt.answers_json if isinstance(attempt.answers_json, dict) else {}
    sub_map, grd_map = ans_data.get("submitted_answers") or {}, ans_data.get("graded_items") or {}
    items = []
    for idx, qid in enumerate(q_ids, start=1):
        q = by_id.get(qid)
        if not q:
            continue
        qid_str = str(qid)
        pub = {**to_public_question(q), "analysis_md": q.analysis_md or "", "answer_json": q.answer_json}
        items.append(
            {
                "order": idx,
                "question": pub,
                "student_answer": sub_map.get(qid_str),
                "grade": strip_internal_grade_fields(grd_map.get(qid_str)),
            }
        )
    return {
        "attempt_id": attempt.id,
        "status": attempt.status,
        "title": attempt.title,
        "mode": attempt.mode,
        "paper_code": attempt.paper_code,
        "earned_score": attempt.earned_score,
        "total_score": attempt.total_score,
        "duration_seconds": attempt.duration_seconds,
        "ai_summary": attempt.ai_summary,
        "section_breakdown": ans_data.get("section_breakdown") or {},
        "started_at": attempt.started_at,
        "submitted_at": attempt.submitted_at,
        "items": items,
    }


def build_student_records_payload(
    attempts: Any,
    mastery_rows: Any,
) -> dict[str, Any]:
    module_stats: dict[str, dict[str, int]] = {}
    wrong_book = []
    for m, q in mastery_rows:
        mod = (q.knowledge_tag or "其他").split("·")[0].strip()
        st = module_stats.setdefault(mod, {"total": 0, "correct": 0})
        st["total"] += 1
        st["correct"] += 0 if m.is_wrong_book else 1
        if m.is_wrong_book:
            wrong_book.append(
                {
                    "question_id": q.id,
                    "title": q.title,
                    "section_type": q.section_type,
                    "question_type": q.question_type,
                    "knowledge_tag": q.knowledge_tag,
                    "last_score": m.last_score,
                    "max_score": m.max_score,
                    "wrong_count": m.wrong_count,
                    "last_feedback": m.last_feedback,
                    "last_practiced_at": m.last_practiced_at,
                }
            )
    return {
        "attempts": [
            {
                "id": a.id,
                "mode": a.mode,
                "paper_code": a.paper_code,
                "title": a.title,
                "earned_score": a.earned_score,
                "total_score": a.total_score,
                "duration_seconds": a.duration_seconds,
                "ai_summary": a.ai_summary,
                "submitted_at": a.submitted_at,
            }
            for a in attempts
        ],
        "module_mastery": [
            {
                "module": mod,
                "practiced": v["total"],
                "mastered": v["correct"],
                "rate": round(v["correct"] * 100.0 / v["total"], 1) if v["total"] else 0.0,
            }
            for mod, v in sorted(module_stats.items())
        ],
        "wrong_book": wrong_book[:1000],
    }
