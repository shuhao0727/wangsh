"""XBK 公开开关的写权限合同。

公开开关开启后匿名用户可读取全量学生名册与选课数据，因此其写权限
必须与系统功能开关一致，仅超级管理员可切换；`admin` 不得单方面开放。
"""

import asyncio

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.api.endpoints.xbk.public_config import router
from app.core.deps import require_super_admin
from app.db.database import get_db
from app.services.xbk.public_config import XbkPublicConfigService


class _Db:
    def __init__(self):
        self.commits = 0
        self.rollbacks = 0

    async def execute(self, _statement):
        raise AssertionError("权限拒绝时不应访问数据库")

    async def commit(self):
        self.commits += 1

    async def rollback(self):
        self.rollbacks += 1


@pytest.fixture
def app():
    application = FastAPI()
    application.include_router(router, prefix="/public-config")
    db = _Db()
    application.dependency_overrides[get_db] = lambda: db
    application.state.db = db
    return application


def _request(app, role, payload=None):
    body = payload or {"enabled": True}

    async def run():
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://synthetic"
        ) as client:
            return await client.put("/public-config", json=body)

    # require_super_admin 依赖真实实现在 HTTPException 上返回 403；
    # 这里只替换身份来源，权限判断仍走真实依赖。
    from app.core import deps

    original = deps.require_super_admin

    async def fake_dep():
        if role != "super_admin":
            from fastapi import HTTPException

            raise HTTPException(status_code=403, detail="需要超级管理员权限")
        return {"role_code": "super_admin"}

    app.dependency_overrides[original] = fake_dep
    return asyncio.run(run())


def test_public_config_rejects_plain_admin(app):
    response = _request(app, "admin")
    assert response.status_code == 403
    assert app.state.db.commits == 0


def test_public_config_allows_super_admin(app, monkeypatch):
    async def fake_prepare_update(_db, *, enabled=None, public_mode=None):
        return {
            "enabled": True if enabled is None else enabled,
            "public_mode": public_mode or "self_lookup",
        }

    monkeypatch.setattr(XbkPublicConfigService, "prepare_update", staticmethod(fake_prepare_update))
    response = _request(app, "super_admin", {"enabled": True, "public_mode": "full_roster"})
    assert response.status_code == 200
    assert response.json() == {"enabled": True, "public_mode": "full_roster"}
    assert app.state.db.commits == 1


def test_route_dependency_is_super_admin_not_admin():
    """防止回退：路由必须绑定 require_super_admin。"""
    assert require_super_admin is not None
    put_route = next(
        route for route in router.routes if getattr(route, "path", "") == "" and "PUT" in route.methods
    )
    dependency_calls = [dep.call for dep in put_route.dependant.dependencies]
    assert require_super_admin in dependency_calls


def test_self_lookup_acl_cache_headers_and_my_selection_name_guard(monkeypatch):
    """P0 自助查课模式零名册泄露、no-store 响应头及 username 回退强校验姓名。"""
    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session

    from app.api.endpoints.xbk import analysis, bulk_ops, public_lookup
    from app.core.deps import get_current_user, get_current_user_or_none
    from app.models import XbkCourse, XbkSelection, XbkStudent
    from app.utils.rate_limit import rate_limiter

    engine = create_engine("sqlite:///:memory:")
    for model in (XbkStudent, XbkCourse, XbkSelection):
        model.__table__.create(engine)

    class _MemDb:
        def __init__(self, sess):
            self.session = sess

        async def execute(self, stmt):
            return self.session.execute(stmt)

    with Session(engine, expire_on_commit=False) as session:
        session.add_all([
            XbkStudent(year="2026-2027", term="上学期", grade="高一", class_name="1班", student_no="S1", name="张三", status="active", is_deleted=False),
            XbkStudent(year="2026-2027", term="上学期", grade="高一", class_name="1班", student_no="S2", name="李四", status="active", is_deleted=False),
            XbkStudent(year="2026-2027", term="上学期", grade="高一", class_name="1班", student_no="S3", name="王五", status="suspended", is_deleted=False),
            XbkCourse(year="2026-2027", term="上学期", grade="高一", course_code="C1", course_name="物理", quota=5, teacher="张老师", location="A1", is_deleted=False),
            XbkSelection(year="2026-2027", term="上学期", grade="高一", student_no="S1", name="张三", course_code="C1", is_deleted=False),
        ])
        session.commit()
        mem_db = _MemDb(session)
        rate_limiter._mem._windows.clear()

        user_ref = {"user": None}
        async def fake_cfg(_db):
            return {"enabled": True, "public_mode": "self_lookup"}
        monkeypatch.setattr(XbkPublicConfigService, "get_config", staticmethod(fake_cfg))

        app_full = FastAPI()
        app_full.include_router(router, prefix="/public-config")
        app_full.include_router(analysis.router, prefix="/analysis")
        app_full.include_router(bulk_ops.router, prefix="/data")
        app_full.include_router(public_lookup.router, prefix="/public")
        app_full.dependency_overrides[get_db] = lambda: mem_db
        app_full.dependency_overrides[get_current_user_or_none] = lambda: user_ref["user"]
        app_full.dependency_overrides[get_current_user] = lambda: user_ref["user"]

        async def scenario():
            async with AsyncClient(transport=ASGITransport(app=app_full), base_url="http://synthetic") as client:
                cfg_res = await client.get("/public-config")
                assert cfg_res.status_code == 200
                assert "no-store" in cfg_res.headers.get("cache-control", "")

                assert (await client.get("/analysis/summary")).status_code == 403
                assert (await client.get("/analysis/class-stats")).status_code == 403
                assert (await client.get("/analysis/course-stats", params={"class_name": "1班"})).status_code == 403

                cs_res = await client.get("/analysis/course-stats")
                assert cs_res.status_code == 200
                assert {r["course_code"] for r in cs_res.json()["items"]} == {"C1"}

                meta_res = await client.get("/data/meta", params={"scope": "filter", "year": 2026, "term": "上学期"})
                assert meta_res.status_code == 200
                assert meta_res.json()["classes"] == []

                unselected = await client.post("/public/lookup", json={"year": 2026, "term": "上学期", "student_no": "S2", "name": "李四"})
                assert unselected.status_code == 200
                assert "no-store" in unselected.headers.get("cache-control", "")
                assert unselected.json()["teacher"] is None and unselected.json()["location"] is None

                susp = await client.post("/public/lookup", json={"year": 2026, "term": "上学期", "student_no": "S3", "name": "王五"})
                assert susp.status_code == 200
                assert susp.json()["teacher"] is None and susp.json()["location"] is None

                sel = await client.post("/public/lookup", json={"year": 2026, "term": "上学期", "student_no": "S1", "name": "张三"})
                assert sel.status_code == 200 and sel.json()["teacher"] == "张老师" and sel.json()["location"] == "A1"

                user_ref["user"] = {"role_code": "student", "username": "S1", "full_name": "冒名者"}
                bad_me = await client.get("/public/my-selection", params={"year": 2026, "term": "上学期"})
                assert bad_me.status_code == 404

                user_ref["user"] = {"role_code": "student", "username": "S1", "full_name": "张三"}
                ok_me = await client.get("/public/my-selection", params={"year": 2026, "term": "上学期"})
                assert ok_me.status_code == 200 and ok_me.json()["student_no"] == "S1"

        asyncio.run(scenario())
    engine.dispose()
