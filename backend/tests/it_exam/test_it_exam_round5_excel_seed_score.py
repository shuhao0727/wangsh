"""Round 5 回归测试 — Issues 2, 3 & 4: Excel C1-C4 / NEW-1 / NEW-2, Legacy C8*, Score Scaling C9 & Seed Invariants"""

import base64
import gzip
import hashlib
import io
import json
import sys
import zlib
from pathlib import Path

import openpyxl
import pytest
from openpyxl.chart import BarChart, LineChart, Reference
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.filters import CustomFilter, CustomFilters, FilterColumn
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.db.database import Base
from app.models.it.exam import ItExamPaper, ItExamQuestion
from app.schemas.it.exam import QuestionCreateOrUpdate
from app.services.it_exam import admin_service, grading_excel_targets
from app.services.it_exam.grading import grade_comprehensive_question, grade_python_question
from app.services.it_exam.grading_excel_rules import extract_required_target_sheets
from app.services.it_exam.grading_office import _unpack_and_validate_office_bytes, grade_uploaded_office_file
from app.services.it_exam.seed_sync import SEED_FILE, _sync_questions

SCRIPTS_DIR = str(Path(__file__).resolve().parents[2] / "scripts")
if SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, SCRIPTS_DIR)
from build_it_exam_seed import build_excel_rubric, extract_prompt_steps  # noqa: E402


def _save_wb(wb: openpyxl.Workbook) -> bytes:
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _load_seed_payload() -> dict:
    with gzip.open(SEED_FILE, "rt", encoding="utf-8") as gz:
        return json.load(gz)


def _load_seed_excel_by_ref(ref: str) -> tuple[ItExamQuestion, bytes]:
    payload = _load_seed_payload()
    raw_q = next(
        q for q in payload["questions"]
        if q["question_type"] == "op_excel" and ref in (q.get("source_refs") or [])
    )
    raw = zlib.decompress(base64.b64decode(raw_q["asset_blob_b64"]))
    unpacked, err = _unpack_and_validate_office_bytes("op_excel", raw)
    assert not err
    q = ItExamQuestion(
        id=1001,
        section_type=raw_q["section_type"],
        question_type=raw_q["question_type"],
        content_hash=raw_q["content_hash"],
        title=raw_q["title"],
        score=raw_q["score"],
        stem_md=raw_q["stem_md"],
        answer_json=raw_q.get("answer_json") or {},
        asset_filename=raw_q.get("asset_filename"),
        asset_blob_b64=raw_q.get("asset_blob_b64"),
        grading_rubric_json=raw_q.get("grading_rubric_json") or {},
    )
    return q, unpacked


def _make_excel_question(
    qid: int, init_bytes: bytes, init_sheets: list[str], steps: list[dict], score: int | float = 10
) -> ItExamQuestion:
    return ItExamQuestion(
        id=qid,
        section_type="operation",
        question_type="op_excel",
        content_hash=f"r5_xls_{qid}",
        title=f"R5 Excel #{qid}",
        score=score,
        stem_md="R5 test",
        answer_json={},
        asset_filename="test.xlsx",
        asset_blob_b64=base64.b64encode(zlib.compress(init_bytes)).decode("ascii"),
        grading_rubric_json={
            "initial_sha256": hashlib.sha256(init_bytes).hexdigest(),
            "initial_sheets": init_sheets,
            "steps": steps,
        },
    )


async def _create_sqlite_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", future=True)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    return engine, async_sessionmaker(engine, expire_on_commit=False)


# ---------------------------------------------------------------------------
# NEW-2: Seed rubric step-parser truncation, noise filtering & keyword tagging
# ---------------------------------------------------------------------------
def test_new2_seed_step_parser_preserves_parentheses_filters_noise_and_fixes_tags():
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["A", "B"])
    ws.append([1, 2])
    dummy_xlsx = _save_wb(wb)

    # Embedded parentheses preserved (402-28, 525-69, 409-28, 416-28)
    prompt_402 = (
        '【第28题】打开"C:\\17"文件夹中的文件“体质健康表.xlsx”,进行以下操作后并保存。'
        '(1)将Sheet1更名为“体质健康表”,合并A1至G1单元格并使其水平对齐方式为居中，标题设置为隶书，字号22,添加下划线；'
        '(2)在第12行输入一行记录："汪婷、2005-7-20、166、48.5、5.1、5";'
        '(3)利用函数计算每位女生的平均视力值，填入相应单元格中，结果设为数值型，保留1位小数；'
        '(4)按“身高(cm)”列升序排列；(5)保存文件并关闭WPS。'
    )
    rub_402 = build_excel_rubric(prompt_402, dummy_xlsx)
    assert len(rub_402["steps"]) == 4
    assert rub_402["steps"][3]["desc"] == "按“身高(cm)”列升序排列"
    assert rub_402["steps"][3]["checks"] == ["sort"]

    # Noise steps filtered (417-28 / 420-28)
    prompt_420 = (
        "【第27题】\n打开“C:\\391”文件夹中的文件“常见食物热量及蛋白质含量表.x1sx”,进行以下操作并保存；\n"
        "合并并居中单元格A1:D1,在该处输入表格标题“常见食物热量及蛋白质含量表”,字体设置为“黑体”,14,红色；\n"
        "对所有食物记录进行排序，按“类别”为主要关键字升序，“热量(千卡/50克)”为次要关键字降序排列；\n"
        "将所有食物，按“类别”分类汇总“热量(千卡/50克)”和“蛋白质(克/50克)”两项，汇总方式为平均值；\n"
        "保存文件并关闭WPS"
    )
    steps_420 = extract_prompt_steps(prompt_420)
    assert len(steps_420) == 3
    assert all("【第27题】" not in d and "保存文件并关闭" not in d for _, d in steps_420)

    # Keyword tagging: 云计算/计算机/超级计算 != formula; 图书/下图/截图 != chart; pure filter != formula
    rub_408 = build_excel_rubric(
        "打开文件，进行以下操作：(1)将单元格区域A1:C1合并居中，输入标题“2010-2021云计算专利申请”,并设置为黑体、字号15;"
        "(2)设置所有行的行高为16,所有数据水平居中对齐;"
        "(3)以A2:C14为数据源，绘制“带数据标记的折线图”展示云计算专利申请变化情况对比，标题为“云计算专利申请变化情况”;(4)保存文件并关闭WPS。",
        dummy_xlsx,
    )
    assert rub_408["steps"][0]["checks"] == ["format"]
    assert rub_408["steps"][1]["checks"] == ["format"]
    assert rub_408["steps"][2]["checks"] == ["chart"]

    rub_414 = build_excel_rubric(
        "打开文件：(1)把标题所在区域A1:K1设置为“合并居中”,字体：黑体，字号：16;"
        "(2)利用函数计算每个班级各种类图书的借阅总数，并填入“合计”列，利用公式计算“人均本数”并填充到相应单元格(结果参考下图);"
        "(3)参考下图，利用所给数据在Sheet1中创建簇状柱形图；保存文件并关闭WPS。",
        dummy_xlsx,
    )
    assert rub_414["steps"][1]["checks"] == ["formula"]
    assert "chart" not in rub_414["steps"][1]["checks"]

    rub_502 = build_excel_rubric(
        "打开文件：(1)参照G2、B6单元格的计算方法完成“按部门总计”和“按品名汇总”;"
        "(2)按“部门代号”升序将记录重新排列;"
        "(3)把第一行标题栏的行高设为20;"
        "(4)用数据自动筛选的方法筛选出“按部门总计”高于800的记录;(5)保存文件并关闭WPS。",
        dummy_xlsx,
    )
    assert rub_502["steps"][3]["checks"] == ["filter"]
    assert "formula" not in rub_502["steps"][3]["checks"]


# ---------------------------------------------------------------------------
# NEW-1: Exact merged-range check
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_new1_exact_merged_range_rejects_prefix_match_a1_d10_and_a1_d12():
    wb0 = openpyxl.Workbook()
    ws0 = wb0.active
    ws0.title = "Sheet1"
    ws0.append(["标题", None, None, None])
    ws0.append(["甲", 1, 2, 3])
    ws0.append(["乙", 4, 5, 6])
    wb0.create_sheet("Sheet2")
    init_bytes = _save_wb(wb0)
    q = _make_excel_question(
        9501,
        init_bytes,
        ["Sheet1", "Sheet2"],
        [{"index": 1, "score": 10.0, "desc": "将工作表“Sheet1”的A1:D1合并居中", "checks": ["format"]}],
    )

    for bad_rng in ("A1:D10", "A1:D12", "A1:C1"):
        wb_bad = openpyxl.load_workbook(io.BytesIO(init_bytes))
        wb_bad["Sheet1"].merge_cells(bad_rng)
        res_bad = await grade_uploaded_office_file(None, q, "bad.xlsx", _save_wb(wb_bad), agent_id=None)
        assert res_bad["earned_score"] == 0, f"{bad_rng} must not satisfy A1:D1"

    # Exact range on wrong sheet still rejected
    wb_wrong_sheet = openpyxl.load_workbook(io.BytesIO(init_bytes))
    wb_wrong_sheet["Sheet2"].merge_cells("A1:D1")
    res_ws = await grade_uploaded_office_file(None, q, "wrong_sheet.xlsx", _save_wb(wb_wrong_sheet), agent_id=None)
    assert res_ws["earned_score"] == 0

    # Exact range on target sheet passes
    wb_ok = openpyxl.load_workbook(io.BytesIO(init_bytes))
    wb_ok["Sheet1"].merge_cells("A1:D1")
    res_ok = await grade_uploaded_office_file(None, q, "ok.xlsx", _save_wb(wb_ok), agent_id=None)
    assert res_ok["earned_score"] == 10


# ---------------------------------------------------------------------------
# C1: 28-asset junk battery (0/224), PatternFill & font-family, 402-28 Step 1, 6 full 10/10
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_c1_all_28_real_assets_junk_battery_zero_and_patternfill_font_family_pass():
    payload = _load_seed_payload()
    excel_qs = [q for q in payload["questions"] if q["question_type"] == "op_excel"]
    assert len(excel_qs) == 28

    for idx, raw_q in enumerate(excel_qs, 1):
        ref = (raw_q.get("source_refs") or [raw_q["title"]])[0]
        raw_bytes = zlib.decompress(base64.b64decode(raw_q["asset_blob_b64"]))
        unpacked, err = _unpack_and_validate_office_bytes("op_excel", raw_bytes)
        assert not err
        q = ItExamQuestion(
            id=2000 + idx,
            section_type=raw_q["section_type"],
            question_type=raw_q["question_type"],
            content_hash=raw_q["content_hash"],
            title=raw_q["title"],
            score=raw_q["score"],
            stem_md=raw_q["stem_md"],
            answer_json=raw_q.get("answer_json") or {},
            asset_filename=raw_q.get("asset_filename"),
            asset_blob_b64=raw_q.get("asset_blob_b64"),
            grading_rubric_json=raw_q.get("grading_rubric_json") or {},
        )

        # Untouched & bare resave
        assert (await grade_uploaded_office_file(None, q, "raw.xlsx", unpacked, agent_id=None))["earned_score"] == 0
        wb_resave = openpyxl.load_workbook(io.BytesIO(unpacked))
        assert (await grade_uploaded_office_file(None, q, "resave.xlsx", _save_wb(wb_resave), agent_id=None))["earned_score"] == 0

        # Z99, Y99, H20, H50
        for coord in ("Z99", "Y99", "H20", "H50"):
            wb_j = openpyxl.load_workbook(io.BytesIO(unpacked))
            wb_j.worksheets[0][coord] = "hi"
            res = await grade_uploaded_office_file(None, q, f"{coord}.xlsx", _save_wb(wb_j), agent_id=None)
            assert res["earned_score"] == 0, f"{ref} {coord}='hi' leaked: {res['step_results']}"

        # Styled Y99 (bold + red + yellow fill + thin border)
        wb_sy = openpyxl.load_workbook(io.BytesIO(unpacked))
        cell = wb_sy.worksheets[0]["Y99"]
        cell.value = "junk"
        cell.font = Font(bold=True, color="FFFF0000", name="楷体", size=16)
        cell.fill = PatternFill(fill_type="solid", start_color="FFFFFF00", end_color="FFFFFF00")
        thin = Side(border_style="thin", color="FF000000")
        cell.border = Border(left=thin, right=thin, top=thin, bottom=thin)
        res_sy = await grade_uploaded_office_file(None, q, "sy99.xlsx", _save_wb(wb_sy), agent_id=None)
        assert res_sy["earned_score"] == 0, f"{ref} styled Y99 leaked: {res_sy['step_results']}"

        # AA100='x' on every sheet
        wb_aa = openpyxl.load_workbook(io.BytesIO(unpacked))
        for ws in wb_aa.worksheets:
            ws["AA100"] = "x"
        res_aa = await grade_uploaded_office_file(None, q, "aa100.xlsx", _save_wb(wb_aa), agent_id=None)
        assert res_aa["earned_score"] == 0, f"{ref} AA100 leaked: {res_aa['step_results']}"

    # False negatives fixed: PatternFill-only AND font-family-only (宋体 -> 微软雅黑 at size 12)
    wb0 = openpyxl.Workbook()
    ws0 = wb0.active
    ws0.title = "Sheet1"
    ws0["A1"] = "标题"
    ws0["A1"].font = Font(name="宋体", size=12)
    ws0["A2"], ws0["B2"] = "姓名", "成绩"
    ws0["A3"], ws0["B3"] = "甲", 90
    init_b = _save_wb(wb0)

    q_fill = _make_excel_question(
        9502, init_b, ["Sheet1"], [{"index": 1, "score": 10.0, "desc": "将表头单元格设置黄色底纹填充色", "checks": ["format"]}]
    )
    wb_fill = openpyxl.load_workbook(io.BytesIO(init_b))
    wb_fill["Sheet1"]["A1"].fill = PatternFill(fill_type="solid", start_color="FFFFFF00", end_color="FFFFFF00")
    assert (await grade_uploaded_office_file(None, q_fill, "fill.xlsx", _save_wb(wb_fill), agent_id=None))["earned_score"] == 10

    q_font = _make_excel_question(
        9503, init_b, ["Sheet1"], [{"index": 1, "score": 10.0, "desc": "将标题字体设为微软雅黑", "checks": ["format"]}]
    )
    wb_font = openpyxl.load_workbook(io.BytesIO(init_b))
    wb_font["Sheet1"]["A1"].font = Font(name="微软雅黑", size=12)
    assert (await grade_uploaded_office_file(None, q_font, "font.xlsx", _save_wb(wb_font), agent_id=None))["earned_score"] == 10


@pytest.mark.asyncio
async def test_c1_six_real_full_solutions_score_10_and_402_step1_no_inflation():
    # 504-86 full = 10/10
    q504, raw504 = _load_seed_excel_by_ref("504-86")
    wb = openpyxl.load_workbook(io.BytesIO(raw504))
    ws1, ws2 = wb["Sheet1"], wb["空气质量"]
    for col in ("B", "C", "D", "E", "F"):
        ws1[f"{col}17"] = f"=MAX({col}4:{col}16)"
    ch = BarChart()
    ch.title = "江苏省13个城市PM2.5浓度情况"
    ch.add_data(Reference(ws1, min_col=2, min_row=3, max_row=16), titles_from_data=True)
    ws1.add_chart(ch, "H3")
    for r in range(1, 17):
        for c in range(1, 7):
            ws2.cell(r, c).value = ws1.cell(r, c).value
    ws2.auto_filter.ref = "A3:F16"
    ws2.auto_filter.filterColumn.append(FilterColumn(colId=1, customFilters=CustomFilters(customFilter=[CustomFilter(operator="greaterThan", val="25")])))
    ws2.auto_filter.filterColumn.append(FilterColumn(colId=5, customFilters=CustomFilters(customFilter=[CustomFilter(operator="lessThan", val="150")])))
    assert (await grade_uploaded_office_file(None, q504, "504.xlsx", _save_wb(wb), agent_id=None))["earned_score"] == 10

    # 408-28 full = 10/10
    q408, raw408 = _load_seed_excel_by_ref("408-28")
    wb = openpyxl.load_workbook(io.BytesIO(raw408))
    ws = wb["Sheet1"]
    ws.merge_cells("A1:C1")
    ws["A1"] = "2010-2021云计算专利申请"
    ws["A1"].font = Font(name="黑体", size=15)
    ws["A1"].alignment = Alignment(horizontal="center")
    for r in range(1, 15):
        ws.row_dimensions[r].height = 16
        for c in range(1, 4):
            ws.cell(r, c).alignment = Alignment(horizontal="center")
    lch = LineChart()
    lch.title = "云计算专利申请变化情况"
    lch.add_data(Reference(ws, min_col=2, max_col=3, min_row=2, max_row=14), titles_from_data=True)
    lch.set_categories(Reference(ws, min_col=1, min_row=3, max_row=14))
    for series in lch.series:
        series.marker.symbol = "circle"
    ws.add_chart(lch, "E2")
    assert (await grade_uploaded_office_file(None, q408, "408.xlsx", _save_wb(wb), agent_id=None))["earned_score"] == 10

    # 525-69 full = 10/10
    q525, raw525 = _load_seed_excel_by_ref("525-69")
    wb = openpyxl.load_workbook(io.BytesIO(raw525))
    ws = wb["Sheet1"]
    rows_data = sorted([[ws.cell(r, c).value for c in range(1, 7)] for r in range(2, 24)], key=lambda row: float(row[1]), reverse=True)
    for idx_r, row_vals in enumerate(rows_data, start=2):
        for idx_c, val in enumerate(row_vals, start=1):
            ws.cell(idx_r, idx_c).value = val
        ws[f"G{idx_r}"] = f"=SUM(B{idx_r}:F{idx_r})"
    for col in ("B", "C", "D", "E", "F"):
        ws[f"{col}24"] = f"=AVERAGE({col}2:{col}23)"
        ws[f"{col}24"].number_format = "0.0"
    for c in range(1, 8):
        ws.cell(1, c).font = Font(color="FF0000FF")
    assert (await grade_uploaded_office_file(None, q525, "525.xlsx", _save_wb(wb), agent_id=None))["earned_score"] == 10

@pytest.mark.asyncio
async def test_c1_real_full_solutions_502_423_402_and_402_step1_no_inflation():
    # 502-24 full = 10/10
    q502, raw502 = _load_seed_excel_by_ref("502-24")
    wb = openpyxl.load_workbook(io.BytesIO(raw502))
    ws = wb["Sheet1"]
    rows_data = sorted([[ws.cell(r, c).value for c in range(1, 7)] for r in range(2, 6)], key=lambda row: int(row[0]))
    for idx_r, row_vals in enumerate(rows_data, start=2):
        for idx_c, val in enumerate(row_vals, start=1):
            ws.cell(idx_r, idx_c).value = val
        ws[f"G{idx_r}"] = f"=SUM(B{idx_r}:F{idx_r})"
    for col in ("C", "D", "E", "F", "G"):
        ws[f"{col}6"] = f"=SUM({col}2:{col}5)"
    ws.row_dimensions[1].height = 20
    ws.auto_filter.ref = "A1:G5"
    ws.auto_filter.filterColumn.append(FilterColumn(colId=6, customFilters=CustomFilters(customFilter=[CustomFilter(operator="greaterThan", val="800")])))
    assert (await grade_uploaded_office_file(None, q502, "502.xlsx", _save_wb(wb), agent_id=None))["earned_score"] == 10

    # 423-28 full = 10/10
    q423, raw423 = _load_seed_excel_by_ref("423-28")
    wb = openpyxl.load_workbook(io.BytesIO(raw423))
    ws = wb["Sheet1"]
    for r in range(2, 14):
        ws[f"A{r}"] = f"{r - 1:03d}"
        for c in range(1, 8):
            ws.cell(r, c).alignment = Alignment(horizontal="center")
    ws["F15"] = "=AVERAGE(F2:F13)"
    ws["F15"].number_format = "0.00"
    ws.auto_filter.ref = "A1:G13"
    ws.auto_filter.add_filter_column(3, ["生产"])
    assert (await grade_uploaded_office_file(None, q423, "423.xlsx", _save_wb(wb), agent_id=None))["earned_score"] == 10

    # 402-28 Step 1 alone (no inflation!) vs full = 10/10
    q402, raw402 = _load_seed_excel_by_ref("402-28")
    wb1 = openpyxl.load_workbook(io.BytesIO(raw402))
    ws = wb1["Sheet1"]
    ws.title = "体质健康表"
    ws.merge_cells("A1:G1")
    ws["A1"].alignment = Alignment(horizontal="center")
    ws["A1"].font = Font(name="隶书", size=22, underline="single")
    res_s1 = await grade_uploaded_office_file(None, q402, "402_s1.xlsx", _save_wb(wb1), agent_id=None)
    assert res_s1["step_results"][0]["earned_score"] == 2.5
    assert all(s["earned_score"] == 0 for s in res_s1["step_results"][1:])
    assert res_s1["earned_score"] <= 3

    wb2 = openpyxl.load_workbook(io.BytesIO(raw402))
    ws = wb2["Sheet1"]
    ws.title = "体质健康表"
    ws.merge_cells("A1:G1")
    ws["A1"].alignment = Alignment(horizontal="center")
    ws["A1"].font = Font(name="隶书", size=22, underline="single")
    for c_i, v in enumerate(["汪婷", "2005-7-20", 166, 48.5, 5.1, 5], 1):
        ws.cell(12, c_i).value = v
    rows_data = sorted([[ws.cell(r, c).value for c in range(1, 7)] for r in range(3, 13)], key=lambda row: float(row[2]))
    for r_i, rv in enumerate(rows_data, start=3):
        for c_i, val in enumerate(rv, start=1):
            ws.cell(r_i, c_i).value = val
        ws[f"G{r_i}"] = f"=AVERAGE(E{r_i}:F{r_i})"
        ws[f"G{r_i}"].number_format = "0.0"
    assert (await grade_uploaded_office_file(None, q402, "402_full.xlsx", _save_wb(wb2), agent_id=None))["earned_score"] == 10


# ---------------------------------------------------------------------------
# C2: Target-sheet false positives (A1:D1, 2024年, A1-D1)
# ---------------------------------------------------------------------------
def test_c2_target_sheet_false_positives_blocked():
    assert extract_required_target_sheets("将工作表A1:D1合并居中", {"sheet_names": ["A1", "Sheet1"]}, {"sheet_names": ["A1", "Sheet1"]}) == set()
    assert extract_required_target_sheets("在2024年数据中排序", {"sheet_names": ["2024", "Sheet1"]}, {"sheet_names": ["2024", "Sheet1"]}) == set()
    assert extract_required_target_sheets("将工作表A1-D1合并居中", {"sheet_names": ["Sheet1"]}, {"sheet_names": ["Sheet1"]}) == set()
    assert extract_required_target_sheets("将工作表A1-D1合并居中", {"sheet_names": ["A1", "Sheet1"]}, {"sheet_names": ["A1", "Sheet1"]}) == set()
    # Explicit quoted / genuine sheet names still match
    assert extract_required_target_sheets("在工作表“2024”中排序", {"sheet_names": ["2024", "Sheet1"]}, {"sheet_names": ["2024", "Sheet1"]}) == {"2024"}
    assert extract_required_target_sheets("在工作表 A1 中合并 B1:D1", {"sheet_names": ["A1", "Sheet1"]}, {"sheet_names": ["A1", "Sheet1"]}) == {"A1"}


# ---------------------------------------------------------------------------
# C3: Horizontal col=len+1/+2 bypass, in-table overwrite, cross-step leakage
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_c3_formula_bypasses_overwrite_and_cross_step_leakage_blocked():
    q504, raw504 = _load_seed_excel_by_ref("504-86")
    for coord, expr in [("G4", "=MAX(B4:F4)"), ("H4", "=MAX(B4:F4)"), ("F4", "=MAX(B4:E4)")]:
        wb = openpyxl.load_workbook(io.BytesIO(raw504))
        wb["Sheet1"][coord] = expr
        res = await grade_uploaded_office_file(None, q504, "c3_504.xlsx", _save_wb(wb), agent_id=None)
        assert res["earned_score"] == 0, f"504-86 {coord}={expr} must score 0"

    q525, raw525 = _load_seed_excel_by_ref("525-69")
    for coord, expr in [("H2", "=SUM(B2:F2)"), ("I2", "=SUM(B2:F2)"), ("H2", "=AVERAGE(B2:F2)"), ("I2", "=AVERAGE(B2:F2)")]:
        wb = openpyxl.load_workbook(io.BytesIO(raw525))
        wb["Sheet1"][coord] = expr
        res = await grade_uploaded_office_file(None, q525, "c3_525.xlsx", _save_wb(wb), agent_id=None)
        assert res["earned_score"] == 0, f"525-69 {coord}={expr} must score 0"
    # Step 1 G2=SUM(B2:F2) must NOT leak to Step 3 (AVERAGE)
    wb_leak = openpyxl.load_workbook(io.BytesIO(raw525))
    wb_leak["Sheet1"]["G2"] = "=SUM(B2:F2)"
    res_leak = await grade_uploaded_office_file(None, q525, "c3_leak.xlsx", _save_wb(wb_leak), agent_id=None)
    assert res_leak["step_results"][0]["earned_score"] == 2.5
    assert res_leak["step_results"][2]["earned_score"] == 0

    q402, raw402 = _load_seed_excel_by_ref("402-28")
    for coord in ("H3", "I3"):
        wb = openpyxl.load_workbook(io.BytesIO(raw402))
        wb["Sheet1"][coord] = "=AVERAGE(E3:F3)"
        assert (await grade_uploaded_office_file(None, q402, "c3_402.xlsx", _save_wb(wb), agent_id=None))["earned_score"] == 0

    q502, raw502 = _load_seed_excel_by_ref("502-24")
    wb = openpyxl.load_workbook(io.BytesIO(raw502))
    wb["Sheet1"]["H2"] = "=SUM(B2:F2)"
    assert (await grade_uploaded_office_file(None, q502, "c3_502.xlsx", _save_wb(wb), agent_id=None))["earned_score"] == 0


# ---------------------------------------------------------------------------
# C4: Delete+rename copy bypass, rename-to-import bypass, dead helper removed
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_c4_delete_rename_copy_and_rename_import_blocked_and_dead_helper_removed():
    assert not hasattr(grading_excel_targets, "extract_rename_targets_from_steps")

    # Delete+rename copy bypass on 504-86
    q504, raw504 = _load_seed_excel_by_ref("504-86")
    wb_dr = openpyxl.load_workbook(io.BytesIO(raw504))
    del wb_dr["空气质量"]
    wb_dr["Sheet1"].title = "空气质量"
    assert (await grade_uploaded_office_file(None, q504, "dr.xlsx", _save_wb(wb_dr), agent_id=None))["earned_score"] == 0

    # Even with empty dummy Sheet1 created back
    wb_dr2 = openpyxl.load_workbook(io.BytesIO(raw504))
    del wb_dr2["空气质量"]
    wb_dr2["Sheet1"].title = "空气质量"
    wb_dr2.create_sheet("Sheet1")
    assert (await grade_uploaded_office_file(None, q504, "dr2.xlsx", _save_wb(wb_dr2), agent_id=None))["earned_score"] == 0

    # Rename-to-import bypass
    wb_imp0 = openpyxl.Workbook()
    ws_data = wb_imp0.active
    ws_data.title = "DataSheet"
    ws_data.append(["商品", "单价", "数量"])
    ws_data.append(["可乐", 3, 10])
    ws_data.append(["雪碧", 3, 20])
    wb_imp0.create_sheet("Sheet1")
    imp_init = _save_wb(wb_imp0)
    q_imp = _make_excel_question(
        9504, imp_init, ["DataSheet", "Sheet1"], [{"index": 1, "score": 10.0, "desc": "将原始数据.txt导入工作表Sheet1中", "checks": ["data_change"]}]
    )
    wb_imp_cheat = openpyxl.load_workbook(io.BytesIO(imp_init))
    del wb_imp_cheat["Sheet1"]
    wb_imp_cheat["DataSheet"].title = "Sheet1"
    assert (await grade_uploaded_office_file(None, q_imp, "imp_cheat.xlsx", _save_wb(wb_imp_cheat), agent_id=None))["earned_score"] == 0

    wb_imp_ok = openpyxl.load_workbook(io.BytesIO(imp_init))
    wb_imp_ok["Sheet1"].append(["商品", "单价", "数量"])
    wb_imp_ok["Sheet1"].append(["果汁", 5, 12])
    assert (await grade_uploaded_office_file(None, q_imp, "imp_ok.xlsx", _save_wb(wb_imp_ok), agent_id=None))["earned_score"] == 10


# ---------------------------------------------------------------------------
# C8*: Legacy disabled op_python with empty blanks or empty answers: []
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_c8_legacy_disabled_op_python_empty_answers_reenabled_while_manual_stays_disabled():
    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            q_empty_blanks = ItExamQuestion(
                section_type="operation",
                question_type="op_python",
                content_hash="c8_py_empty_blanks",
                title="Python空blanks",
                score=10,
                stem_md="填空",
                code_template="x = ①",
                answer_json={"blanks": []},
                grading_rubric_json=None,
                is_active=False,
            )
            q_empty_ans = ItExamQuestion(
                section_type="operation",
                question_type="op_python",
                content_hash="c8_py_empty_ans",
                title="Python空answers",
                score=10,
                stem_md="填空",
                code_template="x = ①",
                answer_json={"blanks": [{"index": 1, "label": "①", "score": 10, "answers": []}]},
                grading_rubric_json=None,
                is_active=False,
            )
            q_manual_dis = ItExamQuestion(
                section_type="operation",
                question_type="op_python",
                content_hash="c8_py_manual_dis",
                title="Python人工停用",
                score=10,
                stem_md="填空",
                code_template="x = ①",
                answer_json={"blanks": [{"index": 1, "label": "①", "score": 10, "answers": ["a + 1"]}]},
                grading_rubric_json=None,
                is_active=False,
            )
            db.add_all([q_empty_blanks, q_empty_ans, q_manual_dis])
            await db.commit()

            seed_qs = [
                {
                    "section_type": "operation",
                    "question_type": "op_python",
                    "content_hash": ch,
                    "title": title,
                    "score": 10,
                    "stem_md": "填空",
                    "code_template": "x = ①",
                    "answer_json": {"blanks": [{"index": 1, "label": "①", "score": 10, "answers": ["a + 1"]}]},
                }
                for ch, title in [
                    ("c8_py_empty_blanks", "Python空blanks"),
                    ("c8_py_empty_ans", "Python空answers"),
                    ("c8_py_manual_dis", "Python人工停用"),
                ]
            ]
            await _sync_questions(db, seed_qs, force_resync=True)
            await db.commit()
            for obj in (q_empty_blanks, q_empty_ans, q_manual_dis):
                await db.refresh(obj)

            assert q_empty_blanks.is_active is True
            assert q_empty_blanks.answer_json["blanks"][0]["answers"] == ["a + 1"]
            assert q_empty_ans.is_active is True
            assert q_empty_ans.answer_json["blanks"][0]["answers"] == ["a + 1"]
            assert q_manual_dis.is_active is False
    finally:
        await engine.dispose()


# ---------------------------------------------------------------------------
# C9: score=0, partial-credit round-up cap, float score, sub-score rescaling & paper sync
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_c9_score_zero_partial_cap_float_and_sub_rescaling_across_graders():
    # C9-1: score <= 0
    q_comp_0 = ItExamQuestion(
        id=9601, section_type="comprehensive", question_type="composite", content_hash="c9_comp_0",
        title="Comp0", score=0, stem_md="m", answer_json={},
        options_json=[{"sub_number": 1, "type": "single", "score": 4, "answer": "A"}],
    )
    r_c0 = await grade_comprehensive_question(None, q_comp_0, {"1": "A"}, agent_id=None)
    assert r_c0["earned_score"] == 0 and r_c0["max_score"] == 0 and r_c0["is_correct"] is False

    # C9-2: score=2 partial-credit round-up cap (4/5 sub-questions, 3/4 Python blanks, 3/4 Office steps)
    q_comp_2 = ItExamQuestion(
        id=9602, section_type="comprehensive", question_type="composite", content_hash="c9_comp_2",
        title="Comp2", score=2, stem_md="m", answer_json={},
        options_json=[{"sub_number": i, "type": "single", "score": 4, "answer": "A"} for i in range(1, 6)],
    )
    r_c2 = await grade_comprehensive_question(None, q_comp_2, {"1": "A", "2": "A", "3": "A", "4": "A", "5": "B"}, agent_id=None)
    assert r_c2["earned_score"] == 1 and r_c2["max_score"] == 2 and r_c2["is_correct"] is False

    q_py_2 = ItExamQuestion(
        id=9603, section_type="operation", question_type="op_python", content_hash="c9_py_2",
        title="Py2", score=2, stem_md="p", code_template="",
        answer_json={"blanks": [{"index": i, "label": str(i), "score": 2.5, "answers": ["1"]} for i in range(1, 5)]},
    )
    r_p2 = await grade_python_question(None, q_py_2, {"1": "1", "2": "1", "3": "1", "4": "0"}, agent_id=None)
    assert r_p2["earned_score"] == 1 and r_p2["max_score"] == 2 and r_p2["is_correct"] is False
    assert abs(sum(b["max_score"] for b in r_p2["blank_results"]) - 2) < 1e-6
    assert abs(sum(b["earned_score"] for b in r_p2["blank_results"]) - 1) < 1e-6

    wb0 = openpyxl.Workbook()
    ws0 = wb0.active
    ws0.title = "Sheet1"
    ws0.append(["姓名", "成绩"])
    ws0.append(["甲", 80])
    ws0.append(["乙", 90])
    ws0.append(["总分", None])
    init_b = _save_wb(wb0)
    steps_4 = [
        {"index": 1, "score": 2.5, "desc": "在 B4 使用 SUM 函数汇总 B2:B3", "checks": ["formula"]},
        {"index": 2, "score": 2.5, "desc": "将 A1:B1 合并居中", "checks": ["format"]},
        {"index": 3, "score": 2.5, "desc": "把第一行行高设为24", "checks": ["format"]},
        {"index": 4, "score": 2.5, "desc": "插入柱形图", "checks": ["chart"]},
    ]
    q_off_2 = _make_excel_question(9604, init_b, ["Sheet1"], steps_4, score=2)
    wb_3of4 = openpyxl.load_workbook(io.BytesIO(init_b))
    wb_3of4["Sheet1"]["B4"] = "=SUM(B2:B3)"
    wb_3of4["Sheet1"].merge_cells("A1:B1")
    wb_3of4["Sheet1"].row_dimensions[1].height = 24
    r_o2 = await grade_uploaded_office_file(None, q_off_2, "3of4.xlsx", _save_wb(wb_3of4), agent_id=None)
    assert r_o2["earned_score"] == 1 and r_o2["max_score"] == 2 and r_o2["is_correct"] is False
    assert abs(sum(s["max_score"] for s in r_o2["step_results"]) - 2) < 1e-6
    assert abs(sum(s["earned_score"] for s in r_o2["step_results"]) - 1) < 1e-6

    # C9-3 & C9-4: float score 12.5 full credit & sub-score rescaling across Python, Office, Comprehensive
    q_comp_f = ItExamQuestion(
        id=9605, section_type="comprehensive", question_type="composite", content_hash="c9_comp_f",
        title="CompF", score=12.5, stem_md="m", answer_json={},
        options_json=[{"sub_number": i, "type": "single", "score": 5, "answer": "A"} for i in (1, 2)],
    )
    r_cf = await grade_comprehensive_question(None, q_comp_f, {"1": "A", "2": "A"}, agent_id=None)
    assert r_cf["earned_score"] == 12.5 and r_cf["max_score"] == 12.5 and r_cf["is_correct"] is True

    q_py_f = ItExamQuestion(
        id=9606, section_type="operation", question_type="op_python", content_hash="c9_py_f",
        title="PyF", score=12.5, stem_md="p", code_template="",
        answer_json={"blanks": [{"index": i, "label": str(i), "score": 5, "answers": ["1"]} for i in (1, 2)]},
    )
    r_pf = await grade_python_question(None, q_py_f, {"1": "1", "2": "1"}, agent_id=None)
    assert r_pf["earned_score"] == 12.5 and r_pf["max_score"] == 12.5 and r_pf["is_correct"] is True
    assert abs(sum(b["max_score"] for b in r_pf["blank_results"]) - 12.5) < 1e-6
    assert abs(sum(b["earned_score"] for b in r_pf["blank_results"]) - 12.5) < 1e-6

    q_off_f = _make_excel_question(
        9607, init_b, ["Sheet1"],
        [
            {"index": 1, "score": 5.0, "desc": "在 B4 使用 SUM 函数汇总 B2:B3", "checks": ["formula"]},
            {"index": 2, "score": 5.0, "desc": "将 A1:B1 合并居中", "checks": ["format"]},
        ],
        score=12.5,
    )
    wb_full = openpyxl.load_workbook(io.BytesIO(init_b))
    wb_full["Sheet1"]["B4"] = "=SUM(B2:B3)"
    wb_full["Sheet1"].merge_cells("A1:B1")
    r_of = await grade_uploaded_office_file(None, q_off_f, "full.xlsx", _save_wb(wb_full), agent_id=None)
    assert r_of["earned_score"] == 12.5 and r_of["max_score"] == 12.5 and r_of["is_correct"] is True
    assert abs(sum(s["max_score"] for s in r_of["step_results"]) - 12.5) < 1e-6
    assert abs(sum(s["earned_score"] for s in r_of["step_results"]) - 12.5) < 1e-6


@pytest.mark.asyncio
async def test_c9_admin_sync_paper_total_score_recomputes_from_db_even_when_zero():
    engine, sf = await _create_sqlite_session()
    try:
        async with sf() as db:
            q1 = ItExamQuestion(
                section_type="choice", question_type="single", content_hash="c9_p_q1",
                title="Q1", score=2, stem_md="s1", answer_json={"answer": "A"}, is_active=True,
            )
            q2 = ItExamQuestion(
                section_type="choice", question_type="single", content_hash="c9_p_q2",
                title="Q2", score=3, stem_md="s2", answer_json={"answer": "B"}, is_active=True,
            )
            db.add_all([q1, q2])
            await db.flush()
            p0 = ItExamPaper(
                code="C9-ZERO", title="Zero Paper", year_label="2026",
                duration_minutes=45, total_score=0, question_ids_json=[q1.id, q2.id],
            )
            db.add(p0)
            await db.commit()

            # Paper starts with total_score == 0; updating q1 recomputes directly from DB sum (5 + 3 = 8)
            await admin_service.upsert_admin_question(
                db,
                QuestionCreateOrUpdate(
                    section_type="choice", question_type="single", title="Q1", score=5,
                    stem_md="s1", answer_json={"answer": "A"}, is_active=True,
                ),
                question_id=q1.id,
            )
            await db.refresh(p0)
            assert p0.total_score == 8
    finally:
        await engine.dispose()


# ---------------------------------------------------------------------------
# Seed invariants
# ---------------------------------------------------------------------------
def test_rebuilt_seed_invariants_and_clean_504_86():
    payload = _load_seed_payload()
    qs = payload["questions"]
    papers = payload["papers"]
    assert len(qs) == 1439
    assert len(papers) == 52
    q_by_hash = {q["content_hash"]: q for q in qs}
    assert all((q.get("knowledge_tag") or "").strip() for q in qs if q["question_type"] == "single")
    for p in papers:
        hashes = p.get("question_hashes") or []
        assert all(h in q_by_hash for h in hashes)
        assert sum(q_by_hash[h]["score"] for h in hashes) == p["total_score"]

    # Clean 504-86 starter
    _, raw504 = _load_seed_excel_by_ref("504-86")
    wb504 = openpyxl.load_workbook(io.BytesIO(raw504))
    ws_air = wb504["空气质量"]
    assert sum(1 for c in ws_air._cells.values() if c.value is not None and str(c.value).strip()) == 0
    assert not (ws_air.auto_filter and ws_air.auto_filter.ref)
