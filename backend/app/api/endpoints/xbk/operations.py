"""XBK 教务高级写入路由：按学号选课、批量调度、转班与跨学期复制。"""

from __future__ import annotations

from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import require_admin
from app.db.database import get_db
from app.schemas.xbk import (
    XbkBatchSelectionRequest,
    XbkBatchSelectionResponse,
    XbkBatchTransferRequest,
    XbkBatchTransferResponse,
    XbkByStudentSelectionUpsert,
    XbkPeriodCloneRequest,
    XbkPeriodCloneResponse,
    XbkSelectionOut,
)
from app.services.xbk.operations_service import (
    execute_batch_selections,
    upsert_selection_by_student,
)
from app.services.xbk.period_clone_service import clone_period
from app.services.xbk.selection_rules import is_active_selection_unique_violation
from app.services.xbk.transfer_service import execute_batch_transfer

router = APIRouter()


@router.put("/selections/by-student", response_model=XbkSelectionOut)
async def upsert_selection_by_student_endpoint(
    payload: XbkByStudentSelectionUpsert,
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    try:
        data = await upsert_selection_by_student(db, payload)
        await db.commit()
        return data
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


@router.post("/selections/batch", response_model=XbkBatchSelectionResponse)
async def batch_selections_endpoint(
    payload: XbkBatchSelectionRequest,
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_admin),
) -> XbkBatchSelectionResponse:
    if payload.dry_run:
        return await execute_batch_selections(db, payload)
    try:
        res = await execute_batch_selections(db, payload)
        await db.commit()
        return res
    except IntegrityError as exc:
        await db.rollback()
        if is_active_selection_unique_violation(exc):
            raise HTTPException(
                status_code=409,
                detail="批量选课触发唯一约束冲突，请刷新后重试",
            ) from exc
        raise
    except Exception:
        await db.rollback()
        raise


@router.post("/students/batch-transfer", response_model=XbkBatchTransferResponse)
async def batch_transfer_endpoint(
    payload: XbkBatchTransferRequest,
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_admin),
) -> XbkBatchTransferResponse:
    if payload.dry_run:
        return await execute_batch_transfer(db, payload)
    try:
        res = await execute_batch_transfer(db, payload)
        await db.commit()
        return res
    except Exception:
        await db.rollback()
        raise


@router.post("/periods/clone", response_model=XbkPeriodCloneResponse)
async def clone_period_endpoint(
    payload: XbkPeriodCloneRequest,
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_admin),
) -> XbkPeriodCloneResponse:
    if payload.dry_run:
        return await clone_period(db, payload)
    try:
        res = await clone_period(db, payload)
        await db.commit()
        return res
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status_code=409, detail="目标学期存在重复学号或课程代码冲突，请刷新后重试") from exc
    except Exception:
        await db.rollback()
        raise
