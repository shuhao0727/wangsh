"""Shared XLSX text-safety helpers for exports."""

from __future__ import annotations

from functools import partial
from io import BytesIO
import re
from typing import Any, Dict, Sequence
from zipfile import ZIP_DEFLATED, ZipFile

EXCEL_MAX_CELL_LENGTH = 32767
# XML 1.0 禁止的控制字符（保留 \t \n \r，剔除 0x00-0x08/0x0b-0x0c/0x0e-0x1f）
_ILLEGAL_XML_CONTROL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")


def sanitize_excel_text(value: Any, *, max_length: int = EXCEL_MAX_CELL_LENGTH) -> str:
    """移除 XML 1.0 非法控制字符并截断超过 Excel 单格上限的文本。"""
    if value is None:
        return ""
    text = _ILLEGAL_XML_CONTROL_RE.sub("", str(value))
    if max_length > 0 and len(text) > max_length:
        suffix = "…（已截断）"
        if max_length <= len(suffix):
            return text[:max_length]
        return text[: max_length - len(suffix)] + suffix
    return text


def _save_preserving_carriage_returns(original_save, target) -> None:
    """Rewrite raw CR as a character reference before XML readers normalize it."""
    with BytesIO() as raw:
        original_save(raw)
        with ZipFile(raw) as source, ZipFile(target, "w", compression=ZIP_DEFLATED) as destination:
            destination.comment = source.comment
            for member in source.infolist():
                data = source.read(member)
                if member.filename.startswith("xl/worksheets/") and member.filename.endswith(".xml"):
                    data = data.replace(b"\r", b"&#13;")
                destination.writestr(member, data, compress_type=ZIP_DEFLATED)


def force_text_cells(ws) -> None:
    """Make every string cell literal before saving as XLSX.

    openpyxl infers formulas (and Excel errors) from some string values. An
    explicit string type, not just a text number format or prefix blacklist,
    prevents those values from becoming executable worksheet cells. Keep the
    original value, including whitespace and leading zeros; numeric counts,
    blank cells, styles and application-owned data validations are untouched.
    Exports for this project do not intentionally contain cell formulas.
    """
    has_carriage_return = False
    for row in ws.iter_rows():
        for cell in row:
            if isinstance(cell.value, str):
                cell.value = sanitize_excel_text(cell.value)
                cell.data_type = "s"
                cell.number_format = "@"
                has_carriage_return |= "\r" in cell.value

    wb = ws.parent
    if has_carriage_return and not getattr(wb, "_excel_cr_safe_save", False):
        wb.save = partial(_save_preserving_carriage_returns, wb.save)
        wb._excel_cr_safe_save = True


def force_text_workbook(wb) -> None:
    """Finalize all sheets after a workbook has been populated."""
    for ws in wb.worksheets:
        force_text_cells(ws)


def fmt_excel_time(value: Any) -> str:
    """Format a datetime or string timestamp for readable Excel display."""
    if value is None:
        return ""
    if hasattr(value, "isoformat"):
        s = value.isoformat(sep=" ", timespec="microseconds")
    else:
        s = str(value)
    return s.replace("T", " ").replace("Z", "").replace("+00:00", "")


def create_styled_workbook(
    sheet_title: str,
    headers: Sequence[str],
    col_widths: Sequence[int] | Dict[str, int],
    *,
    freeze_panes: str = "A2",
):
    """Create a styled Workbook + active sheet with formatted headers and column widths."""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill

    wb = Workbook()
    ws = wb.active
    ws.title = sheet_title

    header_fill = PatternFill(start_color="F2F2F2", end_color="F2F2F2", fill_type="solid")
    header_font = Font(bold=True)
    header_alignment = Alignment(vertical="center", horizontal="center", wrap_text=True)

    ws.append(list(headers))
    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = header_alignment

    ws.freeze_panes = freeze_panes
    if isinstance(col_widths, dict):
        for col_letter, width in col_widths.items():
            ws.column_dimensions[col_letter].width = width
    else:
        for idx, width in enumerate(col_widths, start=1):
            ws.column_dimensions[ws.cell(row=1, column=idx).column_letter].width = width
    return wb, ws


def merge_column_range(ws, start_row: int, end_row: int, *, min_col: int, max_col: int) -> None:
    """Vertically merge cells across [min_col, max_col] when a group spans multiple rows."""
    if end_row <= start_row:
        return
    for col_idx in range(min_col, max_col + 1):
        ws.merge_cells(
            start_row=start_row,
            start_column=col_idx,
            end_row=end_row,
            end_column=col_idx,
        )


def finalize_safe_workbook_bytes(wb) -> bytes:
    """Enforce literal-text cell safety and serialize an openpyxl Workbook to bytes."""
    force_text_workbook(wb)
    buffer = BytesIO()
    wb.save(buffer)
    buffer.seek(0)
    return buffer.getvalue()
