"""
AI 智能体分析端点（热点问题实时分桶 / 深度分析 CRUD / 趋势 / 提示词模板）
"""

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_db, require_admin
from app.models.agents import HotQuestionAnalysis
from app.schemas.agents import (
    HotQuestionAnalysisListItem,
    HotQuestionAnalysisRecord,
    HotQuestionBucket,
)
from app.services.agents import analyze_hot_questions, summarize_hot_list_item
from app.utils.cache import AnalysisCacheKeys, cache, clear_analysis_cache

# 有意 re-export 保留的辅助函数、流端点与模板端点，维持模块对外属性兼容。
from .analysis_helpers import (  # noqa: F401  有意回导，非未使用导入
    _agent_public_payload,
    _analysis_window,
    _hot_list_item,
    _resolve_analysis_agent_credentials,
    _resolve_prompt_text,
    _serialize_teacher_marks,
    _sse,
    _trend_top_themes,
)
from .analysis_prompts import (  # noqa: F401  有意回导，非未使用导入
    create_prompt_template,
    delete_prompt_template,
    list_prompt_templates,
    router as prompts_router,
    update_prompt_template,
)
from .analysis_streams import (  # noqa: F401  有意回导，非未使用导入
    router as streams_router,
    save_hot_question_analysis_stream,
)

router = APIRouter()
router.include_router(streams_router)
router.include_router(prompts_router)


@router.get("/analysis/hot-questions/live", response_model=List[HotQuestionBucket])
async def hot_questions(
    agent_id: int = Query(..., ge=1, description="智能体ID"),
    start_at: Optional[datetime] = Query(None, description="开始时间(ISO)"),
    end_at: Optional[datetime] = Query(None, description="结束时间(ISO)"),
    bucket_seconds: int = Query(60, ge=30, le=900, description="时间桶(秒)，如60/180"),
    top_n: int = Query(10, ge=1, le=50, description="每个时间桶返回TopN问题"),
    current_user: Dict[str, Any] = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    effective_end = end_at or now
    effective_start = start_at or (effective_end - timedelta(hours=1))
    return await analyze_hot_questions(
        db,
        agent_id=agent_id,
        start_at=effective_start,
        end_at=effective_end,
        bucket_seconds=bucket_seconds,
        top_n=top_n,
    )


@router.get("/analysis/trends")
async def get_analysis_trends(
    agent_id: int = Query(..., ge=1, description="数据来源智能体ID"),
    analysis_type: str = Query("hot_questions", description="仅支持 hot_questions"),
    limit: int = Query(10, ge=2, le=50, description="返回最近分析次数"),
    db: AsyncSession = Depends(get_db),
    current_user: Dict[str, Any] = Depends(require_admin),
):
    if analysis_type != "hot_questions":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="analysis_type 仅支持 hot_questions",
        )

    result = await db.execute(
        select(HotQuestionAnalysis)
        .where(HotQuestionAnalysis.agent_id == agent_id)
        .order_by(HotQuestionAnalysis.created_at.desc())
        .limit(limit)
    )
    rows = list(reversed(result.scalars().all()))
    items: List[Dict[str, Any]] = []
    for row in rows:
        data = row.result or {}
        stats = summarize_hot_list_item(data)
        items.append({
            "id": row.id,
            "title": row.title,
            "created_at": row.created_at,
            "theme_count": stats.get("theme_count", 0),
            "question_count": stats.get("question_count", 0),
            "burst_count": stats.get("burst_count", 0),
            "unique_students": int((data.get("summary") or {}).get("unique_students") or 0),
            "teacher_anchor_count": stats.get("teacher_anchor_count", 0),
            "top_themes": _trend_top_themes(data),
            "teaching_suggestions_count": len(data.get("teaching_suggestions") or []),
        })
    return {"data": items}


# ── 热点问题分析 CRUD ──

@router.get(
    "/analysis/hot-questions",
    response_model=List[HotQuestionAnalysisListItem],
)
async def list_hot_analyses(
    db: AsyncSession = Depends(get_db),
    current_user: Dict[str, Any] = Depends(require_admin),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
):
    result = await db.execute(
        select(HotQuestionAnalysis)
        .order_by(HotQuestionAnalysis.created_at.desc())
        .offset(skip)
        .limit(limit)
    )
    return [_hot_list_item(r) for r in result.scalars().all()]


@router.get(
    "/analysis/hot-questions/{analysis_id}",
    response_model=HotQuestionAnalysisRecord,
)
async def get_hot_analysis(
    analysis_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: Dict[str, Any] = Depends(require_admin),
):
    cache_key = AnalysisCacheKeys.hot_analysis_detail(analysis_id)
    cached = await cache.get(cache_key)
    if cached is not None:
        await cache.increment("analysis:cache:hit")
        return cached

    await cache.increment("analysis:cache:miss")

    r = (
        await db.execute(
            select(HotQuestionAnalysis).where(HotQuestionAnalysis.id == analysis_id)
        )
    ).scalar_one_or_none()
    if not r:
        raise HTTPException(status_code=404, detail="记录不存在")

    payload = HotQuestionAnalysisRecord.model_validate(r).model_dump(mode="json")
    await cache.set(cache_key, payload, expire_seconds=3600)
    return payload


@router.delete("/analysis/hot-questions/{analysis_id}")
async def delete_hot_analysis(
    analysis_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: Dict[str, Any] = Depends(require_admin),
):
    r = (
        await db.execute(
            select(HotQuestionAnalysis).where(HotQuestionAnalysis.id == analysis_id)
        )
    ).scalar_one_or_none()
    if not r:
        raise HTTPException(status_code=404, detail="记录不存在")
    await db.delete(r)
    await db.commit()

    await clear_analysis_cache(analysis_type="hot", analysis_id=analysis_id)
    return {"message": "已删除"}
