"""XBK 父实体（学生/课程）变更守卫与批量关联预取。"""

from __future__ import annotations

from typing import Any, Iterable, Mapping, Optional, Sequence

from fastapi import HTTPException
from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import XbkCourse, XbkSelection, XbkStudent
from app.services.xbk.grade_scope import validate_course_grade_change, validate_student_grade_scope
from app.services.xbk.locking import lock_ids_chunked, lock_key_rows
from app.services.xbk.selection_capacity import validate_course_quota_reduction

UNSELECTED_CODES = ("", "未选")


def _same_nullable(column, value):
    return column.is_(None) if value is None else column == value


async def _load_active_student_references(db: AsyncSession, row: XbkStudent) -> list[XbkSelection]:
    return (
        await db.execute(
            select(XbkSelection).where(
                XbkSelection.is_deleted.is_(False),
                XbkSelection.year == row.year,
                XbkSelection.term == row.term,
                XbkSelection.student_no == row.student_no,
            )
        )
    ).scalars().all()


async def _load_active_course_references(db: AsyncSession, row: XbkCourse) -> list[XbkSelection]:
    return (
        await db.execute(
            select(XbkSelection).where(
                XbkSelection.is_deleted.is_(False),
                XbkSelection.year == row.year,
                XbkSelection.term == row.term,
                XbkSelection.course_code == row.course_code,
            )
        )
    ).scalars().all()


def _student_natural_key_changed(row: XbkStudent, values: Mapping[str, Any]) -> bool:
    return any(str(getattr(row, field)) != str(values[field]) for field in ("year", "term", "student_no"))


def _active_course_references(references: Iterable[XbkSelection]) -> list[XbkSelection]:
    return [
        selection
        for selection in references
        if not selection.is_deleted and selection.course_code not in UNSELECTED_CODES
    ]


async def _lock_student_reference_courses(
    db: AsyncSession,
    active: Sequence[XbkSelection],
) -> dict[tuple[str, str, str], XbkCourse]:
    keys = sorted({(selection.year, selection.term, selection.course_code) for selection in active})
    courses = await lock_key_rows(db, XbkCourse, ("year", "term", "course_code"), keys)
    await lock_ids_chunked(db, XbkSelection, (selection.id for selection in active))
    return {
        (course.year, course.term, course.course_code): course
        for course in courses
        if not course.is_deleted
    }


async def _destination_course_used(
    db: AsyncSession,
    row: XbkStudent,
    values: Mapping[str, Any],
    course_code: str,
) -> int:
    statement = (
        select(func.count(XbkSelection.id))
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
            XbkSelection.year == values["year"],
            XbkSelection.term == values["term"],
            XbkSelection.course_code == course_code,
            XbkStudent.is_deleted.is_(False),
            XbkStudent.status == "active",
            XbkStudent.id != row.id,
            _same_nullable(XbkStudent.grade, values.get("grade")),
            XbkStudent.class_name == values["class_name"],
        )
    )
    used = (await db.execute(statement)).scalar_one()
    return int(used or 0)


async def _validate_student_destination_capacity(
    db: AsyncSession,
    row: XbkStudent,
    values: Mapping[str, Any],
    active: Sequence[XbkSelection],
    courses: Mapping[tuple[str, str, str], XbkCourse],
) -> None:
    for selection in active:
        course = courses.get((selection.year, selection.term, selection.course_code))
        if not course:
            raise HTTPException(status_code=409, detail="学生存在失效课程关联，不能直接变更班级或年级")
        validate_student_grade_scope([selection], values.get("grade"), courses)
        used = await _destination_course_used(db, row, values, selection.course_code)
        if used + 1 > int(course.quota or 0):
            raise HTTPException(
                status_code=409,
                detail=f"目标班级的课程 {selection.course_code} 已满，不能移动学生",
            )


async def _prefetch_references_by_field(
    db: AsyncSession,
    rows: Sequence[Any],
    field: str,
) -> dict[tuple[str, str, str], list[XbkSelection]]:
    """按 (year, term) 分组批量预取活跃选课关联，避免循环 N+1。"""
    buckets: dict[tuple[str, str], set[str]] = {}
    for row in rows:
        buckets.setdefault((row.year, row.term), set()).add(getattr(row, field))
    grouped: dict[tuple[str, str, str], list[XbkSelection]] = {}
    column = getattr(XbkSelection, field)
    for (year, term), keys in buckets.items():
        ordered = sorted(keys)
        for offset in range(0, len(ordered), 500):
            chunk = ordered[offset : offset + 500]
            result = await db.execute(
                select(XbkSelection).where(
                    XbkSelection.is_deleted.is_(False),
                    XbkSelection.year == year,
                    XbkSelection.term == term,
                    column.in_(chunk),
                )
            )
            for selection in result.scalars().all():
                grouped.setdefault((selection.year, selection.term, getattr(selection, field)), []).append(
                    selection
                )
    return grouped


async def prefetch_student_references(
    db: AsyncSession,
    rows: Sequence[XbkStudent],
) -> dict[tuple[str, str, str], list[XbkSelection]]:
    return await _prefetch_references_by_field(db, rows, "student_no")


async def prefetch_course_references(
    db: AsyncSession,
    rows: Sequence[XbkCourse],
) -> dict[tuple[str, str, str], list[XbkSelection]]:
    return await _prefetch_references_by_field(db, rows, "course_code")


async def _load_unlocked_courses(
    db: AsyncSession,
    row: XbkStudent,
    active: Sequence[XbkSelection],
) -> dict[tuple[str, str, str], XbkCourse]:
    codes = sorted({s.course_code for s in active})
    if not codes:
        return {}
    rows = (
        await db.execute(
            select(XbkCourse).where(
                XbkCourse.is_deleted.is_(False),
                XbkCourse.year == row.year,
                XbkCourse.term == row.term,
                XbkCourse.course_code.in_(codes),
            )
        )
    ).scalars().all()
    return {(c.year, c.term, c.course_code): c for c in rows}


async def guard_student_change(
    db: AsyncSession,
    row: XbkStudent,
    values: Mapping[str, Any],
    *,
    references: Optional[Sequence[XbkSelection]] = None,
    lock_courses: bool = True,
) -> None:
    """拒绝破坏活跃选课关联的自然键改号与超容量转班。"""
    if references is None:
        references = await _load_active_student_references(db, row)
    active_all = [item for item in references if not item.is_deleted]
    if _student_natural_key_changed(row, values) and active_all:
        raise HTTPException(
            status_code=409,
            detail="该学生已有有效选课关联，不能修改学年、学期或学号",
        )
    target_status = str(values.get("status") or getattr(row, "status", "active") or "active")
    if target_status != "active":
        return
    if (values.get("grade"), values["class_name"]) == (row.grade, row.class_name):
        return
    active = _active_course_references(active_all)
    if not active:
        return
    courses = (
        await _lock_student_reference_courses(db, active)
        if lock_courses
        else await _load_unlocked_courses(db, row, active)
    )
    await _validate_student_destination_capacity(db, row, values, active, courses)


async def guard_course_change(
    db: AsyncSession,
    row: XbkCourse,
    values: Mapping[str, Any],
    *,
    references: Optional[Sequence[XbkSelection]] = None,
    lock_selections: bool = True,
) -> None:
    """保护已有活跃选课，防止课程改代码、收窄年级或降限额后超员。"""
    natural_changed = any(
        str(getattr(row, field)) != str(values[field]) for field in ("year", "term", "course_code")
    )
    if references is None:
        references = await _load_active_course_references(db, row)
    active = [selection for selection in references if not selection.is_deleted]
    if natural_changed and active:
        raise HTTPException(status_code=409, detail="该课程已有有效选课关联，不能修改学年、学期或课程代码")
    if lock_selections and active:
        await lock_ids_chunked(db, XbkSelection, (selection.id for selection in active))
    buckets = (
        await db.execute(
            select(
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
                XbkSelection.year == row.year,
                XbkSelection.term == row.term,
                XbkSelection.course_code == row.course_code,
                XbkStudent.is_deleted.is_(False),
                XbkStudent.status == "active",
            )
            .group_by(XbkStudent.grade, XbkStudent.class_name)
        )
    ).all()
    validate_course_grade_change(row.grade, values.get("grade", row.grade), buckets)
    validate_course_quota_reduction(buckets, int(values.get("quota") or 0))
