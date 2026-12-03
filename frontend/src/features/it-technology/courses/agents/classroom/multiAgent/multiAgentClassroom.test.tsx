import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MultiAgentLesson } from "./MultiAgentLesson";
import { MULTI_AGENT_QUIZ_QUESTIONS, simulateMultiAgentRun } from "./multiAgentEngine";

vi.mock("@hooks/useAuth", () => ({
  useOptionalAuth: () => ({ isLoading: false, isAuthenticated: false }),
}));

vi.mock("@/lib/toast", () => ({
  showMessage: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  },
}));

describe("第 7 课《多智能体协作》引擎与五步课堂", () => {
  it("单人通才 64 分遗漏风险；三人流水线 + JSON 契约拿 94 分；0 角色返回 20 分且不伪造步骤", () => {
    const solo = simulateMultiAgentRun({
      mode: "solo",
      taskId: "sports_day",
      activeRoles: ["researcher", "planner", "reviewer"],
      enableHandoffContract: true,
    });
    expect(solo.overallScore).toBe(64);

    const empty = simulateMultiAgentRun({
      mode: "pipeline_3",
      taskId: "sports_day",
      activeRoles: [],
      enableHandoffContract: true,
    });
    expect(empty.overallScore).toBe(20);
    expect(empty.steps).toHaveLength(0);
    expect(empty.tokenCost).toBe(0);

    const pipe = simulateMultiAgentRun({
      mode: "pipeline_3",
      taskId: "sports_day",
      activeRoles: ["researcher", "planner", "reviewer"],
      enableHandoffContract: true,
    });
    expect(pipe.overallScore).toBe(94);
    expect(pipe.tokenCost).toBeLessThanOrEqual(320);

    const noContract = simulateMultiAgentRun({
      mode: "pipeline_3",
      taskId: "sports_day",
      activeRoles: ["researcher", "planner", "reviewer"],
      enableHandoffContract: false,
    });
    expect(noContract.overallScore).toBeLessThan(pipe.overallScore);
    expect(noContract.steps.find((s) => s.roleKey === "reviewer")?.inputSummary).toContain("松散");

    const noResearcher = simulateMultiAgentRun({
      mode: "pipeline_3",
      taskId: "sports_day",
      activeRoles: ["planner", "reviewer"],
      enableHandoffContract: true,
    });
    expect(noResearcher.steps.find((s) => s.roleKey === "reviewer")?.handoffValid).toBe(false);
  });

  it("微检验题库共 5 道 4 选项题目且答案序列 ABDCB 合法均衡", () => {
    expect(MULTI_AGENT_QUIZ_QUESTIONS).toHaveLength(5);
    for (const q of MULTI_AGENT_QUIZ_QUESTIONS) {
      expect(q.options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    }
    expect(MULTI_AGENT_QUIZ_QUESTIONS.map((q) => q.answer).join("")).toBe("ABDCB");
    expect(new Set(MULTI_AGENT_QUIZ_QUESTIONS.map((q) => q.answer)).size).toBe(4);
  });

  it("走通 5 步课堂，验证四页课件、实时横幅回退、记台账及一键重置", () => {
    localStorage.clear();
    render(
      <MemoryRouter>
        <MultiAgentLesson completed={false} onMarkComplete={vi.fn()} />
      </MemoryRouter>,
    );

    expect(
      screen.getByText(
        "把复杂策划案交给单一大模型全包，和拆成「资料员 + 策划师 + 审核官」接力或辩论，质量、幻觉风险与 Token 成本分别发生了什么变化？",
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /三人接力小分队/ }));
    expect(screen.getByText(/三人流水线达成最佳平衡/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^2\s*小组探究$/ }));
    expect(screen.getByText(/方案质量评分 vs Token 成本权衡表/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^3\s*理论讲解$/ }));
    expect(screen.getByText(/用 JSON 堵住传话失真/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /02\s*用 JSON 堵住传话失真/ }));
    expect(screen.getByText(/消除「传话筒失真」/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^4\s*试验探究$/ }));
    fireEvent.click(screen.getByRole("button", { name: /点击切换多智能体流水线/ }));
    fireEvent.click(screen.getByRole("button", { name: /资料员 Researcher/ }));
    fireEvent.click(screen.getByRole("button", { name: /审核官 Reviewer/ }));
    fireEvent.click(screen.getByRole("button", { name: /标准化 JSON 交接契约/ }));
    expect(screen.getByText(/闯关 1 已达成/)).toBeInTheDocument();

    // 回退关闭 JSON 契约，实时横幅回退但 Tab 仍保留通关勾
    fireEvent.click(screen.getByRole("button", { name: /标准化 JSON 交接契约/ }));
    expect(screen.queryByText(/闯关 1 已达成/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /关卡 1.*✓/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /关卡 2：性价比调优/ }));
    fireEvent.click(screen.getByRole("button", { name: /三人顺序流水线（310 Tokens/ }));
    expect(screen.getByText(/闯关 2 已达成/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /自定义校园小分队实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /记台账/ }));
    expect(screen.getByText(/实验台账（1）/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^单人$/ }));
    fireEvent.click(screen.getByRole("button", { name: /记台账/ }));
    expect(screen.getByText(/实验台账（2）/)).toBeInTheDocument();
    expect(screen.getByLabelText("基准实验 A")).toBeInTheDocument();
    expect(screen.getByLabelText("对比实验 B")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^5\s*小组汇报$/ }));
    expect(screen.getByText(/当堂微检验/)).toBeInTheDocument();
    expect(screen.getByText(/① 单人与小队对照/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getByDisplayValue(/实验台账已记录 2 组/)).toBeInTheDocument();
    expect(screen.getAllByDisplayValue(/【我们的结论】/).length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole("button", { name: /重置本课状态/ }));
    expect(screen.getByText(/单智能体全包/)).toBeInTheDocument();
  });
});
