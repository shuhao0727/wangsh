import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import QuestionsPage from "@pages/Admin/Assessment/QuestionsPage";

const {
  getConfigMock,
  updateConfigMock,
  listQuestionsMock,
  createQuestionMock,
  updateQuestionMock,
  deleteQuestionMock,
  generateQuestionsMock,
  getAgentsMock,
  showSuccessMock,
  showErrorMock,
  showWarningMock,
} = vi.hoisted(() => ({
  getConfigMock: vi.fn(),
  updateConfigMock: vi.fn(),
  listQuestionsMock: vi.fn(),
  createQuestionMock: vi.fn(),
  updateQuestionMock: vi.fn(),
  deleteQuestionMock: vi.fn(),
  generateQuestionsMock: vi.fn(),
  getAgentsMock: vi.fn(),
  showSuccessMock: vi.fn(),
  showErrorMock: vi.fn(),
  showWarningMock: vi.fn(),
}));

vi.mock("@services/assessment", () => ({
  assessmentConfigApi: {
    get: getConfigMock,
    update: updateConfigMock,
  },
  assessmentQuestionApi: {
    list: listQuestionsMock,
    create: createQuestionMock,
    update: updateQuestionMock,
    delete: deleteQuestionMock,
    generate: generateQuestionsMock,
  },
}));

vi.mock("@services/agents", () => ({
  aiAgentsApi: {
    getAgents: getAgentsMock,
  },
}));

vi.mock("@/lib/toast", () => ({
  showMessage: {
    success: showSuccessMock,
    error: showErrorMock,
    warning: showWarningMock,
  },
}));

const sampleConfig = {
  id: 12,
  title: "Python 循环结构随堂测评",
  grade: "高一",
  total_score: 100,
  available_start: null,
  available_end: null,
  agent_id: 5,
  knowledge_points: JSON.stringify(["for循环", "while循环"]),
  teaching_objectives: "掌握循环边界控制",
  ai_prompt: "侧重代码阅读与边界排错",
};

const sampleQuestions = [
  {
    id: 101,
    config_id: 12,
    question_type: "choice" as const,
    content: "执行 for i in range(1, 5): print(i) 共输出几个数字？",
    options: JSON.stringify({ A: "3 个", B: "4 个", C: "5 个", D: "6 个" }),
    correct_answer: "B",
    score: 20,
    difficulty: "easy" as const,
    knowledge_point: "for循环",
    explanation: "range(1, 5) 生成 1, 2, 3, 4 共 4 个数字。",
    source: "manual",
    mode: "fixed",
    adaptive_config: null,
  },
  {
    id: 102,
    config_id: 12,
    question_type: "fill" as const,
    content: "while 循环中用于立即跳出当前循环的关键字是 ____。",
    options: null,
    correct_answer: "break",
    score: 30,
    difficulty: "medium" as const,
    knowledge_point: "while循环",
    explanation: "break 用于立即终止所在循环。",
    source: "manual",
    mode: "fixed",
    adaptive_config: null,
  },
];

function renderQuestionsPage(initialEntry = "/admin/assessment/12/questions") {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/admin/assessment/:id/questions" element={<QuestionsPage />} />
          <Route path="/admin/assessment" element={<div data-testid="assessment-list">list</div>} />
          <Route path="/admin/assessment/:id/statistics" element={<div data-testid="assessment-stats">stats</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("AdminAssessmentQuestionsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getConfigMock.mockResolvedValue(sampleConfig);
    updateConfigMock.mockResolvedValue(sampleConfig);
    listQuestionsMock.mockResolvedValue({ items: sampleQuestions, total: sampleQuestions.length });
    createQuestionMock.mockResolvedValue({ id: 201 });
    updateQuestionMock.mockResolvedValue({ id: 101 });
    deleteQuestionMock.mockResolvedValue({ deleted: true });
    generateQuestionsMock.mockResolvedValue({ count: 3, message: "已生成 3 道题" });
    getAgentsMock.mockResolvedValue({
      success: true,
      data: { items: [{ id: 5, name: "Python 循环助教" }], total: 1 },
    });
  });

  it("renders config overview, fixed questions table, and unsaved dirty indicator", async () => {
    renderQuestionsPage();

    expect(await screen.findByRole("heading", { name: "Python 循环结构随堂测评" })).toBeInTheDocument();
    const overview = screen.getByRole("region", { name: "测评配置概览" });
    expect(overview).toHaveTextContent("100");
    expect(overview).toHaveTextContent("50 / 100");
    expect(screen.getByText(/for i in range/)).toBeInTheDocument();

    const titleInput = screen.getByLabelText(/测评标题/);
    fireEvent.change(titleInput, { target: { value: "Python 循环结构测评（修订）" } });
    expect(screen.getByText("未保存修改")).toBeInTheDocument();
  });

  it("supports multi-select batch action bar and confirmed batch delete", async () => {
    renderQuestionsPage();
    await screen.findByText(/for i in range/);

    const selectAll = screen.getByRole("checkbox", { name: "全选当前页固定题" });
    fireEvent.click(selectAll);

    const batchBar = await screen.findByRole("region", { name: "固定题批量操作栏" });
    expect(batchBar).toHaveTextContent("已选 2 道固定题");

    fireEvent.click(screen.getByRole("button", { name: /批量删除/ }));
    expect(await screen.findByText(/确认批量删除已选的 2 道固定题/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "确认" }));
    await waitFor(() => expect(deleteQuestionMock).toHaveBeenCalledTimes(2));
    expect(deleteQuestionMock).toHaveBeenCalledWith(101);
    expect(deleteQuestionMock).toHaveBeenCalledWith(102);
  });

  it("opens preview modal with highlighted correct option and hands off to edit dialog", async () => {
    renderQuestionsPage();
    await screen.findByText(/for i in range/);

    fireEvent.click(screen.getByRole("button", { name: "预览题目 1" }));
    expect(await screen.findByText("题目预览")).toBeInTheDocument();
    expect(screen.getByLabelText("正确选项")).toBeInTheDocument();
    expect(screen.getByText(/正确答案：B/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /编辑此题/ }));
    expect(await screen.findByRole("heading", { name: "编辑题目" })).toBeInTheDocument();
    const answerInput = screen.getByRole("textbox", { name: "正确答案" }) as HTMLInputElement;
    expect(answerInput.value).toBe("B");

    fireEvent.click(screen.getByRole("button", { name: "C" }));
    expect(answerInput.value).toBe("C");
  });

  it("shows config error alert with retry when loading fails", async () => {
    getConfigMock
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce(sampleConfig);

    renderQuestionsPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("测评配置加载失败");

    fireEvent.click(screen.getByRole("button", { name: /重新加载/ }));
    expect(await screen.findByRole("heading", { name: "Python 循环结构随堂测评" })).toBeInTheDocument();
  });

  it("supports AI generate quick count presets and submits generation", async () => {
    renderQuestionsPage();
    await screen.findByText(/for i in range/);

    fireEvent.click(screen.getByRole("button", { name: /AI 生成/ }));
    expect(await screen.findByRole("heading", { name: "AI 生成题目" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "10 题" }));
    const countInput = screen.getByLabelText(/生成数量/) as HTMLInputElement;
    expect(countInput.value).toBe("10");

    fireEvent.click(screen.getByRole("button", { name: /开始生成/ }));
    await waitFor(() =>
      expect(generateQuestionsMock).toHaveBeenCalledWith(
        12,
        expect.objectContaining({ count: 10 }),
      ),
    );
  });
});
