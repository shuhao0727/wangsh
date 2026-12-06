import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
  Code2,
  FlaskConical,
  Gamepad2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  StepForward,
  Swords,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { showMessage } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { ConceptTipPopover } from "../../../../classroom/ClassroomGuidance";
import {
  LabLogCompareStrip,
  type LabCompareItem,
} from "../../../../classroom/LabLogCompareStrip";
import { LessonHeaderBar } from "../../../../classroom/LessonHeaderBar";
import { MathFormula, MathFormulaCard } from "../../../../classroom/MathFormula";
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
  DecisionTreeDiagramSvg,
  DepthOverfitCurveSvg,
  EnsembleComparisonStrip,
  MelonBoundarySvg,
} from "./DecisionTreeCanvas";
import {
  buildWatermelonDataset,
  computeDepthSweep,
  DECISION_TREE_QUIZ_QUESTIONS,
  evaluateClassifier,
  evaluateManualSplit,
  findBestRootSplit,
  MELON_PK_ROUNDS,
  trainDecisionTree,
  trainGradientBoosting,
  trainRandomForest,
  WATERMELON_PRESET_META,
  type DecisionTreeLabLog,
  type MelonFeatureKey,
  type WatermelonPresetKey,
  type WatermelonSample,
} from "./decisionTreeEngine";

interface DecisionTreeLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

const STORAGE_KEY = "wangsh_ml_tree_classroom_v1";

interface PersistedTreeState {
  pkPlayed: boolean;
  pkHumanCorrect: number;
  pkAiCorrect: number;
  exploreGuess: string;
  pruningWon: boolean;
  ensembleWon: boolean;
  labLogs: DecisionTreeLabLog[];
  bestTestAcc?: number;
  bestSummary?: string;
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const DEFAULT_STATE: PersistedTreeState = {
  pkPlayed: false,
  pkHumanCorrect: 0,
  pkAiCorrect: 0,
  exploreGuess: "",
  pruningWon: false,
  ensembleWon: false,
  labLogs: [],
  passedPythonLevels: [],
  reportDraft: { groupName: "", members: "", section1: "", section2: "", section3: "" },
  quizAnswers: {},
};

function loadState(): PersistedTreeState {
  const parsed = readStorageJson<Partial<PersistedTreeState> | null>(STORAGE_KEY, null);
  if (!parsed || typeof parsed !== "object") return DEFAULT_STATE;
  return {
    ...DEFAULT_STATE,
    ...parsed,
    labLogs: Array.isArray(parsed.labLogs) ? parsed.labLogs : [],
    passedPythonLevels: Array.isArray(parsed.passedPythonLevels) ? parsed.passedPythonLevels : [],
    reportDraft: { ...DEFAULT_STATE.reportDraft, ...(parsed.reportDraft ?? {}) },
    quizAnswers: parsed.quizAnswers ?? {},
  };
}

const CORE_QUESTION =
  "单棵决策树越深越容易死背噪点，把许多棵「各有短板」的树组队成森林或接力提升，为什么反倒能提高泛化能力？";

const PY_LEVELS: PythonChallengeLevel[] = [
  {
    level: 1,
    title: "手写基尼不纯度 calc_gini",
    goal: "补全 calc_gini(pos, neg)，量化一个瓜篮里好瓜和次瓜混杂的程度（全纯为 0，对半为 0.5）。",
    targetHint:
      "基尼不纯度衡量「随机抽两颗瓜不是同一类」的概率：已算好两类占比 p 和 q，用 1 减去两类各自占比的平方和。",
    blankCode: `def calc_gini(pos, neg):
    total = pos + neg
    if total == 0:
        return 0.0
    p = pos / total
    q = neg / total
    return ___
`,
    solutionCode: `def calc_gini(pos, neg):
    total = pos + neg
    if total == 0:
        return 0.0
    p = pos / total
    q = neg / total
    return 1.0 - p * p - q * q
`,
    buildHarness: (userCode) => `${userCode}

g_pure = calc_gini(10, 0)
g_half = calc_gini(5, 5)
g_mix = calc_gini(8, 2)
print(f"全纯={g_pure:.4f} | 对半={g_half:.4f} | 八比二={g_mix:.4f}")
if abs(g_pure) < 1e-6 and abs(g_half - 0.5) < 1e-6 and abs(g_mix - 0.32) < 1e-4:
    print("通关！你掌握了决策树挑选「最纯那一刀」的核心标尺。")
    print("__PASS_LEVEL__")
else:
    print("结果尚未匹配：请对照基尼定义（1 减去两类占比的平方和），检查全纯与对半混杂时的返回值。")
`,
  },
  {
    level: 2,
    title: "实现随机森林多数表决",
    goal: "补全 forest_vote(tree_preds)，统计多棵树的预测投票（1=好瓜，0=次瓜）并返回集体裁决。",
    targetHint:
      "比较赞成票 sweet_votes 与总树数 len(tree_preds) 的一半：达到或超过半数时判为好瓜（1），否则判为次瓜（0）。",
    blankCode: `def forest_vote(tree_preds):
    # 任务：tree_preds 为每棵树的预测列表，如 [1, 0, 1, 1, 0]
    sweet_votes = sum(1 for p in tree_preds if p == 1)
    return ___
`,
    solutionCode: `def forest_vote(tree_preds):
    sweet_votes = sum(1 for p in tree_preds if p == 1)
    return 1 if sweet_votes * 2 >= len(tree_preds) else 0
`,
    buildHarness: (userCode) => `${userCode}

v1 = forest_vote([1, 0, 1, 1, 0])
v2 = forest_vote([0, 0, 1, 0, 1])
print(f"5 棵树投票测试：[1,0,1,1,0]->{v1}（期望1） | [0,0,1,0,1]->{v2}（期望0）")
if v1 == 1 and v2 == 0:
    print("通关！少数服从多数让几棵偏执树的错误被自动平均掉。")
    print("__PASS_LEVEL__")
else:
    print("投票结果尚未匹配：检查好瓜票数达到或超过总树数半数时的条件判断。")
`,
  },
  {
    level: 3,
    title: "剪枝防过拟合：拯救含噪瓜园",
    goal: "初始 MAX_DEPTH=8, MIN_LEAF=1 死背了噪点瓜。把参数调回合理区间使测试准确率 ≥ 88% 且过拟合落差 ≤ 10%。",
    targetHint:
      "观察输出里的训练率与测试率落差：适当限制最大深度避免无限细切，同时提高叶子最小样本数，让单颗噪点瓜无法独立成叶。",
    blankCode: `# 原始参数允许无限深分裂，会把噪点瓜背成孤岛：
MAX_DEPTH = 8
MIN_LEAF = 1
`,
    solutionCode: `MAX_DEPTH = 3
MIN_LEAF = 4
`,
    buildHarness: (userCode) => `${userCode}

import random
rng = random.Random(202605)
train = []
for _ in range(54):
    d = rng.randint(12, 92)
    k = rng.randint(12, 92)
    y = 1 if (d >= 46 and k >= 46 and d + k >= 104) else 0
    train.append((d, k, y))
# 6 颗噪点瓜
train += [(24, 34, 1), (34, 64, 1), (66, 26, 1), (78, 72, 0), (64, 82, 0), (84, 58, 0)]
test = [(22,32,0),(25,36,0),(33,62,0),(36,66,0),(64,24,0),(68,28,0),(76,70,1),(80,74,1),(62,80,1),(66,84,1),(82,56,1),(86,60,1),(54,58,1),(60,62,1),(20,26,0),(40,42,0),(74,86,1),(88,78,1)]

def gini(rows):
    if not rows: return 0.0
    p = sum(r[2] for r in rows) / len(rows)
    return 1.0 - p*p - (1-p)*(1-p)

def fit(rows, depth):
    pos = sum(r[2] for r in rows)
    pred = 1 if pos * 2 >= len(rows) else 0
    if depth >= MAX_DEPTH or pos == 0 or pos == len(rows) or len(rows) < MIN_LEAF * 2:
        return ("leaf", pred)
    best = (0.0, None, None, None, None)
    parent_g = gini(rows)
    for fi in (0, 1):
        vals = sorted({r[fi] for r in rows})
        for i in range(len(vals) - 1):
            th = (vals[i] + vals[i+1]) / 2
            l = [r for r in rows if r[fi] <= th]
            r = [r for r in rows if r[fi] > th]
            if len(l) < MIN_LEAF or len(r) < MIN_LEAF: continue
            gain = parent_g - (len(l)/len(rows)*gini(l) + len(r)/len(rows)*gini(r))
            if gain > best[0]:
                best = (gain, fi, th, l, r)
    if best[1] is None:
        return ("leaf", pred)
    return ("node", best[1], best[2], fit(best[3], depth+1), fit(best[4], depth+1))

def pred_one(node, d, k):
    if node[0] == "leaf": return node[1]
    v = d if node[1] == 0 else k
    return pred_one(node[3] if v <= node[2] else node[4], d, k)

tree = fit(train, 0)
tr_acc = sum(1 for d,k,y in train if pred_one(tree,d,k)==y) / len(train) * 100
te_acc = sum(1 for d,k,y in test if pred_one(tree,d,k)==y) / len(test) * 100
gap = tr_acc - te_acc
print(f"MAX_DEPTH={MAX_DEPTH}, MIN_LEAF={MIN_LEAF} -> 训练 {tr_acc:.1f}% | 测试 {te_acc:.1f}% | 落差 {gap:+.1f}%")
if te_acc >= 88.0 and gap <= 10.0:
    print("通关！剪枝成功拦住了噪点孤岛，测试泛化率高歌猛进。")
    print("__PASS_LEVEL__")
else:
    print("尚未达标：请对照训练/测试率与落差，思考当前深度是否切得过细或过浅，以及叶子下限是否拦住了单颗噪点。")
`,
  },
];
import { readStorageJson, writeStorageJson } from "@/utils/safeStorage";

const SANDBOX_TEMPLATES: PythonSandboxTemplate[] = [
  {
    id: "best-gini",
    label: "搜索最优 Gini 第一刀",
    code: `# 遍历当前步骤②瓜摊的密度与清脆度阈值，找出 Gini 降幅最大的一刀
def gini(rows):
    if not rows: return 0.0
    p = sum(y for _, _, y in rows) / len(rows)
    return 1.0 - p * p - (1 - p) * (1 - p)

parent_g = gini(MELON_TRAIN)
best = (0.0, "", 0.0)
for name, idx in [("密度", 0), ("清脆度", 1)]:
    vals = sorted({r[idx] for r in MELON_TRAIN})
    for i in range(len(vals) - 1):
        th = (vals[i] + vals[i+1]) / 2
        l = [r for r in MELON_TRAIN if r[idx] <= th]
        r = [r for r in MELON_TRAIN if r[idx] > th]
        wg = (len(l)/len(MELON_TRAIN))*gini(l) + (len(r)/len(MELON_TRAIN))*gini(r)
        gain = parent_g - wg
        if gain > best[0]:
            best = (gain, name, th)

print(f"训练瓜总数：{len(MELON_TRAIN)}，母篮 Gini={parent_g:.4f}")
print(f"全局最优第一刀：{best[1]} <= {best[2]}（基尼增益 +{best[0]:.4f}）")
`,
  },
  {
    id: "depth-scan",
    label: "深度 1~7 过拟合扫描",
    code: `# 在当前 MELON_TRAIN / MELON_TEST 上扫描不同深度的训练与测试准确率
def gini(rows):
    if not rows: return 0.0
    p = sum(y for _, _, y in rows) / len(rows)
    return 1.0 - p*p - (1-p)*(1-p)

def fit(rows, d, max_d):
    pos = sum(r[2] for r in rows)
    pred = 1 if pos * 2 >= len(rows) else 0
    if d >= max_d or pos == 0 or pos == len(rows) or len(rows) < 2:
        return ("L", pred)
    best = (0.0, None, 0.0, None, None)
    pg = gini(rows)
    for fi in (0, 1):
        for th in range(15, 90, 5):
            l = [r for r in rows if r[fi] <= th]
            r = [r for r in rows if r[fi] > th]
            if not l or not r: continue
            gain = pg - (len(l)/len(rows)*gini(l) + len(r)/len(rows)*gini(r))
            if gain > best[0]:
                best = (gain, fi, th, l, r)
    if best[1] is None: return ("L", pred)
    return ("N", best[1], best[2], fit(best[3], d+1, max_d), fit(best[4], d+1, max_d))

def pred_one(node, x, y):
    if node[0] == "L": return node[1]
    return pred_one(node[3] if (x if node[1]==0 else y) <= node[2] else node[4], x, y)

for max_d in [1, 2, 3, 5, 7]:
    tr = fit(MELON_TRAIN, 0, max_d)
    tr_acc = sum(1 for x,y,c in MELON_TRAIN if pred_one(tr,x,y)==c)/len(MELON_TRAIN)*100
    te_acc = sum(1 for x,y,c in MELON_TEST if pred_one(tr,x,y)==c)/len(MELON_TEST)*100
    print(f"depth={max_d} -> 训练={tr_acc:5.1f}% | 测试={te_acc:5.1f}% | 落差={tr_acc-te_acc:+5.1f}%")
`,
  },
  {
    id: "bagging-vote",
    label: "随机森林 Bagging 投票对比",
    code: `import random

# 用 Bootstrap 重抽样训练 15 棵随机树，对比单树平均分与森林投票分
def gini(rows):
    if not rows: return 0.0
    p = sum(y for _, _, y in rows) / len(rows)
    return 1.0 - p*p - (1-p)*(1-p)

def fit(rows, d, max_d, rng):
    pos = sum(r[2] for r in rows)
    pred = 1 if pos * 2 >= len(rows) else 0
    if d >= max_d or pos == 0 or pos == len(rows) or len(rows) < 6:
        return ("L", pred)
    best = (0.0, None, 0.0, None, None)
    pg = gini(rows)
    feats = [rng.choice([0, 1])] if rng.random() < 0.4 else [0, 1]
    for fi in feats:
        for th in range(18, 88, 6):
            l = [r for r in rows if r[fi] <= th]
            r = [r for r in rows if r[fi] > th]
            if len(l) < 3 or len(r) < 3: continue
            gain = pg - (len(l)/len(rows)*gini(l) + len(r)/len(rows)*gini(r))
            if gain > best[0]:
                best = (gain, fi, th, l, r)
    if best[1] is None: return ("L", pred)
    return ("N", best[1], best[2], fit(best[3], d+1, max_d, rng), fit(best[4], d+1, max_d, rng))

def pred_one(node, x, y):
    if node[0] == "L": return node[1]
    return pred_one(node[3] if (x if node[1]==0 else y) <= node[2] else node[4], x, y)

rng = random.Random(2026)
trees = []
single_scores = []
for _ in range(15):
    boot = [rng.choice(MELON_TRAIN) for _ in range(len(MELON_TRAIN))]
    t = fit(boot, 0, 4, rng)
    trees.append(t)
    single_scores.append(sum(1 for x,y,c in MELON_TEST if pred_one(t,x,y)==c)/len(MELON_TEST)*100)

forest_hits = sum(
    1 for x,y,c in MELON_TEST
    if (1 if sum(pred_one(t,x,y) for t in trees)*2 >= len(trees) else 0) == c
)
print(f"15 棵单树平均测试率：{sum(single_scores)/len(single_scores):.1f}%")
print(f"随机森林集体投票测试率：{forest_hits/len(MELON_TEST)*100:.1f}%")
`,
  },
];

export const DecisionTreeLesson: React.FC<DecisionTreeLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const [persisted, setPersisted] = useState<PersistedTreeState>(() => loadState());

  // Step 1 PK
  const [pkIdx, setPkIdx] = useState(0);
  const [pkHistory, setPkHistory] = useState<
    {
      id: string;
      name: string;
      actual: 0 | 1;
      human: 0 | 1;
      ai: 0 | 1;
      explain: string;
    }[]
  >([]);

  // Step 2 Explore
  const [explorePreset, setExplorePreset] = useState<WatermelonPresetKey>("noisy_orchard");
  const [exploreSamples, setExploreSamples] = useState<WatermelonSample[]>(() =>
    buildWatermelonDataset("noisy_orchard"),
  );
  const [exploreMode, setExploreMode] = useState<"tree" | "forest">("tree");
  const [exploreDepth, setExploreDepth] = useState<number>(3);
  const [exploreLeaf, setExploreLeaf] = useState<number>(4);
  const [addActual, setAddActual] = useState<0 | 1>(1);
  const [hoveredMelon, setHoveredMelon] = useState<WatermelonSample | null>(null);

  // Step 3 Theory
  const [theorySlide, setTheorySlide] = useState<0 | 1 | 2 | 3>(0);
  const [manualFeature, setManualFeature] = useState<MelonFeatureKey>("density");
  const [manualThreshold, setManualThreshold] = useState<number>(42);
  const [theoryDepth, setTheoryDepth] = useState<number>(8);
  const [theoryLeaf, setTheoryLeaf] = useState<number>(1);
  const [theoryNTrees, setTheoryNTrees] = useState<number>(15);
  const [theoryBoostRound, setTheoryBoostRound] = useState<number>(1);
  const [theoryBoostPlaying, setTheoryBoostPlaying] = useState<boolean>(false);

  // Step 4 Experiment
  const [expTab, setExpTab] = useState<"game" | "lab" | "python">("game");
  const [gameLevel, setGameLevel] = useState<1 | 2>(1);
  const [g1Depth, setG1Depth] = useState<number>(8);
  const [g1Leaf, setG1Leaf] = useState<number>(1);
  const [g2Type, setG2Type] = useState<"forest" | "gbdt">("forest");
  const [g2Count, setG2Count] = useState<number>(15);

  // Lab
  const [labPreset, setLabPreset] = useState<WatermelonPresetKey>("noisy_orchard");
  const [labModelType, setLabModelType] = useState<"tree" | "forest" | "gbdt">("tree");
  const [labDepth, setLabDepth] = useState<number>(3);
  const [labLeaf, setLabLeaf] = useState<number>(4);
  const [labNTrees, setLabNTrees] = useState<number>(15);
  const [labBoostRounds, setLabBoostRounds] = useState<number>(10);
  const [labBoostDepth, setLabBoostDepth] = useState<number>(1);

  useEffect(() => {
    setStep(initialStep);
  }, [initialStep]);

  useEffect(() => {
    writeStorageJson(STORAGE_KEY, persisted);
  }, [persisted]);

  const handleSelectStep = (next: LessonStepKey, subTab?: string) => {
    if (
      next === "experiment" &&
      (subTab === "game" || subTab === "lab" || subTab === "python")
    ) {
      setExpTab(subTab);
    }
    setStep(next);
    onChangeStepUrl?.(next);
  };

  // Base noisy orchard models for Intro & Theory & Games
  const baseOrchard = useMemo(() => buildWatermelonDataset("noisy_orchard"), []);
  const baseTrainOnly = useMemo(
    () => baseOrchard.filter((s) => s.split === "train"),
    [baseOrchard],
  );
  const baseShallow = useMemo(
    () => trainDecisionTree(baseOrchard, { maxDepth: 1, minSamplesLeaf: 1 }),
    [baseOrchard],
  );
  const basePruned = useMemo(
    () => trainDecisionTree(baseOrchard, { maxDepth: 3, minSamplesLeaf: 4 }),
    [baseOrchard],
  );
  const baseDeep = useMemo(
    () => trainDecisionTree(baseOrchard, { maxDepth: 8, minSamplesLeaf: 1 }),
    [baseOrchard],
  );
  const baseForest = useMemo(
    () => trainRandomForest(baseOrchard, { nTrees: 15, maxDepth: 4, minSamplesLeaf: 3 }),
    [baseOrchard],
  );
  const baseGbdt = useMemo(
    () => trainGradientBoosting(baseOrchard, { nRounds: 10, learningRate: 0.45, maxDepth: 1 }),
    [baseOrchard],
  );

  const shallowEval = useMemo(
    () => evaluateClassifier(baseOrchard, baseShallow.predictProb),
    [baseOrchard, baseShallow],
  );
  const prunedEval = useMemo(
    () => evaluateClassifier(baseOrchard, basePruned.predictProb),
    [baseOrchard, basePruned],
  );
  const deepEval = useMemo(
    () => evaluateClassifier(baseOrchard, baseDeep.predictProb),
    [baseOrchard, baseDeep],
  );

  // Step 2 Explore computations
  const exploreTree = useMemo(
    () => trainDecisionTree(exploreSamples, { maxDepth: exploreDepth, minSamplesLeaf: exploreLeaf }),
    [exploreSamples, exploreDepth, exploreLeaf],
  );
  const exploreForest = useMemo(
    () => trainRandomForest(exploreSamples, { nTrees: 15, maxDepth: 4, minSamplesLeaf: 3 }),
    [exploreSamples],
  );
  const exploreEval = useMemo(
    () =>
      evaluateClassifier(
        exploreSamples,
        exploreMode === "tree" ? exploreTree.predictProb : exploreForest.predictProb,
      ),
    [exploreSamples, exploreMode, exploreTree, exploreForest],
  );
  const exploreSplitLines = useMemo(
    () => (exploreMode === "tree" ? exploreTree.collectSplitLines() : undefined),
    [exploreMode, exploreTree],
  );
  const highlightedPath = useMemo(
    () =>
      exploreMode === "tree" && hoveredMelon
        ? exploreTree.tracePath(hoveredMelon.density, hoveredMelon.knockSound)
        : [],
    [exploreMode, hoveredMelon, exploreTree],
  );
  const exploreBaggingTarget = useMemo(() => {
    if (hoveredMelon) return hoveredMelon;
    return exploreSamples.find((s) => s.split === "test") ?? exploreSamples[0];
  }, [hoveredMelon, exploreSamples]);

  // Step 3 Theory computations
  const manualSplitEval = useMemo(
    () => evaluateManualSplit(baseTrainOnly, manualFeature, manualThreshold),
    [baseTrainOnly, manualFeature, manualThreshold],
  );
  const bestRootSplit = useMemo(() => findBestRootSplit(baseTrainOnly), [baseTrainOnly]);

  const theoryDepthSweep = useMemo(
    () => computeDepthSweep(baseOrchard, theoryLeaf),
    [baseOrchard, theoryLeaf],
  );
  const theoryTree = useMemo(
    () => trainDecisionTree(baseOrchard, { maxDepth: theoryDepth, minSamplesLeaf: theoryLeaf }),
    [baseOrchard, theoryDepth, theoryLeaf],
  );
  const theoryTreeEval = useMemo(
    () => evaluateClassifier(baseOrchard, theoryTree.predictProb),
    [baseOrchard, theoryTree],
  );

  const theoryForest = useMemo(
    () => trainRandomForest(baseOrchard, { nTrees: theoryNTrees, maxDepth: 4, minSamplesLeaf: 3 }),
    [baseOrchard, theoryNTrees],
  );
  const theoryProbeMelon = useMemo(
    () => baseOrchard.find((s) => s.split === "test" && s.density >= 60 && s.knockSound >= 60) ?? baseOrchard[0],
    [baseOrchard],
  );

  useEffect(() => {
    if (!theoryBoostPlaying) return;
    const timer = window.setInterval(() => {
      setTheoryBoostRound((prev) => {
        if (prev >= baseGbdt.rounds.length) {
          setTheoryBoostPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 450);
    return () => window.clearInterval(timer);
  }, [theoryBoostPlaying, baseGbdt.rounds.length]);

  const activeBoostSnap = baseGbdt.rounds[Math.min(theoryBoostRound - 1, baseGbdt.rounds.length - 1)];
  const theoryBoostPredict = useMemo(
    () => (d: number, k: number) => baseGbdt.predictProbAtRound(theoryBoostRound, d, k),
    [baseGbdt, theoryBoostRound],
  );

  // Step 4 Games
  const g1Tree = useMemo(
    () => trainDecisionTree(baseOrchard, { maxDepth: g1Depth, minSamplesLeaf: g1Leaf }),
    [baseOrchard, g1Depth, g1Leaf],
  );
  const g1Eval = useMemo(
    () => evaluateClassifier(baseOrchard, g1Tree.predictProb),
    [baseOrchard, g1Tree],
  );

  const g2Forest = useMemo(
    () => trainRandomForest(baseOrchard, { nTrees: g2Count, maxDepth: 4, minSamplesLeaf: 3 }),
    [baseOrchard, g2Count],
  );
  const g2Gbdt = useMemo(
    () => trainGradientBoosting(baseOrchard, { nRounds: Math.min(20, g2Count), learningRate: 0.45, maxDepth: 1 }),
    [baseOrchard, g2Count],
  );
  const g2Predict = g2Type === "forest" ? g2Forest.predictProb : g2Gbdt.predictProb;
  const g2Eval = useMemo(
    () => evaluateClassifier(baseOrchard, g2Predict),
    [baseOrchard, g2Predict],
  );

  // Step 4 Lab
  const labSamples = useMemo(() => buildWatermelonDataset(labPreset), [labPreset]);
  const labTree = useMemo(
    () => trainDecisionTree(labSamples, { maxDepth: labDepth, minSamplesLeaf: labLeaf }),
    [labSamples, labDepth, labLeaf],
  );
  const labForest = useMemo(
    () => trainRandomForest(labSamples, { nTrees: labNTrees, maxDepth: 4, minSamplesLeaf: 3 }),
    [labSamples, labNTrees],
  );
  const labGbdt = useMemo(
    () => trainGradientBoosting(labSamples, { nRounds: labBoostRounds, learningRate: 0.45, maxDepth: labBoostDepth }),
    [labSamples, labBoostRounds, labBoostDepth],
  );
  const labPredict =
    labModelType === "tree"
      ? labTree.predictProb
      : labModelType === "forest"
        ? labForest.predictProb
        : labGbdt.predictProb;
  const labEval = useMemo(
    () => evaluateClassifier(labSamples, labPredict),
    [labSamples, labPredict],
  );
  const labCurvePoints = useMemo(() => {
    if (labModelType === "gbdt") {
      return labGbdt.rounds.map((r) => ({
        x: r.round,
        trainAcc: r.trainAcc,
        testAcc: r.testAcc,
      }));
    }
    return computeDepthSweep(labSamples, labLeaf).map((p) => ({
      x: p.depth,
      trainAcc: p.trainAcc,
      testAcc: p.testAcc,
    }));
  }, [labModelType, labGbdt.rounds, labSamples, labLeaf]);

  // Handlers
  const handlePkChoice = (choice: 0 | 1) => {
    const round = MELON_PK_ROUNDS[pkIdx];
    if (!round) return;
    const aiPred: 0 | 1 = basePruned.predictProb(round.density, round.knockSound) >= 0.5 ? 1 : 0;
    const next = [
      ...pkHistory,
      {
        id: round.id,
        name: round.name,
        actual: round.actual,
        human: choice,
        ai: aiPred,
        explain: round.detail,
      },
    ];
    setPkHistory(next);
    if (pkIdx + 1 < MELON_PK_ROUNDS.length) {
      setPkIdx(pkIdx + 1);
    } else {
      const humanCorrect = next.filter((r) => r.human === r.actual).length;
      const aiCorrect = next.filter((r) => r.ai === r.actual).length;
      setPersisted((prev) => ({
        ...prev,
        pkPlayed: true,
        pkHumanCorrect: humanCorrect,
        pkAiCorrect: aiCorrect,
      }));
    }
  };

  const handleSwitchExplorePreset = (preset: WatermelonPresetKey) => {
    setExplorePreset(preset);
    setExploreSamples(buildWatermelonDataset(preset));
    setHoveredMelon(null);
  };

  const handleAddMelon = (density: number, knockSound: number, actual: 0 | 1) => {
    const id = `usr-${Date.now()}-${Math.round(Math.random() * 1000)}`;
    setExploreSamples((prev) => [
      ...prev,
      {
        id,
        name: actual === 1 ? `自加甜瓜#${prev.length + 1}` : `自加次瓜#${prev.length + 1}`,
        density,
        knockSound,
        actual,
        split: "train",
        note: "课堂手点新增西瓜",
      },
    ]);
  };

  const handleRemoveMelon = (id: string) => {
    if (!id.startsWith("usr-")) {
      showMessage.info("内置瓜摊样本保留对照，可点击自己新增的瓜移除。");
      return;
    }
    setExploreSamples((prev) => prev.filter((s) => s.id !== id));
  };

  const handleVerifyG1 = () => {
    if (g1Eval.testAcc >= 86 && g1Eval.overfitGap <= 10) {
      setPersisted((prev) => ({ ...prev, pruningWon: true }));
      showMessage.success(
        `剪枝拆弹成功！新瓜摊测试率达 ${g1Eval.testAcc}%，过拟合落差控制到 ${g1Eval.overfitGap}%`,
      );
    } else {
      showMessage.warning(
        g1Eval.overfitGap > 10
          ? `当前训练率 ${g1Eval.trainAcc}%、测试率 ${g1Eval.testAcc}%，过拟合落差达 ${g1Eval.overfitGap}%（叶子数 ${g1Tree.leafCount} 片）。观察左图里的噪点小方块：是树劈得太深，还是叶子允许容纳的瓜数过少？`
          : `当前测试率 ${g1Eval.testAcc}%、训练率 ${g1Eval.trainAcc}%（叶子数 ${g1Tree.leafCount} 片），模型可能切分偏粗（欠拟合）。观察决策边界，怎样平衡深度与叶子门槛以兼顾拟合与泛化？`,
      );
    }
  };

  const handleVerifyG2 = () => {
    const gainOverDeep = g2Eval.testAcc - deepEval.testAcc;
    if (g2Eval.testAcc >= 88 && gainOverDeep >= 5) {
      setPersisted((prev) => ({ ...prev, ensembleWon: true }));
      showMessage.success(
        `集成逆转通关！测试率飙升至 ${g2Eval.testAcc}%，反超深树 +${gainOverDeep.toFixed(1)}%`,
      );
    } else {
      const modeLabel =
        g2Type === "forest" ? `随机森林（${g2Count} 棵树）` : `梯度提升（${g2Count} 轮接力）`;
      showMessage.warning(
        `当前 ${modeLabel} 测试率 ${g2Eval.testAcc}%（相对过拟合深树 ${gainOverDeep >= 0 ? "+" : ""}${gainOverDeep.toFixed(1)}%），尚未拉开明显泛化优势。想想看：弱学习器数量偏少时，个体偏差能否被充分抵消或修补？`,
      );
    }
  };

  const handleLogLab = () => {
    const label =
      labModelType === "tree"
        ? `单树 d=${labDepth}/leaf=${labLeaf}`
        : labModelType === "forest"
          ? `森林 ${labNTrees}树`
          : `GBDT ${labBoostRounds}轮(d=${labBoostDepth})`;
    const summary = `${WATERMELON_PRESET_META[labPreset].label.slice(0, 4)} · ${label}`;
    const entry: DecisionTreeLabLog = {
      id: `dt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      summary,
      modelType: labModelType,
      preset: labPreset,
      trainAcc: labEval.trainAcc,
      testAcc: labEval.testAcc,
      overfitGap: labEval.overfitGap,
    };
    setPersisted((prev) => {
      const nextLogs = [entry, ...prev.labLogs].slice(0, 12);
      const best = nextLogs.reduce((b, c) => (c.testAcc > b.testAcc ? c : b), nextLogs[0]);
      return {
        ...prev,
        labLogs: nextLogs,
        bestTestAcc: best.testAcc,
        bestSummary: best.summary,
      };
    });
    showMessage.success(`已记入对照台账（测试准确率 ${labEval.testAcc}%）`);
  };

  const buildSandboxScript = (userCode: string) => {
    const trainArr = exploreSamples
      .filter((s) => s.split === "train")
      .map((s) => [s.density, s.knockSound, s.actual]);
    const testArr = exploreSamples
      .filter((s) => s.split === "test")
      .map((s) => [s.density, s.knockSound, s.actual]);
    return `MELON_TRAIN = ${JSON.stringify(trainArr)}\nMELON_TEST = ${JSON.stringify(testArr)}\n\n${userCode}`;
  };

  const reportCards: ReportMetricCard[] = [
    {
      label: "情景引入 · 挑瓜 PK",
      value: persisted.pkPlayed ? `${persisted.pkHumanCorrect}/6 对` : "待热身",
      sub: persisted.pkPlayed
        ? `剪枝树答对 ${persisted.pkAiCorrect}/6 对`
        : "完成 6 颗瓜手感盲测挑战",
      highlight: persisted.pkPlayed,
      jumpLabel: "去挑瓜",
      jumpStep: "intro",
    },
    {
      label: "双关卡 · 剪枝与集成",
      value: `${persisted.pruningWon ? "剪枝防过拟合✓" : "剪枝待通关"} · ${persisted.ensembleWon ? "集成逆转✓" : "集成待通关"}`,
      sub: "治好深树死背噪点 + 森林/接力反超",
      highlight: persisted.pruningWon && persisted.ensembleWon,
      jumpLabel: "去闯关",
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "实验室最高测试率",
      value: persisted.bestTestAcc !== undefined ? `${persisted.bestTestAcc}%` : "暂无记录",
      sub: persisted.bestSummary || "去实验室对比单树/森林/GBDT",
      jumpLabel: "做实验",
      jumpStep: "experiment",
      jumpSubTab: "lab",
    },
    {
      label: "Python 编程接管",
      value: `${persisted.passedPythonLevels.length} / 3 关`,
      sub: "Gini 纯度 · 森林投票 · 剪枝防过拟合",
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
          { label: "新瓜摊测试率", value: log.testAcc, unit: "%", decimals: 1, higherBetter: true },
          { label: "训练摊准确率", value: log.trainAcc, unit: "%", decimals: 1 },
          { label: "过拟合落差", value: log.overfitGap, unit: "%", decimals: 1, higherBetter: false },
        ],
      })),
    [persisted.labLogs],
  );

  const generateAutoDraft = (): ClassroomReportDraft => {
    const pkData = persisted.pkPlayed
      ? `挑瓜盲测 PK：我们 ${persisted.pkHumanCorrect}/6 颗，剪枝树 ${persisted.pkAiCorrect}/6 颗`
      : "挑瓜盲测 PK：尚未完成";
    const bestLabData = persisted.bestSummary
      ? `实验室已记 ${persisted.labLogs.length} 组，最高测试率 ${persisted.bestTestAcc}%（${persisted.bestSummary}）`
      : `实验室已记 ${persisted.labLogs.length} 组实验`;
    const guessNote = persisted.exploreGuess.trim();
    return {
      groupName: persisted.reportDraft.groupName || "第 1 探究小组",
      members: persisted.reportDraft.members,
      section1: [
        `【实测数据】${pkData}；工作台（${WATERMELON_PRESET_META[explorePreset].label} · ${exploreMode === "tree" ? `单树 depth=${exploreDepth}, minLeaf=${exploreLeaf}` : "随机森林 15 棵树"}）：训练 ${exploreEval.trainAcc}%、测试 ${exploreEval.testAcc}%、过拟合落差 ${exploreEval.overfitGap}%（对照：depth=1 测 ${shallowEval.testAcc}%，depth=8 训 ${deepEval.trainAcc}% / 测 ${deepEval.testAcc}%）。`,
        `【我们的结论】：${guessNote || "（请结合上述数据，用 1～2 句话写出你们发现的规律）"}`,
      ].join("\n"),
      section2: [
        `【实测数据】双关卡状态：${persisted.pruningWon ? "剪枝防过拟合✓" : `关卡1当前 depth=${g1Depth}, leaf=${g1Leaf} → 测 ${g1Eval.testAcc}% / 差 ${g1Eval.overfitGap}%`} · ${persisted.ensembleWon ? "集成逆转✓" : `关卡2当前 ${g2Type === "forest" ? `森林 ${g2Count} 树` : `GBDT ${g2Count} 轮`} → 测 ${g2Eval.testAcc}%`}；随机森林 15 树单树均分 ${baseForest.avgSingleTreeTestAcc}% → 投票 ${baseForest.testAcc}%，GBDT 10 轮测试 ${baseGbdt.testAcc}%。`,
        "【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）",
      ].join("\n"),
      section3: [
        `【实测数据】Python 真代码通关 ${persisted.passedPythonLevels.length}/3 关；${bestLabData}。`,
        "【我们的结论】：（请结合上述数据与核心问题，用 1～2 句话写出你们对单树与集成模型选型的判断）",
      ].join("\n"),
    };
  };

  const currentPk = MELON_PK_ROUNDS[pkIdx];
  const pkDone = pkHistory.length >= MELON_PK_ROUNDS.length;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)]">
      <LessonHeaderBar
        step={step}
        onSelectStep={handleSelectStep}
        projectorMode={projectorMode}
        onToggleProjector={() => setProjectorMode((p) => !p)}
        coreQuestion={CORE_QUESTION}
        worksheet={buildMlLessonWorksheet("decision-tree-ensemble", {
          draft: persisted.reportDraft,
          cards: reportCards,
          passedPythonLevels: persisted.passedPythonLevels,
          quizQuestions: DECISION_TREE_QUIZ_QUESTIONS,
          quizAnswers: persisted.quizAnswers,
        })}
        rightSlot={
          <span className="hidden rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] md:inline-flex">
            第 5 课 · 决策树与集成
          </span>
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
        <div
          className={cn(
            "mx-auto w-full max-w-screen-2xl space-y-6 pb-8",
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
                  挑一颗好西瓜：人机盲测挑瓜 &amp; 单树为何翻车
                </h2>
                <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                  先在左侧凭瓜身密度与敲击清脆度盲测 6 颗瓜，再看右侧 5 种树模型在含噪新瓜摊的泛化表现差异。
                </p>
              </header>

              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ws-color-primary)]">
                      <Swords className="h-4 w-4" />
                      瓜摊手感盲测（第 {Math.min(pkIdx + 1, MELON_PK_ROUNDS.length)} /{" "}
                      {MELON_PK_ROUNDS.length} 颗）
                    </span>
                    {pkHistory.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPkIdx(0);
                          setPkHistory([]);
                        }}
                        className="inline-flex items-center gap-1 text-xs text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-primary)]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        重新挑战
                      </button>
                    )}
                  </div>

                  {!pkDone && currentPk ? (
                    <div className="space-y-4">
                      <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4">
                        <div className="flex items-center justify-between">
                          <h3 className="m-0 text-base font-bold text-[var(--ws-color-text)]">
                            {currentPk.name}
                          </h3>
                          <span className="font-mono text-xs text-[var(--ws-color-primary)] tabular-nums">
                            密度 {currentPk.density} · 清脆 {currentPk.knockSound}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-3 text-xs">
                          <div>
                            <div className="mb-1 text-[var(--ws-color-text-tertiary)]">
                              瓜身密度（越重越沉）
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-[var(--ws-color-border-secondary)]">
                              <div
                                className="h-full rounded-full bg-[var(--ws-color-primary)]"
                                style={{ width: `${currentPk.density}%` }}
                              />
                            </div>
                          </div>
                          <div>
                            <div className="mb-1 text-[var(--ws-color-text-tertiary)]">
                              敲击清脆度（越响越脆）
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-[var(--ws-color-border-secondary)]">
                              <div
                                className="h-full rounded-full bg-[var(--ws-color-indigo)]"
                                style={{ width: `${currentPk.knockSound}%` }}
                              />
                            </div>
                          </div>
                        </div>
                        <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                          现场手感：{currentPk.clue}
                        </p>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <Button
                          type="button"
                          onClick={() => handlePkChoice(1)}
                          className="h-10 text-xs font-semibold"
                        >
                          抱走！是熟透甜瓜（好瓜）
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => handlePkChoice(0)}
                          className="h-10 text-xs font-semibold"
                        >
                          放下！是生瓜/空心瓜（次瓜）
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-lg border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] p-4">
                      <div className="grid grid-cols-2 gap-3 text-center font-mono tabular-nums">
                        <div className="rounded bg-[var(--ws-color-surface)] p-3">
                          <div className="font-sans text-xs text-[var(--ws-color-text-tertiary)]">
                            你的挑瓜战绩
                          </div>
                          <div className="mt-1 text-2xl font-bold text-[var(--ws-color-text)]">
                            {persisted.pkHumanCorrect} / 6
                          </div>
                        </div>
                        <div className="rounded bg-[var(--ws-color-surface)] p-3">
                          <div className="font-sans text-xs text-[var(--ws-color-text-tertiary)]">
                            3 刀剪枝决策树
                          </div>
                          <div className="mt-1 text-2xl font-bold text-[var(--ws-color-primary)]">
                            {persisted.pkAiCorrect} / 6
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {pkHistory.length > 0 && (
                    <div className="space-y-1.5 border-t border-[var(--ws-color-border-secondary)] pt-3 text-xs">
                      {pkHistory.map((item) => (
                        <div
                          key={item.id}
                          className="space-y-0.5 rounded bg-[var(--ws-color-surface-2)] px-3 py-2"
                        >
                          <div className="flex items-center justify-between font-mono tabular-nums">
                            <span className="font-sans font-medium text-[var(--ws-color-text)]">
                              {item.name}（真实：{item.actual === 1 ? "好瓜" : "次瓜"}）
                            </span>
                            <span>
                              你：{item.human === item.actual ? "✓" : "✗"} · 树：
                              {item.ai === item.actual ? "✓" : "✗"}
                            </span>
                          </div>
                          <div className="text-[var(--ws-color-text-secondary)]">{item.explain}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 右侧：单树翻车 vs 森林接力对照 */}
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-5">
                  <div className="text-xs font-semibold text-[var(--ws-color-primary)]">
                    含噪瓜园实测对照（60 训 · 30 新摊测 · 含 6 颗噪点瓜）
                  </div>

                  <div className="space-y-2.5 text-xs">
                    {[
                      {
                        id: "shallow",
                        label: (
                          <>
                            1 刀浅树（<MathFormula tex={String.raw`d_{\max}=1`} /> 欠拟合）
                          </>
                        ),
                        train: shallowEval.trainAcc,
                        test: shallowEval.testAcc,
                        tone: "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
                      },
                      {
                        id: "deep",
                        label: (
                          <>
                            8 刀深树（<MathFormula tex={String.raw`d_{\max}=8`} /> 死背噪点过拟合）
                          </>
                        ),
                        train: deepEval.trainAcc,
                        test: deepEval.testAcc,
                        tone: "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)]",
                      },
                      {
                        id: "pruned",
                        label: (
                          <>
                            3 刀适中树（<MathFormula tex={String.raw`d_{\max}=3,\; n_{\min}=4`} /> 剪枝）
                          </>
                        ),
                        train: prunedEval.trainAcc,
                        test: prunedEval.testAcc,
                        tone: "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]",
                      },
                      {
                        id: "forest",
                        label: (
                          <>
                            随机森林 Bagging（<MathFormula tex={String.raw`T=15`} /> 棵树投票）
                          </>
                        ),
                        train: baseForest.trainAcc,
                        test: baseForest.testAcc,
                        tone: "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)]",
                      },
                      {
                        id: "gbdt",
                        label: (
                          <>
                            梯度提升 Boosting（<MathFormula tex={String.raw`M=10`} /> 轮残差接力）
                          </>
                        ),
                        train: baseGbdt.trainAcc,
                        test: baseGbdt.testAcc,
                        tone: "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)]",
                      },
                    ].map((row) => (
                      <div key={row.id} className={cn("rounded-lg border p-3", row.tone)}>
                        <div className="font-semibold text-[var(--ws-color-text)]">{row.label}</div>
                        <div className="mt-1 flex items-center justify-between font-mono tabular-nums text-[var(--ws-color-text-secondary)]">
                          <span>训练摊：{row.train}%</span>
                          <strong className="text-[var(--ws-color-text)]">
                            新瓜摊测试：{row.test}%
                          </strong>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={() => handleSelectStep("explore")}
                  className="h-10 gap-2 px-5 text-sm"
                >
                  <span>进入 ② 小组探究（亲手拉深度 & 悬停追路径）</span>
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
                    动态瓜园工作台：亲手加瓜切树，悬停西瓜实时追踪树路径
                  </h2>
                  <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                    先点右侧 4 档状态对比浅树、深树与森林边界，再悬停或点图加瓜追踪实时分裂路径。
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    handleSwitchExplorePreset(explorePreset);
                    setExploreMode("tree");
                    setExploreDepth(3);
                    setExploreLeaf(4);
                  }}
                  className="h-8 gap-1.5 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>恢复默认瓜摊</span>
                </Button>
              </header>

              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {(Object.keys(WATERMELON_PRESET_META) as WatermelonPresetKey[]).map((key) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => handleSwitchExplorePreset(key)}
                          className={cn(
                            "rounded-md border px-2.5 py-1 text-xs font-medium",
                            explorePreset === key
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {WATERMELON_PRESET_META[key].label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setAddActual(1)}
                        className={cn(
                          "rounded px-2 py-1 font-medium",
                          addActual === 1
                            ? "bg-[var(--ws-color-success-soft)] font-semibold text-[var(--ws-color-success)]"
                            : "text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        点图加好瓜(1)
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddActual(0)}
                        className={cn(
                          "rounded px-2 py-1 font-medium",
                          addActual === 0
                            ? "bg-[var(--ws-color-error-soft)] font-semibold text-[var(--ws-color-error)]"
                            : "text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        点图加次瓜(0)
                      </button>
                    </div>
                  </div>

                  <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                    {explorePreset === "noisy_orchard" && (
                      <>
                        好瓜规律：
                        <MathFormula
                          tex={String.raw`x_{\text{密度}} \ge 46,\; x_{\text{清脆}} \ge 46,\; x_{\text{密度}} + x_{\text{清脆}} \ge 104`}
                        />
                        ；训练摊含 6 颗噪点瓜，切换深树与森林看噪点孤岛与泛化变化。
                      </>
                    )}
                    {explorePreset === "clean_diagonal" && (
                      <>
                        无噪理想斜边界：
                        <MathFormula tex={String.raw`x_{\text{密度}} + x_{\text{清脆}} \ge 106`} />
                        ；观察轴对齐决策树如何用阶梯切线逼近斜向分界。
                      </>
                    )}
                    {explorePreset === "island_sweet" && (
                      <>
                        对角双甜岛（异或分布）：<MathFormula tex={String.raw`d_{\max}=1`} /> 浅树仅约{" "}
                        <MathFormula tex={String.raw`50\%`} />，拉深或切森林才能同时包抄两区。
                      </>
                    )}
                  </p>

                  <MelonBoundarySvg
                    samples={exploreSamples}
                    predictProb={
                      exploreMode === "tree" ? exploreTree.predictProb : exploreForest.predictProb
                    }
                    splitLines={exploreSplitLines}
                    interactive
                    addActual={addActual}
                    onAddSample={handleAddMelon}
                    onRemoveSample={handleRemoveMelon}
                    onHoverSample={setHoveredMelon}
                  />
                </div>

                <div className="space-y-4 lg:col-span-5">
                  <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                      一键切换 4 档典型对比状态：
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { label: "浅树欠拟合 (depth=1)", mode: "tree" as const, d: 1, leaf: 1 },
                        { label: "黄金适中树 (depth=3)", mode: "tree" as const, d: 3, leaf: 4 },
                        { label: "深树过拟合 (depth=8)", mode: "tree" as const, d: 8, leaf: 1 },
                        { label: "随机森林救场 (15 棵树)", mode: "forest" as const, d: 4, leaf: 3 },
                      ].map((p) => {
                        const active =
                          p.mode === "forest"
                            ? exploreMode === "forest"
                            : exploreMode === "tree" &&
                              exploreDepth === p.d &&
                              exploreLeaf === p.leaf;
                        return (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => {
                              setExploreMode(p.mode);
                              setExploreDepth(p.d);
                              setExploreLeaf(p.leaf);
                            }}
                            className={cn(
                              "rounded-lg border px-2.5 py-2 text-left text-xs font-medium",
                              active
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>

                    {exploreMode === "tree" && (
                      <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                        <label className="block space-y-1">
                          <div className="flex justify-between">
                            <span>
                              最大深度 <MathFormula tex={String.raw`d_{\max}`} />
                            </span>
                            <span className="font-mono font-bold tabular-nums">{exploreDepth}</span>
                          </div>
                          <input
                            type="range"
                            min="1"
                            max="8"
                            step="1"
                            value={exploreDepth}
                            onChange={(e) => setExploreDepth(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </label>
                        <label className="block space-y-1">
                          <div className="flex justify-between">
                            <span>
                              叶子最小瓜数 <MathFormula tex={String.raw`n_{\min}`} />
                            </span>
                            <span className="font-mono font-bold tabular-nums">{exploreLeaf}</span>
                          </div>
                          <input
                            type="range"
                            min="1"
                            max="10"
                            step="1"
                            value={exploreLeaf}
                            onChange={(e) => setExploreLeaf(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </label>
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">训练摊</div>
                        <div className="mt-0.5 text-base font-bold text-[var(--ws-color-text)]">
                          {exploreEval.trainAcc}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">新瓜摊测</div>
                        <div className="mt-0.5 text-base font-bold text-[var(--ws-color-primary)]">
                          {exploreEval.testAcc}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          过拟合差 <MathFormula tex={String.raw`\Delta_{\text{gap}}`} />
                        </div>
                        <div
                          className={cn(
                            "mt-0.5 text-base font-bold",
                            exploreEval.overfitGap > 10
                              ? "text-[var(--ws-color-error)]"
                              : "text-[var(--ws-color-success)]",
                          )}
                        >
                          {exploreEval.overfitGap > 0 ? `+${exploreEval.overfitGap}%` : `${exploreEval.overfitGap}%`}
                        </div>
                      </div>
                    </div>
                  </div>

                  {exploreMode === "tree" ? (
                    <DecisionTreeDiagramSvg
                      root={exploreTree.root}
                      highlightedNodeIds={highlightedPath}
                    />
                  ) : (
                    exploreBaggingTarget && (
                      <EnsembleComparisonStrip
                        mode="bagging"
                        votes={exploreForest.getVotes(
                          exploreBaggingTarget.density,
                          exploreBaggingTarget.knockSound,
                        )}
                        ensembleProb={exploreForest.predictProb(
                          exploreBaggingTarget.density,
                          exploreBaggingTarget.knockSound,
                        )}
                        avgSingleTestAcc={exploreForest.avgSingleTreeTestAcc}
                        forestTestAcc={exploreForest.testAcc}
                        targetName={exploreBaggingTarget.name}
                      />
                    )
                  )}

                  <label className="block space-y-1.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
                    <span className="font-semibold text-[var(--ws-color-text)]">
                      小组观察与猜想（深度拉大为何伤泛化？森林投票改变了什么？）：
                    </span>
                    <textarea
                      rows={2}
                      value={persisted.exploreGuess}
                      onChange={(e) =>
                        setPersisted((prev) => ({ ...prev, exploreGuess: e.target.value }))
                      }
                      placeholder="记录你们拉大深度、悬停追踪路径或切到随机森林后的观察……"
                      className="w-full rounded-md border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs focus:border-[var(--ws-color-primary)] focus:bg-[var(--ws-color-surface)] focus:outline-none"
                    />
                  </label>
                </div>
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
                  4 页互动图解：基尼切分 → 深度与剪枝 → 随机森林 → 残差接力
                </h2>
                <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                  逐页拖动滑块或单步接力，把每页核心公式直接对应到左侧分割线、树结构与概率边界变化。
                </p>
              </header>

              <div className="grid gap-2 sm:grid-cols-4">
                {[
                  "1. 选哪一刀最纯：基尼不纯度",
                  "2. 浅树欠拟合 vs 深树过拟合与剪枝",
                  "3. 随机森林 Bagging：臭皮匠投票",
                  "4. 梯度提升 Boosting：错题本残差接力",
                ].map((label, idx) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setTheorySlide(idx as 0 | 1 | 2 | 3)}
                    className={cn(
                      "rounded-lg border px-3 py-2.5 text-left text-xs font-medium",
                      theorySlide === idx
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Slide 0: 手动拉刀测 Gini */}
              {theorySlide === 0 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-4 lg:col-span-7">
                    <MelonBoundarySvg
                      samples={baseTrainOnly}
                      predictProb={(d, k) => {
                        const v = manualFeature === "density" ? d : k;
                        if (v <= manualThreshold) {
                          return (
                            manualSplitEval.leftPos /
                            Math.max(1, manualSplitEval.leftPos + manualSplitEval.leftNeg)
                          );
                        }
                        return (
                          manualSplitEval.rightPos /
                          Math.max(1, manualSplitEval.rightPos + manualSplitEval.rightNeg)
                        );
                      }}
                      manualSplit={{ feature: manualFeature, threshold: manualThreshold }}
                      title="手拉第一刀：让左右两个瓜篮越「纯」越好"
                    />

                    <div className="space-y-3">
                      <MathFormulaCard
                        label="核心公式 · 基尼不纯度与基尼增益（CART）"
                        tex={String.raw`\begin{aligned}
\text{Gini}(D) &= 1 - \sum_{k=1}^{K} p_k^2 \\
\text{Gain}_{\text{Gini}}(D, a) &= \text{Gini}(D) - \sum_{v \in \{L, R\}} \frac{|D_v|}{|D|}\,\text{Gini}(D_v)
\end{aligned}`}
                        plainExplain="Gini(D) 表示随机抽两颗瓜属于不同类的概率：全纯为 0，五五开最大为 0.5。CART 挑令基尼增益最大的那一刀。"
                        legend={[
                          { tex: String.raw`p_k`, meaning: "瓜篮中第 k 类样本占比（好瓜 p₁、次瓜 p₀）" },
                          { tex: String.raw`D_L,\, D_R`, meaning: "按特征 a 与阈值切分后的左篮、右篮子集合" },
                          { tex: String.raw`\text{Gain}_{\text{Gini}}(D, a)`, meaning: "切分前后的基尼不纯度降幅，越大越纯" },
                        ]}
                      />

                      <MathFormulaCard
                        label="对照公式 · 信息熵与信息增益（ID3 / C4.5）"
                        tex={String.raw`\begin{aligned}
H(D) &= -\sum_{k=1}^{K} p_k \log_2 p_k \\
\text{Gain}(D, a) &= H(D) - \sum_{v \in \{L, R\}} \frac{|D_v|}{|D|}\,H(D_v)
\end{aligned}`}
                        plainExplain="信息熵 H(D) 用比特数衡量混杂程度：全纯为 0 bit，五五开最大为 1 bit；信息增益衡量切这一刀消除了多少不确定度。"
                        legend={[
                          { tex: String.raw`H(D)`, meaning: "集合 D 的信息熵，越接近 0 越纯净" },
                          { tex: String.raw`p_k`, meaning: "第 k 类样本在集合 D 中的出现概率" },
                          { tex: String.raw`\text{Gain}(D, a)`, meaning: "切分前后的信息熵降幅（与基尼增益方向一致）" },
                        ]}
                      />
                    </div>
                  </div>
                  <div className="space-y-4 lg:col-span-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2.5 text-xs">
                      <span className="text-[var(--ws-color-text-secondary)]">
                        先选竖刀或横刀，再拖滑块找增益最大的一刀。
                      </span>
                      <ConceptTipPopover
                        label="信息熵 vs 基尼直觉"
                        title="信息熵与基尼不纯度怎么选？"
                        align="right"
                      >
                        <p className="m-0">
                          两者在全纯时均为 <MathFormula tex={String.raw`0`} />，五五开（
                          <MathFormula tex={String.raw`p=0.5`} />）时取极大值：
                          <MathFormula tex={String.raw`\text{Gini}=0.5`} />、
                          <MathFormula tex={String.raw`H=1\text{ bit}`} />。
                        </p>
                        <p className="m-0">
                          CART 用基尼不纯度省去了 <MathFormula tex={String.raw`\log_2`} />{" "}
                          对数运算、计算更快；连续特征二分时，两者挑出的最优切点通常高度一致。
                        </p>
                      </ConceptTipPopover>
                    </div>

                    <div className="flex gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setManualFeature("density")}
                        className={cn(
                          "flex-1 rounded-md border py-2 font-medium",
                          manualFeature === "density"
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        按瓜身密度切分（竖刀）
                      </button>
                      <button
                        type="button"
                        onClick={() => setManualFeature("knockSound")}
                        className={cn(
                          "flex-1 rounded-md border py-2 font-medium",
                          manualFeature === "knockSound"
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        按清脆度切分（横刀）
                      </button>
                    </div>

                    <label className="block space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span>
                          切分阈值（<MathFormula tex={String.raw`\le \theta`} /> 进左篮 /{" "}
                          <MathFormula tex={String.raw`> \theta`} /> 进右篮）
                        </span>
                        <span className="font-mono font-bold text-[var(--ws-color-warning)] tabular-nums">
                          {manualFeature === "density" ? "密度" : "清脆"}{" "}
                          <MathFormula tex={String.raw`\le ${manualThreshold}`} />
                        </span>
                      </div>
                      <input
                        type="range"
                        min="15"
                        max="85"
                        step="1"
                        value={manualThreshold}
                        onChange={(e) => setManualThreshold(Number(e.target.value))}
                        className="w-full accent-[var(--ws-color-warning)]"
                      />
                    </label>

                    <div className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          左篮（<MathFormula tex={String.raw`\le \theta`} />）
                        </div>
                        <div className="mt-1 font-bold text-[var(--ws-color-text)]">
                          好 {manualSplitEval.leftPos} / 次 {manualSplitEval.leftNeg}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          右篮（<MathFormula tex={String.raw`> \theta`} />）
                        </div>
                        <div className="mt-1 font-bold text-[var(--ws-color-text)]">
                          好 {manualSplitEval.rightPos} / 次 {manualSplitEval.rightNeg}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5 rounded-lg bg-[var(--ws-color-surface-2)] p-3.5 font-mono text-xs tabular-nums">
                      <div className="flex justify-between">
                        <span className="font-sans text-[var(--ws-color-text-secondary)]">
                          切分前母篮 <MathFormula tex={String.raw`\text{Gini}(D)`} />
                        </span>
                        <strong>{manualSplitEval.parentGini}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="font-sans text-[var(--ws-color-text-secondary)]">
                          加权子篮 <MathFormula tex={String.raw`\text{Gini}_{\text{split}}`} />（越低越纯）
                        </span>
                        <strong className="text-[var(--ws-color-primary)]">
                          {manualSplitEval.weightedGini}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="font-sans text-[var(--ws-color-text-secondary)]">
                          基尼增益 / 信息增益{" "}
                          <MathFormula tex={String.raw`\text{Gain}_{\text{Gini}} / \text{Gain}`} />
                        </span>
                        <strong className="text-[var(--ws-color-success)]">
                          +{manualSplitEval.giniGain} / +{manualSplitEval.infoGain}
                        </strong>
                      </div>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setManualFeature(bestRootSplit.feature);
                        setManualThreshold(Math.round(bestRootSplit.threshold));
                      }}
                      className="h-9 w-full text-xs"
                    >
                      一键跳至最优切点（
                      {bestRootSplit.feature === "density" ? "密度" : "清脆"} ≤{" "}
                      {bestRootSplit.threshold}，Gini 降 {bestRootSplit.giniGain}）
                    </Button>
                  </div>
                </div>
              )}

              {/* Slide 1: 深度与剪枝 */}
              {theorySlide === 1 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-4 lg:col-span-7">
                    <MelonBoundarySvg
                      samples={baseOrchard}
                      predictProb={theoryTree.predictProb}
                      splitLines={theoryTree.collectSplitLines()}
                      title={`当前单树边界（depth=${theoryDepth}, minLeaf=${theoryLeaf} · 叶子 ${theoryTree.leafCount} 片）`}
                    />
                    <DepthOverfitCurveSvg
                      points={theoryDepthSweep.map((p) => ({
                        x: p.depth,
                        trainAcc: p.trainAcc,
                        testAcc: p.testAcc,
                      }))}
                      currentX={theoryDepth}
                      xLabel="决策树最大深度 maxDepth"
                      onSelectX={setTheoryDepth}
                    />
                  </div>

                  <div className="space-y-4 lg:col-span-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2.5 text-xs">
                      <span className="text-[var(--ws-color-text-secondary)]">
                        切换「看过拟合」与「一键剪枝」，观察噪点孤岛和曲线变化。
                      </span>
                      <ConceptTipPopover
                        label="剪枝防过拟合速查"
                        title="预剪枝双阀门：为何能治好过拟合？"
                        align="right"
                      >
                        <p className="m-0">
                          <strong>欠拟合（过浅）</strong>：<MathFormula tex={String.raw`d_{\max}=1`} />{" "}
                          只切一刀，连主边界都画不出，训练与测试双低。
                        </p>
                        <p className="m-0">
                          <strong>过拟合（过深）</strong>：
                          <MathFormula tex={String.raw`d_{\max}=8,\; n_{\min}=1`} />{" "}
                          会为单颗标错噪点瓜切出专属小方块，训练虚高但测试暴跌。
                        </p>
                        <p className="m-0">
                          <strong>预剪枝双阀门</strong>：同时限制{" "}
                          <MathFormula tex={String.raw`d_{\max}`} /> 并提高{" "}
                          <MathFormula tex={String.raw`n_{\min}`} />，噪点孤岛即被抹平。
                        </p>
                      </ConceptTipPopover>
                    </div>

                    <MathFormulaCard
                      label="核心公式 · 预剪枝停止条件与过拟合落差"
                      tex={String.raw`\begin{aligned}
\text{停止：}\;& d \ge d_{\max} \;\;\text{或}\;\; |D_{\text{leaf}}| < n_{\min} \\
\Delta_{\text{gap}} &= \text{Acc}_{\text{train}} - \text{Acc}_{\text{test}}
\end{aligned}`}
                      plainExplain="在分裂前卡住最大深度与最小叶样本数，让树停止追逐孤立噪点；训练与测试准确率落差越小，泛化越稳。"
                      legend={[
                        { tex: String.raw`d_{\max}`, meaning: "最大允许深度，控制树分裂层数上限" },
                        { tex: String.raw`n_{\min}`, meaning: "叶节点最小瓜数，阻断单颗噪点独立成叶" },
                        { tex: String.raw`\Delta_{\text{gap}}`, meaning: "过拟合落差：训练准确率减去测试准确率" },
                      ]}
                    />

                    <label className="block space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span>
                          树最大深度 <MathFormula tex={String.raw`d_{\max}`} />
                        </span>
                        <span className="font-mono font-bold tabular-nums">{theoryDepth}</span>
                      </div>
                      <input
                        type="range"
                        min="1"
                        max="8"
                        step="1"
                        value={theoryDepth}
                        onChange={(e) => setTheoryDepth(Number(e.target.value))}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                    </label>

                    <label className="block space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span>
                          叶子最小瓜数 <MathFormula tex={String.raw`n_{\min}`} />
                        </span>
                        <span className="font-mono font-bold tabular-nums">{theoryLeaf}</span>
                      </div>
                      <input
                        type="range"
                        min="1"
                        max="10"
                        step="1"
                        value={theoryLeaf}
                        onChange={(e) => setTheoryLeaf(Number(e.target.value))}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                    </label>

                    <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">训练集</div>
                        <div className="mt-1 text-base font-bold">{theoryTreeEval.trainAcc}%</div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-primary-soft)] p-3">
                        <div className="font-sans text-[var(--ws-color-primary)]">新瓜摊测</div>
                        <div className="mt-1 text-base font-bold text-[var(--ws-color-primary)]">
                          {theoryTreeEval.testAcc}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          落差 <MathFormula tex={String.raw`\Delta_{\text{gap}}`} />
                        </div>
                        <div
                          className={cn(
                            "mt-1 text-base font-bold",
                            theoryTreeEval.overfitGap > 10
                              ? "text-[var(--ws-color-error)]"
                              : "text-[var(--ws-color-success)]",
                          )}
                        >
                          {theoryTreeEval.overfitGap > 0
                            ? `+${theoryTreeEval.overfitGap}%`
                            : `${theoryTreeEval.overfitGap}%`}
                        </div>
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setTheoryDepth(8);
                          setTheoryLeaf(1);
                        }}
                        className="h-8 flex-1 text-xs"
                      >
                        看过拟合 (d=8, leaf=1)
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          setTheoryDepth(3);
                          setTheoryLeaf(4);
                        }}
                        className="h-8 flex-1 text-xs"
                      >
                        一键剪枝 (d=3, leaf=4)
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {/* Slide 2: 随机森林 Bagging */}
              {theorySlide === 2 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-4 lg:col-span-7">
                    <MelonBoundarySvg
                      samples={baseOrchard}
                      predictProb={theoryForest.predictProb}
                      title={`随机森林边界平滑度（${theoryNTrees} 棵差异树平均投票）`}
                    />

                    <MathFormulaCard
                      label="核心公式 · 随机森林（Bagging）多数投票与方差缩减"
                      tex={String.raw`\begin{aligned}
\bar{f}(x) &= \frac{1}{T}\sum_{t=1}^{T} f_t(x), \qquad \hat{y}(x) = \mathbb{I}\!\left(\bar{f}(x) \ge 0.5\right) \\
\text{Var}\!\left(\bar{f}\right) &= \rho\,\sigma^2 + \frac{1 - \rho}{T}\,\sigma^2
\end{aligned}`}
                      plainExplain="T 棵用 Bootstrap 抽样与随机特征训出的差异树集体表决：树越多（T 越大）、彼此越不雷同（ρ 越小），整体方差越稳健。"
                      legend={[
                        { tex: String.raw`T`, meaning: "森林中并行训练的决策树棵数（nTrees）" },
                        { tex: String.raw`f_t(x)`, meaning: "第 t 棵树给出的好瓜预测概率，取均值后按 0.5 裁决" },
                        { tex: String.raw`\sigma^2`, meaning: "单棵决策树的预测方差" },
                        { tex: String.raw`\rho`, meaning: "不同树之间的相关系数（随机抽样与选特征用来压低 ρ）" },
                      ]}
                    />
                  </div>
                  <div className="space-y-4 lg:col-span-5">
                    <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2.5 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                      拖动棵数 <MathFormula tex={String.raw`T`} />，看 Bootstrap 差异树如何靠集体投票把单树均分（
                      <strong className="font-mono text-[var(--ws-color-text)] tabular-nums">
                        {theoryForest.avgSingleTreeTestAcc}%
                      </strong>
                      ）拉升并抹平噪点锯齿。
                    </p>

                    <label className="block space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span>
                          森林中树的棵数 <MathFormula tex={String.raw`T`} />
                        </span>
                        <span className="font-mono font-bold text-[var(--ws-color-primary)] tabular-nums">
                          {theoryNTrees} 棵树
                        </span>
                      </div>
                      <input
                        type="range"
                        min="1"
                        max="25"
                        step="1"
                        value={theoryNTrees}
                        onChange={(e) => setTheoryNTrees(Number(e.target.value))}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                    </label>

                    <EnsembleComparisonStrip
                      mode="bagging"
                      votes={theoryForest.getVotes(
                        theoryProbeMelon.density,
                        theoryProbeMelon.knockSound,
                      )}
                      ensembleProb={theoryForest.predictProb(
                        theoryProbeMelon.density,
                        theoryProbeMelon.knockSound,
                      )}
                      avgSingleTestAcc={theoryForest.avgSingleTreeTestAcc}
                      forestTestAcc={theoryForest.testAcc}
                      targetName={theoryProbeMelon.name}
                    />
                  </div>
                </div>
              )}

              {/* Slide 3: 梯度提升 Boosting */}
              {theorySlide === 3 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-4 lg:col-span-7">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--ws-color-text)]">
                        错题残差接力（橙色光环越大 = 上一轮猜得越偏，下一棵树重点修补）
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setTheoryBoostPlaying(false);
                            setTheoryBoostRound((r) => Math.min(baseGbdt.rounds.length, r + 1));
                          }}
                          className="h-8 gap-1 px-2.5 text-xs"
                        >
                          <StepForward className="h-3.5 w-3.5" />
                          <span>单步接力</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            if (theoryBoostRound >= baseGbdt.rounds.length) setTheoryBoostRound(1);
                            setTheoryBoostPlaying((p) => !p);
                          }}
                          className="h-8 gap-1 px-2.5 text-xs"
                        >
                          {theoryBoostPlaying ? (
                            <Pause className="h-3.5 w-3.5" />
                          ) : (
                            <Play className="h-3.5 w-3.5" />
                          )}
                          <span>{theoryBoostPlaying ? "暂停" : "自动接力"}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setTheoryBoostPlaying(false);
                            setTheoryBoostRound(1);
                          }}
                          className="h-8 px-2 text-xs"
                        >
                          重置
                        </Button>
                      </div>
                    </div>

                    <MelonBoundarySvg
                      samples={baseOrchard}
                      predictProb={theoryBoostPredict}
                      sampleResiduals={activeBoostSnap?.sampleResiduals}
                      title={`第 ${theoryBoostRound} 轮接力决策面（测试准确率 ${activeBoostSnap?.testAcc ?? 0}%）`}
                    />

                    <MathFormulaCard
                      label="核心公式 · 梯度提升（Boosting）残差迭代"
                      tex={String.raw`\begin{aligned}
r_i^{(m)} &= y_i - \sigma\!\left(F_{m-1}(x_i)\right) \\
F_m(x) &= F_{m-1}(x) + \eta\, h_m(x)
\end{aligned}`}
                      plainExplain="每轮先算上一轮猜错的残差，再用一棵浅弱树（树桩）专门拟合这些残差，乘学习率 η 累加到总得分上逐步纠偏。"
                      legend={[
                        { tex: String.raw`r_i^{(m)}`, meaning: "第 i 颗瓜在第 m 轮的残差（真值减当前预测概率）" },
                        { tex: String.raw`F_m(x)`, meaning: "前 m 轮累加后的总判别得分，经 Sigmoid σ 转为概率" },
                        { tex: String.raw`h_m(x)`, meaning: "第 m 轮专门修补错题残差的浅弱决策树" },
                        { tex: String.raw`\eta`, meaning: "学习率（步长），控制每棵弱树的修正幅度" },
                      ]}
                    />
                  </div>

                  <div className="space-y-4 lg:col-span-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2.5 text-xs">
                      <span className="text-[var(--ws-color-text-secondary)]">
                        点击「单步接力」或下方轮次，观察橙色残差逐轮缩小。
                      </span>
                      <ConceptTipPopover
                        label="Bagging vs Boosting 区别"
                        title="随机森林与梯度提升核心对比"
                        align="right"
                      >
                        <p className="m-0">
                          <strong>随机森林（Bagging · 并行降方差）</strong>：多棵树各自 Bootstrap 抽样并行训练、平等投票，核心压低{" "}
                          <MathFormula tex={String.raw`\text{Var}(\bar{f})`} />，抗噪稳健。
                        </p>
                        <p className="m-0">
                          <strong>梯度提升（Boosting · 串行降偏差）</strong>：弱树桩按顺序接力拟合残差{" "}
                          <MathFormula tex={String.raw`r_i^{(m)} = y_i - p_i^{(m-1)}`} />，以步长{" "}
                          <MathFormula tex={String.raw`\eta`} /> 逐步纠偏；上限高但轮数过大也需防过拟合。
                        </p>
                      </ConceptTipPopover>
                    </div>

                    <EnsembleComparisonStrip
                      mode="boosting"
                      rounds={baseGbdt.rounds}
                      activeRound={theoryBoostRound}
                      onSelectRound={(r) => {
                        setTheoryBoostPlaying(false);
                        setTheoryBoostRound(r);
                      }}
                    />

                    <div className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-warning-soft)] p-3">
                        <div className="font-sans text-[var(--ws-color-warning)]">
                          平均残差 <MathFormula tex={String.raw`|y - p|`} />
                        </div>
                        <div className="mt-1 text-lg font-bold text-[var(--ws-color-text)]">
                          {activeBoostSnap?.avgAbsResidual ?? 0}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-primary-soft)] p-3">
                        <div className="font-sans text-[var(--ws-color-primary)]">新瓜摊测试率</div>
                        <div className="mt-1 text-lg font-bold text-[var(--ws-color-primary)]">
                          {activeBoostSnap?.testAcc ?? 0}%
                        </div>
                      </div>
                    </div>
                  </div>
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
                  <span>进入 ④ 试验探究（剪枝/集成挑战 + Python）</span>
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
                    剪枝与集成双关卡 · 瓜园对照实验室 · 浏览器 Python 接管
                  </h2>
                  <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                    先闯剪枝与集成双关卡，再去实验室记录多模型实测，最后用浏览器 Python 手写核心算法。
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <ConceptTipPopover
                    label="调参观察指南"
                    title="双关卡与对照实验室操作提示"
                    variant="tip"
                    align="right"
                  >
                    <p className="m-0">
                      <strong>1. 剪枝拆弹</strong>：调小最大深度{" "}
                      <MathFormula tex={String.raw`d_{\max}`} /> 并提高最小叶样本{" "}
                      <MathFormula tex={String.raw`n_{\min}`} />，抹平噪点孤岛，达成测试率{" "}
                      <MathFormula tex={String.raw`\ge 86\%`} /> 且{" "}
                      <MathFormula tex={String.raw`\Delta_{\text{gap}} \le 10\%`} />。
                    </p>
                    <p className="m-0">
                      <strong>2. 集成逆转</strong>：切换随机森林或梯度提升并增加{" "}
                      <MathFormula tex={String.raw`T`} /> 或 <MathFormula tex={String.raw`M`} />
                      ，观察边界如何平滑反超深树。
                    </p>
                    <p className="m-0">
                      <strong>3. 对照实验室</strong>：切换不同瓜园并记入至少 2 组台账，下方自动对比测试率与过拟合落差变化。
                    </p>
                  </ConceptTipPopover>

                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { key: "game" as const, icon: Gamepad2, label: "攻防破局双关卡" },
                      { key: "lab" as const, icon: FlaskConical, label: "单树 / 森林 / 接力实验室" },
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
                      关卡 1 · 剪枝拆弹（治好过拟合深树） {persisted.pruningWon ? "✓" : ""}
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
                      关卡 2 · 集成逆转（森林 / 接力冲刺高泛化） {persisted.ensembleWon ? "✓" : ""}
                    </button>
                  </div>

                  {gameLevel === 1 ? (
                    <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                      <div className="lg:col-span-7">
                        <MelonBoundarySvg
                          samples={baseOrchard}
                          predictProb={g1Tree.predictProb}
                          splitLines={g1Tree.collectSplitLines()}
                          title="关卡 1：通过限制深度与叶子样本数，治好过拟合深树"
                        />
                      </div>
                      <div className="space-y-4 lg:col-span-5">
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                          <strong>通关条件：</strong>剪枝使{" "}
                          <strong>
                            新瓜摊测试率 <MathFormula tex={String.raw`\ge 86\%`} />
                          </strong>{" "}
                          且{" "}
                          <strong>
                            过拟合落差 <MathFormula tex={String.raw`\Delta_{\text{gap}} \le 10\%`} />
                          </strong>
                          。
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-center font-mono text-xs tabular-nums">
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">训练摊</div>
                            <div className="mt-1 text-base font-bold">{g1Eval.trainAcc}%</div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">测试率</div>
                            <div className="mt-1 text-base font-bold text-[var(--ws-color-primary)]">
                              {g1Eval.testAcc}%
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                              落差 <MathFormula tex={String.raw`\Delta_{\text{gap}}`} />
                            </div>
                            <div className="mt-1 text-base font-bold text-[var(--ws-color-warning)]">
                              {g1Eval.overfitGap}%
                            </div>
                          </div>
                        </div>

                        <label className="block space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span>
                              最大深度 <MathFormula tex={String.raw`d_{\max}`} />
                            </span>
                            <span className="font-mono tabular-nums">{g1Depth}</span>
                          </div>
                          <input
                            type="range"
                            min="1"
                            max="8"
                            step="1"
                            value={g1Depth}
                            onChange={(e) => setG1Depth(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </label>

                        <label className="block space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span>
                              叶子最小瓜数 <MathFormula tex={String.raw`n_{\min}`} />
                            </span>
                            <span className="font-mono tabular-nums">{g1Leaf}</span>
                          </div>
                          <input
                            type="range"
                            min="1"
                            max="10"
                            step="1"
                            value={g1Leaf}
                            onChange={(e) => setG1Leaf(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </label>

                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setG1Depth(3);
                              setG1Leaf(4);
                            }}
                            className="h-9 text-xs"
                          >
                            设为参考剪枝 (depth=3, leaf=4)
                          </Button>
                          <Button
                            type="button"
                            onClick={handleVerifyG1}
                            className="h-9 flex-1 gap-1.5 text-xs"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>提交剪枝方案验枪</span>
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                      <div className="lg:col-span-7">
                        <MelonBoundarySvg
                          samples={baseOrchard}
                          predictProb={g2Predict}
                          title={`关卡 2：${g2Type === "forest" ? "随机森林 Bagging" : "梯度提升 Boosting"} 集体决策面`}
                        />
                      </div>
                      <div className="space-y-4 lg:col-span-5">
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                          <strong>通关条件：</strong>选择集成方法并调参达成{" "}
                          <strong>
                            新瓜摊测试率 <MathFormula tex={String.raw`\ge 88\%`} />
                          </strong>{" "}
                          且{" "}
                          <strong>
                            反超深树（{deepEval.testAcc}%）至少{" "}
                            <MathFormula tex={String.raw`+5\%`} />
                          </strong>
                          。
                        </div>

                        <div className="flex gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => setG2Type("forest")}
                            className={cn(
                              "flex-1 rounded-md border py-2 font-medium",
                              g2Type === "forest"
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            随机森林 Bagging
                          </button>
                          <button
                            type="button"
                            onClick={() => setG2Type("gbdt")}
                            className={cn(
                              "flex-1 rounded-md border py-2 font-medium",
                              g2Type === "gbdt"
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            梯度提升 Boosting
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs text-[var(--ws-color-text-secondary)]">
                          <span>{g2Type === "forest" ? "Bagging 平均投票" : "Boosting 残差接力"}</span>
                          <MathFormula
                            tex={
                              g2Type === "forest"
                                ? String.raw`\bar{f}(x) = \frac{1}{${g2Count}}\sum_{t=1}^{${g2Count}} f_t(x)`
                                : String.raw`F_m(x) = F_{m-1}(x) + \eta\, h_m(x)\;\;(M=${Math.min(20, g2Count)})`
                            }
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-3 text-center font-mono text-xs tabular-nums">
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">集成测试率</div>
                            <div className="mt-1 text-lg font-bold text-[var(--ws-color-primary)]">
                              {g2Eval.testAcc}%
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">反超深树</div>
                            <div className="mt-1 text-lg font-bold text-[var(--ws-color-success)]">
                              +{(g2Eval.testAcc - deepEval.testAcc).toFixed(1)}%
                            </div>
                          </div>
                        </div>

                        <label className="block space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span>
                              {g2Type === "forest" ? (
                                <>
                                  森林棵数 <MathFormula tex={String.raw`T`} />
                                </>
                              ) : (
                                <>
                                  接力轮数 <MathFormula tex={String.raw`M`} />
                                </>
                              )}
                            </span>
                            <span className="font-mono tabular-nums">{g2Count}</span>
                          </div>
                          <input
                            type="range"
                            min="1"
                            max="25"
                            step="1"
                            value={g2Count}
                            onChange={(e) => setG2Count(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </label>

                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setG2Type("forest");
                              setG2Count(15);
                            }}
                            className="h-9 text-xs"
                          >
                            设为参考集成方案
                          </Button>
                          <Button
                            type="button"
                            onClick={handleVerifyG2}
                            className="h-9 flex-1 gap-1.5 text-xs"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>提交集成方案验枪</span>
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {expTab === "lab" && (
                <div className="space-y-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                  <div className="grid gap-5 lg:grid-cols-12">
                    <div className="space-y-5 lg:col-span-7">
                      <MelonBoundarySvg
                        samples={labSamples}
                        predictProb={labPredict}
                        splitLines={labModelType === "tree" ? labTree.collectSplitLines() : undefined}
                        title="瓜园多模型实时对比舞台"
                      />
                      <DepthOverfitCurveSvg
                        points={labCurvePoints}
                        currentX={labModelType === "gbdt" ? labBoostRounds : labDepth}
                        xLabel={labModelType === "gbdt" ? "接力轮数 nRounds" : "最大深度 maxDepth"}
                      />
                    </div>

                    <div className="space-y-4 lg:col-span-5">
                      <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs text-[var(--ws-color-text-secondary)]">
                        选瓜园与模型并调参，点「记入挑瓜对照台账」自动对比测试率与{" "}
                        <MathFormula tex={String.raw`\Delta_{\text{gap}}`} /> 变化。
                      </p>

                      <div className="flex flex-wrap gap-1.5">
                        {(Object.keys(WATERMELON_PRESET_META) as WatermelonPresetKey[]).map((key) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setLabPreset(key)}
                            className={cn(
                              "rounded-md border px-2.5 py-1 text-xs font-medium",
                              labPreset === key
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            {WATERMELON_PRESET_META[key].label}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 text-xs">
                        {[
                          { key: "tree" as const, label: "单棵决策树" },
                          { key: "forest" as const, label: "随机森林" },
                          { key: "gbdt" as const, label: "梯度提升" },
                        ].map((m) => (
                          <button
                            key={m.key}
                            type="button"
                            onClick={() => setLabModelType(m.key)}
                            className={cn(
                              "rounded-md border py-1.5 font-medium",
                              labModelType === m.key
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>

                      <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] p-3.5 text-xs">
                        {labModelType === "tree" && (
                          <>
                            <label className="block space-y-1">
                              <div className="flex justify-between">
                                <span>
                                  最大深度 <MathFormula tex={String.raw`d_{\max}`} />
                                </span>
                                <span className="font-mono tabular-nums">{labDepth}</span>
                              </div>
                              <input
                                type="range"
                                min="1"
                                max="8"
                                step="1"
                                value={labDepth}
                                onChange={(e) => setLabDepth(Number(e.target.value))}
                                className="w-full accent-[var(--ws-color-primary)]"
                              />
                            </label>
                            <label className="block space-y-1">
                              <div className="flex justify-between">
                                <span>
                                  叶子最小瓜数 <MathFormula tex={String.raw`n_{\min}`} />
                                </span>
                                <span className="font-mono tabular-nums">{labLeaf}</span>
                              </div>
                              <input
                                type="range"
                                min="1"
                                max="10"
                                step="1"
                                value={labLeaf}
                                onChange={(e) => setLabLeaf(Number(e.target.value))}
                                className="w-full accent-[var(--ws-color-primary)]"
                              />
                            </label>
                          </>
                        )}
                        {labModelType === "forest" && (
                          <label className="block space-y-1">
                            <div className="flex justify-between">
                              <span>
                                森林树棵数 <MathFormula tex={String.raw`T`} />
                              </span>
                              <span className="font-mono tabular-nums">{labNTrees}</span>
                            </div>
                            <input
                              type="range"
                              min="1"
                              max="30"
                              step="1"
                              value={labNTrees}
                              onChange={(e) => setLabNTrees(Number(e.target.value))}
                              className="w-full accent-[var(--ws-color-primary)]"
                            />
                          </label>
                        )}
                        {labModelType === "gbdt" && (
                          <>
                            <label className="block space-y-1">
                              <div className="flex justify-between">
                                <span>
                                  接力轮数 <MathFormula tex={String.raw`M`} />
                                </span>
                                <span className="font-mono tabular-nums">{labBoostRounds}</span>
                              </div>
                              <input
                                type="range"
                                min="1"
                                max="15"
                                step="1"
                                value={labBoostRounds}
                                onChange={(e) => setLabBoostRounds(Number(e.target.value))}
                                className="w-full accent-[var(--ws-color-primary)]"
                              />
                            </label>
                            <label className="block space-y-1">
                              <div className="flex justify-between">
                                <span>
                                  弱树深度 <MathFormula tex={String.raw`d_{\text{weak}}`} />
                                </span>
                                <span className="font-mono tabular-nums">{labBoostDepth}</span>
                              </div>
                              <input
                                type="range"
                                min="1"
                                max="3"
                                step="1"
                                value={labBoostDepth}
                                onChange={(e) => setLabBoostDepth(Number(e.target.value))}
                                className="w-full accent-[var(--ws-color-primary)]"
                              />
                            </label>
                          </>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">训练率</div>
                          <div className="mt-1 text-base font-bold">{labEval.trainAcc}%</div>
                        </div>
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">测试率</div>
                          <div className="mt-1 text-base font-bold text-[var(--ws-color-primary)]">
                            {labEval.testAcc}%
                          </div>
                        </div>
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                            落差 <MathFormula tex={String.raw`\Delta_{\text{gap}}`} />
                          </div>
                          <div className="mt-1 text-base font-bold">{labEval.overfitGap}%</div>
                        </div>
                      </div>

                      <Button type="button" onClick={handleLogLab} className="h-9 w-full gap-1.5 text-xs">
                        <BookmarkPlus className="h-3.5 w-3.5" />
                        <span>记入挑瓜对照台账</span>
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-3 border-t border-[var(--ws-color-border-secondary)] pt-4">
                    <LabLogCompareStrip
                      items={labCompareItems}
                      emptyHint="切换单树深度或对比随机森林/梯度提升，再记录 1 组实验即可自动计算测试率与过拟合落差的 Δ 变化。"
                    />

                    {persisted.labLogs.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span>挑瓜对照台账（{persisted.labLogs.length}）</span>
                          <button
                            type="button"
                            onClick={() =>
                              setPersisted((prev) => ({
                                ...prev,
                                labLogs: [],
                                bestTestAcc: undefined,
                                bestSummary: undefined,
                              }))
                            }
                            className="inline-flex items-center gap-1 text-xs font-normal text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-error)]"
                          >
                            <Trash2 className="h-3 w-3" />
                            清空
                          </button>
                        </div>
                        <div className="max-h-36 space-y-1.5 overflow-y-auto font-mono text-xs tabular-nums">
                          {persisted.labLogs.map((log) => (
                            <div
                              key={log.id}
                              className="flex items-center justify-between gap-2 rounded bg-[var(--ws-color-surface-2)] px-2.5 py-1.5"
                            >
                              <span className="truncate font-sans text-[var(--ws-color-text)]">
                                {log.summary}
                              </span>
                              <span className="shrink-0 text-[var(--ws-color-primary)]">
                                测 {log.testAcc}%
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {expTab === "python" && (
                <PythonArenaShell
                  helperName="ml_lab"
                  levels={PY_LEVELS}
                  sandboxTemplates={SANDBOX_TEMPLATES}
                  sandboxHeaderInfo={
                    <span>
                      已自动注入步骤 ② 当前瓜摊 <code className="font-mono">MELON_TRAIN</code> /{" "}
                      <code className="font-mono">MELON_TEST</code>（共 {exploreSamples.length} 颗瓜），可在浏览器 Python 中自由实测基尼切分、剪枝深度与森林投票！
                    </span>
                  }
                  buildSandboxScript={buildSandboxScript}
                  runChallengeLabel="运行并验证我的决策树代码"
                  passedLevels={persisted.passedPythonLevels}
                  onPassLevel={(lv) => {
                    setPersisted((prev) => ({
                      ...prev,
                      passedPythonLevels: Array.from(new Set([...prev.passedPythonLevels, lv])),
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
              courseBadge="机器学习 · 第 5 课"
              lessonTitle="决策树与集成学习：挑一颗好西瓜（单树 → 森林 → 接力）"
              cards={reportCards}
              sectionLabels={[
                "单树边界与过拟合：深度太深或太浅分别发生了什么？",
                "剪枝与集成规律：随机森林（Bagging）和梯度提升（Boosting）如何破局？",
                "我们的挑瓜收获与现实选型思考",
              ]}
              sectionPlaceholders={[
                "记录你们悬停追踪树路径、调节深度与发现噪点孤岛的观察……",
                "总结剪枝参数、多棵树投票以及残差接力的实验结论……",
                "写下本课核心收获或表格型数据里为什么常优先考虑集成树模型……",
              ]}
              draft={persisted.reportDraft}
              onChangeDraft={(next) => setPersisted((prev) => ({ ...prev, reportDraft: next }))}
              onGenerateAutoDraft={generateAutoDraft}
              quizQuestions={DECISION_TREE_QUIZ_QUESTIONS}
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
