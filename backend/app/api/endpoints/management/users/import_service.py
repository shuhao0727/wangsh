"""用户 CSV/XLSX 模板、解析和批量导入实现。"""

import csv
import io
import unicodedata
import zipfile
from typing import Any, Dict, Iterator, List, Optional, Tuple
from urllib.parse import quote

from fastapi import HTTPException, UploadFile, status
from fastapi.responses import StreamingResponse
from openpyxl import Workbook, load_workbook
from openpyxl.utils.exceptions import InvalidFileException
# zip 容器完好、内部 sheet XML 损坏时 openpyxl 抛 ParseError（不是 ValueError/OSError 子类）
from xml.etree.ElementTree import ParseError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import User
from app.utils.errors import safe_error_detail
from app.services.xbk.course_selection_workbook import (
    WorkbookArchiveError,
    validate_xlsx_archive_budget,
)
from app.services.user_governance import (
    assert_last_active_super_admin,
    lock_import_account_governance,
    revoke_if_account_removed,
)

from .policy import assert_role_assignment_allowed, assert_users_mutable
from .schemas import ImportUserResponse, UserImportResult

# 导入上限：逐行导入的开销约为每行 7~10 次 DB 往返（savepoint + 咨询锁 + 校验 + upsert），
# 且整段在一个事务内持有咨询锁直到最终 commit，期间会阻塞其他登录/登出。
# 没有上限时，仅靠网关 16MB 的请求体（非游戏路径）已可容纳约 10 万行 → 约 70~100 万次往返，
# 因此这里独立限体积与行数，不依赖代理层。
MAX_USER_IMPORT_BYTES = 10 * 1024 * 1024
MAX_USER_IMPORT_ROWS = 5000

USER_IMPORT_HEADERS = ["学号", "姓名", "学年", "班级", "状态", "用户名", "角色"]
USER_IMPORT_REQUIRED_FIELDS = ["学号", "姓名"]
USER_IMPORT_TEMPLATE_ROWS = [
    ["20230001", "张三", "2025", "高一(1)班", "true", "zhangsan", "student"],
    ["20230002", "李四", "2025", "高一(2)班", "true", "lisi", "student"],
    ["20230003", "王五", "2025", "高一(3)班", "false", "wangwu", "student"],
    ["20230004", "赵六", "2025", "高一(1)班", "true", "", "teacher"],
]

# 损坏/伪造的 xlsx 会以这些异常形态出现：BadZipFile（非 zip 容器）、
# InvalidFileException（openpyxl 明确拒绝）、KeyError/OSError（缺 workbook 部件或 IO 异常）、
# ParseError（zip 容器完好但内部 XML 损坏——这一类最隐蔽：BadZipFile 拦不住，
# 只有解析 sheet XML 时才会暴露。实测构造「zip 正常 + sheet1.xml 是坏 XML」即复现）。
# 注意 ParseError 既不是 ValueError 也不是 OSError 的子类，必须显式列出。
XLSX_PARSE_ERRORS = (
    zipfile.BadZipFile,
    InvalidFileException,
    OSError,
    KeyError,
    ValueError,
    ParseError,
)


def normalize_cell_value(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    return str(value).strip()


def parse_csv_rows(content: bytes) -> Tuple[List[str], Iterator[Dict[str, str]]]:
    try:
        content_text = content.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        # 非 UTF-8 文件属于用户输入错误，必须返回 400 而不是泄漏成 500。
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "CSV文件编码不是 UTF-8，无法解析。"
                "请在 Excel 中选择「CSV UTF-8」格式另存后重新上传"
            ),
        ) from exc
    csv_file = io.StringIO(content_text)
    reader = csv.DictReader(csv_file)
    if not reader.fieldnames:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="CSV文件为空或格式不正确",
        )

    reader.fieldnames = [normalize_cell_value(name) for name in reader.fieldnames]
    rows = (
        {name: value or "" for name, value in row.items() if name}
        for row in reader
    )
    return [name for name in reader.fieldnames if name], rows


def parse_xlsx_rows(content: bytes) -> Tuple[List[str], Iterator[Dict[str, str]]]:
    try:
        validate_xlsx_archive_budget(content)
    except WorkbookArchiveError as exc:
        if exc.status_code == 413:
            raise HTTPException(status_code=413, detail=exc.message) from exc
        raise HTTPException(
            status_code=400,
            detail="Excel文件已损坏或不是有效的 xlsx 文件，请重新导出后上传",
        ) from exc

    try:
        workbook = load_workbook(
            filename=io.BytesIO(content), data_only=True, read_only=True
        )
        worksheet = workbook.active
        assert worksheet is not None  # XLSX 文件总是有 active sheet
        row_iterator = worksheet.iter_rows(values_only=True)
        header_row = next(row_iterator, None)
    except XLSX_PARSE_ERRORS as exc:
        # 损坏/伪造的 xlsx（不是 zip 容器、缺 workbook 部件等）同属用户输入错误 → 400。
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Excel文件已损坏或不是有效的 xlsx 文件，请重新导出后上传",
        ) from exc

    if not header_row:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Excel文件为空或格式不正确",
        )

    fieldnames = [normalize_cell_value(value) for value in header_row]
    if not any(fieldnames):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Excel文件缺少表头",
        )

    def row_generator() -> Iterator[Dict[str, str]]:
        try:
            for row in row_iterator:
                current_row = row or ()
                parsed_row: Dict[str, str] = {}
                for idx, header in enumerate(fieldnames):
                    if not header:
                        continue
                    value = current_row[idx] if idx < len(current_row) else ""
                    parsed_row[header] = normalize_cell_value(value)
                yield parsed_row
        except XLSX_PARSE_ERRORS as exc:
            # read_only 模式下工作簿是惰性读取的，损坏文件可能在迭代到一半才报错。
            # 这里同样归一为 400，避免变成 500（此时尚未写入任何行）。
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Excel文件已损坏，读取过程中失败，请重新导出后上传",
            ) from exc

    return [header for header in fieldnames if header], row_generator()


def _limit_import_rows(
    rows: Iterator[Dict[str, str]],
    max_rows: int,
) -> Iterator[Dict[str, str]]:
    """在流式迭代中强制行数上限，避免无界文件把事务拖成长时间持锁。"""
    count = 0
    for row in rows:
        count += 1
        if count > max_rows:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail=f"单次导入不能超过 {max_rows} 行",
            )
        yield row


def parse_import_rows(
    file_name: str,
    content: bytes,
) -> Tuple[List[str], Iterator[Dict[str, str]]]:
    lower_name = file_name.lower()
    if lower_name.endswith((".csv", ".txt")):
        return parse_csv_rows(content)
    if lower_name.endswith(".xlsx"):
        return parse_xlsx_rows(content)
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="只支持 CSV、TXT 或 XLSX 文件",
    )


def build_user_import_template(format: str) -> StreamingResponse:
    file_name = f"user_import_template.{format}"
    encoded_name = quote(file_name)
    headers = {"Content-Disposition": f"attachment; filename*=UTF-8''{encoded_name}"}

    if format == "csv":
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(USER_IMPORT_HEADERS)
        writer.writerow(["# 注意：角色列可选值：student(学生)/teacher(教师)/admin(管理员)/super_admin(超级管理员)"])
        writer.writerow(["# 状态：true=激活，false=未激活。角色或状态留空时，更新保留原值，新增默认学生、启用。"])
        writer.writerow(["# 用户名：可选字段，如果不填将使用学号作为登录账号"])
        writer.writerow(["# 示例数据："])
        for sample_row in USER_IMPORT_TEMPLATE_ROWS:
            writer.writerow(sample_row)

        csv_bytes = output.getvalue().encode("utf-8-sig")
        return StreamingResponse(
            io.BytesIO(csv_bytes),
            media_type="text/csv; charset=utf-8",
            headers=headers,
        )

    workbook = Workbook()
    worksheet = workbook.active
    assert worksheet is not None  # Workbook() 总是有一个 active sheet
    worksheet.title = "用户导入模板"
    worksheet.append(USER_IMPORT_HEADERS)
    for sample_row in USER_IMPORT_TEMPLATE_ROWS:
        worksheet.append(sample_row)

    notes_sheet = workbook.create_sheet(title="填写说明")
    notes_sheet.append(["说明"])
    notes_sheet.append(["1. 角色列可选值：student(学生)/teacher(教师)/admin(管理员)/super_admin(超级管理员)"])
    notes_sheet.append(["2. 状态可填 true/false。角色或状态留空时，更新保留原值，新增默认学生、启用。"])
    notes_sheet.append(["3. 用户名字段可选，不填将使用学号作为登录账号"])
    notes_sheet.append(["4. 学号、姓名为必填字段"])

    output = io.BytesIO()
    workbook.save(output)
    output.seek(0)
    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers=headers,
    )


def _normalize_person_name(value: Optional[str]) -> str:
    """姓名比对规范：全角转半角、合并空白；只用于比对，不改写入库值。"""
    return " ".join(unicodedata.normalize("NFKC", value or "").split())


def _parse_import_user(row: Dict[str, str]) -> Dict[str, Any]:
    student_id = row.get("学号", "").strip()
    full_name = row.get("姓名", "").strip()
    if not student_id or not full_name:
        raise ValueError("学号和姓名为必填字段")

    status_str = row.get("状态", "").strip().lower()
    is_active = None
    if status_str in ("false", "0", "no", "否"):
        is_active = False
    elif status_str in ("true", "1", "yes", "是"):
        is_active = True
    elif status_str:
        raise ValueError(f"状态值无效: {status_str}")

    # 角色值：先做大小写与空白规范化，再严格校验白名单。
    # 旧实现把非法值静默降级成 student，用户以为导入成功、实际角色被改错，
    # 属于数据正确性问题；这里改为抛 ValueError，由 _process_import_rows 记为行级 error，
    # 只回滚该行，其余行照常提交。
    role_code = row.get("角色", "").strip().lower() or None
    if role_code and role_code not in ("student", "teacher", "admin", "super_admin"):
        raise ValueError(
            f"角色值无效: {role_code}（可选 student/teacher/admin/super_admin）"
        )

    return {
        "student_id": student_id,
        "full_name": full_name,
        "study_year": row.get("学年", "").strip() or None,
        "class_name": row.get("班级", "").strip() or None,
        "username": row.get("用户名", "").strip() or None,
        "role_code": role_code,
        "is_active": is_active,
    }


async def _ensure_username_available(
    db: AsyncSession,
    username: Optional[str],
    *,
    excluded_user_id: Optional[int] = None,
) -> None:
    if not username:
        return
    conditions = [User.username == username, User.is_deleted == False]
    if excluded_user_id is not None:
        conditions.append(User.id != excluded_user_id)
    result = await db.execute(select(User).where(*conditions))
    if result.scalar_one_or_none():
        suffix = "已被其他用户使用" if excluded_user_id is not None else "已存在"
        raise ValueError(f"用户名 '{username}' {suffix}")


async def _update_import_user(
    db: AsyncSession,
    user: User,
    data: Dict[str, Any],
    row_number: int,
    *,
    restore: bool = False,
) -> ImportUserResponse:
    final_role = data["role_code"] or user.role_code
    final_active = user.is_active if data["is_active"] is None else data["is_active"]
    final_deleted = False if restore else bool(user.is_deleted)
    await assert_last_active_super_admin(
        db, {user.id: (final_role, final_active, final_deleted)}
    )
    await revoke_if_account_removed(
        db, user, final_is_active=final_active, final_is_deleted=final_deleted
    )
    if restore:
        user.is_deleted = False  # type: ignore[assignment]
    user.full_name = data["full_name"]  # type: ignore[assignment]
    user.study_year = data["study_year"] or user.study_year  # type: ignore[assignment]
    user.class_name = data["class_name"] or user.class_name  # type: ignore[assignment]
    user.role_code = final_role  # type: ignore[assignment]
    user.is_active = final_active  # type: ignore[assignment]
    username = data["username"]
    if username and username != user.username:
        await _ensure_username_available(
            db,
            username,
            excluded_user_id=user.id,
        )
        user.username = username  # type: ignore[assignment]
    await db.flush()
    return ImportUserResponse(
        row_number=row_number,
        student_id=data["student_id"],
        full_name=data["full_name"],
        status="success",
        message="用户已恢复并更新" if restore else "用户信息已更新",
        user_id=user.id,
    )


async def _create_import_user(
    db: AsyncSession,
    data: Dict[str, Any],
    row_number: int,
) -> ImportUserResponse:
    await _ensure_username_available(db, data["username"])
    user = User(
        student_id=data["student_id"],
        username=data["username"],
        full_name=data["full_name"],
        class_name=data["class_name"],
        study_year=data["study_year"],
        role_code=data["role_code"] or "student",
        is_active=True if data["is_active"] is None else data["is_active"],
    )
    db.add(user)
    await db.flush()
    return ImportUserResponse(
        row_number=row_number,
        student_id=data["student_id"],
        full_name=data["full_name"],
        status="success",
        message="用户创建成功",
        user_id=user.id,
    )


async def _import_user_row(
    db: AsyncSession,
    row: Dict[str, str],
    current_user: Dict[str, Any],
    row_number: int,
) -> tuple[ImportUserResponse, bool]:
    data = _parse_import_user(row)
    actor, existing_user = await lock_import_account_governance(
        db,
        actor_id=current_user.get("id"),
        student_id=data["student_id"],
    )
    data["current_user"] = actor
    if data["role_code"] is not None:
        assert_role_assignment_allowed(actor, data["role_code"])
    if existing_user:
        # 权限先于匹配细节：普通 admin 不能借导入探测/改写高权限账号。
        assert_users_mutable(data["current_user"], [existing_user])
        # 学号 + 姓名双判断：学号可能被复用，姓名不一致时不能静默更新到
        # 另一名学生的账号上；软删除账号只有姓名一致才允许恢复。
        if _normalize_person_name(existing_user.full_name) != _normalize_person_name(
            data["full_name"]
        ):
            raise ValueError(
                f"学号 {data['student_id']} 已存在但姓名不一致"
                f"（库内：{existing_user.full_name}，文件：{data['full_name']}），"
                "可能是学号复用或录入错误，请核实后重试"
            )
        return (
            await _update_import_user(
                db,
                existing_user,
                data,
                row_number,
                restore=bool(existing_user.is_deleted),
            ),
            False,
        )
    return await _create_import_user(db, data, row_number), True


def _validate_import_headers(fieldnames: List[str]) -> None:
    seen = set()
    for field in fieldnames:
        if field in seen:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"导入文件包含重复字段: {field}",
            )
        seen.add(field)
    for field in USER_IMPORT_REQUIRED_FIELDS:
        if field not in fieldnames:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"导入文件缺少必要字段: {field}",
            )


async def _process_import_rows(
    db: AsyncSession,
    reader: Iterator[Dict[str, str]],
    current_user: Dict[str, Any],
) -> tuple[List[ImportUserResponse], int, int]:
    results: List[ImportUserResponse] = []
    imported_count = 0
    updated_count = 0
    for row_number, row in enumerate(reader, start=1):
        if any(str(value).startswith("#") for value in row.values() if value):
            continue
        savepoint = None
        try:
            savepoint = await db.begin_nested()
            result, created = await _import_user_row(
                db,
                row,
                current_user,
                row_number,
            )
            results.append(result)
            imported_count += int(created)
            updated_count += int(not created)
        except Exception as exc:
            if savepoint is not None:
                await savepoint.rollback()
            results.append(
                ImportUserResponse(
                    row_number=row_number,
                    student_id=row.get("学号", ""),
                    full_name=row.get("姓名", ""),
                    status="error",
                    message=str(exc),
                )
            )
    return results, imported_count, updated_count


async def import_users(
    file: UploadFile,
    current_user: Dict[str, Any],
    db: AsyncSession,
) -> UserImportResult:
    try:
        if not file.filename:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="文件名不能为空",
            )
        content = await file.read(MAX_USER_IMPORT_BYTES + 1)
        if len(content) > MAX_USER_IMPORT_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail=f"导入文件不能超过 {MAX_USER_IMPORT_BYTES // (1024 * 1024)} MB",
            )
        fieldnames, raw_reader = parse_import_rows(file.filename, content)
        _validate_import_headers(fieldnames)
        reader = _limit_import_rows(raw_reader, MAX_USER_IMPORT_ROWS)
        results, imported_count, updated_count = await _process_import_rows(
            db,
            reader,
            current_user,
        )
        await db.commit()
        errors = [result for result in results if result.status == "error"]
        error_count = len(errors)
        return UserImportResult(
            success=error_count == 0,
            message=f"导入完成。成功导入: {imported_count}, 更新: {updated_count}, 失败: {error_count}",
            total_rows=len(results),
            imported_count=imported_count,
            updated_count=updated_count,
            error_count=error_count,
            errors=errors,
        )
    except HTTPException:
        # 文件级错误（xlsx 迭代中途才发现损坏、超出 413 行数上限、表头缺失等）
        # 必须整体失败：此时 _process_import_rows 可能已经 flush 了前面若干行，
        # 若不清理事务，直接调用方（脚本 / 测试 / 任务）随后 commit 就会写入
        # 「报了错却入库了一半」的脏数据。HTTP 路径的 get_db 也会兜底回滚，
        # 这里显式处理是为了不依赖调用方。
        # 逐行 error 走上面的 except Exception，不会进入本分支。
        try:
            await db.rollback()
        except Exception:  # pragma: no cover - 回滚失败不应覆盖原始错误
            pass
        raise
    except Exception as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=safe_error_detail("导入用户失败", exc),
        )
