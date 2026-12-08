"""
系统管理 - Feature Flags CRUD

从 admin.py 拆分出的功能开关管理端点。
"""

from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_db, require_super_admin
from app.models.core.feature_flag import FeatureFlag

router = APIRouter(prefix="/system")


# 匿名接口只公开前端既有消费者需要的入口可见性。这里必须使用明确白名单，
# 不能通过前缀、敏感词黑名单或数据库中是否存在某个 key 来决定是否公开。
PUBLIC_FEATURE_FLAG_KEYS = frozenset(
    {
        "ai_agents_nav_enabled",
        "informatics_competition_nav_enabled",
        "it_technology_nav_enabled",
        "personal_programs_nav_enabled",
        "articles_nav_enabled",
        "it_dianming_enabled",
        "it_quiet_tree_enabled",
        "it_survey_enabled",
        "it_mindmap_enabled",
        "it_python_lab_enabled",
        "it_machine_learning_enabled",
        "it_ai_exploration_enabled",
        "it_agent_exploration_enabled",
        "it_game_lock_cracker_enabled",
        "it_game_repo_enabled",
        "it_exam_enabled",
        "xbk_public_enabled",
    }
)

PUBLIC_FEATURE_FLAG_NOT_FOUND = "Public feature flag not found"


class FeatureFlagSchema(BaseModel):
    key: str
    value: Any

    model_config = ConfigDict(from_attributes=True)


class PublicFeatureFlagSchema(BaseModel):
    """匿名接口的最小响应合同；不允许透传数据库中的通用 JSON。"""

    key: str
    value: Dict[str, bool]


@router.get("/feature-flags", response_model=List[FeatureFlagSchema])
async def list_feature_flags(
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_super_admin),
) -> Any:
    stmt = select(FeatureFlag)
    result = await db.execute(stmt)
    return result.scalars().all()


@router.get("/feature-flags/{key}", response_model=FeatureFlagSchema)
async def get_feature_flag(
    key: str,
    db: AsyncSession = Depends(get_db),
    user: Dict[str, Any] = Depends(require_super_admin),
) -> Any:
    stmt = select(FeatureFlag).where(FeatureFlag.key == key)
    result = await db.execute(stmt)
    flag = result.scalar_one_or_none()
    if not flag:
        raise HTTPException(status_code=404, detail="Feature flag not found")
    return flag


@router.post("/feature-flags", response_model=FeatureFlagSchema)
async def create_or_update_feature_flag(
    data: FeatureFlagSchema,
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_super_admin),
) -> Any:
    stmt = select(FeatureFlag).where(FeatureFlag.key == data.key)
    result = await db.execute(stmt)
    flag = result.scalar_one_or_none()

    if flag:
        next_value = data.value
        if (
            data.key == "xbk_public_enabled"
            and isinstance(next_value, dict)
            and "public_mode" not in next_value
            and isinstance(flag.value, dict)
            and "public_mode" in flag.value
        ):
            next_value = {**next_value, "public_mode": flag.value["public_mode"]}
        flag.value = next_value
    else:
        flag = FeatureFlag(key=data.key, value=data.value)
        db.add(flag)

    await db.commit()
    await db.refresh(flag)
    return flag


def _public_flag_enabled(value: object) -> bool | None:
    if not isinstance(value, dict):
        return None
    enabled = value.get("enabled")
    return enabled if isinstance(enabled, bool) else None


@router.get("/public/feature-flags")
async def list_public_feature_flags(
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> dict[str, bool | None]:
    """返回全部公开开关，缺失或无有效布尔值的开关返回 null。"""
    response.headers["Cache-Control"] = "no-store"
    stmt = select(FeatureFlag.key, FeatureFlag.value).where(
        FeatureFlag.key.in_(PUBLIC_FEATURE_FLAG_KEYS)
    )
    result = await db.execute(stmt)
    values_by_key = {key: value for key, value in result.all()}
    return {key: _public_flag_enabled(values_by_key.get(key)) for key in PUBLIC_FEATURE_FLAG_KEYS}


@router.get(
    "/public/feature-flags/{key}",
    response_model=PublicFeatureFlagSchema,
)
async def get_public_feature_flag(
    key: str,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> PublicFeatureFlagSchema:
    """公开端点：仅投影获准入口的严格布尔 ``value.enabled``。"""
    response.headers["Cache-Control"] = "no-store"

    # 在查询数据库之前拒绝未知 key，避免泄露私有配置的存在性和值。
    if key not in PUBLIC_FEATURE_FLAG_KEYS:
        raise HTTPException(status_code=404, detail=PUBLIC_FEATURE_FLAG_NOT_FOUND)

    stmt = select(FeatureFlag).where(FeatureFlag.key == key)
    result = await db.execute(stmt)
    flag = result.scalar_one_or_none()
    enabled = _public_flag_enabled(flag.value if flag is not None else None)
    return PublicFeatureFlagSchema(key=key, value={"enabled": enabled} if enabled is not None else {})
