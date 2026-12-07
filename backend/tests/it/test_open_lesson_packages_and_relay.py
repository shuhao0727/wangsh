"""公开课 .zip 资源包托管、通用中转、零输码分班与 AI 局部补丁回归测试。"""

import asyncio
import io
import zipfile
from pathlib import Path

import pytest
from fastapi import HTTPException
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.config import settings
from app.db.database import Base
from app.models.agents import AIAgent
from app.models.it.open_lesson import (
    ItOpenLesson,
    ItOpenLessonBatch,
    ItOpenLessonCategory,
    ItOpenLessonSubmission,
)
from app.schemas.it.open_lesson import OpenLessonCreate, RelayPushRequest
from app.services.it import open_lesson_packages as pkg_svc
from app.services.it import open_lesson_relay as relay_svc
from app.services.it import open_lesson_studio as studio_svc
from app.services.it import open_lessons as lesson_svc


def _build_zip(files: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for name, content in files.items():
            zf.writestr(name, content)
    return buf.getvalue()


async def _make_db():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(
            Base.metadata.create_all,
            tables=[
                AIAgent.__table__,
                ItOpenLessonCategory.__table__,
                ItOpenLesson.__table__,
                ItOpenLessonBatch.__table__,
                ItOpenLessonSubmission.__table__,
            ],
        )
    return engine, async_sessionmaker(engine, expire_on_commit=False)


def test_zip_package_strips_wrapper_dir_and_rejects_traversal(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_FOLDER", str(tmp_path))

    good_zip = _build_zip({
        "demo-lesson/student.html": b"<h1>Student</h1>",
        "demo-lesson/teacher.html": b"<h1>Teacher</h1>",
        "demo-lesson/app.js": b"console.log('ok');",
        "__MACOSX/._student.html": b"junk",
    })
    res = pkg_svc.extract_zip_package("demo_1", 1, good_zip)
    assert res.student_entry == "student.html"
    assert res.teacher_entry == "teacher.html"
    assert "app.js" in res.files
    path, mime = pkg_svc.resolve_hosted_file("demo_1", 1, "student.html")
    assert path.read_text(encoding="utf-8") == "<h1>Student</h1>"
    assert mime.startswith("text/html")

    bad_zip = _build_zip({"../escape.html": b"evil"})
    with pytest.raises(HTTPException) as exc:
        pkg_svc.extract_zip_package("demo_bad", 1, bad_zip)
    assert exc.value.status_code == 400


def test_open_lesson_relay_batches_and_ai_patch_restore(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_FOLDER", str(tmp_path))

    async def noop_publish(_code: str, _event: dict):
        return None

    monkeypatch.setattr(relay_svc, "publish_relay_event", noop_publish)

    async def run():
        engine, factory = await _make_db()
        try:
            async with factory() as db:
                agent = AIAgent(
                    name="测试学习助教",
                    agent_type="openai",
                    model_name="deepseek-chat",
                    is_active=False,
                    is_deleted=False,
                )
                db.add(agent)
                await db.commit()
                await db.refresh(agent)

                created = await lesson_svc.create_lesson(
                    db,
                    OpenLessonCreate(
                        title="双端调查演示课",
                        lesson_type="package",
                        tutor_agent_id=agent.id,
                    ),
                )
                assert created.lesson_type == "package"
                assert created.tutor_agent_name == "测试学习助教"

                # 未上传 zip 前公开目录不暴露空壳包
                pub_before = await lesson_svc.list_public_catalog(db)
                assert all(x.code != created.code for x in pub_before.lessons)

                raw_zip = _build_zip({
                    "student.html": b"<script>const API = 'http://localhost:3000/push';</script>",
                    "teacher.html": b"<div>Teacher View</div>",
                })
                uploaded = await lesson_svc.upload_lesson_package(db, created.id, raw_zip)
                lesson_out = uploaded["lesson"]
                assert lesson_out.package_version == 1
                assert lesson_out.student_entry == "student.html"
                assert lesson_out.teacher_entry == "teacher.html"
                assert lesson_out.hosted_student_url and "student.html" in lesson_out.hosted_student_url

                pub_after = await lesson_svc.list_public_catalog(db)
                assert any(x.code == created.code for x in pub_after.lessons)

                # 中转提交、状态广播与零输码切班不串数据
                lesson_row = await relay_svc.get_lesson_by_code(db, created.code)
                sub1 = await relay_svc.push_submission(
                    db,
                    lesson_row,
                    RelayPushRequest(student_name="张三", payload={"choice": "A", "score": 95}),
                )
                assert sub1["student_name"] == "张三"
                listed1 = await relay_svc.list_submissions(db, lesson_row)
                assert listed1["total"] == 1
                assert listed1["items"][0]["payload"] == {"choice": "A", "score": 95}

                st = await relay_svc.update_batch_state(db, lesson_row, {"step": 2, "locked": False})
                assert st["state"]["step"] == 2
                st_merge = await relay_svc.update_batch_state(db, lesson_row, {"locked": True}, merge=True)
                assert st_merge["state"] == {"step": 2, "locked": True}

                batch1_id = listed1["batch_id"]
                batch2 = await relay_svc.create_batch(db, lesson_row, "高一(2)班", activate=True)
                assert batch2["id"] != batch1_id
                await relay_svc.push_submission(
                    db,
                    lesson_row,
                    RelayPushRequest(student_name="李四", payload={"choice": "B"}),
                )
                listed2 = await relay_svc.list_submissions(db, lesson_row)
                assert listed2["total"] == 1
                assert listed2["items"][0]["student_name"] == "李四"

                # 切回查看 1 班历史数据仍完整且可导出 CSV
                listed1_again = await relay_svc.list_submissions(db, lesson_row, batch_id=batch1_id)
                assert listed1_again["total"] == 1
                assert listed1_again["items"][0]["student_name"] == "张三"
                csv_name, csv_bytes = await relay_svc.export_batch_csv(db, lesson_row, batch_id=batch1_id)
                assert csv_name.endswith(".csv")
                assert "张三" in csv_bytes.decode("utf-8-sig")

                cleared = await relay_svc.clear_batch_submissions(db, lesson_row)
                assert cleared["deleted_count"] == 1

                # AI 调试局部补丁 + 应用 + 还原上一版/原版
                async def fake_blocking(_db, *, agent_id, message, allow_inactive=False):
                    assert agent_id == agent.id and allow_inactive is True
                    assert "http://localhost:3000/push" in message
                    return (
                        '```json\n'
                        '{"summary": "已改接本网站中转地址", "patches": [{"file": "student.html", '
                        '"find": "http://localhost:3000/push", '
                        f'"replace": "/api/v1/it/open-lessons/relay/{created.code}/push", '
                        '"reason": "改用相对路径中转"}]}\n```'
                    )

                monkeypatch.setattr(studio_svc, "run_agent_chat_blocking", fake_blocking)
                dbg = await studio_svc.run_studio_ai_debug(
                    db,
                    lesson_row,
                    agent_id=agent.id,
                    instruction="适配本网站中转",
                    target_files=["student.html"],
                )
                assert len(dbg["patches"]) == 1
                assert dbg["patches"][0]["matched"] is True

                updated_files = pkg_svc.apply_text_patches(created.code, 1, dbg["patches"])
                assert updated_files == ["student.html"]
                patched_text = pkg_svc.read_package_text_file(created.code, 1, "student.html")
                assert f"/api/v1/it/open-lessons/relay/{created.code}/push" in patched_text

                pkg_svc.restore_package_backup(created.code, 1, "orig")
                restored_text = pkg_svc.read_package_text_file(created.code, 1, "student.html")
                assert "http://localhost:3000/push" in restored_text

                # 删除课程时清理磁盘目录
                await lesson_svc.delete_lesson(db, created.id)
                assert not pkg_svc.get_lesson_dir(created.code).exists()
        finally:
            await engine.dispose()

    asyncio.run(run())


def test_relay_rate_limit_and_empty_file_save(tmp_path: Path, monkeypatch):
    from starlette.requests import Request

    from app.api.endpoints.it import open_lessons_relay as relay_ep
    from app.utils.rate_limit import RateLimiter

    monkeypatch.setattr(settings, "UPLOAD_FOLDER", str(tmp_path))
    # 使用独立内存限流器直测参数签名与 429 行为
    local_rl = RateLimiter()
    monkeypatch.setattr(relay_ep, "rate_limiter", local_rl)

    async def fail_redis(*_args, **_kwargs):
        raise RuntimeError("no redis in unit test")

    monkeypatch.setattr(local_rl._redis, "check_window", fail_redis)

    req = Request({"type": "http", "headers": [], "client": ("10.0.0.8", 12345)})

    async def run():
        await relay_ep._enforce_relay_rate_limit(req, "test_rl", ip_limit=2, client_id="cid-1", client_limit=1)
        with pytest.raises(HTTPException) as exc:
            await relay_ep._enforce_relay_rate_limit(req, "test_rl", ip_limit=2, client_id="cid-1", client_limit=1)
        assert exc.value.status_code == 429

    asyncio.run(run())

    raw_zip = _build_zip({"student.html": b"", "note.js": b""})
    pkg_svc.extract_zip_package("empty_test", 1, raw_zip)
    assert pkg_svc.write_package_text_file("empty_test", 1, "note.js", "console.log(1);") is True
    assert pkg_svc.read_package_text_file("empty_test", 1, "note.js") == "console.log(1);"
    assert pkg_svc.backup_state_flags("empty_test", 1)["has_prev"] is True


def test_disabled_open_lesson_public_detail_allows_admin_and_blocks_anonymous():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from app.api.endpoints.it import open_lessons_relay as relay_ep
    from app.core.deps import get_current_user_or_none
    from app.db.database import get_db

    async def prepare_db():
        engine, session_maker = await _make_db()
        async with session_maker() as db:
            created = await lesson_svc.create_lesson(
                db,
                OpenLessonCreate(
                    title="未发布测试课",
                    lesson_type="package",
                    is_enabled=False,
                ),
            )
            with pytest.raises(HTTPException) as exc:
                await relay_svc.get_public_lesson_info(db, created.code, require_enabled=True)
            assert exc.value.status_code == 404

            admin_info = await relay_svc.get_public_lesson_info(
                db, created.code, require_enabled=False
            )
            assert admin_info["code"] == created.code
            code = created.code
        return engine, session_maker, code

    engine, session_maker, code = asyncio.run(prepare_db())
    try:
        app = FastAPI()
        app.include_router(relay_ep.router, prefix="/api/v1")

        async def _fake_db():
            async with session_maker() as session:
                yield session

        actor: dict[str, object] = {"user": None}

        async def _fake_user():
            return actor["user"]

        app.dependency_overrides[get_db] = _fake_db
        app.dependency_overrides[get_current_user_or_none] = _fake_user

        with TestClient(app) as client:
            anon_res = client.get(f"/api/v1/it/open-lessons/public/{code}")
            assert anon_res.status_code == 404

            actor["user"] = {"id": 1, "role_code": "admin", "username": "teacher"}
            admin_res = client.get(f"/api/v1/it/open-lessons/public/{code}")
            assert admin_res.status_code == 200
            assert admin_res.json()["code"] == code
    finally:
        asyncio.run(engine.dispose())


def test_zip_package_decodes_gbk_chinese_filenames_and_font_mime(tmp_path: Path, monkeypatch):
    """兼容 Windows 中文 GB18030 编码 .zip（无 UTF-8 标志位）与字体/WASM MIME。"""
    monkeypatch.setattr(settings, "UPLOAD_FOLDER", str(tmp_path))

    mappings = [
        ("aaaaaa/bbbbbb.html", "课件包/学生端.html", b"<h1>Student</h1>"),
        ("aaaaaa/cccccc.html", "课件包/教师端.html", b"<h1>Teacher</h1>"),
        ("aaaaaa/font.woff2", "课件包/font.woff2", b"wOF2mock"),
    ]
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_STORED) as zf:
        for ascii_name, _, data in mappings:
            zf.writestr(ascii_name, data)

    raw_bytes = buf.getvalue()
    for ascii_name, cn_name, _ in mappings:
        gb_bytes = cn_name.encode("gb18030")
        assert len(gb_bytes) == len(ascii_name.encode("ascii"))
        raw_bytes = raw_bytes.replace(ascii_name.encode("ascii"), gb_bytes)

    res = pkg_svc.extract_zip_package("gbk_demo", 1, raw_bytes)
    assert res.student_entry == "学生端.html"
    assert res.teacher_entry == "教师端.html"
    font_path, font_mime = pkg_svc.resolve_hosted_file("gbk_demo", 1, "font.woff2")
    assert font_path.is_file()
    assert font_mime == "font/woff2"
