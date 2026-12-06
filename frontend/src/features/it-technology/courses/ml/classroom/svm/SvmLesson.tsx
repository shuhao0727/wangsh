import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
  Code2,
  FlaskConical,
  Gamepad2,
  Play,
  RotateCcw,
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
  ConcentricLift3DSvg,
  CSweepCurveSvg,
  DrawVsSvmPkSvg,
  HingeLossCurveSvg,
  LagrangeAlphaBarChartSvg,
  RbfParamGridMatrix,
  SvmMarginCanvasSvg,
} from "./SvmCanvas";
import {
  buildSvmDataset,
  computeCSweep,
  computeKernelTrickComparison,
  computeRbfGrid,
  DEFAULT_RBF_GRID_C,
  DEFAULT_RBF_GRID_GAMMA,
  evaluateCandidateLine,
  lineFromAngleOffset,
  SVM_CANDIDATE_LINES,
  SVM_PRESET_META,
  SVM_QUIZ_QUESTIONS,
  trainSvm,
  transformSvmScale,
  type SvmKernelType,
  type SvmLabLog,
  type SvmPoint,
  type SvmPresetKey,
  type SvmScaleNormalizeMode,
} from "./svmEngine";
import { useLessonStep, usePersistedLessonState } from "../../../../classroom/useLessonSession";

interface SvmLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

const STORAGE_KEY = "wangsh_ml_svm_classroom_v1";

interface PersistedSvmState {
  pkPlayed: boolean;
  pkChoice: string;
  pkWon: boolean;
  exploreGuess: string;
  softMarginWon: boolean;
  liftWon: boolean;
  labLogs: SvmLabLog[];
  bestTestAcc?: number;
  bestSummary?: string;
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const DEFAULT_STATE: PersistedSvmState = {
  pkPlayed: false,
  pkChoice: "line-a",
  pkWon: false,
  exploreGuess: "",
  softMarginWon: false,
  liftWon: false,
  labLogs: [],
  passedPythonLevels: [],
  reportDraft: { groupName: "", members: "", section1: "", section2: "", section3: "" },
  quizAnswers: {},
};

function candidateToAngleOffset(w1: number, w2: number, b: number): { angleDeg: number; offset: number } {
  const norm = Math.hypot(w1, w2) || 1;
  const rawAngle = Math.round((Math.atan2(w2, w1) * 180) / Math.PI);
  const angleDeg = Math.max(15, Math.min(165, rawAngle));
  const offset = Number((b / norm).toFixed(2));
  return { angleDeg, offset };
}

const CORE_QUESTION =
  "同样能把两类样本分开的无数条直线中，为什么 SVM 偏要找最宽的隔离带？面对线性切不开的同心圆，它靠什么破局？";

const PY_LEVELS: PythonChallengeLevel[] = [
  {
    level: 1,
    title: "手写合页损失 hinge_loss（软间隔越界代价）",
    goal: "补全 hinge_loss(y, score)，根据函数间隔 margin = y * score 计算单样本的合页松弛代价。",
    targetHint:
      "当函数间隔 margin 达到 1 及以上时样本位于安全达标区，损失归零；不足 1 时惩罚随缺口（1 与 margin 之差）线性增大，可用内置取最大值函数截断负值。",
    blankCode: `def hinge_loss(y, score):
    # 任务：根据函数间隔 margin 计算单样本合页松弛代价（安全区为 0，越界线性受罚）
    margin = y * score
    return ___
`,
    solutionCode: `def hinge_loss(y, score):
    margin = y * score
    return max(0.0, 1.0 - margin)
`,
    buildHarness: (userCode) => `${userCode}

l_safe = hinge_loss(1, 1.5)
l_edge = hinge_loss(1, 1.0)
l_margin = hinge_loss(-1, -0.3)
l_wrong = hinge_loss(1, -0.5)
print(f"安全区={l_safe:.2f} | 边界={l_edge:.2f} | 走廊违例={l_margin:.2f} | 错分={l_wrong:.2f}")
if abs(l_safe) < 1e-6 and abs(l_edge) < 1e-6 and abs(l_margin - 0.7) < 1e-5 and abs(l_wrong - 1.5) < 1e-5:
    print("通关！合页损失只在安全带外（y*f >= 1）为零，越界越深惩罚线性增长。")
    print("__PASS_LEVEL__")
else:
    print("结果尚未匹配：请检查安全达标区（margin >= 1）是否归零，以及走廊内与错分样本的惩罚是否随缺口线性增长。")
`,
  },
  {
    level: 2,
    title: "实现 RBF 高斯核相似度 rbf_kernel",
    goal: "补全 rbf_kernel(p1, p2, gamma)，根据两点欧氏距离平方 dist_sq 与带宽 gamma 计算高斯核相似度。",
    targetHint:
      "两点距离平方 dist_sq 已算好：将带宽 gamma 与距离平方的乘积取负号后送入指数函数，保证同点相似度为 1、距离越远衰减越快。",
    blankCode: `import math

def rbf_kernel(p1, p2, gamma=2.5):
    # 任务：基于 dist_sq 与 gamma 返回高斯核相似度（同点为 1，距离越远指数衰减）
    dist_sq = (p1[0] - p2[0]) ** 2 + (p1[1] - p2[1]) ** 2
    return ___
`,
    solutionCode: `import math

def rbf_kernel(p1, p2, gamma=2.5):
    dist_sq = (p1[0] - p2[0]) ** 2 + (p1[1] - p2[1]) ** 2
    return math.exp(-gamma * dist_sq)
`,
    buildHarness: (userCode) => `${userCode}

s_same = rbf_kernel((0.0, 0.0), (0.0, 0.0), 2.5)
s_mid = rbf_kernel((0.0, 0.0), (0.3, 0.4), 2.5)
s_narrow = rbf_kernel((0.0, 0.0), (0.3, 0.4), 25.0)
print(f"同点={s_same:.4f} | γ=2.5 距离0.5={s_mid:.4f} | γ=25 距离0.5={s_narrow:.6f}")
if abs(s_same - 1.0) < 1e-6 and abs(s_mid - math.exp(-0.625)) < 1e-5 and s_narrow < 0.005:
    print("通关！γ 过大时，距离 0.5 的邻居相似度瞬间跌近 0，模型退化成孤岛过拟合。")
    print("__PASS_LEVEL__")
else:
    print("结果尚未匹配：请检查指数衰减项是否同时包含负号、带宽 gamma 与距离平方 dist_sq。")
`,
  },
  {
    level: 3,
    title: "用 x²+y² 升维实现同心圆分类",
    goal: "补全 classify_ring(x, y, cutoff=0.32)，构造径向高度特征 z，将内圈判定为 +1、外环判定为 -1。",
    targetHint:
      "思考内圈与外环最本质的几何差异——到原点的半径距离：用坐标 x、y 构造一个与圆心距离平方成正比的第三维高度特征 z。",
    blankCode: `def classify_ring(x, y, cutoff=0.32):
    # 任务：构造径向高度特征 z（与到圆心距离平方相关），区分内圈(+1)与外环(-1)
    z = ___
    return 1 if z <= cutoff else -1
`,
    solutionCode: `def classify_ring(x, y, cutoff=0.32):
    z = x * x + y * y
    return 1 if z <= cutoff else -1
`,
    buildHarness: (userCode) => `${userCode}

samples = [
    (0.1, 0.2, 1), (-0.25, 0.15, 1), (0.0, -0.3, 1),
    (0.8, 0.1, -1), (-0.6, -0.6, -1), (0.0, 0.85, -1),
]
acc = sum(1 for x, y, lbl in samples if classify_ring(x, y) == lbl) / len(samples) * 100
print(f"同心圆升维测试准确率={acc:.1f}% | (0.3,0.3)->{classify_ring(0.3,0.3)} | (0.5,0.5)->{classify_ring(0.5,0.5)}")
if acc == 100.0 and classify_ring(0.3, 0.3, 0.32) == 1 and classify_ring(0.5, 0.5, 0.32) == -1:
    print("通关！仅靠 1 行径向升维，同心圆在三维空间一刀水平劈开！")
    print("__PASS_LEVEL__")
else:
    print("分类结果尚未匹配：思考怎样用 x 和 y 表达每个点到圆心距离的平方作为高度 z。")
`,
  },
];

const SANDBOX_TEMPLATES: PythonSandboxTemplate[] = [
  {
    id: "hinge-c-compare",
    label: "宽马路 vs 窄马路对比（含目标代价）",
    code: `import math

# 在当前步骤②注入的 SVM_TRAIN / SVM_TEST 上对比不同 C 的间隔与合页惩罚
for c_val in [0.2, 2.0, 50.0]:
    w1, w2, b = 0.0, 0.0, 0.0
    for _ in range(350):
        dw1, dw2, db = w1, w2, 0.0
        for x, y, lbl in SVM_TRAIN:
            if lbl * (w1*x + w2*y + b) < 1.0:
                dw1 -= c_val * lbl * x
                dw2 -= c_val * lbl * y
                db -= c_val * lbl
        w1 -= 0.05 * dw1 / max(1, len(SVM_TRAIN))
        w2 -= 0.05 * dw2 / max(1, len(SVM_TRAIN))
        b -= 0.05 * db / max(1, len(SVM_TRAIN))
    margin = 2.0 / max(1e-6, math.hypot(w1, w2))
    half_w2 = 0.5 * (w1*w1 + w2*w2)
    sum_xi = sum(max(0.0, 1.0 - l*(w1*x + w2*y + b)) for x, y, l in SVM_TRAIN)
    te = sum(1 for x,y,l in SVM_TEST if (1 if w1*x+w2*y+b>=0 else -1)==l) / max(1, len(SVM_TEST)) * 100
    print(f"C={c_val:<4} | 宽={margin:.3f} | 0.5||w||^2={half_w2:.2f} | C*Σξ={c_val*sum_xi:.2f} | 测={te:5.1f}%")
`,
  },
  {
    id: "lift-r2-demo",
    label: "1 行 x²+y² 升维切当前数据",
    code: `# 直接在当前步骤②注入的 SVM_TRAIN / SVM_TEST 上计算 z = x*x + y*y
pos_z = [x*x + y*y for x, y, l in SVM_TRAIN if l == 1]
neg_z = [x*x + y*y for x, y, l in SVM_TRAIN if l == -1]
mean_pos = sum(pos_z) / max(1, len(pos_z))
mean_neg = sum(neg_z) / max(1, len(neg_z))
cut_z = (mean_pos + mean_neg) / 2
sign = 1 if mean_pos <= mean_neg else -1
te_hits = sum(1 for x, y, l in SVM_TEST if (sign if x*x + y*y <= cut_z else -sign) == l)
print(f"正类均值 z={mean_pos:.3f} | 负类均值 z={mean_neg:.3f} | 阈值 z_cut={cut_z:.3f}")
if abs(mean_pos - mean_neg) < 0.12:
    print("提示：当前步骤②为线性分布，请切换步骤②至「同心圆靶场」再运行即可见 100% 奇迹！")
print(f"仅用 z = x²+y² 在 SVM_TEST({len(SVM_TEST)}点) 上测试准确率 = {te_hits/max(1,len(SVM_TEST))*100:.1f}%")
`,
  },
  {
    id: "rbf-kernel-probe",
    label: "RBF 核带宽 γ 扫描当前数据",
    code: `import math

# 用当前 SVM_TRAIN 做 RBF 高斯核投票预测，观察 γ 从宽泛到孤岛过拟合的变化
for gamma in [0.4, 2.5, 10.0, 25.0]:
    hits = 0
    for tx, ty, tlbl in SVM_TEST:
        score = sum(lbl * math.exp(-gamma * ((tx-x)**2 + (ty-y)**2)) for x, y, lbl in SVM_TRAIN)
        if (1 if score >= 0 else -1) == tlbl:
            hits += 1
    acc = hits / max(1, len(SVM_TEST)) * 100
    print(f"γ={gamma:<5} -> RBF 核在 SVM_TEST({len(SVM_TEST)}点) 测试准确率 = {acc:5.1f}%")
`,
  },
  {
    id: "scale-bomb-normalize",
    label: "量纲 ×10 炸弹 vs 标准化修复",
    code: `import math

def rbf_acc(tr, te, gamma=8.0):
    hits = 0
    for tx, ty, tl in te:
        s = sum(l * math.exp(-gamma * ((tx-x)**2 + (ty-y)**2)) for x, y, l in tr)
        if (1 if s >= 0 else -1) == tl:
            hits += 1
    return hits / max(1, len(te)) * 100

bombed_tr = [(x*10, y, l) for x, y, l in SVM_TRAIN]
bombed_te = [(x*10, y, l) for x, y, l in SVM_TEST]
xs = [x for x, _, _ in bombed_tr]
ys = [y for _, y, _ in bombed_tr]
x_lo, x_hi = min(xs), max(xs)
y_lo, y_hi = min(ys), max(ys)
norm_tr = [(2*(x-x_lo)/(x_hi-x_lo or 1)-1, 2*(y-y_lo)/(y_hi-y_lo or 1), l) for x, y, l in bombed_tr]
norm_te = [(2*(x-x_lo)/(x_hi-x_lo or 1)-1, 2*(y-y_lo)/(y_hi-y_lo or 1), l) for x, y, l in bombed_te]

print(f"未标准化 (X₁×10 炸弹) RBF 测试率 = {rbf_acc(bombed_tr, bombed_te):.1f}%")
print(f"Min-Max [-1,1] 修复后 RBF 测试率 = {rbf_acc(norm_tr, norm_te):.1f}%")
`,
  },
];

const KERNEL_TRICK_PRESETS: {
  id: string;
  label: string;
  x: [number, number];
  z: [number, number];
  desc: string;
}[] = [
  {
    id: "inner-pair",
    label: "一对内圈绿点",
    x: [0.2, 0.1],
    z: [-0.15, 0.25],
    desc: "两点半径平方均很小，同属内圈正类",
  },
  {
    id: "cross-ring",
    label: "内圈绿 vs 外环红",
    x: [0.2, 0.1],
    z: [0.75, 0.35],
    desc: "一低一高，z=x²+y² 将外环大幅抬高",
  },
  {
    id: "outer-pair",
    label: "一对外环红点",
    x: [0.75, 0.35],
    z: [-0.6, 0.6],
    desc: "两点虽分居对角，但半径平方都很高",
  },
];

export const SvmLesson: React.FC<SvmLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [projectorMode, setProjectorMode] = useState(false);
  const [persisted, setPersisted] = usePersistedLessonState(STORAGE_KEY, DEFAULT_STATE);

  // Step 1 Intro PK (Angle/Offset interactive + A/B/C presets vs SVM optimal)
  const [pkSelectedId, setPkSelectedId] = useState<string>(persisted.pkChoice || "line-a");
  const [pkAngleDeg, setPkAngleDeg] = useState<number>(45);
  const [pkOffset, setPkOffset] = useState<number>(-0.2);
  const [pkRevealed, setPkRevealed] = useState<boolean>(false);

  // Step 2 Explore
  const [explorePreset, setExplorePreset] = useState<SvmPresetKey>("soft_outlier");
  const [explorePoints, setExplorePoints] = useState<SvmPoint[]>(() =>
    buildSvmDataset("soft_outlier"),
  );
  const [exploreKernel, setExploreKernel] = useState<SvmKernelType>("linear");
  const [exploreC, setExploreC] = useState<number>(0.2);
  const [addLabel, setAddLabel] = useState<-1 | 1>(1);
  const [scaleBomb, setScaleBomb] = useState<boolean>(false);
  const [scaleNormalized, setScaleNormalized] = useState<boolean>(false);

  // Step 3 Theory
  const [theorySlide, setTheorySlide] = useState<0 | 1 | 2 | 3>(0);
  const [stripNonSv, setStripNonSv] = useState<boolean>(false);
  const [theory0HoverId, setTheory0HoverId] = useState<string | null>(null);
  const [theoryC, setTheoryC] = useState<number>(0.2);
  const [theory1HoverId, setTheory1HoverId] = useState<string | null>(null);
  const [liftFactor, setLiftFactor] = useState<number>(0);
  const [yawDeg, setYawDeg] = useState<number>(28);
  const [liftAnimating, setLiftAnimating] = useState<boolean>(false);
  const [ktPresetId, setKtPresetId] = useState<string>("cross-ring");
  const [theoryKernel, setTheoryKernel] = useState<SvmKernelType>("rbf");
  const [theoryRbfC, setTheoryRbfC] = useState<number>(5);
  const [theoryGamma, setTheoryGamma] = useState<number>(2.5);
  const [gridPreset, setGridPreset] = useState<"concentric_rings" | "soft_outlier">(
    "concentric_rings",
  );

  // Step 4 Experiment
  const [expTab, setExpTab] = useState<"game" | "lab" | "python">("game");
  const [gameLevel, setGameLevel] = useState<1 | 2>(1);
  const [g1C, setG1C] = useState<number>(50);
  const [g2Kernel, setG2Kernel] = useState<SvmKernelType>("linear");
  const [g2Gamma, setG2Gamma] = useState<number>(2.5);

  // Lab
  const [labPreset, setLabPreset] = useState<SvmPresetKey>("soft_outlier");
  const [labKernel, setLabKernel] = useState<SvmKernelType>("linear");
  const [labC, setLabC] = useState<number>(0.5);
  const [labGamma, setLabGamma] = useState<number>(2.5);

  const [step, handleSelectStep] = useLessonStep(initialStep, onChangeStepUrl, (next, subTab) => {
    if (
      next === "experiment" &&
      (subTab === "game" || subTab === "lab" || subTab === "python")
    ) {
      setExpTab(subTab);
    }
  });

  // Reference datasets
  const lgPoints = useMemo(() => buildSvmDataset("linear_gap"), []);
  const soPoints = useMemo(() => buildSvmDataset("soft_outlier"), []);
  const crPoints = useMemo(() => buildSvmDataset("concentric_rings"), []);

  const lgOptModel = useMemo(
    () => trainSvm(lgPoints, { kernel: "linear", C: 10 }),
    [lgPoints],
  );

  const userCustomLine = useMemo(() => {
    if (pkSelectedId !== "custom") {
      const found = SVM_CANDIDATE_LINES.find((l) => l.id === pkSelectedId);
      if (found) {
        return { w1: found.w1, w2: found.w2, b: found.b, label: found.label };
      }
    }
    const { w1, w2, b } = lineFromAngleOffset(pkAngleDeg, pkOffset);
    return { w1, w2, b, label: `自绘直线 (${pkAngleDeg}°, b=${pkOffset.toFixed(2)})` };
  }, [pkSelectedId, pkAngleDeg, pkOffset]);

  const userPkStats = useMemo(
    () => evaluateCandidateLine(lgPoints, userCustomLine.w1, userCustomLine.w2, userCustomLine.b),
    [lgPoints, userCustomLine],
  );

  const candidateStats = useMemo(
    () =>
      SVM_CANDIDATE_LINES.map((ln) => ({
        line: ln,
        stats: evaluateCandidateLine(lgPoints, ln.w1, ln.w2, ln.b),
      })),
    [lgPoints],
  );

  const crLinearRef = useMemo(
    () => trainSvm(crPoints, { kernel: "linear", C: 1 }),
    [crPoints],
  );
  const crLiftRef = useMemo(
    () => trainSvm(crPoints, { kernel: "lift_r2", C: 5 }),
    [crPoints],
  );

  // Step 2 Explore model (with optional x*10 bomb & normalization)
  const scaleNormalizeMode: SvmScaleNormalizeMode = !scaleBomb
    ? "none"
    : scaleNormalized
      ? "minmax"
      : "none";

  const exploreScaled = useMemo(
    () =>
      transformSvmScale(explorePoints, {
        scaleX: scaleBomb ? 10 : 1,
        normalize: scaleNormalizeMode,
      }),
    [explorePoints, scaleBomb, scaleNormalizeMode],
  );

  const exploreModel = useMemo(
    () =>
      trainSvm(exploreScaled.points, {
        kernel: exploreKernel,
        C: exploreC,
        gamma: 2.5,
      }),
    [exploreScaled.points, exploreKernel, exploreC],
  );

  const exploreBaselineModel = useMemo(
    () =>
      trainSvm(explorePoints, {
        kernel: exploreKernel,
        C: exploreC,
        gamma: 2.5,
      }),
    [explorePoints, exploreKernel, exploreC],
  );

  const exploreAngleInfo = useMemo(() => {
    const baseW = exploreBaselineModel.w;
    const curW = exploreModel.w;
    const baseAng =
      baseW && Math.hypot(baseW[0], baseW[1]) > 1e-3
        ? Math.round((Math.atan2(baseW[1], baseW[0]) * 180) / Math.PI)
        : null;
    const rawW1 = curW ? (scaleBomb && !scaleNormalized ? curW[0] * 10 : curW[0]) : 0;
    const rawW2 = curW ? curW[1] : 0;
    const curAng =
      curW && Math.hypot(rawW1, rawW2) > 1e-3
        ? Math.round((Math.atan2(rawW2, rawW1) * 180) / Math.PI)
        : null;
    return { baseAng, curAng };
  }, [exploreBaselineModel.w, exploreModel.w, scaleBomb, scaleNormalized]);

  // Step 3 Theory computations
  const lgFullModel = useMemo(
    () => trainSvm(lgPoints, { kernel: "linear", C: 10 }),
    [lgPoints],
  );
  const lgSlide0Points = useMemo(() => {
    if (!stripNonSv) return lgPoints;
    const svSet = new Set(lgFullModel.supportVectorIds);
    return lgPoints.filter((p) => p.split === "test" || svSet.has(p.id));
  }, [lgPoints, stripNonSv, lgFullModel.supportVectorIds]);

  const lgSlide0Model = useMemo(
    () => trainSvm(lgSlide0Points, { kernel: "linear", C: 10 }),
    [lgSlide0Points],
  );

  const softCSweep = useMemo(() => computeCSweep(soPoints), [soPoints]);
  const theorySoftModel = useMemo(
    () => trainSvm(soPoints, { kernel: "linear", C: theoryC }),
    [soPoints, theoryC],
  );

  const hingeZoneCounts = useMemo(() => {
    let safe = 0;
    let margin = 0;
    let misclassified = 0;
    Object.values(theorySoftModel.pointDiagnostics).forEach((d) => {
      if (d.zone === "safe") safe += 1;
      else if (d.zone === "margin") margin += 1;
      else misclassified += 1;
    });
    return { safe, margin, misclassified };
  }, [theorySoftModel.pointDiagnostics]);

  useEffect(() => {
    if (!liftAnimating) return;
    const timer = window.setInterval(() => {
      setLiftFactor((prev) => {
        if (prev >= 1) {
          setLiftAnimating(false);
          return 1;
        }
        return Number(Math.min(1, prev + 0.08).toFixed(2));
      });
    }, 60);
    return () => window.clearInterval(timer);
  }, [liftAnimating]);

  const activeKtPreset = useMemo(
    () => KERNEL_TRICK_PRESETS.find((p) => p.id === ktPresetId) ?? KERNEL_TRICK_PRESETS[1],
    [ktPresetId],
  );
  const ktComparison = useMemo(
    () => computeKernelTrickComparison(activeKtPreset.x, activeKtPreset.z, 2.5),
    [activeKtPreset],
  );

  const tab4Points = useMemo(
    () => (gridPreset === "concentric_rings" ? crPoints : soPoints),
    [gridPreset, crPoints, soPoints],
  );

  const theoryKernelModel = useMemo(
    () => trainSvm(tab4Points, { kernel: theoryKernel, C: theoryRbfC, gamma: theoryGamma }),
    [tab4Points, theoryKernel, theoryRbfC, theoryGamma],
  );

  const rbfGridCells = useMemo(
    () => computeRbfGrid(tab4Points, DEFAULT_RBF_GRID_C, DEFAULT_RBF_GRID_GAMMA),
    [tab4Points],
  );

  // Step 4 Game models
  const g1Model = useMemo(
    () => trainSvm(soPoints, { kernel: "linear", C: g1C }),
    [soPoints, g1C],
  );
  const g2Model = useMemo(
    () => trainSvm(crPoints, { kernel: g2Kernel, C: 5, gamma: g2Gamma }),
    [crPoints, g2Kernel, g2Gamma],
  );

  // Step 4 Lab
  const labPoints = useMemo(() => buildSvmDataset(labPreset), [labPreset]);
  const labModel = useMemo(
    () => trainSvm(labPoints, { kernel: labKernel, C: labC, gamma: labGamma }),
    [labPoints, labKernel, labC, labGamma],
  );
  const labCSweep = useMemo(() => computeCSweep(labPoints), [labPoints]);

  // Handlers
  const handleSelectCandidateLine = (id: string) => {
    setPkSelectedId(id);
    const ln = SVM_CANDIDATE_LINES.find((l) => l.id === id);
    if (ln) {
      const { angleDeg, offset } = candidateToAngleOffset(ln.w1, ln.w2, ln.b);
      setPkAngleDeg(angleDeg);
      setPkOffset(offset);
    }
  };

  const handleRevealPk = () => {
    setPkRevealed(true);
    const won =
      userPkStats.trainAcc === 100 &&
      userPkStats.testAcc === 100 &&
      userPkStats.corridorWidth >= lgOptModel.marginWidth * 0.78;
    setPersisted((prev) => ({
      ...prev,
      pkPlayed: true,
      pkChoice: pkSelectedId,
      pkWon: won,
    }));
    if (won) {
      showMessage.success(
        `挑战成功！你的隔离带宽度 ${userPkStats.corridorWidth.toFixed(3)}，100% 扛住了所有漂移测试点！`,
      );
    } else {
      showMessage.info(
        `当前训练率 ${userPkStats.trainAcc}%、漂移测试率 ${userPkStats.testAcc}%（撞线 ${userPkStats.testErrors} 点），安全带宽度 ${userPkStats.corridorWidth.toFixed(3)}（SVM 最优 ${lgOptModel.marginWidth.toFixed(3)}）。对照左右两图：怎样调整倾角与平移，让两类最近点同时离分界线更远？`,
      );
    }
  };

  const handleSwitchExplorePreset = (preset: SvmPresetKey) => {
    setExplorePreset(preset);
    setExplorePoints(buildSvmDataset(preset));
  };

  const handleAddExplorePoint = (x: number, y: number, label: -1 | 1) => {
    const rawX = scaleBomb && !scaleNormalized ? Number((x / 10).toFixed(3)) : x;
    const id = `usr-${Date.now()}-${Math.round(Math.random() * 1000)}`;
    setExplorePoints((prev) => [
      ...prev,
      {
        id,
        name: label === 1 ? `自加绿点#${prev.length + 1}` : `自加红点#${prev.length + 1}`,
        x: rawX,
        y,
        label,
        split: "train",
        note: "课堂手点新增",
      },
    ]);
  };

  const handleRemoveExplorePoint = (id: string) => {
    const wasSv = exploreModel.supportVectorIds.includes(id);
    setExplorePoints((prev) => prev.filter((p) => p.id !== id));
    if (wasSv) {
      showMessage.info("你移除了关键「支持向量」，安全隔离带位置将发生偏移！");
    } else {
      showMessage.success("你移除了一颗内部普通点（α=0），马路边界几乎纹丝不动！");
    }
  };

  const handleVerifyG1 = () => {
    const svPct = Math.round(g1Model.svRatio * 100);
    if (g1Model.testAcc >= 90 && g1Model.marginWidth >= 0.4) {
      setPersisted((prev) => ({ ...prev, softMarginWon: true }));
      showMessage.success(
        `软间隔拆弹通关！宽度 ${g1Model.marginWidth.toFixed(3)}，新样本准确率 ${g1Model.testAcc}%，越界 ${g1Model.objective.slackCount} 点，支持向量占比 ${svPct}%`,
      );
    } else {
      showMessage.warning(
        g1Model.marginWidth < 0.4
          ? `当前隔离带宽度 ${g1Model.marginWidth.toFixed(3)}、测试率 ${g1Model.testAcc}%（越界 ${g1Model.objective.slackCount} 点，SV 占比 ${svPct}%）。在目标函数 ½||w||² + C·Σξ_i 中，惩罚 C 偏大为何会把走廊越挤越窄？观察放宽越界容忍后的变化。`
          : `当前隔离带宽度 ${g1Model.marginWidth.toFixed(3)}，但测试率仅 ${g1Model.testAcc}%（越界 ${g1Model.objective.slackCount} 点）。是否对越界惩罚过轻，导致正常样本也被放过？`,
      );
    }
  };

  const handleVerifyG2 = () => {
    const svPct = Math.round(g2Model.svRatio * 100);
    if (g2Model.testAcc >= 95 && g2Model.overfitGap <= 8 && g2Model.svRatio < 0.78) {
      setPersisted((prev) => ({ ...prev, liftWon: true }));
      showMessage.success(
        `维度突破通关！测试准确率达 ${g2Model.testAcc}%（落差 ${g2Model.overfitGap}%，SV 占比 ${svPct}%，越界 ${g2Model.objective.slackCount} 点）`,
      );
    } else if (g2Model.testAcc >= 95 && g2Model.svRatio >= 0.78) {
      showMessage.warning(
        `当前测试率虽达 ${g2Model.testAcc}%，但支持向量占比高达 ${svPct}%（${g2Model.svCount}/${g2Model.trainCount} 个训练点都成了支撑点）。画布边界是否出现了紧贴样本的孤岛？怎样调整核函数或带宽来降低复杂度？`,
      );
    } else if (g2Kernel === "linear") {
      showMessage.warning(
        `当前 2D 直线测试率仅 ${g2Model.testAcc}%（越界 ${g2Model.objective.slackCount} 点）。回想核心问题：内外嵌套的同心圆在二维平面为何切不开？试试切换映射或核函数视角。`,
      );
    } else {
      showMessage.warning(
        `当前测试率 ${g2Model.testAcc}%、落差 ${g2Model.overfitGap}%（SV 占比 ${svPct}%，越界 ${g2Model.objective.slackCount} 点），尚未同时满足高泛化与低复杂度。观察画布边界，带宽是否过宽导致欠拟合，或过窄导致孤岛化？`,
      );
    }
  };

  const handleLogLab = () => {
    const svPct = Math.round(labModel.svRatio * 100);
    const summary = `${SVM_PRESET_META[labPreset].label.slice(0, 4)} · ${labKernel} · C=${labC}${labKernel === "rbf" ? ` · γ=${labGamma}` : ""} · SV ${svPct}%`;
    const entry: SvmLabLog = {
      id: `svm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      summary,
      preset: labPreset,
      kernel: labKernel,
      C: labC,
      gamma: labGamma,
      trainAcc: labModel.trainAcc,
      testAcc: labModel.testAcc,
      marginWidth: labModel.marginWidth,
      svCount: labModel.svCount,
      svRatio: labModel.svRatio,
      slackCount: labModel.objective.slackCount,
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
    showMessage.success(
      `已记入 SVM 对照台账（测试 ${labModel.testAcc}% · SV ${labModel.svCount}个/${svPct}% · 越界 ${labModel.objective.slackCount} 点）`,
    );
  };

  const buildSandboxScript = (userCode: string) => {
    const trainArr = explorePoints
      .filter((p) => p.split === "train")
      .map((p) => [p.x, p.y, p.label]);
    const testArr = explorePoints
      .filter((p) => p.split === "test")
      .map((p) => [p.x, p.y, p.label]);
    return `SVM_TRAIN = ${JSON.stringify(trainArr)}\nSVM_TEST = ${JSON.stringify(testArr)}\n\n${userCode}`;
  };

  const reportCards: ReportMetricCard[] = [
    {
      label: "情景引入 · 手绘 PK SVM",
      value: persisted.pkPlayed ? (persisted.pkWon ? "追平最大间隔✓" : "体验贴边撞车") : "待调线 PK",
      sub: "最宽对称隔离带 100% 扛住漂移",
      highlight: persisted.pkWon,
      jumpLabel: "去选线",
      jumpStep: "intro",
    },
    {
      label: "双关卡 · 软间隔与升维",
      value: `${persisted.softMarginWon ? "软间隔控宽✓" : "软间隔待关"} · ${persisted.liftWon ? "升维破圆✓" : "升维待关"}`,
      sub: "控 ξ 越界数量 + 抑制 SV 占比爆炸",
      highlight: persisted.softMarginWon && persisted.liftWon,
      jumpLabel: "去闯关",
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "实验室最高测试率",
      value: persisted.bestTestAcc !== undefined ? `${persisted.bestTestAcc}%` : "暂无记录",
      sub: persisted.bestSummary || "前往 SVM 实验室记录参数对比",
      jumpLabel: "做实验",
      jumpStep: "experiment",
      jumpSubTab: "lab",
    },
    {
      label: "Python 编程接管",
      value: `${persisted.passedPythonLevels.length} / 3 关`,
      sub: "合页损失 · RBF 核打分 · x²+y² 升维",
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
          { label: "测试准确率", value: log.testAcc, unit: "%", decimals: 1, higherBetter: true },
          { label: "隔离带宽度", value: log.marginWidth, decimals: 3, higherBetter: true },
          {
            label: "SV 占比",
            value: Math.round((log.svRatio ?? 0) * 100),
            unit: "%",
            decimals: 0,
            higherBetter: false,
          },
          {
            label: "越界松弛点数",
            value: log.slackCount ?? 0,
            unit: " 点",
            decimals: 0,
            higherBetter: false,
          },
        ],
      })),
    [persisted.labLogs],
  );

  const generateAutoDraft = (): ClassroomReportDraft => {
    const pkData = persisted.pkPlayed
      ? `手绘 PK：${persisted.pkWon ? "追平最大间隔✓" : "体验贴边撞车"}（当前宽度 ${userPkStats.corridorWidth.toFixed(3)} / 漂移测 ${userPkStats.testAcc}% vs SVM 最优宽度 ${lgOptModel.marginWidth.toFixed(3)} / 漂移测 ${lgOptModel.testAcc}%）`
      : "手绘 PK：尚未验阵";
    const bestLabData = persisted.bestSummary
      ? `实验室已记 ${persisted.labLogs.length} 组，最高测试率 ${persisted.bestTestAcc}%（${persisted.bestSummary}）`
      : `实验室已记 ${persisted.labLogs.length} 组实验`;
    const guessNote = persisted.exploreGuess.trim();
    return {
      groupName: persisted.reportDraft.groupName || "第 1 探究小组",
      members: persisted.reportDraft.members,
      section1: [
        `【实测数据】${pkData}；工作台（${SVM_PRESET_META[explorePreset].label} · ${exploreKernel} · C=${exploreC}${scaleBomb ? (scaleNormalized ? " · 量纲已标准化" : " · X₁×10 未标准化") : ""}）：测试率 ${exploreModel.testAcc}%、隔离带宽度 ${exploreModel.marginWidth.toFixed(3)}、支持向量 ${exploreModel.svCount} 个（占比 ${Math.round(exploreModel.svRatio * 100)}%）。`,
        `【我们的结论】：${guessNote || "（请结合上述数据，用 1～2 句话写出你们发现的规律）"}`,
      ].join("\n"),
      section2: [
        `【实测数据】双关卡状态：${persisted.softMarginWon ? "软间隔控宽✓" : `关卡1当前 C=${g1C} → 宽 ${g1Model.marginWidth.toFixed(3)} / 测 ${g1Model.testAcc}%`} · ${persisted.liftWon ? "升维破圆✓" : `关卡2当前 ${g2Kernel} → 测 ${g2Model.testAcc}% / SV ${Math.round(g2Model.svRatio * 100)}%`}；同心圆对照：2D 直线测试 ${crLinearRef.testAcc}% vs x²+y² 升维测试 ${crLiftRef.testAcc}%。`,
        "【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）",
      ].join("\n"),
      section3: [
        `【实测数据】Python 实操通关 ${persisted.passedPythonLevels.length}/3 关；${bestLabData}。`,
        "【我们的结论】：（请结合上述数据与核心问题，用 1～2 句话写出 SVM 调参或核函数选型的思考）",
      ].join("\n"),
    };
  };

  // Objective bar percentages for Explore & Theory
  const exploreTotalObj = Math.max(1e-4, exploreModel.objective.total);
  const exploreWSqPct = Math.round((exploreModel.objective.halfWSq / exploreTotalObj) * 100);
  const exploreSlackPct = 100 - exploreWSqPct;

  const theoryTotalObj = Math.max(1e-4, theorySoftModel.objective.total);
  const theoryWSqPct = Math.round((theorySoftModel.objective.halfWSq / theoryTotalObj) * 100);
  const theorySlackPct = 100 - theoryWSqPct;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)]">
      <LessonHeaderBar
        step={step}
        onSelectStep={handleSelectStep}
        projectorMode={projectorMode}
        onToggleProjector={() => setProjectorMode((p) => !p)}
        coreQuestion={CORE_QUESTION}
        worksheet={buildMlLessonWorksheet("svm", {
          draft: persisted.reportDraft,
          cards: reportCards,
          passedPythonLevels: persisted.passedPythonLevels,
          quizQuestions: SVM_QUIZ_QUESTIONS,
          quizAnswers: persisted.quizAnswers,
        })}
        rightSlot={
          <span className="hidden rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] md:inline-flex">
            第 6 课 · 支持向量机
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
                  最宽安全隔离带挑战：3 条 100% 全对的直线，谁能顶住测试点漂移？
                </h2>
                <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                  先点选候选直线或拖动角度 <MathFormula tex={String.raw`\theta`} /> 与截距{" "}
                  <MathFormula tex="b" />，再释放漂移测试点，对比贴边线与 SVM 最宽隔离带的抗噪表现。
                </p>
              </header>

              {/* 主 PK 台：左右同屏对比（手绘边界 vs SVM 最优最大间隔） */}
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                <DrawVsSvmPkSvg
                  points={lgPoints}
                  userLine={userCustomLine}
                  userStats={userPkStats}
                  svmModel={lgOptModel}
                  showTest={pkRevealed}
                />

                {/* 候选快捷线 + 手调角度/偏置滑块 */}
                <div className="grid gap-4 border-t border-[var(--ws-color-border-secondary)] pt-4 lg:grid-cols-12">
                  <div className="space-y-3 lg:col-span-7">
                    <div className="grid gap-2 sm:grid-cols-3">
                      {candidateStats.map(({ line, stats }) => {
                        const active = pkSelectedId === line.id;
                        return (
                          <button
                            key={line.id}
                            type="button"
                            onClick={() => handleSelectCandidateLine(line.id)}
                            className={cn(
                              "rounded-lg border p-2.5 text-left text-xs transition-colors",
                              active
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
                            )}
                          >
                            <div className="font-semibold text-[var(--ws-color-text)]">
                              {line.label}
                            </div>
                            <div className="mt-1 font-mono tabular-nums text-[var(--ws-color-text-secondary)]">
                              训 {stats.trainAcc}% · min-margin {stats.minDistance}
                            </div>
                            {pkRevealed && (
                              <div
                                className={cn(
                                  "mt-0.5 font-mono font-bold tabular-nums",
                                  stats.testAcc === 100
                                    ? "text-[var(--ws-color-success)]"
                                    : "text-[var(--ws-color-error)]",
                                )}
                              >
                                漂移测：{stats.testAcc}%
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid gap-3 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3 sm:grid-cols-2">
                      <div className="space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span className="font-medium text-[var(--ws-color-text)]">
                            手调法线角度 <MathFormula tex={String.raw`\theta`} />
                          </span>
                          <span className="font-mono font-bold text-[var(--ws-color-indigo)] tabular-nums">
                            {pkAngleDeg}°
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label="手调分界线角度"
                          min="15"
                          max="165"
                          step="1"
                          value={pkAngleDeg}
                          onChange={(e) => {
                            setPkSelectedId("custom");
                            setPkAngleDeg(Number(e.target.value));
                          }}
                          className="w-full accent-[var(--ws-color-indigo)]"
                        />
                      </div>

                      <div className="space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span className="font-medium text-[var(--ws-color-text)]">
                            手调平移截距 <MathFormula tex="b" />
                          </span>
                          <span className="font-mono font-bold text-[var(--ws-color-indigo)] tabular-nums">
                            {pkOffset >= 0 ? `+${pkOffset.toFixed(2)}` : pkOffset.toFixed(2)}
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label="手调分界线截距"
                          min="-0.5"
                          max="0.5"
                          step="0.02"
                          value={pkOffset}
                          onChange={(e) => {
                            setPkSelectedId("custom");
                            setPkOffset(Number(e.target.value));
                          }}
                          className="w-full accent-[var(--ws-color-indigo)]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 右侧：实时人机 PK 计分板 + 验阵按钮 */}
                  <div className="flex flex-col justify-between gap-3 lg:col-span-5">
                    <div className="grid grid-cols-2 gap-2.5 font-mono text-xs tabular-nums">
                      <div className="rounded-lg border border-[var(--ws-color-indigo)] bg-[var(--ws-color-indigo-soft)] p-3">
                        <div className="font-sans font-semibold text-[var(--ws-color-indigo)]">
                          你的当前分界线
                        </div>
                        <div className="mt-1.5 space-y-0.5 text-[var(--ws-color-text)]">
                          <div>训练率：{userPkStats.trainAcc}%</div>
                          <div>
                            min-margin：<strong>{userPkStats.signedMargin.toFixed(3)}</strong>
                          </div>
                          <div>
                            漂移测试率：
                            <strong
                              className={
                                userPkStats.testAcc === 100
                                  ? "text-[var(--ws-color-success)]"
                                  : "text-[var(--ws-color-error)]"
                              }
                            >
                              {userPkStats.testAcc}%
                            </strong>
                          </div>
                        </div>
                      </div>

                      <div className="rounded-lg border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] p-3">
                        <div className="font-sans font-semibold text-[var(--ws-color-primary)]">
                          SVM 最大间隔最优
                        </div>
                        <div className="mt-1.5 space-y-0.5 text-[var(--ws-color-text)]">
                          <div>训练率：{lgOptModel.trainAcc}%</div>
                          <div>
                            min-margin：<strong>{(lgOptModel.marginWidth / 2).toFixed(3)}</strong>
                          </div>
                          <div>
                            漂移测试率：
                            <strong className="text-[var(--ws-color-success)]">
                              {lgOptModel.testAcc}%
                            </strong>
                          </div>
                        </div>
                      </div>
                    </div>

                    <Button
                      type="button"
                      onClick={handleRevealPk}
                      className="h-10 w-full gap-1.5 text-xs font-semibold"
                    >
                      <Swords className="h-4 w-4" />
                      <span>
                        {pkRevealed
                          ? "已释放 20 个漂移测试点（继续调角对比）"
                          : "释放 20 个漂移测试点验阵"}
                      </span>
                    </Button>
                  </div>
                </div>
              </div>

              {/* 核心公式与同心圆预告对比 */}
              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                  <div className="text-xs font-semibold text-[var(--ws-color-primary)]">
                    观察思考：三条线训练集全对，为何只有居中的最宽隔离带扛住了漂移？
                  </div>
                  <MathFormulaCard
                    label="分离超平面与最大几何间隔"
                    tex={String.raw`w \cdot x + b = 0,\qquad f(x) = \operatorname{sign}(w \cdot x + b),\qquad \text{Margin} = \frac{2}{\|w\|}`}
                    plainExplain="把两类样本分开的直线叫分离超平面；SVM 专门挑让两类最近点到它的对称走廊（几何间隔 2/‖w‖）最宽的那一条，面对未来测量抖动容错最高。"
                    legend={[
                      { tex: String.raw`w,\, b`, meaning: "法向量与偏置项，分别决定分界线的倾角和平移位置" },
                      { tex: String.raw`f(x)`, meaning: "决策函数，依据 w·x + b 的正负号判定类别 +1 或 -1" },
                      { tex: String.raw`\frac{2}{\|w\|}`, meaning: "两条间隔边界 w·x + b = ±1 之间的最大安全带宽度" },
                    ]}
                  />
                </div>

                <div className="flex flex-col justify-between space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-5">
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-[var(--ws-color-primary)]">
                      悬念预告：如果 2D 直线根本切不开同心圆呢？
                    </div>
                    <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">
                      下一步和理论页将揭晓：只需 1 行径向特征升维，就能在三维空间一刀切开。
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
                    <div className="rounded-lg border border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] p-3">
                      <div className="font-sans font-semibold text-[var(--ws-color-error)]">
                        2D 直线硬切
                      </div>
                      <div className="mt-1 text-xl font-bold text-[var(--ws-color-text)]">
                        {crLinearRef.testAcc}%
                      </div>
                    </div>
                    <div className="rounded-lg border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] p-3">
                      <div className="font-sans font-semibold text-[var(--ws-color-success)]">
                        +1 行 <MathFormula tex={String.raw`z = x^2 + y^2`} />
                      </div>
                      <div className="mt-1 text-xl font-bold text-[var(--ws-color-success)]">
                        {crLiftRef.testAcc}%
                      </div>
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
                  <span>进入 ② 小组探究（删点测马路 · 松弛天平 · 量纲炸弹）</span>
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
                    动态隔离带工作台：删内部点看马路动不动，1 行升维破同心圆
                  </h2>
                  <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">
                    依次点右侧 4 组对比，或点画布增删样本，观察隔离带、红竖线{" "}
                    <MathFormula tex={String.raw`\xi_i`} /> 与目标天平的实时联动。
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <ConceptTipPopover
                    label="删点与量纲提示"
                    title="删点不变性与量纲 ×10 翻车原理"
                    variant="tip"
                    align="right"
                  >
                    <p className="m-0">
                      <strong>删内部点不动：</strong>只有贴边支持向量满足{" "}
                      <MathFormula tex={String.raw`\alpha_i > 0`} />，内部普通点权重为{" "}
                      <MathFormula tex="0" />，移除不影响分界线。
                    </p>
                    <p className="m-0">
                      <strong>量纲 ×10 为何翻车：</strong>线性正则项惩罚{" "}
                      <MathFormula tex={String.raw`\|w\|^2`} />、RBF 核计算{" "}
                      <MathFormula tex={String.raw`\|x - x'\|^2`} />；未标准化时大尺度轴会主导距离，Min-Max 缩回{" "}
                      <MathFormula tex={String.raw`[-1, 1]`} /> 即可恢复对称。
                    </p>
                  </ConceptTipPopover>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      handleSwitchExplorePreset(explorePreset);
                      setExploreKernel("linear");
                      setExploreC(0.2);
                      setScaleBomb(false);
                      setScaleNormalized(false);
                    }}
                    className="h-8 gap-1.5 text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>恢复默认分布</span>
                  </Button>
                </div>
              </header>

              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {(Object.keys(SVM_PRESET_META) as SvmPresetKey[]).map((key) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            handleSwitchExplorePreset(key);
                            if (key === "concentric_rings") setExploreKernel("linear");
                          }}
                          className={cn(
                            "rounded-md border px-2.5 py-1 text-xs font-medium",
                            explorePreset === key
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {SVM_PRESET_META[key].label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setAddLabel(1)}
                        className={cn(
                          "rounded px-2 py-1 font-medium",
                          addLabel === 1
                            ? "bg-[var(--ws-color-success-soft)] font-semibold text-[var(--ws-color-success)]"
                            : "text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        点图加正类(+1)
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddLabel(-1)}
                        className={cn(
                          "rounded px-2 py-1 font-medium",
                          addLabel === -1
                            ? "bg-[var(--ws-color-error-soft)] font-semibold text-[var(--ws-color-error)]"
                            : "text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        点图加负类(-1)
                      </button>
                    </div>
                  </div>

                  {/* 核函数 + 量纲 ×10 炸弹开关 */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-[var(--ws-color-text-secondary)]">核函数：</span>
                      {[
                        { key: "linear" as const, label: "Linear" },
                        { key: "lift_r2" as const, label: "x²+y²" },
                        { key: "rbf" as const, label: "RBF 核" },
                      ].map((k) => (
                        <button
                          key={k.key}
                          type="button"
                          onClick={() => setExploreKernel(k.key)}
                          className={cn(
                            "rounded border px-2 py-1 font-medium",
                            exploreKernel === k.key
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {k.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setScaleBomb((prev) => {
                            const next = !prev;
                            if (!next) setScaleNormalized(false);
                            return next;
                          });
                        }}
                        className={cn(
                          "inline-flex items-center gap-1 rounded border px-2.5 py-1 font-semibold",
                          scaleBomb
                            ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        <span>特征量纲 ×10 炸弹 (不标准化量纲翻车)</span>
                      </button>

                      {scaleBomb && (
                        <button
                          type="button"
                          onClick={() => setScaleNormalized((v) => !v)}
                          className={cn(
                            "rounded border px-2.5 py-1 font-semibold",
                            scaleNormalized
                              ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                              : "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]",
                          )}
                        >
                          {scaleNormalized ? "已标准化修复 ✓" : "一键特征标准化修复"}
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs text-[var(--ws-color-text-secondary)]">
                    {SVM_PRESET_META[explorePreset].desc}
                  </p>

                  <SvmMarginCanvasSvg
                    points={exploreScaled.points}
                    model={exploreModel}
                    xDomain={exploreScaled.xDomain}
                    yDomain={exploreScaled.yDomain}
                    xAxisLabel={
                      scaleBomb && !scaleNormalized
                        ? "特征 X₁ (×10 未标准化！量纲失衡)"
                        : scaleBomb && scaleNormalized
                          ? "特征 X₁ (已 Min-Max [-1,1] 标准化)"
                          : "特征 X₁"
                    }
                    interactive
                    addLabel={addLabel}
                    onAddPoint={handleAddExplorePoint}
                    onRemovePoint={handleRemoveExplorePoint}
                  />
                </div>

                <div className="space-y-4 lg:col-span-5">
                  <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                      一键体验 4 组经典对比：
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          handleSwitchExplorePreset("soft_outlier");
                          setExploreKernel("linear");
                          setExploreC(0.2);
                          setScaleBomb(false);
                          setScaleNormalized(false);
                        }}
                        className={cn(
                          "rounded-lg border px-2.5 py-2 text-left text-xs font-medium",
                          !scaleBomb &&
                            explorePreset === "soft_outlier" &&
                            exploreKernel === "linear" &&
                            exploreC <= 0.5
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        宽马路 C=0.2
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleSwitchExplorePreset("soft_outlier");
                          setExploreKernel("linear");
                          setExploreC(50);
                          setScaleBomb(false);
                          setScaleNormalized(false);
                        }}
                        className={cn(
                          "rounded-lg border px-2.5 py-2 text-left text-xs font-medium",
                          !scaleBomb &&
                            explorePreset === "soft_outlier" &&
                            exploreKernel === "linear" &&
                            exploreC >= 20
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        窄马路 C=50
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleSwitchExplorePreset("concentric_rings");
                          setExploreKernel("linear");
                          setExploreC(1);
                          setScaleBomb(false);
                          setScaleNormalized(false);
                        }}
                        className={cn(
                          "rounded-lg border px-2.5 py-2 text-left text-xs font-medium",
                          !scaleBomb &&
                            explorePreset === "concentric_rings" &&
                            exploreKernel === "linear"
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        同心圆 2D 失败
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleSwitchExplorePreset("concentric_rings");
                          setExploreKernel("lift_r2");
                          setExploreC(5);
                          setScaleBomb(false);
                          setScaleNormalized(false);
                        }}
                        className={cn(
                          "rounded-lg border px-2.5 py-2 text-left text-xs font-medium",
                          !scaleBomb &&
                            explorePreset === "concentric_rings" &&
                            exploreKernel === "lift_r2"
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        1 行 x²+y² 升维破局
                      </button>
                    </div>

                    <div className="space-y-1 pt-1 text-xs">
                      <div className="flex justify-between">
                        <span>
                          惩罚系数 <MathFormula tex="C" />
                        </span>
                        <span className="font-mono font-bold tabular-nums">{exploreC}</span>
                      </div>
                      <input
                        type="range"
                        aria-label="探究惩罚系数 C"
                        min="0.05"
                        max="50"
                        step="0.05"
                        value={exploreC}
                        onChange={(e) => setExploreC(Number(e.target.value))}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          隔离带宽度
                        </div>
                        <div className="mt-0.5 text-base font-bold text-[var(--ws-color-primary)]">
                          {exploreModel.marginWidth.toFixed(3)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          支持向量数 (占比)
                        </div>
                        <div className="mt-0.5 text-base font-bold text-[var(--ws-color-indigo)]">
                          {exploreModel.svCount} ({Math.round(exploreModel.svRatio * 100)}%)
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          训练集准确率
                        </div>
                        <div className="mt-0.5 text-base font-bold">{exploreModel.trainAcc}%</div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          测试集准确率
                        </div>
                        <div className="mt-0.5 text-base font-bold text-[var(--ws-color-success)]">
                          {exploreModel.testAcc}%
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 实时目标函数天平：½||w||² vs C·Σξ_i */}
                  <div className="space-y-2.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex flex-wrap items-center gap-1 font-semibold text-[var(--ws-color-text)]">
                        <span className="sr-only">目标函数拔河天平：min ½||w||² + C·Σξ_i</span>
                        <span aria-hidden="true" className="inline-flex flex-wrap items-center gap-1">
                          目标函数拔河天平：
                          <MathFormula tex={String.raw`\min\tfrac{1}{2}\|w\|^2 + C\sum\xi_i`} />
                        </span>
                      </span>
                      <span className="font-mono font-bold text-[var(--ws-color-text)] tabular-nums">
                        <MathFormula tex="J" /> = {exploreModel.objective.total.toFixed(2)}
                      </span>
                    </div>

                    <div className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--ws-color-surface-2)]">
                      <div
                        className="h-full bg-[var(--ws-color-indigo)] transition-all"
                        style={{ width: `${exploreWSqPct}%` }}
                      />
                      <div
                        className="h-full bg-[var(--ws-color-error)] transition-all"
                        style={{ width: `${exploreSlackPct}%` }}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded bg-[var(--ws-color-indigo-soft)] px-2.5 py-1.5 text-[var(--ws-color-indigo)]">
                        <div className="font-sans text-[var(--ws-color-text-secondary)]">
                          <MathFormula tex={String.raw`\tfrac{1}{2}\|w\|^2`} /> 窄马路代价 ({exploreWSqPct}%)
                        </div>
                        <div className="font-bold">{exploreModel.objective.halfWSq.toFixed(3)}</div>
                      </div>
                      <div className="rounded bg-[var(--ws-color-error-soft)] px-2.5 py-1.5 text-[var(--ws-color-error)]">
                        <div className="font-sans text-[var(--ws-color-text-secondary)]">
                          <MathFormula tex={String.raw`C\sum\xi_i`} /> 越界惩罚 ({exploreSlackPct}%)
                        </div>
                        <div className="font-bold">
                          {exploreModel.objective.cSumSlack.toFixed(3)} ({exploreModel.objective.slackCount}点)
                        </div>
                      </div>
                    </div>

                    {scaleBomb && (
                      <div
                        className={cn(
                          "rounded-lg border p-2.5 text-xs leading-relaxed",
                          scaleNormalized
                            ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-text)]"
                            : "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-text)]",
                        )}
                      >
                        {scaleNormalized ? (
                          <span>
                            <strong>标准化已修复：</strong>
                            <MathFormula tex={String.raw`X_1,\, X_2`} /> 缩回{" "}
                            <MathFormula tex={String.raw`[-1, 1]`} />，测试率 {exploreModel.testAcc}% · SV{" "}
                            {exploreModel.svCount} 个，隔离带重回稳健对称。
                          </span>
                        ) : (
                          <span>
                            <strong>量纲 ×10 翻车实况：</strong>
                            {exploreKernel === "linear" ? (
                              <>
                                <MathFormula tex={String.raw`X_1`} /> 放大 10 倍导致重罚{" "}
                                <MathFormula tex={String.raw`w_2`} /> 轻罚{" "}
                                <MathFormula tex={String.raw`w_1`} />，倾角偏斜（
                                {exploreAngleInfo.baseAng ?? "--"}° → {exploreAngleInfo.curAng ?? "--"}°），间隔读数虚胖至{" "}
                                {exploreModel.marginWidth.toFixed(2)}。
                              </>
                            ) : (
                              <>
                                RBF 计算 <MathFormula tex={String.raw`\|x - z\|^2`} /> 时{" "}
                                <MathFormula tex={String.raw`(10\Delta x)^2`} /> 占绝对主导，边界被压成竖条（SV 激增至{" "}
                                {exploreModel.svCount} 个，测试率 {exploreModel.testAcc}%）。
                              </>
                            )}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      小组观察记录（删内部点、调 <MathFormula tex="C" /> 与量纲 ×10 后你发现了什么？）：
                    </div>
                    <textarea
                      aria-label="小组观察记录"
                      rows={2}
                      value={persisted.exploreGuess}
                      onChange={(e) =>
                        setPersisted((prev) => ({ ...prev, exploreGuess: e.target.value }))
                      }
                      placeholder="记录你们删内部点、调节 C 与量纲 ×10 炸弹后的观察……"
                      className="w-full rounded-md border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs focus:border-[var(--ws-color-primary)] focus:bg-[var(--ws-color-surface)] focus:outline-none"
                    />
                  </div>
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
                  4 页互动图解：支持向量 → 软间隔 C → 3D 升维起飞 → RBF 核函数
                </h2>
                <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">
                  按顺序切页互动并对照公式卡；遇到易混概念可随时点击右上角提示卡片展开速查。
                </p>
              </header>

              <div className="grid gap-2 sm:grid-cols-4">
                {[
                  "1. 最大间隔与支持向量",
                  "2. 软间隔 C：宽马路 vs 窄马路",
                  "3. 1 行升维破同心圆（2D → 3D）",
                  "4. 核技巧与 RBF 带宽 γ",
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

              {/* Slide 0: 支持向量不变性 + α_i 稀疏柱状图 */}
              {theorySlide === 0 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-4 lg:col-span-7">
                    <SvmMarginCanvasSvg
                      points={lgSlide0Points}
                      model={lgSlide0Model}
                      hoveredPointId={theory0HoverId}
                      onHoverPoint={(pt) => setTheory0HoverId(pt?.id ?? null)}
                      title={
                        stripNonSv
                          ? "已删光所有内部普通点：只剩支持向量，马路依然纹丝不动！"
                          : "纯净双阵营隔离带（36 个训练点，仅 4 个支持向量）"
                      }
                    />
                    <LagrangeAlphaBarChartSvg
                      points={lgSlide0Points}
                      model={lgSlide0Model}
                      hoveredId={theory0HoverId}
                      onHoverId={setTheory0HoverId}
                    />
                  </div>
                  <div className="space-y-4 lg:col-span-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="m-0 flex-1 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                        点下方按钮删光 32 个内部普通点，对比左右画布与隔离带宽度是否丝毫不变。
                      </p>
                      <ConceptTipPopover
                        label="支持向量与最大间隔直觉"
                        title="支持向量与最大间隔直觉"
                        align="right"
                      >
                        <p className="m-0">
                          把隔离带想象成不断充气变宽的马路，最先顶住马路两侧护栏的少数样本就是<strong>支持向量</strong>。
                        </p>
                        <p className="m-0">
                          由 KKT 互补松弛条件，仅支持向量拥有{" "}
                          <MathFormula tex={String.raw`\alpha_i > 0`} />；远离边界的内部点{" "}
                          <MathFormula tex={String.raw`\alpha_i = 0`} />，在{" "}
                          <MathFormula tex={String.raw`w = \sum \alpha_i y_i x_i`} /> 中贡献为零，删光后马路纹丝不动。
                        </p>
                      </ConceptTipPopover>
                    </div>

                    <MathFormulaCard
                      label="硬间隔约束与支持向量表示"
                      tex={String.raw`\min_{w,b}\frac{1}{2}\|w\|^2 \;\;\text{s.t.}\;\; y_i(w \cdot x_i + b) \ge 1,\qquad w = \sum_{i=1}^{n}\alpha_i y_i x_i`}
                      plainExplain="最大化间隔 2/‖w‖ 等价于最小化 ½‖w‖²；求解对偶问题后，超平面法向量完全由少数 αᵢ > 0 的支持向量撑起。"
                      legend={[
                        { tex: String.raw`y_i(w \cdot x_i + b) \ge 1`, meaning: "硬间隔约束：要求所有样本均位于隔离带外侧" },
                        { tex: String.raw`\alpha_i \ge 0`, meaning: "拉格朗日乘子：支持向量非零，内部普通点归零" },
                        { tex: String.raw`\frac{2}{\|w\|}`, meaning: "最大几何隔离带宽度，与 ‖w‖ 成反比" },
                      ]}
                    />

                    <Button
                      type="button"
                      variant={stripNonSv ? "default" : "outline"}
                      onClick={() => setStripNonSv((v) => !v)}
                      className="h-9 w-full text-xs font-semibold"
                    >
                      {stripNonSv
                        ? "恢复全部 32 个内部普通点"
                        : "一键删光所有内部普通点（验证马路纹丝不动）"}
                    </Button>

                    <div className="space-y-2 rounded-lg border border-[var(--ws-color-border-secondary)] p-3.5 font-mono text-xs tabular-nums">
                      <div className="flex justify-between">
                        <span className="font-sans text-[var(--ws-color-text-secondary)]">
                          当前训练点数 / 支持向量数
                        </span>
                        <strong>
                          {lgSlide0Points.filter((p) => p.split === "train").length} /{" "}
                          {lgSlide0Model.svCount}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="font-sans text-[var(--ws-color-text-secondary)]">
                          非零 <MathFormula tex={String.raw`\alpha_i`} /> 稀疏占比
                        </span>
                        <strong className="text-[var(--ws-color-indigo)]">
                          {Math.round(lgSlide0Model.svRatio * 100)}%
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="font-sans text-[var(--ws-color-text-secondary)]">
                          安全隔离带宽度 <MathFormula tex={String.raw`\frac{2}{\|w\|}`} />
                        </span>
                        <strong className="text-[var(--ws-color-primary)]">
                          {lgSlide0Model.marginWidth.toFixed(3)}（原 {lgFullModel.marginWidth.toFixed(3)}）
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="font-sans text-[var(--ws-color-text-secondary)]">
                          测试集准确率
                        </span>
                        <strong className="text-[var(--ws-color-success)]">
                          {lgSlide0Model.testAcc}%
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Slide 1: 软间隔 C + 互动合页损失曲线 + C 扫描 */}
              {theorySlide === 1 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-4 lg:col-span-7">
                    <SvmMarginCanvasSvg
                      points={soPoints}
                      model={theorySoftModel}
                      hoveredPointId={theory1HoverId}
                      onHoverPoint={(pt) => setTheory1HoverId(pt?.id ?? null)}
                      title={`含越界噪点隔离带（C = ${theoryC} · 宽度 ${theorySoftModel.marginWidth.toFixed(3)}）`}
                    />
                    <HingeLossCurveSvg
                      points={soPoints}
                      model={theorySoftModel}
                      hoveredPointId={theory1HoverId}
                      onHoverPoint={setTheory1HoverId}
                    />
                    <CSweepCurveSvg
                      sweep={softCSweep}
                      currentC={theoryC}
                      onSelectC={setTheoryC}
                    />
                  </div>
                  <div className="space-y-4 lg:col-span-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="m-0 flex-1 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                        切换下方 <MathFormula tex="C" /> 档位并悬停散点，联动观察隔离带宽窄与三分区样本数变化。
                      </p>
                      <ConceptTipPopover
                        label="惩罚系数 C 与松弛变量速查"
                        title="惩罚系数 C 与松弛变量速查"
                        align="right"
                      >
                        <p className="m-0">
                          <strong>合页损失三分区：</strong>
                          <MathFormula tex={String.raw`y_i f(x_i) \ge 1`} /> 为安全达标区（
                          <MathFormula tex={String.raw`\xi_i = 0`} />）；
                          <MathFormula tex={String.raw`[0, 1)`} /> 为走廊违例；
                          <MathFormula tex={String.raw`< 0`} /> 为错分，惩罚随越界深度线性增长。
                        </p>
                        <p className="m-0">
                          <strong><MathFormula tex="C" /> 的权衡：</strong>小{" "}
                          <MathFormula tex="C" /> 宽容少数噪点、保住宽马路高泛化；大{" "}
                          <MathFormula tex="C" /> 严惩越界、强行拧歪边界导致过拟合。
                        </p>
                      </ConceptTipPopover>
                    </div>

                    <MathFormulaCard
                      label="软间隔优化目标与合页损失（Hinge Loss）"
                      tex={String.raw`\min_{w,b,\xi}\frac{1}{2}\|w\|^2 + C\sum_{i=1}^{n}\xi_i,\qquad \xi_i = \max\bigl(0,\, 1 - y_i f(x_i)\bigr) \ge 0`}
                      plainExplain="现实数据常有越界噪点：软间隔引入松弛变量 ξᵢ 允许少量点进入隔离带，再用惩罚系数 C 平衡「马路宽」与「少越界」。"
                      legend={[
                        { tex: String.raw`\frac{1}{2}\|w\|^2`, meaning: "宽马路正则项，越小代表隔离带越宽" },
                        { tex: String.raw`\xi_i \ge 0`, meaning: "松弛变量（合页损失），记录第 i 个样本的越界代价" },
                        { tex: String.raw`C > 0`, meaning: "惩罚系数：越小越宽容噪点，越大越趋近硬间隔" },
                      ]}
                    />

                    <div className="flex flex-wrap gap-2">
                      {[0.05, 0.2, 1, 5, 50].map((cVal) => (
                        <button
                          key={cVal}
                          type="button"
                          onClick={() => setTheoryC(cVal)}
                          className={cn(
                            "rounded-md border px-3 py-1.5 font-mono text-xs font-medium",
                            Math.abs(theoryC - cVal) < 0.01
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          C={cVal}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          隔离带宽度
                        </div>
                        <div className="mt-1 text-lg font-bold text-[var(--ws-color-primary)]">
                          {theorySoftModel.marginWidth.toFixed(3)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          测试准确率
                        </div>
                        <div className="mt-1 text-lg font-bold text-[var(--ws-color-success)]">
                          {theorySoftModel.testAcc}%
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2 rounded-lg border border-[var(--ws-color-border-secondary)] p-3.5 text-xs">
                      <div className="font-semibold text-[var(--ws-color-text)]">
                        三分区样本数（共 40 训点）
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center font-mono tabular-nums">
                        <div className="rounded bg-[var(--ws-color-success-soft)] p-2 text-[var(--ws-color-success)]">
                          <div>
                            安全 <MathFormula tex={String.raw`\ge 1`} />
                          </div>
                          <div className="mt-0.5 text-base font-bold">{hingeZoneCounts.safe}</div>
                        </div>
                        <div className="rounded bg-[var(--ws-color-warning-soft)] p-2 text-[var(--ws-color-warning)]">
                          <div>
                            违例 <MathFormula tex={String.raw`[0, 1)`} />
                          </div>
                          <div className="mt-0.5 text-base font-bold">{hingeZoneCounts.margin}</div>
                        </div>
                        <div className="rounded bg-[var(--ws-color-error-soft)] p-2 text-[var(--ws-color-error)]">
                          <div>
                            错分 <MathFormula tex={String.raw`< 0`} />
                          </div>
                          <div className="mt-0.5 text-base font-bold">
                            {hingeZoneCounts.misclassified}
                          </div>
                        </div>
                      </div>
                      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--ws-color-surface-2)]">
                        <div
                          className="h-full bg-[var(--ws-color-indigo)]"
                          style={{ width: `${theoryWSqPct}%` }}
                        />
                        <div
                          className="h-full bg-[var(--ws-color-error)]"
                          style={{ width: `${theorySlackPct}%` }}
                        />
                      </div>
                      <div className="flex justify-between font-mono text-[var(--ws-color-text-secondary)] tabular-nums">
                        <span>
                          <MathFormula tex={String.raw`\tfrac{1}{2}\|w\|^2`} /> ={" "}
                          {theorySoftModel.objective.halfWSq.toFixed(2)}
                        </span>
                        <span>
                          <MathFormula tex={String.raw`C\sum\xi_i`} /> ={" "}
                          {theorySoftModel.objective.cSumSlack.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Slide 2: 2D -> 3D 升维动画 + 显式映射 vs 核技巧计算板 */}
              {theorySlide === 2 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-4 lg:col-span-7">
                    <ConcentricLift3DSvg
                      points={crPoints}
                      liftFactor={liftFactor}
                      yawDeg={yawDeg}
                    />

                    {/* 显式升维 vs 核技巧计算验证台 */}
                    <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex flex-wrap items-center gap-1 font-semibold text-[var(--ws-color-text)]">
                          <span className="sr-only">显式升维 φ(x)·φ(z) vs 核技巧 K(x, z) 数值对照台</span>
                          <span aria-hidden="true" className="inline-flex flex-wrap items-center gap-1">
                            显式升维 <MathFormula tex={String.raw`\phi(x)\cdot\phi(z)`} /> vs 核技巧{" "}
                            <MathFormula tex={String.raw`K(x, z)`} /> 数值对照台
                          </span>
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {KERNEL_TRICK_PRESETS.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => setKtPresetId(p.id)}
                              className={cn(
                                "rounded border px-2 py-0.5 text-xs",
                                ktPresetId === p.id
                                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                              )}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="font-mono text-xs text-[var(--ws-color-text-secondary)] tabular-nums">
                        选取点{" "}
                        <MathFormula
                          tex={String.raw`x = (${activeKtPreset.x[0]},\, ${activeKtPreset.x[1]})`}
                        />
                        ，
                        <MathFormula
                          tex={String.raw`z = (${activeKtPreset.z[0]},\, ${activeKtPreset.z[1]})`}
                        />{" "}
                        · {activeKtPreset.desc}
                      </div>

                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="space-y-1.5 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3 font-mono tabular-nums">
                          <div className="font-sans font-semibold text-[var(--ws-color-indigo)]">
                            2 次多项式核：
                            <MathFormula tex={String.raw`\phi(x)=(x_1^2,\,\sqrt{2}\,x_1 x_2,\,x_2^2)`} />
                          </div>
                          <div className="text-[var(--ws-color-text-secondary)]">
                            先升维再点积 <MathFormula tex={String.raw`\phi(x)\cdot\phi(z)`} /> ={" "}
                            <strong className="text-[var(--ws-color-text)]">
                              {ktComparison.poly2.explicitDot.toFixed(4)}
                            </strong>
                          </div>
                          <div className="text-[var(--ws-color-text-secondary)]">
                            核技巧 <MathFormula tex={String.raw`(x \cdot z)^2`} /> ={" "}
                            <strong className="text-[var(--ws-color-primary)]">
                              {ktComparison.poly2.kernelValue.toFixed(4)}
                            </strong>
                          </div>
                          <div className="text-[var(--ws-color-success)]">
                            误差 <MathFormula tex={String.raw`\Delta`} /> ={" "}
                            {ktComparison.poly2.diff.toFixed(6)}（完全等价！）
                          </div>
                        </div>

                        <div className="space-y-1.5 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3 font-mono tabular-nums">
                          <div className="font-sans font-semibold text-[var(--ws-color-primary)]">
                            径向升维核：
                            <MathFormula tex={String.raw`\phi(x)=\bigl(x_1,\,x_2,\,2(x_1^2+x_2^2)\bigr)`} />
                          </div>
                          <div className="text-[var(--ws-color-text-secondary)]">
                            3D 显式点积 <MathFormula tex={String.raw`\phi(x)\cdot\phi(z)`} /> ={" "}
                            <strong className="text-[var(--ws-color-text)]">
                              {ktComparison.liftR2.explicitDot.toFixed(4)}
                            </strong>
                          </div>
                          <div className="text-[var(--ws-color-text-secondary)]">
                            核技巧 <MathFormula tex={String.raw`K_{\text{lift}}(x, z)`} /> ={" "}
                            <strong className="text-[var(--ws-color-primary)]">
                              {ktComparison.liftR2.kernelValue.toFixed(4)}
                            </strong>
                          </div>
                          <div className="text-[var(--ws-color-success)]">
                            误差 <MathFormula tex={String.raw`\Delta`} /> ={" "}
                            {ktComparison.liftR2.diff.toFixed(6)}（
                            <MathFormula tex={String.raw`O(d)`} /> 原地算出！）
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-4 lg:col-span-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="m-0 flex-1 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                        点「一键 2D→3D 升维起飞」并旋转视角，看外环抬升后如何被水平面一刀切开。
                      </p>
                      <ConceptTipPopover
                        label="核技巧升维类比"
                        title="核技巧升维类比：高维之威，低维之耗"
                        align="right"
                      >
                        <p className="m-0">
                          <strong>拍桌升维类比：</strong>桌面上红豆围住绿豆，一刀切不开；猛拍桌面让离中心更远的红豆弹得更高（
                          <MathFormula tex={String.raw`z = x^2 + y^2`} />），拿纸板横向一划即可完美分开。
                        </p>
                        <p className="m-0">
                          <strong>为何 RBF 无穷维却不算爆内存？</strong>
                          <MathFormula tex={String.raw`K(x, x') = \exp(-\gamma\|x - x'\|^2)`} />{" "}
                          按泰勒展开等价于无穷多项式内积之和，但核技巧只需在低维算 1 次欧氏距离平方（
                          <MathFormula tex={String.raw`O(d)`} /> 耗时），不必真构造高维向量！
                        </p>
                      </ConceptTipPopover>
                    </div>

                    <MathFormulaCard
                      label="径向升维与多项式核技巧"
                      tex={String.raw`z = x_1^2 + x_2^2,\qquad K(x, x') = \phi(x)\cdot\phi(x'),\qquad K_{\text{poly}}(x, x') = (x \cdot x' + 1)^d`}
                      plainExplain="低维直线切不开时，把样本映射到高维即可线性可分；核技巧把高维点积折算成低维直接计算，兼得高维表达力与低维速度。"
                      legend={[
                        { tex: String.raw`\phi(x)`, meaning: "特征升维映射，如新增高度维 z = x₁² + x₂²" },
                        { tex: String.raw`K(x, x')`, meaning: "核函数：原地输出高维空间的点积相似度" },
                        { tex: String.raw`(x \cdot x' + 1)^d`, meaning: "d 次多项式核，自动覆盖所有 ≤ d 次的交叉项" },
                      ]}
                    />

                    <div className="flex gap-2">
                      <Button
                        type="button"
                        onClick={() => {
                          if (liftFactor >= 1) setLiftFactor(0);
                          setLiftAnimating(true);
                        }}
                        className="h-9 flex-1 gap-1.5 text-xs font-semibold"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>一键 2D→3D 升维起飞</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setLiftAnimating(false);
                          setLiftFactor(0);
                        }}
                        className="h-9 text-xs"
                      >
                        落回 2D
                      </Button>
                    </div>

                    <div className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span>
                          升维高度因子（<MathFormula tex={String.raw`z = k(x^2 + y^2)`} />）
                        </span>
                        <span className="font-mono tabular-nums">
                          {Math.round(liftFactor * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="升维高度因子"
                        min="0"
                        max="1"
                        step="0.02"
                        value={liftFactor}
                        onChange={(e) => {
                          setLiftAnimating(false);
                          setLiftFactor(Number(e.target.value));
                        }}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                    </div>

                    <label className="block space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span>水平旋转 3D 视角</span>
                        <span className="font-mono tabular-nums">{yawDeg}°</span>
                      </div>
                      <input
                        type="range"
                        min="-90"
                        max="90"
                        step="2"
                        value={yawDeg}
                        onChange={(e) => setYawDeg(Number(e.target.value))}
                        className="w-full accent-[var(--ws-color-indigo)]"
                      />
                    </label>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ws-color-indigo)] bg-[var(--ws-color-indigo-soft)] px-3.5 py-2.5 text-xs text-[var(--ws-color-text)]">
                      <span className="font-semibold text-[var(--ws-color-indigo)]">
                        当前点对 RBF 核速读
                      </span>
                      <span className="font-mono tabular-nums">
                        <MathFormula tex={String.raw`\|x - z\|^2`} /> ={" "}
                        <strong>{ktComparison.rbf.distSq}</strong> ·{" "}
                        <MathFormula tex={String.raw`K_{\text{RBF}}`} /> ={" "}
                        <strong>{ktComparison.rbf.kernelValue.toFixed(4)}</strong>
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Slide 3: RBF 核与 4×4 (C, γ) 超参数网格热力图 */}
              {theorySlide === 3 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-4 lg:col-span-7">
                    <SvmMarginCanvasSvg
                      points={tab4Points}
                      model={theoryKernelModel}
                      title={`${gridPreset === "concentric_rings" ? "同心圆靶场" : "含噪越界场"}核函数对比（${theoryKernel}${theoryKernel === "rbf" ? ` · C=${theoryRbfC} · γ=${theoryGamma}` : ""}）`}
                    />
                    <RbfParamGridMatrix
                      cells={rbfGridCells}
                      cValues={DEFAULT_RBF_GRID_C}
                      gammaValues={DEFAULT_RBF_GRID_GAMMA}
                      activeC={theoryRbfC}
                      activeGamma={theoryGamma}
                      onSelectCell={(cVal, gVal) => {
                        setTheoryKernel("rbf");
                        setTheoryRbfC(cVal);
                        setTheoryGamma(gVal);
                      }}
                    />
                  </div>
                  <div className="space-y-4 lg:col-span-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] p-2 text-xs">
                      <span className="font-medium text-[var(--ws-color-text-secondary)]">
                        网格验证场景：
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setGridPreset("concentric_rings")}
                          className={cn(
                            "rounded border px-2 py-1 font-medium",
                            gridPreset === "concentric_rings"
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          同心圆靶场
                        </button>
                        <button
                          type="button"
                          onClick={() => setGridPreset("soft_outlier")}
                          className={cn(
                            "rounded border px-2 py-1 font-medium",
                            gridPreset === "soft_outlier"
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          含噪越界场
                        </button>
                        <ConceptTipPopover
                          label="RBF 核 γ 调参指南"
                          title="RBF 核 (C, γ) 调参指南"
                          align="right"
                        >
                          <p className="m-0">
                            <strong>欠拟合区：</strong>
                            <MathFormula tex="C" /> 或 <MathFormula tex={String.raw`\gamma`} /> 过小，边界过于平缓切不开复杂分布。
                          </p>
                          <p className="m-0">
                            <strong>黄金泛化区：</strong>适中的 <MathFormula tex={String.raw`(C, \gamma)`} />{" "}
                            勾勒出丝滑圆环，支持向量占比低、测试准确率最高。
                          </p>
                          <p className="m-0">
                            <strong>孤岛过拟合：</strong>
                            <MathFormula tex={String.raw`\gamma`} /> 过大时每颗点的辐射圈缩成孤岛，SV 占比飙升、泛化暴跌。
                          </p>
                        </ConceptTipPopover>
                      </div>
                    </div>

                    <MathFormulaCard
                      label="RBF 高斯核与对偶决策预测"
                      tex={String.raw`K_{\text{RBF}}(x, x') = \exp\bigl(-\gamma\|x - x'\|^2\bigr),\qquad f(x) = \operatorname{sign}\!\left(\sum_{i \in \text{SV}}\alpha_i y_i K(x_i, x) + b\right)`}
                      plainExplain="RBF 核按距离指数衰减打分，预测新样本只需计算它与少数支持向量的核相似度再加权投票。"
                      legend={[
                        { tex: String.raw`\gamma > 0`, meaning: "带宽系数：决定单颗支持向量的辐射范围，越大越局部" },
                        { tex: String.raw`\|x - x'\|^2`, meaning: "两点欧氏距离平方，越近核值越接近 1" },
                        { tex: String.raw`i \in \text{SV}`, meaning: "仅需对 αᵢ > 0 的支持向量求和，稀疏高效" },
                      ]}
                    />

                    <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">
                      点左侧 4×4 网格或拖下方滑块，观察三区边界形态与支持向量占比的变化。
                    </p>

                    <div className="grid grid-cols-3 gap-1.5 text-xs">
                      {[
                        { key: "linear" as const, label: "Linear 直线" },
                        { key: "lift_r2" as const, label: "x²+y² 升维" },
                        { key: "rbf" as const, label: "RBF 高斯核" },
                      ].map((k) => (
                        <button
                          key={k.key}
                          type="button"
                          onClick={() => setTheoryKernel(k.key)}
                          className={cn(
                            "rounded-md border py-2 font-medium",
                            theoryKernel === k.key
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {k.label}
                        </button>
                      ))}
                    </div>

                    {theoryKernel === "rbf" && (
                      <div className="space-y-3">
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            { label: "γ=0.4 (太宽泛)", g: 0.4 },
                            { label: "γ=2.5 (丝滑圆环)", g: 2.5 },
                            { label: "γ=25 (孤岛过拟合)", g: 25 },
                          ].map((btn) => (
                            <button
                              key={btn.label}
                              type="button"
                              onClick={() => setTheoryGamma(btn.g)}
                              className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1 text-xs text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)]"
                            >
                              {btn.label}
                            </button>
                          ))}
                        </div>
                        <div className="space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span>
                              惩罚系数 <MathFormula tex="C" />
                            </span>
                            <span className="font-mono tabular-nums">{theoryRbfC}</span>
                          </div>
                          <input
                            type="range"
                            aria-label="理论页惩罚系数 C"
                            min="0.05"
                            max="50"
                            step="0.05"
                            value={theoryRbfC}
                            onChange={(e) => setTheoryRbfC(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-indigo)]"
                          />
                        </div>
                        <div className="space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span>
                              高斯核带宽 <MathFormula tex={String.raw`\gamma`} />
                            </span>
                            <span className="font-mono tabular-nums">{theoryGamma}</span>
                          </div>
                          <input
                            type="range"
                            aria-label="理论页高斯核带宽 γ"
                            min="0.2"
                            max="55"
                            step="0.2"
                            value={theoryGamma}
                            onChange={(e) => setTheoryGamma(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          支持向量数
                        </div>
                        <div className="mt-1 text-base font-bold text-[var(--ws-color-indigo)]">
                          {theoryKernelModel.svCount}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          SV 占比
                        </div>
                        <div className="mt-1 text-base font-bold text-[var(--ws-color-warning)]">
                          {Math.round(theoryKernelModel.svRatio * 100)}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          测试准确率
                        </div>
                        <div className="mt-1 text-base font-bold text-[var(--ws-color-success)]">
                          {theoryKernelModel.testAcc}%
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
                  <span>进入 ④ 试验探究（双关卡 + 实验室 + Python）</span>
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
                    软间隔与升维双关卡 · SVM 核实验室 · 浏览器 Python 接管
                  </h2>
                  <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">
                    先闯双关卡验证软间隔与升维，再在实验室记入对照台账，最后用浏览器 Python 实测核心公式。
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <ConceptTipPopover
                    label="调参闯关速查"
                    title="双关卡与核实验室调参攻略"
                    variant="tip"
                    align="right"
                  >
                    <p className="m-0">
                      1. <strong>关卡 1（软间隔）：</strong>调小 <MathFormula tex="C" /> 允许个别噪点越界（
                      <MathFormula tex={String.raw`\xi_i > 0`} />），换取更宽隔离带{" "}
                      <MathFormula tex={String.raw`\frac{2}{\|w\|}`} />。
                    </p>
                    <p className="m-0">
                      2. <strong>关卡 2（同心圆）：</strong>选用{" "}
                      <MathFormula tex={String.raw`x^2+y^2`} /> 升维或适中{" "}
                      <MathFormula tex={String.raw`\gamma`} /> 的 RBF 核，并控住 SV 占比{" "}
                      <MathFormula tex={String.raw`< 78\%`} /> 防孤岛化。
                    </p>
                    <p className="m-0">
                      3. <strong>实验室与浏览器 Python：</strong>每次仅改 1 项参数记入台账对比，再在浏览器 Python 手写合页损失与高斯核。
                    </p>
                  </ConceptTipPopover>
                  {[
                    { key: "game" as const, icon: Gamepad2, label: "攻防破局双关卡" },
                    { key: "lab" as const, icon: FlaskConical, label: "SVM 核与参数实验室" },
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
                      关卡 1 · 软间隔拆弹（宽马路抗噪） {persisted.softMarginWon ? "✓" : ""}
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
                      关卡 2 · 维度突破（1 行破同心圆） {persisted.liftWon ? "✓" : ""}
                    </button>
                  </div>

                  {gameLevel === 1 ? (
                    <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                      <div className="lg:col-span-7">
                        <SvmMarginCanvasSvg
                          points={soPoints}
                          model={g1Model}
                          title="关卡 1：宽容越界噪点，达成宽度 ≥ 0.400 且测试率 ≥ 90%"
                        />
                      </div>
                      <div className="space-y-4 lg:col-span-5">
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                          <strong>通关条件：</strong>拖动 <MathFormula tex="C" /> 平衡隔离带宽度与越界松弛{" "}
                          <MathFormula tex={String.raw`\xi`} />，同时达成{" "}
                          <strong>
                            测试率 <MathFormula tex={String.raw`\ge 90\%`} />
                          </strong>{" "}
                          且{" "}
                          <strong>
                            安全带宽度 <MathFormula tex={String.raw`\ge 0.400`} />
                          </strong>
                          。
                        </div>

                        <div className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                              安全带宽度
                            </div>
                            <div className="mt-1 text-lg font-bold text-[var(--ws-color-primary)]">
                              {g1Model.marginWidth.toFixed(3)}
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                              测试准确率
                            </div>
                            <div className="mt-1 text-lg font-bold text-[var(--ws-color-success)]">
                              {g1Model.testAcc}%
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                              越界松弛点数 (<MathFormula tex={String.raw`\xi > 0`} />)
                            </div>
                            <div className="mt-1 text-base font-bold text-[var(--ws-color-error)]">
                              {g1Model.objective.slackCount} 个 (
                              <MathFormula tex={String.raw`\sum\xi`} />=
                              {g1Model.objective.sumSlack.toFixed(2)})
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                              支持向量占比 (SV Ratio)
                            </div>
                            <div className="mt-1 text-base font-bold text-[var(--ws-color-indigo)]">
                              {g1Model.svCount}/{g1Model.trainCount} ({Math.round(g1Model.svRatio * 100)}%)
                            </div>
                          </div>
                        </div>

                        <div className="space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span>
                              惩罚系数 <MathFormula tex="C" />
                            </span>
                            <span className="font-mono font-bold tabular-nums">{g1C}</span>
                          </div>
                          <input
                            type="range"
                            aria-label="关卡 1 惩罚系数 C"
                            min="0.05"
                            max="50"
                            step="0.05"
                            value={g1C}
                            onChange={(e) => setG1C(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </div>

                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setG1C(0.2)}
                            className="h-9 text-xs"
                          >
                            设为宽马路参考 (C=0.2)
                          </Button>
                          <Button
                            type="button"
                            onClick={handleVerifyG1}
                            className="h-9 flex-1 gap-1.5 text-xs"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>提交软间隔方案验枪</span>
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                      <div className="lg:col-span-7">
                        <SvmMarginCanvasSvg
                          points={crPoints}
                          model={g2Model}
                          title="关卡 2：攻破同心圆靶场（测试率 ≥ 95%、落差 ≤ 8%、SV 占比 < 78%）"
                        />
                      </div>
                      <div className="space-y-4 lg:col-span-5">
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                          <strong>通关条件：</strong>切换核函数与带宽，同时达成{" "}
                          <strong>
                            测试率 <MathFormula tex={String.raw`\ge 95\%`} />
                          </strong>
                          、
                          <strong>
                            落差 <MathFormula tex={String.raw`\le 8\%`} />
                          </strong>{" "}
                          且{" "}
                          <strong>
                            SV 占比 <MathFormula tex={String.raw`< 78\%`} />
                          </strong>
                          。
                        </div>

                        <div className="grid grid-cols-3 gap-1.5 text-xs">
                          {[
                            { key: "linear" as const, label: "2D 直线" },
                            { key: "lift_r2" as const, label: "x²+y² 升维" },
                            { key: "rbf" as const, label: "RBF 核" },
                          ].map((k) => (
                            <button
                              key={k.key}
                              type="button"
                              onClick={() => setG2Kernel(k.key)}
                              className={cn(
                                "rounded-md border py-2 font-medium",
                                g2Kernel === k.key
                                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                  : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                              )}
                            >
                              {k.label}
                            </button>
                          ))}
                        </div>

                        {g2Kernel === "rbf" && (
                          <div className="space-y-1 text-xs">
                            <div className="flex justify-between">
                              <span>
                                RBF 带宽 <MathFormula tex={String.raw`\gamma`} />
                              </span>
                              <span className="font-mono tabular-nums">{g2Gamma}</span>
                            </div>
                            <input
                              type="range"
                              aria-label="关卡 2 RBF 带宽 γ"
                              min="0.5"
                              max="25"
                              step="0.5"
                              value={g2Gamma}
                              onChange={(e) => setG2Gamma(Number(e.target.value))}
                              className="w-full accent-[var(--ws-color-primary)]"
                            />
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                              测试准确率
                            </div>
                            <div className="mt-1 text-lg font-bold text-[var(--ws-color-success)]">
                              {g2Model.testAcc}%
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                              过拟合落差
                            </div>
                            <div className="mt-1 text-lg font-bold">{g2Model.overfitGap}%</div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                              支持向量占比 (SV Ratio)
                            </div>
                            <div className="mt-1 text-base font-bold text-[var(--ws-color-indigo)]">
                              {g2Model.svCount}/{g2Model.trainCount} ({Math.round(g2Model.svRatio * 100)}%)
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                              越界松弛点数 (<MathFormula tex={String.raw`\xi > 0`} />)
                            </div>
                            <div className="mt-1 text-base font-bold text-[var(--ws-color-error)]">
                              {g2Model.objective.slackCount} 个
                            </div>
                          </div>
                        </div>

                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setG2Kernel("lift_r2")}
                            className="h-9 text-xs"
                          >
                            一键启用 x²+y² 升维
                          </Button>
                          <Button
                            type="button"
                            onClick={handleVerifyG2}
                            className="h-9 flex-1 gap-1.5 text-xs"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>提交升维方案验枪</span>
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
                      <SvmMarginCanvasSvg
                        points={labPoints}
                        model={labModel}
                        title="SVM 核函数与惩罚参数对照舞台"
                      />
                      <CSweepCurveSvg
                        sweep={labCSweep}
                        currentC={labC}
                        onSelectC={setLabC}
                      />
                    </div>

                    <div className="space-y-4 lg:col-span-5">
                      <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs text-[var(--ws-color-text-secondary)]">
                        每次仅改 <MathFormula tex="C" />、核函数或 <MathFormula tex={String.raw`\gamma`} />{" "}
                        中的 1 项并记入台账，用下方 A/B 条对比实测变化。
                      </p>

                      <div className="flex flex-wrap gap-1.5">
                        {(Object.keys(SVM_PRESET_META) as SvmPresetKey[]).map((key) => (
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
                            {SVM_PRESET_META[key].label}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 text-xs">
                        {[
                          { key: "linear" as const, label: "Linear 直线" },
                          { key: "lift_r2" as const, label: "x²+y² 升维" },
                          { key: "rbf" as const, label: "RBF 核" },
                        ].map((k) => (
                          <button
                            key={k.key}
                            type="button"
                            onClick={() => setLabKernel(k.key)}
                            className={cn(
                              "rounded-md border py-1.5 font-medium",
                              labKernel === k.key
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            {k.label}
                          </button>
                        ))}
                      </div>

                      <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] p-3.5 text-xs">
                        <div className="space-y-1">
                          <div className="flex justify-between">
                            <span>
                              惩罚系数 <MathFormula tex="C" />
                            </span>
                            <span className="font-mono tabular-nums">{labC}</span>
                          </div>
                          <input
                            type="range"
                            aria-label="实验室惩罚系数 C"
                            min="0.05"
                            max="50"
                            step="0.05"
                            value={labC}
                            onChange={(e) => setLabC(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </div>
                        {labKernel === "rbf" && (
                          <div className="space-y-1">
                            <div className="flex justify-between">
                              <span>
                                RBF 带宽 <MathFormula tex={String.raw`\gamma`} />
                              </span>
                              <span className="font-mono tabular-nums">{labGamma}</span>
                            </div>
                            <input
                              type="range"
                              aria-label="实验室 RBF 带宽 γ"
                              min="0.3"
                              max="25"
                              step="0.2"
                              value={labGamma}
                              onChange={(e) => setLabGamma(Number(e.target.value))}
                              className="w-full accent-[var(--ws-color-indigo)]"
                            />
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">训练 / 测试</div>
                          <div className="mt-1 text-base font-bold">
                            {labModel.trainAcc}% /{" "}
                            <span className="text-[var(--ws-color-primary)]">{labModel.testAcc}%</span>
                          </div>
                        </div>
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                            支持向量 (SV 占比)
                          </div>
                          <div className="mt-1 text-base font-bold text-[var(--ws-color-indigo)]">
                            {labModel.svCount} ({Math.round(labModel.svRatio * 100)}%)
                          </div>
                        </div>
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                            越界松弛点数 (<MathFormula tex={String.raw`\sum\xi`} />)
                          </div>
                          <div className="mt-1 text-base font-bold text-[var(--ws-color-error)]">
                            {labModel.objective.slackCount} 点 ({labModel.objective.sumSlack.toFixed(2)})
                          </div>
                        </div>
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                            隔离带宽度
                          </div>
                          <div className="mt-1 text-base font-bold text-[var(--ws-color-primary)]">
                            {labModel.marginWidth.toFixed(3)}
                          </div>
                        </div>
                      </div>

                      <Button type="button" onClick={handleLogLab} className="h-9 w-full gap-1.5 text-xs">
                        <BookmarkPlus className="h-3.5 w-3.5" />
                        <span>记入 SVM 对照台账</span>
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-3 border-t border-[var(--ws-color-border-secondary)] pt-4">
                    <LabLogCompareStrip
                      items={labCompareItems}
                      emptyHint="调整惩罚 C、核函数或带宽 γ 中的 1 项并再记录 1 组实验，即可直观对比测试率、隔离带宽度与 SV 占比的 Δ 变化。"
                    />

                    {persisted.labLogs.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span>SVM 对照台账（{persisted.labLogs.length}）</span>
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
                                {log.slackCount !== undefined && (
                                  <>
                                    {" "}
                                    · <MathFormula tex={String.raw`\xi`} />={log.slackCount}
                                  </>
                                )}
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
                      已自动注入步骤 ② 当前样本 <code className="font-mono">SVM_TRAIN</code> /{" "}
                      <code className="font-mono">SVM_TEST</code>（共 {explorePoints.length} 点），在浏览器 Python 中自由实测合页损失、RBF 核与升维公式。
                    </span>
                  }
                  buildSandboxScript={buildSandboxScript}
                  runChallengeLabel="运行并验证我的 SVM 代码"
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
              courseBadge="机器学习 · 第 6 课"
              lessonTitle="支持向量机（SVM）：最宽安全隔离带 & 1 行破同心圆"
              cards={reportCards}
              sectionLabels={[
                "间隔与支持向量：为什么删掉内部点马路依然不动，量纲 ×10 为何会翻车？",
                "软间隔 C、合页损失与核技巧：如何用 ξ_i 与高维映射平衡泛化？",
                "我们的学习收获与几何直觉总结",
              ]}
              sectionPlaceholders={[
                "记录你们删掉内部普通点、查看 α_i 稀疏柱状图以及开启量纲 ×10 炸弹的观察……",
                "总结目标函数天平 ½||w||² vs C·Σξ_i、合页损失与 (C, γ) 网格实验结论……",
                "写下本课核心收获或核技巧对其他分类任务的启发……",
              ]}
              draft={persisted.reportDraft}
              onChangeDraft={(next) => setPersisted((prev) => ({ ...prev, reportDraft: next }))}
              onGenerateAutoDraft={generateAutoDraft}
              quizQuestions={SVM_QUIZ_QUESTIONS}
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
