import asyncio
import os
from pathlib import Path
from typing import List, Optional

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.informatics.typst_note import TypstNote
from app.models.informatics.typst_style import TypstStyle
from app.utils.typst_pdf_storage import abs_pdf_path


async def _invalidate_notes_for_style(db: AsyncSession, key: str) -> list[str]:
    execute = getattr(db, "execute", None)
    if execute is None:
        return []
    res = await execute(
        select(TypstNote.id, TypstNote.compiled_pdf_path, TypstNote.files).where(
            TypstNote.is_deleted.is_(False),
            TypstNote.style_key == key,
        )
    )
    affected_ids: list[int] = []
    old_rels: list[str] = []
    for note_id, rel, files in res.all():
        # 自带非空 style/my_style.typ 的讲义不依赖公共样式表，无需清空编译缓存
        if isinstance(files, dict) and str(files.get("style/my_style.typ") or "").strip():
            continue
        if note_id is not None:
            affected_ids.append(int(note_id))
        if rel:
            old_rels.append(str(rel))
    if not affected_ids:
        return []
    await execute(
        update(TypstNote)
        .where(TypstNote.id.in_(affected_ids))
        .values(
            compiled_hash=None,
            compiled_pdf_path=None,
            compiled_pdf_size=None,
            compiled_pdf=None,
            compiled_at=None,
        )
    )
    return old_rels


async def _cleanup_pdf_rels(rels: list[str]) -> None:
    for rel in rels:
        try:
            abs_path = abs_pdf_path(settings.TYPST_PDF_STORAGE_DIR, rel)
            if await asyncio.to_thread(os.path.exists, abs_path):
                await asyncio.to_thread(os.remove, abs_path)
        except Exception:
            pass


async def list_styles(db: AsyncSession) -> List[TypstStyle]:
    res = await db.execute(select(TypstStyle).order_by(TypstStyle.sort_order.asc(), TypstStyle.key.asc()))
    return list(res.scalars().all())


async def get_style(db: AsyncSession, key: str) -> Optional[TypstStyle]:
    res = await db.execute(select(TypstStyle).where(TypstStyle.key == key))
    return res.scalar_one_or_none()


async def upsert_style(db: AsyncSession, key: str, title: str, content: str, sort_order: int = 0) -> TypstStyle:
    existing = await get_style(db=db, key=key)
    content_changed = existing is None or existing.content != content
    if existing:
        existing.title = title
        existing.content = content
        existing.sort_order = sort_order
        obj = existing
    else:
        obj = TypstStyle(key=key, title=title, content=content, sort_order=sort_order)
        db.add(obj)
    old_rels = await _invalidate_notes_for_style(db, key) if content_changed else []
    await db.commit()
    await db.refresh(obj)
    if old_rels:
        await _cleanup_pdf_rels(old_rels)
    return obj


async def update_style(db: AsyncSession, key: str, title: str | None = None, content: str | None = None, sort_order: int | None = None) -> TypstStyle:
    obj = await get_style(db=db, key=key)
    if not obj:
        raise ValueError("样式不存在")
    content_changed = content is not None and content != obj.content
    if title is not None:
        obj.title = title
    if content is not None:
        obj.content = content
    if sort_order is not None:
        obj.sort_order = sort_order
    old_rels = await _invalidate_notes_for_style(db, key) if content_changed else []
    await db.commit()
    await db.refresh(obj)
    if old_rels:
        await _cleanup_pdf_rels(old_rels)
    return obj


async def delete_style(db: AsyncSession, key: str) -> None:
    obj = await get_style(db=db, key=key)
    if not obj:
        return
    await db.delete(obj)
    old_rels = await _invalidate_notes_for_style(db, key)
    await db.commit()
    if old_rels:
        await _cleanup_pdf_rels(old_rels)


def read_resource_style(key: str) -> str:
    # 路径穿越防护：只允许安全的样式 key（字母/数字/_-），拒绝任何路径分隔符或 ..
    if not key or "/" in key or "\\" in key or ".." in key:
        raise ValueError("非法的样式 key")
    base = Path(__file__).resolve().parents[2] / "resources" / "typst"
    path = base / f"{key}.typ"
    if not path.exists():
        return ""
    return path.read_text(encoding="utf-8")

