import { beforeEach, describe, expect, it, vi } from "vitest";
import { readStorageJson, removeStorageItem, writeStorageJson } from "./safeStorage";

describe("safeStorage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("reads and writes JSON values cleanly", () => {
    expect(writeStorageJson("demo_key", { step: 2, flags: ["a"] })).toBe(true);
    expect(readStorageJson("demo_key", { step: 0, flags: [] as string[] })).toEqual({
      step: 2,
      flags: ["a"],
    });
    expect(removeStorageItem("demo_key")).toBe(true);
    expect(readStorageJson("demo_key", null)).toBeNull();
  });

  it("falls back safely on corrupted JSON or storage quota errors", () => {
    window.localStorage.setItem("broken", "{not-json");
    expect(readStorageJson("broken", { ok: false })).toEqual({ ok: false });

    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("QuotaExceededError", "QuotaExceededError");
    });
    expect(writeStorageJson("quota", { big: true })).toBe(false);
  });
});
