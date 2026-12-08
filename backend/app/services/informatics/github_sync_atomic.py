"""GitHub 同步原子编译更新、图片预拉取与待删清单门禁辅助模块"""

import asyncio
import hashlib
from datetime import datetime
from types import SimpleNamespace
from typing import Awaitable, Callable, Dict, List, Optional, Tuple

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.informatics.github_sync_source import InformaticsGithubSyncSource
from app.models.informatics.typst_asset import TypstAsset
from app.models.informatics.typst_note import TypstNote
from app.services.informatics.github_sync_manifest import (  # noqa: F401
    ERROR_SUMMARY_MAX_LEN,
    MANIFEST_MARKER,
    TOKEN_MARKER,
    MassDeleteConfirmationRequiredError,
    compute_mass_delete_token,
    end_clean_read_snapshot as _end_clean_read_snapshot,
    enforce_mass_delete_manifest,
    extract_pending_delete_paths,
    extract_pending_delete_token,
    fetch_live_pair_no_lock,
    fetch_live_source_and_note as _fetch_live_source_and_note,
    format_sync_error_summary,
    is_pair_sync_writable as _is_pair_sync_writable,
    note_has_local_only_edits,
    reconcile_verified_deletions,
    relocate_colliding_sources_atomically,
    summarize_manifest_error,
)
from app.services.informatics.typst_note_state import extract_typst_toc
from app.services.informatics.typst_notes import (
    _remove_old_pdf_file,
    compile_candidate_pdf,
    list_assets,
)
from app.utils.typst_asset_validation import normalize_asset_path
from app.utils.typst_pdf_storage import pdf_rel_path, write_pdf_bytes


def _git_blob_sha(content: bytes) -> str:
    return hashlib.sha1(b"blob %d\x00" % len(content) + content).hexdigest()


async def check_dry_run_existing_changed(
    db: AsyncSession,
    *,
    note: TypstNote,
    source: InformaticsGithubSyncSource,
    path: str,
    sha: str,
    title: str,
    category: str,
    style_text: Optional[str],
    style_path: str,
    image_prefix: str,
    tree: Dict[str, str],
    extract_refs: Callable[[str, str], List[str]],
) -> bool:
    files = dict(note.files) if isinstance(note.files, dict) else {"main.typ": note.content_typst or ""}
    entry_path = note.entry_path or "main.typ"
    if (
        source.source_sha != sha
        or files.get(style_path) != style_text
        or source.source_path != path
        or (note.title or "") != title
        or (note.category_path or "") != category
    ):
        return True
    refs = extract_refs(str(files.get(entry_path) or note.content_typst or ""), "main.typ")
    return await has_note_image_changes(
        db, note_id=int(note.id), refs=refs, tree=tree, image_prefix=image_prefix
    )


async def has_note_image_changes(
    db: AsyncSession,
    *,
    note_id: int,
    refs: List[str],
    tree: Dict[str, str],
    image_prefix: str,
) -> bool:
    """只读检测笔记引用图片是否有新增、修改或待删除，不写库不落盘。"""
    current = {a.path: a for a in await list_assets(db=db, note_id=note_id)}
    for ref in refs:
        sha = tree.get(ref)
        if not sha:
            continue
        asset = current.get(ref)
        if asset is None or _git_blob_sha(bytes(asset.content or b"")) != sha:
            return True
    wanted = set(refs)
    return any(p.startswith(image_prefix) and p not in wanted for p in current)


async def prepare_note_image_plan(
    db: AsyncSession,
    *,
    note_id: int,
    refs: List[str],
    tree: Dict[str, str],
    image_prefix: str,
    fetch_blob: Callable[[str], Awaitable[bytes]],
) -> Tuple[bool, List[Tuple[str, bytes]], list, list]:
    """Download only changed images into memory without touching DB assets yet."""
    current = {a.path: a for a in await list_assets(db=db, note_id=note_id)}
    to_upsert: List[Tuple[str, bytes]] = []
    candidate_by_path: Dict[str, object] = dict(current)
    for ref in refs:
        sha = tree.get(ref)
        if not sha:
            continue
        asset = current.get(ref)
        if asset is not None and _git_blob_sha(bytes(asset.content or b"")) == sha:
            continue
        data = await fetch_blob(sha)
        to_upsert.append((ref, data))
        candidate_by_path[ref] = SimpleNamespace(
            path=ref, sha256=hashlib.sha256(data).hexdigest(), content=data
        )
    wanted = set(refs)
    to_delete = [
        asset for p, asset in current.items() if p.startswith(image_prefix) and p not in wanted
    ]
    for asset in to_delete:
        candidate_by_path.pop(asset.path, None)
    changed = bool(to_upsert or to_delete)
    return changed, to_upsert, to_delete, list(candidate_by_path.values())


async def _stage_one_asset_no_commit(
    db: AsyncSession,
    *,
    note_id: int,
    path: str,
    mime: str,
    content: bytes,
    uploaded_by_id: Optional[int],
) -> None:
    safe_path = normalize_asset_path(path)
    sha256 = hashlib.sha256(content or b"").hexdigest()
    size_bytes = int(len(content or b""))
    res = await db.execute(
        select(TypstAsset)
        .where(TypstAsset.note_id == note_id, TypstAsset.path == safe_path)
        .order_by(TypstAsset.id.asc())
    )
    existing_assets = list(res.scalars().all())
    if existing_assets:
        existing = existing_assets[0]
        for dup in existing_assets[1:]:
            await db.delete(dup)
        existing.mime = mime
        existing.content = content
        existing.sha256 = sha256
        existing.size_bytes = size_bytes
        existing.uploaded_by_id = uploaded_by_id
        return
    db.add(
        TypstAsset(
            note_id=note_id,
            path=safe_path,
            mime=mime,
            content=content,
            sha256=sha256,
            size_bytes=size_bytes,
            uploaded_by_id=uploaded_by_id,
        )
    )


async def _stage_note_image_plan_no_commit(
    db: AsyncSession,
    *,
    note_id: int,
    to_upsert: List[Tuple[str, bytes]],
    to_delete: list,
    uploaded_by_id: Optional[int],
    guess_mime: Callable[[str], str],
) -> None:
    for ref, data in to_upsert:
        await _stage_one_asset_no_commit(
            db,
            note_id=note_id,
            path=ref,
            mime=guess_mime(ref),
            content=data,
            uploaded_by_id=uploaded_by_id,
        )
    for asset in to_delete:
        await db.delete(asset)


async def _prepare_existing_note_candidate(
    note: TypstNote,
    source: InformaticsGithubSyncSource,
    *,
    path: str,
    sha: str,
    title: str,
    category: str,
    style_text: Optional[str],
    style_path: str,
    fetch_blob: Callable[[str], Awaitable[bytes]],
    normalize_content: Callable[[str, str], str],
    build_files: Callable[[str, Optional[str]], dict],
    extract_refs: Callable[[str, str], List[str]],
) -> dict:
    files = dict(note.files) if isinstance(note.files, dict) else {"main.typ": note.content_typst or ""}
    entry_path = note.entry_path or "main.typ"
    content_changed = source.source_sha != sha
    style_changed = files.get(style_path) != style_text
    metadata_changed = (
        source.source_path != path or (note.title or "") != title or (note.category_path or "") != category
    )
    if content_changed:
        raw = (await fetch_blob(sha)).decode("utf-8")
        normalized = normalize_content(raw, path)
        cand_files = build_files(normalized, style_text)
        cand_entry = "main.typ"
        refs = extract_refs(raw, path)
    else:
        normalized = None
        cand_files = dict(files)
        if style_text is None:
            cand_files.pop(style_path, None)
        else:
            cand_files[style_path] = style_text
        cand_entry = entry_path
        refs = extract_refs(str(cand_files.get(cand_entry) or note.content_typst or ""), "main.typ")
    return {
        "content_changed": content_changed,
        "style_changed": style_changed,
        "metadata_changed": metadata_changed,
        "normalized": normalized,
        "cand_files": cand_files,
        "cand_entry": cand_entry,
        "refs": refs,
    }


async def _collect_image_sync_changes(
    db: AsyncSession,
    *,
    note_id: int,
    refs: List[str],
    tree: Dict[str, str],
    image_prefix: str,
    fetch_blob: Callable[[str], Awaitable[bytes]],
) -> Tuple[List[Tuple[str, bytes]], set]:
    current = {a.path: a for a in await list_assets(db=db, note_id=note_id)}
    to_upsert: List[Tuple[str, bytes]] = []
    for ref in refs:
        sha = tree.get(ref)
        if not sha:
            continue
        asset = current.get(ref)
        if asset is not None and _git_blob_sha(bytes(asset.content or b"")) == sha:
            continue
        to_upsert.append((ref, await fetch_blob(sha)))
    wanted = set(refs)
    delete_paths = {p for p in current if p.startswith(image_prefix) and p not in wanted}
    return to_upsert, delete_paths


async def _is_note_sync_writable_locked(db: AsyncSession, note_id: int) -> bool:
    fresh_n = (
        await db.execute(
            select(TypstNote)
            .where(TypstNote.id == note_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
    ).scalar_one_or_none()
    live_sources = list(
        (
            await db.execute(
                select(InformaticsGithubSyncSource)
                .where(InformaticsGithubSyncSource.note_id == note_id)
                .with_for_update()
                .execution_options(populate_existing=True)
            )
        ).scalars().all()
    )
    if fresh_n is None or fresh_n.is_deleted or note_has_local_only_edits(fresh_n):
        return False
    return not (live_sources and not any(s.is_active for s in live_sources))


async def sync_note_images_verified(
    db: AsyncSession,
    *,
    note_id: int,
    refs: List[str],
    tree: Dict[str, str],
    image_prefix: str,
    uploaded_by_id: Optional[int],
    fetch_blob: Callable[[str], Awaitable[bytes]],
    guess_mime: Callable[[str], str],
) -> bool:
    """Download changed images first, then re-verify live note/source state before writing DB assets."""
    to_upsert, delete_paths = await _collect_image_sync_changes(
        db, note_id=note_id, refs=refs, tree=tree, image_prefix=image_prefix, fetch_blob=fetch_blob
    )
    if not to_upsert and not delete_paths:
        return False

    await _end_clean_read_snapshot(db)
    if not await _is_note_sync_writable_locked(db, note_id):
        await _end_clean_read_snapshot(db)
        return False

    live_assets = {a.path: a for a in await list_assets(db=db, note_id=note_id)}
    to_delete = [asset for p, asset in live_assets.items() if p in delete_paths]
    await _stage_note_image_plan_no_commit(
        db,
        note_id=note_id,
        to_upsert=to_upsert,
        to_delete=to_delete,
        uploaded_by_id=uploaded_by_id,
        guess_mime=guess_mime,
    )
    await db.commit()
    return True


async def _compile_and_attach_new_note_pdf(
    db: AsyncSession,
    *,
    note: TypstNote,
    source_id: int,
    note_id: int,
    cand_files: dict,
    cand_assets: list,
    end_failed_compile: Callable[[AsyncSession], Awaitable[None]],
) -> Tuple[str, Optional[str]]:
    try:
        pdf_bytes, compiled_hash = await compile_candidate_pdf(
            db, note, files=cand_files, entry_path="main.typ", assets=cand_assets
        )
    except Exception as ce:
        await end_failed_compile(db)
        return "compile_failed", str(ce)[:500]

    new_rel = pdf_rel_path(note_id, compiled_hash)
    try:
        await asyncio.to_thread(write_pdf_bytes, settings.TYPST_PDF_STORAGE_DIR, new_rel, pdf_bytes)
    except Exception as we:
        return "compile_failed", f"新 PDF 落盘失败：{str(we)[:400]}"

    old_rel: Optional[str] = None
    try:
        await _end_clean_read_snapshot(db)
        fresh_s, fresh_n = await _fetch_live_source_and_note(db, source_id, note_id)
        if not _is_pair_sync_writable(fresh_s, fresh_n):
            live_old_rel = fresh_n.compiled_pdf_path if fresh_n is not None else ""
            await _end_clean_read_snapshot(db)
            if new_rel != live_old_rel:
                await _remove_old_pdf_file(new_rel, live_old_rel or "")
            return "skipped", None
        old_rel = fresh_n.compiled_pdf_path
        fresh_n.compiled_hash = compiled_hash
        fresh_n.compiled_pdf_path = new_rel
        fresh_n.compiled_pdf_size = len(pdf_bytes)
        fresh_n.compiled_pdf = pdf_bytes if settings.TYPST_STORE_PDF_IN_DB else None
        fresh_n.compiled_at = datetime.now()
        await db.commit()
    except Exception as db_exc:
        await db.rollback()
        if new_rel != old_rel:
            await _remove_old_pdf_file(new_rel, old_rel or "")
        return "compile_failed", str(db_exc)[:500]

    await _remove_old_pdf_file(old_rel, new_rel)
    return "compiled", None


async def create_new_note_atomically(
    db: AsyncSession,
    *,
    owner: str,
    repo: str,
    branch: str,
    path: str,
    sha: str,
    title: str,
    category: str,
    style_text: Optional[str],
    tree: Dict[str, str],
    uploaded_by_id: Optional[int],
    fetch_blob: Callable[[str], Awaitable[bytes]],
    normalize_content: Callable[[str, str], str],
    build_files: Callable[[str, Optional[str]], dict],
    extract_refs: Callable[[str, str], List[str]],
    guess_mime: Callable[[str], str],
    end_failed_compile: Callable[[AsyncSession], Awaitable[None]],
) -> Tuple[int, str, Optional[str]]:
    """Pre-fetch text + images before inserting note/assets/source atomically, then compile with live re-check."""
    raw = (await fetch_blob(sha)).decode("utf-8")
    normalized = normalize_content(raw, path)
    cand_files = build_files(normalized, style_text)
    refs = extract_refs(raw, path)

    downloaded: List[Tuple[str, bytes]] = []
    cand_assets: list = []
    for ref in refs:
        img_sha = tree.get(ref)
        if not img_sha:
            continue
        data = await fetch_blob(img_sha)
        downloaded.append((ref, data))
        cand_assets.append(
            SimpleNamespace(path=ref, sha256=hashlib.sha256(data).hexdigest(), content=data)
        )

    note = TypstNote(
        title=title,
        category_path=category,
        content_typst=normalized,
        entry_path="main.typ",
        files=cand_files,
        toc=extract_typst_toc(normalized),
        published=True,
        created_by_id=uploaded_by_id,
    )
    db.add(note)
    await db.flush()
    note_id = int(note.id)
    for ref, data in downloaded:
        await _stage_one_asset_no_commit(
            db, note_id=note_id, path=ref, mime=guess_mime(ref),
            content=data, uploaded_by_id=uploaded_by_id,
        )
    sync_source = InformaticsGithubSyncSource(
        repo_owner=owner, repo_name=repo, branch=branch,
        source_path=path, source_sha=sha, note_id=note_id,
        is_active=True, last_synced_at=datetime.now(),
    )
    db.add(sync_source)
    await db.flush()
    source_id = int(sync_source.id)
    await db.commit()

    outcome, err_msg = await _compile_and_attach_new_note_pdf(
        db,
        note=note,
        source_id=source_id,
        note_id=note_id,
        cand_files=cand_files,
        cand_assets=cand_assets,
        end_failed_compile=end_failed_compile,
    )
    return note_id, outcome, err_msg


async def _commit_compiled_note_transaction(
    db: AsyncSession,
    *,
    note: TypstNote,
    source: InformaticsGithubSyncSource,
    cand: dict,
    path: str,
    sha: str,
    title: str,
    category: str,
    pdf_bytes: bytes,
    compiled_hash: str,
    to_upsert: List[Tuple[str, bytes]],
    to_delete: list,
    uploaded_by_id: Optional[int],
    guess_mime: Callable[[str], str],
) -> Tuple[str, Optional[str]]:
    """Write new PDF file FIRST before any DB mutation, then re-verify live state and commit atomically."""
    source_id = int(source.id)
    note_id = int(note.id)
    new_rel = pdf_rel_path(note_id, compiled_hash)
    old_rel = note.compiled_pdf_path
    try:
        await asyncio.to_thread(write_pdf_bytes, settings.TYPST_PDF_STORAGE_DIR, new_rel, pdf_bytes)
    except Exception as we:
        return "compile_failed", f"新 PDF 落盘失败：{str(we)[:400]}"

    try:
        await _end_clean_read_snapshot(db)
        fresh_s, fresh_n = await _fetch_live_source_and_note(db, source_id, note_id)
        if not _is_pair_sync_writable(fresh_s, fresh_n):
            live_old_rel = fresh_n.compiled_pdf_path if fresh_n is not None else old_rel
            await _end_clean_read_snapshot(db)
            if new_rel != live_old_rel:
                await _remove_old_pdf_file(new_rel, live_old_rel or "")
            return "skipped", None
        old_rel = fresh_n.compiled_pdf_path
        await _stage_note_image_plan_no_commit(
            db,
            note_id=int(fresh_n.id),
            to_upsert=to_upsert,
            to_delete=to_delete,
            uploaded_by_id=uploaded_by_id,
            guess_mime=guess_mime,
        )
        fresh_n.title = title
        fresh_n.category_path = category
        fresh_n.entry_path = cand["cand_entry"]
        fresh_n.files = cand["cand_files"]
        if cand["normalized"] is not None:
            fresh_n.content_typst = cand["normalized"]
            fresh_n.toc = extract_typst_toc(cand["normalized"])
        fresh_n.compiled_hash = compiled_hash
        fresh_n.compiled_pdf_path = new_rel
        fresh_n.compiled_pdf_size = len(pdf_bytes)
        fresh_n.compiled_pdf = pdf_bytes if settings.TYPST_STORE_PDF_IN_DB else None
        fresh_n.compiled_at = datetime.now()
        fresh_s.source_path = path
        fresh_s.source_sha = sha
        fresh_s.last_synced_at = datetime.now()
        await db.commit()
    except Exception as db_exc:
        await db.rollback()
        if new_rel != old_rel:
            await _remove_old_pdf_file(new_rel, old_rel or "")
        return "compile_failed", str(db_exc)[:500]

    await db.refresh(fresh_n)
    await _remove_old_pdf_file(old_rel, new_rel)
    return "compiled", None


async def sync_existing_note_atomically(
    db: AsyncSession,
    *,
    note: TypstNote,
    source: InformaticsGithubSyncSource,
    path: str,
    sha: str,
    title: str,
    category: str,
    style_text: Optional[str],
    style_path: str,
    image_prefix: str,
    tree: Dict[str, str],
    uploaded_by_id: Optional[int],
    fetch_blob: Callable[[str], Awaitable[bytes]],
    normalize_content: Callable[[str, str], str],
    build_files: Callable[[str, Optional[str]], dict],
    extract_refs: Callable[[str, str], List[str]],
    guess_mime: Callable[[str], str],
    end_failed_compile: Callable[[AsyncSession], Awaitable[None]],
) -> Tuple[str, Optional[str]]:
    """Compile updated draft before swapping published note/PDF; keep previous readable PDF on any failure."""
    cand = await _prepare_existing_note_candidate(
        note,
        source,
        path=path,
        sha=sha,
        title=title,
        category=category,
        style_text=style_text,
        style_path=style_path,
        fetch_blob=fetch_blob,
        normalize_content=normalize_content,
        build_files=build_files,
        extract_refs=extract_refs,
    )
    images_changed, to_upsert, to_delete, cand_assets = await prepare_note_image_plan(
        db,
        note_id=int(note.id),
        refs=cand["refs"],
        tree=tree,
        image_prefix=image_prefix,
        fetch_blob=fetch_blob,
    )
    if cand["content_changed"] or cand["style_changed"] or images_changed:
        try:
            pdf_bytes, compiled_hash = await compile_candidate_pdf(
                db, note, files=cand["cand_files"], entry_path=cand["cand_entry"], assets=cand_assets
            )
        except Exception as ce:
            await end_failed_compile(db)
            return "compile_failed", str(ce)[:500]
        return await _commit_compiled_note_transaction(
            db,
            note=note,
            source=source,
            cand=cand,
            path=path,
            sha=sha,
            title=title,
            category=category,
            pdf_bytes=pdf_bytes,
            compiled_hash=compiled_hash,
            to_upsert=to_upsert,
            to_delete=to_delete,
            uploaded_by_id=uploaded_by_id,
            guess_mime=guess_mime,
        )

    source_id = int(source.id)
    note_id = int(note.id)
    await _end_clean_read_snapshot(db)
    fresh_s, fresh_n = await _fetch_live_source_and_note(db, source_id, note_id)
    if not _is_pair_sync_writable(fresh_s, fresh_n):
        await _end_clean_read_snapshot(db)
        return "skipped", None
    try:
        if cand["metadata_changed"]:
            fresh_n.title = title
            fresh_n.category_path = category
        fresh_s.source_path = path
        fresh_s.source_sha = sha
        fresh_s.last_synced_at = datetime.now()
        await db.flush()
        await db.commit()
    except Exception:
        await db.rollback()
        raise
    return ("updated" if cand["metadata_changed"] else "skipped"), None
