import asyncio
from collections import deque
import hashlib
import time

from fastapi import HTTPException, status

from app.utils.cache import cache

AUTH_IP_BURST_LIMIT = 180
AUTH_IP_BURST_WINDOW_SECONDS = 60


def build_login_rate_limit_key(client_ip: str, username: str) -> str:
    """按 IP + 归一化账号摘要限流，避免学校 NAT 出口下不同学生互相 429。"""
    normalized = (username or "").strip().lower()
    scope = hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:16] if normalized else "empty"
    return f"login:{client_ip}:{scope}"


def build_refresh_rate_limit_key(client_ip: str, rt: str | None, family: str | None = None) -> str:
    """按 IP + 会话族/令牌摘要限流，避免同 NAT 下不同账号续期互撞。"""
    if not rt:
        return f"refresh:{client_ip}:missing"
    if family:
        return f"refresh:{client_ip}:fam:{family}"
    return f"refresh:{client_ip}:tok:{hashlib.sha256(rt.encode('utf-8')).hexdigest()[:16]}"


class InMemoryRateLimiter:
    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self._last: dict[str, float] = {}
        self._windows: dict[str, deque[float]] = {}
        self.http_429_count: int = 0

    async def check(self, key: str, interval_seconds: float) -> None:
        now = time.monotonic()
        async with self._lock:
            last = self._last.get(key)
            if last is not None and (now - last) < interval_seconds:
                self.http_429_count += 1
                raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="请求过于频繁")
            self._last[key] = now

    async def check_window(self, key: str, limit: int, window_seconds: float) -> None:
        if limit <= 0 or window_seconds <= 0:
            return
        now = time.monotonic()
        cutoff = now - window_seconds
        async with self._lock:
            bucket = self._windows.setdefault(key, deque())
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= limit:
                self.http_429_count += 1
                raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="请求过于频繁")
            bucket.append(now)


class RedisRateLimiter:
    async def check(self, key: str, interval_seconds: float) -> None:
        if interval_seconds <= 0:
            return
        ms = max(1, int(interval_seconds * 1000))
        redis_key = f"rl:{key}"
        try:
            client = await cache.get_client()
            ok = await client.set(redis_key, "1", nx=True, px=ms)
            if ok:
                return
        except Exception:
            raise

        try:
            await cache.increment("http:429")
        except Exception:
            pass
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="请求过于频繁")

    async def check_window(self, key: str, limit: int, window_seconds: float) -> None:
        if limit <= 0 or window_seconds <= 0:
            return
        ms = max(1, int(window_seconds * 1000))
        redis_key = f"rlw:{key}"
        client = await cache.get_client()
        count = int(await client.incr(redis_key))
        if count == 1:
            await client.pexpire(redis_key, ms)
        elif await client.pttl(redis_key) < 0:
            await client.pexpire(redis_key, ms)
        if count <= limit:
            return
        try:
            await cache.increment("http:429")
        except Exception:
            pass
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="请求过于频繁")


class RateLimiter:
    def __init__(self) -> None:
        self._mem = InMemoryRateLimiter()
        self._redis = RedisRateLimiter()

    async def check(self, key: str, interval_seconds: float) -> None:
        try:
            await self._redis.check(key, interval_seconds)
        except HTTPException:
            raise
        except Exception:
            await self._mem.check(key, interval_seconds)

    async def check_window(self, key: str, limit: int, window_seconds: float) -> None:
        try:
            await self._redis.check_window(key, limit, window_seconds)
        except HTTPException:
            raise
        except Exception:
            await self._mem.check_window(key, limit, window_seconds)


rate_limiter = RateLimiter()
