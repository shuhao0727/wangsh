from __future__ import annotations

import re
from typing import Optional

from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from app.utils.excel_safety import (
    _save_preserving_carriage_returns,
    force_text_cells,
    force_text_workbook,
)


THIN_SIDE = Side(style="thin", color="D9D9D9")
THIN_BORDER = Border(left=THIN_SIDE, right=THIN_SIDE, top=THIN_SIDE, bottom=THIN_SIDE)


def is_sqlite_session(db: object) -> bool:
    """Detect SQLite sessions while leaving mock/capture DBs on PostgreSQL dialect."""
    session_obj = getattr(db, "session", db)
    get_bind = getattr(session_obj, "get_bind", None)
    bind = None
    if callable(get_bind):
        try:
            bind = get_bind()
        except Exception:
            bind = None
    if bind is None:
        bind = getattr(session_obj, "bind", None)
    return getattr(getattr(bind, "dialect", None), "name", None) == "sqlite"


def cn_len(value: object) -> int:
    if value is None:
        return 0
    s = str(value)
    n = 0
    for ch in s:
        n += 2 if ord(ch) > 127 else 1
    return n


def calc_wrapped_row_height(
    values_and_widths: list[tuple[object, float]],
    *,
    base_height: int = 20,
    line_height: int = 17,
    max_height: int = 96,
) -> int:
    """按 CJK 双倍视觉宽度估算多行文本自适应行高。"""
    max_lines = 1
    for val, col_width in values_and_widths:
        if val is None:
            continue
        text = str(val).strip()
        if not text:
            continue
        effective_width = max(6.0, float(col_width) - 2.0)
        lines = 0
        for part in text.splitlines() or [text]:
            part_len = max(1, cn_len(part))
            lines += max(1, (part_len + int(effective_width) - 1) // int(effective_width))
        max_lines = max(max_lines, lines)
    return min(max(base_height, max_lines * line_height + 4), max_height)


def format_grade_class_label(grade: Optional[str], class_name: Optional[str]) -> str:
    """拼接年级与班级显示标签，避免“高一高一1班”重复前缀。"""
    raw_g = "" if grade is None else str(grade)
    raw_cls = "" if class_name is None else str(class_name)
    g = raw_g.strip()
    cls = raw_cls.strip()
    if g and cls:
        if cls != g and cls.startswith(g):
            return raw_cls
        return f"{raw_g}{raw_cls}"
    return raw_cls or raw_g


def _merged_span_coords(ws) -> set[tuple[int, int]]:
    """收集跨列合并单元格坐标，避免单列自动宽度被标题横幅撑爆。"""
    coords: set[tuple[int, int]] = set()
    if not ws.merged_cells:
        return coords
    for merged in ws.merged_cells.ranges:
        if merged.max_col > merged.min_col:
            for r in range(merged.min_row, merged.max_row + 1):
                for c in range(merged.min_col, merged.max_col + 1):
                    coords.add((r, c))
    return coords


def auto_adjust_column_width(ws, min_width: int = 10, max_width: int = 48, sample_rows: int = 300) -> None:
    max_row = ws.max_row
    max_col = ws.max_column
    if max_row < 1 or max_col < 1:
        return
    skip_coords = _merged_span_coords(ws)
    for col in range(1, max_col + 1):
        max_len = 0
        for row in range(1, min(max_row, sample_rows) + 1):
            if (row, col) in skip_coords:
                continue
            v = ws.cell(row=row, column=col).value
            if v is None:
                continue
            max_len = max(max_len, cn_len(v))
        width = min(max(int(max_len * 1.1) + 2, min_width), max_width)
        ws.column_dimensions[get_column_letter(col)].width = width


def apply_table_style(
    ws,
    header_row: int,
    start_row: int,
    end_row: int,
    start_col: int,
    end_col: int,
    header_fill_color: str = "CCE5FF",
    zebra_fill_color: str = "F5F5F5",
) -> None:
    header_fill = PatternFill(start_color=header_fill_color, end_color=header_fill_color, fill_type="solid")
    header_font = Font(bold=True, size=11, color="000000")
    header_align = Alignment(horizontal="center", vertical="center", wrap_text=True)
    body_align = Alignment(horizontal="center", vertical="center", wrap_text=True)
    zebra_fill = PatternFill(start_color=zebra_fill_color, end_color=zebra_fill_color, fill_type="solid")
    white_fill = PatternFill(start_color="FFFFFF", end_color="FFFFFF", fill_type="solid")

    for col in range(start_col, end_col + 1):
        c = ws.cell(row=header_row, column=col)
        c.fill = header_fill
        c.font = header_font
        c.border = THIN_BORDER
        c.alignment = header_align

    for r in range(start_row, end_row + 1):
        fill = zebra_fill if r % 2 == 0 else white_fill
        for col in range(start_col, end_col + 1):
            c = ws.cell(row=r, column=col)
            c.border = THIN_BORDER
            c.alignment = body_align
            c.fill = fill


def safe_sheet_name(name: str) -> str:
    s = re.sub(r"[\x00-\x1f]+", "", str(name or ""))
    for ch in ("/", "\\", ":", "*", "?"):
        s = s.replace(ch, " ")
    s = s.replace("[", "(").replace("]", ")")
    s = s.strip(" '")[:31].strip(" '")
    if not s:
        return "Sheet"
    if s.lower() == "history":
        return "History_表"
    return s


def unique_sheet_name(label: str, used: set[str]) -> str:
    """按 safe_sheet_name 生成大小写不敏感的不重名工作表名，重名时追加 _2、_3 后缀。

    Excel 工作表名不区分大小写且限长 31 字符，追加后缀时先截断并修剪末尾单引号再拼接。
    """
    base = safe_sheet_name(label)
    used_lower = {u.lower() for u in used}
    candidate = base
    suffix = 2
    while candidate.lower() in used_lower:
        marker = f"_{suffix}"
        prefix = base[: 31 - len(marker)].rstrip(" '")
        candidate = f"{prefix or 'Sheet'}{marker}"
        suffix += 1
    used.add(candidate)
    return candidate


def class_sort_key(name: str):
    s = (name or "").strip()
    if not s:
        return (9, "", 9999, s)
    m = re.match(r"^(高一|高二|高三|初一|初二|初三)\s*[\(（]?(\d+)[\)）]?\s*班?$", s)
    if m:
        grade = m.group(1)
        num = int(m.group(2))
        grade_order = {"初一": 1, "初二": 2, "初三": 3, "高一": 4, "高二": 5, "高三": 6}.get(grade, 9)
        return (0, grade_order, num, s)
    m2 = re.search(r"(\d+)", s)
    if m2:
        return (1, s[: m2.start()], int(m2.group(1)), s)
    return (2, s, 9999, s)
