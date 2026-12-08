from __future__ import annotations

from io import BytesIO
from typing import Optional, Tuple

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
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
    cn_len as _cn_len,
    force_text_workbook,
    format_grade_class_label,
    is_sqlite_session,
    unique_sheet_name,
)
from app.services.xbk.grade_scope import course_grade_match


def _title_year_range(year: str, year_start: Optional[int], year_end: Optional[int]) -> Tuple[int, int]:
    academic_start, academic_end = split_academic_year(year)
    ys = year_start if year_start is not None else academic_start
    ye = year_end if year_end is not None else academic_end
    return ys, ye


def _apply_excel_style(ws, header_fill_color: str = "CCE5FF") -> None:
    header_fill = PatternFill(start_color=header_fill_color, end_color=header_fill_color, fill_type="solid")
    header_font = Font(bold=True, size=11)
    thin_border = Border(
        left=Side(style="thin"),
        right=Side(style="thin"),
        top=Side(style="thin"),
        bottom=Side(style="thin"),
    )

    merged_ranges = list(ws.merged_cells.ranges) if ws.merged_cells else []

    def is_top_left_of_merged(cell) -> bool:
        for merged_range in merged_ranges:
            if cell.row == merged_range.min_row and cell.column == merged_range.min_col:
                return True
        return False

    def is_in_merged(cell) -> bool:
        for merged_range in merged_ranges:
            if merged_range.min_row <= cell.row <= merged_range.max_row and merged_range.min_col <= cell.column <= merged_range.max_col:
                return True
        return False

    for col in range(1, ws.max_column + 1):
        cell = ws.cell(row=1, column=col)
        if not is_in_merged(cell) or is_top_left_of_merged(cell):
            cell.fill = header_fill
            if cell.value is None:
                cell.font = header_font
            cell.border = thin_border
            cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    for row in range(2, ws.max_row + 1):
        for col in range(1, ws.max_column + 1):
            cell = ws.cell(row=row, column=col)
            if not is_in_merged(cell) or is_top_left_of_merged(cell):
                cell.border = thin_border
                cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)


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
            cell = ws.cell(row=min_row, column=col)
            cell.border = Border(
                left=cell.border.left if cell.border else Side(style="thin"),
                right=cell.border.right if cell.border else Side(style="thin"),
                top=Side(style="thin"),
                bottom=cell.border.bottom if cell.border else Side(style="thin"),
            )
        for col in range(min_col, max_col + 1):
            cell = ws.cell(row=max_row, column=col)
            cell.border = Border(
                left=cell.border.left if cell.border else Side(style="thin"),
                right=cell.border.right if cell.border else Side(style="thin"),
                top=cell.border.top if cell.border else Side(style="thin"),
                bottom=Side(style="thin"),
            )
        for row in range(min_row, max_row + 1):
            cell = ws.cell(row=row, column=min_col)
            cell.border = Border(
                left=Side(style="thin"),
                right=cell.border.right if cell.border else Side(style="thin"),
                top=cell.border.top if cell.border else Side(style="thin"),
                bottom=cell.border.bottom if cell.border else Side(style="thin"),
            )
        for row in range(min_row, max_row + 1):
            cell = ws.cell(row=row, column=max_col)
            cell.border = Border(
                left=cell.border.left if cell.border else Side(style="thin"),
                right=Side(style="thin"),
                top=cell.border.top if cell.border else Side(style="thin"),
                bottom=cell.border.bottom if cell.border else Side(style="thin"),
            )

        ws.cell(row=min_row, column=min_col).border = thin_border
        ws.cell(row=min_row, column=max_col).border = thin_border
        ws.cell(row=max_row, column=min_col).border = thin_border
        ws.cell(row=max_row, column=max_col).border = thin_border


def _adjust_column_widths(ws) -> None:
    recommended_widths = {"A": 12, "B": 12, "C": 10, "D": 10, "E": 10, "F": 10, "G": 10, "H": 10, "I": 10}
    max_widths = {"A": 22, "B": 18, "C": 12, "D": 12, "E": 12, "F": 12, "G": 12, "H": 12, "I": 12}
    for col_idx in range(1, ws.max_column + 1):
        col_letter = get_column_letter(col_idx)
        recommended_width = recommended_widths.get(col_letter, 10)
        max_width = max_widths.get(col_letter, 15)
        max_content_length = 0
        for row_idx in range(5, ws.max_row + 1):
            v = ws.cell(row=row_idx, column=col_idx).value
            if v is None:
                continue
            max_content_length = max(max_content_length, _cn_len(v))
        content_based_width = max_content_length + 3
        final_width = max(recommended_width, min(content_based_width, max_width))
        ws.column_dimensions[col_letter].width = final_width


def _adjust_row_heights(ws) -> None:
    def total_width_chars() -> float:
        total = 0.0
        for letter in ["A", "B", "C", "D", "E", "F", "G", "H", "I"]:
            w = ws.column_dimensions[letter].width
            total += float(w) if w else 10.0
        return total

    width = total_width_chars()
    if ws.max_row >= 1:
        ws.row_dimensions[1].height = calc_wrapped_row_height(
            [(ws.cell(row=1, column=1).value, width * 0.72)],
            base_height=28, line_height=20, max_height=90,
        )
    if ws.max_row >= 2:
        ws.row_dimensions[2].height = calc_wrapped_row_height(
            [(ws.cell(row=2, column=1).value, width * 0.80)],
            base_height=24, line_height=19, max_height=110,
        )
    if ws.max_row >= 3:
        ws.row_dimensions[3].height = 20
    if ws.max_row >= 4:
        ws.row_dimensions[4].height = 20

    col_a_width = float(ws.column_dimensions["A"].width or 12)
    col_b_width = float(ws.column_dimensions["B"].width or 12)
    if ws.max_row >= 5:
        ws.row_dimensions[5].height = 22
    for row in range(6, ws.max_row + 1):
        ws.row_dimensions[row].height = calc_wrapped_row_height(
            [
                (ws.cell(row=row, column=1).value, col_a_width),
                (ws.cell(row=row, column=2).value, col_b_width),
            ],
            base_height=20, line_height=17, max_height=72,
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
    ws.print_title_rows = "1:5"
    ws.sheet_properties.pageSetUpPr.fitToPage = True


async def _load_enrolled_students_by_course(
    db: AsyncSession,
    year: str,
    term: str,
    grade: Optional[str],
    class_name: Optional[str],
    course_codes: list[str],
) -> dict[str, list]:
    """一次查询读取全部课程的在读已选名单并按课程代码分组。"""
    if not course_codes:
        return {}
    stmt = (
        select(
            XbkSelection.course_code.label("course_code"),
            XbkStudent.grade.label("grade"),
            XbkStudent.class_name.label("class_name"),
            XbkStudent.name.label("student_name"),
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
        .where(
            XbkSelection.is_deleted.is_(False),
            XbkSelection.year == year,
            XbkSelection.term == term,
            XbkSelection.course_code.in_(course_codes),
            XbkSelection.course_code.notin_(UNSELECTED_COURSE_CODES),
        )
        .order_by(XbkStudent.class_name.asc(), XbkStudent.student_no.asc())
    )
    if grade:
        stmt = stmt.where(XbkStudent.grade == grade)
    if class_name:
        stmt = stmt.where(XbkStudent.class_name == class_name)
    grouped: dict[str, list] = {}
    for row in (await db.execute(stmt)).all():
        grouped.setdefault(str(row.course_code), []).append(row)
    return grouped


def _build_teacher_sheet(wb, c, rows, ys, ye, term, grade, sheet_name: str):
    """Render one populated course; workbook-level text sealing happens after all sheets."""
    ws = wb.create_sheet(sheet_name)

    ws.merge_cells("A1:I1")
    ws["A1"] = f"{ys}-{ye}学年{term}{settings.XBK_SCHOOL_NAME}校本课程学生签到表"
    ws["A1"].font = Font(size=14, bold=True)
    ws["A1"].alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 35

    ws.merge_cells("A2:I2")
    ws["A2"] = (
        f"课程代码: {c.course_code}  课程名称: {c.course_name or ''}  "
        f"课程负责人: {c.teacher or ''}  上课地点: {c.location or ''}  人数: {len(rows)}"
    )
    ws["A2"].font = Font(size=12, bold=True)
    ws["A2"].alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.row_dimensions[2].height = 25

    ws.merge_cells("A3:B4")
    ws["A3"] = "任课教师签名"
    ws["A3"].alignment = Alignment(horizontal="center", vertical="center")
    ws["A3"].font = Font(bold=True)

    for idx, text in enumerate(["一", "二", "三", "四", "五", "六", "七"], start=3):
        cell = ws.cell(row=3, column=idx)
        cell.value = f"第{text}次"
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.font = Font(bold=True)

    ws.cell(row=5, column=1).value = "班级"
    ws.cell(row=5, column=2).value = "姓名"
    ws.cell(row=5, column=1).font = Font(bold=True)
    ws.cell(row=5, column=2).font = Font(bold=True)
    ws.cell(row=5, column=1).alignment = Alignment(horizontal="center", vertical="center")
    ws.cell(row=5, column=2).alignment = Alignment(horizontal="center", vertical="center")
    for col in range(3, 10):
        ws.cell(row=5, column=col).value = None

    start_row = 6
    for idx, r in enumerate(rows):
        row_no = start_row + idx
        ws.cell(row=row_no, column=1).value = (
            r.class_name
            if grade
            else format_grade_class_label(r.grade or "未知年级", r.class_name or "未知班级")
        )
        ws.cell(row=row_no, column=2).value = r.student_name

    _apply_excel_style(ws)
    ws.cell(row=1, column=1).fill = PatternFill(start_color="E6F3FF", end_color="E6F3FF", fill_type="solid")
    ws.cell(row=2, column=1).fill = PatternFill(start_color="F0F8FF", end_color="F0F8FF", fill_type="solid")
    ws.cell(row=3, column=1).fill = PatternFill(start_color="CCE5FF", end_color="CCE5FF", fill_type="solid")
    for col in range(3, 10):
        ws.cell(row=3, column=col).fill = PatternFill(start_color="CCE5FF", end_color="CCE5FF", fill_type="solid")
    _apply_merged_cell_borders(ws)
    _adjust_column_widths(ws)
    _adjust_row_heights(ws)
    ws.cell(row=2, column=1).alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.freeze_panes = "A6"
    _set_page_settings(ws)


async def build_teacher_distribution_xlsx(
    db: AsyncSession,
    year: str,
    term: str,
    class_name: Optional[str],
    year_start: Optional[int],
    year_end: Optional[int],
    grade: Optional[str] = None,
) -> BytesIO:
    ys, ye = _title_year_range(year, year_start, year_end)

    use_sqlite = is_sqlite_session(db)
    course_stmt = select(XbkCourse).where(
        XbkCourse.is_deleted.is_(False),
        XbkCourse.year == year,
        XbkCourse.term == term,
        XbkCourse.course_code.notin_(UNSELECTED_COURSE_CODES),
    )
    if grade:
        course_stmt = course_stmt.where(course_grade_match(grade))
    if use_sqlite:
        courses = list((await db.execute(course_stmt)).scalars().all())
        courses.sort(
            key=lambda c: (0, int(c.course_code), "")
            if str(c.course_code).isdigit()
            else (1, 0, str(c.course_code))
        )
    else:
        numeric_course_code = case(
            (XbkCourse.course_code.op("~")("^[0-9]+$"), cast(XbkCourse.course_code, Numeric(50, 0))),
            else_=None,
        )
        courses = (
            await db.execute(course_stmt.order_by(numeric_course_code.asc().nulls_last(), XbkCourse.course_code.asc()))
        ).scalars().all()
    rows_by_course = await _load_enrolled_students_by_course(
        db, year, term, grade, class_name, [str(c.course_code) for c in courses],
    )

    wb = Workbook()
    wb.remove(wb.active)
    used_sheets: set[str] = set()

    for c in courses:
        rows = rows_by_course.get(str(c.course_code), [])
        if not rows:
            continue
        grade_order = {"高一": 0, "高二": 1, "高三": 2}
        rows = sorted(
            rows,
            key=lambda r: (
                grade_order.get(str(r.grade or "").strip(), 99),
                str(r.grade or ""),
                class_sort_key(str(r.class_name or "")),
                str(r.student_name or ""),
            ),
        )
        sheet_name = unique_sheet_name(str(c.course_code), used_sheets)

        # openpyxl 建表是同步 CPU 操作；逐课放进线程池，工作簿在同一时刻
        # 只被一个线程访问（串行 await），避免阻塞事件循环。
        await run_in_threadpool(_build_teacher_sheet, wb, c, rows, ys, ye, term, grade, sheet_name)

    if not wb.sheetnames:
        ws = wb.create_sheet("暂无数据")
        ws.append(["当前筛选条件下暂无数据"])
        ws.column_dimensions["A"].width = 40

    # 全表文本封存 + 序列化压缩是最重的一段，同样放进线程池
    return await run_in_threadpool(_finalize_teacher_workbook, wb)


def _finalize_teacher_workbook(wb) -> BytesIO:
    """同步完成整本工作簿的文本封存与保存。"""
    force_text_workbook(wb)

    output = BytesIO()
    wb.save(output)
    output.seek(0)
    return output
