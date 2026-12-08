"""XBK 跨学年学期数据复制与升年级滚动服务。"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import XbkCourse, XbkSelection, XbkStudent
from app.schemas.xbk.operations import XbkPeriodCloneRequest, XbkPeriodCloneResponse
from app.services.xbk.locking import lock_ids_chunked
from app.services.xbk.parent_guards import (
    guard_course_change,
    guard_student_change,
    prefetch_course_references,
    prefetch_student_references,
)

_PROMOTE_GRADE_MAP = {
    "初一": "初二",
    "初二": "初三",
    "高一": "高二",
    "高二": "高三",
}
_GRADUATE_GRADES = frozenset(("初三", "高三"))


def _resolve_target_grade(grade: Optional[str], promote_grade: bool) -> tuple[Optional[str], bool]:
    if not promote_grade or grade is None:
        return grade, False
    cleaned = str(grade).strip()
    if cleaned in _GRADUATE_GRADES:
        return None, True
    return _PROMOTE_GRADE_MAP.get(cleaned, cleaned), False


def _resolve_target_class_name(
    class_name: str,
    source_grade: Optional[str],
    target_grade: Optional[str],
    promote_grade: bool,
) -> str:
    if promote_grade and source_grade and target_grade:
        old_prefix = str(source_grade).strip()
        if old_prefix and class_name.startswith(old_prefix):
            return f"{target_grade}{class_name[len(old_prefix):]}"
    return class_name


def _apply_student_fields(
    dst: XbkStudent,
    src: XbkStudent,
    target_grade: Optional[str],
    target_class_name: str,
    now: datetime,
) -> None:
    dst.grade = target_grade  # type: ignore[assignment]
    dst.class_name = target_class_name  # type: ignore[assignment]
    dst.name = src.name
    dst.gender = src.gender
    dst.status = str(getattr(src, "status", "active") or "active")  # type: ignore[assignment]
    dst.is_deleted = False  # type: ignore[assignment]
    dst.updated_at = now  # type: ignore[assignment]


async def _prepare_cloned_students(
    db: AsyncSession,
    payload: XbkPeriodCloneRequest,
) -> tuple[list[tuple[XbkStudent, Optional[XbkStudent], Optional[str], str]], int]:
    source_rows = (
        await db.execute(
            select(XbkStudent)
            .where(
                XbkStudent.is_deleted.is_(False),
                XbkStudent.year == str(payload.source_year),
                XbkStudent.term == payload.source_term,
            )
            .order_by(XbkStudent.class_name.asc(), XbkStudent.student_no.asc())
        )
    ).scalars().all()
    if not source_rows:
        return [], 0

    stmt = select(XbkStudent).where(
        XbkStudent.year == str(payload.target_year),
        XbkStudent.term == payload.target_term,
    )
    if not payload.dry_run:
        stmt = stmt.order_by(XbkStudent.id.asc()).with_for_update()
    by_no = {row.student_no: row for row in (await db.execute(stmt)).scalars().all()}

    plan: list[tuple[XbkStudent, Optional[XbkStudent], Optional[str], str]] = []
    graduated = 0
    for src in source_rows:
        target_grade, is_graduated = _resolve_target_grade(src.grade, payload.promote_grade)
        if is_graduated:
            graduated += 1
            continue
        target_cls = _resolve_target_class_name(
            src.class_name, src.grade, target_grade, payload.promote_grade,
        )
        plan.append((src, by_no.get(src.student_no), target_grade, target_cls))
    return plan, graduated


async def _prepare_cloned_courses(
    db: AsyncSession,
    payload: XbkPeriodCloneRequest,
) -> list[tuple[XbkCourse, Optional[XbkCourse]]]:
    source_rows = (
        await db.execute(
            select(XbkCourse)
            .where(
                XbkCourse.is_deleted.is_(False),
                XbkCourse.year == str(payload.source_year),
                XbkCourse.term == payload.source_term,
            )
            .order_by(XbkCourse.course_code.asc())
        )
    ).scalars().all()
    if not source_rows:
        return []

    stmt = select(XbkCourse).where(
        XbkCourse.year == str(payload.target_year),
        XbkCourse.term == payload.target_term,
    )
    if not payload.dry_run:
        stmt = stmt.order_by(XbkCourse.id.asc()).with_for_update()
    by_code = {row.course_code: row for row in (await db.execute(stmt)).scalars().all()}
    return [(src, by_code.get(src.course_code)) for src in source_rows]


async def _prefetch_overwrite_refs(
    db: AsyncSession,
    student_plan: list[tuple[XbkStudent, Optional[XbkStudent], Optional[str], str]],
    payload: XbkPeriodCloneRequest,
):
    if payload.dry_run or payload.conflict_policy != "overwrite":
        return {}
    targets = [dst for _, dst, _, _ in student_plan if dst is not None and not dst.is_deleted]
    return await prefetch_student_references(db, targets) if targets else {}


def _create_or_revive_student(
    db: AsyncSession,
    src: XbkStudent,
    dst: Optional[XbkStudent],
    tg: Optional[str],
    tc: str,
    payload: XbkPeriodCloneRequest,
    now: datetime,
) -> None:
    if dst is not None:
        _apply_student_fields(dst, src, tg, tc, now)
        return
    db.add(XbkStudent(
        year=str(payload.target_year), term=payload.target_term, grade=tg,
        class_name=tc, student_no=src.student_no, name=src.name, gender=src.gender,
        status=str(getattr(src, "status", "active") or "active"),
        is_deleted=False, created_at=now, updated_at=now,
    ))


async def _apply_student_plan(
    db: AsyncSession,
    student_plan: list[tuple[XbkStudent, Optional[XbkStudent], Optional[str], str]],
    payload: XbkPeriodCloneRequest,
    now: datetime,
) -> tuple[int, int, int]:
    refs = await _prefetch_overwrite_refs(db, student_plan, payload)
    copied = overwritten = skipped = 0
    for src, dst, tg, tc in student_plan:
        if dst is not None and not dst.is_deleted:
            if payload.conflict_policy == "skip":
                skipped += 1
                continue
            overwritten += 1
            if not payload.dry_run:
                await _overwrite_active_student(
                    db, src, dst, tg, tc, refs.get((dst.year, dst.term, dst.student_no), []), now,
                )
            continue
        copied += 1
        if not payload.dry_run:
            _create_or_revive_student(db, src, dst, tg, tc, payload, now)
    return copied, overwritten, skipped


async def _overwrite_active_student(
    db: AsyncSession,
    src: XbkStudent,
    dst: XbkStudent,
    tg: Optional[str],
    tc: str,
    active_refs: list[XbkSelection],
    now: datetime,
) -> None:
    target_status = str(getattr(src, "status", "active") or "active")
    await guard_student_change(
        db,
        dst,
        {
            "year": dst.year, "term": dst.term, "grade": tg, "class_name": tc,
            "student_no": dst.student_no, "name": src.name, "status": target_status,
        },
        references=active_refs,
        lock_courses=False,
    )
    old_name = str(dst.name or "")
    _apply_student_fields(dst, src, tg, tc, now)
    if active_refs and target_status != "active":
        await lock_ids_chunked(db, XbkSelection, [s.id for s in active_refs])
        await db.execute(
            update(XbkSelection)
            .where(XbkSelection.id.in_([s.id for s in active_refs]))
            .values(is_deleted=True, updated_at=now)
        )
    elif active_refs and str(src.name) != old_name:
        await lock_ids_chunked(db, XbkSelection, [s.id for s in active_refs])
        await db.execute(
            update(XbkSelection)
            .where(XbkSelection.id.in_([s.id for s in active_refs]))
            .values(name=src.name, updated_at=now)
        )


async def _apply_course_plan(
    db: AsyncSession,
    course_plan: list[tuple[XbkCourse, Optional[XbkCourse]]],
    payload: XbkPeriodCloneRequest,
    now: datetime,
) -> tuple[int, int, int]:
    active_overwrites = [
        (src, dst)
        for src, dst in course_plan
        if payload.conflict_policy == "overwrite" and dst is not None and not dst.is_deleted
    ]
    refs = (
        await prefetch_course_references(db, [dst for _, dst in active_overwrites])
        if active_overwrites and not payload.dry_run
        else {}
    )
    copied = overwritten = skipped = 0
    for src, dst in course_plan:
        if dst is not None and not dst.is_deleted:
            if payload.conflict_policy == "skip":
                skipped += 1
                continue
            overwritten += 1
            if not payload.dry_run:
                await guard_course_change(
                    db,
                    dst,
                    {
                        "year": dst.year, "term": dst.term, "course_code": src.course_code,
                        "grade": src.grade, "quota": src.quota,
                    },
                    references=refs.get((dst.year, dst.term, dst.course_code), []),
                )
                dst.grade = src.grade
                dst.course_name = src.course_name
                dst.teacher = src.teacher
                dst.quota = src.quota
                dst.location = src.location
                dst.updated_at = now  # type: ignore[assignment]
            continue
        copied += 1
        if payload.dry_run:
            continue
        if dst is not None:
            dst.grade = src.grade
            dst.course_name = src.course_name
            dst.teacher = src.teacher
            dst.quota = src.quota
            dst.location = src.location
            dst.is_deleted = False  # type: ignore[assignment]
            dst.updated_at = now  # type: ignore[assignment]
        else:
            db.add(XbkCourse(
                year=str(payload.target_year), term=payload.target_term,
                grade=src.grade, course_code=src.course_code,
                course_name=src.course_name, teacher=src.teacher,
                quota=src.quota, location=src.location,
                is_deleted=False, created_at=now, updated_at=now,
            ))
    return copied, overwritten, skipped


async def clone_period(
    db: AsyncSession, payload: XbkPeriodCloneRequest,
) -> XbkPeriodCloneResponse:
    """将源学期的学生名单与/或课程目录复制到目标学期（含可选升年级与预演）。"""
    if (str(payload.source_year), payload.source_term) == (str(payload.target_year), payload.target_term):
        raise HTTPException(status_code=422, detail="源学年学期与目标学年学期不能相同")
    if not payload.include_students and not payload.include_courses:
        raise HTTPException(status_code=422, detail="至少勾选复制学生名单或课程目录之一")
    now = datetime.now(timezone.utc)
    s_copied = s_over = s_skip = graduated = 0
    c_copied = c_over = c_skip = 0
    warnings: list[str] = []

    # 严格按 students -> courses -> selections 全局锁序预锁目标行，消除并发死锁。
    student_plan: list[tuple[XbkStudent, Optional[XbkStudent], Optional[str], str]] = []
    course_plan: list[tuple[XbkCourse, Optional[XbkCourse]]] = []
    if payload.include_students:
        student_plan, graduated = await _prepare_cloned_students(db, payload)
    if payload.include_courses:
        course_plan = await _prepare_cloned_courses(db, payload)

    if payload.include_students and student_plan:
        s_copied, s_over, s_skip = await _apply_student_plan(db, student_plan, payload, now)
    if payload.include_students and graduated > 0:
        warnings.append(f"已跳过 {graduated} 名毕业年级（高三/初三）学生")
    if payload.include_courses and course_plan:
        c_copied, c_over, c_skip = await _apply_course_plan(db, course_plan, payload, now)
    if not payload.dry_run:
        await db.flush()
    return XbkPeriodCloneResponse(
        dry_run=payload.dry_run,
        students_copied=s_copied,
        students_overwritten=s_over,
        students_skipped=s_skip,
        graduated_skipped=graduated,
        courses_copied=c_copied,
        courses_overwritten=c_over,
        courses_skipped=c_skip,
        warnings=warnings,
    )
