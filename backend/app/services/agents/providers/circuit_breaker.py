"""简单熔断器 — 连续失败 N 次后暂时拒绝请求，恢复期仅放行单探针"""

import time
from typing import Dict


def should_trip_breaker_for_status(status_code: int) -> bool:
    """仅上游传输/限流/5xx/非法重定向计入熔断；4xx 配置或请求错误不触发全班熔断。"""
    code = int(status_code or 0)
    return code == 0 or code == 429 or code >= 500 or (300 <= code < 400)


class CircuitBreaker:
    """Per-provider circuit breaker (in-memory, process-level)"""

    def __init__(
        self,
        failure_threshold: int = 3,
        recovery_seconds: float = 30.0,
        probe_timeout_seconds: float = 60.0,
    ):
        self._threshold = failure_threshold
        self._recovery = recovery_seconds
        self._probe_timeout = probe_timeout_seconds
        self._failures: Dict[str, int] = {}
        self._open_since: Dict[str, float] = {}
        self._half_open_since: Dict[str, float] = {}

    def _key(self, provider_name: str) -> str:
        return provider_name.lower()

    def is_open(self, provider_name: str) -> bool:
        k = self._key(provider_name)
        now = time.monotonic()
        if k in self._half_open_since:
            if now - self._half_open_since[k] < self._probe_timeout:
                return True
            self._half_open_since[k] = now
            return False
        if k not in self._open_since:
            return False
        elapsed = now - self._open_since[k]
        if elapsed >= self._recovery:
            # 半开：仅放行一个在途探针，其余请求继续快速失败避免惊群
            del self._open_since[k]
            self._half_open_since[k] = now
            self._failures[k] = 0
            return False
        return True

    def record_success(self, provider_name: str) -> None:
        if not provider_name:
            return
        k = self._key(provider_name)
        self._failures.pop(k, None)
        self._open_since.pop(k, None)
        self._half_open_since.pop(k, None)

    def record_failure(self, provider_name: str) -> None:
        if not provider_name:
            return
        k = self._key(provider_name)
        if k in self._half_open_since:
            self._half_open_since.pop(k, None)
            self._failures[k] = self._threshold
            self._open_since[k] = time.monotonic()
            return
        count = self._failures.get(k, 0) + 1
        self._failures[k] = count
        if count >= self._threshold:
            self._open_since[k] = time.monotonic()

    def release_probe(self, provider_name: str) -> None:
        """非上游故障/主动取消时归还半开探针名额，允许下一次单探针立即尝试。"""
        if not provider_name:
            return
        k = self._key(provider_name)
        if k in self._half_open_since:
            self._half_open_since.pop(k, None)
            self._open_since[k] = time.monotonic() - self._recovery


# 全局单例
breaker = CircuitBreaker(failure_threshold=3, recovery_seconds=30.0)
