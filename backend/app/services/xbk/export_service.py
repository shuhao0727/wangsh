"""XBK 校本课数据导出查询与工作簿构建服务。

从 ``app.api.endpoints.xbk.import_export`` 拆出，按导出范围拆分为低复杂度单职责函数，
保证列表口径、孤儿选课诊断 sheet 与文本防注入规则完全一致。
"""

from __future__ import annotations

import io
from typing import Any, Callable, Dict, List, Optional, Tuple

import pandas as pd
from fastapi import HTTPException
from sqlalchemy import Numeric, and_, case, cast, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.endpoints.xbk._common import (
    UNSELECTED_COURSE_CODES,
    apply_common_filters,
    apply_search_filter,
    apply_selection_state_filters,
)
from app.models import XbkCourse, XbkSelection, XbkStudent
from app.schemas.xbk.academic_year import AcademicYear
from app.schemas.xbk.data import XbkStudentStatus
from app.services.xbk.exports.common import force_text_cells
from app.services.xbk.grade_scope import course_grade_match

_STUDENT_STATUS_LABELS = {
    "active": "正常",
    "suspended": "休学",
    "exempt": "免修",
}


def _student_rows_to_df(rows: List[XbkStudent]) -> pd.DataFrame:
    return pd.DataFrame(
        [
            {
                "学年": r.year,
                "学期": r.term,
                "年级": r.grade,
                "班级": r.class_name,
                "学号": r.student_no,
                "姓名": r.name,
                "性别": r.gender,
                "状态": _STUDENT_STATUS_LABELS.get(str(getattr(r, "status", "active") or "active"), "正常"),
            }
            for r in rows
        ],
        columns=["学年", "学期", "年级", "班级", "学号", "姓名", "性别", "状态"],
    )


def _apply_student_filters(
    stmt: Any,
    year: Optional[AcademicYear],
    term: Optional[str],
    grade: Optional[str],
    class_name: Optional[str],
    search_text: Optional[str],
) -> Any:
    stmt = apply_common_filters(stmt, XbkStudent, year, term, grade, None)
    if class_name:
        stmt = stmt.where(XbkStudent.class_name == class_name)
    return apply_search_filter(
        stmt,
        search_text,
        [XbkStudent.student_no, XbkStudent.name, XbkStudent.class_name],
    )


async def _export_students(
    db: AsyncSession,
    year: Optional[AcademicYear],
    term: Optional[str],
    grade: Optional[str],
    class_name: Optional[str],
    search_text: Optional[str],
    status: Optional[XbkStudentStatus] = None,
) -> Tuple[pd.DataFrame, None]:
    stmt = select(XbkStudent).where(XbkStudent.is_deleted.is_(False))
    if status:
        stmt = stmt.where(XbkStudent.status == status)
    stmt = _apply_student_filters(stmt, year, term, grade, class_name, search_text)
    rows = (
        await db.execute(stmt.order_by(XbkStudent.class_name.asc(), XbkStudent.student_no.asc()))
    ).scalars().all()
    return _student_rows_to_df(list(rows)), None


def _course_export_sort_key(row: XbkCourse) -> Tuple[int, int, str, str, str]:
    code = str(row.course_code or "")
    if code.isdigit():
        return (0, int(code), "", str(row.year or ""), str(row.term or ""))
    return (1, 0, code, str(row.year or ""), str(row.term or ""))


async def _export_courses(
    db: AsyncSession,
    year: Optional[AcademicYear],
    term: Optional[str],
    grade: Optional[str],
    search_text: Optional[str],
) -> Tuple[pd.DataFrame, None]:
    stmt = select(XbkCourse).where(XbkCourse.is_deleted.is_(False))
    stmt = apply_common_filters(stmt, XbkCourse, year, term, None, None)
    if grade:
        stmt = stmt.where(course_grade_match(grade))
    stmt = apply_search_filter(
        stmt,
        search_text,
        [
            XbkCourse.course_code,
            XbkCourse.course_name,
            XbkCourse.teacher,
            XbkCourse.location,
        ],
    )
    rows = list((await db.execute(stmt)).scalars().all())
    rows.sort(key=_course_export_sort_key)
    df = pd.DataFrame(
        [
            {
                "学年": r.year,
                "学期": r.term,
                "年级": r.grade,
                "课程代码": r.course_code,
                "课程名称": r.course_name,
                "课程负责人": r.teacher,
                "各班限报人数": r.quota,
                "上课地点": r.location,
            }
            for r in rows
        ],
        columns=["学年", "学期", "年级", "课程代码", "课程名称", "课程负责人", "各班限报人数", "上课地点"],
    )
    return df, None


def _selection_join_conditions() -> Tuple[Any, Any, Any]:
    student_join = and_(
        XbkStudent.is_deleted.is_(False),
        XbkStudent.year == XbkSelection.year,
        XbkStudent.term == XbkSelection.term,
        XbkStudent.student_no == XbkSelection.student_no,
    )
    selection_join = and_(
        XbkSelection.is_deleted.is_(False),
        XbkSelection.year == XbkStudent.year,
        XbkSelection.term == XbkStudent.term,
        XbkSelection.student_no == XbkStudent.student_no,
    )
    course_join = and_(
        XbkCourse.is_deleted.is_(False),
        XbkCourse.year == XbkSelection.year,
        XbkCourse.term == XbkSelection.term,
        XbkCourse.course_code == XbkSelection.course_code,
    )
    return student_join, selection_join, course_join


async def _query_active_selections(
    db: AsyncSession,
    scope: str,
    year: Optional[AcademicYear],
    term: Optional[str],
    grade: Optional[str],
    class_name: Optional[str],
    search_text: Optional[str],
    course_code: Optional[str],
    selection_status: Optional[str],
    selection_join: Any,
    course_join: Any,
) -> List[Any]:
    is_active_student = XbkStudent.status == "active"
    status_label = case(
        (XbkStudent.status == "suspended", "休学"),
        (XbkStudent.status == "exempt", "免修"),
        else_="未选",
    )
    course_code_expr = case(
        (~is_active_student, status_label),
        else_=func.coalesce(func.nullif(XbkSelection.course_code, ""), "未选"),
    )
    student_name = (
        XbkStudent.name
        if scope == "course_results"
        else case(
            (
                and_(is_active_student, XbkSelection.id.is_not(None)),
                func.coalesce(func.nullif(XbkSelection.name, ""), XbkStudent.name),
            ),
            else_=XbkStudent.name,
        )
    )
    columns = [
        XbkStudent.year.label("year"),
        XbkStudent.term.label("term"),
        XbkStudent.grade.label("grade"),
        XbkStudent.student_no.label("student_no"),
        student_name.label("student_name"),
        course_code_expr.label("course_code"),
    ]
    if scope == "course_results":
        columns.extend(
            [
                XbkStudent.class_name.label("class_name"),
                case(
                    (~is_active_student, status_label),
                    else_=func.coalesce(func.nullif(XbkCourse.course_name, ""), "未选"),
                ).label("course_name"),
                case((is_active_student, XbkCourse.teacher), else_=None).label("teacher"),
                case((is_active_student, XbkCourse.location), else_=None).label("location"),
            ]
        )

    # Match the list's active-roster row set, including virtual unselected/status rows.
    # Grade remains live-roster grade, not the historical selection snapshot.
    stmt = (
        select(*columns)
        .select_from(XbkStudent)
        .outerjoin(XbkSelection, selection_join)
        .outerjoin(XbkCourse, course_join)
    )
    stmt = apply_common_filters(
        stmt.where(XbkStudent.is_deleted.is_(False)),
        XbkStudent,
        year,
        term,
        grade,
        None,
    )
    if class_name:
        stmt = stmt.where(XbkStudent.class_name == class_name)
    search_columns = [
        XbkStudent.student_no,
        XbkStudent.name,
        XbkStudent.class_name,
        XbkSelection.course_code,
    ]
    if scope == "course_results":
        search_columns.extend([XbkCourse.course_name, XbkCourse.teacher, XbkCourse.location])
    stmt = apply_search_filter(stmt, search_text, search_columns)
    stmt = apply_selection_state_filters(stmt, course_code, selection_status)

    order: List[Any] = [XbkStudent.class_name.asc()]
    if scope == "course_results":
        numeric_student_no = cast(
            func.nullif(func.regexp_replace(XbkStudent.student_no, r"\D", "", "g"), ""),
            Numeric(50, 0),
        )
        order.append(numeric_student_no.asc().nulls_last())
    order.extend([XbkStudent.student_no.asc(), XbkSelection.course_code.asc()])
    return list((await db.execute(stmt.order_by(*order))).all())


async def _query_orphan_selection_diagnostics(
    db: AsyncSession,
    scope: str,
    year: Optional[AcademicYear],
    term: Optional[str],
    grade: Optional[str],
    class_name: Optional[str],
    search_text: Optional[str],
    course_code: Optional[str],
    selection_status: Optional[str],
    student_join: Any,
    course_join: Any,
) -> List[Any]:
    if selection_status in {"unselected", "suspended"} or (
        course_code and course_code in (*UNSELECTED_COURSE_CODES, "休学", "免修")
    ):
        return []
    # Retain the previous orphan diagnostics, but not as fictitious list rows.
    # A soft-deleted parent is deliberately equivalent to a missing active one.
    diagnostic_columns = [
        XbkSelection.year.label("year"),
        XbkSelection.term.label("term"),
        XbkSelection.grade.label("grade"),
        XbkSelection.student_no.label("student_no"),
        XbkSelection.name.label("student_name"),
        XbkSelection.course_code.label("course_code"),
    ]
    if scope == "course_results":
        diagnostic_columns.extend(
            [
                XbkStudent.class_name.label("class_name"),
                XbkCourse.course_name.label("course_name"),
                XbkCourse.teacher.label("teacher"),
                XbkCourse.location.label("location"),
            ]
        )

    stmt = (
        select(*diagnostic_columns)
        .select_from(XbkSelection)
        .outerjoin(XbkStudent, student_join)
        .where(XbkSelection.is_deleted.is_(False), XbkStudent.id.is_(None))
    )
    if scope == "course_results":
        stmt = stmt.outerjoin(XbkCourse, course_join)
    stmt = apply_common_filters(stmt, XbkSelection, year, term, grade, None)
    if class_name:
        # No active roster means no class membership, as before this change.
        stmt = stmt.where(XbkStudent.class_name == class_name)

    search_columns = [XbkSelection.student_no, XbkSelection.course_code, XbkSelection.name]
    if scope == "course_results":
        search_columns.extend(
            [XbkStudent.class_name, XbkCourse.course_name, XbkCourse.teacher, XbkCourse.location]
        )
    stmt = apply_search_filter(stmt, search_text, search_columns)
    if course_code:
        stmt = stmt.where(XbkSelection.course_code == course_code)
    elif selection_status == "selected":
        stmt = stmt.where(XbkSelection.course_code.notin_(UNSELECTED_COURSE_CODES))
    return list(
        (await db.execute(stmt.order_by(XbkSelection.student_no.asc(), XbkSelection.course_code.asc()))).all()
    )


def _format_selection_export_row(row: Any, scope: str) -> Dict[str, Any]:
    result: Dict[str, Any] = {
        "学年": row.year,
        "学期": row.term,
        "年级": row.grade,
        "学号": row.student_no,
        "姓名": row.student_name,
        "课程代码": row.course_code,
    }
    if scope == "course_results":
        result.update(
            {
                "年级": row.grade or None,
                "姓名": row.student_name or None,
                "班级": row.class_name or None,
                "课程名称": row.course_name or None,
                "负责人": row.teacher or None,
                "地点": row.location or None,
            }
        )
    return result


async def _export_selections_or_results(
    db: AsyncSession,
    scope: str,
    year: Optional[AcademicYear],
    term: Optional[str],
    grade: Optional[str],
    class_name: Optional[str],
    search_text: Optional[str],
    course_code: Optional[str] = None,
    selection_status: Optional[str] = None,
) -> Tuple[pd.DataFrame, pd.DataFrame]:
    student_join, selection_join, course_join = _selection_join_conditions()
    rows = await _query_active_selections(
        db,
        scope,
        year,
        term,
        grade,
        class_name,
        search_text,
        course_code,
        selection_status,
        selection_join,
        course_join,
    )
    diagnostic_rows = await _query_orphan_selection_diagnostics(
        db,
        scope,
        year,
        term,
        grade,
        class_name,
        search_text,
        course_code,
        selection_status,
        student_join,
        course_join,
    )
    headers = (
        ["学年", "学期", "年级", "班级", "学号", "姓名", "课程代码", "课程名称", "负责人", "地点"]
        if scope == "course_results"
        else ["学年", "学期", "年级", "学号", "姓名", "课程代码"]
    )
    # Explicit columns retain an intelligible sheet even when there are no rows.
    df = pd.DataFrame([_format_selection_export_row(r, scope) for r in rows], columns=headers)
    diagnostics_df = pd.DataFrame(
        [_format_selection_export_row(r, scope) for r in diagnostic_rows], columns=headers
    )
    return df, diagnostics_df


async def _export_unselected(
    db: AsyncSession,
    year: Optional[AcademicYear],
    term: Optional[str],
    grade: Optional[str],
    class_name: Optional[str],
    search_text: Optional[str],
) -> Tuple[pd.DataFrame, None]:
    has_real_selection = select(XbkSelection.id).where(
        XbkSelection.is_deleted.is_(False),
        XbkSelection.year == XbkStudent.year,
        XbkSelection.term == XbkStudent.term,
        XbkSelection.student_no == XbkStudent.student_no,
        XbkSelection.course_code.notin_(UNSELECTED_COURSE_CODES),
    ).exists()
    stmt = select(XbkStudent).where(
        XbkStudent.is_deleted.is_(False),
        XbkStudent.status == "active",
        ~has_real_selection,
    )
    stmt = _apply_student_filters(stmt, year, term, grade, class_name, search_text)
    rows = (
        await db.execute(stmt.order_by(XbkStudent.class_name.asc(), XbkStudent.student_no.asc()))
    ).scalars().all()
    return _student_rows_to_df(list(rows)), None


async def _export_suspended(
    db: AsyncSession,
    year: Optional[AcademicYear],
    term: Optional[str],
    grade: Optional[str],
    class_name: Optional[str],
    search_text: Optional[str],
) -> Tuple[pd.DataFrame, None]:
    students_stmt = select(XbkStudent).where(
        XbkStudent.is_deleted.is_(False),
        XbkStudent.status.in_(("suspended", "exempt")),
    )
    students_stmt = _apply_student_filters(
        students_stmt, year, term, grade, class_name, search_text
    )
    rows = (
        await db.execute(
            students_stmt.order_by(XbkStudent.class_name.asc(), XbkStudent.student_no.asc())
        )
    ).scalars().all()
    return _student_rows_to_df(list(rows)), None


async def build_export_frames(
    db: AsyncSession,
    *,
    scope: str,
    year: Optional[AcademicYear],
    term: Optional[str],
    grade: Optional[str],
    class_name: Optional[str],
    search_text: Optional[str],
    status: Optional[XbkStudentStatus] = None,
    course_code: Optional[str] = None,
    selection_status: Optional[str] = None,
) -> Tuple[pd.DataFrame, Optional[pd.DataFrame]]:
    if scope == "students":
        return await _export_students(db, year, term, grade, class_name, search_text, status)
    if scope == "courses":
        return await _export_courses(db, year, term, grade, search_text)
    if scope in {"selections", "course_results"}:
        return await _export_selections_or_results(
            db, scope, year, term, grade, class_name, search_text, course_code, selection_status
        )
    if scope == "unselected":
        return await _export_unselected(db, year, term, grade, class_name, search_text)
    if scope == "suspended":
        return await _export_suspended(db, year, term, grade, class_name, search_text)
    raise HTTPException(status_code=422, detail=f"不支持的导出范围: {scope}")


def write_export_workbook(
    df: pd.DataFrame,
    diagnostics_df: Optional[pd.DataFrame],
    style_worksheet: Callable[[Any], None],
) -> io.BytesIO:
    """同步生成导出工作簿（openpyxl 写盘 + 逐 sheet 样式）。"""
    output = io.BytesIO()
    with pd.ExcelWriter(output, engine="openpyxl") as writer:
        df.to_excel(writer, index=False, sheet_name="data")
        if diagnostics_df is not None:
            diagnostics_df.to_excel(writer, index=False, sheet_name="diagnostics")
        for ws in writer.book.worksheets:
            style_worksheet(ws)
            force_text_cells(ws)
    output.seek(0)
    return output
