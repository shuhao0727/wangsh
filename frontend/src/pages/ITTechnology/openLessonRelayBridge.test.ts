import { render, waitFor } from "@testing-library/react";
import React, { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  OPEN_LESSON_IFRAME_SANDBOX,
  RELAY_BRIDGE_CHANNEL,
  isAllowedRelayBridgeRequest,
  useOpenLessonRelayBridge,
} from "./openLessonRelayBridge";

function BridgeHarness({
  lessonCode,
  mode,
  fakeWindow,
  resetKey,
}: {
  lessonCode: string;
  mode: "student" | "teacher";
  fakeWindow: Window;
  resetKey?: string | number;
}) {
  const ref = useRef<HTMLIFrameElement | null>(null);
  const proxyRef = {
    get current() {
      return { contentWindow: fakeWindow } as unknown as HTMLIFrameElement;
    },
  } as React.RefObject<HTMLIFrameElement | null>;
  void ref;
  useOpenLessonRelayBridge(proxyRef, lessonCode, mode, resetKey);
  return null;
}

describe("openLessonRelayBridge security allowlist", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("never grants allow-same-origin in iframe sandbox policy", () => {
    expect(OPEN_LESSON_IFRAME_SANDBOX).toContain("allow-scripts");
    expect(OPEN_LESSON_IFRAME_SANDBOX).not.toContain("allow-same-origin");
  });

  it("permits only scoped student relay endpoints in student mode", () => {
    expect(
      isAllowedRelayBridgeRequest("demo_1", "student", "POST", "/api/v1/it/open-lessons/relay/demo_1/push"),
    ).toBe(true);
    expect(
      isAllowedRelayBridgeRequest("demo_1", "student", "GET", "/api/v1/it/open-lessons/relay/demo_1/list?limit=50"),
    ).toBe(true);
    expect(
      isAllowedRelayBridgeRequest("demo_1", "student", "GET", "/api/v1/it/open-lessons/relay/demo_1/events"),
    ).toBe(true);

    // 拒绝教师管理接口、跨课访问、路径穿越、主站敏感接口与外部地址
    expect(
      isAllowedRelayBridgeRequest("demo_1", "student", "DELETE", "/api/v1/it/open-lessons/relay/demo_1/clear"),
    ).toBe(false);
    expect(
      isAllowedRelayBridgeRequest("demo_1", "student", "PUT", "/api/v1/it/open-lessons/relay/demo_1/state"),
    ).toBe(false);
    expect(
      isAllowedRelayBridgeRequest("demo_1", "student", "POST", "/api/v1/it/open-lessons/relay/other_lesson/push"),
    ).toBe(false);
    expect(
      isAllowedRelayBridgeRequest("demo_1", "student", "GET", "/api/v1/users"),
    ).toBe(false);
    expect(
      isAllowedRelayBridgeRequest("demo_1", "student", "GET", "/api/v1/it/open-lessons/relay/demo_1/../../users"),
    ).toBe(false);
    expect(
      isAllowedRelayBridgeRequest("demo_1", "student", "GET", "https://evil.example/api/v1/it/open-lessons/relay/demo_1/list"),
    ).toBe(false);
  });

  it("permits teacher relay controls in teacher mode while still blocking non-relay admin APIs", () => {
    expect(
      isAllowedRelayBridgeRequest("demo_1", "teacher", "PUT", "/api/v1/it/open-lessons/relay/demo_1/state"),
    ).toBe(true);
    expect(
      isAllowedRelayBridgeRequest("demo_1", "teacher", "DELETE", "/api/v1/it/open-lessons/relay/demo_1/clear"),
    ).toBe(true);
    expect(
      isAllowedRelayBridgeRequest("demo_1", "teacher", "POST", "/api/v1/it/open-lessons/relay/demo_1/batches"),
    ).toBe(true);
    // 即使在教师端模式，也绝不允许课件脚本越权调用用户/智能体/系统管理 API
    expect(
      isAllowedRelayBridgeRequest("demo_1", "teacher", "DELETE", "/api/v1/users/1"),
    ).toBe(false);
    expect(
      isAllowedRelayBridgeRequest("demo_1", "teacher", "GET", "/api/v1/ai-agents"),
    ).toBe(false);
  });

  it("proxies allowed relay fetch and blocks disallowed endpoints with 403 over postMessage", async () => {
    const postMessageSpy = vi.fn();
    const fakeFrameWindow = { postMessage: postMessageSpy } as unknown as Window;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    render(
      React.createElement(BridgeHarness, {
        lessonCode: "demo_1",
        mode: "student",
        fakeWindow: fakeFrameWindow,
      }),
    );

    // 1. 被禁止的管理接口 -> 直接 403，绝不触发真实 fetch
    window.dispatchEvent(
      new MessageEvent("message", {
        source: fakeFrameWindow,
        data: {
          channel: RELAY_BRIDGE_CHANNEL,
          kind: "fetch",
          id: "f_bad",
          url: "/api/v1/users",
          method: "GET",
        },
      }),
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(postMessageSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: RELAY_BRIDGE_CHANNEL,
        kind: "fetch:res",
        id: "f_bad",
        status: 403,
      }),
      "*",
    );

    // 2. 白名单内的学生提交接口 -> 透传 fetch 并回传响应
    window.dispatchEvent(
      new MessageEvent("message", {
        source: fakeFrameWindow,
        data: {
          channel: RELAY_BRIDGE_CHANNEL,
          kind: "fetch",
          id: "f_ok",
          url: "/api/v1/it/open-lessons/relay/demo_1/push",
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer spoofed" },
          body: JSON.stringify({ student_name: "小明", payload: { x: 1 } }),
        },
      }),
    );

    await waitFor(() => {
      expect(postMessageSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: RELAY_BRIDGE_CHANNEL,
          kind: "fetch:res",
          id: "f_ok",
          status: 200,
          body: JSON.stringify({ ok: true }),
        }),
        "*",
      );
    });
    // 确认仅放行 content-type / accept，过滤恶意伪造 Authorization 头
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/v1/it/open-lessons/relay/demo_1/push",
      expect.objectContaining({
        method: "POST",
        headers: { "content-type": "application/json" },
      }),
    );
  });

  it("closes active bridged EventSource instances when resetKey changes", () => {
    const postMessageSpy = vi.fn();
    const fakeFrameWindow = { postMessage: postMessageSpy } as unknown as Window;
    const closeSpy = vi.fn();
    const instances: Array<{ url: string; withCredentials?: boolean; close: () => void }> = [];

    class FakeEventSource {
      url: string;
      withCredentials?: boolean;
      onopen: ((ev: Event) => void) | null = null;
      onmessage: ((ev: MessageEvent) => void) | null = null;
      onerror: ((ev: Event) => void) | null = null;
      close = closeSpy;
      constructor(url: string, init?: EventSourceInit) {
        this.url = url;
        this.withCredentials = init?.withCredentials;
        instances.push(this);
      }
    }

    vi.stubGlobal("EventSource", FakeEventSource);

    try {
      const { rerender } = render(
        React.createElement(BridgeHarness, {
          lessonCode: "demo_1",
          mode: "teacher",
          fakeWindow: fakeFrameWindow,
          resetKey: 0,
        }),
      );

      window.dispatchEvent(
        new MessageEvent("message", {
          source: fakeFrameWindow,
          data: {
            channel: RELAY_BRIDGE_CHANNEL,
            kind: "sse:open",
            id: "s_1",
            url: "/api/v1/it/open-lessons/relay/demo_1/events",
          },
        }),
      );

      expect(instances).toHaveLength(1);
      expect(instances[0].url).toBe("/api/v1/it/open-lessons/relay/demo_1/events");
      expect(instances[0].withCredentials).toBe(true);
      expect(closeSpy).not.toHaveBeenCalled();

      // 教师端刷新 iframe 时递增 resetKey，应自动关闭既有 SSE 连接
      rerender(
        React.createElement(BridgeHarness, {
          lessonCode: "demo_1",
          mode: "teacher",
          fakeWindow: fakeFrameWindow,
          resetKey: 1,
        }),
      );
      expect(closeSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
