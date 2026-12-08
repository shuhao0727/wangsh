"""Typst 讲义列表、多字段检索与同步路径映射查询辅助模块。"""

from typing import List, Optional

from sqlalchemy import Integer, cast, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import defer

from app.models.informatics.github_sync_source import InformaticsGithubSyncSource
from app.models.informatics.typst_note import TypstNote


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _title_natural_order():
    """按标题中的数字前缀自然排序，如 1.1, 1.2, ..., 1.10, 2.1"""
    major = cast(func.coalesce(func.nullif(func.substring(TypstNote.title, r"^(\d+)"), ""), "999999"), Integer)
    minor = cast(func.coalesce(func.nullif(func.substring(TypstNote.title, r"^\d+\.(\d+)"), ""), "0"), Integer)
    return [major, minor, TypstNote.title]


def _build_notes_query(
    *,
    published_only: bool,
    skip: int,
    limit: int,
    search: Optional[str],
    category: Optional[str],
):
    stmt = select(TypstNote).options(defer(TypstNote.compiled_pdf)).where(TypstNote.is_deleted.is_(False))
    if published_only:
        stmt = stmt.where(TypstNote.published.is_(True))
    if category and category.strip():
        cat = category.strip()
        escaped_cat = _escape_like(cat)
        stmt = stmt.where(
            or_(TypstNote.category_path == cat, TypstNote.category_path.like(f"{escaped_cat}/%", escape="\\"))
        )
    if search and search.strip():
        like = f"%{_escape_like(search.strip())}%"
        stmt = stmt.where(
            or_(
                TypstNote.title.ilike(like, escape="\\"),
                TypstNote.category_path.ilike(like, escape="\\"),
                TypstNote.summary.ilike(like, escape="\\"),
                TypstNote.content_typst.ilike(like, escape="\\"),
            )
        )
    return stmt.order_by(*_title_natural_order()).offset(skip).limit(limit)


async def list_notes(
    db: AsyncSession,
    skip: int = 0,
    limit: int = 50,
    search: Optional[str] = None,
    category: Optional[str] = None,
) -> List[TypstNote]:
    stmt = _build_notes_query(
        published_only=False, skip=skip, limit=limit, search=search, category=category,
    )
    res = await db.execute(stmt)
    return list(res.scalars().all())


async def list_published_notes(
    db: AsyncSession,
    skip: int = 0,
    limit: int = 50,
    search: Optional[str] = None,
    category: Optional[str] = None,
) -> List[TypstNote]:
    stmt = _build_notes_query(
        published_only=True, skip=skip, limit=limit, search=search, category=category,
    )
    res = await db.execute(stmt)
    return list(res.scalars().all())


async def get_active_source_path_map(db: AsyncSession, note_ids: List[int]) -> dict[int, str]:
    if not note_ids:
        return {}
    src_res = await db.execute(
        select(InformaticsGithubSyncSource.note_id, InformaticsGithubSyncSource.source_path).where(
            InformaticsGithubSyncSource.note_id.in_(note_ids),
            InformaticsGithubSyncSource.is_active.is_(True),
        )
    )
    source_path_map: dict[int, str] = {}
    for row in src_res.all():
        nid = int(row[0])
        if nid not in source_path_map:
            source_path_map[nid] = str(row[1] or "")
    return source_path_map
