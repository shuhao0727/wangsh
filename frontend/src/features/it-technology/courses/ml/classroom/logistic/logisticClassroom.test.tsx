import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  binaryCrossEntropy,
  buildScreeningDataset,
  computeThresholdSweep,
  evaluateAtThreshold,
  evaluateDummyHealthy,
  fitLinearRegressionOnBinary,
  fitLogisticRegression,
  LOGISTIC_QUIZ_QUESTIONS,
  sigmoid,
} from "./logisticEngine";
import MLLearningPage from "../../LearningPage";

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

describe("机器学习第 3 课：逻辑回归与模型评估引擎", () => {
  it("95% 准确率废品陷阱与四档阈值权衡（1.01 全漏诊 / 0.50 / 0.25 零漏诊 / 0.80 高精确）", () => {
    const imbalanced = buildScreeningDataset("imbalanced");
    expect(imbalanced).toHaveLength(100);
    expect(imbalanced.filter((p) => p.actual === 1)).toHaveLength(5);
    expect(imbalanced.filter((p) => p.actual === 0)).toHaveLength(95);

    const model = fitLogisticRegression(imbalanced);
    const dummy = evaluateDummyHealthy(imbalanced);
    expect(dummy.accuracy).toBe(95);
    expect(dummy.recall).toBe(0);
    expect(dummy.fn).toBe(5);

    const tau50 = evaluateAtThreshold(imbalanced, model.predictProb, 0.5);
    expect(tau50.fn).toBeGreaterThanOrEqual(1);
    expect(tau50.recall).toBeLessThan(80);

    const tau25 = evaluateAtThreshold(imbalanced, model.predictProb, 0.25);
    expect(tau25.fn).toBe(0);
    expect(tau25.recall).toBe(100);
    expect(tau25.precision).toBeGreaterThanOrEqual(30);
    expect(tau25.accuracy).toBeLessThan(95);

    const tau80 = evaluateAtThreshold(imbalanced, model.predictProb, 0.8);
    expect(tau80.precision).toBeGreaterThanOrEqual(85);
    expect(tau80.recall).toBeLessThan(80);
  });

  it("Sigmoid 数值稳定性、线性越界缺陷、交叉熵重罚自信误判与 ROC/AUC", () => {
    expect(sigmoid(0)).toBeCloseTo(0.5, 6);
    expect(sigmoid(1000)).toBe(1);
    expect(sigmoid(-1000)).toBe(0);

    expect(binaryCrossEntropy(1, 0.01)).toBeGreaterThan(4);
    expect(binaryCrossEntropy(1, 0.01)).toBeGreaterThan(binaryCrossEntropy(1, 0.5) * 5);

    const imbalanced = buildScreeningDataset("imbalanced");
    const linear = fitLinearRegressionOnBinary(imbalanced);
    expect(linear.predict(120)).toBeGreaterThan(0);

    const model = fitLogisticRegression(imbalanced);
    const sweepRes = computeThresholdSweep(imbalanced, model.predictProb);
    expect(sweepRes.aucRoc).toBeGreaterThan(0.85);
    expect(sweepRes.aucRoc).toBeLessThanOrEqual(1);
    expect(LOGISTIC_QUIZ_QUESTIONS).toHaveLength(5);
    const keys = new Set(LOGISTIC_QUIZ_QUESTIONS.map((q) => q.answer));
    expect(keys.size).toBeGreaterThanOrEqual(3);
    LOGISTIC_QUIZ_QUESTIONS.forEach((q) => {
      expect(q.options).toHaveLength(4);
      expect(q.options.some((o) => o.key === q.answer)).toBe(true);
    });
    const strictlyLongestCorrect = LOGISTIC_QUIZ_QUESTIONS.filter((q) => {
      const ans = q.options.find((o) => o.key === q.answer);
      const maxLen = Math.max(...q.options.map((o) => o.text.length));
      const longestCount = q.options.filter((o) => o.text.length === maxLen).length;
      return Boolean(ans && ans.text.length === maxLen && longestCount === 1);
    }).length;
    expect(strictlyLongestCorrect).toBeLessThanOrEqual(2);
  });

  it("走通第 3 课完整五步课堂（PK → 95%陷阱工作台 → 4页图解 → 双战场/实验室/Python → 小组汇报）", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ml?lesson=logistic-eval"]}>
        <MLLearningPage />
      </MemoryRouter>,
    );

    // Step 1: 核心问题常驻锚定 + 情景引入
    expect(
      await screen.findByText(
        "一个准确率高达 95% 的体检初筛模型，为什么医院依然不敢直接上线？该如何依据漏诊与误报代价定阈值？",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/体检初筛值班挑战：95% 准确率的「废品模型」为什么会漏诊/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /一键对比：全猜健康/ }));
    fireEvent.click(screen.getByRole("button", { name: /进入 ② 小组探究/ }));

    // Step 2: 小组探究（验证 95% 废品陷阱与 0.25 防漏诊）
    expect(screen.getByText(/动态体检初筛工作台/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /全猜健康（95% 废品）/ }));
    expect(screen.getAllByText("95.0%").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("0.0%").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("危险漏诊 FN")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /防漏诊 0.25/ }));
    expect(screen.getAllByText("100.0%").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("零漏诊 FN=0")).toBeInTheDocument();

    // Step 3: 理论讲解（遍历 4 页图解）
    fireEvent.click(screen.getByRole("button", { name: /进入 ③ 理论讲解/ }));
    expect(screen.getByText(/4 页互动图解：从 Sigmoid 曲线到混淆矩阵与代价决策/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /加入 130 分极端离群点/ }));
    fireEvent.click(screen.getByRole("button", { name: /2. 交叉熵重罚自信误判/ }));
    fireEvent.click(screen.getByRole("button", { name: /极度自信误判/ }));
    expect(screen.getAllByText(/4\.605/).length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole("button", { name: /3. 混淆矩阵与 P\/R\/F1/ }));
    fireEvent.click(screen.getByRole("button", { name: /ROC \/ AUC/ }));
    expect(screen.getByText(/全阈值综合排序能力 AUC =/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /4. 代价矩阵定阈值/ }));
    fireEvent.click(screen.getByRole("button", { name: /场景 B：反诈自动封号/ }));

    // Step 4: 试验探究（通关关卡 1 + 关卡 2 + 实验室记台账 + Python 自由场）
    fireEvent.click(screen.getByRole("button", { name: /进入 ④ 试验探究/ }));
    fireEvent.click(screen.getByRole("button", { name: /设为参考参数 \(τ=0.25\)/ }));
    fireEvent.click(screen.getByRole("button", { name: /提交初筛方案验枪/ }));

    fireEvent.click(screen.getByRole("button", { name: /关卡 2 · 反诈自动封号防误杀/ }));
    fireEvent.click(screen.getByRole("button", { name: /设为参考参数 \(τ=0.80\)/ }));
    fireEvent.click(screen.getByRole("button", { name: /提交拦截方案验枪/ }));

    fireEvent.click(screen.getByRole("button", { name: /评估与代价实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /记入评估对照台账/ }));
    expect(screen.getByText(/评估对照台账（1）/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("实验室预警阈值滑块"), {
      target: { value: "0.25" },
    });
    fireEvent.click(screen.getByRole("button", { name: /记入评估对照台账/ }));
    expect(screen.getByText(/评估对照台账（2）/)).toBeInTheDocument();
    expect(screen.getByText(/控制变量对照/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /真 Python 代码接管/ }));
    expect(screen.getByText(/手写 Sigmoid 概率激活函数/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /自由 Python 试验场/ }));
    expect(screen.getByRole("button", { name: /运行我的 Python 实验/ })).toBeInTheDocument();

    // Step 5: 小组汇报 + 动态草稿 + jumpSubTab
    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));
    expect(screen.getAllByText(/零漏诊✓/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/控误报✓/).length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getByDisplayValue(/50% 分界≈/)).toBeInTheDocument();
    expect(screen.getAllByDisplayValue(/【实测数据】/).length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByDisplayValue(/【我们的结论】/).length).toBeGreaterThanOrEqual(3);

    fireEvent.click(screen.getByRole("button", { name: "去编程" }));
    expect(screen.getByRole("button", { name: /运行并验证我的评估代码/ })).toBeInTheDocument();
  });
});
