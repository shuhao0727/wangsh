import { rebalanceQuizOptions, type ClassroomQuizQuestion } from "../../../../classroom/types";

export type WatermelonPresetKey = "noisy_orchard" | "clean_diagonal" | "island_sweet";
export type MelonFeatureKey = "density" | "knockSound";

export interface WatermelonSample {
  id: string;
  name: string;
  density: number;
  knockSound: number;
  actual: 0 | 1;
  split: "train" | "test";
  noisy?: boolean;
  note?: string;
}

export interface TreeNode {
  id: string;
  depth: number;
  feature?: MelonFeatureKey;
  threshold?: number;
  gini: number;
  sampleCount: number;
  posCount: number;
  negCount: number;
  predProb: number;
  predicted: 0 | 1;
  left?: TreeNode;
  right?: TreeNode;
}

export interface SplitLine {
  feature: MelonFeatureKey;
  threshold: number;
  minOther: number;
  maxOther: number;
  depth: number;
}

export interface DecisionTreeModel {
  root: TreeNode;
  maxDepthReached: number;
  leafCount: number;
  predictProb: (density: number, knockSound: number) => number;
  tracePath: (density: number, knockSound: number) => string[];
  collectSplitLines: () => SplitLine[];
}

export interface ClassifierEvalResult {
  trainAcc: number;
  testAcc: number;
  overfitGap: number;
  testFp: number;
  testFn: number;
  trainCorrect: number;
  trainTotal: number;
  testCorrect: number;
  testTotal: number;
  itemResults: { sample: WatermelonSample; prob: number; predicted: 0 | 1; correct: boolean }[];
}

export interface DepthSweepPoint {
  depth: number;
  trainAcc: number;
  testAcc: number;
  leafCount: number;
}

export interface RandomForestResult {
  trees: DecisionTreeModel[];
  predictProb: (density: number, knockSound: number) => number;
  getVotes: (
    density: number,
    knockSound: number,
  ) => { treeIndex: number; predicted: 0 | 1; prob: number }[];
  trainAcc: number;
  testAcc: number;
  overfitGap: number;
  avgSingleTreeTestAcc: number;
}

export interface BoostingRoundSnapshot {
  round: number;
  trainAcc: number;
  testAcc: number;
  avgAbsResidual: number;
  sampleResiduals: Record<string, number>;
}

export interface GradientBoostingResult {
  rounds: BoostingRoundSnapshot[];
  predictProb: (density: number, knockSound: number) => number;
  predictProbAtRound: (round: number, density: number, knockSound: number) => number;
  trainAcc: number;
  testAcc: number;
  overfitGap: number;
}

export interface DecisionTreeLabLog {
  id: string;
  summary: string;
  modelType: "tree" | "forest" | "gbdt";
  preset: WatermelonPresetKey;
  trainAcc: number;
  testAcc: number;
  overfitGap: number;
}

export interface MelonPkRound {
  id: string;
  name: string;
  density: number;
  knockSound: number;
  clue: string;
  actual: 0 | 1;
  detail: string;
}

export const WATERMELON_PRESET_META: Record<
  WatermelonPresetKey,
  { label: string; badge: string; desc: string }
> = {
  noisy_orchard: {
    label: "雨后含噪瓜园（默认）",
    badge: "60 训 · 30 测 · 含 6 颗贴错标签噪点瓜",
    desc: "成熟好瓜需同时满足「密度 ≥ 46、清脆度 ≥ 46 且综合 ≥ 104」，训练摊刻意混入 6 颗贴错标签的噪点瓜。深树死背噪点会在新瓜摊大翻车，剪枝与集成学习立刻逆转！",
  },
  clean_diagonal: {
    label: "纯净斜线甜瓜带",
    badge: "48 训 · 24 测 · 纯净斜边界",
    desc: "没有标签噪声的理想瓜园。观察单棵决策树如何用横平竖直的阶梯刀线逼近斜向分界线，以及浅树为何一刀切不准。",
  },
  island_sweet: {
    label: "双甜区非线性瓜园",
    badge: "52 训 · 26 测 · 对角双甜岛",
    desc: "早熟皮薄小瓜区与晚熟沙瓤大瓜区形成对角双甜岛（异或棋盘结构）。1 刀浅树准确率跌到 50%+，深树与集成森林才能同时包抄两座甜岛。",
  },
};

export const MELON_PK_ROUNDS: MelonPkRound[] = [
  {
    id: "mpk-1",
    name: "瓜摊 1 号 · 沙瓤黑美人",
    density: 74,
    knockSound: 70,
    clue: "手感沉实、轻弹发出清亮咚咚声。",
    actual: 1,
    detail: "密度 74 + 清脆度 70（双高区），典型熟透甜瓜。",
  },
  {
    id: "mpk-2",
    name: "瓜摊 2 号 · 哑声青皮瓜",
    density: 32,
    knockSound: 34,
    clue: "拿起来略轻发飘，敲起来闷噗噗的。",
    actual: 0,
    detail: "密度 32 + 清脆度 34（双低区），明显生瓜蛋子。",
  },
  {
    id: "mpk-3",
    name: "瓜摊 3 号 · 薄皮早熟甜瓜",
    density: 46,
    knockSound: 68,
    clue: "个头不大密度一般，但敲起来清脆弹手。",
    actual: 1,
    detail: "46 + 68 = 114 ≥ 106！如果浅树只在「密度 ≤ 54」一刀切死，就会漏掉这种薄皮清脆甜瓜。",
  },
  {
    id: "mpk-4",
    name: "瓜摊 4 号 · 厚皮空心瓜",
    density: 64,
    knockSound: 34,
    clue: "瓜皮厚实偏沉，但敲起来声音闷涩没回响。",
    actual: 0,
    detail: "64 + 34 = 98 < 106！单看密度高会误判，结合清脆度才能排除厚皮空心次瓜。",
  },
  {
    id: "mpk-5",
    name: "瓜摊 5 号 · 临界压线甜瓜",
    density: 56,
    knockSound: 55,
    clue: "各项指标刚刚跨过成熟线，靠近斜分界边沿。",
    actual: 1,
    detail: "56 + 55 = 111 ≥ 106，恰好落在甜区一侧。",
  },
  {
    id: "mpk-6",
    name: "瓜摊 6 号 · 压线未熟瓜",
    density: 50,
    knockSound: 49,
    clue: "密度清脆度都刚过半，甜度还差两天日照。",
    actual: 0,
    detail: "50 + 49 = 99 < 106，属于还差火候的次瓜。",
  },
];

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildWatermelonDataset(preset: WatermelonPresetKey): WatermelonSample[] {
  const rng = createMulberry32(
    preset === "noisy_orchard" ? 20260501 : preset === "clean_diagonal" ? 20260502 : 20260503,
  );
  const out: WatermelonSample[] = [];

  if (preset === "island_sweet") {
    // 52 train + 26 test: 两个对角甜区岛 (高密度高脆 或 低密度极脆 vs 其余) — XOR 棋盘结构
    const makeSample = (idx: number, split: "train" | "test") => {
      const quad = idx % 4;
      const baseD = quad === 0 || quad === 2 ? 22 + rng() * 24 : 58 + rng() * 32;
      const baseK = quad === 0 || quad === 1 ? 60 + rng() * 32 : 16 + rng() * 26;
      // quad 0 (低密高脆) & quad 1? Wait: quad 1 is high D, high K (sweet); quad 2 is low D, low K (bad); quad 3 is high D, low K (bad)
      // Wait for XOR: (low D, low K)=0, (high D, high K)=0? No, XOR: (high D, high K)=1 and (low D, low K)? Or (low D, high K)=1 & (high D, low K)=1!
      // Let's make XOR intuitive:
      // quad 0: high D (62..92), high K (62..92) -> 好瓜 (1)
      // quad 1: low D (16..40), low K (18..42) -> 甜小金瓜 (1) (Wait: better: quad 0 high D high K=1, quad 1 low D low K=1? Or high D low K=0, low D high K=0)
      // Actually (high D, high K)=1 & (low D, high K)=0 vs (high D, low K)=0 vs (low D, low K)=1 works, OR (low D, high K)=1 (薄皮早熟瓜) & (high D, low K)=1 (厚皮沙瓤大瓜) vs (low D, low K)=0 & (high D, high K)=0? Even more natural:
      // 两个甜区：早熟薄皮甜区 (D: 20..44, K: 62..90) = 好瓜1；晚熟沉沙甜区 (D: 62..92, K: 22..46) = 好瓜1；
      // 另外两个角：未熟青瓜 (D: 18..42, K: 18..42) = 次瓜0；水分过重水泡瓜 (D: 64..90, K: 64..90) = 次瓜0！
      void baseD;
      void baseK;
      let d: number;
      let k: number;
      let actual: 0 | 1;
      let note: string | undefined;
      if (quad === 0) {
        d = Math.round(18 + rng() * 25);
        k = Math.round(62 + rng() * 28);
        actual = 1;
        note = "早熟薄皮脆甜区";
      } else if (quad === 1) {
        d = Math.round(62 + rng() * 28);
        k = Math.round(20 + rng() * 25);
        actual = 1;
        note = "晚熟沉沙大瓜区";
      } else if (quad === 2) {
        d = Math.round(16 + rng() * 26);
        k = Math.round(16 + rng() * 26);
        actual = 0;
        note = "未熟青涩瓜";
      } else {
        d = Math.round(62 + rng() * 28);
        k = Math.round(62 + rng() * 28);
        actual = 0;
        note = "水泡过熟裂瓜";
      }
      return {
        id: `is-${split}-${idx + 1}`,
        name: `${split === "train" ? "训瓜" : "摊瓜"}#${idx + 1}`,
        density: d,
        knockSound: k,
        actual,
        split,
        note,
      };
    };
    for (let i = 0; i < 52; i += 1) out.push(makeSample(i, "train"));
    for (let i = 0; i < 26; i += 1) out.push(makeSample(i, "test"));
    return out;
  }

  // clean_diagonal: density + knockSound >= 106; noisy_orchard: d >= 46 && k >= 46 && d + k >= 104
  const isSweet = (d: number, k: number): 0 | 1 => {
    if (preset === "clean_diagonal") {
      return d + k >= 106 ? 1 : 0;
    }
    return d >= 46 && k >= 46 && d + k >= 104 ? 1 : 0;
  };

  const trainCount = preset === "clean_diagonal" ? 48 : 54;
  const testCount = preset === "clean_diagonal" ? 24 : 30;

  for (let i = 0; i < trainCount; i += 1) {
    let d = Math.round(12 + rng() * 80);
    let k = Math.round(12 + rng() * 80);
    if (preset === "clean_diagonal") {
      if (Math.abs(d + k - 106) < 6) {
        d = d + k >= 106 ? Math.min(92, d + 5) : Math.max(12, d - 5);
      }
    } else {
      if (Math.abs(d - 46) < 4) d = d >= 46 ? 51 : 40;
      if (Math.abs(k - 46) < 4) k = k >= 46 ? 51 : 40;
      if (Math.abs(d + k - 104) < 5) d = d + k >= 104 ? Math.min(92, d + 5) : Math.max(12, d - 5);
    }
    const actual = isSweet(d, k);
    out.push({
      id: `${preset}-tr-${i + 1}`,
      name: `训瓜#${i + 1}`,
      density: d,
      knockSound: k,
      actual,
      split: "train",
    });
  }

  if (preset === "noisy_orchard") {
    // 刻意在训练摊注入 6 颗标签贴错的「噪点瓜」，诱导深树切出碎孤岛过拟合
    const noisePoints: { d: number; k: number; actual: 0 | 1; note: string }[] = [
      { d: 24, k: 34, actual: 1, note: "贴错标签的噪点瓜（实为生瓜被误标甜瓜）" },
      { d: 34, k: 64, actual: 1, note: "贴错标签的噪点瓜（实为生瓜被误标甜瓜）" },
      { d: 66, k: 26, actual: 1, note: "贴错标签的噪点瓜（诱导深树开孤岛）" },
      { d: 78, k: 72, actual: 0, note: "贴错标签的噪点瓜（实为甜瓜被误标次瓜）" },
      { d: 64, k: 82, actual: 0, note: "贴错标签的噪点瓜（实为甜瓜被误标次瓜）" },
      { d: 84, k: 58, actual: 0, note: "贴错标签的噪点瓜（诱导深树开空洞）" },
    ];
    noisePoints.forEach((np, idx) => {
      out.push({
        id: `noisy-bad-${idx + 1}`,
        name: `噪点瓜#${idx + 1}`,
        density: np.d,
        knockSound: np.k,
        actual: np.actual,
        split: "train",
        noisy: true,
        note: np.note,
      });
    });

    // 测试瓜均匀分布在新瓜摊，包含落入噪点瓜邻域的样本以检验抗过拟合能力
    const testCoords: [number, number][] = [
      [22, 32], [25, 36], [33, 62], [36, 66], [64, 24], [68, 28],
      [76, 70], [80, 74], [62, 80], [66, 84], [82, 56], [86, 60],
      [20, 26], [30, 22], [38, 76], [22, 82], [82, 24], [40, 42],
      [52, 42], [42, 54], [18, 56], [56, 36], [54, 58], [60, 62],
      [74, 86], [88, 78], [68, 66], [56, 74], [72, 54], [84, 84],
    ];
    testCoords.forEach(([d, k], i) => {
      out.push({
        id: `noisy_orchard-te-${i + 1}`,
        name: `新摊瓜#${i + 1}`,
        density: d,
        knockSound: k,
        actual: isSweet(d, k),
        split: "test",
      });
    });
    return out;
  }

  for (let i = 0; i < testCount; i += 1) {
    let d = Math.round(14 + rng() * 78);
    let k = Math.round(14 + rng() * 78);
    if (Math.abs(d + k - 106) < 5) {
      d = d + k >= 106 ? Math.min(92, d + 4) : Math.max(14, d - 4);
    }
    const actual = isSweet(d, k);
    out.push({
      id: `${preset}-te-${i + 1}`,
      name: `新摊瓜#${i + 1}`,
      density: d,
      knockSound: k,
      actual,
      split: "test",
    });
  }

  return out;
}

export function calcGini(pos: number, neg: number): number {
  const total = pos + neg;
  if (total <= 0) return 0;
  const p = pos / total;
  const q = neg / total;
  return Number((1 - p * p - q * q).toFixed(4));
}

export function calcEntropy(pos: number, neg: number): number {
  const total = pos + neg;
  if (total <= 0) return 0;
  let ent = 0;
  if (pos > 0) {
    const p = pos / total;
    ent -= p * Math.log2(p);
  }
  if (neg > 0) {
    const q = neg / total;
    ent -= q * Math.log2(q);
  }
  return Number(ent.toFixed(4));
}

export function evaluateManualSplit(
  samples: WatermelonSample[],
  feature: MelonFeatureKey,
  threshold: number,
): {
  leftPos: number;
  leftNeg: number;
  rightPos: number;
  rightNeg: number;
  parentGini: number;
  weightedGini: number;
  giniGain: number;
  infoGain: number;
} {
  let leftPos = 0;
  let leftNeg = 0;
  let rightPos = 0;
  let rightNeg = 0;

  for (const s of samples) {
    const val = feature === "density" ? s.density : s.knockSound;
    if (val <= threshold) {
      if (s.actual === 1) leftPos += 1;
      else leftNeg += 1;
    } else if (s.actual === 1) {
      rightPos += 1;
    } else {
      rightNeg += 1;
    }
  }

  const totalPos = leftPos + rightPos;
  const totalNeg = leftNeg + rightNeg;
  const total = Math.max(1, totalPos + totalNeg);
  const leftN = leftPos + leftNeg;
  const rightN = rightPos + rightNeg;

  const parentGini = calcGini(totalPos, totalNeg);
  const leftGini = calcGini(leftPos, leftNeg);
  const rightGini = calcGini(rightPos, rightNeg);
  const weightedGini = Number(((leftN / total) * leftGini + (rightN / total) * rightGini).toFixed(4));
  const giniGain = Number((parentGini - weightedGini).toFixed(4));

  const parentEnt = calcEntropy(totalPos, totalNeg);
  const weightedEnt =
    (leftN / total) * calcEntropy(leftPos, leftNeg) +
    (rightN / total) * calcEntropy(rightPos, rightNeg);
  const infoGain = Number((parentEnt - weightedEnt).toFixed(4));

  return {
    leftPos,
    leftNeg,
    rightPos,
    rightNeg,
    parentGini,
    weightedGini,
    giniGain,
    infoGain,
  };
}

export function findBestRootSplit(samples: WatermelonSample[]): {
  feature: MelonFeatureKey;
  threshold: number;
  giniGain: number;
  infoGain: number;
  weightedGini: number;
} {
  let best: {
    feature: MelonFeatureKey;
    threshold: number;
    giniGain: number;
    infoGain: number;
    weightedGini: number;
  } = {
    feature: "density",
    threshold: 50,
    giniGain: -1,
    infoGain: 0,
    weightedGini: 0.5,
  };

  for (const feature of ["density", "knockSound"] as MelonFeatureKey[]) {
    const vals = Array.from(
      new Set(samples.map((s) => (feature === "density" ? s.density : s.knockSound))),
    ).sort((a, b) => a - b);

    for (let i = 0; i < vals.length - 1; i += 1) {
      const th = Number(((vals[i] + vals[i + 1]) / 2).toFixed(1));
      const ev = evaluateManualSplit(samples, feature, th);
      if (ev.giniGain > best.giniGain) {
        best = {
          feature,
          threshold: th,
          giniGain: ev.giniGain,
          infoGain: ev.infoGain,
          weightedGini: ev.weightedGini,
        };
      }
    }
  }

  return best;
}

function getFeatureVal(s: WatermelonSample, f: MelonFeatureKey): number {
  return f === "density" ? s.density : s.knockSound;
}

export function trainDecisionTree(
  samples: WatermelonSample[],
  opts?: {
    maxDepth?: number;
    minSamplesLeaf?: number;
    criterion?: "gini" | "entropy";
    maxFeatures?: 1 | 2;
    rng?: () => number;
  },
): DecisionTreeModel {
  const trainSamples = samples.filter((s) => s.split === "train");
  const pool = trainSamples.length > 0 ? trainSamples : samples;
  const maxDepth = Math.max(1, Math.min(10, Math.round(opts?.maxDepth ?? 3)));
  const minSamplesLeaf = Math.max(1, Math.min(20, Math.round(opts?.minSamplesLeaf ?? 1)));
  const criterion = opts?.criterion ?? "gini";
  const maxFeatures = opts?.maxFeatures ?? 2;
  const rng = opts?.rng;

  let nodeCounter = 0;

  function impurity(pos: number, neg: number): number {
    return criterion === "entropy" ? calcEntropy(pos, neg) : calcGini(pos, neg);
  }

  function buildNode(
    subset: WatermelonSample[],
    depth: number,
  ): TreeNode {
    nodeCounter += 1;
    const id = `n-${nodeCounter}`;
    const posCount = subset.filter((s) => s.actual === 1).length;
    const negCount = subset.length - posCount;
    const total = subset.length;
    const predProb = total > 0 ? posCount / total : 0.5;
    const predicted: 0 | 1 = predProb >= 0.5 ? 1 : 0;
    const gini = calcGini(posCount, negCount);

    const isPure = posCount === 0 || negCount === 0;
    if (isPure || depth >= maxDepth || total < minSamplesLeaf * 2) {
      return {
        id,
        depth,
        gini,
        sampleCount: total,
        posCount,
        negCount,
        predProb,
        predicted,
      };
    }

    const parentImp = impurity(posCount, negCount);
    const features: MelonFeatureKey[] =
      maxFeatures === 1 && rng
        ? [rng() < 0.5 ? "density" : "knockSound"]
        : ["density", "knockSound"];

    let bestGain = 1e-6;
    let bestFeature: MelonFeatureKey | undefined;
    let bestThreshold = 50;
    let bestLeft: WatermelonSample[] = [];
    let bestRight: WatermelonSample[] = [];

    for (const feature of features) {
      const sortedVals = Array.from(
        new Set(subset.map((s) => getFeatureVal(s, feature))),
      ).sort((a, b) => a - b);

      for (let i = 0; i < sortedVals.length - 1; i += 1) {
        const th = (sortedVals[i] + sortedVals[i + 1]) / 2;
        const left: WatermelonSample[] = [];
        const right: WatermelonSample[] = [];
        for (const item of subset) {
          if (getFeatureVal(item, feature) <= th) left.push(item);
          else right.push(item);
        }
        if (left.length < minSamplesLeaf || right.length < minSamplesLeaf) continue;

        const lp = left.filter((s) => s.actual === 1).length;
        const ln = left.length - lp;
        const rp = right.length - (right.length - right.filter((s) => s.actual === 1).length);
        const rn = right.length - rp;

        const childImp =
          (left.length / total) * impurity(lp, ln) +
          (right.length / total) * impurity(rp, rn);
        const gain = parentImp - childImp;

        if (gain > bestGain) {
          bestGain = gain;
          bestFeature = feature;
          bestThreshold = Number(th.toFixed(1));
          bestLeft = left;
          bestRight = right;
        }
      }
    }

    if (!bestFeature) {
      return {
        id,
        depth,
        gini,
        sampleCount: total,
        posCount,
        negCount,
        predProb,
        predicted,
      };
    }

    return {
      id,
      depth,
      feature: bestFeature,
      threshold: bestThreshold,
      gini,
      sampleCount: total,
      posCount,
      negCount,
      predProb,
      predicted,
      left: buildNode(bestLeft, depth + 1),
      right: buildNode(bestRight, depth + 1),
    };
  }

  const root = buildNode(pool, 0);

  function countLeaves(node: TreeNode): number {
    if (!node.left || !node.right) return 1;
    return countLeaves(node.left) + countLeaves(node.right);
  }

  function maxD(node: TreeNode): number {
    if (!node.left || !node.right) return node.depth;
    return Math.max(maxD(node.left), maxD(node.right));
  }

  function predictProb(density: number, knockSound: number): number {
    let cur: TreeNode = root;
    while (cur.left && cur.right && cur.feature && cur.threshold !== undefined) {
      const val = cur.feature === "density" ? density : knockSound;
      cur = val <= cur.threshold ? cur.left : cur.right;
    }
    return cur.predProb;
  }

  function tracePath(density: number, knockSound: number): string[] {
    const path: string[] = [];
    let cur: TreeNode | undefined = root;
    while (cur) {
      path.push(cur.id);
      if (!cur.left || !cur.right || !cur.feature || cur.threshold === undefined) break;
      const val: number = cur.feature === "density" ? density : knockSound;
      const next: TreeNode = val <= cur.threshold ? cur.left : cur.right;
      cur = next;
    }
    return path;
  }

  function collectSplitLines(): SplitLine[] {
    const lines: SplitLine[] = [];
    function walk(
      node: TreeNode,
      minD: number,
      maxDVal: number,
      minK: number,
      maxK: number,
    ) {
      if (!node.left || !node.right || !node.feature || node.threshold === undefined) return;
      if (node.feature === "density") {
        lines.push({
          feature: "density",
          threshold: node.threshold,
          minOther: minK,
          maxOther: maxK,
          depth: node.depth,
        });
        walk(node.left, minD, node.threshold, minK, maxK);
        walk(node.right, node.threshold, maxDVal, minK, maxK);
      } else {
        lines.push({
          feature: "knockSound",
          threshold: node.threshold,
          minOther: minD,
          maxOther: maxDVal,
          depth: node.depth,
        });
        walk(node.left, minD, maxDVal, minK, node.threshold);
        walk(node.right, minD, maxDVal, node.threshold, maxK);
      }
    }
    walk(root, 0, 100, 0, 100);
    return lines;
  }

  return {
    root,
    maxDepthReached: maxD(root),
    leafCount: countLeaves(root),
    predictProb,
    tracePath,
    collectSplitLines,
  };
}

export function evaluateClassifier(
  samples: WatermelonSample[],
  predictProb: (density: number, knockSound: number) => number,
): ClassifierEvalResult {
  const trainSet = samples.filter((s) => s.split === "train");
  const testSet = samples.filter((s) => s.split === "test");

  let trainCorrect = 0;
  let testCorrect = 0;
  let testFp = 0;
  let testFn = 0;

  const itemResults = samples.map((sample) => {
    const prob = predictProb(sample.density, sample.knockSound);
    const predicted: 0 | 1 = prob >= 0.5 ? 1 : 0;
    const correct = predicted === sample.actual;
    if (sample.split === "train") {
      if (correct) trainCorrect += 1;
    } else {
      if (correct) testCorrect += 1;
      else if (sample.actual === 0 && predicted === 1) testFp += 1;
      else if (sample.actual === 1 && predicted === 0) testFn += 1;
    }
    return { sample, prob, predicted, correct };
  });

  const trainTotal = Math.max(1, trainSet.length);
  const testTotal = Math.max(1, testSet.length);
  const trainAcc = Number(((trainCorrect / trainTotal) * 100).toFixed(1));
  const testAcc = Number(((testCorrect / testTotal) * 100).toFixed(1));
  const overfitGap = Number((trainAcc - testAcc).toFixed(1));

  return {
    trainAcc,
    testAcc,
    overfitGap,
    testFp,
    testFn,
    trainCorrect,
    trainTotal: trainSet.length,
    testCorrect,
    testTotal: testSet.length,
    itemResults,
  };
}

export function computeDepthSweep(
  samples: WatermelonSample[],
  minSamplesLeaf = 1,
): DepthSweepPoint[] {
  const points: DepthSweepPoint[] = [];
  for (let depth = 1; depth <= 8; depth += 1) {
    const model = trainDecisionTree(samples, { maxDepth: depth, minSamplesLeaf });
    const ev = evaluateClassifier(samples, model.predictProb);
    points.push({
      depth,
      trainAcc: ev.trainAcc,
      testAcc: ev.testAcc,
      leafCount: model.leafCount,
    });
  }
  return points;
}

export function trainRandomForest(
  samples: WatermelonSample[],
  opts?: { nTrees?: number; maxDepth?: number; minSamplesLeaf?: number; seed?: number },
): RandomForestResult {
  const trainPool = samples.filter((s) => s.split === "train");
  const pool = trainPool.length > 0 ? trainPool : samples;
  const nTrees = Math.max(1, Math.min(35, Math.round(opts?.nTrees ?? 15)));
  const maxDepth = Math.max(1, Math.min(8, Math.round(opts?.maxDepth ?? 4)));
  const minSamplesLeaf = Math.max(1, Math.min(12, Math.round(opts?.minSamplesLeaf ?? 3)));
  const rng = createMulberry32(opts?.seed ?? 20260515);

  const trees: DecisionTreeModel[] = [];
  let singleTreeTestSum = 0;

  for (let t = 0; t < nTrees; t += 1) {
    const boot: WatermelonSample[] = [];
    for (let i = 0; i < pool.length; i += 1) {
      const pick = pool[Math.floor(rng() * pool.length)];
      boot.push(pick);
    }
    const tree = trainDecisionTree(boot, {
      maxDepth,
      minSamplesLeaf,
      maxFeatures: t % 3 === 0 ? 1 : 2,
      rng,
    });
    trees.push(tree);
    singleTreeTestSum += evaluateClassifier(samples, tree.predictProb).testAcc;
  }

  const predictProb = (density: number, knockSound: number) => {
    if (trees.length === 0) return 0.5;
    let sum = 0;
    for (const tree of trees) {
      sum += tree.predictProb(density, knockSound);
    }
    return sum / trees.length;
  };

  const getVotes = (density: number, knockSound: number) =>
    trees.map((tree, idx) => {
      const prob = tree.predictProb(density, knockSound);
      return {
        treeIndex: idx + 1,
        predicted: (prob >= 0.5 ? 1 : 0) as 0 | 1,
        prob,
      };
    });

  const ev = evaluateClassifier(samples, predictProb);
  return {
    trees,
    predictProb,
    getVotes,
    trainAcc: ev.trainAcc,
    testAcc: ev.testAcc,
    overfitGap: ev.overfitGap,
    avgSingleTreeTestAcc: Number((singleTreeTestSum / trees.length).toFixed(1)),
  };
}

interface RegressionTreeNode {
  feature?: MelonFeatureKey;
  threshold?: number;
  leafValue: number;
  left?: RegressionTreeNode;
  right?: RegressionTreeNode;
}

function fitResidualTree(
  items: { sample: WatermelonSample; residual: number; prob: number }[],
  maxDepth: number,
  minLeaf = 3,
): RegressionTreeNode {
  function build(
    sub: { sample: WatermelonSample; residual: number; prob: number }[],
    depth: number,
  ): RegressionTreeNode {
    // Newton-Raphson log-loss step in leaf: sum(r) / sum(p*(1-p))
    const sumR = sub.reduce((acc, it) => acc + it.residual, 0);
    const sumHess = sub.reduce((acc, it) => acc + Math.max(1e-4, it.prob * (1 - it.prob)), 0);
    const leafValue = Math.max(-3, Math.min(3, sumR / Math.max(1e-3, sumHess)));

    if (depth >= maxDepth || sub.length < minLeaf * 2) {
      return { leafValue };
    }

    const meanR = sumR / sub.length;
    const totalSse = sub.reduce((acc, it) => acc + (it.residual - meanR) ** 2, 0);

    let bestGain = 1e-6;
    let bestFeature: MelonFeatureKey | undefined;
    let bestTh = 50;
    let bestL: typeof sub = [];
    let bestR: typeof sub = [];

    for (const feature of ["density", "knockSound"] as MelonFeatureKey[]) {
      const vals = Array.from(
        new Set(sub.map((it) => getFeatureVal(it.sample, feature))),
      ).sort((a, b) => a - b);

      for (let i = 0; i < vals.length - 1; i += 1) {
        const th = (vals[i] + vals[i + 1]) / 2;
        const left: typeof sub = [];
        const right: typeof sub = [];
        for (const it of sub) {
          if (getFeatureVal(it.sample, feature) <= th) left.push(it);
          else right.push(it);
        }
        if (left.length < minLeaf || right.length < minLeaf) continue;

        const lm = left.reduce((a, b) => a + b.residual, 0) / left.length;
        const rm = right.reduce((a, b) => a + b.residual, 0) / right.length;
        const sse =
          left.reduce((a, b) => a + (b.residual - lm) ** 2, 0) +
          right.reduce((a, b) => a + (b.residual - rm) ** 2, 0);
        const gain = totalSse - sse;
        if (gain > bestGain) {
          bestGain = gain;
          bestFeature = feature;
          bestTh = Number(th.toFixed(1));
          bestL = left;
          bestR = right;
        }
      }
    }

    if (!bestFeature) return { leafValue };

    return {
      feature: bestFeature,
      threshold: bestTh,
      leafValue,
      left: build(bestL, depth + 1),
      right: build(bestR, depth + 1),
    };
  }

  return build(items, 0);
}

function predictRegTree(node: RegressionTreeNode, d: number, k: number): number {
  let cur: RegressionTreeNode = node;
  while (cur.left && cur.right && cur.feature && cur.threshold !== undefined) {
    const v = cur.feature === "density" ? d : k;
    cur = v <= cur.threshold ? cur.left : cur.right;
  }
  return cur.leafValue;
}

function sigmoidVal(z: number): number {
  if (z >= 0) {
    const e = Math.exp(-z);
    return 1 / (1 + e);
  }
  const e = Math.exp(z);
  return e / (1 + e);
}

export function trainGradientBoosting(
  samples: WatermelonSample[],
  opts?: { nRounds?: number; learningRate?: number; maxDepth?: number },
): GradientBoostingResult {
  const trainSet = samples.filter((s) => s.split === "train");
  const pool = trainSet.length > 0 ? trainSet : samples;
  const nRounds = Math.max(1, Math.min(20, Math.round(opts?.nRounds ?? 10)));
  const lr = Math.max(0.05, Math.min(1.0, opts?.learningRate ?? 0.45));
  const maxDepth = Math.max(1, Math.min(4, Math.round(opts?.maxDepth ?? 1)));

  const posRate = Math.max(
    0.05,
    Math.min(0.95, pool.filter((s) => s.actual === 1).length / Math.max(1, pool.length)),
  );
  const baseLogit = Math.log(posRate / (1 - posRate));

  const logits = pool.map(() => baseLogit);
  const weakTrees: RegressionTreeNode[] = [];
  const rounds: BoostingRoundSnapshot[] = [];

  for (let r = 1; r <= nRounds; r += 1) {
    const state = pool.map((sample, i) => {
      const prob = sigmoidVal(logits[i]);
      const residual = sample.actual - prob;
      return { sample, residual, prob };
    });

    const tree = fitResidualTree(state, maxDepth, 3);
    weakTrees.push(tree);

    const sampleResiduals: Record<string, number> = {};
    let absResSum = 0;

    for (let i = 0; i < pool.length; i += 1) {
      const s = pool[i];
      logits[i] += lr * predictRegTree(tree, s.density, s.knockSound);
      const nextProb = sigmoidVal(logits[i]);
      const nextAbs = Math.abs(s.actual - nextProb);
      sampleResiduals[s.id] = Number(nextAbs.toFixed(3));
      absResSum += nextAbs;
    }

    const treesSnapshot = [...weakTrees];
    const predictAtCur = (d: number, k: number) => {
      let z = baseLogit;
      for (const wt of treesSnapshot) {
        z += lr * predictRegTree(wt, d, k);
      }
      return sigmoidVal(z);
    };

    const ev = evaluateClassifier(samples, predictAtCur);
    rounds.push({
      round: r,
      trainAcc: ev.trainAcc,
      testAcc: ev.testAcc,
      avgAbsResidual: Number((absResSum / Math.max(1, pool.length)).toFixed(3)),
      sampleResiduals,
    });
  }

  const predictProbAtRound = (round: number, density: number, knockSound: number) => {
    const limit = Math.max(0, Math.min(weakTrees.length, Math.round(round)));
    let z = baseLogit;
    for (let i = 0; i < limit; i += 1) {
      z += lr * predictRegTree(weakTrees[i], density, knockSound);
    }
    return sigmoidVal(z);
  };

  const predictProb = (density: number, knockSound: number) =>
    predictProbAtRound(weakTrees.length, density, knockSound);

  const finalEv = evaluateClassifier(samples, predictProb);
  return {
    rounds,
    predictProb,
    predictProbAtRound,
    trainAcc: finalEv.trainAcc,
    testAcc: finalEv.testAcc,
    overfitGap: finalEv.overfitGap,
  };
}

const DECISION_TREE_QUIZ_QUESTIONS_RAW: ClassroomQuizQuestion[] = [
  {
    id: "dt-q1",
    prompt: "决策树在挑分叉特征和切分点（比如「密度 ≤ 54」）时，追求的是什么目标？",
    options: [
      { key: "A", text: "让切分后左右瓜篮尽量纯（加权基尼不纯度降幅最大）" },
      { key: "B", text: "让切分后左右两个瓜篮所含的西瓜样本数量必须保持严格相等" },
      { key: "C", text: "每次分裂都优先把密度或清脆度极值最大的那一颗瓜单独拆到叶节点" },
      { key: "D", text: "在每个节点随机抽取一个特征与中位数阈值直接向下划分成两支" },
    ],
    answer: "A",
    explanation: "CART 决策树遍历特征与候选阈值，选择使加权基尼不纯度下降最多（基尼增益最大）的那一刀。",
  },
  {
    id: "dt-q2",
    prompt: "当一棵决策树不加剪枝限制（maxDepth=8, minSamplesLeaf=1）时，训练集考到 100% 却在新瓜摊暴跌，最常见的原因是什么？",
    options: [
      { key: "A", text: "树的最大深度仍不够深，还没来得及学到训练集里的主特征规律" },
      { key: "B", text: "树把训练噪点死记硬背成碎孤岛，发生了严重过拟合" },
      { key: "C", text: "基尼不纯度公式在树深度超过 3 层后会自动反转判定方向而失真" },
      { key: "D", text: "训练过程误把测试集样本一并当作纯度基准，导致特征阈值偏移" },
    ],
    answer: "B",
    explanation: "深树不断往下分裂，最终为每一颗标错标签的噪点瓜都切出一个专属小方块，导致在新数据上泛化崩盘。",
  },
  {
    id: "dt-q3",
    prompt: "随机森林（Bagging）之所以比单棵树更稳、不容易被几颗噪点瓜带偏，核心依靠哪两个「随机」机制？",
    options: [
      { key: "A", text: "每轮随机丢弃一半训练样本并把剩余样本的真假标签按比例随机反转" },
      { key: "B", text: "Bootstrap 有放回抽样 + 分裂随机选特征，最后集体投票" },
      { key: "C", text: "每棵树按先后顺序串行训练，专门去拟合前一棵树错判样本的残差梯度" },
      { key: "D", text: "训练完成后把所有单棵树的节点强行拼接成一棵深度翻倍的超级巨树" },
    ],
    answer: "B",
    explanation: "通过样本扰动与特征扰动造出“各有所见”的差异树群，再用多数表决平均掉单棵树的方差与噪点偏执。",
  },
  {
    id: "dt-q4",
    prompt: "梯度提升（Boosting）和随机森林（Bagging）最大的结构区别是什么？",
    options: [
      { key: "A", text: "Boosting 只能处理连续数值的回归任务，完全无法用于二分类判别" },
      { key: "B", text: "森林各树并行投票；Boosting 由浅树串行接力拟合前轮残差" },
      { key: "C", text: "Boosting 要求每棵基学习器的深度必须大于 8，才能保证拟合精度" },
      { key: "D", text: "随机森林不需要使用任何训练标签即可独立完成全部划分与预测" },
    ],
    answer: "B",
    explanation: "Boosting 像接力改错题本：每一轮弱学习器盯着上一轮没猜准的残差方向重点修补，逐步把准确率推高。",
  },
  {
    id: "dt-q5",
    prompt: "为什么单棵标准决策树面对斜线分界（如「密度 + 清脆度 ≥ 106」）时，画出来的边界总是呈锯齿状阶梯？",
    options: [
      { key: "A", text: "每次分裂只用单一特征阈值（x≤c 或 y≤c），切线平行坐标轴" },
      { key: "B", text: "因为网页端 SVG 画布为了保证渲染帧率，只允许绘制水平或垂直折线" },
      { key: "C", text: "因为基尼不纯度与信息增益公式在计算时只能接收整数类型的坐标输入" },
      { key: "D", text: "因为标准 CART 决策树每次切分必须同时联合三个以上特征做线性组合" },
    ],
    answer: "A",
    explanation: "标准轴对齐决策树每次按单特征与阈值切出水平或垂直线，多棵树集成或加深层次后才能用密集阶梯逼近斜边界。",
  },
];

export const DECISION_TREE_QUIZ_QUESTIONS = rebalanceQuizOptions(DECISION_TREE_QUIZ_QUESTIONS_RAW, ['C', 'B', 'D', 'A', 'C']);
