"""Phase 1 Step 1.2B 并发韧性与连接池回归测试（全合成替身，无外网/真实 Redis/PG）。"""

import asyncio
import ipaddress
import time
from types import SimpleNamespace

import httpx
import pytest
from fastapi import FastAPI

import app.api.endpoints.agents.ai_agents.analysis_helpers as analysis_helpers
import app.api.endpoints.agents.ai_agents.analysis_streams as analysis_streams
import app.api.endpoints.agents.ai_agents.stream as stream_api
import app.services.agents.chat_blocking as chat_blocking
import app.services.agents.chat_common as chat_common
import app.services.agents.chat_stream as chat_stream
import app.services.agents.endpoint_security as endpoint_security
import app.services.agents.group_discussion.analysis_service as gd_analysis
from app.core.config import settings
from app.core import deps
from app.schemas.agents import HotQuestionAnalysisSaveRequest
from app.services.agents.chat_stream_dify_helpers import _lease_checked_chunks
from app.services.agents.dify_concurrency import (
    DifyConcurrencyBusy,
    DifyConcurrencyUnavailable,
)
from app.services.agents.providers.circuit_breaker import (
    CircuitBreaker,
    should_trip_breaker_for_status,
)
from app.services.agents.providers.dify_provider import DifyProvider
from app.services.agents.providers.openai_provider import OpenAIProvider
from app.utils.rate_limit import rate_limiter


@pytest.fixture(autouse=True)
def _mock_public_dns(monkeypatch):
    async def fake_resolve(host):
        try:
            return [ipaddress.ip_address(host)]
        except ValueError:
            return [ipaddress.ip_address("93.184.216.34")]

    monkeypatch.setattr(endpoint_security, "_resolve_host_addresses_async", fake_resolve)


class _DummyLease:
    def __init__(self, events=None, busy=False):
        self.held = False
        self.events = events if events is not None else []
        self.busy = busy

    async def acquire(self):
        self.events.append("acquire")
        if self.busy:
            raise DifyConcurrencyBusy(retry_after=4)
        self.held = True
        return self

    def is_held(self):
        return self.held

    async def wait_lost(self):
        return False

    async def release(self):
        self.held = False
        self.events.append("release")


def test_circuit_breaker_half_open_single_probe_and_release(monkeypatch):
    now = [100.0]
    monkeypatch.setattr(time, "monotonic", lambda: now[0])
    cb = CircuitBreaker(failure_threshold=2, recovery_seconds=10.0, probe_timeout_seconds=30.0)
    key = "OpenAIProvider:agent:1"

    cb.record_failure(key)
    assert cb.is_open(key) is False
    cb.record_failure(key)
    assert cb.is_open(key) is True

    # 恢复期满：只放行第一个探针，第二个并发请求被拦下
    now[0] += 10.0
    assert cb.is_open(key) is False
    assert cb.is_open(key) is True

    # 非上游故障释放探针后，下一次请求仍保持单探针门控，无需重等 10s
    cb.release_probe(key)
    assert cb.is_open(key) is False
    assert cb.is_open(key) is True

    # 探针失败立即重新打开熔断窗口
    cb.record_failure(key)
    assert cb.is_open(key) is True

    # 超时僵死探针会被接管
    now[0] += 10.0
    assert cb.is_open(key) is False
    assert cb.is_open(key) is True
    now[0] += 30.0
    assert cb.is_open(key) is False
    assert cb.is_open(key) is True

    # 探针成功后彻底恢复关闭
    cb.record_success(key)
    assert cb.is_open(key) is False
    assert cb.is_open(key) is False


@pytest.mark.parametrize("status_code", [400, 401, 403, 404, 422])
def test_stream_and_blocking_do_not_trip_breaker_on_client_4xx(monkeypatch, status_code):
    assert should_trip_breaker_for_status(status_code) is False

    cb = CircuitBreaker(failure_threshold=1, recovery_seconds=30.0)
    monkeypatch.setattr("app.services.agents.chat_stream.breaker", cb)
    monkeypatch.setattr("app.services.agents.chat_stream_helpers.breaker", cb)
    monkeypatch.setattr("app.services.agents.chat_blocking.breaker", cb)

    # 先让电路进一次打开并恢复到半开探针态
    key = "OpenAIProvider:agent:41"
    cb.record_failure(key)
    cb._open_since[cb._key(key)] = time.monotonic() - 31.0

    def handler(_request):
        return httpx.Response(status_code, json={"error": {"message": "bad config"}})

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    monkeypatch.setattr(chat_stream, "get_http_client", lambda: client)

    prepared = chat_stream.PreparedAgentStream(
        provider=OpenAIProvider("https://api.openai.com/v1", "sk-bad"),
        circuit_key=key,
        chat_messages=[{"role": "user", "content": "hi"}],
        model="gpt-4o-mini",
    )

    async def run_stream():
        out = b"".join([c async for c in chat_stream.stream_agent_chat(None, 41, "hi", prepared=prepared)])
        await client.aclose()
        return out.decode("utf-8")

    output = asyncio.run(run_stream())
    assert f"provider_status_{status_code}" in output
    # 半开探针被归还而非重新打开整段冷却
    assert cb.is_open(key) is False
    cb.record_success(key)

    # 再测 blocking 非 Dify 路径同样不计入失败
    real_client = httpx.AsyncClient
    monkeypatch.setattr(
        chat_blocking.httpx,
        "AsyncClient",
        lambda **kw: real_client(transport=httpx.MockTransport(handler), **kw),
    )
    blocking_ctx = chat_common.PreparedChatContext(
        agent=SimpleNamespace(id=41),
        provider=OpenAIProvider("https://api.openai.com/v1", "sk-bad"),
        circuit_key=key,
        chat_messages=[{"role": "user", "content": "hi"}],
        model="gpt-4o-mini",
        api_endpoint="https://api.openai.com/v1",
        api_key="sk-bad",
    )
    with pytest.raises(ValueError, match=f"provider_status_{status_code}"):
        asyncio.run(chat_blocking.run_agent_chat_blocking(None, agent_id=41, message="hi", prepared=blocking_ctx))
    assert cb.is_open(key) is False


@pytest.mark.parametrize("finish_reason", ["length", "content_filter"])
def test_stream_finish_reason_limits_release_probe_without_tripping_breaker(monkeypatch, finish_reason):
    cb = CircuitBreaker(failure_threshold=1, recovery_seconds=30.0)
    monkeypatch.setattr("app.services.agents.chat_stream.breaker", cb)
    monkeypatch.setattr("app.services.agents.chat_stream_helpers.breaker", cb)
    key = f"OpenAIProvider:agent:{finish_reason}"
    cb.record_failure(key)
    cb._open_since[cb._key(key)] = time.monotonic() - 31.0

    sse_bytes = (
        f'data: {{"choices":[{{"delta":{{"content":"片段"}},"finish_reason":"{finish_reason}"}}]}}\n\n'
        'data: [DONE]\n\n'
    ).encode("utf-8")
    client = httpx.AsyncClient(
        transport=httpx.MockTransport(lambda _req: httpx.Response(200, content=sse_bytes))
    )
    monkeypatch.setattr(chat_stream, "get_http_client", lambda: client)
    prepared = chat_stream.PreparedAgentStream(
        provider=OpenAIProvider("https://api.openai.com/v1", "sk-ok"),
        circuit_key=key,
        chat_messages=[{"role": "user", "content": "hi"}],
        model="gpt-4o-mini",
    )

    async def run():
        out = b"".join([c async for c in chat_stream.stream_agent_chat(None, 42, "hi", prepared=prepared)])
        await client.aclose()
        return out.decode("utf-8")

    output = asyncio.run(run())
    assert finish_reason in output
    assert cb.is_open(key) is False


@pytest.mark.parametrize("status_code", [429, 503])
def test_stream_and_blocking_trip_breaker_on_5xx_and_429(monkeypatch, status_code):
    assert should_trip_breaker_for_status(status_code) is True
    cb = CircuitBreaker(failure_threshold=1, recovery_seconds=30.0)
    monkeypatch.setattr("app.services.agents.chat_stream.breaker", cb)
    monkeypatch.setattr("app.services.agents.chat_stream_helpers.breaker", cb)
    monkeypatch.setattr("app.services.agents.chat_blocking.breaker", cb)

    async def fast_sleep(_seconds):
        return None

    monkeypatch.setattr(chat_blocking.asyncio, "sleep", fast_sleep)

    client = httpx.AsyncClient(
        transport=httpx.MockTransport(lambda _req: httpx.Response(status_code, json={"error": "overload"}))
    )
    monkeypatch.setattr(chat_stream, "get_http_client", lambda: client)
    key1 = f"OpenAIProvider:agent:stream:{status_code}"
    prepared = chat_stream.PreparedAgentStream(
        provider=OpenAIProvider("https://api.openai.com/v1", "sk-ok"),
        circuit_key=key1,
        chat_messages=[{"role": "user", "content": "hi"}],
        model="gpt-4o-mini",
    )

    async def run_stream():
        out = b"".join([c async for c in chat_stream.stream_agent_chat(None, 1, "hi", prepared=prepared)])
        await client.aclose()
        return out

    asyncio.run(run_stream())
    assert cb.is_open(key1) is True

    real_client = httpx.AsyncClient
    monkeypatch.setattr(
        chat_blocking.httpx,
        "AsyncClient",
        lambda **kw: real_client(
            transport=httpx.MockTransport(lambda _req: httpx.Response(status_code, text="busy")),
            **kw,
        ),
    )
    key2 = f"OpenAIProvider:agent:blocking:{status_code}"
    blocking_ctx = chat_common.PreparedChatContext(
        agent=SimpleNamespace(id=2),
        provider=OpenAIProvider("https://api.openai.com/v1", "sk-ok"),
        circuit_key=key2,
        chat_messages=[{"role": "user", "content": "hi"}],
        model="gpt-4o-mini",
        api_endpoint="https://api.openai.com/v1",
        api_key="sk-ok",
    )
    with pytest.raises(ValueError, match=f"provider_status_{status_code}"):
        asyncio.run(chat_blocking.run_agent_chat_blocking(None, agent_id=2, message="hi", prepared=blocking_ctx))
    assert cb.is_open(key2) is True


def test_blocking_dify_uses_concurrency_lease_and_maps_busy(monkeypatch):
    cb = CircuitBreaker(failure_threshold=1, recovery_seconds=30.0)
    monkeypatch.setattr("app.services.agents.chat_blocking.breaker", cb)
    events = []

    monkeypatch.setattr(chat_blocking, "DifyConcurrencyLease", lambda *_a, **_kw: _DummyLease(events))
    real_client = httpx.AsyncClient
    monkeypatch.setattr(
        chat_blocking.httpx,
        "AsyncClient",
        lambda **kw: real_client(
            transport=httpx.MockTransport(lambda _req: httpx.Response(200, json={"answer": "ok"})),
            **kw,
        ),
    )
    ctx = chat_common.PreparedChatContext(
        agent=SimpleNamespace(id=7),
        provider=DifyProvider("https://dify.example.test/v1", "app-key"),
        circuit_key="DifyProvider:agent:7",
        chat_messages=[{"role": "user", "content": "hi"}],
        model="",
        api_endpoint="https://dify.example.test/v1",
        api_key="app-key",
    )
    answer = asyncio.run(chat_blocking.run_agent_chat_blocking(None, agent_id=7, message="hi", prepared=ctx))
    assert answer == "ok"
    assert events == ["acquire", "release"]

    # DifyConcurrencyBusy -> 转成 provider_status_429 且不熔断全班
    busy_events = []
    monkeypatch.setattr(
        chat_blocking,
        "DifyConcurrencyLease",
        lambda *_a, **_kw: _DummyLease(busy_events, busy=True),
    )
    with pytest.raises(ValueError, match="provider_status_429"):
        asyncio.run(chat_blocking.run_agent_chat_blocking(None, agent_id=7, message="hi", prepared=ctx))
    assert busy_events == ["acquire", "release"]
    assert cb.is_open("DifyProvider:agent:7") is False


def test_lease_checked_chunks_creates_single_wait_lost_and_aborts_on_loss():
    class _EventLease:
        def __init__(self):
            self.lost = False
            self.wait_lost_calls = 0
            self.event = asyncio.Event()

        def is_held(self):
            return not self.lost

        async def wait_lost(self):
            self.wait_lost_calls += 1
            await self.event.wait()
            return True

    async def five_chunks():
        for i in range(5):
            yield f"c{i}".encode("utf-8")

    async def collect_ok():
        lease = _EventLease()
        got = [c async for c in _lease_checked_chunks(five_chunks(), lease)]
        return got, lease.wait_lost_calls

    got, wait_calls = asyncio.run(collect_ok())
    assert got == [b"c0", b"c1", b"c2", b"c3", b"c4"]
    assert wait_calls == 1

    async def stalled_chunks(trigger):
        yield b"first"
        trigger.set()
        await asyncio.sleep(10)

    async def collect_lost():
        lease = _EventLease()

        async def driver():
            trigger = asyncio.Event()

            async def lose_soon():
                await trigger.wait()
                lease.lost = True
                lease.event.set()

            bg = asyncio.create_task(lose_soon())
            try:
                out = []
                with pytest.raises(DifyConcurrencyUnavailable):
                    async for c in _lease_checked_chunks(stalled_chunks(trigger), lease):
                        out.append(c)
                return out, lease.wait_lost_calls
            finally:
                bg.cancel()
                await asyncio.gather(bg, return_exceptions=True)

        return await asyncio.wait_for(driver(), timeout=1.0)

    partial, lost_calls = asyncio.run(collect_lost())
    assert partial == [b"first"]
    assert lost_calls == 1


def test_analysis_streams_release_db_before_llm_and_emit_keepalive(monkeypatch):
    monkeypatch.setattr(analysis_helpers, "ANALYSIS_KEEPALIVE_INTERVAL_SECONDS", 0.01)

    events_hot = []
    release_gate = asyncio.Event()

    class _HotDB:
        def add(self, obj):
            obj.id = 88
            events_hot.append("db.add")

        async def commit(self):
            events_hot.append("db.commit")

        async def refresh(self, _obj):
            events_hot.append("db.refresh")

        async def close(self):
            events_hot.append("db.close")

    async def fake_resolve_prompt(*_args, **_kwargs):
        events_hot.append("resolve_prompt")
        return "prompt"

    async def fake_hot_v2(*_args, **_kwargs):
        events_hot.append("hot_v2")
        return {"theme_count": 1, "summary": {}, "teacher_questions": [], "student_question_events": []}

    async def fake_creds(*_args, **_kwargs):
        events_hot.append("resolve_creds")
        return {
            "enabled": True,
            "api_endpoint": "https://api.example.com/v1",
            "api_key": "sk",
            "agent_type": "openai",
            "agent_model": "gpt-4o",
            "public": {"enabled": True},
        }

    async def slow_classify(*_args, **_kwargs):
        events_hot.append("llm_start")
        await asyncio.sleep(0.04)
        release_gate.set()
        events_hot.append("llm_end")
        return {"totals": {"responsive": 1}}

    monkeypatch.setattr(analysis_streams, "_resolve_prompt_text", fake_resolve_prompt)
    monkeypatch.setattr(analysis_streams, "analyze_hot_questions_v2", fake_hot_v2)
    monkeypatch.setattr(analysis_streams, "_resolve_analysis_agent_credentials", fake_creds)
    monkeypatch.setattr(analysis_streams, "classify_hot_questions", slow_classify)
    monkeypatch.setattr(analysis_streams, "classification_status", lambda _c: ("completed", None))

    async def run_hot():
        body = HotQuestionAnalysisSaveRequest(title="t", task_sheet="s", agent_id=1)
        resp = await analysis_streams.save_hot_question_analysis_stream(
            body, request=None, current_user={"id": 9, "role_code": "admin"}, db=_HotDB()
        )
        return b"".join([chunk async for chunk in resp.body_iterator]).decode("utf-8")

    out_hot = asyncio.run(run_hot())
    assert ":keepalive\n\n" in out_hot
    assert "event: saved" in out_hot
    assert events_hot.index("db.close") < events_hot.index("hot_v2")
    assert events_hot.index("resolve_creds") < events_hot.index("llm_start")
    assert events_hot[events_hot.index("resolve_creds") + 1] == "db.close"
    assert events_hot.index("llm_end") < events_hot.index("db.commit")


def test_group_discussion_analysis_releases_db_before_blocking_llm(monkeypatch):
    trace = []

    class _ExecResult:
        def __init__(self, scalar=None, items=None):
            self._scalar = scalar
            self._items = items or []

        def scalar_one_or_none(self):
            return self._scalar

        def scalars(self):
            return self

        def all(self):
            return self._items

    class _GDDB:
        def __init__(self):
            self.step = 0

        async def execute(self, _stmt):
            self.step += 1
            if self.step == 1:
                return _ExecResult(scalar=SimpleNamespace(id=5, topic="主题", session_date="2026-12-08", class_name="高一1班", group_no=1))
            return _ExecResult(items=[])

        async def close(self):
            trace.append("db.close")

        def add(self, obj):
            obj.id = 123
            trace.append("db.add")

        async def commit(self):
            trace.append("db.commit")

        async def refresh(self, _obj):
            trace.append("db.refresh")

    async def fake_prepare(*_args, **_kwargs):
        trace.append("prepare")
        return SimpleNamespace()

    async def fake_blocking(*_args, **_kwargs):
        trace.append("llm")
        return "分析结论"

    monkeypatch.setattr(gd_analysis, "prepare_chat_context", fake_prepare)
    monkeypatch.setattr(gd_analysis, "run_agent_chat_blocking", fake_blocking)

    res = asyncio.run(
        gd_analysis.admin_analyze_session(
            _GDDB(),
            session_id=5,
            agent_id=2,
            admin_user={"id": 1},
            analysis_type="summary",
            prompt="",
        )
    )
    assert res.result_text == "分析结论"
    assert trace == ["prepare", "db.close", "llm", "db.add", "db.commit", "db.refresh"]


def test_student_stream_rate_limit_blocks_excess_and_exempts_admin(monkeypatch):
    from app.utils.rate_limit import RateLimiter

    monkeypatch.setattr(settings, "AI_AGENT_STREAM_RATE_LIMIT_PER_MIN", 2)
    monkeypatch.setattr(settings, "AI_AGENT_STREAM_RATE_LIMIT_WINDOW_SECONDS", 60)
    isolated_limiter = RateLimiter()

    async def no_redis(*_args, **_kwargs):
        raise ConnectionError("isolated unit test")

    isolated_limiter._redis.check_window = no_redis
    monkeypatch.setattr(stream_api, "rate_limiter", isolated_limiter)

    current = {"role": "student", "id": 987654}
    db_closes = []

    class _DB:
        async def close(self):
            db_closes.append(1)

    app = FastAPI()
    app.include_router(stream_api.router, prefix="/api/v1/ai-agents")
    app.dependency_overrides[deps.require_registered_user] = lambda: {"id": current["id"], "role_code": current["role"]}
    app.dependency_overrides[deps.get_db] = lambda: _DB()

    async def fake_prepare(*_a, **_kw):
        return object()

    async def fake_stream(*_a, **_kw):
        yield b"data: ok\n\n"

    monkeypatch.setattr(chat_stream, "prepare_agent_stream", fake_prepare)
    monkeypatch.setattr(chat_stream, "stream_agent_chat", fake_stream)
    monkeypatch.setattr(stream_api, "session_checked_stream", lambda gen, *_a, **_kw: gen)

    async def run():
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app, client=("192.0.2.10", 12345)),
            base_url="http://isolated.invalid",
        ) as client:
            r1 = await client.post("/api/v1/ai-agents/stream", json={"agent_id": 1, "message": "hi"})
            r2 = await client.post("/api/v1/ai-agents/stream", json={"agent_id": 1, "message": "hi"})
            r3 = await client.post("/api/v1/ai-agents/stream", json={"agent_id": 1, "message": "hi"})
            current["role"] = "admin"
            r4 = await client.post("/api/v1/ai-agents/stream", json={"agent_id": 1, "message": "hi"})
            return r1, r2, r3, r4

    try:
        r1, r2, r3, r4 = asyncio.run(run())
    finally:
        isolated_limiter._mem._windows.pop("ai_stream:u:987654", None)

    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r3.status_code == 429
    assert r3.json()["detail"]["error"] == "rate_limited"
    assert r4.status_code == 200
    assert len(db_closes) >= 1
