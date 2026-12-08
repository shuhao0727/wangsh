/**
 * 第 9 课《Q-Learning 强化学习：迷宫寻宝》单元测试与五步课堂流程冒烟测试
 */

import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import MLLearningPage from "../../LearningPage";
import { QLearningLesson } from "./QLearningLesson";
import {
  BANDIT_EPSILON_SCAN,
  Q_DEFAULT_TRAIN_CONFIG,
  Q_LAB_MAZE_DEFAULTS,
  Q_LEARNING_QUIZ_QUESTIONS,
  bfsOptimalPath,
  buildLabQMaze,
  buildQMaze,
  scanBanditEpsilons,
  simulateBandit,
  summarizeTrainingOutcome,
  tdUpdate,
  trainQLearning,
} from "./qLearningEngine";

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

describe("第 9 课 qLearningEngine 核心数学与教学规律", () => {
  it("迷宫解析与 BFS 最短路径符合课堂设定", () => {
    const school = buildQMaze("school");
    expect(school.startIndex).toBe(2 * 7 + 1);
    expect(school.goalIndex).toBe(5 * 7 + 6);
    expect(school.trapIndices).toHaveLength(1);
    expect(bfsOptimalPath(school).steps).toBe(8);

    const cliff = buildQMaze("cliff");
    expect(cliff.trapIndices).toHaveLength(10);
    expect(bfsOptimalPath(cliff).steps).toBe(13);

    const hack = buildQMaze("hack");
    expect(hack.coinIndices).toHaveLength(2);
    expect(bfsOptimalPath(hack).steps).toBe(12);

    const sparse = buildQMaze("sparse");
    expect(bfsOptimalPath(sparse).steps).toBe(28);

    const windy = buildQMaze("cliff").runtime;
    expect(windy.slipChance).toBe(0);
  });

  it("时序差分更新公式与折扣视野", () => {
    const update = tdUpdate(0, -0.2, 2.0, 0.2, 0.9);
    expect(update.target).toBeCloseTo(1.6, 8);
    expect(update.tdError).toBeCloseTo(1.6, 8);
    expect(update.updatedQ).toBeCloseTo(0.32, 8);

    const converged = tdUpdate(0.32, -0.2, 2.0, 1.0, 0.9);
    expect(converged.updatedQ).toBeCloseTo(1.6, 8);
  });

  it("默认平衡参数能在校园迷宫学会 8 步最优捷径，快照从不会到会", () => {
    const result = trainQLearning(buildQMaze("school"), {
      ...Q_DEFAULT_TRAIN_CONFIG,
      episodes: 200,
    });
    expect(result.successRatePct).toBeGreaterThanOrEqual(90);
    expect(result.successStepsAvg).toBeCloseTo(8, 0);
    expect(result.optimalSteps).toBe(8);
    expect(result.firstSuccessEpisode).not.toBeNull();
    expect(result.snapshots.length).toBeGreaterThan(3);
    expect(result.snapshots[0].greedyReachesGoal).toBe(false);
    expect(result.snapshots[result.snapshots.length - 1].greedyReachesGoal).toBe(true);
    expect(summarizeTrainingOutcome(result).kind).toBe("optimal");
  });

  it("γ=0 时终点奖励传不回起点，贪心策略失败", () => {
    const result = trainQLearning(buildQMaze("school"), {
      ...Q_DEFAULT_TRAIN_CONFIG,
      gamma: 0,
      episodes: 200,
    });
    expect(result.successRatePct).toBeLessThan(50);
    expect(summarizeTrainingOutcome(result).kind).toBe("myopic");
  });

  it("金币无限刷且无步数成本会诱发奖励黑客，金币仅一次或加入步数成本可修复", () => {
    const hack = buildQMaze("hack");
    const farming = trainQLearning(hack, {
      ...Q_DEFAULT_TRAIN_CONFIG,
      coinMode: "repeat",
      stepCost: 0,
      goalReward: 30,
    });
    expect(farming.successRatePct).toBeLessThan(20);
    expect(summarizeTrainingOutcome(farming).kind).toBe("reward-hack");

    const once = trainQLearning(hack, {
      ...Q_DEFAULT_TRAIN_CONFIG,
      coinMode: "once",
      stepCost: -0.2,
      goalReward: 30,
    });
    expect(once.successRatePct).toBeGreaterThanOrEqual(90);
    expect(once.successStepsAvg).toBeCloseTo(12, 0);

    const fixed = trainQLearning(hack, {
      ...Q_DEFAULT_TRAIN_CONFIG,
      coinMode: "repeat",
      stepCost: -1.5,
      goalReward: 100,
      episodes: 400,
    });
    expect(fixed.successRatePct).toBeGreaterThanOrEqual(90);
    expect(fixed.successStepsAvg).toBeCloseTo(12, 0);
  });

  it("深巷迷宫训练不足会失败，300 回合 ε=0.1 能学会 28 步长路", () => {
    const sparse = buildQMaze("sparse");
    const under = trainQLearning(sparse, {
      ...Q_DEFAULT_TRAIN_CONFIG,
      epsilon: 0.05,
      episodes: 120,
    });
    expect(under.successRatePct).toBeLessThan(90);

    const trained = trainQLearning(sparse, {
      ...Q_DEFAULT_TRAIN_CONFIG,
      epsilon: 0.1,
      episodes: 300,
    });
    expect(trained.successRatePct).toBeGreaterThanOrEqual(90);
    expect(trained.successStepsAvg).toBeLessThanOrEqual(32);
    expect(trained.optimalSteps).toBe(28);
  });

  it("ε=0 的老虎机永远只拉差门，适度的 ε 能发现好门", () => {
    const greedy = simulateBandit(0, 300, 7);
    expect(greedy.armPulls[0]).toBe(300);
    expect(greedy.armPulls[1]).toBe(0);
    expect(greedy.bestArmSharePct).toBeLessThan(5);

    const balanced = simulateBandit(0.05, 300, 7);
    expect(balanced.bestArmSharePct).toBeGreaterThan(80);
    expect(balanced.totalReward).toBeGreaterThan(greedy.totalReward);

    const scans = scanBanditEpsilons(BANDIT_EPSILON_SCAN, 300, 7);
    expect(scans).toHaveLength(BANDIT_EPSILON_SCAN.length);
    expect(scans[scans.length - 1].bestArmSharePct).toBeGreaterThan(30);
  });

  it("大风悬崖预设在推荐训练参数下能学出绕高避坑的可达贪心路径", () => {
    const windy = buildLabQMaze("windy_cliff");
    const trained = trainQLearning(windy, {
      ...Q_LAB_MAZE_DEFAULTS.windy_cliff,
      seed: 7,
    });
    expect(trained.greedyReachesGoal).toBe(true);
    expect(trained.greedyHitTrap).toBe(false);
    expect(trained.greedyPath.length).toBeGreaterThan(1);
    expect(trained.successRatePct).toBeGreaterThanOrEqual(85);
  });

  it("随堂微检验包含 5 道结构完整的单选题且不存在最长选项偏好", () => {
    expect(Q_LEARNING_QUIZ_QUESTIONS).toHaveLength(5);
    let strictlyLongestCount = 0;
    Q_LEARNING_QUIZ_QUESTIONS.forEach((question) => {
      expect(question.options.length).toBeGreaterThanOrEqual(4);
      expect(question.options.some((option) => option.key === question.answer)).toBe(true);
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

describe("第 9 课五步动态课堂完整交互流", () => {
  it(
    "走通 ①迷雾盲走 → ②参数对照 → ③四页图解 → ④双关卡/实验室/Python → ⑤汇报",
    () => {
      localStorage.clear();
      const onMarkComplete = vi.fn();
      render(<QLearningLesson completed={false} onMarkComplete={onMarkComplete} />);

      // ① 核心问题常驻锚定 + 迷雾盲走：向右 4 步、向下 3 步、再向右 1 步抵达宝藏
      expect(
        screen.getByText(
          "迷宫里没有任何老师示范路线，智能体怎样靠试错更新 Q 表走出捷径？探索率 ε、折扣因子 γ 或奖励设偏了会发生什么？",
        ),
      ).toBeInTheDocument();
      expect(screen.getByText(/迷雾盲走挑战/)).toBeInTheDocument();
      for (let i = 0; i < 4; i += 1) {
        fireEvent.click(screen.getByRole("button", { name: "向右走" }));
      }
      for (let i = 0; i < 3; i += 1) {
        fireEvent.click(screen.getByRole("button", { name: "向下走" }));
      }
      fireEvent.click(screen.getByRole("button", { name: "向右走" }));
      expect(screen.getByText(/找到宝藏！本局/)).toBeInTheDocument();

      fireEvent.click(
        screen.getByRole("button", { name: /让 AI 学 200 回合/ }),
      );
      expect(
        screen.getAllByText(/AI 学完 200 回合后的 Q 表与贪心策略/).length,
      ).toBeGreaterThan(0);
      fireEvent.click(screen.getByRole("button", { name: /进入 ② 小组探究/ }));

      // ② 小组探究
      expect(screen.getByText(/改变探索率、折扣与迷宫/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /金币老路卡死/ }));
      expect(
        screen.getAllByText(/被金币循环拐跑了/).length,
      ).toBeGreaterThan(0);
      fireEvent.click(screen.getByRole("button", { name: /短视 γ=0/ }));
      expect(
        screen.getByText(/折扣因子太小，看不到未来/),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /深巷学成/ }));
      expect(
        screen.getByRole("button", { name: /深巷学成/ }).className,
      ).toContain("ws-color-primary-soft");
      fireEvent.change(screen.getByPlaceholderText(/记录你们观察到的策略箭头变化/), {
        target: { value: "ε 太小会卡死，γ=0 看不到远处宝藏，训练回合不够也学不会长路。" },
      });
      fireEvent.click(screen.getByRole("button", { name: /进入 ③ 理论讲解/ }));

      // ③ 理论四页
      expect(screen.getByText(/4 页互动图解：MDP/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /2\. Q 表如何一步步更新/ }));
      fireEvent.click(screen.getByRole("button", { name: /单步更新/ }));
      expect(screen.getByText(/已执行 1 次单步更新/)).toBeInTheDocument();

      fireEvent.click(
        screen.getByRole("button", { name: /3\. ε-greedy：探索 vs 利用/ }),
      );
      expect(screen.getAllByText(/双门老虎机/).length).toBeGreaterThan(0);
      fireEvent.click(screen.getByRole("button", { name: "选择 ε=0" }));
      expect(screen.getByText(/永远不知道 B 门更好/)).toBeInTheDocument();

      fireEvent.click(
        screen.getByRole("button", { name: /4\. γ 折扣与奖励设计陷阱/ }),
      );
      expect(screen.getByText(/奖励黑客（reward hacking）/)).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("理论页折扣因子滑块"), {
        target: { value: "0.5" },
      });
      expect(screen.getByText(/有效视野/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /进入 ④ 试验探究/ }));

      // ④ 双关卡 + 台账 + Python
      fireEvent.click(
        screen.getByRole("button", { name: /一键推荐参数（300 回合 · ε=0.1）/ }),
      );
      fireEvent.click(screen.getByRole("button", { name: /训练并验收$/ }));
      expect(screen.getByText(/已通关：成功率/)).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /关卡 2 · 金币迷阵/ }));
      fireEvent.click(screen.getByRole("button", { name: "金币只领一次" }));
      fireEvent.click(screen.getByRole("button", { name: /-0.2 轻微/ }));
      fireEvent.click(
        screen.getByRole("button", { name: /训练并验收奖励设计/ }),
      );
      expect(screen.getByText(/已通关：金币仅一次/)).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /对照实验台/ }));
      fireEvent.click(screen.getByRole("button", { name: /按当前参数训练/ }));
      fireEvent.click(screen.getByRole("button", { name: /记入对照台账/ }));
      expect(screen.getByText(/Q-Learning 对照台账（1）/)).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("实验台探索率滑块"), {
        target: { value: "0.3" },
      });
      fireEvent.click(screen.getByRole("button", { name: /按当前参数训练/ }));
      fireEvent.click(screen.getByRole("button", { name: /记入对照台账/ }));
      expect(screen.getByText(/Q-Learning 对照台账（2）/)).toBeInTheDocument();
      expect(screen.getByText(/控制变量对照/)).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /真 Python 代码接管/ }));
      expect(screen.getByText(/ε-greedy 动作选择/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /自由 Python 试验场/ }));
      expect(
        screen.getByRole("button", { name: /运行我的 Python 实验/ }),
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));

      // ⑤ 汇报与微检验
      expect(screen.getByText(/当堂微检验（5 题/)).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole("button", { name: /回填实测数据框架/ }),
      );
      expect(screen.getAllByDisplayValue(/【实测数据】/).length).toBeGreaterThanOrEqual(3);
      expect(screen.getAllByDisplayValue(/【我们的结论】/).length).toBeGreaterThanOrEqual(3);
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

  it("通过 /it-technology/ml?lesson=q-learning 路由加载第 9 课", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ml?lesson=q-learning"]}>
        <MLLearningPage />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText(/第 9 课 · Q-Learning 强化学习/, undefined, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByText(/迷雾盲走挑战/)).toBeInTheDocument();
  });
});