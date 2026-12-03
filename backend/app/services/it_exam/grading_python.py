"""信息技术会考判分引擎：单选、Python AST 等价规则与 AI 复核助手"""

import ast
import json
import math
import re
from typing import Any, Optional

from loguru import logger
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.it.exam import ItExamQuestion

_REV_COMPARE_PAIRS = {
    (ast.Eq, ast.Eq),
    (ast.NotEq, ast.NotEq),
    (ast.Lt, ast.Gt),
    (ast.Gt, ast.Lt),
    (ast.LtE, ast.GtE),
    (ast.GtE, ast.LtE),
}


def _consume_quoted_literal(s: str, start: int) -> tuple[str, int]:
    quote = s[start]
    lit = ['"']
    i = start + 1
    n = len(s)
    while i < n and s[i] != quote:
        if s[i] == "\\" and i + 1 < n:
            lit.append(s[i : i + 2])
            i += 2
        else:
            lit.append(s[i])
            i += 1
    lit.append('"')
    return "".join(lit), i + 1


def _is_ident_char(ch: str) -> bool:
    return bool(ch) and (ch.isalnum() or ch == "_")


def _norm_code_expr(expr: str) -> str:
    """规范化代码短句：保留字符串字面量内部空格与标识符词边界，折叠多余空白并统一引号"""
    s = (expr or "").strip()
    if s.endswith(":"):
        s = s[:-1].strip()
    s = s.replace("“", '"').replace("”", '"').replace("‘", "'").replace("’", "'")

    out: list[str] = []
    i = 0
    n = len(s)
    while i < n:
        ch = s[i]
        if ch in ('"', "'"):
            lit, i = _consume_quoted_literal(s, i)
            out.append(lit)
        elif ch.isspace():
            while i < n and s[i].isspace():
                i += 1
            prev_ch = out[-1][-1] if out else ""
            next_ch = s[i] if i < n else ""
            if _is_ident_char(prev_ch) and _is_ident_char(next_ch):
                out.append(" ")
        else:
            out.append(ch)
            i += 1
    return "".join(out)


def _unwrap_parsed_stmt(stmt: ast.stmt, cand: str) -> Any:
    if isinstance(stmt, ast.FunctionDef) and stmt.body:
        stmt = stmt.body[0]
    if isinstance(stmt, ast.If) and cand.startswith("if True:"):
        if stmt.orelse:
            if len(stmt.orelse) == 1 and isinstance(stmt.orelse[0], ast.If):
                return ("elif", stmt.orelse[0].test)
            return ("else",)
    if isinstance(stmt, ast.If):
        return ("if", stmt.test)
    if isinstance(stmt, ast.While):
        return ("while", stmt.test)
    if isinstance(stmt, ast.For):
        return ("for", stmt.target, stmt.iter)
    if isinstance(stmt, ast.Return):
        return ("return", stmt.value)
    return stmt


def _extract_comparable_ast_node(code_fragment: str) -> Any:
    """将表达式或语句子句（如 elif x < 1:、else:、while cond:、return expr、s += 1）解析为可比对的 AST 节点"""
    clean = (code_fragment or "").strip()
    if not clean:
        return None
    no_colon = clean[:-1].strip() if clean.endswith(":") else clean

    try:
        return ast.parse(no_colon, mode="eval").body
    except SyntaxError:
        pass

    candidates = (
        no_colon,
        f"{no_colon}:\n    pass",
        f"if True:\n    pass\n{no_colon}:\n    pass",
        f"def _f():\n    {no_colon}",
    )
    for cand in candidates:
        try:
            mod = ast.parse(cand, mode="exec")
            if mod.body:
                return _unwrap_parsed_stmt(mod.body[-1], cand)
        except SyntaxError:
            continue
    return None


_NON_NUMERIC_CALLS = frozenset({"str", "chr", "repr", "input", "list", "tuple", "format", "bytes"})
_NON_NUMERIC_METHODS = frozenset({"join", "format", "strip", "lstrip", "rstrip", "upper", "lower", "replace", "split"})
_NUMERIC_CALLS = frozenset({"int", "float", "len", "abs", "round", "ord", "sum", "pow"})


def _is_provably_non_numeric(node: ast.AST) -> bool:
    if isinstance(node, ast.Constant):
        return isinstance(node.value, (str, bytes))
    if isinstance(node, (ast.JoinedStr, ast.List, ast.Tuple, ast.ListComp)):
        return True
    if isinstance(node, ast.Call):
        if isinstance(node.func, ast.Name) and node.func.id in _NON_NUMERIC_CALLS:
            return True
        if isinstance(node.func, ast.Attribute) and node.func.attr in _NON_NUMERIC_METHODS:
            return True
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add):
        return _is_provably_non_numeric(node.left) or _is_provably_non_numeric(node.right)
    return False


def _is_provably_numeric(node: ast.AST) -> bool:
    if isinstance(node, ast.Constant):
        return isinstance(node.value, (int, float, complex)) and not isinstance(node.value, bool)
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
        return True
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
        return node.func.id in _NUMERIC_CALLS
    if isinstance(node, ast.BinOp):
        if isinstance(node.op, (ast.Sub, ast.Div, ast.FloorDiv, ast.Mod, ast.Pow)):
            return True
        if isinstance(node.op, ast.Add):
            return _is_commutative_add(node.left, node.right)
        if isinstance(node.op, ast.Mult):
            return _is_provably_numeric(node.left) and _is_provably_numeric(node.right)
    return False


def _is_commutative_add(left: ast.AST, right: ast.AST) -> bool:
    """仅当至少一侧可证明为数值且两侧均非字符串/序列时，才允许 + 交换律"""
    if _is_provably_non_numeric(left) or _is_provably_non_numeric(right):
        return False
    return _is_provably_numeric(left) or _is_provably_numeric(right)


def _binop_commutative_eq(node_a: ast.AST, node_b: ast.AST) -> bool:
    if not (isinstance(node_a, ast.BinOp) and isinstance(node_b, ast.BinOp)):
        return False
    if type(node_a.op) is not type(node_b.op):
        return False
    if isinstance(node_a.op, ast.Add):
        if not (_is_commutative_add(node_a.left, node_a.right) and _is_commutative_add(node_b.left, node_b.right)):
            return False
    elif not isinstance(node_a.op, (ast.Mult, ast.BitOr, ast.BitAnd)):
        return False
    return _nodes_equivalent(node_a.left, node_b.right) and _nodes_equivalent(node_a.right, node_b.left)


def _boolop_commutative_eq(node_a: ast.AST, node_b: ast.AST) -> bool:
    if not (isinstance(node_a, ast.BoolOp) and isinstance(node_b, ast.BoolOp)):
        return False
    if type(node_a.op) is not type(node_b.op):
        return False
    if len(node_a.values) != 2 or len(node_b.values) != 2:
        return False
    return _nodes_equivalent(node_a.values[0], node_b.values[1]) and _nodes_equivalent(
        node_a.values[1], node_b.values[0]
    )


def _compare_reversed_eq(node_a: ast.AST, node_b: ast.AST) -> bool:
    if not (isinstance(node_a, ast.Compare) and isinstance(node_b, ast.Compare)):
        return False
    if len(node_a.ops) != 1 or len(node_b.ops) != 1:
        return False
    if len(node_a.comparators) != 1 or len(node_b.comparators) != 1:
        return False
    pair = (type(node_a.ops[0]), type(node_b.ops[0]))
    if pair not in _REV_COMPARE_PAIRS:
        return False
    return _nodes_equivalent(node_a.left, node_b.comparators[0]) and _nodes_equivalent(
        node_a.comparators[0], node_b.left
    )


def _augassign_assign_eq(aug: ast.AugAssign, assign: ast.Assign) -> bool:
    if len(assign.targets) != 1 or not isinstance(assign.value, ast.BinOp):
        return False
    if type(aug.op) is not type(assign.value.op):
        return False
    target_str = ast.unparse(aug.target)
    if target_str != ast.unparse(assign.targets[0]):
        return False
    if target_str == ast.unparse(assign.value.left) and _nodes_equivalent(aug.value, assign.value.right):
        return True
    if target_str == ast.unparse(assign.value.right):
        if isinstance(aug.op, ast.Mult):
            return _nodes_equivalent(aug.value, assign.value.left)
        if isinstance(aug.op, ast.Add) and _is_commutative_add(assign.value.left, assign.value.right):
            return _nodes_equivalent(aug.value, assign.value.left)
    return False


def _tuples_equivalent(node_a: tuple, node_b: tuple) -> bool:
    if len(node_a) != len(node_b) or node_a[0] != node_b[0]:
        return False
    return all(_nodes_equivalent(x, y) for x, y in zip(node_a[1:], node_b[1:]))


def _augassign_pair_eq(node_a: ast.AST, node_b: ast.AST) -> bool:
    if isinstance(node_a, ast.AugAssign) and isinstance(node_b, ast.Assign):
        return _augassign_assign_eq(node_a, node_b)
    if isinstance(node_b, ast.AugAssign) and isinstance(node_a, ast.Assign):
        return _augassign_assign_eq(node_b, node_a)
    return False


def _nodes_equivalent(node_a: Any, node_b: Any) -> bool:
    if node_a is None or node_b is None:
        return False
    if isinstance(node_a, tuple) and isinstance(node_b, tuple):
        return _tuples_equivalent(node_a, node_b)
    if not (isinstance(node_a, ast.AST) and isinstance(node_b, ast.AST)):
        return False
    if ast.dump(node_a) == ast.dump(node_b):
        return True
    checkers = (_binop_commutative_eq, _boolop_commutative_eq, _compare_reversed_eq, _augassign_pair_eq)
    return any(fn(node_a, node_b) for fn in checkers)


def _ast_equivalent(expr_a: str, expr_b: str) -> bool:
    """判断两个 Python 表达式或短句在 AST 层面是否等价（含常见比较、交换律与语句级等价）"""
    a_clean = (expr_a or "").strip().rstrip(":")
    b_clean = (expr_b or "").strip().rstrip(":")
    if not a_clean or not b_clean:
        return False
    if _norm_code_expr(a_clean) == _norm_code_expr(b_clean):
        return True
    return _nodes_equivalent(_extract_comparable_ast_node(a_clean), _extract_comparable_ast_node(b_clean))


def _extract_json_dict_from_text(raw: str) -> Optional[dict]:
    """从大模型返回文本中稳健提取 JSON 对象（优先 ```json 代码块，其次用 JSONDecoder 扫描最后一个合法对象）"""
    if not raw:
        return None
    for m_code in re.finditer(r"```(?:json)?\s*(\{.*?\})\s*```", raw, re.S | re.I):
        try:
            parsed = json.loads(m_code.group(1))
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            continue

    decoder = json.JSONDecoder()
    last_valid: Optional[dict] = None
    for idx, ch in enumerate(raw):
        if ch == "{":
            try:
                obj, _ = decoder.raw_decode(raw[idx:])
                if isinstance(obj, dict):
                    last_valid = obj
            except Exception:
                continue
    return last_valid


async def _call_ai_grading_agent(
    db: AsyncSession,
    agent_id: Optional[int],
    prompt: str,
) -> Optional[dict]:
    """安全调用绑定的 AI 阅卷智能体，解析 JSON 结果；超时或异常时平滑回退 None"""
    if not agent_id or db is None:
        return None
    try:
        from app.services.agents.chat_blocking import run_agent_chat_blocking

        raw = await run_agent_chat_blocking(db, agent_id=agent_id, message=prompt, allow_inactive=True)
        return _extract_json_dict_from_text(raw or "")
    except Exception as exc:
        logger.warning(f"IT Exam AI grading fallback triggered: {exc}")
        return None


def grade_choice_question(question: ItExamQuestion, student_answer: Any) -> dict:
    """判分单选题（2分）"""
    std_ans = str((question.answer_json or {}).get("answer", "")).strip().upper()
    stu_ans = str(student_answer or "").strip().upper()
    is_correct = bool(std_ans and stu_ans == std_ans)
    earned = question.score if is_correct else 0
    return {
        "question_id": question.id,
        "section_type": "choice",
        "question_type": question.question_type,
        "earned_score": earned,
        "max_score": question.score,
        "is_correct": is_correct,
        "student_answer": stu_ans,
        "correct_answer": std_ans,
        "feedback": "回答正确！" if is_correct else f"回答错误，标准答案为 {std_ans}。",
        "analysis_md": question.analysis_md or "",
        "knowledge_tag": question.knowledge_tag,
    }


def _normalize_python_student_map(student_answer: Any) -> dict[str, str]:
    stu_map: dict[str, str] = {}
    if isinstance(student_answer, dict):
        for k, v in student_answer.items():
            stu_map[str(k).strip()] = str(v or "").strip()
    elif isinstance(student_answer, list):
        for idx, v in enumerate(student_answer):
            stu_map[str(idx + 1)] = str(v or "").strip()
    return stu_map


def _grade_single_python_blank(b: dict, stu_map: dict[str, str]) -> dict:
    idx_str = str(b.get("index", 1))
    label = b.get("label", "①")
    max_sc = float(b.get("score", 3))
    accepted = [str(a) for a in (b.get("answers") or [])]
    stu_val = stu_map.get(idx_str) or stu_map.get(label) or ""
    matched = any(_ast_equivalent(stu_val, std_val) for std_val in accepted)
    sc = max_sc if matched else 0
    comment = "匹配标准答案" if matched else ("未填写" if not stu_val else "与标准答案不一致")
    return {
        "index": b.get("index", 1),
        "label": label,
        "student_value": stu_val,
        "expected_values": accepted,
        "earned_score": sc,
        "max_score": max_sc,
        "is_correct": matched,
        "comment": comment,
    }


def _resolve_ai_blank_score(raw_scores: Any, br: dict, i: int, total_len: int, unmatched_indices: list[int]) -> Any:
    if isinstance(raw_scores, dict):
        return raw_scores.get(str(br["index"])) or raw_scores.get(br["label"])
    if isinstance(raw_scores, list):
        if len(raw_scores) == total_len:
            return raw_scores[i]
        if len(raw_scores) == len(unmatched_indices) and i in unmatched_indices:
            return raw_scores[unmatched_indices.index(i)]
    return None


def _resolve_ai_blank_comment(ai_comments: Any, br: dict, idx: int) -> str:
    if isinstance(ai_comments, list) and idx < len(ai_comments):
        return str(ai_comments[idx] or "").strip()
    if isinstance(ai_comments, dict):
        return str(ai_comments.get(str(br["index"])) or ai_comments.get(br["label"]) or "").strip()
    return ""


def _clamp_reviewed_component_score(candidate: Any, earned: float, maximum: float) -> float:
    """复核不得降低确定性得分，也不得超过该子项的原始权重。"""
    try:
        value = float(candidate)
    except (ValueError, TypeError, OverflowError):
        return earned
    return max(earned, min(value, maximum)) if math.isfinite(value) else earned


def _apply_one_python_ai_blank(
    br: dict, idx: int, total_len: int, unmatched: list[int], raw_scores: Any, ai_comments: Any
) -> None:
    cand = _resolve_ai_blank_score(raw_scores, br, idx, total_len, unmatched)
    if cand is not None:
        br["earned_score"] = _clamp_reviewed_component_score(cand, br["earned_score"], br["max_score"])
        br["is_correct"] = br["earned_score"] == br["max_score"]
    c_txt = _resolve_ai_blank_comment(ai_comments, br, idx)
    if c_txt:
        br["comment"] = f"AI复核：{c_txt}"


def _apply_python_ai_result(blank_results: list[dict], ai_res: dict) -> str:
    raw_scores = ai_res.get("blank_scores")
    ai_comments = ai_res.get("blank_comments") or []
    unmatched = [i for i, br in enumerate(blank_results) if not br["is_correct"] and br["student_value"]]
    for i in unmatched:
        _apply_one_python_ai_blank(blank_results[i], i, len(blank_results), unmatched, raw_scores, ai_comments)
    return str(ai_res.get("overall_feedback") or "").strip()


def _normalize_target_score(target_score: Any) -> tuple[int | float, bool]:
    raw = float(target_score or 0)
    if raw <= 0:
        return 0, False
    is_float = isinstance(target_score, float) and abs(raw - round(raw)) > 1e-9
    return (round(raw, 2), True) if is_float else (int(round(raw)), False)


def scale_question_score(raw_earned: float, raw_max: float, target_score: Any) -> tuple[int | float, int | float, bool]:
    """按题目顶层分值缩放得分：支持整数/浮点分值、score<=0 及部分得分防进位满分封顶"""
    max_sc, is_float = _normalize_target_score(target_score)
    if max_sc <= 0:
        return 0, 0, False
    if raw_max <= 0:
        return (0.0 if is_float else 0), max_sc, False
    if raw_earned >= raw_max - 1e-6:
        return max_sc, max_sc, True
    if is_float:
        scaled = round(max_sc * max(0.0, min(1.0, raw_earned / raw_max)), 2)
        if scaled >= max_sc - 1e-9:
            scaled = round(max(0.0, max_sc - 0.1), 2)
        return max(0.0, scaled), max_sc, False
    scaled_val = raw_earned if abs(raw_max - max_sc) <= 1e-6 else (raw_earned * max_sc / raw_max)
    earned = int(round(scaled_val))
    earned = max(0, min(max(0, int(max_sc) - 1), earned))
    return earned, max_sc, False


def _distribute_rounded(weights: list[float], target_total: float, digits: int = 2) -> list[float]:
    total_w = sum(weights)
    if total_w <= 0 or target_total <= 0:
        return [0.0] * len(weights)
    out = [round(target_total * w / total_w, digits) if w > 0 else 0.0 for w in weights]
    pos_indices = [i for i, w in enumerate(weights) if w > 0]
    if pos_indices:
        adj_idx = max(pos_indices, key=lambda idx: (out[idx], idx))
        diff = round(target_total - sum(out), digits)
        out[adj_idx] = round(max(0.0, out[adj_idx] + diff), digits)
    return out


def _compact_score_num(val: float) -> int | float:
    return int(round(val)) if abs(val - round(val)) <= 1e-9 else val


def _transfer_slack_to_index(idx: int, excess: float, new_maxes: list[float], new_earned: list[float]) -> None:
    for j in range(len(new_maxes)):
        if j == idx:
            continue
        slack = round(new_maxes[j] - new_earned[j], 2)
        if slack <= 0:
            continue
        take = min(excess, slack)
        new_maxes[idx] = round(new_maxes[idx] + take, 2)
        new_maxes[j] = round(new_maxes[j] - take, 2)
        excess = round(excess - take, 2)
        if excess <= 0:
            return


def _compute_rescaled_earned(
    items: list[dict],
    raw_earned: float,
    raw_max: float,
    new_maxes: list[float],
    target_earned: int | float,
) -> list[float]:
    if raw_earned >= raw_max - 1e-6:
        return list(new_maxes)
    if target_earned <= 0 or raw_earned <= 0:
        return [0.0] * len(items)
    earn_weights = [max(0.0, float(it.get("earned_score") or 0)) for it in items]
    new_earned = _distribute_rounded(earn_weights, float(target_earned), 2)
    for i in range(len(items)):
        excess = round(new_earned[i] - new_maxes[i], 2)
        if excess > 0:
            _transfer_slack_to_index(i, excess, new_maxes, new_earned)
    return new_earned


def rescale_sub_items(
    items: list[dict], raw_earned: float, raw_max: float, target_max: int | float, target_earned: int | float
) -> None:
    """当顶层分值与子项总分不一致（或 <=0）时，按比例重缩放子项 max_score 与 earned_score"""
    if not items:
        return
    if target_max <= 0:
        for it in items:
            it["max_score"] = 0
            it["earned_score"] = 0
            it["is_correct"] = False
        return
    if raw_max <= 0 or abs(raw_max - float(target_max)) <= 1e-6:
        return
    max_weights = [max(0.0, float(it.get("max_score") or 0)) for it in items]
    new_maxes = _distribute_rounded(max_weights, float(target_max), 2)
    new_earned = _compute_rescaled_earned(items, raw_earned, raw_max, new_maxes, target_earned)
    for it, m_val, e_val in zip(items, new_maxes, new_earned):
        it["max_score"] = _compact_score_num(m_val)
        it["earned_score"] = _compact_score_num(e_val)


def _scale_python_score(raw_earned: float, blank_results: list[dict], target_score: Any) -> tuple[int | float, int | float, bool]:
    raw_max = sum(float(br.get("max_score") or 0) for br in blank_results)
    earned, max_sc, is_corr = scale_question_score(raw_earned, raw_max, target_score)
    rescale_sub_items(blank_results, raw_earned, raw_max, max_sc, earned)
    return earned, max_sc, is_corr


async def grade_python_question(
    db: AsyncSession,
    question: ItExamQuestion,
    student_answer: Any,
    agent_id: Optional[int] = None,
) -> dict:
    """判分 Python 编程填空题（10分，按 ①②③ 各空独立计分 + AI 等价复核）"""
    blanks_spec: list[dict] = (question.answer_json or {}).get("blanks") or []
    stu_map = _normalize_python_student_map(student_answer)
    blank_results = [_grade_single_python_blank(b, stu_map) for b in blanks_spec]
    has_unmatched = any(not br["is_correct"] and br["student_value"] for br in blank_results)

    ai_feedback = ""
    if has_unmatched and agent_id:
        from app.services.it_exam import grading as _grading_mod

        prompt = f"""你是一位严谨的高中信息技术 Python 阅卷教师。请判断学生在代码填空题中的作答是否与标准答案在语法和逻辑上等价。

【题目说明】
{question.stem_md}

【代码模板】
```python
{question.code_template or ''}
```

【各空标准答案与学生作答】
{json.dumps(blank_results, ensure_ascii=False, indent=2)}

请只输出 JSON 格式：
{{
  "blank_scores": [每个空的原始得分数字，按第1空至最后一空顺序排列，长度必须为 {len(blank_results)}],
  "blank_comments": ["对第1空的简短点评", "对第2空的简短点评", ...],
  "overall_feedback": "总体错因诊断与改进建议（60字以内）"
}}"""
        ai_res = await _grading_mod._call_ai_grading_agent(db, agent_id, prompt)
        if ai_res:
            ai_feedback = _apply_python_ai_result(blank_results, ai_res)

    raw_earned = sum(br["earned_score"] for br in blank_results)
    earned_total, max_sc, is_all_correct = _scale_python_score(raw_earned, blank_results, question.score)
    feedback = ai_feedback or (
        "全部填空代码正确！"
        if is_all_correct
        else f"共得 {earned_total}/{max_sc} 分，请对照各空参考答案检查运算符、缩进条件或变量名。"
    )
    return {
        "question_id": question.id,
        "section_type": "operation",
        "question_type": "op_python",
        "earned_score": earned_total,
        "max_score": max_sc,
        "is_correct": is_all_correct,
        "blank_results": blank_results,
        "feedback": feedback,
        "analysis_md": question.analysis_md or "",
        "knowledge_tag": question.knowledge_tag,
    }
