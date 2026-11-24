"""信息技术会考题库去重、Python AST+AI 双层判分与 Excel/Access 内存即判即焚单元测试"""

import ast
import base64
import gzip
import hashlib
import io
import json
import re
import zipfile
import zlib
from unittest.mock import AsyncMock, patch

import openpyxl
import pytest

from app.models.it.exam import ItExamQuestion
from app.services.it_exam.grading import (
    _ast_equivalent,
    _is_synonym_match,
    grade_comprehensive_question,
    grade_python_question,
    grade_uploaded_office_file,
)
from app.services.it_exam.service import SEED_FILE


def test_seed_data_package_integrity_and_deduplication():
    """验证去重种子包包含三大实体题库、10大知识点模块、260道可编译Python母题、52套完整标准卷且无跨卷借素材"""
    assert SEED_FILE.exists(), "seed_data.json.gz 必须存在"
    with gzip.open(SEED_FILE, "rt", encoding="utf-8") as gz:
        payload = json.load(gz)

    kps = payload["knowledge_points"]
    questions = payload["questions"]
    papers = payload["papers"]

    assert len(kps) == 10
    assert len(questions) >= 1400
    assert len(papers) == 52
    incomplete_codes = {
        p["code"] if isinstance(p, dict) else str(p)
        for p in (payload.get("incomplete_papers") or [])
    }
    assert incomplete_codes == {"404", "410"}

    hashes = [q["content_hash"] for q in questions]
    assert len(hashes) == len(set(hashes)), "所有母题 content_hash 必须唯一（无重复题）"
    q_by_hash = {q["content_hash"]: q for q in questions}

    by_type = {}
    office_with_assets = 0
    for q in questions:
        qt = q["question_type"]
        by_type[qt] = by_type.get(qt, 0) + 1
        if qt == "single":
            assert len(q.get("options_json") or []) == 4
        elif qt == "op_python":
            code = q["code_template"]
            blanks = q["answer_json"]["blanks"]
            assert len(blanks) >= 1
            filled = code
            for b in blanks:
                assert len(b["answers"]) < 8, f"Python 题 {q['source_refs']} 不得使用万能候选兜底列表"
                mk = b["label"]
                filled = re.sub(r"_+\s*" + re.escape(mk) + r"\s*_+|" + re.escape(mk), b["answers"][0], filled)
            ast.parse(filled, mode="exec")
        elif qt in ("op_excel", "op_access"):
            assert q.get("asset_filename") and q.get("asset_blob_b64")
            raw = zlib.decompress(base64.b64decode(q["asset_blob_b64"]))
            assert len(raw) > 100
            office_with_assets += 1
        elif qt == "composite":
            subs = q.get("options_json") or []
            assert sum(int(s.get("score") or 0) for s in subs) == 20
            for s in subs:
                if s.get("type") in ("single", "multiple"):
                    assert len(s.get("options") or []) >= 2

    assert by_type["single"] >= 1000
    assert by_type["op_python"] == 260
    assert by_type["op_excel"] >= 28
    assert by_type["op_access"] >= 33
    assert by_type["composite"] >= 90
    assert office_with_assets == by_type["op_excel"] + by_type["op_access"]

    # 验证全部 52 套完整标准试卷均为 29 道题、总分 100 分，缺素材的 404/410 不再借用 417/520 素材拼卷
    paper_codes = {p["code"] for p in papers}
    assert "404" not in paper_codes and "410" not in paper_codes
    for p in papers:
        q_hashes = p["question_hashes"]
        assert len(q_hashes) == 29, f"套卷 {p['code']} 题数应为 29，实际为 {len(q_hashes)}"
        total_sc = sum(q_by_hash[h]["score"] for h in q_hashes)
        assert total_sc == 100, f"套卷 {p['code']} 总分应为 100，实际为 {total_sc}"

    # 验证 401-427 独有选择题已按内容分散归类到 8 个理论模块，且全部选择题 100% 匹配 8 大理论知识点
    theory_kps = [kp for kp in kps if kp.get("category", "theory") == "theory"]
    unmatched_choices = [
        q.get("knowledge_tag")
        for q in questions
        if q["section_type"] == "choice"
        and not any(
            ((kp.get("title") or "").strip() and (kp["title"].strip() in (q.get("knowledge_tag") or "")))
            or ((kp.get("module_name") or "").strip() and (kp["module_name"].strip() in (q.get("knowledge_tag") or "")))
            for kp in theory_kps
        )
    ]
    assert unmatched_choices == [], f"存在无法匹配理论知识点的选择题标签: {set(unmatched_choices)}"

    tags_400_only_mods = {
        (q.get("knowledge_tag") or "").split("·")[0].strip()
        for q in questions
        if q["question_type"] == "single"
        and q.get("source_refs")
        and all(re.match(r"^4\d\d-", ref) for ref in q["source_refs"])
    }
    assert len(tags_400_only_mods) == 8
    for q in questions:
        if q["question_type"] == "single":
            assert q.get("answer_json", {}).get("answer") in ("A", "B", "C", "D")
            assert not q.get("answer_json", {}).get("needs_review")


def test_python_ast_equivalence_rules():
    """验证 Python 编程填空 AST 语法树等价比对（表达式、语句头 elif/while/return、增量赋值与字符串空格保护）"""
    assert _ast_equivalent("m + 20", "20+m")
    assert _ast_equivalent("a * b", "b*a")
    assert _ast_equivalent("D < M", "M > D")
    assert _ast_equivalent("s == x", "x == s")
    assert _ast_equivalent('gender == "男":', "gender == '男'")
    assert _ast_equivalent("elif x < 1:", "elif 1 > x")
    assert _ast_equivalent("while money < 60000:", "while 60000 > money")
    assert _ast_equivalent("return n * f(n - 1)", "return f(n-1) * n")
    assert _ast_equivalent("year += 1", "year = year + 1")
    assert not _ast_equivalent("m + 10", "m + 20")
    assert not _ast_equivalent('"hello world"', '"helloworld"')
    assert not _ast_equivalent("elif x > 0", "elifx>0")


def test_synonym_matching_protects_slash_terms():
    """验证综合分析填空同义词匹配保护 C/S、B/S 并支持顿号分隔，不会误匹配单字母 C 或 B"""
    std_cs = "C/S、客户端服务器、客户端/服务器"
    assert _is_synonym_match("C/S", std_cs)
    assert _is_synonym_match("客户端/服务器", std_cs)
    assert _is_synonym_match("客户机/服务器", std_cs)
    assert not _is_synonym_match("C", std_cs)
    assert not _is_synonym_match("S", std_cs)

    std_complex = "复杂、复杂系统"
    assert _is_synonym_match("复杂", std_complex)
    assert _is_synonym_match("复杂系统", std_complex)


@pytest.mark.asyncio
async def test_python_grading_layer1_and_layer2_ai_fallback():
    """验证 Python 填空第一层 AST 秒判与第二层 AI 阅卷智能体兜底"""
    q = ItExamQuestion(
        id=101,
        section_type="operation",
        question_type="op_python",
        content_hash="py_test_129",
        title="共享单车计费",
        score=10,
        stem_md="共享单车计费程序填空",
        code_template="if t % 30 == ①:\n    m = t//30*1.5\nelse:\n    m = (t//30+②)*1.5\nif c == '是':\n    m = ③",
        answer_json={
            "blanks": [
                {"index": 1, "label": "①", "score": 3, "answers": ["0"]},
                {"index": 2, "label": "②", "score": 3, "answers": ["1"]},
                {"index": 3, "label": "③", "score": 4, "answers": ["m + 20"]},
            ]
        },
    )

    # 第一层：交换律 20 + m 直接满分，无需调用 AI
    res1 = await grade_python_question(None, q, {"1": "0", "2": "1", "3": "20 + m"}, agent_id=None)
    assert res1["earned_score"] == 10
    assert res1["is_correct"] is True

    # 第二层：学生写了异构等价写法 m - (-20)，触发绑定的 AI 智能体复核给满分
    with patch(
        "app.services.it_exam.grading._call_ai_grading_agent",
        new=AsyncMock(
            return_value={
                "blank_scores": [3, 3, 4],
                "blank_comments": ["正确", "正确", "m - (-20) 与 m + 20 数学等价"],
                "overall_feedback": "代码逻辑完全等价，判满分！",
            }
        ),
    ):
        res2 = await grade_python_question(
            None,
            q,
            {"1": "0", "2": "1", "3": "m - (-20)"},
            agent_id=9,
        )
        assert res2["earned_score"] == 10
        assert res2["is_correct"] is True
        assert "等价" in res2["feedback"]


@pytest.mark.asyncio
async def test_python_fractional_blank_weights_keep_missing_blank_partial():
    q = ItExamQuestion(
        id=998, section_type="operation", question_type="op_python", score=4, stem_md="填写代码",
        answer_json={"blanks": [
            {"index": 1, "label": "①", "score": 3.5, "answers": ["1"]},
            {"index": 2, "label": "②", "score": 0.5, "answers": ["2"]},
        ]},
    )
    partial = await grade_python_question(None, q, {"1": "1"})
    assert (partial["earned_score"], partial["max_score"], partial["is_correct"]) == (3, 4, False)
    assert [b["earned_score"] for b in partial["blank_results"]] == [3.5, 0]
    assert [b["max_score"] for b in partial["blank_results"]] == [3.5, 0.5]

    # The equivalent second blank can also earn its configured weight after AI review.
    with patch("app.services.it_exam.grading._call_ai_grading_agent", new=AsyncMock(
        return_value={"blank_scores": [3.5, 0.5]},
    )):
        full = await grade_python_question(None, q, {"1": "1", "2": "1 + 1"}, agent_id=9)
    assert (full["earned_score"], full["max_score"], full["is_correct"]) == (4, 4, True)
    assert [b["earned_score"] for b in full["blank_results"]] == [3.5, 0.5]


@pytest.mark.asyncio
@pytest.mark.parametrize("with_ai", [False, True])
async def test_composite_fractional_subscores_sum_before_quantization(with_ai):
    q = ItExamQuestion(
        id=999, section_type="comprehensive", question_type="composite", score=5, stem_md="材料",
        options_json=[
            {"sub_number": 1, "type": "single", "score": 2.5, "answer": "B"},
            {"sub_number": 2, "type": "fill", "score": 2.5, "answer": ["基准答案"]},
        ],
    )
    with patch("app.services.it_exam.grading._call_ai_grading_agent", new=AsyncMock(
        return_value={"scores": {"2": 2.5}},
    )):
        result = await grade_comprehensive_question(
            None, q, {"1": "B", "2": ["人工复核的等价答案" if with_ai else "基准答案"]},
            agent_id=9 if with_ai else None,
        )
    assert (result["earned_score"], result["max_score"], result["is_correct"]) == (5, 5, True)
    assert [item["earned_score"] for item in result["sub_results"]] == [2.5, 2.5]


@pytest.mark.asyncio
@pytest.mark.parametrize("step_scores,rename,expected", [
    ((3.33, 3.33, 3.34), True, (10, 10, True)),
    ((4.98, 4.98, 0.04), False, (9, 10, False)),
])
async def test_excel_step_weights_are_only_quantized_after_sum(step_scores, rename, expected):
    workbook = openpyxl.Workbook()
    sheet = workbook.active
    sheet.title = "Sheet1"
    sheet.append(["姓名", "成绩"])
    for name, score in (("甲", 80), ("乙", 90), ("丙", 100)):
        sheet.append([name, score])
    sheet["A5"] = "汇总"
    initial = io.BytesIO()
    workbook.save(initial)
    q = ItExamQuestion(
        id=999, question_type="op_excel", score=10, stem_md="核验三步操作",
        asset_blob_b64=base64.b64encode(zlib.compress(initial.getvalue())).decode("ascii"),
        grading_rubric_json={"steps": [
            {"index": 1, "desc": "在 B5 中使用 SUM 函数汇总 B2:B4", "checks": ["formula"], "score": step_scores[0]},
            {"index": 2, "desc": "把第一行行高设为24", "checks": ["format"], "score": step_scores[1]},
            {"index": 3, "desc": "将Sheet1更名为“成绩表”", "checks": ["sheet_name"], "score": step_scores[2]},
        ]},
    )
    sheet["B5"] = "=SUM(B2:B4)"
    sheet.row_dimensions[1].height = 24
    if rename:
        sheet.title = "成绩表"
    submitted = io.BytesIO()
    workbook.save(submitted)
    with patch("app.services.it_exam.grading._call_ai_grading_agent", new=AsyncMock(
        return_value={"step_scores": [0, 0, 0]},
    )):
        result = await grade_uploaded_office_file(None, q, "graded.xlsx", submitted.getvalue(), agent_id=9)
    assert [s["is_correct"] for s in result["step_results"]] == [True, True, rename]
    assert (result["earned_score"], result["max_score"], result["is_correct"]) == expected
    assert [s["earned_score"] for s in result["step_results"]] == [
        step_scores[0], step_scores[1], step_scores[2] if rename else 0,
    ]


@pytest.mark.asyncio
async def test_excel_upload_in_memory_grading_and_zip_unpacking():
    """验证 Excel 上传文件（含外层 .zip 素材包）在内存中即判即焚：原模板或仅重存未修改得 0 分，写入公式与格式后按步得分"""
    wb_init = openpyxl.Workbook()
    ws_init = wb_init.active
    ws_init.title = "Sheet1"
    ws_init["A1"] = "姓名"
    ws_init["B1"] = "成绩1"
    ws_init["C1"] = "成绩2"
    ws_init["A2"], ws_init["B2"], ws_init["C2"] = "张三", 80, 85
    ws_init["A3"], ws_init["B3"], ws_init["C3"] = "李四", 95, 95
    buf_init = io.BytesIO()
    wb_init.save(buf_init)
    init_bytes = buf_init.getvalue()
    init_sha = hashlib.sha256(init_bytes).hexdigest()

    q = ItExamQuestion(
        id=202,
        section_type="operation",
        question_type="op_excel",
        content_hash="xls_test_202",
        title="学生成绩统计表",
        score=10,
        stem_md="(1)将Sheet1更名为“成绩表”；(2)用函数计算总成绩；(3)设置标题加粗居中；(4)按总成绩降序排序。",
        answer_json={},
        asset_blob_b64=base64.b64encode(zlib.compress(init_bytes)).decode("ascii"),
        grading_rubric_json={
            "initial_sha256": init_sha,
            "initial_sheets": ["Sheet1"],
            "steps": [
                {"index": 1, "score": 2.5, "desc": "将Sheet1更名为“成绩表”", "checks": ["sheet_name"]},
                {"index": 2, "score": 2.5, "desc": "用SUM函数计算总成绩", "checks": ["formula"]},
                {"index": 3, "score": 2.5, "desc": "设置标题加粗居中", "checks": ["format"]},
                {"index": 4, "score": 2.5, "desc": "按“总成绩”降序排序", "checks": ["sort"]},
            ],
        },
    )

    # 1. 直接上传未修改的初始模板 -> 0 分
    res_unmodified = await grade_uploaded_office_file(None, q, "成绩表.xlsx", init_bytes, agent_id=None)
    assert res_unmodified["earned_score"] == 0
    assert res_unmodified["is_correct"] is False

    # 2. 正确完成改名、SUM公式、标题加粗并按总成绩降序（李四190在张三165前）-> 满分 10 分
    wb_stu = openpyxl.load_workbook(io.BytesIO(init_bytes))
    ws_stu = wb_stu.active
    ws_stu.title = "成绩表"
    ws_stu["D1"] = "总成绩"
    ws_stu["D1"].font = openpyxl.styles.Font(bold=True, size=16)
    ws_stu["A2"], ws_stu["B2"], ws_stu["C2"], ws_stu["D2"] = "李四", 95, 95, "=SUM(B2:C2)"
    ws_stu["A3"], ws_stu["B3"], ws_stu["C3"], ws_stu["D3"] = "张三", 80, 85, "=SUM(B3:C3)"
    buf_stu = io.BytesIO()
    wb_stu.save(buf_stu)
    stu_bytes = buf_stu.getvalue()

    zip_buf = io.BytesIO()
    with zipfile.ZipFile(zip_buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("成绩表_完成.xlsx", stu_bytes)
        zf.writestr("说明.txt", b"readme")

    res_graded = await grade_uploaded_office_file(None, q, "成绩表素材包.zip", zip_buf.getvalue(), agent_id=None)
    assert res_graded["earned_score"] == 10
    assert res_graded["is_correct"] is True
    assert len(res_graded["step_results"]) == 4


@pytest.mark.asyncio
async def test_comprehensive_question_mixed_subtypes_grading():
    """验证综合分析大题的混合子题（单选/多选/判断/多空填空）判分，且单值不会越界广播到多空"""
    q = ItExamQuestion(
        id=303,
        section_type="comprehensive",
        question_type="composite",
        content_hash="comp_test_303",
        title="网络实验室情境分析",
        score=20,
        stem_md="某校建立了一个网络实验室...",
        options_json=[
            {"sub_number": 1, "type": "judge", "score": 5, "stem": "IP可以动态分配", "answer": True},
            {"sub_number": 2, "type": "fill", "score": 5, "stem": "架构1是①，架构2是②", "answer": ["C/S、客户端/服务器", "B/S、浏览器/服务器"]},
            {"sub_number": 3, "type": "single", "score": 5, "stem": "属于哪种网", "options": [{"label": "A", "text": "LAN"}], "answer": "A"},
            {"sub_number": 4, "type": "multiple", "score": 5, "stem": "用户有哪些", "options": [], "answer": ["A", "B", "D"]},
        ],
        answer_json={},
    )

    res = await grade_comprehensive_question(
        None,
        q,
        {
            "1": True,
            "2": ["客户端/服务器", "B/S"],
            "3": "A",
            "4": ["A", "B", "D"],
        },
        agent_id=None,
    )
    assert res["earned_score"] == 20
    assert res["is_correct"] is True

    # 若第 2 小题（2 空）只填了 1 个值，只能得一半分数（3 分），不能越界广播成满分
    res_partial = await grade_comprehensive_question(
        None,
        q,
        {
            "1": True,
            "2": ["C/S", ""],
            "3": "A",
            "4": ["A", "B", "D"],
        },
        agent_id=None,
    )
    assert res_partial["earned_score"] == 18
    assert res_partial["is_correct"] is False


def test_python_non_commutative_string_and_sequence_concatenation():
    """验证 Python + 运算符仅在可证明数值运算时允许交换律，字符串/序列/未知变量拼接不得误判等价"""
    assert not _ast_equivalent('"a" + "b"', '"b" + "a"')
    assert not _ast_equivalent('"hello" + name', 'name + "hello"')
    assert not _ast_equivalent("str(n % 2) + result", "result + str(n % 2)")
    assert not _ast_equivalent("[1] + temp", "temp + [1]")
    assert not _ast_equivalent("a + b", "b + a")
    assert not _ast_equivalent("s += ch", "s = ch + s")
    assert _ast_equivalent("s += ch", "s = s + ch")
    assert _ast_equivalent("m + 20", "20 + m")
    assert _ast_equivalent("year += 1", "year = 1 + year")
    assert _ast_equivalent("a ** 2 + b ** 2", "b ** 2 + a ** 2")


@pytest.mark.asyncio
async def test_composite_fractional_partial_credit_is_not_rounded_per_subquestion():
    q = ItExamQuestion(
        id=305, section_type="comprehensive", question_type="composite", score=5,
        stem_md="答两道小题", answer_json={},
        options_json=[
            {"sub_number": 1, "type": "multiple", "score": 2.5, "answer": ["A", "B"]},
            {"sub_number": 2, "type": "fill", "score": 2.5, "answer": ["协议", "拓扑"]},
        ],
    )
    partial = await grade_comprehensive_question(None, q, {"1": ["A"], "2": ["协议", ""]})
    assert (partial["earned_score"], partial["max_score"], partial["is_correct"]) == (2, 5, False)
    assert [s["earned_score"] for s in partial["sub_results"]] == [1.25, 1.25]


@pytest.mark.asyncio
async def test_composite_unanswered_subquestion_scores_zero():
    """验证综合题仅作答第 1 小题时，未作答的第 2 小题不会通过 0-based 下标回退沿用第 1 小题答案"""
    q = ItExamQuestion(
        id=304,
        section_type="comprehensive",
        question_type="composite",
        content_hash="comp_test_304",
        title="未答小题不串题回归",
        score=10,
        stem_md="测试材料",
        options_json=[
            {"sub_number": 1, "type": "single", "score": 5, "stem": "题1", "answer": "A"},
            {"sub_number": 2, "type": "single", "score": 5, "stem": "题2", "answer": "A"},
        ],
        answer_json={},
    )
    res = await grade_comprehensive_question(None, q, {"1": "A"}, agent_id=None)
    assert res["earned_score"] == 5
    assert res["sub_results"][0]["is_correct"] is True
    assert res["sub_results"][1]["is_correct"] is False
    assert res["sub_results"][1]["earned_score"] == 0
    assert res["sub_results"][1]["student_answer"] is None


@pytest.mark.asyncio
async def test_excel_sort_requires_actual_ordering_not_remark_edit():
    """复现并验证：要求按成绩降序，实际仍是 80、95，仅修改一格备注不得拿排序分"""
    wb_init = openpyxl.Workbook()
    ws = wb_init.active
    ws.title = "Sheet1"
    ws["A1"], ws["B1"], ws["C1"] = "姓名", "成绩", "备注"
    ws["A2"], ws["B2"], ws["C2"] = "甲", 80, ""
    ws["A3"], ws["B3"], ws["C3"] = "乙", 95, ""
    buf_init = io.BytesIO()
    wb_init.save(buf_init)
    init_bytes = buf_init.getvalue()

    q = ItExamQuestion(
        id=203,
        section_type="operation",
        question_type="op_excel",
        content_hash="xls_sort_203",
        title="按成绩降序排序",
        score=10,
        stem_md="按成绩降序排列",
        answer_json={},
        asset_blob_b64=base64.b64encode(zlib.compress(init_bytes)).decode("ascii"),
        grading_rubric_json={
            "initial_sha256": hashlib.sha256(init_bytes).hexdigest(),
            "initial_sheets": ["Sheet1"],
            "steps": [{"index": 1, "score": 10.0, "desc": "按“成绩”降序排序", "checks": ["sort"]}],
        },
    )

    # 仅改一格备注，成绩仍为 80、95（未降序）-> 必须 0 分
    wb_cheat = openpyxl.load_workbook(io.BytesIO(init_bytes))
    wb_cheat.active["C2"] = "已看"
    buf_cheat = io.BytesIO()
    wb_cheat.save(buf_cheat)
    res_cheat = await grade_uploaded_office_file(None, q, "cheat.xlsx", buf_cheat.getvalue(), agent_id=None)
    assert res_cheat["earned_score"] == 0
    assert res_cheat["is_correct"] is False

    # 真正按成绩降序排列（95 在 80 前）-> 满分 10 分
    wb_ok = openpyxl.load_workbook(io.BytesIO(init_bytes))
    ws_ok = wb_ok.active
    ws_ok["A2"], ws_ok["B2"] = "乙", 95
    ws_ok["A3"], ws_ok["B3"] = "甲", 80
    buf_ok = io.BytesIO()
    wb_ok.save(buf_ok)
    res_ok = await grade_uploaded_office_file(None, q, "sorted.xlsx", buf_ok.getvalue(), agent_id=None)
    assert res_ok["earned_score"] == 10
    assert res_ok["is_correct"] is True


@pytest.mark.asyncio
async def test_access_structural_grading_rejects_text_noise_and_verifies_real_changes():
    """验证 Access 判分通过 JET4/ACE12 真实表/主键/记录结构核验，修改无关文本碎片不得拿主键、排序和删除分"""
    import struct

    with gzip.open(SEED_FILE, "rt", encoding="utf-8") as gz:
        payload = json.load(gz)
    user_db_q = next(
        q for q in payload["questions"] if q["question_type"] == "op_access" and q.get("asset_filename") == "UserData.accdb"
    )
    car_db_q = next(
        q for q in payload["questions"] if q["question_type"] == "op_access" and q.get("asset_filename") == "汽车时刻表.accdb"
    )
    user_raw = zlib.decompress(base64.b64decode(user_db_q["asset_blob_b64"]))
    car_raw = zlib.decompress(base64.b64decode(car_db_q["asset_blob_b64"]))

    # 1. 仅在尾部写入无关 UTF-16 文本碎片，未改任何表结构/主键/排序/删除 -> 全部步骤必须 0 分
    q_strict = ItExamQuestion(
        id=401,
        section_type="operation",
        question_type="op_access",
        content_hash="acc_strict_401",
        title="Access结构核验",
        score=9,
        stem_md="主键、删除、排序核验",
        answer_json={},
        asset_blob_b64=base64.b64encode(zlib.compress(car_raw)).decode("ascii"),
        grading_rubric_json={
            "initial_sha256": hashlib.sha256(car_raw).hexdigest(),
            "steps": [
                {"index": 1, "score": 3.0, "desc": "将字段“车牌号码”设为主键", "check_type": "primary_key"},
                {"index": 2, "score": 3.0, "desc": "按“发车时间”降序排序", "check_type": "sort_records"},
                {"index": 3, "score": 3.0, "desc": "删除一条记录", "check_type": "delete_record"},
            ],
        },
    )
    noisy_car = bytearray(car_raw)
    noisy_car.extend("无关备注噪声文本".encode("utf-16-le"))
    res_noise = await grade_uploaded_office_file(None, q_strict, "noise.accdb", bytes(noisy_car), agent_id=None)
    assert res_noise["earned_score"] == 0
    assert all(not sr["is_correct"] for sr in res_noise["step_results"])

    # 2. 在 UserData.accdb 的“用户信息”真实数据页中将含“李某华”的记录标记删除位 0x4000 -> 删除步骤得分
    q_del = ItExamQuestion(
        id=402,
        section_type="operation",
        question_type="op_access",
        content_hash="acc_del_402",
        title="Access删除目标记录",
        score=10,
        stem_md="删除李某华",
        answer_json={},
        asset_blob_b64=base64.b64encode(zlib.compress(user_raw)).decode("ascii"),
        grading_rubric_json={
            "initial_sha256": hashlib.sha256(user_raw).hexdigest(),
            "steps": [
                {"index": 1, "score": 10.0, "desc": "在“用户信息”表中，删除姓名为“李某华”的记录", "check_type": "delete_record"}
            ],
        },
    )
    mutated = bytearray(user_raw)
    page_size = 4096
    marked = False
    for pno in range(len(mutated) // page_size):
        pg_off = pno * page_size
        if mutated[pg_off] == 0x01 and mutated[pg_off + 1] == 0x01:
            rc = struct.unpack("<H", mutated[pg_off + 12 : pg_off + 14])[0]
            for r_i in range(rc):
                ptr_off = pg_off + 14 + r_i * 2
                s_raw = struct.unpack("<H", mutated[ptr_off : ptr_off + 2])[0]
                if s_raw & 0xC000:
                    continue
                r_start = s_raw & 0x0FFF
                r_end = page_size if r_i == 0 else (struct.unpack("<H", mutated[ptr_off - 2 : ptr_off])[0] & 0x0FFF)
                rec_bytes = bytes(mutated[pg_off + r_start : pg_off + r_end])
                if "李某华".encode("utf-16-le") in rec_bytes:
                    struct.pack_into("<H", mutated, ptr_off, s_raw | 0x4000)
                    marked = True
    assert marked is True
    res_del = await grade_uploaded_office_file(None, q_del, "UserData.accdb", bytes(mutated), agent_id=None)
    assert res_del["earned_score"] == 10
    assert res_del["is_correct"] is True

    # 3. 损坏/截断文件必须标记 parse_error=True，防止覆盖已有有效答卷成绩
    res_bad = await grade_uploaded_office_file(None, q_del, "bad.accdb", b"Standard ACE DB\x00truncated", agent_id=None)
    assert res_bad.get("parse_error") is True
    assert res_bad["earned_score"] == 0


@pytest.mark.asyncio
async def test_excel_formula_target_cell_and_filter_class_criteria_strict():
    """复现并验证：要求在 B5 汇总成绩只在 E7 填 SUM 得 0 分；要求筛选一班却筛成二班得 0 分"""
    wb_init = openpyxl.Workbook()
    ws = wb_init.active
    ws.title = "Sheet1"
    ws.append(["姓名", "成绩", "班级"])
    ws.append(["甲", 80, "一班"])
    ws.append(["乙", 90, "一班"])
    ws.append(["丙", 70, "二班"])
    buf_init = io.BytesIO()
    wb_init.save(buf_init)
    init_bytes = buf_init.getvalue()
    init_b64 = base64.b64encode(zlib.compress(init_bytes)).decode("ascii")
    init_sha = hashlib.sha256(init_bytes).hexdigest()

    q_formula = ItExamQuestion(
        id=204,
        section_type="operation",
        question_type="op_excel",
        content_hash="xls_formula_b5_204",
        title="B5 汇总成绩",
        score=10,
        stem_md="在 B5 使用 SUM 函数汇总成绩",
        answer_json={},
        asset_blob_b64=init_b64,
        grading_rubric_json={
            "initial_sha256": init_sha,
            "initial_sheets": ["Sheet1"],
            "steps": [{"index": 1, "score": 10.0, "desc": "在 B5 中使用 SUM 函数汇总成绩", "checks": ["formula"]}],
        },
    )

    # 仅在 E7 填无关的 SUM -> 必须 0 分
    wb_wrong_cell = openpyxl.load_workbook(io.BytesIO(init_bytes))
    wb_wrong_cell.active["E7"] = "=SUM(B2:B4)"
    buf_wc = io.BytesIO()
    wb_wrong_cell.save(buf_wc)
    res_wc = await grade_uploaded_office_file(None, q_formula, "wrong_cell.xlsx", buf_wc.getvalue(), agent_id=None)
    assert res_wc["earned_score"] == 0

    # 在 B5 正确填入 =SUM(B2:B4) -> 满分 10 分
    wb_right_cell = openpyxl.load_workbook(io.BytesIO(init_bytes))
    wb_right_cell.active["B5"] = "=SUM(B2:B4)"
    buf_rc = io.BytesIO()
    wb_right_cell.save(buf_rc)
    res_rc = await grade_uploaded_office_file(None, q_formula, "right_cell.xlsx", buf_rc.getvalue(), agent_id=None)
    assert res_rc["earned_score"] == 10

    q_filter = ItExamQuestion(
        id=205,
        section_type="operation",
        question_type="op_excel",
        content_hash="xls_filter_c1_205",
        title="筛选一班",
        score=10,
        stem_md="筛选出一班的记录",
        answer_json={},
        asset_blob_b64=init_b64,
        grading_rubric_json={
            "initial_sha256": init_sha,
            "initial_sheets": ["Sheet1"],
            "steps": [{"index": 1, "score": 10.0, "desc": "筛选出“一班”的记录", "checks": ["filter"]}],
        },
    )

    # 筛成“二班”（设置筛选条件为二班并隐藏一班行）-> 必须 0 分
    wb_wrong_cls = openpyxl.load_workbook(io.BytesIO(init_bytes))
    ws_wc = wb_wrong_cls.active
    ws_wc.auto_filter.ref = "A1:C4"
    ws_wc.auto_filter.add_filter_column(2, ["二班"])
    ws_wc.row_dimensions[2].hidden = True
    ws_wc.row_dimensions[3].hidden = True
    buf_wf = io.BytesIO()
    wb_wrong_cls.save(buf_wf)
    res_wf = await grade_uploaded_office_file(None, q_filter, "wrong_class.xlsx", buf_wf.getvalue(), agent_id=None)
    assert res_wf["earned_score"] == 0

    # 正确筛选“一班”（设置筛选条件为一班并隐藏二班行）-> 满分 10 分
    wb_right_cls = openpyxl.load_workbook(io.BytesIO(init_bytes))
    ws_rc = wb_right_cls.active
    ws_rc.auto_filter.ref = "A1:C4"
    ws_rc.auto_filter.add_filter_column(2, ["一班"])
    ws_rc.row_dimensions[4].hidden = True
    buf_rf = io.BytesIO()
    wb_right_cls.save(buf_rf)
    res_rf = await grade_uploaded_office_file(None, q_filter, "right_class.xlsx", buf_rf.getvalue(), agent_id=None)
    assert res_rf["earned_score"] == 10

    # 同时勾选“一班”和“二班”（未实际筛选缩小范围）-> 必须 0 分
    wb_both_cls = openpyxl.load_workbook(io.BytesIO(init_bytes))
    ws_bc = wb_both_cls.active
    ws_bc.auto_filter.ref = "A1:C4"
    ws_bc.auto_filter.add_filter_column(2, ["一班", "二班"])
    buf_bc = io.BytesIO()
    wb_both_cls.save(buf_bc)
    res_bc = await grade_uploaded_office_file(None, q_filter, "both_class.xlsx", buf_bc.getvalue(), agent_id=None)
    assert res_bc["earned_score"] == 0


@pytest.mark.asyncio
async def test_excel_multicondition_filter_and_chinese_adjacent_range_and_func():
    """复核中文紧邻区域/函数名、双数值筛选条件（PM2.5>25且臭氧<150）及数字子串防误判（1班≠11班）"""
    wb_init = openpyxl.Workbook()
    ws = wb_init.active
    ws.title = "空气质量"
    ws.append(["城市", "PM2.5", "臭氧"])
    ws.append(["甲城", 30, 120])
    ws.append(["乙城", 35, 180])
    ws.append(["丙城", 18, 110])
    buf_i = io.BytesIO()
    wb_init.save(buf_i)
    init_bytes = buf_i.getvalue()
    init_b64 = base64.b64encode(zlib.compress(init_bytes)).decode("ascii")
    init_sha = hashlib.sha256(init_bytes).hexdigest()

    q_multi = ItExamQuestion(
        id=206,
        section_type="operation",
        question_type="op_excel",
        content_hash="xls_multi_cond_206",
        title="空气质量双条件筛选",
        score=10,
        stem_md="筛选PM2.5>25且臭氧<150的城市",
        answer_json={},
        asset_blob_b64=init_b64,
        grading_rubric_json={
            "initial_sha256": init_sha,
            "initial_sheets": ["空气质量"],
            "steps": [
                {
                    "index": 1,
                    "score": 10.0,
                    "desc": "在工作表“空气质量”中，筛选出“PM2.5含量大于25且臭氧含量小于150”的城市",
                    "checks": ["filter"],
                }
            ],
        },
    )

    # 只隐藏丙城（仅满足 PM2.5>25，但未满足 臭氧<150，乙城臭氧=180仍可见）-> 必须 0 分
    wb_half = openpyxl.load_workbook(io.BytesIO(init_bytes))
    ws_h = wb_half["空气质量"]
    ws_h.auto_filter.ref = "A1:C4"
    ws_h.row_dimensions[4].hidden = True
    buf_h = io.BytesIO()
    wb_half.save(buf_h)
    res_h = await grade_uploaded_office_file(None, q_multi, "half_filter.xlsx", buf_h.getvalue(), agent_id=None)
    assert res_h["earned_score"] == 0

    # 同时隐藏乙城和丙城，仅保留甲城（30>25 且 120<150）-> 满分 10 分
    wb_ok = openpyxl.load_workbook(io.BytesIO(init_bytes))
    ws_ok = wb_ok["空气质量"]
    ws_ok.auto_filter.ref = "A1:C4"
    ws_ok.row_dimensions[3].hidden = True
    ws_ok.row_dimensions[4].hidden = True
    buf_ok = io.BytesIO()
    wb_ok.save(buf_ok)
    res_ok = await grade_uploaded_office_file(None, q_multi, "ok_filter.xlsx", buf_ok.getvalue(), agent_id=None)
    assert res_ok["earned_score"] == 10

    # 中文紧邻函数名与合并区域（无空格）：用 AVERAGE 冒充 SUM、合并错区域必须 0 分
    q_cn = ItExamQuestion(
        id=207,
        section_type="operation",
        question_type="op_excel",
        content_hash="xls_cn_boundary_207",
        title="中文紧邻函数与合并区域",
        score=10,
        stem_md="合并A1:C1并在B5用SUM求和",
        answer_json={},
        asset_blob_b64=init_b64,
        grading_rubric_json={
            "initial_sha256": init_sha,
            "initial_sheets": ["空气质量"],
            "steps": [
                {"index": 1, "score": 5.0, "desc": "将单元格区域A1:C1合并居中", "checks": ["format"]},
                {"index": 2, "score": 5.0, "desc": "在B5单元格使用SUM函数计算PM2.5总和", "checks": ["formula"]},
            ],
        },
    )
    wb_bad_cn = openpyxl.load_workbook(io.BytesIO(init_bytes))
    wb_bad_cn["空气质量"].merge_cells("D1:E1")
    wb_bad_cn["空气质量"]["B5"] = "=AVERAGE(B2:B4)"
    buf_bcn = io.BytesIO()
    wb_bad_cn.save(buf_bcn)
    res_bcn = await grade_uploaded_office_file(None, q_cn, "bad_cn.xlsx", buf_bcn.getvalue(), agent_id=None)
    assert res_bcn["earned_score"] == 0

    wb_good_cn = openpyxl.load_workbook(io.BytesIO(init_bytes))
    wb_good_cn["空气质量"].merge_cells("A1:C1")
    wb_good_cn["空气质量"]["B5"] = "=SUM(B2:B4)"
    buf_gcn = io.BytesIO()
    wb_good_cn.save(buf_gcn)
    res_gcn = await grade_uploaded_office_file(None, q_cn, "good_cn.xlsx", buf_gcn.getvalue(), agent_id=None)
    assert res_gcn["earned_score"] == 10

    # 数字班级防子串误判：要求“1班”但筛成“11班”必须 0 分
    q_cls1 = ItExamQuestion(
        id=208,
        section_type="operation",
        question_type="op_excel",
        content_hash="xls_cls_1_208",
        title="筛选1班",
        score=10,
        stem_md="筛选出“1班”的学生记录",
        answer_json={},
        asset_blob_b64=init_b64,
        grading_rubric_json={
            "initial_sha256": init_sha,
            "initial_sheets": ["空气质量"],
            "steps": [{"index": 1, "score": 10.0, "desc": "筛选出“1班”的学生记录", "checks": ["filter"]}],
        },
    )
    wb_cls11 = openpyxl.load_workbook(io.BytesIO(init_bytes))
    wb_cls11["空气质量"].auto_filter.ref = "A1:C4"
    wb_cls11["空气质量"].auto_filter.add_filter_column(0, ["11班"])
    buf_c11 = io.BytesIO()
    wb_cls11.save(buf_c11)
    res_c11 = await grade_uploaded_office_file(None, q_cls1, "cls11.xlsx", buf_c11.getvalue(), agent_id=None)
    assert res_c11["earned_score"] == 0


@pytest.mark.asyncio
async def test_excel_formula_source_range_and_filter_target_column_binding():
    """复现并验证：B5 汇总错列 D2:D4 得 0 分；两项筛选阈值填对但设在无关列得 0 分"""
    from openpyxl.worksheet.filters import CustomFilter, CustomFilters, FilterColumn

    wb_init = openpyxl.Workbook()
    ws = wb_init.active
    ws.title = "Sheet1"
    ws.append(["姓名", "成绩", "班级", "干扰列"])
    ws.append(["甲", 80, "一班", 10])
    ws.append(["乙", 90, "一班", 20])
    ws.append(["丙", 70, "二班", 30])
    buf_i = io.BytesIO()
    wb_init.save(buf_i)
    init_bytes = buf_i.getvalue()
    init_b64 = base64.b64encode(zlib.compress(init_bytes)).decode("ascii")
    init_sha = hashlib.sha256(init_bytes).hexdigest()

    # 1a. 明确要求在 B5 汇总 B2:B4 -> 在 B5 汇总 D2:D4 必须 0 分，汇总 B2:D4 也 0 分，汇总 B2:B4 满分
    q_explicit_range = ItExamQuestion(
        id=209,
        section_type="operation",
        question_type="op_excel",
        content_hash="xls_src_range_209",
        title="B5 汇总 B2:B4",
        score=10,
        stem_md="在 B5 使用 SUM 函数汇总 B2:B4",
        answer_json={},
        asset_blob_b64=init_b64,
        grading_rubric_json={
            "initial_sha256": init_sha,
            "initial_sheets": ["Sheet1"],
            "steps": [{"index": 1, "score": 10.0, "desc": "在 B5 使用 SUM 函数汇总 B2:B4", "checks": ["formula"]}],
        },
    )
    for bad_formula in ("=SUM(D2:D4)", "=SUM(B2:D4)", "=SUM(B2:B3)"):
        wb_bad = openpyxl.load_workbook(io.BytesIO(init_bytes))
        wb_bad.active["B5"] = bad_formula
        b = io.BytesIO()
        wb_bad.save(b)
        res_bad = await grade_uploaded_office_file(None, q_explicit_range, "bad.xlsx", b.getvalue(), agent_id=None)
        assert res_bad["earned_score"] == 0, f"错范围公式 {bad_formula} 不得得分"

    wb_good = openpyxl.load_workbook(io.BytesIO(init_bytes))
    wb_good.active["B5"] = "=SUM(B2:B4)"
    b_ok = io.BytesIO()
    wb_good.save(b_ok)
    res_good = await grade_uploaded_office_file(None, q_explicit_range, "good.xlsx", b_ok.getvalue(), agent_id=None)
    assert res_good["earned_score"] == 10

    # 1b. 未写明 B2:B4 只写“在 B5 使用 SUM 汇总成绩” -> 在 B5 写 =SUM(D2:D4) 同样必须 0 分
    q_hdr_col = ItExamQuestion(
        id=210,
        section_type="operation",
        question_type="op_excel",
        content_hash="xls_hdr_col_210",
        title="B5 汇总成绩",
        score=10,
        stem_md="在 B5 使用 SUM 函数汇总成绩",
        answer_json={},
        asset_blob_b64=init_b64,
        grading_rubric_json={
            "initial_sha256": init_sha,
            "initial_sheets": ["Sheet1"],
            "steps": [{"index": 1, "score": 10.0, "desc": "在 B5 中使用 SUM 函数汇总成绩", "checks": ["formula"]}],
        },
    )
    wb_wrong_col = openpyxl.load_workbook(io.BytesIO(init_bytes))
    wb_wrong_col.active["B5"] = "=SUM(D2:D4)"
    b_wc = io.BytesIO()
    wb_wrong_col.save(b_wc)
    res_wc = await grade_uploaded_office_file(None, q_hdr_col, "wrong_col.xlsx", b_wc.getvalue(), agent_id=None)
    assert res_wc["earned_score"] == 0

    # 2. 双数值筛选条件：两项阈值都填对但都设在无关列 -> 必须 0 分；设在对应列 -> 满分 10 分
    wb_air = openpyxl.Workbook()
    ws_air = wb_air.active
    ws_air.title = "空气质量"
    ws_air.append(["城市", "PM2.5", "臭氧", "无关列1", "无关列2"])
    ws_air.append(["甲城", 30, 120, 40, 100])
    ws_air.append(["乙城", 35, 180, 10, 200])
    ws_air.append(["丙城", 18, 110, 50, 90])
    buf_air = io.BytesIO()
    wb_air.save(buf_air)
    air_bytes = buf_air.getvalue()
    q_air = ItExamQuestion(
        id=211,
        section_type="operation",
        question_type="op_excel",
        content_hash="xls_filter_cols_211",
        title="空气质量双条件列绑定",
        score=10,
        stem_md="筛选 PM2.5>25 且臭氧<150",
        answer_json={},
        asset_blob_b64=base64.b64encode(zlib.compress(air_bytes)).decode("ascii"),
        grading_rubric_json={
            "initial_sha256": hashlib.sha256(air_bytes).hexdigest(),
            "initial_sheets": ["空气质量"],
            "steps": [
                {
                    "index": 1,
                    "score": 10.0,
                    "desc": "在工作表“空气质量”中，筛选出“PM2.5含量大于25且臭氧含量小于150”的城市",
                    "checks": ["filter"],
                }
            ],
        },
    )

    # 错误：把 >25 设在 无关列1 (colId=3)，<150 设在 无关列2 (colId=4)
    wb_wrong_fc = openpyxl.load_workbook(io.BytesIO(air_bytes))
    ws_wfc = wb_wrong_fc["空气质量"]
    ws_wfc.auto_filter.ref = "A1:E4"
    ws_wfc.auto_filter.filterColumn.append(
        FilterColumn(colId=3, customFilters=CustomFilters(customFilter=[CustomFilter(operator="greaterThan", val="25")]))
    )
    ws_wfc.auto_filter.filterColumn.append(
        FilterColumn(colId=4, customFilters=CustomFilters(customFilter=[CustomFilter(operator="lessThan", val="150")]))
    )
    buf_wfc = io.BytesIO()
    wb_wrong_fc.save(buf_wfc)
    res_wfc = await grade_uploaded_office_file(None, q_air, "wrong_fc.xlsx", buf_wfc.getvalue(), agent_id=None)
    assert res_wfc["earned_score"] == 0

    # 正确：把 >25 设在 PM2.5 (B1:E4 中 colId=0 -> abs_col_idx=1)，<150 设在 臭氧 (colId=1 -> abs_col_idx=2)
    wb_right_fc = openpyxl.load_workbook(io.BytesIO(air_bytes))
    ws_rfc = wb_right_fc["空气质量"]
    ws_rfc.auto_filter.ref = "B1:E4"
    ws_rfc.auto_filter.filterColumn.append(
        FilterColumn(colId=0, customFilters=CustomFilters(customFilter=[CustomFilter(operator="greaterThan", val="25")]))
    )
    ws_rfc.auto_filter.filterColumn.append(
        FilterColumn(colId=1, customFilters=CustomFilters(customFilter=[CustomFilter(operator="lessThan", val="150")]))
    )
    buf_rfc = io.BytesIO()
    wb_right_fc.save(buf_rfc)
    res_rfc = await grade_uploaded_office_file(None, q_air, "right_fc.xlsx", buf_rfc.getvalue(), agent_id=None)
    assert res_rfc["earned_score"] == 10


@pytest.mark.asyncio
async def test_excel_cross_sheet_formula_and_short_autofilter_range_rejected():
    """复现并验证：正确格子汇总另一张工作表数据得 0 分；筛选条件和列都正确但选区漏掉应隐藏记录也得 0 分"""
    from openpyxl.worksheet.filters import CustomFilter, CustomFilters, FilterColumn

    # 1. 多工作表公式防跨表汇总误判
    wb_multi = openpyxl.Workbook()
    ws1 = wb_multi.active
    ws1.title = "Sheet1"
    ws1.append(["姓名", "成绩"])
    ws1.append(["甲", 80])
    ws1.append(["乙", 90])
    ws1.append(["丙", 70])
    ws2 = wb_multi.create_sheet("Sheet2")
    ws2.append(["姓名", "成绩"])
    ws2.append(["丁", 1])
    ws2.append(["戊", 2])
    ws2.append(["己", 3])
    ws3 = wb_multi.create_sheet("辅助表")
    ws3.append(["姓名", "成绩"])
    ws3.append(["庚", 4])
    ws3.append(["辛", 5])
    ws3.append(["壬", 6])
    buf_m = io.BytesIO()
    wb_multi.save(buf_m)
    multi_bytes = buf_m.getvalue()

    q_cross = ItExamQuestion(
        id=212,
        section_type="operation",
        question_type="op_excel",
        content_hash="xls_cross_sheet_212",
        title="B5 汇总本表成绩",
        score=10,
        stem_md="在 B5 使用 SUM 函数汇总 B2:B4",
        answer_json={},
        asset_blob_b64=base64.b64encode(zlib.compress(multi_bytes)).decode("ascii"),
        grading_rubric_json={
            "initial_sha256": hashlib.sha256(multi_bytes).hexdigest(),
            "initial_sheets": ["Sheet1", "Sheet2", "辅助表"],
            "steps": [{"index": 1, "score": 10.0, "desc": "在 B5 中使用 SUM 函数汇总 B2:B4", "checks": ["formula"]}],
        },
    )
    for bad_cross in ("=SUM(Sheet2!B2:B4)", "=SUM('辅助表'!B2:B4)", "=SUM(Sheet1:Sheet2!B2:B4)", "=SUM(Sheet2!B:B)"):
        wb_c = openpyxl.load_workbook(io.BytesIO(multi_bytes))
        wb_c["Sheet1"]["B5"] = bad_cross
        b_c = io.BytesIO()
        wb_c.save(b_c)
        res_c = await grade_uploaded_office_file(None, q_cross, "cross.xlsx", b_c.getvalue(), agent_id=None)
        assert res_c["earned_score"] == 0, f"跨表公式 {bad_cross} 不得得分"

    for good_same in ("=SUM(B2:B4)", "=SUM(Sheet1!B2:B4)", "=SUM('Sheet1'!$B$2:$B$4)"):
        wb_ok = openpyxl.load_workbook(io.BytesIO(multi_bytes))
        wb_ok["Sheet1"]["B5"] = good_same
        b_ok = io.BytesIO()
        wb_ok.save(b_ok)
        res_ok = await grade_uploaded_office_file(None, q_cross, "same.xlsx", b_ok.getvalue(), agent_id=None)
        assert res_ok["earned_score"] == 10, f"同表公式 {good_same} 应得满分"

    # 2. 筛选条件和列都正确，但选区过短漏掉末尾两条应隐藏记录 -> 必须 0 分
    wb_air = openpyxl.Workbook()
    ws_air = wb_air.active
    ws_air.title = "空气质量"
    ws_air.append(["城市", "PM2.5", "臭氧"])
    ws_air.append(["甲城", 30, 120])  # 满足
    ws_air.append(["乙城", 35, 180])  # 应隐藏
    ws_air.append(["丙城", 18, 110])  # 应隐藏
    buf_air = io.BytesIO()
    wb_air.save(buf_air)
    air_bytes = buf_air.getvalue()

    q_short_af = ItExamQuestion(
        id=213,
        section_type="operation",
        question_type="op_excel",
        content_hash="xls_short_af_213",
        title="空气质量完整选区筛选",
        score=10,
        stem_md="筛选 PM2.5>25 且臭氧<150",
        answer_json={},
        asset_blob_b64=base64.b64encode(zlib.compress(air_bytes)).decode("ascii"),
        grading_rubric_json={
            "initial_sha256": hashlib.sha256(air_bytes).hexdigest(),
            "initial_sheets": ["空气质量"],
            "steps": [
                {
                    "index": 1,
                    "score": 10.0,
                    "desc": "在工作表“空气质量”中，筛选出“PM2.5含量大于25且臭氧含量小于150”的城市",
                    "checks": ["filter"],
                }
            ],
        },
    )
    wb_short = openpyxl.load_workbook(io.BytesIO(air_bytes))
    ws_short = wb_short["空气质量"]
    ws_short.auto_filter.ref = "A1:C2"  # 漏掉第 3、4 行两条应隐藏记录
    ws_short.auto_filter.filterColumn.append(
        FilterColumn(colId=1, customFilters=CustomFilters(customFilter=[CustomFilter(operator="greaterThan", val="25")]))
    )
    ws_short.auto_filter.filterColumn.append(
        FilterColumn(colId=2, customFilters=CustomFilters(customFilter=[CustomFilter(operator="lessThan", val="150")]))
    )
    buf_short = io.BytesIO()
    wb_short.save(buf_short)
    res_short = await grade_uploaded_office_file(None, q_short_af, "short_af.xlsx", buf_short.getvalue(), agent_id=None)
    assert res_short["earned_score"] == 0

    # 覆盖全部数据行 A1:C4 且条件/列正确 -> 满分 10 分
    wb_full = openpyxl.load_workbook(io.BytesIO(air_bytes))
    ws_full = wb_full["空气质量"]
    ws_full.auto_filter.ref = "A1:C4"
    ws_full.auto_filter.filterColumn.append(
        FilterColumn(colId=1, customFilters=CustomFilters(customFilter=[CustomFilter(operator="greaterThan", val="25")]))
    )
    ws_full.auto_filter.filterColumn.append(
        FilterColumn(colId=2, customFilters=CustomFilters(customFilter=[CustomFilter(operator="lessThan", val="150")]))
    )
    ws_full.row_dimensions[3].hidden = True
    ws_full.row_dimensions[4].hidden = True
    buf_full = io.BytesIO()
    wb_full.save(buf_full)
    res_full = await grade_uploaded_office_file(None, q_short_af, "full_af.xlsx", buf_full.getvalue(), agent_id=None)
    assert res_full["earned_score"] == 10


@pytest.mark.asyncio
async def test_c9_python_and_office_grading_scale_and_clamp_to_question_score():
    """C9 回归：op_python 与 Office 判分须按 question.score 等比缩放并钳制到 [0, question.score]，且不致模拟卷总分溢出"""
    from sqlalchemy.dialects.postgresql import JSONB
    from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
    from sqlalchemy.ext.compiler import compiles

    from app.models.agents import AIAgent
    from app.models.core import FeatureFlag, User
    from app.models.it.exam import (
        ItExamAttempt,
        ItExamKnowledgePoint,
        ItExamPaper,
        ItExamStudentMastery,
    )
    from app.schemas.it.exam import DrawPracticeRequest, SubmitAttemptRequest
    from app.services.it_exam import service as exam_service

    @compiles(JSONB, "sqlite")
    def _compile_jsonb_sqlite(_type, _compiler, **_kw):
        return "JSON"

    # 1. op_python 顶层分值从 10 调至 14（各空分值仍和为 10）-> 全对得 14/14 且 is_correct=True
    q_py_up = ItExamQuestion(
        id=901,
        section_type="operation",
        question_type="op_python",
        content_hash="c9_py_up_14",
        title="Python 改分 14",
        score=14,
        stem_md="完成三处填空",
        code_template="a = ①\nb = ②\nc = ③",
        answer_json={
            "blanks": [
                {"index": 1, "label": "①", "score": 3, "answers": ["1"]},
                {"index": 2, "label": "②", "score": 3, "answers": ["2"]},
                {"index": 3, "label": "③", "score": 4, "answers": ["3"]},
            ]
        },
    )
    res_up_full = await grade_python_question(None, q_py_up, {"1": "1", "2": "2", "3": "3"}, agent_id=None)
    assert res_up_full["earned_score"] == 14
    assert res_up_full["max_score"] == 14
    assert res_up_full["is_correct"] is True

    res_up_partial = await grade_python_question(None, q_py_up, {"1": "1", "2": "x", "3": "x"}, agent_id=None)
    assert res_up_partial["earned_score"] == 4
    assert res_up_partial["max_score"] == 14
    assert res_up_partial["is_correct"] is False

    # 2. op_python 各空分值和为 14 或 25，而顶层 question.score=10 -> 必须缩放并钳制到 10/10
    q_py_sum14 = ItExamQuestion(
        id=902,
        section_type="operation",
        question_type="op_python",
        content_hash="c9_py_sum14",
        title="Python 空和 14 顶层 10",
        score=10,
        stem_md="两空",
        code_template="a = ①\nb = ②",
        answer_json={
            "blanks": [
                {"index": 1, "label": "①", "score": 7, "answers": ["x + 1"]},
                {"index": 2, "label": "②", "score": 7, "answers": ["y + 1"]},
            ]
        },
    )
    res_sum14_full = await grade_python_question(None, q_py_sum14, {"1": "x + 1", "2": "y + 1"}, agent_id=None)
    assert res_sum14_full["earned_score"] == 10
    assert res_sum14_full["max_score"] == 10
    assert res_sum14_full["is_correct"] is True
    res_sum14_half = await grade_python_question(None, q_py_sum14, {"1": "x + 1", "2": "0"}, agent_id=None)
    assert res_sum14_half["earned_score"] == 5
    assert res_sum14_half["is_correct"] is False

    q_py_sum25 = ItExamQuestion(
        id=903,
        section_type="operation",
        question_type="op_python",
        content_hash="c9_py_sum25",
        title="Python 空和 25 顶层 10",
        score=10,
        stem_md="两空",
        code_template="a = ①\nb = ②",
        answer_json={
            "blanks": [
                {"index": 1, "label": "①", "score": 14, "answers": ["a + 1"]},
                {"index": 2, "label": "②", "score": 11, "answers": ["b + 1"]},
            ]
        },
    )
    res_sum25_part = await grade_python_question(None, q_py_sum25, {"1": "a + 1", "2": "wrong"}, agent_id=None)
    assert res_sum25_part["earned_score"] == 6
    assert res_sum25_part["max_score"] == 10
    assert res_sum25_part["is_correct"] is False
    res_sum25_full = await grade_python_question(None, q_py_sum25, {"1": "a + 1", "2": "b + 1"}, agent_id=None)
    assert res_sum25_full["earned_score"] == 10
    assert res_sum25_full["max_score"] == 10
    assert res_sum25_full["is_correct"] is True

    # 3. 模拟卷交卷验证：空和 25、题分 10 的 Python 题 + 2 分单选 = 12 分满分，不得溢出超过 12 分
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    try:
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
        sf = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
        async with sf() as db:
            db.add(User(id=910, username="stu_c9", hashed_password="x", role_code="student", full_name="测试生", is_active=True))
            q_ch = ItExamQuestion(
                id=911,
                section_type="choice",
                question_type="single",
                content_hash="c9_choice_2",
                title="单选2分",
                score=2,
                stem_md="选A",
                options_json=[{"label": "A", "text": "对"}, {"label": "B", "text": "错"}],
                answer_json={"answer": "A"},
                is_active=True,
            )
            q_py_db = ItExamQuestion(
                id=912,
                section_type="operation",
                question_type="op_python",
                content_hash="c9_py_mock_sum25",
                title="Python 模拟卷钳制",
                score=10,
                stem_md="两空",
                code_template="a = ①\nb = ②",
                answer_json={
                    "blanks": [
                        {"index": 1, "label": "①", "score": 14, "answers": ["a + 1"]},
                        {"index": 2, "label": "②", "score": 11, "answers": ["b + 1"]},
                    ]
                },
                is_active=True,
            )
            db.add_all([q_ch, q_py_db])
            await db.flush()
            db.add(
                ItExamPaper(
                    code="C9-MOCK",
                    title="C9 防溢出卷",
                    year_label="2026",
                    duration_minutes=45,
                    total_score=12,
                    question_ids_json=[911, 912],
                )
            )
            await db.commit()

            drawn = await exam_service.draw_practice_or_exam(
                db, 910, DrawPracticeRequest(mode="mock_paper", paper_code="C9-MOCK")
            )
            sub_res = await exam_service.submit_attempt(
                db,
                910,
                drawn["attempt_id"],
                SubmitAttemptRequest(
                    duration_seconds=30,
                    answers={"911": "A", "912": {"1": "a + 1", "2": "b + 1"}},
                ),
            )
            assert sub_res["earned_score"] == 12
            assert sub_res["total_score"] == 12
            assert sub_res["earned_score"] <= sub_res["total_score"]
    finally:
        await engine.dispose()

    # 4. op_excel 顶层分值从 10 调至 12（步骤分值仍和为 10）-> 全对得 12/12 且 is_correct=True
    wb_init = openpyxl.Workbook()
    ws_init = wb_init.active
    ws_init.title = "Sheet1"
    ws_init.append(["姓名", "成绩"])
    ws_init.append(["甲", 80])
    ws_init.append(["乙", 90])
    ws_init.append(["丙", 100])
    ws_init.append(["总分", None])
    buf_init = io.BytesIO()
    wb_init.save(buf_init)
    init_bytes = buf_init.getvalue()

    q_xls_up = ItExamQuestion(
        id=904,
        section_type="operation",
        question_type="op_excel",
        content_hash="c9_xls_up_12",
        title="Excel 改分 12",
        score=12,
        stem_md="在 B5 使用 SUM 函数汇总 B2:B4",
        answer_json={},
        asset_blob_b64=base64.b64encode(zlib.compress(init_bytes)).decode("ascii"),
        grading_rubric_json={
            "initial_sha256": hashlib.sha256(init_bytes).hexdigest(),
            "initial_sheets": ["Sheet1"],
            "steps": [
                {"index": 1, "score": 5.0, "desc": "在 B5 中使用 SUM 函数汇总 B2:B4", "checks": ["formula"]},
                {"index": 2, "score": 5.0, "desc": "将 A1:B1 单元格合并并居中", "checks": ["format"]},
            ],
        },
    )
    wb_done = openpyxl.load_workbook(io.BytesIO(init_bytes))
    ws_done = wb_done["Sheet1"]
    ws_done["B5"] = "=SUM(B2:B4)"
    ws_done.merge_cells("A1:B1")
    buf_done = io.BytesIO()
    wb_done.save(buf_done)
    res_xls_full = await grade_uploaded_office_file(None, q_xls_up, "done.xlsx", buf_done.getvalue(), agent_id=None)
    assert res_xls_full["earned_score"] == 12
    assert res_xls_full["max_score"] == 12
    assert res_xls_full["is_correct"] is True

    wb_half = openpyxl.load_workbook(io.BytesIO(init_bytes))
    wb_half["Sheet1"]["B5"] = "=SUM(B2:B4)"
    buf_half = io.BytesIO()
    wb_half.save(buf_half)
    res_xls_half = await grade_uploaded_office_file(None, q_xls_up, "half.xlsx", buf_half.getvalue(), agent_id=None)
    assert res_xls_half["earned_score"] == 6
    assert res_xls_half["max_score"] == 12
    assert res_xls_half["is_correct"] is False

    # raw_max == question.score 时保留精确分数；steps 和 > question.score 时按比例缩放并钳制
    q_xls_exact = ItExamQuestion(
        id=905,
        section_type="operation",
        question_type="op_excel",
        content_hash="c9_xls_exact_10",
        title="Excel 精确 10",
        score=10,
        stem_md="在 B5 使用 SUM 函数汇总 B2:B4",
        answer_json={},
        asset_blob_b64=base64.b64encode(zlib.compress(init_bytes)).decode("ascii"),
        grading_rubric_json={
            "initial_sha256": hashlib.sha256(init_bytes).hexdigest(),
            "initial_sheets": ["Sheet1"],
            "steps": [
                {"index": 1, "score": 5.0, "desc": "在 B5 中使用 SUM 函数汇总 B2:B4", "checks": ["formula"]},
                {"index": 2, "score": 5.0, "desc": "将 A1:B1 单元格合并并居中", "checks": ["format"]},
            ],
        },
    )
    res_xls_exact = await grade_uploaded_office_file(None, q_xls_exact, "half.xlsx", buf_half.getvalue(), agent_id=None)
    assert res_xls_exact["earned_score"] == 5
    assert res_xls_exact["is_correct"] is False

    q_xls_clamp = ItExamQuestion(
        id=906,
        section_type="operation",
        question_type="op_excel",
        content_hash="c9_xls_clamp_10",
        title="Excel 步骤和 15 顶层 10",
        score=10,
        stem_md="在 B5 使用 SUM 函数汇总 B2:B4",
        answer_json={},
        asset_blob_b64=base64.b64encode(zlib.compress(init_bytes)).decode("ascii"),
        grading_rubric_json={
            "initial_sha256": hashlib.sha256(init_bytes).hexdigest(),
            "initial_sheets": ["Sheet1"],
            "steps": [
                {"index": 1, "score": 7.5, "desc": "在 B5 中使用 SUM 函数汇总 B2:B4", "checks": ["formula"]},
                {"index": 2, "score": 7.5, "desc": "将 A1:B1 单元格合并并居中", "checks": ["format"]},
            ],
        },
    )
    res_xls_clamp = await grade_uploaded_office_file(None, q_xls_clamp, "done.xlsx", buf_done.getvalue(), agent_id=None)
    assert res_xls_clamp["earned_score"] == 10
    assert res_xls_clamp["max_score"] == 10
    assert res_xls_clamp["is_correct"] is True
