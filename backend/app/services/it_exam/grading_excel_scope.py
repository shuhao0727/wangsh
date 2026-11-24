"""信息技术会考 Excel 作用域、样式签名、行完整性与安全公式求值辅助"""

import math
import re
from typing import Any, Iterable, Optional

_DEFAULT_FONT_NAMES = frozenset({"calibri", "arial", "宋体", "simsun", "等线", "dengxian", "微软雅黑", "microsoft yahei"})
_SHEET_PREFIX_RE = re.compile(
    r"""(?:'(?P<qsheet>(?:[^']|'')+)'|(?P<usheet>[^(),;+\-*/=<>!&^'"\s:]+(?::[^(),;+\-*/=<>!&^'"\s:]+)?))!"""
)
_FORMULA_TOKEN_RE = re.compile(
    r"\s*(?:(?P<RANGE>[A-Z]{1,3}\d+:[A-Z]{1,3}\d+)"
    r"|(?P<FUNC>[A-Z][A-Z0-9_.]*(?=\())"
    r"|(?P<CELL>[A-Z]{1,3}\d+)"
    r"|(?P<NUM>\d+(?:\.\d+)?%?)"
    r"|(?P<OP>[+\-*/^])"
    r"|(?P<LPAREN>\()"
    r"|(?P<RPAREN>\))"
    r"|(?P<COMMA>,))"
)
_SUBTOTAL_MAP = {1: "AVERAGE", 101: "AVERAGE", 2: "COUNT", 102: "COUNT", 4: "MAX", 104: "MAX", 5: "MIN", 105: "MIN", 9: "SUM", 109: "SUM"}


def col_letters_to_num(letters: str) -> int:
    idx = 0
    for ch in letters.upper():
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return idx


def idx_to_col(idx: int) -> str:
    out: list[str] = []
    n = idx
    while n > 0:
        n, rem = divmod(n - 1, 26)
        out.append(chr(ord("A") + rem))
    return "".join(reversed(out))


def parse_coord_rc(coord: str) -> Optional[tuple[int, int]]:
    m = re.fullmatch(r"([A-Z]{1,3})(\d+)", coord.strip().upper())
    return (int(m.group(2)), col_letters_to_num(m.group(1))) if m else None


def to_float_opt(val: Any) -> Optional[float]:
    if isinstance(val, bool) or val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val) if math.isfinite(float(val)) else None
    s = str(val).strip().replace(",", "")
    if not s:
        return None
    pct = s.endswith("%")
    raw = s[:-1].strip() if pct else s
    if not raw:
        return None
    try:
        num = float(raw)
    except ValueError:
        return None
    return (num / 100.0 if pct else num) if math.isfinite(num) else None


def normalize_cell_token(val: Any) -> str:
    if val is None:
        return ""
    s = str(val).strip()
    if not s:
        return ""
    num = to_float_opt(s)
    if num is not None and not s.endswith("%") and not re.fullmatch(r"0\d+", s):
        return str(int(round(num))) if abs(num - round(num)) < 1e-9 else f"{num:.6g}"
    return s


def trim_row_trailing_empty(row: list[Any]) -> list[Any]:
    end = len(row)
    while end > 0 and (row[end - 1] is None or str(row[end - 1]).strip() == ""):
        end -= 1
    return row[:end]


RowSignature = frozenset[tuple[int, str]]


def row_signature(cells: Iterable[tuple[int, Any]]) -> RowSignature:
    return frozenset((col, token) for col, value in cells if (token := normalize_cell_token(value)))


def _find_matching_dst_row(src: RowSignature, dst_rows: list[RowSignature], used: set[int]) -> Optional[int]:
    for idx, dst in enumerate(dst_rows):
        if idx not in used and src == dst:
            return idx
    for idx, dst in enumerate(dst_rows):
        if idx not in used and src.issubset(dst):
            return idx
    return None


def rows_include_all(src_rows: list[RowSignature], dst_rows: list[RowSignature]) -> bool:
    """逐条匹配保留字段位置及重复次数；允许重排行和附加列。"""
    non_empty = sorted(filter(None, src_rows), key=len, reverse=True)
    used: set[int] = set()
    for src in non_empty:
        hit = _find_matching_dst_row(src, dst_rows, used)
        if hit is None:
            return False
        used.add(hit)
    return True


def sheet_in_targets(s_name: str, target_sheets: set[str]) -> bool:
    if not target_sheets:
        return True
    norm = s_name.strip().lower()
    return any(norm == t.strip().lower() for t in target_sheets)


def resolve_baseline_sheet(
    s_name: str, up_snap: dict, init_snap: dict, rename_map: Optional[dict[str, str]] = None
) -> str:
    """将已重命名工作表映射到其在初始快照中的原表名，避免仅改名产生虚假增量"""
    init_names = list(init_snap.get("sheet_names") or [])
    if s_name in init_names:
        return s_name
    for dst, src in (rename_map or {}).items():
        if dst.strip().lower() == s_name.strip().lower() and src in init_names:
            return src
    up_names = list(up_snap.get("sheet_names") or [])
    removed = [s for s in init_names if s not in up_names]
    added = [s for s in up_names if s not in init_names]
    return removed[0] if (len(removed) == 1 and len(added) == 1 and added[0] == s_name) else s_name


def sheet_af_metrics_increased(s: str, base_s: str, up_snap: dict, init_snap: dict) -> bool:
    up_crit, init_crit = up_snap.get("sheet_autofilter_criteria") or {}, init_snap.get("sheet_autofilter_criteria") or {}
    if int(up_crit.get(s, 0)) > int(init_crit.get(base_s, 0)):
        return True
    up_hid, init_hid = up_snap.get("sheet_hidden_rows") or {}, init_snap.get("sheet_hidden_rows") or {}
    return int(up_hid.get(s, 0)) > int(init_hid.get(base_s, 0))


def color_signature(color: Any) -> str:
    ctype = getattr(color, "type", None) if color is not None else None
    if ctype == "rgb":
        rgb = str(getattr(color, "rgb", "") or "").upper()
        return "" if (not rgb or rgb == "00000000") else f"rgb:{rgb}"
    if ctype == "theme":
        theme = getattr(color, "theme", None)
        return f"theme:{theme}:{round(float(getattr(color, 'tint', 0.0) or 0.0), 3)}" if isinstance(theme, int) else ""
    if ctype == "indexed":
        idx = getattr(color, "indexed", None)
        return f"idx:{idx}" if isinstance(idx, int) and idx not in (64, 65) else ""
    return ""


def is_custom_font_color(color: Any) -> bool:
    sig = color_signature(color)
    return bool(sig) and sig not in ("rgb:FF000000", "rgb:000000", "theme:0:0.0", "theme:1:0.0", "idx:0", "idx:8", "idx:63")


def font_signature(font: Any) -> str:
    if not font:
        return ""
    name = str(getattr(font, "name", "") or "").strip().lower()
    size = f"{float(font.size):.1f}" if getattr(font, "size", None) else ""
    und = str(getattr(font, "underline", "") or "").strip().lower()
    und_s = "" if und in ("none", "false") else und
    return f"{name}|{size}|{int(bool(font.bold))}|{int(bool(font.italic))}|{und_s}|{color_signature(getattr(font, 'color', None))}"


def fill_signature(fill: Any) -> str:
    ft = str(getattr(fill, "fill_type", "") or "").strip().lower() if fill else ""
    if not ft or ft == "none":
        return ""
    fg = color_signature(getattr(fill, "fgColor", None)) or color_signature(getattr(fill, "start_color", None))
    bg = color_signature(getattr(fill, "bgColor", None)) or color_signature(getattr(fill, "end_color", None))
    return f"{ft}|{fg}|{bg}"


def align_signature(align: Any) -> str:
    if not align:
        return "||0"
    h = str(getattr(align, "horizontal", "") or "").strip().lower()
    v = str(getattr(align, "vertical", "") or "").strip().lower()
    return f"{h}|{v}|{int(bool(getattr(align, 'wrap_text', False)))}"


def cell_style_signature(cell: Any) -> list[str]:
    bdr = getattr(cell, "border", None)
    b_s = "|".join(str(getattr(getattr(bdr, side, None), "style", "") or "").strip().lower() if bdr else "" for side in ("left", "right", "top", "bottom"))
    nf = str(getattr(cell, "number_format", "") or "").strip()
    return [font_signature(getattr(cell, "font", None)), fill_signature(getattr(cell, "fill", None)), align_signature(getattr(cell, "alignment", None)), b_s, "" if nf in ("", "General", "@") else nf]


def is_custom_font(font: Any) -> bool:
    if not font:
        return False
    if font.bold or font.italic or font.underline or (font.size and font.size > 12) or is_custom_font_color(getattr(font, "color", None)):
        return True
    name = str(getattr(font, "name", "") or "").strip().lower()
    return bool(name) and name not in _DEFAULT_FONT_NAMES


def has_cell_border(border: Any) -> bool:
    return bool(border) and any(getattr(border, s, None) and getattr(getattr(border, s), "style", None) for s in ("left", "right", "top", "bottom"))


def extract_desc_cell_scope(desc: str) -> dict:
    """提取步骤描述中显式指定的区域、单元格、行号与列号"""
    up_d = (desc or "").upper()
    ranges: list[tuple[int, int, int, int]] = []
    for m in re.finditer(r"(?<![A-Z0-9])([A-Z]{1,2})(\d{1,3})\s*(?::|至|到|-)\s*([A-Z]{1,2})(\d{1,3})(?![A-Z0-9])", up_d):
        c1, r1, c2, r2 = col_letters_to_num(m.group(1)), int(m.group(2)), col_letters_to_num(m.group(3)), int(m.group(4))
        ranges.append((min(c1, c2), max(c1, c2), min(r1, r2), max(r1, r2)))
    masked = re.sub(r"(?<![A-Z0-9])[A-Z]{1,2}\d{1,3}\s*(?::|至|到|-)\s*[A-Z]{1,2}\d{1,3}(?![A-Z0-9])", " ", up_d)
    cells = {f"{m.group(1)}{m.group(2)}" for m in re.finditer(r"(?<![A-Z0-9])([A-Z]{1,2})(\d{1,3})(?![A-Z0-9]|\.\d)", masked) if col_letters_to_num(m.group(1)) <= 52}
    cols = {col_letters_to_num(m.group(1)) for m in re.finditer(r"(?<![A-Z])([A-Z]{1,2})\s*列", up_d)}
    rows = {int(m.group(1)) for m in re.finditer(r"第\s*(\d{1,3})\s*行", desc or "")}
    if any(k in (desc or "") for k in ("第一行", "第1行")):
        rows.add(1)
    is_whole_table = any(k in (desc or "") for k in ("所有数据", "表格数据", "所有单元格", "全部数据", "所有内容", "所有行", "表中所有"))
    return {"ranges": ranges, "cells": cells, "cols": cols, "rows": rows, "is_whole_table": is_whole_table}


def coord_in_desc_scope(coord: str, r: int, c: int, scope: Optional[dict]) -> bool:
    if not scope:
        return False
    if coord in scope["cells"] or c in scope["cols"] or r in scope["rows"]:
        return True
    return any(c1 <= c <= c2 and r1 <= r <= r2 for c1, c2, r1, r2 in scope["ranges"])


def _cell_within_table_area(r: int, c: int, tbl: dict) -> bool:
    hdr_r = int(tbl.get("header_row") or 0)
    if hdr_r <= 0:
        return False
    n_rows = len(tbl.get("data_rows") or []) + len(tbl.get("hidden_data_rows") or [])
    last_r = max(int(tbl.get("last_data_row") or 0), hdr_r + n_rows)
    return 1 <= r <= last_r + 2 and 1 <= c <= max(len(tbl.get("headers") or []), 1) + 2


def _has_origin_data_cluster(s: str, up_snap: dict) -> bool:
    prefix = f"{s}!"
    near = 0
    for k, v in (up_snap.get("cell_values") or {}).items():
        if k.startswith(prefix) and v and (rc := parse_coord_rc(k[len(prefix) :])) and rc[0] <= 30 and rc[1] <= 15:
            near += 1
    return near >= 2


def _in_explicit_cell_or_range(coord: str, r: int, c: int, scope: Optional[dict]) -> bool:
    if not scope:
        return False
    return coord in scope["cells"] or any(c1 <= c <= c2 and r1 <= r <= r2 for c1, c2, r1, r2 in scope["ranges"])


def _within_bounded_area(r: int, c: int, max_r: int, max_c: int, scope: Optional[dict]) -> bool:
    row_ok = (1 <= r <= max_r) or bool(scope and r in scope["rows"])
    col_ok = (1 <= c <= max_c) or bool(scope and c in scope["cols"])
    return row_ok and col_ok


def _sheet_table_header_width(snap: dict, sheet: str) -> int:
    tbl = (snap.get("tables") or {}).get(sheet) or {}
    return len(tbl.get("headers") or [])


def _cell_in_known_tables(s: str, base_s: str, r: int, c: int, up_snap: dict, init_snap: dict) -> Optional[bool]:
    for tbl in ((init_snap.get("tables") or {}).get(base_s) or {}, (up_snap.get("tables") or {}).get(s) or {}):
        if int(tbl.get("header_row") or 0) > 0:
            return _cell_within_table_area(r, c, tbl)
    return None


def is_cell_in_work_area(
    s: str, base_s: str, coord: str, r: int, c: int, up_snap: dict, init_snap: dict, scope: Optional[dict] = None
) -> bool:
    """判定单元格是否位于真实表格/数据有效区域（拦截 Y99/Z99/H20/H50/AA100 等离群垃圾格）"""
    if _in_explicit_cell_or_range(coord, r, c, scope):
        return True
    init_b = (init_snap.get("sheet_bounds") or {}).get(base_s)
    if init_b and init_b[1] > 0:
        return _within_bounded_area(r, c, init_b[1] + 2, max(init_b[3], _sheet_table_header_width(up_snap, s)), scope)
    tbl_ok = _cell_in_known_tables(s, base_s, r, c, up_snap, init_snap)
    if tbl_ok is not None:
        return tbl_ok
    return _has_origin_data_cluster(s, up_snap) and 1 <= r <= 30 and 1 <= c <= 15


def sheet_prefix_map(mapping: dict[str, Any], sheet: str) -> dict[str, Any]:
    prefix = f"{sheet}!"
    return {k[len(prefix) :]: v for k, v in mapping.items() if k.startswith(prefix)}


def _diffs_match_desc_tokens(diffs: list[tuple[str, str]], desc: str, up_snap: dict, init_snap: dict) -> bool:
    skip = {n.lower() for n in (up_snap.get("sheet_names") or []) + (init_snap.get("sheet_names") or [])}
    tokens: list[str] = []
    for q in re.findall(r'[“"]([^”"]+)[”"]', desc or ""):
        qs = q.strip()
        if qs and qs.lower() not in skip:
            tokens.extend([p.strip() for p in re.split(r"[、,，;；]+", qs) if p.strip()] or [qs])
    return (not tokens) or any(tok in " ".join(v for _, v in diffs) for tok in tokens)


def _is_narrow_scope(scope: Optional[dict]) -> bool:
    return bool(scope and (not scope["is_whole_table"]) and any(scope[k] for k in ("cells", "rows", "ranges")))


def sheet_scoped_data_diffs(
    s: str, base_s: str, up_snap: dict, init_snap: dict, scope: Optional[dict], desc: str
) -> list[tuple[str, str]]:
    up_map, init_map = sheet_prefix_map(up_snap.get("cell_values") or {}, s), sheet_prefix_map(init_snap.get("cell_values") or {}, base_s)
    has_narrow = _is_narrow_scope(scope)
    diffs: list[tuple[str, str]] = []
    for coord in set(up_map) | set(init_map):
        if up_map.get(coord) != init_map.get(coord) and _coord_in_style_scope(s, base_s, coord, up_snap, init_snap, scope or {"cells": set(), "cols": set(), "rows": set(), "ranges": []}, has_narrow):
            diffs.append((coord, str(up_map.get(coord) or "")))
    return diffs if (not diffs or not has_narrow or _diffs_match_desc_tokens(diffs, desc, up_snap, init_snap)) else []


def _sheet_stat_inc(up_st: dict, init_st: dict, pairs: list[tuple[str, str]], key: str) -> bool:
    return any(int((up_st.get(s) or {}).get(key, 0)) > int((init_st.get(b) or {}).get(key, 0)) for s, b in pairs)


def _sheet_heights_map(snap: dict, sheet: str) -> dict[int, float]:
    prefix = f"{sheet}:"
    return {int(k[len(prefix) :]): float(v) for k, v in (snap.get("custom_row_heights") or {}).items() if k.startswith(prefix) and k[len(prefix) :].isdigit()}


def _pair_has_work_formula(s: str, b: str, up_snap: dict, init_snap: dict, deltas: dict) -> bool:
    prefix = f"{s}!"
    for entry in deltas.get("added_formulas") or []:
        if not entry.startswith(prefix) or ":" not in entry:
            continue
        coord = entry[len(prefix) :].split(":", 1)[0].strip().upper()
        if (rc := parse_coord_rc(coord)) and is_cell_in_work_area(s, b, coord, rc[0], rc[1], up_snap, init_snap):
            return True
    return False


def _pair_rows_reordered(s: str, b: str, up_snap: dict, init_snap: dict) -> bool:
    up_r = [trim_row_trailing_empty(r) for r in (((up_snap.get("tables") or {}).get(s) or {}).get("data_rows") or [])]
    init_r = [trim_row_trailing_empty(r) for r in (((init_snap.get("tables") or {}).get(b) or {}).get("data_rows") or [])]
    return bool(init_r) and len(up_r) == len(init_r) and up_r != init_r


def _pair_has_genuine_work(s: str, b: str, up_snap: dict, init_snap: dict, deltas: dict) -> bool:
    if _pair_has_work_formula(s, b, up_snap, init_snap, deltas) or sheet_af_metrics_increased(s, b, up_snap, init_snap):
        return True
    if int((up_snap.get("sheet_charts") or {}).get(s, 0)) > int((init_snap.get("sheet_charts") or {}).get(b, 0)):
        return True
    return _pair_rows_reordered(s, b, up_snap, init_snap)


def _row_height_preset_matched(up_h: dict[int, float], init_h: dict[int, float], req_rows: set[int], max_r: int, desc: str) -> bool:
    m_h = re.search(r"行高(?:设|设置|调整)?为\s*(\d+(?:\.\d+)?)", desc or "")
    if not m_h:
        return False
    want_h = float(m_h.group(1))
    return any(1 <= r <= max_r and r in up_h and abs(up_h[r] - want_h) <= 0.5 and abs(init_h.get(r, -1.0) - want_h) <= 0.5 for r in (req_rows or set(up_h.keys())))


def pair_height_changed(s: str, b: str, up_snap: dict, init_snap: dict, scope: dict, desc: str, deltas: dict) -> bool:
    up_h, init_h = _sheet_heights_map(up_snap, s), _sheet_heights_map(init_snap, b)
    bounds = (init_snap.get("sheet_bounds") or {}).get(b)
    max_r = max((bounds[1] + 2) if (bounds and bounds[1] > 0) else 30, 20)
    req_rows = scope["rows"] if (scope["rows"] and not scope["is_whole_table"]) else set()
    for r_idx in set(up_h) | set(init_h):
        if up_h.get(r_idx) != init_h.get(r_idx) and ((not req_rows) or r_idx in req_rows) and (1 <= r_idx <= max_r or r_idx in scope["rows"]):
            return True
    return _pair_has_genuine_work(s, b, up_snap, init_snap, deltas) and _row_height_preset_matched(up_h, init_h, req_rows, max_r, desc)


def _merged_in_work_area(s: str, b: str, rng_str: str, up_snap: dict, init_snap: dict, scope: dict) -> bool:
    m = re.fullmatch(r"([A-Z]+)(\d+):([A-Z]+)(\d+)", rng_str.upper())
    if not m:
        return True
    r1, c1, r2, c2 = int(m.group(2)), col_letters_to_num(m.group(1)), int(m.group(4)), col_letters_to_num(m.group(3))
    return (min(c1, c2), max(c1, c2), min(r1, r2), max(r1, r2)) in scope["ranges"] or is_cell_in_work_area(s, b, f"{m.group(1)}{r1}", r1, c1, up_snap, init_snap, scope)


def _single_cell_style_delta(u: list[str], i: Optional[list[str]], def_fonts: set[str], def_aligns: set[str]) -> tuple[bool, bool, bool]:
    if i is None:
        return (bool(u[0]) and u[0] not in def_fonts) or bool(u[1]) or u[2] not in def_aligns, u[3] != "|||", bool(u[4])
    return (u[0] != i[0] or u[1] != i[1] or u[2] != i[2]), (u[3] != i[3] and u[3] != "|||"), (u[4] != i[4] and bool(u[4]))


def _coord_in_style_scope(s: str, b: str, coord: str, up_snap: dict, init_snap: dict, scope: dict, narrow: bool) -> bool:
    rc = parse_coord_rc(coord)
    return bool(rc) and is_cell_in_work_area(s, b, coord, rc[0], rc[1], up_snap, init_snap, scope) and ((not narrow) or coord_in_desc_scope(coord, rc[0], rc[1], scope))


def eval_pair_cell_styles(s: str, b: str, up_snap: dict, init_snap: dict, scope: dict) -> tuple[bool, bool, bool]:
    up_m, init_m = sheet_prefix_map(up_snap.get("cell_styles") or {}, s), sheet_prefix_map(init_snap.get("cell_styles") or {}, b)
    def_fonts = {str(up_snap.get("default_font") or ""), str(init_snap.get("default_font") or "")}
    def_aligns = {"||0", str(up_snap.get("default_align") or "||0"), str(init_snap.get("default_align") or "||0")}
    narrow = (not scope["is_whole_table"]) and any(scope[k] for k in ("ranges", "cells", "cols", "rows"))
    s_ok = b_ok = nf_ok = False
    for coord in set(up_m) | set(init_m):
        if _coord_in_style_scope(s, b, coord, up_snap, init_snap, scope, narrow):
            cs, cb, cnf = _single_cell_style_delta(up_m.get(coord) or ["", "", "||0", "|||", ""], init_m.get(coord), def_fonts, def_aligns)
            s_ok, b_ok, nf_ok = s_ok or cs, b_ok or cb, nf_ok or cnf
    return s_ok, b_ok, nf_ok


def _collect_scoped_merges(pairs: list[tuple[str, str]], up_snap: dict, init_snap: dict, scope: dict) -> tuple[list[str], list[str], int]:
    up_m = [r for s, b in pairs for r in (up_snap.get("merged_ranges") or []) if r.startswith(f"{s}!") and _merged_in_work_area(s, b, r.split("!", 1)[1], up_snap, init_snap, scope)]
    init_norm = {(s, r.split("!", 1)[1].upper()) for s, b in pairs for r in (init_snap.get("merged_ranges") or []) if r.startswith(f"{b}!")}
    return up_m, [r for r in up_m if (r.split("!", 1)[0], r.split("!", 1)[1].upper()) not in init_norm], len(init_norm)


def _eval_scoped_style_flags(pairs: list[tuple[str, str]], up_snap: dict, init_snap: dict, scope: dict) -> tuple[bool, bool, bool]:
    if "cell_styles" in up_snap and "cell_styles" in init_snap:
        s_ok = b_ok = nf_ok = False
        for s, b in pairs:
            ps, pb, pnf = eval_pair_cell_styles(s, b, up_snap, init_snap, scope)
            s_ok, b_ok, nf_ok = s_ok or ps, b_ok or pb, nf_ok or pnf
        return s_ok, b_ok, nf_ok
    up_st, init_st = up_snap.get("sheet_format_stats") or {}, init_snap.get("sheet_format_stats") or {}
    if up_st:
        return _sheet_stat_inc(up_st, init_st, pairs, "styled"), _sheet_stat_inc(up_st, init_st, pairs, "bordered"), _sheet_stat_inc(up_st, init_st, pairs, "num_fmt")
    return up_snap["styled_count"] > int(init_snap.get("styled_count", 0)), up_snap["bordered_count"] > int(init_snap.get("bordered_count", 0)), up_snap["num_format_count"] > int(init_snap.get("num_format_count", 0))


def scoped_format_view(
    up_snap: dict, init_snap: dict, target_sheets: set[str], deltas: dict, rename_map: dict[str, str], desc: str = ""
) -> Optional[dict]:
    matched = [s for s in (up_snap.get("sheet_names") or []) if sheet_in_targets(s, target_sheets)]
    if not matched:
        return None
    pairs = [(s, resolve_baseline_sheet(s, up_snap, init_snap, rename_map)) for s in matched]
    scope = extract_desc_cell_scope(desc)
    up_m, added_m, init_m_cnt = _collect_scoped_merges(pairs, up_snap, init_snap, scope)
    height_ok = any(pair_height_changed(s, b, up_snap, init_snap, scope, desc, deltas) for s, b in pairs)
    up_st, init_st = up_snap.get("sheet_format_stats") or {}, init_snap.get("sheet_format_stats") or {}
    c_ok = _sheet_stat_inc(up_st, init_st, pairs, "cond_fmt") if up_st else up_snap["cond_format_count"] > int(init_snap.get("cond_format_count", 0))
    s_ok, b_ok, nf_ok = _eval_scoped_style_flags(pairs, up_snap, init_snap, scope)
    return {
        "up_merged": up_m, "added_merged": added_m, "init_merged_cnt": init_m_cnt,
        "styled_ok": s_ok, "bordered_ok": b_ok, "cond_ok": c_ok, "height_ok": height_ok, "num_fmt_ok": nf_ok,
        "any_ok": any((height_ok, bool(added_m), b_ok, c_ok, s_ok, nf_ok)),
    }


def strip_same_sheet_prefixes(expr: str, own_sheet: str) -> Optional[str]:
    clean = re.sub(r'"(?:""|[^"])*"', '""', expr)
    own_norm = own_sheet.strip().upper()
    for m in _SHEET_PREFIX_RE.finditer(clean):
        raw_sheet = m.group("qsheet")
        norm = raw_sheet.replace("''", "'").strip() if raw_sheet is not None else (m.group("usheet") or "").strip()
        if ":" in norm or "[" in norm or "]" in norm or norm.upper() != own_norm:
            return None
    stripped = _SHEET_PREFIX_RE.sub("", clean)
    return None if "!" in stripped else stripped


def _tokenize_formula(expr: str, sheet: str) -> Optional[list[tuple[str, str]]]:
    cleaned = strip_same_sheet_prefixes(expr.strip().lstrip("=").strip().upper(), sheet)
    if cleaned is None:
        return None
    cleaned = cleaned.replace("$", "")
    tokens: list[tuple[str, str]] = []
    pos = 0
    while pos < len(cleaned):
        if cleaned[pos].isspace():
            pos += 1
            continue
        m = _FORMULA_TOKEN_RE.match(cleaned, pos)
        if not m or not m.lastgroup:
            return None
        tokens.append((m.lastgroup, m.group(m.lastgroup)))
        pos = m.end()
    return tokens


def apply_aggregate_op(fn: str, nums: list[float]) -> Optional[float]:
    if not nums:
        return None
    if fn == "SUM":
        return sum(nums)
    if fn == "AVERAGE":
        return sum(nums) / len(nums)
    if fn == "MAX":
        return max(nums)
    if fn == "MIN":
        return min(nums)
    if fn == "COUNT":
        return float(len(nums))
    if fn == "PRODUCT":
        res = 1.0
        for x in nums:
            res *= x
        return res
    return None


class _FormulaEvaluator:
    def __init__(self, tokens: list[tuple[str, str]], sheet: str, cell_values: dict[str, str], visiting: frozenset[str]):
        self.tokens, self.pos, self.sheet, self.cell_values, self.visiting = tokens, 0, sheet, cell_values, visiting

    def _peek(self) -> Optional[tuple[str, str]]:
        return self.tokens[self.pos] if self.pos < len(self.tokens) else None

    def _consume(self, expected_kind: Optional[str] = None) -> Optional[tuple[str, str]]:
        tok = self._peek()
        if tok is None or (expected_kind and tok[0] != expected_kind):
            return None
        self.pos += 1
        return tok

    def _eval_cell(self, coord: str, *, blank_as_zero: bool) -> Optional[float]:
        if coord in self.visiting:
            return None
        raw = self.cell_values.get(f"{self.sheet}!{coord}")
        if raw is None or str(raw).strip() == "":
            return 0.0 if blank_as_zero else None
        s = str(raw).strip()
        return evaluate_excel_formula(s, self.sheet, self.cell_values, self.visiting | {coord}) if s.startswith("=") else to_float_opt(s)

    def _collect_range_nums(self, rng_tok: str) -> list[float]:
        left, right = rng_tok.split(":", 1)
        rc1, rc2 = parse_coord_rc(left), parse_coord_rc(right)
        if not rc1 or not rc2:
            return []
        nums: list[float] = []
        for rr in range(min(rc1[0], rc2[0]), max(rc1[0], rc2[0]) + 1):
            for cc in range(min(rc1[1], rc2[1]), max(rc1[1], rc2[1]) + 1):
                if (val := self._eval_cell(f"{idx_to_col(cc)}{rr}", blank_as_zero=False)) is not None:
                    nums.append(val)
        return nums

    def _parse_args(self) -> Optional[list[list[float]]]:
        args: list[list[float]] = []
        if not self._consume("LPAREN"):
            return None
        if self._peek() and self._peek()[0] == "RPAREN":
            self._consume("RPAREN")
            return args
        while True:
            tok = self._peek()
            if tok and tok[0] == "RANGE":
                self._consume("RANGE")
                args.append(self._collect_range_nums(tok[1]))
            else:
                val = self.parse_expr()
                if val is None:
                    return None
                args.append([val])
            if self._peek() and self._peek()[0] == "COMMA":
                self._consume("COMMA")
                continue
            return args if self._consume("RPAREN") else None

    def _eval_ranked(self, fn: str, args: list[list[float]]) -> Optional[float]:
        if len(args) != 2 or len(args[1]) != 1:
            return None
        k = int(round(args[1][0]))
        nums = sorted(args[0], reverse=(fn == "LARGE"))
        return nums[k - 1] if 1 <= k <= len(nums) else None

    def _eval_subtotal(self, args: list[list[float]]) -> Optional[float]:
        if len(args) < 2 or len(args[0]) != 1:
            return None
        mapped = _SUBTOTAL_MAP.get(int(round(args[0][0])))
        return apply_aggregate_op(mapped, [x for vals in args[1:] for x in vals]) if mapped else None

    def _eval_func(self, fn: str) -> Optional[float]:
        args = self._parse_args()
        if args is None:
            return None
        if fn in ("SUM", "AVERAGE", "MAX", "MIN", "COUNT", "PRODUCT"):
            return apply_aggregate_op(fn, [x for vals in args for x in vals])
        if fn in ("LARGE", "SMALL"):
            return self._eval_ranked(fn, args)
        if fn == "SUBTOTAL":
            return self._eval_subtotal(args)
        if fn == "ROUND" and len(args) == 2 and len(args[0]) == 1 and len(args[1]) == 1:
            return round(args[0][0], int(round(args[1][0])))
        return abs(args[0][0]) if (fn == "ABS" and len(args) == 1 and len(args[0]) == 1) else None

    def parse_atom(self) -> Optional[float]:
        tok = self._peek()
        if tok is None:
            return None
        if tok[0] == "NUM":
            return to_float_opt(self._consume("NUM")[1])
        if tok[0] == "CELL":
            return self._eval_cell(self._consume("CELL")[1], blank_as_zero=True)
        if tok[0] == "FUNC":
            return self._eval_func(self._consume("FUNC")[1])
        if tok[0] == "LPAREN":
            self._consume("LPAREN")
            val = self.parse_expr()
            return val if (val is not None and self._consume("RPAREN")) else None
        return None

    def parse_unary(self) -> Optional[float]:
        tok = self._peek()
        if tok and tok[0] == "OP" and tok[1] in ("+", "-"):
            op = self._consume("OP")[1]
            val = self.parse_unary()
            return (-val if op == "-" else val) if val is not None else None
        return self.parse_atom()

    def parse_power(self) -> Optional[float]:
        lhs = self.parse_unary()
        if lhs is None or self._peek() != ("OP", "^"):
            return lhs
        self._consume("OP")
        rhs = self.parse_power()
        if rhs is None or abs(rhs) > 100:
            return None
        try:
            res = lhs ** rhs
        except (OverflowError, ZeroDivisionError, ValueError):
            return None
        return res if math.isfinite(res) else None

    def parse_term(self) -> Optional[float]:
        lhs = self.parse_power()
        while lhs is not None and self._peek() in (("OP", "*"), ("OP", "/")):
            op = self._consume("OP")[1]
            rhs = self.parse_power()
            if rhs is None or (op == "/" and abs(rhs) < 1e-12):
                return None
            lhs = lhs * rhs if op == "*" else lhs / rhs
        return lhs

    def parse_expr(self) -> Optional[float]:
        lhs = self.parse_term()
        while lhs is not None and self._peek() in (("OP", "+"), ("OP", "-")):
            op = self._consume("OP")[1]
            rhs = self.parse_term()
            if rhs is None:
                return None
            lhs = lhs + rhs if op == "+" else lhs - rhs
        return lhs


def evaluate_excel_formula(
    expr: str, sheet: str, cell_values: dict[str, str], visiting: frozenset[str] = frozenset()
) -> Optional[float]:
    """安全求值常见 Excel 公式（SUM/AVERAGE/MAX/MIN/COUNT/LARGE/SMALL/SUBTOTAL/ROUND 与四则运算）"""
    tokens = _tokenize_formula(expr, sheet)
    if not tokens:
        return None
    ev = _FormulaEvaluator(tokens, sheet, cell_values, visiting)
    val = ev.parse_expr()
    if val is None or ev.pos != len(tokens) or not math.isfinite(val):
        return None
    return val
