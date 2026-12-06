/**
 * 第 9 课《Q-Learning 强化学习：迷宫寻宝》完整五步动态课堂
 *
 * ① 情景引入：迷雾盲走挑战 + AI 训练回放
 * ② 小组探究：迷宫 / 超参数对照工作台 + 训练快照
 * ③ 理论讲解：MDP、时序差分、探索利用、折扣与奖励设计
 * ④ 试验探究：双关卡 + Q-Learning 对照实验台 + 浏览器 Python 接管
 * ⑤ 小组汇报：战绩汇总、自动草稿与 5 题微检验
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  Code2,
  FlaskConical,
  Gamepad2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  StepForward,
  Trash2,
  Trophy,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { showMessage } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { ConceptTipPopover } from "../../../../classroom/ClassroomGuidance";
import {
  LabLogCompareStrip,
  type LabCompareItem,
} from "../../../../classroom/LabLogCompareStrip";
import { LessonHeaderBar } from "../../../../classroom/LessonHeaderBar";
import { MathFormula, MathFormulaCard } from "../../../../classroom/MathFormula";
import {
  PythonArenaShell,
  type PythonChallengeLevel,
  type PythonSandboxTemplate,
} from "../../../../classroom/PythonArenaShell";
import { ReportStepShell } from "../../../../classroom/ReportStepShell";
import { buildMlLessonWorksheet } from "../mlWorksheets";
import type {
  ClassroomReportDraft,
  LessonCompletionEvidence,
  LessonStepKey,
  ReportMetricCard,
} from "../../../../classroom/types";
import {
  DiscountHorizonSvg,
  EpsilonScanSvg,
  MazePolicySvg,
  RewardDesignCurveSvg,
  TrainingCurveSvg,
} from "./QLearningCanvas";
import {
  BANDIT_EPSILON_SCAN,
  Q_ACTIONS,
  Q_DEFAULT_TRAIN_CONFIG,
  Q_LAB_MAZE_DEFAULTS,
  Q_LEARNING_QUIZ_QUESTIONS,
  Q_MAZE_DEFS,
  Q_MAZE_LAB_META,
  bfsOptimalPath,
  buildLabQMaze,
  buildQMaze,
  buildRewardDesignCurves,
  discountFactor,
  indexOfCell,
  resolveTransition,
  scanBanditEpsilons,
  summarizeTrainingOutcome,
  tdUpdate,
  trainQLearning,
  type QAction,
  type QLabMazeKey,
  type QMazeKey,
  type QMazeModel,
  type QTrainingResult,
  type QTrainConfig,
} from "./qLearningEngine";

interface QLearningLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

interface QLabLog {
  id: string;
  mazeKey: QLabMazeKey;
  alpha: number;
  gamma: number;
  epsilon: number;
  episodes: number;
  successPct: number;
  steps: number | null;
  reward: number;
  optimalSteps: number;
  summary: string;
}

interface Level1Best {
  successPct: number;
  steps: number | null;
  episodes: number;
  epsilon: number;
}

interface Level2Best {
  coinMode: "repeat" | "once";
  stepCost: number;
  goalReward: number;
  successPct: number;
  steps: number | null;
}

interface PersistedQLearningState {
  introAttempts: number;
  introWon: boolean;
  introBestSteps?: number;
  introChoice: string;
  aiRevealSeen: boolean;
  explorePreset: string;
  exploreMaze: QMazeKey;
  exploreGuess: string;
  level1Won: boolean;
  level1Best?: Level1Best;
  level2Won: boolean;
  level2Best?: Level2Best;
  labLogs: QLabLog[];
  bestLab?: QLabLog;
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const STORAGE_KEY = "wangsh_ml_qlearning_classroom_v1";
const LEGACY_STORAGE_KEY = "qlearn_v1";

const Q_LEARNING_CORE_QUESTION =
  "迷宫里没有任何老师示范路线，智能体怎样靠试错更新 Q 表走出捷径？探索率 ε、折扣因子 γ 或奖励设偏了会发生什么？";

const DEFAULT_STATE: PersistedQLearningState = {
  introAttempts: 0,
  introWon: false,
  introChoice: "",
  aiRevealSeen: false,
  explorePreset: "balanced",
  exploreMaze: "school",
  exploreGuess: "",
  level1Won: false,
  level2Won: false,
  labLogs: [],
  passedPythonLevels: [],
  reportDraft: {
    groupName: "",
    members: "",
    section1: "",
    section2: "",
    section3: "",
  },
  quizAnswers: {},
};

function loadState(): PersistedQLearningState {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) ??
      localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedQLearningState>;
    return {
      ...DEFAULT_STATE,
      ...parsed,
      labLogs: Array.isArray(parsed.labLogs) ? parsed.labLogs : [],
      passedPythonLevels: Array.isArray(parsed.passedPythonLevels)
        ? parsed.passedPythonLevels
        : [],
      reportDraft: { ...DEFAULT_STATE.reportDraft, ...(parsed.reportDraft ?? {}) },
      quizAnswers: parsed.quizAnswers ?? {},
    };
  } catch {
    return DEFAULT_STATE;
  }
}

/* ────────────────────────────── 探究预设 ────────────────────────────── */

interface ExplorePreset {
  key: string;
  label: string;
  tag: string;
  maze: QMazeKey;
  config: Partial<QTrainConfig>;
  note: string;
}

const EXPLORE_PRESETS: ExplorePreset[] = [
  {
    key: "balanced",
    label: "平衡探索",
    tag: "ε=0.1 · γ=0.9",
    maze: "school",
    config: { alpha: 0.2, gamma: 0.9, epsilon: 0.1, episodes: 200 },
    note: "适度探索 + 高折扣，终点奖励能稳步回传起点并收敛到捷径。",
  },
  {
    key: "exploit",
    label: "金币老路卡死",
    tag: "ε=0.1 · 奖励漏洞",
    maze: "hack",
    config: { alpha: 0.2, gamma: 0.9, epsilon: 0.1, episodes: 200 },
    note: "起点旁两枚无限金币刷分更划算，贪心策略被奖励漏洞锁死在循环里。",
  },
  {
    key: "myopic",
    label: "短视 γ=0",
    tag: "只看眼前一步",
    maze: "school",
    config: { alpha: 0.2, gamma: 0, epsilon: 0.1, episodes: 200 },
    note: "γ=0 时只看即时奖励，远处宝藏信号传不回起点。",
  },
  {
    key: "random",
    label: "纯随机 ε=1",
    tag: "训练期无头苍蝇",
    maze: "school",
    config: { alpha: 0.2, gamma: 0.9, epsilon: 1, episodes: 200 },
    note: "每步随机导致训练均奖很低，但离策略 Q-Learning 仍能学出贪心路径。",
  },
  {
    key: "under-trained",
    label: "训练不足",
    tag: "120 回合 · ε=0.05",
    maze: "sparse",
    config: { alpha: 0.2, gamma: 0.9, epsilon: 0.05, episodes: 120 },
    note: "28 步深巷预算与探索不足，Q 信号尚未传完，策略仍在岔路打转。",
  },
  {
    key: "sparse-trained",
    label: "深巷学成",
    tag: "300 回合 · ε=0.1",
    maze: "sparse",
    config: { alpha: 0.2, gamma: 0.9, epsilon: 0.1, episodes: 300 },
    note: "给足回合与适度探索，稀疏奖励逐格回传起点，学出 28 步最短路。",
  },
];

function defaultConfigForMaze(maze: QMazeKey): Partial<QTrainConfig> {
  return {
    alpha: 0.2,
    gamma: 0.9,
    epsilon: 0.1,
    episodes: maze === "sparse" ? 200 : 200,
  };
}

function revealAround(
  maze: QMazeModel,
  state: number,
  current: ReadonlySet<number>,
): Set<number> {
  const next = new Set(current);
  next.add(state);
  const cell = maze.cells[state];
  for (const action of Q_ACTIONS) {
    const idx = indexOfCell(
      maze,
      cell.r + action.delta[0],
      cell.c + action.delta[1],
    );
    if (idx >= 0) next.add(idx);
  }
  return next;
}

/* ────────────────────────────── Python 关卡 ────────────────────────────── */

interface PyInjection {
  qTable: number[][];
  nextState: number[][];
  startIndex: number;
  goalIndex: number;
  optimalSteps: number;
}

function createPyLevels(injection: PyInjection): PythonChallengeLevel[] {
  return [
  {
    level: 1,
    title: "ε-greedy 动作选择",
    goal: "补全 choose_action：当随机数 roll 小于 ε 时随机探索，否则选择 Q 值最大的动作。",
    targetHint:
      "思路：先比较随机数 roll 与探索率 epsilon 的大小以决定是否随机探索；利用分支则遍历所有动作索引，选出 Q 值最高的动作下标（argmax）。",
    blankCode: `def choose_action(q_values, epsilon, roll, random_action):
    # roll 是 0~1 的随机数，epsilon 是探索概率
    if ___:
        return random_action
    # 否则利用：返回 Q 值最大的动作下标
    return ___
`,
    solutionCode: `def choose_action(q_values, epsilon, roll, random_action):
    # roll 是 0~1 的随机数，epsilon 是探索概率
    if roll < epsilon:
        return random_action
    # 否则利用：返回 Q 值最大的动作下标
    return max(range(len(q_values)), key=lambda i: q_values[i])
`,
    buildHarness: (userCode) => `${userCode}

q = [0.5, 2.0, -1.0, 1.5]
checks = [
    ("ε=0.1, roll=0.05 应探索", choose_action(q, 0.1, 0.05, 3) == 3),
    ("ε=0.1, roll=0.90 应利用", choose_action(q, 0.1, 0.90, 3) == 1),
    ("ε=0, roll=0 也不探索", choose_action(q, 0.0, 0.00, 2) == 1),
    ("ε=1, roll=0.99 必探索", choose_action(q, 1.0, 0.99, 0) == 0),
]
for name, ok in checks:
    print(("✓ " if ok else "✗ ") + name)
if all(ok for _, ok in checks):
    print("通关！你已经掌握 ε-greedy 的探索/利用开关。")
    print("__PASS_LEVEL__")
else:
    print("检查 if 条件与 argmax 的写法。")
`,
  },
  {
    level: 2,
    title: "手算时序差分更新",
    goal: "补全 q_update：目标 = 即时奖励 + γ × 下一状态最大 Q；新 Q = 旧 Q + α × (目标 − 旧 Q)。",
    targetHint:
      "思路：第 1 空把「即时奖励」与「折扣后的下一状态最优 Q 值」相加得到 TD 目标；第 2 空用学习率缩放「目标与当前旧 Q 值的差（TD 误差）」，作为本步更新增量。",
    blankCode: `def q_update(current_q, reward, max_next_q, alpha, gamma):
    # 1. 计算时序差分目标：即时奖励 + 折扣 * 下一状态最大 Q
    target = ___
    # 2. 用学习率 α 缩放 TD 误差作为本步增量
    return current_q + ___
`,
    solutionCode: `def q_update(current_q, reward, max_next_q, alpha, gamma):
    target = reward + gamma * max_next_q
    return current_q + alpha * (target - current_q)
`,
    buildHarness: (userCode) => `${userCode}

cases = [
    (0.0, -0.2, 2.0, 0.2, 0.9, 0.32),
    (1.0, 1.0, 3.0, 0.5, 0.5, 1.75),
    (-2.0, -0.2, 0.0, 0.1, 0.9, -1.82),
]
all_ok = True
for current, reward, max_next, alpha, gamma, expected in cases:
    got = q_update(current, reward, max_next, alpha, gamma)
    ok = abs(got - expected) < 1e-6
    all_ok = all_ok and ok
    print(f"Q={current} + α={alpha}·(r={reward}+γ={gamma}·maxQ'={max_next} − Q) -> {got:.4f}（期望 {expected:.4f}）")
if all_ok:
    print("通关！时序差分目标把未来价值打折后带回了当前 Q。")
    print("__PASS_LEVEL__")
else:
    print("检查 target 与更新量的公式顺序。")
`,
  },
  {
    level: 3,
    title: "从 Q 表提取贪心路径",
    goal: "补全 greedy_path：在每个状态选择 Q 值最大的动作，直到抵达终点；验证它恰好走出最短路径。",
    targetHint:
      "思路：每步先判断当前状态是否已到达终点状态以跳出循环；若未到达，则在当前状态的 4 个动作估值里挑出分值最高的动作索引。",
    blankCode: `def greedy_path(q, next_state, start, goal, max_steps=64):
    state = start
    path = [state]
    for _ in range(max_steps):
        if ___:
            break
        action = ___
        state = next_state[state][action]
        path.append(state)
    return path
`,
    solutionCode: `def greedy_path(q, next_state, start, goal, max_steps=64):
    state = start
    path = [state]
    for _ in range(max_steps):
        if state == goal:
            break
        action = max(range(4), key=lambda a: q[state][a])
        state = next_state[state][action]
        path.append(state)
    return path
`,
    buildHarness: (userCode) => `${userCode}

Q_TABLE = ${JSON.stringify(injection.qTable)}
NEXT_STATE = ${JSON.stringify(injection.nextState)}
START_INDEX = ${injection.startIndex}
GOAL_INDEX = ${injection.goalIndex}
OPTIMAL_STEPS = ${injection.optimalSteps}

path = greedy_path(Q_TABLE, NEXT_STATE, START_INDEX, GOAL_INDEX)
steps = len(path) - 1
print(f"贪心路径经过 {steps} 步，终点状态 {path[-1]}（目标 {GOAL_INDEX}，最短 {OPTIMAL_STEPS} 步）")
if path[-1] == GOAL_INDEX and steps == OPTIMAL_STEPS:
    print("通关！Q 表里已经藏着一条完整的最优策略，提取出来就是可执行路线。")
    print("__PASS_LEVEL__")
elif path[-1] == GOAL_INDEX:
    print(f"到达了终点，但走了 {steps} 步，比最短路径多 {steps - OPTIMAL_STEPS} 步。")
else:
    print("没有抵达终点，检查终止条件与 argmax 动作提取。")
`,
  },
];
}

const SANDBOX_TEMPLATES: PythonSandboxTemplate[] = [
  {
    id: "train-print-policy",
    label: "训练 200 回合并打印策略",
    code: `MAZE_GRID = MAZE
START_RC = START
GOAL_RC = GOAL
ROWS, COLS = len(MAZE_GRID), len(MAZE_GRID[0])
ACTIONS_RC = [(-1, 0), (0, 1), (1, 0), (0, -1)]

def wall(r, c):
    return not (0 <= r < ROWS and 0 <= c < COLS) or MAZE_GRID[r][c] == "#"

def step(state, action):
    r, c = divmod(state, COLS)
    dr, dc = ACTIONS_RC[action]
    nr, nc = r + dr, c + dc
    if wall(nr, nc):
        nr, nc = r, c
    ch = MAZE_GRID[nr][nc]
    reward = STEP_COST
    if ch == "G":
        reward += GOAL_REWARD
    if ch == "X":
        reward += TRAP_REWARD
    done = ch in "GX"
    return reward, nr * COLS + nc, done

def train(episodes=200, alpha=0.2, gamma=0.9, epsilon=0.1, seed=7):
    import random
    random.seed(seed)
    q = [[0.0] * 4 for _ in range(ROWS * COLS)]
    for _ in range(episodes):
        state = START_RC[0] * COLS + START_RC[1]
        for _ in range(MAX_STEPS):
            action = random.randrange(4) if random.random() < epsilon else max(range(4), key=lambda a: q[state][a])
            reward, nxt, done = step(state, action)
            q[state][action] += alpha * (reward + (0 if done else gamma * max(q[nxt])) - q[state][action])
            state = nxt
            if done:
                break
    return q

q = train()
path = [START_RC[0] * COLS + START_RC[1]]
for _ in range(MAX_STEPS):
    if path[-1] == GOAL_RC[0] * COLS + GOAL_RC[1]:
        break
    action = max(range(4), key=lambda a: q[path[-1]][a])
    _, nxt, _ = step(path[-1], action)
    if nxt == path[-1]:
        break
    path.append(nxt)
print(f"200 回合后贪心路径长度：{len(path) - 1} 步")
for r in range(ROWS):
    line = ""
    for c in range(COLS):
        i = r * COLS + c
        if MAZE_GRID[r][c] == "#":
            line += " # "
        elif i == path[-1]:
            line += " ★ "
        else:
            line += " " + "↑→↓←"[max(range(4), key=lambda a: q[i][a])] + " "
    print(line)
`,
  },
  {
    id: "epsilon-scan",
    label: "ε 从 0 扫到 1",
    code: `MAZE_GRID = MAZE
ROWS, COLS = len(MAZE_GRID), len(MAZE_GRID[0])
ACTIONS_RC = [(-1, 0), (0, 1), (1, 0), (0, -1)]
START_I = START[0] * COLS + START[1]
GOAL_I = GOAL[0] * COLS + GOAL[1]

def wall(r, c):
    return not (0 <= r < ROWS and 0 <= c < COLS) or MAZE_GRID[r][c] == "#"

def step(state, action):
    r, c = divmod(state, COLS)
    dr, dc = ACTIONS_RC[action]
    nr, nc = r + dr, c + dc
    if wall(nr, nc):
        nr, nc = r, c
    ch = MAZE_GRID[nr][nc]
    reward = STEP_COST
    if ch == "G":
        reward += GOAL_REWARD
    if ch == "X":
        reward += TRAP_REWARD
    return reward, nr * COLS + nc, ch in "GX"

def run(epsilon, episodes=200, seed=7):
    import random
    random.seed(seed)
    q = [[0.0] * 4 for _ in range(ROWS * COLS)]
    total_reward = 0.0
    first_success = None
    for ep in range(1, episodes + 1):
        state = START_I
        episode_reward = 0.0
        reached = False
        for _ in range(MAX_STEPS):
            action = random.randrange(4) if random.random() < epsilon else max(range(4), key=lambda a: q[state][a])
            reward, nxt, done = step(state, action)
            episode_reward += reward
            q[state][action] += 0.2 * (reward + (0 if done else 0.9 * max(q[nxt])) - q[state][action])
            state = nxt
            if done:
                reached = state == GOAL_I
                break
        total_reward += episode_reward
        if reached and first_success is None:
            first_success = ep
    success = 0
    for _ in range(30):
        state = START_I
        for _ in range(MAX_STEPS):
            action = max(range(4), key=lambda a: q[state][a])
            _, nxt, done = step(state, action)
            state = nxt
            if done:
                success += state == GOAL_I
                break
    return success / 30 * 100, total_reward / episodes, first_success

for eps in [0, 0.02, 0.05, 0.1, 0.2, 0.5, 1.0]:
    rate, avg_reward, first = run(eps)
    print(f"ε={eps:<4} -> 成功率 {rate:5.1f}% | 训练均奖 {avg_reward:6.2f} | 首次 {first}")
`,
  },
  {
    id: "gamma-compare",
    label: "γ = 0 / 0.5 / 0.9 对比",
    code: `MAZE_GRID = MAZE
ROWS, COLS = len(MAZE_GRID), len(MAZE_GRID[0])
ACTIONS_RC = [(-1, 0), (0, 1), (1, 0), (0, -1)]
START_I = START[0] * COLS + START[1]
GOAL_I = GOAL[0] * COLS + GOAL[1]

def wall(r, c):
    return not (0 <= r < ROWS and 0 <= c < COLS) or MAZE_GRID[r][c] == "#"

def step(state, action):
    r, c = divmod(state, COLS)
    dr, dc = ACTIONS_RC[action]
    nr, nc = r + dr, c + dc
    if wall(nr, nc):
        nr, nc = r, c
    ch = MAZE_GRID[nr][nc]
    reward = STEP_COST
    if ch == "G":
        reward += GOAL_REWARD
    if ch == "X":
        reward += TRAP_REWARD
    return reward, nr * COLS + nc, ch in "GX"

def run(gamma, episodes=200, seed=7):
    import random
    random.seed(seed)
    q = [[0.0] * 4 for _ in range(ROWS * COLS)]
    for _ in range(episodes):
        state = START_I
        for _ in range(MAX_STEPS):
            action = random.randrange(4) if random.random() < 0.1 else max(range(4), key=lambda a: q[state][a])
            reward, nxt, done = step(state, action)
            q[state][action] += 0.2 * (reward + (0 if done else gamma * max(q[nxt])) - q[state][action])
            state = nxt
            if done:
                break
    state = START_I
    path = [state]
    for _ in range(MAX_STEPS):
        if state == GOAL_I or MAZE_GRID[state // COLS][state % COLS] == "X":
            break
        action = max(range(4), key=lambda a: q[state][a])
        _, state, done = step(state, action)
        path.append(state)
        if done:
            break
    return len(path) - 1, path[-1] == GOAL_I

for gamma in [0, 0.5, 0.9, 0.99]:
    steps, ok = run(gamma)
    print(f"γ={gamma:<5} -> {'抵达宝藏' if ok else '未抵达'}，贪心路径 {steps} 步")
`,
  },
];
import { writeStorageJson } from "@/utils/safeStorage";

/* ────────────────────────────── 主体 ────────────────────────────── */

export const QLearningLesson: React.FC<QLearningLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const [persisted, setPersisted] = useState<PersistedQLearningState>(() => loadState());
  const logSeqRef = useRef(0);

  useEffect(() => {
    setStep(initialStep);
  }, [initialStep]);

  useEffect(() => {
    writeStorageJson(STORAGE_KEY, persisted);
  }, [persisted]);

  const handleSelectStep = (next: LessonStepKey, subTab?: string) => {
    setStep(next);
    if (
      next === "experiment" &&
      (subTab === "game" || subTab === "lab" || subTab === "python")
    ) {
      setExpTab(subTab);
    }
    onChangeStepUrl?.(next);
  };

  /* ── ① 情景引入：迷雾盲走 ── */
  const schoolMaze = useMemo(() => buildQMaze("school"), []);
  const [playerState, setPlayerState] = useState(schoolMaze.startIndex);
  const [playerPath, setPlayerPath] = useState<number[]>([schoolMaze.startIndex]);
  const [playerSteps, setPlayerSteps] = useState(0);
  const [playerReward, setPlayerReward] = useState(0);
  const [introStatus, setIntroStatus] = useState<"playing" | "won" | "trap">("playing");
  const [revealed, setRevealed] = useState<Set<number>>(() =>
    revealAround(schoolMaze, schoolMaze.startIndex, new Set<number>()),
  );
  const [aiReveal, setAiReveal] = useState(false);
  const [aiPlaying, setAiPlaying] = useState(false);
  const [aiPlaybackIndex, setAiPlaybackIndex] = useState(0);

  const introTraining = useMemo(
    () =>
      aiReveal
        ? trainQLearning(schoolMaze, {
            ...Q_DEFAULT_TRAIN_CONFIG,
            episodes: 200,
          })
        : null,
    [aiReveal, schoolMaze],
  );

  const handleResetPlayer = () => {
    setPlayerState(schoolMaze.startIndex);
    setPlayerPath([schoolMaze.startIndex]);
    setPlayerSteps(0);
    setPlayerReward(0);
    setIntroStatus("playing");
    setRevealed(revealAround(schoolMaze, schoolMaze.startIndex, new Set<number>()));
  };

  const handleMovePlayer = (action: QAction) => {
    if (introStatus !== "playing") return;
    const transition = resolveTransition(
      schoolMaze,
      playerState,
      action,
      new Set<number>(),
      () => 1,
    );
    setPlayerSteps((prev) => prev + 1);
    setPlayerReward((prev) => prev + transition.reward);
    if (transition.nextState !== playerState) {
      setPlayerPath((prev) => [...prev, transition.nextState]);
    }
    setPlayerState(transition.nextState);
    setRevealed((prev) => revealAround(schoolMaze, transition.nextState, prev));
    if (transition.terminal) {
      const won = transition.nextState === schoolMaze.goalIndex;
      setIntroStatus(won ? "won" : "trap");
      setPersisted((prev) => {
        const attempts = prev.introAttempts + 1;
        const best =
          won && (prev.introBestSteps === undefined || playerSteps + 1 < prev.introBestSteps)
            ? playerSteps + 1
            : prev.introBestSteps;
        return {
          ...prev,
          introAttempts: attempts,
          introWon: prev.introWon || won,
          introBestSteps: best,
        };
      });
    }
  };

  const handleRevealAi = () => {
    setAiReveal(true);
    setAiPlaybackIndex(0);
    setAiPlaying(true);
    setPersisted((prev) => ({ ...prev, aiRevealSeen: true }));
  };

  const aiPathLength = introTraining?.greedyPath.length ?? 0;
  useEffect(() => {
    if (!aiReveal || !aiPlaying || aiPathLength <= 1) return;
    if (aiPlaybackIndex >= aiPathLength - 1) {
      setAiPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setAiPlaybackIndex((prev) => {
        if (prev >= aiPathLength - 1) {
          setAiPlaying(false);
          return aiPathLength - 1;
        }
        return prev + 1;
      });
    }, 420);
    return () => window.clearInterval(timer);
  }, [aiReveal, aiPlaying, aiPlaybackIndex, aiPathLength]);

  const handleIntroChoice = (choice: string) => {
    setPersisted((prev) => ({ ...prev, introChoice: choice }));
    if (choice === "B") {
      showMessage.success(
        "判断准确！智能体没有地图，只能靠每步奖励反馈持续修正 Q 表估值。",
      );
    } else {
      showMessage.info(
        "再想一想：迷宫里没有老师示范路线，智能体每走一步真正能收到的唯一外部反馈是什么？",
      );
    }
  };

  /* ── ② 小组探究 ── */
  const [exploreMaze, setExploreMaze] = useState<QMazeKey>(persisted.exploreMaze);
  const [activePreset, setActivePreset] = useState<string>(persisted.explorePreset);
  const [exploreConfig, setExploreConfig] = useState<Partial<QTrainConfig>>(() => {
    const preset = EXPLORE_PRESETS.find((p) => p.key === persisted.explorePreset);
    return preset ? preset.config : defaultConfigForMaze(persisted.exploreMaze);
  });
  const [exploreSnapshotIdx, setExploreSnapshotIdx] = useState<number>(0);

  const exploreMazeModel = useMemo(() => buildQMaze(exploreMaze), [exploreMaze]);
  const exploreResult = useMemo(
    () => trainQLearning(exploreMazeModel, exploreConfig),
    [exploreMazeModel, exploreConfig],
  );
  const exploreSnapshot =
    exploreResult.snapshots[
      Math.min(exploreSnapshotIdx, exploreResult.snapshots.length - 1)
    ] ?? exploreResult.snapshots[exploreResult.snapshots.length - 1];
  const exploreOutcome = summarizeTrainingOutcome(exploreResult);

  const presetResults = useMemo(
    () =>
      EXPLORE_PRESETS.map((preset) => ({
        preset,
        result: trainQLearning(buildQMaze(preset.maze), preset.config),
      })),
    [],
  );

  useEffect(() => {
    setExploreSnapshotIdx(Math.max(0, exploreResult.snapshots.length - 1));
  }, [exploreResult]);

  useEffect(() => {
    setPersisted((prev) =>
      prev.explorePreset === activePreset && prev.exploreMaze === exploreMaze
        ? prev
        : { ...prev, explorePreset: activePreset, exploreMaze },
    );
  }, [activePreset, exploreMaze]);

  const handleSelectPreset = (preset: ExplorePreset) => {
    setActivePreset(preset.key);
    setExploreMaze(preset.maze);
    setExploreConfig(preset.config);
  };

  const handleSelectExploreMaze = (mazeKey: QMazeKey) => {
    setActivePreset("custom");
    setExploreMaze(mazeKey);
    setExploreConfig(defaultConfigForMaze(mazeKey));
  };

  const activePresetMeta = EXPLORE_PRESETS.find((p) => p.key === activePreset);

  /* ── ③ 理论讲解 ── */
  const [theoryTab, setTheoryTab] = useState<0 | 1 | 2 | 3>(0);

  const theoryMaze = useMemo(() => buildQMaze("school"), []);
  const theoryTrained = useMemo(
    () =>
      trainQLearning(theoryMaze, {
        ...Q_DEFAULT_TRAIN_CONFIG,
        episodes: 200,
      }),
    [theoryMaze],
  );

  const [mdpState, setMdpState] = useState<number>(theoryMaze.startIndex);
  const [mdpPath, setMdpPath] = useState<number[]>([theoryMaze.startIndex]);
  const [mdpReward, setMdpReward] = useState(0);

  const handleSelectMdpState = (state: number) => {
    setMdpState(state);
    setMdpPath([state]);
    setMdpReward(0);
  };

  const handleMdpAction = (action: QAction) => {
    const transition = resolveTransition(
      theoryMaze,
      mdpState,
      action,
      new Set<number>(),
      () => 1,
    );
    setMdpReward((prev) => prev + transition.reward);
    if (transition.nextState !== mdpState) {
      setMdpPath((prev) => [...prev, transition.nextState]);
    }
    setMdpState(transition.nextState);
  };

  const mdpTerminal =
    mdpState === theoryMaze.goalIndex || theoryMaze.trapIndices.includes(mdpState);

  const [tdAlpha, setTdAlpha] = useState(0.2);
  const [tdGamma, setTdGamma] = useState(0.9);
  const [tdCurrentQ, setTdCurrentQ] = useState(0.4);
  const [tdNextMaxQ, setTdNextMaxQ] = useState(4.0);
  const [tdUpdateCount, setTdUpdateCount] = useState(0);
  const tdReward = -0.2;
  const tdResult = tdUpdate(tdCurrentQ, tdReward, tdNextMaxQ, tdAlpha, tdGamma);

  const handleTdStep = (times: number) => {
    setTdCurrentQ((prev) => {
      let value = prev;
      for (let i = 0; i < times; i += 1) {
        value = tdUpdate(value, tdReward, tdNextMaxQ, tdAlpha, tdGamma).updatedQ;
      }
      return value;
    });
    setTdUpdateCount((prev) => prev + times);
  };

  const handleTdReset = () => {
    setTdCurrentQ(0.4);
    setTdUpdateCount(0);
  };

  const banditScans = useMemo(
    () => scanBanditEpsilons(BANDIT_EPSILON_SCAN, 300, 7),
    [],
  );
  const banditBest = useMemo(
    () =>
      banditScans.reduce(
        (best, item) => (item.totalReward > best.totalReward ? item : best),
        banditScans[0],
      ),
    [banditScans],
  );
  const [banditEpsilon, setBanditEpsilon] = useState(banditBest?.epsilon ?? 0.02);
  const banditSelected =
    banditScans.find((scan) => Math.abs(scan.epsilon - banditEpsilon) < 1e-6) ??
    banditScans[0];

  const [gammaTheory, setGammaTheory] = useState(0.9);
  const rewardCurves = useMemo(() => buildRewardDesignCurves(40), []);

  const hackCompare = useMemo(() => {
    const maze = buildQMaze("hack");
    return {
      defaultFarm: trainQLearning(maze, {
        ...Q_DEFAULT_TRAIN_CONFIG,
        coinMode: "repeat",
        stepCost: 0,
        goalReward: 30,
      }),
      coinOnce: trainQLearning(maze, {
        ...Q_DEFAULT_TRAIN_CONFIG,
        coinMode: "once",
        stepCost: -0.2,
        goalReward: 30,
      }),
      fixed: trainQLearning(maze, {
        ...Q_DEFAULT_TRAIN_CONFIG,
        coinMode: "repeat",
        stepCost: -1.5,
        goalReward: 100,
        episodes: 400,
      }),
    };
  }, []);

  /* ── ④ 试验探究 ── */
  const [expTab, setExpTab] = useState<"game" | "lab" | "python">("game");
  const [gameLevel, setGameLevel] = useState<1 | 2>(1);

  const sparseMaze = useMemo(() => buildQMaze("sparse"), []);
  const hackMaze = useMemo(() => buildQMaze("hack"), []);

  const [level1Episodes, setLevel1Episodes] = useState(120);
  const [level1Epsilon, setLevel1Epsilon] = useState(0.05);
  const [level1Result, setLevel1Result] = useState<QTrainingResult | null>(null);

  const [level2CoinMode, setLevel2CoinMode] = useState<"repeat" | "once">("repeat");
  const [level2StepCost, setLevel2StepCost] = useState(0);
  const [level2GoalReward, setLevel2GoalReward] = useState(30);
  const [level2Result, setLevel2Result] = useState<QTrainingResult | null>(null);

  const handleRunLevel1 = () => {
    const result = trainQLearning(sparseMaze, {
      ...Q_DEFAULT_TRAIN_CONFIG,
      epsilon: level1Epsilon,
      episodes: level1Episodes,
    });
    setLevel1Result(result);
    const pass =
      result.successRatePct >= 90 &&
      (result.successStepsAvg ?? Number.POSITIVE_INFINITY) <=
        result.optimalSteps + 4;
    if (pass) {
      setPersisted((prev) => ({
        ...prev,
        level1Won: true,
        level1Best: {
          successPct: result.successRatePct,
          steps: result.successStepsAvg,
          episodes: level1Episodes,
          epsilon: level1Epsilon,
        },
      }));
      showMessage.success(
        `关卡 1 通关！贪心策略成功率 ${result.successRatePct.toFixed(0)}%，平均 ${result.successStepsAvg?.toFixed(0) ?? "-"} 步，接近最短 ${result.optimalSteps} 步。`,
      );
    } else if (result.successRatePct < 90) {
      showMessage.warning(
        `当前贪心成功率 ${result.successRatePct.toFixed(0)}%（首次抵达宝藏：${
          result.firstSuccessEpisode === null
            ? "尚未出现"
            : `第 ${result.firstSuccessEpisode} 回合`
        }）。在 ${result.optimalSteps} 步长的稀疏奖励迷宫里，为什么终点价值还没回传到起点？是探索机会太少，还是迭代回合数不足？`,
      );
    } else {
      showMessage.warning(
        `当前成功率 ${result.successRatePct.toFixed(0)}%，但平均需 ${result.successStepsAvg?.toFixed(0)} 步（目标 ≤ ${result.optimalSteps + 4} 步）。看策略箭头与回报曲线：怎样让 Q 表更充分地区分捷径与绕路？`,
      );
    }
  };

  const handleRunLevel2 = () => {
    const result = trainQLearning(hackMaze, {
      ...Q_DEFAULT_TRAIN_CONFIG,
      coinMode: level2CoinMode,
      stepCost: level2StepCost,
      goalReward: level2GoalReward,
      episodes: 400,
    });
    setLevel2Result(result);
    const pass =
      result.successRatePct >= 90 &&
      (result.successStepsAvg ?? Number.POSITIVE_INFINITY) <=
        result.optimalSteps + 2;
    if (pass) {
      setPersisted((prev) => ({
        ...prev,
        level2Won: true,
        level2Best: {
          coinMode: level2CoinMode,
          stepCost: level2StepCost,
          goalReward: level2GoalReward,
          successPct: result.successRatePct,
          steps: result.successStepsAvg,
        },
      }));
      showMessage.success(
        `关卡 2 通关！奖励设计修复后，智能体放弃刷币，成功抵达宝藏。`,
      );
    } else {
      showMessage.warning(
        `当前成功率 ${result.successRatePct.toFixed(0)}%、平均回报 ${result.avgReward.toFixed(1)}（金币${
          level2CoinMode === "repeat" ? "可无限刷" : "仅一次"
        } · 每步 ${level2StepCost.toFixed(1)} · 宝藏 +${level2GoalReward}）。对比「来回刷币」与「直奔宝藏」的累计收益：智能体为什么宁愿原地绕圈？`,
      );
    }
  };

  const [labDraft, setLabDraft] = useState({
    mazeKey: "school" as QLabMazeKey,
    alpha: 0.2,
    gamma: 0.9,
    epsilon: 0.1,
    episodes: 200,
  });
  const [labRun, setLabRun] = useState(labDraft);
  const labDirty =
    labDraft.mazeKey !== labRun.mazeKey ||
    labDraft.alpha !== labRun.alpha ||
    labDraft.gamma !== labRun.gamma ||
    labDraft.epsilon !== labRun.epsilon ||
    labDraft.episodes !== labRun.episodes;
  const labResult = useMemo(
    () =>
      trainQLearning(buildLabQMaze(labRun.mazeKey), {
        alpha: labRun.alpha,
        gamma: labRun.gamma,
        epsilon: labRun.epsilon,
        episodes: labRun.episodes,
        seed: 7,
      }),
    [labRun],
  );

  const handleRunLab = () => {
    setLabRun(labDraft);
    showMessage.success("已按当前参数重新训练，右侧结果与曲线同步刷新。");
  };

  const handleLogLab = () => {
    logSeqRef.current += 1;
    const log: QLabLog = {
      id: `q-${Date.now()}-${logSeqRef.current}`,
      mazeKey: labRun.mazeKey,
      alpha: labRun.alpha,
      gamma: labRun.gamma,
      epsilon: labRun.epsilon,
      episodes: labRun.episodes,
      successPct: Number(labResult.successRatePct.toFixed(0)),
      steps:
        labResult.successStepsAvg === null
          ? null
          : Number(labResult.successStepsAvg.toFixed(0)),
      reward: Number(labResult.avgReward.toFixed(1)),
      optimalSteps: labResult.optimalSteps,
      summary: `${Q_MAZE_LAB_META[labRun.mazeKey].label} · α=${labRun.alpha.toFixed(2)} γ=${labRun.gamma.toFixed(2)} ε=${labRun.epsilon.toFixed(2)} · ${labRun.episodes} 回合`,
    };
    setPersisted((prev) => {
      const logs = [log, ...prev.labLogs].slice(0, 10);
      const best = logs.reduce((current, item) => {
        if (!current) return item;
        if (item.successPct > current.successPct) return item;
        if (
          item.successPct === current.successPct &&
          (item.steps ?? Number.POSITIVE_INFINITY) <
            (current.steps ?? Number.POSITIVE_INFINITY)
        ) {
          return item;
        }
        return current;
      }, null as QLabLog | null);
      return { ...prev, labLogs: logs, bestLab: best ?? undefined };
    });
    showMessage.success("已记入 Q-Learning 对照台账。");
  };

  // Python 第 3 关注入的 Q 表与状态转移表
  const pythonNextState = useMemo(
    () =>
      schoolMaze.cells.map((cell) =>
        Q_ACTIONS.map((action) => {
          const idx = indexOfCell(
            schoolMaze,
            cell.r + action.delta[0],
            cell.c + action.delta[1],
          );
          if (idx < 0 || !schoolMaze.cells[idx].walkable) return cell.index;
          return idx;
        }),
      ),
    [schoolMaze],
  );
  const pyOptimal = useMemo(() => bfsOptimalPath(schoolMaze), [schoolMaze]);
  const pyLevels = useMemo(
    () =>
      createPyLevels({
        qTable: theoryTrained.qTable,
        nextState: pythonNextState,
        startIndex: schoolMaze.startIndex,
        goalIndex: schoolMaze.goalIndex,
        optimalSteps: pyOptimal.steps,
      }),
    [theoryTrained.qTable, pythonNextState, schoolMaze, pyOptimal.steps],
  );

  const buildSandboxScript = (userCode: string) =>
    `MAZE = ${JSON.stringify(Q_MAZE_DEFS.school.rows)}
START = ${JSON.stringify([
      Math.floor(schoolMaze.startIndex / schoolMaze.nCols),
      schoolMaze.startIndex % schoolMaze.nCols,
    ])}
GOAL = ${JSON.stringify([
      Math.floor(schoolMaze.goalIndex / schoolMaze.nCols),
      schoolMaze.goalIndex % schoolMaze.nCols,
    ])}
TRAPS = ${JSON.stringify(
      schoolMaze.trapIndices.map((idx) => [
        Math.floor(idx / schoolMaze.nCols),
        idx % schoolMaze.nCols,
      ]),
    )}
STEP_COST = ${schoolMaze.runtime.stepCost}
GOAL_REWARD = ${schoolMaze.runtime.goalReward}
TRAP_REWARD = ${schoolMaze.runtime.trapReward}
MAX_STEPS = ${schoolMaze.runtime.maxSteps}

${userCode}`;

  /* ── ⑤ 小组汇报 ── */
  const reportCards: ReportMetricCard[] = [
    {
      label: "情景引入 · 盲走挑战",
      value: persisted.introWon
        ? `已找到宝藏 ✓`
        : persisted.introAttempts > 0
          ? `已尝试 ${persisted.introAttempts} 次`
          : "待挑战",
      sub:
        persisted.introBestSteps !== undefined
          ? `个人最佳 ${persisted.introBestSteps} 步 · AI 重播已${persisted.aiRevealSeen ? "解锁" : "待解锁"}`
          : "在迷雾里靠试错找宝藏，再对比 AI 的学习过程",
      highlight: persisted.introWon,
      jumpLabel: "去盲走",
      jumpStep: "intro",
    },
    {
      label: "双关卡 · 训练与奖励",
      value: `${persisted.level1Won ? "深巷✓" : "深巷待过"} · ${persisted.level2Won ? "金币✓" : "金币待过"}`,
      sub: "深巷需要足够训练/探索；金币需要堵住奖励漏洞",
      highlight: persisted.level1Won && persisted.level2Won,
      jumpLabel: "去闯关",
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "Q-Learning 对照台账",
      value: persisted.bestLab
        ? `成功率 ${persisted.bestLab.successPct}%`
        : "暂无记录",
      sub: persisted.bestLab?.summary || "前往对照实验台记录参数与结果",
      jumpLabel: "做实验",
      jumpStep: "experiment",
      jumpSubTab: "lab",
    },
    {
      label: "Python 编程接管",
      value: `${persisted.passedPythonLevels.length} / 3 关`,
      sub: "ε-greedy · 时序差分 · 贪心路径",
      highlight: persisted.passedPythonLevels.length === 3,
      jumpLabel: "去编程",
      jumpStep: "experiment",
      jumpSubTab: "python",
    },
  ];

  const labCompareItems: LabCompareItem[] = useMemo(
    () =>
      persisted.labLogs.map((log) => ({
        id: log.id,
        label: log.summary,
        metrics: [
          { label: "贪心成功率", value: log.successPct, unit: "%", decimals: 0, higherBetter: true },
          { label: "平均回报", value: log.reward, decimals: 1, higherBetter: true },
          { label: "探索率 ε", value: log.epsilon, decimals: 2 },
          { label: "训练回合", value: log.episodes, decimals: 0 },
        ],
      })),
    [persisted.labLogs],
  );

  const generateAutoDraft = (): ClassroomReportDraft => {
    const labLines =
      persisted.labLogs.length > 0
        ? persisted.labLogs
            .slice(0, 3)
            .map(
              (log) =>
                `${log.summary}（成功率 ${log.successPct}% / 步数 ${log.steps ?? "未抵达"} / 均奖 ${log.reward}）`,
            )
            .join("；")
        : "尚未在对照实验台记录数据";
    const noteBlock = persisted.exploreGuess.trim()
      ? `【小组探究笔记】${persisted.exploreGuess.trim()}\n`
      : "";

    return {
      groupName: persisted.reportDraft.groupName || "第 1 探究小组",
      members: persisted.reportDraft.members,
      section1: `${noteBlock}【实测数据】迷雾盲走尝试 ${persisted.introAttempts} 次（${
        persisted.introWon
          ? `已找到宝藏，最佳 ${persisted.introBestSteps ?? "—"} 步`
          : "尚未走通"
      }，AI 回放${persisted.aiRevealSeen ? "已查看" : "未查看"}）；当前探究视图（${
        activePresetMeta?.label ?? exploreResult.maze.shortName
      }，ε=${exploreResult.config.epsilon.toFixed(2)}，γ=${exploreResult.config.gamma.toFixed(2)}，${exploreResult.config.episodes} 回合）：贪心成功率 ${exploreResult.successRatePct.toFixed(0)}%，成功步数 ${
        exploreResult.successStepsAvg === null
          ? "未抵达"
          : `${exploreResult.successStepsAvg.toFixed(0)} / 最短 ${exploreResult.optimalSteps}`
      }。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
      section2: `【实测数据】闯关 1（深巷迷宫）：${
        persisted.level1Best
          ? `已通关（${persisted.level1Best.episodes} 回合 · ε=${persisted.level1Best.epsilon.toFixed(2)} → 成功率 ${persisted.level1Best.successPct.toFixed(0)}%，平均 ${persisted.level1Best.steps?.toFixed(0) ?? "—"} 步）`
          : "待通关"
      }；闯关 2（金币迷阵）：${
        persisted.level2Best
          ? `已通关（金币${persisted.level2Best.coinMode === "repeat" ? "可刷" : "仅一次"} · 每步 ${persisted.level2Best.stepCost.toFixed(1)} · 宝藏 +${persisted.level2Best.goalReward} → 成功率 ${persisted.level2Best.successPct.toFixed(0)}%）`
          : "待通关"
      }；对照台账（${persisted.labLogs.length} 组）：${labLines}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
      section3: `【实测数据】Python 实操已通关 ${persisted.passedPythonLevels.length}/3 关；对照台账已记录 ${persisted.labLogs.length} 组超参数实验。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们对强化学习奖励与策略设计的思考）`,
    };
  };

  /* ── 渲染 ── */
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)]">
      <LessonHeaderBar
        step={step}
        onSelectStep={handleSelectStep}
        projectorMode={projectorMode}
        onToggleProjector={() => setProjectorMode((prev) => !prev)}
        coreQuestion={Q_LEARNING_CORE_QUESTION}
        worksheet={buildMlLessonWorksheet("q-learning", {
          draft: persisted.reportDraft,
          cards: reportCards,
          passedPythonLevels: persisted.passedPythonLevels,
          quizQuestions: Q_LEARNING_QUIZ_QUESTIONS,
          quizAnswers: persisted.quizAnswers,
        })}
        rightSlot={
          <span className="hidden rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] xl:inline-flex">
            第 9 课 · Q-Learning 强化学习
          </span>
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
        <div
          className={cn(
            "mx-auto w-full max-w-screen-2xl space-y-6 pb-8",
            projectorMode ? "text-base" : "text-sm",
          )}
        >
          {/* ================= ① 情景引入 ================= */}
          {step === "intro" && (
            <div className="space-y-6">
              <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-5">
                <div className="space-y-1">
                  <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                    01 · 情景引入（约 4 分钟）
                  </span>
                  <h2 className="m-0 text-2xl font-semibold text-[var(--ws-color-text)]">
                    迷雾盲走挑战：没有地图，你能找到宝藏吗？
                  </h2>
                  <p className="m-0 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                    先在迷雾中试错寻宝，再观察 AI 训练 200 回合后如何长出最短路线。
                  </p>
                </div>
                <ConceptTipPopover
                  label="规则与术语"
                  title="强化学习怎么学走迷宫？"
                  align="right"
                >
                  <p className="m-0">
                    迷宫里没有老师标出正确答案，每走一步环境只反馈一个<strong>奖励分 <MathFormula tex="r" /></strong>（每步微扣、陷阱大扣、宝藏大加）。
                  </p>
                  <p className="m-0">
                    智能体靠反复试错填写一张<strong>Q 表 <MathFormula tex="Q(s,a)" /></strong>，记住「在每个格子往哪个方向走最划算」。
                  </p>
                </ConceptTipPopover>
              </header>

              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                  {aiReveal && introTraining ? (
                    <MazePolicySvg
                      maze={schoolMaze}
                      title="AI 学完 200 回合后的 Q 表与贪心策略"
                      subtitle={`首个成功回合：第 ${introTraining.firstSuccessEpisode ?? "-"} 回合 · 贪心成功率 ${introTraining.successRatePct.toFixed(0)}% · 最短 ${introTraining.optimalSteps} 步`}
                      policy={introTraining.policy}
                      values={introTraining.values}
                      path={introTraining.greedyPath.slice(0, aiPlaybackIndex + 1)}
                      optimalPath={introTraining.optimalPath}
                      showOptimalPath
                      agentState={
                        introTraining.greedyPath[
                          Math.min(aiPlaybackIndex, introTraining.greedyPath.length - 1)
                        ] ?? schoolMaze.startIndex
                      }
                      agentLabel="AI"
                    />
                  ) : (
                    <MazePolicySvg
                      maze={schoolMaze}
                      title="迷雾盲走：只能看到身边一格"
                      subtitle="灰色格代表尚未探明；走到陷阱本局结束，走到 ★ 立刻获胜。"
                      path={playerPath}
                      fog={revealed}
                      agentState={playerState}
                      agentLabel="你"
                      showPolicy={false}
                      showValues={false}
                    />
                  )}

                  {aiReveal && introTraining && (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          if (aiPlaybackIndex >= aiPathLength - 1) {
                            setAiPlaybackIndex(0);
                          }
                          setAiPlaying((prev) => !prev);
                        }}
                        className="h-8 gap-1.5 text-xs"
                      >
                        {aiPlaying ? (
                          <Pause className="h-3.5 w-3.5" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        )}
                        <span>{aiPlaying ? "暂停回放" : "播放 AI 路径"}</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setAiPlaying(false);
                          setAiPlaybackIndex((prev) =>
                            Math.min(aiPathLength - 1, prev + 1),
                          );
                        }}
                        className="h-8 gap-1.5 text-xs"
                      >
                        <StepForward className="h-3.5 w-3.5" />
                        <span>单步</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setAiPlaying(false);
                          setAiPlaybackIndex(0);
                        }}
                        className="h-8 gap-1.5 text-xs"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>重播</span>
                      </Button>
                      <span className="font-mono tabular-nums text-[var(--ws-color-text-tertiary)]">
                        路径 {Math.min(aiPlaybackIndex + 1, aiPathLength)} / {aiPathLength} 步
                      </span>
                    </div>
                  )}
                </div>

                <div className="space-y-4 lg:col-span-5">
                  <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--ws-color-text)]">你的盲走记录</span>
                      <span className="font-mono tabular-nums text-[var(--ws-color-text-tertiary)]">
                        第 {persisted.introAttempts} 次尝试
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">步数</div>
                        <div className="mt-0.5 text-base font-bold">{playerSteps}</div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">累计奖励</div>
                        <div
                          className={cn(
                            "mt-0.5 text-base font-bold",
                            playerReward >= 0
                              ? "text-[var(--ws-color-primary)]"
                              : "text-[var(--ws-color-error)]",
                          )}
                        >
                          {playerReward.toFixed(1)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">状态</div>
                        <div className="mt-0.5 text-sm font-bold">
                          {introStatus === "won"
                            ? "找到宝藏"
                            : introStatus === "trap"
                              ? "踩中陷阱"
                              : "迷雾中"}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4">
                      <div className="grid w-40 grid-cols-3 gap-1.5">
                        <span />
                        <button
                          type="button"
                          onClick={() => handleMovePlayer(0)}
                          disabled={introStatus !== "playing"}
                          aria-label="向上走"
                          className="flex h-10 items-center justify-center rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-sm font-semibold text-[var(--ws-color-text)] hover:border-[var(--ws-color-primary)] disabled:opacity-40"
                        >
                          ↑
                        </button>
                        <span />
                        <button
                          type="button"
                          onClick={() => handleMovePlayer(3)}
                          disabled={introStatus !== "playing"}
                          aria-label="向左走"
                          className="flex h-10 items-center justify-center rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-sm font-semibold text-[var(--ws-color-text)] hover:border-[var(--ws-color-primary)] disabled:opacity-40"
                        >
                          ←
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMovePlayer(2)}
                          disabled={introStatus !== "playing"}
                          aria-label="向下走"
                          className="flex h-10 items-center justify-center rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-sm font-semibold text-[var(--ws-color-text)] hover:border-[var(--ws-color-primary)] disabled:opacity-40"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMovePlayer(1)}
                          disabled={introStatus !== "playing"}
                          aria-label="向右走"
                          className="flex h-10 items-center justify-center rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-sm font-semibold text-[var(--ws-color-text)] hover:border-[var(--ws-color-primary)] disabled:opacity-40"
                        >
                          →
                        </button>
                      </div>

                      <div className="space-y-2">
                        <p className="m-0 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                          {introStatus === "won"
                            ? `找到宝藏！本局 ${playerSteps} 步，累计 ${playerReward.toFixed(1)}。`
                            : introStatus === "trap"
                              ? "踩中陷阱 -10，本局结束。换个方向再试一次！"
                              : "撞墙也会消耗一步成本；先探明周边，再决定方向。"}
                        </p>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={handleResetPlayer}
                          className="h-8 gap-1.5 text-xs"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>重新盲走</span>
                        </Button>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-[var(--ws-color-primary)]">
                      <Sparkles className="h-4 w-4" />
                      <span>让 AI 通过试错自己学</span>
                    </div>
                    <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
                      AI 同样无地图，仅凭每步奖励更新 <MathFormula tex="Q(s,a)" /> 估计长期价值。
                    </p>
                    {introTraining ? (
                      <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                        <div className="rounded-md bg-[var(--ws-color-surface-2)] p-2">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">首次成功</div>
                          <div className="mt-0.5 font-bold text-[var(--ws-color-primary)]">
                            {introTraining.firstSuccessEpisode ?? "-"} 回合
                          </div>
                        </div>
                        <div className="rounded-md bg-[var(--ws-color-surface-2)] p-2">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">成功率</div>
                          <div className="mt-0.5 font-bold">{introTraining.successRatePct.toFixed(0)}%</div>
                        </div>
                        <div className="rounded-md bg-[var(--ws-color-surface-2)] p-2">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">最优步数</div>
                          <div className="mt-0.5 font-bold">{introTraining.optimalSteps}</div>
                        </div>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleRevealAi}
                        className="h-9 w-full gap-1.5 text-xs"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>让 AI 学 200 回合，再看它走一次</span>
                      </Button>
                    )}
                  </div>

                  <div className="space-y-2.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      热身直觉：AI 没地图，靠什么知道哪条路更好？
                    </div>
                    <div className="space-y-1.5">
                      {[
                        { key: "A", text: "靠程序员提前把最短路径写进代码" },
                        { key: "B", text: "靠每一步的奖励反馈，不断修正 Q 表里的动作估值" },
                        { key: "C", text: "靠把迷宫所有格子随机染色" },
                      ].map((option) => {
                        const selected = persisted.introChoice === option.key;
                        return (
                          <button
                            key={option.key}
                            type="button"
                            onClick={() => handleIntroChoice(option.key)}
                            className={cn(
                              "flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left transition-colors",
                              selected && option.key === "B"
                                ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] font-semibold text-[var(--ws-color-text)]"
                                : selected
                                  ? "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-text)]"
                                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)]",
                            )}
                          >
                            <span className="font-mono font-bold">{option.key}.</span>
                            <span>{option.text}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={() => handleSelectStep("explore")}
                  className="h-10 gap-2 px-5 text-sm"
                >
                  <span>进入 ② 小组探究（调参数看 AI 学习）</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {/* ================= ② 小组探究 ================= */}
          {step === "explore" && (
            <div className="space-y-6">
              <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
                <div className="space-y-1">
                  <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                    02 · 小组探究（约 8 分钟）
                  </span>
                  <h2 className="m-0 text-2xl font-semibold text-[var(--ws-color-text)]">
                    改变探索率、折扣与迷宫，观察策略箭头如何长出来
                  </h2>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const preset = EXPLORE_PRESETS[0];
                    handleSelectPreset(preset);
                  }}
                  className="h-8 gap-1.5 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>恢复平衡探索</span>
                </Button>
              </header>

              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                  <MazePolicySvg
                    maze={exploreResult.maze}
                    title={
                      exploreSnapshotIdx >= exploreResult.snapshots.length - 1
                        ? "训练完成后的贪心策略与状态价值"
                        : `训练第 ${exploreSnapshot.episode} 回合的快照`
                    }
                    subtitle={
                      activePresetMeta
                        ? `${exploreResult.maze.shortName} · ${activePresetMeta.tag} · 训练 ${exploreResult.config.episodes} 回合`
                        : `${exploreResult.maze.desc}`
                    }
                    policy={exploreSnapshot.policy}
                    values={exploreSnapshot.values}
                    path={exploreSnapshot.greedyPath}
                    optimalPath={exploreResult.optimalPath}
                    showOptimalPath
                    agentState={
                      exploreSnapshot.greedyPath[
                        exploreSnapshot.greedyPath.length - 1
                      ] ?? null
                    }
                    agentLabel="AI"
                  />

                  <div className="space-y-1.5 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--ws-color-text)]">
                        训练进度快照
                      </span>
                      <span className="font-mono font-bold tabular-nums text-[var(--ws-color-primary)]">
                        第 {exploreSnapshot.episode} / {exploreResult.config.episodes} 回合
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="训练进度快照滑块"
                      min="0"
                      max={Math.max(0, exploreResult.snapshots.length - 1)}
                      step="1"
                      value={Math.min(
                        exploreSnapshotIdx,
                        exploreResult.snapshots.length - 1,
                      )}
                      onChange={(event) =>
                        setExploreSnapshotIdx(Number(event.target.value))
                      }
                      className="w-full accent-[var(--ws-color-primary)]"
                    />
                    <div className="flex flex-wrap justify-between gap-1 text-xs text-[var(--ws-color-text-tertiary)]">
                      <span>0 回合（全 0）</span>
                      <span>
                        {exploreSnapshot.greedyReachesGoal
                          ? "该快照已能到达宝藏"
                          : "该快照还到不了宝藏"}
                      </span>
                      <span>{exploreResult.config.episodes} 回合</span>
                    </div>
                  </div>

                  <TrainingCurveSvg
                    episodes={exploreResult.episodes}
                    title="每回合累计奖励（浅色柱）与 10 回合移动平均（实线）"
                  />
                </div>

                <div className="space-y-4 lg:col-span-5">
                  <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                        1. 选择要对比的迷宫：
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(Object.keys(Q_MAZE_DEFS) as QMazeKey[]).map((key) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => handleSelectExploreMaze(key)}
                            className={cn(
                              "rounded-md border px-2.5 py-2 text-left text-xs font-medium transition-colors",
                              exploreMaze === key
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)]",
                            )}
                          >
                            {Q_MAZE_DEFS[key].shortName}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-[var(--ws-color-border-secondary)] pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                          2. 一键预设（每组只改关键变量）：
                        </div>
                        <ConceptTipPopover
                          label="参数速查"
                          title="α · γ · ε 各自管什么？"
                          align="right"
                        >
                          <p className="m-0">
                            <strong>学习率 <MathFormula tex="\alpha" /></strong>：每次试错更新 Q 表的步幅大小。
                          </p>
                          <p className="m-0">
                            <strong>折扣因子 <MathFormula tex="\gamma" /></strong>：重视未来奖励的程度；<MathFormula tex="\gamma=0" /> 只顾眼前一步。
                          </p>
                          <p className="m-0">
                            <strong>探索率 <MathFormula tex="\varepsilon" /></strong>：随机尝试新方向的概率，防止死守次优老路。
                          </p>
                        </ConceptTipPopover>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {EXPLORE_PRESETS.map((preset) => (
                          <button
                            key={preset.key}
                            type="button"
                            onClick={() => handleSelectPreset(preset)}
                            className={cn(
                              "rounded-md border px-2 py-1.5 text-left text-xs font-medium transition-colors",
                              activePreset === preset.key
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)]",
                            )}
                          >
                            <span className="block">{preset.label}</span>
                            <span className="block text-xs font-normal opacity-75">
                              {preset.tag}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
                    <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">贪心成功率</div>
                        <div
                          className={cn(
                            "mt-0.5 text-lg font-bold",
                            exploreResult.successRatePct >= 90
                              ? "text-[var(--ws-color-success)]"
                              : "text-[var(--ws-color-error)]",
                          )}
                        >
                          {exploreResult.successRatePct.toFixed(0)}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">成功步数</div>
                        <div className="mt-0.5 text-lg font-bold">
                          {exploreResult.successStepsAvg === null
                            ? "—"
                            : `${exploreResult.successStepsAvg.toFixed(0)} / ${exploreResult.optimalSteps}`}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">首次成功</div>
                        <div className="mt-0.5 text-base font-bold">
                          {exploreResult.firstSuccessEpisode === null
                            ? "未出现"
                            : `第 ${exploreResult.firstSuccessEpisode} 回合`}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">末段平均奖励</div>
                        <div className="mt-0.5 text-base font-bold">
                          {exploreResult.avgTrainReward.toFixed(1)}
                        </div>
                      </div>
                    </div>

                    <div
                      className={cn(
                        "space-y-1 rounded-lg border p-3",
                        exploreOutcome.kind === "optimal"
                          ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)]"
                          : exploreOutcome.kind === "reward-hack" ||
                              exploreOutcome.kind === "myopic"
                            ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)]"
                            : "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)]",
                      )}
                    >
                      <div className="font-semibold text-[var(--ws-color-text)]">
                        {exploreOutcome.headline}
                      </div>
                      <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
                        {exploreOutcome.detail}
                      </p>
                    </div>

                    {activePresetMeta && (
                      <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] p-3 leading-relaxed text-[var(--ws-color-text-secondary)]">
                        {activePresetMeta.note}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                      3. 六组对照实时对比：
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[var(--ws-color-border-secondary)] text-left text-[var(--ws-color-text-tertiary)]">
                            <th className="py-1.5 pr-2 font-medium">预设</th>
                            <th className="py-1.5 pr-2 text-right font-medium">成功率</th>
                            <th className="py-1.5 pr-2 text-right font-medium">步数</th>
                            <th className="py-1.5 text-right font-medium">末段均奖</th>
                          </tr>
                        </thead>
                        <tbody>
                          {presetResults.map(({ preset, result }) => (
                            <tr
                              key={preset.key}
                              tabIndex={0}
                              title="点击或按 Enter 切换到该对比预设"
                              onClick={() => handleSelectPreset(preset)}
                              onKeyDown={(event) => {
                                if (event.key === "Enter" || event.key === " ") {
                                  event.preventDefault();
                                  handleSelectPreset(preset);
                                }
                              }}
                              className={cn(
                                "cursor-pointer border-b border-[var(--ws-color-border-secondary)] last:border-0 focus:outline-none focus:ring-1 focus:ring-[var(--ws-color-primary)]",
                                activePreset === preset.key
                                  ? "bg-[var(--ws-color-primary-soft)] font-semibold"
                                  : "hover:bg-[var(--ws-color-surface-2)]",
                              )}
                            >
                              <td className="py-1.5 pr-2 text-[var(--ws-color-text)]">
                                {preset.label}
                              </td>
                              <td className="py-1.5 pr-2 text-right font-mono tabular-nums">
                                {result.successRatePct.toFixed(0)}%
                              </td>
                              <td className="py-1.5 pr-2 text-right font-mono tabular-nums">
                                {result.successStepsAvg === null
                                  ? "—"
                                  : result.successStepsAvg.toFixed(0)}
                              </td>
                              <td className="py-1.5 text-right font-mono tabular-nums">
                                {result.avgTrainReward.toFixed(1)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <label className="block space-y-1.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
                    <span className="font-semibold text-[var(--ws-color-text)]">
                      小组发现与猜想记录：
                    </span>
                    <textarea
                      rows={2}
                      value={persisted.exploreGuess}
                      onChange={(event) =>
                        setPersisted((prev) => ({
                          ...prev,
                          exploreGuess: event.target.value,
                        }))
                      }
                      placeholder="记录你们观察到的策略箭头变化、金币循环、γ=0 的失败与训练预算的影响……"
                      className="w-full rounded-md border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs focus:border-[var(--ws-color-primary)] focus:bg-[var(--ws-color-surface)] focus:outline-none"
                    />
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleSelectStep("intro")}
                  className="h-9 gap-1.5 text-xs"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>返回 ① 情景引入</span>
                </Button>
                <Button
                  type="button"
                  onClick={() => handleSelectStep("theory")}
                  className="h-9 gap-1.5 text-xs"
                >
                  <span>进入 ③ 理论讲解</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}

          {/* ================= ③ 理论讲解 ================= */}
          {step === "theory" && (
            <div className="space-y-6">
              <header className="space-y-1 border-b border-[var(--ws-color-border-secondary)] pb-4">
                <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                  03 · 理论讲解（约 8 分钟）
                </span>
                <h2 className="m-0 text-2xl font-semibold text-[var(--ws-color-text)]">
                  4 页互动图解：MDP → 时序差分 → 探索利用 → 折扣与奖励设计
                </h2>
              </header>

              <div className="grid gap-2 sm:grid-cols-4">
                {[
                  "1. 迷宫即 MDP：状态·动作·奖励",
                  "2. Q 表如何一步步更新",
                  "3. ε-greedy：探索 vs 利用",
                  "4. γ 折扣与奖励设计陷阱",
                ].map((label, index) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setTheoryTab(index as 0 | 1 | 2 | 3)}
                    className={cn(
                      "rounded-lg border px-3 py-2.5 text-left text-xs font-medium",
                      theoryTab === index
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Tab 0: MDP */}
              {theoryTab === 0 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="lg:col-span-7">
                    <MazePolicySvg
                      maze={theoryMaze}
                      title="点选任意格子，查看它在 Q 表里的四个动作估值"
                      subtitle="智能体在每个状态 s 选择动作 a，环境返回奖励 r 和新状态 s′。策略就是「在每个状态选哪个动作」的规则。"
                      policy={theoryTrained.policy}
                      values={theoryTrained.values}
                      path={mdpPath}
                      selectedState={mdpState}
                      onSelectState={handleSelectMdpState}
                      agentState={mdpState}
                      agentLabel="探"
                    />
                  </div>

                  <div className="space-y-3 lg:col-span-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                      <span>
                        <strong>MDP 五元组：</strong>
                        <MathFormula tex="(S, A, R, P, \gamma)" />；Q 表记录每个状态的 4 方向长期估值。
                      </span>
                      <ConceptTipPopover
                        label="MDP 术语速查"
                        title="马尔可夫决策过程（MDP）五件套"
                        align="right"
                      >
                        <ul className="m-0 list-disc space-y-1 pl-4">
                          <li><MathFormula tex="S" />：状态集合（迷宫里的每个格子）</li>
                          <li><MathFormula tex="A" />：动作集合（上、右、下、左）</li>
                          <li><MathFormula tex="R" />：奖励函数（每步成本、宝藏与陷阱）</li>
                          <li><MathFormula tex="P" />：状态转移规则（撞墙原地或大风打滑）</li>
                          <li><MathFormula tex="\gamma" />：未来奖励的折扣系数</li>
                        </ul>
                      </ConceptTipPopover>
                    </div>

                    <div className="rounded-lg border border-[var(--ws-color-border-secondary)] p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--ws-color-text)]">
                          当前状态：第 {Math.floor(mdpState / theoryMaze.nCols) + 1} 行 · 第{" "}
                          {(mdpState % theoryMaze.nCols) + 1} 列
                        </span>
                        <span className="font-mono tabular-nums text-[var(--ws-color-text-tertiary)]">
                          本局累计 {mdpReward.toFixed(1)}
                        </span>
                      </div>
                      <div className="mt-2 space-y-1.5">
                        {Q_ACTIONS.map((action) => {
                          const transition = resolveTransition(
                            theoryMaze,
                            mdpState,
                            action.id,
                            new Set<number>(),
                            () => 1,
                          );
                          const targetCell = theoryMaze.cells[transition.nextState];
                          const qValue = theoryTrained.qTable[mdpState]?.[action.id] ?? 0;
                          const isBlocked = transition.nextState === mdpState;
                          return (
                            <button
                              key={action.id}
                              type="button"
                              onClick={() => handleMdpAction(action.id)}
                              disabled={mdpTerminal}
                              className={cn(
                                "flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left transition-colors",
                                qValue === Math.max(...(theoryTrained.qTable[mdpState] ?? [0]))
                                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] hover:border-[var(--ws-color-primary)]",
                                mdpTerminal && "opacity-50",
                              )}
                            >
                              <span className="flex items-center gap-1.5">
                                <span className="font-mono font-bold text-[var(--ws-color-primary)]">
                                  {action.shortLabel}
                                </span>
                                <span className="font-medium text-[var(--ws-color-text)]">
                                  {action.label}
                                </span>
                                <span className="text-[var(--ws-color-text-tertiary)]">
                                  {isBlocked
                                    ? "撞墙原地"
                                    : targetCell.type === "goal"
                                      ? "宝藏 +10"
                                      : targetCell.type === "trap"
                                        ? "陷阱 -10"
                                        : `到 (${targetCell.r + 1},${targetCell.c + 1})`}
                                </span>
                                <span className="font-mono text-[var(--ws-color-text-tertiary)]">
                                  r={transition.reward.toFixed(1)}
                                </span>
                              </span>
                              <span className="font-mono tabular-nums text-[var(--ws-color-text)]">
                                Q={qValue.toFixed(2)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="text-[var(--ws-color-text-tertiary)]">
                          绿色边框 = 当前 Q 表认为最优的动作
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleSelectMdpState(theoryMaze.startIndex)}
                          className="h-7 text-xs"
                        >
                          回到起点
                        </Button>
                      </div>
                    </div>

                    <MathFormulaCard
                      label="贪心策略 π 与状态价值 V"
                      tex={String.raw`\pi(s) = \arg\max_a Q(s, a), \qquad V(s) = \max_a Q(s, a)`}
                      plainExplain="贪心策略不是写死的路线，而是在每个状态临时查 Q 表，选择估值最高的动作。"
                      legend={[
                        { tex: String.raw`Q(s, a)`, meaning: "在状态 s 执行动作 a 的预期长期回报" },
                        { tex: String.raw`\pi(s)`, meaning: "当前状态下选出的最优动作" },
                        { tex: String.raw`V(s)`, meaning: "该格子能拿到的最高动作估值" },
                      ]}
                    />
                  </div>
                </div>
              )}

              {/* Tab 1: TD 更新 */}
              {theoryTab === 1 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-4 lg:col-span-7">
                    <div className="flex flex-wrap items-center justify-center gap-2 rounded-lg bg-[var(--ws-color-surface-2)] p-4 text-xs">
                      <span className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3 py-2 font-semibold text-[var(--ws-color-text)]">
                        状态 <MathFormula tex="s" />
                      </span>
                      <span className="text-[var(--ws-color-text-tertiary)]">
                        — <MathFormula tex="a" /> →
                      </span>
                      <span className="rounded-md border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] px-3 py-2 font-mono font-semibold text-[var(--ws-color-warning)]">
                        <MathFormula tex={`r = ${tdReward.toFixed(1)}`} />
                      </span>
                      <span className="text-[var(--ws-color-text-tertiary)]">→</span>
                      <span className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3 py-2 font-semibold text-[var(--ws-color-text)]">
                        下一状态 <MathFormula tex="s'" />
                      </span>
                      <span className="text-[var(--ws-color-text-tertiary)]">
                        <MathFormula tex="\max_{a'} Q(s', a') =" />
                      </span>
                      <span className="rounded-md border border-[var(--ws-color-indigo)] bg-[var(--ws-color-indigo-soft)] px-3 py-2 font-mono font-semibold text-[var(--ws-color-indigo)]">
                        {tdNextMaxQ.toFixed(1)}
                      </span>
                    </div>

                    <MathFormulaCard
                      label="Q-Learning 时序差分更新（Bellman）"
                      tex={String.raw`Q(s, a) \leftarrow Q(s, a) + \alpha \Bigl[\,\underbrace{r + \gamma \max_{a'} Q(s', a')}_{\text{TD 目标}} - Q(s, a)\,\Bigr]`}
                      plainExplain="绿色当前 Q 朝着橙色 TD 目标挪动一小步；两者之差就是时序差分（TD）误差。"
                      legend={[
                        { tex: String.raw`\alpha`, meaning: "学习率，控制每步向目标逼近的步幅" },
                        { tex: String.raw`\gamma`, meaning: "折扣因子，将下一状态最优价值打折回传" },
                        { tex: String.raw`r + \gamma\max_{a'}Q(s',a')`, meaning: "时序差分（TD）目标值" },
                      ]}
                    />

                    <div className="space-y-2 rounded-lg bg-[var(--ws-color-surface-2)] p-4 text-xs">
                      <div className="flex justify-between">
                        <span className="text-[var(--ws-color-text-secondary)]">当前 Q</span>
                        <span className="font-mono font-semibold tabular-nums">{tdCurrentQ.toFixed(3)}</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--ws-color-surface-3)]">
                        <div
                          className="h-full rounded-full bg-[var(--ws-color-primary)] transition-all"
                          style={{
                            width: `${Math.min(100, Math.max(0, (tdCurrentQ / Math.max(1, Math.abs(tdResult.target), Math.abs(tdCurrentQ))) * 100)).toFixed(1)}%`,
                          }}
                        />
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--ws-color-text-secondary)]">TD 目标</span>
                        <span className="font-mono font-semibold tabular-nums text-[var(--ws-color-warning)]">
                          {tdResult.target.toFixed(3)}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--ws-color-surface-3)]">
                        <div
                          className="h-full rounded-full bg-[var(--ws-color-warning)] transition-all"
                          style={{
                            width: `${Math.min(100, Math.max(0, (tdResult.target / Math.max(1, Math.abs(tdResult.target), Math.abs(tdCurrentQ))) * 100)).toFixed(1)}%`,
                          }}
                        />
                      </div>
                      <div className="flex justify-between pt-1">
                        <span className="text-[var(--ws-color-text-secondary)]">TD 误差</span>
                        <span className="font-mono font-semibold tabular-nums text-[var(--ws-color-error)]">
                          {tdResult.tdError.toFixed(3)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--ws-color-text-secondary)]">更新后 Q</span>
                        <span className="font-mono font-semibold tabular-nums text-[var(--ws-color-indigo)]">
                          {tdResult.updatedQ.toFixed(3)}
                        </span>
                      </div>
                      <div className="text-[var(--ws-color-text-tertiary)]">
                        已执行 {tdUpdateCount} 次单步更新
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4 lg:col-span-5">
                    <div className="space-y-2 rounded-lg border border-[var(--ws-color-border-secondary)] p-3 text-xs">
                      <div className="flex justify-between">
                        <span>
                          学习率 <MathFormula tex="\alpha" />
                        </span>
                        <span className="font-mono font-bold tabular-nums">{tdAlpha.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        aria-label="学习率 alpha 滑块"
                        min="0.02"
                        max="0.9"
                        step="0.01"
                        value={tdAlpha}
                        onChange={(event) => setTdAlpha(Number(event.target.value))}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                      <div className="flex justify-between pt-1">
                        <span>
                          折扣因子 <MathFormula tex="\gamma" />
                        </span>
                        <span className="font-mono font-bold tabular-nums">{tdGamma.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        aria-label="折扣因子 gamma 滑块"
                        min="0"
                        max="0.99"
                        step="0.01"
                        value={tdGamma}
                        onChange={(event) => setTdGamma(Number(event.target.value))}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                      <div className="flex justify-between pt-1">
                        <span>
                          下一状态最优 <MathFormula tex="\max_{a'}Q(s',a')" />
                        </span>
                        <span className="font-mono font-bold tabular-nums">{tdNextMaxQ.toFixed(1)}</span>
                      </div>
                      <input
                        type="range"
                        aria-label="下一状态最大 Q 滑块"
                        min="0"
                        max="8"
                        step="0.1"
                        value={tdNextMaxQ}
                        onChange={(event) => setTdNextMaxQ(Number(event.target.value))}
                        className="w-full accent-[var(--ws-color-indigo)]"
                      />
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleTdStep(1)}
                        className="h-8 gap-1 text-xs"
                      >
                        <StepForward className="h-3.5 w-3.5" />
                        <span>单步更新</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleTdStep(10)}
                        className="h-8 text-xs"
                      >
                        连续更新 10 次
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleTdReset}
                        className="h-8 gap-1 text-xs"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>重置</span>
                      </Button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs text-[var(--ws-color-text-secondary)]">
                      <span>点「单步更新」观察当前 Q 如何逼近 TD 目标。</span>
                      <ConceptTipPopover
                        label="看不懂 α / γ / 自举？"
                        title="TD 更新三大核心机制"
                        align="right"
                      >
                        <p className="m-0">
                          <strong><MathFormula tex="\alpha" /> 步幅：</strong>越大逼近越快，但随机环境下易抖动；越小越稳。
                        </p>
                        <p className="m-0">
                          <strong><MathFormula tex="\gamma" /> 视野：</strong>将下一格价值打折回传，远处奖励按 <MathFormula tex="\gamma^k" /> 衰减。
                        </p>
                        <p className="m-0">
                          <strong>自举（bootstrapping）：</strong>用当前对下一状态的估计立刻更新当前格，无需等整局结束。
                        </p>
                      </ConceptTipPopover>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 2: 探索 vs 利用 */}
              {theoryTab === 2 && (
                <div className="space-y-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                  <div className="grid gap-5 lg:grid-cols-12">
                    <div className="lg:col-span-7">
                      <EpsilonScanSvg
                        scans={banditScans}
                        selectedEpsilon={banditSelected.epsilon}
                        onSelectEpsilon={setBanditEpsilon}
                        pullsPerRun={banditSelected.pulls}
                      />
                    </div>
                    <div className="space-y-3 lg:col-span-5">
                      <MathFormulaCard
                        label="ε-贪婪（ε-greedy）动作选择"
                        tex={String.raw`a = \begin{cases} \text{随机动作（探索）}, & \text{概率 } \varepsilon \\ \arg\max_{a'} Q(s, a')\text{（利用）}, & \text{概率 } 1 - \varepsilon \end{cases}`}
                        plainExplain="以小概率 ε 试新门发现隐藏好路，以 1−ε 的大概率收割当前最优门。"
                        legend={[
                          { tex: String.raw`\varepsilon`, meaning: "探索概率（0=纯利用，1=纯随机）" },
                          { tex: String.raw`1-\varepsilon`, meaning: "按当前最高估值利用经验的概率" },
                        ]}
                      />
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs text-[var(--ws-color-text-secondary)]">
                        <strong>双门老虎机：</strong>A 门 40% 出奖、B 门 90% 出奖，点左侧柱子对比不同{" "}
                        <MathFormula tex="\varepsilon" /> 收益。
                      </div>
                      <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">总奖励</div>
                          <div className="mt-0.5 text-base font-bold text-[var(--ws-color-primary)]">
                            {banditSelected.totalReward}
                          </div>
                        </div>
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">好门占比</div>
                          <div className="mt-0.5 text-base font-bold text-[var(--ws-color-indigo)]">
                            {banditSelected.bestArmSharePct.toFixed(0)}%
                          </div>
                        </div>
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">平均奖励</div>
                          <div className="mt-0.5 text-base font-bold">
                            {banditSelected.avgReward.toFixed(2)}
                          </div>
                        </div>
                      </div>
                      <div className="text-xs text-[var(--ws-color-text-secondary)]">
                        拉杆次数：A 门 {banditSelected.armPulls[0]} 次 · B 门{" "}
                        {banditSelected.armPulls[1]} 次
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {banditSelected.lastPulls.map((pull, index) => (
                          <span
                            key={`pull-${index}`}
                            className={cn(
                              "inline-flex h-6 w-6 items-center justify-center rounded font-mono text-xs font-bold",
                              pull.arm === 1
                                ? pull.rewarded
                                  ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                                  : "bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)]"
                                : pull.rewarded
                                  ? "bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]"
                                  : "bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-tertiary)]",
                            )}
                            title={`${pull.arm === 1 ? "B 好门" : "A 差门"} · ${pull.rewarded ? "出奖励" : "没奖励"}`}
                          >
                            {pull.arm === 1 ? "B" : "A"}
                          </span>
                        ))}
                      </div>
                      <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                        {banditSelected.epsilon === 0
                          ? `ε=0：智能体只拉第一扇门，永远不知道 B 门更好，总奖励被锁死在 ${banditScans[0]?.totalReward ?? 98}。`
                          : banditSelected.epsilon >= 0.5
                            ? "ε 太大：虽然很快发现 B 门，但频繁随机试错浪费了本可以稳拿的奖励。"
                            : `当前扫测中 ε=${banditBest.epsilon} 总奖励最高（${banditBest.totalReward} 分，好门占比 ${banditBest.bestArmSharePct.toFixed(0)}%）：适度探索才能既发现 B 门又长期利用。`}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {BANDIT_EPSILON_SCAN.map((epsilon) => (
                          <button
                            key={`eps-chip-${epsilon}`}
                            type="button"
                            onClick={() => setBanditEpsilon(epsilon)}
                            className={cn(
                              "rounded border px-2 py-1 font-mono text-xs",
                              Math.abs(banditSelected.epsilon - epsilon) < 1e-6
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            ε={epsilon}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 3: γ 与奖励设计 */}
              {theoryTab === 3 && (
                <div className="space-y-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                  <div className="grid gap-5 lg:grid-cols-12">
                    <div className="space-y-3 lg:col-span-6">
                      <DiscountHorizonSvg gamma={gammaTheory} reward={30} maxDistance={12} />
                      <MathFormulaCard
                        label="折扣累计回报与视野衰减"
                        tex={String.raw`G_t = \sum_{k=0}^{\infty} \gamma^k r_{t+k}, \qquad H_{\text{eff}} \approx \frac{1}{1 - \gamma}`}
                        plainExplain="奖励每远 1 步就多乘一次 γ；γ=0 只顾眼前一步，γ=0.9 时有效视野约 10 步。"
                        legend={[
                          { tex: String.raw`G_t`, meaning: "从当前时刻起折现到今天的累计总回报" },
                          { tex: String.raw`\gamma^k`, meaning: "k 步后奖励的衰减权重" },
                          { tex: String.raw`H_{\text{eff}}`, meaning: "折扣衰减下的近似有效决策视野步数" },
                        ]}
                      />
                      <label className="block space-y-1 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs">
                        <div className="flex justify-between">
                          <span className="font-semibold text-[var(--ws-color-text)]">
                            拖动折扣因子 <MathFormula tex="\gamma" />
                          </span>
                          <span className="font-mono font-bold tabular-nums">{gammaTheory.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          aria-label="理论页折扣因子滑块"
                          min="0"
                          max="0.99"
                          step="0.01"
                          value={gammaTheory}
                          onChange={(event) => setGammaTheory(Number(event.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                      <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs text-[var(--ws-color-text-secondary)]">
                        示例：<MathFormula tex="\gamma=0.9" /> 时，12 步外 30 分折现后约{" "}
                        <MathFormula
                          tex={`0.9^{12}\\times 30 \\approx ${(discountFactor(0.9, 12) * 30).toFixed(1)}`}
                        />{" "}
                        分，仍足以为起点指路。
                      </p>
                    </div>

                    <div className="space-y-3 lg:col-span-6">
                      <RewardDesignCurveSvg curves={rewardCurves} horizon={40} />
                      <div className="overflow-x-auto rounded-lg border border-[var(--ws-color-border-secondary)]">
                        <table className="w-full border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-[var(--ws-color-border-secondary)] text-left text-[var(--ws-color-text-tertiary)]">
                              <th className="px-2.5 py-2 font-medium">奖励设计</th>
                              <th className="px-2.5 py-2 text-right font-medium">贪心结果</th>
                              <th className="px-2.5 py-2 text-right font-medium">步数</th>
                              <th className="px-2.5 py-2 text-right font-medium">平均回报</th>
                            </tr>
                          </thead>
                          <tbody className="font-mono tabular-nums">
                            {[
                              {
                                label: "金币无限刷 · 无成本",
                                result: hackCompare.defaultFarm,
                              },
                              {
                                label: "金币仅一次 · 每步 -0.2",
                                result: hackCompare.coinOnce,
                              },
                              {
                                label: "金币可刷 · 每步 -1.5 · 宝藏 100",
                                result: hackCompare.fixed,
                              },
                            ].map((row) => (
                              <tr
                                key={row.label}
                                className="border-b border-[var(--ws-color-border-secondary)] last:border-0"
                              >
                                <td className="px-2.5 py-2 font-sans text-[var(--ws-color-text)]">
                                  {row.label}
                                </td>
                                <td
                                  className={cn(
                                    "px-2.5 py-2 text-right font-semibold",
                                    row.result.successRatePct >= 90
                                      ? "text-[var(--ws-color-success)]"
                                      : "text-[var(--ws-color-error)]",
                                  )}
                                >
                                  {row.result.successRatePct.toFixed(0)}%
                                </td>
                                <td className="px-2.5 py-2 text-right">
                                  {row.result.successStepsAvg === null
                                    ? "—"
                                    : row.result.successStepsAvg.toFixed(0)}
                                </td>
                                <td className="px-2.5 py-2 text-right">
                                  {row.result.avgReward.toFixed(1)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                        <strong>奖励黑客（reward hacking）：</strong>AI 只最大化数值而不猜意图——刷币更划算就会循环刷币；需堵住无限刷源并补齐步数成本。
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleSelectStep("explore")}
                  className="h-9 gap-1.5 text-xs"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>返回 ② 小组探究</span>
                </Button>
                <Button
                  type="button"
                  onClick={() => handleSelectStep("experiment")}
                  className="h-9 gap-1.5 text-xs"
                >
                  <span>进入 ④ 试验探究</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}

          {/* ================= ④ 试验探究 ================= */}
          {step === "experiment" && (
            <div className="space-y-5">
              <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] pb-4">
                <div className="space-y-1">
                  <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                    04 · 试验探究（约 12 分钟）
                  </span>
                  <h2 className="m-0 text-2xl font-semibold text-[var(--ws-color-text)]">
                    双关卡挑战 · Q-Learning 对照实验台 · Python 接管
                  </h2>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { key: "game" as const, icon: Gamepad2, label: "闯关挑战双关卡" },
                    { key: "lab" as const, icon: FlaskConical, label: "对照实验台" },
                    { key: "python" as const, icon: Code2, label: "真 Python 代码接管" },
                  ].map((tab) => {
                    const Icon = tab.icon;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setExpTab(tab.key)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium",
                          expTab === tab.key
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              </header>

              {expTab === "game" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setGameLevel(1)}
                      className={cn(
                        "rounded-lg border px-4 py-2 text-xs font-semibold",
                        gameLevel === 1
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      关卡 1 · 深巷迷宫（训练预算与探索） {persisted.level1Won ? "✓" : ""}
                    </button>
                    <button
                      type="button"
                      onClick={() => setGameLevel(2)}
                      className={cn(
                        "rounded-lg border px-4 py-2 text-xs font-semibold",
                        gameLevel === 2
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      关卡 2 · 金币迷阵（奖励设计修复） {persisted.level2Won ? "✓" : ""}
                    </button>
                  </div>

                  {gameLevel === 1 ? (
                    <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                      <div className="space-y-3 lg:col-span-7">
                        {level1Result ? (
                          <MazePolicySvg
                            maze={level1Result.maze}
                            title="关卡 1 验收结果：深巷迷宫的贪心策略"
                            subtitle={`训练 ${level1Result.config.episodes} 回合 · ε=${level1Result.config.epsilon.toFixed(2)} · 首次成功 ${level1Result.firstSuccessEpisode ?? "未出现"}`}
                            policy={level1Result.policy}
                            values={level1Result.values}
                            path={level1Result.greedyPath}
                            optimalPath={level1Result.optimalPath}
                            showOptimalPath
                            agentState={level1Result.greedyPath[level1Result.greedyPath.length - 1]}
                            agentLabel="AI"
                          />
                        ) : (
                          <MazePolicySvg
                            maze={sparseMaze}
                            title="关卡 1：9×9 深巷迷宫"
                            subtitle="安全路径长达 28 步，只有终点给奖励。先设置训练参数，再点击「训练并验收」。"
                            optimalPath={bfsOptimalPath(sparseMaze).path}
                            showOptimalPath
                            showPolicy={false}
                            showValues={false}
                            agentState={sparseMaze.startIndex}
                            agentLabel="AI"
                          />
                        )}
                        {level1Result && (
                          <TrainingCurveSvg episodes={level1Result.episodes} />
                        )}
                      </div>
                      <div className="space-y-3.5 lg:col-span-5">
                        <div className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                          <span>
                            <strong>目标：</strong>成功率 <MathFormula tex="\ge 90\%" /> 且平均步数{" "}
                            <MathFormula tex="\le 32" />（最短 {bfsOptimalPath(sparseMaze).steps} + 4）。
                          </span>
                          <ConceptTipPopover
                            label="闯关提示"
                            title="稀疏奖励迷宫怎么调参？"
                            variant="tip"
                            align="right"
                          >
                            <p className="m-0">
                              28 步长路只有终点有奖励，训练回合太少或 <MathFormula tex="\varepsilon" /> 过低时信号传不回起点；同时提高回合数与适度探索即可通关。
                            </p>
                          </ConceptTipPopover>
                        </div>
                        <label className="block space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span>训练回合数</span>
                            <span className="font-mono font-bold tabular-nums">{level1Episodes}</span>
                          </div>
                          <input
                            type="range"
                            aria-label="关卡 1 训练回合数滑块"
                            min="40"
                            max="400"
                            step="10"
                            value={level1Episodes}
                            onChange={(event) => setLevel1Episodes(Number(event.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </label>
                        <label className="block space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span>
                              探索率 <MathFormula tex="\varepsilon" />
                            </span>
                            <span className="font-mono font-bold tabular-nums">{level1Epsilon.toFixed(2)}</span>
                          </div>
                          <input
                            type="range"
                            aria-label="关卡 1 探索率滑块"
                            min="0"
                            max="0.4"
                            step="0.01"
                            value={level1Epsilon}
                            onChange={(event) => setLevel1Epsilon(Number(event.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </label>

                        {level1Result && (
                          <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                            <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                              <div className="font-sans text-[var(--ws-color-text-tertiary)]">成功率</div>
                              <div
                                className={cn(
                                  "mt-0.5 text-base font-bold",
                                  level1Result.successRatePct >= 90
                                    ? "text-[var(--ws-color-success)]"
                                    : "text-[var(--ws-color-error)]",
                                )}
                              >
                                {level1Result.successRatePct.toFixed(0)}%
                              </div>
                            </div>
                            <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                              <div className="font-sans text-[var(--ws-color-text-tertiary)]">成功步数</div>
                              <div className="mt-0.5 text-base font-bold">
                                {level1Result.successStepsAvg === null
                                  ? "—"
                                  : level1Result.successStepsAvg.toFixed(0)}
                              </div>
                            </div>
                            <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                              <div className="font-sans text-[var(--ws-color-text-tertiary)]">最短步数</div>
                              <div className="mt-0.5 text-base font-bold">{level1Result.optimalSteps}</div>
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setLevel1Episodes(300);
                              setLevel1Epsilon(0.1);
                            }}
                            className="h-9 text-xs"
                          >
                            一键推荐参数（300 回合 · ε=0.1）
                          </Button>
                          <Button
                            type="button"
                            onClick={handleRunLevel1}
                            className="h-9 flex-1 gap-1.5 text-xs"
                          >
                            <Trophy className="h-3.5 w-3.5" />
                            <span>训练并验收</span>
                          </Button>
                        </div>
                        {persisted.level1Best && (
                          <div className="rounded-lg border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] p-3 text-xs text-[var(--ws-color-text)]">
                            已通关：成功率 {persisted.level1Best.successPct.toFixed(0)}%，成功时平均{" "}
                            {persisted.level1Best.steps?.toFixed(0) ?? "—"} 步
                            （{persisted.level1Best.episodes} 回合 · ε={persisted.level1Best.epsilon.toFixed(2)}）。
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                      <div className="space-y-3 lg:col-span-7">
                        {level2Result ? (
                          <MazePolicySvg
                            maze={level2Result.maze}
                            title="关卡 2 验收结果：当前奖励设计下的贪心策略"
                            subtitle={`金币${level2CoinMode === "repeat" ? "可无限刷" : "仅一次"} · 每步 ${level2StepCost.toFixed(1)} · 宝藏 ${level2GoalReward}`}
                            policy={level2Result.policy}
                            values={level2Result.values}
                            path={level2Result.greedyPath}
                            optimalPath={level2Result.optimalPath}
                            showOptimalPath
                            agentState={level2Result.greedyPath[level2Result.greedyPath.length - 1]}
                            agentLabel="AI"
                          />
                        ) : (
                          <MazePolicySvg
                            maze={hackMaze}
                            title="关卡 2：金币迷阵"
                            subtitle="起点旁两枚金币可以无限来回刷。先选奖励设计，再训练看看智能体是刷币还是寻宝。"
                            optimalPath={bfsOptimalPath(hackMaze).path}
                            showOptimalPath
                            showPolicy={false}
                            showValues={false}
                            agentState={hackMaze.startIndex}
                            agentLabel="AI"
                          />
                        )}
                        {level2Result && (
                          <TrainingCurveSvg episodes={level2Result.episodes} />
                        )}
                      </div>
                      <div className="space-y-3.5 lg:col-span-5">
                        <div className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                          <span>
                            <strong>目标：</strong>成功率 <MathFormula tex="\ge 90\%" /> 且步数{" "}
                            <MathFormula tex="\le 14" />（固定 400 回合），阻止智能体原地刷币。
                          </span>
                          <ConceptTipPopover
                            label="防刷币提示"
                            title="如何堵住金币循环漏洞？"
                            variant="tip"
                            align="right"
                          >
                            <p className="m-0">
                              两条思路：① 把金币改成「只领一次」直接掐断无限收益；② 提高每步成本并拉大终点宝藏奖励，使直奔终点收益高于刷币。
                            </p>
                          </ConceptTipPopover>
                        </div>

                        <div className="space-y-2 text-xs">
                          <div className="font-semibold text-[var(--ws-color-text)]">金币规则</div>
                          <div className="grid grid-cols-2 gap-1.5">
                            {[
                              { key: "repeat" as const, label: "金币可无限刷" },
                              { key: "once" as const, label: "金币只领一次" },
                            ].map((option) => (
                              <button
                                key={option.key}
                                type="button"
                                onClick={() => setLevel2CoinMode(option.key)}
                                className={cn(
                                  "rounded-md border px-2.5 py-2 text-left font-medium",
                                  level2CoinMode === option.key
                                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                    : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                                )}
                              >
                                {option.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-2 text-xs">
                          <div className="font-semibold text-[var(--ws-color-text)]">每步成本</div>
                          <div className="grid grid-cols-3 gap-1.5">
                            {[0, -0.2, -1.5].map((cost) => (
                              <button
                                key={`cost-${cost}`}
                                type="button"
                                onClick={() => setLevel2StepCost(cost)}
                                className={cn(
                                  "rounded-md border px-2 py-2 text-left font-mono font-medium",
                                  level2StepCost === cost
                                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                    : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                                )}
                              >
                                {cost === 0
                                  ? "0 不收费"
                                  : cost === -0.2
                                    ? "-0.2 轻微"
                                    : "-1.5 重度"}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-2 text-xs">
                          <div className="font-semibold text-[var(--ws-color-text)]">宝藏奖励</div>
                          <div className="grid grid-cols-2 gap-1.5">
                            {[30, 100].map((reward) => (
                              <button
                                key={`goal-${reward}`}
                                type="button"
                                onClick={() => setLevel2GoalReward(reward)}
                                className={cn(
                                  "rounded-md border px-2.5 py-2 text-left font-mono font-medium",
                                  level2GoalReward === reward
                                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                    : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                                )}
                              >
                                +{reward}
                              </button>
                            ))}
                          </div>
                        </div>

                        {level2Result && (
                          <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                            <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                              <div className="font-sans text-[var(--ws-color-text-tertiary)]">成功率</div>
                              <div
                                className={cn(
                                  "mt-0.5 text-base font-bold",
                                  level2Result.successRatePct >= 90
                                    ? "text-[var(--ws-color-success)]"
                                    : "text-[var(--ws-color-error)]",
                                )}
                              >
                                {level2Result.successRatePct.toFixed(0)}%
                              </div>
                            </div>
                            <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                              <div className="font-sans text-[var(--ws-color-text-tertiary)]">步数</div>
                              <div className="mt-0.5 text-base font-bold">
                                {level2Result.successStepsAvg === null
                                  ? "—"
                                  : level2Result.successStepsAvg.toFixed(0)}
                              </div>
                            </div>
                            <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                              <div className="font-sans text-[var(--ws-color-text-tertiary)]">平均回报</div>
                              <div className="mt-0.5 text-base font-bold">
                                {level2Result.avgReward.toFixed(1)}
                              </div>
                            </div>
                          </div>
                        )}

                        <Button
                          type="button"
                          onClick={handleRunLevel2}
                          className="h-9 w-full gap-1.5 text-xs"
                        >
                          <Trophy className="h-3.5 w-3.5" />
                          <span>训练并验收奖励设计</span>
                        </Button>
                        {persisted.level2Best && (
                          <div className="rounded-lg border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] p-3 text-xs text-[var(--ws-color-text)]">
                            已通关：金币{persisted.level2Best.coinMode === "repeat" ? "可刷" : "仅一次"} ·
                            每步 {persisted.level2Best.stepCost.toFixed(1)} · 宝藏{" "}
                            {persisted.level2Best.goalReward}，成功率{" "}
                            {persisted.level2Best.successPct.toFixed(0)}%。
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {expTab === "lab" && (
                <div className="space-y-4">
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-3 lg:col-span-7">
                    <MazePolicySvg
                      maze={labResult.maze}
                      title="对照实验台 · 当前贪心策略与状态价值"
                      subtitle={`${Q_MAZE_LAB_META[labRun.mazeKey].hint} · 训练 ${labRun.episodes} 回合，用时 ${labResult.elapsedMs < 1 ? "<1" : labResult.elapsedMs.toFixed(0)} ms`}
                      policy={labResult.policy}
                      values={labResult.values}
                      path={labResult.greedyPath}
                      optimalPath={labResult.optimalPath}
                      showOptimalPath
                      agentState={labResult.greedyPath[labResult.greedyPath.length - 1]}
                      agentLabel="AI"
                    />
                    <TrainingCurveSvg episodes={labResult.episodes} />
                  </div>

                  <div className="space-y-4 lg:col-span-5">
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                        选择实验迷宫：
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(Object.keys(Q_MAZE_LAB_META) as QLabMazeKey[]).map((key) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              const defaults = Q_LAB_MAZE_DEFAULTS[key];
                              setLabDraft({
                                mazeKey: key,
                                alpha: defaults.alpha,
                                gamma: defaults.gamma,
                                epsilon: defaults.epsilon,
                                episodes: defaults.episodes,
                              });
                            }}
                            className={cn(
                              "rounded-md border px-2.5 py-2 text-left text-xs font-medium",
                              labDraft.mazeKey === key
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            {Q_MAZE_LAB_META[key].label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2 rounded-lg border border-[var(--ws-color-border-secondary)] p-3 text-xs">
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>
                            学习率 <MathFormula tex="\alpha" />
                          </span>
                          <span className="font-mono font-bold tabular-nums">{labDraft.alpha.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          aria-label="实验台学习率滑块"
                          min="0.02"
                          max="0.9"
                          step="0.01"
                          value={labDraft.alpha}
                          onChange={(event) =>
                            setLabDraft((prev) => ({ ...prev, alpha: Number(event.target.value) }))
                          }
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>
                            折扣因子 <MathFormula tex="\gamma" />
                          </span>
                          <span className="font-mono font-bold tabular-nums">{labDraft.gamma.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          aria-label="实验台折扣因子滑块"
                          min="0"
                          max="0.99"
                          step="0.01"
                          value={labDraft.gamma}
                          onChange={(event) =>
                            setLabDraft((prev) => ({ ...prev, gamma: Number(event.target.value) }))
                          }
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>
                            探索率 <MathFormula tex="\varepsilon" />
                          </span>
                          <span className="font-mono font-bold tabular-nums">{labDraft.epsilon.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          aria-label="实验台探索率滑块"
                          min="0"
                          max="1"
                          step="0.01"
                          value={labDraft.epsilon}
                          onChange={(event) =>
                            setLabDraft((prev) => ({ ...prev, epsilon: Number(event.target.value) }))
                          }
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>训练回合数</span>
                          <span className="font-mono font-bold tabular-nums">{labDraft.episodes}</span>
                        </div>
                        <input
                          type="range"
                          aria-label="实验台训练回合滑块"
                          min="40"
                          max="500"
                          step="10"
                          value={labDraft.episodes}
                          onChange={(event) =>
                            setLabDraft((prev) => ({ ...prev, episodes: Number(event.target.value) }))
                          }
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">成功率</div>
                        <div
                          className={cn(
                            "mt-0.5 text-base font-bold",
                            labResult.successRatePct >= 90
                              ? "text-[var(--ws-color-success)]"
                              : "text-[var(--ws-color-error)]",
                          )}
                        >
                          {labResult.successRatePct.toFixed(0)}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">成功步数</div>
                        <div className="mt-0.5 text-base font-bold">
                          {labResult.successStepsAvg === null
                            ? "—"
                            : `${labResult.successStepsAvg.toFixed(0)}/${labResult.optimalSteps}`}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">平均回报</div>
                        <div className="mt-0.5 text-base font-bold">
                          {labResult.avgReward.toFixed(1)}
                        </div>
                      </div>
                    </div>

                    {labDirty && (
                      <p className="m-0 rounded-md bg-[var(--ws-color-warning-soft)] px-2.5 py-1.5 text-xs text-[var(--ws-color-text-secondary)]">
                        参数已调整，点击「按当前参数训练」更新曲线与路径
                      </p>
                    )}

                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleRunLab}
                        className="h-9 text-xs"
                      >
                        按当前参数训练
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleLogLab}
                        className="h-9 flex-1 gap-1.5 text-xs"
                      >
                        <BookmarkPlus className="h-3.5 w-3.5" />
                        <span>记入对照台账</span>
                      </Button>
                    </div>

                    {persisted.labLogs.length > 0 && (
                      <div className="space-y-2 border-t border-[var(--ws-color-border-secondary)] pt-3">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span>Q-Learning 对照台账（{persisted.labLogs.length}）</span>
                          <button
                            type="button"
                            onClick={() =>
                              setPersisted((prev) => ({
                                ...prev,
                                labLogs: [],
                                bestLab: undefined,
                              }))
                            }
                            className="inline-flex items-center gap-1 text-xs font-normal text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-error)]"
                          >
                            <Trash2 className="h-3 w-3" />
                            清空
                          </button>
                        </div>
                        <div className="max-h-40 space-y-1.5 overflow-y-auto font-mono text-xs tabular-nums">
                          {persisted.labLogs.map((log) => (
                            <div
                              key={log.id}
                              className="flex items-center justify-between gap-2 rounded bg-[var(--ws-color-surface-2)] px-2.5 py-1.5"
                            >
                              <span className="truncate font-sans text-[var(--ws-color-text)]">
                                {log.summary}
                              </span>
                              <span className="shrink-0 text-[var(--ws-color-primary)]">
                                {log.successPct}% · {log.steps ?? "—"} 步
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                <LabLogCompareStrip
                  items={labCompareItems}
                  emptyHint="改变 α、γ、ε、回合数或迷宫中的 1 个条件并重新训练、再记入 1 组实验，即可直观对比成功率与回报的 Δ 变化。"
                />
                </div>
              )}

              {expTab === "python" && (
                <PythonArenaShell
                  helperName="ml_lab"
                  levels={pyLevels}
                  sandboxTemplates={SANDBOX_TEMPLATES}
                  sandboxHeaderInfo={
                    <span>
                      已自动注入校园迷宫 <code className="font-mono">MAZE</code>、
                      起点/终点 <code className="font-mono">START</code>/
                      <code className="font-mono">GOAL</code>、陷阱坐标{" "}
                      <code className="font-mono">TRAPS</code> 与奖励常量，手写纯 Python 训练
                      Q-Learning！
                    </span>
                  }
                  buildSandboxScript={buildSandboxScript}
                  runChallengeLabel="运行并验证我的 Q-Learning 代码"
                  passedLevels={persisted.passedPythonLevels}
                  onPassLevel={(level) => {
                    setPersisted((prev) => ({
                      ...prev,
                      passedPythonLevels: Array.from(
                        new Set([...prev.passedPythonLevels, level]),
                      ),
                    }));
                  }}
                />
              )}

              <div className="flex items-center justify-between">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleSelectStep("theory")}
                  className="h-9 gap-1.5 text-xs"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>返回 ③ 理论讲解</span>
                </Button>
                <Button
                  type="button"
                  onClick={() => handleSelectStep("report")}
                  className="h-9 gap-1.5 text-xs"
                >
                  <span>汇总成果进 ⑤ 小组汇报</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}

          {/* ================= ⑤ 小组汇报 ================= */}
          {step === "report" && (
            <ReportStepShell
              courseBadge="机器学习 · 第 9 课"
              lessonTitle="Q-Learning 强化学习：迷宫寻宝：从乱撞陷阱到走捷径"
              cards={reportCards}
              sectionLabels={[
                "探索与利用：盲走和 ε 实验说明了什么？",
                "折扣与奖励设计：为什么智能体会刷金币或看不到远处宝藏？",
                "我们学到的强化学习心法",
              ]}
              sectionPlaceholders={[
                "记录盲走中撞墙/踩陷阱的体验、ε 变化对策略的影响，以及训练快照里箭头如何长出来……",
                "对比 γ=0 与 γ=0.9、金币无限刷与金币仅一次、无步数成本与每步 -1.5 的结果差异……",
                "写下对 MDP、Q 表自举、奖励黑客或现实应用（游戏 AI / 机器人）的思考……",
              ]}
              draft={persisted.reportDraft}
              onChangeDraft={(next) =>
                setPersisted((prev) => ({ ...prev, reportDraft: next }))
              }
              onGenerateAutoDraft={generateAutoDraft}
              quizQuestions={Q_LEARNING_QUIZ_QUESTIONS}
              quizAnswers={persisted.quizAnswers}
              onSelectQuizAnswer={(qid, optionKey) =>
                setPersisted((prev) => ({
                  ...prev,
                  quizAnswers: { ...prev.quizAnswers, [qid]: optionKey },
                }))
              }
              lessonCompleted={completed}
              onMarkLessonComplete={onMarkComplete}
              onJumpStep={handleSelectStep}
            />
          )}
        </div>
      </div>
    </div>
  );
};