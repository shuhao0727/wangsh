"""Local upkeep for Typst notes: rebuild stale PDFs and reclaim what nothing references."""

import asyncio
import hashlib
import os
import shutil
import subprocess
from datetime import datetime, timedelta, timezone
from typing import Collection, List, Tuple

from loguru import logger
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.informatics.github_sync_run import InformaticsGithubSyncRun
from app.models.informatics.github_sync_source import InformaticsGithubSyncSource
from app.models.informatics.typst_note import TypstNote
from app.services.informatics.typst_notes import compile_note_pdf, compute_note_compile_hash
from app.services.informatics.typst_pdf_cleanup import cleanup_unreferenced_pdfs
from app.utils.cache import cache
from app.utils.typst_pdf_storage import abs_pdf_path

SOFT_DELETE_RETENTION = timedelta(days=3)
# A compile writes the PDF before committing its path; younger files may be in flight.
ORPHAN_PDF_MIN_AGE_SECONDS = 600
SYNC_RUNS_KEPT = 100
COMPILE_ENV_KEY = "inf:typst:compile-env"


def _compile_env_fingerprint() -> str:
    """Typst version plus installed fonts; empty where no compiler is installed."""
    if not shutil.which("typst"):
        return ""
    parts: List[str] = []
    for args in (["typst", "--version"], ["typst", "fonts"]):
        proc = subprocess.run(args, capture_output=True, text=True, timeout=30)
        if proc.returncode != 0:
            return ""
        parts.append(proc.stdout)
    return hashlib.sha256("\n".join(parts).encode("utf-8")).hexdigest()


async def _compile_env_changed() -> Tuple[bool, str]:
    fingerprint = await asyncio.to_thread(_compile_env_fingerprint)
    if not fingerprint:
        return False, ""
    try:
        client = await cache.get_client()
        previous = await client.get(COMPILE_ENV_KEY)
    except Exception as e:
        # Without the previous value a forced rebuild would repeat every run.
        logger.warning("typst.maintenance env_lookup_failed err={}", e)
        return False, ""
    if isinstance(previous, bytes):
        previous = previous.decode("utf-8", "ignore")
    return previous != fingerprint, fingerprint


def _pdf_available(note: TypstNote) -> bool:
    if note.compiled_pdf:
        return True
    if not note.compiled_pdf_path:
        return False
    try:
        return os.path.exists(abs_pdf_path(settings.TYPST_PDF_STORAGE_DIR, note.compiled_pdf_path))
    except ValueError:
        return False


async def recompile_stale_notes(
    db: AsyncSession, *, force: bool, skip_note_ids: Collection[int] = ()
) -> Tuple[List[int], List[dict]]:
    """Public readers only get a cached PDF, so every published note needs a current one."""
    skip = {int(x) for x in skip_note_ids}
    note_ids = (
        await db.execute(
            select(TypstNote.id)
            .where(TypstNote.published.is_(True), TypstNote.is_deleted.is_(False))
            .order_by(TypstNote.id)
        )
    ).scalars().all()
    compiled: List[int] = []
    failed: List[dict] = []
    for note_id in note_ids:
        if int(note_id) in skip:
            continue
        note = (
            await db.execute(
                select(TypstNote)
                .where(TypstNote.id == note_id)
                .execution_options(populate_existing=True)
            )
        ).scalar_one_or_none()
        if note is None or note.is_deleted:
            continue
        try:
            stale = (
                force
                or not _pdf_available(note)
                or note.compiled_hash != await compute_note_compile_hash(db, note)
            )
            if not stale:
                continue
            await compile_note_pdf(db=db, note=note, force=force)
            compiled.append(int(note_id))
        except Exception as e:
            # compile_note_pdf holds a row lock until the transaction ends.
            await db.rollback()
            failed.append({"note_id": int(note_id), "error": str(e)[:500]})
    return compiled, failed


async def purge_expired_soft_deletes(db: AsyncSession) -> int:
    """Hand-written notes deleted in the admin; locally blocked synced notes are kept."""
    blocked = (
        select(InformaticsGithubSyncSource.id)
        .where(InformaticsGithubSyncSource.note_id == TypstNote.id)
        .exists()
    )
    cutoff = datetime.now(timezone.utc) - SOFT_DELETE_RETENTION
    result = await db.execute(
        delete(TypstNote).where(
            TypstNote.is_deleted.is_(True),
            TypstNote.updated_at < cutoff,
            ~blocked,
        )
    )
    await db.commit()
    return int(result.rowcount or 0)


async def trim_sync_runs(db: AsyncSession) -> int:
    newest = (
        select(InformaticsGithubSyncRun.id)
        .order_by(InformaticsGithubSyncRun.id.desc())
        .limit(SYNC_RUNS_KEPT)
    )
    result = await db.execute(
        delete(InformaticsGithubSyncRun).where(InformaticsGithubSyncRun.id.not_in(newest.scalar_subquery()))
    )
    await db.commit()
    return int(result.rowcount or 0)


async def run_typst_maintenance(
    db: AsyncSession, *, force_recompile: bool = False, skip_note_ids: Collection[int] = ()
) -> dict:
    env_changed, fingerprint = await _compile_env_changed()
    compiled, compile_failed = await recompile_stale_notes(
        db, force=force_recompile or env_changed, skip_note_ids=skip_note_ids
    )
    if env_changed and not compile_failed:
        try:
            client = await cache.get_client()
            await client.set(COMPILE_ENV_KEY, fingerprint)
        except Exception as e:
            logger.warning("typst.maintenance env_store_failed err={}", e)

    failures: List[str] = []
    purged = trimmed = 0
    try:
        purged = await purge_expired_soft_deletes(db)
    except Exception as e:
        await db.rollback()
        failures.append(f"软删除回收失败: {e}"[:300])
    try:
        trimmed = await trim_sync_runs(db)
    except Exception as e:
        await db.rollback()
        failures.append(f"同步历史裁剪失败: {e}"[:300])
    pdf = await cleanup_unreferenced_pdfs(
        db, retention_days=0, dry_run=False, min_age_seconds=ORPHAN_PDF_MIN_AGE_SECONDS
    )
    failures.extend(str(x)[:300] for x in pdf.get("errors") or [])

    summary = {
        "env_changed": env_changed,
        "compiled_note_ids": compiled,
        "compile_failed": compile_failed,
        "purged_notes": purged,
        "trimmed_runs": trimmed,
        "removed_pdfs": int(pdf.get("removed") or 0),
        "removed_dirs": int(pdf.get("removed_dirs") or 0),
        "failures": failures[:20],
    }
    logger.info(
        "typst.maintenance env_changed={} compiled={} compile_failed={} purged_notes={} "
        "trimmed_runs={} removed_pdfs={} removed_dirs={} failures={}",
        env_changed,
        len(compiled),
        len(compile_failed),
        purged,
        trimmed,
        summary["removed_pdfs"],
        summary["removed_dirs"],
        len(failures),
    )
    return summary
