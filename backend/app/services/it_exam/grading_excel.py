"""信息技术会考判分引擎：Excel (.xlsx) 结构化内存解析与真实操作核验"""

import hashlib
import io
import re
from typing import Any, Optional

import openpyxl

from app.services.it_exam.grading_excel_chart import check_excel_chart, collect_excel_charts
from app.services.it_exam.grading_excel_rules import (
    check_excel_filter_strict,
    check_excel_formula_strict,
)
from app.services.it_exam.grading_excel_scope import (
    align_signature as _align_signature,
    cell_style_signature as _cell_style_signature,
    col_letters_to_num as _col_letters_to_idx,
    evaluate_excel_formula,
    fill_signature as _fill_signature,
    font_signature as _font_signature,
    has_cell_border as _has_cell_border,
    idx_to_col,
    is_custom_font as _is_custom_font,
    resolve_baseline_sheet,
    scoped_format_view,
    sheet_in_targets,
    to_float_opt as _to_float,
    trim_row_trailing_empty as _trim_row_trailing_empty,
)
from app.services.it_exam.grading_excel_targets import (
    check_excel_copy_strict,
    extract_rename_sheet_map,
    extract_required_target_sheets,
    has_scoped_sheet_data_change,
    sheet_sort_state_increased,
)

_SUMMARY_ROW_TOKENS = ("合计", "总计", "平均", "最高", "最低", "汇总", "小计", "人数")


def _find_header_row(rows: list[list[Any]]) -> tuple[int, list[str]]:
    for idx, row in enumerate(rows[:6]):
        non_empty = [str(v).strip() for v in row if v is not None and str(v).strip() != ""]
        text_cnt = sum(1 for x in non_empty if _to_float(x) is None)
        if len(non_empty) >= 2 and text_cnt >= 2:
            trimmed = _trim_row_trailing_empty(row)
            return idx, [str(v).strip() if v is not None else "" for v in trimmed]
    return -1, []


def _is_summary_row(row: list[Any]) -> bool:
    first_txt = str(row[0] or "").strip() if row else ""
    return any(tok in first_txt for tok in _SUMMARY_ROW_TOKENS)


def _extract_table_structure(rows: list[list[Any]], hidden_rows: set[int]) -> dict:
    header_idx, headers = _find_header_row(rows)
    if header_idx < 0:
        return {"header_row": 0, "first_data_row": 0, "last_data_row": 0, "headers": [], "data_rows": [], "hidden_data_rows": []}
    width = len(headers)
    data_rows: list[list[Any]] = []
    hidden_data_rows: list[list[Any]] = []
    first_data_row = last_data_row = 0
    for r_offset, raw_row in enumerate(rows[header_idx + 1 :], start=header_idx + 2):
        row = raw_row[:width]
        if not any(v is not None and str(v).strip() != "" for v in row):
            if data_rows or hidden_data_rows:
                break
            continue
        if _is_summary_row(row):
            break
        first_data_row = first_data_row or r_offset
        last_data_row = r_offset
        (hidden_data_rows if r_offset in hidden_rows else data_rows).append(row)
    return {
        "header_row": header_idx + 1, "first_data_row": first_data_row, "last_data_row": last_data_row,
        "headers": headers, "data_rows": data_rows, "hidden_data_rows": hidden_data_rows,
    }


def _record_nonempty_cell_stats(
    sheet_title: str, cell: Any, s_val: str, formulas: list[str], cell_values: dict[str, str], counts: dict[str, int]
) -> None:
    counts["non_empty"] += 1
    cell_values[f"{sheet_title}!{cell.coordinate}"] = s_val
    if s_val.startswith("="):
        formulas.append(f"{sheet_title}!{cell.coordinate}:{s_val.upper()}")
    if _is_custom_font(cell.font) or bool(_fill_signature(cell.fill)) or (cell.alignment and cell.alignment.horizontal == "center"):
        counts["styled"] += 1
    if cell.number_format and cell.number_format not in ("General", "@"):
        counts["num_fmt"] += 1


def _record_ws_cell(
    title: str, cell: Any, v_cell: Any, out: dict
) -> bool:
    val = cell.value
    v_val = v_cell.value if v_cell is not None else None
    out["raw_grid"][(cell.row, cell.column)] = val
    out["val_grid"][(cell.row, cell.column)] = v_val if v_val is not None else val
    if isinstance(val, str) and val.strip().startswith("=") and v_val is not None:
        out["cached_values"][f"{title}!{cell.coordinate}"] = v_val
    if (sig := _cell_style_signature(cell)) != ["", "", "||0", "|||", ""]:
        out["cell_styles"][f"{title}!{cell.coordinate}"] = sig
    if _has_cell_border(cell.border):
        out["counts"]["bordered"] += 1
    if val is not None and (s_val := str(val).strip()):
        _record_nonempty_cell_stats(title, cell, s_val, out["formulas"], out["cell_values"], out["counts"])
        return True
    if _fill_signature(cell.fill):
        out["counts"]["styled"] += 1
    return False


def _collect_worksheet_raw_grid(ws_f: Any, ws_v: Any, max_r: int, max_c: int) -> dict:
    out: dict[str, Any] = {
        "formulas": [], "raw_grid": {}, "val_grid": {}, "cell_values": {}, "cached_values": {}, "cell_styles": {},
        "counts": {"non_empty": 0, "styled": 0, "bordered": 0, "num_fmt": 0},
    }
    min_r = min_c = 10**9
    ne_max_r = ne_max_c = 0
    v_cells = getattr(ws_v, "_cells", {}) if ws_v is not None else {}
    for (r, c), cell in sorted((getattr(ws_f, "_cells", {}) or {}).items()):
        if 1 <= r <= max_r and 1 <= c <= max_c and _record_ws_cell(ws_f.title, cell, v_cells.get((r, c)), out):
            min_r, ne_max_r, min_c, ne_max_c = min(min_r, r), max(ne_max_r, r), min(min_c, c), max(ne_max_c, c)
    bounds = [min_r, ne_max_r, min_c, ne_max_c] if ne_max_r > 0 else [0, 0, 0, 0]
    counts = out.pop("counts")
    return {**out, "bounds": bounds, **counts}


def _resolve_row_eval_value(
    sheet: str, r: int, c: int, raw: Any, val_grid: dict[tuple[int, int], Any], cell_values: dict[str, str]
) -> Any:
    ev = val_grid.get((r, c))
    if isinstance(raw, str) and raw.strip().startswith("=") and (ev is None or str(ev).startswith("=")):
        computed = evaluate_excel_formula(raw, sheet, cell_values, frozenset({f"{idx_to_col(c)}{r}"}))
        if computed is not None:
            val_grid[(r, c)] = computed
            return computed
    return ev


def _build_rows_matrix_and_hashes(ws_title: str, grid_info: dict) -> tuple[list[list[Any]], list[str], list[str]]:
    raw_grid, val_grid, cell_values = grid_info["raw_grid"], grid_info["val_grid"], grid_info["cell_values"]
    mat_r, mat_c = min(grid_info["bounds"][1] or 1, 150), min(grid_info["bounds"][3] or 1, 35)
    rows_matrix: list[list[Any]] = []
    row_hashes: list[str] = []
    sheet_row_lines: list[str] = []
    for r in range(1, mat_r + 1):
        row_vals: list[str] = []
        eval_row: list[Any] = []
        for c in range(1, mat_c + 1):
            raw = raw_grid.get((r, c))
            eval_row.append(_resolve_row_eval_value(ws_title, r, c, raw, val_grid, cell_values))
            if raw is not None and (s_raw := str(raw).strip()):
                row_vals.append(s_raw)
        rows_matrix.append(eval_row)
        if row_vals:
            joined = "|".join(row_vals)
            row_hashes.append(f"{ws_title}:{r}:{joined}")
            sheet_row_lines.append(f"{r}:{joined}")
    return rows_matrix, row_hashes, sheet_row_lines


def _scan_worksheet_cells(ws_f: Any, ws_v: Any = None) -> dict:
    grid_info = _collect_worksheet_raw_grid(ws_f, ws_v, min(ws_f.max_row or 1, 200), min(ws_f.max_column or 1, 50))
    rows_matrix, row_hashes, sheet_row_lines = _build_rows_matrix_and_hashes(ws_f.title, grid_info)
    hidden_rows = {r for r, dim in ws_f.row_dimensions.items() if getattr(dim, "hidden", False)}
    return {
        "formulas": grid_info["formulas"], "row_hashes": row_hashes,
        "sheet_row_hash": hashlib.md5("\n".join(sheet_row_lines).encode("utf-8")).hexdigest(),
        "non_empty": grid_info["non_empty"], "styled": grid_info["styled"],
        "bordered": grid_info["bordered"], "num_fmt": grid_info["num_fmt"],
        "hidden_rows": hidden_rows, "table": _extract_table_structure(rows_matrix, hidden_rows),
        "cell_values": grid_info["cell_values"], "cached_values": grid_info["cached_values"],
        "cell_styles": grid_info["cell_styles"], "bounds": grid_info["bounds"],
    }


def _autofilter_start_col_offset(af: Any) -> int:
    ref = str(getattr(af, "ref", None) or "").strip().upper()
    m = re.match(r"^\$?([A-Z]+)\$?\d+", ref)
    return max(0, _col_letters_to_idx(m.group(1)) - 1) if m else 0


def _extract_filter_columns(af: Any) -> list[dict]:
    cols: list[dict] = []
    start_offset = _autofilter_start_col_offset(af)
    for fc in (getattr(af, "filterColumn", None) or []) if af else []:
        f_vals = [str(getattr(it, "val", it)) for it in fc.filters.filter] if (getattr(fc, "filters", None) and getattr(fc.filters, "filter", None)) else []
        c_vals = [
            (str(getattr(cf, "operator", None) or "equal"), str(getattr(cf, "val", "")))
            for cf in fc.customFilters.customFilter
        ] if (getattr(fc, "customFilters", None) and getattr(fc.customFilters, "customFilter", None)) else []
        col_id = int(getattr(fc, "colId", 0))
        cols.append({"col_id": col_id, "abs_col_idx": start_offset + col_id, "values": f_vals, "custom": c_vals})
    return cols


def _scan_worksheet_meta(ws_f: Any) -> dict:
    merged_ranges = [f"{ws_f.title}!{r}" for r in ws_f.merged_cells.ranges]
    af = ws_f.auto_filter
    af_ref = f"{ws_f.title}!{af.ref}" if (af and af.ref) else ""
    af_cols = _extract_filter_columns(af)
    heights: dict[str, float] = {}
    row1_h = False
    for r_idx, dim in ws_f.row_dimensions.items():
        if dim.height is not None:
            heights[f"{ws_f.title}:{r_idx}"] = float(dim.height)
            if r_idx == 1 and float(dim.height) >= 18:
                row1_h = True
    return {
        "merged_ranges": merged_ranges,
        "af_ref": af_ref, "af_cols": af_cols, "af_criteria": len(af_cols),
        "sort_state": 1 if (af and getattr(af, "sortState", None) is not None) else 0,
        "cond_format_count": len(ws_f.conditional_formatting), "heights": heights, "row1_h": row1_h,
    }


def _analyze_excel_bytes_in_memory(file_bytes: bytes) -> dict:
    """在线程中解析上传的 .xlsx 全工作表结构特征快照"""
    wb_f = openpyxl.load_workbook(io.BytesIO(file_bytes), data_only=False)
    wb_v = openpyxl.load_workbook(io.BytesIO(file_bytes), data_only=True)
    formulas, merged_ranges, autofilter_refs, row_hashes = [], [], [], []
    tables, filter_columns, sheet_non_empty = {}, {}, {}
    sheet_sort_states, sheet_autofilter_criteria, sheet_hidden_rows, sheet_format_stats, sheet_row_hashes = {}, {}, {}, {}, {}
    cell_values, cached_values, cell_styles, sheet_bounds, custom_row_heights = {}, {}, {}, {}, {}
    custom_row1_height = False
    default_font = _font_signature(wb_f._fonts[0]) if getattr(wb_f, "_fonts", None) else ""
    default_align = _align_signature(wb_f._alignments[0]) if getattr(wb_f, "_alignments", None) else "||0"
    totals = {"cond_fmt": 0, "non_empty": 0, "styled": 0, "bordered": 0, "num_fmt": 0, "af_crit": 0, "sort_st": 0, "hidden": 0}

    for ws_f in wb_f.worksheets:
        ws_v = wb_v[ws_f.title] if ws_f.title in wb_v.sheetnames else None
        meta, ws_scan = _scan_worksheet_meta(ws_f), _scan_worksheet_cells(ws_f, ws_v)
        merged_ranges.extend(meta["merged_ranges"])
        if meta["af_ref"]:
            autofilter_refs.append(meta["af_ref"])
        filter_columns[ws_f.title] = meta["af_cols"]
        totals["af_crit"] += meta["af_criteria"]
        sheet_autofilter_criteria[ws_f.title] = meta["af_criteria"]
        totals["sort_st"] += meta["sort_state"]
        sheet_sort_states[ws_f.title] = meta["sort_state"]
        totals["cond_fmt"] += meta["cond_format_count"]
        custom_row_heights.update(meta["heights"])
        custom_row1_height = custom_row1_height or meta["row1_h"]
        formulas.extend(ws_scan["formulas"])
        row_hashes.extend(ws_scan["row_hashes"])
        sheet_row_hashes[ws_f.title] = ws_scan["sheet_row_hash"]
        totals["non_empty"] += ws_scan["non_empty"]
        sheet_non_empty[ws_f.title] = ws_scan["non_empty"]
        totals["styled"] += ws_scan["styled"]
        totals["bordered"] += ws_scan["bordered"]
        totals["num_fmt"] += ws_scan["num_fmt"]
        sheet_format_stats[ws_f.title] = {"styled": ws_scan["styled"], "bordered": ws_scan["bordered"], "cond_fmt": meta["cond_format_count"], "num_fmt": ws_scan["num_fmt"]}
        sheet_hidden_rows[ws_f.title] = len(ws_scan["hidden_rows"])
        totals["hidden"] += len(ws_scan["hidden_rows"])
        tables[ws_f.title] = ws_scan["table"]
        cell_values.update(ws_scan["cell_values"])
        cached_values.update(ws_scan["cached_values"])
        cell_styles.update(ws_scan["cell_styles"])
        sheet_bounds[ws_f.title] = ws_scan["bounds"]

    charts_by_sheet = collect_excel_charts(wb_f, cell_values, cached_values)
    sheet_charts = {name: len(charts) for name, charts in charts_by_sheet.items()}
    return {
        "sheet_names": list(wb_f.sheetnames), "formulas": sorted(formulas),
        "merged_ranges": merged_ranges, "merged_count": len(merged_ranges),
        "charts_count": sum(sheet_charts.values()), "sheet_charts": sheet_charts, "charts_by_sheet": charts_by_sheet,
        "autofilter_refs": sorted(autofilter_refs), "filter_columns": filter_columns,
        "autofilter_criteria_count": totals["af_crit"], "sheet_autofilter_criteria": sheet_autofilter_criteria,
        "sort_state_count": totals["sort_st"], "sheet_sort_states": sheet_sort_states,
        "hidden_row_count": totals["hidden"], "sheet_hidden_rows": sheet_hidden_rows,
        "cond_format_count": totals["cond_fmt"], "custom_row1_height": custom_row1_height, "custom_row_heights": custom_row_heights,
        "non_empty_cells": totals["non_empty"], "sheet_non_empty": sheet_non_empty,
        "styled_count": totals["styled"], "bordered_count": totals["bordered"],
        "num_format_count": totals["num_fmt"], "sheet_format_stats": sheet_format_stats,
        "tables": tables, "cell_values": cell_values, "cached_values": cached_values, "cell_styles": cell_styles,
        "sheet_bounds": sheet_bounds, "default_font": default_font, "default_align": default_align, "sheet_row_hashes": sheet_row_hashes,
        "rows_digest": hashlib.md5("\n".join(row_hashes).encode("utf-8")).hexdigest(),
    }


def _has_excel_format_delta(up_snap: dict, init_snap: dict, has_height_change: bool) -> bool:
    if has_height_change:
        return True
    keys = ("merged_count", "styled_count", "bordered_count", "cond_format_count", "num_format_count")
    return any(up_snap.get(k, 0) > int(init_snap.get(k, 0)) for k in keys)


def _count_cell_diffs(up_cells: dict[str, str], init_cells: dict[str, str]) -> int:
    return sum(1 for k in set(up_cells) | set(init_cells) if up_cells.get(k) != init_cells.get(k))


def _has_excel_rows_changed(
    up_snap: dict, init_snap: dict, init_sheets: list[str], has_new_formula: bool, has_new_format: bool
) -> bool:
    if init_snap:
        return up_snap["rows_digest"] != init_snap.get("rows_digest", "")
    return bool(up_snap["non_empty_cells"]) and (has_new_formula or has_new_format or up_snap["sheet_names"] != init_sheets)


def _compute_excel_deltas(up_snap: dict, init_snap: dict, init_sheets: list[str]) -> dict:
    init_formulas = set(init_snap.get("formulas") or [])
    added_formulas = sorted(set(up_snap["formulas"]) - init_formulas)
    has_new_formula = bool(added_formulas) or len(up_snap["formulas"]) > len(init_formulas)
    has_new_chart = up_snap["charts_count"] > int(init_snap.get("charts_count", 0))
    has_height_change = up_snap.get("custom_row_heights", {}) != (init_snap.get("custom_row_heights") or {}) or (
        bool(up_snap["custom_row1_height"]) and not init_snap.get("custom_row1_height", False)
    )
    has_new_format = _has_excel_format_delta(up_snap, init_snap, has_height_change)
    init_cells = init_snap.get("cell_values") or {}
    cell_diff_count = _count_cell_diffs(up_snap.get("cell_values") or {}, init_cells)
    has_rows_changed = _has_excel_rows_changed(up_snap, init_snap, init_sheets, has_new_formula, has_new_format)
    has_data_changed = cell_diff_count > 0 if init_cells else has_rows_changed or up_snap["non_empty_cells"] != int(init_snap.get("non_empty_cells", 0))
    return {
        "added_formulas": added_formulas, "has_new_formula": has_new_formula, "has_new_chart": has_new_chart,
        "has_new_format": has_new_format, "has_height_change": has_height_change,
        "has_rows_changed": has_rows_changed, "has_data_changed": has_data_changed, "cell_diff_count": cell_diff_count,
    }


def _extract_quoted_terms(desc: str) -> list[str]:
    return [m.strip() for m in re.findall(r'[“"]([^”"]+)[”"]', desc) if m.strip()]


def _check_excel_sheet_name(desc: str, up_snap: dict, init_sheets: list[str]) -> str:
    quoted = [q for q in _extract_quoted_terms(desc) if q.lower() != "sheet1"]
    if quoted:
        return f"工作表名已更新为 {up_snap['sheet_names']}" if any(q in up_snap["sheet_names"] for q in quoted) else ""
    return "工作表名称已修改" if set(up_snap["sheet_names"]) != set(init_sheets) else ""


def _format_merge_ok(desc: str, view: dict) -> bool:
    if "合并" not in desc:
        return True
    if not view.get("added_merged") and len(view["up_merged"]) <= view["init_merged_cnt"]:
        return False
    m_rng = re.search(r"(?<![A-Z0-9])([A-Z]{1,2}\d+)\s*(?::|至|到|-)\s*([A-Z]{1,2}\d+)(?![A-Z0-9])", desc.upper())
    if not m_rng:
        return True
    req_rng = f"{m_rng.group(1)}:{m_rng.group(2)}"
    return any(r.split("!", 1)[-1].upper() == req_rng for r in view["up_merged"])


def _format_style_only_needed(desc: str, need_num_fmt: bool) -> bool:
    if need_num_fmt or any(k in desc for k in ("合并", "边框", "条件格式", "行高")):
        return False
    return any(k in desc for k in ("字体", "字号", "加粗", "倾斜", "下划线", "颜色", "底纹", "填充色", "背景色", "居中", "对齐"))


def _check_excel_format(desc: str, up_snap: dict, init_snap: dict, deltas: dict, init_sheets: Optional[list[str]] = None) -> str:
    rename_map = extract_rename_sheet_map(desc)
    target_sheets = extract_required_target_sheets(desc, up_snap, init_snap, init_sheets)
    view = scoped_format_view(up_snap, init_snap, target_sheets, deltas, rename_map, desc)
    if view is None or not _format_merge_ok(desc, view):
        return ""
    for cue, key in (("边框", "bordered_ok"), ("条件格式", "cond_ok"), ("行高", "height_ok")):
        if cue in desc and not view[key]:
            return ""
    need_num_fmt = any(k in desc for k in ("小数", "百分比", "数值型", "货币"))
    if need_num_fmt and not view.get("num_fmt_ok"):
        return ""
    if _format_style_only_needed(desc, need_num_fmt) and not view.get("styled_ok"):
        return ""
    return "检测到符合要求的单元格格式/合并/边框/行高设置" if view["any_ok"] else ""


def _default_sort_direction(desc: str) -> str:
    if any(k in desc for k in ("降序", "由高到低", "从高到低", "从大到小")):
        return "desc"
    return "asc" if any(k in desc for k in ("升序", "由低到高", "从低到高", "从小到大")) else "either"


def _parse_sort_requirements(desc: str, target_sheets: Optional[set[str]] = None) -> list[tuple[Optional[str], str]]:
    direction_default = _default_sort_direction(desc)
    skip_sheets = {s.strip().lower() for s in (target_sheets or set()) if s}
    specs: list[tuple[Optional[str], str]] = []
    for m in re.finditer(r'[“"]([^”"]+)[”"][^，,。；;]{0,16}?(升序|降序|由高到低|由低到高|从高到低|从低到高)', desc):
        col = m.group(1).strip()
        if col.lower() not in skip_sheets:
            specs.append((col, "desc" if m.group(2) in ("降序", "由高到低", "从高到低") else "asc"))
    if specs:
        return specs
    quoted = [q for q in _extract_quoted_terms(desc) if q.lower() not in skip_sheets]
    if quoted:
        return [(quoted[0], direction_default)]
    m_plain = re.search(r"按\s*([\u4e00-\u9fa5A-Za-z0-9_()（）]+?)\s*(?:升序|降序|由高到低|由低到高|排列|排序)", desc)
    if m_plain:
        col = re.sub(r"(?:成绩|字段|列|为主要关键字)$", "", m_plain.group(1).strip()) or m_plain.group(1).strip()
        return [(col, direction_default)]
    return [(None, direction_default)]


def _match_header_col(headers: list[str], hint: str) -> Optional[int]:
    norm_h = re.sub(r"[\s()（）]", "", hint).lower()
    for idx, hdr in enumerate(headers):
        nh = re.sub(r"[\s()（）]", "", hdr).lower()
        if nh and (nh == norm_h or norm_h in nh or nh in norm_h):
            return idx
    if norm_h.endswith("成绩"):
        stem = norm_h[:-2]
        for idx, hdr in enumerate(headers):
            if stem and stem in re.sub(r"[\s()（）]", "", hdr).lower():
                return idx
    return None


def _is_numeric_seq_ordered(seq: list[float], direction: str) -> bool:
    if len(set(seq)) < 2:
        return False
    is_asc = all(seq[i] <= seq[i + 1] for i in range(len(seq) - 1))
    is_desc = all(seq[i] >= seq[i + 1] for i in range(len(seq) - 1))
    return is_asc if direction == "asc" else (is_desc if direction == "desc" else (is_asc or is_desc))


def _is_text_grouped(non_null: list[Any]) -> bool:
    texts = [str(v).strip() for v in non_null]
    if len(set(texts)) < 2:
        return False
    seen: set[str] = set()
    prev: Optional[str] = None
    for t in texts:
        if t != prev:
            if t in seen:
                return False
            seen.add(t)
            prev = t
    return True


def _is_values_ordered(vals: list[Any], direction: str) -> bool:
    non_null = [v for v in vals if v is not None and str(v).strip() != ""]
    if len(non_null) < 2:
        return False
    nums = [_to_float(v) for v in non_null]
    return _is_numeric_seq_ordered([float(n) for n in nums], direction) if all(n is not None for n in nums) else _is_text_grouped(non_null)


def _check_multi_key_sort(data_rows: list[list[Any]], col_specs: list[tuple[int, str]]) -> bool:
    primary_idx, primary_dir = col_specs[0]
    if not _is_values_ordered([r[primary_idx] if primary_idx < len(r) else None for r in data_rows], primary_dir):
        return False
    if len(col_specs) < 2:
        return True
    sec_idx, sec_dir = col_specs[1]
    groups: dict[str, list[Any]] = {}
    for row in data_rows:
        groups.setdefault(str(row[primary_idx] if primary_idx < len(row) else "").strip(), []).append(row[sec_idx] if sec_idx < len(row) else None)
    checked = [vals for vals in groups.values() if len(vals) >= 2]
    return bool(checked) and all(_is_values_ordered(vals, sec_dir) for vals in checked)


def _check_generic_table_sort(
    s_name: str, headers: list[str], data_rows: list[list[Any]], direction: str, up_snap: dict, init_snap: dict, target_sheets: set[str], rename_map: dict[str, str]
) -> str:
    base_s = resolve_baseline_sheet(s_name, up_snap, init_snap, rename_map)
    if sheet_sort_state_increased(s_name, base_s, up_snap, init_snap, target_sheets):
        return f"已核验工作表“{s_name}”存在有效排序状态"
    init_rows = ((init_snap.get("tables") or {}).get(base_s) or {}).get("data_rows") or []
    norm_init, norm_up = [_trim_row_trailing_empty(r) for r in init_rows], [_trim_row_trailing_empty(r) for r in data_rows]
    if not norm_init or len(norm_init) != len(norm_up) or norm_init == norm_up:
        return ""
    if any(_is_values_ordered([r[c_idx] for r in data_rows if c_idx < len(r)], direction) for c_idx in range(len(headers))):
        return f"已核验工作表“{s_name}”记录顺序已完成排序"
    return ""


def _check_table_sort_match(
    s_name: str, table: dict, specs: list[tuple[Optional[str], str]], up_snap: dict, init_snap: dict, target_sheets: set[str], rename_map: dict[str, str]
) -> str:
    data_rows, headers = table.get("data_rows") or [], table.get("headers") or []
    if len(data_rows) < 2:
        return ""
    if specs[0][0] is None:
        return _check_generic_table_sort(s_name, headers, data_rows, specs[0][1], up_snap, init_snap, target_sheets, rename_map)
    col_specs = [(c_idx, d) for hint, d in specs if (c_idx := _match_header_col(headers, hint or "")) is not None]
    return f"已核验工作表“{s_name}”按「{specs[0][0]}」正确排序" if (len(col_specs) == len(specs) and _check_multi_key_sort(data_rows, col_specs)) else ""


def _check_excel_sort(desc: str, up_snap: dict, init_snap: dict, init_sheets: Optional[list[str]] = None) -> str:
    rename_map = extract_rename_sheet_map(desc)
    target_sheets = extract_required_target_sheets(desc, up_snap, init_snap, init_sheets)
    specs = _parse_sort_requirements(desc, target_sheets)
    for s_name, table in (up_snap.get("tables") or {}).items():
        if sheet_in_targets(s_name, target_sheets) and (msg := _check_table_sort_match(s_name, table, specs, up_snap, init_snap, target_sheets, rename_map)):
            return msg
    return ""


def _sheet_origin_non_empty(sheet: str, up_snap: dict) -> int:
    prefix = f"{sheet}!"
    cnt = 0
    for k, v in (up_snap.get("cell_values") or {}).items():
        if k.startswith(prefix) and v and (m := re.fullmatch(r"([A-Z]+)(\d+)", k[len(prefix) :].upper())):
            if int(m.group(2)) <= 60 and _col_letters_to_idx(m.group(1)) <= 20:
                cnt += 1
    return cnt


def _import_sheet_qualified(
    s: str, cnt: int, up_snap: dict, init_snap: dict, init_ne: dict, vanished_pop: list[str], rename_map: dict[str, str]
) -> bool:
    base_s = resolve_baseline_sheet(s, up_snap, init_snap, rename_map)
    if cnt < int(init_ne.get(s, 0)) + 3 or cnt < int(init_ne.get(base_s, 0)) + 3:
        return False
    if vanished_pop and any(cnt < int(init_ne.get(vs, 0)) + 3 for vs in vanished_pop):
        return False
    return (not up_snap.get("cell_values")) or _sheet_origin_non_empty(s, up_snap) >= 3


def _check_excel_import(up_snap: dict, init_snap: dict, target_sheets: set[str], rename_map: dict[str, str]) -> str:
    if up_snap["non_empty_cells"] < int(init_snap.get("non_empty_cells", 0)) + 3:
        return ""
    init_ne = init_snap.get("sheet_non_empty") or {}
    up_names = set(up_snap.get("sheet_names") or [])
    vanished_pop = [s for s, cnt in init_ne.items() if int(cnt) >= 3 and s not in up_names]
    for s, cnt in (up_snap.get("sheet_non_empty") or {}).items():
        if sheet_in_targets(s, target_sheets) and _import_sheet_qualified(s, cnt, up_snap, init_snap, init_ne, vanished_pop, rename_map):
            return "已核验外部文本数据导入工作表"
    return ""


def _check_excel_data_change(
    desc: str, up_snap: dict, init_snap: dict, deltas: dict, init_sheets: Optional[list[str]] = None
) -> str:
    if "排序" in desc or "主要关键字" in desc:
        return _check_excel_sort(desc, up_snap, init_snap, init_sheets)
    rename_map = extract_rename_sheet_map(desc)
    target_sheets = extract_required_target_sheets(desc, up_snap, init_snap, init_sheets)
    if "复制" in desc:
        return check_excel_copy_strict(desc, up_snap, init_snap, init_sheets, target_sheets, _extract_quoted_terms(desc))
    if "导入" in desc:
        return _check_excel_import(up_snap, init_snap, target_sheets, rename_map)
    return "检测到工作表数据更新" if has_scoped_sheet_data_change(up_snap, init_snap, target_sheets, rename_map, desc) else ""


def _run_single_excel_check(
    check_key: str, desc: str, up_snap: dict, init_snap: dict, init_sheets: list[str], deltas: dict
) -> str:
    if check_key == "sheet_name":
        return _check_excel_sheet_name(desc, up_snap, init_sheets)
    if check_key == "formula":
        return check_excel_formula_strict(desc, up_snap, init_snap, deltas, init_sheets)
    if check_key == "chart":
        return check_excel_chart(desc, up_snap, init_snap, init_sheets)
    if check_key == "format":
        return _check_excel_format(desc, up_snap, init_snap, deltas, init_sheets)
    if check_key == "sort":
        return _check_excel_sort(desc, up_snap, init_snap, init_sheets)
    if check_key == "filter":
        return check_excel_filter_strict(desc, up_snap, init_snap, deltas, init_sheets)
    if check_key == "data_change":
        return _check_excel_data_change(desc, up_snap, init_snap, deltas, init_sheets)
    return ""


def _evaluate_one_excel_step(s: dict, up_snap: dict, init_snap: dict, init_sheets: list[str], deltas: dict) -> dict:
    sc_max, desc = float(s.get("score", 2.5)), s.get("desc", "")
    raw_checks = list(dict.fromkeys(s.get("checks") or []))
    if not raw_checks:
        return {"index": s.get("index", 1), "desc": desc, "earned_score": 0.0, "max_score": sc_max, "is_correct": False, "comment": "该步骤缺少核验规则"}
    hit_msgs = [msg for ck in raw_checks if (msg := _run_single_excel_check(ck, desc, up_snap, init_snap, init_sheets, deltas))]
    earned, passed = sc_max * (len(hit_msgs) / len(raw_checks)), len(hit_msgs) == len(raw_checks)
    comment = "；".join(hit_msgs) if passed else (f"部分达成（{len(hit_msgs)}/{len(raw_checks)}）：" + "；".join(hit_msgs) if hit_msgs else "未检测到符合题目要求的公式、排序、筛选、图表或格式操作")
    return {"index": s.get("index", 1), "desc": desc, "earned_score": earned, "max_score": sc_max, "is_correct": passed, "comment": comment}
