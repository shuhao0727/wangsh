"""Typst 讲义附件 CRUD 与缓存联动失效辅助模块。"""

import asyncio
import os
from typing import List, Optional

from loguru import logger
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.informatics.github_sync_source import InformaticsGithubSyncSource
from app.models.informatics.typst_asset import TypstAsset
from app.models.informatics.typst_note import TypstNote
from app.services.informatics.typst_note_state import sha256_bytes_hex as _sha256_bytes_hex
from app.utils.typst_asset_validation import normalize_asset_path
from app.utils.typst_pdf_storage import abs_pdf_path


async def deactivate_sync_source(db: AsyncSession, note_id: Optional[int]) -> None:
    """Stop GitHub sync from overwriting or recreating a note modified or deleted in admin."""
    execute = getattr(db, "execute", None)
    if not note_id or execute is None:
        return
    await execute(
        update(InformaticsGithubSyncSource)
        .where(InformaticsGithubSyncSource.note_id == int(note_id))
        .values(is_active=False)
    )


async def remove_pdf_file_if_different(old_rel: Optional[str], new_rel: str) -> None:
    if not old_rel or old_rel == new_rel:
        return
    try:
        old_abs = abs_pdf_path(settings.TYPST_PDF_STORAGE_DIR, old_rel)
        if await asyncio.to_thread(os.path.exists, old_abs):
            await asyncio.to_thread(os.remove, old_abs)
    except Exception:
        pass


async def _invalidate_note_compile_cache_by_id(db: AsyncSession, note_id: Optional[int]) -> Optional[str]:
    execute = getattr(db, "execute", None)
    if not note_id or execute is None:
        return None
    old_res = await execute(
        select(TypstNote.compiled_pdf_path).where(
            TypstNote.id == int(note_id),
            TypstNote.is_deleted.is_(False),
        )
    )
    scalar_one = getattr(old_res, "scalar_one_or_none", None)
    old_rel = scalar_one() if scalar_one is not None else None
    await execute(
        update(TypstNote)
        .where(TypstNote.id == int(note_id), TypstNote.is_deleted.is_(False))
        .values(
            compiled_hash=None,
            compiled_pdf_path=None,
            compiled_pdf_size=None,
            compiled_pdf=None,
            compiled_at=None,
        )
    )
    return str(old_rel) if old_rel else None


async def list_assets(db: AsyncSession, note_id: int) -> List[TypstAsset]:
    res = await db.execute(select(TypstAsset).where(TypstAsset.note_id == note_id).order_by(TypstAsset.created_at.desc()))
    return list(res.scalars().all())


async def get_asset(db: AsyncSession, note_id: int, asset_id: int) -> Optional[TypstAsset]:
    res = await db.execute(select(TypstAsset).where(TypstAsset.id == asset_id, TypstAsset.note_id == note_id))
    return res.scalar_one_or_none()


async def upsert_asset(
    db: AsyncSession,
    note_id: int,
    path: str,
    mime: str,
    content: bytes,
    uploaded_by_id: int | None = None,
    *,
    from_sync: bool = False,
) -> TypstAsset:
    safe_path = normalize_asset_path(path)
    sha256 = _sha256_bytes_hex(content or b"")
    size_bytes = int(len(content or b""))
    res = await db.execute(
        select(TypstAsset)
        .where(TypstAsset.note_id == note_id, TypstAsset.path == safe_path)
        .order_by(TypstAsset.id.asc())
    )
    existing_assets = list(res.scalars().all())
    old_pdf_rel: Optional[str] = None
    if not from_sync:
        await deactivate_sync_source(db, note_id)
        old_pdf_rel = await _invalidate_note_compile_cache_by_id(db, note_id)
    if existing_assets:
        existing = existing_assets[0]
        for duplicate in existing_assets[1:]:
            await db.delete(duplicate)
        if len(existing_assets) > 1:
            logger.warning(
                "typst.asset duplicate rows repaired note_id={} path={} kept_id={} removed={}",
                note_id, safe_path, existing.id, len(existing_assets) - 1,
            )
        existing.mime = mime
        existing.content = content
        existing.sha256 = sha256
        existing.size_bytes = size_bytes
        existing.uploaded_by_id = uploaded_by_id
        await db.commit()
        await db.refresh(existing)
        await remove_pdf_file_if_different(old_pdf_rel, "")
        return existing
    asset = TypstAsset(
        note_id=note_id, path=safe_path, mime=mime, content=content,
        sha256=sha256, size_bytes=size_bytes, uploaded_by_id=uploaded_by_id,
    )
    db.add(asset)
    await db.commit()
    await db.refresh(asset)
    await remove_pdf_file_if_different(old_pdf_rel, "")
    return asset


async def delete_asset(db: AsyncSession, note_id: int, asset_id: int, *, from_sync: bool = False) -> None:
    res = await db.execute(select(TypstAsset).where(TypstAsset.id == asset_id, TypstAsset.note_id == note_id))
    asset = res.scalar_one_or_none()
    if not asset:
        return
    old_pdf_rel: Optional[str] = None
    if not from_sync:
        await deactivate_sync_source(db, note_id)
        old_pdf_rel = await _invalidate_note_compile_cache_by_id(db, note_id)
    await db.delete(asset)
    await db.commit()
    await remove_pdf_file_if_different(old_pdf_rel, "")
