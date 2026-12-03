import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  Camera,
  CheckCircle2,
  Code2,
  Compass,
  FlaskConical,
  Gamepad2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  StepForward,
  Trash2,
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
import { BUILTIN_CLASS_SAMPLES } from "../knnData";
import {
  CameraProjection2DSvg,
  ClassStarMapBiplotSvg,
  NonlinearRingsPcaSvg,
  ScreeCovarianceSvg,
} from "./PcaCanvas";
import {
  analyzeClass6dPca,
  buildConcentricRings2dDataset,
  buildIntro2dDataset,
  fitPca,
  PCA_CLASS_DIM_NAMES,
  PCA_QUIZ_QUESTIONS,
  PCA_SCALE_BOMB_FACTOR,
  projectAtAngle,
  reconstructFromPca,
  type PcaLabDatasetKey,
  type PcaLabLog,
} from "./pcaEngine";

interface PcaLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

const STORAGE_KEY = "wangsh_ml_pca_classroom_v1";

const PCA_CORE_QUESTION =
  "把 6 维班级运动档案压进一张 2D 图时，怎样挑投影视角才能保留最多信息？为什么一个单位放大 60 倍就能绑架整张主成分图？";

interface PersistedPcaState {
  introPlayed: boolean;
  introChoice: string;
  introWon: boolean;
  exploreGuess: string;
  bestAngleWon: boolean;
  scaleCompressWon: boolean;
  labLogs: PcaLabLog[];
  bestLabSummary?: string;
  bestLabRetained?: number;
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const DEFAULT_STATE: PersistedPcaState = {
  introPlayed: false,
  introChoice: "",
  introWon: false,
  exploreGuess: "",
  bestAngleWon: false,
  scaleCompressWon: false,
  labLogs: [],
  passedPythonLevels: [],
  reportDraft: { groupName: "", members: "", section1: "", section2: "", section3: "" },
  quizAnswers: {},
};

function loadState(): PersistedPcaState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedPcaState>;
    return {
      ...DEFAULT_STATE,
      ...parsed,
      labLogs: Array.isArray(parsed.labLogs) ? parsed.labLogs : [],
      passedPythonLevels: Array.isArray(parsed.passedPythonLevels) ? parsed.passedPythonLevels : [],
      reportDraft: { ...DEFAULT_STATE.reportDraft, ...(parsed.reportDraft ?? {}) },
      quizAnswers: parsed.quizAnswers ?? {},
    };
  } catch {
    return DEFAULT_STATE;
  }
}

const PY_LEVELS: PythonChallengeLevel[] = [
  {
    level: 1,
    title: "均值中心化与 1D 投影方差",
    goal: "补全 center_and_project_var(points, theta_deg)，先把散点移到重心原点，再计算沿角度 θ 投影后的方差。",
    targetHint:
      "思路分两步：① 先把当前点坐标减去均值中心 (mx, my) 得到相对位移向量；② 把该位移向量与单位方向向量 (ux, uy) 做内积，得到沿角度 θ 的一维投影坐标。",
    blankCode: `import math

def center_and_project_var(points, theta_deg):
    n = len(points)
    mx = sum(p[0] for p in points) / n
    my = sum(p[1] for p in points) / n
    rad = math.radians(theta_deg)
    ux, uy = math.cos(rad), math.sin(rad)
    total = 0.0
    for x, y in points:
        t = ___  # 填空：中心化坐标在单位向量 (ux, uy) 上的投影
        total += t * t
    return total / n
`,
    solutionCode: `import math

def center_and_project_var(points, theta_deg):
    n = len(points)
    mx = sum(p[0] for p in points) / n
    my = sum(p[1] for p in points) / n
    rad = math.radians(theta_deg)
    ux, uy = math.cos(rad), math.sin(rad)
    total = 0.0
    for x, y in points:
        t = (x - mx) * ux + (y - my) * uy
        total += t * t
    return total / n
`,
    buildHarness: (userCode) => `${userCode}

pts = [(20, 31), (38, 46), (60, 52), (82, 84), (90, 92)]
v_best = center_and_project_var(pts, 41)
v_worst = center_and_project_var(pts, 131)
print(f"41° 最优投影方差={v_best:.2f} vs 131° 最差投影方差={v_worst:.2f}")
if v_best > 1200 and v_worst < 30 and abs(v_best + v_worst - 1228.8) < 1.0:
    print("通关！你亲手验证了中心化投影方差与能量守恒。")
    print("__PASS_LEVEL__")
else:
    print("投影公式有误，检查是否减去了重心 (mx, my) 并与 (ux, uy) 做点积。")
`,
  },
  {
    level: 2,
    title: "手算 2×2 协方差矩阵",
    goal: "补全 calc_cov_2x2(points)，计算中心化后的方差 cxx、cyy 与协方差 cxy。",
    targetHint:
      "思路：参照上方 cxx 的写法——把两个维度各自减去均值后的偏差相乘，再对全部 n 个样本求平均；协方差反映两特征同增同减的协同程度。",
    blankCode: `def calc_cov_2x2(points):
    n = len(points)
    mx = sum(p[0] for p in points) / n
    my = sum(p[1] for p in points) / n
    cxx = sum((p[0] - mx) ** 2 for p in points) / n
    cxy = ___  # 填空：计算两特征的协方差
    cyy = sum((p[1] - my) ** 2 for p in points) / n
    return [[cxx, cxy], [cxy, cyy]]
`,
    solutionCode: `def calc_cov_2x2(points):
    n = len(points)
    mx = sum(p[0] for p in points) / n
    my = sum(p[1] for p in points) / n
    cxx = sum((p[0] - mx) ** 2 for p in points) / n
    cxy = sum((p[0] - mx) * (p[1] - my) for p in points) / n
    cyy = sum((p[1] - my) ** 2 for p in points) / n
    return [[cxx, cxy], [cxy, cyy]]
`,
    buildHarness: (userCode) => `${userCode}

pts = [(20, 31), (38, 46), (60, 52), (82, 84), (90, 92)]
cov = calc_cov_2x2(pts)
print(f"协方差矩阵: [[{cov[0][0]:.1f}, {cov[0][1]:.1f}], [{cov[1][0]:.1f}, {cov[1][1]:.1f}]]")
if abs(cov[0][0] - 689.6) < 1e-4 and abs(cov[0][1] - 593.2) < 1e-4 and abs(cov[1][0] - cov[0][1]) < 1e-6:
    print("通关！对角线是各自方差，非对角线 cxy=593.2 揭示了学习与体能的高度正相关。")
    print("__PASS_LEVEL__")
else:
    print("协方差值不对，注意先分别减去 mx、my 再相乘求平均。")
`,
  },
  {
    level: 3,
    title: "幂迭代 1 步找主成分 PC1",
    goal: "补全 power_step(cov, vec)：用协方差矩阵乘以当前方向向量并做单位归一化，循环几步就能自动收敛到 PC1！",
    targetHint:
      "思路：代码中已算好变换后的二维分量 (w0, w1) 及其欧氏长度 norm；要保持方向不变且长度归一，只需将两个分量同时除以自身长度并打包成二维列表返回。",
    blankCode: `import math

def power_step(cov, vec):
    # 任务：已完成 w = cov @ vec 与 norm = ||w||，请返回归一化后的二维单位向量
    w0 = cov[0][0] * vec[0] + cov[0][1] * vec[1]
    w1 = cov[1][0] * vec[0] + cov[1][1] * vec[1]
    norm = math.hypot(w0, w1)
    return ___  # 填空：将 (w0, w1) 按模长 norm 归一化后返回二维列表
`,
    solutionCode: `import math

def power_step(cov, vec):
    w0 = cov[0][0] * vec[0] + cov[0][1] * vec[1]
    w1 = cov[1][0] * vec[0] + cov[1][1] * vec[1]
    norm = math.hypot(w0, w1)
    return [w0 / norm, w1 / norm]
`,
    buildHarness: (userCode) => `${userCode}

cov = [[689.6, 593.2], [593.2, 539.2]]
v = [0.25, -0.97]
for step in range(12):
    v = power_step(cov, v)
angle = math.degrees(math.atan2(v[1], v[0])) % 180
print(f"12 步幂迭代收敛主方向: [{v[0]:.4f}, {v[1]:.4f}] | 角度={angle:.2f}°")
if abs(math.hypot(v[0], v[1]) - 1.0) < 1e-5 and 40.0 < angle < 43.0:
    print("通关！协方差矩阵反复左乘把随机方向拉伸吸附到了最大方差主轴 PC1。")
    print("__PASS_LEVEL__")
else:
    print("归一化方向尚未收敛到主轴，请检查两个分量是否均已按模长归一化。")
`,
  },
];

const SANDBOX_TEMPLATES: PythonSandboxTemplate[] = [
  {
    id: "corr-matrix-6d",
    label: "6×6 班级特征相关性矩阵",
    code: `import math

# 已自动注入 CLASS_6D (32 名同学) 与 CLASS_6D_DIMS (6 个运动维度)
n = len(CLASS_6D)
d = len(CLASS_6D_DIMS)
X = [s["features"] for s in CLASS_6D]
means = [sum(r[j] for r in X) / n for j in range(d)]
stds = [math.sqrt(sum((r[j] - means[j]) ** 2 for r in X) / n) or 1.0 for j in range(d)]
Z = [[(r[j] - means[j]) / stds[j] for j in range(d)] for r in X]

pairs = []
for a in range(d):
    for b in range(a + 1, d):
        r = sum(Z[i][a] * Z[i][b] for i in range(n)) / n
        pairs.append((abs(r), r, CLASS_6D_DIMS[a], CLASS_6D_DIMS[b]))

pairs.sort(reverse=True)
print(f"全班 {n} 名同学 6×6 相关系数 Top 排行：")
for _, r, n1, n2 in pairs[:6]:
    print(f"  {n1} × {n2} -> r = {r:+.3f}")
`,
  },
  {
    id: "power-iter-6d",
    label: "幂迭代提取班级 PC1/PC2 载荷",
    code: `import math

STANDARDIZE = True
X = [s["features"] for s in CLASS_6D]
n, d = len(X), 6
means = [sum(r[j] for r in X) / n for j in range(d)]
stds = [math.sqrt(sum((r[j] - means[j]) ** 2 for r in X) / n) or 1.0 for j in range(d)]
Z = [[(r[j] - means[j]) / stds[j] if STANDARDIZE else (r[j] - means[j]) for j in range(d)] for r in X]
C = [[sum(Z[i][a] * Z[i][b] for i in range(n)) / n for b in range(d)] for a in range(d)]
tot_var = sum(C[a][a] for a in range(d))

def top_pc(mat, steps=25):
    v = [1.0 / math.sqrt(d)] * d
    for _ in range(steps):
        nxt = [sum(mat[a][b] * v[b] for b in range(d)) for a in range(d)]
        nm = math.hypot(*nxt) or 1.0
        v = [x / nm for x in nxt]
    eig = sum(v[a] * sum(mat[a][b] * v[b] for b in range(d)) for a in range(d))
    return v, eig

pc1, lam1 = top_pc(C)
C_deflated = [[C[a][b] - lam1 * pc1[a] * pc1[b] for b in range(d)] for a in range(d)]
pc2, lam2 = top_pc(C_deflated)
print(f"PC1 方差占比: {lam1 / tot_var * 100:.1f}% | PC2 方差占比: {lam2 / tot_var * 100:.1f}% (累计 {(lam1+lam2)/tot_var*100:.1f}%)")
for j, name in enumerate(CLASS_6D_DIMS):
    print(f"  {name}: PC1载荷={pc1[j]:+.3f} · PC2载荷={pc2[j]:+.3f}")
`,
  },
  {
    id: "scale-bomb-6d",
    label: "×60 量纲炸弹 vs Z-Score 对比",
    code: `import math

# 把第 6 维「日常活动」从 天/周 乘以 60 变成 分钟/周
X_bomb = [[v * 60 if j == 5 else v for j, v in enumerate(s["features"])] for s in CLASS_6D]
n, d = len(X_bomb), 6

for std_flag in [False, True]:
    means = [sum(r[j] for r in X_bomb) / n for j in range(d)]
    stds = [math.sqrt(sum((r[j] - means[j]) ** 2 for r in X_bomb) / n) or 1.0 for j in range(d)]
    Z = [[(r[j] - means[j]) / stds[j] if std_flag else (r[j] - means[j]) for j in range(d)] for r in X_bomb]
    C = [[sum(Z[i][a] * Z[i][b] for i in range(n)) / n for b in range(d)] for a in range(d)]
    v = [0.2, 0.2, 0.2, 0.2, 0.2, 0.8]
    nm = math.hypot(*v)
    v = [x / nm for x in v]
    for _ in range(25):
        nxt = [sum(C[a][b] * v[b] for b in range(d)) for a in range(d)]
        nm = math.hypot(*nxt) or 1.0
        v = [x / nm for x in nxt]
    eig1 = sum(v[a] * sum(C[a][b] * v[b] for b in range(d)) for a in range(d))
    tot = sum(C[a][a] for a in range(d))
    print(f"Z-Score={str(std_flag):<5} -> PC1 占比={eig1/tot*100:5.1f}% | 「日常活动」权重={abs(v[5]):.3f} | 「球类」权重={abs(v[0]):.3f}")
`,
  },
];

const LAB_DATASET_META: Record<
  PcaLabDatasetKey,
  { label: string; desc: string; is6d: boolean }
> = {
  class6d: {
    label: "6 维班级运动档案（32人）",
    desc: "真实衔接第 1 课 6 项运动天数数据，含 3 名错填/极端异常生。",
    is6d: true,
  },
  class6d_bomb: {
    label: "6 维班级 + ×60 分钟炸弹",
    desc: "将「日常活动」换成每周步行分钟数（×60），直接对比是否 Z-Score 标准化。",
    is6d: true,
  },
  intro2d: {
    label: "2D 学习投入 × 体能分",
    desc: "高相关二维班级数据（PC1 即可保留 98.0% 方差）。",
    is6d: false,
  },
  rings2d: {
    label: "2D 同心圆非线性反例",
    desc: "内外环呈径向对称分布，PC1/PC2 方差约 50%/50%，线性投影完全失灵。",
    is6d: false,
  },
};

export const PcaLesson: React.FC<PcaLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const [persisted, setPersisted] = useState<PersistedPcaState>(() => loadState());
  const logSeqRef = useRef(0);

  // Step 1 Intro
  const introData = useMemo(() => buildIntro2dDataset(), []);
  const [introTheta, setIntroTheta] = useState<number>(0);
  const [showOptimalLine, setShowOptimalLine] = useState<boolean>(false);
  const [showIntroDropLines, setShowIntroDropLines] = useState<boolean>(true);

  // Step 2 Explore (6D Class Star Map)
  const [exploreMode, setExploreMode] = useState<"pca" | "raw2d">("pca");
  const [exploreScaleBomb, setExploreScaleBomb] = useState<boolean>(false);
  const [exploreStd, setExploreStd] = useState<boolean>(true);
  const [exploreShowBiplot, setExploreShowBiplot] = useState<boolean>(false);
  const [exploreExcludeOutliers, setExploreExcludeOutliers] = useState<boolean>(false);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>("S04");

  // Step 3 Theory (4 tabs)
  const [theoryTab, setTheoryTab] = useState<0 | 1 | 2 | 3>(0);
  const [theoryTheta, setTheoryTheta] = useState<number>(115);
  const [showCenteredOrigin, setShowCenteredOrigin] = useState<boolean>(true);
  const [powerStepIdx, setPowerStepIdx] = useState<number>(0);
  const [powerPlaying, setPowerPlaying] = useState<boolean>(false);
  const [screeK, setScreeK] = useState<number>(2);
  const [screeExcludeOutliers, setScreeExcludeOutliers] = useState<boolean>(false);
  const [previewStudentId, setPreviewStudentId] = useState<string>("S01");
  const [ringsTheta, setRingsTheta] = useState<number>(35);

  // Step 4 Experiment (3 tabs)
  const [expTab, setExpTab] = useState<"game" | "lab" | "python">("game");
  const [gameLevel, setGameLevel] = useState<1 | 2>(1);
  const [g1Theta, setG1Theta] = useState<number>(Math.round(introData.worstThetaDeg));
  const [g2Std, setG2Std] = useState<boolean>(false);
  const [g2K, setG2K] = useState<number>(1);
  const [g2ExcludeOutliers, setG2ExcludeOutliers] = useState<boolean>(false);

  // Lab
  const [labDataset, setLabDataset] = useState<PcaLabDatasetKey>("class6d");
  const [labStd, setLabStd] = useState<boolean>(true);
  const [labExcludeOutliers, setLabExcludeOutliers] = useState<boolean>(false);
  const [labK, setLabK] = useState<number>(2);

  useEffect(() => {
    setStep(initialStep);
  }, [initialStep]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    } catch {
      // ignore storage errors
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

  // Projections & Models
  const introProjection = useMemo(
    () => projectAtAngle(introData.points, introTheta),
    [introData.points, introTheta],
  );

  const exploreResult = useMemo(
    () =>
      analyzeClass6dPca(BUILTIN_CLASS_SAMPLES, {
        scaleBomb: exploreScaleBomb,
        standardized: exploreStd,
        excludeOutliers: exploreExcludeOutliers,
      }),
    [exploreScaleBomb, exploreStd, exploreExcludeOutliers],
  );

  const theoryProjection = useMemo(
    () => projectAtAngle(introData.points, theoryTheta),
    [introData.points, theoryTheta],
  );

  const classStdAll = useMemo(
    () =>
      analyzeClass6dPca(BUILTIN_CLASS_SAMPLES, {
        scaleBomb: false,
        standardized: true,
        excludeOutliers: false,
      }),
    [],
  );

  const classBombRaw = useMemo(
    () =>
      analyzeClass6dPca(BUILTIN_CLASS_SAMPLES, {
        scaleBomb: true,
        standardized: false,
        excludeOutliers: false,
      }),
    [],
  );

  const classBombStd = useMemo(
    () =>
      analyzeClass6dPca(BUILTIN_CLASS_SAMPLES, {
        scaleBomb: true,
        standardized: true,
        excludeOutliers: false,
      }),
    [],
  );

  const screeResult = useMemo(
    () =>
      analyzeClass6dPca(BUILTIN_CLASS_SAMPLES, {
        scaleBomb: false,
        standardized: true,
        excludeOutliers: screeExcludeOutliers,
      }),
    [screeExcludeOutliers],
  );

  const screeRecon = useMemo(
    () => reconstructFromPca(screeResult.model, screeK),
    [screeResult.model, screeK],
  );

  const previewStudentRec = useMemo(() => {
    const idx = screeResult.students.findIndex((s) => s.id === previewStudentId);
    const safeIdx = idx >= 0 ? idx : 0;
    const st = screeResult.students[safeIdx];
    const recRow = screeRecon.reconstructedRaw[safeIdx] ?? st?.rawFeatures ?? [];
    return { student: st, reconstructed: recRow };
  }, [screeResult.students, screeRecon.reconstructedRaw, previewStudentId]);

  const ringsData = useMemo(() => buildConcentricRings2dDataset(), []);

  useEffect(() => {
    if (!powerPlaying) return;
    const maxStep = classStdAll.powerIterationSteps.length - 1;
    const timer = window.setInterval(() => {
      setPowerStepIdx((prev) => {
        if (prev >= maxStep) {
          setPowerPlaying(false);
          return maxStep;
        }
        return prev + 1;
      });
    }, 650);
    return () => window.clearInterval(timer);
  }, [powerPlaying, classStdAll.powerIterationSteps.length]);

  const currentPowerStep =
    classStdAll.powerIterationSteps[
      Math.min(powerStepIdx, Math.max(0, classStdAll.powerIterationSteps.length - 1))
    ] ?? classStdAll.powerIterationSteps[0];

  // Step 4 Game models
  const g1Projection = useMemo(
    () => projectAtAngle(introData.points, g1Theta),
    [introData.points, g1Theta],
  );

  const g2Result = useMemo(
    () =>
      analyzeClass6dPca(BUILTIN_CLASS_SAMPLES, {
        scaleBomb: true,
        standardized: g2Std,
        excludeOutliers: g2ExcludeOutliers,
      }),
    [g2Std, g2ExcludeOutliers],
  );

  const g2SafeK = Math.max(1, Math.min(6, g2K));
  const g2CumPct = (g2Result.model.cumulativeVarianceRatio[g2SafeK - 1] ?? 0) * 100;
  const g2PerDimR2 = useMemo(() => g2Result.perFeatureR2AtK(g2SafeK), [g2Result, g2SafeK]);
  const g2AvgDimR2 =
    g2PerDimR2.length > 0
      ? g2PerDimR2.reduce((acc, v) => acc + v, 0) / g2PerDimR2.length
      : 0;

  // Step 4 Lab model
  const labResult = useMemo(() => {
    if (labDataset === "class6d" || labDataset === "class6d_bomb") {
      const res = analyzeClass6dPca(BUILTIN_CLASS_SAMPLES, {
        scaleBomb: labDataset === "class6d_bomb",
        standardized: labStd,
        excludeOutliers: labExcludeOutliers,
      });
      return { is6d: true as const, model: res.model, classResult: res };
    }
    const pts = labDataset === "intro2d" ? introData.points : ringsData.points;
    const model = fitPca(
      pts.map((p) => [p.x, p.y]),
      { standardize: labStd, featureNames: ["特征 X₁", "特征 X₂"] },
    );
    return { is6d: false as const, model, classResult: null };
  }, [labDataset, labStd, labExcludeOutliers, introData.points, ringsData.points]);

  const labSafeK = Math.max(1, Math.min(labResult.model.nDims || 1, labK));
  const labCurvePt =
    labResult.model.reconstructionCurve[labSafeK - 1] ??
    labResult.model.reconstructionCurve[0];

  // Handlers
  const handleCheckIntroQuiz = (choice: string) => {
    const won = choice === "B";
    setPersisted((prev) => ({
      ...prev,
      introPlayed: true,
      introChoice: choice,
      introWon: prev.introWon || won,
    }));
    if (won) {
      showMessage.success("判断准确！沿点群延伸最长的斜主轴投影，影子分散度最大、重影最少。");
    } else {
      showMessage.info("拖动左侧 θ 滑块对比蓝色影子宽度与红色垂线长度：沿着哪个方向，A/B 拉得最开且红线最短？");
    }
  };

  const applyExplorePreset = (
    preset:
      | "raw2d"
      | "pca2d"
      | "bomb"
      | "zscore"
      | "biplot"
      | "clean"
      | "reset",
  ) => {
    if (preset === "reset") {
      setExploreMode("pca");
      setExploreScaleBomb(false);
      setExploreStd(true);
      setExploreShowBiplot(false);
      setExploreExcludeOutliers(false);
    } else if (preset === "raw2d") {
      setExploreMode("raw2d");
      setExploreScaleBomb(false);
      setExploreStd(true);
    } else if (preset === "pca2d") {
      setExploreMode("pca");
      setExploreScaleBomb(false);
      setExploreStd(true);
    } else if (preset === "bomb") {
      setExploreMode("pca");
      setExploreScaleBomb(true);
      setExploreStd(false);
    } else if (preset === "zscore") {
      setExploreMode("pca");
      setExploreScaleBomb(true);
      setExploreStd(true);
    } else if (preset === "biplot") {
      setExploreMode("pca");
      setExploreShowBiplot((v) => !v);
    } else {
      setExploreMode("pca");
      setExploreExcludeOutliers((v) => {
        const next = !v;
        if (next && (selectedStudentId === "S08" || selectedStudentId === "S16" || selectedStudentId === "S24")) {
          setSelectedStudentId("S04");
        }
        return next;
      });
    }
  };

  const handleStepTheoryOptimize = () => {
    const target = theoryProjection.optimalThetaDeg;
    const diff = ((target - theoryTheta + 270) % 180) - 90;
    if (Math.abs(diff) <= 5) {
      setTheoryTheta(Math.round(target));
      showMessage.success(`已抵达最优主轴 θ ≈ ${Math.round(target)}°，投影方差最大化！`);
    } else {
      const stepDeg = diff > 0 ? 5 : -5;
      setTheoryTheta((prev) => ((prev + stepDeg + 180) % 180));
    }
  };

  const handleVerifyLevel1 = () => {
    if (g1Projection.retainedPct >= 92) {
      setPersisted((prev) => ({ ...prev, bestAngleWon: true }));
      showMessage.success(
        `最佳拍照大师通关！当前角度 ${g1Theta}° 保留了 ${g1Projection.retainedPct.toFixed(1)}% 方差信息！`,
      );
    } else {
      showMessage.warning(
        `当前 θ=${g1Theta}° 仅保留 ${g1Projection.retainedPct.toFixed(1)}% 方差（垂线损失 ${g1Projection.errorPct.toFixed(1)}%，目标 ≥ 92%）。观察红色垂线与散点主延伸方向：朝哪一侧旋转能让红线同步缩短？`,
      );
    }
  };

  const handleVerifyLevel2 = () => {
    if (g2Std && g2SafeK <= 3 && g2CumPct >= 85) {
      setPersisted((prev) => ({ ...prev, scaleCompressWon: true }));
      showMessage.success(
        `量纲排雷与压缩通关！Z-Score 消除了 ×60 绑架，前 ${g2SafeK} 维累计保留 ${g2CumPct.toFixed(1)}% 信息！`,
      );
    } else if (!g2Std) {
      const pc1Pct = (g2Result.model.explainedVarianceRatio[0] * 100).toFixed(1);
      showMessage.warning(
        `当前 PC1 表面占 ${pc1Pct}%，但 6 项运动平均还原 R² 仅 ${g2AvgDimR2.toFixed(1)}%——为什么单维单位放大 60 倍会把其余 5 维淹没？怎样让 6 个特征回到同一尺度？`,
      );
    } else {
      showMessage.warning(
        `当前保留 k=${g2SafeK} 维，累计保留方差 ${g2CumPct.toFixed(1)}%（目标：k ≤ 3 且累计 ≥ 85%）。看碎石图的累计折线：增减 k 会怎样改变保留率与维度成本？`,
      );
    }
  };

  const handleLogLab = () => {
    const retainedPct = labCurvePt?.retainedPct ?? 0;
    const lossPct = labCurvePt?.lossPct ?? 0;
    const mse = labCurvePt?.reconstructionMse ?? 0;
    const dsShort =
      labDataset === "class6d"
        ? "6维班级"
        : labDataset === "class6d_bomb"
          ? "×60炸弹"
          : labDataset === "intro2d"
            ? "2D挑战"
            : "同心圆";
    const summary = `${dsShort} · ${labStd ? "Z-Score" : "未标准化"}${labResult.is6d && labExcludeOutliers ? " · 去异常" : ""} · k=${labSafeK}`;
    logSeqRef.current += 1;
    const entry: PcaLabLog = {
      id: `pca-${Date.now()}-${logSeqRef.current}`,
      summary,
      dataset: labDataset,
      standardized: labStd,
      excludeOutliers: labExcludeOutliers,
      k: labSafeK,
      retainedPct: Number(retainedPct.toFixed(1)),
      lossPct: Number(lossPct.toFixed(1)),
      mse: Number(mse.toFixed(3)),
    };
    setPersisted((prev) => {
      const nextLogs = [entry, ...prev.labLogs].slice(0, 12);
      const best = nextLogs.reduce(
        (b, c) => (c.retainedPct > b.retainedPct ? c : b),
        nextLogs[0],
      );
      return {
        ...prev,
        labLogs: nextLogs,
        bestLabRetained: best.retainedPct,
        bestLabSummary: best.summary,
      };
    });
    showMessage.success(`已记入 PCA 对照台账（保留率 ${retainedPct.toFixed(1)}%）`);
  };

  const toPythonLiteral = (value: unknown): string => {
    if (value === null || value === undefined) return "None";
    if (typeof value === "boolean") return value ? "True" : "False";
    if (typeof value === "number") return Number.isFinite(value) ? String(value) : "None";
    if (typeof value === "string") return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(toPythonLiteral).join(", ")}]`;
    if (typeof value === "object") {
      const entries = Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => `${JSON.stringify(key)}: ${toPythonLiteral(item)}`);
      return `{${entries.join(", ")}}`;
    }
    return "None";
  };

  const buildSandboxScript = (userCode: string) => {
    const classPayload = BUILTIN_CLASS_SAMPLES.map((s) => ({
      id: s.id,
      name: s.name,
      label: s.label,
      features: s.features,
      is_outlier: Boolean(s.isOutlier),
    }));
    return `CLASS_6D_DIMS = ${toPythonLiteral(PCA_CLASS_DIM_NAMES)}\nCLASS_6D = ${toPythonLiteral(classPayload)}\n\n${userCode}`;
  };

  const reportCards: ReportMetricCard[] = [
    {
      label: "情景引入 · 拍照直觉",
      value: persisted.introPlayed
        ? persisted.introWon
          ? "直觉命中✓"
          : "已体验对比"
        : "待热身",
      sub: `2D 最优视角 ≈ ${Math.round(introData.optimalThetaDeg)}°（保留 ${introData.optimalRetainedPct.toFixed(1)}%）`,
      highlight: persisted.introWon,
      jumpLabel: "去拍照",
      jumpStep: "intro",
    },
    {
      label: "双关卡 · 拍照与排雷",
      value: `${persisted.bestAngleWon ? "最佳视角✓" : "视角待过关"} · ${persisted.scaleCompressWon ? "降维排雷✓" : "排雷待过关"}`,
      sub: "视角保留≥92% + Z-Score k≤3 保留≥85%",
      highlight: persisted.bestAngleWon && persisted.scaleCompressWon,
      jumpLabel: "去闯关",
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "PCA 对照台账",
      value:
        persisted.bestLabRetained !== undefined
          ? `${persisted.bestLabRetained}%`
          : "暂无记录",
      sub: persisted.bestLabSummary || "前往对照实验台记录 k 与标准化效果",
      jumpLabel: "做实验",
      jumpStep: "experiment",
      jumpSubTab: "lab",
    },
    {
      label: "Python 编程接管",
      value: `${persisted.passedPythonLevels.length} / 3 关`,
      sub: "投影方差 · 协方差矩阵 · 幂迭代 PC1",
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
          { label: "保留方差率", value: log.retainedPct, unit: "%", decimals: 1, higherBetter: true },
          { label: "丢失方差率", value: log.lossPct, unit: "%", decimals: 1, higherBetter: false },
          { label: "重建 MSE", value: log.mse, decimals: 3, higherBetter: false },
          { label: "保留主成分 k", value: log.k, decimals: 0 },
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
                `${log.summary}（保留 ${log.retainedPct}% / 丢失 ${log.lossPct}% / MSE ${log.mse}）`,
            )
            .join("；")
        : "尚未在对照实验台记录数据";
    const noteBlock = persisted.exploreGuess.trim()
      ? `【小组探究笔记】${persisted.exploreGuess.trim()}\n`
      : "";
    const exploreRetained =
      exploreMode === "raw2d"
        ? exploreResult.rawFirst2RetainedPct
        : exploreResult.pc2RetainedPct;
    const exploreBalancedR2 =
      exploreMode === "raw2d" ? 33.3 : exploreResult.balancedFeatureCoverage2DPct;
    const exploreLabel =
      exploreMode === "raw2d"
        ? "硬选前 2 维"
        : `PCA 2D · ${exploreScaleBomb ? "×60量纲" : "原始单位"} · ${exploreStd ? "Z-Score" : "未标准化"}${exploreExcludeOutliers ? " · 去异常生" : ""}`;

    return {
      groupName: persisted.reportDraft.groupName || "第 1 探究小组",
      members: persisted.reportDraft.members,
      section1: `${noteBlock}【实测数据】2D 拍照热身：${
        persisted.introPlayed
          ? persisted.introWon
            ? "直觉检测已命中"
            : `已作答（选项 ${persisted.introChoice}）`
          : "尚未完成检测"
      }；当前视角 θ=${introTheta}° 时，保留方差 ${introProjection.retainedPct.toFixed(1)}%、垂线误差 ${introProjection.errorPct.toFixed(1)}%；闯关 1（最佳视角）：${
        persisted.bestAngleWon ? "已通关（≥92%）" : "待通关"
      }。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
      section2: `【实测数据】当前探究视图（${exploreLabel}）：2D 保留方差 ${exploreRetained.toFixed(1)}%，6 项运动平均还原 R² ${exploreBalancedR2.toFixed(1)}%；闯关 2（量纲排雷与压缩）：${
        persisted.scaleCompressWon ? "已通关" : "待通关"
      }；PCA 对照台账（${persisted.labLogs.length} 组）：${labLines}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
      section3: `【实测数据】Python 实操通关 ${persisted.passedPythonLevels.length}/3 关；同心圆反例当前投影角 ${ringsTheta}°（线性 PC1 仅解释 ${(ringsData.pca.explainedVarianceRatio[0] * 100).toFixed(1)}% 方差）。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们对 PCA 适用边界的思考）`,
    };
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)]">
      <LessonHeaderBar
        step={step}
        onSelectStep={handleSelectStep}
        projectorMode={projectorMode}
        onToggleProjector={() => setProjectorMode((p) => !p)}
        coreQuestion={PCA_CORE_QUESTION}
        worksheet={buildMlLessonWorksheet("pca", {
          draft: persisted.reportDraft,
          cards: reportCards,
          passedPythonLevels: persisted.passedPythonLevels,
          quizQuestions: PCA_QUIZ_QUESTIONS,
          quizAnswers: persisted.quizAnswers,
        })}
        rightSlot={
          <span className="hidden rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] xl:inline-flex">
            第 8 课 · PCA 主成分降维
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
                  最佳拍照角度挑战：找一条最不「重影」的 1D 合影轴
                </h2>
                <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                  拖动拍照视角 θ，观察<strong>蓝色影子条</strong>何时把对比生 A/B 拉得最开、<strong>红色垂线损失</strong>最小。
                </p>
              </header>

              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                  <CameraProjection2DSvg
                    projection={introProjection}
                    xLabel={introData.xLabel}
                    yLabel={introData.yLabel}
                    showOptimalAxis={showOptimalLine}
                    showDropLines={showIntroDropLines}
                    title="2D 学习投入 × 体能分布 · 实时相机投影视图"
                  />

                  <div className="space-y-2.5 rounded-lg bg-[var(--ws-color-surface-2)] p-3.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--ws-color-text)]">
                        旋转拍照视角 θ（0° ~ 180°）
                      </span>
                      <span className="font-mono font-bold tabular-nums text-[var(--ws-color-indigo)]">
                        θ = {introTheta}°
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="最佳拍照角度滑块"
                      min="0"
                      max="180"
                      step="1"
                      value={introTheta}
                      onChange={(e) => setIntroTheta(Number(e.target.value))}
                      className="w-full accent-[var(--ws-color-indigo)]"
                    />
                    <div className="grid grid-cols-2 gap-1.5 pt-1 xl:grid-cols-4">
                      <button
                        type="button"
                        onClick={() => setIntroTheta(0)}
                        className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 py-1.5 text-center text-xs font-medium text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)]"
                      >
                        水平 0°（只看学习）
                      </button>
                      <button
                        type="button"
                        onClick={() => setIntroTheta(90)}
                        className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 py-1.5 text-center text-xs font-medium text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)]"
                      >
                        垂直 90°（只看体能）
                      </button>
                      <button
                        type="button"
                        onClick={() => setIntroTheta(Math.round(introData.worstThetaDeg))}
                        className="rounded border border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] px-2 py-1.5 text-center text-xs font-semibold text-[var(--ws-color-error-dark)]"
                      >
                        重影翻车角 ({Math.round(introData.worstThetaDeg)}°)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIntroTheta(Math.round(introData.optimalThetaDeg));
                          setShowOptimalLine(true);
                        }}
                        className="rounded border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] px-2 py-1.5 text-center text-xs font-semibold text-[var(--ws-color-primary)]"
                      >
                        PCA 最优 PC1 ({Math.round(introData.optimalThetaDeg)}°)
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-4 lg:col-span-5">
                  <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ws-color-primary)]">
                      <Camera className="h-4 w-4" />
                      <span>实时视角体检单</span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          当前保留信息率
                        </div>
                        <div className="mt-1 text-xl font-bold text-[var(--ws-color-primary)]">
                          {introProjection.retainedPct.toFixed(1)}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          垂线丢失信息率
                        </div>
                        <div className="mt-1 text-xl font-bold text-[var(--ws-color-error)]">
                          {introProjection.errorPct.toFixed(1)}%
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setShowOptimalLine((v) => !v)}
                        className={cn(
                          "rounded-md border px-2.5 py-1.5 text-xs font-medium",
                          showOptimalLine
                            ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {showOptimalLine ? "隐藏最优 PC1 参考线" : "显示最优 PC1 参考线"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowIntroDropLines((v) => !v)}
                        className={cn(
                          "rounded-md border px-2.5 py-1.5 text-xs font-medium",
                          showIntroDropLines
                            ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error-dark)]"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {showIntroDropLines ? "隐藏红垂线损失" : "显示红垂线损失"}
                      </button>
                    </div>
                  </div>

                  {/* 快速直觉检测 */}
                  <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      热身直觉检测：怎样找「最不重影」的 1 根拍照轴？
                    </div>
                    <p className="m-0 text-[var(--ws-color-text-secondary)] leading-relaxed">
                      要让投影后点群彼此分得最开，投影轴应满足什么规律？
                    </p>
                    <div className="space-y-1.5">
                      {[
                        { key: "A", text: "固定取 0° 水平投影，直接忽略体能维度" },
                        { key: "B", text: "顺着点群分布拉得最长的斜主轴，让影子分散度（方差）最大" },
                        { key: "C", text: "正对着点群侧面投影，把所有点压进一个窄区间里" },
                      ].map((opt) => {
                        const selected = persisted.introChoice === opt.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => handleCheckIntroQuiz(opt.key)}
                            className={cn(
                              "flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left transition-colors",
                              selected && opt.key === "B"
                                ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] font-semibold text-[var(--ws-color-text)]"
                                : selected
                                  ? "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-text)]"
                                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)]",
                            )}
                          >
                            <span className="font-mono font-bold">{opt.key}.</span>
                            <span>{opt.text}</span>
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
                  <span>进入 ② 小组探究（6 维班级数据进 2D）</span>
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
                    6 维班级运动档案 2D 降维工作台（直连第 1 课 32 名同学）
                  </h2>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => applyExplorePreset("reset")}
                  className="h-8 gap-1.5 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>恢复 PCA 全班 2D 星图</span>
                </Button>
              </header>

              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                  <ClassStarMapBiplotSvg
                    result={exploreResult}
                    mode={exploreMode}
                    showBiplot={exploreShowBiplot}
                    selectedStudentId={selectedStudentId}
                    onSelectStudent={(st) => setSelectedStudentId(st?.id ?? null)}
                    title={
                      exploreMode === "raw2d"
                        ? "硬选前 2 维（只看球类对抗 × 力量，丢掉其余 4 维）"
                        : exploreScaleBomb && !exploreStd
                          ? "⚠️ 量纲翻车：日常活动(×60 分钟) 绑架了整个 PC1！"
                          : "PCA 2D 全班运动星图（无监督自动聚出 4 大门派）"
                    }
                  />
                </div>

                <div className="space-y-4 lg:col-span-5">
                  <div className="space-y-3.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                        1. 投影方案与量纲预设（4 选 1 对比）：
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => applyExplorePreset("raw2d")}
                          className={cn(
                            "rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors",
                            exploreMode === "raw2d"
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          硬选前2维(丢信息)
                        </button>
                        <button
                          type="button"
                          onClick={() => applyExplorePreset("pca2d")}
                          className={cn(
                            "rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors",
                            exploreMode === "pca" && !exploreScaleBomb && exploreStd
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          PCA全班2D星图
                        </button>
                        <button
                          type="button"
                          onClick={() => applyExplorePreset("bomb")}
                          className={cn(
                            "rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors",
                            exploreMode === "pca" && exploreScaleBomb && !exploreStd
                              ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] font-semibold text-[var(--ws-color-error-dark)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          分钟单位×60量纲翻车
                        </button>
                        <button
                          type="button"
                          onClick={() => applyExplorePreset("zscore")}
                          className={cn(
                            "rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors",
                            exploreMode === "pca" && exploreScaleBomb && exploreStd
                              ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] font-semibold text-[var(--ws-color-success)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          Z-Score标准化修复
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-[var(--ws-color-border-secondary)] pt-3">
                      <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                        2. 图层叠加与数据清洗（独立开关）：
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          aria-pressed={exploreShowBiplot}
                          onClick={() => applyExplorePreset("biplot")}
                          className={cn(
                            "rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors",
                            exploreMode === "pca" && exploreShowBiplot
                              ? "border-[var(--ws-color-indigo)] bg-[var(--ws-color-indigo-soft)] font-semibold text-[var(--ws-color-indigo)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {exploreMode === "pca" && exploreShowBiplot ? "✓ " : ""}
                          叠加6维载荷箭头(Biplot)
                        </button>
                        <button
                          type="button"
                          aria-pressed={exploreExcludeOutliers}
                          onClick={() => applyExplorePreset("clean")}
                          className={cn(
                            "rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors",
                            exploreExcludeOutliers
                              ? "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] font-semibold text-[var(--ws-color-warning)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {exploreExcludeOutliers ? "✓ " : ""}
                          剔除3名异常问卷生
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          2D 保留总方差
                        </div>
                        <div className="mt-0.5 text-base font-bold text-[var(--ws-color-primary)]">
                          {(exploreMode === "raw2d"
                            ? exploreResult.rawFirst2RetainedPct
                            : exploreResult.pc2RetainedPct
                          ).toFixed(1)}
                          %
                        </div>
                        {exploreMode === "pca" && exploreExcludeOutliers && (
                          <div className="mt-0.5 font-sans text-xs font-medium text-[var(--ws-color-warning)]">
                            清洗前 {exploreScaleBomb && !exploreStd ? "99.9%" : "65.5%"} →{" "}
                            {exploreResult.pc2RetainedPct.toFixed(1)}% (
                            {exploreScaleBomb && !exploreStd
                              ? "+0.0%"
                              : `+${(exploreResult.pc2RetainedPct - 65.5).toFixed(1)}%`}
                            )
                          </div>
                        )}
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          6 项运动平均还原 R²
                        </div>
                        <div className="mt-0.5 text-base font-bold text-[var(--ws-color-indigo)]">
                          {(exploreMode === "raw2d"
                            ? 33.3
                            : exploreResult.balancedFeatureCoverage2DPct
                          ).toFixed(1)}
                          %
                        </div>
                        {exploreMode === "pca" && exploreScaleBomb && (
                          <div className="mt-0.5 font-sans text-xs font-medium text-[var(--ws-color-primary)]">
                            {exploreStd
                              ? `从未标准 ${classBombRaw.balancedFeatureCoverage2DPct.toFixed(1)}% → ${exploreResult.balancedFeatureCoverage2DPct.toFixed(1)}%`
                              : "PC1 被分钟数独占，其余维度失真"}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                      {exploreMode === "raw2d" ? (
                        <span>
                          对比 <strong>PCA 2D（{classStdAll.pc2RetainedPct.toFixed(1)}%）</strong>，硬选前 2 维仅保留 <strong>{exploreResult.rawFirst2RetainedPct.toFixed(1)}%</strong>，耐力与技巧同学大量重叠。
                        </span>
                      ) : exploreScaleBomb && !exploreStd ? (
                        <span className="font-medium text-[var(--ws-color-error-dark)]">
                          PC1 表面占比 {(exploreResult.model.explainedVarianceRatio[0] * 100).toFixed(1)}%，但 6 项运动均衡还原 R² 明显偏低；切换「Z-Score标准化修复」对比前后变化。
                        </span>
                      ) : exploreScaleBomb && exploreStd ? (
                        <span className="font-medium text-[var(--ws-color-success)]">
                          Z-Score 标准化后，即使日常活动乘以 60，2D 保留率仍恢复为{" "}
                          {exploreResult.pc2RetainedPct.toFixed(1)}%
                          {exploreExcludeOutliers
                            ? "（已剔除 3 名异常生）"
                            : "（可叠加「剔除3名异常问卷生」观察变化）"}
                          。
                        </span>
                      ) : (
                        <span>
                          观察星图中的 3 个红圈异常生：<strong>08号</strong>（标球类却落在耐力区）、<strong>16号</strong>（标力量却落在球类区）、<strong>24号</strong>（全选 7 偏离主群）。可切换「剔除3名异常问卷生」对比保留率。
                        </span>
                      )}
                    </div>
                  </div>

                  <label className="block space-y-1.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
                    <span className="font-semibold text-[var(--ws-color-text)]">
                      小组发现与猜想记录：
                    </span>
                    <textarea
                      rows={2}
                      value={persisted.exploreGuess}
                      onChange={(e) =>
                        setPersisted((prev) => ({ ...prev, exploreGuess: e.target.value }))
                      }
                      placeholder="记录你们对比「硬选前2维 vs PCA星图」「×60翻车 vs Z-Score修复」「Biplot箭头与异常生」的发现……"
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
                  4 页互动图解：能量守恒 → 相关性与幂迭代 → 碎石图重建 → 标准化与失效反例
                </h2>
              </header>

              <div className="grid gap-2 sm:grid-cols-4">
                {[
                  "1. 中心化与方差-误差守恒",
                  "2. 相关性热力图与幂迭代",
                  "3. 碎石图与 k 维重建损失",
                  "4. Z-Score · Biplot · 同心圆",
                ].map((label, idx) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setTheoryTab(idx as 0 | 1 | 2 | 3)}
                    className={cn(
                      "rounded-lg border px-3 py-2.5 text-left text-xs font-medium",
                      theoryTab === idx
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Tab 0: 中心化与方差-误差能量守恒 */}
              {theoryTab === 0 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="lg:col-span-7">
                    <CameraProjection2DSvg
                      projection={theoryProjection}
                      xLabel={introData.xLabel}
                      yLabel={introData.yLabel}
                      showOptimalAxis
                      showDropLines
                      showCenteredOrigin={showCenteredOrigin}
                      title="中心化后绕原点旋转投影：勾股定理保证总能量守恒"
                    />
                  </div>
                  <div className="space-y-4 lg:col-span-5">
                    <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] p-3.5 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                      <strong>第一步均值中心化：</strong>把坐标原点搬到点群重心 μ。对每个点而言，到原点的距离平方 <code>r²</code> 恒等于<strong>投影距离平方 t² + 垂线误差平方 d⊥²</strong>。因此无论怎么转动角度，总方差永远不变！
                    </p>

                    <div className="space-y-2 rounded-lg border border-[var(--ws-color-border-secondary)] p-3.5 font-mono text-xs tabular-nums">
                      <div className="font-sans font-semibold text-[var(--ws-color-text)]">
                        实时勾股能量守恒等式：
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="rounded bg-[var(--ws-color-primary-soft)] px-2 py-1 font-bold text-[var(--ws-color-primary)]">
                          投影方差 {theoryProjection.projectedVar.toFixed(1)}
                        </span>
                        <span>+</span>
                        <span className="rounded bg-[var(--ws-color-error-soft)] px-2 py-1 font-bold text-[var(--ws-color-error)]">
                          垂线误差 {theoryProjection.orthoError.toFixed(1)}
                        </span>
                        <span>=</span>
                        <span className="rounded bg-[var(--ws-color-surface-2)] px-2 py-1 font-bold text-[var(--ws-color-text)]">
                          总方差 {theoryProjection.totalVar.toFixed(1)}
                        </span>
                      </div>
                      <div className="font-sans text-xs text-[var(--ws-color-text-tertiary)]">
                        由能量守恒可知：最大化投影方差与最小化垂线误差等价。
                      </div>
                    </div>

                    <label className="block space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span>旋转主轴角度 θ</span>
                        <span className="font-mono font-bold tabular-nums">{theoryTheta}°</span>
                      </div>
                      <input
                        type="range"
                        aria-label="理论页投影角度滑块"
                        min="0"
                        max="180"
                        step="1"
                        value={theoryTheta}
                        onChange={(e) => setTheoryTheta(Number(e.target.value))}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                    </label>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleStepTheoryOptimize}
                        className="h-9 flex-1 gap-1.5 text-xs"
                      >
                        <Compass className="h-3.5 w-3.5" />
                        <span>单步旋转寻优 (+5°)</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setTheoryTheta(Math.round(theoryProjection.optimalThetaDeg))}
                        className="h-9 text-xs"
                      >
                        跳至最优 PC1
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setShowCenteredOrigin((v) => !v)}
                        className="h-9 text-xs"
                      >
                        {showCenteredOrigin ? "显示原始坐标" : "显示中心化坐标"}
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 1: 6x6 相关性热力图与幂迭代 */}
              {theoryTab === 1 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="lg:col-span-7">
                    <ScreeCovarianceSvg
                      model={classStdAll.model}
                      selectedK={2}
                      layout="heatmap-only"
                    />
                  </div>
                  <div className="space-y-4 lg:col-span-5">
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3.5 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                      <strong>为什么 6 维能顺利压缩？</strong> 看热力图：<code>球类对抗 × 团队配合 (r=0.93)</code> 与 <code>耐力 × 日常活动 (r=0.81)</code> 高度同步变化！用相关矩阵反复乘以探测向量（<strong>幂迭代</strong>），向量会自动被拉向方差最大的第一主成分 <strong>PC1</strong>。
                    </div>

                    <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] p-3.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[var(--ws-color-text)]">
                          幂迭代找 PC1：v ← Σv / ||Σv||
                        </span>
                        <span className="font-mono font-bold tabular-nums text-[var(--ws-color-primary)]">
                          Step {currentPowerStep?.step ?? 0} / {classStdAll.powerIterationSteps.length - 1}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setPowerPlaying(false);
                            setPowerStepIdx((prev) =>
                              Math.min(classStdAll.powerIterationSteps.length - 1, prev + 1),
                            );
                          }}
                          className="h-8 gap-1 text-xs"
                        >
                          <StepForward className="h-3.5 w-3.5" />
                          <span>单步迭代</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (powerStepIdx >= classStdAll.powerIterationSteps.length - 1) {
                              setPowerStepIdx(0);
                            }
                            setPowerPlaying((v) => !v);
                          }}
                          className="h-8 gap-1 text-xs"
                        >
                          {powerPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                          <span>{powerPlaying ? "暂停动画" : "自动收敛演示"}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setPowerPlaying(false);
                            setPowerStepIdx(0);
                          }}
                          className="h-8 gap-1 text-xs"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>重置</span>
                        </Button>
                      </div>

                      <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
                        <div className="rounded bg-[var(--ws-color-surface-2)] p-2">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                            当前方向捕获方差
                          </div>
                          <div className="mt-0.5 font-bold text-[var(--ws-color-primary)]">
                            {(currentPowerStep?.explainedPct ?? 0).toFixed(1)}%
                          </div>
                        </div>
                        <div className="rounded bg-[var(--ws-color-surface-2)] p-2">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                            与真 PC1 夹角余弦
                          </div>
                          <div className="mt-0.5 font-bold text-[var(--ws-color-indigo)]">
                            {(currentPowerStep?.cosineSimilarityToPc1 ?? 0).toFixed(4)}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        {PCA_CLASS_DIM_NAMES.map((dimName, j) => {
                          const w = currentPowerStep?.vector[j] ?? 0;
                          const pct = Math.min(100, Math.abs(w) * 100);
                          return (
                            <div key={dimName} className="space-y-0.5 text-xs">
                              <div className="flex justify-between font-mono tabular-nums">
                                <span className="font-sans text-[var(--ws-color-text-secondary)]">
                                  {dimName}
                                </span>
                                <span>{w >= 0 ? `+${w.toFixed(3)}` : w.toFixed(3)}</span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--ws-color-surface-2)]">
                                <div
                                  className={cn(
                                    "h-full transition-all",
                                    w >= 0
                                      ? "bg-[var(--ws-color-primary)]"
                                      : "bg-[var(--ws-color-error)]",
                                  )}
                                  style={{ width: `${pct.toFixed(1)}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 2: 碎石图与 k=1..6 重建损失 */}
              {theoryTab === 2 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-4 lg:col-span-7">
                    <ScreeCovarianceSvg
                      model={screeResult.model}
                      selectedK={screeK}
                      onSelectK={setScreeK}
                      layout="scree-only"
                    />
                    <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums sm:grid-cols-6">
                      {screeResult.model.reconstructionCurve.map((pt) => (
                        <button
                          key={pt.k}
                          type="button"
                          onClick={() => setScreeK(pt.k)}
                          className={cn(
                            "rounded-lg border p-2 text-left transition-colors",
                            screeK === pt.k
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
                          )}
                        >
                          <div className="font-bold text-[var(--ws-color-text)]">k = {pt.k}</div>
                          <div className="text-[var(--ws-color-primary)]">
                            留 {pt.retainedPct.toFixed(1)}%
                          </div>
                          <div className="text-[var(--ws-color-error)]">
                            丢 {pt.lossPct.toFixed(1)}%
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-4 lg:col-span-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs">
                      <span className="text-[var(--ws-color-text-secondary)]">
                        样本范围：{screeExcludeOutliers ? "清洗后 29 人（k=3 达 94.8%）" : "全班 32 人（k=3 达 86.2%）"}
                      </span>
                      <button
                        type="button"
                        onClick={() => setScreeExcludeOutliers((v) => !v)}
                        className={cn(
                          "rounded border px-2.5 py-1 font-medium",
                          screeExcludeOutliers
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {screeExcludeOutliers ? "恢复含异常生" : "剔除 3 名异常生"}
                      </button>
                    </div>

                    <div className="space-y-2.5 rounded-lg border border-[var(--ws-color-border-secondary)] p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--ws-color-text)]">
                          点选同学对比「原始 6 维 vs 前 {screeK} 维重建」：
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {["S01", "S09", "S17", "S25", "S24"]
                            .filter((id) => screeResult.students.some((s) => s.id === id))
                            .map((id) => (
                              <button
                                key={id}
                                type="button"
                                onClick={() => setPreviewStudentId(id)}
                                className={cn(
                                  "rounded border px-2 py-0.5 font-mono text-xs",
                                  previewStudentRec.student?.id === id
                                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                    : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                                )}
                              >
                                {id}
                              </button>
                            ))}
                        </div>
                      </div>

                      {previewStudentRec.student && (
                        <div className="space-y-1.5">
                          <div className="text-[var(--ws-color-text-secondary)]">
                            当前查看：<strong>{previewStudentRec.student.name}</strong>（
                            {previewStudentRec.student.label}）· 当前 MSE ={" "}
                            <span className="font-mono font-semibold text-[var(--ws-color-primary)]">
                              {screeRecon.mseZ.toFixed(3)}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5 font-mono text-xs tabular-nums">
                            {PCA_CLASS_DIM_NAMES.map((dim, j) => {
                              const orig = previewStudentRec.student.transformedFeatures[j] ?? 0;
                              const rec = previewStudentRec.reconstructed[j] ?? 0;
                              return (
                                <div
                                  key={dim}
                                  className="flex items-center justify-between rounded bg-[var(--ws-color-surface-2)] px-2.5 py-1.5"
                                >
                                  <span className="font-sans text-[var(--ws-color-text-secondary)]">
                                    {dim}
                                  </span>
                                  <span>
                                    {orig} →{" "}
                                    <strong className="text-[var(--ws-color-primary)]">
                                      {rec.toFixed(1)}
                                    </strong>
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 3: Z-Score · Biplot · 同心圆非线性反例 */}
              {theoryTab === 3 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-4 lg:col-span-6">
                    <div className="space-y-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4 text-xs">
                      <div className="font-semibold text-[var(--ws-color-text)]">
                        1. 为什么做 PCA 前必须警惕量纲（Z-Score 标准化）？
                      </div>
                      <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
                        把「日常活动」从天/周换成分钟/周（×{PCA_SCALE_BOMB_FACTOR}），它的原始方差瞬间放大 <strong>3600 倍</strong>！PCA 会误以为只有分钟数波动剧烈。
                      </p>
                      <div className="grid grid-cols-2 gap-2 pt-1 font-mono tabular-nums">
                        <div className="rounded border border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] p-2.5">
                          <div className="font-sans font-semibold text-[var(--ws-color-error-dark)]">
                            未标准化（×60）
                          </div>
                          <div className="mt-1 text-base font-bold">
                            PC1 虚占 {(classBombRaw.model.explainedVarianceRatio[0] * 100).toFixed(1)}%
                          </div>
                          <div className="font-sans text-[var(--ws-color-text-secondary)]">
                            球类特征 R² 跌成 0.0%
                          </div>
                        </div>
                        <div className="rounded border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] p-2.5">
                          <div className="font-sans font-semibold text-[var(--ws-color-success)]">
                            Z-Score 标准化后
                          </div>
                          <div className="mt-1 text-base font-bold">
                            2D 稳健 {(classBombStd.pc2RetainedPct).toFixed(1)}%
                          </div>
                          <div className="font-sans text-[var(--ws-color-text-secondary)]">
                            与未乘 60 前完全一致！
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2 rounded-lg border border-[var(--ws-color-border-secondary)] p-4 text-xs">
                      <div className="font-semibold text-[var(--ws-color-text)]">
                        2. Biplot 载荷箭头的物理含义
                      </div>
                      <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
                        双标图（Biplot）里每支红色箭头代表一个原始特征在 PC1/PC2 上的权重：
                      </p>
                      <ul className="m-0 list-disc space-y-1 pl-4 text-[var(--ws-color-text-secondary)]">
                        <li>
                          <strong>箭头方向</strong>：指向该运动得分最高的班级区域（如「球类+团队配合」指向球类达人区）。
                        </li>
                        <li>
                          <strong>箭头夹角</strong>：夹角越小越正相关（0.93），夹角接近 90° 代表几乎无关，反向 180° 代表负相关。
                        </li>
                        <li>
                          <strong>箭头长度</strong>：代表该特征在 2D 主平面内被保留的程度。
                        </li>
                      </ul>
                    </div>
                  </div>

                  <div className="space-y-3 lg:col-span-6">
                    <NonlinearRingsPcaSvg points={ringsData.points} thetaDeg={ringsTheta} />
                    <label className="block space-y-1 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs">
                      <div className="flex justify-between">
                        <span>尝试转动同心圆的 1D 直线投影角度 θ</span>
                        <span className="font-mono font-bold tabular-nums">{ringsTheta}°</span>
                      </div>
                      <input
                        type="range"
                        aria-label="同心圆非线性反例角度滑块"
                        min="0"
                        max="180"
                        step="1"
                        value={ringsTheta}
                        onChange={(e) => setRingsTheta(Number(e.target.value))}
                        className="w-full accent-[var(--ws-color-error)]"
                      />
                    </label>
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
                    双关卡挑战 · PCA 对照实验台 · Python 接管
                  </h2>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    { key: "game" as const, icon: Gamepad2, label: "闯关挑战双关卡" },
                    { key: "lab" as const, icon: FlaskConical, label: "PCA 对照实验台" },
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
                      关卡 1 · 最佳拍照大师（保留 ≥ 92%） {persisted.bestAngleWon ? "✓" : ""}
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
                      关卡 2 · 量纲排雷与精简压缩（k≤3 保留 ≥ 85%）{" "}
                      {persisted.scaleCompressWon ? "✓" : ""}
                    </button>
                  </div>

                  {gameLevel === 1 ? (
                    <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                      <div className="lg:col-span-7">
                        <CameraProjection2DSvg
                          projection={g1Projection}
                          xLabel={introData.xLabel}
                          yLabel={introData.yLabel}
                          showOptimalAxis={false}
                          showDropLines
                          title="关卡 1：从重影最差视角出发，把角度调至信息保留率 ≥ 92%"
                        />
                      </div>
                      <div className="space-y-4 lg:col-span-5">
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                          <strong>通关条件：</strong>当前起点处于高损失视角，拖动拍照视角 <strong>θ</strong>，使<strong>保留方差 ≥ 92%</strong>。
                        </div>

                        <div className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                              信息保留率
                            </div>
                            <div
                              className={cn(
                                "mt-1 text-lg font-bold",
                                g1Projection.retainedPct >= 92
                                  ? "text-[var(--ws-color-success)]"
                                  : "text-[var(--ws-color-error)]",
                              )}
                            >
                              {g1Projection.retainedPct.toFixed(1)}%
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                              红垂线误差率
                            </div>
                            <div className="mt-1 text-lg font-bold text-[var(--ws-color-text)]">
                              {g1Projection.errorPct.toFixed(1)}%
                            </div>
                          </div>
                        </div>

                        <label className="block space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span>拍照视角 θ</span>
                            <span className="font-mono font-bold tabular-nums">{g1Theta}°</span>
                          </div>
                          <input
                            type="range"
                            aria-label="关卡 1 拍照角度滑块"
                            min="0"
                            max="180"
                            step="1"
                            value={g1Theta}
                            onChange={(e) => setG1Theta(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </label>

                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setG1Theta(Math.round(introData.optimalThetaDeg))}
                            className="h-9 text-xs"
                          >
                            设为参考最优角
                          </Button>
                          <Button
                            type="button"
                            onClick={handleVerifyLevel1}
                            className="h-9 flex-1 gap-1.5 text-xs"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>提交视角方案验枪</span>
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                      <div className="lg:col-span-7">
                        <ScreeCovarianceSvg
                          model={g2Result.model}
                          selectedK={g2SafeK}
                          onSelectK={setG2K}
                          layout="scree-only"
                          screeTitle="关卡 2：带 ×60 分钟污染的 6 维班级数据碎石图"
                        />
                      </div>
                      <div className="space-y-4 lg:col-span-5">
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                          <strong>通关条件：</strong>数据集混入了「日常活动 ×60 分钟」量纲偏差。消除单维绑架，并用 <strong>k ≤ 3</strong> 个主成分使<strong>累计保留方差 ≥ 85%</strong>。
                        </div>

                        <div className="flex flex-wrap gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => setG2Std((v) => !v)}
                            className={cn(
                              "rounded-md border px-3 py-1.5 font-semibold",
                              g2Std
                                ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                                : "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error-dark)]",
                            )}
                          >
                            {g2Std ? "✓ 已开启 Z-Score 标准化" : "启用 Z-Score 标准化（当前未开）"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setG2ExcludeOutliers((v) => !v)}
                            className={cn(
                              "rounded-md border px-3 py-1.5 font-medium",
                              g2ExcludeOutliers
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            {g2ExcludeOutliers ? "已剔除 3 名异常生" : "剔除 3 名异常生（可选）"}
                          </button>
                        </div>

                        <div className="space-y-1.5 text-xs">
                          <div className="flex justify-between">
                            <span>选择保留主成分数 k</span>
                            <span className="font-mono font-bold tabular-nums">k = {g2SafeK}</span>
                          </div>
                          <div className="grid grid-cols-6 gap-1.5">
                            {[1, 2, 3, 4, 5, 6].map((kVal) => (
                              <button
                                key={kVal}
                                type="button"
                                onClick={() => setG2K(kVal)}
                                className={cn(
                                  "rounded border py-1.5 font-mono text-xs font-semibold",
                                  g2SafeK === kVal
                                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                                )}
                              >
                                k={kVal}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                              累计保留方差
                            </div>
                            <div className="mt-1 text-lg font-bold text-[var(--ws-color-primary)]">
                              {g2CumPct.toFixed(1)}%
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                              6 项运动平均 R²
                            </div>
                            <div
                              className={cn(
                                "mt-1 text-lg font-bold",
                                g2Std
                                  ? "text-[var(--ws-color-success)]"
                                  : "text-[var(--ws-color-error)]",
                              )}
                            >
                              {g2AvgDimR2.toFixed(1)}%
                            </div>
                          </div>
                        </div>

                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setG2Std(true);
                              setG2K(3);
                            }}
                            className="h-9 text-xs"
                          >
                            一键 Z-Score + k=3
                          </Button>
                          <Button
                            type="button"
                            onClick={handleVerifyLevel2}
                            className="h-9 flex-1 gap-1.5 text-xs"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>提交降维方案验枪</span>
                          </Button>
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
                    {labResult.is6d && labResult.classResult ? (
                      <>
                        <ClassStarMapBiplotSvg
                          result={labResult.classResult}
                          mode="pca"
                          showBiplot
                          title="PCA 对照实验台 · 2D 星图与载荷实时预览"
                        />
                        <ScreeCovarianceSvg
                          model={labResult.model}
                          selectedK={labSafeK}
                          onSelectK={setLabK}
                          layout="scree-only"
                        />
                      </>
                    ) : labDataset === "intro2d" ? (
                      <CameraProjection2DSvg
                        projection={projectAtAngle(introData.points, introData.optimalThetaDeg)}
                        xLabel={introData.xLabel}
                        yLabel={introData.yLabel}
                        showOptimalAxis
                        title="2D 高相关数据 PC1 投影对照"
                      />
                    ) : (
                      <NonlinearRingsPcaSvg points={ringsData.points} thetaDeg={0} />
                    )}
                  </div>

                  <div className="space-y-4 lg:col-span-5">
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                        选择实验数据集：
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(Object.keys(LAB_DATASET_META) as PcaLabDatasetKey[]).map((key) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setLabDataset(key);
                              setLabK(LAB_DATASET_META[key].is6d ? 2 : 1);
                            }}
                            className={cn(
                              "rounded-md border px-2.5 py-2 text-left text-xs font-medium",
                              labDataset === key
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            {LAB_DATASET_META[key].label}
                          </button>
                        ))}
                      </div>
                      <p className="m-0 rounded bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs text-[var(--ws-color-text-secondary)]">
                        {LAB_DATASET_META[labDataset].desc}
                      </p>
                    </div>

                    <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] p-3.5 text-xs">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setLabStd((v) => !v)}
                          className={cn(
                            "rounded border px-2.5 py-1 font-medium",
                            labStd
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          Z-Score 标准化：{labStd ? "开启" : "关闭"}
                        </button>
                        {labResult.is6d && (
                          <button
                            type="button"
                            onClick={() => setLabExcludeOutliers((v) => !v)}
                            className={cn(
                              "rounded border px-2.5 py-1 font-medium",
                              labExcludeOutliers
                                ? "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            异常生：{labExcludeOutliers ? "已剔除 (29人)" : "全部保留 (32人)"}
                          </button>
                        )}
                      </div>

                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>保留主成分数 k</span>
                          <span className="font-mono font-bold tabular-nums">
                            k = {labSafeK} / {labResult.model.nDims}
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label="对照实验台保留主成分数滑块"
                          min="1"
                          max={Math.max(1, labResult.model.nDims)}
                          step="1"
                          value={labSafeK}
                          onChange={(e) => setLabK(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">保留率</div>
                        <div className="mt-1 text-base font-bold text-[var(--ws-color-primary)]">
                          {(labCurvePt?.retainedPct ?? 0).toFixed(1)}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">丢失率</div>
                        <div className="mt-1 text-base font-bold text-[var(--ws-color-error)]">
                          {(labCurvePt?.lossPct ?? 0).toFixed(1)}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">重建 MSE</div>
                        <div className="mt-1 text-base font-bold">
                          {(labCurvePt?.reconstructionMse ?? 0).toFixed(2)}
                        </div>
                      </div>
                    </div>

                    <Button type="button" onClick={handleLogLab} className="h-9 w-full gap-1.5 text-xs">
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      <span>记入 PCA 对照台账</span>
                    </Button>

                    {persisted.labLogs.length > 0 && (
                      <div className="space-y-2 border-t border-[var(--ws-color-border-secondary)] pt-3">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span>PCA 对照台账（{persisted.labLogs.length}）</span>
                          <button
                            type="button"
                            onClick={() =>
                              setPersisted((prev) => ({
                                ...prev,
                                labLogs: [],
                                bestLabRetained: undefined,
                                bestLabSummary: undefined,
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
                                留 {log.retainedPct}%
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
                  emptyHint="切换标准化开关、异常生清洗或调整主成分数 k 后再记入 1 组实验，即可自动对比两组实验的 Δ 变化。"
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
                      已自动注入 32 名同学 6 维矩阵 <code className="font-mono">CLASS_6D</code> 与维度名{" "}
                      <code className="font-mono">CLASS_6D_DIMS</code>，手写纯 Python 跑通相关性、幂迭代与量纲实验！
                    </span>
                  }
                  buildSandboxScript={buildSandboxScript}
                  runChallengeLabel="运行并验证我的 PCA 代码"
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
              courseBadge="机器学习 · 第 8 课"
              lessonTitle="PCA 主成分降维：最佳拍照角度：6 维班级数据画进 2D"
              cards={reportCards}
              sectionLabels={[
                "最佳拍照角度与能量守恒：为什么拉大影子等于压低损失？",
                "6 维班级数据降维：硬选 2 维、量纲炸弹与异常生的影响",
                "PCA 的适用边界与我们的算法收获",
              ]}
              sectionPlaceholders={[
                "记录你们拖动角度 θ 时，保留方差与红色垂线误差的反向变化规律……",
                "对比硬选前 2 维 vs PCA 2D 星图、×60 分钟炸弹与 Z-Score 标准化、异常生剔除前后的保留率变化……",
                "写下对同心圆非线性反例、Biplot 载荷箭头或机器学习数据压缩的思考……",
              ]}
              draft={persisted.reportDraft}
              onChangeDraft={(next) => setPersisted((prev) => ({ ...prev, reportDraft: next }))}
              onGenerateAutoDraft={generateAutoDraft}
              quizQuestions={PCA_QUIZ_QUESTIONS}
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
