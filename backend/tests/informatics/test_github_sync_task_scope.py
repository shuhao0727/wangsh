import asyncio

from app.tasks import informatics_sync


def test_queued_sync_task_forwards_target_and_reviewed_run(monkeypatch):
    target = ["synthetic", "notes", "branch-a"]

    async def sync(*, expected_target, confirm_delete_run_id, **_kwargs):
        return {"status": "success", "target": expected_target, "reviewed_run_id": confirm_delete_run_id}

    monkeypatch.setattr(informatics_sync, "_sync", sync)
    monkeypatch.setattr(informatics_sync, "run_async", asyncio.run)

    result = informatics_sync.sync_informatics_from_github.run(
        trigger_type="manual", expected_target=target, confirm_delete_run_id=38,
    )

    assert result["target"] == target
    assert result["reviewed_run_id"] == 38
