import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
  Code2,
  FlaskConical,
  Gamepad2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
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
  ConfusionMatrixCard,
  CrossEntropyCurveSvg,
  SigmoidThresholdSvg,
  ThresholdSeesawSvg,
} from "./LogisticCanvas";
import {
  binaryCrossEntropy,
  buildScreeningDataset,
  computeThresholdSweep,
  evaluateAtThreshold,
  evaluateDummyHealthy,
  fitLinearRegressionOnBinary,
  fitLogisticRegression,
  LOGISTIC_PK_ROUNDS,
  LOGISTIC_QUIZ_QUESTIONS,
  predictLogisticProb,
  SCREENING_PRESET_META,
  type LogisticLabLog,
  type ScreeningPerson,
  type ScreeningPresetKey,
} from "./logisticEngine";

interface LogisticLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

const STORAGE_KEY = "wangsh_ml_logistic_classroom_v1";

const LOGISTIC_CORE_QUESTION =
  "一个准确率高达 95% 的体检初筛模型，为什么医院依然不敢直接上线？该如何依据漏诊与误报代价定阈值？";

interface PersistedLogisticState {
  pkPlayed: boolean;
  pkHumanCorrect: number;
  pkAiCorrect: number;
  exploreGuess: string;
  zeroFnWon: boolean;
  precisionGuardWon: boolean;
  labLogs: LogisticLabLog[];
  bestF1?: number;
  bestSummary?: string;
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const DEFAULT_STATE: PersistedLogisticState = {
  pkPlayed: false,
  pkHumanCorrect: 0,
  pkAiCorrect: 0,
  exploreGuess: "",
  zeroFnWon: false,
  precisionGuardWon: false,
  labLogs: [],
  passedPythonLevels: [],
  reportDraft: { groupName: "", members: "", section1: "", section2: "", section3: "" },
  quizAnswers: {},
};

function loadState(): PersistedLogisticState {
  const parsed = readStorageJson<Partial<PersistedLogisticState> | null>(STORAGE_KEY, null);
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

const PY_LEVELS: PythonChallengeLevel[] = [
  {
    level: 1,
    title: "手写 Sigmoid 概率激活函数",
    goal: "补全 sigmoid(z)，把任意实数 z 压缩到 (0, 1) 之间的高危概率。",
    targetHint:
      "思路：z 已做了防溢出截断，利用 math.exp(-z) 构造分子为 1、分母为「1 加负指数项」的 S 型映射，使 z=0 时输出 0.5、z 越大越接近 1。",
    blankCode: `import math

def sigmoid(z):
    # 任务：将线性得分 z 压缩为 (0, 1) 之间的概率值
    z = max(-50.0, min(50.0, z))
    return ___
`,
    solutionCode: `import math

def sigmoid(z):
    z = max(-50.0, min(50.0, z))
    return 1.0 / (1.0 + math.exp(-z))
`,
    buildHarness: (userCode) => `${userCode}

p_neg = sigmoid(-2.0)
p_zero = sigmoid(0.0)
p_pos = sigmoid(2.0)
print(f"sigmoid(-2)={p_neg:.4f} | sigmoid(0)={p_zero:.4f} | sigmoid(+2)={p_pos:.4f}")
if abs(p_zero - 0.5) < 1e-6 and abs(p_pos - 0.8808) < 1e-3 and abs(p_neg - 0.1192) < 1e-3:
    print("通关！Sigmoid 稳稳把任意实数收进 (0, 1) 概率区间，x=0 时恰好 50%。")
    print("__PASS_LEVEL__")
else:
    print("还没通过，检查 Sigmoid 公式是否为 1.0 / (1.0 + math.exp(-z))。")
`,
  },
  {
    level: 2,
    title: "手写精确率、召回率与 F1",
    goal: "补全 calc_prf(y_true, y_pred)，用真正能揭穿不平衡陷阱的指标评估模型。",
    targetHint:
      "思路：上方已统计好 tp、fp、fn；精确率关注「报为高危的人里真高危占比」，召回率关注「真实高危里被抓出的占比」，两处分母都需防止除以 0。",
    blankCode: `def calc_prf(y_true, y_pred):
    tp = sum(1 for yt, yp in zip(y_true, y_pred) if yt == 1 and yp == 1)
    fp = sum(1 for yt, yp in zip(y_true, y_pred) if yt == 0 and yp == 1)
    fn = sum(1 for yt, yp in zip(y_true, y_pred) if yt == 1 and yp == 0)
    precision = ___
    recall = ___
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) else 0.0
    return precision, recall, f1
`,
    solutionCode: `def calc_prf(y_true, y_pred):
    tp = sum(1 for yt, yp in zip(y_true, y_pred) if yt == 1 and yp == 1)
    fp = sum(1 for yt, yp in zip(y_true, y_pred) if yt == 0 and yp == 1)
    fn = sum(1 for yt, yp in zip(y_true, y_pred) if yt == 1 and yp == 0)
    precision = tp / (tp + fp) if (tp + fp) else 0.0
    recall = tp / (tp + fn) if (tp + fn) else 0.0
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) else 0.0
    return precision, recall, f1
`,
    buildHarness: (userCode) => `${userCode}

yt = [1, 1, 0, 0, 0, 1, 0, 0, 0, 0]
yp = [1, 1, 1, 0, 0, 0, 0, 0, 0, 0]
p, r, f1 = calc_prf(yt, yp)
print(f"Precision={p:.3f} (期望0.667) | Recall={r:.3f} (期望0.667) | F1={f1:.3f}")
if abs(p - 2/3) < 1e-4 and abs(r - 2/3) < 1e-4 and abs(f1 - 2/3) < 1e-4:
    print("通关！你亲手算出了混淆矩阵的三项黄金评估指标。")
    print("__PASS_LEVEL__")
else:
    print("指标结果不匹配，请检查 tp+fp 与 tp+fn 的分母以及零除保护。")
`,
  },
  {
    level: 3,
    title: "调整阈值挽救漏诊高危同学",
    goal: "初始 THRESHOLD=0.95 准确率看似很高却漏诊严重。调低阈值实现 Recall >= 80% 且 Precision >= 30%。",
    targetHint:
      "思路：观察控制台输出的召回率、精确率与漏诊人数——阈值过高会放走中等概率的隐匿高危样本，过低又会引入大量误报，逐步下调寻找同时满足两项指标的区间。",
    blankCode: `# 原始门槛过高导致漏诊，请调低 THRESHOLD：
THRESHOLD = 0.95
`,
    solutionCode: `THRESHOLD = 0.25
`,
    buildHarness: (userCode) => `${userCode}

import math
probs = [0.05, 0.08, 0.12, 0.18, 0.22, 0.27, 0.34, 0.42, 0.48, 0.56, 0.72, 0.88]
y_true = [0,    0,    0,    0,    0,    1,    0,    1,    0,    1,    1,    1]
# 补充 8 名低风险健康学生凑成 20 人模拟（其中 5 名高危）
probs = [0.03] * 8 + probs
y_true = [0] * 8 + y_true

preds = [1 if p >= THRESHOLD else 0 for p in probs]
tp = sum(1 for yt, yp in zip(y_true, preds) if yt == 1 and yp == 1)
fp = sum(1 for yt, yp in zip(y_true, preds) if yt == 0 and yp == 1)
fn = sum(1 for yt, yp in zip(y_true, preds) if yt == 1 and yp == 0)
tn = sum(1 for yt, yp in zip(y_true, preds) if yt == 0 and yp == 0)
acc = (tp + tn) / len(y_true)
prec = tp / (tp + fp) if (tp + fp) else 0.0
rec = tp / (tp + fn) if (tp + fn) else 0.0
print(f"THRESHOLD={THRESHOLD:.2f} -> 准确率={acc*100:.1f}% | 精确率={prec*100:.1f}% | 召回率={rec*100:.1f}% | 漏诊={fn}人")
if rec >= 0.80 and prec >= 0.30:
    print("通关！你用合理阈值把高危漏诊压到了最低，同时没有全员滥报。")
    print("__PASS_LEVEL__")
else:
    print("还没达标：要求 召回率>=80% 且 精确率>=30%，观察上方漏诊人数与误报比例继续微调 THRESHOLD。")
`,
  },
];
import { readStorageJson, writeStorageJson } from "@/utils/safeStorage";

const SANDBOX_TEMPLATES: PythonSandboxTemplate[] = [
  {
    id: "threshold-trap",
    label: "阈值扫描拆穿 95% 陷阱",
    code: `import math

# 扫描不同阈值，亲眼对比全猜健康 95% 准确率的欺骗性
w, b = 11.38, -7.21
print(f"当前动态注入人群：{len(SCREENING_DATA)} 人，真实高危 {sum(y for _, y in SCREENING_DATA)} 人")

for tau in [1.01, 0.80, 0.50, 0.25]:
    tp = fp = fn = tn = 0
    for risk, y in SCREENING_DATA:
        p = 1.0 / (1.0 + math.exp(-(w * (risk / 100.0) + b)))
        pred = 1 if p >= tau else 0
        if y == 1 and pred == 1: tp += 1
        elif y == 0 and pred == 1: fp += 1
        elif y == 1 and pred == 0: fn += 1
        else: tn += 1
    acc = (tp + tn) / len(SCREENING_DATA) * 100
    prec = (tp / (tp + fp) * 100) if (tp + fp) else 0.0
    rec = (tp / (tp + fn) * 100) if (tp + fn) else 0.0
    tag = "全猜健康" if tau > 1 else f"τ={tau:.2f}"
    print(f"{tag:8s} -> 准确率={acc:5.1f}% | 精确率={prec:5.1f}% | 召回率={rec:5.1f}% | 漏诊={fn}人")
`,
  },
  {
    id: "train-logistic",
    label: "纯 Python 逻辑回归梯度下降",
    code: `import math

# 用加权交叉熵在当前体检数据集上训练逻辑回归参数 (w, b)
POS_WEIGHT = 4.5
LR = 4.0
w, b = 0.0, 0.0
total_w = sum(POS_WEIGHT if y == 1 else 1.0 for _, y in SCREENING_DATA)

for step in range(800):
    dw = db = 0.0
    for risk, y in SCREENING_DATA:
        x = risk / 100.0
        p = 1.0 / (1.0 + math.exp(-(w * x + b)))
        wt = POS_WEIGHT if y == 1 else 1.0
        dw += (p - y) * x * wt
        db += (p - y) * wt
    w -= LR * dw / total_w
    b -= LR * db / total_w

print(f"训练完成：w={w:.2f}, b={b:.2f}（50% 分界指数 ≈ {-b/w*100:.1f}）")
for probe in [35, 55, 64, 75, 88]:
    p = 1.0 / (1.0 + math.exp(-(w * (probe / 100.0) + b)))
    print(f"异常指数 {probe:2d} -> 高危预测概率 {p*100:5.1f}%")
`,
  },
  {
    id: "cost-search",
    label: "医疗代价最优阈值搜索",
    code: `import math

FN_COST = 50  # 漏诊一名高危同学代价
FP_COST = 3   # 虚惊多做一次复查代价
w, b = 11.38, -7.21

best = None
for t_int in range(10, 95, 5):
    tau = t_int / 100.0
    fn = fp = tp = 0
    for risk, y in SCREENING_DATA:
        p = 1.0 / (1.0 + math.exp(-(w * (risk / 100.0) + b)))
        pred = 1 if p >= tau else 0
        if y == 1 and pred == 1: tp += 1
        elif y == 1 and pred == 0: fn += 1
        elif y == 0 and pred == 1: fp += 1
    cost = fn * FN_COST + fp * FP_COST
    if best is None or cost < best[0]:
        best = (cost, tau, fn, fp, tp)
    print(f"τ={tau:.2f} | 漏诊FN={fn} 复查FP={fp} -> 总代价={cost}")

print(f"\\n最优决策阈值 τ={best[1]:.2f}（最小医疗总代价={best[0]}，检出 {best[4]} 人）")
`,
  },
];

export const LogisticLesson: React.FC<LogisticLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const [persisted, setPersisted] = useState<PersistedLogisticState>(() => loadState());
  const logSeqRef = useRef(0);

  // Step 1 Intro PK
  const [pkIdx, setPkIdx] = useState(0);
  const [pkHistory, setPkHistory] = useState<
    { id: string; name: string; riskIndex: number; actual: 0 | 1; human: 0 | 1; ai: 0 | 1; aiProb: number }[]
  >([]);
  const [trapRevealed, setTrapRevealed] = useState(false);

  // Step 2 Explore
  const [explorePreset, setExplorePreset] = useState<ScreeningPresetKey>("imbalanced");
  const [explorePoints, setExplorePoints] = useState<ScreeningPerson[]>(() =>
    buildScreeningDataset("imbalanced"),
  );
  const [exploreThreshold, setExploreThreshold] = useState<number>(0.5);
  const [addActual, setAddActual] = useState<0 | 1>(1);

  // Step 3 Theory
  const [theorySlide, setTheorySlide] = useState<0 | 1 | 2 | 3>(0);
  const [showLinearOverlay, setShowLinearOverlay] = useState<boolean>(true);
  const [withExtremeOutlier, setWithExtremeOutlier] = useState<boolean>(false);
  const [theoryW, setTheoryW] = useState<number>(11.4);
  const [theoryB, setTheoryB] = useState<number>(-7.2);
  const [ceActual, setCeActual] = useState<0 | 1>(1);
  const [ceProb, setCeProb] = useState<number>(0.05);
  const [theoryThreshold, setTheoryThreshold] = useState<number>(0.25);
  const [theoryChartMode, setTheoryChartMode] = useState<"prf" | "roc">("prf");
  const [theoryFnCost, setTheoryFnCost] = useState<number>(50);
  const [theoryFpCost, setTheoryFpCost] = useState<number>(3);
  const [theoryCostThreshold, setTheoryCostThreshold] = useState<number>(0.5);

  // Step 4 Experiment
  const [expTab, setExpTab] = useState<"game" | "lab" | "python">("game");
  const [gameLevel, setGameLevel] = useState<1 | 2>(1);
  const [g1Weight, setG1Weight] = useState<number>(4.5);
  const [g1Threshold, setG1Threshold] = useState<number>(0.75);
  const [g2Weight, setG2Weight] = useState<number>(4.5);
  const [g2Threshold, setG2Threshold] = useState<number>(0.25);

  // Lab
  const [labPreset, setLabPreset] = useState<ScreeningPresetKey>("imbalanced");
  const [labWeightPos, setLabWeightPos] = useState<number>(4.5);
  const [labThreshold, setLabThreshold] = useState<number>(0.45);
  const [labFnCost, setLabFnCost] = useState<number>(50);
  const [labFpCost, setLabFpCost] = useState<number>(3);
  const [labChartMode, setLabChartMode] = useState<"prf" | "roc">("prf");

  useEffect(() => {
    setStep(initialStep);
  }, [initialStep]);

  useEffect(() => {
    writeStorageJson(STORAGE_KEY, persisted);
  }, [persisted]);

  const handleSelectStep = (next: LessonStepKey, subTab?: string) => {
    setStep(next);
    if (next === "experiment" && (subTab === "game" || subTab === "lab" || subTab === "python")) {
      setExpTab(subTab);
    }
    onChangeStepUrl?.(next);
  };

  // Base imbalanced model for PK & Theory
  const imbalancedPoints = useMemo(() => buildScreeningDataset("imbalanced"), []);
  const baseModel = useMemo(
    () => fitLogisticRegression(imbalancedPoints),
    [imbalancedPoints],
  );
  const baseDummy = useMemo(
    () => evaluateDummyHealthy(imbalancedPoints),
    [imbalancedPoints],
  );
  const baseLowTau = useMemo(
    () => evaluateAtThreshold(imbalancedPoints, baseModel.predictProb, 0.25),
    [imbalancedPoints, baseModel],
  );

  // Step 2 Explore computations
  const exploreModel = useMemo(() => fitLogisticRegression(explorePoints), [explorePoints]);
  const exploreEval = useMemo(
    () => evaluateAtThreshold(explorePoints, exploreModel.predictProb, exploreThreshold),
    [explorePoints, exploreModel, exploreThreshold],
  );
  const exploreDummy = useMemo(() => evaluateDummyHealthy(explorePoints), [explorePoints]);

  // Step 3 Theory Slide 1 (Linear vs Sigmoid)
  const theoryS1Points = useMemo(() => {
    if (!withExtremeOutlier) return imbalancedPoints;
    return [
      ...imbalancedPoints,
      {
        id: "extreme-outlier",
        name: "极重度异常样本(130分)",
        riskIndex: 130,
        symptomScore: 5,
        actual: 1 as const,
        split: "train" as const,
        note: "指标爆表离群点，把线性回归直线猛烈拽偏",
      },
    ];
  }, [imbalancedPoints, withExtremeOutlier]);

  const theoryS1Linear = useMemo(
    () => fitLinearRegressionOnBinary(theoryS1Points),
    [theoryS1Points],
  );
  const theoryS1Predict = useMemo(
    () => (riskIndex: number) => predictLogisticProb(riskIndex, theoryW, theoryB),
    [theoryW, theoryB],
  );

  // Step 3 Slide 3 & 4 Sweep
  const theorySweepData = useMemo(
    () =>
      computeThresholdSweep(imbalancedPoints, baseModel.predictProb, {
        fnCost: theoryFnCost,
        fpCost: theoryFpCost,
      }),
    [imbalancedPoints, baseModel, theoryFnCost, theoryFpCost],
  );
  const theoryEval = useMemo(
    () => evaluateAtThreshold(imbalancedPoints, baseModel.predictProb, theoryThreshold),
    [imbalancedPoints, baseModel, theoryThreshold],
  );
  const theoryCostEval = useMemo(
    () =>
      evaluateAtThreshold(imbalancedPoints, baseModel.predictProb, theoryCostThreshold, {
        fnCost: theoryFnCost,
        fpCost: theoryFpCost,
      }),
    [imbalancedPoints, baseModel, theoryCostThreshold, theoryFnCost, theoryFpCost],
  );

  // Step 4 Game 1 & 2
  const g1Model = useMemo(
    () => fitLogisticRegression(imbalancedPoints, { classWeightPos: g1Weight }),
    [imbalancedPoints, g1Weight],
  );
  const g1Eval = useMemo(
    () => evaluateAtThreshold(imbalancedPoints, g1Model.predictProb, g1Threshold),
    [imbalancedPoints, g1Model, g1Threshold],
  );

  const g2Model = useMemo(
    () => fitLogisticRegression(imbalancedPoints, { classWeightPos: g2Weight }),
    [imbalancedPoints, g2Weight],
  );
  const g2Eval = useMemo(
    () => evaluateAtThreshold(imbalancedPoints, g2Model.predictProb, g2Threshold),
    [imbalancedPoints, g2Model, g2Threshold],
  );

  // Step 4 Lab
  const labPoints = useMemo(() => buildScreeningDataset(labPreset), [labPreset]);
  const labModel = useMemo(
    () => fitLogisticRegression(labPoints, { classWeightPos: labWeightPos }),
    [labPoints, labWeightPos],
  );
  const labEval = useMemo(
    () =>
      evaluateAtThreshold(labPoints, labModel.predictProb, labThreshold, {
        fnCost: labFnCost,
        fpCost: labFpCost,
      }),
    [labPoints, labModel, labThreshold, labFnCost, labFpCost],
  );
  const labDummy = useMemo(
    () => evaluateDummyHealthy(labPoints, { fnCost: labFnCost, fpCost: labFpCost }),
    [labPoints, labFnCost, labFpCost],
  );
  const labSweep = useMemo(
    () =>
      computeThresholdSweep(labPoints, labModel.predictProb, {
        fnCost: labFnCost,
        fpCost: labFpCost,
      }),
    [labPoints, labModel, labFnCost, labFpCost],
  );

  // PK submit handler
  const handlePkChoice = (choice: 0 | 1) => {
    const round = LOGISTIC_PK_ROUNDS[pkIdx];
    if (!round) return;
    const aiProb = baseModel.predictProb(round.riskIndex);
    const aiPred: 0 | 1 = aiProb >= 0.35 ? 1 : 0;
    const nextHistory = [
      ...pkHistory,
      {
        id: round.id,
        name: round.name,
        riskIndex: round.riskIndex,
        actual: round.actual,
        human: choice,
        ai: aiPred,
        aiProb,
      },
    ];
    setPkHistory(nextHistory);

    if (pkIdx + 1 < LOGISTIC_PK_ROUNDS.length) {
      setPkIdx(pkIdx + 1);
    } else {
      const humanCorrect = nextHistory.filter((h) => h.human === h.actual).length;
      const aiCorrect = nextHistory.filter((h) => h.ai === h.actual).length;
      setPersisted((prev) => ({
        ...prev,
        pkPlayed: true,
        pkHumanCorrect: humanCorrect,
        pkAiCorrect: aiCorrect,
      }));
    }
  };

  const handleRestartPk = () => {
    setPkIdx(0);
    setPkHistory([]);
  };

  // Explore dataset actions
  const handleSwitchPreset = (preset: ScreeningPresetKey) => {
    setExplorePreset(preset);
    setExplorePoints(buildScreeningDataset(preset));
  };

  const handleAddExplorePerson = (riskIndex: number, actual: 0 | 1) => {
    const id = `custom-${Date.now()}-${Math.round(Math.random() * 1000)}`;
    setExplorePoints((prev) => [
      ...prev,
      {
        id,
        name: actual === 1 ? `新增高危#${prev.length + 1}` : `新增健康#${prev.length + 1}`,
        riskIndex,
        symptomScore: actual === 1 ? 4 : 1,
        actual,
        split: "train",
        note: "课堂手动加入受检者",
      },
    ]);
  };

  const handleRemoveExplorePerson = (id: string) => {
    if (!id.startsWith("custom-")) {
      showMessage.info("内置预设同学保留作对照，可点击自己新增的散点移除。");
      return;
    }
    setExplorePoints((prev) => prev.filter((p) => p.id !== id));
  };

  // Game verification
  const handleVerifyG1 = () => {
    if (g1Eval.fn === 0 && g1Eval.precision >= 30) {
      setPersisted((prev) => ({ ...prev, zeroFnWon: true }));
      showMessage.success("零漏诊初筛通关！既护住全部 5 名高危同学，又控制住了复查人数。");
    } else if (g1Eval.fn > 0) {
      showMessage.warning(
        `当前阈值 τ=${g1Threshold.toFixed(2)}（权重 ${g1Weight.toFixed(1)}×）下仍有 ${g1Eval.fn} 名高危同学被漏诊（召回率 ${g1Eval.recall.toFixed(0)}%）。看图上被放行的红色样本：预警门槛该往哪个方向移动，才能先把高危全部拦截住？`,
      );
    } else {
      showMessage.warning(
        `当前阈值 τ=${g1Threshold.toFixed(2)} 虽做到零漏诊，但误报 ${g1Eval.fp} 人导致精确率仅 ${g1Eval.precision.toFixed(1)}%（目标 ≥ 30%）。在不放走高危样本的前提下，阈值还有多少上调空间？`,
      );
    }
  };

  const handleVerifyG2 = () => {
    if (g2Eval.precision >= 85 && g2Eval.recall >= 40) {
      setPersisted((prev) => ({ ...prev, precisionGuardWon: true }));
      showMessage.success("防误杀护栏通关！高阈值守住了 ≥85% 精确率且保证有效检出。");
    } else if (g2Eval.precision < 85) {
      showMessage.warning(
        `当前阈值 τ=${g2Threshold.toFixed(2)} 下误报 FP=${g2Eval.fp} 人，精确率 ${g2Eval.precision.toFixed(1)}%（目标 ≥ 85%）。要只对最有把握的高概率样本触发自动冻结，判定门槛应怎样调整？`,
      );
    } else {
      showMessage.warning(
        `当前阈值 τ=${g2Threshold.toFixed(2)} 下虽然误报极少，但召回率跌至 ${g2Eval.recall.toFixed(1)}%（目标 ≥ 40%），检出不足。门槛是不是设得过于苛刻了？`,
      );
    }
  };

  // Lab logging
  const handleLogLab = () => {
    logSeqRef.current += 1;
    const summary = `${SCREENING_PRESET_META[labPreset].label.slice(0, 6)} · w+=${labWeightPos} · τ=${labThreshold.toFixed(2)}`;
    const entry: LogisticLabLog = {
      id: `log-${Date.now()}-${logSeqRef.current}`,
      summary,
      preset: labPreset,
      classWeightPos: labWeightPos,
      threshold: labThreshold,
      accuracy: labEval.accuracy,
      precision: labEval.precision,
      recall: labEval.recall,
      f1: labEval.f1,
      totalCost: labEval.totalCost,
      auc: labSweep.aucRoc,
    };
    setPersisted((prev) => {
      const nextLogs = [entry, ...prev.labLogs].slice(0, 12);
      const bestLog = nextLogs.reduce((best, cur) => (cur.f1 > best.f1 ? cur : best), nextLogs[0]);
      return {
        ...prev,
        labLogs: nextLogs,
        bestF1: bestLog.f1,
        bestSummary: bestLog.summary,
      };
    });
    showMessage.success("已将本次阈值与代价配置记入评估对照台账！");
  };

  // Sandbox script builder injecting step 2 explorePoints
  const buildSandboxScript = (userCode: string) => {
    const serialized = JSON.stringify(explorePoints.map((p) => [p.riskIndex, p.actual]));
    return `SCREENING_DATA = ${serialized}\n\n${userCode}`;
  };

  // Report cards & draft
  const reportCards: ReportMetricCard[] = [
    {
      label: "情景引入 · 医生 PK",
      value: persisted.pkPlayed ? `${persisted.pkHumanCorrect}/5 对` : "待热身",
      sub: persisted.pkPlayed
        ? `逻辑回归 ${persisted.pkAiCorrect}/5 对 · 全猜健康仅抓 0 名高危`
        : "完成 5 轮初筛直觉挑战",
      jumpLabel: "去热身",
      jumpStep: "intro",
    },
    {
      label: "双战场 · 攻防通关",
      value: `${persisted.zeroFnWon ? "零漏诊✓" : "零漏诊待关"} · ${persisted.precisionGuardWon ? "控误报✓" : "控误报待关"}`,
      sub: "防漏诊初筛 (FN=0) 与防误杀高阈值",
      highlight: persisted.zeroFnWon && persisted.precisionGuardWon,
      jumpLabel: "去闯关",
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "实验室最佳 F1",
      value: persisted.bestF1 !== undefined ? `${persisted.bestF1.toFixed(1)}%` : "未记录",
      sub: persisted.bestSummary || "前往评估实验室记录实验",
      jumpLabel: "做实验",
      jumpStep: "experiment",
      jumpSubTab: "lab",
    },
    {
      label: "Python 编程接管",
      value: `${persisted.passedPythonLevels.length} / 3 关`,
      sub: "Sigmoid · P/R/F1 · 阈值救高危",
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
          { label: "精确率 P", value: log.precision, unit: "%", decimals: 1, higherBetter: true },
          { label: "召回率 R", value: log.recall, unit: "%", decimals: 1, higherBetter: true },
          { label: "F1 分数", value: log.f1, unit: "%", decimals: 1, higherBetter: true },
          { label: "总代价", value: log.totalCost, decimals: 0, higherBetter: false },
        ],
      })),
    [persisted.labLogs],
  );

  const generateAutoDraft = (): ClassroomReportDraft => {
    const exploreLowTau = evaluateAtThreshold(explorePoints, exploreModel.predictProb, 0.25);
    const noteBlock = persisted.exploreGuess.trim()
      ? `【小组探究笔记】${persisted.exploreGuess.trim()}\n`
      : "";
    const labLines =
      persisted.labLogs.length > 0
        ? persisted.labLogs
            .slice(0, 3)
            .map(
              (log) =>
                `${log.summary}（P ${log.precision.toFixed(1)}% / R ${log.recall.toFixed(0)}% / F1 ${log.f1.toFixed(1)}% / 代价 ${log.totalCost}）`,
            )
            .join("；")
        : "尚未在评估实验室记录数据";
    return {
      groupName: persisted.reportDraft.groupName || "第 1 探究小组",
      members: persisted.reportDraft.members,
      section1: `${noteBlock}【实测数据】人群「${SCREENING_PRESET_META[explorePreset].label}」（${explorePoints.length} 人：${exploreDummy.negatives} 健康 / ${exploreDummy.positives} 高危）；全猜健康：准确率 ${exploreDummy.accuracy.toFixed(1)}% / 召回率 ${exploreDummy.recall.toFixed(1)}% / 漏诊 ${exploreDummy.fn} 人；逻辑回归（w=${exploreModel.w.toFixed(2)}, b=${exploreModel.b.toFixed(2)}, 50% 分界≈${exploreModel.decisionBoundaryX} 分）在 τ=${exploreThreshold.toFixed(2)} 下：准确率 ${exploreEval.accuracy.toFixed(1)}% / 精确率 ${exploreEval.precision.toFixed(1)}% / 召回率 ${exploreEval.recall.toFixed(1)}% / 漏诊 ${exploreEval.fn} 人；τ=0.25 下：准确率 ${exploreLowTau.accuracy.toFixed(1)}% / 召回率 ${exploreLowTau.recall.toFixed(1)}% / 漏诊 ${exploreLowTau.fn} 人。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
      section2: `【实测数据】关卡 1 零漏诊初筛：${
        persisted.zeroFnWon ? "已通关" : "待通关"
      }（当前 τ=${g1Threshold.toFixed(2)}, FN=${g1Eval.fn}, P=${g1Eval.precision.toFixed(1)}%）；关卡 2 反诈防误杀：${
        persisted.precisionGuardWon ? "已通关" : "待通关"
      }（当前 τ=${g2Threshold.toFixed(2)}, P=${g2Eval.precision.toFixed(1)}%, R=${g2Eval.recall.toFixed(0)}%）；评估台账（${persisted.labLogs.length} 组）：${labLines}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
      section3: `【实测数据】校医 PK：${
        persisted.pkPlayed
          ? `人工 ${persisted.pkHumanCorrect}/5 对 vs 逻辑回归 ${persisted.pkAiCorrect}/5 对`
          : "尚未完成 5 轮 PK"
      }；Python 实操已通关 ${persisted.passedPythonLevels.length}/3 关；实验台账累计 ${persisted.labLogs.length} 组${
        persisted.bestF1 !== undefined
          ? `（最高 F1 ${persisted.bestF1.toFixed(1)}%，对应 ${persisted.bestSummary}）`
          : ""
      }。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们对不同场景下依据漏诊与误报代价定阈值的思考）`,
    };
  };

  const currentPkRound = LOGISTIC_PK_ROUNDS[pkIdx];
  const pkFinished = pkHistory.length >= LOGISTIC_PK_ROUNDS.length;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)]">
      <LessonHeaderBar
        step={step}
        onSelectStep={handleSelectStep}
        projectorMode={projectorMode}
        onToggleProjector={() => setProjectorMode((p) => !p)}
        coreQuestion={LOGISTIC_CORE_QUESTION}
        worksheet={buildMlLessonWorksheet("logistic-eval", {
          draft: persisted.reportDraft,
          cards: reportCards,
          passedPythonLevels: persisted.passedPythonLevels,
          quizQuestions: LOGISTIC_QUIZ_QUESTIONS,
          quizAnswers: persisted.quizAnswers,
        })}
        rightSlot={
          <div className="hidden items-center gap-1.5 text-xs md:flex">
            <span
              className={cn(
                "rounded-full border px-2 py-0.5 font-mono font-medium",
                persisted.zeroFnWon
                  ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                  : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-tertiary)]",
              )}
            >
              {persisted.zeroFnWon ? "零漏诊✓" : "零漏诊待关"}
            </span>
            <span
              className={cn(
                "rounded-full border px-2 py-0.5 font-mono font-medium",
                persisted.precisionGuardWon
                  ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                  : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-tertiary)]",
              )}
            >
              {persisted.precisionGuardWon ? "控误报✓" : "控误报待关"}
            </span>
          </div>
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                    01 · 情景引入（约 4 分钟）
                  </span>
                  <ConceptTipPopover label="为何 95% 可能是废品？" title="类别不平衡与准确率假象" variant="tip" align="right">
                    <p className="m-0">
                      100 人中仅 5 人高危，全猜健康也有{" "}
                      <MathFormula tex={String.raw`\text{Acc} = \frac{95}{100} = 95\%`} />，但召回率{" "}
                      <MathFormula tex={String.raw`\text{Recall} = \frac{0}{5} = 0\%`} />，高危全部漏诊。
                    </p>
                  </ConceptTipPopover>
                </div>
                <h2 className="m-0 text-2xl font-semibold text-[var(--ws-color-text)]">
                  体检初筛值班挑战：95% 准确率的「废品模型」为什么会漏诊？
                </h2>
                <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                  先当校医判完 5 位新生 → 点右侧「一键对比」，拆穿 95% 准确率的假象。
                </p>
              </header>

              <div className="grid gap-5 lg:grid-cols-12">
                {/* 左侧：5 轮值班医生 PK */}
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ws-color-primary)]">
                      <Swords className="h-4 w-4" />
                      校医值班初判 PK（第 {Math.min(pkIdx + 1, LOGISTIC_PK_ROUNDS.length)} /{" "}
                      {LOGISTIC_PK_ROUNDS.length} 位同学）
                    </span>
                    {pkHistory.length > 0 && (
                      <button
                        type="button"
                        onClick={handleRestartPk}
                        className="inline-flex items-center gap-1 text-xs text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-primary)]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        重新挑战
                      </button>
                    )}
                  </div>

                  {!pkFinished && currentPkRound ? (
                    <div className="space-y-4">
                      <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="m-0 text-base font-bold text-[var(--ws-color-text)]">
                            {currentPkRound.name}
                          </h3>
                          <span className="rounded-full bg-[var(--ws-color-primary-soft)] px-2.5 py-0.5 font-mono text-xs font-semibold text-[var(--ws-color-primary)] tabular-nums">
                            综合异常指数 {currentPkRound.riskIndex} / 100
                          </span>
                        </div>

                        <div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--ws-color-border-secondary)]">
                          <div
                            className="h-full rounded-full bg-[var(--ws-color-primary)] transition-all"
                            style={{ width: `${currentPkRound.riskIndex}%` }}
                          />
                        </div>

                        <p className="mt-3 m-0 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                          主诉与线索：{currentPkRound.clue}（症状强度 {currentPkRound.symptomScore}/5）
                        </p>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => handlePkChoice(0)}
                          className="h-11 justify-center gap-2 text-sm font-semibold"
                        >
                          <ShieldCheck className="h-4 w-4 text-[var(--ws-color-success)]" />
                          <span>判定：放行健康（0）</span>
                        </Button>
                        <Button
                          type="button"
                          onClick={() => handlePkChoice(1)}
                          className="h-11 justify-center gap-2 text-sm font-semibold"
                        >
                          <ShieldAlert className="h-4 w-4" />
                          <span>判定：预警复查（1）</span>
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="grid grid-cols-3 gap-3 text-center">
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                          <div className="text-xs text-[var(--ws-color-text-tertiary)]">你的准确判断</div>
                          <div className="mt-1 font-mono text-2xl font-bold text-[var(--ws-color-primary)] tabular-nums">
                            {persisted.pkHumanCorrect}/5
                          </div>
                        </div>
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                          <div className="text-xs text-[var(--ws-color-text-tertiary)]">逻辑回归（τ=0.35）</div>
                          <div className="mt-1 font-mono text-2xl font-bold text-[var(--ws-color-success)] tabular-nums">
                            {persisted.pkAiCorrect}/5
                          </div>
                        </div>
                        <div className="rounded-lg bg-[var(--ws-color-error-soft)] p-3">
                          <div className="text-xs text-[var(--ws-color-error)]">偷懒全猜健康</div>
                          <div className="mt-1 font-mono text-2xl font-bold text-[var(--ws-color-error)] tabular-nums">
                            0/3 高危
                          </div>
                        </div>
                      </div>
                      <p className="m-0 rounded-lg bg-[var(--ws-color-primary-soft)] p-3 text-xs leading-relaxed text-[var(--ws-color-text)]">
                        你看：陈同学熬夜造成假阳性（74 分），周同学只有 56 分却已早期高危！分类不能只看「非黑即白」，更需要输出概率并权衡漏诊与误报的代价。
                      </p>
                    </div>
                  )}

                  {pkHistory.length > 0 && (
                    <div className="space-y-1.5 border-t border-[var(--ws-color-border-secondary)] pt-3 text-xs">
                      <div className="font-semibold text-[var(--ws-color-text-secondary)]">
                        已审阅记录：
                      </div>
                      {pkHistory.map((item) => (
                        <div
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded bg-[var(--ws-color-surface-2)] px-3 py-1.5 font-mono tabular-nums"
                        >
                          <span className="font-sans text-[var(--ws-color-text)]">
                            {item.name}（{item.riskIndex}分 · 真实
                            {item.actual === 1 ? "高危" : "健康"}）
                          </span>
                          <span>
                            你：{item.human === 1 ? "复查" : "放行"}（
                            {item.human === item.actual ? "✓" : "✗"}） · AI 概率{" "}
                            {(item.aiProb * 100).toFixed(0)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 右侧：95% 准确率骗局拆解 */}
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ws-color-warning)]">
                      <AlertTriangle className="h-4 w-4" />
                      95% 准确率骗局对比（100 名新生）
                    </span>
                  </div>

                  <p className="m-0 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                    假设全校 100 名新生里只有 5 名真正高危。如果偷懒 AI 一行真模型都不写，永远输出「健康」，它的成绩单会是什么样？
                  </p>

                  <Button
                    type="button"
                    variant={trapRevealed ? "outline" : "default"}
                    onClick={() => setTrapRevealed((v) => !v)}
                    className="h-9 w-full text-xs font-semibold"
                  >
                    {trapRevealed ? "已揭穿「95% 废品模型」真相" : "一键对比：全猜健康 vs 初筛逻辑回归"}
                  </Button>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] p-3 text-xs">
                      <div className="font-semibold text-[var(--ws-color-error)]">
                        偷懒全猜健康（废品模型）
                      </div>
                      <div className="mt-2 font-mono text-2xl font-bold text-[var(--ws-color-text)] tabular-nums">
                        {baseDummy.accuracy.toFixed(1)}% 准确率
                      </div>
                      <div className="mt-1 font-mono text-[var(--ws-color-error)] tabular-nums">
                        召回率 {baseDummy.recall.toFixed(1)}% · 漏诊 {baseDummy.fn}/5 人
                      </div>
                    </div>

                    <div
                      className={cn(
                        "rounded-lg border p-3 text-xs transition-opacity",
                        trapRevealed
                          ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] opacity-100"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] opacity-75",
                      )}
                    >
                      <div className="font-semibold text-[var(--ws-color-success)]">
                        逻辑回归初筛（τ=0.25）
                      </div>
                      <div className="mt-2 font-mono text-2xl font-bold text-[var(--ws-color-text)] tabular-nums">
                        {baseLowTau.accuracy.toFixed(1)}% 准确率
                      </div>
                      <div className="mt-1 font-mono text-[var(--ws-color-success)] tabular-nums">
                        召回率 {baseLowTau.recall.toFixed(1)}% · 漏诊 {baseLowTau.fn}/5 人
                      </div>
                    </div>
                  </div>

                  {/* 100 个小点直观矩阵 */}
                  <div className="space-y-1.5 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs">
                    <div className="text-[var(--ws-color-text-secondary)]">
                      100 名新生实况分布（绿色=健康 95 人，红色=高危 5 人）：
                    </div>
                    <div className="grid grid-cols-10 gap-1">
                      {imbalancedPoints.map((pt) => (
                        <span
                          key={pt.id}
                          title={`${pt.name}（指数${pt.riskIndex}）`}
                          className={cn(
                            "h-2.5 rounded-sm",
                            pt.actual === 1
                              ? trapRevealed
                                ? "bg-[var(--ws-color-success)]"
                                : "bg-[var(--ws-color-error)]"
                              : "bg-[var(--ws-color-border-strong)]",
                          )}
                        />
                      ))}
                    </div>
                    <div className="text-xs text-[var(--ws-color-text-tertiary)]">
                      {trapRevealed ? (
                        <span>
                          设置阈值 <MathFormula tex={String.raw`\tau = 0.25`} /> 后，5 名高危同学全部及时拦截复查（零漏诊）！
                        </span>
                      ) : (
                        "全猜健康时，右下角 5 名红色高危同学将被 100% 放走！"
                      )}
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
                  <span>进入 ② 小组探究</span>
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
                    动态体检初筛工作台：同一条 S 曲线，阈值一变战局全改
                  </h2>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    handleSwitchPreset(explorePreset);
                    setExploreThreshold(0.5);
                  }}
                  className="h-8 gap-1.5 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>恢复预设人群</span>
                </Button>
              </header>

              <div className="grid gap-5 lg:grid-cols-12">
                {/* 左侧画布与数据编辑 */}
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {(Object.keys(SCREENING_PRESET_META) as ScreeningPresetKey[]).map((key) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => handleSwitchPreset(key)}
                          className={cn(
                            "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                            explorePreset === key
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-text)]",
                          )}
                        >
                          {SCREENING_PRESET_META[key].label}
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
                            ? "bg-[var(--ws-color-error-soft)] font-semibold text-[var(--ws-color-error)]"
                            : "text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        点图加高危(1)
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddActual(0)}
                        className={cn(
                          "rounded px-2 py-1 font-medium",
                          addActual === 0
                            ? "bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                            : "text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        点图加健康(0)
                      </button>
                    </div>
                  </div>

                  <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs text-[var(--ws-color-text-secondary)]">
                    {SCREENING_PRESET_META[explorePreset].desc}
                  </p>

                  <SigmoidThresholdSvg
                    points={explorePoints}
                    predictProb={exploreModel.predictProb}
                    threshold={exploreThreshold}
                    interactive
                    addActual={addActual}
                    onAddPerson={handleAddExplorePerson}
                    onRemovePerson={handleRemoveExplorePerson}
                  />
                </div>

                {/* 右侧阈值预设 + 混淆矩阵 + 猜想 */}
                <div className="space-y-4 lg:col-span-5">
                  <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--ws-color-text)]">
                        一键对比 4 档典型判定门槛：
                      </span>
                      <ConceptTipPopover label="阈值怎么影响结果？" title="概率阈值判定规则" align="right">
                        <p className="m-0">
                          模型先输出概率 <MathFormula tex={String.raw`p = P(y=1\mid x)`} />，再按门槛判定{" "}
                          <MathFormula tex={String.raw`\hat{y} = \mathbb{I}(p \ge \tau)`} />。降{" "}
                          <MathFormula tex={String.raw`\tau`} /> 减少漏诊但增加复查，升{" "}
                          <MathFormula tex={String.raw`\tau`} /> 则相反。
                        </p>
                      </ConceptTipPopover>
                    </div>
                    <div className="rounded-md bg-[var(--ws-color-surface-2)] px-3 py-1.5 text-center text-xs">
                      <MathFormula
                        tex={String.raw`\hat{y} = \mathbb{I}\!\left(P(y=1\mid x) \ge ${exploreThreshold > 1 ? "1.01" : exploreThreshold.toFixed(2)}\right)`}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { label: "全猜健康（95% 废品）", val: 1.01 },
                        { label: "默认阈值 0.50", val: 0.5 },
                        { label: "防漏诊 0.25", val: 0.25 },
                        { label: "防误报 0.80", val: 0.8 },
                      ].map((btn) => (
                        <button
                          key={btn.label}
                          type="button"
                          onClick={() => setExploreThreshold(btn.val)}
                          className={cn(
                            "rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors",
                            Math.abs(exploreThreshold - btn.val) < 0.01
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-text)]",
                          )}
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>

                    <label className="block space-y-1 pt-1 text-xs">
                      <div className="flex justify-between">
                        <span>连续调节预警阈值 τ</span>
                        <span className="font-mono font-semibold text-[var(--ws-color-primary)] tabular-nums">
                          {exploreThreshold > 1
                            ? "1.01（全猜健康）"
                            : exploreThreshold.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0.05"
                        max="0.98"
                        step="0.01"
                        value={Math.min(0.98, exploreThreshold)}
                        onChange={(e) => setExploreThreshold(Number(e.target.value))}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                    </label>
                  </div>

                  <ConfusionMatrixCard
                    evalResult={exploreEval}
                    dummyResult={exploreDummy}
                    compact
                  />

                  <label className="block space-y-1.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
                    <span className="font-semibold text-[var(--ws-color-text)]">
                      小组发现与猜想记录（将自动汇总入汇报稿）：
                    </span>
                    <textarea
                      rows={2}
                      value={persisted.exploreGuess}
                      onChange={(e) =>
                        setPersisted((prev) => ({ ...prev, exploreGuess: e.target.value }))
                      }
                      placeholder="例如：把阈值从 1.01 降到 0.25 时准确率从 95% 降到 92%，为什么医生反而认为更好？"
                      className="w-full rounded-md border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs leading-relaxed focus:border-[var(--ws-color-primary)] focus:bg-[var(--ws-color-surface)] focus:outline-none"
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
                  4 页互动图解：从 Sigmoid 曲线到混淆矩阵与代价决策
                </h2>
              </header>

              <div className="grid gap-2 sm:grid-cols-4">
                {[
                  "1. 直线为何翻车 & Sigmoid",
                  "2. 交叉熵重罚自信误判",
                  "3. 混淆矩阵与 P/R/F1",
                  "4. 代价矩阵定阈值",
                ].map((label, idx) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setTheorySlide(idx as 0 | 1 | 2 | 3)}
                    className={cn(
                      "rounded-lg border px-3 py-2.5 text-left text-xs font-medium transition-colors",
                      theorySlide === idx
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-text)]",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Slide 0: 线性回归翻车 vs Sigmoid */}
              {theorySlide === 0 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="lg:col-span-7">
                    <SigmoidThresholdSvg
                      points={theoryS1Points}
                      predictProb={theoryS1Predict}
                      linearPredict={showLinearOverlay ? theoryS1Linear.predict : undefined}
                      threshold={0.5}
                      maxRiskX={withExtremeOutlier ? 135 : 100}
                      title="线性回归直线 vs Sigmoid S 型概率曲线"
                    />
                  </div>
                  <div className="space-y-4 lg:col-span-5">
                    <MathFormulaCard
                      label="核心公式 · Sigmoid 概率映射"
                      tex={String.raw`P(y=1 \mid x) = \sigma(w x + b) = \frac{1}{1 + e^{-(w x + b)}}`}
                      plainExplain="线性回归不仅会冲破 0%~100% 越界，一旦出现 130 分极端离群点还会被狠狠拽歪；Sigmoid 把任意线性得分温柔压进 (0, 1) 概率区间。"
                      legend={[
                        { tex: String.raw`w`, meaning: "斜率陡峭度：决定分界带过渡有多急剧" },
                        { tex: String.raw`b`, meaning: "截距偏置：控制 S 曲线整体左右平移" },
                        { tex: String.raw`P(y=1\mid x)`, meaning: "异常指数为 x 时属于高危的预测概率" },
                      ]}
                    />

                    <div className="rounded-md bg-[var(--ws-color-surface-2)] px-3 py-2 text-center text-xs">
                      <span className="mr-2 text-[var(--ws-color-text-tertiary)]">当前线性得分：</span>
                      <MathFormula
                        tex={String.raw`z = ${theoryW.toFixed(1)}\cdot\frac{x}{100} ${theoryB >= 0 ? "+" : "-"} ${Math.abs(theoryB).toFixed(1)}`}
                        className="font-semibold text-[var(--ws-color-primary)]"
                      />
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={showLinearOverlay ? "default" : "outline"}
                        onClick={() => setShowLinearOverlay((v) => !v)}
                        className="h-8 text-xs"
                      >
                        {showLinearOverlay ? "隐藏线性回归直线" : "叠加线性回归直线"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={withExtremeOutlier ? "default" : "outline"}
                        onClick={() => setWithExtremeOutlier((v) => !v)}
                        className="h-8 text-xs"
                      >
                        {withExtremeOutlier ? "移除 130 分极端离群点" : "加入 130 分极端离群点"}
                      </Button>
                    </div>

                    <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] p-3.5 text-xs">
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>斜率陡峭度 w（控制分界有多急剧）</span>
                          <span className="font-mono tabular-nums">{theoryW.toFixed(1)}</span>
                        </div>
                        <input
                          type="range"
                          min="2"
                          max="20"
                          step="0.5"
                          value={theoryW}
                          onChange={(e) => setTheoryW(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>截距偏置 b（左右平移 S 曲线位置）</span>
                          <span className="font-mono tabular-nums">{theoryB.toFixed(1)}</span>
                        </div>
                        <input
                          type="range"
                          min="-15"
                          max="0"
                          step="0.2"
                          value={theoryB}
                          onChange={(e) => setTheoryB(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-warning-soft)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-warning)]">
                          线性回归在 95 分输出
                        </div>
                        <div className="mt-1 text-base font-bold text-[var(--ws-color-text)]">
                          {(theoryS1Linear.predict(95) * 100).toFixed(1)}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-primary-soft)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-primary)]">
                          Sigmoid 在 95 分输出
                        </div>
                        <div className="mt-1 text-base font-bold text-[var(--ws-color-text)]">
                          {(theoryS1Predict(95) * 100).toFixed(1)}%
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Slide 1: 交叉熵 */}
              {theorySlide === 1 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="lg:col-span-7">
                    <CrossEntropyCurveSvg actual={ceActual} prob={ceProb} />
                  </div>
                  <div className="space-y-4 lg:col-span-5">
                    <MathFormulaCard
                      label="二元交叉熵损失（Binary Cross-Entropy）"
                      tex={String.raw`\text{BCE}(y, p) = -\bigl[y\ln(p) + (1 - y)\ln(1 - p)\bigr]`}
                      plainExplain="面对「真实高危却自信猜 1% 概率」的致命误判，MSE 最多只扣 1 分，而交叉熵 −ln(0.01) ≈ 4.61 直接暴涨并趋近无穷大，逼迫梯度快速纠错。"
                      legend={[
                        { tex: String.raw`y \in \{0, 1\}`, meaning: "真实类别标签（1=高危，0=健康）" },
                        { tex: String.raw`p \in (0, 1)`, meaning: "模型预测为高危的概率" },
                      ]}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs">
                      <span className="text-[var(--ws-color-text-secondary)]">当前样本单点惩罚：</span>
                      <MathFormula
                        tex={
                          ceActual === 1
                            ? String.raw`-\ln(${ceProb.toFixed(2)}) = ${binaryCrossEntropy(1, ceProb).toFixed(3)}`
                            : String.raw`-\ln(1 - ${ceProb.toFixed(2)}) = ${binaryCrossEntropy(0, ceProb).toFixed(3)}`
                        }
                        className="font-semibold text-[var(--ws-color-error)]"
                      />
                    </div>

                    <div className="flex gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setCeActual(1)}
                        className={cn(
                          "flex-1 rounded-md border py-2 font-medium",
                          ceActual === 1
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        真实患病 y = 1
                      </button>
                      <button
                        type="button"
                        onClick={() => setCeActual(0)}
                        className={cn(
                          "flex-1 rounded-md border py-2 font-medium",
                          ceActual === 0
                            ? "border-[var(--ws-color-indigo)] bg-[var(--ws-color-indigo-soft)] font-semibold text-[var(--ws-color-indigo)]"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        真实健康 y = 0
                      </button>
                    </div>

                    <label className="block space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span>模型预测高危概率 p</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {(ceProb * 100).toFixed(0)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0.01"
                        max="0.99"
                        step="0.01"
                        value={ceProb}
                        onChange={(e) => setCeProb(Number(e.target.value))}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                    </label>

                    <div className="flex flex-wrap gap-2">
                      {[
                        { label: "极度自信误判 (p=0.01)", p: 0.01 },
                        { label: "犹豫猜半 (p=0.50)", p: 0.5 },
                        { label: "自信判对 (p=0.95)", p: 0.95 },
                      ].map((q) => (
                        <button
                          key={q.label}
                          type="button"
                          onClick={() => setCeProb(q.p)}
                          className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1 text-xs text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)]"
                        >
                          {q.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-error-soft)] p-3">
                        <div className="font-sans text-[var(--ws-color-error)]">交叉熵惩罚 BCE</div>
                        <div className="mt-1 text-xl font-bold text-[var(--ws-color-error)]">
                          {binaryCrossEntropy(ceActual, ceProb).toFixed(3)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-warning-soft)] p-3">
                        <div className="font-sans text-[var(--ws-color-warning)]">平方误差 MSE</div>
                        <div className="mt-1 text-xl font-bold text-[var(--ws-color-warning)]">
                          {((ceActual - ceProb) * (ceActual - ceProb)).toFixed(3)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Slide 2: 混淆矩阵与 P/R/F1 & ROC */}
              {theorySlide === 2 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="lg:col-span-7">
                    <ThresholdSeesawSvg
                      sweep={theorySweepData.sweep}
                      rocPoints={theorySweepData.rocPoints}
                      aucRoc={theorySweepData.aucRoc}
                      currentThreshold={theoryThreshold}
                      mode={theoryChartMode}
                      onChangeMode={setTheoryChartMode}
                      onSelectThreshold={setTheoryThreshold}
                      bestF1Threshold={theorySweepData.bestF1Point.threshold}
                    />
                  </div>
                  <div className="space-y-4 lg:col-span-5">
                    <label className="block space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span>拖动阈值观察精确率与召回率跷跷板</span>
                        <span className="font-mono font-bold text-[var(--ws-color-primary)] tabular-nums">
                          τ = {theoryThreshold.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0.05"
                        max="0.95"
                        step="0.05"
                        value={theoryThreshold}
                        onChange={(e) => setTheoryThreshold(Number(e.target.value))}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                    </label>

                    <div className="space-y-2.5 rounded-lg bg-[var(--ws-color-surface-2)] p-3.5 text-xs">
                      <div className="flex items-center justify-between gap-2 font-mono tabular-nums">
                        <span className="inline-flex items-center gap-1.5 font-sans">
                          精确率 <MathFormula tex={String.raw`\text{Precision} = \frac{TP}{TP + FP}`} />
                        </span>
                        <strong className="text-[var(--ws-color-warning)]">
                          {theoryEval.tp}/{theoryEval.tp + theoryEval.fp} ={" "}
                          {theoryEval.precision.toFixed(1)}%
                        </strong>
                      </div>
                      <div className="flex items-center justify-between gap-2 font-mono tabular-nums">
                        <span className="inline-flex items-center gap-1.5 font-sans">
                          召回率 <MathFormula tex={String.raw`\text{Recall} = \frac{TP}{TP + FN}`} />
                        </span>
                        <strong className="text-[var(--ws-color-success)]">
                          {theoryEval.tp}/{theoryEval.positives} = {theoryEval.recall.toFixed(1)}%
                        </strong>
                      </div>
                      <div className="flex items-center justify-between gap-2 font-mono tabular-nums">
                        <span className="inline-flex items-center gap-1.5 font-sans">
                          调和平均 <MathFormula tex={String.raw`F_1 = \frac{2PR}{P + R}`} />
                        </span>
                        <strong className="text-[var(--ws-color-primary)]">
                          {theoryEval.f1.toFixed(1)}%
                        </strong>
                      </div>
                      <div className="flex items-center justify-between gap-2 font-mono tabular-nums">
                        <span className="inline-flex items-center gap-1.5 font-sans">
                          准确率 <MathFormula tex={String.raw`\text{Acc} = \frac{TP + TN}{N}`} />
                        </span>
                        <strong className="text-[var(--ws-color-text)]">
                          {theoryEval.accuracy.toFixed(1)}%
                        </strong>
                      </div>
                      <div className="flex items-center justify-between font-mono tabular-nums">
                        <span className="font-sans">ROC 全阈值排序能力 AUC</span>
                        <strong className="text-[var(--ws-color-indigo)]">
                          {theorySweepData.aucRoc.toFixed(3)}
                        </strong>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3.5 py-2.5 text-xs">
                      <span className="text-[var(--ws-color-text-secondary)]">
                        调和平均 <MathFormula tex={String.raw`F_1`} /> 防止单科偏科虚高。
                      </span>
                      <ConceptTipPopover label="为何用调和平均 & ROC 怎么看？" title="F1 与 ROC/AUC 速查" align="right">
                        <p className="m-0">
                          若 <MathFormula tex={String.raw`P=100\%,\; R=10\%`} />，算术平均会骗出 55%，而{" "}
                          <MathFormula tex={String.raw`F_1 = \frac{2PR}{P+R} = 18.2\%`} /> 直接拉低，逼模型两条腿走路。
                        </p>
                        <p className="m-0">
                          ROC 曲线横轴为 <MathFormula tex={String.raw`\text{FPR} = \frac{FP}{FP+TN}`} />，纵轴为{" "}
                          <MathFormula tex={String.raw`\text{TPR} = \frac{TP}{TP+FN}`} />，面积 AUC 越接近 1 排序越强。
                        </p>
                      </ConceptTipPopover>
                    </div>
                  </div>
                </div>
              )}

              {/* Slide 3: 代价矩阵定阈值 */}
              {theorySlide === 3 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-4 lg:col-span-7">
                    <div className="flex flex-wrap gap-2">
                      {[
                        { label: "场景 A：体检初筛（漏诊重罚 FN=50 / FP=3）", fn: 50, fp: 3 },
                        { label: "场景 B：反诈自动封号（误杀重罚 FN=8 / FP=40）", fn: 8, fp: 40 },
                        { label: "场景 C：均衡筛查（FN=10 / FP=10）", fn: 10, fp: 10 },
                      ].map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => {
                            setTheoryFnCost(p.fn);
                            setTheoryFpCost(p.fp);
                          }}
                          className={cn(
                            "rounded-md border px-3 py-1.5 text-xs font-medium",
                            theoryFnCost === p.fn && theoryFpCost === p.fp
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>

                    <ThresholdSeesawSvg
                      sweep={theorySweepData.sweep}
                      rocPoints={theorySweepData.rocPoints}
                      aucRoc={theorySweepData.aucRoc}
                      currentThreshold={theoryCostThreshold}
                      mode="prf"
                      onSelectThreshold={setTheoryCostThreshold}
                      lowestCostThreshold={theorySweepData.lowestCostPoint.threshold}
                    />
                  </div>

                  <div className="space-y-4 lg:col-span-5">
                    <MathFormulaCard
                      label="代价敏感决策公式（Cost-Sensitive Decision）"
                      tex={String.raw`\text{Cost}(\tau) = C_{\text{FN}}\cdot \text{FN}(\tau) + C_{\text{FP}}\cdot \text{FP}(\tau),\qquad \tau^* = \arg\min_{\tau}\,\text{Cost}(\tau)`}
                      plainExplain="体检初筛重罚漏诊（高 C_FN），反诈自动封号重罚误杀（高 C_FP）；同一条概率曲线，代入业务代价矩阵就能算出全局最优阈值。"
                      legend={[
                        { tex: String.raw`C_{\text{FN}}, C_{\text{FP}}`, meaning: "单次漏诊代价与单次误报代价" },
                        { tex: String.raw`\text{FN}(\tau), \text{FP}(\tau)`, meaning: "在阈值 τ 下的漏诊数与误报数" },
                        { tex: String.raw`\tau^*`, meaning: "令全班总代价最小的最优阈值" },
                      ]}
                    />

                    <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] p-4 text-xs">
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>漏诊代价（漏掉 1 名高危 FN）</span>
                          <span className="font-mono font-bold text-[var(--ws-color-error)] tabular-nums">
                            {theoryFnCost}
                          </span>
                        </div>
                        <input
                          type="range"
                          min="1"
                          max="100"
                          step="1"
                          value={theoryFnCost}
                          onChange={(e) => setTheoryFnCost(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-error)]"
                        />
                      </label>
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>误报代价（虚惊 1 名健康 FP）</span>
                          <span className="font-mono font-bold text-[var(--ws-color-warning)] tabular-nums">
                            {theoryFpCost}
                          </span>
                        </div>
                        <input
                          type="range"
                          min="1"
                          max="60"
                          step="1"
                          value={theoryFpCost}
                          onChange={(e) => setTheoryFpCost(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-warning)]"
                        />
                      </label>
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>当前决策阈值 τ</span>
                          <span className="font-mono font-bold text-[var(--ws-color-primary)] tabular-nums">
                            {theoryCostThreshold.toFixed(2)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min="0.05"
                          max="0.95"
                          step="0.05"
                          value={theoryCostThreshold}
                          onChange={(e) => setTheoryCostThreshold(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                    </div>

                    <div className="space-y-2 rounded-lg bg-[var(--ws-color-surface-2)] p-4 text-xs font-mono tabular-nums">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-sans text-[var(--ws-color-text-secondary)]">
                          当前总代价（
                          <MathFormula
                            tex={String.raw`${theoryFnCost}\times ${theoryCostEval.fn} + ${theoryFpCost}\times ${theoryCostEval.fp}`}
                          />
                          ）
                        </span>
                        <strong className="text-base text-[var(--ws-color-text)]">
                          {theoryCostEval.totalCost}
                        </strong>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-sans text-[var(--ws-color-primary)]">
                          该代价矩阵下全局最优阈值
                        </span>
                        <strong className="text-[var(--ws-color-primary)]">
                          <MathFormula
                            tex={String.raw`\tau^* = ${theorySweepData.lowestCostPoint.threshold.toFixed(2)}`}
                          />
                          （代价 {theorySweepData.lowestCostPoint.totalCost}）
                        </strong>
                      </div>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setTheoryCostThreshold(theorySweepData.lowestCostPoint.threshold)
                      }
                      className="h-9 w-full text-xs"
                    >
                      一键跳至最优代价阈值 τ={theorySweepData.lowestCostPoint.threshold.toFixed(2)}
                    </Button>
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
                    双战场阈值攻防 · 评估实验室 · Python 接管
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <ConceptTipPopover label="实验三步走" title="试验探究操作引导" variant="tip" align="right">
                    <p className="m-0">
                      1. <strong>双战场攻防</strong>：关卡 1 降阈值守住零漏诊，关卡 2 升阈值守住高精确防误杀。
                    </p>
                    <p className="m-0">
                      2. <strong>评估实验室</strong>：每次只改 1 项参数并「记入评估对照台账」，对照 P/R/F1 与总代价 Δ 变化。
                    </p>
                    <p className="m-0">
                      3. <strong>浏览器 Python</strong>：手写 Sigmoid、P/R/F1 并调阈值救高危。
                    </p>
                  </ConceptTipPopover>
                  {[
                    { key: "game" as const, icon: Gamepad2, label: "攻防破局双战场" },
                    { key: "lab" as const, icon: FlaskConical, label: "评估与代价实验室" },
                    { key: "python" as const, icon: Code2, label: "真 Python 代码接管" },
                  ].map((tab) => {
                    const Icon = tab.icon;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setExpTab(tab.key)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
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

              {/* 子标签 1：攻防双战场 */}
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
                      关卡 1 · 零漏诊体检初筛 {persisted.zeroFnWon ? "✓" : ""}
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
                      关卡 2 · 反诈自动封号防误杀 {persisted.precisionGuardWon ? "✓" : ""}
                    </button>
                  </div>

                  {gameLevel === 1 ? (
                    <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                      <div className="lg:col-span-7">
                        <SigmoidThresholdSvg
                          points={imbalancedPoints}
                          predictProb={g1Model.predictProb}
                          threshold={g1Threshold}
                          title="关卡 1：实现零漏诊 (FN=0) 且不滥报（精确率 ≥ 30%）"
                        />
                      </div>
                      <div className="space-y-4 lg:col-span-5">
                        <MathFormulaCard
                          label="通关目标 · 零漏诊体检初筛"
                          tex={String.raw`\text{FN} = 0 \quad\land\quad \text{Precision} = \frac{TP}{TP + FP} \ge 30\%`}
                          plainExplain="在 100 名新生里找回全部 5 名高危且不把全校都拉去复查：调高正类权重 w+ 或调低预警阈值 τ，看左图高危红点全部进入右侧预警区。"
                          legend={[
                            { tex: String.raw`w_+`, meaning: "高危样本训练权重（classWeightPos）" },
                            { tex: String.raw`\tau`, meaning: "复查预警概率门槛" },
                          ]}
                        />

                        <div className="grid grid-cols-3 gap-2 text-center font-mono text-xs tabular-nums">
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">漏诊 FN</div>
                            <div
                              className={cn(
                                "mt-1 text-lg font-bold",
                                g1Eval.fn === 0
                                  ? "text-[var(--ws-color-success)]"
                                  : "text-[var(--ws-color-error)]",
                              )}
                            >
                              {g1Eval.fn}
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">召回率</div>
                            <div className="mt-1 text-lg font-bold text-[var(--ws-color-primary)]">
                              {g1Eval.recall.toFixed(0)}%
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">精确率</div>
                            <div className="mt-1 text-lg font-bold text-[var(--ws-color-warning)]">
                              {g1Eval.precision.toFixed(1)}%
                            </div>
                          </div>
                        </div>

                        <label className="block space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span>高危样本权重 classWeightPos</span>
                            <span className="font-mono tabular-nums">{g1Weight.toFixed(1)}×</span>
                          </div>
                          <input
                            type="range"
                            min="1"
                            max="12"
                            step="0.5"
                            value={g1Weight}
                            onChange={(e) => setG1Weight(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </label>

                        <label className="block space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span>预警阈值 τ</span>
                            <span className="font-mono font-semibold tabular-nums">
                              {g1Threshold.toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min="0.05"
                            max="0.95"
                            step="0.05"
                            value={g1Threshold}
                            onChange={(e) => setG1Threshold(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </label>

                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setG1Weight(4.5);
                              setG1Threshold(0.25);
                            }}
                            className="h-9 text-xs"
                          >
                            设为参考参数 (τ=0.25)
                          </Button>
                          <Button
                            type="button"
                            onClick={handleVerifyG1}
                            className="h-9 flex-1 gap-1.5 text-xs"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>提交初筛方案验枪</span>
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                      <div className="lg:col-span-7">
                        <SigmoidThresholdSvg
                          points={imbalancedPoints}
                          predictProb={g2Model.predictProb}
                          threshold={g2Threshold}
                          title="关卡 2：严控自动处置误杀（精确率 ≥ 85% 且召回率 ≥ 40%）"
                        />
                      </div>
                      <div className="space-y-4 lg:col-span-5">
                        <MathFormulaCard
                          label="通关目标 · 反诈自动封号防误杀"
                          tex={String.raw`\text{Precision} \ge 85\% \quad\land\quad \text{Recall} = \frac{TP}{TP + FN} \ge 40\%`}
                          plainExplain="自动封号等高误报代价场景必须宁慢勿误杀正常同学，同时保持有效检出；试着把严格处置阈值 τ 往上调，观察误报 FP 如何归零。"
                        />

                        <div className="grid grid-cols-3 gap-2 text-center font-mono text-xs tabular-nums">
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">精确率</div>
                            <div
                              className={cn(
                                "mt-1 text-lg font-bold",
                                g2Eval.precision >= 85
                                  ? "text-[var(--ws-color-success)]"
                                  : "text-[var(--ws-color-error)]",
                              )}
                            >
                              {g2Eval.precision.toFixed(1)}%
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">召回率</div>
                            <div className="mt-1 text-lg font-bold text-[var(--ws-color-primary)]">
                              {g2Eval.recall.toFixed(0)}%
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">误报 FP</div>
                            <div className="mt-1 text-lg font-bold text-[var(--ws-color-warning)]">
                              {g2Eval.fp}
                            </div>
                          </div>
                        </div>

                        <label className="block space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span>正类权重 classWeightPos</span>
                            <span className="font-mono tabular-nums">{g2Weight.toFixed(1)}×</span>
                          </div>
                          <input
                            type="range"
                            min="1"
                            max="12"
                            step="0.5"
                            value={g2Weight}
                            onChange={(e) => setG2Weight(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </label>

                        <label className="block space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span>严格处置阈值 τ</span>
                            <span className="font-mono font-semibold tabular-nums">
                              {g2Threshold.toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min="0.05"
                            max="0.95"
                            step="0.05"
                            value={g2Threshold}
                            onChange={(e) => setG2Threshold(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </label>

                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setG2Weight(4.5);
                              setG2Threshold(0.8);
                            }}
                            className="h-9 text-xs"
                          >
                            设为参考参数 (τ=0.80)
                          </Button>
                          <Button
                            type="button"
                            onClick={handleVerifyG2}
                            className="h-9 flex-1 gap-1.5 text-xs"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>提交拦截方案验枪</span>
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 子标签 2：评估与代价实验室 */}
              {expTab === "lab" && (
                <div className="space-y-4">
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-5 lg:col-span-7">
                    <SigmoidThresholdSvg
                      points={labPoints}
                      predictProb={labModel.predictProb}
                      threshold={labThreshold}
                      title="逻辑回归加权训练与阈值实时分布"
                    />
                    <ThresholdSeesawSvg
                      sweep={labSweep.sweep}
                      rocPoints={labSweep.rocPoints}
                      aucRoc={labSweep.aucRoc}
                      currentThreshold={labThreshold}
                      mode={labChartMode}
                      onChangeMode={setLabChartMode}
                      onSelectThreshold={setLabThreshold}
                      bestF1Threshold={labSweep.bestF1Point.threshold}
                      lowestCostThreshold={labSweep.lowestCostPoint.threshold}
                    />
                  </div>

                  <div className="space-y-4 lg:col-span-5">
                    <div className="flex flex-wrap gap-1.5">
                      {(Object.keys(SCREENING_PRESET_META) as ScreeningPresetKey[]).map((key) => (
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
                          {SCREENING_PRESET_META[key].label}
                        </button>
                      ))}
                    </div>

                    <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] p-3.5 text-xs">
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>高危样本权重 classWeightPos</span>
                          <span className="font-mono tabular-nums">{labWeightPos.toFixed(1)}×</span>
                        </div>
                        <input
                          type="range"
                          min="1"
                          max="15"
                          step="0.5"
                          value={labWeightPos}
                          onChange={(e) => setLabWeightPos(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>

                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>预警阈值 τ</span>
                          <span className="font-mono font-semibold tabular-nums">
                            {labThreshold.toFixed(2)}
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label="实验室预警阈值滑块"
                          min="0.05"
                          max="0.95"
                          step="0.05"
                          value={labThreshold}
                          onChange={(e) => setLabThreshold(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>

                      <div className="grid grid-cols-2 gap-3">
                        <label className="block space-y-1">
                          <div className="flex justify-between">
                            <span>漏诊代价 FN</span>
                            <span className="font-mono tabular-nums">{labFnCost}</span>
                          </div>
                          <input
                            type="range"
                            min="5"
                            max="100"
                            step="5"
                            value={labFnCost}
                            onChange={(e) => setLabFnCost(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-error)]"
                          />
                        </label>
                        <label className="block space-y-1">
                          <div className="flex justify-between">
                            <span>误报代价 FP</span>
                            <span className="font-mono tabular-nums">{labFpCost}</span>
                          </div>
                          <input
                            type="range"
                            min="1"
                            max="50"
                            step="1"
                            value={labFpCost}
                            onChange={(e) => setLabFpCost(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-warning)]"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs">
                      <MathFormula
                        tex={String.raw`\text{Cost} = ${labFnCost}\cdot ${labEval.fn} + ${labFpCost}\cdot ${labEval.fp} = ${labEval.totalCost}`}
                      />
                      <ConceptTipPopover label="权重 w+ vs 阈值 τ" title="调训练权重与调阈值的区别" align="right">
                        <p className="m-0">
                          <strong>正类权重 <MathFormula tex={String.raw`w_+`} /></strong> 改变模型训练时的损失加权（整体移动 S 曲线）；
                          <strong>阈值 <MathFormula tex={String.raw`\tau`} /></strong> 不重训模型，直接移动判定门槛线，适合上线后按代价灵活切换。
                        </p>
                      </ConceptTipPopover>
                    </div>

                    <ConfusionMatrixCard
                      evalResult={labEval}
                      dummyResult={labDummy}
                      compact
                    />

                    <div className="flex items-center justify-between rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 font-mono text-xs tabular-nums">
                      <span className="font-sans text-[var(--ws-color-text-secondary)]">
                        ROC 面积 AUC = <strong>{labSweep.aucRoc.toFixed(3)}</strong>
                      </span>
                      <span className="text-[var(--ws-color-primary)]">
                        最佳 F1 阈值 {labSweep.bestF1Point.threshold.toFixed(2)}
                      </span>
                    </div>

                    <Button type="button" onClick={handleLogLab} className="h-9 w-full gap-1.5 text-xs">
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      <span>记入评估对照台账</span>
                    </Button>

                    {persisted.labLogs.length > 0 && (
                      <div className="space-y-2 border-t border-[var(--ws-color-border-secondary)] pt-3">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span>评估对照台账（{persisted.labLogs.length}）</span>
                          <button
                            type="button"
                            onClick={() =>
                              setPersisted((prev) => ({
                                ...prev,
                                labLogs: [],
                                bestF1: undefined,
                                bestSummary: undefined,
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
                                F1 {log.f1.toFixed(1)}% · R {log.recall.toFixed(0)}%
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
                  emptyHint="调整人群分布、正类权重、预警阈值 τ 或漏诊/误报代价后再记入 1 组实验，即可自动对比精确率、召回率、F1 与总代价的 Δ 变化。"
                />
              </div>
              )}

              {/* 子标签 3：浏览器 Python 代码接管 */}
              {expTab === "python" && (
                <PythonArenaShell
                  helperName="ml_lab"
                  levels={PY_LEVELS}
                  sandboxTemplates={SANDBOX_TEMPLATES}
                  sandboxHeaderInfo={
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
                      已自动注入步骤 ② 当前人群 <code className="font-mono">SCREENING_DATA</code>（共{" "}
                      {explorePoints.length} 人），在浏览器 Python 中自由调整权重与阈值实时验证！
                    </span>
                  }
                  buildSandboxScript={buildSandboxScript}
                  runChallengeLabel="运行并验证我的评估代码"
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
              courseBadge="机器学习 · 第 3 课"
              lessonTitle="逻辑回归与模型评估：体检初筛，95% 准确率为何漏诊"
              cards={reportCards}
              sectionLabels={[
                "不平衡陷阱：为什么 95% 准确率的模型可能是废品？",
                "阈值跷跷板：我们如何根据代价选出最优判定门槛？",
                "我们的评估收获与跨场景迁移思考",
              ]}
              sectionPlaceholders={[
                "记录你们在 100 人初筛数据集上对比全猜健康与低阈值的发现……",
                "总结精确率、召回率、F1 与医疗/反诈代价矩阵的实验结论……",
                "写下本课核心收获或生活中其他必须看混淆矩阵的场景……",
              ]}
              draft={persisted.reportDraft}
              onChangeDraft={(next) => setPersisted((prev) => ({ ...prev, reportDraft: next }))}
              onGenerateAutoDraft={generateAutoDraft}
              quizQuestions={LOGISTIC_QUIZ_QUESTIONS}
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
