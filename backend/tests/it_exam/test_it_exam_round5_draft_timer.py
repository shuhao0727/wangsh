"""信息技术会考 — Round 5 草稿版本并发、提交保护、计时边界与抗伪造回归测试（NEW-1/2/4/6/7/9c）"""

import base64
from datetime import datetime, timedelta, timezone
import io
import zlib

from fastapi import HTTPException, UploadFile
import openpyxl
import pytest
import pytest_asyncio
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.ext.compiler import compiles


@compiles(JSONB, "sqlite")
def _compile_jsonb_sqlite(_type, _compiler, **_kw):
    return "JSON"


from app.api.endpoints.it import exam as exam_ep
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
    SingleQuestionCheckRequest,
    SubmitAttemptRequest,
)
from app.services.it_exam import service as exam_service
from app.services.it_exam.draft_versioning import (
    compute_remaining_seconds,
    is_mock_expired,
)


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
async def r5_db():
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
                username="stu_r5_01",
                hashed_password="x",
                role_code="student",
                full_name="李同学",
                student_id="20260501",
                class_name="高一(5)班",
                study_year="2026",
                is_active=True,
            )
        )
        for qid, title, stem in (
            (1, "局域网缩写", "局域网英文缩写是？"),
            (2, "HTTP端口", "HTTP 默认端口是？"),
            (3, "二进制基数", "二进制基数是？"),
        ):
            db.add(
                ItExamQuestion(
                    id=qid,
                    section_type="choice",
                    question_type="single",
                    content_hash=f"r5_choice_{qid}",
                    title=title,
                    knowledge_tag="网络基础·分类",
                    score=2,
                    stem_md=stem,
                    options_json=[{"label": "A", "text": "正确项"}, {"label": "B", "text": "干扰项"}],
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
                content_hash="r5_excel_40",
                title="Excel 求平均分",
                knowledge_tag="表格数据处理·公式",
                score=10,
                stem_md="在 B4 计算 B2:B3 的平均分",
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
                analysis_md="使用 AVERAGE 函数。",
                is_active=True,
            )
        )
        db.add(
            ItExamPaper(
                id=1,
                code="2026-R5-MOCK",
                title="2026 Round 5 模拟卷",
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
async def test_new1_check_single_question_version_awareness_and_endpoint_forwarding(r5_db: AsyncSession):
    """NEW-1 (Round 6 收严): 单题验答端点透传 base_revision/client_seq/client_session_id，落后基准严格返回 409 且不写库"""
    drawn = await exam_service.draw_practice_or_exam(r5_db, 101, DrawPracticeRequest(mode="choice", count=3))
    aid = drawn["attempt_id"]

    # Tab B 保存 rev=1 并验答 Q2 -> rev=2
    s1 = await exam_service.save_attempt_draft(
        r5_db,
        101,
        aid,
        SaveDraftRequest(
            duration_seconds=5,
            answers={"2": "A"},
            flagged_ids=[],
            base_revision=0,
            client_seq=1,
            client_session_id="tab-b",
        ),
    )
    assert s1["draft_revision"] == 1

    chk_b = await exam_ep.check_single_question(
        question_id=2,
        req=SingleQuestionCheckRequest(
            question_id=2,
            answer="A",
            base_revision=1,
            client_seq=2,
            client_session_id="tab-b",
        ),
        attempt_id=aid,
        db=r5_db,
        current_user={"id": 101, "role_code": "student"},
    )
    assert chk_b["earned_score"] == 2
    assert chk_b["draft_revision"] == 2
    assert chk_b["stale_base_revision"] is False

    # Tab A 仍停留在 base_revision=0，对 Q1 发起验答：严格拒绝 409，不写答案也不推进 draft_revision
    with pytest.raises(HTTPException) as exc_info:
        await exam_ep.check_single_question(
            question_id=1,
            req=SingleQuestionCheckRequest(
                question_id=1,
                answer="A",
                base_revision=0,
                client_seq=1,
                client_session_id="tab-a",
            ),
            attempt_id=aid,
            db=r5_db,
            current_user={"id": 101, "role_code": "student"},
        )
    assert exc_info.value.status_code == 409
    assert exc_info.value.detail["code"] == "draft_revision_conflict"
    assert exc_info.value.detail["current_draft_revision"] == 2

    att = await r5_db.get(ItExamAttempt, aid)
    assert att is not None
    q_revs = att.answers_json["_meta"]["question_revisions"]
    assert q_revs["2"] == 2
    assert "1" not in q_revs
    assert "1" not in att.answers_json["submitted_answers"]
    assert att.answers_json["submitted_answers"]["2"] == "A"

    # Tab A 同步到 rev=2 后再验答 Q3 -> 正常写入并推进到 rev=3
    chk_a_fresh = await exam_ep.check_single_question(
        question_id=3,
        req=SingleQuestionCheckRequest(question_id=3, answer="A", base_revision=2),
        attempt_id=aid,
        db=r5_db,
        current_user={"id": 101, "role_code": "student"},
    )
    assert chk_a_fresh["draft_revision"] == 3
    assert chk_a_fresh["stale_base_revision"] is False


@pytest.mark.asyncio
async def test_new1_grade_office_upload_version_awareness_and_endpoint_forwarding(r5_db: AsyncSession):
    """NEW-1 (Round 6 收严): Office 上传端点透传 base_revision，落后基准严格返回 409，同步最新基准后成功记录"""
    drawn = await exam_service.draw_practice_or_exam(
        r5_db, 101, DrawPracticeRequest(mode="mock_paper", paper_code="2026-R5-MOCK")
    )
    aid = drawn["attempt_id"]

    # Tab B 先把 draft_revision 推进到 1
    s1 = await exam_service.save_attempt_draft(
        r5_db,
        101,
        aid,
        SaveDraftRequest(duration_seconds=3, answers={"1": "A"}, flagged_ids=[], base_revision=0),
    )
    assert s1["draft_revision"] == 1

    # Tab A 持旧 base_revision=0 上传 Excel -> 严格返回 409，不写库
    upload = UploadFile(filename="done.xlsx", file=io.BytesIO(_build_excel_bytes(True)))
    with pytest.raises(HTTPException) as exc_info:
        await exam_ep.upload_and_grade_office_file(
            question_id=40,
            file=upload,
            attempt_id=aid,
            base_revision=0,
            db=r5_db,
            current_user={"id": 101, "role_code": "student"},
        )
    assert exc_info.value.status_code == 409
    assert exc_info.value.detail["code"] == "draft_revision_conflict"
    assert exc_info.value.detail["current_draft_revision"] == 1

    att = await r5_db.get(ItExamAttempt, aid)
    assert att is not None
    assert "40" not in att.answers_json["submitted_answers"]
    assert att.answers_json["_meta"]["question_revisions"]["1"] == 1

    # 同步到最新 base_revision=1 后上传 -> 成功记录并推进到 rev=2
    upload2 = UploadFile(filename="done_v2.xlsx", file=io.BytesIO(_build_excel_bytes(True)))
    up_fresh = await exam_ep.upload_and_grade_office_file(
        question_id=40,
        file=upload2,
        attempt_id=aid,
        base_revision=1,
        db=r5_db,
        current_user={"id": 101, "role_code": "student"},
    )
    assert up_fresh["mock_blind_recorded"] is True
    assert up_fresh["draft_revision"] == 2
    assert up_fresh["stale_base_revision"] is False
    await r5_db.refresh(att)
    assert att.answers_json["_meta"]["question_revisions"]["40"] == 2


@pytest.mark.asyncio
async def test_new2_submit_attempt_protects_office_confirmed_and_newer_revisions(r5_db: AsyncSession):
    """NEW-2: submit_attempt 保护已阅卷 Office、已确认题与较新修订题，同时允许未触碰新题和同版本主动清空"""
    # 场景 A：模拟考 Office 保护（即便 base_revision == cur_rev，空值/非 dict/篡改文件名均不得覆盖）
    d_mock = await exam_service.draw_practice_or_exam(
        r5_db, 101, DrawPracticeRequest(mode="mock_paper", paper_code="2026-R5-MOCK")
    )
    aid_m = d_mock["attempt_id"]
    up = await exam_service.grade_office_upload(
        r5_db, 101, 40, "done.xlsx", _build_excel_bytes(True), attempt_id=aid_m, base_revision=0
    )
    assert up["draft_revision"] == 1

    # Tab B 保存 Q1="A"(rev=2)、Q2="A"(rev=3)
    s2 = await exam_service.save_attempt_draft(
        r5_db, 101, aid_m, SaveDraftRequest(duration_seconds=5, answers={"1": "A"}, base_revision=1)
    )
    s3 = await exam_service.save_attempt_draft(
        r5_db, 101, aid_m, SaveDraftRequest(duration_seconds=6, answers={"1": "A", "2": "A"}, base_revision=2)
    )
    assert s2["draft_revision"] == 2 and s3["draft_revision"] == 3

    # Tab A 滞后在 base_revision=2 提交：
    # - Q40 试图用不同文件名覆盖 -> 受 Office 永久保护，保持 done.xlsx (10 分)
    # - Q1 在 rev=2 修改（<= base_revision=2 且未确认）-> 允许修改为 B (0 分)
    # - Q2 在 rev=3 修改（> base_revision=2）且传空 -> 受保护保持 A (2 分)
    # - Q3 未被服务端触碰 -> 接受新非空答案 A (2 分)
    sub_m = await exam_service.submit_attempt(
        r5_db,
        101,
        aid_m,
        SubmitAttemptRequest(
            duration_seconds=10,
            base_revision=2,
            answers={
                "1": "B",
                "2": "",
                "3": "A",
                "40": {"uploaded_filename": "spoofed.xlsx"},
            },
        ),
    )
    assert sub_m["earned_score"] == 14  # 0 + 2 + 2 + 10
    assert sub_m["submitted_answers"]["1"] == "B"
    assert sub_m["submitted_answers"]["2"] == "A"
    assert sub_m["submitted_answers"]["3"] == "A"
    assert sub_m["submitted_answers"]["40"]["uploaded_filename"] == "done.xlsx"
    assert sub_m["submitted_answers"]["40"]["graded"] is True

    # 场景 B：已验答确认题保护（无版本 base_revision=None / 旧 base_revision=0 / 伪造超大 base_revision=999 均不得覆盖）
    for forged_base in (None, 0, 999):
        d_c = await exam_service.draw_practice_or_exam(r5_db, 101, DrawPracticeRequest(mode="choice", count=2))
        aid_c = d_c["attempt_id"]
        q1_id, q2_id = d_c["questions"][0]["id"], d_c["questions"][1]["id"]
        chk = await exam_service.check_single_question(r5_db, 101, q1_id, "A", attempt_id=aid_c, base_revision=0)
        assert chk["draft_revision"] == 1
        sub_c = await exam_service.submit_attempt(
            r5_db,
            101,
            aid_c,
            SubmitAttemptRequest(
                duration_seconds=10,
                base_revision=forged_base,
                answers={str(q1_id): "B", str(q2_id): "A"},
            ),
        )
        assert sub_c["earned_score"] == 4  # 已确认题保持 A (2 分) + 未触碰题接受 A (2 分)
        assert sub_c["submitted_answers"][str(q1_id)] == "A"
        assert sub_c["submitted_answers"][str(q2_id)] == "A"

    # 场景 C：base_revision == cur_rev 时，对未确认题的正常编辑与清空必须生效；已阅卷 Office 仍永久受保护
    d_clr = await exam_service.draw_practice_or_exam(
        r5_db, 101, DrawPracticeRequest(mode="mock_paper", paper_code="2026-R5-MOCK")
    )
    aid_clr = d_clr["attempt_id"]
    up_clr = await exam_service.grade_office_upload(
        r5_db, 101, 40, "done.xlsx", _build_excel_bytes(True), attempt_id=aid_clr, base_revision=0
    )
    sv = await exam_service.save_attempt_draft(
        r5_db,
        101,
        aid_clr,
        SaveDraftRequest(duration_seconds=3, answers={"1": "A", "2": "A"}, base_revision=up_clr["draft_revision"]),
    )
    sub_clr = await exam_service.submit_attempt(
        r5_db,
        101,
        aid_clr,
        SubmitAttemptRequest(
            duration_seconds=5,
            base_revision=sv["draft_revision"],
            answers={"1": "", "2": "B", "40": ""},
        ),
    )
    assert sub_clr["earned_score"] == 10  # 仅已阅卷 Office 保留 10 分，Q1 已清空，Q2 改为 B
    assert "1" not in sub_clr["submitted_answers"]
    assert sub_clr["submitted_answers"]["2"] == "B"
    assert sub_clr["submitted_answers"]["40"]["uploaded_filename"] == "done.xlsx"


@pytest.mark.asyncio
async def test_new4_unversioned_draft_protection_metadata_and_client_seq_gap(r5_db: AsyncSession):
    """NEW-4: 版本化答卷拦截无版本覆盖/复活与元数据篡改；无版本传新 client_seq 不得绕过 stale_duration"""
    drawn = await exam_service.draw_practice_or_exam(r5_db, 101, DrawPracticeRequest(mode="choice", count=3))
    aid = drawn["attempt_id"]
    att = await r5_db.get(ItExamAttempt, aid)
    assert att is not None
    att.started_at = datetime.now(timezone.utc) - timedelta(seconds=60)
    await r5_db.commit()

    # Tab A 以版本化方式保存 Q1="A", flagged=[1], current_index=2, duration=40
    s1 = await exam_service.save_attempt_draft(
        r5_db,
        101,
        aid,
        SaveDraftRequest(
            duration_seconds=40,
            answers={"1": "A"},
            flagged_ids=[1],
            current_index=2,
            base_revision=0,
            client_seq=1,
            client_session_id="tab-a",
        ),
    )
    assert s1["saved"] is True
    assert s1["draft_revision"] == 1

    await r5_db.refresh(att)
    assert att.answers_json["_meta"]["has_versioned_draft"] is True
    assert att.answers_json["_meta"]["question_revisions"]["1"] == 1

    # 1. 无版本滞后草稿尝试覆盖 Q1 并篡改 flagged_ids=[]/current_index=0 -> 全部拒绝，元数据保持不动
    unver_overwrite = await exam_service.save_attempt_draft(
        r5_db,
        101,
        aid,
        SaveDraftRequest(duration_seconds=50, answers={"1": "B"}, flagged_ids=[], current_index=0),
    )
    assert unver_overwrite["saved"] is False
    assert unver_overwrite["stale"] is True
    assert unver_overwrite["reason"] == "versioned_answer_protected"
    assert 1 in unver_overwrite["protected_question_ids"]

    active1 = await exam_service.get_active_attempt(r5_db, 101, mode="choice")
    assert active1 is not None
    assert active1["draft_answers"] == {"1": "A"}
    assert active1["flagged_ids"] == [1]
    assert active1["current_index"] == 2

    # 2. 无版本混合载荷（Q1 冲突 + Q2 新增），且带旧 flagged_ids=[]/current_index=0 -> Q2 保存，Q1/flagged/current_index 均受保护
    unver_mixed = await exam_service.save_attempt_draft(
        r5_db,
        101,
        aid,
        SaveDraftRequest(duration_seconds=52, answers={"1": "B", "2": "A"}, flagged_ids=[], current_index=0),
    )
    assert unver_mixed["saved"] is True
    assert 1 in unver_mixed["protected_question_ids"]
    active2 = await exam_service.get_active_attempt(r5_db, 101, mode="choice")
    assert active2 is not None
    assert active2["draft_answers"] == {"1": "A", "2": "A"}
    assert active2["flagged_ids"] == [1]
    assert active2["current_index"] == 2

    # 3. 无版本请求携带全新 client_seq=1 + 新 session_id + 更小 duration_seconds=10 -> 不得绕过 stale_duration！
    seq_bypass = await exam_service.save_attempt_draft(
        r5_db,
        101,
        aid,
        SaveDraftRequest(
            duration_seconds=10,
            answers={"3": "B"},
            flagged_ids=[],
            current_index=0,
            base_revision=None,
            client_seq=1,
            client_session_id="tab-rogue",
        ),
    )
    assert seq_bypass["saved"] is False
    assert seq_bypass["stale"] is True
    assert seq_bypass["reason"] == "stale_duration"

    # 4. 版本化主动清空 Q1 后，无版本请求也不得把 Q1 复活
    s_clear = await exam_service.save_attempt_draft(
        r5_db,
        101,
        aid,
        SaveDraftRequest(
            duration_seconds=55,
            answers={"1": ""},
            flagged_ids=[1],
            current_index=2,
            base_revision=active2["draft_revision"],
            client_seq=2,
            client_session_id="tab-a",
        ),
    )
    assert s_clear["saved"] is True
    unver_resurrect = await exam_service.save_attempt_draft(
        r5_db,
        101,
        aid,
        SaveDraftRequest(duration_seconds=58, answers={"1": "A"}, flagged_ids=[], current_index=0),
    )
    assert unver_resurrect["saved"] is False
    assert 1 in unver_resurrect["protected_question_ids"]


@pytest.mark.asyncio
async def test_new6_and_new9c_untimed_pause_resume_and_clamped_forged_duration(r5_db: AsyncSession):
    """NEW-6 & NEW-9c: 非计时练习暂停 3 小时不跳变墙钟；伪造 999999 秒被钳制且不污染 last_draft_duration_seconds"""
    # NEW-6: 暂停 3 小时后恢复
    d1 = await exam_service.draw_practice_or_exam(r5_db, 101, DrawPracticeRequest(mode="choice", count=2))
    aid1 = d1["attempt_id"]
    att1 = await r5_db.get(ItExamAttempt, aid1)
    assert att1 is not None
    att1.started_at = datetime.now(timezone.utc) - timedelta(hours=3)
    att1.duration_seconds = 60
    await r5_db.commit()

    ov = await exam_service.get_overview(r5_db, user_id=101)
    assert ov["active_drafts"]["choice"]["elapsed_seconds"] == 60
    act = await exam_service.get_active_attempt(r5_db, 101, mode="choice")
    assert act is not None and act["elapsed_seconds"] == 60

    s_resume = await exam_service.save_attempt_draft(
        r5_db, 101, aid1, SaveDraftRequest(duration_seconds=120, answers={"1": "A"}, base_revision=0)
    )
    assert s_resume["saved"] is True
    assert s_resume["duration_seconds"] == 120
    assert s_resume["elapsed_seconds"] == 120

    sub1 = await exam_service.submit_attempt(
        r5_db, 101, aid1, SubmitAttemptRequest(duration_seconds=150, answers={"1": "A"}, base_revision=1)
    )
    assert sub1["duration_seconds"] == 150

    # NEW-9c: 开考仅 10 秒，客户端伪造 duration_seconds=999999
    d2 = await exam_service.draw_practice_or_exam(r5_db, 101, DrawPracticeRequest(mode="choice", count=2))
    aid2 = d2["attempt_id"]
    att2 = await r5_db.get(ItExamAttempt, aid2)
    assert att2 is not None
    att2.started_at = datetime.now(timezone.utc) - timedelta(seconds=10)
    await r5_db.commit()

    spoofed = await exam_service.save_attempt_draft(
        r5_db, 101, aid2, SaveDraftRequest(duration_seconds=999999, answers={"1": "A"})
    )
    assert spoofed["saved"] is True
    assert spoofed["duration_seconds"] <= 16
    await r5_db.refresh(att2)
    assert att2.duration_seconds <= 16
    assert int(att2.answers_json["_meta"]["last_draft_duration_seconds"]) <= 16

    # 推进墙钟到 30 秒，后续合法无版本草稿（duration_seconds=25）不得被伪造水位误杀
    att2.started_at = datetime.now(timezone.utc) - timedelta(seconds=30)
    await r5_db.commit()
    legit = await exam_service.save_attempt_draft(
        r5_db, 101, aid2, SaveDraftRequest(duration_seconds=25, answers={"2": "A"})
    )
    assert legit["saved"] is True
    assert legit["duration_seconds"] == 25

    # 交卷伪造 999999 同样钳制
    sub2 = await exam_service.submit_attempt(
        r5_db, 101, aid2, SubmitAttemptRequest(duration_seconds=999999, answers={"1": "A", "2": "A"})
    )
    assert sub2["duration_seconds"] <= 36


@pytest.mark.asyncio
async def test_new7_exact_float_boundary_remaining_and_strict_45m30s_expiry(r5_db: AsyncSession):
    """NEW-7: remaining_seconds 与超时判定统一使用浮点精确边界（ceil），且严格拦截 45:30 迟交答案"""
    assert compute_remaining_seconds(45, 2699.1) == 1
    assert compute_remaining_seconds(45, 2699.99) == 1
    assert compute_remaining_seconds(45, 2700.0) == 0
    assert compute_remaining_seconds(45, 2730.0) == 0
    assert compute_remaining_seconds(0, 120.5) is None

    drawn = await exam_service.draw_practice_or_exam(
        r5_db, 101, DrawPracticeRequest(mode="mock_paper", paper_code="2026-R5-MOCK")
    )
    aid = drawn["attempt_id"]
    att = await r5_db.get(ItExamAttempt, aid)
    assert att is not None

    base_now = datetime(2026, 11, 22, 10, 0, 0, tzinfo=timezone.utc)
    att.started_at = base_now - timedelta(seconds=2699.6)
    expired_before, _ = is_mock_expired(att, 45, now=base_now)
    assert expired_before is False

    att.started_at = base_now - timedelta(seconds=2700.0)
    expired_exact, _ = is_mock_expired(att, 45, now=base_now)
    assert expired_exact is True

    # 45:30 超时：save_attempt_draft 被拒并自动按空草稿结算；submit_attempt 同样按截止前草稿自动结算（忽略迟交答案）
    att.started_at = datetime.now(timezone.utc) - timedelta(minutes=45, seconds=30)
    await r5_db.commit()
    settled = await exam_service.submit_attempt(
        r5_db, 101, aid, SubmitAttemptRequest(duration_seconds=2730, answers={"1": "A", "2": "A"})
    )
    assert settled["auto_settled_timeout"] is True
    assert settled["earned_score"] == 0
    assert settled["submitted_answers"] == {}
    assert settled["duration_seconds"] == 2700

    # 复盘详情包含 status='submitted' 且空答案无幽灵残留
    detail = await exam_service.get_attempt_detail(r5_db, aid, 101)
    assert detail["status"] == "submitted"
    assert all(item["student_answer"] is None for item in detail["items"])
