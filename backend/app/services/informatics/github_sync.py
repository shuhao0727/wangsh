import base64
import mimetypes
import posixpath
import re
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Callable, Dict, List, Optional, Sequence, Tuple
from urllib.parse import quote, urlparse

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.http_client import get_http_client
from app.models.informatics.github_sync_run import InformaticsGithubSyncRun
from app.models.informatics.github_sync_setting import InformaticsGithubSyncSetting
from app.models.informatics.github_sync_source import InformaticsGithubSyncSource
from app.models.informatics.typst_note import TypstNote
from app.services.informatics.github_sync_atomic import (
    MassDeleteConfirmationRequiredError, _git_blob_sha, check_dry_run_existing_changed,
    create_new_note_atomically, enforce_mass_delete_manifest, fetch_live_pair_no_lock,
    format_sync_error_summary, note_has_local_only_edits, reconcile_verified_deletions,
    relocate_colliding_sources_atomically, sync_existing_note_atomically, sync_note_images_verified,
)
from app.services.informatics.github_sync_manifest import bind_moved_sources, verify_confirmation_run
from app.utils.agent_secrets import decrypt_api_key, encrypt_api_key, last4, try_decrypt_api_key  # noqa: F401  有意回导，非未使用导入
from app.services.informatics.typst_maintenance import run_typst_maintenance
from app.utils.cache import cache
from app.utils.typst_asset_validation import normalize_asset_path

from loguru import logger

_LOCAL_SYNC_LOCKS: Dict[str, str] = {}
_RELEASE_LOCK_LUA = "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0"


def parse_repo_from_url(repo_url: str) -> Tuple[str, str]:
    s = (repo_url or "").strip()
    if s.startswith("git@github.com:"):
        raw = s.split("git@github.com:", 1)[1]
    else:
        p = urlparse(s)
        raw = p.path.lstrip("/")
    raw = raw[:-4] if raw.endswith(".git") else raw
    parts = [x for x in raw.split("/") if x]
    if len(parts) < 2:
        raise ValueError("GitHub 仓库地址无效")
    return parts[0], parts[1]


def _auth_headers(token: str) -> Dict[str, str]:
    return {
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token}",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "wangsh-github-sync",
    }


def _masked_token(encrypted: Optional[str]) -> str:
    if not encrypted:
        return ""
    try:
        plain = try_decrypt_api_key(encrypted)
        return f"********{last4(plain)}" if plain else "********(密钥未配置)"
    except Exception:
        return "********"


def _title_from_typst(content: str, fallback_path: str) -> str:
    base = posixpath.basename((fallback_path or "").strip())
    stem = base.rsplit(".", 1)[0] if "." in base else base
    if stem:
        return stem[:200]
    first_h1 = ""
    for line in (content or "").splitlines():
        m1 = re.match(r"^\s*=\s+(.+?)\s*$", line)
        if m1:
            first_h1 = m1.group(1).strip()
            break
    return first_h1[:200] if first_h1 else "untitled"


def _category_from_path(path: str) -> str:
    norm = (path or "").strip()
    if not norm.startswith("chapters/"):
        return ""
    parts = norm.split("/")
    if len(parts) >= 2:
        return parts[1]
    return ""


def _guess_mime(path: str) -> str:
    mime, _ = mimetypes.guess_type(path)
    return mime or "application/octet-stream"


def _extract_image_refs(content: str, source_path: str) -> List[str]:
    refs = re.findall(r'image\(\s*["\']([^"\']+)["\']', content or "")
    base = posixpath.dirname(source_path or "main.typ") or "."
    out: List[str] = []
    for ref in refs:
        if "://" in ref:
            continue
        joined = posixpath.normpath(posixpath.join(base, ref))
        if joined.startswith("../"):
            continue
        if not joined.startswith("image/"):
            continue
        try:
            out.append(normalize_asset_path(joined))
        except Exception:
            continue
    return sorted(set(out))


def _normalize_imported_typst_content(content: str, source_path: str) -> str:
    s = content or ""
    s = re.sub(r'(#import\s+)(["\'])(?:\./|(?:\.\./)+)?style/my_style\.typ(["\'])', r'\1\2style/my_style.typ\3', s)
    base = posixpath.dirname(source_path or "main.typ") or "."

    def _replace_image_ref(m: re.Match) -> str:
        q = m.group(1)
        ref = m.group(2)
        joined = posixpath.normpath(posixpath.join(base, ref))
        while joined.startswith("../"):
            joined = joined[3:]
        if joined.startswith("image/"):
            return f'image({q}{joined}{q}'
        return m.group(0)

    s = re.sub(r'image\(\s*(["\'])([^"\']+)\1', _replace_image_ref, s)
    return s


def _build_note_files(content: str, repo_style_text: Optional[str] = None) -> dict:
    files = {"main.typ": content}
    if repo_style_text and repo_style_text.strip():
        files["style/my_style.typ"] = repo_style_text
    return files


def _build_default_sync_settings() -> InformaticsGithubSyncSetting:
    item = InformaticsGithubSyncSetting(
        repo_url=f"https://github.com/{getattr(settings, 'GITHUB_SYNC_REPO_OWNER', 'shuhao0727')}/{getattr(settings, 'GITHUB_SYNC_REPO_NAME', '2-My-notes')}",
        repo_owner=getattr(settings, "GITHUB_SYNC_REPO_OWNER", "shuhao0727"),
        repo_name=getattr(settings, "GITHUB_SYNC_REPO_NAME", "2-My-notes"),
        branch=getattr(settings, "GITHUB_SYNC_REPO_BRANCH", "main"),
        enabled=bool(getattr(settings, "GITHUB_SYNC_ENABLED", False)),
        interval_hours=max(1, int(getattr(settings, "GITHUB_SYNC_INTERVAL_HOURS", 48) or 48)),
        delete_mode=getattr(settings, "GITHUB_SYNC_DELETE_MODE", "unpublish") or "unpublish",
        updated_by_id=None,
    )
    token = (getattr(settings, "GITHUB_SYNC_TOKEN", "") or "").strip()
    if token:
        try:
            item.token_encrypted = encrypt_api_key(token)
        except RuntimeError:
            item.token_encrypted = None
    return item


def sync_target(setting: InformaticsGithubSyncSetting) -> Tuple[str, str, str]:
    return setting.repo_owner, setting.repo_name, setting.branch or "main"


async def get_sync_settings_readonly(db: AsyncSession) -> InformaticsGithubSyncSetting:
    """严格只读加载同步配置：绝不插入默认行、不删重复行、不提交事务。"""
    res = await db.execute(
        select(InformaticsGithubSyncSetting)
        .order_by(InformaticsGithubSyncSetting.id.desc())
        .limit(1)
    )
    item = res.scalar_one_or_none()
    if item is not None:
        return item
    return _build_default_sync_settings()


async def get_or_create_sync_settings(db: AsyncSession) -> InformaticsGithubSyncSetting:
    res = await db.execute(
        select(InformaticsGithubSyncSetting)
        .order_by(InformaticsGithubSyncSetting.id.desc())
    )
    rows = list(res.scalars().all())
    if rows:
        item = rows[0]
        if len(rows) > 1:
            for old in rows[1:]:
                await db.delete(old)
            await db.commit()
            await db.refresh(item)
            logger.warning("GitHub 同步配置存在重复行，已自动清理: kept_id={} removed={}", item.id, len(rows) - 1)
        return item
    item = _build_default_sync_settings()
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return item


async def serialize_sync_settings(db: AsyncSession) -> dict:
    item = await get_or_create_sync_settings(db)
    return {
        "repo_url": item.repo_url or "",
        "repo_owner": item.repo_owner or "",
        "repo_name": item.repo_name or "",
        "branch": item.branch or "main",
        "token_masked": _masked_token(item.token_encrypted),
        "token_configured": bool(item.token_encrypted),
        "enabled": bool(item.enabled),
        "interval_hours": int(item.interval_hours or 48),
        "delete_mode": item.delete_mode or "unpublish",
        "last_test_status": item.last_test_status,
        "last_test_message": item.last_test_message,
        "last_test_at": item.last_test_at,
        "updated_at": item.updated_at,
    }


async def update_sync_settings(
    db: AsyncSession, *, repo_url: str, branch: str, enabled: bool,
    interval_hours: int, delete_mode: str, updated_by_id: Optional[int], token: Optional[str] = None,
) -> dict:
    owner, repo = parse_repo_from_url(repo_url)
    item = await get_or_create_sync_settings(db)
    item.repo_url = repo_url.strip()
    item.repo_owner = owner
    item.repo_name = repo
    item.branch = (branch or "main").strip()
    item.enabled = bool(enabled)
    item.interval_hours = max(1, int(interval_hours or 48))
    item.delete_mode = delete_mode if delete_mode in {"unpublish", "soft_delete"} else "unpublish"
    item.updated_by_id = int(updated_by_id) if updated_by_id is not None else None
    if token is not None and token.strip() and token.strip() != "__use_saved_token__":
        item.token_encrypted = encrypt_api_key(token.strip())
    await db.commit()
    await db.refresh(item)
    return await serialize_sync_settings(db)


async def test_connection(repo_url: str, branch: str, token: str) -> Tuple[bool, str, str, str]:
    owner, repo = parse_repo_from_url(repo_url)
    client = get_http_client()
    headers = _auth_headers(token.strip())
    url = f"https://api.github.com/repos/{quote(owner)}/{quote(repo)}"
    r = await client.get(url, headers=headers)
    if r.status_code >= 400:
        return False, f"仓库访问失败（{r.status_code}）", owner, repo
    rb = await client.get(f"{url}/branches/{quote((branch or 'main').strip())}", headers=headers)
    if rb.status_code >= 400:
        return False, f"分支不存在或不可访问（{rb.status_code}）", owner, repo
    return True, "连接成功", owner, repo


CHAPTER_PREFIX = "chapters/"
IMAGE_PREFIX = "image/"
STYLE_PATH = "style/my_style.typ"
MASS_DELETE_MARKER = "超过半数"


def _repo_api(owner: str, repo: str) -> str:
    return f"https://api.github.com/repos/{quote(owner)}/{quote(repo)}"


async def _github_tree(owner: str, repo: str, branch: str, token: str) -> Dict[str, str]:
    """Every file on the branch with its blob SHA, read in one request (read-only)."""
    r = await get_http_client().get(
        f"{_repo_api(owner, repo)}/git/trees/{quote(branch)}",
        params={"recursive": "1"},
        headers=_auth_headers(token),
    )
    if r.status_code >= 400:
        raise RuntimeError(f"GitHub 文件列表读取失败（{r.status_code}）")
    data = r.json()
    tree = data.get("tree") if isinstance(data, dict) else None
    if not isinstance(tree, list) or data.get("truncated"):
        # Missing entries would read as deletions.
        raise RuntimeError("GitHub 文件列表不完整，已在删除前停止同步")
    return {
        str(it["path"]): str(it.get("sha") or "")
        for it in tree
        if it.get("type") == "blob" and it.get("path")
    }


async def _github_blob(owner: str, repo: str, sha: str, token: str) -> bytes:
    r = await get_http_client().get(f"{_repo_api(owner, repo)}/git/blobs/{quote(sha)}", headers=_auth_headers(token))
    if r.status_code >= 400:
        raise RuntimeError(f"GitHub 文件读取失败（{r.status_code}）")
    data = r.json()
    if data.get("encoding") != "base64":
        raise RuntimeError("GitHub 文件编码不受支持")
    return base64.b64decode(data.get("content") or "")


async def _sync_note_images(
    db: AsyncSession, *, note_id: int, refs: List[str], tree: Dict[str, str],
    owner: str, repo: str, token: str, uploaded_by_id: Optional[int],
) -> bool:
    return await sync_note_images_verified(
        db, note_id=note_id, refs=refs, tree=tree, image_prefix=IMAGE_PREFIX,
        uploaded_by_id=uploaded_by_id, fetch_blob=lambda s: _github_blob(owner, repo, s, token),
        guess_mime=_guess_mime,
    )


async def _end_failed_compile(db: AsyncSession) -> None:
    # compile_note_pdf holds a row lock until the transaction ends.
    try:
        await db.commit()
    except Exception:
        await db.rollback()


async def _resolve_style_text(
    tree: Dict[str, str], notes: Dict[int, TypstNote], owner: str, repo: str, token: str,
) -> Optional[str]:
    style_sha = tree.get(STYLE_PATH)
    if not style_sha:
        return None
    for n in notes.values():
        cached = (n.files or {}).get(STYLE_PATH) if isinstance(n.files, dict) else None
        if isinstance(cached, str) and _git_blob_sha(cached.encode("utf-8")) == style_sha:
            return cached if cached.strip() else None
    text = (await _github_blob(owner, repo, style_sha, token)).decode("utf-8")
    return text if text.strip() else None


@dataclass
class SyncStats:
    created: int = 0
    updated: int = 0
    deleted: int = 0
    skipped: int = 0


async def _acquire_lock(lock_key: str, ttl_sec: int = 3600) -> Tuple[bool, str, Optional[str]]:
    if lock_key in _LOCAL_SYNC_LOCKS:
        return False, "local", None
    token = uuid.uuid4().hex
    try:
        client = await cache.get_client()
        if not await client.set(lock_key, token, ex=ttl_sec, nx=True):
            return False, "redis", None
        if lock_key in _LOCAL_SYNC_LOCKS:
            await _release_lock(lock_key, mode="redis", token=token)
            return False, "local", None
        _LOCAL_SYNC_LOCKS[lock_key] = token
        return True, "redis", token
    except Exception as e:
        logger.warning("GitHub 同步 Redis 锁不可用，降级为本地锁: {}", e)
        if lock_key in _LOCAL_SYNC_LOCKS:
            await _release_lock(lock_key, mode="local", token=token)
            return False, "local", None
        _LOCAL_SYNC_LOCKS[lock_key] = token
        return True, "local", token


async def _release_lock(lock_key: str, mode: str = "redis", token: Optional[str] = None) -> None:
    if not token:
        return
    try:
        # 即使加锁时因超时降级为本地锁，Redis 服务端可能已写入该 token；始终按 token 比对尽力清理 Redis 锁
        client = await cache.get_client()
        eval_fn = getattr(client, "eval", None)
        if callable(eval_fn):
            try:
                await eval_fn(_RELEASE_LOCK_LUA, 1, lock_key, token)
                return
            except Exception as e:
                logger.warning("GitHub 同步 Redis Lua 释放锁失败，降级为 get+delete: {}", e)
        get_fn = getattr(client, "get", None)
        current = await (get_fn(lock_key) if callable(get_fn) else cache.get(lock_key))
        if isinstance(current, (bytes, bytearray)):
            current = current.decode("utf-8", errors="ignore")
        if current == token:
            del_fn = getattr(client, "delete", None)
            await (del_fn(lock_key) if callable(del_fn) else cache.delete(lock_key))
    except Exception as e:
        if mode == "local":
            logger.debug("GitHub 同步本地锁释放时清理 Redis 锁失败（忽略）: {}", e)
        else:
            logger.warning("GitHub 同步释放 Redis 锁失败: {}", e)
    finally:
        if _LOCAL_SYNC_LOCKS.get(lock_key) == token:
            _LOCAL_SYNC_LOCKS.pop(lock_key, None)


async def _cleanup_stale_running_runs(db: AsyncSession) -> None:
    # 清理残留的 running 记录（仅在持有同步锁后执行，避免误伤并发运行中的同步任务）
    stale_runs = (
        await db.execute(select(InformaticsGithubSyncRun).where(InformaticsGithubSyncRun.status == "running"))
    ).scalars().all()
    for sr in stale_runs:
        sr.status = "failed"
        sr.error_summary = "进程异常中断，自动清理"
        sr.finished_at = datetime.now()
    if stale_runs:
        await db.commit()


async def run_github_sync(
    db: AsyncSession,
    trigger_type: str = "manual",
    dry_run: bool = False,
    force_recompile: bool = False,
    progress_hook: Optional[Callable[[dict], None]] = None,
    allow_mass_delete: bool = False,
    confirm_delete_paths: Optional[List[str]] = None,
    confirm_delete_token: Optional[str] = None,
    expected_target: Optional[Sequence[str]] = None,
    confirm_delete_run_id: Optional[int] = None,
) -> InformaticsGithubSyncRun:
    """Read GitHub into local storage; preserve locally blocked paths and delete only verified removals."""
    readonly = dry_run or expected_target is not None or confirm_delete_run_id is not None
    setting = await (get_sync_settings_readonly(db) if readonly else get_or_create_sync_settings(db))
    target = sync_target(setting)
    if expected_target is not None and tuple(expected_target) != target:
        raise RuntimeError("同步目标已变更，已停止；请刷新配置后重新发起同步")
    owner, repo, branch = target
    token: Optional[str] = try_decrypt_api_key(setting.token_encrypted) if setting.token_encrypted else None
    if not token:
        token = (getattr(settings, "GITHUB_SYNC_TOKEN", "") or "").strip() or None
    if not token:
        raise RuntimeError("尚未配置可用的 GitHub Token（缺少加密密钥或Token）")
    lock_key = f"inf:github-sync:{owner}:{repo}:{branch}"
    acquired, lock_mode, lock_token = await _acquire_lock(lock_key)
    if not acquired or not lock_token:
        raise RuntimeError("同步任务已在运行中，请稍后重试")

    run = InformaticsGithubSyncRun(
        trigger_type=trigger_type, status="running", repo_owner=owner, repo_name=repo, branch=branch,
    )
    if dry_run:
        run.id = 0
        run.started_at = datetime.now()
    run_persisted = False
    run_id = 0
    stats = SyncStats()
    created_paths, updated_paths, deleted_paths = [], [], []
    compiled_note_ids, compile_failed = [], []

    def emit_progress(phase: str, current: str, total: int, done: int):
        if not progress_hook:
            return
        safe_total = max(1, int(total or 0))
        safe_done = max(0, min(int(done or 0), safe_total))
        progress_hook({
            "run_id": run_id, "phase": phase, "current": current,
            "total": safe_total, "done": safe_done, "percent": min(99, int(safe_done * 100 / safe_total)),
        })

    try:
        if not dry_run:
            if confirm_delete_run_id is not None:
                await verify_confirmation_run(db, confirm_delete_run_id, target, confirm_delete_token)
            await _cleanup_stale_running_runs(db)
            db.add(run)
            await db.commit()
            await db.refresh(run)
            run_persisted = True
            run_id = int(run.id)
        tree = await _github_tree(owner, repo, branch, token)
        chapter_paths = sorted(p for p in tree if p.startswith(CHAPTER_PREFIX) and p.endswith(".typ"))
        total_count = len(chapter_paths)
        emit_progress("scan", "读取 GitHub 文件列表", total_count, 0)
        sources = list(
            (await db.execute(select(InformaticsGithubSyncSource).where(
                InformaticsGithubSyncSource.repo_owner == owner,
                InformaticsGithubSyncSource.repo_name == repo,
                InformaticsGithubSyncSource.branch == branch,
            ))).scalars().all()
        )
        notes: Dict[int, TypstNote] = {}
        if sources:
            note_rows = await db.execute(select(TypstNote).where(TypstNote.id.in_([s.note_id for s in sources])))
            notes = {int(n.id): n for n in note_rows.scalars().all()}
        style_text = await _resolve_style_text(tree, notes, owner, repo, token)

        def visible(s: InformaticsGithubSyncSource) -> bool:
            n = notes.get(int(s.note_id))
            return bool(s.is_active) and n is not None and not n.is_deleted and not note_has_local_only_edits(n)

        # 全局匹配改名/换目录/重编号（含链式平移、前插、互换）章节，保留原笔记 ID
        by_path, gone, blocked_moves = bind_moved_sources(sources, chapter_paths, tree, visible)
        blocked_paths = set(blocked_moves) | set(blocked_moves.values())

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
        visible_total = sum(1 for s in sources if visible(s))
        enforce_mass_delete_manifest(
            remove, visible, visible_total, dry_run, confirm_delete_paths, MASS_DELETE_MARKER,
            owner=owner, repo=repo, branch=branch,
            allow_mass_delete=allow_mass_delete, confirm_delete_token=confirm_delete_token, run_id=run_id,
        )
        uploaded_by_id = setting.updated_by_id
        by_path_ids: Dict[str, Tuple[int, int]] = {p: (int(s.id), int(s.note_id)) for p, s in by_path.items()}
        detach_pairs: List[Tuple[int, int]] = [(int(s.id), int(s.note_id)) for s in detach]
        remove_pairs: List[Tuple[int, int]] = [(int(s.id), int(s.note_id)) for s in remove]
        if not dry_run and db.dirty:
            await db.commit()

        pre_moved_paths, pre_deleted_paths = set(), []
        if not dry_run:
            pre_moved_paths, pre_deleted_paths, remove_pairs, live_blocked_paths, live_blocked_moves = (
                await relocate_colliding_sources_atomically(
                    db, sources=sources, chapter_paths=[p for p in chapter_paths if p not in blocked_paths],
                    by_path=by_path, remove_pairs=remove_pairs, title_fn=_title_from_typst, category_fn=_category_from_path,
                )
            )
            blocked_paths.update(live_blocked_paths)
            blocked_moves.update(live_blocked_moves)
        sync_callbacks = {
            "fetch_blob": lambda blob_sha: _github_blob(owner, repo, blob_sha, token),
            "normalize_content": _normalize_imported_typst_content,
            "build_files": _build_note_files,
            "extract_refs": _extract_image_refs,
            "guess_mime": _guess_mime,
            "end_failed_compile": _end_failed_compile,
        }
        for done, path in enumerate(chapter_paths):
            emit_progress("sync", path, total_count, done)
            if path in blocked_paths:
                stats.skipped += 1
                continue
            sha = tree[path]
            if dry_run:
                source = by_path.get(path)
                note = notes.get(int(source.note_id)) if source is not None else None
            elif path in by_path_ids:
                source, note = await fetch_live_pair_no_lock(db, *by_path_ids[path])
            else:
                source, note = None, None
            if source is not None and (
                not source.is_active or note is None or note.is_deleted or note_has_local_only_edits(note)
            ):
                if source.is_active and not dry_run:
                    source.is_active = False
                    await db.commit()
                stats.skipped += 1
                continue

            title = _title_from_typst("", path)
            category = _category_from_path(path)
            if source is None or note is None:
                if dry_run:
                    stats.created += 1
                    created_paths.append(path)
                    continue
                note_id, outcome, err_msg = await create_new_note_atomically(
                    db, owner=owner, repo=repo, branch=branch, path=path, sha=sha,
                    title=title, category=category, style_text=style_text, tree=tree,
                    uploaded_by_id=uploaded_by_id, **sync_callbacks,
                )
                stats.created += 1
                created_paths.append(path)
                if outcome == "compiled":
                    compiled_note_ids.append(note_id)
                elif outcome == "compile_failed":
                    compile_failed.append({"path": path, "note_id": note_id, "error": err_msg or "编译失败"})
            else:
                if dry_run:
                    changed = await check_dry_run_existing_changed(
                        db, note=note, source=source, path=path, sha=sha, title=title, category=category,
                        style_text=style_text, style_path=STYLE_PATH, image_prefix=IMAGE_PREFIX,
                        tree=tree, extract_refs=_extract_image_refs,
                    )
                    if changed:
                        stats.updated += 1
                        updated_paths.append(path)
                    else:
                        stats.skipped += 1
                    continue
                note_id = int(note.id)
                outcome, err_msg = await sync_existing_note_atomically(
                    db, note=note, source=source, path=path, sha=sha, title=title, category=category,
                    style_text=style_text, style_path=STYLE_PATH, image_prefix=IMAGE_PREFIX,
                    tree=tree, uploaded_by_id=uploaded_by_id, **sync_callbacks,
                )
                if outcome == "compiled":
                    stats.updated += 1
                    updated_paths.append(path)
                    compiled_note_ids.append(note_id)
                elif outcome == "updated" or (outcome == "skipped" and path in pre_moved_paths):
                    stats.updated += 1
                    updated_paths.append(path)
                elif outcome == "compile_failed":
                    compile_failed.append({"path": path, "note_id": note_id, "error": err_msg or "编译失败"})
                else:
                    stats.skipped += 1

        maintenance: dict = {}
        if dry_run:
            stats.deleted = len(remove)
            deleted_paths = [s.source_path for s in remove]
        else:
            post_deleted = await reconcile_verified_deletions(db, detach=detach_pairs, remove=remove_pairs)
            deleted_paths = pre_deleted_paths + post_deleted
            stats.deleted = len(deleted_paths)
            emit_progress("cleanup", "重编与回收", total_count, total_count)
            maintenance = await run_typst_maintenance(
                db, force_recompile=force_recompile, skip_note_ids=compiled_note_ids
            )
            compiled_note_ids.extend(x for x in maintenance["compiled_note_ids"] if x not in compiled_note_ids)
            compile_failed.extend(maintenance["compile_failed"])
            await db.refresh(run)

        run.status = "failed" if compile_failed else "success"
        run.created_count = stats.created
        run.updated_count = stats.updated
        run.deleted_count = stats.deleted
        run.skipped_count = stats.skipped
        run.error_summary = format_sync_error_summary(compile_failed, maintenance, blocked_moves)
        run.finished_at = datetime.now()
        if not dry_run:
            await db.commit()
            await db.refresh(run)
        if progress_hook:
            progress_hook({
                "run_id": run_id, "phase": "done", "current": "",
                "total": max(1, total_count), "done": max(1, total_count), "percent": 100,
                "created_paths": created_paths, "updated_paths": updated_paths, "deleted_paths": deleted_paths,
                "compiled_note_ids": compiled_note_ids, "compile_failed": compile_failed,
                "cleanup": {k: v for k, v in maintenance.items() if k not in {"compiled_note_ids", "compile_failed"}},
            })
        return run
    except Exception as e:
        await db.rollback()
        if run_persisted:
            await db.refresh(run)
            run.status = "failed"
            # 大比例删除或漂移拦截需要完整保留待删清单（Text 列不截断），供结构化返回与后续确认使用
            run.error_summary = (
                str(e)
                if isinstance(e, MassDeleteConfirmationRequiredError)
                else str(e)[:4000]
            )
            run.created_count = stats.created
            run.updated_count = stats.updated
            run.deleted_count = stats.deleted
            run.skipped_count = stats.skipped
            run.finished_at = datetime.now()
            await db.commit()
            await db.refresh(run)
        raise
    finally:
        await _release_lock(lock_key, mode=lock_mode, token=lock_token)
