"""信息技术会考 Excel 严格阅卷专项实验与回归测试：
1. 真实 504 套卷 04.xlsx 空气质量自动筛选正确作答得分 + 防作弊反例零分；
2. 真实题库 502-24 / 423-28 / 402-28 等素材核验；
3. 缺失显式指定目标工作表（删除/改名/初始不存在）时，公式、筛选、排序、格式、图表及数据变更在别表作答均须得 0 分；
4. 既有公式错范围/错格子/跨表引用与筛选错列/短选区反例维持 0 分。
"""

import base64
import gzip
import hashlib
import io
import json
import zlib

import openpyxl
from openpyxl.chart import BarChart, Reference
from openpyxl.worksheet.filters import CustomFilter, CustomFilters, FilterColumn, SortState
import pytest

from app.models.it.exam import ItExamQuestion
from app.services.it_exam.grading import grade_uploaded_office_file
from app.services.it_exam.grading_excel_rules import extract_required_target_sheets
from app.services.it_exam.grading_office import _unpack_and_validate_office_bytes
from app.services.it_exam.service import SEED_FILE


def _load_seed_excel_question(source_ref: str) -> tuple[ItExamQuestion, bytes]:
    with gzip.open(SEED_FILE, "rt", encoding="utf-8") as gz:
        payload = json.load(gz)
    raw_q = next(
        q for q in payload["questions"]
        if q["question_type"] == "op_excel" and source_ref in (q.get("source_refs") or [])
    )
    raw_bytes = zlib.decompress(base64.b64decode(raw_q["asset_blob_b64"]))
    unpacked, err = _unpack_and_validate_office_bytes("op_excel", raw_bytes)
    assert err is None
    q = ItExamQuestion(
        id=9000 + abs(hash(source_ref)) % 1000,
        section_type="operation",
        question_type="op_excel",
        content_hash=raw_q["content_hash"],
        title=raw_q["title"],
        score=raw_q["score"],
        stem_md=raw_q["stem_md"],
        answer_json=raw_q.get("answer_json") or {},
        asset_blob_b64=raw_q["asset_blob_b64"],
        grading_rubric_json=raw_q["grading_rubric_json"],
    )
    return q, unpacked


def _save_wb(wb: openpyxl.Workbook) -> bytes:
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _make_two_sheet_workbook(s1: str = "目标表", s2: str = "其他表") -> bytes:
    wb = openpyxl.Workbook()
    ws1 = wb.active
    ws1.title = s1
    ws1.append(["姓名", "成绩", "班级", "干扰列"])
    ws1.append(["甲", 80, "一班", 10])
    ws1.append(["乙", 90, "一班", 20])
    ws1.append(["丙", 70, "二班", 30])
    ws2 = wb.create_sheet(s2)
    ws2.append(["姓名", "成绩", "班级", "干扰列"])
    ws2.append(["甲", 80, "一班", 10])
    ws2.append(["乙", 90, "一班", 20])
    ws2.append(["丙", 70, "二班", 30])
    return _save_wb(wb)


def _make_question(qid: int, init_bytes: bytes, init_sheets: list[str], desc: str, checks: list[str]) -> ItExamQuestion:
    return ItExamQuestion(
        id=qid,
        section_type="operation",
        question_type="op_excel",
        content_hash=f"exp_xls_{qid}",
        title=f"Excel实验题{qid}",
        score=10,
        stem_md=desc,
        answer_json={},
        asset_blob_b64=base64.b64encode(zlib.compress(init_bytes)).decode("ascii"),
        grading_rubric_json={
            "initial_sha256": hashlib.sha256(init_bytes).hexdigest(),
            "initial_sheets": init_sheets,
            "steps": [{"index": 1, "score": 10.0, "desc": desc, "checks": checks}],
        },
    )


def _copy_504_sheet1_to_air(wb: openpyxl.Workbook) -> None:
    ws1, ws2 = wb["Sheet1"], wb["空气质量"]
    if ws2.cell(3, 1).value is not None:
        return
    for r in range(1, 17):
        for c in range(1, 7):
            ws2.cell(r, c).value = ws1.cell(r, c).value


def _apply_504_filter(
    raw_bytes: bytes,
    *,
    af_ref: str = "A3:F16",
    pm_col: int = 1,
    pm_op: str = "greaterThan",
    pm_val: str = "25",
    o3_col: int = 5,
    o3_op: str = "lessThan",
    o3_val: str = "150",
    include_o3: bool = True,
    set_hidden: bool = True,
    clear_hidden: bool = False,
    extra_col: bool = False,
) -> bytes:
    wb = openpyxl.load_workbook(io.BytesIO(raw_bytes))
    _copy_504_sheet1_to_air(wb)
    ws = wb["空气质量"]
    ws.auto_filter.ref = af_ref
    cols = [FilterColumn(colId=pm_col, customFilters=CustomFilters(customFilter=[CustomFilter(operator=pm_op, val=pm_val)]))]
    if include_o3:
        cols.append(FilterColumn(colId=o3_col, customFilters=CustomFilters(customFilter=[CustomFilter(operator=o3_op, val=o3_val)])))
    if extra_col:
        cols.append(FilterColumn(colId=2, customFilters=CustomFilters(customFilter=[CustomFilter(operator="greaterThan", val="10")])))
    ws.auto_filter.filterColumn = cols
    for r in range(4, 17):
        if clear_hidden:
            ws.row_dimensions[r].hidden = False
        elif set_hidden:
            pm25 = ws.cell(r, 2).value
            o3 = ws.cell(r, 6).value
            ws.row_dimensions[r].hidden = not (pm25 > 25 and o3 < 150)
    return _save_wb(wb)


@pytest.mark.asyncio
async def test_real_504_air_quality_filter_correct_reapply_passes():
    """真实 504 套卷 04.xlsx：正确重做空气质量筛选（含全选区、B3:F16 子列选区、仅 criteria 无隐藏行、仅隐藏行）均须得 2.5/2.5"""
    q504, raw504 = _load_seed_excel_question("504-86")

    # 1. 标准重做：A3:F16 + PM2.5>25 + 臭氧<150 + 隐藏 12 条不满足记录
    res_std = await grade_uploaded_office_file(None, q504, "04.xlsx", _apply_504_filter(raw504), agent_id=None)
    step4 = res_std["step_results"][3]
    assert step4["earned_score"] == 2.5
    assert step4["is_correct"] is True

    # 2. openpyxl 仅写 filterColumn 并将全部行设为可见（hidden_row_count 0 < init 12）
    res_crit_only = await grade_uploaded_office_file(
        None, q504, "04_crit.xlsx", _apply_504_filter(raw504, set_hidden=False, clear_hidden=True), agent_id=None
    )
    assert res_crit_only["step_results"][3]["earned_score"] == 2.5

    # 3. 选区从 B 列开始 B3:F16（PM2.5 为 colId=0 -> abs 1，臭氧为 colId=4 -> abs 5）
    res_subcol = await grade_uploaded_office_file(
        None, q504, "04_b3f16.xlsx", _apply_504_filter(raw504, af_ref="B3:F16", pm_col=0, o3_col=4), agent_id=None
    )
    assert res_subcol["step_results"][3]["earned_score"] == 2.5

    # 4. 仅启用 A3:F16 并精准隐藏 12 条不满足行（无 customFilters）
    wb_hid = openpyxl.load_workbook(io.BytesIO(raw504))
    _copy_504_sheet1_to_air(wb_hid)
    ws_h = wb_hid["空气质量"]
    ws_h.auto_filter.ref = "A3:F16"
    ws_h.auto_filter.filterColumn = []
    for r in range(4, 17):
        ws_h.row_dimensions[r].hidden = not (ws_h.cell(r, 2).value > 25 and ws_h.cell(r, 6).value < 150)
    res_hid = await grade_uploaded_office_file(None, q504, "04_hid.xlsx", _save_wb(wb_hid), agent_id=None)
    assert res_hid["step_results"][3]["earned_score"] == 2.5


@pytest.mark.asyncio
async def test_real_504_air_quality_filter_anticheat_counterexamples_zero():
    """真实 504 套卷 04.xlsx 反例：原文件直传、短选区、错列、错阈值、缺条件、多条件、漏隐藏、删/改表均须得 0 分"""
    q504, raw504 = _load_seed_excel_question("504-86")

    # 1. 原素材原样上传 -> 0/10
    res_raw = await grade_uploaded_office_file(None, q504, "04.xlsx", raw504, agent_id=None)
    assert res_raw["earned_score"] == 0
    assert res_raw["step_results"][3]["earned_score"] == 0

    # 2. 短选区 A3:F10 / A3:F15（漏掉末尾数据行）-> 0/2.5
    for short_ref in ("A3:F10", "A3:F15"):
        res_s = await grade_uploaded_office_file(None, q504, "short.xlsx", _apply_504_filter(raw504, af_ref=short_ref), agent_id=None)
        assert res_s["step_results"][3]["earned_score"] == 0, f"短选区 {short_ref} 不得得分"

    # 3. 错列（PM10>25 或 二氧化氮<150）-> 0/2.5
    res_wc1 = await grade_uploaded_office_file(None, q504, "wc1.xlsx", _apply_504_filter(raw504, pm_col=2), agent_id=None)
    res_wc2 = await grade_uploaded_office_file(None, q504, "wc2.xlsx", _apply_504_filter(raw504, o3_col=4), agent_id=None)
    assert res_wc1["step_results"][3]["earned_score"] == 0
    assert res_wc2["step_results"][3]["earned_score"] == 0

    # 4. 错阈值或错比较符（PM2.5>=25, PM2.5>20, 臭氧<=150, 臭氧<160）-> 0/2.5
    bad_thresholds = [
        {"pm_op": "greaterThanOrEqual"},
        {"pm_val": "20"},
        {"o3_op": "lessThanOrEqual"},
        {"o3_val": "160"},
        {"include_o3": False},
        {"extra_col": True},
    ]
    for kwargs in bad_thresholds:
        res_bt = await grade_uploaded_office_file(None, q504, "bad_thr.xlsx", _apply_504_filter(raw504, **kwargs), agent_id=None)
        assert res_bt["step_results"][3]["earned_score"] == 0, f"错误条件 {kwargs} 不得得分"

    # 5. 清空筛选条件并取消隐藏（仅保留空下拉 A3:F16）-> 0/2.5
    wb_clr = openpyxl.load_workbook(io.BytesIO(raw504))
    _copy_504_sheet1_to_air(wb_clr)
    ws_c = wb_clr["空气质量"]
    ws_c.auto_filter.ref = "A3:F16"
    ws_c.auto_filter.filterColumn = []
    for r in range(4, 17):
        ws_c.row_dimensions[r].hidden = False
    res_clr = await grade_uploaded_office_file(None, q504, "clear.xlsx", _save_wb(wb_clr), agent_id=None)
    assert res_clr["step_results"][3]["earned_score"] == 0

    # 6. 条件正确但漏隐藏不满足行（南京 PM2.5=23 仍可见）-> 0/2.5
    wb_leak = openpyxl.load_workbook(io.BytesIO(_apply_504_filter(raw504)))
    wb_leak["空气质量"].row_dimensions[4].hidden = False
    res_leak = await grade_uploaded_office_file(None, q504, "leak.xlsx", _save_wb(wb_leak), agent_id=None)
    assert res_leak["step_results"][3]["earned_score"] == 0

    # 7. 删除“空气质量”并在 Sheet1 上施加完全相同的正确筛选 -> 0/2.5
    wb_del = openpyxl.load_workbook(io.BytesIO(raw504))
    del wb_del["空气质量"]
    ws1 = wb_del["Sheet1"]
    ws1.auto_filter.ref = "A3:F16"
    ws1.auto_filter.filterColumn = [
        FilterColumn(colId=1, customFilters=CustomFilters(customFilter=[CustomFilter(operator="greaterThan", val="25")])),
        FilterColumn(colId=5, customFilters=CustomFilters(customFilter=[CustomFilter(operator="lessThan", val="150")])),
    ]
    for r in range(4, 17):
        ws1.row_dimensions[r].hidden = not (ws1.cell(r, 2).value > 25 and ws1.cell(r, 6).value < 150)
    res_del = await grade_uploaded_office_file(None, q504, "del_air.xlsx", _save_wb(wb_del), agent_id=None)
    assert res_del["step_results"][3]["earned_score"] == 0


@pytest.mark.asyncio
async def test_missing_target_sheet_rejects_formula_on_other_sheet():
    """核心回归：缺少题目显式指定的目标工作表（删除/改名/初始缺失）时，在别表写正确公式必须得 0 分"""
    init_bytes = _make_two_sheet_workbook("目标表", "其他表")

    descs = [
        "在工作表“目标表”的 B5 中使用 SUM 函数汇总 B2:B4",
        "在“目标表”工作表的 B5 中使用 SUM 函数汇总 B2:B4",
        '在"目标表"工作表的 B5 中使用 SUM 函数汇总 B2:B4',
        "在“目标表”表中，在 B5 中使用 SUM 函数汇总 B2:B4",
        "在“目标表”的 B5 中使用 SUM 函数汇总 B2:B4",
    ]
    for idx, desc in enumerate(descs):
        q = _make_question(700 + idx, init_bytes, ["目标表", "其他表"], desc, ["formula"])

        # 反例 A：删除“目标表”，在“其他表”的 B5 写正确公式 -> 必须 0 分
        wb_del = openpyxl.load_workbook(io.BytesIO(init_bytes))
        del wb_del["目标表"]
        wb_del["其他表"]["B5"] = "=SUM(B2:B4)"
        res_del = await grade_uploaded_office_file(None, q, "del.xlsx", _save_wb(wb_del), agent_id=None)
        assert res_del["earned_score"] == 0, f"删表后别表公式不得分: {desc}"

        # 反例 B：把“目标表”改名为“错名表”，在“错名表”写正确公式 -> 必须 0 分
        wb_ren = openpyxl.load_workbook(io.BytesIO(init_bytes))
        wb_ren["目标表"].title = "错名表"
        wb_ren["错名表"]["B5"] = "=SUM(B2:B4)"
        res_ren = await grade_uploaded_office_file(None, q, "ren.xlsx", _save_wb(wb_ren), agent_id=None)
        assert res_ren["earned_score"] == 0, f"改表名后不得分: {desc}"

        # 反例 C：保留“目标表”不动，仅在“其他表”写正确公式 -> 必须 0 分
        wb_other = openpyxl.load_workbook(io.BytesIO(init_bytes))
        wb_other["其他表"]["B5"] = "=SUM(B2:B4)"
        res_other = await grade_uploaded_office_file(None, q, "other.xlsx", _save_wb(wb_other), agent_id=None)
        assert res_other["earned_score"] == 0, f"在非目标表写公式不得分: {desc}"

        # 正例：在“目标表”的 B5 写正确公式 -> 满分 10 分
        wb_ok = openpyxl.load_workbook(io.BytesIO(init_bytes))
        wb_ok["目标表"]["B5"] = "=SUM(B2:B4)"
        res_ok = await grade_uploaded_office_file(None, q, "ok.xlsx", _save_wb(wb_ok), agent_id=None)
        assert res_ok["earned_score"] == 10, f"目标表正确作答应满分: {desc}"

    # 反例 D：初始素材本身就没有题目显式命名的目标工作表（如“汇总表”/Sheet2）-> 在仅存的“其他表”写公式仍须 0 分
    wb_single = openpyxl.Workbook()
    ws_s = wb_single.active
    ws_s.title = "其他表"
    ws_s.append(["姓名", "成绩"])
    ws_s.append(["甲", 80])
    ws_s.append(["乙", 90])
    ws_s.append(["丙", 70])
    single_bytes = _save_wb(wb_single)

    for idx, desc in enumerate([
        "在工作表“汇总表”的 B5 中使用 SUM 函数汇总 B2:B4",
        "在“汇总表”工作表的 B5 中使用 SUM 函数汇总 B2:B4",
        "在“汇总表”的 B5 中使用 SUM 函数汇总 B2:B4",
        "在 Sheet2 的 B5 中使用 SUM 函数汇总 B2:B4",
    ]):
        q_abs = _make_question(720 + idx, single_bytes, ["其他表"], desc, ["formula"])
        wb_sub = openpyxl.load_workbook(io.BytesIO(single_bytes))
        wb_sub["其他表"]["B5"] = "=SUM(B2:B4)"
        res_abs = await grade_uploaded_office_file(None, q_abs, "abs.xlsx", _save_wb(wb_sub), agent_id=None)
        assert res_abs["earned_score"] == 0, f"初始无目标表时在别表写公式不得分: {desc}"


@pytest.mark.asyncio
async def test_missing_target_sheet_rejects_filter_sort_format_chart_on_other_sheet():
    """缺失题目指定工作表时，筛选、分类汇总、排序、格式、图表在别的表完成同样必须得 0 分"""
    init_bytes = _make_two_sheet_workbook("目标表", "其他表")

    # 1. 筛选（数值筛选 + 分类筛选）
    q_fnum = _make_question(731, init_bytes, ["目标表", "其他表"], "在工作表“目标表”中筛选出成绩大于85的记录", ["filter"])
    wb_f = openpyxl.load_workbook(io.BytesIO(init_bytes))
    del wb_f["目标表"]
    ws_o = wb_f["其他表"]
    ws_o.auto_filter.ref = "A1:D4"
    ws_o.auto_filter.filterColumn.append(
        FilterColumn(colId=1, customFilters=CustomFilters(customFilter=[CustomFilter(operator="greaterThan", val="85")]))
    )
    ws_o.row_dimensions[2].hidden = True
    ws_o.row_dimensions[4].hidden = True
    assert (await grade_uploaded_office_file(None, q_fnum, "fnum.xlsx", _save_wb(wb_f), agent_id=None))["earned_score"] == 0

    q_fcat = _make_question(732, init_bytes, ["目标表", "其他表"], "在“目标表”工作表中筛选出“一班”的记录", ["filter"])
    wb_fc = openpyxl.load_workbook(io.BytesIO(init_bytes))
    del wb_fc["目标表"]
    ws_fc = wb_fc["其他表"]
    ws_fc.auto_filter.ref = "A1:D4"
    ws_fc.auto_filter.add_filter_column(2, ["一班"])
    ws_fc.row_dimensions[4].hidden = True
    assert (await grade_uploaded_office_file(None, q_fcat, "fcat.xlsx", _save_wb(wb_fc), agent_id=None))["earned_score"] == 0

    # 2. 排序：删掉目标表后在“其他表”排好序 -> 0 分；在“目标表”排好序（即使题干无引号包裹“成绩”）-> 10 分
    q_sort = _make_question(733, init_bytes, ["目标表", "其他表"], "在工作表“目标表”中按成绩降序排序", ["sort"])
    wb_sd = openpyxl.load_workbook(io.BytesIO(init_bytes))
    del wb_sd["目标表"]
    wb_sd["其他表"]["A2"], wb_sd["其他表"]["B2"] = "乙", 90
    wb_sd["其他表"]["A3"], wb_sd["其他表"]["B3"] = "甲", 80
    wb_sd["其他表"]["A4"], wb_sd["其他表"]["B4"] = "丙", 70
    assert (await grade_uploaded_office_file(None, q_sort, "sdel.xlsx", _save_wb(wb_sd), agent_id=None))["earned_score"] == 0

    wb_sok = openpyxl.load_workbook(io.BytesIO(init_bytes))
    wb_sok["目标表"]["A2"], wb_sok["目标表"]["B2"] = "乙", 90
    wb_sok["目标表"]["A3"], wb_sok["目标表"]["B3"] = "甲", 80
    wb_sok["目标表"]["A4"], wb_sok["目标表"]["B4"] = "丙", 70
    assert (await grade_uploaded_office_file(None, q_sort, "sok.xlsx", _save_wb(wb_sok), agent_id=None))["earned_score"] == 10

    # 3. 格式（合并居中）：删掉目标表后在“其他表”合并 A1:D1 -> 0 分；在“目标表”合并 A1:D1 -> 10 分
    q_fmt = _make_question(734, init_bytes, ["目标表", "其他表"], "在工作表“目标表”中将A1:D1合并居中", ["format"])
    wb_md = openpyxl.load_workbook(io.BytesIO(init_bytes))
    del wb_md["目标表"]
    wb_md["其他表"].merge_cells("A1:D1")
    assert (await grade_uploaded_office_file(None, q_fmt, "mdel.xlsx", _save_wb(wb_md), agent_id=None))["earned_score"] == 0

    wb_mok = openpyxl.load_workbook(io.BytesIO(init_bytes))
    wb_mok["目标表"].merge_cells("A1:D1")
    assert (await grade_uploaded_office_file(None, q_fmt, "mok.xlsx", _save_wb(wb_mok), agent_id=None))["earned_score"] == 10

    # 4. 图表：删掉目标表后在“其他表”插图 -> 0 分；在“目标表”插图 -> 10 分
    q_ch = _make_question(735, init_bytes, ["目标表", "其他表"], "在工作表“目标表”中创建簇状柱形图", ["chart"])
    wb_cd = openpyxl.load_workbook(io.BytesIO(init_bytes))
    del wb_cd["目标表"]
    ch_d = BarChart()
    ch_d.add_data(Reference(wb_cd["其他表"], min_col=2, min_row=1, max_row=4), titles_from_data=True)
    wb_cd["其他表"].add_chart(ch_d, "F2")
    assert (await grade_uploaded_office_file(None, q_ch, "cdel.xlsx", _save_wb(wb_cd), agent_id=None))["earned_score"] == 0

    wb_cok = openpyxl.load_workbook(io.BytesIO(init_bytes))
    ch_ok = BarChart()
    ch_ok.add_data(Reference(wb_cok["目标表"], min_col=2, min_row=1, max_row=4), titles_from_data=True)
    wb_cok["目标表"].add_chart(ch_ok, "F2")
    assert (await grade_uploaded_office_file(None, q_ch, "cok.xlsx", _save_wb(wb_cok), agent_id=None))["earned_score"] == 10


@pytest.mark.asyncio
async def test_existing_anticheat_and_other_real_seed_assets_preserved():
    """核验既有防作弊（错列/错格/错范围/无筛选预设隐藏行）与其他真实素材（502-24、423-28、402-28）保持正确"""
    init_bytes = _make_two_sheet_workbook("Sheet1", "Sheet2")

    # 1. 公式错范围 (D2:D4 vs B2:B4) 与错格子 (E7 vs B5) 仍为 0 分
    q_f = _make_question(741, init_bytes, ["Sheet1", "Sheet2"], "在工作表“Sheet1”的 B5 中使用 SUM 函数汇总 B2:B4", ["formula"])
    for coord, expr in [("B5", "=SUM(D2:D4)"), ("E7", "=SUM(B2:B4)"), ("B5", "=SUM(Sheet2!B2:B4)")]:
        wb = openpyxl.load_workbook(io.BytesIO(init_bytes))
        wb["Sheet1"][coord] = expr
        assert (await grade_uploaded_office_file(None, q_f, "badf.xlsx", _save_wb(wb), agent_id=None))["earned_score"] == 0

    # 2. 初始存在手工隐藏行（无 autoFilter）时，仅改无关备注不得凭空通过筛选核验
    wb_prehid = openpyxl.load_workbook(io.BytesIO(init_bytes))
    wb_prehid["Sheet1"].row_dimensions[2].hidden = True
    wb_prehid["Sheet1"].row_dimensions[4].hidden = True
    prehid_bytes = _save_wb(wb_prehid)
    q_prehid = _make_question(742, prehid_bytes, ["Sheet1", "Sheet2"], "在工作表“Sheet1”中筛选出成绩大于85的记录", ["filter"])
    wb_noop = openpyxl.load_workbook(io.BytesIO(prehid_bytes))
    wb_noop["Sheet2"]["E1"] = "无关修改"
    assert (await grade_uploaded_office_file(None, q_prehid, "noop.xlsx", _save_wb(wb_noop), agent_id=None))["earned_score"] == 0

    # 3. 真实 502-24（家用电器统计表.xlsx，初始自带 G2/B6 样例公式）：无关修改仍得 0 分，正确筛选高于 800 得筛选分
    q502, raw502 = _load_seed_excel_question("502-24")
    wb_502_noop = openpyxl.load_workbook(io.BytesIO(raw502))
    wb_502_noop.active["H1"] = "备注"
    res_502_noop = await grade_uploaded_office_file(None, q502, "502_noop.xlsx", _save_wb(wb_502_noop), agent_id=None)
    assert res_502_noop["earned_score"] == 0

    # 4. 真实 423-28（职工工资表.xlsx）：筛选“财务”错部门得 0 分，筛选“生产”部门得 2.5 分
    q423, raw423 = _load_seed_excel_question("423-28")
    wb_423_bad = openpyxl.load_workbook(io.BytesIO(raw423))
    ws_423b = wb_423_bad.active
    ws_423b.auto_filter.ref = "A1:G13"
    ws_423b.auto_filter.add_filter_column(3, ["财务"])
    assert (await grade_uploaded_office_file(None, q423, "423_bad.xlsx", _save_wb(wb_423_bad), agent_id=None))["step_results"][3]["earned_score"] == 0

    wb_423_ok = openpyxl.load_workbook(io.BytesIO(raw423))
    ws_423o = wb_423_ok.active
    ws_423o.auto_filter.ref = "A1:G13"
    ws_423o.auto_filter.add_filter_column(3, ["生产"])
    assert (await grade_uploaded_office_file(None, q423, "423_ok.xlsx", _save_wb(wb_423_ok), agent_id=None))["step_results"][3]["earned_score"] == 2.5

    # 5. 真实 402-28（体质健康表.xlsx）：重命名子句“将Sheet1更名为‘体质健康表’”应锁定目标表为“体质健康表”
    q402, raw402 = _load_seed_excel_question("402-28")
    assert extract_required_target_sheets(
        q402.grading_rubric_json["steps"][0]["desc"], {"sheet_names": ["体质健康表"]}, {"sheet_names": ["Sheet1"]}, ["Sheet1"]
    ) == {"体质健康表"}
    wb_402_bad = openpyxl.load_workbook(io.BytesIO(raw402))
    wb_402_bad.active.title = "体质健康表"
    ws_other = wb_402_bad.create_sheet("其他表")
    ws_other.merge_cells("A1:G1")
    res_402_bad = await grade_uploaded_office_file(None, q402, "402_bad.xlsx", _save_wb(wb_402_bad), agent_id=None)
    assert res_402_bad["step_results"][0]["earned_score"] < 2.5

    wb_402 = openpyxl.load_workbook(io.BytesIO(raw402))
    ws_402 = wb_402.active
    ws_402.title = "体质健康表"
    ws_402.merge_cells("A1:G1")
    res_402 = await grade_uploaded_office_file(None, q402, "402_ok.xlsx", _save_wb(wb_402), agent_id=None)
    assert res_402["step_results"][0]["earned_score"] == 2.5


@pytest.mark.asyncio
async def test_c1_all_28_real_seed_assets_untouched_resave_and_z99_score_zero():
    """C1 回归：全量 28/28 真实 op_excel 素材原文件直传、Ctrl+S 裸重存与 Z99='hi' 均须 0/10，Y99='hi' 亦不泄漏"""
    with gzip.open(SEED_FILE, "rt", encoding="utf-8") as gz:
        payload = json.load(gz)
    excel_qs = [q for q in payload["questions"] if q["question_type"] == "op_excel"]
    assert len(excel_qs) == 28

    for raw_q in excel_qs:
        ref = (raw_q.get("source_refs") or [raw_q["title"]])[0]
        q, raw_xlsx = _load_seed_excel_question(ref)
        res_raw = await grade_uploaded_office_file(None, q, raw_q["asset_filename"], raw_xlsx, agent_id=None)
        assert res_raw["earned_score"] == 0, f"{ref} 原样上传不得分"

        wb_resave = openpyxl.load_workbook(io.BytesIO(raw_xlsx))
        res_resave = await grade_uploaded_office_file(None, q, "resave.xlsx", _save_wb(wb_resave), agent_id=None)
        assert res_resave["earned_score"] == 0, f"{ref} Ctrl+S 裸重存不得分"

        wb_z99 = openpyxl.load_workbook(io.BytesIO(raw_xlsx))
        wb_z99.worksheets[0]["Z99"] = "hi"
        res_z99 = await grade_uploaded_office_file(None, q, "z99.xlsx", _save_wb(wb_z99), agent_id=None)
        assert res_z99["earned_score"] == 0, f"{ref} Z99='hi' 不得分: {res_z99['step_results']}"

    for ref in ("过关题:641", "511-44", "423-28"):
        q, raw_xlsx = _load_seed_excel_question(ref)
        wb_y99 = openpyxl.load_workbook(io.BytesIO(raw_xlsx))
        wb_y99.worksheets[0]["Y99"] = "hi"
        res_y99 = await grade_uploaded_office_file(None, q, "y99.xlsx", _save_wb(wb_y99), agent_id=None)
        assert res_y99["earned_score"] == 0, f"{ref} Y99='hi' 不得分"


@pytest.mark.asyncio
async def test_c2_cell_coord_after_worksheet_not_treated_as_sheet_name():
    """C2 回归：'将工作表A1:D1合并居中' 中的 A1 不得误判为目标工作表，Sheet1 正常合并应得满分"""
    init_bytes = _make_two_sheet_workbook("Sheet1", "Sheet2")
    desc = "将工作表A1:D1合并居中"
    assert extract_required_target_sheets(desc, {"sheet_names": ["Sheet1"]}, {"sheet_names": ["Sheet1"]}, ["Sheet1"]) == set()

    q = _make_question(751, init_bytes, ["Sheet1", "Sheet2"], desc, ["format"])
    wb_ok = openpyxl.load_workbook(io.BytesIO(init_bytes))
    wb_ok["Sheet1"].merge_cells("A1:D1")
    res_ok = await grade_uploaded_office_file(None, q, "ok.xlsx", _save_wb(wb_ok), agent_id=None)
    assert res_ok["earned_score"] == 10

    # 若工作簿中真实存在名为 A1 的工作表，则允许精确匹配
    assert extract_required_target_sheets("在工作表 A1 中合并 B1:D1", {"sheet_names": ["A1", "其他表"]}, {"sheet_names": ["A1", "其他表"]}) == {"A1"}


@pytest.mark.asyncio
async def test_c3_out_of_table_summary_formula_rejected_and_honest_solutions_pass():
    """C3 回归：表外汇总公式 (504-86 J20, 525-69 N20) 必须 0 分；504/525/502/423/402 正常解法均通过"""
    q504, raw504 = _load_seed_excel_question("504-86")
    wb_j20 = openpyxl.load_workbook(io.BytesIO(raw504))
    wb_j20["Sheet1"]["J20"] = "=MAX(B4:B16)"
    assert (await grade_uploaded_office_file(None, q504, "j20.xlsx", _save_wb(wb_j20), agent_id=None))["step_results"][0]["earned_score"] == 0

    q525, raw525 = _load_seed_excel_question("525-69")
    for bad_expr in ("=AVERAGE(C2:C10)", "=AVERAGE(C2:C20)", "=AVERAGE(C2:C23)"):
        wb_n20 = openpyxl.load_workbook(io.BytesIO(raw525))
        wb_n20["Sheet1"]["N20"] = bad_expr
        assert (await grade_uploaded_office_file(None, q525, "n20.xlsx", _save_wb(wb_n20), agent_id=None))["step_results"][2]["earned_score"] == 0

    # 正常作答 525-69（总分 + 各学科平均分）
    wb_525_ok = openpyxl.load_workbook(io.BytesIO(raw525))
    ws_525 = wb_525_ok["Sheet1"]
    for r in range(2, 24):
        ws_525[f"G{r}"] = f"=SUM(B{r}:F{r})"
    for col in ("B", "C", "D", "E", "F"):
        ws_525[f"{col}24"] = f"=AVERAGE({col}2:{col}23)"
        ws_525[f"{col}24"].number_format = "0.0"
    res_525 = await grade_uploaded_office_file(None, q525, "525_ok.xlsx", _save_wb(wb_525_ok), agent_id=None)
    assert res_525["step_results"][0]["earned_score"] == 2.5
    assert res_525["step_results"][2]["earned_score"] == 2.5

    # 正常作答 502-24（按部门总计 + 按品名汇总）
    q502, raw502 = _load_seed_excel_question("502-24")
    wb_502 = openpyxl.load_workbook(io.BytesIO(raw502))
    ws_502 = wb_502["Sheet1"]
    for r in range(3, 6):
        ws_502[f"G{r}"] = f"=SUM(B{r}:F{r})"
    for col in ("C", "D", "E", "F", "G"):
        ws_502[f"{col}6"] = f"=SUM({col}2:{col}5)"
    assert (await grade_uploaded_office_file(None, q502, "502_ok.xlsx", _save_wb(wb_502), agent_id=None))["step_results"][0]["earned_score"] == 2.5

    # 正常作答 423-28（自动填充 + F15 平均工资）与 402-28（平均视力值）
    q423, raw423 = _load_seed_excel_question("423-28")
    wb_423 = openpyxl.load_workbook(io.BytesIO(raw423))
    for r in range(2, 14):
        wb_423["Sheet1"][f"A{r}"] = f"{r - 1:03d}"
    wb_423["Sheet1"]["F15"] = "=AVERAGE(F2:F13)"
    wb_423["Sheet1"]["F15"].number_format = "0.00"
    res_423 = await grade_uploaded_office_file(None, q423, "423_ok.xlsx", _save_wb(wb_423), agent_id=None)
    assert res_423["step_results"][0]["earned_score"] == 2.5
    assert res_423["step_results"][2]["earned_score"] == 2.5

    q402, raw402 = _load_seed_excel_question("402-28")
    wb_402 = openpyxl.load_workbook(io.BytesIO(raw402))
    wb_402["Sheet1"].title = "体质健康表"
    for r in range(3, 12):
        wb_402["体质健康表"][f"G{r}"] = f"=AVERAGE(E{r}:F{r})"
        wb_402["体质健康表"][f"G{r}"].number_format = "0.0"
    assert (await grade_uploaded_office_file(None, q402, "402_ok.xlsx", _save_wb(wb_402), agent_id=None))["step_results"][2]["earned_score"] == 2.5


@pytest.mark.asyncio
async def test_c4_target_sheet_parsing_copy_destination_and_per_sheet_scoping():
    """C4 回归：扩展目标表识别、复制目标表限定、以及通用筛选/通用排序/自动填充/分类汇总单表作用域隔离"""
    # (i) 扩展目标表解析：无引号“在<name>表中”、对/将/把/在+已知表名、引号“在‘<name>’中”及泛化排除
    assert extract_required_target_sheets("对销售统计按“单价”降序排序", {"sheet_names": ["销售统计", "其他表"]}, {"sheet_names": ["销售统计", "其他表"]}) == {"销售统计"}
    assert extract_required_target_sheets("在销售统计表中筛选记录", {"sheet_names": ["其他表"]}, {"sheet_names": ["销售统计", "其他表"]}) == {"销售统计"}
    assert extract_required_target_sheets("在“体质健康表”中合并A1:G1", {"sheet_names": ["Sheet1"]}, {"sheet_names": ["Sheet1"]}) == {"体质健康表"}
    assert extract_required_target_sheets("在“成绩”中使用SUM函数", {"sheet_names": ["Sheet1"], "tables": {"Sheet1": {"headers": ["姓名", "成绩"]}}}) == set()
    for generic_d in ("在工作表中合并A1:D1", "在数据表中排序", "在当前表中插图", "在原表中筛选", "在新表中汇总", "在本表中计算", "在图表中加标签"):
        assert extract_required_target_sheets(generic_d, {"sheet_names": ["Sheet1"]}) == set()

    # (ii) 复制目标表隔离：删除目标表“销售统计”后仅修改源表“Sheet1”必须 0 分
    wb_cp0 = openpyxl.Workbook()
    ws_src = wb_cp0.active
    ws_src.title = "Sheet1"
    ws_src.append(["商品", "单价"])
    ws_src.append(["苹果", 10])
    ws_src.append(["香蕉", 20])
    wb_cp0.create_sheet("销售统计")
    cp_init = _save_wb(wb_cp0)
    q_cp = _make_question(761, cp_init, ["Sheet1", "销售统计"], "将工作表“Sheet1”的A1:B3复制到工作表“销售统计”中", ["data_change"])
    wb_cp_del = openpyxl.load_workbook(io.BytesIO(cp_init))
    del wb_cp_del["销售统计"]
    wb_cp_del["Sheet1"]["C1"], wb_cp_del["Sheet1"]["C2"], wb_cp_del["Sheet1"]["C3"] = "备注", 10, 20
    assert (await grade_uploaded_office_file(None, q_cp, "cp_del.xlsx", _save_wb(wb_cp_del), agent_id=None))["earned_score"] == 0
    wb_cp_ok = openpyxl.load_workbook(io.BytesIO(cp_init))
    for rr in range(1, 4):
        for cc in range(1, 3):
            wb_cp_ok["销售统计"].cell(rr, cc).value = wb_cp_ok["Sheet1"].cell(rr, cc).value
    assert (await grade_uploaded_office_file(None, q_cp, "cp_ok.xlsx", _save_wb(wb_cp_ok), agent_id=None))["earned_score"] == 10

    # (iii) 单表作用域隔离：在“其他表”做通用筛选、通用排序、自动填充、分类汇总均不得分，在“目标表”做则满分
    wb_base = openpyxl.Workbook()
    ws1 = wb_base.active
    ws1.title = "目标表"
    ws1.append(["序号", "姓名", "成绩", "班级", "成绩汇总"])
    ws1.append(["001", "甲", 80, "一班", None])
    ws1.append([None, "乙", 90, "一班", None])
    ws1.append([None, "丙", 70, "二班", None])
    ws2 = wb_base.create_sheet("其他表")
    ws2.append(["序号", "姓名", "成绩", "班级", "成绩汇总"])
    ws2.append(["001", "甲", 80, "一班", None])
    ws2.append([None, "乙", 90, "一班", None])
    ws2.append([None, "丙", 70, "二班", None])
    init_scoped = _save_wb(wb_base)

    # 1) 通用筛选
    q_gf = _make_question(762, init_scoped, ["目标表", "其他表"], "在目标表中设置自动筛选", ["filter"])
    wb_gf_bad = openpyxl.load_workbook(io.BytesIO(init_scoped))
    wb_gf_bad["其他表"].auto_filter.ref = "A1:D4"
    wb_gf_bad["其他表"].row_dimensions[4].hidden = True
    assert (await grade_uploaded_office_file(None, q_gf, "gf_bad.xlsx", _save_wb(wb_gf_bad), agent_id=None))["earned_score"] == 0
    wb_gf_ok = openpyxl.load_workbook(io.BytesIO(init_scoped))
    wb_gf_ok["目标表"].auto_filter.ref = "A1:D4"
    assert (await grade_uploaded_office_file(None, q_gf, "gf_ok.xlsx", _save_wb(wb_gf_ok), agent_id=None))["earned_score"] == 10

    # 2) 通用排序
    q_gs = _make_question(763, init_scoped, ["目标表", "其他表"], "对目标表进行排序", ["sort"])
    wb_gs_bad = openpyxl.load_workbook(io.BytesIO(init_scoped))
    wb_gs_bad["其他表"].auto_filter.ref = "A1:D4"
    wb_gs_bad["其他表"].auto_filter.sortState = SortState(ref="A1:D4")
    assert (await grade_uploaded_office_file(None, q_gs, "gs_bad.xlsx", _save_wb(wb_gs_bad), agent_id=None))["earned_score"] == 0
    wb_gs_ok = openpyxl.load_workbook(io.BytesIO(init_scoped))
    wb_gs_ok["目标表"].auto_filter.ref = "A1:D4"
    wb_gs_ok["目标表"].auto_filter.sortState = SortState(ref="A1:D4")
    assert (await grade_uploaded_office_file(None, q_gs, "gs_ok.xlsx", _save_wb(wb_gs_ok), agent_id=None))["earned_score"] == 10

    # 3) 自动填充
    q_af = _make_question(764, init_scoped, ["目标表", "其他表"], "在“目标表”中使用自动填充填充序号为001,002,003", ["formula"])
    wb_af_bad = openpyxl.load_workbook(io.BytesIO(init_scoped))
    wb_af_bad["其他表"]["A3"], wb_af_bad["其他表"]["A4"] = "002", "003"
    assert (await grade_uploaded_office_file(None, q_af, "af_bad.xlsx", _save_wb(wb_af_bad), agent_id=None))["earned_score"] == 0
    wb_af_ok = openpyxl.load_workbook(io.BytesIO(init_scoped))
    wb_af_ok["目标表"]["A3"], wb_af_ok["目标表"]["A4"] = "002", "003"
    assert (await grade_uploaded_office_file(None, q_af, "af_ok.xlsx", _save_wb(wb_af_ok), agent_id=None))["earned_score"] == 10

    # 4) 分类汇总
    q_sub = _make_question(765, init_scoped, ["目标表", "其他表"], "在目标表中按班级进行分类汇总", ["filter"])
    wb_sub_bad = openpyxl.load_workbook(io.BytesIO(init_scoped))
    wb_sub_bad["其他表"]["A5"], wb_sub_bad["其他表"]["C5"] = "一班 汇总", "=SUBTOTAL(9,C2:C3)"
    assert (await grade_uploaded_office_file(None, q_sub, "sub_bad.xlsx", _save_wb(wb_sub_bad), agent_id=None))["earned_score"] == 0
    wb_sub_ok = openpyxl.load_workbook(io.BytesIO(init_scoped))
    wb_sub_ok["目标表"]["A5"], wb_sub_ok["目标表"]["C5"] = "一班 汇总", "=SUBTOTAL(9,C2:C3)"
    assert (await grade_uploaded_office_file(None, q_sub, "sub_ok.xlsx", _save_wb(wb_sub_ok), agent_id=None))["earned_score"] == 10


@pytest.mark.asyncio
async def test_c5_clean_504_86_starter_and_legacy_prefiltered_regression():
    """C5 回归：504-86 初始素材已清洗干净（无答案/图表/筛选），无关修改 0/10，四步全做 10/10，且兼容历史预筛选工作簿重做"""
    q504, raw504 = _load_seed_excel_question("504-86")
    wb0 = openpyxl.load_workbook(io.BytesIO(raw504), data_only=False)
    ws1, ws2 = wb0["Sheet1"], wb0["空气质量"]
    assert ws1["A17"].value == "各空气成分浓度最高值"
    assert all(ws1.cell(17, c).value is None for c in range(2, 7))
    assert len(ws1._charts) == 0
    assert all(ws2.cell(r, c).value is None for r in range(1, 17) for c in range(1, 7))
    assert len(ws2.merged_cells.ranges) == 0
    assert not (ws2.auto_filter and ws2.auto_filter.ref)
    assert not any(dim.hidden for dim in ws2.row_dimensions.values())

    # 未改动、Ctrl+S、Sheet1!Z99='hi'、空气质量!H20='hi' 均须 0/10
    assert (await grade_uploaded_office_file(None, q504, "04.xlsx", raw504, agent_id=None))["earned_score"] == 0
    assert (await grade_uploaded_office_file(None, q504, "04.xlsx", _save_wb(wb0), agent_id=None))["earned_score"] == 0
    wb_z = openpyxl.load_workbook(io.BytesIO(raw504))
    wb_z["Sheet1"]["Z99"] = "hi"
    assert (await grade_uploaded_office_file(None, q504, "04_z.xlsx", _save_wb(wb_z), agent_id=None))["earned_score"] == 0
    wb_h = openpyxl.load_workbook(io.BytesIO(raw504))
    wb_h["空气质量"]["H20"] = "hi"
    assert (await grade_uploaded_office_file(None, q504, "04_h.xlsx", _save_wb(wb_h), agent_id=None))["earned_score"] == 0

    # 完整 4 步诚实作答 -> 10/10
    wb_full = openpyxl.load_workbook(io.BytesIO(raw504))
    fs1, fs2 = wb_full["Sheet1"], wb_full["空气质量"]
    for col in ("B", "C", "D", "E", "F"):
        fs1[f"{col}17"] = f"=MAX({col}4:{col}16)"
    ch = BarChart()
    ch.title = "江苏省13个城市PM2.5浓度情况"
    ch.add_data(Reference(fs1, min_col=2, min_row=3, max_row=16), titles_from_data=True)
    fs1.add_chart(ch, "H3")
    _copy_504_sheet1_to_air(wb_full)
    fs2.auto_filter.ref = "A3:F16"
    fs2.auto_filter.filterColumn = [
        FilterColumn(colId=1, customFilters=CustomFilters(customFilter=[CustomFilter(operator="greaterThan", val="25")])),
        FilterColumn(colId=5, customFilters=CustomFilters(customFilter=[CustomFilter(operator="lessThan", val="150")])),
    ]
    for r in range(4, 17):
        fs2.row_dimensions[r].hidden = not (fs2.cell(r, 2).value > 25 and fs2.cell(r, 6).value < 150)
    res_full = await grade_uploaded_office_file(None, q504, "04_full.xlsx", _save_wb(wb_full), agent_id=None)
    assert res_full["earned_score"] == 10 and res_full["is_correct"] is True

    # 合成回归：历史预筛选工作簿上重新施加筛选（含仅 criteria 无隐藏行）仍须得 2.5/2.5
    legacy_bytes = _apply_504_filter(raw504)
    q_legacy = ItExamQuestion(
        id=9504,
        section_type="operation",
        question_type="op_excel",
        content_hash="legacy_prefiltered_504",
        title="历史预筛选504回归",
        score=10,
        stem_md=q504.stem_md,
        answer_json=q504.answer_json,
        asset_blob_b64=base64.b64encode(zlib.compress(legacy_bytes)).decode("ascii"),
        grading_rubric_json={
            **q504.grading_rubric_json,
            "initial_sha256": hashlib.sha256(legacy_bytes).hexdigest(),
        },
    )
    res_leg = await grade_uploaded_office_file(
        None, q_legacy, "legacy_reapply.xlsx", _apply_504_filter(legacy_bytes, set_hidden=False, clear_hidden=True), agent_id=None
    )
    assert res_leg["step_results"][3]["earned_score"] == 2.5
