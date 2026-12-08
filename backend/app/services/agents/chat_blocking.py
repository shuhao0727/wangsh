"""阻塞式对话 — 使用 Provider 策略模式"""

import asyncio
from typing import Any, Dict, Optional

from app.services.agents.agent_testing import redirect_rejected_message
from app.services.agents.chat_common import PreparedChatContext, prepare_chat_context
from app.services.agents.dify_concurrency import (
    DifyConcurrencyBusy,
    DifyConcurrencyLease,
    DifyConcurrencyUnavailable,
)
from app.services.agents.endpoint_security import assert_agent_provider_endpoints
from app.services.agents.providers import (
    provider_error_message,
    extract_provider_detail,
    openrouter_model_candidates,
    should_retry_openrouter_fallback,
)
from app.services.agents.providers.dify_provider import DifyProvider
from app.services.agents.providers.circuit_breaker import (
    breaker,
    should_trip_breaker_for_status,
)
from app.core.config import settings

import httpx


class _BlockingStatusError(ValueError):
    """携带上游状态码的阻塞请求错误，用于区分是否计入熔断。"""

    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = int(status_code)


async def _post_with_retry(
    client: httpx.AsyncClient,
    chat_url: str,
    headers: dict,
    payload: dict,
) -> Optional[httpx.Response]:
    """POST 重试：200 直接返回；429/502/503/504 指数退避重试，最多 3 次。"""
    resp = None
    for attempt in range(3):
        resp = await client.post(chat_url, headers=headers, json=payload)
        if resp.status_code == 200:
            break
        if resp.status_code in (429, 502, 503, 504) and attempt < 2:
            await asyncio.sleep(1.5 * (2 ** attempt))
            continue
        break
    return resp


def _provider_failure(resp, idx: int, candidate_model: str, candidate_models: list) -> Optional[str]:
    """非 200 响应的处理：返回 None 表示换下一个候选模型重试，否则返回最终错误文案。"""
    status_code = int(resp.status_code) if resp else 0
    if 300 <= status_code < 400:
        # 不跟随、不读取重定向响应体：硬校验只覆盖首个 URL（A-2）。
        return f"provider_status_{status_code}: {redirect_rejected_message(status_code)}"
    msg = provider_error_message(status_code)
    detail = extract_provider_detail(resp.text if resp else "")
    can_fallback = (
        idx < len(candidate_models) - 1
        and should_retry_openrouter_fallback(
            status_code,
            detail,
            candidate_model,
            candidate_models[idx + 1],
        )
    )
    if can_fallback:
        return None
    suffix = f" - {detail}" if detail else ""
    return f"provider_status_{status_code}: {msg}{suffix}"


async def _run_blocking_dify(
    ctx: PreparedChatContext,
    user: Optional[str],
    inputs: Optional[Dict[str, Any]],
) -> str:
    lease = DifyConcurrencyLease(ctx.circuit_key or ctx.provider.api_endpoint)
    try:
        try:
            await lease.acquire()
        except DifyConcurrencyBusy as exc:
            breaker.release_probe(ctx.circuit_key)
            raise ValueError(
                f"provider_status_429: Dify 当前并发已满，请 {exc.retry_after} 秒后重试"
            ) from exc
        except DifyConcurrencyUnavailable as exc:
            breaker.release_probe(ctx.circuit_key)
            raise ValueError("concurrency_unavailable: Dify 并发保护服务暂不可用，请稍后重试") from exc

        try:
            result = await _blocking_dify(ctx.provider, ctx.chat_messages, ctx.model, user, inputs)
        except asyncio.CancelledError:
            breaker.release_probe(ctx.circuit_key)
            raise
        except Exception as exc:
            if not isinstance(exc, _BlockingStatusError) or should_trip_breaker_for_status(exc.status_code):
                breaker.record_failure(ctx.circuit_key)
            else:
                breaker.release_probe(ctx.circuit_key)
            raise
        breaker.record_success(ctx.circuit_key)
        return result
    finally:
        await lease.release()


async def _run_blocking_non_dify(ctx: PreparedChatContext) -> str:
    if not ctx.model:
        breaker.release_probe(ctx.circuit_key)
        raise ValueError("model_not_configured")

    headers = ctx.provider.build_headers()
    chat_url = ctx.provider.chat_url()
    candidate_models = [ctx.model]
    if getattr(ctx.provider, "is_openrouter", False):
        candidate_models = openrouter_model_candidates(ctx.model) or [ctx.model]

    # 不跟随重定向：出站硬校验只覆盖首个 URL，3xx 按失败处理。
    try:
        async with httpx.AsyncClient(timeout=60.0, follow_redirects=False) as client:
            last_error: Optional[str] = None
            last_status: int = 0
            for idx, candidate_model in enumerate(candidate_models):
                payload = ctx.provider.build_blocking_payload(ctx.chat_messages, candidate_model)
                resp = await _post_with_retry(client, chat_url, headers, payload)

                if resp and resp.status_code == 200:
                    breaker.record_success(ctx.circuit_key)
                    return ctx.provider.parse_blocking_response(resp.json())

                last_status = int(resp.status_code) if resp is not None else 0
                last_error = _provider_failure(resp, idx, candidate_model, candidate_models)
                if last_error is None:
                    continue
                break
    except asyncio.CancelledError:
        breaker.release_probe(ctx.circuit_key)
        raise
    except Exception:
        breaker.record_failure(ctx.circuit_key)
        raise

    if should_trip_breaker_for_status(last_status):
        breaker.record_failure(ctx.circuit_key)
    else:
        breaker.release_probe(ctx.circuit_key)
    raise ValueError(last_error or "provider_request_failed")


async def run_agent_chat_blocking(
    db,
    *,
    agent_id: int,
    message: str,
    user: Optional[str] = None,
    inputs: Optional[Dict[str, Any]] = None,
    history: Optional[list] = None,
    allow_inactive: bool = False,
    prepared: Optional[PreparedChatContext] = None,
) -> str:
    ctx = (
        prepared
        if prepared is not None
        else await prepare_chat_context(
            db, agent_id, message, history, use_cache=False, allow_inactive=allow_inactive
        )
    )

    if not ctx.api_endpoint or not ctx.api_key:
        raise ValueError(f"智能体(id={agent_id})未配置API地址或密钥")

    # 熔断检查
    if breaker.is_open(ctx.circuit_key):
        raise ValueError("circuit_open: 该服务暂时不可用（连续失败过多），请稍后重试")

    # 保存时只记告警，真正出站前必须硬校验（与流式路径同一规则）。
    try:
        await assert_agent_provider_endpoints(ctx.provider)
    except BaseException:
        breaker.release_probe(ctx.circuit_key)
        raise

    if isinstance(ctx.provider, DifyProvider):
        return await _run_blocking_dify(ctx, user, inputs)

    return await _run_blocking_non_dify(ctx)


async def _blocking_dify(provider: DifyProvider, messages, model, user, inputs) -> str:
    """Dify 阻塞式：多候选 URL"""
    headers = provider.build_headers()
    payload = provider.build_blocking_payload(messages, model)
    if user:
        payload["user"] = user
    if inputs:
        payload["inputs"] = inputs

    candidates = provider.candidate_urls()
    async with httpx.AsyncClient(timeout=60.0, follow_redirects=False) as client:
        last_err = None
        last_status: Optional[int] = None
        for url in candidates:
            try:
                resp = await client.post(url, headers=headers, json=payload)
                if 300 <= resp.status_code < 400:
                    last_status = int(resp.status_code)
                    last_err = f"status_{resp.status_code}: {redirect_rejected_message(resp.status_code)}"
                    continue
                if resp.status_code != 200:
                    last_status = int(resp.status_code)
                    last_err = f"status_{resp.status_code}"
                    continue
                return provider.parse_blocking_response(resp.json())
            except Exception as e:
                last_status = None
                last_err = str(e)
                continue
    if last_status is not None:
        raise _BlockingStatusError(last_status, last_err or f"status_{last_status}")
    raise ValueError(last_err or "dify_failed")
