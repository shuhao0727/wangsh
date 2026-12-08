import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AILearningPage from "../../LearningPage";
import {
  evaluateHandMlModel,
  ML_TO_DL_QUIZ_QUESTIONS,
  trainEndToEndNet,
} from "./mlToDlEngine";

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

describe("第 0 课《机器学习 → 深度学习》引擎与五步课堂", () => {
  it("手工特征在标准集高分 (>=85%)，但面对平移加噪骤降至 <=70%，端到端网络可反超 >=20%", () => {
    const cleanHand = evaluateHandMlModel("clean", ["centerInk", "topBottomDiff", "cornerDensity"]);
    expect(cleanHand.testAccuracy).toBeGreaterThanOrEqual(85);

    const noisyHand = evaluateHandMlModel("noisy", [
      "centerInk",
      "topBottomDiff",
      "cornerDensity",
      "leftRightSym",
    ]);
    expect(noisyHand.testAccuracy).toBeLessThanOrEqual(70);

    const dlNoisy = trainEndToEndNet("noisy", 2, 70);
    expect(dlNoisy.finalTestAcc).toBeGreaterThanOrEqual(85);
    expect(dlNoisy.finalTestAcc).toBeGreaterThanOrEqual(noisyHand.testAccuracy + 20);
    expect(dlNoisy.learnedLayerSummary.every((s) => !s.stage.includes("自学会"))).toBe(true);

    const dlNoisyUnderfit = trainEndToEndNet("noisy", 1, 12);
    expect(dlNoisyUnderfit.finalTestAcc).toBeLessThan(noisyHand.testAccuracy + 20);
  });

  it("微检验题库包含 5 道 4 选项题目且键位全覆盖", () => {
    expect(ML_TO_DL_QUIZ_QUESTIONS).toHaveLength(5);
    for (const q of ML_TO_DL_QUIZ_QUESTIONS) {
      expect(q.options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    }
    expect(new Set(ML_TO_DL_QUIZ_QUESTIONS.map((q) => q.answer)).size).toBe(4);
  });

  it("通过 /it-technology/ai?lesson=ml-to-dl 走通全 5 步课堂", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=ml-to-dl"]}>
        <AILearningPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/特征工程师破防瞬间/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "学生任务单" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /路线 B · 端到端深度学习/ }));
    fireEvent.click(screen.getByRole("button", { name: /带着疑问进入 ② 小组探究/ }));
    expect(screen.getByText(/勾选 6 项人工特征/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /总结规律进 ③ 理论讲解/ }));
    expect(screen.getByText(/传统机器学习「人写特征公式」/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^4\s*试验探究$/ }));
    fireEvent.click(screen.getByRole("button", { name: /B\. ML vs DL 场景对比实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /保存本组对照结果到实验台账/ }));
    fireEvent.click(screen.getByRole("button", { name: /C\. 真 Python 代码接管/ }));
    expect(screen.getByText(/手写人工几何特征提取/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));
    expect(screen.getByText(/当堂微检验（5 题/)).toBeInTheDocument();
  });

  it("Step 4 反馈框随当前配置实时变绿/变红，底栏重置同步还原局部实验状态", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=ml-to-dl&step=experiment"]}>
        <AILearningPage />
      </MemoryRouter>,
    );

    // 关卡 1：取消默认 inkRatio 后选 ≤3 特征达标，再多选第 4 个特征应立刻切回超限提示（徽章 ✓ 仍保留）
    fireEvent.click(await screen.findByRole("button", { name: /全图总像素占比/ }));
    fireEvent.click(screen.getByRole("button", { name: /中心 2×2 像素密度/ }));
    fireEvent.click(screen.getByRole("button", { name: /上下半区墨水差/ }));
    fireEvent.click(screen.getByRole("button", { name: /顶角\/边界框锐角比/ }));
    expect(screen.getByText(/当前配置达标通关/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /左右镜像对称度/ }));
    expect(screen.queryByText(/当前配置达标通关/)).not.toBeInTheDocument();
    expect(screen.getByText(/当前已超过 3 个特征上限/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /关卡 1：.*✓/ })).toBeInTheDocument();

    // 关卡 2：切 2 隐藏层并调至 70 轮通关，再降回 10 轮应实时失去通关绿框
    fireEvent.click(screen.getByRole("button", { name: /关卡 2：/ }));
    fireEvent.click(screen.getByRole("button", { name: /2 隐藏层/ }));
    const epochsSlider = screen.getByRole("slider", { name: /训练迭代轮数/ });
    fireEvent.change(epochsSlider, { target: { value: "70" } });
    expect(screen.getByText(/固定局部卷积基元 \+ 端到端自动加权分类层完胜平移噪声集/)).toBeInTheDocument();

    fireEvent.change(epochsSlider, { target: { value: "10" } });
    expect(screen.queryByText(/固定局部卷积基元 \+ 端到端自动加权分类层完胜平移噪声集/)).not.toBeInTheDocument();
    expect(screen.getByText(/尚未领先手工基线 ≥20%/)).toBeInTheDocument();

    // 点击底栏「重置本课状态」应清空持久徽章并还原 c1Feats 与 c2Layers/c2Epochs
    fireEvent.click(screen.getByRole("button", { name: /重置本课状态/ }));
    expect(screen.queryByRole("button", { name: /关卡 1：.*✓/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /关卡 2：.*✓/ })).not.toBeInTheDocument();
    expect(screen.getByText(/已选 1 个特征/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /关卡 2：/ }));
    expect(screen.getByText("12 轮")).toBeInTheDocument();
  });
});
