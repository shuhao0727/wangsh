"""智能体分析服务 — 热点问题实时分桶查询。"""

from datetime import datetime
from typing import Any, Dict, List

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


async def analyze_hot_questions(
    db: AsyncSession,
    *,
    agent_id: int,
    start_at: datetime,
    end_at: datetime,
    bucket_seconds: int = 60,
    top_n: int = 10,
    include_archived: bool = False,
) -> List[Dict[str, Any]]:
    if bucket_seconds <= 0:
        bucket_seconds = 60
    if top_n <= 0:
        top_n = 10
    if top_n > 50:
        top_n = 50

    archived_filter = "" if include_archived else "AND is_archived = FALSE"
    bucket_sql = text(
        f"""
        WITH q AS (
            SELECT
                user_id,
                content,
                created_at,
                to_timestamp(floor(extract(epoch from created_at) / :bucket_seconds) * :bucket_seconds) AS bucket_start
            FROM v_conversations_with_deleted
            WHERE agent_id = :agent_id
              AND message_type = 'question'
              AND created_at >= :start_at
              AND created_at < :end_at
              {archived_filter}
        ),
        bucket_stats AS (
            SELECT
                bucket_start,
                count(*) AS question_count,
                count(distinct user_id) AS unique_students
            FROM q
            GROUP BY bucket_start
        ),
        question_rank AS (
            SELECT
                bucket_start,
                content AS question,
                count(*) AS cnt,
                row_number() OVER (PARTITION BY bucket_start ORDER BY count(*) DESC, max(created_at) DESC) AS rn
            FROM q
            GROUP BY bucket_start, content
        )
        SELECT
            bs.bucket_start,
            bs.question_count,
            bs.unique_students,
            qr.question,
            qr.cnt,
            qr.rn
        FROM bucket_stats bs
        LEFT JOIN question_rank qr
          ON bs.bucket_start = qr.bucket_start
         AND qr.rn <= :top_n
        ORDER BY bs.bucket_start ASC, qr.rn ASC
        """
    )
    result = await db.execute(
        bucket_sql,
        {
            "agent_id": agent_id,
            "start_at": start_at,
            "end_at": end_at,
            "bucket_seconds": bucket_seconds,
            "top_n": top_n,
        },
    )
    rows = result.mappings().all()

    buckets: Dict[Any, Dict[str, Any]] = {}
    for r in rows:
        bucket_start = r.get("bucket_start")
        if bucket_start not in buckets:
            buckets[bucket_start] = {
                "bucket_start": bucket_start,
                "question_count": int(r.get("question_count") or 0),
                "unique_students": int(r.get("unique_students") or 0),
                "top_questions": [],
            }
        question = r.get("question")
        cnt = r.get("cnt")
        rn = r.get("rn")
        if question and cnt is not None and rn is not None:
            buckets[bucket_start]["top_questions"].append(
                {"question": question, "count": int(cnt)}
            )

    return list(buckets.values())
