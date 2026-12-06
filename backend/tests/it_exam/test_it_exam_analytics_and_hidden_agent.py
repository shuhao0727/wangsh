"""会考学情班级过滤/排序、答卷时间戳与隐藏智能体阅卷回归测试。"""

import asyncio
from datetime import datetime, timezone
from types import SimpleNamespace

from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.ext.compiler import compiles

from app.db.database import Base


@compiles(JSONB, "sqlite")
def _compile_jsonb_sqlite(_type, _compiler, **_kw):
    return "JSON"
from app.models.agents import AIAgent
from app.models.core import FeatureFlag, User
from app.services.agents.chat_common import prepare_chat_context
from app.services.it_exam.attempt_merge import build_attempt_detail_payload
from app.services.it_exam.serializers import (
    get_active_grading_agent_id,
    get_exam_config,
    load_student_class_filters,
    save_exam_config,
)


async def _make_session_factory():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(
            Base.metadata.create_all,
            tables=[User.__table__, AIAgent.__table__, FeatureFlag.__table__],
        )
    return engine, async_sessionmaker(engine, expire_on_commit=False)


def test_student_class_filters_exclude_teachers_and_deleted_and_sort_naturally():
    async def run():
        engine, factory = await _make_session_factory()
        try:
            async with factory() as db:
                db.add_all(
                    [
                        User(username="t1", full_name="教师", role_code="teacher", study_year="2026", class_name="教师", is_active=True, is_deleted=False),
                        User(username="s1", full_name="生1", role_code="student", study_year="2026", class_name="高一(11)班", is_active=True, is_deleted=False),
                        User(username="s2", full_name="生2", role_code="student", study_year="2026", class_name="高一(2)班", is_active=True, is_deleted=False),
                        User(username="s3", full_name="生3", role_code="student", study_year="2026", class_name="高一(1)班", is_active=True, is_deleted=False),
                        User(username="s4", full_name="生4", role_code="student", study_year="2025", class_name="高二(3)班", is_active=True, is_deleted=False),
                        User(username="s5", full_name="未删停用", role_code="student", study_year="2026", class_name="高一(9)班", is_active=False, is_deleted=False),
                        User(username="s6", full_name="已删除", role_code="student", study_year="2026", class_name="高一(98)班", is_active=True, is_deleted=True),
                    ]
                )
                await db.commit()
                classes, years = await load_student_class_filters(db)
                assert years == ["2026", "2025"]
                assert [(c["study_year"], c["class_name"]) for c in classes] == [
                    ("2026", "高一(1)班"),
                    ("2026", "高一(2)班"),
                    ("2026", "高一(9)班"),
                    ("2026", "高一(11)班"),
                    ("2025", "高二(3)班"),
                ]
        finally:
            await engine.dispose()

    asyncio.run(run())


def test_admin_analytics_excludes_deleted_user_attempts():
    from app.models.it.exam import ItExamAttempt, ItExamQuestion, ItExamStudentMastery
    from app.services.it_exam.admin_service import get_admin_analytics

    async def run():
        engine = create_async_engine("sqlite+aiosqlite:///:memory:")
        async with engine.begin() as conn:
            await conn.run_sync(
                Base.metadata.create_all,
                tables=[
                    User.__table__,
                    ItExamQuestion.__table__,
                    ItExamAttempt.__table__,
                    ItExamStudentMastery.__table__,
                ],
            )
        factory = async_sessionmaker(engine, expire_on_commit=False)
        try:
            async with factory() as db:
                alive = User(id=1, username="alive", full_name="在籍生", role_code="student", study_year="2026", class_name="高一(1)班", is_active=True, is_deleted=False)
                deleted = User(id=2, username="gone", full_name="已删生", role_code="student", study_year="2024", class_name="高三(11)班", is_active=True, is_deleted=True)
                q = ItExamQuestion(id=1, section_type="choice", question_type="single", content_hash="h1", title="题1", knowledge_tag="1. 网络基础", stem_md="stem", answer_json={"answer": "A"})
                db.add_all([alive, deleted, q])
                await db.flush()
                now = datetime(2026, 12, 2, 10, 0, tzinfo=timezone.utc)
                db.add_all([
                    ItExamAttempt(user_id=1, mode="mock_paper", title="卷1", status="submitted", questions_snapshot_json=[], earned_score=80, total_score=100, duration_seconds=120, submitted_at=now),
                    ItExamAttempt(user_id=2, mode="mock_paper", title="卷2", status="submitted", questions_snapshot_json=[], earned_score=20, total_score=100, duration_seconds=60, submitted_at=now),
                    ItExamStudentMastery(user_id=1, question_id=1, section_type="choice", attempt_count=1, correct_count=1, wrong_count=0),
                    ItExamStudentMastery(user_id=2, question_id=1, section_type="choice", attempt_count=1, correct_count=0, wrong_count=1),
                ])
                await db.commit()

                res = await get_admin_analytics(db)
                assert res["summary"]["total_submissions"] == 1
                assert res["summary"]["avg_score_percent"] == 80.0
                assert [r["full_name"] for r in res["student_records"]] == ["在籍生"]
                assert res["top_wrong_questions"] == []
                assert res["available_classes"] == [{"study_year": "2026", "class_name": "高一(1)班"}]
        finally:
            await engine.dispose()

    asyncio.run(run())


def test_hidden_agent_can_be_selected_and_remains_bound_for_grading():
    async def run():
        engine, factory = await _make_session_factory()
        try:
            async with factory() as db:
                visible = AIAgent(name="前台助手", agent_type="openai", model_name="gpt-4o-mini", is_active=True, is_deleted=False)
                hidden = AIAgent(name="后台阅卷专用", agent_type="openai", model_name="deepseek-chat", is_active=False, is_deleted=False)
                deleted = AIAgent(name="已删助手", agent_type="openai", model_name="gpt-4", is_active=False, is_deleted=True)
                db.add_all([visible, hidden, deleted])
                await db.commit()
                await db.refresh(hidden)

                cfg = await get_exam_config(db)
                ids = [a["id"] for a in cfg["available_agents"]]
                assert visible.id in ids
                assert hidden.id in ids
                assert deleted.id not in ids
                hidden_item = next(a for a in cfg["available_agents"] if a["id"] == hidden.id)
                assert hidden_item["is_active"] is False

                saved = await save_exam_config(db, agent_id=hidden.id, enable_ai_grading=True)
                assert saved["bound_agent"] is not None
                assert saved["bound_agent"]["id"] == hidden.id
                assert await get_active_grading_agent_id(db) == hidden.id
        finally:
            await engine.dispose()

    asyncio.run(run())


def test_prepare_chat_context_allow_inactive_only_when_explicit(monkeypatch):
    fake_agent = SimpleNamespace(
        id=9,
        name="后台阅卷",
        agent_type="openai",
        model_name="deepseek-chat",
        is_active=False,
        api_endpoint="https://api.example.com/v1",
        api_key="sk-test",
    )

    async def fake_get_agent(db, agent_id, use_cache=True):
        return fake_agent

    monkeypatch.setattr("app.services.agents.chat_common.get_agent", fake_get_agent)
    monkeypatch.setattr(
        "app.services.agents.chat_common.resolve_credentials",
        lambda _a: ("https://api.example.com/v1", "sk-test"),
    )
    monkeypatch.setattr(
        "app.services.agents.chat_common.get_provider",
        lambda _t, _ep, _k: SimpleNamespace(name="openai"),
    )
    monkeypatch.setattr("app.services.agents.chat_common.build_messages", lambda _a, msg, _h: [{"role": "user", "content": msg}])

    async def run():
        try:
            await prepare_chat_context(None, 9, "hello", use_cache=False)
            assert False, "默认应拒绝已停用智能体"
        except ValueError as exc:
            assert "agent_inactive" in str(exc)

        ctx = await prepare_chat_context(None, 9, "hello", use_cache=False, allow_inactive=True)
        assert ctx.agent.id == 9

    asyncio.run(run())


def test_attempt_detail_payload_includes_started_and_submitted_timestamps():
    t0 = datetime(2026, 11, 30, 8, 0, tzinfo=timezone.utc)
    t1 = datetime(2026, 11, 30, 8, 15, tzinfo=timezone.utc)
    attempt = SimpleNamespace(
        id=42,
        status="submitted",
        title="2026 汇编综合套卷",
        mode="mock_paper",
        paper_code="p527",
        earned_score=80,
        total_score=100,
        duration_seconds=900,
        ai_summary="良好",
        answers_json={"submitted_answers": {}, "graded_items": {}},
        started_at=t0,
        submitted_at=t1,
    )
    payload = build_attempt_detail_payload(attempt, [], {})
    assert payload["started_at"] == t0
    assert payload["submitted_at"] == t1


def test_load_attempt_questions_skips_office_asset_backfill_when_disabled():
    from app.models.it.exam import ItExamAttempt, ItExamQuestion
    from app.services.it_exam.attempts import get_attempt_detail
    from app.services.it_exam.serializers import load_attempt_questions

    class _CountingSession:
        def __init__(self, inner):
            self._inner = inner
            self.scalars_calls = 0

        async def get(self, *args, **kwargs):
            return await self._inner.get(*args, **kwargs)

        async def scalars(self, *args, **kwargs):
            self.scalars_calls += 1
            return await self._inner.scalars(*args, **kwargs)

        async def scalar(self, *args, **kwargs):
            return await self._inner.scalar(*args, **kwargs)

    async def run():
        engine = create_async_engine("sqlite+aiosqlite:///:memory:")
        async with engine.begin() as conn:
            await conn.run_sync(
                Base.metadata.create_all,
                tables=[User.__table__, ItExamQuestion.__table__, ItExamAttempt.__table__],
            )
        factory = async_sessionmaker(engine, expire_on_commit=False)
        try:
            async with factory() as db:
                stu = User(id=1, username="stu1", full_name="测试生", role_code="student", is_active=True, is_deleted=False)
                q = ItExamQuestion(
                    id=501,
                    section_type="operation",
                    question_type="op_excel",
                    content_hash="h_excel_501",
                    title="Excel 操作题",
                    knowledge_tag="数据处理",
                    stem_md="完成电子表格操作",
                    score=10,
                    asset_filename="demo.xlsx",
                    asset_blob_b64="UEsDBBQAAAAIA",
                    answer_json={},
                )
                snapshot = [
                    {
                        "id": 501,
                        "section_type": "operation",
                        "question_type": "op_excel",
                        "title": "Excel 操作题",
                        "knowledge_tag": "数据处理",
                        "difficulty": 2,
                        "score": 10,
                        "stem_md": "完成电子表格操作",
                        "asset_filename": "demo.xlsx",
                        "asset_blob_b64": None,
                        "has_asset": True,
                        "answer_json": {},
                    }
                ]
                attempt = ItExamAttempt(
                    id=7,
                    user_id=1,
                    mode="mock_paper",
                    title="测试卷",
                    status="submitted",
                    questions_snapshot_json=snapshot,
                    answers_json={"submitted_answers": {}, "graded_items": {}},
                    earned_score=10,
                    total_score=10,
                    duration_seconds=300,
                    submitted_at=datetime(2026, 12, 5, 7, 0, tzinfo=timezone.utc),
                )
                db.add_all([stu, q, attempt])
                await db.commit()

                wrapped = _CountingSession(db)
                q_ids, by_id = await load_attempt_questions(wrapped, snapshot, include_assets=False)
                assert q_ids == [501]
                assert by_id[501].has_asset is True
                assert by_id[501].asset_blob_b64 is None
                assert wrapped.scalars_calls == 0

                detail = await get_attempt_detail(wrapped, 7, 99, is_staff=True)
                assert detail["attempt_id"] == 7
                assert len(detail["items"]) == 1
                assert detail["items"][0]["question"]["has_asset"] is True
                assert wrapped.scalars_calls == 0

                _, by_id_with_assets = await load_attempt_questions(wrapped, snapshot, include_assets=True)
                assert by_id_with_assets[501].asset_blob_b64 == "UEsDBBQAAAAIA"
                assert wrapped.scalars_calls == 1
        finally:
            await engine.dispose()

    asyncio.run(run())
