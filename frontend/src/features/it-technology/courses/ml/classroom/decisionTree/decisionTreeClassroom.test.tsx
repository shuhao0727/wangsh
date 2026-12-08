import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  buildWatermelonDataset,
  calcGini,
  DECISION_TREE_QUIZ_QUESTIONS,
  evaluateClassifier,
  trainDecisionTree,
  trainGradientBoosting,
  trainRandomForest,
} from "./decisionTreeEngine";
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

describe("机器学习第 5 课：决策树与集成学习引擎", () => {
  it("基尼纯度、浅树欠拟合 vs 深树过拟合死背噪点 vs 剪枝恢复、森林/GBDT 反超深树", () => {
    expect(calcGini(10, 0)).toBe(0);
    expect(calcGini(0, 10)).toBe(0);
    expect(calcGini(5, 5)).toBe(0.5);

    const orchard = buildWatermelonDataset("noisy_orchard");
    expect(orchard).toHaveLength(90);

    const shallow = trainDecisionTree(orchard, { maxDepth: 1, minSamplesLeaf: 1 });
    const shallowEv = evaluateClassifier(orchard, shallow.predictProb);
    expect(shallowEv.testAcc).toBeLessThan(80);

    const deep = trainDecisionTree(orchard, { maxDepth: 8, minSamplesLeaf: 1 });
    const deepEv = evaluateClassifier(orchard, deep.predictProb);
    expect(deepEv.trainAcc).toBeGreaterThanOrEqual(95);
    expect(deepEv.overfitGap).toBeGreaterThanOrEqual(10);

    const pruned = trainDecisionTree(orchard, { maxDepth: 3, minSamplesLeaf: 4 });
    const prunedEv = evaluateClassifier(orchard, pruned.predictProb);
    expect(prunedEv.testAcc).toBeGreaterThanOrEqual(86);
    expect(prunedEv.overfitGap).toBeLessThanOrEqual(10);

    const forest = trainRandomForest(orchard, { nTrees: 15, maxDepth: 4, minSamplesLeaf: 3 });
    expect(forest.testAcc).toBeGreaterThanOrEqual(88);
    expect(forest.testAcc - deepEv.testAcc).toBeGreaterThanOrEqual(5);

    const gbdt = trainGradientBoosting(orchard, { nRounds: 10, learningRate: 0.45, maxDepth: 1 });
    expect(gbdt.testAcc).toBeGreaterThanOrEqual(88);
    expect(gbdt.rounds[gbdt.rounds.length - 1]!.avgAbsResidual).toBeLessThan(
      gbdt.rounds[0]!.avgAbsResidual,
    );
    expect(DECISION_TREE_QUIZ_QUESTIONS).toHaveLength(5);
    let strictlyLongestCount = 0;
    DECISION_TREE_QUIZ_QUESTIONS.forEach((question) => {
      expect(question.options.length).toBeGreaterThanOrEqual(4);
      expect(question.options.some((opt) => opt.key === question.answer)).toBe(true);
      const ansText = question.options.find((opt) => opt.key === question.answer)?.text ?? "";
      const maxOtherLen = Math.max(
        ...question.options
          .filter((opt) => opt.key !== question.answer)
          .map((opt) => opt.text.length),
      );
      if (ansText.length > maxOtherLen) strictlyLongestCount += 1;
    });
    expect(strictlyLongestCount).toBeLessThanOrEqual(2);
  });

  it("走通第 5 课完整五步课堂（PK → 瓜园工作台/森林 → 4页图解 → 剪枝/集成双关卡/实验室/Python → 汇报）", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ml?lesson=decision-tree-ensemble"]}>
        <MLLearningPage />
      </MemoryRouter>,
    );

    // Step 1
    expect(
      await screen.findByText(
        "单棵决策树越深越容易死背噪点，把许多棵「各有短板」的树组队成森林或接力提升，为什么反倒能提高泛化能力？",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/挑一颗好西瓜：人机盲测挑瓜/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /进入 ② 小组探究/ }));

    // Step 2
    expect(screen.getByText(/动态瓜园工作台/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /深树过拟合 \(depth=8\)/ }));
    fireEvent.click(screen.getByRole("button", { name: /随机森林救场 \(15 棵树\)/ }));
    expect(screen.getByText(/森林集体投票现场/)).toBeInTheDocument();

    // Step 3: 4 互动图解
    fireEvent.click(screen.getByRole("button", { name: /进入 ③ 理论讲解/ }));
    expect(screen.getByText(/4 页互动图解：基尼切分/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /一键跳至最优切点/ }));

    fireEvent.click(screen.getByRole("button", { name: /2. 浅树欠拟合 vs 深树过拟合与剪枝/ }));
    fireEvent.click(screen.getByRole("button", { name: /一键剪枝/ }));

    fireEvent.click(screen.getByRole("button", { name: /3. 随机森林 Bagging：臭皮匠投票/ }));
    expect(screen.getByText(/森林集体投票现场/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /4. 梯度提升 Boosting：错题本残差接力/ }));
    fireEvent.click(screen.getByRole("button", { name: /单步接力/ }));

    // Step 4: 关卡 1 + 关卡 2 + 实验室 + Python
    fireEvent.click(screen.getByRole("button", { name: /进入 ④ 试验探究/ }));
    fireEvent.click(screen.getByRole("button", { name: /设为参考剪枝 \(depth=3, leaf=4\)/ }));
    fireEvent.click(screen.getByRole("button", { name: /提交剪枝方案验枪/ }));

    fireEvent.click(screen.getByRole("button", { name: /关卡 2 · 集成逆转/ }));
    fireEvent.click(screen.getByRole("button", { name: /设为参考集成方案/ }));
    fireEvent.click(screen.getByRole("button", { name: /提交集成方案验枪/ }));

    fireEvent.click(screen.getByRole("button", { name: /单树 \/ 森林 \/ 接力实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /记入挑瓜对照台账/ }));
    expect(screen.getByText(/挑瓜对照台账（1）/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "随机森林" }));
    fireEvent.click(screen.getByRole("button", { name: /记入挑瓜对照台账/ }));
    expect(screen.getByLabelText("基准实验 A")).toBeInTheDocument();
    expect(screen.getByLabelText("对比实验 B")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /真 Python 代码接管/ }));
    expect(screen.getByText(/手写基尼不纯度 calc_gini/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /自由 Python 试验场/ }));
    expect(screen.getByRole("button", { name: /运行我的 Python 实验/ })).toBeInTheDocument();

    // Step 5: 小组汇报 + 回填实测数据框架 + 子页跳转
    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));
    expect(screen.getByText(/剪枝防过拟合✓/)).toBeInTheDocument();
    expect(screen.getByText(/集成逆转✓/)).toBeInTheDocument();
    expect(screen.getByText(/当堂微检验（5 题/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getAllByDisplayValue(/【实测数据】/).length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByDisplayValue(/【我们的结论】：/).length).toBeGreaterThanOrEqual(3);

    fireEvent.click(screen.getByRole("button", { name: "去编程" }));
    expect(screen.getByRole("button", { name: /自由 Python 试验场/ })).toBeInTheDocument();
  });

  it("KaTeX 公式无错渲染、按需提示弹卡可展开、无残留离线术语且 Step 5 完成按钮默认可点", async () => {
    localStorage.clear();
    const { container } = render(
      <MemoryRouter initialEntries={["/it-technology/ml?lesson=decision-tree-ensemble"]}>
        <MLLearningPage />
      </MemoryRouter>,
    );

    // Step 3: 验证 4 页公式与独立弹卡
    fireEvent.click(await screen.findByRole("button", { name: /进入 ② 小组探究/ }));
    fireEvent.click(screen.getByRole("button", { name: /进入 ③ 理论讲解/ }));

    expect(container.querySelectorAll(".katex").length).toBeGreaterThan(0);
    expect(container.querySelectorAll(".katex-error")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /信息熵 vs 基尼直觉/ }));
    expect(screen.getByRole("dialog", { name: /信息熵与基尼不纯度怎么选/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /2. 浅树欠拟合 vs 深树过拟合与剪枝/ }));
    expect(container.querySelectorAll(".katex-error")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /剪枝防过拟合速查/ }));
    expect(screen.getByRole("dialog", { name: /预剪枝双阀门/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /3. 随机森林 Bagging：臭皮匠投票/ }));
    expect(container.querySelectorAll(".katex-error")).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: /4. 梯度提升 Boosting：错题本残差接力/ }));
    expect(container.querySelectorAll(".katex-error")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /Bagging vs Boosting 区别/ }));
    expect(screen.getByRole("dialog", { name: /随机森林与梯度提升核心对比/ })).toBeInTheDocument();

    // Step 4: 验证「浏览器 Python」与「调参观察指南」弹卡
    fireEvent.click(screen.getByRole("button", { name: /进入 ④ 试验探究/ }));
    expect(screen.getByText(/浏览器 Python 接管/)).toBeInTheDocument();
    expect(screen.queryByText(/离线 Python/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /调参观察指南/ }));
    expect(screen.getByRole("dialog", { name: /双关卡与对照实验室操作提示/ })).toBeInTheDocument();

    // Step 5: 验证完成按钮默认可点
    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));
    const finishBtn = screen.getByRole("button", { name: /完成本课并同步进度/ });
    expect(finishBtn).toBeEnabled();
  });
});
