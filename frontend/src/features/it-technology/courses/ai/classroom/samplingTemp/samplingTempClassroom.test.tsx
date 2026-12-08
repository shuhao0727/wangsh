import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AILearningPage from "../../LearningPage";
import {
  computeSamplingDistribution,
  generateContinuation,
  SAMPLING_PROMPTS,
  SAMPLING_TEMP_QUIZ_QUESTIONS,
  sampleNextToken,
} from "./samplingTempEngine";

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

describe("第 7 课《文字接龙 & 温度采样》引擎与五步课堂", () => {
  it("概率分布总和恒为 1.0，且低温 T=0.1 显著比高温 T=2.2 更尖锐", () => {
    for (const prompt of SAMPLING_PROMPTS) {
      const cold = computeSamplingDistribution(prompt.id, {
        temperature: 0.1,
        topK: 8,
        topP: 1.0,
      });
      const warm = computeSamplingDistribution(prompt.id, {
        temperature: 0.8,
        topK: 8,
        topP: 1.0,
      });
      const hot = computeSamplingDistribution(prompt.id, {
        temperature: 2.2,
        topK: 8,
        topP: 1.0,
      });

      const sumCold = cold.items.reduce((acc, it) => acc + it.finalProb, 0);
      const sumWarm = warm.items.reduce((acc, it) => acc + it.finalProb, 0);
      const sumHot = hot.items.reduce((acc, it) => acc + it.finalProb, 0);

      expect(sumCold).toBeCloseTo(1.0, 6);
      expect(sumWarm).toBeCloseTo(1.0, 6);
      expect(sumHot).toBeCloseTo(1.0, 6);

      expect(cold.top1Prob).toBeGreaterThan(0.95);
      expect(cold.top1Prob).toBeGreaterThan(warm.top1Prob);
      expect(warm.top1Prob).toBeGreaterThan(hot.top1Prob);

      expect(cold.normalizedEntropy).toBeLessThan(warm.normalizedEntropy);
      expect(warm.normalizedEntropy).toBeLessThan(hot.normalizedEntropy);
    }
  });

  it("Top-K 与 Top-P 截断能准确淘汰尾部并重归一化至 1.0", () => {
    const topK3 = computeSamplingDistribution("campus_rain", {
      temperature: 1.0,
      topK: 3,
      topP: 1.0,
    });
    expect(topK3.effectiveVocabSize).toBe(3);
    expect(topK3.items.filter((it) => it.kept)).toHaveLength(3);
    expect(topK3.items.filter((it) => !it.kept).every((it) => it.finalProb === 0)).toBe(true);
    expect(topK3.items.filter((it) => !it.kept).every((it) => it.cutReason === "top_k")).toBe(true);
    expect(topK3.items.reduce((acc, it) => acc + it.finalProb, 0)).toBeCloseTo(1.0, 6);

    const topP80 = computeSamplingDistribution("sci_story", {
      temperature: 0.8,
      topK: 8,
      topP: 0.8,
    });
    expect(topP80.effectiveVocabSize).toBeLessThan(8);
    expect(topP80.tailKeptCount).toBe(0);
    expect(topP80.items.some((it) => it.cutReason === "top_p")).toBe(true);
    expect(topP80.items.reduce((acc, it) => acc + it.finalProb, 0)).toBeCloseTo(1.0, 6);

    // 挑战 1 & 挑战 2 目标可达性校验
    const mathFail = computeSamplingDistribution("math_exam", {
      temperature: 2.2,
      topK: 8,
      topP: 1.0,
    });
    expect(mathFail.top1Prob).toBeLessThan(0.85);

    const mathPass = computeSamplingDistribution("math_exam", {
      temperature: 0.3,
      topK: 2,
      topP: 0.9,
    });
    expect(mathPass.top1Prob).toBeGreaterThanOrEqual(0.85);
    expect(mathPass.effectiveVocabSize).toBeLessThanOrEqual(3);

    const scifiPass = computeSamplingDistribution("sci_story", {
      temperature: 0.9,
      topK: 5,
      topP: 0.9,
    });
    expect(scifiPass.top1Prob).toBeGreaterThanOrEqual(0.35);
    expect(scifiPass.top1Prob).toBeLessThanOrEqual(0.72);
    expect(scifiPass.tailKeptCount).toBe(0);
  });

  it("确定性种子采样与 4 步接龙稳定可复现", () => {
    const dist = computeSamplingDistribution("campus_rain", {
      temperature: 0.8,
      topK: 5,
      topP: 0.9,
    });
    const pickA = sampleNextToken(dist.items, 123);
    const pickB = sampleNextToken(dist.items, 123);
    expect(pickA).toEqual(pickB);

    const contCold = generateContinuation(
      "math_exam",
      { temperature: 0.1, topK: 2, topP: 0.9 },
      77,
    );
    expect(contCold.steps).toHaveLength(4);
    expect(contCold.generatedTokens[0]).toBe("5");
    expect(contCold.hasTailToken).toBe(false);
  });

  it("微检验题库满足 5 题 4 选 1、四键全覆盖且严格最长/最短项为正确答案均不超过 1 题", () => {
    expect(SAMPLING_TEMP_QUIZ_QUESTIONS).toHaveLength(5);
    let strictlyLongestCorrectCount = 0;
    let strictlyShortestCorrectCount = 0;

    for (const q of SAMPLING_TEMP_QUIZ_QUESTIONS) {
      expect(q.options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
      const correct = q.options.find((o) => o.key === q.answer);
      expect(correct).toBeDefined();
      const otherLens = q.options
        .filter((o) => o.key !== q.answer)
        .map((o) => o.text.trim().length);
      const ansLen = correct?.text.trim().length ?? 0;
      if (ansLen > Math.max(...otherLens)) {
        strictlyLongestCorrectCount += 1;
      }
      if (ansLen < Math.min(...otherLens)) {
        strictlyShortestCorrectCount += 1;
      }
    }

    expect(SAMPLING_TEMP_QUIZ_QUESTIONS.map((q) => q.answer)).toEqual([
      "C",
      "A",
      "D",
      "B",
      "C",
    ]);
    expect(new Set(SAMPLING_TEMP_QUIZ_QUESTIONS.map((q) => q.answer)).size).toBe(4);
    expect(strictlyLongestCorrectCount).toBe(0);
    expect(strictlyShortestCorrectCount).toBe(0);
  });

  it("通过 /it-technology/ai?lesson=sampling-temp 完整走通 ①→⑤ 步课堂", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=sampling-temp"]}>
        <AILearningPage />
      </MemoryRouter>,
    );

    // ① 情景引入
    expect(await screen.findByText(/为什么有时像死板复读机/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "学生任务单" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /T = 0\.1 · 极低温/ }));
    fireEvent.click(screen.getByRole("button", { name: /T = 2\.2 · 超高温/ }));
    fireEvent.click(screen.getByRole("button", { name: /再抽签接龙一次/ }));
    fireEvent.click(screen.getByRole("button", { name: /带着疑问进入 ② 小组探究/ }));

    // ② 小组探究
    expect(screen.getByText(/同时拖动温度与双截断阀门/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("探究温度滑块"), { target: { value: "1.2" } });
    fireEvent.change(screen.getByLabelText("探究Top-K滑块"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("探究Top-P滑块"), { target: { value: "0.85" } });
    fireEvent.click(screen.getByRole("button", { name: /总结规律进 ③ 理论讲解/ }));

    // ③ 理论讲解（翻完 4 页）
    expect(screen.getByText(/自回归下一词接龙/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /下一页/ }));
    expect(screen.getByText(/控温公式 softmax/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /下一页/ }));
    expect(screen.getByText(/Top-K 固定名额 vs Top-P 核采样/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /下一页/ }));
    expect(screen.getByText(/工程分场景选温规范/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /进入 ④ 试验探究与调参双挑战/ }));

    // ④ 试验探究：双挑战 + 实验室 + Python
    fireEvent.change(screen.getByLabelText("关卡1温度滑块"), { target: { value: "0.3" } });
    fireEvent.change(screen.getByLabelText("关卡1TopK滑块"), { target: { value: "2" } });
    expect(screen.getByText(/关卡 1 已通关！/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /关卡 2：调出科幻故事灵动但防胡说分布/ }));
    fireEvent.change(screen.getByLabelText("关卡2温度滑块"), { target: { value: "0.9" } });
    fireEvent.change(screen.getByLabelText("关卡2TopK滑块"), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText("关卡2TopP滑块"), { target: { value: "0.9" } });
    expect(screen.getByText(/关卡 2 已通关！/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /B\. 温度与截断全景实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /保存本组采样配置到台账/ }));
    expect(screen.getByText(/实验台账（1）/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /C\. 真 Python 代码接管/ }));
    expect(screen.getByText(/实现带温度缩放的 softmax_with_temp/)).toBeInTheDocument();
    expect(screen.getByText(/实现 Top-K 截断与重归一化 apply_top_k/)).toBeInTheDocument();
    expect(screen.getByText(/实现核采样截断 apply_top_p/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));

    // ⑤ 小组汇报与微检验
    expect(
      screen.getByText(
        "大模型明明只是在预测下一个词的概率分布，为什么调温度 T 和 Top-K/Top-P 会让它在「死板复读」与「胡言乱语」之间剧烈切换？",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/当堂微检验（5 题/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getAllByDisplayValue(/【实测数据】/).length).toBeGreaterThanOrEqual(1);

    for (const q of SAMPLING_TEMP_QUIZ_QUESTIONS) {
      const optButtons = document.querySelectorAll(
        `button[data-quiz-option][data-question-id="${q.id}"]`,
      );
      expect(optButtons.length).toBe(4);
      fireEvent.click(optButtons[0]);
    }
    const completeBtn = screen.getByRole("button", { name: /完成本课并同步进度/ });
    expect(completeBtn).not.toBeDisabled();
  });

  it("L7 关卡 1 限制 T<=0.8，且单关重置与底栏重置同步还原局部状态", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=sampling-temp&step=experiment"]}>
        <AILearningPage />
      </MemoryRouter>,
    );

    // 投机 T=2.2 + K=1 不得通关
    fireEvent.change(await screen.findByLabelText("关卡1TopK滑块"), { target: { value: "1" } });
    expect(screen.queryByText(/关卡 1 已通关！/)).not.toBeInTheDocument();

    // 合法降温通关后再点击单关重置
    fireEvent.change(screen.getByLabelText("关卡1温度滑块"), { target: { value: "0.3" } });
    fireEvent.change(screen.getByLabelText("关卡1TopK滑块"), { target: { value: "2" } });
    expect(screen.getByText(/关卡 1 已通关！/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "重置回 T=2.2 故障态" }));
    expect(screen.queryByText(/关卡 1 已通关！/)).not.toBeInTheDocument();
    expect((screen.getByLabelText("关卡1温度滑块") as HTMLInputElement).value).toBe("2.2");

    // 再次通关并保存台账后，点击底栏重置本课状态
    fireEvent.change(screen.getByLabelText("关卡1温度滑块"), { target: { value: "0.3" } });
    fireEvent.change(screen.getByLabelText("关卡1TopK滑块"), { target: { value: "2" } });
    expect(screen.getByText(/关卡 1 已通关！/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /B\. 温度与截断全景实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /保存本组采样配置到台账/ }));
    expect(screen.getByText(/实验台账（1）/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /重置本课状态/ }));
    expect(screen.queryByText(/实验台账（1）/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /A\. 稳健与灵动双挑战/ }));
    expect(screen.queryByText(/关卡 1 已通关！/)).not.toBeInTheDocument();
    expect((screen.getByLabelText("关卡1温度滑块") as HTMLInputElement).value).toBe("2.2");
  });
});
