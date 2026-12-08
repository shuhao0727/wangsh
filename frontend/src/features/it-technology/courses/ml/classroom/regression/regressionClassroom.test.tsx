import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  buildCanteenDataset,
  computeOlsLine,
  evaluateExtrapolationWarning,
  fitPolynomialRidge,
  REGRESSION_QUIZ_QUESTIONS,
  runGradientDescent,
} from "./regressionEngine";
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

describe("机器学习第 2 课：回归与梯度下降引擎与五步课堂", () => {
  it("梯度下降学习率对比：合适学习率丝滑收敛至 OLS 附近，过大学习率发散炸飞", () => {
    const train = buildCanteenDataset("standard").filter((p) => p.split === "train");
    const ols = computeOlsLine(train);

    const smooth = runGradientDescent({ points: train, lr: 0.3, steps: 50 });
    const slow = runGradientDescent({ points: train, lr: 0.005, steps: 20 });
    const boom = runGradientDescent({ points: train, lr: 2.2, steps: 25 });

    expect(smooth.exploded).toBe(false);
    expect(smooth.converged).toBe(true);
    expect(smooth.finalMse).toBeLessThan(ols.mse + 0.5);
    expect(slow.finalMse).toBeGreaterThan(smooth.finalMse * 5);
    expect(boom.exploded).toBe(true);
  });

  it("高次多项式过拟合 vs L2 正则化压平 vs 合理复杂度（2 次曲线）与外推警示", () => {
    const curved = buildCanteenDataset("curved");
    const overfit = fitPolynomialRidge(curved, 9, 0);
    const regularized = fitPolynomialRidge(curved, 9, 0.4);
    const quadratic = fitPolynomialRidge(curved, 2, 0);

    expect(overfit.trainMse).toBeLessThan(regularized.trainMse + 0.5);
    expect(overfit.testMse).toBeGreaterThan(3);
    expect(regularized.testMse).toBeLessThan(2.2);
    expect(quadratic.testMse).toBeLessThan(0.2);

    // 9 次无约束：近端 65 人与远端 85 人均荒谬外推
    expect(evaluateExtrapolationWarning(overfit.predict, 65).absurd).toBe(true);
    expect(evaluateExtrapolationWarning(overfit.predict, 85).absurd).toBe(true);
    // 9 次 + L2 (λ=0.4)：近端 65 人稳住，但远端 85 人仍触发高次外推警示
    expect(evaluateExtrapolationWarning(regularized.predict, 65).absurd).toBe(false);
    expect(evaluateExtrapolationWarning(regularized.predict, 85).absurd).toBe(true);
    // 2 次平滑曲线：合理复杂度下 85 人仍在合理解释区间内
    expect(evaluateExtrapolationWarning(quadratic.predict, 85).absurd).toBe(false);
    expect(REGRESSION_QUIZ_QUESTIONS).toHaveLength(5);
    const keys = new Set(REGRESSION_QUIZ_QUESTIONS.map((q) => q.answer));
    expect(keys.size).toBeGreaterThanOrEqual(3);
    REGRESSION_QUIZ_QUESTIONS.forEach((q) => {
      expect(q.options).toHaveLength(4);
      expect(q.options.some((o) => o.key === q.answer)).toBe(true);
    });
    const strictlyLongestCorrect = REGRESSION_QUIZ_QUESTIONS.filter((q) => {
      const ans = q.options.find((o) => o.key === q.answer);
      const maxLen = Math.max(...q.options.map((o) => o.text.length));
      const longestCount = q.options.filter((o) => o.text.length === maxLen).length;
      return Boolean(ans && ans.text.length === maxLen && longestCount === 1);
    }).length;
    expect(strictlyLongestCorrect).toBeLessThanOrEqual(2);
  });

  it("走通第 2 课完整五步课堂（PK → 动态食堂 → 理论 → 驯服 LR / 压平过拟合 / 实验室 / Python → 汇报）", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ml?lesson=regression-gd"]}>
        <MLLearningPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(
        "预测食堂排队时间时，模型怎样靠「误差正方形」一步步找准最佳拟合线？为什么盲目升阶反而会预测失真？",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/中午食堂还要排几分钟？人机直觉预测 PK/)).toBeInTheDocument();

    // Step 1 -> Step 2 (Error Squares + Outlier cleanup)
    fireEvent.click(screen.getByRole("button", { name: /进入 ② 小组探究/ }));
    expect(screen.getByText(/动态食堂工作台/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /隐藏红色误差正方形/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /打包大户离群点/ }));
    fireEvent.click(screen.getByRole("button", { name: /一键踢走 2 个打包大户/ }));

    // Step 2 -> Step 3 (MSE squares -> Tangent Stepper -> 3-Car LR Race -> Extrapolation Trap)
    fireEvent.click(screen.getByRole("button", { name: /进入 ③ 理论讲解/ }));
    expect(screen.getByText(/4 页互动图解：损失函数/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /2. 梯度下山/ }));
    fireEvent.click(screen.getByRole("button", { name: /单步下山/ }));
    fireEvent.click(screen.getByRole("button", { name: /3. 学习率三副面孔/ }));
    expect(screen.getByText(/三车同屏竞速/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /4. 过拟合与 L2/ }));
    expect(screen.getByText(/65 \/ 85 人外推测试/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /2 次平滑曲线/ }));
    fireEvent.click(screen.getByRole("button", { name: /进入 ④ 试验探究/ }));

    // Level 1: tame LR + dynamic alert status
    expect(screen.getByText(/警报：当前 LR=2.2 让梯度下降发散炸飞/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "设为 LR=0.3" }));
    fireEvent.click(screen.getByRole("button", { name: /运行梯度下降验枪/ }));
    expect(screen.queryByText(/让梯度下降发散炸飞/)).not.toBeInTheDocument();
    expect(screen.getByText(/已达标：当前 LR=0.3 稳步收敛至碗底/)).toBeInTheDocument();

    // Level 2: apply L2 & verify
    fireEvent.click(screen.getByRole("button", { name: /关卡 2/ }));
    fireEvent.click(screen.getByRole("button", { name: /一键套上 L2 紧箍咒/ }));
    fireEvent.click(screen.getByRole("button", { name: /压平过拟合验枪/ }));

    // Lab log + 控制变量对照
    fireEvent.click(screen.getByRole("button", { name: /双误差回归实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /记入回归对照台账/ }));
    expect(screen.getByText(/实验对照台账（1）/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("实验室多项式次数滑块"), {
      target: { value: "9" },
    });
    fireEvent.click(screen.getByRole("button", { name: /记入回归对照台账/ }));
    expect(screen.getByText(/实验对照台账（2）/)).toBeInTheDocument();
    expect(screen.getByText(/控制变量对照/)).toBeInTheDocument();

    // Python arena + Sandbox
    fireEvent.click(screen.getByRole("button", { name: /真 Python 代码接管/ }));
    fireEvent.click(screen.getByRole("button", { name: /自由 Python 试验场/ }));
    expect(screen.getByRole("button", { name: /运行我的 Python 实验/ })).toBeInTheDocument();

    // Step 5 Report + 回填实测数据框架 + jumpSubTab
    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));
    expect(screen.getByText(/驯LR✓/)).toBeInTheDocument();
    expect(screen.getByText(/压过拟合✓/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getAllByDisplayValue(/【实测数据】/).length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByDisplayValue(/【我们的结论】/).length).toBeGreaterThanOrEqual(3);

    fireEvent.click(screen.getByRole("button", { name: "去编程" }));
    expect(screen.getByRole("button", { name: /运行并验证我的回归代码/ })).toBeInTheDocument();
  });
});
