import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DigitNetwork } from "./DigitNetwork";

const button = (name: string) => screen.getByRole("button", { name });
const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const board = () => within(screen.getByRole("group", { name: /数字画板/ }));
const pattern = () => board().getAllByRole("button").map(cell => cell.getAttribute("aria-pressed"));

describe("数字网络交互", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => {
    cleanup();
    // Flush jsdom's 16.67ms focus-fixup rendering interval before restoring real timers so it cannot leak across tests.
    if (vi.isFakeTimers()) vi.advanceTimersByTime(20);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("8 秒回到输入层，两个完整循环都保留编辑过的图案", () => {
    render(<DigitNetwork />);
    fireEvent.click(button("1"));
    fireEvent.click(button("第 1 行第 1 列"));
    const edited = pattern();
    for (let pass = 0; pass < 2; pass++) {
      for (const name of ["隐藏层一", "隐藏层二", "隐藏层三", "输出层"]) {
        tick(1340);
        expect(button(name)).toHaveAttribute("aria-pressed", "true");
      }
      tick(2639);
      expect(button("输出层")).toHaveAttribute("aria-pressed", "true");
      tick(1);
      expect(button("输入层")).toHaveAttribute("aria-pressed", "true");
      expect(pattern()).toEqual(edited);
    }
  });

  it("从暂停位置继续；选层后即时比较添横、擦横及数字样例", () => {
    render(<DigitNetwork />);
    tick(1000);
    fireEvent.click(button("暂停循环"));
    tick(9000);
    expect(button("输入层")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(button("继续循环"));
    tick(339);
    expect(button("输入层")).toHaveAttribute("aria-pressed", "true");
    tick(1);
    expect(button("隐藏层一")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(button("输出层"));
    expect(screen.getByText(/网络预测为 0/)).toBeInTheDocument();
    fireEvent.click(button("添一横"));
    expect(button("8")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/网络预测为 8/)).toBeInTheDocument();
    fireEvent.click(button("擦去中间横"));
    expect(screen.getByText(/网络预测为 0/)).toBeInTheDocument();
    fireEvent.click(button("1"));
    expect(screen.getByText(/网络预测为 1/)).toBeInTheDocument();
    tick(8000);
    expect(button("输出层")).toHaveAttribute("aria-pressed", "true");
  });

  it("方向键在画板内移动，空格和回车翻转，空白画板可以恢复", () => {
    render(<DigitNetwork />);
    const first = button("第 1 行第 1 列");
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "ArrowLeft" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    const second = button("第 1 行第 2 列");
    expect(second).toHaveFocus();
    expect(second).toHaveAttribute("tabindex", "0");
    expect(first).toHaveAttribute("tabindex", "-1");
    fireEvent.keyDown(second, { key: " " });
    expect(second).toHaveAttribute("aria-pressed", "false");
    fireEvent.keyDown(second, { key: "Enter" });
    expect(second).toHaveAttribute("aria-pressed", "true");
    board().getAllByRole("button", { pressed: true }).forEach(cell => fireEvent.click(cell));
    expect(screen.getByText(/输入为空/)).toBeInTheDocument();
    expect(button("继续循环")).toBeDisabled();
    expect(button("输出层")).toBeDisabled();
    tick(20); // Flush jsdom's selectionchange (0ms) and focus-fixup rendering update (16.67ms).
    expect(vi.getTimerCount()).toBe(0);
    fireEvent.click(button("8"));
    expect(button("暂停循环")).toBeEnabled();
    tick(20); // Flush focus-fixup triggered by DOM update while a pixel retains focus; 1340ms loop timer remains.
    expect(vi.getTimerCount()).toBe(1);
  });

  it("切到后台冻结时钟，恢复后只有一个时钟，卸载清理时钟和监听", () => {
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    const remove = vi.spyOn(document, "removeEventListener");
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const unsubscribe = vi.spyOn(media, "removeEventListener");
    vi.spyOn(window, "matchMedia").mockReturnValue(media);
    const { unmount } = render(<StrictMode><DigitNetwork /></StrictMode>);
    tick(800);
    hidden.mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    expect(vi.getTimerCount()).toBe(0);
    tick(8000);
    hidden.mockReturnValue(false);
    fireEvent(document, new Event("visibilitychange"));
    fireEvent(document, new Event("visibilitychange"));
    expect(vi.getTimerCount()).toBe(1);
    tick(540);
    expect(button("隐藏层一")).toHaveAttribute("aria-pressed", "true");
    remove.mockClear();
    unsubscribe.mockClear();
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(remove).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
    expect(unsubscribe).toHaveBeenCalledWith("change", expect.any(Function));
  });

  it("支持按住拖动连笔绘制，单次指针点击不会重复翻转", () => {
    render(<DigitNetwork />);
    const c1 = button("第 4 行第 2 列");
    const c2 = button("第 4 行第 3 列");
    const c3 = button("第 4 行第 4 列");
    expect(c1).toHaveAttribute("aria-pressed", "false");
    expect(c2).toHaveAttribute("aria-pressed", "false");
    expect(c3).toHaveAttribute("aria-pressed", "false");

    // 模拟真实鼠标按住拖过中间横 3 格（从 0 画成 8）
    fireEvent.pointerDown(c1, { button: 0 });
    fireEvent.pointerEnter(c2);
    fireEvent.pointerEnter(c3);
    fireEvent(window, new Event("pointerup"));
    fireEvent.click(c1);

    expect(c1).toHaveAttribute("aria-pressed", "true");
    expect(c2).toHaveAttribute("aria-pressed", "true");
    expect(c3).toHaveAttribute("aria-pressed", "true");
    expect(button("8")).toHaveAttribute("aria-pressed", "true");

    // 松手后再滑过不会继续绘制
    const corner = button("第 1 行第 1 列");
    expect(corner).toHaveAttribute("aria-pressed", "false");
    fireEvent.pointerEnter(corner);
    expect(corner).toHaveAttribute("aria-pressed", "false");
  });

  it("减少动态时直接展示结果，允许手动分步和续播", () => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    vi.spyOn(window, "matchMedia").mockReturnValue({ ...media, matches: true });
    render(<DigitNetwork />);
    expect(screen.getByText(/网络预测为 0/)).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
    fireEvent.click(button("隐藏层二"));
    fireEvent.click(button("继续循环"));
    expect(screen.getByText(/分步循环/)).toBeInTheDocument();
    tick(1340);
    expect(button("隐藏层三")).toHaveAttribute("aria-pressed", "true");
  });
});
