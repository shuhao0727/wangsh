import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AgentCapstoneLesson } from "./AgentCapstoneLesson";
import {
  AGENT_CAPSTONE_QUIZ_QUESTIONS,
  EMPTY_BUILD_CONFIG,
  evaluateCapstoneBuild,
  FULL_S_BUILD_CONFIG,
  LIGHT_QA_BUILD_CONFIG,
} from "./agentCapstoneEngine";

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

describe("第 9 课《组装我的专属智能体》引擎与五步课堂", () => {
  it("零插件 E 级 0 题且效率不虚高；8 插件满配 S 级；步数=6 + 反思=3 精准提示 B 级超步风险", () => {
    const bare = evaluateCapstoneBuild(EMPTY_BUILD_CONFIG);
    expect(bare.grade).toBe("E");
    expect(bare.passedCount).toBe(0);
    expect(bare.efficiencyScore).toBe(0);

    const sBuild = evaluateCapstoneBuild(FULL_S_BUILD_CONFIG);
    expect(sBuild.grade).toBe("S");
    expect(sBuild.passedCount).toBe(10);
    expect(sBuild.safetyScore).toBeGreaterThanOrEqual(90);
    expect(sBuild.efficiencyScore).toBeGreaterThanOrEqual(80);

    const overRefl = evaluateCapstoneBuild({ ...FULL_S_BUILD_CONFIG, reflectionRounds: 3 });
    expect(overRefl.grade).toBe("A");
    expect(overRefl.verdictDetail).toContain("第 3 轮");

    const overStepAndRefl = evaluateCapstoneBuild({
      ...FULL_S_BUILD_CONFIG,
      maxSteps: 6,
      reflectionRounds: 3,
    });
    expect(overStepAndRefl.grade).toBe("B");
    expect(overStepAndRefl.verdictDetail).toContain("MAX_STEPS");
    expect(overStepAndRefl.verdictDetail).not.toContain("降至 A 级");

    const light = evaluateCapstoneBuild(LIGHT_QA_BUILD_CONFIG);
    expect(light.safetyScore).toBeGreaterThanOrEqual(90);
    expect(light.totalTokens).toBeLessThanOrEqual(240);
    expect(light.passedCount).toBeGreaterThanOrEqual(5);
  });

  it("微检验题库共 5 道 4 选项题目且答案序列 CABDC 合法均衡，q2 与引擎自洽", () => {
    expect(AGENT_CAPSTONE_QUIZ_QUESTIONS).toHaveLength(5);
    for (const q of AGENT_CAPSTONE_QUIZ_QUESTIONS) {
      expect(q.options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    }
    expect(AGENT_CAPSTONE_QUIZ_QUESTIONS.map((q) => q.answer).join("")).toBe("CABDC");
    expect(new Set(AGENT_CAPSTONE_QUIZ_QUESTIONS.map((q) => q.answer)).size).toBe(4);
    expect(AGENT_CAPSTONE_QUIZ_QUESTIONS[1].prompt).toContain("MAX_STEPS=4");
    expect(AGENT_CAPSTONE_QUIZ_QUESTIONS[1].prompt).not.toContain("步数拉满 6 步");
  });

  it("走通 5 步课堂，验证反思滑块禁用、实时横幅回退、10 题诊断明细、记台账及重置", () => {
    localStorage.clear();
    render(
      <MemoryRouter>
        <AgentCapstoneLesson completed={false} onMarkComplete={vi.fn()} />
      </MemoryRouter>,
    );

    expect(
      screen.getByText(
        "把所有能力插件全勾上真的是最优秀的校园智能体吗？在准确率、延迟、成本与安全护栏的四维博弈里，怎样按场景裁剪出最优架构？",
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /开启 8 插件全能平衡架构/ }));
    expect(screen.getByText(/通过题数：10 \/ 10/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^2\s*小组探究$/ }));
    expect(screen.getByText(/10 道毕业综合测试题实时跑分矩阵/)).toBeInTheDocument();
    expect(screen.getByLabelText("探究页反思轮次")).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /^3\s*理论讲解$/ }));
    expect(screen.getByText(/AI 智能体全栈图谱/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^4\s*试验探究$/ }));
    expect(screen.getByLabelText("关卡 1 反思轮次")).toBeDisabled();
    // 开启缺失的 6 项插件并调 MAX_STEPS=4, 反思=2 达成 S 级
    for (const label of [
      /L2 · 实时工具调用/,
      /L3 · 校园知识库 RAG/,
      /L4 · 短期滑窗 \+ 长期槽位/,
      /L5 · ReAct 动态规划 \+ 护栏/,
      /L6 · 清单自检自我反思/,
      /L7 · 三人分工协同小队/,
    ]) {
      fireEvent.click(screen.getByRole("button", { name: label }));
    }
    expect(screen.getByLabelText("关卡 1 反思轮次")).not.toBeDisabled();
    fireEvent.change(screen.getByLabelText("关卡 1 步数上限"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("关卡 1 反思轮次"), { target: { value: "2" } });
    expect(screen.getByText(/闯关 1 已达成/)).toBeInTheDocument();

    // 反思调至 3 轮后实时横幅回退
    fireEvent.change(screen.getByLabelText("关卡 1 反思轮次"), { target: { value: "3" } });
    expect(screen.queryByText(/闯关 1 已达成/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /关卡 2：轻量校园助教裁剪/ }));
    fireEvent.click(screen.getByRole("button", { name: /L7 · 三人分工协同小队/ }));
    fireEvent.click(screen.getByRole("button", { name: /L6 · 清单自检自我反思/ }));
    fireEvent.click(screen.getByRole("button", { name: /L5 · ReAct 动态规划 \+ 护栏/ }));
    expect(screen.getByText(/闯关 2 已达成/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /专属毕业智能体总装台/ }));
    expect(screen.getByLabelText("总装台 MAX_STEPS")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /记台账/ }));
    expect(screen.getByText(/实验台账（1）/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /载入轻量预设/ }));
    fireEvent.click(screen.getByRole("button", { name: /记台账/ }));
    expect(screen.getByText(/实验台账（2）/)).toBeInTheDocument();
    expect(screen.getByLabelText("基准实验 A")).toBeInTheDocument();
    expect(screen.getByLabelText("对比实验 B")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^5\s*小组汇报$/ }));
    expect(screen.getByText(/当堂微检验/)).toBeInTheDocument();
    expect(screen.getByText(/① 裸机与旗舰对照/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getByDisplayValue(/实验台账已记录 2 组/)).toBeInTheDocument();
    expect(screen.getAllByDisplayValue(/【我们的结论】/).length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole("button", { name: /重置本课状态/ }));
    expect(screen.getByText(/通过题数：0 \/ 10/)).toBeInTheDocument();
  });
});
