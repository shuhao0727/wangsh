"""信息技术会考判分引擎：Excel / Access 内存结构化判分协调器（即判即焚不落盘）"""

import asyncio
import base64
import hashlib
import io
import json
import zipfile
import zlib
from typing import Any, Optional

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.it.exam import ItExamQuestion
from app.services.it_exam.grading_access import (
    _evaluate_one_access_step,
    _extract_accdb_tokens_in_memory,
    _parse_access_database,
)
from app.services.it_exam.grading_excel import (
    _analyze_excel_bytes_in_memory,
    _compute_excel_deltas,
    _evaluate_one_excel_step,
)
from app.services.it_exam.grading_python import _clamp_reviewed_component_score, rescale_sub_items, scale_question_score

MAX_ZIP_MEMBERS = 250
MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024  # 50MB 防 Zip Bomb 内存膨胀

__all__ = [
    "MAX_UNCOMPRESSED_BYTES",
    "MAX_ZIP_MEMBERS",
    "_analyze_excel_bytes_in_memory",
    "_extract_accdb_tokens_in_memory",
    "_parse_access_database",
    "_unpack_and_validate_office_bytes",
    "grade_uploaded_office_file",
]


def _find_zip_member(names: list[str], suffixes: tuple[str, ...]) -> Optional[str]:
    return next(
        (n for n in names if n.lower().endswith(suffixes) and not n.startswith("__MACOSX")),
        None,
    )


def _unpack_and_validate_office_bytes(question_type: str, file_bytes: bytes) -> tuple[bytes, Optional[str]]:
    """校验 Zip Bomb 边界，并在学生上传了外层 .zip 压缩包时自动提取内部的 .xlsx / .accdb / .mdb 字节流"""
    if not file_bytes:
        return b"", "上传的文件为空，请重新选择作答后的文件上传。"
    if file_bytes[:4] != b"PK\x03\x04":
        return file_bytes, None

    try:
        with zipfile.ZipFile(io.BytesIO(file_bytes)) as zf:
            infos = zf.infolist()
            if len(infos) > MAX_ZIP_MEMBERS:
                return b"", f"上传压缩包内文件数量过多（超过 {MAX_ZIP_MEMBERS} 个），已拒绝解析。"
            if sum(info.file_size for info in infos) > MAX_UNCOMPRESSED_BYTES:
                return b"", "上传文件解压后体积超过 50MB 安全上限，已拒绝解析。"
            names = zf.namelist()
            if question_type == "op_access":
                acc_member = _find_zip_member(names, (".accdb", ".mdb"))
                if not acc_member:
                    return b"", "上传的 .zip 压缩包中未找到 .accdb 或 .mdb 数据库文件。"
                return zf.read(acc_member), None
            if question_type == "op_excel" and "[Content_Types].xml" not in names:
                xls_member = _find_zip_member(names, (".xlsx",))
                if not xls_member:
                    return b"", "上传的 .zip 压缩包中未找到 .xlsx 工作簿文件。"
                return _unpack_and_validate_office_bytes("op_excel", zf.read(xls_member))
    except zipfile.BadZipFile:
        return b"", "上传的 .xlsx 或 .zip 文件已损坏，无法解析。"
    return file_bytes, None


def _load_initial_asset_bytes(question: ItExamQuestion) -> Optional[bytes]:
    blob_b64 = getattr(question, "asset_blob_b64", None)
    if not blob_b64:
        return None
    try:
        raw = zlib.decompress(base64.b64decode(blob_b64))
    except Exception:
        return None
    unpacked, err = _unpack_and_validate_office_bytes(question.question_type, raw)
    return None if err else unpacked


def _compute_office_raw_max(step_results: list[dict], fallback_score: int) -> float:
    raw_max = sum(float(r.get("max_score") or 0) for r in step_results)
    return raw_max if raw_max > 0 else float(fallback_score or 0)


def _scale_office_score(raw_earned: float, raw_max: float, target_score: Any) -> tuple[int | float, int | float, bool]:
    return scale_question_score(raw_earned, raw_max, target_score)


async def _apply_office_ai_review(
    db: AsyncSession,
    question: ItExamQuestion,
    filename: str,
    step_results: list[dict],
    summary_for_ai: dict,
    earned_total: float,
    agent_id: Optional[int],
    *,
    raw_max: Optional[float] = None,
) -> tuple[float, str]:
    target_raw_max = raw_max if raw_max is not None else float(question.score or 0)
    if (target_raw_max > 0 and earned_total >= target_raw_max - 1e-6) or not agent_id:
        return earned_total, ""
    from app.services.it_exam import grading as _grading_mod

    prompt = f"""你是一位高中信息技术操作题阅卷教师。学生上传了「{filename}」（{question.question_type}）。
【题目要求】
{question.stem_md}

【初步步骤判分】
{json.dumps(step_results, ensure_ascii=False, indent=2)}

【文件内存结构特征摘要】
{json.dumps(summary_for_ai, ensure_ascii=False, indent=2)}

请复核各步骤得分并给出针对未得分步骤的改进建议（60字以内），只输出 JSON：
{{"step_scores": [各步骤复核后的得分数字], "feedback": "针对学生操作缺漏的具体指导建议"}}"""
    ai_res = await _grading_mod._call_ai_grading_agent(db, agent_id, prompt)
    if not ai_res:
        return earned_total, ""
    if isinstance(ai_res.get("step_scores"), list) and len(ai_res["step_scores"]) == len(step_results):
        for sr, ai_sc in zip(step_results, ai_res["step_scores"]):
            sr["earned_score"] = _clamp_reviewed_component_score(ai_sc, sr["earned_score"], sr["max_score"])
            sr["is_correct"] = sr["earned_score"] >= sr["max_score"]
        earned_total = sum(sr["earned_score"] for sr in step_results)
    return earned_total, str(ai_res.get("feedback") or "").strip()


def _build_office_error_response(
    question: ItExamQuestion,
    feedback: str,
    step_results: Optional[list] = None,
    *,
    parse_error: bool = False,
) -> dict:
    steps_out = step_results or []
    raw_max = _compute_office_raw_max(steps_out, question.score)
    _, max_sc, _ = _scale_office_score(0.0, raw_max, question.score)
    rescale_sub_items(steps_out, 0.0, raw_max, max_sc, 0)
    payload: dict[str, Any] = {
        "question_id": question.id,
        "section_type": "operation",
        "question_type": question.question_type,
        "earned_score": 0,
        "max_score": max_sc,
        "is_correct": False,
        "step_results": steps_out,
        "feedback": feedback,
        "analysis_md": question.analysis_md or "",
    }
    if parse_error:
        payload["parse_error"] = True
    return payload


def _build_unmodified_steps(steps_spec: list[dict]) -> list[dict]:
    return [
        {
            "index": s.get("index", idx + 1),
            "desc": s.get("desc", ""),
            "earned_score": 0,
            "max_score": s.get("score", 2.5),
            "is_correct": False,
            "comment": "检测到上传文件与原始素材完全相同（未做任何修改或未保存）",
        }
        for idx, s in enumerate(steps_spec)
    ]


def _resolve_initial_excel_snapshot(question: ItExamQuestion, rubric: dict) -> dict:
    init_bytes = _load_initial_asset_bytes(question)
    if init_bytes:
        try:
            return _analyze_excel_bytes_in_memory(init_bytes)
        except Exception:
            pass
    return rubric.get("initial_snapshot") or {}


async def _grade_excel_bytes(
    question: ItExamQuestion, file_bytes: bytes, rubric: dict, steps_spec: list[dict]
) -> tuple[Optional[list[dict]], Optional[dict], Optional[dict]]:
    try:
        up_snap = await asyncio.to_thread(_analyze_excel_bytes_in_memory, file_bytes)
    except Exception as exc:
        return None, None, _build_office_error_response(
            question, f"无法解析上传的 Excel 工作簿（请确认格式为 .xlsx）：{exc}", parse_error=True
        )
    init_snap = await asyncio.to_thread(_resolve_initial_excel_snapshot, question, rubric)
    init_sheets = rubric.get("initial_sheets") or init_snap.get("sheet_names") or []
    deltas = _compute_excel_deltas(up_snap, init_snap, init_sheets)
    summary_for_ai = {
        "sheet_names": up_snap["sheet_names"],
        "initial_sheets": init_sheets,
        "added_formulas": deltas["added_formulas"][:25],
        "merged_ranges": up_snap["merged_ranges"][:15],
        "charts_count": up_snap["charts_count"],
        "autofilter_refs": up_snap["autofilter_refs"],
        "hidden_row_count": up_snap["hidden_row_count"],
        "rows_changed": deltas["has_rows_changed"],
    }
    step_results = [_evaluate_one_excel_step(s, up_snap, init_snap, init_sheets, deltas) for s in steps_spec]
    return step_results, summary_for_ai, None


def _summarize_access_tables_for_ai(db_struct: dict) -> dict:
    return {
        name: {
            "columns": [c["name"] for c in tbl["columns"]],
            "primary_keys": tbl["primary_keys"],
            "row_count": tbl["row_count"],
            "has_order_by": bool(tbl.get("order_by")),
        }
        for name, tbl in db_struct["tables"].items()
    }


async def _grade_access_bytes(
    question: ItExamQuestion, file_bytes: bytes, rubric: dict, steps_spec: list[dict]
) -> tuple[Optional[list[dict]], Optional[dict], Optional[dict]]:
    up_db = await asyncio.to_thread(_parse_access_database, file_bytes)
    if up_db is None:
        return None, None, _build_office_error_response(
            question, "上传的文件不是有效或完整的 Access 数据库文件（.accdb / .mdb）。", parse_error=True
        )
    init_bytes = _load_initial_asset_bytes(question)
    init_db = await asyncio.to_thread(_parse_access_database, init_bytes) if init_bytes else None
    summary_for_ai = {
        "tables": _summarize_access_tables_for_ai(up_db),
        "initial_tables": _summarize_access_tables_for_ai(init_db) if init_db else {},
    }
    step_results = [_evaluate_one_access_step(s, up_db, init_db) for s in steps_spec]
    return step_results, summary_for_ai, None


async def grade_uploaded_office_file(
    db: AsyncSession,
    question: ItExamQuestion,
    filename: str,
    file_bytes: bytes,
    agent_id: Optional[int] = None,
) -> dict:
    """在内存中即时解析并判分上传的 Excel (.xlsx) 或 Access (.accdb) 文件（兼容外层 .zip 素材包），判完即弃不落盘"""
    rubric = question.grading_rubric_json or {}
    init_sha = rubric.get("initial_sha256", "")
    steps_spec: list[dict] = rubric.get("steps") or (question.answer_json or {}).get("steps") or []

    unpacked_bytes, unpack_err = await asyncio.to_thread(
        _unpack_and_validate_office_bytes, question.question_type, file_bytes
    )
    if unpack_err:
        return _build_office_error_response(question, unpack_err, parse_error=True)

    file_bytes = unpacked_bytes
    if init_sha and hashlib.sha256(file_bytes).hexdigest() == init_sha:
        return _build_office_error_response(
            question,
            "上传的文件与原始未作答素材完全相同，请在本地软件中完成操作并【保存】后再上传。",
            _build_unmodified_steps(steps_spec),
            parse_error=False,
        )

    grader = _grade_excel_bytes if question.question_type == "op_excel" else _grade_access_bytes
    step_results, summary_for_ai, err_resp = await grader(question, file_bytes, rubric, steps_spec)
    if err_resp is not None or step_results is None or summary_for_ai is None:
        return err_resp or _build_office_error_response(question, "无法完成操作文件解析。", parse_error=True)

    raw_max = _compute_office_raw_max(step_results, question.score)
    earned_total = sum(r["earned_score"] for r in step_results)
    earned_total, ai_feedback = await _apply_office_ai_review(
        db, question, filename, step_results, summary_for_ai, earned_total, agent_id, raw_max=raw_max
    )
    return _build_office_success_response(question, step_results, earned_total, ai_feedback, raw_max=raw_max)


def _build_office_success_response(
    question: ItExamQuestion,
    step_results: list[dict],
    earned_total: float,
    ai_feedback: str,
    *,
    raw_max: Optional[float] = None,
) -> dict:
    eff_raw_max = raw_max if raw_max is not None else _compute_office_raw_max(step_results, question.score)
    earned_val, max_sc, is_all_correct = _scale_office_score(earned_total, eff_raw_max, question.score)
    rescale_sub_items(step_results, earned_total, eff_raw_max, max_sc, earned_val)
    default_msg = (
        f"操作文件核验通过！共得 {earned_val}/{max_sc} 分（上传文件已在内存阅卷后自动销毁）。"
        if is_all_correct
        else f"操作文件已完成内存阅卷（文件不落盘保留），共得 {earned_val}/{max_sc} 分，请查看各步骤得分明细。"
    )
    return {
        "question_id": question.id,
        "section_type": "operation",
        "question_type": question.question_type,
        "earned_score": earned_val,
        "max_score": max_sc,
        "is_correct": is_all_correct,
        "step_results": step_results,
        "feedback": ai_feedback or default_msg,
        "analysis_md": question.analysis_md or "",
        "knowledge_tag": question.knowledge_tag,
    }
