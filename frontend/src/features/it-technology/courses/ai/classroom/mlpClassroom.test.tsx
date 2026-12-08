import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  buildMlpPreset,
  createMlpModel,
  evaluateMlp,
  MLP_QUIZ_QUESTIONS,
  trainMlpSteps,
} from "./mlpEngine";
import AILearningPage from "../LearningPage";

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

describe("深度学习与大模型标杆课：MLP 反向传播引擎", () => {
  it("4 隐藏神经元 + Tanh 激活可 100% 破解异或，而 Linear 无激活退化为直线 <= 75%", () => {
    const xorPts = buildMlpPreset("xor");
    const tanhModel = trainMlpSteps(createMlpModel(4, "tanh", 7), xorPts, 400, 0.55).model;
    const tanhEval = evaluateMlp(tanhModel, xorPts);
    expect(tanhEval.accuracy).toBeGreaterThanOrEqual(95);

    const linearModel = trainMlpSteps(createMlpModel(4, "linear", 7), xorPts, 300, 0.4).model;
    const linearEval = evaluateMlp(linearModel, xorPts);
    expect(linearEval.accuracy).toBeLessThanOrEqual(75);
  });

  it("走通深度学习五步课堂（一刀切 PK → 动态画板 → 理论讲解 → 破局/训练场/Python → 小组汇报）", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=mlp-xor"]}>
        <AILearningPage />
      </MemoryRouter>,
    );

    expect(screen.getByText("深度学习与大模型")).toBeInTheDocument();
    expect(screen.getByText("神经网络基石")).toBeInTheDocument();
    expect(screen.getByText("大模型内核")).toBeInTheDocument();

    // Step 1 -> Step 2
    fireEvent.click(await screen.findByRole("button", { name: /第 2 关 · 终极谜题/ }));
    fireEvent.click(screen.getByRole("button", { name: /带着疑问进入 ② 小组探究/ }));
    expect(screen.getByText(/单神经元参数实时调优/)).toBeInTheDocument();

    // Step 2 -> Step 3
    fireEvent.click(screen.getByRole("button", { name: /带着猜想进入 ③ 理论讲解/ }));
    expect(screen.getByText(/神经元其实就是一个「带开关的加权打分器」/)).toBeInTheDocument();

    // Step 3 -> Step 4 (Game -> Lab -> Python)
    fireEvent.click(screen.getByRole("button", { name: /4.*试验探究/ }));
    fireEvent.click(screen.getByRole("button", { name: /4 个隐藏神经元/ }));
    fireEvent.click(screen.getByRole("button", { name: /真实反向传播训练实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /\+120 轮/ }));
    fireEvent.click(screen.getByRole("button", { name: /记台账/ }));

    fireEvent.click(screen.getByRole("button", { name: /真 Python 代码接管/ }));
    expect(screen.getByText(/手写单个感知机神经元/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /自由 Python 试验场/ }));
    expect(screen.getByRole("button", { name: /运行我的 Python 实验/ })).toBeInTheDocument();

    // Step 5 Report
    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));
    expect(screen.getByText(/破异或✓/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "学生任务单" })).toBeInTheDocument();
    expect(screen.getByText(/当堂微检验（5 题/)).toBeInTheDocument();
  });

  it("微检验题库升级为 5 道 4 选项题目且覆盖全部 4 个答案键", () => {
    expect(MLP_QUIZ_QUESTIONS).toHaveLength(5);
    for (const q of MLP_QUIZ_QUESTIONS) {
      expect(q.options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    }
    expect(new Set(MLP_QUIZ_QUESTIONS.map((q) => q.answer)).size).toBe(4);
  });

  it("Step 1 偏置更新最高分、H=2/H=3 均通关、自创图形同步 custom 且底栏完整重置", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=mlp-xor"]}>
        <AILearningPage />
      </MemoryRouter>,
    );

    // Step 1：切到第 2 关再切回第 1 关，初始角度不为 100% 满分；第 2 关拖动偏置更新最高分
    fireEvent.click(await screen.findByRole("button", { name: /第 2 关 · 终极谜题/ }));
    fireEvent.change(screen.getByRole("slider", { name: /平移直线偏置 b/ }), { target: { value: "0.4" } });
    expect(screen.getAllByText(/75%/).length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByText(
        "单条直线无论怎么旋转平移都切不开异或棋盘——加入隐藏层后，如果把非线性激活函数删掉，网络还能折弯决策边界吗？",
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /第 1 关 · 热身/ }));
    expect(screen.getByText("35°")).toBeInTheDocument();

    // Step 5 检查 introXorBestAcc 已因偏置滑块提升至 75%
    fireEvent.click(screen.getByRole("button", { name: /^5\s*小组汇报/ }));
    expect(screen.getByText(/异或最高 75%/)).toBeInTheDocument();

    // Step 4：H=2 与 H=3 均能通关，先测试 H=2 即可点亮通关徽章
    fireEvent.click(screen.getByRole("button", { name: /^4\s*试验探究/ }));
    expect(screen.getByRole("button", { name: /^3 个隐藏神经元/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^2 个隐藏神经元/ }));
    expect(screen.getByText("100%")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /关卡 1.*已通关/ })).toBeInTheDocument();

    // 自由造图形送入训练场应将顶栏数据集同步设为 custom
    fireEvent.click(screen.getByRole("button", { name: /关卡 3/ }));
    fireEvent.click(screen.getByRole("button", { name: /把我的自创图形送入真实训练实验室/ }));
    const datasetSelect = screen.getByLabelText("切换神经网络图形数据集") as HTMLSelectElement;
    expect(datasetSelect.value).toBe("custom");

    // Step 2 清空画布应同步设为 empty
    fireEvent.click(screen.getByRole("button", { name: /^2\s*小组探究/ }));
    fireEvent.click(screen.getByRole("button", { name: /清空画布/ }));
    expect(datasetSelect.value).toBe("empty");

    // 底栏重置本课状态：清空持久化通关记录并还原画布为 24 点 XOR
    fireEvent.click(screen.getByRole("button", { name: /重置本课状态/ }));
    expect(datasetSelect.value).toBe("xor");
    expect(screen.getByText(/共 24 个/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^4\s*试验探究/ }));
    expect(screen.queryByRole("button", { name: /关卡 1.*已通关/ })).not.toBeInTheDocument();
  });
});
