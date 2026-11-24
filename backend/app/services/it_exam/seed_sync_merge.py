"""信息技术会考 — 种子同步的字段合并、白名单保留与旧版 Excel 评分规则识别"""

import copy
import hashlib
import json
import re
from typing import Any

from app.services.it_exam.grading import _split_std_synonyms
from app.services.it_exam.serializers import SEED_META_RUBRIC_KEY

_OFFICE_BASELINE_KEYS = (
    "initial_sha256",
    "initial_sheets",
    "initial_max_row",
    "initial_snapshot",
    "initial_token_sample",
    "initial_size",
)
_TRACKED_SEED_FIELDS = (
    "title", "knowledge_tag", "difficulty", "score", "stem_md",
    "code_template", "options_json", "answer_json", "grading_rubric_json", "analysis_md",
)

_HTML_TAG_RE = re.compile(r"<[^>]+>")
_EXCEL_COMPUTING_NOUNS_RE = re.compile(
    r"(?:云|超级|边缘|量子|并行|分布式)计算|计算机|计算器|计算思维|计算科学|计算中心"
)
_EXCEL_QUOTED_RE = re.compile(r"[“\"‘'「《][^”\"’'」》]+[”\"’'」》]")
_EXCEL_NON_CHART_TU_RE = re.compile(
    r"图书馆?|图片|截图|如图|下图|上图|左图|右图|图示|试图|地图|视图|草图|原图|样图|图标"
)
_EXCEL_AUTO_RUBRIC_KEYS = frozenset({
    "steps", "expected_keywords", "initial_sha256", "initial_sheets",
    "initial_max_row", "initial_snapshot", "target_sheets", "check_points",
})
_EXCEL_AUTO_STEP_KEYS = frozenset({"index", "score", "desc", "checks", "check"})
_EXCEL_AUTO_CHECKS = frozenset({"format", "formula", "sort", "filter", "chart", "sheet_name", "data_change"})
_EXCEL_FALLBACK_STEP_DESCS = frozenset({
    "按题面要求在目标单元格输入正确的公式或函数（如SUM/AVERAGE/四则运算）",
    "完成公式向下或向右自动填充并保持数据区域准确",
    "按要求设置数值格式（如小数位数或百分比）与对齐样式",
    "按题面要求选取正确的数据源区域插入指定类型图表",
    "设置图表标题、图例或数据标签格式",
    "按题面要求对数据区域执行排序、自动筛选或分类汇总",
    "保持筛选或排序后的工作表数据区域完整准确",
    "完成题目要求的公式计算或数据导入",
    "完成数据排序、筛选或结构调整",
    "完成单元格格式、合并居中或边框设置",
})
_EXCEL_FORMAT_KWS = (
    "合并", "居中", "字体", "字号", "行高", "列宽", "边框", "颜色",
    "格式", "对齐", "百分比", "小数", "底纹", "填充色", "背景色", "下划线", "加粗",
)
_EXCEL_FORMULA_KWS = (
    "函数", "公式", "计算", "总计", "汇总", "总分", "平均", "SUM", "AVERAGE",
    "MAX", "MIN", "COUNT", "比例", "占比", "成功率", "填充", "求和", "平均值", "最大值", "最小值",
)
_EXCEL_SORT_KWS = ("排序", "升序", "降序", "排列")
_EXCEL_FILTER_KWS = ("筛选", "分类汇总")
_EXCEL_OLD_CHART_KWS = ("图", "折线", "柱形", "柱状", "条形", "饼图", "散点", "面积图", "雷达图", "数据标签", "图例", "绘制")
_EXCEL_NEW_CHART_KWS = ("图表", "折线", "柱形", "柱状", "条形", "饼图", "散点", "面积图", "雷达图", "数据标签", "图例", "绘制")
_EXCEL_SHEET_KWS = ("更名", "重命名", "改名", "工作表名", "修改工作表")
_EXCEL_OLD_TAG_RULES = (
    ("format", _EXCEL_FORMAT_KWS), ("formula", _EXCEL_FORMULA_KWS), ("sort", _EXCEL_SORT_KWS),
    ("filter", _EXCEL_FILTER_KWS), ("chart", _EXCEL_OLD_CHART_KWS), ("sheet_name", _EXCEL_SHEET_KWS),
)
_EXCEL_AUTO_KEYWORDS_LOWER = frozenset(
    k.lower()
    for k in (
        *_EXCEL_FORMAT_KWS, *_EXCEL_FORMULA_KWS, *_EXCEL_SORT_KWS,
        *_EXCEL_FILTER_KWS, *_EXCEL_NEW_CHART_KWS, *_EXCEL_SHEET_KWS,
        "IF", "RANK", "COUNTIF", "SUMIF", "VLOOKUP", "数据透视表", "条件格式",
    )
)


def _field_digest(val: Any) -> str:
    raw = json.dumps(val, ensure_ascii=False, sort_keys=True, default=str)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


def _extract_seed_meta(rubric: Any) -> dict[str, Any]:
    if isinstance(rubric, dict) and isinstance(rubric.get(SEED_META_RUBRIC_KEY), dict):
        return copy.deepcopy(rubric[SEED_META_RUBRIC_KEY])
    return {}


def _attach_seed_meta(rubric: Any, meta: dict[str, Any]) -> Any:
    if not meta:
        return rubric
    if isinstance(rubric, dict):
        out = copy.deepcopy(rubric)
        out[SEED_META_RUBRIC_KEY] = copy.deepcopy(meta)
        return out
    return {SEED_META_RUBRIC_KEY: copy.deepcopy(meta)} if rubric is None else rubric


def _merge_unique_list(base: list[Any], extras: list[Any]) -> list[Any]:
    out = list(base)
    for item in extras:
        if item not in out:
            out.append(item)
    return out


def _blank_answer_set(blank: Any) -> set[str]:
    if not isinstance(blank, dict):
        return set()
    return {str(x).strip() for x in (blank.get("answers") or []) if str(x).strip()}


def _index_old_python_blanks(old_blanks: list[Any]) -> tuple[dict[int, dict], dict[str, dict]]:
    by_idx: dict[int, dict] = {}
    by_lbl: dict[str, dict] = {}
    for i, b in enumerate(old_blanks):
        if not isinstance(b, dict):
            continue
        by_idx[int(b.get("index", i + 1))] = b
        lbl = str(b.get("label") or "")
        if lbl:
            by_lbl[lbl] = b
    return by_idx, by_lbl


def _merge_python_blanks_answers(
    existing_ans: Any, incoming_ans: dict, wl_entries: dict[str, list[str]] | None = None,
) -> dict:
    if not isinstance(existing_ans, dict) or not isinstance(incoming_ans.get("blanks"), list):
        return incoming_ans
    old_by_idx, old_by_lbl = _index_old_python_blanks(existing_ans.get("blanks") or [])
    merged_blanks: list[dict] = []
    for i, b in enumerate(incoming_ans["blanks"], start=1):
        item = dict(b)
        idx = int(item.get("index", i))
        if wl_entries is not None:
            extras = wl_entries.get(str(idx))
        else:
            prev = old_by_idx.get(idx) or old_by_lbl.get(str(item.get("label") or ""))
            extras = prev.get("answers") if prev else None
        if isinstance(extras, list):
            item["answers"] = _merge_unique_list(list(item.get("answers") or []), extras)
        merged_blanks.append(item)
    return {**incoming_ans, "blanks": merged_blanks}


def _is_blank_seed_subset(cb: Any, sb: Any) -> bool:
    if not isinstance(cb, dict) or not isinstance(sb, dict):
        return False
    c_ans = _blank_answer_set(cb)
    return bool(c_ans) and cb.get("score") == sb.get("score") and c_ans.issubset(_blank_answer_set(sb))


def _blank_wl_terms(cb: Any, idx: int, wl_entries: dict[str, list[str]]) -> list[str]:
    key = str(int(cb.get("index", idx + 1))) if isinstance(cb, dict) else str(idx + 1)
    return [str(x).strip() for x in (wl_entries.get(key) or []) if str(x).strip()]


def _is_legacy_python_blank_non_whitelist(cb: Any, sb: Any, wl_terms: set[str], has_wl: bool) -> bool:
    if not isinstance(cb, dict) or not isinstance(sb, dict):
        return True
    c_ans = _blank_answer_set(cb)
    if not c_ans:
        return False
    if cb.get("score") != sb.get("score") or str(cb.get("label") or "") != str(sb.get("label") or ""):
        return True
    s_ans = _blank_answer_set(sb)
    if has_wl:
        base_ans = c_ans - wl_terms
        return bool(base_ans) and not base_ans.issubset(s_ans)
    return not bool(c_ans & s_ans)


def _has_legacy_python_non_whitelist_edit(curr_val: Any, seed_val: Any, wl_entries: dict[str, list[str]]) -> bool:
    curr_blanks = curr_val.get("blanks") if isinstance(curr_val, dict) else None
    seed_blanks = seed_val.get("blanks") if isinstance(seed_val, dict) else None
    if not isinstance(curr_blanks, list) or not curr_blanks:
        return False
    if not isinstance(seed_blanks, list) or len(curr_blanks) != len(seed_blanks):
        return True
    has_wl = bool(wl_entries)
    return any(
        _is_legacy_python_blank_non_whitelist(cb, sb, set(_blank_wl_terms(cb, i, wl_entries)), has_wl)
        for i, (cb, sb) in enumerate(zip(curr_blanks, seed_blanks))
    )


def _merge_one_python_blank(cb: Any, sb: dict, approved: list[str], has_wl: bool) -> dict:
    if not isinstance(cb, dict) or not _blank_answer_set(cb):
        return copy.deepcopy(sb)
    if _is_legacy_python_blank_non_whitelist(cb, sb, set(approved), has_wl):
        return copy.deepcopy(cb)
    item = copy.deepcopy(sb)
    extras = approved if has_wl else cb.get("answers") or []
    item["answers"] = _merge_unique_list(list(sb.get("answers") or []), extras)
    return item


def _merge_python_blanks_preserving_manual(existing_ans: Any, incoming_ans: dict, wl_entries: dict[str, list[str]]) -> dict:
    if not isinstance(existing_ans, dict) or not isinstance(incoming_ans.get("blanks"), list):
        return copy.deepcopy(existing_ans)
    curr_blanks, seed_blanks = existing_ans.get("blanks"), incoming_ans["blanks"]
    if not isinstance(curr_blanks, list) or len(curr_blanks) != len(seed_blanks):
        return copy.deepcopy(existing_ans)
    has_wl = bool(wl_entries)
    merged = [
        _merge_one_python_blank(cb, sb, _blank_wl_terms(cb, i, wl_entries), has_wl)
        for i, (cb, sb) in enumerate(zip(curr_blanks, seed_blanks))
    ]
    return {**incoming_ans, "blanks": merged}


def _is_legacy_python_answer_manual(curr_val: Any, seed_val: Any) -> bool:
    curr_blanks = curr_val.get("blanks") if isinstance(curr_val, dict) else None
    if not isinstance(curr_blanks, list) or not curr_blanks or any(not _blank_answer_set(b) for b in curr_blanks):
        return False
    seed_blanks = seed_val.get("blanks") if isinstance(seed_val, dict) else None
    if not isinstance(seed_blanks, list) or len(curr_blanks) != len(seed_blanks):
        return True
    return any(not _is_blank_seed_subset(cb, sb) for cb, sb in zip(curr_blanks, seed_blanks))


def _split_synonym_set(val: Any) -> set[str]:
    text = str(val if val is not None else "").strip()
    return {p.strip().lower() for p in _split_std_synonyms(text) if p.strip()} if text else set()


def _merge_synonym_parts(seed_val: str, old_val: str) -> str:
    seed_txt = seed_val.strip()
    seed_syns = _split_synonym_set(seed_txt)
    old_parts = [p.strip() for p in old_val.split("、") if p.strip()]
    extras = [p for p in old_parts if not _split_synonym_set(p).issubset(seed_syns)]
    if not extras:
        return seed_val
    return "、".join(_merge_unique_list([seed_txt] if seed_txt else [], extras))


def _merge_one_comp_fill(sub: dict, prev: dict, wl_entries: dict[str, list[str]] | None = None) -> dict:
    seed_raw, old_raw = sub.get("answer"), prev.get("answer")
    seed_list = seed_raw if isinstance(seed_raw, list) else [str(seed_raw or "")]
    if wl_entries is None:
        old_list = old_raw if isinstance(old_raw, list) else [str(old_raw or "")]
    else:
        sub_no = int(sub.get("sub_number", 0))
        old_list = ["、".join(wl_entries.get(f"{sub_no}:{i}", [])) for i in range(1, len(seed_list) + 1)]
    combined = [
        _merge_synonym_parts(str(s_val or ""), str(old_list[idx] if idx < len(old_list) else ""))
        for idx, s_val in enumerate(seed_list)
    ]
    return {**sub, "answer": combined if isinstance(seed_raw, list) else combined[0]}


def _merge_comp_fill_synonyms(
    existing_opts: Any, incoming_opts: Any, wl_entries: dict[str, list[str]] | None = None,
) -> Any:
    if not isinstance(existing_opts, list) or not isinstance(incoming_opts, list):
        return incoming_opts
    old_by_sub = {int(s.get("sub_number", 0)): s for s in existing_opts if isinstance(s, dict)}
    merged_subs: list[Any] = []
    for sub in incoming_opts:
        prev = old_by_sub.get(int(sub.get("sub_number", 0))) if isinstance(sub, dict) else None
        if isinstance(sub, dict) and sub.get("type") == "fill" and prev and prev.get("type") == "fill":
            merged_subs.append(_merge_one_comp_fill(sub, prev, wl_entries))
        else:
            merged_subs.append(sub)
    return merged_subs


def _is_empty_comp_answer(ans: Any) -> bool:
    if isinstance(ans, bool):
        return False
    if isinstance(ans, list):
        return not ans or any(not str(x if x is not None else "").strip() for x in ans)
    return not str(ans if ans is not None else "").strip()


def _has_incomplete_comp_sub(subs: Any) -> bool:
    if not isinstance(subs, list) or not subs:
        return True
    return any(not isinstance(sub, dict) or _is_empty_comp_answer(sub.get("answer")) for sub in subs)


def _fill_comp_answer_gaps(current: Any, seed: Any) -> Any:
    if seed is None or not _is_empty_comp_answer(current):
        return current
    if isinstance(current, list) and isinstance(seed, list) and len(current) == len(seed):
        return [new if _is_empty_comp_answer(old) else old for old, new in zip(current, seed)]
    if isinstance(current, list) and any(not _is_empty_comp_answer(part) for part in current):
        return current
    return seed


def _fill_legacy_comp_gaps(existing_opts: Any, incoming_opts: Any) -> Any:
    if not isinstance(existing_opts, list) or not existing_opts:
        return incoming_opts
    if not isinstance(incoming_opts, list):
        return existing_opts
    seed_by_sub = {(sub.get("sub_number"), sub.get("type")): sub.get("answer") for sub in incoming_opts}
    result = []
    for sub in existing_opts:
        if not isinstance(sub, dict):
            result.append(sub)
        else:
            seed = seed_by_sub.get((sub.get("sub_number"), sub.get("type")))
            result.append({**sub, "answer": _fill_comp_answer_gaps(sub.get("answer"), seed)})
    return result


def _comp_fill_answer_is_subset(curr_ans: Any, seed_ans: Any) -> bool:
    c_list = curr_ans if isinstance(curr_ans, list) else [curr_ans]
    s_list = seed_ans if isinstance(seed_ans, list) else [seed_ans]
    if not c_list or len(c_list) != len(s_list):
        return False
    return all(
        bool(c_set := _split_synonym_set(ca)) and c_set.issubset(_split_synonym_set(sa))
        for ca, sa in zip(c_list, s_list)
    )


def _comp_sub_meta_key(sub: dict) -> tuple[Any, ...]:
    return (
        sub.get("sub_number"),
        sub.get("type"),
        sub.get("score"),
        str(sub.get("stem") or "").strip(),
        str(sub.get("prompt") or "").strip(),
        _field_digest(sub.get("options") or []),
        _field_digest(sub.get("choices") or []),
    )


def _is_comp_sub_seed_compatible(c_sub: Any, s_sub: Any) -> bool:
    if not isinstance(c_sub, dict) or not isinstance(s_sub, dict) or _comp_sub_meta_key(c_sub) != _comp_sub_meta_key(s_sub):
        return False
    if c_sub.get("type") == "fill":
        return _comp_fill_answer_is_subset(c_sub.get("answer"), s_sub.get("answer"))
    return _field_digest(c_sub.get("answer")) == _field_digest(s_sub.get("answer"))


def _comp_blank_wl_syns(wl_entries: dict[str, list[str]], key: str) -> set[str]:
    out: set[str] = set()
    for term in wl_entries.get(key) or []:
        out |= _split_synonym_set(term)
    return out


def _is_comp_fill_sub_non_whitelist_edit(c_sub: dict, s_sub: dict, wl_entries: dict[str, list[str]]) -> bool:
    c_raw, s_raw = c_sub.get("answer"), s_sub.get("answer")
    c_list = c_raw if isinstance(c_raw, list) else [c_raw]
    s_list = s_raw if isinstance(s_raw, list) else [s_raw]
    if len(c_list) != len(s_list):
        return True
    sub_no, has_wl = int(c_sub.get("sub_number", 0)), bool(wl_entries)
    for idx, (ca, sa) in enumerate(zip(c_list, s_list), start=1):
        c_syns, s_syns = _split_synonym_set(ca), _split_synonym_set(sa)
        if not c_syns:
            continue
        if has_wl:
            base_syns = c_syns - _comp_blank_wl_syns(wl_entries, f"{sub_no}:{idx}")
            if base_syns and not base_syns.issubset(s_syns):
                return True
        elif not (c_syns & s_syns):
            return True
    return False


def _is_comp_sub_non_whitelist_edit(c_sub: Any, s_sub: Any, wl_entries: dict[str, list[str]]) -> bool:
    if not isinstance(c_sub, dict) or not isinstance(s_sub, dict):
        return True
    if _is_empty_comp_answer(c_sub.get("answer")):
        return False
    if _comp_sub_meta_key(c_sub) != _comp_sub_meta_key(s_sub):
        return True
    if c_sub.get("type") == "fill":
        return _is_comp_fill_sub_non_whitelist_edit(c_sub, s_sub, wl_entries)
    return _field_digest(c_sub.get("answer")) != _field_digest(s_sub.get("answer"))


def _has_legacy_comp_non_whitelist_edit(curr_val: Any, seed_val: Any, wl_entries: dict[str, list[str]]) -> bool:
    if not isinstance(curr_val, list) or not curr_val:
        return False
    if not isinstance(seed_val, list) or len(curr_val) != len(seed_val):
        return True
    return any(_is_comp_sub_non_whitelist_edit(c, s, wl_entries) for c, s in zip(curr_val, seed_val))


def _merge_one_comp_sub_preserving(c_sub: Any, s_sub: Any, wl_entries: dict[str, list[str]]) -> Any:
    if not isinstance(c_sub, dict) or _is_empty_comp_answer(c_sub.get("answer")):
        return copy.deepcopy(s_sub)
    if _is_comp_sub_non_whitelist_edit(c_sub, s_sub, wl_entries):
        return copy.deepcopy(c_sub)
    if isinstance(s_sub, dict) and s_sub.get("type") == "fill" and c_sub.get("type") == "fill":
        return _merge_one_comp_fill(s_sub, c_sub, wl_entries or None)
    return copy.deepcopy(s_sub)


def _merge_comp_options_preserving_manual(existing_opts: Any, incoming_opts: Any, wl_entries: dict[str, list[str]]) -> Any:
    if not isinstance(existing_opts, list) or not isinstance(incoming_opts, list) or len(existing_opts) != len(incoming_opts):
        return copy.deepcopy(existing_opts)
    return [_merge_one_comp_sub_preserving(c, s, wl_entries) for c, s in zip(existing_opts, incoming_opts)]


def _build_seed_sub_hashes(seed_vals: dict[str, Any], q_type: str, sec_type: str) -> dict[str, dict[str, str]]:
    out: dict[str, dict[str, str]] = {}
    if sec_type == "comprehensive" and isinstance(seed_vals.get("options_json"), list):
        out["options_json"] = {
            str(int(s.get("sub_number", i + 1))): _field_digest(s)
            for i, s in enumerate(seed_vals["options_json"])
            if isinstance(s, dict)
        }
    if q_type == "op_python" and isinstance(seed_vals.get("answer_json"), dict):
        blanks = seed_vals["answer_json"].get("blanks")
        if isinstance(blanks, list):
            out["answer_json"] = {
                str(int(b.get("index", i + 1))): _field_digest(b)
                for i, b in enumerate(blanks)
                if isinstance(b, dict)
            }
    return out


def _has_indexed_hash_diff(items: list[Any], key_field: str, prev_hashes: dict[str, str], skip_keys: set[str]) -> bool:
    for i, item in enumerate(items):
        key = str(int(item.get(key_field, i + 1))) if isinstance(item, dict) else str(i + 1)
        if key not in skip_keys and key in prev_hashes and _field_digest(item) != prev_hashes[key]:
            return True
    return False


def _has_non_wl_sub_hash_diff(
    fname: str, curr_val: Any, prev_sub_hashes: dict[str, str], wl_entries: dict[str, list[str]]
) -> bool:
    if not prev_sub_hashes:
        return False
    if fname == "options_json" and isinstance(curr_val, list):
        return _has_indexed_hash_diff(curr_val, "sub_number", prev_sub_hashes, {k.split(":")[0] for k in wl_entries})
    if fname == "answer_json" and isinstance(curr_val, dict) and isinstance(curr_val.get("blanks"), list):
        return _has_indexed_hash_diff(curr_val["blanks"], "index", prev_sub_hashes, set(wl_entries.keys()))
    return False


def _norm_stem_text(text: Any) -> str:
    return re.sub(r"\s+", "", _HTML_TAG_RE.sub("", str(text or ""))).rstrip(";；。:.：")


def _matches_uniform_split(raw_scores: list[float], total: float) -> bool:
    n = len(raw_scores)
    for digits in (1, 2):
        base = round(total / n, digits)
        expected = [base] * (n - 1) + [round(total - base * (n - 1), digits)]
        if all(abs(a - b) <= 1e-6 for a, b in zip(raw_scores, expected)):
            return True
    return False


def _is_uniform_step_scores(steps: list[dict], total_score: Any) -> bool:
    if not steps:
        return False
    raw_scores: list[float] = []
    for s in steps:
        val = s.get("score")
        if isinstance(val, bool) or not isinstance(val, (int, float)):
            return False
        raw_scores.append(float(val))
    totals = {10.0}
    if isinstance(total_score, (int, float)) and not isinstance(total_score, bool) and total_score > 0:
        totals.add(float(total_score))
    return any(_matches_uniform_split(raw_scores, total) for total in totals)


def _has_any_kw(text: str, kws: tuple[str, ...]) -> bool:
    return any(k in text for k in kws)


def _old_excel_auto_checks(desc: str) -> set[str]:
    return {tag for tag, kws in _EXCEL_OLD_TAG_RULES if _has_any_kw(desc, kws)} or {"data_change"}


def _new_excel_auto_checks(desc: str) -> set[str]:
    desc_unq = _EXCEL_QUOTED_RE.sub("", _EXCEL_COMPUTING_NOUNS_RE.sub("", desc))
    desc_fmt = re.sub(r"格式\s*[:：]?\s*\d", "", desc)
    desc_chart = _EXCEL_NON_CHART_TU_RE.sub("", desc)
    skip_formula = (
        ("筛选" in desc_unq and "分类汇总" not in desc_unq and not _has_any_kw(desc_unq, ("函数", "公式", "计算", "填充")))
        or ("分类汇总" in desc_unq and not _has_any_kw(desc_unq, ("函数", "公式")))
    )
    rules = (
        ("format", desc_fmt, _EXCEL_FORMAT_KWS, True),
        ("formula", desc_unq, _EXCEL_FORMULA_KWS, not skip_formula),
        ("sort", desc_unq, _EXCEL_SORT_KWS, True),
        ("filter", desc_unq, _EXCEL_FILTER_KWS, True),
        ("chart", desc_chart, _EXCEL_NEW_CHART_KWS, True),
        ("sheet_name", desc_unq, _EXCEL_SHEET_KWS, True),
    )
    return {tag for tag, txt, kws, ok in rules if ok and _has_any_kw(txt, kws)} or {"data_change"}


def _extract_step_checks(step: dict) -> set[str] | None:
    if "checks" in step:
        raw = step["checks"]
        return set(raw) if isinstance(raw, list) and raw and all(isinstance(c, str) for c in raw) else None
    if "check" in step:
        raw_c = step["check"]
        return {raw_c} if isinstance(raw_c, str) and raw_c else None
    return set()


def _step_desc_is_auto(desc: Any, norm_stems: list[str]) -> bool:
    if not isinstance(desc, str) or not desc.strip():
        return False
    norm_desc = _norm_stem_text(desc)
    return bool(norm_desc) and (norm_desc in _EXCEL_FALLBACK_STEP_DESCS or any(norm_desc in st for st in norm_stems if st))


def _step_checks_are_auto(step: dict, desc: str) -> bool:
    checks = _extract_step_checks(step)
    if checks is None or not checks.issubset(_EXCEL_AUTO_CHECKS):
        return False
    if not checks:
        return True
    old_tags, new_tags = _old_excel_auto_checks(desc), _new_excel_auto_checks(desc)
    old_no_sheet = old_tags - {"sheet_name"}
    return checks in (old_tags, new_tags) or (bool(old_no_sheet) and checks == old_no_sheet)


def _is_auto_excel_step(step: Any, expected_idx: int, norm_stems: list[str]) -> bool:
    if not isinstance(step, dict) or not set(step.keys()).issubset(_EXCEL_AUTO_STEP_KEYS) or step.get("index") != expected_idx:
        return False
    desc = step.get("desc")
    return _step_desc_is_auto(desc, norm_stems) and _step_checks_are_auto(step, str(desc))


def _is_legacy_auto_excel_steps(steps: Any, stems: tuple[str, ...], total_score: Any) -> bool:
    if not isinstance(steps, list) or not steps:
        return False
    norm_stems = [_norm_stem_text(s) for s in stems if s]
    return _is_uniform_step_scores(steps, total_score) and all(
        _is_auto_excel_step(st, idx, norm_stems) for idx, st in enumerate(steps, start=1)
    )


def _is_auto_excel_keyword(kw: Any, seed_set: set[str], norm_stems: list[str]) -> bool:
    if not isinstance(kw, str) or not kw.strip():
        return False
    kl, kn = kw.strip().lower(), _norm_stem_text(kw)
    return kl in seed_set or kl in _EXCEL_AUTO_KEYWORDS_LOWER or any(kn and kn in st for st in norm_stems)


def _is_auto_excel_keywords(kws: Any, seed_kws: Any, norm_stems: list[str]) -> bool:
    if kws is None:
        return True
    if not isinstance(kws, list):
        return False
    seed_set = {str(k).strip().lower() for k in (seed_kws or []) if isinstance(k, str)}
    return all(_is_auto_excel_keyword(kw, seed_set, norm_stems) for kw in kws)


def _is_legacy_auto_excel_rubric(curr_clean: Any, seed_val: Any, stems: tuple[str, ...], total_score: Any) -> bool:
    if not isinstance(curr_clean, dict) or not isinstance(seed_val, dict) or not set(curr_clean.keys()).issubset(_EXCEL_AUTO_RUBRIC_KEYS):
        return False
    norm_stems = [_norm_stem_text(s) for s in stems if s]
    if "steps" in curr_clean and not _is_legacy_auto_excel_steps(curr_clean["steps"], stems, total_score):
        return False
    if "expected_keywords" in curr_clean and not _is_auto_excel_keywords(
        curr_clean["expected_keywords"], seed_val.get("expected_keywords"), norm_stems
    ):
        return False
    return all(
        _field_digest(curr_clean[k]) == _field_digest(seed_val.get(k))
        for k in ("target_sheets", "check_points")
        if k in curr_clean
    )


def _is_legacy_auto_excel_analysis(curr_analysis: str, curr_rubric: Any, stems: tuple[str, ...], total_score: Any) -> bool:
    if not isinstance(curr_rubric, dict):
        return False
    steps = curr_rubric.get("steps")
    if not _is_legacy_auto_excel_steps(steps, stems, total_score):
        return False
    header, _, body = curr_analysis.strip().partition("\n")
    header = header.strip()
    if header != "### Excel 表格操作采分点说明" and not (header.startswith("### WPS 表格（") and header.endswith("）评分要点")):
        return False
    expected_body = "\n".join(f"{s['index']}. {s['desc']}（{s['score']} 分）" for s in steps)
    return body.strip() == expected_body.strip()


def _is_legacy_rubric_manual(
    curr_clean: Any, seed_val: Any, q_type: str = "", stems: tuple[str, ...] = (), total_score: Any = 10
) -> bool:
    if not curr_clean:
        return False
    if not isinstance(curr_clean, dict) or not isinstance(seed_val, dict):
        return True
    if q_type == "op_excel" and _is_legacy_auto_excel_rubric(curr_clean, seed_val, stems, total_score):
        return False
    for k, v in curr_clean.items():
        if k not in seed_val or _field_digest(v) != _field_digest(seed_val[k]):
            return True
    return any(k not in _OFFICE_BASELINE_KEYS and k not in curr_clean for k in seed_val)


def _merge_manual_rubric(existing_rubric: Any, incoming_rubric: Any) -> Any:
    if not existing_rubric:
        return incoming_rubric
    if not isinstance(existing_rubric, dict) or not isinstance(incoming_rubric, dict):
        return copy.deepcopy(existing_rubric)
    merged = copy.deepcopy(existing_rubric)
    for key in _OFFICE_BASELINE_KEYS:
        if key in incoming_rubric and key not in merged:
            merged[key] = copy.deepcopy(incoming_rubric[key])
    return merged
