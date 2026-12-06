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
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  StepForward,
  Swords,
  Trash2,
  TrendingDown,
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
import { CanteenScatterCanvas, LossLandscapeSvg, MultiLrRaceSvg } from "./RegressionCanvas";
import {
  buildCanteenDataset,
  CANTEEN_PRESET_META,
  computeOlsLine,
  evaluateExtrapolationWarning,
  evaluateLinearMae,
  evaluateLinearMse,
  fitPolynomialRidge,
  predictLinear,
  REGRESSION_PK_ROUNDS,
  REGRESSION_QUIZ_QUESTIONS,
  runGradientDescent,
  sampleLossCurve,
  type CanteenPoint,
  type CanteenPresetKey,
  type RegressionLabLog,
} from "./regressionEngine";
import { useLessonStep, usePersistedLessonState } from "../../../../classroom/useLessonSession";

interface RegressionLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

const STORAGE_KEY = "wangsh_ml_regression_classroom_v1";

const REGRESSION_CORE_QUESTION =
  "预测食堂排队时间时，模型怎样靠「误差正方形」一步步找准最佳拟合线？为什么盲目升阶反而会预测失真？";

interface PersistedRegressionState {
  pkPlayed: boolean;
  pkHumanMae: number;
  pkAiMae: number;
  exploreGuess: string;
  lrTamed: boolean;
  overfitDefused: boolean;
  labLogs: RegressionLabLog[];
  bestTestMse?: number;
  bestSummary?: string;
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const DEFAULT_STATE: PersistedRegressionState = {
  pkPlayed: false,
  pkHumanMae: 0,
  pkAiMae: 0,
  exploreGuess: "",
  lrTamed: false,
  overfitDefused: false,
  labLogs: [],
  passedPythonLevels: [],
  reportDraft: { groupName: "", members: "", section1: "", section2: "", section3: "" },
  quizAnswers: {},
};

const PY_LEVELS: PythonChallengeLevel[] = [
  {
    level: 1,
    title: "计算均方误差 MSE",
    goal: "补全 calc_mse 函数，用平方误差的平均值衡量预测直线好坏。",
    targetHint:
      "思路：循环已经配对好真实值 yt 与预测值 yp，填空处只需算出单点的预测偏差再取平方并累加，函数末尾已统一除以样本数。",
    blankCode: `def calc_mse(y_true, y_pred):
    # 任务：返回均方误差 MSE（浮点数）
    total = 0.0
    for yt, yp in zip(y_true, y_pred):
        total += ___  # 填空：计算单点误差平方
    return total / len(y_true)
`,
    solutionCode: `def calc_mse(y_true, y_pred):
    total = 0.0
    for yt, yp in zip(y_true, y_pred):
        total += (yp - yt) ** 2
    return total / len(y_true)
`,
    buildHarness: (userCode) => `${userCode}

yt = [4.0, 7.5, 12.0]
yp = [4.5, 7.0, 11.0]
ans = calc_mse(yt, yp)
print(f"你的 calc_mse = {ans:.4f}（期望 0.5000）")
if abs(ans - 0.5) < 1e-4:
    print("通关！平方误差既消除了正负抵消，又重点惩罚离谱大错。")
    print("__PASS_LEVEL__")
else:
    print("还没通过，检查是不是忘了平方 ** 2 或除以 len(y_true)。")
`,
  },
  {
    level: 2,
    title: "写出一步梯度下降更新",
    goal: "沿负梯度方向更新斜率 w 与截距 b，让误差朝碗底滑落。",
    targetHint:
      "思路：梯度指向误差上升最快的方向，要让误差下降需沿相反方向迈出「学习率 × 对应梯度」的步长，分别更新斜率与截距。",
    blankCode: `def gd_step(w, b, grad_w, grad_b, lr):
    # 任务：按梯度下降公式返回更新后的 (new_w, new_b)
    new_w = ___
    new_b = ___
    return new_w, new_b
`,
    solutionCode: `def gd_step(w, b, grad_w, grad_b, lr):
    new_w = w - lr * grad_w
    new_b = b - lr * grad_b
    return new_w, new_b
`,
    buildHarness: (userCode) => `${userCode}

nw, nb = gd_step(0.1, 1.0, -2.0, -1.0, 0.05)
print(f"更新后 w={nw:.4f}, b={nb:.4f}（期望 w=0.2000, b=1.0500）")
if abs(nw - 0.2) < 1e-6 and abs(nb - 1.05) < 1e-6:
    print("通关！负梯度方向就是下山最快的方向。")
    print("__PASS_LEVEL__")
else:
    print("方向或步长不对，注意是减去 lr * grad。")
`,
  },
  {
    level: 3,
    title: "驯服学习率：收敛食堂回归模型",
    goal: "选择合适的学习率 lr 与迭代步数 steps，使训练后的 MSE 小于 0.25。",
    targetHint:
      "思路：初始步长过大导致每次更新越过碗底并不断放大；先大幅减小学习率观察 MSE 是否单调下降，再适当增加迭代步数让损失稳步逼近谷底。",
    blankCode: `# 原始参数会让损失函数发散炸飞，请修改它们：
LR = 2.5
STEPS = 10
`,
    solutionCode: `LR = 0.35
STEPS = 60
`,
    buildHarness: (userCode) => `${userCode}

data = [(6,3.1),(11,4.2),(16,5.7),(21,6.5),(27,8.4),(33,9.8),(39,11.1),(45,12.9),(51,14.1),(56,15.6)]
w_norm, b = 1.0, 0.5
for _ in range(int(STEPS)):
    dw = sum(2 * (w_norm * (x / 60) + b - y) * (x / 60) for x, y in data) / len(data)
    db = sum(2 * (w_norm * (x / 60) + b - y) for x, y in data) / len(data)
    w_norm -= LR * dw
    b -= LR * db
mse = sum((w_norm * (x / 60) + b - y) ** 2 for x, y in data) / len(data)
print(f"LR={LR}, STEPS={STEPS} => 斜率 w={w_norm/60:.4f}, 截距 b={b:.2f}, MSE={mse:.4f}")
if mse < 0.25:
    print("通关！你成功驯服了梯度下降，精准预测食堂排队时长。")
    print("__PASS_LEVEL__")
else:
    print("MSE 仍高于 0.25（或已发散），调小 LR 并适当增加 STEPS 试试！")
`,
  },
];

const SANDBOX_TEMPLATES: PythonSandboxTemplate[] = [
  {
    id: "gd-compare",
    label: "三种学习率对比",
    code: `# 对比慢爬 / 丝滑收敛 / 炸飞三种学习率
for lr in [0.005, 0.3, 2.2]:
    w, b = 1.0, 0.5
    for step in range(25):
        dw = sum(2 * (w * (x/60) + b - y) * (x/60) for x, y in CANTEEN_TRAIN) / len(CANTEEN_TRAIN)
        db = sum(2 * (w * (x/60) + b - y) for x, y in CANTEEN_TRAIN) / len(CANTEEN_TRAIN)
        w -= lr * dw
        b -= lr * db
        if abs(w) > 100:
            print(f"LR={lr:<5} -> 第 {step+1} 步发散炸飞！")
            break
    else:
        mse = sum((w * (x/60) + b - y)**2 for x, y in CANTEEN_TRAIN) / len(CANTEEN_TRAIN)
        print(f"LR={lr:<5} -> 25步后 w={w/60:.3f}, b={b:.2f}, MSE={mse:.3f}")
`,
  },
  {
    id: "predict-canteen",
    label: "自定义预测中午排队",
    code: `# 用梯度下降训好模型，预测不同人数时的等待时间
w, b = 1.0, 0.5
for _ in range(80):
    dw = sum(2 * (w * (x/60) + b - y) * (x/60) for x, y in CANTEEN_TRAIN) / len(CANTEEN_TRAIN)
    db = sum(2 * (w * (x/60) + b - y) for x, y in CANTEEN_TRAIN) / len(CANTEEN_TRAIN)
    w -= 0.35 * dw
    b -= 0.35 * db

for people in [15, 30, 45, 60]:
    wait = w * (people / 60) + b
    print(f"排队 {people:2d} 人 -> 预计等待 {wait:.1f} 分钟")
`,
  },
  {
    id: "outlier-impact",
    label: "加入离群点看拉偏",
    code: `# 对比正常数据 vs 加入 1 个打包 12 份的极端离群点
def fit_ols(pts):
    mx = sum(x for x, _ in pts) / len(pts)
    my = sum(y for _, y in pts) / len(pts)
    w = sum((x - mx) * (y - my) for x, y in pts) / sum((x - mx)**2 for x, _ in pts)
    return w, my - w * mx

w1, b1 = fit_ols(CANTEEN_TRAIN)
w2, b2 = fit_ols(CANTEEN_TRAIN + [(18, 22.0)])
print(f"正常数据：wait = {w1:.3f} * people + {b1:.2f}")
print(f"加离群点：wait = {w2:.3f} * people + {b2:.2f}")
`,
  },
];

export const RegressionLesson: React.FC<RegressionLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [projectorMode, setProjectorMode] = useState(false);
  const [persisted, setPersisted] = usePersistedLessonState(STORAGE_KEY, DEFAULT_STATE);
  const logSeqRef = useRef(0);

  // Step 1 Intro PK
  const [pkIdx, setPkIdx] = useState(0);
  const [pkInput, setPkInput] = useState("6.0");
  const [pkHistory, setPkHistory] = useState<
    { roundId: string; people: number; actual: number; human: number; ai: number }[]
  >([]);

  // Step 2 Explore
  const [explorePreset, setExplorePreset] = useState<CanteenPresetKey>("standard");
  const [explorePoints, setExplorePoints] = useState<CanteenPoint[]>(() =>
    buildCanteenDataset("standard"),
  );
  const [manualW, setManualW] = useState(0.18);
  const [manualB, setManualB] = useState(2.2);
  const [showOlsGuide, setShowOlsGuide] = useState(false);
  const [showErrorSquares, setShowErrorSquares] = useState(true);

  // Step 3 Theory
  const [theorySlide, setTheorySlide] = useState<0 | 1 | 2 | 3>(0);
  const [theoryMsePreset, setTheoryMsePreset] = useState<"standard" | "outlier">("standard");
  const [theoryStepFrame, setTheoryStepFrame] = useState<number>(4);
  const [theoryStepPlaying, setTheoryStepPlaying] = useState<boolean>(false);
  const [raceFrame, setRaceFrame] = useState<number>(8);
  const [racePlaying, setRacePlaying] = useState<boolean>(false);
  const [theoryDeg, setTheoryDeg] = useState<number>(9);
  const [theoryLambda, setTheoryLambda] = useState<number>(0);
  const [showLabSquares, setShowLabSquares] = useState<boolean>(false);

  // Step 4 Experiment
  const [expTab, setExpTab] = useState<"game" | "lab" | "python">("game");
  const [gameLevel, setGameLevel] = useState<1 | 2>(1);
  // Game 1: tame LR
  const [g1Lr, setG1Lr] = useState(2.2);
  const [g1Steps, setG1Steps] = useState(35);
  const [g1Ran, setG1Ran] = useState(false);
  // Game 2: defuse poly overfit
  const [g2Deg, setG2Deg] = useState(9);
  const [g2Lambda, setG2Lambda] = useState(0);

  // Lab
  const [labPreset, setLabPreset] = useState<CanteenPresetKey>("curved");
  const [labMode, setLabMode] = useState<"gd" | "poly">("poly");
  const [labLr, setLabLr] = useState(0.25);
  const [labSteps, setLabSteps] = useState(40);
  const [labDeg, setLabDeg] = useState(3);
  const [labLambda, setLabLambda] = useState(0.1);

  const [step, handleSelectStep] = useLessonStep(initialStep, onChangeStepUrl, (next, subTab) => {
    if (next === "experiment" && (subTab === "game" || subTab === "lab" || subTab === "python")) {
      setExpTab(subTab);
    }
  });

  // Standard reference data for PK & Theory
  const standardData = useMemo(() => buildCanteenDataset("standard"), []);
  const standardTrain = useMemo(
    () => standardData.filter((p) => p.split === "train"),
    [standardData],
  );
  const standardOls = useMemo(() => computeOlsLine(standardTrain), [standardTrain]);
  const curvedData = useMemo(() => buildCanteenDataset("curved"), []);

  // Explore computations
  const exploreTrain = useMemo(
    () => explorePoints.filter((p) => p.split === "train"),
    [explorePoints],
  );
  const exploreOls = useMemo(() => computeOlsLine(exploreTrain), [exploreTrain]);
  const exploreManualMse = useMemo(
    () => evaluateLinearMse(exploreTrain, manualW, manualB),
    [exploreTrain, manualW, manualB],
  );
  const exploreManualMae = useMemo(
    () => evaluateLinearMae(exploreTrain, manualW, manualB),
    [exploreTrain, manualW, manualB],
  );

  // Theory computations
  const theoryMseData = useMemo(() => buildCanteenDataset(theoryMsePreset), [theoryMsePreset]);
  const theoryMseOls = useMemo(
    () => computeOlsLine(theoryMseData.filter((p) => p.split === "train")),
    [theoryMseData],
  );
  const theoryGdSmooth = useMemo(
    () => runGradientDescent({ points: standardTrain, lr: 0.25, steps: 24 }),
    [standardTrain],
  );
  // Step 3 Slide 2 固定在最优截距 b=standardOls.b 的一维 U 型碗切面上演示梯度下山，使小球与切线严格贴合碗面
  const theorySlide2Gd = useMemo(
    () =>
      runGradientDescent({
        points: standardTrain,
        lr: 0.25,
        steps: 24,
        initB: standardOls.b,
        fixB: true,
      }),
    [standardTrain, standardOls.b],
  );
  const raceSlow = useMemo(
    () => runGradientDescent({ points: standardTrain, lr: 0.005, steps: 24 }),
    [standardTrain],
  );
  const raceBoom = useMemo(
    () => runGradientDescent({ points: standardTrain, lr: 2.2, steps: 24 }),
    [standardTrain],
  );
  const raceTracks = useMemo(
    () => [
      { label: "LR=0.005 龟速慢爬", color: "var(--ws-color-indigo)", steps: raceSlow.steps },
      { label: "LR=0.25 丝滑收敛", color: "var(--ws-color-primary)", steps: theoryGdSmooth.steps },
      { label: "LR=2.2 震荡炸飞", color: "var(--ws-color-error)", steps: raceBoom.steps },
    ],
    [raceSlow.steps, theoryGdSmooth.steps, raceBoom.steps],
  );
  const theoryCurve = useMemo(
    () => sampleLossCurve(standardTrain, standardOls.b),
    [standardTrain, standardOls.b],
  );
  const theoryPoly = useMemo(
    () => fitPolynomialRidge(curvedData, theoryDeg, theoryLambda),
    [curvedData, theoryDeg, theoryLambda],
  );
  const theoryNearExtrapolation = useMemo(
    () => evaluateExtrapolationWarning(theoryPoly.predict, 65),
    [theoryPoly],
  );
  const theoryExtrapolation = useMemo(
    () => evaluateExtrapolationWarning(theoryPoly.predict, 85),
    [theoryPoly],
  );

  useEffect(() => {
    if (!theoryStepPlaying) return;
    const timer = window.setInterval(() => {
      setTheoryStepFrame((prev) => {
        if (prev >= theorySlide2Gd.steps.length - 1) {
          setTheoryStepPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 360);
    return () => window.clearInterval(timer);
  }, [theoryStepPlaying, theorySlide2Gd.steps.length]);

  useEffect(() => {
    if (!racePlaying) return;
    const timer = window.setInterval(() => {
      setRaceFrame((prev) => {
        if (prev >= 24) {
          setRacePlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 260);
    return () => window.clearInterval(timer);
  }, [racePlaying]);

  // Game 1 & 2 computations
  const g1Res = useMemo(
    () => runGradientDescent({ points: standardTrain, lr: g1Lr, steps: g1Steps }),
    [standardTrain, g1Lr, g1Steps],
  );
  const g2Poly = useMemo(
    () => fitPolynomialRidge(curvedData, g2Deg, g2Lambda),
    [curvedData, g2Deg, g2Lambda],
  );
  const g2Extrapolation = useMemo(
    () => evaluateExtrapolationWarning(g2Poly.predict, 85),
    [g2Poly],
  );

  // Lab computations
  const labData = useMemo(() => buildCanteenDataset(labPreset), [labPreset]);
  const labTrain = useMemo(() => labData.filter((p) => p.split === "train"), [labData]);
  const labTest = useMemo(() => labData.filter((p) => p.split === "test"), [labData]);
  const labGd = useMemo(
    () => runGradientDescent({ points: labTrain, lr: labLr, steps: labSteps }),
    [labTrain, labLr, labSteps],
  );
  const labPoly = useMemo(
    () => fitPolynomialRidge(labData, labDeg, labLambda),
    [labData, labDeg, labLambda],
  );
  const labTrainMse = labMode === "gd" ? labGd.finalMse : labPoly.trainMse;
  const labTestMse =
    labMode === "gd"
      ? evaluateLinearMse(labTest, labGd.finalW, labGd.finalB)
      : labPoly.testMse;
  const labPredict = useMemo(
    () =>
      labMode === "gd"
        ? (x: number) => predictLinear(x, labGd.finalW, labGd.finalB)
        : labPoly.predict,
    [labMode, labGd.finalW, labGd.finalB, labPoly.predict],
  );

  // Step 1 PK submit
  const handlePkSubmit = () => {
    const round = REGRESSION_PK_ROUNDS[pkIdx];
    if (!round) return;
    const humanVal = Number(pkInput);
    if (!Number.isFinite(humanVal) || humanVal < 0 || humanVal > 40) {
      showMessage.warning("请输入 0～40 之间的预计等待分钟数");
      return;
    }
    const aiVal = Number(predictLinear(round.people, standardOls.w, standardOls.b).toFixed(1));
    const nextHistory = [
      ...pkHistory,
      {
        roundId: round.id,
        people: round.people,
        actual: round.actualWait,
        human: humanVal,
        ai: aiVal,
      },
    ];
    setPkHistory(nextHistory);

    if (pkIdx + 1 < REGRESSION_PK_ROUNDS.length) {
      setPkIdx(pkIdx + 1);
      // 不预填拟合直线答案：让学生先凭生活直觉猜，提交后再揭晓 AI 预测。
      setPkInput("");
    } else {
      const humanMae = Number(
        (
          nextHistory.reduce((acc, r) => acc + Math.abs(r.human - r.actual), 0) /
          nextHistory.length
        ).toFixed(2),
      );
      const aiMae = Number(
        (
          nextHistory.reduce((acc, r) => acc + Math.abs(r.ai - r.actual), 0) /
          nextHistory.length
        ).toFixed(2),
      );
      setPersisted((prev) => ({
        ...prev,
        pkPlayed: true,
        pkHumanMae: humanMae,
        pkAiMae: aiMae,
      }));
      showMessage.success(`5 轮预测 PK 完成！你的平均误差 ${humanMae} 分，模型平均误差 ${aiMae} 分`);
    }
  };

  const handleRunG1 = () => {
    setG1Ran(true);
    if (!g1Res.exploded && g1Res.finalMse <= 1.2) {
      setPersisted((prev) => ({ ...prev, lrTamed: true }));
      showMessage.success(`驯服成功！LR=${g1Lr} 稳步下山，MSE 降至 ${g1Res.finalMse}`);
    } else if (g1Res.exploded) {
      showMessage.warning(
        `当前 LR=${g1Lr}（${g1Steps} 步）下轨迹冲出碗沿发生发散。对照左侧 U 型碗落点：每次跨步是不是越过了碗底？该把步长往哪个方向调才能稳步滑落？`,
      );
    } else {
      showMessage.warning(
        `当前 LR=${g1Lr} 跑完 ${g1Steps} 步后终点 MSE=${g1Res.finalMse}（目标 ≤ 1.2），小球仍停在半山腰。是单步跨度偏小，还是迭代步数还不够？`,
      );
    }
  };

  const handleVerifyG2 = () => {
    if (g2Poly.testMse <= 2.2) {
      setPersisted((prev) => ({ ...prev, overfitDefused: true }));
      showMessage.success(`压平成功！测试集 MSE 降至 ${g2Poly.testMse}，成功消除过拟合波浪！`);
    } else {
      showMessage.warning(
        `当前 ${g2Deg} 次多项式（λ=${g2Lambda}）下训练 MSE=${g2Poly.trainMse}，未见测试集 MSE=${g2Poly.testMse}（目标 ≤ 2.2）。观察曲线在测试点附近为何剧烈抖动：模型自由度偏高，还是缺少对大权重的约束？`,
      );
    }
  };

  const handleLogLab = () => {
    logSeqRef.current += 1;
    const summary =
      labMode === "gd"
        ? `${CANTEEN_PRESET_META[labPreset].label} · GD(LR=${labLr}, ${labSteps}步)`
        : `${CANTEEN_PRESET_META[labPreset].label} · ${labDeg}次多项式(λ=${labLambda})`;
    const entry: RegressionLabLog = {
      id: `log-${Date.now()}-${logSeqRef.current}`,
      preset: labPreset,
      mode: labMode,
      summary,
      trainMse: labTrainMse,
      testMse: labTestMse,
    };
    setPersisted((prev) => {
      const nextBest =
        prev.bestTestMse === undefined || labTestMse < prev.bestTestMse
          ? labTestMse
          : prev.bestTestMse;
      const nextBestSummary =
        prev.bestTestMse === undefined || labTestMse < prev.bestTestMse
          ? summary
          : prev.bestSummary;
      return {
        ...prev,
        labLogs: [entry, ...prev.labLogs].slice(0, 12),
        bestTestMse: nextBest,
        bestSummary: nextBestSummary,
      };
    });
    showMessage.success(`已记入回归对照台账（测试集 MSE = ${labTestMse}）`);
  };

  const reportCards: ReportMetricCard[] = [
    {
      label: "情景预测 PK",
      value: persisted.pkPlayed ? `MAE ${persisted.pkHumanMae}分` : "待挑战",
      sub: persisted.pkPlayed
        ? `对照回归模型平均误差 ${persisted.pkAiMae} 分`
        : "完成 5 轮食堂排队预测 PK",
      highlight: persisted.pkPlayed,
      jumpLabel: "回到 PK",
      jumpStep: "intro",
    },
    {
      label: "攻防双徽章",
      value: `${persisted.lrTamed ? "驯LR✓" : "驯LR○"} · ${persisted.overfitDefused ? "压过拟合✓" : "压过拟合○"}`,
      sub: "驯服发散学习率 + L2 压平高次波浪",
      highlight: persisted.lrTamed && persisted.overfitDefused,
      jumpLabel: "去闯关",
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "实验室最佳泛化",
      value:
        persisted.bestTestMse !== undefined ? `MSE ${persisted.bestTestMse}` : "暂无记录",
      sub: persisted.bestSummary || `已记录 ${persisted.labLogs.length} 组对照实验`,
      highlight: persisted.bestTestMse !== undefined,
      jumpLabel: "做实验",
      jumpStep: "experiment",
      jumpSubTab: "lab",
    },
    {
      label: "真 Python 代码",
      value: `${persisted.passedPythonLevels.length} / 3 关`,
      sub: "浏览器 Python 亲手实现 MSE 与梯度下降",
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
          { label: "训练集 MSE", value: log.trainMse, decimals: 2, higherBetter: false },
          { label: "测试集 MSE", value: log.testMse, decimals: 2, higherBetter: false },
          {
            label: "泛化落差 |测-训|",
            value: Number(Math.abs(log.testMse - log.trainMse).toFixed(2)),
            decimals: 2,
            higherBetter: false,
          },
        ],
      })),
    [persisted.labLogs],
  );

  const generateAutoDraft = (): ClassroomReportDraft => {
    const noteBlock = persisted.exploreGuess.trim()
      ? `【小组探究笔记】${persisted.exploreGuess.trim()}\n`
      : "";
    const labLines =
      persisted.labLogs.length > 0
        ? persisted.labLogs
            .slice(0, 3)
            .map((log) => `${log.summary}（训 MSE ${log.trainMse} / 测 MSE ${log.testMse}）`)
            .join("；")
        : "尚未在回归实验室记录数据";
    return {
      groupName: persisted.reportDraft.groupName || "食堂预测探究小组",
      members: persisted.reportDraft.members,
      section1: `${noteBlock}【实测数据】情景预测 PK：${
        persisted.pkPlayed
          ? `人工平均误差 ${persisted.pkHumanMae} 分钟 vs 回归直线 ${persisted.pkAiMae} 分钟`
          : "尚未完成 5 轮 PK"
      }；当前工作台「${CANTEEN_PRESET_META[explorePreset].label}」：手调直线（w=${manualW.toFixed(2)}, b=${manualB.toFixed(1)}）MSE=${exploreManualMse}（MAE=${exploreManualMae} 分），理论最优 OLS（w=${exploreOls.w.toFixed(2)}, b=${exploreOls.b.toFixed(1)}）MSE=${exploreOls.mse}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
      section2: `【实测数据】关卡 1 驯服学习率：${
        persisted.lrTamed ? "已通关" : "待通关"
      }（当前 LR=${g1Lr}, ${g1Steps} 步, ${
        g1Res.exploded ? "发散" : `MSE=${g1Res.finalMse}`
      }）；关卡 2 压平过拟合：${
        persisted.overfitDefused ? "已通关" : "待通关"
      }（当前 ${g2Deg} 次, λ=${g2Lambda}, 训 MSE=${g2Poly.trainMse} / 测 MSE=${g2Poly.testMse}）；实验台账（${persisted.labLogs.length} 组）：${labLines}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
      section3: `【实测数据】真 Python 实操已通关 ${persisted.passedPythonLevels.length}/3 关；回归实验室共记录 ${persisted.labLogs.length} 组对照${
        persisted.bestSummary
          ? `（最低测试集 MSE=${persisted.bestTestMse}，对应 ${persisted.bestSummary}）`
          : ""
      }。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们对梯度下降调参、过拟合与区间外外推风险的思考）`,
    };
  };

  const buildSandboxScript = (userCode: string) => {
    const activeTrain = exploreTrain.length >= 3 ? exploreTrain : standardTrain;
    const trainTuples = activeTrain.map((p) => `(${p.people}, ${p.waitMin})`).join(", ");
    return `CANTEEN_TRAIN = [${trainTuples}]
${userCode}
`;
  };

  const pkDone = pkHistory.length >= REGRESSION_PK_ROUNDS.length;
  const activePkRound = REGRESSION_PK_ROUNDS[Math.min(pkIdx, REGRESSION_PK_ROUNDS.length - 1)];

  return (
    <div
      className={cn(
        "flex h-full min-h-0 flex-col bg-[var(--ws-color-bg)]",
        projectorMode && "text-base",
      )}
    >
      <LessonHeaderBar
        step={step}
        onSelectStep={handleSelectStep}
        projectorMode={projectorMode}
        onToggleProjector={() => setProjectorMode((v) => !v)}
        coreQuestion={REGRESSION_CORE_QUESTION}
        worksheet={buildMlLessonWorksheet("regression-gd", {
          draft: persisted.reportDraft,
          cards: reportCards,
          passedPythonLevels: persisted.passedPythonLevels,
          quizQuestions: REGRESSION_QUIZ_QUESTIONS,
          quizAnswers: persisted.quizAnswers,
        })}
        rightSlot={
          <span className="hidden rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] md:inline-flex">
            第 2 课 · 回归与梯度下降
          </span>
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6">
        {/* ================= ① 情景引入 ================= */}
        {step === "intro" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-1 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  01 · 情景引入（约 4 分钟）
                </span>
                <ConceptTipPopover label="回归 vs 分类" title="本课与 KNN 分类有何不同？" variant="tip" align="right">
                  <p className="m-0">
                    <strong>分类（如 KNN）</strong>预测离散类别（球类/耐力等）；<strong>回归</strong>预测连续数值（如等待{" "}
                    <MathFormula tex={String.raw`7.5`} /> 分钟），常用平均绝对误差{" "}
                    <MathFormula tex={String.raw`\text{MAE} = \frac{1}{N}\sum_{i=1}^{N}|\hat{y}_i - y_i|`} /> 衡量偏差。
                  </p>
                </ConceptTipPopover>
              </div>
              <h2 className="m-0 text-2xl font-semibold text-[var(--ws-color-text)]">
                中午食堂还要排几分钟？人机直觉预测 PK
              </h2>
              <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                先凭直觉输入 5 轮排队时长 → 对照右侧回归直线误差，体验连续值预测。
              </p>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              <section className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                    <Swords className="h-4 w-4" />
                    第 {Math.min(pkHistory.length + 1, REGRESSION_PK_ROUNDS.length)} /{" "}
                    {REGRESSION_PK_ROUNDS.length} 轮
                  </span>
                  {pkHistory.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setPkIdx(0);
                        setPkHistory([]);
                        setPkInput("4.0");
                      }}
                      className="h-7 gap-1 px-2 text-xs"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      重新 PK
                    </Button>
                  )}
                </div>

                {!pkDone ? (
                  <div className="space-y-4">
                    <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4">
                      <div className="flex items-center justify-between text-xs text-[var(--ws-color-text-secondary)]">
                        <span>{activePkRound.title}</span>
                        <span className="font-mono tabular-nums">{activePkRound.timeLabel}</span>
                      </div>
                      <div className="mt-2 flex items-baseline gap-2">
                        <span className="text-sm text-[var(--ws-color-text-secondary)]">
                          前方排队人数：
                        </span>
                        <span className="font-mono text-3xl font-bold tabular-nums text-[var(--ws-color-primary)]">
                          {activePkRound.people} 人
                        </span>
                      </div>
                      <p className="mt-2 mb-0 text-xs text-[var(--ws-color-text-tertiary)]">
                        现场观察：{activePkRound.hint}
                      </p>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-sm font-medium text-[var(--ws-color-text)]">
                        你猜还要等几分钟？（支持 1 位小数）
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          step="0.5"
                          min="1"
                          max="30"
                          aria-label="预测等待分钟数"
                          value={pkInput}
                          onChange={(e) => setPkInput(e.target.value)}
                          className="h-9 w-28 rounded-md border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-3 font-mono text-sm tabular-nums text-[var(--ws-color-text)] focus:border-[var(--ws-color-primary)] focus:outline-none"
                        />
                        <span className="text-sm text-[var(--ws-color-text-secondary)]">分钟</span>
                        {[4, 7.5, 10, 12.5].map((quick) => (
                          <button
                            key={quick}
                            type="button"
                            onClick={() => setPkInput(String(quick))}
                            className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)] hover:text-[var(--ws-color-primary)]"
                          >
                            {quick}分
                          </button>
                        ))}
                        <Button
                          type="button"
                          size="sm"
                          onClick={handlePkSubmit}
                          className="ml-auto h-9 gap-1.5 px-4 text-xs"
                        >
                          <span>提交本轮预测</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4 rounded-lg border border-[var(--ws-color-primary-light)] bg-[var(--ws-color-primary-soft)] p-5">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ws-color-primary)]">
                      <CheckCircle2 className="h-4 w-4" />
                      5 轮人机预测 PK 结算完成！
                    </div>
                    <div className="grid grid-cols-2 gap-3 font-mono tabular-nums">
                      <div className="rounded-md bg-[var(--ws-color-surface)] p-3">
                        <div className="text-xs text-[var(--ws-color-text-tertiary)]">
                          你的平均误差（MAE）
                        </div>
                        <div className="mt-1 text-xl font-bold text-[var(--ws-color-text)]">
                          {persisted.pkHumanMae} 分钟
                        </div>
                      </div>
                      <div className="rounded-md bg-[var(--ws-color-surface)] p-3">
                        <div className="text-xs text-[var(--ws-color-text-tertiary)]">
                          回归直线平均误差（MAE）
                        </div>
                        <div className="mt-1 text-xl font-bold text-[var(--ws-color-primary)]">
                          {persisted.pkAiMae} 分钟
                        </div>
                      </div>
                    </div>
                    <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                      回归模型用直线{" "}
                      <MathFormula
                        tex={String.raw`\hat{y} = ${standardOls.w.toFixed(2)}\,x + ${standardOls.b.toFixed(2)}`}
                        className="rounded bg-[var(--ws-color-surface)] px-1.5 py-0.5"
                      />{" "}
                      预测任意排队人数。它怎样靠「误差正方形」找准这条线？进入 ② 小组探究亲手验证。
                    </p>
                  </div>
                )}
              </section>

              <aside className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-5">
                <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                  实时误差对照榜
                </h3>
                {pkHistory.length === 0 ? (
                  <p className="m-0 text-xs leading-relaxed text-[var(--ws-color-text-tertiary)]">
                    提交第一轮预测后，这里会立刻揭晓「实测时间」与「回归模型预测」的误差差距。
                  </p>
                ) : (
                  <div className="space-y-2">
                    {pkHistory.map((item, idx) => (
                      <div
                        key={item.roundId}
                        className="flex items-center justify-between rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 font-mono text-xs tabular-nums"
                      >
                        <span className="text-[var(--ws-color-text-secondary)]">
                          #{idx + 1} · {item.people}人
                        </span>
                        <span>实测 {item.actual}分</span>
                        <span>你 {item.human}分</span>
                        <span className="font-semibold text-[var(--ws-color-primary)]">
                          AI {item.ai}分
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-2">
                  <Button
                    type="button"
                    onClick={() => handleSelectStep("explore")}
                    className="h-9 w-full gap-1.5 text-xs"
                  >
                    <span>进入 ② 小组探究：亲手拖直线比最小误差</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </aside>
            </div>
          </div>
        )}

        {/* ================= ② 小组探究 ================= */}
        {step === "explore" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1">
                <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  02 · 小组探究（约 8 分钟）
                </span>
                <h2 className="m-0 text-2xl font-semibold text-[var(--ws-color-text)]">
                  动态食堂工作台：手拖直线 & 观察离群点拉偏
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(Object.keys(CANTEEN_PRESET_META) as CanteenPresetKey[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setExplorePreset(key);
                      setExplorePoints(buildCanteenDataset(key));
                    }}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
                      explorePreset === key
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-surface-2)]",
                    )}
                  >
                    {CANTEEN_PRESET_META[key].label}
                  </button>
                ))}
              </div>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-[var(--ws-color-text-secondary)]">
                    {CANTEEN_PRESET_META[explorePreset].desc}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setExplorePoints(buildCanteenDataset(explorePreset))}
                    className="h-7 gap-1 px-2.5 text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    重置采样点
                  </Button>
                </div>

                <CanteenScatterCanvas
                  points={explorePoints}
                  predict={(x) => predictLinear(x, manualW, manualB)}
                  comparePredict={
                    showOlsGuide ? (x) => predictLinear(x, exploreOls.w, exploreOls.b) : undefined
                  }
                  compareLabel={showOlsGuide ? "数学最优直线（OLS）" : undefined}
                  mainLabel="你手拖的直线"
                  showResiduals
                  showErrorSquares={showErrorSquares}
                  interactive
                  onAddPoint={(people, waitMin) => {
                    setExplorePoints((prev) => [
                      ...prev,
                      { id: `u-${Date.now()}`, people, waitMin, split: "train", note: "手动采样点" },
                    ]);
                  }}
                  onRemovePoint={(id) => {
                    setExplorePoints((prev) =>
                      prev.filter((p) => p.split !== "train").length +
                        prev.filter((p) => p.split === "train" && p.id !== id).length >=
                      2
                        ? prev.filter((p) => p.id !== id)
                        : prev,
                    );
                  }}
                />
              </div>

              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-5">
                <div className="grid grid-cols-2 gap-3 font-mono tabular-nums">
                  <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                    <div className="text-xs text-[var(--ws-color-text-tertiary)]">
                      你的均方误差（MSE）
                    </div>
                    <div className="mt-1 text-xl font-bold text-[var(--ws-color-primary)]">
                      {exploreManualMse}
                    </div>
                    <div className="text-xs text-[var(--ws-color-text-tertiary)]">
                      平均绝对误差 {exploreManualMae} 分
                    </div>
                  </div>
                  <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                    <div className="flex items-center justify-between gap-1 text-xs text-[var(--ws-color-text-tertiary)]">
                      <span>理论最低 MSE（OLS）</span>
                      <ConceptTipPopover label="MSE vs MAE" title="误差正方形与平均绝对误差" align="right">
                        <p className="m-0">
                          <MathFormula tex={String.raw`\text{MSE} = \frac{1}{N}\sum e_i^2`} /> 对应左图红色正方形的平均面积，对极端离群点极其敏感；
                        </p>
                        <p className="m-0">
                          <MathFormula tex={String.raw`\text{MAE} = \frac{1}{N}\sum |e_i|`} /> 则是误差竖线的平均长度，单位直接是「分钟」。
                        </p>
                      </ConceptTipPopover>
                    </div>
                    <div className="mt-1 text-xl font-bold text-[var(--ws-color-text)]">
                      {exploreOls.mse}
                    </div>
                    <div className="text-xs text-[var(--ws-color-text-tertiary)]">
                      <MathFormula
                        tex={String.raw`w^* = ${exploreOls.w.toFixed(2)},\; b^* = ${exploreOls.b.toFixed(1)}`}
                      />
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-center text-xs">
                  <span className="mr-2 text-[var(--ws-color-text-tertiary)]">当前手调直线：</span>
                  <MathFormula
                    tex={String.raw`\hat{y} = ${manualW.toFixed(2)}\,x ${manualB >= 0 ? "+" : "-"} ${Math.abs(manualB).toFixed(1)}`}
                    className="font-semibold text-[var(--ws-color-primary)]"
                  />
                </div>

                <div className="space-y-3 border-t border-[var(--ws-color-border-secondary)] pt-3">
                  <label className="block space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="font-medium text-[var(--ws-color-text)]">
                        斜率 w（每多排 1 人多等几分钟）
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-[var(--ws-color-primary)]">
                        {manualW.toFixed(2)} 分/人
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="0.5"
                      step="0.01"
                      value={manualW}
                      onChange={(e) => setManualW(Number(e.target.value))}
                      className="w-full accent-[var(--ws-color-primary)]"
                    />
                  </label>

                  <label className="block space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="font-medium text-[var(--ws-color-text)]">
                        截距 b（前面没人时的基础出餐时间）
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-[var(--ws-color-primary)]">
                        {manualB.toFixed(1)} 分钟
                      </span>
                    </div>
                    <input
                      type="range"
                      min="-2"
                      max="10"
                      step="0.1"
                      value={manualB}
                      onChange={(e) => setManualB(Number(e.target.value))}
                      className="w-full accent-[var(--ws-color-primary)]"
                    />
                  </label>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setShowOlsGuide((v) => !v)}
                      className="h-8 text-xs"
                    >
                      {showOlsGuide ? "隐藏数学最优线" : "叠画数学最优线（OLS）"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setManualW(Number(exploreOls.w.toFixed(2)));
                        setManualB(Number(exploreOls.b.toFixed(1)));
                      }}
                      className="h-8 text-xs"
                    >
                      吸附到最优参数
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={showErrorSquares ? "secondary" : "outline"}
                      onClick={() => setShowErrorSquares((v) => !v)}
                      className="h-8 gap-1 text-xs"
                    >
                      <Square className="h-3.5 w-3.5" />
                      {showErrorSquares ? "隐藏红色误差正方形" : "显示红色误差正方形"}
                    </Button>
                    {explorePreset === "outlier" &&
                      explorePoints.some((p) => p.note?.includes("打包")) && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setExplorePoints((prev) =>
                              prev.filter((p) => !p.note?.includes("打包")),
                            );
                            showMessage.success(
                              "已踢走 2 个打包大户离群点！快看红正方形面积与 OLS 直线瞬间回正",
                            );
                          }}
                          className="h-8 gap-1 text-xs"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          一键踢走 2 个打包大户
                        </Button>
                      )}
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-[var(--ws-color-border-secondary)] pt-3">
                  <label className="block text-xs font-semibold text-[var(--ws-color-text)]">
                    小组探究记录：切到「打包大户离群点」或「雨天弯曲队列」后，直线发生了什么变化？
                  </label>
                  <textarea
                    rows={3}
                    value={persisted.exploreGuess}
                    onChange={(e) =>
                      setPersisted((prev) => ({ ...prev, exploreGuess: e.target.value }))
                    }
                    placeholder="例如：加入两个打包大户离群点后，因为误差被平方放大，最优直线被明显往上拉偏……"
                    className="w-full rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs text-[var(--ws-color-text)] focus:border-[var(--ws-color-primary)] focus:bg-[var(--ws-color-surface)] focus:outline-none"
                  />
                </div>

                <Button
                  type="button"
                  onClick={() => handleSelectStep("theory")}
                  className="h-9 w-full gap-1.5 text-xs"
                >
                  <span>进入 ③ 理论讲解</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* ================= ③ 理论讲解 ================= */}
        {step === "theory" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1">
                <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  03 · 理论讲解（约 8 分钟）
                </span>
                <h2 className="m-0 text-2xl font-semibold text-[var(--ws-color-text)]">
                  4 页互动图解：损失函数 → 负梯度下山 → 学习率 → L2 正则化
                </h2>
              </div>
              <div className="flex items-center gap-1.5">
                {["1. 均方误差 MSE", "2. 梯度下山", "3. 学习率三副面孔", "4. 过拟合与 L2"].map(
                  (label, idx) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setTheorySlide(idx as 0 | 1 | 2 | 3)}
                      className={cn(
                        "rounded-md border px-2.5 py-1.5 text-xs font-medium",
                        theorySlide === idx
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      {label}
                    </button>
                  ),
                )}
              </div>
            </header>

            <section className="space-y-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-6">
              {theorySlide === 0 && (
                <div className="grid gap-6 lg:grid-cols-12">
                  <div className="space-y-3 lg:col-span-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="m-0 text-lg font-semibold text-[var(--ws-color-text)]">
                        为什么要用「均方误差 MSE」给直线打分？
                      </h3>
                      <ConceptTipPopover label="为何不直接相加或用 MAE？" title="MSE 与 MAE 的核心权衡" align="right">
                        <p className="m-0">
                          直接求和 <MathFormula tex={String.raw`\sum e_i`} /> 会正负抵消；绝对值{" "}
                          <MathFormula tex={String.raw`\text{MAE} = \frac{1}{N}\sum |e_i|`} /> 在零点不可导；而平方误差处处平滑可导，形成唯一 U 型碗底，但容易被极端离群点拉偏。
                        </p>
                      </ConceptTipPopover>
                    </div>
                    <p className="m-0 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                      每个样本的预测残差记为{" "}
                      <MathFormula tex={String.raw`e_i = \hat{y}_i - y_i`} />
                      ；先平方消除正负抵消、放大离谱大错，再求平均即得 MSE：
                    </p>
                    <MathFormulaCard
                      label="均方误差损失函数（Mean Squared Error）"
                      tex={String.raw`\text{MSE}(w, b) = \frac{1}{N}\sum_{i=1}^{N}\bigl(w x_i + b - y_i\bigr)^2`}
                      plainExplain="右图每个红色正方形的面积就是单点误差平方，MSE 正是所有红方块面积的平均值；谁把总面积压到最小，谁就是最佳拟合直线。"
                      legend={[
                        { tex: String.raw`x_i, y_i`, meaning: "第 i 个样本的排队人数与实测等待分钟" },
                        { tex: String.raw`\hat{y}_i = w x_i + b`, meaning: "直线模型给出的预测等待时长" },
                        { tex: String.raw`N`, meaning: "训练样本总数" },
                      ]}
                    />
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setTheoryMsePreset("standard")}
                        className={cn(
                          "rounded-md border px-2.5 py-1 text-xs font-medium",
                          theoryMsePreset === "standard"
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        标准样本（MSE={standardOls.mse}）
                      </button>
                      <button
                        type="button"
                        onClick={() => setTheoryMsePreset("outlier")}
                        className={cn(
                          "rounded-md border px-2.5 py-1 text-xs font-medium",
                          theoryMsePreset === "outlier"
                            ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        混入 2 个打包大户看红方块暴涨！
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2 lg:col-span-6">
                    <CanteenScatterCanvas
                      points={theoryMseData}
                      predict={(x) => predictLinear(x, theoryMseOls.w, theoryMseOls.b)}
                      mainLabel={
                        theoryMsePreset === "outlier"
                          ? `被离群点拉偏的直线（MSE=${theoryMseOls.mse}）`
                          : `最优回归直线（MSE=${theoryMseOls.mse}）`
                      }
                      showResiduals
                      showErrorSquares
                    />
                    <div className="text-xs text-[var(--ws-color-text-tertiary)]">
                      每个半透明红色正方形的面积等于残差平方{" "}
                      <MathFormula tex={String.raw`e_i^2`} />，MSE 即所有红方块面积的均值。
                    </div>
                  </div>
                </div>
              )}

              {theorySlide === 1 && (() => {
                const cur =
                  theorySlide2Gd.steps[
                    Math.min(theoryStepFrame, theorySlide2Gd.steps.length - 1)
                  ];
                return (
                  <div className="grid gap-6 lg:grid-cols-12">
                    <div className="space-y-3 lg:col-span-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="m-0 text-lg font-semibold text-[var(--ws-color-text)]">
                          蒙眼下山：顺着负梯度滚向碗底
                        </h3>
                        <ConceptTipPopover label="偏导怎么算？" title="MSE 梯度展开公式" align="right">
                          <p className="m-0">把均方误差分别对斜率与截距求偏导，得到：</p>
                          <MathFormula
                            display
                            tex={String.raw`\frac{\partial \text{MSE}}{\partial w} = \frac{2}{N}\sum_{i=1}^{N}(w x_i + b - y_i)\,x_i`}
                          />
                          <MathFormula
                            display
                            tex={String.raw`\frac{\partial \text{MSE}}{\partial b} = \frac{2}{N}\sum_{i=1}^{N}(w x_i + b - y_i)`}
                          />
                          <p className="m-0">本图固定最优截距切片演示一维下山，实际训练同步更新两项参数。</p>
                        </ConceptTipPopover>
                      </div>
                      <p className="m-0 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                        点下方「单步下山」，看小球沿固定切片{" "}
                        <MathFormula tex={String.raw`b = ${standardOls.b.toFixed(2)}`} /> 的红色切线反方向滑向谷底：
                      </p>
                      <MathFormulaCard
                        label="梯度下降参数更新（Gradient Descent）"
                        tex={String.raw`w \leftarrow w - \eta \frac{\partial \text{MSE}}{\partial w},\qquad b \leftarrow b - \eta \frac{\partial \text{MSE}}{\partial b}`}
                        plainExplain="导数为正说明右边是上坡，减去正数让参数左移；导数为负说明右边是下坡，减去负数让参数右移——永远朝损失降低最快的方向迈步。"
                        legend={[
                          { tex: String.raw`\eta`, meaning: "学习率（LR），控制单步迈出的步幅大小" },
                          { tex: String.raw`\frac{\partial \text{MSE}}{\partial w}`, meaning: "当前位置损失曲线的切线斜率（梯度）" },
                        ]}
                      />
                      <div className="space-y-1.5 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3 text-xs tabular-nums">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span>
                            第 <strong>{cur.step}</strong> 步：
                          </span>
                          <MathFormula
                            tex={String.raw`w = ${cur.w.toFixed(4)},\; b = ${cur.b.toFixed(2)},\; \text{MSE} = ${cur.mse}`}
                          />
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span>脚下切线导数</span>
                          <MathFormula
                            tex={String.raw`\frac{\partial \text{MSE}}{\partial w} = ${cur.gradW}`}
                            className="font-semibold text-[var(--ws-color-error)]"
                          />
                        </div>
                        <div className="font-sans text-[var(--ws-color-primary)]">
                          判断：
                          {Math.abs(cur.gradW) < 0.08
                            ? "切线接近水平，已经到达碗底附近！"
                            : cur.gradW < 0
                              ? "切线向右下倾（导数为负）→ 减去负数，w 向右增大下山 →"
                              : "切线向右上倾（导数为正）→ 减去正数，w 向左减小下山 ←"}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setTheoryStepPlaying(false);
                            setTheoryStepFrame((f) =>
                              Math.min(theorySlide2Gd.steps.length - 1, f + 1),
                            );
                          }}
                          className="h-8 gap-1 text-xs"
                        >
                          <StepForward className="h-3.5 w-3.5" />
                          单步下山
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (theoryStepFrame >= theorySlide2Gd.steps.length - 1) {
                              setTheoryStepFrame(0);
                            }
                            setTheoryStepPlaying((v) => !v);
                          }}
                          className="h-8 gap-1 text-xs"
                        >
                          {theoryStepPlaying ? (
                            <Pause className="h-3.5 w-3.5" />
                          ) : (
                            <Play className="h-3.5 w-3.5" />
                          )}
                          {theoryStepPlaying ? "暂停演示" : "自动滚动下山"}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setTheoryStepPlaying(false);
                            setTheoryStepFrame(0);
                          }}
                          className="h-8 gap-1 text-xs"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          回到山顶
                        </Button>
                      </div>
                    </div>
                    <div className="space-y-2 lg:col-span-7">
                      <LossLandscapeSvg
                        curve={theoryCurve}
                        steps={theorySlide2Gd.steps}
                        highlightStep={theoryStepFrame}
                        showTangent
                      />
                      <div className="text-xs text-[var(--ws-color-text-tertiary)]">
                        红色实线即当前位置的切线斜率（金色虚线为下山轨迹）：坡越陡跨步越大，接近碗底切线变平，步子自动变小稳稳停住。
                      </div>
                    </div>
                  </div>
                );
              })()}

              {theorySlide === 2 && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="m-0 text-lg font-semibold text-[var(--ws-color-text)]">
                        学习率 <MathFormula tex={String.raw`\eta`} /> 三车同屏竞速：龟速慢爬 vs 丝滑冲线 vs 弹射炸飞
                      </h3>
                      <p className="m-0 mt-1 text-sm text-[var(--ws-color-text-secondary)]">
                        同一起跑线仅改学习率 <MathFormula tex={String.raw`\eta`} />，点发令枪或拖进度条对比慢爬、收敛与发散。
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          if (raceFrame >= 24) setRaceFrame(0);
                          setRacePlaying((v) => !v);
                        }}
                        className="h-8 gap-1.5 text-xs"
                      >
                        {racePlaying ? (
                          <Pause className="h-3.5 w-3.5" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        )}
                        {racePlaying ? "暂停竞速" : "发令枪：三车同时开跑"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setRacePlaying(false);
                          setRaceFrame(0);
                        }}
                        className="h-8 gap-1 text-xs"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        回起跑线
                      </Button>
                    </div>
                  </div>

                  <div className="grid gap-4 lg:grid-cols-12">
                    <div className="space-y-2 lg:col-span-7">
                      <MultiLrRaceSvg curve={theoryCurve} tracks={raceTracks} frame={raceFrame} />
                      <label className="flex items-center gap-3 text-xs">
                        <span className="shrink-0 font-mono tabular-nums text-[var(--ws-color-text-secondary)]">
                          拖动进度条：第 {raceFrame} / 24 步
                        </span>
                        <input
                          type="range"
                          min="0"
                          max="24"
                          step="1"
                          aria-label="三车竞速步数进度"
                          value={raceFrame}
                          onChange={(e) => {
                            setRacePlaying(false);
                            setRaceFrame(Number(e.target.value));
                          }}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                    </div>
                    <div className="space-y-2.5 lg:col-span-5">
                      <MathFormulaCard
                        label="单步更新步幅"
                        tex={String.raw`\Delta w_t = -\eta\,\frac{\partial \text{MSE}}{\partial w_t}`}
                        plainExplain="学习率 η 决定放大倍数：过小（0.005）步幅太碎停在半山腰；过大（2.2）一步跨过碗底且对岸更陡，导致越弹越高发散炸飞。"
                        legend={[
                          { tex: String.raw`\eta = 0.005`, meaning: "步长过小：24 步仍龟速慢爬" },
                          { tex: String.raw`\eta = 0.25`, meaning: "步长适中：丝滑稳步冲线至碗底" },
                          { tex: String.raw`\eta = 2.2`, meaning: "步长过大：跨越碗底后剧烈震荡发散" },
                        ]}
                      />
                      {raceTracks.map((tr) => {
                        const s = tr.steps[Math.min(raceFrame, tr.steps.length - 1)];
                        const isBoom = s.exploded;
                        const isSlow = tr.label.includes("0.005");
                        return (
                          <div
                            key={tr.label}
                            className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3 font-mono text-xs tabular-nums"
                          >
                            <div className="flex items-center justify-between font-sans font-semibold">
                              <span className="inline-flex items-center gap-1.5 text-[var(--ws-color-text)]">
                                <span
                                  className="inline-block h-2.5 w-2.5 rounded-full"
                                  style={{ backgroundColor: tr.color }}
                                />
                                {tr.label}
                              </span>
                              <span
                                className={cn(
                                  isBoom
                                    ? "text-[var(--ws-color-error)]"
                                    : isSlow
                                      ? "text-[var(--ws-color-text-secondary)]"
                                      : "text-[var(--ws-color-success)]",
                                )}
                              >
                                {isBoom
                                  ? "已发散炸飞！"
                                  : isSlow
                                    ? `慢爬 MSE=${s.mse}`
                                    : `MSE=${s.mse}`}
                              </span>
                            </div>
                            <div className="mt-1 text-[var(--ws-color-text-tertiary)]">
                              <MathFormula
                                tex={String.raw`w = ${s.w.toFixed(4)},\quad w^* \approx ${standardOls.w.toFixed(4)}`}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {theorySlide === 3 && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="m-0 text-lg font-semibold text-[var(--ws-color-text)]">
                        弯曲队列的陷阱：9 次多项式过拟合 vs L2 正则化压平
                      </h3>
                      <p className="m-0 mt-1 text-sm text-[var(--ws-color-text-secondary)]">
                        对照训练集与紫色菱形「未见测试点」MSE，看清盲目升阶如何导致预测失真。
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setTheoryDeg(1);
                          setTheoryLambda(0);
                        }}
                        className="rounded-md border border-[var(--ws-color-border-secondary)] px-3 py-1.5 text-xs hover:border-[var(--ws-color-primary)]"
                      >
                        1 次直线（欠拟合）
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTheoryDeg(9);
                          setTheoryLambda(0);
                        }}
                        className="rounded-md border border-[var(--ws-color-border-secondary)] px-3 py-1.5 text-xs hover:border-[var(--ws-color-primary)]"
                      >
                        9 次无约束（过拟合狂飙）
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTheoryDeg(9);
                          setTheoryLambda(0.4);
                        }}
                        className="rounded-md border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--ws-color-primary)]"
                      >
                        9 次 + L2 正则化 λ=0.4（压平修复）
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTheoryDeg(2);
                          setTheoryLambda(0);
                        }}
                        className="rounded-md border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--ws-color-success)]"
                      >
                        2 次平滑曲线（合理复杂度）
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-4 lg:grid-cols-12">
                    <div className="lg:col-span-7">
                      <CanteenScatterCanvas
                        points={curvedData}
                        predict={theoryPoly.predict}
                        mainLabel={`${theoryDeg} 次多项式（λ=${theoryLambda}）`}
                        showTestPoints
                        showResiduals
                      />
                    </div>
                    <div className="space-y-3 rounded-lg bg-[var(--ws-color-surface-2)] p-4 lg:col-span-5">
                      <div className="grid grid-cols-2 gap-3 font-mono tabular-nums">
                        <div className="rounded bg-[var(--ws-color-surface)] p-3">
                          <div className="text-xs text-[var(--ws-color-text-tertiary)]">
                            训练集 MSE
                          </div>
                          <div className="mt-1 text-lg font-bold text-[var(--ws-color-text)]">
                            {theoryPoly.trainMse}
                          </div>
                        </div>
                        <div className="rounded bg-[var(--ws-color-surface)] p-3">
                          <div className="text-xs text-[var(--ws-color-text-tertiary)]">
                            未见测试集 MSE
                          </div>
                          <div
                            className={cn(
                              "mt-1 text-lg font-bold",
                              theoryPoly.testMse > 5
                                ? "text-[var(--ws-color-error)]"
                                : "text-[var(--ws-color-success)]",
                            )}
                          >
                            {theoryPoly.testMse}
                          </div>
                        </div>
                      </div>
                      <MathFormulaCard
                        label="岭回归（L2 正则化）目标函数"
                        tex={String.raw`L(\mathbf{w}) = \frac{1}{N}\sum_{i=1}^{N}\bigl(\hat{y}_i - y_i\bigr)^2 + \lambda \sum_{k=1}^{d} w_k^2`}
                        plainExplain="给高次多项式的过大系数套上「平方罚分紧箍咒」：若曲线为死背噪点把系数拉得很大，罚分项会立刻飙升，逼模型回归平滑趋势。"
                        legend={[
                          { tex: String.raw`\hat{y}_i = \sum_{k=0}^{d} w_k x_i^k`, meaning: "d 次多项式对第 i 个样本的预测值" },
                          { tex: String.raw`\lambda \ge 0`, meaning: "L2 正则化强度（λ=0 无约束，λ 越大曲线越平滑）" },
                          { tex: String.raw`\sum_{k=1}^{d} w_k^2`, meaning: "高次项权重的平方和惩罚项" },
                        ]}
                      />
                      <div
                        className={cn(
                          "rounded-lg border p-3 text-xs leading-relaxed",
                          theoryExtrapolation.absurd
                            ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                            : "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]",
                        )}
                      >
                        <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5 font-semibold">
                          <span className="inline-flex items-center gap-1.5">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            深度启发 · 65 / 85 人外推测试（样本仅到 58 人）
                          </span>
                          <ConceptTipPopover label="什么是外推风险？" title="为何区间外预测容易失真？" align="right">
                            <p className="m-0">
                              训练数据只覆盖 6～58 人。当预测超出训练范围的 65 或 85 人时，高次项{" "}
                              <MathFormula tex={String.raw`x^9`} /> 会被急剧放大，产生负数分钟或上百分钟的荒谬结果。
                            </p>
                          </ConceptTipPopover>
                        </div>
                        <div className="space-y-1 font-mono tabular-nums">
                          <div>近端 65 人：{theoryNearExtrapolation.message}</div>
                          <div>远端 85 人：{theoryExtrapolation.message}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between border-t border-[var(--ws-color-border-secondary)] pt-4">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={theorySlide === 0}
                  onClick={() => setTheorySlide((s) => Math.max(0, s - 1) as 0 | 1 | 2 | 3)}
                  className="h-8 gap-1 text-xs"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  上一页
                </Button>
                {theorySlide < 3 ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setTheorySlide((s) => Math.min(3, s + 1) as 0 | 1 | 2 | 3)}
                    className="h-8 gap-1 text-xs"
                  >
                    下一页
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleSelectStep("experiment")}
                    className="h-8 gap-1 text-xs"
                  >
                    进入 ④ 试验探究
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </section>
          </div>
        )}

        {/* ================= ④ 试验探究 ================= */}
        {step === "experiment" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-5 pb-8">
            <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1">
                <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  04 · 试验探究（约 12 分钟）
                </span>
                <h2 className="m-0 text-2xl font-semibold text-[var(--ws-color-text)]">
                  双关卡攻防 · 双误差回归实验室 · Python 接管
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ConceptTipPopover label="实验三步走" title="试验探究操作提示" variant="tip" align="right">
                  <p className="m-0">
                    1. <strong>攻防 2 关</strong>：先调小 LR 驯服发散，再给 9 次多项式加 L2 或降次压低测试集 MSE。
                  </p>
                  <p className="m-0">
                    2. <strong>双误差实验室</strong>：每次只改 1 个变量并「记入回归对照台账」，对照 Δ 变化。
                  </p>
                  <p className="m-0">
                    3. <strong>浏览器 Python</strong>：亲手补全 MSE 与梯度下降更新代码。
                  </p>
                </ConceptTipPopover>
                {[
                  { key: "game", label: "攻防闯关（2 关）", icon: Gamepad2 },
                  { key: "lab", label: "双误差回归实验室", icon: FlaskConical },
                  { key: "python", label: "真 Python 代码接管", icon: Code2 },
                ].map(({ key, label, icon: Icon }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setExpTab(key as "game" | "lab" | "python")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium",
                      expTab === key
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </header>

            {expTab === "game" && (
              <div className="space-y-4">
                <div className="grid gap-3 md:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setGameLevel(1)}
                    className={cn(
                      "flex items-center justify-between rounded-lg border p-3.5 text-left transition-colors",
                      gameLevel === 1
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    <div>
                      <div className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                        关卡 1 · 驯服发散学习率
                      </div>
                      <div className="mt-0.5 text-sm font-semibold text-[var(--ws-color-text)]">
                        把炸飞的 LR 调回稳步收敛（MSE ≤ 1.2）
                      </div>
                    </div>
                    {persisted.lrTamed && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ws-color-success-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ws-color-success)]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        已通关
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setGameLevel(2)}
                    className={cn(
                      "flex items-center justify-between rounded-lg border p-3.5 text-left transition-colors",
                      gameLevel === 2
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    <div>
                      <div className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                        关卡 2 · 压平 9 次过拟合波浪
                      </div>
                      <div className="mt-0.5 text-sm font-semibold text-[var(--ws-color-text)]">
                        用 L2 正则化或降次把测试集 MSE 压到 ≤ 2.2
                      </div>
                    </div>
                    {persisted.overfitDefused && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ws-color-success-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ws-color-success)]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        已通关
                      </span>
                    )}
                  </button>
                </div>

                {gameLevel === 1 ? (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                    <div className="space-y-3 lg:col-span-7">
                      <LossLandscapeSvg curve={theoryCurve} steps={g1Res.steps} showTangent />
                      <CanteenScatterCanvas
                        points={standardData}
                        predict={(x) => predictLinear(x, g1Res.finalW, g1Res.finalB)}
                        mainLabel={`GD 拟合线（LR=${g1Lr}）`}
                      />
                    </div>
                    <div className="space-y-4 lg:col-span-5">
                      <div
                        className={cn(
                          "rounded-lg border p-3.5 text-xs leading-relaxed",
                          g1Res.exploded
                            ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-text)]"
                            : g1Res.finalMse <= 1.2
                              ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-text)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        <div className="mb-1 flex items-center gap-1.5 font-semibold text-[var(--ws-color-text)]">
                          {g1Res.exploded ? (
                            <AlertTriangle className="h-4 w-4 text-[var(--ws-color-error)]" />
                          ) : g1Res.finalMse <= 1.2 ? (
                            <CheckCircle2 className="h-4 w-4 text-[var(--ws-color-success)]" />
                          ) : (
                            <AlertTriangle className="h-4 w-4 text-[var(--ws-color-warning)]" />
                          )}
                          <span>
                            {g1Res.exploded
                              ? `警报：当前 LR=${g1Lr} 让梯度下降发散炸飞！`
                              : g1Res.finalMse <= 1.2
                                ? persisted.lrTamed || g1Ran
                                  ? `已达标：当前 LR=${g1Lr} 稳步收敛至碗底（MSE = ${g1Res.finalMse}）！`
                                  : `已收敛：当前 LR=${g1Lr} 稳步滑向碗底（MSE = ${g1Res.finalMse} ≤ 1.2）`
                                : `慢爬中：当前 LR=${g1Lr} 终点 MSE = ${g1Res.finalMse}（仍高于 1.2）`}
                          </span>
                        </div>
                        {g1Res.exploded
                          ? "调整学习率 LR 与步数，再点击「运行梯度下降验枪」，让终点 MSE ≤ 1.2 且不炸飞。"
                          : g1Res.finalMse <= 1.2
                            ? persisted.lrTamed
                              ? "关卡 1 已通关！可继续调整 LR 感受收敛节奏，或切到关卡 2。"
                              : "参数已进入安全收敛区间，点击下方「运行梯度下降验枪」即可确认通关！"
                            : "步长偏小或步数不足，终点仍停在半山腰。对照左侧 U 型碗落点调整 LR 与步数，再点击「运行梯度下降验枪」。"}
                      </div>

                      <MathFormulaCard
                        label="梯度下降更新与通关标准"
                        tex={String.raw`w_{t+1} = w_t - \eta\frac{\partial \text{MSE}}{\partial w_t},\qquad \text{MSE}_{\text{终点}} \le 1.2`}
                        plainExplain="先拉小学习率 η 阻止轨迹跨过碗底炸飞，再配足迭代步数让小球稳步滑入谷底。"
                        legend={[
                          { tex: String.raw`\eta`, meaning: "学习率 LR（下方滑块调节）" },
                          { tex: String.raw`t`, meaning: "迭代步数 Steps" },
                        ]}
                      />

                      <label className="block space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span>学习率 LR</span>
                          <span className="font-mono font-semibold tabular-nums text-[var(--ws-color-primary)]">
                            {g1Lr}
                          </span>
                        </div>
                        <input
                          type="range"
                          min="0.005"
                          max="2.2"
                          step="0.005"
                          aria-label="关卡1学习率"
                          value={g1Lr}
                          onChange={(e) => setG1Lr(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>

                      <div className="flex flex-wrap gap-2">
                        {[0.005, 0.3, 1.2, 2.2].map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => setG1Lr(v)}
                            className="rounded border border-[var(--ws-color-border-secondary)] px-2.5 py-1 font-mono text-xs hover:border-[var(--ws-color-primary)]"
                          >
                            设为 LR={v}
                          </button>
                        ))}
                      </div>

                      <label className="block space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span>迭代步数 Steps</span>
                          <span className="font-mono font-semibold tabular-nums">{g1Steps} 步</span>
                        </div>
                        <input
                          type="range"
                          min="5"
                          max="80"
                          step="5"
                          value={g1Steps}
                          onChange={(e) => setG1Steps(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>

                      <div className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs tabular-nums">
                        <span>终点状态：</span>
                        {g1Res.exploded ? (
                          <span className="font-mono font-semibold text-[var(--ws-color-error)]">已炸飞！</span>
                        ) : (
                          <MathFormula tex={String.raw`\text{MSE} = ${g1Res.finalMse}`} />
                        )}
                        {g1Ran && !g1Res.exploded && g1Res.finalMse <= 1.2 && (
                          <span className="font-semibold text-[var(--ws-color-success)]">
                            已达标！
                          </span>
                        )}
                      </div>

                      <Button type="button" onClick={handleRunG1} className="h-9 w-full gap-1.5 text-xs">
                        <Play className="h-3.5 w-3.5" />
                        <span>运行梯度下降验枪</span>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                    <div className="lg:col-span-7">
                      <CanteenScatterCanvas
                        points={curvedData}
                        predict={g2Poly.predict}
                        mainLabel={`${g2Deg} 次多项式（λ=${g2Lambda}）`}
                        showTestPoints
                        showResiduals
                      />
                    </div>
                    <div className="space-y-4 lg:col-span-5">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3.5 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                        <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5 font-semibold text-[var(--ws-color-text)]">
                          <span className="inline-flex items-center gap-1.5">
                            <TrendingDown className="h-4 w-4 text-[var(--ws-color-primary)]" />
                            过拟合拆弹任务
                          </span>
                          <ConceptTipPopover label="降次 vs 加 L2？" title="两种防过拟合思路" align="right">
                            <p className="m-0">
                              <strong>降次（如改为 2 次）</strong>直接减少模型自由度；<strong>加 L2（增大 λ）</strong>保留高次项但用罚分压平剧烈抖动。试试对比二者的 85 人外推表现！
                            </p>
                          </ConceptTipPopover>
                        </div>
                        默认 9 次无约束（<MathFormula tex={String.raw`\lambda = 0`} />）剧烈过拟合，拖下方滑块让{" "}
                        <MathFormula tex={String.raw`\text{MSE}_{\text{测试}} \le 2.2`} />。
                      </div>

                      <MathFormulaCard
                        label="L2 岭回归目标"
                        tex={String.raw`L = \text{MSE} + \lambda \sum_{k=1}^{d} w_k^2`}
                        plainExplain="λ 越大，模型对大权重的罚分越重，曲线越平滑。"
                      />

                      <div className="grid grid-cols-2 gap-3 font-mono tabular-nums">
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                          <div className="text-xs text-[var(--ws-color-text-tertiary)]">训练 MSE</div>
                          <div className="mt-1 text-lg font-bold">{g2Poly.trainMse}</div>
                        </div>
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                          <div className="text-xs text-[var(--ws-color-text-tertiary)]">测试 MSE</div>
                          <div
                            className={cn(
                              "mt-1 text-lg font-bold",
                              g2Poly.testMse <= 2.2
                                ? "text-[var(--ws-color-success)]"
                                : "text-[var(--ws-color-error)]",
                            )}
                          >
                            {g2Poly.testMse}
                          </div>
                        </div>
                      </div>

                      <label className="block space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span>多项式次数 Degree</span>
                          <span className="font-mono font-semibold tabular-nums">{g2Deg} 次</span>
                        </div>
                        <input
                          type="range"
                          min="1"
                          max="9"
                          step="1"
                          value={g2Deg}
                          onChange={(e) => setG2Deg(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>

                      <label className="block space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span>L2 正则化强度 λ</span>
                          <span className="font-mono font-semibold tabular-nums">{g2Lambda}</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="2"
                          step="0.05"
                          value={g2Lambda}
                          onChange={(e) => setG2Lambda(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>

                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setG2Deg(9);
                            setG2Lambda(0.4);
                          }}
                          className="h-8 text-xs"
                        >
                          一键套上 L2 紧箍咒（λ=0.4）
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={handleVerifyG2}
                          className="h-8 gap-1.5 text-xs"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>压平过拟合验枪！</span>
                        </Button>
                      </div>

                      <div
                        className={cn(
                          "rounded-lg border p-2.5 text-xs leading-relaxed",
                          g2Extrapolation.absurd
                            ? "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-text)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        <span className="font-semibold">85 人外推体检：</span>
                        <span className="font-mono tabular-nums">{g2Extrapolation.message}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {expTab === "lab" && (
              <div className="space-y-4">
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                <div className="space-y-4 lg:col-span-7">
                  <CanteenScatterCanvas
                    points={labData}
                    predict={labPredict}
                    mainLabel={
                      labMode === "gd"
                        ? `梯度下降线性模型（LR=${labLr}）`
                        : `${labDeg} 次岭回归（λ=${labLambda}）`
                    }
                    showTestPoints
                    showResiduals
                    showErrorSquares={showLabSquares}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ws-color-text-secondary)]">
                    <button
                      type="button"
                      onClick={() => setShowLabSquares((v) => !v)}
                      className="inline-flex items-center gap-1 rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1 text-xs hover:border-[var(--ws-color-primary)]"
                    >
                      <Square className="h-3 w-3" />
                      {showLabSquares ? "隐藏红误差正方形" : "叠画红误差正方形（看 MSE 面积）"}
                    </button>
                    <span className="font-mono tabular-nums text-[var(--ws-color-text-tertiary)]">
                      {evaluateExtrapolationWarning(labPredict, 85).message}
                    </span>
                  </div>
                  {labMode === "gd" && (
                    <LossLandscapeSvg
                      curve={sampleLossCurve(labTrain, computeOlsLine(labTrain).b)}
                      steps={labGd.steps}
                      showTangent
                    />
                  )}
                </div>

                <div className="space-y-4 lg:col-span-5">
                  <div className="flex flex-wrap gap-2">
                    {(Object.keys(CANTEEN_PRESET_META) as CanteenPresetKey[]).map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setLabPreset(key)}
                        className={cn(
                          "rounded-md border px-2.5 py-1 text-xs font-medium",
                          labPreset === key
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {CANTEEN_PRESET_META[key].label}
                      </button>
                    ))}
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setLabMode("gd")}
                      className={cn(
                        "flex-1 rounded-md border py-1.5 text-xs font-medium",
                        labMode === "gd"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      梯度下降线性回归
                    </button>
                    <button
                      type="button"
                      onClick={() => setLabMode("poly")}
                      className={cn(
                        "flex-1 rounded-md border py-1.5 text-xs font-medium",
                        labMode === "poly"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      多项式 + L2 岭回归
                    </button>
                  </div>

                  {labMode === "gd" ? (
                    <div className="space-y-3">
                      <label className="block space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span>学习率 LR</span>
                          <span className="font-mono tabular-nums">{labLr}</span>
                        </div>
                        <input
                          type="range"
                          min="0.005"
                          max="2.2"
                          step="0.005"
                          value={labLr}
                          onChange={(e) => setLabLr(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                      <label className="block space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span>迭代步数</span>
                          <span className="font-mono tabular-nums">{labSteps}</span>
                        </div>
                        <input
                          type="range"
                          min="5"
                          max="100"
                          step="5"
                          value={labSteps}
                          onChange={(e) => setLabSteps(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <label className="block space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span>多项式次数</span>
                          <span className="font-mono tabular-nums">{labDeg} 次</span>
                        </div>
                        <input
                          type="range"
                          aria-label="实验室多项式次数滑块"
                          min="1"
                          max="9"
                          step="1"
                          value={labDeg}
                          onChange={(e) => setLabDeg(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                      <label className="block space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span>L2 正则化 λ</span>
                          <span className="font-mono tabular-nums">{labLambda}</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="2"
                          step="0.05"
                          value={labLambda}
                          onChange={(e) => setLabLambda(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs">
                    <MathFormula
                      tex={
                        labMode === "gd"
                          ? String.raw`\hat{y} = ${labGd.finalW.toFixed(3)}\,x + ${labGd.finalB.toFixed(2)}\quad (\eta=${labLr})`
                          : String.raw`L = \text{MSE} + ${labLambda}\sum_{k=1}^{${labDeg}} w_k^2`
                      }
                    />
                    <ConceptTipPopover label="看懂双误差" title="训练 MSE vs 测试 MSE" align="right">
                      <p className="m-0">
                        训练与测试 MSE 都很高＝<strong>欠拟合</strong>；训练极低但测试飙高＝<strong>过拟合</strong>，此时泛化落差{" "}
                        <MathFormula tex={String.raw`|\text{MSE}_{\text{测}} - \text{MSE}_{\text{训}}|`} /> 显著拉大。
                      </p>
                    </ConceptTipPopover>
                  </div>

                  <div className="grid grid-cols-2 gap-3 font-mono tabular-nums">
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                      <div className="text-xs text-[var(--ws-color-text-tertiary)]">训练集 MSE</div>
                      <div className="mt-1 text-lg font-bold">{labTrainMse}</div>
                    </div>
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                      <div className="text-xs text-[var(--ws-color-text-tertiary)]">测试集 MSE</div>
                      <div className="mt-1 text-lg font-bold text-[var(--ws-color-primary)]">
                        {labTestMse}
                      </div>
                    </div>
                  </div>

                  <Button type="button" onClick={handleLogLab} className="h-9 w-full gap-1.5 text-xs">
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    <span>记入回归对照台账</span>
                  </Button>

                  {persisted.labLogs.length > 0 && (
                    <div className="space-y-2 border-t border-[var(--ws-color-border-secondary)] pt-3">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>实验对照台账（{persisted.labLogs.length}）</span>
                        <button
                          type="button"
                          onClick={() =>
                            setPersisted((prev) => ({
                              ...prev,
                              labLogs: [],
                              bestTestMse: undefined,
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
                              测 {log.testMse}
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
                emptyHint="调整数据集、多项式次数、L2 正则化 λ 或切换梯度下降后再记入 1 组实验，即可自动对比训练集 MSE、测试集 MSE 与泛化落差的 Δ 变化。"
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
                    已自动注入 <code className="font-mono">CANTEEN_TRAIN</code>（10 组真实食堂排队样本
                    <code className="font-mono">(人数, 等待分钟)</code>），可自由实验梯度下降与离群点！
                  </span>
                }
                buildSandboxScript={buildSandboxScript}
                runChallengeLabel="运行并验证我的回归代码"
                passedLevels={persisted.passedPythonLevels}
                onPassLevel={(lv) => {
                  setPersisted((prev) => ({
                    ...prev,
                    passedPythonLevels: Array.from(new Set([...prev.passedPythonLevels, lv])),
                  }));
                }}
              />
            )}

            <div className="flex justify-end">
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
            courseBadge="机器学习 · 第 2 课"
            lessonTitle="回归与梯度下降：预测中午食堂还要排几分钟"
            cards={reportCards}
            sectionLabels={[
              "数据观察：离群点与弯曲队列对直线的影响",
              "梯度下降与过拟合规律（学习率 & L2 正则化）",
              "我们的建模收获与延伸思考",
            ]}
            sectionPlaceholders={[
              "记录你们手拖直线与切换数据集时的观察……",
              "总结学习率过大/过小、高次多项式过拟合与 L2 正则化的实验结论……",
              "写下本课核心收获或想在生活中用回归预测的场景……",
            ]}
            draft={persisted.reportDraft}
            onChangeDraft={(next) => setPersisted((prev) => ({ ...prev, reportDraft: next }))}
            onGenerateAutoDraft={generateAutoDraft}
            quizQuestions={REGRESSION_QUIZ_QUESTIONS}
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
  );
};
