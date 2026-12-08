"""Celery Typst 编译作业跟踪、错误映射与结果定位辅助模块。"""

import asyncio
import os
from collections import OrderedDict
from typing import Any, Optional

from fastapi import HTTPException, status
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.services.informatics.typst_notes import (
    TypstCompileError,
    TypstCompileTimeoutError,
    TypstCompilerUnavailableError,
    TypstNoteDeletedError,
)
from app.utils.cache import cache
from app.utils.typst_pdf_storage import abs_pdf_path, pdf_rel_path

_COMPILE_JOB_TTL_SECONDS = 3600
_KNOWN_COMPILE_JOBS_MAX = 500
_known_compile_jobs: OrderedDict[str, int] = OrderedDict()


async def register_compile_job(job_id: str, note_id: int) -> None:
    _known_compile_jobs[job_id] = int(note_id)
    _known_compile_jobs.move_to_end(job_id)
    while len(_known_compile_jobs) > _KNOWN_COMPILE_JOBS_MAX:
        _known_compile_jobs.popitem(last=False)
    try:
        await cache.set(f"typst:compile:job:{job_id}", str(note_id), expire=_COMPILE_JOB_TTL_SECONDS)
    except Exception:
        pass


async def is_known_compile_job(job_id: str) -> bool:
    if job_id in _known_compile_jobs:
        return True
    try:
        return (await cache.get(f"typst:compile:job:{job_id}")) is not None
    except Exception:
        return False


def map_compile_http_error(exc: Exception, *, from_celery: bool = False) -> HTTPException:
    detail = str(exc) or "Typst 编译失败"
    if isinstance(exc, TypstNoteDeletedError):
        return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=detail)
    if isinstance(exc, TypstCompileTimeoutError) or "TimeoutError" in type(exc).__name__ or "编译超时" in detail:
        return HTTPException(status_code=status.HTTP_504_GATEWAY_TIMEOUT, detail=detail)
    if isinstance(exc, TypstCompilerUnavailableError) or "未安装 typst" in detail:
        return HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=detail)
    if isinstance(exc, TypstCompileError) or "入口文件不存在" in detail or "typst 编译" in detail.lower():
        return HTTPException(status_code=422, detail=detail)
    if from_celery:
        return HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=f"异步编译失败: {detail}")
    return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=detail)


async def existing_abs_pdf_path(rel_path: Optional[str]) -> Optional[str]:
    if not rel_path:
        return None
    try:
        p = abs_pdf_path(settings.TYPST_PDF_STORAGE_DIR, rel_path)
        if await asyncio.to_thread(os.path.exists, p):
            return p
    except Exception:
        pass
    return None


async def resolve_note_pdf_after_celery(db: AsyncSession, note: Any, res_dict: Any) -> Optional[str]:
    disk_path = await existing_abs_pdf_path(getattr(note, "compiled_pdf_path", None))
    if disk_path:
        return disk_path
    if isinstance(res_dict, dict) and "compiled_hash" in res_dict:
        compiled_hash = str(res_dict["compiled_hash"] or "")
        if compiled_hash:
            rel = pdf_rel_path(note.id, compiled_hash)
            disk_path = await existing_abs_pdf_path(rel)
            if disk_path:
                note.compiled_pdf_path = rel
                note.compiled_hash = compiled_hash
                await db.commit()
                return disk_path
    return None


def pdf_file_response(path: str, filename: str) -> FileResponse:
    return FileResponse(
        path,
        media_type="application/pdf",
        filename=filename,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


async def compile_via_celery(db: AsyncSession, note: Any, compile_task: Any) -> tuple[Optional[str], Optional[bytes]]:
    async_result = await asyncio.to_thread(compile_task.delay, note.id)
    try:
        res_dict = await asyncio.to_thread(async_result.get, timeout=180)
    except Exception as exc:
        try:
            await asyncio.to_thread(async_result.forget)
        except Exception:
            pass
        raise map_compile_http_error(exc, from_celery=True) from exc

    await db.refresh(note)
    disk_path = await resolve_note_pdf_after_celery(db, note, res_dict)
    if disk_path:
        return disk_path, None
    if getattr(note, "compiled_pdf", None):
        return None, bytes(note.compiled_pdf)
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="编译任务完成但未找到输出 PDF，请检查共享存储卷配置",
    )


def fetch_compile_job_snapshot(celery_app: Any, job_id: str) -> tuple[str, Any, Any]:
    r = celery_app.AsyncResult(job_id)
    state = str(getattr(r, "state", "PENDING") or "PENDING")
    info = getattr(r, "info", None)
    result = None
    if state == "SUCCESS":
        try:
            result = r.get(timeout=0.1)
        except Exception:
            result = None
    return state, info, result
