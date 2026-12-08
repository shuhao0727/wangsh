/**
 * Worker 内置 Python AST → 教材规范结构化流程树 + 下标指针线索 + 本地语法校验源码。
 */
export const PYTHON_AST_FLOW_BOOTSTRAP = `
import ast
import json

def _pylab_short_text(text, max_len=48):
    normalized = " ".join(str(text or "").split())
    if len(normalized) > max_len:
        return normalized[: max_len - 1] + "…"
    return normalized

def _pylab_node_source(code, node):
    seg = ast.get_source_segment(code, node)
    if seg:
        return seg
    try:
        return ast.unparse(node)
    except Exception:
        return type(node).__name__

def _pylab_collect_call_names(node):
    names = set()
    for sub in ast.walk(node):
        if isinstance(sub, ast.Call) and isinstance(sub.func, ast.Name):
            names.add(sub.func.id)
    return names

def _pylab_aug_op(op):
    if isinstance(op, ast.Add):
        return "+"
    if isinstance(op, ast.Sub):
        return "-"
    if isinstance(op, ast.Mult):
        return "*"
    if isinstance(op, ast.Div):
        return "/"
    if isinstance(op, ast.FloorDiv):
        return "//"
    if isinstance(op, ast.Mod):
        return "%"
    if isinstance(op, ast.Pow):
        return "**"
    return "+"

def _pylab_target_names(code, target):
    if isinstance(target, (ast.Tuple, ast.List)):
        return ", ".join(_pylab_target_names(code, elt) for elt in target.elts)
    return _pylab_node_source(code, target)

def _pylab_format_input(stmt, code):
    if isinstance(stmt, ast.Assign):
        targets = ", ".join(_pylab_target_names(code, t) for t in stmt.targets)
        return f"输入 {targets}" if targets else "等待输入"
    if isinstance(stmt, ast.AnnAssign):
        return f"输入 {_pylab_node_source(code, stmt.target)}"
    return "等待输入"

def _pylab_format_print(stmt, code):
    if isinstance(stmt, ast.Expr) and isinstance(stmt.value, ast.Call):
        if stmt.value.args:
            args_str = ", ".join(_pylab_node_source(code, a) for a in stmt.value.args)
            return f"输出 {args_str}"
        return "输出 换行"
    return f"输出 {_pylab_node_source(code, stmt)}"

def _pylab_same_expr(a, b):
    try:
        return ast.unparse(a) == ast.unparse(b)
    except Exception:
        return False

def _pylab_format_action(stmt, code):
    if isinstance(stmt, ast.Assign):
        if (
            len(stmt.targets) == 1
            and isinstance(stmt.targets[0], ast.Tuple)
            and isinstance(stmt.value, ast.Tuple)
            and len(stmt.targets[0].elts) == 2
            and len(stmt.value.elts) == 2
            and _pylab_same_expr(stmt.targets[0].elts[0], stmt.value.elts[1])
            and _pylab_same_expr(stmt.targets[0].elts[1], stmt.value.elts[0])
        ):
            left_expr = _pylab_node_source(code, stmt.targets[0].elts[0])
            right_expr = _pylab_node_source(code, stmt.targets[0].elts[1])
            swap_expr = f"{left_expr}, {right_expr} = {right_expr}, {left_expr}"
            if len(swap_expr) > 22:
                return f"交换 {left_expr}, {right_expr}"
        targets = ", ".join(_pylab_target_names(code, t) for t in stmt.targets)
        val = _pylab_node_source(code, stmt.value)
        return f"{targets} = {val}"
    if isinstance(stmt, ast.AnnAssign) and stmt.value is not None:
        tgt = _pylab_node_source(code, stmt.target)
        val = _pylab_node_source(code, stmt.value)
        return f"{tgt} = {val}"
    if isinstance(stmt, ast.AugAssign):
        tgt = _pylab_node_source(code, stmt.target)
        op = _pylab_aug_op(stmt.op)
        val = _pylab_node_source(code, stmt.value)
        return f"{tgt} = {tgt} {op} {val}"
    if isinstance(stmt, ast.Import):
        names = ", ".join(alias.asname or alias.name for alias in stmt.names)
        return f"导入 {names}"
    if isinstance(stmt, ast.ImportFrom):
        names = ", ".join(alias.asname or alias.name for alias in stmt.names)
        return f"导入 {names}"
    return _pylab_node_source(code, stmt)

def _pylab_for_textbook_parts(stmt, code):
    target_raw = _pylab_node_source(code, stmt.target)
    iter_raw = _pylab_node_source(code, stmt.iter)
    raw_label = f"for {target_raw} in {iter_raw}"

    if (
        isinstance(stmt.iter, ast.Call)
        and isinstance(stmt.iter.func, ast.Name)
        and stmt.iter.func.id == "range"
        and not stmt.iter.keywords
    ):
        args = stmt.iter.args
        if len(args) == 1:
            stop_s = _pylab_node_source(code, args[0])
            return (
                f"{target_raw} < {stop_s} ?",
                raw_label,
                f"{target_raw} = 0",
                f"{target_raw} = {target_raw} + 1",
            )
        if len(args) == 2:
            start_s = _pylab_node_source(code, args[0])
            stop_s = _pylab_node_source(code, args[1])
            return (
                f"{target_raw} < {stop_s} ?",
                raw_label,
                f"{target_raw} = {start_s}",
                f"{target_raw} = {target_raw} + 1",
            )
        if len(args) == 3:
            start_s = _pylab_node_source(code, args[0])
            stop_s = _pylab_node_source(code, args[1])
            step_node = args[2]
            is_neg_unary = (
                isinstance(step_node, ast.UnaryOp)
                and isinstance(step_node.op, ast.USub)
                and isinstance(step_node.operand, ast.Constant)
                and isinstance(step_node.operand.value, (int, float))
            )
            is_neg_const = (
                isinstance(step_node, ast.Constant)
                and isinstance(step_node.value, (int, float))
                and step_node.value < 0
            )
            if is_neg_unary:
                abs_step = _pylab_node_source(code, step_node.operand)
                return (
                    f"{target_raw} > {stop_s} ?",
                    raw_label,
                    f"{target_raw} = {start_s}",
                    f"{target_raw} = {target_raw} - {abs_step}",
                )
            if is_neg_const:
                abs_step = str(abs(step_node.value))
                return (
                    f"{target_raw} > {stop_s} ?",
                    raw_label,
                    f"{target_raw} = {start_s}",
                    f"{target_raw} = {target_raw} - {abs_step}",
                )
            step_s = _pylab_node_source(code, step_node)
            return (
                f"{target_raw} < {stop_s} ?",
                raw_label,
                f"{target_raw} = {start_s}",
                f"{target_raw} = {target_raw} + {step_s}",
            )

    return (
        f"取下一项 {target_raw} ∈ {iter_raw} ?",
        raw_label,
        None,
        None,
    )

def _pylab_collect_subscript_hints(tree):
    hints = []
    seen = set()
    for node in ast.walk(tree):
        if not isinstance(node, ast.Subscript):
            continue
        if not isinstance(node.value, ast.Name):
            continue
        container = node.value.id
        idx_vars = []
        if isinstance(node.slice, ast.Name):
            idx_vars.append(node.slice.id)
        else:
            for sub in ast.walk(node.slice):
                if isinstance(sub, ast.Name) and sub.id != container:
                    idx_vars.append(sub.id)
        for iv in idx_vars:
            pair = (container, iv)
            if pair not in seen:
                seen.add(pair)
                hints.append({"container": container, "indexVar": iv})
    return hints

def _pylab_build_blocks(stmts, code, defined_funcs, counter, depth=0):
    if depth > 30:
        counter["truncated"] = True
        return []
    blocks = []
    for stmt in stmts:
        if counter["count"] >= 400:
            counter["truncated"] = True
            break

        # 跳过纯文档字符串与 pass 占位
        if isinstance(stmt, ast.Expr) and isinstance(stmt.value, ast.Constant) and isinstance(stmt.value.value, str):
            continue
        if isinstance(stmt, ast.Pass):
            continue
        if isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            continue

        counter["count"] += 1
        bid = f"b{counter['count']}"
        line = int(getattr(stmt, "lineno", 1) or 1)
        end_line = int(getattr(stmt, "end_lineno", line) or line)

        if isinstance(stmt, ast.If):
            cond_raw = _pylab_node_source(code, stmt.test)
            blocks.append({
                "id": bid,
                "kind": "branch",
                "line": line,
                "endLine": end_line,
                "label": _pylab_short_text(f"{cond_raw} ?", 42),
                "rawLabel": _pylab_short_text(cond_raw, 42),
                "fullLabel": _pylab_short_text(f"if {cond_raw}:", 120),
                "thenBody": _pylab_build_blocks(stmt.body, code, defined_funcs, counter, depth + 1),
                "elseBody": _pylab_build_blocks(stmt.orelse, code, defined_funcs, counter, depth + 1),
            })
            continue

        if isinstance(stmt, ast.For):
            cond_label, raw_for_label, init_label, step_label = _pylab_for_textbook_parts(stmt, code)
            loop_item = {
                "id": bid,
                "kind": "loop",
                "loopKind": "for",
                "line": line,
                "endLine": end_line,
                "label": _pylab_short_text(cond_label, 44),
                "rawLabel": _pylab_short_text(raw_for_label, 44),
                "fullLabel": _pylab_short_text(f"{raw_for_label}:", 120),
                "body": _pylab_build_blocks(stmt.body, code, defined_funcs, counter, depth + 1),
            }
            if init_label:
                loop_item["initLabel"] = _pylab_short_text(init_label, 44)
            if step_label:
                loop_item["stepLabel"] = _pylab_short_text(step_label, 44)
            blocks.append(loop_item)
            continue

        if isinstance(stmt, ast.While):
            cond_raw = _pylab_node_source(code, stmt.test)
            blocks.append({
                "id": bid,
                "kind": "loop",
                "loopKind": "while",
                "line": line,
                "endLine": end_line,
                "label": _pylab_short_text(f"{cond_raw} ?", 44),
                "rawLabel": _pylab_short_text(cond_raw, 44),
                "fullLabel": _pylab_short_text(f"while {cond_raw}:", 120),
                "body": _pylab_build_blocks(stmt.body, code, defined_funcs, counter, depth + 1),
            })
            continue

        if isinstance(stmt, ast.Return):
            val_raw = _pylab_node_source(code, stmt.value) if stmt.value is not None else ""
            text = f"返回 {val_raw}" if val_raw else "返回"
            raw_ret = f"return {val_raw}" if val_raw else "return"
            blocks.append({
                "id": bid,
                "kind": "return",
                "line": line,
                "endLine": end_line,
                "label": _pylab_short_text(text, 44),
                "rawLabel": _pylab_short_text(raw_ret, 44),
                "fullLabel": _pylab_short_text(raw_ret, 120),
            })
            continue

        if isinstance(stmt, ast.Break):
            blocks.append({
                "id": bid,
                "kind": "jump",
                "jumpKind": "break",
                "line": line,
                "endLine": end_line,
                "label": "跳出循环",
                "rawLabel": "break",
                "fullLabel": "break",
            })
            continue

        if isinstance(stmt, ast.Continue):
            blocks.append({
                "id": bid,
                "kind": "jump",
                "jumpKind": "continue",
                "line": line,
                "endLine": end_line,
                "label": "进入下轮循环",
                "rawLabel": "continue",
                "fullLabel": "continue",
            })
            continue

        if isinstance(stmt, ast.Try):
            handler_blocks = []
            for h in stmt.handlers:
                handler_blocks.extend(_pylab_build_blocks(h.body, code, defined_funcs, counter, depth + 1))
            blocks.append({
                "id": bid,
                "kind": "try",
                "line": line,
                "endLine": end_line,
                "label": "异常保护 try",
                "rawLabel": "try / except",
                "fullLabel": "try / except 异常保护",
                "tryBody": _pylab_build_blocks(stmt.body, code, defined_funcs, counter, depth + 1),
                "handlerBody": handler_blocks,
            })
            continue

        src_raw = _pylab_node_source(code, stmt)
        call_names = _pylab_collect_call_names(stmt)
        if "input" in call_names:
            text_label = _pylab_format_input(stmt, code)
            blocks.append({
                "id": bid,
                "kind": "io",
                "ioKind": "input",
                "line": line,
                "endLine": end_line,
                "label": _pylab_short_text(text_label, 44),
                "rawLabel": _pylab_short_text(src_raw, 44),
                "fullLabel": _pylab_short_text(src_raw, 120),
            })
        elif "print" in call_names:
            text_label = _pylab_format_print(stmt, code)
            blocks.append({
                "id": bid,
                "kind": "io",
                "ioKind": "output",
                "line": line,
                "endLine": end_line,
                "label": _pylab_short_text(text_label, 44),
                "rawLabel": _pylab_short_text(src_raw, 44),
                "fullLabel": _pylab_short_text(src_raw, 120),
            })
        else:
            text_label = _pylab_format_action(stmt, code)
            called_user = [fn for fn in defined_funcs if fn in call_names]
            if called_user:
                blocks.append({
                    "id": bid,
                    "kind": "subroutine",
                    "callee": called_user[0],
                    "line": line,
                    "endLine": end_line,
                    "label": _pylab_short_text(text_label, 44),
                    "rawLabel": _pylab_short_text(src_raw, 44),
                    "fullLabel": _pylab_short_text(src_raw, 120),
                })
            else:
                blocks.append({
                    "id": bid,
                    "kind": "action",
                    "line": line,
                    "endLine": end_line,
                    "label": _pylab_short_text(text_label, 44),
                    "rawLabel": _pylab_short_text(src_raw, 44),
                    "fullLabel": _pylab_short_text(src_raw, 120),
                })

    return blocks

def __py_analyze_code(code):
    try:
        tree = ast.parse(code, filename="<main>")
    except SyntaxError as exc:
        line = int(getattr(exc, "lineno", 1) or 1)
        col = int(getattr(exc, "offset", 1) or 1)
        end_line = int(getattr(exc, "end_lineno", line) or line)
        end_col = int(getattr(exc, "end_offset", col) or col)
        return json.dumps({
            "ok": False,
            "syntaxErrors": [{
                "line": line,
                "col": col,
                "endLine": end_line,
                "endCol": max(col, end_col),
                "message": str(exc.msg or exc),
                "rawType": exc.__class__.__name__,
            }],
            "scopes": [],
            "subscriptHints": [],
            "truncated": False,
        }, ensure_ascii=False)
    except RecursionError:
        return json.dumps({
            "ok": False,
            "syntaxErrors": [{
                "line": 1,
                "col": 1,
                "endLine": 1,
                "endCol": 2,
                "message": "代码嵌套层数过深，无法解析",
                "rawType": "RecursionError",
            }],
            "scopes": [],
            "subscriptHints": [],
            "truncated": True,
        }, ensure_ascii=False)

    defined_funcs = [
        node.name for node in tree.body if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
    ]
    counter = {"count": 0, "truncated": False}
    scopes = []

    main_blocks = _pylab_build_blocks(tree.body, code, defined_funcs, counter, 0)
    scopes.append({
        "id": "<module>",
        "label": "主程序",
        "startLine": 1,
        "blocks": main_blocks,
    })

    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            args = [a.arg for a in node.args.args]
            sig = f"def {node.name}({', '.join(args)})"
            scopes.append({
                "id": node.name,
                "label": _pylab_short_text(sig, 40),
                "startLine": int(getattr(node, "lineno", 1) or 1),
                "blocks": _pylab_build_blocks(node.body, code, defined_funcs, counter, 0),
            })

    hints = _pylab_collect_subscript_hints(tree)
    return json.dumps({
        "ok": True,
        "syntaxErrors": [],
        "scopes": scopes,
        "subscriptHints": hints,
        "truncated": counter["truncated"],
    }, ensure_ascii=False)
`;
