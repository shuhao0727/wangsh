"""公开课托管 HTML 与生产安全响应头（CSP / X-Frame-Options / Permissions-Policy）回归测试。"""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

import main as app_main
from app.api.endpoints.it import open_lessons_relay as relay_ep
from app.core.deps import get_current_user_or_none, require_admin
from app.db.database import get_db


def _build_test_app() -> FastAPI:
    app = FastAPI()
    app.add_middleware(app_main.SecurityHeadersMiddleware)
    app.include_router(relay_ep.router, prefix="/api/v1")

    @app.get("/api/v1/regular-check")
    async def regular_check():
        return {"ok": True}

    async def _fake_db():
        yield None

    async def _fake_admin():
        return {"id": 1, "role_code": "admin", "username": "teacher"}

    async def _fake_anon():
        return None

    app.dependency_overrides[get_db] = _fake_db
    app.dependency_overrides[require_admin] = _fake_admin
    app.dependency_overrides[get_current_user_or_none] = _fake_anon
    return app


def test_production_hosted_open_lesson_allows_sameorigin_iframe_and_keeps_default_strict(
    tmp_path: Path, monkeypatch
):
    """生产模式（DEBUG=False）下托管公开课允许同源 iframe，普通接口保持严格拦截。"""
    student_html = tmp_path / "student.html"
    teacher_html = tmp_path / "teacher.html"
    student_html.write_text("<!doctype html><h1>Student</h1>", encoding="utf-8")
    teacher_html.write_text("<!doctype html><h1>Teacher</h1>", encoding="utf-8")

    fake_lesson = SimpleNamespace(
        code="demo_lesson",
        package_version=2,
        student_entry="student.html",
        teacher_entry="teacher.html",
    )

    async def _fake_get_lesson(_db, code: str, *, require_enabled: bool = True):
        assert code == "demo_lesson"
        return fake_lesson

    def _fake_resolve(_code: str, _version: int, rel_path: str):
        if rel_path == "teacher.html":
            return teacher_html, "text/html; charset=utf-8"
        return student_html, "text/html; charset=utf-8"

    monkeypatch.setattr(app_main.settings, "DEBUG", False)
    monkeypatch.setattr(relay_ep.relay_service, "get_lesson_by_code", _fake_get_lesson)
    monkeypatch.setattr(relay_ep.pkg_service, "resolve_hosted_file", _fake_resolve)

    client = TestClient(_build_test_app())

    # 1. 学生端托管 HTML：必须允许同源 iframe，不得被默认 CSP 的 frame-ancestors 'none' 拦截
    student_res = client.get("/api/v1/it/open-lessons/hosted/demo_lesson/student.html")
    assert student_res.status_code == 200
    assert student_res.headers["x-frame-options"] == "SAMEORIGIN"
    assert student_res.headers["cache-control"] == "no-store"
    student_csp = student_res.headers["content-security-policy"]
    assert "frame-ancestors 'self'" in student_csp
    assert "frame-ancestors 'none'" not in student_csp
    assert "connect-src 'self' blob: ws: wss:" in student_csp
    assert "microphone=(self)" in student_res.headers["permissions-policy"]

    # 2. 教师端托管入口：同样允许同源 iframe
    teacher_res = client.get("/api/v1/it/open-lessons/hosted/demo_lesson/teacher")
    assert teacher_res.status_code == 200
    assert teacher_res.headers["x-frame-options"] == "SAMEORIGIN"
    assert teacher_res.headers["cache-control"] == "no-store"
    teacher_csp = teacher_res.headers["content-security-policy"]
    assert "frame-ancestors 'self'" in teacher_csp
    assert "frame-ancestors 'none'" not in teacher_csp

    # 3. 普通业务接口在生产模式下仍严格保持 DENY + frame-ancestors 'none' + HSTS
    regular_res = client.get("/api/v1/regular-check")
    assert regular_res.status_code == 200
    assert regular_res.headers["x-frame-options"] == "DENY"
    regular_csp = regular_res.headers["content-security-policy"]
    assert "frame-ancestors 'none'" in regular_csp
    assert "strict-transport-security" in regular_res.headers
    assert "microphone=(self)" in regular_res.headers["permissions-policy"]


def test_hosted_html_injects_sandbox_shim_and_cors_only_for_public_assets(
    tmp_path: Path, monkeypatch
):
    """托管 HTML 注入沙箱桥接脚本；JS 静态资源原样返回并带无凭据 CORS；教师端入口不开放 CORS *。"""
    student_html = tmp_path / "student.html"
    teacher_html = tmp_path / "teacher.html"
    app_js = tmp_path / "app.js"
    student_html.write_text("<!doctype html><html><head><title>S</title></head><body>Hi</body></html>", encoding="utf-8")
    teacher_html.write_text("<!doctype html><html><head><title>T</title></head><body>Hi</body></html>", encoding="utf-8")
    app_js.write_text("console.log('raw-js');", encoding="utf-8")

    fake_lesson = SimpleNamespace(
        code="demo_lesson",
        package_version=3,
        student_entry="student.html",
        teacher_entry="teacher.html",
    )

    async def _fake_get_lesson(_db, code: str, *, require_enabled: bool = True):
        return fake_lesson

    def _fake_resolve(_code: str, _version: int, rel_path: str):
        if rel_path == "teacher.html":
            return teacher_html, "text/html; charset=utf-8"
        if rel_path == "app.js":
            return app_js, "application/javascript"
        return student_html, "text/html; charset=utf-8"

    monkeypatch.setattr(relay_ep.relay_service, "get_lesson_by_code", _fake_get_lesson)
    monkeypatch.setattr(relay_ep.pkg_service, "resolve_hosted_file", _fake_resolve)

    client = TestClient(_build_test_app())

    stu_res = client.get("/api/v1/it/open-lessons/hosted/demo_lesson/student.html")
    assert stu_res.status_code == 200
    assert 'data-ws-open-lesson-bridge="1"' in stu_res.text
    assert "BridgedEventSource.CLOSED = 2" in stu_res.text
    assert "pagehide" in stu_res.text
    assert stu_res.headers.get("access-control-allow-origin") == "*"
    assert "access-control-allow-credentials" not in stu_res.headers

    js_res = client.get("/api/v1/it/open-lessons/hosted/demo_lesson/app.js")
    assert js_res.status_code == 200
    assert js_res.text == "console.log('raw-js');"
    assert 'data-ws-open-lesson-bridge="1"' not in js_res.text
    assert js_res.headers.get("access-control-allow-origin") == "*"

    tea_res = client.get("/api/v1/it/open-lessons/hosted/demo_lesson/teacher")
    assert tea_res.status_code == 200
    assert 'data-ws-open-lesson-bridge="1"' in tea_res.text
    assert "access-control-allow-origin" not in tea_res.headers


@pytest.mark.asyncio
async def test_tutor_budget_enforces_daily_quota_and_rotating_client_id_ip_cap(monkeypatch):
    """助教防刷：单课每日总配额超限返回明确 429，且旋转 client_id 无法绕过单 IP 分钟上限。"""
    counters: dict[str, int] = {}

    async def _fake_check_window(key: str, *, limit: int, window_seconds: int):
        counters[key] = counters.get(key, 0) + 1
        if counters[key] > limit:
            raise HTTPException(status_code=429, detail="rate limited")

    monkeypatch.setattr(relay_ep.rate_limiter, "check_window", _fake_check_window)
    monkeypatch.setattr(relay_ep.settings, "OPEN_LESSON_TUTOR_IP_LIMIT_PER_MIN", 3)
    monkeypatch.setattr(relay_ep.settings, "OPEN_LESSON_TUTOR_DAILY_LIMIT", 2)

    fake_req = SimpleNamespace(
        client=SimpleNamespace(host="203.0.113.9"),
        headers={},
    )

    # 1. 前 2 次放行，第 3 次命中单课每日预算并给出清晰中文提示
    await relay_ep._enforce_tutor_budget(fake_req, "lesson_a", None, "c1")
    await relay_ep._enforce_tutor_budget(fake_req, "lesson_a", None, "c2")
    with pytest.raises(HTTPException) as daily_exc:
        await relay_ep._enforce_tutor_budget(fake_req, "lesson_a", None, "c3")
    assert daily_exc.value.status_code == 429
    assert "今日 AI 助教调用已达上限" in str(daily_exc.value.detail)

    # 2. 即使切换到另一门课并不断旋转 client_id，第 4 次请求仍会被同一 IP 分钟限额（3）拦截
    with pytest.raises(HTTPException) as ip_exc:
        await relay_ep._enforce_tutor_budget(fake_req, "lesson_b", None, "c4-rotated")
    assert ip_exc.value.status_code == 429


def test_security_headers_and_csp_single_source_contract_across_all_five_entrypoints():
    """跨 5 处安全头契约测试：防止 Caddy 生产/开发网关、前端 Caddy、FastAPI 中间件与公开课托管 CSP 漂移。"""
    repo_root = Path(__file__).resolve().parents[3]
    gateway_prod = (repo_root / "gateway/Caddyfile").read_text(encoding="utf-8")
    gateway_dev = (repo_root / "gateway/Caddyfile.dev").read_text(encoding="utf-8")
    frontend_prod = (repo_root / "frontend/caddy/Caddyfile.prod").read_text(encoding="utf-8")
    backend_main = (repo_root / "backend/main.py").read_text(encoding="utf-8")
    hosted_csp = relay_ep._HOSTED_CONTENT_SECURITY_POLICY

    # 1. 所有 4 处统一头定义必须一致放行同源麦克风（录音/语音课堂交互）并禁止摄像头/定位
    for label, text in (
        ("gateway/Caddyfile", gateway_prod),
        ("gateway/Caddyfile.dev", gateway_dev),
        ("frontend/caddy/Caddyfile.prod", frontend_prod),
        ("backend/main.py", backend_main),
    ):
        assert "camera=(), microphone=(self), geolocation=()" in text, f"Permissions-Policy drifted in {label}"
        assert "object-src 'none'" in text, f"object-src 'none' missing in {label}"
        assert "base-uri 'self'" in text, f"base-uri 'self' missing in {label}"
        assert "form-action 'self'" in text, f"form-action 'self' missing in {label}"
        assert "connect-src 'self' blob:" in text, f"connect-src blob: missing in {label}"

    # 2. 公开课托管端点必须同时在后端与网关放行同源嵌入，主站默认路径严格 DENY + frame-ancestors 'none'
    assert "frame-ancestors 'self'" in hosted_csp
    assert "object-src 'none'" in hosted_csp
    assert "connect-src 'self' blob:" in hosted_csp
    for label, text in (
        ("gateway/Caddyfile", gateway_prod),
        ("gateway/Caddyfile.dev", gateway_dev),
    ):
        assert "/api/v1/it/open-lessons/hosted/*" in text, f"open-lesson matcher missing in {label}"
        assert "frame-ancestors 'self'" in text, f"open-lesson frame-ancestors 'self' missing in {label}"
        assert "frame-ancestors 'none'" in text, f"default frame-ancestors 'none' missing in {label}"
    assert "frame-ancestors 'none'" in frontend_prod
    assert "frame-ancestors 'none'" in backend_main
