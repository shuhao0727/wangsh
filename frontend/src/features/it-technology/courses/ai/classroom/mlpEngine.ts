import { rebalanceQuizOptions, type ClassroomQuizQuestion } from "../../../classroom/types";

export interface MlpPoint {
  id: string;
  x1: number;
  x2: number;
  label: 0 | 1;
}

export type ActivationKind = "tanh" | "relu" | "sigmoid" | "linear";
export type DatasetPresetKey = "xor" | "diagonal" | "circles" | "moons" | "empty";

export interface MlpModel {
  hiddenSize: number;
  activation: ActivationKind;
  /** W1[h][0..1] + b1[h] */
  w1: [number, number][];
  b1: number[];
  /** W2[h] + b2 */
  w2: number[];
  b2: number;
  epoch: number;
}

export interface MlpForwardTrace {
  hiddenPre: number[];
  hiddenAct: number[];
  outPre: number;
  prob: number;
}

export interface MlpTrainPoint {
  epoch: number;
  loss: number;
  accuracy: number;
}

export interface MlpLabLogEntry {
  id: string;
  timestamp: string;
  summary: string;
  accuracy: number;
  loss: number;
  epoch: number;
  hiddenSize: number;
  activation: ActivationKind;
  lr: number;
}

/** 确定性伪随机（保证课堂每次演示稳定可复现） */
function makeRng(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function buildMlpPreset(kind: DatasetPresetKey): MlpPoint[] {
  if (kind === "empty") return [];
  const pts: MlpPoint[] = [];
  const rand = makeRng(kind === "xor" ? 101 : kind === "circles" ? 202 : kind === "moons" ? 303 : 404);
  const jitter = () => (rand() - 0.5) * 0.24;

  if (kind === "diagonal") {
    for (let i = 0; i < 12; i += 1) {
      const x1 = -0.85 + (i % 4) * 0.35 + jitter() * 0.4;
      const x2 = 0.25 + Math.floor(i / 4) * 0.3 + jitter() * 0.4;
      pts.push({ id: `D1-${i}`, x1: clampCoord(x1), x2: clampCoord(x2), label: 1 });
    }
    for (let i = 0; i < 12; i += 1) {
      const x1 = -0.15 + (i % 4) * 0.35 + jitter() * 0.4;
      const x2 = -0.85 + Math.floor(i / 4) * 0.3 + jitter() * 0.4;
      pts.push({ id: `D0-${i}`, x1: clampCoord(x1), x2: clampCoord(x2), label: 0 });
    }
    return pts;
  }

  if (kind === "xor") {
    const centers: { cx: number; cy: number; label: 0 | 1 }[] = [
      { cx: -0.62, cy: 0.62, label: 1 },
      { cx: 0.62, cy: -0.62, label: 1 },
      { cx: -0.62, cy: -0.62, label: 0 },
      { cx: 0.62, cy: 0.62, label: 0 },
    ];
    centers.forEach((c, ci) => {
      for (let i = 0; i < 6; i += 1) {
        const angle = (i / 6) * Math.PI * 2;
        const rad = i === 0 ? 0.04 : 0.22 + (rand() - 0.5) * 0.08;
        pts.push({
          id: `X-${ci}-${i}`,
          x1: clampCoord(c.cx + Math.cos(angle) * rad),
          x2: clampCoord(c.cy + Math.sin(angle) * rad),
          label: c.label,
        });
      }
    });
    return pts;
  }

  if (kind === "circles") {
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      const r = 0.28 + (rand() - 0.5) * 0.1;
      pts.push({
        id: `CI-${i}`,
        x1: clampCoord(Math.cos(a) * r),
        x2: clampCoord(Math.sin(a) * r),
        label: 1,
      });
    }
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2;
      const r = 0.82 + (rand() - 0.5) * 0.1;
      pts.push({
        id: `CO-${i}`,
        x1: clampCoord(Math.cos(a) * r),
        x2: clampCoord(Math.sin(a) * r),
        label: 0,
      });
    }
    return pts;
  }

  // moons
  for (let i = 0; i < 14; i += 1) {
    const t = (i / 13) * Math.PI;
    pts.push({
      id: `M1-${i}`,
      x1: clampCoord(Math.cos(t) * 0.65 - 0.25 + jitter() * 0.35),
      x2: clampCoord(Math.sin(t) * 0.65 - 0.1 + jitter() * 0.35),
      label: 1,
    });
  }
  for (let i = 0; i < 14; i += 1) {
    const t = (i / 13) * Math.PI;
    pts.push({
      id: `M0-${i}`,
      x1: clampCoord(0.25 - Math.cos(t) * 0.65 + jitter() * 0.35),
      x2: clampCoord(0.1 - Math.sin(t) * 0.65 + jitter() * 0.35),
      label: 0,
    });
  }
  return pts;
}

export function clampCoord(v: number): number {
  return Math.max(-1, Math.min(1, Number(v.toFixed(2))));
}

function sigmoid(z: number): number {
  const c = Math.max(-20, Math.min(20, z));
  return 1 / (1 + Math.exp(-c));
}

function actFn(z: number, kind: ActivationKind): number {
  if (kind === "tanh") return Math.tanh(z);
  if (kind === "relu") return z > 0 ? z : 0.02 * z; // LeakyReLU prevents dead neurons in classroom demos
  if (kind === "sigmoid") return sigmoid(z);
  return z;
}

function actDeriv(z: number, a: number, kind: ActivationKind): number {
  if (kind === "tanh") return 1 - a * a;
  if (kind === "relu") return z > 0 ? 1 : 0.02;
  if (kind === "sigmoid") return a * (1 - a);
  return 1;
}

export function createMlpModel(
  hiddenSize: number,
  activation: ActivationKind,
  seed = 42,
): MlpModel {
  const rand = makeRng(seed + hiddenSize * 17);
  const scale = Math.sqrt(2 / (2 + hiddenSize)) * 1.4;
  const w1: [number, number][] = [];
  const b1: number[] = [];
  const w2: number[] = [];
  for (let h = 0; h < hiddenSize; h += 1) {
    w1.push([(rand() * 2 - 1) * scale, (rand() * 2 - 1) * scale]);
    b1.push((rand() * 2 - 1) * 0.35);
    w2.push((rand() * 2 - 1) * scale);
  }
  return {
    hiddenSize,
    activation,
    w1,
    b1,
    w2,
    b2: (rand() * 2 - 1) * 0.2,
    epoch: 0,
  };
}

export function forwardMlp(model: MlpModel, x1: number, x2: number): MlpForwardTrace {
  const hiddenPre: number[] = [];
  const hiddenAct: number[] = [];
  let outPre = model.b2;
  for (let h = 0; h < model.hiddenSize; h += 1) {
    const z = model.w1[h][0] * x1 + model.w1[h][1] * x2 + model.b1[h];
    const a = actFn(z, model.activation);
    hiddenPre.push(z);
    hiddenAct.push(a);
    outPre += model.w2[h] * a;
  }
  return {
    hiddenPre,
    hiddenAct,
    outPre,
    prob: sigmoid(outPre),
  };
}

export function evaluateMlp(
  model: MlpModel,
  points: MlpPoint[],
): { accuracy: number; loss: number; correct: number; total: number; misIds: string[] } {
  if (points.length === 0) {
    return { accuracy: 0, loss: 0, correct: 0, total: 0, misIds: [] };
  }
  let correct = 0;
  let lossSum = 0;
  const misIds: string[] = [];
  for (const pt of points) {
    const { prob } = forwardMlp(model, pt.x1, pt.x2);
    const pClamped = Math.max(1e-6, Math.min(1 - 1e-6, prob));
    lossSum += -(pt.label * Math.log(pClamped) + (1 - pt.label) * Math.log(1 - pClamped));
    const pred = prob >= 0.5 ? 1 : 0;
    if (pred === pt.label) correct += 1;
    else misIds.push(pt.id);
  }
  return {
    accuracy: (correct / points.length) * 100,
    loss: lossSum / points.length,
    correct,
    total: points.length,
    misIds,
  };
}

export function trainMlpSteps(
  model: MlpModel,
  points: MlpPoint[],
  steps: number,
  lr: number,
): { model: MlpModel; history: MlpTrainPoint[] } {
  if (points.length === 0) {
    return { model, history: [] };
  }
  const next: MlpModel = {
    ...model,
    w1: model.w1.map((row) => [row[0], row[1]] as [number, number]),
    b1: [...model.b1],
    w2: [...model.w2],
  };
  const history: MlpTrainPoint[] = [];
  const n = points.length;
  const recordEvery = Math.max(1, Math.floor(steps / 12));

  for (let s = 1; s <= steps; s += 1) {
    const gw1: [number, number][] = Array.from({ length: next.hiddenSize }, () => [0, 0]);
    const gb1: number[] = Array(next.hiddenSize).fill(0);
    const gw2: number[] = Array(next.hiddenSize).fill(0);
    let gb2 = 0;

    for (const pt of points) {
      const tr = forwardMlp(next, pt.x1, pt.x2);
      // Binary cross-entropy + sigmoid output gradient simplifies cleanly to (prob - label)
      const dOut = tr.prob - pt.label;
      gb2 += dOut;
      for (let h = 0; h < next.hiddenSize; h += 1) {
        gw2[h] += dOut * tr.hiddenAct[h];
        const dH = dOut * next.w2[h] * actDeriv(tr.hiddenPre[h], tr.hiddenAct[h], next.activation);
        gw1[h][0] += dH * pt.x1;
        gw1[h][1] += dH * pt.x2;
        gb1[h] += dH;
      }
    }

    const stepLr = lr / n;
    const reg = 0.0008;
    next.b2 -= stepLr * gb2;
    for (let h = 0; h < next.hiddenSize; h += 1) {
      next.w2[h] -= stepLr * gw2[h] + lr * reg * next.w2[h];
      next.w1[h][0] -= stepLr * gw1[h][0] + lr * reg * next.w1[h][0];
      next.w1[h][1] -= stepLr * gw1[h][1] + lr * reg * next.w1[h][1];
      next.b1[h] -= stepLr * gb1[h];
    }
    next.epoch += 1;

    if (s % recordEvery === 0 || s === steps) {
      const ev = evaluateMlp(next, points);
      history.push({ epoch: next.epoch, loss: ev.loss, accuracy: ev.accuracy });
    }
  }

  return { model: next, history };
}

export function evaluateLinearRule(
  points: MlpPoint[],
  w1: number,
  w2: number,
  b: number,
): { accuracy: number; correct: number; total: number; misIds: string[] } {
  if (points.length === 0) return { accuracy: 0, correct: 0, total: 0, misIds: [] };
  let correct = 0;
  const misIds: string[] = [];
  for (const pt of points) {
    const z = w1 * pt.x1 + w2 * pt.x2 + b;
    const pred = z >= 0 ? 1 : 0;
    if (pred === pt.label) correct += 1;
    else misIds.push(pt.id);
  }
  return {
    accuracy: (correct / points.length) * 100,
    correct,
    total: points.length,
    misIds,
  };
}

const RAW_MLP_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = [
  {
    id: "mlp-q1",
    prompt: "为什么单个感知机（1 条直线）无论怎么调权重，在经典异或（XOR）棋盘上准确率最高也只能卡在 50%～75%？",
    options: [
      { key: "A", text: "因为学习率设置过小导致梯度更新过慢" },
      { key: "B", text: "单层感知机只画一条直线，异或数据线性不可分" },
      { key: "C", text: "样本数量不够多，增加到上千点直线即可切开" },
      { key: "D", text: "反向传播公式漏掉了输出层偏置参数更新" },
    ],
    answer: "B",
    explanation: "异或棋盘的对角两块属于同一类，几何上不可能用任何一条直线分开，必须借助多层隐藏神经元折弯决策边界。",
  },
  {
    id: "mlp-q2",
    prompt: "如果我们在 3 层神经网络中把所有隐藏层的非线性激活函数（如 ReLU / Tanh）都去掉，只保留线性加权求和，会发生什么？",
    options: [
      { key: "A", text: "多层线性复合仍等价于单层线性变换，退化成一条直线" },
      { key: "B", text: "计算更省时，但依然可以无压力拟合出弯曲的同心圆边界" },
      { key: "C", text: "网络会自动转为基于欧氏距离投票的 K 近邻分类模式" },
      { key: "D", text: "每一轮训练权重都会指数放大并瞬间造成准确率归零" },
    ],
    answer: "A",
    explanation: "线性函数的复合依然是线性函数！只有引入 ReLU / Tanh / Sigmoid 等非线性激活，深层网络才真正具备拟合弯曲边界的能力。",
  },
  {
    id: "mlp-q3",
    prompt: "把带非线性激活的隐藏层神经元从 H=1 扩展到 H=4 后，为什么网络就能成功切开异或与同心圆？",
    options: [
      { key: "A", text: "只能把原来的单一分界线等比例平移，边界仍然保持笔直" },
      { key: "B", text: "不同隐藏单元分别切出一侧区域并组合，形成弯曲闭合边界" },
      { key: "C", text: "隐藏单元越多就越不需要反向传播，准确率天然直接满分" },
      { key: "D", text: "模型会忽略二维输入坐标，改按训练样本编号死记硬背类别" },
    ],
    answer: "B",
    explanation: "每个隐藏神经元各自划分一条折弯边界，输出层再把多个隐藏特征加权组合起来，从而拼出异或或同心圆所需的非线性区域。",
  },
  {
    id: "mlp-q4",
    prompt: "训练 MLP 时，如果学习率（Learning Rate）设得过小或过大，通常会观察到什么典型现象？",
    options: [
      { key: "A", text: "学习率无论多大都一定收敛，只是最后准确率微差百分之一" },
      { key: "B", text: "学习率越大泛化能力越强，不需要关心损失函数是否振荡" },
      { key: "C", text: "过小收敛极慢甚至停滞，过大则越过谷底并引发强烈振荡" },
      { key: "D", text: "学习率只改变图表的线条粗细，从不参与实际权重数值更新" },
    ],
    answer: "C",
    explanation: "学习率决定每次沿负梯度调整权重的步幅：太小步子挪不动，太大则会跨过最优谷底甚至让 Loss 上下来回震荡。",
  },
  {
    id: "mlp-q5",
    prompt: "在单神经元公式 z = w1·x1 + w2·x2 + b 中，调整偏置项 b 的主要几何作用是什么？",
    options: [
      { key: "A", text: "专门用来控制分界直线在二维平面上的旋转倾斜角度" },
      { key: "B", text: "控制分界线平移距离，不强迫分类边界穿过原点" },
      { key: "C", text: "直接替代所有非线性激活函数，帮单直线弯折切开圆形" },
      { key: "D", text: "决定一次前向推理最多允许读入多少个二维训练样本点" },
    ],
    answer: "B",
    explanation: "权重 (w1, w2) 决定直线的方向，而偏置 b 负责把决策直线整体沿法线平移，否则所有直线都必须卡死经过 (0, 0) 原点。",
  },
];

export const MLP_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = rebalanceQuizOptions(
  RAW_MLP_QUIZ_QUESTIONS,
  ["B", "D", "A", "C", "B"],
);
