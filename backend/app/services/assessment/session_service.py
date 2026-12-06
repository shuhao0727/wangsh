"""
测评会话服务 - 学生答题流程 + 管理端统计
"""

import hashlib
import json
import random
from contextlib import suppress
from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_, or_, text
from sqlalchemy.orm import selectinload

from loguru import logger

from app.models.assessment import (
    AssessmentConfig,
    AssessmentQuestion,
    AssessmentSession,
    AssessmentAnswer,
    AssessmentBasicProfile,
)
from app.services.assessment.answer_question import answer_question_fields, answer_review, student_question_options
from app.services.assessment.question_picker import load_fixed_question_pools
from app.services.assessment import session_admin_service as _admin_svc
from app.services.assessment.session_admin_service import (  # noqa: F401  有意回导，保持既有调用与测试 patch 契约
    _calc_knowledge_rates,
    _calc_trend_data,
    allow_retest,
    batch_allow_retest,
    get_config_sessions,
)
from app.services.assessment.session_ai_helpers import (  # noqa: F401  有意回导，保持既有调用与测试 patch 契约
    _ai_generate_realtime_question,
    _ai_grade_answer,
    _generate_advanced_profile_bg,
    _generate_basic_profile_bg,
)


# Compatibility exports keep existing callers and tests on the same parser contract.
from app.services.assessment.ai_response_parsing import (
    _parse_grading_json,
    _parse_question_json,
)
from app.services.assessment.scoring import (
    _aggregate_knowledge_rates,
    _calc_score_distribution,
    _first_attempt_per_kp,
)


# ─── 学生端 ───


def _availability_error(config: AssessmentConfig, now: datetime) -> str | None:
    """开放时间窗包含起止时刻；未设置的一侧不限制。"""
    if config.available_start and now < config.available_start:
        return "该测评尚未开始"
    if config.available_end and now > config.available_end:
        return "该测评已结束"
    return None


async def get_available_configs(
    db: AsyncSession, user_id: int, *, include_in_progress: bool = False
) -> list[dict]:
    """返回开放测评及本人答题状态，按需包含启用但在窗外的续答项。"""
    now = datetime.now(timezone.utc)
    configs = (await db.scalars(
        select(AssessmentConfig).where(AssessmentConfig.enabled.is_(True))
        .order_by(AssessmentConfig.created_at.desc())
    )).all()
    open_ids = {c.id for c in configs if _availability_error(c, now) is None}
    resume_ids = {c.id for c in configs} - open_ids if include_in_progress else set()
    if not (open_ids or resume_ids):
        return []

    in_progress = AssessmentSession.status == "in_progress"
    sessions = (await db.scalars(select(AssessmentSession).where(
        AssessmentSession.user_id == user_id,
        AssessmentSession.status != "archived",
        or_(AssessmentSession.config_id.in_(open_ids), and_(
            AssessmentSession.config_id.in_(resume_ids), in_progress,
        )),
    ).order_by(in_progress.desc(), AssessmentSession.started_at.desc().nulls_last(), AssessmentSession.id.desc()))).all()
    session_map: dict[int, AssessmentSession] = {}
    for session in sessions:
        session_map.setdefault(session.config_id, session)

    items = []
    for c in configs:
        s = session_map.get(c.id)
        if c.id not in open_ids and s is None:
            continue
        items.append({
            "id": c.id,
            "title": c.title,
            "total_score": c.total_score,
            "time_limit_minutes": c.time_limit_minutes,
            "available_end": c.available_end.isoformat() if c.available_end else None,
            "session_status": s.status if s else None,
            "session_id": s.id if s else None,
            "started_at": s.started_at if s and s.status == "in_progress" else None,
            "earned_score": s.earned_score if s else None,
        })
    return items


async def _lock_session_start(db: AsyncSession, config_id: int, user_id: int) -> None:
    """Serialize starts even when no session row exists (PostgreSQL only).

    The namespace and stable digest avoid Python's per-process hash and unrelated
    row locks. A digest collision only serializes unrelated starts; it cannot
    select another student's session. The request transaction owns/relinquishes
    the lock on commit/rollback/close, including provider failure or cancellation.
    SQLite remains a unit-test backend, not a concurrent-start guarantee.
    """
    if db.get_bind().dialect.name == "postgresql":
        key = int.from_bytes(hashlib.sha256(
            f"wangsh:assessment:start:{config_id}:{user_id}".encode("ascii")
        ).digest()[:8], "big", signed=True)
        await db.execute(
            text("SELECT pg_advisory_xact_lock(CAST(:key AS bigint))"), {"key": key}
        )


async def start_session(
    db: AsyncSession, config_id: int, user_id: int
) -> dict:
    """开始检测：校验 → 复用已有会话 → 新建时间窗校验 → 抽题 → 创建 session + answers"""
    # Lock before the first read so a waiter sees the committed session.
    await _lock_session_start(db, config_id, user_id)

    # 1. 校验配置
    config_result = await db.execute(
        select(AssessmentConfig).where(AssessmentConfig.id == config_id)
    )
    config = config_result.scalar_one_or_none()
    if not config:
        raise ValueError("测评配置不存在")
    if not config.enabled:
        raise ValueError("该测评尚未开放")

    # 2. 起测互斥后复用本人会话；等待保存/交卷行锁，不能跳过被锁会话
    existing_result = await db.execute(
        select(AssessmentSession).where(
            and_(
                AssessmentSession.config_id == config_id,
                AssessmentSession.user_id == user_id,
                AssessmentSession.status == "in_progress",
            )
        ).with_for_update().execution_options(populate_existing=True)
    )
    existing = existing_result.scalar_one_or_none()
    if existing:
        answer_count = await db.execute(
            select(func.count(AssessmentAnswer.id))
            .where(AssessmentAnswer.session_id == existing.id)
        )
        total_q = answer_count.scalar() or 0
        return {
            "session_id": existing.id,
            "config_title": config.title,
            "total_questions": total_q,
            "total_score": existing.total_score,
            "time_limit_minutes": config.time_limit_minutes,
            "started_at": existing.started_at,
        }

    # 时间窗仅限制新建，不中断已有会话的续答；拒绝须早于查题、AI 和写入。
    availability_error = _availability_error(config, datetime.now(timezone.utc))
    if availability_error:
        raise ValueError(availability_error)

    # 3. 抽固定题 + 生成自适应题首轮
    drawn_questions = await _draw_questions(db, config)
    adaptive_questions = await _load_adaptive_questions(db, config)

    if not drawn_questions and not adaptive_questions:
        raise ValueError("题库为空，请先添加题目或知识点配置")

    actual_total = sum(q.score for q in drawn_questions) + sum(q.score for q in adaptive_questions)

    # 4. 创建 session
    now = datetime.now(timezone.utc)
    session = AssessmentSession(
        config_id=config_id,
        user_id=user_id,
        status="in_progress",
        started_at=now,
        total_score=actual_total,
    )
    db.add(session)
    await db.flush()

    # 5. 创建固定题 answer 记录
    for q in drawn_questions:
        db.add(AssessmentAnswer(
            session_id=session.id,
            question_id=q.id,
            question_type=q.question_type,
            max_score=q.score,
            knowledge_point=q.knowledge_point,
        ))

    # 6. 每个知识点的首轮失败只回滚该题，不丢失新会话或已建答案。
    for aq in adaptive_questions:
        await _create_initial_adaptive_answer(db, config, session.id, aq)

    await db.commit()
    await db.refresh(session)

    return {
        "session_id": session.id,
        "config_title": config.title,
        "total_questions": len(drawn_questions) + len(adaptive_questions),
        "total_score": actual_total,
        "time_limit_minutes": config.time_limit_minutes,
        "started_at": session.started_at,
    }


async def _create_initial_adaptive_answer(
    db: AsyncSession, config: AssessmentConfig, session_id: int, question: AssessmentQuestion
) -> None:
    """Isolate a provider/SQL failure with a savepoint, retaining the placeholder contract."""
    adaptive_config = {}
    if question.adaptive_config:
        try:
            adaptive_config = json.loads(question.adaptive_config)
        except (json.JSONDecodeError, TypeError):
            pass
    answer_fields = {
        "session_id": session_id,
        "question_id": question.id,
        "question_type": question.question_type,
        "max_score": question.score,
        "knowledge_point": question.knowledge_point,
        "is_adaptive": True,
        "attempt_seq": 1,
    }
    try:
        # begin_nested flushes preceding answers first. Its rollback leaves that outer
        # state intact, unlike Session.rollback(), which also removes the new session.
        async with db.begin_nested():
            snapshot = await _ai_generate_realtime_question(
                db, config, question.knowledge_point or "未知",
                question.question_type, question.score,
                prompt_hint=adaptive_config.get("prompt_hint", ""),
            )
            db.add(AssessmentAnswer(**{
                **answer_fields,
                "question_snapshot": json.dumps(snapshot, ensure_ascii=False),
                "question_type": snapshot.get("question_type", question.question_type),
            }))
            await db.flush()
    except Exception as exc:
        logger.error(f"自适应首轮出题失败 kp={answer_fields['knowledge_point']}: {exc}")
        db.add(AssessmentAnswer(**answer_fields))


async def _draw_questions(
    db: AsyncSession, config: AssessmentConfig
) -> list[AssessmentQuestion]:
    """从题库按题型配置随机抽取固定题（mode=fixed）"""
    question_config = {}
    if config.question_config:
        try:
            question_config = json.loads(config.question_config)
        except json.JSONDecodeError:
            pass

    drawn: list[AssessmentQuestion] = []

    fixed_pools = await load_fixed_question_pools(db, config.id, question_config)

    for qtype, cfg in question_config.items():
        if isinstance(cfg, dict):
            count = cfg.get("count", 0)
        else:
            count = int(cfg) if cfg else 0
        if count <= 0:
            continue

        pool = fixed_pools.get(qtype, [])
        if not pool:
            continue

        sampled = random.sample(pool, min(count, len(pool)))
        drawn.extend(sampled)

    # 如果没有按题型配置抽到题，取全部固定题
    if not drawn:
        result = await db.execute(
            select(AssessmentQuestion)
            .where(and_(
                AssessmentQuestion.config_id == config.id,
                AssessmentQuestion.mode == "fixed",
            ))
        )
        drawn = list(result.scalars().all())

    return drawn


async def _load_adaptive_questions(
    db: AsyncSession, config: AssessmentConfig
) -> list[AssessmentQuestion]:
    """加载该配置下所有自适应知识点题（mode=adaptive）"""
    result = await db.execute(
        select(AssessmentQuestion).where(
            and_(
                AssessmentQuestion.config_id == config.id,
                AssessmentQuestion.mode == "adaptive",
            )
        )
    )
    return list(result.scalars().all())


# ─── 答题与提交 ───


async def get_session_questions(
    db: AsyncSession, session_id: int, user_id: int
) -> list[dict]:
    """获取本次检测的题目列表（不含正确答案）"""
    session = await _load_session(db, session_id, user_id)
    return await _student_questions(db, session.id)


async def resume_session(db: AsyncSession, session_id: int, user_id: int) -> dict:
    """Recheck the listed session and current time limit without writing."""
    session = await _load_session(db, session_id, user_id)
    result = {"session_id": session.id, "status": session.status}
    if session.status in ("submitted", "graded"):
        return result
    if session.status != "in_progress":
        raise ValueError("该检测无法继续答题")
    config = await db.get(AssessmentConfig, session.config_id)
    if not config or not config.enabled:
        raise ValueError("该测评尚未开放")
    return {
        **result,
        "config_title": config.title,
        "time_limit_minutes": config.time_limit_minutes,
        "started_at": session.started_at,
        "questions": await _student_questions(db, session.id),
    }


async def _student_questions(db: AsyncSession, session_id: int) -> list[dict]:
    answers_result = await db.execute(
        select(AssessmentAnswer)
        .options(selectinload(AssessmentAnswer.question))
        .where(AssessmentAnswer.session_id == session_id)
        .order_by(AssessmentAnswer.id)
    )
    answers = list(answers_result.scalars().all())

    items = []
    for answer in answers:
        fields = answer_question_fields(answer)
        adaptive = bool(answer.question_snapshot)
        question = None if adaptive else answer.question
        items.append({
            "answer_id": answer.id,
            "question_type": answer.question_type,
            "content": fields["content"],
            "options": student_question_options(fields["options"]),
            "score": answer.max_score,
            "student_answer": answer.student_answer,
            "is_answered": answer.student_answer is not None,
            "is_adaptive": adaptive,
            "knowledge_point": answer.knowledge_point or (question.knowledge_point if question else None),
            "attempt_seq": answer.attempt_seq or 1,
        })
    return items


def _text_matches(student_answer: str, correct_answer: str) -> bool:
    """填空题/无 AI 评分时的文本比对：去空白、忽略大小写。"""
    return student_answer.strip().lower() == correct_answer.strip().lower()


async def _grade_fill_answer(db, session, answer, student_answer: str, question: dict) -> dict:
    """填空题判分：配置了评分智能体时走 AI，失败或无智能体时文本比对兜底。"""
    correct_answer = question["correct_answer"] or ""
    result: dict = {"correct_answer": correct_answer}
    config = (await db.execute(
        select(AssessmentConfig).where(AssessmentConfig.id == session.config_id)
    )).scalar_one()

    if question["content"] and getattr(config, "agent_id", None):
        try:
            grading = await _ai_grade_answer(db, config, question, student_answer, answer.max_score)
            answer.ai_score = grading["score"]
            answer.is_correct = grading["is_correct"]
            answer.ai_feedback = grading["feedback"]
            return {**result, "is_correct": grading["is_correct"], "earned_score": grading["score"],
                    "ai_feedback": grading["feedback"]}
        except Exception as exc:
            logger.error(f"AI 评分失败 answer_id={answer.id}: {exc}")

    # 未配置评分智能体或 AI 失败：回退文本比对，避免正确答案被误判为 0 分
    is_correct = _text_matches(student_answer, correct_answer)
    answer.is_correct = is_correct
    answer.ai_score = answer.max_score if is_correct else 0
    return {**result, "is_correct": is_correct, "earned_score": answer.ai_score}


async def _grade_answer(db, session, answer, student_answer: str) -> dict:
    """按题型判分并写回答题记录，返回需要合并进响应的字段。"""
    if answer.question_type == "choice":
        question = answer_question_fields(answer)
        correct_answer = question["correct_answer"] or ""
        is_correct = correct_answer.strip().upper() == student_answer.strip().upper()
        answer.is_correct = is_correct
        answer.ai_score = answer.max_score if is_correct else 0
        return {"is_correct": is_correct, "correct_answer": correct_answer,
                "explanation": question["explanation"] or "", "earned_score": answer.ai_score}
    if answer.question_type == "fill":
        return await _grade_fill_answer(db, session, answer, student_answer, answer_question_fields(answer))
    # short_answer：仅保存，由教师或后续流程评分
    return {}


def _mastery_status(consecutive_correct: int, mastery_streak: int,
                    answer_correct: bool, total_attempts: int, max_attempts: int) -> str:
    """按连续答对与尝试次数判定掌握状态。"""
    if consecutive_correct >= mastery_streak:
        return "mastered"
    if total_attempts >= max_attempts:
        return "max_attempts_reached"
    return "practicing"


async def _append_adaptive_question(db, session, answer, result: dict) -> None:
    """自适应题：按知识点连续答对/尝试次数决定是否追加新题，并写回 result。"""
    knowledge_point = getattr(answer, "knowledge_point", None)
    if not (getattr(answer, "is_adaptive", False) and knowledge_point):
        return

    config = (await db.execute(
        select(AssessmentConfig).where(AssessmentConfig.id == session.config_id)
    )).scalar_one()
    adaptive_config = {}
    adaptive_question = (await db.execute(
        select(AssessmentQuestion).where(
            and_(
                AssessmentQuestion.config_id == session.config_id,
                AssessmentQuestion.mode == "adaptive",
                AssessmentQuestion.knowledge_point == knowledge_point,
            )
        )
    )).scalar_one_or_none()
    if adaptive_question and adaptive_question.adaptive_config:
        with suppress(Exception):
            adaptive_config = json.loads(adaptive_question.adaptive_config)

    mastery_streak = adaptive_config.get("mastery_streak", 2)
    max_attempts = adaptive_config.get("max_attempts", 5)

    attempts = list((await db.execute(
        select(AssessmentAnswer).options(selectinload(AssessmentAnswer.question)).where(
            and_(
                AssessmentAnswer.session_id == session.id,
                AssessmentAnswer.knowledge_point == knowledge_point,
                AssessmentAnswer.student_answer.isnot(None),
            )
        ).order_by(AssessmentAnswer.attempt_seq.asc())
    )).scalars().all())

    consecutive_correct = 0
    for previous in reversed(attempts):
        if not previous.is_correct:
            break
        consecutive_correct += 1
    total_attempts = len(attempts)

    status = _mastery_status(consecutive_correct, mastery_streak, answer.is_correct, total_attempts, max_attempts)
    result["mastery_status"] = status
    if status != "practicing" or answer.is_correct:
        return

    try:
        history = []
        for previous in attempts:
            if previous.question_snapshot:
                with suppress(Exception):
                    history.append(json.loads(previous.question_snapshot).get("content", ""))
            elif previous.question and previous.question.content:
                history.append(previous.question.content)

        snapshot = await _ai_generate_realtime_question(
            db, config, knowledge_point, answer.question_type, answer.max_score,
            prompt_hint=adaptive_config.get("prompt_hint", ""),
            history=history,
        )
        new_answer = AssessmentAnswer(
            session_id=session.id,
            question_id=adaptive_question.id if adaptive_question else None,
            question_snapshot=json.dumps(snapshot, ensure_ascii=False),
            question_type=snapshot.get("question_type", answer.question_type),
            max_score=answer.max_score,
            knowledge_point=knowledge_point,
            is_adaptive=True,
            attempt_seq=total_attempts + 1,
        )
        db.add(new_answer)
        await db.flush()
        result["next_question"] = {
            "answer_id": new_answer.id,
            "question_type": new_answer.question_type,
            "content": snapshot.get("content", ""),
            "options": student_question_options(snapshot.get("options")),
            "score": new_answer.max_score,
            "is_adaptive": True,
            "knowledge_point": knowledge_point,
            "attempt_seq": new_answer.attempt_seq,
        }
    except Exception as exc:
        logger.error(f"自适应追加出题失败 kp={knowledge_point}: {exc}")
        result["mastery_status"] = "error"


async def submit_answer(
    db: AsyncSession,
    session_id: int,
    user_id: int,
    answer_id: int,
    student_answer: str,
) -> dict:
    """提交单题答案 — 支持固定题和自适应题。"""
    session = await _load_session(db, session_id, user_id, for_update=True)
    if session.status != "in_progress":
        raise ValueError("该检测已提交，无法继续答题")

    answer = (await db.execute(
        select(AssessmentAnswer)
        .options(selectinload(AssessmentAnswer.question))
        .execution_options(populate_existing=True)
        .where(and_(AssessmentAnswer.id == answer_id, AssessmentAnswer.session_id == session_id))
    )).scalar_one_or_none()
    if not answer:
        raise ValueError("答题记录不存在")
    if answer.student_answer is not None:
        raise ValueError("该题已提交过答案，不可重复提交")

    answer.student_answer = student_answer
    answer.answered_at = datetime.now(timezone.utc)

    result = {
        "answer_id": answer.id,
        "question_type": answer.question_type,
        "is_correct": None,
        "correct_answer": None,
        "explanation": None,
        "earned_score": None,
        "max_score": answer.max_score,
        "ai_feedback": None,
        "next_question": None,
        "mastery_status": None,
    }
    result.update(await _grade_answer(db, session, answer, student_answer))
    await _append_adaptive_question(db, session, answer, result)

    await db.commit()
    return result


async def submit_session(
    db: AsyncSession, session_id: int, user_id: int
) -> dict:
    """提交整卷：AI 评分简答题 → 计算总分 → 生成初级画像"""
    session = await _load_session(
        db, session_id, user_id, load_answers=True, for_update=True
    )
    if session.status != "in_progress":
        raise ValueError("该检测已提交")

    # 加载 config
    config_result = await db.execute(
        select(AssessmentConfig).where(AssessmentConfig.id == session.config_id)
    )
    config = config_result.scalar_one()

    # AI 评分未评分的简答题
    for answer in session.answers:
        if answer.student_answer is None:
            answer.ai_score = 0
            answer.is_correct = False
            answer.ai_feedback = "未作答"
            continue

        if answer.question_type == "short_answer" and answer.ai_score is None:
            question = answer_question_fields(answer)
            if question["content"]:
                try:
                    grading = await _ai_grade_answer(
                        db, config, question, answer.student_answer, answer.max_score
                    )
                    answer.ai_score = grading["score"]
                    answer.is_correct = grading["is_correct"]
                    answer.ai_feedback = grading["feedback"]
                except Exception as e:
                    logger.error(f"简答题 AI 评分失败 answer_id={answer.id}: {e}")
                    answer.ai_score = 0
                    answer.ai_feedback = "AI 评分失败"

        # 确保所有题目都有 ai_score
        if answer.ai_score is None:
            answer.ai_score = 0

    # 计算总分（自适应题只算首次成绩）
    deduped = _first_attempt_per_kp(session.answers)
    earned = sum(a.ai_score or 0 for a in deduped)
    total = sum(a.max_score for a in deduped)
    now = datetime.now(timezone.utc)
    session.earned_score = earned
    session.total_score = total
    session.status = "graded"
    session.submitted_at = now

    await db.flush()

    await db.commit()

    # 返回画像生成参数，由调用方决定如何触发后台任务
    bg_basic_params = {
        "session_id": session.id,
        "config_id": session.config_id,
    }
    bg_profile_params = None
    if config.agent_id:
        bg_profile_params = {
            "config_id": session.config_id,
            "user_id": session.user_id,
            "agent_id": config.agent_id,
        }

    return {
        "session_id": session.id,
        "status": session.status,
        "earned_score": earned,
        "total_score": total,
        "basic_profile_id": None,
        "summary": None,
        "_bg_basic_params": bg_basic_params,
        "_bg_profile_params": bg_profile_params,
    }


async def get_session_result(
    db: AsyncSession, session_id: int, user_id: int
) -> dict:
    """获取已提交/已评分的检测结果（含每题详情）"""
    session = await _load_session(db, session_id, user_id, load_answers=True)
    if session.status not in ("submitted", "graded"):
        raise ValueError("该检测尚未提交，无法查看结果")

    config_result = await db.execute(
        select(AssessmentConfig).where(AssessmentConfig.id == session.config_id)
    )
    config = config_result.scalar_one()

    # 查询 basic_profile
    bp_result = await db.execute(
        select(AssessmentBasicProfile)
        .where(AssessmentBasicProfile.session_id == session_id)
    )
    bp = bp_result.scalar_one_or_none()

    return {
        "session_id": session.id,
        "config_id": config.id,
        "config_title": config.title,
        "status": session.status,
        "earned_score": session.earned_score,
        "total_score": session.total_score,
        "started_at": session.started_at,
        "submitted_at": session.submitted_at,
        "answers": [answer_review(answer) for answer in session.answers],
        "basic_profile_id": bp.id if bp else None,
    }


# ─── 管理端统计转发（保留本模块统计函数 patch 点） ───


async def get_config_statistics(
    db: AsyncSession,
    config_id: int,
    class_name: str | None = None,
    time_field: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
) -> dict:
    return await _admin_svc.get_config_statistics(
        db,
        config_id,
        class_name=class_name,
        time_field=time_field,
        start_date=start_date,
        end_date=end_date,
        calc_knowledge_rates=_calc_knowledge_rates,
        calc_trend_data=_calc_trend_data,
        calc_score_distribution=_calc_score_distribution,
    )


# ─── 内部工具函数 ───


async def _load_session(
    db: AsyncSession,
    session_id: int,
    user_id: int,
    load_answers: bool = False,
    for_update: bool = False,
) -> AssessmentSession:
    """加载 session 并校验归属"""
    query = select(AssessmentSession).where(AssessmentSession.id == session_id)
    if for_update:
        # Serialize answer writes and settlement on the same session before reading
        # status/answers. Refresh identity-map state after waiting for another writer.
        query = query.with_for_update().execution_options(populate_existing=True)
    if load_answers:
        query = query.options(
            selectinload(AssessmentSession.answers)
            .selectinload(AssessmentAnswer.question)
        )
    result = await db.execute(query)
    session = result.scalar_one_or_none()
    if not session:
        raise ValueError("检测会话不存在")
    if session.user_id != user_id:
        raise ValueError("无权访问此检测会话")
    return session
