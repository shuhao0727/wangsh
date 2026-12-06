/**
 * 第 11 课《典型算法竞技场》引擎
 *
 * 5 种性格数据集 × 5 种分类算法（KNN / 逻辑回归 / 决策树 / 高斯朴素贝叶斯 / RBF-SVM）
 * 同场训练、测试、绘制决策边界并计算 Accuracy / Precision / Recall / F1。
 * 所有随机数使用固定种子，课堂演示、测试与浏览器 Python 结果可复现。
 */

import type { ClassroomQuizQuestion } from "../../../../classroom/types";
import { trainSvm, type SvmPoint } from "../svm/svmEngine";

export type ArenaDatasetKey =
  | "linear"
  | "moons"
  | "circles"
  | "noisy"
  | "imbalanced";

export type ArenaAlgorithmKey = "knn" | "logistic" | "tree" | "gnb" | "svm";

export interface ArenaPoint {
  id: string;
  x: number;
  y: number;
  label: 0 | 1;
  split: "train" | "test";
}

export interface ArenaDataset {
  key: ArenaDatasetKey;
  name: string;
  shortName: string;
  desc: string;
  story: string;
  points: ArenaPoint[];
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  positiveRatioPct: number;
  trainCount: number;
  testCount: number;
}

export interface ArenaParams {
  knnK: number;
  treeDepth: number;
  svmGamma: number;
}

export const ARENA_DEFAULT_PARAMS: ArenaParams = {
  knnK: 15,
  treeDepth: 3,
  svmGamma: 2.5,
};

export interface ArenaMetrics {
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  trainAccuracy: number;
  overfitGap: number;
  testCount: number;
}

export interface ArenaModelResult {
  datasetKey: ArenaDatasetKey;
  algorithm: ArenaAlgorithmKey;
  label: string;
  params: ArenaParams;
  metrics: ArenaMetrics;
  boundary: number[];
  gridSize: number;
  elapsedMs: number;
}

export interface ArenaRun {
  dataset: ArenaDataset;
  results: ArenaModelResult[];
  leader: ArenaModelResult;
  majorityBaseline: ArenaMetrics;
}

export interface ArenaCrossValidation {
  datasetKey: ArenaDatasetKey;
  algorithm: ArenaAlgorithmKey;
  folds: { fold: number; accuracy: number; f1: number }[];
  meanAccuracy: number;
  stdAccuracy: number;
  meanF1: number;
  meanTrainAccuracy: number;
  overfitGap: number;
}

export const ARENA_ALGORITHM_META: Record<
  ArenaAlgorithmKey,
  { label: string; short: string; color: string; bias: string; strength: string }
> = {
  knn: {
    label: "K 近邻（KNN）",
    short: "KNN",
    color: "var(--ws-color-primary)",
    bias: "邻居投票，K 控制平滑度",
    strength: "弯曲边界、无需训练；对量纲和 K 敏感",
  },
  logistic: {
    label: "逻辑回归",
    short: "逻辑回归",
    color: "var(--ws-color-indigo)",
    bias: "一条直线，高偏差",
    strength: "稳定、可解释、概率输出；分不开弯曲数据",
  },
  tree: {
    label: "决策树",
    short: "决策树",
    color: "var(--ws-color-warning)",
    bias: "轴对齐折线，易过拟合",
    strength: "可解释、混合类型友好；容易过拟合",
  },
  gnb: {
    label: "高斯朴素贝叶斯",
    short: "朴素贝叶斯",
    color: "var(--ws-color-violet)",
    bias: "每类一个高斯，边界平滑",
    strength: "小样本快、概率模型；特征独立假设强",
  },
  svm: {
    label: "RBF 支持向量机",
    short: "RBF-SVM",
    color: "var(--ws-color-success)",
    bias: "核函数弯出非线性边界",
    strength: "中小样本非线性强；γ/C 与核参数敏感",
  },
};

export const ARENA_DATASET_META: Record<
  ArenaDatasetKey,
  { label: string; short: string; desc: string; story: string }
> = {
  linear: {
    label: "线性双峰",
    short: "线性",
    desc: "两类点沿对角线分开，边界几乎是一条直线。",
    story: "最理想的情况：简单模型就能拿高分，复杂模型反而可能过拟合噪声。",
  },
  moons: {
    label: "双月牙",
    short: "月牙",
    desc: "两类点像两弯月牙交错，直线切不开。",
    story: "需要弯曲边界：KNN、RBF-SVM、深一点的树有优势。",
  },
  circles: {
    label: "同心圆",
    short: "同心圆",
    desc: "一类包在另一类外面，必须画一个环。",
    story: "线性模型几乎无能为力；核方法或局部邻居能围出环形边界。",
  },
  noisy: {
    label: "高噪重叠",
    short: "高噪",
    desc: "两类高度重叠，再复杂的模型也难超过某个上限。",
    story: "噪声大时，过度复杂的模型会背噪声；简单稳定的模型反而更稳。",
  },
  imbalanced: {
    label: "不平衡样本",
    short: "不平衡",
    desc: "正类只占约 15%，多数类占 85%。",
    story: "全猜多数类就有 85% 准确率，但 F1 为 0；必须看 Precision/Recall。",
  },
};

/* ────────────────────────────── 随机数据 ────────────────────────────── */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng: () => number): number {
  const u = Math.max(1e-9, rng());
  const v = Math.max(1e-9, rng());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildSplit(points: Array<Omit<ArenaPoint, "split">>, seed: number): ArenaPoint[] {
  const rng = mulberry32(seed);
  const result: ArenaPoint[] = [];
  for (const label of [0, 1] as const) {
    const classPoints = points.filter((point) => point.label === label);
    const shuffled = shuffle(classPoints, rng);
    const trainCount = Math.round(shuffled.length * 0.7);
    shuffled.forEach((point, index) => {
      result.push({
        ...point,
        split: index < trainCount ? "train" : "test",
      });
    });
  }
  return result;
}

function computeBounds(points: ArenaPoint[]) {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const pad = 0.35;
  return {
    minX: Math.min(...xs) - pad,
    maxX: Math.max(...xs) + pad,
    minY: Math.min(...ys) - pad,
    maxY: Math.max(...ys) + pad,
  };
}

function makeDataset(
  key: ArenaDatasetKey,
  rawPoints: Array<Omit<ArenaPoint, "split">>,
  seed: number,
): ArenaDataset {
  const points = buildSplit(rawPoints, seed);
  const positives = points.filter((point) => point.label === 1).length;
  const meta = ARENA_DATASET_META[key];
  return {
    key,
    name: meta.label,
    shortName: meta.short,
    desc: meta.desc,
    story: meta.story,
    points,
    bounds: computeBounds(points),
    positiveRatioPct: (positives / points.length) * 100,
    trainCount: points.filter((point) => point.split === "train").length,
    testCount: points.filter((point) => point.split === "test").length,
  };
}

function buildDataset(key: ArenaDatasetKey): ArenaDataset {
  const rng = mulberry32(
    {
      linear: 11,
      moons: 23,
      circles: 37,
      noisy: 51,
      imbalanced: 73,
    }[key],
  );
  const points: Array<Omit<ArenaPoint, "split">> = [];
  let index = 0;
  const add = (x: number, y: number, label: 0 | 1) => {
    points.push({ id: `${key}-${index}`, x, y, label });
    index += 1;
  };

  if (key === "linear") {
    for (let i = 0; i < 100; i += 1) {
      add(-0.9 + gaussian(rng) * 0.55, -0.45 + gaussian(rng) * 0.55, 0);
      add(0.9 + gaussian(rng) * 0.55, 0.45 + gaussian(rng) * 0.55, 1);
    }
  } else if (key === "moons") {
    for (let i = 0; i < 100; i += 1) {
      const t = (i / 99) * Math.PI;
      add(
        Math.cos(t) + gaussian(rng) * 0.11,
        Math.sin(t) + gaussian(rng) * 0.11,
        0,
      );
      add(
        1 - Math.cos(t) + gaussian(rng) * 0.11,
        0.5 - Math.sin(t) + gaussian(rng) * 0.11,
        1,
      );
    }
  } else if (key === "circles") {
    for (let i = 0; i < 90; i += 1) {
      const angle = rng() * Math.PI * 2;
      const radius = 0.48 + gaussian(rng) * 0.07;
      add(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
    }
    for (let i = 0; i < 110; i += 1) {
      const angle = rng() * Math.PI * 2;
      const radius = 1.12 + gaussian(rng) * 0.08;
      add(Math.cos(angle) * radius, Math.sin(angle) * radius, 1);
    }
  } else if (key === "noisy") {
    for (let i = 0; i < 100; i += 1) {
      add(-0.35 + gaussian(rng) * 1.0, gaussian(rng) * 1.0, 0);
      add(0.35 + gaussian(rng) * 1.0, gaussian(rng) * 1.0, 1);
    }
  } else {
    for (let i = 0; i < 170; i += 1) {
      add(-0.65 + gaussian(rng) * 0.7, gaussian(rng) * 0.7, 0);
    }
    for (let i = 0; i < 30; i += 1) {
      add(1.35 + gaussian(rng) * 0.55, 0.65 + gaussian(rng) * 0.55, 1);
    }
  }

  return makeDataset(
    key,
    points,
    {
      linear: 101,
      moons: 202,
      circles: 303,
      noisy: 404,
      imbalanced: 505,
    }[key],
  );
}

const DATASET_CACHE = new Map<ArenaDatasetKey, ArenaDataset>();

export function getArenaDataset(key: ArenaDatasetKey): ArenaDataset {
  const cached = DATASET_CACHE.get(key);
  if (cached) return cached;
  const dataset = buildDataset(key);
  DATASET_CACHE.set(key, dataset);
  return dataset;
}

export const ARENA_DATASET_KEYS: ArenaDatasetKey[] = [
  "linear",
  "moons",
  "circles",
  "noisy",
  "imbalanced",
];

export const ARENA_ALGORITHM_KEYS: ArenaAlgorithmKey[] = [
  "knn",
  "logistic",
  "tree",
  "gnb",
  "svm",
];

/* ────────────────────────────── 算法实现 ────────────────────────────── */

interface TrainedClassifier {
  predict: (x: number, y: number) => 0 | 1;
}

function trainKnn(points: ArenaPoint[], k: number): TrainedClassifier {
  const train = points.filter((point) => point.split === "train");
  const safeK = Math.max(1, Math.min(Math.round(k), train.length));
  return {
    predict: (x, y) => {
      const neighbors = train
        .map((point) => ({
          label: point.label,
          distance: (point.x - x) ** 2 + (point.y - y) ** 2,
        }))
        .sort((a, b) => a.distance - b.distance)
        .slice(0, safeK);
      let votes = 0;
      for (const neighbor of neighbors) votes += neighbor.label === 1 ? 1 : -1;
      return votes >= 0 ? 1 : 0;
    },
  };
}

function trainLogistic(points: ArenaPoint[]): TrainedClassifier {
  const train = points.filter((point) => point.split === "train");
  const meanX = train.reduce((sum, point) => sum + point.x, 0) / train.length;
  const meanY = train.reduce((sum, point) => sum + point.y, 0) / train.length;
  const stdX =
    Math.sqrt(
      train.reduce((sum, point) => sum + (point.x - meanX) ** 2, 0) /
        train.length,
    ) || 1;
  const stdY =
    Math.sqrt(
      train.reduce((sum, point) => sum + (point.y - meanY) ** 2, 0) /
        train.length,
    ) || 1;
  let w1 = 0;
  let w2 = 0;
  let b = 0;
  const lr = 0.35;
  const l2 = 0.01;
  const steps = 700;
  for (let step = 0; step < steps; step += 1) {
    let g1 = 0;
    let g2 = 0;
    let gb = 0;
    for (const point of train) {
      const x1 = (point.x - meanX) / stdX;
      const x2 = (point.y - meanY) / stdY;
      const z = w1 * x1 + w2 * x2 + b;
      const p = 1 / (1 + Math.exp(-z));
      const error = p - point.label;
      g1 += error * x1;
      g2 += error * x2;
      gb += error;
    }
    const n = train.length;
    w1 -= lr * (g1 / n + l2 * w1);
    w2 -= lr * (g2 / n + l2 * w2);
    b -= lr * (gb / n);
  }
  return {
    predict: (x, y) => {
      const x1 = (x - meanX) / stdX;
      const x2 = (y - meanY) / stdY;
      const z = w1 * x1 + w2 * x2 + b;
      return z >= 0 ? 1 : 0;
    },
  };
}

interface TreeNode {
  leaf: boolean;
  label: 0 | 1;
  feature?: 0 | 1;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

function gini(pos: number, neg: number): number {
  const total = pos + neg;
  if (total === 0) return 0;
  const p = pos / total;
  return 1 - p * p - (1 - p) * (1 - p);
}

function buildTree(
  points: ArenaPoint[],
  depth: number,
  maxDepth: number,
): TreeNode {
  const positives = points.filter((point) => point.label === 1).length;
  const negatives = points.length - positives;
  const majority: 0 | 1 = positives >= negatives ? 1 : 0;
  if (
    depth >= maxDepth ||
    points.length < 6 ||
    positives === 0 ||
    negatives === 0
  ) {
    return { leaf: true, label: majority };
  }
  let bestGain = 0;
  let bestFeature: 0 | 1 = 0;
  let bestThreshold = 0;
  let bestLeft: ArenaPoint[] = [];
  let bestRight: ArenaPoint[] = [];
  const parentGini = gini(positives, negatives);
  for (const feature of [0, 1] as const) {
    const values = Array.from(
      new Set(points.map((point) => (feature === 0 ? point.x : point.y))),
    ).sort((a, b) => a - b);
    for (let i = 0; i < values.length - 1; i += 1) {
      const threshold = (values[i] + values[i + 1]) / 2;
      const left = points.filter((point) =>
        feature === 0 ? point.x <= threshold : point.y <= threshold,
      );
      const right = points.filter((point) =>
        feature === 0 ? point.x > threshold : point.y > threshold,
      );
      if (left.length === 0 || right.length === 0) continue;
      const leftPos = left.filter((point) => point.label === 1).length;
      const rightPos = right.filter((point) => point.label === 1).length;
      const weighted =
        (left.length / points.length) * gini(leftPos, left.length - leftPos) +
        (right.length / points.length) *
          gini(rightPos, right.length - rightPos);
      const gain = parentGini - weighted;
      if (gain > bestGain + 1e-9) {
        bestGain = gain;
        bestFeature = feature;
        bestThreshold = threshold;
        bestLeft = left;
        bestRight = right;
      }
    }
  }
  if (bestGain <= 1e-9) return { leaf: true, label: majority };
  return {
    leaf: false,
    label: majority,
    feature: bestFeature,
    threshold: bestThreshold,
    left: buildTree(bestLeft, depth + 1, maxDepth),
    right: buildTree(bestRight, depth + 1, maxDepth),
  };
}

function trainTree(
  points: ArenaPoint[],
  maxDepth: number,
): TrainedClassifier {
  const root = buildTree(
    points.filter((point) => point.split === "train"),
    0,
    Math.max(1, Math.min(8, Math.round(maxDepth))),
  );
  return {
    predict: (x, y) => {
      let node = root;
      while (!node.leaf) {
        const value = node.feature === 0 ? x : y;
        node = value <= (node.threshold ?? 0) ? node.left! : node.right!;
      }
      return node.label;
    },
  };
}

function trainGaussianNb(points: ArenaPoint[]): TrainedClassifier {
  const train = points.filter((point) => point.split === "train");
  const classes = [0, 1] as const;
  const stats = classes.map((label) => {
    const rows = train.filter((point) => point.label === label);
    const xs = rows.map((point) => point.x);
    const ys = rows.map((point) => point.y);
    const meanX = xs.reduce((sum, value) => sum + value, 0) / xs.length;
    const meanY = ys.reduce((sum, value) => sum + value, 0) / ys.length;
    const varX =
      xs.reduce((sum, value) => sum + (value - meanX) ** 2, 0) / xs.length +
      1e-3;
    const varY =
      ys.reduce((sum, value) => sum + (value - meanY) ** 2, 0) / ys.length +
      1e-3;
    return {
      label,
      meanX,
      meanY,
      varX,
      varY,
      prior: rows.length / train.length,
    };
  });
  return {
    predict: (x, y) => {
      const scores = stats.map((stat) => {
        const logLikelihood =
          -0.5 * Math.log(2 * Math.PI * stat.varX) -
          ((x - stat.meanX) ** 2) / (2 * stat.varX) -
          0.5 * Math.log(2 * Math.PI * stat.varY) -
          ((y - stat.meanY) ** 2) / (2 * stat.varY);
        return Math.log(Math.max(1e-9, stat.prior)) + logLikelihood;
      });
      return scores[1] >= scores[0] ? 1 : 0;
    },
  };
}

function trainRbfSvm(
  points: ArenaPoint[],
  gamma: number,
): TrainedClassifier {
  const svmPoints: SvmPoint[] = points.map((point) => ({
    id: point.id,
    name: point.id,
    x: point.x,
    y: point.y,
    label: point.label === 1 ? 1 : -1,
    split: point.split,
  }));
  const model = trainSvm(svmPoints, {
    kernel: "rbf",
    C: 2.5,
    gamma: Math.max(0.2, Math.min(12, gamma)),
  });
  return {
    predict: (x, y) => (model.predict(x, y) === 1 ? 1 : 0),
  };
}

function trainClassifier(
  dataset: ArenaDataset,
  algorithm: ArenaAlgorithmKey,
  params: ArenaParams,
): TrainedClassifier {
  if (algorithm === "knn") return trainKnn(dataset.points, params.knnK);
  if (algorithm === "logistic") return trainLogistic(dataset.points);
  if (algorithm === "tree") return trainTree(dataset.points, params.treeDepth);
  if (algorithm === "gnb") return trainGaussianNb(dataset.points);
  return trainRbfSvm(dataset.points, params.svmGamma);
}

/* ────────────────────────────── 评估与边界 ────────────────────────────── */

export function evaluateClassifier(
  points: ArenaPoint[],
  predict: (x: number, y: number) => 0 | 1,
  split: "train" | "test",
): ArenaMetrics {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  const rows = points.filter((point) => point.split === split);
  for (const point of rows) {
    const pred = predict(point.x, point.y);
    if (pred === 1 && point.label === 1) tp += 1;
    else if (pred === 1 && point.label === 0) fp += 1;
    else if (pred === 0 && point.label === 0) tn += 1;
    else fn += 1;
  }
  const total = Math.max(1, tp + fp + tn + fn);
  const accuracy = ((tp + tn) / total) * 100;
  const precision = tp + fp > 0 ? (tp / (tp + fp)) * 100 : 0;
  const recall = tp + fn > 0 ? (tp / (tp + fn)) * 100 : 0;
  const f1 =
    precision + recall > 0
      ? (2 * precision * recall) / (precision + recall)
      : 0;
  return {
    tp,
    fp,
    tn,
    fn,
    accuracy,
    precision,
    recall,
    f1,
    trainAccuracy: 0,
    overfitGap: 0,
    testCount: rows.length,
  };
}

function addTrainMetrics(
  metrics: ArenaMetrics,
  trainMetrics: ArenaMetrics,
): ArenaMetrics {
  return {
    ...metrics,
    trainAccuracy: trainMetrics.accuracy,
    overfitGap: trainMetrics.accuracy - metrics.accuracy,
  };
}

function computeBoundary(
  predict: (x: number, y: number) => 0 | 1,
  bounds: ArenaDataset["bounds"],
  gridSize: number,
): number[] {
  const cells: number[] = [];
  for (let row = 0; row < gridSize; row += 1) {
    const y =
      bounds.maxY -
      ((row + 0.5) / gridSize) * (bounds.maxY - bounds.minY);
    for (let col = 0; col < gridSize; col += 1) {
      const x =
        bounds.minX +
        ((col + 0.5) / gridSize) * (bounds.maxX - bounds.minX);
      cells.push(predict(x, y));
    }
  }
  return cells;
}

export function trainArenaModel(
  datasetKey: ArenaDatasetKey,
  algorithm: ArenaAlgorithmKey,
  params: ArenaParams = ARENA_DEFAULT_PARAMS,
  gridSize = 40,
): ArenaModelResult {
  const startedAt =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  const dataset = getArenaDataset(datasetKey);
  const classifier = trainClassifier(dataset, algorithm, params);
  const testMetrics = evaluateClassifier(
    dataset.points,
    classifier.predict,
    "test",
  );
  const trainMetrics = evaluateClassifier(
    dataset.points,
    classifier.predict,
    "train",
  );
  const metrics = addTrainMetrics(testMetrics, trainMetrics);
  const boundary = computeBoundary(
    classifier.predict,
    dataset.bounds,
    gridSize,
  );
  const endedAt =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  return {
    datasetKey,
    algorithm,
    label: ARENA_ALGORITHM_META[algorithm].label,
    params,
    metrics,
    boundary,
    gridSize,
    elapsedMs: Math.max(0, endedAt - startedAt),
  };
}

export function majorityBaseline(dataset: ArenaDataset): ArenaMetrics {
  const trainRows = dataset.points.filter((point) => point.split === "train");
  const positives = trainRows.filter((point) => point.label === 1).length;
  const majority: 0 | 1 = positives >= trainRows.length - positives ? 1 : 0;
  const predict = () => majority;
  const testMetrics = evaluateClassifier(dataset.points, predict, "test");
  const trainMetrics = evaluateClassifier(dataset.points, predict, "train");
  return addTrainMetrics(testMetrics, trainMetrics);
}

export function runArena(
  datasetKey: ArenaDatasetKey,
  algorithms: readonly ArenaAlgorithmKey[] = ARENA_ALGORITHM_KEYS,
  params: ArenaParams = ARENA_DEFAULT_PARAMS,
  gridSize = 40,
): ArenaRun {
  const dataset = getArenaDataset(datasetKey);
  const results = algorithms
    .map((algorithm) => trainArenaModel(datasetKey, algorithm, params, gridSize))
    .sort((a, b) => {
      if (b.metrics.f1 !== a.metrics.f1) return b.metrics.f1 - a.metrics.f1;
      return b.metrics.accuracy - a.metrics.accuracy;
    });
  return {
    dataset,
    results,
    leader: results[0],
    majorityBaseline: majorityBaseline(dataset),
  };
}

/* ────────────────────────────── 交叉验证 ────────────────────────────── */

function buildFolds(dataset: ArenaDataset, folds: number): ArenaPoint[][] {
  const result: ArenaPoint[][] = Array.from({ length: folds }, () => []);
  for (const label of [0, 1] as const) {
    const classPoints = dataset.points.filter((point) => point.label === label);
    const shuffled = shuffle(classPoints, mulberry32(900 + label * 17 + folds));
    shuffled.forEach((point, index) => {
      result[index % folds].push({ ...point, split: "test" });
    });
  }
  return result;
}

export function crossValidateArena(
  datasetKey: ArenaDatasetKey,
  algorithm: ArenaAlgorithmKey,
  params: ArenaParams = ARENA_DEFAULT_PARAMS,
  folds = 5,
): ArenaCrossValidation {
  const dataset = getArenaDataset(datasetKey);
  const foldSets = buildFolds(dataset, folds);
  const rows: { fold: number; accuracy: number; f1: number }[] = [];
  let trainAccuracySum = 0;
  for (let fold = 0; fold < folds; fold += 1) {
    const testPoints = foldSets[fold];
    const testIds = new Set(testPoints.map((point) => point.id));
    const trainPoints = dataset.points
      .filter((point) => !testIds.has(point.id))
      .map((point) => ({ ...point, split: "train" as const }));
    const combined = [
      ...trainPoints,
      ...testPoints.map((point) => ({ ...point, split: "test" as const })),
    ];
    const foldDataset: ArenaDataset = {
      ...dataset,
      points: combined,
      trainCount: trainPoints.length,
      testCount: testPoints.length,
    };
    const classifier = trainClassifier(foldDataset, algorithm, params);
    const testMetrics = evaluateClassifier(combined, classifier.predict, "test");
    const trainMetrics = evaluateClassifier(
      combined,
      classifier.predict,
      "train",
    );
    rows.push({
      fold: fold + 1,
      accuracy: testMetrics.accuracy,
      f1: testMetrics.f1,
    });
    trainAccuracySum += trainMetrics.accuracy;
  }
  const mean = (values: number[]) =>
    values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
  const meanAccuracy = mean(rows.map((row) => row.accuracy));
  const variance =
    rows.reduce((sum, row) => sum + (row.accuracy - meanAccuracy) ** 2, 0) /
    Math.max(1, rows.length);
  return {
    datasetKey,
    algorithm,
    folds: rows,
    meanAccuracy,
    stdAccuracy: Math.sqrt(variance),
    meanF1: mean(rows.map((row) => row.f1)),
    meanTrainAccuracy: trainAccuracySum / folds,
    overfitGap: trainAccuracySum / folds - meanAccuracy,
  };
}

/* ────────────────────────────── 自由造题压力测试台 ────────────────────────────── */

export type ArenaStressShape = "moons" | "linear" | "circles";

export interface ArenaStressConfig {
  baseShape: ArenaStressShape;
  noiseLevel: number;
  sampleSize: number;
  extremeImbalance: boolean;
  scaleStretchX: boolean;
}

export const DEFAULT_STRESS_CONFIG: ArenaStressConfig = {
  baseShape: "moons",
  noiseLevel: 0.3,
  sampleSize: 140,
  extremeImbalance: false,
  scaleStretchX: false,
};

export interface ArenaStressAlgorithmScore {
  algorithm: ArenaAlgorithmKey;
  label: string;
  short: string;
  f1: number;
  accuracy: number;
  recall: number;
  trainAccuracy: number;
  overfitGap: number;
  baselineF1: number;
  deltaF1: number;
  rank: number;
}

export interface ArenaStressRunResult {
  config: ArenaStressConfig;
  dataset: ArenaDataset;
  scores: ArenaStressAlgorithmScore[];
  winner: ArenaStressAlgorithmScore;
  mostResilient: ArenaStressAlgorithmScore;
  summaryLabel: string;
}

export function buildStressDataset(config: ArenaStressConfig): ArenaDataset {
  const safeSize = Math.max(60, Math.min(240, Math.round(config.sampleSize)));
  const safeNoise = Math.max(0.05, Math.min(0.8, config.noiseLevel));
  const posCount = config.extremeImbalance
    ? Math.max(15, Math.round(safeSize * 0.15))
    : Math.round(safeSize * 0.5);
  const negCount = Math.max(20, safeSize - posCount);

  const shapeSeed =
    config.baseShape === "linear" ? 701 : config.baseShape === "moons" ? 733 : 769;
  const seed =
    shapeSeed +
    safeSize * 7 +
    Math.round(safeNoise * 100) * 13 +
    (config.extremeImbalance ? 97 : 0) +
    (config.scaleStretchX ? 193 : 0);
  const rng = mulberry32(seed);
  const rawPoints: Array<Omit<ArenaPoint, "split">> = [];
  let idx = 0;
  const pushPt = (x: number, y: number, label: 0 | 1) => {
    const scaledX = config.scaleStretchX ? x * 15 : x;
    rawPoints.push({ id: `stress-${idx}`, x: scaledX, y, label });
    idx += 1;
  };

  if (config.baseShape === "linear") {
    for (let i = 0; i < negCount; i += 1) {
      pushPt(-0.85 + gaussian(rng) * (0.4 + safeNoise), -0.45 + gaussian(rng) * (0.4 + safeNoise), 0);
    }
    for (let i = 0; i < posCount; i += 1) {
      pushPt(0.85 + gaussian(rng) * (0.4 + safeNoise), 0.45 + gaussian(rng) * (0.4 + safeNoise), 1);
    }
  } else if (config.baseShape === "moons") {
    for (let i = 0; i < negCount; i += 1) {
      const t = (i / Math.max(1, negCount - 1)) * Math.PI;
      pushPt(Math.cos(t) + gaussian(rng) * safeNoise, Math.sin(t) + gaussian(rng) * safeNoise, 0);
    }
    for (let i = 0; i < posCount; i += 1) {
      const t = (i / Math.max(1, posCount - 1)) * Math.PI;
      pushPt(
        1 - Math.cos(t) + gaussian(rng) * safeNoise,
        0.5 - Math.sin(t) + gaussian(rng) * safeNoise,
        1,
      );
    }
  } else {
    for (let i = 0; i < negCount; i += 1) {
      const angle = rng() * Math.PI * 2;
      const radius = 0.48 + gaussian(rng) * (safeNoise * 0.55);
      pushPt(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
    }
    for (let i = 0; i < posCount; i += 1) {
      const angle = rng() * Math.PI * 2;
      const radius = 1.15 + gaussian(rng) * (safeNoise * 0.55);
      pushPt(Math.cos(angle) * radius, Math.sin(angle) * radius, 1);
    }
  }

  const points = buildSplit(rawPoints, seed + 503);
  const positives = points.filter((p) => p.label === 1).length;
  const shapeLabel = ARENA_DATASET_META[config.baseShape].short;
  const tags: string[] = [
    shapeLabel,
    `噪${safeNoise.toFixed(2)}`,
    `N=${points.length}`,
  ];
  if (config.extremeImbalance) tags.push("不平衡15%");
  if (config.scaleStretchX) tags.push("X量纲×15");

  return {
    key: config.baseShape,
    name: `压力自造题（${tags.join(" · ")}）`,
    shortName: tags.join("·"),
    desc: "由学生自由组合噪声强度、样本规模、极端不平衡与量纲畸变生成的压力测试集。",
    story: "同一套默认参数在恶劣数据条件下如何分化，最能暴露各算法的真实短板。",
    points,
    bounds: computeBounds(points),
    positiveRatioPct: (positives / Math.max(1, points.length)) * 100,
    trainCount: points.filter((p) => p.split === "train").length,
    testCount: points.filter((p) => p.split === "test").length,
  };
}

export function crossValidateCustomDataset(
  dataset: ArenaDataset,
  algorithm: ArenaAlgorithmKey,
  params: ArenaParams = ARENA_DEFAULT_PARAMS,
  folds = 5,
): ArenaCrossValidation {
  const foldSets = buildFolds(dataset, folds);
  const rows: { fold: number; accuracy: number; f1: number }[] = [];
  let trainAccuracySum = 0;
  for (let fold = 0; fold < folds; fold += 1) {
    const testPoints = foldSets[fold];
    const testIds = new Set(testPoints.map((point) => point.id));
    const trainPoints = dataset.points
      .filter((point) => !testIds.has(point.id))
      .map((point) => ({ ...point, split: "train" as const }));
    const combined = [
      ...trainPoints,
      ...testPoints.map((point) => ({ ...point, split: "test" as const })),
    ];
    const foldDataset: ArenaDataset = {
      ...dataset,
      points: combined,
      trainCount: trainPoints.length,
      testCount: testPoints.length,
    };
    const classifier = trainClassifier(foldDataset, algorithm, params);
    const testMetrics = evaluateClassifier(combined, classifier.predict, "test");
    const trainMetrics = evaluateClassifier(combined, classifier.predict, "train");
    rows.push({
      fold: fold + 1,
      accuracy: testMetrics.accuracy,
      f1: testMetrics.f1,
    });
    trainAccuracySum += trainMetrics.accuracy;
  }
  const mean = (values: number[]) =>
    values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
  const meanAccuracy = mean(rows.map((row) => row.accuracy));
  const variance =
    rows.reduce((sum, row) => sum + (row.accuracy - meanAccuracy) ** 2, 0) /
    Math.max(1, rows.length);
  return {
    datasetKey: dataset.key,
    algorithm,
    folds: rows,
    meanAccuracy,
    stdAccuracy: Math.sqrt(variance),
    meanF1: mean(rows.map((row) => row.f1)),
    meanTrainAccuracy: trainAccuracySum / folds,
    overfitGap: trainAccuracySum / folds - meanAccuracy,
  };
}

const STRESS_BASELINE_CACHE = new Map<string, Record<ArenaAlgorithmKey, number>>();

function getStressBaselineF1(
  baseShape: ArenaStressShape,
  sampleSize: number,
  params: ArenaParams,
): Record<ArenaAlgorithmKey, number> {
  const cacheKey = `${baseShape}-${sampleSize}-${params.knnK}-${params.treeDepth}-${params.svmGamma}`;
  const cached = STRESS_BASELINE_CACHE.get(cacheKey);
  if (cached) return cached;
  const cleanDataset = buildStressDataset({
    baseShape,
    noiseLevel: 0.12,
    sampleSize,
    extremeImbalance: false,
    scaleStretchX: false,
  });
  const map = {} as Record<ArenaAlgorithmKey, number>;
  for (const algorithm of ARENA_ALGORITHM_KEYS) {
    const clf = trainClassifier(cleanDataset, algorithm, params);
    const testMetrics = evaluateClassifier(cleanDataset.points, clf.predict, "test");
    map[algorithm] = testMetrics.f1;
  }
  STRESS_BASELINE_CACHE.set(cacheKey, map);
  return map;
}

export function runStressArena(
  config: ArenaStressConfig,
  params: ArenaParams = ARENA_DEFAULT_PARAMS,
): ArenaStressRunResult {
  const dataset = buildStressDataset(config);
  const baselineMap = getStressBaselineF1(config.baseShape, config.sampleSize, params);

  const rawScores = ARENA_ALGORITHM_KEYS.map((algorithm) => {
    const clf = trainClassifier(dataset, algorithm, params);
    const testMetrics = evaluateClassifier(dataset.points, clf.predict, "test");
    const trainMetrics = evaluateClassifier(dataset.points, clf.predict, "train");
    const metrics = addTrainMetrics(testMetrics, trainMetrics);
    const baselineF1 = baselineMap[algorithm];
    return {
      algorithm,
      label: ARENA_ALGORITHM_META[algorithm].label,
      short: ARENA_ALGORITHM_META[algorithm].short,
      f1: Number(metrics.f1.toFixed(1)),
      accuracy: Number(metrics.accuracy.toFixed(1)),
      recall: Number(metrics.recall.toFixed(1)),
      trainAccuracy: Number(metrics.trainAccuracy.toFixed(1)),
      overfitGap: Number(metrics.overfitGap.toFixed(1)),
      baselineF1: Number(baselineF1.toFixed(1)),
      deltaF1: Number((metrics.f1 - baselineF1).toFixed(1)),
      rank: 0,
    };
  });

  const sorted = [...rawScores]
    .sort((a, b) => {
      if (b.f1 !== a.f1) return b.f1 - a.f1;
      return b.accuracy - a.accuracy;
    })
    .map((item, idx) => ({ ...item, rank: idx + 1 }));

  const mostResilient = [...sorted].sort((a, b) => {
    if (b.deltaF1 !== a.deltaF1) return b.deltaF1 - a.deltaF1;
    return b.f1 - a.f1;
  })[0];

  return {
    config,
    dataset,
    scores: sorted,
    winner: sorted[0],
    mostResilient,
    summaryLabel: dataset.shortName,
  };
}

/* ────────────────────────────── 赛程预设 ────────────────────────────── */

export interface ArenaMatchup {
  datasetKey: ArenaDatasetKey;
  prompt: string;
  options: { key: string; label: string }[];
  answerKey: string;
  explanation: string;
}

/** 关卡 1：三位客户的数据性格与处置方案，混合算法选型与指标判断。 */
export const ARENA_CASES: ArenaMatchup[] = [
  {
    datasetKey: "linear",
    prompt:
      "客户 A：两类点几乎沿对角线分开，业务还需要概率输出和可解释的特征权重。最合适的首选是？",
    options: [
      { key: "knn", label: "KNN：邻居投票，不需要概率" },
      { key: "logistic", label: "逻辑回归：线性边界 + 概率输出 + 权重可解释" },
      { key: "tree", label: "深决策树：把训练集切到最碎" },
      { key: "svm", label: "RBF-SVM：直接上最强非线性核" },
    ],
    answerKey: "logistic",
    explanation:
      "线性可分且需要概率/可解释性时，逻辑回归是最稳妥的首选；在这份小测试集上 KNN/SVM 可能略高，但不代表更稳定或更适合业务。",
  },
  {
    datasetKey: "circles",
    prompt:
      "客户 B：一类点包在另一类外面，形成同心圆。最可能画出环形决策边界的是？",
    options: [
      { key: "logistic", label: "逻辑回归：一条直线切到底" },
      { key: "gnb", label: "高斯朴素贝叶斯：每类一个高斯" },
      { key: "svm", label: "RBF-SVM：核技巧弯出环形边界" },
      { key: "tree", label: "深度=1 的决策树：只切一刀" },
    ],
    answerKey: "svm",
    explanation:
      "RBF-SVM 用核技巧把同心圆映射到高维后切开；线性逻辑回归无法画出环形，深度 1 的树也只能切一刀。",
  },
  {
    datasetKey: "imbalanced",
    prompt:
      "客户 C：正类只占 15%，业务最关心别漏掉正类。评估方案最该选哪个？",
    options: [
      { key: "accuracy", label: "只看 Accuracy，85% 已经很高" },
      { key: "recall_f1", label: "看 Recall / F1 与混淆矩阵，并和多数类基线对比" },
      { key: "delete", label: "删掉少数类，让数据变平衡" },
      { key: "all_positive", label: "把所有样本都预测为正类" },
    ],
    answerKey: "recall_f1",
    explanation:
      "全猜多数类就有 85% 准确率、F1 却是 0。不平衡任务要看少数类 Recall、Precision、F1 与混淆矩阵，不能只看 Accuracy。",
  },
];

export const ARENA_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = [
  {
    id: "aq1",
    prompt: "「没有免费午餐」在机器学习里最准确的含义是？",
    options: [
      { key: "A", text: "总能找到一个万能超强算法，在所有已知与未知数据集上全部拿第一" },
      { key: "B", text: "不存在对所有问题都最优的算法，须结合数据与目标选型" },
      { key: "C", text: "只要是免费开源的机器学习模型，实战表现就一定会稳定高于闭源商业算法" },
      { key: "D", text: "模型结构越复杂、可调参数越多的算法，在任何测试集上的准确率都一定越高" },
    ],
    answer: "B",
    explanation:
      "不同算法有不同的归纳偏置。线性模型、树、核方法各有所长，必须用验证数据比较，而不是迷信某个「最强算法」。",
  },
  {
    id: "aq2",
    prompt: "不平衡数据里，一个「全猜多数类」的模型准确率 85%，应该怎样评价？",
    options: [
      { key: "A", text: "85% 已经是很高的准确率了，完全可以直接忽略少数类直接上线部署" },
      { key: "B", text: "全猜多数类仍能拿到 85%，恰好反过来证明这份样本集其实并不存在类别不平衡" },
      { key: "C", text: "既然整体准确率达到 85% 以上，就说明 F1 也一定很高且少数类都抓住了" },
      { key: "D", text: "准确率会失真，要结合 Recall、Precision、F1 与混淆矩阵" },
    ],
    answer: "D",
    explanation:
      "多数类占 85% 时，全猜多数类就能得到 85% 准确率，但少数类一个都没抓到，Recall 和 F1 都是 0。",
  },
  {
    id: "aq3",
    prompt: "KNN 的 K 从 1 增大到很大，决策边界通常会怎样变化？",
    options: [
      { key: "A", text: "从零碎复杂逐渐变平滑，K 太大时可能欠拟合" },
      { key: "B", text: "从平滑直线逐渐变成碎片化的孤岛，模型会越来越严重地过拟合噪声" },
      { key: "C", text: "无论怎么调整 K 值大小，KNN 画出的分类决策边界形状都完全保持不变" },
      { key: "D", text: "一旦邻居数超过 10，KNN 算法就会自动退化成一条斜率固定的线性回归直线" },
    ],
    answer: "A",
    explanation:
      "K=1 只信最近的一个邻居，边界碎、方差大；K 增大相当于更多邻居投票，边界更平滑，但太大也会把局部结构抹平。",
  },
  {
    id: "aq4",
    prompt: "决策树深度从 1 增到 10，最需要警惕什么？",
    options: [
      { key: "A", text: "随着树不断长深，模型切分能力变弱，欠拟合现象会越来越严重" },
      { key: "B", text: "树深超过 8 层后，决策树会自动变成基于欧氏距离投票的 KNN 分类器" },
      { key: "C", text: "训练集越切越碎，容易死记噪声造成测试集过拟合" },
      { key: "D", text: "只要不断加深决策树层数，它在未见过的新测试集上的准确率一定会单调上升" },
    ],
    answer: "C",
    explanation:
      "深树可以无限切分训练点，训练准确率很高但泛化可能变差；需要用验证集/交叉验证和剪枝控制复杂度。",
  },
  {
    id: "aq5",
    prompt: "做模型选型时，为什么要用交叉验证而不是只看一次训练/测试划分？",
    options: [
      { key: "A", text: "交叉验证能把原始样本复制 5 份，让真实可用于训练的数据量立刻放大 5 倍" },
      { key: "B", text: "只要执行了 5 折交叉验证，模型无论多复杂都能彻底消除测试集过拟合现象" },
      { key: "C", text: "使用了交叉验证之后，项目收尾时就不再需要保留任何独立测试集来做验收" },
      { key: "D", text: "单次划分随机性大，交叉验证能估计均值与波动，防碰巧考好" },
    ],
    answer: "D",
    explanation:
      "单次划分可能碰巧有利。K 折交叉验证轮换验证集，给出均值与标准差，帮助判断模型是否稳定；最终仍要保留独立测试集。",
  },
];