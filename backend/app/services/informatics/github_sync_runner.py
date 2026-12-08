"""GitHub 同步主循环辅助函数：状态加载、失踪源分类、章节步进与收尾汇总。"""

from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.informatics.github_sync_run import InformaticsGithubSyncRun
from app.models.informatics.github_sync_source import InformaticsGithubSyncSource
from app.models.informatics.typst_note import TypstNote
from app.services.informatics.github_sync_atomic import (
    MassDeleteConfirmationRequiredError,
    check_dry_run_existing_changed,
    create_new_note_atomically,
    enforce_mass_delete_manifest,
    fetch_live_pair_no_lock,
    format_sync_error_summary,
    note_has_local_only_edits,
    reconcile_verified_deletions,
    relocate_colliding_sources_atomically,
    sync_existing_note_atomically,
)
from app.services.informatics.github_sync_manifest import bind_moved_sources
from app.services.informatics.typst_maintenance import run_typst_maintenance


@dataclass
class SyncRunAccumulator:
    stats: Any
    created_paths: List[str] = field(default_factory=list)
    updated_paths: List[str] = field(default_factory=list)
    deleted_paths: List[str] = field(default_factory=list)
    compiled_note_ids: List[int] = field(default_factory=list)
    compile_failed: List[dict] = field(default_factory=list)


def emit_sync_progress(
    progress_hook: Optional[Callable[[dict], None]],
    *,
    run_id: int,
    phase: str,
    current: str,
    total: int,
    done: int,
) -> None:
    if not progress_hook:
        return
    safe_total = max(1, int(total or 0))
    safe_done = max(0, min(int(done or 0), safe_total))
    progress_hook({
        "run_id": run_id,
        "phase": phase,
        "current": current,
        "total": safe_total,
        "done": safe_done,
        "percent": min(99, int(safe_done * 100 / safe_total)),
    })


async def load_sync_state(
    db: AsyncSession, owner: str, repo: str, branch: str
) -> Tuple[List[InformaticsGithubSyncSource], Dict[int, TypstNote]]:
    sources = list(
        (
            await db.execute(
                select(InformaticsGithubSyncSource).where(
                    InformaticsGithubSyncSource.repo_owner == owner,
                    InformaticsGithubSyncSource.repo_name == repo,
                    InformaticsGithubSyncSource.branch == branch,
                )
            )
        ).scalars().all()
    )
    notes: Dict[int, TypstNote] = {}
    if sources:
        note_rows = await db.execute(select(TypstNote).where(TypstNote.id.in_([s.note_id for s in sources])))
        notes = {int(n.id): n for n in note_rows.scalars().all()}
    return sources, notes


def partition_gone_sources(
    gone: Dict[str, InformaticsGithubSyncSource],
    notes: Dict[int, TypstNote],
    *,
    dry_run: bool,
) -> Tuple[List[InformaticsGithubSyncSource], List[InformaticsGithubSyncSource]]:
    detach: List[InformaticsGithubSyncSource] = []
    remove: List[InformaticsGithubSyncSource] = []
    for s in gone.values():
        n = notes.get(int(s.note_id))
        if n is not None and not n.is_deleted and (not s.is_active or note_has_local_only_edits(n)):
            detach.append(s)
        elif n is not None and n.is_deleted:
            if s.is_active and not dry_run:
                s.is_active = False
        else:
            remove.append(s)
    return detach, remove


async def _resolve_pair_for_path(
    db: AsyncSession,
    *,
    path: str,
    dry_run: bool,
    by_path: Dict[str, InformaticsGithubSyncSource],
    by_path_ids: Dict[str, Tuple[int, int]],
    notes: Dict[int, TypstNote],
) -> Tuple[Optional[InformaticsGithubSyncSource], Optional[TypstNote]]:
    if dry_run:
        source = by_path.get(path)
        note = notes.get(int(source.note_id)) if source is not None else None
        return source, note
    if path in by_path_ids:
        return await fetch_live_pair_no_lock(db, *by_path_ids[path])
    return None, None


async def _sync_new_chapter(
    db: AsyncSession,
    acc: SyncRunAccumulator,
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
    dry_run: bool,
    sync_callbacks: dict,
) -> None:
    if dry_run:
        acc.stats.created += 1
        acc.created_paths.append(path)
        return
    note_id, outcome, err_msg = await create_new_note_atomically(
        db,
        owner=owner,
        repo=repo,
        branch=branch,
        path=path,
        sha=sha,
        title=title,
        category=category,
        style_text=style_text,
        tree=tree,
        uploaded_by_id=uploaded_by_id,
        **sync_callbacks,
    )
    acc.stats.created += 1
    acc.created_paths.append(path)
    if outcome == "compiled":
        acc.compiled_note_ids.append(note_id)
    elif outcome == "compile_failed":
        acc.compile_failed.append({"path": path, "note_id": note_id, "error": err_msg or "编译失败"})


async def _sync_existing_chapter(
    db: AsyncSession,
    acc: SyncRunAccumulator,
    *,
    source: InformaticsGithubSyncSource,
    note: TypstNote,
    path: str,
    sha: str,
    title: str,
    category: str,
    style_text: Optional[str],
    style_path: str,
    image_prefix: str,
    tree: Dict[str, str],
    uploaded_by_id: Optional[int],
    dry_run: bool,
    pre_moved_paths: set[str],
    sync_callbacks: dict,
) -> None:
    if dry_run:
        changed = await check_dry_run_existing_changed(
            db,
            note=note,
            source=source,
            path=path,
            sha=sha,
            title=title,
            category=category,
            style_text=style_text,
            style_path=style_path,
            image_prefix=image_prefix,
            tree=tree,
            extract_refs=sync_callbacks["extract_refs"],
        )
        if changed:
            acc.stats.updated += 1
            acc.updated_paths.append(path)
        else:
            acc.stats.skipped += 1
        return
    note_id = int(note.id)
    outcome, err_msg = await sync_existing_note_atomically(
        db,
        note=note,
        source=source,
        path=path,
        sha=sha,
        title=title,
        category=category,
        style_text=style_text,
        style_path=style_path,
        image_prefix=image_prefix,
        tree=tree,
        uploaded_by_id=uploaded_by_id,
        **sync_callbacks,
    )
    if outcome == "compiled":
        acc.stats.updated += 1
        acc.updated_paths.append(path)
        acc.compiled_note_ids.append(note_id)
    elif outcome == "updated" or (outcome == "skipped" and path in pre_moved_paths):
        acc.stats.updated += 1
        acc.updated_paths.append(path)
    elif outcome == "compile_failed":
        acc.compile_failed.append({"path": path, "note_id": note_id, "error": err_msg or "编译失败"})
    else:
        acc.stats.skipped += 1


async def process_sync_chapter(
    db: AsyncSession,
    acc: SyncRunAccumulator,
    *,
    owner: str,
    repo: str,
    branch: str,
    path: str,
    tree: Dict[str, str],
    by_path: Dict[str, InformaticsGithubSyncSource],
    by_path_ids: Dict[str, Tuple[int, int]],
    notes: Dict[int, TypstNote],
    blocked_paths: set[str],
    pre_moved_paths: set[str],
    style_text: Optional[str],
    style_path: str,
    image_prefix: str,
    uploaded_by_id: Optional[int],
    dry_run: bool,
    title_fn: Callable[[str, str], str],
    category_fn: Callable[[str], str],
    sync_callbacks: dict,
) -> None:
    if path in blocked_paths:
        acc.stats.skipped += 1
        return
    sha = tree[path]
    source, note = await _resolve_pair_for_path(
        db, path=path, dry_run=dry_run, by_path=by_path, by_path_ids=by_path_ids, notes=notes,
    )
    if source is not None and (
        not source.is_active or note is None or note.is_deleted or note_has_local_only_edits(note)
    ):
        if source.is_active and not dry_run:
            source.is_active = False
            await db.commit()
        acc.stats.skipped += 1
        return

    title = title_fn("", path)
    category = category_fn(path)
    if source is None or note is None:
        await _sync_new_chapter(
            db, acc, owner=owner, repo=repo, branch=branch, path=path, sha=sha,
            title=title, category=category, style_text=style_text, tree=tree,
            uploaded_by_id=uploaded_by_id, dry_run=dry_run, sync_callbacks=sync_callbacks,
        )
        return
    await _sync_existing_chapter(
        db, acc, source=source, note=note, path=path, sha=sha, title=title,
        category=category, style_text=style_text, style_path=style_path,
        image_prefix=image_prefix, tree=tree, uploaded_by_id=uploaded_by_id,
        dry_run=dry_run, pre_moved_paths=pre_moved_paths, sync_callbacks=sync_callbacks,
    )


async def finalize_sync_run_success(
    db: AsyncSession,
    *,
    run: InformaticsGithubSyncRun,
    run_id: int,
    acc: SyncRunAccumulator,
    remove: List[InformaticsGithubSyncSource],
    detach_pairs: List[Tuple[int, int]],
    remove_pairs: List[Tuple[int, int]],
    pre_deleted_paths: List[str],
    blocked_moves: Dict[str, str],
    force_recompile: bool,
    dry_run: bool,
    total_count: int,
    progress_hook: Optional[Callable[[dict], None]],
) -> InformaticsGithubSyncRun:
    maintenance: dict = {}
    if dry_run:
        acc.stats.deleted = len(remove)
        acc.deleted_paths = [s.source_path for s in remove]
    else:
        post_deleted = await reconcile_verified_deletions(db, detach=detach_pairs, remove=remove_pairs)
        acc.deleted_paths = pre_deleted_paths + post_deleted
        acc.stats.deleted = len(acc.deleted_paths)
        emit_sync_progress(progress_hook, run_id=run_id, phase="cleanup", current="重编与回收", total=total_count, done=total_count)
        maintenance = await run_typst_maintenance(db, force_recompile=force_recompile, skip_note_ids=acc.compiled_note_ids)
        acc.compiled_note_ids.extend(x for x in maintenance["compiled_note_ids"] if x not in acc.compiled_note_ids)
        acc.compile_failed.extend(maintenance["compile_failed"])
        await db.refresh(run)

    run.status = "failed" if acc.compile_failed else "success"
    run.created_count = acc.stats.created
    run.updated_count = acc.stats.updated
    run.deleted_count = acc.stats.deleted
    run.skipped_count = acc.stats.skipped
    run.error_summary = format_sync_error_summary(acc.compile_failed, maintenance, blocked_moves)
    run.finished_at = datetime.now()
    if not dry_run:
        await db.commit()
        await db.refresh(run)
    if progress_hook:
        progress_hook({
            "run_id": run_id,
            "phase": "done",
            "current": "",
            "total": max(1, total_count),
            "done": max(1, total_count),
            "percent": 100,
            "created_paths": acc.created_paths,
            "updated_paths": acc.updated_paths,
            "deleted_paths": acc.deleted_paths,
            "compiled_note_ids": acc.compiled_note_ids,
            "compile_failed": acc.compile_failed,
            "cleanup": {k: v for k, v in maintenance.items() if k not in {"compiled_note_ids", "compile_failed"}},
        })
    return run


async def _relocate_if_live(
    db: AsyncSession,
    *,
    sources: List[InformaticsGithubSyncSource],
    chapter_paths: List[str],
    by_path: Dict[str, InformaticsGithubSyncSource],
    remove_pairs: List[Tuple[int, int]],
    blocked_paths: set[str],
    blocked_moves: Dict[str, str],
    dry_run: bool,
    title_fn: Callable[[str, str], str],
    category_fn: Callable[[str], str],
    relocate_fn: Callable[..., Awaitable[Any]] = relocate_colliding_sources_atomically,
) -> Tuple[set[str], List[str], List[Tuple[int, int]]]:
    if dry_run:
        return set(), [], remove_pairs
    active_chapters = [p for p in chapter_paths if p not in blocked_paths]
    pre_moved, pre_deleted, next_remove, live_blocked, live_moves = await relocate_fn(
        db, sources=sources, chapter_paths=active_chapters, by_path=by_path,
        remove_pairs=remove_pairs, title_fn=title_fn, category_fn=category_fn,
    )
    blocked_paths.update(live_blocked)
    blocked_moves.update(live_moves)
    return pre_moved, pre_deleted, next_remove


async def execute_sync_pipeline(
    db: AsyncSession,
    *,
    owner: str,
    repo: str,
    branch: str,
    run: InformaticsGithubSyncRun,
    run_id: int,
    acc: SyncRunAccumulator,
    tree: Dict[str, str],
    chapter_paths: List[str],
    resolve_style_fn: Callable[[Dict[int, TypstNote]], Awaitable[Optional[str]]],
    style_path: str,
    image_prefix: str,
    mass_delete_marker: str,
    allow_mass_delete: bool,
    confirm_delete_paths: Optional[List[str]],
    confirm_delete_token: Optional[str],
    force_recompile: bool,
    dry_run: bool,
    uploaded_by_id: Optional[int],
    title_fn: Callable[[str, str], str],
    category_fn: Callable[[str], str],
    sync_callbacks: dict,
    progress_hook: Optional[Callable[[dict], None]],
    relocate_fn: Callable[..., Awaitable[Any]] = relocate_colliding_sources_atomically,
) -> InformaticsGithubSyncRun:
    total_count = len(chapter_paths)
    emit_sync_progress(progress_hook, run_id=run_id, phase="scan", current="读取 GitHub 文件列表", total=total_count, done=0)
    sources, notes = await load_sync_state(db, owner, repo, branch)
    style_text = await resolve_style_fn(notes)

    def visible(s: InformaticsGithubSyncSource) -> bool:
        n = notes.get(int(s.note_id))
        return bool(s.is_active) and n is not None and not n.is_deleted and not note_has_local_only_edits(n)

    # 全局匹配改名/换目录/重编号（含链式平移、前插、互换）章节，保留原笔记 ID
    by_path, gone, blocked_moves = bind_moved_sources(sources, chapter_paths, tree, visible)
    blocked_paths = set(blocked_moves) | set(blocked_moves.values())
    detach, remove = partition_gone_sources(gone, notes, dry_run=dry_run)
    enforce_mass_delete_manifest(
        remove, visible, sum(1 for s in sources if visible(s)), dry_run, confirm_delete_paths, mass_delete_marker,
        owner=owner, repo=repo, branch=branch,
        allow_mass_delete=allow_mass_delete, confirm_delete_token=confirm_delete_token, run_id=run_id,
    )
    by_path_ids = {p: (int(s.id), int(s.note_id)) for p, s in by_path.items()}
    detach_pairs = [(int(s.id), int(s.note_id)) for s in detach]
    remove_pairs = [(int(s.id), int(s.note_id)) for s in remove]
    if not dry_run and db.dirty:
        await db.commit()

    pre_moved_paths, pre_deleted_paths, remove_pairs = await _relocate_if_live(
        db, sources=sources, chapter_paths=chapter_paths, by_path=by_path, remove_pairs=remove_pairs,
        blocked_paths=blocked_paths, blocked_moves=blocked_moves, dry_run=dry_run,
        title_fn=title_fn, category_fn=category_fn, relocate_fn=relocate_fn,
    )
    for done, path in enumerate(chapter_paths):
        emit_sync_progress(progress_hook, run_id=run_id, phase="sync", current=path, total=total_count, done=done)
        await process_sync_chapter(
            db, acc, owner=owner, repo=repo, branch=branch, path=path, tree=tree,
            by_path=by_path, by_path_ids=by_path_ids, notes=notes, blocked_paths=blocked_paths,
            pre_moved_paths=pre_moved_paths, style_text=style_text, style_path=style_path,
            image_prefix=image_prefix, uploaded_by_id=uploaded_by_id, dry_run=dry_run,
            title_fn=title_fn, category_fn=category_fn, sync_callbacks=sync_callbacks,
        )

    return await finalize_sync_run_success(
        db, run=run, run_id=run_id, acc=acc, remove=remove, detach_pairs=detach_pairs,
        remove_pairs=remove_pairs, pre_deleted_paths=pre_deleted_paths, blocked_moves=blocked_moves,
        force_recompile=force_recompile, dry_run=dry_run, total_count=total_count, progress_hook=progress_hook,
    )


async def finalize_sync_run_failure(
    db: AsyncSession,
    *,
    run: InformaticsGithubSyncRun,
    run_persisted: bool,
    acc: SyncRunAccumulator,
    exc: Exception,
) -> None:
    await db.rollback()
    if not run_persisted:
        return
    await db.refresh(run)
    run.status = "failed"
    # 大比例删除或漂移拦截需要完整保留待删清单（Text 列不截断），供结构化返回与后续确认使用
    run.error_summary = str(exc) if isinstance(exc, MassDeleteConfirmationRequiredError) else str(exc)[:4000]
    run.created_count = acc.stats.created
    run.updated_count = acc.stats.updated
    run.deleted_count = acc.stats.deleted
    run.skipped_count = acc.stats.skipped
    run.finished_at = datetime.now()
    await db.commit()
    await db.refresh(run)
