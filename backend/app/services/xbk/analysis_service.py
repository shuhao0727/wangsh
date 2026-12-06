"""XBK（校本课）统计分析服务层：封装摘要、课程容量、班级分布及未选/休学名册查询。"""

from __future__ import annotations

import re
from typing import Any, Dict, Optional

from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.endpoints.xbk._common import UNSELECTED_COURSE_CODES
from app.models import XbkCourse, XbkSelection, XbkStudent
from app.schemas.xbk.academic_year import AcademicYear
from app.schemas.xbk.data import XbkStudentOut


def _has_selection():
    """Match the roster identity, not just a student number shared by other terms."""
    return select(XbkSelection.id).where(
        XbkSelection.is_deleted.is_(False),
        XbkSelection.year == XbkStudent.year,
        XbkSelection.term == XbkStudent.term,
        XbkSelection.student_no == XbkStudent.student_no,
    ).exists()


def _student_scope_filters(
    year: Optional[AcademicYear],
    term: Optional[str],
    grade: Optional[str],
    class_name: Optional[str],
) -> list:
    filters: list = [XbkStudent.is_deleted.is_(False)]
    if year is not None:
        filters.append(XbkStudent.year == year)
    if term:
        filters.append(XbkStudent.term == term)
    if grade:
        filters.append(XbkStudent.grade == grade)
    if class_name:
        filters.append(XbkStudent.class_name == class_name)
    return filters


def _course_scope_filters(
    year: Optional[AcademicYear],
    term: Optional[str],
    grade: Optional[str],
    class_name: Optional[str],
    student_filters: list,
) -> list:
    filters: list = [
        XbkCourse.is_deleted.is_(False),
        XbkCourse.course_code.notin_(UNSELECTED_COURSE_CODES),
    ]
    if year is not None:
        filters.append(XbkCourse.year == year)
    if term:
        filters.append(XbkCourse.term == term)
    if grade:
        filters.append(XbkCourse.grade == grade)
    if class_name:
        scoped_grades = (
            select(XbkStudent.grade)
            .where(*student_filters, XbkStudent.grade.is_not(None))
            .distinct()
        )
        filters.append(XbkCourse.grade.in_(scoped_grades))
    return filters


def _student_scope_subquery(student_filters: list):
    return (
        select(
            XbkStudent.student_no.label("student_no"),
            XbkStudent.year.label("year"),
            XbkStudent.term.label("term"),
        )
        .where(*student_filters)
        .subquery()
    )


def _selection_scope_count(student_scope_sub):
    return (
        select(func.count())
        .select_from(XbkSelection)
        .join(
            student_scope_sub,
            and_(
                XbkSelection.student_no == student_scope_sub.c.student_no,
                XbkSelection.year == student_scope_sub.c.year,
                XbkSelection.term == student_scope_sub.c.term,
            ),
        )
        .where(XbkSelection.is_deleted.is_(False))
    )


async def get_summary(
    db: AsyncSession,
    *,
    year: Optional[AcademicYear] = None,
    term: Optional[str] = None,
    grade: Optional[str] = None,
    class_name: Optional[str] = None,
) -> Dict[str, Any]:
    student_filters = _student_scope_filters(year, term, grade, class_name)
    course_filters = _course_scope_filters(year, term, grade, class_name, student_filters)

    students = (await db.execute(select(func.count()).select_from(XbkStudent).where(*student_filters))).scalar_one() or 0
    courses = (await db.execute(select(func.count()).select_from(XbkCourse).where(*course_filters))).scalar_one() or 0

    student_scope_sub = _student_scope_subquery(student_filters)
    selection_scope = _selection_scope_count(student_scope_sub)
    selections = (await db.execute(selection_scope.where(XbkSelection.course_code.notin_(UNSELECTED_COURSE_CODES)))).scalar_one() or 0
    unselected_count = (await db.execute(selection_scope.where(XbkSelection.course_code.in_(UNSELECTED_COURSE_CODES)))).scalar_one() or 0
    suspended_count = (
        await db.execute(select(func.count()).select_from(XbkStudent).where(*student_filters, ~_has_selection()))
    ).scalar_one() or 0

    return {
        "students": int(students),
        "courses": int(courses),
        "selections": int(selections),
        "unselected_count": int(unselected_count),
        "suspended_count": int(suspended_count),
    }


def _group_selected_buckets(rows) -> dict[str, set[tuple[Optional[str], str]]]:
    """按课程聚合实际产生选课的 (年级, 班级) 分桶。"""
    buckets: dict[str, set[tuple[Optional[str], str]]] = {}
    for code, grade, cls in rows:
        buckets.setdefault(str(code), set()).add(
            (str(grade) if grade is not None else None, str(cls))
        )
    return buckets


def _course_stats_item(
    code, name, quota, course_grade, count,
    roster_buckets: set[tuple[Optional[str], str]],
    selected_buckets: dict[str, set[tuple[Optional[str], str]]],
) -> Dict[str, Any]:
    """单门课程的容量口径：基数桶 + 跨年级选课产生的真实分桶。"""
    if course_grade:
        base_buckets = {b for b in roster_buckets if b[0] == str(course_grade)}
        basis = "per_grade_class"
    else:
        base_buckets = set(roster_buckets)
        basis = "unset_grade"
    cross_buckets = selected_buckets.get(str(code), set()) - base_buckets
    if cross_buckets:
        basis = "cross_grade"
    class_count = len(base_buckets | cross_buckets)
    return {
        "course_code": str(code),
        "course_name": str(name),
        "count": int(count),
        "quota": int(quota or 0),
        "grade": str(course_grade) if course_grade else None,
        "class_count": class_count,
        "allowed_total": int(quota or 0) * class_count,
        "capacity_basis": basis,
    }


async def _class_scope(
    db: AsyncSession, student_filters: list,
) -> tuple[int, set[tuple[Optional[str], str]]]:
    """返回范围内的班级总数与 (年级, 班级) 分桶。"""
    class_count_stmt = (
        select(XbkStudent.grade, func.count(func.distinct(XbkStudent.class_name)).label("count"))
        .where(*student_filters)
        .group_by(XbkStudent.grade)
    )
    class_counts = {
        str(row_grade) if row_grade is not None else "": int(count or 0)
        for row_grade, count in (await db.execute(class_count_stmt)).all()
    }
    bucket_rows = (
        await db.execute(
            select(XbkStudent.grade, XbkStudent.class_name).where(*student_filters).distinct()
        )
    ).all()
    buckets: set[tuple[Optional[str], str]] = {
        (str(row_grade) if row_grade is not None else None, str(cls))
        for row_grade, cls in bucket_rows
    }
    return sum(class_counts.values()), buckets


async def _query_course_enrollment_rows(
    db: AsyncSession, student_scope_sub, course_filters: list
):
    selection_counts = (
        select(
            XbkSelection.year.label("year"),
            XbkSelection.term.label("term"),
            XbkSelection.course_code.label("course_code"),
            func.count(XbkSelection.id).label("count"),
        )
        .join(
            student_scope_sub,
            and_(
                XbkSelection.year == student_scope_sub.c.year,
                XbkSelection.term == student_scope_sub.c.term,
                XbkSelection.student_no == student_scope_sub.c.student_no,
            ),
        )
        .where(
            XbkSelection.is_deleted.is_(False),
            XbkSelection.course_code.notin_(UNSELECTED_COURSE_CODES),
        )
        .group_by(XbkSelection.year, XbkSelection.term, XbkSelection.course_code)
        .subquery()
    )
    course_stmt = (
        select(
            XbkCourse.course_code,
            XbkCourse.course_name,
            XbkCourse.quota,
            XbkCourse.grade.label("course_grade"),
            func.coalesce(selection_counts.c.count, 0).label("count"),
        )
        .outerjoin(
            selection_counts,
            and_(
                XbkCourse.year == selection_counts.c.year,
                XbkCourse.term == selection_counts.c.term,
                XbkCourse.course_code == selection_counts.c.course_code,
            ),
        )
        .where(*course_filters)
    )
    return (await db.execute(course_stmt)).all()


async def _query_selected_buckets(db: AsyncSession, student_filters: list):
    rows = (
        await db.execute(
            select(XbkSelection.course_code, XbkStudent.grade, XbkStudent.class_name)
            .select_from(XbkSelection)
            .join(
                XbkStudent,
                and_(
                    XbkStudent.year == XbkSelection.year,
                    XbkStudent.term == XbkSelection.term,
                    XbkStudent.student_no == XbkSelection.student_no,
                ),
            )
            .where(
                XbkSelection.is_deleted.is_(False),
                XbkSelection.course_code.notin_(UNSELECTED_COURSE_CODES),
                XbkStudent.is_deleted.is_(False),
                *student_filters,
            )
            .distinct()
        )
    ).all()
    return _group_selected_buckets(rows)


def _course_sort_key(item: Dict[str, Any]):
    code = item["course_code"]
    if code == "":
        item["course_code"] = "未选"
        item["course_name"] = "未选"
        return (2, 0)
    if code == "未选":
        return (2, 0)
    if code == "休学或其他":
        return (3, 0)
    if code.isdigit():
        return (0, int(code))
    return (1, code)


async def get_course_stats(
    db: AsyncSession,
    *,
    year: Optional[AcademicYear] = None,
    term: Optional[str] = None,
    grade: Optional[str] = None,
    class_name: Optional[str] = None,
) -> Dict[str, Any]:
    student_filters = _student_scope_filters(year, term, grade, class_name)
    course_filters = _course_scope_filters(year, term, grade, class_name, student_filters)

    scoped_class_count, roster_buckets = await _class_scope(db, student_filters)
    student_scope_sub = _student_scope_subquery(student_filters)
    rows = await _query_course_enrollment_rows(db, student_scope_sub, course_filters)
    selected_buckets = await _query_selected_buckets(db, student_filters)

    items = [
        _course_stats_item(code, name, quota, course_grade, count, roster_buckets, selected_buckets)
        for code, name, quota, course_grade, count in rows
    ]

    unselected_stmt = _selection_scope_count(student_scope_sub).where(
        XbkSelection.course_code.in_(UNSELECTED_COURSE_CODES)
    )
    unselected_count = int((await db.execute(unselected_stmt)).scalar_one() or 0)
    if unselected_count:
        items.append({
            "course_code": "未选", "course_name": "未选", "count": unselected_count,
            "quota": 0, "grade": grade, "class_count": scoped_class_count,
            "allowed_total": 0, "capacity_basis": None,
        })

    suspended_count = (
        await db.execute(select(func.count()).select_from(XbkStudent).where(*student_filters, ~_has_selection()))
    ).scalar_one() or 0
    if suspended_count > 0:
        items.append({
            "course_code": "休学或其他", "course_name": "休学或其他", "count": suspended_count,
            "quota": 0, "grade": grade, "class_count": 0,
            "allowed_total": 0, "capacity_basis": None,
        })

    items.sort(key=_course_sort_key)
    return {"items": items}


def _class_sort_key(item: Dict[str, Any]):
    name = item["class_name"]
    match = re.search(r"\((\d+)\)", name) or re.search(r"（(\d+)）", name) or re.search(r"(\d+)", name)
    if match:
        return (str(item.get("grade") or ""), 0, int(match.group(1)), name)
    return (str(item.get("grade") or ""), 1, 0, name)


async def get_class_stats(
    db: AsyncSession,
    *,
    year: Optional[AcademicYear] = None,
    term: Optional[str] = None,
    grade: Optional[str] = None,
    class_name: Optional[str] = None,
) -> Dict[str, Any]:
    student_filters = _student_scope_filters(year, term, grade, class_name)
    stmt = (
        select(XbkStudent.grade, XbkStudent.class_name, func.count().label("count"))
        .where(*student_filters)
        .group_by(XbkStudent.grade, XbkStudent.class_name)
    )
    rows = (await db.execute(stmt)).all()
    items = [
        {"grade": str(row_grade) if row_grade else None, "class_name": str(cls), "count": int(count)}
        for row_grade, cls, count in rows
    ]
    items.sort(key=_class_sort_key)
    return {"items": items}


async def get_students_with_empty_selection(
    db: AsyncSession,
    *,
    year: Optional[AcademicYear] = None,
    term: Optional[str] = None,
    grade: Optional[str] = None,
    class_name: Optional[str] = None,
) -> Dict[str, Any]:
    stmt = (
        select(XbkStudent)
        .select_from(XbkSelection)
        .join(
            XbkStudent,
            and_(
                XbkStudent.is_deleted.is_(False),
                XbkStudent.year == XbkSelection.year,
                XbkStudent.term == XbkSelection.term,
                XbkStudent.student_no == XbkSelection.student_no,
            ),
        )
        .where(
            XbkSelection.is_deleted.is_(False),
            XbkSelection.course_code.in_(UNSELECTED_COURSE_CODES),
        )
    )
    if year is not None:
        stmt = stmt.where(XbkSelection.year == year)
    if term:
        stmt = stmt.where(XbkSelection.term == term)
    if grade:
        stmt = stmt.where(XbkStudent.grade == grade)
    if class_name:
        stmt = stmt.where(XbkStudent.class_name == class_name)

    rows = (
        await db.execute(stmt.order_by(XbkStudent.class_name.asc(), XbkStudent.student_no.asc()))
    ).scalars().all()
    return {"items": [XbkStudentOut.model_validate(r).model_dump() for r in rows]}


async def get_students_without_selection(
    db: AsyncSession,
    *,
    year: Optional[AcademicYear] = None,
    term: Optional[str] = None,
    grade: Optional[str] = None,
    class_name: Optional[str] = None,
) -> Dict[str, Any]:
    student_filters = _student_scope_filters(year, term, grade, class_name)
    students_stmt = select(XbkStudent).where(*student_filters, ~_has_selection())
    rows = (
        await db.execute(students_stmt.order_by(XbkStudent.class_name.asc(), XbkStudent.student_no.asc()))
    ).scalars().all()
    return {"items": [XbkStudentOut.model_validate(row).model_dump() for row in rows]}
