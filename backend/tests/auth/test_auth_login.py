"""
auth /login 端点测试
覆盖：登录成功、登录失败、速率限制
"""
import asyncio

from types import SimpleNamespace
from starlette.requests import Request
from starlette.responses import Response
from fastapi import HTTPException

import app.api.endpoints.auth.auth as auth_api


class _LoginDB:
    def __init__(self):
        self.commit_count = 0
        self.rollback_count = 0

    async def commit(self):
        self.commit_count += 1

    async def rollback(self):
        self.rollback_count += 1


def _make_request(ip="127.0.0.1"):
    return Request({
        "type": "http",
        "method": "POST",
        "path": "/api/v1/auth/login",
        "headers": [],
        "client": (ip, 12345),
        "query_string": b"",
    })


def _patch_login_deps(monkeypatch, user=None, nonce="test-nonce", client_ip="127.0.0.1"):
    async def fake_authenticate(db, username, password, **kwargs):
        return user

    async def fake_on_successful_login(user_id, request):
        return nonce, client_ip

    def fake_create_access_token(data, expires_delta=None):
        return "mock-access-token"

    async def fake_lock_user_for_login(db, user_id):
        return True

    async def fake_issue_login_refresh_token(
        db,
        user_id,
        *,
        user_locked=False,
        commit=True,
    ):
        assert user_locked is True
        assert commit is False
        return "mock-refresh-token"

    async def fake_verify_refresh_token(db, token):
        assert db.commit_count == 1
        assert token == "mock-refresh-token"
        return {"user_id": user["id"]}

    async def fake_claim_durable_session(db, user_id, nonce, ip):
        pass

    async def fake_session_state(db, user_id):
        return SimpleNamespace(
            active=True, nonce=nonce, ip=client_ip, ip_expires_at=None,
        )

    async def fake_rotate_user_session(user_id, keep_ip=None, nonce=None):
        return {"nonce": nonce or "test-nonce"}

    async def fake_rate_limiter_check(key, interval_seconds):
        pass  # 默认不限流

    async def fake_rate_limiter_check_window(key, limit, window_seconds):
        pass

    monkeypatch.setattr(auth_api, "verify_refresh_token", fake_verify_refresh_token)
    monkeypatch.setattr(auth_api, "claim_durable_session", fake_claim_durable_session)
    monkeypatch.setattr(auth_api, "session_state", fake_session_state)
    monkeypatch.setattr(auth_api, "rotate_user_session", fake_rotate_user_session)
    monkeypatch.setattr(auth_api, "authenticate_user_auto", fake_authenticate)
    monkeypatch.setattr(auth_api, "on_successful_login", fake_on_successful_login)
    monkeypatch.setattr(auth_api, "create_access_token", fake_create_access_token)
    monkeypatch.setattr(auth_api, "lock_user_for_login", fake_lock_user_for_login)
    monkeypatch.setattr(
        auth_api,
        "issue_login_refresh_token",
        fake_issue_login_refresh_token,
    )
    monkeypatch.setattr(auth_api.rate_limiter, "check", fake_rate_limiter_check)
    monkeypatch.setattr(auth_api.rate_limiter, "check_window", fake_rate_limiter_check_window)


def test_login_success_admin(monkeypatch):
    user = {
        "id": 1,
        "username": "admin",
        "full_name": "Admin User",
        "role_code": "admin",
        "student_id": None,
    }
    _patch_login_deps(monkeypatch, user=user)

    result = asyncio.run(auth_api.login_for_access_token(
        response=Response(),
        request=_make_request(),
        username="admin",
        password="correct",
        db=_LoginDB(),
    ))

    assert result["access_token"] == "mock-access-token"
    assert result["refresh_token"] == "mock-refresh-token"
    assert result["role_code"] == "admin"
    assert result["username"] == "admin"
    assert "student_id" not in result


def test_login_success_student(monkeypatch):
    user = {
        "id": 2,
        "username": None,
        "full_name": "张三",
        "role_code": "student",
        "student_id": "20240001",
        "class_name": "高一1班",
        "study_year": 2024,
    }
    _patch_login_deps(monkeypatch, user=user)

    result = asyncio.run(auth_api.login_for_access_token(
        response=Response(),
        request=_make_request(),
        username="20240001",
        password="correct",
        db=_LoginDB(),
    ))

    assert result["role_code"] == "student"
    assert result["student_id"] == "20240001"
    assert result["class_name"] == "高一1班"


def test_login_wrong_password(monkeypatch):
    _patch_login_deps(monkeypatch, user=None)

    try:
        asyncio.run(auth_api.login_for_access_token(
            response=Response(),
            request=_make_request(),
            username="admin",
            password="wrong",
            db=object(),
        ))
        assert False, "应该抛出 HTTPException"
    except HTTPException as e:
        assert e.status_code == 401


def test_login_inactive_account_with_correct_credentials_is_forbidden(monkeypatch):
    user = {
        "id": 3,
        "username": "disabled",
        "full_name": "Disabled User",
        "role_code": "student",
        "student_id": "20240003",
        "is_active": False,
    }
    _patch_login_deps(monkeypatch, user=user)

    try:
        asyncio.run(auth_api.login_for_access_token(
            response=Response(),
            request=_make_request(),
            username="20240003",
            password="correct",
            db=_LoginDB(),
        ))
        assert False, "停用账号应返回 403"
    except HTTPException as e:
        assert e.status_code == 403
        assert e.detail == "账号已停用"


def test_login_rate_limited(monkeypatch):
    async def fake_rate_limiter_check(key, interval_seconds):
        raise HTTPException(status_code=429, detail="请求过于频繁")

    monkeypatch.setattr(auth_api.rate_limiter, "check", fake_rate_limiter_check)

    try:
        asyncio.run(auth_api.login_for_access_token(
            response=Response(),
            request=_make_request(),
            username="admin",
            password="any",
            db=object(),
        ))
        assert False, "应该抛出 429"
    except HTTPException as e:
        assert e.status_code == 429


def test_login_rate_limit_key_includes_ip(monkeypatch):
    """速率限制的 key 应该包含客户端 IP 与归一化账号摘要"""
    captured = {}

    async def fake_rate_limiter_check(key, interval_seconds):
        captured["key"] = key
        captured["interval"] = interval_seconds

    user = {"id": 1, "username": "admin", "full_name": "Admin", "role_code": "admin", "student_id": None}
    _patch_login_deps(monkeypatch, user=user)
    monkeypatch.setattr(auth_api.rate_limiter, "check", fake_rate_limiter_check)

    asyncio.run(auth_api.login_for_access_token(
        response=Response(),
        request=_make_request(ip="10.0.0.1"),
        username="admin",
        password="correct",
        db=_LoginDB(),
    ))

    assert captured["key"].startswith("login:10.0.0.1:")
    assert captured["interval"] > 0


def test_login_allows_different_students_behind_same_nat_ip_and_blocks_same_account(monkeypatch):
    """学校 NAT 共用出口 IP 下不同学生并发登录不互限，同账号 2 秒内重复登录仍 429"""
    from app.utils.rate_limit import InMemoryRateLimiter

    mem_limiter = InMemoryRateLimiter()
    users = {
        "20240001": {"id": 11, "username": "20240001", "full_name": "学生A", "role_code": "student", "student_id": "20240001"},
        "20240002": {"id": 12, "username": "20240002", "full_name": "学生B", "role_code": "student", "student_id": "20240002"},
    }
    current_user = {"value": users["20240001"]}
    _patch_login_deps(monkeypatch, user=users["20240001"])

    async def fake_auth(db, username, password, **kwargs):
        u = users.get(username.strip().lower())
        if u:
            current_user["value"] = u
        return u

    async def fake_verify_rt(db, token):
        return {"user_id": current_user["value"]["id"]}

    monkeypatch.setattr(auth_api, "authenticate_user_auto", fake_auth)
    monkeypatch.setattr(auth_api, "verify_refresh_token", fake_verify_rt)
    monkeypatch.setattr(auth_api.rate_limiter, "check", mem_limiter.check)
    monkeypatch.setattr(auth_api.rate_limiter, "check_window", mem_limiter.check_window)

    nat_ip = "223.108.53.36"
    res_a = asyncio.run(auth_api.login_for_access_token(
        response=Response(), request=_make_request(ip=nat_ip),
        username="20240001", password="ok", db=_LoginDB(),
    ))
    res_b = asyncio.run(auth_api.login_for_access_token(
        response=Response(), request=_make_request(ip=nat_ip),
        username="20240002", password="ok", db=_LoginDB(),
    ))
    assert res_a["student_id"] == "20240001"
    assert res_b["student_id"] == "20240002"

    # 同账号（含前后空白/大小写变化）2 秒内再次登录仍触发 429
    try:
        asyncio.run(auth_api.login_for_access_token(
            response=Response(), request=_make_request(ip=nat_ip),
            username="  20240001 ", password="ok", db=_LoginDB(),
        ))
        assert False, "同 IP 同账号 2 秒内重复登录应返回 429"
    except HTTPException as exc:
        assert exc.status_code == 429


def test_login_ip_burst_window_caps_credential_stuffing(monkeypatch):
    """同 IP 短时间遍历大量不同账号达到突发上限时应返回 429"""
    from app.utils.rate_limit import InMemoryRateLimiter

    mem_limiter = InMemoryRateLimiter()
    _patch_login_deps(monkeypatch, user=None)
    monkeypatch.setattr(auth_api, "AUTH_IP_BURST_LIMIT", 3)
    monkeypatch.setattr(auth_api.rate_limiter, "check", mem_limiter.check)
    monkeypatch.setattr(auth_api.rate_limiter, "check_window", mem_limiter.check_window)

    nat_ip = "223.108.53.36"
    for idx in range(3):
        try:
            asyncio.run(auth_api.login_for_access_token(
                response=Response(), request=_make_request(ip=nat_ip),
                username=f"probe_{idx}", password="bad", db=_LoginDB(),
            ))
            assert False
        except HTTPException as exc:
            assert exc.status_code == 401

    try:
        asyncio.run(auth_api.login_for_access_token(
            response=Response(), request=_make_request(ip=nat_ip),
            username="probe_overflow", password="bad", db=_LoginDB(),
        ))
        assert False, "超出整 IP 突发上限应返回 429"
    except HTTPException as exc:
        assert exc.status_code == 429


def test_refresh_allows_different_families_behind_same_nat_ip_and_blocks_same_family(monkeypatch):
    """同 NAT 出口下不同会话族的 /refresh 不互限，同一会话族 5 秒内重复刷新仍 429"""
    from app.core.session_family import new_family_refresh
    from app.utils.rate_limit import InMemoryRateLimiter

    mem_limiter = InMemoryRateLimiter()
    rt_a = new_family_refresh()
    rt_b = new_family_refresh()
    monkeypatch.setattr(auth_api.rate_limiter, "check", mem_limiter.check)
    monkeypatch.setattr(auth_api.rate_limiter, "check_window", mem_limiter.check_window)

    async def fake_rotate(db, token, commit=False):
        return None  # 只要通过限流进入业务即返回 401

    monkeypatch.setattr(auth_api, "rotate_refresh_token", fake_rotate)
    nat_ip = "223.108.53.36"

    for token in (rt_a, rt_b):
        try:
            asyncio.run(auth_api.refresh_access_token(
                request=_make_request(ip=nat_ip), response=Response(),
                refresh_token=token, db=_LoginDB(),
            ))
            assert False
        except HTTPException as exc:
            assert exc.status_code == 401

    # 同一会话族（即使轮换了 secret 部分）5 秒内再次刷新触发 429
    rt_a_rotated = new_family_refresh(auth_api.refresh_family(rt_a))
    try:
        asyncio.run(auth_api.refresh_access_token(
            request=_make_request(ip=nat_ip), response=Response(),
            refresh_token=rt_a_rotated, db=_LoginDB(),
        ))
        assert False, "同一会话族 5 秒内重复刷新应返回 429"
    except HTTPException as exc:
        assert exc.status_code == 429


def test_dev_quick_login_enabled_in_dev(monkeypatch):
    user = {
        "id": 1,
        "username": "admin",
        "full_name": "系统超级管理员",
        "role_code": "super_admin",
        "student_id": None,
    }
    _patch_login_deps(monkeypatch, user=user)
    captured = {}

    async def fake_authenticate(db, username, password, **kwargs):
        captured["username"] = username
        captured["password"] = password
        return user

    monkeypatch.setattr(auth_api, "authenticate_user_auto", fake_authenticate)
    monkeypatch.setattr(auth_api.settings, "ENABLE_DEV_QUICK_LOGIN", True)
    monkeypatch.setattr(auth_api.settings, "DEBUG", True)
    monkeypatch.setattr(auth_api.settings, "DEPLOYMENT_ENV", "docker")
    monkeypatch.setattr(auth_api.settings, "SUPER_ADMIN_USERNAME", "admin")
    monkeypatch.setattr(auth_api.settings, "SUPER_ADMIN_PASSWORD", "dev-secret")

    result = asyncio.run(auth_api.dev_quick_login(
        response=Response(),
        request=_make_request(),
        db=_LoginDB(),
    ))

    assert captured == {"username": "admin", "password": "dev-secret"}
    assert result["access_token"] == "mock-access-token"
    assert result["role_code"] == "super_admin"


def test_dev_quick_login_disabled_by_default_flag(monkeypatch):
    monkeypatch.setattr(auth_api.settings, "ENABLE_DEV_QUICK_LOGIN", False)
    monkeypatch.setattr(auth_api.settings, "DEBUG", True)
    monkeypatch.setattr(auth_api.settings, "DEPLOYMENT_ENV", "development")

    try:
        asyncio.run(auth_api.dev_quick_login(
            response=Response(),
            request=_make_request(),
            db=object(),
        ))
        assert False, "未显式开启 ENABLE_DEV_QUICK_LOGIN 时应返回 404"
    except HTTPException as e:
        assert e.status_code == 404


def test_dev_quick_login_disabled_when_not_debug(monkeypatch):
    monkeypatch.setattr(auth_api.settings, "ENABLE_DEV_QUICK_LOGIN", True)
    monkeypatch.setattr(auth_api.settings, "DEBUG", False)
    monkeypatch.setattr(auth_api.settings, "DEPLOYMENT_ENV", "development")

    try:
        asyncio.run(auth_api.dev_quick_login(
            response=Response(),
            request=_make_request(),
            db=object(),
        ))
        assert False, "非 DEBUG 模式应返回 404"
    except HTTPException as e:
        assert e.status_code == 404


def test_dev_quick_login_disabled_in_production(monkeypatch):
    monkeypatch.setattr(auth_api.settings, "ENABLE_DEV_QUICK_LOGIN", True)
    monkeypatch.setattr(auth_api.settings, "DEBUG", True)
    monkeypatch.setattr(auth_api.settings, "DEPLOYMENT_ENV", "production")

    try:
        asyncio.run(auth_api.dev_quick_login(
            response=Response(),
            request=_make_request(),
            db=object(),
        ))
        assert False, "生产环境应返回 404"
    except HTTPException as e:
        assert e.status_code == 404


def test_settings_rejects_dev_quick_login_in_production():
    from app.core.config import Settings

    for overrides in (
        {"ENABLE_DEV_QUICK_LOGIN": True, "DEBUG": True, "DEPLOYMENT_ENV": "production"},
        {
            "ENABLE_DEV_QUICK_LOGIN": True,
            "DEBUG": False,
            "DEPLOYMENT_ENV": "development",
            "SECRET_KEY": "a" * 32,
            "POSTGRES_PASSWORD": "pw",
            "SUPER_ADMIN_PASSWORD": "pw",
            "AGENT_API_KEY_ENCRYPTION_KEY": "MDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDA=",
        },
    ):
        try:
            Settings(_env_file=None, **overrides)
            assert False, f"应拒绝配置: {overrides}"
        except ValueError as exc:
            assert "ENABLE_DEV_QUICK_LOGIN" in str(exc)
