import { afterEach, describe, expect, it, vi } from "vitest";
import { copyTextSafe } from "./clipboard";

describe("copyTextSafe", () => {
  const originalExecCommand = document.execCommand;

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.execCommand = originalExecCommand;
    document.body.innerHTML = "";
  });

  it("uses navigator.clipboard.writeText when available and resolves", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const execMock = vi.fn().mockReturnValue(true);
    document.execCommand = execMock;

    const ok = await copyTextSafe("secure-context-copy");

    expect(ok).toBe(true);
    expect(writeText).toHaveBeenCalledWith("secure-context-copy");
    expect(execMock).not.toHaveBeenCalled();
  });

  it("falls back to execCommand when navigator.clipboard.writeText rejects", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("NotAllowedError"));
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const execMock = vi.fn().mockReturnValue(true);
    document.execCommand = execMock;

    const ok = await copyTextSafe("rejected-fallback");

    expect(ok).toBe(true);
    expect(writeText).toHaveBeenCalledWith("rejected-fallback");
    expect(execMock).toHaveBeenCalledWith("copy");
  });

  it("falls back cleanly when navigator.clipboard is undefined (HTTP LAN)", async () => {
    vi.stubGlobal("navigator", {});
    let copiedValue = "";
    const execMock = vi.fn(() => {
      const active = document.activeElement as HTMLTextAreaElement | null;
      copiedValue = active?.value ?? "";
      return true;
    });
    document.execCommand = execMock;

    const ok = await copyTextSafe("http-lan-text");

    expect(ok).toBe(true);
    expect(copiedValue).toBe("http-lan-text");
    expect(execMock).toHaveBeenCalledWith("copy");
    expect(document.body.querySelector("textarea")).toBeNull();
  });

  it("mounts fallback textarea inside [role=dialog] and restores focus", async () => {
    vi.stubGlobal("navigator", {});
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    const triggerBtn = document.createElement("button");
    triggerBtn.textContent = "复制";
    dialog.appendChild(triggerBtn);
    document.body.appendChild(dialog);
    triggerBtn.focus();

    let mountedParent: Element | null = null;
    const execMock = vi.fn(() => {
      const textarea = dialog.querySelector("textarea");
      mountedParent = textarea?.parentElement ?? null;
      return Boolean(textarea);
    });
    document.execCommand = execMock;

    const ok = await copyTextSafe("dialog-secret");

    expect(ok).toBe(true);
    expect(mountedParent).toBe(dialog);
    expect(dialog.querySelector("textarea")).toBeNull();
    expect(document.activeElement).toBe(triggerBtn);
  });

  it("returns false when execCommand('copy') returns false", async () => {
    vi.stubGlobal("navigator", {});
    document.execCommand = vi.fn().mockReturnValue(false);

    const ok = await copyTextSafe("copy-fails");

    expect(ok).toBe(false);
  });
});
