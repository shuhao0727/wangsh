import asyncio
import os
import shutil
import subprocess
import tempfile
import time
from datetime import datetime
from typing import List, Optional, Tuple
from pathlib import Path

from sqlalchemy import delete, select, update, func, cast, Integer
from sqlalchemy.ext.asyncio import AsyncSession

from loguru import logger
from app.core.config import settings
from app.utils.cache import cache
from app.utils.typst_pdf_storage import abs_pdf_path, pdf_rel_path, write_pdf_bytes
from app.utils.typst_asset_validation import normalize_asset_path
from app.models.informatics.github_sync_source import InformaticsGithubSyncSource
from app.models.informatics.typst_note import TypstNote
from app.models.informatics.typst_asset import TypstAsset
from app.services.informatics.typst_note_state import (
    apply_note_updates as _apply_note_updates,
    canonical_compile_assets,
    clear_compile_cache_metadata as _clear_compile_cache_metadata,
    compile_input_hash as _compile_input_hash,
    compile_inputs_changed as _compile_inputs_changed,
    sha256_bytes_hex as _sha256_bytes_hex,
)
from app.services.informatics.typst_project_files import (
    write_project_files as _write_project_files,
)
from app.services.informatics.typst_styles import read_resource_style
from app.models.informatics.typst_style import TypstStyle

_compile_locks: dict[int, asyncio.Lock] = {}
_compile_semaphore = asyncio.Semaphore(max(1, int(getattr(settings, "TYPST_COMPILE_MAX_CONCURRENCY", 2))))
# 单次 typst 编译超时秒数：防止恶意/超大 .typ 文件无限阻塞编译并发槽（仅 2 并发）
TYPST_COMPILE_TIMEOUT_SECONDS = max(1, int(getattr(settings, "TYPST_COMPILE_TIMEOUT_SECONDS", 120)))


class TypstNoteDeletedError(RuntimeError):
    pass


async def _load_note_compile_inputs(
    db: AsyncSession,
    note: TypstNote,
    *,
    files_override: Optional[dict] = None,
    entry_path_override: Optional[str] = None,
    assets_override: Optional[list] = None,
) -> tuple[List[TypstAsset], dict, str, str, str]:
    if assets_override is not None:
        assets: List[TypstAsset] = list(assets_override)
    elif note.id:
        assets = list((await db.execute(select(TypstAsset).where(TypstAsset.note_id == note.id))).scalars().all())
    else:
        assets = []
    if files_override is not None:
        files = dict(files_override)
    else:
        files = dict(note.files) if isinstance(note.files, dict) else {"main.typ": note.content_typst or ""}
    entry_path = entry_path_override if entry_path_override is not None else (note.entry_path or "main.typ")
    style_key = note.style_key or "my_style"
    style_text = ""
    has_project_style = bool(str(files.get("style/my_style.typ") or "").strip())
    if not has_project_style:
        res = await db.execute(select(TypstStyle).where(TypstStyle.key == style_key))
        style = res.scalar_one_or_none()
        style_text = (style.content if style else "") or ""
        if not style_text.strip():
            # 防御性兜底：style_key 来自 DB，历史数据可能含非法字符，回退为空样式文本
            try:
                style_text = read_resource_style(key=style_key)
            except ValueError:
                style_text = ""

    return canonical_compile_assets(assets), files, entry_path, style_key, style_text


async def compute_note_compile_hash(db: AsyncSession, note: TypstNote) -> str:
    assets, files, entry_path, style_key, style_text = await _load_note_compile_inputs(db, note)
    return _compile_input_hash(
        assets=assets, files=files, entry_path=entry_path, style_key=style_key, style_text=style_text,
    )


async def _lock_note_for_compile(db: AsyncSession, note: TypstNote) -> TypstNote:
    result = await db.execute(
        select(TypstNote).where(TypstNote.id == note.id, TypstNote.is_deleted.is_(False)).with_for_update()
    )
    locked_note = result.scalar_one_or_none()
    if locked_note is None:
        raise TypstNoteDeletedError("笔记已删除，取消编译")
    return locked_note


def _title_natural_order():
    """按标题中的数字前缀自然排序，如 1.1, 1.2, ..., 1.10, 2.1"""
    major = cast(func.coalesce(func.nullif(func.substring(TypstNote.title, r'^(\d+)'), ''), '999999'), Integer)
    minor = cast(func.coalesce(func.nullif(func.substring(TypstNote.title, r'^\d+\.(\d+)'), ''), '0'), Integer)
    return [major, minor, TypstNote.title]


async def list_notes(
    db: AsyncSession,
    skip: int = 0,
    limit: int = 50,
    search: Optional[str] = None,
) -> List[TypstNote]:
    stmt = select(TypstNote).where(TypstNote.is_deleted.is_(False))
    if search:
        like = f"%{search.strip()}%"
        stmt = stmt.where(TypstNote.title.ilike(like))
    stmt = stmt.order_by(*_title_natural_order()).offset(skip).limit(limit)
    res = await db.execute(stmt)
    return list(res.scalars().all())


async def list_published_notes(
    db: AsyncSession,
    skip: int = 0,
    limit: int = 50,
    search: Optional[str] = None,
) -> List[TypstNote]:
    stmt = select(TypstNote).where(
        TypstNote.is_deleted.is_(False),
        TypstNote.published.is_(True),
    )
    if search:
        like = f"%{search.strip()}%"
        stmt = stmt.where(TypstNote.title.ilike(like))
    stmt = stmt.order_by(*_title_natural_order()).offset(skip).limit(limit)
    res = await db.execute(stmt)
    return list(res.scalars().all())


async def get_note(db: AsyncSession, note_id: int) -> Optional[TypstNote]:
    stmt = select(TypstNote).where(TypstNote.id == note_id, TypstNote.is_deleted.is_(False))
    res = await db.execute(stmt)
    return res.scalar_one_or_none()


async def create_note(db: AsyncSession, title: str, content_typst: str, created_by_id: Optional[int]) -> TypstNote:
    files = {"main.typ": content_typst or ""} if content_typst is not None else {"main.typ": ""}
    note = TypstNote(
        title=title,
        category_path="",
        content_typst=content_typst,
        entry_path="main.typ",
        files=files,
        toc=[],
        created_by_id=created_by_id,
    )
    db.add(note)
    await db.commit()
    await db.refresh(note)
    return note


async def _deactivate_sync_source(db: AsyncSession, note_id: Optional[int]) -> None:
    """Stop GitHub sync from overwriting or recreating a note modified or deleted in admin."""
    execute = getattr(db, "execute", None)
    if not note_id or execute is None:
        return
    await execute(
        update(InformaticsGithubSyncSource)
        .where(InformaticsGithubSyncSource.note_id == int(note_id))
        .values(is_active=False)
    )


def _synced_metadata_changed(
    note: TypstNote, title: Optional[str], summary: Optional[str], category_path: Optional[str], toc: Optional[list],
) -> bool:
    checks = ((title, note.title), (summary, note.summary or ""), (category_path, note.category_path or ""), (toc, note.toc))
    return any(val is not None and val != cur for val, cur in checks)


async def update_note(
    db: AsyncSession, note: TypstNote, title: Optional[str] = None, summary: Optional[str] = None,
    category_path: Optional[str] = None, published: Optional[bool] = None, style_key: Optional[str] = None,
    entry_path: Optional[str] = None, files: Optional[dict] = None, toc: Optional[list] = None,
    content_typst: Optional[str] = None, *, from_sync: bool = False,
) -> TypstNote:
    compile_inputs_changed = _compile_inputs_changed(
        note, style_key=style_key, entry_path=entry_path, files=files, content_typst=content_typst,
    )
    synced_metadata_changed = _synced_metadata_changed(note, title, summary, category_path, toc)
    _apply_note_updates(
        note, title=title, summary=summary, category_path=category_path, published=published,
        style_key=style_key, entry_path=entry_path, files=files, toc=toc, content_typst=content_typst,
    )
    if compile_inputs_changed:
        _clear_compile_cache_metadata(note)
    if not from_sync and (compile_inputs_changed or synced_metadata_changed):
        await _deactivate_sync_source(db, getattr(note, "id", None))

    await db.commit()
    await db.refresh(note)
    return note


async def invalidate_note_pdf_cache(db: AsyncSession, note: TypstNote, *, remove_file: bool = True) -> None:
    """Clear compiled PDF metadata so the next compile cannot reuse stale output."""
    old_rel = getattr(note, "compiled_pdf_path", None)
    if remove_file and old_rel:
        try:
            old_abs = abs_pdf_path(settings.TYPST_PDF_STORAGE_DIR, old_rel)
            if os.path.exists(old_abs):
                await asyncio.to_thread(os.remove, old_abs)
        except Exception:
            pass

    note.compiled_hash = None
    note.compiled_pdf_path = None
    note.compiled_pdf_size = None
    note.compiled_pdf = None
    note.compiled_at = None
    await db.commit()
    await db.refresh(note)


async def delete_note(db: AsyncSession, note: TypstNote) -> None:
    refresh = getattr(db, "refresh", None)
    if refresh is not None:
        await refresh(note)
    old_rel = getattr(note, "compiled_pdf_path", None)
    if note.id:
        await db.execute(delete(TypstAsset).where(TypstAsset.note_id == note.id))
        await _deactivate_sync_source(db, note.id)
    note.is_deleted = True
    _clear_compile_cache_metadata(note)
    try:
        await db.commit()
    except Exception:
        await db.rollback()
        raise

    if old_rel:
        try:
            old_abs = abs_pdf_path(settings.TYPST_PDF_STORAGE_DIR, old_rel)
            if os.path.exists(old_abs):
                await asyncio.to_thread(os.remove, old_abs)
        except Exception as exc:
            logger.warning(
                "typst.delete orphan_pdf_cleanup_failed note_id={} path={} err={}",
                note.id,
                old_rel,
                str(exc),
            )


def _compile_typst_project_to_pdf_bytes(entry_path: str, files: dict, assets: List[TypstAsset], style_text: str) -> bytes:
    if not shutil.which("typst"):
        raise RuntimeError("服务器未安装 typst 编译器")

    with tempfile.TemporaryDirectory() as tmpdir:
        ep = _write_project_files(tmpdir=tmpdir, entry_path=entry_path, files=files, assets=assets, style_text=style_text)
        input_path = os.path.join(tmpdir, ep)
        if not os.path.exists(input_path):
            raise RuntimeError(f"入口文件不存在: {ep}")
        output_path = os.path.join(tmpdir, "main.pdf")

        cmd = ["typst", "compile", input_path, output_path, "--root", tmpdir]
        # 加 timeout 防止恶意/超大 typst 文件无限阻塞；超时抛 RuntimeError 由调用方转 HTTP 504
        try:
            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=TYPST_COMPILE_TIMEOUT_SECONDS,
            )
        except subprocess.TimeoutExpired:
            raise RuntimeError(f"Typst 编译超时（{TYPST_COMPILE_TIMEOUT_SECONDS}s）")
        if proc.returncode != 0:
            msg = (proc.stderr or proc.stdout or "").strip()
            raise RuntimeError(msg or "typst 编译失败")
        with open(output_path, "rb") as f:
            return f.read()


async def _safe_increment_metric(key: str) -> None:
    try:
        await cache.increment(key)
    except Exception:
        pass


async def _record_compile_samples(dur_ms: int, cache_hit: bool, waited_ms: Optional[int] = None) -> None:
    await _safe_increment_metric("typst:compile:hit" if cache_hit else "typst:compile:miss")
    try:
        limit = max(0, int(settings.TYPST_METRICS_SAMPLE_SIZE) - 1)
        client = await cache.get_client()
        await client.lpush("typst:compile:dur_ms", dur_ms)
        await client.ltrim("typst:compile:dur_ms", 0, limit)
        if waited_ms is not None:
            await client.lpush("typst:compile:waited_ms", waited_ms)
            await client.ltrim("typst:compile:waited_ms", 0, limit)
        await client.lpush("typst:compile:cache_hit", 1 if cache_hit else 0)
        await client.ltrim("typst:compile:cache_hit", 0, limit)
    except Exception:
        pass


async def _try_load_cached_pdf(db: AsyncSession, note: TypstNote, h: str, started: float) -> Optional[bytes]:
    if note.compiled_pdf_path:
        try:
            p = abs_pdf_path(settings.TYPST_PDF_STORAGE_DIR, note.compiled_pdf_path)
            if os.path.exists(p):
                pdf_bytes = await asyncio.to_thread(lambda: Path(p).read_bytes())
                dur_ms = int((time.perf_counter() - started) * 1000)
                logger.info("typst.compile ok cache_hit=true note_id={} dur_ms={} pdf_bytes={}", note.id, dur_ms, len(pdf_bytes))
                await _record_compile_samples(dur_ms, cache_hit=True)
                return pdf_bytes
        except Exception:
            pass
    if note.compiled_pdf:
        try:
            pdf_bytes = bytes(note.compiled_pdf)
            if not note.compiled_pdf_path:
                rel = pdf_rel_path(note.id or 0, h)
                await asyncio.to_thread(write_pdf_bytes, settings.TYPST_PDF_STORAGE_DIR, rel, pdf_bytes)
                note.compiled_pdf_path = rel
                note.compiled_pdf_size = len(pdf_bytes)
                if not settings.TYPST_STORE_PDF_IN_DB:
                    note.compiled_pdf = None
                await db.commit()
                await db.refresh(note)
            dur_ms = int((time.perf_counter() - started) * 1000)
            logger.info("typst.compile ok cache_hit=true note_id={} dur_ms={} pdf_bytes={}", note.id, dur_ms, len(pdf_bytes))
            await _record_compile_samples(dur_ms, cache_hit=True)
            return pdf_bytes
        except Exception:
            pass
    return None


async def _run_compiler_locked(
    note_id: Optional[int], entry_path: str, files: dict, assets: list, style_text: str, started: float
) -> Tuple[bytes, int]:
    sem_wait_started = time.perf_counter()
    async with _compile_semaphore:
        waited_ms = int((time.perf_counter() - sem_wait_started) * 1000)
        try:
            pdf_bytes = await asyncio.to_thread(_compile_typst_project_to_pdf_bytes, entry_path, files, assets, style_text)
        except Exception as e:
            dur_ms = int((time.perf_counter() - started) * 1000)
            logger.warning("typst.compile fail note_id={} dur_ms={} waited_ms={} err={}", note_id, dur_ms, waited_ms, str(e))
            await _safe_increment_metric("typst:compile:fail")
            raise
    return pdf_bytes or b"", waited_ms


async def _remove_old_pdf_file(old_rel: Optional[str], new_rel: str) -> None:
    if not old_rel or old_rel == new_rel:
        return
    try:
        old_abs = abs_pdf_path(settings.TYPST_PDF_STORAGE_DIR, old_rel)
        if os.path.exists(old_abs):
            os.remove(old_abs)
    except Exception:
        pass


async def persist_compiled_pdf_for_note(
    db: AsyncSession, note: TypstNote, *, compiled_hash: str, pdf_bytes: bytes
) -> Optional[str]:
    """Write new PDF file and update compiled metadata on note, returning previous relative PDF path."""
    rel = pdf_rel_path(note.id or 0, compiled_hash)
    old_rel = note.compiled_pdf_path
    await asyncio.to_thread(write_pdf_bytes, settings.TYPST_PDF_STORAGE_DIR, rel, pdf_bytes)
    note.compiled_hash = compiled_hash
    note.compiled_pdf_path = rel
    note.compiled_pdf_size = len(pdf_bytes)
    note.compiled_pdf = pdf_bytes if settings.TYPST_STORE_PDF_IN_DB else None
    note.compiled_at = datetime.now()
    return old_rel if old_rel != rel else None


async def compile_candidate_pdf(
    db: AsyncSession, note: TypstNote, *, files: dict, entry_path: str, assets: Optional[list] = None,
) -> Tuple[bytes, str]:
    """Pre-compile candidate files/assets in memory without altering published note or existing PDF."""
    target_assets, target_files, target_entry, style_key, style_text = await _load_note_compile_inputs(
        db, note, files_override=files, entry_path_override=entry_path, assets_override=assets
    )
    h = _compile_input_hash(
        assets=target_assets, files=target_files, entry_path=target_entry, style_key=style_key, style_text=style_text
    )
    pdf_bytes, _ = await _run_compiler_locked(
        note.id, target_entry, target_files, target_assets, style_text, time.perf_counter()
    )
    return pdf_bytes, h


async def compile_note_pdf(db: AsyncSession, note: TypstNote, *, force: bool = False) -> Tuple[bytes, str]:
    """force skips the cache hit (compiler or fonts changed); the old PDF stays until the new one is written."""
    note = await _lock_note_for_compile(db, note)
    lock = _compile_locks.setdefault(note.id or 0, asyncio.Lock())
    started = time.perf_counter()
    await _safe_increment_metric("typst:compile:total")
    async with lock:
        assets, files, entry_path, style_key, style_text = await _load_note_compile_inputs(db, note)
        h = _compile_input_hash(
            assets=assets, files=files, entry_path=entry_path, style_key=style_key, style_text=style_text
        )
        if note.compiled_hash == h and not force:
            cached_pdf = await _try_load_cached_pdf(db, note, h, started)
            if cached_pdf is not None:
                return cached_pdf, h
        await _safe_increment_metric("typst:compile:miss")
        pdf_bytes, waited_ms = await _run_compiler_locked(note.id, entry_path, files, assets, style_text, started)
        old_rel = await persist_compiled_pdf_for_note(db, note, compiled_hash=h, pdf_bytes=pdf_bytes)
        await db.commit()
        await db.refresh(note)
        await _remove_old_pdf_file(old_rel, note.compiled_pdf_path or "")
        dur_ms = int((time.perf_counter() - started) * 1000)
        logger.info("typst.compile ok cache_hit=false note_id={} dur_ms={} waited_ms={} pdf_bytes={}", note.id, dur_ms, waited_ms, len(pdf_bytes))
        await _record_compile_samples(dur_ms, cache_hit=False, waited_ms=waited_ms)
        return pdf_bytes, h


async def get_cached_note_pdf(db: AsyncSession, note: TypstNote) -> Optional[bytes]:
    """仅读取已编译的 PDF 缓存（磁盘文件 > 数据库二进制），不触发任何编译。

    供公开/匿名端点使用：避免无认证用户访问未缓存笔记引发服务器编译（DoS 风险）。
    返回 None 表示当前无可用缓存，调用方应返回 404。
    """
    try:
        current_hash = await compute_note_compile_hash(db, note)
    except Exception:
        logger.warning(
            "typst.cache validation_failed note_id={}",
            getattr(note, "id", None),
        )
        return None
    if not note.compiled_hash or note.compiled_hash != current_hash:
        return None

    # 1) 优先读取磁盘缓存文件
    if note.compiled_pdf_path:
        try:
            p = abs_pdf_path(settings.TYPST_PDF_STORAGE_DIR, note.compiled_pdf_path)
            if os.path.exists(p):
                return await asyncio.to_thread(lambda: Path(p).read_bytes())
        except Exception:
            pass

    # 2) 回退读取数据库中的二进制 PDF（注意：公开端点不回写文件缓存，避免副作用）
    if note.compiled_pdf:
        try:
            return bytes(note.compiled_pdf)
        except Exception:
            pass

    return None


async def list_assets(db: AsyncSession, note_id: int) -> List[TypstAsset]:
    res = await db.execute(select(TypstAsset).where(TypstAsset.note_id == note_id).order_by(TypstAsset.created_at.desc()))
    return list(res.scalars().all())


async def upsert_asset(
    db: AsyncSession, note_id: int, path: str, mime: str, content: bytes,
    uploaded_by_id: int | None = None, *, from_sync: bool = False,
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
    if not from_sync:
        await _deactivate_sync_source(db, note_id)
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
        return existing
    asset = TypstAsset(
        note_id=note_id, path=safe_path, mime=mime, content=content,
        sha256=sha256, size_bytes=size_bytes, uploaded_by_id=uploaded_by_id,
    )
    db.add(asset)
    await db.commit()
    await db.refresh(asset)
    return asset


async def delete_asset(db: AsyncSession, note_id: int, asset_id: int, *, from_sync: bool = False) -> None:
    res = await db.execute(select(TypstAsset).where(TypstAsset.id == asset_id, TypstAsset.note_id == note_id))
    asset = res.scalar_one_or_none()
    if not asset:
        return
    if not from_sync:
        await _deactivate_sync_source(db, note_id)
    await db.delete(asset)
    await db.commit()


async def get_asset(db: AsyncSession, note_id: int, asset_id: int) -> Optional[TypstAsset]:
    res = await db.execute(select(TypstAsset).where(TypstAsset.id == asset_id, TypstAsset.note_id == note_id))
    return res.scalar_one_or_none()
