/**
 * 第 8 课《PCA 主成分降维：最佳拍照角度：6 维班级数据画进 2D》单元测试与五步课堂流程冒烟测试
 */

import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import MLLearningPage from "../../LearningPage";
import { BUILTIN_CLASS_SAMPLES } from "../knnData";
import { PcaLesson } from "./PcaLesson";
import {
  analyzeClass6dPca,
  buildConcentricRings2dDataset,
  buildIntro2dDataset,
  fitPca,
  PCA_QUIZ_QUESTIONS,
  projectAtAngle,
  reconstructFromPca,
} from "./pcaEngine";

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

beforeAll(() => {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

describe("第 8 课 pcaEngine 核心数学与教学规律", () => {
  it("2D 旋转投影严格满足勾股能量守恒 projectedVar + orthoError === totalVar", () => {
    const intro = buildIntro2dDataset();
    expect(intro.points.length).toBe(20);
    expect(intro.optimalRetainedPct).toBeGreaterThanOrEqual(92);
    expect(intro.worstRetainedPct).toBeLessThan(5);

    for (const deg of [0, 25, intro.optimalThetaDeg, 90, intro.worstThetaDeg, 160]) {
      const proj = projectAtAngle(intro.points, deg);
      expect(proj.projectedVar + proj.orthoError).toBeCloseTo(proj.totalVar, 8);
      expect(proj.retainedPct + proj.errorPct).toBeCloseTo(100, 6);
    }

    const bestProj = projectAtAngle(intro.points, intro.optimalThetaDeg);
    const worstProj = projectAtAngle(intro.points, intro.worstThetaDeg);
    const gapBest = Math.abs(
      bestProj.points.find((p) => p.id === "T-A")!.t -
        bestProj.points.find((p) => p.id === "T-B")!.t,
    );
    const gapWorst = Math.abs(
      worstProj.points.find((p) => p.id === "T-A")!.t -
        worstProj.points.find((p) => p.id === "T-B")!.t,
    );
    expect(gapBest).toBeGreaterThan(50);
    expect(gapWorst).toBeLessThan(1);
  });

  it("Jacobi 特征分解正交性、6 维班级 PCA 与硬选前 2 维对比、异常生影响及 k=1..6 重建误差单调递减", () => {
    const resAll = analyzeClass6dPca(BUILTIN_CLASS_SAMPLES, {
      scaleBomb: false,
      standardized: true,
      excludeOutliers: false,
    });
    expect(resAll.students).toHaveLength(32);
    expect(resAll.rawFirst2RetainedPct).toBeCloseTo(33.33, 1);
    expect(resAll.pc2RetainedPct).toBeGreaterThan(64);
    expect(resAll.pc3RetainedPct).toBeGreaterThanOrEqual(85);

    // 验证主成分特征向量正交归一
    const comps = resAll.model.components;
    for (let i = 0; i < comps.length; i += 1) {
      for (let j = i; j < comps.length; j += 1) {
        const dot = comps[i].reduce((acc, v, k) => acc + v * comps[j][k], 0);
        expect(dot).toBeCloseTo(i === j ? 1 : 0, 6);
      }
    }

    // 验证 6×6 相关系数矩阵揭示高相关特征对
    const corr = resAll.model.correlationMatrix;
    expect(corr[0][4]).toBeGreaterThan(0.9); // 球类对抗 × 团队配合
    expect(corr[2][5]).toBeGreaterThan(0.75); // 耐力 × 日常活动

    // 重建曲线单调递减，k=6 误差归零
    const curve = resAll.model.reconstructionCurve;
    expect(curve).toHaveLength(6);
    for (let i = 1; i < curve.length; i += 1) {
      expect(curve[i].lossVariance).toBeLessThanOrEqual(curve[i - 1].lossVariance + 1e-9);
    }
    expect(curve[5].lossPct).toBeCloseTo(0, 6);

    // 剔除 3 名异常生后 2D 与 3D 方差保留率显著提高
    const resClean = analyzeClass6dPca(BUILTIN_CLASS_SAMPLES, {
      scaleBomb: false,
      standardized: true,
      excludeOutliers: true,
    });
    expect(resClean.students).toHaveLength(29);
    expect(resClean.pc2RetainedPct).toBeGreaterThan(resAll.pc2RetainedPct);
    expect(resClean.pc3RetainedPct).toBeGreaterThan(93);

    // 幂迭代收敛逼近 PC1
    const lastStep = resAll.powerIterationSteps[resAll.powerIterationSteps.length - 1];
    expect(lastStep.cosineSimilarityToPc1).toBeGreaterThan(0.99);
  });

  it("×60 分钟量纲炸弹绑架未标准化 PC1，Z-Score 标准化严格尺度不变", () => {
    const cleanStd = analyzeClass6dPca(BUILTIN_CLASS_SAMPLES, {
      scaleBomb: false,
      standardized: true,
      excludeOutliers: false,
    });
    const bombRaw = analyzeClass6dPca(BUILTIN_CLASS_SAMPLES, {
      scaleBomb: true,
      standardized: false,
      excludeOutliers: false,
    });
    const bombStd = analyzeClass6dPca(BUILTIN_CLASS_SAMPLES, {
      scaleBomb: true,
      standardized: true,
      excludeOutliers: false,
    });

    // 未标准化时 PC1 虚占 99%+ 且球类对抗被忽视
    expect(bombRaw.model.explainedVarianceRatio[0] * 100).toBeGreaterThan(99);
    const r2AtK1 = reconstructFromPca(bombRaw.model, 1).perFeatureR2;
    expect(r2AtK1[0]).toBeLessThan(2);
    expect(r2AtK1[5]).toBeGreaterThan(99);

    // Z-Score 后恢复严格尺度不变性，且 k=3 >= 85%
    expect(bombStd.pc2RetainedPct).toBeCloseTo(cleanStd.pc2RetainedPct, 6);
    expect(bombStd.pc3RetainedPct).toBeGreaterThanOrEqual(85);
  });

  it("同心圆非线性反例证明线性 PCA 无法线性分离弯曲/径向流形", () => {
    const rings = buildConcentricRings2dDataset();
    expect(rings.points.length).toBe(40);
    expect(rings.pca.explainedVarianceRatio[0]).toBeCloseTo(0.5, 1);
    expect(rings.linearSeparationAtPc1Pct).toBeLessThan(70);

    // 空矩阵边界保护
    const emptyPca = fitPca([]);
    expect(emptyPca.nSamples).toBe(0);
  });

  it("随堂微检验包含 5 道完整单选题且不存在最长选项偏好", () => {
    expect(PCA_QUIZ_QUESTIONS).toHaveLength(5);
    let strictlyLongestCount = 0;
    PCA_QUIZ_QUESTIONS.forEach((q) => {
      expect(q.options.length).toBeGreaterThanOrEqual(4);
      expect(q.options.some((opt) => opt.key === q.answer)).toBe(true);
      const maxLen = Math.max(...q.options.map((opt) => opt.text.length));
      const longestOptions = q.options.filter((opt) => opt.text.length === maxLen);
      if (longestOptions.length === 1 && longestOptions[0].key === q.answer) {
        strictlyLongestCount += 1;
      }
    });
    expect(strictlyLongestCount).toBeLessThanOrEqual(2);
  });
});

describe("第 8 课五步动态课堂完整交互流", () => {
  it("直接渲染 PcaLesson 并走通 ①→②→③→④→⑤ 全流程", () => {
    localStorage.clear();
    const onMarkComplete = vi.fn();

    render(<PcaLesson completed={false} onMarkComplete={onMarkComplete} />);

    // Step 1: 核心问题常驻锚定 + 最佳拍照角度挑战（验证整洁 0..100 刻度与 A↔B 间距）
    expect(
      screen.getByText(
        "把 6 维班级运动档案压进一张 2D 图时，怎样挑投影视角才能保留最多信息？为什么一个单位放大 60 倍就能绑架整张主成分图？",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/最佳拍照角度挑战/)).toBeInTheDocument();
    expect(screen.queryByText("-36")).not.toBeInTheDocument();
    expect(screen.getAllByText("100").length).toBeGreaterThanOrEqual(1);
    fireEvent.change(screen.getByLabelText("最佳拍照角度滑块"), { target: { value: "41" } });
    fireEvent.click(screen.getByRole("button", { name: /PCA 最优 PC1/ }));
    expect(screen.getByText(/A ↔ B 间距/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /顺着点群分布拉得最长的斜主轴/ }));
    fireEvent.click(screen.getByRole("button", { name: /进入 ② 小组探究/ }));

    // Step 2: 6 维班级运动档案 2D 降维工作台（验证默认预选 04号 与独立开关状态）
    expect(screen.getByText(/6 维班级运动档案 2D 降维工作台/)).toBeInTheDocument();
    expect(screen.getByText(/04号 · 球类对抗/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "硬选前2维(丢信息)" }));
    fireEvent.click(screen.getByRole("button", { name: "PCA全班2D星图" }));
    fireEvent.click(screen.getByRole("button", { name: /叠加6维载荷箭头\(Biplot\)/ }));
    expect(screen.getByRole("button", { name: /叠加6维载荷箭头\(Biplot\)/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "PCA全班2D星图" }).className).toContain(
      "ws-color-primary-soft",
    );
    fireEvent.click(screen.getByRole("button", { name: "分钟单位×60量纲翻车" }));
    fireEvent.click(screen.getByRole("button", { name: "Z-Score标准化修复" }));
    fireEvent.click(screen.getByRole("button", { name: "PCA全班2D星图" }));
    fireEvent.click(screen.getByRole("button", { name: /剔除3名异常问卷生/ }));
    expect(screen.getByText(/65.5% → 70.6%/)).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/记录你们对比/), {
      target: { value: "Z-Score 消除了 ×60 绑架，PCA 星图比硬选前 2 维清晰很多。" },
    });
    fireEvent.click(screen.getByRole("button", { name: /进入 ③ 理论讲解/ }));

    // Step 3: 4 页互动图解
    expect(screen.getByText(/4 页互动图解：能量守恒/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /单步旋转寻优/ }));

    fireEvent.click(screen.getByRole("button", { name: /2\. 相关性热力图与幂迭代/ }));
    fireEvent.click(screen.getByRole("button", { name: /单步迭代/ }));

    fireEvent.click(screen.getByRole("button", { name: /3\. 碎石图与 k 维重建损失/ }));
    fireEvent.click(screen.getByRole("button", { name: /k = 3/ }));

    fireEvent.click(screen.getByRole("button", { name: /4\. Z-Score · Biplot · 同心圆/ }));
    expect(screen.getByText(/非线性同心圆反例/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /进入 ④ 试验探究/ }));

    // Step 4: 闯关双关卡 + PCA 对照实验台 + Python 试验场
    fireEvent.click(screen.getByRole("button", { name: /设为参考最优角/ }));
    fireEvent.click(screen.getByRole("button", { name: /提交视角方案验枪/ }));

    fireEvent.click(screen.getByRole("button", { name: /关卡 2 · 量纲排雷与精简压缩/ }));
    fireEvent.click(screen.getByRole("button", { name: /一键 Z-Score \+ k=3/ }));
    fireEvent.click(screen.getByRole("button", { name: /提交降维方案验枪/ }));

    fireEvent.click(screen.getByRole("button", { name: /PCA 对照实验台/ }));
    fireEvent.click(screen.getByRole("button", { name: /记入 PCA 对照台账/ }));
    expect(screen.getByText(/PCA 对照台账（1）/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("对照实验台保留主成分数滑块"), {
      target: { value: "3" },
    });
    fireEvent.click(screen.getByRole("button", { name: /记入 PCA 对照台账/ }));
    expect(screen.getByText(/PCA 对照台账（2）/)).toBeInTheDocument();
    expect(screen.getByText(/控制变量对照/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /真 Python 代码接管/ }));
    expect(screen.getByText(/均值中心化与 1D 投影方差/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /自由 Python 试验场/ }));
    expect(screen.getByRole("button", { name: /运行我的 Python 实验/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));

    // Step 5: 总结汇报与微检验
    expect(screen.getByText(/最佳视角✓ · 降维排雷✓/)).toBeInTheDocument();
    expect(screen.getByText(/当堂微检验（5 题/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getAllByDisplayValue(/【实测数据】/).length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByDisplayValue(/【我们的结论】/).length).toBeGreaterThanOrEqual(3);
    expect(
      screen.getByRole("button", { name: /完成本课并同步进度/ }),
    ).toBeDisabled();
    const answeredQuestions = new Set<string>();
    for (const option of Array.from(
      document.querySelectorAll<HTMLButtonElement>("[data-quiz-option]"),
    )) {
      const questionId = option.dataset.questionId;
      if (!questionId || answeredQuestions.has(questionId)) continue;
      answeredQuestions.add(questionId);
      fireEvent.click(option);
    }
    expect(
      screen.getByRole("button", { name: /完成本课并同步进度/ }),
    ).not.toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /完成本课并同步进度/ }));
    expect(onMarkComplete).toHaveBeenCalledTimes(1);
  });

  it("通过 /it-technology/ml?lesson=pca 路由加载第 8 课 PcaLesson", () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ml?lesson=pca"]}>
        <MLLearningPage />
      </MemoryRouter>,
    );

    expect(screen.getByText(/第 8 课 · PCA 主成分降维/)).toBeInTheDocument();
    expect(screen.getByText(/最佳拍照角度挑战/)).toBeInTheDocument();
  });
});
