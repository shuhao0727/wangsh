import asyncio
import os
import time

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.informatics.typst_note import TypstNote
from app.utils.typst_pdf_storage import abs_pdf_path


def _remove_empty_dirs(root: str, errors: list[str]) -> int:
    removed_dirs = 0
    for dirpath, _dirnames, _filenames in os.walk(root, topdown=False):
        if dirpath == root or os.listdir(dirpath):
            continue
        try:
            os.rmdir(dirpath)
            removed_dirs += 1
        except Exception as e:
            errors.append(f"{dirpath}: {e}")
    return removed_dirs


def _count_missing_referenced(root: str, referenced: set[str]) -> int:
    missing = 0
    for rel in list(referenced)[:2000]:
        try:
            if not os.path.exists(abs_pdf_path(root, rel)):
                missing += 1
        except Exception:
            continue
    return missing


def _is_cleanup_target(fn: str) -> bool:
    # write_pdf_bytes leaves pdf_*.tmp behind only when a worker dies mid-write.
    is_tmp = fn.startswith("pdf_") and fn.endswith(".tmp")
    return fn.lower().endswith(".pdf") or is_tmp


def _scan_and_prune_sync(
    root: str,
    referenced: set[str],
    cutoff: float,
    dry_run: bool,
) -> tuple[int, int, int, int, int, list[str]]:
    if not os.path.exists(root):
        return 0, 0, 0, 0, 0, []

    removed = 0
    kept = 0
    scanned = 0
    errors: list[str] = []

    for dirpath, _, filenames in os.walk(root):
        for fn in filenames:
            if not _is_cleanup_target(fn):
                continue
            scanned += 1
            abs_path = os.path.join(dirpath, fn)
            try:
                rel = os.path.relpath(abs_path, root).replace("\\", "/")
                if rel in referenced or os.stat(abs_path).st_mtime > cutoff:
                    kept += 1
                    continue
                if not dry_run:
                    os.remove(abs_path)
                removed += 1
            except Exception as e:
                errors.append(f"{abs_path}: {e}")

    removed_dirs = 0 if dry_run else _remove_empty_dirs(root, errors)
    missing_referenced = _count_missing_referenced(root, referenced)
    return scanned, kept, removed, removed_dirs, missing_referenced, errors


async def cleanup_unreferenced_pdfs(
    db: AsyncSession,
    retention_days: int,
    dry_run: bool,
    *,
    min_age_seconds: int | None = None,
) -> dict:
    """Remove PDFs no note references. Fresh files are kept: a compile writes the
    file before committing its path, so min_age_seconds must cover that window."""
    root = os.path.abspath(settings.TYPST_PDF_STORAGE_DIR)
    age = min_age_seconds if min_age_seconds is not None else max(0, int(retention_days)) * 86400
    cutoff = time.time() - max(0, int(age))

    res = await db.execute(select(TypstNote.compiled_pdf_path).where(TypstNote.compiled_pdf_path.isnot(None)))
    referenced = {str(x[0]) for x in res.all() if x and x[0]}

    scanned, kept, removed, removed_dirs, missing_referenced, errors = await asyncio.to_thread(
        _scan_and_prune_sync, root, referenced, cutoff, dry_run,
    )
    return {
        "root": root,
        "dry_run": dry_run,
        "retention_days": retention_days,
        "scanned": scanned,
        "kept": kept,
        "removed": removed,
        "removed_dirs": removed_dirs,
        "referenced_count": len(referenced),
        "missing_referenced_sampled": missing_referenced,
        "errors": errors[:50],
    }
