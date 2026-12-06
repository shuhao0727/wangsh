/**
 * 第 9 课《Q-Learning 强化学习：迷宫寻宝》引擎
 *
 * 全部使用确定性种子随机数，保证课堂演示、单元测试与浏览器 Python 实验可复现。
 * 核心包含：迷宫建模、BFS 最优路径、Q-Learning 训练与贪心评估、训练快照、
 * 双门老虎机（探索/利用）以及奖励设计曲线。
 */

import { rebalanceQuizOptions, type ClassroomQuizQuestion } from "../../../../classroom/types";

export type QMazeKey = "school" | "cliff" | "hack" | "sparse";
export type QLabMazeKey = QMazeKey | "windy_cliff";
export type QCellType = "empty" | "start" | "goal" | "trap" | "coin";
export type QAction = 0 | 1 | 2 | 3;

export interface QActionMeta {
  id: QAction;
  key: string;
  label: string;
  shortLabel: string;
  delta: readonly [number, number];
}

/** 动作顺序固定为 上 / 右 / 下 / 左，Q 表列顺序与之一致。 */
export const Q_ACTIONS: readonly QActionMeta[] = [
  { id: 0, key: "up", label: "向上", shortLabel: "↑", delta: [-1, 0] },
  { id: 1, key: "right", label: "向右", shortLabel: "→", delta: [0, 1] },
  { id: 2, key: "down", label: "向下", shortLabel: "↓", delta: [1, 0] },
  { id: 3, key: "left", label: "向左", shortLabel: "←", delta: [0, -1] },
] as const;

const ACTION_DELTAS = Q_ACTIONS.map((action) => action.delta);

export interface QMazeDef {
  key: QMazeKey;
  name: string;
  shortName: string;
  desc: string;
  rows: readonly string[];
  stepCost: number;
  goalReward: number;
  trapReward: number;
  coinReward: number;
  coinMode: "repeat" | "once";
  maxSteps: number;
  defaultSlipChance: number;
}

export const Q_MAZE_DEFS: Record<QMazeKey, QMazeDef> = {
  school: {
    key: "school",
    name: "校园后花园寻宝",
    shortName: "校园寻宝",
    desc: "7×7 花园迷宫：起点上方的岔路是死胡同，左下角有陷阱，宝藏藏在右下角。默认每走一步都消耗 -0.2，逼智能体学会走捷径。",
    rows: [
      "#######",
      "#..####",
      "#S....#",
      "#.#.#.#",
      "#.#.#.#",
      "#X....G",
      "#######",
    ],
    stepCost: -0.2,
    goalReward: 10,
    trapReward: -10,
    coinReward: 1,
    coinMode: "repeat",
    maxSteps: 60,
    defaultSlipChance: 0,
  },
  cliff: {
    key: "cliff",
    name: "悬崖走廊",
    shortName: "悬崖走廊",
    desc: "4×12 悬崖走廊：最下排每一步都是 -10 深坑，宝藏在对岸。只有把未来奖励往回传，才能学会绕上安全通道。",
    rows: [
      "............",
      "............",
      "............",
      "SXXXXXXXXXXG",
    ],
    stepCost: -0.2,
    goalReward: 10,
    trapReward: -10,
    coinReward: 1,
    coinMode: "repeat",
    maxSteps: 60,
    defaultSlipChance: 0,
  },
  hack: {
    key: "hack",
    name: "金币迷阵",
    shortName: "金币迷阵",
    desc: "7×7 金币迷阵：起点旁边两格金币可以无限来回刷。如果设计师不给每一步设置成本，绕圈刷币的总收益可能反而高于走到终点拿宝藏。",
    rows: [
      "So.....",
      ".o...#.",
      "...#...",
      "...#...",
      "...#...",
      ".......",
      "......G",
    ],
    stepCost: 0,
    goalReward: 30,
    trapReward: -10,
    coinReward: 1,
    coinMode: "repeat",
    maxSteps: 40,
    defaultSlipChance: 0,
  },
  sparse: {
    key: "sparse",
    name: "深巷迷宫",
    shortName: "深巷迷宫",
    desc: "9×9 深巷迷宫：只有终点给奖励，安全路径长达 28 步。随机乱撞很难第一次就摸到宝藏，Q 值只能一圈一圈往起点传播。",
    rows: [
      "#########",
      "#S#.....#",
      "#.#.###.#",
      "#.#...#.#",
      "#.###.#.#",
      "#...#.#.#",
      "###.#.#.#",
      "#.....#G#",
      "#########",
    ],
    stepCost: -0.2,
    goalReward: 10,
    trapReward: -10,
    coinReward: 1,
    coinMode: "repeat",
    maxSteps: 80,
    defaultSlipChance: 0,
  },
};

export interface QMazeCell {
  index: number;
  r: number;
  c: number;
  type: QCellType;
  walkable: boolean;
}

export interface QMazeRuntime {
  stepCost: number;
  goalReward: number;
  trapReward: number;
  coinReward: number;
  coinMode: "repeat" | "once";
  maxSteps: number;
  slipChance: number;
}

export interface QMazeModel {
  key: QMazeKey;
  name: string;
  shortName: string;
  desc: string;
  rows: readonly string[];
  nRows: number;
  nCols: number;
  cells: QMazeCell[];
  startIndex: number;
  goalIndex: number;
  trapIndices: number[];
  coinIndices: number[];
  runtime: QMazeRuntime;
}

export interface QTrainConfig {
  alpha: number;
  gamma: number;
  epsilon: number;
  episodes: number;
  seed: number;
  /** 每多少回合把 ε 乘一次衰减系数；不传则不衰减。 */
  epsilonDecay?: number;
  epsilonFloor?: number;
  stepCost?: number;
  goalReward?: number;
  trapReward?: number;
  coinReward?: number;
  coinMode?: "repeat" | "once";
  slipChance?: number;
  maxSteps?: number;
}

export const Q_DEFAULT_TRAIN_CONFIG = {
  alpha: 0.2,
  gamma: 0.9,
  epsilon: 0.1,
  episodes: 200,
  seed: 7,
} as const;

export const Q_TRAIN_LIMITS = {
  alpha: { min: 0.02, max: 0.9 },
  gamma: { min: 0, max: 0.99 },
  epsilon: { min: 0, max: 1 },
  episodes: { min: 40, max: 500 },
} as const;

export interface QEpisodeStat {
  episode: number;
  reward: number;
  steps: number;
  success: boolean;
  epsilon: number;
  tdAbsMean: number;
}

export interface QSnapshot {
  episode: number;
  policy: QAction[];
  values: number[];
  greedyPath: number[];
  greedyReachesGoal: boolean;
  greedyHitTrap: boolean;
}

export interface QTrainingResult {
  maze: QMazeModel;
  config: QTrainConfig;
  qTable: number[][];
  visits: number[];
  policy: QAction[];
  values: number[];
  episodes: QEpisodeStat[];
  snapshots: QSnapshot[];
  greedyPath: number[];
  greedyReachesGoal: boolean;
  greedyHitTrap: boolean;
  successRatePct: number;
  successStepsAvg: number | null;
  avgReward: number;
  trainSuccessRatePct: number;
  avgTrainReward: number;
  firstSuccessEpisode: number | null;
  optimalPath: number[];
  optimalSteps: number;
  maxAbsQChange: number;
  tdAbsMeanFinal: number;
  elapsedMs: number;
}

/* ────────────────────────────── 基础工具 ────────────────────────────── */

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function argmaxQ(values: readonly number[]): QAction {
  let best: QAction = 0;
  for (let i = 1; i < 4; i += 1) {
    if (values[i] > values[best]) best = i as QAction;
  }
  return best;
}

export function tdUpdate(
  currentQ: number,
  reward: number,
  maxNextQ: number,
  alpha: number,
  gamma: number,
): { target: number; tdError: number; updatedQ: number } {
  const target = reward + gamma * maxNextQ;
  const tdError = target - currentQ;
  return { target, tdError, updatedQ: currentQ + alpha * tdError };
}

export function discountFactor(gamma: number, steps: number): number {
  return Math.pow(Math.max(0, gamma), Math.max(0, steps));
}

export function clampTrainConfig(config: Partial<QTrainConfig>): QTrainConfig {
  const base = Q_DEFAULT_TRAIN_CONFIG;
  const alpha = Math.min(
    Q_TRAIN_LIMITS.alpha.max,
    Math.max(Q_TRAIN_LIMITS.alpha.min, config.alpha ?? base.alpha),
  );
  const gamma = Math.min(
    Q_TRAIN_LIMITS.gamma.max,
    Math.max(Q_TRAIN_LIMITS.gamma.min, config.gamma ?? base.gamma),
  );
  const epsilon = Math.min(
    Q_TRAIN_LIMITS.epsilon.max,
    Math.max(Q_TRAIN_LIMITS.epsilon.min, config.epsilon ?? base.epsilon),
  );
  const episodes = Math.round(
    Math.min(
      Q_TRAIN_LIMITS.episodes.max,
      Math.max(Q_TRAIN_LIMITS.episodes.min, config.episodes ?? base.episodes),
    ),
  );
  return {
    ...config,
    alpha,
    gamma,
    epsilon,
    episodes,
    seed: config.seed ?? base.seed,
  };
}

/* ────────────────────────────── 迷宫建模 ────────────────────────────── */

export function buildQMaze(
  key: QMazeKey,
  overrides: Partial<QTrainConfig> = {},
): QMazeModel {
  const def = Q_MAZE_DEFS[key];
  const nRows = def.rows.length;
  const nCols = Math.max(...def.rows.map((row) => row.length));
  const cells: QMazeCell[] = [];
  let startIndex = -1;
  let goalIndex = -1;
  const trapIndices: number[] = [];
  const coinIndices: number[] = [];

  for (let r = 0; r < nRows; r += 1) {
    const row = def.rows[r].padEnd(nCols, "#");
    for (let c = 0; c < nCols; c += 1) {
      const ch = row[c] ?? "#";
      const index = r * nCols + c;
      let type: QCellType = "empty";
      let walkable = true;
      if (ch === "#") {
        type = "empty";
        walkable = false;
      } else if (ch === "S") {
        type = "start";
        startIndex = index;
      } else if (ch === "G") {
        type = "goal";
        goalIndex = index;
      } else if (ch === "X") {
        type = "trap";
        trapIndices.push(index);
      } else if (ch === "o") {
        type = "coin";
        coinIndices.push(index);
      }
      cells.push({ index, r, c, type, walkable });
    }
  }

  const runtime: QMazeRuntime = {
    stepCost: overrides.stepCost ?? def.stepCost,
    goalReward: overrides.goalReward ?? def.goalReward,
    trapReward: overrides.trapReward ?? def.trapReward,
    coinReward: overrides.coinReward ?? def.coinReward,
    coinMode: overrides.coinMode ?? def.coinMode,
    maxSteps: overrides.maxSteps ?? def.maxSteps,
    slipChance:
      overrides.slipChance ?? (key === "cliff" ? def.defaultSlipChance : 0),
  };

  return {
    key,
    name: def.name,
    shortName: def.shortName,
    desc: def.desc,
    rows: def.rows,
    nRows,
    nCols,
    cells,
    startIndex,
    goalIndex,
    trapIndices,
    coinIndices,
    runtime,
  };
}

export function buildLabQMaze(key: QLabMazeKey): QMazeModel {
  if (key === "windy_cliff") {
    const maze = buildQMaze("cliff", { slipChance: 0.2 });
    return {
      ...maze,
      key: "cliff",
      name: "大风悬崖（20% 侧滑）",
      shortName: "大风悬崖",
      desc: "同样是悬崖走廊，但每次移动有 20% 概率被侧风吹偏一格。Q 值学到的是「平均意义下」的安全路线，成功率高但不再保证零失误。",
    };
  }
  return buildQMaze(key);
}

export function indexOfCell(maze: QMazeModel, r: number, c: number): number {
  if (r < 0 || r >= maze.nRows || c < 0 || c >= maze.nCols) return -1;
  return r * maze.nCols + c;
}

export function cellAt(maze: QMazeModel, state: number): QMazeCell {
  return maze.cells[state] ?? maze.cells[0];
}

export function isTerminalCell(maze: QMazeModel, state: number): boolean {
  return state === maze.goalIndex || maze.trapIndices.includes(state);
}

export function reachedGoal(maze: QMazeModel, state: number): boolean {
  return state === maze.goalIndex;
}

export function hitTrap(maze: QMazeModel, state: number): boolean {
  return maze.trapIndices.includes(state);
}

/**
 * 带侧滑的转移函数：先按意图动作移动；若触发侧滑，则随机偏转 90°。
 * 撞墙时留在原地（仍支付本步成本）。
 */
export function resolveTransition(
  maze: QMazeModel,
  state: number,
  action: QAction,
  consumedCoins: Set<number>,
  rng: () => number,
): {
  nextState: number;
  reward: number;
  terminal: boolean;
  slipped: boolean;
} {
  let effectiveAction = action;
  let slipped = false;
  const { slipChance } = maze.runtime;
  if (slipChance > 0 && rng() < slipChance) {
    effectiveAction = ((action + (rng() < 0.5 ? 1 : 3)) % 4) as QAction;
    slipped = true;
  }
  const [dr, dc] = ACTION_DELTAS[effectiveAction];
  const cell = cellAt(maze, state);
  const targetIndex = indexOfCell(maze, cell.r + dr, cell.c + dc);
  const target = targetIndex >= 0 ? maze.cells[targetIndex] : null;
  const canEnter = Boolean(target && target.walkable);
  const nextState = canEnter ? targetIndex : state;

  let reward = maze.runtime.stepCost;
  let terminal = false;
  if (canEnter && target) {
    if (target.type === "trap") {
      reward += maze.runtime.trapReward;
      terminal = true;
    } else if (target.type === "goal") {
      reward += maze.runtime.goalReward;
      terminal = true;
    } else if (target.type === "coin") {
      if (
        maze.runtime.coinMode === "repeat" ||
        !consumedCoins.has(targetIndex)
      ) {
        reward += maze.runtime.coinReward;
        consumedCoins.add(targetIndex);
      }
    }
  }
  return { nextState, reward, terminal, slipped };
}

/* ────────────────────────────── 最优路径 ────────────────────────────── */

export interface QBfsResult {
  path: number[];
  steps: number;
  found: boolean;
}

/** BFS 最短安全路径：把陷阱与墙都视为不可通行。 */
export function bfsOptimalPath(maze: QMazeModel): QBfsResult {
  const start = maze.startIndex;
  const goal = maze.goalIndex;
  if (start < 0 || goal < 0) return { path: [], steps: 0, found: false };
  const prev = new Map<number, number>();
  const queue: number[] = [start];
  const seen = new Set<number>([start]);
  let head = 0;
  while (head < queue.length) {
    const state = queue[head];
    head += 1;
    if (state === goal) break;
    const cell = cellAt(maze, state);
    for (const [dr, dc] of ACTION_DELTAS) {
      const next = indexOfCell(maze, cell.r + dr, cell.c + dc);
      if (next < 0 || seen.has(next)) continue;
      const target = maze.cells[next];
      if (!target.walkable) continue;
      if (target.type === "trap") continue;
      seen.add(next);
      prev.set(next, state);
      queue.push(next);
    }
  }
  if (!seen.has(goal)) return { path: [], steps: 0, found: false };
  const path: number[] = [goal];
  let cur = goal;
  while (cur !== start) {
    const parent = prev.get(cur);
    if (parent === undefined) break;
    cur = parent;
    path.push(cur);
  }
  path.reverse();
  return { path, steps: Math.max(0, path.length - 1), found: true };
}

/* ────────────────────────────── 训练核心 ────────────────────────────── */

function buildGreedyPathFromQ(
  maze: QMazeModel,
  q: readonly (readonly number[])[],
): { path: number[]; reachesGoal: boolean; hitTrap: boolean } {
  let state = maze.startIndex;
  const path: number[] = [state];
  if (state < 0) return { path, reachesGoal: false, hitTrap: false };
  for (let step = 0; step < maze.runtime.maxSteps; step += 1) {
    const action = argmaxQ(q[state]);
    const [dr, dc] = ACTION_DELTAS[action];
    const cell = cellAt(maze, state);
    const next = indexOfCell(maze, cell.r + dr, cell.c + dc);
    const target = next >= 0 ? maze.cells[next] : null;
    if (!target || !target.walkable) {
      // 贪心策略撞墙会原地循环；直接记录并结束，避免生成虚假路径。
      break;
    }
    state = next;
    path.push(state);
    if (reachedGoal(maze, state)) {
      return { path, reachesGoal: true, hitTrap: false };
    }
    if (hitTrap(maze, state)) {
      return { path, reachesGoal: false, hitTrap: true };
    }
  }
  return { path, reachesGoal: false, hitTrap: false };
}

function buildSnapshot(
  maze: QMazeModel,
  q: readonly (readonly number[])[],
  episode: number,
): QSnapshot {
  const policy = q.map((row) => argmaxQ(row));
  const values = q.map((row) => Math.max(...row));
  const pathInfo = buildGreedyPathFromQ(maze, q);
  return {
    episode,
    policy,
    values,
    greedyPath: pathInfo.path,
    greedyReachesGoal: pathInfo.reachesGoal,
    greedyHitTrap: pathInfo.hitTrap,
  };
}

function buildSnapshotMilestones(episodes: number): number[] {
  const base = [0, 1, 2, 5, 10, 20, 40, 80, 120, 160, 240, 320, 400, 500];
  const marks = base.filter((n) => n > 0 && n < episodes);
  marks.push(episodes);
  return Array.from(new Set(marks)).sort((a, b) => a - b);
}

interface GreedyEvalResult {
  successRatePct: number;
  successStepsAvg: number | null;
  avgReward: number;
  paths: number[][];
}

function evaluateGreedyPolicy(
  maze: QMazeModel,
  policy: readonly QAction[],
  seed: number,
  rollouts = 30,
): GreedyEvalResult {
  const rng = mulberry32(seed + 9973);
  let successCount = 0;
  let successStepSum = 0;
  let rewardSum = 0;
  const paths: number[][] = [];
  for (let run = 0; run < rollouts; run += 1) {
    let state = maze.startIndex;
    const consumed = new Set<number>();
    const path: number[] = [state];
    let rewardTotal = 0;
    let success = false;
    for (let step = 0; step < maze.runtime.maxSteps; step += 1) {
      const action = policy[state] ?? 0;
      const transition = resolveTransition(maze, state, action, consumed, rng);
      rewardTotal += transition.reward;
      state = transition.nextState;
      path.push(state);
      if (transition.terminal) {
        success = reachedGoal(maze, state);
        break;
      }
    }
    if (success) {
      successCount += 1;
      successStepSum += Math.max(0, path.length - 1);
    }
    rewardSum += rewardTotal;
    paths.push(path);
  }
  return {
    successRatePct: (successCount / rollouts) * 100,
    successStepsAvg:
      successCount > 0 ? successStepSum / successCount : null,
    avgReward: rewardSum / rollouts,
    paths,
  };
}

export function trainQLearning(
  maze: QMazeModel,
  rawConfig: Partial<QTrainConfig> = {},
): QTrainingResult {
  const startedAt =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  const config = clampTrainConfig({
    ...rawConfig,
    stepCost: rawConfig.stepCost ?? maze.runtime.stepCost,
    goalReward: rawConfig.goalReward ?? maze.runtime.goalReward,
    trapReward: rawConfig.trapReward ?? maze.runtime.trapReward,
    coinReward: rawConfig.coinReward ?? maze.runtime.coinReward,
    coinMode: rawConfig.coinMode ?? maze.runtime.coinMode,
    slipChance: rawConfig.slipChance ?? maze.runtime.slipChance,
    maxSteps: rawConfig.maxSteps ?? maze.runtime.maxSteps,
  });

  const runtimeMaze: QMazeModel = {
    ...maze,
    runtime: {
      stepCost: config.stepCost ?? maze.runtime.stepCost,
      goalReward: config.goalReward ?? maze.runtime.goalReward,
      trapReward: config.trapReward ?? maze.runtime.trapReward,
      coinReward: config.coinReward ?? maze.runtime.coinReward,
      coinMode: config.coinMode ?? maze.runtime.coinMode,
      maxSteps: config.maxSteps ?? maze.runtime.maxSteps,
      slipChance: config.slipChance ?? maze.runtime.slipChance,
    },
  };

  const rng = mulberry32(config.seed);
  const nStates = runtimeMaze.cells.length;
  const q: number[][] = Array.from({ length: nStates }, () => [0, 0, 0, 0]);
  const visits = new Array<number>(nStates).fill(0);
  const milestones = buildSnapshotMilestones(config.episodes);
  const milestoneSet = new Set(milestones);
  const snapshots: QSnapshot[] = [buildSnapshot(runtimeMaze, q, 0)];
  const stats: QEpisodeStat[] = [];
  let firstSuccessEpisode: number | null = null;
  let maxAbsQChange = 0;
  let lastTdAbsMean = 0;

  for (let episode = 1; episode <= config.episodes; episode += 1) {
    const epsilon = config.epsilonDecay
      ? Math.max(
          config.epsilonFloor ?? 0.02,
          config.epsilon * Math.pow(config.epsilonDecay, episode - 1),
        )
      : config.epsilon;
    let state = runtimeMaze.startIndex;
    const consumed = new Set<number>();
    let episodeReward = 0;
    let steps = 0;
    let success = false;
    let tdAbsSum = 0;

    for (let step = 0; step < runtimeMaze.runtime.maxSteps; step += 1) {
      const row = q[state];
      let action: QAction;
      if (rng() < epsilon) {
        action = Math.floor(rng() * 4) as QAction;
      } else {
        action = argmaxQ(row);
      }
      visits[state] += 1;
      const transition = resolveTransition(
        runtimeMaze,
        state,
        action,
        consumed,
        rng,
      );
      const maxNext = transition.terminal
        ? 0
        : Math.max(...q[transition.nextState]);
      const target = transition.reward + config.gamma * maxNext;
      const tdError = target - q[state][action];
      const delta = config.alpha * tdError;
      q[state][action] += delta;
      tdAbsSum += Math.abs(tdError);
      maxAbsQChange = Math.max(maxAbsQChange, Math.abs(delta));
      episodeReward += transition.reward;
      steps += 1;
      state = transition.nextState;
      if (transition.terminal) {
        success = reachedGoal(runtimeMaze, state);
        break;
      }
    }

    const tdAbsMean = tdAbsSum / Math.max(1, steps);
    lastTdAbsMean = tdAbsMean;
    stats.push({
      episode,
      reward: Number(episodeReward.toFixed(4)),
      steps,
      success,
      epsilon,
      tdAbsMean: Number(tdAbsMean.toFixed(4)),
    });
    if (success && firstSuccessEpisode === null) firstSuccessEpisode = episode;
    if (milestoneSet.has(episode)) {
      snapshots.push(buildSnapshot(runtimeMaze, q, episode));
    }
  }

  const policy = q.map((row) => argmaxQ(row));
  const values = q.map((row) => Math.max(...row));
  const deterministicPath = buildGreedyPathFromQ(runtimeMaze, q);
  const evalResult = evaluateGreedyPolicy(
    runtimeMaze,
    policy,
    config.seed,
    30,
  );
  const optimal = bfsOptimalPath(runtimeMaze);
  const lastWindow = stats.slice(-Math.min(50, stats.length));
  const trainSuccessRatePct =
    (lastWindow.filter((s) => s.success).length / Math.max(1, lastWindow.length)) *
    100;
  const avgTrainReward =
    lastWindow.reduce((sum, s) => sum + s.reward, 0) /
    Math.max(1, lastWindow.length);

  const endedAt =
    typeof performance !== "undefined" ? performance.now() : Date.now();

  return {
    maze: runtimeMaze,
    config,
    qTable: q,
    visits,
    policy,
    values,
    episodes: stats,
    snapshots,
    greedyPath: deterministicPath.path,
    greedyReachesGoal: deterministicPath.reachesGoal,
    greedyHitTrap: deterministicPath.hitTrap,
    successRatePct: evalResult.successRatePct,
    successStepsAvg: evalResult.successStepsAvg,
    avgReward: evalResult.avgReward,
    trainSuccessRatePct,
    avgTrainReward,
    firstSuccessEpisode,
    optimalPath: optimal.path,
    optimalSteps: optimal.steps,
    maxAbsQChange,
    tdAbsMeanFinal: lastTdAbsMean,
    elapsedMs: Math.max(0, endedAt - startedAt),
  };
}

/* ────────────────────────────── 结果解读 ────────────────────────────── */

export type QOutcomeKind =
  | "optimal"
  | "detour"
  | "partial"
  | "reward-hack"
  | "myopic"
  | "unstable"
  | "under-trained";

export interface QOutcomeSummary {
  kind: QOutcomeKind;
  headline: string;
  detail: string;
}

export function summarizeTrainingOutcome(result: QTrainingResult): QOutcomeSummary {
  const { config, maze } = result;
  const success = result.successRatePct;
  const steps = result.successStepsAvg;
  const farming =
    maze.runtime.coinMode === "repeat" &&
    maze.coinIndices.length > 0 &&
    maze.runtime.stepCost + maze.runtime.coinReward >= 0 &&
    success < 50;
  if (success >= 90 && steps !== null && steps <= result.optimalSteps + 2) {
    return {
      kind: "optimal",
      headline: "学会最优捷径",
      detail: `贪心策略成功率 ${success.toFixed(0)}%，成功时平均 ${steps.toFixed(0)} 步，已经贴近 BFS 最短路径 ${result.optimalSteps} 步。`,
    };
  }
  if (success >= 90 && steps !== null && steps > result.optimalSteps + 2) {
    return {
      kind: "detour",
      headline: "能到终点，但走了远路",
      detail: `成功率 ${success.toFixed(0)}%，但平均 ${steps.toFixed(0)} 步，比最短路径多 ${(steps - result.optimalSteps).toFixed(0)} 步。试着增加每步成本或继续训练，让 Q 值分清远近。`,
    };
  }
  if (farming) {
    return {
      kind: "reward-hack",
      headline: "被金币循环拐跑了",
      detail: `成功率只有 ${success.toFixed(0)}%：每步成本 ${maze.runtime.stepCost.toFixed(1)} + 金币奖励 ${maze.runtime.coinReward.toFixed(1)}，绕圈刷币的总回报超过了走到宝藏。奖励设计漏洞让智能体“合法作弊”。`,
    };
  }
  if (config.gamma < 0.2) {
    return {
      kind: "myopic",
      headline: "折扣因子太小，看不到未来",
      detail: `γ = ${config.gamma.toFixed(2)}，Q 值几乎只记住眼前一步奖励，终点奖励无法沿着路径往起点传播，贪心策略成功率 ${success.toFixed(0)}%。`,
    };
  }
  if (result.trainSuccessRatePct >= 40 && success < 50) {
    return {
      kind: "unstable",
      headline: "训练中偶尔成功，但贪心策略还不稳",
      detail: `训练末段成功率 ${result.trainSuccessRatePct.toFixed(0)}%，贪心评估却只有 ${success.toFixed(0)}%：Q 值还没收敛，部分状态的最优动作仍在摇摆。增加训练回合或提高探索率试试。`,
    };
  }
  return {
    kind: "under-trained",
    headline: "还没摸到宝藏，Q 信号没传回来",
    detail: `贪心策略成功率 ${success.toFixed(0)}%，首次成功回合${result.firstSuccessEpisode ? `在第 ${result.firstSuccessEpisode} 回合` : "尚未出现"}。稀疏奖励下需要更多探索或更高 ε，让智能体先碰到终点。`,
  };
}

/* ────────────────────────────── 双门老虎机 ────────────────────────────── */

export interface BanditSimulation {
  epsilon: number;
  pulls: number;
  armPulls: [number, number];
  armRewards: [number, number];
  totalReward: number;
  avgReward: number;
  bestArmSharePct: number;
  lastPulls: { arm: 0 | 1; rewarded: boolean }[];
}

export const BANDIT_ARM_RATES = [0.4, 0.9] as const;

export function simulateBandit(
  epsilon: number,
  pulls = 300,
  seed = 7,
): BanditSimulation {
  const rng = mulberry32(seed);
  const q = [0, 0];
  const counts = [0, 0];
  const rewards = [0, 0];
  const lastPulls: BanditSimulation["lastPulls"] = [];
  for (let pull = 0; pull < pulls; pull += 1) {
    const arm: 0 | 1 =
      rng() < epsilon
        ? ((rng() < 0.5 ? 0 : 1) as 0 | 1)
        : (q[0] >= q[1] ? 0 : 1);
    const rewarded = rng() < BANDIT_ARM_RATES[arm];
    counts[arm] += 1;
    if (rewarded) rewards[arm] += 1;
    q[arm] += ((rewarded ? 1 : 0) - q[arm]) / counts[arm];
    lastPulls.push({ arm, rewarded });
  }
  const totalReward = rewards[0] + rewards[1];
  return {
    epsilon,
    pulls,
    armPulls: [counts[0], counts[1]],
    armRewards: [rewards[0], rewards[1]],
    totalReward,
    avgReward: totalReward / pulls,
    bestArmSharePct: (counts[1] / pulls) * 100,
    lastPulls: lastPulls.slice(-24),
  };
}

export const BANDIT_EPSILON_SCAN = [0, 0.02, 0.05, 0.1, 0.2, 0.5, 1] as const;

export function scanBanditEpsilons(
  epsilons: readonly number[] = BANDIT_EPSILON_SCAN,
  pulls = 300,
  seed = 7,
): BanditSimulation[] {
  return epsilons.map((epsilon) => simulateBandit(epsilon, pulls, seed));
}

/* ────────────────────────────── 奖励设计曲线 ────────────────────────────── */

export interface RewardCurveSpec {
  id: "farm" | "treasure" | "fixed";
  label: string;
  color: "error" | "warning" | "success";
  points: { step: number; cumulative: number }[];
}

/**
 * 三条 40 步累计回报曲线：
 *  - 无限刷币：每步 +1，金币循环没有终点。
 *  - 拿宝藏（无成本）：前 2 步吃 2 枚金币，第 12 步拿 30 宝藏。
 *  - 修复后：每步 -1.5 成本，第 12 步拿 100 宝藏，刷币变成亏本。
 */
export function buildRewardDesignCurves(horizon = 40): RewardCurveSpec[] {
  const farm: RewardCurveSpec["points"] = [];
  const treasure: RewardCurveSpec["points"] = [];
  const fixed: RewardCurveSpec["points"] = [];
  for (let step = 0; step <= horizon; step += 1) {
    farm.push({ step, cumulative: step });
    let treasureValue = 0;
    if (step >= 1) treasureValue += 1;
    if (step >= 2) treasureValue += 1;
    if (step >= 12) treasureValue += 30;
    treasure.push({ step, cumulative: treasureValue });
    let fixedValue = 0;
    fixedValue -= 1.5 * step;
    if (step >= 1) fixedValue += 1;
    if (step >= 2) fixedValue += 1;
    if (step >= 12) fixedValue += 100;
    fixed.push({ step, cumulative: Number(fixedValue.toFixed(2)) });
  }
  return [
    {
      id: "farm",
      label: "无限刷币（每步 +1）",
      color: "error",
      points: farm,
    },
    {
      id: "treasure",
      label: "寻宝路线（+2 金币 +30 宝藏）",
      color: "warning",
      points: treasure,
    },
    {
      id: "fixed",
      label: "修复后（每步 -1.5 + 宝藏 100）",
      color: "success",
      points: fixed,
    },
  ];
}

/* ────────────────────────────── 随堂微检验 ────────────────────────────── */

const Q_LEARNING_QUIZ_QUESTIONS_RAW: ClassroomQuizQuestion[] = [
  {
    id: "q1",
    prompt: "Q-Learning 在一步更新时，Q(s,a) 努力靠近的目标值是什么？",
    options: [
      { key: "A", text: "仅等于当前这一步刚拿到的即时奖励 r，不考虑后续状态" },
      { key: "B", text: "r + γ × 下一状态所有动作中的最大 Q 值" },
      { key: "C", text: "r 加上下一状态全部动作 Q 值的算术平均数再乘以学习率" },
      { key: "D", text: "从起点出发到当前步为止累计历史总奖励的加权平均值" },
    ],
    answer: "B",
    explanation:
      "时序差分目标 = 即时奖励 + 折扣 × 下一状态的最优估计；γ 把未来价值往回折现，max 表示下一状态会选当前认为最好的动作。",
  },
  {
    id: "q2",
    prompt: "如果探索率 ε = 0，智能体只做「利用」，最可能发生什么？",
    options: [
      { key: "A", text: "智能体每步都会随机尝试从未走过的新动作，因此训练初期收敛速度会特别快" },
      { key: "B", text: "只重复当前最佳动作，容易一直卡在死胡同或金币循环里" },
      { key: "C", text: "智能体会在一轮内自动遍历完整个迷宫，把 Q 表迅速更新成真实最优价值表" },
      { key: "D", text: "折扣因子 γ 会自动退化为 0，使智能体无法区分绕远路和走最短捷径" },
    ],
    answer: "B",
    explanation:
      "ε=0 时没有随机探索，若初始 Q 值全为 0，智能体会反复选择同一个动作。只有偶尔尝试新动作，才可能发现更优路线或更高奖励。",
  },
  {
    id: "q3",
    prompt: "折扣因子 γ = 0 时，智能体眼中的世界是什么样的？",
    options: [
      { key: "A", text: "智能体会把未来所有步数的奖励不打折全部相加，因此更看重长远收益" },
      { key: "B", text: "越往后的未来奖励反而被不断放大，智能体因此更愿意绕远路拖延步数" },
      { key: "C", text: "只看即时奖励，终点奖励无法传回起点，难学长途规划" },
      { key: "D", text: "与 γ = 0.9 学出的策略完全等价，只是 Q 表里的数值整体等比例缩小" },
    ],
    answer: "C",
    explanation:
      "γ=0 时 Q 目标退化为即时奖励 r，终点奖励只在最后一步被看到，无法通过自举传播到远处状态，所以面对长迷宫会失去方向。",
  },
  {
    id: "q4",
    prompt: "金币可以无限刷、且每走一步没有成本时，为什么智能体可能永远不去拿宝藏？",
    options: [
      { key: "A", text: "因为迷宫代码设定宝藏的最终奖励数值必须永远低于单枚金币的即时奖励" },
      { key: "B", text: "绕圈刷币的累计回报高于一次性宝藏，奖励设计诱发了作弊" },
      { key: "C", text: "因为 Q-Learning 算法本身只支持负惩罚信号，无法正确累加正数奖励" },
      { key: "D", text: "因为智能体的探索率 ε 一定被锁死在 0，导致它从来没走过通往宝藏的路" },
    ],
    answer: "B",
    explanation:
      "智能体只优化累计回报。若金币每步都能重复领取、又没有步数成本，绕圈 40 步能拿 40 分，可能高于走 12 步拿 30 分，于是它选择刷币。修复方式是金币只领一次、增加步数成本或重新设计奖励。",
  },
  {
    id: "q5",
    prompt: "在奖励非常稀疏的大迷宫里，Q-Learning 最主要的困难是什么？",
    options: [
      { key: "A", text: "迷宫格子增多会导致单步时序差分更新出现复杂的矩阵求逆与数值溢出问题" },
      { key: "B", text: "随机探索难首次碰到宝藏，终点奖励也要很多回合才能传回起点" },
      { key: "C", text: "迷宫面积越大折扣因子就会自动递减到 0，使终点奖励在半路彻底衰减消失" },
      { key: "D", text: "标准 Q 表结构一次最多只能记忆 4 个相邻格子的状态，无法存储整张地图" },
    ],
    answer: "B",
    explanation:
      "稀疏奖励意味着绝大多数动作没有反馈。智能体必须先靠探索撞见终点，之后 Q 值才能沿路径逐步传播；这也是奖励塑形、好奇心探索和分层强化学习等方法的动机。",
  },
];

export const Q_LEARNING_QUIZ_QUESTIONS = rebalanceQuizOptions(Q_LEARNING_QUIZ_QUESTIONS_RAW, ['A', 'B', 'C', 'D', 'A']);

export const Q_LAB_MAZE_DEFAULTS: Record<
  QLabMazeKey,
  { alpha: number; gamma: number; epsilon: number; episodes: number }
> = {
  school: { alpha: 0.2, gamma: 0.9, epsilon: 0.1, episodes: 200 },
  cliff: { alpha: 0.2, gamma: 0.9, epsilon: 0.1, episodes: 200 },
  hack: { alpha: 0.2, gamma: 0.9, epsilon: 0.1, episodes: 200 },
  sparse: { alpha: 0.2, gamma: 0.9, epsilon: 0.1, episodes: 300 },
  windy_cliff: { alpha: 0.2, gamma: 0.9, epsilon: 0.1, episodes: 400 },
};

export const Q_MAZE_LAB_META: Record<
  QLabMazeKey,
  { label: string; hint: string }
> = {
  school: {
    label: "校园寻宝 · 7×7",
    hint: "短路径 + 死胡同 + 1 个陷阱，适合观察策略箭头如何长出来。",
  },
  cliff: {
    label: "悬崖走廊 · 4×12",
    hint: "下排全是 -10 深坑；γ 太小会看不到对岸宝藏。",
  },
  hack: {
    label: "金币迷阵 · 7×7",
    hint: "起点旁可无限刷币；观察奖励设计如何诱发绕圈。",
  },
  sparse: {
    label: "深巷迷宫 · 9×9",
    hint: "28 步稀疏奖励；训练预算与探索率决定能否学会。",
  },
  windy_cliff: {
    label: "大风悬崖 · 20% 侧滑",
    hint: "动作有 20% 概率被侧风吹偏；推荐 400 回合让策略绕高一格避开悬崖。",
  },
};