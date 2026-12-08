from __future__ import annotations

import re
from io import BytesIO
from typing import Dict, List, Optional, Tuple

from openpyxl import Workbook
from openpyxl.cell.cell import MergedCell
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from sqlalchemy import Numeric, and_, case, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.api.endpoints.xbk._common import UNSELECTED_COURSE_CODES
from app.core.config import settings
from app.utils.academic_year import split_academic_year
from app.models import XbkCourse, XbkSelection, XbkStudent
from app.services.xbk.exports.common import (
    calc_wrapped_row_height,
    class_sort_key,
    cn_len,
    force_text_cells,
    format_grade_class_label,
    is_sqlite_session,
    unique_sheet_name,
)


def _title_year_range(year: str, year_start: Optional[int], year_end: Optional[int]) -> Tuple[int, int]:
    academic_start, academic_end = split_academic_year(year)
    ys = year_start if year_start is not None else academic_start
    ye = year_end if year_end is not None else academic_end
    return ys, ye


def _format_grade_class(grade_filter: Optional[str], cls: Optional[str]) -> str:
    s = str(cls or "").strip()
    g = str(grade_filter or "").strip()
    if not s:
        return f"{g or '年级'} 班"

    m = re.match(r"^(高一|高二|高三|初一|初二|初三)\s*[\(（]?(\d+)[\)）]?\s*班?$", s)
    if m:
        resolved_grade = g or m.group(1)
        return f"{resolved_grade} ({m.group(2)})班"

    m_plain = re.match(r"^[\(（]?(\d+)[\)）]?\s*班?$", s)
    if m_plain:
        return f"{g or '年级'} ({m_plain.group(1)})班"

    return format_grade_class_label(g, s)


def _apply_distribution_style(ws) -> None:
    thin_border = Border(
        left=Side(style="thin"),
        right=Side(style="thin"),
        top=Side(style="thin"),
        bottom=Side(style="thin"),
    )
    header_fill = PatternFill(start_color="CCE5FF", end_color="CCE5FF", fill_type="solid")
    alternate_fill = PatternFill(start_color="F5F5F5", end_color="F5F5F5", fill_type="solid")

    for row in ws.iter_rows():
        for cell in row:
            if isinstance(cell, MergedCell):
                continue
            cell.border = thin_border
            cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
            if cell.row == 2:
                cell.fill = header_fill
                cell.font = Font(bold=True, size=11)
            elif cell.row >= 3:
                if cell.row % 2 == 0:
                    cell.fill = alternate_fill


def _apply_merged_cell_borders(ws) -> None:
    thin_border = Border(
        left=Side(style="thin"),
        right=Side(style="thin"),
        top=Side(style="thin"),
        bottom=Side(style="thin"),
    )
    if not ws.merged_cells:
        return
    for merged_range in list(ws.merged_cells.ranges):
        min_row = merged_range.min_row
        max_row = merged_range.max_row
        min_col = merged_range.min_col
        max_col = merged_range.max_col
        for col in range(min_col, max_col + 1):
            ws.cell(row=min_row, column=col).border = thin_border
            ws.cell(row=max_row, column=col).border = thin_border
        for row in range(min_row, max_row + 1):
            ws.cell(row=row, column=min_col).border = thin_border
            ws.cell(row=row, column=max_col).border = thin_border
        ws.cell(row=min_row, column=min_col).border = thin_border
        ws.cell(row=min_row, column=max_col).border = thin_border
        ws.cell(row=max_row, column=min_col).border = thin_border
        ws.cell(row=max_row, column=max_col).border = thin_border


def _adjust_column_widths(ws) -> None:
    recommended_widths = {"A": 10, "B": 25, "C": 15, "D": 18, "E": 12}
    max_widths = {"A": 14, "B": 36, "C": 22, "D": 28, "E": 18}
    for letter, col_idx in zip(["A", "B", "C", "D", "E"], range(1, 6)):
        recommended_width = recommended_widths[letter]
        max_width = max_widths[letter]
        max_content_len = 0
        for row in range(2, ws.max_row + 1):
            v = ws.cell(row=row, column=col_idx).value
            if v is None:
                continue
            max_content_len = max(max_content_len, cn_len(v))
        content_based = max_content_len + 3
        ws.column_dimensions[letter].width = max(recommended_width, min(content_based, max_width))


def _adjust_row_heights(ws) -> None:
    if ws.max_row >= 1:
        ws.row_dimensions[1].height = 35
    if ws.max_row >= 2:
        ws.row_dimensions[2].height = 25
    col_widths = [
        float(ws.column_dimensions[letter].width or 12)
        for letter in ("A", "B", "C", "D", "E")
    ]
    for row in range(3, ws.max_row + 1):
        pairs = [
            (ws.cell(row=row, column=col).value, col_widths[col - 1])
            for col in range(1, min(ws.max_column, 5) + 1)
        ]
        ws.row_dimensions[row].height = calc_wrapped_row_height(
            pairs, base_height=20, line_height=17, max_height=72,
        )


def _set_page_settings(ws) -> None:
    ws.page_setup.orientation = "landscape"
    ws.page_setup.paperSize = 9
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.page_margins.left = 0.3
    ws.page_margins.right = 0.3
    ws.page_margins.top = 0.5
    ws.page_margins.bottom = 0.5
    ws.page_margins.header = 0.2
    ws.page_margins.footer = 0.2
    ws.print_options.gridLines = True
    ws.print_options.horizontalCentered = True
    ws.print_title_rows = "1:2"
    ws.sheet_properties.pageSetUpPr.fitToPage = True


async def build_class_distribution_xlsx(
    db: AsyncSession,
    year: str,
    term: str,
    grade: Optional[str],
    class_name: Optional[str],
    year_start: Optional[int],
    year_end: Optional[int],
) -> BytesIO:
    ys, ye = _title_year_range(year, year_start, year_end)

    use_sqlite = is_sqlite_session(db)
    order_clauses: list = [XbkStudent.class_name.asc()]
    if not use_sqlite:
        numeric_course_code = case(
            (XbkSelection.course_code.op("~")("^[0-9]+$"), cast(XbkSelection.course_code, Numeric(50, 0))),
            else_=None,
        )
        order_clauses.append(numeric_course_code.asc().nulls_last())
    order_clauses.extend([XbkSelection.course_code.asc(), XbkStudent.student_no.asc()])
    stmt = (
        select(
            XbkStudent.grade.label("grade"),
            XbkStudent.class_name.label("class_name"),
            XbkStudent.student_no.label("student_no"),
            XbkStudent.name.label("student_name"),
            XbkSelection.course_code.label("course_code"),
            XbkCourse.course_name.label("course_name"),
            XbkCourse.teacher.label("teacher"),
            XbkCourse.location.label("location"),
        )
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
        .outerjoin(
            XbkCourse,
            and_(
                XbkCourse.is_deleted.is_(False),
                XbkCourse.year == XbkSelection.year,
                XbkCourse.term == XbkSelection.term,
                XbkCourse.course_code == XbkSelection.course_code,
            ),
        )
        .where(
            XbkSelection.is_deleted.is_(False),
            XbkSelection.year == year,
            XbkSelection.term == term,
            XbkSelection.course_code.notin_(UNSELECTED_COURSE_CODES),
        )
        .order_by(*order_clauses)
    )
    if grade:
        stmt = stmt.where(XbkStudent.grade == grade)
    if class_name:
        stmt = stmt.where(XbkStudent.class_name == class_name)
    rows = (await db.execute(stmt)).all()
    # 以下是纯 CPU 的 openpyxl 构建与保存，放进线程池避免阻塞事件循环
    return await run_in_threadpool(
        _build_class_distribution_workbook,
        rows, year, term, grade, ys, ye,
    )


def _build_class_distribution_workbook(rows, year, term, grade, ys, ye) -> BytesIO:
    """同步构建分发表工作簿（由 build_class_distribution_xlsx 放进线程池调用）。"""
    grouped: Dict[tuple[str, str], List[dict]] = {}
    for r in rows:
        key = (str(r.grade or ""), str(r.class_name or "未知班级"))
        grouped.setdefault(key, []).append(
            {
                "course_code": r.course_code,
                "course_name": r.course_name,
                "teacher": r.teacher,
                "location": r.location,
                "student_name": r.student_name,
            }
        )

    def _course_code_key(v: object):
        s = "" if v is None else str(v).strip()
        if s.isdigit():
            return (0, int(s), s)
        return (1, s, s)

    wb = Workbook()
    wb.remove(wb.active)
    used_sheets: set[str] = set()

    grade_order = {"高一": 0, "高二": 1, "高三": 2}
    for row_grade, cls in sorted(
        grouped,
        key=lambda key: (grade_order.get(key[0], 99), key[0], class_sort_key(key[1])),
    ):
        items = grouped[(row_grade, cls)]
        grade_class = _format_grade_class(row_grade, cls)
        sheet_label = cls if grade else (format_grade_class_label(row_grade, cls) if row_grade else cls)
        ws = wb.create_sheet(unique_sheet_name(sheet_label, used_sheets))
        ws.merge_cells("A1:E1")
        ws["A1"] = f"{ys}-{ye}学年{term}{settings.XBK_SCHOOL_NAME}{grade_class}校本课程分发表"
        ws["A1"].font = Font(size=14, bold=True)
        ws["A1"].alignment = Alignment(horizontal="center", vertical="center")
        ws.row_dimensions[1].height = 35

        ws.append(["课程代码", "课程名称", "课程负责人", "上课地点", "姓名"])
        ws.row_dimensions[2].height = 25
        items_sorted = sorted(items, key=lambda it: (_course_code_key(it.get("course_code")), str(it.get("student_name") or "")))
        for it in items_sorted:
            ws.append([it["course_code"], it["course_name"], it["teacher"], it["location"], it["student_name"]])

        _apply_distribution_style(ws)
        _apply_merged_cell_borders(ws)
        _adjust_column_widths(ws)
        _adjust_row_heights(ws)
        _set_page_settings(ws)
        ws.freeze_panes = "A3"
        ws.auto_filter.ref = None

    if not wb.sheetnames:
        ws = wb.create_sheet("暂无数据")
        ws.append(["当前筛选条件下暂无数据"])
        ws.column_dimensions["A"].width = 40

    for ws in wb.worksheets:
        force_text_cells(ws)

    output = BytesIO()
    wb.save(output)
    output.seek(0)
    return output
