"""验证智能体两类统计口径（general 含历史非 dify）与列表分页 total 修复。"""

import asyncio
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import FastAPI
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.endpoints.agents.ai_agents import crud as crud_api
from app.models.agents.ai_agent import AIAgent
from app.services.agents import count_agents, get_agent_statistics, get_agents


@asynccontextmanager
async def agent_test_env():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    try:
        async with engine.begin() as conn:
            await conn.run_sync(AIAgent.__table__.create)

        factory = async_sessionmaker(engine, expire_on_commit=False)
        base_time = datetime(2026, 12, 1, 9, 0, 0, tzinfo=timezone.utc)
        async with factory() as db:
            db.add_all(
                [
                    AIAgent(
                        name="g1",
                        agent_type="general",
                        is_active=True,
                        is_deleted=False,
                        created_at=base_time + timedelta(minutes=1),
                    ),
                    AIAgent(
                        name="g2",
                        agent_type="general",
                        is_active=True,
                        is_deleted=False,
                        created_at=base_time + timedelta(minutes=2),
                    ),
                    AIAgent(
                        name="g3",
                        agent_type="general",
                        is_active=False,
                        is_deleted=False,
                        created_at=base_time + timedelta(minutes=3),
                    ),
                    AIAgent(
                        name="o1",
                        agent_type="openai",
                        is_active=True,
                        is_deleted=False,
                        created_at=base_time + timedelta(minutes=4),
                    ),
                    AIAgent(
                        name="o2",
                        agent_type="openai",
                        is_active=True,
                        is_deleted=False,
                        created_at=base_time + timedelta(minutes=5),
                    ),
                    AIAgent(
                        name="d1",
                        agent_type="dify",
                        is_active=True,
                        is_deleted=False,
                        created_at=base_time + timedelta(minutes=6),
                    ),
                    AIAgent(
                        name="del1",
                        agent_type="openai",
                        is_active=False,
                        is_deleted=True,
                        created_at=base_time + timedelta(minutes=7),
                    ),
                ]
            )
            await db.commit()

        app = FastAPI()
        app.include_router(crud_api.router, prefix="/ai-agents")

        async def fake_admin():
            return {"id": 1, "role_code": "super_admin"}

        async def fake_db():
            async with factory() as session:
                yield session

        app.dependency_overrides[crud_api.require_admin] = fake_admin
        app.dependency_overrides[crud_api.get_db] = fake_db

        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://test-agents",
        ) as client:
            yield client, factory
    finally:
        await engine.dispose()


def test_agent_statistics_folds_legacy_non_dify_into_general():
    async def scenario():
        async with agent_test_env() as (_, factory):
            async with factory() as db:
                stats = await get_agent_statistics(db)
                assert stats.total == 6
                assert stats.generalCount == 5
                assert stats.difyCount == 1
                assert stats.generalCount + stats.difyCount == stats.total
                assert stats.activeCount == 5
                assert stats.deleted_agents == 1

                general_agents = await get_agents(db, agent_type="general")
                assert {a.name for a in general_agents} == {"g1", "g2", "g3", "o1", "o2"}
                assert await count_agents(db, agent_type="general") == 5

                dify_agents = await get_agents(db, agent_type="dify")
                assert [a.name for a in dify_agents] == ["d1"]
                assert await count_agents(db, agent_type="dify") == 1

    asyncio.run(scenario())


def test_read_agents_returns_total_matching_query_not_page_len():
    async def scenario():
        async with agent_test_env() as (client, _):
            resp = await client.get("/ai-agents/", params={"skip": 0, "limit": 2})
            assert resp.status_code == 200
            data = resp.json()
            assert len(data["items"]) == 2
            assert data["total"] == 6
            assert data["page"] == 1
            assert data["page_size"] == 2
            assert data["total_pages"] == 3

            general_page = await client.get(
                "/ai-agents/",
                params={"skip": 2, "limit": 2, "agent_type": "general"},
            )
            assert general_page.status_code == 200
            g_data = general_page.json()
            assert len(g_data["items"]) == 2
            assert g_data["total"] == 5
            assert g_data["page"] == 2
            assert g_data["total_pages"] == 3

            inactive_page = await client.get(
                "/ai-agents/",
                params={"skip": 0, "limit": 10, "is_active": "false"},
            )
            assert inactive_page.status_code == 200
            i_data = inactive_page.json()
            assert i_data["total"] == 1
            assert [item["name"] for item in i_data["items"]] == ["g3"]

    asyncio.run(scenario())
