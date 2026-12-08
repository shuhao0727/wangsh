/**
 * useStreamEngine — 标准化 SSE 流式请求引擎
 * 替代 index.tsx 中 130 行手写 SSE 解析逻辑
 */
import { useCallback, useRef } from "react";
import { createParser, type EventSourceMessage } from "eventsource-parser";
import {
  authApi,
  authTokenStorage,
  getStoredAccessToken,
  notifyAuthExpired,
} from "@services/api";

import {
  createReasoningContentFilter,
  sanitizeReasoningContent,
} from "../utils/reasoningContentFilter";

const extractStructuredDetail = (detail: unknown): { message: string; errorCode?: string } => {
  if (!detail) return { message: "" };
  if (typeof detail === "string") return { message: detail.trim() };
  if (Array.isArray(detail)) {
    const parts = detail
      .map((item) => {
        if (!item) return "";
        if (typeof item === "string") return item.trim();
        if (typeof item === "object") {
          const obj = item as Record<string, unknown>;
          const loc = Array.isArray(obj.loc) ? obj.loc.map(String).join(".") : "";
          const msg = String(obj.msg || obj.message || obj.detail || "").trim();
          return [loc, msg].filter(Boolean).join(": ");
        }
        return String(item);
      })
      .filter(Boolean);
    return { message: parts.join("；") };
  }
  if (typeof detail === "object") {
    const obj = detail as Record<string, unknown>;
    const code =
      typeof obj.error === "string"
        ? obj.error
        : typeof obj.code === "string"
          ? obj.code
          : undefined;
    const nested = extractStructuredDetail(obj.detail).message;
    const rawMsg =
      typeof obj.message === "string"
        ? obj.message
        : typeof obj.msg === "string"
          ? obj.msg
          : nested || (code ?? "");
    return { message: rawMsg.trim(), errorCode: code };
  }
  return { message: String(detail).trim() };
};

const parseHttpErrorPayload = (rawText: string): { detail: string; errorCode?: string } => {
  const trimmed = rawText.trim();
  if (!trimmed) return { detail: "" };
  try {
    const payload = JSON.parse(trimmed) as Record<string, unknown>;
    const topCode =
      typeof payload?.error === "string"
        ? payload.error
        : typeof payload?.code === "string"
          ? payload.code
          : undefined;
    const structured = extractStructuredDetail(payload?.detail);
    const fallbackMessage =
      typeof payload?.message === "string" ? payload.message.trim() : "";
    return {
      detail: structured.message || fallbackMessage,
      errorCode: structured.errorCode || topCode,
    };
  } catch {
    return {
      detail: trimmed.startsWith("<") ? "" : trimmed.slice(0, 220),
    };
  }
};

export interface StreamEndMeta {
  persisted?: boolean;
  sessionId?: string;
}

export interface StreamCallbacks {
  onDelta: (text: string) => void;
  onEnd: (fullText: string, meta?: StreamEndMeta) => void;
  onError: (errText: string, partialText?: string, errorCode?: string) => void;
  onWorkflowStarted?: (groupId: string) => void;
  onNodeStarted?: (name: string) => void;
  onNodeFinished?: (name: string, detail?: string) => void;
}

interface StreamOptions {
  url: string;
  body: Record<string, unknown>;
  callbacks: StreamCallbacks;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

type StopReason = "user_stop" | "navigation" | "unmount";

export function useStreamEngine() {
  const abortRef = useRef<AbortController | null>(null);

  const startStream = useCallback(async (options: StreamOptions) => {
    const {
      url,
      body,
      callbacks,
      headers: extraHeaders,
      timeoutMs = 120_000,
    } = options;

    // 中止之前的请求
    if (abortRef.current) {
      abortRef.current.abort("superseded");
    }

    const controller = new AbortController();
    abortRef.current = controller;

    // 空闲超时：只在持续一段时间没有收到新数据时中止，长回答只要仍在输出就继续等待。
    let timeoutTriggered = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const clearIdleTimeout = () => {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
    };
    const armIdleTimeout = () => {
      clearIdleTimeout();
      timeoutId = setTimeout(() => {
        timeoutTriggered = true;
        controller.abort();
      }, timeoutMs);
    };
    armIdleTimeout();

    let fullText = "";
    let finished = false;
    let sawTerminalEvent = false;
    let sawAgentMessage = false;
    let deltaTimer: ReturnType<typeof setTimeout> | null = null;
    let lastNotifiedText = "";
    let reasoningFilterFinished = false;
    const reasoningFilter = createReasoningContentFilter();
    const hasVisibleText = (text: string) => text.trim().length > 0;

    const clearDeltaTimer = () => {
      if (deltaTimer !== null) {
        clearTimeout(deltaTimer);
        deltaTimer = null;
      }
    };

    const flushDelta = () => {
      clearDeltaTimer();
      if (fullText !== lastNotifiedText) {
        lastNotifiedText = fullText;
        callbacks.onDelta(fullText);
      }
    };

    const scheduleDelta = () => {
      if (deltaTimer !== null) return;
      deltaTimer = setTimeout(() => {
        deltaTimer = null;
        if (!finished && fullText !== lastNotifiedText) {
          lastNotifiedText = fullText;
          callbacks.onDelta(fullText);
        }
      }, 32);
    };

    const appendAnswerDelta = (value: unknown) => {
      if (reasoningFilterFinished || typeof value !== "string" || !value)
        return;
      const visibleDelta = reasoningFilter.push(value);
      if (visibleDelta) {
        fullText += visibleDelta;
        scheduleDelta();
      }
    };

    const appendDedupedTrailingMessage = (value: unknown) => {
      if (reasoningFilterFinished || typeof value !== "string" || !value)
        return;
      const candidate = sanitizeReasoningContent(value);
      if (!candidate) return;
      if (
        candidate === fullText ||
        (fullText.trim() && candidate.trim() === fullText.trim())
      ) {
        return;
      }
      if (fullText && candidate.startsWith(fullText)) {
        fullText = candidate;
        scheduleDelta();
        return;
      }
      appendAnswerDelta(value);
    };

    const finalizeReasoningFilter = () => {
      if (reasoningFilterFinished) return;
      reasoningFilterFinished = true;
      const tail = reasoningFilter.finish();
      if (tail) fullText += tail;
    };

    const replaceWithFinalAnswer = (value: unknown) => {
      if (typeof value !== "string" || !value) return;
      fullText = sanitizeReasoningContent(value);
      reasoningFilterFinished = true;
    };

    const extractEndMeta = (payload: any): StreamEndMeta | undefined => {
      const persisted = typeof payload?.persisted === "boolean" ? payload.persisted : undefined;
      const sessionId = typeof payload?.session_id === "string" ? payload.session_id : undefined;
      if (persisted === undefined && sessionId === undefined) return undefined;
      return { persisted, sessionId };
    };

    const finishSuccess = (meta?: StreamEndMeta) => {
      if (finished) return;
      finalizeReasoningFilter();
      flushDelta();
      finished = true;
      clearIdleTimeout();
      if (meta) {
        callbacks.onEnd(fullText, meta);
      } else {
        callbacks.onEnd(fullText);
      }
    };

    const finishError = (message: string, errorCode?: string) => {
      if (finished) return;
      finalizeReasoningFilter();
      finished = true;
      clearIdleTimeout();
      clearDeltaTimer();
      callbacks.onError(message, fullText || undefined, errorCode);
    };

    const finishSilently = () => {
      if (finished) return;
      finished = true;
      clearIdleTimeout();
      clearDeltaTimer();
    };

    const stringValue = (value: unknown): string =>
      typeof value === "string" ? value : "";

    const eventData = (payload: any) =>
      payload?.data && typeof payload.data === "object"
        ? payload.data
        : payload;

    const getDeltaText = (eventType: string, payload: any): string => {
      const data = eventData(payload);
      if (eventType === "text_chunk") {
        return stringValue(data?.text) || stringValue(payload?.text);
      }
      if (eventType === "message_delta") {
        return (
          stringValue(data?.answer) ||
          stringValue(data?.delta) ||
          stringValue(payload?.delta) ||
          stringValue(data?.text)
        );
      }
      return stringValue(data?.answer) || stringValue(payload?.answer);
    };

    const getFinalAnswerText = (payload: any): string => {
      const data = eventData(payload);
      const outputs =
        data?.outputs && typeof data.outputs === "object" ? data.outputs : null;
      return (
        stringValue(data?.answer) ||
        stringValue(data?.text) ||
        stringValue(data?.content) ||
        stringValue(outputs?.answer) ||
        stringValue(outputs?.text) ||
        stringValue(outputs?.content)
      );
    };

    const handleEvent = (event: EventSourceMessage) => {
      const eventType = event.event || "";
      let payload: any = null;
      let parsedJson = true;
      try {
        payload = event.data ? JSON.parse(event.data) : null;
      } catch {
        parsedJson = false;
        payload = { text: event.data };
      }

      const resolvedEventType =
        eventType || (payload?.event ? String(payload.event) : "");
      if (
        !parsedJson &&
        ["message_end", "workflow_finished", "error"].includes(
          resolvedEventType,
        )
      ) {
        finishError("流式终止事件格式错误");
        return;
      }
      handleParsedEvent(resolvedEventType, payload);
    };

    const handleParsedEvent = (eventType: string, payload: any) => {
      if (finished) return;
      if (eventType === "agent_message") {
        const delta = getDeltaText(eventType, payload);
        if (delta) {
          sawAgentMessage = true;
          appendAnswerDelta(delta);
        }
      } else if (eventType === "message" && sawAgentMessage) {
        appendDedupedTrailingMessage(getDeltaText(eventType, payload));
      } else if (
        ["message_delta", "message", "text_chunk"].includes(eventType)
      ) {
        appendAnswerDelta(getDeltaText(eventType, payload));
      } else if (eventType === "message_end") {
        sawTerminalEvent = true;
        replaceWithFinalAnswer(getFinalAnswerText(payload));
        finalizeReasoningFilter();
        if (hasVisibleText(fullText)) {
          finishSuccess(extractEndMeta(payload));
          return;
        }
        finishError("模型未返回内容", "empty_answer");
      } else if (eventType === "workflow_started") {
        callbacks.onWorkflowStarted?.(
          payload?.workflow_run_id || `wf-${Date.now()}`,
        );
      } else if (eventType === "node_started") {
        const name = payload?.data?.title || payload?.data?.node_name || "节点";
        callbacks.onNodeStarted?.(String(name));
      } else if (eventType === "node_finished") {
        const name = payload?.data?.title || payload?.data?.node_name || "节点";
        const rawSummary =
          stringValue(payload?.data?.summary) || stringValue(payload?.summary);
        const summary = sanitizeReasoningContent(rawSummary).slice(0, 500);
        callbacks.onNodeFinished?.(String(name), summary || undefined);
      } else if (eventType === "workflow_finished") {
        sawTerminalEvent = true;
        replaceWithFinalAnswer(getFinalAnswerText(payload));
        finalizeReasoningFilter();
        if (hasVisibleText(fullText)) {
          finishSuccess(extractEndMeta(payload));
          return;
        }
        finishError("模型未返回内容", "empty_answer");
      } else if (eventType === "error") {
        sawTerminalEvent = true;
        const structured = extractStructuredDetail(payload?.detail);
        const errorCode =
          typeof payload?.error === "string"
            ? payload.error
            : typeof payload?.code === "string"
              ? payload.code
              : structured.errorCode;
        const baseMsg =
          (typeof payload?.message === "string" && payload.message.trim()) ||
          structured.message ||
          "对话发生错误";
        const errMsg = baseMsg.trim().slice(0, 260) || "对话发生错误";
        if (errorCode === "session_invalid") {
          notifyAuthExpired(errMsg);
        }
        finishError(errMsg, errorCode);
      }
      // Unknown and reasoning-only events (for example agent_thought) are ignored.
    };

    try {
      let last401Detail = "";
      let last401Code: string | undefined;

      const runXhrAttempt = (
        attemptHeaders?: Record<string, string>,
        allowRefreshRetry = true,
      ): Promise<"done" | "retry_401"> =>
        new Promise<"done" | "retry_401">((resolve, reject) => {
          if (controller.signal.aborted) {
            resolve("done");
            return;
          }
          const xhr = new XMLHttpRequest();
          xhr.open("POST", url);
          xhr.setRequestHeader("Content-Type", "application/json");
          xhr.setRequestHeader("Accept", "text/event-stream");
          if (attemptHeaders) {
            Object.entries(attemptHeaders).forEach(([k, v]) =>
              xhr.setRequestHeader(k, v),
            );
          }
          xhr.withCredentials = true;

          const parser = createParser({ onEvent: handleEvent });
          let processedLength = 0;

          const onAbort = () => xhr.abort();
          controller.signal.addEventListener("abort", onAbort, { once: true });

          // 关键：onprogress 每次收到数据都触发
          xhr.onprogress = () => {
            const newText = xhr.responseText.substring(processedLength);
            processedLength = xhr.responseText.length;
            if (newText) {
              armIdleTimeout();
              parser.feed(newText);
            }
          };

          xhr.onload = () => {
            controller.signal.removeEventListener("abort", onAbort);
            const remaining = xhr.responseText.substring(processedLength);
            if (remaining) {
              parser.feed(remaining);
            }
            // eventsource-parser 需要空行派发最后一个事件；正常 SSE 多一个空行也不会产生事件。
            parser.feed("\n\n");
            if (!finished) {
              if (
                xhr.status === 401 &&
                allowRefreshRetry &&
                !hasVisibleText(fullText)
              ) {
                const hadAuthContext = Boolean(
                  attemptHeaders?.Authorization ||
                    attemptHeaders?.authorization ||
                    getStoredAccessToken(),
                );
                if (hadAuthContext) {
                  const parsed = parseHttpErrorPayload(xhr.responseText);
                  last401Detail = parsed.detail;
                  last401Code = parsed.errorCode;
                  resolve("retry_401");
                  return;
                }
              }
              if (xhr.status < 200 || xhr.status >= 300) {
                const { detail, errorCode } = parseHttpErrorPayload(xhr.responseText);
                const suffix = detail ? `：${detail.slice(0, 220)}` : "";
                finishError(`请求失败（HTTP ${xhr.status}）${suffix}`, errorCode);
              } else {
                const contentType = xhr.getResponseHeader("Content-Type") || "";
                if (
                  contentType &&
                  !contentType.toLowerCase().includes("text/event-stream")
                ) {
                  finishError("服务返回了非流式响应");
                } else if (hasVisibleText(fullText) && !sawTerminalEvent) {
                  finishError("流式响应提前结束", "stream_incomplete");
                } else {
                  finishError("模型未返回内容", "empty_answer");
                }
              }
            }
            resolve("done");
          };

          xhr.onerror = () => {
            controller.signal.removeEventListener("abort", onAbort);
            reject(new Error("网络错误"));
          };
          xhr.onabort = () => {
            if (!finished && timeoutTriggered) {
              finishError(`请求超时（${Math.ceil(timeoutMs / 1000)}秒）`);
            } else if (!finished && controller.signal.reason === "user_stop") {
              finishError("已停止生成");
            } else {
              finishSilently();
            }
            resolve("done");
          };
          xhr.send(JSON.stringify(body));
        });

      const outcome = await runXhrAttempt(extraHeaders, true);
      if (outcome === "retry_401" && !controller.signal.aborted) {
        try {
          const resp = await authApi.refreshToken(undefined, { silent: true });
          if (controller.signal.aborted) {
            finishSilently();
            return;
          }
          const raw = resp?.data as Record<string, unknown> | null;
          const tokenData = (
            raw && typeof raw === "object" && "data" in raw ? raw.data : raw
          ) as Record<string, string> | null;
          if (tokenData?.access_token || tokenData?.refresh_token) {
            authTokenStorage.set(
              tokenData?.access_token ?? null,
              tokenData?.refresh_token ?? null,
            );
          }
          const freshToken = tokenData?.access_token || getStoredAccessToken();
          const retryHeaders: Record<string, string> = {
            ...(extraHeaders || {}),
            ...(freshToken ? { Authorization: `Bearer ${freshToken}` } : {}),
          };
          armIdleTimeout();
          await runXhrAttempt(retryHeaders, false);
        } catch (refreshErr) {
          if (controller.signal.aborted) {
            finishSilently();
            return;
          }
          const status = (refreshErr as { response?: { status?: number } })
            ?.response?.status;
          if (status !== 429) {
            authTokenStorage.clear();
            notifyAuthExpired(last401Detail || "登录状态已失效，请重新登录");
          }
          finishError(
            last401Detail
              ? `请求失败（HTTP 401）：${last401Detail.slice(0, 220)}`
              : "登录状态已失效，请重新登录",
            last401Code || "session_invalid",
          );
        }
      }
    } catch (e: any) {
      if (e?.name === "AbortError") return;
      finishError(e?.message || "网络错误");
    } finally {
      clearIdleTimeout();
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  }, []);

  const stopStream = useCallback((reason: StopReason = "user_stop") => {
    if (abortRef.current) {
      abortRef.current.abort(reason);
      abortRef.current = null;
    }
  }, []);

  const isStreaming = useCallback(() => abortRef.current !== null, []);

  return { startStream, stopStream, isStreaming };
}
