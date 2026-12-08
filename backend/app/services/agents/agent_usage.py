"""
智能体使用记录服务
提供使用记录的创建、查询和统计功能（基于 znt_conversation_sessions 会话头表）
"""

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.agents import AIAgent, ZntConversationSession
from app.models.core import User
from app.services.agents.assistant_answer_sanitizer import sanitize_assistant_answer
from app.services.agents.chat_persistence import (
    assert_session_ownership,
    find_recent_duplicate_turn,
    persist_conversation_turn,
)

SHANGHAI_TZ = ZoneInfo("Asia/Shanghai")


def _parse_usage_datetime(value: Optional[str], is_end: bool = False) -> Optional[datetime]:
    if not value:
        return None
    raw = value.strip()
    if not raw:
        return None
    date_only = len(raw) <= 10 and "T" not in raw and " " not in raw
    try:
        normalized = raw.replace("Z", "+00:00")
        parsed = datetime.fromisoformat(normalized)
    except ValueError:
        parsed = datetime.strptime(raw, "%Y-%m-%d")
        date_only = True
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=SHANGHAI_TZ)
    parsed_utc = parsed.astimezone(timezone.utc)
    if is_end and date_only:
        return parsed_utc + timedelta(days=1)
    if is_end:
        return parsed_utc + timedelta(seconds=1)
    return parsed_utc


def _build_usage_response_from_session(row: Dict[str, Any]) -> Dict[str, Any]:
    user_id = row.get("user_id")
    agent_id = row.get("agent_id")
    display_user_name = row.get("display_user_name")
    display_agent_name = row.get("display_agent_name")

    user = None
    if user_id:
        user = {
            "id": int(user_id),
            "student_id": row.get("student_id"),
            "name": row.get("full_name") or display_user_name,
            "grade": row.get("study_year"),
            "class_name": row.get("class_name"),
            "is_active": row.get("user_is_active"),
        }

    moxing = None
    if agent_id:
        moxing = {
            "id": int(agent_id),
            "agent_name": display_agent_name,
            "agent_type": row.get("agent_type") or "general",
            "model_name": row.get("agent_model_name") or row.get("model_name"),
            "user_id": None,
            "status": row.get("agent_is_active"),
            "description": None,
        }

    return {
        "id": int(row.get("id") or 0),
        "user_id": int(user_id or 0),
        "moxing_id": int(agent_id or 0),
        "question": row.get("question") or "",
        "answer": sanitize_assistant_answer(row.get("answer")),
        "session_id": row.get("session_id"),
        "response_time_ms": row.get("response_time_ms"),
        "used_at": row.get("used_at"),
        "created_at": row.get("created_at"),
        "user": user,
        "moxing": moxing,
        "additional_data": {
            "turns": int(row.get("turns") or 0),
            "status": row.get("status") or "completed",
            "last_question": row.get("last_question") or "",
            "model_name": row.get("model_name"),
        },
    }


def _format_created_usage(
    *,
    record_id: int,
    user: Optional[User],
    agent: Optional[AIAgent],
    question: str,
    safe_answer: str,
    session_id: Optional[str],
    response_time_ms: Optional[int],
    persisted_at: datetime,
) -> Dict[str, Any]:
    return {
        "id": record_id,
        "user_id": (user.id if user else 0),
        "moxing_id": (agent.id if agent else 0),
        "question": question,
        "answer": safe_answer,
        "session_id": session_id,
        "response_time_ms": response_time_ms,
        "used_at": persisted_at,
        "created_at": persisted_at,
        "user": (
            {
                "id": user.id,
                "student_id": user.student_id,
                "name": user.full_name,
                "grade": user.study_year,
                "class_name": user.class_name,
                "is_active": user.is_active,
            }
            if user
            else None
        ),
        "moxing": (
            {
                "id": agent.id,
                "agent_name": agent.name,
                "agent_type": agent.agent_type,
                "model_name": agent.model_name,
                "user_id": None,
                "status": agent.is_active,
                "description": None,
            }
            if agent
            else None
        ),
        "additional_data": None,
    }


async def _resolve_usage_user(db: AsyncSession, user_id: Optional[int]) -> Optional[User]:
    if user_id is None:
        return None
    return (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()


async def _find_dedup_usage(
    db: AsyncSession,
    *,
    session_id: Optional[str],
    user_id: Optional[int],
    question: str,
    safe_answer: str,
) -> Optional[ZntConversationSession]:
    if not session_id or user_id is None:
        return None
    await assert_session_ownership(db, session_id=session_id, user_id=int(user_id))
    return await find_recent_duplicate_turn(
        db,
        session_id=session_id,
        user_id=int(user_id),
        question=question,
        safe_answer=safe_answer,
    )


async def _refresh_and_pick_primary(db: AsyncSession, *rows: Any) -> tuple[int, Optional[datetime]]:
    target = next((r for r in rows if r is not None), None)
    if target is None:
        return 0, None
    if hasattr(db, "refresh"):
        await db.refresh(target)
    return int(getattr(target, "id", None) or 0), getattr(target, "created_at", None)


async def create_agent_usage(
    db: AsyncSession,
    *,
    agent_id: int,
    user_id: Optional[int] = None,
    question: Optional[str] = None,
    answer: Optional[str] = None,
    session_id: Optional[str] = None,
    response_time_ms: Optional[int] = None,
    used_at: Optional[datetime] = None,
) -> Dict[str, Any]:
    # 对话记录的权威时间必须来自服务端，不能信任浏览器/客户端时间。
    used_at_value = datetime.now(timezone.utc)
    clean_session = session_id.strip() if isinstance(session_id, str) and session_id.strip() else None

    agent = (await db.execute(select(AIAgent).where(AIAgent.id == agent_id))).scalar_one_or_none()
    user = await _resolve_usage_user(db, user_id)

    safe_answer = sanitize_assistant_answer(answer) if answer is not None else None
    dup = await _find_dedup_usage(
        db,
        session_id=clean_session,
        user_id=user_id,
        question=question or "",
        safe_answer=safe_answer or "",
    )
    if dup is not None:
        return _format_created_usage(
            record_id=int(dup.id or 0),
            user=user,
            agent=agent,
            question=question or "",
            safe_answer=safe_answer or "",
            session_id=clean_session,
            response_time_ms=dup.response_time_ms if dup.response_time_ms is not None else response_time_ms,
            persisted_at=dup.last_message_at or used_at_value,
        )

    question_row, answer_row, session_row = await persist_conversation_turn(
        db,
        user_id=user.id if user else None,
        user_name=user.full_name if user else None,
        agent_id=agent.id if agent else None,
        agent_name=agent.name if agent else None,
        session_id=clean_session,
        question=question,
        answer=safe_answer,
        response_time_ms=response_time_ms,
        model_name=getattr(agent, "model_name", None) if agent else None,
        status="completed",
        used_at=used_at_value,
    )
    record_id, row_created_at = await _refresh_and_pick_primary(db, session_row, answer_row, question_row)

    return _format_created_usage(
        record_id=record_id,
        user=user,
        agent=agent,
        question=question or "",
        safe_answer=safe_answer or "",
        session_id=clean_session,
        response_time_ms=response_time_ms,
        persisted_at=row_created_at or used_at_value,
    )


def _build_session_usage_filters(
    *,
    keyword: Optional[str] = None,
    student_id: Optional[str] = None,
    student_name: Optional[str] = None,
    class_name: Optional[str] = None,
    grade: Optional[str] = None,
    agent_name: Optional[str] = None,
    start_dt: Optional[datetime] = None,
    end_dt: Optional[datetime] = None,
    include_archived: bool = False,
) -> tuple[List[str], Dict[str, Any]]:
    """构造基于会话头表的 ANSI SQL 过滤条件。"""
    where: List[str] = ["1=1"]
    params: Dict[str, Any] = {}

    if not include_archived:
        where.append("s.is_archived = FALSE")

    if keyword:
        params["keyword"] = f"%{keyword}%"
        conv_archived_guard = "" if include_archived else "AND c.is_archived = FALSE"
        where.append(
            "("
            "LOWER(COALESCE(s.first_question, '')) LIKE LOWER(:keyword) "
            "OR LOWER(COALESCE(s.last_question, '')) LIKE LOWER(:keyword) "
            "OR LOWER(COALESCE(s.last_answer, '')) LIKE LOWER(:keyword) "
            f"OR EXISTS (SELECT 1 FROM znt_conversations c WHERE c.session_id = s.session_id "
            f"AND (s.user_id IS NULL OR c.user_id = s.user_id) {conv_archived_guard} "
            "AND LOWER(c.content) LIKE LOWER(:keyword))"
            ")"
        )

    if start_dt is not None:
        params["start_dt"] = start_dt
        where.append("s.last_message_at >= :start_dt")
    if end_dt is not None:
        params["end_dt"] = end_dt
        where.append("s.last_message_at < :end_dt")

    if student_id:
        params["student_id"] = f"%{student_id}%"
        where.append("LOWER(COALESCE(u.student_id, '')) LIKE LOWER(:student_id)")
    if student_name:
        params["student_name"] = f"%{student_name}%"
        where.append(
            "(LOWER(COALESCE(u.full_name, '')) LIKE LOWER(:student_name) "
            "OR LOWER(COALESCE(s.user_name, '')) LIKE LOWER(:student_name))"
        )
    if class_name:
        params["class_name"] = f"%{class_name}%"
        where.append("LOWER(COALESCE(u.class_name, '')) LIKE LOWER(:class_name)")
    if grade:
        params["grade"] = grade
        where.append("u.study_year = :grade")
    if agent_name:
        params["agent_name"] = f"%{agent_name}%"
        where.append(
            "(LOWER(COALESCE(a.name, '')) LIKE LOWER(:agent_name) "
            "OR LOWER(COALESCE(s.agent_name, '')) LIKE LOWER(:agent_name))"
        )

    return where, params


async def get_agent_usage_list(
    db: AsyncSession,
    *,
    keyword: Optional[str] = None,
    student_id: Optional[str] = None,
    student_name: Optional[str] = None,
    class_name: Optional[str] = None,
    grade: Optional[str] = None,
    agent_name: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    page: int = 1,
    page_size: int = 20,
    skip: Optional[int] = None,
    limit: Optional[int] = None,
    include_archived: bool = False,
) -> Dict[str, Any]:
    start_dt = _parse_usage_datetime(start_date)
    end_dt = _parse_usage_datetime(end_date, is_end=True)

    where_clauses, params = _build_session_usage_filters(
        keyword=keyword,
        student_id=student_id,
        student_name=student_name,
        class_name=class_name,
        grade=grade,
        agent_name=agent_name,
        start_dt=start_dt,
        end_dt=end_dt,
        include_archived=include_archived,
    )

    effective_limit = limit or page_size
    effective_skip = skip if skip is not None else max(page - 1, 0) * effective_limit
    params["limit"] = effective_limit
    params["offset"] = effective_skip
    where_sql = " AND ".join(where_clauses)

    total_sql = text(
        f"""
        SELECT COUNT(*)
        FROM znt_conversation_sessions s
        LEFT JOIN sys_users u ON s.user_id = u.id
        LEFT JOIN znt_agents a ON s.agent_id = a.id
        WHERE {where_sql}
        """
    )
    total = int((await db.execute(total_sql, params)).scalar() or 0)

    list_sql = text(
        f"""
        SELECT
            s.id,
            s.session_id,
            s.user_id,
            CASE
                WHEN u.id IS NULL OR u.is_deleted = TRUE THEN COALESCE(s.user_name, u.full_name, '已删除用户')
                ELSE COALESCE(u.full_name, s.user_name)
            END AS display_user_name,
            s.agent_id,
            CASE
                WHEN a.id IS NULL OR a.is_deleted = TRUE THEN COALESCE(s.agent_name, a.name, '已删除智能体')
                ELSE COALESCE(a.name, s.agent_name)
            END AS display_agent_name,
            COALESCE(s.first_question, s.last_question, '') AS question,
            s.last_question,
            s.last_answer AS answer,
            s.turns,
            s.status,
            s.model_name,
            s.response_time_ms,
            s.last_message_at AS used_at,
            s.created_at,
            u.student_id,
            u.full_name,
            u.study_year,
            u.class_name,
            u.is_active AS user_is_active,
            a.agent_type,
            a.model_name AS agent_model_name,
            a.is_active AS agent_is_active
        FROM znt_conversation_sessions s
        LEFT JOIN sys_users u ON s.user_id = u.id
        LEFT JOIN znt_agents a ON s.agent_id = a.id
        WHERE {where_sql}
        ORDER BY s.last_message_at DESC, s.id DESC
        LIMIT :limit
        OFFSET :offset
        """
    )
    rows = (await db.execute(list_sql, params)).mappings().all()
    items = [_build_usage_response_from_session(dict(r)) for r in rows]
    total_pages = (total + effective_limit - 1) // effective_limit if effective_limit else 1

    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": effective_limit,
        "total_pages": total_pages,
    }


async def get_agent_usage_statistics(
    db: AsyncSession,
    *,
    keyword: Optional[str] = None,
    student_id: Optional[str] = None,
    student_name: Optional[str] = None,
    class_name: Optional[str] = None,
    grade: Optional[str] = None,
    agent_name: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    include_archived: bool = False,
) -> Dict[str, int]:
    start_dt = _parse_usage_datetime(start_date)
    end_dt = _parse_usage_datetime(end_date, is_end=True)

    shanghai_today = datetime.now(SHANGHAI_TZ).date()
    today_start = datetime(
        shanghai_today.year, shanghai_today.month, shanghai_today.day, tzinfo=SHANGHAI_TZ
    ).astimezone(timezone.utc)
    week_start = today_start - timedelta(days=7)
    month_start = today_start - timedelta(days=30)

    where_clauses, params = _build_session_usage_filters(
        keyword=keyword,
        student_id=student_id,
        student_name=student_name,
        class_name=class_name,
        grade=grade,
        agent_name=agent_name,
        start_dt=start_dt,
        end_dt=end_dt,
        include_archived=include_archived,
    )
    where_sql = " AND ".join(where_clauses)
    params.update(
        {
            "today_start": today_start,
            "week_start": week_start,
            "month_start": month_start,
        }
    )

    stats_sql = text(
        f"""
        SELECT
            COUNT(*) AS total_usage,
            COUNT(DISTINCT CASE WHEN s.user_id IS NOT NULL THEN s.user_id END) AS active_students,
            COUNT(DISTINCT CASE WHEN s.agent_id IS NOT NULL THEN s.agent_id END) AS active_agents,
            CAST(COALESCE(AVG(s.response_time_ms), 0) AS INTEGER) AS avg_response_time,
            COALESCE(SUM(CASE WHEN s.last_message_at >= :today_start THEN 1 ELSE 0 END), 0) AS today_usage,
            COALESCE(SUM(CASE WHEN s.last_message_at >= :week_start THEN 1 ELSE 0 END), 0) AS week_usage,
            COALESCE(SUM(CASE WHEN s.last_message_at >= :month_start THEN 1 ELSE 0 END), 0) AS month_usage
        FROM znt_conversation_sessions s
        LEFT JOIN sys_users u ON s.user_id = u.id
        LEFT JOIN znt_agents a ON s.agent_id = a.id
        WHERE {where_sql}
        """
    )

    row = (await db.execute(stats_sql, params)).mappings().first()
    result = dict(row) if row else {}

    return {
        "total_usage": int(result.get("total_usage", 0)),
        "active_students": int(result.get("active_students", 0)),
        "active_agents": int(result.get("active_agents", 0)),
        "avg_response_time": int(result.get("avg_response_time", 0)),
        "today_usage": int(result.get("today_usage", 0)),
        "week_usage": int(result.get("week_usage", 0)),
        "month_usage": int(result.get("month_usage", 0)),
    }
