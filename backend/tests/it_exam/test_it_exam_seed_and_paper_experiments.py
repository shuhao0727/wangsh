"""信息技术会考 — 历史无 _seed_meta 题保留、缺答案旧题自动恢复与共享改分套卷总分同步回归实验"""

import gzip
import json
from typing import Any

import pytest
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.ext.compiler import compiles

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
    QuestionCreateOrUpdate,
    SubmitAttemptRequest,
)
from app.services.it_exam import service as exam_service
from app.services.it_exam.grading import grade_choice_question
from app.services.it_exam.seed_sync import (
    SEED_FILE,
    _extract_seed_meta,
    _sync_papers,
    _sync_questions,
    ensure_seeded,
)
from app.services.it_exam.serializers import (
    DEFAULT_ABCD_OPTIONS,
    strip_internal_rubric_meta,
    to_admin_question,
)


@compiles(JSONB, "sqlite")
def _compile_jsonb_sqlite(_type: Any, _compiler: Any, **_kw: Any) -> str:
    return "JSON"


async def _create_sqlite_session():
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
        await conn.run_sync(lambda sync_conn: [t.create(sync_conn, checkfirst=True) for t in tables])
    session_factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    return engine, session_factory


def _load_real_seed_payload() -> dict[str, Any]:
    with gzip.open(SEED_FILE, "rt", encoding="utf-8") as gz:
        return json.load(gz)


def _build_correct_answers_for_paper(questions: list[ItExamQuestion]) -> tuple[dict[str, Any], dict[str, dict[str, Any]]]:
    """为实卷构建完整作答映射；Office 题通过已批改缓存模拟上传满分，其余题型走真实自动阅卷。"""
    submitted: dict[str, Any] = {}
    office_cached: dict[str, dict[str, Any]] = {}
    for q in questions:
        qid = str(q.id)
        if q.question_type == "single":
            submitted[qid] = (q.answer_json or {}).get("answer", "")
        elif q.question_type == "op_python":
            blanks = (q.answer_json or {}).get("blanks") or []
            submitted[qid] = {str(b.get("index", idx + 1)): (b.get("answers") or [""])[0] for idx, b in enumerate(blanks)}
        elif q.section_type == "comprehensive":
            sub_ans: dict[str, Any] = {}
            for idx, sub in enumerate(q.options_json or [], start=1):
                sub_no = str(sub.get("sub_number", idx))
                raw_ans = sub.get("answer")
                if sub.get("type") == "fill":
                    if isinstance(raw_ans, list):
                        sub_ans[sub_no] = [str(part).split("、")[0].strip() for part in raw_ans]
                    else:
                        sub_ans[sub_no] = str(raw_ans or "").split("、")[0].strip()
                else:
                    sub_ans[sub_no] = raw_ans
            submitted[qid] = sub_ans
        elif q.question_type in ("op_excel", "op_access"):
            submitted[qid] = {"filename": q.asset_filename or "done.xlsx"}
            office_cached[qid] = {
                "question_id": q.id,
                "is_correct": True,
                "earned_score": int(q.score),
                "max_score": int(q.score),
                "correct_answer": None,
                "feedback": "操作题满分验证",
                "grading_method": "office_rule",
                "knowledge_tag": q.knowledge_tag,
            }
    return submitted, office_cached


@pytest.mark.asyncio
async def test_legacy_no_seed_meta_preserves_teacher_edits_across_consecutive_resyncs():
    """验证无 _seed_meta 的旧题在连续 force_resync 中保留教师改动的 B/4分等有效字段，同时正常补齐空缺与规范化字段"""
    payload = _load_real_seed_payload()
    target_hash = "ch_b02770bed54c6a2c32ffd14a51d25f33"
    seed_q1 = next(q for q in payload["questions"] if q["content_hash"] == target_hash)
    assert seed_q1["answer_json"]["answer"] == "D"
    assert seed_q1["score"] == 2

    seed_q2 = {
        "content_hash": "legacy_norm_and_fill_choice",
        "section_type": "choice",
        "question_type": "single",
        "title": "规范化与缺答案补齐题",
        "knowledge_tag": "1. 网络基础",
        "difficulty": 2,
        "score": 2,
        "stem_md": "关于局域网的说法正确的是（）",
        "options_json": [
            {"label": "A", "text": "覆盖范围小"},
            {"label": "B", "text": "覆盖全球"},
            {"label": "C", "text": "无需网卡"},
            {"label": "D", "text": "仅支持光纤"},
        ],
        "answer_json": {"answer": "A"},
        "analysis_md": "本题考查网络基础，标准答案为 **A**。",
    }
    seed_py_edited = {
        "content_hash": "legacy_py_teacher_fixed",
        "section_type": "operation",
        "question_type": "op_python",
        "title": "旧 Python 教师修正题",
        "score": 10,
        "stem_md": "补全代码",
        "code_template": "x = ①",
        "answer_json": {"blanks": [{"index": 1, "label": "①", "score": 10, "answers": ["m + 20"]}]},
    }
    seed_py_enriched = {
        "content_hash": "legacy_py_seed_enriched",
        "section_type": "operation",
        "question_type": "op_python",
        "title": "旧 Python 种子扩充题",
        "score": 10,
        "stem_md": "补全代码",
        "code_template": "y = ①",
        "answer_json": {"blanks": [{"index": 1, "label": "①", "score": 10, "answers": ["m + 20", "20 + m"]}]},
    }

    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            # 1. 无 _seed_meta 的旧单选：教师保存了 B、4分、自定义解析与自定义标签
            legacy_edited = ItExamQuestion(
                section_type=seed_q1["section_type"],
                question_type=seed_q1["question_type"],
                content_hash=seed_q1["content_hash"],
                title=seed_q1["title"],
                knowledge_tag="校本专题 · 无人驾驶",
                difficulty=seed_q1.get("difficulty", 2),
                score=4,
                stem_md=seed_q1["stem_md"],
                options_json=seed_q1.get("options_json"),
                answer_json={"answer": "B"},
                grading_rubric_json=None,
                analysis_md="教研组定制解析：本题按新教材选 B。",
                is_active=True,
            )
            # 2. 无 _seed_meta 的旧题：缺答案、待核对解析、占位选项、未加序号前缀的 knowledge_tag、未清洗折行题干
            legacy_incomplete = ItExamQuestion(
                section_type="choice",
                question_type="single",
                content_hash=seed_q2["content_hash"],
                title=seed_q2["title"],
                knowledge_tag="网络基础",
                difficulty=2,
                score=2,
                stem_md="关于局域网的说法\n正确的是（）",
                options_json=[dict(o) for o in DEFAULT_ABCD_OPTIONS],
                answer_json={"answer": "", "needs_review": True},
                grading_rubric_json=None,
                analysis_md="【待核对】原始卷缺少明确标准答案，请人工教研复核后补录。",
                is_active=False,
            )
            # 3. 无 _seed_meta 的旧 Python 题：分别验证教师改错保留 vs 种子纯增补等价答案
            legacy_py_fixed = ItExamQuestion(
                section_type="operation",
                question_type="op_python",
                content_hash=seed_py_edited["content_hash"],
                title=seed_py_edited["title"],
                score=10,
                stem_md=seed_py_edited["stem_md"],
                code_template=seed_py_edited["code_template"],
                answer_json={"blanks": [{"index": 1, "label": "①", "score": 10, "answers": ["m + 10"]}]},
                grading_rubric_json=None,
                is_active=True,
            )
            legacy_py_enrich = ItExamQuestion(
                section_type="operation",
                question_type="op_python",
                content_hash=seed_py_enriched["content_hash"],
                title=seed_py_enriched["title"],
                score=10,
                stem_md=seed_py_enriched["stem_md"],
                code_template=seed_py_enriched["code_template"],
                answer_json={"blanks": [{"index": 1, "label": "①", "score": 10, "answers": ["m + 20"]}]},
                grading_rubric_json=None,
                is_active=True,
            )
            db.add_all([legacy_edited, legacy_incomplete, legacy_py_fixed, legacy_py_enrich])
            await db.commit()

            # 第 1 轮强制重同步（迁移旧行并写入 _seed_meta 基线）
            await _sync_questions(db, [seed_q1, seed_q2, seed_py_edited, seed_py_enriched], force_resync=True)
            await db.commit()
            for obj in (legacy_edited, legacy_incomplete, legacy_py_fixed, legacy_py_enrich):
                await db.refresh(obj)

            # 教师改动 B / 4 分 / 自定义解析 / 自定义标签必须完整保留
            assert legacy_edited.answer_json == {"answer": "B"}
            assert legacy_edited.score == 4
            assert legacy_edited.analysis_md == "教研组定制解析：本题按新教材选 B。"
            assert legacy_edited.knowledge_tag == "校本专题 · 无人驾驶"
            assert to_admin_question(legacy_edited)["grading_rubric_json"] is None
            grade_res = grade_choice_question(legacy_edited, "B")
            assert grade_res["earned_score"] == 4 and grade_res["max_score"] == 4

            meta1 = _extract_seed_meta(legacy_edited.grading_rubric_json)
            assert set(meta1.get("manual_fields") or []) == {"analysis_md", "answer_json", "knowledge_tag", "score"}
            assert "seed_hashes" in meta1 and "title" in meta1["seed_hashes"]

            # 未编辑但缺答案/占位/未规范化的旧题应被种子正常补齐与规范化
            assert legacy_incomplete.answer_json == {"answer": "A"}
            assert legacy_incomplete.knowledge_tag == "1. 网络基础"
            assert legacy_incomplete.stem_md == "关于局域网的说法正确的是（）"
            assert legacy_incomplete.options_json[0]["text"] == "覆盖范围小"
            assert "待核对" not in (legacy_incomplete.analysis_md or "")
            assert legacy_incomplete.is_active is True
            meta2 = _extract_seed_meta(legacy_incomplete.grading_rubric_json)
            assert not meta2.get("manual_fields")

            # Python 教师修正不被旧种子回灌；未编辑 Python 题接受种子新等价答案
            assert legacy_py_fixed.answer_json["blanks"][0]["answers"] == ["m + 10"]
            assert set(legacy_py_enrich.answer_json["blanks"][0]["answers"]) == {"m + 20", "20 + m"}

            # 第 2、3 轮连续强制重同步（种子更新了未改动过的 title，答案仍是 D、2 分）
            seed_q1_v2 = {**seed_q1, "title": "无人驾驶汽车（种子修订标题）"}
            for _ in range(2):
                await _sync_questions(db, [seed_q1_v2, seed_q2, seed_py_edited, seed_py_enriched], force_resync=True)
                await db.commit()
                await db.refresh(legacy_edited)

            assert legacy_edited.answer_json == {"answer": "B"}
            assert legacy_edited.score == 4
            assert legacy_edited.analysis_md == "教研组定制解析：本题按新教材选 B。"
            assert legacy_edited.knowledge_tag == "校本专题 · 无人驾驶"
            assert legacy_edited.title == "无人驾驶汽车（种子修订标题）"
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_legacy_migration_over_all_real_seed_questions_has_zero_false_positives():
    """验证全量 1439 道真实种子题剥离 _seed_meta 模拟旧库后，首次 force_resync 不产生任何误报 manual_fields 且全部补齐基线哈希"""
    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            await ensure_seeded(db, force_resync=False)
            all_qs = (await db.scalars(select(ItExamQuestion))).all()
            assert len(all_qs) > 1000
            for q in all_qs:
                q.grading_rubric_json = strip_internal_rubric_meta(q.grading_rubric_json)
            await db.commit()

            await ensure_seeded(db, force_resync=True)
            migrated = (await db.scalars(select(ItExamQuestion))).all()
            false_positives = [
                (q.content_hash, _extract_seed_meta(q.grading_rubric_json).get("manual_fields"))
                for q in migrated
                if _extract_seed_meta(q.grading_rubric_json).get("manual_fields")
            ]
            missing_hashes = [
                q.content_hash for q in migrated if not _extract_seed_meta(q.grading_rubric_json).get("seed_hashes")
            ]
            assert false_positives == []
            assert missing_hashes == []
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_legacy_disabled_incomplete_auto_reenables_while_legacy_complete_manual_disable_persists():
    """验证旧版缺答案/缺素材停用题补齐后自动启用，而旧版完整人工停用题（含经历缺答案再补全周期）始终保持停用"""
    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            # 1. 旧版因 needs_review 停用（无 _seed_meta）
            q_inc_review = ItExamQuestion(
                section_type="choice",
                question_type="single",
                content_hash="leg_inc_review",
                title="旧缺答案待核对题",
                score=2,
                stem_md="题干1",
                answer_json={"answer": "", "needs_review": True},
                analysis_md="【待核对】缺答案",
                grading_rubric_json=None,
                is_active=False,
            )
            # 2. 旧版缺答案（无 needs_review 键，且教师已改分 4）停用
            q_inc_empty_with_score = ItExamQuestion(
                section_type="choice",
                question_type="single",
                content_hash="leg_inc_empty_score4",
                title="旧空答案改分题",
                score=4,
                stem_md="题干2",
                answer_json={"answer": ""},
                grading_rubric_json=None,
                is_active=False,
            )
            # 3. 旧版缺素材 Excel 题停用
            q_inc_excel = ItExamQuestion(
                section_type="operation",
                question_type="op_excel",
                content_hash="leg_inc_excel",
                title="旧缺素材 Excel 题",
                score=10,
                stem_md="题干3",
                answer_json={},
                asset_blob_b64=None,
                grading_rubric_json=None,
                is_active=False,
            )
            # 4. 旧版完整题但人工停用（无 _seed_meta）
            q_complete_manual_off = ItExamQuestion(
                section_type="choice",
                question_type="single",
                content_hash="leg_complete_manual_off",
                title="旧完整人工停用题",
                score=2,
                stem_md="题干4",
                answer_json={"answer": "A"},
                grading_rubric_json=None,
                is_active=False,
            )
            # 5. 旧版缺答案停用题：后台先改了标题但未补答案 -> 种子补答案后仍应自动启用
            q_inc_edited_title = ItExamQuestion(
                section_type="choice",
                question_type="single",
                content_hash="leg_inc_title_only",
                title="旧缺答案待修标题",
                score=2,
                stem_md="题干5",
                answer_json={"answer": "", "needs_review": True},
                grading_rubric_json=None,
                is_active=False,
            )
            # 6. 旧版缺答案停用题：教师在后台亲自补全答案 B 但主动保持停用 -> 重同步后必须保持停用
            q_inc_teacher_fixed_keep_off = ItExamQuestion(
                section_type="choice",
                question_type="single",
                content_hash="leg_inc_fixed_keep_off",
                title="旧缺答案教师补全仍停用",
                score=2,
                stem_md="题干6",
                answer_json={"answer": "", "needs_review": True},
                grading_rubric_json=None,
                is_active=False,
            )
            db.add_all(
                [
                    q_inc_review,
                    q_inc_empty_with_score,
                    q_inc_excel,
                    q_complete_manual_off,
                    q_inc_edited_title,
                    q_inc_teacher_fixed_keep_off,
                ]
            )
            await db.commit()

            await exam_service.upsert_admin_question(
                db,
                QuestionCreateOrUpdate(
                    section_type="choice",
                    question_type="single",
                    title="旧缺答案已修标题",
                    score=2,
                    stem_md="题干5",
                    answer_json={"answer": "", "needs_review": True},
                    is_active=False,
                ),
                question_id=q_inc_edited_title.id,
            )
            await exam_service.upsert_admin_question(
                db,
                QuestionCreateOrUpdate(
                    section_type="choice",
                    question_type="single",
                    title="旧缺答案教师补全仍停用",
                    score=2,
                    stem_md="题干6",
                    answer_json={"answer": "B"},
                    is_active=False,
                ),
                question_id=q_inc_teacher_fixed_keep_off.id,
            )

            # 第 1 轮重同步：1/2/3/5/6 种子完整，4 暂时缺答案
            round1_seed = [
                {
                    "content_hash": "leg_inc_review",
                    "section_type": "choice",
                    "question_type": "single",
                    "title": "旧缺答案待核对题",
                    "score": 2,
                    "stem_md": "题干1",
                    "answer_json": {"answer": "C"},
                    "analysis_md": "标准答案为 **C**。",
                },
                {
                    "content_hash": "leg_inc_empty_score4",
                    "section_type": "choice",
                    "question_type": "single",
                    "title": "旧空答案改分题",
                    "score": 2,
                    "stem_md": "题干2",
                    "answer_json": {"answer": "D"},
                },
                {
                    "content_hash": "leg_inc_excel",
                    "section_type": "operation",
                    "question_type": "op_excel",
                    "title": "旧缺素材 Excel 题",
                    "score": 10,
                    "stem_md": "题干3",
                    "answer_json": {},
                    "asset_filename": "demo.xlsx",
                    "asset_blob_b64": "eJw=",
                },
                {
                    "content_hash": "leg_complete_manual_off",
                    "section_type": "choice",
                    "question_type": "single",
                    "title": "旧完整人工停用题",
                    "score": 2,
                    "stem_md": "题干4",
                    "answer_json": {"answer": "", "needs_review": True},
                },
                {
                    "content_hash": "leg_inc_title_only",
                    "section_type": "choice",
                    "question_type": "single",
                    "title": "旧缺答案待修标题",
                    "score": 2,
                    "stem_md": "题干5",
                    "answer_json": {"answer": "B"},
                },
                {
                    "content_hash": "leg_inc_fixed_keep_off",
                    "section_type": "choice",
                    "question_type": "single",
                    "title": "旧缺答案教师补全仍停用",
                    "score": 2,
                    "stem_md": "题干6",
                    "answer_json": {"answer": "A"},
                },
            ]
            await _sync_questions(db, round1_seed, force_resync=True)
            await db.commit()

            # 第 2 轮重同步：4 也恢复完整答案 A
            round2_seed = [
                {**item, "answer_json": {"answer": "A"}} if item["content_hash"] == "leg_complete_manual_off" else item
                for item in round1_seed
            ]
            await _sync_questions(db, round2_seed, force_resync=True)
            await db.commit()

            for obj in (
                q_inc_review,
                q_inc_empty_with_score,
                q_inc_excel,
                q_complete_manual_off,
                q_inc_edited_title,
                q_inc_teacher_fixed_keep_off,
            ):
                await db.refresh(obj)

            assert q_inc_review.is_active is True and q_inc_review.answer_json == {"answer": "C"}
            assert q_inc_empty_with_score.is_active is True
            assert q_inc_empty_with_score.answer_json == {"answer": "D"}
            assert q_inc_empty_with_score.score == 4
            assert q_inc_excel.is_active is True and q_inc_excel.asset_blob_b64 == "eJw="
            assert q_inc_edited_title.is_active is True
            assert q_inc_edited_title.title == "旧缺答案已修标题"
            assert q_inc_edited_title.answer_json == {"answer": "B"}

            assert q_complete_manual_off.is_active is False
            assert q_inc_teacher_fixed_keep_off.is_active is False
            assert q_inc_teacher_fixed_keep_off.answer_json == {"answer": "B"}
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_real_seed_shared_question_score_edit_keeps_all_5_papers_openable_and_submittable():
    """真实种子包实验：共享单选从 2 分改为 4 分后，引用它的 5 套卷重同步前后均可开考（102分）且交卷满分 102/102"""
    target_hash = "ch_b02770bed54c6a2c32ffd14a51d25f33"
    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            db.add(
                User(
                    id=701,
                    username="stu_real_5papers",
                    hashed_password="x",
                    role_code="student",
                    full_name="周七",
                    is_active=True,
                )
            )
            await db.commit()

            await ensure_seeded(db, force_resync=False)
            shared_q = await db.scalar(select(ItExamQuestion).where(ItExamQuestion.content_hash == target_hash))
            assert shared_q is not None and shared_q.score == 2

            all_papers = (await db.scalars(select(ItExamPaper))).all()
            ref_papers = [p for p in all_papers if shared_q.id in (p.question_ids_json or [])]
            other_papers = [p for p in all_papers if shared_q.id not in (p.question_ids_json or [])]
            assert len(ref_papers) == 5
            assert all(p.total_score == 100 for p in ref_papers)

            # 1. 管理端将该共享单选改为 4 分、答案 B
            await exam_service.upsert_admin_question(
                db,
                QuestionCreateOrUpdate(
                    section_type=shared_q.section_type,
                    question_type=shared_q.question_type,
                    title=shared_q.title,
                    knowledge_tag=shared_q.knowledge_tag,
                    difficulty=shared_q.difficulty,
                    score=4,
                    stem_md=shared_q.stem_md,
                    code_template=shared_q.code_template,
                    options_json=shared_q.options_json,
                    answer_json={"answer": "B"},
                    grading_rubric_json=None,
                    analysis_md=shared_q.analysis_md,
                    is_active=shared_q.is_active,
                ),
                question_id=shared_q.id,
            )

            # 重同步前：5 套引用卷总分立即变为 102 并全部可正常开考，未引用卷维持 100
            for p in ref_papers:
                await db.refresh(p)
                assert p.total_score == 102
                draw = await exam_service.draw_practice_or_exam(
                    db, 701, DrawPracticeRequest(mode="mock_paper", paper_code=p.code)
                )
                assert draw["total_score"] == 102
                await exam_service.discard_active_attempt(db, 701, draw["attempt_id"])
            for p in other_papers:
                await db.refresh(p)
                assert p.total_score == 100

            # 2. 强制重同步后：改分 4 与答案 B 保留，5 套卷仍均为 102 分并可开考
            await ensure_seeded(db, force_resync=True)
            await db.refresh(shared_q)
            assert shared_q.score == 4
            assert shared_q.answer_json == {"answer": "B"}

            for p in ref_papers:
                await db.refresh(p)
                assert p.total_score == 102
                draw = await exam_service.draw_practice_or_exam(
                    db, 701, DrawPracticeRequest(mode="mock_paper", paper_code=p.code)
                )
                assert draw["total_score"] == 102
                await exam_service.discard_active_attempt(db, 701, draw["attempt_id"])

            # 3. 真实开考其中一套卷并交卷，校验满分 102/102 且共享单选按 4/4 计分
            target_paper = ref_papers[0]
            draw = await exam_service.draw_practice_or_exam(
                db, 701, DrawPracticeRequest(mode="mock_paper", paper_code=target_paper.code)
            )
            attempt = await db.get(ItExamAttempt, draw["attempt_id"])
            assert attempt is not None and attempt.total_score == 102
            q_ids = [int(x) for x in (target_paper.question_ids_json or [])]
            q_map = {
                q.id: q
                for q in (await db.scalars(select(ItExamQuestion).where(ItExamQuestion.id.in_(q_ids)))).all()
            }
            ordered_qs = [q_map[qid] for qid in q_ids]
            submitted_answers, office_cached = _build_correct_answers_for_paper(ordered_qs)
            ans_json = dict(attempt.answers_json or {})
            ans_json["graded_items"] = office_cached
            attempt.answers_json = ans_json
            await db.commit()

            sub = await exam_service.submit_attempt(
                db,
                701,
                attempt.id,
                SubmitAttemptRequest(duration_seconds=600, answers=submitted_answers),
            )
            assert sub["total_score"] == 102
            assert sub["earned_score"] == 102
            edited_item = next(item for item in sub["graded_items"] if item["question_id"] == shared_q.id)
            assert edited_item["earned_score"] == 4 and edited_item["max_score"] == 4

            # 4. 将共享单选改回 2 分，5 套卷总分自动回调为 100 且仍可开考
            await exam_service.upsert_admin_question(
                db,
                QuestionCreateOrUpdate(
                    section_type=shared_q.section_type,
                    question_type=shared_q.question_type,
                    title=shared_q.title,
                    knowledge_tag=shared_q.knowledge_tag,
                    difficulty=shared_q.difficulty,
                    score=2,
                    stem_md=shared_q.stem_md,
                    code_template=shared_q.code_template,
                    options_json=shared_q.options_json,
                    answer_json={"answer": "B"},
                    grading_rubric_json=None,
                    analysis_md=shared_q.analysis_md,
                    is_active=shared_q.is_active,
                ),
                question_id=shared_q.id,
            )
            for p in ref_papers:
                await db.refresh(p)
                assert p.total_score == 100
                d_back = await exam_service.draw_practice_or_exam(
                    db, 701, DrawPracticeRequest(mode="mock_paper", paper_code=p.code)
                )
                assert d_back["total_score"] == 100
                await exam_service.discard_active_attempt(db, 701, d_back["attempt_id"])
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_broken_paper_invariants_still_block_mock_paper_opening():
    """不变量回归：停用、删除母题、手工缩水 question_ids_json 或种子缺失题哈希时，固定卷仍必须拒绝开考（400）"""
    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            db.add(
                User(
                    id=702,
                    username="stu_broken_guard",
                    hashed_password="x",
                    role_code="student",
                    full_name="吴八",
                    is_active=True,
                )
            )
            seed_qs = [
                {
                    "content_hash": "inv_q1",
                    "section_type": "choice",
                    "question_type": "single",
                    "title": "不变量题1",
                    "stem_md": "题干1",
                    "score": 2,
                    "answer_json": {"answer": "A"},
                },
                {
                    "content_hash": "inv_q2",
                    "section_type": "choice",
                    "question_type": "single",
                    "title": "不变量题2",
                    "stem_md": "题干2",
                    "score": 2,
                    "answer_json": {"answer": "B"},
                },
            ]
            await _sync_questions(db, seed_qs, force_resync=False)
            await db.flush()
            await _sync_papers(
                db,
                [
                    {
                        "code": "INV-OK",
                        "title": "完整测试卷",
                        "year_label": "2026",
                        "duration_minutes": 45,
                        "total_score": 4,
                        "question_hashes": ["inv_q1", "inv_q2"],
                    },
                    {
                        "code": "INV-MISSING-HASH",
                        "title": "种子缺哈希测试卷",
                        "year_label": "2026",
                        "duration_minutes": 45,
                        "total_score": 6,
                        "question_hashes": ["inv_q1", "inv_q2", "nonexistent_hash"],
                    },
                ],
                force_resync=False,
            )
            await db.commit()

            q1 = await db.scalar(select(ItExamQuestion).where(ItExamQuestion.content_hash == "inv_q1"))
            q2 = await db.scalar(select(ItExamQuestion).where(ItExamQuestion.content_hash == "inv_q2"))
            assert q1 is not None and q2 is not None

            # 1. 种子套卷若包含库中不存在的哈希，total_score 必须保持声明值 6（不得缩水为 4），开考必须 400
            p_missing = await db.scalar(select(ItExamPaper).where(ItExamPaper.code == "INV-MISSING-HASH"))
            assert p_missing is not None and p_missing.total_score == 6
            with pytest.raises(HTTPException) as exc_missing:
                await exam_service.draw_practice_or_exam(
                    db, 702, DrawPracticeRequest(mode="mock_paper", paper_code="INV-MISSING-HASH")
                )
            assert exc_missing.value.status_code == 400

            # 2. 停用母题（即便同时改分）必须继续阻断开考
            await exam_service.upsert_admin_question(
                db,
                QuestionCreateOrUpdate(
                    section_type="choice",
                    question_type="single",
                    title=q1.title,
                    score=4,
                    stem_md=q1.stem_md,
                    answer_json={"answer": "A"},
                    is_active=False,
                ),
                question_id=q1.id,
            )
            with pytest.raises(HTTPException) as exc_disabled:
                await exam_service.draw_practice_or_exam(
                    db, 702, DrawPracticeRequest(mode="mock_paper", paper_code="INV-OK")
                )
            assert exc_disabled.value.status_code == 400

            # 重新启用 q1 后，总分已同步为 6，应恢复可开考
            await exam_service.upsert_admin_question(
                db,
                QuestionCreateOrUpdate(
                    section_type="choice",
                    question_type="single",
                    title=q1.title,
                    score=4,
                    stem_md=q1.stem_md,
                    answer_json={"answer": "A"},
                    is_active=True,
                ),
                question_id=q1.id,
            )
            d_ok = await exam_service.draw_practice_or_exam(
                db, 702, DrawPracticeRequest(mode="mock_paper", paper_code="INV-OK")
            )
            assert d_ok["total_score"] == 6
            await exam_service.discard_active_attempt(db, 702, d_ok["attempt_id"])

            # 3. 手工缩水 question_ids_json 后，即便再编辑剩余题目分值（仅按 delta 同步），仍必须因总分不一致拒绝开考
            p_ok = await db.scalar(select(ItExamPaper).where(ItExamPaper.code == "INV-OK"))
            assert p_ok is not None
            p_ok.question_ids_json = [q1.id]
            await db.commit()
            await exam_service.upsert_admin_question(
                db,
                QuestionCreateOrUpdate(
                    section_type="choice",
                    question_type="single",
                    title=q1.title,
                    score=5,
                    stem_md=q1.stem_md,
                    answer_json={"answer": "A"},
                    is_active=True,
                ),
                question_id=q1.id,
            )
            await db.refresh(p_ok)
            assert p_ok.total_score == 7  # 原 6 + delta(5 - 4) = 7，仍与实际剩余 5 分不一致
            with pytest.raises(HTTPException) as exc_shrunk:
                await exam_service.draw_practice_or_exam(
                    db, 702, DrawPracticeRequest(mode="mock_paper", paper_code="INV-OK")
                )
            assert exc_shrunk.value.status_code == 400
            assert "总分" in exc_shrunk.value.detail

            # 4. 删除引用母题仍必须阻断开考
            p_ok.question_ids_json = [q1.id, q2.id]
            p_ok.total_score = 7
            await db.commit()
            await exam_service.delete_admin_question(db, q2.id)
            with pytest.raises(HTTPException) as exc_deleted:
                await exam_service.draw_practice_or_exam(
                    db, 702, DrawPracticeRequest(mode="mock_paper", paper_code="INV-OK")
                )
            assert exc_deleted.value.status_code == 400
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_legacy_shared_question_edit_without_seed_meta_reconciles_all_5_papers_on_first_resync():
    """组合实验：旧库无 _seed_meta 且共享题已被教师改为 B/4分（旧套卷仍为 100 分），首次 force_resync 同时保留 B/4分并将 5 套卷同步为 102 分可开考"""
    target_hash = "ch_b02770bed54c6a2c32ffd14a51d25f33"
    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            db.add(
                User(
                    id=703,
                    username="stu_legacy_5papers",
                    hashed_password="x",
                    role_code="student",
                    full_name="郑九",
                    is_active=True,
                )
            )
            await db.commit()

            await ensure_seeded(db, force_resync=False)
            shared_q = await db.scalar(select(ItExamQuestion).where(ItExamQuestion.content_hash == target_hash))
            assert shared_q is not None
            # 模拟旧版数据库状态：无 _seed_meta，但教师已保存 B 与 4 分，5 套卷仍停留在旧的 100 分
            shared_q.grading_rubric_json = None
            shared_q.answer_json = {"answer": "B"}
            shared_q.score = 4
            await db.commit()

            await ensure_seeded(db, force_resync=True)
            await db.refresh(shared_q)
            assert shared_q.answer_json == {"answer": "B"}
            assert shared_q.score == 4

            ref_papers = [
                p for p in (await db.scalars(select(ItExamPaper))).all() if shared_q.id in (p.question_ids_json or [])
            ]
            assert len(ref_papers) == 5
            for p in ref_papers:
                assert p.total_score == 102
                draw = await exam_service.draw_practice_or_exam(
                    db, 703, DrawPracticeRequest(mode="mock_paper", paper_code=p.code)
                )
                assert draw["total_score"] == 102
                await exam_service.discard_active_attempt(db, 703, draw["attempt_id"])
    finally:
        await engine.dispose()
