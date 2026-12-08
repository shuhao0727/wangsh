"""学生端可用智能体最小响应 Schema。"""

from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class ActiveAgentResponse(BaseModel):
    """学生端可用智能体最小 DTO（不暴露系统提示词、API 端点与密钥元数据）"""

    id: int = Field(..., description="智能体ID")
    name: str = Field(..., description="智能体名称")
    agent_name: Optional[str] = Field(None, description="智能体名称别名（前端兼容字段）")
    agent_type: str = Field(..., description="智能体类型")
    description: Optional[str] = Field(None, description="智能体描述")
    model_name: Optional[str] = Field(None, description="模型名称")
    is_active: bool = Field(True, description="是否启用")

    model_config = ConfigDict(from_attributes=True)
