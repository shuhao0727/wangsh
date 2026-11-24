"""信息技术会考 — 续考倒计时、草稿并发版本与已验答防覆盖实验测试"""

import base64
from datetime import datetime, timedelta, timezone
import io
import zlib

import openpyxl
import pytest
import pytest_asyncio
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.ext.compiler import compiles


@compiles(JSONB, "sqlite")
def _compile_jsonb_sqlite(_type, _compiler, **_kw):
    return "JSON"


from app.db.database import Base
from app.models.agents import AIAgent
from app.models.core import FeatureFlag, User
from app.models.it.exam import (
    ItExamAttempt,
    ItExamKnowledgePoint,
    ItExamPaper,
    ItExamQuestion,
    ItExamStudentMastery,
)
from app.schemas.it.exam import (
    DrawPracticeRequest,
    SaveDraftRequest,
    SubmitAttemptRequest,
)
from app.services.it_exam import service as exam_service


def _build_excel_bytes(with_formula: bool) -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "成绩表"
    ws.append(["姓名", "成绩"])
    ws.append(["张三", 80])
    ws.append(["李四", 95])
    if with_formula:
        ws["A4"] = "平均分"
        ws["B4"] = "=AVERAGE(B2:B3)"
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


@pytest_asyncio.fixture
async def draft_db():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    tables = [
        User.__table__,
        FeatureFlag.__table__,
        AIAgent.__table__,
        ItExamKnowledgePoint.__table__,
        ItExamQuestion.__table__,
        ItExamPaper.__table__,
        ItExamAttempt.__table__,
        ItExamStudentMastery.__table__,
    ]
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all, tables=tables)

    session_factory = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)
    async with session_factory() as db:
        db.add(
            User(
                id=101,
                username="stu_exp_01",
                hashed_password="x",
                role_code="student",
                full_name="张同学",
                student_id="20260109",
                class_name="高一(2)班",
                study_year="2026",
                is_active=True,
            )
        )
        db.add(
            ItExamQuestion(
                id=1,
                section_type="choice",
                question_type="single",
                content_hash="exp_choice_1",
                title="局域网缩写",
                knowledge_tag="网络基础·分类",
                score=2,
                stem_md="局域网英文缩写是？",
                options_json=[{"label": "A", "text": "LAN"}, {"label": "B", "text": "WAN"}],
                answer_json={"answer": "A"},
                analysis_md="LAN 为局域网。",
                is_active=True,
            )
        )
        db.add(
            ItExamQuestion(
                id=2,
                section_type="operation",
                question_type="op_python",
                content_hash="exp_py_2",
                title="累加初值",
                knowledge_tag="Python·循环",
                score=10,
                stem_md="补全初值",
                code_template="s = ①\nprint(s)",
                answer_json={"blanks": [{"index": 1, "label": "①", "answers": ["0"], "score": 10}]},
                analysis_md="初值为 0。",
                is_active=True,
            )
        )
        init_b64 = base64.b64encode(zlib.compress(_build_excel_bytes(False))).decode("ascii")
        db.add(
            ItExamQuestion(
                id=40,
                section_type="operation",
                question_type="op_excel",
                content_hash="exp_excel_40",
                title="Excel 平均分",
                knowledge_tag="Excel操作",
                score=10,
                stem_md="添加平均分公式",
                answer_json={},
                grading_rubric_json={
                    "steps": [{"index": 1, "desc": "在 B4 使用 AVERAGE 函数", "score": 10, "checks": ["formula"]}],
                    "initial_sheets": ["成绩表"],
                    "initial_snapshot": {
                        "sheet_names": ["成绩表"],
                        "formulas": [],
                        "merged_count": 0,
                        "charts_count": 0,
                        "autofilter_refs": [],
                        "non_empty_cells": 6,
                        "styled_count": 0,
                        "bordered_count": 0,
                        "rows_digest": "init",
                    },
                },
                asset_filename="score.xlsx",
                asset_blob_b64=init_b64,
                is_active=True,
            )
        )
        db.add(
            ItExamPaper(
                id=1,
                code="2026-EXP-MOCK",
                title="2026 倒计时实验模拟卷",
                year_label="2026",
                duration_minutes=45,
                total_score=12,
                question_ids_json=[1, 40],
            )
        )
        await db.commit()
        yield db

    await engine.dispose()


@pytest.mark.asyncio
async def test_mock_resume_reports_server_authoritative_remaining_seconds_52s(draft_db: AsyncSession):
    """开考 44m08s 后仅剩 52s，即便 DB 残留旧 duration_seconds=37，overview/active/saveDraft 均返回服务端剩余 52s"""
    drawn = await exam_service.draw_practice_or_exam(
        draft_db, 101, DrawPracticeRequest(mode="mock_paper", paper_code="2026-EXP-MOCK")
    )
    aid = drawn["attempt_id"]
    assert drawn["remaining_seconds"] == 45 * 60
    assert drawn["draft_revision"] == 0

    att = await draft_db.get(ItExamAttempt, aid)
    assert att is not None
    att.started_at = datetime.now(timezone.utc) - timedelta(minutes=44, seconds=8)
    att.duration_seconds = 37
    await draft_db.commit()

    overview = await exam_service.get_overview(draft_db, user_id=101)
    mock_summary = overview["active_drafts"]["mock"]
    assert mock_summary["attempt_id"] == aid
    assert mock_summary["elapsed_seconds"] >= 2648
    assert mock_summary["duration_seconds"] >= 2648
    assert mock_summary["duration_minutes"] == 45
    assert 49 <= mock_summary["remaining_seconds"] <= 52

    active = await exam_service.get_active_attempt(draft_db, 101, mode="mock")
    assert active is not None
    assert active["elapsed_seconds"] >= 2648
    assert 49 <= active["remaining_seconds"] <= 52
    assert active["draft_revision"] == 0

    saved = await exam_service.save_attempt_draft(
        draft_db,
        101,
        aid,
        SaveDraftRequest(
            duration_seconds=37,
            answers={"1": "A"},
            flagged_ids=[],
            base_revision=0,
            client_seq=1,
            client_session_id="tab-a",
        ),
    )
    assert saved["saved"] is True
    assert saved["elapsed_seconds"] >= 2648
    assert 49 <= saved["remaining_seconds"] <= 52
    assert saved["draft_revision"] == 1


@pytest.mark.asyncio
async def test_out_of_order_versioned_stale_draft_cannot_overwrite_newer_draft(draft_db: AsyncSession):
    """乱序到达的旧版本草稿（client_seq=1）不得覆盖已落盘的新草稿（client_seq=2），最终得分 2/2"""
    drawn = await exam_service.draw_practice_or_exam(
        draft_db, 101, DrawPracticeRequest(mode="choice", count=1)
    )
    aid = drawn["attempt_id"]

    newer = await exam_service.save_attempt_draft(
        draft_db,
        101,
        aid,
        SaveDraftRequest(
            duration_seconds=15,
            answers={"1": "A"},
            flagged_ids=[],
            base_revision=0,
            client_seq=2,
            client_session_id="tab-a",
        ),
    )
    assert newer["saved"] is True
    assert newer["stale"] is False
    assert newer["draft_revision"] == 1

    stale = await exam_service.save_attempt_draft(
        draft_db,
        101,
        aid,
        SaveDraftRequest(
            duration_seconds=16,
            answers={"1": "B"},
            flagged_ids=[1],
            base_revision=0,
            client_seq=1,
            client_session_id="tab-a",
        ),
    )
    assert stale["saved"] is False
    assert stale["applied"] is False
    assert stale["stale"] is True
    assert stale["reason"] == "stale_client_seq"
    assert stale["draft_revision"] == 1

    active = await exam_service.get_active_attempt(draft_db, 101, mode="choice")
    assert active is not None
    assert active["draft_answers"] == {"1": "A"}
    assert active["flagged_ids"] == []

    sub = await exam_service.submit_attempt(
        draft_db, 101, aid, SubmitAttemptRequest(duration_seconds=20, answers={})
    )
    assert sub["earned_score"] == 2
    assert sub["total_score"] == 2


@pytest.mark.asyncio
async def test_same_session_in_order_pipelining_allowed_and_foreign_stale_rev_blocked(draft_db: AsyncSession):
    """同会话顺序递增的并发草稿允许继续写入，但其他会话基于过期 revision 的写入必须拒绝"""
    drawn = await exam_service.draw_practice_or_exam(
        draft_db, 101, DrawPracticeRequest(mode="choice", count=1)
    )
    aid = drawn["attempt_id"]

    r1 = await exam_service.save_attempt_draft(
        draft_db,
        101,
        aid,
        SaveDraftRequest(
            duration_seconds=5,
            answers={"1": "B"},
            flagged_ids=[],
            base_revision=0,
            client_seq=1,
            client_session_id="tab-a",
        ),
    )
    assert r1["saved"] is True and r1["draft_revision"] == 1

    # 同 tab-a 尚未收到 r1 响应前发出 r2(base_revision=0, client_seq=2) -> 允许顺序覆盖
    r2 = await exam_service.save_attempt_draft(
        draft_db,
        101,
        aid,
        SaveDraftRequest(
            duration_seconds=6,
            answers={"1": "A"},
            flagged_ids=[],
            base_revision=0,
            client_seq=2,
            client_session_id="tab-a",
        ),
    )
    assert r2["saved"] is True and r2["draft_revision"] == 2

    # 另一个标签页 tab-b 仍拿着过期 base_revision=0 发草稿 -> 拒绝覆盖
    stale_other = await exam_service.save_attempt_draft(
        draft_db,
        101,
        aid,
        SaveDraftRequest(
            duration_seconds=10,
            answers={"1": "B"},
            flagged_ids=[],
            base_revision=0,
            client_seq=1,
            client_session_id="tab-b",
        ),
    )
    assert stale_other["saved"] is False
    assert stale_other["stale"] is True
    assert stale_other["reason"] == "stale_revision"
    assert stale_other["draft_revision"] == 2

    # tab-b 同步到 base_revision=2 后正常保存 -> 允许
    fresh_other = await exam_service.save_attempt_draft(
        draft_db,
        101,
        aid,
        SaveDraftRequest(
            duration_seconds=12,
            answers={"1": "A"},
            flagged_ids=[1],
            base_revision=2,
            client_seq=2,
            client_session_id="tab-b",
        ),
    )
    assert fresh_other["saved"] is True and fresh_other["draft_revision"] == 3


@pytest.mark.asyncio
async def test_late_stale_draft_after_check_answer_preserves_2_of_2_score(draft_db: AsyncSession):
    """验答确认正确答案 A(2/2) 后，迟到的旧草稿（带旧版本或无版本）不得把答案回退为 B 导致 0/2"""
    # 场景 A：带旧 base_revision 的迟到草稿
    d1 = await exam_service.draw_practice_or_exam(
        draft_db, 101, DrawPracticeRequest(mode="choice", count=1)
    )
    aid1 = d1["attempt_id"]
    chk1 = await exam_service.check_single_question(draft_db, 101, 1, "A", attempt_id=aid1)
    assert chk1["earned_score"] == 2
    assert chk1["draft_revision"] == 1

    late_ver = await exam_service.save_attempt_draft(
        draft_db,
        101,
        aid1,
        SaveDraftRequest(
            duration_seconds=30,
            answers={"1": "B"},
            flagged_ids=[],
            base_revision=0,
            client_seq=1,
            client_session_id="tab-a",
        ),
    )
    assert late_ver["saved"] is False
    assert late_ver["stale"] is True
    assert late_ver["reason"] == "stale_revision"

    sub1 = await exam_service.submit_attempt(
        draft_db, 101, aid1, SubmitAttemptRequest(duration_seconds=35, answers={})
    )
    assert sub1["earned_score"] == 2

    # 场景 B：无版本号旧调用方在验答之后迟到送达旧草稿（duration_seconds <= confirmed_duration）
    d2 = await exam_service.draw_practice_or_exam(
        draft_db, 101, DrawPracticeRequest(mode="choice", count=1)
    )
    aid2 = d2["attempt_id"]
    chk2 = await exam_service.check_single_question(draft_db, 101, 1, "A", attempt_id=aid2)
    assert chk2["earned_score"] == 2

    late_unver = await exam_service.save_attempt_draft(
        draft_db,
        101,
        aid2,
        SaveDraftRequest(duration_seconds=0, answers={"1": "B"}, flagged_ids=[]),
    )
    assert late_unver["saved"] is False
    assert late_unver["stale"] is True
    assert late_unver["reason"] == "confirmed_answer_protected"

    sub2 = await exam_service.submit_attempt(
        draft_db, 101, aid2, SubmitAttemptRequest(duration_seconds=10, answers={})
    )
    assert sub2["earned_score"] == 2


@pytest.mark.asyncio
async def test_intentional_edit_after_confirmation_and_draft_clearing_allowed(draft_db: AsyncSession):
    """验答后携带最新 base_revision 主动改题与清空草稿仍须正常生效"""
    drawn = await exam_service.draw_practice_or_exam(
        draft_db, 101, DrawPracticeRequest(mode="choice", count=1)
    )
    aid = drawn["attempt_id"]
    chk = await exam_service.check_single_question(draft_db, 101, 1, "A", attempt_id=aid)
    assert chk["earned_score"] == 2
    assert chk["draft_revision"] == 1

    # 携带最新 base_revision=1 主动修改为 B（即便 duration_seconds=0 也应允许）
    edited = await exam_service.save_attempt_draft(
        draft_db,
        101,
        aid,
        SaveDraftRequest(
            duration_seconds=0,
            answers={"1": "B"},
            flagged_ids=[],
            base_revision=1,
            client_seq=2,
            client_session_id="tab-a",
        ),
    )
    assert edited["saved"] is True
    assert edited["draft_revision"] == 2

    # 主动清空答案
    cleared = await exam_service.save_attempt_draft(
        draft_db,
        101,
        aid,
        SaveDraftRequest(
            duration_seconds=1,
            answers={"1": ""},
            flagged_ids=[],
            base_revision=2,
            client_seq=3,
            client_session_id="tab-a",
        ),
    )
    assert cleared["saved"] is True
    assert cleared["draft_revision"] == 3
    active = await exam_service.get_active_attempt(draft_db, 101, mode="choice")
    assert active is not None
    assert active["draft_answers"] == {}

    sub = await exam_service.submit_attempt(
        draft_db, 101, aid, SubmitAttemptRequest(duration_seconds=5, answers={})
    )
    assert sub["earned_score"] == 0


@pytest.mark.asyncio
async def test_unversioned_stale_duration_and_office_upload_protected(draft_db: AsyncSession):
    """无版本旧时长草稿不得回退新草稿；已阅卷的 Office 上传不得被后续草稿擦除"""
    d_choice = await exam_service.draw_practice_or_exam(
        draft_db, 101, DrawPracticeRequest(mode="choice", count=1)
    )
    aid_c = d_choice["attempt_id"]
    att_c = await draft_db.get(ItExamAttempt, aid_c)
    assert att_c is not None
    att_c.started_at = datetime.now(timezone.utc) - timedelta(seconds=25)
    await draft_db.commit()
    r_new = await exam_service.save_attempt_draft(
        draft_db, 101, aid_c, SaveDraftRequest(duration_seconds=20, answers={"1": "A"}, flagged_ids=[])
    )
    assert r_new["saved"] is True
    r_old = await exam_service.save_attempt_draft(
        draft_db, 101, aid_c, SaveDraftRequest(duration_seconds=10, answers={"1": "B"}, flagged_ids=[])
    )
    assert r_old["saved"] is False
    assert r_old["stale"] is True
    assert r_old["reason"] == "stale_duration"
    sub_c = await exam_service.submit_attempt(
        draft_db, 101, aid_c, SubmitAttemptRequest(duration_seconds=25, answers={})
    )
    assert sub_c["earned_score"] == 2

    # Office 上传保护
    d_mock = await exam_service.draw_practice_or_exam(
        draft_db, 101, DrawPracticeRequest(mode="mock_paper", paper_code="2026-EXP-MOCK")
    )
    aid_m = d_mock["attempt_id"]
    up = await exam_service.grade_office_upload(
        draft_db, 101, 40, "done.xlsx", _build_excel_bytes(True), attempt_id=aid_m
    )
    assert up["mock_blind_recorded"] is True
    assert up["draft_revision"] == 1

    # 尝试通过草稿清空 40 题但同时保存 1 题 -> 1 题保存成功，40 题受保护不被抹除
    mixed = await exam_service.save_attempt_draft(
        draft_db,
        101,
        aid_m,
        SaveDraftRequest(
            duration_seconds=30,
            answers={"1": "A", "40": ""},
            flagged_ids=[],
            base_revision=1,
            client_seq=2,
            client_session_id="tab-a",
        ),
    )
    assert mixed["saved"] is True
    assert 40 in mixed.get("protected_question_ids", [])

    sub_m = await exam_service.submit_attempt(
        draft_db, 101, aid_m, SubmitAttemptRequest(duration_seconds=35, answers={"1": "A", "40": ""})
    )
    assert sub_m["earned_score"] == 12


@pytest.mark.asyncio
async def test_bug3_2a_bis_unversioned_higher_duration_cannot_overwrite_confirmed_answer(draft_db: AsyncSession):
    """Bug 3 (2a-bis): 无版本草稿即便 duration_seconds = conf_dur + 1 也不得覆盖已验答题目"""
    draft_db.add(
        ItExamQuestion(
            id=3,
            section_type="choice",
            question_type="single",
            content_hash="exp_choice_3",
            title="HTTP 默认端口",
            knowledge_tag="网络基础·协议",
            score=2,
            stem_md="HTTP 默认端口是？",
            options_json=[{"label": "A", "text": "80"}, {"label": "B", "text": "443"}],
            answer_json={"answer": "A"},
            analysis_md="HTTP 默认端口为 80。",
            is_active=True,
        )
    )
    await draft_db.commit()

    drawn = await exam_service.draw_practice_or_exam(
        draft_db, 101, DrawPracticeRequest(mode="choice", count=2)
    )
    aid = drawn["attempt_id"]
    att = await draft_db.get(ItExamAttempt, aid)
    assert att is not None
    att.started_at = datetime.now(timezone.utc) - timedelta(seconds=25)
    await draft_db.commit()

    chk = await exam_service.check_single_question(draft_db, 101, 1, "A", attempt_id=aid)
    assert chk["earned_score"] == 2
    assert chk["draft_revision"] == 1

    await draft_db.refresh(att)
    conf_dur = int(att.answers_json["_meta"]["confirmed_questions"]["1"]["duration_seconds"])
    # NEW-6: 非计时练习不得在无客户端上报时长时把暂停/墙钟时间写入活跃用时
    assert conf_dur == 0

    # 纯覆盖已确认题（无版本 + duration_seconds = conf_dur + 1）必须被拦截
    blocked = await exam_service.save_attempt_draft(
        draft_db,
        101,
        aid,
        SaveDraftRequest(duration_seconds=conf_dur + 1, answers={"1": "B"}, flagged_ids=[]),
    )
    assert blocked["saved"] is False
    assert blocked["stale"] is True
    assert blocked["reason"] == "confirmed_answer_protected"
    assert 1 in blocked.get("protected_question_ids", [])

    # 混合载荷（已确认 Q1 + 未确认 Q3，无版本且 duration_seconds = conf_dur + 5）：Q3 保存成功，Q1 仍受保护不被改写
    mixed = await exam_service.save_attempt_draft(
        draft_db,
        101,
        aid,
        SaveDraftRequest(duration_seconds=conf_dur + 5, answers={"1": "B", "3": "A"}, flagged_ids=[]),
    )
    assert mixed["saved"] is True
    assert 1 in mixed.get("protected_question_ids", [])

    active = await exam_service.get_active_attempt(draft_db, 101, mode="choice")
    assert active is not None
    assert active["draft_answers"]["1"] == "A"
    assert active["draft_answers"]["3"] == "A"


@pytest.mark.asyncio
async def test_bug3_2c_unversioned_stale_duration_after_check_without_prior_draft(draft_db: AsyncSession):
    """Bug 3 (2c): 验答前从未暂存过草稿，验答后必须推进 last_draft_duration_seconds 以拦截更小时长的无版本旧草稿"""
    draft_db.add(
        ItExamQuestion(
            id=4,
            section_type="choice",
            question_type="single",
            content_hash="exp_choice_4",
            title="二进制基数",
            knowledge_tag="数据编码·进制",
            score=2,
            stem_md="二进制基数是？",
            options_json=[{"label": "A", "text": "2"}, {"label": "B", "text": "10"}],
            answer_json={"answer": "A"},
            analysis_md="二进制基数为 2。",
            is_active=True,
        )
    )
    await draft_db.commit()

    drawn = await exam_service.draw_practice_or_exam(
        draft_db, 101, DrawPracticeRequest(mode="choice", count=2)
    )
    aid = drawn["attempt_id"]
    att = await draft_db.get(ItExamAttempt, aid)
    assert att is not None
    att.started_at = datetime.now(timezone.utc) - timedelta(seconds=40)
    att.duration_seconds = 40
    await draft_db.commit()

    # 没有任何前置 save_attempt_draft，直接单题验答（非计时练习继承已落盘活跃时长 40s 推进水位）
    chk = await exam_service.check_single_question(draft_db, 101, 1, "A", attempt_id=aid)
    assert chk["earned_score"] == 2

    await draft_db.refresh(att)
    meta = att.answers_json["_meta"]
    assert int(meta["last_draft_duration_seconds"]) >= 40

    # 无版本旧草稿（duration_seconds=10 < 40），即便尝试修改未确认题 Q4 也必须以 stale_duration 拦截
    stale = await exam_service.save_attempt_draft(
        draft_db,
        101,
        aid,
        SaveDraftRequest(duration_seconds=10, answers={"4": "B"}, flagged_ids=[]),
    )
    assert stale["saved"] is False
    assert stale["stale"] is True
    assert stale["reason"] == "stale_duration"

    active = await exam_service.get_active_attempt(draft_db, 101, mode="choice")
    assert active is not None
    assert active["draft_answers"] == {"1": "A"}


@pytest.mark.asyncio
async def test_bug3_2d_iii_versioned_stale_base_rev_cannot_pipeline_past_confirmation(draft_db: AsyncSession):
    """Bug 3 (2d-iii): 验答后同会话旧 base_revision（即便更高 client_seq 与更长 duration）不得覆盖确认答案"""
    from app.services.it_exam.draft_versioning import should_protect_confirmed

    drawn = await exam_service.draw_practice_or_exam(
        draft_db, 101, DrawPracticeRequest(mode="choice", count=1)
    )
    aid = drawn["attempt_id"]

    # 先由 tab-a 保存 rev=1，再验答推进至 rev=2
    r1 = await exam_service.save_attempt_draft(
        draft_db,
        101,
        aid,
        SaveDraftRequest(
            duration_seconds=5,
            answers={"1": "B"},
            flagged_ids=[],
            base_revision=0,
            client_seq=1,
            client_session_id="tab-a",
        ),
    )
    assert r1["saved"] is True and r1["draft_revision"] == 1

    chk = await exam_service.check_single_question(
        draft_db, 101, 1, "A", attempt_id=aid,
        base_revision=1, client_seq=2, client_session_id="tab-a",
    )
    assert chk["earned_score"] == 2
    assert chk["draft_revision"] == 2

    # tab-a 携带过期 base_revision=1（早于 confirmed rev=2），即便 client_seq=99、duration_seconds=999 也必须拒绝
    stale_pipe = await exam_service.save_attempt_draft(
        draft_db,
        101,
        aid,
        SaveDraftRequest(
            duration_seconds=999,
            answers={"1": "B"},
            flagged_ids=[],
            base_revision=1,
            client_seq=99,
            client_session_id="tab-a",
        ),
    )
    assert stale_pipe["saved"] is False
    assert stale_pipe["stale"] is True
    assert stale_pipe["reason"] == "stale_revision"

    # 直接验证 should_protect_confirmed 纵深防御：base_revision < confirmed revision 必为 True
    att = await draft_db.get(ItExamAttempt, aid)
    assert att is not None
    meta = att.answers_json["_meta"]
    assert should_protect_confirmed(
        meta,
        SaveDraftRequest(duration_seconds=999, answers={"1": "B"}, base_revision=1),
        "1",
        "B",
        att.answers_json["submitted_answers"],
        att.answers_json["graded_items"],
    ) is True

    active = await exam_service.get_active_attempt(draft_db, 101, mode="choice")
    assert active is not None and active["draft_answers"] == {"1": "A"}


@pytest.mark.asyncio
async def test_bug4_2g_client_duration_cannot_poison_timed_mock_remaining_seconds(draft_db: AsyncSession):
    """Bug 4 (2g): 45 分钟模拟考开考 10 秒时上报 duration_seconds=2690，不得把剩余时间烧成 10 秒"""
    drawn = await exam_service.draw_practice_or_exam(
        draft_db, 101, DrawPracticeRequest(mode="mock_paper", paper_code="2026-EXP-MOCK")
    )
    aid = drawn["attempt_id"]
    att = await draft_db.get(ItExamAttempt, aid)
    assert att is not None
    att.started_at = datetime.now(timezone.utc) - timedelta(seconds=10)
    await draft_db.commit()

    # 恶意或异常客户端上报 2690 秒
    saved = await exam_service.save_attempt_draft(
        draft_db,
        101,
        aid,
        SaveDraftRequest(
            duration_seconds=2690,
            answers={"1": "A"},
            flagged_ids=[],
            base_revision=0,
            client_seq=1,
            client_session_id="tab-poison",
        ),
    )
    assert saved["saved"] is True
    assert 8 <= saved["elapsed_seconds"] <= 15
    assert 8 <= saved["duration_seconds"] <= 15
    assert 2685 <= saved["remaining_seconds"] <= 2692

    # DB 持久化的 duration_seconds 与 overview / active 均严格服从服务端时钟，不被 2690 污染
    await draft_db.refresh(att)
    assert 8 <= att.duration_seconds <= 15

    active = await exam_service.get_active_attempt(draft_db, 101, mode="mock")
    assert active is not None
    assert 8 <= active["elapsed_seconds"] <= 15
    assert 2685 <= active["remaining_seconds"] <= 2692

    overview = await exam_service.get_overview(draft_db, user_id=101)
    mock_ov = overview["active_drafts"]["mock"]
    assert 8 <= mock_ov["elapsed_seconds"] <= 15
    assert 2685 <= mock_ov["remaining_seconds"] <= 2692

    # NEW-9c: meta["last_draft_duration_seconds"] 仅存钳制后的权威已用时，不被伪造 2690 污染
    await draft_db.refresh(att)
    assert int(att.answers_json["_meta"]["last_draft_duration_seconds"]) <= 15

    # NEW-4: 已存在版本化草稿后，无版本乱序草稿不得覆盖版本化写入，且不污染剩余时间
    unver_stale = await exam_service.save_attempt_draft(
        draft_db,
        101,
        aid,
        SaveDraftRequest(duration_seconds=100, answers={"1": "B"}, flagged_ids=[]),
    )
    assert unver_stale["saved"] is False
    assert unver_stale["stale"] is True
    assert unver_stale["reason"] == "versioned_answer_protected"
    assert 1 in unver_stale.get("protected_question_ids", [])
    assert 2685 <= unver_stale["remaining_seconds"] <= 2692

    # 交卷时客户端上报 2690 同样不得污染最终记录的 duration_seconds
    sub = await exam_service.submit_attempt(
        draft_db, 101, aid, SubmitAttemptRequest(duration_seconds=2690, answers={"1": "A"})
    )
    assert 8 <= sub["duration_seconds"] <= 15
    assert sub["earned_score"] == 2
