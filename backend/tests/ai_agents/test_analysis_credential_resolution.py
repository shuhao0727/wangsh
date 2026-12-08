"""分析端点凭据解析回归测试。"""

import asyncio
from types import SimpleNamespace

from app.api.endpoints.agents.ai_agents import analysis as analysis_api
from app.api.endpoints.agents.ai_agents import analysis_helpers
from app.services.agents.providers.common import resolve_credentials


class _AgentResult:
    def __init__(self, agent):
        self._agent = agent

    def scalar_one_or_none(self):
        return self._agent


class _FakeDb:
    def __init__(self, agent):
        self.agent = agent
        self.queried_agent_ids = []

    async def execute(self, statement):
        params = statement.compile().params
        self.queried_agent_ids.extend(
            value
            for value in params.values()
            if isinstance(value, int) and not isinstance(value, bool)
        )
        return _AgentResult(self.agent)


def _agent():
    return SimpleNamespace(
        id=99,
        name="分析助教",
        is_active=True,
        api_endpoint="https://api.example.com/v1/",
        agent_type="openai",
        model_name="gpt-4o",
        api_key_encrypted=None,
        api_key="sk-test",
    )


def test_resolve_credentials_is_used_by_analysis_helpers():
    assert analysis_helpers.resolve_credentials is resolve_credentials


def test_resolve_analysis_agent_credentials_normalizes_endpoint():
    db = _FakeDb(_agent())
    creds = asyncio.run(
        analysis_api._resolve_analysis_agent_credentials(
            db,
            analysis_agent_id=99,
            role="hotspot_question_classification",
        )
    )

    assert db.queried_agent_ids == [99]
    assert creds["enabled"] is True
    assert creds["api_endpoint"] == "https://api.example.com/v1"
    assert creds["api_key"] == "sk-test"
    assert creds["agent_type"] == "openai"
    assert creds["agent_model"] == "gpt-4o"


def test_resolve_analysis_agent_credentials_handles_missing_agent():
    creds = asyncio.run(
        analysis_api._resolve_analysis_agent_credentials(
            _FakeDb(None),
            analysis_agent_id=99,
            role="hotspot_question_classification",
        )
    )

    assert creds["enabled"] is False
    assert creds["public"]["status"] == "missing"


def test_analysis_module_keeps_its_split_reexport_surface():
    """拆分回导属性契约保持可用（仅保留热点问题分析相关符号）。"""
    for name in (
        "_sse",
        "_analysis_window",
        "_serialize_teacher_marks",
        "_resolve_prompt_text",
        "_agent_public_payload",
        "_resolve_analysis_agent_credentials",
        "_hot_list_item",
        "_trend_top_themes",
        "save_hot_question_analysis_stream",
        "list_prompt_templates",
        "create_prompt_template",
        "update_prompt_template",
        "delete_prompt_template",
        "router",
    ):
        assert hasattr(analysis_api, name), f"analysis 模块丢失了回导名字：{name}"
