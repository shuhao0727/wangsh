"""Shared UTC normalization and time-bucketing utilities."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Optional


def ensure_utc(dt: datetime) -> datetime:
    """Return a timezone-aware datetime (treating naive values as UTC)."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def epoch_bucket_key(ts: datetime, bucket_seconds: int) -> int:
    """Return an integer epoch bucket key anchored to Unix time."""
    safe_bucket = max(1, int(bucket_seconds))
    return int(ensure_utc(ts).timestamp()) // safe_bucket


def window_bucket_index(
    ts: datetime, start_at: datetime, bucket_seconds: int
) -> Optional[int]:
    """Return zero-based bucket index relative to ``start_at``, or None before start."""
    safe_bucket = max(1, int(bucket_seconds))
    offset = (ensure_utc(ts) - ensure_utc(start_at)).total_seconds()
    if offset < 0:
        return None
    return int(offset // safe_bucket)


def window_bucket_start(
    ts: datetime, start_at: datetime, bucket_seconds: int
) -> Optional[datetime]:
    """Return window-aligned bucket start datetime, or None if ``ts`` precedes ``start_at``."""
    idx = window_bucket_index(ts, start_at, bucket_seconds)
    if idx is None:
        return None
    safe_bucket = max(1, int(bucket_seconds))
    return ensure_utc(start_at) + timedelta(seconds=idx * safe_bucket)
