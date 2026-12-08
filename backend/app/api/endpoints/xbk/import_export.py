import asyncio
import io
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Annotated, Any, Dict, List, Literal, Optional, Tuple

import pandas as pd
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy import and_, func, or_, select, tuple_
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from starlette.concurrency import run_in_threadpool

from app.api.endpoints.xbk.import_errors import (is_constraint_violation, record_import_identity, row_attributed_error, row_errors)
from app.api.endpoints.xbk.import_snapshots import (
    _STUDENT_IDENTITY_CONFLICT,
    build_import_updates,
    check_duplicate_selection_students,
    execute_import_upsert as _execute_import_upsert,
    guard_import_parent as _guard_import_parent, prepare_import_row,
    preview_operation_counts, require_xlsx_format,
    soft_delete_inactive_student_selections, validate_import_parent_snapshots,
)
from app.api.endpoints.xbk._common import selection_reference_errors
from app.services.xbk.export_service import build_export_frames, write_export_workbook
from app.services.xbk.locking import lock_ids_chunked, lock_key_rows
from app.services.xbk.selection_rules import (
    SelectionMutation, apply_selection_mutations,
    is_active_selection_unique_violation, prefetch_course_references, prefetch_student_references,
)
from app.core.deps import require_admin
from app.db.database import get_db
from app.models import XbkSelection, XbkStudent
from app.schemas.xbk.academic_year import AcademicYear, normalize_academic_year
from app.schemas.xbk.data import XbkCourseUpsert, XbkSelectionUpsert, XbkStudentStatus, XbkStudentUpsert
from pydantic import ValidationError

from ._import_parsing import (
    normalize_col_name as _normalize_col_name,
    normalize_str as _normalize_str,
    read_csv_rows,
    read_excel_rows,
    validate_import_header,
)
# 列映射与表头规整抽到 import_columns（只依赖 DataFrame 形状，不碰 DB）。
# 回导成下划线名，保持本文件与测试的既有引用路径不变。
from .import_columns import (
    courses_mapping as _courses_mapping,
    drop_empty_rows as _drop_empty_rows,
    import_spec as _import_spec,
    remap_columns as _remap_columns,
    selections_mapping as _selections_mapping,
    students_mapping as _students_mapping,
    validate_required_columns as _validate_required_columns,
)

router = APIRouter()

MAX_IMPORT_BYTES = 10 * 1024 * 1024
MAX_IMPORT_EXPANDED_BYTES = 50 * 1024 * 1024
MAX_IMPORT_ROWS = 50_000
MAX_IMPORT_COLUMNS = 100
_PG_INT_MIN = -(2 ** 31)
_PG_INT_MAX = 2 ** 31 - 1


def _parse_integer(value: Any) -> Optional[int]:
    text = _normalize_str(value)
    if text is None:
        return None
    try:
        number = Decimal(text)
        if not number.is_finite() or number != number.to_integral_value():
            return None
        if not _PG_INT_MIN <= number <= _PG_INT_MAX:
            return None
        return int(number)
    except (InvalidOperation, ValueError, OverflowError):
        return None


def _parse_quota_int(value: Any) -> Optional[int]:
    quota = _parse_integer(value)
    return quota if quota is not None and quota >= 0 else None


def _parse_import_file(content: bytes, extension: str) -> pd.DataFrame:
    try:
        if extension == ".csv":
            raw = read_csv_rows(content, MAX_IMPORT_ROWS, MAX_IMPORT_COLUMNS)
        else:
            raw = read_excel_rows(content, extension, MAX_IMPORT_ROWS, MAX_IMPORT_EXPANDED_BYTES)
        return validate_import_header(raw, MAX_IMPORT_ROWS, MAX_IMPORT_COLUMNS)
    except HTTPException:
        raise
    except ImportError:
        raise HTTPException(status_code=400, detail="当前环境不支持旧版 .xls，请另存为 .xlsx 或 CSV 后导入") from None
    except Exception:
        raise HTTPException(status_code=400, detail="读取文件失败，请确认文件未损坏、未加密且格式为 Excel 或 CSV") from None


async def _read_excel(file: UploadFile) -> pd.DataFrame:
    extension = Path(file.filename or "").suffix.lower()
    if extension not in {".xlsx", ".xls", ".csv"}:
        raise HTTPException(status_code=400, detail="仅支持 .xlsx、.xls 或 .csv 文件")
    content = await file.read(MAX_IMPORT_BYTES + 1)
    if len(content) > MAX_IMPORT_BYTES:
        raise HTTPException(status_code=413, detail="导入文件不能超过 10 MiB，请拆分文件")
    if not content:
        raise HTTPException(status_code=400, detail="文件为空")
    return await run_in_threadpool(_parse_import_file, content, extension)


def _get_year_term(
    row: pd.Series,
    default_year: Optional[AcademicYear] = None,
    default_term: Optional[str] = None,
) -> Tuple[str, str]:
    final_year = _normalize_str(row.get("学年")) or _normalize_str(default_year)
    final_term = _normalize_str(row.get("学期")) or _normalize_str(default_term)
    if final_year is None or not final_term:
        raise HTTPException(status_code=422, detail="缺少学年/学期")
    try:
        normalized_year = normalize_academic_year(final_year)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if len(final_term) > 20 or "\x00" in final_term:
        raise HTTPException(status_code=422, detail="学期不能超过20个字符或包含空字符")
    return normalized_year, final_term


def _normalize_selection_course_code(value: Any) -> str:
    code = _normalize_str(value)
    return code if code else "未选"


def _preview_rows(rows: List[Dict[str, Any]], limit: int = 10) -> List[Dict[str, Any]]:
    return rows[: max(0, min(limit, 50))]


from .import_templates import build_template_response, style_worksheet as _style_worksheet, template_columns as _template_columns  # noqa: F401  有意回导，测试用例按旧路径导入


@router.get("/import/template")
async def download_template(
    scope: str = Query(..., pattern="^(students|courses|selections)$"),
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_admin),
) -> StreamingResponse:
    return build_template_response(scope)


async def _filter_selection_references(db, valid, row_numbers, errors):
    """Keep file row attribution while excluding invalid natural-key parents."""
    reference_errors = await selection_reference_errors(db, [values for values, _ in valid], lock=False)
    accepted, accepted_rows, accepted_kept = [], [], []
    for index, (item, row_number, messages) in enumerate(zip(valid, row_numbers, reference_errors)):
        if messages:
            errors.append(row_errors(row_number, messages))
        else:
            accepted.append(item)
            accepted_rows.append(row_number)
            accepted_kept.append(index)
    errors.sort(key=lambda error: error["row"])
    return accepted, accepted_rows, accepted_kept


def _validate_import_values(scope, values, fields):
    schema = {"students": XbkStudentUpsert, "courses": XbkCourseUpsert, "selections": XbkSelectionUpsert}[scope]
    messages = []
    # Request schemas are the single text/quota contract. File-specific
    # defaults, row numbers and identity protection remain import concerns.
    try:
        values = schema.model_validate(values).model_dump()
    except ValidationError as exc:
        labels = {field: label for label, field in fields.items()}
        labels.update(year="学年", term="学期", grade="年级", quota="限报人数", status="状态")
        for error in exc.errors():
            label = labels.get(error["loc"][0], str(error["loc"][0]))
            messages.append(f"{label}: {error['msg']}")
    return values, messages


async def _prepare_import(
    scope: str,
    year: Optional[AcademicYear],
    term: Optional[str],
    grade: Optional[str],
    file: UploadFile,
    db: AsyncSession,
) -> Tuple[int, List[str], List[Tuple[Dict[str, Any], Dict[str, Any]]], List[Dict[str, Any]], List[int]]:
    """One validation path for preview and execute; no database writes here.

    Preserve optional snapshots and blank selection code -> 未选. Reject file-wide
    identity collisions and mixed periods before applying row-level skip policy.
    """
    model, mapping, required, fields, key_fields = _import_spec(scope)
    df = _remap_columns(await _read_excel(file), mapping)
    _validate_required_columns(df, required)
    df = _drop_empty_rows(df)
    errors = []
    valid = []
    seen_keys = {}
    valid_row_numbers = []
    periods = set()
    grade_flags = []
    for index, row in df.iterrows():
        row_number = int(index) + 1
        values, preview, messages, period, _quota_missing = prepare_import_row(
            row, scope, (year, term, grade), fields, required,
        )
        if period is not None:
            periods.add(period)
        record_import_identity(scope, values, key_fields, row_number, seen_keys)
        if messages:
            errors.append(row_errors(row_number, messages))
        else:
            valid.append((values, preview))
            valid_row_numbers.append(row_number)
            grade_flags.append(_normalize_str(row.get("年级")) is not None)
    if len(periods) > 1:
        raise HTTPException(status_code=422, detail=(
            f"文件包含{len(periods)}个不同的学年/学期组合，已阻止整份文件导入。"
            "请检查学年列是否被 Excel 自动递增，并按同一学期拆分文件。"
        ))
    if scope == "selections" and valid:
        valid, valid_row_numbers, kept = await _filter_selection_references(
            db, valid, valid_row_numbers, errors,
        )
        grade_flags = [grade_flags[index] for index in kept]
        check_duplicate_selection_students(valid, valid_row_numbers)
    await validate_import_parent_snapshots(
        scope, valid, valid_row_numbers, db, grade_flags,
        selected_grade=_normalize_str(grade),
    )
    return int(df.shape[0]), list(df.columns), valid, errors, valid_row_numbers


async def _validate_student_identities(
    scope: str,
    valid: list,
    db: AsyncSession,
    row_numbers: Optional[List[int]] = None,
) -> None:
    """Do not overwrite another person (including a deleted record) via import."""
    if scope != "students" or not valid or db is None:
        return
    incoming = {(v["year"], v["term"], v["student_no"]): v for v, _ in valid}
    row_map = (
        {(v["year"], v["term"], v["student_no"]): num for (v, _), num in zip(valid, row_numbers)}
        if row_numbers
        else {}
    )
    keys = list(incoming)
    for offset in range(0, len(keys), 500):
        statement = select(
            XbkStudent.year, XbkStudent.term, XbkStudent.student_no,
            XbkStudent.name, XbkStudent.grade,
        ).where(tuple_(XbkStudent.year, XbkStudent.term, XbkStudent.student_no).in_(keys[offset:offset + 500]))
        for y, t, no, name, grade in (await db.execute(statement)).all():
            row = incoming[(y, t, no)]
            if (_normalize_str(name) != row["name"] or (
                _normalize_str(grade) and row["grade"] and _normalize_str(grade) != row["grade"]
            )):
                row_no = row_map.get((y, t, no))
                prefix = f"第{row_no}行（学号 {no}）：" if row_no is not None else f"学号 {no}："
                raise HTTPException(status_code=422, detail=f"{prefix}{_STUDENT_IDENTITY_CONFLICT}")


@router.post("/import/preview")
async def preview_import(
    scope: str = Query(..., pattern="^(students|courses|selections)$"),
    year: Annotated[Optional[AcademicYear], Query()] = None,
    term: Annotated[Optional[str], Query()] = None,
    grade: Annotated[Optional[str], Query()] = None,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    total, columns, valid, errors, row_numbers = await _prepare_import(scope, year, term, grade, file, db)
    await _validate_student_identities(scope, valid, db, row_numbers)
    insert_count, update_count = await preview_operation_counts(db, scope, valid)
    return {
        "total_rows": total,
        "valid_rows": len(valid),
        "invalid_rows": len(errors),
        "insert_count": insert_count,
        "update_count": update_count,
        "total_errors": len(errors),
        "errors": errors[:200],
        "preview": _preview_rows([preview for _, preview in valid], 10),
        "columns": columns,
    }


async def _apply_selection_rows(db, valid, row_numbers):
    """写入选课行；父记录在执行途中消失时转成带行号的 422。"""
    mutations = [SelectionMutation(values, replace_existing=True) for values, _ in valid]
    try:
        decision = await apply_selection_mutations(db, mutations)
    except HTTPException as exc:
        # 预检之后、写入之前父记录被并发删除：手工写入保持 404，
        # 导入按文档约定转成带行号的无效行（严格模式 422），
        # 否则整份文件会以 404 结束，用户拿不到是哪一行的问题。
        raise row_attributed_error(exc, valid, row_numbers) from exc
    return len(valid), decision.inserted, decision.updated


async def _prefetch_import_references(db, scope, existing_rows):
    if scope == "students":
        return await prefetch_student_references(db, existing_rows)
    if scope != "courses":
        return {}
    references_by_key = await prefetch_course_references(db, existing_rows)
    selection_ids = [s.id for refs in references_by_key.values() for s in refs]
    if selection_ids:
        await lock_ids_chunked(db, XbkSelection, selection_ids)
    return references_by_key


async def _prepare_import_context(db, scope, model, key_fields, valid, keys):
    """加锁、预取父行与关联选课记录，返回逐行写入所需的上下文。"""
    locked = await lock_key_rows(db, model, key_fields, keys)
    parent_by_key = {tuple(getattr(row, field) for field in key_fields): row for row in locked}
    await _validate_student_identities(scope, valid, db)
    existing = set(parent_by_key)
    key_columns = [getattr(model, field) for field in key_fields]
    for offset in range(0, len(keys), 500):
        statement = select(*key_columns).where(tuple_(*key_columns).in_(keys[offset:offset + 500]))
        existing.update(tuple(row) for row in (await db.execute(statement)).all())
    existing_rows = [row for key, row in parent_by_key.items() if key in existing]
    references_by_key = await _prefetch_import_references(db, scope, existing_rows)
    return parent_by_key, existing, references_by_key


async def _apply_valid_import_rows(db, scope, model, key_fields, valid, row_numbers=None):
    keys = list({tuple(values[field] for field in key_fields) for values, _ in valid})
    if scope == "selections":
        return await _apply_selection_rows(db, valid, row_numbers)
    parent_by_key, existing, references_by_key = await _prepare_import_context(
        db, scope, model, key_fields, valid, keys
    )
    now = datetime.now(timezone.utc)
    inserted = updated = 0
    inactive_student_keys: list[tuple[str, str, str]] = []
    for values, preview in sorted(valid, key=lambda item: tuple(item[0][field] for field in key_fields)):
        key = tuple(values[field] for field in key_fields)
        status_provided = scope != "students" or _normalize_str(preview.get("状态")) is not None
        await _guard_import_parent(
            db, scope, parent_by_key.get(key), values, references_by_key.get(key), status_provided,
        )
        updates = build_import_updates(
            scope, values, preview, key_fields, status_provided, key in existing, now,
        )
        statement = insert(model).values(**values, is_deleted=False, created_at=now, updated_at=now)
        await _execute_import_upsert(db, scope, model, statement, key_fields, updates, values)
        if scope == "students" and status_provided and values.get("status") != "active":
            inactive_student_keys.append(key)
        updated += int(key in existing)
        inserted += int(key not in existing)
        existing.add(key)
    await soft_delete_inactive_student_selections(db, inactive_student_keys, now)
    return len(valid), inserted, updated


async def _commit_import_rows(db, scope, model, key_fields, valid, row_numbers=None):
    try:
        result = await _apply_valid_import_rows(db, scope, model, key_fields, valid, row_numbers)
        await db.commit()
        return result
    except asyncio.CancelledError:
        await db.rollback()
        raise
    except IntegrityError as exc:
        await db.rollback()
        # 只有可预期的完整性约束冲突才回 409（用户刷新即可重试）；
        # 触发器、连接中断等未知故障继续抛给全局处理返回 500，
        # 避免把内部诊断信息带进响应，也不让真正的服务故障伪装成“数据冲突”。
        if not is_constraint_violation(exc):
            raise
        if is_active_selection_unique_violation(exc):
            raise HTTPException(status_code=409,
                                detail="导入失败：学生在本学期已有有效选课，请刷新后重试") from exc
        raise HTTPException(
            status_code=409,
            detail="导入失败：数据与库中现有记录冲突（唯一、外键或检查约束），已回滚，请刷新后重试",
        ) from exc
    except SQLAlchemyError:
        await db.rollback()
        raise
    except Exception:
        await db.rollback()
        raise


@router.post("/import", status_code=200)
async def import_data(
    scope: str = Query(..., pattern="^(students|courses|selections)$"),
    year: Annotated[Optional[AcademicYear], Query()] = None,
    term: Annotated[Optional[str], Query()] = None,
    grade: Annotated[Optional[str], Query()] = None,
    skip_invalid: Annotated[bool, Query()] = True,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    try:
        total, _, valid, errors, row_numbers = await _prepare_import(scope, year, term, grade, file, db)
        if errors and not skip_invalid:
            raise HTTPException(status_code=422, detail=errors[0])
    except asyncio.CancelledError:
        await db.rollback()
        raise
    except SQLAlchemyError:
        await db.rollback()
        raise
    except Exception:
        if scope == "selections":
            await db.rollback()
        raise
    model, _, _, _, key_fields = _import_spec(scope)
    if valid:
        processed, inserted, updated = await _commit_import_rows(
            db, scope, model, key_fields, valid, row_numbers,
        )
    else:
        processed = inserted = updated = 0
        if scope == "selections":
            await db.rollback()
    applied_year = str(valid[0][0]["year"]) if valid else None
    applied_term = str(valid[0][0]["term"]) if valid else None
    return {
        "total_rows": total,
        "processed": processed,
        "inserted": inserted,
        "updated": updated,
        "skipped": len(errors),
        "invalid": len(errors),
        "total_errors": len(errors),
        "errors": errors[:200],
        "applied_year": applied_year,
        "applied_term": applied_term,
    }


def _write_export_workbook(
    df: pd.DataFrame,
    diagnostics_df: Optional[pd.DataFrame],
) -> io.BytesIO:
    return write_export_workbook(df, diagnostics_df, _style_worksheet)


@router.get("/export")
async def export_data(
    scope: str = Query(..., pattern="^(students|courses|selections|course_results|unselected|suspended)$"),
    year: Optional[AcademicYear] = Query(None),
    term: Optional[str] = Query(None),
    grade: Optional[str] = Query(None),
    class_name: Optional[str] = Query(None),
    search_text: Optional[str] = Query(None),
    status: Optional[XbkStudentStatus] = None,
    course_code: Optional[str] = None,
    selection_status: Optional[Literal["selected", "unselected", "suspended"]] = None,
    format: str = Query("xlsx", pattern="^(xlsx|xls)$"),
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_admin),
) -> StreamingResponse:
    require_xlsx_format(format)
    df, diagnostics_df = await build_export_frames(
        db,
        scope=scope,
        year=year,
        term=term,
        grade=grade,
        class_name=class_name,
        search_text=search_text,
        status=status,
        course_code=course_code,
        selection_status=selection_status,
    )
    # Excel 生成是同步 CPU 操作，放进线程池，避免单 worker 下阻塞事件循环
    output = await run_in_threadpool(_write_export_workbook, df, diagnostics_df)

    filename = f"xbk_{scope}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx"
    headers = {"Content-Disposition": f'attachment; filename="{filename}"'}
    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers=headers,
    )
