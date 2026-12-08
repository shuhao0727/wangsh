"""XBK selection transaction decisions and parent-change guards."""

from __future__ import annotations

from dataclasses import dataclass, field as dataclass_field
from datetime import datetime, timezone
from typing import Any, Iterable, Mapping, Optional, Sequence

from fastapi import HTTPException
from sqlalchemy import and_, or_, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import XbkCourse, XbkSelection, XbkStudent
from app.services.xbk.grade_scope import normalize_grade, validate_course_grade_scope
from app.services.xbk.locking import lock_ids_chunked, lock_key_rows
from app.services.xbk.parent_guards import (
    guard_course_change,
    guard_student_change,
    prefetch_course_references,
    prefetch_student_references,
)
from app.services.xbk.selection_capacity import (
    capacity_key as _capacity_key,
    validate_capacities as _validate_capacities,
)

UNSELECTED_CODES = ("", "未选")
ACTIVE_SELECTION_UNIQUE_CONSTRAINT = "uq_xbk_selections_active_period_student"

__all__ = [
    "ACTIVE_SELECTION_UNIQUE_CONSTRAINT",
    "SelectionApplyResult",
    "SelectionMutation",
    "UNSELECTED_CODES",
    "XbkReferenceNotFound",
    "apply_selection_mutations",
    "guard_course_change",
    "guard_student_change",
    "is_active_selection_unique_violation",
    "prefetch_course_references",
    "prefetch_student_references",
]


class XbkReferenceNotFound(HTTPException):
    """携带精确缺失业务键的 404，供导入错误归因定位物理行号。"""

    def __init__(self, detail: str, *, missing_field: str, missing_values: Iterable[str]) -> None:
        super().__init__(status_code=404, detail=detail)
        self.missing_field = missing_field
        self.missing_values = tuple(sorted(set(missing_values)))


def is_active_selection_unique_violation(exc: BaseException) -> bool:
    """Return whether an IntegrityError names the R4 active-selection index."""
    current: BaseException | None = exc
    seen: set[int] = set()
    while current is not None and id(current) not in seen:
        seen.add(id(current))
        diag = getattr(current, "diag", None)
        constraint_name = getattr(diag, "constraint_name", None) or getattr(
            current, "constraint_name", None
        )
        if constraint_name == ACTIVE_SELECTION_UNIQUE_CONSTRAINT:
            return True
        current = getattr(current, "orig", None) or getattr(current, "__cause__", None)
    return ACTIVE_SELECTION_UNIQUE_CONSTRAINT in str(exc)


@dataclass(frozen=True)
class SelectionMutation:
    values: Mapping[str, Any]
    selection_id: Optional[int] = None
    replace_existing: bool = False


@dataclass(frozen=True)
class SelectionApplyResult:
    rows: Sequence[XbkSelection]
    inserted: int
    updated: int
    student_grades: Mapping[tuple[str, str, str], Optional[str]] = dataclass_field(
        default_factory=dict
    )


def _student_key(values: Mapping[str, Any]) -> tuple[str, str, str]:
    return (str(values["year"]), str(values["term"]), str(values["student_no"]))


def _course_key(values: Mapping[str, Any]) -> tuple[str, str, str]:
    return (str(values["year"]), str(values["term"]), str(values["course_code"]))


async def _flush(db: AsyncSession) -> None:
    flush = getattr(db, "flush", None)
    if flush is not None:
        await flush()


@dataclass(frozen=True)
class _SelectionContext:
    locked_students: Mapping[tuple[str, str, str], XbkStudent]
    courses: Mapping[tuple[str, str, str], XbkCourse]
    locked_selections: Sequence[XbkSelection]
    selections_by_id: Mapping[int, XbkSelection]
    selections_by_student: dict[tuple[str, str, str], list[XbkSelection]]


def _validate_target_keys(mutations: Sequence[SelectionMutation]) -> list[tuple[str, str, str]]:
    target_keys = [_student_key(item.values) for item in mutations]
    if len(set(target_keys)) != len(target_keys):
        raise HTTPException(status_code=409, detail="同一批次中每名学生只能提交一个最终选课位置")
    return target_keys


async def _load_selection_snapshots(
    db: AsyncSession,
    mutations: Sequence[SelectionMutation],
) -> tuple[list[int], list[XbkSelection], dict[int, tuple[str, str, str, str]]]:
    ids = sorted({item.selection_id for item in mutations if item.selection_id is not None})
    if not ids:
        return [], [], {}
    snapshots: list[XbkSelection] = []
    for offset in range(0, len(ids), 500):
        snapshots.extend(
            (await db.execute(select(XbkSelection).where(XbkSelection.id.in_(ids[offset : offset + 500]))))
            .scalars()
            .all()
        )
    found = {row.id for row in snapshots if not row.is_deleted}
    if found != set(ids):
        raise HTTPException(status_code=404, detail="选课记录不存在")
    source_keys = {
        row.id: (row.year, row.term, row.student_no, row.course_code) for row in snapshots
    }
    return ids, snapshots, source_keys


async def _discover_students(
    db: AsyncSession,
    student_keys: set[tuple[str, str, str]],
) -> list[XbkStudent]:
    discovered: list[XbkStudent] = []
    key_list = sorted(student_keys)
    for offset in range(0, len(key_list), 500):
        rows = (
            await db.execute(
                select(XbkStudent).where(
                    tuple_(XbkStudent.year, XbkStudent.term, XbkStudent.student_no).in_(
                        key_list[offset : offset + 500]
                    )
                )
            )
        ).scalars().all()
        discovered.extend(rows)
    return discovered


def _active_student_map(students: Iterable[XbkStudent]) -> dict[tuple[str, str, str], XbkStudent]:
    return {(row.year, row.term, row.student_no): row for row in students if not row.is_deleted}


def _ensure_target_students_exist(
    target_keys: Sequence[tuple[str, str, str]],
    active_students: Mapping[tuple[str, str, str], XbkStudent],
) -> None:
    missing = [key[2] for key in target_keys if key not in active_students]
    if missing:
        raise XbkReferenceNotFound(
            "学生不存在（请先维护学生名单；须为同学年、同学期且未删除）",
            missing_field="student_no",
            missing_values=missing,
        )


async def _discover_roster_ids(
    db: AsyncSession,
    discovered_students: Sequence[XbkStudent],
    active_students: Mapping[tuple[str, str, str], XbkStudent],
) -> set[int]:
    """按 (year, term, grade, class_name) 分批预取同班名册 ID，避免跨年级误锁与 N+1 查询。"""
    roster_ids = {row.id for row in discovered_students}
    period_classes = sorted(
        {
            (row.year, row.term, normalize_grade(row.grade), row.class_name)
            for row in active_students.values()
        },
        key=lambda item: (item[0], item[1], item[2] or "", item[3]),
    )
    for offset in range(0, len(period_classes), 100):
        clauses = [
            and_(
                XbkStudent.year == year,
                XbkStudent.term == term,
                XbkStudent.class_name == class_name,
                XbkStudent.grade.is_(None) if stu_grade is None else XbkStudent.grade == stu_grade,
            )
            for year, term, stu_grade, class_name in period_classes[offset : offset + 100]
        ]
        roster_ids.update((await db.execute(select(XbkStudent.id).where(or_(*clauses)))).scalars().all())
    return roster_ids


def _validate_locked_targets(
    target_keys: Sequence[tuple[str, str, str]],
    discovered: Mapping[tuple[str, str, str], XbkStudent],
    locked: Mapping[tuple[str, str, str], XbkStudent],
) -> None:
    missing = [key[2] for key in target_keys if key not in locked]
    if missing:
        raise XbkReferenceNotFound(
            "学生不存在（请刷新名单后重试）",
            missing_field="student_no",
            missing_values=missing,
        )
    for key in target_keys:
        locked_student = locked[key]
        discovered_student = discovered[key]
        if (locked_student.grade, locked_student.class_name) != (
            discovered_student.grade,
            discovered_student.class_name,
        ):
            raise HTTPException(status_code=409, detail="学生班级信息已变化，请刷新后重试")


async def _lock_student_rosters(
    db: AsyncSession,
    target_keys: Sequence[tuple[str, str, str]],
    student_keys: set[tuple[str, str, str]],
) -> dict[tuple[str, str, str], XbkStudent]:
    discovered = await _discover_students(db, student_keys)
    active_students = _active_student_map(discovered)
    _ensure_target_students_exist(target_keys, active_students)
    roster_ids = await _discover_roster_ids(db, discovered, active_students)
    locked_rows = await lock_ids_chunked(db, XbkStudent, roster_ids) if roster_ids else []
    locked_students = _active_student_map(locked_rows)
    _validate_locked_targets(target_keys, active_students, locked_students)
    return locked_students


def _involved_course_keys(
    mutations: Sequence[SelectionMutation],
    snapshots: Sequence[XbkSelection],
) -> set[tuple[str, str, str]]:
    keys = {
        _course_key(item.values)
        for item in mutations
        if str(item.values["course_code"]) not in UNSELECTED_CODES
    }
    keys.update(
        (row.year, row.term, row.course_code)
        for row in snapshots
        if row.course_code not in UNSELECTED_CODES
    )
    return keys


def _validate_target_courses(
    mutations: Sequence[SelectionMutation],
    courses: Mapping[tuple[str, str, str], XbkCourse],
) -> None:
    missing = [
        str(item.values["course_code"])
        for item in mutations
        if str(item.values["course_code"]) not in UNSELECTED_CODES
        and _course_key(item.values) not in courses
    ]
    if missing:
        raise XbkReferenceNotFound(
            "课程不存在（请先维护选课目录；须为同学年、同学期且未删除）",
            missing_field="course_code",
            missing_values=missing,
        )


async def _lock_courses(
    db: AsyncSession,
    mutations: Sequence[SelectionMutation],
    snapshots: Sequence[XbkSelection],
) -> dict[tuple[str, str, str], XbkCourse]:
    course_keys = _involved_course_keys(mutations, snapshots)
    locked = (
        await lock_key_rows(db, XbkCourse, ("year", "term", "course_code"), sorted(course_keys))
        if course_keys
        else []
    )
    courses = {(row.year, row.term, row.course_code): row for row in locked if not row.is_deleted}
    _validate_target_courses(mutations, courses)
    return courses


async def _lock_selections_chunked(
    db: AsyncSession,
    student_keys: set[tuple[str, str, str]],
    selection_ids: Sequence[int],
) -> list[XbkSelection]:
    ids: set[int] = set(selection_ids)
    key_list = sorted(student_keys)
    for offset in range(0, len(key_list), 500):
        chunk = key_list[offset : offset + 500]
        ids.update(
            (
                await db.execute(
                    select(XbkSelection.id).where(
                        tuple_(XbkSelection.year, XbkSelection.term, XbkSelection.student_no).in_(chunk)
                    )
                )
            )
            .scalars()
            .all()
        )
    return await lock_ids_chunked(db, XbkSelection, ids) if ids else []


def _validate_selection_snapshots(
    selections_by_id: Mapping[int, XbkSelection],
    source_keys: Mapping[int, tuple[str, str, str, str]],
) -> None:
    for selection_id, source_key in source_keys.items():
        locked = selections_by_id.get(selection_id)
        locked_key = (
            (locked.year, locked.term, locked.student_no, locked.course_code) if locked else None
        )
        if locked_key != source_key:
            raise HTTPException(status_code=409, detail="选课记录已被并发修改，请刷新后重试")


def _group_selections_by_student(
    rows: Sequence[XbkSelection],
) -> dict[tuple[str, str, str], list[XbkSelection]]:
    grouped: dict[tuple[str, str, str], list[XbkSelection]] = {}
    for row in rows:
        grouped.setdefault((row.year, row.term, row.student_no), []).append(row)
    return grouped


async def _build_selection_context(
    db: AsyncSession,
    mutations: Sequence[SelectionMutation],
) -> _SelectionContext:
    target_keys = _validate_target_keys(mutations)
    ids, snapshots, source_keys = await _load_selection_snapshots(db, mutations)
    student_keys = set(target_keys)
    student_keys.update((row.year, row.term, row.student_no) for row in snapshots)
    locked_students = await _lock_student_rosters(db, target_keys, student_keys)
    courses = await _lock_courses(db, mutations, snapshots)
    locked_selections = await _lock_selections_chunked(db, student_keys, ids)
    selections_by_id = {row.id: row for row in locked_selections}
    _validate_selection_snapshots(selections_by_id, source_keys)
    return _SelectionContext(
        locked_students=locked_students,
        courses=courses,
        locked_selections=locked_selections,
        selections_by_id=selections_by_id,
        selections_by_student=_group_selections_by_student(locked_selections),
    )


def _resolve_mutation_row(
    db: AsyncSession,
    item: SelectionMutation,
    active: Sequence[XbkSelection],
    exact_deleted: Sequence[XbkSelection],
    selections_by_id: Mapping[int, XbkSelection],
) -> tuple[XbkSelection, bool, bool]:
    if item.selection_id is not None:
        row = selections_by_id.get(item.selection_id)
        if not row or row.is_deleted:
            raise HTTPException(status_code=404, detail="选课记录不存在")
        cross_student = (str(row.year), str(row.term), str(row.student_no)) != _student_key(item.values)
        return row, False, cross_student
    if active:
        if len(active) > 1:
            raise HTTPException(status_code=409, detail="该学生存在多条有效选课记录，请先处理历史冲突")
        if not item.replace_existing:
            raise HTTPException(status_code=409, detail="每名学生只能选择一门课程")
        return active[0], False, False
    if exact_deleted:
        return exact_deleted[-1], False, False
    row = XbkSelection()
    db.add(row)
    return row, True, False


def _apply_mutation_values(
    row: XbkSelection,
    values: Mapping[str, Any],
    student: XbkStudent,
    now: datetime,
    *,
    created: bool = True,
    revived: bool = False,
) -> None:
    merged = dict(values)
    if (created or revived) and "grade" not in merged:
        merged["grade"] = student.grade
    if (created or revived) and "name" not in merged:
        merged["name"] = student.name
    if not created and not revived and merged.get("name") is None and row.name is not None:
        merged.pop("name", None)
    for field, value in merged.items():
        setattr(row, field, value)
    row.is_deleted = False
    row.updated_at = now


def _validate_student_status_for_mutation(student: XbkStudent, _course_code: str) -> None:
    status_val = str(getattr(student, "status", "active") or "active")
    if status_val != "active":
        label = "休学" if status_val == "suspended" else "免修"
        raise HTTPException(
            status_code=409,
            detail=f"学生 {student.student_no} 当前状态为{label}，请先恢复正常状态后再修改选课",
        )


def _apply_mutations(
    db: AsyncSession,
    mutations: Sequence[SelectionMutation],
    context: _SelectionContext,
) -> tuple[list[XbkSelection], int, int, set[tuple[str, str, str, Optional[str], str]], bool]:
    changed_rows: list[XbkSelection] = []
    inserted = updated = 0
    has_cross_student_update = False
    affected_capacity: set[tuple[str, str, str, Optional[str], str]] = set()
    now = datetime.now(timezone.utc)
    for item in mutations:
        values = dict(item.values)
        key = _student_key(values)
        student = context.locked_students[key]
        code = str(values["course_code"])
        _validate_student_status_for_mutation(student, code)
        rows = context.selections_by_student.get(key, [])
        active = [row for row in rows if not row.is_deleted]
        exact_deleted = [row for row in rows if row.is_deleted and row.course_code == code]
        row, created, cross_student = _resolve_mutation_row(
            db, item, active, exact_deleted, context.selections_by_id
        )
        has_cross_student_update = has_cross_student_update or cross_student
        revived = not created and bool(row.is_deleted)
        inserted += int(created)
        updated += int(not created)
        if created:
            context.selections_by_student.setdefault(key, []).append(row)
        _apply_mutation_values(row, values, student, now, created=created, revived=revived)
        changed_rows.append(row)
        capacity_key = _capacity_key(values, student)
        if capacity_key:
            affected_capacity.add(capacity_key)
    return changed_rows, inserted, updated, affected_capacity, has_cross_student_update


def _validate_final_student_positions(
    locked_selections: Sequence[XbkSelection],
    changed_rows: Sequence[XbkSelection],
) -> None:
    final_rows = list(locked_selections)
    final_rows.extend(
        row for row in changed_rows if all(row is not current for current in final_rows)
    )
    counts: dict[tuple[str, str, str], int] = {}
    for row in final_rows:
        if not row.is_deleted:
            key = (row.year, row.term, row.student_no)
            counts[key] = counts.get(key, 0) + 1
    if any(count > 1 for count in counts.values()):
        raise HTTPException(status_code=409, detail="每个学期每名学生最多只能有一个有效选课位置")


async def apply_selection_mutations(
    db: AsyncSession,
    mutations: Sequence[SelectionMutation],
) -> SelectionApplyResult:
    """Apply one final selection position per student in the caller transaction."""
    if not mutations:
        return SelectionApplyResult(rows=(), inserted=0, updated=0)
    context = await _build_selection_context(db, mutations)
    changed_rows, inserted, updated, affected, has_cross_student_update = _apply_mutations(
        db, mutations, context
    )
    await _flush(db)
    _validate_final_student_positions(context.locked_selections, changed_rows)
    if has_cross_student_update:
        raise HTTPException(
            status_code=409,
            detail="选课记录所属学年、学期或学号与提交不一致，禁止跨学生修改",
        )
    validate_course_grade_scope(affected, context.courses)
    await _validate_capacities(db, affected, context.courses)
    return SelectionApplyResult(
        rows=tuple(changed_rows),
        inserted=inserted,
        updated=updated,
        student_grades={key: student.grade for key, student in context.locked_students.items()},
    )
