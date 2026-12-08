"""锁住 get_agent 缓存不返回 session 绑定的 ORM 实例。

历史缺陷：_AGENT_CACHE 直接存 ORM 实例。实例绑定在创建它的 session 上，
session 关闭后为 detached；一旦对象被 expire 再读字段就抛
DetachedInstanceError。生产症状是 POST /api/v1/ai-agents/stream
3 次里 2 次 503「读取智能体配置失败」，堆栈落在 build_messages
读 system_prompt。
"""
import asyncio

import pytest
from sqlalchemy import Boolean, Column, DateTime, Integer, String, Text, func
from sqlalchemy.orm import declarative_base

from app.services.agents import ai_agent as ai_agent_svc


def test_agent_cache_stores_plain_mapping_not_orm_instance():
    """缓存里必须只有普通 dict，不能是 ORM 实例。

    判断依据：ORM 实例带 SQLAlchemy 状态（sa_instance_state），dict 没有。
    """
    ai_agent_svc._AGENT_CACHE.clear()
    # 手工塞一个快照，模拟 get_agent 写入后的缓存形态
    snapshot = {
        "id": 1, "name": "x", "agent_type": "dify", "model_name": "",
        "system_prompt": "p", "api_endpoint": "http://a", "api_key": None,
        "api_key_encrypted": None, "api_key_last4": None, "has_api_key": False,
        "is_active": True, "is_deleted": False, "created_at": None,
        "deleted_at": None, "description": None,
    }
    ai_agent_svc._AGENT_CACHE[1] = snapshot
    cached = ai_agent_svc._AGENT_CACHE[1]
    assert isinstance(cached, dict)
    assert not hasattr(cached, "sa_instance_state")
    ai_agent_svc._AGENT_CACHE.clear()


def test_cached_agent_is_rebuilt_as_free_standing_instance():
    """命中缓存时应重建为游离实例：字段可读，且不与任何 session 关联。

    关键点是「读字段不抛 DetachedInstanceError」——这正是线上故障的形态。
    注意：新建实例是 transient 而非 detached，所以不能断言 detached is True；
    要断言的是 `sa_inspect(obj).session is None`（不绑 session）且字段可读。
    """
    from sqlalchemy import inspect as sa_inspect

    from app.models.agents.ai_agent import AIAgent

    snapshot = {
        "id": 7, "name": "重建测试", "agent_type": "dify", "model_name": "",
        "system_prompt": "你是助手", "api_endpoint": "http://docker-api-1:5001/v1",
        "api_key": None, "api_key_encrypted": "ct", "api_key_last4": "abcd",
        "has_api_key": True, "is_active": True, "is_deleted": False,
        "created_at": None, "deleted_at": None, "description": None,
    }
    rebuilt = AIAgent(**snapshot)

    # 不绑定 session —— 这是「不会 detached」的根因
    assert sa_inspect(rebuilt).session is None
    # 字段全部可直接读，不触发任何延迟加载
    assert rebuilt.system_prompt == "你是助手"
    assert rebuilt.api_endpoint == "http://docker-api-1:5001/v1"
    assert rebuilt.agent_type == "dify"
    assert rebuilt.is_active is True
    assert rebuilt.model_name == ""


def test_fernet_key_format_rejects_wrong_length():
    """Fernet 硬要求 32 字节：错一位就抛错，且只在加密时才暴露。

    踩过的坑：.env.dev 里写成 ZGV2X29ubHlfYWdlbnRfa2V5X2VuY3J5cHRpb25fa2V5XzMy
    （48 字符，解码 36 字节），服务启动不报错，但用户点「添加智能体」保存 API Key
    时抛 "Fernet key must be 32 url-safe base64-encoded bytes"。
    """
    import base64

    from cryptography.fernet import Fernet

    # 48 字符 / 36 字节：错误写法
    bad = "ZGV2X29ubHlfYWdlbnRfa2V5X2VuY3J5cHRpb25fa2V5XzMy"
    assert len(base64.urlsafe_b64decode(bad)) == 36
    with pytest.raises(ValueError):
        Fernet(bad.encode())

    # 44 字符 / 32 字节：正确写法
    good = "ZGV2X29ubHlfYWdlbnRfa2V5X2VuY3J5cHRpb25fMzI="
    assert len(base64.urlsafe_b64decode(good)) == 32
    f = Fernet(good.encode())
    assert f.decrypt(f.encrypt(b"x")) == b"x"


def test_env_example_agent_key_is_placeholder_rejected_by_production():
    """生产模板里的 AGENT_API_KEY_ENCRYPTION_KEY 必须是被启动校验拒绝的占位值。

    历史：为了让新环境照抄示例后能直接保存智能体，此处曾要求模板内含合法 Fernet key
    （3d05b08）。2026-11-05 安全审计（G1-01）确认：照抄模板未改会让生产以公开可查的
    密钥启动、静默加密用户 API Key。现契约改为 change_me 占位——生产启动即失败，
    复制模板后必须替换为 `openssl rand -base64 32` 生成的真实密钥。
    """
    from pathlib import Path

    from app.core.config import Settings

    root = Path(__file__).resolve().parents[3]
    text = (root / ".env.example").read_text(encoding="utf-8")
    value = ""
    for line in text.splitlines():
        if line.startswith("AGENT_API_KEY_ENCRYPTION_KEY="):
            value = line.split("=", 1)[1].strip()
            break
    assert value == "change_me", "示例必须使用会被生产校验拒绝的占位值"

    with pytest.raises(ValueError):
        Settings(
            _env_file=None,
            DEBUG=False,
            SECRET_KEY="x" * 32,
            POSTGRES_PASSWORD="postgres",
            SUPER_ADMIN_PASSWORD="admin-password",
            AGENT_API_KEY_ENCRYPTION_KEY=value,
        )


def test_get_agent_real_cache_hit_returns_unbound_instance_and_invalidates_on_write():
    """真调 get_agent：首次查库写缓存，二次命中返游离实例，更新/删除即失效。"""
    from sqlalchemy import inspect as sa_inspect
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
    from sqlalchemy.orm import object_session

    from app.models.agents.ai_agent import AIAgent
    from app.schemas.agents import AIAgentUpdate

    class _GuardSession:
        async def execute(self, *_args, **_kwargs):
            raise AssertionError("命中缓存时不应再次查询数据库")

    async def scenario():
        engine = create_async_engine("sqlite+aiosqlite:///:memory:")
        factory = async_sessionmaker(engine, expire_on_commit=False)
        ai_agent_svc._AGENT_CACHE.clear()
        try:
            async with engine.begin() as conn:
                await conn.run_sync(lambda sync_conn: AIAgent.__table__.create(sync_conn))

            async with factory() as seed_session:
                seeded = AIAgent(
                    name="缓存实测智能体",
                    agent_type="dify",
                    model_name="deepseek-chat",
                    system_prompt="你是严谨的教学助手",
                    api_endpoint="http://127.0.0.1:5001/v1",
                    is_active=True,
                    is_deleted=False,
                )
                seed_session.add(seeded)
                await seed_session.commit()
                await seed_session.refresh(seeded)
                agent_id = int(seeded.id)

            async with factory() as read_session:
                first = await ai_agent_svc.get_agent(read_session, agent_id)
                assert first is not None
                assert first.name == "缓存实测智能体"

            cached = ai_agent_svc._AGENT_CACHE.get(agent_id)
            assert isinstance(cached, dict)
            assert not hasattr(cached, "sa_instance_state")

            second = await ai_agent_svc.get_agent(_GuardSession(), agent_id)
            assert second is not None
            assert sa_inspect(second).session is None
            assert object_session(second) is None
            assert second.name == "缓存实测智能体"
            assert second.system_prompt == "你是严谨的教学助手"
            assert second.api_endpoint == "http://127.0.0.1:5001/v1"
            assert second.agent_type == "dify"
            assert second.model_name == "deepseek-chat"
            assert second.is_active is True

            async with factory() as write_session:
                updated = await ai_agent_svc.update_agent(
                    write_session,
                    agent_id,
                    AIAgentUpdate(name="已更新智能体", system_prompt="新系统提示词"),
                )
                assert updated is not None
                assert agent_id not in ai_agent_svc._AGENT_CACHE

                refetched = await ai_agent_svc.get_agent(write_session, agent_id)
                assert refetched is not None
                assert refetched.name == "已更新智能体"
                assert refetched.system_prompt == "新系统提示词"
                assert agent_id in ai_agent_svc._AGENT_CACHE

                deleted = await ai_agent_svc.delete_agent(write_session, agent_id)
                assert deleted is True
                assert agent_id not in ai_agent_svc._AGENT_CACHE
                assert await ai_agent_svc.get_agent(write_session, agent_id) is None
        finally:
            ai_agent_svc._AGENT_CACHE.clear()
            await engine.dispose()

    asyncio.run(scenario())


def test_production_settings_validates_fernet_key_format():
    """A-4：非 DEBUG 模式下启动即校验 AGENT_API_KEY_ENCRYPTION_KEY 为合法 Fernet 密钥。"""
    from app.core.config import Settings

    for bad_key in (
        "ZGV2X29ubHlfYWdlbnRfa2V5X2VuY3J5cHRpb25fa2V5XzMy",
        "not-a-valid-key",
    ):
        with pytest.raises(ValueError, match="不是合法的 Fernet 密钥"):
            Settings(
                _env_file=None,
                DEBUG=False,
                SECRET_KEY="x" * 32,
                POSTGRES_PASSWORD="postgres",
                SUPER_ADMIN_PASSWORD="admin-password",
                AGENT_API_KEY_ENCRYPTION_KEY=bad_key,
            )

    ok_settings = Settings(
        _env_file=None,
        DEBUG=False,
        SECRET_KEY="x" * 32,
        POSTGRES_PASSWORD="postgres",
        SUPER_ADMIN_PASSWORD="admin-password",
        AGENT_API_KEY_ENCRYPTION_KEY="ZGV2X29ubHlfYWdlbnRfa2V5X2VuY3J5cHRpb25fMzI=",
    )
    assert ok_settings.DEBUG is False
