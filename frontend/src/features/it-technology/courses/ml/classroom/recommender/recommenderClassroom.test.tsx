/**
 * 第 10 课《协同过滤推荐系统：猜你喜欢》单元测试与五步课堂流程冒烟测试
 */

import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import MLLearningPage from "../../LearningPage";
import { RecommenderLesson } from "./RecommenderLesson";
import {
  DEFAULT_CURRENT_RATINGS,
  REC_CHALLENGE,
  REC_DEFAULT_OPTIONS,
  REC_ITEMS,
  REC_PRESETS,
  REC_QUIZ_QUESTIONS,
  REC_USERS,
  analyzeColdStart,
  compareMetricPairs,
  evaluateRecommender,
  findNeighbors,
  matrixFillRate,
  predictUserRating,
  recommendForUser,
  similarity,
} from "./recommenderEngine";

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

describe("第 10 课 recommenderEngine 核心数学与教学规律", () => {
  it("评分矩阵、共同评分与余弦相似度符合课堂设定", () => {
    expect(REC_USERS).toHaveLength(12);
    expect(REC_ITEMS).toHaveLength(11);
    expect(matrixFillRate(REC_USERS)).toBeCloseTo(74.24, 1);

    const u01 = REC_USERS.find((user) => user.id === "U01")!;
    const sim = similarity(DEFAULT_CURRENT_RATINGS, u01.ratings, "cosine");
    expect(sim.sharedCount).toBe(4);
    expect(sim.score).toBeCloseTo(1, 3);

    const u06 = REC_USERS.find((user) => user.id === "U06")!;
    const cosine = similarity(DEFAULT_CURRENT_RATINGS, u06.ratings, "cosine");
    const pearson = similarity(DEFAULT_CURRENT_RATINGS, u06.ratings, "pearson");
    expect(cosine.score).toBeGreaterThan(0.8);
    expect(pearson.score).toBe(0);

    const noOverlap = similarity(
      [5, null, null, null, null, null, null, null, null, null, null],
      [null, null, null, null, null, null, null, null, null, null, null],
      "cosine",
    );
    expect(noOverlap.score).toBe(0);
    expect(noOverlap.sharedCount).toBe(0);
  });

  it("Top-K 邻居与隐藏评分预测可复现", () => {
    const neighbors = findNeighbors(
      DEFAULT_CURRENT_RATINGS,
      REC_USERS,
      REC_DEFAULT_OPTIONS,
    );
    expect(neighbors[0].user.id).toBe("U01");
    expect(neighbors[0].similarity).toBeCloseTo(1, 3);
    expect(neighbors.map((neighbor) => neighbor.user.id)).toEqual(
      expect.arrayContaining(["U01", "U02", "U10"]),
    );

    const prediction = predictUserRating(
      DEFAULT_CURRENT_RATINGS,
      REC_USERS,
      3,
      REC_DEFAULT_OPTIONS,
    );
    expect(prediction.predicted).toBeCloseTo(3.66, 1);
    expect(prediction.fallback).toBe(false);
    expect(prediction.neighborCount).toBeGreaterThanOrEqual(2);

    const result = recommendForUser(
      DEFAULT_CURRENT_RATINGS,
      REC_USERS,
      REC_DEFAULT_OPTIONS,
    );
    expect(REC_ITEMS[result.recommendations[0].itemIndex].title).toBe(
      "舌尖上的中国",
    );
    expect(result.recommendations[0].predicted).toBeCloseTo(3.66, 1);
    expect(result.diversityPct).toBeGreaterThan(50);
  });

  it("冷启动：新用户没有可靠邻居，新物品没有评分无法推荐", () => {
    const cold = analyzeColdStart();
    expect(cold.newUserNeighbors).toHaveLength(0);
    expect(cold.newUserFallbackCount).toBeGreaterThan(0);
    expect(cold.newItemCount).toBe(0);
    expect(cold.newItemRecommendable).toBe(false);
    expect(cold.fillRatePct).toBeLessThan(80);
  });

  it("相似度度量对「老好人」给出不同答案，Pearson 能识别无偏好波动", () => {
    const pairs = compareMetricPairs(DEFAULT_CURRENT_RATINGS, [
      "U01",
      "U06",
      "U02",
    ]);
    const u06 = pairs.find((pair) => pair.userId === "U06")!;
    expect(u06.cosine).toBeGreaterThan(0.8);
    expect(u06.pearson).toBe(0);
    const u01 = pairs.find((pair) => pair.userId === "U01")!;
    expect(u01.pearson).toBeGreaterThan(0.9);
  });

  it("离线评估：用户 CF 在合适 K 下优于物品均分基线，K=1 反而更差", () => {
    const k3 = evaluateRecommender(
      { ...REC_DEFAULT_OPTIONS, metric: "cosine", k: 3 },
      "user",
    );
    expect(k3.rmse).toBeLessThan(k3.baselineRmse);
    expect(k3.hitRatePct).toBeGreaterThan(50);
    expect(k3.sampleCount).toBeGreaterThan(80);

    const k1 = evaluateRecommender(
      { ...REC_DEFAULT_OPTIONS, metric: "cosine", k: 1 },
      "user",
    );
    expect(k1.rmse).toBeGreaterThan(k1.baselineRmse);
  });

  it("评分预言家：K=3 余弦可通过，Jaccard 因只看重叠而误差偏大", () => {
    const stats = {
      averages: REC_ITEMS.map(() => null),
      counts: REC_ITEMS.map(() => 1),
    };
    const cosinePreds = REC_CHALLENGE.hiddenItems.map((itemIndex) =>
      predictUserRating(
        REC_CHALLENGE.visibleRatings,
        REC_USERS,
        itemIndex,
        { ...REC_DEFAULT_OPTIONS, k: 3 },
        stats,
      ),
    );
    const cosineMae =
      cosinePreds.reduce(
        (sum, prediction, index) =>
          sum +
          Math.abs(
            (prediction.predicted ?? 3) - REC_CHALLENGE.hiddenTruth[index],
          ),
        0,
      ) / cosinePreds.length;
    expect(cosineMae).toBeLessThanOrEqual(0.75);

    const jaccardPreds = REC_CHALLENGE.hiddenItems.map((itemIndex) =>
      predictUserRating(
        REC_CHALLENGE.visibleRatings,
        REC_USERS,
        itemIndex,
        { ...REC_DEFAULT_OPTIONS, metric: "jaccard", k: 3 },
        stats,
      ),
    );
    const jaccardMae =
      jaccardPreds.reduce(
        (sum, prediction, index) =>
          sum +
          Math.abs(
            (prediction.predicted ?? 3) - REC_CHALLENGE.hiddenTruth[index],
          ),
        0,
      ) / jaccardPreds.length;
    expect(jaccardMae).toBeGreaterThan(1);
  });

  it("信息茧房画像开启多样性重排显著提升多样性，且离线评估 User-CF 响应多样性开关而 Item-CF 不受影响", () => {
    const bubblePreset = REC_PRESETS.find((p) => p.key === "filter-bubble")!;
    const bubbleNormal = recommendForUser(
      bubblePreset.ratings,
      REC_USERS,
      REC_DEFAULT_OPTIONS,
    );
    const bubbleDiverse = recommendForUser(bubblePreset.ratings, REC_USERS, {
      ...REC_DEFAULT_OPTIONS,
      diversify: true,
    });
    expect(bubbleNormal.diversityPct).toBeLessThanOrEqual(60);
    expect(bubbleDiverse.diversityPct - bubbleNormal.diversityPct).toBeGreaterThanOrEqual(20);

    const k3 = evaluateRecommender(
      { ...REC_DEFAULT_OPTIONS, metric: "cosine", k: 3, diversify: false },
      "user",
    );
    const k3Div = evaluateRecommender(
      { ...REC_DEFAULT_OPTIONS, metric: "cosine", k: 3, diversify: true },
      "user",
    );
    expect(k3Div.diversityPct).toBeGreaterThan(k3.diversityPct);

    const itemBase = evaluateRecommender(
      { ...REC_DEFAULT_OPTIONS, k: 3, diversify: false },
      "item",
    );
    const itemDiv = evaluateRecommender(
      { ...REC_DEFAULT_OPTIONS, k: 3, diversify: true },
      "item",
    );
    expect(itemDiv.diversityPct).toBe(itemBase.diversityPct);
  });

  it("随堂微检验包含 5 道结构完整的单选题且不存在最长选项偏好", () => {
    expect(REC_QUIZ_QUESTIONS).toHaveLength(5);
    let strictlyLongestCount = 0;
    REC_QUIZ_QUESTIONS.forEach((question) => {
      expect(question.options.length).toBeGreaterThanOrEqual(4);
      expect(
        question.options.some((option) => option.key === question.answer),
      ).toBe(true);
      expect(question.explanation.length).toBeGreaterThan(20);
      const maxLen = Math.max(...question.options.map((opt) => opt.text.length));
      const longestOptions = question.options.filter((opt) => opt.text.length === maxLen);
      if (longestOptions.length === 1 && longestOptions[0].key === question.answer) {
        strictlyLongestCount += 1;
      }
    });
    expect(strictlyLongestCount).toBeLessThanOrEqual(2);
  });
});

describe("第 10 课五步动态课堂完整交互流", () => {
  it(
    "走通 ①猜评分 → ②改评分看推荐 → ③四页图解 → ④双关卡/评估台/Python → ⑤汇报",
    () => {
      localStorage.clear();
      const onMarkComplete = vi.fn();
      render(
        <RecommenderLesson completed={false} onMarkComplete={onMarkComplete} />,
      );

      // ① 核心问题常驻锚定 + 猜评分：选 4 星并提交，真实评分 4 星
      expect(
        screen.getByText(
          "仅凭大家的打分记录就能算出「猜你喜欢」——不同相似度度量、邻居数 K 与冷启动/热榜偏置，怎样塑造你的推荐列表？",
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/只看你的 5 个评分/),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "4 ★" }));
      fireEvent.click(
        screen.getByRole("button", { name: /提交猜测并揭晓 AI 预测/ }),
      );
      expect(screen.getAllByText(/真实 4 ★/).length).toBeGreaterThan(0);
      fireEvent.click(
        screen.getByRole("button", { name: /它找到与你评分相似的同学/ }),
      );
      fireEvent.click(
        screen.getByRole("button", { name: /进入 ② 小组探究/ }),
      );

      // ② 改评分、换度量、K、中心化与多样性
      expect(
        screen.getByText(/改一条评分，看灵魂搭子与推荐榜/),
      ).toBeInTheDocument();
      expect(
        screen.getAllByText(/用户 × 物品评分矩阵/).length,
      ).toBeGreaterThan(0);
      fireEvent.click(screen.getByRole("button", { name: /热血运动派/ }));
      expect(
        screen.getByRole("button", { name: /热血运动派/ }).className,
      ).toContain("ws-color-primary-soft");
      fireEvent.click(screen.getByRole("button", { name: "Pearson" }));
      fireEvent.change(screen.getByLabelText("邻居数 K 滑块"), {
        target: { value: "5" },
      });
      fireEvent.click(screen.getByRole("button", { name: /减去个人均分/ }));
      fireEvent.click(
        screen.getByRole("button", { name: /多样性重排 Top-5/ }),
      );
      fireEvent.click(
        screen.getByRole("button", { name: "给星际远征打2分" }),
      );
      fireEvent.change(screen.getByPlaceholderText(/记录改评分后/), {
        target: { value: "评分改变后邻居和推荐榜都变了。" },
      });
      fireEvent.click(
        screen.getByRole("button", { name: /进入 ③ 理论讲解/ }),
      );

      // ③ 四页理论
      expect(screen.getByText(/4 页互动图解/)).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole("button", { name: /2\. 邻居评分如何加权/ }),
      );
      expect(screen.getByText(/预测公式（基于用户）/)).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("理论页邻居数 K 滑块"), {
        target: { value: "5" },
      });
      fireEvent.click(screen.getByRole("button", { name: /中心化/ }));

      fireEvent.click(
        screen.getByRole("button", { name: /3\. 余弦 \/ Pearson \/ Jaccard/ }),
      );
      expect(screen.getByText(/老好人陷阱/)).toBeInTheDocument();

      fireEvent.click(
        screen.getByRole("button", { name: /4\. 冷启动、热榜与信息茧房/ }),
      );
      fireEvent.click(screen.getByRole("button", { name: /新物品冷启动/ }));
      expect(screen.getAllByText(/天文观测夜/).length).toBeGreaterThan(0);
      expect(screen.getByText(/不可以/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "热榜与信息茧房" }));
      expect(screen.getByText(/默认多样性/)).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole("button", { name: /进入 ④ 试验探究/ }),
      );

      // ④ 关卡 1：评分预言家
      fireEvent.click(
        screen.getByRole("button", { name: /推荐参数（余弦 · K=3）/ }),
      );
      fireEvent.click(
        screen.getByRole("button", { name: /提交预测并揭晓真值/ }),
      );
      expect(screen.getByText(/MAE = /)).toBeInTheDocument();
      expect(screen.getByText(/已通关：最佳 MAE/)).toBeInTheDocument();

      // 关卡 2：冷启动急诊室
      fireEvent.click(
        screen.getByRole("button", { name: /关卡 2 · 冷启动急诊室/ }),
      );
      fireEvent.click(
        screen.getByRole("button", { name: /C\.先用全站热榜兜底/ }),
      );
      fireEvent.click(
        screen.getByRole("button", { name: /B\.用内容标签、专家评分/ }),
      );
      fireEvent.click(
        screen.getByRole("button", { name: /B\.加入多样性重排、探索流量/ }),
      );
      fireEvent.click(screen.getByRole("button", { name: /提交三例会诊/ }));
      expect(screen.getByText(/冷启动急诊室已通关/)).toBeInTheDocument();

      // 评估台与台账 + 控制变量对照
      fireEvent.click(screen.getByRole("button", { name: /推荐系统评估台/ }));
      expect(screen.getByText(/离线评估：留一法/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /按当前参数评估/ }));
      fireEvent.click(screen.getByRole("button", { name: /记入对照台账/ }));
      expect(screen.getByText(/推荐台账（1）/)).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("实验台邻居数 K 滑块"), {
        target: { value: "5" },
      });
      fireEvent.click(screen.getByRole("button", { name: /按当前参数评估/ }));
      fireEvent.click(screen.getByRole("button", { name: /记入对照台账/ }));
      expect(screen.getByText(/推荐台账（2）/)).toBeInTheDocument();
      expect(screen.getByText(/控制变量对照/)).toBeInTheDocument();

      // Python
      fireEvent.click(
        screen.getByRole("button", { name: /真 Python 代码接管/ }),
      );
      expect(screen.getByText(/手算余弦相似度/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /自由 Python 试验场/ }));
      expect(
        screen.getByRole("button", { name: /运行我的 Python 实验/ }),
      ).toBeInTheDocument();

      fireEvent.click(
        screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }),
      );

      // ⑤ 汇报
      expect(screen.getByText(/当堂微检验（5 题/)).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole("button", { name: /回填实测数据框架/ }),
      );
      expect(
        screen.getAllByDisplayValue(/【实测数据】/).length,
      ).toBeGreaterThanOrEqual(3);
      expect(
        screen.getAllByDisplayValue(/【我们的结论】/).length,
      ).toBeGreaterThanOrEqual(3);
      const answeredQuestions = new Set<string>();
      for (const option of Array.from(
        document.querySelectorAll<HTMLButtonElement>("[data-quiz-option]"),
      )) {
        const questionId = option.dataset.questionId;
        if (!questionId || answeredQuestions.has(questionId)) continue;
        answeredQuestions.add(questionId);
        fireEvent.click(option);
      }
      fireEvent.click(
        screen.getByRole("button", { name: /完成本课并同步进度/ }),
      );
      expect(onMarkComplete).toHaveBeenCalledTimes(1);
    },
    30000,
  );

  it("通过 /it-technology/ml?lesson=recommender 路由加载第 10 课", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ml?lesson=recommender"]}>
        <MLLearningPage />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText(/第 10 课 · 协同过滤推荐/, undefined, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByText(/只看你的 5 个评分/)).toBeInTheDocument();
  });
});