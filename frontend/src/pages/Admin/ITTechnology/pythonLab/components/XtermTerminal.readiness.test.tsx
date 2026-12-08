import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import XtermTerminal from "./XtermTerminal";

const fixture = vi.hoisted(() => ({
  writes: [] as Array<string | Uint8Array>,
  findNext: vi.fn(() => true),
  findPrevious: vi.fn(() => true),
  clearDecorations: vi.fn(),
}));
vi.mock("@xterm/xterm", () => ({
  Terminal: class {
    element?: HTMLElement;
    buffer = { active: { cursorX: 0, length: 0, viewportY: 0, baseY: 0 } };
    cols = 80;
    rows = 24;
    loadAddon() {}
    open(element: HTMLElement) { this.element = element; }
    onKey() {}
    onData() { return { dispose() {} }; }
    onScroll() { return { dispose() {} }; }
    onRender() { return { dispose() {} }; }
    write(data: string | Uint8Array) { fixture.writes.push(data); }
    focus() {}
    dispose() {}
    clear() {}
    refresh() {}
  },
}));
vi.mock("@xterm/addon-fit", () => ({ FitAddon: class { fit() {} } }));
vi.mock("@xterm/addon-search", () => ({
  SearchAddon: class {
    findNext = fixture.findNext;
    findPrevious = fixture.findPrevious;
    clearDecorations = fixture.clearDecorations;
  },
}));
vi.mock("@xterm/xterm/css/xterm.css", () => ({}));

class MemorySocket {
  static OPEN = 1;
  static CLOSED = 3;
  static instances: MemorySocket[] = [];
  readyState = 1;
  binaryType = "";
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(_url: string) { MemorySocket.instances.push(this); }
  close() { this.readyState = 3; }
  send() {}
}

beforeEach(() => {
  fixture.writes = [];
  fixture.findNext.mockClear();
  fixture.findPrevious.mockClear();
  fixture.clearDecorations.mockClear();
  MemorySocket.instances = [];
  vi.stubGlobal("WebSocket", MemorySocket);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(300);
  vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockImplementation(function () { return document.body; });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function readyFrame() {
  return Uint8Array.from([...'{"type":"pythonlab.terminal.ready","version":1}'].map((char) => char.charCodeAt(0))).buffer;
}

test("socket open is not ready; only binary acknowledgement releases it and stdout remains text", async () => {
  const ready = vi.fn();
  const view = render(<XtermTerminal wsUrl="ws://synthetic.invalid/terminal" onConnectionReady={ready} />);
  await waitFor(() => expect(MemorySocket.instances).toHaveLength(1));
  const socket = MemorySocket.instances[0];
  act(() => { socket.onopen?.(); });
  expect(ready).not.toHaveBeenCalledWith(true);
  act(() => { socket.onmessage?.({ data: readyFrame() }); });
  expect(ready).toHaveBeenLastCalledWith(true);
  act(() => { socket.onmessage?.({ data: "8\r\n" }); });
  expect(fixture.writes).toContain("8\r\n");
  expect(fixture.writes.every((chunk) => typeof chunk === "string")).toBe(true);
  act(() => { socket.onclose?.({ code: 1000 }); });
  expect(ready).toHaveBeenLastCalledWith(false);
  view.unmount();
});

test("a disposed connection cannot acknowledge a replacement terminal", async () => {
  const first = vi.fn();
  const second = vi.fn();
  const view = render(<XtermTerminal wsUrl="ws://synthetic.invalid/one" onConnectionReady={first} />);
  await waitFor(() => expect(MemorySocket.instances).toHaveLength(1));
  const oldMessage = MemorySocket.instances[0].onmessage;
  view.rerender(<XtermTerminal wsUrl="ws://synthetic.invalid/two" onConnectionReady={second} />);
  await waitFor(() => expect(MemorySocket.instances).toHaveLength(2));
  act(() => { oldMessage?.({ data: readyFrame() }); });
  expect(second).not.toHaveBeenCalledWith(true);
  act(() => { MemorySocket.instances[1].onmessage?.({ data: readyFrame() }); });
  expect(second).toHaveBeenLastCalledWith(true);
  view.unmount();
});

test("fatal close codes invoke onConnectionFatal immediately without reconnect while transient closes do not", async () => {
  const ready = vi.fn();
  const fatal = vi.fn();
  const view = render(
    <XtermTerminal
      wsUrl="ws://synthetic.invalid/fatal"
      onConnectionReady={ready}
      onConnectionFatal={fatal}
    />,
  );
  await waitFor(() => expect(MemorySocket.instances).toHaveLength(1));
  expect(MemorySocket.instances).toHaveLength(1);

  vi.useFakeTimers();
  // Transient disconnect (1006) does not trigger fatal callback.
  act(() => { MemorySocket.instances[0].onclose?.({ code: 1006 }); });
  expect(fatal).not.toHaveBeenCalled();

  // Advance timer so reconnect creates a second socket, then close it with fatal 4500.
  await act(async () => { await vi.advanceTimersByTimeAsync(600); });
  expect(MemorySocket.instances).toHaveLength(2);
  act(() => { MemorySocket.instances[1].onclose?.({ code: 4500 }); });
  expect(fatal).toHaveBeenCalledTimes(1);
  expect(fatal).toHaveBeenCalledWith("终端附着失败（Code: 4500），请点击“运行”重建会话。", 4500);
  expect(ready).toHaveBeenLastCalledWith(false);

  // Fatal close must not schedule reconnects.
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
  expect(MemorySocket.instances).toHaveLength(2);
  view.unmount();
});

test("terminal search bar opens via button or shortcut, queries SearchAddon, and clears on Escape", async () => {
  const view = render(<XtermTerminal wsUrl="ws://synthetic.invalid/search" />);
  await waitFor(() => expect(MemorySocket.instances).toHaveLength(1));

  fireEvent.click(screen.getByRole("button", { name: "搜索终端输出" }));
  const input = await screen.findByLabelText("搜索终端输出内容");
  fireEvent.change(input, { target: { value: "hello" } });
  expect(fixture.findNext).toHaveBeenCalledWith("hello", { incremental: true });

  fireEvent.keyDown(input, { key: "Enter" });
  expect(fixture.findNext).toHaveBeenCalledWith("hello");

  fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
  expect(fixture.findPrevious).toHaveBeenCalledWith("hello");

  fireEvent.keyDown(input, { key: "Escape" });
  expect(fixture.clearDecorations).toHaveBeenCalledTimes(1);
  expect(screen.queryByLabelText("搜索终端输出内容")).not.toBeInTheDocument();

  fireEvent.keyDown(view.container.firstElementChild!, { key: "f", ctrlKey: true });
  expect(await screen.findByLabelText("搜索终端输出内容")).toBeInTheDocument();
  view.unmount();
});
