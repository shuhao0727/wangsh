"""信息技术会考判分引擎：Access (.accdb / .mdb) 纯 Python JET4/ACE12 结构化解析与核验"""

import re
import struct
from typing import Any, Optional

from app.services.it_exam.grading_excel import _extract_quoted_terms, _is_values_ordered

_JET_TYPE_BY_LABEL = {
    "是/否": {1},
    "布尔": {1},
    "数字": {2, 3, 4, 6, 7},
    "整型": {3, 4},
    "长整型": {4},
    "货币": {5},
    "单精度": {6},
    "双精度": {7},
    "日期/时间": {8},
    "日期": {8},
    "短文本": {10},
    "文本": {10, 12},
    "长文本": {12},
}


def _extract_accdb_tokens_in_memory(accdb_bytes: bytes) -> set[str]:
    tokens: set[str] = set()
    for offset in (0, 1):
        decoded = accdb_bytes[offset:].decode("utf-16-le", errors="ignore")
        for m in re.finditer(r"[一-龥A-Za-z0-9_.\-]{2,24}", decoded):
            tok = m.group(0)
            if any("一" <= c <= "龥" for c in tok) or re.fullmatch(r"[A-Za-z0-9_]{3,20}", tok):
                tokens.add(tok)
    return tokens


def _decode_jet4_text(raw: bytes) -> str:
    if len(raw) >= 2 and raw[0] == 0xFF and raw[1] == 0xFE:
        out = bytearray()
        compressed = True
        idx = 2
        while idx < len(raw):
            if raw[idx] == 0x00:
                compressed = not compressed
                idx += 1
            elif compressed:
                out.append(raw[idx])
                out.append(0)
                idx += 1
            elif idx + 1 < len(raw):
                out.extend((raw[idx], raw[idx + 1]))
                idx += 2
            else:
                break
        return out.decode("utf-16-le", errors="ignore")
    return raw.decode("utf-16-le", errors="ignore")


def _assemble_tdef_buffer(raw: bytes, pno: int, page_size: int) -> bytearray:
    buf = bytearray()
    cur = pno
    seen: set[int] = set()
    while cur and cur not in seen and (cur + 1) * page_size <= len(raw):
        seen.add(cur)
        pg = raw[cur * page_size : (cur + 1) * page_size]
        if pg[0] != 0x02:
            break
        nxt = struct.unpack("<I", pg[4:8])[0]
        buf.extend(pg[8:] if buf else pg)
        cur = nxt
    return buf


def _parse_tdef_columns(buf: bytearray, pos: int, num_cols: int) -> tuple[list[dict], int]:
    cols: list[dict] = []
    for _ in range(num_cols):
        if pos + 25 > len(buf):
            break
        col_id, var_num = struct.unpack("<HH", buf[pos + 5 : pos + 9])
        flags = buf[pos + 15]
        fixed_off, col_len = struct.unpack("<HH", buf[pos + 21 : pos + 25])
        cols.append({
            "type": buf[pos],
            "id": col_id,
            "var_num": var_num,
            "is_fixed": bool(flags & 0x01),
            "fixed_off": fixed_off,
            "len": col_len,
            "name": "",
        })
        pos += 25
    for col in cols:
        if pos + 2 > len(buf):
            break
        nlen = struct.unpack("<H", buf[pos : pos + 2])[0]
        pos += 2
        col["name"] = buf[pos : pos + nlen].decode("utf-16-le", errors="ignore")
        pos += nlen
    return cols, pos


def _parse_tdef_indexes(buf: bytearray, pos: int, num_real_idxs: int, num_idxs: int) -> tuple[list[dict], list[dict]]:
    real_idxs: list[dict] = []
    for _ in range(num_real_idxs):
        if pos + 52 > len(buf):
            break
        idx_cols = [
            (cid, cflag)
            for k in range(10)
            for cid, cflag in [struct.unpack("<HB", buf[pos + 4 + k * 3 : pos + 7 + k * 3])]
            if cid != 0xFFFF
        ]
        real_idxs.append({"cols": idx_cols, "flags": buf[pos + 46]})
        pos += 52
    log_idxs: list[dict] = []
    for _ in range(num_idxs):
        if pos + 28 > len(buf):
            break
        idx_num, real_idx_num = struct.unpack("<II", buf[pos + 4 : pos + 12])
        log_idxs.append({"idx_num": idx_num, "real_idx": real_idx_num, "type": buf[pos + 23], "name": ""})
        pos += 28
    for li in log_idxs:
        if pos + 2 > len(buf):
            break
        nlen = struct.unpack("<H", buf[pos : pos + 2])[0]
        pos += 2
        li["name"] = buf[pos : pos + nlen].decode("utf-16-le", errors="ignore")
        pos += nlen
    return real_idxs, log_idxs


def _parse_tdef(raw: bytes, pno: int, page_size: int) -> Optional[dict]:
    buf = _assemble_tdef_buffer(raw, pno, page_size)
    if len(buf) < 63 or buf[0] != 0x02:
        return None
    num_rows = struct.unpack("<I", buf[16:20])[0]
    num_cols = struct.unpack("<H", buf[45:47])[0]
    num_idxs, num_real_idxs = struct.unpack("<II", buf[47:55])
    pos = 63 + num_real_idxs * 12
    cols, pos = _parse_tdef_columns(buf, pos, num_cols)
    real_idxs, log_idxs = _parse_tdef_indexes(buf, pos, num_real_idxs, num_idxs)
    return {
        "pno": pno,
        "rows": num_rows,
        "cols": cols,
        "real_idxs": real_idxs,
        "log_idxs": log_idxs,
    }


_FIXED_UNPACK_SPECS = {
    2: ("<B", 1),
    3: ("<h", 2),
    4: ("<i", 4),
    5: ("<q", 8),
    6: ("<f", 4),
    7: ("<d", 8),
    8: ("<d", 8),
}


def _decode_fixed_value(col: dict, rec: bytes, is_present: bool) -> Any:
    ct = col["type"]
    if ct == 1:
        return is_present
    if not is_present:
        return None
    fo, fl = 2 + col["fixed_off"], col["len"]
    if fo + fl > len(rec):
        return None
    chunk = rec[fo : fo + fl]
    spec = _FIXED_UNPACK_SPECS.get(ct)
    if not spec or fl != spec[1]:
        return chunk
    val = struct.unpack(spec[0], chunk)[0]
    if ct == 5:
        return val / 10000.0
    if ct == 6:
        return round(val, 4)
    return val


def _is_col_present(null_mask: bytes, cid: int) -> bool:
    return bool(null_mask[cid // 8] & (1 << (cid % 8))) if cid // 8 < len(null_mask) else True


def _decode_record(rec: bytes, fixed_cols: list[dict], var_cols: list[dict]) -> Optional[dict]:
    if len(rec) < 4:
        return None
    rec_col_cnt = struct.unpack("<H", rec[0:2])[0]
    null_mask_len = (rec_col_cnt + 7) // 8
    if len(rec) < 2 + null_mask_len + 2:
        return None
    null_mask = rec[len(rec) - null_mask_len :]
    var_end = len(rec) - null_mask_len
    var_cnt = struct.unpack("<H", rec[var_end - 2 : var_end])[0]
    var_offsets: list[int] = []
    if var_end - 2 - (var_cnt + 1) * 2 >= 2 and var_cnt <= len(var_cols) + 16:
        var_offsets = [
            struct.unpack("<H", rec[var_end - 2 - (vi + 1) * 2 : var_end - 2 - vi * 2])[0]
            for vi in range(var_cnt + 1)
        ]
    row_dict: dict[str, Any] = {
        col["name"]: _decode_fixed_value(col, rec, _is_col_present(null_mask, col["id"]))
        for col in fixed_cols
    }
    for col in var_cols:
        vn = col["var_num"]
        if not _is_col_present(null_mask, col["id"]) or vn + 1 >= len(var_offsets):
            row_dict[col["name"]] = None
            continue
        vs, ve = var_offsets[vn], var_offsets[vn + 1]
        if vs <= ve <= len(rec):
            chunk = rec[vs:ve]
            row_dict[col["name"]] = _decode_jet4_text(chunk) if col["type"] == 10 else chunk
    return row_dict


def _resolve_record_bytes(raw: bytes, pg: bytes, r_i: int, page_size: int) -> Optional[bytes]:
    if 14 + (r_i + 1) * 2 > page_size:
        return None
    start_raw = struct.unpack("<H", pg[14 + r_i * 2 : 16 + r_i * 2])[0]
    if start_raw & 0x4000:
        return None
    row_start = start_raw & 0x0FFF
    row_end = (
        page_size
        if r_i == 0
        else (struct.unpack("<H", pg[14 + (r_i - 1) * 2 : 16 + (r_i - 1) * 2])[0] & 0x0FFF)
    )
    if row_end <= row_start or row_end > page_size:
        return None
    if start_raw & 0x8000:
        if row_start + 4 > page_size:
            return None
        ov_row = pg[row_start]
        ov_page = struct.unpack("<I", pg[row_start + 1 : row_start + 4] + b"\x00")[0]
        if (ov_page + 1) * page_size > len(raw):
            return None
        return _resolve_record_bytes(raw, raw[ov_page * page_size : (ov_page + 1) * page_size], ov_row, page_size)
    return pg[row_start:row_end]


def _read_data_rows(raw: bytes, tdef: dict, page_size: int) -> list[dict]:
    rows: list[dict] = []
    fixed_cols = [c for c in tdef["cols"] if c["is_fixed"]]
    var_cols = sorted([c for c in tdef["cols"] if not c["is_fixed"]], key=lambda c: c["var_num"])
    for pno in range(len(raw) // page_size):
        pg = raw[pno * page_size : (pno + 1) * page_size]
        if pg[0] != 0x01 or pg[1] != 0x01 or struct.unpack("<I", pg[4:8])[0] != tdef["pno"]:
            continue
        row_cnt = struct.unpack("<H", pg[12:14])[0]
        for r_i in range(row_cnt):
            rec = _resolve_record_bytes(raw, pg, r_i, page_size)
            if rec:
                decoded = _decode_record(rec, fixed_cols, var_cols)
                if decoded is not None:
                    rows.append(decoded)
    return rows


def _extract_lvprop_order_by(raw: bytes, lvprop: Any, page_size: int) -> str:
    if not isinstance(lvprop, (bytes, bytearray)) or len(lvprop) < 12:
        return ""
    blob = bytes(lvprop)
    if blob[3] & 0x80:
        payload = blob[12:]
    elif not (blob[3] & 0x40):
        lval_row = blob[4]
        lval_page = struct.unpack("<I", blob[5:8] + b"\x00")[0]
        if (lval_page + 1) * page_size <= len(raw):
            pg = raw[lval_page * page_size : (lval_page + 1) * page_size]
            payload = _resolve_record_bytes(raw, pg, lval_row, page_size) or b""
        else:
            payload = b""
    else:
        payload = blob
    if not payload:
        return ""
    txt = payload.decode("utf-16-le", errors="ignore")
    return txt if "OrderBy" in txt else payload.decode("latin-1", errors="ignore")


def _extract_table_primary_keys(tdef: dict) -> tuple[list[str], list[dict]]:
    col_by_id = {c["id"]: c["name"] for c in tdef["cols"]}
    pks: list[str] = []
    indexes: list[dict] = []
    for li in tdef["log_idxs"]:
        r_idx = li["real_idx"]
        if r_idx >= len(tdef["real_idxs"]):
            continue
        real = tdef["real_idxs"][r_idx]
        col_names = [col_by_id[cid] for cid, _ in real["cols"] if cid in col_by_id]
        is_pk = li["name"].lower() == "primarykey"
        indexes.append({
            "name": li["name"],
            "columns": col_names,
            "is_primary": is_pk,
            "is_unique": bool(real["flags"] & 0x01),
        })
        if is_pk:
            pks.extend(c for c in col_names if c not in pks)
    return pks, indexes


def _is_user_table_row(row: dict, raw_len: int, page_size: int) -> Optional[tuple[str, int]]:
    t_name = str(row.get("Name") or "").strip()
    t_pno = row.get("Id")
    if row.get("Type") != 1 or (row.get("Flags") or 0) != 0:
        return None
    if not t_name or t_name.startswith(("MSys", "~")):
        return None
    if not isinstance(t_pno, int) or t_pno <= 0 or (t_pno + 1) * page_size > raw_len:
        return None
    return t_name, t_pno


def _build_access_table_entry(raw: bytes, row: dict, t_name: str, t_pno: int, page_size: int) -> Optional[dict]:
    td = _parse_tdef(raw, t_pno, page_size)
    if not td:
        return None
    pks, indexes = _extract_table_primary_keys(td)
    data_rows = _read_data_rows(raw, td, page_size)
    return {
        "name": t_name,
        "columns": [{"name": c["name"], "type": c["type"], "len": c["len"]} for c in td["cols"]],
        "column_names": [c["name"] for c in td["cols"]],
        "primary_keys": pks,
        "indexes": indexes,
        "row_count": len(data_rows),
        "rows": data_rows,
        "order_by": _extract_lvprop_order_by(raw, row.get("LvProp"), page_size),
    }


def _parse_access_database(raw: bytes) -> Optional[dict]:
    """解析 JET4/ACE12 (.accdb / .mdb) 数据库，提取所有用户表结构、主键、索引、记录与排序属性"""
    if len(raw) < 64 or (b"Standard ACE DB" not in raw[:64] and b"Standard Jet DB" not in raw[:64]):
        return None
    page_size = 4096 if raw[20] in (1, 2, 3, 4, 5) else 2048
    if len(raw) < page_size * 3:
        return None
    msys = _parse_tdef(raw, 2, page_size)
    if not msys:
        return None
    tables: dict[str, dict] = {}
    for row in _read_data_rows(raw, msys, page_size):
        ident = _is_user_table_row(row, len(raw), page_size)
        if not ident:
            continue
        entry = _build_access_table_entry(raw, row, ident[0], ident[1], page_size)
        if entry:
            tables[ident[0]] = entry
    return {"page_size": page_size, "tables": tables}


def _select_target_tables(desc: str, tables: dict[str, dict]) -> list[dict]:
    quoted = _extract_quoted_terms(desc)
    matched = [tables[q] for q in quoted if q in tables]
    return matched if matched else list(tables.values())


def _row_contains_value(row: dict, target: str) -> bool:
    t_norm = target.strip().lower()
    if not t_norm:
        return False
    for val in row.values():
        if val is None or isinstance(val, (bytes, bytearray)):
            continue
        if isinstance(val, bool):
            if (t_norm in ("是", "true", "yes") and val) or (t_norm in ("否", "false", "no") and not val):
                return True
            continue
        s_val = str(val).strip().lower()
        if s_val == t_norm or t_norm in s_val:
            return True
    return False


def _check_access_table_step(desc: str, up_db: dict, init_db: Optional[dict]) -> str:
    up_tables = up_db["tables"]
    init_tables = (init_db or {}).get("tables") or {}
    new_names = sorted(set(up_tables) - set(init_tables))
    quoted = _extract_quoted_terms(desc)
    target_new = [q for q in quoted if q in new_names]
    if target_new:
        return f"已核验新增/重命名数据表：{', '.join(target_new)}"
    if any(k in desc for k in ("重命名", "新表", "新建", "创建")):
        if new_names and any(q in up_tables for q in quoted):
            return f"已核验目标数据表：{', '.join(new_names)}"
        return ""
    if new_names or set(up_tables) != set(init_tables):
        return f"已核验数据表变更：{', '.join(new_names or sorted(up_tables))}"
    return ""


def _check_access_pk_step(desc: str, up_db: dict, init_db: Optional[dict]) -> str:
    init_tables = (init_db or {}).get("tables") or {}
    quoted = _extract_quoted_terms(desc)
    field_hints = [q for q in quoted if q not in up_db["tables"]]
    for tbl in _select_target_tables(desc, up_db["tables"]):
        pks = tbl["primary_keys"]
        if not pks:
            continue
        init_pks = (init_tables.get(tbl["name"]) or {}).get("primary_keys") or []
        if field_hints:
            hit = [f for f in field_hints if f in pks]
            if hit:
                return f"已核验数据表“{tbl['name']}”主键字段：{', '.join(hit)}"
        elif set(pks) != set(init_pks):
            return f"已核验数据表“{tbl['name']}”新增主键：{', '.join(pks)}"
    return ""


def _table_deleted_value(tbl: dict, init_tbl: dict, val_hints: list[str]) -> str:
    for val in val_hints:
        was_present = any(_row_contains_value(r, val) for r in init_tbl["rows"])
        still_present = any(_row_contains_value(r, val) for r in tbl["rows"])
        if was_present and not still_present:
            return f"已核验数据表“{tbl['name']}”已删除含「{val}」的目标记录"
    return ""


def _check_access_delete_step(desc: str, up_db: dict, init_db: Optional[dict]) -> str:
    init_tables = (init_db or {}).get("tables") or {}
    quoted = [q for q in _extract_quoted_terms(desc) if q not in up_db["tables"]]
    for tbl in _select_target_tables(desc, up_db["tables"]):
        init_tbl = init_tables.get(tbl["name"])
        if not init_tbl:
            continue
        val_hints = [q for q in quoted if q not in set(tbl["column_names"])]
        if val_hints:
            if msg := _table_deleted_value(tbl, init_tbl, val_hints):
                return msg
        elif tbl["row_count"] < init_tbl["row_count"]:
            return f"已核验数据表“{tbl['name']}”记录数由 {init_tbl['row_count']} 减少至 {tbl['row_count']}"
    return ""


def _order_by_matches(ob_txt: str, init_ob: str, col: str, direction: str) -> bool:
    if col not in ob_txt or ob_txt == init_ob:
        return False
    has_desc = "DESC" in ob_txt.upper()
    return (direction == "desc" and has_desc) or (direction == "asc" and not has_desc) or direction == "either"


def _parse_sort_dir(desc: str) -> str:
    if any(k in desc for k in ("降序", "由高到低", "从高到低")):
        return "desc"
    if any(k in desc for k in ("升序", "由低到高", "从低到高")):
        return "asc"
    return "either"


def _table_matches_sort(tbl: dict, init_tbl: dict, col_hints: list[str], direction: str) -> str:
    up_ob = tbl.get("order_by") or ""
    init_ob = init_tbl.get("order_by") or ""
    init_rows = init_tbl.get("rows") or []
    for col in col_hints:
        if _order_by_matches(up_ob, init_ob, col, direction):
            return f"已核验数据表“{tbl['name']}”按字段「{col}」设置排序属性"
        vals = [r.get(col) for r in tbl["rows"]]
        init_vals = [r.get(col) for r in init_rows]
        if _is_values_ordered(vals, direction) and not _is_values_ordered(init_vals, direction):
            return f"已核验数据表“{tbl['name']}”记录已按字段「{col}」完成排序"
    return ""


def _check_access_sort_step(desc: str, up_db: dict, init_db: Optional[dict]) -> str:
    direction = _parse_sort_dir(desc)
    init_tables = (init_db or {}).get("tables") or {}
    quoted = [q for q in _extract_quoted_terms(desc) if q not in up_db["tables"]]
    for tbl in _select_target_tables(desc, up_db["tables"]):
        col_hints = [q for q in quoted if q in tbl["column_names"]] or tbl["column_names"]
        if msg := _table_matches_sort(tbl, init_tables.get(tbl["name"]) or {}, col_hints, direction):
            return msg
    return ""


def _col_matches_schema_edit(
    col: dict, prev: Optional[dict], expected_types: set[int], expected_len: Optional[int]
) -> bool:
    changed = prev is None or prev["type"] != col["type"] or prev["len"] != col["len"]
    if not changed:
        return False
    if expected_types and col["type"] not in expected_types:
        return False
    return expected_len is None or col["len"] == expected_len


def _expected_jet_type_codes(desc: str) -> set[int]:
    codes: set[int] = set()
    for lbl, type_set in _JET_TYPE_BY_LABEL.items():
        if lbl in desc:
            codes.update(type_set)
    return codes


def _check_access_schema_edit(desc: str, tbl: dict, init_tbl: Optional[dict]) -> str:
    init_cols = {c["name"]: c for c in (init_tbl or {}).get("columns") or []}
    quoted = {q for q in _extract_quoted_terms(desc) if q != tbl["name"]}
    expected_types = _expected_jet_type_codes(desc)
    m_size = re.search(r"字段大小(?:设为|修改为|为)?\s*(\d+)", desc)
    expected_len = int(m_size.group(1)) * 2 if m_size else None

    for col in tbl["columns"]:
        name = col["name"]
        if quoted and name not in quoted and name in init_cols:
            continue
        if _col_matches_schema_edit(col, init_cols.get(name), expected_types, expected_len):
            return f"已核验数据表“{tbl['name']}”字段「{name}」结构定义更新"
    return ""


def _table_has_upserted_row(tbl: dict, init_tbl: Optional[dict], quoted: list[str]) -> bool:
    init_rows = (init_tbl or {}).get("rows") or []
    need = quoted[:2]
    for row in tbl["rows"]:
        if all(_row_contains_value(row, q) for q in need) and (not init_tbl or row not in init_rows):
            return True
    return False


def _check_access_table_record_change(desc: str, tbl: dict, init_tbl: Optional[dict]) -> str:
    col_set = set(tbl["column_names"])
    quoted = [q for q in _extract_quoted_terms(desc) if q != tbl["name"] and q not in col_set]
    if quoted:
        if _table_has_upserted_row(tbl, init_tbl, quoted):
            return f"已核验数据表“{tbl['name']}”记录新增/更新（{', '.join(quoted[:2])}）"
        return ""
    if init_tbl and (tbl["rows"] != init_tbl["rows"] or tbl["column_names"] != init_tbl["column_names"]):
        return f"已核验数据表“{tbl['name']}”数据记录与结构已更新"
    return ""


def _check_access_upsert_step(desc: str, up_db: dict, init_db: Optional[dict]) -> str:
    init_tables = (init_db or {}).get("tables") or {}
    is_schema = "记录" not in desc and any(k in desc for k in ("增加", "新增字段", "字段类型", "字段大小"))
    for tbl in _select_target_tables(desc, up_db["tables"]):
        init_tbl = init_tables.get(tbl["name"])
        msg = (
            _check_access_schema_edit(desc, tbl, init_tbl)
            if is_schema
            else _check_access_table_record_change(desc, tbl, init_tbl)
        )
        if msg:
            return msg
    return ""


def _evaluate_one_access_step(s: dict, up_db: dict, init_db: Optional[dict]) -> dict:
    sc_max = float(s.get("score", 3.0))
    desc = s.get("desc", "")
    ctype = s.get("check_type", "general")
    reasons: list[str] = []
    sub_total = 1

    if ctype == "table_create_or_rename":
        if r := _check_access_table_step(desc, up_db, init_db):
            reasons.append(r)
    elif ctype == "primary_key":
        if "删除" in desc:
            sub_total = 2
            if r1 := _check_access_pk_step(desc, up_db, init_db):
                reasons.append(r1)
            if r2 := _check_access_delete_step(desc, up_db, init_db):
                reasons.append(r2)
        elif r := _check_access_pk_step(desc, up_db, init_db):
            reasons.append(r)
    elif ctype == "delete_record":
        if r := _check_access_delete_step(desc, up_db, init_db):
            reasons.append(r)
    elif ctype == "sort_records":
        if r := _check_access_sort_step(desc, up_db, init_db):
            reasons.append(r)
    elif r := _check_access_upsert_step(desc, up_db, init_db):
        reasons.append(r)

    earned = round(sc_max * len(reasons) / sub_total, 1)
    passed = len(reasons) == sub_total
    comment = "；".join(reasons) if reasons else "未在目标数据表结构、主键索引或记录中核验到该步骤要求的变更"
    return {
        "index": s.get("index", 1),
        "desc": desc,
        "earned_score": earned,
        "max_score": sc_max,
        "is_correct": passed,
        "comment": comment,
    }
