"""XBK 自助查课端点：防止全校名册枚举的本人选课查询。"""

import hashlib
from typing import Annotated, Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from pydantic import BaseModel
from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import is_staff_user, require_registered_user
from app.core.session_guard import extract_client_ip
from app.db.database import get_db
from app.models import XbkCourse, XbkSelection, XbkStudent
from app.schemas.user_info import UserInfo
from app.schemas.xbk.academic_year import AcademicYear
from app.schemas.xbk.validation import Text20, Text50
from app.services.xbk.public_config import XbkPublicConfigService
from app.utils.rate_limit import rate_limiter

from ._common import UNSELECTED_COURSE_CODES, require_xbk_catalog_access

router = APIRouter()

_TARGET_LOOKUP_LIMIT = 10
_IP_BURST_LOOKUP_LIMIT = 120
_LOOKUP_WINDOW_SECONDS = 60.0
_LOOKUP_NOT_FOUND = "未查到匹配的选课记录，请核对学年、学期、学号与姓名"


class XbkPublicLookupRequest(BaseModel):
    year: AcademicYear
    term: Text20
    student_no: Text50
    name: Text50


class XbkPublicLookupResponse(BaseModel):
    year: str
    term: str
    grade: Optional[str] = None
    class_name: str
    student_no: str
    name: str
    status: str
    selection_status: str
    course_code: Optional[str] = None
    course_name: Optional[str] = None
    teacher: Optional[str] = None
    location: Optional[str] = None


def _target_digest(year: str, term: str, student_no: str) -> str:
    raw = f"{year}:{term}:{student_no}".encode("utf-8")
    return hashlib.sha256(raw).hexdigest()[:16]


def _selection_status_fields(
    student: XbkStudent,
    selection: Optional[XbkSelection],
    course: Optional[XbkCourse],
) -> Dict[str, Optional[str]]:
    stu_status = str(getattr(student, "status", "active") or "active")
    if stu_status == "suspended":
        return {"selection_status": "休学", "course_code": "休学", "course_name": "休学"}
    if stu_status == "exempt":
        return {"selection_status": "免修", "course_code": "免修", "course_name": "免修"}
    if not selection or selection.course_code in UNSELECTED_COURSE_CODES:
        return {"selection_status": "未选", "course_code": "未选", "course_name": "未选"}
    return {
        "selection_status": "已选",
        "course_code": str(selection.course_code),
        "course_name": str(course.course_name) if course else str(selection.course_code),
    }


async def _query_student_lookup(
    db: AsyncSession,
    *,
    year: str,
    term: str,
    student_no: str,
    name: Optional[str],
) -> Optional[XbkPublicLookupResponse]:
    conditions = [
        XbkStudent.is_deleted.is_(False),
        XbkStudent.year == year,
        XbkStudent.term == term,
        XbkStudent.student_no == student_no,
    ]
    if name is not None:
        conditions.append(XbkStudent.name == name)
    stmt = (
        select(XbkStudent, XbkSelection, XbkCourse)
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
        .where(*conditions)
        .limit(1)
    )
    row = (await db.execute(stmt)).first()
    if row is None:
        return None
    student, selection, course = row
    fields = _selection_status_fields(student, selection, course)
    is_selected = fields["selection_status"] == "已选"
    return XbkPublicLookupResponse(
        year=str(student.year),
        term=str(student.term),
        grade=str(student.grade) if student.grade else None,
        class_name=str(student.class_name),
        student_no=str(student.student_no),
        name=str(student.name),
        status=str(getattr(student, "status", "active") or "active"),
        selection_status=fields["selection_status"] or "未选",
        course_code=fields["course_code"],
        course_name=fields["course_name"],
        teacher=str(course.teacher) if is_selected and course and course.teacher else None,
        location=str(course.location) if is_selected and course and course.location else None,
    )


@router.post("/lookup", response_model=XbkPublicLookupResponse)
async def lookup_self_selection(
    payload: XbkPublicLookupRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    _: Optional[Dict[str, Any]] = Depends(require_xbk_catalog_access),
) -> XbkPublicLookupResponse:
    """自助查课：精确核对学年、学期、学号与姓名，带双层滑窗限流防枚举。"""
    response.headers["Cache-Control"] = "no-store"
    ip = extract_client_ip(request) if request is not None else "local"
    digest = _target_digest(str(payload.year), payload.term, payload.student_no)
    await rate_limiter.check_window(
        f"xbk-lookup-target:{ip}:{digest}",
        _TARGET_LOOKUP_LIMIT,
        _LOOKUP_WINDOW_SECONDS,
    )
    await rate_limiter.check_window(
        f"xbk-lookup-ip:{ip}",
        _IP_BURST_LOOKUP_LIMIT,
        _LOOKUP_WINDOW_SECONDS,
    )
    result = await _query_student_lookup(
        db,
        year=payload.year,
        term=payload.term,
        student_no=payload.student_no,
        name=payload.name,
    )
    if result is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=_LOOKUP_NOT_FOUND)
    return result


@router.get("/my-selection", response_model=XbkPublicLookupResponse)
async def get_my_selection(
    response: Response,
    year: Annotated[AcademicYear, Query(...)],
    term: Annotated[Text20, Query(...)],
    db: AsyncSession = Depends(get_db),
    user: UserInfo = Depends(require_registered_user),
) -> XbkPublicLookupResponse:
    """已登录学生一键查询本人选课结果。"""
    response.headers["Cache-Control"] = "no-store"
    if not is_staff_user(user):
        config = await XbkPublicConfigService.get_config(db)
        if not config["enabled"]:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="XBK 未开放")
    student_no = str(user.get("student_id") or "").strip()
    lookup_name: Optional[str] = None
    if not student_no and str(user.get("role_code") or "").lower() == "student":
        student_no = str(user.get("username") or "").strip()
        lookup_name = str(user.get("full_name") or "").strip() or None
        if not lookup_name:
            student_no = ""
    if not student_no:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="当前账号未关联学号，请使用下方自助查询输入学号与姓名",
        )
    result = await _query_student_lookup(
        db,
        year=year,
        term=term,
        student_no=student_no,
        name=lookup_name,
    )
    if result is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=_LOOKUP_NOT_FOUND)
    return result
