"""XBK（校本课）统计分析 API 路由层（薄控制器，查询聚合下沉至 analysis_service）。"""

from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.endpoints.xbk._common import require_xbk_access
from app.db.database import get_db
from app.schemas.xbk.academic_year import AcademicYear
from app.services.xbk import analysis_service

router = APIRouter()


@router.get("/summary")
async def get_summary(
    year: Optional[AcademicYear] = Query(None),
    term: Optional[str] = Query(None),
    grade: Optional[str] = Query(None),
    class_name: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
    _: Optional[Dict[str, Any]] = Depends(require_xbk_access),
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
    _: Optional[Dict[str, Any]] = Depends(require_xbk_access),
) -> Dict[str, Any]:
    return await analysis_service.get_course_stats(
        db, year=year, term=term, grade=grade, class_name=class_name
    )


@router.get("/class-stats")
async def class_stats(
    year: Optional[AcademicYear] = Query(None),
    term: Optional[str] = Query(None),
    grade: Optional[str] = Query(None),
    class_name: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
    _: Optional[Dict[str, Any]] = Depends(require_xbk_access),
) -> Dict[str, Any]:
    return await analysis_service.get_class_stats(
        db, year=year, term=term, grade=grade, class_name=class_name
    )


@router.get("/students-with-empty-selection")
async def students_with_empty_selection(
    year: Optional[AcademicYear] = Query(None),
    term: Optional[str] = Query(None),
    grade: Optional[str] = Query(None),
    class_name: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
    _: Optional[Dict[str, Any]] = Depends(require_xbk_access),
) -> Dict[str, Any]:
    return await analysis_service.get_students_with_empty_selection(
        db, year=year, term=term, grade=grade, class_name=class_name
    )


@router.get("/students-without-selection")
async def students_without_selection(
    year: Optional[AcademicYear] = Query(None),
    term: Optional[str] = Query(None),
    grade: Optional[str] = Query(None),
    class_name: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
    _: Optional[Dict[str, Any]] = Depends(require_xbk_access),
) -> Dict[str, Any]:
    return await analysis_service.get_students_without_selection(
        db, year=year, term=term, grade=grade, class_name=class_name
    )
