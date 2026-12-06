import uuid
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from loguru import logger
from pydantic import BaseModel, Field

from app.core.deps import require_user
from app.core.celery_app import celery_app
from app.core.config import settings
from app.utils.cache import cache
from app.api.pythonlab.constants import (
    ACTIVE_STATUSES,
    CACHE_KEY_SESSION_PREFIX,
    CACHE_KEY_USER_SESSIONS_PREFIX,
    DEFAULT_SESSION_TTL,
    DEFAULT_UNATTACHED_TTL,
    INACTIVE_STATUSES,
    SESSION_STATUS_PENDING,
    SESSION_STATUS_TERMINATED,
    SESSION_STATUS_TERMINATING,
    WS_MAX_DAP_MSG_BYTES,
    WS_MAX_STDOUT_KB,
)
from app.api.pythonlab.session_state import (
    StopDispatchError,
    dispatch_session_stop,
    is_stop_confirmed,
    is_stop_in_progress,
    read_session_snapshot,
)
from app.api.pythonlab.utils import now_iso, sha256_text

router = APIRouter()
PYTHONLAB_V2_PREFIX = "/api/v2/pythonlab"

def _public_host(request: Request) -> str:
    xf = request.headers.get("x-forwarded-host") or request.headers.get("host")
    v = (xf or "").split(",")[0].strip()
    if not v:
        return str(getattr(request.url, "hostname", "") or "") or "127.0.0.1"
    if ":" in v:
        return v.split(":", 1)[0].strip() or "127.0.0.1"
    return v

def _rewrite_dap_host_for_client(meta: Dict[str, Any], request: Request) -> Dict[str, Any]:
    v = dict(meta or {})
    dap_host = str(v.get("dap_host") or "").strip()
    if dap_host == "host.docker.internal":
        v["dap_host"] = _public_host(request)
    return v


def _session_ws_path(request: Request, session_id: str) -> str:
    path = str(request.url.path or "").strip()
    prefix = path.rsplit("/sessions", 1)[0] if path.endswith("/sessions") else ""
    if not prefix:
        prefix = PYTHONLAB_V2_PREFIX
    return f"{prefix}/sessions/{session_id}/ws"


def _can_remove_session_index(meta: Dict[str, Any]) -> bool:
    state = str(meta.get("status") or "").upper()
    return state in INACTIVE_STATUSES and (
        state != SESSION_STATUS_TERMINATED or is_stop_confirmed(meta)
    )


async def _cleanup_and_count_active_sessions(user_id: int) -> int:
    client = await cache.get_client()
    user_sessions_key = f"{CACHE_KEY_USER_SESSIONS_PREFIX}:{user_id}:sessions"
    try:
        members = list(await client.smembers(user_sessions_key) or [])
    except Exception:
        members = []

    active = 0
    for sid in members:
        if not sid:
            continue
        meta = await cache.get(f"{CACHE_KEY_SESSION_PREFIX}:{sid}")
        if not meta:
            try:
                celery_app.send_task("app.tasks.pythonlab.stop_session", args=[sid])
            except Exception:
                pass
            try:
                await client.srem(user_sessions_key, sid)
            except Exception:
                pass
            continue
        if _can_remove_session_index(meta):
            await _discard_session_member(client, user_sessions_key, sid)
        elif str(meta.get("status") or "").upper() in ACTIVE_STATUSES:
            active += 1
    return active


class DebugLimits(BaseModel):
    cpu_ms: int = Field(default=30000, ge=1000, le=300000)
    wall_ms: int = Field(default=600000, ge=1000, le=3600000)
    memory_mb: int = Field(
        default_factory=lambda: max(32, int(getattr(settings, "PYTHONLAB_DEFAULT_MEMORY_MB", 512) or 512)),
        ge=32,
        le=4096,
    )
    max_stdout_kb: int = Field(default=WS_MAX_STDOUT_KB, ge=16, le=4096)
    max_dap_msg_bytes: int = Field(default=WS_MAX_DAP_MSG_BYTES, ge=65536, le=4 * 1024 * 1024)


class DebugSessionCreateRequest(BaseModel):
    title: str = Field(default="pythonlab", max_length=120)
    code: str = Field(..., min_length=1)
    engine: Literal["remote"] = "remote"
    runtime_mode: Literal["plain", "debug"] = "debug"
    python_version: str = Field(default="3.11", max_length=16)
    requirements: List[str] = Field(default_factory=list)
    entry_path: str = Field(default="main.py", max_length=64)
    limits: DebugLimits = Field(default_factory=DebugLimits)


class DebugSessionCreateResponse(BaseModel):
    session_id: str
    status: str
    ws_url: str


class DebugSessionResponse(BaseModel):
    session_id: str
    owner_user_id: int
    status: str
    created_at: str
    last_heartbeat_at: str
    ttl_seconds: int
    limits: Dict[str, Any]
    entry_path: str
    engine: Literal["remote"] = "remote"
    runtime_mode: Literal["plain", "debug"] = "debug"
    code_sha256: str
    dap_host: Optional[str] = None
    dap_port: Optional[int] = None
    docker_container_id: Optional[str] = None
    error_code: Optional[str] = None
    error_detail: Optional[str] = None
    stop_confirmed: bool = False


@router.post("/sessions", response_model=DebugSessionCreateResponse)
async def create_session(request: Request, payload: DebugSessionCreateRequest, current_user: Dict[str, Any] = Depends(require_user)):
    if payload.entry_path != "main.py":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="entry_path 目前仅支持 main.py")
    if payload.requirements:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="V2 默认不支持 requirements 安装，请先使用内置镜像能力")

    user_id = int(current_user.get("id") or 0)
    if user_id <= 0:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="未认证用户")

    max_sessions = int(getattr(settings, "PYTHONLAB_MAX_SESSIONS_PER_USER", 2) or 2)
    active = await _cleanup_and_count_active_sessions(user_id)
    if active >= max_sessions:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={"error_code": "QUOTA_EXCEEDED", "message": "并发调试会话数已达上限"},
        )

    session_id = f"dbg_{uuid.uuid4().hex}"
    ttl_seconds = int(getattr(settings, "PYTHONLAB_UNATTACHED_TTL_SECONDS", DEFAULT_UNATTACHED_TTL) or DEFAULT_UNATTACHED_TTL)
    ttl_seconds = min(ttl_seconds, 7200)  # 上限 2 小时
    created_at = now_iso()
    code_sha256 = sha256_text(payload.code)

    meta: Dict[str, Any] = {
        "session_id": session_id,
        "owner_user_id": user_id,
        "status": SESSION_STATUS_PENDING,
        "created_at": created_at,
        "last_heartbeat_at": created_at,
        "ttl_seconds": ttl_seconds,
        "limits": payload.limits.model_dump(),
        "entry_path": "main.py",
        "engine": payload.engine,
        "runtime_mode": payload.runtime_mode,
        "python_version": payload.python_version,
        "requirements": [],
        "code_sha256": code_sha256,
        "docker_container_id": None,
        "dap_host": None,
        "dap_port": None,
        "error_code": None,
        "error_detail": None,
    }

    session_key = f"{CACHE_KEY_SESSION_PREFIX}:{session_id}"
    ok = await cache.set(session_key, meta, expire_seconds=ttl_seconds)
    if not ok:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Redis 写入失败")

    user_sessions_key = f"{CACHE_KEY_USER_SESSIONS_PREFIX}:{user_id}:sessions"
    try:
        client = await cache.get_client()
        await client.sadd(user_sessions_key, session_id)
        await client.expire(user_sessions_key, max(3600, ttl_seconds))
    except Exception as exc:
        logger.warning("pythonlab 记录用户会话集合失败: user_id={} session_id={} error={}", user_id, session_id, exc)

    code_key = f"{CACHE_KEY_SESSION_PREFIX}:{session_id}:code"
    await cache.set(code_key, payload.code, expire_seconds=ttl_seconds)

    try:
        celery_app.send_task("app.tasks.pythonlab.start_session", args=[session_id])
    except Exception as exc:
        logger.error("pythonlab 派发 start_session 任务失败，回滚会话占位: session_id={} error={}", session_id, exc)
        try:
            await cache.delete(session_key)
            await cache.delete(code_key)
            client = await cache.get_client()
            await client.srem(user_sessions_key, session_id)
        except Exception as cleanup_exc:
            logger.warning("pythonlab 回滚失败会话占位异常: session_id={} error={}", session_id, cleanup_exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"error_code": "START_DISPATCH_FAILED", "message": "调试任务派发失败，请稍后重试"},
        )

    return DebugSessionCreateResponse(
        session_id=session_id,
        status=SESSION_STATUS_PENDING,
        ws_url=_session_ws_path(request, session_id),
    )


@router.get("/sessions/{session_id}", response_model=DebugSessionResponse)
async def get_session(session_id: str, request: Request, current_user: Dict[str, Any] = Depends(require_user)):
    user_id = int(current_user.get("id") or 0)
    session_key = f"{CACHE_KEY_SESSION_PREFIX}:{session_id}"
    meta = await cache.get(session_key)
    if not meta:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="会话不存在或已过期")
    if int(meta.get("owner_user_id") or 0) != user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="无权限访问该会话")
    return DebugSessionResponse(**_rewrite_dap_host_for_client(meta, request))


@router.post("/sessions/{session_id}/stop")
async def stop_session(session_id: str, current_user: Dict[str, Any] = Depends(require_user)):
    user_id = int(current_user.get("id") or 0)
    session_key = f"{CACHE_KEY_SESSION_PREFIX}:{session_id}"
    try:
        client = await cache.get_client()
        while True:
            raw, meta = await read_session_snapshot(client, session_key)
            if not meta:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="会话不存在或已过期")
            if int(meta.get("owner_user_id") or 0) != user_id:
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="无权限访问该会话")
            if is_stop_confirmed(meta):
                return {"ok": True, "status": SESSION_STATUS_TERMINATED}
            if is_stop_in_progress(meta) or await dispatch_session_stop(
                client, session_id, raw, meta, int(meta.get("ttl_seconds") or DEFAULT_SESSION_TTL),
                now_iso(), celery_app.send_task,
            ):
                return {"ok": True, "status": SESSION_STATUS_TERMINATING}
    except StopDispatchError as exc:
        logger.exception("PythonLab 停止任务派发未确认")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"error_code": "STOP_DISPATCH_FAILED", "message": "停止任务派发未确认，请重试"},
        ) from exc


@router.get("/sessions")
async def list_sessions(request: Request, current_user: Dict[str, Any] = Depends(require_user)):
    user_id = int(current_user.get("id") or 0)
    if user_id <= 0:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="未认证用户")

    client = await cache.get_client()
    user_sessions_key = f"{CACHE_KEY_USER_SESSIONS_PREFIX}:{user_id}:sessions"
    try:
        members = list(await client.smembers(user_sessions_key) or [])
    except Exception:
        members = []

    items: List[Dict[str, Any]] = []
    for sid in members:
        meta = await cache.get(f"{CACHE_KEY_SESSION_PREFIX}:{sid}")
        if not meta:
            try:
                await client.srem(user_sessions_key, sid)
            except Exception:
                pass
            continue
        if int(meta.get("owner_user_id") or 0) != user_id:
            continue
        if _can_remove_session_index(meta):
            await _discard_session_member(client, user_sessions_key, sid)
            continue
        items.append(_rewrite_dap_host_for_client(meta, request))

    items.sort(key=lambda x: str(x.get("created_at") or ""), reverse=True)
    return {"items": items, "total": len(items)}


async def _discard_session_member(client, key, session_id):
    try:
        await client.srem(key, session_id)
    except Exception:
        pass


@router.post("/sessions/cleanup")
async def cleanup_sessions(current_user: Dict[str, Any] = Depends(require_user)):
    user_id = int(current_user.get("id") or 0)
    if user_id <= 0:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="未认证用户")

    client = await cache.get_client()
    user_sessions_key = f"{CACHE_KEY_USER_SESSIONS_PREFIX}:{user_id}:sessions"
    try:
        members = list(await client.smembers(user_sessions_key) or [])
    except Exception:
        members = []

    pending: List[str] = []
    stopped: List[str] = []
    ok = True
    for sid in members:
        key = f"{CACHE_KEY_SESSION_PREFIX}:{sid}"
        raw, meta = await read_session_snapshot(client, key)
        if not meta:
            await _discard_session_member(client, user_sessions_key, sid)
            continue
        if int(meta.get("owner_user_id") or 0) != user_id:
            continue
        if _can_remove_session_index(meta):
            if is_stop_confirmed(meta):
                stopped.append(str(sid))
            await _discard_session_member(client, user_sessions_key, sid)
            continue
        try:
            accepted = is_stop_in_progress(meta) or await dispatch_session_stop(
                client, sid, raw, meta, int(meta.get("ttl_seconds") or DEFAULT_SESSION_TTL),
                now_iso(), celery_app.send_task,
            )
        except StopDispatchError:
            logger.exception("PythonLab 清理会话的停止任务派发未确认")
            accepted = False
        if not accepted:
            ok = False
            continue
        pending.append(str(sid))

    return {"ok": ok, "accepted": pending, "accepted_count": len(pending),
            "stopped": stopped, "stopped_count": len(stopped)}
