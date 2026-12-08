import asyncio
from datetime import datetime, timezone

import pytest
from fastapi import HTTPException

from app.api.endpoints.agents.ai_agents import analysis as analysis_api
from app.models.agents import HotQuestionAnalysis


class _RowsResult:
    def __init__(self, rows):
        self._rows = rows

    def scalar_one_or_none(self):
        return self._rows[0] if self._rows else None

    def scalars(self):
        return self

    def all(self):
        return self._rows


class _FakeDb:
    def __init__(self, rows_by_model):
        self.rows_by_model = rows_by_model
        self.queried_models = []
        self.deleted = []
        self.commit_count = 0

    async def execute(self, statement):
        model = statement.column_descriptions[0]["entity"]
        self.queried_models.append(model)
        return _RowsResult(self.rows_by_model.get(model, []))

    async def delete(self, row):
        self.deleted.append(row)

    async def commit(self):
        self.commit_count += 1


def _hot_row():
    return HotQuestionAnalysis(
        id=17,
        title="热点分析记录",
        task_sheet="课堂任务",
        agent_id=7,
        class_name="一班",
        start_at=datetime(2026, 7, 13, 1, 0, tzinfo=timezone.utc),
        end_at=datetime(2026, 7, 13, 2, 0, tzinfo=timezone.utc),
        result={"analysis_version": "hot_v2"},
        created_by=3,
        created_at=datetime(2026, 7, 13, 2, 1, tzinfo=timezone.utc),
    )


def test_get_hot_analysis_returns_404_when_missing(monkeypatch):
    async def _miss(_key):
        return None

    async def _noop(*_args, **_kwargs):
        return None

    monkeypatch.setattr(analysis_api.cache, "get", _miss)
    monkeypatch.setattr(analysis_api.cache, "increment", _noop)
    db = _FakeDb({HotQuestionAnalysis: []})

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(analysis_api.get_hot_analysis(17, current_user={"id": 3}, db=db))

    assert exc_info.value.status_code == 404
    assert db.queried_models == [HotQuestionAnalysis]


def test_delete_hot_analysis_deletes_only_hot_row_and_clears_cache(monkeypatch):
    row = _hot_row()
    db = _FakeDb({HotQuestionAnalysis: [row]})
    cleared = []

    async def _fake_clear(*, analysis_type, analysis_id):
        cleared.append((analysis_type, analysis_id))

    monkeypatch.setattr(analysis_api, "clear_analysis_cache", _fake_clear)

    result = asyncio.run(
        analysis_api.delete_hot_analysis(17, current_user={"id": 3}, db=db)
    )

    assert result == {"message": "已删除"}
    assert db.queried_models == [HotQuestionAnalysis]
    assert db.deleted == [row]
    assert db.commit_count == 1
    assert cleared == [("hot", 17)]
