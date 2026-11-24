"""信息技术会考 Excel 目标工作表解析、复制完整性核验、公式覆盖/结果核验与单表作用域辅助"""

import re
from typing import Any, Optional

from app.services.it_exam.grading_excel_scope import (
    RowSignature,
    align_signature,
    apply_aggregate_op,
    cell_style_signature,
    col_letters_to_num,
    color_signature,
    evaluate_excel_formula,
    extract_desc_cell_scope,
    fill_signature,
    font_signature,
    has_cell_border,
    idx_to_col,
    is_cell_in_work_area,
    is_custom_font,
    is_custom_font_color,
    normalize_cell_token,
    parse_coord_rc,
    resolve_baseline_sheet,
    row_signature,
    rows_include_all,
    scoped_format_view,
    sheet_af_metrics_increased,
    sheet_in_targets,
    sheet_prefix_map,
    sheet_scoped_data_diffs,
    strip_same_sheet_prefixes,
    to_float_opt,
    trim_row_trailing_empty,
)

_Q_OPEN = "“\"‘'「《"
_Q_CLOSE = "”\"’'」》"
_CELL_COORD_RE = re.compile(r"^[A-Za-z]{1,3}\d+$")
_CELL_OR_RANGE_RE = re.compile(r"^[A-Za-z]{1,3}\d+(?:[:\-][A-Za-z]{1,3}\d+)?$")
_CELL_RANGE_ONLY_RE = re.compile(r"^[A-Za-z]{1,3}\d+[:\-][A-Za-z]{1,3}\d+$")
_TRAILING_RANGE_RE = re.compile(r"^\s*(?:[:\-]|至|到)\s*[A-Za-z]{1,3}\d+")
_TRAILING_NUM_UNIT_RE = re.compile(r"^[年月日天时分秒个名次项条行元%％]")
_COL_LABEL_RE = re.compile(r"^[A-Za-z]{1,2}列$|^第\d+[行列]$")
_SHEET_NUM_RE = re.compile(r"^Sheet\d+$", re.I)

_GENERIC_BIAO_NAMES = frozenset({"工作表", "数据表", "当前表", "原表", "新表", "本表", "该表", "此表", "电子表", "表格", "图表", "列表", "透视表", "数据透视表"})
_GENERIC_BIAO_STEMS = frozenset({"工作", "数据", "当前", "原", "新", "本", "该", "此", "电子", "图", "列", "透视", "数据透视", "当前工作", "原工作", "新工作", "本工作", "该工作", "空白工作"})
_GENERIC_QUOTED_IN_ZHONG = frozenset({
    "工作表", "数据表", "当前表", "原表", "新表", "本表", "该表", "此表", "当前工作表", "原工作表", "新工作表",
    "本工作表", "该工作表", "表格", "图表", "数据透视表", "单元格", "相应单元格", "目标单元格", "空白单元格",
    "数据区域", "表头", "表头区域", "标题行", "汇总行", "合计行",
})

_RENAME_SHEET_CLAUSE_RE = re.compile(
    rf"(?:将|把)\s*(?:工作表\s*)?[{_Q_OPEN}]?(?P<src>[^，,。；;{_Q_OPEN}{_Q_CLOSE}\s]+)[{_Q_CLOSE}]?\s*"
    rf"(?:更名为|重命名为|改名为|修改工作表名为|修改名称为)\s*[{_Q_OPEN}]?(?P<dst>[^，,。；;{_Q_OPEN}{_Q_CLOSE}\s]+)[{_Q_CLOSE}]?"
)
_DEST_SHEET_CLAUSE_RE = re.compile(r"(?:复制|粘贴|导入|移动|保存)[^，,。；;]{0,10}?(?:到|至)\s*([^，,。；;]+)")

_EXPLICIT_SHEET_RES = (
    (re.compile(rf"工作表\s*[:：]?\s*[{_Q_OPEN}]([^{_Q_CLOSE}]+)[{_Q_CLOSE}]"), False),
    (re.compile(rf"[{_Q_OPEN}]([^{_Q_CLOSE}]+)[{_Q_CLOSE}]\s*(?:工作表|(?<!图)表(?![格头题示达现演]))"), False),
    (re.compile(r"工作表\s*[:：]?\s*([A-Za-z][A-Za-z0-9_-]{0,30})(?![A-Za-z0-9_:])"), True),
    (re.compile(r"(?<![A-Za-z0-9_])([A-Za-z][A-Za-z0-9_-]{0,30})\s*工作表"), True),
    (re.compile(r"(?<![A-Za-z0-9_])(Sheet\d+)(?![A-Za-z0-9_])", re.I), False),
    (re.compile(rf"在\s*[{_Q_OPEN}]([^{_Q_CLOSE}]+)[{_Q_CLOSE}]\s*的?\s*[A-Z]{{1,2}}\d{{1,3}}(?![A-Za-z0-9_])", re.I), False),
)
_UNQUOTED_IN_BIAO_RE = re.compile(r"在\s*([\u4e00-\u9fa5A-Za-z0-9_-]{1,24}?)\s*表中")
_QUOTED_IN_ZHONG_RE = re.compile(rf"在\s*[{_Q_OPEN}]([^{_Q_CLOSE}]+)[{_Q_CLOSE}]\s*中")
_DEST_QUOTED_RE = re.compile(rf"[{_Q_OPEN}]([^{_Q_CLOSE}]+)[{_Q_CLOSE}]")
_DEST_BIAO_RE = re.compile(r"(?:^|[\s工作新])([\u4e00-\u9fa5A-Za-z0-9_-]{1,24}?)表(?:中|内|的|$)")

_PER_COL_SUMMARY_CUES = ("各空气", "各学科", "各科", "各项", "每列", "各指标", "分别计算")
_PER_ROW_DISTRIBUTIVE_CUES = ("每位", "每个", "每种", "各学生", "每行", "逐行")
_NON_SUMMARY_NUMERIC_HDRS = ("序号", "学号", "编号", "代号", "年份", "日期", "出生", "总分", "总成绩", "按部门总计", "总计", "合计", "汇总", "平均", "最高", "最低")
_ARITHMETIC_DESC_CUES = ("×", "÷", "人均", "成功率", "占比", "比例", "体重指数", "销售额", "毛利润", "差值", "差额", "增长率")
_AGG_FN_NAMES_RE = re.compile(r"(?<![A-Z])(SUM|AVERAGE|MAX|MIN|COUNT|LARGE|SMALL|SUBTOTAL)\(")
_CLEAN_AGG_CALL_RE = re.compile(r"^(SUM|AVERAGE|MAX|MIN|COUNT|LARGE|SMALL|SUBTOTAL)\([^()]+\)$")
_CLEAN_SUM_DIV_RE = re.compile(r"^SUM\([^()]+\)\s*/\s*\d+(?:\.\d+)?$")
_OUTER_ROUND_RE = re.compile(r"^ROUND\((.+),\s*(-?\d+)\)$")


def extract_rename_sheet_map(desc: str) -> dict[str, str]:
    """提取步骤中的工作表重命名映射 {新表名: 原表名}"""
    mapping: dict[str, str] = {}
    for m in _RENAME_SHEET_CLAUSE_RE.finditer(desc or ""):
        src, dst = (m.group("src") or "").strip(), (m.group("dst") or "").strip()
        if src and dst:
            mapping[dst] = src
    return mapping


def _build_known_sheet_map(
    up_snap: dict, init_snap: Optional[dict], init_sheets: Optional[list[str]], rename_targets: Optional[set[str]] = None
) -> dict[str, str]:
    raw = list(up_snap.get("sheet_names") or []) + list((init_snap or {}).get("sheet_names") or []) + list(init_sheets or []) + list(rename_targets or set())
    out: dict[str, str] = {}
    for name in raw:
        if isinstance(name, str) and (s := name.strip()):
            out.setdefault(s.lower(), s)
    return out


def _collect_known_headers(up_snap: dict, init_snap: Optional[dict]) -> set[str]:
    headers: set[str] = set()
    for snap in (up_snap, init_snap or {}):
        for tbl in (snap.get("tables") or {}).values():
            for hdr in tbl.get("headers") or []:
                if raw := str(hdr or "").strip():
                    headers.add(raw.lower())
                    if norm := re.sub(r"[\s()（）]", "", raw).lower():
                        headers.add(norm)
    return headers


def _is_excluded_sheet_token(tok: str, known_lower: set[str], headers_lower: set[str], *, check_headers: bool = False) -> bool:
    t = tok.strip()
    if not t:
        return True
    tl = t.lower()
    if tl in known_lower:
        return False
    if _CELL_OR_RANGE_RE.fullmatch(t) or _COL_LABEL_RE.fullmatch(t) or t in _GENERIC_QUOTED_IN_ZHONG or t.endswith(("工作表", "单元格", "区域")):
        return True
    if not check_headers:
        return False
    nh = re.sub(r"[\s()（）]", "", t).lower()
    return tl in headers_lower or (bool(nh) and nh in headers_lower)


def _match_not_coord_or_unit(sheet: str, after: str) -> bool:
    if _CELL_COORD_RE.fullmatch(sheet) and (_TRAILING_RANGE_RE.match(after) or after.startswith("单元格")):
        return False
    if sheet.isdigit() and _TRAILING_NUM_UNIT_RE.match(after):
        return False
    return True


def _known_sheet_mentioned(scan_desc: str, sheet: str) -> bool:
    esc = re.escape(sheet)
    if re.search(rf"[{_Q_OPEN}]{esc}[{_Q_CLOSE}]", scan_desc, re.I):
        return True
    for m in re.finditer(rf"(?:工作表\s*[:：]?\s*{esc}|{esc}\s*工作表)", scan_desc, re.I):
        if _match_not_coord_or_unit(sheet, scan_desc[m.end() :]):
            return True
    if _SHEET_NUM_RE.fullmatch(sheet):
        return bool(re.search(rf"(?<![A-Za-z0-9_]){esc}(?![A-Za-z0-9_])", scan_desc, re.I))
    if sheet.isascii() and len(sheet) <= 3:
        return False
    for m in re.finditer(rf"(?:在|对|将|把)\s*(?:工作表\s*)?{esc}(?:表中|工作表|表|中|内|按|进行|里|的|执行)", scan_desc, re.I):
        if _match_not_coord_or_unit(sheet, scan_desc[m.end() :]):
            return True
    return False


def _resolve_biao_stem(stem: str, known_map: dict[str, str]) -> Optional[str]:
    if not stem or stem in _GENERIC_BIAO_STEMS or f"{stem}表" in _GENERIC_BIAO_NAMES:
        return None
    if stem.lower() in known_map:
        return known_map[stem.lower()]
    if f"{stem}表".lower() in known_map:
        return known_map[f"{stem}表".lower()]
    return stem


def _collect_unquoted_biao_targets(scan_desc: str, known_map: dict[str, str]) -> set[str]:
    found: set[str] = set()
    for m in _UNQUOTED_IN_BIAO_RE.finditer(scan_desc):
        if resolved := _resolve_biao_stem(m.group(1).strip(), known_map):
            found.add(resolved)
    return found


def _is_guarded_coord_false_positive(tok: str, after: str, known_lower: set[str]) -> bool:
    if _CELL_RANGE_ONLY_RE.fullmatch(tok):
        return True
    if _CELL_COORD_RE.fullmatch(tok):
        return tok.lower() not in known_lower or bool(_TRAILING_RANGE_RE.match(after)) or after.startswith("单元格")
    return tok.lower() not in known_lower and after.startswith(":")


def _collect_explicit_regex_targets(scan_desc: str, known_lower: set[str]) -> set[str]:
    found: set[str] = set()
    for rx, guard_coord in _EXPLICIT_SHEET_RES:
        for m in rx.finditer(scan_desc):
            tok = m.group(1).strip()
            if not tok or (guard_coord and _is_guarded_coord_false_positive(tok, scan_desc[m.end() :], known_lower)):
                continue
            found.add(tok)
    return found


def _collect_quoted_in_zhong_targets(scan_desc: str, known_lower: set[str], headers_lower: set[str]) -> set[str]:
    return {
        tok
        for m in _QUOTED_IN_ZHONG_RE.finditer(scan_desc)
        if not _is_excluded_sheet_token((tok := m.group(1).strip()), known_lower, headers_lower, check_headers=True)
    }


def extract_required_target_sheets(
    desc: str, up_snap: dict, init_snap: Optional[dict] = None, init_sheets: Optional[list[str]] = None, rename_targets: Optional[set[str]] = None
) -> set[str]:
    """解析步骤明确要求的目标工作表（覆盖现存表、初始表、重命名目标及显式工作表名）"""
    rename_map, scan_desc = extract_rename_sheet_map(desc or ""), _RENAME_SHEET_CLAUSE_RE.sub(" ", desc or "")
    known_map = _build_known_sheet_map(up_snap, init_snap, init_sheets, rename_targets)
    known_lower, headers_lower = set(known_map.keys()), _collect_known_headers(up_snap, init_snap)
    matched = {s for s in known_map.values() if _known_sheet_mentioned(scan_desc, s)}
    matched.update(_collect_explicit_regex_targets(scan_desc, known_lower))
    matched.update(_collect_unquoted_biao_targets(scan_desc, known_map))
    matched.update(_collect_quoted_in_zhong_targets(scan_desc, known_lower, headers_lower))
    if not matched and rename_map:
        matched.update(rename_map.keys())
    return matched


def _extract_bare_dest_token(seg: str, known_lower: set[str], headers_lower: set[str]) -> Optional[str]:
    bare = re.sub(r"(?:工作表|表中|表内|中|内|的?[A-Za-z]{1,3}\d+(?::[A-Za-z]{1,3}\d+)?).*$", "", re.sub(r"^(?:新?工作表|表)\s*[:：]?\s*", "", seg)).strip()
    return bare if (bare and not _is_excluded_sheet_token(bare, known_lower, headers_lower, check_headers=True)) else None


def _extract_dest_from_segment(
    seg: str, up_snap: dict, init_snap: Optional[dict], init_sheets: Optional[list[str]], known_map: dict[str, str], headers_lower: set[str]
) -> set[str]:
    known_lower = set(known_map.keys())
    found = set(extract_required_target_sheets(f"在{seg}", up_snap, init_snap, init_sheets))
    found.update(q.strip() for q in _DEST_QUOTED_RE.findall(seg) if not _is_excluded_sheet_token(q, known_lower, headers_lower, check_headers=True))
    found.update(s for s in known_map.values() if re.search(re.escape(s), seg, re.I))
    for bm in _DEST_BIAO_RE.finditer(seg):
        if resolved := _resolve_biao_stem(bm.group(1).strip(), known_map):
            found.add(resolved)
    if not found and (bare := _extract_bare_dest_token(seg, known_lower, headers_lower)):
        found.add(bare)
    return found


def extract_copy_destination_sheets(
    desc: str, up_snap: dict, init_snap: Optional[dict] = None, init_sheets: Optional[list[str]] = None
) -> tuple[bool, set[str]]:
    """仅从复制/粘贴/导入/移动/保存“到/至...”子句中提取目标工作表，返回 (是否含目标子句, 目标表集合)"""
    dest_segments = [m.group(1).strip() for m in _DEST_SHEET_CLAUSE_RE.finditer(desc or "") if m.group(1).strip()]
    if not dest_segments:
        return False, set()
    known_map = _build_known_sheet_map(up_snap, init_snap, init_sheets)
    headers_lower = _collect_known_headers(up_snap, init_snap)
    dests: set[str] = set()
    for seg in dest_segments:
        dests.update(_extract_dest_from_segment(seg, up_snap, init_snap, init_sheets, known_map, headers_lower))
    return True, dests


def has_scoped_af_action(up_snap: dict, init_snap: dict, target_sheets: set[str], rename_map: Optional[dict[str, str]] = None) -> bool:
    """按目标工作表范围判定是否新增自动筛选条件或隐藏行"""
    if not target_sheets:
        return up_snap.get("autofilter_criteria_count", 0) > int(init_snap.get("autofilter_criteria_count", 0)) or up_snap.get("hidden_row_count", 0) > int(init_snap.get("hidden_row_count", 0))
    matched = [s for s in (up_snap.get("sheet_names") or []) if sheet_in_targets(s, target_sheets)]
    if not matched or (up_snap.get("sheet_autofilter_criteria") is None and up_snap.get("sheet_hidden_rows") is None):
        return False
    return any(sheet_af_metrics_increased(s, resolve_baseline_sheet(s, up_snap, init_snap, rename_map), up_snap, init_snap) for s in matched)


def has_scoped_sheet_data_change(
    up_snap: dict, init_snap: dict, target_sheets: set[str], rename_map: Optional[dict[str, str]] = None, desc: str = ""
) -> bool:
    """判定目标工作表在真实数据区域内是否发生有效单元格数据变化（屏蔽重命名伪变化与离群垃圾格）"""
    matched = [s for s in (up_snap.get("sheet_names") or []) if sheet_in_targets(s, target_sheets)]
    if not matched:
        return False
    pairs = [(s, resolve_baseline_sheet(s, up_snap, init_snap, rename_map)) for s in matched]
    if "sheet_bounds" in init_snap or "cell_values" in up_snap:
        scope = extract_desc_cell_scope(desc) if desc else None
        return any(sheet_scoped_data_diffs(s, b, up_snap, init_snap, scope, desc) for s, b in pairs)
    up_ne, init_ne = up_snap.get("sheet_non_empty") or {}, init_snap.get("sheet_non_empty") or {}
    return any(int(up_ne.get(s, 0)) != int(init_ne.get(b, 0)) for s, b in pairs)


def sheet_sort_state_increased(s_name: str, base_s: str, up_snap: dict, init_snap: dict, target_sheets: set[str]) -> bool:
    up_ss = up_snap.get("sheet_sort_states")
    if up_ss is not None:
        return int(up_ss.get(s_name, 0)) > int((init_snap.get("sheet_sort_states") or {}).get(base_s, 0))
    return not target_sheets and up_snap["sort_state_count"] > int(init_snap.get("sort_state_count", 0))


def _sheet_rows_as_signatures(sheet: str, cells: dict[str, str], box: Optional[tuple[int, int, int, int]] = None) -> list[RowSignature]:
    by_row: dict[int, list[tuple[int, str]]] = {}
    for coord, raw_v in sheet_prefix_map(cells, sheet).items():
        if not raw_v or not (rc := parse_coord_rc(coord)):
            continue
        row, col = rc
        if box and not (box[0] <= col <= box[1] and box[2] <= row <= box[3]):
            continue
        if raw_v.strip().startswith("=") and (ev := evaluate_excel_formula(raw_v, sheet, cells)) is not None:
            raw_v = str(ev)
        by_row.setdefault(row, []).append((col, raw_v))
    return [row_signature(cells) for cells in by_row.values()]


def _parse_copy_source_box(desc: str) -> Optional[tuple[int, int, int, int]]:
    m = re.search(r"(?<![A-Z0-9])([A-Z]{1,2})(\d{1,3}):([A-Z]{1,2})(\d{1,3})(?![A-Z0-9])", (desc or "").upper())
    if not m:
        return None
    lo_c, hi_c = sorted((col_letters_to_num(m.group(1)), col_letters_to_num(m.group(3))))
    lo_r, hi_r = sorted((int(m.group(2)), int(m.group(4))))
    return lo_c, hi_c, lo_r, hi_r


def _table_rows_as_signatures(tbl: dict) -> list[RowSignature]:
    raw_rows = ([tbl["headers"]] if tbl.get("headers") else []) + (tbl.get("data_rows") or []) + (tbl.get("hidden_data_rows") or [])
    return [row_signature(enumerate(row, 1)) for row in raw_rows]


def _pick_copy_source_rows(desc: str, dest_sheet: str, init_snap: dict, src_cells: dict[str, str]) -> tuple[list[RowSignature], int]:
    box = _parse_copy_source_box(desc)
    other_sheets = sorted({s for k in src_cells if "!" in k and (s := k.split("!", 1)[0]).lower() != dest_sheet.lower()})
    best_rows: list[RowSignature] = []
    best_cnt = 0
    for sh in other_sheets:
        rows = _sheet_rows_as_signatures(sh, src_cells, box) if box is not None else _table_rows_as_signatures((init_snap.get("tables") or {}).get(sh) or {})
        cnt = sum(map(len, rows))
        if cnt > best_cnt:
            best_rows, best_cnt = rows, cnt
    return best_rows, best_cnt


def _source_sheet_intact(s_name: str, up_snap: dict, init_snap: dict) -> bool:
    init_ne, up_ne = init_snap.get("sheet_non_empty") or {}, up_snap.get("sheet_non_empty") or {}
    init_sources = [(sh, int(cnt)) for sh, cnt in init_ne.items() if sh.lower() != s_name.lower() and int(cnt) > 0]
    return (not init_sources) or any(sh in up_ne and int(up_ne.get(sh, 0)) >= max(1, cnt // 2) for sh, cnt in init_sources)


def _other_sheet_values(cells: dict[str, str], prefix: str) -> set[str]:
    return {v for k, v in cells.items() if v and not k.startswith(prefix)}


def _copy_overlap_ok(s_name: str, delta_cnt: int, min_cnt: int, up_snap: dict, init_snap: dict) -> bool:
    if delta_cnt < min_cnt or up_snap["non_empty_cells"] < int(init_snap.get("non_empty_cells", 0)) + min_cnt:
        return False
    up_cells, init_cells = up_snap.get("cell_values") or {}, init_snap.get("cell_values") or {}
    prefix = f"{s_name}!"
    added_vals = {v for k, v in up_cells.items() if v and k.startswith(prefix) and init_cells.get(k) != v}
    init_others = _other_sheet_values(init_cells or up_cells, prefix)
    if not init_others:
        return True
    min_ov = 1 if (min_cnt == 1 or len(init_others) < 2) else 2
    return len(added_vals & init_others) >= min_ov and len(added_vals & _other_sheet_values(up_cells, prefix)) >= min_ov


def _copy_content_is_genuine(desc: str, s_name: str, delta_cnt: int, up_snap: dict, init_snap: dict) -> bool:
    if not _source_sheet_intact(s_name, up_snap, init_snap):
        return False
    up_cells, init_cells = up_snap.get("cell_values") or {}, init_snap.get("cell_values") or {}
    if not up_cells:
        return delta_cnt >= 2 and up_snap["non_empty_cells"] >= int(init_snap.get("non_empty_cells", 0)) + 2
    if any(k in (desc or "") for k in ("筛选结果", "筛选后", "筛选出来", "筛选出")):
        return _copy_overlap_ok(s_name, delta_cnt, 2, up_snap, init_snap)
    src_rows, src_cnt = _pick_copy_source_rows(desc, s_name, init_snap, init_cells or up_cells)
    if src_cnt <= 0:
        return _copy_overlap_ok(s_name, delta_cnt, 2, up_snap, init_snap)
    return _copy_overlap_ok(s_name, delta_cnt, src_cnt, up_snap, init_snap) and rows_include_all(src_rows, _sheet_rows_as_signatures(s_name, up_cells))


def check_excel_copy_strict(
    desc: str, up_snap: dict, init_snap: dict, init_sheets: Optional[list[str]], target_sheets: set[str], quoted_terms: list[str]
) -> str:
    has_dest_clause, dest_sheets = extract_copy_destination_sheets(desc, up_snap, init_snap, init_sheets)
    candidates = {c.lower() for c in (dest_sheets if has_dest_clause else (quoted_terms + list(target_sheets))) if c}
    init_ne = init_snap.get("sheet_non_empty") or {}
    for s_name, up_cnt in (up_snap.get("sheet_non_empty") or {}).items():
        delta_cnt = up_cnt - int(init_ne.get(s_name, 0))
        if s_name.lower() in candidates and delta_cnt > 0 and _copy_content_is_genuine(desc, s_name, delta_cnt, up_snap, init_snap):
            return f"已核验数据复制到目标工作表“{s_name}”"
    return ""


def _has_changed_matching_cell(up_snap: dict, init_snap: dict, target_sheets: set[str], rename_map: dict[str, str], pred: Any) -> bool:
    init_cells = init_snap.get("cell_values") or {}
    for k, v in (up_snap.get("cell_values") or {}).items():
        if "!" not in k:
            continue
        s_name, coord = k.split("!", 1)
        if sheet_in_targets(s_name, target_sheets) and pred(v):
            if not init_cells or init_cells.get(f"{resolve_baseline_sheet(s_name, up_snap, init_snap, rename_map)}!{coord}") != v:
                return True
    return False


def check_autofill_sequence_strict(
    desc: str, up_snap: dict, init_snap: dict, deltas: dict, target_sheets: set[str], rename_map: dict[str, str]
) -> bool:
    if ("自动填充" not in desc and "填充序号" not in desc) or not has_scoped_sheet_data_change(up_snap, init_snap, target_sheets, rename_map):
        return False
    return _has_changed_matching_cell(up_snap, init_snap, target_sheets, rename_map, lambda v: bool(re.fullmatch(r"0*1|0*2|0*3", v)))


def check_subtotal_filter_strict(
    up_snap: dict, init_snap: dict, deltas: dict, target_sheets: set[str], rename_map: dict[str, str]
) -> str:
    if any("SUBTOTAL(" in f and sheet_in_targets(f.split("!", 1)[0], target_sheets) for f in deltas["added_formulas"]):
        return "已核验分类汇总公式与汇总行生成"
    matched = [s for s in (up_snap.get("sheet_names") or []) if sheet_in_targets(s, target_sheets)]
    if not matched:
        return ""
    up_ne, init_ne = up_snap.get("sheet_non_empty") or {}, init_snap.get("sheet_non_empty") or {}
    ne_inc = (
        any(int(up_ne.get(s, 0)) > int(init_ne.get(resolve_baseline_sheet(s, up_snap, init_snap, rename_map), 0)) for s in matched)
        if target_sheets else up_snap["non_empty_cells"] > int(init_snap.get("non_empty_cells", 0))
    )
    has_lbl = _has_changed_matching_cell(up_snap, init_snap, target_sheets, rename_map, lambda v: any(t in str(v) for t in ("汇总", "总计", "平均", "计数")))
    return "已核验分类汇总公式与汇总行生成" if (ne_inc and has_lbl) else ""


def check_generic_filter_action_strict(
    up_snap: dict, init_snap: dict, target_sheets: set[str], has_af_action: bool, rename_map: dict[str, str]
) -> str:
    if target_sheets and not any(sheet_in_targets(s, target_sheets) for s in (up_snap.get("sheet_names") or [])):
        return ""
    if has_af_action:
        return "已核验工作表自动筛选条件与隐藏行设置"
    init_af = {r.split("!", 1)[0]: r.split("!", 1)[1] for r in (init_snap.get("autofilter_refs") or []) if "!" in r}
    new_af = [
        r for r in (up_snap.get("autofilter_refs") or [])
        if "!" in r and sheet_in_targets(r.split("!", 1)[0], target_sheets)
        and init_af.get(resolve_baseline_sheet(r.split("!", 1)[0], up_snap, init_snap, rename_map)) != r.split("!", 1)[1]
    ]
    return f"已核验工作表启用自动筛选（{new_af[0]}）" if new_af else ""


def desc_allows_compound_arithmetic(desc: str) -> bool:
    return bool(re.search(r"\([^()]*=[^()]*\)", desc or "")) or any(k in (desc or "") for k in _ARITHMETIC_DESC_CUES)


def _unwrap_outer_round(expr: str) -> tuple[str, Optional[int]]:
    m = _OUTER_ROUND_RE.fullmatch(expr.strip())
    return (m.group(1).strip(), int(m.group(2))) if m else (expr.strip(), None)


def is_clean_aggregate_expr(pf: dict, desc: str, req_fns: list[str], allowed_tokens: set[str]) -> bool:
    if desc_allows_compound_arithmetic(desc):
        return True
    cleaned = strip_same_sheet_prefixes(pf["expr"].strip().lstrip("=").strip().upper(), pf["sheet"])
    if cleaned is None:
        return False
    inner, _ = _unwrap_outer_round(cleaned.replace("$", ""))
    if not _AGG_FN_NAMES_RE.search(inner) or _CLEAN_AGG_CALL_RE.fullmatch(inner):
        return True
    return ("AVERAGE" in allowed_tokens) and ("AVERAGE" not in req_fns) and bool(_CLEAN_SUM_DIV_RE.fullmatch(inner))


def _infer_exact_aggregate_op(req_fns: list[str], allowed_tokens: set[str]) -> Optional[str]:
    core = ("MAX", "MIN", "AVERAGE", "SUM", "COUNT")
    req_core = [fn for fn in req_fns if fn in core]
    if len(req_core) == 1:
        return req_core[0]
    if req_fns:
        return None
    tok_core = [fn for fn in core if fn in allowed_tokens]
    return tok_core[0] if len(tok_core) == 1 else None


def _compute_expected_cells_agg(op: str, sheet: str, cells: set[tuple[int, int]], cell_values: dict[str, str]) -> Optional[float]:
    nums: list[float] = []
    for rr, cc in sorted(cells):
        raw = cell_values.get(f"{sheet}!{idx_to_col(cc)}{rr}")
        if raw is None or not (s := str(raw).strip()):
            continue
        val = evaluate_excel_formula(s, sheet, cell_values) if s.startswith("=") else to_float_opt(s)
        if val is not None:
            nums.append(val)
    return apply_aggregate_op(op, nums)


def _cached_value_consistent(pf: dict, computed: Optional[float], expected_val: Optional[float], tol: float, up_snap: dict) -> bool:
    cached_raw = (up_snap.get("cached_values") or {}).get(f"{pf['sheet']}!{pf['coord']}")
    if cached_raw is None:
        return True
    if isinstance(cached_raw, str) and cached_raw.strip().startswith("#"):
        return False
    cached_num = to_float_opt(cached_raw)
    if cached_num is None:
        return True
    if expected_val is not None and abs(cached_num - expected_val) > tol:
        return False
    return computed is None or abs(cached_num - computed) <= tol


def verify_formula_value(
    pf: dict, desc: str, req_fns: list[str], allowed_tokens: set[str], up_snap: dict, expected_cells: Optional[set[tuple[int, int]]]
) -> bool:
    if not is_clean_aggregate_expr(pf, desc, req_fns, allowed_tokens):
        return False
    cell_values: dict[str, str] = up_snap.get("cell_values") or {}
    cleaned = strip_same_sheet_prefixes(pf["expr"].strip().lstrip("=").strip().upper(), pf["sheet"]) or ""
    _, round_d = _unwrap_outer_round(cleaned.replace("$", ""))
    tol = (0.5 * (10 ** (-max(round_d, 0))) + 1e-5) if round_d is not None else 1e-4
    computed = evaluate_excel_formula(pf["expr"], pf["sheet"], cell_values, frozenset({pf["coord"]}))
    op = _infer_exact_aggregate_op(req_fns, allowed_tokens)
    expected_val = _compute_expected_cells_agg(op, pf["sheet"], expected_cells, cell_values) if (op and expected_cells) else None
    if not _cached_value_consistent(pf, computed, expected_val, tol, up_snap):
        return False
    if expected_val is not None:
        return computed is not None and abs(computed - expected_val) <= tol
    return (computed is not None) if _AGG_FN_NAMES_RE.search(cleaned) else True


def table_row_count(tbl: dict) -> int:
    return len(tbl.get("data_rows") or []) + len(tbl.get("hidden_data_rows") or [])


def resolve_table_row_bounds(sheet: str, up_snap: dict, init_snap: dict, *, prefer_up: bool = False) -> Optional[tuple[list[str], int, int]]:
    tbl = (up_snap.get("tables") or {}).get(sheet)
    if not tbl or int(tbl.get("header_row") or 0) <= 0:
        return None
    header_row = int(tbl["header_row"])
    up_n, init_n = table_row_count(tbl), table_row_count((init_snap.get("tables") or {}).get(sheet) or {})
    n_rows = (up_n or init_n) if prefer_up else (init_n or up_n)
    return (tbl.get("headers") or [], header_row + 1, header_row + n_rows) if n_rows > 0 else None


def _col_has_numeric_data(sheet: str, col_idx: int, first_r: int, last_r: int, cells: dict[str, str]) -> bool:
    col_let = idx_to_col(col_idx)
    return any(to_float_opt(cells.get(f"{sheet}!{col_let}{rr}")) is not None for rr in range(first_r, last_r + 1))


def _is_summary_data_header(hdr: Any) -> bool:
    txt = str(hdr or "")
    return not any(tok in txt for tok in _NON_SUMMARY_NUMERIC_HDRS)


def _pick_summary_source(sheet: str, base_s: str, up_snap: dict, init_snap: dict) -> tuple[str, dict, dict]:
    init_tbl = (init_snap.get("tables") or {}).get(base_s) or {}
    if int(init_tbl.get("header_row") or 0) > 0 and table_row_count(init_tbl) > 0:
        return base_s, init_tbl, init_snap.get("cell_values") or {}
    return sheet, (up_snap.get("tables") or {}).get(sheet) or {}, up_snap.get("cell_values") or {}


def _expected_summary_numeric_cols(sheet: str, base_s: str, up_snap: dict, init_snap: dict) -> set[int]:
    src_sheet, tbl, cells = _pick_summary_source(sheet, base_s, up_snap, init_snap)
    headers = tbl.get("headers") or []
    first_r, last_r = int(tbl.get("first_data_row") or 0), int(tbl.get("last_data_row") or 0)
    if not headers or first_r <= 0 or last_r < first_r:
        return set()
    return {idx for idx, hdr in enumerate(headers, start=1) if _is_summary_data_header(hdr) and _col_has_numeric_data(src_sheet, idx, first_r, last_r, cells)}


def _dest_ranges_covered(hits: list[dict], targets: dict, init_pos: set[tuple[int, int]]) -> bool:
    hit_pos = {(pf["row"], pf["col"]) for pf in hits}
    for c1, c2, r1, r2 in targets.get("ranges") or []:
        req = {(rr, cc) for rr in range(r1, r2 + 1) for cc in range(c1, c2 + 1)} - init_pos
        if req and not req.issubset(hit_pos):
            return False
    exp_cells = targets.get("explicit_cells") or set()
    if len(exp_cells) < 2:
        return True
    init_coords = {f"{idx_to_col(c)}{r}" for r, c in init_pos}
    return (exp_cells - init_coords).issubset({pf["coord"] for pf in hits})


def _per_col_coverage_ok(
    sheet: str, base_s: str, hits: list[dict], desc: str, targets: dict, init_pos: set[tuple[int, int]], up_snap: dict, init_snap: dict
) -> bool:
    ref_rows = targets.get("ref_rows") or set()
    if not ref_rows and not any(k in desc for k in _PER_COL_SUMMARY_CUES):
        return True
    exp_cols = _expected_summary_numeric_cols(sheet, base_s, up_snap, init_snap)
    if not exp_cols:
        return True
    by_row: dict[int, set[int]] = {}
    for rr, cc in [(pf["row"], pf["col"]) for pf in hits] + list(init_pos):
        by_row.setdefault(rr, set()).add(cc)
    if ref_rows:
        return all(exp_cols.issubset(by_row.get(rr, set())) for rr in ref_rows)
    tbl = resolve_table_row_bounds(sheet, up_snap, init_snap)
    min_r = (tbl[2] + 1) if tbl else 1
    return any(rr >= min_r and exp_cols.issubset(cols) for rr, cols in by_row.items())


def _per_row_coverage_ok(
    sheet: str, hits: list[dict], desc: str, targets: dict, init_pos: set[tuple[int, int]], up_snap: dict, init_snap: dict
) -> bool:
    ref_cols = targets.get("ref_cols") or set()
    if not ref_cols and not any(k in desc for k in _PER_ROW_DISTRIBUTIVE_CUES):
        return True
    tbl = resolve_table_row_bounds(sheet, up_snap, init_snap, prefer_up=True)
    if tbl is None:
        return True
    req_rows = set(range(tbl[1], tbl[2] + 1))
    if ref_cols:
        by_col: dict[int, set[int]] = {}
        for rr, cc in [(pf["row"], pf["col"]) for pf in hits] + list(init_pos):
            by_col.setdefault(cc, set()).add(rr)
        return all(req_rows.issubset(by_col.get(cc, set())) for cc in ref_cols)
    hit_cols = {pf["col"] for pf in hits}
    return req_rows.issubset({pf["row"] for pf in hits} | {rr for rr, cc in init_pos if cc in hit_cols})


def select_covered_formula_hits(
    valid_hits: list[dict], desc: str, targets: dict, retained_pos_by_sheet: dict[str, set[tuple[int, int]]], up_snap: dict, init_snap: dict, rename_map: dict[str, str]
) -> list[dict]:
    by_sheet: dict[str, list[dict]] = {}
    for pf in valid_hits:
        by_sheet.setdefault(pf["sheet"], []).append(pf)
    for sheet, hits in by_sheet.items():
        base_s = resolve_baseline_sheet(sheet, up_snap, init_snap, rename_map)
        retained_pos = retained_pos_by_sheet.get(sheet, set())
        if _dest_ranges_covered(hits, targets, retained_pos) and _per_col_coverage_ok(sheet, base_s, hits, desc, targets, retained_pos, up_snap, init_snap) and _per_row_coverage_ok(sheet, hits, desc, targets, retained_pos, up_snap, init_snap):
            return hits
    return []


__all__ = [
    "align_signature", "apply_aggregate_op", "cell_style_signature", "check_autofill_sequence_strict",
    "check_excel_copy_strict", "check_generic_filter_action_strict", "check_subtotal_filter_strict",
    "color_signature", "desc_allows_compound_arithmetic", "evaluate_excel_formula",
    "extract_copy_destination_sheets", "extract_desc_cell_scope", "extract_rename_sheet_map",
    "extract_required_target_sheets", "fill_signature", "font_signature", "has_cell_border",
    "has_scoped_af_action", "has_scoped_sheet_data_change", "is_cell_in_work_area",
    "is_clean_aggregate_expr", "is_custom_font", "is_custom_font_color", "normalize_cell_token",
    "resolve_baseline_sheet", "resolve_table_row_bounds", "row_signature", "rows_include_all",
    "scoped_format_view", "select_covered_formula_hits", "sheet_in_targets",
    "sheet_sort_state_increased", "strip_same_sheet_prefixes", "table_row_count",
    "trim_row_trailing_empty", "verify_formula_value",
]
