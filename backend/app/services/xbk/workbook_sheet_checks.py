"""R3 选课工作簿工作表结构、保护状态与课程目录校验辅助。"""

from __future__ import annotations

from typing import Mapping, Optional, Sequence

from openpyxl.worksheet.worksheet import Worksheet

from app.services.xbk.workbook_types import (
    CATALOG_SHEET,
    INSTRUCTION,
    METADATA_SHEET,
    WorkbookCourse,
    WorkbookIssue,
    normalize_cell,
)


def _check_catalog_row(
    row: int,
    code: str,
    name: Optional[str],
    quota_value: object,
    expected: Mapping[str, WorkbookCourse],
    seen: set[str],
    issues: list[WorkbookIssue],
) -> None:
    course = expected.get(code)
    if course is None:
        issues.append(WorkbookIssue(CATALOG_SHEET, row, None, code, "课程目录包含未知课程"))
        return
    if code in seen:
        issues.append(WorkbookIssue(CATALOG_SHEET, row, None, code, "课程目录包含重复课程"))
        return
    seen.add(code)
    try:
        quota = int(quota_value)
    except (TypeError, ValueError):
        quota = -1
    if name != course.course_name or quota != course.quota:
        issues.append(WorkbookIssue(CATALOG_SHEET, row, None, code, "课程目录与导出基线不一致"))


def validate_catalog(ws: Optional[Worksheet], courses: Sequence[WorkbookCourse]) -> list[WorkbookIssue]:
    if ws is None:
        return [WorkbookIssue(CATALOG_SHEET, None, None, None, "缺少课程目录工作表")]
    issues: list[WorkbookIssue] = []
    if not ws.protection.sheet:
        issues.append(WorkbookIssue(CATALOG_SHEET, None, None, None, "课程目录保护已被移除"))
    expected_header = ["课程代码", "课程名称", "课程负责人", "各班限报人数", "上课地点"]
    actual_header = [normalize_cell(ws.cell(row=2, column=col).value) for col in range(1, 6)]
    if actual_header != expected_header:
        issues.append(WorkbookIssue(CATALOG_SHEET, 2, None, None, "课程目录表头已被修改"))
    expected = {course.course_code: course for course in courses}
    seen: set[str] = set()
    for row in range(3, ws.max_row + 1):
        code = normalize_cell(ws.cell(row=row, column=1).value)
        if code:
            _check_catalog_row(
                row,
                code,
                normalize_cell(ws.cell(row=row, column=2).value),
                ws.cell(row=row, column=4).value,
                expected,
                seen,
                issues,
            )
    for code in sorted(set(expected) - seen):
        issues.append(WorkbookIssue(CATALOG_SHEET, None, None, code, "课程目录缺少导出课程"))
    return issues


def validate_workbook_sheet_set(wb, expected_sheets: set[str]) -> list[WorkbookIssue]:
    issues: list[WorkbookIssue] = []
    allowed_sheets = expected_sheets | {CATALOG_SHEET, METADATA_SHEET}
    for name in wb.sheetnames:
        if name not in allowed_sheets:
            issues.append(WorkbookIssue(name, None, None, None, "包含未知或复制的工作表"))
    for name in sorted(expected_sheets - set(wb.sheetnames)):
        issues.append(WorkbookIssue(name, None, None, None, "缺少导出的班级工作表"))
    return issues


def validate_class_sheet_structure(ws: Worksheet, sheet: str) -> list[WorkbookIssue]:
    issues: list[WorkbookIssue] = []
    if ws.sheet_state != "visible":
        issues.append(WorkbookIssue(sheet, None, None, None, "班级工作表被隐藏"))
    if not ws.protection.sheet:
        issues.append(WorkbookIssue(sheet, None, None, None, "班级工作表保护已被移除"))
    header = [normalize_cell(ws.cell(row=1, column=col).value) for col in range(1, 5)]
    if header != ["班级", "学号", "姓名", "课程代码"]:
        issues.append(WorkbookIssue(sheet, 1, None, None, "班级工作表表头已被修改"))
    if normalize_cell(ws.cell(row=1, column=6).value) != INSTRUCTION:
        issues.append(WorkbookIssue(sheet, 1, None, None, "填写说明已被修改"))
    summary_header = [normalize_cell(ws.cell(row=2, column=col).value) for col in range(6, 11)]
    if summary_header != ["课程代码", "课程名称", "本班限额", "已选", "剩余"]:
        issues.append(WorkbookIssue(sheet, 2, None, None, "本班剩余名额表头已被修改"))
    return issues
