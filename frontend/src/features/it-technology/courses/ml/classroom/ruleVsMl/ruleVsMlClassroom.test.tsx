import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  buildDiverseSupplementSamples,
  buildDiversityTestSuite,
  buildShortcutLabData,
  buildStarterSamples,
  classifyByHardcodedRules,
  classifyDoodleByMl,
  computeClassAttentionHeatmap,
  createPresetDoodle,
  DOODLE_QUIZ_QUESTIONS,
  evaluateDiversityFairness,
  GRID_SIZE,
  TRIAGE_SCENARIOS,
} from "./doodleEngine";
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

describe("机器学习第 0 课：亲手驯出你的第一个 AI（涂鸦引擎与五步课堂）", () => {
  it("死板 if-else 规则能认出标准居中爱心，但一画到左上角立刻翻车", () => {
    const centerHeart = createPresetDoodle("heart", "center");
    const cornerHeart = createPresetDoodle("heart", "topLeft");

    expect(classifyByHardcodedRules(centerHeart).predicted).toBe("heart");
    expect(classifyByHardcodedRules(cornerHeart).predicted).toBe("unknown");
  });

  it("捷径学习陷阱：带角标闪电骗倒未清洗 AI，热力图精准标红左下角，清洗重训后恢复正确", () => {
    const lab = buildShortcutLabData();
    const fooled = classifyDoodleByMl(lab.trapBoltWithStamp, lab.stampedTrain, {
      normalizePosition: false,
      shortcutBoost: true,
    });
    expect(fooled.predicted).toBe("heart");

    const heat = computeClassAttentionHeatmap(lab.stampedTrain, "heart");
    const cornerHeat = heat[12 * GRID_SIZE + 0];
    expect(cornerHeat).toBeGreaterThan(0.8);

    const fixed = classifyDoodleByMl(lab.trapBoltWithStamp, lab.cleanTrain, {
      normalizePosition: false,
      shortcutBoost: false,
    });
    expect(fixed.predicted).toBe("bolt");
  });

  it("偏食数据与算法公平性：只学居中画风时少数派失灵，补充多元样本或居中归一化后公平差距骤降", () => {
    const biasedTrain = buildStarterSamples();
    const biasedEval = evaluateDiversityFairness(biasedTrain, false);
    expect(biasedEval.majorityAcc).toBeGreaterThanOrEqual(80);
    expect(biasedEval.minorityAcc).toBeLessThan(biasedEval.majorityAcc);

    const supplements = buildDiverseSupplementSamples();
    const testGrids = new Set(
      buildDiversityTestSuite().map((item) => JSON.stringify(item.grid)),
    );
    expect(
      supplements.some((sample) => testGrids.has(JSON.stringify(sample.grid))),
    ).toBe(false);

    const diverseEval = evaluateDiversityFairness(
      [...biasedTrain, ...supplements],
      false,
    );
    expect(diverseEval.minorityAcc).toBeGreaterThanOrEqual(83);
    expect(diverseEval.fairnessGap).toBeLessThanOrEqual(17);

    const normEval = evaluateDiversityFairness(biasedTrain, true);
    expect(normEval.minorityAcc).toBeGreaterThanOrEqual(83);

    expect(TRIAGE_SCENARIOS).toHaveLength(6);
    expect(DOODLE_QUIZ_QUESTIONS).toHaveLength(5);
    const answerKeys = new Set(DOODLE_QUIZ_QUESTIONS.map((q) => q.answer));
    expect(answerKeys.size).toBeGreaterThanOrEqual(3);
    DOODLE_QUIZ_QUESTIONS.forEach((q) => {
      expect(q.options).toHaveLength(4);
      expect(q.options.some((o) => o.key === q.answer)).toBe(true);
    });
    const strictlyLongestCorrect = DOODLE_QUIZ_QUESTIONS.filter((q) => {
      const ans = q.options.find((o) => o.key === q.answer);
      const maxLen = Math.max(...q.options.map((o) => o.text.length));
      const longestCount = q.options.filter((o) => o.text.length === maxLen).length;
      return Boolean(ans && ans.text.length === maxLen && longestCount === 1);
    }).length;
    expect(strictlyLongestCorrect).toBeLessThanOrEqual(2);
  });

  it("走通第 0 课完整五步课堂（踢馆+分诊 → 30秒驯AI+左上角反转 → 0/1矩阵与6术语 → 捷径热力图/公平性/Python → 汇报）", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ml?lesson=rule-vs-ml"]}>
        <MLLearningPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/你随手画一颗爱心，为什么 20 行 if-else 规则当场翻车/)).toBeInTheDocument();
    expect(
      screen.getByText(
        "没有人为涂鸦写一条规则，AI 只看几十张草图就能识别；可它学到的究竟是图形本身，还是数据里的「作弊捷径」？",
      ),
    ).toBeInTheDocument();

    // Step 1: kick hardcoded rules with top-left heart + answer 1 triage item
    fireEvent.click(screen.getByRole("button", { name: /偏左上角小 ♥/ }));
    expect(screen.getByText(/识别失败 · 规则翻车/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "用规则编程" })[0]);

    // Step 1 -> Step 2: 30s Teachable AI + corner Aha test
    fireEvent.click(screen.getByRole("button", { name: /进入 ② 30 秒亲手驯出你的 AI/ }));
    expect(screen.getByText(/你的 AI 记忆库/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /1. 考它左上角小爱心/ }));
    fireEvent.click(screen.getByRole("button", { name: /2. 补喂左上角爱心再考/ }));

    // Step 2 -> Step 3: 4 deep theory slides (0/1 matrix -> 6 concepts -> 3 paradigms -> ethics)
    fireEvent.click(screen.getByRole("button", { name: /进入 ③ 拆开 AI 黑盒/ }));
    expect(screen.getByText(/电脑眼里根本没有「图画」，只有 256 个数字特征/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /规则 vs ML · 6 大术语/ }));
    expect(screen.getByText(/6 个机器学习专业术语/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /AI 为何会作弊与偏见/ }));
    expect(screen.getByText(/狼 vs 哈士奇/)).toBeInTheDocument();

    // Step 3 -> Step 4
    fireEvent.click(screen.getByRole("button", { name: /进入 ④ 试验探究/ }));
    // Lab 1: Shortcut heatmap catch & clean + record baseline & diverse lab logs for Δ compare
    fireEvent.click(screen.getByRole("button", { name: /记录本次对照实验/ }));
    fireEvent.click(screen.getByRole("button", { name: /开启 AI 视线热力图抓包/ }));
    fireEvent.click(screen.getByRole("button", { name: /清洗角标并重训 AI/ }));

    // Lab 2: Diversity & fairness fix + record 2nd log to trigger LabLogCompareStrip
    fireEvent.click(screen.getByRole("button", { name: /实验 2 · 偏食数据与公平性/ }));
    fireEvent.click(screen.getByRole("button", { name: /方案 A · 补充多元偏角/ }));
    fireEvent.click(screen.getByRole("button", { name: /记录本次对照实验/ }));
    expect(screen.getByText(/控制变量对照（选任意两组实验看 Δ 变化）/)).toBeInTheDocument();
    expect(screen.getByLabelText("基准实验 A")).toBeInTheDocument();
    expect(screen.getByLabelText("对比实验 B")).toBeInTheDocument();

    // Lab 3: Python arena + Sandbox
    fireEvent.click(screen.getByRole("button", { name: /实验 3 · 真 Python 认出你的画/ }));
    fireEvent.click(screen.getByRole("button", { name: /自由 Python 试验场/ }));
    expect(screen.getByRole("button", { name: /运行我的 Python 实验/ })).toBeInTheDocument();

    // Step 5 Report: verify sample gallery, deduplicated card labels, data framework backfill, jumpSubTab & badges
    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));
    expect(screen.getByText(/本组亲手训练的 AI 样本墙/)).toBeInTheDocument();
    expect(screen.getByText("Python 认涂鸦接管")).toBeInTheDocument();
    expect(screen.getByText(/抓捷径✓/)).toBeInTheDocument();
    expect(screen.getByText(/破偏见✓/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getByDisplayValue(/对照实验台账已记录 2 组/)).toBeInTheDocument();
    expect(screen.getAllByDisplayValue(/【我们的结论】/).length).toBeGreaterThanOrEqual(2);

    // Clicking "去写代码 →" jumps directly to Step 4 Python sub-tab
    fireEvent.click(screen.getByRole("button", { name: /去写代码/ }));
    expect(screen.getByRole("button", { name: /运行并验证我的涂鸦 AI 代码/ })).toBeInTheDocument();
  });
});
