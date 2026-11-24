"""信息技术会考端到端业务流测试（抽题、草稿续考、防作弊、交卷复盘、白名单沉淀、知识点编辑与 Excel 导出）"""

from datetime import datetime, timedelta, timezone
import io
import pytest
import pytest_asyncio
from fastapi import HTTPException
import openpyxl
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
    AcceptAnswerRequest,
    DrawPracticeRequest,
    KnowledgePointUpdate,
    SaveDraftRequest,
    SubmitAttemptRequest,
)
from app.services.it_exam import service as exam_service


@pytest_asyncio.fixture
async def exam_db():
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
        student = User(
            id=101,
            username="stu_exam_01",
            hashed_password="x",
            role_code="student",
            full_name="李明",
            student_id="20260101",
            class_name="高一(1)班",
            study_year="2026",
            is_active=True,
        )
        db.add(student)
        db.add(
            ItExamKnowledgePoint(
                id=1,
                code="kp-net",
                module_name="1. 网络基础",
                title="网络基础",
                category="theory",
                summary_md="### 局域网\nLAN 覆盖范围小。",
                sort_order=1,
            )
        )
        q1 = ItExamQuestion(
            id=1,
            section_type="choice",
            question_type="single",
            content_hash="h_choice_1",
            title="局域网缩写",
            knowledge_tag="网络基础·分类",
            score=2,
            stem_md="局域网的英文缩写是？",
            options_json=[{"label": "A", "text": "LAN"}, {"label": "B", "text": "WAN"}],
            answer_json={"answer": "A"},
            analysis_md="LAN 是 Local Area Network。",
            is_active=True,
        )
        q2 = ItExamQuestion(
            id=2,
            section_type="operation",
            question_type="op_python",
            content_hash="h_py_2",
            title="累加求和",
            knowledge_tag="Python·循环",
            score=10,
            stem_md="补全求和程序",
            code_template="s = ①\nfor i in range(1, 5):\n    s += i\nprint(s)",
            answer_json={"blanks": [{"index": 1, "label": "①", "answers": ["0"], "score": 10}]},
            analysis_md="初值为 0。",
            is_active=True,
        )
        q3 = ItExamQuestion(
            id=3,
            section_type="comprehensive",
            question_type="composite",
            content_hash="h_comp_3",
            title="网络安全情境",
            knowledge_tag="信息安全·设备",
            score=20,
            stem_md="学校部署了安全设备。",
            options_json=[
                {"sub_number": 1, "type": "fill", "score": 20, "stem": "边界防护设备是①", "answer": ["防火墙"]},
            ],
            answer_json={},
            analysis_md="防火墙用于边界防护。",
            is_active=True,
        )
        db.add_all([q1, q2, q3])
        db.add(
            ItExamPaper(
                id=1,
                code="paper-501",
                title="模拟套卷 501",
                year_label="2026汇编",
                duration_minutes=45,
                total_score=32,
                question_ids_json=[1, 2, 3],
            )
        )
        await db.commit()
        yield db

    await engine.dispose()


@pytest.mark.asyncio
async def test_mock_exam_draft_anticheat_submit_review_and_wrong_book(exam_db: AsyncSession):
    drawn = await exam_service.draw_practice_or_exam(
        exam_db, 101, DrawPracticeRequest(mode="mock_paper", paper_code="paper-501")
    )
    attempt_id = drawn["attempt_id"]
    assert len(drawn["questions"]) == 3
    assert drawn["duration_minutes"] == 45

    await exam_service.save_attempt_draft(
        exam_db,
        101,
        attempt_id,
        SaveDraftRequest(duration_seconds=120, answers={"1": "B"}, flagged_ids=[2]),
    )
    # 计时模考由服务端墙钟推导权威用时，不受客户端伪造 duration_seconds=120 污染
    active = await exam_service.get_active_attempt(exam_db, 101)
    assert active is not None
    assert active["attempt_id"] == attempt_id
    assert 0 <= active["elapsed_seconds"] <= 10
    assert active["draft_answers"]["1"] == "B"
    assert active["flagged_ids"] == [2]

    att = await exam_db.get(ItExamAttempt, attempt_id)
    assert att is not None
    att.started_at = datetime.now(timezone.utc) - timedelta(seconds=120)
    await exam_db.commit()
    active_after = await exam_service.get_active_attempt(exam_db, 101)
    assert active_after is not None
    assert 118 <= active_after["elapsed_seconds"] <= 125
    assert active_after["remaining_seconds"] == 45 * 60 - active_after["elapsed_seconds"]

    with pytest.raises(HTTPException) as exc_info:
        await exam_service.check_single_question(exam_db, 101, 1, "A", attempt_id=None)
    assert exc_info.value.status_code == 403

    submitted = await exam_service.submit_attempt(
        exam_db,
        101,
        attempt_id,
        SubmitAttemptRequest(duration_seconds=300, answers={"1": "B", "2": {"1": "0"}, "3": {"1": ["防火墙"]}}),
    )
    assert submitted["earned_score"] == 30
    assert submitted["total_score"] == 32

    with pytest.raises(HTTPException) as dup_exc:
        await exam_service.submit_attempt(exam_db, 101, attempt_id, SubmitAttemptRequest(duration_seconds=301, answers={}))
    assert dup_exc.value.status_code == 400

    detail = await exam_service.get_attempt_detail(exam_db, attempt_id, 101, is_staff=False)
    assert len(detail["items"]) == 3
    assert detail["items"][0]["grade"]["is_correct"] is False
    assert detail["items"][1]["grade"]["is_correct"] is True

    records = await exam_service.get_student_records(exam_db, 101)
    assert [w["question_id"] for w in records["wrong_book"]] == [1]
    await exam_service.resolve_wrong_book_item(exam_db, 101, 1)
    records_after = await exam_service.get_student_records(exam_db, 101)
    assert records_after["wrong_book"] == []


@pytest.mark.asyncio
async def test_admin_whitelist_kp_edit_analytics_export_and_flag_guard(exam_db: AsyncSession):
    await exam_service.append_accepted_answer(
        exam_db, 2, AcceptAnswerRequest(answer_text="int()", blank_index=1)
    )
    chk = await exam_service.check_single_question(exam_db, 101, 2, {"1": "int()"}, attempt_id=None)
    assert chk["earned_score"] == 10
    assert chk["is_correct"] is True

    kps = await exam_service.list_admin_knowledge_points(exam_db)
    assert len(kps) == 1
    assert kps[0]["question_count"] == 1
    updated_kp = await exam_service.update_knowledge_point(
        exam_db, 1, KnowledgePointUpdate(summary_md="### 局域网更新\n更新后的考点总结")
    )
    assert "更新后的考点总结" in updated_kp["summary_md"]

    drawn = await exam_service.draw_practice_or_exam(
        exam_db, 101, DrawPracticeRequest(mode="choice", count=1)
    )
    await exam_service.submit_attempt(
        exam_db, 101, drawn["attempt_id"], SubmitAttemptRequest(duration_seconds=25, answers={"1": "A"})
    )
    analytics = await exam_service.get_admin_analytics(exam_db, study_year="2026", class_name="高一(1)班")
    assert analytics["summary"]["total_submissions"] == 1
    assert "2026" in analytics["study_years"]
    assert len(analytics["module_mastery"]) >= 1

    fname, xls_bytes = await exam_service.export_admin_analytics_excel(exam_db, study_year="2026")
    assert fname.endswith(".xlsx")
    wb = openpyxl.load_workbook(io.BytesIO(xls_bytes))
    assert wb.sheetnames == ["学生成绩单", "知识模块掌握度", "高频错题TOP20"]
    assert wb["学生成绩单"].max_row == 2

    exam_db.add(FeatureFlag(key="it_exam_enabled", value={"enabled": False}))
    await exam_db.commit()
    with pytest.raises(HTTPException) as flag_exc:
        await exam_service.get_overview(exam_db, user_id=101)
    assert flag_exc.value.status_code == 403


def test_clean_question_stem_removes_local_paths_and_fixes_wraps():
    from app.services.it_exam.text_cleaner import clean_question_stem

    collatz = (
        "1.考拉兹猜想又称为3Xn+1猜想，直到得到1为\n止。\n"
        "例如n=6。\n"
        "任意输入一个正整数，验证考拉兹猜想。打开“125”文件夹中的文件“C1-3.py”，"
        "请在序号处填写正确的代码，且不改变原程序的结构，并把序号删除，调试完成后保存文件。"
    )
    cleaned_py = clean_question_stem(collatz, "op_python", "C1-3.py")
    assert "3×n+1" in cleaned_py
    assert "直到得到1为止。" in cleaned_py
    assert "125" not in cleaned_py
    assert "文件夹" not in cleaned_py
    assert "保存文件" not in cleaned_py
    assert not cleaned_py.startswith("1.")

    excel_raw = (
        "【第27题】请打开“C:\\Stuop\\Z\\2023010031390”文件夹中的文件“2022销售情况，xlsx”,进行以下操作并保存。"
        "(1)设置字段类型为“日期/时间”；(2)保存文件并关闭WPS。"
    )
    cleaned_excel = clean_question_stem(excel_raw, "op_excel", "2022销售情况.xlsx")
    assert "Stuop" not in cleaned_excel
    assert "2022销售情况.xlsx" in cleaned_excel
    assert "日期/时间" in cleaned_excel
    assert "\n(1)" in cleaned_excel
    assert "上传提交" in cleaned_excel


@pytest.mark.asyncio
async def test_practice_session_draft_save_and_resume_across_modes(exam_db: AsyncSession):
    drawn = await exam_service.draw_practice_or_exam(
        exam_db, 101, DrawPracticeRequest(mode="operation", count=1)
    )
    attempt_id = drawn["attempt_id"]
    await exam_service.save_attempt_draft(
        exam_db,
        101,
        attempt_id,
        SaveDraftRequest(duration_seconds=42, answers={"2": {"1": "0"}}, flagged_ids=[2], current_index=0),
    )
    guest_overview = await exam_service.get_overview(exam_db, user_id=None)
    assert guest_overview["active_mock_attempt"] is None
    assert guest_overview["active_drafts"] == {}
    overview = await exam_service.get_overview(exam_db, user_id=101)
    assert "operation" in overview["active_drafts"]
    assert overview["active_drafts"]["operation"]["attempt_id"] == attempt_id
    assert overview["active_drafts"]["operation"]["answered_count"] == 1

    resumed = await exam_service.get_active_attempt(exam_db, 101, mode="operation")
    assert resumed is not None
    assert resumed["attempt_id"] == attempt_id
    assert resumed["draft_answers"]["2"] == {"1": "0"}
    assert resumed["current_index"] == 0

    # 清空答案后 answered_count 不应虚计
    await exam_service.save_attempt_draft(
        exam_db,
        101,
        attempt_id,
        SaveDraftRequest(duration_seconds=45, answers={"2": {"1": ""}}, flagged_ids=[], current_index=0),
    )
    overview_after_clear = await exam_service.get_overview(exam_db, user_id=101)
    assert overview_after_clear["active_drafts"]["operation"]["answered_count"] == 0

    # 放弃草稿后不得再交卷或单题验答
    await exam_service.discard_active_attempt(exam_db, 101, attempt_id)
    with pytest.raises(HTTPException) as ab_exc:
        await exam_service.submit_attempt(
            exam_db, 101, attempt_id, SubmitAttemptRequest(duration_seconds=50, answers={})
        )
    assert ab_exc.value.status_code == 400


@pytest.mark.asyncio
async def test_public_hides_rubric_kp_counts_admin_active_and_targeted_wrong_retry(exam_db: AsyncSession):
    from app.schemas.it.exam import QuestionCreateOrUpdate
    from app.services.it_exam.serializers import to_public_question
    from app.services.it_exam.text_cleaner import clean_question_stem

    # 0. Base64 图片标签中的 5xN / 4X8 绝不可被乘号替换正则破坏
    img_stem = "下图流程图结果是()。<img src='data:image/png;base64,iVBORw0KGgo8W5xN4X8AAA==' />"
    cleaned_img_stem = clean_question_stem(img_stem, "single")
    assert "8W5xN4X8AAA==" in cleaned_img_stem
    assert "×" not in cleaned_img_stem

    # 1. 补全缺失 (1) 的 Office 题干
    missing_one = (
        "请下载并打开素材文件“2022销售情况.xlsx”,进行以下操作并保存。\n"
        "表格第一行插入空行，合并居中A1:C1单元格；\n"
        "(2)将表格按主要关键字排序；\n"
        "(3)保存文件并在下方上传提交。"
    )
    fixed_stem = clean_question_stem(missing_one, "op_excel", "2022销售情况.xlsx")
    assert "\n(1)表格第一行插入空行" in fixed_stem
    assert "\n(2)将表格按主要关键字排序" in fixed_stem

    # 2. 学生端序列化绝不泄露系统采分维度 rubric_steps
    q_excel = ItExamQuestion(
        id=4,
        section_type="operation",
        question_type="op_excel",
        content_hash="h_excel_4",
        title="Excel 表格测试",
        knowledge_tag="10. Excel 与 Access 操作高频考点",
        score=10,
        stem_md=missing_one,
        answer_json={},
        grading_rubric_json={"steps": [{"index": 1, "desc": "内部采分项", "score": 10}]},
        is_active=True,
    )
    q_inactive = ItExamQuestion(
        id=5,
        section_type="choice",
        question_type="single",
        content_hash="h_inactive_5",
        title="已停用旧题",
        knowledge_tag="网络基础",
        score=2,
        stem_md="已停用题目",
        options_json=[{"label": "A", "text": "A"}],
        answer_json={"answer": "A"},
        is_active=False,
    )
    exam_db.add_all([
        q_excel,
        q_inactive,
        ItExamKnowledgePoint(
            id=2,
            code="kp-python-core",
            module_name="9. Python 编程填空核心考点",
            title="Python 编程",
            category="python",
            summary_md="### 循环",
            sort_order=9,
        ),
        ItExamKnowledgePoint(
            id=3,
            code="kp-office-core",
            module_name="10. Excel 与 Access 操作高频考点",
            title="Excel 与 Access",
            category="office",
            summary_md="### 表格",
            sort_order=10,
        ),
    ])
    await exam_db.commit()

    pub = to_public_question(q_excel)
    assert "rubric_steps" not in pub
    assert "grading_rubric_json" not in pub

    # 3. 知识点题数准确统计 Python 与 Office，并支持 op_office 抽题
    ov = await exam_service.get_overview(exam_db, user_id=101)
    by_code = {kp["code"]: kp for kp in ov["knowledge_points"]}
    assert by_code["kp-python-core"]["question_count"] == 1
    assert by_code["kp-office-core"]["question_count"] == 1
    assert by_code["kp-net"]["choice_count"] == 1

    off_draw = await exam_service.draw_practice_or_exam(
        exam_db, 101, DrawPracticeRequest(mode="operation", question_type="op_office", count=3)
    )
    assert [q["id"] for q in off_draw["questions"]] == [4]

    # 4. 错题本指定 question_id 重做必须精确命中该题
    retry_draw = await exam_service.draw_practice_or_exam(
        exam_db, 101, DrawPracticeRequest(mode="wrong_retry", question_id=1, count=1)
    )
    assert [q["id"] for q in retry_draw["questions"]] == [1]

    # 5. 管理端题库列表默认仅返回启用题目，编辑母题时保持原 content_hash 不变
    adm_list = await exam_service.list_admin_questions(exam_db, page=1, size=20)
    assert adm_list["total"] == 4
    assert all(item["id"] != 5 for item in adm_list["items"])

    edited = await exam_service.upsert_admin_question(
        exam_db,
        QuestionCreateOrUpdate(
            section_type="choice",
            question_type="single",
            title="局域网缩写（修订）",
            knowledge_tag="网络基础·分类",
            difficulty=2,
            score=2,
            stem_md="局域网的英文缩写是？",
            options_json=[{"label": "A", "text": "LAN"}, {"label": "B", "text": "WAN"}],
            answer_json={"answer": "A"},
            is_active=True,
        ),
        question_id=1,
    )
    assert edited["item"]["content_hash"] == "h_choice_1"


@pytest.mark.asyncio
async def test_stale_cached_grade_is_regraded_on_answer_change(exam_db: AsyncSession):
    """先验答 A 得 2 分，再改成错误的 B、暂存并交卷，最终必须得 0 分且进入错题本"""
    draw = await exam_service.draw_practice_or_exam(
        exam_db, 101, DrawPracticeRequest(mode="choice", count=1)
    )
    aid = draw["attempt_id"]
    chk = await exam_service.check_single_question(exam_db, 101, 1, "A", attempt_id=aid)
    assert chk["earned_score"] == 2

    saved = await exam_service.save_attempt_draft(
        exam_db,
        101,
        aid,
        SaveDraftRequest(answers={"1": "B"}, flagged_ids=[], duration_seconds=12, base_revision=chk["draft_revision"]),
    )
    sub = await exam_service.submit_attempt(
        exam_db,
        101,
        aid,
        SubmitAttemptRequest(answers={"1": "B"}, duration_seconds=20, base_revision=saved["draft_revision"]),
    )
    assert sub["earned_score"] == 0
    assert sub["graded_items"][0]["earned_score"] == 0
    assert "_graded_answer" not in sub["graded_items"][0]

    mastery = await exam_db.get(ItExamStudentMastery, 1)
    assert mastery is not None and mastery.is_wrong_book is True


@pytest.mark.asyncio
async def test_mock_deadline_and_blind_office_resume_and_corrupt_reupload(exam_db: AsyncSession):
    """服务端强制模考时限与真实用时；模考续考隐藏 Office 分数；损坏重传不得覆盖有效成绩"""
    import base64
    import zlib

    wb_init = openpyxl.Workbook()
    ws_init = wb_init.active
    ws_init.title = "成绩表"
    ws_init.append(["姓名", "成绩"])
    ws_init.append(["张三", 80])
    ws_init.append(["李四", 95])
    buf_init = io.BytesIO()
    wb_init.save(buf_init)
    init_b64 = base64.b64encode(zlib.compress(buf_init.getvalue())).decode("ascii")

    q_excel = ItExamQuestion(
        id=40,
        section_type="operation",
        question_type="op_excel",
        content_hash="h_excel_40",
        title="Excel 成绩统计",
        knowledge_tag="Excel操作",
        score=10,
        stem_md="在成绩表添加平均分公式。",
        answer_json={},
        grading_rubric_json={
            "steps": [{"index": 1, "desc": "在 B4 使用 AVERAGE 函数计算平均分", "score": 10, "checks": ["formula"]}],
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
                "rows_digest": "init-digest",
            },
        },
        asset_filename="score.xlsx",
        asset_blob_b64=init_b64,
        is_active=True,
    )
    paper = ItExamPaper(
        id=40,
        code="2026-MOCK-OFFICE",
        title="含操作题模拟卷",
        year_label="2026",
        duration_minutes=45,
        total_score=12,
        question_ids_json=[1, 40],
    )
    exam_db.add_all([q_excel, paper])
    await exam_db.commit()

    draw = await exam_service.draw_practice_or_exam(
        exam_db, 101, DrawPracticeRequest(mode="mock_paper", paper_code="2026-MOCK-OFFICE")
    )
    aid = draw["attempt_id"]

    # 有效上传在模考中返回盲测回执
    wb_stu = openpyxl.Workbook()
    ws_stu = wb_stu.active
    ws_stu.title = "成绩表"
    ws_stu.append(["姓名", "成绩"])
    ws_stu.append(["张三", 80])
    ws_stu.append(["李四", 95])
    ws_stu["A4"] = "平均分"
    ws_stu["B4"] = "=AVERAGE(B2:B3)"
    buf_stu = io.BytesIO()
    wb_stu.save(buf_stu)

    up_ok = await exam_service.grade_office_upload(
        exam_db, 101, 40, "done.xlsx", buf_stu.getvalue(), attempt_id=aid
    )
    assert up_ok["mock_blind_recorded"] is True
    assert up_ok["earned_score"] == 0

    # 续考响应同样不能泄露未交卷 Office 的真实得分
    resumed = await exam_service.get_active_attempt(exam_db, 101, "mock")
    assert resumed is not None
    assert resumed["graded_items"]["40"]["mock_blind_recorded"] is True
    assert resumed["graded_items"]["40"]["earned_score"] == 0
    assert resumed["graded_items"]["40"]["step_results"] == []

    # 重传损坏文件必须被拒绝且不覆盖先前有效记录
    with pytest.raises(HTTPException) as bad_exc:
        await exam_service.grade_office_upload(
            exam_db, 101, 40, "broken.xlsx", b"not-a-valid-xlsx", attempt_id=aid
        )
    assert bad_exc.value.status_code == 400

    # 在时限内（开考 10 分钟前）提交，服务端记录真实用时 >= 600s 且保留先前有效 Office 成绩
    att = await exam_db.get(ItExamAttempt, aid)
    att.started_at = datetime.now(timezone.utc) - timedelta(minutes=10)
    await exam_db.commit()
    sub = await exam_service.submit_attempt(
        exam_db, 101, aid, SubmitAttemptRequest(answers={"1": "A"}, duration_seconds=30)
    )
    assert sub["duration_seconds"] >= 600
    assert sub["earned_score"] == 12
    assert sub["auto_settled_timeout"] is False

    # 超时模考（开考 60/120 分钟，超 45 分钟时限）：不得续考/暂存，且自动按截止前草稿结算、忽略超时答案
    draw_exp = await exam_service.draw_practice_or_exam(
        exam_db, 101, DrawPracticeRequest(mode="mock_paper", paper_code="2026-MOCK-OFFICE")
    )
    exp_aid = draw_exp["attempt_id"]
    att_exp = await exam_db.get(ItExamAttempt, exp_aid)
    att_exp.started_at = datetime.now(timezone.utc) - timedelta(minutes=60)
    await exam_db.commit()

    with pytest.raises(HTTPException) as draft_exp_exc:
        await exam_service.save_attempt_draft(
            exam_db, 101, exp_aid, SaveDraftRequest(answers={"1": "A"}, duration_seconds=30, flagged_ids=[])
        )
    assert draft_exp_exc.value.status_code == 400
    await exam_db.refresh(att_exp)
    assert att_exp.status == "submitted"
    assert att_exp.duration_seconds == 45 * 60
    assert att_exp.earned_score == 0

    draw_exp2 = await exam_service.draw_practice_or_exam(
        exam_db, 101, DrawPracticeRequest(mode="mock_paper", paper_code="2026-MOCK-OFFICE")
    )
    exp2_aid = draw_exp2["attempt_id"]
    att_exp2 = await exam_db.get(ItExamAttempt, exp2_aid)
    att_exp2.started_at = datetime.now(timezone.utc) - timedelta(minutes=60)
    await exam_db.commit()
    assert await exam_service.get_active_attempt(exam_db, 101, mode="mock") is None
    await exam_db.refresh(att_exp2)
    assert att_exp2.status == "submitted"

    draw_exp3 = await exam_service.draw_practice_or_exam(
        exam_db, 101, DrawPracticeRequest(mode="mock_paper", paper_code="2026-MOCK-OFFICE")
    )
    exp3_aid = draw_exp3["attempt_id"]
    att_exp3 = await exam_db.get(ItExamAttempt, exp3_aid)
    att_exp3.started_at = datetime.now(timezone.utc) - timedelta(minutes=120)
    await exam_db.commit()
    settled = await exam_service.submit_attempt(
        exam_db, 101, exp3_aid, SubmitAttemptRequest(answers={"1": "A"}, duration_seconds=30)
    )
    assert settled["status"] == "submitted"
    assert settled["auto_settled_timeout"] is True
    assert settled["duration_seconds"] == 45 * 60
    assert settled["earned_score"] == 0


@pytest.mark.asyncio
async def test_immutable_attempt_snapshot_and_mock_pool_validation(exam_db: AsyncSession):
    """开考后修改或删除母题不得影响已发出的答卷分值与历史复盘；随机组卷题池不足必须报错"""
    # 随机模拟题池不足 25 选择 / 2 Python / 1 Office / 1 综合，应报 400
    with pytest.raises(HTTPException) as pool_exc:
        await exam_service.draw_practice_or_exam(
            exam_db, 101, DrawPracticeRequest(mode="mock_random")
        )
    assert pool_exc.value.status_code == 400
    assert "题库不足" in pool_exc.value.detail

    # 抽题后修改母题分值 2 -> 5 并改答案 A -> B，再删除该母题
    draw = await exam_service.draw_practice_or_exam(
        exam_db, 101, DrawPracticeRequest(mode="choice", count=1)
    )
    aid = draw["attempt_id"]
    q1 = await exam_db.get(ItExamQuestion, 1)
    q1.score = 5
    q1.title = "修改后标题"
    q1.answer_json = {"answer": "B"}
    await exam_db.commit()

    sub = await exam_service.submit_attempt(
        exam_db, 101, aid, SubmitAttemptRequest(answers={"1": "A"}, duration_seconds=15)
    )
    assert sub["total_score"] == 2
    assert sub["earned_score"] == 2

    # 删除母题后历史复盘仍可完整还原快照题目
    await exam_db.delete(q1)
    await exam_db.commit()
    detail = await exam_service.get_attempt_detail(exam_db, aid, 101, is_staff=False)
    assert len(detail["items"]) == 1
    assert detail["items"][0]["question"]["title"] == "局域网缩写"
    assert detail["items"][0]["question"]["score"] == 2


@pytest.mark.asyncio
async def test_access_upload_via_student_attempt_uses_snapshot_baseline_and_asset_download(exam_db: AsyncSession):
    """学生答卷快照保留原库基线，走学生上传与直接阅卷同得 10/10，且删除母题后仍可下载快照素材"""
    import base64
    import gzip
    import hashlib
    import json
    import struct
    import zlib
    from app.services.it_exam.seed_sync import SEED_FILE

    with gzip.open(SEED_FILE, "rt", encoding="utf-8") as gz:
        payload = json.load(gz)
    user_db_q = next(
        q for q in payload["questions"] if q["question_type"] == "op_access" and q.get("asset_filename") == "UserData.accdb"
    )
    user_raw = zlib.decompress(base64.b64decode(user_db_q["asset_blob_b64"]))

    acc_q = ItExamQuestion(
        id=99,
        section_type="operation",
        question_type="op_access",
        content_hash="acc_attempt_snap_99",
        title="Access快照基线测试",
        score=10,
        stem_md="删除用户信息表中的李某华",
        answer_json={},
        asset_filename="UserData.accdb",
        asset_blob_b64=base64.b64encode(zlib.compress(user_raw)).decode("ascii"),
        grading_rubric_json={
            "initial_sha256": hashlib.sha256(user_raw).hexdigest(),
            "steps": [
                {"index": 1, "score": 10.0, "desc": "在“用户信息”表中，删除姓名为“李某华”的记录", "check_type": "delete_record"}
            ],
        },
        is_active=True,
    )
    exam_db.add(acc_q)
    await exam_db.commit()

    draw = await exam_service.draw_practice_or_exam(
        exam_db, 101, DrawPracticeRequest(mode="operation", question_type="op_access", count=1)
    )
    aid = draw["attempt_id"]

    # 即使随后删除母题，传 attempt_id 仍能从快照下载原始素材并正确判分
    await exam_db.delete(acc_q)
    await exam_db.commit()
    dl_name, dl_bytes = await exam_service.get_question_asset(exam_db, 99, attempt_id=aid, user_id=101)
    assert dl_name == "UserData.accdb"
    assert dl_bytes == user_raw

    mutated = bytearray(user_raw)
    for pno in range(len(mutated) // 4096):
        pg_off = pno * 4096
        if mutated[pg_off] == 0x01 and mutated[pg_off + 1] == 0x01:
            rc = struct.unpack("<H", mutated[pg_off + 12 : pg_off + 14])[0]
            for r_i in range(rc):
                ptr_off = pg_off + 14 + r_i * 2
                s_raw = struct.unpack("<H", mutated[ptr_off : ptr_off + 2])[0]
                if s_raw & 0xC000:
                    continue
                r_start = s_raw & 0x0FFF
                r_end = 4096 if r_i == 0 else (struct.unpack("<H", mutated[ptr_off - 2 : ptr_off])[0] & 0x0FFF)
                if "李某华".encode("utf-16-le") in bytes(mutated[pg_off + r_start : pg_off + r_end]):
                    struct.pack_into("<H", mutated, ptr_off, s_raw | 0x4000)

    res = await exam_service.grade_office_upload(exam_db, 101, 99, "UserData.accdb", bytes(mutated), attempt_id=aid)
    assert res["earned_score"] == 10
    assert res["is_correct"] is True


@pytest.mark.asyncio
async def test_recheck_from_correct_to_wrong_reconciles_mastery_and_wrong_book(exam_db: AsyncSession):
    """先验答正确再改错并重新验答后交卷：卷面 0 分，掌握度必须同步为 0 分并收录错题本"""
    draw = await exam_service.draw_practice_or_exam(
        exam_db, 101, DrawPracticeRequest(mode="choice", count=1)
    )
    aid = draw["attempt_id"]
    r1 = await exam_service.check_single_question(exam_db, 101, 1, "A", attempt_id=aid)
    assert r1["earned_score"] == 2
    r2 = await exam_service.check_single_question(exam_db, 101, 1, "B", attempt_id=aid)
    assert r2["earned_score"] == 0

    sub = await exam_service.submit_attempt(
        exam_db, 101, aid, SubmitAttemptRequest(answers={"1": "B"}, duration_seconds=20)
    )
    assert sub["earned_score"] == 0
    recs = await exam_service.get_student_records(exam_db, 101)
    wb_ids = [w["question_id"] for w in recs["wrong_book"]]
    assert 1 in wb_ids
    w_item = next(w for w in recs["wrong_book"] if w["question_id"] == 1)
    assert w_item["last_score"] == 0


@pytest.mark.asyncio
async def test_mock_strict_deadline_45m30s_and_two_session_single_settlement(tmp_path):
    """复现并验证：45:30 写入的新答案不计入成绩；两个独立会话同读过期卷依次结算时掌握度只累计 1 次"""
    from sqlalchemy import select

    db_file = tmp_path / "exam_race.db"
    engine = create_async_engine(f"sqlite+aiosqlite:///{db_file}")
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

    sf = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)
    try:
        async with sf() as db:
            db.add(
                User(
                    id=201,
                    username="stu_race",
                    hashed_password="x",
                    role_code="student",
                    full_name="王五",
                    student_id="20260201",
                    class_name="高一(2)班",
                    study_year="2026",
                    is_active=True,
                )
            )
            db.add(
                ItExamQuestion(
                    id=11,
                    section_type="choice",
                    question_type="single",
                    content_hash="h_race_choice_11",
                    title="时限测试题",
                    knowledge_tag="1. 网络基础",
                    score=2,
                    stem_md="局域网缩写？",
                    options_json=[{"label": "A", "text": "LAN"}, {"label": "B", "text": "WAN"}],
                    answer_json={"answer": "A"},
                    is_active=True,
                )
            )
            db.add(
                ItExamPaper(
                    id=11,
                    code="RACE-45M",
                    title="45分钟严格时限卷",
                    year_label="2026",
                    duration_minutes=45,
                    total_score=2,
                    question_ids_json=[11],
                )
            )
            await db.commit()

        # 1. 45:30 时写入的新答案不得计入最终成绩（无论是草稿保存还是交卷提交）
        async with sf() as db:
            draw1 = await exam_service.draw_practice_or_exam(
                db, 201, DrawPracticeRequest(mode="mock_paper", paper_code="RACE-45M")
            )
            aid1 = draw1["attempt_id"]
            att1 = await db.get(ItExamAttempt, aid1)
            att1.started_at = datetime.now(timezone.utc) - timedelta(minutes=45, seconds=30)
            await db.commit()

            sub1 = await exam_service.submit_attempt(
                db, 201, aid1, SubmitAttemptRequest(answers={"11": "A"}, duration_seconds=2730)
            )
            assert sub1["status"] == "submitted"
            assert sub1["auto_settled_timeout"] is True
            assert sub1["earned_score"] == 0
            assert sub1["duration_seconds"] == 45 * 60

        async with sf() as db:
            draw2 = await exam_service.draw_practice_or_exam(
                db, 201, DrawPracticeRequest(mode="mock_paper", paper_code="RACE-45M")
            )
            aid2 = draw2["attempt_id"]
            att2 = await db.get(ItExamAttempt, aid2)
            att2.started_at = datetime.now(timezone.utc) - timedelta(minutes=45, seconds=30)
            await db.commit()

            with pytest.raises(HTTPException) as draft_exc:
                await exam_service.save_attempt_draft(
                    db, 201, aid2, SaveDraftRequest(answers={"11": "A"}, flagged_ids=[], duration_seconds=2730)
                )
            assert draft_exc.value.status_code == 400
            att2_after = await db.get(ItExamAttempt, aid2)
            assert att2_after.status == "submitted"
            assert att2_after.earned_score == 0

        # 2. 两个独立数据库会话先读到同一张过期未交卷，再依次结算 -> 掌握度只能累计 1 次
        async with sf() as db:
            m_before = await db.scalar(
                select(ItExamStudentMastery).where(
                    ItExamStudentMastery.user_id == 201, ItExamStudentMastery.question_id == 11
                )
            )
            base_attempts = m_before.attempt_count if m_before else 0

            draw3 = await exam_service.draw_practice_or_exam(
                db, 201, DrawPracticeRequest(mode="mock_paper", paper_code="RACE-45M")
            )
            aid3 = draw3["attempt_id"]
            att3 = await db.get(ItExamAttempt, aid3)
            att3.started_at = datetime.now(timezone.utc) - timedelta(minutes=46)
            await db.commit()

        from app.services.it_exam.attempts import auto_settle_expired_mock_if_needed

        async with sf() as db_a, sf() as db_b:
            att_a = await db_a.get(ItExamAttempt, aid3)
            att_b = await db_b.get(ItExamAttempt, aid3)
            assert att_a.status == "in_progress" and att_b.status == "in_progress"
            # 结束读事务（保持 expire_on_commit=False 的旧内存态 status='in_progress'）后依次结算
            await db_b.commit()
            res_a = await auto_settle_expired_mock_if_needed(db_a, att_a, 201)
            assert res_a is not None and res_a.get("already_settled") is not True
            res_b = await auto_settle_expired_mock_if_needed(db_b, att_b, 201)
            assert res_b is not None and res_b.get("already_settled") is True

        async with sf() as db:
            m_after = await db.scalar(
                select(ItExamStudentMastery).where(
                    ItExamStudentMastery.user_id == 201, ItExamStudentMastery.question_id == 11
                )
            )
            assert m_after is not None
            assert m_after.attempt_count == base_attempts + 1
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_overview_lists_all_active_attempt_ids_and_detail_distinguishes_in_progress_vs_abandoned(exam_db):
    """复现并验证：同一学生有两份未交卷答卷时，概览返回全部有效 active_attempt_ids，旧卷仍可保存且复盘接口区分进行中与已放弃"""
    d_old = await exam_service.draw_practice_or_exam(
        exam_db, 101, DrawPracticeRequest(mode="mock_paper", paper_code="paper-501")
    )
    d_new = await exam_service.draw_practice_or_exam(
        exam_db, 101, DrawPracticeRequest(mode="mock_paper", paper_code="paper-501")
    )
    old_id, new_id = d_old["attempt_id"], d_new["attempt_id"]
    assert old_id != new_id

    ov = await exam_service.get_overview(exam_db, user_id=101)
    assert ov["active_drafts"]["mock"]["attempt_id"] == new_id
    assert set(ov["active_attempt_ids"]) >= {old_id, new_id}

    # 旧卷仍可正常保存草稿
    saved = await exam_service.save_attempt_draft(
        exam_db, 101, old_id, SaveDraftRequest(answers={"1": "A"}, duration_seconds=30)
    )
    assert saved["saved"] is True

    # 进行中旧卷查复盘返回“仅支持复盘已交卷”（而非已放弃）
    with pytest.raises(HTTPException) as in_prog_exc:
        await exam_service.get_attempt_detail(exam_db, old_id, user_id=101)
    assert in_prog_exc.value.status_code == 400
    assert "仅支持复盘已交卷" in in_prog_exc.value.detail

    # 显式放弃后，概览移出 active_attempt_ids，查复盘明确返回“已放弃”
    await exam_service.discard_active_attempt(exam_db, 101, old_id)
    ov2 = await exam_service.get_overview(exam_db, user_id=101)
    assert old_id not in ov2["active_attempt_ids"]
    assert new_id in ov2["active_attempt_ids"]
    with pytest.raises(HTTPException) as ab_exc:
        await exam_service.get_attempt_detail(exam_db, old_id, user_id=101)
    assert ab_exc.value.status_code == 400
    assert "已放弃" in ab_exc.value.detail
