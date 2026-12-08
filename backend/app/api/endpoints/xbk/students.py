"""
XBK 学生管理 CRUD 端点
"""

from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import require_admin
from app.db.database import get_db
from app.models import XbkStudent, XbkSelection
from app.schemas.xbk.academic_year import AcademicYear
from app.services.xbk.locking import lock_rows
from app.services.xbk.selection_rules import guard_student_change
from app.schemas.xbk import XbkListResponse, XbkStudentOut, XbkStudentStatus, XbkStudentUpsert

from ._common import apply_common_filters, require_xbk_access

router = APIRouter()


@router.get("/students", response_model=XbkListResponse)
async def list_students(
    year: Optional[AcademicYear] = Query(None),
    term: Optional[str] = Query(None),
    grade: Optional[str] = Query(None),
    class_name: Optional[str] = Query(None),
    search_text: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
    _: Optional[Dict[str, Any]] = Depends(require_xbk_access),
    status: Optional[XbkStudentStatus] = None,
) -> Dict[str, Any]:
    stmt = select(XbkStudent).where(XbkStudent.is_deleted.is_(False))
    stmt = apply_common_filters(stmt, XbkStudent, year, term, grade, search_text)
    if class_name:
        stmt = stmt.where(XbkStudent.class_name == class_name)
    if status:
        stmt = stmt.where(XbkStudent.status == status)

    count_stmt = select(func.count()).select_from(stmt.subquery())
    total = (await db.execute(count_stmt)).scalar_one() or 0

    rows = (
        await db.execute(
            stmt.order_by(XbkStudent.class_name.asc(), XbkStudent.student_no.asc())
            .offset((page - 1) * size)
            .limit(size)
        )
    ).scalars().all()

    items = [XbkStudentOut.model_validate(r).model_dump() for r in rows]
    return {"total": total, "items": items}


@router.post("/students", response_model=XbkStudentOut)
async def create_student(
    payload: XbkStudentUpsert,
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    existing = (
        await db.execute(
            select(XbkStudent).where(
                XbkStudent.year == payload.year,
                XbkStudent.term == payload.term,
                XbkStudent.student_no == payload.student_no,
            ).with_for_update().execution_options(populate_existing=True)
        )
    ).scalar_one_or_none()
    if existing and not existing.is_deleted:  # type: ignore[truthy-bool]
        raise HTTPException(status_code=409, detail="学生已存在")
    row = existing or XbkStudent()
    values = payload.model_dump()
    target_status = str(values.get("status") or "active")
    if existing:
        await guard_student_change(db, existing, values)
    for k, v in values.items():
        setattr(row, k, v)
    row.status = target_status  # type: ignore[assignment]
    row.is_deleted = False  # type: ignore[assignment]
    row.updated_at = datetime.now(timezone.utc)  # type: ignore[assignment]
    db.add(row)
    try:
        if target_status != "active":
            await _soft_delete_student_selections(
                db, row.year, row.term, row.student_no, row.updated_at,
            )
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="学生已存在")
    except Exception:
        await db.rollback()
        raise
    await db.refresh(row)
    return XbkStudentOut.model_validate(row).model_dump()


async def _soft_delete_student_selections(
    db: AsyncSession,
    year: str,
    term: str,
    student_no: str,
    updated_at: datetime,
) -> None:
    locked = await lock_rows(
        db,
        XbkSelection,
        XbkSelection.is_deleted.is_(False),
        XbkSelection.year == year,
        XbkSelection.term == term,
        XbkSelection.student_no == student_no,
    )
    if not locked:
        return
    await db.execute(
        update(XbkSelection)
        .where(XbkSelection.id.in_([item.id for item in locked]))
        .values(is_deleted=True, updated_at=updated_at)
    )


async def _sync_student_selection_names(
    db: AsyncSession,
    year: str,
    term: str,
    student_no: str,
    name: str,
    updated_at: datetime,
) -> None:
    locked = await lock_rows(
        db,
        XbkSelection,
        XbkSelection.is_deleted.is_(False),
        XbkSelection.year == year,
        XbkSelection.term == term,
        XbkSelection.student_no == student_no,
    )
    if not locked:
        return
    await db.execute(
        update(XbkSelection)
        .where(XbkSelection.id.in_([item.id for item in locked]))
        .values(name=name, updated_at=updated_at)
    )


@router.put("/students/{student_id}", response_model=XbkStudentOut)
async def update_student(
    student_id: int,
    payload: XbkStudentUpsert,
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    rows = await lock_rows(db, XbkStudent, XbkStudent.id == student_id)
    row = rows[0] if rows else None
    if not row or row.is_deleted:  # type: ignore[truthy-bool]
        raise HTTPException(status_code=404, detail="学生不存在")
    values = payload.model_dump()
    await guard_student_change(db, row, values)
    old_name = str(row.name or "")
    target_status = str(values.get("status") or getattr(row, "status", "active") or "active")
    for k, v in values.items():
        setattr(row, k, v)
    row.status = target_status  # type: ignore[assignment]
    now = datetime.now(timezone.utc)
    row.updated_at = now  # type: ignore[assignment]
    try:
        if target_status != "active":
            await _soft_delete_student_selections(
                db, row.year, row.term, row.student_no, now,
            )
        elif str(values["name"]) != old_name:
            await _sync_student_selection_names(
                db, row.year, row.term, row.student_no, str(values["name"]), now,
            )
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="学生已存在")
    except Exception:
        await db.rollback()
        raise
    await db.refresh(row)
    return XbkStudentOut.model_validate(row).model_dump()


@router.delete("/students/{student_id}", status_code=204)
async def delete_student(
    student_id: int,
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_admin),
):
    rows = await lock_rows(db, XbkStudent, XbkStudent.id == student_id)
    row = rows[0] if rows else None
    if not row or row.is_deleted:  # type: ignore[truthy-bool]
        raise HTTPException(status_code=404, detail="学生不存在")
    row.is_deleted = True  # type: ignore[assignment]
    row.updated_at = datetime.now(timezone.utc)  # type: ignore[assignment]
    try:
        await lock_rows(
            db, XbkSelection,
            XbkSelection.is_deleted.is_(False), XbkSelection.year == row.year,
            XbkSelection.term == row.term, XbkSelection.student_no == row.student_no,
        )
        await db.execute(
            update(XbkSelection).where(
                XbkSelection.is_deleted.is_(False),
                XbkSelection.year == row.year,
                XbkSelection.term == row.term,
                XbkSelection.student_no == row.student_no,
            ).values(is_deleted=True, updated_at=row.updated_at)
        )
        await db.commit()
    except Exception:
        await db.rollback()
        raise
    return None
