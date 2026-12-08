"""Transactional preview/confirm service for XBK course-selection workbooks."""

from __future__ import annotations

import asyncio
from dataclasses import asdict, dataclass
from hashlib import sha256
import json
from typing import Any, Mapping, Sequence

from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.xbk.course_selection_workbook import (
    SUPPORTED_WORKBOOK_VERSIONS,
    UNSELECTED_CODE,
    WORKBOOK_FORMAT,
    WORKBOOK_VERSION,
    ParsedCourseSelectionWorkbook,
    WorkbookExpectation,
    WorkbookIssue,
    WorkbookValidationError,
    compute_baseline_id,
    parse_course_selection_workbook,
    parse_course_selection_workbook_with_expectation,
)
from app.services.xbk.selection_rules import (
    SelectionMutation,
    apply_selection_mutations,
)
from app.services.xbk.workbook_apply_db import (
    CourseSelectionWorkbookPlan,
    CourseSelectionWorkbookServiceError,
    CurrentSelectionState,
    WorkbookApplyIssue,
    WorkbookPlannedSelection,
    _course_baseline_issues,
    _lock_current_selections,
    _selection_states,
    _student_baseline_issues,
    lock_and_validate_database_baseline,
    logical_course,
    row_issue,
    validate_current_target_capacity,
)

__all__ = [
    "CourseSelectionWorkbookApplyResult",
    "CourseSelectionWorkbookPlan",
    "CourseSelectionWorkbookServiceError",
    "UNSELECTED_CODE",
    "WORKBOOK_FORMAT",
    "WORKBOOK_VERSION",
    "WorkbookApplyIssue",
    "WorkbookPlannedSelection",
    "apply_course_selection_workbook_plan",
    "preview_course_selection_workbook",
    "preview_course_selection_workbook_from_export",
]

_CurrentSelectionState = CurrentSelectionState
_lock_and_validate_database_baseline = lock_and_validate_database_baseline
_validate_current_target_capacity = validate_current_target_capacity


@dataclass(frozen=True)
class CourseSelectionWorkbookApplyResult:
    plan_id: str
    status: str  # applied | already_applied | no_changes
    changed: int
    inserted: int
    updated: int


def _plan_payload(plan: CourseSelectionWorkbookPlan) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "format": plan.format,
        "version": plan.version,
        "year": plan.year,
        "term": plan.term,
        "baseline_id": plan.baseline_id,
        "rows": [asdict(row) for row in plan.rows],
    }
    if plan.scope_grade is not None or plan.scope_class is not None:
        payload["scope_grade"] = plan.scope_grade
        payload["scope_class"] = plan.scope_class
    return payload


def _plan_digest(payload: Mapping[str, Any]) -> str:
    canonical = json.dumps(
        payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"),
    ).encode("utf-8")
    return sha256(canonical).hexdigest()


def _parser_issue(issue: WorkbookIssue) -> WorkbookApplyIssue:
    return WorkbookApplyIssue(
        code="XBK_WORKBOOK_INVALID_ROW",
        message=issue.reason,
        sheet=issue.sheet,
        row=issue.row,
        student_no=issue.student_no,
        course_code=issue.course_code,
        details={"suggestions": [asdict(item) for item in issue.suggestions]},
    )


def _plan_from_parsed(parsed: ParsedCourseSelectionWorkbook) -> CourseSelectionWorkbookPlan:
    rows = tuple(
        WorkbookPlannedSelection(
            sheet=row.sheet,
            row=row.row,
            grade=row.grade,
            class_name=row.class_name,
            student_no=row.student_no,
            name=row.name,
            baseline_course=logical_course(row.baseline_course),
            submitted_course=row.submitted_course,
            target_course=(
                logical_course(row.baseline_course)
                if row.action == "no_change"
                else None
                if row.action == "set_unselected"
                else logical_course(row.submitted_course)
            ),
            action=row.action,
        )
        for row in parsed.rows
    )
    unsigned = CourseSelectionWorkbookPlan(
        format=parsed.format,
        version=parsed.version,
        year=parsed.year,
        term=parsed.term,
        baseline_id=parsed.baseline_id,
        rows=rows,
        plan_id="",
        scope_grade=parsed.scope_grade,
        scope_class=parsed.scope_class,
    )
    return CourseSelectionWorkbookPlan(
        format=unsigned.format,
        version=unsigned.version,
        year=unsigned.year,
        term=unsigned.term,
        baseline_id=unsigned.baseline_id,
        rows=unsigned.rows,
        plan_id=_plan_digest(_plan_payload(unsigned)),
        scope_grade=unsigned.scope_grade,
        scope_class=unsigned.scope_class,
    )


def preview_course_selection_workbook(
    source: bytes | Any,
    *,
    expectation: WorkbookExpectation,
) -> CourseSelectionWorkbookPlan:
    """Parse a workbook and return a plan with a content-addressed digest."""
    try:
        parsed = parse_course_selection_workbook(source, expected=expectation)
    except WorkbookValidationError as exc:
        raise CourseSelectionWorkbookServiceError(
            "XBK_WORKBOOK_INVALID",
            "选课工作簿校验失败",
            issues=tuple(_parser_issue(issue) for issue in exc.issues),
            status_code=422,
        ) from exc
    return _plan_from_parsed(parsed)


def preview_course_selection_workbook_from_export(
    source: bytes | Any,
) -> tuple[CourseSelectionWorkbookPlan, WorkbookExpectation]:
    """Single-pass parse rebuilding both preview plan and embedded export contract."""
    try:
        parsed, expectation = parse_course_selection_workbook_with_expectation(source)
    except WorkbookValidationError as exc:
        raise CourseSelectionWorkbookServiceError(
            "XBK_WORKBOOK_INVALID",
            "选课工作簿校验失败",
            issues=tuple(_parser_issue(issue) for issue in exc.issues),
            status_code=422,
        ) from exc
    return _plan_from_parsed(parsed), expectation


def _row_matches_export_contract(
    row: WorkbookPlannedSelection, expected: Any, course_codes: set[str],
) -> bool:
    identity = (row.sheet, row.grade, row.class_name, row.name, row.baseline_course) == (
        expected.sheet, expected.grade, expected.class_name, expected.name,
        logical_course(expected.baseline_course),
    )
    if row.action == "no_change":
        action = row.target_course == row.baseline_course and row.submitted_course in (
            None, expected.baseline_course,
        )
    elif row.action == "set_unselected":
        action = row.submitted_course == UNSELECTED_CODE and row.target_course is None
    elif row.action == "select":
        action = row.submitted_course in course_codes and (
            row.target_course, row.target_course != row.baseline_course
        ) == (row.submitted_course, True)
    else:
        action = False
    return identity and action


def _validate_plan_contract(
    plan: CourseSelectionWorkbookPlan, source_expectation: WorkbookExpectation,
) -> None:
    expected = {student.student_no: student for student in source_expectation.students}
    numbers = [row.student_no for row in plan.rows]
    version_valid = (
        plan.format == WORKBOOK_FORMAT
        and plan.version in SUPPORTED_WORKBOOK_VERSIONS
        and plan.version == source_expectation.version
    )
    header_valid = (
        version_valid
        and len(numbers) == len(set(numbers))
        and set(numbers) == set(expected)
    )
    course_codes = {course.course_code for course in source_expectation.courses}
    rows_valid = header_valid and all(
        _row_matches_export_contract(row, expected[row.student_no], course_codes)
        for row in plan.rows
    )
    if not rows_valid:
        raise CourseSelectionWorkbookServiceError(
            "XBK_WORKBOOK_PLAN_TAMPERED", "预览计划内容不符合服务器名册、课程或动作合同",
        )


def _validate_plan(
    plan: CourseSelectionWorkbookPlan,
    expected_plan_id: str,
    source_expectation: WorkbookExpectation,
) -> None:
    actual_plan_id = _plan_digest(_plan_payload(plan))
    if not expected_plan_id or (plan.plan_id, actual_plan_id) != (expected_plan_id, plan.plan_id):
        raise CourseSelectionWorkbookServiceError(
            "XBK_WORKBOOK_PLAN_TAMPERED", "预览计划校验失败，请重新预览后再确认",
        )
    _validate_plan_contract(plan, source_expectation)
    current_baseline_id = compute_baseline_id(
        source_expectation.year,
        source_expectation.term,
        source_expectation.students,
        source_expectation.courses,
        version=source_expectation.version,
        scope_grade=source_expectation.scope_grade,
        scope_class=source_expectation.scope_class,
    )
    if current_baseline_id != source_expectation.baseline_id:
        raise CourseSelectionWorkbookServiceError(
            "XBK_WORKBOOK_STALE_BASELINE", "服务器当前导出基线合同无效，请重新导出",
        )
    if (plan.year, plan.term, plan.baseline_id, plan.scope_grade, plan.scope_class) != (
        source_expectation.year,
        source_expectation.term,
        source_expectation.baseline_id,
        source_expectation.scope_grade,
        source_expectation.scope_class,
    ):
        raise CourseSelectionWorkbookServiceError(
            "XBK_WORKBOOK_STALE_BASELINE", "预览所依据的名册或课程基线已变化，请重新导出并预览",
        )


async def _rollback(db: AsyncSession) -> None:
    rollback = getattr(db, "rollback", None)
    if rollback is not None:
        await rollback()


def _validate_unchanged_rows(
    plan: CourseSelectionWorkbookPlan,
    states: Mapping[str, CurrentSelectionState],
) -> None:
    issues = [
        row_issue(
            row,
            "XBK_WORKBOOK_STALE_SELECTION",
            "学生选课已不再等于预览基线",
            baseline_course=row.baseline_course,
            current_course=states[row.student_no].course_code,
        )
        for row in plan.rows
        if row.action == "no_change"
        and states[row.student_no].course_code != row.baseline_course
    ]
    if issues:
        raise CourseSelectionWorkbookServiceError(
            "XBK_WORKBOOK_STALE_BASELINE",
            "预览后的未修改行选课基线已变化，未应用任何修改",
            issues=issues,
        )


def _changed_rows_are_at_target(
    changed: Sequence[WorkbookPlannedSelection],
    states: Mapping[str, CurrentSelectionState],
) -> bool:
    at_target: list[bool] = []
    at_baseline: list[bool] = []
    stale_issues: list[WorkbookApplyIssue] = []
    for row in changed:
        current = states[row.student_no].course_code
        target_match = current == row.target_course
        baseline_match = current == row.baseline_course
        at_target.append(target_match)
        at_baseline.append(baseline_match)
        if not target_match and not baseline_match:
            stale_issues.append(row_issue(
                row,
                "XBK_WORKBOOK_STALE_SELECTION",
                "学生选课已被并发修改",
                baseline_course=row.baseline_course,
                current_course=current,
                target_course=row.target_course,
            ))
    if stale_issues:
        raise CourseSelectionWorkbookServiceError(
            "XBK_WORKBOOK_STALE_BASELINE",
            "预览后的选课基线已变化，未应用任何修改",
            issues=stale_issues,
        )
    if all(at_target):
        return True
    if all(at_baseline):
        return False
    raise CourseSelectionWorkbookServiceError(
        "XBK_WORKBOOK_STALE_BASELINE",
        "计划不是完整基线或完整目标状态，未应用任何修改",
        issues=[
            row_issue(
                row,
                "XBK_WORKBOOK_PARTIAL_APPLY",
                "计划处于部分目标状态，拒绝继续应用",
                baseline_course=row.baseline_course,
                current_course=states[row.student_no].course_code,
                target_course=row.target_course,
            )
            for row in changed
        ],
    )


def _selection_mutations(
    plan: CourseSelectionWorkbookPlan,
    changed: Sequence[WorkbookPlannedSelection],
) -> tuple[SelectionMutation, ...]:
    return tuple(
        SelectionMutation(
            values={
                "year": plan.year,
                "term": plan.term,
                "grade": row.grade,
                "student_no": row.student_no,
                "name": row.name,
                "course_code": row.target_course or UNSELECTED_CODE,
            },
            replace_existing=True,
        )
        for row in changed
    )


async def _apply_locked_plan(
    db: AsyncSession,
    plan: CourseSelectionWorkbookPlan,
    source_expectation: WorkbookExpectation,
) -> CourseSelectionWorkbookApplyResult:
    states = await lock_and_validate_database_baseline(db, plan, source_expectation)
    _validate_unchanged_rows(plan, states)
    changed = plan.changed_rows
    if not changed:
        return CourseSelectionWorkbookApplyResult(plan.plan_id, "no_changes", 0, 0, 0)
    if _changed_rows_are_at_target(changed, states):
        await validate_current_target_capacity(db, plan, source_expectation)
        return CourseSelectionWorkbookApplyResult(plan.plan_id, "already_applied", 0, 0, 0)
    applied = await apply_selection_mutations(db, _selection_mutations(plan, changed))
    return CourseSelectionWorkbookApplyResult(
        plan.plan_id, "applied", len(changed), applied.inserted, applied.updated,
    )


async def apply_course_selection_workbook_plan(
    db: AsyncSession,
    plan: CourseSelectionWorkbookPlan,
    *,
    expected_plan_id: str,
    source_expectation: WorkbookExpectation,
) -> CourseSelectionWorkbookApplyResult:
    """Confirm one preview plan atomically without committing the transaction."""
    _validate_plan(plan, expected_plan_id, source_expectation)
    try:
        return await _apply_locked_plan(db, plan, source_expectation)
    except asyncio.CancelledError:
        try:
            await asyncio.shield(_rollback(db))
        except Exception:
            pass
        raise
    except CourseSelectionWorkbookServiceError:
        await _rollback(db)
        raise
    except HTTPException as exc:
        await _rollback(db)
        raise CourseSelectionWorkbookServiceError(
            "XBK_WORKBOOK_APPLY_CONFLICT",
            "选课事务裁决拒绝了整批回导，未应用任何修改",
            issues=(WorkbookApplyIssue(
                code="XBK_WORKBOOK_MUTATION_REJECTED",
                message=str(exc.detail),
                details={"status_code": exc.status_code},
            ),),
            status_code=exc.status_code,
        ) from exc
    except BaseException:
        await _rollback(db)
        raise
