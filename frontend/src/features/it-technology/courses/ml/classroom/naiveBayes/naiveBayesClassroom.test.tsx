import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  computeAlphaSweep,
  DEFAULT_SMS_CORPUS,
  DISGUISE_PATCH_SAMPLES,
  evaluateSmsCorpus,
  extractLexiconSpectrum,
  NAIVE_BAYES_QUIZ_QUESTIONS,
  NEGATION_TRAP_SMS,
  scoreSmsWithNaiveBayes,
  tokenizeSms,
  traceBayesianSteps,
} from "./naiveBayesEngine";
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

describe("机器学习第 4 课：朴素贝叶斯校园反诈引擎与五步课堂", () => {
  it("生词零概率雪崩：α=0 在未见词「蓝牙耳机」处归零放行，拉普拉斯平滑 α=1 精准拦截", () => {
    const train = DEFAULT_SMS_CORPUS.filter((s) => s.split === "train");
    const sms = "恭喜 中奖 免费领取 蓝牙耳机 点击链接 立刻转账";

    const broken = scoreSmsWithNaiveBayes({ trainCorpus: train, text: sms, alpha: 0 });
    const fixed = scoreSmsWithNaiveBayes({ trainCorpus: train, text: sms, alpha: 1 });

    expect(broken.zeroProbCollapse).toBe(true);
    expect(broken.predicted).toBe("ham");
    expect(broken.unseenTokens).toContain("蓝牙耳机");

    expect(fixed.zeroProbCollapse).toBe(false);
    expect(fixed.predicted).toBe("spam");
    expect(fixed.spamProb).toBeGreaterThan(90);
  });

  it("注入反伪装训练样本后，测试集诈骗召回率达到 100% 且准确率 >= 83%", () => {
    const train = [
      ...DEFAULT_SMS_CORPUS.filter((s) => s.split === "train"),
      ...DISGUISE_PATCH_SAMPLES,
    ];
    const test = DEFAULT_SMS_CORPUS.filter((s) => s.split === "test");
    const evalRes = evaluateSmsCorpus({
      trainCorpus: train,
      testCorpus: test,
      alpha: 1,
      threshold: 0.45,
    });
    expect(evalRes.recall).toBe(100);
    expect(evalRes.accuracy).toBeGreaterThanOrEqual(83);
  });

  it("逐词贝叶斯轨迹、α 过度平滑稀释、词序打乱 Δ=0%、自定义先验与 5 题微检验", () => {
    const train = DEFAULT_SMS_CORPUS.filter((s) => s.split === "train");
    const unseenSms = "恭喜 中奖 免费领取 蓝牙耳机 点击链接 立刻转账";

    const traceZero = traceBayesianSteps({ trainCorpus: train, text: unseenSms, alpha: 0 });
    expect(traceZero.steps[0]?.token).toBe("先验 P(诈)");
    expect(traceZero.steps.some((s) => s.token === "蓝牙耳机" && s.zeroCollapsed)).toBe(true);
    expect(traceZero.steps[traceZero.steps.length - 1]?.cumulativeSpamProb).toBe(0);

    const sweep = computeAlphaSweep({ trainCorpus: train, text: unseenSms });
    const a0 = sweep.find((p) => p.alpha === 0);
    const a1 = sweep.find((p) => p.alpha === 1);
    const a40 = sweep.find((p) => p.alpha === 40);
    expect(a0?.spamProb).toBe(0);
    expect(a1?.spamProb).toBeGreaterThan(90);
    expect(a40?.spamProb).toBeLessThan((a1?.spamProb ?? 100) - 25);

    const spectrum = extractLexiconSpectrum(train, 1);
    expect(spectrum.words.length).toBeGreaterThan(20);
    expect(spectrum.spamDocCount).toBe(6);
    expect(spectrum.hamDocCount).toBe(6);

    const lowPrior = scoreSmsWithNaiveBayes({
      trainCorpus: train,
      text: "通知 明天 领取 校园卡",
      alpha: 1,
      priorSpam: 0.1,
    });
    const highPrior = scoreSmsWithNaiveBayes({
      trainCorpus: train,
      text: "通知 明天 领取 校园卡",
      alpha: 1,
      priorSpam: 0.9,
    });
    expect(highPrior.spamProb).toBeGreaterThan(lowPrior.spamProb);

    const forward = scoreSmsWithNaiveBayes({
      trainCorpus: train,
      text: NEGATION_TRAP_SMS,
      alpha: 1,
    });
    const reversed = scoreSmsWithNaiveBayes({
      trainCorpus: train,
      text: tokenizeSms(NEGATION_TRAP_SMS).reverse().join(" "),
      alpha: 1,
    });
    expect(forward.spamProb).toBe(reversed.spamProb);
    expect(NAIVE_BAYES_QUIZ_QUESTIONS).toHaveLength(5);

    let strictlyLongestCount = 0;
    NAIVE_BAYES_QUIZ_QUESTIONS.forEach((question) => {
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

  it("中文与英文标点符号清洗回归：无空格默认短信能切出干净词库词条且无残余标点", () => {
    const defaultTokens = tokenizeSms("恭喜中奖！点击链接免费领取校园奖学金，请先立刻转账认证。");
    expect(defaultTokens).toEqual([
      "恭喜",
      "中奖",
      "点击链接",
      "免费领取",
      "校园",
      "奖学金",
      "请先",
      "立刻转账",
      "认证",
    ]);
    expect(
      defaultTokens.some((tok) => /[，。！？、：；,.!?;:（）()【】[\]"'“”‘’]/.test(tok)),
    ).toBe(false);

    const bracketTokens = tokenizeSms("【教务处】通知：“明天”不去[食堂]！(请勿点击链接)");
    expect(bracketTokens).toContain("教务处");
    expect(bracketTokens).toContain("通知");
    expect(bracketTokens).toContain("明天");
    expect(bracketTokens).toContain("食堂");
    expect(bracketTokens).toContain("点击链接");
    expect(
      bracketTokens.some((tok) => /[，。！？、：；,.!?;:（）()【】[\]"'“”‘’]/.test(tok)),
    ).toBe(false);
  });

  it("走通第 4 课完整五步课堂（PK → 动态词库/打乱词序 → 4页图解 → 攻防/实验室/Python → 汇报）", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ml?lesson=naive-bayes"]}>
        <MLLearningPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(
        "只统计每个词出现的概率就能拦截诈骗短信——一旦遇到从未见过的生词或「不要点击」这类否定句，朴素贝叶斯为何会失灵？",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/校园反诈短信防火墙：6 条真假通知人机 PK/)).toBeInTheDocument();
    expect(screen.getByText(/含“校园卡”或“领取”就拦截/)).toBeInTheDocument();

    // Step 1 -> Step 2 + word-order shuffle check
    fireEvent.click(screen.getByRole("button", { name: /进入 ② 小组探究/ }));
    expect(screen.getByText(/动态反诈词库工作台/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /一键打乱词序/ }));
    expect(screen.getByText(/差值 Δ = 0\.0%/)).toBeInTheDocument();

    // Step 2 -> Step 3 (Lexicon Spectrum -> Stepper -> Alpha=20 -> Red-team dilution)
    fireEvent.click(screen.getByRole("button", { name: /进入 ③ 理论讲解/ }));
    expect(screen.getByText(/词库极性光谱/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /2. 贝叶斯乘法链/ }));
    fireEvent.click(screen.getByRole("button", { name: /单步推演/ }));
    fireEvent.click(screen.getByRole("button", { name: /3. 生词零概率雪崩/ }));
    fireEvent.click(screen.getByRole("button", { name: /ALPHA = 20/ }));
    fireEvent.click(screen.getByRole("button", { name: /4. 朴素假设边界/ }));
    fireEvent.click(screen.getByRole("button", { name: /\+ 塞入 2 个正常校园词/ }));

    // Step 3 -> Step 4
    fireEvent.click(screen.getByRole("button", { name: /进入 ④ 试验探究/ }));

    // Level 1: fix zero-prob with alpha=1
    fireEvent.click(screen.getByRole("button", { name: "设为 α=1" }));
    fireEvent.click(screen.getByRole("button", { name: /启动平滑拆弹验证/ }));

    // Level 2: patch corpus & verify (with 2x2 confusion matrix)
    fireEvent.click(screen.getByRole("button", { name: /关卡 2/ }));
    fireEvent.click(screen.getByRole("button", { name: /注入 2 条「冒充班主任」反伪装训练样本/ }));
    fireEvent.click(screen.getByRole("button", { name: /验证反伪装防火墙/ }));

    // Lab log + prior slider + 2x2 matrix + LabLogCompareStrip
    fireEvent.click(screen.getByRole("button", { name: /反诈防火墙实验室/ }));
    expect(screen.getByLabelText("实验室先验概率")).toBeInTheDocument();
    expect(screen.getByText(/测试集 2×2 混淆矩阵/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /记入反诈对比台账/ }));
    fireEvent.change(screen.getByLabelText("实验室先验概率"), { target: { value: "0.7" } });
    fireEvent.click(screen.getByRole("button", { name: /记入反诈对比台账/ }));
    expect(screen.getByLabelText("基准实验 A")).toBeInTheDocument();
    expect(screen.getByLabelText("对比实验 B")).toBeInTheDocument();

    // Python arena + Sandbox
    fireEvent.click(screen.getByRole("button", { name: /真 Python 代码接管/ }));
    fireEvent.click(screen.getByRole("button", { name: /自由 Python 试验场/ }));
    expect(screen.getByRole("button", { name: /运行我的 Python 实验/ })).toBeInTheDocument();

    // Step 5 Report + sub-tab jump verification
    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));
    expect(screen.getByText(/破零概率✓/)).toBeInTheDocument();
    expect(screen.getByText(/反伪装✓/)).toBeInTheDocument();
    expect(screen.getByText(/当堂微检验（5 题/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getByDisplayValue(/破零概率✓/)).toBeInTheDocument();
    expect(screen.getAllByDisplayValue(/【实测数据】/).length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByDisplayValue(/【我们的结论】：/).length).toBeGreaterThanOrEqual(3);

    fireEvent.click(screen.getByRole("button", { name: "去编程" }));
    expect(screen.getByRole("button", { name: /自由 Python 试验场/ })).toBeInTheDocument();
  });
});
