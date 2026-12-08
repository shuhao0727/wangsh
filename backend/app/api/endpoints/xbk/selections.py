"""
XBK 选课管理 CRUD 端点（含选课结果查询）
"""

from datetime import datetime, timezone
from typing import Any, Dict, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import Numeric, and_, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.exc import IntegrityError

from app.core.deps import require_admin
from app.db.database import get_db
from app.models import XbkCourse, XbkSelection, XbkStudent
from app.schemas.xbk.academic_year import AcademicYear
from app.services.xbk.locking import lock_rows
from app.services.xbk.selection_rules import (
    SelectionMutation,
    apply_selection_mutations,
    is_active_selection_unique_violation,
)
from app.schemas.xbk import XbkListResponse, XbkSelectionOut, XbkSelectionUpsert

from ._common import (
    UNSELECTED_COURSE_CODES,
    apply_common_filters,
    apply_search_filter,
    apply_selection_state_filters,
    require_xbk_access,
)

router = APIRouter()


async def _student_grade_for(db: AsyncSession, row: XbkSelection) -> Optional[str]:
    """读取学生当前年级（不是选课写入时的快照）。"""
    result = await db.execute(
        select(XbkStudent.grade)
        .where(
            XbkStudent.is_deleted.is_(False),
            XbkStudent.year == row.year,
            XbkStudent.term == row.term,
            XbkStudent.student_no == row.student_no,
        )
        .limit(1)
    )
    return result.scalars().first()


_UNSET = object()


async def _selection_out(
    db: AsyncSession,
    row: XbkSelection,
    student_grade: Any = _UNSET,
) -> Dict[str, Any]:
    """序列化选课行；grade 保留快照，student_grade 为学生当前年级。"""
    out = XbkSelectionOut.model_validate(row)
    out.student_grade = (
        student_grade
        if student_grade is not _UNSET
        else await _student_grade_for(db, row)
    )
    return out.model_dump()


# ---------------------------------------------------------------------------
# CRUD 端点
# ---------------------------------------------------------------------------

@router.post("/selections", response_model=XbkSelectionOut)
async def create_selection(
    payload: XbkSelectionUpsert,
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    try:
        result = await apply_selection_mutations(
            db, [SelectionMutation(payload.model_dump(exclude_unset=True))],
        )
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        if is_active_selection_unique_violation(exc):
            raise HTTPException(
                status_code=409,
                detail="该学生在本学期已有有效选课，请刷新后重试",
            ) from exc
        raise
    except Exception:
        await db.rollback()
        raise
    row = result.rows[0]
    await db.refresh(row)
    # 复用事务内已锁定的学生年级，避免额外查询；grade 仍是选课快照。
    return await _selection_out(
        db,
        row,
        result.student_grades.get((row.year, row.term, row.student_no)),
    )


@router.put("/selections/{selection_id}", response_model=XbkSelectionOut)
async def update_selection(
    selection_id: int,
    payload: XbkSelectionUpsert,
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    try:
        result = await apply_selection_mutations(
            db,
            [SelectionMutation(payload.model_dump(exclude_unset=True), selection_id=selection_id)],
        )
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        if is_active_selection_unique_violation(exc):
            raise HTTPException(
                status_code=409,
                detail="该学生在本学期已有有效选课，请刷新后重试",
            ) from exc
        raise
    except Exception:
        await db.rollback()
        raise
    row = result.rows[0]
    await db.refresh(row)
    # 复用事务内已锁定的学生年级，避免额外查询；grade 仍是选课快照。
    return await _selection_out(
        db,
        row,
        result.student_grades.get((row.year, row.term, row.student_no)),
    )


@router.delete("/selections/{selection_id}", status_code=204)
async def delete_selection(
    selection_id: int,
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_admin),
):
    rows = await lock_rows(db, XbkSelection, XbkSelection.id == selection_id)
    row = rows[0] if rows else None
    if not row or row.is_deleted:  # type: ignore[truthy-bool]
        raise HTTPException(status_code=404, detail="选课记录不存在")
    row.is_deleted = True  # type: ignore[assignment]
    row.updated_at = datetime.now(timezone.utc)  # type: ignore[assignment]
    try:
        await db.commit()
    except Exception:
        await db.rollback()
        raise
    return None


def _student_selection_label(status_val: Optional[str]) -> str:
    if status_val == "suspended":
        return "休学"
    if status_val == "exempt":
        return "免修"
    return "未选"


def _format_selection_row(student: XbkStudent, selection: Optional[XbkSelection]) -> Dict[str, Any]:
    student_status = str(getattr(student, "status", "active") or "active")
    if selection and student_status == "active":
        item = XbkSelectionOut.model_validate(selection).model_dump()
        # grade 保留写入时的选课快照，student_grade 始终反映学生当前年级。
        item["student_grade"] = student.grade
        item["student_status"] = student_status
        if not item["course_code"] or item["course_code"] in UNSELECTED_COURSE_CODES:
            item["course_code"] = "未选"
        return item
    return {
        "id": 0,
        "year": student.year,
        "term": student.term,
        "grade": student.grade,
        "student_grade": student.grade,
        "student_status": student_status,
        "student_no": student.student_no,
        "name": student.name,
        "course_code": _student_selection_label(student_status),
    }


def _resolve_course_result_display(r: Any) -> tuple[int, str, str, Optional[str], Optional[str]]:
    student_status = str(getattr(r, "student_status", "active") or "active")
    if student_status != "active":
        label = _student_selection_label(student_status)
        return 0, label, label, None, None
    if not r.course_code or str(r.course_code) in UNSELECTED_COURSE_CODES:
        return (int(r.id) if r.id else 0), "未选", "未选", None, None
    display_code = str(r.course_code)
    display_name = str(r.course_name) if r.course_name else "未选"
    teacher = str(r.teacher) if r.teacher else None
    location = str(r.location) if r.location else None
    return (int(r.id) if r.id else 0), display_code, display_name, teacher, location


def _format_course_result_row(r: Any) -> Dict[str, Any]:
    student_status = str(getattr(r, "student_status", "active") or "active")
    row_id, display_code, display_name, teacher, location = _resolve_course_result_display(r)
    return {
        "id": row_id,
        "year": str(r.year),
        "term": str(r.term),
        "grade": str(r.grade) if r.grade else None,
        "student_status": student_status,
        "student_no": str(r.student_no),
        "student_name": str(r.student_name) if r.student_name else None,
        "class_name": str(r.class_name) if r.class_name else None,
        "course_code": display_code,
        "course_name": display_name,
        "teacher": teacher,
        "location": location,
    }


# ---------------------------------------------------------------------------
# 查询端点
# ---------------------------------------------------------------------------

@router.get("/selections", response_model=XbkListResponse)
async def list_selections(
    year: Optional[AcademicYear] = Query(None),
    term: Optional[str] = Query(None),
    grade: Optional[str] = Query(None),
    class_name: Optional[str] = Query(None),
    search_text: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
    _: Optional[Dict[str, Any]] = Depends(require_xbk_access),
    course_code: Optional[str] = None,
    selection_status: Optional[Literal["selected", "unselected", "suspended"]] = None,
) -> Dict[str, Any]:
    # 以学生表为主，Left Join 选课表，确保未选课学生也能显示
    stmt = (
        select(XbkStudent, XbkSelection)
        .select_from(XbkStudent)
        .outerjoin(
            XbkSelection,
            and_(
                XbkSelection.is_deleted.is_(False),
                XbkSelection.year == XbkStudent.year,
                XbkSelection.term == XbkStudent.term,
                XbkSelection.student_no == XbkStudent.student_no,
            ),
        )
        .where(XbkStudent.is_deleted.is_(False))
    )

    # 关键词覆盖学生、班级以及关联选课课程代码字段。
    stmt = apply_common_filters(stmt, XbkStudent, year, term, grade, None)
    stmt = apply_search_filter(stmt, search_text, [
        XbkStudent.student_no, XbkStudent.name, XbkStudent.class_name,
        XbkSelection.course_code,
    ])
    if class_name:
        stmt = stmt.where(XbkStudent.class_name == class_name)
    stmt = apply_selection_state_filters(stmt, course_code, selection_status)

    count_stmt = select(func.count()).select_from(stmt.subquery())
    total = (await db.execute(count_stmt)).scalar_one() or 0

    rows = (
        await db.execute(
            stmt.order_by(XbkStudent.class_name.asc(), XbkStudent.student_no.asc(), XbkSelection.course_code.asc())
            .offset((page - 1) * size)
            .limit(size)
        )
    ).all()

    items = [_format_selection_row(student, selection) for student, selection in rows]
    return {"total": total, "items": items}


@router.get("/course-results", response_model=XbkListResponse)
async def list_course_results(
    year: Optional[AcademicYear] = Query(None),
    term: Optional[str] = Query(None),
    grade: Optional[str] = Query(None),
    class_name: Optional[str] = Query(None),
    search_text: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
    _: Optional[Dict[str, Any]] = Depends(require_xbk_access),
    course_code: Optional[str] = None,
    selection_status: Optional[Literal["selected", "unselected", "suspended"]] = None,
) -> Dict[str, Any]:
    stmt = (
        select(
            XbkSelection.id.label("id"),
            XbkStudent.year.label("year"),
            XbkStudent.term.label("term"),
            XbkStudent.grade.label("grade"),
            XbkStudent.status.label("student_status"),
            XbkStudent.student_no.label("student_no"),
            XbkStudent.name.label("student_name"),
            XbkStudent.class_name.label("class_name"),
            XbkSelection.course_code.label("course_code"),
            XbkCourse.course_name.label("course_name"),
            XbkCourse.teacher.label("teacher"),
            XbkCourse.location.label("location"),
        )
        .select_from(XbkStudent)
        .outerjoin(
            XbkSelection,
            and_(
                XbkSelection.is_deleted.is_(False),
                XbkSelection.year == XbkStudent.year,
                XbkSelection.term == XbkStudent.term,
                XbkSelection.student_no == XbkStudent.student_no,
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
        .where(XbkStudent.is_deleted.is_(False))
    )

    stmt = apply_common_filters(stmt, XbkStudent, year, term, grade, None)
    stmt = apply_search_filter(stmt, search_text, [
        XbkStudent.student_no, XbkStudent.name, XbkStudent.class_name,
        XbkSelection.course_code, XbkCourse.course_name,
        XbkCourse.teacher, XbkCourse.location,
    ])
    if class_name:
        stmt = stmt.where(XbkStudent.class_name == class_name)
    stmt = apply_selection_state_filters(stmt, course_code, selection_status)

    count_stmt = select(func.count()).select_from(stmt.subquery())
    total = (await db.execute(count_stmt)).scalar_one() or 0

    numeric_student_no = cast(
        func.nullif(func.regexp_replace(XbkStudent.student_no, r"\D", "", "g"), ""),
        Numeric(50, 0),
    )

    rows = (
        await db.execute(
            stmt.order_by(
                XbkStudent.class_name.asc(),
                numeric_student_no.asc().nulls_last(),
                XbkStudent.student_no.asc(),
                XbkSelection.course_code.asc(),
            )
            .offset((page - 1) * size)
            .limit(size)
        )
    ).all()

    items = [_format_course_result_row(r) for r in rows]
    return {"total": total, "items": items}
