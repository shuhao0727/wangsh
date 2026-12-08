"""小组讨论公共配置路由（GET/PUT public-config 及其 SSE 流）。

路由路径写全（不含 prefix），由 `group_discussion.py` 以
`router.include_router(public_config_router)` 聚合，以保证最终注册顺序
与原单文件实现一致。
"""
import asyncio
import json
import uuid

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_db, require_admin, require_registered_user, require_registered_user_sse
from app.core.pubsub import (
    publish as pubsub_publish,
    subscribe as pubsub_subscribe,
    unsubscribe as pubsub_unsubscribe,
)
from app.core.stream_session import session_checked_stream
from app.db.database import AsyncSessionLocal
from app.schemas.agents import GroupDiscussionPublicConfig
from app.services.agents.group_discussion_public_config import GroupDiscussionPublicConfigService
from typing import Any, Dict

from .group_discussion_common import PUBLIC_CONFIG_CHANNEL, next_public_config_enabled

router = APIRouter()


@router.get("/public-config", response_model=GroupDiscussionPublicConfig)
async def get_public_config(
    db: AsyncSession = Depends(get_db),
    current_user: Dict[str, Any] = Depends(require_registered_user),
) -> GroupDiscussionPublicConfig:
    enabled = await GroupDiscussionPublicConfigService.get_enabled(db)
    return GroupDiscussionPublicConfig(
        enabled=enabled,
        join_lock_seconds=settings.GROUP_DISCUSSION_JOIN_LOCK_SECONDS,
        rate_limit_seconds=settings.GROUP_DISCUSSION_RATE_LIMIT_SECONDS,
    )


@router.get("/public-config/stream")
async def stream_public_config(
    request: Request,
    current_user: Dict[str, Any] = Depends(require_registered_user_sse),
    db: AsyncSession = Depends(get_db),
):
    initial_enabled = bool(await GroupDiscussionPublicConfigService.get_enabled(db))
    await db.close()

    async def _fetch_enabled() -> bool:
        async with AsyncSessionLocal() as poll_db:
            return bool(await GroupDiscussionPublicConfigService.get_enabled(poll_db))

    async def gen():
        yield f"data: {json.dumps({'enabled': initial_enabled}, ensure_ascii=False)}\n\n"

        sub_id = uuid.uuid4().hex
        queue = None
        if settings.GROUP_DISCUSSION_REDIS_ENABLED:
            try:
                queue = await pubsub_subscribe(PUBLIC_CONFIG_CHANNEL, sub_id)
            except Exception:
                queue = None

        last_enabled = initial_enabled
        try:
            while True:
                try:
                    enabled_val = await next_public_config_enabled(
                        queue,
                        last_enabled=last_enabled,
                        fetch_enabled=_fetch_enabled,
                    )
                    if enabled_val is None:
                        yield ":keepalive\n\n"
                        continue

                    if enabled_val != last_enabled:
                        last_enabled = enabled_val
                        yield f"data: {json.dumps({'enabled': bool(enabled_val)}, ensure_ascii=False)}\n\n"
                except asyncio.CancelledError:
                    break
                except Exception:
                    yield ":keepalive\n\n"
                    await asyncio.sleep(1)
        finally:
            if queue is not None:
                try:
                    await pubsub_unsubscribe(PUBLIC_CONFIG_CHANNEL, sub_id)
                except Exception:
                    pass

    return StreamingResponse(
        session_checked_stream(
            gen(),
            request,
            allowed_roles=("student", "teacher", "admin", "super_admin"),
            throttle=True,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )


@router.put("/public-config", response_model=GroupDiscussionPublicConfig)
async def set_public_config(
    payload: GroupDiscussionPublicConfig,
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_admin),
) -> GroupDiscussionPublicConfig:
    enabled = await GroupDiscussionPublicConfigService.set_enabled(db, bool(payload.enabled))
    if settings.GROUP_DISCUSSION_REDIS_ENABLED:
        await pubsub_publish(PUBLIC_CONFIG_CHANNEL, {"enabled": bool(enabled)})
    return GroupDiscussionPublicConfig(
        enabled=enabled,
        join_lock_seconds=settings.GROUP_DISCUSSION_JOIN_LOCK_SECONDS,
        rate_limit_seconds=settings.GROUP_DISCUSSION_RATE_LIMIT_SECONDS,
    )
