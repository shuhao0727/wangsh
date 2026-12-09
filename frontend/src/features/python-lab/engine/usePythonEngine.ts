import { useCallback, useEffect, useRef, useState } from "react";
import {
  PYODIDE_BASE_URL,
  PYODIDE_VERSION,
  resolvePyodideBaseUrl,
} from "@/lib/python/pyodideConfig";
import { translatePythonError, type FriendlyPythonError } from "@/lib/python/errorTranslator";
import type {
  AnalyzeResult,
  EnginePhase,
  FlowScope,
  PendingInputRequest,
  SelfCheckCase,
  SelfCheckRunResult,
  SubscriptHint,
  SyntaxIssue,
  TraceResult,
} from "../types";

export { PYODIDE_BASE_URL, PYODIDE_VERSION, resolvePyodideBaseUrl };
export const RUN_TIMEOUT_MS = 15_000;
export const TRACE_TIMEOUT_MS = 8_000;
export const SELF_CHECK_TIMEOUT_MS = 6_000;
export const DEFAULT_MAX_STEPS = 5000;
export const ANALYZE_DEBOUNCE_MS = 350;

const CTRL_HEADER_I32_LEN = 64;
const INPUT_MAX_CODE_UNITS = 8192;
const CTRL_INPUT_READY = 3;
const CTRL_INPUT_LEN = 4;

type WorkerMsg = {
  type?: string;
  ok?: boolean;
  data?: string;
  error?: string;
  runId?: number;
  requestId?: number;
  prompt?: string;
  consumedCount?: number;
  errorInfo?: {
    rawType?: string;
    rawMessage?: string;
    line?: number;
    col?: number;
    traceback?: string;
  };
};

export function splitPresetStdin(raw: string): string[] {
  if (!raw) return [];
  const normalized = raw.replace(/\r\n/g, "\n");
  const parts = normalized.split("\n");
  if (parts.length > 0 && parts[parts.length - 1] === "") {
    parts.pop();
  }
  return parts;
}

function defaultWorkerFactory(): Worker {
  return new Worker(new URL("../../../lib/python/pyodide.worker.ts", import.meta.url), {
    type: "module",
  });
}

function createSharedBufferIfSupported(): {
  sharedBuffer: SharedArrayBuffer | null;
  ctrl: Int32Array | null;
  inputText16: Uint16Array | null;
} {
  try {
    if (
      typeof SharedArrayBuffer !== "undefined" &&
      typeof Atomics !== "undefined" &&
      Boolean((globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated)
    ) {
      const totalBytes = CTRL_HEADER_I32_LEN * 4 + INPUT_MAX_CODE_UNITS * 2;
      const sharedBuffer = new SharedArrayBuffer(totalBytes);
      const ctrl = new Int32Array(sharedBuffer, 0, CTRL_HEADER_I32_LEN);
      const inputText16 = new Uint16Array(sharedBuffer, CTRL_HEADER_I32_LEN * 4, INPUT_MAX_CODE_UNITS);
      return { sharedBuffer, ctrl, inputText16 };
    }
  } catch {
    // 非隔离环境静默回退到无 SAB 模式
  }
  return { sharedBuffer: null, ctrl: null, inputText16: null };
}

export type UsePythonEngineOptions = {
  createWorker?: () => Worker;
  runTimeoutMs?: number;
  traceTimeoutMs?: number;
  analyzeDebounceMs?: number;
  onStdoutChunk?: (chunk: string) => void;
  onStderrChunk?: (chunk: string) => void;
  onOutputReset?: () => void;
};

export function usePythonEngine(options: UsePythonEngineOptions = {}) {
  const {
    createWorker,
    runTimeoutMs = RUN_TIMEOUT_MS,
    traceTimeoutMs = TRACE_TIMEOUT_MS,
    analyzeDebounceMs = ANALYZE_DEBOUNCE_MS,
    onStdoutChunk,
    onStderrChunk,
    onOutputReset,
  } = options;
  const hasCustomWorkerRef = useRef(Boolean(createWorker));
  const createWorkerRef = useRef(createWorker ?? defaultWorkerFactory);
  hasCustomWorkerRef.current = Boolean(createWorker);
  createWorkerRef.current = createWorker ?? defaultWorkerFactory;

  const [phase, setPhase] = useState<EnginePhase>("idle");
  const [bootError, setBootError] = useState<string | null>(null);
  const [waitingInput, setWaitingInput] = useState<PendingInputRequest | null>(null);
  const [friendlyError, setFriendlyError] = useState<FriendlyPythonError | null>(null);
  const [stdoutText, setStdoutText] = useState("");
  const [stderrText, setStderrText] = useState("");
  const [traceResult, setTraceResult] = useState<TraceResult | null>(null);
  const [tracedCode, setTracedCode] = useState<string>("");
  const [syntaxErrors, setSyntaxErrors] = useState<SyntaxIssue[]>([]);
  const [scopes, setScopes] = useState<FlowScope[]>([]);
  const [subscriptHints, setSubscriptHints] = useState<SubscriptHint[]>([]);
  const [flowTruncated, setFlowTruncated] = useState(false);
  const [hasValidFlow, setHasValidFlow] = useState(false);
  const [isChecking, setIsChecking] = useState(false);

  const workerRef = useRef<Worker | null>(null);
  const readyRef = useRef(false);
  const bootPromiseRef = useRef<Promise<void> | null>(null);
  const sabRef = useRef(createSharedBufferIfSupported());

  const activeRunIdRef = useRef(0);
  const analyzeReqIdRef = useRef(0);
  const checkReqIdRef = useRef(0);
  const pendingChecksRef = useRef(
    new Map<number, { resolve: (res: SelfCheckRunResult) => void; timer: number }>(),
  );
  const timeoutRef = useRef<number | null>(null);
  const analyzeTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const onStdoutRef = useRef(onStdoutChunk);
  const onStderrRef = useRef(onStderrChunk);
  const onResetRef = useRef(onOutputReset);
  onStdoutRef.current = onStdoutChunk;
  onStderrRef.current = onStderrChunk;
  onResetRef.current = onOutputReset;

  // 非 SAB 交互输入续跑上下文
  const runContextRef = useRef<{
    mode: "run" | "trace";
    code: string;
    stdinLines: string[];
    randomSeed: number;
    maxSteps: number;
    emittedChars: number;
    skipRemaining: number;
  } | null>(null);

  const clearExecTimer = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const emitStdout = useCallback((chunk: string, countTowardSkip = true) => {
    if (!chunk) return;
    const ctx = runContextRef.current;
    let toEmit = chunk;
    if (countTowardSkip && ctx && ctx.skipRemaining > 0) {
      if (chunk.length <= ctx.skipRemaining) {
        ctx.skipRemaining -= chunk.length;
        return;
      }
      toEmit = chunk.slice(ctx.skipRemaining);
      ctx.skipRemaining = 0;
    }
    if (!toEmit) return;
    if (ctx) {
      ctx.emittedChars += toEmit.length;
    }
    setStdoutText((prev) => prev + toEmit);
    onStdoutRef.current?.(toEmit);
  }, []);

  const emitStderr = useCallback((chunk: string) => {
    if (!chunk) return;
    setStderrText((prev) => prev + chunk);
    onStderrRef.current?.(chunk);
  }, []);

  const resolvePendingChecksAsCancelled = useCallback((reason: string) => {
    for (const [, pending] of pendingChecksRef.current.entries()) {
      window.clearTimeout(pending.timer);
      pending.resolve({
        ok: false,
        compileError: reason,
        passedCount: 0,
        totalCount: 0,
        results: [],
      });
    }
    pendingChecksRef.current.clear();
    if (mountedRef.current) {
      setIsChecking(false);
    }
  }, []);

  const terminateWorker = useCallback(() => {
    clearExecTimer();
    resolvePendingChecksAsCancelled("运行环境已重置，自测未完成。");
    if (workerRef.current) {
      try {
        workerRef.current.terminate();
      } catch {
        // ignore terminate error
      }
      workerRef.current = null;
    }
    readyRef.current = false;
    bootPromiseRef.current = null;
  }, [clearExecTimer, resolvePendingChecksAsCancelled]);

  const handleWorkerMessage = useCallback(
    (event: MessageEvent<WorkerMsg>) => {
      if (!mountedRef.current) return;
      const msg = event.data || {};

      if (msg.type === "checkCasesResult") {
        const reqId = typeof msg.requestId === "number" ? msg.requestId : -1;
        const pending = pendingChecksRef.current.get(reqId);
        if (!pending) return;
        pendingChecksRef.current.delete(reqId);
        window.clearTimeout(pending.timer);
        setIsChecking(pendingChecksRef.current.size > 0);
        if (!msg.ok || !msg.data) {
          pending.resolve({
            ok: false,
            compileError: msg.error || "自测执行失败",
            passedCount: 0,
            totalCount: 0,
            results: [],
          });
          return;
        }
        try {
          const parsed = JSON.parse(msg.data) as SelfCheckRunResult;
          pending.resolve(parsed);
        } catch {
          pending.resolve({
            ok: false,
            compileError: "解析自测结果失败",
            passedCount: 0,
            totalCount: 0,
            results: [],
          });
        }
        return;
      }

      if (msg.type === "analyzeResult") {
        if (msg.requestId !== analyzeReqIdRef.current) return;
        if (!msg.ok || !msg.data) return;
        try {
          const parsed = JSON.parse(msg.data) as AnalyzeResult;
          setSyntaxErrors(parsed.syntaxErrors || []);
          if (parsed.ok) {
            setScopes(parsed.scopes || []);
            setSubscriptHints(parsed.subscriptHints || []);
            setFlowTruncated(Boolean(parsed.truncated));
            setHasValidFlow(true);
          }
        } catch {
          // ignore malformed analyze payload
        }
        return;
      }

      if (typeof msg.runId === "number" && msg.runId !== activeRunIdRef.current) {
        return;
      }

      if (msg.type === "stdout" && typeof msg.data === "string") {
        emitStdout(msg.data, true);
        return;
      }

      if (msg.type === "stderr" && typeof msg.data === "string") {
        emitStderr(msg.data);
        return;
      }

      if (msg.type === "inputRequest") {
        clearExecTimer();
        setWaitingInput({ prompt: String(msg.prompt ?? ""), mode: "run" });
        setPhase("waiting_input");
        return;
      }

      if (msg.type === "needInput") {
        clearExecTimer();
        const prompt = String(msg.prompt ?? "");
        if (prompt) {
          emitStdout(prompt, false);
        }
        setWaitingInput({ prompt, mode: "run" });
        setPhase("waiting_input");
        return;
      }

      if (msg.type === "finished") {
        clearExecTimer();
        setWaitingInput(null);
        setPhase("ready");
        if (!msg.ok) {
          const rawText = msg.error || "运行出错";
          emitStderr(rawText.endsWith("\n") ? rawText : `${rawText}\n`);
          setFriendlyError(
            translatePythonError({
              rawType: msg.errorInfo?.rawType,
              rawMessage: msg.errorInfo?.rawMessage,
              rawText,
              line: msg.errorInfo?.line,
            }),
          );
        }
        return;
      }

      if (msg.type === "traceResult") {
        clearExecTimer();
        if (!msg.ok || !msg.data) {
          setWaitingInput(null);
          setPhase("ready");
          const errText = msg.error || "单步追踪执行失败";
          emitStderr(`${errText}\n`);
          setFriendlyError(translatePythonError({ rawText: errText }));
          return;
        }
        try {
          const parsed = JSON.parse(msg.data) as TraceResult;
          if (parsed.needInput) {
            const prompt = String(parsed.prompt ?? "");
            if (parsed.stdout && parsed.stdout.length > (runContextRef.current?.emittedChars ?? 0)) {
              const delta = parsed.stdout.slice(runContextRef.current?.emittedChars ?? 0);
              emitStdout(delta, false);
            }
            if (prompt) {
              emitStdout(prompt, false);
            }
            setWaitingInput({ prompt, mode: "trace" });
            setPhase("waiting_input");
            return;
          }

          setWaitingInput(null);
          setPhase("ready");
          setTraceResult(parsed);
          setTracedCode(runContextRef.current?.code ?? "");

          if (parsed.error) {
            setFriendlyError(
              translatePythonError({
                rawType: parsed.error.rawType,
                rawMessage: parsed.error.rawMessage,
                rawText: parsed.error.traceback,
                line: parsed.error.line,
              }),
            );
          } else {
            setFriendlyError(null);
          }
        } catch {
          setWaitingInput(null);
          setPhase("ready");
          setFriendlyError(translatePythonError({ rawText: "解析单步追踪结果失败" }));
        }
      }
    },
    [clearExecTimer, emitStderr, emitStdout],
  );

  const ensureReady = useCallback(async (): Promise<Worker> => {
    if (workerRef.current && readyRef.current) {
      return workerRef.current;
    }
    if (bootPromiseRef.current) {
      await bootPromiseRef.current;
      if (workerRef.current && readyRef.current) return workerRef.current;
    }
    if (!hasCustomWorkerRef.current && typeof Worker === "undefined") {
      const msg = "当前环境不支持 Web Worker，无法启动离线 Python 运行时。";
      setBootError(msg);
      setPhase("error");
      throw new Error(msg);
    }

    setBootError(null);
    setPhase("booting");

    const promise = new Promise<void>((resolve, reject) => {
      try {
        const worker = createWorkerRef.current();
        workerRef.current = worker;
        readyRef.current = false;

        const bootTimer = window.setTimeout(() => {
          worker.removeEventListener("message", onBootMsg);
          worker.removeEventListener("error", onBootErr);
          terminateWorker();
          const errMsg = "离线 Python 运行时初始化超时，请点击运行重试。";
          setBootError(errMsg);
          setPhase("error");
          reject(new Error(errMsg));
        }, 35_000);

        const onBootMsg = (event: MessageEvent<WorkerMsg>) => {
          const msg = event.data || {};
          if (msg.type !== "ready") return;
          window.clearTimeout(bootTimer);
          worker.removeEventListener("message", onBootMsg);
          worker.removeEventListener("error", onBootErr);
          if (msg.ok) {
            readyRef.current = true;
            worker.addEventListener("message", handleWorkerMessage);
            worker.addEventListener("error", () => {
              if (!mountedRef.current) return;
              terminateWorker();
              setPhase("error");
              setFriendlyError(
                translatePythonError({ rawType: "WorkerError", rawMessage: "Python 运行环境异常中断，请重新运行" }),
              );
            });
            setPhase("ready");
            resolve();
          } else {
            terminateWorker();
            const errMsg = msg.error || "离线 Python 运行时初始化失败";
            setBootError(errMsg);
            setPhase("error");
            reject(new Error(errMsg));
          }
        };

        const onBootErr = (err: ErrorEvent) => {
          window.clearTimeout(bootTimer);
          worker.removeEventListener("message", onBootMsg);
          worker.removeEventListener("error", onBootErr);
          terminateWorker();
          const errMsg = err.message || "Python Worker 启动异常";
          setBootError(errMsg);
          setPhase("error");
          reject(new Error(errMsg));
        };

        worker.addEventListener("message", onBootMsg);
        worker.addEventListener("error", onBootErr);
        const resolvedBase = resolvePyodideBaseUrl();
        worker.postMessage({
          type: "init",
          pyodideBaseUrl: resolvedBase,
          sharedBuffer: sabRef.current.sharedBuffer,
        });
      } catch (err) {
        terminateWorker();
        const errMsg = err instanceof Error ? err.message : String(err);
        setBootError(errMsg);
        setPhase("error");
        reject(err instanceof Error ? err : new Error(errMsg));
      }
    }).finally(() => {
      bootPromiseRef.current = null;
    });

    bootPromiseRef.current = promise;
    await promise;
    if (!workerRef.current) {
      throw new Error("Worker unavailable after boot");
    }
    return workerRef.current;
  }, [handleWorkerMessage, terminateWorker]);

  const scheduleTimeout = useCallback(
    (runId: number, mode: "run" | "trace") => {
      clearExecTimer();
      const limitMs = mode === "run" ? runTimeoutMs : traceTimeoutMs;
      timeoutRef.current = window.setTimeout(() => {
        if (activeRunIdRef.current !== runId || !mountedRef.current) return;
        activeRunIdRef.current += 1;
        runContextRef.current = null;
        setWaitingInput(null);
        terminateWorker();
        const seconds = Math.round(limitMs / 1000);
        const timeoutMsg =
          mode === "run"
            ? `运行超过 ${seconds} 秒（可能存在死循环或长耗时计算），已自动中止并重启运行环境。`
            : `单步追踪超过 ${seconds} 秒，已自动中止并重启运行环境。`;
        emitStderr(`${timeoutMsg}\n`);
        setFriendlyError({
          title: "执行超时已自动中止",
          explanation: timeoutMsg,
          suggestion: "请检查 while / for 循环条件是否能够正常终止，或缩小测试数据规模后重试。",
          rawType: "TimeoutError",
          rawMessage: timeoutMsg,
        });
        setPhase("idle");
        void ensureReady().catch(() => {});
      }, limitMs);
    },
    [clearExecTimer, emitStderr, ensureReady, runTimeoutMs, terminateWorker, traceTimeoutMs],
  );

  const runCode = useCallback(
    async (code: string, presetStdinText = "") => {
      if (phase === "running" || phase === "tracing" || phase === "waiting_input") {
        activeRunIdRef.current += 1;
        terminateWorker();
      }
      const runId = ++activeRunIdRef.current;
      const stdinLines = splitPresetStdin(presetStdinText);
      const randomSeed = Math.floor(Math.random() * 2_147_483_647);

      setWaitingInput(null);
      setFriendlyError(null);
      setStdoutText("");
      setStderrText("");
      onResetRef.current?.();
      runContextRef.current = {
        mode: "run",
        code,
        stdinLines,
        randomSeed,
        maxSteps: DEFAULT_MAX_STEPS,
        emittedChars: 0,
        skipRemaining: 0,
      };

      try {
        const worker = await ensureReady();
        if (activeRunIdRef.current !== runId) return;
        setPhase("running");
        scheduleTimeout(runId, "run");
        worker.postMessage({
          type: "run",
          code,
          isolated: true,
          stdinLines,
          runId,
          randomSeed,
        });
      } catch (err) {
        if (activeRunIdRef.current !== runId) return;
        const msg = err instanceof Error ? err.message : String(err);
        emitStderr(`${msg}\n`);
      }
    },
    [emitStderr, ensureReady, phase, scheduleTimeout, terminateWorker],
  );

  const traceCode = useCallback(
    async (code: string, presetStdinText = "", maxSteps = DEFAULT_MAX_STEPS): Promise<void> => {
      if (phase === "running" || phase === "tracing" || phase === "waiting_input") {
        activeRunIdRef.current += 1;
        terminateWorker();
      }
      const runId = ++activeRunIdRef.current;
      const stdinLines = splitPresetStdin(presetStdinText);
      const randomSeed = Math.floor(Math.random() * 2_147_483_647);

      setWaitingInput(null);
      setFriendlyError(null);
      setStdoutText("");
      setStderrText("");
      onResetRef.current?.();
      runContextRef.current = {
        mode: "trace",
        code,
        stdinLines,
        randomSeed,
        maxSteps,
        emittedChars: 0,
        skipRemaining: 0,
      };

      try {
        const worker = await ensureReady();
        if (activeRunIdRef.current !== runId) return;
        setPhase("tracing");
        scheduleTimeout(runId, "trace");
        worker.postMessage({
          type: "trace",
          code,
          stdinLines,
          maxSteps,
          runId,
          randomSeed,
        });
      } catch (err) {
        if (activeRunIdRef.current !== runId) return;
        const msg = err instanceof Error ? err.message : String(err);
        emitStderr(`${msg}\n`);
      }
    },
    [emitStderr, ensureReady, phase, scheduleTimeout, terminateWorker],
  );

  const submitInput = useCallback(
    (line: string) => {
      if (!waitingInput) return;
      const cleanLine = line.replace(/\r?\n$/, "");
      const { ctrl, inputText16 } = sabRef.current;

      if (waitingInput.mode === "run" && ctrl && inputText16) {
        emitStdout(`${cleanLine}\n`, false);
        const clamped = cleanLine.slice(0, INPUT_MAX_CODE_UNITS);
        for (let i = 0; i < clamped.length; i++) {
          inputText16[i] = clamped.charCodeAt(i);
        }
        Atomics.store(ctrl, CTRL_INPUT_LEN, clamped.length);
        Atomics.store(ctrl, CTRL_INPUT_READY, 1);
        Atomics.notify(ctrl, CTRL_INPUT_READY);
        setWaitingInput(null);
        setPhase("running");
        scheduleTimeout(activeRunIdRef.current, "run");
        return;
      }

      const ctx = runContextRef.current;
      const worker = workerRef.current;
      if (!ctx || !worker) return;

      emitStdout(`${cleanLine}\n`, false);
      ctx.stdinLines = [...ctx.stdinLines, cleanLine];
      ctx.skipRemaining = ctx.emittedChars;
      const runId = activeRunIdRef.current;
      setWaitingInput(null);

      if (ctx.mode === "run") {
        setPhase("running");
        scheduleTimeout(runId, "run");
        worker.postMessage({
          type: "run",
          code: ctx.code,
          isolated: true,
          stdinLines: ctx.stdinLines,
          runId,
          randomSeed: ctx.randomSeed,
        });
      } else {
        setPhase("tracing");
        scheduleTimeout(runId, "trace");
        worker.postMessage({
          type: "trace",
          code: ctx.code,
          stdinLines: ctx.stdinLines,
          maxSteps: ctx.maxSteps,
          runId,
          randomSeed: ctx.randomSeed,
        });
      }
    },
    [emitStdout, scheduleTimeout, waitingInput],
  );

  const stopExecution = useCallback(() => {
    activeRunIdRef.current += 1;
    runContextRef.current = null;
    setWaitingInput(null);
    terminateWorker();
    emitStderr("已手动停止本次执行。\n");
    setPhase("idle");
    void ensureReady().catch(() => {});
  }, [emitStderr, ensureReady, terminateWorker]);

  const runSelfChecks = useCallback(
    async (code: string, cases: SelfCheckCase[]): Promise<SelfCheckRunResult> => {
      if (cases.length === 0) {
        return { ok: true, passedCount: 0, totalCount: 0, results: [] };
      }
      const requestId = ++checkReqIdRef.current;
      setIsChecking(true);
      try {
        const worker = await ensureReady();
        return await new Promise<SelfCheckRunResult>((resolve) => {
          const timer = window.setTimeout(() => {
            pendingChecksRef.current.delete(requestId);
            setIsChecking(false);
            terminateWorker();
            void ensureReady().catch(() => {});
            resolve({
              ok: false,
              compileError: `自测执行超时（超过 ${Math.round(SELF_CHECK_TIMEOUT_MS / 1000)} 秒未结束，可能存在死循环），已自动中止。`,
              passedCount: 0,
              totalCount: cases.length,
              results: [],
            });
          }, SELF_CHECK_TIMEOUT_MS);

          pendingChecksRef.current.set(requestId, { resolve, timer });
          worker.postMessage({
            type: "checkCases",
            code,
            requestId,
            cases: cases.map((c) => ({
              id: c.id,
              label: c.label,
              stdinLines: splitPresetStdin(c.stdin),
              expectedStdout: c.expectedStdout,
            })),
          });
        });
      } catch (err) {
        setIsChecking(false);
        const msg = err instanceof Error ? err.message : String(err);
        return {
          ok: false,
          compileError: msg,
          passedCount: 0,
          totalCount: cases.length,
          results: [],
        };
      }
    },
    [ensureReady, terminateWorker],
  );

  const analyzeCode = useCallback(
    (code: string, immediate = false) => {
      if (analyzeTimerRef.current !== null) {
        window.clearTimeout(analyzeTimerRef.current);
        analyzeTimerRef.current = null;
      }
      const dispatch = () => {
        const requestId = ++analyzeReqIdRef.current;
        void ensureReady()
          .then((worker) => {
            if (!mountedRef.current || requestId !== analyzeReqIdRef.current) return;
            worker.postMessage({ type: "analyze", code, requestId });
          })
          .catch(() => {
            // boot error handled in state
          });
      };
      if (immediate) {
        dispatch();
      } else {
        analyzeTimerRef.current = window.setTimeout(dispatch, analyzeDebounceMs);
      }
    },
    [analyzeDebounceMs, ensureReady],
  );

  const clearTrace = useCallback(() => {
    setTraceResult(null);
    setTracedCode("");
  }, []);

  const clearOutputs = useCallback(() => {
    setStdoutText("");
    setStderrText("");
    setFriendlyError(null);
    onResetRef.current?.();
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void ensureReady().catch(() => {});
    return () => {
      mountedRef.current = false;
      if (analyzeTimerRef.current !== null) {
        window.clearTimeout(analyzeTimerRef.current);
      }
      terminateWorker();
    };
  }, [ensureReady, terminateWorker]);

  return {
    phase,
    bootError,
    waitingInput,
    friendlyError,
    stdoutText,
    stderrText,
    traceResult,
    tracedCode,
    syntaxErrors,
    scopes,
    subscriptHints,
    flowTruncated,
    hasValidFlow,
    isChecking,
    supportsSab: Boolean(sabRef.current.sharedBuffer),
    ensureReady,
    runCode,
    traceCode,
    runSelfChecks,
    submitInput,
    stopExecution,
    analyzeCode,
    clearTrace,
    clearOutputs,
  };
}
