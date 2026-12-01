import { rebalanceQuizOptions, type ClassroomQuizQuestion } from "../../../../classroom/types";

export type CanteenPresetKey = "standard" | "outlier" | "curved";

export interface CanteenPoint {
  id: string;
  people: number;
  waitMin: number;
  split: "train" | "test";
  note?: string;
}

export interface RegressionPkRound {
  id: string;
  title: string;
  timeLabel: string;
  people: number;
  actualWait: number;
  hint: string;
}

export interface GdStep {
  step: number;
  w: number;
  b: number;
  mse: number;
  gradW: number;
  gradB: number;
  exploded: boolean;
}

export interface GdRunResult {
  steps: GdStep[];
  finalW: number;
  finalB: number;
  finalMse: number;
  converged: boolean;
  exploded: boolean;
}

export interface PolyRidgeFit {
  degree: number;
  lambda: number;
  coeffs: number[];
  trainMse: number;
  testMse: number;
  predict: (people: number) => number;
}

export interface RegressionLabLog {
  id: string;
  preset: CanteenPresetKey;
  mode: "gd" | "poly";
  summary: string;
  trainMse: number;
  testMse: number;
}

export const CANTEEN_PRESET_META: Record<
  CanteenPresetKey,
  { label: string; badge: string; desc: string }
> = {
  standard: {
    label: "标准工作日",
    badge: "近线性",
    desc: "排队人数与等待时长近似成正比，适合观察线性回归与梯度下降收敛。",
  },
  outlier: {
    label: "打包大户离群点",
    badge: "含异常值",
    desc: "队伍中混入 2 位一口气打包 10 份盒饭的同学，平方误差会把直线狠狠拉偏。",
  },
  curved: {
    label: "雨天高峰弯曲队列",
    badge: "非线性 + 噪点",
    desc: "人数超过 35 后出餐拥堵加剧呈弯曲上升，高次多项式极易在噪点上剧烈过拟合。",
  },
};

export const REGRESSION_PK_ROUNDS: RegressionPkRound[] = [
  {
    id: "r1",
    title: "刚下第四节课",
    timeLabel: "11:55",
    people: 10,
    actualWait: 4.1,
    hint: "前排 10 人左右，阿姨打菜节奏平稳。",
  },
  {
    id: "r2",
    title: "高二刚放学涌入",
    timeLabel: "12:03",
    people: 24,
    actualWait: 7.4,
    hint: "队伍排到柱子旁边，24 人左右。",
  },
  {
    id: "r3",
    title: "红烧排骨窗口高峰",
    timeLabel: "12:10",
    people: 42,
    actualWait: 12.1,
    hint: "全校最火窗口，长龙已超过 40 人。",
  },
  {
    id: "r4",
    title: "错峰小高潮",
    timeLabel: "12:18",
    people: 32,
    actualWait: 9.6,
    hint: "队伍略有缩短，大约 32 人。",
  },
  {
    id: "r5",
    title: "午休前尾声",
    timeLabel: "12:28",
    people: 16,
    actualWait: 5.5,
    hint: "只剩 16 人收尾排队。",
  },
];

export function buildCanteenDataset(preset: CanteenPresetKey): CanteenPoint[] {
  if (preset === "standard") {
    return [
      { id: "s1", people: 6, waitMin: 3.1, split: "train" },
      { id: "s2", people: 11, waitMin: 4.2, split: "train" },
      { id: "s3", people: 16, waitMin: 5.7, split: "train" },
      { id: "s4", people: 21, waitMin: 6.5, split: "train" },
      { id: "s5", people: 27, waitMin: 8.4, split: "train" },
      { id: "s6", people: 33, waitMin: 9.8, split: "train" },
      { id: "s7", people: 39, waitMin: 11.1, split: "train" },
      { id: "s8", people: 45, waitMin: 12.9, split: "train" },
      { id: "s9", people: 51, waitMin: 14.1, split: "train" },
      { id: "s10", people: 56, waitMin: 15.6, split: "train" },
      { id: "st1", people: 13, waitMin: 4.8, split: "test" },
      { id: "st2", people: 24, waitMin: 7.6, split: "test" },
      { id: "st3", people: 36, waitMin: 10.5, split: "test" },
      { id: "st4", people: 48, waitMin: 13.4, split: "test" },
    ];
  }
  if (preset === "outlier") {
    return [
      { id: "o1", people: 8, waitMin: 3.5, split: "train" },
      { id: "o2", people: 14, waitMin: 5.0, split: "train" },
      { id: "o3", people: 20, waitMin: 6.4, split: "train" },
      { id: "o4", people: 26, waitMin: 8.0, split: "train" },
      { id: "o5", people: 32, waitMin: 9.5, split: "train" },
      { id: "o6", people: 38, waitMin: 11.0, split: "train" },
      { id: "o7", people: 44, waitMin: 12.4, split: "train" },
      { id: "o8", people: 52, waitMin: 14.3, split: "train" },
      { id: "o9", people: 18, waitMin: 16.8, split: "train", note: "社团一次性打包 12 份" },
      { id: "o10", people: 29, waitMin: 18.2, split: "train", note: "临时换大锅多等 8 分钟" },
      { id: "ot1", people: 12, waitMin: 4.5, split: "test" },
      { id: "ot2", people: 23, waitMin: 7.2, split: "test" },
      { id: "ot3", people: 35, waitMin: 10.3, split: "test" },
      { id: "ot4", people: 47, waitMin: 13.1, split: "test" },
    ];
  }
  // curved: nonlinear congestion + realistic noise that causes degree-9 polynomial to wildly overfit
  return [
    { id: "c1", people: 6, waitMin: 3.1, split: "train" },
    { id: "c2", people: 11, waitMin: 2.9, split: "train" },
    { id: "c3", people: 16, waitMin: 4.9, split: "train" },
    { id: "c4", people: 21, waitMin: 4.2, split: "train" },
    { id: "c5", people: 27, waitMin: 6.8, split: "train" },
    { id: "c6", people: 32, waitMin: 6.3, split: "train" },
    { id: "c7", people: 38, waitMin: 9.9, split: "train" },
    { id: "c8", people: 43, waitMin: 10.2, split: "train" },
    { id: "c9", people: 49, waitMin: 14.7, split: "train" },
    { id: "c10", people: 55, waitMin: 16.5, split: "train" },
    { id: "ct1", people: 9, waitMin: 3.2, split: "test" },
    { id: "ct2", people: 19, waitMin: 4.7, split: "test" },
    { id: "ct3", people: 30, waitMin: 6.7, split: "test" },
    { id: "ct4", people: 41, waitMin: 10.4, split: "test" },
    { id: "ct5", people: 52, waitMin: 15.6, split: "test" },
  ];
}

export function predictLinear(people: number, w: number, b: number): number {
  return w * people + b;
}

export function evaluateLinearMse(points: CanteenPoint[], w: number, b: number): number {
  if (points.length === 0) return 0;
  let sum = 0;
  for (const p of points) {
    const err = predictLinear(p.people, w, b) - p.waitMin;
    sum += err * err;
  }
  return Number((sum / points.length).toFixed(3));
}

export function evaluateLinearMae(points: CanteenPoint[], w: number, b: number): number {
  if (points.length === 0) return 0;
  let sum = 0;
  for (const p of points) {
    sum += Math.abs(predictLinear(p.people, w, b) - p.waitMin);
  }
  return Number((sum / points.length).toFixed(2));
}

export function computeOlsLine(points: CanteenPoint[]): { w: number; b: number; mse: number } {
  if (points.length < 2) {
    return { w: 0.25, b: 1.5, mse: evaluateLinearMse(points, 0.25, 1.5) };
  }
  const n = points.length;
  const meanX = points.reduce((acc, p) => acc + p.people, 0) / n;
  const meanY = points.reduce((acc, p) => acc + p.waitMin, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of points) {
    const dx = p.people - meanX;
    num += dx * (p.waitMin - meanY);
    den += dx * dx;
  }
  const w = den > 1e-9 ? num / den : 0;
  const b = meanY - w * meanX;
  return {
    w: Number(w.toFixed(4)),
    b: Number(b.toFixed(3)),
    mse: evaluateLinearMse(points, w, b),
  };
}

/**
 * 批量梯度下降（在归一化特征 u = people / 60 上迭代，再还原为物理斜率 w = wNorm / 60）
 * 使得 lr=0.005 慢爬、lr=0.25 丝滑收敛、lr=1.9 震荡炸飞具有直观教学节奏。
 */
export function runGradientDescent(params: {
  points: CanteenPoint[];
  lr: number;
  steps: number;
  initW?: number;
  initB?: number;
  fixB?: boolean;
}): GdRunResult {
  const { points, lr, steps, initW = 0.02, initB = 0.5, fixB = false } = params;
  const train = points.length > 0 ? points : buildCanteenDataset("standard").filter((p) => p.split === "train");
  const scale = 60;
  let wNorm = initW * scale;
  let b = initB;
  const trace: GdStep[] = [];
  let exploded = false;

  for (let s = 0; s <= steps; s += 1) {
    let mseSum = 0;
    let dWNorm = 0;
    let dB = 0;
    for (const p of train) {
      const u = p.people / scale;
      const err = wNorm * u + b - p.waitMin;
      mseSum += err * err;
      dWNorm += (2 / train.length) * err * u;
      dB += (2 / train.length) * err;
    }
    const mse = mseSum / train.length;
    const isBad = !Number.isFinite(mse) || mse > 500 || Math.abs(wNorm) > 120;
    if (isBad) exploded = true;

    trace.push({
      step: s,
      w: Number((wNorm / scale).toFixed(4)),
      b: Number(b.toFixed(3)),
      mse: isBad ? Math.min(999, Number.isFinite(mse) ? Number(mse.toFixed(1)) : 999) : Number(mse.toFixed(3)),
      gradW: Number.isFinite(dWNorm) ? Number(dWNorm.toFixed(3)) : 0,
      gradB: fixB ? 0 : Number.isFinite(dB) ? Number(dB.toFixed(3)) : 0,
      exploded: isBad,
    });

    if (isBad) break;
    if (s < steps) {
      wNorm -= lr * dWNorm;
      if (!fixB) {
        b -= lr * dB;
      }
    }
  }

  const last = trace[trace.length - 1];
  const ols = computeOlsLine(train);
  const converged = !exploded && last.mse <= ols.mse + 0.6;
  return {
    steps: trace,
    finalW: last.w,
    finalB: last.b,
    finalMse: last.mse,
    converged,
    exploded,
  };
}

export function sampleLossCurve(
  points: CanteenPoint[],
  bFixed: number,
): { w: number; mse: number }[] {
  const out: { w: number; mse: number }[] = [];
  for (let i = 0; i <= 40; i += 1) {
    const w = -0.05 + (i / 40) * 0.6;
    out.push({ w: Number(w.toFixed(4)), mse: evaluateLinearMse(points, w, bFixed) });
  }
  return out;
}

function solveLinearSystem(A: number[][], rhs: number[]): number[] {
  const n = rhs.length;
  const M = A.map((row, idx) => [...row, rhs[idx]]);

  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < n; r += 1) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (pivot !== col) {
      const tmp = M[col];
      M[col] = M[pivot];
      M[pivot] = tmp;
    }
    const diag = M[col][col];
    if (Math.abs(diag) < 1e-12) continue;
    for (let j = col; j <= n; j += 1) M[col][j] /= diag;
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j <= n; j += 1) M[r][j] -= factor * M[col][j];
    }
  }
  return M.map((row) => (Number.isFinite(row[n]) ? row[n] : 0));
}

/**
 * 多项式岭回归（L2 正则化），特征缩放 u = (people - 30) / 30 保证数值稳定
 */
export function fitPolynomialRidge(
  allPoints: CanteenPoint[],
  degree: number,
  lambda: number,
): PolyRidgeFit {
  const train = allPoints.filter((p) => p.split === "train");
  const test = allPoints.filter((p) => p.split === "test");
  const d = Math.max(1, Math.min(9, Math.round(degree)));
  const m = d + 1;

  const toFeatures = (people: number): number[] => {
    const u = (people - 30) / 30;
    const feats = [1];
    let p = 1;
    for (let k = 1; k <= d; k += 1) {
      p *= u;
      feats.push(p);
    }
    return feats;
  };

  const X = train.map((pt) => toFeatures(pt.people));
  const XtX: number[][] = Array.from({ length: m }, () => Array(m).fill(0));
  const XtY: number[] = Array(m).fill(0);

  for (let i = 0; i < train.length; i += 1) {
    const row = X[i];
    const y = train[i].waitMin;
    for (let a = 0; a < m; a += 1) {
      XtY[a] += row[a] * y;
      for (let b = 0; b < m; b += 1) {
        XtX[a][b] += row[a] * row[b];
      }
    }
  }

  // L2 正则化惩罚高阶权重（不对截距项 0 惩罚）
  const reg = Math.max(1e-7, lambda);
  for (let a = 1; a < m; a += 1) {
    XtX[a][a] += reg;
  }
  XtX[0][0] += 1e-8;

  const coeffs = solveLinearSystem(XtX, XtY);
  const predict = (people: number): number => {
    const feats = toFeatures(people);
    let y = 0;
    for (let k = 0; k < m; k += 1) y += coeffs[k] * feats[k];
    return y;
  };

  const calcMse = (pts: CanteenPoint[]): number => {
    if (pts.length === 0) return 0;
    const sum = pts.reduce((acc, pt) => {
      const e = predict(pt.people) - pt.waitMin;
      return acc + e * e;
    }, 0);
    return Number((sum / pts.length).toFixed(3));
  };

  return {
    degree: d,
    lambda,
    coeffs,
    trainMse: calcMse(train),
    testMse: calcMse(test.length > 0 ? test : train),
    predict,
  };
}

export function evaluateExtrapolationWarning(
  predict: (people: number) => number,
  probePeople = 85,
): { probePeople: number; predictedMin: number; absurd: boolean; message: string } {
  const raw = predict(probePeople);
  const predictedMin = Number.isFinite(raw) ? Number(raw.toFixed(1)) : 999;
  const absurd = predictedMin < 5 || predictedMin > 45;
  const message =
    predictedMin < 0
      ? `荒谬外推！预测 ${probePeople} 人排队要等 ${predictedMin} 分钟（居然时光倒流了！）`
      : predictedMin > 45
        ? `失控外推！预测 ${probePeople} 人排队要等 ${predictedMin} 分钟（曲线在样本区外彻底飞天！）`
        : `预测 ${probePeople} 人约需 ${predictedMin} 分钟（仍在合理解释区间内，但外推仍须谨慎）`;
  return { probePeople, predictedMin, absurd, message };
}

const REGRESSION_QUIZ_QUESTIONS_RAW: ClassroomQuizQuestion[] = [
  {
    id: "reg-q1",
    prompt: "在「均方误差正方形」实验中，为什么只混入 2 个打包大户离群点，最优直线就被狠狠往上拉偏？",
    options: [
      { key: "A", text: "平方会剧烈放大较大误差，迫使回归直线优先迁就少数离群点" },
      { key: "B", text: "因为最小二乘法在拟合直线时只会重点读取排名靠后的异常样本点" },
      { key: "C", text: "因为离群点会导致梯度下降的学习率自动清零，使直线斜率停滞不前" },
      { key: "D", text: "因为系统在绘制误差正方形时默认隐藏正常点，只计算离群点的偏差" },
    ],
    answer: "A",
    explanation: "MSE 对误差取平方，异常大误差会形成巨大的红色正方形面积，从而显著拉偏回归线——因此建模前必须检查离群点。",
  },
  {
    id: "reg-q2",
    prompt: "在梯度下降三车竞速中，如果把学习率 η（步长）设得过大，最可能出现什么现象？",
    options: [
      { key: "A", text: "每步跨过碗底来回剧烈震荡，甚至损失值发散炸飞" },
      { key: "B", text: "模型收敛速度一定会大幅加快，且最终训练误差必定严格降到零" },
      { key: "C", text: "模型会在训练过程中自动从一元线性回归切换成高次多项式拟合" },
      { key: "D", text: "梯度方向会立刻反转成正梯度，导致参数原地不动并永久卡在山顶" },
    ],
    answer: "A",
    explanation: "步长过大时会反复跨过最低点并越跳越高，导致损失函数震荡发散。",
  },
  {
    id: "reg-q3",
    prompt: "9 次多项式把训练点的误差压到接近 0，但在新测样本上误差飙升，这属于哪种现象？",
    options: [
      { key: "A", text: "欠拟合（Underfitting）——模型过于简单，连训练集基本趋势都没学会" },
      { key: "B", text: "过拟合（Overfitting）——死记硬背了训练噪点而丧失泛化能力" },
      { key: "C", text: "学习率过小导致的慢爬——迭代步数太少，小球尚未滚到损失函数的碗底" },
      { key: "D", text: "梯度消失现象——高次项导数恒为零，导致模型无法继续更新权重系数" },
    ],
    answer: "B",
    explanation: "模型过度弯曲去贴合每个训练噪点，失去对未知新样本的泛化能力，即过拟合。",
  },
  {
    id: "reg-q4",
    prompt: "给高次多项式加上 L2 正则化（λ > 0）后，曲线立刻变得平滑、测试误差下降，原理是什么？",
    options: [
      { key: "A", text: "系统会自动把训练集中容易引起曲线剧烈波动的样本删掉一半" },
      { key: "B", text: "在损失中惩罚过大的高次项权重，抑制曲线无意义地剧烈抖动" },
      { key: "C", text: "把连续数值的回归任务强行替换成局部投票的 KNN 分类算法" },
      { key: "D", text: "通过把所有输入特征强制取整，让多项式自动退化成一条水平直线" },
    ],
    answer: "B",
    explanation: "L2 正则化通过在损失里加入 λΣw² 限制权重暴涨，从而压平无意义的剧烈波浪。",
  },
  {
    id: "reg-q5",
    prompt: "【深度启发·外推陷阱】小明用 6～16 岁身高数据拟合了一条极准的直线，然后外推预测自己 60 岁能长到 4.8 米。这提醒我们什么？",
    options: [
      { key: "A", text: "回归只在训练区间与规律不变时有效，盲目外推到未知区间极危险" },
      { key: "B", text: "只要把直线换成 9 次多项式，就能精准外推出成年和老年阶段的身高" },
      { key: "C", text: "只要把梯度下降的迭代步数增加到 10000 步，就能彻底解决外推误差" },
      { key: "D", text: "身高与年龄在全生命周期必定严格成正比，问题只在于数据采集太少" },
    ],
    answer: "A",
    explanation: "任何统计回归模型都只能归纳已有分布内的规律，一旦超出数据范围或底层机制改变，盲目外推会得出荒谬结论。",
  },
];

export const REGRESSION_QUIZ_QUESTIONS = rebalanceQuizOptions(REGRESSION_QUIZ_QUESTIONS_RAW, ['D', 'B', 'A', 'C', 'D']);
