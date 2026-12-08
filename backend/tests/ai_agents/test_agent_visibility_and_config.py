"""Step 2.2：智能体可见性拆分、缓存一致性与配置精修单元测试。"""

import asyncio
import importlib.util
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest
from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core import pubsub
from app.api.endpoints.agents.ai_agents import router as ai_agents_router
from app.models import User
from app.models.agents.ai_agent import AIAgent
from app.schemas.agents import AIAgentUpdate, AIServiceProvider, AgentTestRequest
from app.services.agents import agent_testing, chat_common, chat_stream
from app.services.agents import ai_agent as ai_agent_svc
from app.services.agents.model_discovery import ModelDiscoveryService, _DEFAULT_PATH_PREFIXES
from app.services.agents.providers import chat_completions_endpoint, detect_flags

_spec = importlib.util.spec_from_file_location(
    "ai_visibility_isolated_fixture",
    Path(__file__).parents[1] / "auth/test_logout_revocation_isolated.py",
)
_fixture = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_fixture)
isolated = _fixture.isolated


def _make_memory_db():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    factory = async_sessionmaker(engine, expire_on_commit=False)
    return engine, factory


def test_get_active_agents_filters_to_student_visible_and_active():
    async def scenario():
        engine, factory = _make_memory_db()
        try:
            async with engine.begin() as conn:
                await conn.run_sync(lambda sync_conn: AIAgent.__table__.create(sync_conn))

            async with factory() as db:
                db.add_all([
                    AIAgent(name="学生可见启用", agent_type="general", is_active=True, visibility="student", is_deleted=False),
                    AIAgent(name="后台专用启用", agent_type="general", is_active=True, visibility="backend_only", is_deleted=False),
                    AIAgent(name="学生可见停用", agent_type="general", is_active=False, visibility="student", is_deleted=False),
                    AIAgent(name="已删除学生可见", agent_type="general", is_active=True, visibility="student", is_deleted=True),
                ])
                await db.commit()

                active = await ai_agent_svc.get_active_agents(db)
                assert [a.name for a in active] == ["学生可见启用"]
        finally:
            await engine.dispose()

    asyncio.run(scenario())


def test_prepare_stream_enforces_visibility_idor_guard():
    async def scenario():
        engine, factory = _make_memory_db()
        ai_agent_svc._AGENT_CACHE.clear()
        try:
            async with engine.begin() as conn:
                await conn.run_sync(lambda sync_conn: AIAgent.__table__.create(sync_conn))

            async with factory() as db:
                hidden = AIAgent(
                    name="阅卷专用",
                    agent_type="general",
                    model_name="deepseek-chat",
                    api_endpoint="https://api.deepseek.com/v1",
                    api_key="sk-test-12345678",
                    has_api_key=True,
                    is_active=True,
                    visibility="backend_only",
                    is_deleted=False,
                )
                db.add(hidden)
                await db.commit()
                await db.refresh(hidden)

                with pytest.raises(chat_stream._StreamSetupError) as exc:
                    await chat_stream.prepare_agent_stream(
                        db,
                        int(hidden.id),
                        "你好",
                        require_student_visible=True,
                    )
                assert exc.value.err["error"] == "agent_forbidden"

                with pytest.raises(ValueError, match="agent_forbidden"):
                    await chat_common.prepare_chat_context(
                        db,
                        int(hidden.id),
                        "你好",
                        require_student_visible=True,
                    )

                ctx = await chat_common.prepare_chat_context(
                    db,
                    int(hidden.id),
                    "你好",
                    require_student_visible=False,
                )
                assert ctx.agent.name == "阅卷专用"
        finally:
            ai_agent_svc._AGENT_CACHE.clear()
            await engine.dispose()

    asyncio.run(scenario())


def test_stream_endpoint_blocks_student_from_backend_only_agent_with_403(isolated, monkeypatch):
    async def run():
        async with isolated() as h:
            h.app.include_router(ai_agents_router, prefix="/api/v1/ai-agents")
            async with h.db_factory() as db:
                await db.run_sync(lambda s: AIAgent.__table__.create(s.connection(), checkfirst=True))
                hidden = AIAgent(
                    name="后台阅卷",
                    agent_type="general",
                    model_name="deepseek-chat",
                    api_endpoint="https://api.deepseek.com/v1",
                    api_key="sk-test-12345678",
                    has_api_key=True,
                    is_active=True,
                    visibility="backend_only",
                    is_deleted=False,
                )
                db.add(hidden)
                await db.commit()
                await db.refresh(hidden)
                agent_id = int(hidden.id)

            pair = await h.login()
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=h.app, client=("192.0.2.10", 12345)),
                base_url="http://isolated.invalid",
                headers={"Authorization": f"Bearer {pair['access_token']}"},
            ) as client:
                student_resp = await client.post(
                    "/api/v1/ai-agents/stream",
                    json={"agent_id": agent_id, "message": "hello"},
                )
                assert student_resp.status_code == 403
                assert student_resp.json()["detail"]["error"] == "agent_forbidden"

            # 管理员可调用同一后台智能体（仅验证权限放行到后续校验/流式准备，不访问外网）
            async with h.db_factory() as db:
                await db.execute(update(User).where(User.id == 1).values(role_code="admin"))
                await db.commit()

            observed_flags = []
            real_prepare = chat_stream.prepare_agent_stream

            async def spy_prepare(db, aid, msg, *, history=None, allow_inactive=False, require_student_visible=False):
                observed_flags.append(require_student_visible)
                raise chat_stream._StreamSetupError({"error": "missing_endpoint", "message": "stop-before-net"})

            monkeypatch.setattr(chat_stream, "prepare_agent_stream", spy_prepare)
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=h.app, client=("192.0.2.10", 12345)),
                base_url="http://isolated.invalid",
                headers={"Authorization": f"Bearer {pair['access_token']}"},
            ) as client:
                admin_resp = await client.post(
                    "/api/v1/ai-agents/stream",
                    json={"agent_id": agent_id, "message": "hello"},
                )
            assert admin_resp.status_code == 409
            assert observed_flags == [False]
            assert callable(real_prepare)

    asyncio.run(run())


def test_test_agent_allows_inactive_and_backend_only(monkeypatch):
    async def scenario():
        inactive_agent = SimpleNamespace(
            id=9,
            name="停用测试",
            agent_type="general",
            model_name="deepseek-chat",
            api_endpoint="https://api.deepseek.com/v1",
            api_key_encrypted=None,
            api_key="sk-test-12345678",
            is_active=False,
            visibility="backend_only",
        )

        async def fake_get_agent(_db, _aid, use_cache=True):
            return inactive_agent

        async def allow_outbound(_url):
            return None

        called_urls = []

        class _MockResp:
            status_code = 200

            def json(self):
                return {"data": [{"id": "deepseek-chat"}]}

        class _MockClient:
            def __init__(self, **_kwargs):
                pass

            async def __aenter__(self):
                return self

            async def __aexit__(self, *_args):
                return False

            async def get(self, url, headers=None, **_kwargs):
                called_urls.append(url)
                return _MockResp()

            async def post(self, url, headers=None, json=None, **_kwargs):
                called_urls.append(url)
                return _MockResp()

        import httpx as httpx_mod
        from app.services.agents import endpoint_security

        monkeypatch.setattr(ai_agent_svc, "get_agent", fake_get_agent)
        monkeypatch.setattr(endpoint_security, "assert_agent_outbound_endpoint", allow_outbound)
        monkeypatch.setattr(httpx_mod, "AsyncClient", _MockClient)

        res = await ai_agent_svc.test_agent(object(), AgentTestRequest(agent_id=9, test_message="hi"))
        assert res.success is True
        assert "https://api.deepseek.com/v1/models" in called_urls[0]

    asyncio.run(scenario())


def test_update_agent_clears_optional_fields_and_api_key_and_cache_after_commit(monkeypatch):
    async def scenario():
        engine, factory = _make_memory_db()
        ai_agent_svc._AGENT_CACHE.clear()
        events = []
        try:
            async with engine.begin() as conn:
                await conn.run_sync(lambda sync_conn: AIAgent.__table__.create(sync_conn))

            async with factory() as db:
                agent = AIAgent(
                    name="可清空配置",
                    agent_type="general",
                    description="初始描述",
                    model_name="gpt-4o",
                    system_prompt="初始提示词",
                    api_endpoint="https://api.openai.com/v1",
                    api_key="sk-legacy-12345678",
                    api_key_last4="5678",
                    has_api_key=True,
                    is_active=True,
                    visibility="student",
                    is_deleted=False,
                )
                db.add(agent)
                await db.commit()
                await db.refresh(agent)
                aid = int(agent.id)

            async with factory() as db:
                # use_cache=False 不得回填缓存
                uncached = await ai_agent_svc.get_agent(db, aid, use_cache=False)
                assert uncached is not None
                assert aid not in ai_agent_svc._AGENT_CACHE

                # 先走缓存读入一条，再测试 commit 后才清缓存 + pubsub 通知
                cached = await ai_agent_svc.get_agent(db, aid, use_cache=True)
                assert cached is not None and aid in ai_agent_svc._AGENT_CACHE

                async def spy_publish(channel, payload):
                    events.append((channel, payload))

                monkeypatch.setattr(pubsub, "publish", spy_publish)

                orig_commit = db.commit
                cache_during_commit = []

                async def tracked_commit():
                    cache_during_commit.append(aid in ai_agent_svc._AGENT_CACHE)
                    await orig_commit()

                monkeypatch.setattr(db, "commit", tracked_commit)

                updated = await ai_agent_svc.update_agent(
                    db,
                    aid,
                    AIAgentUpdate(
                        description="",
                        model_name="",
                        system_prompt=None,
                        clear_api_key=True,
                        visibility="backend_only",
                    ),
                )
                assert updated is not None
                assert updated.description is None
                assert updated.model_name is None
                assert updated.system_prompt is None
                assert updated.has_api_key is False
                assert updated.api_key_last4 is None
                assert updated.visibility == "backend_only"
                # commit 前尚未清理，commit 后才清缓存并发布 pubsub
                assert cache_during_commit == [True]
                assert aid not in ai_agent_svc._AGENT_CACHE
                assert events == [("agent_cache_invalidate", {"agent_id": aid})]
        finally:
            ai_agent_svc._AGENT_CACHE.clear()
            await engine.dispose()

    asyncio.run(scenario())


def test_provider_discovery_azure_anthropic_volcengine_fixes(monkeypatch):
    import ipaddress
    from app.services.agents import endpoint_security

    monkeypatch.setattr(
        endpoint_security,
        "_resolve_host_addresses_sync",
        lambda _host: [ipaddress.ip_address("93.184.216.34")],
    )
    md = ModelDiscoveryService()
    azure_detected = md._match_provider("https://my-school.openai.azure.com/openai/deployments/gpt4")
    assert azure_detected.provider == AIServiceProvider.AZURE

    assert _DEFAULT_PATH_PREFIXES[AIServiceProvider.ANTHROPIC] == "/v1"
    assert md.normalize_api_endpoint("https://api.anthropic.com", AIServiceProvider.ANTHROPIC) == "https://api.anthropic.com/v1"

    anth_ctx = agent_testing.AgentProviderContext(
        api_endpoint="https://api.anthropic.com/v1/messages",
        flags=detect_flags("https://api.anthropic.com/v1/messages"),
        is_dify=False,
    )
    anth_agent = SimpleNamespace(api_key_encrypted=None, api_key="sk-ant-test")
    headers = agent_testing.build_test_headers(anth_agent, anth_ctx)
    assert headers["x-api-key"] == "sk-ant-test"
    assert headers["anthropic-version"] == "2023-06-01"
    assert agent_testing.join_api_url(anth_ctx.api_endpoint, "/v1/models") == "https://api.anthropic.com/v1/models"
    assert chat_completions_endpoint("https://api.anthropic.com", anth_ctx.flags) == "https://api.anthropic.com/v1/messages"

    volc_flags = detect_flags("https://ark.cn-shanghai.volces.com")
    assert volc_flags["is_volcengine"] is True
    assert (
        chat_completions_endpoint("https://ark.cn-shanghai.volces.com", volc_flags)
        == "https://ark.cn-shanghai.volces.com/api/v3/chat/completions"
    )
