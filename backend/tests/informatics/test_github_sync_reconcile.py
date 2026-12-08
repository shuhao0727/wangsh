"""GitHub 同步对账与 Typst 统一回收隔离测试"""
import asyncio
import base64
import os
import time
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from sqlalchemy import event, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.ext.compiler import compiles

from app.models.core.user import User
from app.models.informatics.github_sync_run import InformaticsGithubSyncRun
from app.models.informatics.github_sync_setting import InformaticsGithubSyncSetting
from app.models.informatics.github_sync_source import InformaticsGithubSyncSource
from app.models.informatics.typst_asset import TypstAsset
from app.models.informatics.typst_note import TypstNote
from app.models.informatics.typst_style import TypstStyle
from fastapi import HTTPException

from app.api.endpoints.informatics import github_sync as github_sync_api
from app.schemas.informatics.github_sync import (
    GithubSyncRunItem,
    GithubSyncTaskStatusResponse,
    GithubSyncTriggerRequest,
)
from app.services.informatics import github_sync, github_sync_atomic, typst_maintenance, typst_notes
from app.tasks import informatics_sync
from app.utils.typst_pdf_storage import abs_pdf_path, pdf_rel_path, write_pdf_bytes


@compiles(JSONB, "sqlite")
def _compile_jsonb_sqlite(_type, _compiler, **_kw):
    return "JSON"


class FakeGitHubClient:
    def __init__(self, files: dict[str, bytes], *, truncated: bool = False):
        self.files = dict(files)
        self.truncated = truncated
        self.calls: list[tuple[str, str]] = []

    def set_files(self, files: dict[str, bytes], *, truncated: bool = False) -> None:
        self.files = dict(files)
        self.truncated = truncated

    async def get(self, url: str, params=None, headers=None):
        self.calls.append(("GET", url))
        blobs = {github_sync._git_blob_sha(data): data for data in self.files.values()}
        if "/git/trees/" in url:
            tree = [
                {"path": path, "type": "blob", "sha": github_sync._git_blob_sha(data)}
                for path, data in sorted(self.files.items())
            ]
            return SimpleNamespace(
                status_code=200,
                json=lambda: {"tree": tree, "truncated": self.truncated},
            )
        if "/git/blobs/" in url:
            sha = url.rsplit("/", 1)[-1]
            raw = blobs[sha]
            encoded = base64.b64encode(raw).decode("ascii")
            return SimpleNamespace(
                status_code=200,
                json=lambda: {"encoding": "base64", "content": encoded},
            )
        raise AssertionError(f"unexpected URL: {url}")


@asynccontextmanager
async def isolated_db():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")

    @event.listens_for(engine.sync_engine, "connect")
    def _enable_fk(connection, _):
        connection.execute("PRAGMA foreign_keys=ON")

    tables = [
        User.__table__,
        TypstStyle.__table__,
        TypstNote.__table__,
        TypstAsset.__table__,
        InformaticsGithubSyncSetting.__table__,
        InformaticsGithubSyncSource.__table__,
        InformaticsGithubSyncRun.__table__,
    ]
    async with engine.begin() as conn:
        for table in tables:
            await conn.run_sync(table.create, checkfirst=True)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    try:
        yield factory
    finally:
        await engine.dispose()


def _install_fake_env(monkeypatch, tmp_path, client: FakeGitHubClient):
    monkeypatch.setattr(typst_notes.settings, "TYPST_PDF_STORAGE_DIR", str(tmp_path))
    monkeypatch.setattr(typst_notes.settings, "TYPST_STORE_PDF_IN_DB", False)
    monkeypatch.setattr(github_sync.settings, "GITHUB_SYNC_TOKEN", "ghp_test_token")
    monkeypatch.setattr(github_sync, "get_http_client", lambda: client)

    store: dict[str, str] = {}

    class FakeRedis:
        async def get(self, key: str):
            return store.get(key)

        async def set(self, key: str, value: str, ex=None, nx: bool = False):
            if nx and key in store:
                return False
            store[key] = str(value)
            return True

        async def delete(self, key: str):
            store.pop(key, None)

        async def lpush(self, *_a, **_kw):
            return 1

        async def ltrim(self, *_a, **_kw):
            return True

    fake_redis = FakeRedis()

    async def _get_client():
        return fake_redis

    async def _delete(key: str):
        store.pop(key, None)

    async def _increment(_key: str):
        return 1

    monkeypatch.setattr(github_sync.cache, "get_client", _get_client)
    monkeypatch.setattr(github_sync.cache, "delete", _delete)
    monkeypatch.setattr(typst_maintenance.cache, "get_client", _get_client)
    monkeypatch.setattr(typst_notes.cache, "get_client", _get_client)
    monkeypatch.setattr(typst_notes.cache, "increment", _increment)
    monkeypatch.setattr(typst_maintenance, "_compile_env_fingerprint", lambda: "typst-0.12-fonts-v1")

    def _fake_compile(entry_path: str, files: dict, assets, style_text: str) -> bytes:
        asset_sig = ",".join(f"{a.path}:{a.sha256}" for a in assets)
        body = f"%PDF-1.4|{entry_path}|{files.get(entry_path, '')}|{style_text}|{asset_sig}"
        return body.encode("utf-8")

    monkeypatch.setattr(typst_notes, "_compile_typst_project_to_pdf_bytes", _fake_compile)
    return store


def test_reconcile_create_image_update_rename_and_hard_delete(monkeypatch, tmp_path):
    async def scenario():
        client = FakeGitHubClient(
            {
                "style/my_style.typ": b"// style v1\n",
                "chapters/1-intro/1.1-basic.typ": b'= Basic\n#image("../../image/pic.png")\n',
                "chapters/1-intro/1.2-extra.typ": b"= Extra\nHello\n",
                "image/pic.png": b"PNG_V1",
            }
        )
        _install_fake_env(monkeypatch, tmp_path, client)

        async with isolated_db() as factory:
            async with factory() as db:
                run1 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert (run1.created_count, run1.updated_count, run1.deleted_count) == (2, 0, 0)
                notes = (await db.execute(select(TypstNote).order_by(TypstNote.title))).scalars().all()
                assert [n.title for n in notes] == ["1.1-basic", "1.2-extra"]
                basic_id = int(notes[0].id)
                extra_id = int(notes[1].id)
                first_hash = notes[0].compiled_hash
                assert first_hash

                # 1) 只换图片、正文未变：应更新资源并重编 PDF
                client.set_files(
                    {
                        "style/my_style.typ": b"// style v1\n",
                        "chapters/1-intro/1.1-basic.typ": b'= Basic\n#image("../../image/pic.png")\n',
                        "chapters/1-intro/1.2-extra.typ": b"= Extra\nHello\n",
                        "image/pic.png": b"PNG_V2",
                    }
                )
                run2 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert (run2.created_count, run2.updated_count, run2.skipped_count) == (0, 1, 1)
                await db.refresh(notes[0])
                assert notes[0].compiled_hash != first_hash

                # 2) 只改文件名（正文 SHA 相同）应沿用原笔记 ID；同时删掉 1.2-extra（共 2 篇删 1 篇，未超半数）
                client.set_files(
                    {
                        "style/my_style.typ": b"// style v1\n",
                        "chapters/1-intro/1.1-renamed.typ": b'= Basic\n#image("../../image/pic.png")\n',
                        "image/pic.png": b"PNG_V2",
                    }
                )
                run3 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run3.error_summary is None
                assert (run3.created_count, run3.updated_count, run3.deleted_count) == (0, 1, 1)
                remaining = (await db.execute(select(TypstNote))).scalars().all()
                assert [int(n.id) for n in remaining] == [basic_id]
                assert remaining[0].title == "1.1-renamed"
                assert await db.get(TypstNote, extra_id) is None
                sources = (await db.execute(select(InformaticsGithubSyncSource))).scalars().all()
                assert [(int(s.note_id), s.source_path) for s in sources] == [
                    (basic_id, "chapters/1-intro/1.1-renamed.typ")
                ]
                assert all(method == "GET" for method, _ in client.calls)

    asyncio.run(scenario())


def test_local_edit_and_local_delete_are_preserved_and_retention_respects_blocked_notes(monkeypatch, tmp_path):
    async def scenario():
        client = FakeGitHubClient(
            {
                "chapters/a.typ": b"= A\n",
                "chapters/b.typ": b"= B\n",
                "chapters/c.typ": b"= C\n",
            }
        )
        _install_fake_env(monkeypatch, tmp_path, client)

        async with isolated_db() as factory:
            async with factory() as db:
                await github_sync.run_github_sync(db, trigger_type="manual")
                notes = {
                    n.title: n
                    for n in (await db.execute(select(TypstNote))).scalars().all()
                }

                # 后台列表只切换 c 的发布开关（不改标题/分类/正文）-> 仍保持同步关联
                await typst_notes.update_note(
                    db,
                    notes["c"],
                    title=notes["c"].title,
                    category_path=notes["c"].category_path,
                    published=False,
                )
                # 后台编辑 a -> 转为手工笔记（is_active=False）
                await typst_notes.update_note(db, notes["a"], content_typst="= HandEdited\n")
                # 后台删除 b -> 本地屏蔽（is_deleted=True, is_active=False）
                await typst_notes.delete_note(db, notes["b"])
                # 新建手工笔记并软删除，且超过 3 天
                manual = await typst_notes.create_note(db, title="manual", content_typst="= M\n", created_by_id=None)
                await typst_notes.delete_note(db, manual)
                expired_ts = datetime.now(timezone.utc) - timedelta(days=4)
                notes["b"].updated_at = expired_ts
                manual.updated_at = expired_ts
                await db.commit()

                # GitHub 上修改 a/b、并且后来把 a 从 GitHub 移走（如《优先队列》）
                client.set_files(
                    {
                        "chapters/b.typ": b"= B remote changed\n",
                        "chapters/c.typ": b"= C\n",
                    }
                )
                run = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run.error_summary is None
                assert run.deleted_count == 0

                a_after = await db.get(TypstNote, notes["a"].id)
                b_after = await db.get(TypstNote, notes["b"].id)
                manual_after = await db.get(TypstNote, manual.id)
                assert a_after is not None and not a_after.is_deleted
                assert a_after.content_typst == "= HandEdited\n"
                # a 在 GitHub 删除后，由于已转手工，同步关联被解除而笔记保留
                a_src = (
                    await db.execute(
                        select(InformaticsGithubSyncSource).where(
                            InformaticsGithubSyncSource.note_id == notes["a"].id
                        )
                    )
                ).scalar_one_or_none()
                assert a_src is None
                # b 是本地屏蔽的同步笔记，超过 3 天也不会被回收，且不会被 GitHub 重新建回
                assert b_after is not None and b_after.is_deleted
                # 手写软删除笔记超过 3 天后被彻底清除
                assert manual_after is None

    asyncio.run(scenario())


def test_mass_delete_guard_and_unified_cleanup(monkeypatch, tmp_path):
    async def scenario():
        client = FakeGitHubClient(
            {
                "chapters/1.typ": b"= 1\n",
                "chapters/2.typ": b"= 2\n",
                "chapters/3.typ": b"= 3\n",
            }
        )
        _install_fake_env(monkeypatch, tmp_path, client)

        async with isolated_db() as factory:
            async with factory() as db:
                await github_sync.run_github_sync(db, trigger_type="manual")

                # 1) 截断的 tree 在删除前报错停止
                client.set_files({"chapters/1.typ": b"= 1\n"}, truncated=True)
                with pytest.raises(RuntimeError, match="文件列表不完整"):
                    await github_sync.run_github_sync(db, trigger_type="manual")
                assert len((await db.execute(select(TypstNote))).scalars().all()) == 3

                # 2) 一次删除 2/3（超过半数）默认拦截，确认后放行
                client.set_files({"chapters/1.typ": b"= 1\n"}, truncated=False)
                with pytest.raises(github_sync_atomic.MassDeleteConfirmationRequiredError, match="超过半数") as exc_guard:
                    await github_sync.run_github_sync(db, trigger_type="manual")
                guard_token = exc_guard.value.confirm_delete_token
                assert guard_token and len(guard_token) == 64
                assert len((await db.execute(select(TypstNote))).scalars().all()) == 3

                # 制造 >10 分钟孤儿 PDF、<10 分钟编译中 PDF、空目录与超量运行历史
                old_orphan_rel = pdf_rel_path(999, "a" * 64)
                young_orphan_rel = pdf_rel_path(998, "b" * 64)
                write_pdf_bytes(str(tmp_path), old_orphan_rel, b"%PDF-old")
                write_pdf_bytes(str(tmp_path), young_orphan_rel, b"%PDF-young")
                old_abs = abs_pdf_path(str(tmp_path), old_orphan_rel)
                young_abs = abs_pdf_path(str(tmp_path), young_orphan_rel)
                stale_time = time.time() - 1200
                os.utime(old_abs, (stale_time, stale_time))
                empty_dir = tmp_path / "empty_sub"
                empty_dir.mkdir(parents=True, exist_ok=True)
                for _ in range(105):
                    db.add(
                        InformaticsGithubSyncRun(
                            trigger_type="schedule",
                            status="success",
                            repo_owner="o",
                            repo_name="r",
                            branch="main",
                        )
                    )
                await db.commit()

                # 仅传布尔 allow_mass_delete=True、仅传路径不带令牌或清单不匹配时仍被拦截
                with pytest.raises(RuntimeError, match="待删清单"):
                    await github_sync.run_github_sync(db, trigger_type="manual", allow_mass_delete=True)
                with pytest.raises(RuntimeError, match="待删清单"):
                    await github_sync.run_github_sync(
                        db,
                        trigger_type="manual",
                        allow_mass_delete=True,
                        confirm_delete_paths=["chapters/2.typ", "chapters/3.typ"],
                    )
                with pytest.raises(RuntimeError, match="待删清单"):
                    await github_sync.run_github_sync(
                        db,
                        trigger_type="manual",
                        allow_mass_delete=True,
                        confirm_delete_paths=["chapters/2.typ"],
                        confirm_delete_token=guard_token,
                    )

                # 模拟 Typst 版本/字体指纹升级 -> 绑定精确待删清单与确认令牌后放行并自动触发重编
                monkeypatch.setattr(typst_maintenance, "_compile_env_fingerprint", lambda: "typst-0.13-fonts-v2")
                run_ok = await github_sync.run_github_sync(
                    db,
                    trigger_type="manual",
                    allow_mass_delete=True,
                    confirm_delete_paths=["chapters/2.typ", "chapters/3.typ"],
                    confirm_delete_token=guard_token,
                )
                assert run_ok.error_summary is None
                assert run_ok.deleted_count == 2
                assert not os.path.exists(old_abs)
                assert os.path.exists(young_abs)
                assert not empty_dir.exists()
                total_runs = len((await db.execute(select(InformaticsGithubSyncRun))).scalars().all())
                assert total_runs <= typst_maintenance.SYNC_RUNS_KEPT

                # 3) 定时门控：未开启或未到间隔时跳过 GitHub 请求
                setting = await github_sync.get_or_create_sync_settings(db)
                setting.enabled = True
                setting.interval_hours = 48
                await db.commit()
                assert await informatics_sync._schedule_gate(db) == "not_due"
                setting.enabled = False
                await db.commit()
                assert await informatics_sync._schedule_gate(db) == "disabled"

    asyncio.run(scenario())


def test_local_block_persists_across_upstream_remove_and_restore(monkeypatch, tmp_path):
    """三轮同步复验：本地屏蔽的笔记在上游撤下后再恢复，不会以新 ID 重新公开"""
    async def scenario():
        client = FakeGitHubClient({"chapters/a.typ": b"= A\n", "chapters/b.typ": b"= B\n"})
        _install_fake_env(monkeypatch, tmp_path, client)
        async with isolated_db() as factory:
            async with factory() as db:
                await github_sync.run_github_sync(db, trigger_type="manual")
                notes = {n.title: n for n in (await db.execute(select(TypstNote))).scalars().all()}
                b_id = int(notes["b"].id)
                await typst_notes.delete_note(db, notes["b"])

                # 第 2 轮：上游暂时撤下 chapters/b.typ -> 不得硬删本地屏蔽记录
                client.set_files({"chapters/a.typ": b"= A\n"})
                run2 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run2.status == "success"
                assert run2.deleted_count == 0
                b_mid = await db.get(TypstNote, b_id)
                assert b_mid is not None and b_mid.is_deleted is True

                # 第 3 轮：上游恢复 chapters/b.typ -> 保持本地屏蔽，不以新 ID 重新发布
                client.set_files({"chapters/a.typ": b"= A\n", "chapters/b.typ": b"= B restored\n"})
                run3 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run3.status == "success"
                assert run3.created_count == 0
                all_notes = (await db.execute(select(TypstNote))).scalars().all()
                assert len(all_notes) == 2
                active_notes = [n for n in all_notes if not n.is_deleted]
                assert [n.title for n in active_notes] == ["a"]

    asyncio.run(scenario())


def test_failed_compile_preserves_old_readable_pdf_and_marks_run_failed(monkeypatch, tmp_path):
    """新稿编译失败时保留原有可读 PDF 与正文，不被维护任务回收，且运行状态如实记为 failed"""
    async def scenario():
        client = FakeGitHubClient({"chapters/a.typ": b"= Good v1\n"})
        _install_fake_env(monkeypatch, tmp_path, client)
        orig_compile = typst_notes._compile_typst_project_to_pdf_bytes

        def _flaky_compile(entry_path: str, files: dict, assets, style_text: str) -> bytes:
            if "BROKEN_SYNTAX" in str(files.get(entry_path, "")):
                raise RuntimeError("typst syntax error: unexpected token")
            return orig_compile(entry_path, files, assets, style_text)

        monkeypatch.setattr(typst_notes, "_compile_typst_project_to_pdf_bytes", _flaky_compile)

        async with isolated_db() as factory:
            async with factory() as db:
                run1 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run1.status == "success"
                note = (await db.execute(select(TypstNote))).scalar_one()
                old_pdf_path = note.compiled_pdf_path
                old_hash = note.compiled_hash
                old_content = note.content_typst
                assert old_pdf_path is not None
                old_abs = abs_pdf_path(str(tmp_path), old_pdf_path)
                assert os.path.exists(old_abs)

                # 上游提交无法编译的新稿
                client.set_files({"chapters/a.typ": b"= BROKEN_SYNTAX\n"})
                run2 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run2.status == "failed"
                assert run2.error_summary and "编译失败" in run2.error_summary

                await db.refresh(note)
                assert note.content_typst == old_content
                assert note.compiled_hash == old_hash
                assert note.compiled_pdf_path == old_pdf_path
                assert os.path.exists(old_abs)
                cached_pdf = await typst_notes.get_cached_note_pdf(db, note)
                assert cached_pdf is not None and b"Good v1" in cached_pdf

    asyncio.run(scenario())


def test_mass_delete_guard_triggers_on_1_of_1_and_rejects_stale_manifest(monkeypatch, tmp_path):
    """仅剩 1 篇时删除 1/1 必须触发门禁；且上游变化导致清单漂移时拒绝执行"""
    async def scenario():
        client = FakeGitHubClient({"chapters/only.typ": b"= Only\n"})
        _install_fake_env(monkeypatch, tmp_path, client)
        async with isolated_db() as factory:
            async with factory() as db:
                await github_sync.run_github_sync(db, trigger_type="manual")

                # 上游清空唯一一篇（1/1 删除）-> 必须触发门禁
                client.set_files({})
                with pytest.raises(github_sync_atomic.MassDeleteConfirmationRequiredError, match="1/1") as exc_only:
                    await github_sync.run_github_sync(db, trigger_type="manual")
                only_token = exc_only.value.confirm_delete_token
                assert only_token and len(only_token) == 64
                with pytest.raises(RuntimeError, match="待删清单"):
                    await github_sync.run_github_sync(db, trigger_type="manual", allow_mass_delete=True)
                with pytest.raises(RuntimeError, match="待删清单"):
                    await github_sync.run_github_sync(
                        db,
                        trigger_type="manual",
                        allow_mass_delete=True,
                        confirm_delete_paths=["chapters/only.typ"],
                    )
                assert len((await db.execute(select(TypstNote))).scalars().all()) == 1

                # 精确确认 1/1 清单与确认令牌后才允许删除
                run_del = await github_sync.run_github_sync(
                    db,
                    trigger_type="manual",
                    allow_mass_delete=True,
                    confirm_delete_paths=["chapters/only.typ"],
                    confirm_delete_token=only_token,
                )
                assert run_del.status == "success"
                assert run_del.deleted_count == 1
                assert len((await db.execute(select(TypstNote))).scalars().all()) == 0

    asyncio.run(scenario())


def test_confirm_manifest_rejects_drift_even_when_ratio_drops_below_half(monkeypatch, tmp_path):
    """复现并验证：确认删 B/C 后上游恢复 B/C 改删 A（1/3），即使比例未超半数也必须拒绝删错 A"""
    async def scenario():
        client = FakeGitHubClient(
            {
                "chapters/a.typ": b"= A\n",
                "chapters/b.typ": b"= B\n",
                "chapters/c.typ": b"= C\n",
            }
        )
        _install_fake_env(monkeypatch, tmp_path, client)
        async with isolated_db() as factory:
            async with factory() as db:
                await github_sync.run_github_sync(db, trigger_type="manual")

                # 上游临时删 B/C -> 触发 2/3 拦截，待删清单为 [b, c]
                client.set_files({"chapters/a.typ": b"= A\n"})
                with pytest.raises(RuntimeError, match="待删清单"):
                    await github_sync.run_github_sync(db, trigger_type="manual")

                # 用户准备确认删 [b, c] 前，上游恢复 B/C 并改删 A（比例变为 1/3）
                client.set_files({"chapters/b.typ": b"= B\n", "chapters/c.typ": b"= C\n"})
                with pytest.raises(RuntimeError, match="待删清单已发生变化"):
                    await github_sync.run_github_sync(
                        db,
                        trigger_type="manual",
                        allow_mass_delete=True,
                        confirm_delete_paths=["chapters/b.typ", "chapters/c.typ"],
                    )
                titles = sorted(n.title for n in (await db.execute(select(TypstNote))).scalars().all())
                assert titles == ["a", "b", "c"]

    asyncio.run(scenario())


def test_pdf_disk_write_failure_after_image_change_keeps_old_pdf_readable(monkeypatch, tmp_path):
    """复现并验证：图片变更且新 PDF 写盘失败时，不提前提交新图片，旧 PDF 与哈希一致且公开读取仍可用"""
    from app.services.informatics import github_sync_atomic

    async def scenario():
        client = FakeGitHubClient(
            {
                "chapters/a.typ": b'= A\n#image("../image/pic.png")\n',
                "image/pic.png": b"IMG_V1",
            }
        )
        _install_fake_env(monkeypatch, tmp_path, client)
        async with isolated_db() as factory:
            async with factory() as db:
                run1 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run1.status == "success"
                note = (await db.execute(select(TypstNote))).scalar_one()
                old_pdf = await typst_notes.get_cached_note_pdf(db, note)
                assert old_pdf is not None
                old_hash = note.compiled_hash
                old_pdf_path = note.compiled_pdf_path

                # 上游换图且模拟新 PDF 写盘报错
                client.set_files(
                    {
                        "chapters/a.typ": b'= A\n#image("../image/pic.png")\n',
                        "image/pic.png": b"IMG_V2_NEW",
                    }
                )

                def _fail_write(*_args, **_kwargs):
                    raise OSError("simulated disk full")

                monkeypatch.setattr(github_sync_atomic, "write_pdf_bytes", _fail_write)
                run2 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run2.status == "failed"
                assert run2.error_summary and "落盘失败" in run2.error_summary

                # 校验旧 PDF 仍可读、旧图片未提前提交、哈希完全匹配
                await db.refresh(note)
                assert note.compiled_hash == old_hash
                assert note.compiled_pdf_path == old_pdf_path
                assets = await typst_notes.list_assets(db=db, note_id=note.id)
                assert len(assets) == 1 and assets[0].content == b"IMG_V1"
                still_readable = await typst_notes.get_cached_note_pdf(db, note)
                assert still_readable == old_pdf

    asyncio.run(scenario())


def test_mid_sync_local_edit_survives_pending_hard_delete(monkeypatch, tmp_path):
    """复现并验证：待删清单生成后、同步执行硬删前本地编辑并停用同步来源，不得硬删该笔记"""
    async def scenario():
        client = FakeGitHubClient(
            {
                "chapters/a.typ": b"= A v1\n",
                "chapters/b.typ": b"= B v1\n",
                "chapters/c.typ": b"= C v1\n",
            }
        )
        _install_fake_env(monkeypatch, tmp_path, client)
        db_file = tmp_path / "mid_sync.db"
        engine = create_async_engine(f"sqlite+aiosqlite:///{db_file}")

        @event.listens_for(engine.sync_engine, "connect")
        def _enable_fk(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")

        tables = [
            User.__table__,
            TypstStyle.__table__,
            TypstNote.__table__,
            TypstAsset.__table__,
            InformaticsGithubSyncSetting.__table__,
            InformaticsGithubSyncSource.__table__,
            InformaticsGithubSyncRun.__table__,
        ]
        async with engine.begin() as conn:
            for table in tables:
                await conn.run_sync(table.create, checkfirst=True)
        factory = async_sessionmaker(engine, expire_on_commit=False)

        try:
            async with factory() as db:
                run1 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run1.status == "success"
                note_b = (await db.execute(select(TypstNote).where(TypstNote.title == "b"))).scalar_one()
                note_b_id = int(note_b.id)

            # 第二次同步：上游删掉 b.typ 并更新 a.typ（1/3 不触发批量删除门禁）
            client.set_files(
                {
                    "chapters/a.typ": b"= A v2\n",
                    "chapters/c.typ": b"= C v1\n",
                }
            )
            orig_fetch = github_sync._github_blob
            edited_mid_sync = False

            async def _fetch_with_mid_sync_edit(owner: str, repo: str, sha: str, token: str) -> bytes:
                nonlocal edited_mid_sync
                raw = await orig_fetch(owner, repo, sha, token)
                if not edited_mid_sync:
                    edited_mid_sync = True
                    async with factory() as db2:
                        live_b = await db2.get(TypstNote, note_b_id)
                        assert live_b is not None
                        await typst_notes.update_note(db2, live_b, content_typst="= Local Edit During Sync\n")
                        src_b = (
                            await db2.execute(
                                select(InformaticsGithubSyncSource).where(
                                    InformaticsGithubSyncSource.note_id == note_b_id
                                )
                            )
                        ).scalar_one()
                        assert src_b.is_active is False
                return raw

            monkeypatch.setattr(github_sync, "_github_blob", _fetch_with_mid_sync_edit)
            async with factory() as db:
                run2 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert edited_mid_sync is True
                assert run2.status == "success"
                assert run2.deleted_count == 0

            async with factory() as db_chk:
                survived = await db_chk.get(TypstNote, note_b_id)
                assert survived is not None
                assert survived.is_deleted is False
                assert survived.content_typst == "= Local Edit During Sync\n"
                leftover_src = (
                    await db_chk.execute(
                        select(InformaticsGithubSyncSource).where(
                            InformaticsGithubSyncSource.note_id == note_b_id
                        )
                    )
                ).scalar_one_or_none()
                assert leftover_src is None
        finally:
            await engine.dispose()

    asyncio.run(scenario())


def test_adding_shared_style_first_time_keeps_cached_pdf_readable(monkeypatch, tmp_path):
    """复现并验证：首次加入共享 style/my_style.typ 后候选编译与公开读取哈希完全一致，新 PDF 可读"""
    async def scenario():
        client = FakeGitHubClient(
            {
                "chapters/a.typ": b"= A\nHello\n",
            }
        )
        _install_fake_env(monkeypatch, tmp_path, client)
        async with isolated_db() as factory:
            async with factory() as db:
                run1 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run1.status == "success"
                note = (await db.execute(select(TypstNote))).scalar_one()
                pdf1 = await typst_notes.get_cached_note_pdf(db, note)
                assert pdf1 is not None

                # 上游首次加入共享样式 style/my_style.typ
                client.set_files(
                    {
                        "style/my_style.typ": b"// shared project style v1\n",
                        "chapters/a.typ": b"= A\nHello\n",
                    }
                )
                run2 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run2.status == "success"
                assert run2.updated_count == 1

                await db.refresh(note)
                expected_hash = await typst_notes.compute_note_compile_hash(db, note)
                assert note.compiled_hash == expected_hash
                pdf2 = await typst_notes.get_cached_note_pdf(db, note)
                assert pdf2 is not None and len(pdf2) > 0

    asyncio.run(scenario())


def test_removed_shared_style_switches_to_fallback_after_successful_compile(monkeypatch, tmp_path):
    async def scenario():
        path, local_path = "chapters/a.typ", "chapters/local.typ"
        style_path = github_sync.STYLE_PATH
        chapter = b"= A\n"
        local_chapter = b"= Local\n"
        client = FakeGitHubClient({path: chapter, local_path: local_chapter, style_path: b"// upstream style"})
        _install_fake_env(monkeypatch, tmp_path, client)
        original_compile = typst_notes._compile_typst_project_to_pdf_bytes
        fail = False

        def compile_with_style(entry, files, assets, style_text):
            style = files.get(style_path) or style_text
            if fail and style == "// fallback style":
                raise RuntimeError("temporary fallback compile failure")
            return original_compile(entry, files, assets, style)

        monkeypatch.setattr(typst_notes, "_compile_typst_project_to_pdf_bytes", compile_with_style)
        async with isolated_db() as factory, factory() as db:
            db.add(TypstStyle(key="my_style", content="// fallback style"))
            await db.commit()
            await github_sync.run_github_sync(db)
            note = await db.scalar(select(TypstNote).where(TypstNote.title == "a"))
            local = await db.scalar(select(TypstNote).where(TypstNote.title == "local"))
            local_files = {**local.files, style_path: "// hand-edited style"}
            await typst_notes.update_note(db, local, files=local_files)
            note_id, local_id = note.id, local.id
            original_pdf = await typst_notes.get_cached_note_pdf(db, note)
            assert b"// upstream style" in original_pdf

            client.set_files({path: chapter, local_path: local_chapter})
            preview = await github_sync.run_github_sync(db, dry_run=True)
            assert preview.updated_count == 1
            assert (await db.get(TypstNote, note_id)).files[style_path] == "// upstream style"

            fail = True
            broken = await github_sync.run_github_sync(db)
            assert broken.status == "failed"
            note = await db.get(TypstNote, note_id, populate_existing=True)
            assert note.files[style_path] == "// upstream style"
            assert await typst_notes.get_cached_note_pdf(db, note) == original_pdf

            fail = False
            result = await github_sync.run_github_sync(db)
            assert result.status == "success" and result.updated_count == 1
            note = await db.get(TypstNote, note_id, populate_existing=True)
            assert style_path not in note.files
            assert b"// fallback style" in await typst_notes.get_cached_note_pdf(db, note)
            assert (await db.get(TypstNote, local_id, populate_existing=True)).files == local_files

    asyncio.run(scenario())


def test_compile_env_fingerprint_is_not_advanced_until_recompile_succeeds(monkeypatch, tmp_path):
    async def scenario():
        client = FakeGitHubClient({"chapters/a.typ": b"= A\n"})
        store = _install_fake_env(monkeypatch, tmp_path, client)
        original_compile = typst_notes._compile_typst_project_to_pdf_bytes
        async with isolated_db() as factory, factory() as db:
            assert (await github_sync.run_github_sync(db)).status == "success"
            key = typst_maintenance.COMPILE_ENV_KEY
            old_env = store[key]
            note = await db.scalar(select(TypstNote))
            note_id = note.id
            old_pdf = await typst_notes.get_cached_note_pdf(db, note)
            assert old_pdf is not None

            def compile_fails(*_args):
                raise RuntimeError("temporary compiler interruption")

            monkeypatch.setattr(typst_maintenance, "_compile_env_fingerprint", lambda: "new-fonts")
            monkeypatch.setattr(typst_notes, "_compile_typst_project_to_pdf_bytes", compile_fails)
            failed = await github_sync.run_github_sync(db)
            assert failed.status == "failed"
            note = await db.get(TypstNote, note_id, populate_existing=True)
            assert await typst_notes.get_cached_note_pdf(db, note) == old_pdf
            assert store[key] == old_env

            monkeypatch.setattr(typst_notes, "_compile_typst_project_to_pdf_bytes", lambda *args: original_compile(*args) + b"|new-fonts")
            retried = await github_sync.run_github_sync(db)
            assert retried.status == "success"
            note = await db.get(TypstNote, note_id, populate_existing=True)
            assert await typst_notes.get_cached_note_pdf(db, note) == old_pdf + b"|new-fonts"
            assert store[key] == "new-fonts"

    asyncio.run(scenario())


def test_first_import_and_image_sync_preserve_detached_admin_asset(monkeypatch, tmp_path):
    """复现并验证：首次导入与图片同步期间管理员保存本地图片并解除同步关联，上游图片与编译不得覆盖本地附件"""
    async def scenario():
        client = FakeGitHubClient(
            {
                "chapters/1-intro/pic-note.typ": b'= Pic\n#image("../../image/pic.png")\n',
                "image/pic.png": b"UPSTREAM_IMG",
            }
        )
        _install_fake_env(monkeypatch, tmp_path, client)
        db_file = tmp_path / "img_race.db"
        engine = create_async_engine(f"sqlite+aiosqlite:///{db_file}")

        @event.listens_for(engine.sync_engine, "connect")
        def _enable_fk(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")

        tables = [
            User.__table__,
            TypstStyle.__table__,
            TypstNote.__table__,
            TypstAsset.__table__,
            InformaticsGithubSyncSetting.__table__,
            InformaticsGithubSyncSource.__table__,
            InformaticsGithubSyncRun.__table__,
        ]
        async with engine.begin() as conn:
            for table in tables:
                await conn.run_sync(table.create, checkfirst=True)
        factory = async_sessionmaker(engine, expire_on_commit=False)

        try:
            # 1. 首次导入时，在初始编译窗口管理员替换图片并解除同步关联 -> 管理员附件必须保留
            orig_compile = typst_notes._compile_typst_project_to_pdf_bytes
            detached_during_first = False

            def _compile_with_admin_asset_edit(entry_path: str, files: dict, assets, style_text: str) -> bytes:
                nonlocal detached_during_first
                out = orig_compile(entry_path, files, assets, style_text)
                if not detached_during_first:
                    detached_during_first = True
                return out

            monkeypatch.setattr(typst_notes, "_compile_typst_project_to_pdf_bytes", _compile_with_admin_asset_edit)
            orig_cand = typst_notes.compile_candidate_pdf

            async def _cand_with_admin_asset(db_sess, note_obj, **kw):
                res = await orig_cand(db_sess, note_obj, **kw)
                async with factory() as db2:
                    await typst_notes.upsert_asset(
                        db=db2,
                        note_id=int(note_obj.id),
                        path="image/pic.png",
                        mime="image/png",
                        content=b"ADMIN_LOCAL_IMG",
                        uploaded_by_id=None,
                        from_sync=False,
                    )
                return res

            from app.services.informatics import github_sync_atomic

            monkeypatch.setattr(github_sync_atomic, "compile_candidate_pdf", _cand_with_admin_asset)
            async with factory() as db:
                run1 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run1.status == "success"
                note = (await db.execute(select(TypstNote).where(TypstNote.title == "pic-note"))).scalar_one()
                assets = await typst_notes.list_assets(db=db, note_id=int(note.id))
                assert len(assets) == 1 and assets[0].content == b"ADMIN_LOCAL_IMG"
                src = (
                    await db.execute(
                        select(InformaticsGithubSyncSource).where(
                            InformaticsGithubSyncSource.note_id == int(note.id)
                        )
                    )
                ).scalar_one()
                assert src.is_active is False

            # 2. 直接调用 _sync_note_images：在下载上游图片期间管理员保存图片并解除关联 -> 上游不得覆盖本地附件
            async with factory() as db:
                n2 = await typst_notes.create_note(db=db, title="direct-img", content_typst="= D\n", created_by_id=None)
                db.add(
                    InformaticsGithubSyncSource(
                        repo_owner="wangsh",
                        repo_name="notes",
                        branch="main",
                        source_path="chapters/direct.typ",
                        source_sha="sha_direct",
                        note_id=int(n2.id),
                        is_active=True,
                    )
                )
                await db.commit()
                n2_id = int(n2.id)

            orig_blob = github_sync._github_blob

            async def _blob_with_admin_override(owner: str, repo: str, sha: str, token: str) -> bytes:
                data = await orig_blob(owner, repo, sha, token)
                async with factory() as db2:
                    await typst_notes.upsert_asset(
                        db=db2,
                        note_id=n2_id,
                        path="image/pic.png",
                        mime="image/png",
                        content=b"ADMIN_OVERRIDE_MID_BLOB",
                        uploaded_by_id=None,
                        from_sync=False,
                    )
                return data

            monkeypatch.setattr(github_sync, "_github_blob", _blob_with_admin_override)
            img_sha = github_sync._git_blob_sha(b"UPSTREAM_IMG")
            async with factory() as db:
                changed = await github_sync._sync_note_images(
                    db,
                    note_id=n2_id,
                    refs=["image/pic.png"],
                    tree={"image/pic.png": img_sha},
                    owner="wangsh",
                    repo="notes",
                    token="ghp_test_token",
                    uploaded_by_id=None,
                )
                assert changed is False
                assets2 = await typst_notes.list_assets(db=db, note_id=n2_id)
                assert len(assets2) == 1 and assets2[0].content == b"ADMIN_OVERRIDE_MID_BLOB"
        finally:
            await engine.dispose()

    asyncio.run(scenario())


def test_mid_sync_skip_on_first_note_does_not_cause_missing_greenlet_on_next_note(monkeypatch, tmp_path):
    """复现并验证：首篇已有笔记因同步中本地修改跳过后，下一篇笔记正常完成同步且不抛 MissingGreenlet"""
    async def scenario():
        client = FakeGitHubClient(
            {
                "chapters/a.typ": b"= A v1\n",
                "chapters/b.typ": b"= B v1\n",
            }
        )
        _install_fake_env(monkeypatch, tmp_path, client)
        db_file = tmp_path / "skip_next.db"
        engine = create_async_engine(f"sqlite+aiosqlite:///{db_file}")

        @event.listens_for(engine.sync_engine, "connect")
        def _enable_fk(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")

        tables = [
            User.__table__,
            TypstStyle.__table__,
            TypstNote.__table__,
            TypstAsset.__table__,
            InformaticsGithubSyncSetting.__table__,
            InformaticsGithubSyncSource.__table__,
            InformaticsGithubSyncRun.__table__,
        ]
        async with engine.begin() as conn:
            for table in tables:
                await conn.run_sync(table.create, checkfirst=True)
        factory = async_sessionmaker(engine, expire_on_commit=False)

        try:
            async with factory() as db:
                run1 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run1.status == "success"
                note_a = (await db.execute(select(TypstNote).where(TypstNote.title == "a"))).scalar_one()
                note_b = (await db.execute(select(TypstNote).where(TypstNote.title == "b"))).scalar_one()
                note_a_id, note_b_id = int(note_a.id), int(note_b.id)

            # 第二次同步同时更新 a.typ 与 b.typ；在同步 a.typ 期间管理员本地修改 a.typ 使其走跳过分支
            client.set_files(
                {
                    "chapters/a.typ": b"= A v2\n",
                    "chapters/b.typ": b"= B v2\n",
                }
            )
            orig_blob = github_sync._github_blob
            edited_a = False

            async def _blob_edit_a(owner: str, repo: str, sha: str, token: str) -> bytes:
                nonlocal edited_a
                raw = await orig_blob(owner, repo, sha, token)
                if not edited_a and raw == b"= A v2\n":
                    edited_a = True
                    async with factory() as db2:
                        live_a = await db2.get(TypstNote, note_a_id)
                        assert live_a is not None
                        await typst_notes.update_note(db2, live_a, content_typst="= Local Edit A\n")
                return raw

            monkeypatch.setattr(github_sync, "_github_blob", _blob_edit_a)
            async with factory() as db:
                run2 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert edited_a is True
                assert run2.status == "success"
                assert run2.skipped_count == 1
                assert run2.updated_count == 1

            async with factory() as db_chk:
                final_a = await db_chk.get(TypstNote, note_a_id)
                final_b = await db_chk.get(TypstNote, note_b_id)
                assert final_a is not None and final_a.content_typst == "= Local Edit A\n"
                assert final_b is not None and final_b.content_typst == "= B v2\n"
                pdf_b = await typst_notes.get_cached_note_pdf(db_chk, final_b)
                assert pdf_b is not None and len(pdf_b) > 0
        finally:
            await engine.dispose()

    asyncio.run(scenario())


def test_new1_redis_post_write_timeout_releases_redis_and_local_locks(monkeypatch, tmp_path):
    """NEW-1: Redis SET NX EX 写入成功后客户端超时降级为本地锁，释放时必须同时清理 Redis 锁（含 eval 降级与异主保护）。"""

    async def scenario():
        entered = asyncio.Event()
        release = asyncio.Event()
        store: dict[str, str | bytes] = {}
        eval_calls: list[tuple[str, str]] = []
        delete_calls: list[str] = []

        class PostWriteTimeoutRedis:
            def __init__(self, *, fail_eval: bool = False):
                self.fail_eval = fail_eval
                self.timeout_once = True

            async def set(self, key: str, value: str, ex=None, nx: bool = False):
                if nx and key in store:
                    return False
                # 模拟服务端已成功写入锁，但响应包在网络层超时
                store[key] = str(value)
                if self.timeout_once:
                    self.timeout_once = False
                    raise TimeoutError("redis read timed out after SET NX EX committed")
                return True

            async def eval(self, _script: str, _numkeys: int, key: str, token: str):
                eval_calls.append((key, token))
                if self.fail_eval:
                    raise RuntimeError("unknown command 'EVAL' {no_lua}")
                cur = store.get(key)
                if isinstance(cur, (bytes, bytearray)):
                    cur = cur.decode("utf-8", errors="ignore")
                if cur == token:
                    store.pop(key, None)
                    return 1
                return 0

            async def get(self, key: str):
                return store.get(key)

            async def delete(self, key: str):
                delete_calls.append(key)
                store.pop(key, None)
                return 1

            async def lpush(self, *_a, **_kw):
                return 1

            async def ltrim(self, *_a, **_kw):
                return True

        client = FakeGitHubClient({"chapters/a.typ": b"= A\n"})
        _install_fake_env(monkeypatch, tmp_path, client)
        orig_get = client.get

        async def _blocking_get(url: str, params=None, headers=None):
            if "/git/trees/" in url and not entered.is_set():
                entered.set()
                await release.wait()
            return await orig_get(url, params=params, headers=headers)

        monkeypatch.setattr(client, "get", _blocking_get)

        # 1) Lua 正常可用：SET 写后超时降级 local，期间阻止同进程并发，退出后 Redis 与本地锁均清理零泄漏
        redis_lua = PostWriteTimeoutRedis(fail_eval=False)

        async def _get_lua():
            return redis_lua

        monkeypatch.setattr(github_sync.cache, "get_client", _get_lua)
        monkeypatch.setattr(typst_maintenance.cache, "get_client", _get_lua)
        monkeypatch.setattr(typst_notes.cache, "get_client", _get_lua)

        async with isolated_db() as factory:
            async def _run_sync():
                async with factory() as db:
                    return await github_sync.run_github_sync(db, trigger_type="manual", dry_run=True)

            task = asyncio.create_task(_run_sync())
            await entered.wait()
            assert len(github_sync._LOCAL_SYNC_LOCKS) == 1
            lock_key, token = next(iter(github_sync._LOCAL_SYNC_LOCKS.items()))
            assert store.get(lock_key) == token

            # D1 同进程互斥仍然生效
            async with factory() as db_concurrent:
                with pytest.raises(RuntimeError, match="同步任务已在运行中"):
                    await github_sync.run_github_sync(db_concurrent, trigger_type="manual", dry_run=True)

            release.set()
            res = await task
            assert res.status == "success"
            assert lock_key not in github_sync._LOCAL_SYNC_LOCKS
            assert lock_key not in store
            assert eval_calls == [(lock_key, token)]

        # 2) local 释放时若 Lua 报错（含花括号异常消息），降级 GET+DELETE 清理自身 token 且绝不误删异主锁
        redis_no_lua = PostWriteTimeoutRedis(fail_eval=True)
        redis_no_lua.timeout_once = False

        async def _get_no_lua():
            return redis_no_lua

        monkeypatch.setattr(github_sync.cache, "get_client", _get_no_lua)
        delete_calls.clear()
        store[lock_key] = b"foreign-token"
        github_sync._LOCAL_SYNC_LOCKS[lock_key] = "foreign-token"
        await github_sync._release_lock(lock_key, mode="local", token="leaked-old-token")
        assert delete_calls == []
        assert store.get(lock_key) == b"foreign-token"
        assert github_sync._LOCAL_SYNC_LOCKS.get(lock_key) == "foreign-token"

        await github_sync._release_lock(lock_key, mode="local", token="foreign-token")
        assert delete_calls == [lock_key]
        assert lock_key not in store
        assert lock_key not in github_sync._LOCAL_SYNC_LOCKS

        # 3) 竞态保护：若 A 的 SET 写后超时期间 B 已持本地锁，A 返回失败前须清理自己写入 Redis 的 token 且不动 B 本地锁
        store.clear()
        github_sync._LOCAL_SYNC_LOCKS.clear()
        race_redis = PostWriteTimeoutRedis(fail_eval=False)

        async def _race_set(key: str, value: str, ex=None, nx: bool = False):
            store[key] = str(value)
            github_sync._LOCAL_SYNC_LOCKS[key] = "holder-b-token"
            raise TimeoutError("post-write timeout during local race")

        race_redis.set = _race_set

        async def _get_race():
            return race_redis

        monkeypatch.setattr(github_sync.cache, "get_client", _get_race)
        acquired, mode, tok = await github_sync._acquire_lock(lock_key)
        assert (acquired, mode, tok) == (False, "local", None)
        assert lock_key not in store
        assert github_sync._LOCAL_SYNC_LOCKS.get(lock_key) == "holder-b-token"
        github_sync._LOCAL_SYNC_LOCKS.clear()

    asyncio.run(scenario())


def test_new2_large_mass_delete_manifest_over_4000_chars_end_to_end(monkeypatch, tmp_path):
    """NEW-2: 150+ 待删路径（>6000 字符）不被 4000 字符截断破坏，结构化返回完整清单并可漂移复核与确认成功。"""

    async def scenario():
        total_files = 155
        all_files = {
            f"chapters/algo_unit/note_{idx:03d}_long_manifest_entry_path.typ": f"= Note {idx}\n".encode("utf-8")
            for idx in range(total_files)
        }
        client = FakeGitHubClient(all_files)
        _install_fake_env(monkeypatch, tmp_path, client)
        monkeypatch.setattr(github_sync_api.settings, "TYPST_COMPILE_USE_CELERY", False)

        async with isolated_db() as factory:
            async with factory() as db:
                run1 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run1.status == "success"
                assert run1.created_count == total_files

                # 1) 删除 150 篇（保留前 5 篇）-> 完整待删 JSON 远超 4000 字符
                kept_5 = {k: v for idx, (k, v) in enumerate(sorted(all_files.items())) if idx < 5}
                expected_150 = sorted(set(all_files.keys()) - set(kept_5.keys()))
                assert len(expected_150) == 150
                assert len(str(expected_150)) > 6000

                client.set_files(kept_5)
                with pytest.raises(HTTPException) as exc_initial:
                    await github_sync_api.post_trigger_sync(
                        GithubSyncTriggerRequest(),
                        db=db,
                        _={"id": 1},
                    )
                assert exc_initial.value.status_code == 400
                detail = exc_initial.value.detail
                assert isinstance(detail, dict)
                assert detail["reason"] == "mass_delete"
                assert detail["pending_delete_paths"] == expected_150
                assert isinstance(detail["confirm_delete_token"], str) and len(detail["confirm_delete_token"]) == 64
                assert "超过半数" in detail["message"]
                assert len(detail["message"]) <= 4000

                # 数据库 Text 列持久化完整未截断错误摘要，GET /runs 结构化返回 150 项且 error_summary 可读
                db_run = (
                    await db.execute(
                        select(InformaticsGithubSyncRun).order_by(InformaticsGithubSyncRun.id.desc()).limit(1)
                    )
                ).scalar_one()
                assert db_run.status == "failed"
                assert db_run.error_summary is not None and len(db_run.error_summary) > 6000
                assert github_sync_atomic.extract_pending_delete_paths(db_run.error_summary) == expected_150

                runs_out = await github_sync_api.get_runs(limit=5, db=db, _={"id": 1})
                latest_item = runs_out[0]
                assert latest_item.pending_delete_paths == expected_150
                assert latest_item.confirm_delete_token == detail["confirm_delete_token"]
                assert latest_item.error_summary is not None
                assert len(latest_item.error_summary) <= 4000
                assert "超过半数" in latest_item.error_summary
                assert "150" in latest_item.error_summary

                # Task status schema 同样完整水合大清单且保持可读 error
                task_status = GithubSyncTaskStatusResponse(
                    task_id="t-150",
                    state="FAILURE",
                    ready=True,
                    successful=False,
                    error=db_run.error_summary,
                )
                assert task_status.pending_delete_paths == expected_150
                assert task_status.confirm_delete_token == detail["confirm_delete_token"]
                assert task_status.error is not None and len(task_status.error) <= 4000

                # 2) 上游漂移再删 1 篇（151 篇），拿旧 150 项清单与旧令牌确认 -> 拒绝并返回最新完整 151 项清单与新令牌
                kept_4 = {k: v for idx, (k, v) in enumerate(sorted(all_files.items())) if idx < 4}
                expected_151 = sorted(set(all_files.keys()) - set(kept_4.keys()))
                client.set_files(kept_4)
                with pytest.raises(HTTPException) as exc_drift:
                    await github_sync_api.post_trigger_sync(
                        GithubSyncTriggerRequest(
                            allow_mass_delete=True,
                            confirm_delete_paths=latest_item.pending_delete_paths,
                            confirm_delete_token=latest_item.confirm_delete_token,
                        ),
                        db=db,
                        _={"id": 1},
                    )
                assert exc_drift.value.status_code == 400
                drift_detail = exc_drift.value.detail
                assert isinstance(drift_detail, dict)
                assert drift_detail["reason"] == "manifest_drift"
                assert drift_detail["pending_delete_paths"] == expected_151
                assert len(drift_detail["message"]) <= 4000

                assert drift_detail["confirm_delete_token"] != detail["confirm_delete_token"]
                runs_after_drift = await github_sync_api.get_runs(limit=5, db=db, _={"id": 1})
                assert runs_after_drift[0].pending_delete_paths == expected_151
                assert runs_after_drift[0].confirm_delete_token == drift_detail["confirm_delete_token"]
                assert "待删清单已发生变化" in (runs_after_drift[0].error_summary or "")

                # 3) 使用最新提取的 151 项完整清单与确认令牌确认 -> 同步成功，仅保留 4 篇
                run_ok = await github_sync_api.post_trigger_sync(
                    GithubSyncTriggerRequest(
                        allow_mass_delete=True,
                        confirm_delete_paths=runs_after_drift[0].pending_delete_paths,
                        confirm_delete_token=runs_after_drift[0].confirm_delete_token,
                    ),
                    db=db,
                    _={"id": 1},
                )
                assert run_ok.status == "success"
                assert run_ok.deleted_count == 151
                assert run_ok.pending_delete_paths is None
                remaining = (await db.execute(select(TypstNote))).scalars().all()
                assert len(remaining) == 4

                # 4) 小清单（<=4000 字符）同时保留原样 待删清单：[...] 与结构化 pending_delete_paths
                small_keep = {next(iter(sorted(kept_4.keys()))): kept_4[next(iter(sorted(kept_4.keys())))]}
                small_expected = sorted(set(kept_4.keys()) - set(small_keep.keys()))
                client.set_files(small_keep)
                with pytest.raises(HTTPException):
                    await github_sync_api.post_trigger_sync(
                        GithubSyncTriggerRequest(),
                        db=db,
                        _={"id": 1},
                    )
                small_run = (await github_sync_api.get_runs(limit=1, db=db, _={"id": 1}))[0]
                assert small_run.pending_delete_paths == small_expected
                assert small_run.error_summary is not None
                assert "待删清单：[" in small_run.error_summary
                validated_small = GithubSyncRunItem.model_validate(small_run.model_dump())
                assert validated_small.pending_delete_paths == small_expected

    asyncio.run(scenario())


def test_new5_metadata_only_rename_commits_atomically_and_rolls_back_together(monkeypatch, tmp_path):
    """NEW-5: 仅改名/改目录同步时，TypstNote 与 InformaticsGithubSyncSource 在单一事务内原子提交或整体回滚。"""

    async def scenario():
        client = FakeGitHubClient({"chapters/cat_old/old_title.typ": b"= Same Content\n"})
        _install_fake_env(monkeypatch, tmp_path, client)

        async with isolated_db() as factory:
            async with factory() as db:
                run1 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run1.status == "success"
                note = (await db.execute(select(TypstNote))).scalar_one()
                src = (await db.execute(select(InformaticsGithubSyncSource))).scalar_one()
                note_id, src_id = int(note.id), int(src.id)
                assert (note.title, note.category_path, src.source_path) == (
                    "old_title",
                    "cat_old",
                    "chapters/cat_old/old_title.typ",
                )

            # 1) 改名写事务已 flush 双表后提交失败：TypstNote 与 InformaticsGithubSyncSource 必须整体回滚，不得出现半提交状态
            client.set_files({"chapters/cat_new/new_title.typ": b"= Same Content\n"})
            async with factory() as db_fail:
                src_fail = await db_fail.get(InformaticsGithubSyncSource, src_id)
                note_fail = await db_fail.get(TypstNote, note_id)
                assert src_fail is not None and note_fail is not None
                orig_commit = db_fail.commit
                orig_flush = db_fail.flush
                flushed_dirty_types: list[set[type]] = []
                write_commit_attempts = 0

                async def _tracking_flush(*a, **kw):
                    flushed_dirty_types.append({type(obj) for obj in db_fail.dirty})
                    return await orig_flush(*a, **kw)

                async def _failing_write_commit():
                    nonlocal write_commit_attempts
                    # 放行 _end_clean_read_snapshot 的只读提交，仅在写事务提交时注入失败
                    if not flushed_dirty_types and not db_fail.dirty and not db_fail.new and not db_fail.deleted:
                        return await orig_commit()
                    write_commit_attempts += 1
                    raise RuntimeError("simulated commit failure during rename")

                monkeypatch.setattr(db_fail, "flush", _tracking_flush)
                monkeypatch.setattr(db_fail, "commit", _failing_write_commit)
                with pytest.raises(RuntimeError, match="simulated commit failure during rename"):
                    await github_sync_atomic.sync_existing_note_atomically(
                        db_fail,
                        note=note_fail,
                        source=src_fail,
                        path="chapters/cat_new/new_title.typ",
                        sha=src_fail.source_sha,
                        title="new_title",
                        category="cat_new",
                        style_text=None,
                        style_path=github_sync.STYLE_PATH,
                        image_prefix=github_sync.IMAGE_PREFIX,
                        tree={"chapters/cat_new/new_title.typ": src_fail.source_sha},
                        uploaded_by_id=None,
                        fetch_blob=lambda _s: asyncio.sleep(0, result=b""),
                        normalize_content=github_sync._normalize_imported_typst_content,
                        build_files=github_sync._build_note_files,
                        extract_refs=github_sync._extract_image_refs,
                        guess_mime=github_sync._guess_mime,
                        end_failed_compile=github_sync._end_failed_compile,
                    )
                # 证实同一写事务内同时 flush 了 TypstNote 与 InformaticsGithubSyncSource
                assert any(
                    TypstNote in s and InformaticsGithubSyncSource in s for s in flushed_dirty_types
                )
                assert write_commit_attempts == 1
                monkeypatch.setattr(db_fail, "flush", orig_flush)
                monkeypatch.setattr(db_fail, "commit", orig_commit)

            async with factory() as db_chk1:
                note_after_fail = await db_chk1.get(TypstNote, note_id)
                src_after_fail = await db_chk1.get(InformaticsGithubSyncSource, src_id)
                assert note_after_fail is not None and src_after_fail is not None
                assert (note_after_fail.title, note_after_fail.category_path, src_after_fail.source_path) == (
                    "old_title",
                    "cat_old",
                    "chapters/cat_old/old_title.typ",
                )

            # 2) 正常改名同步：写事务仅提交一次（单次 flush + 单次 write commit），双表原子更新
            async with factory() as db_ok:
                src_ok = await db_ok.get(InformaticsGithubSyncSource, src_id)
                note_ok = await db_ok.get(TypstNote, note_id)
                assert src_ok is not None and note_ok is not None
                orig_commit_ok = db_ok.commit
                orig_flush_ok = db_ok.flush
                ok_flushes = 0
                ok_write_commits = 0
                has_uncommitted_writes = False

                async def _counting_flush(*a, **kw):
                    nonlocal ok_flushes, has_uncommitted_writes
                    if db_ok.dirty or db_ok.new or db_ok.deleted:
                        ok_flushes += 1
                        has_uncommitted_writes = True
                    return await orig_flush_ok(*a, **kw)

                async def _counting_commit():
                    nonlocal ok_write_commits, has_uncommitted_writes
                    if has_uncommitted_writes or db_ok.dirty or db_ok.new or db_ok.deleted:
                        ok_write_commits += 1
                        has_uncommitted_writes = False
                    return await orig_commit_ok()

                monkeypatch.setattr(db_ok, "flush", _counting_flush)
                monkeypatch.setattr(db_ok, "commit", _counting_commit)
                outcome, err = await github_sync_atomic.sync_existing_note_atomically(
                    db_ok,
                    note=note_ok,
                    source=src_ok,
                    path="chapters/cat_new/new_title.typ",
                    sha=src_ok.source_sha,
                    title="new_title",
                    category="cat_new",
                    style_text=None,
                    style_path=github_sync.STYLE_PATH,
                    image_prefix=github_sync.IMAGE_PREFIX,
                    tree={"chapters/cat_new/new_title.typ": src_ok.source_sha},
                    uploaded_by_id=None,
                    fetch_blob=lambda _s: asyncio.sleep(0, result=b""),
                    normalize_content=github_sync._normalize_imported_typst_content,
                    build_files=github_sync._build_note_files,
                    extract_refs=github_sync._extract_image_refs,
                    guess_mime=github_sync._guess_mime,
                    end_failed_compile=github_sync._end_failed_compile,
                )
                assert (outcome, err) == ("updated", None)
                assert ok_flushes == 1
                assert ok_write_commits == 1

            async with factory() as db_chk2:
                note_final = await db_chk2.get(TypstNote, note_id)
                src_final = await db_chk2.get(InformaticsGithubSyncSource, src_id)
                assert note_final is not None and src_final is not None
                assert (note_final.title, note_final.category_path, src_final.source_path) == (
                    "new_title",
                    "cat_new",
                    "chapters/cat_new/new_title.typ",
                )

    asyncio.run(scenario())


def test_new6_dry_run_counts_image_only_updates_without_db_or_disk_writes(monkeypatch, tmp_path):
    """NEW-6: 正文 .typ 未变而仅引用图片发生修改/新增/清理时，dry_run 必须计入更新数且不写库不落盘。"""

    async def scenario():
        doc_body = b'= Doc\n#image("../../image/pic.png")\n#image("../../image/later.png")\n'
        client = FakeGitHubClient(
            {
                "chapters/unit/doc.typ": doc_body,
                "image/pic.png": b"IMG_V1",
            }
        )
        _install_fake_env(monkeypatch, tmp_path, client)

        async with isolated_db() as factory:
            async with factory() as db:
                run1 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run1.status == "success"
                note = (await db.execute(select(TypstNote))).scalar_one()
                note_id = int(note.id)
                orig_pdf_path = note.compiled_pdf_path
                assert orig_pdf_path
                pdf_snapshot_before = sorted(p.relative_to(tmp_path).as_posix() for p in tmp_path.rglob("*") if p.is_file())

                # 基线：无任何变动时 dry_run 记为 skipped=1, updated=0
                dry_clean = await github_sync.run_github_sync(db, trigger_type="manual", dry_run=True)
                assert (dry_clean.updated_count, dry_clean.skipped_count) == (0, 1)

                # 场景 A：仅修改 image/pic.png 字节，.typ 未变 -> dry_run 必须计入 updated=1 且不改 DB/磁盘
                client.set_files(
                    {
                        "chapters/unit/doc.typ": doc_body,
                        "image/pic.png": b"IMG_V2_CHANGED",
                    }
                )
                hook_payloads_a: list[dict] = []
                dry_mod = await github_sync.run_github_sync(
                    db, trigger_type="manual", dry_run=True, progress_hook=hook_payloads_a.append
                )
                assert (dry_mod.created_count, dry_mod.updated_count, dry_mod.skipped_count) == (0, 1, 0)
                assert hook_payloads_a[-1]["updated_paths"] == ["chapters/unit/doc.typ"]
                assets_a = await typst_notes.list_assets(db=db, note_id=note_id)
                assert len(assets_a) == 1 and assets_a[0].content == b"IMG_V1"
                assert sorted(p.relative_to(tmp_path).as_posix() for p in tmp_path.rglob("*") if p.is_file()) == pdf_snapshot_before

                # 场景 B：仅新增此前缺失的引用图片 image/later.png，.typ 与 pic.png 未变 -> dry_run 计入 updated=1
                client.set_files(
                    {
                        "chapters/unit/doc.typ": doc_body,
                        "image/pic.png": b"IMG_V1",
                        "image/later.png": b"IMG_NEW_ADDED",
                    }
                )
                dry_add = await github_sync.run_github_sync(db, trigger_type="manual", dry_run=True)
                assert (dry_add.updated_count, dry_add.skipped_count) == (1, 0)
                assets_b = await typst_notes.list_assets(db=db, note_id=note_id)
                assert [a.path for a in assets_b] == ["image/pic.png"]

                # 场景 C：存在已不再引用的旧图片资源（模拟待删图片），.typ 与 pic.png 未变 -> dry_run 计入 updated=1 且不删库
                client.set_files(
                    {
                        "chapters/unit/doc.typ": doc_body,
                        "image/pic.png": b"IMG_V1",
                    }
                )
                db.add(
                    TypstAsset(
                        note_id=note_id,
                        path="image/orphan_old.png",
                        mime="image/png",
                        content=b"OLD_IMG",
                        sha256="0" * 64,
                        size_bytes=7,
                    )
                )
                await db.commit()
                dry_del = await github_sync.run_github_sync(db, trigger_type="manual", dry_run=True)
                assert (dry_del.updated_count, dry_del.skipped_count) == (1, 0)
                assets_c = {a.path for a in await typst_notes.list_assets(db=db, note_id=note_id)}
                assert assets_c == {"image/pic.png", "image/orphan_old.png"}

    asyncio.run(scenario())


def test_new7_dry_run_performs_zero_db_writes_on_empty_or_duplicate_settings(monkeypatch, tmp_path):
    """NEW-7: dry_run=True 在配置表为空或存在重复行时必须严格只读，零 INSERT/UPDATE/DELETE/COMMIT。"""

    async def scenario():
        client = FakeGitHubClient({"chapters/intro/hello.typ": b"= Hello\n"})
        _install_fake_env(monkeypatch, tmp_path, client)

        engine = create_async_engine("sqlite+aiosqlite:///:memory:")

        @event.listens_for(engine.sync_engine, "connect")
        def _enable_fk(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")

        write_sql: list[str] = []

        @event.listens_for(engine.sync_engine, "before_cursor_execute")
        def _track_writes(_conn, _cursor, statement, _params, _context, _executemany):
            stmt = statement.lstrip().upper()
            if stmt.startswith(("INSERT", "UPDATE", "DELETE", "REPLACE")):
                write_sql.append(statement)

        tables = [
            User.__table__,
            TypstStyle.__table__,
            TypstNote.__table__,
            TypstAsset.__table__,
            InformaticsGithubSyncSetting.__table__,
            InformaticsGithubSyncSource.__table__,
            InformaticsGithubSyncRun.__table__,
        ]
        async with engine.begin() as conn:
            for table in tables:
                await conn.run_sync(table.create, checkfirst=True)
        factory = async_sessionmaker(engine, expire_on_commit=False)

        try:
            # 1) 完全空的配置表：dry_run=True 不插入默认行，不产生任何写 SQL
            write_sql.clear()
            async with factory() as db:
                dry1 = await github_sync.run_github_sync(db, trigger_type="manual", dry_run=True)
                assert dry1.status == "success"
                assert dry1.created_count == 1
                assert write_sql == []
                assert (await db.execute(select(InformaticsGithubSyncSetting))).scalars().all() == []
                assert (await db.execute(select(InformaticsGithubSyncRun))).scalars().all() == []

            # 2) 配置表存在重复行：dry_run=True 读取最新行且不删除重复行，零写 SQL
            async with factory() as db_seed:
                db_seed.add_all(
                    [
                        InformaticsGithubSyncSetting(
                            repo_url="https://github.com/old-owner/old-repo",
                            repo_owner="old-owner",
                            repo_name="old-repo",
                            branch="legacy",
                        ),
                        InformaticsGithubSyncSetting(
                            repo_url="https://github.com/new-owner/new-repo",
                            repo_owner="new-owner",
                            repo_name="new-repo",
                            branch="main",
                        ),
                    ]
                )
                await db_seed.commit()

            write_sql.clear()
            async with factory() as db2:
                dry2 = await github_sync.run_github_sync(db2, trigger_type="manual", dry_run=True)
                assert dry2.status == "success"
                assert (dry2.repo_owner, dry2.repo_name, dry2.branch) == ("new-owner", "new-repo", "main")
                assert write_sql == []
                remaining_settings = (
                    await db2.execute(select(InformaticsGithubSyncSetting).order_by(InformaticsGithubSyncSetting.id))
                ).scalars().all()
                assert len(remaining_settings) == 2
        finally:
            await engine.dispose()

    asyncio.run(scenario())


def test_mass_delete_error_survives_celery_json_exception_roundtrip():
    """Celery JSON 异常反序列化仅回传 (message,)，MassDeleteConfirmationRequiredError 必须无损还原完整待删清单。"""
    import json
    from app.celery_app import celery
    from app.services.informatics.github_sync_atomic import MassDeleteConfirmationRequiredError
    from app.schemas.informatics.github_sync import GithubSyncTaskStatusResponse

    paths = [f"chapters/unit_{i:03d}/note_{i:03d}_very_long_name_for_manifest.typ" for i in range(155)]
    token = "ab" * 32
    raw_msg = (
        f"本次同步将删除 {len(paths)}/{len(paths)} 篇同步笔记，超过半数，已停止。"
        f"确认令牌：{token}。"
        f"待删清单：{json.dumps(paths, ensure_ascii=False)}。请核对待删清单无误后再确认删除。"
    )
    err = MassDeleteConfirmationRequiredError(
        raw_msg, pending_delete_paths=paths, confirm_delete_token=token, drift=False
    )
    ser = celery.backend.prepare_exception(err, serializer="json")
    deser = celery.backend.exception_to_python(ser)

    assert isinstance(deser, MassDeleteConfirmationRequiredError)
    assert deser.pending_delete_paths == paths
    assert deser.confirm_delete_token == token
    assert str(deser) == raw_msg

    resp = GithubSyncTaskStatusResponse(
        task_id="celery-roundtrip-1",
        state="FAILURE",
        ready=True,
        successful=False,
        pending_delete_paths=deser.pending_delete_paths,
        confirm_delete_token=deser.confirm_delete_token,
        error=str(deser),
    )
    assert resp.pending_delete_paths == paths
    assert resp.confirm_delete_token == token
    assert resp.error is not None and len(resp.error) <= 4000
    assert "共 155 项" in resp.error
    assert f"确认令牌：{token}" in resp.error

def test_chapter_renumbering_chain_shift_insert_and_swap_preserve_note_ids(monkeypatch, tmp_path):
    """Bug 1: 章节重编号（链式平移、前插平移、互换、覆盖改名、dry-run 只读）保留全部原笔记 ID，0 硬删、0 唯一约束冲突。"""
    async def scenario():
        body_1 = b"= Chapter One\nBody 1\n"
        body_2 = b"= Chapter Two\nBody 2\n"
        body_new = b"= Chapter Zero\nNew Front\n"
        client = FakeGitHubClient(
            {
                "chapters/alg/01.typ": body_1,
                "chapters/alg/02.typ": body_2,
            }
        )
        _install_fake_env(monkeypatch, tmp_path, client)

        async with isolated_db() as factory:
            async with factory() as db:
                run0 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run0.status == "success"
                sources0 = {
                    s.source_path: int(s.note_id)
                    for s in (await db.execute(select(InformaticsGithubSyncSource))).scalars().all()
                }
                nid_1 = sources0["chapters/alg/01.typ"]
                nid_2 = sources0["chapters/alg/02.typ"]

                # 1) 链式平移：01 -> 02, 02 -> 03（先 dry_run 不改库，再正式执行）
                client.set_files(
                    {
                        "chapters/alg/02.typ": body_1,
                        "chapters/alg/03.typ": body_2,
                    }
                )
                dry_shift = await github_sync.run_github_sync(db, trigger_type="manual", dry_run=True)
                assert dry_shift.status == "success"
                assert dry_shift.deleted_count == 0
                assert dry_shift.created_count == 0
                assert dry_shift.updated_count == 2
                still_before = {
                    s.source_path: int(s.note_id)
                    for s in (await db.execute(select(InformaticsGithubSyncSource))).scalars().all()
                }
                assert still_before == {"chapters/alg/01.typ": nid_1, "chapters/alg/02.typ": nid_2}

                run_shift = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run_shift.status == "success"
                assert run_shift.deleted_count == 0
                assert run_shift.created_count == 0
                assert run_shift.updated_count == 2
                sources_shift = {
                    s.source_path: int(s.note_id)
                    for s in (await db.execute(select(InformaticsGithubSyncSource))).scalars().all()
                }
                assert sources_shift == {
                    "chapters/alg/02.typ": nid_1,
                    "chapters/alg/03.typ": nid_2,
                }
                note_1 = await db.get(TypstNote, nid_1)
                note_2 = await db.get(TypstNote, nid_2)
                assert note_1 is not None and note_1.title == "02"
                assert note_2 is not None and note_2.title == "03"

                # 2) 前插平移：新 01 = body_new，原 02(nid_1) -> 03，原 03(nid_2) -> 04
                client.set_files(
                    {
                        "chapters/alg/01.typ": body_new,
                        "chapters/alg/03.typ": body_1,
                        "chapters/alg/04.typ": body_2,
                    }
                )
                run_insert = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run_insert.status == "success"
                assert run_insert.deleted_count == 0
                assert run_insert.created_count == 1
                assert run_insert.updated_count == 2
                sources_insert = {
                    s.source_path: int(s.note_id)
                    for s in (await db.execute(select(InformaticsGithubSyncSource))).scalars().all()
                }
                assert sources_insert["chapters/alg/03.typ"] == nid_1
                assert sources_insert["chapters/alg/04.typ"] == nid_2
                nid_0 = sources_insert["chapters/alg/01.typ"]
                assert nid_0 not in {nid_1, nid_2}

                # 3) 互换：03(nid_1) <-> 04(nid_2)
                client.set_files(
                    {
                        "chapters/alg/01.typ": body_new,
                        "chapters/alg/03.typ": body_2,
                        "chapters/alg/04.typ": body_1,
                    }
                )
                run_swap = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run_swap.status == "success"
                assert run_swap.deleted_count == 0
                assert run_swap.created_count == 0
                assert run_swap.updated_count == 2
                sources_swap = {
                    s.source_path: int(s.note_id)
                    for s in (await db.execute(select(InformaticsGithubSyncSource))).scalars().all()
                }
                assert sources_swap == {
                    "chapters/alg/01.typ": nid_0,
                    "chapters/alg/03.typ": nid_2,
                    "chapters/alg/04.typ": nid_1,
                }

                # 4) 覆盖改名：删除 01(nid_0)，同时 03(nid_2) 改名为 01（04 不变）
                client.set_files(
                    {
                        "chapters/alg/01.typ": body_2,
                        "chapters/alg/04.typ": body_1,
                    }
                )
                run_overwrite = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run_overwrite.status == "success"
                assert run_overwrite.deleted_count == 1
                assert run_overwrite.created_count == 0
                assert run_overwrite.updated_count == 1
                sources_overwrite = {
                    s.source_path: int(s.note_id)
                    for s in (await db.execute(select(InformaticsGithubSyncSource))).scalars().all()
                }
                assert sources_overwrite == {
                    "chapters/alg/01.typ": nid_2,
                    "chapters/alg/04.typ": nid_1,
                }
                assert await db.get(TypstNote, nid_0) is None
                assert await db.get(TypstNote, nid_1) is not None
                assert await db.get(TypstNote, nid_2) is not None

    asyncio.run(scenario())


def test_chapter_renumbering_never_steals_locally_edited_inactive_path(monkeypatch, tmp_path):
    """Bug 1 边界：本地已手工编辑（失活）路径在重编号时绝不能被其他章节搬迁抢占。"""
    async def scenario():
        body_0 = b"= Chapter 0\nBody 0\n"
        body_1 = b"= Chapter 1\nBody 1\n"
        body_2 = b"= Chapter 2\nBody 2\n"
        body_9 = b"= Chapter 9\nBody 9\n"
        client = FakeGitHubClient(
            {
                "chapters/alg/00.typ": body_0,
                "chapters/alg/01.typ": body_1,
                "chapters/alg/02.typ": body_2,
                "chapters/alg/09.typ": body_9,
            }
        )
        _install_fake_env(monkeypatch, tmp_path, client)

        async with isolated_db() as factory:
            async with factory() as db:
                await github_sync.run_github_sync(db, trigger_type="manual")
                src_map = {
                    s.source_path: s
                    for s in (await db.execute(select(InformaticsGithubSyncSource))).scalars().all()
                }
                nid_1 = int(src_map["chapters/alg/01.typ"].note_id)
                nid_2 = int(src_map["chapters/alg/02.typ"].note_id)
                note_2 = await db.get(TypstNote, nid_2)
                assert note_2 is not None
                await typst_notes.update_note(db, note_2, title="老师手工版 02", from_sync=False)

                # 上游将 01 搬到 02，原 02 搬到 03（00 与 09 保持不变，删除比例 <=50%）
                client.set_files(
                    {
                        "chapters/alg/00.typ": body_0,
                        "chapters/alg/02.typ": body_1,
                        "chapters/alg/03.typ": body_2,
                        "chapters/alg/09.typ": body_9,
                    }
                )
                for dry_run in (True, False, False):
                    run_renum = await github_sync.run_github_sync(db, dry_run=dry_run)
                    assert run_renum.status == "success"
                    assert run_renum.deleted_count == 0
                    assert "chapters/alg/01.typ → chapters/alg/02.typ" in (run_renum.error_summary or "")
                    assert GithubSyncRunItem.model_validate(run_renum, from_attributes=True).pending_delete_paths is None
                    note_1 = await db.get(TypstNote, nid_1, populate_existing=True)
                    refreshed_note_2 = await db.get(TypstNote, nid_2, populate_existing=True)
                    assert note_1 is not None and note_1.content_typst == body_1.decode()
                    assert refreshed_note_2 is not None and refreshed_note_2.title == "老师手工版 02"
                    assert refreshed_note_2.content_typst == body_2.decode()

                client.set_files({
                    "chapters/alg/00.typ": body_0,
                    "chapters/alg/03.typ": body_2,
                    "chapters/alg/04.typ": body_1,
                    "chapters/alg/09.typ": body_9,
                })
                retry = await github_sync.run_github_sync(db)
                assert (retry.deleted_count, retry.updated_count) == (0, 1)
                by_path = {s.source_path: s.note_id for s in (await db.scalars(select(InformaticsGithubSyncSource))).all()}
                assert by_path["chapters/alg/04.typ"] == nid_1
                assert "chapters/alg/02.typ" not in by_path
                assert (await db.get(TypstNote, nid_2)).title == "老师手工版 02"

    asyncio.run(scenario())


def test_destination_edited_after_move_plan_keeps_original_path_and_note(monkeypatch, tmp_path):
    async def scenario():
        p1, p2, keep = "chapters/01.typ", "chapters/02.typ", "chapters/keep.typ"
        a, b, c = b"= One\n", b"= Two\n", b"= Keep\n"
        client = FakeGitHubClient({p1: a, p2: b, keep: c})
        _install_fake_env(monkeypatch, tmp_path, client)
        async with isolated_db() as factory, factory() as db:
            await github_sync.run_github_sync(db)
            initial = {s.source_path: s.note_id for s in (await db.scalars(select(InformaticsGithubSyncSource))).all()}
            client.set_files({p2: a, keep: c})
            reconcile = github_sync.relocate_colliding_sources_atomically

            async def edit_after_planning(db, **kwargs):
                # Deterministically inject a completed admin edit before relocation re-locks the rows.
                await db.commit()
                async with factory() as editor_db:
                    await typst_notes.update_note(editor_db, await editor_db.get(TypstNote, initial[p2]), title="本地版")
                return await reconcile(db, **kwargs)

            monkeypatch.setattr(github_sync, "relocate_colliding_sources_atomically", edit_after_planning)
            result = await github_sync.run_github_sync(db)
            assert (result.created_count, result.updated_count, result.deleted_count) == (0, 0, 0)
            assert f"{p1} → {p2}" in (result.error_summary or "")
            sources = {s.source_path: s for s in (await db.scalars(select(InformaticsGithubSyncSource))).all()}
            assert {path: source.note_id for path, source in sources.items()} == initial
            assert sources[p2].is_active is False
            assert (await db.get(TypstNote, initial[p2])).title == "本地版"
            assert (await db.get(TypstNote, initial[p1])).content_typst == a.decode()

    asyncio.run(scenario())


def test_summary_and_toc_only_local_edits_survive_upstream_delete(monkeypatch, tmp_path):
    """Bug 2: 仅编辑 summary 或 toc 的本地修改必须失活同步源；即使历史数据未失活，删除前复检也绝不硬删。"""
    async def scenario():
        client = FakeGitHubClient(
            {
                "chapters/keep.typ": b"= Keep\n",
                "chapters/sum_edit.typ": b"= Summary Edit\n",
                "chapters/toc_edit.typ": b"= Toc Edit\n",
                "chapters/legacy_sum.typ": b"= Legacy Summary\n",
            }
        )
        _install_fake_env(monkeypatch, tmp_path, client)

        async with isolated_db() as factory:
            async with factory() as db:
                await github_sync.run_github_sync(db, trigger_type="manual")
                src_by_path = {
                    s.source_path: s
                    for s in (await db.execute(select(InformaticsGithubSyncSource))).scalars().all()
                }

                # 1) 仅修改 summary -> 自动失活同步源
                n_sum = await db.get(TypstNote, int(src_by_path["chapters/sum_edit.typ"].note_id))
                assert n_sum is not None
                await typst_notes.update_note(db, n_sum, summary="老师手写课程导读", from_sync=False)
                s_sum = await db.get(InformaticsGithubSyncSource, int(src_by_path["chapters/sum_edit.typ"].id))
                assert s_sum is not None and s_sum.is_active is False

                # 2) 仅修改 toc -> 自动失活同步源
                n_toc = await db.get(TypstNote, int(src_by_path["chapters/toc_edit.typ"].note_id))
                assert n_toc is not None
                await typst_notes.update_note(
                    db, n_toc, toc=[{"title": "自定义章节", "level": 1}], from_sync=False
                )
                s_toc = await db.get(InformaticsGithubSyncSource, int(src_by_path["chapters/toc_edit.typ"].id))
                assert s_toc is not None and s_toc.is_active is False

                # 3) 历史遗留：直接绕过 update_note 写入 summary 且保持 is_active=True
                n_legacy = await db.get(TypstNote, int(src_by_path["chapters/legacy_sum.typ"].note_id))
                assert n_legacy is not None
                n_legacy.summary = "历史版本手写摘要"
                await db.commit()

                # 上游移除这 3 篇，仅保留 keep.typ -> 全部被保护、不被硬删且解绑同步源
                client.set_files({"chapters/keep.typ": b"= Keep\n"})
                run_del = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run_del.status == "success"
                assert run_del.deleted_count == 0

                for nid, expected_summary in [
                    (int(n_sum.id), "老师手写课程导读"),
                    (int(n_legacy.id), "历史版本手写摘要"),
                ]:
                    kept = await db.get(TypstNote, nid)
                    assert kept is not None and kept.is_deleted is False
                    assert kept.summary == expected_summary

                kept_toc = await db.get(TypstNote, int(n_toc.id))
                assert kept_toc is not None and kept_toc.is_deleted is False
                assert kept_toc.toc == [{"title": "自定义章节", "level": 1}]

                remaining_sources = [
                    s.source_path
                    for s in (await db.execute(select(InformaticsGithubSyncSource))).scalars().all()
                ]
                assert remaining_sources == ["chapters/keep.typ"]

    asyncio.run(scenario())


def test_cross_branch_and_recreated_note_delete_manifest_replay_rejected(monkeypatch, tmp_path):
    """Bug 3: 分支 A 的待删清单/令牌绝不能回放到分支 B 的同名不同 ID 笔记；同分支重建的新笔记 ID 同样拒绝旧令牌。"""
    class BranchAwareGitHubClient:
        def __init__(self, branches: dict[str, dict[str, bytes]]):
            self.branches = {k: dict(v) for k, v in branches.items()}

        async def get(self, url: str, params=None, headers=None):
            if "/git/trees/" in url:
                branch = url.rsplit("/", 1)[-1]
                files = self.branches.get(branch, {})
                tree = [
                    {"path": path, "type": "blob", "sha": github_sync._git_blob_sha(data)}
                    for path, data in sorted(files.items())
                ]
                return SimpleNamespace(status_code=200, json=lambda: {"tree": tree, "truncated": False})
            if "/git/blobs/" in url:
                sha = url.rsplit("/", 1)[-1]
                for files in self.branches.values():
                    for data in files.values():
                        if github_sync._git_blob_sha(data) == sha:
                            encoded = base64.b64encode(data).decode("ascii")
                            return SimpleNamespace(
                                status_code=200,
                                json=lambda: {"encoding": "base64", "content": encoded},
                            )
                raise AssertionError(f"blob not found: {sha}")
            raise AssertionError(f"unexpected URL: {url}")

    async def scenario():
        client = BranchAwareGitHubClient(
            {
                "branch-a": {"chapters/shared.typ": b"= Shared on Branch A\n"},
                "branch-b": {"chapters/shared.typ": b"= Shared on Branch B\n"},
            }
        )
        _install_fake_env(monkeypatch, tmp_path, client)
        monkeypatch.setattr(github_sync_api.settings, "TYPST_COMPILE_USE_CELERY", False)

        async with isolated_db() as factory:
            async with factory() as db:
                setting = await github_sync.get_or_create_sync_settings(db)
                setting.repo_owner = "org"
                setting.repo_name = "notes"
                setting.branch = "branch-a"
                await db.commit()

                # 分别同步 branch-a 与 branch-b -> 同路径 chapters/shared.typ 对应两个不同 Note ID
                await github_sync.run_github_sync(db, trigger_type="manual")
                src_a = (
                    await db.execute(
                        select(InformaticsGithubSyncSource).where(
                            InformaticsGithubSyncSource.branch == "branch-a"
                        )
                    )
                ).scalar_one()
                note_id_a = int(src_a.note_id)

                setting.branch = "branch-b"
                await db.commit()
                await github_sync.run_github_sync(db, trigger_type="manual")
                src_b = (
                    await db.execute(
                        select(InformaticsGithubSyncSource).where(
                            InformaticsGithubSyncSource.branch == "branch-b"
                        )
                    )
                ).scalar_one()
                note_id_b = int(src_b.note_id)
                assert note_id_a != note_id_b

                # 两条分支同时删除 chapters/shared.typ
                client.branches["branch-a"] = {}
                client.branches["branch-b"] = {}

                # 获取 branch-a 的待删清单与令牌
                setting.branch = "branch-a"
                await db.commit()
                with pytest.raises(HTTPException) as exc_a:
                    await github_sync_api.post_trigger_sync(
                        GithubSyncTriggerRequest(), db=db, _={"id": 1}
                    )
                detail_a = exc_a.value.detail
                assert isinstance(detail_a, dict)
                paths_a = detail_a["pending_delete_paths"]
                token_a = detail_a["confirm_delete_token"]
                assert paths_a == ["chapters/shared.typ"]
                assert token_a and len(token_a) == 64

                # 切换到 branch-b：
                setting.branch = "branch-b"
                await db.commit()

                # 1) 仅回放裸路径（无令牌）-> 拒绝，branch-b 笔记完好
                with pytest.raises(HTTPException) as exc_bare:
                    await github_sync_api.post_trigger_sync(
                        GithubSyncTriggerRequest(allow_mass_delete=True, confirm_delete_paths=paths_a),
                        db=db,
                        _={"id": 1},
                    )
                assert exc_bare.value.detail["reason"] == "manifest_drift"
                assert await db.get(TypstNote, note_id_b) is not None

                # 2) 回放 branch-a 的 (paths_a, token_a) -> 拒绝，返回 branch-b 独立 token_b，branch-b 笔记完好
                with pytest.raises(HTTPException) as exc_replay:
                    await github_sync_api.post_trigger_sync(
                        GithubSyncTriggerRequest(
                            allow_mass_delete=True,
                            confirm_delete_paths=paths_a,
                            confirm_delete_token=token_a,
                        ),
                        db=db,
                        _={"id": 1},
                    )
                detail_b = exc_replay.value.detail
                assert detail_b["reason"] == "manifest_drift"
                token_b = detail_b["confirm_delete_token"]
                assert token_b and token_b != token_a
                assert await db.get(TypstNote, note_id_b) is not None
                assert await db.get(TypstNote, note_id_a) is not None

                # 3) 使用 branch-b 专属令牌确认 -> 仅删除 branch-b 的 note_id_b，branch-a 仍完好
                run_b = await github_sync_api.post_trigger_sync(
                    GithubSyncTriggerRequest(
                        allow_mass_delete=True,
                        confirm_delete_paths=detail_b["pending_delete_paths"],
                        confirm_delete_token=token_b,
                    ),
                    db=db,
                    _={"id": 1},
                )
                assert run_b.status == "success"
                assert run_b.deleted_count == 1
                assert await db.get(TypstNote, note_id_b) is None
                assert await db.get(TypstNote, note_id_a) is not None

                # 4) 同分支 branch-b 重新创建同路径新笔记 ID（用占位笔记确保 SQLite 分配全新自增 ID）-> 旧 token_b 必须被拒绝
                db.add(TypstNote(title="spacer", content_typst="= Spacer\n", entry_path="main.typ"))
                await db.commit()
                db.expunge_all()
                setting = await github_sync.get_or_create_sync_settings(db)
                assert setting.branch == "branch-b"
                client.branches["branch-b"] = {"chapters/shared.typ": b"= Recreated on Branch B\n"}
                run_recreate = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run_recreate.status == "success"
                src_b2 = (
                    await db.execute(
                        select(InformaticsGithubSyncSource).where(
                            InformaticsGithubSyncSource.branch == "branch-b"
                        )
                    )
                ).scalar_one()
                note_id_b2 = int(src_b2.note_id)
                assert note_id_b2 != note_id_b

                client.branches["branch-b"] = {}
                with pytest.raises(github_sync_atomic.MassDeleteConfirmationRequiredError) as exc_stale_id:
                    await github_sync.run_github_sync(
                        db,
                        trigger_type="manual",
                        allow_mass_delete=True,
                        confirm_delete_paths=["chapters/shared.typ"],
                        confirm_delete_token=token_b,
                    )
                assert exc_stale_id.value.drift is True
                assert exc_stale_id.value.confirm_delete_token != token_b
                assert await db.get(TypstNote, note_id_b2) is not None

    asyncio.run(scenario())


def test_celery_trigger_and_task_status_forward_confirm_delete_token(monkeypatch):
    """Celery 异步路径下 trigger 转发 confirm_delete_token，且 task-status 完整返回确认令牌。"""
    sent_calls: list[dict] = []

    def _fake_send_task(name, kwargs=None, queue=None):
        sent_calls.append({"name": name, "kwargs": kwargs, "queue": queue})
        return SimpleNamespace(id="celery-task-token-1")

    monkeypatch.setattr(github_sync_api.settings, "TYPST_COMPILE_USE_CELERY", True)
    monkeypatch.setattr(github_sync_api.celery, "send_task", _fake_send_task)

    token = "cd" * 32

    async def scenario():
        async with isolated_db() as factory, factory() as db:
            run = await github_sync_api.post_trigger_sync(
                GithubSyncTriggerRequest(
                    allow_mass_delete=True,
                    confirm_delete_paths=["chapters/a.typ"],
                    confirm_delete_token=token,
                ),
                db=db,
                _={"id": 1},
            )
        assert run.task_id == "celery-task-token-1"
        assert len(sent_calls) == 1
        assert sent_calls[0]["kwargs"]["confirm_delete_paths"] == ["chapters/a.typ"]
        assert sent_calls[0]["kwargs"]["confirm_delete_token"] == token

        err = github_sync_atomic.MassDeleteConfirmationRequiredError(
            f'本次同步将删除 1/1 篇同步笔记，超过半数，已停止。确认令牌：{token}。待删清单：["chapters/a.typ"]。',
            pending_delete_paths=["chapters/a.typ"],
            confirm_delete_token=token,
        )
        fake_result = SimpleNamespace(
            state="FAILURE",
            info=err,
            ready=lambda: True,
            successful=lambda: False,
        )
        monkeypatch.setattr(github_sync_api, "AsyncResult", lambda *_a, **_kw: fake_result)
        status = await github_sync_api.get_task_status(task_id="celery-task-token-1", _={"id": 1})
        assert status.state == "FAILURE"
        assert status.pending_delete_paths == ["chapters/a.typ"]
        assert status.confirm_delete_token == token

    asyncio.run(scenario())


@pytest.mark.parametrize("changed_field", ["branch", "repo_name"])
def test_manual_queued_target_drift_stops_before_sync(monkeypatch, tmp_path, changed_field):
    client = FakeGitHubClient({"chapters/01.typ": b"= Chapter\n"})
    _install_fake_env(monkeypatch, tmp_path, client)
    sent = {}

    def send_task(_name, *, kwargs, queue):
        assert queue == "typst"
        sent.update(kwargs)
        return SimpleNamespace(id="queued-task")

    monkeypatch.setattr(github_sync_api.settings, "TYPST_COMPILE_USE_CELERY", True)
    monkeypatch.setattr(github_sync_api.celery, "send_task", send_task)

    async def scenario():
        async with isolated_db() as factory, factory() as db:
            monkeypatch.setattr(informatics_sync, "AsyncSessionLocal", factory)
            cfg = await github_sync.get_or_create_sync_settings(db)
            cfg.repo_owner, cfg.repo_name, cfg.branch = "synthetic", "notes", "chapter-updates"
            await db.commit()
            queued = await github_sync_api.post_trigger_sync(GithubSyncTriggerRequest(), db=db, _={"id": 1})
            assert (queued.repo_owner, queued.repo_name, queued.branch) == ("synthetic", "notes", "chapter-updates")
            original = getattr(cfg, changed_field)
            setattr(cfg, changed_field, "changed")
            await db.commit()
            with pytest.raises(RuntimeError, match="同步目标已变更"):
                await informatics_sync._sync(**sent)
            assert not client.calls
            assert await db.scalar(select(InformaticsGithubSyncRun.id)) is None
            assert await db.scalar(select(TypstNote.id)) is None

            setattr(cfg, changed_field, original)
            await db.commit()
            result = await informatics_sync._sync(**sent)
            run = await db.get(InformaticsGithubSyncRun, result["run_id"])
            assert (run.repo_owner, run.repo_name, run.branch) == (queued.repo_owner, queued.repo_name, queued.branch)
            legacy = await informatics_sync._sync(trigger_type="manual")
            assert legacy["status"] == "success"

    asyncio.run(scenario())


def test_task_failure_identifies_its_exact_manifest_run(monkeypatch, tmp_path):
    async def scenario():
        path = "chapters/01.typ"
        client = FakeGitHubClient({path: b"= Chapter\n"})
        _install_fake_env(monkeypatch, tmp_path, client)
        async with isolated_db() as factory, factory() as db:
            monkeypatch.setattr(informatics_sync, "AsyncSessionLocal", factory)
            initial = await github_sync.run_github_sync(db)
            target = (initial.repo_owner, initial.repo_name, initial.branch)
            client.set_files({})
            with pytest.raises(github_sync_atomic.MassDeleteConfirmationRequiredError) as stopped:
                await informatics_sync._sync(trigger_type="manual")
            failed = await db.scalar(select(InformaticsGithubSyncRun).order_by(InformaticsGithubSyncRun.id.desc()))
            newer = InformaticsGithubSyncRun(
                repo_owner=target[0], repo_name=target[1], branch=target[2],
                status="failed", error_summary=failed.error_summary,
            )
            db.add(newer)
            await db.commit()

            backend = github_sync_api.celery.backend
            restored = backend.exception_to_python(backend.prepare_exception(stopped.value, serializer="json"))
            fake_result = SimpleNamespace(state="FAILURE", info=restored, ready=lambda: True, successful=lambda: False)
            monkeypatch.setattr(github_sync_api, "AsyncResult", lambda *_a, **_kw: fake_result)
            status = await github_sync_api.get_task_status(task_id="task-1", _={"id": 1}, db=db)
            assert status.run_id == failed.id != newer.id
            assert (status.repo_owner, status.repo_name, status.branch) == target
            assert status.pending_delete_paths == [path]
            assert status.confirm_delete_token == stopped.value.confirm_delete_token

            # The same paths/token do not make a prior run the current confirmation source.
            with pytest.raises(RuntimeError, match="待删清单所属同步已变化"):
                await github_sync.run_github_sync(
                    db, allow_mass_delete=True, confirm_delete_paths=[path],
                    confirm_delete_token=status.confirm_delete_token, confirm_delete_run_id=failed.id,
                )
            assert await db.scalar(select(TypstNote.id)) is not None

    asyncio.run(scenario())


def test_github_sync_populates_toc_without_triggering_local_edit_guard(monkeypatch, tmp_path):
    async def scenario():
        path = "chapters/01-intro/01.typ"
        client = FakeGitHubClient({
            path: "= 导论\n== 时间复杂度 <sec:tc>\n```\n= 注释标题\n```\n".encode("utf-8"),
        })
        _install_fake_env(monkeypatch, tmp_path, client)
        async with isolated_db() as factory, factory() as db:
            run1 = await github_sync.run_github_sync(db, trigger_type="manual")
            assert run1.status == "success"
            assert run1.created_count == 1
            note = await db.scalar(select(TypstNote))
            assert note is not None
            assert note.toc == [
                {"level": 1, "text": "导论"},
                {"level": 2, "text": "时间复杂度"},
            ]
            assert github_sync.note_has_local_only_edits(note) is False

            client.set_files({
                path: "= 导论\n== 空间复杂度\n".encode("utf-8"),
            })
            run2 = await github_sync.run_github_sync(db, trigger_type="manual")
            assert run2.status == "success"
            assert run2.updated_count == 1
            await db.refresh(note)
            assert note.toc == [
                {"level": 1, "text": "导论"},
                {"level": 2, "text": "空间复杂度"},
            ]
            assert github_sync.note_has_local_only_edits(note) is False

    asyncio.run(scenario())
