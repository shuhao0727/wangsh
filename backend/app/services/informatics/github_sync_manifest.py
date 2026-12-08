"""GitHub 同步待删清单解析、令牌签名、摘要格式化与改名匹配辅助模块。"""

import hashlib
import hmac
import json
import posixpath
import re
import uuid
from datetime import datetime
from typing import Callable, Dict, List, Optional, Sequence, Tuple, Union

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.informatics.github_sync_run import InformaticsGithubSyncRun
from app.models.informatics.github_sync_source import InformaticsGithubSyncSource
from app.models.informatics.typst_note import TypstNote
from app.services.informatics.typst_note_state import has_custom_toc

MANIFEST_MARKER = "待删清单："
TOKEN_MARKER = "确认令牌："
ERROR_SUMMARY_MAX_LEN = 4000
_TOKEN_RE = re.compile(r"确认令牌：\s*([0-9a-fA-F]{64})")


def compute_mass_delete_token(
    *,
    owner: str,
    repo: str,
    branch: str,
    targets: Sequence[InformaticsGithubSyncSource],
) -> str:
    """计算绑定仓库、分支与精确待删目标 (path, note_id, source_id) 的确定性 SHA-256 确认令牌。"""
    canonical_targets = sorted(
        (
            {
                "path": str(s.source_path),
                "note_id": int(s.note_id),
                "source_id": int(s.id),
                "source_sha": str(s.source_sha or ""),
            }
            for s in targets
        ),
        key=lambda item: (item["path"], item["note_id"], item["source_id"]),
    )
    payload = {
        "owner": str(owner),
        "repo": str(repo),
        "branch": str(branch),
        "targets": canonical_targets,
    }
    raw = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def extract_pending_delete_token(error_summary: Optional[str]) -> Optional[str]:
    """从错误摘要中提取 64 位十六进制待删确认令牌（无有效令牌时返回 None）。"""
    if not error_summary:
        return None
    match = _TOKEN_RE.search(error_summary)
    return match.group(1).lower() if match else None


def _scan_json_array_end(text: str, start: int) -> int:
    """JSON 字符串感知的方括号扫描器：返回匹配右括号之后的索引，失败返回 -1。"""
    depth = 0
    in_string = False
    escaped = False
    for idx in range(start, len(text)):
        ch = text[idx]
        if in_string:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_string = False
            continue
        if ch == '"':
            in_string = True
        elif ch == "[":
            depth += 1
        elif ch == "]":
            depth -= 1
            if depth == 0:
                return idx + 1
    return -1


def _parse_manifest_array(raw: str) -> Optional[List[str]]:
    try:
        parsed = json.loads(raw)
    except (ValueError, TypeError):
        return None
    if not isinstance(parsed, list) or not parsed:
        return None
    if all(isinstance(item, str) and item.strip() for item in parsed):
        return parsed
    return None


def _find_manifest_span(error_summary: str) -> Optional[Tuple[int, int, List[str]]]:
    """定位并解析 '待删清单：[...]' 中的完整路径数组。"""
    if not error_summary:
        return None
    search_from = 0
    while True:
        marker_idx = error_summary.find(MANIFEST_MARKER, search_from)
        if marker_idx < 0:
            return None
        start = marker_idx + len(MANIFEST_MARKER)
        while start < len(error_summary) and error_summary[start].isspace():
            start += 1
        if start < len(error_summary) and error_summary[start] == "[":
            end = _scan_json_array_end(error_summary, start)
            parsed = _parse_manifest_array(error_summary[start:end]) if end > start else None
            if parsed is not None:
                return start, end, parsed
        search_from = marker_idx + len(MANIFEST_MARKER)


def extract_pending_delete_paths(error_summary: Optional[str]) -> Optional[List[str]]:
    """从错误摘要中提取完整待删清单路径数组（无有效非空清单时返回 None）。"""
    if not error_summary:
        return None
    found = _find_manifest_span(error_summary)
    return list(found[2]) if found else None


class MassDeleteConfirmationRequiredError(RuntimeError):
    """大比例删除或待删清单漂移拦截错误，携带完整结构化待删路径清单与确认令牌。"""

    def __init__(
        self,
        message: str,
        pending_delete_paths: Optional[List[str]] = None,
        confirm_delete_token: Optional[str] = None,
        run_id: Optional[int] = None,
        *,
        drift: bool = False,
    ) -> None:
        # Celery's JSON exception transport retains positional args, not attributes.
        super().__init__(message, None, None, run_id)
        self.run_id = run_id
        if pending_delete_paths is None:
            self.pending_delete_paths: List[str] = extract_pending_delete_paths(message) or []
        else:
            self.pending_delete_paths = list(pending_delete_paths)
        if confirm_delete_token is None:
            self.confirm_delete_token: Optional[str] = extract_pending_delete_token(message)
        else:
            cleaned = str(confirm_delete_token).strip().lower()
            self.confirm_delete_token = cleaned or None
        self.drift: bool = drift

    def __str__(self) -> str:
        return self.args[0]


def summarize_manifest_error(
    raw_summary: Optional[str],
    pending_delete_paths: Optional[List[str]] = None,
    max_len: int = ERROR_SUMMARY_MAX_LEN,
) -> Optional[str]:
    """保持 error_summary 可读：未超长时原样保留待删清单 JSON，超长时替换为可读摘要并保留确认令牌。"""
    if not raw_summary or len(raw_summary) <= max_len:
        return raw_summary
    found = _find_manifest_span(raw_summary)
    if found is None:
        return raw_summary[:max_len]
    arr_start, arr_end, parsed = found
    paths = list(pending_delete_paths) if pending_delete_paths else parsed
    preview_items = [p if len(p) <= 120 else f"{p[:117]}..." for p in paths[:5]]
    preview = "、".join(preview_items)
    if len(paths) > 5:
        replacement = f"共 {len(paths)} 项（前 5 项：{preview} 等，完整清单见结构化字段）"
    else:
        replacement = f"共 {len(paths)} 项（{preview}）"
    compact = f"{raw_summary[:arr_start]}{replacement}{raw_summary[arr_end:]}"
    return compact[:max_len]


def _resolve_manifest_scope(
    owner: str,
    repo: str,
    branch: str,
    visible_targets: Sequence[InformaticsGithubSyncSource],
) -> Tuple[str, str, str]:
    sample = visible_targets[0] if visible_targets else None
    if sample is None:
        return owner, repo, branch
    return (
        owner or sample.repo_owner,
        repo or sample.repo_name,
        branch or sample.branch,
    )


def _confirmation_matches(
    manifest: List[str],
    expected_token: str,
    confirm_delete_paths: Optional[List[str]],
    confirm_delete_token: Optional[str],
) -> bool:
    confirmed = sorted({str(p).strip() for p in (confirm_delete_paths or []) if str(p).strip()})
    if confirmed != manifest:
        return False
    provided = str(confirm_delete_token or "").strip().lower()
    return bool(provided) and hmac.compare_digest(provided, expected_token)


async def verify_confirmation_run(
    db: AsyncSession, run_id: int, target: Tuple[str, str, str], token: Optional[str],
) -> None:
    latest = await db.scalar(select(InformaticsGithubSyncRun).order_by(InformaticsGithubSyncRun.id.desc()).limit(1))
    if (
        latest is None or latest.id != run_id or latest.status != "failed"
        or (latest.repo_owner, latest.repo_name, latest.branch) != target
        or not token or extract_pending_delete_token(latest.error_summary) != token.strip().lower()
    ):
        raise RuntimeError("待删清单所属同步已变化，请刷新状态并重新核对")


def enforce_mass_delete_manifest(
    remove: List[InformaticsGithubSyncSource],
    visible_fn: Callable[[InformaticsGithubSyncSource], bool],
    visible_total: int,
    dry_run: bool,
    confirm_delete_paths: Optional[List[str]],
    marker: str,
    *,
    owner: str = "",
    repo: str = "",
    branch: str = "",
    allow_mass_delete: bool = False,
    confirm_delete_token: Optional[str] = None,
    run_id: Optional[int] = None,
) -> None:
    """Block >50% deletions (including 1/1) and require exact (repo, branch, target IDs) token + paths match."""
    if dry_run:
        return
    visible_targets = [s for s in remove if visible_fn(s)]
    manifest = sorted(s.source_path for s in visible_targets)
    visible_removed = len(manifest)
    scope_owner, scope_repo, scope_branch = _resolve_manifest_scope(owner, repo, branch, visible_targets)
    expected_token = compute_mass_delete_token(
        owner=scope_owner,
        repo=scope_repo,
        branch=scope_branch,
        targets=visible_targets,
    )
    confirmation_supplied = (
        confirm_delete_paths is not None
        or confirm_delete_token is not None
        or allow_mass_delete
    )
    if confirmation_supplied:
        if not _confirmation_matches(manifest, expected_token, confirm_delete_paths, confirm_delete_token):
            manifest_json = json.dumps(manifest, ensure_ascii=False)
            raise MassDeleteConfirmationRequiredError(
                f"待删清单已发生变化（上游仓库或目标分支/笔记已更新），已停止删除。"
                f"{TOKEN_MARKER}{expected_token}。"
                f"当前{MANIFEST_MARKER}{manifest_json}。请重新核对待删清单后再确认。",
                pending_delete_paths=manifest,
                confirm_delete_token=expected_token, run_id=run_id,
                drift=True,
            )
        return

    if visible_removed >= 1 and visible_removed * 2 > visible_total:
        manifest_json = json.dumps(manifest, ensure_ascii=False)
        raise MassDeleteConfirmationRequiredError(
            f"本次同步将删除 {visible_removed}/{visible_total} 篇同步笔记，{marker}，已停止。"
            f"{TOKEN_MARKER}{expected_token}。"
            f"{MANIFEST_MARKER}{manifest_json}。请核对待删清单无误后再确认删除。",
            pending_delete_paths=manifest,
            confirm_delete_token=expected_token, run_id=run_id,
            drift=False,
        )


def format_sync_error_summary(
    compile_failed: List[dict], maintenance: dict, blocked_moves: Dict[str, str],
) -> Optional[str]:
    parts: List[str] = []
    if blocked_moves:
        moves = "；".join(f"{old_path} → {new_path}" for old_path, new_path in sorted(blocked_moves.items()))
        parts.append(f"章节搬迁受本地稿保护阻止（保留原笔记，下次同步重试）：{moves}")
    if compile_failed:
        items = "；".join(
            f"{it.get('path') or it.get('note_id')}: {it.get('error') or '编译失败'}"
            for it in compile_failed
        )
        parts.append(f"编译失败（已保留旧版 PDF）：{items}")
    if maintenance.get("failures"):
        parts.append("回收未完成：" + "；".join(maintenance["failures"]))
    return " | ".join(parts)[:ERROR_SUMMARY_MAX_LEN] if parts else None


def _move_match_key(new_path: str, src: InformaticsGithubSyncSource) -> tuple:
    old_path = src.source_path or ""
    new_base, old_base = posixpath.basename(new_path), posixpath.basename(old_path)
    new_dirs, old_dirs = new_path.split("/")[:-1], old_path.split("/")[:-1]
    prefix = 0
    for a, b in zip(new_dirs, old_dirs):
        if a != b:
            break
        prefix += 1
    shared_dirs = len(set(new_dirs[1:]) & set(old_dirs[1:]))
    same_stem_ci = int(new_base.rsplit(".", 1)[0].lower() == old_base.rsplit(".", 1)[0].lower())
    return (
        -int(new_base == old_base),
        -prefix,
        -int(new_dirs == old_dirs),
        -shared_dirs,
        -same_stem_ci,
        old_path,
        int(src.note_id),
        new_path,
    )


def _pair_sha_group(
    new_paths: List[str],
    old_sources: List[InformaticsGithubSyncSource],
    by_path: Dict[str, InformaticsGithubSyncSource],
    matched_source_ids: set[int],
    matched_paths: set[str],
) -> None:
    candidates = sorted(
        ((_move_match_key(p, s), p, s) for p in new_paths for s in old_sources),
        key=lambda x: x[0],
    )
    for _, new_path, src in candidates:
        src_id = int(src.id)
        if new_path in matched_paths or src_id in matched_source_ids:
            continue
        matched_paths.add(new_path)
        matched_source_ids.add(src_id)
        by_path[new_path] = src


def _partition_sources_for_binding(
    sources: Sequence[InformaticsGithubSyncSource],
    remote: set[str],
    tree: Dict[str, str],
    visible: Callable[[InformaticsGithubSyncSource], bool],
) -> Tuple[
    Dict[str, InformaticsGithubSyncSource],
    Dict[str, InformaticsGithubSyncSource],
    List[InformaticsGithubSyncSource],
]:
    by_path: Dict[str, InformaticsGithubSyncSource] = {}
    gone: Dict[str, InformaticsGithubSyncSource] = {}
    movable: List[InformaticsGithubSyncSource] = []
    for src in sources:
        old_path = src.source_path
        if not visible(src):
            if old_path in remote:
                by_path[old_path] = src
            else:
                gone[old_path] = src
        elif old_path in remote and src.source_sha and tree.get(old_path) == src.source_sha:
            by_path[old_path] = src
        else:
            movable.append(src)
    return by_path, gone, movable


def _match_movable_by_sha(
    movable: Sequence[InformaticsGithubSyncSource],
    available_paths: Sequence[str],
    tree: Dict[str, str],
    by_path: Dict[str, InformaticsGithubSyncSource],
) -> Tuple[set[int], set[str]]:
    movable_by_sha: Dict[str, List[InformaticsGithubSyncSource]] = {}
    for src in movable:
        if src.source_sha:
            movable_by_sha.setdefault(src.source_sha, []).append(src)
    cand_by_sha: Dict[str, List[str]] = {}
    for path in available_paths:
        sha = tree.get(path)
        if sha and sha in movable_by_sha:
            cand_by_sha.setdefault(sha, []).append(path)
    matched_source_ids: set[int] = set()
    matched_paths: set[str] = set()
    for sha, cand_paths in cand_by_sha.items():
        _pair_sha_group(cand_paths, movable_by_sha[sha], by_path, matched_source_ids, matched_paths)
    return matched_source_ids, matched_paths


def _find_blocked_moves(moves_by_target: Dict[str, str], occupied: set[str]) -> Dict[str, str]:
    """A path that cannot be vacated also blocks the preceding move in a chain."""
    blocked: Dict[str, str] = {}
    pending = list(occupied)
    for target in pending:
        old_path = moves_by_target.get(target)
        if old_path is None:
            continue
        blocked[old_path] = target
        if old_path not in occupied:
            occupied.add(old_path)
            pending.append(old_path)
    return blocked


def bind_moved_sources(
    sources: Sequence[InformaticsGithubSyncSource],
    chapter_paths: Sequence[str],
    tree: Dict[str, str],
    visible: Callable[[InformaticsGithubSyncSource], bool],
) -> Tuple[Dict[str, InformaticsGithubSyncSource], Dict[str, InformaticsGithubSyncSource], Dict[str, str]]:
    """Match renames by SHA before classifying removals, even when a destination is protected."""
    by_path, gone, movable = _partition_sources_for_binding(sources, set(chapter_paths), tree, visible)
    available_paths = [p for p in chapter_paths if p not in by_path]
    # An unchanged protected file with identical content is not evidence of a move.
    protected_targets = [p for p, src in by_path.items() if tree[p] != src.source_sha]
    matched_ids, matched_paths = _match_movable_by_sha(movable, available_paths, tree, by_path)
    unmatched = [s for s in movable if int(s.id) not in matched_ids]
    blocked_by_target: Dict[str, InformaticsGithubSyncSource] = {}
    blocked_ids, _ = _match_movable_by_sha(unmatched, protected_targets, tree, blocked_by_target)
    blocked = {src.source_path: path for path, src in blocked_by_target.items()}
    remaining_available = set(available_paths) - matched_paths
    for src in unmatched:
        if int(src.id) in blocked_ids:
            continue
        if src.source_path in remaining_available:
            by_path[src.source_path] = src
            remaining_available.remove(src.source_path)
        else:
            gone[src.source_path] = src
    moves = {p: src.source_path for p, src in by_path.items() if p != src.source_path}
    blocked.update(_find_blocked_moves(moves, set(blocked)))
    return by_path, gone, blocked


def note_has_local_only_edits(note: Optional[TypstNote]) -> bool:
    """检测 GitHub 同步从不写入或偏离源码目录推导的后台手工编辑字段。"""
    if note is None:
        return False
    return bool((note.summary or "").strip()) or has_custom_toc(note)


def is_pair_sync_writable(
    fresh_s: Optional[InformaticsGithubSyncSource],
    fresh_n: Optional[TypstNote],
) -> bool:
    if fresh_s is None or not fresh_s.is_active:
        return False
    if fresh_n is None or fresh_n.is_deleted:
        return False
    return not note_has_local_only_edits(fresh_n)


async def fetch_live_source_and_note(
    db: AsyncSession, source_id: int, note_id: int
) -> Tuple[Optional[InformaticsGithubSyncSource], Optional[TypstNote]]:
    fresh_source = (
        await db.execute(
            select(InformaticsGithubSyncSource).where(InformaticsGithubSyncSource.id == source_id)
            .with_for_update().execution_options(populate_existing=True)
        )
    ).scalar_one_or_none()
    fresh_note = (
        await db.execute(
            select(TypstNote).where(TypstNote.id == note_id)
            .with_for_update().execution_options(populate_existing=True)
        )
    ).scalar_one_or_none()
    return fresh_source, fresh_note


async def end_clean_read_snapshot(db: AsyncSession) -> None:
    if not db.new and not db.dirty and not db.deleted:
        await db.commit()


def _to_id_pairs(items: Sequence[Union[InformaticsGithubSyncSource, Tuple[int, int]]]) -> List[Tuple[int, int]]:
    pairs: List[Tuple[int, int]] = []
    for item in items:
        if isinstance(item, tuple):
            pairs.append((int(item[0]), int(item[1])))
        else:
            pairs.append((int(item.id), int(item.note_id)))
    return pairs


async def fetch_live_pair_no_lock(
    db: AsyncSession, source_id: int, note_id: int
) -> Tuple[Optional[InformaticsGithubSyncSource], Optional[TypstNote]]:
    fresh_source = (
        await db.execute(
            select(InformaticsGithubSyncSource)
            .where(InformaticsGithubSyncSource.id == source_id)
            .execution_options(populate_existing=True)
        )
    ).scalar_one_or_none()
    fresh_note = (
        await db.execute(
            select(TypstNote)
            .where(TypstNote.id == note_id)
            .execution_options(populate_existing=True)
        )
    ).scalar_one_or_none()
    return fresh_source, fresh_note


async def _process_remove_pair_tx(
    db: AsyncSession, src_id: int, note_id: int, *, delete_source_row: bool = False
) -> Tuple[Optional[int], Optional[str], Optional[str]]:
    fresh_s, fresh_n = await fetch_live_source_and_note(db, src_id, note_id)
    if fresh_s is None:
        return None, None, None
    if fresh_n is None:
        await db.delete(fresh_s)
        return None, None, None
    if fresh_n.is_deleted or not fresh_s.is_active or note_has_local_only_edits(fresh_n):
        # A colliding path still exists upstream. A newly protected binding must stay occupied.
        if fresh_n.is_deleted or delete_source_row:
            fresh_s.is_active = False
            return None, None, fresh_s.source_path
        await db.delete(fresh_s)
        return None, None, None
    path = fresh_s.source_path
    if delete_source_row:
        await db.delete(fresh_s)
    return int(fresh_n.id), path, None


async def reconcile_verified_deletions(
    db: AsyncSession,
    *,
    detach: Sequence[Union[InformaticsGithubSyncSource, Tuple[int, int]]],
    remove: Sequence[Union[InformaticsGithubSyncSource, Tuple[int, int]]],
) -> List[str]:
    """Re-verify live note/source state before deleting or detaching so mid-sync local edits survive."""
    detach_pairs = _to_id_pairs(detach)
    remove_pairs = _to_id_pairs(remove)
    await end_clean_read_snapshot(db)
    for src_id, note_id in detach_pairs:
        fresh_s, fresh_n = await fetch_live_source_and_note(db, src_id, note_id)
        can_detach = fresh_s is not None and (not fresh_s.is_active or note_has_local_only_edits(fresh_n))
        if can_detach and (fresh_n is None or not fresh_n.is_deleted):
            await db.delete(fresh_s)

    verified_note_ids: List[int] = []
    verified_paths: List[str] = []
    for src_id, note_id in remove_pairs:
        del_note_id, del_path, _ = await _process_remove_pair_tx(db, src_id, note_id)
        if del_note_id is not None and del_path is not None:
            verified_note_ids.append(del_note_id)
            verified_paths.append(del_path)

    if verified_note_ids:
        await db.execute(delete(TypstNote).where(TypstNote.id.in_(verified_note_ids)))
    await db.commit()
    return verified_paths


async def _reconcile_colliding_removals_tx(
    db: AsyncSession,
    colliding_pairs: Sequence[Tuple[int, int]],
    blocked_paths: set[str],
) -> List[str]:
    note_ids: List[int] = []
    deleted_paths: List[str] = []
    for src_id, note_id in colliding_pairs:
        del_nid, del_path, blk_path = await _process_remove_pair_tx(
            db, src_id, note_id, delete_source_row=True
        )
        if blk_path is not None:
            blocked_paths.add(blk_path)
        elif del_nid is not None and del_path is not None:
            note_ids.append(del_nid)
            deleted_paths.append(del_path)
    if note_ids:
        await db.execute(delete(TypstNote).where(TypstNote.id.in_(note_ids)))
    if colliding_pairs:
        await db.flush()
    return deleted_paths


def _collect_collision_plan(
    sources: Sequence[InformaticsGithubSyncSource],
    chapter_paths: Sequence[str],
    by_path: Dict[str, InformaticsGithubSyncSource],
    remove_pairs: List[Tuple[int, int]],
) -> Tuple[List[Tuple[str, int, int, str]], List[Tuple[int, int]], List[Tuple[int, int]]]:
    occupied = {s.source_path for s in sources}
    moved_targets: List[Tuple[str, int, int, str]] = []
    new_creates = []
    for path in chapter_paths:
        src = by_path.get(path)
        if src is None:
            new_creates.append(path)
        elif src.source_path != path:
            moved_targets.append((path, int(src.id), int(src.note_id), src.source_path))
    wanted = set(new_creates) | {move[0] for move in moved_targets}
    if not wanted & occupied:
        return [], [], remove_pairs
    path_by_id = {int(s.id): s.source_path for s in sources}
    colliding_rem: List[Tuple[int, int]] = []
    remaining_rem: List[Tuple[int, int]] = []
    for pair in remove_pairs:
        if path_by_id.get(pair[0]) in wanted:
            colliding_rem.append(pair)
        else:
            remaining_rem.append(pair)
    return moved_targets, colliding_rem, remaining_rem


async def _apply_staged_moves_tx(
    db: AsyncSession,
    moved_targets: Sequence[Tuple[str, int, int, str]],
    blocked_paths: set[str],
    title_fn: Callable[[str, str], str],
    category_fn: Callable[[str], str],
) -> Tuple[set[str], Dict[str, str]]:
    live_moves: List[Tuple[str, InformaticsGithubSyncSource, TypstNote]] = []
    blocked_moves: Dict[str, str] = {}
    for new_path, src_id, note_id, old_path in sorted(moved_targets, key=lambda x: x[1]):
        fresh_s, fresh_n = await fetch_live_source_and_note(db, src_id, note_id)
        if not is_pair_sync_writable(fresh_s, fresh_n):
            blocked_moves[old_path] = new_path
            if fresh_s is not None:
                blocked_paths.add(fresh_s.source_path)
            continue
        live_moves.append((new_path, fresh_s, fresh_n))
    blocked_moves.update(_find_blocked_moves({path: src.source_path for path, src, _ in live_moves}, blocked_paths))
    live_moves = [move for move in live_moves if move[0] not in blocked_paths]
    if not live_moves:
        return set(), blocked_moves
    nonce = uuid.uuid4().hex[:12]
    for _, fresh_s, _ in live_moves:
        fresh_s.source_path = f"__moving__/{int(fresh_s.id)}/{nonce}"
    await db.flush()
    moved_paths: set[str] = set()
    now = datetime.now()
    for new_path, fresh_s, fresh_n in live_moves:
        fresh_s.source_path = new_path
        fresh_s.last_synced_at = now
        fresh_n.title = title_fn("", new_path)
        fresh_n.category_path = category_fn(new_path)
        moved_paths.add(new_path)
    await db.flush()
    return moved_paths, blocked_moves


async def relocate_colliding_sources_atomically(
    db: AsyncSession,
    *,
    sources: Sequence[InformaticsGithubSyncSource],
    chapter_paths: Sequence[str],
    by_path: Dict[str, InformaticsGithubSyncSource],
    remove_pairs: List[Tuple[int, int]],
    title_fn: Callable[[str, str], str],
    category_fn: Callable[[str], str],
) -> Tuple[set[str], List[str], List[Tuple[int, int]], set[str], Dict[str, str]]:
    """当改名/重编号（链式平移、前插、互换、覆盖改名）触发路径唯一约束冲突时，单事务两阶段无碰撞搬迁。"""
    moved_targets, colliding_rem, remaining_rem = _collect_collision_plan(sources, chapter_paths, by_path, remove_pairs)
    if not moved_targets and not colliding_rem:
        return set(), [], remove_pairs, set(), {}
    await end_clean_read_snapshot(db)
    blocked_paths: set[str] = set()
    try:
        pre_deleted = await _reconcile_colliding_removals_tx(db, colliding_rem, blocked_paths)
        moved_paths, blocked_moves = await _apply_staged_moves_tx(db, moved_targets, blocked_paths, title_fn, category_fn)
        await db.commit()
    except Exception:
        await db.rollback()
        raise
    blocked_paths.update(blocked_moves.values())
    return moved_paths, pre_deleted, remaining_rem, blocked_paths, blocked_moves
