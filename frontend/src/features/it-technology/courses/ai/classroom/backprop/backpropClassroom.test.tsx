import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AILearningPage from "../../LearningPage";
import {
  BACKPROP_QUIZ_QUESTIONS,
  computeBceLoss,
  DEFAULT_BACKPROP_WEIGHTS,
  INTRO_WRONG_WEIGHTS,
  forwardMiniNet,
  runActivationRace,
  simulateDeepGradientFlow,
  traceSingleSampleBackprop,
} from "./backpropEngine";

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

describe("第 2 课《反向传播 & 激活函数》引擎与五步课堂", () => {
  it("数值有限差分验证 traceSingleSampleBackprop 链式梯度精确无误", () => {
    const tr = traceSingleSampleBackprop(DEFAULT_BACKPROP_WEIGHTS, 0.8, -0.6, 1, "tanh", 0.5);
    const eps = 1e-5;

    const w1Plus = {
      ...DEFAULT_BACKPROP_WEIGHTS,
      w1: [
        [DEFAULT_BACKPROP_WEIGHTS.w1[0][0] + eps, DEFAULT_BACKPROP_WEIGHTS.w1[0][1]],
        DEFAULT_BACKPROP_WEIGHTS.w1[1],
      ] as [[number, number], [number, number]],
    };
    const w1Minus = {
      ...DEFAULT_BACKPROP_WEIGHTS,
      w1: [
        [DEFAULT_BACKPROP_WEIGHTS.w1[0][0] - eps, DEFAULT_BACKPROP_WEIGHTS.w1[0][1]],
        DEFAULT_BACKPROP_WEIGHTS.w1[1],
      ] as [[number, number], [number, number]],
    };
    const fdW11 =
      (forwardMiniNet(w1Plus, 0.8, -0.6, 1, "tanh").loss -
        forwardMiniNet(w1Minus, 0.8, -0.6, 1, "tanh").loss) /
      (2 * eps);

    expect(Math.abs(tr.gw1[0][0] - fdW11)).toBeLessThan(1e-4);
    expect(tr.nextLoss).toBeLessThan(tr.loss);
    expect(computeBceLoss(0.9, 1)).toBeLessThan(computeBceLoss(0.2, 1));

    const wrongInit = traceSingleSampleBackprop(INTRO_WRONG_WEIGHTS, 0.9, -0.7, 1, "relu", 0.6);
    expect(wrongInit.yHat).toBeLessThan(0.3);
    expect(wrongInit.loss).toBeGreaterThan(1.0);
    expect(wrongInit.nextLoss).toBeLessThan(wrongInit.loss);
  });

  it("5 层 Sigmoid 触发梯度消失 (<0.005)，ReLU 保持 >0.5，负偏置 ReLU 死亡", () => {
    const sigFlow = simulateDeepGradientFlow(5, "sigmoid", 1.0, 0.15);
    expect(sigFlow.survivalRatio).toBeLessThan(0.005);
    expect(sigFlow.diagnosis).toBe("vanishing");

    const reluFlow = simulateDeepGradientFlow(5, "relu", 1.0, 0.15);
    expect(reluFlow.survivalRatio).toBeGreaterThanOrEqual(0.5);
    expect(reluFlow.diagnosis).toBe("healthy");

    const deadFlow = simulateDeepGradientFlow(4, "relu", 1.0, -2.5);
    expect(deadFlow.survivalRatio).toBe(0);
    expect(deadFlow.diagnosis).toBe("dead_relu");

    const leakyAwake = simulateDeepGradientFlow(2, "leaky_relu", 1.0, -2.6);
    expect(leakyAwake.survivalRatio).toBeGreaterThanOrEqual(0.05);
    expect(leakyAwake.diagnosis).toBe("healthy");
  });

  it("四激活同屏竞速：XOR 上 ReLU/Tanh 明显击败无激活 Linear", () => {
    const race = runActivationRace("xor_hard", {
      hiddenSize: 4,
      lr: 0.45,
      epochs: 220,
      initScale: 1.3,
    });
    const relu = race.series.find((s) => s.act === "relu")!;
    const tanh = race.series.find((s) => s.act === "tanh")!;
    const linear = race.series.find((s) => s.act === "linear")!;

    expect(tanh.finalAccuracy).toBeGreaterThanOrEqual(90);
    expect(relu.finalAccuracy).toBeGreaterThanOrEqual(90);
    expect(linear.finalAccuracy).toBeLessThanOrEqual(75);
  });

  it("微检验题库包含 5 道 4 选项题目且键位全覆盖", () => {
    expect(BACKPROP_QUIZ_QUESTIONS).toHaveLength(5);
    for (const q of BACKPROP_QUIZ_QUESTIONS) {
      expect(q.options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    }
    expect(new Set(BACKPROP_QUIZ_QUESTIONS.map((q) => q.answer)).size).toBe(4);
  });

  it("通过 /it-technology/ai?lesson=backprop-act 走通全 5 步课堂", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=backprop-act"]}>
        <AILearningPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(
        "神经网络输出猜错了，误差怎么沿权重连线逐层追责？为什么 5 层网络用 Sigmoid 会出现梯度消失，而 ReLU 又可能「神经元死亡」？",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/6 条神经连线谁该背锅/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "学生任务单" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /链式自动追责更新/ }));
    fireEvent.click(screen.getByRole("button", { name: /带着疑问进入 ② 小组探究/ }));
    expect(screen.getByText(/前向算结果 → 反向按连线算梯度/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /总结规律进 ③ 理论讲解/ }));
    expect(screen.getByText(/每条边只按自己的“经手贡献”领罚单/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /4.*试验探究/ }));
    fireEvent.click(screen.getByRole("button", { name: /四激活同屏竞速台/ }));
    fireEvent.click(screen.getByRole("button", { name: /保存本组竞速对比至实验台账/ }));
    fireEvent.click(screen.getByRole("button", { name: "双月交错" }));
    fireEvent.click(screen.getByRole("button", { name: /保存本组竞速对比至实验台账/ }));
    expect(screen.getByLabelText("基准实验 A")).toBeInTheDocument();
    expect(screen.getByLabelText("对比实验 B")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /真 Python 代码接管/ }));
    expect(screen.getByText(/手写 ReLU 与 Sigmoid 及其导数/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));
    expect(screen.getByText(/当堂微检验（5 题/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getAllByDisplayValue(/【实测数据】/).length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByDisplayValue(/【我们的结论】：/).length).toBeGreaterThanOrEqual(3);
  });

  it("Step 4 双关卡反馈框实时跟随当前参数、Tanh 默认不误判通关且底栏完整重置", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=backprop-act&step=experiment"]}>
        <AILearningPage />
      </MemoryRouter>,
    );

    // 关卡 1：切到 ReLU 救活后，切回 Sigmoid 反馈框应立即回退为梯度消失警告（保留 ✓ 徽章）
    fireEvent.click(await screen.findByRole("button", { name: "ReLU" }));
    expect(screen.getByText(/已救活深层梯度回传！/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /关卡 1：.*✓/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sigmoid" }));
    expect(screen.queryByText(/已救活深层梯度回传！/)).not.toBeInTheDocument();
    expect(screen.getByText(/深层梯度严重消失/)).toBeInTheDocument();

    // 关卡 2：默认 biasShift=-2.6 时点击 Tanh (survivalRatio≈0.0307<0.05) 不应误判通关；切 LeakyReLU 通关，切回 ReLU 立刻失活
    fireEvent.click(screen.getByRole("button", { name: /关卡 2：/ }));
    fireEvent.click(screen.getByRole("button", { name: "Tanh" }));
    expect(screen.queryByText(/已成功唤醒神经元梯度回传/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /关卡 2：.*✓/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "LeakyReLU" }));
    expect(screen.getByText(/已成功唤醒神经元梯度回传/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /关卡 2：.*✓/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "ReLU" }));
    expect(screen.queryByText(/已成功唤醒神经元梯度回传/)).not.toBeInTheDocument();
    expect(screen.getByText(/浅层梯度彻底归零/)).toBeInTheDocument();

    // 底栏重置本课状态：清空持久化徽章与局部实验参数
    fireEvent.click(screen.getByRole("button", { name: /重置本课状态/ }));
    expect(screen.queryByRole("button", { name: /关卡 1：.*✓/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /关卡 2：.*✓/ })).not.toBeInTheDocument();
    expect(screen.getByText("5 层")).toBeInTheDocument();
  });
});
