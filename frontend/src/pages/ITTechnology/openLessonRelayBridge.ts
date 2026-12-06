import { useEffect, type RefObject } from "react";

/**
 * 公开课托管 iframe 沙箱策略：
 * 刻意不授予 `allow-same-origin`，使上传课件运行在不透明源（opaque origin），
 * 从浏览器引擎层杜绝课件脚本读取主站 Cookie / localStorage 凭据或直调后台接口。
 */
export const OPEN_LESSON_IFRAME_SANDBOX =
  "allow-scripts allow-forms allow-downloads allow-modals";

export const RELAY_BRIDGE_CHANNEL = "__ws_open_lesson_relay_bridge_v1__";

export type RelayBridgeMode = "student" | "teacher";

const STUDENT_ALLOWED: ReadonlyArray<{ method: string; suffix: string }> = [
  { method: "GET", suffix: "/list" },
  { method: "GET", suffix: "/state" },
  { method: "GET", suffix: "/events" },
  { method: "POST", suffix: "/push" },
  { method: "POST", suffix: "/ai" },
];

const TEACHER_EXTRA_ALLOWED: ReadonlyArray<{ method: string; suffix: string }> = [
  { method: "PUT", suffix: "/state" },
  { method: "DELETE", suffix: "/clear" },
  { method: "GET", suffix: "/batches" },
  { method: "POST", suffix: "/batches" },
  { method: "PUT", suffix: "/batches/active" },
  { method: "GET", suffix: "/export" },
];

/**
 * 严格白名单校验：仅允许沙箱内课件代理访问“当前这门公开课”的合法中转端点。
 * 拒绝任何路径穿越（`..`）、跨课访问、外部域名或主站管理/用户/认证接口。
 */
export function isAllowedRelayBridgeRequest(
  lessonCode: string,
  mode: RelayBridgeMode,
  method: string,
  rawUrl: string,
): boolean {
  const safeCode = lessonCode.trim();
  if (!safeCode || !rawUrl || !rawUrl.startsWith("/")) return false;
  if (rawUrl.startsWith("//") || rawUrl.includes("\\") || rawUrl.includes("..")) return false;

  let parsed: URL;
  try {
    parsed = new URL(rawUrl, "http://wangsh.local");
  } catch {
    return false;
  }
  if (parsed.origin !== "http://wangsh.local") return false;

  const expectedPrefix = `/api/v1/it/open-lessons/relay/${encodeURIComponent(safeCode)}`;
  const rawPrefix = `/api/v1/it/open-lessons/relay/${safeCode}`;
  let suffix: string | null = null;
  if (parsed.pathname.startsWith(expectedPrefix)) {
    suffix = parsed.pathname.slice(expectedPrefix.length);
  } else if (parsed.pathname.startsWith(rawPrefix)) {
    suffix = parsed.pathname.slice(rawPrefix.length);
  }
  if (!suffix) return false;

  const upperMethod = method.toUpperCase();
  const allowedList =
    mode === "teacher" ? [...STUDENT_ALLOWED, ...TEACHER_EXTRA_ALLOWED] : STUDENT_ALLOWED;
  return allowedList.some((rule) => rule.method === upperMethod && rule.suffix === suffix);
}

interface BridgeFetchMessage {
  channel: string;
  kind: "fetch";
  id: string;
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

interface BridgeSseOpenMessage {
  channel: string;
  kind: "sse:open";
  id: string;
  url: string;
}

interface BridgeSseCloseMessage {
  channel: string;
  kind: "sse:close";
  id: string;
}

type BridgeMessage = BridgeFetchMessage | BridgeSseOpenMessage | BridgeSseCloseMessage;

/**
 * 宿主页面桥接 Hook：为沙箱内的公开课 iframe 代理白名单内的中转 fetch 与 SSE。
 */
export function useOpenLessonRelayBridge(
  iframeRef: RefObject<HTMLIFrameElement | null>,
  lessonCode: string | null | undefined,
  mode: RelayBridgeMode,
  resetKey?: string | number,
): void {
  useEffect(() => {
    // resetKey 用于在 iframe 重挂刷新时重建桥接并关闭旧 SSE 连接
    void resetKey;
    const code = (lessonCode || "").trim();
    if (!code) return;

    const sseMap = new Map<string, EventSource>();

    const postBack = (target: MessageEventSource | null, payload: Record<string, unknown>) => {
      if (!target || typeof (target as Window).postMessage !== "function") return;
      (target as Window).postMessage({ channel: RELAY_BRIDGE_CHANNEL, ...payload }, "*");
    };

    const onMessage = (event: MessageEvent) => {
      const frameWindow = iframeRef.current?.contentWindow;
      if (!frameWindow || event.source !== frameWindow) return;
      const msg = event.data as BridgeMessage | null;
      if (!msg || msg.channel !== RELAY_BRIDGE_CHANNEL) return;

      if (msg.kind === "fetch") {
        const method = String(msg.method || "GET").toUpperCase();
        if (!isAllowedRelayBridgeRequest(code, mode, method, msg.url)) {
          postBack(event.source, {
            kind: "fetch:res",
            id: msg.id,
            status: 403,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ detail: "沙箱策略拒绝访问该接口" }),
          });
          return;
        }
        const safeHeaders: Record<string, string> = {};
        if (msg.headers) {
          for (const [k, v] of Object.entries(msg.headers)) {
            const lk = k.toLowerCase();
            if (lk === "content-type" || lk === "accept") {
              safeHeaders[lk] = String(v);
            }
          }
        }
        void fetch(msg.url, {
          method,
          headers: safeHeaders,
          body: method === "GET" || method === "HEAD" ? undefined : msg.body,
          credentials: mode === "teacher" ? "include" : "same-origin",
        })
          .then(async (res) => {
            const text = await res.text();
            postBack(event.source, {
              kind: "fetch:res",
              id: msg.id,
              status: res.status,
              headers: { "content-type": res.headers.get("content-type") || "application/json" },
              body: text,
            });
          })
          .catch(() => {
            postBack(event.source, {
              kind: "fetch:res",
              id: msg.id,
              error: "中转请求失败",
            });
          });
        return;
      }

      if (msg.kind === "sse:open") {
        if (!isAllowedRelayBridgeRequest(code, mode, "GET", msg.url)) {
          postBack(event.source, { kind: "sse:error", id: msg.id });
          return;
        }
        sseMap.get(msg.id)?.close();
        const es = new EventSource(msg.url, { withCredentials: mode === "teacher" });
        es.onopen = () => {
          postBack(event.source, { kind: "sse:opened", id: msg.id });
        };
        es.onmessage = (sseEvt) => {
          postBack(event.source, { kind: "sse:message", id: msg.id, data: sseEvt.data });
        };
        es.onerror = () => {
          postBack(event.source, { kind: "sse:error", id: msg.id });
        };
        sseMap.set(msg.id, es);
        return;
      }

      if (msg.kind === "sse:close") {
        sseMap.get(msg.id)?.close();
        sseMap.delete(msg.id);
      }
    };

    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      for (const es of sseMap.values()) es.close();
      sseMap.clear();
    };
  }, [iframeRef, lessonCode, mode, resetKey]);
}
