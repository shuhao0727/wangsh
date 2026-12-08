"""XBK（校本课）统计分析纯函数辅助模块。"""

from __future__ import annotations

import re
from typing import Any, Dict, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession  # noqa: F401 (re-export convenience if needed)

from app.api.endpoints.xbk._common import UNSELECTED_COURSE_CODES
from app.models import XbkCourse, XbkSelection, XbkStudent
from app.schemas.xbk.academic_year import AcademicYear
from app.services.xbk.grade_scope import course_grade_match, course_grades_match, normalize_grade


def has_any_selection():
    """学生当前是否存在未软删除的选课记录。"""
    return select(XbkSelection.id).where(
        XbkSelection.is_deleted.is_(False),
        XbkSelection.year == XbkStudent.year,
        XbkSelection.term == XbkStudent.term,
        XbkSelection.student_no == XbkStudent.student_no,
    ).exists()


def has_real_selection():
    """在读学生是否持有有效非空选课记录。"""
    return select(XbkSelection.id).where(
        XbkSelection.is_deleted.is_(False),
        XbkSelection.year == XbkStudent.year,
        XbkSelection.term == XbkStudent.term,
        XbkSelection.student_no == XbkStudent.student_no,
        XbkSelection.course_code.notin_(UNSELECTED_COURSE_CODES),
    ).exists()


def student_scope_filters(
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


def course_scope_filters(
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
        filters.append(course_grade_match(grade))
    if class_name:
        scoped_grades = (
            select(XbkStudent.grade)
            .where(*student_filters, XbkStudent.grade.is_not(None))
            .distinct()
        )
        filters.append(course_grades_match(scoped_grades))
    return filters


def _split_bucket_counts(
    base_buckets: set[tuple[Optional[str], str]],
    bucket_counts: list[tuple[tuple[Optional[str], str], int]],
) -> tuple[list[tuple[tuple[Optional[str], str], int]], list[tuple[tuple[Optional[str], str], int]]]:
    eligible: list[tuple[tuple[Optional[str], str], int]] = []
    cross: list[tuple[tuple[Optional[str], str], int]] = []
    for bucket, used in bucket_counts:
        (eligible if bucket in base_buckets else cross).append((bucket, used))
    return eligible, cross


def course_bucket_summary(
    course_grade: Optional[str],
    quota: int,
    roster_buckets: set[tuple[Optional[str], str]],
    bucket_counts: list[tuple[tuple[Optional[str], str], int]],
) -> tuple[int, int, str, int, int]:
    """按课程面向年级统计有效容量的班级桶，跨年级历史占用按限额 0 判超额。"""
    base_buckets = (
        {b for b in roster_buckets if b[0] == course_grade}
        if course_grade
        else set(roster_buckets)
    )
    eligible_counts, cross_counts = _split_bucket_counts(base_buckets, bucket_counts)
    cross_buckets = {b for b, _ in cross_counts}
    if cross_buckets:
        basis = "cross_grade"
    elif course_grade:
        basis = "per_grade_class"
    else:
        basis = "unset_grade"
    class_count = len(base_buckets | cross_buckets)
    allowed_total = quota * class_count
    full_cnt = sum(1 for _, used in eligible_counts if quota > 0 and used == quota)
    over_cnt = sum(1 for _, used in eligible_counts if used > quota) + sum(
        1 for _, used in cross_counts if used > 0
    )
    return class_count, allowed_total, basis, full_cnt, over_cnt


def course_stats_item(
    course: XbkCourse,
    count: int,
    roster_buckets: set[tuple[Optional[str], str]],
    bucket_counts: list[tuple[tuple[Optional[str], str], int]],
) -> Dict[str, Any]:
    quota = int(course.quota or 0)
    course_grade = normalize_grade(course.grade)
    class_count, allowed_total, basis, full_cnt, over_cnt = course_bucket_summary(
        course_grade, quota, roster_buckets, bucket_counts,
    )
    count_int = int(count)
    return {
        "course_code": str(course.course_code),
        "course_name": str(course.course_name),
        "teacher": str(course.teacher) if course.teacher else None,
        "location": str(course.location) if course.location else None,
        "count": count_int,
        "quota": quota,
        "grade": course_grade,
        "class_count": class_count,
        "allowed_total": allowed_total,
        "remaining": allowed_total - count_int,
        "fill_rate": round(count_int / allowed_total * 100, 1) if allowed_total else 0.0,
        "full_class_count": full_cnt,
        "overbooked_class_count": over_cnt,
        "capacity_basis": basis,
    }


def virtual_course_stats_rows(
    status_row: Any,
    grade: Optional[str],
    scoped_class_count: int,
) -> list[Dict[str, Any]]:
    rows: list[Dict[str, Any]] = []
    for label, cnt, cls_cnt in (
        ("未选", int(status_row[0] or 0), scoped_class_count),
        ("休学", int(status_row[1] or 0), 0),
        ("免修", int(status_row[2] or 0), 0),
    ):
        if cnt > 0:
            rows.append({
                "course_code": label,
                "course_name": label,
                "teacher": None,
                "location": None,
                "count": cnt,
                "quota": 0,
                "grade": grade,
                "class_count": cls_cnt,
                "allowed_total": 0,
                "remaining": 0,
                "fill_rate": 0.0,
                "full_class_count": 0,
                "overbooked_class_count": 0,
                "capacity_basis": None,
            })
    return rows


def course_sort_key(item: Dict[str, Any]):
    code = item["course_code"]
    if code == "未选":
        return (2, 0, "")
    if code == "休学":
        return (3, 0, "")
    if code == "免修":
        return (4, 0, "")
    if code.isdigit():
        return (0, int(code), "")
    return (1, 0, code)


def class_sort_key(item: Dict[str, Any]):
    name = item["class_name"]
    match = re.search(r"\((\d+)\)", name) or re.search(r"（(\d+)）", name) or re.search(r"(\d+)", name)
    if match:
        return (str(item.get("grade") or ""), 0, int(match.group(1)), name)
    return (str(item.get("grade") or ""), 1, 0, name)
