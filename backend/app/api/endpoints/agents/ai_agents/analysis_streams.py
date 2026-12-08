"""
AI 智能体分析 SSE 流式保存端点 — 热点问题分析流
"""

import asyncio
from datetime import datetime
import logging
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_db, require_admin
from app.core.stream_session import session_checked_stream
from app.models.agents import AgentAnalysisPromptTemplate, HotQuestionAnalysis
from app.schemas.agents import HotQuestionAnalysisSaveRequest
from app.services.agents import analyze_hot_questions_v2
from app.services.agents.hot_agent import classification_status, classify_hot_questions
from app.utils.errors import safe_error_detail

from .analysis_helpers import (
    _analysis_window,
    _await_with_keepalive,
    _release_read_session,
    _resolve_analysis_agent_credentials,
    _resolve_prompt_text,
    _serialize_teacher_marks,
    _sse,
)

router = APIRouter()
logger = logging.getLogger(__name__)


async def _attach_hot_classification(
    analysis_result: Dict[str, Any],
    analysis_agent: Dict[str, Any],
    task_sheet: Optional[str],
    prompt_text: Optional[str],
) -> None:
    """调用归类智能体，把逐条标签与统计写入分析结果；未配置智能体时记为 skipped。"""
    if not analysis_agent.get("enabled"):
        analysis_result["analysis_agent"] = analysis_agent["public"]
        analysis_result["classification_status"] = {
            "enabled": False,
            "status": "skipped",
            "reason": analysis_agent.get("reason"),
        }
        return
    classification = await classify_hot_questions(
        task_sheet=task_sheet or "",
        teacher_questions=analysis_result.get("teacher_questions") or [],
        student_events=analysis_result.get("student_question_events") or [],
        custom_prompt=prompt_text,
        api_endpoint=analysis_agent["api_endpoint"],
        api_key=analysis_agent["api_key"],
        agent_type=analysis_agent["agent_type"],
        agent_model=analysis_agent["agent_model"],
    )
    state, reason = classification_status(classification)
    analysis_result["question_classification"] = classification
    analysis_result["classification_status"] = {"enabled": True, "status": state, "reason": reason}
    analysis_result["analysis_agent"] = {
        **analysis_agent["public"],
        "status": state,
        **({"reason": reason} if reason else {}),
    }


async def _save_hot_record(
    db: AsyncSession,
    body: HotQuestionAnalysisSaveRequest,
    current_user: Dict[str, Any],
    effective_start: datetime,
    effective_end: datetime,
    prompt_text: Optional[str],
    analysis_result: Dict[str, Any],
) -> int:
    record = HotQuestionAnalysis(
        title=body.title,
        task_sheet=body.task_sheet,
        agent_id=body.agent_id,
        analysis_agent_id=body.analysis_agent_id,
        class_name=body.class_name,
        start_at=effective_start,
        end_at=effective_end,
        bucket_seconds=body.bucket_seconds,
        teacher_marks=_serialize_teacher_marks(body.teacher_marks),
        custom_prompt=prompt_text,
        result=analysis_result,
        created_by=current_user.get("id"),
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)
    record_id = int(record.id)
    await _release_read_session(db)
    return record_id


@router.post("/analysis/hot-questions/stream")
async def save_hot_question_analysis_stream(
    body: HotQuestionAnalysisSaveRequest,
    request: Request,
    current_user: Dict[str, Any] = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    # 设置阶段检查：prompt_template_id 缺失或已停用时必须在 SSE 响应开始前返回 404。
    if body.prompt_template_id:
        template = (
            await db.execute(
                select(AgentAnalysisPromptTemplate.id).where(
                    AgentAnalysisPromptTemplate.id == body.prompt_template_id,
                    AgentAnalysisPromptTemplate.is_active.is_(True),
                )
            )
        ).scalar_one_or_none()
        if template is None:
            raise HTTPException(status_code=404, detail="分析提示词模板不存在或已停用")

    try:
        prompt_text = await _resolve_prompt_text(
            db,
            prompt_template_id=body.prompt_template_id,
            custom_prompt=body.custom_prompt,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=safe_error_detail("读取分析提示词失败", exc)) from exc
    await _release_read_session(db)

    async def event_generator():
        try:
            effective_start, effective_end = _analysis_window(body.start_at, body.end_at)
            yield _sse("analysis_started", {"message": "开始热点问题深度分析", "progress": 0})
            yield _sse("step_started", {"step_id": "events", "message": "正在提取课堂对话事件", "progress": 15})
            analysis_result = await analyze_hot_questions_v2(
                db,
                agent_id=body.agent_id,
                start_at=effective_start,
                end_at=effective_end,
                class_name=body.class_name,
                task_sheet=body.task_sheet,
                bucket_seconds=body.bucket_seconds,
                teacher_marks=_serialize_teacher_marks(body.teacher_marks),
                custom_prompt=prompt_text,
            )
            yield _sse(
                "partial_result",
                {
                    "step_id": "analysis",
                    "message": "热点主题、时序和课程序列已生成",
                    "progress": 82,
                    "result": {
                        "theme_count": analysis_result.get("theme_count", 0),
                        "question_count": (analysis_result.get("summary") or {}).get("question_count", 0),
                        "teacher_anchor_count": (analysis_result.get("summary") or {}).get("teacher_anchor_count", 0),
                    },
                },
            )
            yield _sse(
                "step_started",
                {"step_id": "classification", "message": "正在归类学生提问（回应 / 生成性 / 无关）", "progress": 88},
            )
            analysis_agent = await _resolve_analysis_agent_credentials(
                db,
                analysis_agent_id=body.analysis_agent_id,
                role="hotspot_question_classification",
            )
            await _release_read_session(db)
            async for kind, frame in _await_with_keepalive(
                _attach_hot_classification(analysis_result, analysis_agent, body.task_sheet, prompt_text)
            ):
                if kind == "keepalive":
                    yield frame
            status_info = analysis_result["classification_status"]
            yield _sse(
                "partial_result",
                {
                    "step_id": "classification",
                    "message": status_info.get("reason") or "学生提问归类已完成",
                    "progress": 93,
                    "result": {
                        "classification_status": status_info["status"],
                        "totals": (analysis_result.get("question_classification") or {}).get("totals"),
                    },
                },
            )
            record_id = await _save_hot_record(
                db, body, current_user, effective_start, effective_end, prompt_text, analysis_result
            )
            yield _sse(
                "saved",
                {
                    "message": "热点问题分析完成，已保存结果",
                    "progress": 100,
                    "id": record_id,
                    "analysis_type": "hot_questions",
                    "view": "timeline",
                    "result": analysis_result,
                },
            )
        except asyncio.CancelledError:
            logger.info("SSE client disconnected, hot analysis cancelled")
        except Exception as exc:
            yield _sse("error", {"message": safe_error_detail("热点问题分析失败", exc), "progress": 100})

    return StreamingResponse(
        session_checked_stream(
            event_generator(),
            request,
            allowed_roles=("admin", "super_admin"),
            throttle=True,
        ),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no", "Connection": "keep-alive"},
    )
