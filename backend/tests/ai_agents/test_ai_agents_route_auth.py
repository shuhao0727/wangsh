import asyncio
import inspect
from types import SimpleNamespace

from fastapi.params import Depends

import app.core.deps as deps
import app.api.endpoints.agents.ai_agents.crud as crud_api
import app.api.endpoints.agents.ai_agents.usage as usage_api
import app.api.endpoints.agents.ai_agents.conversations as conversations_api
import app.api.endpoints.agents.ai_agents.group_discussion as group_discussion_api
import app.api.endpoints.agents.ai_agents.stream as stream_api
import app.api.endpoints.agents.model_discovery as model_discovery_api


def _assert_depends_on(func, parameter_name, dependency):
    sig = inspect.signature(func)
    default = sig.parameters[parameter_name].default
    assert isinstance(default, Depends)
    assert default.dependency is dependency


def test_usage_routes_require_admin():
    _assert_depends_on(usage_api.read_agent_usage, "_", deps.require_admin)
    _assert_depends_on(usage_api.read_agent_usage_statistics, "_", deps.require_admin)


def test_usage_create_requires_login():
    _assert_depends_on(usage_api.create_usage_record, "current_user", deps.require_registered_user)


def test_model_discovery_discover_routes_require_admin():
    _assert_depends_on(model_discovery_api.discover_models, "_", deps.require_admin)
    _assert_depends_on(model_discovery_api.discover_models_by_agent, "_", deps.require_admin)


def test_model_discovery_preset_models_requires_admin():
    _assert_depends_on(model_discovery_api.get_preset_models, "_user", deps.require_admin)


def test_model_discovery_detect_provider_requires_admin():
    _assert_depends_on(model_discovery_api.detect_provider_from_endpoint, "_user", deps.require_admin)


def test_model_discovery_supported_providers_requires_admin():
    _assert_depends_on(model_discovery_api.get_supported_providers, "_user", deps.require_admin)


def test_ai_agents_crud_routes_require_admin():
    _assert_depends_on(crud_api.read_agents, "_", deps.require_admin)
    _assert_depends_on(crud_api.get_agents_statistics, "_", deps.require_admin)
    _assert_depends_on(crud_api.read_agent, "_", deps.require_admin)
    _assert_depends_on(crud_api.create_new_agent, "_", deps.require_admin)
    _assert_depends_on(crud_api.update_existing_agent, "_", deps.require_admin)
    _assert_depends_on(crud_api.delete_existing_agent, "_", deps.require_admin)
    _assert_depends_on(crud_api.test_agent_connection, "_", deps.require_admin)


def test_active_agents_requires_registered_login():
    _assert_depends_on(crud_api.read_active_agents, "current_user", deps.require_registered_user)


def test_conversation_routes_require_registered_login():
    _assert_depends_on(conversations_api.list_conversations, "current_user", deps.require_registered_user)
    _assert_depends_on(conversations_api.get_conversation, "current_user", deps.require_registered_user)


def test_chat_stream_requires_registered_login():
    _assert_depends_on(stream_api.stream_agent_chat_endpoint, "current_user", deps.require_registered_user)


def test_group_discussion_public_config_is_not_anonymous():
    _assert_depends_on(group_discussion_api.get_public_config, "current_user", deps.require_registered_user)
    _assert_depends_on(
        group_discussion_api.stream_public_config,
        "current_user",
        deps.require_registered_user_sse,
    )


def test_registered_user_dependency_rejects_guest_role():
    try:
        asyncio.run(deps.require_registered_user({"id": 99, "role_code": "guest"}))
    except deps.HTTPException as exc:
        assert exc.status_code == 403
    else:
        raise AssertionError("guest role must not access agent features")


def test_registered_user_dependency_allows_supported_roles():
    for role_code in ("student", "teacher", "admin", "super_admin"):
        user = {"id": 99, "role_code": role_code}
        assert asyncio.run(deps.require_registered_user(user)) == user


class _FakeResult:
    def __init__(self, value):
        self._value = value

    def scalar_one_or_none(self):
        return self._value


class _FakeDB:
    async def execute(self, _stmt):
        # create_usage_record 仅需要确认 agent 存在
        return _FakeResult(SimpleNamespace(id=7))


def test_create_usage_record_forces_current_user_id(monkeypatch):
    captured = {}

    async def fake_create_agent_usage(db, **kwargs):
        captured.update(kwargs)
        return {
            "id": 1,
            "user_id": kwargs["user_id"],
            "moxing_id": kwargs["agent_id"],
        }

    monkeypatch.setattr(usage_api, "create_agent_usage", fake_create_agent_usage)

    usage_in = usage_api.AgentUsageCreate(
        agent_id=7,
        user_id=99999,  # 模拟前端篡改
        question="q",
        answer="a",
        used_at="1999-01-01T00:00:00Z",  # 模拟客户端电脑时间错误
    )

    result = asyncio.run(
        usage_api.create_usage_record(
            usage_in=usage_in,
            db=_FakeDB(),
            current_user={"id": 12345, "role_code": "student"},
        )
    )

    assert captured["user_id"] == 12345
    assert captured["agent_id"] == 7
    assert "used_at" not in captured
    assert result["user_id"] == 12345


def test_create_usage_record_does_not_require_client_user_id(monkeypatch):
    captured = {}

    async def fake_create_agent_usage(db, **kwargs):
        captured.update(kwargs)
        return {
            "id": 1,
            "user_id": kwargs["user_id"],
            "moxing_id": kwargs["agent_id"],
        }

    monkeypatch.setattr(usage_api, "create_agent_usage", fake_create_agent_usage)

    usage_in = usage_api.AgentUsageCreate(
        agent_id=7,
        question="q",
        answer="a",
    )

    result = asyncio.run(
        usage_api.create_usage_record(
            usage_in=usage_in,
            db=_FakeDB(),
            current_user={"id": 12345, "role_code": "student"},
        )
    )

    assert captured["user_id"] == 12345
    assert "used_at" not in captured
    assert result["user_id"] == 12345


def test_read_active_agents_returns_minimal_student_dto(monkeypatch):
    fake_agent = SimpleNamespace(
        id=7,
        name="课堂助教",
        agent_type="dify",
        description="公开说明",
        model_name="deepseek-chat",
        system_prompt="SECRET_SYSTEM_PROMPT",
        api_endpoint="http://10.0.0.5:5001/v1",
        api_key="sk-secret-value",
        api_key_last4="alue",
        has_api_key=True,
        is_active=True,
        is_deleted=False,
    )

    async def fake_get_active_agents(_db):
        return [fake_agent]

    monkeypatch.setattr(crud_api, "get_active_agents", fake_get_active_agents)

    result = asyncio.run(
        crud_api.read_active_agents(
            db=object(),
            current_user={"id": 12345, "role_code": "student"},
        )
    )

    assert len(result) == 1
    dumped = result[0].model_dump()
    assert set(dumped.keys()) == {
        "id",
        "name",
        "agent_name",
        "agent_type",
        "description",
        "model_name",
        "is_active",
    }
    assert dumped == {
        "id": 7,
        "name": "课堂助教",
        "agent_name": "课堂助教",
        "agent_type": "dify",
        "description": "公开说明",
        "model_name": "deepseek-chat",
        "is_active": True,
    }
    for forbidden in ("system_prompt", "api_endpoint", "api_key", "api_key_last4", "has_api_key"):
        assert forbidden not in dumped


def test_usage_create_and_statistics_use_version_counter_without_scan(monkeypatch):
    store = {}
    calls = {"clear_pattern": 0, "increment": [], "set": []}

    async def fake_get(key):
        return store.get(key)

    async def fake_set(key, value, expire_seconds=None):
        store[key] = value
        calls["set"].append((key, expire_seconds))
        return True

    async def fake_increment(key, amount=1):
        calls["increment"].append((key, amount))
        store[key] = int(store.get(key, 0)) + amount
        return store[key]

    async def forbid_clear_pattern(_pattern):
        calls["clear_pattern"] += 1
        raise AssertionError("POST /usage must not call cache.clear_pattern")

    monkeypatch.setattr(usage_api.cache, "get", fake_get)
    monkeypatch.setattr(usage_api.cache, "set", fake_set)
    monkeypatch.setattr(usage_api.cache, "increment", fake_increment)
    monkeypatch.setattr(usage_api.cache, "clear_pattern", forbid_clear_pattern)

    stats_calls = 0

    async def fake_stats(_db, **_kwargs):
        nonlocal stats_calls
        stats_calls += 1
        return {
            "total_questions": stats_calls,
            "unique_students": 1,
            "unique_agents": 1,
            "avg_response_time_ms": 120.0,
            "active_students": [],
            "agent_usage": [],
            "daily_usage": [],
        }

    async def fake_create_agent_usage(_db, **kwargs):
        return {"id": 1, "user_id": kwargs["user_id"], "moxing_id": kwargs["agent_id"]}

    monkeypatch.setattr(usage_api, "get_agent_usage_statistics", fake_stats)
    monkeypatch.setattr(usage_api, "create_agent_usage", fake_create_agent_usage)

    res1 = asyncio.run(
        usage_api.read_agent_usage_statistics(
            db=object(),
            keyword=None,
            student_id=None,
            student_name=None,
            class_name=None,
            grade=None,
            agent_name=None,
            start_date=None,
            end_date=None,
            _={"role_code": "admin"},
        )
    )
    res2 = asyncio.run(
        usage_api.read_agent_usage_statistics(
            db=object(),
            keyword=None,
            student_id=None,
            student_name=None,
            class_name=None,
            grade=None,
            agent_name=None,
            start_date=None,
            end_date=None,
            _={"role_code": "admin"},
        )
    )
    assert res1["total_questions"] == 1
    assert res2["total_questions"] == 1
    assert stats_calls == 1
    assert calls["set"][0][1] == 30

    asyncio.run(
        usage_api.create_usage_record(
            usage_in=usage_api.AgentUsageCreate(agent_id=7, question="q", answer="a"),
            db=_FakeDB(),
            current_user={"id": 12345, "role_code": "student"},
        )
    )
    assert calls["clear_pattern"] == 0
    assert calls["increment"] == [(usage_api._USAGE_STATS_VERSION_KEY, 1)]

    res3 = asyncio.run(
        usage_api.read_agent_usage_statistics(
            db=object(),
            keyword=None,
            student_id=None,
            student_name=None,
            class_name=None,
            grade=None,
            agent_name=None,
            start_date=None,
            end_date=None,
            _={"role_code": "admin"},
        )
    )
    assert res3["total_questions"] == 2
    assert stats_calls == 2
