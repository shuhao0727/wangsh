"""信息技术会考 — Round 6 Track A 并发回归测试：
1. 未回执自动暂存(B)后同标签改选(A)+交卷 -> 同会话更高 client_seq 放行改写，跨会话/Office 保护不变；
2. 过期 check_single_question 与 grade_office_upload 严格返回 HTTP 409 且不写答案/分数/掌握度，含并发 TOCTOU 测试；
3. 多场进行中模拟考场景下 GET /attempts/active?attempt_id=... 精确恢复早期考次。
"""

import base64
from datetime import datetime, timedelta, timezone
import io
import zlib

from fastapi import HTTPException, UploadFile
import openpyxl
import pytest
import pytest_asyncio
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.ext.compiler import compiles


@compiles(JSONB, "sqlite")
def _compile_jsonb_sqlite(_type, _compiler, **_kw):
    return "JSON"

from app.api.endpoints.it import exam as exam_ep
from app.db.database import Base
from app.models.agents.ai_agent import AIAgent
from app.models.core.feature_flag import FeatureFlag
from app.models.core.user import User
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
from app.services.it_exam import attempts as attempts_mod
from app.services.it_exam import service as exam_service


def _build_excel_bytes(correct: bool = True) -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "成绩表"
    ws.append(["姓名", "成绩"])
    ws.append(["张三", 80])
    ws.append(["李四", 95])
    ws["A4"] = "平均分"
    ws["B4"] = "=AVERAGE(B2:B3)" if correct else 10
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


@pytest_asyncio.fixture
async def r6_db():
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
        db.add_all(
            [
                User(
                    id=101,
                    username="stu_r6_a",
                    hashed_password="x",
                    role_code="student",
                    full_name="学生甲",
                    student_id="20260601",
                    class_name="高一(1)班",
                    study_year="2026",
                    is_active=True,
                ),
                User(
                    id=102,
                    username="stu_r6_b",
                    hashed_password="x",
                    role_code="student",
                    full_name="学生乙",
                    student_id="20260602",
                    class_name="高一(1)班",
                    study_year="2026",
                    is_active=True,
                ),
            ]
        )
        db.add(
            ItExamKnowledgePoint(
                id=1,
                code="KP_R6_1",
                module_name="网络基础",
                title="网络与编码",
                category="必修",
                summary_md="基础概念",
                sort_order=1,
            )
        )
        for qid, title in ((1, "局域网缩写"), (2, "HTTP端口"), (3, "二进制基数")):
            db.add(
                ItExamQuestion(
                    id=qid,
                    section_type="choice",
                    question_type="single",
                    content_hash=f"r6_choice_{qid}",
                    title=title,
                    knowledge_tag="网络基础·基础",
                    score=2,
                    stem_md=f"{title}？",
                    options_json=[{"label": "A", "text": "正确"}, {"label": "B", "text": "错误"}],
                    answer_json={"answer": "A"},
                    analysis_md="选 A。",
                    is_active=True,
                )
            )
        init_b64 = base64.b64encode(zlib.compress(_build_excel_bytes(False))).decode("ascii")
        db.add(
            ItExamQuestion(
                id=40,
                section_type="operation",
                question_type="op_excel",
                content_hash="r6_excel_40",
                title="Excel 平均分计算",
                knowledge_tag="表格数据处理·公式",
                score=10,
                stem_md="在 B4 使用 AVERAGE 计算平均分",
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
                analysis_md="=AVERAGE(B2:B3)",
                is_active=True,
            )
        )
        db.add(
            ItExamPaper(
                id=1,
                code="2026-R6-MOCK",
                title="2026 R6 并发测试模考卷",
                year_label="2026",
                duration_minutes=45,
                total_score=16,
                question_ids_json=[1, 2, 3, 40],
            )
        )
        await db.commit()
        yield db

    await engine.dispose()


@pytest.mark.asyncio
async def test_bug1_same_session_submit_supersedes_unacked_autosave_while_blocking_cross_session(
    r6_db: AsyncSession,
):
    """Bug 1: 未回执自动暂存写入 B(rev=1) 后，同标签改选 A 并携带更高 client_seq + base_revision=0 交卷应判 A(2/2)；跨会话滞后交卷仍拦截"""
    # 场景 1: 同会话未回执自动暂存 B -> 本地改选 A -> 交卷(base_revision=0, seq=2) 应按 A 计满分
    d1 = await exam_service.draw_practice_or_exam(r6_db, 101, DrawPracticeRequest(mode="choice", count=2))
    aid1 = d1["attempt_id"]
    q1_key = str(d1["questions"][0]["id"])
    sv1 = await exam_service.save_attempt_draft(
        r6_db,
        101,
        aid1,
        SaveDraftRequest(
            duration_seconds=5,
            answers={q1_key: "B"},
            flagged_ids=[],
            base_revision=0,
            client_seq=1,
            client_session_id="tab-a",
        ),
    )
    assert sv1["saved"] is True and sv1["draft_revision"] == 1

    # 模拟前端尚未收到 sv1 回执，学生将首题从 B 改为 A 后立刻交卷（base_revision 仍为 0，但同 session 且 seq=2 > 1）
    sub1 = await exam_service.submit_attempt(
        r6_db,
        101,
        aid1,
        SubmitAttemptRequest(
            duration_seconds=8,
            answers={q1_key: "A"},
            base_revision=0,
            client_seq=2,
            client_session_id="tab-a",
        ),
    )
    assert sub1["submitted_answers"][q1_key] == "A"
    assert sub1["earned_score"] == 2

    # 场景 2: 同会话本地主动清空自己刚自动暂存的答案
    d2 = await exam_service.draw_practice_or_exam(r6_db, 101, DrawPracticeRequest(mode="choice", count=1))
    aid2 = d2["attempt_id"]
    q2_key = str(d2["questions"][0]["id"])
    await exam_service.save_attempt_draft(
        r6_db,
        101,
        aid2,
        SaveDraftRequest(
            duration_seconds=4,
            answers={q2_key: "A"},
            flagged_ids=[],
            base_revision=0,
            client_seq=1,
            client_session_id="tab-clear",
        ),
    )
    sub2 = await exam_service.submit_attempt(
        r6_db,
        101,
        aid2,
        SubmitAttemptRequest(
            duration_seconds=6,
            answers={q2_key: ""},
            base_revision=0,
            client_seq=2,
            client_session_id="tab-clear",
        ),
    )
    assert q2_key not in sub2["submitted_answers"]
    assert sub2["earned_score"] == 0

    # 场景 3: 混合会话 + Office 保护
    # Tab A 自动暂存 Q1="B"(rev=1)，Tab B 保存 Q2="A"(rev=2) 并上传 Q40 满分 Excel(rev=3)
    # Tab A 滞后交卷(base_revision=0, seq=2, session="tab-a") 试图改 Q1="A"、覆盖 Q2="B"、篡改 Q40
    d3 = await exam_service.draw_practice_or_exam(
        r6_db, 101, DrawPracticeRequest(mode="mock_paper", paper_code="2026-R6-MOCK")
    )
    aid3 = d3["attempt_id"]
    s_a = await exam_service.save_attempt_draft(
        r6_db,
        101,
        aid3,
        SaveDraftRequest(
            duration_seconds=4,
            answers={"1": "B"},
            flagged_ids=[],
            base_revision=0,
            client_seq=1,
            client_session_id="tab-a",
        ),
    )
    assert s_a["draft_revision"] == 1
    s_b = await exam_service.save_attempt_draft(
        r6_db,
        101,
        aid3,
        SaveDraftRequest(
            duration_seconds=5,
            answers={"1": "B", "2": "A"},
            flagged_ids=[],
            base_revision=1,
            client_seq=1,
            client_session_id="tab-b",
        ),
    )
    assert s_b["draft_revision"] == 2
    up_b = await exam_service.grade_office_upload(
        r6_db,
        101,
        40,
        "good.xlsx",
        _build_excel_bytes(True),
        attempt_id=aid3,
        base_revision=2,
        client_seq=2,
        client_session_id="tab-b",
    )
    assert up_b["draft_revision"] == 3

    sub3 = await exam_service.submit_attempt(
        r6_db,
        101,
        aid3,
        SubmitAttemptRequest(
            duration_seconds=9,
            answers={
                "1": "A",
                "2": "B",
                "40": {"uploaded_filename": "spoofed.xlsx"},
            },
            base_revision=0,
            client_seq=2,
            client_session_id="tab-a",
        ),
    )
    # Q1 同会话改写生效(A=2分)，Q2 跨会话受保护保留(A=2分)，Q40 Office 永久保护保留(10分) -> 合计 14 分
    assert sub3["submitted_answers"]["1"] == "A"
    assert sub3["submitted_answers"]["2"] == "A"
    assert sub3["submitted_answers"]["40"]["uploaded_filename"] == "good.xlsx"
    assert sub3["earned_score"] == 14

    # 场景 4: 无 client_session_id 或乱序旧 client_seq 的滞后交卷仍不得覆盖服务端新答案
    d4 = await exam_service.draw_practice_or_exam(r6_db, 101, DrawPracticeRequest(mode="choice", count=1))
    aid4 = d4["attempt_id"]
    q4_key = str(d4["questions"][0]["id"])
    await exam_service.save_attempt_draft(
        r6_db,
        101,
        aid4,
        SaveDraftRequest(
            duration_seconds=4,
            answers={q4_key: "A"},
            flagged_ids=[],
            base_revision=0,
            client_seq=5,
            client_session_id="tab-seq",
        ),
    )
    sub4 = await exam_service.submit_attempt(
        r6_db,
        101,
        aid4,
        SubmitAttemptRequest(
            duration_seconds=6,
            answers={q4_key: "B"},
            base_revision=0,
            client_seq=5,  # 非严格递增，必须拒绝覆盖
            client_session_id="tab-seq",
        ),
    )
    assert sub4["submitted_answers"][q4_key] == "A"
    assert sub4["earned_score"] == 2


@pytest.mark.asyncio
async def test_bug2_stale_check_single_question_returns_409_and_preserves_state_and_mastery(
    r6_db: AsyncSession,
):
    """Bug 2a: 过期 base_revision / 未来 base_revision / 乱序 client_seq 的单题验答严格返回 409，不覆盖答案、得分或掌握度"""
    drawn = await exam_service.draw_practice_or_exam(r6_db, 101, DrawPracticeRequest(mode="choice", count=2))
    aid = drawn["attempt_id"]
    qid = drawn["questions"][0]["id"]
    q_key = str(qid)

    # 先以 rev=0 验答首题="A"（2/2）-> rev=1
    chk_ok = await exam_service.check_single_question(
        r6_db,
        101,
        qid,
        "A",
        attempt_id=aid,
        base_revision=0,
        client_seq=2,
        client_session_id="tab-1",
    )
    assert chk_ok["earned_score"] == 2
    assert chk_ok["draft_revision"] == 1

    m_before = await r6_db.scalar(
        select(ItExamStudentMastery).where(
            ItExamStudentMastery.user_id == 101, ItExamStudentMastery.question_id == qid
        )
    )
    assert m_before is not None
    assert m_before.last_score == 2
    assert m_before.is_wrong_book is False
    assert m_before.correct_count == 1
    assert m_before.wrong_count == 0

    # 1) 旧 base_revision=0 尝试用错误答案 "B" 覆盖首题 -> 严格 409
    with pytest.raises(HTTPException) as stale_exc:
        await exam_service.check_single_question(
            r6_db,
            101,
            qid,
            "B",
            attempt_id=aid,
            base_revision=0,
            client_seq=1,
            client_session_id="tab-2",
        )
    assert stale_exc.value.status_code == 409
    assert stale_exc.value.detail["code"] == "draft_revision_conflict"
    assert stale_exc.value.detail["current_draft_revision"] == 1

    # 2) 伪造未来 base_revision=99 -> 同样严格 409
    with pytest.raises(HTTPException) as future_exc:
        await exam_service.check_single_question(
            r6_db, 101, qid, "B", attempt_id=aid, base_revision=99
        )
    assert future_exc.value.status_code == 409

    # 3) 同会话乱序 client_seq=2 (<= 已记录 2) -> 严格 409
    with pytest.raises(HTTPException) as seq_exc:
        await exam_service.check_single_question(
            r6_db,
            101,
            qid,
            "B",
            attempt_id=aid,
            base_revision=1,
            client_seq=2,
            client_session_id="tab-1",
        )
    assert seq_exc.value.status_code == 409

    # 4) 已版本化确认题，无版本 base_revision=None 也不得覆盖 -> 严格 409
    with pytest.raises(HTTPException) as unver_exc:
        await exam_service.check_single_question(
            r6_db, 101, qid, "B", attempt_id=aid, base_revision=None
        )
    assert unver_exc.value.status_code == 409

    # 校验数据库中的答案、分数、版本和掌握度完全未被污染
    att = await r6_db.get(ItExamAttempt, aid)
    assert att is not None
    assert att.answers_json["_meta"]["draft_revision"] == 1
    assert att.answers_json["submitted_answers"][q_key] == "A"
    assert att.answers_json["graded_items"][q_key]["earned_score"] == 2

    await r6_db.refresh(m_before)
    assert m_before.last_score == 2
    assert m_before.is_wrong_book is False
    assert m_before.correct_count == 1
    assert m_before.wrong_count == 0


@pytest.mark.asyncio
async def test_bug2_stale_and_concurrent_toctou_office_upload_preserves_full_score(
    r6_db: AsyncSession, monkeypatch: pytest.MonkeyPatch
):
    """Bug 2b: 过期 Office 上传与并发 TOCTOU 晚到上传均返回 409，不得将已阅卷 10/10 覆盖为 0/10"""
    drawn = await exam_service.draw_practice_or_exam(
        r6_db, 101, DrawPracticeRequest(mode="mock_paper", paper_code="2026-R6-MOCK")
    )
    aid = drawn["attempt_id"]

    # 先上传满分 Excel (10/10, base_revision=0 -> rev=1)
    up_good = await exam_ep.upload_and_grade_office_file(
        question_id=40,
        file=UploadFile(filename="perfect.xlsx", file=io.BytesIO(_build_excel_bytes(True))),
        attempt_id=aid,
        base_revision=0,
        client_seq=1,
        client_session_id="tab-good",
        db=r6_db,
        current_user={"id": 101, "role_code": "student"},
    )
    assert up_good["draft_revision"] == 1

    # 迟到旧版本上传 0/10 Excel (base_revision=0) -> 严格返回 409，不覆盖 10/10
    with pytest.raises(HTTPException) as stale_up:
        await exam_ep.upload_and_grade_office_file(
            question_id=40,
            file=UploadFile(filename="wrong.xlsx", file=io.BytesIO(_build_excel_bytes(False))),
            attempt_id=aid,
            base_revision=0,
            client_seq=1,
            client_session_id="tab-stale",
            db=r6_db,
            current_user={"id": 101, "role_code": "student"},
        )
    assert stale_up.value.status_code == 409
    assert stale_up.value.detail["code"] == "draft_revision_conflict"
    assert stale_up.value.detail["current_draft_revision"] == 1

    att = await r6_db.get(ItExamAttempt, aid)
    assert att is not None
    assert att.answers_json["submitted_answers"]["40"]["uploaded_filename"] == "perfect.xlsx"
    assert att.answers_json["graded_items"]["40"]["earned_score"] == 10
    assert att.answers_json["_meta"]["draft_revision"] == 1

    # 并发 TOCTOU 竞态模拟：请求 A (0/10, base_revision=0) 进入判分前校验通过，
    # 在异步判分进行期间，请求 B (10/10, base_revision=0) 率先落库推进到 rev=1；
    # 请求 A 判分结束后在 _record_attempt_interaction 重读 DB 必须检测到版本冲突并抛出 409，绝不覆盖 10/10！
    drawn2 = await exam_service.draw_practice_or_exam(
        r6_db, 101, DrawPracticeRequest(mode="operation", question_type="op_excel", count=1)
    )
    aid2 = drawn2["attempt_id"]
    real_grader = attempts_mod.grade_uploaded_office_file
    injected = {"done": False}

    async def _interleaved_grader(db, *, question, filename, file_bytes, agent_id=None):
        res = await real_grader(db, question=question, filename=filename, file_bytes=file_bytes, agent_id=agent_id)
        if filename == "slow_wrong.xlsx" and not injected["done"]:
            injected["done"] = True
            # 模拟并发较快请求在 slow_wrong 判分完成前已抢先完成 10/10 落库
            winner = await exam_service.grade_office_upload(
                db,
                101,
                40,
                "fast_perfect.xlsx",
                _build_excel_bytes(True),
                attempt_id=aid2,
                base_revision=0,
                client_seq=1,
                client_session_id="tab-fast",
            )
            assert winner["earned_score"] == 10
            assert winner["draft_revision"] == 1
        return res

    monkeypatch.setattr(attempts_mod, "grade_uploaded_office_file", _interleaved_grader)

    with pytest.raises(HTTPException) as toctou_exc:
        await exam_service.grade_office_upload(
            r6_db,
            101,
            40,
            "slow_wrong.xlsx",
            _build_excel_bytes(False),
            attempt_id=aid2,
            base_revision=0,
            client_seq=1,
            client_session_id="tab-slow",
        )
    assert toctou_exc.value.status_code == 409
    assert toctou_exc.value.detail["code"] == "draft_revision_conflict"
    assert toctou_exc.value.detail["current_draft_revision"] == 1

    att2 = await r6_db.get(ItExamAttempt, aid2)
    assert att2 is not None
    assert att2.answers_json["submitted_answers"]["40"]["uploaded_filename"] == "fast_perfect.xlsx"
    assert att2.answers_json["graded_items"]["40"]["earned_score"] == 10
    assert att2.answers_json["_meta"]["draft_revision"] == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("legacy_receipt", [False, True])
async def test_office_receipt_allows_marker_and_index_saves_without_changing_grade(r6_db, legacy_receipt):
    drawn = await exam_service.draw_practice_or_exam(
        r6_db, 101, DrawPracticeRequest(mode="mock_paper", paper_code="2026-R6-MOCK")
    )
    aid = drawn["attempt_id"]
    uploaded = await exam_service.grade_office_upload(
        r6_db, 101, 40, "done.xlsx", _build_excel_bytes(), attempt_id=aid,
        base_revision=0, client_seq=1, client_session_id="exam-tab",
    )
    assert uploaded["mock_blind_recorded"] is True
    active = await exam_service.get_active_attempt(r6_db, 101, attempt_id=aid)
    receipt = active["draft_answers"]["40"]
    assert receipt == {"uploaded_filename": "done.xlsx", "file_retained": False, "graded": True}
    cached = {k: v for k, v in receipt.items() if not legacy_receipt or k != "file_retained"}

    saved = await exam_service.save_attempt_draft(
        r6_db, 101, aid, SaveDraftRequest(
            answers={"40": cached}, flagged_ids=[40], current_index=2,
            base_revision=1, client_seq=2, client_session_id="exam-tab",
        ),
    )
    assert saved["saved"] is True
    assert saved["draft_revision"] == 2

    blocked = await exam_service.save_attempt_draft(
        r6_db, 101, aid, SaveDraftRequest(
            answers={"40": {**receipt, "graded": False}},
            base_revision=2, client_seq=3, client_session_id="exam-tab",
        ),
    )
    assert blocked["saved"] is False
    assert blocked["protected_question_ids"] == [40]
    att = await r6_db.get(ItExamAttempt, aid)
    await r6_db.refresh(att)
    assert att.answers_json["flagged_ids"] == [40]
    assert att.answers_json["current_index"] == 2
    assert att.answers_json["submitted_answers"]["40"] == receipt
    assert att.answers_json["graded_items"]["40"]["earned_score"] == 10


@pytest.mark.asyncio
@pytest.mark.parametrize("draft_answer", ["A", ""])
async def test_unversioned_check_cannot_replace_a_versioned_draft_or_clear(r6_db, draft_answer):
    drawn = await exam_service.draw_practice_or_exam(r6_db, 101, DrawPracticeRequest(mode="choice", count=2))
    aid = drawn["attempt_id"]
    qid, untouched_qid = (question["id"] for question in drawn["questions"])
    key = str(qid)
    await exam_service.save_attempt_draft(
        r6_db, 101, aid, SaveDraftRequest(answers={key: "A"}, base_revision=0),
    )
    saved = await exam_service.save_attempt_draft(
        r6_db, 101, aid, SaveDraftRequest(answers={key: draft_answer}, base_revision=1),
    )
    assert saved["saved"] is True

    with pytest.raises(HTTPException) as error:
        await exam_service.check_single_question(r6_db, 101, qid, "B", attempt_id=aid)
    assert error.value.status_code == 409
    active = await exam_service.get_active_attempt(r6_db, 101, attempt_id=aid)
    assert active["draft_revision"] == 2
    assert active["draft_answers"] == ({key: "A"} if draft_answer else {})
    assert key not in active["graded_items"]

    untouched = await exam_service.check_single_question(r6_db, 101, untouched_qid, "A", attempt_id=aid)
    assert untouched["earned_score"] == 2
    checked = await exam_service.check_single_question(r6_db, 101, qid, "A", attempt_id=aid, base_revision=3)
    assert checked["earned_score"] == 2


@pytest.mark.asyncio
async def test_bug3_get_active_attempt_by_exact_attempt_id_recovers_earlier_mock(r6_db: AsyncSession):
    """Bug 3: 学生存在 2 场进行中模拟考时，GET /attempts/active?attempt_id=earlier 精确返回早期考次及其最新草稿与修订号"""
    d_early = await exam_service.draw_practice_or_exam(
        r6_db, 101, DrawPracticeRequest(mode="mock_paper", paper_code="2026-R6-MOCK")
    )
    early_id = d_early["attempt_id"]
    # 给早期考次写入 rev=1 草稿
    sv_early = await exam_service.save_attempt_draft(
        r6_db,
        101,
        early_id,
        SaveDraftRequest(
            duration_seconds=12,
            answers={"1": "A"},
            flagged_ids=[1],
            base_revision=0,
            client_seq=1,
            client_session_id="tab-early",
        ),
    )
    assert sv_early["draft_revision"] == 1

    # 开启第二场更新的模拟考（未作答，rev=0）
    d_late = await exam_service.draw_practice_or_exam(
        r6_db, 101, DrawPracticeRequest(mode="mock_paper", paper_code="2026-R6-MOCK")
    )
    late_id = d_late["attempt_id"]
    assert late_id > early_id

    # 不传 attempt_id 时仍返回最新考次 late_id
    default_resp = await exam_ep.get_active_exam_attempt(
        mode="mock", db=r6_db, current_user={"id": 101, "role_code": "student"}
    )
    assert default_resp["attempt"]["attempt_id"] == late_id

    # 传入 attempt_id=early_id 时精确返回早期考次，含最新 draft_revision=1 与 draft_answers
    exact_resp = await exam_ep.get_active_exam_attempt(
        mode="mock",
        attempt_id=early_id,
        db=r6_db,
        current_user={"id": 101, "role_code": "student"},
    )
    early_active = exact_resp["attempt"]
    assert early_active is not None
    assert early_active["attempt_id"] == early_id
    assert early_active["draft_revision"] == 1
    assert early_active["draft_answers"] == {"1": "A"}
    assert early_active["question_writers"] == {"1": {"session": "tab-early", "seq": 1, "rev": 1}}
    assert early_active["flagged_ids"] == [1]
    assert early_active["remaining_seconds"] is not None

    # 越权访问其他学生的 attempt_id 必须返回 None
    foreign_resp = await exam_ep.get_active_exam_attempt(
        mode="mock",
        attempt_id=early_id,
        db=r6_db,
        current_user={"id": 102, "role_code": "student"},
    )
    assert foreign_resp["attempt"] is None

    # 若指定考次已超时，自动结算并返回 None
    att_early = await r6_db.get(ItExamAttempt, early_id)
    assert att_early is not None
    att_early.started_at = datetime.now(timezone.utc) - timedelta(minutes=46)
    await r6_db.commit()

    expired_resp = await exam_ep.get_active_exam_attempt(
        mode="mock",
        attempt_id=early_id,
        db=r6_db,
        current_user={"id": 101, "role_code": "student"},
    )
    assert expired_resp["attempt"] is None
    await r6_db.refresh(att_early)
    assert att_early.status == "submitted"
    assert att_early.earned_score == 2
