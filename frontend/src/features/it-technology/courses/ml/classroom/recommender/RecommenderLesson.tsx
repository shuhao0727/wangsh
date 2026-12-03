/**
 * 第 10 课《协同过滤推荐系统：猜你喜欢》完整五步动态课堂
 *
 * ① 情景引入：猜 AI 会给隐藏作品打几分 + 灵魂搭子推荐
 * ② 小组探究：评分矩阵、Top-K 邻居、推荐榜与热榜对照
 * ③ 理论讲解：向量夹角、加权预测、相似度度量、冷启动与信息茧房
 * ④ 试验探究：评分预言家 + 冷启动急诊室 + 推荐评估台 + 离线 Python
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
  RotateCcw,
  Sparkles,
  Trash2,
  Trophy,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { showMessage } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  LabLogCompareStrip,
  type LabCompareItem,
} from "../../../../classroom/LabLogCompareStrip";
import { LessonHeaderBar } from "../../../../classroom/LessonHeaderBar";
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
  CategoryTag,
  MetricComparisonSvg,
  NeighborContributionSvg,
  RatingMatrixHeatmapSvg,
  RecommendationReasonBadge,
  TasteVectorAngleSvg,
} from "./RecommenderCanvas";
import {
  COLD_START_ITEM_INDEX,
  COLD_START_ITEM_TITLE,
  DEFAULT_CURRENT_RATINGS,
  REC_CHALLENGE,
  REC_DEFAULT_OPTIONS,
  REC_ITEMS,
  REC_PRESETS,
  REC_QUIZ_QUESTIONS,
  REC_USERS,
  analyzeColdStart,
  categoryPreferences,
  compareMetricPairs,
  evaluateRecommender,
  findNeighbors,
  INTRO_HIDDEN_ITEM_INDEX,
  INTRO_HIDDEN_TRUE_RATING,
  itemStats,
  matrixFillRate,
  predictUserRating,
  ratedIndices,
  recommendForUser,
  recommendItemBased,
  type RecCategory,
  type RecOptions,
  type RecPrediction,
  type RecPreset,
  type RecSimilarityMetric,
} from "./recommenderEngine";

interface RecommenderLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

interface RecLabLog {
  id: string;
  mode: "user" | "item";
  metric: RecSimilarityMetric;
  k: number;
  centered: boolean;
  diversify: boolean;
  rmse: number;
  baselineRmse: number;
  hitRatePct: number;
  coveragePct: number;
  diversityPct: number;
  summary: string;
}

interface PersistedRecState {
  introGuess: number | null;
  introSubmitted: boolean;
  introWon: boolean;
  introChoice: string;
  explorePreset: string;
  currentRatings: (number | null)[];
  metric: RecSimilarityMetric;
  k: number;
  centered: boolean;
  diversify: boolean;
  exploreGuess: string;
  game1Won: boolean;
  game1BestMae?: number;
  game2Won: boolean;
  game2Answers: Record<string, string>;
  labLogs: RecLabLog[];
  bestLab?: RecLabLog;
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const STORAGE_KEY = "wangsh_ml_recommender_classroom_v1";

const RECOMMENDER_CORE_QUESTION =
  "仅凭大家的打分记录就能算出「猜你喜欢」——不同相似度度量、邻居数 K 与冷启动/热榜偏置，怎样塑造你的推荐列表？";

const DEFAULT_STATE: PersistedRecState = {
  introGuess: null,
  introSubmitted: false,
  introWon: false,
  introChoice: "",
  explorePreset: "scifi",
  currentRatings: [...DEFAULT_CURRENT_RATINGS],
  metric: "cosine",
  k: 3,
  centered: false,
  diversify: false,
  exploreGuess: "",
  game1Won: false,
  game2Won: false,
  game2Answers: {},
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

function loadState(): PersistedRecState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedRecState>;
    const ratings = Array.isArray(parsed.currentRatings)
      ? parsed.currentRatings
      : [...DEFAULT_CURRENT_RATINGS];
    return {
      ...DEFAULT_STATE,
      ...parsed,
      currentRatings:
        ratings.length === REC_ITEMS.length
          ? ratings
          : [...DEFAULT_CURRENT_RATINGS],
      labLogs: Array.isArray(parsed.labLogs) ? parsed.labLogs : [],
      passedPythonLevels: Array.isArray(parsed.passedPythonLevels)
        ? parsed.passedPythonLevels
        : [],
      game2Answers: parsed.game2Answers ?? {},
      reportDraft: { ...DEFAULT_STATE.reportDraft, ...(parsed.reportDraft ?? {}) },
      quizAnswers: parsed.quizAnswers ?? {},
    };
  } catch {
    return DEFAULT_STATE;
  }
}

function ratingsFromPreset(preset: RecPreset): (number | null)[] {
  return preset.ratings.map((rating) => (rating === null ? null : rating));
}

function preferenceScore(
  ratings: readonly (number | null)[],
  category: RecCategory,
): number {
  return (
    categoryPreferences(ratings).find((entry) => entry.category === category)
      ?.score ?? 0
  );
}

function starText(score: number | null): string {
  if (score === null) return "—";
  return `${score.toFixed(1)} ★`;
}

function fallbackLabel(prediction: RecPrediction): string {
  if (!prediction.fallback) return `依据 ${prediction.neighborCount} 位邻居`;
  return "邻居评分不足，全站均分兜底";
}

/* ────────────────────────────── 场景关卡数据 ────────────────────────────── */

const CASE_OPTIONS = [
  {
    id: "new-user",
    title: "病例 1 · 新同学只有 1 个评分",
    desc: "转学生只给《星际远征》打了 5 分，系统找不到共同评分 ≥ 2 的邻居。",
    options: [
      { key: "A", text: "直接把这部作品当成他唯一口味，只推科幻" },
      { key: "B", text: "随便找评分最高的同学当邻居，宣称预测很准" },
      { key: "C", text: "先用全站热榜兜底，同时引导他再评 3～5 个物品" },
    ],
    answer: "C",
    explanation:
      "只有 1 个评分时相似度极不稳定。合理做法是热榜/内容兜底并主动收集更多偏好，而不是假装模型已经很准。",
  },
  {
    id: "new-item",
    title: "病例 2 · 新活动「天文观测夜」0 评分",
    desc: "活动刚上线，没有任何同学评分，协同过滤无法计算它与用户的相似关系。",
    options: [
      { key: "A", text: "永远不推荐它，等自然有人评分" },
      { key: "B", text: "用内容标签、专家评分、同类活动或探索流量破冰" },
      { key: "C", text: "直接把它设成 5 分强行推荐给所有人" },
    ],
    answer: "B",
    explanation:
      "物品冷启动需要内容特征、专家标注、知识图谱或探索流量等协同信号之外的补充；假装 5 分会破坏评分可信度。",
  },
  {
    id: "bubble",
    title: "病例 3 · 推荐越来越单一",
    desc: "只按最相似邻居最喜欢排序，用户连续看到的都是同一类内容，冷门好物没有曝光。",
    options: [
      { key: "A", text: "继续只推最相似邻居的最爱，越准越好" },
      { key: "B", text: "加入多样性重排、探索流量，并监控覆盖率和类别分布" },
      { key: "C", text: "删除所有冷门物品，只保留热门" },
    ],
    answer: "B",
    explanation:
      "准确率和多样性需要平衡。多样性重排、探索流量与覆盖率监控能让推荐系统避免信息茧房和流行度偏差。",
  },
] as const;

/* ────────────────────────────── Python 关卡 ────────────────────────────── */

const PY_LEVELS: PythonChallengeLevel[] = [
  {
    level: 1,
    title: "手算余弦相似度",
    goal: "补全 cosine_similarity：只保留双方都评过分的物品，计算点积除以两个向量长度。",
    targetHint:
      "思路：第 1 空配对遍历 a 和 b，只保留双方均已评分（非 None）的分数对；第 2 空用算好的点积除以两向量长度的乘积。",
    blankCode: `import math

def cosine_similarity(a, b):
    # 只比较双方都评过分的物品
    shared = ___
    if not shared:
        return 0.0
    dot = sum(x * y for x, y in shared)
    norm_a = math.sqrt(sum(x * x for x, _ in shared))
    norm_b = math.sqrt(sum(y * y for _, y in shared))
    if norm_a == 0 or norm_b == 0:
        return 0.0
    return ___
`,
    solutionCode: `import math

def cosine_similarity(a, b):
    # 只比较双方都评过分的物品
    shared = [(x, y) for x, y in zip(a, b) if x is not None and y is not None]
    if not shared:
        return 0.0
    dot = sum(x * y for x, y in shared)
    norm_a = math.sqrt(sum(x * x for x, _ in shared))
    norm_b = math.sqrt(sum(y * y for _, y in shared))
    if norm_a == 0 or norm_b == 0:
        return 0.0
    return dot / (norm_a * norm_b)
`,
    buildHarness: (userCode) => `${userCode}

a = [5, 1, 4, None, 3]
b = [5, 2, 4, 1, 3]
c = [None, None, None, None, None]
cos_ab = cosine_similarity(a, b)
print(f"a 与 b 的余弦相似度 = {cos_ab:.4f}")
print(f"a 与无共同评分的 c = {cosine_similarity(a, c):.4f}")
if 0.98 < cos_ab < 0.995 and cosine_similarity(a, c) == 0:
    print("通关！余弦相似度只比较共同评分，且能处理无交集的情况。")
    print("__PASS_LEVEL__")
else:
    print("检查 shared 过滤、点积和两个向量长度的计算。")
`,
  },
  {
    level: 2,
    title: "加权平均预测评分",
    goal: "补全 weighted_predict：把邻居评分按相似度加权平均，相似度越高的话语权越大。",
    targetHint:
      "思路：第 1 空累加所有邻居的相似度作为权重分母；第 2 空将每位邻居的「相似度 × 评分」求和后再除以权重总和。",
    blankCode: `def weighted_predict(neighbors):
    # neighbors = [(相似度, 评分), ...]
    total = ___
    if total == 0:
        return 3.0
    return ___
`,
    solutionCode: `def weighted_predict(neighbors):
    # neighbors = [(相似度, 评分), ...]
    total = sum(sim for sim, _ in neighbors)
    if total == 0:
        return 3.0
    return sum(sim * rating for sim, rating in neighbors) / total
`,
    buildHarness: (userCode) => `${userCode}

cases = [
    ([(0.9, 4), (0.6, 2), (0.3, 5)], 3.5),
    ([(1.0, 5), (0.5, 3)], 4.3333),
    ([], 3.0),
]
ok = True
for neighbors, expected in cases:
    got = weighted_predict(neighbors)
    hit = abs(got - expected) < 1e-3
    ok = ok and hit
    print(f"{neighbors} -> {got:.3f}（期望 {expected:.3f}）")
if ok:
    print("通关！相似度就是邻居投票的权重。")
    print("__PASS_LEVEL__")
else:
    print("检查权重总和与加权和的计算。")
`,
  },
  {
    level: 3,
    title: "生成 Top-K 推荐榜",
    goal: "补全 top_k：排除已经评过分的物品，按预测分数从高到低排序，返回前 K 个下标。",
    targetHint:
      "思路：第 1 空遍历 scores 的下标与预测分，跳过已在 rated 集合里的物品，将「分数放前、下标放后」组成元组列表以便降序排列；第 2 空截取排序后的前 k 项并只提取物品下标。",
    blankCode: `def top_k(scores, rated, k):
    # scores: 每个物品的预测分；rated: 已评分物品下标集合
    candidates = ___  # 填空：过滤已评分物品，将候选组织为 (预测分, 下标) 元组列表
    candidates.sort(reverse=True)
    return ___  # 填空：取出排序后前 k 项的物品下标列表
`,
    solutionCode: `def top_k(scores, rated, k):
    # scores: 每个物品的预测分；rated: 已评分物品下标集合
    candidates = [(score, i) for i, score in enumerate(scores) if i not in rated]
    candidates.sort(reverse=True)
    return [i for _, i in candidates[:k]]
`,
    buildHarness: (userCode) => `${userCode}

scores = [4.5, 3.2, 4.8, 2.0, 4.1]
rated = {0, 3}
result = top_k(scores, rated, 3)
print(f"Top-3 推荐下标 = {result}")
if result == [2, 4, 1]:
    print("通关！推荐榜已经排除看过的内容，并按预测分排序。")
    print("__PASS_LEVEL__")
else:
    print("检查是否排除了 rated，并按分数降序取了前 k 个。")
`,
  },
];

function toPythonLiteral(value: unknown): string {
  if (value === null || value === undefined) return "None";
  if (typeof value === "boolean") return value ? "True" : "False";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "None";
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(toPythonLiteral).join(", ")}]`;
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .map(([k, item]) => `${JSON.stringify(k)}: ${toPythonLiteral(item)}`);
    return `{${entries.join(", ")}}`;
  }
  return "None";
}

const SANDBOX_TEMPLATES: PythonSandboxTemplate[] = [
  {
    id: "top3-recommend",
    label: "给当前用户做 Top-3 推荐",
    code: `import math

current = CURRENT
users = USERS
items = ITEMS

def cosine(a, b):
    pairs = [(x, y) for x, y in zip(a, b) if x is not None and y is not None]
    if not pairs:
        return 0.0
    dot = sum(x * y for x, y in pairs)
    na = math.sqrt(sum(x * x for x, _ in pairs))
    nb = math.sqrt(sum(y * y for _, y in pairs))
    return dot / (na * nb) if na and nb else 0.0

neighbors = []
for uid, name, ratings in users:
    s = cosine(current, ratings)
    shared = sum(1 for x, y in zip(current, ratings) if x is not None and y is not None)
    if s > 0 and shared >= 2:
        neighbors.append((s, uid, ratings))

neighbors.sort(reverse=True)
top = neighbors[:3]
print("灵魂搭子 Top-3：", [(uid, round(s, 3)) for s, uid, _ in top])

for i, title in enumerate(items):
    if current[i] is not None:
        continue
    weighted = 0.0
    total = 0.0
    for s, uid, ratings in top:
        if ratings[i] is not None:
            weighted += s * ratings[i]
            total += s
    if total > 0:
        print(f"{title}: 预测 {weighted / total:.2f} 分")
`,
  },
  {
    id: "cosine-vs-pearson",
    label: "余弦 vs Pearson 邻居对比",
    code: `import math

users = USERS
current = CURRENT

def cosine(a, b):
    pairs = [(x, y) for x, y in zip(a, b) if x is not None and y is not None]
    if not pairs:
        return 0.0
    dot = sum(x * y for x, y in pairs)
    na = math.sqrt(sum(x * x for x, _ in pairs))
    nb = math.sqrt(sum(y * y for _, y in pairs))
    return dot / (na * nb) if na and nb else 0.0

def pearson(a, b):
    pairs = [(x, y) for x, y in zip(a, b) if x is not None and y is not None]
    if len(pairs) < 2:
        return 0.0
    mx = sum(x for x, _ in pairs) / len(pairs)
    my = sum(y for _, y in pairs) / len(pairs)
    num = sum((x - mx) * (y - my) for x, y in pairs)
    da = math.sqrt(sum((x - mx) ** 2 for x, _ in pairs))
    db = math.sqrt(sum((y - my) ** 2 for _, y in pairs))
    return num / (da * db) if da and db else 0.0

for uid, name, ratings in users:
    print(f"{uid} {name}: 余弦={cosine(current, ratings):.3f} · Pearson={pearson(current, ratings):.3f}")
`,
  },
  {
    id: "cold-start-popularity",
    label: "冷启动与热榜兜底",
    code: `users = USERS
items = ITEMS
current = [5, None, None, None, None, None, None, None, None, None, None]

# 只评过 1 个物品时，共同评分数不足，邻居集合为空
neighbors = []
for uid, name, ratings in users:
    shared = sum(1 for x, y in zip(current, ratings) if x is not None and y is not None)
    if shared >= 2:
        neighbors.append(uid)

print("新用户可用邻居数：", len(neighbors))

# 热榜：按全站平均分排序，排除当前用户已评分的物品
stats = []
for i, title in enumerate(items):
    vals = [r[i] for _, _, r in users if r[i] is not None]
    if vals and current[i] is None:
        stats.append((sum(vals) / len(vals), len(vals), title))
stats.sort(reverse=True)
print("冷启动热榜 Top-3：")
for avg, count, title in stats[:3]:
    print(f"  {title}: 全站均分 {avg:.2f}（{count} 人评分）")

print(f"新物品 {items[-1]} 的评分数：{sum(1 for _, _, r in users if r[-1] is not None)} -> 协同过滤无法推荐")
`,
  },
];

export const RecommenderLesson: React.FC<RecommenderLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const [persisted, setPersisted] = useState<PersistedRecState>(() => loadState());
  const logSeqRef = useRef(0);

  useEffect(() => {
    setStep(initialStep);
  }, [initialStep]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    } catch {
      /* ignore */
    }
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

  const stats = useMemo(() => itemStats(REC_USERS), []);
  const fillRate = useMemo(() => matrixFillRate(REC_USERS), []);

  /* ── ① 情景引入 ── */
  const introPrediction = useMemo(
    () =>
      predictUserRating(
        DEFAULT_CURRENT_RATINGS,
        REC_USERS,
        INTRO_HIDDEN_ITEM_INDEX,
        REC_DEFAULT_OPTIONS,
        stats,
      ),
    [stats],
  );
  const introNeighbors = useMemo(
    () => findNeighbors(DEFAULT_CURRENT_RATINGS, REC_USERS, REC_DEFAULT_OPTIONS),
    [],
  );
  const introResult = useMemo(
    () => recommendForUser(DEFAULT_CURRENT_RATINGS, REC_USERS, REC_DEFAULT_OPTIONS),
    [],
  );

  const handleIntroGuess = (guess: number) => {
    setPersisted((prev) => ({ ...prev, introGuess: guess }));
  };

  const handleSubmitIntro = () => {
    if (persisted.introGuess === null) return;
    const error = Math.abs(persisted.introGuess - INTRO_HIDDEN_TRUE_RATING);
    const won = error <= 1;
    setPersisted((prev) => ({
      ...prev,
      introSubmitted: true,
      introWon: won,
    }));
    if (won) {
      showMessage.success(
        `猜得不错！真实评分 ${INTRO_HIDDEN_TRUE_RATING} 分，AI 预测 ${introPrediction.predicted?.toFixed(2)} 分。`,
      );
    } else {
      showMessage.info(
        `真实评分是 ${INTRO_HIDDEN_TRUE_RATING} 分，AI 预测 ${introPrediction.predicted?.toFixed(2)} 分；看看它参考了哪些邻居。`,
      );
    }
  };

  const handleIntroChoice = (choice: string) => {
    setPersisted((prev) => ({ ...prev, introChoice: choice }));
    if (choice === "B") {
      showMessage.success("判断准确！协同过滤利用品味相近同学的历史评分做加权推测。");
    } else {
      showMessage.info("再想一想：系统没有其他外部信息，除了全站平均分之外，还能借用谁的打分记录？");
    }
  };

  /* ── ② 小组探究 ── */
  const [presetKey, setPresetKey] = useState(persisted.explorePreset);
  const [currentRatings, setCurrentRatings] = useState<(number | null)[]>(
    persisted.currentRatings,
  );
  const [metric, setMetric] = useState<RecSimilarityMetric>(persisted.metric);
  const [k, setK] = useState(persisted.k);
  const [centered, setCentered] = useState(persisted.centered);
  const [diversify, setDiversify] = useState(persisted.diversify);
  const [selectedCell, setSelectedCell] = useState<{
    rowId: string;
    itemIndex: number;
  } | null>(null);

  const recOptions: RecOptions = useMemo(
    () => ({ metric, k, minShared: 2, centered, diversify }),
    [metric, k, centered, diversify],
  );
  const recResult = useMemo(
    () => recommendForUser(currentRatings, REC_USERS, recOptions),
    [currentRatings, recOptions],
  );

  useEffect(() => {
    setPersisted((prev) => ({
      ...prev,
      explorePreset: presetKey,
      currentRatings,
      metric,
      k,
      centered,
      diversify,
    }));
  }, [presetKey, currentRatings, metric, k, centered, diversify]);

  const handlePreset = (preset: RecPreset) => {
    setPresetKey(preset.key);
    setCurrentRatings(ratingsFromPreset(preset));
  };

  const handleSetRating = (itemIndex: number, rating: number) => {
    setPresetKey("custom");
    setCurrentRatings((prev) =>
      prev.map((value, index) =>
        index === itemIndex ? (value === rating ? null : rating) : value,
      ),
    );
  };

  const selectedCellDetail = useMemo(() => {
    if (!selectedCell) return "";
    const row =
      selectedCell.rowId === "YOU"
        ? { name: "你", ratings: currentRatings, persona: "当前用户" }
        : REC_USERS.find((user) => user.id === selectedCell.rowId);
    if (!row) return "";
    const rating = row.ratings[selectedCell.itemIndex];
    return `${row.name} 对《${REC_ITEMS[selectedCell.itemIndex].title}》的评分：${
      rating === null ? "未评分" : `${rating} 分`
    }`;
  }, [selectedCell, currentRatings]);

  const currentPreset = REC_PRESETS.find((preset) => preset.key === presetKey);

  const insightText = useMemo(() => {
    if (recResult.neighbors.length === 0) {
      return "共同评分数不足 2 个，系统找不到可靠邻居，只能退回全站平均分/热榜；这是典型的用户冷启动。";
    }
    if (recResult.fallbackCount > 0) {
      return `有 ${recResult.fallbackCount} 条推荐因为邻居评分不足而退回全站均分；补充更多评分或换一种相似度度量会更稳。`;
    }
    if (recResult.diversityPct <= 60) {
      return `Top-5 只覆盖 ${recResult.categories.length} 个类别（多样性 ${recResult.diversityPct.toFixed(0)}%），推荐已明显收窄成信息茧房；试着打开多样性重排或增大 K。`;
    }
    if (diversify && recResult.diversityPct >= 100) {
      return "当前画像的 Top-5 已覆盖全部类别，重排不会改变结果；切到「信息茧房画像」预设可观察多样性重排的真实差异。";
    }
    const top = recResult.neighbors[0];
    return `与你最像的是 ${top.user.name}（${top.user.persona}，相似度 ${(top.similarity * 100).toFixed(0)}%，共同评分 ${top.sharedCount} 项）；推荐榜把 TA 的高分作品排到了前面。`;
  }, [recResult, diversify]);

  /* ── ③ 理论讲解 ── */
  const [theoryTab, setTheoryTab] = useState<0 | 1 | 2 | 3>(0);
  const [theoryUser, setTheoryUser] = useState("U02");
  const [theoryMetricUser, setTheoryMetricUser] = useState("U06");
  const [theoryItem, setTheoryItem] = useState(INTRO_HIDDEN_ITEM_INDEX);
  const [theoryK, setTheoryK] = useState(3);
  const [theoryMetric, setTheoryMetric] = useState<RecSimilarityMetric>("cosine");
  const [theoryCentered, setTheoryCentered] = useState(false);
  const [coldCase, setColdCase] = useState<"newUser" | "newItem" | "bubble">(
    "newUser",
  );

  const selectedTheoryUser =
    REC_USERS.find((user) => user.id === theoryUser) ?? REC_USERS[0];
  const currentSciFi = preferenceScore(DEFAULT_CURRENT_RATINGS, "科幻");
  const currentSports = preferenceScore(DEFAULT_CURRENT_RATINGS, "运动");
  const neighborSciFi = preferenceScore(selectedTheoryUser.ratings, "科幻");
  const neighborSports = preferenceScore(selectedTheoryUser.ratings, "运动");
  const theoryMetricPair = compareMetricPairs(DEFAULT_CURRENT_RATINGS, [
    selectedTheoryUser.id,
  ])[0];
  const selectedMetricPair = compareMetricPairs(DEFAULT_CURRENT_RATINGS, [
    theoryMetricUser,
  ])[0];

  const theoryOptions: RecOptions = useMemo(
    () => ({
      metric: theoryMetric,
      k: theoryK,
      minShared: 2,
      centered: theoryCentered,
      diversify: false,
    }),
    [theoryMetric, theoryK, theoryCentered],
  );
  const theoryPrediction = useMemo(
    () =>
      predictUserRating(
        DEFAULT_CURRENT_RATINGS,
        REC_USERS,
        theoryItem,
        theoryOptions,
        stats,
      ),
    [theoryItem, theoryOptions, stats],
  );
  const theorySimpleAverage =
    theoryPrediction.contributions.length > 0
      ? theoryPrediction.contributions.reduce(
          (sum, contribution) => sum + contribution.rating,
          0,
        ) / theoryPrediction.contributions.length
      : null;
  const theoryCandidateItems = ratedIndices(DEFAULT_CURRENT_RATINGS)
    .length > 0
    ? REC_ITEMS.map((_, index) => index).filter(
        (index) =>
          DEFAULT_CURRENT_RATINGS[index] === null &&
          index !== COLD_START_ITEM_INDEX,
      )
    : [];

  const metricPairs = useMemo(
    () => compareMetricPairs(DEFAULT_CURRENT_RATINGS, ["U01", "U06", "U02"]),
    [],
  );
  const neighborsByMetric = useMemo(
    () =>
      (["cosine", "pearson", "jaccard"] as RecSimilarityMetric[]).map(
        (metricKey) => ({
          metric: metricKey,
          neighbors: findNeighbors(DEFAULT_CURRENT_RATINGS, REC_USERS, {
            ...REC_DEFAULT_OPTIONS,
            metric: metricKey,
            k: 3,
          }),
        }),
      ),
    [],
  );

  const coldStart = useMemo(() => analyzeColdStart(), []);
  const filterBubbleRatings =
    REC_PRESETS.find((preset) => preset.key === "filter-bubble")?.ratings ??
    DEFAULT_CURRENT_RATINGS;
  const normalResult = useMemo(
    () => recommendForUser(filterBubbleRatings, REC_USERS, REC_DEFAULT_OPTIONS),
    [filterBubbleRatings],
  );
  const diverseResult = useMemo(
    () =>
      recommendForUser(filterBubbleRatings, REC_USERS, {
        ...REC_DEFAULT_OPTIONS,
        diversify: true,
      }),
    [filterBubbleRatings],
  );

  /* ── ④ 试验探究 ── */
  const [expTab, setExpTab] = useState<"game" | "lab" | "python">("game");
  const [gameLevel, setGameLevel] = useState<1 | 2>(1);

  const [challengeMetric, setChallengeMetric] =
    useState<RecSimilarityMetric>("cosine");
  const [challengeK, setChallengeK] = useState(3);
  const [challengeCentered, setChallengeCentered] = useState(false);
  const [challengeSubmitted, setChallengeSubmitted] = useState(false);
  const [challengeMae, setChallengeMae] = useState<number | null>(null);

  const challengeOptions: RecOptions = useMemo(
    () => ({
      metric: challengeMetric,
      k: challengeK,
      minShared: 2,
      centered: challengeCentered,
      diversify: false,
    }),
    [challengeMetric, challengeK, challengeCentered],
  );
  const challengePredictions = useMemo(
    () =>
      REC_CHALLENGE.hiddenItems.map((itemIndex) =>
        predictUserRating(
          REC_CHALLENGE.visibleRatings,
          REC_USERS,
          itemIndex,
          challengeOptions,
          stats,
        ),
      ),
    [challengeOptions, stats],
  );

  const handleSubmitChallenge = () => {
    const errors = challengePredictions.map((prediction, index) =>
      Math.abs(
        (prediction.predicted ?? 3) - REC_CHALLENGE.hiddenTruth[index],
      ),
    );
    const mae =
      errors.reduce((sum, error) => sum + error, 0) / Math.max(1, errors.length);
    setChallengeMae(mae);
    setChallengeSubmitted(true);
    const pass = mae <= 0.75;
    if (pass) {
      setPersisted((prev) => ({
        ...prev,
        game1Won: true,
        game1BestMae:
          prev.game1BestMae === undefined
            ? mae
            : Math.min(prev.game1BestMae, mae),
      }));
      showMessage.success(`评分预言家通关！三条隐藏评分的平均误差 ${mae.toFixed(2)} 分。`);
    } else {
      const metricName =
        challengeMetric === "cosine"
          ? "余弦"
          : challengeMetric === "pearson"
            ? "Pearson"
            : "Jaccard";
      showMessage.warning(
        `当前配置（${metricName} · K=${challengeK}${
          challengeCentered ? " · 中心化" : ""
        }）下平均误差 MAE = ${mae.toFixed(2)} 分（目标 ≤ 0.75）。对照下方三条预测与真值的偏差：是相似度度量忽略了分数高低，还是邻居数 K 过小/过大引入了噪声？`,
      );
    }
  };

  const [game2Answers, setGame2Answers] = useState<Record<string, string>>(
    persisted.game2Answers,
  );
  const handleCaseAnswer = (caseId: string, optionKey: string) => {
    setGame2Answers((prev) => ({ ...prev, [caseId]: optionKey }));
  };
  const handleSubmitCases = () => {
    const correctCount = CASE_OPTIONS.filter(
      (caseItem) => game2Answers[caseItem.id] === caseItem.answer,
    ).length;
    const allCorrect = correctCount === CASE_OPTIONS.length;
    setPersisted((prev) => ({
      ...prev,
      game2Won: prev.game2Won || allCorrect,
      game2Answers,
    }));
    if (allCorrect) {
      showMessage.success("冷启动急诊室全部会诊正确！");
    } else {
      showMessage.warning(
        `当前 3 例会诊命中 ${correctCount}/${CASE_OPTIONS.length}。回头对照每例的症结：缺少共同评分、零评分新物品与推荐过度单一，各自缺的是什么信号或机制？`,
      );
    }
  };

  const [labDraft, setLabDraft] = useState({
    mode: "user" as "user" | "item",
    metric: "cosine" as RecSimilarityMetric,
    k: 3,
    centered: false,
    diversify: false,
  });
  const [labRun, setLabRun] = useState(labDraft);
  const labDirty =
    labDraft.mode !== labRun.mode ||
    labDraft.metric !== labRun.metric ||
    labDraft.k !== labRun.k ||
    labDraft.centered !== labRun.centered ||
    labDraft.diversify !== labRun.diversify;
  const labOptions: RecOptions = useMemo(
    () => ({
      metric: labRun.metric,
      k: labRun.k,
      minShared: 2,
      centered: labRun.centered,
      diversify: labRun.diversify,
    }),
    [labRun],
  );
  const labUserEval = useMemo(
    () => evaluateRecommender(labOptions, "user"),
    [labOptions],
  );
  const labItemEval = useMemo(
    () =>
      evaluateRecommender(
        { ...REC_DEFAULT_OPTIONS, k: labRun.k },
        "item",
      ),
    [labRun.k],
  );
  const labEvaluation =
    labRun.mode === "user" ? labUserEval : labItemEval;
  const labRecommendations = useMemo(
    () =>
      labRun.mode === "user"
        ? recommendForUser(DEFAULT_CURRENT_RATINGS, REC_USERS, labOptions)
        : recommendItemBased(DEFAULT_CURRENT_RATINGS, REC_USERS, labRun.k),
    [labRun.mode, labRun.k, labOptions],
  );

  const handleRunLab = () => {
    setLabRun(labDraft);
    showMessage.success("已按当前配置重新评估推荐系统。");
  };

  const handleLogLab = () => {
    const isUserMode = labRun.mode === "user";
    logSeqRef.current += 1;
    const log: RecLabLog = {
      id: `rec-${Date.now()}-${logSeqRef.current}`,
      mode: labRun.mode,
      metric: isUserMode ? labRun.metric : "cosine",
      k: labRun.k,
      centered: isUserMode ? labRun.centered : false,
      diversify: isUserMode ? labRun.diversify : false,
      rmse: labEvaluation.rmse,
      baselineRmse: labEvaluation.baselineRmse,
      hitRatePct: Number(labEvaluation.hitRatePct.toFixed(0)),
      coveragePct: Number(labEvaluation.coveragePct.toFixed(0)),
      diversityPct: Number(labEvaluation.diversityPct.toFixed(0)),
      summary: isUserMode
        ? `用户CF · ${labRun.metric} · K=${labRun.k}${labRun.centered ? " · 中心化" : ""}${labRun.diversify ? " · 多样性重排" : ""}`
        : `物品CF · 余弦 · K=${labRun.k}（无中心化/重排）`,
    };
    setPersisted((prev) => {
      const logs = [log, ...prev.labLogs].slice(0, 10);
      const best = logs.reduce((bestLog, item) => {
        if (!bestLog) return item;
        return item.rmse < bestLog.rmse ? item : bestLog;
      }, null as RecLabLog | null);
      return { ...prev, labLogs: logs, bestLab: best ?? undefined };
    });
    showMessage.success("已记入推荐系统对照台账。");
  };

  const buildSandboxScript = (userCode: string) =>
    `ITEMS = ${toPythonLiteral(REC_ITEMS.map((item) => item.title))}
CURRENT = ${toPythonLiteral(DEFAULT_CURRENT_RATINGS)}
USERS = ${toPythonLiteral(
      REC_USERS.map((user) => [user.id, user.name, user.ratings]),
    )}

${userCode}`;

  /* ── ⑤ 小组汇报 ── */
  const reportCards: ReportMetricCard[] = [
    {
      label: "情景引入 · 猜评分",
      value: persisted.introSubmitted
        ? persisted.introWon
          ? "猜中 ✓"
          : "已揭晓"
        : "待挑战",
      sub: `真实 ${INTRO_HIDDEN_TRUE_RATING} 分 · AI 预测 ${introPrediction.predicted?.toFixed(2)} 分`,
      highlight: persisted.introWon,
      jumpLabel: "去猜分",
      jumpStep: "intro",
    },
    {
      label: "双关卡 · 预言与急诊",
      value: `${persisted.game1Won ? "预言✓" : "预言待过"} · ${persisted.game2Won ? "急诊✓" : "急诊待过"}`,
      sub:
        persisted.game1BestMae !== undefined
          ? `最佳平均误差 ${persisted.game1BestMae.toFixed(2)} 分`
          : "评分预测 + 冷启动/茧房会诊",
      highlight: persisted.game1Won && persisted.game2Won,
      jumpLabel: "去闯关",
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "推荐系统对照台账",
      value: persisted.bestLab ? `RMSE ${persisted.bestLab.rmse}` : "暂无记录",
      sub: persisted.bestLab?.summary || "前往评估台记录算法与指标",
      jumpLabel: "做实验",
      jumpStep: "experiment",
      jumpSubTab: "lab",
    },
    {
      label: "Python 编程接管",
      value: `${persisted.passedPythonLevels.length} / 3 关`,
      sub: "余弦相似度 · 加权预测 · Top-K",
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
          { label: "留一 RMSE", value: log.rmse, decimals: 2, higherBetter: false },
          { label: "命中率@1", value: log.hitRatePct, unit: "%", decimals: 0, higherBetter: true },
          { label: "物品覆盖率", value: log.coveragePct, unit: "%", decimals: 0, higherBetter: true },
          { label: "类别多样性", value: log.diversityPct, unit: "%", decimals: 0, higherBetter: true },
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
                `${log.summary}（RMSE ${log.rmse} / 命中 ${log.hitRatePct}% / 覆盖 ${log.coveragePct}% / 多样性 ${log.diversityPct}%）`,
            )
            .join("；")
        : "尚未在评估台记录数据";
    const noteBlock = persisted.exploreGuess.trim()
      ? `【小组探究笔记】${persisted.exploreGuess.trim()}\n`
      : "";
    const topNeighbor = recResult.neighbors[0];
    const topRec = recResult.recommendations[0];
    const metricLabel =
      metric === "cosine" ? "余弦" : metric === "pearson" ? "Pearson" : "Jaccard";

    return {
      groupName: persisted.reportDraft.groupName || "第 1 探究小组",
      members: persisted.reportDraft.members,
      section1: `${noteBlock}【实测数据】引入猜分：${
        persisted.introSubmitted
          ? `猜 ${persisted.introGuess}★ vs 真实 ${INTRO_HIDDEN_TRUE_RATING}★（AI 预测 ${introPrediction.predicted?.toFixed(2)}★）`
          : "尚未提交猜分"
      }；当前探究画像「${currentPreset?.label ?? "自定义"}」（${metricLabel} · K=${k}${
        centered ? " · 中心化" : ""
      }${diversify ? " · 多样性重排" : ""}）：匹配 ${recResult.neighbors.length} 位邻居${
        topNeighbor
          ? `（Top-1 为 ${topNeighbor.user.name}，相似度 ${(topNeighbor.similarity * 100).toFixed(0)}%，共同评分 ${topNeighbor.sharedCount} 项）`
          : "（共同评分不足）"
      }，Top-1 推荐《${topRec ? REC_ITEMS[topRec.itemIndex].title : "暂无"}》（${
        topRec?.predicted?.toFixed(2) ?? "—"
      }★），Top-5 多样性 ${recResult.diversityPct.toFixed(0)}%，全站均分兜底 ${recResult.fallbackCount} 条。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
      section2: `【实测数据】闯关 1（评分预言家）：${
        persisted.game1BestMae !== undefined
          ? `已通关（最佳 MAE ${persisted.game1BestMae.toFixed(2)} 分）`
          : "待通关"
      }；闯关 2（冷启动急诊室）：${
        persisted.game2Won ? "3 例会诊已通关" : "待通关"
      }；评估台账（${persisted.labLogs.length} 组）：${labLines}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
      section3: `【实测数据】Python 实操已通关 ${persisted.passedPythonLevels.length}/3 关；离线评估已记录 ${persisted.labLogs.length} 组对照配置。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们对推荐准确度、冷启动与信息茧房权衡的思考）`,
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
        coreQuestion={RECOMMENDER_CORE_QUESTION}
        worksheet={buildMlLessonWorksheet("recommender", {
          draft: persisted.reportDraft,
          cards: reportCards,
          passedPythonLevels: persisted.passedPythonLevels,
          quizQuestions: REC_QUIZ_QUESTIONS,
          quizAnswers: persisted.quizAnswers,
        })}
        rightSlot={
          <span className="hidden rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] xl:inline-flex">
            第 10 课 · 协同过滤推荐
          </span>
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
        <div
          className={cn(
            "mx-auto w-full max-w-7xl space-y-6 pb-8",
            projectorMode ? "text-base" : "text-sm",
          )}
        >
          {/* ================= ① 情景引入 ================= */}
          {step === "intro" && (
            <div className="space-y-6">
              <header className="space-y-1 border-b border-[var(--ws-color-border-secondary)] pb-5">
                <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                  01 · 情景引入（约 4 分钟）
                </span>
                <h2 className="m-0 text-2xl font-semibold text-[var(--ws-color-text)]">
                  只看你的 5 个评分，AI 能猜出第 6 部作品打几分吗？
                </h2>
                <p className="m-0 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                  先凭 5 部已知评分猜测《舌尖上的中国》的打分，再揭晓协同过滤如何借相似邻居加权推算。
                </p>
              </header>

              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                  <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                    你的已知评分（共 5 部）
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {ratedIndices(DEFAULT_CURRENT_RATINGS).map((itemIndex) => (
                      <div
                        key={REC_ITEMS[itemIndex].key}
                        className="flex items-center justify-between rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <CategoryTag category={REC_ITEMS[itemIndex].category} />
                          <span className="truncate font-medium text-[var(--ws-color-text)]">
                            {REC_ITEMS[itemIndex].title}
                          </span>
                        </span>
                        <span className="shrink-0 font-mono font-bold tabular-nums text-[var(--ws-color-primary)]">
                          {DEFAULT_CURRENT_RATINGS[itemIndex]} ★
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--ws-color-text)]">
                        隐藏题：《{REC_ITEMS[INTRO_HIDDEN_ITEM_INDEX].title}》真实评分
                      </span>
                      <span className="font-mono text-xs text-[var(--ws-color-text-tertiary)]">
                        {persisted.introSubmitted
                          ? `真实 ${INTRO_HIDDEN_TRUE_RATING} ★`
                          : "提交后揭晓"}
                      </span>
                    </div>
                    {persisted.introSubmitted ? (
                      <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                        <div className="rounded bg-[var(--ws-color-surface)] p-2">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">你的猜测</div>
                          <div className="mt-0.5 text-base font-bold">{persisted.introGuess} ★</div>
                        </div>
                        <div className="rounded bg-[var(--ws-color-surface)] p-2">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">AI 预测</div>
                          <div className="mt-0.5 text-base font-bold text-[var(--ws-color-primary)]">
                            {introPrediction.predicted?.toFixed(2)} ★
                          </div>
                        </div>
                        <div className="rounded bg-[var(--ws-color-surface)] p-2">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">真实评分</div>
                          <div className="mt-0.5 text-base font-bold text-[var(--ws-color-warning)]">
                            {INTRO_HIDDEN_TRUE_RATING} ★
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                        先别急着看答案：根据你喜欢的《星际远征》《三体》《名侦探柯南》，你觉得纪录片会合你胃口吗？
                      </p>
                    )}
                  </div>

                  {persisted.introSubmitted && (
                    <NeighborContributionSvg
                      prediction={introPrediction}
                      itemTitle={REC_ITEMS[INTRO_HIDDEN_ITEM_INDEX].title}
                      title="AI 的推理依据：相似邻居的评分加权"
                    />
                  )}
                </div>

                <div className="space-y-4 lg:col-span-5">
                  <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                    <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                      你的猜测：AI 会给《舌尖上的中国》打几分？
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[1, 2, 3, 4, 5].map((value) => (
                        <button
                          key={`intro-guess-${value}`}
                          type="button"
                          onClick={() => handleIntroGuess(value)}
                          className={cn(
                            "h-9 flex-1 rounded-md border text-sm font-semibold",
                            persisted.introGuess === value
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {value} ★
                        </button>
                      ))}
                    </div>
                    <Button
                      type="button"
                      onClick={handleSubmitIntro}
                      disabled={persisted.introGuess === null}
                      className="h-9 w-full gap-1.5 text-xs"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>{persisted.introSubmitted ? "重新揭晓 AI 预测" : "提交猜测并揭晓 AI 预测"}</span>
                    </Button>
                    {persisted.introSubmitted && (
                      <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                        误差 ≤ 1 星即猜中。对比左侧邻居贡献图，观察哪几位同学的打分拉动了预测值。
                      </p>
                    )}
                  </div>

                  <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ws-color-primary)]">
                      <Users className="h-4 w-4" />
                      <span>你的灵魂搭子 Top-3</span>
                    </div>
                    <div className="space-y-2">
                      {introNeighbors.map((neighbor, index) => (
                        <div
                          key={neighbor.user.id}
                          className="flex items-center justify-between rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--ws-color-primary)] text-xs font-bold text-white">
                              {index + 1}
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate font-semibold text-[var(--ws-color-text)]">
                                {neighbor.user.name} · {neighbor.user.persona}
                              </span>
                              <span className="block text-[var(--ws-color-text-tertiary)]">
                                共同评分 {neighbor.sharedCount} 项
                              </span>
                            </span>
                          </span>
                          <span className="shrink-0 font-mono font-bold tabular-nums text-[var(--ws-color-primary)]">
                            {(neighbor.similarity * 100).toFixed(0)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                      AI 猜你也会喜欢（Top-3）
                    </div>
                    {introResult.recommendations.slice(0, 3).map((prediction, index) => (
                      <div
                        key={`intro-rec-${prediction.itemIndex}`}
                        className="flex items-center justify-between rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="font-mono text-[var(--ws-color-text-tertiary)]">
                            {index + 1}
                          </span>
                          <CategoryTag
                            category={REC_ITEMS[prediction.itemIndex].category}
                          />
                          <span className="truncate font-medium text-[var(--ws-color-text)]">
                            {REC_ITEMS[prediction.itemIndex].title}
                          </span>
                        </span>
                        <span className="shrink-0 font-mono font-bold tabular-nums text-[var(--ws-color-primary)]">
                          {prediction.predicted?.toFixed(1)} ★
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      热身直觉：AI 凭什么猜你的评分？
                    </div>
                    <div className="space-y-1.5">
                      {[
                        { key: "A", text: "它偷偷读过你的观影记录和聊天" },
                        { key: "B", text: "它找到与你评分相似的同学，用他们的评分加权推测" },
                        { key: "C", text: "它把全站平均分直接当成你的评分" },
                      ].map((option) => {
                        const selected = persisted.introChoice === option.key;
                        return (
                          <button
                            key={option.key}
                            type="button"
                            onClick={() => handleIntroChoice(option.key)}
                            className={cn(
                              "flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left",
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
                  <span>进入 ② 小组探究（改评分看推荐变化）</span>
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
                    改一条评分，看灵魂搭子与推荐榜如何重新洗牌
                  </h2>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handlePreset(REC_PRESETS[0])}
                  className="h-8 gap-1.5 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>恢复科幻考据党</span>
                </Button>
              </header>

              <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                <div className="mx-auto w-full max-w-4xl">
                  <RatingMatrixHeatmapSvg
                    users={REC_USERS}
                    currentRatings={currentRatings}
                    highlightRowId="YOU"
                    selectedCell={selectedCell}
                    onSelectCell={(rowId, itemIndex) =>
                      setSelectedCell({ rowId, itemIndex })
                    }
                    subtitle={`12 位同学 × 11 个物品，矩阵填充率 ${fillRate.toFixed(1)}%。最后一列《${COLD_START_ITEM_TITLE}》暂无评分，是物品冷启动。`}
                  />
                  {selectedCell && (
                    <p className="m-0 mt-1 text-xs text-[var(--ws-color-text-secondary)]">
                      {selectedCellDetail}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                      1. 一键兴趣画像（会覆盖你的评分）：
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 xl:grid-cols-3">
                      {REC_PRESETS.map((preset) => (
                        <button
                          key={preset.key}
                          type="button"
                          onClick={() => handlePreset(preset)}
                          className={cn(
                            "rounded-md border px-2 py-1.5 text-left text-xs font-medium",
                            presetKey === preset.key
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

                  <div className="space-y-2 border-t border-[var(--ws-color-border-secondary)] pt-3">
                    <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                      2. 手动给我的评分（点击同一星级可取消）：
                    </div>
                    <div className="space-y-1 pr-1">
                      {REC_ITEMS.map((item, itemIndex) => {
                        const isCold = itemIndex === COLD_START_ITEM_INDEX;
                        return (
                          <div
                            key={item.key}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-[var(--ws-color-surface-2)] px-2.5 py-1.5"
                          >
                            <span className="flex min-w-0 items-center gap-1.5 text-xs">
                              <CategoryTag category={item.category} />
                              <span className="truncate font-medium text-[var(--ws-color-text)]">
                                {item.title}
                              </span>
                              {isCold && (
                                <span className="shrink-0 rounded bg-[var(--ws-color-warning-soft)] px-1.5 py-0.5 text-xs text-[var(--ws-color-warning)]">
                                  冷启动
                                </span>
                              )}
                            </span>
                            {isCold ? (
                              <span className="text-xs text-[var(--ws-color-text-tertiary)]">
                                暂无同学评分，无法协同推荐
                              </span>
                            ) : (
                              <span className="flex shrink-0 items-center gap-0.5">
                                {[1, 2, 3, 4, 5].map((value) => (
                                  <button
                                    key={`${item.key}-${value}`}
                                    type="button"
                                    onClick={() => handleSetRating(itemIndex, value)}
                                    aria-label={`给${item.title}打${value}分`}
                                    className={cn(
                                      "flex h-7 w-7 items-center justify-center rounded text-xs font-semibold",
                                      currentRatings[itemIndex] === value
                                        ? "bg-[var(--ws-color-primary)] text-white"
                                        : "bg-[var(--ws-color-surface)] text-[var(--ws-color-text-tertiary)] hover:bg-[var(--ws-color-primary-soft)] hover:text-[var(--ws-color-primary)]",
                                    )}
                                  >
                                    {value}
                                  </button>
                                ))}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid gap-3 border-t border-[var(--ws-color-border-secondary)] pt-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-[var(--ws-color-text)]">相似度度量</div>
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            { key: "cosine" as const, label: "余弦" },
                            { key: "pearson" as const, label: "Pearson" },
                            { key: "jaccard" as const, label: "Jaccard" },
                          ]
                        ).map((option) => (
                          <button
                            key={option.key}
                            type="button"
                            onClick={() => setMetric(option.key)}
                            className={cn(
                              "rounded border px-2 py-1 text-xs font-medium",
                              metric === option.key
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-[var(--ws-color-text)]">邻居数 K</span>
                        <span className="font-mono font-bold tabular-nums">{k}</span>
                      </div>
                      <input
                        type="range"
                        aria-label="邻居数 K 滑块"
                        min="1"
                        max="8"
                        step="1"
                        value={k}
                        onChange={(event) => setK(Number(event.target.value))}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      aria-pressed={centered}
                      onClick={() => setCentered((value) => !value)}
                      className={cn(
                        "rounded-md border px-2.5 py-1.5 text-xs font-medium",
                        centered
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      {centered ? "✓ " : ""}减去个人均分（中心化）
                    </button>
                    <button
                      type="button"
                      aria-pressed={diversify}
                      onClick={() => setDiversify((value) => !value)}
                      className={cn(
                        "rounded-md border px-2.5 py-1.5 text-xs font-medium",
                        diversify
                          ? "border-[var(--ws-color-indigo)] bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)]"
                          : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      {diversify ? "✓ " : ""}多样性重排 Top-5
                    </button>
                  </div>
                </div>

                <div className="space-y-4 lg:col-span-5">
                  <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <div className="flex items-center justify-between text-xs font-semibold text-[var(--ws-color-text)]">
                      <span>灵魂搭子 Top-3</span>
                      <span className="font-mono font-normal tabular-nums text-[var(--ws-color-text-tertiary)]">
                        {recResult.neighbors.length} 位候选
                      </span>
                    </div>
                    {recResult.neighbors.length === 0 ? (
                      <p className="m-0 rounded-lg bg-[var(--ws-color-warning-soft)] p-3 text-xs leading-relaxed text-[var(--ws-color-warning)]">
                        共同评分数不足 2 个，找不到可靠邻居。给更多作品评分，或降低最小共同评分要求。
                      </p>
                    ) : (
                      recResult.neighbors.map((neighbor, index) => (
                        <div
                          key={neighbor.user.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--ws-color-primary)] text-xs font-bold text-white">
                              {index + 1}
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate font-semibold text-[var(--ws-color-text)]">
                                {neighbor.user.name} · {neighbor.user.persona}
                              </span>
                              <span className="block text-[var(--ws-color-text-tertiary)]">
                                共同评分 {neighbor.sharedCount} 项
                              </span>
                            </span>
                          </span>
                          <span className="shrink-0 font-mono font-bold tabular-nums text-[var(--ws-color-primary)]">
                            {(neighbor.similarity * 100).toFixed(0)}%
                          </span>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <div className="flex items-center justify-between text-xs font-semibold text-[var(--ws-color-text)]">
                      <span>为你推荐（未体验）</span>
                      <span className="font-mono font-normal tabular-nums text-[var(--ws-color-text-tertiary)]">
                        多样性 {recResult.diversityPct.toFixed(0)}%
                      </span>
                    </div>
                    {recResult.recommendations.length === 0 ? (
                      <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                        你已经评完所有可推荐物品，暂时没有新的推荐；可以点「冷启动新生」或清除部分评分再试。
                      </p>
                    ) : (
                      recResult.recommendations.map((prediction, index) => {
                      const item = REC_ITEMS[prediction.itemIndex];
                      return (
                        <div
                          key={item.key}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="font-mono text-xs font-bold text-[var(--ws-color-text-tertiary)]">
                              {index + 1}
                            </span>
                            <span className="min-w-0">
                              <span className="flex items-center gap-1.5">
                                <span className="truncate font-semibold text-[var(--ws-color-text)]">
                                  {item.title}
                                </span>
                                <CategoryTag category={item.category} />
                              </span>
                              <span className="mt-1 block">
                                <RecommendationReasonBadge prediction={prediction} />
                              </span>
                            </span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="block font-mono text-base font-bold tabular-nums text-[var(--ws-color-primary)]">
                              {starText(prediction.predicted)}
                            </span>
                            <span className="block text-xs text-[var(--ws-color-text-tertiary)]">
                              {fallbackLabel(prediction)}
                            </span>
                          </span>
                        </div>
                      );
                    })
                    )}
                  </div>

                  <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                      推荐洞察
                    </div>
                    <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                      {insightText}
                    </p>
                    <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded bg-[var(--ws-color-surface-2)] p-2">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">邻居平均相似度</div>
                        <div className="mt-0.5 font-bold text-[var(--ws-color-primary)]">
                          {recResult.neighbors.length > 0
                            ? `${(
                                (recResult.neighbors.reduce(
                                  (sum, neighbor) => sum + neighbor.similarity,
                                  0,
                                ) /
                                  recResult.neighbors.length) *
                                100
                              ).toFixed(0)}%`
                            : "—"}
                        </div>
                      </div>
                      <div className="rounded bg-[var(--ws-color-surface-2)] p-2">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">全站均分兜底</div>
                        <div className="mt-0.5 font-bold">{recResult.fallbackCount} 条</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid gap-5 lg:grid-cols-12">
                <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 lg:col-span-7">
                  <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                    全站热榜（未体验） vs 为你推荐
                  </div>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-[var(--ws-color-text-tertiary)]">全站热门</div>
                      {recResult.popularUnrated.slice(0, 3).map((prediction, index) => (
                        <div
                          key={`pop-${prediction.itemIndex}`}
                          className="flex items-center justify-between rounded bg-[var(--ws-color-surface-2)] px-2.5 py-1.5 text-xs"
                        >
                          <span className="truncate">
                            {index + 1}. {REC_ITEMS[prediction.itemIndex].title}
                          </span>
                          <span className="font-mono tabular-nums text-[var(--ws-color-text-tertiary)]">
                            {prediction.itemAverage?.toFixed(1)} ★
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-[var(--ws-color-primary)]">为你推荐</div>
                      {recResult.recommendations.slice(0, 3).map((prediction, index) => (
                        <div
                          key={`rec-${prediction.itemIndex}`}
                          className="flex items-center justify-between rounded bg-[var(--ws-color-primary-soft)] px-2.5 py-1.5 text-xs"
                        >
                          <span className="truncate font-medium">
                            {index + 1}. {REC_ITEMS[prediction.itemIndex].title}
                          </span>
                          <span className="font-mono font-bold tabular-nums text-[var(--ws-color-primary)]">
                            {prediction.predicted?.toFixed(1)} ★
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <p className="m-0 mt-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                    热榜按全站平均分排序，容易让所有人都看到同一批热门物品；个性化推荐则用你的邻居评分重新排序。
                    注意两者重合度：重合越高，说明你越接近主流口味，或者多样性不足。
                  </p>
                </div>

                <label className="block space-y-1.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs lg:col-span-5">
                  <span className="font-semibold text-[var(--ws-color-text)]">小组发现与猜想记录：</span>
                  <textarea
                    rows={4}
                    value={persisted.exploreGuess}
                    onChange={(event) =>
                      setPersisted((prev) => ({
                        ...prev,
                        exploreGuess: event.target.value,
                      }))
                    }
                    placeholder="记录改评分后邻居和推荐榜的变化、余弦/Pearson 的差异、热榜与个性化的重合度……"
                    className="w-full rounded-md border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs focus:border-[var(--ws-color-primary)] focus:bg-[var(--ws-color-surface)] focus:outline-none"
                  />
                </label>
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
                  4 页互动图解：向量夹角 → 加权预测 → 度量差异 → 冷启动与茧房
                </h2>
              </header>

              <div className="grid gap-2 sm:grid-cols-4">
                {[
                  "1. 口味向量与余弦相似度",
                  "2. 邻居评分如何加权",
                  "3. 余弦 / Pearson / Jaccard",
                  "4. 冷启动、热榜与信息茧房",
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

              {theoryTab === 0 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="lg:col-span-7">
                    <TasteVectorAngleSvg
                      current={{
                        label: "你",
                        sciFi: currentSciFi,
                        sports: currentSports,
                        color: "var(--ws-color-primary)",
                      }}
                      neighbor={{
                        label: selectedTheoryUser.name,
                        sciFi: neighborSciFi,
                        sports: neighborSports,
                        color: "var(--ws-color-indigo)",
                      }}
                    />
                  </div>
                  <div className="space-y-3 lg:col-span-5">
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                      <strong>余弦相似度：</strong>把每个人的评分看成一支向量，
                      <code>cos(u,v) = u·v / (|u||v|)</code>。方向越接近，夹角越小，相似度越接近 1；
                      它只看共同评分的物品。
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {REC_USERS.slice(0, 6).map((user) => (
                        <button
                          key={user.id}
                          type="button"
                          onClick={() => setTheoryUser(user.id)}
                          className={cn(
                            "rounded border px-2 py-1 text-xs",
                            theoryUser === user.id
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {user.name}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">余弦</div>
                        <div className="mt-0.5 text-base font-bold text-[var(--ws-color-primary)]">
                          {theoryMetricPair?.cosine.toFixed(3)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">Pearson</div>
                        <div className="mt-0.5 text-base font-bold text-[var(--ws-color-indigo)]">
                          {theoryMetricPair?.pearson.toFixed(3)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">共同评分</div>
                        <div className="mt-0.5 text-base font-bold">
                          {theoryMetricPair?.sharedCount} 项
                        </div>
                      </div>
                    </div>
                    <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                      当前选择：{selectedTheoryUser.name}（{selectedTheoryUser.persona}）。
                      2D 切片只展示科幻/运动两个维度，完整相似度仍由全部 11 个物品计算。
                    </p>
                  </div>
                </div>
              )}

              {theoryTab === 1 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-3 lg:col-span-7">
                    <NeighborContributionSvg
                      prediction={theoryPrediction}
                      itemTitle={REC_ITEMS[theoryItem].title}
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {theoryCandidateItems.map((itemIndex) => (
                        <button
                          key={`theory-item-${itemIndex}`}
                          type="button"
                          onClick={() => setTheoryItem(itemIndex)}
                          className={cn(
                            "rounded border px-2 py-1 text-xs",
                            theoryItem === itemIndex
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {REC_ITEMS[itemIndex].shortTitle}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-4 lg:col-span-5">
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 font-mono text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                      <div className="font-sans font-semibold text-[var(--ws-color-text)]">
                        预测公式（基于用户）：
                      </div>
                      <div>r̂(u,i) = Σ sim(u,v)·r(v,i) / Σ sim(u,v)</div>
                      <div className="mt-1 font-sans text-[var(--ws-color-text-tertiary)]">
                        只对「评过物品 i 的 Top-K 邻居」求和。
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">加权预测</div>
                        <div className="mt-0.5 text-lg font-bold text-[var(--ws-color-primary)]">
                          {theoryPrediction.predicted?.toFixed(2) ?? "—"}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">简单平均</div>
                        <div className="mt-0.5 text-lg font-bold">
                          {theorySimpleAverage?.toFixed(2) ?? "—"}
                        </div>
                      </div>
                    </div>
                    <div className="space-y-2 rounded-lg border border-[var(--ws-color-border-secondary)] p-3 text-xs">
                      <div className="flex justify-between">
                        <span>邻居数 K</span>
                        <span className="font-mono font-bold tabular-nums">{theoryK}</span>
                      </div>
                      <input
                        type="range"
                        aria-label="理论页邻居数 K 滑块"
                        min="1"
                        max="8"
                        step="1"
                        value={theoryK}
                        onChange={(event) => setTheoryK(Number(event.target.value))}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            { key: "cosine" as const, label: "余弦" },
                            { key: "pearson" as const, label: "Pearson" },
                            { key: "jaccard" as const, label: "Jaccard" },
                          ]
                        ).map((option) => (
                          <button
                            key={option.key}
                            type="button"
                            onClick={() => setTheoryMetric(option.key)}
                            className={cn(
                              "rounded border px-2 py-1 text-xs",
                              theoryMetric === option.key
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            {option.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setTheoryCentered((value) => !value)}
                          className={cn(
                            "rounded border px-2 py-1 text-xs",
                            theoryCentered
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          中心化
                        </button>
                      </div>
                    </div>
                    <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                      K 太小：只靠一两个邻居，容易被个别高分/恶意评分带偏；K 太大：把不相似的人也拉进来，预测被稀释。
                      中心化会先减去每位邻居的个人均分，再预测「相对口味」，适合评分尺度不同的人。
                    </p>
                  </div>
                </div>
              )}

              {theoryTab === 2 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-3 lg:col-span-7">
                    <MetricComparisonSvg
                      pairs={metricPairs}
                      selectedUserId={theoryMetricUser}
                      onSelectUser={setTheoryMetricUser}
                    />
                    <div className="overflow-x-auto rounded-lg border border-[var(--ws-color-border-secondary)]">
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[var(--ws-color-border-secondary)] text-left text-[var(--ws-color-text-tertiary)]">
                            <th className="px-2.5 py-2 font-medium">度量</th>
                            <th className="px-2.5 py-2 font-medium">Top-1 邻居</th>
                            <th className="px-2.5 py-2 font-medium">Top-2 邻居</th>
                            <th className="px-2.5 py-2 font-medium">Top-3 邻居</th>
                          </tr>
                        </thead>
                        <tbody>
                          {neighborsByMetric.map((entry) => (
                            <tr
                              key={entry.metric}
                              className="border-b border-[var(--ws-color-border-secondary)] last:border-0"
                            >
                              <td className="px-2.5 py-2 font-medium text-[var(--ws-color-text)]">
                                {entry.metric === "cosine"
                                  ? "余弦"
                                  : entry.metric === "pearson"
                                    ? "Pearson"
                                    : "Jaccard"}
                              </td>
                              {entry.neighbors.slice(0, 3).map((neighbor) => (
                                <td
                                  key={`${entry.metric}-${neighbor.user.id}`}
                                  className="px-2.5 py-2 font-mono tabular-nums text-[var(--ws-color-text-secondary)]"
                                >
                                  {neighbor.user.name} {neighbor.similarity.toFixed(2)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                  <div className="space-y-3 lg:col-span-5">
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                      <strong>三种度量看的是不同东西：</strong>
                      <ul className="m-0 mt-1 list-disc space-y-1 pl-4">
                        <li><strong>余弦</strong>：绝对评分方向；两个人都爱打高分时容易偏高。</li>
                        <li><strong>Pearson</strong>：先减去个人均分，只比「相对高/低」的偏好；老好人全打 3 分时方差为 0。</li>
                        <li><strong>Jaccard</strong>：只看共同评分过哪些物品，不关心分数，容易一堆并列。</li>
                      </ul>
                    </div>
                    <div className="rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] p-3 text-xs leading-relaxed text-[var(--ws-color-text)]">
                      <strong>老好人陷阱：</strong>李萌给所有作品都打 3 分，余弦相似度看起来不低，
                      但 Pearson 相似度为 0——她没有任何偏好波动，无法说明和谁「口味相投」。
                      实际工程还会要求最小共同评分数，避免只凭 1 个共同评分就认定灵魂搭子。
                    </div>
                    <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">矩阵填充率</div>
                        <div className="mt-0.5 text-base font-bold text-[var(--ws-color-primary)]">
                          {fillRate.toFixed(1)}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          当前共同评分（{selectedMetricPair?.name ?? "—"}）
                        </div>
                        <div className="mt-0.5 text-base font-bold">
                          {selectedMetricPair?.sharedCount ?? "—"} 项
                        </div>
                      </div>
                    </div>
                  </div>
                  <LabLogCompareStrip
                    items={labCompareItems}
                    emptyHint="切换用户CF/物品CF、相似度度量、邻居数 K 或多样性重排，评估后再记入 1 组实验，即可自动对比 RMSE、命中率、覆盖率与多样性的 Δ 变化。"
                  />
                </div>
              )}

              {theoryTab === 3 && (
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                  <div className="flex flex-wrap gap-2">
                    {[
                      { key: "newUser" as const, label: "新用户冷启动" },
                      { key: "newItem" as const, label: "新物品冷启动" },
                      { key: "bubble" as const, label: "热榜与信息茧房" },
                    ].map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setColdCase(item.key)}
                        className={cn(
                          "rounded-md border px-3 py-1.5 text-xs font-medium",
                          coldCase === item.key
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  {coldCase === "newUser" && (
                    <div className="grid gap-4 lg:grid-cols-12">
                      <div className="space-y-3 lg:col-span-6">
                        <div className="rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] p-3 text-xs leading-relaxed text-[var(--ws-color-text)]">
                          <strong>只有 1 个评分的新同学：</strong>共同评分数不足 2 个，
                          邻居数为 {coldStart.newUserNeighbors.length}，系统只能退回热榜/全站均分。
                        </div>
                        <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">可用邻居</div>
                            <div className="mt-0.5 text-base font-bold text-[var(--ws-color-error)]">
                              {coldStart.newUserNeighbors.length}
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">热榜兜底</div>
                            <div className="mt-0.5 text-base font-bold">
                              {coldStart.newUserFallbackCount} 条
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="space-y-2 lg:col-span-6">
                        <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                          冷启动推荐（实际会退化成热榜）
                        </div>
                        {coldStart.newUserRecommendations.slice(0, 3).map((prediction, index) => (
                          <div
                            key={`cold-rec-${prediction.itemIndex}`}
                            className="flex items-center justify-between rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs"
                          >
                            <span>
                              {index + 1}. {REC_ITEMS[prediction.itemIndex].title}
                            </span>
                            <span className="font-mono tabular-nums text-[var(--ws-color-text-tertiary)]">
                              全站均分 {prediction.itemAverage?.toFixed(1)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {coldCase === "newItem" && (
                    <div className="grid gap-4 lg:grid-cols-12">
                      <div className="space-y-3 lg:col-span-6">
                        <div className="rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] p-3 text-xs leading-relaxed text-[var(--ws-color-text)]">
                          <strong>《{COLD_START_ITEM_TITLE}》：</strong>
                          当前评分数 {coldStart.newItemCount}，平均分{" "}
                          {coldStart.newItemAverage ?? "—"}。协同过滤没有历史评分可借，无法把它排进推荐榜。
                        </div>
                        <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">评分数</div>
                            <div className="mt-0.5 text-base font-bold text-[var(--ws-color-error)]">
                              {coldStart.newItemCount}
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">可否协同推荐</div>
                            <div className="mt-0.5 text-base font-bold">
                              {coldStart.newItemRecommendable ? "可以" : "不可以"}
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="space-y-2 lg:col-span-6">
                        <div className="text-xs font-semibold text-[var(--ws-color-text)]">破冰方案</div>
                        {[
                          "内容标签：科幻 / 科普 / 夜间活动",
                          "专家或老师先给一个可信基准分",
                          "给新物品一小股探索流量，收集首批评分",
                          "用知识图谱关联《星际远征》《三体》的受众",
                        ].map((text) => (
                          <div
                            key={text}
                            className="rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs text-[var(--ws-color-text-secondary)]"
                          >
                            {text}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {coldCase === "bubble" && (
                    <div className="grid gap-4 lg:grid-cols-12">
                      <div className="space-y-3 lg:col-span-6">
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                          <strong>示例画像：「信息茧房画像」（只评 3 部）。</strong>{" "}
                          <strong>只追求「最相似邻居最爱」：</strong>
                          推荐前五集中扎堆在科幻（2 部）与运动（2 部）等优势类别，只覆盖 {normalResult.categories.length} 个类别；
                          开启多样性重排后可扩充到 {diverseResult.categories.length} 个类别。
                        </div>
                        <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">默认多样性</div>
                            <div className="mt-0.5 text-base font-bold text-[var(--ws-color-text)]">
                              {normalResult.diversityPct.toFixed(0)}%
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-primary-soft)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">多样性重排</div>
                            <div className="mt-0.5 text-base font-bold text-[var(--ws-color-primary)]">
                              {diverseResult.diversityPct.toFixed(0)}%
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="space-y-2 lg:col-span-6">
                        <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                          重排后的 Top-5 类别
                        </div>
                        {diverseResult.recommendations.map((prediction) => (
                          <div
                            key={`div-${prediction.itemIndex}`}
                            className="flex items-center justify-between rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs"
                          >
                            <span className="flex items-center gap-2">
                              <CategoryTag
                                category={REC_ITEMS[prediction.itemIndex].category}
                              />
                              <span>{REC_ITEMS[prediction.itemIndex].title}</span>
                            </span>
                            <span className="font-mono tabular-nums text-[var(--ws-color-primary)]">
                              {prediction.predicted?.toFixed(2)} ★
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                    真实系统通常同时看准确率（RMSE/命中率）、覆盖率、多样性和冷启动比例；只追求「猜得准」容易把用户困在信息茧房里。
                  </p>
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
                    双关卡挑战 · 推荐系统评估台 · Python 接管
                  </h2>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { key: "game" as const, icon: Gamepad2, label: "闯关挑战双关卡" },
                    { key: "lab" as const, icon: FlaskConical, label: "推荐系统评估台" },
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
                      关卡 1 · 评分预言家（MAE ≤ 0.75） {persisted.game1Won ? "✓" : ""}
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
                      关卡 2 · 冷启动急诊室（3 例会诊） {persisted.game2Won ? "✓" : ""}
                    </button>
                  </div>

                  {gameLevel === 1 ? (
                    <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                      <div className="space-y-4 lg:col-span-7">
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                          <strong>{REC_CHALLENGE.name}</strong> 已经给 5 部作品打分，另有 3 部作品评分被隐藏。
                          调整相似度度量与 K，让模型尽量猜准这 3 条隐藏评分。验收线：平均绝对误差 MAE ≤ 0.75 分。
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {ratedIndices(REC_CHALLENGE.visibleRatings).map((itemIndex) => (
                            <div
                              key={`challenge-visible-${itemIndex}`}
                              className="flex items-center justify-between rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs"
                            >
                              <span className="flex items-center gap-2">
                                <CategoryTag category={REC_ITEMS[itemIndex].category} />
                                {REC_ITEMS[itemIndex].title}
                              </span>
                              <span className="font-mono font-bold text-[var(--ws-color-primary)]">
                                {REC_CHALLENGE.visibleRatings[itemIndex]} ★
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-[var(--ws-color-text)]">隐藏评分预测</div>
                          {REC_CHALLENGE.hiddenItems.map((itemIndex, index) => {
                            const prediction = challengePredictions[index];
                            return (
                              <div
                                key={`challenge-hidden-${itemIndex}`}
                                className="flex items-center justify-between rounded-lg border border-[var(--ws-color-border-secondary)] px-3 py-2 text-xs"
                              >
                                <span className="flex items-center gap-2">
                                  <CategoryTag category={REC_ITEMS[itemIndex].category} />
                                  {REC_ITEMS[itemIndex].title}
                                </span>
                                <span className="font-mono tabular-nums">
                                  预测 {prediction?.predicted?.toFixed(2) ?? "—"} ★
                                  {challengeSubmitted && (
                                    <span className="ml-2 text-[var(--ws-color-warning)]">
                                      真值 {REC_CHALLENGE.hiddenTruth[index]} ★
                                    </span>
                                  )}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                        {challengeSubmitted && (
                          <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-[var(--ws-color-text)]">
                                MAE = {challengeMae?.toFixed(2)} 分
                              </span>
                              <span
                                className={cn(
                                  "rounded px-2 py-0.5 font-semibold",
                                  (challengeMae ?? 99) <= 0.75
                                    ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                                    : "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]",
                                )}
                              >
                                {(challengeMae ?? 99) <= 0.75 ? "达标" : "未达标"}
                              </span>
                            </div>
                            <div className="mt-2 space-y-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)]">
                              {challengePredictions.map((prediction, index) => (
                                <div key={`err-${index}`}>
                                  {REC_ITEMS[REC_CHALLENGE.hiddenItems[index]].shortTitle}：
                                  预测 {prediction.predicted?.toFixed(2)} · 真值{" "}
                                  {REC_CHALLENGE.hiddenTruth[index]} · 误差{" "}
                                  {Math.abs(
                                    (prediction.predicted ?? 3) -
                                      REC_CHALLENGE.hiddenTruth[index],
                                  ).toFixed(2)}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="space-y-3.5 lg:col-span-5">
                        <div className="space-y-1.5">
                          <div className="text-xs font-semibold text-[var(--ws-color-text)]">相似度度量</div>
                          <div className="flex flex-wrap gap-1.5">
                            {(
                              [
                                { key: "cosine" as const, label: "余弦" },
                                { key: "pearson" as const, label: "Pearson" },
                                { key: "jaccard" as const, label: "Jaccard" },
                              ]
                            ).map((option) => (
                              <button
                                key={`challenge-metric-${option.key}`}
                                type="button"
                                onClick={() => setChallengeMetric(option.key)}
                                className={cn(
                                  "rounded border px-2 py-1 text-xs",
                                  challengeMetric === option.key
                                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                    : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                                )}
                              >
                                {option.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <label className="block space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span>邻居数 K</span>
                            <span className="font-mono font-bold tabular-nums">{challengeK}</span>
                          </div>
                          <input
                            type="range"
                            aria-label="关卡 1 邻居数 K 滑块"
                            min="1"
                            max="8"
                            step="1"
                            value={challengeK}
                            onChange={(event) => setChallengeK(Number(event.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => setChallengeCentered((value) => !value)}
                          className={cn(
                            "rounded-md border px-2.5 py-1.5 text-xs font-medium",
                            challengeCentered
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {challengeCentered ? "✓ " : ""}减去个人均分（中心化）
                        </button>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setChallengeMetric("cosine");
                              setChallengeK(3);
                              setChallengeCentered(false);
                            }}
                            className="h-9 text-xs"
                          >
                            推荐参数（余弦 · K=3）
                          </Button>
                          <Button
                            type="button"
                            onClick={handleSubmitChallenge}
                            className="h-9 flex-1 gap-1.5 text-xs"
                          >
                            <Trophy className="h-3.5 w-3.5" />
                            <span>提交预测并揭晓真值</span>
                          </Button>
                        </div>
                        {persisted.game1BestMae !== undefined && (
                          <div className="rounded-lg border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] p-3 text-xs text-[var(--ws-color-text)]">
                            已通关：最佳 MAE {persisted.game1BestMae.toFixed(2)} 分。
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                        三个推荐系统急诊病例，每个病例选一个最合理的处置方案。三例会诊全部正确才算通关。
                      </div>
                      <div className="grid gap-4 lg:grid-cols-3">
                        {CASE_OPTIONS.map((caseItem) => {
                          const chosen = game2Answers[caseItem.id];
                          const correct = chosen === caseItem.answer;
                          return (
                            <div
                              key={caseItem.id}
                              className="space-y-2.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs"
                            >
                              <div className="font-semibold text-[var(--ws-color-text)]">{caseItem.title}</div>
                              <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
                                {caseItem.desc}
                              </p>
                              <div className="space-y-1.5">
                                {caseItem.options.map((option) => (
                                  <button
                                    key={option.key}
                                    type="button"
                                    onClick={() => handleCaseAnswer(caseItem.id, option.key)}
                                    className={cn(
                                      "flex w-full items-start gap-2 rounded-md border px-2.5 py-2 text-left",
                                      chosen === option.key && correct
                                        ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] font-semibold"
                                        : chosen === option.key
                                          ? "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)]"
                                          : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)]",
                                    )}
                                  >
                                    <span className="font-mono font-bold">{option.key}.</span>
                                    <span>{option.text}</span>
                                  </button>
                                ))}
                              </div>
                              {chosen && (
                                <p
                                  className={cn(
                                    "m-0 rounded p-2 leading-relaxed",
                                    correct
                                      ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-text)]"
                                      : "bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-text)]",
                                  )}
                                >
                                  {correct
                                    ? `会诊正确。${caseItem.explanation}`
                                    : "方向再想想：这个方案是否补足了缺失的协同信号，或缓解了结果单一？"}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <Button
                          type="button"
                          onClick={handleSubmitCases}
                          className="h-9 gap-1.5 text-xs"
                        >
                          <Trophy className="h-3.5 w-3.5" />
                          <span>提交三例会诊</span>
                        </Button>
                        {persisted.game2Won && (
                          <span className="rounded-lg border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] px-3 py-2 text-xs font-semibold text-[var(--ws-color-text)]">
                            冷启动急诊室已通关 ✓
                          </span>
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
                      <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                        离线评估：留一法评分误差与 Top-1 命中
                      </div>
                      <div className="overflow-x-auto rounded-lg border border-[var(--ws-color-border-secondary)]">
                        <table className="w-full border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-[var(--ws-color-border-secondary)] text-left text-[var(--ws-color-text-tertiary)]">
                              <th className="px-2.5 py-2 font-medium">模式</th>
                              <th className="px-2.5 py-2 text-right font-medium">RMSE</th>
                              <th className="px-2.5 py-2 text-right font-medium">基线 RMSE</th>
                              <th className="px-2.5 py-2 text-right font-medium">命中@1</th>
                              <th className="px-2.5 py-2 text-right font-medium">覆盖率</th>
                              <th className="px-2.5 py-2 text-right font-medium">多样性</th>
                            </tr>
                          </thead>
                          <tbody className="font-mono tabular-nums">
                            {[
                              { mode: "user" as const, evaluation: labUserEval },
                              { mode: "item" as const, evaluation: labItemEval },
                            ].map((row) => (
                              <tr
                                key={row.mode}
                                className={cn(
                                  "border-b border-[var(--ws-color-border-secondary)] last:border-0",
                                  labRun.mode === row.mode
                                    ? "bg-[var(--ws-color-primary-soft)] font-semibold"
                                    : "",
                                )}
                              >
                                <td className="px-2.5 py-2 font-sans text-[var(--ws-color-text)]">
                                  {row.mode === "user" ? "基于用户" : "基于物品"}
                                </td>
                                <td className="px-2.5 py-2 text-right">{row.evaluation.rmse}</td>
                                <td className="px-2.5 py-2 text-right text-[var(--ws-color-text-tertiary)]">
                                  {row.evaluation.baselineRmse}
                                </td>
                                <td className="px-2.5 py-2 text-right">
                                  {row.evaluation.hitRatePct.toFixed(0)}%
                                </td>
                                <td className="px-2.5 py-2 text-right">
                                  {row.evaluation.coveragePct.toFixed(0)}%
                                </td>
                                <td className="px-2.5 py-2 text-right">
                                  {row.evaluation.diversityPct.toFixed(0)}%
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">留一预测样本</div>
                          <div className="mt-0.5 text-base font-bold">{labEvaluation.sampleCount}</div>
                        </div>
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">基线 RMSE</div>
                          <div className="mt-0.5 text-base font-bold">
                            {labEvaluation.baselineRmse}
                          </div>
                        </div>
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">当前模式</div>
                          <div className="mt-0.5 text-base font-bold">
                            {labRun.mode === "user" ? "用户CF" : "物品CF"}
                          </div>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                          {labRun.mode === "user" ? "用户CF" : "物品CF"} 给当前用户的 Top-3
                        </div>
                        {labRecommendations.recommendations.slice(0, 3).map((prediction, index) => (
                          <div
                            key={`lab-rec-${prediction.itemIndex}`}
                            className="flex items-center justify-between rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs"
                          >
                            <span className="flex items-center gap-2">
                              <span className="font-mono text-[var(--ws-color-text-tertiary)]">{index + 1}</span>
                              <CategoryTag category={REC_ITEMS[prediction.itemIndex].category} />
                              <span>{REC_ITEMS[prediction.itemIndex].title}</span>
                            </span>
                            <span className="font-mono tabular-nums text-[var(--ws-color-primary)]">
                              {prediction.predicted?.toFixed(2)} ★
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-3 lg:col-span-5">
                      <div className="text-xs font-semibold text-[var(--ws-color-text)]">实验参数</div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {[
                          { key: "user" as const, label: "基于用户" },
                          { key: "item" as const, label: "基于物品" },
                        ].map((option) => (
                          <button
                            key={`lab-mode-${option.key}`}
                            type="button"
                            onClick={() =>
                              setLabDraft((prev) => ({ ...prev, mode: option.key }))
                            }
                            className={cn(
                              "rounded-md border px-2.5 py-2 text-left text-xs font-medium",
                              labDraft.mode === option.key
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                      <div className="space-y-2 rounded-lg border border-[var(--ws-color-border-secondary)] p-3 text-xs">
                        {labDraft.mode === "item" && (
                          <p className="m-0 rounded bg-[var(--ws-color-warning-soft)] p-2 leading-relaxed text-[var(--ws-color-text-secondary)]">
                            物品 CF 当前固定使用余弦相似度且不启用中心化与多样性重排；度量、中心化与多样性开关仅影响左侧「基于用户」行。
                          </p>
                        )}
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              { key: "cosine" as const, label: "余弦" },
                              { key: "pearson" as const, label: "Pearson" },
                              { key: "jaccard" as const, label: "Jaccard" },
                            ]
                          ).map((option) => (
                            <button
                              key={`lab-metric-${option.key}`}
                              type="button"
                              disabled={labDraft.mode === "item"}
                              onClick={() =>
                                setLabDraft((prev) => ({ ...prev, metric: option.key }))
                              }
                              className={cn(
                                "rounded border px-2 py-1 text-xs",
                                labDraft.metric === option.key
                                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                  : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                                labDraft.mode === "item" && "cursor-not-allowed opacity-50",
                              )}
                            >
                              {option.label}
                            </button>
                          ))}
                        </div>
                        <label className="block space-y-1">
                          <div className="flex justify-between">
                            <span>邻居数 K</span>
                            <span className="font-mono font-bold tabular-nums">{labDraft.k}</span>
                          </div>
                          <input
                            type="range"
                            aria-label="实验台邻居数 K 滑块"
                            min="1"
                            max="8"
                            step="1"
                            value={labDraft.k}
                            onChange={(event) =>
                              setLabDraft((prev) => ({ ...prev, k: Number(event.target.value) }))
                            }
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={labDraft.mode === "item"}
                            onClick={() =>
                              setLabDraft((prev) => ({ ...prev, centered: !prev.centered }))
                            }
                            className={cn(
                              "rounded border px-2 py-1 text-xs",
                              labDraft.centered
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                              labDraft.mode === "item" && "cursor-not-allowed opacity-50",
                            )}
                          >
                            中心化
                          </button>
                          <button
                            type="button"
                            disabled={labDraft.mode === "item"}
                            onClick={() =>
                              setLabDraft((prev) => ({ ...prev, diversify: !prev.diversify }))
                            }
                            className={cn(
                              "rounded border px-2 py-1 text-xs",
                              labDraft.diversify
                                ? "border-[var(--ws-color-indigo)] bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                              labDraft.mode === "item" && "cursor-not-allowed opacity-50",
                            )}
                          >
                            多样性重排
                          </button>
                        </div>
                      </div>
                      {labDirty && (
                        <p className="m-0 rounded-md bg-[var(--ws-color-warning-soft)] px-2.5 py-1.5 text-xs text-[var(--ws-color-text-secondary)]">
                          参数已调整，点击「按当前参数评估」更新离线指标与 Top-3。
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
                          按当前参数评估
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
                            <span>推荐台账（{persisted.labLogs.length}）</span>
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
                                  RMSE {log.rmse}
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
                    emptyHint="切换用户CF/物品CF、相似度度量、邻居数 K 或多样性重排，评估后再记入 1 组实验，即可自动对比 RMSE、命中率、覆盖率与多样性的 Δ 变化。"
                  />
                </div>
              )}

              {expTab === "python" && (
                <PythonArenaShell
                  helperName="ml_lab"
                  levels={PY_LEVELS}
                  sandboxTemplates={SANDBOX_TEMPLATES}
                  sandboxHeaderInfo={
                    <span>
                      已自动注入 11 个物品 <code className="font-mono">ITEMS</code>、
                      当前用户评分 <code className="font-mono">CURRENT</code> 与 12 位同学评分{" "}
                      <code className="font-mono">USERS</code>，手写纯 Python 做协同过滤！
                    </span>
                  }
                  buildSandboxScript={buildSandboxScript}
                  runChallengeLabel="运行并验证我的推荐算法"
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
              courseBadge="机器学习 · 第 10 课"
              lessonTitle="协同过滤推荐系统：猜你喜欢：按兴趣找灵魂搭子"
              cards={reportCards}
              sectionLabels={[
                "灵魂搭子与推荐榜：相似用户如何影响你的推荐？",
                "相似度度量、冷启动与信息茧房",
                "我们学到的推荐系统心法",
              ]}
              sectionPlaceholders={[
                "记录改评分后邻居与推荐榜的变化、热榜与个性化的差异……",
                "对比余弦/Pearson/Jaccard、K 大小、冷启动与多样性重排的结果……",
                "写下对协同过滤、隐私、信息茧房或现实推荐系统的思考……",
              ]}
              draft={persisted.reportDraft}
              onChangeDraft={(next) =>
                setPersisted((prev) => ({ ...prev, reportDraft: next }))
              }
              onGenerateAutoDraft={generateAutoDraft}
              quizQuestions={REC_QUIZ_QUESTIONS}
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