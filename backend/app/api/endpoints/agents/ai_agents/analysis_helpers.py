"""
AI 智能体分析端点辅助函数（查询辅助 / schema 转换 / SSE 序列化）
"""

import asyncio
from contextlib import suppress
from datetime import datetime, timedelta, timezone
import json
from typing import Any, Dict, List, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.agents import (
    AIAgent,
    AgentAnalysisPromptTemplate,
    HotQuestionAnalysis,
)
from app.services.agents import summarize_hot_list_item
from app.services.agents.providers.common import resolve_credentials


def _sse(event: str, payload: Dict[str, Any]) -> bytes:
    return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False, default=str)}\n\n".encode("utf-8")


def _analysis_window(start_at: Optional[datetime], end_at: Optional[datetime]) -> tuple[datetime, datetime]:
    now = datetime.now(timezone.utc)
    effective_end = end_at or now
    effective_start = start_at or (effective_end - timedelta(hours=1))
    return effective_start, effective_end


def _serialize_teacher_marks(marks: Optional[List[Any]]) -> List[Dict[str, Any]]:
    """Convert Pydantic teacher marks into JSON-safe payloads for JSON columns/SSE."""
    serialized: List[Dict[str, Any]] = []
    for mark in marks or []:
        if hasattr(mark, "model_dump"):
            item = mark.model_dump(mode="json")
        elif isinstance(mark, dict):
            item = dict(mark)
            value = item.get("time")
            if isinstance(value, datetime):
                item["time"] = value.isoformat()
        else:
            continue
        serialized.append(item)
    return serialized


async def _resolve_prompt_text(
    db: AsyncSession,
    *,
    prompt_template_id: Optional[int],
    custom_prompt: Optional[str],
) -> Optional[str]:
    if custom_prompt and custom_prompt.strip():
        return custom_prompt.strip()
    if not prompt_template_id:
        return None
    template = (
        await db.execute(
            select(AgentAnalysisPromptTemplate).where(
                AgentAnalysisPromptTemplate.id == prompt_template_id,
                AgentAnalysisPromptTemplate.is_active.is_(True),
            )
        )
    ).scalar_one_or_none()
    return template.content if template else None


def _agent_public_payload(
    agent: Optional[AIAgent],
    *,
    role: str,
    enabled: bool,
    status_text: str,
    reason: Optional[str] = None,
) -> Dict[str, Any]:
    payload: Dict[str, Any] = {
        "id": agent.id if agent else None,
        "name": agent.name if agent else None,
        "model_name": agent.model_name if agent else None,
        "agent_type": agent.agent_type if agent else None,
        "role": role,
        "enabled": enabled,
        "status": status_text,
    }
    if reason:
        payload["reason"] = reason
    return payload


async def _resolve_analysis_agent_credentials(
    db: AsyncSession,
    *,
    analysis_agent_id: Optional[int],
    role: str,
) -> Dict[str, Any]:
    if not analysis_agent_id:
        reason = "未选择分析诊断智能体，本次仅生成基础结构化分析"
        return {
            "enabled": False,
            "reason": reason,
            "public": _agent_public_payload(None, role=role, enabled=False, status_text="skipped", reason=reason),
        }

    agent = (
        await db.execute(
            select(AIAgent).where(
                AIAgent.id == analysis_agent_id,
                AIAgent.is_deleted.is_(False),
            )
        )
    ).scalar_one_or_none()
    if not agent:
        reason = "所选分析诊断智能体不存在或已删除"
        return {
            "enabled": False,
            "reason": reason,
            "public": _agent_public_payload(None, role=role, enabled=False, status_text="missing", reason=reason),
        }
    if not agent.is_active:
        reason = "所选分析诊断智能体未启用"
        return {
            "enabled": False,
            "reason": reason,
            "public": _agent_public_payload(agent, role=role, enabled=False, status_text="inactive", reason=reason),
        }

    api_endpoint, api_key = resolve_credentials(agent)
    if not api_endpoint:
        reason = "分析诊断智能体未配置 API Endpoint"
        return {
            "enabled": False,
            "reason": reason,
            "public": _agent_public_payload(agent, role=role, enabled=False, status_text="missing_endpoint", reason=reason),
        }
    if not api_key:
        reason = "分析诊断智能体未配置 API Key"
        return {
            "enabled": False,
            "reason": reason,
            "public": _agent_public_payload(agent, role=role, enabled=False, status_text="missing_api_key", reason=reason),
        }

    return {
        "enabled": True,
        "api_endpoint": api_endpoint,
        "api_key": api_key,
        "agent_type": agent.agent_type,
        "agent_model": agent.model_name or "",
        "public": _agent_public_payload(agent, role=role, enabled=True, status_text="ready"),
    }


def _hot_list_item(row: HotQuestionAnalysis) -> Dict[str, Any]:
    stats = summarize_hot_list_item(row.result or {})
    return {
        "id": row.id,
        "title": row.title,
        "agent_id": row.agent_id,
        "class_name": row.class_name,
        "created_at": row.created_at,
        **stats,
        "uncovered_count": stats["theme_count"],
    }


def _trend_top_themes(result: Dict[str, Any], limit: int = 5) -> List[str]:
    labels: List[str] = []
    for key in ("themes", "uncovered", "covered"):
        items = result.get(key)
        if not isinstance(items, list):
            continue
        for item in items:
            if not isinstance(item, dict):
                continue
            label = (
                item.get("topic")
                or item.get("theme")
                or item.get("name")
                or item.get("word")
            )
            if label:
                labels.append(str(label))
    return labels[:limit]


ANALYSIS_KEEPALIVE_INTERVAL_SECONDS = 10.0


async def _release_read_session(db: Any) -> None:
    """在长耗时分析/LLM 等待前关闭只读事务并归还连接，避免 idle in transaction。"""
    close = getattr(db, "close", None)
    if callable(close):
        await close()


async def _await_with_keepalive(coro, *, interval: Optional[float] = None):
    """等待单个协程并在等待期间周期性产出 `:keepalive` 心跳帧。"""
    wait_interval = ANALYSIS_KEEPALIVE_INTERVAL_SECONDS if interval is None else interval
    task = asyncio.create_task(coro)
    try:
        while not task.done():
            await asyncio.wait({task}, timeout=wait_interval)
            if not task.done():
                yield ("keepalive", b":keepalive\n\n")
        yield ("result", await task)
    finally:
        if not task.done():
            task.cancel()
        with suppress(BaseException):
            await task
