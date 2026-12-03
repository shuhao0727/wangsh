import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ReflectionLesson } from "./ReflectionLesson";
import { REFLECTION_QUIZ_QUESTIONS, simulateReflectionLoop } from "./reflectionEngine";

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

describe("第 6 课《自我反思（Reflection）》引擎与五步课堂", () => {
  it("初稿 58 分 -> 配齐 4 项 Rubric 反思 2 轮升至 92 分 -> 门槛 90 触发第 2 轮早停", () => {
    const r0 = simulateReflectionLoop({
      taskId: "essay",
      rounds: 0,
      enabledRubrics: ["facts", "structure", "constraints", "tone"],
      stopThreshold: 100,
    });
    expect(r0.finalScore).toBe(58);

    const r2 = simulateReflectionLoop({
      taskId: "essay",
      rounds: 2,
      enabledRubrics: ["facts", "structure", "constraints", "tone"],
      stopThreshold: 100,
    });
    expect(r2.finalScore).toBe(92);

    const early = simulateReflectionLoop({
      taskId: "essay",
      rounds: 3,
      enabledRubrics: ["facts", "structure", "constraints", "tone"],
      stopThreshold: 90,
    });
    expect(early.stoppedEarly).toBe(true);
    expect(early.executedRounds).toBe(2);
    expect(early.finalScore).toBe(92);
  });

  it("微检验题库共 5 道 4 选项题目且答案序列 CDABC 合法均衡", () => {
    expect(REFLECTION_QUIZ_QUESTIONS).toHaveLength(5);
    for (const q of REFLECTION_QUIZ_QUESTIONS) {
      expect(q.options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    }
    expect(REFLECTION_QUIZ_QUESTIONS.map((q) => q.answer).join("")).toBe("CDABC");
    expect(new Set(REFLECTION_QUIZ_QUESTIONS.map((q) => q.answer)).size).toBe(4);
  });

  it("走通 5 步课堂，支持 Step 3 四页互动、实时横幅回退、双关通关与一键重置", () => {
    localStorage.clear();
    render(
      <MemoryRouter>
        <ReflectionLesson completed={false} onMarkComplete={vi.fn()} />
      </MemoryRouter>,
    );

    expect(
      screen.getByText(
        "同样一份草稿，让大模型对照质检清单挑刺重写 2 轮就能从 58 分升到 92 分——自我反思（Reflection）为什么有效，又该在第几轮早停才最划算？",
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /开启 2 轮质检清单反思精修（92 分）/ }));
    expect(screen.getByText(/质量评分：92 \/ 100/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^2\s*小组探究$/ }));
    expect(screen.getByText(/反思提分曲线/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^3\s*理论讲解$/ }));
    expect(screen.getByText(/1\. 分工解耦 · 写的人不兼裁判/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /03\s*软自检 vs 单测/ }));
    expect(screen.getByText(/ZeroDivisionError/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^4\s*试验探究$/ }));
    fireEvent.click(screen.getByRole("button", { name: /关键论据与边界检查/ }));
    fireEvent.click(screen.getByRole("button", { name: /逻辑分层结构清楚/ }));
    fireEvent.click(screen.getByRole("button", { name: /严守字数与格式约束/ }));
    fireEvent.change(screen.getByLabelText("关卡 1 反思轮次"), { target: { value: "2" } });
    expect(screen.getByText(/闯关 1 已达成/)).toBeInTheDocument();

    // 实时横幅回退校验：把轮次拖回 0 后内部横幅应立即回退
    fireEvent.change(screen.getByLabelText("关卡 1 反思轮次"), { target: { value: "0" } });
    expect(screen.queryByText(/闯关 1 已达成/)).not.toBeInTheDocument();
    expect(screen.getByText(/当前终稿得分：58 分/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /关卡 2：调低早停门槛省掉低效第 3 轮/ }));
    fireEvent.change(screen.getByLabelText("关卡 2 早停门槛"), { target: { value: "90" } });
    expect(screen.getByText(/闯关 2 已达成/)).toBeInTheDocument();

    // 实时横幅回退校验：调低门槛到 78（R1 早停）后内部横幅应立即回退
    fireEvent.change(screen.getByLabelText("关卡 2 早停门槛"), { target: { value: "78" } });
    expect(screen.queryByText(/闯关 2 已达成/)).not.toBeInTheDocument();
    expect(screen.getByText(/第 1 轮（80 分）就提前停了/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /文本\/代码反思实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /记台账/ }));
    expect(screen.getByText(/实验台账（1）/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("实验室反思轮次"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: /记台账/ }));
    expect(screen.getByText(/实验台账（2）/)).toBeInTheDocument();
    expect(screen.getByLabelText("基准实验 A")).toBeInTheDocument();
    expect(screen.getByLabelText("对比实验 B")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^5\s*小组汇报$/ }));
    expect(screen.getByText(/当堂微检验/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getByDisplayValue(/实验台账已记录 2 组/)).toBeInTheDocument();
    expect(screen.getAllByDisplayValue(/【我们的结论】/).length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole("button", { name: /重置本课状态/ }));
    expect(screen.getByText(/质量评分：58 \/ 100/)).toBeInTheDocument();
  });
});
