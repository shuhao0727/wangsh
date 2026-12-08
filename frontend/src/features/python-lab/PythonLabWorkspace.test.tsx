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

  it("默认左侧展示代码与终端，右侧默认选中自动流程图，并支持切换标签与三种布局预设", () => {
    render(<PythonLabWorkspace initialId="var_swap" backHref="/it-technology" />);
    const editor = screen.getByLabelText("mock-python-editor") as HTMLTextAreaElement;
    const before = editor.value;

    const backLink = screen.getByRole("link", { name: "返回信息科技目录" });
    expect(backLink).toHaveAttribute("href", "/it-technology");

    expect(screen.getByRole("tab", { name: "自动流程图" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("region", { name: "终端与输入输出" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /内存与变量/ }));
    expect(screen.getByRole("tab", { name: /内存与变量/ })).toHaveAttribute("aria-selected", "true");

    fireEvent.click(screen.getByRole("tab", { name: "流程图 + 变量" }));
    expect(screen.getByRole("tab", { name: "流程图 + 变量" })).toHaveAttribute("aria-selected", "true");

    fireEvent.click(screen.getByRole("button", { name: "+for" }));
    expect(editor.value).not.toBe(before);
    expect(editor.value).toContain("for i in range(5):");

    const codingBtn = screen.getByRole("button", { name: "专注编程" });
    fireEvent.click(codingBtn);
    expect(codingBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("tab", { name: "自动流程图" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("mock-python-editor")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "终端与输入输出" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "投屏演示" }));
    expect(screen.getByRole("tab", { name: "自动流程图" })).toBeInTheDocument();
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

  it("支持展开教科版分类积木面板插入代码、筛选找错/填空任务并切换流程图语义与图例", async () => {
    render(<PythonLabWorkspace initialId="bubble_sort" />);
    const editor = screen.getByLabelText("mock-python-editor") as HTMLTextAreaElement;

    // 1. 展开全部积木面板，切换至常用数据结构并插入栈积木
    const allSnippetsBtn = screen.getByRole("button", { name: /全部积木/ });
    fireEvent.click(allSnippetsBtn);
    expect(screen.getByRole("region", { name: "教科版分类结构积木面板" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /常用数据结构/ }));
    fireEvent.click(screen.getByRole("button", { name: /栈（入栈 \/ 出栈）/ }));
    expect(editor.value).toContain("stack.append(10)");

    // 2. 流程图语义切换与 GB/T 1526 符号图例展开/关闭
    const codeModeBtn = screen.getByRole("button", { name: "原始代码" });
    fireEvent.click(codeModeBtn);
    expect(codeModeBtn).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "教科版语义" }));
    expect(screen.getByRole("button", { name: "教科版语义" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "图例" }));
    expect(screen.getByRole("region", { name: "GB/T 1526 流程图符号图例" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "关闭流程图符号图例" }));
    expect(screen.queryByRole("region", { name: "GB/T 1526 流程图符号图例" })).not.toBeInTheDocument();

    // 3. 在案例抽屉筛选「找错排错」并切换至偶数累加差一错误，验证自测按钮与思路提示
    fireEvent.click(screen.getByRole("button", { name: "课标案例" }));
    fireEvent.click(await screen.findByRole("button", { name: "找错排错" }));
    fireEvent.click(await screen.findByText("【找错】偶数累加差一错误"));

    expect(screen.getByRole("button", { name: /自测验证 \(3\)/ })).toBeInTheDocument();
    const hintBtn = screen.getByRole("button", { name: "思路提示" });
    fireEvent.click(hintBtn);
    expect(screen.getByText(/range\(1, n \+ 1\)/)).toBeInTheDocument();
  });
});
