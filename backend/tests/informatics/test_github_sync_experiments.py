import asyncio
import base64
from contextlib import asynccontextmanager
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from loguru import logger
from redis.exceptions import ResponseError
from sqlalchemy import event, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.ext.compiler import compiles

from app.api.endpoints.informatics import github_sync as github_sync_api
from app.models.core.user import User
from app.models.informatics.github_sync_run import InformaticsGithubSyncRun
from app.models.informatics.github_sync_setting import InformaticsGithubSyncSetting
from app.models.informatics.github_sync_source import InformaticsGithubSyncSource
from app.models.informatics.typst_asset import TypstAsset
from app.models.informatics.typst_note import TypstNote
from app.models.informatics.typst_style import TypstStyle
from app.schemas.informatics.github_sync import GithubSyncRunItem, GithubSyncTriggerRequest
from app.services.informatics import github_sync, typst_maintenance, typst_notes


@compiles(JSONB, "sqlite")
def _compile_jsonb_sqlite(_type, _compiler, **_kw):
    return "JSON"


class FakeGitHubClient:
    def __init__(self, files: dict[str, bytes], *, tree_hook=None):
        self.files = dict(files)
        self.tree_hook = tree_hook

    def set_files(self, files: dict[str, bytes]) -> None:
        self.files = dict(files)

    async def get(self, url: str, params=None, headers=None):
        blobs = {github_sync._git_blob_sha(data): data for data in self.files.values()}
        if "/git/trees/" in url:
            if self.tree_hook is not None:
                await self.tree_hook()
            tree = [
                {"path": path, "type": "blob", "sha": github_sync._git_blob_sha(data)}
                for path, data in sorted(self.files.items())
            ]
            return SimpleNamespace(status_code=200, json=lambda: {"tree": tree, "truncated": False})
        if "/git/blobs/" in url:
            sha = url.rsplit("/", 1)[-1]
            encoded = base64.b64encode(blobs[sha]).decode("ascii")
            return SimpleNamespace(status_code=200, json=lambda: {"encoding": "base64", "content": encoded})
        raise AssertionError(f"unexpected URL: {url}")


class CacheDoubleNoEval:
    """Cache test double without Lua eval (matches test_github_sync_reconcile.py)."""

    def __init__(self, store: dict[str, object]):
        self.store = store
        self.set_calls: list[str] = []
        self.delete_calls: list[str] = []

    async def get(self, key: str):
        return self.store.get(key)

    async def set(self, key: str, value: str, ex=None, nx: bool = False):
        self.set_calls.append(key)
        if nx and key in self.store:
            return False
        self.store[key] = str(value)
        return True

    async def delete(self, key: str):
        self.delete_calls.append(key)
        return 1 if self.store.pop(key, None) is not None else 0

    async def lpush(self, *_a, **_kw):
        return 1

    async def ltrim(self, *_a, **_kw):
        return True


class CacheDoubleWithEval(CacheDoubleNoEval):
    """Cache test double supporting atomic Lua compare-and-delete eval."""

    def __init__(self, store: dict[str, object]):
        super().__init__(store)
        self.eval_calls: list[tuple[str, str]] = []

    async def eval(self, script: str, numkeys: int, key: str, token: str):
        assert numkeys == 1
        assert "GET" in script and "DEL" in script
        self.eval_calls.append((key, token))
        if self.store.get(key) == token:
            self.store.pop(key, None)
            return 1
        return 0


class CacheDoubleEvalResponseError(CacheDoubleNoEval):
    """Cache test double whose eval raises Redis ResponseError (e.g. ACL/proxy disables EVAL)."""

    def __init__(self, store: dict[str, object]):
        super().__init__(store)
        self.eval_calls: list[tuple[str, str]] = []

    async def eval(self, script: str, numkeys: int, key: str, token: str):
        assert numkeys == 1
        self.eval_calls.append((key, token))
        raise ResponseError("ERR unknown command 'EVAL'")


@asynccontextmanager
async def isolated_db(db_file: Path):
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
        yield factory
    finally:
        await engine.dispose()


def _install_fake_env(
    monkeypatch,
    tmp_path: Path,
    client: FakeGitHubClient,
    *,
    with_eval: bool = False,
    redis_unavailable: bool = False,
):
    store: dict[str, str] = {}
    fake_redis = CacheDoubleWithEval(store) if with_eval else CacheDoubleNoEval(store)

    monkeypatch.setattr(typst_notes.settings, "TYPST_PDF_STORAGE_DIR", str(tmp_path / "pdfs"))
    monkeypatch.setattr(typst_notes.settings, "TYPST_STORE_PDF_IN_DB", False)
    monkeypatch.setattr(github_sync.settings, "GITHUB_SYNC_TOKEN", "ghp_test_token")
    monkeypatch.setattr(github_sync, "get_http_client", lambda: client)
    monkeypatch.setattr(github_sync, "_LOCAL_SYNC_LOCKS", {})

    async def _get_client():
        if redis_unavailable:
            raise ConnectionError("redis down")
        return fake_redis

    async def _delete(key: str):
        if redis_unavailable:
            raise ConnectionError("redis down")
        return await fake_redis.delete(key)

    async def _increment(_key: str):
        return 1

    monkeypatch.setattr(github_sync.cache, "get_client", _get_client)
    monkeypatch.setattr(github_sync.cache, "delete", _delete)
    monkeypatch.setattr(typst_maintenance.cache, "get_client", _get_client)
    monkeypatch.setattr(typst_notes.cache, "get_client", _get_client)
    monkeypatch.setattr(typst_notes.cache, "increment", _increment)
    monkeypatch.setattr(typst_maintenance, "_compile_env_fingerprint", lambda: "typst-test-fp")

    def _fake_compile(entry_path: str, files: dict, assets, style_text: str) -> bytes:
        return f"%PDF-1.4|{entry_path}|{files.get(entry_path, '')}".encode("utf-8")

    monkeypatch.setattr(typst_notes, "_compile_typst_project_to_pdf_bytes", _fake_compile)
    return store, fake_redis


def _sync_lock_items(store: dict[str, str]) -> dict[str, str]:
    return {k: v for k, v in store.items() if k.startswith("inf:github-sync:")}


def test_two_and_three_identical_content_notes_moved_simultaneously_preserve_ids(monkeypatch, tmp_path):
    """(a) 两篇及三篇正文相同的笔记同时搬目录，全部沿用原 ID、零硬删，并按文件名与目录前缀精确配对。"""

    async def scenario():
        body = b"= Shared Lesson\nIdentical typst body\n"
        client = FakeGitHubClient(
            {
                "chapters/old_dir/alpha.typ": body,
                "chapters/old_dir/beta.typ": body,
                "chapters/old_dir/gamma.typ": body,
            }
        )
        _install_fake_env(monkeypatch, tmp_path, client)
        async with isolated_db(tmp_path / "multi_move.db") as factory:
            async with factory() as db:
                run1 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run1.status == "success"
                assert run1.created_count == 3
                rows1 = (await db.execute(select(TypstNote).order_by(TypstNote.id))).scalars().all()
                id_by_title = {n.title: int(n.id) for n in rows1}
                assert set(id_by_title.keys()) == {"alpha", "beta", "gamma"}

            # 1) 两篇一起搬目录，另一篇保持原目录
            client.set_files(
                {
                    "chapters/new_dir/alpha.typ": body,
                    "chapters/new_dir/beta.typ": body,
                    "chapters/old_dir/gamma.typ": body,
                }
            )
            # 先验证 dry_run 预览结果准确且不写入 run 表、不改 DB
            async with factory() as db:
                preview = await github_sync.run_github_sync(db, trigger_type="manual", dry_run=True)
                validated = GithubSyncRunItem.model_validate(preview, from_attributes=True)
                assert validated.id == 0
                assert (validated.created_count, validated.updated_count, validated.deleted_count, validated.skipped_count) == (0, 2, 0, 1)
                runs_after_preview = (await db.execute(select(InformaticsGithubSyncRun))).scalars().all()
                assert len(runs_after_preview) == 1

            async with factory() as db:
                run2 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run2.status == "success"
                assert (run2.created_count, run2.updated_count, run2.deleted_count, run2.skipped_count) == (0, 2, 0, 1)
                rows2 = (await db.execute(select(TypstNote).order_by(TypstNote.id))).scalars().all()
                assert {n.title: int(n.id) for n in rows2} == id_by_title
                assert {n.title: n.category_path for n in rows2} == {
                    "alpha": "new_dir",
                    "beta": "new_dir",
                    "gamma": "old_dir",
                }

            # 2) 三篇同时搬到各自新目录（同时把 gamma 改名为 000_renamed，验证不会被字典序抢走 beta 的原 ID）
            client.set_files(
                {
                    "chapters/unit_x/000_renamed.typ": body,
                    "chapters/unit_x/alpha.typ": body,
                    "chapters/unit_x/beta.typ": body,
                }
            )
            async with factory() as db:
                run3 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run3.status == "success"
                assert (run3.created_count, run3.updated_count, run3.deleted_count) == (0, 3, 0)
                rows3 = (await db.execute(select(TypstNote).order_by(TypstNote.id))).scalars().all()
                id_map3 = {n.title: int(n.id) for n in rows3}
                assert id_map3["alpha"] == id_by_title["alpha"]
                assert id_map3["beta"] == id_by_title["beta"]
                assert id_map3["000_renamed"] == id_by_title["gamma"]

    asyncio.run(scenario())


def test_identical_content_same_basename_disambiguated_by_directory_prefix(monkeypatch, tmp_path):
    """同正文且同文件名的两篇笔记在不同子目录各自下移一层，按公共目录前缀保留各自原 ID。"""

    async def scenario():
        body = b"= Intro\nSame template\n"
        client = FakeGitHubClient(
            {
                "chapters/unit1/intro.typ": body,
                "chapters/unit2/intro.typ": body,
            }
        )
        _install_fake_env(monkeypatch, tmp_path, client)
        async with isolated_db(tmp_path / "prefix.db") as factory:
            async with factory() as db:
                await github_sync.run_github_sync(db, trigger_type="manual")
                srcs1 = (await db.execute(select(InformaticsGithubSyncSource))).scalars().all()
                before = {s.source_path: int(s.note_id) for s in srcs1}

            client.set_files(
                {
                    "chapters/unit1/sub/intro.typ": body,
                    "chapters/unit2/sub/intro.typ": body,
                }
            )
            async with factory() as db:
                run2 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert (run2.created_count, run2.updated_count, run2.deleted_count) == (0, 2, 0)
                srcs2 = (await db.execute(select(InformaticsGithubSyncSource))).scalars().all()
                after = {s.source_path: int(s.note_id) for s in srcs2}
                assert after["chapters/unit1/sub/intro.typ"] == before["chapters/unit1/intro.typ"]
                assert after["chapters/unit2/sub/intro.typ"] == before["chapters/unit2/intro.typ"]

            # 顶层目录整体改名时（前缀同为 chapters），按共享子目录段 unit1/unit2 精确保留各自原 ID
            client.set_files(
                {
                    "chapters/archive/unit1/sub/intro.typ": body,
                    "chapters/archive/unit2/sub/intro.typ": body,
                }
            )
            async with factory() as db:
                run3 = await github_sync.run_github_sync(db, trigger_type="manual")
                assert (run3.created_count, run3.updated_count, run3.deleted_count) == (0, 2, 0)
                srcs3 = (await db.execute(select(InformaticsGithubSyncSource))).scalars().all()
                after3 = {s.source_path: int(s.note_id) for s in srcs3}
                assert after3["chapters/archive/unit1/sub/intro.typ"] == before["chapters/unit1/intro.typ"]
                assert after3["chapters/archive/unit2/sub/intro.typ"] == before["chapters/unit2/intro.typ"]

    asyncio.run(scenario())


def test_identical_content_mixed_move_delete_duplicate_copy_and_local_disabled(monkeypatch, tmp_path):
    """(b) 覆盖：3 篇同正文搬 2 删 1；1 篇搬移 + 1 篇新增同正文副本；2 篇同正文 1 篇本地修改/屏蔽 + 1 篇活跃。"""

    async def scenario():
        body = b"= Shared\nSame body everywhere\n"
        client = FakeGitHubClient(
            {
                "chapters/g1/keep_a.typ": body,
                "chapters/g1/drop_b.typ": body,
                "chapters/g1/keep_c.typ": body,
            }
        )
        _install_fake_env(monkeypatch, tmp_path, client)
        async with isolated_db(tmp_path / "mixed.db") as factory:
            # 场景 1: 3 篇同正文，2 篇搬目录，1 篇真删
            async with factory() as db:
                await github_sync.run_github_sync(db, trigger_type="manual")
                ids1 = {
                    n.title: int(n.id)
                    for n in (await db.execute(select(TypstNote))).scalars().all()
                }
            client.set_files(
                {
                    "chapters/g2/keep_a.typ": body,
                    "chapters/g2/keep_c.typ": body,
                }
            )
            async with factory() as db:
                run_del = await github_sync.run_github_sync(db, trigger_type="manual")
                assert (run_del.created_count, run_del.updated_count, run_del.deleted_count) == (0, 2, 1)
                ids2 = {
                    n.title: int(n.id)
                    for n in (await db.execute(select(TypstNote))).scalars().all()
                }
                assert ids2 == {"keep_a": ids1["keep_a"], "keep_c": ids1["keep_c"]}
                assert await db.get(TypstNote, ids1["drop_b"]) is None

            # 场景 2: keep_a 搬目录 + 新增一篇同正文副本 copy_new.typ（keep_c 原地不动）
            client.set_files(
                {
                    "chapters/g3/keep_a.typ": body,
                    "chapters/g3/copy_new.typ": body,
                    "chapters/g2/keep_c.typ": body,
                }
            )
            async with factory() as db:
                run_dup = await github_sync.run_github_sync(db, trigger_type="manual")
                assert (run_dup.created_count, run_dup.updated_count, run_dup.deleted_count, run_dup.skipped_count) == (1, 1, 0, 1)
                ids3 = {
                    n.title: int(n.id)
                    for n in (await db.execute(select(TypstNote))).scalars().all()
                }
                assert ids3["keep_a"] == ids1["keep_a"]
                assert ids3["keep_c"] == ids1["keep_c"]
                assert ids3["copy_new"] not in {ids1["keep_a"], ids1["keep_c"]}

            # 场景 3: 本地编辑 keep_a（使其 source.is_active=False）并软删 copy_new（is_deleted=True），
            # 随后三者原路径全部消失，同时新目录出现 keep_a.typ、copy_new.typ 与 keep_c.typ
            async with factory() as db:
                note_a = await db.get(TypstNote, ids3["keep_a"])
                note_copy = await db.get(TypstNote, ids3["copy_new"])
                assert note_a is not None and note_copy is not None
                await typst_notes.update_note(db, note_a, content_typst="= Local Edited Keep A\n")
                await typst_notes.delete_note(db, note_copy)

            client.set_files(
                {
                    "chapters/g4/keep_a.typ": body,
                    "chapters/g4/copy_new.typ": body,
                    "chapters/g4/keep_c.typ": body,
                }
            )
            async with factory() as db:
                run_local = await github_sync.run_github_sync(db, trigger_type="manual")
                assert run_local.status == "success"
                # keep_c 沿用原 ID，keep_a 与 copy_new 作为新路径创建，无任何活跃笔记被硬删
                assert (run_local.created_count, run_local.updated_count, run_local.deleted_count) == (2, 1, 0)
                active_sources = (
                    await db.execute(
                        select(InformaticsGithubSyncSource).where(InformaticsGithubSyncSource.is_active.is_(True))
                    )
                ).scalars().all()
                active_by_path = {s.source_path: int(s.note_id) for s in active_sources}
                assert active_by_path["chapters/g4/keep_c.typ"] == ids1["keep_c"]
                # 原本地修改的 keep_a 保留且已脱离同步
                local_a = await db.get(TypstNote, ids3["keep_a"])
                assert local_a is not None and local_a.content_typst == "= Local Edited Keep A\n"
                assert active_by_path["chapters/g4/keep_a.typ"] != ids3["keep_a"]
                # 原本地删除的 copy_new 仍在原路径保持屏蔽状态
                blocked_copy = await db.get(TypstNote, ids3["copy_new"])
                assert blocked_copy is not None and blocked_copy.is_deleted is True
                blocked_src = (
                    await db.execute(
                        select(InformaticsGithubSyncSource).where(
                            InformaticsGithubSyncSource.source_path == "chapters/g3/copy_new.typ"
                        )
                    )
                ).scalar_one()
                assert blocked_src.is_active is False

    asyncio.run(scenario())


@pytest.mark.parametrize("dry_run", [False, True])
def test_concurrent_manual_sync_and_preview_cannot_steal_or_clear_scheduled_lock(monkeypatch, tmp_path, dry_run):
    """(c)(d) 缓存替身下：定时同步运行中，手动同步与手动预览均被拒绝，且绝不清空锁或篡改运行中的同步记录。"""

    async def scenario():
        entered = asyncio.Event()
        release = asyncio.Event()
        tree_calls = 0

        async def _pause_first():
            nonlocal tree_calls
            tree_calls += 1
            if tree_calls == 1:
                entered.set()
                await release.wait()

        client = FakeGitHubClient({"chapters/1-intro/a.typ": b"= A\n"}, tree_hook=_pause_first)
        store, fake_redis = _install_fake_env(monkeypatch, tmp_path, client, with_eval=False)
        monkeypatch.setattr(github_sync_api.settings, "TYPST_COMPILE_USE_CELERY", False)

        async with isolated_db(tmp_path / f"lock_{dry_run}.db") as factory:
            async def _run_scheduled():
                async with factory() as db:
                    return await github_sync.run_github_sync(db, trigger_type="schedule")

            sched_task = asyncio.create_task(_run_scheduled())
            await entered.wait()

            locks_before = _sync_lock_items(store)
            assert len(locks_before) == 1
            lock_key, original_token = next(iter(locks_before.items()))
            assert len(original_token) >= 16 and original_token != "1"

            # 1) 服务层直接并发调用：必须拒绝，不能动锁、不能写 run、不能改定时任务状态
            async with factory() as db2:
                with pytest.raises(RuntimeError, match="同步任务已在运行中"):
                    await github_sync.run_github_sync(db2, trigger_type="manual", dry_run=dry_run)

            assert store.get(lock_key) == original_token
            assert fake_redis.delete_calls == []
            assert tree_calls == 1

            # 2) API 端点层并发触发：返回 HTTP 400 且提示运行中，同样不动锁
            async with factory() as db3:
                with pytest.raises(HTTPException) as exc_info:
                    await github_sync_api.post_trigger_sync(
                        GithubSyncTriggerRequest(dry_run=dry_run), db=db3, _={"id": 1}
                    )
                assert exc_info.value.status_code == 400
                assert "同步任务已在运行中" in str(exc_info.value.detail)

            assert store.get(lock_key) == original_token
            assert fake_redis.delete_calls == []

            # 3) 数据库中的定时任务记录必须保持 running，绝不能被误标为 failed
            async with factory() as db_chk:
                runs_mid = (
                    await db_chk.execute(select(InformaticsGithubSyncRun).order_by(InformaticsGithubSyncRun.id))
                ).scalars().all()
                assert [(r.trigger_type, r.status, r.error_summary) for r in runs_mid] == [
                    ("schedule", "running", None)
                ]

            # 4) 放行定时同步，正常完成并释放自己的锁
            release.set()
            sched_run = await sched_task
            assert sched_run.status == "success"
            assert sched_run.created_count == 1
            assert lock_key not in store
            assert fake_redis.delete_calls == [lock_key]

            # 5) 定时同步结束后，手动预览可以正常执行、零 DB 变更并释放自己的锁
            async with factory() as db4:
                preview_run = await github_sync.run_github_sync(db4, trigger_type="manual", dry_run=True)
                item = GithubSyncRunItem.model_validate(preview_run, from_attributes=True)
                assert item.id == 0
                assert item.status == "success"
                assert item.skipped_count == 1
                assert lock_key not in store
                runs_after = (
                    await db4.execute(select(InformaticsGithubSyncRun).order_by(InformaticsGithubSyncRun.id))
                ).scalars().all()
                assert len(runs_after) == 1

    asyncio.run(scenario())


@pytest.mark.parametrize("with_eval", [False, True])
def test_expired_lock_owner_cannot_release_new_holders_lock(monkeypatch, tmp_path, with_eval):
    """(e) 锁过期被新持锁者接管后，旧持锁者退出 finally 绝不能误删新持锁者的锁（Lua 与无 eval 双路径）。"""

    async def scenario():
        a_entered = asyncio.Event()
        a_release = asyncio.Event()
        b_entered = asyncio.Event()
        b_release = asyncio.Event()
        call_idx = 0

        async def _hook():
            nonlocal call_idx
            call_idx += 1
            if call_idx == 1:
                a_entered.set()
                await a_release.wait()
            elif call_idx == 2:
                b_entered.set()
                await b_release.wait()

        client = FakeGitHubClient({"chapters/1-intro/a.typ": b"= A\n"}, tree_hook=_hook)
        store, fake_redis = _install_fake_env(monkeypatch, tmp_path, client, with_eval=with_eval)

        async with isolated_db(tmp_path / f"token_safety_{with_eval}.db") as factory:
            # 预先建好配置行，避免两个并发任务同时初始化 singleton setting
            async with factory() as db_init:
                await github_sync.get_or_create_sync_settings(db_init)

            async def _holder(dry_run: bool):
                async with factory() as db:
                    return await github_sync.run_github_sync(db, trigger_type="manual", dry_run=dry_run)

            task_a = asyncio.create_task(_holder(dry_run=True))
            await a_entered.wait()
            lock_key, token_a = next(iter(_sync_lock_items(store).items()))

            # 模拟 Holder A 的 Redis 锁 TTL 过期，且跨进程 Holder B 在独立进程中合法获取新锁
            store.pop(lock_key)
            github_sync._LOCAL_SYNC_LOCKS.pop(lock_key, None)
            task_b = asyncio.create_task(_holder(dry_run=True))
            await b_entered.wait()
            token_b = store.get(lock_key)
            assert token_b is not None and token_b != token_a
            assert github_sync._LOCAL_SYNC_LOCKS.get(lock_key) == token_b

            # Holder A 此时结束并执行 finally 释放 —— 不得删除 Redis 或本地的 token_b！
            a_release.set()
            res_a = await task_a
            assert res_a.status == "success"
            assert store.get(lock_key) == token_b
            assert github_sync._LOCAL_SYNC_LOCKS.get(lock_key) == token_b

            # Holder B 结束时才真正释放 token_b
            b_release.set()
            res_b = await task_b
            assert res_b.status == "success"
            assert lock_key not in store
            assert lock_key not in github_sync._LOCAL_SYNC_LOCKS
            if with_eval:
                assert fake_redis.eval_calls == [(lock_key, token_a), (lock_key, token_b)]
            else:
                assert fake_redis.delete_calls == [lock_key]

    asyncio.run(scenario())


def test_local_fallback_lock_rejects_contention_and_preserves_owner_token(monkeypatch, tmp_path):
    """Redis 不可用降级为本地锁时，并发调用同样被拒绝且旧 token 不能释放新持锁者。"""

    async def scenario():
        entered = asyncio.Event()
        release = asyncio.Event()

        async def _pause():
            entered.set()
            await release.wait()

        client = FakeGitHubClient({"chapters/a.typ": b"= A\n"}, tree_hook=_pause)
        _install_fake_env(monkeypatch, tmp_path, client, redis_unavailable=True)

        async with isolated_db(tmp_path / "local_lock.db") as factory:
            async def _run_sched():
                async with factory() as db:
                    return await github_sync.run_github_sync(db, trigger_type="schedule")

            task = asyncio.create_task(_run_sched())
            await entered.wait()
            assert len(github_sync._LOCAL_SYNC_LOCKS) == 1
            lock_key, token = next(iter(github_sync._LOCAL_SYNC_LOCKS.items()))

            async with factory() as db2:
                with pytest.raises(RuntimeError, match="同步任务已在运行中"):
                    await github_sync.run_github_sync(db2, trigger_type="manual")
                with pytest.raises(RuntimeError, match="同步任务已在运行中"):
                    await github_sync.run_github_sync(db2, trigger_type="manual", dry_run=True)

            # 错误 token 调用 _release_lock 不得释放本地锁
            await github_sync._release_lock(lock_key, mode="local", token="wrong-token")
            assert github_sync._LOCAL_SYNC_LOCKS.get(lock_key) == token

            release.set()
            res = await task
            assert res.status == "success"
            assert lock_key not in github_sync._LOCAL_SYNC_LOCKS

    asyncio.run(scenario())


def test_stale_running_run_cleaned_only_after_lock_acquired_on_real_sync(monkeypatch, tmp_path):
    """无锁残留的僵尸 running 记录：dry_run 预览不动它，真实同步拿锁后再清理。"""

    async def scenario():
        client = FakeGitHubClient({"chapters/a.typ": b"= A\n"})
        _install_fake_env(monkeypatch, tmp_path, client)
        async with isolated_db(tmp_path / "stale.db") as factory:
            async with factory() as db:
                setting = await github_sync.get_or_create_sync_settings(db)
                stale = InformaticsGithubSyncRun(
                    trigger_type="schedule",
                    status="running",
                    repo_owner=setting.repo_owner,
                    repo_name=setting.repo_name,
                    branch=setting.branch,
                )
                db.add(stale)
                await db.commit()
                stale_id = int(stale.id)

            # dry_run 不篡改僵尸 running 记录
            async with factory() as db:
                preview = await github_sync.run_github_sync(db, trigger_type="manual", dry_run=True)
                assert preview.status == "success"
                stale_after_preview = await db.get(InformaticsGithubSyncRun, stale_id)
                assert stale_after_preview is not None and stale_after_preview.status == "running"

            # 真实同步拿到锁后清理僵尸记录并正常完成
            async with factory() as db:
                real = await github_sync.run_github_sync(db, trigger_type="manual", dry_run=False)
                assert real.status == "success"
                stale_after_real = await db.get(InformaticsGithubSyncRun, stale_id)
                assert stale_after_real is not None
                assert stale_after_real.status == "failed"
                assert "进程异常中断" in (stale_after_real.error_summary or "")

    asyncio.run(scenario())


def test_same_process_redis_down_to_up_flap_blocks_split_brain(monkeypatch, tmp_path):
    """(2f-2) Redis 先挂（持本地锁）后恢复时，同进程并发任务在触碰 Redis 前就被本地锁拦截，防止脑裂。"""

    async def scenario():
        entered = asyncio.Event()
        release = asyncio.Event()
        first_call = True

        async def _pause():
            nonlocal first_call
            if first_call:
                first_call = False
                entered.set()
                await release.wait()

        client = FakeGitHubClient({"chapters/a.typ": b"= A\n"}, tree_hook=_pause)
        store, fake_redis = _install_fake_env(monkeypatch, tmp_path, client, with_eval=True)
        redis_down = True

        async def _flapping_get_client():
            if redis_down:
                raise ConnectionError("redis down during start")
            return fake_redis

        async def _flapping_delete(key: str):
            if redis_down:
                raise ConnectionError("redis down during delete")
            return await fake_redis.delete(key)

        monkeypatch.setattr(github_sync.cache, "get_client", _flapping_get_client)
        monkeypatch.setattr(github_sync.cache, "delete", _flapping_delete)
        monkeypatch.setattr(typst_maintenance.cache, "get_client", _flapping_get_client)
        monkeypatch.setattr(typst_notes.cache, "get_client", _flapping_get_client)

        logs: list[str] = []
        sink_id = logger.add(lambda msg: logs.append(str(msg)), level="WARNING")
        try:
            async with isolated_db(tmp_path / "flap_down_up.db") as factory:
                async with factory() as db_init:
                    await github_sync.get_or_create_sync_settings(db_init)

                async def _run_sync():
                    async with factory() as db:
                        return await github_sync.run_github_sync(db, trigger_type="manual")

                task_a = asyncio.create_task(_run_sync())
                await entered.wait()
                assert len(github_sync._LOCAL_SYNC_LOCKS) == 1
                assert _sync_lock_items(store) == {}
                assert any("redis down during start" in m and "%s" not in m for m in logs)

                # Redis 在 A 运行期间恢复在线，但 A 仍持有进程内锁
                redis_down = False
                async with factory() as db_b:
                    with pytest.raises(RuntimeError, match="同步任务已在运行中"):
                        await github_sync.run_github_sync(db_b, trigger_type="manual")
                    with pytest.raises(RuntimeError, match="同步任务已在运行中"):
                        await github_sync.run_github_sync(db_b, trigger_type="manual", dry_run=True)

                # 并发请求在 _acquire_lock 顶部被拦截，未向 Redis 写入任何锁键
                assert _sync_lock_items(store) == {}
                assert [k for k in fake_redis.set_calls if k.startswith("inf:github-sync:")] == []

                release.set()
                res_a = await task_a
                assert res_a.status == "success"
                assert github_sync._LOCAL_SYNC_LOCKS == {}
                assert _sync_lock_items(store) == {}

                # A 退出后，Redis 在线状态下后续同步可正常走 Redis 锁并完整释放
                async with factory() as db_c:
                    res_c = await github_sync.run_github_sync(db_c, trigger_type="manual", dry_run=True)
                    assert res_c.status == "success"
                assert github_sync._LOCAL_SYNC_LOCKS == {}
                assert _sync_lock_items(store) == {}
        finally:
            logger.remove(sink_id)

    asyncio.run(scenario())


def test_same_process_redis_up_to_down_flap_blocks_split_brain_and_cleans_local_lock(monkeypatch, tmp_path):
    """(2f-3) Redis 先在线（持 Redis+本地双镜像锁）后宕机时，同进程并发仍被拦，且释放失败不泄漏本地锁。"""

    async def scenario():
        entered = asyncio.Event()
        release = asyncio.Event()
        first_call = True

        async def _pause():
            nonlocal first_call
            if first_call:
                first_call = False
                entered.set()
                await release.wait()

        client = FakeGitHubClient({"chapters/a.typ": b"= A\n"}, tree_hook=_pause)
        store, fake_redis = _install_fake_env(monkeypatch, tmp_path, client, with_eval=True)
        redis_down = False

        async def _flapping_get_client():
            if redis_down:
                raise ConnectionError("redis vanished mid-sync")
            return fake_redis

        async def _flapping_delete(key: str):
            if redis_down:
                raise ConnectionError("redis vanished mid-sync")
            return await fake_redis.delete(key)

        monkeypatch.setattr(github_sync.cache, "get_client", _flapping_get_client)
        monkeypatch.setattr(github_sync.cache, "delete", _flapping_delete)
        monkeypatch.setattr(typst_maintenance.cache, "get_client", _flapping_get_client)
        monkeypatch.setattr(typst_notes.cache, "get_client", _flapping_get_client)

        logs: list[str] = []
        sink_id = logger.add(lambda msg: logs.append(str(msg)), level="WARNING")
        try:
            async with isolated_db(tmp_path / "flap_up_down.db") as factory:
                async with factory() as db_init:
                    await github_sync.get_or_create_sync_settings(db_init)

                async def _run_sync():
                    async with factory() as db:
                        return await github_sync.run_github_sync(db, trigger_type="manual", dry_run=True)

                task_a = asyncio.create_task(_run_sync())
                await entered.wait()
                lock_key, token_a = next(iter(_sync_lock_items(store).items()))
                assert github_sync._LOCAL_SYNC_LOCKS.get(lock_key) == token_a

                # Redis 突然宕机，同进程并发调用必须仍被本地镜像锁拦截
                redis_down = True
                async with factory() as db_b:
                    with pytest.raises(RuntimeError, match="同步任务已在运行中"):
                        await github_sync.run_github_sync(db_b, trigger_type="manual")

                # A 在 Redis 依然不可用时退出，Redis 释放报错记录日志，finally 必须清理本地锁防止永久卡死
                release.set()
                res_a = await task_a
                assert res_a.status == "success"
                assert lock_key not in github_sync._LOCAL_SYNC_LOCKS
                assert any("redis vanished mid-sync" in m and "%s" not in m for m in logs)

                # Redis 仍宕机时，后续同步应能通过本地锁正常获取并释放（无泄漏死锁）
                async with factory() as db_c:
                    res_c = await github_sync.run_github_sync(db_c, trigger_type="manual", dry_run=True)
                    assert res_c.status == "success"
                assert github_sync._LOCAL_SYNC_LOCKS == {}
        finally:
            logger.remove(sink_id)

    asyncio.run(scenario())


def test_release_lock_eval_response_error_falls_back_to_get_delete_and_protects_foreign_token(monkeypatch, tmp_path):
    """(2b-eval-ResponseError) client.eval 抛出 ResponseError 时降级 get+delete 零泄漏，且保护异主 token。"""

    async def scenario():
        client = FakeGitHubClient({"chapters/a.typ": b"= A\n"})
        store, _ = _install_fake_env(monkeypatch, tmp_path, client, with_eval=False)
        eval_err_redis = CacheDoubleEvalResponseError(store)

        async def _get_client():
            return eval_err_redis

        monkeypatch.setattr(github_sync.cache, "get_client", _get_client)
        monkeypatch.setattr(typst_maintenance.cache, "get_client", _get_client)
        monkeypatch.setattr(typst_notes.cache, "get_client", _get_client)

        logs: list[str] = []
        sink_id = logger.add(lambda msg: logs.append(str(msg)), level="WARNING")
        try:
            async with isolated_db(tmp_path / "eval_resp_err.db") as factory:
                async with factory() as db:
                    res = await github_sync.run_github_sync(db, trigger_type="manual", dry_run=True)
                    assert res.status == "success"

            # 1) 正常释放：eval 抛 ResponseError -> 降级 get+delete，Redis 和本地锁均零泄漏
            assert len(eval_err_redis.eval_calls) == 1
            lock_key = eval_err_redis.eval_calls[0][0]
            assert eval_err_redis.delete_calls == [lock_key]
            assert lock_key not in store
            assert lock_key not in github_sync._LOCAL_SYNC_LOCKS
            assert any("unknown command 'EVAL'" in m and "%s" not in m for m in logs)

            # 2) 异主保护（含 bytes 返回值）：eval 抛 ResponseError 后，get 发现 token 不匹配，绝不误删异主锁
            store[lock_key] = b"foreign-holder-token"
            github_sync._LOCAL_SYNC_LOCKS[lock_key] = "foreign-holder-token"
            eval_err_redis.delete_calls.clear()
            await github_sync._release_lock(lock_key, mode="redis", token="stale-owner-token")
            assert eval_err_redis.delete_calls == []
            assert store.get(lock_key) == b"foreign-holder-token"
            assert github_sync._LOCAL_SYNC_LOCKS.get(lock_key) == "foreign-holder-token"

            # 3) 本主释放（bytes 返回值）：匹配自身 token 时降级 delete 正常清理 Redis 和本地锁
            await github_sync._release_lock(lock_key, mode="redis", token="foreign-holder-token")
            assert eval_err_redis.delete_calls == [lock_key]
            assert lock_key not in store
            assert lock_key not in github_sync._LOCAL_SYNC_LOCKS
        finally:
            logger.remove(sink_id)

    asyncio.run(scenario())
