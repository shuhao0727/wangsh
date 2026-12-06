import { useEffect, useRef } from "react";

export interface UseEventSourceOptions<T = unknown> {
  /** SSE 端点 URL；为空或 enabled=false 时不建立连接 */
  url: string | null | undefined;
  enabled?: boolean;
  withCredentials?: boolean;
  /** 是否在出错后按指数退避重连，默认 true */
  reconnect?: boolean;
  initialRetryMs?: number;
  maxRetryMs?: number;
  /** 收到已解析 JSON 消息时的回调 */
  onMessage: (payload: T) => void;
}

/**
 * 统一的 SSE（EventSource）订阅 Hook：
 * 集中处理 JSON 解析、指数退避重连与卸载清理，避免多处页面重复维护连接状态机。
 */
export function useEventSource<T = unknown>({
  url,
  enabled = true,
  withCredentials = true,
  reconnect = true,
  initialRetryMs = 1000,
  maxRetryMs = 60000,
  onMessage,
}: UseEventSourceOptions<T>): void {
  const onMessageRef = useRef(onMessage);

  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  useEffect(() => {
    if (!enabled || !url) return;
    let stopped = false;
    let stream: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retryCount = 0;

    const clearRetry = () => {
      if (retryTimer !== null) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    };

    const closeStream = () => {
      if (stream) {
        stream.close();
        stream = null;
      }
    };

    const scheduleReconnect = () => {
      if (stopped || !reconnect) return;
      clearRetry();
      const delay = Math.min(initialRetryMs * Math.pow(2, retryCount), maxRetryMs);
      retryCount += 1;
      retryTimer = setTimeout(connect, delay);
    };

    const connect = () => {
      if (stopped) return;
      try {
        stream = new EventSource(url, { withCredentials });
        stream.onopen = () => {
          retryCount = 0;
        };
        stream.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data || "{}") as T;
            onMessageRef.current(payload);
          } catch {
            // 忽略非 JSON 心跳或注释帧
          }
        };
        stream.onerror = () => {
          closeStream();
          scheduleReconnect();
        };
      } catch {
        closeStream();
        scheduleReconnect();
      }
    };

    connect();

    return () => {
      stopped = true;
      clearRetry();
      closeStream();
    };
  }, [url, enabled, withCredentials, reconnect, initialRetryMs, maxRetryMs]);
}
