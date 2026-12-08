"""R3 选课工作簿确认阶段的数据库锁定、基线核验与容量校验辅助。"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any, Mapping, Optional, Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import XbkCourse, XbkSelection, XbkStudent
from app.services.xbk.course_selection_workbook import (
    WorkbookExpectation,
    UNSELECTED_CODE,
)
from app.services.xbk.grade_scope import course_grade_match, normalize_grade
from app.services.xbk.selection_capacity import capacity_used_batch
from app.services.xbk.workbook_types import normalize_cell


@dataclass(frozen=True)
class WorkbookApplyIssue:
    code: str
    message: str
    sheet: Optional[str] = None
    row: Optional[int] = None
    student_no: Optional[str] = None
    course_code: Optional[str] = None
    details: Mapping[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


class CourseSelectionWorkbookServiceError(ValueError):
    """Structured service failure suitable for later router translation."""

    def __init__(
        self,
        code: str,
        message: str,
        *,
        issues: Sequence[WorkbookApplyIssue] = (),
        status_code: int = 409,
    ) -> None:
        self.code = code
        self.message = message
        self.issues = tuple(issues)
        self.status_code = status_code
        super().__init__(message)

    def to_dict(self) -> dict[str, Any]:
        return {
            "code": self.code,
            "message": self.message,
            "issues": [issue.to_dict() for issue in self.issues],
        }


@dataclass(frozen=True)
class WorkbookPlannedSelection:
    sheet: str
    row: int
    grade: str
    class_name: str
    student_no: str
    name: str
    baseline_course: Optional[str]
    submitted_course: Optional[str]
    target_course: Optional[str]
    action: str


@dataclass(frozen=True)
class CourseSelectionWorkbookPlan:
    format: str
    version: str
    year: str
    term: str
    baseline_id: str
    rows: tuple[WorkbookPlannedSelection, ...]
    plan_id: str
    scope_grade: Optional[str] = None
    scope_class: Optional[str] = None

    @property
    def changed_rows(self) -> tuple[WorkbookPlannedSelection, ...]:
        return tuple(row for row in self.rows if row.action != "no_change")


@dataclass(frozen=True)
class CurrentSelectionState:
    course_code: Optional[str]
    active_count: int


def logical_course(code: Optional[str]) -> Optional[str]:
    if code is None or str(code) in ("", UNSELECTED_CODE):
        return None
    return str(code)


def _scalar_rows(result: Any) -> list[Any]:
    return list(result.scalars().all())


def row_issue(
    row: WorkbookPlannedSelection,
    code: str,
    message: str,
    **details: Any,
) -> WorkbookApplyIssue:
    return WorkbookApplyIssue(
        code=code,
        message=message,
        sheet=row.sheet,
        row=row.row,
        student_no=row.student_no,
        course_code=row.target_course,
        details=details,
    )


def _check_exported_student(
    planned_row: WorkbookPlannedSelection,
    exported,
    current: Optional[XbkStudent],
) -> Optional[WorkbookApplyIssue]:
    if current is None or current.is_deleted:
        return row_issue(planned_row, "XBK_WORKBOOK_STALE_STUDENT", "学生已不存在或已被删除")
    if getattr(current, "status", "active") != "active":
        return row_issue(planned_row, "XBK_WORKBOOK_STALE_STUDENT", "学生状态已变更为非在读")
    if (
        normalize_cell(current.grade),
        normalize_cell(current.class_name),
        normalize_cell(current.name),
    ) != (
        normalize_cell(exported.grade),
        normalize_cell(exported.class_name),
        normalize_cell(exported.name),
    ):
        return row_issue(
            planned_row, "XBK_WORKBOOK_STALE_STUDENT", "学生姓名、年级或班级已变化",
            current_grade=current.grade,
            current_class_name=current.class_name,
            current_name=current.name,
        )
    return None


def _student_baseline_issues(
    plan: CourseSelectionWorkbookPlan,
    expectation: WorkbookExpectation,
    students: Sequence[XbkStudent],
) -> list[WorkbookApplyIssue]:
    planned = {row.student_no: row for row in plan.rows}
    expected = {row.student_no: row for row in expectation.students}
    by_no = {key: row for row in students if (key := normalize_cell(row.student_no))}
    issues: list[WorkbookApplyIssue] = []
    for student_no, exported in expected.items():
        issue = _check_exported_student(planned[student_no], exported, by_no.get(student_no))
        if issue is not None:
            issues.append(issue)
    active_nos = {
        no for no, row in by_no.items()
        if not row.is_deleted and getattr(row, "status", "active") == "active"
    }
    for student_no in sorted(active_nos - set(expected)):
        current = by_no[student_no]
        issues.append(WorkbookApplyIssue(
            code="XBK_WORKBOOK_STALE_STUDENT",
            message="当前名册出现导出基线外的新学生",
            student_no=student_no,
            details={
                "current_grade": current.grade,
                "current_class_name": current.class_name,
                "current_name": current.name,
            },
        ))
    return issues


def _course_contract_matches(
    course: Optional[XbkCourse], exported, *, version: str = "2",
) -> bool:
    if course is None:
        return False
    if (normalize_cell(course.course_name), int(course.quota or 0)) != (
        normalize_cell(exported.course_name), exported.quota,
    ):
        return False
    if exported.grade is not None and normalize_grade(course.grade) != normalize_grade(exported.grade):
        return False
    return True


def _course_baseline_issues(
    expectation: WorkbookExpectation,
    courses: Sequence[XbkCourse],
) -> list[WorkbookApplyIssue]:
    current = {normalize_cell(row.course_code): row for row in courses if not row.is_deleted}
    expected_codes = {row.course_code for row in expectation.courses}
    issues: list[WorkbookApplyIssue] = []
    for exported in expectation.courses:
        course = current.get(exported.course_code)
        if not _course_contract_matches(course, exported, version=expectation.version):
            issues.append(WorkbookApplyIssue(
                code="XBK_WORKBOOK_STALE_COURSE",
                message="课程名称、限额或有效状态已变化",
                course_code=exported.course_code,
                details={
                    "expected_name": exported.course_name,
                    "expected_quota": exported.quota,
                    "current_name": getattr(course, "course_name", None),
                    "current_quota": getattr(course, "quota", None),
                },
            ))
    for code in sorted(set(current) - expected_codes):
        course = current[code]
        issues.append(WorkbookApplyIssue(
            code="XBK_WORKBOOK_STALE_COURSE",
            message="当前课程目录出现导出基线外的新课程",
            course_code=code,
            details={"current_name": course.course_name, "current_quota": course.quota},
        ))
    return issues


def _raise_baseline_issues(issues: Sequence[WorkbookApplyIssue], message: str) -> None:
    if issues:
        raise CourseSelectionWorkbookServiceError(
            "XBK_WORKBOOK_STALE_BASELINE", message, issues=issues,
        )


async def _lock_current_selections(
    db: AsyncSession,
    plan: CourseSelectionWorkbookPlan,
    student_numbers: Sequence[str],
) -> list[XbkSelection]:
    if not student_numbers:
        return []
    ordered_nos = sorted(set(student_numbers))
    rows: list[XbkSelection] = []
    for offset in range(0, len(ordered_nos), 500):
        chunk = ordered_nos[offset : offset + 500]
        result = await db.execute(
            select(XbkSelection)
            .where(
                XbkSelection.year == plan.year,
                XbkSelection.term == plan.term,
                XbkSelection.student_no.in_(chunk),
                XbkSelection.is_deleted.is_(False),
            )
            .order_by(XbkSelection.id.asc())
            .with_for_update()
        )
        rows.extend(_scalar_rows(result))
    return rows


def _selection_states(
    plan: CourseSelectionWorkbookPlan,
    student_numbers: Sequence[str],
    selections: Sequence[XbkSelection],
) -> dict[str, CurrentSelectionState]:
    grouped: dict[str, list[XbkSelection]] = {student_no: [] for student_no in student_numbers}
    for selection in selections:
        grouped.setdefault(selection.student_no, []).append(selection)
    states: dict[str, CurrentSelectionState] = {}
    issues: list[WorkbookApplyIssue] = []
    for row in plan.rows:
        active = grouped.get(row.student_no, [])
        if len(active) > 1:
            issues.append(row_issue(
                row,
                "XBK_WORKBOOK_SELECTION_CONFLICT",
                "学生存在多条有效选课记录，不能自动回导",
                active_courses=sorted(item.course_code for item in active),
            ))
        else:
            states[row.student_no] = CurrentSelectionState(
                course_code=logical_course(active[0].course_code) if active else None,
                active_count=len(active),
            )
    if issues:
        raise CourseSelectionWorkbookServiceError(
            "XBK_WORKBOOK_APPLY_CONFLICT", "当前选课数据存在冲突，请先处理后重试", issues=issues,
        )
    return states


async def lock_and_validate_database_baseline(
    db: AsyncSession,
    plan: CourseSelectionWorkbookPlan,
    expectation: WorkbookExpectation,
) -> dict[str, CurrentSelectionState]:
    student_stmt = select(XbkStudent).where(
        XbkStudent.year == plan.year, XbkStudent.term == plan.term,
    )
    if expectation.scope_grade:
        student_stmt = student_stmt.where(XbkStudent.grade == expectation.scope_grade)
    if expectation.scope_class:
        student_stmt = student_stmt.where(XbkStudent.class_name == expectation.scope_class)
    students = _scalar_rows(await db.execute(student_stmt.order_by(XbkStudent.id).with_for_update()))
    _raise_baseline_issues(
        _student_baseline_issues(plan, expectation, students),
        "学生名册已变化，请重新导出并预览",
    )

    course_stmt = select(XbkCourse).where(XbkCourse.year == plan.year, XbkCourse.term == plan.term)
    if expectation.scope_grade:
        course_stmt = course_stmt.where(course_grade_match(expectation.scope_grade))
    courses = _scalar_rows(await db.execute(course_stmt.order_by(XbkCourse.id).with_for_update()))
    _raise_baseline_issues(
        _course_baseline_issues(expectation, courses),
        "课程目录已变化，请重新导出并预览",
    )

    student_numbers = sorted(row.student_no for row in expectation.students)
    selections = await _lock_current_selections(db, plan, student_numbers)
    return _selection_states(plan, student_numbers, selections)


async def validate_current_target_capacity(
    db: AsyncSession,
    plan: CourseSelectionWorkbookPlan,
    expectation: WorkbookExpectation,
) -> None:
    """Reject an idempotent success when the locked target state is over quota."""
    quotas = {course.course_code: course.quota for course in expectation.courses}
    buckets = sorted(
        {
            (plan.year, plan.term, row.target_course, row.grade, row.class_name)
            for row in plan.changed_rows
            if row.target_course is not None
        },
        key=lambda item: tuple("" if v is None else str(v) for v in item),
    )
    if not buckets:
        return
    used_by_key = await capacity_used_batch(db, buckets)
    issues: list[WorkbookApplyIssue] = []
    for year, term, course_code, grade, class_name in buckets:
        used = used_by_key.get((year, term, course_code, grade, class_name), 0)
        quota = int(quotas[course_code])
        if used > quota:
            issues.append(WorkbookApplyIssue(
                code="XBK_WORKBOOK_CAPACITY_CONFLICT",
                message="计划目标状态已超过课程限额",
                course_code=course_code,
                details={"grade": grade, "class_name": class_name, "used": used, "quota": quota},
            ))
    if issues:
        raise CourseSelectionWorkbookServiceError(
            "XBK_WORKBOOK_APPLY_CONFLICT",
            "计划目标状态不再满足课程限额，未应用任何修改",
            issues=issues,
        )
