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
                "label": _pylab_short_text(cond_raw, 40),
                "fullLabel": _pylab_short_text(f"if {cond_raw}:", 120),
                "thenBody": _pylab_build_blocks(stmt.body, code, defined_funcs, counter, depth + 1),
                "elseBody": _pylab_build_blocks(stmt.orelse, code, defined_funcs, counter, depth + 1),
            })
            continue

        if isinstance(stmt, ast.For):
            target_raw = _pylab_node_source(code, stmt.target)
            iter_raw = _pylab_node_source(code, stmt.iter)
            cond = f"遍历 {target_raw} ∈ {iter_raw}"
            blocks.append({
                "id": bid,
                "kind": "loop",
                "loopKind": "for",
                "line": line,
                "endLine": end_line,
                "label": _pylab_short_text(cond, 44),
                "fullLabel": _pylab_short_text(f"for {target_raw} in {iter_raw}:", 120),
                "body": _pylab_build_blocks(stmt.body, code, defined_funcs, counter, depth + 1),
            })
            continue

        if isinstance(stmt, ast.While):
            cond_raw = _pylab_node_source(code, stmt.test)
            blocks.append({
                "id": bid,
                "kind": "loop",
                "loopKind": "while",
                "line": line,
                "endLine": end_line,
                "label": _pylab_short_text(cond_raw, 44),
                "fullLabel": _pylab_short_text(f"while {cond_raw}:", 120),
                "body": _pylab_build_blocks(stmt.body, code, defined_funcs, counter, depth + 1),
            })
            continue

        if isinstance(stmt, ast.Return):
            val_raw = _pylab_node_source(code, stmt.value) if stmt.value is not None else ""
            text = f"返回 {val_raw}" if val_raw else "返回"
            blocks.append({
                "id": bid,
                "kind": "return",
                "line": line,
                "endLine": end_line,
                "label": _pylab_short_text(text, 44),
                "fullLabel": _pylab_short_text(text, 120),
            })
            continue

        if isinstance(stmt, ast.Break):
            blocks.append({
                "id": bid,
                "kind": "jump",
                "jumpKind": "break",
                "line": line,
                "endLine": end_line,
                "label": "跳出循环 (break)",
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
                "label": "进入下轮循环 (continue)",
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
                "label": "try / except",
                "fullLabel": "try / except 异常保护",
                "tryBody": _pylab_build_blocks(stmt.body, code, defined_funcs, counter, depth + 1),
                "handlerBody": handler_blocks,
            })
            continue

        src_raw = _pylab_node_source(code, stmt)
        call_names = _pylab_collect_call_names(stmt)
        if "input" in call_names:
            blocks.append({
                "id": bid,
                "kind": "io",
                "ioKind": "input",
                "line": line,
                "endLine": end_line,
                "label": _pylab_short_text(src_raw, 44),
                "fullLabel": _pylab_short_text(src_raw, 120),
            })
        elif "print" in call_names:
            blocks.append({
                "id": bid,
                "kind": "io",
                "ioKind": "output",
                "line": line,
                "endLine": end_line,
                "label": _pylab_short_text(src_raw, 44),
                "fullLabel": _pylab_short_text(src_raw, 120),
            })
        else:
            called_user = [fn for fn in defined_funcs if fn in call_names]
            if called_user:
                blocks.append({
                    "id": bid,
                    "kind": "subroutine",
                    "callee": called_user[0],
                    "line": line,
                    "endLine": end_line,
                    "label": _pylab_short_text(src_raw, 44),
                    "fullLabel": _pylab_short_text(src_raw, 120),
                })
            else:
                blocks.append({
                    "id": bid,
                    "kind": "action",
                    "line": line,
                    "endLine": end_line,
                    "label": _pylab_short_text(src_raw, 44),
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
