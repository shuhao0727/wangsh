export interface TerminalConnectionState {
  sessionId: string;
  ready: boolean;
  fatalError?: string | null;
}

export const TERMINAL_FATAL_CLOSE_MESSAGES: Readonly<Record<number, string>> = {
  4401: "登录态失效（Code: 4401），请重新登录后再试。",
  4403: "无权访问该会话终端（Code: 4403）。",
  4404: "会话不存在或已结束（Code: 4404）。",
  4500: "终端附着失败（Code: 4500），请点击“运行”重建会话。",
};

export function getTerminalFatalCloseMessage(code: number): string | null {
  return TERMINAL_FATAL_CLOSE_MESSAGES[code] ?? null;
}

const READY_FRAME = '{"type":"pythonlab.terminal.ready","version":1}';

export function isTerminalReadyFrame(data: unknown): boolean {
  if (!(data instanceof ArrayBuffer) || data.byteLength !== READY_FRAME.length) return false;
  return new Uint8Array(data).every((value, index) => value === READY_FRAME.charCodeAt(index));
}

type Waiter = { resolve: () => void; reject: (error: Error) => void };

export function createTerminalReadiness() {
  let sessionId: string | null = null;
  let ready = false;
  let fatalError: string | null = null;
  const waiters = new Set<Waiter>();
  const cancel = () => {
    ready = false;
    fatalError = null;
    for (const waiter of [...waiters]) waiter.reject(new Error("终端等待已取消"));
  };
  return {
    select(nextSessionId: string) {
      cancel();
      sessionId = nextSessionId;
    },
    reset() {
      cancel();
      sessionId = null;
    },
    update(nextSessionId: string, nextReady: boolean) {
      if (nextSessionId !== sessionId) return;
      ready = nextReady;
      if (ready) {
        fatalError = null;
        for (const waiter of [...waiters]) waiter.resolve();
      }
    },
    fail(nextSessionId: string, reason: string) {
      if (nextSessionId !== sessionId) return;
      ready = false;
      fatalError = reason.trim() || "终端连接被拒绝";
      const err = new Error(fatalError);
      for (const waiter of [...waiters]) waiter.reject(err);
    },
    isReady(expectedSessionId: string) {
      return expectedSessionId === sessionId && ready;
    },
    wait(expectedSessionId: string, timeoutMs = 10000, signal?: AbortSignal): Promise<void> {
      if (expectedSessionId !== sessionId || signal?.aborted) return Promise.reject(new Error("终端等待已取消"));
      if (fatalError) return Promise.reject(new Error(fatalError));
      if (ready) return Promise.resolve();
      return new Promise<void>((resolve, reject) => {
        const finish = (error?: Error) => {
          clearTimeout(timer);
          signal?.removeEventListener("abort", abort);
          waiters.delete(waiter);
          if (error) reject(error);
          else resolve();
        };
        const abort = () => finish(new Error("终端等待已取消"));
        const waiter: Waiter = { resolve: () => finish(), reject: finish };
        const timer = setTimeout(() => finish(new Error("终端连接未就绪，请停止后重试")), timeoutMs);
        waiters.add(waiter);
        signal?.addEventListener("abort", abort, { once: true });
      });
    },
  };
}
