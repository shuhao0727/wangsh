from datetime import datetime, timedelta

from sqlalchemy import desc, select

from app.celery_app import celery
from app.db.database import AsyncSessionLocal
from app.models.informatics.github_sync_run import InformaticsGithubSyncRun
from app.services.informatics.github_sync import get_or_create_sync_settings, run_github_sync
from app.services.informatics.typst_maintenance import purge_expired_soft_deletes
from app.tasks._async_runner import run as run_async


async def _schedule_gate(db) -> str | None:
    setting = await get_or_create_sync_settings(db)
    if not setting.enabled:
        return "disabled"
    last_run = (
        await db.execute(
            select(InformaticsGithubSyncRun)
            .where(
                InformaticsGithubSyncRun.status == "success",
                InformaticsGithubSyncRun.repo_owner == setting.repo_owner,
                InformaticsGithubSyncRun.repo_name == setting.repo_name,
                InformaticsGithubSyncRun.branch == (setting.branch or "main"),
            )
            .order_by(desc(InformaticsGithubSyncRun.id))
            .limit(1)
        )
    ).scalar_one_or_none()
    last_ts = (last_run.finished_at or last_run.started_at) if last_run is not None else None
    if last_ts is not None:
        now = datetime.now(last_ts.tzinfo) if last_ts.tzinfo else datetime.now()
        interval = timedelta(hours=max(1, int(setting.interval_hours or 48)))
        if now - last_ts < interval:
            return "not_due"
    return None


async def _sync(
    dry_run: bool = False,
    trigger_type: str = "schedule",
    force_recompile: bool = False,
    allow_mass_delete: bool = False,
    confirm_delete_paths=None,
    confirm_delete_token=None,
    progress_hook=None,
    expected_target=None,
    confirm_delete_run_id=None,
):
    async with AsyncSessionLocal() as db:
        if trigger_type == "schedule" and not dry_run and not force_recompile:
            skip_reason = await _schedule_gate(db)
            if skip_reason is not None:
                await purge_expired_soft_deletes(db)
                return {
                    "run_id": 0,
                    "status": f"skipped:{skip_reason}",
                    "created_count": 0,
                    "updated_count": 0,
                    "deleted_count": 0,
                    "skipped_count": 0,
                }
        run = await run_github_sync(
            db,
            trigger_type=trigger_type,
            dry_run=dry_run,
            force_recompile=force_recompile,
            progress_hook=progress_hook,
            allow_mass_delete=allow_mass_delete,
            confirm_delete_paths=confirm_delete_paths,
            confirm_delete_token=confirm_delete_token,
            expected_target=expected_target,
            confirm_delete_run_id=confirm_delete_run_id,
        )
        return {
            "run_id": run.id,
            "status": run.status,
            "created_count": run.created_count,
            "updated_count": run.updated_count,
            "deleted_count": run.deleted_count,
            "skipped_count": run.skipped_count,
        }


@celery.task(bind=True, track_started=True, name="app.tasks.informatics_sync.sync_informatics_from_github")
def sync_informatics_from_github(
    self,
    dry_run: bool = False,
    trigger_type: str = "schedule",
    force_recompile: bool = False,
    allow_mass_delete: bool = False,
    confirm_delete_paths=None,
    confirm_delete_token=None,
    expected_target=None,
    confirm_delete_run_id=None,
):
    progress_snapshot = {"percent": 0, "done": 0, "total": 0, "phase": "", "current": ""}
    sync_snapshot = {
        "created_paths": [],
        "updated_paths": [],
        "deleted_paths": [],
        "compiled_note_ids": [],
        "compile_failed": [],
    }

    def progress_hook(payload: dict):
        progress_snapshot["percent"] = int(payload.get("percent", 0))
        progress_snapshot["done"] = int(payload.get("done", 0))
        progress_snapshot["total"] = int(payload.get("total", 0))
        progress_snapshot["phase"] = str(payload.get("phase") or "")
        progress_snapshot["current"] = str(payload.get("current") or "")
        sync_snapshot["created_paths"] = payload.get("created_paths") or sync_snapshot["created_paths"]
        sync_snapshot["updated_paths"] = payload.get("updated_paths") or sync_snapshot["updated_paths"]
        sync_snapshot["deleted_paths"] = payload.get("deleted_paths") or sync_snapshot["deleted_paths"]
        sync_snapshot["compiled_note_ids"] = payload.get("compiled_note_ids") or sync_snapshot["compiled_note_ids"]
        sync_snapshot["compile_failed"] = payload.get("compile_failed") or sync_snapshot["compile_failed"]
        self.update_state(
            state="PROGRESS",
            meta={
                "run_id": payload.get("run_id"),
                "progress_percent": progress_snapshot["percent"],
                "progress_done": progress_snapshot["done"],
                "progress_total": progress_snapshot["total"],
                "progress_phase": progress_snapshot["phase"],
                "progress_current": progress_snapshot["current"],
            },
        )

    result = run_async(
        _sync(
            dry_run=dry_run,
            trigger_type=trigger_type,
            force_recompile=force_recompile,
            allow_mass_delete=allow_mass_delete,
            confirm_delete_paths=confirm_delete_paths,
            confirm_delete_token=confirm_delete_token,
            progress_hook=progress_hook,
            expected_target=expected_target,
            confirm_delete_run_id=confirm_delete_run_id,
        )
    )
    if isinstance(result, dict):
        result["progress_percent"] = 100
        result["progress_done"] = max(progress_snapshot["done"], progress_snapshot["total"])
        result["progress_total"] = max(progress_snapshot["total"], progress_snapshot["done"])
        result["progress_phase"] = "done"
        result["progress_current"] = ""
        result["created_paths"] = sync_snapshot["created_paths"]
        result["updated_paths"] = sync_snapshot["updated_paths"]
        result["deleted_paths"] = sync_snapshot["deleted_paths"]
        result["compiled_note_ids"] = sync_snapshot["compiled_note_ids"]
        result["compile_failed"] = sync_snapshot["compile_failed"]
    return result
