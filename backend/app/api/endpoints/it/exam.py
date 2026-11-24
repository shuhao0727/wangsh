"""信息技术会考题库与智能阅卷系统 — API 端点"""

from pathlib import Path
from typing import Annotated, Optional
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user, get_current_user_or_none, require_admin
from app.db.database import get_db
from app.schemas.it.exam import (
    AcceptAnswerRequest,
    DrawPracticeRequest,
    ExamConfigUpdate,
    KnowledgePointUpdate,
    QuestionCreateOrUpdate,
    SaveDraftRequest,
    SingleQuestionCheckRequest,
    SubmitAttemptRequest,
)
from app.schemas.user_info import UserInfo
from app.services.it_exam import service as exam_service

router = APIRouter(prefix="/it/exam", tags=["it-exam"])
admin_router = APIRouter(prefix="/admin/it/exam", tags=["admin-it-exam"])

MAX_OFFICE_UPLOAD_BYTES = 15 * 1024 * 1024  # 15 MB


def _user_id(user: Optional[UserInfo]) -> Optional[int]:
    if not user or user.get("id") is None:
        return None
    try:
        return int(user["id"])
    except (ValueError, TypeError):
        return None


# ── 前台学生与访客端接口 ──


@router.get("/overview")
async def get_exam_overview(
    db: AsyncSession = Depends(get_db),
    current_user: Optional[UserInfo] = Depends(get_current_user_or_none),
):
    return await exam_service.get_overview(db, user_id=_user_id(current_user))


@router.post("/draw")
async def draw_exam_questions(
    req: DrawPracticeRequest,
    db: AsyncSession = Depends(get_db),
    current_user: UserInfo = Depends(get_current_user),
):
    return await exam_service.draw_practice_or_exam(db, _user_id(current_user) or 0, req)


@router.get("/attempts/active")
async def get_active_exam_attempt(
    mode: Optional[str] = Query(None, description="mock | choice | operation | comprehensive"),
    attempt_id: Annotated[Optional[int], Query(ge=1)] = None,
    db: AsyncSession = Depends(get_db),
    current_user: UserInfo = Depends(get_current_user),
):
    return {
        "attempt": await exam_service.get_active_attempt(
            db, _user_id(current_user) or 0, mode=mode, attempt_id=attempt_id
        )
    }


@router.post("/attempts/{attempt_id}/save-draft")
async def save_exam_attempt_draft(
    attempt_id: int,
    req: SaveDraftRequest,
    db: AsyncSession = Depends(get_db),
    current_user: UserInfo = Depends(get_current_user),
):
    return await exam_service.save_attempt_draft(db, _user_id(current_user) or 0, attempt_id, req)


@router.delete("/attempts/{attempt_id}")
async def discard_exam_attempt(
    attempt_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: UserInfo = Depends(get_current_user),
):
    return await exam_service.discard_active_attempt(db, _user_id(current_user) or 0, attempt_id)


@router.get("/attempts/{attempt_id}")
async def get_exam_attempt_detail(
    attempt_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: UserInfo = Depends(get_current_user),
):
    role = str(current_user.get("role_code") or "").lower()
    is_admin = role in ("admin", "super_admin")
    return await exam_service.get_attempt_detail(db, attempt_id, _user_id(current_user) or 0, is_staff=is_admin)


@router.get("/questions/{question_id}/asset")
async def download_question_asset(
    question_id: int,
    attempt_id: Optional[int] = Query(None),
    db: AsyncSession = Depends(get_db),
    current_user: UserInfo = Depends(get_current_user),
):
    role = str(current_user.get("role_code") or "").lower()
    filename, raw_bytes = await exam_service.get_question_asset(
        db,
        question_id,
        attempt_id=attempt_id,
        user_id=_user_id(current_user),
        is_admin=role in ("admin", "super_admin"),
    )
    clean_name = Path(filename).name or f"asset_{question_id}.bin"
    encoded_name = quote(clean_name, safe="")
    ext = clean_name.lower().rsplit(".", 1)[-1] if "." in clean_name else "bin"
    media_map = {
        "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "accdb": "application/msaccess",
        "mdb": "application/msaccess",
        "py": "text/x-python; charset=utf-8",
        "zip": "application/zip",
    }
    media_type = media_map.get(ext, "application/octet-stream")
    return Response(
        content=raw_bytes,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="asset_{question_id}.{ext}"; filename*=UTF-8\'\'{encoded_name}',
            "Cache-Control": "no-store",
        },
    )


@router.post("/questions/{question_id}/check")
async def check_single_question(
    question_id: int,
    req: SingleQuestionCheckRequest,
    attempt_id: Optional[int] = Query(None),
    db: AsyncSession = Depends(get_db),
    current_user: UserInfo = Depends(get_current_user),
):
    return await exam_service.check_single_question(
        db,
        user_id=_user_id(current_user) or 0,
        question_id=question_id,
        answer=req.answer,
        attempt_id=attempt_id,
        base_revision=req.base_revision,
        client_seq=req.client_seq,
        client_session_id=req.client_session_id,
    )


@router.post("/questions/{question_id}/upload-grade")
async def upload_and_grade_office_file(
    question_id: int,
    file: UploadFile = File(...),
    attempt_id: Optional[int] = Form(None),
    base_revision: Optional[int] = Form(None, ge=0),
    client_seq: Annotated[Optional[int], Form(ge=0)] = None,
    client_session_id: Annotated[Optional[str], Form(max_length=64)] = None,
    db: AsyncSession = Depends(get_db),
    current_user: UserInfo = Depends(get_current_user),
):
    """接收学生上传的 Excel (.xlsx) 或 Access (.accdb) 作答文件，在内存中即判即焚，只保留得分结果"""
    file_bytes = await file.read(MAX_OFFICE_UPLOAD_BYTES + 1)
    if len(file_bytes) > MAX_OFFICE_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="上传文件不能超过 15MB")
    if not file_bytes:
        raise HTTPException(status_code=400, detail="上传的文件为空")
    return await exam_service.grade_office_upload(
        db,
        user_id=_user_id(current_user) or 0,
        question_id=question_id,
        filename=file.filename or "submission.bin",
        file_bytes=file_bytes,
        attempt_id=attempt_id,
        base_revision=base_revision,
        client_seq=client_seq,
        client_session_id=client_session_id,
    )


@router.post("/attempts/{attempt_id}/submit")
async def submit_exam_attempt(
    attempt_id: int,
    req: SubmitAttemptRequest,
    db: AsyncSession = Depends(get_db),
    current_user: UserInfo = Depends(get_current_user),
):
    return await exam_service.submit_attempt(db, _user_id(current_user) or 0, attempt_id, req)


@router.get("/my-records")
async def get_my_exam_records(
    db: AsyncSession = Depends(get_db),
    current_user: UserInfo = Depends(get_current_user),
):
    return await exam_service.get_student_records(db, _user_id(current_user) or 0)


@router.delete("/wrong-book/{question_id}")
async def resolve_my_wrong_book_item(
    question_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: UserInfo = Depends(get_current_user),
):
    return await exam_service.resolve_wrong_book_item(db, _user_id(current_user) or 0, question_id)


# ── 管理后台接口（题库管理 + 知识点 + AI 智能体配置 + 班级成绩单导出） ──


@admin_router.get("/config")
async def get_admin_exam_config(
    db: AsyncSession = Depends(get_db),
    _admin: UserInfo = Depends(require_admin),
):
    return await exam_service.get_exam_config(db)


@admin_router.put("/config")
async def update_admin_exam_config(
    req: ExamConfigUpdate,
    db: AsyncSession = Depends(get_db),
    _admin: UserInfo = Depends(require_admin),
):
    return await exam_service.save_exam_config(
        db,
        agent_id=req.agent_id,
        enable_ai_grading=req.enable_ai_grading,
    )


@admin_router.post("/resync-seed")
async def resync_seed_question_bank(
    db: AsyncSession = Depends(get_db),
    _admin: UserInfo = Depends(require_admin),
):
    return await exam_service.ensure_seeded(db, force_resync=True)


@admin_router.get("/questions")
async def list_admin_questions(
    section_type: Optional[str] = Query(None),
    question_type: Optional[str] = Query(None),
    knowledge_tag: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    _admin: UserInfo = Depends(require_admin),
):
    return await exam_service.list_admin_questions(
        db,
        section_type=section_type,
        question_type=question_type,
        knowledge_tag=knowledge_tag,
        search=search,
        page=page,
        size=size,
    )


@admin_router.post("/questions")
async def create_admin_question(
    req: QuestionCreateOrUpdate,
    db: AsyncSession = Depends(get_db),
    _admin: UserInfo = Depends(require_admin),
):
    return await exam_service.upsert_admin_question(db, req, question_id=None)


@admin_router.put("/questions/{question_id}")
async def update_admin_question(
    question_id: int,
    req: QuestionCreateOrUpdate,
    db: AsyncSession = Depends(get_db),
    _admin: UserInfo = Depends(require_admin),
):
    return await exam_service.upsert_admin_question(db, req, question_id=question_id)


@admin_router.delete("/questions/{question_id}")
async def delete_admin_question(
    question_id: int,
    db: AsyncSession = Depends(get_db),
    _admin: UserInfo = Depends(require_admin),
):
    return await exam_service.delete_admin_question(db, question_id)


@admin_router.post("/questions/{question_id}/accept-answer")
async def accept_question_whitelist_answer(
    question_id: int,
    req: AcceptAnswerRequest,
    db: AsyncSession = Depends(get_db),
    _admin: UserInfo = Depends(require_admin),
):
    return await exam_service.append_accepted_answer(db, question_id, req)


@admin_router.get("/knowledge-points")
async def list_admin_knowledge_points(
    db: AsyncSession = Depends(get_db),
    _admin: UserInfo = Depends(require_admin),
):
    return {"items": await exam_service.list_admin_knowledge_points(db)}


@admin_router.put("/knowledge-points/{kp_id}")
async def update_admin_knowledge_point(
    kp_id: int,
    req: KnowledgePointUpdate,
    db: AsyncSession = Depends(get_db),
    _admin: UserInfo = Depends(require_admin),
):
    return await exam_service.update_knowledge_point(db, kp_id, req)


@admin_router.get("/analytics")
async def get_admin_exam_analytics(
    class_name: Optional[str] = Query(None),
    study_year: Optional[str] = Query(None),
    mode: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
    _admin: UserInfo = Depends(require_admin),
):
    return await exam_service.get_admin_analytics(
        db,
        class_name=class_name,
        study_year=study_year,
        mode=mode,
        page=page,
        page_size=page_size,
    )


@admin_router.get("/analytics/export")
async def export_admin_exam_analytics(
    class_name: Optional[str] = Query(None),
    study_year: Optional[str] = Query(None),
    mode: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
    _admin: UserInfo = Depends(require_admin),
):
    filename, raw_bytes = await exam_service.export_admin_analytics_excel(
        db, class_name=class_name, study_year=study_year, mode=mode
    )
    encoded_name = quote(filename, safe="")
    return Response(
        content=raw_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f'attachment; filename="it_exam_report.xlsx"; filename*=UTF-8\'\'{encoded_name}',
            "Cache-Control": "no-store",
        },
    )


@admin_router.get("/attempts/{attempt_id}")
async def get_admin_attempt_detail(
    attempt_id: int,
    db: AsyncSession = Depends(get_db),
    admin: UserInfo = Depends(require_admin),
):
    return await exam_service.get_attempt_detail(db, attempt_id, _user_id(admin) or 0, is_staff=True)
