/**
 * 第 11 课《典型算法竞技场：没有永远第一的算法》完整五步动态课堂
 *
 * ① 情景引入：押一个会翻车的算法，三场冠军预演
 * ② 小组探究：5 数据集 × 5 算法同场 PK、决策边界与指标榜
 * ③ 理论讲解：数据性格、边界复杂度、准确率陷阱、交叉验证
 * ④ 试验探究：算法经纪人 + 调参急救 + 评估台 + 浏览器 Python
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
  ArenaBoundarySvg,
  ArenaThumbnailSvg,
  CrossValidationBarsSvg,
  DatasetMiniSvg,
} from "./ArenaCanvas";
import {
  ARENA_ALGORITHM_KEYS,
  ARENA_ALGORITHM_META,
  ARENA_CASES,
  ARENA_DATASET_KEYS,
  ARENA_DATASET_META,
  ARENA_DEFAULT_PARAMS,
  ARENA_QUIZ_QUESTIONS,
  DEFAULT_STRESS_CONFIG,
  crossValidateArena,
  crossValidateCustomDataset,
  getArenaDataset,
  majorityBaseline,
  runArena,
  runStressArena,
  trainArenaModel,
  type ArenaAlgorithmKey,
  type ArenaDatasetKey,
  type ArenaMetrics,
  type ArenaParams,
  type ArenaStressConfig,
  type ArenaStressShape,
} from "./arenaEngine";
import { readStorageJson, writeStorageJson } from "@/utils/safeStorage";

interface ArenaLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

interface ArenaLabLog {
  id: string;
  datasetKey: ArenaDatasetKey;
  algorithm: ArenaAlgorithmKey;
  params: ArenaParams;
  accuracy: number;
  f1: number;
  trainAccuracy: number;
  overfitGap: number;
  cvMean: number;
  cvStd: number;
  summary: string;
}

interface PersistedArenaState {
  introPick: string;
  introSubmitted: boolean;
  introWon: boolean;
  exploreDataset: ArenaDatasetKey;
  exploreGuess: string;
  game1Answers: Record<string, string>;
  game1Won: boolean;
  game2Won: boolean;
  game2Best?: { k: number; f1: number; gap: number };
  labLogs: ArenaLabLog[];
  bestLab?: ArenaLabLog;
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const STORAGE_KEY = "wangsh_ml_arena_classroom_v1";

const ARENA_CORE_QUESTION =
  "面对线性、同心圆、高噪和不平衡等截然不同的数据分布，真的存在「永远第一」的万能算法吗？选型时最该盯住什么证据？";

const DEFAULT_STATE: PersistedArenaState = {
  introPick: "",
  introSubmitted: false,
  introWon: false,
  exploreDataset: "moons",
  exploreGuess: "",
  game1Answers: {},
  game1Won: false,
  game2Won: false,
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

function loadState(): PersistedArenaState {
  const parsed = readStorageJson<Partial<PersistedArenaState> | null>(STORAGE_KEY, null);
  if (!parsed || typeof parsed !== "object") return DEFAULT_STATE;
  return {
    ...DEFAULT_STATE,
    ...parsed,
    game1Answers: parsed.game1Answers ?? {},
    labLogs: Array.isArray(parsed.labLogs) ? parsed.labLogs : [],
    passedPythonLevels: Array.isArray(parsed.passedPythonLevels)
      ? parsed.passedPythonLevels
      : [],
    reportDraft: { ...DEFAULT_STATE.reportDraft, ...(parsed.reportDraft ?? {}) },
    quizAnswers: parsed.quizAnswers ?? {},
  };
}

const PREVIEW_ALGORITHMS: ArenaAlgorithmKey[] = [
  "knn",
  "logistic",
  "tree",
  "svm",
];

const PARAM_RANGES = {
  knnK: { min: 1, max: 61, step: 2 },
  treeDepth: { min: 1, max: 8, step: 1 },
  svmGamma: { min: 0.5, max: 8, step: 0.5 },
} as const;

function confusionRows(metrics: ArenaMetrics) {
  return [
    { key: "TP", label: "真正例 TP", value: metrics.tp, tone: "success" },
    { key: "FP", label: "假正例 FP", value: metrics.fp, tone: "error" },
    { key: "FN", label: "假负例 FN", value: metrics.fn, tone: "warning" },
    { key: "TN", label: "真负例 TN", value: metrics.tn, tone: "primary" },
  ] as const;
}

/* ────────────────────────────── Python 关卡 ────────────────────────────── */

const PY_LEVELS: PythonChallengeLevel[] = [
  {
    level: 1,
    title: "手算 Precision / Recall / F1",
    goal: "补全 metrics：由 TP/FP/TN/FN 计算准确率、精确率、召回率与 F1（返回 0~1 小数）。",
    targetHint:
      "思路：精确率看「预测为正中真为正的比例」，召回率看「真实为正中被抓出的比例」，F1 是两者的调和平均，准确率看全部预测正确占比；前三项分母可能为 0，需先做防零除判断。",
    blankCode: `def metrics(tp, fp, tn, fn):
    precision = ___
    recall = ___
    f1 = ___
    accuracy = ___
    return accuracy, precision, recall, f1
`,
    solutionCode: `def metrics(tp, fp, tn, fn):
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    accuracy = (tp + tn) / (tp + fp + tn + fn)
    return accuracy, precision, recall, f1
`,
    buildHarness: (userCode) => `${userCode}

cases = [
    ((30, 10, 50, 10), (0.8, 0.75, 0.75, 0.75)),
    ((0, 0, 85, 15), (0.85, 0.0, 0.0, 0.0)),
    ((8, 2, 80, 10), (0.88, 0.8, 8 / 18, 2 * 0.8 * (8 / 18) / (0.8 + 8 / 18))),
]
ok = True
for args, expected in cases:
    got = metrics(*args)
    hit = all(abs(a - b) < 1e-3 for a, b in zip(got, expected))
    ok = ok and hit
    print(f"TP/FP/TN/FN={args} -> {tuple(round(x, 3) for x in got)}")
if ok:
    print("通关！不平衡数据里，Accuracy 很高但 Recall/F1 为 0 的陷阱已经被你抓住。")
    print("__PASS_LEVEL__")
else:
    print("检查四个公式；分母为 0 时要返回 0。")
`,
  },
  {
    level: 2,
    title: "KNN 邻居投票",
    goal: "补全 knn_predict：计算查询点到训练点的距离，取最近的 K 个邻居，按多数票预测类别。",
    targetHint:
      "思路：第 1 空算出每个训练点到查询点的距离平方并与标签组成元组、按距离升序排列；第 2 空截取最近的 k 个邻居；第 3 空判断 1 类得票是否过半来返回 1 或 0。",
    blankCode: `def knn_predict(train, point, k):
    # train = [(x, y, label), ...]
    px, py = point
    distances = ___
    nearest = ___
    votes = sum(label for _, label in nearest)
    return ___
`,
    solutionCode: `def knn_predict(train, point, k):
    # train = [(x, y, label), ...]
    px, py = point
    distances = sorted(
        ((x - px) ** 2 + (y - py) ** 2, label) for x, y, label in train
    )
    nearest = distances[:k]
    votes = sum(label for _, label in nearest)
    return 1 if votes >= k / 2 else 0
`,
    buildHarness: (userCode) => `${userCode}

train = [
    (0.0, 0.0, 0), (0.2, 0.1, 0), (0.1, 0.2, 0),
    (1.0, 1.0, 1), (1.2, 1.1, 1), (0.9, 1.2, 1),
]
checks = [
    ("靠近类别 0", knn_predict(train, (0.1, 0.1), 3), 0),
    ("靠近类别 1", knn_predict(train, (1.0, 1.0), 3), 1),
    ("K=5 多数票", knn_predict(train, (0.6, 0.6), 5), 1),
]
ok = True
for name, got, expected in checks:
    hit = got == expected
    ok = ok and hit
    print(("✓ " if hit else "✗ ") + f"{name}: 预测 {got}（期望 {expected}）")
if ok:
    print("通关！KNN 的预测就是「最近的 K 个邻居投票」。")
    print("__PASS_LEVEL__")
else:
    print("检查距离平方、排序与前 K 个邻居的投票。")
`,
  },
  {
    level: 3,
    title: "按 F1 选模型",
    goal: "补全 best_model：从多个模型的 (名称, F1) 结果中选出 F1 最高的模型名称。",
    targetHint:
      "思路：第 1 空借助内置 max() 并指定按每个元组的 F1 分数（第二项）比较，找出得分最高的候选对；第 2 空从该候选对里取出模型名称。",
    blankCode: `def best_model(results):
    # results = [("KNN", 0.86), ("逻辑回归", 0.72), ...]
    best_pair = ___  # 填空：按 F1 分数找出得分最高的 (名称, F1) 候选
    return ___  # 填空：从最佳候选中取出模型名称
`,
    solutionCode: `def best_model(results):
    # results = [("KNN", 0.86), ("逻辑回归", 0.72), ...]
    best_pair = max(results, key=lambda item: item[1])
    return best_pair[0]
`,
    buildHarness: (userCode) => `${userCode}

cases = [
    ([("KNN", 0.86), ("逻辑回归", 0.72), ("决策树", 0.81)], "KNN"),
    ([("KNN", 0.55), ("逻辑回归", 0.78), ("SVM", 0.83)], "SVM"),
    ([("A", 0.5), ("B", 0.5)], "A"),
]
ok = True
for results, expected in cases:
    got = best_model(results)
    hit = got == expected
    ok = ok and hit
    print(("✓ " if hit else "✗ ") + f"{results} -> {got}（期望 {expected}）")
if ok:
    print("通关！模型选型要按任务指标比较，而不是凭名字或复杂度。")
    print("__PASS_LEVEL__")
else:
    print("检查 max 的 key 是否取 F1（第二项）。")
`,
  },
];

const SANDBOX_TEMPLATES: PythonSandboxTemplate[] = [
  {
    id: "metric-trap",
    label: "准确率 85% 的废品模型",
    code: `tp, fp, tn, fn = 0, 0, 85, 15

precision = tp / (tp + fp) if tp + fp else 0
recall = tp / (tp + fn) if tp + fn else 0
f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0
accuracy = (tp + tn) / (tp + fp + tn + fn)

print(f"全猜多数类：Accuracy={accuracy:.2%} · Precision={precision:.2%} · Recall={recall:.2%} · F1={f1:.2%}")
print("准确率看起来很高，但少数类一个都没抓到。")
`,
  },
  {
    id: "knn-2d",
    label: "2D KNN 邻居投票",
    code: `train = [
    (0.0, 0.0, 0), (0.2, 0.1, 0), (0.1, 0.2, 0),
    (1.0, 1.0, 1), (1.2, 1.1, 1), (0.9, 1.2, 1),
]

def knn(point, k):
    px, py = point
    ds = sorted(((x - px) ** 2 + (y - py) ** 2, label) for x, y, label in train)
    nearest = ds[:k]
    votes = sum(label for _, label in nearest)
    return 1 if votes >= k / 2 else 0, nearest

for point in [(0.1, 0.1), (0.6, 0.6), (1.0, 1.0)]:
    pred, nearest = knn(point, 3)
    print(f"查询 {point} -> 预测 {pred}，最近邻居 {nearest}")
`,
  },
  {
    id: "cv-split",
    label: "手写 5 折交叉验证切分",
    code: `points = list(range(1, 21))

folds = [[] for _ in range(5)]
for i, point in enumerate(points):
    folds[i % 5].append(point)

for fold in range(5):
    test = folds[fold]
    train = [p for i, f in enumerate(folds) if i != fold for p in f]
    print(f"第 {fold + 1} 折：训练 {len(train)} 个，测试 {len(test)} 个 -> {test}")
`,
  },
];

/* ────────────────────────────── 主体 ────────────────────────────── */

export const ArenaLesson: React.FC<ArenaLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const [persisted, setPersisted] = useState<PersistedArenaState>(() => loadState());
  const logSeqRef = useRef(0);

  useEffect(() => {
    setStep(initialStep);
  }, [initialStep]);

  useEffect(() => {
    writeStorageJson(STORAGE_KEY, persisted);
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

  const previewRuns = useMemo(
    () =>
      ARENA_DATASET_KEYS.map((datasetKey) =>
        runArena(datasetKey, PREVIEW_ALGORITHMS, ARENA_DEFAULT_PARAMS, 24),
      ),
    [],
  );
  const arenaRuns = useMemo(
    () =>
      ARENA_DATASET_KEYS.map((datasetKey) =>
        runArena(datasetKey, ARENA_ALGORITHM_KEYS, ARENA_DEFAULT_PARAMS, 24),
      ),
    [],
  );
  const introRun = previewRuns.find((run) => run.dataset.key === "moons")!;
  const introLoser = [...introRun.results].sort(
    (a, b) => a.metrics.f1 - b.metrics.f1,
  )[0];

  /* ── ① 情景引入 ── */
  const handleIntroSubmit = () => {
    if (!persisted.introPick) return;
    const won = persisted.introPick === introLoser.algorithm;
    setPersisted((prev) => ({
      ...prev,
      introSubmitted: true,
      introWon: won,
    }));
    if (won) {
      showMessage.success(
        `押中了！${introLoser.label} 在双月牙上的 F1 只有 ${introLoser.metrics.f1.toFixed(1)}%。`,
      );
    } else {
      showMessage.info(
        `翻车的是 ${introLoser.label}（F1 ${introLoser.metrics.f1.toFixed(1)}%）；看看真实排行榜。`,
      );
    }
  };

  /* ── ② 小组探究 ── */
  const [exploreDataset, setExploreDataset] = useState<ArenaDatasetKey>(
    persisted.exploreDataset,
  );
  const [selectedAlgorithms, setSelectedAlgorithms] = useState<
    ArenaAlgorithmKey[]
  >([...ARENA_ALGORITHM_KEYS]);
  const [params, setParams] = useState<ArenaParams>({
    ...ARENA_DEFAULT_PARAMS,
  });
  const [selectedAlgorithm, setSelectedAlgorithm] =
    useState<ArenaAlgorithmKey>("knn");

  const exploreRun = useMemo(
    () => runArena(exploreDataset, selectedAlgorithms, params, 56),
    [exploreDataset, selectedAlgorithms, params],
  );
  const selectedResult =
    exploreRun.results.find((result) => result.algorithm === selectedAlgorithm) ??
    exploreRun.leader;

  useEffect(() => {
    setPersisted((prev) =>
      prev.exploreDataset === exploreDataset
        ? prev
        : { ...prev, exploreDataset },
    );
  }, [exploreDataset]);

  const toggleAlgorithm = (algorithm: ArenaAlgorithmKey) => {
    setSelectedAlgorithms((prev) => {
      if (prev.includes(algorithm)) {
        if (prev.length === 1) return prev;
        const next = prev.filter((item) => item !== algorithm);
        if (selectedAlgorithm === algorithm) setSelectedAlgorithm(next[0]);
        return next;
      }
      return [...prev, algorithm];
    });
  };

  const handleParam = <K extends keyof ArenaParams>(key: K, value: number) => {
    setParams((prev) => ({ ...prev, [key]: value }));
  };

  /* ── ③ 理论讲解 ── */
  const [theoryTab, setTheoryTab] = useState<0 | 1 | 2 | 3>(0);
  const [theoryDataset, setTheoryDataset] = useState<ArenaDatasetKey>("moons");
  const theoryRun = arenaRuns.find((run) => run.dataset.key === theoryDataset)!;

  const [complexityK, setComplexityK] = useState(1);
  const complexityResult = useMemo(
    () =>
      trainArenaModel(
        "noisy",
        "knn",
        { ...ARENA_DEFAULT_PARAMS, knnK: complexityK },
        40,
      ),
    [complexityK],
  );
  const complexitySamples = useMemo(
    () =>
      [1, 15, 45].map((k) =>
        trainArenaModel(
          "noisy",
          "knn",
          { ...ARENA_DEFAULT_PARAMS, knnK: k },
          24,
        ),
      ),
    [],
  );

  const imbalanceRun = arenaRuns.find((run) => run.dataset.key === "imbalanced")!;
  const [imbalanceAlgorithm, setImbalanceAlgorithm] =
    useState<ArenaAlgorithmKey>(imbalanceRun.leader.algorithm);
  const imbalanceResult =
    imbalanceRun.results.find(
      (result) => result.algorithm === imbalanceAlgorithm,
    ) ?? imbalanceRun.leader;

  const [cvDataset, setCvDataset] = useState<ArenaDatasetKey>("moons");
  const [cvAlgorithm, setCvAlgorithm] =
    useState<ArenaAlgorithmKey>("knn");
  const cvResult = useMemo(
    () =>
      crossValidateArena(
        cvDataset,
        cvAlgorithm,
        ARENA_DEFAULT_PARAMS,
        5,
      ),
    [cvDataset, cvAlgorithm],
  );

  /* ── ④ 试验探究 ── */
  const [expTab, setExpTab] = useState<"game" | "lab" | "python">("game");
  const [gameLevel, setGameLevel] = useState<1 | 2>(1);

  const [game1Answers, setGame1Answers] = useState<Record<string, string>>(
    persisted.game1Answers,
  );
  const handleCaseAnswer = (caseKey: string, optionKey: string) => {
    setGame1Answers((prev) => ({ ...prev, [caseKey]: optionKey }));
  };
  const handleSubmitCases = () => {
    const correctCount = ARENA_CASES.filter(
      (caseItem) => game1Answers[caseItem.datasetKey] === caseItem.answerKey,
    ).length;
    const allCorrect = correctCount === ARENA_CASES.length;
    setPersisted((prev) => ({
      ...prev,
      game1Won: prev.game1Won || allCorrect,
      game1Answers,
    }));
    if (allCorrect) {
      showMessage.success("三位客户的方案全部命中！");
    } else {
      showMessage.warning(
        `当前 3 位客户命中 ${correctCount}/${ARENA_CASES.length}。对照未通过客户的散点形状与正负比例：边界是线性还是弯曲？评估指标该盯 Accuracy 还是 Recall/F1？`,
      );
    }
  };

  const [gameK, setGameK] = useState(1);
  const gameKResult = useMemo(
    () =>
      trainArenaModel("noisy", "knn", { ...ARENA_DEFAULT_PARAMS, knnK: gameK }, 44),
    [gameK],
  );
  const gameKPass =
    gameKResult.metrics.f1 >= 60 && gameKResult.metrics.overfitGap <= 10;
  const handleSubmitGameK = () => {
    setPersisted((prev) => ({
      ...prev,
      game2Won: prev.game2Won || gameKPass,
      game2Best: gameKPass
        ? {
            k: gameK,
            f1: gameKResult.metrics.f1,
            gap: gameKResult.metrics.overfitGap,
          }
        : prev.game2Best,
    }));
    if (gameKPass) {
      showMessage.success(
        `调参通关！K=${gameK}，F1 ${gameKResult.metrics.f1.toFixed(1)}%，过拟合差 ${gameKResult.metrics.overfitGap.toFixed(1)}%。`,
      );
    } else {
      showMessage.warning(
        `当前 K=${gameK} 下 F1=${gameKResult.metrics.f1.toFixed(1)}%（目标 ≥ 60%）、训练-测试差=${gameKResult.metrics.overfitGap.toFixed(1)}%（目标 ≤ 10%）。看左侧边界上的碎岛与红圈：是邻居太少记住了噪声，还是 K 太大把真实结构抹平了？`,
      );
    }
  };

  const [labDraft, setLabDraft] = useState({
    datasetKey: "moons" as ArenaDatasetKey,
    algorithm: "knn" as ArenaAlgorithmKey,
    params: { ...ARENA_DEFAULT_PARAMS },
  });
  const [labRun, setLabRun] = useState(labDraft);
  const labResult = useMemo(
    () => trainArenaModel(labRun.datasetKey, labRun.algorithm, labRun.params, 44),
    [labRun],
  );
  const labCv = useMemo(
    () => crossValidateArena(labRun.datasetKey, labRun.algorithm, labRun.params, 5),
    [labRun],
  );
  const labDirty =
    labDraft.datasetKey !== labRun.datasetKey ||
    labDraft.algorithm !== labRun.algorithm ||
    labDraft.params.knnK !== labRun.params.knnK ||
    labDraft.params.treeDepth !== labRun.params.treeDepth ||
    labDraft.params.svmGamma !== labRun.params.svmGamma;

  const handleRunLab = () => {
    setLabRun({
      ...labDraft,
      params: { ...labDraft.params },
    });
    showMessage.success("已按当前配置重新训练并做 5 折交叉验证。");
  };

  const handleLogLab = () => {
    logSeqRef.current += 1;
    const paramTag =
      labRun.algorithm === "knn"
        ? `K=${labRun.params.knnK}`
        : labRun.algorithm === "tree"
          ? `深度=${labRun.params.treeDepth}`
          : labRun.algorithm === "svm"
            ? `γ=${labRun.params.svmGamma}`
            : "默认参数";
    const log: ArenaLabLog = {
      id: `arena-${Date.now()}-${logSeqRef.current}`,
      datasetKey: labRun.datasetKey,
      algorithm: labRun.algorithm,
      params: { ...labRun.params },
      accuracy: Number(labResult.metrics.accuracy.toFixed(1)),
      f1: Number(labResult.metrics.f1.toFixed(1)),
      trainAccuracy: Number(labResult.metrics.trainAccuracy.toFixed(1)),
      overfitGap: Number(labResult.metrics.overfitGap.toFixed(1)),
      cvMean: Number(labCv.meanAccuracy.toFixed(1)),
      cvStd: Number(labCv.stdAccuracy.toFixed(1)),
      summary: `${ARENA_DATASET_META[labRun.datasetKey].short} · ${ARENA_ALGORITHM_META[labRun.algorithm].short} · ${paramTag}`,
    };
    setPersisted((prev) => {
      const logs = [log, ...prev.labLogs].slice(0, 10);
      const best = logs.reduce((bestLog, item) => {
        if (!bestLog) return item;
        if (item.f1 !== bestLog.f1) return item.f1 > bestLog.f1 ? item : bestLog;
        return item.cvStd < bestLog.cvStd ? item : bestLog;
      }, null as ArenaLabLog | null);
      return { ...prev, labLogs: logs, bestLab: best ?? undefined };
    });
    showMessage.success("已记入算法竞技场台账。");
  };

  /* ── ④-B2 自由造题压力测试台（考 5 大算法） ── */
  const [stressDraft, setStressDraft] = useState<ArenaStressConfig>({
    ...DEFAULT_STRESS_CONFIG,
  });
  const [stressApplied, setStressApplied] = useState<ArenaStressConfig>({
    ...DEFAULT_STRESS_CONFIG,
  });
  const stressResult = useMemo(
    () => runStressArena(stressApplied, ARENA_DEFAULT_PARAMS),
    [stressApplied],
  );
  const stressDirty =
    stressDraft.baseShape !== stressApplied.baseShape ||
    stressDraft.noiseLevel !== stressApplied.noiseLevel ||
    stressDraft.sampleSize !== stressApplied.sampleSize ||
    stressDraft.extremeImbalance !== stressApplied.extremeImbalance ||
    stressDraft.scaleStretchX !== stressApplied.scaleStretchX;

  const handleRunStress = () => {
    setStressApplied({ ...stressDraft });
    showMessage.success("5 大算法压力测试已完成，可查看抗压排名与 F1 跌落幅度。");
  };

  const handleLogStressAlgorithm = (algorithm: ArenaAlgorithmKey) => {
    const score =
      stressResult.scores.find((s) => s.algorithm === algorithm) ?? stressResult.winner;
    const cv = crossValidateCustomDataset(
      stressResult.dataset,
      score.algorithm,
      ARENA_DEFAULT_PARAMS,
      5,
    );
    logSeqRef.current += 1;
    const log: ArenaLabLog = {
      id: `arena-stress-${Date.now()}-${logSeqRef.current}`,
      datasetKey: stressResult.config.baseShape,
      algorithm: score.algorithm,
      params: { ...ARENA_DEFAULT_PARAMS },
      accuracy: score.accuracy,
      f1: score.f1,
      trainAccuracy: score.trainAccuracy,
      overfitGap: score.overfitGap,
      cvMean: Number(cv.meanAccuracy.toFixed(1)),
      cvStd: Number(cv.stdAccuracy.toFixed(1)),
      summary: `压测(${stressResult.summaryLabel}) · ${score.short}`,
    };
    setPersisted((prev) => {
      const logs = [log, ...prev.labLogs].slice(0, 10);
      const best = logs.reduce((bestLog, item) => {
        if (!bestLog) return item;
        if (item.f1 !== bestLog.f1) return item.f1 > bestLog.f1 ? item : bestLog;
        return item.cvStd < bestLog.cvStd ? item : bestLog;
      }, null as ArenaLabLog | null);
      return { ...prev, labLogs: logs, bestLab: best ?? undefined };
    });
    showMessage.success(
      `已将压测记录（${score.short} · F1 ${score.f1}%）记入台账，可在下方对比 Δ。`,
    );
  };

  /* ── ⑤ 小组汇报 ── */
  const reportCards: ReportMetricCard[] = [
    {
      label: "情景引入 · 押翻车",
      value: persisted.introSubmitted
        ? persisted.introWon
          ? "押中 ✓"
          : "已揭晓"
        : "待押注",
      sub: `双月牙上 ${introLoser.label} F1 ${introLoser.metrics.f1.toFixed(1)}%`,
      highlight: persisted.introWon,
      jumpLabel: "去押注",
      jumpStep: "intro",
    },
    {
      label: "双关卡 · 经纪人与调参",
      value:
        persisted.game1Won && persisted.game2Won
          ? "双关通关 ✓"
          : persisted.game1Won
            ? "经纪人✓"
            : persisted.game2Won
              ? "调参✓"
              : "待闯关",
      sub:
        persisted.game2Best !== undefined
          ? `最佳 K=${persisted.game2Best.k} · F1 ${persisted.game2Best.f1.toFixed(1)}% · 差 ${persisted.game2Best.gap.toFixed(1)}%`
          : "三客户选型 + 高噪 KNN 调参",
      highlight: persisted.game1Won && persisted.game2Won,
      jumpLabel: "去闯关",
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "竞技场实验台账",
      value: persisted.bestLab ? `F1 ${persisted.bestLab.f1}%` : "暂无记录",
      sub: persisted.bestLab?.summary || "前往评估台比较测试集与交叉验证",
      jumpLabel: "做实验",
      jumpStep: "experiment",
      jumpSubTab: "lab",
    },
    {
      label: "Python 编程接管",
      value: `${persisted.passedPythonLevels.length} / 3 关`,
      sub: "指标公式 · KNN 投票 · 按 F1 选型",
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
          { label: "测试集 F1", value: log.f1, unit: "%", decimals: 1, higherBetter: true },
          { label: "5 折 CV 均值", value: log.cvMean, unit: "%", decimals: 1, higherBetter: true },
          { label: "CV 波动 σ", value: log.cvStd, unit: "%", decimals: 1, higherBetter: false },
          { label: "过拟合差", value: log.overfitGap, unit: "%", decimals: 1, higherBetter: false },
        ],
      })),
    [persisted.labLogs],
  );

  const generateAutoDraft = (): ClassroomReportDraft => {
    const moonRun = previewRuns.find((run) => run.dataset.key === "moons")!;
    const f1Of = (algorithm: string) =>
      moonRun.results.find((result) => result.algorithm === algorithm)?.metrics.f1 ?? 0;
    const noteBlock = persisted.exploreGuess.trim()
      ? `【小组探究笔记】${persisted.exploreGuess.trim()}\n`
      : "";
    const labLines =
      persisted.labLogs.length > 0
        ? persisted.labLogs
            .slice(0, 3)
            .map(
              (log) =>
                `${log.summary}（F1 ${log.f1}% / CV ${log.cvMean}%±${log.cvStd}% / 差 ${log.overfitGap}%）`,
            )
            .join("；")
        : "尚未在竞技场评估台记录数据";
    return {
      groupName: persisted.reportDraft.groupName || "第 1 探究小组",
      members: persisted.reportDraft.members,
      section1: `${noteBlock}【实测数据】引入押注：${
        persisted.introSubmitted
          ? `双月牙最低 F1 为 ${introLoser.label}（${introLoser.metrics.f1.toFixed(1)}%），${
              persisted.introWon ? "已押中" : "已揭晓"
            }`
          : "尚未提交押注"
      }；当前探究赛场「${ARENA_DATASET_META[exploreDataset].label}」（${exploreRun.results.length} 个算法）：冠军为 ${exploreRun.leader.label}（Acc ${exploreRun.leader.metrics.accuracy.toFixed(1)}% / F1 ${exploreRun.leader.metrics.f1.toFixed(1)}% / 训练-测试差 ${exploreRun.leader.metrics.overfitGap.toFixed(1)}%）；双月牙对照：逻辑回归 F1 ${f1Of("logistic").toFixed(1)}% vs KNN F1 ${f1Of("knn").toFixed(1)}% vs RBF-SVM F1 ${f1Of("svm").toFixed(1)}%。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
      section2: `【实测数据】不平衡数据多数类基线：Acc ${majorityBaseline(getArenaDataset("imbalanced")).accuracy.toFixed(0)}% / F1 0%；高噪 KNN 复杂度对照：K=1 过拟合差 ${complexitySamples[0].metrics.overfitGap.toFixed(1)}% → K=45 过拟合差 ${complexitySamples[2].metrics.overfitGap.toFixed(1)}%；闯关 1 算法经纪人：${
        persisted.game1Won ? "3 客户已通关" : "待通关"
      }；闯关 2 高噪调参：${
        persisted.game2Best
          ? `已通关（K=${persisted.game2Best.k}, F1 ${persisted.game2Best.f1.toFixed(1)}%, 差 ${persisted.game2Best.gap.toFixed(1)}%）`
          : "待通关"
      }；评估台账（${persisted.labLogs.length} 组）：${labLines}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
      section3: `【实测数据】Python 编程已通关 ${persisted.passedPythonLevels.length}/3 关；竞技场评估台累计记录 ${persisted.labLogs.length} 组对照${
        persisted.bestLab
          ? `（最高 F1 ${persisted.bestLab.f1}% · CV ${persisted.bestLab.cvMean}%±${persisted.bestLab.cvStd}%，对应 ${persisted.bestLab.summary}）`
          : ""
      }。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们总结的算法选型依据与避坑要点）`,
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
        coreQuestion={ARENA_CORE_QUESTION}
        worksheet={buildMlLessonWorksheet("arena", {
          draft: persisted.reportDraft,
          cards: reportCards,
          passedPythonLevels: persisted.passedPythonLevels,
          quizQuestions: ARENA_QUIZ_QUESTIONS,
          quizAnswers: persisted.quizAnswers,
        })}
        rightSlot={
          <span className="hidden rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] xl:inline-flex">
            第 11 课 · 算法竞技场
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
              <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-5">
                <div className="space-y-1">
                  <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                    01 · 情景引入（约 4 分钟）
                  </span>
                  <h2 className="m-0 text-2xl font-semibold text-[var(--ws-color-text)]">
                    算法世界杯：押一个会在双月牙上翻车的模型
                  </h2>
                  <p className="m-0 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                    押注双月牙上最易翻车的模型，揭晓真实 <MathFormula tex="F_1" /> 榜并看换数据后冠军如何易主。
                  </p>
                </div>
                <ConceptTipPopover
                  label="什么是归纳偏置？"
                  title="为什么不同算法会挑数据？"
                  align="right"
                >
                  <p className="m-0">
                    每种算法天生擅长不同形状的分界线（归纳偏置）：逻辑回归画直线、决策树画轴对齐折线、KNN 看局部邻居、RBF-SVM 画平滑曲线。
                  </p>
                  <p className="m-0">
                    数据几何结构一变，原来的冠军就会瞬间垫底——这就是<strong>没有免费午餐</strong>。
                  </p>
                </ConceptTipPopover>
              </header>

              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-6">
                  <DatasetMiniSvg
                    dataset={getArenaDataset("moons")}
                    title="双月牙数据：直线切不开"
                  />
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {introRun.results.map((result) => {
                      const selected = persisted.introPick === result.algorithm;
                      const meta = ARENA_ALGORITHM_META[result.algorithm];
                      return (
                        <button
                          key={`intro-pick-${result.algorithm}`}
                          type="button"
                          onClick={() =>
                            setPersisted((prev) => ({
                              ...prev,
                              introPick: result.algorithm,
                            }))
                          }
                          className={cn(
                            "rounded-lg border p-2.5 text-left",
                            selected
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] hover:border-[var(--ws-color-primary)]",
                          )}
                        >
                          <span className="block text-[var(--ws-color-text)]">{meta.label}</span>
                          <span className="block text-xs font-normal text-[var(--ws-color-text-tertiary)]">
                            {meta.bias}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <Button
                    type="button"
                    onClick={handleIntroSubmit}
                    disabled={!persisted.introPick}
                    className="h-9 w-full gap-1.5 text-xs"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{persisted.introSubmitted ? "重新揭晓排行榜" : "提交押注并揭晓真实 F1"}</span>
                  </Button>
                </div>

                <div className="space-y-4 lg:col-span-6">
                  {persisted.introSubmitted && (
                    <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
                      <div className="font-semibold text-[var(--ws-color-text)]">
                        双月牙真实排行榜
                      </div>
                      {introRun.results.map((result) => (
                        <div
                          key={`intro-result-${result.algorithm}`}
                          className={cn(
                            "flex items-center justify-between rounded-lg px-3 py-2",
                            result.algorithm === introLoser.algorithm
                              ? "bg-[var(--ws-color-error-soft)]"
                              : "bg-[var(--ws-color-surface-2)]",
                          )}
                        >
                          <span>{result.label}</span>
                          <span className="font-mono tabular-nums">
                            Acc {result.metrics.accuracy.toFixed(1)}% · F1{" "}
                            {result.metrics.f1.toFixed(1)}%
                          </span>
                        </div>
                      ))}
                      <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
                        逻辑回归只能一刀切直线，遇到弯月牙必翻车；KNN 与 RBF-SVM 可贴合弯曲边界。
                      </p>
                    </div>
                  )}

                  <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      换数据，冠军就换人（预演 4 个代表算法）
                    </div>
                    <div className="space-y-1.5">
                      {previewRuns.map((run) => (
                        <div
                          key={`preview-${run.dataset.key}`}
                          className="flex items-center justify-between rounded bg-[var(--ws-color-surface-2)] px-2.5 py-1.5"
                        >
                          <span>{run.dataset.name}</span>
                          <span className="font-mono tabular-nums text-[var(--ws-color-primary)]">
                            {run.leader.label} · F1 {run.leader.metrics.f1.toFixed(1)}%
                          </span>
                        </div>
                      ))}
                    </div>
                    <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
                      数据分布、噪声与类别比例变化，冠军就会随之换人。
                    </p>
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
                    五个算法同场竞技：换数据、换参数、看谁真正稳
                  </h2>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setExploreDataset("moons");
                    setSelectedAlgorithms([...ARENA_ALGORITHM_KEYS]);
                    setParams({ ...ARENA_DEFAULT_PARAMS });
                    setSelectedAlgorithm("knn");
                  }}
                  className="h-8 gap-1.5 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>恢复默认赛场</span>
                </Button>
              </header>

              <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {ARENA_DATASET_KEYS.map((key) => (
                      <button
                        key={`dataset-${key}`}
                        type="button"
                        onClick={() => setExploreDataset(key)}
                        className={cn(
                          "rounded-md border px-3 py-1.5 text-xs font-medium",
                          exploreDataset === key
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {ARENA_DATASET_META[key].label}
                      </button>
                    ))}
                  </div>
                  <span className="font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)]">
                    训练 {exploreRun.dataset.trainCount} / 测试 {exploreRun.dataset.testCount} · 正类 {exploreRun.dataset.positiveRatioPct.toFixed(0)}%
                  </span>
                </div>
                <p className="m-0 mt-2 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                  <strong>{exploreRun.dataset.name}：</strong>
                  {exploreRun.dataset.desc} {exploreRun.dataset.story}
                </p>
              </div>

              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                  <ArenaBoundarySvg
                    dataset={exploreRun.dataset}
                    result={selectedResult}
                    title={`${selectedResult.label} 的决策边界`}
                  />
                </div>

                <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 lg:col-span-5">
                  <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                    参赛算法（至少保留一个）
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {ARENA_ALGORITHM_KEYS.map((algorithm) => {
                      const meta = ARENA_ALGORITHM_META[algorithm];
                      const active = selectedAlgorithms.includes(algorithm);
                      return (
                        <button
                          key={`algo-${algorithm}`}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleAlgorithm(algorithm)}
                          className={cn(
                            "rounded-md border px-2.5 py-2 text-left text-xs",
                            active
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          <span className="block">{meta.label}</span>
                          <span className="block text-xs font-normal opacity-75">
                            {meta.bias}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-2 border-t border-[var(--ws-color-border-secondary)] pt-3">
                    <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                      参数（会重训所有参赛算法）
                    </div>
                    {(
                      [
                        { key: "knnK" as const, algo: "knn" as const, label: "KNN 的 K", value: params.knnK },
                        { key: "treeDepth" as const, algo: "tree" as const, label: "决策树深度", value: params.treeDepth },
                        { key: "svmGamma" as const, algo: "svm" as const, label: "RBF-SVM γ", value: params.svmGamma },
                      ]
                    ).map((item) => {
                      const enabled = selectedAlgorithms.includes(item.algo);
                      return (
                        <label
                          key={item.key}
                          className={cn(
                            "block space-y-1 text-xs",
                            !enabled && "opacity-50",
                          )}
                        >
                          <div className="flex justify-between">
                            <span>{item.label}</span>
                            <span className="font-mono font-bold tabular-nums">{item.value}</span>
                          </div>
                          <input
                            type="range"
                            aria-label={`${item.label}滑块`}
                            disabled={!enabled}
                            min={PARAM_RANGES[item.key].min}
                            max={PARAM_RANGES[item.key].max}
                            step={PARAM_RANGES[item.key].step}
                            value={item.value}
                            onChange={(event) =>
                              handleParam(item.key, Number(event.target.value))
                            }
                            className="w-full accent-[var(--ws-color-primary)] disabled:cursor-not-allowed"
                          />
                        </label>
                      );
                    })}
                  </div>

                  <div className="space-y-1 border-t border-[var(--ws-color-border-secondary)] pt-3 text-xs">
                    <div className="flex items-center justify-between font-semibold text-[var(--ws-color-text)]">
                      <span>当前赛场冠军</span>
                      <span className="text-[var(--ws-color-primary)]">{exploreRun.leader.label}</span>
                    </div>
                    <div className="font-mono tabular-nums text-[var(--ws-color-text-secondary)]">
                      F1 {exploreRun.leader.metrics.f1.toFixed(1)}% · Acc {exploreRun.leader.metrics.accuracy.toFixed(1)}%
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                {exploreRun.results.map((result) => (
                  <button
                    key={`thumb-card-${result.algorithm}`}
                    type="button"
                    onClick={() => setSelectedAlgorithm(result.algorithm)}
                    className={cn(
                      "space-y-1 rounded-lg border p-2 text-left",
                      selectedResult.algorithm === result.algorithm
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] hover:border-[var(--ws-color-primary)]",
                    )}
                  >
                    <ArenaThumbnailSvg
                      dataset={exploreRun.dataset}
                      result={result}
                      selected={selectedResult.algorithm === result.algorithm}
                    />
                    <div className="flex items-center justify-between gap-1 text-xs">
                      <span className="truncate font-semibold text-[var(--ws-color-text)]">
                        {ARENA_ALGORITHM_META[result.algorithm].short}
                      </span>
                      <span className="font-mono tabular-nums text-[var(--ws-color-primary)]">
                        F1 {result.metrics.f1.toFixed(0)}%
                      </span>
                    </div>
                  </button>
                ))}
              </div>

              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                      测试集成绩榜（按 <MathFormula tex="F_1" /> 排序）
                    </div>
                    <ConceptTipPopover
                      label="指标速查"
                      title="成绩榜指标怎么看？"
                      align="right"
                    >
                      <p className="m-0">
                        <strong><MathFormula tex="F_1 = \frac{2PR}{P+R}" /></strong>：兼顾精确率与召回率，防止不平衡数据里全猜多数类浑水摸鱼。
                      </p>
                      <p className="m-0">
                        <strong>训练-测试差 <MathFormula tex="\Delta_{\text{overfit}}" /></strong>：训练准确率减测试准确率，越大说明越容易死背噪点。
                      </p>
                    </ConceptTipPopover>
                  </div>
                  <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[var(--ws-color-border-secondary)] text-left text-[var(--ws-color-text-tertiary)]">
                        <th className="py-1.5 pr-2 font-medium">算法</th>
                        <th className="py-1.5 pr-2 text-right font-medium">Acc</th>
                        <th className="py-1.5 pr-2 text-right font-medium">Precision</th>
                        <th className="py-1.5 pr-2 text-right font-medium">Recall</th>
                        <th className="py-1.5 pr-2 text-right font-medium">F1</th>
                        <th className="py-1.5 text-right font-medium">训练-测试差</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono tabular-nums">
                      {exploreRun.results.map((result) => (
                        <tr
                          key={`rank-${result.algorithm}`}
                          tabIndex={0}
                          title="点击或按 Enter 查看该算法的决策边界"
                          onClick={() => setSelectedAlgorithm(result.algorithm)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              setSelectedAlgorithm(result.algorithm);
                            }
                          }}
                          className={cn(
                            "cursor-pointer border-b border-[var(--ws-color-border-secondary)] last:border-0",
                            selectedResult.algorithm === result.algorithm
                              ? "bg-[var(--ws-color-primary-soft)] font-semibold"
                              : "hover:bg-[var(--ws-color-surface-2)]",
                          )}
                        >
                          <td className="py-1.5 pr-2 font-sans text-[var(--ws-color-text)]">
                            {result.algorithm === exploreRun.leader.algorithm ? "★ " : ""}
                            {ARENA_ALGORITHM_META[result.algorithm].short}
                          </td>
                          <td className="py-1.5 pr-2 text-right">{result.metrics.accuracy.toFixed(1)}</td>
                          <td className="py-1.5 pr-2 text-right">{result.metrics.precision.toFixed(1)}</td>
                          <td className="py-1.5 pr-2 text-right">{result.metrics.recall.toFixed(1)}</td>
                          <td className="py-1.5 pr-2 text-right text-[var(--ws-color-primary)]">
                            {result.metrics.f1.toFixed(1)}
                          </td>
                          <td className="py-1.5 text-right text-[var(--ws-color-text-tertiary)]">
                            {result.metrics.overfitGap.toFixed(1)}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-tertiary)]">
                        <td className="py-1.5 pr-2 font-sans">全猜同一类基线</td>
                        <td className="py-1.5 pr-2 text-right">
                          {exploreRun.majorityBaseline.accuracy.toFixed(1)}
                        </td>
                        <td className="py-1.5 pr-2 text-right">
                          {exploreRun.majorityBaseline.precision.toFixed(1)}
                        </td>
                        <td className="py-1.5 pr-2 text-right">
                          {exploreRun.majorityBaseline.recall.toFixed(1)}
                        </td>
                        <td className="py-1.5 pr-2 text-right">
                          {exploreRun.majorityBaseline.f1.toFixed(1)}
                        </td>
                        <td className="py-1.5 text-right">—</td>
                      </tr>
                    </tbody>
                  </table>
                  </div>
                  <p className="m-0 text-xs leading-relaxed text-[var(--ws-color-text-tertiary)]">
                    不平衡数据下全猜多数类 Acc 可达 85%，但 <MathFormula tex="F_1 = 0" />——切到「不平衡」亲自验证。
                  </p>
                </div>

                <label className="block space-y-1.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs lg:col-span-5">
                  <span className="font-semibold text-[var(--ws-color-text)]">小组发现与猜想记录：</span>
                  <textarea
                    rows={5}
                    value={persisted.exploreGuess}
                    onChange={(event) =>
                      setPersisted((prev) => ({
                        ...prev,
                        exploreGuess: event.target.value,
                      }))
                    }
                    placeholder="记录换数据集后冠军的变化、K/深度/γ 对边界的影响、Accuracy 与 F1 的差异……"
                    className="w-full rounded-md border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs focus:border-[var(--ws-color-primary)] focus:bg-[var(--ws-color-surface)] focus:outline-none"
                  />
                  <span className="block text-xs leading-relaxed text-[var(--ws-color-text-tertiary)]">
                    红圈为测试集分错点；训练集分对不代表测试集稳。
                  </span>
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
                  4 页互动图解：数据性格 → 边界复杂度 → 指标陷阱 → 交叉验证
                </h2>
              </header>

              <div className="grid gap-2 sm:grid-cols-4">
                {[
                  "1. 五种数据性格与冠军榜",
                  "2. 边界复杂度：K 与过拟合",
                  "3. Accuracy 陷阱与不平衡",
                  "4. 交叉验证与选型流程",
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
                  <div className="space-y-3 lg:col-span-5">
                    <DatasetMiniSvg
                      dataset={getArenaDataset(theoryDataset)}
                      title={`${ARENA_DATASET_META[theoryDataset].label}：${ARENA_DATASET_META[theoryDataset].desc}`}
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {ARENA_DATASET_KEYS.map((key) => (
                        <button
                          key={`theory-dataset-${key}`}
                          type="button"
                          onClick={() => setTheoryDataset(key)}
                          className={cn(
                            "rounded border px-2 py-1 text-xs",
                            theoryDataset === key
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {ARENA_DATASET_META[key].short}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-3 lg:col-span-7">
                    <MathFormulaCard
                      label="算法选型三大核心标尺"
                      tex={String.raw`F_1 = \frac{2PR}{P+R}, \quad \Delta_{\text{overfit}} = \operatorname{Acc}_{\text{train}} - \operatorname{Acc}_{\text{test}}, \quad \bar{s}_{\text{CV}} \pm \sigma_{\text{CV}}`}
                      plainExplain="选算法不能只看准确率：不平衡看 F1、防过拟合看训练-测试差、防抽样运气看 K 折交叉验证均值与波动。"
                      legend={[
                        { tex: String.raw`F_1`, meaning: "精确率 P 与召回率 R 的调和平均" },
                        { tex: String.raw`\Delta_{\text{overfit}}`, meaning: "训练集与测试集准确率之差（过拟合差）" },
                        { tex: String.raw`\bar{s}_{\text{CV}} \pm \sigma_{\text{CV}}`, meaning: "K 折交叉验证的平均得分与标准差波动" },
                      ]}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs text-[var(--ws-color-text-secondary)]">
                      <span>
                        <strong>没有免费午餐：</strong>不存在通吃所有分布的万能模型，必须让数据说话。
                      </span>
                      <ConceptTipPopover
                        label="五类算法偏置速查"
                        title="不同算法的归纳偏置"
                        align="right"
                      >
                        <ul className="m-0 list-disc space-y-1 pl-4">
                          <li><strong>逻辑回归：</strong>画单一线性边界，线性可分快且稳。</li>
                          <li><strong>决策树：</strong>轴对齐阶梯切分，可解释强但过深易过拟合。</li>
                          <li><strong>KNN：</strong>局部邻居投票，弯曲灵活但对噪声与量纲敏感。</li>
                          <li><strong>朴素贝叶斯：</strong>假设特征条件独立，极快且抗小样本过拟合。</li>
                          <li><strong>RBF-SVM：</strong>核技巧映射高维，擅长平滑非线性边界。</li>
                        </ul>
                      </ConceptTipPopover>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[var(--ws-color-border-secondary)] text-left text-[var(--ws-color-text-tertiary)]">
                            <th className="px-2.5 py-2 font-medium">数据集</th>
                            <th className="px-2.5 py-2 font-medium">预演冠军</th>
                            <th className="px-2.5 py-2 text-right font-medium">Accuracy</th>
                            <th className="px-2.5 py-2 text-right font-medium">F1</th>
                          </tr>
                        </thead>
                        <tbody className="font-mono tabular-nums">
                          {arenaRuns.map((run) => (
                            <tr
                              key={`winner-${run.dataset.key}`}
                              className={cn(
                                "border-b border-[var(--ws-color-border-secondary)] last:border-0",
                                theoryDataset === run.dataset.key
                                  ? "bg-[var(--ws-color-primary-soft)] font-semibold"
                                  : "",
                              )}
                            >
                              <td className="px-2.5 py-2 font-sans text-[var(--ws-color-text)]">
                                {run.dataset.name}
                              </td>
                              <td className="px-2.5 py-2 font-sans text-[var(--ws-color-primary)]">
                                {run.leader.label}
                              </td>
                              <td className="px-2.5 py-2 text-right">
                                {run.leader.metrics.accuracy.toFixed(1)}
                              </td>
                              <td className="px-2.5 py-2 text-right">
                                {run.leader.metrics.f1.toFixed(1)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                      当前选择：<strong>{theoryRun.dataset.name}</strong>。{theoryRun.dataset.story}
                    </div>
                  </div>
                </div>
              )}

              {theoryTab === 0 && (
                <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                  <div className="text-sm font-semibold text-[var(--ws-color-text)]">
                    全课程算法地图（第 0～11 课）：先判任务与反馈，再选算法与指标
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    {[
                      {
                        title: "序章 · 是否用 AI",
                        lessons: "第 0 课：规则 vs 机器学习",
                        rule: "规则明确直接写条件；难写规则且有样本时交给 ML，并用热力图查作弊。",
                      },
                      {
                        title: "监督学习 · 有标签",
                        lessons: "第 1～6 课：KNN / 回归 / 贝叶斯 / 树 / SVM",
                        rule: "看边界形状、概率需求与可解释性，用 Acc / Recall / F1 评估。",
                      },
                      {
                        title: "无监督学习 · 无标签",
                        lessons: "第 7～8 课：K-Means / DBSCAN / PCA",
                        rule: "看簇密度形状或降维需求，用轮廓系数与方差保留率评估。",
                      },
                      {
                        title: "强化学习 · 奖励反馈",
                        lessons: "第 9 课：Q-Learning",
                        rule: "无标准答案只有奖惩，权衡探索率、折扣视野与奖励防作弊。",
                      },
                      {
                        title: "经典应用与收官",
                        lessons: "第 10～11 课：协同过滤 / 算法竞技场",
                        rule: "平衡准确度与多样性；用交叉验证调参并在独立测试集验收。",
                      },
                    ].map((item) => (
                      <div
                        key={item.title}
                        className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed"
                      >
                        <div className="font-semibold text-[var(--ws-color-primary)]">
                          {item.title}
                        </div>
                        <div className="mt-1 text-[var(--ws-color-text)]">{item.lessons}</div>
                        <div className="mt-1 text-[var(--ws-color-text-secondary)]">{item.rule}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {theoryTab === 1 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-3 lg:col-span-7">
                    <ArenaBoundarySvg
                      dataset={getArenaDataset("noisy")}
                      result={complexityResult}
                      title={`高噪数据 · KNN K=${complexityK} 的边界`}
                      subtitle="K=1 只信最近邻居，训练集几乎全对；K 增大后边界变平滑，过拟合差下降。"
                    />
                    <label className="block space-y-1 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs">
                      <div className="flex justify-between">
                        <span className="font-semibold text-[var(--ws-color-text)]">拖动 K</span>
                        <span className="font-mono font-bold tabular-nums">{complexityK}</span>
                      </div>
                      <input
                        type="range"
                        aria-label="理论页 KNN K 滑块"
                        min="1"
                        max="61"
                        step="2"
                        value={complexityK}
                        onChange={(event) => setComplexityK(Number(event.target.value))}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                    </label>
                  </div>
                  <div className="space-y-3 lg:col-span-5">
                    <MathFormulaCard
                      label="过拟合差（泛化差距）"
                      tex={String.raw`\Delta_{\text{overfit}} = \operatorname{Acc}_{\text{train}} - \operatorname{Acc}_{\text{test}}`}
                      plainExplain="训练集极高但测试集骤降即过拟合（死背噪点）；增大 K 平滑边界可收窄差距，但过大也会欠拟合。"
                      legend={[
                        { tex: String.raw`\operatorname{Acc}_{\text{train}}`, meaning: "模型在已见过训练样本上的准确率" },
                        { tex: String.raw`\operatorname{Acc}_{\text{test}}`, meaning: "模型在未知测试样本上的真实准确率" },
                      ]}
                    />
                    <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">训练准确率</div>
                        <div className="mt-0.5 text-base font-bold">
                          {complexityResult.metrics.trainAccuracy.toFixed(1)}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">测试准确率</div>
                        <div className="mt-0.5 text-base font-bold text-[var(--ws-color-primary)]">
                          {complexityResult.metrics.accuracy.toFixed(1)}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">过拟合差</div>
                        <div
                          className={cn(
                            "mt-0.5 text-base font-bold",
                            complexityResult.metrics.overfitGap > 15
                              ? "text-[var(--ws-color-error)]"
                              : "text-[var(--ws-color-success)]",
                          )}
                        >
                          {complexityResult.metrics.overfitGap.toFixed(1)}%
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {complexitySamples.map((sample) => (
                        <div key={`complexity-${sample.params.knnK}`} className="space-y-1">
                          <ArenaThumbnailSvg
                            dataset={getArenaDataset("noisy")}
                            result={sample}
                            selected={sample.params.knnK === complexityK}
                          />
                          <div className="text-center text-xs">
                            <div className="font-mono font-semibold">K={sample.params.knnK}</div>
                            <div className="text-[var(--ws-color-text-tertiary)]">
                              测试 {sample.metrics.accuracy.toFixed(0)}%
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                    <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                      <MathFormula tex="K=1" /> 死背噪点高方差过拟合；适度增大 <MathFormula tex="K" /> 收窄过拟合差，但过大也会抹平结构欠拟合。
                    </p>
                  </div>
                </div>
              )}

              {theoryTab === 2 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-3 lg:col-span-6">
                    <div className="flex flex-wrap gap-1.5">
                      {imbalanceRun.results.map((result) => (
                        <button
                          key={`imb-${result.algorithm}`}
                          type="button"
                          onClick={() => setImbalanceAlgorithm(result.algorithm)}
                          className={cn(
                            "rounded border px-2 py-1 text-xs",
                            imbalanceAlgorithm === result.algorithm
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {ARENA_ALGORITHM_META[result.algorithm].short}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {confusionRows(imbalanceResult.metrics).map((row) => (
                        <div
                          key={row.key}
                          className={cn(
                            "rounded-lg p-2.5 text-xs",
                            row.tone === "success"
                              ? "bg-[var(--ws-color-success-soft)]"
                              : row.tone === "error"
                                ? "bg-[var(--ws-color-error-soft)]"
                                : row.tone === "warning"
                                  ? "bg-[var(--ws-color-warning-soft)]"
                                  : "bg-[var(--ws-color-primary-soft)]",
                          )}
                        >
                          <div className="text-[var(--ws-color-text-secondary)]">{row.label}</div>
                          <div className="mt-0.5 font-mono text-lg font-bold tabular-nums">{row.value}</div>
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">Accuracy</div>
                        <div className="mt-0.5 text-base font-bold">
                          {imbalanceResult.metrics.accuracy.toFixed(1)}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">F1</div>
                        <div className="mt-0.5 text-base font-bold text-[var(--ws-color-primary)]">
                          {imbalanceResult.metrics.f1.toFixed(1)}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">Recall</div>
                        <div className="mt-0.5 text-base font-bold">
                          {imbalanceResult.metrics.recall.toFixed(1)}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">Precision</div>
                        <div className="mt-0.5 text-base font-bold">
                          {imbalanceResult.metrics.precision.toFixed(1)}%
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-3 lg:col-span-6">
                    <MathFormulaCard
                      label="不平衡指标：精确率 · 召回率 · F1"
                      tex={String.raw`P = \frac{TP}{TP + FP}, \quad R = \frac{TP}{TP + FN}, \quad F_1 = \frac{2PR}{P + R}`}
                      plainExplain="全猜多数类时 TP=0，尽管 Accuracy 可达 85%，但 Recall=0 且 F1=0，直接揭穿废品模型。"
                      legend={[
                        { tex: String.raw`P`, meaning: "精确率 Precision：预测为正中真为正的比例" },
                        { tex: String.raw`R`, meaning: "召回率 Recall：真实为正中被抓出的比例" },
                        { tex: String.raw`F_1`, meaning: "P 与 R 的调和平均，任一项为 0 则整体为 0" },
                      ]}
                    />
                    <div className="rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] p-3 text-xs leading-relaxed text-[var(--ws-color-text)]">
                      <strong>多数类基线：</strong>Accuracy{" "}
                      {imbalanceRun.majorityBaseline.accuracy.toFixed(1)}%，
                      <MathFormula tex={`F_1 = ${imbalanceRun.majorityBaseline.f1.toFixed(1)}\\%`} />
                      ——全猜多数类看似高分，却漏掉全部少数类。
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[var(--ws-color-border-secondary)] text-left text-[var(--ws-color-text-tertiary)]">
                            <th className="px-2.5 py-2 font-medium">模型</th>
                            <th className="px-2.5 py-2 text-right font-medium">Acc</th>
                            <th className="px-2.5 py-2 text-right font-medium">Recall</th>
                            <th className="px-2.5 py-2 text-right font-medium">F1</th>
                          </tr>
                        </thead>
                        <tbody className="font-mono tabular-nums">
                          {imbalanceRun.results.map((result) => (
                            <tr
                              key={`imb-row-${result.algorithm}`}
                              className={cn(
                                "border-b border-[var(--ws-color-border-secondary)] last:border-0",
                                imbalanceAlgorithm === result.algorithm
                                  ? "bg-[var(--ws-color-primary-soft)] font-semibold"
                                  : "",
                              )}
                            >
                              <td className="px-2.5 py-2 font-sans">
                                {ARENA_ALGORITHM_META[result.algorithm].short}
                              </td>
                              <td className="px-2.5 py-2 text-right">
                                {result.metrics.accuracy.toFixed(1)}
                              </td>
                              <td className="px-2.5 py-2 text-right">
                                {result.metrics.recall.toFixed(1)}
                              </td>
                              <td className="px-2.5 py-2 text-right text-[var(--ws-color-primary)]">
                                {result.metrics.f1.toFixed(1)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                      漏诊贵盯 Recall，误报贵盯 Precision，二者兼顾看 <MathFormula tex="F_1" />。
                    </p>
                  </div>
                </div>
              )}

              {theoryTab === 3 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-3 lg:col-span-7">
                    <div className="flex flex-wrap gap-1.5">
                      {(["moons", "circles", "imbalanced"] as ArenaDatasetKey[]).map((key) => (
                        <button
                          key={`cv-dataset-${key}`}
                          type="button"
                          onClick={() => setCvDataset(key)}
                          className={cn(
                            "rounded border px-2 py-1 text-xs",
                            cvDataset === key
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {ARENA_DATASET_META[key].short}
                        </button>
                      ))}
                    </div>
                    <CrossValidationBarsSvg cv={cvResult} />
                  </div>
                  <div className="space-y-3 lg:col-span-5">
                    <MathFormulaCard
                      label="K 折交叉验证均值与波动"
                      tex={String.raw`\bar{s}_{\text{CV}} = \frac{1}{K}\sum_{k=1}^{K} s_k, \qquad \sigma_{\text{CV}} = \sqrt{\frac{1}{K}\sum_{k=1}^{K}(s_k - \bar{s}_{\text{CV}})^2}`}
                      plainExplain="轮换把数据分成 K 折验证，同时评估平均实力（均值）与稳定性（标准差），避免单次划分碰运气。"
                      legend={[
                        { tex: String.raw`s_k`, meaning: "第 k 折作为验证集时的模型得分" },
                        { tex: String.raw`\bar{s}_{\text{CV}}`, meaning: "K 折验证平均得分" },
                        { tex: String.raw`\sigma_{\text{CV}}`, meaning: "各折得分标准差，越小越稳定" },
                      ]}
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {(["knn", "logistic", "tree", "svm"] as ArenaAlgorithmKey[]).map(
                        (algorithm) => (
                          <button
                            key={`cv-algo-${algorithm}`}
                            type="button"
                            onClick={() => setCvAlgorithm(algorithm)}
                            className={cn(
                              "rounded border px-2 py-1 text-xs",
                              cvAlgorithm === algorithm
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            {ARENA_ALGORITHM_META[algorithm].short}
                          </button>
                        ),
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">CV 均值</div>
                        <div className="mt-0.5 text-base font-bold text-[var(--ws-color-primary)]">
                          {cvResult.meanAccuracy.toFixed(1)}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">波动 σ</div>
                        <div className="mt-0.5 text-base font-bold">
                          {cvResult.stdAccuracy.toFixed(1)}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">平均 F1</div>
                        <div className="mt-0.5 text-base font-bold">
                          {cvResult.meanF1.toFixed(1)}%
                        </div>
                      </div>
                    </div>
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                      <strong>负责任选型 5 步：</strong>
                      <ol className="m-0 mt-1 list-decimal space-y-0.5 pl-4">
                        <li>先定业务代价（漏诊 vs 误报）再选指标。</li>
                        <li>训练集训练、验证集调参，绝不偷看测试集。</li>
                        <li>用 <MathFormula tex="K" /> 折交叉验证看均值与波动 <MathFormula tex="\sigma" />。</li>
                        <li>综合对比 <MathFormula tex="F_1" />、Recall 与过拟合差。</li>
                        <li>最终在独立测试集一次验收，严防数据泄漏。</li>
                      </ol>
                    </div>
                    <p className="m-0 text-xs text-[var(--ws-color-text-tertiary)]">
                      当前过拟合差 {cvResult.overfitGap.toFixed(1)}%；波动 <MathFormula tex="\sigma" /> 越大，选型越不稳。
                    </p>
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
                    双关卡挑战 · 竞技场评估台 · Python 接管
                  </h2>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { key: "game" as const, icon: Gamepad2, label: "闯关挑战双关卡" },
                    { key: "lab" as const, icon: FlaskConical, label: "竞技场评估台" },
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
                      关卡 1 · 算法经纪人（3 客户） {persisted.game1Won ? "✓" : ""}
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
                      关卡 2 · 高噪调参急救 {persisted.game2Won ? "✓" : ""}
                    </button>
                  </div>

                  {gameLevel === 1 ? (
                    <div className="space-y-4">
                      <div className="grid gap-4 lg:grid-cols-3">
                        {ARENA_CASES.map((caseItem) => {
                          const chosen = game1Answers[caseItem.datasetKey];
                          const correct = chosen === caseItem.answerKey;
                          return (
                            <div
                              key={`case-${caseItem.datasetKey}`}
                              className="space-y-2.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs"
                            >
                              <DatasetMiniSvg
                                dataset={getArenaDataset(caseItem.datasetKey)}
                                title={ARENA_DATASET_META[caseItem.datasetKey].label}
                              />
                              <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
                                {caseItem.prompt}
                              </p>
                              <div className="space-y-1.5">
                                {caseItem.options.map((option, optionIndex) => (
                                  <button
                                    key={option.key}
                                    type="button"
                                    onClick={() => handleCaseAnswer(caseItem.datasetKey, option.key)}
                                    className={cn(
                                      "flex w-full items-start gap-2 rounded-md border px-2.5 py-2 text-left",
                                      chosen === option.key && correct
                                        ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] font-semibold"
                                        : chosen === option.key
                                          ? "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)]"
                                          : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)]",
                                    )}
                                  >
                                    <span className="font-mono font-bold">
                                      {String.fromCharCode(65 + optionIndex)}.
                                    </span>
                                    <span>{option.label}</span>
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
                                    ? `方案正确。${caseItem.explanation}`
                                    : "方向再想想：对照上方散点形状与类别比例，这个方案的边界假设或核心指标是否对路？"}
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
                          <span>提交三位客户方案</span>
                        </Button>
                        {persisted.game1Won && (
                          <span className="rounded-lg border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] px-3 py-2 text-xs font-semibold text-[var(--ws-color-text)]">
                            算法经纪人已通关 ✓
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                      <div className="space-y-3 lg:col-span-7">
                        <ArenaBoundarySvg
                          dataset={getArenaDataset("noisy")}
                          result={gameKResult}
                          title={`高噪数据 · KNN K=${gameK}`}
                          subtitle="目标：F1 ≥ 60% 且训练-测试准确率差 ≤ 10%。"
                        />
                      </div>
                      <div className="space-y-3.5 lg:col-span-5">
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                          <strong>目标：</strong>调大 <MathFormula tex="K" /> 消除过拟合碎岛，同时满足{" "}
                          <MathFormula tex="F_1 \ge 60\%" /> 且 <MathFormula tex="\Delta_{\text{overfit}} \le 10\%" />。
                        </div>
                        <label className="block space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span>KNN 邻居数 K</span>
                            <span className="font-mono font-bold tabular-nums">{gameK}</span>
                          </div>
                          <input
                            type="range"
                            aria-label="关卡 2 KNN K 滑块"
                            min="1"
                            max="61"
                            step="2"
                            value={gameK}
                            onChange={(event) => setGameK(Number(event.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </label>
                        <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">F1</div>
                            <div
                              className={cn(
                                "mt-0.5 text-base font-bold",
                                gameKResult.metrics.f1 >= 60
                                  ? "text-[var(--ws-color-success)]"
                                  : "text-[var(--ws-color-error)]",
                              )}
                            >
                              {gameKResult.metrics.f1.toFixed(1)}%
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">训练-测试差</div>
                            <div
                              className={cn(
                                "mt-0.5 text-base font-bold",
                                gameKResult.metrics.overfitGap <= 10
                                  ? "text-[var(--ws-color-success)]"
                                  : "text-[var(--ws-color-error)]",
                              )}
                            >
                              {gameKResult.metrics.overfitGap.toFixed(1)}%
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">测试 Acc</div>
                            <div className="mt-0.5 text-base font-bold">
                              {gameKResult.metrics.accuracy.toFixed(1)}%
                            </div>
                          </div>
                        </div>
                        <Button
                          type="button"
                          onClick={handleSubmitGameK}
                          className="h-9 w-full gap-1.5 text-xs"
                        >
                          <Trophy className="h-3.5 w-3.5" />
                          <span>提交调参方案</span>
                        </Button>
                        {persisted.game2Best && (
                          <div className="rounded-lg border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] p-3 text-xs text-[var(--ws-color-text)]">
                            已通关：K={persisted.game2Best.k} · F1{" "}
                            {persisted.game2Best.f1.toFixed(1)}% · 过拟合差{" "}
                            {persisted.game2Best.gap.toFixed(1)}%。
                          </div>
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
                    <ArenaBoundarySvg
                      dataset={getArenaDataset(labRun.datasetKey)}
                      result={labResult}
                      title="竞技场评估台 · 独立测试集表现（70/30 划分）"
                    />
                    <CrossValidationBarsSvg cv={labCv} />
                    <p className="m-0 text-xs leading-relaxed text-[var(--ws-color-text-tertiary)]">
                      上方为 70/30 独立测试集表现，下方为 5 折交叉验证稳定性，二者不混用。
                    </p>
                  </div>
                  <div className="space-y-3.5 lg:col-span-5">
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-[var(--ws-color-text)]">数据集</div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {ARENA_DATASET_KEYS.map((key) => (
                          <button
                            key={`lab-dataset-${key}`}
                            type="button"
                            onClick={() =>
                              setLabDraft((prev) => ({ ...prev, datasetKey: key }))
                            }
                            className={cn(
                              "rounded-md border px-2.5 py-2 text-left text-xs",
                              labDraft.datasetKey === key
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            {ARENA_DATASET_META[key].label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-[var(--ws-color-text)]">算法</div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {ARENA_ALGORITHM_KEYS.map((algorithm) => (
                          <button
                            key={`lab-algo-${algorithm}`}
                            type="button"
                            onClick={() =>
                              setLabDraft((prev) => ({ ...prev, algorithm }))
                            }
                            className={cn(
                              "rounded-md border px-2.5 py-2 text-left text-xs",
                              labDraft.algorithm === algorithm
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            {ARENA_ALGORITHM_META[algorithm].short}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-2 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs">
                      {(() => {
                        const activeParam =
                          labDraft.algorithm === "knn"
                            ? "knnK"
                            : labDraft.algorithm === "tree"
                              ? "treeDepth"
                              : labDraft.algorithm === "svm"
                                ? "svmGamma"
                                : null;
                        return (
                          <>
                            {(
                              [
                                { key: "knnK" as const, label: "KNN K", value: labDraft.params.knnK },
                                { key: "treeDepth" as const, label: "决策树深度", value: labDraft.params.treeDepth },
                                { key: "svmGamma" as const, label: "RBF-SVM γ", value: labDraft.params.svmGamma },
                              ]
                            ).map((item) => {
                              const enabled = activeParam === item.key;
                              return (
                                <label
                                  key={`lab-param-${item.key}`}
                                  className={cn(
                                    "block space-y-1",
                                    !enabled && "opacity-50",
                                  )}
                                >
                                  <div className="flex justify-between">
                                    <span>{item.label}</span>
                                    <span className="font-mono font-bold tabular-nums">{item.value}</span>
                                  </div>
                                  <input
                                    type="range"
                                    aria-label={`实验台${item.label}滑块`}
                                    disabled={!enabled}
                                    min={PARAM_RANGES[item.key].min}
                                    max={PARAM_RANGES[item.key].max}
                                    step={PARAM_RANGES[item.key].step}
                                    value={item.value}
                                    onChange={(event) =>
                                      setLabDraft((prev) => ({
                                        ...prev,
                                        params: {
                                          ...prev.params,
                                          [item.key]: Number(event.target.value),
                                        },
                                      }))
                                    }
                                    className="w-full accent-[var(--ws-color-primary)] disabled:cursor-not-allowed"
                                  />
                                </label>
                              );
                            })}
                            <p className="m-0 pt-1 text-xs leading-relaxed text-[var(--ws-color-text-tertiary)]">
                              {activeParam === null
                                ? `「${ARENA_ALGORITHM_META[labDraft.algorithm].short}」无需手调超参，可直接重训评估。`
                                : `仅「${ARENA_ALGORITHM_META[labDraft.algorithm].short}」对应超参滑块生效。`}
                            </p>
                          </>
                        );
                      })()}
                    </div>
                    {labDirty && (
                      <p className="m-0 rounded-md bg-[var(--ws-color-warning-soft)] px-2.5 py-1.5 text-xs text-[var(--ws-color-text-secondary)]">
                        参数已修改，点击「重新训练 + 5 折」更新下方结果。
                      </p>
                    )}
                    <div className="grid grid-cols-4 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">Acc</div>
                        <div className="mt-0.5 font-bold">{labResult.metrics.accuracy.toFixed(0)}%</div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">F1</div>
                        <div className="mt-0.5 font-bold text-[var(--ws-color-primary)]">
                          {labResult.metrics.f1.toFixed(0)}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">CV 均值</div>
                        <div className="mt-0.5 font-bold">{labCv.meanAccuracy.toFixed(0)}%</div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">过拟合差</div>
                        <div className="mt-0.5 font-bold">{labResult.metrics.overfitGap.toFixed(0)}%</div>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleRunLab}
                        className="h-9 text-xs"
                      >
                        重新训练 + 5 折
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleLogLab}
                        className="h-9 flex-1 gap-1.5 text-xs"
                      >
                        <BookmarkPlus className="h-3.5 w-3.5" />
                        <span>记入竞技台账</span>
                      </Button>
                    </div>
                    {persisted.labLogs.length > 0 && (
                      <div className="space-y-2 border-t border-[var(--ws-color-border-secondary)] pt-3">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span>竞技台账（{persisted.labLogs.length}）</span>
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
                                F1 {log.f1}% · CV {log.cvMean}%
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                {/* 自由造题压力测试台（考 5 大算法） */}
                <section className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-3">
                    <div className="space-y-1">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ws-color-primary-soft)] px-2.5 py-0.5 font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                        <Sparkles className="h-3 w-3" />
                        <span>自由造题压力测试台（考 5 大算法）</span>
                      </span>
                      <h3 className="m-0 text-base font-semibold text-[var(--ws-color-text)]">
                        叠加高噪、小样本、极端不平衡与量纲畸变，实测 5 大算法抗压榜
                      </h3>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleRunStress}
                        className="h-9 gap-1.5 text-xs font-semibold"
                      >
                        <Trophy className="h-3.5 w-3.5" />
                        <span>5 大算法同场压力开跑</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleLogStressAlgorithm(stressResult.winner.algorithm)}
                        className="h-9 gap-1.5 text-xs"
                      >
                        <BookmarkPlus className="h-3.5 w-3.5" />
                        <span>将冠军成绩记入台账对比 Δ</span>
                      </Button>
                    </div>
                  </div>

                  <div className="grid gap-5 lg:grid-cols-12">
                    <div className="space-y-3.5 text-xs lg:col-span-5">
                      <div className="space-y-1.5">
                        <div className="font-semibold text-[var(--ws-color-text)]">1. 基础几何形状</div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              { key: "moons" as ArenaStressShape, label: "双月牙压测" },
                              { key: "linear" as ArenaStressShape, label: "线性双峰压测" },
                              { key: "circles" as ArenaStressShape, label: "同心圆压测" },
                            ]
                          ).map((opt) => (
                            <button
                              key={`stress-shape-${opt.key}`}
                              type="button"
                              onClick={() =>
                                setStressDraft((prev) => ({ ...prev, baseShape: opt.key }))
                              }
                              className={cn(
                                "rounded-md border px-2 py-1.5 font-medium transition-colors",
                                stressDraft.baseShape === opt.key
                                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                  : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span className="font-semibold text-[var(--ws-color-text)]">
                            2. 噪声强度 <MathFormula tex="\sigma" />
                          </span>
                          <span className="font-mono font-bold tabular-nums text-[var(--ws-color-primary)]">
                            {stressDraft.noiseLevel.toFixed(2)}
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label="压测噪声强度滑块"
                          min="0.1"
                          max="0.65"
                          step="0.05"
                          value={stressDraft.noiseLevel}
                          onChange={(event) =>
                            setStressDraft((prev) => ({
                              ...prev,
                              noiseLevel: Number(event.target.value),
                            }))
                          }
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>

                      <div className="space-y-1.5">
                        <div className="font-semibold text-[var(--ws-color-text)]">
                          3. 样本规模 <MathFormula tex="N" />
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {[80, 140, 200].map((size) => (
                            <button
                              key={`stress-size-${size}`}
                              type="button"
                              onClick={() =>
                                setStressDraft((prev) => ({ ...prev, sampleSize: size }))
                              }
                              className={cn(
                                "rounded-md border px-2 py-1.5 font-mono font-medium",
                                stressDraft.sampleSize === size
                                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                  : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                              )}
                            >
                              {size} 样本
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="font-semibold text-[var(--ws-color-text)]">
                          4. 恶劣工况开关（可叠加）
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setStressDraft((prev) => ({
                                ...prev,
                                extremeImbalance: !prev.extremeImbalance,
                              }))
                            }
                            className={cn(
                              "rounded-lg border px-3 py-2 text-left transition-colors",
                              stressDraft.extremeImbalance
                                ? "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] font-semibold text-[var(--ws-color-text)]"
                                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            <div>极端不平衡（15% 正类）</div>
                            <div className="mt-0.5 font-mono text-[var(--ws-color-text-tertiary)]">
                              {stressDraft.extremeImbalance ? "已开启" : "已关闭"}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setStressDraft((prev) => ({
                                ...prev,
                                scaleStretchX: !prev.scaleStretchX,
                              }))
                            }
                            className={cn(
                              "rounded-lg border px-3 py-2 text-left transition-colors",
                              stressDraft.scaleStretchX
                                ? "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] font-semibold text-[var(--ws-color-text)]"
                                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            <div>量纲放大（X 轴 ×15）</div>
                            <div className="mt-0.5 font-mono text-[var(--ws-color-text-tertiary)]">
                              {stressDraft.scaleStretchX ? "已开启" : "已关闭"}
                            </div>
                          </button>
                        </div>
                      </div>

                      {stressDirty && (
                        <p className="m-0 rounded-md bg-[var(--ws-color-warning-soft)] px-2.5 py-1.5 text-xs text-[var(--ws-color-text-secondary)]">
                          出题条件已修改，点击右上角「5 大算法同场压力开跑」刷新右侧抗压榜。
                        </p>
                      )}

                      <DatasetMiniSvg
                        dataset={stressResult.dataset}
                        title={`当前压测题：${stressResult.summaryLabel}`}
                      />
                    </div>

                    <div className="space-y-3 text-xs lg:col-span-7">
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <div className="rounded-lg border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] p-3">
                          <div className="text-[var(--ws-color-text-secondary)]">本场压测 F1 冠军</div>
                          <div className="mt-1 font-mono text-lg font-bold text-[var(--ws-color-primary)]">
                            {stressResult.winner.short} · F1 {stressResult.winner.f1.toFixed(1)}%
                          </div>
                          <div className="mt-0.5 text-[var(--ws-color-text-secondary)]">
                            Acc {stressResult.winner.accuracy.toFixed(1)}% · 过拟合差{" "}
                            {stressResult.winner.overfitGap.toFixed(1)}%
                          </div>
                        </div>
                        <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3">
                          <div className="text-[var(--ws-color-text-secondary)]">
                            最抗压算法（相对洁净基线 <MathFormula tex="\Delta F_1" />）
                          </div>
                          <div className="mt-1 font-mono text-lg font-bold text-[var(--ws-color-text)]">
                            {stressResult.mostResilient.short} ·{" "}
                            {stressResult.mostResilient.deltaF1 >= 0 ? "+" : ""}
                            {stressResult.mostResilient.deltaF1.toFixed(1)}%
                          </div>
                          <div className="mt-0.5 text-[var(--ws-color-text-secondary)]">
                            洁净基线 {stressResult.mostResilient.baselineF1.toFixed(1)}% → 压测{" "}
                            {stressResult.mostResilient.f1.toFixed(1)}%
                          </div>
                        </div>
                      </div>

                      <div className="overflow-x-auto rounded-lg border border-[var(--ws-color-border-secondary)]">
                        <table className="w-full border-collapse text-left font-mono text-xs tabular-nums">
                          <thead>
                            <tr className="border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] font-sans text-[var(--ws-color-text-tertiary)]">
                              <th className="px-2.5 py-2">抗压排名</th>
                              <th className="px-2.5 py-2">算法</th>
                              <th className="px-2.5 py-2 text-right">压测 F1</th>
                              <th className="px-2.5 py-2 text-right">相对基线 Δ</th>
                              <th className="px-2.5 py-2 text-right">Acc / Recall</th>
                              <th className="px-2.5 py-2 text-right">过拟合差</th>
                              <th className="px-2.5 py-2 text-right">台账</th>
                            </tr>
                          </thead>
                          <tbody>
                            {stressResult.scores.map((row) => (
                              <tr
                                key={`stress-row-${row.algorithm}`}
                                className={cn(
                                  "border-t border-[var(--ws-color-border-secondary)]",
                                  row.rank === 1 && "bg-[var(--ws-color-primary-soft)] font-semibold",
                                )}
                              >
                                <td className="px-2.5 py-2 font-bold">#{row.rank}</td>
                                <td className="px-2.5 py-2 font-sans text-[var(--ws-color-text)]">
                                  {row.short}
                                </td>
                                <td className="px-2.5 py-2 text-right font-bold text-[var(--ws-color-primary)]">
                                  {row.f1.toFixed(1)}%
                                </td>
                                <td
                                  className={cn(
                                    "px-2.5 py-2 text-right font-semibold",
                                    row.deltaF1 >= -5
                                      ? "text-[var(--ws-color-success)]"
                                      : row.deltaF1 <= -15
                                        ? "text-[var(--ws-color-error)]"
                                        : "text-[var(--ws-color-warning)]",
                                  )}
                                >
                                  {row.deltaF1 >= 0 ? "+" : ""}
                                  {row.deltaF1.toFixed(1)}%
                                </td>
                                <td className="px-2.5 py-2 text-right text-[var(--ws-color-text-secondary)]">
                                  {row.accuracy.toFixed(0)}% / {row.recall.toFixed(0)}%
                                </td>
                                <td className="px-2.5 py-2 text-right text-[var(--ws-color-text-secondary)]">
                                  {row.overfitGap.toFixed(1)}%
                                </td>
                                <td className="px-2.5 py-2 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleLogStressAlgorithm(row.algorithm)}
                                    className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 py-0.5 font-sans text-xs text-[var(--ws-color-primary)] hover:border-[var(--ws-color-primary)]"
                                    aria-label={`记录压测 ${row.short} 到台账`}
                                  >
                                    记入
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-[var(--ws-color-text-secondary)]">
                        <span>
                          单独开启「量纲放大（X 轴 ×15）」再开跑，观察哪些算法断崖下跌、哪些纹丝不动。
                        </span>
                        <ConceptTipPopover
                          label="压测观察指南"
                          title="恶劣工况下看什么？"
                          variant="tip"
                          align="right"
                        >
                          <p className="m-0">
                            <strong>量纲放大 ×15：</strong>依赖欧氏距离的 KNN 与 RBF-SVM 会骤降；带标准化的逻辑回归、轴对齐切分的决策树与朴素贝叶斯依然稳健。
                          </p>
                          <p className="m-0">
                            点击表内任意行的「记入」，可在下方台账直接比较各算法的 <MathFormula tex="\Delta F_1" /> 与过拟合差。
                          </p>
                        </ConceptTipPopover>
                      </div>
                    </div>
                  </div>
                </section>

                <LabLogCompareStrip
                  items={labCompareItems}
                  emptyHint="切换数据集、算法或调整超参数，点击「重新训练 + 5 折」后再记入 1 组实验，即可自动对比测试集 F1、5 折 CV 均值、CV 波动与过拟合差的 Δ 变化。"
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
                      纯 Python 手算指标、KNN 邻居投票和 5 折切分；无需外部库，在浏览器 Python 环境直接运行验证。
                    </span>
                  }
                  buildSandboxScript={(userCode) => userCode}
                  runChallengeLabel="运行并验证我的竞技场代码"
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
              courseBadge="机器学习 · 第 11 课"
              lessonTitle="典型算法竞技场：没有永远第一的算法"
              cards={reportCards}
              sectionLabels={[
                "数据性格如何决定算法选择？",
                "指标、复杂度与交叉验证：怎样负责任地选型？",
                "我们学到的机器学习选型心法",
              ]}
              sectionPlaceholders={[
                "记录五种数据集上冠军的变化、逻辑回归在月牙上的翻车、KNN/树/SVM 的边界差异……",
                "对比 Accuracy 与 F1、K 值/树深度/γ 的过拟合差、5 折交叉验证的均值与波动……",
                "写下对没有免费午餐、数据泄漏、业务代价或以后做项目选型的思考……",
              ]}
              draft={persisted.reportDraft}
              onChangeDraft={(next) =>
                setPersisted((prev) => ({ ...prev, reportDraft: next }))
              }
              onGenerateAutoDraft={generateAutoDraft}
              quizQuestions={ARENA_QUIZ_QUESTIONS}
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