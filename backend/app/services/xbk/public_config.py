"""XBK 公开访问开关与公开模式配置服务。"""

from typing import Any, Dict, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import FeatureFlag
from app.schemas.xbk.public_config import XbkPublicMode

XBK_PUBLIC_FLAG_KEY = "xbk_public_enabled"
_VALID_PUBLIC_MODES: tuple[XbkPublicMode, ...] = ("self_lookup", "full_roster")


def normalize_public_mode(raw: object) -> XbkPublicMode:
    if raw in _VALID_PUBLIC_MODES:
        return raw  # type: ignore[return-value]
    return "self_lookup"


def _project_config(flag: Optional[FeatureFlag]) -> Dict[str, Any]:
    if not flag or not isinstance(flag.value, dict):
        return {"enabled": False, "public_mode": "self_lookup"}
    value: Dict[str, Any] = flag.value
    return {
        "enabled": bool(value.get("enabled", False)),
        "public_mode": normalize_public_mode(value.get("public_mode")),
    }


class XbkPublicConfigService:
    @staticmethod
    async def get_config(db: AsyncSession) -> Dict[str, Any]:
        stmt = select(FeatureFlag).where(FeatureFlag.key == XBK_PUBLIC_FLAG_KEY)
        result = await db.execute(stmt)
        flag = result.scalar_one_or_none()
        return _project_config(flag)

    @staticmethod
    async def get_enabled(db: AsyncSession) -> bool:
        config = await XbkPublicConfigService.get_config(db)
        return bool(config["enabled"])

    @staticmethod
    async def prepare_update(
        db: AsyncSession,
        enabled: bool,
        public_mode: Optional[str] = None,
    ) -> Dict[str, Any]:
        """更新 FeatureFlag 对象但不提交事务；事务提交与回滚由路由层负责。"""
        stmt = select(FeatureFlag).where(FeatureFlag.key == XBK_PUBLIC_FLAG_KEY)
        result = await db.execute(stmt)
        flag = result.scalar_one_or_none()
        existing_mode = (
            normalize_public_mode(flag.value.get("public_mode"))
            if flag and isinstance(flag.value, dict)
            else "self_lookup"
        )
        resolved_mode = (
            normalize_public_mode(public_mode)
            if public_mode is not None
            else existing_mode
        )
        next_value: Dict[str, Any] = {
            "enabled": bool(enabled),
            "public_mode": resolved_mode,
        }
        if not flag:
            flag = FeatureFlag(key=XBK_PUBLIC_FLAG_KEY, value=next_value)
            db.add(flag)
        else:
            flag.value = next_value  # type: ignore[assignment]
        return {"enabled": bool(enabled), "public_mode": resolved_mode}
