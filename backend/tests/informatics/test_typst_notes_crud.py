"""Informatics 笔记 CRUD 测试"""
import asyncio
from types import SimpleNamespace

from app.services.informatics import typst_notes


def test_update_note_facade_applies_fields_cache_and_transaction_contract():
    class DB:
        def __init__(self):
            self.commits = 0
            self.refreshed = []

        async def commit(self):
            self.commits += 1

        async def refresh(self, note):
            self.refreshed.append(note)

    compiled_at = object()
    note = SimpleNamespace(
        title="Old",
        summary="",
        category_path="",
        published=False,
        published_at=None,
        style_key="default",
        entry_path="main.typ",
        files={"main.typ": "OLD"},
        toc=[],
        content_typst="OLD",
        compiled_hash="old-hash",
        compiled_pdf_path="old.pdf",
        compiled_pdf_size=7,
        compiled_pdf=b"OLD_PDF",
        compiled_at=compiled_at,
    )
    db = DB()

    result = asyncio.run(
        typst_notes.update_note(
            db,
            note,
            title="New",
            summary="Summary",
            category_path="algorithms",
            published=True,
            files={"main.typ": "NEW"},
            toc=[{"title": "New"}],
        )
    )

    assert result is note
    assert note.title == "New"
    assert note.summary == "Summary"
    assert note.category_path == "algorithms"
    assert note.published is True
    assert note.published_at is not None
    assert note.content_typst == "NEW"
    assert note.toc == [{"title": "New"}]
    assert note.compiled_hash is None
    assert note.compiled_pdf_path is None
    assert note.compiled_pdf_size is None
    assert note.compiled_pdf is None
    assert note.compiled_at is None
    assert db.commits == 1
    assert db.refreshed == [note]


def test_delete_note_soft_deletes_and_removes_derived_resources(monkeypatch, tmp_path):
    class DB:
        def __init__(self):
            self.executed = []
            self.commits = 0
            self.rollbacks = 0

        async def execute(self, statement):
            self.executed.append(str(statement))

        async def commit(self):
            self.commits += 1

        async def rollback(self):
            self.rollbacks += 1

        async def refresh(self, _note):
            pass

    monkeypatch.setattr(typst_notes.settings, "TYPST_PDF_STORAGE_DIR", str(tmp_path))
    pdf_path = tmp_path / "smoke.pdf"
    pdf_path.write_bytes(b"%PDF-smoke")
    note = SimpleNamespace(
        id=17,
        is_deleted=False,
        compiled_hash="hash",
        compiled_pdf_path="smoke.pdf",
        compiled_pdf_size=10,
        compiled_pdf=b"%PDF-smoke",
        compiled_at=object(),
    )
    db = DB()

    asyncio.run(typst_notes.delete_note(db, note))

    assert note.is_deleted is True
    assert note.compiled_hash is None
    assert note.compiled_pdf_path is None
    assert note.compiled_pdf_size is None
    assert note.compiled_pdf is None
    assert note.compiled_at is None
    assert any("DELETE FROM inf_typst_assets" in statement for statement in db.executed)
    assert db.commits == 1
    assert db.rollbacks == 0
    assert not pdf_path.exists()


def test_compile_note_pdf_rejects_deleted_note_before_compilation():
    class Result:
        def scalar_one_or_none(self):
            return None

    class DB:
        async def execute(self, _statement):
            return Result()

    note = SimpleNamespace(id=23)

    try:
        asyncio.run(typst_notes.compile_note_pdf(DB(), note))
    except typst_notes.TypstNoteDeletedError as exc:
        assert "笔记已删除" in str(exc)
    else:
        raise AssertionError("deleted note should not compile")


def test_extract_typst_toc_ignores_fences_and_strips_labels():
    from app.services.informatics.typst_note_state import extract_typst_toc

    src = (
        "= 第一章 图论 <sec:graph>\n"
        "== 最短路\n"
        "```typst\n"
        "= 围栏内假标题\n"
        "== 也不应提取\n"
        "```\n"
        "=== Dijkstra <algo:dijk>\n"
        "==== 堆优化\n"
    )
    assert extract_typst_toc(src) == [
        {"level": 1, "text": "第一章 图论"},
        {"level": 2, "text": "最短路"},
        {"level": 3, "text": "Dijkstra"},
        {"level": 4, "text": "堆优化"},
    ]


def test_admin_asset_upsert_and_delete_invalidate_note_compile_cache():
    class ScalarResult:
        def __init__(self, *, items=None, scalar=None):
            self._items = list(items or [])
            self._scalar = scalar

        def scalars(self):
            return self

        def all(self):
            return list(self._items)

        def scalar_one_or_none(self):
            return self._scalar

    existing_asset = SimpleNamespace(
        id=11, note_id=5, path="image/old.png", mime="image/png",
        content=b"OLD", sha256="a" * 64, size_bytes=3, uploaded_by_id=1,
    )

    class DB:
        def __init__(self):
            self.executed = []
            self.deleted = []
            self.commits = 0

        async def execute(self, stmt):
            sql = str(stmt)
            self.executed.append(sql)
            if "SELECT inf_typst_assets" in sql:
                return ScalarResult(items=[existing_asset], scalar=existing_asset)
            return ScalarResult()

        async def delete(self, obj):
            self.deleted.append(obj)

        async def commit(self):
            self.commits += 1

        async def refresh(self, _obj):
            pass

    db1 = DB()
    asyncio.run(typst_notes.upsert_asset(db1, note_id=5, path="image/old.png", mime="image/png", content=b"NEW"))
    assert any("UPDATE inf_typst_notes" in sql and "compiled_hash" in sql for sql in db1.executed)

    db2 = DB()
    asyncio.run(typst_notes.delete_asset(db2, note_id=5, asset_id=11))
    assert any("UPDATE inf_typst_notes" in sql and "compiled_hash" in sql for sql in db2.executed)
    assert existing_asset in db2.deleted


def test_style_update_invalidates_referencing_notes(monkeypatch):
    from app.services.informatics import typst_styles

    style = SimpleNamespace(key="my_style", title="Default", content="OLD", sort_order=0)
    cleaned_rels = []

    async def _fake_cleanup(rels):
        cleaned_rels.append(list(rels))

    monkeypatch.setattr(typst_styles, "_cleanup_pdf_rels", _fake_cleanup)

    class Result:
        def __init__(self, *, scalar=None, rows=None):
            self._scalar = scalar
            self._rows = list(rows or [])

        def scalar_one_or_none(self):
            return self._scalar

        def all(self):
            return list(self._rows)

    class DB:
        def __init__(self):
            self.executed = []
            self.update_params = {}

        async def execute(self, stmt):
            sql = str(stmt)
            self.executed.append(sql)
            if "FROM inf_typst_styles" in sql:
                return Result(scalar=style)
            if "FROM inf_typst_notes" in sql:
                return Result(
                    rows=[
                        (1, "1/a.pdf", {"main.typ": "= Uses DB style"}),
                        (2, "2/b.pdf", {"main.typ": "= Custom style", "style/my_style.typ": "#set text(size: 12pt)"}),
                    ]
                )
            if "UPDATE inf_typst_notes" in sql:
                self.update_params = dict(getattr(stmt.compile(), "params", {}) or {})
            return Result(rows=[])

        async def commit(self):
            pass

        async def refresh(self, _obj):
            pass

    db = DB()
    asyncio.run(typst_styles.update_style(db, key="my_style", content="NEW_STYLE"))
    assert any("UPDATE inf_typst_notes" in sql and "compiled_hash" in sql for sql in db.executed)
    assert cleaned_rels == [["1/a.pdf"]]
    bound_values = []
    for val in db.update_params.values():
        if isinstance(val, (list, tuple, set)):
            bound_values.extend(val)
        elif val is not None:
            bound_values.append(val)
    assert 1 in bound_values
    assert 2 not in bound_values


def test_compile_job_cancel_rejects_unknown_and_revokes_registered(monkeypatch):
    from fastapi import HTTPException
    from app.api.endpoints.informatics import typst_notes as typst_api
    from app.api.endpoints.informatics import typst_compile_helpers as compile_helpers

    revoked = []
    monkeypatch.setattr(typst_api.celery, "control", SimpleNamespace(revoke=lambda jid, terminate=True: revoked.append((jid, terminate))))
    compile_helpers._known_compile_jobs.clear()

    try:
        asyncio.run(typst_api.api_compile_job_cancel("unknown-job", _={"id": 1}))
    except HTTPException as exc:
        assert exc.status_code == 404
    else:
        raise AssertionError("unknown job_id should return 404")

    asyncio.run(compile_helpers.register_compile_job("known-job-1", 42))
    res = asyncio.run(typst_api.api_compile_job_cancel("known-job-1", _={"id": 1}))
    assert res == {"success": True, "job_id": "known-job-1"}
    assert revoked == [("known-job-1", True)]


def test_admin_list_rejects_negative_skip():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from app.api.endpoints.informatics import typst_notes as typst_api
    from app.core.deps import get_db, require_staff

    app = FastAPI()
    app.include_router(typst_api.router)
    app.dependency_overrides[require_staff] = lambda: {"id": 1, "role_code": "admin"}

    async def _fake_db():
        yield SimpleNamespace()

    app.dependency_overrides[get_db] = _fake_db
    client = TestClient(app)
    res = client.get("/informatics/typst-notes?skip=-1")
    assert res.status_code == 422
