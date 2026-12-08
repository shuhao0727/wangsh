"""XBK 班级 × 课程容量热力矩阵查询服务。"""

from __future__ import annotations

from typing import Any, Dict, Optional

from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.endpoints.xbk._common import UNSELECTED_COURSE_CODES
from app.models import XbkCourse, XbkSelection, XbkStudent
from app.schemas.xbk.academic_year import AcademicYear
from app.services.xbk.exports.common import class_sort_key
from app.services.xbk.grade_scope import course_grade_match, course_grades_match, normalize_grade


def _cell_status(*, eligible: bool, used: int, quota: int, remaining: int) -> str:
    if not eligible or quota == 0:
        return "overbooked" if used > 0 else ("full" if eligible and quota == 0 else "ineligible")
    if used > quota:
        return "overbooked"
    if used == quota:
        return "full"
    if remaining <= max(1, quota // 5):
        return "tight"
    if used == 0:
        return "empty"
    return "available"


def _build_scope_conditions(
    year: Optional[AcademicYear],
    term: Optional[str],
    grade: Optional[str],
    class_name: Optional[str],
) -> tuple[list, list]:
    stu_conds: list = [XbkStudent.is_deleted.is_(False), XbkStudent.status == "active"]
    course_conds: list = [
        XbkCourse.is_deleted.is_(False),
        XbkCourse.course_code.notin_(UNSELECTED_COURSE_CODES),
    ]
    if year is not None:
        stu_conds.append(XbkStudent.year == year)
        course_conds.append(XbkCourse.year == year)
    if term:
        stu_conds.append(XbkStudent.term == term)
        course_conds.append(XbkCourse.term == term)
    if grade:
        stu_conds.append(XbkStudent.grade == grade)
        course_conds.append(course_grade_match(grade))
    if class_name:
        stu_conds.append(XbkStudent.class_name == class_name)
        scoped_grades = (
            select(XbkStudent.grade)
            .where(*stu_conds, XbkStudent.grade.is_not(None))
            .distinct()
        )
        course_conds.append(course_grades_match(scoped_grades))
    return stu_conds, course_conds


async def _load_matrix_classes(db: AsyncSession, stu_conds: list) -> list[dict[str, Any]]:
    rows = (
        await db.execute(
            select(XbkStudent.grade, XbkStudent.class_name, func.count(XbkStudent.id))
            .where(*stu_conds)
            .group_by(XbkStudent.grade, XbkStudent.class_name)
        )
    ).all()
    grade_order = {"初一": 1, "初二": 2, "初三": 3, "高一": 4, "高二": 5, "高三": 6}
    return sorted(
        [
            {"grade": str(g) if g else None, "class_name": str(cls), "active_count": int(cnt or 0)}
            for g, cls, cnt in rows
        ],
        key=lambda item: (
            grade_order.get(item["grade"] or "", 99),
            item["grade"] or "",
            class_sort_key(item["class_name"]),
        ),
    )


def _course_code_sort_key(code: str) -> tuple[int, int, str]:
    return (0, int(code), "") if code.isdigit() else (1, 0, code)


async def _load_matrix_courses(
    db: AsyncSession, course_conds: list,
) -> tuple[list[dict[str, Any]], dict[tuple[str, str, str], int]]:
    rows = (await db.execute(select(XbkCourse).where(*course_conds))).scalars().all()
    by_code: dict[str, dict[str, Any]] = {}
    quotas_by_period: dict[tuple[str, str, str], int] = {}
    for c in rows:
        code = str(c.course_code)
        c_grade = normalize_grade(c.grade)
        q = int(c.quota or 0)
        quotas_by_period[(str(c.year), str(c.term), code)] = q
        if code not in by_code:
            by_code[code] = {
                "course_code": code,
                "course_name": str(c.course_name),
                "grade": c_grade,
                "quota": q,
            }
        else:
            by_code[code]["quota"] += q
    items = list(by_code.values())
    items.sort(key=lambda item: _course_code_sort_key(item["course_code"]))
    return items, quotas_by_period


async def _load_matrix_used_counts(
    db: AsyncSession, stu_conds: list, course_codes: list[str],
) -> dict[tuple[str, Optional[str], str], int]:
    rows = (
        await db.execute(
            select(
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
                XbkSelection.is_deleted.is_(False),
                XbkSelection.course_code.in_(course_codes),
                *stu_conds,
            )
            .group_by(XbkSelection.course_code, XbkStudent.grade, XbkStudent.class_name)
        )
    ).all()
    return {(str(code), normalize_grade(g), str(cls)): int(cnt or 0) for code, g, cls, cnt in rows}


def _build_matrix_cells(
    classes: list[dict[str, Any]],
    courses: list[dict[str, Any]],
    used_map: dict[tuple[str, Optional[str], str], int],
) -> list[dict[str, Any]]:
    cells: list[dict[str, Any]] = []
    for cls in classes:
        cls_grade = normalize_grade(cls["grade"])
        for course in courses:
            c_grade = normalize_grade(course["grade"])
            eligible = c_grade is None or c_grade == cls_grade
            used = used_map.get((course["course_code"], cls_grade, cls["class_name"]), 0)
            quota = course["quota"]
            remaining = quota - used if eligible else 0
            cells.append({
                "grade": cls["grade"],
                "class_name": cls["class_name"],
                "course_code": course["course_code"],
                "used": used,
                "quota": quota if eligible else 0,
                "remaining": remaining,
                "status": _cell_status(eligible=eligible, used=used, quota=quota, remaining=remaining),
            })
    return cells


async def get_capacity_matrix(
    db: AsyncSession,
    *,
    year: Optional[AcademicYear] = None,
    term: Optional[str] = None,
    grade: Optional[str] = None,
    class_name: Optional[str] = None,
) -> Dict[str, Any]:
    """返回指定范围的班级 × 课程已用名额与余量矩阵。"""
    stu_conds, course_conds = _build_scope_conditions(year, term, grade, class_name)
    classes = await _load_matrix_classes(db, stu_conds)
    courses, _ = await _load_matrix_courses(db, course_conds)
    if not classes or not courses:
        return {"classes": classes, "courses": courses, "cells": []}
    used_map = await _load_matrix_used_counts(db, stu_conds, [c["course_code"] for c in courses])
    return {"classes": classes, "courses": courses, "cells": _build_matrix_cells(classes, courses, used_map)}
