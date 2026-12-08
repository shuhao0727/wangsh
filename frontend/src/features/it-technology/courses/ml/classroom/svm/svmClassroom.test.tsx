/**
 * 第 6 课《支持向量机（SVM）：最宽安全隔离带 & 1 行破同心圆》单元测试与五步课堂流程冒烟测试
 */

import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import LearningPage from "../../LearningPage";
import {
  buildSvmDataset,
  computeCSweep,
  computeKernelTrickComparison,
  computeRbfGrid,
  evaluateCandidateLine,
  lineFromAngleOffset,
  SVM_CANDIDATE_LINES,
  SVM_QUIZ_QUESTIONS,
  trainSvm,
  transformSvmScale,
} from "./svmEngine";

beforeAll(() => {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

describe("第 6 课 svmEngine 核心求解与教学规律", () => {
  it("手调直线 PK 与三条候选直线：最大间隔中线在漂移测试集上泛化最好", () => {
    const points = buildSvmDataset("linear_gap");
    const evaluations = SVM_CANDIDATE_LINES.map((line) =>
      evaluateCandidateLine(points, line.w1, line.w2, line.b),
    );
    expect(evaluations).toHaveLength(3);

    const [lineA, lineB, lineC] = evaluations;
    expect(lineA.trainAcc).toBe(100);
    expect(lineB.trainAcc).toBe(100);
    expect(lineC.trainAcc).toBe(100);
    expect(lineB.minDistance).toBeGreaterThan(lineA.minDistance);
    expect(lineB.minDistance).toBeGreaterThan(lineC.minDistance);
    expect(lineB.testAcc).toBe(100);

    // 验证手调角度/偏移接口：45° 与 0 偏置等价于最大间隔中线，偏斜时安全带缩水
    const optLine = lineFromAngleOffset(45, 0);
    const optEval = evaluateCandidateLine(points, optLine.w1, optLine.w2, optLine.b);
    expect(optEval.trainAcc).toBe(100);
    expect(optEval.testAcc).toBe(100);
    expect(optEval.corridorWidth).toBeCloseTo(lineB.corridorWidth, 2);

    const tilted = lineFromAngleOffset(20, -0.3);
    const tiltedEval = evaluateCandidateLine(points, tilted.w1, tilted.w2, tilted.b);
    expect(tiltedEval.corridorWidth).toBeLessThan(optEval.corridorWidth);
  });

  it("支持向量不变性与 α 稀疏性：删除全部非支持向量后边界完全等价", () => {
    const points = buildSvmDataset("linear_gap");
    const fullModel = trainSvm(points, { kernel: "linear", C: 10 });
    const filteredPoints = points.filter(
      (pt) => pt.split === "test" || fullModel.supportVectorIds.includes(pt.id),
    );
    const svOnlyModel = trainSvm(filteredPoints, { kernel: "linear", C: 10 });

    const fullTrain = points.filter((pt) => pt.split === "train");
    const nonSvTrain = fullTrain.filter((pt) => !fullModel.supportVectorIds.includes(pt.id));
    expect(nonSvTrain.length).toBeGreaterThan(20);
    nonSvTrain.forEach((pt) => {
      expect(fullModel.alphas[pt.id]).toBe(0);
    });
    fullModel.supportVectorIds.forEach((svId) => {
      expect(fullModel.alphas[svId]).toBeGreaterThan(0);
    });

    expect(fullModel.marginWidth).toBeCloseTo(svOnlyModel.marginWidth, 2);
    expect(fullModel.w?.[0] ?? 0).toBeCloseTo(svOnlyModel.w?.[0] ?? 0, 2);
    expect(fullModel.w?.[1] ?? 0).toBeCloseTo(svOnlyModel.w?.[1] ?? 0, 2);
    expect(svOnlyModel.testAcc).toBe(fullModel.testAcc);
  });

  it("软间隔惩罚 C 与合页损失目标天平：C=0.2 宽马路与目标项权衡优于 C=50", () => {
    const points = buildSvmDataset("soft_outlier");
    const wide = trainSvm(points, { kernel: "linear", C: 0.2 });
    const narrow = trainSvm(points, { kernel: "linear", C: 50 });
    const sweep = computeCSweep(points);

    expect(wide.marginWidth).toBeGreaterThan(narrow.marginWidth);
    expect(wide.testAcc).toBeGreaterThan(narrow.testAcc);
    expect(wide.objective.halfWSq).toBeLessThan(narrow.objective.halfWSq);
    expect(wide.objective.cSumSlack).toBeLessThan(narrow.objective.cSumSlack);
    expect(wide.objective.slackCount).toBeGreaterThan(0);
    expect(narrow.objective.total).toBeCloseTo(
      narrow.objective.halfWSq + narrow.objective.cSumSlack,
      1,
    );

    // 验证 Hinge Loss 诊断三分区精确一致
    const diags = Object.values(wide.pointDiagnostics);
    expect(diags.length).toBe(wide.trainCount);
    diags.forEach((d) => {
      const expectedHinge = Math.max(0, 1 - d.functionalMargin);
      expect(d.hingeLoss).toBeCloseTo(expectedHinge, 3);
      if (d.functionalMargin >= 1 - 1e-3) expect(d.zone).toBe("safe");
      else if (d.functionalMargin >= 0) expect(d.zone).toBe("margin");
      else expect(d.zone).toBe("misclassified");
    });

    expect(sweep.some((row) => row.C === 0.2)).toBe(true);
    expect(sweep.some((row) => row.C === 50)).toBe(true);
  });

  it("同心圆 2D 线性失败，1 行 x²+y² 升维与 RBF 核瞬间可分", () => {
    const rings = buildSvmDataset("concentric_rings");
    const linearModel = trainSvm(rings, { kernel: "linear", C: 5 });
    const liftModel = trainSvm(rings, { kernel: "lift_r2", C: 5 });
    const rbfModel = trainSvm(rings, { kernel: "rbf", C: 5, gamma: 2.5 });

    expect(linearModel.trainAcc).toBeLessThanOrEqual(65);
    expect(linearModel.marginWidth).toBe(0);
    expect(liftModel.trainAcc).toBeGreaterThanOrEqual(95);
    expect(liftModel.testAcc).toBeGreaterThanOrEqual(95);
    expect(rbfModel.trainAcc).toBeGreaterThanOrEqual(95);
    expect(rbfModel.testAcc).toBeGreaterThanOrEqual(95);
  });

  it("量纲 ×10 炸弹会破坏 RBF 与线性边界，Min-Max 标准化后恢复", () => {
    const rings = buildSvmDataset("concentric_rings");
    const bombed = transformSvmScale(rings, { scaleX: 10, normalize: "none" });
    const fixed = transformSvmScale(rings, { scaleX: 10, normalize: "minmax" });

    const bombRbf = trainSvm(bombed.points, { kernel: "rbf", C: 1, gamma: 2.5 });
    const fixRbf = trainSvm(fixed.points, { kernel: "rbf", C: 1, gamma: 2.5 });
    expect(bombed.xDomain[1]).toBeGreaterThan(10);
    expect(bombRbf.testAcc).toBeLessThan(95);
    expect(bombRbf.svCount).toBeGreaterThan(fixRbf.svCount);
    expect(fixRbf.testAcc).toBe(100);

    const lg = buildSvmDataset("linear_gap");
    const lgBomb = transformSvmScale(lg, { scaleX: 10, normalize: "none" });
    const lgFixed = transformSvmScale(lg, { scaleX: 10, normalize: "minmax" });
    expect(trainSvm(lgBomb.points, { kernel: "linear", C: 0.2 }).testAcc).toBeLessThan(100);
    expect(trainSvm(lgFixed.points, { kernel: "linear", C: 0.2 }).testAcc).toBe(100);
  });

  it("显式高维映射 φ(x)·φ(z) 与核技巧 K(x,z) 数值严格相等", () => {
    const cmp = computeKernelTrickComparison([0.2, 0.1], [0.75, 0.35], 2.5);
    expect(cmp.poly2.diff).toBeLessThan(1e-6);
    expect(cmp.liftR2.diff).toBeLessThan(1e-6);
    expect(cmp.rbf.kernelValue).toBeGreaterThan(0);
    expect(cmp.rbf.kernelValue).toBeLessThan(1);
  });

  it("4×4 (C, γ) 超参数网格完整覆盖欠拟合、黄金泛化与孤岛过拟合三区", () => {
    const rings = buildSvmDataset("concentric_rings");
    const grid = computeRbfGrid(rings);
    expect(grid).toHaveLength(16);
    expect(grid.some((c) => c.regime === "underfit")).toBe(true);
    expect(grid.some((c) => c.regime === "golden")).toBe(true);
    expect(grid.some((c) => c.regime === "overfit")).toBe(true);
  });

  it("随堂微检验包含 5 道完整单选题", () => {
    expect(SVM_QUIZ_QUESTIONS).toHaveLength(5);
    let strictlyLongestCount = 0;
    SVM_QUIZ_QUESTIONS.forEach((question) => {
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
});

describe("第 6 课五步动态课堂完整交互流", () => {
  it("通过 /it-technology/ml?lesson=svm 加载并走完 ①→②→③→④→⑤ 全流程", async () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/it-technology/ml?lesson=svm"]}>
        <LearningPage />
      </MemoryRouter>,
    );

    // Step 1: 交互手调分界线 vs SVM 最大间隔 PK
    expect(
      await screen.findByText(
        "同样能把两类样本分开的无数条直线中，为什么 SVM 偏要找最宽的隔离带？面对线性切不开的同心圆，它靠什么破局？",
        undefined,
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/最宽安全隔离带挑战：3 条 100% 全对的直线/)).toBeInTheDocument();
    const angleSlider = screen.getByLabelText("手调分界线角度");
    const offsetSlider = screen.getByLabelText("手调分界线截距");
    fireEvent.change(angleSlider, { target: { value: "45" } });
    fireEvent.change(offsetSlider, { target: { value: "0" } });
    expect(screen.getByText(/自绘直线 \(45°, b=0\.00\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /释放 20 个漂移测试点验阵/ }));
    fireEvent.click(screen.getByRole("button", { name: /进入 ② 小组探究/ }));

    // Step 2: 小组探究（红竖线松弛变量 + 目标天平 + 量纲 ×10 炸弹与修复）
    expect(screen.getByText(/动态隔离带工作台/)).toBeInTheDocument();
    expect(screen.getByText(/目标函数拔河天平：min ½\|\|w\|\|² \+ C·Σξ_i/)).toBeInTheDocument();
    expect(container.querySelectorAll("[data-slack-id]").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "宽马路 C=0.2" }));
    fireEvent.click(screen.getByRole("button", { name: "窄马路 C=50" }));
    fireEvent.click(screen.getByRole("button", { name: /特征量纲 ×10 炸弹/ }));
    expect(screen.getByText(/量纲 ×10 翻车实况/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /一键特征标准化修复/ }));
    expect(screen.getByText(/标准化已修复/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "同心圆 2D 失败" }));
    fireEvent.click(screen.getByRole("button", { name: "1 行 x²+y² 升维破局" }));
    fireEvent.click(screen.getByRole("button", { name: /进入 ③ 理论讲解/ }));

    // Step 3: 4 页深化互动图解
    expect(screen.getByText(/4 页互动图解：支持向量/)).toBeInTheDocument();
    expect(screen.getByText(/拉格朗日乘子 α_i 稀疏柱状图/)).toBeInTheDocument();
    expect(screen.getByText(/非零 4\/36/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /一键删光所有内部普通点/ }));
    expect(screen.getByText(/非零 4\/4/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /2\. 软间隔 C：宽马路 vs 窄马路/ }));
    expect(screen.getByText(/合页损失曲线 Hinge Loss/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "C=0.2" }));

    fireEvent.click(screen.getByRole("button", { name: /3\. 1 行升维破同心圆/ }));
    expect(screen.getByText(/显式升维 φ\(x\)·φ\(z\) vs 核技巧 K\(x, z\) 数值对照台/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "一对内圈绿点" }));
    fireEvent.click(screen.getByRole("button", { name: /一键 2D→3D 升维起飞/ }));

    fireEvent.click(screen.getByRole("button", { name: /4\. 核技巧与 RBF 带宽 γ/ }));
    expect(screen.getByText(/4×4 超参数 \(C, γ\) 网格热力图/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "网格 C=50 γ=55" }));
    fireEvent.click(screen.getByRole("button", { name: "RBF 高斯核" }));
    fireEvent.click(screen.getByRole("button", { name: "γ=25 (孤岛过拟合)" }));
    fireEvent.click(screen.getByRole("button", { name: /进入 ④ 试验探究/ }));

    // Step 4: 两道挑战关卡（含松弛点数与 SV 占比）+ 对照实验台账 + 新 3 关 Python 试验场
    expect(screen.getByText(/越界松弛点数/)).toBeInTheDocument();
    expect(screen.getByText(/支持向量占比/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "设为宽马路参考 (C=0.2)" }));
    fireEvent.click(screen.getByRole("button", { name: /提交软间隔方案验枪/ }));

    fireEvent.click(screen.getByRole("button", { name: /关卡 2 · 维度突破/ }));
    fireEvent.click(screen.getByRole("button", { name: "一键启用 x²+y² 升维" }));
    fireEvent.click(screen.getByRole("button", { name: /提交升维方案验枪/ }));

    fireEvent.click(screen.getByRole("button", { name: /SVM 核与参数实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /记入 SVM 对照台账/ }));
    expect(screen.getByText(/SVM 对照台账（1）/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "RBF 核" }));
    fireEvent.click(screen.getByRole("button", { name: /记入 SVM 对照台账/ }));
    expect(screen.getByLabelText("基准实验 A")).toBeInTheDocument();
    expect(screen.getByLabelText("对比实验 B")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /真 Python 代码接管/ }));
    expect(screen.getByText(/手写合页损失 hinge_loss/)).toBeInTheDocument();
    expect(screen.getByText(/实现 RBF 高斯核相似度 rbf_kernel/)).toBeInTheDocument();
    expect(screen.getByText(/用 x²\+y² 升维实现同心圆分类/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /自由 Python 试验场/ }));
    expect(screen.getByRole("button", { name: /运行我的 Python 实验/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));

    // Step 5: 总结汇报与微检验 + 回填实测数据框架 + 子页跳转
    expect(screen.getByText(/追平最大间隔✓/)).toBeInTheDocument();
    expect(screen.getByText(/软间隔控宽✓/)).toBeInTheDocument();
    expect(screen.getByText(/升维破圆✓/)).toBeInTheDocument();
    expect(screen.getByText(/当堂微检验（5 题/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getAllByDisplayValue(/【实测数据】/).length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByDisplayValue(/【我们的结论】：/).length).toBeGreaterThanOrEqual(3);

    fireEvent.click(screen.getByRole("button", { name: "去编程" }));
    expect(screen.getByRole("button", { name: /自由 Python 试验场/ })).toBeInTheDocument();
  }, 30000);
});
