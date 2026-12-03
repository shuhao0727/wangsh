"""管理员多端登录不互踢单元测试（SQLite 内存隔离）。"""

import asyncio
from datetime import datetime, timedelta, timezone
from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.config import settings
from app.core.session_family import (
    claim_durable_session,
    refresh_family,
    revoke_durable_session,
    verify_access_family,
)
from app.db.database import Base
from app.models import AuthAuthority, AuthSessionState, RefreshToken, User
from app.services.auth import (
    issue_login_refresh_token,
    rotate_refresh_token,
    verify_refresh_token,
)


async def _make_session_factory():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(
            Base.metadata.create_all,
            tables=[
                User.__table__,
                RefreshToken.__table__,
                AuthSessionState.__table__,
                AuthAuthority.__table__,
            ],
        )
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with factory() as db:
        db.add(AuthAuthority(id=1, ready=True))
        await db.commit()
    return engine, factory


async def _simulate_login(db, user_id: int, ip: str) -> str:
    rt = await issue_login_refresh_token(db, user_id, commit=False)
    await claim_durable_session(db, user_id, refresh_family(rt), ip)
    await db.commit()
    return rt


def test_admin_and_super_admin_relogin_keeps_existing_session(monkeypatch):
    monkeypatch.setattr(settings, "AUTH_ADMIN_MULTI_SESSION", True)

    async def run():
        engine, factory = await _make_session_factory()
        try:
            for idx, role in enumerate(("super_admin", "admin"), start=1):
                async with factory() as db:
                    user = User(
                        id=idx,
                        username=f"admin_{idx}",
                        full_name=f"Admin {idx}",
                        role_code=role,
                        is_active=True,
                        is_deleted=False,
                    )
                    db.add(user)
                    await db.commit()

                    rt1 = await _simulate_login(db, idx, "10.0.0.1")
                    rt2 = await _simulate_login(db, idx, "10.0.0.2")

                    assert rt1 != rt2
                    assert refresh_family(rt1) == refresh_family(rt2)
                    assert await verify_refresh_token(db, rt1) is not None
                    assert await verify_refresh_token(db, rt2) is not None

                    rotated = await rotate_refresh_token(db, rt1)
                    assert rotated is not None
                    assert await verify_refresh_token(db, rt2) is not None

                    await revoke_durable_session(db, idx)
                    await db.commit()
                    assert await verify_refresh_token(db, rotated["refresh_token"]) is None
                    assert await verify_refresh_token(db, rt2) is None
        finally:
            await engine.dispose()

    asyncio.run(run())


def test_student_and_teacher_relogin_still_kicks_previous_session(monkeypatch):
    monkeypatch.setattr(settings, "AUTH_ADMIN_MULTI_SESSION", True)

    async def run():
        engine, factory = await _make_session_factory()
        try:
            for idx, role in enumerate(("student", "teacher"), start=1):
                async with factory() as db:
                    user = User(
                        id=idx,
                        username=f"user_{idx}",
                        full_name=f"User {idx}",
                        role_code=role,
                        is_active=True,
                        is_deleted=False,
                    )
                    db.add(user)
                    await db.commit()

                    rt1 = await _simulate_login(db, idx, "10.0.0.1")
                    rt2 = await _simulate_login(db, idx, "10.0.0.2")

                    assert refresh_family(rt1) != refresh_family(rt2)
                    assert await verify_refresh_token(db, rt1) is None
                    assert await verify_refresh_token(db, rt2) is not None
        finally:
            await engine.dispose()

    asyncio.run(run())


def test_admin_relogin_kicks_when_multi_session_disabled(monkeypatch):
    monkeypatch.setattr(settings, "AUTH_ADMIN_MULTI_SESSION", False)

    async def run():
        engine, factory = await _make_session_factory()
        try:
            async with factory() as db:
                db.add(
                    User(
                        id=1,
                        username="root",
                        full_name="Root",
                        role_code="super_admin",
                        is_active=True,
                        is_deleted=False,
                    )
                )
                await db.commit()

                rt1 = await _simulate_login(db, 1, "10.0.0.1")
                rt2 = await _simulate_login(db, 1, "10.0.0.2")

                assert refresh_family(rt1) != refresh_family(rt2)
                assert await verify_refresh_token(db, rt1) is None
                assert await verify_refresh_token(db, rt2) is not None
        finally:
            await engine.dispose()

    asyncio.run(run())


def test_admin_relogin_rotates_family_when_existing_refresh_tokens_revoked(monkeypatch):
    monkeypatch.setattr(settings, "AUTH_ADMIN_MULTI_SESSION", True)

    async def run():
        engine, factory = await _make_session_factory()
        try:
            async with factory() as db:
                db.add(
                    User(
                        id=1,
                        username="root",
                        full_name="Root",
                        role_code="super_admin",
                        is_active=True,
                        is_deleted=False,
                    )
                )
                await db.commit()

                rt1 = await _simulate_login(db, 1, "10.0.0.1")
                old_nonce = refresh_family(rt1)

                # Simulate all refresh tokens revoked while AuthSessionState remains active
                await db.execute(
                    update(RefreshToken).where(RefreshToken.user_id == 1).values(is_revoked=True)
                )
                await db.commit()
                assert await verify_access_family(1, {"sf": 1, "sn": old_nonce}, db=db) is False

                rt2 = await _simulate_login(db, 1, "10.0.0.2")
                new_nonce = refresh_family(rt2)
                assert new_nonce != old_nonce
                assert await verify_access_family(1, {"sf": 1, "sn": old_nonce}, db=db) is False
                assert await verify_access_family(1, {"sf": 1, "sn": new_nonce}, db=db) is True
        finally:
            await engine.dispose()

    asyncio.run(run())


def test_admin_relogin_rotates_family_when_existing_refresh_tokens_expired(monkeypatch):
    monkeypatch.setattr(settings, "AUTH_ADMIN_MULTI_SESSION", True)

    async def run():
        engine, factory = await _make_session_factory()
        try:
            async with factory() as db:
                db.add(
                    User(
                        id=1,
                        username="admin_exp",
                        full_name="Admin Exp",
                        role_code="admin",
                        is_active=True,
                        is_deleted=False,
                    )
                )
                await db.commit()

                rt1 = await _simulate_login(db, 1, "10.0.0.1")
                old_nonce = refresh_family(rt1)

                # Simulate all refresh tokens expired while AuthSessionState remains active
                await db.execute(
                    update(RefreshToken)
                    .where(RefreshToken.user_id == 1)
                    .values(expires_at=datetime.now(timezone.utc) - timedelta(seconds=5))
                )
                await db.commit()
                assert await verify_access_family(1, {"sf": 1, "sn": old_nonce}, db=db) is False

                rt2 = await _simulate_login(db, 1, "10.0.0.2")
                new_nonce = refresh_family(rt2)
                assert new_nonce != old_nonce
                assert await verify_access_family(1, {"sf": 1, "sn": old_nonce}, db=db) is False
                assert await verify_access_family(1, {"sf": 1, "sn": new_nonce}, db=db) is True
        finally:
            await engine.dispose()

    asyncio.run(run())
