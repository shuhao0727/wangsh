"""版本化 XBK 选课工作簿元数据读写与基线摘要计算（支持 v1 / v2）。"""

from __future__ import annotations

from hashlib import sha256
import json
from typing import Iterable, Optional, Sequence

from openpyxl.worksheet.worksheet import Worksheet

from app.services.xbk.workbook_types import (
    METADATA_SHEET,
    SUPPORTED_WORKBOOK_VERSIONS,
    WORKBOOK_FORMAT,
    WORKBOOK_VERSION,
    WorkbookCourse,
    WorkbookExpectation,
    WorkbookIssue,
    WorkbookStudent,
    normalize_cell,
)


def _manifest_payload(
    year: str,
    term: str,
    students: Iterable[WorkbookStudent],
    courses: Iterable[WorkbookCourse],
    *,
    version: str = WORKBOOK_VERSION,
    scope_grade: Optional[str] = None,
    scope_class: Optional[str] = None,
) -> dict:
    student_items = [
        {
            "sheet": item.sheet,
            "grade": item.grade,
            "class_name": item.class_name,
            "student_no": item.student_no,
            "name": item.name,
            "baseline_course": item.baseline_course,
        }
        for item in students
    ]
    if version == "1":
        return {
            "format": WORKBOOK_FORMAT,
            "version": "1",
            "year": year,
            "term": term,
            "students": student_items,
            "courses": [
                {
                    "course_code": item.course_code,
                    "course_name": item.course_name,
                    "quota": item.quota,
                }
                for item in courses
            ],
        }
    return {
        "format": WORKBOOK_FORMAT,
        "version": version,
        "year": year,
        "term": term,
        "scope_grade": scope_grade,
        "scope_class": scope_class,
        "students": student_items,
        "courses": [
            {
                "course_code": item.course_code,
                "course_name": item.course_name,
                "quota": item.quota,
                "grade": item.grade,
            }
            for item in courses
        ],
    }


def compute_baseline_id(
    year: str,
    term: str,
    students: Iterable[WorkbookStudent],
    courses: Iterable[WorkbookCourse],
    *,
    version: str = WORKBOOK_VERSION,
    scope_grade: Optional[str] = None,
    scope_class: Optional[str] = None,
) -> str:
    payload = json.dumps(
        _manifest_payload(
            year,
            term,
            students,
            courses,
            version=version,
            scope_grade=scope_grade,
            scope_class=scope_class,
        ),
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    return sha256(payload).hexdigest()


def write_metadata_sheet(
    ws: Worksheet,
    *,
    year: str,
    term: str,
    students: Sequence[WorkbookStudent],
    courses: Sequence[WorkbookCourse],
    scope_grade: Optional[str] = None,
    scope_class: Optional[str] = None,
) -> str:
    """Write a row-oriented manifest keeping fixed header coordinates across v1/v2."""
    baseline_id = compute_baseline_id(
        year,
        term,
        students,
        courses,
        version=WORKBOOK_VERSION,
        scope_grade=scope_grade,
        scope_class=scope_class,
    )
    ws.append(["格式", WORKBOOK_FORMAT])
    ws.append(["版本", WORKBOOK_VERSION])
    ws.append(["学年", year])
    ws.append(["学期", term])
    ws.append(["导出基线", baseline_id])
    ws.append(["筛选范围", scope_grade, scope_class] if (scope_grade or scope_class) else [])
    ws.append(["类型", "工作表", "年级", "班级", "学号/课程代码", "姓名/课程名称", "基线课程", "限额"])
    for student in students:
        ws.append([
            "学生",
            student.sheet,
            student.grade,
            student.class_name,
            student.student_no,
            student.name,
            student.baseline_course,
            None,
        ])
    for course in courses:
        ws.append([
            "课程",
            None,
            course.grade,
            None,
            course.course_code,
            course.course_name,
            None,
            course.quota,
        ])
    return baseline_id


def _metadata_issue(reason: str, row: Optional[int] = None) -> WorkbookIssue:
    return WorkbookIssue(METADATA_SHEET, row, None, None, reason)


def _snapshot_metadata_rows(ws: Worksheet) -> list[list[object]]:
    if not ws.max_row:
        return []
    return [
        [cell.value for cell in row]
        for row in ws.iter_rows(min_row=1, max_row=ws.max_row, max_col=8, values_only=False)
    ]


def _snapshot_cell(rows: list[list[object]], row: int, column: int) -> object:
    row_index = row - 1
    column_index = column - 1
    if row_index < 0 or row_index >= len(rows):
        return None
    values = rows[row_index]
    if column_index < 0 or column_index >= len(values):
        return None
    return values[column_index]


def _read_metadata_identity(
    rows: list[list[object]], issues: list[WorkbookIssue],
) -> tuple[str, str, str, str, Optional[str], Optional[str]]:
    keys = {
        normalize_cell(_snapshot_cell(rows, row, 1)): normalize_cell(_snapshot_cell(rows, row, 2))
        for row in range(1, 6)
    }
    if keys.get("格式") != WORKBOOK_FORMAT:
        issues.append(_metadata_issue("工作簿格式标识无效", 1))
    version = keys.get("版本") or ""
    if version not in SUPPORTED_WORKBOOK_VERSIONS:
        issues.append(_metadata_issue("工作簿版本不受支持", 2))
    year = keys.get("学年") or ""
    term = keys.get("学期") or ""
    baseline_id = keys.get("导出基线") or ""
    for value, reason, row in ((year, "缺少导出学年", 3), (term, "缺少导出学期", 4), (baseline_id, "缺少导出基线", 5)):
        if not value:
            issues.append(_metadata_issue(reason, row))
    scope_grade = scope_class = None
    if normalize_cell(_snapshot_cell(rows, 6, 1)) == "筛选范围":
        scope_grade = normalize_cell(_snapshot_cell(rows, 6, 2))
        scope_class = normalize_cell(_snapshot_cell(rows, 6, 3))
    return (version, year, term, baseline_id, scope_grade, scope_class)


def _validate_metadata_header(rows: list[list[object]], issues: list[WorkbookIssue]) -> None:
    expected_header = ["类型", "工作表", "年级", "班级", "学号/课程代码", "姓名/课程名称", "基线课程", "限额"]
    actual_header = [normalize_cell(_snapshot_cell(rows, 7, col)) for col in range(1, 9)]
    if actual_header != expected_header:
        issues.append(_metadata_issue("工作簿元数据表头已被修改", 7))


def _read_metadata_student(
    rows: list[list[object]], row: int, issues: list[WorkbookIssue],
) -> Optional[WorkbookStudent]:
    values = [normalize_cell(_snapshot_cell(rows, row, col)) for col in range(2, 8)]
    sheet, grade, class_name, student_no, name, baseline_course = values
    if not all((sheet, grade, class_name, student_no, name)):
        issues.append(_metadata_issue("学生基线信息不完整", row))
        return None
    return WorkbookStudent(sheet, grade, class_name, student_no, name, baseline_course)


def _parse_metadata_quota(value: object) -> Optional[int]:
    try:
        quota = int(value)
    except (TypeError, ValueError):
        return None
    if quota < 0 or quota != value:
        return None
    return quota


def _read_metadata_course(
    rows: list[list[object]], row: int, version: str, issues: list[WorkbookIssue],
) -> Optional[WorkbookCourse]:
    course_grade = normalize_cell(_snapshot_cell(rows, row, 3)) if version != "1" else None
    code = normalize_cell(_snapshot_cell(rows, row, 5))
    name = normalize_cell(_snapshot_cell(rows, row, 6))
    quota = _parse_metadata_quota(_snapshot_cell(rows, row, 8))
    if quota is None:
        issues.append(_metadata_issue("课程限额无效", row))
    elif not code or not name:
        issues.append(_metadata_issue("课程基线信息不完整", row))
    else:
        return WorkbookCourse(code, name, quota, course_grade)
    return None


def _read_metadata_records(
    rows: list[list[object]], version: str, issues: list[WorkbookIssue],
) -> tuple[list[WorkbookStudent], list[WorkbookCourse]]:
    students: list[WorkbookStudent] = []
    courses: list[WorkbookCourse] = []
    for row in range(8, len(rows) + 1):
        kind = normalize_cell(_snapshot_cell(rows, row, 1))
        if not kind:
            continue
        if kind == "学生":
            student = _read_metadata_student(rows, row, issues)
            if student is not None:
                students.append(student)
        elif kind == "课程":
            course = _read_metadata_course(rows, row, version, issues)
            if course is not None:
                courses.append(course)
        else:
            issues.append(_metadata_issue("工作簿元数据包含未知记录类型", row))
    return (students, courses)


def read_validated_metadata(
    wb,
) -> tuple[str, str, str, str, Optional[str], Optional[str], list[WorkbookStudent], list[WorkbookCourse], list[WorkbookIssue]]:
    if METADATA_SHEET not in wb.sheetnames:
        raise ValueError("missing_metadata_sheet")
    metadata_ws = wb[METADATA_SHEET]
    issues: list[WorkbookIssue] = []
    rows = _snapshot_metadata_rows(metadata_ws)
    version, year, term, baseline_id, scope_grade, scope_class = _read_metadata_identity(rows, issues)
    _validate_metadata_header(rows, issues)
    students, courses = _read_metadata_records(rows, version, issues)
    if metadata_ws.sheet_state != "veryHidden":
        issues.append(_metadata_issue("工作簿元数据保护状态已被修改"))
    computed = (
        compute_baseline_id(
            year,
            term,
            students,
            courses,
            version=version,
            scope_grade=scope_grade,
            scope_class=scope_class,
        )
        if year and term and version in SUPPORTED_WORKBOOK_VERSIONS
        else ""
    )
    if baseline_id and baseline_id != computed:
        issues.append(_metadata_issue("导出基线校验失败，工作簿结构或名册已被修改", 5))
    return (version, year, term, baseline_id, scope_grade, scope_class, students, courses, issues)
