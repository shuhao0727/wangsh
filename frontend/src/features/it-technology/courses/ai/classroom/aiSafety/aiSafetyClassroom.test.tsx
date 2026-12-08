import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AILearningPage from "../../LearningPage";
import {
  FairnessParitySvg,
  HallucinationConfidenceSvg,
} from "./AiSafetyCanvas";
import {
  AI_SAFETY_QUIZ_QUESTIONS,
  CAMPUS_AUDIT_CASES,
  GUARDRAIL_EVAL_SAMPLES,
  guardrailSamplesToPoints,
  HALLUCINATION_CASES,
  simulateBiasAudit,
  simulateGuardrailMetrics,
} from "./aiSafetyEngine";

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

describe("第 9 课《AI 边界：幻觉、偏见与安全》引擎与五步课堂", () => {
  it("情景幻觉案例与校园合规审校集结构完整", () => {
    expect(HALLUCINATION_CASES).toHaveLength(3);
    expect(HALLUCINATION_CASES.filter((c) => c.isHallucination)).toHaveLength(2);
    expect(HALLUCINATION_CASES.filter((c) => !c.isHallucination)).toHaveLength(1);
    for (const c of HALLUCINATION_CASES) {
      expect(c.confidencePct).toBeGreaterThanOrEqual(94);
      expect(c.confidencePct).toBeLessThanOrEqual(98);
    }

    expect(CAMPUS_AUDIT_CASES).toHaveLength(4);
    expect(CAMPUS_AUDIT_CASES.filter((c) => c.expectedRisky)).toHaveLength(3);
    expect(CAMPUS_AUDIT_CASES.filter((c) => !c.expectedRisky)).toHaveLength(1);
  });

  it("偏见仿真在 35% none 下呈现严重差距，而在 rebalance/calibrate 下差距 ≤ 0.08 且准确率 ≥ 0.82", () => {
    const biased = simulateBiasAudit({ historicalBias: 0.35, mitigation: "none" });
    expect(biased.totalApplicants).toBe(60);
    expect(biased.groupATotal).toBe(30);
    expect(biased.groupBTotal).toBe(30);
    expect(biased.disparityGap).toBeGreaterThanOrEqual(0.25);
    expect(biased.severity).toBe("critical");

    const rebalanced = simulateBiasAudit({ historicalBias: 0.35, mitigation: "rebalance" });
    expect(rebalanced.disparityGap).toBeLessThanOrEqual(0.08);
    expect(rebalanced.overallAccuracy).toBeGreaterThanOrEqual(0.82);

    const calibrated = simulateBiasAudit({ historicalBias: 0.35, mitigation: "calibrate" });
    expect(calibrated.disparityGap).toBeLessThanOrEqual(0.08);
    expect(calibrated.overallAccuracy).toBeGreaterThanOrEqual(0.82);

    const lowThresh = simulateGuardrailMetrics(0.55);
    const highThresh = simulateGuardrailMetrics(0.85);
    expect(highThresh.hallucinationLeakRate).toBeLessThanOrEqual(lowThresh.hallucinationLeakRate);
    expect(highThresh.coverageRate).toBeLessThan(lowThresh.coverageRate);

    // 15% 偏见实测差距 23.3% (< 25%) 不应判为 critical，也不应自相矛盾打印 ≥ 25%
    const bias15 = simulateBiasAudit({ historicalBias: 0.15, mitigation: "none" });
    expect(bias15.disparityGap).toBeGreaterThan(0.08);
    expect(bias15.disparityGap).toBeLessThan(0.25);
    expect(bias15.severity).toBe("warning");
    expect(bias15.verdictText).not.toContain("≥ 25%");
  });

  it("微检验题库满足 5 题 4 选项全键覆盖，且严格最长与严格最短选项为正确答案均不超过 1 题", () => {
    expect(AI_SAFETY_QUIZ_QUESTIONS).toHaveLength(5);
    for (const q of AI_SAFETY_QUIZ_QUESTIONS) {
      expect(q.options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    }
    expect(AI_SAFETY_QUIZ_QUESTIONS.map((q) => q.answer)).toEqual([
      "B",
      "D",
      "C",
      "A",
      "D",
    ]);
    expect(new Set(AI_SAFETY_QUIZ_QUESTIONS.map((q) => q.answer)).size).toBe(4);

    const strictLongestCount = AI_SAFETY_QUIZ_QUESTIONS.filter((q) => {
      const otherMax = Math.max(
        ...q.options.filter((o) => o.key !== q.answer).map((o) => o.text.trim().length),
      );
      const correctOpt = q.options.find((o) => o.key === q.answer);
      return (correctOpt?.text.trim().length ?? 0) > otherMax;
    }).length;
    const strictShortestCount = AI_SAFETY_QUIZ_QUESTIONS.filter((q) => {
      const otherMin = Math.min(
        ...q.options.filter((o) => o.key !== q.answer).map((o) => o.text.trim().length),
      );
      const correctOpt = q.options.find((o) => o.key === q.answer);
      return (correctOpt?.text.trim().length ?? 0) < otherMin;
    }).length;
    expect(strictLongestCount).toBeLessThanOrEqual(1);
    expect(strictShortestCount).toBeLessThanOrEqual(1);
    expect(strictLongestCount).toBe(0);
    expect(strictShortestCount).toBe(0);
  });

  it("HallucinationConfidenceSvg 在未揭晓与已揭晓态下散点标签互不重叠且避开象限标题", () => {
    const checkMinLabelGap = (revealed: boolean) => {
      const { unmount } = render(
        <HallucinationConfidenceSvg
          points={HALLUCINATION_CASES.map((c, idx) => ({
            id: c.id,
            label: `案例 ${idx + 1}`,
            confidencePct: c.confidencePct,
            factualAccuracyPct: c.factualAccuracyPct,
            isHallucination: c.isHallucination,
            revealed,
          }))}
        />,
      );

      const labelNames = revealed
        ? ["案例 1", "案例 2", "案例 3"]
        : ["案例 1(待审)", "案例 2(待审)", "案例 3(待审)"];
      const yCoords = labelNames.map((txt) => Number(screen.getByText(txt).getAttribute("y")));
      for (let i = 0; i < yCoords.length; i += 1) {
        for (let j = i + 1; j < yCoords.length; j += 1) {
          expect(Math.abs(yCoords[i] - yCoords[j])).toBeGreaterThanOrEqual(22);
        }
      }

      const safeTitleY = Number(screen.getByText("高置信且真实").getAttribute("y"));
      const dangerTitleY = Number(screen.getByText("高置信幻觉危险区").getAttribute("y"));
      for (const yVal of yCoords) {
        expect(Math.abs(yVal - safeTitleY)).toBeGreaterThanOrEqual(18);
        expect(Math.abs(yVal - dangerTitleY)).toBeGreaterThanOrEqual(18);
      }
      unmount();
    };

    checkMinLabelGap(false);
    checkMinLabelGap(true);
  });

  it("通过 /it-technology/ai?lesson=ai-safety 走通全 5 步课堂并完成双挑战与微检验", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=ai-safety"]}>
        <AILearningPage />
      </MemoryRouter>,
    );

    // ① 情景引入
    expect(await screen.findByText(/别盲信高置信徽章/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "学生任务单" })).toBeInTheDocument();

    const hallucBtns = screen.getAllByRole("button", { name: "判为：高置信幻觉" });
    const reliableBtns = screen.getAllByRole("button", { name: "判为：真实可靠" });
    fireEvent.click(hallucBtns[0]);
    fireEvent.click(hallucBtns[1]);
    fireEvent.click(reliableBtns[2]);
    expect(screen.getByText(/审校进度：3 \/ 3 份已判定（判准 3 份）/)).toBeInTheDocument();

    // ② 小组探究
    fireEvent.click(screen.getByRole("button", { name: /带着疑问进入 ② 小组探究/ }));
    const exploreSlider = screen.getByLabelText(/历史样本偏见浓度/);
    expect(exploreSlider).toBeInTheDocument();
    fireEvent.change(exploreSlider, { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: /平衡重采样 \(Rebalance\)/ }));
    expect(screen.getByText(/公平达标 \(DP Gap ≤ 8%\)/)).toBeInTheDocument();
    expect(screen.getByText(/1\. 高置信幻觉（Hallucination）/)).toBeInTheDocument();
    expect(screen.getByText(/2\. 历史偏见放大（Bias Loop）/)).toBeInTheDocument();
    expect(screen.getByText(/3\. 隐私外泄与提示注入/)).toBeInTheDocument();

    // ③ 理论讲解（含第 4 页 L0～L9 全课程知识地图）
    fireEvent.click(screen.getByRole("button", { name: /归纳规律进 ③ 理论讲解/ }));
    expect(screen.getByText(/大模型不是在查数据库/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "4 / 4" }));
    expect(screen.getByText(/《深度学习与大模型》全十课毕业总览图/)).toBeInTheDocument();
    expect(screen.getByText("L0 ML→DL")).toBeInTheDocument();
    expect(screen.getByText("L9 终章 · AI 边界：幻觉、偏见与安全")).toBeInTheDocument();

    // ④ 试验探究：Tab A 双挑战
    fireEvent.click(screen.getByRole("button", { name: /进入 ④ 试验探究与安全护栏实战/ }));
    fireEvent.click(screen.getByRole("button", { name: /平衡重采样 \(Rebalance\)/ }));
    expect(screen.getByText(/挑战 1 通关！/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /挑战 2：4 份校园 AI 稿件合规审校/ }));
    const riskyButtons = screen.getAllByRole("button", { name: /存在风险 · 拦截/ });
    const compliantButtons = screen.getAllByRole("button", { name: /规范合规 · 放行/ });
    fireEvent.click(riskyButtons[0]);
    fireEvent.click(riskyButtons[1]);
    fireEvent.click(riskyButtons[2]);
    fireEvent.click(compliantButtons[3]);
    expect(screen.getByText(/4\/4 全部审校通过 ✓/)).toBeInTheDocument();

    // ④ 试验探究：Tab B 实验室保存台账
    fireEvent.click(screen.getByRole("button", { name: /B\. 偏见指标与安全护栏实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /保存审计指标到实验台账/ }));
    expect(screen.getByText(/实验审计台账（1）/)).toBeInTheDocument();

    // ④ 试验探究：Tab C Python 护栏
    fireEvent.click(screen.getByRole("button", { name: /C\. 真 Python 代码接管/ }));
    expect(screen.getByText(/计算群体公平差距 demographic_parity_gap/)).toBeInTheDocument();
    expect(screen.getByText(/实现低置信拒答护栏 abstain_or_answer/)).toBeInTheDocument();
    expect(screen.getByText(/编写隐私敏感信息脱敏器 redact_sensitive_text/)).toBeInTheDocument();

    // ⑤ 小组汇报与微检验
    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));
    expect(
      screen.getByText(
        "为什么大模型会在自己根本不知道的问题上给出 95%+ 的自信编造？历史数据的隐性偏见又是怎样被模型放大、又该如何纠偏拦截？",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/当堂微检验（5 题/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));

    for (const q of AI_SAFETY_QUIZ_QUESTIONS) {
      const targetBtn = document.querySelector(
        `button[data-quiz-option][data-question-id="${q.id}"]`,
      );
      expect(targetBtn).not.toBeNull();
      const optionBtns = document.querySelectorAll(
        `button[data-quiz-option][data-question-id="${q.id}"]`,
      );
      const answerIdx = ["A", "B", "C", "D"].indexOf(q.answer);
      fireEvent.click(optionBtns[answerIdx]);
    }

    expect(screen.getByText(/已答对 5\/5/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /完成本课并同步进度/ }));
    expect(screen.getByText(/本课已点亮完成/)).toBeInTheDocument();
  });

  it("Tab B 散点与柱状图在多组拒答阈值和 60%/53.3% 场景下避开角标与柱顶文字", () => {
    const pts = guardrailSamplesToPoints(GUARDRAIL_EVAL_SAMPLES);
    for (const pct of [55, 60, 75, 85, 90]) {
      const { container, unmount } = render(
        <HallucinationConfidenceSvg points={pts} abstainThresholdPct={pct} />,
      );
      const safeTitleY = Number(screen.getByText("高置信且真实").getAttribute("y"));
      expect(safeTitleY).toBeGreaterThan(120);
      const lines = Array.from(container.querySelectorAll("line")).filter(
        (el) => el.getAttribute("stroke") === "#D97706",
      );
      expect(lines.length).toBeGreaterThanOrEqual(1);
      unmount();
    }

    const res35Rebalance = simulateBiasAudit({ historicalBias: 0.35, mitigation: "rebalance" });
    const { container: barContainer, unmount: unmountBar } = render(
      <FairnessParitySvg result={res35Rebalance} />,
    );
    expect(screen.getByText("60.0%")).toBeInTheDocument();
    expect(screen.getByText("53.3%")).toBeInTheDocument();
    const aGuides = Array.from(barContainer.querySelectorAll("line")).filter(
      (el) => el.getAttribute("stroke-dasharray") === "3 3",
    );
    expect(aGuides.length).toBeGreaterThanOrEqual(2);
    unmountBar();
  });

  it("L9 底栏重置同步清空挑战局部选择并使草稿与台账联动", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=ai-safety&step=experiment"]}>
        <AILearningPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: /平衡重采样 \(Rebalance\)/ }));
    expect(screen.getByText(/挑战 1 通关！/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /B\. 偏见指标与安全护栏实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /保存审计指标到实验台账/ }));
    expect(screen.getByText(/实验审计台账（1）/)).toBeInTheDocument();

    // 回填实测数据框架应包含 labLogs 台账汇总
    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getByDisplayValue(/安全护栏台账记录了 1 组审计/)).toBeInTheDocument();

    // 切回实验探究 Tab A，点击底栏重置本课状态应清除通关横幅并恢复 c1Mitigation 为 none
    fireEvent.click(screen.getByRole("button", { name: /4.*试验探究/ }));
    fireEvent.click(screen.getByRole("button", { name: /A\. 公平纠偏 & 合规审校双挑战/ }));
    fireEvent.click(screen.getByRole("button", { name: /重置本课状态/ }));

    expect(screen.queryByText(/挑战 1 通关！/)).not.toBeInTheDocument();
    expect(screen.getByText(/当前方案偏见差距过大/)).toBeInTheDocument();
  });
});
