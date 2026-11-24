"""信息技术会考「确定性规则 + AI 智能体」双层混合判分引擎统一入口"""

import json
import re
from typing import Any, Optional

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.it.exam import ItExamQuestion
from app.services.it_exam.grading_office import (
    MAX_UNCOMPRESSED_BYTES,
    MAX_ZIP_MEMBERS,
    _analyze_excel_bytes_in_memory,
    _extract_accdb_tokens_in_memory,
    _unpack_and_validate_office_bytes,
    grade_uploaded_office_file,
)
from app.services.it_exam.grading_python import (
    _ast_equivalent,
    _call_ai_grading_agent,
    _clamp_reviewed_component_score,
    _extract_comparable_ast_node,
    _extract_json_dict_from_text,
    _nodes_equivalent,
    _norm_code_expr,
    grade_choice_question,
    grade_python_question,
    rescale_sub_items,
    scale_question_score,
)

__all__ = [
    "MAX_UNCOMPRESSED_BYTES",
    "MAX_ZIP_MEMBERS",
    "SYNONYM_GROUPS",
    "_analyze_excel_bytes_in_memory",
    "_ast_equivalent",
    "_call_ai_grading_agent",
    "_extract_accdb_tokens_in_memory",
    "_extract_comparable_ast_node",
    "_extract_json_dict_from_text",
    "_is_synonym_match",
    "_nodes_equivalent",
    "_norm_code_expr",
    "_norm_fill_text",
    "_parse_bool_answer",
    "_split_std_synonyms",
    "_unpack_and_validate_office_bytes",
    "grade_choice_question",
    "grade_comprehensive_question",
    "grade_python_question",
    "grade_uploaded_office_file",
]


def _norm_fill_text(val: str) -> str:
    s = (val or "").strip().lower()
    return re.sub(r"[\s　()（）【】\"'“”‘’。，、；：？！.,;:?!]", "", s)


SYNONYM_GROUPS = [
    {"dns", "域名", "域名解析", "dns服务器", "域名服务器"},
    {"防火墙", "网络防火墙", "硬件防火墙"},
    {"lan", "局域网"},
    {"wan", "广域网"},
    {"man", "城域网"},
    {"wlan", "无线局域网", "wifi"},
    {"应用", "应用层"},
    {"感知", "感知层"},
    {"网络", "网络层"},
    {"折线图", "折线"},
    {"柱形图", "柱状图"},
    {"饼图", "扇形图"},
    {"软件系统", "软件"},
    {"存储器", "内存储器", "内存"},
    {"运算器", "算术逻辑单元"},
    {"cs", "c/s", "客户端服务器", "客户端/服务器", "客户机服务器", "客户机/服务器", "cs结构", "c/s结构"},
    {"bs", "b/s", "浏览器服务器", "浏览器/服务器", "bs结构", "b/s结构"},
    {"p2p", "点对点", "点对点结构", "p2p结构"},
    {"复杂", "复杂系统"},
]

_PROTECTED_SLASH_TERMS = ("c/s", "b/s", "tcp/ip", "http/https", "i/o", "a/d", "d/a")


def _split_std_synonyms(std: str) -> list[str]:
    """切分标准答案中的多个同义候选词（支持 '、'、'/'、'或'，同时保护 C/S、B/S、TCP/IP 等专有斜杠词）"""
    s = (std or "").strip()
    if not s:
        return []
    protected = s
    placeholders: dict[str, str] = {}
    for idx, term in enumerate(_PROTECTED_SLASH_TERMS):
        pat = re.compile(re.escape(term), re.I)
        if pat.search(protected):
            ph = f"__SLASH_TERM_{idx}__"
            placeholders[ph] = term
            protected = pat.sub(ph, protected)
    raw_parts = re.split(r"[、，,;；/]|(?:\s+或\s+)", protected)
    result: list[str] = []
    for pt in raw_parts:
        restored = pt.strip()
        for ph, term in placeholders.items():
            restored = restored.replace(ph, term)
        if restored:
            result.append(restored)
    return result or [s]


def _is_synonym_match(stu: str, std: str) -> bool:
    n_stu = _norm_fill_text(stu)
    n_std = _norm_fill_text(std)
    if not n_stu or not n_std:
        return False
    if n_stu == n_std:
        return True
    for alt in _split_std_synonyms(std):
        n_alt = _norm_fill_text(alt)
        if not n_alt:
            continue
        if n_stu == n_alt:
            return True
        for grp in SYNONYM_GROUPS:
            norm_grp = {_norm_fill_text(g) for g in grp}
            if n_stu in norm_grp and n_alt in norm_grp:
                return True
    return False


def _parse_bool_answer(val: Any) -> Optional[bool]:
    if isinstance(val, bool):
        return val
    s_txt = str(val or "").strip().lower()
    if s_txt in ("true", "对", "正确", "t", "1", "yes", "√"):
        return True
    if s_txt in ("false", "错", "错误", "f", "0", "no", "×"):
        return False
    return None


def _remap_zero_based_comp_dict(raw_map: dict[str, Any], sub_nums: list[int]) -> dict[str, Any]:
    if "0" not in raw_map or not sub_nums or min(sub_nums) < 1:
        return raw_map
    return {str(sub_no): raw_map[str(idx)] for idx, sub_no in enumerate(sub_nums) if str(idx) in raw_map}


def _normalize_comp_student_map(student_answer: Any, subs: Optional[list[dict]] = None) -> dict[str, Any]:
    sub_nums = [int(s.get("sub_number", i + 1)) for i, s in enumerate(subs or [])]
    if isinstance(student_answer, dict):
        raw_map = {str(k).strip(): v for k, v in student_answer.items()}
        return _remap_zero_based_comp_dict(raw_map, sub_nums)
    if isinstance(student_answer, list):
        return {
            str(sub_nums[idx] if idx < len(sub_nums) else idx + 1): v
            for idx, v in enumerate(student_answer)
        }
    return {}


def _to_choice_set(val: Any, *, filter_letters: bool = False) -> set[str]:
    if isinstance(val, list):
        return {str(x).strip().upper() for x in val if str(x).strip()}
    text = str(val or "").upper()
    return {c for c in text if c in "ABCDEF"} if filter_letters else {c.strip() for c in text if c.strip()}


def _grade_comp_multiple(stu_val: Any, std_ans: Any, max_sc: float) -> tuple[bool, float]:
    stu_set = _to_choice_set(stu_val, filter_letters=True)
    std_set = _to_choice_set(std_ans)
    if stu_set == std_set and std_set:
        return True, max_sc
    if stu_set and stu_set.issubset(std_set):
        return False, max(1, max_sc // 2) if max_sc.is_integer() else max_sc / 2
    return False, 0


def _extract_dict_fill_part(stu_val: dict, idx: int) -> str:
    labels = "①②③④⑤⑥⑦⑧"
    raw = stu_val.get(str(idx + 1))
    if not raw and idx < len(labels):
        raw = stu_val.get(labels[idx])
    return str(raw or "").strip()


def _extract_comp_fill_parts(stu_val: Any, std_len: int) -> list[str]:
    if isinstance(stu_val, list):
        return [str(x or "").strip() for x in stu_val]
    if isinstance(stu_val, dict):
        return [_extract_dict_fill_part(stu_val, i) for i in range(std_len)]
    raw_s = str(stu_val or "").strip()
    if not raw_s:
        return []
    if std_len == 1:
        return [raw_s]
    parts = re.split(r"[，,；;、]", raw_s) if re.search(r"[，,；;、]", raw_s) else raw_s.split()
    return [p.strip() for p in parts if p.strip()]


def _grade_comp_fill(stu_val: Any, std_ans: Any, max_sc: float) -> tuple[bool, float]:
    std_parts = std_ans if isinstance(std_ans, list) else [str(std_ans or "")]
    if not std_parts:
        return False, 0
    stu_parts = _extract_comp_fill_parts(stu_val, len(std_parts))
    hit_count = sum(
        1
        for p_i, std_p in enumerate(std_parts)
        if _is_synonym_match(stu_parts[p_i] if p_i < len(stu_parts) else "", str(std_p))
    )
    if hit_count == len(std_parts):
        return True, max_sc
    if hit_count > 0:
        partial = max_sc * hit_count / len(std_parts)
        return False, int(partial + 0.5) if max_sc.is_integer() else partial
    return False, 0


def _grade_one_comp_sub(
    idx: int,
    sub: dict,
    stu_map: dict[str, Any],
    default_tag: Optional[str],
    unmatched_fills: list[dict],
) -> dict:
    sub_no = int(sub.get("sub_number", idx + 1))
    st = sub.get("type", "single")
    max_sc = float(sub.get("score", 4))
    std_ans = sub.get("answer")
    stu_val = stu_map.get(str(sub_no))

    if st == "single":
        stu_txt = str(stu_val or "").strip().upper()
        std_txt = str(std_ans or "").strip().upper()
        is_corr = bool(std_txt) and stu_txt == std_txt
        sc = max_sc if is_corr else 0
    elif st == "judge":
        stu_b, std_b = _parse_bool_answer(stu_val), _parse_bool_answer(std_ans)
        is_corr = stu_b is not None and std_b is not None and stu_b == std_b
        sc = max_sc if is_corr else 0
    elif st == "multiple":
        is_corr, sc = _grade_comp_multiple(stu_val, std_ans, max_sc)
    else:
        is_corr, sc = _grade_comp_fill(stu_val, std_ans, max_sc)
        if not is_corr and stu_val:
            unmatched_fills.append(
                {
                    "sub_number": sub_no,
                    "stem": sub.get("stem"),
                    "std": std_ans,
                    "stu": stu_val,
                    "max_score": max_sc,
                }
            )

    return {
        "sub_number": sub_no,
        "type": st,
        "student_answer": stu_val,
        "correct_answer": std_ans,
        "earned_score": sc,
        "max_score": max_sc,
        "is_correct": is_corr,
        "explanation": sub.get("explanation") or "",
        "knowledge_point": sub.get("knowledge_point") or default_tag,
    }


async def _apply_comp_ai_review(
    db: AsyncSession,
    question: ItExamQuestion,
    sub_results: list[dict],
    unmatched_fills: list[dict],
    agent_id: Optional[int],
) -> None:
    if not unmatched_fills or not agent_id:
        return
    prompt = f"""你是一位高中信息技术阅卷教师。请判断以下综合分析填空小题的学生答案是否与参考答案语义等价。

【阅读材料】
{question.stem_md}

【待复核填空小题】
{json.dumps(unmatched_fills, ensure_ascii=False, indent=2)}

只输出 JSON 格式：
{{"scores": {{"小题号": 原始得分数字（可含小数）}}, "feedback": "简短点评"}}"""
    ai_res = await _call_ai_grading_agent(db, agent_id, prompt)
    if not ai_res or not isinstance(ai_res.get("scores"), dict):
        return
    scores_map = ai_res["scores"]
    for sr in sub_results:
        k = str(sr["sub_number"])
        if k in scores_map and not sr["is_correct"]:
            sr["earned_score"] = _clamp_reviewed_component_score(scores_map[k], sr["earned_score"], sr["max_score"])
            sr["is_correct"] = sr["earned_score"] == sr["max_score"]


async def grade_comprehensive_question(
    db: AsyncSession,
    question: ItExamQuestion,
    student_answer: Any,
    agent_id: Optional[int] = None,
) -> dict:
    """判分综合分析大题（20分，含单选/多选/判断/填空/列表子题 + AI 语义复核）"""
    subs: list[dict] = question.options_json or []
    stu_map = _normalize_comp_student_map(student_answer, subs)
    unmatched_fills: list[dict] = []
    sub_results = [
        _grade_one_comp_sub(idx, sub, stu_map, question.knowledge_tag, unmatched_fills)
        for idx, sub in enumerate(subs)
    ]
    await _apply_comp_ai_review(db, question, sub_results, unmatched_fills, agent_id)

    raw_max = sum(sr["max_score"] for sr in sub_results)
    raw_earned = sum(sr["earned_score"] for sr in sub_results)
    earned_val, max_sc, is_all_correct = scale_question_score(raw_earned, raw_max, question.score)
    rescale_sub_items(sub_results, raw_earned, raw_max, max_sc, earned_val)

    return {
        "question_id": question.id,
        "section_type": "comprehensive",
        "question_type": "composite",
        "earned_score": earned_val,
        "max_score": max_sc,
        "is_correct": is_all_correct,
        "sub_results": sub_results,
        "feedback": "综合分析全部答对！" if is_all_correct else f"综合分析共得 {earned_val}/{max_sc} 分。",
        "analysis_md": question.analysis_md or "",
        "knowledge_tag": question.knowledge_tag,
    }
