import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_EXPIRED_EVENT, authApi, authTokenStorage } from "@services/api";

import { useStreamEngine } from "./useStreamEngine";

class MockXMLHttpRequest {
  static latest: MockXMLHttpRequest | null = null;
  static instances: MockXMLHttpRequest[] = [];

  responseText = "";
  status = 200;
  withCredentials = false;
  requestHeaders: Record<string, string> = {};
  onprogress: (() => void) | null = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  private aborted = false;

  constructor() {
    MockXMLHttpRequest.latest = this;
    MockXMLHttpRequest.instances.push(this);
  }

  open() {}

  setRequestHeader(name: string, value: string) {
    this.requestHeaders[name] = value;
  }

  getResponseHeader(name: string) {
    return name.toLowerCase() === "content-type" ? this.contentType : null;
  }

  send() {}

  abort() {
    if (this.aborted) return;
    this.aborted = true;
    this.onabort?.();
  }

  push(chunk: string) {
    if (this.aborted) return;
    this.responseText += chunk;
    this.onprogress?.();
  }

  contentType = "text/event-stream; charset=utf-8";

  finish(status = 200, contentType = "text/event-stream; charset=utf-8") {
    if (this.aborted) return;
    this.status = status;
    this.contentType = contentType;
    this.onload?.();
  }
}

const deltaEvent = (answer: string) =>
  `event: message_delta\ndata: ${JSON.stringify({ answer })}\n\n`;

const endEvent = (answer: string) =>
  `event: message_end\ndata: ${JSON.stringify({ answer })}\n\n`;

describe("useStreamEngine long responses", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    MockXMLHttpRequest.latest = null;
    MockXMLHttpRequest.instances = [];
    vi.stubGlobal("XMLHttpRequest", MockXMLHttpRequest);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("uses an inactivity timeout instead of cutting off an active long stream", async () => {
    const callbacks = {
      onDelta: vi.fn(),
      onEnd: vi.fn(),
      onError: vi.fn(),
    };
    const { result } = renderHook(() => useStreamEngine());

    let streamPromise!: Promise<void>;
    act(() => {
      streamPromise = result.current.startStream({
        url: "/api/v1/ai-agents/stream",
        body: { message: "long" },
        callbacks,
        timeoutMs: 50,
      });
    });

    const xhr = MockXMLHttpRequest.latest;
    expect(xhr).not.toBeNull();

    act(() => xhr?.push(deltaEvent("第一段")));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(40);
    });
    act(() => xhr?.push(deltaEvent("第二段")));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(40);
    });
    act(() => {
      xhr?.push(endEvent("第一段第二段"));
      xhr?.finish();
    });
    await act(async () => {
      await streamPromise;
    });

    expect(callbacks.onEnd).toHaveBeenCalledWith("第一段第二段");
    expect(callbacks.onError).not.toHaveBeenCalled();
  });

  it("returns partial text when a stream becomes inactive", async () => {
    const callbacks = {
      onDelta: vi.fn(),
      onEnd: vi.fn(),
      onError: vi.fn(),
    };
    const { result } = renderHook(() => useStreamEngine());

    let streamPromise!: Promise<void>;
    act(() => {
      streamPromise = result.current.startStream({
        url: "/api/v1/ai-agents/stream",
        body: { message: "long" },
        callbacks,
        timeoutMs: 50,
      });
    });

    act(() => MockXMLHttpRequest.latest?.push(deltaEvent("已经生成的内容")));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60);
      await streamPromise;
    });

    expect(callbacks.onEnd).not.toHaveBeenCalled();
    expect(callbacks.onError).toHaveBeenCalledWith(
      "请求超时（1秒）",
      "已经生成的内容",
      undefined,
    );
  });

  it("reports an HTTP error with the server detail", async () => {
    const callbacks = {
      onDelta: vi.fn(),
      onEnd: vi.fn(),
      onError: vi.fn(),
    };
    const { result } = renderHook(() => useStreamEngine());

    let streamPromise!: Promise<void>;
    act(() => {
      streamPromise = result.current.startStream({
        url: "/api/v1/ai-agents/stream",
        body: { message: "long" },
        callbacks,
      });
    });

    const xhr = MockXMLHttpRequest.latest;
    if (!xhr) throw new Error("missing mock xhr");
    xhr.responseText = JSON.stringify({ detail: "上游网关失败" });
    act(() => xhr.finish(502, "application/json"));
    await act(async () => {
      await streamPromise;
    });

    expect(callbacks.onEnd).not.toHaveBeenCalled();
    expect(callbacks.onError).toHaveBeenCalledWith(
      "请求失败（HTTP 502）：上游网关失败",
      undefined,
      undefined,
    );
  });

  it("treats EOF without a terminal event as an incomplete stream", async () => {
    const callbacks = {
      onDelta: vi.fn(),
      onEnd: vi.fn(),
      onError: vi.fn(),
    };
    const { result } = renderHook(() => useStreamEngine());

    let streamPromise!: Promise<void>;
    act(() => {
      streamPromise = result.current.startStream({
        url: "/api/v1/ai-agents/stream",
        body: { message: "long" },
        callbacks,
      });
    });

    act(() => {
      MockXMLHttpRequest.latest?.push(deltaEvent("未完成回答"));
      MockXMLHttpRequest.latest?.finish();
    });
    await act(async () => {
      await streamPromise;
    });

    expect(callbacks.onEnd).not.toHaveBeenCalled();
    expect(callbacks.onError).toHaveBeenCalledWith(
      "流式响应提前结束",
      "未完成回答",
      "stream_incomplete",
    );
  });

  it("keeps partial text when the user stops generation", async () => {
    const callbacks = {
      onDelta: vi.fn(),
      onEnd: vi.fn(),
      onError: vi.fn(),
    };
    const { result } = renderHook(() => useStreamEngine());

    let streamPromise!: Promise<void>;
    act(() => {
      streamPromise = result.current.startStream({
        url: "/api/v1/ai-agents/stream",
        body: { message: "long" },
        callbacks,
      });
    });

    act(() => {
      MockXMLHttpRequest.latest?.push(deltaEvent("保留下来的内容"));
      result.current.stopStream();
    });
    await act(async () => {
      await streamPromise;
    });

    expect(callbacks.onEnd).not.toHaveBeenCalled();
    expect(callbacks.onError).toHaveBeenCalledWith(
      "已停止生成",
      "保留下来的内容",
      undefined,
    );
  });

  it("coalesces many deltas before updating the UI", async () => {
    const callbacks = {
      onDelta: vi.fn(),
      onEnd: vi.fn(),
      onError: vi.fn(),
    };
    const { result } = renderHook(() => useStreamEngine());

    let streamPromise!: Promise<void>;
    act(() => {
      streamPromise = result.current.startStream({
        url: "/api/v1/ai-agents/stream",
        body: { message: "long" },
        callbacks,
      });
    });

    const pieces = Array.from({ length: 1000 }, (_, index) =>
      String(index % 10),
    );
    act(() => {
      MockXMLHttpRequest.latest?.push(pieces.map(deltaEvent).join(""));
      MockXMLHttpRequest.latest?.push(endEvent(pieces.join("")));
      MockXMLHttpRequest.latest?.finish();
    });
    await act(async () => {
      await streamPromise;
    });

    expect(callbacks.onEnd).toHaveBeenCalledWith(pieces.join(""));
    expect(callbacks.onDelta.mock.calls.length).toBeLessThan(10);
    expect(callbacks.onError).not.toHaveBeenCalled();
  });

  it.each(["message_end", "workflow_finished"])(
    "rejects a truncated %s terminal event",
    async (eventType) => {
      const callbacks = {
        onDelta: vi.fn(),
        onEnd: vi.fn(),
        onError: vi.fn(),
      };
      const { result } = renderHook(() => useStreamEngine());

      let streamPromise!: Promise<void>;
      act(() => {
        streamPromise = result.current.startStream({
          url: "/api/v1/ai-agents/stream",
          body: { message: "long" },
          callbacks,
        });
      });

      act(() => {
        MockXMLHttpRequest.latest?.push(deltaEvent("已经生成的内容"));
        MockXMLHttpRequest.latest?.push(
          `event: ${eventType}\ndata: {"answer":"残缺`,
        );
        MockXMLHttpRequest.latest?.finish();
      });
      await act(async () => {
        await streamPromise;
      });

      expect(callbacks.onEnd).not.toHaveBeenCalled();
      expect(callbacks.onError).toHaveBeenCalledWith(
        "流式终止事件格式错误",
        "已经生成的内容",
        undefined,
      );
    },
  );

  it("forwards structured SSE error codes without exposing the code as the message", async () => {
    const callbacks = {
      onDelta: vi.fn(),
      onEnd: vi.fn(),
      onError: vi.fn(),
    };
    const { result } = renderHook(() => useStreamEngine());

    let streamPromise!: Promise<void>;
    act(() => {
      streamPromise = result.current.startStream({
        url: "/api/v1/ai-agents/stream",
        body: { message: "dify" },
        callbacks,
      });
    });

    act(() => {
      MockXMLHttpRequest.latest?.push(
        `event: error\ndata: ${JSON.stringify({ error: "dify_rate_limited", message: "Dify 请求过于频繁" })}\n\n`,
      );
      MockXMLHttpRequest.latest?.finish();
    });
    await act(async () => {
      await streamPromise;
    });

    expect(callbacks.onError).toHaveBeenCalledWith(
      "Dify 请求过于频繁",
      undefined,
      "dify_rate_limited",
    );
  });

  it("silently stops a stale stream during navigation", async () => {
    const callbacks = {
      onDelta: vi.fn(),
      onEnd: vi.fn(),
      onError: vi.fn(),
    };
    const { result } = renderHook(() => useStreamEngine());

    let streamPromise!: Promise<void>;
    act(() => {
      streamPromise = result.current.startStream({
        url: "/api/v1/ai-agents/stream",
        body: { message: "long" },
        callbacks,
      });
    });

    act(() => {
      MockXMLHttpRequest.latest?.push(deltaEvent("旧会话内容"));
      result.current.stopStream("navigation");
    });
    await act(async () => {
      await streamPromise;
    });

    expect(callbacks.onEnd).not.toHaveBeenCalled();
    expect(callbacks.onError).not.toHaveBeenCalled();
  });

  it("filters Dify reasoning content split across message events", async () => {
    const callbacks = {
      onDelta: vi.fn(),
      onEnd: vi.fn(),
      onError: vi.fn(),
    };
    const { result } = renderHook(() => useStreamEngine());

    let streamPromise!: Promise<void>;
    act(() => {
      streamPromise = result.current.startStream({
        url: "/api/v1/ai-agents/stream",
        body: { message: "reasoning" },
        callbacks,
      });
    });

    const difyMessage = (answer: string) =>
      `data: ${JSON.stringify({ event: "message", answer })}\n\n`;
    act(() => {
      MockXMLHttpRequest.latest?.push(difyMessage("<th"));
      MockXMLHttpRequest.latest?.push(
        difyMessage("ink>\n<!--dify-deepseek-reasoning-->内部推理"),
      );
      MockXMLHttpRequest.latest?.push(difyMessage("</thi"));
      MockXMLHttpRequest.latest?.push(difyMessage("nk>正式回答"));
      MockXMLHttpRequest.latest?.push(
        `data: ${JSON.stringify({ event: "message_end" })}\n\n`,
      );
      MockXMLHttpRequest.latest?.finish();
    });
    await act(async () => {
      await streamPromise;
    });

    expect(callbacks.onEnd).toHaveBeenCalledWith("正式回答");
    expect(callbacks.onDelta).not.toHaveBeenCalledWith(
      expect.stringContaining("内部推理"),
    );
    expect(callbacks.onError).not.toHaveBeenCalled();
  });

  it("ignores reasoning and unknown events even when they contain text", async () => {
    const callbacks = {
      onDelta: vi.fn(),
      onEnd: vi.fn(),
      onError: vi.fn(),
    };
    const { result } = renderHook(() => useStreamEngine());

    let streamPromise!: Promise<void>;
    act(() => {
      streamPromise = result.current.startStream({
        url: "/api/v1/ai-agents/stream",
        body: { message: "reasoning" },
        callbacks,
      });
    });

    act(() => {
      MockXMLHttpRequest.latest?.push(
        `data: ${JSON.stringify({ event: "agent_thought", thought: "内部推理", answer: "不能展示" })}\n\n`,
      );
      MockXMLHttpRequest.latest?.push(
        `event: vendor_debug\ndata: ${JSON.stringify({ content: "调试内容" })}\n\n`,
      );
      MockXMLHttpRequest.latest?.push(
        `data: ${JSON.stringify({ event: "message", answer: "正式回答" })}\n\n`,
      );
      MockXMLHttpRequest.latest?.push(
        `data: ${JSON.stringify({ event: "message_end" })}\n\n`,
      );
      MockXMLHttpRequest.latest?.finish();
    });
    await act(async () => {
      await streamPromise;
    });

    expect(callbacks.onEnd).toHaveBeenCalledWith("正式回答");
    expect(callbacks.onEnd).not.toHaveBeenCalledWith(
      expect.stringContaining("不能展示"),
    );
    expect(callbacks.onEnd).not.toHaveBeenCalledWith(
      expect.stringContaining("调试内容"),
    );
  });

  it("sanitizes a complete answer supplied by message_end", async () => {
    const callbacks = {
      onDelta: vi.fn(),
      onEnd: vi.fn(),
      onError: vi.fn(),
    };
    const { result } = renderHook(() => useStreamEngine());

    let streamPromise!: Promise<void>;
    act(() => {
      streamPromise = result.current.startStream({
        url: "/api/v1/ai-agents/stream",
        body: { message: "reasoning" },
        callbacks,
      });
    });

    act(() => {
      MockXMLHttpRequest.latest?.push(
        endEvent(
          "<think><!--dify-deepseek-reasoning-->内部推理</think>最终答案",
        ),
      );
      MockXMLHttpRequest.latest?.finish();
    });
    await act(async () => {
      await streamPromise;
    });

    expect(callbacks.onEnd).toHaveBeenCalledWith("最终答案");
    expect(callbacks.onError).not.toHaveBeenCalled();
  });

  it("formats FastAPI object detail and 422 validation arrays without [object Object]", async () => {
    const callbacks = { onDelta: vi.fn(), onEnd: vi.fn(), onError: vi.fn() };
    const { result } = renderHook(() => useStreamEngine());

    let streamPromise!: Promise<void>;
    act(() => {
      streamPromise = result.current.startStream({
        url: "/api/v1/ai-agents/stream",
        body: { message: "err" },
        callbacks,
      });
    });
    const first = MockXMLHttpRequest.latest!;
    first.responseText = JSON.stringify({
      detail: { error: "circuit_open", message: "该服务暂时不可用" },
    });
    act(() => first.finish(409, "application/json"));
    await act(async () => {
      await streamPromise;
    });

    expect(callbacks.onError).toHaveBeenCalledWith(
      "请求失败（HTTP 409）：该服务暂时不可用",
      undefined,
      "circuit_open",
    );

    const callbacks422 = { onDelta: vi.fn(), onEnd: vi.fn(), onError: vi.fn() };
    act(() => {
      streamPromise = result.current.startStream({
        url: "/api/v1/ai-agents/stream",
        body: { message: "err422" },
        callbacks: callbacks422,
      });
    });
    const second = MockXMLHttpRequest.latest!;
    second.responseText = JSON.stringify({
      detail: [{ loc: ["body", "message"], msg: "Field required" }],
    });
    act(() => second.finish(422, "application/json"));
    await act(async () => {
      await streamPromise;
    });

    expect(callbacks422.onError).toHaveBeenCalledWith(
      "请求失败（HTTP 422）：body.message: Field required",
      undefined,
      undefined,
    );
  });

  it("dispatches auth-expired event when SSE stream reports session_invalid", async () => {
    vi.setSystemTime(new Date(Date.now() + 10_000));
    const expiredEvents: CustomEvent[] = [];
    const listener = (e: Event) => expiredEvents.push(e as CustomEvent);
    window.addEventListener(AUTH_EXPIRED_EVENT, listener);

    const callbacks = { onDelta: vi.fn(), onEnd: vi.fn(), onError: vi.fn() };
    const { result } = renderHook(() => useStreamEngine());

    let streamPromise!: Promise<void>;
    act(() => {
      streamPromise = result.current.startStream({
        url: "/api/v1/ai-agents/stream",
        body: { message: "auth" },
        callbacks,
      });
    });
    act(() => {
      MockXMLHttpRequest.latest?.push(
        `event: error\ndata: ${JSON.stringify({ error: "session_invalid", message: "会话已失效，请重新登录" })}\n\n`,
      );
      MockXMLHttpRequest.latest?.finish();
    });
    await act(async () => {
      await streamPromise;
    });

    window.removeEventListener(AUTH_EXPIRED_EVENT, listener);
    expect(expiredEvents).toHaveLength(1);
    expect(callbacks.onError).toHaveBeenCalledWith(
      "会话已失效，请重新登录",
      undefined,
      "session_invalid",
    );
  });

  it("refreshes token and retries once on HTTP 401, and expires auth when refresh fails", async () => {
    vi.setSystemTime(new Date(Date.now() + 20_000));
    const setSpy = vi.spyOn(authTokenStorage, "set").mockImplementation(() => undefined);
    const clearSpy = vi.spyOn(authTokenStorage, "clear").mockImplementation(() => undefined);
    const refreshSpy = vi
      .spyOn(authApi, "refreshToken")
      .mockResolvedValue({ data: { access_token: "fresh-token" } } as unknown as Awaited<
        ReturnType<typeof authApi.refreshToken>
      >);

    const callbacks = { onDelta: vi.fn(), onEnd: vi.fn(), onError: vi.fn() };
    const { result } = renderHook(() => useStreamEngine());

    let streamPromise!: Promise<void>;
    act(() => {
      streamPromise = result.current.startStream({
        url: "/api/v1/ai-agents/stream",
        body: { message: "retry" },
        headers: { Authorization: "Bearer stale-token" },
        callbacks,
      });
    });

    const firstXhr = MockXMLHttpRequest.instances[0];
    firstXhr.responseText = JSON.stringify({ detail: "登录已过期" });
    await act(async () => {
      firstXhr.finish(401, "application/json");
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(setSpy).toHaveBeenCalledWith("fresh-token", null);
    expect(MockXMLHttpRequest.instances).toHaveLength(2);
    const retryXhr = MockXMLHttpRequest.instances[1];
    expect(retryXhr.requestHeaders.Authorization).toBe("Bearer fresh-token");

    act(() => {
      retryXhr.push(deltaEvent("续期成功"));
      retryXhr.push(endEvent("续期成功"));
      retryXhr.finish();
    });
    await act(async () => {
      await streamPromise;
    });
    expect(callbacks.onEnd).toHaveBeenCalledWith("续期成功");
    expect(callbacks.onError).not.toHaveBeenCalled();

    // 刷新也失败时清理凭据并通知登出
    MockXMLHttpRequest.instances = [];
    vi.setSystemTime(new Date(Date.now() + 30_000));
    const expiredEvents: CustomEvent[] = [];
    const listener = (e: Event) => expiredEvents.push(e as CustomEvent);
    window.addEventListener(AUTH_EXPIRED_EVENT, listener);
    refreshSpy.mockRejectedValueOnce({ response: { status: 401 } });

    const callbacksFail = { onDelta: vi.fn(), onEnd: vi.fn(), onError: vi.fn() };
    act(() => {
      streamPromise = result.current.startStream({
        url: "/api/v1/ai-agents/stream",
        body: { message: "fail-refresh" },
        headers: { Authorization: "Bearer expired-token" },
        callbacks: callbacksFail,
      });
    });
    const failXhr = MockXMLHttpRequest.instances[0];
    failXhr.responseText = JSON.stringify({ detail: "refresh expired" });
    await act(async () => {
      failXhr.finish(401, "application/json");
      await streamPromise;
    });

    window.removeEventListener(AUTH_EXPIRED_EVENT, listener);
    expect(clearSpy).toHaveBeenCalled();
    expect(expiredEvents).toHaveLength(1);
    expect(callbacksFail.onError).toHaveBeenCalledWith(
      "请求失败（HTTP 401）：refresh expired",
      undefined,
      "session_invalid",
    );
  });

  it("passes persisted and sessionId metadata to onEnd when message_end includes them", async () => {
    const { result } = renderHook(() => useStreamEngine());
    const callbacks = {
      onDelta: vi.fn(),
      onEnd: vi.fn(),
      onError: vi.fn(),
    };

    let streamPromise!: Promise<void>;
    act(() => {
      streamPromise = result.current.startStream({
        url: "/api/v1/ai-agents/stream",
        body: { message: "hello", session_id: "sess-1", persist: true },
        callbacks,
      });
    });

    const xhr = MockXMLHttpRequest.instances[0];
    act(() => {
      xhr.push(deltaEvent("你好"));
      xhr.push('event: message_end\ndata: {"answer":"你好世界","persisted":true,"session_id":"sess-1"}\n\n');
      xhr.finish();
    });

    await act(async () => {
      await streamPromise;
    });

    expect(callbacks.onEnd).toHaveBeenCalledWith("你好世界", {
      persisted: true,
      sessionId: "sess-1",
    });
    expect(callbacks.onError).not.toHaveBeenCalled();
  });

  it("deduplicates a trailing consolidated message event after agent_message deltas", async () => {
    const { result } = renderHook(() => useStreamEngine());
    const callbacks = {
      onDelta: vi.fn(),
      onEnd: vi.fn(),
      onError: vi.fn(),
    };

    let streamPromise!: Promise<void>;
    act(() => {
      streamPromise = result.current.startStream({
        url: "/api/v1/ai-agents/stream",
        body: { message: "图形打印" },
        callbacks,
      });
    });

    const xhr = MockXMLHttpRequest.instances[0];
    act(() => {
      xhr.push('data: {"event":"agent_thought","thought":""}\n\n');
      xhr.push('data: {"event":"agent_message","answer":"你好！今天"}\n\n');
      xhr.push('data: {"event":"agent_thought","thought":""}\n\n');
      xhr.push('data: {"event":"agent_message","answer":"做图形打印。"}\n\n');
      xhr.push('data: {"event":"message","answer":"你好！今天做图形打印。"}\n\n');
      xhr.push('data: {"event":"message_end"}\n\n');
      xhr.finish();
    });

    await act(async () => {
      await streamPromise;
    });

    expect(callbacks.onEnd).toHaveBeenCalledWith("你好！今天做图形打印。");
    expect(callbacks.onError).not.toHaveBeenCalled();
  });

  it("appends only the non-overlapping suffix when trailing message extends agent_message", async () => {
    const { result } = renderHook(() => useStreamEngine());
    const callbacks = {
      onDelta: vi.fn(),
      onEnd: vi.fn(),
      onError: vi.fn(),
    };

    let streamPromise!: Promise<void>;
    act(() => {
      streamPromise = result.current.startStream({
        url: "/api/v1/ai-agents/stream",
        body: { message: "继续" },
        callbacks,
      });
    });

    const xhr = MockXMLHttpRequest.instances[0];
    act(() => {
      xhr.push('data: {"event":"agent_message","answer":"前半句"}\n\n');
      xhr.push('data: {"event":"message","answer":"前半句后半句"}\n\n');
      xhr.push('data: {"event":"message_end"}\n\n');
      xhr.finish();
    });

    await act(async () => {
      await streamPromise;
    });

    expect(callbacks.onEnd).toHaveBeenCalledWith("前半句后半句");
    expect(callbacks.onError).not.toHaveBeenCalled();
  });

  it("continues concatenating regular multi-chunk message events without agent_message", async () => {
    const { result } = renderHook(() => useStreamEngine());
    const callbacks = {
      onDelta: vi.fn(),
      onEnd: vi.fn(),
      onError: vi.fn(),
    };

    let streamPromise!: Promise<void>;
    act(() => {
      streamPromise = result.current.startStream({
        url: "/api/v1/ai-agents/stream",
        body: { message: "顺序结构" },
        callbacks,
      });
    });

    const xhr = MockXMLHttpRequest.instances[0];
    act(() => {
      xhr.push('data: {"event":"message","answer":"第一部分"}\n\n');
      xhr.push('data: {"event":"message","answer":"第二部分"}\n\n');
      xhr.push('data: {"event":"message_end"}\n\n');
      xhr.finish();
    });

    await act(async () => {
      await streamPromise;
    });

    expect(callbacks.onEnd).toHaveBeenCalledWith("第一部分第二部分");
    expect(callbacks.onError).not.toHaveBeenCalled();
  });
});
