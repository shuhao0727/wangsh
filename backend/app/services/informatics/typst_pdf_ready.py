"""公开 Typst 讲义的轻量 PDF 缓存就绪态校验（避免 N+1 查询与磁盘字节读取）。"""

import asyncio
import os
from types import SimpleNamespace
from typing import Any, Awaitable, Callable, List, Optional

from loguru import logger
from sqlalchemy import inspect as sa_inspect, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import load_only

from app.core.config import settings
from app.models.informatics.typst_asset import TypstAsset
from app.models.informatics.typst_note import TypstNote
from app.models.informatics.typst_style import TypstStyle
from app.services.informatics.typst_note_state import (
    compile_input_hash as _compile_input_hash,
    is_valid_sha256,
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


def _filter_existing_rel_paths(rel_paths: set[str]) -> set[str]:
    existing: set[str] = set()
    for rel in rel_paths:
        try:
            if os.path.exists(abs_pdf_path(settings.TYPST_PDF_STORAGE_DIR, rel)):
                existing.add(rel)
        except Exception:
            continue
    return existing


def _has_inline_compiled_pdf(note: TypstNote) -> bool:
    state = sa_inspect(note, raiseerr=False)
    if state is not None and "compiled_pdf" in state.unloaded:
        return False
    if getattr(note, "compiled_pdf", None):
        try:
            return bool(bytes(note.compiled_pdf))
        except Exception:
            return False
    return False


def has_cached_pdf_storage(note: TypstNote) -> bool:
    rel_path = getattr(note, "compiled_pdf_path", None)
    if rel_path:
        try:
            if os.path.exists(abs_pdf_path(settings.TYPST_PDF_STORAGE_DIR, rel_path)):
                return True
        except Exception:
            pass
    return _has_inline_compiled_pdf(note)


async def async_has_cached_pdf_storage(note: TypstNote) -> bool:
    rel_path = getattr(note, "compiled_pdf_path", None)
    if rel_path:
        existing = await asyncio.to_thread(_filter_existing_rel_paths, {str(rel_path)})
        if str(rel_path) in existing:
            return True
    return _has_inline_compiled_pdf(note)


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
    return note.compiled_hash == current_hash and await async_has_cached_pdf_storage(note)


def _needs_legacy_asset_content(asset: Any) -> bool:
    return (
        not is_valid_sha256(getattr(asset, "sha256", None))
        and "content" not in getattr(asset, "__dict__", {})
        and getattr(asset, "id", None) is not None
    )


def _asset_digest_ref(asset: Any, legacy_content_by_id: dict[int, bytes]) -> Any:
    aid = getattr(asset, "id", None)
    if aid is None or int(aid) not in legacy_content_by_id:
        return asset
    return SimpleNamespace(
        id=aid,
        note_id=getattr(asset, "note_id", None),
        path=asset.path,
        sha256=getattr(asset, "sha256", None),
        content=legacy_content_by_id[int(aid)],
    )


async def _group_assets_with_legacy_fallback(
    db: AsyncSession, candidate_ids: List[int]
) -> dict[int, List[Any]]:
    assets_by_note: dict[int, List[Any]] = {nid: [] for nid in candidate_ids}
    asset_res = await db.execute(
        select(TypstAsset)
        .options(load_only(TypstAsset.id, TypstAsset.note_id, TypstAsset.path, TypstAsset.sha256))
        .where(TypstAsset.note_id.in_(candidate_ids))
    )
    loaded_assets = list(asset_res.scalars().all())
    legacy_ids = [int(a.id) for a in loaded_assets if _needs_legacy_asset_content(a)]
    legacy_content_by_id: dict[int, bytes] = {}
    if legacy_ids:
        legacy_res = await db.execute(select(TypstAsset.id, TypstAsset.content).where(TypstAsset.id.in_(legacy_ids)))
        legacy_content_by_id = {int(aid): bytes(content or b"") for aid, content in legacy_res.all()}

    for asset in loaded_assets:
        target_nid = getattr(asset, "note_id", None)
        resolved_nid = int(target_nid) if target_nid is not None else candidate_ids[0]
        assets_by_note.setdefault(resolved_nid, []).append(_asset_digest_ref(asset, legacy_content_by_id))
    return assets_by_note


async def load_note_asset_digest_refs(db: AsyncSession, note_id: int) -> List[Any]:
    """轻量读取单篇讲义的资产校验摘要，仅在历史数据缺少 sha256 时回退查询二进制内容。"""
    nid = int(note_id)
    grouped = await _group_assets_with_legacy_fallback(db, [nid])
    return grouped.get(nid, [])


async def _batch_load_compile_dependencies(
    db: AsyncSession, candidate_ids: List[int], needed_style_keys: set[str]
) -> tuple[dict[int, List[Any]], dict[str, str]]:
    assets_by_note = await _group_assets_with_legacy_fallback(db, candidate_ids)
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
    assets: List[Any],
    style_texts: dict[str, str],
) -> bool:
    files, entry_path, style_key, has_project_style = descriptor
    style_text = "" if has_project_style else style_texts.get(style_key, "")
    try:
        current_hash = _compile_input_hash(
            assets=assets,
            files=files,
            entry_path=entry_path,
            style_key=style_key,
            style_text=style_text,
        )
        return bool(note.compiled_hash == current_hash)
    except Exception:
        logger.warning("typst.cache batch_validation_failed note_id={}", note.id)
        return False


async def _filter_ready_candidates(notes: List[TypstNote]) -> List[TypstNote]:
    hashed = [
        note
        for note in notes
        if note.id is not None and getattr(note, "compiled_hash", None)
    ]
    rel_paths = {
        str(note.compiled_pdf_path)
        for note in hashed
        if getattr(note, "compiled_pdf_path", None)
    }
    existing_paths = await asyncio.to_thread(_filter_existing_rel_paths, rel_paths) if rel_paths else set()
    return [
        note
        for note in hashed
        if (
            (getattr(note, "compiled_pdf_path", None) and str(note.compiled_pdf_path) in existing_paths)
            or _has_inline_compiled_pdf(note)
        )
    ]


async def get_cached_notes_pdf_ready_map(db: AsyncSession, notes: List[TypstNote]) -> dict[int, bool]:
    """批量计算列表页所有讲义的 pdf_ready，避免 N+1 查询。"""
    ready_map = {int(n.id): False for n in notes if n.id is not None}
    candidates = await _filter_ready_candidates(notes)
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
