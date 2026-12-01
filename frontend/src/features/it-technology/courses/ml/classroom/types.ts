import type { KnnLabel } from "@/services/knn";

export type LessonStepKey = "intro" | "explore" | "theory" | "experiment" | "report";

export interface LessonStepMeta {
  key: LessonStepKey;
  index: number;
  label: string;
  shortLabel: string;
  minutes: number;
  goal: string;
}

export const FIVE_STEP_FLOW: LessonStepMeta[] = [
  {
    key: "intro",
    index: 1,
    label: "情景引入",
    shortLabel: "情景",
    minutes: 4,
    goal: "60 秒人机盲测 PK 赛，激发兴趣、引出核心问题",
  },
  {
    key: "explore",
    index: 2,
    label: "小组探究",
    shortLabel: "探究",
    minutes: 8,
    goal: "当数据侦探查档案、找最清晰特征轴，形成猜想与疑问",
  },
  {
    key: "theory",
    index: 3,
    label: "理论讲解",
    shortLabel: "理论",
    minutes: 8,
    goal: "4 页互动图解，逐一回应疑问、讲透 KNN 核心原理",
  },
  {
    key: "experiment",
    index: 4,
    label: "试验探究",
    shortLabel: "试验",
    minutes: 12,
    goal: "骗过 AI 攻防游戏 + 自由造画布 + 真实误差实验室 + Python 代码接管",
  },
  {
    key: "report",
    index: 5,
    label: "小组汇报",
    shortLabel: "汇报",
    minutes: 8,
    goal: "自动汇总战绩与实验证据，大屏展示并完成当堂微检验",
  },
];

export type MlModuleGroup =
  | "序章"
  | "监督学习"
  | "无监督学习"
  | "强化学习"
  | "经典应用"
  | "终章";

export interface MlLessonMeta {
  id: string;
  number: number;
  moduleGroup: MlModuleGroup;
  title: string;
  shortTitle: string;
  subtitle: string;
  scenarioTag: string;
  coreIdea: string;
  durationMinutes: number;
  status: "ready" | "planned";
  highlights: string[];
}

export interface KnnStudentSample {
  id: string;
  name: string;
  label: KnnLabel;
  /** 与 /games/knn 一致的 6 项过去 7 天参与天数 (0~7) */
  features: [number, number, number, number, number, number];
  /** 是否属于标注的“异常/乱填”干扰样本 */
  isOutlier?: boolean;
  /** 是否属于玩家在攻防游戏里亲手投放的卧底/自定义点 */
  isSpy?: boolean;
  note?: string;
}

export interface MysteryStudent {
  id: string;
  code: "A" | "B" | "C";
  name: string;
  profile: string;
  trueLabel: KnnLabel;
  features: [number, number, number, number, number, number];
  hint: string;
}

export type DistanceMetric = "euclidean" | "manhattan" | "chebyshev";
export type FeatureScope = "2d" | "6d" | "custom";
export type VotingMode = "uniform" | "distance";
export type ScalingMode = "none" | "minmax" | "zscore";

export interface KnnExperimentConfig {
  k: number;
  xIndex: number;
  yIndex: number;
  featureScope: FeatureScope;
  selectedDims?: number[];
  metric: DistanceMetric;
  voting?: VotingMode;
  scaleTrap: boolean;
  /** 量纲陷阱作用的特征维度（默认 2 = 耐力） */
  scaleTrapDim?: number;
  /** 量纲放大倍数（默认 2000） */
  scaleTrapFactor?: number;
  /** 兼容旧布尔写法：normalize=true 等价于 scaling="minmax" */
  normalize: boolean;
  scaling?: ScalingMode;
  excludeOutliers: boolean;
  excludedIds?: string[];
}

export interface LabLogEntry {
  id: string;
  timestamp: string;
  summary: string;
  accuracy: number;
  correctCount: number;
  totalCount: number;
  config: KnnExperimentConfig;
}

export interface PkGameResult {
  played: boolean;
  humanScore: number;
  aiScore: number;
  totalRounds: number;
}

export interface GameProgress {
  pk: PkGameResult;
  /** 关卡 1：卧底偷袭攻防 */
  spyAttackWon: boolean;
  spyDefenseWon: boolean;
  /** 通关时实际投放的卧底数量（用于报告草稿，不再写死 2 颗） */
  spyAttackCount?: number;
  spyDefenseK?: number;
  /** 关卡 2：单位炸弹攻防 */
  scaleBombWon: boolean;
  scaleDefenseWon: boolean;
  /** 关卡 3：自由造世界体验过 */
  sandboxVisited: boolean;
  /** 真实实验室：实验台账与最高纪录 */
  labLogs: LabLogEntry[];
  bestLabAcc?: number;
  bestLabSummary?: string;
  /** Python 真实代码接管挑战通过列表（1/2/3） */
  passedPythonLevels: number[];
}

export interface GroupExploreState {
  flaggedIds: string[];
  bestAxisScore?: number;
  bestAxisPair?: string;
  predictions: Record<string, KnnLabel | "">;
  revealedCheck: boolean;
  selectedFeatures: number[];
  ruleIdea: string;
  selectedQuestion: string;
  customQuestion: string;
}

export interface GroupReportDraft {
  groupName: string;
  members: string;
  guessReflection: string;
  experimentFinding: string;
  realWorldAdvice: string;
}

export interface QuizQuestion {
  id: string;
  stem: string;
  options: { key: string; text: string }[];
  answer: string;
  explanation: string;
}
