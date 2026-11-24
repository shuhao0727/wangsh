"""Round 6 Track C 回归测试 — 种子暂移恢复、旧库综合/Python白名单不覆盖人工改题、旧库Excel评分点刷新与治理重构验证"""

import copy
import gzip
import json
import re
from collections import Counter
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
from app.schemas.it.exam import AcceptAnswerRequest, DrawPracticeRequest, QuestionCreateOrUpdate
from app.services.it_exam import service as exam_service
from app.services.it_exam.grading_python import rescale_sub_items
from app.services.it_exam.practice import _pick_mock_paper
from app.services.it_exam.seed_sync import (
    SEED_FILE,
    _extract_seed_meta,
    _sync_papers,
    _sync_questions,
    ensure_seeded,
)
from app.services.it_exam.seed_sync_merge import _old_excel_auto_checks
from app.services.it_exam.serializers import strip_internal_rubric_meta
from app.services.it_exam.text_cleaner import clean_question_stem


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
        await conn.run_sync(lambda sc: [t.create(sc, checkfirst=True) for t in tables])
    return engine, async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


def _load_real_seed_payload() -> dict[str, Any]:
    with gzip.open(SEED_FILE, "rt", encoding="utf-8") as gz:
        return json.load(gz)


def _simulate_pre_r5_excel_steps(prompt: str) -> list[dict[str, Any]]:
    """复现 Round 5 之前的旧版正则拆步与关键词标注（括弧截断、保留噪声行、旧关键词误标）"""
    clean_p = re.sub(r"<[^>]+>", "\n", prompt or "").replace("\r\n", "\n")
    found = re.findall(r"[（(]\s*(\d+)\s*[）)]\s*([^（(\n]+)", clean_p)
    if found:
        raw_steps = [(num, seg.strip().rstrip(";；。")) for num, seg in found if seg.strip().rstrip(";；。")]
    else:
        raw_steps = [
            (str(i), ln.strip().rstrip(";；。"))
            for i, ln in enumerate(clean_p.splitlines(), 1)
            if ln.strip().rstrip(";；。")
        ]
    if not raw_steps:
        raw_steps = [
            ("1", "完成题目要求的公式计算或数据导入"),
            ("2", "完成数据排序、筛选或结构调整"),
            ("3", "完成单元格格式、合并居中或边框设置"),
        ]
    n = len(raw_steps)
    base = round(10.0 / n, 1)
    steps: list[dict[str, Any]] = []
    for idx, (_, desc) in enumerate(raw_steps):
        sc = round(10.0 - base * (n - 1), 1) if idx == n - 1 else base
        steps.append({"index": idx + 1, "score": sc, "desc": desc, "checks": sorted(_old_excel_auto_checks(desc))})
    return steps


@pytest.mark.asyncio
async def test_bug1_temp_seed_removal_and_restore_reenables_shared_question_and_5_papers():
    """Bug 1：共享母题在种子中被临时移除再原样恢复后应自动重新启用并恢复 5 套关联试卷开考；人工停用题须保持停用"""
    payload = _load_real_seed_payload()
    q_by_hash = {q["content_hash"]: q for q in payload["questions"]}
    counts = Counter(h for p in payload["papers"] for h in (p.get("question_hashes") or []))
    shared_hash = next(h for h, cnt in counts.most_common() if cnt >= 5 and h in q_by_hash)
    linked_papers = [p for p in payload["papers"] if shared_hash in (p.get("question_hashes") or [])][:5]
    assert len(linked_papers) == 5

    needed_hashes = {h for p in linked_papers for h in p["question_hashes"]}
    subset_qs = [copy.deepcopy(q_by_hash[h]) for h in sorted(needed_hashes)]

    manual_meta_seed = {
        "content_hash": "r6_manual_meta_dis",
        "section_type": "choice",
        "question_type": "single",
        "title": "人工后台停用题",
        "stem_md": "人工停用题干1",
        "score": 2,
        "options_json": [{"label": "A", "text": "选项甲"}, {"label": "B", "text": "选项乙"}],
        "answer_json": {"answer": "A"},
    }
    manual_legacy_seed = {
        "content_hash": "r6_manual_legacy_dis",
        "section_type": "choice",
        "question_type": "single",
        "title": "旧库人工停用题",
        "stem_md": "人工停用题干2",
        "score": 2,
        "options_json": [{"label": "A", "text": "选项甲"}, {"label": "B", "text": "选项乙"}],
        "answer_json": {"answer": "B"},
    }

    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            db.add(User(id=601, username="stu_r6_1", hashed_password="x", role_code="student", full_name="学生甲", is_active=True))
            await _sync_questions(db, subset_qs + [manual_meta_seed], force_resync=False)
            db.add(
                ItExamQuestion(
                    section_type="choice",
                    question_type="single",
                    content_hash=manual_legacy_seed["content_hash"],
                    title=manual_legacy_seed["title"],
                    stem_md=manual_legacy_seed["stem_md"],
                    score=2,
                    options_json=manual_legacy_seed["options_json"],
                    answer_json=manual_legacy_seed["answer_json"],
                    grading_rubric_json=None,
                    is_active=False,
                )
            )
            await db.flush()
            await _sync_papers(db, linked_papers, force_resync=False)
            await db.commit()

            # 管理员显式停用 manual_meta_seed
            q_mm = await db.scalar(select(ItExamQuestion).where(ItExamQuestion.content_hash == "r6_manual_meta_dis"))
            assert q_mm is not None
            await exam_service.upsert_admin_question(
                db,
                QuestionCreateOrUpdate(
                    section_type="choice",
                    question_type="single",
                    title=q_mm.title,
                    score=2,
                    stem_md=q_mm.stem_md,
                    options_json=q_mm.options_json,
                    answer_json=q_mm.answer_json,
                    is_active=False,
                ),
                question_id=q_mm.id,
            )

            # 基线：5 套试卷均可正常开考
            for p in linked_papers:
                res = await exam_service.draw_practice_or_exam(
                    db, 601, DrawPracticeRequest(mode="mock_paper", paper_code=p["code"])
                )
                assert res["attempt_id"] > 0
                assert len(res["questions"]) == len(p["question_hashes"])
                await exam_service.discard_active_attempt(db, 601, res["attempt_id"])

            # 第 1 轮 & 第 2 轮 force_resync：种子临时移除共享母题和两道人工停用题
            omitted_qs = [q for q in subset_qs if q["content_hash"] != shared_hash]
            for _ in range(2):
                await _sync_questions(db, omitted_qs, force_resync=True)
                await db.commit()

            q_shared = await db.scalar(select(ItExamQuestion).where(ItExamQuestion.content_hash == shared_hash))
            q_ml = await db.scalar(select(ItExamQuestion).where(ItExamQuestion.content_hash == "r6_manual_legacy_dis"))
            await db.refresh(q_mm)
            assert q_shared is not None and q_shared.is_active is False
            shared_meta = _extract_seed_meta(q_shared.grading_rubric_json)
            assert shared_meta.get("disabled_by_seed") is True
            assert shared_meta.get("manual_disabled") is False
            assert q_mm.is_active is False and _extract_seed_meta(q_mm.grading_rubric_json).get("manual_disabled") is True
            assert q_ml is not None and q_ml.is_active is False
            assert _extract_seed_meta(q_ml.grading_rubric_json).get("manual_disabled") is True

            # 移除期间 5 套卷均禁止开考
            for p in linked_papers:
                with pytest.raises(HTTPException) as exc:
                    await exam_service.draw_practice_or_exam(
                        db, 601, DrawPracticeRequest(mode="mock_paper", paper_code=p["code"])
                    )
                assert exc.value.status_code == 400

            # 第 3 轮 force_resync：种子原样恢复共享母题和两道人工停用题
            await _sync_questions(db, subset_qs + [manual_meta_seed, manual_legacy_seed], force_resync=True)
            await db.commit()
            await db.refresh(q_shared)
            await db.refresh(q_mm)
            await db.refresh(q_ml)

            assert q_shared.is_active is True
            assert _extract_seed_meta(q_shared.grading_rubric_json).get("disabled_by_seed") is False
            assert _extract_seed_meta(q_shared.grading_rubric_json).get("manual_disabled") is False
            # 人工停用题（无论走后台还是旧库无 _seed_meta）恢复种子后仍保持停用
            assert q_mm.is_active is False
            assert q_ml.is_active is False

            # 5 套关联试卷全部恢复可开考
            for p in linked_papers:
                res = await exam_service.draw_practice_or_exam(
                    db, 601, DrawPracticeRequest(mode="mock_paper", paper_code=p["code"])
                )
                assert res["attempt_id"] > 0
                assert len(res["questions"]) == len(p["question_hashes"])
                await exam_service.discard_active_attempt(db, 601, res["attempt_id"])
    finally:
        await engine.dispose()


@pytest.mark.asyncio
@pytest.mark.parametrize("resync_while_missing", [False, True])
async def test_old_seed_removal_without_status_update_restores_five_papers(resync_while_missing):
    payload = _load_real_seed_payload()
    shared_hash = "ch_b02770bed54c6a2c32ffd14a51d25f33"
    linked_codes = {p["code"] for p in payload["papers"] if shared_hash in p["question_hashes"]}
    assert linked_codes == {"501", "510", "514", "517", "518"}

    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            await ensure_seeded(db)
            q = await db.scalar(select(ItExamQuestion).where(ItExamQuestion.content_hash == shared_hash))
            assert q.is_active is True
            meta = _extract_seed_meta(q.grading_rubric_json)
            assert meta["manual_disabled"] is False and meta["disabled_by_seed"] is False

            # The old removal loop changed only is_active, leaving the seed metadata intact.
            q.is_active = False
            await db.commit()
            if resync_while_missing:
                omitted = [item for item in payload["questions"] if item["content_hash"] != shared_hash]
                await _sync_questions(db, omitted, force_resync=True)
                await db.commit()
                assert q.is_active is False
            for code in linked_codes:
                with pytest.raises(HTTPException) as exc:
                    await _pick_mock_paper(db, code)
                assert exc.value.status_code == 400

            await ensure_seeded(db, force_resync=True)
            await db.refresh(q)
            assert q.is_active is True
            meta = _extract_seed_meta(q.grading_rubric_json)
            assert meta["manual_disabled"] is False and meta["disabled_by_seed"] is False
            papers = (await db.scalars(select(ItExamPaper))).all()
            assert len(papers) == 52
            for paper in papers:
                selected, _, _ = await _pick_mock_paper(db, paper.code)
                assert len(selected) == 29
                assert paper.total_score == sum(item.score for item in selected) == 100
                assert (q in selected) == (paper.code in linked_codes)
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_legacy_comp_fills_only_missing_answers_without_whitelist_metadata():
    seed = {
        "content_hash": "legacy_comp_gaps",
        "section_type": "comprehensive",
        "question_type": "composite",
        "title": "旧综合题",
        "stem_md": "材料",
        "score": 10,
        "answer_json": {},
        "options_json": [
            {"sub_number": 1, "type": "single", "score": 4, "answer": "A"},
            {"sub_number": 2, "type": "fill", "score": 6, "answer": ["局域网", "广域网"]},
        ],
    }
    local = copy.deepcopy(seed)
    local["options_json"][0]["answer"] = "B"
    local["options_json"][1]["answer"] = ["", "教师保留答案"]

    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            q = ItExamQuestion(**local, is_active=False)
            db.add(q)
            await db.commit()
            assert not _extract_seed_meta(q.grading_rubric_json)

            for _ in range(2):
                await _sync_questions(db, [seed], force_resync=True)
                await db.commit()
                assert q.is_active is True
                assert [sub["answer"] for sub in q.options_json] == ["B", ["局域网", "教师保留答案"]]
                assert "options_json" in _extract_seed_meta(q.grading_rubric_json)["manual_fields"]
    finally:
        await engine.dispose()


@pytest.mark.asyncio
@pytest.mark.parametrize("teacher_whitelist", [False, True])
async def test_resync_drops_retired_seed_answers_but_keeps_explicit_whitelist(teacher_whitelist):
    def seed(include_retired):
        return [
            {
                "section_type": "comprehensive", "question_type": "composite", "content_hash": "comp_retired",
                "title": "综合题", "score": 5, "stem_md": "材料", "answer_json": {},
                "options_json": [{"sub_number": 1, "type": "fill", "score": 5,
                                  "answer": ["局域网、旧错误答案" if include_retired else "局域网"]}],
            },
            {
                "section_type": "operation", "question_type": "op_python", "content_hash": "py_retired",
                "title": "代码题", "score": 5, "stem_md": "题干", "code_template": "x = ①",
                "answer_json": {"blanks": [{"index": 1, "label": "①", "score": 5,
                                            "answers": ["x + 1", "x + 2"] if include_retired else ["x + 1"]}]},
            },
        ]

    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            await _sync_questions(db, seed(include_retired=True), force_resync=False)
            await db.commit()
            rows = {q.content_hash: q for q in (await db.scalars(select(ItExamQuestion))).all()}
            comp, python = rows["comp_retired"], rows["py_retired"]
            if teacher_whitelist:
                await exam_service.append_accepted_answer(
                    db, comp.id, AcceptAnswerRequest(answer_text="校园局域网", sub_number=1, blank_index=1)
                )
                await exam_service.append_accepted_answer(
                    db, python.id, AcceptAnswerRequest(answer_text="1 + x", blank_index=1)
                )
            for _ in range(2):
                await _sync_questions(db, seed(include_retired=False), force_resync=True)
                await db.commit()
                assert comp.options_json[0]["answer"] == ["局域网、校园局域网" if teacher_whitelist else "局域网"]
                assert python.answer_json["blanks"][0]["answers"] == (["x + 1", "1 + x"] if teacher_whitelist else ["x + 1"])
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_bug2_legacy_comp_and_python_whitelist_does_not_revert_other_manual_edits():
    """Bug 2：旧库综合题/Python题存在其他子题人工修改时，新增白名单同义词后 resync 不得回滚其他子题人工答案"""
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
                {"sub_number": 3, "type": "fill", "score": 2, "stem": "子题3填空", "options": [], "answer": ["TCP/IP"]},
            ]
            # 1) 旧库综合题（无 _seed_meta）：子题1人工改 A->B，子题3留空待补，稍后对子题2加白名单
            q_legacy_comp = ItExamQuestion(
                section_type="comprehensive",
                question_type="composite",
                content_hash="r6_legacy_comp_wl",
                title="旧库综合题",
                score=10,
                stem_md="材料",
                options_json=[
                    {**base_subs[0], "answer": "B"},
                    copy.deepcopy(base_subs[1]),
                    {**base_subs[2], "answer": [""]},
                ],
                answer_json={},
                grading_rubric_json=None,
                is_active=True,
            )
            # 2) 旧版已写入 whitelist_fields 但无 whitelist_entries / seed_hashes 的残留行
            q_pre_fix_row = ItExamQuestion(
                section_type="comprehensive",
                question_type="composite",
                content_hash="r6_prefix_comp_wl",
                title="残留白名单行综合题",
                score=10,
                stem_md="材料",
                options_json=[
                    {**base_subs[0], "answer": "B"},
                    {**base_subs[1], "answer": ["局域网、旧白名单"]},
                    copy.deepcopy(base_subs[2]),
                ],
                answer_json={},
                grading_rubric_json={"_seed_meta": {"whitelist_fields": ["options_json"]}},
                is_active=True,
            )
            # 3) 未改其他子题的旧库综合题：仅加白名单，后续仍可连续合并新种子同义词
            q_pure_wl_comp = ItExamQuestion(
                section_type="comprehensive",
                question_type="composite",
                content_hash="r6_pure_wl_comp",
                title="纯白名单旧综合题",
                score=10,
                stem_md="材料",
                options_json=copy.deepcopy(base_subs),
                answer_json={},
                grading_rubric_json=None,
                is_active=True,
            )
            # 4) 旧库 Python 题（无 _seed_meta）：空1人工改 a+1 -> a+2，稍后对空2加白名单
            q_legacy_py = ItExamQuestion(
                section_type="operation",
                question_type="op_python",
                content_hash="r6_legacy_py_wl",
                title="旧库Python题",
                score=10,
                stem_md="Python题干",
                code_template="x = ①\ny = ②",
                answer_json={
                    "blanks": [
                        {"index": 1, "label": "①", "score": 5, "answers": ["a + 2"]},
                        {"index": 2, "label": "②", "score": 5, "answers": ["b * 2"]},
                    ]
                },
                grading_rubric_json=None,
                is_active=True,
            )
            db.add_all([q_legacy_comp, q_pre_fix_row, q_pure_wl_comp, q_legacy_py])
            await db.commit()

            # 管理员沉淀白名单同义词（不能构造虚假 seed_hashes，也不能掩盖其他子题/空的人工修改）
            await exam_service.append_accepted_answer(
                db, q_legacy_comp.id, AcceptAnswerRequest(answer_text="校园网", sub_number=2, blank_index=1)
            )
            await exam_service.append_accepted_answer(
                db, q_pure_wl_comp.id, AcceptAnswerRequest(answer_text="校园网", sub_number=2, blank_index=1)
            )
            await exam_service.append_accepted_answer(
                db, q_legacy_py.id, AcceptAnswerRequest(answer_text="2 * b", blank_index=2)
            )
            await db.refresh(q_legacy_comp)
            assert "seed_hashes" not in _extract_seed_meta(q_legacy_comp.grading_rubric_json)

            def _make_seed(comp_syn: str, py_b2: list[str]) -> list[dict[str, Any]]:
                subs = [base_subs[0], {**base_subs[1], "answer": [comp_syn]}, base_subs[2]]
                return [
                    {
                        "section_type": "comprehensive",
                        "question_type": "composite",
                        "content_hash": ch,
                        "title": t,
                        "score": 10,
                        "stem_md": "材料",
                        "options_json": copy.deepcopy(subs),
                        "answer_json": {},
                    }
                    for ch, t in [
                        ("r6_legacy_comp_wl", "旧库综合题"),
                        ("r6_prefix_comp_wl", "残留白名单行综合题"),
                        ("r6_pure_wl_comp", "纯白名单旧综合题"),
                    ]
                ] + [
                    {
                        "section_type": "operation",
                        "question_type": "op_python",
                        "content_hash": "r6_legacy_py_wl",
                        "title": "旧库Python题",
                        "score": 10,
                        "stem_md": "Python题干",
                        "code_template": "x = ①\ny = ②",
                        "answer_json": {
                            "blanks": [
                                {"index": 1, "label": "①", "score": 5, "answers": ["a + 1"]},
                                {"index": 2, "label": "②", "score": 5, "answers": py_b2},
                            ]
                        },
                    }
                ]

            # Resync #1
            await _sync_questions(db, _make_seed("局域网、LAN", ["b * 2", "b + b"]), force_resync=True)
            await db.commit()
            for obj in (q_legacy_comp, q_pre_fix_row, q_pure_wl_comp, q_legacy_py):
                await db.refresh(obj)

            # 旧库综合题：子题1保留 B，子题2保留校园网并合并 LAN，子题3空缺被种子补齐
            assert q_legacy_comp.options_json[0]["answer"] == "B"
            assert q_legacy_comp.options_json[1]["answer"] == ["局域网、LAN、校园网"]
            assert q_legacy_comp.options_json[2]["answer"] == ["TCP/IP"]
            assert "options_json" in _extract_seed_meta(q_legacy_comp.grading_rubric_json).get("manual_fields", [])

            # 无 whitelist_entries 的残留行：同样保留子题1=B 与子题2旧白名单
            assert q_pre_fix_row.options_json[0]["answer"] == "B"
            assert q_pre_fix_row.options_json[1]["answer"] == ["局域网、LAN、旧白名单"]

            # 纯白名单综合题：保留 whitelist_fields
            assert q_pure_wl_comp.options_json[0]["answer"] == "A"
            assert q_pure_wl_comp.options_json[1]["answer"] == ["局域网、LAN、校园网"]
            assert _extract_seed_meta(q_pure_wl_comp.grading_rubric_json).get("whitelist_fields") == ["options_json"]

            # 旧库 Python 题：空1保留 a+2，空2保留 2*b 并合并 b+b
            assert q_legacy_py.answer_json["blanks"][0]["answers"] == ["a + 2"]
            assert set(q_legacy_py.answer_json["blanks"][1]["answers"]) == {"b * 2", "b + b", "2 * b"}

            # Resync #2：确认人工改题在后续连续重同步中依然稳定保留，纯白名单题继续吸收新同义词
            await _sync_questions(db, _make_seed("局域网、LAN、本地网", ["b * 2", "b + b", "2*b"]), force_resync=True)
            await db.commit()
            for obj in (q_legacy_comp, q_pre_fix_row, q_pure_wl_comp, q_legacy_py):
                await db.refresh(obj)

            assert q_legacy_comp.options_json[0]["answer"] == "B"
            assert "校园网" in q_legacy_comp.options_json[1]["answer"][0]
            assert q_pre_fix_row.options_json[0]["answer"] == "B"
            assert "旧白名单" in q_pre_fix_row.options_json[1]["answer"][0]
            assert q_pure_wl_comp.options_json[1]["answer"] == ["局域网、LAN、本地网、校园网"]
            assert q_legacy_py.answer_json["blanks"][0]["answers"] == ["a + 2"]
            assert "2 * b" in q_legacy_py.answer_json["blanks"][1]["answers"]
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_bug3_legacy_excel_auto_rubric_refreshes_while_manual_excel_rubric_preserves():
    """Bug 3：全量 28 道旧库未手改 Excel 题在重同步后全部获得新版 steps/keywords/analysis；手改规则须完整保留"""
    payload = _load_real_seed_payload()
    excels = [copy.deepcopy(q) for q in payload["questions"] if q.get("question_type") == "op_excel"]
    assert len(excels) >= 28

    # 为 402-28 补充新版 expected_keywords 以同时验证 keywords 刷新路径
    for q in excels:
        if "402-28" in (q.get("source_refs") or []):
            q["grading_rubric_json"]["expected_keywords"] = ["更名", "合并", "函数", "升序"]

    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            # 1) 全量 28 道真题以旧版无 _seed_meta 形态写入 DB（含截断步骤、噪声步骤、旧 checks 与旧 expected_keywords）
            for q in excels:
                old_steps = _simulate_pre_r5_excel_steps(q["stem_md"])
                old_rub = copy.deepcopy(q["grading_rubric_json"])
                old_rub["steps"] = old_steps
                if "402-28" in (q.get("source_refs") or []):
                    old_rub["expected_keywords"] = ["合并", "函数"]
                old_step_md = "\n".join(f"{s['index']}. {s['desc']}（{s['score']} 分）" for s in old_steps)
                db.add(
                    ItExamQuestion(
                        section_type=q["section_type"],
                        question_type=q["question_type"],
                        content_hash=q["content_hash"],
                        title=q["title"],
                        knowledge_tag=q.get("knowledge_tag"),
                        difficulty=q.get("difficulty", 2),
                        score=q.get("score", 10),
                        stem_md=clean_question_stem(q["stem_md"], "op_excel", q.get("asset_filename")),
                        answer_json={"steps": old_steps},
                        grading_rubric_json=old_rub,
                        analysis_md=f"### Excel 表格操作采分点说明\n{old_step_md}",
                        asset_filename=q.get("asset_filename"),
                        asset_blob_b64=q.get("asset_blob_b64"),
                        is_active=True,
                    )
                )

            # 2) 5 道旧库手工修改过的 Excel 题（无 _seed_meta）：改步骤描述、加自定义备注、改权重、改checks、改keywords
            sample = next(q for q in excels if "402-28" in (q.get("source_refs") or []))
            manual_cases: list[tuple[str, dict[str, Any]]] = []

            r_desc = copy.deepcopy(sample["grading_rubric_json"])
            r_desc["steps"][0]["desc"] = "教师自定评分点：必须把Sheet1改成体质健康表并加粗"
            manual_cases.append(("r6_xls_manual_desc", r_desc))

            r_note = copy.deepcopy(sample["grading_rubric_json"])
            r_note["rubric_note"] = "教研组人工确认说明"
            manual_cases.append(("r6_xls_manual_note", r_note))

            r_weight = copy.deepcopy(sample["grading_rubric_json"])
            for st, w in zip(r_weight["steps"], [4.0, 2.0, 2.0, 2.0]):
                st["score"] = w
            manual_cases.append(("r6_xls_manual_weight", r_weight))

            r_check = copy.deepcopy(sample["grading_rubric_json"])
            r_check["steps"][3]["checks"] = ["formula"]
            manual_cases.append(("r6_xls_manual_check", r_check))

            r_kw = copy.deepcopy(sample["grading_rubric_json"])
            r_kw["expected_keywords"] = ["教研组专属得分词"]
            manual_cases.append(("r6_xls_manual_kw", r_kw))

            manual_seeds: list[dict[str, Any]] = []
            for chash, custom_rub in manual_cases:
                db.add(
                    ItExamQuestion(
                        section_type="operation",
                        question_type="op_excel",
                        content_hash=chash,
                        title=sample["title"],
                        knowledge_tag=sample.get("knowledge_tag"),
                        difficulty=2,
                        score=10,
                        stem_md=clean_question_stem(sample["stem_md"], "op_excel", sample.get("asset_filename")),
                        answer_json={"steps": custom_rub["steps"]},
                        grading_rubric_json=custom_rub,
                        analysis_md="教师自定义Excel解析",
                        asset_filename=sample.get("asset_filename"),
                        asset_blob_b64=sample.get("asset_blob_b64"),
                        is_active=True,
                    )
                )
                manual_seeds.append({**copy.deepcopy(sample), "content_hash": chash})

            await db.commit()

            # 执行连续两轮 force_resync
            for _ in range(2):
                await _sync_questions(db, excels + manual_seeds, force_resync=True)
                await db.commit()

            rows = {q.content_hash: q for q in (await db.scalars(select(ItExamQuestion))).all()}

            # 100% 未手改旧库 Excel 题全部获得新版 steps、expected_keywords、answer_json 与 analysis_md
            for q in excels:
                row = rows[q["content_hash"]]
                clean_rub = strip_internal_rubric_meta(row.grading_rubric_json)
                meta = _extract_seed_meta(row.grading_rubric_json)
                assert clean_rub["steps"] == q["grading_rubric_json"]["steps"], q.get("source_refs")
                if "expected_keywords" in q["grading_rubric_json"]:
                    assert clean_rub.get("expected_keywords") == q["grading_rubric_json"]["expected_keywords"]
                assert row.answer_json == q["answer_json"], q.get("source_refs")
                assert row.analysis_md == q["analysis_md"], q.get("source_refs")
                assert not meta.get("manual_fields"), f"unexpected manual_fields for {q.get('source_refs')}: {meta}"

            # 5 道人工手改 Excel 题全部保留人工规则与自定义解析
            for chash, expected_rub in manual_cases:
                row = rows[chash]
                clean_rub = strip_internal_rubric_meta(row.grading_rubric_json)
                meta = _extract_seed_meta(row.grading_rubric_json)
                assert clean_rub == expected_rub, chash
                assert row.analysis_md == "教师自定义Excel解析", chash
                assert "grading_rubric_json" in (meta.get("manual_fields") or []), chash
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_governance_refactors_rescale_sub_items_and_sync_paper_scores():
    """验证治理重构后的 rescale_sub_items 溢分均衡与 _sync_paper_scores_for_question 多卷总分同步"""
    items = [
        {"max_score": 1, "earned_score": 1, "is_correct": True},
        {"max_score": 1, "earned_score": 0, "is_correct": False},
        {"max_score": 1, "earned_score": 0, "is_correct": False},
    ]
    rescale_sub_items(items, raw_earned=1, raw_max=3, target_max=10, target_earned=4)
    assert round(sum(float(it["max_score"]) for it in items), 2) == 10.0
    assert round(sum(float(it["earned_score"]) for it in items), 2) == 4.0
    assert all(float(it["earned_score"]) <= float(it["max_score"]) + 1e-9 for it in items)

    zero_items = [{"max_score": 5, "earned_score": 5, "is_correct": True}]
    rescale_sub_items(zero_items, raw_earned=5, raw_max=5, target_max=0, target_earned=0)
    assert zero_items[0] == {"max_score": 0, "earned_score": 0, "is_correct": False}

    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            q1 = ItExamQuestion(
                section_type="choice",
                question_type="single",
                content_hash="r6_score_q1",
                title="改分题1",
                score=2,
                stem_md="题干1",
                options_json=[{"label": "A", "text": "甲"}, {"label": "B", "text": "乙"}],
                answer_json={"answer": "A"},
                is_active=True,
            )
            q2 = ItExamQuestion(
                section_type="choice",
                question_type="single",
                content_hash="r6_score_q2",
                title="改分题2",
                score=2,
                stem_md="题干2",
                options_json=[{"label": "A", "text": "甲"}, {"label": "B", "text": "乙"}],
                answer_json={"answer": "B"},
                is_active=True,
            )
            db.add_all([q1, q2])
            await db.flush()
            p1 = ItExamPaper(code="R6-P1", title="卷1", year_label="2026", duration_minutes=45, total_score=4, question_ids_json=[q1.id, q2.id])
            p2 = ItExamPaper(code="R6-P2", title="卷2", year_label="2026", duration_minutes=45, total_score=4, question_ids_json=[q1.id, q1.id])
            db.add_all([p1, p2])
            await db.commit()

            await exam_service.upsert_admin_question(
                db,
                QuestionCreateOrUpdate(
                    section_type="choice",
                    question_type="single",
                    title="改分题1",
                    score=5,
                    stem_md="题干1",
                    options_json=q1.options_json,
                    answer_json=q1.answer_json,
                    is_active=True,
                ),
                question_id=q1.id,
            )
            await db.refresh(p1)
            await db.refresh(p2)
            assert p1.total_score == 7
            assert p2.total_score == 10
    finally:
        await engine.dispose()
