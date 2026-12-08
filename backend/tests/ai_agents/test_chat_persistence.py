"""Step 2.1 对话持久化收归后端集成测试（真实 SQLite 异步引擎 + ASGI 端点）。"""

import asyncio
import json
import time
from contextlib import asynccontextmanager
from types import SimpleNamespace

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.endpoints.agents.ai_agents import stream as stream_api
from app.api.endpoints.agents.ai_agents import usage as usage_api
from app.models.agents import AIAgent, ZntConversation, ZntConversationSession
from app.models.core import User
from app.services.agents.agent_usage import (
    create_agent_usage,
    get_agent_usage_list,
    get_agent_usage_statistics,
)
from app.services.agents.chat_persistence import (
    StreamPersistContext,
    wrap_stream_with_persistence,
)


@asynccontextmanager
async def persistence_env():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    try:
        async with engine.begin() as conn:
            await conn.run_sync(
                lambda sync_conn: ZntConversation.__table__.metadata.create_all(
                    sync_conn,
                    tables=[
                        User.__table__,
                        AIAgent.__table__,
                        ZntConversation.__table__,
                        ZntConversationSession.__table__,
                    ],
                )
            )
            await conn.execute(
                text(
                    "INSERT INTO sys_users (id, username, full_name, student_id, study_year, class_name, role_code, is_active, is_deleted) "
                    "VALUES (11, 'stu11', '张三', 'S011', '高一', '高一1班', 'student', TRUE, FALSE), "
                    "(22, 'stu22', '李四', 'S022', '高一', '高一2班', 'student', TRUE, FALSE)"
                )
            )
            await conn.execute(
                text(
                    "INSERT INTO znt_agents (id, name, agent_type, model_name, is_active, is_deleted) "
                    "VALUES (7, '编程助教', 'general', 'deepseek-chat', TRUE, FALSE)"
                )
            )
        factory = async_sessionmaker(engine, expire_on_commit=False)
        yield factory
    finally:
        await engine.dispose()


def _ctx(session_id: str, question: str, user_id: int = 11) -> StreamPersistContext:
    return StreamPersistContext(
        user_id=user_id,
        user_name="张三",
        agent_id=7,
        agent_name="编程助教",
        model_name="deepseek-chat",
        session_id=session_id,
        question=question,
        started_monotonic=time.monotonic() - 0.05,
    )


def test_stream_persistence_normal_multiturn_and_usage_queries(monkeypatch):
    async def scenario():
        async with persistence_env() as factory:
            import app.services.agents.chat_persistence as cp

            monkeypatch.setattr(cp, "AsyncSessionLocal", factory)

            async def turn1_stream():
                yield 'event: message_delta\ndata: {"answer": "<think>secret</think>你好"}\n\n'.encode("utf-8")
                yield 'event: message_end\ndata: {"answer": "<think>secret</think>你好，Python", "usage": {"prompt_tokens": 12, "completion_tokens": 20}, "conversation_id": "dify-c-1"}\n\n'.encode("utf-8")

            frames1 = [chunk async for chunk in wrap_stream_with_persistence(turn1_stream(), _ctx("sess-multi", "Z-第一个问题"))]
            end_payload = json.loads(frames1[-1].decode("utf-8").split("data: ", 1)[1])
            assert end_payload["persisted"] is True
            assert end_payload["session_id"] == "sess-multi"

            async def turn2_stream():
                yield 'event: message_delta\ndata: {"answer": "第二轮回答"}\n\n'.encode("utf-8")
                yield 'event: workflow_finished\ndata: {"data": {"outputs": {"answer": "第二轮回答"}}, "usage": {"prompt_tokens": 8, "completion_tokens": 10}}\n\n'.encode("utf-8")

            frames2 = [chunk async for chunk in wrap_stream_with_persistence(turn2_stream(), _ctx("sess-multi", "A-第二个问题"))]
            wf_payload = json.loads(frames2[-1].decode("utf-8").split("data: ", 1)[1])
            assert wf_payload["persisted"] is True

            async with factory() as db:
                sess = (
                    await db.execute(select(ZntConversationSession).where(ZntConversationSession.session_id == "sess-multi"))
                ).scalar_one()
                assert sess.first_question == "Z-第一个问题"
                assert sess.last_question == "A-第二个问题"
                assert sess.last_answer == "第二轮回答"
                assert sess.turns == 2
                assert sess.status == "completed"
                assert sess.prompt_tokens == 20
                assert sess.completion_tokens == 30
                assert sess.dify_conversation_id == "dify-c-1"

                conv_rows = (
                    await db.execute(select(ZntConversation).order_by(ZntConversation.id.asc()))
                ).scalars().all()
                assert [r.content for r in conv_rows] == [
                    "Z-第一个问题",
                    "你好，Python",
                    "A-第二个问题",
                    "第二轮回答",
                ]

                usage_page = await get_agent_usage_list(db, keyword="Python")
                assert usage_page["total"] == 1
                item = usage_page["items"][0]
                assert item["question"] == "Z-第一个问题"
                assert item["answer"] == "第二轮回答"
                assert item["additional_data"]["turns"] == 2

                stats = await get_agent_usage_statistics(db, class_name="高一1班")
                assert stats["total_usage"] == 1
                assert stats["active_students"] == 1
                assert stats["active_agents"] == 1
                assert stats["today_usage"] == 1

    asyncio.run(scenario())


def test_stream_persistence_handles_truncated_and_empty_error_or_cancel(monkeypatch):
    async def scenario():
        async with persistence_env() as factory:
            import app.services.agents.chat_persistence as cp

            monkeypatch.setattr(cp, "AsyncSessionLocal", factory)

            async def partial_then_error():
                yield 'event: message_delta\ndata: {"answer": "半截输出"}\n\n'.encode("utf-8")
                yield 'event: error\ndata: {"error": "upstream_down", "message": "失败"}\n\n'.encode("utf-8")

            frames = [chunk async for chunk in wrap_stream_with_persistence(partial_then_error(), _ctx("sess-trunc", "未完问题"))]
            assert len(frames) == 2

            async def empty_then_error():
                yield 'event: error\ndata: {"error": "upstream_down", "message": "失败"}\n\n'.encode("utf-8")

            _ = [chunk async for chunk in wrap_stream_with_persistence(empty_then_error(), _ctx("sess-empty", "空问题"))]

            async def cancelled_after_delta():
                yield 'event: message_delta\ndata: {"answer": "停止前部分回答"}\n\n'.encode("utf-8")
                raise asyncio.CancelledError()

            with pytest.raises(asyncio.CancelledError):
                async for _ in wrap_stream_with_persistence(cancelled_after_delta(), _ctx("sess-cancel", "中止问题")):
                    pass

            async with factory() as db:
                rows = (await db.execute(select(ZntConversationSession))).scalars().all()
                by_id = {r.session_id: r for r in rows}
                assert set(by_id.keys()) == {"sess-trunc", "sess-cancel"}
                assert by_id["sess-trunc"].status == "truncated"
                assert by_id["sess-trunc"].last_answer == "半截输出"
                assert by_id["sess-cancel"].status == "truncated"
                assert by_id["sess-cancel"].last_answer == "停止前部分回答"

    asyncio.run(scenario())


def test_ownership_enforcement_and_usage_deduplication(monkeypatch):
    async def scenario():
        async with persistence_env() as factory:
            import app.services.agents.chat_persistence as cp

            monkeypatch.setattr(cp, "AsyncSessionLocal", factory)

            async with factory() as db:
                # 学生 11 写入会话 sess-owned
                first = await create_agent_usage(
                    db,
                    agent_id=7,
                    user_id=11,
                    question="我的问题",
                    answer="我的回答",
                    session_id="sess-owned",
                )
                # 60 秒内重复 POST /usage 同内容不重复插明细行
                dup = await create_agent_usage(
                    db,
                    agent_id=7,
                    user_id=11,
                    question="我的问题",
                    answer="我的回答",
                    session_id="sess-owned",
                )
                assert dup["id"] == first["id"]
                rows = (await db.execute(select(ZntConversation))).scalars().all()
                assert len(rows) == 2

            # 学生 22 尝试向 sess-owned 发起流式对话或 POST /usage，必须均被 403 拦截
            app = FastAPI()
            app.include_router(stream_api.router, prefix="/ai-agents")
            app.include_router(usage_api.router, prefix="/ai-agents")

            async def student_22():
                return {"id": 22, "role_code": "student", "full_name": "李四", "username": "stu22"}

            async def get_test_db():
                async with factory() as s:
                    yield s

            app.dependency_overrides[stream_api.require_registered_user] = student_22
            app.dependency_overrides[usage_api.require_registered_user] = student_22
            app.dependency_overrides[stream_api.get_db] = get_test_db
            app.dependency_overrides[usage_api.get_db] = get_test_db

            import app.services.agents.chat_stream as cs

            async def fake_prepare(*_a, **_kw):
                return SimpleNamespace(provider=SimpleNamespace(), circuit_key="c", chat_messages=[], model="m", agent_name="编程助教")

            monkeypatch.setattr(cs, "prepare_agent_stream", fake_prepare)
            monkeypatch.setattr(stream_api, "_enforce_stream_rate_limit", lambda _u: asyncio.sleep(0))

            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
                stream_resp = await client.post(
                    "/ai-agents/stream",
                    json={"agent_id": 7, "message": "偷写", "session_id": "sess-owned", "persist": True},
                )
                assert stream_resp.status_code == 403
                assert stream_resp.json()["detail"]["error"] == "session_forbidden"

                # 无 session_id 或 persist=False 的演示流放行且零落库
                async def demo_gen(*_a, **_kw):
                    yield b'event: message_delta\ndata: {"answer": "demo"}\n\n'
                    yield b'event: message_end\ndata: {"answer": "demo"}\n\n'

                monkeypatch.setattr(cs, "stream_agent_chat", demo_gen)
                demo_resp = await client.post(
                    "/ai-agents/stream",
                    json={"agent_id": 7, "message": "演示提问", "session_id": "sess-owned", "persist": False},
                )
                assert demo_resp.status_code == 200
                assert "persisted" not in demo_resp.text

                usage_resp = await client.post(
                    "/ai-agents/usage",
                    json={"agent_id": 7, "question": "偷写", "answer": "a", "session_id": "sess-owned"},
                )
                assert usage_resp.status_code == 403

            async with factory() as db:
                total_rows = (await db.execute(select(ZntConversation))).scalars().all()
                assert len(total_rows) == 2

    asyncio.run(scenario())


def test_stream_persistence_dedupes_dify_agent_message_and_trailing_message(monkeypatch):
    async def scenario():
        async with persistence_env() as factory:
            import app.services.agents.chat_persistence as cp

            monkeypatch.setattr(cp, "AsyncSessionLocal", factory)

            async def dify_agent_stream():
                yield 'data: {"event": "agent_message", "answer": "你好！今天"}\n\n'.encode("utf-8")
                yield 'data: {"event": "agent_message", "answer": "做图形打印。"}\n\n'.encode("utf-8")
                yield 'data: {"event": "message", "answer": "你好！今天做图形打印。"}\n\n'.encode("utf-8")
                yield 'data: {"event": "message_end"}\n\n'.encode("utf-8")

            frames = [
                chunk
                async for chunk in wrap_stream_with_persistence(
                    dify_agent_stream(), _ctx("sess-dify-agent", "怎么打印图形")
                )
            ]
            end_payload = json.loads(frames[-1].decode("utf-8").split("data: ", 1)[1])
            assert end_payload["persisted"] is True

            async with factory() as db:
                sess = (
                    await db.execute(
                        select(ZntConversationSession).where(
                            ZntConversationSession.session_id == "sess-dify-agent"
                        )
                    )
                ).scalar_one()
                assert sess.last_answer == "你好！今天做图形打印。"
                answer_row = (
                    await db.execute(
                        select(ZntConversation).where(
                            ZntConversation.session_id == "sess-dify-agent",
                            ZntConversation.message_type == "answer",
                        )
                    )
                ).scalar_one()
                assert answer_row.content == "你好！今天做图形打印。"

    asyncio.run(scenario())
