"""
XBK 模块共享依赖和工具函数
"""

from typing import Any, Dict, List, Optional

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import and_, or_, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user_or_none, is_staff_user
from app.db.database import get_db
from app.models import XbkCourse, XbkSelection, XbkStudent
from app.schemas.xbk.academic_year import AcademicYear
from app.services.xbk.grade_scope import normalize_grade
from app.services.xbk.locking import lock_key_rows
from app.services.xbk.public_config import XbkPublicConfigService


# Legacy manual entries use an empty code; imports use the explicit marker.
UNSELECTED_COURSE_CODES = ("", "未选")


async def require_xbk_catalog_access(
    db: AsyncSession = Depends(get_db),
    user: Optional[Dict[str, Any]] = Depends(get_current_user_or_none),
    request: Request = None,  # type: ignore[assignment]
) -> Optional[Dict[str, Any]]:
    """允许教职工/管理员，或在公开开启后允许访客/学生访问非 PII 课程目录与自助查课。"""
    if is_staff_user(user):
        if request is not None:
            request.state.xbk_roster_access = True
        return user
    config = await XbkPublicConfigService.get_config(db)
    if config["enabled"]:
        if request is not None:
            request.state.xbk_roster_access = config.get("public_mode") == "full_roster"
        return user
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="XBK 未开放")


def get_xbk_roster_flag(request: Request = None) -> Optional[bool]:  # type: ignore[assignment]
    """读取当前请求的名册可见标记（由 require_xbk_catalog_access 写入，0 额外查库）。"""
    state = getattr(request, "state", None) if request is not None else None
    val = getattr(state, "xbk_roster_access", None)
    return val if isinstance(val, bool) else None


def resolve_roster_access(
    roster_flag: Any,
    user: Optional[Dict[str, Any]],
) -> bool:
    if isinstance(roster_flag, bool):
        return roster_flag
    if roster_flag is not None and user is None:
        return True
    return is_staff_user(user)


def apply_selection_state_filters(
    stmt,
    course_code: Optional[str],
    selection_status: Optional[str],
):
    """按课程代码与选课/在读状态联合过滤，供列表与导出共用。"""
    if course_code:
        if course_code in UNSELECTED_COURSE_CODES:
            stmt = stmt.where(
                XbkStudent.status == "active",
                or_(XbkSelection.id.is_(None), XbkSelection.course_code.in_(UNSELECTED_COURSE_CODES)),
            )
        elif course_code == "休学":
            stmt = stmt.where(XbkStudent.status == "suspended")
        elif course_code == "免修":
            stmt = stmt.where(XbkStudent.status == "exempt")
        else:
            stmt = stmt.where(
                XbkStudent.status == "active",
                XbkSelection.id.is_not(None),
                XbkSelection.course_code == course_code,
            )
    if selection_status == "selected":
        return stmt.where(
            XbkStudent.status == "active",
            XbkSelection.id.is_not(None),
            XbkSelection.course_code.notin_(UNSELECTED_COURSE_CODES),
        )
    if selection_status == "unselected":
        return stmt.where(
            XbkStudent.status == "active",
            or_(XbkSelection.id.is_(None), XbkSelection.course_code.in_(UNSELECTED_COURSE_CODES)),
        )
    if selection_status == "suspended":
        return stmt.where(XbkStudent.status.in_(("suspended", "exempt")))
    return stmt


async def require_xbk_roster_access(
    db: AsyncSession = Depends(get_db),
    user: Optional[Dict[str, Any]] = Depends(get_current_user_or_none),
) -> Optional[Dict[str, Any]]:
    """名册与选课明文读取守卫：仅教职工/管理员，或显式开启 full_roster 公开模式。"""
    if is_staff_user(user):
        return user
    config = await XbkPublicConfigService.get_config(db)
    if not config["enabled"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="XBK 未开放")
    if config["public_mode"] == "full_roster":
        return user
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="当前为自助查课模式，仅开放本人选课查询与公开课程目录",
    )


# 兼容旧引用路径
require_xbk_access = require_xbk_roster_access


def apply_search_filter(stmt, search_text: Optional[str], columns: List[Any]):
    """按调用方提供的关联字段统一应用关键词搜索。"""
    if search_text and search_text.strip():
        keyword = f"%{search_text.strip()}%"
        stmt = stmt.where(or_(*(column.ilike(keyword) for column in columns)))
    return stmt


def apply_common_filters(
    stmt,
    model,
    year: Optional[AcademicYear],
    term: Optional[str],
    grade: Optional[str],
    search_text: Optional[str],
):
    """对查询语句应用通用过滤条件（年份、学期、年级、关键词搜索）"""
    conditions: List[Any] = []
    if year is not None:
        conditions.append(model.year == year)
    if term:
        conditions.append(model.term == term)
    if grade:
        conditions.append(model.grade == grade)
    if search_text and search_text.strip():
        text_columns = [
            getattr(model, col)
            for col in [
                "student_no",
                "name",
                "class_name",
                "course_code",
                "course_name",
                "teacher",
                "location",
            ]
            if hasattr(model, col)
        ]
        if text_columns:
            conditions.append(or_(*[column.ilike(f"%{search_text.strip()}%") for column in text_columns]))
    if conditions:
        stmt = stmt.where(and_(*conditions))
    return stmt


async def _active_parent_info(
    db: AsyncSession, model, field: str, keys: list, *, lock: bool,
) -> Dict[tuple[str, str, str], tuple[Optional[str], str]]:
    """按自然键返回活跃父记录的 (grade, status)。"""
    info: Dict[tuple[str, str, str], tuple[Optional[str], str]] = {}
    if lock:
        parents = await lock_key_rows(db, model, ("year", "term", field), keys, shared=True)
        for row in parents:
            if not row.is_deleted:
                info[(row.year, row.term, getattr(row, field))] = (
                    normalize_grade(row.grade),
                    str(getattr(row, "status", "active") or "active"),
                )
        return info
    columns = (model.year, model.term, getattr(model, field))
    extra = (model.grade, model.status) if model is XbkStudent else (model.grade,)
    for offset in range(0, len(keys), 500):
        result = await db.execute(
            select(*columns, *extra).where(
                model.is_deleted.is_(False),
                tuple_(*columns).in_(keys[offset:offset + 500]),
            )
        )
        for row in result.all():
            year, term, code = row[0], row[1], row[2]
            grade = normalize_grade(row[3])
            status_val = str(row[4] or "active") if model is XbkStudent else "active"
            info[(year, term, code)] = (grade, status_val)
    return info


def _append_student_ref_errors(
    rows: List[Dict[str, Any]],
    student_info: Dict[tuple[str, str, str], tuple[Optional[str], str]],
    errors: List[List[str]],
) -> None:
    for index, row in enumerate(rows):
        entry = student_info.get((row["year"], row["term"], row["student_no"]))
        if entry is None:
            errors[index].append("学生不存在（请先维护学生名单；须为同学年、同学期且未删除）")
            continue
        _, student_status = entry
        if student_status != "active":
            label = "休学" if student_status == "suspended" else "免修"
            errors[index].append(f"学生当前状态为{label}，不能修改或分配选课")


def _append_course_ref_errors(
    rows: List[Dict[str, Any]],
    student_info: Dict[tuple[str, str, str], tuple[Optional[str], str]],
    course_info: Dict[tuple[str, str, str], tuple[Optional[str], str]],
    errors: List[List[str]],
) -> None:
    for index, row in enumerate(rows):
        if row["course_code"] in UNSELECTED_COURSE_CODES:
            continue
        student_entry = student_info.get((row["year"], row["term"], row["student_no"]))
        if student_entry is not None and student_entry[1] != "active":
            continue
        course_entry = course_info.get((row["year"], row["term"], row["course_code"]))
        if course_entry is None:
            errors[index].append("课程不存在（请先维护选课目录；须为同学年、同学期且未删除）")
            continue
        if student_entry is None:
            continue
        student_grade, _ = student_entry
        course_grade, _ = course_entry
        if course_grade and course_grade != student_grade:
            errors[index].append(
                f"课程 {row['course_code']} 仅面向 {course_grade} 开设，"
                f"不能分配给 {student_grade or '未分年级'} 的学生"
            )


async def selection_reference_errors(
    db: AsyncSession, rows: List[Dict[str, Any]], *, lock: bool = False,
) -> List[List[str]]:
    """Check natural-key parents and student status in bounded batches."""
    errors: List[List[str]] = [[] for _ in rows]
    student_keys = list(dict.fromkeys((row["year"], row["term"], row["student_no"]) for row in rows))
    student_info = await _active_parent_info(db, XbkStudent, "student_no", student_keys, lock=lock)
    _append_student_ref_errors(rows, student_info, errors)
    course_keys = list(
        dict.fromkeys(
            (row["year"], row["term"], row["course_code"])
            for row in rows
            if row["course_code"] not in UNSELECTED_COURSE_CODES
            and (
                (s_entry := student_info.get((row["year"], row["term"], row["student_no"]))) is None
                or s_entry[1] == "active"
            )
        )
    )
    course_info = await _active_parent_info(db, XbkCourse, "course_code", course_keys, lock=lock)
    _append_course_ref_errors(rows, student_info, course_info, errors)
    return errors
