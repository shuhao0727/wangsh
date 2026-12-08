from typing import Any, Dict

from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import require_super_admin
from app.db.database import get_db
from app.schemas.xbk import XbkPublicConfig, XbkPublicConfigUpdate
from app.services.xbk.public_config import XbkPublicConfigService

router = APIRouter()


@router.get("", response_model=XbkPublicConfig)
async def get_xbk_public_config(
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    response.headers["Cache-Control"] = "no-store"
    return await XbkPublicConfigService.get_config(db)


@router.put("", response_model=XbkPublicConfig)
async def set_xbk_public_config(
    payload: XbkPublicConfigUpdate,
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_super_admin),
) -> Dict[str, Any]:
    # 开放后匿名可查本人或全表，切换仅限超级管理员并在端点层控制事务边界。
    try:
        config = await XbkPublicConfigService.prepare_update(
            db, enabled=payload.enabled, public_mode=payload.public_mode
        )
        await db.commit()
        return config
    except Exception:
        await db.rollback()
        raise
