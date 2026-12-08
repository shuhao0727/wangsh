"""XBK 教务快速选课与批量调度服务。"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, Iterable, List, Optional, Sequence

from fastapi import HTTPException
from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.endpoints.xbk._common import UNSELECTED_COURSE_CODES
from app.models import XbkCourse, XbkSelection, XbkStudent
from app.schemas.xbk.data import XbkSelectionOut
from app.schemas.xbk.operations import (
    XbkBatchSelectionItem,
    XbkBatchSelectionRequest,
    XbkBatchSelectionResponse,
    XbkByStudentSelectionUpsert,
)
from app.services.xbk.grade_scope import normalize_grade
from app.services.xbk.locking import lock_key_rows
from app.services.xbk.operations_auto_assign import (
    pick_auto_assign_course as _pick_auto_assign_course,  # noqa: F401
    plan_auto_assign_items as _plan_auto_assign_items,
)
from app.services.xbk.selection_capacity import capacity_used_batch
from app.services.xbk.selection_rules import (
    SelectionMutation,
    apply_selection_mutations,
)


def _unique_nos(nos: Iterable[str]) -> list[str]:
    return list(dict.fromkeys(str(n).strip() for n in nos if str(n).strip()))


async def _load_active_students_map(
    db: AsyncSession,
    year: str,
    term: str,
    student_nos: Sequence[str],
    *,
    lock: bool = False,
) -> dict[str, XbkStudent]:
    keys = [(year, term, no) for no in sorted(set(student_nos))]
    if not keys:
        return {}
    if lock:
        rows = await lock_key_rows(db, XbkStudent, ("year", "term", "student_no"), keys)
    else:
        ordered_nos = [no for _, _, no in keys]
        rows = []
        for offset in range(0, len(ordered_nos), 500):
            rows.extend(
                (
                    await db.execute(
                        select(XbkStudent).where(
                            XbkStudent.year == year,
                            XbkStudent.term == term,
                            XbkStudent.student_no.in_(ordered_nos[offset : offset + 500]),
                        )
                    )
                )
                .scalars()
                .all()
            )
    found = {row.student_no: row for row in rows if not row.is_deleted}
    missing = [no for no in student_nos if no not in found]
    if missing:
        raise HTTPException(
            status_code=404,
            detail=f"学生不存在（请先维护名单）：{', '.join(missing[:5])}",
        )
    return found


async def _load_active_selections_map(
    db: AsyncSession,
    year: str,
    term: str,
    student_nos: Sequence[str],
    *,
    lock: bool = False,
) -> dict[str, XbkSelection]:
    if not student_nos:
        return {}
    ordered = sorted(set(student_nos))
    rows: list[XbkSelection] = []
    for offset in range(0, len(ordered), 500):
        stmt = select(XbkSelection).where(
            XbkSelection.is_deleted.is_(False),
            XbkSelection.year == year,
            XbkSelection.term == term,
            XbkSelection.student_no.in_(ordered[offset : offset + 500]),
        )
        if lock:
            stmt = stmt.order_by(XbkSelection.id.asc()).with_for_update()
        rows.extend((await db.execute(stmt)).scalars().all())
    by_no: dict[str, XbkSelection] = {}
    for row in rows:
        if row.student_no in by_no:
            raise HTTPException(status_code=409, detail=f"学生 {row.student_no} 存在多条有效选课记录，请先处理冲突")
        by_no[row.student_no] = row
    return by_no


async def _load_active_courses_map(db: AsyncSession, year: str, term: str) -> dict[str, XbkCourse]:
    rows = (
        await db.execute(
            select(XbkCourse).where(
                XbkCourse.is_deleted.is_(False),
                XbkCourse.year == year,
                XbkCourse.term == term,
                XbkCourse.course_code.notin_(UNSELECTED_COURSE_CODES),
            )
        )
    ).scalars().all()
    return {row.course_code: row for row in rows}


def _current_code(selection: Optional[XbkSelection]) -> Optional[str]:
    if selection is None or selection.course_code in UNSELECTED_COURSE_CODES:
        return None
    return str(selection.course_code)


def _count_dry_run_ops(
    nos: Sequence[str],
    selections: dict[str, XbkSelection],
) -> tuple[int, int]:
    updated = sum(1 for no in nos if no in selections)
    return len(nos) - updated, updated


async def upsert_selection_by_student(
    db: AsyncSession, payload: XbkByStudentSelectionUpsert,
) -> Dict[str, Any]:
    """按学生自然键幂等指定或清空选课，消除前端手动创建/更新二选一差异。"""
    year, term, student_no = str(payload.year), payload.term, payload.student_no
    if payload.course_code in UNSELECTED_COURSE_CODES:
        students = await _load_active_students_map(db, year, term, [student_no], lock=True)
        student = students[student_no]
        status_val = str(getattr(student, "status", "active") or "active")
        if status_val != "active":
            label = "休学" if status_val == "suspended" else "免修"
            raise HTTPException(
                status_code=409,
                detail=f"学生 {student_no} 当前状态为{label}，请先恢复正常状态后再修改选课",
            )
        selections = await _load_active_selections_map(db, year, term, [student_no], lock=True)
        existing = selections.get(student_no)
        if existing is not None:
            existing.is_deleted = True  # type: ignore[assignment]
            existing.updated_at = datetime.now(timezone.utc)  # type: ignore[assignment]
            await db.flush()
        return {
            "id": 0,
            "year": year,
            "term": term,
            "grade": student.grade,
            "student_grade": student.grade,
            "student_status": str(getattr(student, "status", "active") or "active"),
            "student_no": student.student_no,
            "name": student.name,
            "course_code": "未选",
        }
    result = await apply_selection_mutations(
        db,
        [SelectionMutation({"year": year, "term": term, "student_no": student_no, "course_code": payload.course_code}, replace_existing=True)],
    )
    row = result.rows[0]
    await db.flush()
    out = XbkSelectionOut.model_validate(row)
    out.student_grade = result.student_grades.get((row.year, row.term, row.student_no))
    out.student_status = "active"
    return out.model_dump()


def _validate_target_course_for_student(
    student: XbkStudent, target_code: str, courses: dict[str, XbkCourse],
) -> None:
    if getattr(student, "status", "active") != "active":
        raise HTTPException(status_code=409, detail=f"学生 {student.student_no} 非在读状态，不能选课")
    course = courses.get(target_code)
    if not course:
        raise HTTPException(status_code=404, detail=f"课程 {target_code} 不存在")
    course_grade = normalize_grade(course.grade)
    if course_grade and course_grade != normalize_grade(student.grade):
        raise HTTPException(
            status_code=409,
            detail=f"课程 {target_code} 不面向 {student.grade or '未分年级'} 开设",
        )


async def _validate_dry_run_mutations(
    db: AsyncSession,
    year: str,
    term: str,
    students: dict[str, XbkStudent],
    selections: dict[str, XbkSelection],
    assignments: list[tuple[str, str]],
) -> None:
    courses = await _load_active_courses_map(db, year, term)
    needed_buckets: set[tuple[str, str, str, Optional[str], str]] = set()
    delta: dict[tuple[str, str, str, Optional[str], str], int] = {}
    for student_no, target_code in assignments:
        student = students[student_no]
        old_code = _current_code(selections.get(student_no))
        if target_code not in UNSELECTED_COURSE_CODES:
            _validate_target_course_for_student(student, target_code, courses)
            if old_code != target_code:
                key = (year, term, target_code, student.grade, student.class_name)
                needed_buckets.add(key)
                delta[key] = delta.get(key, 0) + 1
        if old_code and old_code != target_code:
            old_key = (year, term, old_code, student.grade, student.class_name)
            delta[old_key] = delta.get(old_key, 0) - 1
    used = await capacity_used_batch(db, sorted(needed_buckets, key=lambda x: str(x))) if needed_buckets else {}
    for key in sorted(needed_buckets, key=lambda x: str(x)):
        course = courses[key[2]]
        if used.get(key, 0) + delta.get(key, 0) > int(course.quota or 0):
            raise HTTPException(
                status_code=409,
                detail=f"课程 {key[2]} 在 {key[3] or ''} {key[4]} 名额不足（限额 {course.quota}）",
            )


async def _batch_assign(db: AsyncSession, payload: XbkBatchSelectionRequest) -> XbkBatchSelectionResponse:
    year, term = str(payload.year), payload.term
    nos = _unique_nos(payload.student_nos)
    if not nos or not payload.target_course_code:
        raise HTTPException(status_code=422, detail="批量指定课程需要选择学生和目标课程")
    target = "未选" if payload.target_course_code in UNSELECTED_COURSE_CODES else payload.target_course_code
    students = await _load_active_students_map(db, year, term, nos)
    selections = await _load_active_selections_map(db, year, term, nos)
    actionable = [no for no in nos if (_current_code(selections.get(no)) or "未选") != target]
    skipped = len(nos) - len(actionable)
    assignments = [(no, target) for no in actionable]
    await _validate_dry_run_mutations(db, year, term, students, selections, assignments)
    items = [
        XbkBatchSelectionItem(
            student_no=no, name=students[no].name, grade=students[no].grade,
            class_name=students[no].class_name, from_course=_current_code(selections.get(no)) or "未选",
            to_course=target,
        )
        for no in actionable
    ]
    if payload.dry_run or not actionable:
        ins, upd = _count_dry_run_ops(actionable, selections)
        return XbkBatchSelectionResponse(
            action="assign", dry_run=payload.dry_run, total_candidates=len(nos),
            affected=len(items), inserted=ins, updated=upd, skipped=skipped, items=items,
        )
    applied = await apply_selection_mutations(
        db,
        [SelectionMutation({"year": year, "term": term, "student_no": no, "course_code": target}, replace_existing=True) for no in actionable],
    )
    return XbkBatchSelectionResponse(
        action="assign", dry_run=False, total_candidates=len(nos),
        affected=len(items), inserted=applied.inserted, updated=applied.updated, skipped=skipped, items=items,
    )


async def _batch_swap(db: AsyncSession, payload: XbkBatchSelectionRequest) -> XbkBatchSelectionResponse:
    year, term = str(payload.year), payload.term
    nos = _unique_nos(payload.student_nos)
    if len(nos) != 2:
        raise HTTPException(status_code=422, detail="课程对调需要准确选择 2 名不同学生")
    students = await _load_active_students_map(db, year, term, nos)
    for no in nos:
        if getattr(students[no], "status", "active") != "active":
            raise HTTPException(status_code=409, detail=f"学生 {no} 非在读状态，不能参与对调")
    selections = await _load_active_selections_map(db, year, term, nos)
    c1, c2 = _current_code(selections.get(nos[0])), _current_code(selections.get(nos[1]))
    if not c1 or not c2:
        raise HTTPException(status_code=409, detail="仅支持两名均已选课的在读学生进行课程对调")
    if c1 == c2:
        raise HTTPException(status_code=409, detail="两名学生当前已选择同一门课程，无需对调")
    assignments = [(nos[0], c2), (nos[1], c1)]
    await _validate_dry_run_mutations(db, year, term, students, selections, assignments)
    items = [
        XbkBatchSelectionItem(
            student_no=no, name=students[no].name, grade=students[no].grade,
            class_name=students[no].class_name, from_course=prev, to_course=nxt,
        )
        for no, prev, nxt in ((nos[0], c1, c2), (nos[1], c2, c1))
    ]
    if payload.dry_run:
        ins, upd = _count_dry_run_ops(nos, selections)
        return XbkBatchSelectionResponse(
            action="swap", dry_run=True, total_candidates=2, affected=2,
            inserted=ins, updated=upd, skipped=0, items=items,
        )
    applied = await apply_selection_mutations(
        db,
        [SelectionMutation({"year": year, "term": term, "student_no": no, "course_code": code}, replace_existing=True) for no, code in assignments],
    )
    return XbkBatchSelectionResponse(
        action="swap", dry_run=False, total_candidates=2, affected=2,
        inserted=applied.inserted, updated=applied.updated, skipped=0, items=items,
    )


async def _query_reassign_candidates(
    db: AsyncSession, payload: XbkBatchSelectionRequest,
) -> list[tuple[XbkStudent, XbkSelection]]:
    stmt = (
        select(XbkStudent, XbkSelection)
        .select_from(XbkSelection)
        .join(
            XbkStudent,
            and_(
                XbkStudent.is_deleted.is_(False),
                XbkStudent.status == "active",
                XbkStudent.year == XbkSelection.year,
                XbkStudent.term == XbkSelection.term,
                XbkStudent.student_no == XbkSelection.student_no,
            ),
        )
        .where(
            XbkSelection.is_deleted.is_(False),
            XbkSelection.year == str(payload.year),
            XbkSelection.term == payload.term,
            XbkSelection.course_code == payload.source_course_code,
        )
        .order_by(XbkStudent.class_name.asc(), XbkStudent.student_no.asc())
    )
    if payload.grade:
        stmt = stmt.where(XbkStudent.grade == payload.grade)
    if payload.class_name:
        stmt = stmt.where(XbkStudent.class_name == payload.class_name)
    nos_filter = set(_unique_nos(payload.student_nos))
    rows = list((await db.execute(stmt)).all())
    return [row for row in rows if not nos_filter or row[0].student_no in nos_filter]


async def _batch_reassign_course(
    db: AsyncSession, payload: XbkBatchSelectionRequest,
) -> XbkBatchSelectionResponse:
    if not payload.source_course_code or not payload.target_course_code:
        raise HTTPException(status_code=422, detail="整课改选需要指定原课程和目标课程")
    if payload.source_course_code in UNSELECTED_COURSE_CODES:
        raise HTTPException(status_code=422, detail="原课程代码不能为「未选」，请使用自动分配或批量指定")
    if payload.source_course_code == payload.target_course_code:
        raise HTTPException(status_code=422, detail="原课程与目标课程不能相同")
    year, term = str(payload.year), payload.term
    rows = await _query_reassign_candidates(db, payload)
    if not rows:
        return XbkBatchSelectionResponse(
            action="reassign_course", dry_run=payload.dry_run, total_candidates=0,
            affected=0, inserted=0, updated=0, skipped=0,
        )
    students = {st.student_no: st for st, _ in rows}
    selections = {st.student_no: sel for st, sel in rows}
    target = "未选" if payload.target_course_code in UNSELECTED_COURSE_CODES else payload.target_course_code
    assignments = [(st.student_no, target) for st, _ in rows]
    await _validate_dry_run_mutations(db, year, term, students, selections, assignments)
    items = [
        XbkBatchSelectionItem(
            student_no=st.student_no, name=st.name, grade=st.grade,
            class_name=st.class_name, from_course=sel.course_code, to_course=target,
        )
        for st, sel in rows
    ]
    if payload.dry_run:
        ins, upd = _count_dry_run_ops(list(students.keys()), selections)
        return XbkBatchSelectionResponse(
            action="reassign_course", dry_run=True, total_candidates=len(rows),
            affected=len(rows), inserted=ins, updated=upd, skipped=0, items=items,
        )
    applied = await apply_selection_mutations(
        db,
        [SelectionMutation({"year": year, "term": term, "student_no": no, "course_code": target}, replace_existing=True) for no, _ in assignments],
    )
    return XbkBatchSelectionResponse(
        action="reassign_course", dry_run=False, total_candidates=len(rows),
        affected=len(rows), inserted=applied.inserted, updated=applied.updated, skipped=0, items=items,
    )


async def _query_auto_assign_candidates(
    db: AsyncSession, payload: XbkBatchSelectionRequest,
) -> list[XbkStudent]:
    has_real = select(XbkSelection.id).where(
        XbkSelection.is_deleted.is_(False),
        XbkSelection.year == XbkStudent.year,
        XbkSelection.term == XbkStudent.term,
        XbkSelection.student_no == XbkStudent.student_no,
        XbkSelection.course_code.notin_(UNSELECTED_COURSE_CODES),
    ).exists()
    stmt = select(XbkStudent).where(
        XbkStudent.is_deleted.is_(False),
        XbkStudent.status == "active",
        XbkStudent.year == str(payload.year),
        XbkStudent.term == payload.term,
        ~has_real,
    ).order_by(XbkStudent.grade.asc(), XbkStudent.class_name.asc(), XbkStudent.student_no.asc())
    if payload.grade:
        stmt = stmt.where(XbkStudent.grade == payload.grade)
    if payload.class_name:
        stmt = stmt.where(XbkStudent.class_name == payload.class_name)
    nos_filter = set(_unique_nos(payload.student_nos))
    rows = (await db.execute(stmt)).scalars().all()
    return [s for s in rows if not nos_filter or s.student_no in nos_filter]


async def _batch_auto_assign(
    db: AsyncSession, payload: XbkBatchSelectionRequest,
) -> XbkBatchSelectionResponse:
    year, term = str(payload.year), payload.term
    candidates = await _query_auto_assign_candidates(db, payload)
    if not candidates:
        return XbkBatchSelectionResponse(
            action="auto_assign", dry_run=payload.dry_run, total_candidates=0,
            affected=0, inserted=0, updated=0, skipped=0,
        )
    courses = sorted(
        (await _load_active_courses_map(db, year, term)).values(),
        key=lambda c: c.course_code,
    )
    unique_buckets = {(s.grade, s.class_name) for s in candidates}
    bucket_keys = [
        (year, term, c.course_code, g, cls)
        for c in courses if int(c.quota or 0) > 0
        for g, cls in unique_buckets
    ]
    used_map = dict(await capacity_used_batch(db, bucket_keys)) if bucket_keys else {}
    items, warnings, mutations = _plan_auto_assign_items(candidates, courses, used_map, year, term)
    if payload.dry_run or not mutations:
        ins = upd = 0
        if items:
            sels = await _load_active_selections_map(db, year, term, [it.student_no for it in items])
            ins, upd = _count_dry_run_ops([it.student_no for it in items], sels)
        return XbkBatchSelectionResponse(
            action="auto_assign", dry_run=payload.dry_run, total_candidates=len(candidates),
            affected=len(items), inserted=ins, updated=upd,
            skipped=len(candidates) - len(items), items=items, warnings=warnings,
        )
    applied = await apply_selection_mutations(db, mutations)
    return XbkBatchSelectionResponse(
        action="auto_assign", dry_run=False, total_candidates=len(candidates),
        affected=len(items), inserted=applied.inserted, updated=applied.updated,
        skipped=len(candidates) - len(items), items=items, warnings=warnings,
    )


async def execute_batch_selections(
    db: AsyncSession, payload: XbkBatchSelectionRequest,
) -> XbkBatchSelectionResponse:
    handlers = {
        "assign": _batch_assign,
        "swap": _batch_swap,
        "reassign_course": _batch_reassign_course,
        "auto_assign": _batch_auto_assign,
    }
    return await handlers[payload.action](db, payload)
