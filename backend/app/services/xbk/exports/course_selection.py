"""导出学生校本课程选课表（R3 版本化工作簿）。"""

from __future__ import annotations

from collections import Counter
from io import BytesIO
from typing import Dict, List, Optional, Tuple

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font
from openpyxl.utils import get_column_letter
from sqlalchemy import Numeric, case, cast, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.config import settings
from app.models import XbkCourse, XbkSelection, XbkStudent
from app.services.xbk.course_selection_workbook import (
    CATALOG_SHEET,
    INSTRUCTION,
    METADATA_SHEET,
    WorkbookCourse,
    WorkbookStudent,
    write_metadata_sheet,
)
from app.services.xbk.exports.common import (
    apply_table_style,
    auto_adjust_column_width,
    class_sort_key,
    force_text_cells,
    format_grade_class_label,
    is_sqlite_session as _is_sqlite_session,
    unique_sheet_name,
)
from app.services.xbk.exports.course_selection_style import (  # noqa: F401
    _adjust_catalog_dimensions,
    _cn_len,
    _lock_sheet,
    _set_course_code_validation,
)
from app.services.xbk.grade_scope import course_grade_match, normalize_grade
from app.services.xbk.workbook_types import normalize_cell
from app.utils.academic_year import normalize_academic_year, split_academic_year


def _title_year_range(
    year: str, year_start: Optional[int], year_end: Optional[int],
) -> Tuple[int, int]:
    academic_start, academic_end = split_academic_year(year)
    ys = year_start if year_start is not None else academic_start
    ye = year_end if year_end is not None else academic_end
    return ys, ye


def _get_course_code_limits(ws) -> List[str]:
    codes: List[str] = []
    for row in ws.iter_rows(min_row=3, values_only=True):
        if row and row[0] is not None:
            codes.append(str(row[0]))
    return codes


class CourseSelectionExportConflict(ValueError):
    """Raised when an ambiguous stored selection would otherwise be collapsed."""

    def __init__(self, conflicts: Dict[str, List[str]]):
        self.conflicts = conflicts
        details = "；".join(
            f"{student_no}: {', '.join(codes)}" for student_no, codes in conflicts.items()
        )
        super().__init__(f"存在同一学生多门有效选课，已阻止生成可填写工作簿：{details}")


class CourseSelectionExportScopeError(ValueError):
    """Raised when the requested grade/class filter matches no active roster."""

    def __init__(self, message: str):
        super().__init__(message)


async def _load_selection_map(
    db: AsyncSession, year: str, term: str, students: List[XbkStudent],
) -> Dict[str, str]:
    if not students:
        return {}
    student_nos = [student.student_no for student in students]
    selections: list[XbkSelection] = []
    use_sqlite = _is_sqlite_session(db)
    numeric_code = case(
        (XbkSelection.course_code.op("~")("^[0-9]+$"), cast(XbkSelection.course_code, Numeric(50, 0))),
        else_=None,
    )
    for offset in range(0, len(student_nos), 500):
        chunk = student_nos[offset : offset + 500]
        stmt = select(XbkSelection).where(
            XbkSelection.is_deleted.is_(False),
            XbkSelection.year == year,
            XbkSelection.term == term,
            XbkSelection.student_no.in_(chunk),
        )
        if not use_sqlite:
            stmt = stmt.order_by(
                XbkSelection.student_no.asc(), numeric_code.asc().nulls_last(), XbkSelection.course_code.asc()
            )
        selections.extend((await db.execute(stmt)).scalars().all())
    if use_sqlite:
        selections.sort(
            key=lambda s: (
                str(s.student_no),
                (0, int(s.course_code), "") if str(s.course_code).isdigit() else (1, 0, str(s.course_code)),
            )
        )
    codes_by_student: Dict[str, List[str]] = {}
    for selection in selections:
        codes_by_student.setdefault(selection.student_no, []).append(selection.course_code)
    conflicts = {no: codes for no, codes in codes_by_student.items() if len(codes) > 1}
    if conflicts:
        raise CourseSelectionExportConflict(conflicts)
    return {no: codes[0] for no, codes in codes_by_student.items()}


async def _load_export_rows(
    db: AsyncSession,
    normalized_year: str,
    term: str,
    *,
    grade: Optional[str] = None,
    class_name: Optional[str] = None,
) -> tuple[List[XbkCourse], List[XbkStudent]]:
    course_stmt = select(XbkCourse).where(
        XbkCourse.is_deleted.is_(False),
        XbkCourse.year == normalized_year,
        XbkCourse.term == term,
    )
    if grade:
        course_stmt = course_stmt.where(course_grade_match(grade))
    if _is_sqlite_session(db):
        courses = list((await db.execute(course_stmt)).scalars().all())
        courses.sort(
            key=lambda c: (0, int(c.course_code), "")
            if str(c.course_code).isdigit()
            else (1, 0, str(c.course_code))
        )
    else:
        numeric_code = case(
            (XbkCourse.course_code.op("~")("^[0-9]+$"), cast(XbkCourse.course_code, Numeric(50, 0))),
            else_=None,
        )
        courses = list(
            (await db.execute(course_stmt.order_by(numeric_code.asc().nulls_last(), XbkCourse.course_code.asc())))
            .scalars()
            .all()
        )

    student_stmt = select(XbkStudent).where(
        XbkStudent.is_deleted.is_(False),
        XbkStudent.status == "active",
        XbkStudent.year == normalized_year,
        XbkStudent.term == term,
    )
    if grade:
        student_stmt = student_stmt.where(XbkStudent.grade == grade)
    if class_name:
        student_stmt = student_stmt.where(XbkStudent.class_name == class_name)
    students = (
        await db.execute(
            student_stmt.order_by(XbkStudent.grade.asc(), XbkStudent.class_name.asc(), XbkStudent.student_no.asc())
        )
    ).scalars().all()
    return list(courses), list(students)


def _group_export_students(
    students: List[XbkStudent],
) -> tuple[Dict[tuple[str, str], List[XbkStudent]], List[tuple[str, str]]]:
    invalid_roster = [
        str(student.student_no)
        for student in students
        if not str(student.grade or "").strip() or not str(student.class_name or "").strip()
    ]
    if invalid_roster:
        raise CourseSelectionExportConflict(
            {student_no: ["名册缺少年级或班级"] for student_no in invalid_roster}
        )
    students_by_class: Dict[tuple[str, str], List[XbkStudent]] = {}
    for student in students:
        key = (str(student.grade).strip(), str(student.class_name).strip())
        students_by_class.setdefault(key, []).append(student)
    grade_order = {"高一": 0, "高二": 1, "高三": 2}
    ordered_classes = sorted(
        students_by_class,
        key=lambda key: (grade_order.get(key[0], 99), key[0], class_sort_key(key[1])),
    )
    return students_by_class, ordered_classes


def _build_export_manifest(
    courses: List[XbkCourse],
    students_by_class: Dict[tuple[str, str], List[XbkStudent]],
    ordered_classes: List[tuple[str, str]],
    selections_by_student: Dict[str, str],
) -> tuple[List[WorkbookCourse], List[WorkbookStudent], Dict[tuple[str, str], str]]:
    used_sheet_names = {CATALOG_SHEET, METADATA_SHEET}
    sheet_by_class = {
        class_key: unique_sheet_name(
            format_grade_class_label(class_key[0], class_key[1]),
            used_sheet_names,
        )
        for class_key in ordered_classes
    }
    manifest_courses = [
        WorkbookCourse(
            normalize_cell(course.course_code) or str(course.course_code),
            normalize_cell(course.course_name) or str(course.course_name),
            int(course.quota or 0),
            normalize_grade(course.grade),
        )
        for course in courses
    ]
    manifest_students = [
        WorkbookStudent(
            sheet=sheet_by_class[class_key],
            grade=class_key[0],
            class_name=class_key[1],
            student_no=normalize_cell(student.student_no) or str(student.student_no),
            name=normalize_cell(student.name) or str(student.name),
            baseline_course=normalize_cell(selections_by_student.get(str(student.student_no))),
        )
        for class_key in ordered_classes
        for student in students_by_class[class_key]
    ]
    return manifest_courses, manifest_students, sheet_by_class


def _create_catalog_sheet(
    wb: Workbook,
    courses: List[XbkCourse],
    normalized_year: str,
    term: str,
    year_start: Optional[int],
    year_end: Optional[int],
):
    catalog = wb.create_sheet(CATALOG_SHEET)
    catalog.append(["课程代码", "课程名称", "课程负责人", "各班限报人数", "上课地点"])
    for course in courses:
        catalog.append([
            course.course_code,
            course.course_name,
            course.teacher,
            int(course.quota or 0),
            course.location,
        ])
    ys, ye = _title_year_range(normalized_year, year_start, year_end)
    catalog.insert_rows(1)
    catalog["A1"] = f"{settings.XBK_SCHOOL_NAME}校本课程目录（{ys}-{ye} 学年 {term}）"
    catalog["A1"].font = Font(size=14, bold=True)
    catalog["A1"].alignment = Alignment(horizontal="center", vertical="center")
    catalog.merge_cells(start_row=1, start_column=1, end_row=1, end_column=5)
    apply_table_style(catalog, header_row=2, start_row=3, end_row=catalog.max_row, start_col=1, end_col=5)
    _adjust_catalog_dimensions(catalog)
    catalog.freeze_panes = "A3"
    catalog.auto_filter.ref = None
    _lock_sheet(catalog)
    return catalog


def _count_baseline_occupancy(students: List[WorkbookStudent]) -> Counter[tuple[str, str, str]]:
    occupancy: Counter[tuple[str, str, str]] = Counter()
    for student in students:
        if student.baseline_course and student.baseline_course != "未选":
            occupancy[(student.grade, student.class_name, student.baseline_course)] += 1
    return occupancy


def _eligible_courses_for_grade(
    courses: List[WorkbookCourse], grade: str,
) -> List[WorkbookCourse]:
    normalized = normalize_grade(grade)
    return [c for c in courses if c.grade is None or c.grade == normalized]


def _write_class_course_summary(
    ws,
    grade: str,
    class_name: str,
    eligible_courses: List[WorkbookCourse],
    occupancy: Counter[tuple[str, str, str]],
) -> List[WorkbookCourse]:
    ws.merge_cells(start_row=1, start_column=6, end_row=1, end_column=10)
    ws.cell(row=1, column=6).value = INSTRUCTION
    ws.cell(row=1, column=6).font = Font(bold=True)
    ws.cell(row=1, column=6).alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
    for column, value in enumerate(["课程代码", "课程名称", "本班限额", "已选", "剩余"], start=6):
        ws.cell(row=2, column=column).value = value
    ordered_courses = sorted(
        eligible_courses,
        key=lambda c: (
            -(c.quota - occupancy[(grade, class_name, c.course_code)]),
            0 if c.course_code.isdigit() else 1,
            int(c.course_code) if c.course_code.isdigit() else 0,
            c.course_code,
        ),
    )
    for row, course in enumerate(ordered_courses, start=3):
        selected = occupancy[(grade, class_name, course.course_code)]
        for column, value in enumerate(
            [course.course_code, course.course_name, course.quota, selected, course.quota - selected],
            start=6,
        ):
            ws.cell(row=row, column=column).value = value
    return ordered_courses


def _create_class_sheet(
    wb: Workbook,
    sheet_name: str,
    grade: str,
    class_name: str,
    students: List[XbkStudent],
    selections_by_student: Dict[str, str],
    courses: List[WorkbookCourse],
    occupancy: Counter[tuple[str, str, str]],
    valid_course_codes: List[str],
) -> None:
    ws = wb.create_sheet(sheet_name)
    ws.append(["班级", "学号", "姓名", "课程代码"])
    for student in students:
        ws.append([
            student.class_name,
            student.student_no,
            student.name,
            selections_by_student.get(str(student.student_no)),
        ])
    student_end_row = len(students) + 1
    eligible = _eligible_courses_for_grade(courses, grade)
    ordered_courses = _write_class_course_summary(ws, grade, class_name, eligible, occupancy)
    apply_table_style(ws, header_row=1, start_row=2, end_row=student_end_row, start_col=1, end_col=4)
    apply_table_style(
        ws, header_row=2, start_row=3, end_row=max(2, len(ordered_courses) + 2), start_col=6, end_col=10,
    )
    auto_adjust_column_width(ws, max_width=30)
    ws.column_dimensions["D"].number_format = "@"
    for r in range(2, student_end_row + 1):
        ws.cell(row=r, column=4).number_format = "@"
    ws.column_dimensions["E"].width = 3
    ws.row_dimensions[1].height = 38
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = None
    _set_course_code_validation(
        ws, get_column_letter(4), valid_course_codes, CATALOG_SHEET, student_end_row,
        eligible_count=len(ordered_courses),
    )
    _lock_sheet(ws, unlock_ranges=[f"D2:D{student_end_row}"])


def _finalize_export_workbook(
    wb: Workbook,
    normalized_year: str,
    term: str,
    students: List[WorkbookStudent],
    courses: List[WorkbookCourse],
    *,
    scope_grade: Optional[str],
    scope_class: Optional[str],
) -> BytesIO:
    metadata = wb.create_sheet(METADATA_SHEET)
    write_metadata_sheet(
        metadata,
        year=normalized_year,
        term=str(term),
        students=students,
        courses=courses,
        scope_grade=scope_grade,
        scope_class=scope_class,
    )
    _lock_sheet(metadata)
    metadata.sheet_state = "veryHidden"
    for ws in wb.worksheets:
        force_text_cells(ws)
    output = BytesIO()
    wb.save(output)
    output.seek(0)
    return output


def _build_workbook_sheets(
    wb, ordered_classes, sheet_by_class, students_by_class,
    selections, manifest_courses, occupancy, valid_course_codes,
) -> None:
    """同步渲染全部班级工作表（由 build_student_course_selection_xlsx 放进线程池调用）。"""
    for class_key in ordered_classes:
        _create_class_sheet(
            wb,
            sheet_by_class[class_key],
            class_key[0],
            class_key[1],
            students_by_class[class_key],
            selections,
            manifest_courses,
            occupancy,
            valid_course_codes,
        )


async def build_student_course_selection_xlsx(
    db: AsyncSession,
    year: str,
    term: str,
    class_name: Optional[str],
    year_start: Optional[int],
    year_end: Optional[int],
    grade: Optional[str] = None,
) -> BytesIO:
    """Build one versioned workbook for the active classes matching the current filters."""
    normalized_year = normalize_academic_year(year)
    scope_grade = normalize_grade(grade)
    scope_class = class_name.strip() if class_name and class_name.strip() else None
    courses, students = await _load_export_rows(
        db, normalized_year, term, grade=scope_grade, class_name=scope_class,
    )
    if not students and (scope_grade or scope_class):
        has_period_students = (
            await db.execute(
                select(XbkStudent.id)
                .where(
                    XbkStudent.is_deleted.is_(False),
                    XbkStudent.status == "active",
                    XbkStudent.year == normalized_year,
                    XbkStudent.term == term,
                )
                .limit(1)
            )
        ).scalars().all()
        if has_period_students:
            scope = "、".join(part for part in (scope_grade, scope_class) if part) or "全校"
            raise CourseSelectionExportScopeError(
                f"当前筛选（{scope}）在该学年、学期没有有效学生名册，已阻止生成空工作簿；请调整筛选或维护名单后重试"
            )
    selections = await _load_selection_map(db, normalized_year, term, students)
    students_by_class, ordered_classes = _group_export_students(students)
    manifest_courses, manifest_students, sheet_by_class = _build_export_manifest(
        courses, students_by_class, ordered_classes, selections,
    )

    wb = Workbook()
    wb.remove(wb.active)
    catalog = _create_catalog_sheet(wb, courses, normalized_year, term, year_start, year_end)
    valid_course_codes = _get_course_code_limits(catalog)
    occupancy = _count_baseline_occupancy(manifest_students)
    await run_in_threadpool(
        _build_workbook_sheets,
        wb, ordered_classes, sheet_by_class, students_by_class,
        selections, manifest_courses, occupancy, valid_course_codes,
    )
    return await run_in_threadpool(
        _finalize_export_workbook,
        wb, normalized_year, term, manifest_students, manifest_courses,
        scope_grade=scope_grade, scope_class=scope_class,
    )
