"""
Flow 模块包

包含代码优化、AI 对话、Prompt 模板与智能体连通性测试功能。
"""

from .api import router
from .constants import (
    PROMPT_TEMPLATE_PATH,
    OPTIMIZE_CODE_TEMPLATE_PATH,
    MAX_TEMPLATE_SIZE,
    DEFAULT_OPTIMIZE_CODE_PROMPT,
    OPTIMIZATION_STATUS,
    LOG_TYPES,
)

from .exceptions import (
    FlowException,
    ValidationError,
    SizeLimitError,
    AIAgentError,
    AIAgentTimeoutError,
    AIAgentNotConfiguredError,
    NotFoundError,
    RateLimitError,
    InternalError,
    handle_flow_exceptions,
)

from .ai_service import (
    ai_chat_internal,
    optimize_code_internal,
    test_agent_connection_internal,
    _ensure_conservative_code_optimization,
    _get_agent_config,
    _normalize_optimized_python_code,
    _strip_markdown_fence,
)

from .optimization_service import (
    apply_optimization_internal,
    rollback_optimization_internal,
)

# 导入 code_generator_client
from app.services.agents.code_generator import code_generator_client

# 导入 API 端点函数
from .api import (
    optimize_code,
    apply_optimization,
    rollback_optimization,
    get_prompt_template,
    save_prompt_template,
    ai_chat,
    test_agent_connection,
)

__all__ = [
    "router",
    "optimize_code_internal",
    "apply_optimization_internal",
    "rollback_optimization_internal",
    "ai_chat_internal",
    "test_agent_connection_internal",
    "_ensure_conservative_code_optimization",
    "_get_agent_config",
    "_normalize_optimized_python_code",
    "_strip_markdown_fence",
    "PROMPT_TEMPLATE_PATH",
    "OPTIMIZE_CODE_TEMPLATE_PATH",
    "MAX_TEMPLATE_SIZE",
    "DEFAULT_OPTIMIZE_CODE_PROMPT",
    "OPTIMIZATION_STATUS",
    "LOG_TYPES",
    "FlowException",
    "ValidationError",
    "SizeLimitError",
    "AIAgentError",
    "AIAgentTimeoutError",
    "AIAgentNotConfiguredError",
    "NotFoundError",
    "RateLimitError",
    "InternalError",
    "handle_flow_exceptions",
    "code_generator_client",
    # API 端点函数
    "optimize_code",
    "apply_optimization",
    "rollback_optimization",
    "get_prompt_template",
    "save_prompt_template",
    "ai_chat",
    "test_agent_connection",
]
