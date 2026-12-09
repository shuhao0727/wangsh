import { ML_LAB_PYTHON_SOURCE } from "./pythonLibs/mlLabPy";
import { DL_LAB_PYTHON_SOURCE } from "./pythonLibs/dlLabPy";
import { AGENT_LAB_PYTHON_SOURCE } from "./pythonLibs/agentLabPy";
import { resolvePyodideBaseUrl } from "../../../lib/python/pyodideConfig";
import type { LabRunPayload, LabRunResult } from "./types";

const LAB_JSON_MARKER = "__WANGSH_LAB_JSON__:";
const RUN_TIMEOUT_MS = 10_000;
const BOOT_TIMEOUT_MS = 35_000;

export const LAB_HELPER_SOURCES = {
  ml_lab: ML_LAB_PYTHON_SOURCE,
  dl_lab: DL_LAB_PYTHON_SOURCE,
  agent_lab: AGENT_LAB_PYTHON_SOURCE,
} as const;

export type LabHelperName = keyof typeof LAB_HELPER_SOURCES;
export type EngineStatus = "idle" | "booting" | "ready" | "running" | "error";

interface WorkerMessage {
  type?: string;
  ok?: boolean;
  data?: string;
  error?: string;
}

function buildWrappedScript(
  userCode: string,
  helperName: LabHelperName,
  injectedData: Record<string, unknown> | undefined,
  needInstallHelpers: boolean,
): string {
  const parts: string[] = [];

  if (needInstallHelpers) {
    parts.push(
      "import sys, types",
      "def _ws_install_mod(name, src):",
      "    mod = types.ModuleType(name)",
      "    exec(compile(src, f'<{name}>', 'exec'), mod.__dict__)",
      "    sys.modules[name] = mod",
      `_ws_install_mod('ml_lab', ${JSON.stringify(ML_LAB_PYTHON_SOURCE)})`,
      `_ws_install_mod('dl_lab', ${JSON.stringify(DL_LAB_PYTHON_SOURCE)})`,
      `_ws_install_mod('agent_lab', ${JSON.stringify(AGENT_LAB_PYTHON_SOURCE)})`,
    );
  }

  parts.push(
    "import json as _ws_json, sys as _ws_sys",
    `_ws_injected = _ws_json.loads(${JSON.stringify(JSON.stringify(injectedData ?? {}))})`,
    "for _ws_name in ('ml_lab', 'dl_lab', 'agent_lab'):",
    "    _m = _ws_sys.modules.get(_ws_name)",
    "    if _m is not None:",
    "        _m._PAYLOAD = None",
    "        _m._set_injected(_ws_injected)",
    `_ws_user_code = ${JSON.stringify(userCode)}`,
    "exec(compile(_ws_user_code, '<实验台代码>', 'exec'), {'__name__': '__main__'})",
    `_ws_sys.modules[${JSON.stringify(helperName)}]._flush_payload()`,
  );

  return parts.join("\n");
}

export function extractLabOutput(rawStdout: string): { cleanStdout: string; payload: LabRunPayload | null } {
  const lines = rawStdout.split(/\r?\n/);
  const kept: string[] = [];
  let payload: LabRunPayload | null = null;

  for (const line of lines) {
    if (line.startsWith(LAB_JSON_MARKER)) {
      const jsonText = line.slice(LAB_JSON_MARKER.length);
      try {
        payload = JSON.parse(jsonText) as LabRunPayload;
      } catch {
        kept.push(line);
      }
    } else {
      kept.push(line);
    }
  }

  while (kept.length > 0 && kept[kept.length - 1] === "") {
    kept.pop();
  }
  return { cleanStdout: kept.join("\n"), payload };
}

function formatPythonError(raw: string): string {
  const text = String(raw || "").trim();
  if (!text) return "代码执行失败，请检查语法后重试。";
  const markerIdx = text.indexOf('File "<实验台代码>"');
  if (markerIdx >= 0) {
    return text.slice(markerIdx);
  }
  return text;
}

export class PyodideLabEngine {
  private worker: Worker | null = null;
  private ready = false;
  private helpersInstalled = false;
  private bootPromise: Promise<void> | null = null;
  private activeCancel: (() => void) | null = null;
  private onStatusChange?: (status: EngineStatus) => void;

  constructor(options?: { onStatusChange?: (status: EngineStatus) => void }) {
    this.onStatusChange = options?.onStatusChange;
  }

  private setStatus(status: EngineStatus) {
    this.onStatusChange?.(status);
  }

  private createWorker(): Worker {
    return new Worker(
      new URL("../../../lib/python/pyodide.worker.ts", import.meta.url),
      { type: "module" },
    );
  }

  async ensureReady(): Promise<void> {
    if (this.worker && this.ready) return;
    if (this.bootPromise) return this.bootPromise;

    this.setStatus("booting");
    this.bootPromise = new Promise<void>((resolve, reject) => {
      if (typeof Worker === "undefined") {
        this.setStatus("error");
        reject(new Error("当前浏览器不支持 Web Worker，无法运行离线 Python 沙箱，请换用新版 Chrome / Edge / Safari。"));
        return;
      }
      let bootTimer = 0;
      const clearBootTimer = () => {
        if (bootTimer) {
          window.clearTimeout(bootTimer);
          bootTimer = 0;
        }
      };
      try {
        const worker = this.createWorker();
        this.worker = worker;
        this.ready = false;
        this.helpersInstalled = false;

        const onInitMessage = (event: MessageEvent<WorkerMessage>) => {
          const msg = event.data || {};
          if (msg.type !== "ready") return;
          clearBootTimer();
          worker.removeEventListener("message", onInitMessage);
          worker.removeEventListener("error", onInitError);
          if (msg.ok) {
            this.ready = true;
            this.setStatus("ready");
            resolve();
          } else {
            this.terminate();
            this.setStatus("error");
            reject(new Error(msg.error || "离线 Python 运行时初始化失败"));
          }
        };

        const onInitError = (err: ErrorEvent) => {
          clearBootTimer();
          worker.removeEventListener("message", onInitMessage);
          worker.removeEventListener("error", onInitError);
          this.terminate();
          this.setStatus("error");
          reject(new Error(err.message || "Python Worker 启动异常"));
        };

        bootTimer = window.setTimeout(() => {
          worker.removeEventListener("message", onInitMessage);
          worker.removeEventListener("error", onInitError);
          this.terminate();
          this.setStatus("error");
          reject(new Error("离线 Python 运行时初始化超时，请点击运行重试或检查本地静态资源加载。"));
        }, BOOT_TIMEOUT_MS);

        worker.addEventListener("message", onInitMessage);
        worker.addEventListener("error", onInitError);
        worker.postMessage({ type: "init", pyodideBaseUrl: resolvePyodideBaseUrl() });
      } catch (err) {
        clearBootTimer();
        this.terminate();
        this.setStatus("error");
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    }).finally(() => {
      this.bootPromise = null;
    });

    return this.bootPromise;
  }

  async run(
    userCode: string,
    options: {
      helperName: LabHelperName;
      injectedData?: Record<string, unknown>;
      timeoutMs?: number;
    },
  ): Promise<LabRunResult> {
    const startAt = performance.now();
    try {
      await this.ensureReady();
    } catch (err) {
      return {
        ok: false,
        stdout: "",
        stderr: "",
        error: err instanceof Error ? err.message : String(err),
        durationMs: Math.round(performance.now() - startAt),
        payload: null,
      };
    }

    const worker = this.worker;
    if (!worker) {
      return {
        ok: false,
        stdout: "",
        stderr: "",
        error: "Python 运行环境尚未就绪",
        durationMs: Math.round(performance.now() - startAt),
        payload: null,
      };
    }

    const needInstall = !this.helpersInstalled;
    const script = buildWrappedScript(userCode, options.helperName, options.injectedData, needInstall);
    const timeoutMs = options.timeoutMs ?? RUN_TIMEOUT_MS;

    this.setStatus("running");

    return new Promise<LabRunResult>((resolve) => {
      let stdoutBuf = "";
      let stderrBuf = "";
      let settled = false;

      const finish = (res: LabRunResult) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        worker.removeEventListener("message", onMsg);
        worker.removeEventListener("error", onErr);
        this.activeCancel = null;
        if (this.worker === worker) {
          this.setStatus("ready");
        }
        resolve(res);
      };

      const onMsg = (event: MessageEvent<WorkerMessage>) => {
        const msg = event.data || {};
        if (msg.type === "stdout" && typeof msg.data === "string") {
          stdoutBuf += msg.data;
          return;
        }
        if (msg.type === "stderr" && typeof msg.data === "string") {
          stderrBuf += msg.data;
          return;
        }
        if (msg.type === "finished" || msg.type === "done") {
          if (needInstall && msg.ok) {
            this.helpersInstalled = true;
          }
          const { cleanStdout, payload } = extractLabOutput(stdoutBuf);
          const durationMs = Math.max(1, Math.round(performance.now() - startAt));
          if (msg.ok) {
            finish({
              ok: true,
              stdout: cleanStdout,
              stderr: stderrBuf.trim(),
              durationMs,
              payload,
            });
          } else {
            finish({
              ok: false,
              stdout: cleanStdout,
              stderr: stderrBuf.trim(),
              error: formatPythonError(msg.error || stderrBuf || "运行出错"),
              durationMs,
              payload,
            });
          }
        }
      };

      const onErr = (err: ErrorEvent) => {
        this.terminate();
        finish({
          ok: false,
          stdout: "",
          stderr: "",
          error: err.message || "Python 沙箱意外中止，已自动重置",
          durationMs: Math.max(1, Math.round(performance.now() - startAt)),
          payload: null,
        });
      };

      const timer = window.setTimeout(() => {
        this.terminate();
        finish({
          ok: false,
          stdout: "",
          stderr: "",
          error: `运行超过 ${Math.round(timeoutMs / 1000)} 秒（可能存在死循环），已自动重启离线沙箱。`,
          durationMs: Math.round(performance.now() - startAt),
          payload: null,
        });
      }, timeoutMs);

      this.activeCancel = () => {
        finish({
          ok: false,
          stdout: "",
          stderr: "",
          error: "本次运行已取消",
          durationMs: Math.round(performance.now() - startAt),
          payload: null,
        });
      };

      worker.addEventListener("message", onMsg);
      worker.addEventListener("error", onErr);
      worker.postMessage({ type: "run", code: script });
    });
  }

  terminate() {
    if (this.activeCancel) {
      const cancel = this.activeCancel;
      this.activeCancel = null;
      cancel();
    }
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // ignore
      }
      this.worker = null;
    }
    this.ready = false;
    this.helpersInstalled = false;
    this.setStatus("idle");
  }
}
