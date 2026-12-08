"""
AI智能体相关的 Pydantic 模型
用于请求/响应的数据验证
与前端类型定义保持一致
"""

from datetime import datetime
from typing import Optional, List, Literal, Dict, Any
from pydantic import BaseModel, Field, ConfigDict, field_validator, AnyHttpUrl

# 有意回导（legacy 兼容），非未使用导入；test_agent_conversations.py / test_usage_filter_options_schema.py 依赖此回导
from .conversation import ConversationMessage, ConversationSummary, UsageFilterOptions  # noqa: F401  有意回导，非未使用导入
from app.utils.input_sanitizer import sanitize_html, check_prompt_injection


# 智能体类型定义
# 历史数据中可能存在 openai，这里保留兼容
AgentType = Literal["general", "dify", "openai"]
AgentVisibility = Literal["student", "backend_only"]


class AIAgentBase(BaseModel):
    """AI智能体基础模型"""
    name: str = Field(..., min_length=1, max_length=200, description="智能体名称")
    agent_type: AgentType = Field(..., description="智能体类型: general(通用)/openai(OpenAI兼容)/dify(Dify自定义)")
    description: Optional[str] = Field(None, max_length=2000, description="智能体描述（可选）")
    model_name: Optional[str] = Field(None, max_length=100, description="模型名称（如：deepseek-chat, gpt-4, 深度思考等）")
    api_endpoint: Optional[AnyHttpUrl] = Field(None, description="API端点URL")
    api_key: Optional[str] = Field(None, max_length=200, description="API密钥")
    system_prompt: Optional[str] = Field(None, max_length=8000, description="系统提示词（智能体人设/角色设定）")
    is_active: bool = Field(True, description="是否启用")
    visibility: AgentVisibility = Field("student", description="可见性: student(学生可见)/backend_only(仅后台复用)")

    @field_validator("name", mode="after")
    @classmethod
    def validate_name(cls, v: str):
        """验证名称非空并转义 HTML"""
        if not v or not v.strip():
            raise ValueError("智能体名称不能为空")
        return sanitize_html(v.strip())

    @field_validator("description", mode="after")
    @classmethod
    def sanitize_description(cls, v):
        """转义 HTML 字符防止 XSS"""
        if v:
            return sanitize_html(v)
        return v

    @field_validator("system_prompt", mode="after")
    @classmethod
    def validate_system_prompt(cls, v):
        """验证 system_prompt 无恶意注入"""
        if v and check_prompt_injection(v):
            raise ValueError("检测到潜在的恶意指令，请修改后重试")
        return v


class AIAgentCreate(AIAgentBase):
    """AI智能体创建模型"""
    pass


class AIAgentUpdate(BaseModel):
    """AI智能体更新模型"""
    name: Optional[str] = Field(None, min_length=1, max_length=200, description="智能体名称")
    agent_type: Optional[AgentType] = Field(None, description="智能体类型")
    description: Optional[str] = Field(None, max_length=2000, description="智能体描述（可选）")
    model_name: Optional[str] = Field(None, max_length=100, description="模型名称")
    api_endpoint: Optional[AnyHttpUrl] = Field(None, description="API端点URL")
    api_key: Optional[str] = Field(None, max_length=200, description="API密钥")
    system_prompt: Optional[str] = Field(None, max_length=8000, description="系统提示词（智能体人设/角色设定）")
    clear_api_key: Optional[bool] = Field(False, description="是否清除已保存的API密钥")
    is_active: Optional[bool] = Field(None, description="是否启用")
    visibility: Optional[AgentVisibility] = Field(None, description="可见性: student(学生可见)/backend_only(仅后台复用)")

    @field_validator("name", mode="after")
    @classmethod
    def validate_name(cls, v: Optional[str]):
        """验证名称非空（如果提供）并转义 HTML"""
        if v is not None:
            if not v.strip():
                raise ValueError("智能体名称不能为空")
            return sanitize_html(v.strip())
        return v

    @field_validator("description", mode="after")
    @classmethod
    def sanitize_description(cls, v):
        """转义 HTML 字符防止 XSS"""
        if v:
            return sanitize_html(v)
        return v

    @field_validator("system_prompt", mode="after")
    @classmethod
    def validate_system_prompt(cls, v):
        """验证 system_prompt 无恶意注入"""
        if v and check_prompt_injection(v):
            raise ValueError("检测到潜在的恶意指令，请修改后重试")
        return v

    @field_validator("model_name", mode="before")
    @classmethod
    def coerce_model_name(cls, v):
        """兼容前端 tags 模式可能传入数组"""
        if isinstance(v, list):
            return v[0] if v else None
        return v


class AIAgentInDB(AIAgentBase):
    """数据库中的AI智能体模型"""
    id: int = Field(..., description="智能体ID")
    has_api_key: Optional[bool] = Field(None, description="是否已配置API密钥")
    api_key_last4: Optional[str] = Field(None, max_length=8, description="API密钥末尾4位")
    is_deleted: bool = Field(False, description="是否已删除")
    created_at: datetime = Field(..., description="创建时间")
    deleted_at: Optional[datetime] = Field(None, description="删除时间")

    model_config = ConfigDict(from_attributes=True)


class AIAgentResponse(AIAgentInDB):
    """API响应中的AI智能体模型"""
    api_key: Optional[str] = Field(None, exclude=True, description="API密钥（永远不返回）")
    status: Optional[bool] = Field(None, description="状态显示（前端兼容字段）")
    agent_name: Optional[str] = Field(None, description="智能体名称别名（前端兼容字段）")
    description: Optional[str] = Field(None, description="描述")
    model_name: Optional[str] = Field(None, description="模型名称（前端兼容字段）")
    system_prompt: Optional[str] = Field(None, description="系统提示词")

    model_config = ConfigDict(from_attributes=True)


class AIAgentListResponse(BaseModel):
    """AI智能体列表响应"""
    items: List[AIAgentResponse] = Field(..., description="智能体列表")
    total: int = Field(..., description="总数")
    page: int = Field(..., description="当前页码")
    page_size: int = Field(..., description="每页大小")
    total_pages: int = Field(..., description="总页数")


class AgentTestRequest(BaseModel):
    """智能体测试请求模型"""
    agent_id: int = Field(..., description="智能体ID")
    test_message: str = Field(..., min_length=1, max_length=1000, description="测试消息")


class ChatMessage(BaseModel):
    """对话历史中的单条消息"""
    role: Literal["user", "assistant"] = Field(..., description="消息角色")
    content: str = Field(..., min_length=1, max_length=16000, description="消息内容")

    @field_validator("content", mode="after")
    @classmethod
    def validate_content(cls, v):
        """验证消息内容无恶意注入"""
        if v and check_prompt_injection(v):
            raise ValueError("检测到潜在的恶意指令，请修改后重试")
        return v


class AgentChatRequest(BaseModel):
    agent_id: int = Field(..., description="智能体ID")
    message: str = Field(..., min_length=1, max_length=4000, description="当前对话消息")
    messages: Optional[List[ChatMessage]] = Field(None, max_length=20, description="对话历史（最多 20 条，仅允许 user/assistant）")
    user: Optional[str] = Field(None, description="用户标识")
    inputs: Optional[Dict[str, Any]] = Field(default_factory=dict, description="附加输入")
    session_id: Optional[str] = Field(None, min_length=1, max_length=100, description="对话会话ID；提供且 persist=True 时由后端原子落库")
    persist: bool = Field(True, description="是否落库会话（仅在提供 session_id 时生效；课堂演示流可传 false 或省略 session_id）")

    @field_validator("message", mode="after")
    @classmethod
    def validate_message(cls, v):
        """验证消息内容无恶意注入"""
        if v and check_prompt_injection(v):
            raise ValueError("检测到潜在的恶意指令，请修改后重试")
        return v


class AgentTestResponse(BaseModel):
    """智能体测试响应模型"""
    success: bool = Field(..., description="测试是否成功")
    message: str = Field(..., description="响应消息或错误信息")
    response_time: Optional[float] = Field(None, description="响应时间（毫秒）")
    timestamp: datetime = Field(..., description="时间戳")


class AgentRevealKeyRequest(BaseModel):
    admin_password: str = Field(..., min_length=1, max_length=200, description="管理员密码（二次确认）")


class AgentRevealKeyResponse(BaseModel):
    api_key: str = Field(..., description="API密钥明文")


class AgentStatisticsData(BaseModel):
    """智能体统计数据模型"""
    total: int = Field(..., description="智能体总数")
    generalCount: int = Field(..., description="通用智能体数量")
    difyCount: int = Field(..., description="Dify智能体数量")
    activeCount: int = Field(..., description="启用智能体数量")
    total_agents: int = Field(..., description="智能体总数（兼容字段）")
    active_agents: int = Field(..., description="启用智能体数量（兼容字段）")
    deleted_agents: int = Field(..., description="已删除智能体数量（兼容字段）")
    api_errors: int = Field(..., description="API错误数")
