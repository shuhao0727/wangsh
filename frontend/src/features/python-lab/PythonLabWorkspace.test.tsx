import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PythonLabWorkspace } from "./PythonLabWorkspace";

const { mockOptimize, mockApply, mockRollback, mockChat } = vi.hoisted(() => ({
  mockOptimize: vi.fn(),
  mockApply: vi.fn(),
  mockRollback: vi.fn(),
  mockChat: vi.fn(),
}));

vi.mock("@/components/python/LazyMonacoPythonEditor", () => ({
  LazyMonacoPythonEditor: ({
    value,
    onChange,
    editorActionsRef,
  }: {
    value: string;
    onChange: (next: string) => void;
    editorActionsRef?: { current: { insertSnippet: (s: string) => void; focusLine: (l: number) => void } | null };
  }) => {
    if (editorActionsRef) {
      editorActionsRef.current = {
        insertSnippet: (s: string) => onChange(`${value}\n${s}`),
        focusLine: () => {},
      };
    }
    return (
      <textarea
        aria-label="mock-python-editor"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  },
}));

vi.mock("@/services/pythonlab", () => ({
  pythonlabAiApi: {
    chatWithAI: mockChat,
    optimizeCode: mockOptimize,
    applyOptimization: mockApply,
    rollbackOptimization: mockRollback,
  },
}));

describe("PythonLabWorkspace 集成交互契约", () => {
  beforeEach(() => {
    localStorage.clear();
    mockOptimize.mockReset().mockResolvedValue({
      optimized_code: 'print("optimized")\n',
      log_id: 77,
      rollback_id: "rb-77",
    });
    mockApply.mockReset().mockResolvedValue({ success: true });
    mockRollback.mockReset().mockResolvedValue({
      original_content: "# restored original\nprint(1)\n",
      type: "code",
    });
    mockChat.mockReset().mockResolvedValue({ message: "这是对当前代码的逐行解析。" });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("支持旧链接别名重定向并展示对应高中课标案例", () => {
    render(<PythonLabWorkspace initialId="seq_basic" />);
    expect(screen.getByText("变量与元组交换")).toBeInTheDocument();
    const editor = screen.getByLabelText("mock-python-editor") as HTMLTextAreaElement;
    expect(editor.value).toContain("a, b = b, a");
  });

  it("支持点击结构积木插入代码与切换三种布局预设", () => {
    render(<PythonLabWorkspace initialId="var_swap" />);
    const editor = screen.getByLabelText("mock-python-editor") as HTMLTextAreaElement;
    const before = editor.value;

    fireEvent.click(screen.getByRole("button", { name: "+for" }));
    expect(editor.value).not.toBe(before);
    expect(editor.value).toContain("for i in range(5):");

    const codingBtn = screen.getByRole("button", { name: "专注编程" });
    fireEvent.click(codingBtn);
    expect(codingBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("tab", { name: "内存与变量" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "投屏演示" }));
    expect(screen.getByRole("tab", { name: "内存与变量" })).toBeInTheDocument();
  });

  it("支持在案例抽屉切换案例并在 AI 助教执行优化 Diff 应用与回滚", async () => {
    const onSelectId = vi.fn();
    render(<PythonLabWorkspace initialId="bubble_sort" onSelectId={onSelectId} />);

    fireEvent.click(screen.getByRole("button", { name: "课标案例" }));
    fireEvent.click(await screen.findByText("二分查找算法"));
    expect(onSelectId).toHaveBeenCalledWith("binary_search");
    expect((screen.getByLabelText("mock-python-editor") as HTMLTextAreaElement).value).toContain(
      "def binary_search",
    );

    fireEvent.click(screen.getByRole("button", { name: /AI 助教/ }));
    fireEvent.click(await screen.findByRole("button", { name: /优化 Diff 与回滚/ }));

    const applyBtn = await screen.findByRole("button", { name: "应用优化" });
    await act(async () => {
      fireEvent.click(applyBtn);
    });
    await waitFor(() => {
      expect(mockApply).toHaveBeenCalledWith(77);
      expect((screen.getByLabelText("mock-python-editor") as HTMLTextAreaElement).value).toBe(
        'print("optimized")\n',
      );
    });

    const rollbackBtn = screen.getByRole("button", { name: "回滚原代码" });
    await act(async () => {
      fireEvent.click(rollbackBtn);
    });
    await waitFor(() => {
      expect(mockRollback).toHaveBeenCalledWith(77);
      expect((screen.getByLabelText("mock-python-editor") as HTMLTextAreaElement).value).toBe(
        "# restored original\nprint(1)\n",
      );
    });
  });
});
