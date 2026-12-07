"""公开课资源包托管、通用数据中转、流式 AI 助教与后台调试工作台 API 端点。"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Dict, Optional
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user_or_none, is_admin_user, require_admin
from app.core.session_guard import extract_client_ip
from app.db.database import get_db
from app.models.it.open_lesson import ItOpenLesson
from app.schemas.it.open_lesson import (
    OpenLessonBindableAgent,
    RelayBatchActivateRequest,
    RelayBatchCreateRequest,
    RelayPushRequest,
    RelayStateUpdateRequest,
    RelayTutorChatRequest,
    StudioAiDebugRequest,
    StudioApplyPatchesRequest,
    StudioRestoreRequest,
    StudioSaveFileRequest,
)
from app.schemas.user_info import UserInfo
from app.services.agents.chat_blocking import run_agent_chat_blocking
from app.services.agents.chat_stream import (
    _StreamSetupError,
    prepare_agent_stream,
    stream_agent_chat,
)
from app.services.it import open_lesson_packages as pkg_service
from app.services.it import open_lesson_relay as relay_service
from app.services.it.open_lesson_sandbox_shim import (
    HOSTED_CONTENT_SECURITY_POLICY as _HOSTED_CONTENT_SECURITY_POLICY,
    build_hosted_response,
)
from app.services.it import open_lesson_studio as studio_service
from app.services.it import open_lessons as lesson_service
from app.utils.rate_limit import rate_limiter

router = APIRouter(prefix="/it/open-lessons", tags=["it-open-lessons-relay"])
admin_router = APIRouter(
    prefix="/admin/it/open-lessons",
    dependencies=[Depends(require_admin)],
    tags=["admin-it-open-lessons-studio"],
)

_SSE_HEADERS = {
    "Cache-Control": "no-cache",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
}


def _is_admin(user: Optional[UserInfo]) -> bool:
    return is_admin_user(user)


async def _enforce_relay_rate_limit(
    request: Request,
    scope: str,
    *,
    ip_limit: int,
    client_id: Optional[str] = None,
    client_limit: int = 0,
) -> None:
    ip = extract_client_ip(request)
    await rate_limiter.check_window(f"ol-{scope}-ip:{ip}", limit=ip_limit, window_seconds=60)
    if client_limit > 0 and client_id:
        safe_cid = client_id.strip()[:64]
        if safe_cid:
            await rate_limiter.check_window(
                f"ol-{scope}-cid:{safe_cid}", limit=client_limit, window_seconds=60
            )


async def _enforce_tutor_budget(
    request: Request,
    lesson_code: str,
    current_user: Optional[UserInfo],
    client_id: Optional[str],
) -> None:
    """公开课 AI 助教防刷三道限额：单 IP 分钟窗 + 绑定 IP/用户的个体分钟窗 + 单课每日总预算。"""
    ip = extract_client_ip(request)
    ip_limit = int(getattr(settings, "OPEN_LESSON_TUTOR_IP_LIMIT_PER_MIN", 60) or 60)
    daily_limit = int(getattr(settings, "OPEN_LESSON_TUTOR_DAILY_LIMIT", 500) or 500)

    await rate_limiter.check_window(f"ol-tutor-ip:{ip}", limit=ip_limit, window_seconds=60)

    if current_user and current_user.get("id"):
        actor_key = f"ol-tutor-uid:{int(current_user['id'])}"
    else:
        safe_cid = (client_id or "").strip()[:64] or "anon"
        actor_key = f"ol-tutor-cid:{ip}:{safe_cid}"
    await rate_limiter.check_window(actor_key, limit=10, window_seconds=60)

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    try:
        await rate_limiter.check_window(
            f"ol-tutor-daily:{lesson_code}:{today}",
            limit=daily_limit,
            window_seconds=86400,
        )
    except HTTPException as exc:
        if exc.status_code == status.HTTP_429_TOO_MANY_REQUESTS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="该公开课今日 AI 助教调用已达上限，请明日再试或联系教师",
            ) from exc
        raise


# ── 公开课学习页元数据与托管静态资源 ──────────────────────────────────


@router.get("/public/{code}")
async def get_public_lesson_detail(
    code: str,
    response: Response,
    db: AsyncSession = Depends(get_db),
    current_user: Optional[UserInfo] = Depends(get_current_user_or_none),
):
    response.headers["Cache-Control"] = "no-store"
    return await relay_service.get_public_lesson_info(
        db, code, require_enabled=not _is_admin(current_user)
    )


@router.get("/hosted/{code}/teacher")
async def serve_hosted_teacher_entry(
    code: str,
    db: AsyncSession = Depends(get_db),
    _admin: UserInfo = Depends(require_admin),
):
    lesson = await relay_service.get_lesson_by_code(db, code, require_enabled=False)
    if not lesson.teacher_entry:
        raise HTTPException(status_code=404, detail="该公开课未配置教师端页面")
    file_path, media_type = pkg_service.resolve_hosted_file(
        lesson.code, int(lesson.package_version or 0), lesson.teacher_entry
    )
    return build_hosted_response(file_path, media_type, allow_public_cors=False)


@router.get("/hosted/{code}/{file_path:path}")
async def serve_hosted_package_file(
    code: str,
    file_path: str,
    db: AsyncSession = Depends(get_db),
    current_user: Optional[UserInfo] = Depends(get_current_user_or_none),
):
    admin = _is_admin(current_user)
    lesson = await relay_service.get_lesson_by_code(db, code, require_enabled=not admin)
    clean_req = pkg_service.normalize_entry_path(file_path)
    is_teacher_file = bool(lesson.teacher_entry and clean_req == lesson.teacher_entry)
    if is_teacher_file and not admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="教师端页面仅管理员可访问")
    resolved, media_type = pkg_service.resolve_hosted_file(
        lesson.code, int(lesson.package_version or 0), file_path
    )
    return build_hosted_response(resolved, media_type, allow_public_cors=not is_teacher_file)


# ── 4 个极简通用中转接口 + SSE + 分班 + 课堂 AI 助教 ──────────────────


@router.post("/relay/{code}/push")
async def relay_push(
    code: str,
    req: RelayPushRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_user: Optional[UserInfo] = Depends(get_current_user_or_none),
):
    await _enforce_relay_rate_limit(request, "push", ip_limit=300, client_id=req.client_id, client_limit=60)
    lesson = await relay_service.get_lesson_by_code(db, code, require_enabled=not _is_admin(current_user))
    return await relay_service.push_submission(db, lesson, req)


@router.get("/relay/{code}/list")
async def relay_list(
    code: str,
    response: Response,
    batch_id: Optional[int] = Query(default=None),
    limit: int = Query(default=500, ge=1, le=2000),
    db: AsyncSession = Depends(get_db),
    current_user: Optional[UserInfo] = Depends(get_current_user_or_none),
):
    response.headers["Cache-Control"] = "no-store"
    lesson = await relay_service.get_lesson_by_code(db, code, require_enabled=not _is_admin(current_user))
    return await relay_service.list_submissions(db, lesson, batch_id=batch_id, limit=limit)


@router.get("/relay/{code}/state")
async def relay_get_state(
    code: str,
    response: Response,
    batch_id: Optional[int] = Query(default=None),
    db: AsyncSession = Depends(get_db),
    current_user: Optional[UserInfo] = Depends(get_current_user_or_none),
):
    response.headers["Cache-Control"] = "no-store"
    lesson = await relay_service.get_lesson_by_code(db, code, require_enabled=not _is_admin(current_user))
    return await relay_service.get_batch_state(db, lesson, batch_id=batch_id)


@router.put("/relay/{code}/state")
async def relay_put_state(
    code: str,
    req: RelayStateUpdateRequest,
    db: AsyncSession = Depends(get_db),
    _admin: UserInfo = Depends(require_admin),
):
    lesson = await relay_service.get_lesson_by_code(db, code, require_enabled=False)
    return await relay_service.update_batch_state(
        db, lesson, req.state, batch_id=req.batch_id, merge=req.merge
    )


@router.delete("/relay/{code}/clear")
async def relay_clear(
    code: str,
    batch_id: Optional[int] = Query(default=None),
    db: AsyncSession = Depends(get_db),
    _admin: UserInfo = Depends(require_admin),
):
    lesson = await relay_service.get_lesson_by_code(db, code, require_enabled=False)
    return await relay_service.clear_batch_submissions(db, lesson, batch_id=batch_id)


@router.get("/relay/{code}/events")
async def relay_events_stream(
    code: str,
    db: AsyncSession = Depends(get_db),
    current_user: Optional[UserInfo] = Depends(get_current_user_or_none),
):
    lesson = await relay_service.get_lesson_by_code(db, code, require_enabled=not _is_admin(current_user))
    lesson_code = lesson.code
    await db.close()
    return StreamingResponse(
        relay_service.stream_relay_events(lesson_code),
        media_type="text/event-stream",
        headers=_SSE_HEADERS,
    )


@router.get("/relay/{code}/batches")
async def relay_list_batches(
    code: str,
    response: Response,
    db: AsyncSession = Depends(get_db),
    _admin: UserInfo = Depends(require_admin),
):
    response.headers["Cache-Control"] = "no-store"
    lesson = await relay_service.get_lesson_by_code(db, code, require_enabled=False)
    return await relay_service.list_batches(db, lesson)


@router.post("/relay/{code}/batches", status_code=status.HTTP_201_CREATED)
async def relay_create_batch(
    code: str,
    req: RelayBatchCreateRequest,
    db: AsyncSession = Depends(get_db),
    _admin: UserInfo = Depends(require_admin),
):
    lesson = await relay_service.get_lesson_by_code(db, code, require_enabled=False)
    return await relay_service.create_batch(db, lesson, req.label, activate=req.activate)


@router.put("/relay/{code}/batches/active")
async def relay_activate_batch(
    code: str,
    req: RelayBatchActivateRequest,
    db: AsyncSession = Depends(get_db),
    _admin: UserInfo = Depends(require_admin),
):
    lesson = await relay_service.get_lesson_by_code(db, code, require_enabled=False)
    return await relay_service.activate_batch(db, lesson, req.batch_id)


@router.get("/relay/{code}/export")
async def relay_export_csv(
    code: str,
    batch_id: Optional[int] = Query(default=None),
    db: AsyncSession = Depends(get_db),
    _admin: UserInfo = Depends(require_admin),
):
    lesson = await relay_service.get_lesson_by_code(db, code, require_enabled=False)
    filename, content = await relay_service.export_batch_csv(db, lesson, batch_id=batch_id)
    encoded = quote(filename, safe="")
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f"attachment; filename=\"open_lesson.csv\"; filename*=UTF-8''{encoded}",
            "Cache-Control": "no-store",
        },
    )


@router.post("/relay/{code}/tutor/stream")
async def relay_tutor_stream(
    code: str,
    req: RelayTutorChatRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_user: Optional[UserInfo] = Depends(get_current_user_or_none),
):
    lesson = await relay_service.get_lesson_by_code(db, code, require_enabled=not _is_admin(current_user))
    if not lesson.tutor_agent_id:
        raise HTTPException(status_code=400, detail="该公开课未绑定学习助教智能体")
    await _enforce_tutor_budget(request, lesson.code, current_user, req.client_id)

    history = [{"role": m.role, "content": m.content} for m in req.history[-16:]]
    try:
        prepared = await prepare_agent_stream(
            db,
            int(lesson.tutor_agent_id),
            req.message,
            history=history,
            allow_inactive=True,
        )
    except _StreamSetupError as exc:
        raise HTTPException(status_code=503, detail=str(exc.err.get("message") or "助教智能体暂不可用"))

    agent_id = int(lesson.tutor_agent_id)
    user_label = (
        f"user-{current_user.get('id')}"
        if current_user and current_user.get("id")
        else f"guest-{req.client_id or extract_client_ip(request)}"
    )
    await db.close()
    return StreamingResponse(
        stream_agent_chat(
            None,
            agent_id,
            req.message,
            user=user_label,
            prepared=prepared,
        ),
        media_type="text/event-stream",
        headers=_SSE_HEADERS,
    )


@router.post("/relay/{code}/ai")
async def relay_tutor_blocking(
    code: str,
    req: RelayTutorChatRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_user: Optional[UserInfo] = Depends(get_current_user_or_none),
):
    lesson = await relay_service.get_lesson_by_code(db, code, require_enabled=not _is_admin(current_user))
    if not lesson.tutor_agent_id:
        raise HTTPException(status_code=400, detail="该公开课未绑定学习助教智能体")
    await _enforce_tutor_budget(request, lesson.code, current_user, req.client_id)
    try:
        reply = await run_agent_chat_blocking(
            db,
            agent_id=int(lesson.tutor_agent_id),
            message=req.message,
            allow_inactive=True,
        )
    except ValueError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {"reply": reply or ""}


# ── 管理后台：资源包上传、文件浏览、AI 局部调试与还原 ──────────────────


async def _get_admin_lesson(db: AsyncSession, lesson_id: int) -> ItOpenLesson:
    lesson = await db.get(ItOpenLesson, lesson_id)
    if lesson is None:
        raise HTTPException(status_code=404, detail="公开课不存在")
    return lesson


@admin_router.get("/agents", response_model=list[OpenLessonBindableAgent])
async def admin_list_bindable_agents(db: AsyncSession = Depends(get_db)):
    return await lesson_service.list_bindable_agents(db)


@admin_router.post("/lessons/{lesson_id}/package")
async def admin_upload_lesson_package(
    lesson_id: int,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
):
    raw = await file.read(pkg_service.MAX_PACKAGE_ZIP_BYTES + 1)
    return await lesson_service.upload_lesson_package(db, lesson_id, raw)


@admin_router.get("/lessons/{lesson_id}/files")
async def admin_list_lesson_files(
    lesson_id: int,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    lesson = await _get_admin_lesson(db, lesson_id)
    ver = int(lesson.package_version or 0)
    files = pkg_service.list_package_files(lesson.code, ver) if ver > 0 else []
    backups = pkg_service.backup_state_flags(lesson.code, ver) if ver > 0 else {"has_prev": False, "has_orig": False}
    return {
        "lesson_id": lesson.id,
        "code": lesson.code,
        "package_version": ver,
        "student_entry": lesson.student_entry,
        "teacher_entry": lesson.teacher_entry,
        "files": files,
        "backups": backups,
        "relay_prompt": studio_service.build_relay_prompt_snippet(lesson.code),
    }


@admin_router.get("/lessons/{lesson_id}/file")
async def admin_read_lesson_file(
    lesson_id: int,
    path: str = Query(..., min_length=1),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, str]:
    lesson = await _get_admin_lesson(db, lesson_id)
    content = pkg_service.read_package_text_file(lesson.code, int(lesson.package_version or 0), path)
    return {"path": path, "content": content}


@admin_router.put("/lessons/{lesson_id}/file")
async def admin_save_lesson_file(
    lesson_id: int,
    req: StudioSaveFileRequest,
    db: AsyncSession = Depends(get_db),
):
    lesson = await _get_admin_lesson(db, lesson_id)
    ver = int(lesson.package_version or 0)
    pkg_service.write_package_text_file(lesson.code, ver, req.path, req.content)
    return {"saved": True, "path": req.path, "backups": pkg_service.backup_state_flags(lesson.code, ver)}


@admin_router.post("/lessons/{lesson_id}/debug-ai")
async def admin_studio_ai_debug(
    lesson_id: int,
    req: StudioAiDebugRequest,
    db: AsyncSession = Depends(get_db),
):
    lesson = await _get_admin_lesson(db, lesson_id)
    return await studio_service.run_studio_ai_debug(
        db,
        lesson,
        agent_id=req.agent_id,
        instruction=req.instruction,
        target_files=req.target_files,
        console_logs=req.console_logs,
    )


@admin_router.post("/lessons/{lesson_id}/apply-patches")
async def admin_studio_apply_patches(
    lesson_id: int,
    req: StudioApplyPatchesRequest,
    db: AsyncSession = Depends(get_db),
):
    lesson = await _get_admin_lesson(db, lesson_id)
    ver = int(lesson.package_version or 0)
    updated = pkg_service.apply_text_patches(
        lesson.code,
        ver,
        [p.model_dump() for p in req.patches],
    )
    return {
        "applied": True,
        "updated_files": updated,
        "backups": pkg_service.backup_state_flags(lesson.code, ver),
    }


@admin_router.post("/lessons/{lesson_id}/restore")
async def admin_studio_restore(
    lesson_id: int,
    req: StudioRestoreRequest,
    db: AsyncSession = Depends(get_db),
):
    lesson = await _get_admin_lesson(db, lesson_id)
    ver = int(lesson.package_version or 0)
    pkg_service.restore_package_backup(lesson.code, ver, req.target)
    return {
        "restored": True,
        "target": req.target,
        "backups": pkg_service.backup_state_flags(lesson.code, ver),
    }
