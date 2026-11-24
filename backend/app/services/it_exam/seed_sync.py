"""信息技术会考 — 种子题库幂等同步（含并发事务咨询锁）"""

import copy
import gzip
import json
import re
from pathlib import Path
from typing import Any

from loguru import logger
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.core import FeatureFlag
from app.models.it.exam import ItExamKnowledgePoint, ItExamPaper, ItExamQuestion
from app.services.it_exam.seed_sync_merge import (
    _TRACKED_SEED_FIELDS,
    _attach_seed_meta,
    _blank_answer_set,
    _build_seed_sub_hashes,
    _extract_seed_meta,
    _field_digest,
    _fill_legacy_comp_gaps,
    _has_incomplete_comp_sub,
    _has_legacy_comp_non_whitelist_edit,
    _has_legacy_python_non_whitelist_edit,
    _has_non_wl_sub_hash_diff,
    _is_comp_sub_seed_compatible,
    _is_legacy_auto_excel_analysis,
    _is_legacy_auto_excel_steps,
    _is_legacy_python_answer_manual,
    _is_legacy_rubric_manual,
    _merge_comp_fill_synonyms,
    _merge_comp_options_preserving_manual,
    _merge_manual_rubric,
    _merge_python_blanks_answers,
    _merge_python_blanks_preserving_manual,
)
from app.services.it_exam.serializers import EXAM_ENABLED_FLAG_KEY, strip_internal_rubric_meta
from app.services.it_exam.text_cleaner import clean_question_stem

SEED_FILE = Path(__file__).resolve().parent / "seed_data.json.gz"
_DEFAULT_OPTION_RE = re.compile(r"^选项\s*[A-Za-z]$")

__all__ = [
    "SEED_FILE",
    "_attach_seed_meta",
    "_extract_seed_meta",
    "_is_question_needs_review",
    "_merge_comp_fill_synonyms",
    "_merge_python_blanks_answers",
    "_sync_papers",
    "_sync_questions",
    "ensure_seeded",
]


async def _sync_knowledge_points(db: AsyncSession, kp_items: list[dict], force_resync: bool) -> int:
    existing_kps = {
        kp.code: kp for kp in (await db.scalars(select(ItExamKnowledgePoint))).all()
    }
    added = 0
    for kp_data in kp_items:
        code = kp_data["code"]
        if code not in existing_kps:
            db.add(
                ItExamKnowledgePoint(
                    code=code,
                    module_name=kp_data["module_name"],
                    title=kp_data["title"],
                    category=kp_data.get("category", "theory"),
                    summary_md=kp_data["summary_md"],
                    sort_order=kp_data.get("sort_order", 0),
                )
            )
            added += 1
        elif force_resync:
            kp_obj = existing_kps[code]
            kp_obj.module_name = kp_data["module_name"]
            kp_obj.title = kp_data["title"]
            kp_obj.summary_md = kp_data["summary_md"]
            kp_obj.sort_order = kp_data.get("sort_order", kp_obj.sort_order)
    return added


def _build_seed_field_values(q_data: dict, q_type: str) -> dict[str, Any]:
    return {
        "title": q_data["title"],
        "knowledge_tag": q_data.get("knowledge_tag"),
        "difficulty": q_data.get("difficulty", 2),
        "score": q_data.get("score", 2),
        "stem_md": clean_question_stem(q_data["stem_md"], q_type, q_data.get("asset_filename")),
        "code_template": q_data.get("code_template"),
        "options_json": copy.deepcopy(q_data.get("options_json")),
        "answer_json": copy.deepcopy(dict(q_data.get("answer_json") or {})),
        "grading_rubric_json": strip_internal_rubric_meta(q_data.get("grading_rubric_json")),
        "analysis_md": q_data.get("analysis_md"),
    }


def _current_field_values(q_obj: ItExamQuestion) -> dict[str, Any]:
    return {
        "title": q_obj.title,
        "knowledge_tag": q_obj.knowledge_tag,
        "difficulty": q_obj.difficulty,
        "score": q_obj.score,
        "stem_md": q_obj.stem_md,
        "code_template": q_obj.code_template,
        "options_json": q_obj.options_json,
        "answer_json": dict(q_obj.answer_json or {}) if isinstance(q_obj.answer_json, dict) else q_obj.answer_json,
        "grading_rubric_json": strip_internal_rubric_meta(q_obj.grading_rubric_json),
        "analysis_md": q_obj.analysis_md,
    }


def _norm_knowledge_tag(val: Any) -> str:
    raw = str(val or "").strip()
    raw = re.sub(r"^\d+\s*[.、．]\s*", "", raw)
    return re.sub(r"[\s·•\-—/]+", "", raw).lower()


def _is_placeholder_choice_options(opts: Any) -> bool:
    if not isinstance(opts, list) or not opts:
        return True
    for item in opts:
        if not isinstance(item, dict):
            return True
        txt = str(item.get("text") or "").strip()
        if txt and not _DEFAULT_OPTION_RE.match(txt):
            return False
    return True


def _is_legacy_single_answer_manual(curr_val: Any, seed_val: Any) -> bool:
    if not isinstance(curr_val, dict):
        return False
    raw_ans = str(curr_val.get("answer") or "").strip().upper()
    if raw_ans not in ("A", "B", "C", "D"):
        return False
    seed_ans = str((seed_val or {}).get("answer") or "").strip().upper() if isinstance(seed_val, dict) else ""
    return raw_ans != seed_ans


def _is_legacy_answer_manual(
    q_type: str, curr_val: Any, seed_val: Any, stems: tuple[str, ...] = (), total_score: Any = 10
) -> bool:
    if not curr_val or (isinstance(curr_val, dict) and curr_val.get("needs_review") is True):
        return False
    if q_type == "single":
        return _is_legacy_single_answer_manual(curr_val, seed_val)
    if q_type == "op_python":
        return _is_legacy_python_answer_manual(curr_val, seed_val)
    if q_type == "op_excel" and isinstance(curr_val, dict) and set(curr_val.keys()) == {"steps"}:
        return not _is_legacy_auto_excel_steps(curr_val["steps"], stems, total_score)
    return True


def _is_legacy_options_manual(sec_type: str, q_type: str, curr_val: Any, seed_val: Any = None) -> bool:
    if not curr_val:
        return False
    if q_type == "single" or sec_type == "choice":
        return not _is_placeholder_choice_options(curr_val)
    if sec_type == "comprehensive" or q_type == "composite":
        if not isinstance(curr_val, list) or _has_incomplete_comp_sub(curr_val):
            return False
        if not isinstance(seed_val, list) or len(curr_val) != len(seed_val):
            return True
        return any(not _is_comp_sub_seed_compatible(c, s) for c, s in zip(curr_val, seed_val))
    return True


def _is_legacy_text_field_manual(
    fname: str,
    curr_val: Any,
    seed_val: Any,
    q_type: str,
    asset_filename: str | None,
    curr_rubric: Any = None,
    stems: tuple[str, ...] = (),
    total_score: Any = 10,
) -> bool:
    text_val = str(curr_val or "").strip()
    if not text_val:
        return False
    if fname == "knowledge_tag":
        return _norm_knowledge_tag(text_val) != _norm_knowledge_tag(seed_val)
    if fname == "stem_md":
        return clean_question_stem(str(curr_val), q_type, asset_filename) != str(seed_val or "")
    if fname == "analysis_md":
        if "待核对" in text_val:
            return False
        if q_type == "op_excel" and _is_legacy_auto_excel_analysis(text_val, curr_rubric, stems, total_score):
            return False
    return text_val != str(seed_val or "").strip()


def _is_legacy_field_manual(
    fname: str,
    curr_val: Any,
    seed_val: Any,
    q_type: str,
    sec_type: str,
    asset_filename: str | None,
    *,
    curr_rubric: Any = None,
    stems: tuple[str, ...] = (),
    total_score: Any = 10,
) -> bool:
    if _field_digest(curr_val) == _field_digest(seed_val):
        return False
    if fname == "answer_json":
        return _is_legacy_answer_manual(q_type, curr_val, seed_val, stems, total_score)
    if fname == "options_json":
        return _is_legacy_options_manual(sec_type, q_type, curr_val, seed_val)
    if fname == "grading_rubric_json":
        return _is_legacy_rubric_manual(curr_val, seed_val, q_type, stems, total_score)
    if fname in ("score", "difficulty"):
        return curr_val is not None and int(curr_val) > 0
    return _is_legacy_text_field_manual(
        fname, curr_val, seed_val, q_type, asset_filename, curr_rubric, stems, total_score
    )


def _mergeable_whitelist_fields(
    meta: dict[str, Any], manual_fields: set[str], q_type: str, sec_type: str
) -> set[str]:
    raw = set(meta.get("whitelist_fields") or []) - manual_fields
    allowed: set[str] = set()
    if q_type == "op_python" and "answer_json" in raw:
        allowed.add("answer_json")
    if sec_type == "comprehensive" and "options_json" in raw:
        allowed.add("options_json")
    return allowed


def _field_wl_entries(meta: dict[str, Any], fname: str) -> dict[str, list[str]]:
    wl_map = meta.get("whitelist_entries")
    if not isinstance(wl_map, dict):
        return {}
    entries = wl_map.get(fname)
    return entries if isinstance(entries, dict) else {}


def _has_whitelist_non_wl_override(
    fname: str,
    curr_vals: dict[str, Any],
    seed_vals: dict[str, Any],
    meta: dict[str, Any],
    q_type: str,
    sec_type: str,
    has_prev_hashes: bool,
) -> bool:
    field_wl = _field_wl_entries(meta, fname)
    if has_prev_hashes:
        prev_sub_map = meta.get("seed_sub_hashes")
        prev_sub = prev_sub_map.get(fname) if isinstance(prev_sub_map, dict) else None
        return isinstance(prev_sub, dict) and _has_non_wl_sub_hash_diff(fname, curr_vals[fname], prev_sub, field_wl)
    if fname == "options_json" and sec_type == "comprehensive":
        return _has_legacy_comp_non_whitelist_edit(curr_vals[fname], seed_vals[fname], field_wl)
    if fname == "answer_json" and q_type == "op_python":
        return _has_legacy_python_non_whitelist_edit(curr_vals[fname], seed_vals[fname], field_wl)
    return False


def _collect_hash_manual_fields(
    prev_hashes: dict[str, str], curr_vals: dict[str, Any], whitelist_fields: set[str]
) -> set[str]:
    return {
        fname
        for fname, prev_h in prev_hashes.items()
        if fname not in whitelist_fields and fname in curr_vals and _field_digest(curr_vals[fname]) != prev_h
    }


def _collect_legacy_manual_fields(
    q_obj: ItExamQuestion,
    curr_vals: dict[str, Any],
    seed_vals: dict[str, Any],
    q_data: dict,
    q_type: str,
    sec_type: str,
    skip: set[str],
) -> set[str]:
    stems = (str(q_data.get("stem_md") or ""), str(seed_vals.get("stem_md") or ""), str(q_obj.stem_md or ""))
    curr_rubric = curr_vals["grading_rubric_json"]
    total_score = q_obj.score if q_obj.score is not None else seed_vals["score"]
    asset_fname = q_data.get("asset_filename")
    return {
        fname
        for fname in _TRACKED_SEED_FIELDS
        if fname not in skip
        and _is_legacy_field_manual(
            fname,
            curr_vals[fname],
            seed_vals[fname],
            q_type,
            sec_type,
            asset_fname,
            curr_rubric=curr_rubric,
            stems=stems,
            total_score=total_score,
        )
    }


def _detect_manual_fields(
    q_obj: ItExamQuestion,
    meta: dict[str, Any],
    seed_vals: dict[str, Any],
    q_data: dict,
    q_type: str,
    sec_type: str,
) -> tuple[set[str], set[str], set[str]]:
    manual_fields = set(meta.get("manual_fields") or [])
    whitelist_fields = _mergeable_whitelist_fields(meta, manual_fields, q_type, sec_type)
    hybrid_fields: set[str] = set()
    prev_hashes = meta.get("seed_hashes") or {}
    has_prev_hashes = isinstance(prev_hashes, dict) and bool(prev_hashes)
    curr_vals = _current_field_values(q_obj)

    for fname in list(whitelist_fields):
        if _has_whitelist_non_wl_override(fname, curr_vals, seed_vals, meta, q_type, sec_type, has_prev_hashes):
            hybrid_fields.add(fname)
            manual_fields.add(fname)
            whitelist_fields.discard(fname)

    if has_prev_hashes:
        manual_fields |= _collect_hash_manual_fields(prev_hashes, curr_vals, whitelist_fields)
    else:
        manual_fields |= _collect_legacy_manual_fields(
            q_obj, curr_vals, seed_vals, q_data, q_type, sec_type, manual_fields | whitelist_fields
        )
    return manual_fields, whitelist_fields, hybrid_fields


def _resolve_whitelist_resync_field(
    fname: str,
    q_obj: ItExamQuestion,
    q_type: str,
    sec_type: str,
    seed_vals: dict[str, Any],
    meta: dict[str, Any],
) -> Any:
    if fname not in (meta.get("whitelist_fields") or []):
        return seed_vals[fname]
    field_wl = _field_wl_entries(meta, fname)
    if not field_wl:
        return copy.deepcopy(getattr(q_obj, fname))
    if fname == "answer_json" and q_type == "op_python":
        return _merge_python_blanks_answers(q_obj.answer_json, seed_vals[fname], field_wl)
    if fname == "options_json" and sec_type == "comprehensive":
        return _merge_comp_fill_synonyms(q_obj.options_json, seed_vals[fname], field_wl)
    return seed_vals[fname]


def _resolve_resync_field(
    fname: str,
    q_obj: ItExamQuestion,
    q_type: str,
    sec_type: str,
    seed_vals: dict[str, Any],
    manual_fields: set[str],
    hybrid_fields: set[str],
    meta: dict[str, Any],
) -> Any:
    if fname in hybrid_fields:
        field_wl = _field_wl_entries(meta, fname)
        if fname == "options_json" and sec_type == "comprehensive":
            return _merge_comp_options_preserving_manual(q_obj.options_json, seed_vals[fname], field_wl)
        if fname == "answer_json" and q_type == "op_python":
            return _merge_python_blanks_preserving_manual(q_obj.answer_json, seed_vals[fname], field_wl)
    if fname == "grading_rubric_json":
        existing_clean = strip_internal_rubric_meta(q_obj.grading_rubric_json)
        return _merge_manual_rubric(existing_clean, seed_vals[fname]) if fname in manual_fields else seed_vals[fname]
    if fname in manual_fields:
        return copy.deepcopy(getattr(q_obj, fname))
    return _resolve_whitelist_resync_field(fname, q_obj, q_type, sec_type, seed_vals, meta)


def _sync_whitelist_meta(next_meta: dict[str, Any], whitelist_fields: set[str]) -> None:
    if not whitelist_fields:
        next_meta.pop("whitelist_fields", None)
        next_meta.pop("whitelist_entries", None)
        return
    next_meta["whitelist_fields"] = sorted(whitelist_fields)
    wl_entries = next_meta.get("whitelist_entries")
    if isinstance(wl_entries, dict):
        kept = {k: v for k, v in wl_entries.items() if k in whitelist_fields}
        if kept:
            next_meta["whitelist_entries"] = kept
        else:
            next_meta.pop("whitelist_entries", None)


def _apply_question_fields(
    q_obj: ItExamQuestion,
    q_data: dict,
    preserve_manual: bool = False,
    *,
    meta: dict[str, Any] | None = None,
) -> dict[str, Any]:
    q_type = q_data.get("question_type", q_obj.question_type)
    sec_type = q_data.get("section_type", q_obj.section_type)
    seed_vals = _build_seed_field_values(q_data, q_type)
    next_meta = copy.deepcopy(meta) if meta is not None else _extract_seed_meta(q_obj.grading_rubric_json)
    if preserve_manual:
        manual_fields, whitelist_fields, hybrid_fields = _detect_manual_fields(
            q_obj, next_meta, seed_vals, q_data, q_type, sec_type
        )
        resolved = {
            fname: _resolve_resync_field(
                fname, q_obj, q_type, sec_type, seed_vals, manual_fields, hybrid_fields, next_meta
            )
            for fname in _TRACKED_SEED_FIELDS
        }
        if (
            sec_type == "comprehensive"
            and not next_meta.get("seed_hashes")
            and "options_json" not in (manual_fields | whitelist_fields)
            and _has_incomplete_comp_sub(q_obj.options_json)
        ):
            seed_options = seed_vals["options_json"]
            filled = _fill_legacy_comp_gaps(q_obj.options_json, seed_options)
            resolved["options_json"] = filled
            if filled != seed_options:
                manual_fields.add("options_json")
        if manual_fields:
            next_meta["manual_fields"] = sorted(manual_fields)
        _sync_whitelist_meta(next_meta, whitelist_fields)
    else:
        resolved = seed_vals

    next_meta["seed_hashes"] = {k: _field_digest(v) for k, v in seed_vals.items()}
    sub_hashes = _build_seed_sub_hashes(seed_vals, q_type, sec_type)
    if sub_hashes:
        next_meta["seed_sub_hashes"] = sub_hashes
    for fname in _TRACKED_SEED_FIELDS:
        if fname != "grading_rubric_json":
            setattr(q_obj, fname, resolved[fname])
    q_obj.grading_rubric_json = _attach_seed_meta(resolved["grading_rubric_json"], next_meta)
    q_obj.source_refs = q_data.get("source_refs") or []
    q_obj.appear_count = q_data.get("appear_count", 1)
    q_obj.asset_filename = q_data.get("asset_filename")
    q_obj.asset_blob_b64 = q_data.get("asset_blob_b64")
    return next_meta


def _is_python_answer_incomplete(ans: Any) -> bool:
    blanks = ans.get("blanks") if isinstance(ans, dict) else None
    return not isinstance(blanks, list) or not blanks or any(not _blank_answer_set(b) for b in blanks)


def _is_question_needs_review(q_data: dict) -> bool:
    ans = q_data.get("answer_json")
    if isinstance(ans, dict) and ans.get("needs_review") is True:
        return True
    q_type = q_data.get("question_type")
    if q_type == "single":
        raw_ans = str((ans or {}).get("answer") or "").strip().upper() if isinstance(ans, dict) else ""
        return raw_ans not in ("A", "B", "C", "D")
    if q_type == "op_python":
        return _is_python_answer_incomplete(ans)
    if q_type in ("op_excel", "op_access"):
        return not bool(q_data.get("asset_blob_b64"))
    if q_data.get("section_type") == "comprehensive" or q_type == "composite":
        return _has_incomplete_comp_sub(q_data.get("options_json"))
    return False


def _is_existing_question_incomplete(q_obj: ItExamQuestion) -> bool:
    return _is_question_needs_review(
        {
            "section_type": q_obj.section_type,
            "question_type": q_obj.question_type,
            "options_json": q_obj.options_json,
            "answer_json": q_obj.answer_json,
            "asset_blob_b64": q_obj.asset_blob_b64,
        }
    )


def _was_seed_disabled(q_obj: ItExamQuestion, meta: dict[str, Any]) -> bool:
    # 旧版撤题只写 is_active，留下入库时的哈希和两个 False；后台主动停用会写 manual_disabled=True。
    legacy_removal = (
        bool(meta.get("seed_hashes"))
        and meta.get("manual_disabled") is False
        and meta.get("disabled_by_seed") is False
    )
    return bool(meta.get("disabled_by_seed")) or legacy_removal or _is_existing_question_incomplete(q_obj)


def _resync_existing_question(q_obj: ItExamQuestion, q_data: dict) -> None:
    meta = _extract_seed_meta(q_obj.grading_rubric_json)
    if q_obj.is_active:
        meta["manual_disabled"] = False
    elif not meta.get("manual_disabled"):
        if _was_seed_disabled(q_obj, meta):
            meta["disabled_by_seed"] = True
        else:
            # 完整停用题没有可区分来源时，沿用停用状态，交给管理员确认。
            meta["manual_disabled"] = True

    next_meta = _apply_question_fields(q_obj, q_data, preserve_manual=True, meta=meta)
    if _is_existing_question_incomplete(q_obj):
        q_obj.is_active = False
        next_meta["disabled_by_seed"] = True
    else:
        if not q_obj.is_active and next_meta.get("disabled_by_seed") and not next_meta.get("manual_disabled"):
            q_obj.is_active = True
        next_meta["disabled_by_seed"] = False
    clean_rubric = strip_internal_rubric_meta(q_obj.grading_rubric_json)
    q_obj.grading_rubric_json = _attach_seed_meta(clean_rubric, next_meta)


def _disable_removed_seed_question(q_obj: ItExamQuestion) -> None:
    meta = _extract_seed_meta(q_obj.grading_rubric_json)
    if q_obj.is_active:
        meta["manual_disabled"] = False
    elif not meta.get("manual_disabled") and not _was_seed_disabled(q_obj, meta):
        meta["manual_disabled"] = True
    meta["disabled_by_seed"] = True
    q_obj.is_active = False
    clean_rubric = strip_internal_rubric_meta(q_obj.grading_rubric_json)
    q_obj.grading_rubric_json = _attach_seed_meta(clean_rubric, meta)


async def _sync_questions(db: AsyncSession, q_items: list[dict], force_resync: bool) -> tuple[int, int]:
    existing_qs = {
        q.content_hash: q for q in (await db.scalars(select(ItExamQuestion))).all()
    }
    seed_hashes: set[str] = set()
    added = 0
    updated = 0
    for q_data in q_items:
        chash = q_data["content_hash"]
        seed_hashes.add(chash)
        should_enable = not _is_question_needs_review(q_data)
        if chash not in existing_qs:
            q_obj = ItExamQuestion(
                section_type=q_data["section_type"],
                question_type=q_data["question_type"],
                content_hash=chash,
                title=q_data["title"],
                stem_md=q_data["stem_md"],
                answer_json=q_data.get("answer_json") or {},
                is_active=should_enable,
            )
            _apply_question_fields(
                q_obj,
                q_data,
                meta={"disabled_by_seed": not should_enable, "manual_disabled": False},
            )
            db.add(q_obj)
            existing_qs[chash] = q_obj
            added += 1
        elif force_resync:
            _resync_existing_question(existing_qs[chash], q_data)
            updated += 1
    if force_resync:
        for chash, q_obj in existing_qs.items():
            if not chash.startswith("adm_") and chash not in seed_hashes:
                _disable_removed_seed_question(q_obj)
    return added, updated


def _resolve_paper_total_score(
    p_data: dict,
    q_hashes: list[str],
    hash_to_info: dict[str, tuple[int, int]],
) -> int:
    if q_hashes and all(h in hash_to_info for h in q_hashes):
        return sum(hash_to_info[h][1] for h in q_hashes)
    return int(p_data.get("total_score", 100))


def _sync_one_paper(
    db: AsyncSession,
    p_data: dict,
    hash_to_info: dict[str, tuple[int, int]],
    existing_papers: dict[str, ItExamPaper],
    force_resync: bool,
) -> int:
    p_code = p_data["code"]
    q_hashes = list(p_data.get("question_hashes") or [])
    q_ids = [hash_to_info[h][0] for h in q_hashes if h in hash_to_info]
    total_score = _resolve_paper_total_score(p_data, q_hashes, hash_to_info)
    if p_code not in existing_papers:
        db.add(
            ItExamPaper(
                code=p_code,
                title=p_data["title"],
                year_label=p_data.get("year_label") or "2026汇编",
                duration_minutes=p_data.get("duration_minutes", 45),
                total_score=total_score,
                question_ids_json=q_ids,
            )
        )
        return 1
    if force_resync:
        p_obj = existing_papers[p_code]
        p_obj.title = p_data["title"]
        p_obj.year_label = p_data.get("year_label") or p_obj.year_label or "2026汇编"
        p_obj.duration_minutes = p_data.get("duration_minutes", 45)
        p_obj.total_score = total_score
        p_obj.question_ids_json = q_ids
    return 0


async def _sync_papers(db: AsyncSession, paper_items: list[dict], force_resync: bool) -> int:
    hash_to_info = {
        row[0]: (row[1], int(row[2] or 0))
        for row in (
            await db.execute(select(ItExamQuestion.content_hash, ItExamQuestion.id, ItExamQuestion.score))
        ).all()
    }
    existing_papers = {
        p.code: p for p in (await db.scalars(select(ItExamPaper))).all()
    }
    added = sum(
        _sync_one_paper(db, p_data, hash_to_info, existing_papers, force_resync)
        for p_data in paper_items
    )
    if force_resync:
        valid_codes = {p_data["code"] for p_data in paper_items}
        for p_code, p_obj in existing_papers.items():
            if p_code not in valid_codes:
                await db.delete(p_obj)
    return added


async def ensure_seeded(db: AsyncSession, force_resync: bool = False) -> dict:
    """首次访问或管理员触发时，自动将去重后的 Obsidian 会考种子包入库（带事务咨询锁防并发冲突）"""
    existing_q_count = await db.scalar(select(func.count(ItExamQuestion.id))) or 0
    if existing_q_count > 0 and not force_resync:
        return {"seeded": False, "existing_questions": existing_q_count}

    if not SEED_FILE.exists():
        logger.warning(f"IT Exam seed file not found: {SEED_FILE}")
        return {"seeded": False, "existing_questions": existing_q_count}

    try:
        await db.execute(text("SELECT pg_advisory_xact_lock(20261121)"))
    except Exception:
        pass

    existing_q_count = await db.scalar(select(func.count(ItExamQuestion.id))) or 0
    if existing_q_count > 0 and not force_resync:
        return {"seeded": False, "existing_questions": existing_q_count}

    with gzip.open(SEED_FILE, "rt", encoding="utf-8") as gz:
        payload = json.load(gz)

    added_kps = await _sync_knowledge_points(db, payload.get("knowledge_points", []), force_resync)
    added_questions, updated_questions = await _sync_questions(db, payload.get("questions", []), force_resync)
    await db.flush()
    added_papers = await _sync_papers(db, payload.get("papers", []), force_resync)

    flag = await db.scalar(select(FeatureFlag).where(FeatureFlag.key == EXAM_ENABLED_FLAG_KEY))
    if not flag:
        db.add(FeatureFlag(key=EXAM_ENABLED_FLAG_KEY, value={"enabled": True}))

    await db.commit()
    total_after = await db.scalar(select(func.count(ItExamQuestion.id))) or 0
    logger.info(
        f"IT Exam seed synced: +{added_kps} KPs, +{added_questions} new questions, "
        f"~{updated_questions} updated, +{added_papers} papers (total={total_after})"
    )
    return {
        "seeded": True,
        "added_knowledge_points": added_kps,
        "added_questions": added_questions,
        "updated_questions": updated_questions,
        "added_papers": added_papers,
        "total_questions": total_after,
    }
