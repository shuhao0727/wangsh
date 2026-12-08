"""
共享 LLM agent 调用辅助函数

统一复用 providers 注册表、SSRF 端点硬校验、熔断器与重试策略。
"""

from __future__ import annotations

import json
import re
from typing import Any, Dict, Optional

import httpx
from loguru import logger

from app.services.agents.chat_blocking import _post_with_retry
from app.services.agents.endpoint_security import (
    EndpointNotAllowedError,
    assert_agent_provider_endpoints,
)
from app.services.agents.providers import get_provider
from app.services.agents.providers.anthropic_provider import AnthropicProvider
from app.services.agents.providers.circuit_breaker import (
    breaker,
    should_trip_breaker_for_status,
)
from app.services.agents.providers.dify_provider import DifyProvider


def _circuit_key(provider: Any) -> str:
    return f"analysis:{type(provider).__name__}:{(provider.api_endpoint or '').rstrip('/')}"


def _build_provider_payload(
    provider: Any,
    *,
    prompt: str,
    model: str,
    response_format: str,
    temperature: Optional[float],
) -> Dict[str, Any]:
    messages = [{"role": "user", "content": prompt}]
    if isinstance(provider, DifyProvider):
        payload = provider.build_blocking_payload(messages, model)
        payload["user"] = "analysis_agent"
        return payload

    if isinstance(provider, AnthropicProvider):
        resolved_model = model or "claude-3-5-sonnet-latest"
        payload = provider.build_blocking_payload(messages, resolved_model)
        if temperature is not None:
            payload["temperature"] = temperature
        return payload

    resolved_model = model or "deepseek-chat"
    payload = provider.build_blocking_payload(messages, resolved_model)
    if temperature is not None:
        payload["temperature"] = temperature
    if response_format == "json" and (
        "deepseek" in resolved_model.lower() or "gpt" in resolved_model.lower()
    ):
        payload["response_format"] = {"type": "json_object"}
    return payload


def _parse_provider_http_response(
    provider: Any, resp: Optional[httpx.Response], circuit_key: str
) -> str:
    if resp is None:
        breaker.record_failure(circuit_key)
        return ""
    if 300 <= resp.status_code < 400:
        logger.warning("LLM 上游返回重定向 HTTP {}，已拒绝跟随", resp.status_code)
        breaker.record_failure(circuit_key)
        return ""
    if resp.status_code == 200:
        breaker.record_success(circuit_key)
        return provider.parse_blocking_response(resp.json())

    logger.error(f"LLM failed ({resp.status_code})")
    if should_trip_breaker_for_status(resp.status_code):
        breaker.record_failure(circuit_key)
    else:
        breaker.release_probe(circuit_key)
    return ""


async def _execute_blocking_call(
    provider: Any,
    *,
    prompt: str,
    model: str,
    response_format: str,
    temperature: Optional[float],
    timeout: float,
) -> str:
    circuit_key = _circuit_key(provider)
    if breaker.is_open(circuit_key):
        logger.warning("LLM 熔断开启，跳过本次调用: {}", circuit_key)
        return ""

    try:
        await assert_agent_provider_endpoints(provider)
    except BaseException:
        breaker.release_probe(circuit_key)
        raise

    headers = {"Content-Type": "application/json", **provider.build_headers()}
    payload = _build_provider_payload(
        provider,
        prompt=prompt,
        model=model,
        response_format=response_format,
        temperature=temperature,
    )
    urls = (
        provider.candidate_urls()
        if isinstance(provider, DifyProvider)
        else [provider.chat_url()]
    )

    try:
        # 保留每次动态构建 httpx.AsyncClient(..., follow_redirects=False)，避免 3xx 重定向跳转，
        # 并允许测试直接 monkeypatch httpx.AsyncClient 进行无外网重定向回归。
        async with httpx.AsyncClient(timeout=timeout, follow_redirects=False) as client:
            for url in urls:
                resp = await _post_with_retry(client, url, headers, payload)
                text = _parse_provider_http_response(provider, resp, circuit_key)
                if text or (resp is not None and 300 <= resp.status_code < 400):
                    return text
            return ""
    except EndpointNotAllowedError:
        raise
    except Exception:
        breaker.record_failure(circuit_key)
        raise


async def call_llm(
    *,
    prompt: str,
    api_endpoint: str,
    api_key: str,
    agent_type: str = "",
    agent_model: str = "",
    response_format: str = "json",
    timeout: float = 180.0,
    temperature: Optional[float] = None,
) -> Dict[str, Any]:
    """调用 LLM（统一经由 Provider、SSRF 校验与熔断器），返回解析后的 dict。"""
    if not api_key or not prompt.strip() or not (api_endpoint or "").strip():
        return {}

    provider = get_provider(agent_type, api_endpoint.rstrip("/"), api_key)
    try:
        answer = await _execute_blocking_call(
            provider,
            prompt=prompt,
            model=agent_model,
            response_format=response_format,
            temperature=temperature,
            timeout=timeout,
        )
        if response_format == "json":
            return _extract_json(answer)
        return {"raw": answer}
    except EndpointNotAllowedError as exc:
        logger.warning("[endpoint-security] 分析 LLM 出站端点被拒绝: {}", exc)
        return {}
    except Exception:
        logger.exception("LLM 调用失败")
        return {}


def _extract_json(text: str) -> Dict[str, Any]:
    """从 LLM 回复中提取 JSON 块，兼容 markdown 代码块包裹和尾部截断。"""
    stripped = (text or "").strip()
    if not stripped:
        return {}

    try:
        return json.loads(stripped)
    except json.JSONDecodeError:
        pass

    cleaned = re.sub(r"^```(?:json)?\s*", "", stripped, flags=re.MULTILINE)
    cleaned = re.sub(r"\s*```$", "", cleaned, flags=re.MULTILINE)

    start = cleaned.find("{")
    end = cleaned.rfind("}") + 1
    if start >= 0 and end > start:
        candidate = cleaned[start:end]
        try:
            return json.loads(candidate)
        except json.JSONDecodeError:
            pass

    candidate = cleaned[start:] if start >= 0 else cleaned
    open_braces = candidate.count("{") - candidate.count("}")
    open_brackets = candidate.count("[") - candidate.count("]")
    if open_braces > 0 or open_brackets > 0:
        candidate += "]" * max(0, open_brackets) + "}" * max(0, open_braces)
        try:
            return json.loads(candidate)
        except json.JSONDecodeError:
            pass

    logger.warning("无法从 LLM 回复中提取有效 JSON，返回空 dict")
    return {}
