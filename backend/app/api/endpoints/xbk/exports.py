from datetime import datetime
import re
from typing import Any, Dict, Optional
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import require_admin
from app.db.database import get_db
from app.schemas.xbk.academic_year import AcademicYear, split_academic_year
from app.services.xbk.exports.class_distribution import build_class_distribution_xlsx
from app.services.xbk.exports.common import format_grade_class_label
from app.services.xbk.exports.course_selection import (
    CourseSelectionExportConflict,
    CourseSelectionExportScopeError,
    build_student_course_selection_xlsx,
)
from app.services.xbk.exports.teacher_distribution import build_teacher_distribution_xlsx


def _sanitize_part(value: Optional[str]) -> str:
    return re.sub(r'[\\/:*?"<>|\r\n]+', "_", str(value or "").strip())


router = APIRouter()


@router.get("/export/{export_type}")
async def export_tables(
    export_type: str,
    year: AcademicYear = Query(...),
    term: str = Query(...),
    grade: Optional[str] = Query(None),
    class_name: Optional[str] = Query(None),
    year_start: Optional[int] = Query(None, alias="yearStart"),
    year_end: Optional[int] = Query(None, alias="yearEnd"),
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_admin),
) -> StreamingResponse:
    if export_type not in ["course-selection", "distribution", "teacher-distribution"]:
        raise HTTPException(status_code=400, detail="不支持的导出类型")

    if export_type == "course-selection":
        try:
            output = await build_student_course_selection_xlsx(
                db, year, term, class_name, year_start, year_end, grade=grade,
            )
        except CourseSelectionExportScopeError as exc:
            # 筛选后没有匹配班级：明确 422，不下载空工作簿。
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        except CourseSelectionExportConflict as exc:
            # 同一学生多门有效选课，工作簿无法表达三态，保持原有安全拒绝。
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        prefix = "学生选课表"
    elif export_type == "distribution":
        output = await build_class_distribution_xlsx(db, year, term, grade, class_name, year_start, year_end)
        prefix = "各班分发表"
    else:
        output = await build_teacher_distribution_xlsx(db, year, term, class_name, year_start, year_end, grade=grade)
        prefix = "教师分发表"

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    start_year, end_year = split_academic_year(year)
    ys = year_start if year_start is not None else start_year
    ye = year_end if year_end is not None else end_year
    parts = [prefix, f"{ys}-{ye}", _sanitize_part(term) or "学期"]
    scope_part = _sanitize_part(format_grade_class_label(grade, class_name))
    if scope_part:
        parts.append(scope_part)
    parts.append(timestamp)
    filename = "_".join(parts) + ".xlsx"
    fallback_name = f"xbk_export_{timestamp}.xlsx"
    quoted = quote(filename, safe="")
    headers = {"Content-Disposition": f"attachment; filename=\"{fallback_name}\"; filename*=UTF-8''{quoted}"}
    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers=headers,
    )
