"""测评会话管理端服务：重测、学生答题列表分页筛选与多维聚合统计。"""

from __future__ import annotations

from datetime import datetime
from typing import Callable, Optional

from sqlalchemy import Date, and_, cast, delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.assessment import (
    AssessmentAnswer,
    AssessmentConfig,
    AssessmentQuestion,
    AssessmentSession,
    StudentProfile,
)
from app.services.assessment.scoring import (
    _aggregate_knowledge_rates,
    _calc_score_distribution,
    _first_attempt_per_kp,
)


def _resolve_time_col(time_field: Optional[str]):
    if time_field in ("submitted_at", "started_at"):
        return getattr(AssessmentSession, time_field, None)
    return None


def _apply_time_filter(stmt, time_col, start_date: Optional[str], end_date: Optional[str]):
    if time_col is None:
        return stmt
    if start_date:
        stmt = stmt.where(time_col >= datetime.strptime(start_date, "%Y-%m-%d").date())
    if end_date:
        stmt = stmt.where(time_col < datetime.strptime(end_date, "%Y-%m-%d").date())
    return stmt


async def allow_retest(db: AsyncSession, session_id: int) -> dict:
    """管理员允许学生重新测试：直接删除旧 session（级联删除答题记录和初级画像），同时删除三维画像"""
    result = await db.execute(
        select(AssessmentSession).where(AssessmentSession.id == session_id)
    )
    session = result.scalar_one_or_none()
    if not session:
        raise ValueError("答题记录不存在")
    if session.status not in ("graded", "submitted"):
        raise ValueError("只能对已提交/已评分的记录允许重测")

    user_id = session.user_id
    config_id = session.config_id

    await db.execute(
        delete(StudentProfile).where(
            StudentProfile.profile_type == "individual",
            StudentProfile.target_id == str(user_id),
            StudentProfile.config_id == config_id,
        )
    )
    await db.delete(session)
    await db.commit()
    return {"session_id": session_id, "status": "deleted", "message": "已删除旧记录，学生可重新测试"}


async def batch_allow_retest(
    db: AsyncSession,
    config_id: int,
    session_ids: list[int] | None = None,
    class_name: str | None = None,
) -> dict:
    """批量允许重测：直接删除旧 session 及关联数据"""
    from app.models.core.user import User

    conditions = [
        AssessmentSession.config_id == config_id,
        AssessmentSession.status.in_(["graded", "submitted"]),
    ]

    if session_ids:
        conditions.append(AssessmentSession.id.in_(session_ids))
    elif class_name:
        user_result = await db.execute(select(User.id).where(User.class_name == class_name))
        user_ids = [r[0] for r in user_result.all()]
        if not user_ids:
            return {"deleted_count": 0, "message": "该班级没有可重测的记录"}
        conditions.append(AssessmentSession.user_id.in_(user_ids))
    else:
        raise ValueError("需要提供 session_ids 或 class_name")

    rows = (await db.execute(select(AssessmentSession.id, AssessmentSession.user_id).where(and_(*conditions)))).all()
    if not rows:
        return {"deleted_count": 0, "message": "没有可重测的记录"}

    del_session_ids = [r[0] for r in rows]
    del_user_ids = list({r[1] for r in rows})

    await db.execute(
        delete(StudentProfile).where(
            StudentProfile.profile_type == "individual",
            StudentProfile.target_id.in_([str(uid) for uid in del_user_ids]),
            StudentProfile.config_id == config_id,
        )
    )
    await db.execute(delete(AssessmentSession).where(AssessmentSession.id.in_(del_session_ids)))
    await db.commit()
    count = len(del_session_ids)
    return {"deleted_count": count, "message": f"已删除 {count} 条记录，学生可重新测试"}


def _apply_session_list_filters(
    stmt,
    user_model,
    *,
    class_name: str | None,
    search: str | None,
    status: str | None,
    time_col,
    start_date: str | None,
    end_date: str | None,
):
    if class_name or search:
        stmt = stmt.join(user_model, AssessmentSession.user_id == user_model.id)
    if class_name:
        stmt = stmt.where(user_model.class_name == class_name)
    if search:
        like_pat = f"%{search}%"
        stmt = stmt.where(or_(user_model.full_name.ilike(like_pat), user_model.username.ilike(like_pat)))
    if status:
        stmt = stmt.where(AssessmentSession.status == status)
    return _apply_time_filter(stmt, time_col, start_date, end_date)


def _serialize_session_item(session: AssessmentSession) -> dict:
    user_name = None
    user_class = None
    if session.user:
        user_name = getattr(session.user, "full_name", None) or getattr(session.user, "username", None)
        user_class = getattr(session.user, "class_name", None)
    return {
        "id": session.id,
        "user_id": session.user_id,
        "user_name": user_name,
        "class_name": user_class,
        "status": session.status,
        "earned_score": session.earned_score,
        "total_score": session.total_score,
        "started_at": session.started_at,
        "submitted_at": session.submitted_at,
        "created_at": session.created_at,
    }


async def get_config_sessions(
    db: AsyncSession,
    config_id: int,
    skip: int = 0,
    limit: int | None = 20,
    class_name: str | None = None,
    status: str | None = None,
    search: str | None = None,
    time_field: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
) -> tuple[list[dict], int]:
    """管理端：获取某配置下的学生答题列表"""
    from app.models.core.user import User

    time_col = _resolve_time_col(time_field)
    filter_kwargs = {
        "class_name": class_name,
        "search": search,
        "status": status,
        "time_col": time_col,
        "start_date": start_date,
        "end_date": end_date,
    }
    base = _apply_session_list_filters(
        select(AssessmentSession).where(AssessmentSession.config_id == config_id),
        User,
        **filter_kwargs,
    )
    count_base = _apply_session_list_filters(
        select(func.count(AssessmentSession.id)).where(AssessmentSession.config_id == config_id),
        User,
        **filter_kwargs,
    )

    total = (await db.execute(count_base)).scalar() or 0
    query = base.options(selectinload(AssessmentSession.user)).order_by(AssessmentSession.created_at.desc())
    if limit is not None:
        query = query.offset(skip).limit(limit)
    sessions = list((await db.execute(query)).scalars().all())
    return [_serialize_session_item(s) for s in sessions], total


async def _calc_knowledge_rates(
    db: AsyncSession, config_id: int, session_ids: list[int] | None = None
) -> dict:
    """计算各知识点平均得分率（返回百分比 0-100）"""
    # 只取聚合所需的列（不实例化 ORM 对象、不加载 question 关联），
    # 6000 名学生 × 25 题时，全量 ORM 实例约 7.5 万个、接近 75MB；
    # 按列取回后同样计算只占几 MB，且往返次数仍为 1。
    question = AssessmentQuestion
    base = (
        select(
            AssessmentAnswer.session_id.label("session_id"),
            func.coalesce(
                func.nullif(AssessmentAnswer.knowledge_point, ""), question.knowledge_point,
            ).label("knowledge_point"),
            AssessmentAnswer.attempt_seq.label("attempt_seq"),
            AssessmentAnswer.is_adaptive.label("is_adaptive"),
            AssessmentAnswer.id.label("id"),
            AssessmentAnswer.ai_score.label("ai_score"),
            AssessmentAnswer.max_score.label("max_score"),
        )
        .select_from(AssessmentAnswer)
        .outerjoin(question, AssessmentAnswer.question_id == question.id)
    )
    if session_ids is not None:
        if not session_ids:
            return {}
        answers_result = await db.execute(base.where(AssessmentAnswer.session_id.in_(session_ids)))
    else:
        session_ids_q = (
            select(AssessmentSession.id)
            .where(
                and_(
                    AssessmentSession.config_id == config_id,
                    AssessmentSession.status == "graded",
                )
            )
        )
        answers_result = await db.execute(base.where(AssessmentAnswer.session_id.in_(session_ids_q)))
    answers = _first_attempt_per_kp(list(answers_result.all()))
    return _aggregate_knowledge_rates(answers)


async def _calc_trend_data(
    db: AsyncSession,
    config_id: int,
    class_name: str | None,
    time_col,
    start_date: str | None,
    end_date: str | None,
) -> list[dict]:
    """按天聚合提交趋势：每天提交数 + 平均分"""
    from app.models.core.user import User

    effective_col = time_col if time_col is not None else AssessmentSession.submitted_at
    stmt = select(
        cast(AssessmentSession.submitted_at, Date).label("d"),
        func.count(AssessmentSession.id).label("cnt"),
        func.avg(AssessmentSession.earned_score).label("avg_s"),
    ).where(
        and_(
            AssessmentSession.config_id == config_id,
            AssessmentSession.status == "graded",
        )
    )
    stmt = _apply_time_filter(stmt, effective_col, start_date, end_date)
    if class_name:
        stmt = stmt.join(User, AssessmentSession.user_id == User.id).where(User.class_name == class_name)

    stmt = stmt.group_by(cast(AssessmentSession.submitted_at, Date)).order_by(
        cast(AssessmentSession.submitted_at, Date)
    )
    rows = (await db.execute(stmt)).all()
    return [
        {
            "date": str(row.d),
            "count": row.cnt,
            "avg_score": round(float(row.avg_s), 1) if row.avg_s is not None else None,
        }
        for row in rows
    ]


async def get_config_statistics(
    db: AsyncSession,
    config_id: int,
    class_name: str | None = None,
    time_field: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    *,
    calc_knowledge_rates: Callable = _calc_knowledge_rates,
    calc_trend_data: Callable = _calc_trend_data,
    calc_score_distribution: Callable = _calc_score_distribution,
) -> dict:
    """管理端：聚合统计"""
    from app.models.core.user import User

    config = (
        await db.execute(select(AssessmentConfig).where(AssessmentConfig.id == config_id))
    ).scalar_one_or_none()
    if not config:
        raise ValueError("测评配置不存在")

    time_col = _resolve_time_col(time_field)
    graded = _apply_time_filter(
        select(AssessmentSession).where(
            and_(AssessmentSession.config_id == config_id, AssessmentSession.status == "graded")
        ),
        time_col,
        start_date,
        end_date,
    )
    all_q = _apply_time_filter(
        select(func.count(AssessmentSession.id)).where(AssessmentSession.config_id == config_id),
        time_col,
        start_date,
        end_date,
    )
    if class_name:
        graded = graded.join(User, AssessmentSession.user_id == User.id).where(User.class_name == class_name)
        all_q = all_q.join(User, AssessmentSession.user_id == User.id).where(User.class_name == class_name)

    sessions = list((await db.execute(graded)).scalars().all())
    total_students = len(sessions)
    all_count = (await db.execute(all_q)).scalar() or 0

    if total_students == 0:
        return {
            "config_id": config_id,
            "config_title": config.title,
            "total_students": all_count,
            "submitted_count": 0,
            "avg_score": None,
            "max_score": None,
            "min_score": None,
            "pass_rate": None,
            "knowledge_rates": None,
            "score_distribution": None,
            "trend_data": None,
        }

    scores = [s.earned_score or 0 for s in sessions]
    pass_threshold = config.total_score * 0.6
    pass_count = sum(1 for s in scores if s >= pass_threshold)

    return {
        "config_id": config_id,
        "config_title": config.title,
        "total_students": all_count,
        "submitted_count": total_students,
        "avg_score": round(sum(scores) / len(scores), 1),
        "max_score": max(scores),
        "min_score": min(scores),
        "pass_rate": round(pass_count / total_students, 3),
        "knowledge_rates": await calc_knowledge_rates(db, config_id, session_ids=[s.id for s in sessions]),
        "score_distribution": calc_score_distribution(scores, config.total_score),
        "trend_data": await calc_trend_data(db, config_id, class_name, time_col, start_date, end_date),
    }
