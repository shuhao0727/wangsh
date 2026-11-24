"""Round 6 Track D 回归测试：Excel 公式多列与结果精度、复制/筛选记录完整性、图表类型强校验"""

import base64
import gzip
import hashlib
import io
import json
import zipfile
import zlib
from xml.etree import ElementTree as ET

import openpyxl
import pytest
from openpyxl.chart import AreaChart, BarChart, LineChart, LineChart3D, PieChart, RadarChart, Reference
from openpyxl.styles import Alignment, Font
from openpyxl.worksheet.filters import CustomFilter, CustomFilters, FilterColumn
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.compiler import compiles

from app.models.it.exam import ItExamQuestion


@compiles(JSONB, "sqlite")
def _compile_jsonb_sqlite(_type, _compiler, **_kw):
    return "JSON"
from app.services.it_exam.grading_excel import _analyze_excel_bytes_in_memory, _compute_excel_deltas, _evaluate_one_excel_step
from app.services.it_exam.grading_excel import _analyze_excel_bytes_in_memory, _compute_excel_deltas, _evaluate_one_excel_step
from app.services.it_exam.grading_office import _unpack_and_validate_office_bytes, grade_uploaded_office_file
from app.services.it_exam.seed_sync import SEED_FILE


def _save_wb(wb: openpyxl.Workbook) -> bytes:
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _load_seed_payload() -> dict:
    with gzip.open(SEED_FILE, "rt", encoding="utf-8") as gz:
        return json.load(gz)


def _to_question(raw_q: dict, qid: int = 2001) -> tuple[ItExamQuestion, bytes]:
    raw = zlib.decompress(base64.b64decode(raw_q["asset_blob_b64"]))
    unpacked, err = _unpack_and_validate_office_bytes("op_excel", raw)
    assert not err
    q = ItExamQuestion(
        id=qid,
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


def _load_seed_excel(ref: str) -> tuple[ItExamQuestion, bytes]:
    payload = _load_seed_payload()
    raw_q = next(
        q for q in payload["questions"]
        if q["question_type"] == "op_excel" and ref in (q.get("source_refs") or [])
    )
    return _to_question(raw_q)


def _make_custom_excel_question(qid: int, init_bytes: bytes, sheets: list[str], steps: list[dict]) -> ItExamQuestion:
    return ItExamQuestion(
        id=qid,
        section_type="operation",
        question_type="op_excel",
        content_hash=f"r6_xls_{qid}",
        title=f"R6 Excel #{qid}",
        score=10,
        stem_md="R6 accuracy test",
        answer_json={},
        asset_filename="test.xlsx",
        asset_blob_b64=base64.b64encode(zlib.compress(init_bytes)).decode("ascii"),
        grading_rubric_json={
            "initial_sha256": hashlib.sha256(init_bytes).hexdigest(),
            "initial_sheets": sheets,
            "steps": steps,
        },
    )


def _inject_cached_value(xlsx_bytes: bytes, coord: str, cached_val: str, *, is_error: bool = False) -> bytes:
    """往 sheet1.xml 的指定公式单元格写入数值或错误缓存。"""
    sheet_path = "xl/worksheets/sheet1.xml"
    ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(xlsx_bytes), "r") as zin, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
        worksheet = ET.fromstring(zin.read(sheet_path))
        cell = worksheet.find(f".//{ns}c[@r='{coord}']")
        assert cell is not None and cell.find(f"{ns}f") is not None, f"Formula cell {coord} not found in sheet1.xml"
        cell.set("t", "e" if is_error else "n")
        value = cell.find(f"{ns}v")
        if value is None:
            value = ET.SubElement(cell, f"{ns}v")
        value.text = cached_val
        for item in zin.infolist():
            data = ET.tostring(worksheet, encoding="utf-8") if item.filename == sheet_path else zin.read(item)
            zout.writestr(item, data)
    return out.getvalue()


def _apply_504_filter_on_air(ws2: openpyxl.worksheet.worksheet.Worksheet, last_row: int, *, set_hidden: bool = True) -> None:
    ws2.auto_filter.ref = f"A3:F{last_row}"
    ws2.auto_filter.filterColumn = [
        FilterColumn(colId=1, customFilters=CustomFilters(customFilter=[CustomFilter(operator="greaterThan", val="25")])),
        FilterColumn(colId=5, customFilters=CustomFilters(customFilter=[CustomFilter(operator="lessThan", val="150")])),
    ]
    if set_hidden:
        for r in range(4, last_row + 1):
            pm25 = ws2.cell(r, 2).value
            o3 = ws2.cell(r, 6).value
            ws2.row_dimensions[r].hidden = not (pm25 is not None and o3 is not None and pm25 > 25 and o3 < 150)


# ---------------------------------------------------------------------------
# Bug 1: 504-86 公式五列全覆盖、范围精确性与结果数值校验
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_bug1_504_formula_partial_columns_and_wrong_expressions_score_zero():
    q504, raw504 = _load_seed_excel("504-86")

    # 1) 只填 1 列（B17）或只填 4 列（漏 F17）-> 公式步 0 分
    for cols in (("B",), ("B", "C", "D", "E")):
        wb = openpyxl.load_workbook(io.BytesIO(raw504))
        for col in cols:
            wb["Sheet1"][f"{col}17"] = f"=MAX({col}4:{col}16)"
        res = await grade_uploaded_office_file(None, q504, "partial.xlsx", _save_wb(wb), agent_id=None)
        assert res["step_results"][0]["earned_score"] == 0, f"504 仅填 {cols} 必须 0 分"

    # 2) 五列都写了 MAX，但截断范围 / 错列 / 跨列 / 篡改算术 / 错函数参数 -> 全部 0 分
    bad_variants = {
        "truncated_all": {col: f"=MAX({col}4:{col}5)" for col in "BCDEF"},
        "truncated_one": {"B": "=MAX(B4:B5)", "C": "=MAX(C4:C16)", "D": "=MAX(D4:D16)", "E": "=MAX(E4:E16)", "F": "=MAX(F4:F16)"},
        "wrong_col": {"B": "=MAX(C4:C16)", "C": "=MAX(C4:C16)", "D": "=MAX(D4:D16)", "E": "=MAX(E4:E16)", "F": "=MAX(F4:F16)"},
        "cross_col": {col: "=MAX(B4:F16)" for col in "BCDEF"},
        "arith_plus100": {col: f"=MAX({col}4:{col}16)+100" for col in "BCDEF"},
        "arith_mul0": {col: f"=MAX({col}4:{col}16)*0" for col in "BCDEF"},
        "arith_plus0": {col: f"=MAX({col}4:{col}16)+0" for col in "BCDEF"},
        "subtotal_sum": {col: f"=SUBTOTAL(9,{col}4:{col}16)" for col in "BCDEF"},
        "large_second": {col: f"=LARGE({col}4:{col}16,2)" for col in "BCDEF"},
    }
    for label, formulas in bad_variants.items():
        wb = openpyxl.load_workbook(io.BytesIO(raw504))
        for col, expr in formulas.items():
            wb["Sheet1"][f"{col}17"] = expr
        res = await grade_uploaded_office_file(None, q504, f"{label}.xlsx", _save_wb(wb), agent_id=None)
        assert res["step_results"][0]["earned_score"] == 0, f"504 错误公式变体 {label} 必须 0 分"

    # 3) 错位散落不同行（C18 而不是 C17）-> 0 分
    wb_scatter = openpyxl.load_workbook(io.BytesIO(raw504))
    for col, row in (("B", 17), ("C", 18), ("D", 17), ("E", 17), ("F", 17)):
        wb_scatter["Sheet1"][f"{col}{row}"] = f"=MAX({col}4:{col}16)"
    res_sc = await grade_uploaded_office_file(None, q504, "scatter.xlsx", _save_wb(wb_scatter), agent_id=None)
    assert res_sc["step_results"][0]["earned_score"] == 0

    # 4) 公式文本正确但 XML 缓存值被篡改为错误数值或 #VALUE! -> 0 分
    wb_ok = openpyxl.load_workbook(io.BytesIO(raw504))
    for col in "BCDEF":
        wb_ok["Sheet1"][f"{col}17"] = f"=MAX({col}4:{col}16)"
    ok_bytes = _save_wb(wb_ok)
    tampered_num = _inject_cached_value(ok_bytes, "B17", "999")
    tampered_err = _inject_cached_value(ok_bytes, "B17", "#VALUE!", is_error=True)
    assert (await grade_uploaded_office_file(None, q504, "tnum.xlsx", tampered_num, agent_id=None))["step_results"][0]["earned_score"] == 0
    assert (await grade_uploaded_office_file(None, q504, "terr.xlsx", tampered_err, agent_id=None))["step_results"][0]["earned_score"] == 0


@pytest.mark.asyncio
async def test_bug1_504_honest_formula_variants_and_multicell_coverage_pass():
    q504, raw504 = _load_seed_excel("504-86")

    # 标准 MAX、绝对引用 MAX、SUBTOTAL(4,...)、LARGE(...,1) 以及带准确缓存值 -> 均得 2.5/2.5
    good_variants = [
        {col: f"=MAX({col}4:{col}16)" for col in "BCDEF"},
        {col: "=MAX($" + col + "$4:$" + col + "$16)" for col in "BCDEF"},
        {col: f"=SUBTOTAL(4,{col}4:{col}16)" for col in "BCDEF"},
        {col: f"=LARGE({col}4:{col}16,1)" for col in "BCDEF"},
    ]
    for idx, formulas in enumerate(good_variants):
        wb = openpyxl.load_workbook(io.BytesIO(raw504))
        for col, expr in formulas.items():
            wb["Sheet1"][f"{col}17"] = expr
        b = _save_wb(wb)
        if idx == 0:
            for col, val in (("B", "31"), ("C", "63"), ("D", "11"), ("E", "30"), ("F", "160")):
                b = _inject_cached_value(b, f"{col}17", val)
        res = await grade_uploaded_office_file(None, q504, f"good_{idx}.xlsx", b, agent_id=None)
        assert res["step_results"][0]["earned_score"] == 2.5, f"合法变体 #{idx} 必须满分"

    # 显式多格目标区域（B5:D5）：只填 1 格 -> 0 分，全填 -> 10 分
    wb0 = openpyxl.Workbook()
    ws0 = wb0.active
    ws0.title = "Sheet1"
    ws0.append(["项目", "一月", "二月", "三月"])
    ws0.append(["A", 10, 20, 30])
    ws0.append(["B", 40, 50, 60])
    ws0.append(["C", 70, 80, 90])
    ws0.append(["最高值", None, None, None])
    init_b = _save_wb(wb0)
    q_rng = _make_custom_excel_question(
        9601, init_b, ["Sheet1"],
        [{"index": 1, "score": 10.0, "desc": "在B5:D5单元格使用MAX函数计算各月最高值", "checks": ["formula"]}],
    )
    wb_one = openpyxl.load_workbook(io.BytesIO(init_b))
    wb_one["Sheet1"]["B5"] = "=MAX(B2:B4)"
    assert (await grade_uploaded_office_file(None, q_rng, "one.xlsx", _save_wb(wb_one), agent_id=None))["earned_score"] == 0
    wb_all = openpyxl.load_workbook(io.BytesIO(init_b))
    for col in "BCD":
        wb_all["Sheet1"][f"{col}5"] = f"=MAX({col}2:{col}4)"
    assert (await grade_uploaded_office_file(None, q_rng, "all.xlsx", _save_wb(wb_all), agent_id=None))["earned_score"] == 10

    # 525-69 S3（各学科平均分）：只填 1 科 -> 0 分；填满 5 科 ROUND(AVERAGE, 1) + 格式 -> 2.5/2.5
    q525, raw525 = _load_seed_excel("525-69")
    wb_525_1 = openpyxl.load_workbook(io.BytesIO(raw525))
    wb_525_1["Sheet1"]["B24"] = "=AVERAGE(B2:B23)"
    assert (await grade_uploaded_office_file(None, q525, "525_1col.xlsx", _save_wb(wb_525_1), agent_id=None))["step_results"][2]["earned_score"] == 0
    wb_525_rnd = openpyxl.load_workbook(io.BytesIO(raw525))
    for col in "BCDEF":
        wb_525_rnd["Sheet1"][f"{col}24"] = f"=ROUND(AVERAGE({col}2:{col}23),1)"
        wb_525_rnd["Sheet1"][f"{col}24"].number_format = "0.0"
    assert (await grade_uploaded_office_file(None, q525, "525_rnd.xlsx", _save_wb(wb_525_rnd), agent_id=None))["step_results"][2]["earned_score"] == 2.5

    # 402-28 S3（每位女生平均视力值）：只填 1 行 -> 0 分；502-24 S1：只填部分 -> 0 分
    q402, raw402 = _load_seed_excel("402-28")
    wb_402_1 = openpyxl.load_workbook(io.BytesIO(raw402))
    wb_402_1["Sheet1"].title = "体质健康表"
    wb_402_1["体质健康表"]["G3"] = "=AVERAGE(E3:F3)"
    assert (await grade_uploaded_office_file(None, q402, "402_1row.xlsx", _save_wb(wb_402_1), agent_id=None))["step_results"][2]["earned_score"] == 0

    q502, raw502 = _load_seed_excel("502-24")
    wb_502_part = openpyxl.load_workbook(io.BytesIO(raw502))
    for r in range(3, 6):
        wb_502_part["Sheet1"][f"G{r}"] = f"=SUM(B{r}:F{r})"
    assert (await grade_uploaded_office_file(None, q502, "502_part.xlsx", _save_wb(wb_502_part), agent_id=None))["step_results"][0]["earned_score"] == 0


@pytest.mark.asyncio
@pytest.mark.parametrize("variant", ["valid", "weight_included", "missing_last", "missing_eye", "missing_original_record"])
async def test_402_average_uses_both_eyes_for_every_record(variant):
    question, initial = _load_seed_excel("402-28")
    wb = openpyxl.load_workbook(io.BytesIO(initial))
    ws = wb["Sheet1"]
    ws.title = "体质健康表"
    if variant != "missing_original_record":
        for c, value in enumerate(["合成记录", "2005-7-20", 166, 48.5, 5.1, 5], 1):
            ws.cell(12, c).value = value
    for row in range(3, 13 if variant != "missing_original_record" else 12):
        if variant != "missing_last" or row != 12:
            first_col = "D" if variant == "weight_included" else "E"
            ws[f"G{row}"] = f"=AVERAGE({first_col}{row}:F{row})"
        ws[f"G{row}"].number_format = "0.0"
    if variant == "missing_eye":
        ws["F6"] = None
    elif variant == "missing_original_record":
        for col in range(1, 8):
            ws.cell(11, col).value = None
    result = await grade_uploaded_office_file(None, question, "vision.xlsx", _save_wb(wb), agent_id=None)
    step = result["step_results"][2]
    if variant == "valid":
        assert step["earned_score"] == step["max_score"] == 2.5
    else:
        assert not step["is_correct"]
        assert 0 < step["earned_score"] < step["max_score"]  # 独立保留格式分


@pytest.mark.asyncio
@pytest.mark.parametrize("sample", ["unchanged", "deleted", "value_only", "wrong_formula", "equivalent"])
async def test_502_summary_requires_sample_cell_to_still_be_a_valid_formula(sample):
    question, initial = _load_seed_excel("502-24")
    wb = openpyxl.load_workbook(io.BytesIO(initial))
    ws = wb["Sheet1"]
    assert ws["G2"].data_type == ws["B6"].data_type == "f"
    for row in range(3, 6):
        ws[f"G{row}"] = f"=SUM(B{row}:F{row})"
    for col in "CDEFG":
        ws[f"{col}6"] = f"=SUM({col}2:{col}5)"
    if sample != "unchanged":
        ws["B6"] = {"deleted": None, "value_only": 100, "wrong_formula": "=SUM(C2:C5)", "equivalent": "=SUM($B$2:$B$5)"}[sample]
    result = await grade_uploaded_office_file(None, question, "summary.xlsx", _save_wb(wb), agent_id=None)
    assert result["step_results"][0]["earned_score"] == (2.5 if sample in {"unchanged", "equivalent"} else 0)


def test_excel_keeps_raw_step_fraction_for_office_aggregation():
    question, initial = _load_seed_excel("402-28")
    wb = openpyxl.load_workbook(io.BytesIO(initial))
    wb["Sheet1"]["G3"].number_format = "0.0"
    before = _analyze_excel_bytes_in_memory(initial)
    after = _analyze_excel_bytes_in_memory(_save_wb(wb))
    deltas = _compute_excel_deltas(after, before, before["sheet_names"])
    step = _evaluate_one_excel_step(question.grading_rubric_json["steps"][2], after, before, before["sheet_names"], deltas)
    assert step["earned_score"] == 1.25 and step["max_score"] == 2.5


# ---------------------------------------------------------------------------
# Bug 2: 504-86 复制漏城市记录 -> 复制与筛选两步均得 0 分
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
@pytest.mark.parametrize("variant", ["exact", "sorted_and_normalized", "swapped_fields"])
async def test_504_copy_and_filter_preserve_positions_within_each_record(variant):
    question, initial = _load_seed_excel("504-86")
    wb = openpyxl.load_workbook(io.BytesIO(initial))
    source, target = wb["Sheet1"], wb["空气质量"]
    rows = list(range(1, 17))
    if variant == "sorted_and_normalized":
        rows[3:] = reversed(rows[3:])
    for dst_row, src_row in enumerate(rows, 1):
        for col in range(1, 7):
            target.cell(dst_row, col).value = source.cell(src_row, col).value
    if variant == "swapped_fields":
        assert target["C4"].value != target["D4"].value
        target["C4"].value, target["D4"].value = target["D4"].value, target["C4"].value
    elif variant == "sorted_and_normalized":
        target["C4"].value = f" {target['C4'].value:.1f} "
        target["D4"].number_format = "0.00"
    _apply_504_filter_on_air(target, 16)
    result = await grade_uploaded_office_file(None, question, "copy.xlsx", _save_wb(wb), agent_id=None)
    expected = 0 if variant == "swapped_fields" else 2.5
    assert [step["earned_score"] for step in result["step_results"][2:4]] == [expected, expected]

@pytest.mark.asyncio
async def test_bug2_504_omitted_or_tampered_city_record_fails_both_copy_and_filter():
    q504, raw504 = _load_seed_excel("504-86")

    # 1) 漏复制最后一条城市（南通 R16，仅复制 A1:F15）+ 合法自动筛选 -> 复制 0 且筛选 0
    wb_drop_last = openpyxl.load_workbook(io.BytesIO(raw504))
    ws1, ws2 = wb_drop_last["Sheet1"], wb_drop_last["空气质量"]
    for r in range(1, 16):
        for c in range(1, 7):
            ws2.cell(r, c).value = ws1.cell(r, c).value
    _apply_504_filter_on_air(ws2, 15, set_hidden=True)
    res_dl = await grade_uploaded_office_file(None, q504, "drop_last.xlsx", _save_wb(wb_drop_last), agent_id=None)
    assert res_dl["step_results"][2]["earned_score"] == 0, "漏复制南通：复制步必须 0 分"
    assert res_dl["step_results"][3]["earned_score"] == 0, "漏复制南通：筛选步必须 0 分"

    # 2) 漏复制首条城市（南京 R4）+ 合法自动筛选 -> 复制 0 且筛选 0
    wb_drop_first = openpyxl.load_workbook(io.BytesIO(raw504))
    ws1, ws2 = wb_drop_first["Sheet1"], wb_drop_first["空气质量"]
    dst_r = 1
    for r in range(1, 17):
        if r == 4:
            continue
        for c in range(1, 7):
            ws2.cell(dst_r, c).value = ws1.cell(r, c).value
        dst_r += 1
    _apply_504_filter_on_air(ws2, 15, set_hidden=True)
    res_df = await grade_uploaded_office_file(None, q504, "drop_first.xlsx", _save_wb(wb_drop_first), agent_id=None)
    assert res_df["step_results"][2]["earned_score"] == 0
    assert res_df["step_results"][3]["earned_score"] == 0

    # 3) 漏复制命中的唯一城市（泰州 R15）+ 仅 criteria 自动筛选 -> 复制 0 且筛选 0
    wb_drop_hit = openpyxl.load_workbook(io.BytesIO(raw504))
    ws1, ws2 = wb_drop_hit["Sheet1"], wb_drop_hit["空气质量"]
    dst_r = 1
    for r in range(1, 17):
        if r == 15:
            continue
        for c in range(1, 7):
            ws2.cell(dst_r, c).value = ws1.cell(r, c).value
        dst_r += 1
    _apply_504_filter_on_air(ws2, 15, set_hidden=False)
    res_dh = await grade_uploaded_office_file(None, q504, "drop_hit.xlsx", _save_wb(wb_drop_hit), agent_id=None)
    assert res_dh["step_results"][2]["earned_score"] == 0
    assert res_dh["step_results"][3]["earned_score"] == 0

    # 4) 漏南通但重复复制南京凑足 13 行 / 86 格 + 合法自动筛选 -> 复制 0 且筛选 0
    wb_dup = openpyxl.load_workbook(io.BytesIO(raw504))
    ws1, ws2 = wb_dup["Sheet1"], wb_dup["空气质量"]
    for r in range(1, 16):
        for c in range(1, 7):
            ws2.cell(r, c).value = ws1.cell(r, c).value
    for c in range(1, 7):
        ws2.cell(16, c).value = ws1.cell(4, c).value
    _apply_504_filter_on_air(ws2, 16, set_hidden=True)
    res_dup = await grade_uploaded_office_file(None, q504, "dup_pad.xlsx", _save_wb(wb_dup), agent_id=None)
    assert res_dup["step_results"][2]["earned_score"] == 0
    assert res_dup["step_results"][3]["earned_score"] == 0

    # 5) 完整复制 A1:F16（含额外第 17 行汇总也合法）+ 完整公式与图表 -> 10/10
    wb_full = openpyxl.load_workbook(io.BytesIO(raw504))
    ws1, ws2 = wb_full["Sheet1"], wb_full["空气质量"]
    for col in "BCDEF":
        ws1[f"{col}17"] = f"=MAX({col}4:{col}16)"
    ch = BarChart()
    ch.title = "江苏省13个城市PM2.5浓度情况"
    ch.add_data(Reference(ws1, min_col=2, min_row=3, max_row=16), titles_from_data=True)
    ws1.add_chart(ch, "H3")
    for r in range(1, 18):
        for c in range(1, 7):
            ws2.cell(r, c).value = ws1.cell(r, c).value
    _apply_504_filter_on_air(ws2, 16, set_hidden=True)
    res_full = await grade_uploaded_office_file(None, q504, "504_extra_row.xlsx", _save_wb(wb_full), agent_id=None)
    assert res_full["earned_score"] == 10 and res_full["is_correct"] is True

    # 6) 筛选结果复制题（“将筛选结果复制到工作表‘结果’中”）仅复制命中的 1 行仍应通过
    wb_fc0 = openpyxl.Workbook()
    ws_s = wb_fc0.active
    ws_s.title = "Sheet1"
    ws_s.append(["城市", "PM2.5"])
    ws_s.append(["南京", 23])
    ws_s.append(["泰州", 26])
    wb_fc0.create_sheet("结果")
    fc_init = _save_wb(wb_fc0)
    q_fc = _make_custom_excel_question(
        9602, fc_init, ["Sheet1", "结果"],
        [{"index": 1, "score": 10.0, "desc": "将筛选结果复制到工作表“结果”中", "checks": ["data_change"]}],
    )
    wb_fc_ok = openpyxl.load_workbook(io.BytesIO(fc_init))
    wb_fc_ok["结果"].append(["城市", "PM2.5"])
    wb_fc_ok["结果"].append(["泰州", 26])
    assert (await grade_uploaded_office_file(None, q_fc, "fc_ok.xlsx", _save_wb(wb_fc_ok), agent_id=None))["earned_score"] == 10


# ---------------------------------------------------------------------------
# Bug 3: 408-28 等图表类型强校验（折线图拒绝柱形图/条形图/饼图等）
# ---------------------------------------------------------------------------
def _fill_408_line_chart(chart, sheet):
    chart.title = "云计算专利申请变化情况"
    chart.add_data(Reference(sheet, min_col=2, max_col=3, min_row=2, max_row=14), titles_from_data=True)
    chart.set_categories(Reference(sheet, min_col=1, min_row=3, max_row=14))
    for series in chart.series:
        series.marker.symbol = "circle"
    return chart


@pytest.mark.asyncio
@pytest.mark.parametrize("variant", [
    "embedded", "chartsheet_with_bar", "one_short_series", "truncated_values", "truncated_categories",
    "no_markers", "one_unmarked_series", "no_title", "incorrect_title", "wrong_sheet", "missing_source_value", "deleted_source_sheet",
])
async def test_408_line_chart_requires_complete_series_categories_markers_and_title(variant):
    question, initial = _load_seed_excel("408-28")
    wb = openpyxl.load_workbook(io.BytesIO(initial))
    ws = wb["Sheet1"]
    chart = _fill_408_line_chart(LineChart(), wb["Sheet2"] if variant == "wrong_sheet" else ws)
    if variant == "one_short_series":
        chart.series = chart.series[:1]
        chart.series[0].val.numRef.f = str(Reference(ws, min_col=2, min_row=3, max_row=4))
    elif variant == "truncated_values":
        chart.series[1].val.numRef.f = str(Reference(ws, min_col=3, min_row=3, max_row=13))
    elif variant == "truncated_categories":
        chart.set_categories(Reference(ws, min_col=1, min_row=3, max_row=13))
    elif variant in {"no_markers", "one_unmarked_series"}:
        chart.series[0].marker.symbol = None
        if variant == "no_markers":
            chart.series[1].marker.symbol = None
    elif variant in {"no_title", "incorrect_title"}:
        chart.title = None if variant == "no_title" else "其他标题"
    if variant == "chartsheet_with_bar":
        bar = BarChart()
        bar.add_data(Reference(ws, min_col=2, min_row=2, max_row=5), titles_from_data=True)
        ws.add_chart(bar, "E2")
        wb.create_chartsheet("趋势图").add_chart(chart)
    elif variant == "deleted_source_sheet":
        wb.create_chartsheet("趋势图").add_chart(chart)
        del wb[ws.title]
    else:
        if variant == "missing_source_value":
            ws["C8"] = None
        ws.add_chart(chart, "E2")
    step = (await grade_uploaded_office_file(None, question, "trend.xlsx", _save_wb(wb), agent_id=None))["step_results"][2]
    assert step["earned_score"] == (3.4 if variant in {"embedded", "chartsheet_with_bar"} else 0)


@pytest.mark.asyncio
async def test_line_chart_does_not_require_properties_not_in_the_step():
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["类别", "数值"])
    ws.append(["甲", 3])
    ws.append(["乙", 4])
    init_bytes = _save_wb(wb)
    question = _make_custom_excel_question(
        9603, init_bytes, [ws.title], [{"index": 1, "score": 10, "desc": "绘制折线图", "checks": ["chart"]}],
    )
    chart = LineChart()
    chart.add_data(Reference(ws, min_col=2, min_row=2, max_row=3))
    ws.add_chart(chart, "E2")
    result = await grade_uploaded_office_file(None, question, "plain.xlsx", _save_wb(wb), agent_id=None)
    assert result["earned_score"] == 10


@pytest.mark.asyncio
async def test_bug3_chart_type_enforcement_on_408_504_and_415():
    q408, raw408 = _load_seed_excel("408-28")
    wrong_charts = [
        ("column", BarChart()),
        ("bar", BarChart()),
        ("pie", PieChart()),
        ("area", AreaChart()),
        ("radar", RadarChart()),
    ]
    wrong_charts[1][1].type = "bar"
    for name, ch in wrong_charts:
        wb = openpyxl.load_workbook(io.BytesIO(raw408))
        ws = wb["Sheet1"]
        ch.add_data(Reference(ws, min_col=2, max_col=3, min_row=2, max_row=14), titles_from_data=True)
        ws.add_chart(ch, "E2")
        res = await grade_uploaded_office_file(None, q408, f"408_{name}.xlsx", _save_wb(wb), agent_id=None)
        assert res["step_results"][2]["earned_score"] == 0, f"408 折线图插入 {name} 必须 0 分"

    # LineChart3D 也识别为折线图
    wb_l3d = openpyxl.load_workbook(io.BytesIO(raw408))
    ws_l3d = wb_l3d["Sheet1"]
    ws_l3d.add_chart(_fill_408_line_chart(LineChart3D(), ws_l3d), "E2")
    assert (await grade_uploaded_office_file(None, q408, "408_l3d.xlsx", _save_wb(wb_l3d), agent_id=None))["step_results"][2]["earned_score"] == 3.4

    # 408-28 完整正确作答（含 LineChart）-> 10/10
    wb_408 = openpyxl.load_workbook(io.BytesIO(raw408))
    ws = wb_408["Sheet1"]
    ws.merge_cells("A1:C1")
    ws["A1"] = "2010-2021云计算专利申请"
    ws["A1"].font = Font(name="黑体", size=15)
    ws["A1"].alignment = Alignment(horizontal="center")
    for r in range(1, 15):
        ws.row_dimensions[r].height = 16
        for c in range(1, 4):
            ws.cell(r, c).alignment = Alignment(horizontal="center")
    ws.add_chart(_fill_408_line_chart(LineChart(), ws), "E2")
    assert (await grade_uploaded_office_file(None, q408, "408_ok.xlsx", _save_wb(wb_408), agent_id=None))["earned_score"] == 10

    # 504-86 S2（簇状柱形图）：折线图/条形图/饼图 -> 0 分
    q504, raw504 = _load_seed_excel("504-86")
    bar_h = BarChart()
    bar_h.type = "bar"
    for bad_ch in (LineChart(), PieChart(), bar_h):
        wb = openpyxl.load_workbook(io.BytesIO(raw504))
        bad_ch.add_data(Reference(wb["Sheet1"], min_col=2, min_row=3, max_row=16), titles_from_data=True)
        wb["Sheet1"].add_chart(bad_ch, "H3")
        assert (await grade_uploaded_office_file(None, q504, "504_badch.xlsx", _save_wb(wb), agent_id=None))["step_results"][1]["earned_score"] == 0

    # 415-28 S4（饼图，在 Sheet1）：BarChart/LineChart -> 0 分；PieChart -> 2.5 分
    q415, raw415 = _load_seed_excel("415-28")
    for bad_ch in (BarChart(), LineChart()):
        wb = openpyxl.load_workbook(io.BytesIO(raw415))
        bad_ch.add_data(Reference(wb["08212"], min_col=3, min_row=1, max_row=5), titles_from_data=True)
        wb["Sheet1"].add_chart(bad_ch, "B2")
        assert (await grade_uploaded_office_file(None, q415, "415_badch.xlsx", _save_wb(wb), agent_id=None))["step_results"][3]["earned_score"] == 0
    wb_pie = openpyxl.load_workbook(io.BytesIO(raw415))
    pch = PieChart()
    pch.add_data(Reference(wb_pie["08212"], min_col=3, min_row=1, max_row=5), titles_from_data=True)
    wb_pie["Sheet1"].add_chart(pch, "B2")
    assert (await grade_uploaded_office_file(None, q415, "415_pie.xlsx", _save_wb(wb_pie), agent_id=None))["step_results"][3]["earned_score"] == 2.5


# ---------------------------------------------------------------------------
# 回归保障：6 套真实完整满分作答均 10/10，全部 28 套真实素材垃圾攻击均 0 分
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_all_six_real_solutions_score_10_and_all_28_assets_reject_garbage():
    q525, raw525 = _load_seed_excel("525-69")
    wb = openpyxl.load_workbook(io.BytesIO(raw525))
    ws = wb["Sheet1"]
    rows_525 = sorted([[ws.cell(r, c).value for c in range(1, 7)] for r in range(2, 24)], key=lambda row: float(row[1]), reverse=True)
    for idx_r, rv in enumerate(rows_525, start=2):
        for idx_c, v in enumerate(rv, start=1):
            ws.cell(idx_r, idx_c).value = v
        ws[f"G{idx_r}"] = f"=SUM(B{idx_r}:F{idx_r})"
    for col in "BCDEF":
        ws[f"{col}24"] = f"=AVERAGE({col}2:{col}23)"
        ws[f"{col}24"].number_format = "0.0"
    for c in range(1, 8):
        ws.cell(1, c).font = Font(color="FF0000FF")
    assert (await grade_uploaded_office_file(None, q525, "525.xlsx", _save_wb(wb), agent_id=None))["earned_score"] == 10

    q502, raw502 = _load_seed_excel("502-24")
    wb = openpyxl.load_workbook(io.BytesIO(raw502))
    ws = wb["Sheet1"]
    rows_502 = sorted([[ws.cell(r, c).value for c in range(1, 7)] for r in range(2, 6)], key=lambda row: int(row[0]))
    for idx_r, rv in enumerate(rows_502, start=2):
        for idx_c, v in enumerate(rv, start=1):
            ws.cell(idx_r, idx_c).value = v
        ws[f"G{idx_r}"] = f"=SUM(B{idx_r}:F{idx_r})"
    for col in "CDEF":
        ws[f"{col}6"] = f"=SUM({col}2:{col}5)"
    ws["G6"] = "=SUM(B6:F6)"
    ws.row_dimensions[1].height = 20
    ws.auto_filter.ref = "A1:G5"
    ws.auto_filter.filterColumn.append(FilterColumn(colId=6, customFilters=CustomFilters(customFilter=[CustomFilter(operator="greaterThan", val="800")])))
    assert (await grade_uploaded_office_file(None, q502, "502.xlsx", _save_wb(wb), agent_id=None))["earned_score"] == 10

    q423, raw423 = _load_seed_excel("423-28")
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

    q402, raw402 = _load_seed_excel("402-28")
    wb = openpyxl.load_workbook(io.BytesIO(raw402))
    ws = wb["Sheet1"]
    ws.title = "体质健康表"
    ws.merge_cells("A1:G1")
    ws["A1"].alignment = Alignment(horizontal="center")
    ws["A1"].font = Font(name="隶书", size=22, underline="single")
    for c_i, v in enumerate(["汪婷", "2005-7-20", 166, 48.5, 5.1, 5], 1):
        ws.cell(12, c_i).value = v
    rows_402 = sorted([[ws.cell(r, c).value for c in range(1, 7)] for r in range(3, 13)], key=lambda row: float(row[2]))
    for r_i, rv in enumerate(rows_402, start=3):
        for c_i, v in enumerate(rv, start=1):
            ws.cell(r_i, c_i).value = v
        ws[f"G{r_i}"] = f"=AVERAGE(E{r_i}:F{r_i})"
        ws[f"G{r_i}"].number_format = "0.0"
    assert (await grade_uploaded_office_file(None, q402, "402.xlsx", _save_wb(wb), agent_id=None))["earned_score"] == 10

    payload = _load_seed_payload()
    excel_qs = [q for q in payload["questions"] if q["question_type"] == "op_excel"]
    assert len(excel_qs) == 28
    for idx, raw_q in enumerate(excel_qs):
        q, unpacked = _to_question(raw_q, qid=3000 + idx)
        wb_g = openpyxl.load_workbook(io.BytesIO(unpacked))
        wb_g.active["Z99"] = "garbage"
        wb_g.active["AA100"] = "=SUM(Z98:Z99)"
        res_g = await grade_uploaded_office_file(None, q, "junk.xlsx", _save_wb(wb_g), agent_id=None)
        assert res_g["earned_score"] == 0, f"{raw_q.get('source_refs')} 垃圾攻击泄露得分: {res_g['step_results']}"
