export type LabCourseKey = "ml" | "ai" | "agents";

export type LabDifficulty = "入门" | "进阶" | "拓展" | "收官";

export type LabTone = "success" | "warning" | "error" | "info" | "neutral";

export interface LabMetric {
  key: string;
  label: string;
  value: number | null;
  formatted: string;
  unit?: string;
  /** true 表示数值越大越好，false 表示越小越好（如 Loss/MAE），undefined 表示中性指标 */
  higherIsBetter?: boolean;
  hint?: string;
}

/* ── 渲染器 1：2D 散点 + 决策边界 / 回归拟合曲线 / 最近邻连线 ── */
export interface ScatterPoint {
  x: number;
  y: number;
  label: string;
  classIndex: number;
  split?: "train" | "test" | "query";
  title?: string;
  detail?: string;
}

export interface ScatterCurve {
  name: string;
  points: [number, number][];
  colorToken?: string;
  dashed?: boolean;
}

export interface ScatterNeighborLink {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  distance: number;
  label: string;
}

export interface ScatterBoundaryView {
  kind: "scatter-boundary";
  title: string;
  subtitle?: string;
  xLabel: string;
  yLabel: string;
  xDomain: [number, number];
  yDomain: [number, number];
  classNames: string[];
  /** 可选二维决策边界网格（行优先，y 从低到高，x 从左到右） */
  grid?: {
    nx: number;
    ny: number;
    values: number[];
  };
  points: ScatterPoint[];
  curves?: ScatterCurve[];
  neighborLinks?: ScatterNeighborLink[];
  annotations?: { x: number; y: number; text: string }[];
}

/* ── 渲染器 2：Loss / 权重 / 指标演化曲线 ── */
export interface CurveSeries {
  name: string;
  values: number[];
  colorToken?: string;
  dashed?: boolean;
}

export interface CurveEvolutionView {
  kind: "curve-evolution";
  title: string;
  subtitle?: string;
  xLabel: string;
  yLabel: string;
  xLabels?: (string | number)[];
  series: CurveSeries[];
  diverged?: boolean;
  note?: string;
}

/* ── 渲染器 3：混淆矩阵与多维评分 ── */
export interface MetricsConfusionViewData {
  kind: "metrics-confusion";
  title: string;
  subtitle?: string;
  labels: string[];
  /** matrix[真实类别][预测类别] = 样本数 */
  matrix: number[][];
  scores?: {
    label: string;
    value: number; // 0 ~ 100
    formatted: string;
    tone?: LabTone;
    hint?: string;
  }[];
}

/* ── 渲染器 4：条形拆解与概率分布 ── */
export interface BarBreakdownItem {
  label: string;
  value: number;
  formatted: string;
  tone?: LabTone;
  tag?: string;
  detail?: string;
}

export interface BarBreakdownViewData {
  kind: "bar-breakdown";
  title: string;
  subtitle?: string;
  mode: "diverging" | "positive";
  leftLegend?: string;
  rightLegend?: string;
  banner?: {
    label: string;
    valueText: string;
    tone: LabTone;
    detail?: string;
  };
  items: BarBreakdownItem[];
}

/* ── 渲染器 5：决策树 / 词向量 / 注意力热力图 ── */
export interface HeatmapTreeViewData {
  kind: "heatmap-tree";
  title: string;
  subtitle?: string;
  mode: "heatmap" | "tree";
  rowLabels?: string[];
  colLabels?: string[];
  values?: number[][];
  treeNodes?: {
    id: string;
    label: string;
    detail?: string;
    depth: number;
    tone?: LabTone;
  }[];
}

/* ── 渲染器 6：迷宫网格（强化学习） ── */
export interface MazeGridViewData {
  kind: "maze-grid";
  title: string;
  subtitle?: string;
  rows: number;
  cols: number;
  cells: {
    r: number;
    c: number;
    cellType: "empty" | "wall" | "start" | "goal" | "trap";
    arrow?: "up" | "down" | "left" | "right";
    value?: number;
    onPath?: boolean;
  }[];
}

/* ── 渲染器 7：像素与图像色卡 / 卷积 / 去噪 ── */
export interface PixelImageViewData {
  kind: "pixel-image";
  title: string;
  subtitle?: string;
  palette?: { hex: string; label: string; ratio: string }[];
  grids?: {
    title: string;
    rows: number;
    cols: number;
    values: number[]; // 0 ~ 1
  }[];
}

/* ── 渲染器 8：Agent 思维时间轴与多角色泳道 ── */
export interface AgentTimelineViewData {
  kind: "agent-timeline";
  title: string;
  subtitle?: string;
  steps: {
    step: number;
    role: string;
    stage: "thought" | "action" | "observation" | "answer" | "guard";
    title: string;
    content: string;
    tone?: LabTone;
  }[];
  memorySlots?: {
    label: string;
    status: "kept" | "dropped" | "pinned";
  }[];
}

export type LabVisualView =
  | ScatterBoundaryView
  | CurveEvolutionView
  | MetricsConfusionViewData
  | BarBreakdownViewData
  | HeatmapTreeViewData
  | MazeGridViewData
  | PixelImageViewData
  | AgentTimelineViewData;

export interface LabRunPayload {
  headline?: string;
  summary?: string;
  insight?: string;
  statusTone?: LabTone;
  metrics: LabMetric[];
  views: LabVisualView[];
}

export interface LabRunResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  error?: string;
  durationMs: number;
  payload: LabRunPayload | null;
}

export interface LabPreset {
  id: string;
  label: string;
  badge?: string;
  description: string;
  code: string;
}

export interface LabScenario {
  id: string;
  course: LabCourseKey;
  index: number;
  module: string;
  algorithm: string;
  difficulty: LabDifficulty;
  title: string;
  subtitle: string;
  available: boolean;
  plannedPhase?: string;
  bookChapterSlug?: string;
  prompt: string;
  tryIdeas: string[];
  defaultCode: string;
  presets: LabPreset[];
  extraToolbar?: "knn-data-source";
  helperLibName: "ml_lab" | "dl_lab" | "agent_lab";
}

export interface KnnInjectedDataset {
  sourceName: string;
  sourceKind: "demo" | "frozen-api" | "imported-json";
  students: {
    id: string;
    label: string;
    features: number[];
  }[];
}
