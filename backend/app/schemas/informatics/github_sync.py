from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field, model_validator

from app.services.informatics.github_sync_atomic import (
    extract_pending_delete_paths,
    extract_pending_delete_token,
    summarize_manifest_error,
)


class GithubSyncSettingsUpdate(BaseModel):
    repo_url: str = Field(..., min_length=1, max_length=500)
    branch: str = Field(default="main", min_length=1, max_length=100)
    token: Optional[str] = Field(default=None, max_length=2000)
    enabled: bool = False
    interval_hours: int = Field(default=48, ge=1, le=24 * 30)
    delete_mode: str = Field(default="unpublish", pattern="^(unpublish|soft_delete)$")


class GithubSyncSettingsResponse(BaseModel):
    repo_url: str = ""
    repo_owner: str = ""
    repo_name: str = ""
    branch: str = "main"
    token_masked: str = ""
    token_configured: bool = False
    enabled: bool = False
    interval_hours: int = 48
    delete_mode: str = "unpublish"
    last_test_status: Optional[str] = None
    last_test_message: Optional[str] = None
    last_test_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class GithubSyncTestRequest(BaseModel):
    repo_url: str = Field(..., min_length=1, max_length=500)
    branch: str = Field(default="main", min_length=1, max_length=100)
    token: Optional[str] = Field(default=None, max_length=2000)


class GithubSyncTestResponse(BaseModel):
    ok: bool
    message: str
    repo_owner: Optional[str] = None
    repo_name: Optional[str] = None
    branch: Optional[str] = None


class GithubSyncTarget(BaseModel):
    repo_owner: str = Field(min_length=1, max_length=100)
    repo_name: str = Field(min_length=1, max_length=200)
    branch: str = Field(min_length=1, max_length=100)


class GithubSyncTriggerRequest(BaseModel):
    dry_run: bool = False
    force_recompile: bool = False
    allow_mass_delete: bool = False
    confirm_delete_paths: Optional[list[str]] = None
    confirm_delete_token: Optional[str] = None
    expected_target: Optional[GithubSyncTarget] = None
    confirm_delete_run_id: Optional[int] = Field(default=None, gt=0)


class GithubSyncRunItem(BaseModel):
    id: int
    trigger_type: str
    status: str
    repo_owner: str
    repo_name: str
    branch: str
    created_count: int
    updated_count: int
    deleted_count: int
    skipped_count: int
    error_summary: Optional[str] = None
    pending_delete_paths: Optional[list[str]] = None
    confirm_delete_token: Optional[str] = None
    started_at: datetime
    finished_at: Optional[datetime] = None
    task_id: Optional[str] = None

    @model_validator(mode="after")
    def _hydrate_pending_delete_manifest(self) -> "GithubSyncRunItem":
        if self.confirm_delete_token is None and self.error_summary:
            self.confirm_delete_token = extract_pending_delete_token(self.error_summary)
        if self.pending_delete_paths is None and self.error_summary:
            extracted = extract_pending_delete_paths(self.error_summary)
            if extracted:
                self.pending_delete_paths = extracted
        if self.error_summary and self.pending_delete_paths:
            self.error_summary = summarize_manifest_error(
                self.error_summary,
                self.pending_delete_paths,
            )
        return self


class GithubSyncTaskStatusResponse(BaseModel):
    task_id: str
    state: str
    ready: bool
    successful: bool
    run_id: Optional[int] = None
    repo_owner: str = ""
    repo_name: str = ""
    branch: str = ""
    progress_percent: int = 0
    progress_done: int = 0
    progress_total: int = 0
    progress_phase: str = ""
    progress_current: str = ""
    created_paths: list[str] = []
    updated_paths: list[str] = []
    deleted_paths: list[str] = []
    pending_delete_paths: Optional[list[str]] = None
    confirm_delete_token: Optional[str] = None
    compiled_note_ids: list[int] = []
    compile_failed: list[dict] = []
    error: Optional[str] = None

    @model_validator(mode="after")
    def _hydrate_pending_delete_manifest(self) -> "GithubSyncTaskStatusResponse":
        if self.confirm_delete_token is None and self.error:
            self.confirm_delete_token = extract_pending_delete_token(self.error)
        if self.pending_delete_paths is None and self.error:
            extracted = extract_pending_delete_paths(self.error)
            if extracted:
                self.pending_delete_paths = extracted
        if self.error and self.pending_delete_paths:
            self.error = summarize_manifest_error(
                self.error,
                self.pending_delete_paths,
            )
        return self
