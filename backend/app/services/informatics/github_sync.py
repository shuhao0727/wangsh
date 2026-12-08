import base64
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Callable, Dict, List, Optional, Sequence, Tuple
from urllib.parse import quote

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.http_client import get_http_client
from app.models.informatics.github_sync_run import InformaticsGithubSyncRun
from app.models.informatics.github_sync_setting import InformaticsGithubSyncSetting
from app.models.informatics.typst_note import TypstNote
from app.services.informatics.github_sync_atomic import (
    MassDeleteConfirmationRequiredError, _git_blob_sha, enforce_mass_delete_manifest,  # noqa: F401
    note_has_local_only_edits, relocate_colliding_sources_atomically,  # noqa: F401
    sync_note_images_verified,  # noqa: F401
)
from app.services.informatics.github_sync_helpers import (  # noqa: F401
    auth_headers as _auth_headers,
    build_note_files as _build_note_files,
    category_from_path as _category_from_path,
    extract_image_refs as _extract_image_refs,
    guess_mime as _guess_mime,
    masked_token as _masked_token,
    normalize_imported_typst_content as _normalize_imported_typst_content,
    parse_repo_from_url,
    sync_target,
    title_from_typst as _title_from_typst,
)
from app.services.informatics.github_sync_manifest import bind_moved_sources, verify_confirmation_run  # noqa: F401
from app.services.informatics.github_sync_runner import (
    SyncRunAccumulator, execute_sync_pipeline, finalize_sync_run_failure,
)
from app.utils.agent_secrets import decrypt_api_key, encrypt_api_key, last4, try_decrypt_api_key  # noqa: F401  有意回导，非未使用导入
from app.utils.cache import cache

from loguru import logger

_LOCAL_SYNC_LOCKS: Dict[str, str] = {}
_RELEASE_LOCK_LUA = "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0"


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


def _resolve_sync_token(setting: InformaticsGithubSyncSetting) -> str:
    token: Optional[str] = try_decrypt_api_key(setting.token_encrypted) if setting.token_encrypted else None
    if not token:
        token = (getattr(settings, "GITHUB_SYNC_TOKEN", "") or "").strip() or None
    if not token:
        raise RuntimeError("尚未配置可用的 GitHub Token（缺少加密密钥或Token）")
    return token


async def _init_sync_run(
    db: AsyncSession,
    *,
    trigger_type: str,
    owner: str,
    repo: str,
    branch: str,
    dry_run: bool,
    target: Sequence[str],
    confirm_delete_run_id: Optional[int],
    confirm_delete_token: Optional[str],
) -> Tuple[InformaticsGithubSyncRun, int, bool]:
    run = InformaticsGithubSyncRun(
        trigger_type=trigger_type, status="running", repo_owner=owner, repo_name=repo, branch=branch,
    )
    if dry_run:
        run.id = 0
        run.started_at = datetime.now()
        return run, 0, False
    if confirm_delete_run_id is not None:
        await verify_confirmation_run(db, confirm_delete_run_id, target, confirm_delete_token)
    await _cleanup_stale_running_runs(db)
    db.add(run)
    await db.commit()
    await db.refresh(run)
    return run, int(run.id), True


async def _prepare_sync_target_and_lock(
    db: AsyncSession,
    *,
    dry_run: bool,
    expected_target: Optional[Sequence[str]],
    confirm_delete_run_id: Optional[int],
) -> Tuple[InformaticsGithubSyncSetting, Tuple[str, str, str], str, str, str, Optional[str]]:
    readonly = dry_run or expected_target is not None or confirm_delete_run_id is not None
    setting = await (get_sync_settings_readonly(db) if readonly else get_or_create_sync_settings(db))
    target = sync_target(setting)
    if expected_target is not None and tuple(expected_target) != target:
        raise RuntimeError("同步目标已变更，已停止；请刷新配置后重新发起同步")
    owner, repo, branch = target
    token = _resolve_sync_token(setting)
    lock_key = f"inf:github-sync:{owner}:{repo}:{branch}"
    acquired, lock_mode, lock_token = await _acquire_lock(lock_key)
    if not acquired or not lock_token:
        raise RuntimeError("同步任务已在运行中，请稍后重试")
    return setting, target, token, lock_key, lock_mode, lock_token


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
    setting, target, token, lock_key, lock_mode, lock_token = await _prepare_sync_target_and_lock(
        db, dry_run=dry_run, expected_target=expected_target, confirm_delete_run_id=confirm_delete_run_id,
    )
    owner, repo, branch = target
    run = InformaticsGithubSyncRun(
        trigger_type=trigger_type, status="running", repo_owner=owner, repo_name=repo, branch=branch,
    )
    run_persisted = False
    acc = SyncRunAccumulator(stats=SyncStats())
    try:
        run, run_id, run_persisted = await _init_sync_run(
            db, trigger_type=trigger_type, owner=owner, repo=repo, branch=branch,
            dry_run=dry_run, target=target, confirm_delete_run_id=confirm_delete_run_id,
            confirm_delete_token=confirm_delete_token,
        )
        tree = await _github_tree(owner, repo, branch, token)
        chapter_paths = sorted(p for p in tree if p.startswith(CHAPTER_PREFIX) and p.endswith(".typ"))
        sync_callbacks = {
            "fetch_blob": lambda blob_sha: _github_blob(owner, repo, blob_sha, token),
            "normalize_content": _normalize_imported_typst_content,
            "build_files": _build_note_files,
            "extract_refs": _extract_image_refs,
            "guess_mime": _guess_mime,
            "end_failed_compile": _end_failed_compile,
        }
        return await execute_sync_pipeline(
            db, owner=owner, repo=repo, branch=branch, run=run, run_id=run_id, acc=acc,
            tree=tree, chapter_paths=chapter_paths,
            resolve_style_fn=lambda note_map: _resolve_style_text(tree, note_map, owner, repo, token),
            style_path=STYLE_PATH, image_prefix=IMAGE_PREFIX, mass_delete_marker=MASS_DELETE_MARKER,
            allow_mass_delete=allow_mass_delete, confirm_delete_paths=confirm_delete_paths,
            confirm_delete_token=confirm_delete_token, force_recompile=force_recompile,
            dry_run=dry_run, uploaded_by_id=setting.updated_by_id,
            title_fn=_title_from_typst, category_fn=_category_from_path,
            sync_callbacks=sync_callbacks, progress_hook=progress_hook,
            relocate_fn=relocate_colliding_sources_atomically,
        )
    except Exception as exc:
        await finalize_sync_run_failure(db, run=run, run_persisted=run_persisted, acc=acc, exc=exc)
        raise
    finally:
        await _release_lock(lock_key, mode=lock_mode, token=lock_token)
