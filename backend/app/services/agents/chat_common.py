"""AI Agent 对话的共享准备逻辑"""
from dataclasses import dataclass
from typing import Any, Optional

from sqlalchemy.ext.asyncio import AsyncSession

from app.services.agents.ai_agent import get_agent
from app.services.agents.providers import (
    get_provider,
    resolve_credentials,
    build_messages,
)


@dataclass(frozen=True)
class PreparedChatContext:
    """预处理的对话上下文"""
    agent: Any
    provider: Any
    circuit_key: str
    chat_messages: list[dict]
    model: str
    api_endpoint: str
    api_key: str


async def prepare_chat_context(
    db: AsyncSession,
    agent_id: int,
    message: str,
    history: Optional[list] = None,
    *,
    use_cache: bool = True,
    allow_inactive: bool = False,
    require_student_visible: bool = False,
) -> PreparedChatContext:
    """统一的对话准备逻辑

    Args:
        db: 数据库会话
        agent_id: Agent ID
        message: 用户消息
        history: 对话历史
        use_cache: 是否使用缓存（chat_blocking 传 False）
        allow_inactive: 是否允许后台专用调用已对前台隐藏（is_active=False）的未删除智能体
        require_student_visible: 是否强制要求智能体 visibility == "student"（防止非管理员越权流式调用后台专用智能体）

    Returns:
        PreparedChatContext: 准备好的上下文

    Raises:
        ValueError: Agent 无效、不活跃、仅后台可见或配置错误
    """
    agent = await get_agent(db, agent_id, use_cache=use_cache)
    if not agent:
        raise ValueError(f"智能体(id={agent_id})不存在或已删除")
    if not allow_inactive and not getattr(agent, "is_active", True):
        raise ValueError(f"agent_inactive: 智能体(id={agent_id})已停用")
    if require_student_visible and (getattr(agent, "visibility", None) or "student") != "student":
        raise ValueError(f"agent_forbidden: 智能体(id={agent_id})仅限后台使用")

    try:
        api_endpoint, api_key = resolve_credentials(agent)
        provider = get_provider(agent.agent_type, api_endpoint, api_key)
    except Exception as e:
        # 配置或 provider 创建错误，转为 ValueError 以便上层统一处理
        raise ValueError(f"智能体配置错误: {str(e)}") from e

    provider_name = type(provider).__name__
    circuit_key = f"{provider_name}:agent:{agent_id}"
    chat_messages = build_messages(agent, message, history or [])
    model = agent.model_name or ""

    return PreparedChatContext(
        agent=agent,
        provider=provider,
        circuit_key=circuit_key,
        chat_messages=chat_messages,
        model=model,
        api_endpoint=api_endpoint,
        api_key=api_key,
    )
