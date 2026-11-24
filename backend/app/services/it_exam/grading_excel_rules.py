"""信息技术会考 Excel 严格规则核验：公式目标区域/数据源验证与自动筛选条件/源记录完整性核验"""

import re
from typing import Any, Optional

from app.services.it_exam.grading_excel_scope import col_letters_to_num, evaluate_excel_formula, idx_to_col, is_cell_in_work_area, row_signature, rows_include_all, strip_same_sheet_prefixes, to_float_opt
from app.services.it_exam.grading_excel_targets import (
    check_autofill_sequence_strict,
    check_generic_filter_action_strict,
    check_subtotal_filter_strict,
    desc_allows_compound_arithmetic,
    extract_rename_sheet_map,
    extract_required_target_sheets,
    has_scoped_af_action,
    resolve_baseline_sheet,
    resolve_table_row_bounds,
    select_covered_formula_hits,
    sheet_in_targets,
    table_row_count,
    verify_formula_value,
)

_EXCEL_FUNC_NAMES = ("SUBTOTAL", "AVERAGE", "COUNTIF", "SUMIF", "RANK", "COUNT", "SUM", "MAX", "MIN", "IF")
_OP_SYMBOLS = {"greaterThan": ">", "greaterThanOrEqual": ">=", "lessThan": "<", "lessThanOrEqual": "<=", "equal": "==", "notEqual": "!="}
_FORMULA_HEADER_HINTS = (
    "总成绩", "总分", "合计", "销售额", "销售量合计", "平均分", "平均视力值", "平均每个月的销售数量",
    "平均", "最高值", "最高价", "毛利润", "成功率", "人均本数", "总数", "体重指数",
)
_SRC_RANGE_CUES = ("汇总", "求和", "计算", "统计", "平均", "最高", "最低", "求", "对", "以", "从", "根据")
_DEST_RANGE_CUES = ("在", "填入", "放入", "放在", "存入", "填充到", "输出到")
_PER_COL_SUMMARY_CUES = ("各空气", "各学科", "各科", "各项", "每列", "各指标", "分别计算")
_CELL_RANGE_REF_RE = re.compile(r"(?<![A-Z0-9_])([A-Z]{1,3})(\d+)(?::([A-Z]{1,3})(\d+))?(?![A-Z0-9_(])")
_CLEAN_AGG_CALL_RE = re.compile(r"^(SUM|AVERAGE|MAX|MIN|COUNT|LARGE|SMALL|SUBTOTAL)\([^()]+\)$")
_FORMULA_CLEAN_RULES: tuple[tuple[tuple[str, ...], tuple[str, ...]], ...] = (
    (("平均", "平均分", "平均值", "平均视力", "平均工资", "平均每个月"), ("AVERAGE", "SUBTOTAL", "/")),
    (("最高", "最大", "最高值", "最高价", "最大值"), ("MAX", "LARGE", "SUBTOTAL")),
    (("最低", "最小", "最低值", "最小值"), ("MIN", "SMALL", "SUBTOTAL")),
    (("总分", "总成绩", "总计", "合计", "求和", "借阅总数", "汇总销量"), ("SUM", "SUBTOTAL", "+")),
)
_FORMULA_DESC_RULES: tuple[tuple[tuple[str, ...], tuple[str, ...]], ...] = (
    (("人均", "成功率", "占比", "比例"), ("/", "AVERAGE")),
    (("销售额", "毛利润"), ("*", "PRODUCT", "SUMPRODUCT")),
)


def _parse_formula_entry(entry: str) -> Optional[dict]:
    if "!" not in entry or ":" not in entry:
        return None
    sheet, rest = entry.split("!", 1)
    coord, expr = rest.split(":", 1)
    m = re.fullmatch(r"([A-Z]+)(\d+)", coord.strip().upper())
    if not m:
        return None
    return {"raw": entry, "sheet": sheet, "coord": coord.strip().upper(), "col": col_letters_to_num(m.group(1)), "row": int(m.group(2)), "expr": expr.strip().upper()}


def _cell_in_bounds(coord: str, bounds: tuple[int, int, int, int]) -> bool:
    m = re.fullmatch(r"([A-Z]+)(\d+)", coord)
    if not m:
        return False
    c, r = col_letters_to_num(m.group(1)), int(m.group(2))
    return bounds[0] <= c <= bounds[1] and bounds[2] <= r <= bounds[3]


def _init_coord_last_row(coord: str, init_formulas: set[str], init_snap: Optional[dict]) -> int:
    if not init_snap:
        return 0
    tables = init_snap.get("tables") or {}
    for f in init_formulas:
        p = _parse_formula_entry(f)
        if p and p["coord"] == coord:
            return int((tables.get(p["sheet"]) or {}).get("last_data_row") or 0)
    return 0


def _scan_desc_ranges(desc: str) -> tuple[list[tuple[tuple[int, int, int, int], bool, bool]], str]:
    raw_ranges: list[tuple[tuple[int, int, int, int], bool, bool]] = []
    masked = desc.upper()
    for m in re.finditer(r"(?<![A-Z0-9])([A-Z]{1,2})(\d{1,3}):([A-Z]{1,2})(\d{1,3})(?![A-Z0-9])", masked):
        c1, r1, c2, r2 = col_letters_to_num(m.group(1)), int(m.group(2)), col_letters_to_num(m.group(3)), int(m.group(4))
        prefix = desc[max(0, m.start() - 12) : m.start()]
        raw_ranges.append(((min(c1, c2), max(c1, c2), min(r1, r2), max(r1, r2)), any(t in prefix for t in _SRC_RANGE_CUES), any(t in prefix for t in _DEST_RANGE_CUES)))
    return raw_ranges, re.sub(r"(?<![A-Z0-9])[A-Z]{1,2}\d{1,3}:[A-Z]{1,2}\d{1,3}(?![A-Z0-9])", " ", masked)


def _scan_desc_single_cells(masked: str, init_formulas: set[str], init_snap: Optional[dict]) -> tuple[set[str], set[int], set[int]]:
    init_coords = {p["coord"] for f in init_formulas if (p := _parse_formula_entry(f))}
    explicit_cells: set[str] = set()
    ref_cols: set[int] = set()
    ref_rows: set[int] = set()
    for m in re.finditer(r"(?<![A-Z0-9])([A-Z]{1,2})(\d{1,3})(?![A-Z0-9]|\.\d)", masked):
        if col_letters_to_num(m.group(1)) > 52:
            continue
        coord = f"{m.group(1)}{m.group(2)}"
        if coord not in init_coords:
            explicit_cells.add(coord)
            continue
        c_idx, r_idx = col_letters_to_num(m.group(1)), int(m.group(2))
        last_r = _init_coord_last_row(coord, init_formulas, init_snap)
        if last_r <= 0 or r_idx <= last_r:
            ref_cols.add(c_idx)
        if last_r <= 0 or r_idx > last_r:
            ref_rows.add(r_idx)
    return explicit_cells, ref_cols, ref_rows


def _extract_formula_targets(desc: str, init_formulas: set[str], init_snap: Optional[dict] = None) -> dict:
    raw_ranges, masked = _scan_desc_ranges(desc)
    explicit_cells, ref_cols, ref_rows = _scan_desc_single_cells(masked, init_formulas, init_snap)
    explicit_cols = {col_letters_to_num(m.group(1)) for m in re.finditer(r"(?<![A-Z])([A-Z]{1,2})\s*列", desc.upper())}
    dest_ranges: list[tuple[int, int, int, int]] = []
    source_ranges: list[tuple[int, int, int, int]] = []
    for rng, is_src, is_dst in raw_ranges:
        outside_explicit = bool(explicit_cells) and not any(_cell_in_bounds(c, rng) for c in explicit_cells)
        (source_ranges if ((is_src and not is_dst) or outside_explicit) else dest_ranges).append(rng)
    return {"ranges": dest_ranges, "source_ranges": source_ranges, "explicit_cells": explicit_cells, "explicit_cols": explicit_cols, "ref_cols": ref_cols, "ref_rows": ref_rows}


def _has_dest_targets(targets: dict) -> bool:
    return any(targets[k] for k in ("ranges", "explicit_cells", "explicit_cols", "ref_cols", "ref_rows"))


def _formula_matches_explicit_location(pf: dict, targets: dict) -> bool:
    if targets["explicit_cells"] and pf["coord"] in targets["explicit_cells"]:
        return True
    if any(c1 <= pf["col"] <= c2 and r1 <= pf["row"] <= r2 for c1, c2, r1, r2 in targets["ranges"]):
        return True
    return pf["col"] in targets["explicit_cols"] or pf["col"] in targets["ref_cols"] or pf["row"] in targets["ref_rows"]


def _extract_expr_ref_bounds(expr: str, own_sheet: Optional[str] = None) -> Optional[list[tuple[int, int, int, int]]]:
    cleaned = strip_same_sheet_prefixes(expr, own_sheet) if own_sheet else expr
    if cleaned is None:
        return None
    out: list[tuple[int, int, int, int]] = []
    for c1_s, r1_s, c2_s, r2_s in _CELL_RANGE_REF_RE.findall(cleaned.replace("$", "")):
        c1, r1 = col_letters_to_num(c1_s), int(r1_s)
        c2, r2 = (col_letters_to_num(c2_s), int(r2_s)) if c2_s else (c1, r1)
        out.append((min(c1, c2), max(c1, c2), min(r1, r2), max(r1, r2)))
    return out


def _expand_bounds_cells(bounds_list: list[tuple[int, int, int, int]], self_pos: tuple[int, int]) -> set[tuple[int, int]]:
    return {(rr, cc) for c1, c2, r1, r2 in bounds_list for rr in range(r1, r2 + 1) for cc in range(c1, c2 + 1) if (rr, cc) != self_pos}


def _range_has_non_empty(cell_values: dict[str, str], sheet: str, bounds: tuple[int, int, int, int], self_pos: tuple[int, int]) -> bool:
    c1, c2, r1, r2 = bounds
    return any((rr, cc) != self_pos and cell_values.get(f"{sheet}!{idx_to_col(cc)}{rr}") for rr in range(r1, r2 + 1) for cc in range(c1, c2 + 1))


def _matches_explicit_source_ranges(
    pf: dict, ref_bounds: list[tuple[int, int, int, int]], source_ranges: list[tuple[int, int, int, int]], cell_values: dict[str, str]
) -> bool:
    self_pos = (pf["row"], pf["col"])
    ref_cells, allowed_cells = _expand_bounds_cells(ref_bounds, self_pos), _expand_bounds_cells(source_ranges, self_pos)
    if not ref_cells or not ref_cells.issubset(allowed_cells):
        return False
    req_non_empty = {(rr, cc) for rr, cc in allowed_cells if cell_values.get(f"{pf['sheet']}!{idx_to_col(cc)}{rr}")}
    return req_non_empty.issubset(ref_cells) if req_non_empty else True


def _match_desc_header_cols(desc: str, headers: list[str]) -> set[int]:
    norm_desc = re.sub(r"[\s()（）]", "", desc).lower()
    return {idx + 1 for idx, hdr in enumerate(headers) if len(nh := re.sub(r"[\s()（）]", "", str(hdr or "")).lower()) >= 2 and nh in norm_desc}


def _is_corner_horizontal_summary(pf: dict, ref_bounds: list[tuple[int, int, int, int]], headers: list[str]) -> bool:
    if not all(r1 == pf["row"] and r2 == pf["row"] for _, _, r1, r2 in ref_bounds):
        return False
    hdr = str(headers[pf["col"] - 1] if 1 <= pf["col"] <= len(headers) else "")
    if not any(tok in hdr for tok in ("总计", "合计", "汇总", "总分")):
        return False
    ref_cols = {cc for c1, c2, _, _ in ref_bounds for cc in range(c1, c2 + 1)}
    return bool(ref_cols) and all(1 <= cc < pf["col"] for cc in ref_cols)


def _resolve_expected_summary_cols(pf: dict, desc: str, headers: list[str], explicit_cells: Optional[set[str]] = None) -> Optional[set[int]]:
    is_named = bool(explicit_cells and pf["coord"] in explicit_cells)
    desc_cols = _match_desc_header_cols(desc, headers)
    if is_named and desc_cols:
        return {pf["col"]} if pf["col"] in desc_cols else desc_cols
    if 1 <= pf["col"] <= len(headers) and str(headers[pf["col"] - 1] or "").strip():
        return {pf["col"]}
    if desc_cols:
        return set() if (headers and pf["col"] > len(headers) and not is_named) else desc_cols
    return (None if is_named else set()) if headers else None


def _collect_numeric_data_rows(sheet: str, cols: set[int], first_row: int, last_row: int, cell_values: dict[str, str]) -> set[int]:
    rows: set[int] = set()
    for cc in cols:
        col_let = idx_to_col(cc)
        for rr in range(first_row, last_row + 1):
            raw = cell_values.get(f"{sheet}!{col_let}{rr}")
            if raw is not None and (str(raw).strip().startswith("=") or to_float_opt(raw) is not None):
                rows.add(rr)
    return rows


def _matches_column_summary_inputs(
    pf: dict, desc: str, ref_bounds: list[tuple[int, int, int, int]], headers: list[str], first_data_row: int, last_data_row: int, cell_values: dict[str, str], explicit_cells: Optional[set[str]] = None
) -> tuple[bool, Optional[set[int]]]:
    if _is_corner_horizontal_summary(pf, ref_bounds, headers):
        return True, {pf["col"]}
    expected_cols = _resolve_expected_summary_cols(pf, desc, headers, explicit_cells)
    if expected_cols is None:
        return True, None
    ref_cols = {cc for c1, c2, _, _ in ref_bounds for cc in range(c1, c2 + 1)}
    if not ref_cols or ref_cols != expected_cols or any(r2 >= pf["row"] for _, _, _, r2 in ref_bounds):
        return False, expected_cols
    num_rows = _collect_numeric_data_rows(pf["sheet"], expected_cols, first_data_row, last_data_row, cell_values)
    covered_rows = {rr for _, _, r1, r2 in ref_bounds for rr in range(r1, r2 + 1)}
    return (not num_rows or num_rows.issubset(covered_rows)), expected_cols


def _is_init_data_overwrite(
    pf: dict, targets: dict, hdr_cols: set[tuple[str, int]], up_snap: dict, init_snap: dict, rename_map: dict[str, str]
) -> bool:
    if pf["coord"] in (targets.get("explicit_cells") or set()) or pf["col"] in (targets.get("explicit_cols") or set()):
        return False
    if any(c1 <= pf["col"] <= c2 and r1 <= pf["row"] <= r2 for c1, c2, r1, r2 in (targets.get("ranges") or [])) or (pf["sheet"], pf["col"]) in hdr_cols:
        return False
    init_cells = init_snap.get("cell_values") or {}
    if not init_cells:
        return False
    init_val = init_cells.get(f"{resolve_baseline_sheet(pf['sheet'], up_snap, init_snap, rename_map)}!{pf['coord']}")
    return bool(init_val) and not str(init_val).strip().startswith("=")


def _in_table_col_allowed(pf: dict, headers: list[str], targets: dict) -> bool:
    if not headers or pf["col"] <= len(headers):
        return True
    if pf["coord"] in (targets.get("explicit_cells") or set()) or pf["col"] in (targets.get("explicit_cols") or set()):
        return True
    return any(c1 <= pf["col"] <= c2 and r1 <= pf["row"] <= r2 for c1, c2, r1, r2 in (targets.get("ranges") or []))


def _row_agg_stays_on_row(pf: dict, desc: str, ref_bounds: list[tuple[int, int, int, int]]) -> bool:
    if desc_allows_compound_arithmetic(desc) or not _CLEAN_AGG_CALL_RE.fullmatch(pf["expr"].lstrip("=").strip()):
        return True
    return all(r1 == pf["row"] and r2 == pf["row"] and not (c1 <= pf["col"] <= c2) for c1, c2, r1, r2 in ref_bounds)


def _validate_in_table_row_formula(
    pf: dict, desc: str, ref_bounds: list[tuple[int, int, int, int]], headers: list[str], targets: dict, hdr_cols: set[tuple[str, int]], up_snap: dict, init_snap: dict, rename_map: dict[str, str]
) -> bool:
    if not _in_table_col_allowed(pf, headers, targets) or _is_init_data_overwrite(pf, targets, hdr_cols, up_snap, init_snap, rename_map):
        return False
    return any(r1 <= pf["row"] <= r2 for _, _, r1, r2 in ref_bounds) and _row_agg_stays_on_row(pf, desc, ref_bounds)


def _no_table_formula_in_area(pf: dict, targets: dict, up_snap: dict, init_snap: dict, rename_map: dict[str, str]) -> bool:
    if pf["coord"] in (targets.get("explicit_cells") or set()):
        return True
    base_s = resolve_baseline_sheet(pf["sheet"], up_snap, init_snap, rename_map)
    return is_cell_in_work_area(pf["sheet"], base_s, pf["coord"], pf["row"], pf["col"], up_snap, init_snap)


def _eval_column_summary_expected(
    pf: dict, desc: str, ref_bounds: list[tuple[int, int, int, int]], headers: list[str], first_row: int, end_r: int, cell_values: dict[str, str], explicit_cells: Optional[set[str]]
) -> tuple[bool, Optional[set[tuple[int, int]]]]:
    ok, exp_cols = _matches_column_summary_inputs(pf, desc, ref_bounds, headers, first_row, end_r, cell_values, explicit_cells)
    return ok, ({(rr, cc) for cc in exp_cols for rr in range(first_row, end_r + 1)} if (ok and exp_cols) else None)


def _has_numeric_cells(sheet: str, row: int, cols: list[int], cells: dict[str, str]) -> bool:
    for col in cols:
        raw = cells.get(f"{sheet}!{idx_to_col(col)}{row}", "")
        val = evaluate_excel_formula(raw, sheet, cells) if raw.startswith("=") else to_float_opt(raw)
        if val is None:
            return False
    return True


def _resolve_vision_cols(
    sheet: str, row: int, table: tuple[list[str], int, int], up_snap: dict, init_snap: dict, rename_map: dict[str, str]
) -> Optional[list[int]]:
    if not table[1] <= row <= table[2]:
        return None
    base_s = resolve_baseline_sheet(sheet, up_snap, init_snap, rename_map)
    baseline = (init_snap.get("tables") or {}).get(base_s) or {}
    if table[2] - table[1] + 1 < table_row_count(baseline):
        return None
    headers = baseline.get("headers") or table[0]
    by_header = {re.sub(r"[\s()（）]", "", header): col for col, header in enumerate(headers, 1)}
    if "视力左" not in by_header or "视力右" not in by_header:
        return None
    return sorted((by_header["视力左"], by_header["视力右"]))


def _match_vision_average_inputs(
    pf: dict, ref_bounds: list[tuple[int, int, int, int]], up_snap: dict, init_snap: dict, rename_map: dict[str, str]
) -> tuple[bool, Optional[set[tuple[int, int]]]]:
    sheet, row = pf["sheet"], pf["row"]
    table = resolve_table_row_bounds(sheet, up_snap, init_snap, prefer_up=True)
    expected_cols = _resolve_vision_cols(sheet, row, table, up_snap, init_snap, rename_map) if table else None
    if not expected_cols or any(r1 != row or r2 != row for _, _, r1, r2 in ref_bounds):
        return False, None
    actual_cols = sorted(col for c1, c2, _, _ in ref_bounds for col in range(c1, c2 + 1))
    if actual_cols != expected_cols or not _has_numeric_cells(sheet, row, expected_cols, up_snap["cell_values"]):
        return False, None
    return True, {(row, col) for col in expected_cols}


def _check_formula_inputs_and_expected(
    pf: dict, desc: str, ref_bounds: list[tuple[int, int, int, int]], targets: dict, hdr_cols: set[tuple[str, int]], up_snap: dict, init_snap: dict, rename_map: dict[str, str]
) -> tuple[bool, Optional[set[tuple[int, int]]]]:
    cell_values: dict[str, str] = up_snap.get("cell_values") or {}
    if "平均视力值" in desc:
        return _match_vision_average_inputs(pf, ref_bounds, up_snap, init_snap, rename_map)
    if targets.get("source_ranges"):
        ok = _matches_explicit_source_ranges(pf, ref_bounds, targets["source_ranges"], cell_values)
        return ok, (_expand_bounds_cells(targets["source_ranges"], (pf["row"], pf["col"])) if ok else None)
    tbl_info = resolve_table_row_bounds(pf["sheet"], up_snap, init_snap)
    if tbl_info is None:
        return _no_table_formula_in_area(pf, targets, up_snap, init_snap, rename_map), None
    headers, first_row, last_row = tbl_info
    if pf["row"] > last_row or (pf["row"] > first_row and all(r2 < pf["row"] for _, _, _, r2 in ref_bounds)):
        return _eval_column_summary_expected(pf, desc, ref_bounds, headers, first_row, min(last_row, pf["row"] - 1), cell_values, targets.get("explicit_cells"))
    if first_row <= pf["row"] <= last_row:
        return _validate_in_table_row_formula(pf, desc, ref_bounds, headers, targets, hdr_cols, up_snap, init_snap, rename_map), None
    return True, None


def _formula_inputs_valid(
    pf: dict, desc: str, req_fns: list[str], allowed_tokens: set[str], targets: dict, hdr_cols: set[tuple[str, int]], up_snap: dict, init_snap: dict, rename_map: dict[str, str]
) -> bool:
    cell_values: dict[str, str] = up_snap.get("cell_values") or {}
    ref_bounds = _extract_expr_ref_bounds(pf["expr"], pf["sheet"])
    if ref_bounds is None:
        return False
    if not ref_bounds:
        return not (targets.get("source_ranges") or "平均视力值" in desc)
    if not any(_range_has_non_empty(cell_values, pf["sheet"], b, (pf["row"], pf["col"])) for b in ref_bounds):
        return False
    inputs_ok, exp_cells = _check_formula_inputs_and_expected(pf, desc, ref_bounds, targets, hdr_cols, up_snap, init_snap, rename_map)
    return inputs_ok and verify_formula_value(pf, desc, req_fns, allowed_tokens, up_snap, exp_cells)


def _header_matches_hints(hdr: str, norm_hints: list[str]) -> bool:
    nh = re.sub(r"[\s()（）]", "", hdr).lower()
    return bool(nh) and any(nh == kh or kh in nh or nh in kh for kh in norm_hints)


def _find_header_target_cols(desc: str, up_snap: dict) -> set[tuple[str, int]]:
    quoted = [m.strip() for m in re.findall(r'[“"]([^”"]+)[”"]', desc) if m.strip()]
    raw_hints = quoted + [kw for kw in _FORMULA_HEADER_HINTS if kw in desc and kw not in quoted]
    norm_hints = [nh for h in raw_hints if (nh := re.sub(r"[\s()（）]", "", h).lower())]
    return {(s_name, idx + 1) for s_name, tbl in (up_snap.get("tables") or {}).items() for idx, hdr in enumerate(tbl.get("headers") or []) if _header_matches_hints(hdr, norm_hints)}


def _collect_rule_tokens(text: str, rules: tuple[tuple[tuple[str, ...], tuple[str, ...]], ...]) -> set[str]:
    out: set[str] = set()
    for cues, toks in rules:
        if any(k in text for k in cues):
            out.update(toks)
    return out


def _infer_allowed_formula_tokens(desc: str) -> set[str]:
    text = desc or ""
    clean = re.sub(r"\([^()]*=[^()]*\)", "", text)
    allowed = _collect_rule_tokens(clean, _FORMULA_CLEAN_RULES) | _collect_rule_tokens(text, _FORMULA_DESC_RULES)
    if "-" in text and "=" in text:
        allowed.add("-")
    if "函数" in text and ("排名" in text or "名次" in text):
        allowed.add("RANK")
    return allowed


def _formula_matches_function(expr: str, req_fns: list[str], allowed_tokens: set[str]) -> bool:
    if req_fns:
        return any(fn in expr or (fn in ("SUM", "AVERAGE") and "SUBTOTAL(" in expr) for fn in req_fns)
    return (not allowed_tokens) or any(tok in expr for tok in allowed_tokens)


def _filter_formulas_by_location(
    desc: str, fn_matched: list[dict], targets: dict, hdr_cols: set[tuple[str, int]], up_snap: dict, init_snap: dict, target_sheets: set[str]
) -> list[dict]:
    pool = [pf for pf in fn_matched if sheet_in_targets(pf["sheet"], target_sheets)]
    if not pool:
        return []
    if _has_dest_targets(targets):
        return [pf for pf in pool if _formula_matches_explicit_location(pf, targets)]
    if hdr_cols:
        return [pf for pf in pool if (pf["sheet"], pf["col"]) in hdr_cols]
    if any(k in desc for k in _PER_COL_SUMMARY_CUES):
        return [pf for pf in pool if (t := resolve_table_row_bounds(pf["sheet"], up_snap, init_snap)) is None or pf["row"] > t[2]]
    return pool


def _collect_retained_formula_positions(
    init_formulas: set[str], up_snap: dict, init_snap: dict, rename_map: dict[str, str]
) -> dict[str, set[tuple[int, int]]]:
    """只用仍在上传文件中原样保留的模板公式补足覆盖。"""
    base_names = {s: resolve_baseline_sheet(s, up_snap, init_snap, rename_map) for s in up_snap["sheet_names"]}
    by_sheet: dict[str, set[tuple[int, int]]] = {}
    for entry in up_snap["formulas"]:
        if p := _parse_formula_entry(entry):
            baseline_entry = f"{base_names[p['sheet']]}!{p['coord']}:{p['expr']}"
            if baseline_entry in init_formulas:
                by_sheet.setdefault(p["sheet"], set()).add((p["row"], p["col"]))
    return by_sheet


def _match_formula_candidates(desc: str, up_snap: dict, deltas: dict) -> tuple[list[dict], list[str], set[str]]:
    parsed = [p for f in (deltas["added_formulas"] or up_snap["formulas"]) if (p := _parse_formula_entry(f)) is not None]
    req_fns = [fn for fn in _EXCEL_FUNC_NAMES if re.search(rf"(?<![A-Z]){fn}(?![A-Z])", desc.upper())]
    allowed_tokens = set() if req_fns else _infer_allowed_formula_tokens(desc)
    return [pf for pf in parsed if _formula_matches_function(pf["expr"], req_fns, allowed_tokens)], req_fns, allowed_tokens


def check_excel_formula_strict(
    desc: str, up_snap: dict, init_snap: dict, deltas: dict, init_sheets: Optional[list[str]] = None
) -> str:
    """严格核验 Excel 公式：验证函数名、多列/多格覆盖率、数据源范围、表达式纯净度与数值结果"""
    rename_map = extract_rename_sheet_map(desc)
    target_sheets = extract_required_target_sheets(desc, up_snap, init_snap, init_sheets)
    if check_autofill_sequence_strict(desc, up_snap, init_snap, deltas, target_sheets, rename_map):
        return "检测到序列自动填充数据更新"
    if not deltas["has_new_formula"]:
        return ""
    fn_matched, req_fns, allowed_tokens = _match_formula_candidates(desc, up_snap, deltas)
    if not fn_matched:
        return ""
    init_formulas = set(init_snap.get("formulas") or [])
    targets, hdr_cols = _extract_formula_targets(desc, init_formulas, init_snap), _find_header_target_cols(desc, up_snap)
    loc_matched = _filter_formulas_by_location(desc, fn_matched, targets, hdr_cols, up_snap, init_snap, target_sheets)
    valid_hits = [pf for pf in loc_matched if _formula_inputs_valid(pf, desc, req_fns, allowed_tokens, targets, hdr_cols, up_snap, init_snap, rename_map)]
    retained = _collect_retained_formula_positions(init_formulas, up_snap, init_snap, rename_map)
    covered = select_covered_formula_hits(valid_hits, desc, targets, retained, up_snap, init_snap, rename_map)
    return f"已核验目标位置公式计算（如 {covered[0]['raw']} 等共 {len(covered)} 处）" if covered else ""


_NUM_OP_MAP = {"不低于": ">=", "大于等于": ">=", "不少于": ">=", "不高于": "<=", "小于等于": "<=", "不超过": "<=", "高于": ">", "大于": ">", "超过": ">", "低于": "<", "小于": "<"}
_NUM_COND_RE = re.compile(r"(不低于|大于等于|不少于|不高于|小于等于|不超过|高于|大于|超过|低于|小于)\s*(-?\d+(?:\.\d+)?)")
_GENERIC_FILTER_NOISE = ("大于", "小于", "高于", "低于", "不低于", "不高于", "工作表", "数据自动筛选", "自动筛选")


def _extract_col_hint(prefix: str) -> str:
    m_end = re.search(r'[“"]([^”"]+)[”"]\s*(?:的)?(?:含量|数值|值|为|是)?\s*$', prefix)
    if m_end and not any(op in m_end.group(1) for op in _NUM_OP_MAP):
        return m_end.group(1).strip()
    seg = re.split(r"[，,。；;“\"且和与的]", prefix)[-1].strip()
    seg = re.sub(r"^(?:筛选出?|找出|显示|保留|中|将|把)+", "", seg)
    return re.sub(r"(?:含量|数值|值|为|是)$", "", seg).strip()


def _parse_numeric_filter_conditions(desc: str) -> list[dict]:
    return [
        {"col": _extract_col_hint(desc[max(0, m.start() - 24) : m.start()]), "op": _NUM_OP_MAP[m.group(1)], "val": float(m.group(2))}
        for m in _NUM_COND_RE.finditer(desc)
    ]


def _parse_category_filter_values(desc: str, sheet_names: list[str]) -> list[str]:
    lower_sheets = {s.lower() for s in sheet_names}
    return [q.strip() for q in re.findall(r'[“"]([^”"]+)[”"]', desc) if q.strip() and q.strip().lower() not in lower_sheets and not any(n in q for n in _GENERIC_FILTER_NOISE)]


def _cmp_num(val: float, op: str, target: float) -> bool:
    eps = 1e-6
    return {">": val > target + eps, ">=": val >= target - eps, "<": val < target - eps, "<=": val <= target + eps, "==": abs(val - target) <= eps, "!=": abs(val - target) > eps}.get(op, False)


def _match_col_idx(headers: list[str], col_hint: str) -> Optional[int]:
    if not col_hint:
        return None
    nh = re.sub(r"[\s()（）]", "", col_hint).lower()
    for idx, hdr in enumerate(headers):
        h_clean = re.sub(r"[\s()（）]", "", str(hdr or "")).lower()
        if h_clean and (h_clean == nh or nh in h_clean or h_clean in nh):
            return idx
    return None


def _row_matches_num_conds(row: list[Any], headers: list[str], conds: list[dict]) -> Optional[bool]:
    for c in conds:
        idx = _match_col_idx(headers, c["col"])
        if idx is None or idx >= len(row):
            return None
        num = to_float_opt(row[idx])
        if num is None or not _cmp_num(num, c["op"], c["val"]):
            return False
    return True


def _effective_cat_vals(cat_vals: list[str], headers: list[str]) -> list[str]:
    return [v for v in cat_vals if _match_col_idx(headers, v) is None] or cat_vals


def _cat_value_matches(cell_val: str, want: str) -> bool:
    cs, ws = cell_val.strip(), want.strip()
    if cs == ws:
        return True
    return bool(re.search(rf"(?<!\d){re.escape(ws)}(?!\d)", cs)) if (ws and ws[0].isdigit()) else (ws in cs)


def _row_matches_any_cat(row: list[Any], cats: list[str]) -> bool:
    return any(v is not None and any(_cat_value_matches(str(v), w) for w in cats) for v in row)


def _check_visible_num_rows(vis_rows: list[list[Any]], hid_rows: list[list[Any]], headers: list[str], num_conds: list[dict]) -> Optional[bool]:
    vis_flags, hid_flags = [_row_matches_num_conds(r, headers, num_conds) for r in vis_rows], [_row_matches_num_conds(r, headers, num_conds) for r in hid_rows]
    return None if any(f is None for f in vis_flags + hid_flags) else (all(vis_flags) and all(not f for f in hid_flags))


def _check_sheet_visible_rows_filter(table: dict, num_conds: list[dict], cat_vals: list[str]) -> Optional[bool]:
    vis_rows, hid_rows = table.get("data_rows") or [], table.get("hidden_data_rows") or []
    if not hid_rows:
        return None
    if not vis_rows:
        return False
    headers = table.get("headers") or []
    if num_conds:
        return _check_visible_num_rows(vis_rows, hid_rows, headers, num_conds)
    if cat_vals:
        eff_cats = _effective_cat_vals(cat_vals, headers)
        return all(_row_matches_any_cat(r, eff_cats) for r in vis_rows) and all(not _row_matches_any_cat(r, eff_cats) for r in hid_rows)
    return True


def _parse_sheet_autofilter_bounds(s_name: str, up_snap: dict) -> Optional[tuple[int, int, int, int]]:
    prefix = f"{s_name}!"
    for raw in up_snap.get("autofilter_refs") or []:
        if not isinstance(raw, str) or not raw.startswith(prefix):
            continue
        m = _CELL_RANGE_REF_RE.fullmatch(raw[len(prefix) :].strip().upper().replace("$", ""))
        if not m:
            continue
        c1, r1 = col_letters_to_num(m.group(1)), int(m.group(2))
        c2, r2 = (col_letters_to_num(m.group(3)), int(m.group(4))) if m.group(3) else (c1, r1)
        return min(c1, c2), max(c1, c2), min(r1, r2), max(r1, r2)
    return None


def _table_data_row_bounds(table: dict) -> tuple[int, int]:
    header_row = int(table.get("header_row") or 0)
    if header_row <= 0:
        return 0, 0
    last_row = int(table.get("last_data_row") or 0)
    if last_row <= 0:
        total = len(table.get("data_rows") or []) + len(table.get("hidden_data_rows") or [])
        last_row = header_row + total if total > 0 else 0
    return header_row, last_row


def _autofilter_range_covers_table(s_name: str, table: dict, up_snap: dict, f_cols: list[dict]) -> bool:
    af_bounds = _parse_sheet_autofilter_bounds(s_name, up_snap)
    if af_bounds is None:
        return not bool(f_cols)
    af_c1, af_c2, af_r1, af_r2 = af_bounds
    header_row, last_row = _table_data_row_bounds(table)
    if header_row > 0 and last_row > header_row and (af_r1 > header_row or af_r2 < last_row):
        return False
    return all(af_c1 <= _filter_col_abs_idx(fc) + 1 <= af_c2 for fc in f_cols if fc.get("custom") or fc.get("values"))


def _filter_col_abs_idx(fc: dict) -> int:
    return int(fc.get("abs_col_idx", fc.get("col_id", 0)))


def _fc_has_numeric_cond(fc: dict, cond: dict) -> bool:
    return any(_OP_SYMBOLS.get(op_name or "equal", "==") == cond["op"] and (fv := to_float_opt(raw_v)) is not None and abs(fv - cond["val"]) < 1e-6 for op_name, raw_v in (fc.get("custom") or []))


def _custom_filter_matches_cond(filter_cols: list[dict], cond: dict, headers: list[str]) -> Optional[int]:
    expected_idx = _match_col_idx(headers, cond["col"])
    if expected_idx is None and cond.get("col") and any(str(h or "").strip() for h in headers):
        return None
    for fc in filter_cols:
        col_idx = _filter_col_abs_idx(fc)
        if (expected_idx is None or col_idx == expected_idx) and _fc_has_numeric_cond(fc, cond):
            return col_idx
    return None


def _check_num_filter_columns(filter_cols: list[dict], num_conds: list[dict], headers: list[str]) -> bool:
    matched_cols: list[int] = []
    for cond in num_conds:
        col_idx = _custom_filter_matches_cond(filter_cols, cond, headers)
        if col_idx is None:
            return False
        matched_cols.append(col_idx)
    distinct_hints = {re.sub(r"[\s()（）]", "", str(c.get("col") or "")).lower() for c in num_conds if c.get("col")}
    if len(distinct_hints) > 1 and len(set(matched_cols)) < len(distinct_hints):
        return False
    return {_filter_col_abs_idx(fc) for fc in filter_cols if fc.get("custom") or fc.get("values")}.issubset(set(matched_cols))


def _col_contains_any_cat(table: dict, col_idx: int, eff_cats: list[str]) -> bool:
    all_rows = (table.get("data_rows") or []) + (table.get("hidden_data_rows") or [])
    return (not all_rows) or any(0 <= col_idx < len(row) and row[col_idx] is not None and any(_cat_value_matches(str(row[col_idx]), w) for w in eff_cats) for row in all_rows)


def _collect_valid_cat_selected(active_fcs: list[dict], desc_hdr_cols: set[int], table: dict, eff_cats: list[str]) -> Optional[set[str]]:
    selected: set[str] = set()
    for fc in active_fcs:
        col_idx = _filter_col_abs_idx(fc)
        if (desc_hdr_cols and col_idx not in desc_hdr_cols) or not _col_contains_any_cat(table, col_idx, eff_cats):
            return None
        selected.update(s for v in (fc.get("values") or []) if (s := str(v).strip()))
    return selected


def _check_cat_filter_columns(filter_cols: list[dict], cat_vals: list[str], headers: list[str], table: dict, desc: str) -> Optional[bool]:
    eff_cats = _effective_cat_vals(cat_vals, headers)
    active_fcs = [fc for fc in filter_cols if any(str(v).strip() for v in (fc.get("values") or []))]
    if not active_fcs:
        return None
    selected = _collect_valid_cat_selected(active_fcs, {c - 1 for c in _match_desc_header_cols(desc, headers)}, table, eff_cats)
    if selected is None:
        return False
    return all(any(_cat_value_matches(s, w) for w in eff_cats) for s in selected) and any(_cat_value_matches(s, w) for w in eff_cats for s in selected)


def _check_sheet_filter_columns(filter_cols: list[dict], num_conds: list[dict], cat_vals: list[str], headers: list[str], table: dict, desc: str) -> Optional[bool]:
    if not filter_cols:
        return None
    if num_conds:
        return _check_num_filter_columns(filter_cols, num_conds, headers)
    return _check_cat_filter_columns(filter_cols, cat_vals, headers, table, desc) if cat_vals else True


def _norm_header_set(headers: list[Any]) -> set[str]:
    return {re.sub(r"[\s()（）]", "", str(h or "")).lower() for h in headers if str(h or "").strip()}


def _find_matching_init_source_rows(base_s: str, target_headers: list[str], init_snap: dict) -> list[list[Any]]:
    tgt_hdrs = _norm_header_set(target_headers)
    if len(tgt_hdrs) < 2:
        return []
    best_rows: list[list[Any]] = []
    for sh, src_tbl in (init_snap.get("tables") or {}).items():
        if sh.lower() == base_s.lower():
            continue
        src_rows = (src_tbl.get("data_rows") or []) + (src_tbl.get("hidden_data_rows") or [])
        if src_rows and len(tgt_hdrs & _norm_header_set(src_tbl.get("headers") or [])) >= 2 and len(src_rows) > len(best_rows):
            best_rows = src_rows
    return best_rows


def _filter_target_records_complete(s_name: str, table: dict, up_snap: dict, init_snap: dict, rename_map: dict[str, str]) -> bool:
    base_s = resolve_baseline_sheet(s_name, up_snap, init_snap, rename_map)
    up_all = (table.get("data_rows") or []) + (table.get("hidden_data_rows") or [])
    init_tbl = (init_snap.get("tables") or {}).get(base_s) or {}
    init_all = (init_tbl.get("data_rows") or []) + (init_tbl.get("hidden_data_rows") or [])
    if init_all:
        return len(up_all) >= len(init_all)
    src_rows = _find_matching_init_source_rows(base_s, table.get("headers") or [], init_snap)
    return not src_rows or rows_include_all(
        [row_signature(enumerate(row, 1)) for row in src_rows],
        [row_signature(enumerate(row, 1)) for row in up_all],
    )


def _sheet_passes_strict_filter(
    s_name: str, table: dict, up_snap: dict, init_snap: dict, rename_map: dict[str, str], num_conds: list[dict], cat_vals: list[str], desc: str, has_af_action: bool
) -> bool:
    f_cols = (up_snap.get("filter_columns") or {}).get(s_name) or []
    if (_parse_sheet_autofilter_bounds(s_name, up_snap) is None and not has_af_action) or not _autofilter_range_covers_table(s_name, table, up_snap, f_cols):
        return False
    if not _filter_target_records_complete(s_name, table, up_snap, init_snap, rename_map):
        return False
    crit_ok = _check_sheet_filter_columns(f_cols, num_conds, cat_vals, table.get("headers") or [], table, desc)
    rows_ok = _check_sheet_visible_rows_filter(table, num_conds, cat_vals)
    return False if (crit_ok is False or rows_ok is False) else (crit_ok is True or rows_ok is True)


def _find_matching_filter_sheet(
    desc: str, up_snap: dict, init_snap: dict, num_conds: list[dict], cat_vals: list[str], target_sheets: set[str], rename_map: dict[str, str]
) -> Optional[str]:
    for s_name, table in (up_snap.get("tables") or {}).items():
        if sheet_in_targets(s_name, target_sheets) and _sheet_passes_strict_filter(
            s_name, table, up_snap, init_snap, rename_map, num_conds, cat_vals, desc, has_scoped_af_action(up_snap, init_snap, {s_name}, rename_map)
        ):
            return s_name
    return None


def check_excel_filter_strict(
    desc: str, up_snap: dict, init_snap: dict, deltas: dict, init_sheets: Optional[list[str]] = None
) -> str:
    """严格核验 Excel 自动筛选/分类汇总：校验目标列、筛选条件值/阈值、源记录完整性与可见行"""
    rename_map = extract_rename_sheet_map(desc)
    target_sheets = extract_required_target_sheets(desc, up_snap, init_snap, init_sheets)
    if "分类汇总" in desc:
        return check_subtotal_filter_strict(up_snap, init_snap, deltas, target_sheets, rename_map)
    has_af_action = has_scoped_af_action(up_snap, init_snap, target_sheets, rename_map)
    num_conds = _parse_numeric_filter_conditions(desc)
    all_sheets = list(set(up_snap.get("sheet_names") or []) | set(init_snap.get("sheet_names") or []) | target_sheets)
    cat_vals = [] if num_conds else _parse_category_filter_values(desc, all_sheets)
    if not num_conds and not cat_vals:
        return check_generic_filter_action_strict(up_snap, init_snap, target_sheets, has_af_action, rename_map)
    matched_sheet = _find_matching_filter_sheet(desc, up_snap, init_snap, num_conds, cat_vals, target_sheets, rename_map)
    return f"已核验工作表“{matched_sheet}”满足题目指定条件的自动筛选结果" if matched_sheet else ""
