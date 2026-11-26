"""公开 Typst 讲义的轻量 PDF 缓存就绪态校验（避免 N+1 查询与磁盘字节读取）。"""

import os
from typing import Awaitable, Callable, List, Optional

from loguru import logger
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.informatics.typst_asset import TypstAsset
from app.models.informatics.typst_note import TypstNote
from app.models.informatics.typst_style import TypstStyle
from app.services.informatics.typst_note_state import (
    canonical_compile_assets,
    compile_input_hash as _compile_input_hash,
)
from app.services.informatics.typst_styles import read_resource_style
from app.utils.typst_pdf_storage import abs_pdf_path


def note_compile_descriptor(note: TypstNote) -> tuple[dict, str, str, bool]:
    files = dict(note.files) if isinstance(note.files, dict) else {"main.typ": note.content_typst or ""}
    entry_path = note.entry_path or "main.typ"
    style_key = note.style_key or "my_style"
    has_project_style = bool(str(files.get("style/my_style.typ") or "").strip())
    return files, entry_path, style_key, has_project_style


def resolve_style_text(style_key: str, db_style_content: Optional[str]) -> str:
    style_text = db_style_content or ""
    if not style_text.strip():
        # 防御性兜底：style_key 来自 DB，历史数据可能含非法字符，回退为空样式文本
        try:
            style_text = read_resource_style(key=style_key)
        except ValueError:
            style_text = ""
    return style_text


def has_cached_pdf_storage(note: TypstNote) -> bool:
    if getattr(note, "compiled_pdf_path", None):
        try:
            if os.path.exists(abs_pdf_path(settings.TYPST_PDF_STORAGE_DIR, note.compiled_pdf_path)):
                return True
        except Exception:
            pass
    if getattr(note, "compiled_pdf", None):
        try:
            return bool(bytes(note.compiled_pdf))
        except Exception:
            pass
    return False


async def check_cached_note_pdf_ready(
    db: AsyncSession,
    note: TypstNote,
    compute_hash: Callable[[AsyncSession, TypstNote], Awaitable[str]],
) -> bool:
    """轻量判断笔记是否存在有效的已编译 PDF 缓存（不读取磁盘 PDF 字节内容）。"""
    if not getattr(note, "compiled_hash", None):
        return False
    try:
        current_hash = await compute_hash(db, note)
    except Exception:
        logger.warning("typst.cache validation_failed note_id={}", getattr(note, "id", None))
        return False
    return note.compiled_hash == current_hash and has_cached_pdf_storage(note)


async def _batch_load_compile_dependencies(
    db: AsyncSession, candidate_ids: List[int], needed_style_keys: set[str]
) -> tuple[dict[int, List[TypstAsset]], dict[str, str]]:
    assets_by_note: dict[int, List[TypstAsset]] = {nid: [] for nid in candidate_ids}
    asset_res = await db.execute(select(TypstAsset).where(TypstAsset.note_id.in_(candidate_ids)))
    for asset in asset_res.scalars().all():
        assets_by_note.setdefault(int(asset.note_id), []).append(asset)

    db_style_contents: dict[str, Optional[str]] = {}
    if needed_style_keys:
        style_res = await db.execute(select(TypstStyle).where(TypstStyle.key.in_(sorted(needed_style_keys))))
        for style in style_res.scalars().all():
            db_style_contents[str(style.key)] = style.content
    style_texts = {key: resolve_style_text(key, db_style_contents.get(key)) for key in needed_style_keys}
    return assets_by_note, style_texts


def _is_note_hash_current(
    note: TypstNote,
    descriptor: tuple[dict, str, str, bool],
    assets: List[TypstAsset],
    style_texts: dict[str, str],
) -> bool:
    files, entry_path, style_key, has_project_style = descriptor
    style_text = "" if has_project_style else style_texts.get(style_key, "")
    try:
        current_hash = _compile_input_hash(
            assets=canonical_compile_assets(assets),
            files=files,
            entry_path=entry_path,
            style_key=style_key,
            style_text=style_text,
        )
        return bool(note.compiled_hash == current_hash)
    except Exception:
        logger.warning("typst.cache batch_validation_failed note_id={}", note.id)
        return False


def _filter_ready_candidates(notes: List[TypstNote]) -> List[TypstNote]:
    return [
        note
        for note in notes
        if note.id is not None and getattr(note, "compiled_hash", None) and has_cached_pdf_storage(note)
    ]


async def get_cached_notes_pdf_ready_map(db: AsyncSession, notes: List[TypstNote]) -> dict[int, bool]:
    """批量计算列表页所有讲义的 pdf_ready，避免 N+1 查询。"""
    ready_map = {int(n.id): False for n in notes if n.id is not None}
    candidates = _filter_ready_candidates(notes)
    if not candidates:
        return ready_map

    descriptors = {int(n.id): note_compile_descriptor(n) for n in candidates}
    needed_style_keys = {d[2] for d in descriptors.values() if not d[3]}
    try:
        assets_by_note, style_texts = await _batch_load_compile_dependencies(
            db, list(descriptors.keys()), needed_style_keys
        )
    except Exception:
        logger.warning("typst.cache batch_dependency_load_failed count={}", len(descriptors))
        return ready_map

    for note in candidates:
        nid = int(note.id)
        ready_map[nid] = _is_note_hash_current(note, descriptors[nid], assets_by_note.get(nid, []), style_texts)
    return ready_map


async def has_cached_note_pdf(db: AsyncSession, note: TypstNote) -> bool:
    """轻量判断单篇笔记是否存在有效的已编译 PDF 缓存（不读取磁盘 PDF 字节内容）。"""
    from app.services.informatics.typst_notes import compute_note_compile_hash

    return await check_cached_note_pdf_ready(db, note, compute_note_compile_hash)
