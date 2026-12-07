import { afterEach, describe, expect, it, vi } from "vitest";

const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("articleUpdatedEvent on non-HTTPS origins", () => {
  it("loads and publishes valid UUID v4 sourceId when crypto.randomUUID is unavailable", async () => {
    vi.resetModules();
    const originalCrypto = globalThis.crypto;
    vi.stubGlobal("crypto", {
      getRandomValues: originalCrypto.getRandomValues.bind(originalCrypto),
    });

    const mod = await import("./articleUpdatedEvent");
    const unsubscribe = mod.subscribeArticleUpdated(() => {});
    const meta = mod.publishArticleUpdated({ articleId: 1, action: "updated" });
    unsubscribe();

    expect(meta.sourceId).toMatch(UUID_V4_RE);
    expect(meta.id.startsWith(`${meta.sourceId}:`)).toBe(true);
  });

  it("falls back safely when globalThis.crypto is unavailable", async () => {
    vi.resetModules();
    vi.stubGlobal("crypto", undefined);

    const mod = await import("./articleUpdatedEvent");
    const meta = mod.publishArticleUpdated({ articleId: 2, action: "created" });

    expect(meta.sourceId).toMatch(/^tab-\d+-[0-9a-f]+$/i);
    expect(meta.id.startsWith(`${meta.sourceId}:`)).toBe(true);
  });

  it("falls back safely to localStorage when BroadcastChannel constructor throws SecurityError", async () => {
    vi.resetModules();
    vi.stubGlobal("BroadcastChannel", function ThrowingBroadcastChannel() {
      throw new DOMException("BroadcastChannel blocked", "SecurityError");
    });
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");

    const mod = await import("./articleUpdatedEvent");
    const unsubscribe = mod.subscribeArticleUpdated(() => {});
    const meta = mod.publishArticleUpdated({ articleId: 9, action: "updated" });
    unsubscribe();

    expect(meta.id).toContain(meta.sourceId);
    expect(setItemSpy).toHaveBeenCalledWith(
      "ws:article-updated:v1",
      expect.stringContaining('"articleId":9'),
    );
  });

  it("receives external tab updates via storage event and ignores own sourceId when BroadcastChannel is absent", async () => {
    vi.resetModules();
    vi.stubGlobal("BroadcastChannel", undefined);

    const mod = await import("./articleUpdatedEvent");
    const received: Array<{ articleId: number; sourceId: string }> = [];
    const unsubscribe = mod.subscribeArticleUpdated((payload, meta) => {
      received.push({ articleId: payload.articleId, sourceId: meta.sourceId });
    });

    const ownMeta = mod.publishArticleUpdated({ articleId: 10, action: "created" });

    // 自身事件应被忽略
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "ws:article-updated:v1",
        newValue: JSON.stringify({
          type: "article_updated",
          id: ownMeta.id,
          ts: ownMeta.ts,
          sourceId: ownMeta.sourceId,
          payload: { articleId: 10, action: "created" },
        }),
      }),
    );

    // 其他标签页的事件应触发回调
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "ws:article-updated:v1",
        newValue: JSON.stringify({
          type: "article_updated",
          id: "other-tab:1:0",
          ts: 123456,
          sourceId: "other-tab",
          payload: { articleId: 42, action: "updated", slug: "demo" },
        }),
      }),
    );

    unsubscribe();

    expect(received).toEqual([{ articleId: 42, sourceId: "other-tab" }]);
  });
});
