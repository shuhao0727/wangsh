import asyncio
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from celery.result import AsyncResult
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.celery_app import celery
from app.core.deps import get_db, require_admin
from app.core.config import settings
from app.models.informatics.github_sync_run import InformaticsGithubSyncRun
from app.schemas.informatics.github_sync import (
    GithubSyncRunItem,
    GithubSyncSettingsResponse,
    GithubSyncTaskStatusResponse,
    GithubSyncSettingsUpdate,
    GithubSyncTestRequest,
    GithubSyncTestResponse,
    GithubSyncTriggerRequest,
)
from app.services.informatics.github_sync import (
    get_or_create_sync_settings,
    get_sync_settings_readonly,
    run_github_sync,
    serialize_sync_settings,
    sync_target,
    test_connection,
    try_decrypt_api_key,
    update_sync_settings,
)
from app.services.informatics.github_sync_atomic import (
    MassDeleteConfirmationRequiredError,
    extract_pending_delete_paths,
    extract_pending_delete_token,
    summarize_manifest_error,
)

router = APIRouter(prefix="/informatics/sync/github", tags=["Informatics - GitHub Sync"])


@router.get("/settings", response_model=GithubSyncSettingsResponse)
async def get_settings(
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_admin),
):
    try:
        return await serialize_sync_settings(db)
    except RuntimeError as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/settings", response_model=GithubSyncSettingsResponse)
async def put_settings(
    payload: GithubSyncSettingsUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: Dict[str, Any] = Depends(require_admin),
):
    try:
        return await update_sync_settings(
            db,
            repo_url=payload.repo_url,
            branch=payload.branch,
            token=payload.token,
            enabled=payload.enabled,
            interval_hours=payload.interval_hours,
            delete_mode=payload.delete_mode,
            updated_by_id=current_user.get("id"),
        )
    except RuntimeError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/test-connection", response_model=GithubSyncTestResponse)
async def post_test_connection(
    payload: GithubSyncTestRequest,
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_admin),
):
    token = (payload.token or "").strip()
    if token in {"", "__use_saved_token__"}:
        cfg = await get_or_create_sync_settings(db)
        if cfg.token_encrypted:
            token = try_decrypt_api_key(cfg.token_encrypted)
        if not token:
            token = (getattr(settings, "GITHUB_SYNC_TOKEN", "") or "").strip()
        if not token:
            raise HTTPException(status_code=400, detail="未提供可用 Token（缺少加密密钥或未保存 Token）")
    try:
        ok, msg, owner, repo = await test_connection(payload.repo_url, payload.branch, token)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    item = await get_or_create_sync_settings(db)
    item.last_test_status = "success" if ok else "failed"
    item.last_test_message = msg

    item.last_test_at = datetime.now()
    await db.commit()
    if not ok:
        raise HTTPException(status_code=400, detail=msg)
    return GithubSyncTestResponse(ok=True, message=msg, repo_owner=owner, repo_name=repo, branch=payload.branch)


@router.post("/trigger", response_model=GithubSyncRunItem)
async def post_trigger_sync(
    payload: GithubSyncTriggerRequest,
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_admin),
):
    owner, repo, branch = target = sync_target(await get_sync_settings_readonly(db))
    expected = payload.expected_target
    if expected is not None and (expected.repo_owner, expected.repo_name, expected.branch) != target:
        raise HTTPException(status_code=409, detail="同步目标已变更，已停止；请刷新配置后重新发起同步")
    use_celery = bool(getattr(settings, "TYPST_COMPILE_USE_CELERY", False))
    if use_celery and not payload.dry_run:
        task = celery.send_task(
            "app.tasks.informatics_sync.sync_informatics_from_github",
            kwargs={
                "dry_run": payload.dry_run,
                "trigger_type": "manual",
                "force_recompile": bool(payload.force_recompile),
                "allow_mass_delete": bool(payload.allow_mass_delete),
                "confirm_delete_paths": payload.confirm_delete_paths,
                "confirm_delete_token": payload.confirm_delete_token,
                "expected_target": target,
                "confirm_delete_run_id": payload.confirm_delete_run_id,
            },
            queue="typst",
        )
        return GithubSyncRunItem(
            id=0,
            trigger_type="manual",
            status=f"queued:{task.id}",
            repo_owner=owner,
            repo_name=repo,
            branch=branch,
            created_count=0,
            updated_count=0,
            deleted_count=0,
            skipped_count=0,
            started_at=datetime.now(),
            task_id=task.id,
        )
    try:
        run = await run_github_sync(
            db,
            trigger_type="manual",
            dry_run=payload.dry_run,
            force_recompile=bool(payload.force_recompile),
            allow_mass_delete=bool(payload.allow_mass_delete),
            confirm_delete_paths=payload.confirm_delete_paths,
            confirm_delete_token=payload.confirm_delete_token,
            expected_target=target,
            confirm_delete_run_id=payload.confirm_delete_run_id,
        )
    except MassDeleteConfirmationRequiredError as e:
        raise HTTPException(
            status_code=400,
            detail={
                "message": summarize_manifest_error(str(e), e.pending_delete_paths),
                "pending_delete_paths": e.pending_delete_paths,
                "confirm_delete_token": e.confirm_delete_token,
                "reason": "manifest_drift" if e.drift else "mass_delete",
                "run_id": e.run_id,
                "repo_owner": owner,
                "repo_name": repo,
                "branch": branch,
            },
        )
    except RuntimeError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return GithubSyncRunItem.model_validate(run, from_attributes=True)


@router.get("/runs", response_model=List[GithubSyncRunItem])
async def get_runs(
    limit: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    _: Dict[str, Any] = Depends(require_admin),
):
    lim = max(1, min(limit, 100))
    res = await db.execute(select(InformaticsGithubSyncRun).order_by(desc(InformaticsGithubSyncRun.id)).limit(lim))
    rows = list(res.scalars().all())
    return [GithubSyncRunItem.model_validate(x, from_attributes=True) for x in rows]


def _extract_task_failure(
    state: str, info: Any
) -> Tuple[Optional[str], Optional[List[str]], Optional[str]]:
    if state != "FAILURE":
        return None, None, None
    if isinstance(info, MassDeleteConfirmationRequiredError):
        raw_error = str(info)
        paths = list(info.pending_delete_paths) if info.pending_delete_paths else None
        token = info.confirm_delete_token or extract_pending_delete_token(raw_error)
    else:
        raw_error = str(info) if info else "同步任务失败"
        paths = extract_pending_delete_paths(raw_error)
        token = extract_pending_delete_token(raw_error)
    return summarize_manifest_error(raw_error, paths), paths, token


def _meta_list(meta: Dict[str, Any], key: str) -> list:
    value = meta.get(key)
    return list(value) if value else []


def _meta_int(meta: Dict[str, Any], key: str, default: int = 0) -> int:
    value = meta.get(key)
    return int(value) if value else default


def _read_celery_task_status(task_id: str) -> tuple[str, Any, bool, bool]:
    result = AsyncResult(task_id, app=celery)
    state = str(result.state or "PENDING")
    return state, result.info, bool(result.ready()), bool(result.successful())


def _run_target_fields(run: Optional[InformaticsGithubSyncRun]) -> tuple[Optional[int], str, str, str]:
    if run is None:
        return None, "", "", ""
    return run.id, run.repo_owner, run.repo_name, run.branch


@router.get("/task-status", response_model=GithubSyncTaskStatusResponse)
async def get_task_status(
    task_id: str = Query(..., min_length=1),
    _: Dict[str, Any] = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    state, info, ready, task_ok = await asyncio.to_thread(_read_celery_task_status, task_id)
    meta = info if isinstance(info, dict) else {}
    error, pending_delete_paths, confirm_delete_token = _extract_task_failure(state, info)
    run_id = info.run_id if isinstance(info, MassDeleteConfirmationRequiredError) else _meta_int(meta, "run_id")
    run = await db.get(InformaticsGithubSyncRun, run_id) if run_id else None
    r_id, r_owner, r_name, r_branch = _run_target_fields(run)
    percent = _meta_int(meta, "progress_percent", 100 if state == "SUCCESS" else 0)
    return GithubSyncTaskStatusResponse(
        task_id=task_id,
        state=state,
        ready=ready,
        successful=task_ok and meta.get("status") != "failed",
        run_id=r_id,
        repo_owner=r_owner,
        repo_name=r_name,
        branch=r_branch,
        progress_percent=max(0, min(100, percent)),
        progress_done=_meta_int(meta, "progress_done"),
        progress_total=_meta_int(meta, "progress_total"),
        progress_phase=str(meta.get("progress_phase") or ""),
        progress_current=str(meta.get("progress_current") or ""),
        created_paths=_meta_list(meta, "created_paths"),
        updated_paths=_meta_list(meta, "updated_paths"),
        deleted_paths=_meta_list(meta, "deleted_paths"),
        pending_delete_paths=pending_delete_paths,
        confirm_delete_token=confirm_delete_token,
        compiled_note_ids=[int(x) for x in _meta_list(meta, "compiled_note_ids")],
        compile_failed=_meta_list(meta, "compile_failed"),
        error=error,
    )
