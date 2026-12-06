import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEventSource } from "./useEventSource";

class MockEventSource {
  static instances: MockEventSource[] = [];
  url: string;
  init?: EventSourceInit;
  onopen: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;

  constructor(url: string, init?: EventSourceInit) {
    this.url = url;
    this.init = init;
    MockEventSource.instances.push(this);
  }

  close() {
    this.closed = true;
  }
}

describe("useEventSource", () => {
  const originalEventSource = globalThis.EventSource;

  beforeEach(() => {
    vi.useFakeTimers();
    MockEventSource.instances = [];
    (globalThis as unknown as { EventSource: typeof MockEventSource }).EventSource = MockEventSource;
  });

  afterEach(() => {
    vi.useRealTimers();
    (globalThis as unknown as { EventSource: typeof EventSource }).EventSource = originalEventSource;
  });

  it("parses JSON payloads, reconnects with exponential backoff, and closes on unmount", () => {
    const received: Array<{ type: string }> = [];
    const { unmount } = renderHook(() =>
      useEventSource<{ type: string }>({
        url: "/api/v1/admin/stream",
        initialRetryMs: 500,
        maxRetryMs: 2000,
        onMessage: (payload) => received.push(payload),
      }),
    );

    expect(MockEventSource.instances).toHaveLength(1);
    const first = MockEventSource.instances[0];
    expect(first.url).toBe("/api/v1/admin/stream");
    expect(first.init).toEqual({ withCredentials: true });

    first.onmessage?.({ data: '{"type":"ping"}' } as MessageEvent);
    first.onmessage?.({ data: "not-json" } as MessageEvent);
    expect(received).toEqual([{ type: "ping" }]);

    // Trigger error -> closes stream and schedules reconnect at 500ms
    first.onerror?.();
    expect(first.closed).toBe(true);
    vi.advanceTimersByTime(499);
    expect(MockEventSource.instances).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(MockEventSource.instances).toHaveLength(2);

    // Second failure backs off to 1000ms
    MockEventSource.instances[1].onerror?.();
    vi.advanceTimersByTime(999);
    expect(MockEventSource.instances).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(MockEventSource.instances).toHaveLength(3);

    unmount();
    expect(MockEventSource.instances[2].closed).toBe(true);
  });

  it("does not connect when disabled or url is empty", () => {
    renderHook(() =>
      useEventSource({
        url: null,
        enabled: true,
        onMessage: vi.fn(),
      }),
    );
    renderHook(() =>
      useEventSource({
        url: "/api/v1/admin/stream",
        enabled: false,
        onMessage: vi.fn(),
      }),
    );
    expect(MockEventSource.instances).toHaveLength(0);
  });
});
