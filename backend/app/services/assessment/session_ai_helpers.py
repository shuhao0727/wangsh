"""测评会话 AI 出题、单题评分与后台画像生成辅助模块。"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from loguru import logger

from app.models.assessment import (
    AssessmentAnswer,
    AssessmentConfig,
    AssessmentSession,
    StudentProfile,
)
from app.services.assessment.ai_response_parsing import (
    _parse_grading_json,
    _parse_question_json,
)


async def _ai_generate_realtime_question(
    db: AsyncSession,
    config: AssessmentConfig,
    knowledge_point: str,
    question_type: str,
    score: int,
    prompt_hint: str = "",
    history: list[str] | None = None,
) -> dict:
    """AI 实时生成一道知识点题目，返回题目快照 dict"""
    from app.services.agents.ai_agent import _AGENT_CACHE
    from app.services.agents.chat_blocking import run_agent_chat_blocking

    if not config.agent_id:
        raise ValueError("未配置出题智能体")

    history_text = ""
    if history:
        history_text = "\n已出过的题目（请勿重复）：\n" + "\n".join(f"- {h}" for h in history[-5:])

    type_desc = {"choice": "选择题（4个选项A/B/C/D）", "fill": "填空题"}.get(
        question_type, "选择题（4个选项A/B/C/D）"
    )

    prompt = f"""你是一位出题教师。请出一道{type_desc}，考察知识点「{knowledge_point}」。
{f"考察要求：{prompt_hint}" if prompt_hint else ""}
{history_text}

请只输出 JSON 格式：
{{"content": "题目内容", "options": {{"A": "选项A", "B": "选项B", "C": "选项C", "D": "选项D"}}, "correct_answer": "正确选项字母", "explanation": "答案解析"}}
如果是填空题，options 设为 null，correct_answer 为正确答案文本。"""

    _AGENT_CACHE.pop(config.agent_id, None)

    raw = await run_agent_chat_blocking(db, agent_id=config.agent_id, message=prompt)
    return _parse_question_json(raw, knowledge_point, question_type, score)


async def _generate_basic_profile_bg(session_id: int, config_id: int) -> None:
    """后台生成初级画像，不阻塞主流程。"""
    try:
        from app.db.database import AsyncSessionLocal
        from app.services.assessment.basic_profile_service import generate_basic_profile

        async with AsyncSessionLocal() as db:
            session_result = await db.execute(
                select(AssessmentSession)
                .options(selectinload(AssessmentSession.answers).selectinload(AssessmentAnswer.question))
                .where(AssessmentSession.id == session_id)
            )
            session = session_result.scalar_one_or_none()
            if not session:
                logger.error(f"初级画像后台生成失败: session_id={session_id} 不存在")
                return

            config_result = await db.execute(
                select(AssessmentConfig).where(AssessmentConfig.id == config_id)
            )
            config = config_result.scalar_one_or_none()
            if not config:
                logger.error(f"初级画像后台生成失败: config_id={config_id} 不存在")
                return

            await generate_basic_profile(db, session, config)
            await db.commit()
            logger.info(f"初级画像后台生成完成: session_id={session_id}")
    except Exception as e:
        logger.error(f"初级画像后台生成失败: session_id={session_id}, error={e}")


async def _generate_advanced_profile_bg(config_id: int, user_id: int, agent_id: int) -> None:
    """后台生成三维画像，不阻塞主流程。已有画像则跳过。"""
    try:
        from app.db.database import AsyncSessionLocal
        from app.schemas.assessment.profile import ProfileGenerateRequest
        from app.services.assessment.profile_service import generate_profile

        async with AsyncSessionLocal() as db:
            existing = await db.execute(
                select(StudentProfile.id).where(
                    StudentProfile.profile_type == "individual",
                    StudentProfile.target_id == str(user_id),
                    StudentProfile.config_id == config_id,
                ).limit(1)
            )
            if existing.scalar_one_or_none() is not None:
                logger.info(f"三维画像已存在，跳过自动生成: user_id={user_id}, config_id={config_id}")
                return

            req = ProfileGenerateRequest(
                profile_type="individual",
                target_id=str(user_id),
                config_id=config_id,
                agent_id=agent_id,
            )
            await generate_profile(db, req, user_id=user_id)
            logger.info(f"三维画像自动生成完成: user_id={user_id}, config_id={config_id}")
    except Exception as e:
        logger.error(f"三维画像自动生成失败: user_id={user_id}, config_id={config_id}, error={e}")


async def _ai_grade_answer(
    db: AsyncSession,
    config: AssessmentConfig,
    question: dict,
    student_answer: str,
    max_score: int,
) -> dict:
    """调用 AI 评分单道填空/简答题"""
    from app.services.agents.chat_blocking import run_agent_chat_blocking

    prompt = f"""你是一位严谨的阅卷教师。

【题目】
{question["content"]}

【参考答案】
{question["correct_answer"]}

【学生答案】
{student_answer}

【满分】{max_score} 分

请评分并给出反馈，只输出 JSON 格式：
{{"score": 得分（0 到 {max_score} 之间的整数）, "is_correct": 是否完全正确（boolean）, "feedback": "评语（50字以内，指出对错和改进方向）"}}"""

    if not config.agent_id:
        return {"score": 0, "is_correct": False, "feedback": "未配置评分智能体"}

    raw = await run_agent_chat_blocking(
        db, agent_id=config.agent_id, message=prompt
    )
    return _parse_grading_json(raw, max_score)
