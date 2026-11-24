"""信息技术会考权限收紧、301条学情明细/导出、学年班级去串班、评分基线与种子同步回归测试"""

import importlib.util
import io
from datetime import datetime, timedelta, timezone
from pathlib import Path

import openpyxl
import pytest
from fastapi import HTTPException
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.ext.compiler import compiles


@compiles(JSONB, "sqlite")
def _compile_jsonb_sqlite(_type, _compiler, **_kw):
    return "JSON"

from app.api.endpoints.it import exam as exam_ep
from app.core.deps import require_admin
from app.models.core import FeatureFlag, User
from app.models.it.exam import (
    ItExamAttempt,
    ItExamKnowledgePoint,
    ItExamPaper,
    ItExamQuestion,
    ItExamStudentMastery,
)
from app.schemas.it.exam import AcceptAnswerRequest, QuestionCreateOrUpdate
from app.services.it_exam import service as exam_service
from app.services.it_exam.seed_sync import _sync_questions


async def _create_sqlite_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    tables = [
        User.__table__,
        FeatureFlag.__table__,
        ItExamKnowledgePoint.__table__,
        ItExamQuestion.__table__,
        ItExamPaper.__table__,
        ItExamAttempt.__table__,
        ItExamStudentMastery.__table__,
    ]
    async with engine.begin() as conn:
        await conn.run_sync(lambda sync_conn: [t.create(sync_conn, checkfirst=True) for t in tables])
    session_factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    return engine, session_factory


@pytest.mark.asyncio
async def test_teacher_blocked_from_admin_it_exam_routes_and_other_student_attempts():
    """验证所有后台管理路由绑定 require_admin（拒绝 teacher），且 teacher 不可跨学生复盘答卷"""
    # 1. 所有 admin_router 路由均须依赖 require_admin，禁止使用 require_staff
    for route in exam_ep.admin_router.routes:
        dep_calls = [d.call for d in route.dependant.dependencies]
        assert require_admin in dep_calls, f"路由 {route.path} 必须绑定 require_admin"

    # 2. require_admin 拒绝 teacher 角色并放行 admin / super_admin
    with pytest.raises(HTTPException) as exc_info:
        await require_admin(current_user={"id": 88, "role_code": "teacher"})
    assert exc_info.value.status_code == 403
    assert (await require_admin(current_user={"id": 1, "role_code": "admin"}))["role_code"] == "admin"

    # 3. 前台 GET /attempts/{id} 拒绝 teacher 查看其他学生的答卷，但放行 admin
    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            db.add(User(id=10, username="stu10", role_code="student", full_name="学生甲", is_active=True))
            db.add(User(id=20, username="tch20", role_code="teacher", full_name="教师乙", is_active=True))
            db.add(User(id=30, username="adm30", role_code="admin", full_name="管理员", is_active=True))
            q = ItExamQuestion(
                id=1,
                section_type="choice",
                question_type="single",
                content_hash="perm_q_1",
                title="权限测试题",
                score=2,
                stem_md="题干",
                options_json=[{"label": "A", "text": "1"}],
                answer_json={"answer": "A"},
                is_active=True,
            )
            db.add(q)
            att = ItExamAttempt(
                id=100,
                user_id=10,
                mode="choice",
                title="学生甲答卷",
                status="submitted",
                total_score=2,
                earned_score=2,
                questions_snapshot_json=[1],
                answers_json={"submitted_answers": {"1": "A"}, "graded_items": {}},
            )
            db.add(att)
            await db.commit()

            with pytest.raises(HTTPException) as err_teacher:
                await exam_ep.get_exam_attempt_detail(
                    attempt_id=100,
                    db=db,
                    current_user={"id": 20, "role_code": "teacher"},
                )
            assert err_teacher.value.status_code in (403, 404)

            detail_admin = await exam_ep.get_exam_attempt_detail(
                attempt_id=100,
                db=db,
                current_user={"id": 30, "role_code": "admin"},
            )
            assert detail_admin["attempt_id"] == 100
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_analytics_returns_all_301_rows_and_separates_same_class_across_study_years():
    """验证学情服务端分页、分批 Excel 导出不截断 301 条，且空学年同名班级不会混入其他学年"""
    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            db.add(User(id=1, username="s2025", role_code="student", full_name="甲", class_name="高一1班", study_year="2025", is_active=True))
            db.add(User(id=2, username="s2026", role_code="student", full_name="乙", class_name="高一1班", study_year="2026", is_active=True))
            db.add(User(id=3, username="s_unset", role_code="student", full_name="丙", class_name="高一1班", study_year=None, is_active=True))
            base_t = datetime(2026, 11, 1, 8, 0, tzinfo=timezone.utc)
            for idx in range(301):
                uid = 1 if idx < 149 else (2 if idx < 299 else 3)
                db.add(
                    ItExamAttempt(
                        user_id=uid,
                        mode="mock_random",
                        title=f"模考#{idx + 1}",
                        status="submitted",
                        total_score=100,
                        earned_score=80,
                        duration_seconds=600,
                        questions_snapshot_json=[],
                        answers_json={},
                        submitted_at=base_t + timedelta(minutes=idx),
                    )
                )
            await db.commit()

            page1 = await exam_service.get_admin_analytics(db, page=1, page_size=20)
            assert page1["summary"]["total_submissions"] == 301
            assert page1["total_records"] == 301
            assert len(page1["student_records"]) == 20
            page16 = await exam_service.get_admin_analytics(db, page=16, page_size=20)
            assert len(page16["student_records"]) == 1

            _, xls_bytes = await exam_service.export_admin_analytics_excel(db)
            wb = openpyxl.load_workbook(io.BytesIO(xls_bytes))
            assert wb["学生成绩单"].max_row == 302  # 1 表头 + 301 数据行

            only_2026 = await exam_service.get_admin_analytics(db, class_name="高一1班", study_year="2026")
            assert only_2026["summary"]["total_submissions"] == 150
            assert len(only_2026["student_records"]) == 150
            assert all(r["study_year"] == "2026" for r in only_2026["student_records"])

            only_unset = await exam_service.get_admin_analytics(db, class_name="高一1班", study_year="__UNSET__")
            assert only_unset["summary"]["total_submissions"] == 2
            assert len(only_unset["student_records"]) == 2
            assert all(r["study_year"] == "" and r["full_name"] == "丙" for r in only_unset["student_records"])
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_office_edit_preserves_rubric_baseline_and_resync_preserves_manual_equivalents():
    """验证编辑 Office 题标题保留初始评分基线，强制重同步种子保留人工沉淀的等价答案"""
    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            q_xls = ItExamQuestion(
                section_type="operation",
                question_type="op_excel",
                content_hash="xls_keep_base",
                title="原标题",
                score=10,
                stem_md="Excel 题干",
                answer_json={},
                grading_rubric_json={
                    "initial_sha256": "abc123baseline",
                    "initial_sheets": ["Sheet1"],
                    "initial_snapshot": {"rows_digest": "deadbeef"},
                    "steps": [{"index": 1, "score": 10, "desc": "排序", "checks": ["sort"]}],
                },
                is_active=True,
            )
            q_py = ItExamQuestion(
                section_type="operation",
                question_type="op_python",
                content_hash="py_keep_equiv",
                title="Python 题",
                score=10,
                stem_md="Python 题干",
                code_template="x = ①",
                answer_json={"blanks": [{"index": 1, "label": "①", "score": 10, "answers": ["m + 20"]}]},
                is_active=True,
            )
            q_comp = ItExamQuestion(
                section_type="comprehensive",
                question_type="composite",
                content_hash="comp_keep_equiv",
                title="综合题",
                score=10,
                stem_md="材料",
                options_json=[{"sub_number": 1, "type": "fill", "score": 10, "stem": "空1", "answer": ["局域网"]}],
                answer_json={},
                is_active=True,
            )
            db.add_all([q_xls, q_py, q_comp])
            await db.commit()

            # 1. 后台仅修改 Office 题标题（grading_rubric_json 传 None 或仅传 steps），初始基线必须完整保留
            await exam_service.upsert_admin_question(
                db,
                QuestionCreateOrUpdate(
                    section_type="operation",
                    question_type="op_excel",
                    title="新标题",
                    score=10,
                    stem_md="Excel 题干",
                    answer_json={},
                    grading_rubric_json={"steps": [{"index": 1, "score": 10, "desc": "排序", "checks": ["sort"]}]},
                ),
                question_id=q_xls.id,
            )
            await db.refresh(q_xls)
            assert q_xls.title == "新标题"
            assert q_xls.grading_rubric_json["initial_sha256"] == "abc123baseline"
            assert q_xls.grading_rubric_json["initial_snapshot"]["rows_digest"] == "deadbeef"

            # 2. 沉淀人工等价答案后执行 force_resync，等价答案必须保留不被覆盖
            await exam_service.append_accepted_answer(
                db, q_py.id, AcceptAnswerRequest(answer_text="m - (-20)", blank_index=1)
            )
            await exam_service.append_accepted_answer(
                db, q_comp.id, AcceptAnswerRequest(answer_text="校园局域网", sub_number=1, blank_index=1)
            )
            seed_items = [
                {
                    "section_type": "operation",
                    "question_type": "op_python",
                    "content_hash": "py_keep_equiv",
                    "title": "Python 题（种子更新）",
                    "score": 10,
                    "stem_md": "Python 题干",
                    "code_template": "x = ①",
                    "answer_json": {"blanks": [{"index": 1, "label": "①", "score": 10, "answers": ["m + 20"]}]},
                },
                {
                    "section_type": "comprehensive",
                    "question_type": "composite",
                    "content_hash": "comp_keep_equiv",
                    "title": "综合题（种子更新）",
                    "score": 10,
                    "stem_md": "材料",
                    "options_json": [{"sub_number": 1, "type": "fill", "score": 10, "stem": "空1", "answer": ["局域网"]}],
                    "answer_json": {},
                },
            ]
            await _sync_questions(db, seed_items, force_resync=True)
            await db.commit()
            await db.refresh(q_py)
            await db.refresh(q_comp)
            assert "m - (-20)" in q_py.answer_json["blanks"][0]["answers"]
            assert "校园局域网" in q_comp.options_json[0]["answer"][0]
    finally:
        await engine.dispose()


def test_build_it_exam_seed_does_not_guess_answer_a_or_borrow_assets_and_classifies_tags():
    """验证导入脚本缺答案不猜 A、不跨卷借素材，且 401-427 选择题按内容正确归类"""
    script_path = Path(__file__).resolve().parents[2] / "scripts" / "build_it_exam_seed.py"
    src = script_path.read_text(encoding="utf-8")
    assert 'fallback_xls = dir_400 / "417"' not in src
    assert "fallback_acc = OBSIDIAN_BASE" not in src
    assert 'ans_map.get(qnum, "A")' not in src

    spec = importlib.util.spec_from_file_location("build_it_exam_seed_mod", script_path)
    mod = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(mod)

    missing_q = mod.build_400_choice_question_obj(
        "401", 5, "ch_test_1", "数据库主键题", "在 Access 数据库中，关于主键和数据表字段的说法正确的是", [], {}
    )
    assert missing_q["answer_json"]["answer"] == ""
    assert missing_q["answer_json"]["needs_review"] is True
    assert "待核对" in missing_q["analysis_md"]
    assert missing_q["knowledge_tag"] == "8. 数据库基础"

    ai_tag = mod.classify_choice_knowledge_tag("以下属于人工智能人脸识别与深度学习应用的是", [])
    sec_tag = mod.classify_choice_knowledge_tag("安装防火墙和加密传输主要保障信息安全防止木马病毒", [])
    enc_tag = mod.classify_choice_knowledge_tag("一幅分辨率为1024*768的24位真彩色位图图像，其二进制编码大小约为", [])
    comp_tag = mod.classify_choice_knowledge_tag("冯·诺依曼计算机硬件系统中CPU包含运算器和控制器", [])
    assert ai_tag == "4. 人工智能"
    assert sec_tag == "3. 信息系统 · 信息安全管理"
    assert enc_tag == "7. 数据与信息"
    assert comp_tag == "6. 计算机基础"


@pytest.mark.asyncio
async def test_seed_sync_keeps_needs_review_and_assetless_questions_inactive_and_prunes_stale_papers():
    """验证入库同步对「待核对」缺答案题和缺素材操作题默认置为未启用，并在强制重同步时清理失效套卷"""
    from sqlalchemy import select
    from app.models.it.exam import ItExamPaper
    from app.services.it_exam.seed_sync import _sync_papers, _sync_questions

    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            db.add(
                ItExamPaper(
                    code="404",
                    title="2025年真题套卷 404（旧失效卷）",
                    year_label="2025",
                    duration_minutes=45,
                    total_score=100,
                    question_ids_json=[],
                )
            )
            await db.commit()

            seed_qs = [
                {
                    "content_hash": "ok_choice_hash",
                    "section_type": "choice",
                    "question_type": "single",
                    "title": "正常选择题",
                    "stem_md": "正常题干",
                    "score": 2,
                    "answer_json": {"answer": "B"},
                },
                {
                    "content_hash": "review_choice_hash",
                    "section_type": "choice",
                    "question_type": "single",
                    "title": "待核对选择题",
                    "stem_md": "缺答案题干",
                    "score": 2,
                    "answer_json": {"answer": "", "needs_review": True},
                },
                {
                    "content_hash": "assetless_excel_hash",
                    "section_type": "operation",
                    "question_type": "op_excel",
                    "title": "缺素材 Excel 题",
                    "stem_md": "缺素材题干",
                    "score": 10,
                    "answer_json": {},
                },
            ]
            added, _ = await _sync_questions(db, seed_qs, force_resync=False)
            assert added == 3
            await db.flush()

            by_hash = {q.content_hash: q for q in (await db.scalars(select(ItExamQuestion))).all()}
            assert by_hash["ok_choice_hash"].is_active is True
            assert by_hash["review_choice_hash"].is_active is False
            assert by_hash["assetless_excel_hash"].is_active is False

            # 强制重同步后仍保持待核对题未启用，且移除已不在种子中的失效套卷 404
            by_hash["review_choice_hash"].is_active = True
            await _sync_questions(db, seed_qs, force_resync=True)
            await _sync_papers(
                db,
                [{"code": "401", "title": "401", "year_label": "2025", "question_hashes": ["ok_choice_hash"]}],
                force_resync=True,
            )
            await db.commit()

            refreshed = {q.content_hash: q for q in (await db.scalars(select(ItExamQuestion))).all()}
            assert refreshed["review_choice_hash"].is_active is False
            papers = (await db.scalars(select(ItExamPaper))).all()
            assert [p.code for p in papers] == ["401"]
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_force_resync_preserves_manual_disable_and_rubric_and_delete_blocks_paper():
    """复现并验证：强制重同步不重新启用人工停用题、不覆盖人工评分规则；删掉套卷母题后固定卷禁止开考"""
    from fastapi import HTTPException
    from sqlalchemy import select
    from app.models.it.exam import ItExamPaper
    from app.schemas.it.exam import DrawPracticeRequest
    from app.services.it_exam.seed_sync import _sync_papers, _sync_questions

    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            db.add(
                User(
                    id=501,
                    username="stu_paper_guard",
                    hashed_password="x",
                    role_code="student",
                    full_name="赵六",
                    is_active=True,
                )
            )
            seed_qs = [
                {
                    "content_hash": "keep_manual_q1",
                    "section_type": "choice",
                    "question_type": "single",
                    "title": "选择母题1",
                    "stem_md": "题干1",
                    "score": 2,
                    "options_json": [{"label": "A", "text": "A"}, {"label": "B", "text": "B"}],
                    "answer_json": {"answer": "A"},
                    "grading_rubric_json": {"steps": [{"index": 1, "score": 2, "desc": "种子默认规则"}]},
                },
                {
                    "content_hash": "keep_manual_q2",
                    "section_type": "choice",
                    "question_type": "single",
                    "title": "选择母题2",
                    "stem_md": "题干2",
                    "score": 2,
                    "options_json": [{"label": "A", "text": "A"}, {"label": "B", "text": "B"}],
                    "answer_json": {"answer": "B"},
                },
            ]
            await _sync_questions(db, seed_qs, force_resync=False)
            await db.flush()
            await _sync_papers(
                db,
                [
                    {
                        "code": "501-TEST",
                        "title": "501 完整性测试卷",
                        "year_label": "2026",
                        "duration_minutes": 45,
                        "total_score": 4,
                        "question_hashes": ["keep_manual_q1", "keep_manual_q2"],
                    }
                ],
                force_resync=False,
            )
            await db.commit()

            q1 = await db.scalar(select(ItExamQuestion).where(ItExamQuestion.content_hash == "keep_manual_q1"))
            q2 = await db.scalar(select(ItExamQuestion).where(ItExamQuestion.content_hash == "keep_manual_q2"))
            assert q1 is not None and q2 is not None

            # 1. 手工停用 q1 并修改其评分规则，再执行强制重同步 -> 必须保持停用且保留人工评分规则
            q1.is_active = False
            q1.grading_rubric_json = {"steps": [{"index": 1, "score": 2, "desc": "人工教研确认规则"}]}
            await db.commit()

            await _sync_questions(db, seed_qs, force_resync=True)
            await db.commit()
            await db.refresh(q1)
            assert q1.is_active is False
            assert q1.grading_rubric_json["steps"][0]["desc"] == "人工教研确认规则"

            # 2. 重新启用 q1 后，删除 q2 -> 501-TEST 卷不得静默缩水并必须禁止开考
            q1.is_active = True
            await db.commit()
            del_res = await exam_service.delete_admin_question(db, q2.id)
            assert del_res["deleted"] is True
            assert "501-TEST" in del_res["affected_paper_codes"]

            paper = await db.scalar(select(ItExamPaper).where(ItExamPaper.code == "501-TEST"))
            assert paper is not None and len(paper.question_ids_json) == 2
            with pytest.raises(HTTPException) as start_exc:
                await exam_service.draw_practice_or_exam(
                    db, 501, DrawPracticeRequest(mode="mock_paper", paper_code="501-TEST")
                )
            assert start_exc.value.status_code == 400
            assert "暂不可开考" in start_exc.value.detail

            # 3. 即便卷面仅留 1 题 ID 但与 paper.total_score=4 不一致，也必须拒绝开考
            paper.question_ids_json = [q1.id]
            await db.commit()
            with pytest.raises(HTTPException) as score_exc:
                await exam_service.draw_practice_or_exam(
                    db, 501, DrawPracticeRequest(mode="mock_paper", paper_code="501-TEST")
                )
            assert score_exc.value.status_code == 400
            assert "总分" in score_exc.value.detail
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_force_resync_preserves_teacher_choice_answer_score_and_manual_disable_across_incomplete_cycle():
    """复现并验证：教师修改单选答案 B 与分值 4 分重同步后仍得 4/4；人工停用经缺答案再补全重同步仍保持停用"""
    from sqlalchemy import select
    from app.services.it_exam.grading import grade_choice_question
    from app.services.it_exam.seed_sync import _sync_questions

    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            base_seed = [
                {
                    "content_hash": "teacher_choice_override",
                    "section_type": "choice",
                    "question_type": "single",
                    "title": "教师修订单选题",
                    "stem_md": "原始题干",
                    "score": 2,
                    "options_json": [{"label": "A", "text": "A"}, {"label": "B", "text": "B"}],
                    "answer_json": {"answer": "A"},
                },
                {
                    "content_hash": "manual_disable_cycle_api",
                    "section_type": "choice",
                    "question_type": "single",
                    "title": "人工停用题（后台接口）",
                    "stem_md": "停用题干1",
                    "score": 2,
                    "answer_json": {"answer": "A"},
                },
                {
                    "content_hash": "manual_disable_cycle_orm",
                    "section_type": "choice",
                    "question_type": "single",
                    "title": "人工停用题（直接落库）",
                    "stem_md": "停用题干2",
                    "score": 2,
                    "answer_json": {"answer": "A"},
                },
                {
                    "content_hash": "seed_incomplete_then_fixed",
                    "section_type": "choice",
                    "question_type": "single",
                    "title": "种子缺答案后补全题",
                    "stem_md": "待补全题干",
                    "score": 2,
                    "answer_json": {"answer": "", "needs_review": True},
                },
            ]
            await _sync_questions(db, base_seed, force_resync=False)
            await db.commit()

            by_h = {q.content_hash: q for q in (await db.scalars(select(ItExamQuestion))).all()}
            q_edit = by_h["teacher_choice_override"]
            q_dis_api = by_h["manual_disable_cycle_api"]
            q_dis_orm = by_h["manual_disable_cycle_orm"]
            q_seed_inc = by_h["seed_incomplete_then_fixed"]
            assert q_seed_inc.is_active is False

            # 1. 教师把单选题改为答案 B、分值 4 分
            updated = await exam_service.upsert_admin_question(
                db,
                QuestionCreateOrUpdate(
                    section_type="choice",
                    question_type="single",
                    title="教师修订单选题",
                    score=4,
                    stem_md="原始题干",
                    options_json=[{"label": "A", "text": "A"}, {"label": "B", "text": "B"}],
                    answer_json={"answer": "B"},
                    is_active=True,
                ),
                question_id=q_edit.id,
            )
            assert updated["item"]["grading_rubric_json"] is None
            await db.refresh(q_edit)
            before_grade = grade_choice_question(q_edit, "B")
            assert before_grade["earned_score"] == 4 and before_grade["max_score"] == 4

            # 2. 正式后台停用须记录来源；直接落库只用于模拟不带来源标记的历史记录。
            await exam_service.upsert_admin_question(
                db,
                QuestionCreateOrUpdate(
                    section_type="choice",
                    question_type="single",
                    title="人工停用题（后台接口）",
                    score=2,
                    stem_md="停用题干1",
                    answer_json={"answer": "A"},
                    is_active=False,
                ),
                question_id=q_dis_api.id,
            )
            q_dis_orm.grading_rubric_json = None
            q_dis_orm.is_active = False
            await db.commit()

            # 3. 第一轮强制重同步：两道人工停用题暂时缺答案；同时传入单选题的旧种子 A/2 分
            incomplete_seed = [
                dict(base_seed[0]),
                {**base_seed[1], "answer_json": {"answer": "", "needs_review": True}},
                {**base_seed[2], "answer_json": {"answer": "", "needs_review": True}},
                dict(base_seed[3]),
            ]
            await _sync_questions(db, incomplete_seed, force_resync=True)
            await db.commit()

            # 4. 第二轮强制重同步：补全全部答案
            completed_seed = [
                dict(base_seed[0]),
                dict(base_seed[1]),
                dict(base_seed[2]),
                {**base_seed[3], "answer_json": {"answer": "D"}},
            ]
            await _sync_questions(db, completed_seed, force_resync=True)
            await db.commit()

            for obj in (q_edit, q_dis_api, q_dis_orm, q_seed_inc):
                await db.refresh(obj)

            # 教师改的 B / 4 分必须保留，学生答 B 仍得 4/4
            assert q_edit.score == 4
            assert q_edit.answer_json["answer"] == "B"
            after_grade = grade_choice_question(q_edit, "B")
            assert after_grade["earned_score"] == 4 and after_grade["max_score"] == 4

            # 人工停用的两道题经“缺答案 -> 补全”两轮重同步仍必须保持停用
            assert q_dis_api.is_active is False
            assert q_dis_orm.is_active is False

            # 原本仅因种子缺答案未启用的题，补全后正常自动启用
            assert q_seed_inc.is_active is True
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_c6_legacy_comp_options_accepts_seed_synonyms_and_preserves_teacher_edits():
    """C6 回归：无 _seed_meta 的旧综合题若填空答案是新种子同义词子集则接受新种子，若教师改答案或元信息则保留"""
    from sqlalchemy import select
    from app.services.it_exam.seed_sync import _extract_seed_meta

    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            base_subs = [
                {
                    "sub_number": 1,
                    "type": "single",
                    "score": 4,
                    "stem": "子题1单选",
                    "options": [{"label": "A", "text": "选项甲"}, {"label": "B", "text": "选项乙"}],
                    "answer": "A",
                },
                {"sub_number": 2, "type": "fill", "score": 4, "stem": "子题2填空", "options": [], "answer": ["局域网"]},
                {"sub_number": 3, "type": "judge", "score": 2, "stem": "子题3判断", "options": [], "answer": False},
            ]
            seed_subs_v1 = [
                base_subs[0],
                {**base_subs[1], "answer": ["局域网、LAN"]},
                base_subs[2],
            ]
            seed_subs_v2 = [
                base_subs[0],
                {**base_subs[1], "answer": ["局域网、LAN、本地网"]},
                base_subs[2],
            ]

            q_subset = ItExamQuestion(
                section_type="comprehensive",
                question_type="composite",
                content_hash="c6_subset",
                title="C6子集题",
                score=10,
                stem_md="材料",
                options_json=base_subs,
                answer_json={},
                grading_rubric_json=None,
                is_active=True,
            )
            q_custom_ans = ItExamQuestion(
                section_type="comprehensive",
                question_type="composite",
                content_hash="c6_custom_ans",
                title="C6改答案题",
                score=10,
                stem_md="材料",
                options_json=[base_subs[0], {**base_subs[1], "answer": ["局域网、校本专网"]}, base_subs[2]],
                answer_json={},
                grading_rubric_json=None,
                is_active=True,
            )
            q_meta_edit = ItExamQuestion(
                section_type="comprehensive",
                question_type="composite",
                content_hash="c6_meta_edit",
                title="C6改元信息题",
                score=10,
                stem_md="材料",
                options_json=[{**base_subs[0], "score": 6, "stem": "教师修订子题干"}, base_subs[1], base_subs[2]],
                answer_json={},
                grading_rubric_json=None,
                is_active=True,
            )
            q_nonfill_edit = ItExamQuestion(
                section_type="comprehensive",
                question_type="composite",
                content_hash="c6_nonfill_edit",
                title="C6改非填空题",
                score=10,
                stem_md="材料",
                options_json=[{**base_subs[0], "answer": "B"}, base_subs[1], base_subs[2]],
                answer_json={},
                grading_rubric_json=None,
                is_active=True,
            )
            db.add_all([q_subset, q_custom_ans, q_meta_edit, q_nonfill_edit])
            await db.commit()

            def _make_seed(subs):
                return [
                    {
                        "section_type": "comprehensive",
                        "question_type": "composite",
                        "content_hash": h,
                        "title": t,
                        "score": 10,
                        "stem_md": "材料",
                        "options_json": subs,
                        "answer_json": {},
                    }
                    for h, t in [
                        ("c6_subset", "C6子集题"),
                        ("c6_custom_ans", "C6改答案题"),
                        ("c6_meta_edit", "C6改元信息题"),
                        ("c6_nonfill_edit", "C6改非填空题"),
                    ]
                ]

            await _sync_questions(db, _make_seed(seed_subs_v1), force_resync=True)
            await db.commit()
            for obj in (q_subset, q_custom_ans, q_meta_edit, q_nonfill_edit):
                await db.refresh(obj)

            assert q_subset.options_json[1]["answer"] == ["局域网、LAN"]
            assert "options_json" not in (_extract_seed_meta(q_subset.grading_rubric_json).get("manual_fields") or [])
            assert q_custom_ans.options_json[1]["answer"] == ["局域网、校本专网"]
            assert "options_json" in (_extract_seed_meta(q_custom_ans.grading_rubric_json).get("manual_fields") or [])
            assert q_meta_edit.options_json[0]["stem"] == "教师修订子题干"
            assert q_meta_edit.options_json[0]["score"] == 6
            assert q_nonfill_edit.options_json[0]["answer"] == "B"

            # 第二轮重同步：子集题仍应继续接收新种子同义词
            await _sync_questions(db, _make_seed(seed_subs_v2), force_resync=True)
            await db.commit()
            await db.refresh(q_subset)
            assert q_subset.options_json[1]["answer"] == ["局域网、LAN、本地网"]
            assert (await db.scalar(select(ItExamQuestion).where(ItExamQuestion.content_hash == "c6_custom_ans"))).options_json[1]["answer"] == ["局域网、校本专网"]
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_c7_whitelist_append_merges_across_two_resyncs_and_upsert_semantics():
    """C7 回归：append_accepted_answer 走 whitelist_fields，跨两轮 resync 取并集；仅改题干不锁白名单，显式改答案则转 manual_fields"""
    from sqlalchemy import select
    from app.services.it_exam.seed_sync import _extract_seed_meta

    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            seed_v1 = [
                {
                    "section_type": "operation",
                    "question_type": "op_python",
                    "content_hash": "c7_py_wl",
                    "title": "C7 Python题",
                    "score": 10,
                    "stem_md": "原始Python题干",
                    "code_template": "x = ①",
                    "answer_json": {"blanks": [{"index": 1, "label": "①", "score": 10, "answers": ["m + 20"]}]},
                },
                {
                    "section_type": "comprehensive",
                    "question_type": "composite",
                    "content_hash": "c7_comp_wl",
                    "title": "C7 综合题",
                    "score": 10,
                    "stem_md": "原始综合材料",
                    "options_json": [{"sub_number": 1, "type": "fill", "score": 10, "stem": "空1", "answer": ["局域网"]}],
                    "answer_json": {},
                },
            ]
            await _sync_questions(db, seed_v1, force_resync=False)
            await db.commit()
            q_py = await db.scalar(select(ItExamQuestion).where(ItExamQuestion.content_hash == "c7_py_wl"))
            q_comp = await db.scalar(select(ItExamQuestion).where(ItExamQuestion.content_hash == "c7_comp_wl"))
            assert q_py is not None and q_comp is not None
            v1_py_hash = _extract_seed_meta(q_py.grading_rubric_json)["seed_hashes"]["answer_json"]
            v1_comp_hash = _extract_seed_meta(q_comp.grading_rubric_json)["seed_hashes"]["options_json"]

            await exam_service.append_accepted_answer(db, q_py.id, AcceptAnswerRequest(answer_text="m - (-20)", blank_index=1))
            await exam_service.append_accepted_answer(db, q_comp.id, AcceptAnswerRequest(answer_text="校园局域网", sub_number=1, blank_index=1))
            await db.refresh(q_py)
            await db.refresh(q_comp)
            py_meta = _extract_seed_meta(q_py.grading_rubric_json)
            comp_meta = _extract_seed_meta(q_comp.grading_rubric_json)
            assert py_meta.get("whitelist_fields") == ["answer_json"]
            assert "answer_json" not in (py_meta.get("manual_fields") or [])
            assert py_meta["seed_hashes"]["answer_json"] == v1_py_hash
            assert comp_meta.get("whitelist_fields") == ["options_json"]
            assert "options_json" not in (comp_meta.get("manual_fields") or [])
            assert comp_meta["seed_hashes"]["options_json"] == v1_comp_hash

            # 教师通过 upsert 仅修改 stem_md，不改动已有白名单答案 -> 不得移入 manual_fields
            await exam_service.upsert_admin_question(
                db,
                QuestionCreateOrUpdate(
                    section_type="operation",
                    question_type="op_python",
                    title="C7 Python题",
                    score=10,
                    stem_md="教师修订Python题干",
                    code_template="x = ①",
                    answer_json=q_py.answer_json,
                ),
                question_id=q_py.id,
            )
            await exam_service.upsert_admin_question(
                db,
                QuestionCreateOrUpdate(
                    section_type="comprehensive",
                    question_type="composite",
                    title="C7 综合题",
                    score=10,
                    stem_md="教师修订综合材料",
                    options_json=q_comp.options_json,
                    answer_json={},
                ),
                question_id=q_comp.id,
            )
            await db.refresh(q_py)
            await db.refresh(q_comp)
            assert _extract_seed_meta(q_py.grading_rubric_json).get("whitelist_fields") == ["answer_json"]
            assert "answer_json" not in (_extract_seed_meta(q_py.grading_rubric_json).get("manual_fields") or [])
            assert _extract_seed_meta(q_comp.grading_rubric_json).get("whitelist_fields") == ["options_json"]
            assert "options_json" not in (_extract_seed_meta(q_comp.grading_rubric_json).get("manual_fields") or [])

            # Resync #1: 种子新增第一批同义词 + 新题干
            seed_v2 = [
                {
                    **seed_v1[0],
                    "stem_md": "种子V2题干",
                    "answer_json": {"blanks": [{"index": 1, "label": "①", "score": 10, "answers": ["m + 20", "20 + m"]}]},
                },
                {
                    **seed_v1[1],
                    "stem_md": "种子V2材料",
                    "options_json": [{"sub_number": 1, "type": "fill", "score": 10, "stem": "空1", "answer": ["局域网、LAN"]}],
                },
            ]
            await _sync_questions(db, seed_v2, force_resync=True)
            await db.commit()
            await db.refresh(q_py)
            await db.refresh(q_comp)
            assert q_py.stem_md == "教师修订Python题干"
            assert set(q_py.answer_json["blanks"][0]["answers"]) == {"m + 20", "20 + m", "m - (-20)"}
            assert q_comp.stem_md == "教师修订综合材料"
            assert q_comp.options_json[0]["answer"] == ["局域网、LAN、校园局域网"]
            assert _extract_seed_meta(q_py.grading_rubric_json).get("whitelist_fields") == ["answer_json"]
            assert _extract_seed_meta(q_py.grading_rubric_json)["seed_hashes"]["answer_json"] != v1_py_hash

            # Resync #2: 种子继续新增第二批同义词，仍需同时保留教师白名单与两批种子同义词
            seed_v3 = [
                {
                    **seed_v2[0],
                    "answer_json": {"blanks": [{"index": 1, "label": "①", "score": 10, "answers": ["m + 20", "20 + m", "int(m) + 20"]}]},
                },
                {
                    **seed_v2[1],
                    "options_json": [{"sub_number": 1, "type": "fill", "score": 10, "stem": "空1", "answer": ["局域网、LAN、本地网"]}],
                },
            ]
            await _sync_questions(db, seed_v3, force_resync=True)
            await db.commit()
            await db.refresh(q_py)
            await db.refresh(q_comp)
            assert set(q_py.answer_json["blanks"][0]["answers"]) == {"m + 20", "20 + m", "int(m) + 20", "m - (-20)"}
            assert q_comp.options_json[0]["answer"] == ["局域网、LAN、本地网、校园局域网"]
            assert _extract_seed_meta(q_py.grading_rubric_json).get("whitelist_fields") == ["answer_json"]
            assert _extract_seed_meta(q_comp.grading_rubric_json).get("whitelist_fields") == ["options_json"]

            # 教师通过 upsert 显式覆盖答案 -> 转入 manual_fields 并移出 whitelist_fields，后续 resync 不再混入新种子
            await exam_service.upsert_admin_question(
                db,
                QuestionCreateOrUpdate(
                    section_type="operation",
                    question_type="op_python",
                    title="C7 Python题",
                    score=10,
                    stem_md="教师修订Python题干",
                    code_template="x = ①",
                    answer_json={"blanks": [{"index": 1, "label": "①", "score": 10, "answers": ["strict_only"]}]},
                ),
                question_id=q_py.id,
            )
            await exam_service.upsert_admin_question(
                db,
                QuestionCreateOrUpdate(
                    section_type="comprehensive",
                    question_type="composite",
                    title="C7 综合题",
                    score=10,
                    stem_md="教师修订综合材料",
                    options_json=[{"sub_number": 1, "type": "fill", "score": 10, "stem": "空1", "answer": ["教研限定答案"]}],
                    answer_json={},
                ),
                question_id=q_comp.id,
            )
            await db.refresh(q_py)
            await db.refresh(q_comp)
            assert "answer_json" in _extract_seed_meta(q_py.grading_rubric_json).get("manual_fields", [])
            assert "whitelist_fields" not in _extract_seed_meta(q_py.grading_rubric_json)
            assert "options_json" in _extract_seed_meta(q_comp.grading_rubric_json).get("manual_fields", [])
            assert "whitelist_fields" not in _extract_seed_meta(q_comp.grading_rubric_json)

            seed_v4 = [
                {
                    **seed_v3[0],
                    "answer_json": {"blanks": [{"index": 1, "label": "①", "score": 10, "answers": ["m + 20", "v4_seed"]}]},
                },
                {
                    **seed_v3[1],
                    "options_json": [{"sub_number": 1, "type": "fill", "score": 10, "stem": "空1", "answer": ["局域网、v4种子"]}],
                },
            ]
            await _sync_questions(db, seed_v4, force_resync=True)
            await db.commit()
            await db.refresh(q_py)
            await db.refresh(q_comp)
            assert q_py.answer_json["blanks"][0]["answers"] == ["strict_only"]
            assert q_comp.options_json[0]["answer"] == ["教研限定答案"]
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_c8_legacy_incomplete_comprehensive_auto_reenables_on_seed_completion():
    """C8 回归：旧版无 needs_review 标记但子题答案为空的停用综合题在种子补全后自动启用；完整含 False 判断题的人工停用题保持停用"""
    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            q_inc = ItExamQuestion(
                section_type="comprehensive",
                question_type="composite",
                content_hash="c8_comp_empty_sub",
                title="C8缺子题答案旧综合题",
                score=10,
                stem_md="材料1",
                options_json=[
                    {"sub_number": 1, "type": "single", "score": 4, "stem": "子题1", "answer": "A"},
                    {"sub_number": 2, "type": "fill", "score": 6, "stem": "子题2", "answer": [""]},
                ],
                answer_json={},
                grading_rubric_json=None,
                is_active=False,
            )
            q_manual_off = ItExamQuestion(
                section_type="comprehensive",
                question_type="composite",
                content_hash="c8_comp_complete_manual_off",
                title="C8完整含False人工停用综合题",
                score=10,
                stem_md="材料2",
                options_json=[
                    {"sub_number": 1, "type": "single", "score": 4, "stem": "子题1", "answer": "A"},
                    {"sub_number": 2, "type": "judge", "score": 6, "stem": "子题2判断", "answer": False},
                ],
                answer_json={},
                grading_rubric_json=None,
                is_active=False,
            )
            db.add_all([q_inc, q_manual_off])
            await db.commit()

            seed_items = [
                {
                    "section_type": "comprehensive",
                    "question_type": "composite",
                    "content_hash": "c8_comp_empty_sub",
                    "title": "C8缺子题答案旧综合题",
                    "score": 10,
                    "stem_md": "材料1",
                    "options_json": [
                        {"sub_number": 1, "type": "single", "score": 4, "stem": "子题1", "answer": "A"},
                        {"sub_number": 2, "type": "fill", "score": 6, "stem": "子题2", "answer": ["局域网"]},
                    ],
                    "answer_json": {},
                },
                {
                    "section_type": "comprehensive",
                    "question_type": "composite",
                    "content_hash": "c8_comp_complete_manual_off",
                    "title": "C8完整含False人工停用综合题",
                    "score": 10,
                    "stem_md": "材料2",
                    "options_json": [
                        {"sub_number": 1, "type": "single", "score": 4, "stem": "子题1", "answer": "A"},
                        {"sub_number": 2, "type": "judge", "score": 6, "stem": "子题2判断", "answer": False},
                    ],
                    "answer_json": {},
                },
            ]
            await _sync_questions(db, seed_items, force_resync=True)
            await db.commit()
            await db.refresh(q_inc)
            await db.refresh(q_manual_off)

            assert q_inc.is_active is True
            assert q_inc.options_json[1]["answer"] == ["局域网"]
            assert q_manual_off.is_active is False
    finally:
        await engine.dispose()
