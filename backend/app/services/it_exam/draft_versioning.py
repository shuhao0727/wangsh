"""信息技术会考 — 草稿版本并发保护、已验答保护与服务端权威计时辅助模块"""

from datetime import datetime, timezone
import math
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.it.exam import ItExamAttempt, ItExamPaper
from app.schemas.it.exam import SaveDraftRequest


def compute_server_elapsed_float(attempt: ItExamAttempt, now: Optional[datetime] = None) -> float:
    started = attempt.started_at
    if not started:
        return 0.0
    curr = now or datetime.now(timezone.utc)
    s_dt = started.replace(tzinfo=timezone.utc) if started.tzinfo is None else started
    c_dt = curr.replace(tzinfo=timezone.utc) if curr.tzinfo is None else curr
    return max(0.0, (c_dt - s_dt).total_seconds())


def compute_server_elapsed_seconds(attempt: ItExamAttempt, now: Optional[datetime] = None) -> int:
    return int(compute_server_elapsed_float(attempt, now))


def compute_remaining_seconds(duration_minutes: int, elapsed_seconds: float | int) -> Optional[int]:
    if duration_minutes <= 0:
        return None
    rem_float = max(0.0, float(int(duration_minutes) * 60) - max(0.0, float(elapsed_seconds)))
    return int(math.ceil(rem_float))


def is_mock_expired(
    attempt: ItExamAttempt,
    duration_minutes: int,
    *,
    grace_seconds: float = 0.0,
    now: Optional[datetime] = None,
) -> tuple[bool, float]:
    exact_elapsed = compute_server_elapsed_float(attempt, now)
    if duration_minutes <= 0:
        return False, exact_elapsed
    return exact_elapsed >= float(int(duration_minutes) * 60) + float(grace_seconds), exact_elapsed


def compute_authoritative_elapsed(
    attempt: ItExamAttempt,
    duration_minutes: int,
    *,
    client_duration_seconds: Optional[int] = None,
    now: Optional[datetime] = None,
) -> int:
    """计算权威已用时：
    - 计时模考（duration_minutes > 0）：严格由服务端墙钟推导并钳制在 [0, duration_minutes*60]；
    - 非计时练习（duration_minutes <= 0）：以已落盘活跃用时为下界，客户端上报按墙钟上界 (+5s) 钳制，
      既避免暂停恢复后跳变至墙钟差值，又阻止伪造超大用时。
    """
    server_elapsed = compute_server_elapsed_seconds(attempt, now)
    if duration_minutes > 0:
        return min(max(0, server_elapsed), int(duration_minutes) * 60)
    prev_dur = max(0, int(attempt.duration_seconds or 0))
    if client_duration_seconds is None:
        return prev_dur
    ceiling = max(prev_dur, server_elapsed + 5)
    clamped_client = min(max(0, int(client_duration_seconds)), ceiling)
    return max(prev_dur, clamped_client)


async def resolve_mock_duration_minutes(
    db: AsyncSession, attempt: ItExamAttempt, ans_data: dict[str, Any]
) -> int:
    if attempt.mode not in ("mock_random", "mock_paper"):
        return 0
    meta = ans_data.get("_meta")
    if isinstance(meta, dict) and meta.get("duration_minutes"):
        return int(meta["duration_minutes"])
    if attempt.paper_code:
        paper = await db.scalar(select(ItExamPaper).where(ItExamPaper.code == attempt.paper_code))
        if paper and paper.duration_minutes:
            return int(paper.duration_minutes)
    return 45


def get_draft_meta(ans_data: Any) -> dict[str, Any]:
    meta = ans_data.get("_meta") if isinstance(ans_data, dict) else None
    return dict(meta) if isinstance(meta, dict) else {}


def get_draft_revision(ans_data: Any) -> int:
    return int(get_draft_meta(ans_data).get("draft_revision") or 0)


def get_attempt_question_writers(ans_data: dict[str, Any], question_ids: list[int]) -> dict[str, Any]:
    writers = get_draft_meta(ans_data).get("question_writers") or {}
    return {
        key: {field: writers[key][field] for field in ("session", "seq", "rev")}
        for qid in question_ids if (key := str(qid)) in writers
    }


def is_non_empty_answer(val: Any) -> bool:
    if val is None:
        return False
    if isinstance(val, bool):
        return True
    if isinstance(val, str):
        return bool(val.strip())
    if isinstance(val, list):
        return any(is_non_empty_answer(item) for item in val)
    if isinstance(val, dict):
        if "uploaded_filename" in val:
            return bool(str(val.get("uploaded_filename") or "").strip())
        return any(is_non_empty_answer(v) for v in val.values())
    return True


def _record_question_writers(
    meta: dict[str, Any],
    keys: set[str] | list[str],
    next_rev: int,
    client_session_id: Optional[str],
    client_seq: Optional[int],
) -> dict[str, Any]:
    q_writers = dict(meta.get("question_writers") or {})
    norm_sess = (client_session_id or "").strip()
    if norm_sess and norm_sess != "_default" and client_seq is not None:
        entry: dict[str, Any] = {"session": norm_sess, "seq": int(client_seq), "rev": next_rev}
    else:
        entry = {"session": None, "seq": None, "rev": next_rev}
    for k in keys:
        q_writers[k] = dict(entry)
    meta["question_writers"] = q_writers
    return q_writers


def bump_confirmed_meta(
    attempt: ItExamAttempt,
    ans_data: dict[str, Any],
    qid_str: str,
    kind: str,
    duration_minutes: int = 0,
    *,
    base_revision: Optional[int] = None,
    client_seq: Optional[int] = None,
    client_session_id: Optional[str] = None,
    now: Optional[datetime] = None,
) -> int:
    """记录单题验答或 Office 上传确认元信息，推进草稿版本、单题修订号与写入者元信息"""
    meta = get_draft_meta(ans_data)
    next_rev = int(meta.get("draft_revision") or 0) + 1
    eff_elapsed = compute_authoritative_elapsed(attempt, duration_minutes, now=now)
    prev_last_dur = int(meta.get("last_draft_duration_seconds") or 0)
    conf_dur = max(prev_last_dur, eff_elapsed)
    norm_sess = (client_session_id or "").strip()
    conf_entry: dict[str, Any] = {"revision": next_rev, "duration_seconds": conf_dur, "kind": kind}
    if norm_sess and norm_sess != "_default" and client_seq is not None:
        conf_entry.update({"session": norm_sess, "seq": int(client_seq), "rev": next_rev})
    conf_map = dict(meta.get("confirmed_questions") or {})
    conf_map[qid_str] = conf_entry
    q_revs = dict(meta.get("question_revisions") or {})
    q_revs[qid_str] = next_rev
    _record_question_writers(meta, [qid_str], next_rev, client_session_id, client_seq)
    if base_revision is not None:
        meta["has_versioned_draft"] = True
    if client_seq is not None:
        skey = norm_sess or "_default"
        seqs = dict(meta.get("client_seqs") or {})
        seqs[skey] = max(int(seqs.get(skey, 0) or 0), int(client_seq))
        meta["client_seqs"] = dict(list(seqs.items())[-20:])
    meta.update(
        {
            "draft_revision": next_rev,
            "last_confirmed_revision": next_rev,
            "last_foreign_revision": next_rev,
            "last_draft_session": None,
            "last_draft_duration_seconds": conf_dur,
            "confirmed_questions": conf_map,
            "question_revisions": q_revs,
        }
    )
    ans_data["_meta"] = meta
    attempt.duration_seconds = eff_elapsed
    return next_rev


def invalidate_stale_draft_grades(
    grd_map: dict[str, Any],
    old_sub: dict[str, Any],
    new_sub: dict[str, Any],
    changed_keys: set[str],
) -> None:
    for qid_str in changed_keys:
        cached = grd_map.get(qid_str)
        if isinstance(cached, dict) and cached.get("question_type") not in ("op_excel", "op_access"):
            if new_sub.get(qid_str) != cached.get("_graded_answer", old_sub.get(qid_str)):
                grd_map.pop(qid_str, None)


def req_base_rev(req: SaveDraftRequest) -> Optional[int]:
    return req.base_revision if req.base_revision is not None else req.draft_revision


def req_session_key(req: SaveDraftRequest) -> str:
    return (req.client_session_id or "").strip() or "_default"


def allow_same_session_pipeline(
    meta: dict[str, Any], req: SaveDraftRequest, skey: str, base_rev: int
) -> bool:
    if req.client_seq is None or skey == "_default" or meta.get("last_draft_session") != skey:
        return False
    floor_rev = max(
        int(meta.get("last_foreign_revision") or 0),
        int(meta.get("last_confirmed_revision") or 0),
    )
    return base_rev >= floor_rev


def _prev_client_seq(meta: dict[str, Any], skey: str) -> int:
    client_seqs = meta.get("client_seqs")
    if not isinstance(client_seqs, dict):
        return 0
    return int(client_seqs.get(skey, 0) or 0)


def check_draft_staleness(meta: dict[str, Any], req: SaveDraftRequest) -> Optional[str]:
    skey = req_session_key(req)
    if req.client_seq is not None and int(req.client_seq) <= _prev_client_seq(meta, skey):
        return "stale_client_seq"
    base_rev = req_base_rev(req)
    cur_rev = int(meta.get("draft_revision") or 0)
    if base_rev is not None:
        if base_rev > cur_rev:
            return "revision_mismatch"
        if base_rev < cur_rev and not allow_same_session_pipeline(meta, req, skey, base_rev):
            return "stale_revision"
        return None
    last_dur = int(meta.get("last_draft_duration_seconds") or 0)
    is_active_latest_session = (
        req.client_seq is not None
        and skey != "_default"
        and meta.get("last_draft_session") == skey
    )
    if not is_active_latest_session and int(req.duration_seconds or 0) < last_dur:
        return "stale_duration"
    return None


def is_protected_office(old_val: Any, cached_grade: Any) -> bool:
    if not isinstance(old_val, dict) or not str(old_val.get("uploaded_filename") or "").strip():
        return False
    return bool(old_val.get("graded")) or (
        isinstance(cached_grade, dict) and cached_grade.get("question_type") in ("op_excel", "op_access")
    )


def has_versioned_writes(meta: dict[str, Any]) -> bool:
    if meta.get("has_versioned_draft"):
        return True
    if meta.get("client_seqs"):
        return True
    last_sess = meta.get("last_draft_session")
    return last_sess not in (None, "", "_default")


_has_versioned_writes = has_versioned_writes


def _is_confirmed_entry_protected(meta: dict[str, Any], key: str, base_rev: Optional[int]) -> bool:
    conf_map = meta.get("confirmed_questions")
    if not isinstance(conf_map, dict):
        return False
    info = conf_map.get(key)
    if not isinstance(info, dict):
        return False
    if info.get("kind") == "office":
        return True
    if base_rev is None:
        return True
    return base_rev < int(info.get("revision") or 0)


def _is_unversioned_write_protected(meta: dict[str, Any], key: str, old_val: Any) -> bool:
    if not has_versioned_writes(meta):
        return False
    if is_non_empty_answer(old_val):
        return True
    q_revs = meta.get("question_revisions")
    if not isinstance(q_revs, dict):
        return False
    return int(q_revs.get(key, 0) or 0) > 0


def should_protect_confirmed(
    meta: dict[str, Any],
    req: SaveDraftRequest,
    key: str,
    val: Any,
    old_sub: dict[str, Any],
    grd_map: dict[str, Any],
) -> bool:
    """已确认（验答/Office上传）与已版本化题目保护：
    - 已阅卷 Office 题目始终受保护；
    - 已验答题目无版本调用方一律不得覆盖，带版本调用方必须已观测到确认版本；
    - 若答卷已存在版本化写入，无版本调用方不得覆盖/清空已有非空答案或曾在版本化修订中改动过的题目。
    """
    old_val = old_sub.get(key)
    if is_protected_office(old_val, grd_map.get(key)):
        return val != old_val
    norm_in = val if is_non_empty_answer(val) else None
    norm_old = old_val if is_non_empty_answer(old_val) else None
    if norm_in == norm_old:
        return False
    base_rev = req_base_rev(req)
    if _is_confirmed_entry_protected(meta, key, base_rev):
        return True
    return base_rev is None and _is_unversioned_write_protected(meta, key, old_val)


def resolve_protection_reason(
    meta: dict[str, Any],
    protected: set[str],
    old_sub: dict[str, Any],
    grd_map: dict[str, Any],
) -> str:
    conf_map = meta.get("confirmed_questions")
    for key in protected:
        if isinstance(conf_map, dict) and isinstance(conf_map.get(key), dict):
            return "confirmed_answer_protected"
        if is_protected_office(old_sub.get(key), grd_map.get(key)):
            return "confirmed_answer_protected"
    return "versioned_answer_protected"


def bump_draft_meta(
    meta: dict[str, Any],
    req: SaveDraftRequest,
    cleared_conf: set[str],
    *,
    authoritative_duration: Optional[int] = None,
) -> int:
    cur_rev, skey = int(meta.get("draft_revision") or 0), req_session_key(req)
    next_rev = cur_rev + 1
    if req_base_rev(req) is not None:
        meta["has_versioned_draft"] = True
    if meta.get("last_draft_session") != skey:
        meta.update({"last_foreign_revision": cur_rev, "last_draft_session": skey})
    if req.client_seq is not None:
        seqs = dict(meta.get("client_seqs") or {})
        seqs[skey] = max(int(seqs.get(skey, 0) or 0), int(req.client_seq))
        meta["client_seqs"] = dict(list(seqs.items())[-20:])
    eff_dur = max(0, int(authoritative_duration)) if authoritative_duration is not None else 0
    meta["last_draft_duration_seconds"] = max(
        int(meta.get("last_draft_duration_seconds") or 0), eff_dur
    )
    if cleared_conf:
        if isinstance(meta.get("confirmed_questions"), dict):
            meta["confirmed_questions"] = {
                k: v for k, v in meta["confirmed_questions"].items() if k not in cleared_conf
            }
        q_revs = dict(meta.get("question_revisions") or {})
        for k in cleared_conf:
            q_revs[k] = next_rev
        meta["question_revisions"] = q_revs
        _record_question_writers(meta, cleared_conf, next_rev, req.client_session_id, req.client_seq)
    meta["draft_revision"] = next_rev
    return next_rev


def apply_draft_answers(
    meta: dict[str, Any],
    req: SaveDraftRequest,
    old_sub: dict[str, Any],
    grd_map: dict[str, Any],
) -> tuple[dict[str, Any], set[str], set[str]]:
    sub_map, changed, protected = dict(old_sub), set(), set()
    for k, v in (req.answers or {}).items():
        key = str(k)
        if isinstance(v, dict) and "uploaded_filename" in v and {"file_retained": False, **v} == old_sub.get(key):
            # 旧版草稿可能省略 file_retained；相同回执沿用服务端保存的值。
            continue
        if should_protect_confirmed(meta, req, key, v, old_sub, grd_map):
            protected.add(key)
            continue
        changed.add(key)
        if is_non_empty_answer(v):
            sub_map[key] = v
        else:
            sub_map.pop(key, None)
    return sub_map, changed, protected


def _normalize_flag_ids(raw_flags: Any) -> list[int]:
    return sorted({int(x) for x in (raw_flags or ())})


def merge_draft_payload(
    raw_ans: Any,
    req: SaveDraftRequest,
    *,
    authoritative_duration: Optional[int] = None,
) -> tuple[dict[str, Any], set[str], bool]:
    ans_data = dict(raw_ans or {"submitted_answers": {}, "graded_items": {}, "mastery_recorded_ids": []})
    meta = get_draft_meta(ans_data)
    old_sub = dict(ans_data.get("submitted_answers") or {})
    grd_map = dict(ans_data.get("graded_items") or {})
    sub_map, changed, protected = apply_draft_answers(meta, req, old_sub, grd_map)
    invalidate_stale_draft_grades(grd_map, old_sub, sub_map, changed)
    new_flags = _normalize_flag_ids(req.flagged_ids)
    old_flags = _normalize_flag_ids(ans_data.get("flagged_ids"))
    if protected and sub_map == old_sub:
        return ans_data, protected, False
    cleared_conf = {k for k in changed if sub_map.get(k) != old_sub.get(k)}
    bump_draft_meta(meta, req, cleared_conf, authoritative_duration=authoritative_duration)
    ans_data.update(
        {
            "submitted_answers": sub_map,
            "graded_items": grd_map,
            "flagged_ids": old_flags if protected else new_flags,
            "_meta": meta,
        }
    )
    if not protected and req.current_index is not None:
        ans_data["current_index"] = int(req.current_index)
    return ans_data, protected, True


def build_draft_response(
    aid: int,
    dur: int,
    mins: int,
    rev: int,
    *,
    saved: bool,
    reason: Optional[str] = None,
    protected: set[str] | None = None,
    elapsed_float: Optional[float] = None,
) -> dict[str, Any]:
    rem_basis: float | int = elapsed_float if elapsed_float is not None else dur
    res: dict[str, Any] = {
        "saved": saved,
        "applied": saved,
        "stale": not saved,
        "attempt_id": aid,
        "duration_seconds": dur,
        "elapsed_seconds": dur,
        "remaining_seconds": compute_remaining_seconds(mins, rem_basis),
        "draft_revision": rev,
    }
    if reason:
        res["reason"] = reason
    if protected:
        res["protected_question_ids"] = sorted(int(k) for k in protected if k.isdigit())
    return res
