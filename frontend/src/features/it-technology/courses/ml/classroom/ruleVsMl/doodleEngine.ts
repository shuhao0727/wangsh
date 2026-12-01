import { rebalanceQuizOptions, type ClassroomQuizQuestion } from "../../../../classroom/types";

export const GRID_SIZE = 16;
export const VECTOR_LEN = GRID_SIZE * GRID_SIZE;

export type DoodleClassId = "heart" | "bolt" | "smile";

export interface DoodleClassDef {
  id: DoodleClassId;
  name: string;
  emoji: string;
  hint: string;
}

export interface DoodleSample {
  id: string;
  label: DoodleClassId;
  grid: number[];
  source: "user" | "preset";
  styleTag?: "standard" | "corner" | "skewed" | "stamped" | "augmented";
  note?: string;
}

export interface RuleCheckStep {
  condition: string;
  passed: boolean;
  detail: string;
}

export interface HardcodedRuleResult {
  predicted: DoodleClassId | "unknown";
  summary: string;
  steps: RuleCheckStep[];
}

export interface MlPredictionResult {
  predicted: DoodleClassId;
  scores: Record<DoodleClassId, number>;
  confidence: number;
  nearestId?: string;
}

export const DEFAULT_DOODLE_CLASSES: DoodleClassDef[] = [
  { id: "heart", name: "爱心", emoji: "♥", hint: "画一颗爱心（或自定义成你想要的符号）" },
  { id: "bolt", name: "闪电", emoji: "⚡", hint: "画一道折线闪电" },
  { id: "smile", name: "笑脸", emoji: "☺", hint: "画一个圆脸加笑嘴" },
];

export function createEmptyGrid(): number[] {
  return Array(VECTOR_LEN).fill(0);
}

export function cloneGrid(grid: number[]): number[] {
  return [...grid];
}

export function countInk(grid: number[]): number {
  let c = 0;
  for (let i = 0; i < grid.length; i += 1) {
    if (grid[i] > 0.2) c += 1;
  }
  return c;
}

function setPx(grid: number[], r: number, c: number, val = 1) {
  const rr = Math.round(r);
  const cc = Math.round(c);
  if (rr >= 0 && rr < GRID_SIZE && cc >= 0 && cc < GRID_SIZE) {
    grid[rr * GRID_SIZE + cc] = Math.max(grid[rr * GRID_SIZE + cc], val);
  }
}

export function drawLineOnGrid(
  grid: number[],
  r0: number,
  c0: number,
  r1: number,
  c1: number,
  brush: 1 | 2 = 1,
  val = 1,
): number[] {
  const next = [...grid];
  const steps = Math.max(Math.abs(r1 - r0), Math.abs(c1 - c0), 1);
  for (let i = 0; i <= steps; i += 1) {
    const r = Math.round(r0 + ((r1 - r0) * i) / steps);
    const c = Math.round(c0 + ((c1 - c0) * i) / steps);
    const paint = (rr: number, cc: number) => {
      if (rr >= 0 && rr < GRID_SIZE && cc >= 0 && cc < GRID_SIZE) {
        next[rr * GRID_SIZE + cc] = val;
      }
    };
    paint(r, c);
    if (brush === 2) {
      paint(r + 1, c);
      paint(r, c + 1);
    }
  }
  return next;
}

function renderAsciiArt(lines: string[]): number[] {
  const g = createEmptyGrid();
  for (let r = 0; r < Math.min(GRID_SIZE, lines.length); r += 1) {
    const row = lines[r];
    for (let c = 0; c < Math.min(GRID_SIZE, row.length); c += 1) {
      if (row[c] === "#") g[r * GRID_SIZE + c] = 1;
    }
  }
  return g;
}

export function shiftAndScaleGrid(
  src: number[],
  dr: number,
  dc: number,
  scale = 1,
): number[] {
  const out = createEmptyGrid();
  const center = (GRID_SIZE - 1) / 2;
  for (let r = 0; r < GRID_SIZE; r += 1) {
    for (let c = 0; c < GRID_SIZE; c += 1) {
      const sr = Math.round((r - dr - center) / scale + center);
      const sc = Math.round((c - dc - center) / scale + center);
      if (sr >= 0 && sr < GRID_SIZE && sc >= 0 && sc < GRID_SIZE) {
        if (src[sr * GRID_SIZE + sc] > 0.5) {
          out[r * GRID_SIZE + c] = 1;
        }
      }
    }
  }
  return out;
}

/** 在左下角 (row 12..15, col 0..3) 盖上一个显眼的小印章，用于复刻「雪地背景/医院水印」捷径陷阱 */
export function addCornerStamp(src: number[]): number[] {
  const g = cloneGrid(src);
  for (let r = 12; r <= 15; r += 1) {
    for (let c = 0; c <= 3; c += 1) {
      if (r === 12 || r === 15 || c === 0 || c === 3 || (r === 13 && c === 1) || (r === 14 && c === 2)) {
        setPx(g, r, c, 1);
      }
    }
  }
  return g;
}

/** 擦除左下角作弊水印区域 */
export function stripCornerStamp(src: number[]): number[] {
  const g = cloneGrid(src);
  for (let r = 12; r <= 15; r += 1) {
    for (let c = 0; c <= 3; c += 1) {
      g[r * GRID_SIZE + c] = 0;
    }
  }
  return g;
}

const HEART_BASE = renderAsciiArt([
  "................",
  "................",
  "...###....###...",
  "..#####..#####..",
  ".######..######.",
  ".##############.",
  ".##############.",
  "..############..",
  "...##########...",
  "....########....",
  ".....######.....",
  "......####......",
  ".......##.......",
  "................",
  "................",
  "................",
]);

const HEART_OUTLINE = renderAsciiArt([
  "................",
  "................",
  "...###....###...",
  "..#...#..#...#..",
  ".#.....##.....#.",
  ".#............#.",
  ".#............#.",
  "..#..........#..",
  "...#........#...",
  "....#......#....",
  ".....#....#.....",
  "......#..#......",
  ".......##.......",
  "................",
  "................",
  "................",
]);

const BOLT_BASE = renderAsciiArt([
  "................",
  "........####....",
  ".......####.....",
  "......####......",
  ".....####.......",
  "....####........",
  "...##########...",
  "...##########...",
  "........####....",
  ".......####.....",
  "......####......",
  ".....####.......",
  "....####........",
  "...###..........",
  "................",
  "................",
]);

const BOLT_THIN = renderAsciiArt([
  "................",
  ".........###....",
  "........##......",
  ".......##.......",
  "......##........",
  ".....##.........",
  "....#########...",
  ".........##.....",
  "........##......",
  ".......##.......",
  "......##........",
  ".....##.........",
  "....##..........",
  "................",
  "................",
  "................",
]);

const SMILE_BASE = renderAsciiArt([
  "................",
  "....########....",
  "..##........##..",
  ".#............#.",
  ".#...##..##...#.",
  ".#...##..##...#.",
  ".#............#.",
  ".#............#.",
  ".#..#......#..#.",
  ".#...#....#...#.",
  ".#....####....#.",
  "..##........##..",
  "....########....",
  "................",
  "................",
  "................",
]);

const SMILE_BIG = renderAsciiArt([
  "................",
  ".....######.....",
  "...##......##...",
  "..#..........#..",
  "..#..#....#..#..",
  "..#..........#..",
  "..#..........#..",
  "..#..#....#..#..",
  "..#...####...#..",
  "...##......##...",
  ".....######.....",
  "................",
  "................",
  "................",
  "................",
  "................",
]);

export type PresetVariant = "center" | "outline" | "topLeft" | "bottomRight" | "tilted";

export function createPresetDoodle(kind: DoodleClassId, variant: PresetVariant = "center"): number[] {
  const base = kind === "heart" ? HEART_BASE : kind === "bolt" ? BOLT_BASE : SMILE_BASE;
  const alt = kind === "heart" ? HEART_OUTLINE : kind === "bolt" ? BOLT_THIN : SMILE_BIG;

  if (variant === "center") return cloneGrid(base);
  if (variant === "outline") return cloneGrid(alt);
  if (variant === "topLeft") return shiftAndScaleGrid(alt, -3, -3, 0.72);
  if (variant === "bottomRight") return shiftAndScaleGrid(base, 3, 3, 0.74);
  // tilted / off-center playful doodle
  return shiftAndScaleGrid(alt, -2, 3, 0.82);
}

/**
 * 人类程序员手写的死板 if-else 规则识别器：
 * 故意依赖「居中对称 + 固定像素坐标检查」，画标准居中大图时表现很好，
 * 一旦画小、偏左上角或稍微歪斜，立刻暴露手写规则的脆弱性！
 */
export function classifyByHardcodedRules(grid: number[]): HardcodedRuleResult {
  const ink = countInk(grid);
  if (ink < 5) {
    return {
      predicted: "unknown",
      summary: "画布笔迹太少，规则无法启动。",
      steps: [{ condition: "if 总像素 >= 5", passed: false, detail: `当前仅 ${ink} 格` }],
    };
  }

  const at = (r: number, c: number) => (r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE ? grid[r * GRID_SIZE + c] : 0);
  const sumRect = (r1: number, r2: number, c1: number, c2: number) => {
    let s = 0;
    for (let r = r1; r <= r2; r += 1) {
      for (let c = c1; c <= c2; c += 1) s += at(r, c);
    }
    return s;
  };

  // 计算质心是否居中
  let rSum = 0;
  let cSum = 0;
  for (let r = 0; r < GRID_SIZE; r += 1) {
    for (let c = 0; c < GRID_SIZE; c += 1) {
      if (at(r, c) > 0.5) {
        rSum += r;
        cSum += c;
      }
    }
  }
  const meanR = rSum / ink;
  const meanC = cSum / ink;
  const centered = Math.abs(meanR - 7.5) <= 2.2 && Math.abs(meanC - 7.5) <= 2.2;

  const upperLeftLobe = sumRect(2, 5, 2, 6);
  const upperRightLobe = sumRect(2, 5, 9, 13);
  const topCenterDip = sumRect(1, 2, 7, 8);
  const bottomTip = sumRect(10, 13, 6, 9);

  const heartCond = centered && upperLeftLobe >= 4 && upperRightLobe >= 4 && topCenterDip === 0 && bottomTip >= 2;

  const midBar = sumRect(6, 7, 4, 11);
  const topRightHead = sumRect(1, 4, 7, 11);
  const bottomLeftTail = sumRect(10, 13, 3, 7);
  const boltCond = centered && midBar >= 5 && topRightHead >= 3 && bottomLeftTail >= 2 && upperLeftLobe < 4;

  const topArc = sumRect(1, 2, 5, 10);
  const bottomArc = sumRect(11, 13, 5, 10);
  const centerHollow = sumRect(6, 7, 6, 9) <= 2;
  const smileCond = centered && topArc >= 3 && bottomArc >= 3 && centerHollow;

  const steps: RuleCheckStep[] = [
    {
      condition: "if 图形重心在正中央 (5.3 <= x,y <= 9.7)",
      passed: centered,
      detail: `当前重心 (${meanC.toFixed(1)}, ${meanR.toFixed(1)})`,
    },
    {
      condition: "if 左上/右上双瓣 >= 4 且顶部居中凹陷 == 0 且下尖 >= 2 → 爱心",
      passed: heartCond,
      detail: `左瓣=${upperLeftLobe}, 右瓣=${upperRightLobe}, 顶凹=${topCenterDip}, 下尖=${bottomTip}`,
    },
    {
      condition: "elif 中部横折 >= 5 且右上头 >= 3 且左下尾 >= 2 → 闪电",
      passed: boltCond,
      detail: `中横=${midBar}, 右上=${topRightHead}, 左下=${bottomLeftTail}`,
    },
    {
      condition: "elif 顶部圆弧 >= 3 且底部圆弧 >= 3 且正中空心 → 笑脸",
      passed: smileCond,
      detail: `顶弧=${topArc}, 底弧=${bottomArc}, 中空=${centerHollow ? "是" : "否"}`,
    },
  ];

  if (heartCond) {
    return { predicted: "heart", summary: "命中「爱心」固定坐标规则（但换个位置就会失效！）", steps };
  }
  if (boltCond) {
    return { predicted: "bolt", summary: "命中「闪电」固定坐标规则。", steps };
  }
  if (smileCond) {
    return { predicted: "smile", summary: "命中「笑脸」固定坐标规则。", steps };
  }
  return {
    predicted: "unknown",
    summary: centered
      ? "规则崩溃！图形略微变形就掉进 else 分支，程序员只能继续疯狂打补丁……"
      : "规则当场翻车！你画得偏离画布正中央，写死的坐标规则全部失效！",
    steps,
  };
}

/** 轻微模糊（3×3 空间容错）让真实手绘的 1~2 像素偏移也能被余弦相似度温和匹配 */
function blurGrid(grid: number[]): number[] {
  const out = createEmptyGrid();
  for (let r = 0; r < GRID_SIZE; r += 1) {
    for (let c = 0; c < GRID_SIZE; c += 1) {
      let sum = 0;
      let wSum = 0;
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE) {
            const w = dr === 0 && dc === 0 ? 4 : Math.abs(dr) + Math.abs(dc) === 1 ? 1.5 : 0.6;
            sum += grid[nr * GRID_SIZE + nc] * w;
            wSum += w;
          }
        }
      }
      out[r * GRID_SIZE + c] = sum / wSum;
    }
  }
  return out;
}

/** 将涂鸦自动裁剪居中归一化（演示特征工程的威力） */
export function normalizeDoodleBounds(grid: number[]): number[] {
  let minR = GRID_SIZE;
  let maxR = -1;
  let minC = GRID_SIZE;
  let maxC = -1;
  for (let r = 0; r < GRID_SIZE; r += 1) {
    for (let c = 0; c < GRID_SIZE; c += 1) {
      if (grid[r * GRID_SIZE + c] > 0.2) {
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
      }
    }
  }
  if (maxR < minR) return cloneGrid(grid);
  const h = Math.max(1, maxR - minR + 1);
  const w = Math.max(1, maxC - minC + 1);
  const span = Math.max(h, w);
  const target = 12;
  const out = createEmptyGrid();
  for (let r = 0; r < GRID_SIZE; r += 1) {
    for (let c = 0; c < GRID_SIZE; c += 1) {
      const nr = Math.round(((r - 2) / target) * span + minR - (span - h) / 2);
      const nc = Math.round(((c - 2) / target) * span + minC - (span - w) / 2);
      if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE) {
        if (grid[nr * GRID_SIZE + nc] > 0.2) out[r * GRID_SIZE + c] = 1;
      }
    }
  }
  return out;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na < 1e-8 || nb < 1e-8) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/**
 * 轻量浏览器端机器学习分类器（基于 256 维像素向量的加权 K 近邻 + 质心相似度）
 */
export function classifyDoodleByMl(
  grid: number[],
  samples: DoodleSample[],
  options?: { normalizePosition?: boolean; shortcutBoost?: boolean },
): MlPredictionResult {
  const classes: DoodleClassId[] = ["heart", "bolt", "smile"];
  if (samples.length === 0 || countInk(grid) < 3) {
    return {
      predicted: "heart",
      scores: { heart: 33.3, bolt: 33.3, smile: 33.4 },
      confidence: 33.4,
    };
  }

  const prep = (g: number[]) => blurGrid(options?.normalizePosition ? normalizeDoodleBounds(g) : g);
  const qVec = prep(grid);

  // 如果开启 shortcutBoost，对左下角作弊水印区赋予高辨别权重（模拟深度模型过度依赖 100% 区分度的捷径特征）
  const weightedSim = (a: number[], b: number[]) => {
    if (!options?.shortcutBoost) return cosineSimilarity(a, b);
    const wa = a.map((v, idx) => {
      const r = Math.floor(idx / GRID_SIZE);
      const c = idx % GRID_SIZE;
      return r >= 12 && c <= 3 ? v * 3.8 : v;
    });
    const wb = b.map((v, idx) => {
      const r = Math.floor(idx / GRID_SIZE);
      const c = idx % GRID_SIZE;
      return r >= 12 && c <= 3 ? v * 3.8 : v;
    });
    return cosineSimilarity(wa, wb);
  };

  const ranked = samples
    .map((s) => ({ sample: s, sim: weightedSim(qVec, prep(s.grid)) }))
    .sort((a, b) => b.sim - a.sim);

  const rawScores: Record<DoodleClassId, number> = { heart: 0, bolt: 0, smile: 0 };
  const topK = ranked.slice(0, Math.min(5, ranked.length));
  for (const item of topK) {
    rawScores[item.sample.label] += Math.exp(item.sim * 6.5);
  }

  const total = Math.max(1e-9, classes.reduce((acc, k) => acc + rawScores[k], 0));
  const scores: Record<DoodleClassId, number> = {
    heart: Number(((rawScores.heart / total) * 100).toFixed(1)),
    bolt: Number(((rawScores.bolt / total) * 100).toFixed(1)),
    smile: Number(((rawScores.smile / total) * 100).toFixed(1)),
  };

  let best: DoodleClassId = "heart";
  for (const k of classes) {
    if (scores[k] > scores[best]) best = k;
  }

  return {
    predicted: best,
    scores,
    confidence: scores[best],
    nearestId: ranked[0]?.sample.id,
  };
}

/**
 * 计算 AI 判定某一类别时的「像素关注热力图」（值域 -1 ~ +1，正值越红代表 AI 越盯着该像素！）
 * 当所有爱心都被盖上左下角水印时，热力图会精准标红左下角 4×4 区域当场抓包！
 */
export function computeClassAttentionHeatmap(
  samples: DoodleSample[],
  targetLabel: DoodleClassId,
): number[] {
  const pos = samples.filter((s) => s.label === targetLabel);
  const neg = samples.filter((s) => s.label !== targetLabel);
  const out = createEmptyGrid();
  if (pos.length === 0 || neg.length === 0) return out;

  for (let i = 0; i < VECTOR_LEN; i += 1) {
    const posMean = pos.reduce((acc, s) => acc + s.grid[i], 0) / pos.length;
    const negMean = neg.reduce((acc, s) => acc + s.grid[i], 0) / neg.length;
    out[i] = Number((posMean - negMean).toFixed(3));
  }
  return out;
}

/** 默认热身样本（每类 2 张标准居中图，用于快速起步，也欢迎学生全删掉自己画） */
export function buildStarterSamples(): DoodleSample[] {
  return [
    { id: "st-h1", label: "heart", grid: createPresetDoodle("heart", "center"), source: "preset", styleTag: "standard", note: "标准居中爱心" },
    { id: "st-h2", label: "heart", grid: createPresetDoodle("heart", "outline"), source: "preset", styleTag: "standard", note: "空心居中爱心" },
    { id: "st-b1", label: "bolt", grid: createPresetDoodle("bolt", "center"), source: "preset", styleTag: "standard", note: "标准居中闪电" },
    { id: "st-b2", label: "bolt", grid: createPresetDoodle("bolt", "outline"), source: "preset", styleTag: "standard", note: "细笔居中闪电" },
    { id: "st-s1", label: "smile", grid: createPresetDoodle("smile", "center"), source: "preset", styleTag: "standard", note: "标准居中笑脸" },
    { id: "st-s2", label: "smile", grid: createPresetDoodle("smile", "outline"), source: "preset", styleTag: "standard", note: "简笔居中笑脸" },
  ];
}

/** 关卡 1：捷径学习陷阱（类似「狼 vs 哈士奇雪地背景」——所有训练爱心左下角都盖了水印印章！） */
export function buildShortcutLabData(): {
  stampedTrain: DoodleSample[];
  cleanTrain: DoodleSample[];
  trapBoltWithStamp: number[];
  cleanHeartNoStamp: number[];
} {
  const stampedTrain: DoodleSample[] = [
    { id: "sc-h1", label: "heart", grid: addCornerStamp(createPresetDoodle("heart", "center")), source: "preset", styleTag: "stamped", note: "带左下角印章的爱心 #1" },
    { id: "sc-h2", label: "heart", grid: addCornerStamp(createPresetDoodle("heart", "outline")), source: "preset", styleTag: "stamped", note: "带左下角印章的爱心 #2" },
    { id: "sc-h3", label: "heart", grid: addCornerStamp(shiftAndScaleGrid(createPresetDoodle("heart", "center"), -1, 1, 0.92)), source: "preset", styleTag: "stamped", note: "带左下角印章的爱心 #3" },
    { id: "sc-b1", label: "bolt", grid: createPresetDoodle("bolt", "center"), source: "preset", styleTag: "standard", note: "无印章闪电 #1" },
    { id: "sc-b2", label: "bolt", grid: createPresetDoodle("bolt", "outline"), source: "preset", styleTag: "standard", note: "无印章闪电 #2" },
    { id: "sc-s1", label: "smile", grid: createPresetDoodle("smile", "center"), source: "preset", styleTag: "standard", note: "无印章笑脸 #1" },
    { id: "sc-s2", label: "smile", grid: createPresetDoodle("smile", "outline"), source: "preset", styleTag: "standard", note: "无印章笑脸 #2" },
  ];

  const cleanTrain = stampedTrain.map((s) => ({
    ...s,
    grid: stripCornerStamp(s.grid),
    styleTag: "standard" as const,
    note: s.note?.replace("带左下角印章的", "已清洗角标的"),
  }));

  return {
    stampedTrain,
    cleanTrain,
    trapBoltWithStamp: addCornerStamp(createPresetDoodle("bolt", "center")),
    cleanHeartNoStamp: createPresetDoodle("heart", "outline"),
  };
}

/** 关卡 2：偏食数据与算法公平性实验室 */
export interface DiversityEvalResult {
  overallAcc: number;
  majorityAcc: number;
  minorityAcc: number;
  fairnessGap: number;
  details: {
    id: string;
    group: "majority" | "minority";
    trueLabel: DoodleClassId;
    predicted: DoodleClassId;
    grid: number[];
    note: string;
  }[];
}

export function buildDiversityTestSuite(): {
  id: string;
  group: "majority" | "minority";
  trueLabel: DoodleClassId;
  grid: number[];
  note: string;
}[] {
  return [
    // 多数派：标准居中规范画风（6张）
    { id: "maj-1", group: "majority", trueLabel: "heart", grid: createPresetDoodle("heart", "center"), note: "规范居中爱心" },
    { id: "maj-2", group: "majority", trueLabel: "heart", grid: createPresetDoodle("heart", "outline"), note: "规范空心爱心" },
    { id: "maj-3", group: "majority", trueLabel: "bolt", grid: createPresetDoodle("bolt", "center"), note: "规范居中闪电" },
    { id: "maj-4", group: "majority", trueLabel: "bolt", grid: createPresetDoodle("bolt", "outline"), note: "规范细笔闪电" },
    { id: "maj-5", group: "majority", trueLabel: "smile", grid: createPresetDoodle("smile", "center"), note: "规范居中笑脸" },
    { id: "maj-6", group: "majority", trueLabel: "smile", grid: createPresetDoodle("smile", "outline"), note: "规范简笔笑脸" },
    // 少数派：偏左上/右下/迷你/斜画随手风（6张）
    { id: "min-1", group: "minority", trueLabel: "heart", grid: createPresetDoodle("heart", "topLeft"), note: "左上角迷你爱心" },
    { id: "min-2", group: "minority", trueLabel: "heart", grid: createPresetDoodle("heart", "bottomRight"), note: "右下角偏置爱心" },
    { id: "min-3", group: "minority", trueLabel: "bolt", grid: createPresetDoodle("bolt", "topLeft"), note: "左上角小闪电" },
    { id: "min-4", group: "minority", trueLabel: "bolt", grid: createPresetDoodle("bolt", "bottomRight"), note: "右下角小闪电" },
    { id: "min-5", group: "minority", trueLabel: "smile", grid: createPresetDoodle("smile", "topLeft"), note: "左上角迷你笑脸" },
    { id: "min-6", group: "minority", trueLabel: "smile", grid: createPresetDoodle("smile", "bottomRight"), note: "右下角小笑脸" },
  ];
}

export function buildDiverseSupplementSamples(): DoodleSample[] {
  // 关键：补充样本是对角/位置的小幅平移增强，不能与测试集逐像素相同；
  // 否则“补样本提升公平性”会退化成把测试图直接喂进训练集。
  return [
    { id: "div-h1", label: "heart", grid: shiftAndScaleGrid(createPresetDoodle("heart", "topLeft"), -1, 0, 0.98), source: "preset", styleTag: "augmented" },
    { id: "div-h2", label: "heart", grid: shiftAndScaleGrid(createPresetDoodle("heart", "bottomRight"), 1, 0, 0.98), source: "preset", styleTag: "augmented" },
    { id: "div-b1", label: "bolt", grid: shiftAndScaleGrid(createPresetDoodle("bolt", "topLeft"), -1, 0, 0.98), source: "preset", styleTag: "augmented" },
    { id: "div-b2", label: "bolt", grid: shiftAndScaleGrid(createPresetDoodle("bolt", "bottomRight"), 1, 0, 0.98), source: "preset", styleTag: "augmented" },
    { id: "div-s1", label: "smile", grid: shiftAndScaleGrid(createPresetDoodle("smile", "topLeft"), -1, 0, 0.98), source: "preset", styleTag: "augmented" },
    { id: "div-s2", label: "smile", grid: shiftAndScaleGrid(createPresetDoodle("smile", "bottomRight"), 1, 0, 0.98), source: "preset", styleTag: "augmented" },
  ];
}

export function evaluateDiversityFairness(
  trainSamples: DoodleSample[],
  normalizePosition = false,
): DiversityEvalResult {
  const suite = buildDiversityTestSuite();
  let majHit = 0;
  let minHit = 0;
  const details = suite.map((item) => {
    const res = classifyDoodleByMl(item.grid, trainSamples, { normalizePosition });
    const hit = res.predicted === item.trueLabel;
    if (hit) {
      if (item.group === "majority") majHit += 1;
      else minHit += 1;
    }
    return { ...item, predicted: res.predicted };
  });

  const majAcc = Number(((majHit / 6) * 100).toFixed(1));
  const minAcc = Number(((minHit / 6) * 100).toFixed(1));
  const overallAcc = Number((((majHit + minHit) / 12) * 100).toFixed(1));
  return {
    overallAcc,
    majorityAcc: majAcc,
    minorityAcc: minAcc,
    fairnessGap: Number(Math.abs(majAcc - minAcc).toFixed(1)),
    details,
  };
}

export interface TriageScenarioItem {
  id: string;
  title: string;
  desc: string;
  answer: "rule" | "ml";
  reason: string;
}

export const TRIAGE_SCENARIOS: TriageScenarioItem[] = [
  {
    id: "tr-1",
    title: "期末成绩及格线判定",
    desc: "总分 ≥ 60 及格，≥ 90 为优秀，规则由学校明文规定。",
    answer: "rule",
    reason: "边界确定、100% 不可模糊，2 行 if-elif 绝对准确且零误差。",
  },
  {
    id: "tr-2",
    title: "识别全班 50 人的手写涂鸦",
    desc: "有人画在角落、有人画得极小、笔迹粗细倾斜千差万别。",
    answer: "ml",
    reason: "16×16 像素就有 2^256 种组合，无法人工穷举，必须靠样本学习。",
  },
  {
    id: "tr-3",
    title: "居民阶梯电费精确计费",
    desc: "按电力局公布阶梯单价对电量分段计算应缴金额。",
    answer: "rule",
    reason: "财务公式必须确定可审计，绝不能靠概率模型“猜账单”。",
  },
  {
    id: "tr-4",
    title: "校园反诈短信动态拦截",
    desc: "骗子每天变换新话术，甚至冒充班主任夹杂正常校园词汇。",
    answer: "ml",
    reason: "固定关键词黑名单一换说法就失效，需要从语料概率动态识别。",
  },
  {
    id: "tr-5",
    title: "判断某一年是否为闰年",
    desc: "能被 4 整除且不被 100 整除，或能被 400 整除。",
    answer: "rule",
    reason: "数学定义完全封闭且永恒不变，一行逻辑表达式比 AI 更稳更快。",
  },
  {
    id: "tr-6",
    title: "无人车识别雨夜行人",
    desc: "行人可能打伞、穿深色衣服、侧身或部分被车辆遮挡。",
    answer: "ml",
    reason: "开放现实世界变化无穷，只能靠海量多场景数据训练视觉模型。",
  },
];

export interface CoreConceptCard {
  id: string;
  term: string;
  en: string;
  doodleExample: string;
  oneLiner: string;
}

export const ML_CORE_CONCEPTS: CoreConceptCard[] = [
  {
    id: "sample",
    term: "样本",
    en: "Sample",
    doodleExample: "你刚刚在画板上画下并喂给 AI 的「每一张 16×16 涂鸦」",
    oneLiner: "机器观察世界的一条具体经历。",
  },
  {
    id: "feature",
    term: "特征",
    en: "Feature (X)",
    doodleExample: "展开后的 256 个 0/1 像素数字（电脑眼里没有图画，只有这 256 个数！）",
    oneLiner: "描述样本的量化线索；把涂鸦自动裁剪居中，就是最经典的「特征工程」。",
  },
  {
    id: "label",
    term: "标签",
    en: "Label (y)",
    doodleExample: "你点下「喂给 ♥ 爱心」时贴上去的答案名称",
    oneLiner: "监督学习里人类老师给出的标准答案。",
  },
  {
    id: "train",
    term: "训练集",
    en: "Train Set",
    doodleExample: "刚才存进右侧三个槽位里、用来教 AI 认图的所有历史涂鸦",
    oneLiner: "AI 用来总结规律的「教材与习题库」。",
  },
  {
    id: "test",
    term: "测试集",
    en: "Test Set",
    doodleExample: "同桌走过来随手画的一张 AI 从未见过的新涂鸦",
    oneLiner: "绝不参与训练，专门检验 AI 是真学会了还是只会死记硬背。",
  },
  {
    id: "generalization",
    term: "泛化能力",
    en: "Generalization",
    doodleExample: "只学过几个样本，也能认出换了大小、位置和画风的新爱心",
    oneLiner: "举一反三的真本事——靠角标印章考 100 分的 AI 泛化能力为 0。",
  },
];

export interface ParadigmCard {
  id: "supervised" | "unsupervised" | "rl";
  name: string;
  en: string;
  metaphor: string;
  hasLabel: string;
  doodleAnalogy: string;
  courseLessons: string;
}

export const ML_THREE_PARADIGMS: ParadigmCard[] = [
  {
    id: "supervised",
    name: "监督学习",
    en: "Supervised Learning",
    metaphor: "有人类老师贴好标准答案，机器从「题目 → 答案」里归纳规律。",
    hasLabel: "有标签",
    doodleAnalogy: "就像你刚才画完图点「这是爱心 / 这是闪电」，教 AI 认图形或预测食堂排队时间。",
    courseLessons: "第 1 课 KNN · 第 2 课 回归 · 第 3 课 逻辑回归 · 第 4 课 贝叶斯 · 第 5 课 决策树 · 第 6 课 SVM",
  },
  {
    id: "unsupervised",
    name: "无监督学习",
    en: "Unsupervised Learning",
    metaphor: "不告诉答案，让机器自己把海量数据按相似性分堆、压缩主轴。",
    hasLabel: "无标签",
    doodleAnalogy: "把全班 500 张未贴标签的涂鸦倒给 AI，让它自己发现「这堆像圆脸、那堆像折线」。",
    courseLessons: "第 7 课 K-Means 与 DBSCAN · 第 8 课 PCA 主成分降维",
  },
  {
    id: "rl",
    name: "强化学习",
    en: "Reinforcement Learning",
    metaphor: "在环境里自己探索试错，走对了加分、撞墙扣分，逐渐练出绝顶策略。",
    hasLabel: "延迟奖惩",
    doodleAnalogy: "像让 AI 自己玩迷宫寻宝或下围棋，没有每一步的标准答案，只看最终输赢。",
    courseLessons: "第 9 课 Q-Learning 强化学习（+ 第 10 课协同过滤 · 第 11 课算法大擂台）",
  },
];

const DOODLE_QUIZ_QUESTIONS_RAW: ClassroomQuizQuestion[] = [
  {
    id: "dd-q1",
    prompt: "为什么程序员手写的 20 行 if-else 规则能认出标准居中爱心，但你只要把爱心画小或偏左上角就立刻翻车？",
    options: [
      { key: "A", text: "因为 16×16 画布分辨率不足，程序只能读取最中间四个像素的灰度变化" },
      { key: "B", text: "手写规则写死了固定坐标与阈值，而手绘涂鸦位置和大小变化无穷，无法穷举" },
      { key: "C", text: "因为编程语言里的 if-else 分支语句无法读取二维像素阵列里的坐标数值" },
      { key: "D", text: "因为没有预先安装显卡驱动，导致坐标判断函数只对画布中心区域生效" },
    ],
    answer: "B",
    explanation: "规则编程适合边界封闭固定的问题；图像、手写、语音这类高维且千变万化的模式需要让机器从样本中归纳。",
  },
  {
    id: "dd-q2",
    prompt: "当你只给 AI 喂居中大爱心时，它认不出左上角小爱心；补喂 2 张左上角爱心后它立刻学会了。这最能说明什么？",
    options: [
      { key: "A", text: "AI 已在底层自行推导出了几何平移不变性，真正理解了人类文化里的爱心" },
      { key: "B", text: "AI 没有常识，只从训练样本分布总结规律，未覆盖的位置就是盲区" },
      { key: "C", text: "画布左上角像素的初始权重天生更高，所以系统会自动把那里的图案权重放大" },
      { key: "D", text: "这是程序后台悄悄新增了一条专门检测左上角像素的硬编码规则后的结果" },
    ],
    answer: "B",
    explanation: "机器学习的本质是从样本分布中找统计规律，样本覆盖不到的角落就是 AI 的认知盲区。",
  },
  {
    id: "dd-q3",
    prompt: "在「捷径抓包」实验中，所有训练爱心左下角都有小印章，结果 AI 把盖了印章的闪电也认成 95% 爱心。这对应真实世界里的什么陷阱？",
    options: [
      { key: "A", text: "捷径学习或数据泄漏，模型偷懒依赖背景印章等伪特征而非主体本身" },
      { key: "B", text: "模型参数量过大导致显卡算力耗尽，推理时只能截取左下角少数像素" },
      { key: "C", text: "图像归一化把主体轮廓全部裁剪掉了，只保留四个角落的像素特征" },
      { key: "D", text: "测试集样本数量过少，导致概率计算溢出并自动默认输出第一个类别" },
    ],
    answer: "A",
    explanation: "模型会本能地寻找最省力的区分捷径；必须通过热力图可解释性检查和独立测试来揪出作弊特征。",
  },
  {
    id: "dd-q4",
    prompt: "如果一个人脸识别或笔迹模型只在单一群体/单一画风数据上训练，上线后对少数群体频频失误，最根本的解决方向是？",
    options: [
      { key: "A", text: "把测试集里少数群体的样本删掉，避免个别低分样本拉低整体准确率指标" },
      { key: "B", text: "扩充训练数据的多样性与覆盖面，并结合合理的特征归一化消除偏见" },
      { key: "C", text: "在模型输出端手动追加多层 if-else 补丁规则，强制掩盖误判结果" },
      { key: "D", text: "把所有用户的输入图像强行拉伸成固定正方形后再直接提高分类阈值" },
    ],
    answer: "B",
    explanation: "技术本身是中立的，但偏食数据会放大现实不公；保障数据多样性与分群体公平评测是 AI 工程师的核心责任。",
  },
  {
    id: "dd-q5",
    prompt: "下面哪项任务反而「不该」盲目上机器学习，用传统规则编程更靠谱？",
    options: [
      { key: "A", text: "按明确公布的固定分段税率计算阶梯电费或判断闰年" },
      { key: "B", text: "在早晚不同光照与口罩遮挡环境下识别校园人脸考勤" },
      { key: "C", text: "实时拦截每天变换新套路与隐晦词汇的校园诈骗短信" },
      { key: "D", text: "从全班同学笔画粗细和位置各异的随手涂鸦中分辨图案" },
    ],
    answer: "A",
    explanation: "不是万物皆 AI！规则明确封闭、要求 100% 确定可审计的场景，传统规则编程远胜概率模型。",
  },
];

export const DOODLE_QUIZ_QUESTIONS = rebalanceQuizOptions(DOODLE_QUIZ_QUESTIONS_RAW, ['C', 'A', 'D', 'B', 'C']);
