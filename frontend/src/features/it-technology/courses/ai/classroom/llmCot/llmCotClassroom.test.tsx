import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AILearningPage from "../../LearningPage";
import {
  COT_BENCHMARK_TASKS,
  evaluateReasoningStrategy,
  LLM_COT_QUIZ_QUESTIONS,
  majorityVote,
  STAGE_DIAGNOSIS_CASES,
  TRAINING_STAGES,
  TRAP_QUESTIONS,
} from "./llmCotEngine";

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

describe("第 8 课《大模型炼成 & 慢思考（CoT）》引擎与五步课堂", () => {
  it("陷阱题与炼成四阶段数据完备，策略准确率呈现单调递增", () => {
    expect(TRAP_QUESTIONS.map((q) => q.id)).toEqual([
      "bat_ball",
      "stairs_time",
      "book_pages",
    ]);
    expect(TRAINING_STAGES.map((s) => s.id)).toEqual([
      "pretrain",
      "sft",
      "align",
      "reasoning",
    ]);
    expect(COT_BENCHMARK_TASKS).toHaveLength(5);
    expect(STAGE_DIAGNOSIS_CASES.map((c) => c.missingStage)).toEqual([
      "sft",
      "align",
      "reasoning",
    ]);

    const direct = evaluateReasoningStrategy("direct", 1);
    const fewShot = evaluateReasoningStrategy("few_shot", 1);
    const cot = evaluateReasoningStrategy("cot", 1);
    const voteN2 = evaluateReasoningStrategy("cot_vote", 2);
    const voteN3 = evaluateReasoningStrategy("cot_vote", 3);
    const voteN5 = evaluateReasoningStrategy("cot_vote", 5);

    expect(direct.accuracy).toBe(0.2);
    expect(fewShot.accuracy).toBe(0.4);
    expect(cot.accuracy).toBe(0.8);
    expect(voteN2.accuracy).toBe(0.8);
    expect(voteN3.accuracy).toBe(1);
    expect(voteN5.accuracy).toBe(1);

    expect(direct.accuracy).toBeLessThan(fewShot.accuracy);
    expect(fewShot.accuracy).toBeLessThan(cot.accuracy);
    expect(cot.accuracy).toBeLessThanOrEqual(voteN3.accuracy);
    expect(voteN3.avgTokens).toBeGreaterThan(cot.avgTokens);
  });

  it("多数投票聚合函数支持胜出与平票识别", () => {
    const win = majorityVote(["24 本", "36 本", "36 本", "24 本", "36 本"]);
    expect(win.winner).toBe("36 本");
    expect(win.isTie).toBe(false);
    expect(win.winnerCount).toBe(3);
    expect(win.totalVotes).toBe(5);

    const tie = majorityVote(["24 本", "36 本"]);
    expect(tie.isTie).toBe(true);
    expect(tie.winner).toBe("24 本");
    expect(tie.counts).toEqual({ "24 本": 1, "36 本": 1 });

    const empty = majorityVote([]);
    expect(empty.winner).toBe("");
    expect(empty.totalVotes).toBe(0);
  });

  it("微检验题库包含 5 道 4 选题、键位全覆盖且严格最长/最短选项均不超过 1 题", () => {
    expect(LLM_COT_QUIZ_QUESTIONS).toHaveLength(5);
    for (const q of LLM_COT_QUIZ_QUESTIONS) {
      expect(q.options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    }
    expect(LLM_COT_QUIZ_QUESTIONS.map((q) => q.answer)).toEqual([
      "D",
      "B",
      "A",
      "C",
      "A",
    ]);
    expect(new Set(LLM_COT_QUIZ_QUESTIONS.map((q) => q.answer)).size).toBe(4);

    const longestCorrectCount = LLM_COT_QUIZ_QUESTIONS.filter((q) => {
      const correctOpt = q.options.find((o) => o.key === q.answer);
      const otherMax = Math.max(
        ...q.options
          .filter((o) => o.key !== q.answer)
          .map((o) => o.text.trim().length),
      );
      return Boolean(correctOpt && correctOpt.text.trim().length > otherMax);
    }).length;
    const shortestCorrectCount = LLM_COT_QUIZ_QUESTIONS.filter((q) => {
      const correctOpt = q.options.find((o) => o.key === q.answer);
      const otherMin = Math.min(
        ...q.options
          .filter((o) => o.key !== q.answer)
          .map((o) => o.text.trim().length),
      );
      return Boolean(correctOpt && correctOpt.text.trim().length < otherMin);
    }).length;
    expect(longestCorrectCount).toBeLessThanOrEqual(1);
    expect(shortestCorrectCount).toBeLessThanOrEqual(1);
    expect(longestCorrectCount).toBe(0);
    expect(shortestCorrectCount).toBe(0);
  });

  it("通过 /it-technology/ai?lesson=llm-cot 走通全 5 步课堂与挑战", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=llm-cot"]}>
        <AILearningPage />
      </MemoryRouter>,
    );

    // ① 情景引入
    expect(
      await screen.findByText(/为什么聪明的大模型也会在小学应用题里一口猜错/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "学生任务单" })).toBeInTheDocument();
    expect(screen.getByText(/模式 A · 一口直答（快思考）/)).toBeInTheDocument();
    expect(screen.getByText(/模式 B · 逐步思维链（慢思考 CoT）/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /陷阱 2 · 爬楼梯层间隔/ }));
    expect(screen.getByText(/48 秒 ✗/)).toBeInTheDocument();
    expect(screen.getByText(/56 秒 ✓/)).toBeInTheDocument();

    // ② 小组探究
    fireEvent.click(
      screen.getByRole("button", { name: /带着疑问进入 ② 小组探究/ }),
    );
    expect(
      screen.getByText(/大模型炼成四阶段 \+ CoT 基准对比/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "3. 偏好对齐 (RLHF / DPO)" }));
    expect(screen.getByText(/安全守规：精准识别伪装欺诈风险/)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "多路投票自洽 (CoT + Vote)" }),
    );
    expect(screen.getByText(/100%（5\/5）/)).toBeInTheDocument();

    // ③ 理论讲解
    fireEvent.click(screen.getByRole("button", { name: /总结规律进 ③ 理论讲解/ }));
    expect(
      screen.getByText(/原理 1 · 大模型炼成四部曲分工/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "4 / 4" }));
    expect(
      screen.getByText(/Test-Time Compute 时空成本权衡/),
    ).toBeInTheDocument();

    // ④ 试验探究：Tab A 双挑战
    fireEvent.click(screen.getByRole("button", { name: /进入 ④ 试验探究/ }));
    fireEvent.click(screen.getAllByRole("button", { name: "缺少指令微调 (SFT)" })[0]);
    fireEvent.click(screen.getAllByRole("button", { name: "缺少偏好对齐 (Align)" })[1]);
    fireEvent.click(
      screen.getAllByRole("button", { name: "缺少慢思考强化 (Reasoning)" })[2],
    );
    expect(screen.getByText(/挑战 1 通关（3\/3）/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /挑战 2：多数投票自洽救场/ }));
    fireEvent.click(screen.getByRole("button", { name: "开启 CoT 多数投票" }));
    fireEvent.click(screen.getByRole("button", { name: "N=3" }));
    expect(screen.getByText(/挑战 2 通关！/)).toBeInTheDocument();

    // ④ Tab B 实验室 & 台账
    fireEvent.click(screen.getByRole("button", { name: /B\. CoT 推理策略对比实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /保存本组推理实验到台账/ }));
    expect(screen.getByText(/实验台账（1）/)).toBeInTheDocument();

    // ④ Tab C Python
    fireEvent.click(screen.getByRole("button", { name: /C\. 真 Python 代码接管/ }));
    expect(
      screen.getByText(/实现多数投票自洽聚合 majority_vote/),
    ).toBeInTheDocument();

    // ⑤ 小组汇报
    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));
    expect(screen.getByText(/当堂微检验（5 题/)).toBeInTheDocument();
  });

  it("L8 动态草稿同步实验室复杂度/台账，且底栏重置清空挑战局部状态", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=llm-cot&step=experiment"]}>
        <AILearningPage />
      </MemoryRouter>,
    );

    // 切到高难竞赛题并回填数据框架，验证不再写死 20%/80%/100%
    fireEvent.click(await screen.findByRole("button", { name: /B\. CoT 推理策略对比实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: "高难竞赛题" }));
    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));
    expect(
      screen.getByText(
        "同样参数的大模型，为什么直接报答案常在多步推理题上翻车，让它「一步步写思路（CoT）」再配合多数投票准确率却能跃升？",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getAllByDisplayValue(/高难竞赛题/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByDisplayValue(/直答 0%/)).toBeInTheDocument();

    // 回到实验台记台账并通过挑战 2，随后底栏重置
    fireEvent.click(screen.getByRole("button", { name: /4.*试验探究/ }));
    fireEvent.click(screen.getByRole("button", { name: /保存本组推理实验到台账/ }));
    expect(screen.getByText(/实验台账（1）/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /A\. 阶段故障诊断/ }));
    fireEvent.click(screen.getByRole("button", { name: /挑战 2：多数投票自洽救场/ }));
    fireEvent.click(screen.getByRole("button", { name: "开启 CoT 多数投票" }));
    fireEvent.click(screen.getByRole("button", { name: "N=3" }));
    expect(screen.getByText(/挑战 2 通关！/)).toBeInTheDocument();
    expect(screen.getByText("100%")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /重置本课状态/ }));
    expect(screen.queryByText(/挑战 2 通关！/)).not.toBeInTheDocument();
    expect(screen.getByText("80%")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /B\. CoT 推理策略对比实验室/ }));
    expect(screen.queryByText(/实验台账（1）/)).not.toBeInTheDocument();
  });
});
