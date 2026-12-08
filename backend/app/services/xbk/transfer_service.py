"""XBK 批量转班（XBK-01）事务服务：支持真实目标班额校验、冲突预览与强制退选。"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Iterable, Optional

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.endpoints.xbk._common import UNSELECTED_COURSE_CODES
from app.models import XbkCourse, XbkSelection, XbkStudent
from app.schemas.xbk.operations import (
    XbkBatchTransferRequest,
    XbkBatchTransferResponse,
    XbkTransferConflictItem,
)
from app.services.xbk.grade_scope import normalize_grade
from app.services.xbk.locking import lock_ids_chunked, lock_key_rows
from app.services.xbk.selection_capacity import capacity_used_batch


def _unique_nos(nos: Iterable[str]) -> list[str]:
    return list(dict.fromkeys(str(n).strip() for n in nos if str(n).strip()))


def _current_code(selection: Optional[XbkSelection]) -> Optional[str]:
    if selection is None or selection.course_code in UNSELECTED_COURSE_CODES:
        return None
    return str(selection.course_code)


async def _load_students_map(
    db: AsyncSession, year: str, term: str, nos: list[str],
) -> dict[str, XbkStudent]:
    ordered = sorted(set(nos))
    rows: list[XbkStudent] = []
    for offset in range(0, len(ordered), 500):
        rows.extend(
            (
                await db.execute(
                    select(XbkStudent).where(
                        XbkStudent.year == year,
                        XbkStudent.term == term,
                        XbkStudent.student_no.in_(ordered[offset : offset + 500]),
                    )
                )
            )
            .scalars()
            .all()
        )
    found = {row.student_no: row for row in rows if not row.is_deleted}
    missing = [no for no in nos if no not in found]
    if missing:
        raise HTTPException(
            status_code=404,
            detail=f"学生不存在（请先维护名单）：{', '.join(missing[:5])}",
        )
    return found


def _partition_transfer_students(
    nos: list[str],
    students_map: dict[str, XbkStudent],
    target_grade_override: Optional[str],
    dst_class: str,
) -> tuple[list[tuple[XbkStudent, Optional[str]]], int]:
    moving: list[tuple[XbkStudent, Optional[str]]] = []
    unchanged = 0
    for no in nos:
        st = students_map[no]
        dst_grade = target_grade_override if target_grade_override is not None else st.grade
        if (st.grade, st.class_name) == (dst_grade, dst_class):
            unchanged += 1
        else:
            moving.append((st, dst_grade))
    return moving, unchanged


async def _lock_moving_and_destination_students(
    db: AsyncSession,
    year: str,
    term: str,
    nos: list[str],
    dst_class: str,
    moving: list[tuple[XbkStudent, Optional[str]]],
) -> dict[str, XbkStudent]:
    """统一收集迁出学生与目标班名册 ID，按全局 ID 升序一次加锁，消除交叉转班死锁。"""
    student_ids = {st.id for st, _ in moving}
    grades = sorted({g for _, g in moving}, key=lambda v: "" if v is None else str(v))
    for dst_grade in grades:
        grade_cond = XbkStudent.grade.is_(None) if dst_grade is None else XbkStudent.grade == dst_grade
        dst_ids = (
            await db.execute(
                select(XbkStudent.id).where(
                    XbkStudent.year == year,
                    XbkStudent.term == term,
                    XbkStudent.class_name == dst_class,
                    grade_cond,
                )
            )
        ).scalars().all()
        student_ids.update(dst_ids)
    locked_rows = await lock_ids_chunked(db, XbkStudent, student_ids)
    nos_set = set(nos)
    found = {
        row.student_no: row
        for row in locked_rows
        if not row.is_deleted and row.student_no in nos_set
    }
    missing = [no for no in nos if no not in found]
    if missing:
        raise HTTPException(
            status_code=404,
            detail=f"学生不存在（请先维护名单）：{', '.join(missing[:5])}",
        )
    return found


async def _load_courses_and_selections(
    db: AsyncSession,
    year: str,
    term: str,
    student_nos: list[str],
    *,
    lock: bool,
) -> tuple[dict[str, XbkCourse], dict[str, XbkSelection]]:
    ordered = sorted(set(student_nos))
    involved_codes: set[str] = set()
    for offset in range(0, len(ordered), 500):
        code_rows = (
            await db.execute(
                select(XbkSelection.course_code).where(
                    XbkSelection.is_deleted.is_(False),
                    XbkSelection.year == year,
                    XbkSelection.term == term,
                    XbkSelection.student_no.in_(ordered[offset : offset + 500]),
                    XbkSelection.course_code.notin_(UNSELECTED_COURSE_CODES),
                )
            )
        ).scalars().all()
        involved_codes.update(str(c) for c in code_rows if c)

    courses: dict[str, XbkCourse] = {}
    if involved_codes:
        course_rows = (
            await lock_key_rows(
                db, XbkCourse, ("year", "term", "course_code"),
                [(year, term, c) for c in sorted(involved_codes)],
            )
            if lock
            else (
                await db.execute(
                    select(XbkCourse).where(
                        XbkCourse.year == year,
                        XbkCourse.term == term,
                        XbkCourse.course_code.in_(sorted(involved_codes)),
                    )
                )
            ).scalars().all()
        )
        courses = {row.course_code: row for row in course_rows if not row.is_deleted}

    sel_rows: list[XbkSelection] = []
    for offset in range(0, len(ordered), 500):
        s_stmt = select(XbkSelection).where(
            XbkSelection.is_deleted.is_(False),
            XbkSelection.year == year,
            XbkSelection.term == term,
            XbkSelection.student_no.in_(ordered[offset : offset + 500]),
        )
        if lock:
            s_stmt = s_stmt.order_by(XbkSelection.id.asc()).with_for_update()
        sel_rows.extend((await db.execute(s_stmt)).scalars().all())

    selections: dict[str, XbkSelection] = {}
    for row in sel_rows:
        if row.student_no in selections:
            raise HTTPException(status_code=409, detail=f"学生 {row.student_no} 存在多条有效选课记录，请先处理冲突")
        selections[row.student_no] = row
    return courses, selections


def _evaluate_transfer_conflicts(
    year: str,
    term: str,
    dst_class: str,
    moving: list[tuple[XbkStudent, Optional[str]]],
    courses: dict[str, XbkCourse],
    selections: dict[str, XbkSelection],
    used_map: dict[tuple[str, str, str, Optional[str], str], int],
) -> tuple[list[XbkTransferConflictItem], list[XbkSelection]]:
    conflicts: list[XbkTransferConflictItem] = []
    conflicting_selections: list[XbkSelection] = []
    for st, dst_grade in moving:
        if str(getattr(st, "status", "active") or "active") != "active":
            continue
        sel = selections.get(st.student_no)
        code = _current_code(sel)
        if code is None:
            continue
        reason = _check_student_transfer_eligibility(courses.get(code), code, dst_grade, dst_class, year, term, used_map)
        if reason is not None:
            conflicts.append(XbkTransferConflictItem(
                student_no=st.student_no, name=st.name, current_course=code, reason=reason,
            ))
            if sel is not None:
                conflicting_selections.append(sel)
    return conflicts, conflicting_selections


def _check_student_transfer_eligibility(
    course: Optional[XbkCourse],
    code: str,
    dst_grade: Optional[str],
    dst_class: str,
    year: str,
    term: str,
    used_map: dict[tuple[str, str, str, Optional[str], str], int],
) -> Optional[str]:
    if course is None:
        return "已选课程不存在"
    course_grade = normalize_grade(course.grade)
    if course_grade is not None and course_grade != normalize_grade(dst_grade):
        return f"课程 {code} 仅面向 {course.grade} 开设，与目标年级 {dst_grade or '未分年级'} 不兼容"
    bkey = (year, term, code, dst_grade, dst_class)
    current_used = used_map.get(bkey, 0)
    if current_used + 1 > int(course.quota or 0):
        return f"目标班级 {dst_grade or ''}{dst_class} 的课程 {code} 已满（限额 {course.quota}）"
    used_map[bkey] = current_used + 1
    return None


async def _apply_transfer_updates(
    db: AsyncSession,
    moving: list[tuple[XbkStudent, Optional[str]]],
    conflicting_selections: list[XbkSelection],
    dst_class: str,
) -> None:
    now = datetime.now(timezone.utc)
    for st, dst_grade in moving:
        st.class_name = dst_class  # type: ignore[assignment]
        st.grade = dst_grade  # type: ignore[assignment]
        st.updated_at = now  # type: ignore[assignment]
    for sel in conflicting_selections:
        sel.is_deleted = True  # type: ignore[assignment]
        sel.updated_at = now  # type: ignore[assignment]
    await db.flush()


async def execute_batch_transfer(
    db: AsyncSession, payload: XbkBatchTransferRequest,
) -> XbkBatchTransferResponse:
    """批量转班：按真实目标班额与课程年级进行原子容量预校验或冲突退选。"""
    year, term = str(payload.year), payload.term
    nos = _unique_nos(payload.student_nos)
    lock_mode = not payload.dry_run
    students_map = await _load_students_map(db, year, term, nos)
    moving, unchanged = _partition_transfer_students(
        nos, students_map, normalize_grade(payload.target_grade), payload.target_class_name,
    )
    if not moving:
        return XbkBatchTransferResponse(dry_run=payload.dry_run, moved=0, unselected=0, unchanged=unchanged)
    if lock_mode:
        students_map = await _lock_moving_and_destination_students(
            db, year, term, nos, payload.target_class_name, moving,
        )
        moving, unchanged = _partition_transfer_students(
            nos, students_map, normalize_grade(payload.target_grade), payload.target_class_name,
        )
        if not moving:
            return XbkBatchTransferResponse(dry_run=payload.dry_run, moved=0, unselected=0, unchanged=unchanged)

    courses, selections = await _load_courses_and_selections(
        db, year, term, [st.student_no for st, _ in moving], lock=lock_mode,
    )
    bucket_keys = sorted(
        {
            (year, term, code, dst_grade, payload.target_class_name)
            for st, dst_grade in moving
            if (code := _current_code(selections.get(st.student_no))) is not None
        },
        key=lambda x: str(x),
    )
    used_map = dict(await capacity_used_batch(db, bucket_keys)) if bucket_keys else {}
    conflicts, conflicting_selections = _evaluate_transfer_conflicts(
        year, term, payload.target_class_name, moving, courses, selections, used_map,
    )
    if conflicts and payload.on_capacity_conflict == "reject":
        if not payload.dry_run:
            raise HTTPException(
                status_code=409,
                detail=f"转班存在容量或年级冲突（{len(conflicts)} 人）：{conflicts[0].student_no} {conflicts[0].reason}",
            )
        return XbkBatchTransferResponse(
            dry_run=True, moved=0, unselected=0, unchanged=unchanged, conflicts=conflicts,
        )
    if not payload.dry_run:
        await _apply_transfer_updates(db, moving, conflicting_selections, payload.target_class_name)
    return XbkBatchTransferResponse(
        dry_run=payload.dry_run, moved=len(moving), unselected=len(conflicting_selections),
        unchanged=unchanged, conflicts=conflicts,
    )
