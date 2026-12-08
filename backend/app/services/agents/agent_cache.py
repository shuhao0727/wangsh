"""AI 智能体配置多 Worker Pub/Sub 缓存失效监听。"""

import asyncio
import uuid
from typing import Optional

from loguru import logger

from app.core.pubsub import subscribe, unsubscribe

_AGENT_CACHE_INVALIDATE_CHANNEL = "agent_cache_invalidate"

_listener_task: Optional[asyncio.Task] = None
_listener_sub_id: Optional[str] = None


def pop_cached_agent(agent_id: Optional[int]) -> None:
    """移除指定（或全部）本地智能体缓存项。"""
    from app.services.agents.ai_agent import _AGENT_CACHE

    if agent_id is None:
        _AGENT_CACHE.clear()
        return
    _AGENT_CACHE.pop(int(agent_id), None)


async def _listen_cache_invalidation(sub_id: str) -> None:
    """后台监听智能体缓存失效事件，保持多 Worker 缓存一致性。"""
    q = None
    try:
        q = await subscribe(_AGENT_CACHE_INVALIDATE_CHANNEL, sub_id)
        while True:
            event = await q.get()
            if isinstance(event, dict):
                raw_id = event.get("agent_id")
                pop_cached_agent(int(raw_id) if raw_id is not None else None)
    except asyncio.CancelledError:
        pass
    except Exception:
        logger.warning("智能体缓存失效监听异常退出", exc_info=True)
    finally:
        if q is not None:
            try:
                await asyncio.shield(unsubscribe(_AGENT_CACHE_INVALIDATE_CHANNEL, sub_id))
            except Exception:
                logger.debug("取消智能体缓存失效订阅失败", exc_info=True)


def start_agent_cache_invalidation_listener() -> None:
    """应用启动阶段开启后台 Pub/Sub 缓存失效监听。"""
    global _listener_task, _listener_sub_id
    if _listener_task is not None and not _listener_task.done():
        return
    _listener_sub_id = f"agent-cache-{uuid.uuid4().hex[:8]}"
    _listener_task = asyncio.create_task(_listen_cache_invalidation(_listener_sub_id))


async def stop_agent_cache_invalidation_listener() -> None:
    """应用关闭阶段停止后台缓存失效监听。"""
    global _listener_task, _listener_sub_id
    task = _listener_task
    sub_id = _listener_sub_id
    _listener_task = None
    _listener_sub_id = None
    if task is not None:
        task.cancel()
        try:
            await task
        except (asyncio.CancelledError, Exception):
            pass
    if sub_id is not None:
        try:
            await unsubscribe(_AGENT_CACHE_INVALIDATE_CHANNEL, sub_id)
        except Exception:
            pass
