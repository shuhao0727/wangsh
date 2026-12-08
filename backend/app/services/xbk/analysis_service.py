"""XBK（校本课）统计分析服务层：封装摘要、课程容量、班级分布及未选/休学/免修名册查询。"""

from __future__ import annotations

from typing import Any, Dict, Optional

from sqlalchemy import and_, case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.endpoints.xbk._common import UNSELECTED_COURSE_CODES, apply_search_filter
from app.models import XbkCourse, XbkSelection, XbkStudent
from app.schemas.xbk.academic_year import AcademicYear
from app.schemas.xbk.data import XbkStudentOut
from app.services.xbk.analysis_helpers import (
    class_sort_key,
    course_bucket_summary,  # noqa: F401
    course_scope_filters,
    course_sort_key,
    course_stats_item,
    has_any_selection,
    has_real_selection,
    student_scope_filters,
    virtual_course_stats_rows,
)
from app.services.xbk.grade_scope import normalize_grade


async def _count_overbooked_buckets(db: AsyncSession, student_filters: list) -> int:
    rows = (
        await db.execute(
            select(
                XbkSelection.year,
                XbkSelection.term,
                XbkSelection.course_code,
                XbkStudent.grade,
                XbkStudent.class_name,
                XbkCourse.grade,
                XbkCourse.quota,
                func.count(XbkSelection.id),
            )
            .select_from(XbkSelection)
            .join(
                XbkStudent,
                and_(
                    XbkStudent.year == XbkSelection.year,
                    XbkStudent.term == XbkSelection.term,
                    XbkStudent.student_no == XbkSelection.student_no,
                ),
            )
            .join(
                XbkCourse,
                and_(
                    XbkCourse.is_deleted.is_(False),
                    XbkCourse.year == XbkSelection.year,
                    XbkCourse.term == XbkSelection.term,
                    XbkCourse.course_code == XbkSelection.course_code,
                ),
            )
            .where(
                *student_filters,
                XbkStudent.status == "active",
                XbkSelection.is_deleted.is_(False),
                XbkSelection.course_code.notin_(UNSELECTED_COURSE_CODES),
            )
            .group_by(
                XbkSelection.year,
                XbkSelection.term,
                XbkSelection.course_code,
                XbkStudent.grade,
                XbkStudent.class_name,
                XbkCourse.grade,
                XbkCourse.quota,
            )
        )
    ).all()
    bucket_totals: dict[tuple[str, str, str, Optional[str], str], tuple[int, int]] = {}
    for year, term, code, st_grade, cls, c_grade, quota, cnt in rows:
        eligible = normalize_grade(c_grade) is None or normalize_grade(c_grade) == normalize_grade(st_grade)
        effective_quota = int(quota or 0) if eligible else 0
        key = (str(year), str(term), str(code), normalize_grade(st_grade), str(cls))
        prev_cnt, _ = bucket_totals.get(key, (0, effective_quota))
        bucket_totals[key] = (prev_cnt + int(cnt or 0), effective_quota)
    return sum(1 for used, limit in bucket_totals.values() if used > limit)


async def get_summary(
    db: AsyncSession,
    *,
    year: Optional[AcademicYear] = None,
    term: Optional[str] = None,
    grade: Optional[str] = None,
    class_name: Optional[str] = None,
) -> Dict[str, Any]:
    student_filters = student_scope_filters(year, term, grade, class_name)
    course_filters = course_scope_filters(year, term, grade, class_name, student_filters)

    is_active = XbkStudent.status == "active"
    has_real = has_real_selection()
    has_any = has_any_selection()
    agg_row = (
        await db.execute(
            select(
                func.count(XbkStudent.id),
                func.coalesce(func.sum(case((is_active, 1), else_=0)), 0),
                func.coalesce(func.sum(case((and_(is_active, has_real), 1), else_=0)), 0),
                func.coalesce(func.sum(case((XbkStudent.status.in_(("suspended", "exempt")), 1), else_=0)), 0),
                func.coalesce(func.sum(case((XbkStudent.status == "exempt", 1), else_=0)), 0),
                func.coalesce(func.sum(case((and_(is_active, ~has_any), 1), else_=0)), 0),
            ).where(*student_filters)
        )
    ).one()

    total_students = int(agg_row[0] or 0)
    active_students = int(agg_row[1] or 0)
    selections_count = int(agg_row[2] or 0)
    unselected_count = max(0, active_students - selections_count)
    suspended_count = int(agg_row[3] or 0)
    exempt_count = int(agg_row[4] or 0)
    no_selection_students = int(agg_row[5] or 0)

    courses_count = (await db.execute(select(func.count()).select_from(XbkCourse).where(*course_filters))).scalar_one() or 0
    overbooked = await _count_overbooked_buckets(db, student_filters)

    return {
        "students": total_students,
        "active_students": active_students,
        "courses": int(courses_count),
        "selections": selections_count,
        "unselected_count": unselected_count,
        "suspended_count": suspended_count,
        "exempt_count": exempt_count,
        "no_selection_students": no_selection_students,
        "completion_rate": round(selections_count / active_students * 100, 1) if active_students else 0.0,
        "overbooked_bucket_count": overbooked,
    }


async def _class_scope(
    db: AsyncSession, student_filters: list,
) -> tuple[int, dict[tuple[str, str], set[tuple[Optional[str], str]]]]:
    bucket_rows = (
        await db.execute(
            select(XbkStudent.year, XbkStudent.term, XbkStudent.grade, XbkStudent.class_name)
            .where(*student_filters, XbkStudent.status == "active")
            .distinct()
        )
    ).all()
    by_period: dict[tuple[str, str], set[tuple[Optional[str], str]]] = {}
    distinct_classes: set[tuple[Optional[str], str]] = set()
    for row_year, row_term, row_grade, cls in bucket_rows:
        bucket = (normalize_grade(row_grade), str(cls))
        distinct_classes.add(bucket)
        by_period.setdefault((str(row_year), str(row_term)), set()).add(bucket)
    return len(distinct_classes), by_period


async def _query_course_bucket_counts(
    db: AsyncSession, student_filters: list,
) -> tuple[
    dict[tuple[str, str, str], int],
    dict[tuple[str, str, str], list[tuple[tuple[Optional[str], str], int]]],
]:
    rows = (
        await db.execute(
            select(
                XbkSelection.year,
                XbkSelection.term,
                XbkSelection.course_code,
                XbkStudent.grade,
                XbkStudent.class_name,
                func.count(XbkSelection.id),
            )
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
                *student_filters,
                XbkStudent.status == "active",
                XbkSelection.is_deleted.is_(False),
                XbkSelection.course_code.notin_(UNSELECTED_COURSE_CODES),
            )
            .group_by(
                XbkSelection.year,
                XbkSelection.term,
                XbkSelection.course_code,
                XbkStudent.grade,
                XbkStudent.class_name,
            )
        )
    ).all()
    totals: dict[tuple[str, str, str], int] = {}
    per_bucket_map: dict[tuple[str, str, str], dict[tuple[Optional[str], str], int]] = {}
    for row_year, row_term, code, row_grade, cls, cnt in rows:
        key = (str(row_year), str(row_term), str(code))
        count_int = int(cnt or 0)
        totals[key] = totals.get(key, 0) + count_int
        bucket = (normalize_grade(row_grade), str(cls))
        buckets = per_bucket_map.setdefault(key, {})
        buckets[bucket] = buckets.get(bucket, 0) + count_int
    per_bucket = {k: list(v.items()) for k, v in per_bucket_map.items()}
    return totals, per_bucket


async def get_course_stats(
    db: AsyncSession,
    *,
    year: Optional[AcademicYear] = None,
    term: Optional[str] = None,
    grade: Optional[str] = None,
    class_name: Optional[str] = None,
    include_virtual: bool = True,
) -> Dict[str, Any]:
    student_filters = student_scope_filters(year, term, grade, class_name)
    course_filters = course_scope_filters(year, term, grade, class_name, student_filters)

    scoped_class_count, roster_by_period = await _class_scope(db, student_filters)
    course_rows = (await db.execute(select(XbkCourse).where(*course_filters))).scalars().all()
    totals, per_bucket = await _query_course_bucket_counts(db, student_filters)

    items = [
        course_stats_item(
            course,
            totals.get((str(course.year), str(course.term), str(course.course_code)), 0),
            roster_by_period.get((str(course.year), str(course.term)), set()),
            per_bucket.get((str(course.year), str(course.term), str(course.course_code)), []),
        )
        for course in course_rows
    ]

    if include_virtual:
        status_row = (
            await db.execute(
                select(
                    func.coalesce(func.sum(case((and_(XbkStudent.status == "active", ~has_real_selection()), 1), else_=0)), 0),
                    func.coalesce(func.sum(case((XbkStudent.status == "suspended", 1), else_=0)), 0),
                    func.coalesce(func.sum(case((XbkStudent.status == "exempt", 1), else_=0)), 0),
                ).where(*student_filters)
            )
        ).one()
        items.extend(virtual_course_stats_rows(status_row, grade, scoped_class_count))

    items.sort(key=course_sort_key)
    return {"items": items}


async def get_class_stats(
    db: AsyncSession,
    *,
    year: Optional[AcademicYear] = None,
    term: Optional[str] = None,
    grade: Optional[str] = None,
    class_name: Optional[str] = None,
) -> Dict[str, Any]:
    student_filters = student_scope_filters(year, term, grade, class_name)
    is_active = XbkStudent.status == "active"
    selected_cond = and_(is_active, has_real_selection())
    suspended_cond = XbkStudent.status.in_(("suspended", "exempt"))
    stmt = (
        select(
            XbkStudent.grade,
            XbkStudent.class_name,
            func.count(XbkStudent.id).label("count"),
            func.coalesce(func.sum(case((is_active, 1), else_=0)), 0).label("active_count"),
            func.coalesce(func.sum(case((selected_cond, 1), else_=0)), 0).label("selected_count"),
            func.coalesce(func.sum(case((suspended_cond, 1), else_=0)), 0).label("suspended_count"),
            func.coalesce(func.sum(case((XbkStudent.status == "suspended", 1), else_=0)), 0).label("suspended_only_count"),
            func.coalesce(func.sum(case((XbkStudent.status == "exempt", 1), else_=0)), 0).label("exempt_count"),
        )
        .where(*student_filters)
        .group_by(XbkStudent.grade, XbkStudent.class_name)
    )
    rows = (await db.execute(stmt)).all()
    items = []
    for row_grade, cls, total_cnt, active_cnt, selected_cnt, suspended_cnt, suspended_only_cnt, exempt_cnt in rows:
        active_val = int(active_cnt or 0)
        selected_val = int(selected_cnt or 0)
        items.append({
            "grade": str(row_grade) if row_grade else None,
            "class_name": str(cls),
            "count": int(total_cnt or 0),
            "active_count": active_val,
            "selected_count": selected_val,
            "unselected_count": max(0, active_val - selected_val),
            "suspended_count": int(suspended_cnt or 0),
            "suspended_only_count": int(suspended_only_cnt or 0),
            "exempt_count": int(exempt_cnt or 0),
            "completion_rate": round(selected_val / active_val * 100, 1) if active_val else 0.0,
        })
    items.sort(key=class_sort_key)
    return {"items": items}


async def _query_student_roster_list(
    db: AsyncSession,
    stmt,
    search_text: Optional[str],
    page: Optional[int],
    size: Optional[int],
) -> Dict[str, Any]:
    stmt = apply_search_filter(stmt, search_text, [XbkStudent.student_no, XbkStudent.name, XbkStudent.class_name])
    total = int((await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one() or 0)
    ordered = stmt.order_by(XbkStudent.class_name.asc(), XbkStudent.student_no.asc())
    if page is not None or size is not None:
        p = max(1, page or 1)
        s = max(1, min(500, size or 50))
        ordered = ordered.offset((p - 1) * s).limit(s)
    else:
        ordered = ordered.limit(5000)
    rows = (await db.execute(ordered)).scalars().all()
    return {"total": total, "items": [XbkStudentOut.model_validate(r).model_dump() for r in rows]}


async def get_students_with_empty_selection(
    db: AsyncSession,
    *,
    year: Optional[AcademicYear] = None,
    term: Optional[str] = None,
    grade: Optional[str] = None,
    class_name: Optional[str] = None,
    search_text: Optional[str] = None,
    page: Optional[int] = None,
    size: Optional[int] = None,
) -> Dict[str, Any]:
    """查询在读但尚未选课的学生（含未产生选课记录与显式置为未选的在读学生）。"""
    student_filters = student_scope_filters(year, term, grade, class_name)
    stmt = select(XbkStudent).where(
        *student_filters,
        XbkStudent.status == "active",
        ~has_real_selection(),
    )
    return await _query_student_roster_list(db, stmt, search_text, page, size)


async def get_students_without_selection(
    db: AsyncSession,
    *,
    year: Optional[AcademicYear] = None,
    term: Optional[str] = None,
    grade: Optional[str] = None,
    class_name: Optional[str] = None,
    search_text: Optional[str] = None,
    page: Optional[int] = None,
    size: Optional[int] = None,
) -> Dict[str, Any]:
    """查询明确处于休学或免修状态的学生名单。"""
    student_filters = student_scope_filters(year, term, grade, class_name)
    stmt = select(XbkStudent).where(
        *student_filters,
        XbkStudent.status.in_(("suspended", "exempt")),
    )
    return await _query_student_roster_list(db, stmt, search_text, page, size)
