"""后端流式与传统对话记录原子落库服务。

核心职责：
1. 校验 `(session_id, user_id)` 归属权，阻断向他人会话注入消息（IDOR）。
2. 为 `POST /ai-agents/stream` 提供后端原子持久化包装（含 `asyncio.shield` 取消保护与截断态保留）。
3. 同步维护 `znt_conversations` 明细行与 `znt_conversation_sessions` 会话头表，并支持过渡期去重。
"""

import asyncio
import json
import time
from contextlib import suppress
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, AsyncGenerator, Dict, Optional

from loguru import logger
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import AsyncSessionLocal
from app.models.agents import ZntConversation, ZntConversationSession
from app.services.agents.assistant_answer_sanitizer import sanitize_assistant_answer
from app.services.agents.chat_stream_helpers import append_stream_delta_part
from app.utils.cache import cache

USAGE_STATS_VERSION_KEY = "agent_usage_stats:ver"
_TERMINAL_EVENTS = {"message_end", "workflow_finished"}
_DELTA_EVENTS = {"message_delta", "message", "agent_message", "text_chunk"}


class SessionOwnershipError(PermissionError):
    """会话已被其他用户持有时抛出。"""


@dataclass(frozen=True)
class StreamPersistContext:
    user_id: int
    user_name: Optional[str]
    agent_id: int
    agent_name: str
    model_name: str
    session_id: str
    question: str
    started_monotonic: float


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _first_str(candidates: list[Any]) -> Optional[str]:
    for val in candidates:
        if isinstance(val, str) and val:
            return val
    return None


def _as_int(value: Any) -> Optional[int]:
    if isinstance(value, bool) or value is None:
        return None
    try:
        num = int(value)
        return num if num >= 0 else None
    except (TypeError, ValueError):
        return None


def _parse_sse_frame(chunk: bytes) -> tuple[Optional[str], Optional[Dict[str, Any]]]:
    text_block = chunk.decode("utf-8", errors="ignore")
    event_type: Optional[str] = None
    data_lines: list[str] = []
    for line in text_block.splitlines():
        if line.startswith("event:"):
            event_type = line[6:].strip() or event_type
        elif line.startswith("data:"):
            data_lines.append(line[5:].lstrip())
    if not data_lines:
        return event_type, None
    try:
        payload = json.loads("\n".join(data_lines))
    except Exception:
        return event_type, None
    if not isinstance(payload, dict):
        return event_type, None
    if not event_type and isinstance(payload.get("event"), str):
        event_type = payload["event"].strip() or None
    return event_type, payload


def _inject_sse_persist_meta(chunk: bytes, *, persisted: bool, session_id: str) -> bytes:
    lines = chunk.decode("utf-8", errors="ignore").splitlines(keepends=False)
    data_indices = [idx for idx, line in enumerate(lines) if line.startswith("data:")]
    if not data_indices:
        return chunk
    raw_json = "\n".join(lines[idx][5:].lstrip() for idx in data_indices)
    try:
        payload = json.loads(raw_json)
    except Exception:
        return chunk
    if not isinstance(payload, dict):
        return chunk
    payload["persisted"] = persisted
    payload["session_id"] = session_id
    encoded = "data: " + json.dumps(payload, ensure_ascii=False)
    kept = [line for idx, line in enumerate(lines) if idx not in data_indices]
    kept.insert(data_indices[0], encoded)
    trailing = "\n\n" if chunk.endswith(b"\n\n") else "\n"
    return ("\n".join(kept).rstrip("\n") + trailing).encode("utf-8")


def _extract_frame_meta(
    payload: Optional[Dict[str, Any]],
) -> tuple[Optional[str], Optional[str], Optional[int], Optional[int]]:
    if not payload:
        return None, None, None, None
    data = payload.get("data") if isinstance(payload.get("data"), dict) else {}
    metadata = payload.get("metadata") if isinstance(payload.get("metadata"), dict) else {}
    dify_conv_id = _first_str([payload.get("conversation_id"), data.get("conversation_id")])
    model_used = _first_str([payload.get("fallback_model_used"), data.get("fallback_model_used"), payload.get("model")])
    usage = next(
        (u for u in (payload.get("usage"), metadata.get("usage"), data.get("usage")) if isinstance(u, dict)),
        {},
    )
    prompt_tokens = _as_int(usage.get("prompt_tokens") if "prompt_tokens" in usage else usage.get("input_tokens"))
    completion_tokens = _as_int(usage.get("completion_tokens") if "completion_tokens" in usage else usage.get("output_tokens"))
    return dify_conv_id, model_used, prompt_tokens, completion_tokens


def _extract_delta_text(event_type: Optional[str], payload: Optional[Dict[str, Any]]) -> str:
    if not payload:
        return ""
    data = payload.get("data") if isinstance(payload.get("data"), dict) else {}
    if event_type == "text_chunk":
        return _first_str([data.get("text"), payload.get("text")]) or ""
    return (
        _first_str(
            [
                data.get("answer"),
                data.get("delta"),
                payload.get("answer"),
                payload.get("delta"),
                data.get("text"),
                payload.get("text"),
            ]
        )
        or ""
    )


def _extract_final_text(payload: Optional[Dict[str, Any]], accumulated: str) -> str:
    if not payload:
        return accumulated
    data = payload.get("data") if isinstance(payload.get("data"), dict) else {}
    outputs = data.get("outputs") if isinstance(data.get("outputs"), dict) else {}
    return (
        _first_str(
            [
                data.get("answer"),
                data.get("text"),
                data.get("content"),
                outputs.get("answer"),
                outputs.get("text"),
                outputs.get("content"),
                payload.get("answer"),
                payload.get("text"),
            ]
        )
        or accumulated
    )


async def assert_session_ownership(db: AsyncSession, *, session_id: str, user_id: int) -> None:
    """确认 session_id 未被其他用户占用。"""
    session_owner = (
        await db.execute(
            select(ZntConversationSession.id).where(
                ZntConversationSession.session_id == session_id,
                ZntConversationSession.user_id.is_not(None),
                ZntConversationSession.user_id != user_id,
            ).limit(1)
        )
    ).scalar_one_or_none()
    if session_owner is not None:
        raise SessionOwnershipError("无权向他人会话写入记录")

    legacy_owner = (
        await db.execute(
            select(ZntConversation.id).where(
                ZntConversation.session_id == session_id,
                ZntConversation.user_id.is_not(None),
                ZntConversation.user_id != user_id,
            ).limit(1)
        )
    ).scalar_one_or_none()
    if legacy_owner is not None:
        raise SessionOwnershipError("无权向他人会话写入记录")


async def find_recent_duplicate_turn(
    db: AsyncSession,
    *,
    session_id: str,
    user_id: int,
    question: str,
    safe_answer: str,
    window_seconds: int = 60,
) -> Optional[ZntConversationSession]:
    """过渡期去重：若同一会话刚由后端流式写入同一轮问答，则直接复用已有记录。"""
    row = (
        await db.execute(
            select(ZntConversationSession).where(
                ZntConversationSession.user_id == user_id,
                ZntConversationSession.session_id == session_id,
            )
        )
    ).scalar_one_or_none()
    if row is None or row.last_message_at is None:
        return None
    elapsed = (datetime.now(timezone.utc) - _as_utc(row.last_message_at)).total_seconds()
    if elapsed < -5 or elapsed > window_seconds:
        return None
    if (row.last_question or "") != (question or ""):
        return None
    if (row.last_answer or "") != (safe_answer or ""):
        return None
    return row


def _apply_session_update(
    existing: ZntConversationSession,
    *,
    user_name: Optional[str],
    agent_id: Optional[int],
    agent_name: Optional[str],
    model_name: Optional[str],
    question: Optional[str],
    safe_answer: Optional[str],
    response_time_ms: Optional[int],
    status: str,
    prompt_tokens: Optional[int],
    completion_tokens: Optional[int],
    dify_conversation_id: Optional[str],
    used_at_value: datetime,
) -> None:
    if question:
        if not (existing.first_question or "").strip():
            existing.first_question = question
        existing.last_question = question
        existing.turns = int(existing.turns or 0) + 1
    if safe_answer and safe_answer.strip():
        existing.last_answer = safe_answer
    for attr, val in (
        ("user_name", user_name),
        ("agent_name", agent_name),
        ("model_name", model_name),
        ("dify_conversation_id", dify_conversation_id),
    ):
        if val:
            setattr(existing, attr, val)
    if agent_id is not None:
        existing.agent_id = agent_id
    if response_time_ms is not None:
        existing.response_time_ms = response_time_ms
    for token_attr, delta in (("prompt_tokens", prompt_tokens), ("completion_tokens", completion_tokens)):
        if delta is not None:
            setattr(existing, token_attr, int(getattr(existing, token_attr) or 0) + delta)
    existing.status = status
    existing.is_archived = False
    existing.archived_at = None
    existing.last_message_at = used_at_value


def _stage_conversation_rows(
    db: AsyncSession,
    *,
    user_id: Optional[int],
    user_name: Optional[str],
    agent_id: Optional[int],
    agent_name: Optional[str],
    session_id: Optional[str],
    question: Optional[str],
    safe_answer: Optional[str],
    response_time_ms: Optional[int],
    used_at_value: datetime,
) -> tuple[Optional[ZntConversation], Optional[ZntConversation]]:
    identity = {"user_id": user_id, "user_name": user_name, "agent_id": agent_id, "agent_name": agent_name}
    question_row = None
    answer_row = None
    if question:
        question_row = ZntConversation(
            **identity,
            session_id=session_id,
            message_type="question",
            content=question,
            response_time_ms=response_time_ms,
            created_at=used_at_value,
        )
        db.add(question_row)
    if safe_answer and safe_answer.strip():
        answer_row = ZntConversation(
            **identity,
            session_id=session_id,
            message_type="answer",
            content=safe_answer,
            response_time_ms=response_time_ms,
            created_at=used_at_value,
        )
        db.add(answer_row)
    return question_row, answer_row


async def _upsert_session_header(
    db: AsyncSession,
    *,
    user_id: Optional[int],
    user_name: Optional[str],
    agent_id: Optional[int],
    agent_name: Optional[str],
    model_name: Optional[str],
    session_id: str,
    question: Optional[str],
    safe_answer: Optional[str],
    response_time_ms: Optional[int],
    status: str,
    prompt_tokens: Optional[int],
    completion_tokens: Optional[int],
    dify_conversation_id: Optional[str],
    used_at_value: datetime,
) -> ZntConversationSession:
    existing = (
        await db.execute(
            select(ZntConversationSession).where(
                ZntConversationSession.user_id == user_id,
                ZntConversationSession.session_id == session_id,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        _apply_session_update(
            existing,
            user_name=user_name,
            agent_id=agent_id,
            agent_name=agent_name,
            model_name=model_name,
            question=question,
            safe_answer=safe_answer,
            response_time_ms=response_time_ms,
            status=status,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            dify_conversation_id=dify_conversation_id,
            used_at_value=used_at_value,
        )
        return existing

    created = ZntConversationSession(
        session_id=session_id,
        user_id=user_id,
        user_name=user_name,
        agent_id=agent_id,
        agent_name=agent_name,
        model_name=model_name,
        first_question=question or None,
        last_question=question or None,
        last_answer=safe_answer if (safe_answer and safe_answer.strip()) else None,
        turns=1 if question else 0,
        status=status,
        response_time_ms=response_time_ms,
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        dify_conversation_id=dify_conversation_id,
        created_at=used_at_value,
        last_message_at=used_at_value,
    )
    db.add(created)
    return created


async def persist_conversation_turn(
    db: AsyncSession,
    *,
    user_id: Optional[int],
    user_name: Optional[str],
    agent_id: Optional[int],
    agent_name: Optional[str],
    session_id: Optional[str],
    question: Optional[str],
    answer: Optional[str],
    response_time_ms: Optional[int] = None,
    model_name: Optional[str] = None,
    status: str = "completed",
    prompt_tokens: Optional[int] = None,
    completion_tokens: Optional[int] = None,
    dify_conversation_id: Optional[str] = None,
    used_at: Optional[datetime] = None,
) -> tuple[Optional[ZntConversation], Optional[ZntConversation], Optional[ZntConversationSession]]:
    """同事务写入对话明细与会话头表；遇到新建唯一键并发竞争时回滚重试一次。"""
    used_at_value = used_at or datetime.now(timezone.utc)
    safe_answer = sanitize_assistant_answer(answer) if answer is not None else None
    clean_session = session_id.strip() if isinstance(session_id, str) and session_id.strip() else None

    for attempt in range(2):
        question_row, answer_row = _stage_conversation_rows(
            db,
            user_id=user_id,
            user_name=user_name,
            agent_id=agent_id,
            agent_name=agent_name,
            session_id=clean_session,
            question=question,
            safe_answer=safe_answer,
            response_time_ms=response_time_ms,
            used_at_value=used_at_value,
        )
        session_row = None
        if clean_session is not None:
            session_row = await _upsert_session_header(
                db,
                user_id=user_id,
                user_name=user_name,
                agent_id=agent_id,
                agent_name=agent_name,
                model_name=model_name,
                session_id=clean_session,
                question=question,
                safe_answer=safe_answer,
                response_time_ms=response_time_ms,
                status=status,
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                dify_conversation_id=dify_conversation_id,
                used_at_value=used_at_value,
            )
        try:
            await db.commit()
            return question_row, answer_row, session_row
        except IntegrityError:
            await db.rollback()
            if attempt == 1 or clean_session is None:
                raise
    return None, None, None


async def persist_stream_turn_isolated(
    ctx: StreamPersistContext,
    *,
    answer: str,
    status: str = "completed",
    model_name: Optional[str] = None,
    prompt_tokens: Optional[int] = None,
    completion_tokens: Optional[int] = None,
    dify_conversation_id: Optional[str] = None,
) -> bool:
    """使用独立短会话写入流式问答记录，隔离长连接状态并失效统计版本缓存。"""
    elapsed_ms = max(0, int((time.monotonic() - ctx.started_monotonic) * 1000))
    try:
        async with AsyncSessionLocal() as db:
            await persist_conversation_turn(
                db,
                user_id=ctx.user_id,
                user_name=ctx.user_name,
                agent_id=ctx.agent_id,
                agent_name=ctx.agent_name,
                session_id=ctx.session_id,
                question=ctx.question,
                answer=answer,
                response_time_ms=elapsed_ms,
                model_name=model_name or ctx.model_name or None,
                status=status,
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                dify_conversation_id=dify_conversation_id,
            )
        with suppress(Exception):
            await cache.increment(USAGE_STATS_VERSION_KEY)
        return True
    except Exception:
        logger.exception(
            "流式对话落库失败: user_id={} agent_id={} session_id={}",
            ctx.user_id,
            ctx.agent_id,
            ctx.session_id,
        )
        return False


def _update_stream_meta(meta: Dict[str, Any], payload: Optional[Dict[str, Any]]) -> None:
    dify_conv_id, model_used, p_tok, c_tok = _extract_frame_meta(payload)
    if dify_conv_id:
        meta["dify_conv_id"] = dify_conv_id
    if model_used:
        meta["model"] = model_used
    if p_tok is not None:
        meta["prompt_tokens"] = p_tok
    if c_tok is not None:
        meta["completion_tokens"] = c_tok


async def _persist_with_meta(
    ctx: StreamPersistContext,
    answer: str,
    *,
    status: str,
    meta: Dict[str, Any],
) -> bool:
    return await asyncio.shield(
        persist_stream_turn_isolated(
            ctx,
            answer=answer,
            status=status,
            model_name=meta["model"],
            prompt_tokens=meta["prompt_tokens"],
            completion_tokens=meta["completion_tokens"],
            dify_conversation_id=meta["dify_conv_id"],
        )
    )


async def _flush_truncated_parts(
    ctx: StreamPersistContext,
    parts: list[str],
    meta: Dict[str, Any],
    state: Dict[str, bool],
) -> None:
    partial_answer = "".join(parts)
    if state["done"] or not partial_answer.strip():
        return
    state["done"] = True
    await _persist_with_meta(ctx, partial_answer, status="truncated", meta=meta)


async def wrap_stream_with_persistence(
    gen: AsyncGenerator[bytes, None],
    ctx: StreamPersistContext,
) -> AsyncGenerator[bytes, None]:
    """包装上游 SSE 生成器，在正常结束、截断错误或取消中断时由后端原子落库。"""
    parts: list[str] = []
    meta: Dict[str, Any] = {"dify_conv_id": None, "model": None, "prompt_tokens": None, "completion_tokens": None}
    state = {"done": False, "saw_agent_message": False}

    def _schedule_truncated_persist() -> None:
        text_so_far = "".join(parts)
        if state["done"] or not text_so_far.strip():
            return
        state["done"] = True
        with suppress(RuntimeError):
            asyncio.get_running_loop().create_task(
                persist_stream_turn_isolated(
                    ctx,
                    answer=text_so_far,
                    status="truncated",
                    model_name=meta["model"],
                    prompt_tokens=meta["prompt_tokens"],
                    completion_tokens=meta["completion_tokens"],
                    dify_conversation_id=meta["dify_conv_id"],
                )
            )

    try:
        async for chunk in gen:
            event_type, payload = _parse_sse_frame(chunk)
            _update_stream_meta(meta, payload)

            if event_type in _DELTA_EVENTS:
                delta = _extract_delta_text(event_type, payload)
                append_stream_delta_part(event_type, delta, parts, state)
                yield chunk
                continue

            if event_type in _TERMINAL_EVENTS:
                final_answer = _extract_final_text(payload, "".join(parts))
                if not state["done"] and final_answer.strip():
                    state["done"] = True
                    ok = await _persist_with_meta(ctx, final_answer, status="completed", meta=meta)
                    yield _inject_sse_persist_meta(chunk, persisted=ok, session_id=ctx.session_id)
                else:
                    yield chunk
                continue

            if event_type == "error":
                await _flush_truncated_parts(ctx, parts, meta, state)
            yield chunk

        await _flush_truncated_parts(ctx, parts, meta, state)
    except asyncio.CancelledError:
        with suppress(Exception):
            await _flush_truncated_parts(ctx, parts, meta, state)
        raise
    except GeneratorExit:
        _schedule_truncated_persist()
        raise
