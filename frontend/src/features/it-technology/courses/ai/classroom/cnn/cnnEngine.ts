import { rebalanceQuizOptions, type ClassroomQuizQuestion } from "../../../../classroom/types";

export const IMG_SIZE = 12;

export type KernelPresetId = "horizontal" | "vertical" | "outline" | "sharpen" | "blur";
export type SamplePatternId = "house" | "cross" | "stairs";

export interface KernelPreset {
  id: KernelPresetId;
  name: string;
  desc: string;
  kernel: number[][];
}

export const PRESET_KERNELS: KernelPreset[] = [
  {
    id: "horizontal",
    name: "横边检测核",
    desc: "上面 +1、中间 0、下面 -1，专抓水平横线边界",
    kernel: [
      [1, 1, 1],
      [0, 0, 0],
      [-1, -1, -1],
    ],
  },
  {
    id: "vertical",
    name: "竖边检测核",
    desc: "左边 +1、中间 0、右边 -1，专抓垂直竖线边界",
    kernel: [
      [1, 0, -1],
      [1, 0, -1],
      [1, 0, -1],
    ],
  },
  {
    id: "outline",
    name: "轮廓边缘核",
    desc: "中心 +8 减去四周 8 格，均匀平坦区域归零、只留拐角和边线",
    kernel: [
      [-1, -1, -1],
      [-1, 8, -1],
      [-1, -1, -1],
    ],
  },
  {
    id: "sharpen",
    name: "细节锐化核",
    desc: "放大中心像素减去上下左右均值，让线条边缘更锐利",
    kernel: [
      [0, -1, 0],
      [-1, 5, -1],
      [0, -1, 0],
    ],
  },
  {
    id: "blur",
    name: "均值平滑核",
    desc: "9 格等权平均 (1/9)，抹平噪点锯齿但会柔化边缘",
    kernel: [
      [0.11, 0.11, 0.11],
      [0.11, 0.11, 0.11],
      [0.11, 0.11, 0.11],
    ],
  },
];

function parseAsciiGrid(rows: string[]): number[][] {
  return rows.map((row) => row.split("").map((ch) => (ch === "#" ? 1 : 0)));
}

export const CNN_SAMPLE_IMAGES: Record<
  SamplePatternId,
  { id: SamplePatternId; label: string; grid: number[][] }
> = {
  house: {
    id: "house",
    label: "校园小屋（屋顶+墙壁+窗户）",
    grid: parseAsciiGrid([
      "............",
      ".....##.....",
      "....####....",
      "...##..##...",
      "..##....##..",
      ".##########.",
      "..#......#..",
      "..#..##..#..",
      "..#..##..#..",
      "..#......#..",
      ".##########.",
      "............",
    ]),
  },
  cross: {
    id: "cross",
    label: "校园十字路口（纯横竖交叉）",
    grid: parseAsciiGrid([
      ".....##.....",
      ".....##.....",
      ".....##.....",
      ".....##.....",
      ".....##.....",
      "############",
      "############",
      ".....##.....",
      ".....##.....",
      ".....##.....",
      ".....##.....",
      ".....##.....",
    ]),
  },
  stairs: {
    id: "stairs",
    label: "教学楼台阶（斜阶跃纹）",
    grid: parseAsciiGrid([
      "............",
      "........###.",
      "........###.",
      "......###...",
      "......###...",
      "....###.....",
      "....###.....",
      "..###.......",
      "..###.......",
      "###.........",
      "###.........",
      "............",
    ]),
  },
};

export const CNN_DIGIT_TEMPLATES: number[][][] = [
  // 0
  parseAsciiGrid([
    "............",
    "...######...",
    "..##....##..",
    "..#......#..",
    "..#......#..",
    "..#......#..",
    "..#......#..",
    "..#......#..",
    "..#......#..",
    "..##....##..",
    "...######...",
    "............",
  ]),
  // 1
  parseAsciiGrid([
    "............",
    ".....###....",
    "....####....",
    "...##.##....",
    "......##....",
    "......##....",
    "......##....",
    "......##....",
    "......##....",
    "......##....",
    "...#######..",
    "............",
  ]),
  // 2
  parseAsciiGrid([
    "............",
    "..#######...",
    "..##....##..",
    "........##..",
    ".......##...",
    "......##....",
    "....###.....",
    "...##.......",
    "..##........",
    "..##........",
    "..########..",
    "............",
  ]),
  // 3
  parseAsciiGrid([
    "............",
    "..#######...",
    "..#.....##..",
    "........##..",
    "......###...",
    "....####....",
    "........##..",
    "........##..",
    "..#.....##..",
    "..#######...",
    "............",
    "............",
  ]),
  // 4
  parseAsciiGrid([
    "............",
    "......###...",
    ".....####...",
    "....##.##...",
    "...##..##...",
    "..##...##...",
    "..#########.",
    ".......##...",
    ".......##...",
    ".......##...",
    ".......##...",
    "............",
  ]),
  // 5
  parseAsciiGrid([
    "............",
    "..########..",
    "..##........",
    "..##........",
    "..#######...",
    "........##..",
    "........##..",
    "........##..",
    "..#.....##..",
    "..#######...",
    "............",
    "............",
  ]),
  // 6
  parseAsciiGrid([
    "............",
    "...######...",
    "..##........",
    "..##........",
    "..#######...",
    "..##....##..",
    "..##....##..",
    "..##....##..",
    "..##....##..",
    "...######...",
    "............",
    "............",
  ]),
  // 7
  parseAsciiGrid([
    "............",
    "..########..",
    "..#.....##..",
    ".......##...",
    "......##....",
    ".....##.....",
    "....##......",
    "....##......",
    "...##.......",
    "...##.......",
    "............",
    "............",
  ]),
  // 8
  parseAsciiGrid([
    "............",
    "...######...",
    "..##....##..",
    "..##....##..",
    "...######...",
    "..##....##..",
    "..##....##..",
    "..##....##..",
    "..##....##..",
    "...######...",
    "............",
    "............",
  ]),
  // 9
  parseAsciiGrid([
    "............",
    "...######...",
    "..##....##..",
    "..##....##..",
    "..##....##..",
    "...#######..",
    "........##..",
    "........##..",
    "..##....##..",
    "...######...",
    "............",
    "............",
  ]),
];

export interface Conv2dResult {
  rawMap: number[][];
  reluMap: number[][];
  pooledMap: number[][];
  outRows: number;
  outCols: number;
  poolRows: number;
  poolCols: number;
}

export interface ConvPatchDetail {
  terms: { r: number; c: number; pixel: number; weight: number; product: number }[];
  sum: number;
  reluVal: number;
}

export function padImageZero(image: number[][], pad: number): number[][] {
  if (pad <= 0) return image;
  const rows = image.length;
  const cols = image[0]?.length ?? 0;
  const out: number[][] = [];
  for (let r = 0; r < rows + pad * 2; r += 1) {
    const row: number[] = [];
    for (let c = 0; c < cols + pad * 2; c += 1) {
      const sr = r - pad;
      const sc = c - pad;
      row.push(sr >= 0 && sr < rows && sc >= 0 && sc < cols ? image[sr][sc] : 0);
    }
    out.push(row);
  }
  return out;
}

export function maxPool2x2(map: number[][]): number[][] {
  const rows = map.length;
  const cols = map[0]?.length ?? 0;
  const pRows = Math.floor(rows / 2);
  const pCols = Math.floor(cols / 2);
  const out: number[][] = [];
  for (let r = 0; r < pRows; r += 1) {
    const row: number[] = [];
    for (let c = 0; c < pCols; c += 1) {
      const a = map[r * 2][c * 2];
      const b = map[r * 2][c * 2 + 1];
      const d = map[r * 2 + 1][c * 2];
      const e = map[r * 2 + 1][c * 2 + 1];
      row.push(Number(Math.max(a, b, d, e).toFixed(3)));
    }
    out.push(row);
  }
  return out;
}

export function applyConv2d(
  image: number[][],
  kernel: number[][],
  opts?: { stride?: 1 | 2; zeroPad?: 0 | 1 },
): Conv2dResult {
  const stride = opts?.stride ?? 1;
  const zeroPad = opts?.zeroPad ?? 0;
  const padded = padImageZero(image, zeroPad);
  const pRows = padded.length;
  const pCols = padded[0]?.length ?? 0;
  const rawMap: number[][] = [];
  const reluMap: number[][] = [];

  for (let r = 0; r + 2 < pRows; r += stride) {
    const rawRow: number[] = [];
    const reluRow: number[] = [];
    for (let c = 0; c + 2 < pCols; c += stride) {
      let acc = 0;
      for (let kr = 0; kr < 3; kr += 1) {
        for (let kc = 0; kc < 3; kc += 1) {
          acc += padded[r + kr][c + kc] * kernel[kr][kc];
        }
      }
      const rounded = Number(acc.toFixed(3));
      rawRow.push(rounded);
      reluRow.push(rounded > 0 ? rounded : 0);
    }
    rawMap.push(rawRow);
    reluMap.push(reluRow);
  }

  const pooledMap = maxPool2x2(reluMap);
  return {
    rawMap,
    reluMap,
    pooledMap,
    outRows: rawMap.length,
    outCols: rawMap[0]?.length ?? 0,
    poolRows: pooledMap.length,
    poolCols: pooledMap[0]?.length ?? 0,
  };
}

export function inspectConvPatch(
  image: number[][],
  kernel: number[][],
  outRow: number,
  outCol: number,
  opts?: { stride?: 1 | 2; zeroPad?: 0 | 1 },
): ConvPatchDetail {
  const stride = opts?.stride ?? 1;
  const zeroPad = opts?.zeroPad ?? 0;
  const padded = padImageZero(image, zeroPad);
  const startR = outRow * stride;
  const startC = outCol * stride;
  const terms: ConvPatchDetail["terms"] = [];
  let sum = 0;
  for (let kr = 0; kr < 3; kr += 1) {
    for (let kc = 0; kc < 3; kc += 1) {
      const rr = startR + kr;
      const cc = startC + kc;
      const pixel = padded[rr]?.[cc] ?? 0;
      const weight = kernel[kr][kc];
      const product = Number((pixel * weight).toFixed(3));
      sum += pixel * weight;
      terms.push({ r: rr - zeroPad, c: cc - zeroPad, pixel, weight, product });
    }
  }
  const rounded = Number(sum.toFixed(3));
  return {
    terms,
    sum: rounded,
    reluVal: rounded > 0 ? rounded : 0,
  };
}

export function shiftImage2d(image: number[][], dx: number, dy: number): number[][] {
  const rows = image.length;
  const cols = image[0]?.length ?? 0;
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => {
      const sr = r - dy;
      const sc = c - dx;
      return sr >= 0 && sr < rows && sc >= 0 && sc < cols ? image[sr][sc] : 0;
    }),
  );
}

export function compareMlpVsCnnParams(
  imgSide: number,
  channels: number,
  numFilters: number,
  kernelSize: number,
  numClasses: number,
): {
  mlpFirstLayerParams: number;
  cnnConvParams: number;
  totalCnnParams: number;
  reductionRatio: number;
} {
  const hiddenMlp = 128;
  const mlpFirstLayerParams = imgSide * imgSide * channels * hiddenMlp + hiddenMlp;
  const cnnConvParams = numFilters * (kernelSize * kernelSize * channels + 1);
  const pooledSide = Math.max(1, Math.floor((imgSide - kernelSize + 1) / 2));
  const headParams = pooledSide * pooledSide * numFilters * numClasses + numClasses;
  const totalCnnParams = cnnConvParams + headParams;
  return {
    mlpFirstLayerParams,
    cnnConvParams,
    totalCnnParams,
    reductionRatio: Number((mlpFirstLayerParams / Math.max(1, totalCnnParams)).toFixed(1)),
  };
}

export function evaluateHorizontalKernelChallenge(kernel: number[][]): {
  passed: boolean;
  horizScore: number;
  vertScore: number;
  reason: string;
} {
  const horizImg = parseAsciiGrid([
    "............",
    "............",
    ".##########.",
    ".##########.",
    "............",
    "............",
    ".##########.",
    ".##########.",
    "............",
    "............",
    "............",
    "............",
  ]);
  const vertImg = parseAsciiGrid([
    "............",
    "..##....##..",
    "..##....##..",
    "..##....##..",
    "..##....##..",
    "..##....##..",
    "..##....##..",
    "..##....##..",
    "..##....##..",
    "..##....##..",
    "..##....##..",
    "............",
  ]);

  const meanPos = (map: number[][]) => {
    let s = 0;
    let cnt = 0;
    for (const row of map) {
      for (const v of row) {
        s += v;
        cnt += 1;
      }
    }
    return Number((s / Math.max(1, cnt)).toFixed(3));
  };

  const horizScore = meanPos(applyConv2d(horizImg, kernel).reluMap);
  const vertScore = meanPos(applyConv2d(vertImg, kernel).reluMap);
  const passed = horizScore >= 0.45 && horizScore > vertScore * 2.2;
  const reason = passed
    ? `横线平均响应 ${horizScore.toFixed(2)} 远大于竖线 ${vertScore.toFixed(2)}，成功过滤横边！`
    : horizScore < 0.45
      ? `横线平均响应仅 ${horizScore.toFixed(2)} 偏弱，试着在上行填正值(+1/+2)、下行填负值(-1/-2)。`
      : `横线(${horizScore.toFixed(2)})与竖线(${vertScore.toFixed(2)})区分度还不够，需让每行内部数值均衡且上下符号相反。`;
  return { passed, horizScore, vertScore, reason };
}

// ============================================================
// 轻量 4 通道卷积神经网络 (0~9 手写数字实时识别 + 平铺基线对比)
// ============================================================

const CNN_FIXED_KERNELS: { name: string; kernel: number[][] }[] = [
  {
    name: "横边特征",
    kernel: [
      [1, 1, 1],
      [0, 0, 0],
      [-1, -1, -1],
    ],
  },
  {
    name: "竖边特征",
    kernel: [
      [1, 0, -1],
      [1, 0, -1],
      [1, 0, -1],
    ],
  },
  {
    name: "左斜↗特征",
    kernel: [
      [0, 1, 1],
      [-1, 0, 1],
      [-1, -1, 0],
    ],
  },
  {
    name: "右斜↘特征",
    kernel: [
      [1, 1, 0],
      [1, 0, -1],
      [0, -1, -1],
    ],
  },
];

function extractCnnFeatureBundle(img: number[][]): {
  vec: number[];
  channels: number[][][];
  pooledChannels: number[][][];
} {
  const channels: number[][][] = [];
  const pooledChannels: number[][][] = [];
  const vec: number[] = [];

  for (const fk of CNN_FIXED_KERNELS) {
    const conv = applyConv2d(img, fk.kernel, { stride: 1, zeroPad: 0 });
    channels.push(conv.reluMap);
    pooledChannels.push(conv.pooledMap);
    for (const row of conv.pooledMap) {
      for (const v of row) {
        vec.push(v / 3.0);
      }
    }
  }

  // 增加 4×4 空间均值密度块（共 16 维），补充整体墨水分布位置
  for (let br = 0; br < 4; br += 1) {
    for (let bc = 0; bc < 4; bc += 1) {
      let sum = 0;
      for (let dr = 0; dr < 3; dr += 1) {
        for (let dc = 0; dc < 3; dc += 1) {
          sum += img[br * 3 + dr]?.[bc * 3 + dc] ?? 0;
        }
      }
      vec.push(sum / 9);
    }
  }

  return { vec, channels, pooledChannels };
}

function extractFlatFeatureVec(img: number[][]): number[] {
  const vec: number[] = [];
  for (let r = 0; r < IMG_SIZE; r += 1) {
    for (let c = 0; c < IMG_SIZE; c += 1) {
      vec.push(img[r]?.[c] ?? 0);
    }
  }
  return vec;
}

function softmaxVec(logits: number[]): number[] {
  const m = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(v - m));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sum);
}

function trainLinearSoftmaxHead(
  samples: { x: number[]; y: number; weight: number }[],
  dim: number,
  epochs: number,
  lr: number,
  reg: number,
): { w: number[][]; b: number[] } {
  const classes = 10;
  const w: number[][] = Array.from({ length: classes }, () => Array(dim).fill(0));
  const b: number[] = Array(classes).fill(0);
  const totalW = samples.reduce((acc, s) => acc + s.weight, 0) || 1;

  for (let ep = 0; ep < epochs; ep += 1) {
    const gw: number[][] = Array.from({ length: classes }, () => Array(dim).fill(0));
    const gb: number[] = Array(classes).fill(0);

    for (const s of samples) {
      const logits = w.map((wc, c) => {
        let dot = b[c];
        for (let j = 0; j < dim; j += 1) dot += wc[j] * s.x[j];
        return dot;
      });
      const probs = softmaxVec(logits);
      for (let c = 0; c < classes; c += 1) {
        const err = (probs[c] - (c === s.y ? 1 : 0)) * s.weight;
        gb[c] += err;
        for (let j = 0; j < dim; j += 1) {
          gw[c][j] += err * s.x[j];
        }
      }
    }

    const scale = lr / totalW;
    for (let c = 0; c < classes; c += 1) {
      b[c] -= scale * gb[c];
      for (let j = 0; j < dim; j += 1) {
        w[c][j] -= scale * gw[c][j] + lr * reg * w[c][j];
      }
    }
  }

  return { w, b };
}

const PRETRAINED_HEADS = (() => {
  const cnnSamples: { x: number[]; y: number; weight: number }[] = [];
  const flatSamples: { x: number[]; y: number; weight: number }[] = [];
  const shifts: [number, number, number][] = [
    [0, 0, 2.0],
    [1, 0, 1.0],
    [-1, 0, 1.0],
    [0, 1, 1.0],
    [0, -1, 1.0],
  ];

  CNN_DIGIT_TEMPLATES.forEach((tpl, digit) => {
    for (const [dx, dy, weight] of shifts) {
      const shifted = dx === 0 && dy === 0 ? tpl : shiftImage2d(tpl, dx, dy);
      cnnSamples.push({ x: extractCnnFeatureBundle(shifted).vec, y: digit, weight });
      if (dx === 0 && dy === 0) {
        flatSamples.push({ x: extractFlatFeatureVec(shifted), y: digit, weight: 1.0 });
      }
    }
  });

  const cnnDim = cnnSamples[0].x.length;
  const flatDim = flatSamples[0].x.length;
  return {
    cnn: trainLinearSoftmaxHead(cnnSamples, cnnDim, 140, 0.35, 0.0015),
    flat: trainLinearSoftmaxHead(flatSamples, flatDim, 120, 0.3, 0.002),
  };
})();

export interface CnnDigitPrediction {
  predictedDigit: number;
  confidence: number;
  probs: number[];
  top3: { digit: number; prob: number }[];
  channels: number[][][];
  pooledChannels: number[][][];
  channelNames: string[];
}

export function classifyDigitWithCnn(img: number[][]): CnnDigitPrediction {
  const { vec, channels, pooledChannels } = extractCnnFeatureBundle(img);
  const { w, b } = PRETRAINED_HEADS.cnn;
  const logits = w.map((wc, c) => {
    let dot = b[c];
    for (let j = 0; j < vec.length; j += 1) dot += wc[j] * vec[j];
    return dot;
  });
  const probs = softmaxVec(logits);
  let best = 0;
  for (let i = 1; i < probs.length; i += 1) {
    if (probs[i] > probs[best]) best = i;
  }
  const top3 = probs
    .map((prob, digit) => ({ digit, prob }))
    .sort((a, b) => b.prob - a.prob)
    .slice(0, 3);
  return {
    predictedDigit: best,
    confidence: probs[best],
    probs,
    top3,
    channels,
    pooledChannels,
    channelNames: CNN_FIXED_KERNELS.map((k) => k.name),
  };
}

export function classifyDigitFlatBaseline(img: number[][]): {
  predictedDigit: number;
  confidence: number;
} {
  const vec = extractFlatFeatureVec(img);
  const { w, b } = PRETRAINED_HEADS.flat;
  const logits = w.map((wc, c) => {
    let dot = b[c];
    for (let j = 0; j < vec.length; j += 1) dot += wc[j] * vec[j];
    return dot;
  });
  const probs = softmaxVec(logits);
  let best = 0;
  for (let i = 1; i < probs.length; i += 1) {
    if (probs[i] > probs[best]) best = i;
  }
  return { predictedDigit: best, confidence: probs[best] };
}

export interface CnnLabLog {
  id: string;
  timestamp: string;
  summary: string;
  cnnPred: number;
  cnnConf: number;
  flatPred: number;
}

const RAW_CNN_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = [
  {
    id: "cnn-q1",
    prompt: "在卷积层中，同一个 3×3 卷积核滑过整张 12×12 图像的所有位置复用同一组 9 个权重，这种机制叫做什么？",
    options: [
      { key: "A", text: "权值共享，能极大减少参数并让各处边缘共用一套滤镜" },
      { key: "B", text: "全连接展开，把图像所有像素无条件两两相连计算梯度" },
      { key: "C", text: "随机丢弃遮罩，在每次推理时把一半数字涂黑来防作弊" },
      { key: "D", text: "向量正交降维，利用特征值分解旋转生成互垂直特征轴" },
    ],
    answer: "A",
    explanation: "卷积核滑遍全图只共用这 9 个（+1 偏置）参数，既省下成千上万倍内存，又让图片任何角落的横竖边都能用同一个探测器识别。",
  },
  {
    id: "cnn-q2",
    prompt: "一个 2×2 区域在经历 ReLU 后的特征值为 [[0, 1.5], [2.4, 0.8]]，经过 2×2 最大池化（Max Pooling）会输出什么值？",
    options: [
      { key: "A", text: "四个网格数的算术平均值 1.175" },
      { key: "B", text: "区域内最强的最大特征响应值 2.4" },
      { key: "C", text: "四个位置特征相乘并加上偏置项 0" },
      { key: "D", text: "永远只摘取左上角像素值 0" },
    ],
    answer: "B",
    explanation: "最大池化会直接保留 2×2 邻域中最强的显著响应（此处为 2.4），既缩小特征图尺寸，又容忍线条左右上下错位 1 格。",
  },
  {
    id: "cnn-q3",
    prompt: "当手写数字整体向右轻微平移 1 个像素后，为什么轻量 CNN 通常依然稳健认对，而直接比对原始像素位置的模型却容易认错？",
    options: [
      { key: "A", text: "因为 CNN 先把图像转成固定长度文本" },
      { key: "B", text: "因为平铺像素模型没有使用 Sigmoid 曲线，而 CNN 全部改成了纯直线" },
      { key: "C", text: "卷积扫边缘配合最大池化，天然具备一定平移容错能力" },
      { key: "D", text: "因为 CNN 在平移后会自动倒序遍历类别编号然后全部取反号再加一" },
    ],
    answer: "C",
    explanation: "平铺像素把每个绝对坐标焊死在特定权重上，一平移就会错位失配；而卷积核与最大池化提取局部边缘并保留主响应位置，不怕轻微错位。",
  },
  {
    id: "cnn-q4",
    prompt: "使用卷积核 [[1, 1, 1], [0, 0, 0], [-1, -1, -1]] 在黑白图上做卷积，哪一种图像模式最容易输出强烈的正响应？",
    options: [
      { key: "A", text: "左白右黑的一条清晰垂直竖线边界区域" },
      { key: "B", text: "全白或全黑的纯色背景" },
      { key: "C", text: "上方为白而下方为黑的一条水平横线边界" },
      { key: "D", text: "每隔一像素黑白相间的细密斜纹噪点干扰区域" },
    ],
    answer: "C",
    explanation: "上排全 +1、下排全 -1：纯色区上加下减互相抵消为 0，竖线左右正负相加也抵消；唯有上方为白(1)下方为黑(0)的水平边缘会得满分 +3！",
  },
  {
    id: "cnn-q5",
    prompt: "在手写数字分类器实验里，有时仅改动边缘上 3 个几乎看不出来的像素点就会大幅拉低预测置信度甚至改判，这揭示了视觉模型什么特征？",
    options: [
      { key: "A", text: "局部卷积响应在边界附近仍易受极小刻意扰动诱导改判（对抗脆弱性）" },
      { key: "B", text: "视觉模型一旦被加载进浏览器就会彻底失去加减运算精度并引发报错" },
      { key: "C", text: "任何 3 个像素改动的破坏力在数学上永远等价于把整张照片彻底擦成纯白" },
      { key: "D", text: "只要多加一层 ReLU 激活函数，所有视觉神经网络就绝对不会认错任何样本" },
    ],
    answer: "A",
    explanation: "即使模型在常规图上准得惊人，针对分类敏感区域注入极小扰动（对抗样本）仍可能改变局部边缘打分并误导判断，实际部署需对抗校验。",
  },
];

export const CNN_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = rebalanceQuizOptions(
  RAW_CNN_QUIZ_QUESTIONS,
  ["D", "B", "A", "C", "A"],
);
