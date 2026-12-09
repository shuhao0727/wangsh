import { installPyodideStdIo } from "./pyodideStdIo";
import { PYTHON_TRACER_BOOTSTRAP } from "./pythonTracerSource";
import { PYTHON_AST_FLOW_BOOTSTRAP } from "./pythonAstFlowSource";

export type PyodideWorkerInitMessage = {
  type: "init";
  pyodideBaseUrl: string;
  sharedBuffer?: SharedArrayBuffer | null;
};

export type PyodideWorkerRunMessage = {
  type: "run";
  code: string;
  isolated?: boolean;
  stdinLines?: string[];
  runId?: number;
  randomSeed?: number | null;
};

export type PyodideWorkerTraceMessage = {
  type: "trace";
  code: string;
  stdinLines?: string[];
  maxSteps?: number;
  runId: number;
  randomSeed?: number | null;
};

export type PyodideWorkerAnalyzeMessage = {
  type: "analyze";
  code: string;
  requestId: number;
};

export type PyodideWorkerCheckCasesMessage = {
  type: "checkCases";
  code: string;
  cases: Array<{
    id: string;
    label: string;
    stdinLines: string[];
    expectedStdout: string;
  }>;
  requestId: number;
};

export type PyodideWorkerInMessage =
  | PyodideWorkerInitMessage
  | PyodideWorkerRunMessage
  | PyodideWorkerTraceMessage
  | PyodideWorkerAnalyzeMessage
  | PyodideWorkerCheckCasesMessage;

type OutMessage =
  | { type: "ready"; ok: boolean; error?: string }
  | { type: "stdout"; data: string; runId?: number }
  | { type: "stderr"; data: string; runId?: number }
  | { type: "inputRequest"; prompt: string; runId?: number }
  | { type: "needInput"; prompt: string; consumedCount: number; runId?: number }
  | {
      type: "finished";
      ok: boolean;
      error?: string;
      runId?: number;
      errorInfo?: {
        rawType?: string;
        rawMessage?: string;
        line?: number;
        col?: number;
        traceback?: string;
      };
    }
  | { type: "traceResult"; runId: number; ok: boolean; data?: string; error?: string }
  | { type: "analyzeResult"; requestId: number; ok: boolean; data?: string; error?: string }
  | { type: "checkCasesResult"; requestId: number; ok: boolean; data?: string; error?: string };

type PyProxyLike = {
  destroy: () => void;
};

type PyodideRuntime = {
  globals: {
    get: (name: string) => (...args: unknown[]) => unknown;
  };
  toPy: (val: unknown) => PyProxyLike;
  runPythonAsync: (code: string) => Promise<unknown>;
  setStdout?: (opts: { write: (s: unknown) => number }) => void;
  setStderr?: (opts: { write: (s: unknown) => number }) => void;
};

type WorkerScopeLike = {
  postMessage: (message: OutMessage) => void;
  onmessage: ((event: MessageEvent<PyodideWorkerInMessage>) => unknown) | null;
  importScripts?: (...urls: string[]) => void;
  loadPyodide?: (opts: { indexURL: string }) => Promise<PyodideRuntime>;
  location?: { origin?: string };
};

declare const self: WorkerScopeLike;

let pyodide: PyodideRuntime | null = null;
let sharedBuffer: SharedArrayBuffer | null = null;
let ctrl: Int32Array | null = null;
let inputText16: Uint16Array | null = null;

const CTRL_HEADER_I32_LEN = 64;
const INPUT_MAX_CODE_UNITS = 8192;
const CTRL_INPUT_READY = 3;
const CTRL_INPUT_LEN = 4;

function post(message: OutMessage) {
  self.postMessage(message);
}

function initSharedViews(buffer: SharedArrayBuffer | null | undefined) {
  sharedBuffer = buffer ?? null;
  ctrl = null;
  inputText16 = null;
  if (!sharedBuffer) return;
  ctrl = new Int32Array(sharedBuffer, 0, CTRL_HEADER_I32_LEN);
  const inputOffset = CTRL_HEADER_I32_LEN * 4;
  inputText16 = new Uint16Array(sharedBuffer, inputOffset, INPUT_MAX_CODE_UNITS);
}

function waitForInput(prompt: string, runId?: number): string {
  if (!ctrl || !inputText16) return "";
  Atomics.store(ctrl, CTRL_INPUT_READY, 0);
  Atomics.store(ctrl, CTRL_INPUT_LEN, 0);
  post({ type: "inputRequest", prompt, runId });
  Atomics.wait(ctrl, CTRL_INPUT_READY, 0);
  const len = Atomics.load(ctrl, CTRL_INPUT_LEN);
  let value = "";
  for (let i = 0; i < len; i++) value += String.fromCharCode(inputText16[i]);
  return value;
}

async function loadPyodideFrom(baseUrl: string) {
  let resolvedBaseUrl = baseUrl;
  if (!/^https?:\/\//i.test(resolvedBaseUrl)) {
    const workerOrigin = self.location?.origin;
    if (workerOrigin) {
      resolvedBaseUrl = new URL(resolvedBaseUrl, workerOrigin).toString();
    }
  }
  const normalizedBase = `${resolvedBaseUrl.replace(/\/+$/, "")}/`;

  const importScriptsShim = (...urls: string[]) => {
    for (const rawUrl of urls) {
      const url = new URL(String(rawUrl), normalizedBase).toString();
      const xhr = new XMLHttpRequest();
      xhr.open("GET", url, false);
      xhr.send();
      if ((xhr.status >= 200 && xhr.status < 300) || (xhr.status === 0 && xhr.responseText)) {
        (0, eval)(`${xhr.responseText}\n//# sourceURL=${url}`);
        continue;
      }
      throw new Error(`importScripts shim: failed to load ${url} (status ${xhr.status})`);
    }
  };

  try {
    self.importScripts = importScriptsShim;
  } catch {
    // ignore
  }

  try {
    Object.defineProperty(self, "importScripts", {
      value: importScriptsShim,
      configurable: true,
      writable: true,
    });
  } catch {
    // ignore
  }

  const pyodideModule = (await import(/* @vite-ignore */ `${normalizedBase}pyodide.mjs`)) as {
    loadPyodide?: (opts: { indexURL: string }) => Promise<PyodideRuntime>;
  };
  const loadPyodide = pyodideModule?.loadPyodide || self.loadPyodide;
  if (typeof loadPyodide !== "function") {
    throw new Error("loadPyodide not found in pyodide.mjs");
  }

  pyodide = await loadPyodide({ indexURL: normalizedBase });
  await pyodide.runPythonAsync(PYTHON_TRACER_BOOTSTRAP);
  await pyodide.runPythonAsync(PYTHON_AST_FLOW_BOOTSTRAP);
}

async function runLegacyCode(code: string) {
  if (!pyodide) throw new Error("pyodide not ready");
  await pyodide.runPythonAsync(code);
}

async function runIsolatedCode(message: PyodideWorkerRunMessage) {
  if (!pyodide) throw new Error("pyodide not ready");
  const runFn = pyodide.globals.get("__py_run_plain_v2");
  const stdinProxy = pyodide.toPy(message.stdinLines ?? []);
  const hasSab = Boolean(ctrl);
  const inputHook = hasSab ? (prompt: string) => waitForInput(prompt, message.runId) : null;
  try {
    const jsonResult = String(
      runFn(message.code, stdinProxy, hasSab, inputHook, message.randomSeed ?? null),
    );
    return JSON.parse(jsonResult) as {
      ok: boolean;
      needInput?: boolean;
      prompt?: string;
      consumedCount?: number;
      errorType?: string;
      errorMessage?: string;
      errorLine?: number;
      errorCol?: number;
      traceback?: string;
    };
  } finally {
    try {
      stdinProxy.destroy();
    } catch {
      // ignore
    }
  }
}

async function handleInit(message: PyodideWorkerInitMessage) {
  initSharedViews(message.sharedBuffer);
  try {
    await loadPyodideFrom(message.pyodideBaseUrl);
    post({ type: "ready", ok: true });
  } catch (error: unknown) {
    post({
      type: "ready",
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

self.onmessage = async (event: MessageEvent<PyodideWorkerInMessage>) => {
  const message = event.data;
  try {
    if (message.type === "init") {
      await handleInit(message);
      return;
    }

    if (message.type === "run") {
      const stdio = installPyodideStdIo({
        pyodide,
        onStdout: (text) => post({ type: "stdout", data: String(text ?? ""), runId: message.runId }),
        onStderr: (text) => post({ type: "stderr", data: String(text ?? ""), runId: message.runId }),
      });

      if (!message.isolated) {
        try {
          await runLegacyCode(message.code);
          await stdio.flush();
          post({ type: "finished", ok: true, runId: message.runId });
        } catch (error: unknown) {
          await stdio.flush();
          post({
            type: "finished",
            ok: false,
            runId: message.runId,
            error: error instanceof Error ? error.message : String(error),
          });
        }
        return;
      }

      try {
        const res = await runIsolatedCode(message);
        await stdio.flush();
        if (res.needInput) {
          post({
            type: "needInput",
            runId: message.runId,
            prompt: res.prompt ?? "",
            consumedCount: Number(res.consumedCount ?? 0),
          });
          return;
        }
        if (res.ok) {
          post({ type: "finished", ok: true, runId: message.runId });
        } else {
          const formatted = res.traceback || `${res.errorType || "Error"}: ${res.errorMessage || "运行出错"}`;
          post({
            type: "finished",
            ok: false,
            runId: message.runId,
            error: formatted,
            errorInfo: {
              rawType: res.errorType,
              rawMessage: res.errorMessage,
              line: res.errorLine,
              col: res.errorCol,
              traceback: res.traceback,
            },
          });
        }
      } catch (error: unknown) {
        await stdio.flush();
        post({
          type: "finished",
          ok: false,
          runId: message.runId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      return;
    }

    if (message.type === "trace") {
      if (!pyodide) throw new Error("pyodide not ready");
      const traceFn = pyodide.globals.get("__py_trace_code");
      const stdinProxy = pyodide.toPy(message.stdinLines ?? []);
      try {
        const jsonText = String(
          traceFn(
            message.code,
            stdinProxy,
            message.maxSteps ?? 5000,
            message.randomSeed ?? null,
          ),
        );
        post({ type: "traceResult", runId: message.runId, ok: true, data: jsonText });
      } catch (error: unknown) {
        post({
          type: "traceResult",
          runId: message.runId,
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        });
      } finally {
        try {
          stdinProxy.destroy();
        } catch {
          // ignore
        }
      }
      return;
    }

    if (message.type === "analyze") {
      if (!pyodide) throw new Error("pyodide not ready");
      const analyzeFn = pyodide.globals.get("__py_analyze_code");
      try {
        const jsonText = String(analyzeFn(message.code));
        post({ type: "analyzeResult", requestId: message.requestId, ok: true, data: jsonText });
      } catch (error: unknown) {
        post({
          type: "analyzeResult",
          requestId: message.requestId,
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      return;
    }

    if (message.type === "checkCases") {
      if (!pyodide) throw new Error("pyodide not ready");
      const checkFn = pyodide.globals.get("__py_run_check_cases");
      try {
        const jsonText = String(checkFn(message.code, JSON.stringify(message.cases)));
        post({ type: "checkCasesResult", requestId: message.requestId, ok: true, data: jsonText });
      } catch (error: unknown) {
        post({
          type: "checkCasesResult",
          requestId: message.requestId,
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  } catch (error: unknown) {
    post({ type: "stderr", data: error instanceof Error ? error.message : String(error) });
  }
};
