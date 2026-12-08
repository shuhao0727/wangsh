/**
 * 第 11 课《典型算法竞技场：没有永远第一的算法》单元测试与五步课堂冒烟测试
 */

import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import MLLearningPage from "../../LearningPage";
import { ArenaLesson } from "./ArenaLesson";
import {
  ARENA_ALGORITHM_KEYS,
  ARENA_DATASET_KEYS,
  ARENA_DEFAULT_PARAMS,
  ARENA_QUIZ_QUESTIONS,
  crossValidateArena,
  getArenaDataset,
  majorityBaseline,
  runArena,
  trainArenaModel,
} from "./arenaEngine";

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

/** 每行预测值发生翻转的最大次数：线性模型每行至多 1 次，弯曲边界会出现多次。 */
function maxRowTransitions(boundary: number[], gridSize: number): number {
  let max = 0;
  for (let row = 0; row < gridSize; row += 1) {
    let transitions = 0;
    for (let col = 1; col < gridSize; col += 1) {
      if (
        boundary[row * gridSize + col] !==
        boundary[row * gridSize + col - 1]
      ) {
        transitions += 1;
      }
    }
    max = Math.max(max, transitions);
  }
  return max;
}

describe("第 11 课 arenaEngine 核心数学与教学规律", () => {
  it("五种数据集划分与类别比例符合设定", () => {
    expect(ARENA_DATASET_KEYS).toHaveLength(5);
    expect(ARENA_ALGORITHM_KEYS).toHaveLength(5);
    for (const key of ARENA_DATASET_KEYS) {
      const dataset = getArenaDataset(key);
      expect(dataset.trainCount).toBeGreaterThan(0);
      expect(dataset.testCount).toBeGreaterThan(0);
      expect(dataset.trainCount + dataset.testCount).toBe(dataset.points.length);
    }
    const expectedRatios: Record<string, number> = {
      linear: 50,
      moons: 50,
      circles: 55,
      noisy: 50,
      imbalanced: 15,
    };
    for (const key of ARENA_DATASET_KEYS) {
      const dataset = getArenaDataset(key);
      expect(dataset.positiveRatioPct).toBeCloseTo(expectedRatios[key], 0);
      // 类别分层后各自约 70% 进入训练集，避免某一类被整体划走。
      for (const label of [0, 1] as const) {
        const classPoints = dataset.points.filter(
          (point) => point.label === label,
        );
        const trainRatio =
          classPoints.filter((point) => point.split === "train").length /
          classPoints.length;
        expect(trainRatio).toBeGreaterThan(0.65);
        expect(trainRatio).toBeLessThan(0.75);
      }
    }
  });

  it("双月牙上逻辑回归翻车，KNN/SVM 能画出弯曲边界", () => {
    const run = runArena("moons", ["knn", "logistic", "tree", "svm"]);
    const knn = run.results.find((result) => result.algorithm === "knn")!;
    const logistic = run.results.find(
      (result) => result.algorithm === "logistic",
    )!;
    const svm = run.results.find((result) => result.algorithm === "svm")!;
    expect(knn.metrics.f1).toBeGreaterThan(95);
    expect(svm.metrics.f1).toBeGreaterThan(95);
    expect(logistic.metrics.f1).toBeLessThan(knn.metrics.f1 - 5);
    expect(run.leader.metrics.f1).toBeGreaterThan(95);
    // 边界形状：逻辑回归每行最多翻转 1 次（一条直线），KNN 能画出发夹弯。
    expect(run.results.every((result) => result.boundary.length === 40 * 40))
      .toBe(true);
    expect(maxRowTransitions(logistic.boundary, 40)).toBeLessThanOrEqual(1);
    expect(maxRowTransitions(knn.boundary, 40)).toBeGreaterThanOrEqual(2);
  });

  it("不平衡数据：全猜多数类 Accuracy 85% 但 F1 为 0，树/贝叶斯更关注少数类", () => {
    const dataset = getArenaDataset("imbalanced");
    const baseline = majorityBaseline(dataset);
    expect(baseline.accuracy).toBeCloseTo(85, 0);
    expect(baseline.f1).toBe(0);

    const run = runArena("imbalanced", ["tree", "logistic", "knn", "gnb"]);
    const tree = run.results.find((result) => result.algorithm === "tree")!;
    const logistic = run.results.find(
      (result) => result.algorithm === "logistic",
    )!;
    const gnb = run.results.find((result) => result.algorithm === "gnb")!;
    expect(tree.metrics.f1).toBeGreaterThan(80);
    expect(tree.metrics.f1).toBeGreaterThan(logistic.metrics.f1);
    expect(tree.metrics.recall).toBeGreaterThan(70);
    // 朴素贝叶斯也需真正识别少数类，而非退化成全猜多数类。
    expect(gnb.metrics.f1).toBeGreaterThan(40);
    expect(gnb.metrics.recall).toBeGreaterThan(40);
  });

  it("KNN 的 K 从 1 增到 45：训练准确率下降、过拟合差显著收窄", () => {
    const overfit = trainArenaModel("noisy", "knn", {
      ...ARENA_DEFAULT_PARAMS,
      knnK: 1,
    });
    const smoothed = trainArenaModel("noisy", "knn", {
      ...ARENA_DEFAULT_PARAMS,
      knnK: 45,
    });
    expect(overfit.metrics.trainAccuracy).toBeGreaterThan(95);
    expect(overfit.metrics.overfitGap).toBeGreaterThan(35);
    expect(smoothed.metrics.overfitGap).toBeLessThan(10);
    expect(smoothed.metrics.f1).toBeGreaterThan(60);
  });

  it("5 折交叉验证能给出均值与波动；同心圆上线性模型明显更差", () => {
    const moonsKnn = crossValidateArena("moons", "knn", ARENA_DEFAULT_PARAMS, 5);
    expect(moonsKnn.folds).toHaveLength(5);
    expect(moonsKnn.meanAccuracy).toBeGreaterThan(90);
    expect(moonsKnn.stdAccuracy).toBeLessThan(8);

    const circlesLogistic = crossValidateArena(
      "circles",
      "logistic",
      ARENA_DEFAULT_PARAMS,
      5,
    );
    expect(circlesLogistic.meanAccuracy).toBeLessThan(60);

    // 五种算法都要在 CV 路径上给出有限指标，且 overfitGap 定义自洽。
    for (const algorithm of ARENA_ALGORITHM_KEYS) {
      const cv = crossValidateArena(
        "moons",
        algorithm,
        ARENA_DEFAULT_PARAMS,
        5,
      );
      expect(cv.folds).toHaveLength(5);
      cv.folds.forEach((fold) => {
        expect(Number.isFinite(fold.accuracy)).toBe(true);
        expect(Number.isFinite(fold.f1)).toBe(true);
      });
      expect(cv.meanAccuracy).toBeGreaterThan(60);
      expect(cv.overfitGap).toBeCloseTo(
        cv.meanTrainAccuracy - cv.meanAccuracy,
        10,
      );
    }
  });

  it("随堂微检验包含 5 道结构完整的单选题且不存在最长选项偏好", () => {
    expect(ARENA_QUIZ_QUESTIONS).toHaveLength(5);
    let strictlyLongestCount = 0;
    ARENA_QUIZ_QUESTIONS.forEach((question) => {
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

describe("第 11 课五步动态课堂完整交互流", () => {
  it(
    "走通 ①押翻车 → ②五算法 PK → ③四页图解 → ④双关卡/评估台/Python → ⑤汇报",
    () => {
      localStorage.clear();
      const onMarkComplete = vi.fn();
      render(<ArenaLesson completed={false} onMarkComplete={onMarkComplete} />);

      // ① 核心问题常驻锚定 + 押逻辑回归翻车
      expect(
        screen.getByText(
          "面对线性、同心圆、高噪和不平衡等截然不同的数据分布，真的存在「永远第一」的万能算法吗？选型时最该盯住什么证据？",
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/算法世界杯：押一个会在双月牙上翻车的模型/),
      ).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole("button", { name: /逻辑回归/ }),
      );
      fireEvent.click(
        screen.getByRole("button", { name: /提交押注并揭晓真实 F1/ }),
      );
      expect(screen.getByText(/双月牙真实排行榜/)).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole("button", { name: /进入 ② 小组探究/ }),
      );

      // ② 五算法同场
      expect(
        screen.getByText(/五个算法同场竞技/),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "同心圆" }));
      fireEvent.click(
        screen.getByRole("button", { name: /易过拟合/ }),
      );
      fireEvent.change(screen.getByLabelText("KNN 的 K滑块"), {
        target: { value: "31" },
      });
      fireEvent.change(screen.getByPlaceholderText(/记录换数据集后冠军的变化/), {
        target: { value: "换数据后冠军会变，复杂模型不一定稳。" },
      });
      fireEvent.click(
        screen.getByRole("button", { name: /进入 ③ 理论讲解/ }),
      );

      // ③ 四页图解
      expect(screen.getByText(/4 页互动图解/)).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole("button", { name: /2\. 边界复杂度/ }),
      );
      expect(screen.getAllByText(/过拟合差/).length).toBeGreaterThan(0);

      fireEvent.click(
        screen.getByRole("button", { name: /3\. Accuracy 陷阱/ }),
      );
      expect(screen.getAllByText(/多数类基线/).length).toBeGreaterThan(0);

      fireEvent.click(
        screen.getByRole("button", { name: /4\. 交叉验证与选型流程/ }),
      );
      expect(screen.getAllByText(/5 折交叉验证/).length).toBeGreaterThan(0);
      fireEvent.click(
        screen.getByRole("button", { name: /进入 ④ 试验探究/ }),
      );

      // ④ 关卡 1：三位客户
      fireEvent.click(
        screen.getByRole("button", { name: /逻辑回归：线性边界/ }),
      );
      fireEvent.click(
        screen.getByRole("button", { name: /RBF-SVM：核技巧/ }),
      );
      fireEvent.click(
        screen.getByRole("button", { name: /看 Recall \/ F1 与混淆矩阵/ }),
      );
      fireEvent.click(
        screen.getByRole("button", { name: /提交三位客户方案/ }),
      );
      expect(screen.getByText(/算法经纪人已通关/)).toBeInTheDocument();

      // 关卡 2：调参急救
      fireEvent.click(
        screen.getByRole("button", { name: /关卡 2 · 高噪调参急救/ }),
      );
      fireEvent.change(screen.getByLabelText("关卡 2 KNN K 滑块"), {
        target: { value: "45" },
      });
      fireEvent.click(screen.getByRole("button", { name: /提交调参方案/ }));
      expect(screen.getByText(/已通关：K=45/)).toBeInTheDocument();

      // 评估台 + 控制变量对照
      fireEvent.click(screen.getByRole("button", { name: /竞技场评估台/ }));
      fireEvent.click(screen.getByRole("button", { name: /重新训练 \+ 5 折/ }));
      fireEvent.click(screen.getByRole("button", { name: /记入竞技台账/ }));
      expect(screen.getByText(/竞技台账（1）/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "逻辑回归" }));
      fireEvent.click(screen.getByRole("button", { name: /重新训练 \+ 5 折/ }));
      fireEvent.click(screen.getByRole("button", { name: /记入竞技台账/ }));
      expect(screen.getByText(/竞技台账（2）/)).toBeInTheDocument();
      expect(screen.getByText(/控制变量对照/)).toBeInTheDocument();

      // Python
      fireEvent.click(
        screen.getByRole("button", { name: /真 Python 代码接管/ }),
      );
      expect(
        screen.getAllByText(/手算 Precision \/ Recall \/ F1/).length,
      ).toBeGreaterThan(0);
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
    45000,
  );

  it("通过 /it-technology/ml?lesson=arena 路由加载第 11 课", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ml?lesson=arena"]}>
        <MLLearningPage />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText(/第 11 课 · 算法竞技场/, undefined, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/算法世界杯：押一个会在双月牙上翻车的模型/),
    ).toBeInTheDocument();
  });
});