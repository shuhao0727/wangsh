/**
 * Worker 内置 Python 运行与 sys.settrace 时间轴追踪器源码。
 * 统一在 Pyodide 初始化时注入，零外部依赖。
 */
export const PYTHON_TRACER_BOOTSTRAP = `
import builtins
import io
import json
import math
import random
import sys
import traceback
import types

_PYLAB_IGNORED_LOCALS = {
    "__builtins__",
    "__name__",
    "__doc__",
    "__package__",
    "__loader__",
    "__spec__",
    "__annotations__",
    "__file__",
    "__cached__",
}

class _PyLabNeedsInput(BaseException):
    def __init__(self, prompt, consumed_count):
        super().__init__(prompt)
        self.prompt = prompt
        self.consumed_count = consumed_count

class _PyLabStepLimit(BaseException):
    pass

def _pylab_safe_repr(obj, limit=120):
    try:
        text = repr(obj)
    except Exception:
        text = f"<{type(obj).__name__}>"
    if len(text) > limit:
        return text[:limit] + "…"
    return text

def _pylab_serialize_value(obj, heap, seen, keepalive, depth=0):
    keepalive.append(obj)
    if obj is None:
        return {"kind": "none", "repr": "None"}
    if isinstance(obj, bool):
        return {"kind": "bool", "repr": "True" if obj else "False"}
    if isinstance(obj, int):
        s = str(obj)
        if len(s) > 120:
            s = s[:120] + "…"
        return {"kind": "int", "repr": s, "num": obj if abs(obj) <= 9007199254740991 else None}
    if isinstance(obj, float):
        if math.isnan(obj):
            return {"kind": "float", "repr": "nan"}
        if math.isinf(obj):
            return {"kind": "float", "repr": "inf" if obj > 0 else "-inf"}
        return {"kind": "float", "repr": repr(obj)}
    if isinstance(obj, str):
        truncated = len(obj) > 200
        text = obj[:200] + "…" if truncated else obj
        return {
            "kind": "str",
            "repr": _pylab_safe_repr(text, 210),
            "text": text,
            "length": len(obj),
            "truncated": truncated,
        }
    if isinstance(obj, range):
        return {"kind": "range", "repr": _pylab_safe_repr(obj, 80)}
    if isinstance(obj, (types.FunctionType, types.BuiltinFunctionType, types.MethodType)):
        name = getattr(obj, "__name__", "fn")
        return {"kind": "function", "repr": f"<fn {name}>"}
    if isinstance(obj, types.ModuleType):
        name = getattr(obj, "__name__", "module")
        return {"kind": "module", "repr": f"<module {name}>"}
    if isinstance(obj, type):
        return {"kind": "class", "repr": f"<class {obj.__name__}>"}

    oid = str(id(obj))
    if oid in heap:
        return {"kind": "ref", "id": oid, "typeName": type(obj).__name__}
    if oid in seen or depth >= 4:
        return {"kind": "other", "repr": _pylab_safe_repr(obj, 120)}

    if isinstance(obj, (list, tuple)):
        seen.add(oid)
        kind = "list" if isinstance(obj, list) else "tuple"
        max_items = 50
        total_len = len(obj)
        entry = {
            "id": oid,
            "kind": kind,
            "typeName": kind,
            "length": total_len,
            "truncated": total_len > max_items,
            "items": [],
        }
        heap[oid] = entry
        items = []
        for idx, item in enumerate(obj):
            if idx >= max_items:
                break
            items.append(_pylab_serialize_value(item, heap, seen, keepalive, depth + 1))
        entry["items"] = items
        seen.discard(oid)
        return {"kind": "ref", "id": oid, "typeName": kind}

    if isinstance(obj, dict):
        seen.add(oid)
        max_items = 50
        total_len = len(obj)
        entry = {
            "id": oid,
            "kind": "dict",
            "typeName": "dict",
            "length": total_len,
            "truncated": total_len > max_items,
            "entries": [],
        }
        heap[oid] = entry
        entries = []
        for idx, (k, v) in enumerate(obj.items()):
            if idx >= max_items:
                break
            key_str = str(k) if isinstance(k, str) else _pylab_safe_repr(k, 48)
            entries.append([key_str[:64], _pylab_serialize_value(v, heap, seen, keepalive, depth + 1)])
        entry["entries"] = entries
        seen.discard(oid)
        return {"kind": "ref", "id": oid, "typeName": "dict"}

    if isinstance(obj, (set, frozenset)):
        seen.add(oid)
        max_items = 50
        total_len = len(obj)
        entry = {
            "id": oid,
            "kind": "set",
            "typeName": type(obj).__name__,
            "length": total_len,
            "truncated": total_len > max_items,
            "items": [],
        }
        heap[oid] = entry
        items = []
        for idx, item in enumerate(obj):
            if idx >= max_items:
                break
            items.append(_pylab_serialize_value(item, heap, seen, keepalive, depth + 1))
        entry["items"] = items
        seen.discard(oid)
        return {"kind": "ref", "id": oid, "typeName": type(obj).__name__}

    if hasattr(obj, "__dict__"):
        seen.add(oid)
        attrs = getattr(obj, "__dict__", {})
        public_items = [(k, v) for k, v in attrs.items() if not str(k).startswith("__")]
        entry = {
            "id": oid,
            "kind": "instance",
            "typeName": type(obj).__name__,
            "length": len(public_items),
            "truncated": len(public_items) > 30,
            "entries": [],
        }
        heap[oid] = entry
        entries = []
        for idx, (k, v) in enumerate(public_items):
            if idx >= 30:
                break
            entries.append([str(k)[:64], _pylab_serialize_value(v, heap, seen, keepalive, depth + 1)])
        entry["entries"] = entries
        seen.discard(oid)
        return {"kind": "ref", "id": oid, "typeName": type(obj).__name__}

    return {"kind": "other", "repr": _pylab_safe_repr(obj, 120)}

def _pylab_capture_frames(current_frame, return_arg=None, capture_return=False):
    raw_frames = []
    f = current_frame
    while f is not None:
        if f.f_code.co_filename == "<main>":
            raw_frames.append(f)
        f = f.f_back
    raw_frames.reverse()

    heap = {}
    keepalive = []
    seen = set()
    frames_out = []

    for idx, frame in enumerate(raw_frames):
        is_active = idx == len(raw_frames) - 1
        locals_out = {}
        try:
            items = list(frame.f_locals.items())
        except Exception:
            items = []
        for k, v in items:
            ks = str(k)
            if ks in _PYLAB_IGNORED_LOCALS or ks.startswith(".") or ks.startswith("_pylab_"):
                continue
            locals_out[ks] = _pylab_serialize_value(v, heap, seen, keepalive, 0)

        frame_dict = {
            "name": frame.f_code.co_name,
            "line": int(frame.f_lineno or 1),
            "locals": locals_out,
            "isActive": is_active,
        }
        if is_active and capture_return:
            frame_dict["returnValue"] = _pylab_serialize_value(return_arg, heap, seen, keepalive, 0)
        frames_out.append(frame_dict)

    return frames_out, heap

def __py_run_plain_v2(code, stdin_lines=None, has_sab=False, input_hook=None, random_seed=None):
    lines = list(stdin_lines) if stdin_lines is not None else []
    stdin_state = {"idx": 0}
    original_input = builtins.input

    if random_seed is not None:
        random.seed(int(random_seed))

    def input_override(prompt=""):
        p = str(prompt) if prompt is not None else ""
        idx = stdin_state["idx"]
        if idx < len(lines):
            val = str(lines[idx])
            stdin_state["idx"] = idx + 1
            sys.stdout.write(f"{p}{val}\\n")
            sys.stdout.flush()
            return val
        if has_sab and input_hook is not None:
            return str(input_hook(p))
        raise _PyLabNeedsInput(p, idx)

    try:
        compiled = compile(code, "<main>", "exec")
    except SyntaxError as exc:
        err_line = int(getattr(exc, "lineno", 1) or 1)
        err_col = int(getattr(exc, "offset", 1) or 1)
        return json.dumps({
            "ok": False,
            "errorType": exc.__class__.__name__,
            "errorMessage": str(exc.msg or exc),
            "errorLine": err_line,
            "errorCol": err_col,
        }, ensure_ascii=False, allow_nan=False)

    builtins.input = input_override
    try:
        g = {"__name__": "__main__"}
        exec(compiled, g, g)
        sys.stdout.flush()
        sys.stderr.flush()
        return json.dumps({"ok": True}, ensure_ascii=False, allow_nan=False)
    except _PyLabNeedsInput as need:
        sys.stdout.flush()
        sys.stderr.flush()
        return json.dumps({
            "ok": False,
            "needInput": True,
            "prompt": need.prompt,
            "consumedCount": need.consumed_count,
        }, ensure_ascii=False, allow_nan=False)
    except _PyLabStepLimit:
        sys.settrace(old_trace)
    except BaseException as exc:
        sys.stdout.flush()
        sys.stderr.flush()
        tb_lines = traceback.extract_tb(exc.__traceback__)
        user_line = None
        for tb in reversed(tb_lines):
            if tb.filename == "<main>":
                user_line = int(tb.lineno)
                break
        tb_text = traceback.format_exc()
        return json.dumps({
            "ok": False,
            "errorType": exc.__class__.__name__,
            "errorMessage": str(exc),
            "errorLine": user_line,
            "traceback": tb_text,
        }, ensure_ascii=False, allow_nan=False)
    finally:
        builtins.input = original_input

def __py_trace_code(code, stdin_lines=None, max_steps=5000, random_seed=None):
    lines = list(stdin_lines) if stdin_lines is not None else []
    max_limit = max(10, min(int(max_steps or 5000), 10000))
    stdin_state = {"idx": 0}

    try:
        compiled = compile(code, "<main>", "exec")
    except SyntaxError as exc:
        return json.dumps({
            "ok": False,
            "steps": [],
            "stdout": "",
            "stderr": "",
            "truncated": False,
            "error": {
                "rawType": exc.__class__.__name__,
                "rawMessage": str(exc.msg or exc),
                "line": int(getattr(exc, "lineno", 1) or 1),
                "col": int(getattr(exc, "offset", 1) or 1),
                "traceback": traceback.format_exc(),
            },
        }, ensure_ascii=False, allow_nan=False)

    if random_seed is not None:
        random.seed(int(random_seed))

    stdout_buf = io.StringIO()
    stderr_buf = io.StringIO()
    old_stdout = sys.stdout
    old_stderr = sys.stderr
    old_input = builtins.input
    old_trace = sys.gettrace()

    steps = []
    state = {
        "truncated": False,
        "truncateReason": None,
        "lastLine": 1,
        "hadException": False,
        "needInput": None,
    }

    def input_override(prompt=""):
        p = str(prompt) if prompt is not None else ""
        idx = stdin_state["idx"]
        if idx < len(lines):
            val = str(lines[idx])
            stdin_state["idx"] = idx + 1
            stdout_buf.write(f"{p}{val}\\n")
            return val
        state["needInput"] = {"prompt": p, "consumedCount": idx}
        raise _PyLabNeedsInput(p, idx)

    def trace_fn(frame, event, arg):
        if frame.f_code.co_filename != "<main>":
            return None
        if state["truncated"]:
            return None
        if event not in ("call", "line", "return", "exception"):
            return trace_fn

        if len(steps) >= max_limit:
            state["truncated"] = True
            state["truncateReason"] = f"已达到单步追踪上限（{max_limit} 步），自动截断以防死循环卡顿。"
            sys.settrace(None)
            raise _PyLabStepLimit()

        line_no = int(frame.f_lineno or 1)
        state["lastLine"] = line_no
        co_name = frame.f_code.co_name

        # 顶层 <module> return 时仅在无异常的情况下补录 finish 终态快照，保留最后一行执行结果与输出
        if event == "return" and co_name == "<module>":
            if state["hadException"]:
                return None
            frames_out, heap = _pylab_capture_frames(frame, None, False)
            steps.append({
                "index": len(steps),
                "event": "finish",
                "line": state["lastLine"],
                "funcName": co_name,
                "stdoutOffset": len(stdout_buf.getvalue()),
                "frames": frames_out,
                "heap": heap,
            })
            return None

        if event == "exception":
            exc_type, exc_val, _ = arg
            if exc_type in (_PyLabNeedsInput, _PyLabStepLimit):
                return None
            state["hadException"] = True
            frames_out, heap = _pylab_capture_frames(frame, None, False)
            steps.append({
                "index": len(steps),
                "event": "exception",
                "line": line_no,
                "funcName": co_name,
                "stdoutOffset": len(stdout_buf.getvalue()),
                "frames": frames_out,
                "heap": heap,
                "exceptionMessage": f"{exc_type.__name__}: {exc_val}",
            })
            return trace_fn

        frames_out, heap = _pylab_capture_frames(frame, arg, event == "return")
        steps.append({
            "index": len(steps),
            "event": event,
            "line": line_no,
            "funcName": co_name,
            "stdoutOffset": len(stdout_buf.getvalue()),
            "frames": frames_out,
            "heap": heap,
        })
        return trace_fn

    error_info = None
    builtins.input = input_override
    sys.stdout = stdout_buf
    sys.stderr = stderr_buf
    try:
        g = {"__name__": "__main__"}
        sys.settrace(trace_fn)
        exec(compiled, g, g)
    except _PyLabNeedsInput as need:
        sys.settrace(old_trace)
        return json.dumps({
            "ok": False,
            "needInput": True,
            "prompt": need.prompt,
            "consumedCount": need.consumed_count,
            "stdout": stdout_buf.getvalue(),
            "steps": [],
            "stderr": stderr_buf.getvalue(),
            "truncated": False,
        }, ensure_ascii=False, allow_nan=False)
    except _PyLabStepLimit:
        sys.settrace(old_trace)
    except BaseException as exc:
        sys.settrace(old_trace)
        tb_lines = traceback.extract_tb(exc.__traceback__)
        user_line = state["lastLine"]
        for tb in reversed(tb_lines):
            if tb.filename == "<main>":
                user_line = int(tb.lineno)
                break
        error_info = {
            "rawType": exc.__class__.__name__,
            "rawMessage": str(exc),
            "line": user_line,
            "traceback": traceback.format_exc(),
        }
    finally:
        sys.settrace(old_trace)
        builtins.input = old_input
        sys.stdout = old_stdout
        sys.stderr = old_stderr

    return json.dumps({
        "ok": error_info is None,
        "steps": steps,
        "stdout": stdout_buf.getvalue(),
        "stderr": stderr_buf.getvalue(),
        "truncated": state["truncated"],
        "truncateReason": state["truncateReason"],
        "error": error_info,
    }, ensure_ascii=False, allow_nan=False)

def _pylab_norm_stdout(text):
    lines = [ln.rstrip() for ln in str(text or "").replace("\\r\\n", "\\n").split("\\n")]
    while lines and lines[0] == "":
        lines.pop(0)
    while lines and lines[-1] == "":
        lines.pop()
    return "\\n".join(lines)

def __py_run_check_cases(code, cases_json, max_ticks=30000):
    cases = json.loads(cases_json or "[]")
    try:
        compiled = compile(code, "<main>", "exec")
    except SyntaxError as exc:
        msg = f"{exc.__class__.__name__} (第 {int(getattr(exc, 'lineno', 1) or 1)} 行): {exc.msg or exc}"
        return json.dumps({
            "ok": False,
            "compileError": msg,
            "passedCount": 0,
            "totalCount": len(cases),
            "results": [],
        }, ensure_ascii=False, allow_nan=False)

    tick_limit = max(100, min(int(max_ticks or 30000), 100000))
    results = []
    passed_count = 0

    for item in cases:
        cid = str(item.get("id", ""))
        label = str(item.get("label", cid or "测试"))
        lines = list(item.get("stdinLines") or [])
        expected_raw = str(item.get("expectedStdout", ""))
        stdin_state = {"idx": 0}
        tick_state = {"count": 0}

        stdout_buf = io.StringIO()
        stderr_buf = io.StringIO()
        old_stdout = sys.stdout
        old_stderr = sys.stderr
        old_input = builtins.input
        old_trace = sys.gettrace()

        def input_quiet(prompt=""):
            idx = stdin_state["idx"]
            if idx < len(lines):
                val = str(lines[idx])
                stdin_state["idx"] = idx + 1
                return val
            raise _PyLabNeedsInput(str(prompt or ""), idx)

        def tick_trace(frame, event, arg):
            if frame.f_code.co_filename != "<main>":
                return None
            if event in ("call", "line"):
                tick_state["count"] += 1
                if tick_state["count"] > tick_limit:
                    sys.settrace(None)
                    raise _PyLabStepLimit()
            return tick_trace

        err_text = None
        timed_out = False
        need_more_input = False

        builtins.input = input_quiet
        sys.stdout = stdout_buf
        sys.stderr = stderr_buf
        try:
            g = {"__name__": "__main__"}
            sys.settrace(tick_trace)
            exec(compiled, g, g)
        except _PyLabNeedsInput:
            need_more_input = True
            err_text = "输入数据不足：代码调用 input() 的次数多于该用例提供的输入行数。"
        except _PyLabStepLimit:
            timed_out = True
            err_text = f"执行步数超过 {tick_limit} 步，可能存在死循环。"
        except BaseException as exc:
            err_text = f"{exc.__class__.__name__}: {exc}"
        finally:
            sys.settrace(old_trace)
            builtins.input = old_input
            sys.stdout = old_stdout
            sys.stderr = old_stderr

        actual_raw = stdout_buf.getvalue()
        actual_norm = _pylab_norm_stdout(actual_raw)
        expected_norm = _pylab_norm_stdout(expected_raw)
        passed = (err_text is None) and (actual_norm == expected_norm)
        if passed:
            passed_count += 1

        results.append({
            "id": cid,
            "label": label,
            "passed": passed,
            "actualStdout": actual_norm,
            "expectedStdout": expected_norm,
            "error": err_text,
            "timedOut": timed_out,
            "needMoreInput": need_more_input,
        })

    return json.dumps({
        "ok": True,
        "passedCount": passed_count,
        "totalCount": len(cases),
        "results": results,
    }, ensure_ascii=False, allow_nan=False)
`;
