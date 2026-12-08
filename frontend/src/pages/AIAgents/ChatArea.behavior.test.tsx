import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Bot } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ChatArea from "./ChatArea";
import type { Agent, Message } from "./types";

const mockAgent: Agent = {
  id: "1",
  name: "信息科技助教",
  description: "课程问答助手",
  icon: <Bot className="h-4 w-4" />,
  color: "var(--ws-color-primary)",
  status: "online",
};

const baseProps = {
  currentAgent: mockAgent,
  messages: [] as Message[],
  workflowGroups: [],
  inputMessage: "",
  historyVisible: true,
  isAuthenticated: true,
  isStudent: true,
  onSendMessage: vi.fn(),
  onInputChange: vi.fn(),
  onToggleSidebar: vi.fn(),
};

describe("ChatArea behavior", () => {
  afterEach(() => {
    cleanup();
  });

  it("hides the welcome canvas while history is loading", () => {
    render(<ChatArea {...baseProps} historyLoading={true} />);
    expect(screen.getByRole("status", { name: "加载历史对话" })).toBeInTheDocument();
    expect(screen.queryByText("提问灵感建议")).not.toBeInTheDocument();
    expect(screen.queryByText("入门拆解")).not.toBeInTheDocument();
  });

  it("renders a single stop control in the composer without duplicating it in the header", () => {
    render(
      <ChatArea
        {...baseProps}
        isStreaming={true}
        streamingContent="正在输出..."
        onStopStream={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "停止生成" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "停止" })).not.toBeInTheDocument();
  });

  it("pauses auto-scroll when scrolled up during streaming and provides scroll-to-bottom button", () => {
    const msgs: Message[] = [
      { id: "m1", content: "问题1", sender: "user", timestamp: new Date().toISOString(), agentId: "1" },
    ];
    const { container, rerender } = render(
      <ChatArea
        {...baseProps}
        messages={msgs}
        isStreaming={true}
        streamingContent="第一句"
        onStopStream={vi.fn()}
      />,
    );

    const scroller = container.querySelector(".overflow-y-auto") as HTMLDivElement;
    expect(scroller).not.toBeNull();
    Object.defineProperty(scroller, "scrollHeight", { value: 1000, configurable: true });
    Object.defineProperty(scroller, "clientHeight", { value: 400, configurable: true });
    let currentTop = 600;
    Object.defineProperty(scroller, "scrollTop", {
      get: () => currentTop,
      set: (val: number) => {
        currentTop = val;
      },
      configurable: true,
    });

    // 用户向上滚离底部超过 48px
    currentTop = 200;
    fireEvent.scroll(scroller);

    const backBtn = screen.getByRole("button", { name: "回到底部" });
    expect(backBtn).toBeInTheDocument();

    // 流式增量到来时保持用户阅读位置，不强行拉到底部
    rerender(
      <ChatArea
        {...baseProps}
        messages={msgs}
        isStreaming={true}
        streamingContent="第一句 第二句"
        onStopStream={vi.fn()}
      />,
    );
    expect(currentTop).toBe(200);

    // 点击「回到底部」后立即回到底部并隐藏按钮
    fireEvent.click(backBtn);
    expect(currentTop).toBe(1000);
    expect(screen.queryByRole("button", { name: "回到底部" })).not.toBeInTheDocument();
  });

  it("renders error state with retry callback when agents failed to load", () => {
    const onRetry = vi.fn();
    render(
      <ChatArea
        {...baseProps}
        currentAgent={null}
        agentsLoadState="error"
        onRetryLoadAgents={onRetry}
      />,
    );
    expect(screen.getByText("加载智能体列表失败")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "重新加载" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
