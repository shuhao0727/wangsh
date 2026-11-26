"""公开信息学 Typst 讲义接口与轻量 PDF 缓存就绪态测试。"""

import asyncio
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.endpoints.informatics import public_typst_notes as public_api
from app.schemas.informatics.typst_note import (
    TypstNotePublicListItem,
    TypstNotePublicResponse,
)
from app.services.informatics import typst_notes, typst_pdf_ready

_UPDATED_AT = datetime(2026, 11, 25, 10, 0, 0, tzinfo=timezone.utc)
_COMPILED_AT = datetime(2026, 11, 25, 10, 5, 0, tzinfo=timezone.utc)


def _note(**overrides):
    base = dict(
        id=1,
        title="1.1 递归与分治",
        summary="基础递归思想",
        category_path="基础算法",
        published=True,
        style_key="custom_empty_style",
        entry_path="main.typ",
        files={"main.typ": "= 递归与分治"},
        toc=[{"title": "递归", "level": 1}],
        content_typst="= 递归与分治",
        compiled_hash=None,
        compiled_at=None,
        compiled_pdf=None,
        compiled_pdf_path=None,
        updated_at=_UPDATED_AT,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _asset(*, asset_id: int, note_id: int, path: str, content: bytes):
    return SimpleNamespace(id=asset_id, note_id=note_id, path=path, content=content)


def _style(*, key: str, content: str):
    return SimpleNamespace(key=key, content=content)


class _ScalarResult:
    def __init__(self, items=None, *, scalar=None, rows=None):
        self._items = list(items or [])
        self._scalar = scalar
        self._rows = list(rows or [])

    def scalars(self):
        return self

    def all(self):
        if self._rows:
            return list(self._rows)
        return list(self._items)

    def scalar_one_or_none(self):
        return self._scalar


class _FakeAsyncDB:
    """按表名分发查询并记录执行次数，用于验证无 N+1 批量查询。"""

    def __init__(self, *, assets=None, styles=None, sync_sources=None):
        self.assets = list(assets or [])
        self.styles = {s.key: s for s in (styles or [])}
        self.sync_sources = list(sync_sources or [])
        self.queries: list[str] = []

    async def execute(self, stmt):
        sql = str(stmt)
        self.queries.append(sql)
        if "inf_typst_assets" in sql:
            return _ScalarResult(items=self.assets)
        if "inf_typst_styles" in sql:
            if len(self.styles) == 1:
                only = next(iter(self.styles.values()))
                return _ScalarResult(items=[only], scalar=only)
            return _ScalarResult(items=list(self.styles.values()), scalar=None)
        if "inf_github_sync_sources" in sql:
            return _ScalarResult(rows=self.sync_sources)
        return _ScalarResult()


def _build_client(db: _FakeAsyncDB) -> TestClient:
    app = FastAPI()
    app.include_router(public_api.router)

    async def _override_get_db():
        yield db

    app.dependency_overrides[public_api.get_db] = _override_get_db
    return TestClient(app)


def test_public_schemas_default_compiled_fields_are_backward_compatible():
    item = TypstNotePublicListItem(
        id=1,
        title="未编译讲义",
        updated_at=_UPDATED_AT,
    )
    detail = TypstNotePublicResponse(
        id=1,
        title="未编译讲义",
        updated_at=_UPDATED_AT,
    )
    assert item.compiled_at is None
    assert item.pdf_ready is False
    assert detail.compiled_at is None
    assert detail.pdf_ready is False


def test_has_cached_note_pdf_short_circuits_when_uncompiled():
    db = _FakeAsyncDB()
    note = _note(compiled_hash=None, compiled_pdf=None, compiled_pdf_path=None)

    ready = asyncio.run(typst_pdf_ready.has_cached_note_pdf(db, note))

    assert ready is False
    assert db.queries == []


def test_has_cached_note_pdf_checks_disk_without_reading_pdf_bytes(monkeypatch, tmp_path):
    monkeypatch.setattr(typst_notes.settings, "TYPST_PDF_STORAGE_DIR", str(tmp_path))
    pdf_file = tmp_path / "10" / "ok.pdf"
    pdf_file.parent.mkdir(parents=True, exist_ok=True)
    pdf_file.write_bytes(b"%PDF-1.7-disk")

    def _forbid_read_bytes(_self):
        raise AssertionError("has_cached_note_pdf should not read PDF bytes from disk")

    monkeypatch.setattr(Path, "read_bytes", _forbid_read_bytes)

    files = {"main.typ": "= Hello"}
    expected_hash = typst_notes._compile_input_hash(
        assets=[],
        files=files,
        entry_path="main.typ",
        style_key="custom_empty_style",
        style_text="",
    )
    note = _note(
        id=10,
        files=files,
        compiled_hash=expected_hash,
        compiled_at=_COMPILED_AT,
        compiled_pdf_path="10/ok.pdf",
        compiled_pdf=None,
    )
    db = _FakeAsyncDB()

    assert asyncio.run(typst_pdf_ready.has_cached_note_pdf(db, note)) is True

    # 删除磁盘缓存文件后必须返回 False
    pdf_file.unlink()
    assert asyncio.run(typst_pdf_ready.has_cached_note_pdf(db, note)) is False


def test_get_cached_notes_pdf_ready_map_batches_queries_without_n_plus_1(
    monkeypatch,
    tmp_path,
):
    monkeypatch.setattr(typst_notes.settings, "TYPST_PDF_STORAGE_DIR", str(tmp_path))

    disk_pdf = tmp_path / "2" / "valid.pdf"
    disk_pdf.parent.mkdir(parents=True, exist_ok=True)
    disk_pdf.write_bytes(b"%PDF-1.7")

    asset_note3 = _asset(asset_id=101, note_id=3, path="img/a.png", content=b"PNG-DATA")
    style_shared = _style(key="shared_style", content="#set text(size: 11pt)")

    note1_uncompiled = _note(
        id=1,
        compiled_hash=None,
        compiled_pdf=None,
        compiled_pdf_path=None,
    )

    files2 = {"main.typ": "= Disk Ready"}
    hash2 = typst_notes._compile_input_hash(
        assets=[],
        files=files2,
        entry_path="main.typ",
        style_key="shared_style",
        style_text=style_shared.content,
    )
    note2_disk_ready = _note(
        id=2,
        style_key="shared_style",
        files=files2,
        compiled_hash=hash2,
        compiled_at=_COMPILED_AT,
        compiled_pdf_path="2/valid.pdf",
        compiled_pdf=None,
    )

    files3 = {"main.typ": "= DB Ready With Asset"}
    hash3 = typst_notes._compile_input_hash(
        assets=[asset_note3],
        files=files3,
        entry_path="main.typ",
        style_key="shared_style",
        style_text=style_shared.content,
    )
    note3_db_ready = _note(
        id=3,
        style_key="shared_style",
        files=files3,
        compiled_hash=hash3,
        compiled_at=_COMPILED_AT,
        compiled_pdf_path=None,
        compiled_pdf=b"%PDF-1.7-db",
    )

    note4_stale_hash = _note(
        id=4,
        style_key="shared_style",
        files={"main.typ": "= Edited After Compile"},
        compiled_hash="stale-hash",
        compiled_at=_COMPILED_AT,
        compiled_pdf=b"%PDF-old",
    )

    note5_missing_file = _note(
        id=5,
        style_key="shared_style",
        files=files2,
        compiled_hash=hash2,
        compiled_at=_COMPILED_AT,
        compiled_pdf_path="5/missing.pdf",
        compiled_pdf=None,
    )

    files6 = {
        "main.typ": "= Project Style",
        "style/my_style.typ": "#set page(margin: 1cm)",
    }
    hash6 = typst_notes._compile_input_hash(
        assets=[],
        files=files6,
        entry_path="main.typ",
        style_key="shared_style",
        style_text="",
    )
    note6_project_style = _note(
        id=6,
        style_key="shared_style",
        files=files6,
        compiled_hash=hash6,
        compiled_at=_COMPILED_AT,
        compiled_pdf=b"%PDF-1.7-project-style",
    )

    db = _FakeAsyncDB(assets=[asset_note3], styles=[style_shared])
    notes = [
        note1_uncompiled,
        note2_disk_ready,
        note3_db_ready,
        note4_stale_hash,
        note5_missing_file,
        note6_project_style,
    ]

    ready_map = asyncio.run(typst_pdf_ready.get_cached_notes_pdf_ready_map(db, notes))

    assert ready_map == {
        1: False,
        2: True,
        3: True,
        4: False,
        5: False,
        6: True,
    }
    # 无论候选讲义数量多少，批量查询最多执行 2 条 SQL（1 次 assets + 1 次 styles）
    assert len(db.queries) == 2


def test_public_list_notes_returns_pdf_ready_and_compiled_at(monkeypatch, tmp_path):
    monkeypatch.setattr(typst_notes.settings, "TYPST_PDF_STORAGE_DIR", str(tmp_path))
    pdf_file = tmp_path / "2" / "ready.pdf"
    pdf_file.parent.mkdir(parents=True, exist_ok=True)
    pdf_file.write_bytes(b"%PDF-1.7")

    ready_files = {"main.typ": "= 已编译"}
    ready_hash = typst_notes._compile_input_hash(
        assets=[],
        files=ready_files,
        entry_path="main.typ",
        style_key="custom_empty_style",
        style_text="",
    )

    uncompiled_note = _note(
        id=1,
        title="1.1 未编译讲义",
        compiled_hash=None,
        compiled_at=None,
        compiled_pdf=None,
        compiled_pdf_path=None,
    )
    compiled_note = _note(
        id=2,
        title="1.2 已编译讲义",
        files=ready_files,
        compiled_hash=ready_hash,
        compiled_at=_COMPILED_AT,
        compiled_pdf_path="2/ready.pdf",
    )

    async def _fake_list_published_notes(**_kwargs):
        return [uncompiled_note, compiled_note]

    monkeypatch.setattr(public_api, "list_published_notes", _fake_list_published_notes)
    db = _FakeAsyncDB(sync_sources=[(2, "notes/1.2.typ")])
    client = _build_client(db)

    res = client.get("/public/informatics/typst-notes")

    assert res.status_code == 200
    payload = res.json()
    assert len(payload) == 2

    assert payload[0]["id"] == 1
    assert payload[0]["pdf_ready"] is False
    assert payload[0]["compiled_at"] is None

    assert payload[1]["id"] == 2
    assert payload[1]["pdf_ready"] is True
    assert payload[1]["compiled_at"] is not None
    assert payload[1]["source_path"] == "notes/1.2.typ"


def test_public_get_note_returns_pdf_ready_for_uncompiled_and_compiled_notes(
    monkeypatch,
    tmp_path,
):
    monkeypatch.setattr(typst_notes.settings, "TYPST_PDF_STORAGE_DIR", str(tmp_path))
    pdf_file = tmp_path / "22" / "compiled.pdf"
    pdf_file.parent.mkdir(parents=True, exist_ok=True)
    pdf_file.write_bytes(b"%PDF-1.7-ok")

    ready_files = {"main.typ": "= 动态规划"}
    ready_hash = typst_notes._compile_input_hash(
        assets=[],
        files=ready_files,
        entry_path="main.typ",
        style_key="custom_empty_style",
        style_text="",
    )

    notes_by_id = {
        21: _note(
            id=21,
            title="未编译讲义",
            compiled_hash=None,
            compiled_at=None,
            compiled_pdf=None,
            compiled_pdf_path=None,
        ),
        22: _note(
            id=22,
            title="已编译讲义",
            files=ready_files,
            compiled_hash=ready_hash,
            compiled_at=_COMPILED_AT,
            compiled_pdf_path="22/compiled.pdf",
        ),
        23: _note(
            id=23,
            title="未发布讲义",
            published=False,
        ),
    }

    async def _fake_get_note(*, db, note_id):
        return notes_by_id.get(note_id)

    monkeypatch.setattr(public_api, "get_note", _fake_get_note)
    db = _FakeAsyncDB()
    client = _build_client(db)

    res_uncompiled = client.get("/public/informatics/typst-notes/21")
    assert res_uncompiled.status_code == 200
    body_uncompiled = res_uncompiled.json()
    assert body_uncompiled["id"] == 21
    assert body_uncompiled["pdf_ready"] is False
    assert body_uncompiled["compiled_at"] is None

    res_compiled = client.get("/public/informatics/typst-notes/22")
    assert res_compiled.status_code == 200
    body_compiled = res_compiled.json()
    assert body_compiled["id"] == 22
    assert body_compiled["pdf_ready"] is True
    assert body_compiled["compiled_at"] is not None

    res_unpublished = client.get("/public/informatics/typst-notes/23")
    assert res_unpublished.status_code == 404
