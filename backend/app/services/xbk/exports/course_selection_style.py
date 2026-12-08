"""学生选课工作簿导出表格的样式、列宽、工作表保护与数据有效性规则。"""

from __future__ import annotations

from typing import List, Optional

from openpyxl.styles import Alignment, Font, Protection
from openpyxl.worksheet.datavalidation import DataValidation

from app.core.config import settings


def _sheet_protection_password() -> str:
    # Excel worksheet protection is an editing guard, not file encryption.
    return settings.XBK_EXPORT_SHEET_PASSWORD


def _cn_len(value: object) -> int:
    if value is None:
        return 0
    n = 0
    for ch in str(value):
        n += 2 if ord(ch) > 127 else 1
    return n


def _clamp(v: int, mn: int, mx: int) -> int:
    return max(mn, min(mx, v))


def _set_course_code_validation(
    ws,
    column_letter: str,
    valid_course_codes: List[str],
    catalog_sheet_name: str,
    end_row: int,
    *,
    eligible_count: Optional[int] = None,
) -> None:
    """整列仅挂 1 条 DataValidation 规则（D2:D{end_row}），避免逐行膨胀 XML。"""
    if end_row < 2:
        return
    ref = f"{column_letter}2"
    sqref = ref if end_row == 2 else f"{column_letter}2:{column_letter}{end_row}"
    total_catalog = len(valid_course_codes)
    eligible = total_catalog if eligible_count is None else eligible_count
    if eligible <= 0 or total_catalog <= 0:
        formula = f'=OR({ref}="",{ref}="未选")'
    else:
        summary_range = f"$F$3:$H${eligible + 2}"
        quota_check = (
            f'COUNTIF(${column_letter}$2:${column_letter}${end_row},{ref})'
            f'<=VLOOKUP({ref}&"",{summary_range},3,0)'
        )
        formula = f'=IF(OR({ref}="",{ref}="未选"),TRUE,IFERROR({quota_check},FALSE))'
    dv = DataValidation(
        type="custom",
        formula1=formula,
        allow_blank=True,
        showErrorMessage=True,
        errorTitle="错误",
        error="只能输入本年级有效的课程代码，并且数量不能超过限制",
    )
    ws.add_data_validation(dv)
    dv.add(sqref)


def _lock_sheet(
    ws,
    unlock_header: Optional[str] = None,
    unlock_ranges: Optional[List[str]] = None,
) -> None:
    ws.protection.sheet = True
    ws.protection.set_password(_sheet_protection_password())
    for row in ws.iter_rows():
        for cell in row:
            cell.protection = Protection(locked=True)
    if unlock_header:
        for col in range(1, ws.max_column + 1):
            if ws.cell(row=1, column=col).value == unlock_header:
                for r in range(2, ws.max_row + 1):
                    ws.cell(row=r, column=col).protection = Protection(locked=False)
    if unlock_ranges:
        for rng in unlock_ranges:
            for row in ws[rng]:
                for cell in row:
                    cell.protection = Protection(locked=False)


def _adjust_catalog_dimensions(ws) -> None:
    col_specs = [
        ("A", 1, "课程代码", 10, 14),
        ("B", 2, "课程名称", 20, 44),
        ("C", 3, "课程负责人", 12, 22),
        ("D", 4, "各班限报人数", 10, 14),
        ("E", 5, "上课地点", 16, 46),
    ]
    for letter, idx, title, min_w, max_w in col_specs:
        max_len = _cn_len(title)
        for r in range(2, min(ws.max_row, 300) + 1):
            v = ws.cell(row=r, column=idx).value
            if v is not None:
                max_len = max(max_len, _cn_len(v))
        ws.column_dimensions[letter].width = _clamp(int(max_len * 0.9) + 2, min_w, max_w)

    ws.row_dimensions[1].height = 26
    ws.row_dimensions[2].height = 20
    for r in range(3, ws.max_row + 1):
        max_lines = 1
        for letter, idx, _, _, _ in col_specs:
            v = ws.cell(row=r, column=idx).value
            text = str(v).strip() if v is not None else ""
            if not text:
                continue
            width = ws.column_dimensions[letter].width or 10
            per_line = max(6, int(width * 1.1))
            wrapped = max(text.count("\n") + 1, (_cn_len(text) + per_line - 1) // per_line)
            max_lines = max(max_lines, wrapped)
        ws.row_dimensions[r].height = min(18 * max_lines, 72)
