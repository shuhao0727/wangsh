"""公开课通用数据中转、零输码分班场次与 Redis Pub/Sub SSE 推送服务。"""

from __future__ import annotations

import asyncio
import csv
import io
import json
import logging
from typing import Any, AsyncGenerator, Dict, List, Optional

from fastapi import HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.agents import AIAgent
from app.models.it.open_lesson import (
    ItOpenLesson,
    ItOpenLessonBatch,
    ItOpenLessonSubmission,
)
from app.schemas.it.open_lesson import RelayPushRequest
from app.utils.cache import cache

logger = logging.getLogger(__name__)

MAX_PAYLOAD_JSON_BYTES = 128 * 1024
MAX_STATE_JSON_BYTES = 128 * 1024


def relay_channel(code: str) -> str:
    return f"open_lesson:relay:{code}"


async def get_lesson_by_code(
    db: AsyncSession,
    code: str,
    *,
    require_enabled: bool = True,
) -> ItOpenLesson:
    lesson = await db.scalar(select(ItOpenLesson).where(ItOpenLesson.code == code))
    if lesson is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="公开课不存在")
    if require_enabled and not lesson.is_enabled:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="该公开课当前未启用")
    return lesson


async def ensure_active_batch(db: AsyncSession, lesson: ItOpenLesson) -> ItOpenLessonBatch:
    if lesson.active_batch_id:
        existing = await db.get(ItOpenLessonBatch, lesson.active_batch_id)
        if existing is not None and existing.lesson_id == lesson.id:
            return existing
    latest = await db.scalar(
        select(ItOpenLessonBatch)
        .where(ItOpenLessonBatch.lesson_id == lesson.id)
        .order_by(ItOpenLessonBatch.id.desc())
        .limit(1)
    )
    if latest is None:
        latest = ItOpenLessonBatch(lesson_id=lesson.id, label="默认场次", state_json={})
        db.add(latest)
        await db.flush()
    lesson.active_batch_id = latest.id
    await db.commit()
    await db.refresh(latest)
    return latest


async def resolve_target_batch(
    db: AsyncSession,
    lesson: ItOpenLesson,
    batch_id: Optional[int] = None,
) -> ItOpenLessonBatch:
    if batch_id is None:
        return await ensure_active_batch(db, lesson)
    batch = await db.get(ItOpenLessonBatch, batch_id)
    if batch is None or batch.lesson_id != lesson.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="指定场次不存在")
    return batch


def _serialize_submission(sub: ItOpenLessonSubmission) -> Dict[str, Any]:
    return {
        "id": sub.id,
        "batch_id": sub.batch_id,
        "client_id": sub.client_id,
        "student_name": sub.student_name,
        "payload": sub.payload_json if sub.payload_json is not None else {},
        "created_at": sub.created_at.isoformat() if sub.created_at else None,
    }


def _serialize_batch(batch: ItOpenLessonBatch, active_id: Optional[int], count: int = 0) -> Dict[str, Any]:
    return {
        "id": batch.id,
        "label": batch.label,
        "is_active": batch.id == active_id,
        "submission_count": count,
        "state": batch.state_json if isinstance(batch.state_json, dict) else {},
        "created_at": batch.created_at.isoformat() if batch.created_at else None,
    }


async def publish_relay_event(code: str, event: Dict[str, Any]) -> None:
    try:
        client = await cache.get_client()
        await client.publish(relay_channel(code), json.dumps(event, ensure_ascii=False, default=str))
    except Exception as exc:
        logger.debug("公开课中转 Redis 推送跳过: code=%s err=%s", code, exc)


async def push_submission(
    db: AsyncSession,
    lesson: ItOpenLesson,
    req: RelayPushRequest,
) -> Dict[str, Any]:
    encoded = json.dumps(req.payload, ensure_ascii=False, default=str).encode("utf-8")
    if len(encoded) > MAX_PAYLOAD_JSON_BYTES:
        raise HTTPException(status_code=413, detail="单次提交数据不能超过 128 KB")

    batch = await ensure_active_batch(db, lesson)
    sub = ItOpenLessonSubmission(
        batch_id=batch.id,
        client_id=(req.client_id or "").strip() or None,
        student_name=(req.student_name or "").strip() or None,
        payload_json=req.payload if req.payload is not None else {},
    )
    db.add(sub)
    await db.commit()
    await db.refresh(sub)

    item = _serialize_submission(sub)
    await publish_relay_event(lesson.code, {"type": "submission", "batch_id": batch.id, "item": item})
    return item


async def list_submissions(
    db: AsyncSession,
    lesson: ItOpenLesson,
    batch_id: Optional[int] = None,
    limit: int = 500,
) -> Dict[str, Any]:
    batch = await resolve_target_batch(db, lesson, batch_id)
    rows = (
        await db.execute(
            select(ItOpenLessonSubmission)
            .where(ItOpenLessonSubmission.batch_id == batch.id)
            .order_by(ItOpenLessonSubmission.id.asc())
            .limit(max(1, min(limit, 2000)))
        )
    ).scalars().all()
    items = [_serialize_submission(r) for r in rows]
    return {
        "lesson_code": lesson.code,
        "batch_id": batch.id,
        "batch_label": batch.label,
        "state": batch.state_json if isinstance(batch.state_json, dict) else {},
        "total": len(items),
        "items": items,
    }


async def get_batch_state(
    db: AsyncSession,
    lesson: ItOpenLesson,
    batch_id: Optional[int] = None,
) -> Dict[str, Any]:
    batch = await resolve_target_batch(db, lesson, batch_id)
    return {
        "lesson_code": lesson.code,
        "batch_id": batch.id,
        "batch_label": batch.label,
        "state": batch.state_json if isinstance(batch.state_json, dict) else {},
        "updated_at": batch.updated_at.isoformat() if batch.updated_at else None,
    }


async def update_batch_state(
    db: AsyncSession,
    lesson: ItOpenLesson,
    state_patch: Dict[str, Any],
    *,
    batch_id: Optional[int] = None,
    merge: bool = False,
) -> Dict[str, Any]:
    batch = await resolve_target_batch(db, lesson, batch_id)
    next_state = dict(batch.state_json or {}) if merge and isinstance(batch.state_json, dict) else {}
    next_state.update(state_patch or {})
    encoded = json.dumps(next_state, ensure_ascii=False, default=str).encode("utf-8")
    if len(encoded) > MAX_STATE_JSON_BYTES:
        raise HTTPException(status_code=413, detail="状态数据不能超过 128 KB")
    batch.state_json = next_state
    await db.commit()
    await db.refresh(batch)

    payload = {
        "lesson_code": lesson.code,
        "batch_id": batch.id,
        "batch_label": batch.label,
        "state": next_state,
        "updated_at": batch.updated_at.isoformat() if batch.updated_at else None,
    }
    await publish_relay_event(lesson.code, {"type": "state", "batch_id": batch.id, "state": next_state})
    return payload


async def clear_batch_submissions(
    db: AsyncSession,
    lesson: ItOpenLesson,
    batch_id: Optional[int] = None,
) -> Dict[str, Any]:
    batch = await resolve_target_batch(db, lesson, batch_id)
    res = await db.execute(
        delete(ItOpenLessonSubmission).where(ItOpenLessonSubmission.batch_id == batch.id)
    )
    await db.commit()
    deleted = int(res.rowcount or 0)
    await publish_relay_event(lesson.code, {"type": "cleared", "batch_id": batch.id})
    return {"cleared": True, "batch_id": batch.id, "deleted_count": deleted}


async def list_batches(db: AsyncSession, lesson: ItOpenLesson) -> Dict[str, Any]:
    active = await ensure_active_batch(db, lesson)
    batches = (
        await db.execute(
            select(ItOpenLessonBatch)
            .where(ItOpenLessonBatch.lesson_id == lesson.id)
            .order_by(ItOpenLessonBatch.id.desc())
            .limit(100)
        )
    ).scalars().all()
    batch_ids = [b.id for b in batches]
    counts: Dict[int, int] = {}
    if batch_ids:
        rows = (
            await db.execute(
                select(ItOpenLessonSubmission.batch_id, func.count(ItOpenLessonSubmission.id))
                .where(ItOpenLessonSubmission.batch_id.in_(batch_ids))
                .group_by(ItOpenLessonSubmission.batch_id)
            )
        ).all()
        counts = {int(r[0]): int(r[1]) for r in rows}
    return {
        "active_batch_id": active.id,
        "batches": [_serialize_batch(b, active.id, counts.get(b.id, 0)) for b in batches],
    }


async def create_batch(
    db: AsyncSession,
    lesson: ItOpenLesson,
    label: str,
    *,
    activate: bool = True,
) -> Dict[str, Any]:
    clean_label = label.strip() or "新场次"
    batch = ItOpenLessonBatch(lesson_id=lesson.id, label=clean_label, state_json={})
    db.add(batch)
    await db.flush()
    if activate:
        lesson.active_batch_id = batch.id
    await db.commit()
    await db.refresh(batch)
    if activate:
        await publish_relay_event(
            lesson.code,
            {"type": "batch_changed", "batch_id": batch.id, "batch_label": batch.label},
        )
    return _serialize_batch(batch, lesson.active_batch_id, 0)


async def activate_batch(db: AsyncSession, lesson: ItOpenLesson, batch_id: int) -> Dict[str, Any]:
    batch = await resolve_target_batch(db, lesson, batch_id)
    lesson.active_batch_id = batch.id
    await db.commit()
    await publish_relay_event(
        lesson.code,
        {"type": "batch_changed", "batch_id": batch.id, "batch_label": batch.label},
    )
    return _serialize_batch(batch, batch.id, 0)


async def export_batch_csv(
    db: AsyncSession,
    lesson: ItOpenLesson,
    batch_id: Optional[int] = None,
) -> tuple[str, bytes]:
    data = await list_submissions(db, lesson, batch_id=batch_id, limit=2000)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["ID", "时间", "姓名", "客户端标识", "提交数据(JSON)"])
    for item in data["items"]:
        writer.writerow([
            item["id"],
            item["created_at"] or "",
            item["student_name"] or "",
            item["client_id"] or "",
            json.dumps(item["payload"], ensure_ascii=False),
        ])
    filename = f"{lesson.code}_{data['batch_label']}.csv"
    return filename, ("\ufeff" + buf.getvalue()).encode("utf-8")


async def get_public_lesson_info(
    db: AsyncSession,
    code: str,
    *,
    require_enabled: bool = True,
) -> Dict[str, Any]:
    lesson = await get_lesson_by_code(db, code, require_enabled=require_enabled)
    batch = await ensure_active_batch(db, lesson)
    tutor_name: Optional[str] = None
    has_tutor = False
    if lesson.tutor_agent_id:
        agent = await db.scalar(
            select(AIAgent).where(
                AIAgent.id == lesson.tutor_agent_id,
                AIAgent.is_deleted.is_(False),
            )
        )
        if agent is not None:
            has_tutor = True
            tutor_name = str(agent.name)

    v = int(lesson.package_version or 0)
    student_url = (
        f"/api/v1/it/open-lessons/hosted/{lesson.code}/{lesson.student_entry}?v={v}"
        if lesson.lesson_type == "package" and v > 0 and lesson.student_entry
        else lesson.href
    )
    teacher_url = (
        f"/api/v1/it/open-lessons/hosted/{lesson.code}/{lesson.teacher_entry}?v={v}"
        if lesson.lesson_type == "package" and v > 0 and lesson.teacher_entry
        else None
    )
    return {
        "id": lesson.id,
        "code": lesson.code,
        "title": lesson.title,
        "subtitle": lesson.subtitle,
        "lesson_type": lesson.lesson_type,
        "package_version": v,
        "student_entry": lesson.student_entry,
        "teacher_entry": lesson.teacher_entry,
        "hosted_student_url": student_url,
        "hosted_teacher_url": teacher_url,
        "has_tutor": has_tutor,
        "tutor_agent_name": tutor_name,
        "active_batch_id": batch.id,
        "active_batch_label": batch.label,
    }


async def stream_relay_events(code: str) -> AsyncGenerator[str, None]:
    """纯 Redis Pub/Sub SSE 实时推送流（零数据库连接占用）。"""
    channel = relay_channel(code)
    pubsub = None
    try:
        client = await cache.get_client()
        pubsub = client.pubsub()
        await pubsub.subscribe(channel)
    except Exception as exc:
        logger.warning("公开课中转 SSE 订阅 Redis 失败: code=%s err=%s", code, exc)
        yield f"data: {json.dumps({'type': 'ready', 'realtime': False})}\n\n"
        return

    yield f"data: {json.dumps({'type': 'ready', 'realtime': True})}\n\n"
    ticks = 0
    try:
        while True:
            msg = await pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
            if msg and msg.get("type") == "message":
                raw = msg.get("data")
                text = raw.decode("utf-8", "replace") if isinstance(raw, (bytes, bytearray)) else str(raw)
                yield f"data: {text}\n\n"
                ticks = 0
                continue
            ticks += 1
            if ticks >= 15:
                yield ": ping\n\n"
                ticks = 0
            await asyncio.sleep(0.05)
    except asyncio.CancelledError:
        return
    finally:
        if pubsub is not None:
            try:
                await pubsub.unsubscribe(channel)
                await pubsub.close()
            except Exception:
                pass
