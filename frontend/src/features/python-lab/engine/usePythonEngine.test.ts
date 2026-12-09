import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PYODIDE_VERSION } from "@/lib/python/pyodideConfig";
import { splitPresetStdin, usePythonEngine } from "./usePythonEngine";

type Listener = (ev: MessageEvent) => void;

class MockWorker {
  listeners = new Set<Listener>();
  errorListeners = new Set<(ev: ErrorEvent) => void>();
  posted: unknown[] = [];
  terminated = false;

  addEventListener(type: string, cb: Listener | ((ev: ErrorEvent) => void)) {
    if (type === "message") this.listeners.add(cb as Listener);
    if (type === "error") this.errorListeners.add(cb as (ev: ErrorEvent) => void);
  }

  removeEventListener(type: string, cb: Listener | ((ev: ErrorEvent) => void)) {
    if (type === "message") this.listeners.delete(cb as Listener);
    if (type === "error") this.errorListeners.delete(cb as (ev: ErrorEvent) => void);
  }

  postMessage(msg: unknown) {
    this.posted.push(msg);
  }

  terminate() {
    this.terminated = true;
  }

  emit(data: unknown) {
    const ev = { data } as MessageEvent;
    for (const cb of [...this.listeners]) {
      cb(ev);
    }
  }
}

describe("usePythonEngine 调度与三层输入契约", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("splitPresetStdin 保留中间空行并清理末尾换行产生的尾随空项", () => {
    expect(splitPresetStdin("")).toEqual([]);
    expect(splitPresetStdin("1.75\n65\n")).toEqual(["1.75", "65"]);
    expect(splitPresetStdin("a\r\nb")).toEqual(["a", "b"]);
  });

  it("无 SharedArrayBuffer 环境下交互 input() 续跑不会重复输出已有 stdout", async () => {
    const workers: MockWorker[] = [];
    const chunks: string[] = [];
    const { result } = renderHook(() =>
      usePythonEngine({
        createWorker: () => {
          const w = new MockWorker();
          workers.push(w);
          return w as unknown as Worker;
        },
        onStdoutChunk: (c) => chunks.push(c),
      }),
    );

    const w = workers[0];
    expect(w.posted[0]).toMatchObject({ type: "init" });
    expect((w.posted[0] as { pyodideBaseUrl: string }).pyodideBaseUrl).toContain(
      `/pyodide/${PYODIDE_VERSION}/`,
    );
    await act(async () => {
      w.emit({ type: "ready", ok: true });
    });
    expect(result.current.phase).toBe("ready");

    await act(async () => {
      void result.current.runCode('print("Welcome")\nname = input("Name: ")\nprint("Hi", name)');
    });

    const runMsg1 = w.posted.find((m) => (m as { type?: string }).type === "run") as { runId: number };
    await act(async () => {
      w.emit({ type: "stdout", data: "Welcome\n", runId: runMsg1.runId });
      w.emit({ type: "needInput", prompt: "Name: ", consumedCount: 0, runId: runMsg1.runId });
    });

    expect(result.current.phase).toBe("waiting_input");
    expect(result.current.waitingInput).toEqual({ prompt: "Name: ", mode: "run" });

    await act(async () => {
      result.current.submitInput("Alice");
    });

    // 第二次重放时：先跳过已经显示过的 "Welcome\nName: Alice\n"，只追加后续输出
    const runMessages = w.posted.filter((m) => (m as { type?: string }).type === "run") as Array<{
      runId: number;
      stdinLines: string[];
    }>;
    expect(runMessages).toHaveLength(2);
    expect(runMessages[1].stdinLines).toEqual(["Alice"]);

    await act(async () => {
      w.emit({ type: "stdout", data: "Welcome\n", runId: runMsg1.runId });
      w.emit({ type: "stdout", data: "Name: Alice\n", runId: runMsg1.runId });
      w.emit({ type: "stdout", data: "Hi Alice\n", runId: runMsg1.runId });
      w.emit({ type: "finished", ok: true, runId: runMsg1.runId });
    });

    expect(result.current.phase).toBe("ready");
    expect(result.current.stdoutText).toBe("Welcome\nName: Alice\nHi Alice\n");
    expect(chunks.join("")).toBe("Welcome\nName: Alice\nHi Alice\n");
  });

  it("运行超时触发自动终止旧 Worker 并重拉新 Worker 保持可恢复", async () => {
    const workers: MockWorker[] = [];
    const { result } = renderHook(() =>
      usePythonEngine({
        runTimeoutMs: 5000,
        createWorker: () => {
          const w = new MockWorker();
          workers.push(w);
          return w as unknown as Worker;
        },
      }),
    );

    await act(async () => {
      workers[0].emit({ type: "ready", ok: true });
    });

    await act(async () => {
      void result.current.runCode("while True:\n    pass");
    });
    expect(result.current.phase).toBe("running");

    await act(async () => {
      vi.advanceTimersByTime(5100);
    });

    expect(workers[0].terminated).toBe(true);
    expect(workers.length).toBeGreaterThanOrEqual(2);
    expect(result.current.friendlyError?.rawType).toBe("TimeoutError");
  });

  it("syntax 解析报错时保留上一次有效的流程图 scopes 不闪烁白屏", async () => {
    const workers: MockWorker[] = [];
    const { result } = renderHook(() =>
      usePythonEngine({
        analyzeDebounceMs: 100,
        createWorker: () => {
          const w = new MockWorker();
          workers.push(w);
          return w as unknown as Worker;
        },
      }),
    );

    await act(async () => {
      workers[0].emit({ type: "ready", ok: true });
    });

    await act(async () => {
      result.current.analyzeCode("x = 1", true);
    });
    const req1 = workers[0].posted.find((m) => (m as { type?: string }).type === "analyze") as {
      requestId: number;
    };

    await act(async () => {
      workers[0].emit({
        type: "analyzeResult",
        requestId: req1.requestId,
        ok: true,
        data: JSON.stringify({
          ok: true,
          syntaxErrors: [],
          scopes: [{ id: "<module>", label: "主程序", startLine: 1, blocks: [{ id: "b1", kind: "action", line: 1, endLine: 1, label: "x = 1", fullLabel: "x = 1" }] }],
          subscriptHints: [],
          truncated: false,
        }),
      });
    });

    expect(result.current.hasValidFlow).toBe(true);
    expect(result.current.scopes[0].blocks).toHaveLength(1);

    await act(async () => {
      result.current.analyzeCode("if x > 0", true);
    });
    const req2 = workers[0].posted.filter((m) => (m as { type?: string }).type === "analyze")[1] as {
      requestId: number;
    };

    await act(async () => {
      workers[0].emit({
        type: "analyzeResult",
        requestId: req2.requestId,
        ok: true,
        data: JSON.stringify({
          ok: false,
          syntaxErrors: [{ line: 1, col: 9, message: "expected ':'", rawType: "SyntaxError" }],
          scopes: [],
          subscriptHints: [],
          truncated: false,
        }),
      });
    });

    expect(result.current.syntaxErrors).toHaveLength(1);
    expect(result.current.hasValidFlow).toBe(true);
    expect(result.current.scopes[0].blocks).toHaveLength(1);
  });

  it("runSelfChecks 在后台执行多组用例且不影响终端输出，并在超时后自动重建 Worker", async () => {
    const workers: MockWorker[] = [];
    const { result } = renderHook(() =>
      usePythonEngine({
        createWorker: () => {
          const w = new MockWorker();
          workers.push(w);
          return w as unknown as Worker;
        },
      }),
    );

    await act(async () => {
      workers[0].emit({ type: "ready", ok: true });
    });

    const cases = [
      { id: "c1", label: "正常用例", stdin: "6\n", expectedStdout: "12" },
      { id: "c2", label: "边界用例", stdin: "5\n", expectedStdout: "6" },
    ];

    let checkPromise!: Promise<Awaited<ReturnType<typeof result.current.runSelfChecks>>>;
    await act(async () => {
      checkPromise = result.current.runSelfChecks("print(12)", cases);
    });

    const checkReq = workers[0].posted.find(
      (m) => (m as { type?: string }).type === "checkCases",
    ) as { requestId: number; cases: Array<{ stdinLines: string[] }> };
    expect(checkReq).toBeDefined();
    expect(checkReq.cases[0].stdinLines).toEqual(["6"]);

    await act(async () => {
      workers[0].emit({
        type: "checkCasesResult",
        requestId: checkReq.requestId,
        ok: true,
        data: JSON.stringify({
          ok: true,
          passedCount: 1,
          totalCount: 2,
          results: [
            { id: "c1", label: "正常用例", passed: true, actualStdout: "12", expectedStdout: "12" },
            { id: "c2", label: "边界用例", passed: false, actualStdout: "12", expectedStdout: "6" },
          ],
        }),
      });
    });

    const checkRes = await checkPromise;
    expect(checkRes.ok).toBe(true);
    expect(checkRes.passedCount).toBe(1);
    expect(checkRes.totalCount).toBe(2);
    expect(result.current.stdoutText).toBe("");

    // 超时恢复测试
    let timeoutPromise!: Promise<Awaited<ReturnType<typeof result.current.runSelfChecks>>>;
    await act(async () => {
      timeoutPromise = result.current.runSelfChecks("while True:\n    pass", cases);
    });
    await act(async () => {
      vi.advanceTimersByTime(6200);
    });
    const timeoutRes = await timeoutPromise;
    expect(timeoutRes.ok).toBe(false);
    expect(timeoutRes.compileError).toContain("超时");
    expect(workers[0].terminated).toBe(true);
    expect(workers.length).toBeGreaterThanOrEqual(2);
  });
});
