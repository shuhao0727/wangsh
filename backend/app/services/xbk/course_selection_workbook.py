"""Versioned, DB-free parser for XBK course-selection workbooks (v1/v2)."""

from __future__ import annotations

from collections import Counter, defaultdict
from io import BytesIO
from typing import Iterable, Mapping, Optional, Sequence

from openpyxl import load_workbook
from openpyxl.worksheet.worksheet import Worksheet

from app.services.xbk.workbook_archive import (
    WorkbookArchiveError,
    validate_xlsx_archive_budget as _validate_xlsx_archive_budget_impl,
)
from app.services.xbk.workbook_metadata import (
    _metadata_issue,
    compute_baseline_id,
    read_validated_metadata,
    write_metadata_sheet,
)
from app.services.xbk.workbook_sheet_checks import (
    validate_catalog as _validate_catalog,
    validate_class_sheet_structure as _validate_class_sheet_structure,
    validate_workbook_sheet_set as _validate_workbook_sheet_set,
)
from app.services.xbk.workbook_types import (
    CATALOG_SHEET,
    INSTRUCTION,
    MAX_XLSX_ARCHIVE_ENTRIES,
    MAX_XLSX_COMPRESSION_RATIO,
    MAX_XLSX_MEMBER_UNCOMPRESSED_BYTES,
    MAX_XLSX_TOTAL_UNCOMPRESSED_BYTES,
    MAX_XLSX_WORKSHEETS,
    METADATA_SHEET,
    SUPPORTED_WORKBOOK_VERSIONS,
    UNSELECTED_CODE,
    WORKBOOK_FORMAT,
    WORKBOOK_VERSION,
    ParsedCourseSelectionWorkbook,
    WorkbookCourse,
    WorkbookExpectation,
    WorkbookIssue,
    WorkbookSelectionInput,
    WorkbookStudent,
    WorkbookSuggestion,
    WorkbookValidationError,
    normalize_cell,
)

__all__ = [
    "CATALOG_SHEET",
    "INSTRUCTION",
    "MAX_XLSX_ARCHIVE_ENTRIES",
    "MAX_XLSX_COMPRESSION_RATIO",
    "MAX_XLSX_MEMBER_UNCOMPRESSED_BYTES",
    "MAX_XLSX_TOTAL_UNCOMPRESSED_BYTES",
    "MAX_XLSX_WORKSHEETS",
    "METADATA_SHEET",
    "ParsedCourseSelectionWorkbook",
    "SUPPORTED_WORKBOOK_VERSIONS",
    "UNSELECTED_CODE",
    "WORKBOOK_FORMAT",
    "WORKBOOK_VERSION",
    "WorkbookArchiveError",
    "WorkbookCourse",
    "WorkbookExpectation",
    "WorkbookIssue",
    "WorkbookSelectionInput",
    "WorkbookStudent",
    "WorkbookSuggestion",
    "WorkbookValidationError",
    "compute_baseline_id",
    "normalize_cell",
    "parse_course_selection_workbook",
    "parse_course_selection_workbook_with_expectation",
    "read_course_selection_workbook_expectation",
    "validate_xlsx_archive_budget",
    "write_metadata_sheet",
]


def validate_xlsx_archive_budget(content: bytes) -> None:
    """Statically bound an XLSX ZIP before openpyxl decompresses any member."""
    _validate_xlsx_archive_budget_impl(
        content,
        max_entries=MAX_XLSX_ARCHIVE_ENTRIES,
        max_member_bytes=MAX_XLSX_MEMBER_UNCOMPRESSED_BYTES,
        max_total_bytes=MAX_XLSX_TOTAL_UNCOMPRESSED_BYTES,
        max_worksheets=MAX_XLSX_WORKSHEETS,
        max_ratio=MAX_XLSX_COMPRESSION_RATIO,
    )


def _suggestions_for_class(
    class_key: tuple[str, str],
    courses: Sequence[WorkbookCourse],
    occupancy: Mapping[tuple[str, str, str], int],
    *,
    limit: int = 3,
) -> tuple[WorkbookSuggestion, ...]:
    grade, class_name = class_key
    normalized_grade = normalize_cell(grade)
    result = []
    for course in courses:
        if course.grade is not None and normalize_cell(course.grade) != normalized_grade:
            continue
        remaining = course.quota - occupancy.get((grade, class_name, course.course_code), 0)
        if remaining > 0:
            result.append(WorkbookSuggestion(course.course_code, course.course_name, remaining))
    result.sort(key=lambda item: (-item.remaining, item.course_code))
    return tuple(result[:limit])


def _workbook_bytes(content: bytes | BytesIO) -> bytes:
    return content.getvalue() if hasattr(content, "getvalue") else bytes(content)


def _load_course_selection_workbook(raw_content: bytes, *, read_only: bool = False):
    try:
        return load_workbook(BytesIO(raw_content), data_only=False, read_only=read_only)
    except Exception as exc:
        raise WorkbookValidationError([WorkbookIssue("工作簿", None, None, None, "文件不是有效的 XLSX 工作簿")]) from exc


def _read_metadata_contract(wb) -> tuple[str, str, str, str, Optional[str], Optional[str], list[WorkbookStudent], list[WorkbookCourse], list[WorkbookIssue]]:
    try:
        return read_validated_metadata(wb)
    except ValueError as exc:
        raise WorkbookValidationError([_metadata_issue("缺少版本化工作簿元数据")]) from exc


def read_course_selection_workbook_expectation(content: bytes | BytesIO) -> WorkbookExpectation:
    """Recover the immutable export contract embedded in one workbook."""
    raw_content = _workbook_bytes(content)
    validate_xlsx_archive_budget(raw_content)
    wb = _load_course_selection_workbook(raw_content, read_only=True)
    try:
        version, year, term, baseline_id, scope_grade, scope_class, students, courses, issues = _read_metadata_contract(wb)
        if issues:
            raise WorkbookValidationError(issues)
        return WorkbookExpectation(
            year=year,
            term=term,
            baseline_id=baseline_id,
            students=tuple(students),
            courses=tuple(courses),
            scope_grade=scope_grade,
            scope_class=scope_class,
            version=version,
        )
    finally:
        wb.close()


def _validate_expected_contract(
    version: str,
    year: str,
    term: str,
    scope_grade: Optional[str],
    scope_class: Optional[str],
    baseline_id: str,
    students: Sequence[WorkbookStudent],
    courses: Sequence[WorkbookCourse],
    expected: Optional[WorkbookExpectation],
) -> list[WorkbookIssue]:
    if expected is None:
        return []
    issues: list[WorkbookIssue] = []
    if (year, term) != (expected.year, expected.term):
        issues.append(_metadata_issue("工作簿学年或学期与当前导入范围不一致"))
    if (scope_grade, scope_class) != (expected.scope_grade, expected.scope_class) or version != expected.version:
        issues.append(_metadata_issue("工作簿筛选范围或版本与服务器记录不一致"))
    if baseline_id != expected.baseline_id:
        issues.append(_metadata_issue("工作簿导出基线已过期，请重新导出"))
    expected_digest = compute_baseline_id(
        expected.year,
        expected.term,
        expected.students,
        expected.courses,
        version=expected.version,
        scope_grade=expected.scope_grade,
        scope_class=expected.scope_class,
    )
    if expected_digest != expected.baseline_id:
        issues.append(_metadata_issue("服务器导出基线合同无效"))
    if list(students) != list(expected.students) or list(courses) != list(expected.courses):
        issues.append(_metadata_issue("工作簿名册或课程基线与服务器记录不一致"))
    return issues


def _build_roster_by_sheet(
    students: Sequence[WorkbookStudent], issues: list[WorkbookIssue],
) -> dict[str, dict[str, WorkbookStudent]]:
    roster_by_sheet: dict[str, dict[str, WorkbookStudent]] = defaultdict(dict)
    for student in students:
        if student.student_no in roster_by_sheet[student.sheet]:
            issues.append(WorkbookIssue(student.sheet, None, student.student_no, None, "导出基线内学生重复"))
        roster_by_sheet[student.sheet][student.student_no] = student
    return roster_by_sheet


def _selection_action(submitted: Optional[str], baseline_course: Optional[str]) -> str:
    if submitted is None:
        return "no_change"
    if submitted == UNSELECTED_CODE:
        return "no_change" if baseline_course == UNSELECTED_CODE else "set_unselected"
    return "no_change" if submitted == baseline_course else "select"


def _parse_student_row(
    *,
    sheet: str,
    row: int,
    cells: Sequence[Optional[str]],
    roster: Mapping[str, WorkbookStudent],
    course_by_code: Mapping[str, WorkbookCourse],
    found: set[str],
    seen_global: dict[str, tuple[str, int]],
    issues: list[WorkbookIssue],
    year: str,
    term: str,
) -> Optional[WorkbookSelectionInput]:
    class_name, student_no, name, submitted = cells
    if not student_no:
        issues.append(WorkbookIssue(sheet, row, None, submitted, "学生行缺少学号"))
        return None
    student = roster.get(student_no)
    if student is None:
        issues.append(WorkbookIssue(sheet, row, student_no, submitted, "学生不属于该导出班级名册"))
        return None
    if student_no in found:
        issues.append(WorkbookIssue(sheet, row, student_no, submitted, "学生在同一班级页重复出现"))
        return None
    found.add(student_no)
    if student_no in seen_global:
        previous_sheet, previous_row = seen_global[student_no]
        issues.append(WorkbookIssue(sheet, row, student_no, submitted, f"学生跨工作表重复，首次出现在 {previous_sheet} 第{previous_row}行"))
        return None
    seen_global[student_no] = (sheet, row)
    if class_name != student.class_name or name != student.name:
        issues.append(WorkbookIssue(sheet, row, student_no, submitted, "学生班级或姓名与导出名册不一致"))
    action = _selection_action(submitted, student.baseline_course)
    if action != "no_change" and submitted and submitted != UNSELECTED_CODE:
        course = course_by_code.get(submitted)
        if course is None:
            issues.append(WorkbookIssue(sheet, row, student_no, submitted, "课程代码不在导出目录中"))
        elif course.grade is not None and normalize_cell(course.grade) != normalize_cell(student.grade):
            issues.append(WorkbookIssue(
                sheet,
                row,
                student_no,
                submitted,
                f"课程 {submitted} 仅面向 {course.grade} 开设，不能分配给 {student.grade} 的学生",
            ))
    return WorkbookSelectionInput(
        sheet=sheet,
        row=row,
        year=year,
        term=term,
        grade=student.grade,
        class_name=student.class_name,
        student_no=student.student_no,
        name=student.name,
        baseline_course=student.baseline_course,
        submitted_course=submitted,
        action=action,
    )


def _append_missing_roster_issues(
    sheet: str, roster: Mapping[str, WorkbookStudent], found: set[str], issues: list[WorkbookIssue],
) -> None:
    for student_no in roster:
        if student_no not in found:
            issues.append(WorkbookIssue(sheet, None, student_no, None, "导出名册中的学生行缺失"))


def _parse_class_sheet(
    ws: Worksheet,
    sheet: str,
    roster: Mapping[str, WorkbookStudent],
    course_by_code: Mapping[str, WorkbookCourse],
    seen_global: dict[str, tuple[str, int]],
    issues: list[WorkbookIssue],
    year: str,
    term: str,
) -> list[WorkbookSelectionInput]:
    issues.extend(_validate_class_sheet_structure(ws, sheet))
    parsed_rows: list[WorkbookSelectionInput] = []
    found: set[str] = set()
    for row in range(2, ws.max_row + 1):
        cells = [normalize_cell(ws.cell(row=row, column=col).value) for col in range(1, 5)]
        if not any(cells):
            continue
        parsed = _parse_student_row(
            sheet=sheet, row=row, cells=cells, roster=roster,
            course_by_code=course_by_code, found=found, seen_global=seen_global,
            issues=issues, year=year, term=term,
        )
        if parsed is not None:
            parsed_rows.append(parsed)
    _append_missing_roster_issues(sheet, roster, found, issues)
    return parsed_rows


def _parse_class_sheets(
    wb,
    expected_sheets: set[str],
    roster_by_sheet: Mapping[str, Mapping[str, WorkbookStudent]],
    course_by_code: Mapping[str, WorkbookCourse],
    issues: list[WorkbookIssue],
    year: str,
    term: str,
) -> tuple[list[WorkbookSelectionInput], dict[tuple[str, str], WorkbookSelectionInput]]:
    parsed_rows: list[WorkbookSelectionInput] = []
    seen_global: dict[str, tuple[str, int]] = {}
    for sheet in sorted(expected_sheets):
        if sheet in wb.sheetnames:
            parsed_rows.extend(_parse_class_sheet(wb[sheet], sheet, roster_by_sheet[sheet], course_by_code, seen_global, issues, year, term))
    row_lookup = {(row.sheet, row.student_no): row for row in parsed_rows}
    return (parsed_rows, row_lookup)


def _final_course_code(
    student: WorkbookStudent, parsed: Optional[WorkbookSelectionInput], course_by_code: Mapping[str, WorkbookCourse],
) -> Optional[str]:
    if parsed is None or parsed.submitted_course is None:
        final_code = student.baseline_course
    elif parsed.submitted_course == UNSELECTED_CODE:
        final_code = None
    elif parsed.submitted_course in course_by_code:
        final_code = parsed.submitted_course
    else:
        final_code = None
    return None if final_code == UNSELECTED_CODE else final_code


def _build_candidate_occupancy(
    students: Sequence[WorkbookStudent],
    row_lookup: Mapping[tuple[str, str], WorkbookSelectionInput],
    course_by_code: Mapping[str, WorkbookCourse],
) -> Counter[tuple[str, str, str]]:
    occupancy: Counter[tuple[str, str, str]] = Counter()
    for student in students:
        parsed = row_lookup.get((student.sheet, student.student_no))
        final_code = _final_course_code(student, parsed, course_by_code)
        if final_code:
            occupancy[student.grade, student.class_name, final_code] += 1
    return occupancy


def _class_suggestions(
    students: Sequence[WorkbookStudent],
    courses: Sequence[WorkbookCourse],
    occupancy: Mapping[tuple[str, str, str], int],
) -> dict[tuple[str, str], tuple[WorkbookSuggestion, ...]]:
    class_keys = {(student.grade, student.class_name) for student in students}
    return {key: _suggestions_for_class(key, courses, occupancy) for key in class_keys}


def _attach_issue_suggestions(
    issues: Sequence[WorkbookIssue],
    students: Sequence[WorkbookStudent],
    class_suggestions: Mapping[tuple[str, str], Sequence[WorkbookSuggestion]],
) -> list[WorkbookIssue]:
    enhanced: list[WorkbookIssue] = []
    student_index = {(student.sheet, student.student_no): student for student in students}
    for issue in issues:
        student = student_index.get((issue.sheet, issue.student_no or ""))
        suggestions = class_suggestions.get((student.grade, student.class_name), ()) if student else ()
        enhanced.append(WorkbookIssue(issue.sheet, issue.row, issue.student_no, issue.course_code, issue.reason, issue.suggestions or suggestions))
    return enhanced


def _build_baseline_occupancy(students: Sequence[WorkbookStudent]) -> Counter[tuple[str, str, str]]:
    occupancy: Counter[tuple[str, str, str]] = Counter()
    for student in students:
        if student.baseline_course and student.baseline_course != UNSELECTED_CODE:
            occupancy[student.grade, student.class_name, student.baseline_course] += 1
    return occupancy


def _capacity_issue_rows(
    parsed_rows: Sequence[WorkbookSelectionInput], grade: str, class_name: str, code: str,
) -> Iterable[WorkbookSelectionInput]:
    return (parsed for parsed in parsed_rows if parsed.grade == grade and parsed.class_name == class_name and (parsed.submitted_course == code) and (parsed.baseline_course != code))


def _append_capacity_issues(
    issues: list[WorkbookIssue],
    parsed_rows: Sequence[WorkbookSelectionInput],
    course_by_code: Mapping[str, WorkbookCourse],
    occupancy: Mapping[tuple[str, str, str], int],
    baseline_occupancy: Mapping[tuple[str, str, str], int],
    class_suggestions: Mapping[tuple[str, str], Sequence[WorkbookSuggestion]],
) -> None:
    for (grade, class_name, code), count in sorted(occupancy.items()):
        course = course_by_code.get(code)
        if course is None or count <= course.quota:
            continue
        suggestions = class_suggestions.get((grade, class_name), ())
        for parsed in _capacity_issue_rows(parsed_rows, grade, class_name, code):
            issues.append(WorkbookIssue(
                parsed.sheet, parsed.row, parsed.student_no, code,
                f"本班候选最终人数 {count} 超过限额 {course.quota}；离线结果不预留名额",
                suggestions,
            ))


def _parse_open_workbook(
    wb, expected: Optional[WorkbookExpectation],
) -> tuple[ParsedCourseSelectionWorkbook, WorkbookExpectation]:
    version, year, term, baseline_id, scope_grade, scope_class, students, courses, issues = _read_metadata_contract(wb)
    issues.extend(_validate_expected_contract(
        version, year, term, scope_grade, scope_class, baseline_id, students, courses, expected,
    ))
    catalog = wb[CATALOG_SHEET] if CATALOG_SHEET in wb.sheetnames else None
    issues.extend(_validate_catalog(catalog, courses))
    expected_sheets = {student.sheet for student in students}
    issues.extend(_validate_workbook_sheet_set(wb, expected_sheets))
    roster_by_sheet = _build_roster_by_sheet(students, issues)
    course_by_code = {course.course_code: course for course in courses}
    parsed_rows, row_lookup = _parse_class_sheets(wb, expected_sheets, roster_by_sheet, course_by_code, issues, year, term)
    occupancy = _build_candidate_occupancy(students, row_lookup, course_by_code)
    suggestions = _class_suggestions(students, courses, occupancy)
    issues = _attach_issue_suggestions(issues, students, suggestions)
    _append_capacity_issues(issues, parsed_rows, course_by_code, occupancy, _build_baseline_occupancy(students), suggestions)
    if issues:
        raise WorkbookValidationError(issues)
    embedded = WorkbookExpectation(
        year=year,
        term=term,
        baseline_id=baseline_id,
        students=tuple(students),
        courses=tuple(courses),
        scope_grade=scope_grade,
        scope_class=scope_class,
        version=version,
    )
    parsed = ParsedCourseSelectionWorkbook(
        format=WORKBOOK_FORMAT,
        version=version,
        year=year,
        term=term,
        baseline_id=baseline_id,
        rows=tuple(parsed_rows),
        scope_grade=scope_grade,
        scope_class=scope_class,
    )
    return parsed, embedded


def parse_course_selection_workbook_with_expectation(
    content: bytes | BytesIO,
    *,
    expected: Optional[WorkbookExpectation] = None,
) -> tuple[ParsedCourseSelectionWorkbook, WorkbookExpectation]:
    """Single-pass parse returning both validated rows and embedded expectation."""
    raw_content = _workbook_bytes(content)
    validate_xlsx_archive_budget(raw_content)
    wb = _load_course_selection_workbook(raw_content)
    try:
        return _parse_open_workbook(wb, expected)
    finally:
        wb.close()


def parse_course_selection_workbook(
    content: bytes | BytesIO, *, expected: Optional[WorkbookExpectation] = None,
) -> ParsedCourseSelectionWorkbook:
    """Validate every actual class sheet and return a complete, DB-free input set."""
    parsed, _embedded = parse_course_selection_workbook_with_expectation(content, expected=expected)
    return parsed
