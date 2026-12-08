"""
模型发现 API 端点
提供从AI服务商API获取可用模型列表的功能
支持自动检测服务商类型和获取实时模型列表
"""

from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_db, require_admin
from app.schemas.user_info import UserInfo
from app.utils.errors import safe_error_detail
from app.schemas.agents import (
    AIServiceProvider,
    ModelDiscoveryRequest,
    ModelDiscoveryResponse,
    AIModelInfo,
)
from app.services.agents import (
    discover_models_service,
    get_preset_models_service,
)

router = APIRouter()


@router.post("/discover", response_model=ModelDiscoveryResponse)
async def discover_models(
    request: ModelDiscoveryRequest,
    _: dict = Depends(require_admin),
):
    """
    发现可用模型列表
    
    根据提供的API端点和密钥，自动检测服务商类型并获取可用模型列表。
    """
    try:
        return await discover_models_service(request)
        
    except ValueError as e:
        # 端点不安全/非法（SSRF 防护生效），属客户端输入问题 → 400
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e) or "非法的 API 端点",
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=safe_error_detail("模型发现失败", e),
        )


@router.post("/discover/{agent_id}", response_model=ModelDiscoveryResponse)
async def discover_models_by_agent(
    agent_id: int,
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_admin),
):
    """
    使用已保存的智能体配置发现可用模型列表
    """
    from app.services.agents import get_agent
    from app.utils.agent_secrets import try_decrypt_api_key

    # 1. 获取智能体信息
    agent = await get_agent(db, agent_id)
    if not agent:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"智能体ID {agent_id} 不存在",
        )

    # 2. 获取解密的API Key
    api_key = try_decrypt_api_key(getattr(agent, "api_key_encrypted", None)) or getattr(agent, "api_key", None)
    if not api_key:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="该智能体未配置API密钥",
        )

    # 3. 检查 API 地址后构造请求并调用服务
    if not getattr(agent, "api_endpoint", None):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="该智能体未配置API地址",
        )

    request = ModelDiscoveryRequest(
        api_endpoint=str(agent.api_endpoint),
        api_key=str(api_key),
        provider=None # 自动检测
    )

    try:
        return await discover_models_service(request)
    except ValueError as e:
        # 端点不安全/非法（SSRF 防护生效），属客户端输入问题 → 400（与 /discover 一致）
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e) or "非法的 API 端点",
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=safe_error_detail("模型发现失败", e),
        )



@router.get("/preset-models", response_model=List[AIModelInfo])
async def get_preset_models(
    provider: Optional[AIServiceProvider] = Query(None, description="服务商类型过滤（可选）"),
    _user: UserInfo = Depends(require_admin),
):
    """
    获取预设模型列表
    
    返回常见AI服务商的预设模型列表，用于在没有API密钥或API不可用时提供模型选择。
    
    参数:
    - `provider`: 可选，指定服务商类型（如 openai、deepseek 等），如不指定则返回所有预设模型
    
    返回:
    - 预设模型列表，每个模型包含：
        - `id`: 模型ID
        - `name`: 模型显示名称
        - `provider`: 服务商
        - `description`: 模型描述
        - `is_chat`: 是否支持聊天
        - `is_vision`: 是否支持视觉
        - `is_reasoning`: 是否支持深度推理
    """
    try:
        return await get_preset_models_service(provider)
        
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=safe_error_detail("获取预设模型失败", e),
        )


@router.get("/detect-provider")
async def detect_provider_from_endpoint(
    api_endpoint: str = Query(..., description="API端点URL"),
    _user: UserInfo = Depends(require_admin),
):
    """
    根据API端点URL检测服务商类型
    
    通过分析URL模式自动识别AI服务商类型。
    
    参数:
    - `api_endpoint`: API端点URL
    
    返回:
    - `provider`: 检测到的服务商类型
    - `confidence`: 检测置信度（0-1）
    - `detection_method`: 检测方法
    - `base_url`: 规范化后的基础URL
    - `suggested_endpoint`: 建议的API端点（规范化后）
    
    支持检测的服务商:
    - OpenAI: api.openai.com, openai.com/v1
    - DeepSeek: api.deepseek.com
    - Anthropic: api.anthropic.com
    - Azure OpenAI: *.openai.azure.com
    - Ollama: localhost:11434
    - 其他自定义服务商
    """
    try:
        from app.services.agents.model_discovery import model_discovery_service
        
        detection_result = await model_discovery_service.detect_provider_from_url_async(api_endpoint)
        
        # 规范化API端点
        normalized_endpoint = await model_discovery_service.normalize_api_endpoint_async(
            api_endpoint, detection_result.provider
        )
        
        return {
            "provider": detection_result.provider,
            "confidence": detection_result.confidence,
            "detection_method": detection_result.detection_method,
            "base_url": detection_result.base_url,
            "suggested_endpoint": normalized_endpoint,
            "original_endpoint": api_endpoint,
        }
        
    except ValueError as e:
        # 端点不安全/非法（SSRF 防护生效）→ 400
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e) or "非法的 API 端点",
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=safe_error_detail("服务商检测失败", e),
        )


@router.get("/supported-providers")
async def get_supported_providers(
    _user: UserInfo = Depends(require_admin),
):
    """
    获取支持的服务商列表
    
    返回系统支持的AI服务商类型及其相关信息。
    
    返回:
    - `providers`: 支持的服务商列表，每个服务商包含：
        - `id`: 服务商标识符
        - `name`: 服务商显示名称
        - `description`: 服务商描述
        - `default_endpoint`: 默认API端点
        - `model_list_endpoint`: 模型列表API端点
        - `has_preset_models`: 是否有预设模型
        - `preset_model_count`: 预设模型数量
    """
    from app.schemas.agents import COMMON_MODEL_PRESETS
    
    providers = [
        {
            "id": "openai",
            "name": "OpenAI",
            "description": "OpenAI API（GPT系列模型）",
            "default_endpoint": "https://api.openai.com/v1",
            "model_list_endpoint": "/v1/models",
            "has_preset_models": True,
            "preset_model_count": len(COMMON_MODEL_PRESETS.get(AIServiceProvider.OPENAI, [])),
        },
        {
            "id": "deepseek",
            "name": "DeepSeek",
            "description": "DeepSeek API（国产AI模型）",
            "default_endpoint": "https://api.deepseek.com/v1",
            "model_list_endpoint": "/v1/models",
            "has_preset_models": True,
            "preset_model_count": len(COMMON_MODEL_PRESETS.get(AIServiceProvider.DEEPSEEK, [])),
        },
        {
            "id": "anthropic",
            "name": "Anthropic",
            "description": "Anthropic Claude API",
            "default_endpoint": "https://api.anthropic.com/v1",
            "model_list_endpoint": "/v1/models",
            "has_preset_models": True,
            "preset_model_count": len(COMMON_MODEL_PRESETS.get(AIServiceProvider.ANTHROPIC, [])),
        },
        {
            "id": "azure",
            "name": "Azure OpenAI",
            "description": "Microsoft Azure OpenAI服务",
            "default_endpoint": "https://{resource}.openai.azure.com/openai/deployments",
            "model_list_endpoint": "/openai/deployments?api-version={version}",
            "has_preset_models": False,
            "preset_model_count": 0,
        },
        {
            "id": "openrouter",
            "name": "OpenRouter",
            "description": "OpenRouter 聚合模型服务",
            "default_endpoint": "https://openrouter.ai/api/v1",
            "model_list_endpoint": "/api/v1/models",
            "has_preset_models": True,
            "preset_model_count": len(COMMON_MODEL_PRESETS.get(AIServiceProvider.OPENROUTER, [])),
        },
        {
            "id": "siliconflow",
            "name": "硅基流动",
            "description": "SiliconFlow 模型服务",
            "default_endpoint": "https://api.siliconflow.cn/v1",
            "model_list_endpoint": "/v1/models",
            "has_preset_models": True,
            "preset_model_count": len(COMMON_MODEL_PRESETS.get(AIServiceProvider.SILICONFLOW, [])),
        },
        {
            "id": "volcengine",
            "name": "火山方舟",
            "description": "Volcengine Ark 模型服务",
            "default_endpoint": "https://ark.cn-beijing.volces.com/api/v3",
            "model_list_endpoint": "/api/v3/models",
            "has_preset_models": True,
            "preset_model_count": len(COMMON_MODEL_PRESETS.get(AIServiceProvider.VOLCENGINE, [])),
        },
        {
            "id": "aliyun",
            "name": "阿里百炼",
            "description": "Aliyun Bailian / DashScope 模型服务",
            "default_endpoint": "https://dashscope.aliyuncs.com/v1",
            "model_list_endpoint": "/v1/models",
            "has_preset_models": True,
            "preset_model_count": len(COMMON_MODEL_PRESETS.get(AIServiceProvider.ALIYUN, [])),
        },
        {
            "id": "ollama",
            "name": "Ollama",
            "description": "本地运行的Ollama模型",
            "default_endpoint": "http://localhost:11434",
            "model_list_endpoint": "/api/tags",
            "has_preset_models": False,
            "preset_model_count": 0,
        },
        {
            "id": "custom",
            "name": "自定义服务商",
            "description": "自定义API端点",
            "default_endpoint": "自定义",
            "model_list_endpoint": "自定义",
            "has_preset_models": False,
            "preset_model_count": 0,
        },
    ]
    
    return {
        "providers": providers,
        "total": len(providers),
        "has_model_discovery": True,
    }
