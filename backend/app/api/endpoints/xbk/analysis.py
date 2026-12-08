"""XBK（校本课）统计分析 API 路由层（薄控制器，查询聚合下沉至 analysis_service）。"""

from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.endpoints.xbk._common import (
    get_xbk_roster_flag,
    require_xbk_catalog_access,
    require_xbk_roster_access,
    resolve_roster_access,
)
from app.db.database import get_db
from app.schemas.xbk.academic_year import AcademicYear
from app.services.xbk import analysis_service, capacity_matrix_service

router = APIRouter()


@router.get("/summary")
async def get_summary(
    year: Optional[AcademicYear] = Query(None),
    term: Optional[str] = Query(None),
    grade: Optional[str] = Query(None),
    class_name: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
    _: Optional[Dict[str, Any]] = Depends(require_xbk_roster_access),
) -> Dict[str, Any]:
    return await analysis_service.get_summary(
        db, year=year, term=term, grade=grade, class_name=class_name
    )


@router.get("/course-stats")
async def course_stats(
    year: Optional[AcademicYear] = Query(None),
    term: Optional[str] = Query(None),
    grade: Optional[str] = Query(None),
    class_name: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
    _: Optional[Dict[str, Any]] = Depends(require_xbk_catalog_access),
    roster_flag: Optional[bool] = Depends(get_xbk_roster_flag),
) -> Dict[str, Any]:
    can_see_roster = resolve_roster_access(roster_flag, _)
    if not can_see_roster and class_name:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="当前为自助查课模式，不支持按班级查询统计",
        )
    return await analysis_service.get_course_stats(
        db,
        year=year,
        term=term,
        grade=grade,
        class_name=class_name if can_see_roster else None,
        include_virtual=can_see_roster,
    )


@router.get("/class-stats")
async def class_stats(
    year: Optional[AcademicYear] = Query(None),
    term: Optional[str] = Query(None),
    grade: Optional[str] = Query(None),
    class_name: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
    _: Optional[Dict[str, Any]] = Depends(require_xbk_roster_access),
) -> Dict[str, Any]:
    return await analysis_service.get_class_stats(
        db, year=year, term=term, grade=grade, class_name=class_name
    )


@router.get("/capacity-matrix")
async def capacity_matrix(
    year: Optional[AcademicYear] = Query(None),
    term: Optional[str] = Query(None),
    grade: Optional[str] = Query(None),
    class_name: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
    _: Optional[Dict[str, Any]] = Depends(require_xbk_roster_access),
) -> Dict[str, Any]:
    return await capacity_matrix_service.get_capacity_matrix(
        db, year=year, term=term, grade=grade, class_name=class_name
    )


@router.get("/students-with-empty-selection")
async def students_with_empty_selection(
    year: Optional[AcademicYear] = Query(None),
    term: Optional[str] = Query(None),
    grade: Optional[str] = Query(None),
    class_name: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
    _: Optional[Dict[str, Any]] = Depends(require_xbk_roster_access),
    search_text: Optional[str] = None,
    page: Optional[int] = None,
    size: Optional[int] = None,
) -> Dict[str, Any]:
    return await analysis_service.get_students_with_empty_selection(
        db,
        year=year,
        term=term,
        grade=grade,
        class_name=class_name,
        search_text=search_text,
        page=page,
        size=size,
    )


@router.get("/students-without-selection")
async def students_without_selection(
    year: Optional[AcademicYear] = Query(None),
    term: Optional[str] = Query(None),
    grade: Optional[str] = Query(None),
    class_name: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
    _: Optional[Dict[str, Any]] = Depends(require_xbk_roster_access),
    search_text: Optional[str] = None,
    page: Optional[int] = None,
    size: Optional[int] = None,
) -> Dict[str, Any]:
    return await analysis_service.get_students_without_selection(
        db,
        year=year,
        term=term,
        grade=grade,
        class_name=class_name,
        search_text=search_text,
        page=page,
        size=size,
    )
