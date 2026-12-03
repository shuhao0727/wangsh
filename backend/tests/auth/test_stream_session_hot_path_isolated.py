"""Admitted SSE checks with a synthetic SQLite database and memory cache."""
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, Mock

import pytest
from sqlalchemy import delete, event, update
from starlette.requests import Request

from app.core import session_family, session_guard, stream_session
from app.core.config import settings
from app.core.session_family import FamilyStoreUnavailable, new_family_refresh
from app.models import AuthAuthority, AuthSessionState, RefreshToken
from app.services.auth import verify_token
from test_logout_revocation_isolated import isolated  # noqa: F401


@pytest.mark.parametrize("roles", [None, ("student",)])
async def test_each_frame_reads_projection_and_authority_once(isolated, monkeypatch, roles):
    async with isolated() as h:
        pair = await h.login()
        request = Request({"type": "http", "headers": [], "client": ("192.0.2.10", 1234)})
        request.state.accepted_stream_session = (1, pair["access_token"])

        client = await h.cache.get_client()
        raw_get = AsyncMock(wraps=client.get)
        soft_get = AsyncMock(wraps=h.cache.get)
        monkeypatch.setattr(client, "get", raw_get)
        monkeypatch.setattr(h.cache, "get_client", AsyncMock(return_value=client))
        monkeypatch.setattr(h.cache, "get", soft_get)
        statements = []

        @event.listens_for(h.db_factory.kw["bind"].sync_engine, "before_cursor_execute")
        def count_sql(conn, cursor, statement, parameters, context, executemany):
            statements.append(statement)

        async def source():
            for frame in range(3):
                yield frame

        stream = stream_session.session_checked_stream(source(), request, allowed_roles=roles)
        try:
            for frame in range(3):
                assert await anext(stream) == frame
                # First frame also includes the separate pre-subscription check.
                checks = frame + 2
                assert (raw_get.await_count, soft_get.await_count, len(statements)) == (checks, 0, checks)
        finally:
            await stream.aclose()


@pytest.mark.parametrize(("state_change", "reason"), [
    ({"nonce": "another-login"}, "replaced_by_new_login"),
    ({"active": False, "nonce": "tombstone"}, "family_revoked"),
    (None, "family_revoked"),
])
async def test_matching_projection_cannot_override_durable_rejection(isolated, state_change, reason):
    async with isolated() as h:
        payload = verify_token((await h.login())["access_token"])
        async with h.db_factory() as db:
            change = (delete(AuthSessionState) if state_change is None
                      else update(AuthSessionState).values(**state_change))
            await db.execute(change.where(AuthSessionState.user_id == 1))
            await db.commit()
        detail = await session_guard.verify_stream_session_detail(1, payload, allowed_roles=("admin",))
        assert detail == {"ok": False, "reason": reason}


@pytest.mark.parametrize("missing", [False, True])
async def test_closed_or_missing_authority_is_unavailable(isolated, missing):
    async with isolated() as h:
        pair = await h.login()
        async with h.db_factory() as db:
            change = delete(AuthAuthority) if missing else update(AuthAuthority).values(ready=False)
            await db.execute(change.where(AuthAuthority.id == 1))
            await db.commit()
        with pytest.raises(FamilyStoreUnavailable):
            await session_guard.verify_stream_session_detail(1, verify_token(pair["access_token"]))


@pytest.mark.parametrize(("claim", "sf", "reason"), [
    ("legacy-nonce", {}, "ok"),
    (123, {}, "family_revoked"),
    (None, {}, "family_revoked"),
    (True, {}, "family_revoked"),
    (int("9" * 22), {"sf": 1}, "family_revoked"),
    ("9" * 22, {"sf": True}, "family_revoked"),
    ("9" * 22, {"sf": "1"}, "family_revoked"),
    ("9" * 22, {"sf": None}, "family_revoked"),
])
async def test_nonce_and_version_keep_their_claim_types(isolated, claim, sf, reason):
    async with isolated() as h:
        pair = await h.legacy_login()
        payload = {**verify_token(pair["access_token"]), "sn": claim, **sf}
        nonce = str(claim)
        h.cache.data[session_guard._key_user(1)]["nonce"] = nonce
        async with h.db_factory() as db:
            await db.execute(update(AuthSessionState).where(AuthSessionState.user_id == 1).values(nonce=nonce))
            if len(nonce) == 22:
                await db.execute(update(RefreshToken).where(RefreshToken.user_id == 1).values(
                    token=new_family_refresh(nonce),
                ))
            await db.commit()
        detail = await session_guard.verify_stream_session_detail(1, payload)
        assert detail == {"ok": reason == "ok", "reason": reason}


async def test_only_a_live_refresh_of_the_exact_family_and_owner_counts(isolated):
    async with isolated() as h:
        nonce = "A_" + "x" * 20
        payload = {"sf": 1, "sn": nonce}
        h.cache.data[session_guard._key_user(1)] = {"nonce": nonce}
        now = datetime.now(timezone.utc)
        later = now + timedelta(days=1)
        async with h.db_factory() as db:
            db.add(AuthSessionState(user_id=1, nonce=nonce, ip="", active=True))
            for owner, family, revoked, expiry in (
                (1, nonce, True, later),
                (1, nonce, False, now - timedelta(days=1)),
                (2, nonce, False, later),
                (1, nonce.replace("_", "z"), False, later),
            ):
                db.add(RefreshToken(user_id=owner, token=new_family_refresh(family),
                                    is_revoked=revoked, expires_at=expiry))
            await db.commit()
        verify = session_guard.verify_stream_session_detail
        assert (await verify(1, payload))["reason"] == "family_revoked"
        async with h.db_factory() as db:
            db.add(RefreshToken(user_id=1, token=new_family_refresh(nonce), expires_at=later))
            await db.commit()
        assert (await verify(1, payload))["ok"]


@pytest.mark.parametrize("elapsed_us", [0, 1], ids=["at-expiry", "after-expiry"])
async def test_family_expiring_during_connection_checkout_is_rejected(isolated, monkeypatch, elapsed_us):
    async with isolated() as h:
        pair = await h.login()
        payload = verify_token(pair["access_token"])
        expiry = datetime(2030, 1, 1, tzinfo=timezone.utc)
        async with h.db_factory() as db:
            await db.execute(update(RefreshToken).where(RefreshToken.token == pair["refresh_token"]).values(
                expires_at=expiry,
            ))
            await db.commit()

        clock = Mock(wraps=datetime)
        clock.now.return_value = expiry - timedelta(microseconds=1)
        monkeypatch.setattr(session_family, "datetime", clock)
        verify = session_guard.verify_stream_session_detail
        assert (await verify(1, payload))["ok"]

        @event.listens_for(h.db_factory.kw["bind"].sync_engine, "checkout", once=True)
        def advance_clock(connection, record, proxy):
            clock.now.return_value = expiry + timedelta(microseconds=elapsed_us)

        assert await verify(1, payload) == {"ok": False, "reason": "family_revoked"}


async def test_projection_ip_and_durable_ip_on_stale_projection(isolated, monkeypatch):
    monkeypatch.setattr(settings, "AUTH_ENFORCE_SAME_IP_PER_REQUEST", True)
    async with isolated() as h:
        payload = verify_token((await h.login())["access_token"])
        request = Request({"type": "http", "headers": [], "client": ("192.0.2.10", 1234)})
        stored = h.cache.data[session_guard._key_user(1)]
        stored["ip"] = "192.0.2.11"
        verify = session_guard.verify_stream_session_detail
        assert (await verify(1, payload, request))["reason"] == "ip_mismatch"
        stored["nonce"] = "stale"
        assert (await verify(1, payload, request))["ok"]
        assert (await verify(1, payload, request, allowed_roles=("admin",)))["reason"] == "access_revoked"
        other = Request({"type": "http", "headers": [], "client": ("192.0.2.11", 1234)})
        assert (await verify(1, payload, other))["reason"] == "ip_mismatch"


async def test_strict_cache_failure_uses_existing_request_fallback(isolated, monkeypatch):
    async with isolated() as h:
        payload = verify_token((await h.login())["access_token"])
        monkeypatch.setattr(h.cache, "get_client", AsyncMock(side_effect=RuntimeError("synthetic GET failure")))
        verify = session_guard.verify_stream_session_detail
        assert (await verify(1, payload))["ok"]
        h.cache.fail_read = True
        assert (await verify(1, payload))["reason"] == "expired_or_missing"
