import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
  Code2,
  Crosshair,
  FlaskConical,
  Gamepad2,
  Palette,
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
  CampusPhotoQuantSvg,
  ClusterScatterSvg,
  ElbowCurveSvg,
  InitStabilityChartSvg,
  KDistanceElbowSvg,
  KMeansPlusPlusBubbleSvg,
  RgbColorCloud3DSvg,
  SilhouetteKnifePlotSvg,
  SseConvergenceCurveSvg,
} from "./ClusteringCanvas";
import {
  buildCampusPhoto,
  buildClusterDataset,
  CLUSTER_PRESET_META,
  CLUSTERING_QUIZ_QUESTIONS,
  computeElbowSweep,
  computeKDistanceCurve,
  computeKMeansPlusPlusSteps,
  computeRgbCompressionStats,
  computeSilhouetteProfile,
  createExtremeOutlier,
  PHOTO_SCENE_META,
  quantizeCampusPhoto,
  quantizePhotoWithInitialSeeds,
  runDbscan,
  runDbscanTrace,
  runInitStabilityBenchmark,
  runKMeansTrace,
  type ClusterAlgoMode,
  type ClusterLabLog,
  type ClusterPoint,
  type ClusterPresetKey,
  type KMeansInitMode,
  type PhotoSceneKey,
} from "./clusteringEngine";
import { readStorageJson, writeStorageJson } from "@/utils/safeStorage";

interface ClusteringLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

const STORAGE_KEY = "wangsh_ml_clustering_classroom_v1";

const CLUSTERING_CORE_QUESTION =
  "在没有任何类别标签的情况下，K-Means 和 DBSCAN 分别按什么规则把数据聚成群？遇到环形或变密度分布时谁会失效？";

interface PersistedClusteringState {
  pkPlayed: boolean;
  pkChoice: string;
  pkWon: boolean;
  exploreGuess: string;
  paletteWon: boolean;
  moonsWon: boolean;
  bestAri?: number;
  bestSummary?: string;
  labLogs: ClusterLabLog[];
  passedPythonLevels: number[];
  quizAnswers: Record<string, string>;
  reportDraft: ClassroomReportDraft;
}

const DEFAULT_PERSISTED: PersistedClusteringState = {
  pkPlayed: false,
  pkChoice: "",
  pkWon: false,
  exploreGuess: "",
  paletteWon: false,
  moonsWon: false,
  labLogs: [],
  passedPythonLevels: [],
  quizAnswers: {},
  reportDraft: {
    groupName: "第 1 探究小组",
    members: "",
    section1: "",
    section2: "",
    section3: "",
  },
};

function loadPersisted(): PersistedClusteringState {
  const parsed = readStorageJson<Partial<PersistedClusteringState> | null>(STORAGE_KEY, null);
  if (!parsed || typeof parsed !== "object") return DEFAULT_PERSISTED;
  return {
    ...DEFAULT_PERSISTED,
    ...parsed,
    reportDraft: {
      ...DEFAULT_PERSISTED.reportDraft,
      ...(parsed.reportDraft ?? {}),
    },
    labLogs: Array.isArray(parsed.labLogs) ? parsed.labLogs : [],
    passedPythonLevels: Array.isArray(parsed.passedPythonLevels)
      ? parsed.passedPythonLevels
      : [],
    quizAnswers: parsed.quizAnswers ?? {},
  };
}

const PY_LEVELS: PythonChallengeLevel[] = [
  {
    level: 1,
    title: "像素 RGB 归队：找最近主题色卡",
    goal: "补全 nearest_color(pixel, palette)，在三维 RGB 空间按欧氏距离平方和为像素匹配最近主题色下标",
    targetHint:
      "思路：把像素与候选主题色 c 当作三维 (R, G, B) 坐标点，分别求出三个通道的差值再各自平方相加，即可比较色差远近（比较大小时无需开方）。",
    blankCode: `def nearest_color(pixel, palette):
    best_idx = 0
    best_dist = float("inf")
    for idx, c in enumerate(palette):
        dist = ___
        if dist < best_dist:
            best_dist = dist
            best_idx = idx
    return best_idx`,
    solutionCode: `def nearest_color(pixel, palette):
    best_idx = 0
    best_dist = float("inf")
    for idx, c in enumerate(palette):
        dist = (pixel[0] - c[0]) ** 2 + (pixel[1] - c[1]) ** 2 + (pixel[2] - c[2]) ** 2
        if dist < best_dist:
            best_dist = dist
            best_idx = idx
    return best_idx`,
    buildHarness: (userCode: string) => `${userCode}

palette = [[78, 162, 232], [242, 188, 38], [54, 152, 88]]
samples = [([240, 180, 42], 1), ([82, 165, 228], 0), ([50, 149, 90], 2)]
sse = 0
for px, expected in samples:
    got = nearest_color(px, palette)
    assert got == expected, f"像素 {px} 期待归入 #{expected}，实际 #{got}"
    c = palette[got]
    sse += (px[0] - c[0])**2 + (px[1] - c[1])**2 + (px[2] - c[2])**2
print(f"通过！三类校园像素全部精准归队，测试色差 SSE={sse}！")
print("__PASS_LEVEL__")`,
  },
  {
    level: 2,
    title: "K-Means 移心更新与计算误差 SSE",
    goal: "补全 update_and_sse(points, assignments, k)，计算每簇质心均值坐标，并累计移心后的总误差平方和 SSE",
    targetHint:
      "思路：新质心 (cx, cy) 是当前簇成员横纵坐标各自的算术平均；随后遍历成员，累加每个点到新质心的二维距离平方即得该簇的 SSE。",
    blankCode: `def update_and_sse(points, assignments, k):
    new_centers = []
    sse = 0.0
    for g in range(k):
        members = [points[i] for i in range(len(points)) if assignments[i] == g]
        if not members:
            new_centers.append([0.0, 0.0])
        else:
            cx = ___
            cy = ___
            new_centers.append([round(cx, 3), round(cy, 3)])
            sse += sum(___ for p in members)
    return new_centers, round(sse, 4)`,
    solutionCode: `def update_and_sse(points, assignments, k):
    new_centers = []
    sse = 0.0
    for g in range(k):
        members = [points[i] for i in range(len(points)) if assignments[i] == g]
        if not members:
            new_centers.append([0.0, 0.0])
        else:
            cx = sum(p[0] for p in members) / len(members)
            cy = sum(p[1] for p in members) / len(members)
            new_centers.append([round(cx, 3), round(cy, 3)])
            sse += sum((p[0] - cx) ** 2 + (p[1] - cy) ** 2 for p in members)
    return new_centers, round(sse, 4)`,
    buildHarness: (userCode: string) => `${userCode}

pts = [[-0.6, 0.6], [-0.4, 0.4], [0.5, -0.5], [0.7, -0.3]]
assigns = [0, 0, 1, 1]
centers, sse = update_and_sse(pts, assigns, 2)
assert centers == [[-0.5, 0.5], [0.6, -0.4]], f"期待质心 [[-0.5, 0.5], [0.6, -0.4]]，实际 {centers}"
assert abs(sse - 0.08) < 1e-4, f"期待 SSE=0.08，实际 {sse}"
print("通过！质心均值更新精确为：", centers, "且移心后 SSE =", sse)
print("__PASS_LEVEL__")`,
  },
  {
    level: 3,
    title: "DBSCAN 核心点雷达判定",
    goal: "补全 count_core_points(points, eps, min_pts)，统计 ε 半径内（含自身）邻居不少于 min_pts 的核心点数量",
    targetHint:
      "思路：填空处需要算出点 p 与候选点 q 之间的二维欧氏距离（可用 math.hypot 或横纵坐标差平方和开方），再与半径 eps 比较是否落入邻域内。",
    blankCode: `import math

def count_core_points(points, eps, min_pts):
    core_count = 0
    for p in points:
        neighbors = sum(
            1 for q in points if ___ <= eps
        )
        if neighbors >= min_pts:
            core_count += 1
    return core_count`,
    solutionCode: `import math

def count_core_points(points, eps, min_pts):
    core_count = 0
    for p in points:
        neighbors = sum(
            1 for q in points if math.hypot(p[0] - q[0], p[1] - q[1]) <= eps
        )
        if neighbors >= min_pts:
            core_count += 1
    return core_count`,
    buildHarness: (userCode: string) => `${userCode}

sample = [[0.0, 0.0], [0.1, 0.0], [0.0, 0.1], [0.1, 0.1], [0.9, 0.9]]
res = count_core_points(sample, 0.2, 4)
assert res == 4, f"前4个紧密点互为核心点，右上角点为噪点，期待 4，实际 {res}"
sparse_res = count_core_points(sample, 0.05, 4)
assert sparse_res == 0, f"当 eps=0.05 过小时，没有点满足 MinPts=4，实际 {sparse_res}"
print("通过！4 个高密核心点与 1 个离群噪点识别无误！")
print("__PASS_LEVEL__")`,
  },
];

const SANDBOX_TEMPLATES: PythonSandboxTemplate[] = [
  {
    id: "sb-photo-palette",
    label: "校园照 RGB 提 5 色色卡",
    code: `import random

# 系统已自动注入当前风景照采样像素 PHOTO_PIXELS (R, G, B)、CLUSTER_POINTS 与 VARIED_DENSITY_POINTS
random.seed(7)
K = 5
centers = [list(p) for p in random.sample(PHOTO_PIXELS, K)]
for step in range(8):
    groups = [[] for _ in range(K)]
    for p in PHOTO_PIXELS:
        best = min(range(K), key=lambda k: (p[0]-centers[k][0])**2 + (p[1]-centers[k][1])**2 + (p[2]-centers[k][2])**2)
        groups[best].append(p)
    for k in range(K):
        if groups[k]:
            centers[k] = [round(sum(x[i] for x in groups[k]) / len(groups[k])) for i in range(3)]
    print(f"第 {step+1} 轮簇大小: {[len(g) for g in groups]}")
print("提取的 5 色 RGB:", centers)`,
  },
  {
    id: "sb-kmeans-pp",
    label: "K-Means++ D² 远距选种实验",
    code: `import random

rng = random.Random(42)
pts = CLUSTER_POINTS
K = 4
seeds = [pts[0]]
for c in range(1, K):
    d2 = [min((p[0]-s[0])**2 + (p[1]-s[1])**2 for s in seeds) for p in pts]
    total = sum(d2)
    target = rng.random() * total
    acc = 0.0
    for idx, w in enumerate(d2):
        acc += w
        if acc >= target:
            seeds.append(pts[idx])
            print(f"第 {c+1} 颗种子选中 {pts[idx]}，选种概率 {w/total*100:.1f}%")
            break
print("K-Means++ 分散初始种子:", seeds)`,
  },
  {
    id: "sb-kmeans-trace",
    label: "自写 K-Means 迭代追踪 SSE",
    code: `K = 4
centers = [list(CLUSTER_POINTS[i]) for i in range(K)]
for step in range(1, 9):
    groups = [[] for _ in range(K)]
    sse = 0.0
    for x, y in CLUSTER_POINTS:
        dists = [(x - cx) ** 2 + (y - cy) ** 2 for cx, cy in centers]
        best = dists.index(min(dists))
        sse += dists[best]
        groups[best].append((x, y))
    for k in range(K):
        if groups[k]:
            centers[k] = [
                round(sum(p[0] for p in groups[k]) / len(groups[k]), 3),
                round(sum(p[1] for p in groups[k]) / len(groups[k]), 3),
            ]
    print(f"Round {step} | SSE = {sse:.3f} | centers = {centers}")`,
  },
  {
    id: "sb-dbscan",
    label: "自写 DBSCAN 扫描核心与噪点",
    code: `import math

for name, pts in [("当前工作台", CLUSTER_POINTS), ("高低双密度陷阱", VARIED_DENSITY_POINTS)]:
    eps = 0.26
    min_pts = 4
    cores = []
    noise = []
    for i, (x1, y1) in enumerate(pts):
        nb = [j for j, (x2, y2) in enumerate(pts) if math.hypot(x1 - x2, y1 - y2) <= eps]
        if len(nb) >= min_pts:
            cores.append(i)
        elif all(len([k for k, (x3, y3) in enumerate(pts) if math.hypot(pts[j][0]-x3, pts[j][1]-y3) <= eps]) < min_pts for j in nb):
            noise.append(i)
    print(f"[{name}] 样本 {len(pts)} | 核心点 {len(cores)} | 噪点 {len(noise)}")`,
  },
];

export const ClusteringLesson: React.FC<ClusteringLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const [persisted, setPersisted] = useState<PersistedClusteringState>(() => loadPersisted());
  const logSeqRef = useRef(0);

  // Step 1 Intro: 校园风景照提色卡 + 3D RGB 云 + 手选 5 颗种子 PK
  const [introSceneKey, setIntroSceneKey] = useState<PhotoSceneKey>("ginkgo_campus");
  const [introK, setIntroK] = useState<number>(5);
  const [highlightSwatch, setHighlightSwatch] = useState<number | null>(null);
  const [seedPickMode, setSeedPickMode] = useState<boolean>(false);
  const [pickedPixelIndices, setPickedPixelIndices] = useState<number[]>([]);

  // Step 2 Explore: 动态无监督聚类工作台
  const [explorePreset, setExplorePreset] = useState<ClusterPresetKey>("four_blobs");
  const [explorePoints, setExplorePoints] = useState<ClusterPoint[]>(() =>
    buildClusterDataset("four_blobs"),
  );
  const [exploreAlgo, setExploreAlgo] = useState<ClusterAlgoMode>("kmeans");
  const [exploreK, setExploreK] = useState<number>(4);
  const [exploreInit, setExploreInit] = useState<KMeansInitMode>("kmeans_pp");
  const [exploreEps, setExploreEps] = useState<number>(0.26);
  const [exploreMinPts, setExploreMinPts] = useState<number>(4);

  // Step 3 Theory: 4 页深化互动图解
  const [theorySlide, setTheorySlide] = useState<0 | 1 | 2 | 3>(0);
  const [traceIdx, setTraceIdx] = useState<number>(0);
  const [traceAutoPlay, setTraceAutoPlay] = useState<boolean>(false);
  const [randomSeedShift, setRandomSeedShift] = useState<number>(0);
  const [kppStepIdx, setKppStepIdx] = useState<number>(1);
  const [elbowSelectedK, setElbowSelectedK] = useState<number>(4);
  const [theoryDbDataset, setTheoryDbDataset] = useState<
    "two_moons" | "noisy_rings" | "varied_density"
  >("two_moons");
  const [theoryEps, setTheoryEps] = useState<number>(0.26);
  const [theoryMinPts, setTheoryMinPts] = useState<number>(4);
  const [bfsFrameIdx, setBfsFrameIdx] = useState<number>(0);
  const [bfsAutoPlay, setBfsAutoPlay] = useState<boolean>(false);

  // Step 4 Experiment: 双关卡 + 实验室 + Python
  const [expTab, setExpTab] = useState<"game" | "lab" | "python">("game");
  const [gameLevel, setGameLevel] = useState<1 | 2>(1);
  const [g1K, setG1K] = useState<number>(2);
  const [g2Algo, setG2Algo] = useState<ClusterAlgoMode>("kmeans");
  const [g2Eps, setG2Eps] = useState<number>(0.12);
  const [g2MinPts, setG2MinPts] = useState<number>(4);

  // Lab
  const [labPreset, setLabPreset] = useState<ClusterPresetKey>("two_moons");
  const [labAlgo, setLabAlgo] = useState<ClusterAlgoMode>("kmeans");
  const [labK, setLabK] = useState<number>(2);
  const [labInit, setLabInit] = useState<KMeansInitMode>("kmeans_pp");
  const [labEps, setLabEps] = useState<number>(0.26);
  const [labMinPts, setLabMinPts] = useState<number>(4);

  useEffect(() => {
    setStep(initialStep);
  }, [initialStep]);

  useEffect(() => {
    writeStorageJson(STORAGE_KEY, persisted);
  }, [persisted]);

  const handleSelectStep = (next: LessonStepKey, subTab?: string) => {
    setTraceAutoPlay(false);
    setBfsAutoPlay(false);
    if (
      next === "experiment" &&
      (subTab === "game" || subTab === "lab" || subTab === "python")
    ) {
      setExpTab(subTab);
    }
    setStep(next);
    onChangeStepUrl?.(next);
  };

  // Base datasets & photos
  const introScene = useMemo(() => buildCampusPhoto(introSceneKey), [introSceneKey]);
  const introQuant = useMemo(
    () => quantizeCampusPhoto(introScene, introK),
    [introScene, introK],
  );
  const introCompression = useMemo(
    () => computeRgbCompressionStats(introScene.pixels.length, introK),
    [introScene.pixels.length, introK],
  );
  const manualSeedPk = useMemo(() => {
    if (pickedPixelIndices.length === 0) return null;
    const seeds = pickedPixelIndices.map((idx) => introScene.pixels[idx] ?? [128, 128, 128]);
    return quantizePhotoWithInitialSeeds(introScene, seeds);
  }, [introScene, pickedPixelIndices]);

  const ginkgoPhoto = useMemo(() => buildCampusPhoto("ginkgo_campus"), []);
  const fourBlobs = useMemo(() => buildClusterDataset("four_blobs"), []);
  const twoMoons = useMemo(() => buildClusterDataset("two_moons"), []);
  const variedDensity = useMemo(() => buildClusterDataset("varied_density"), []);

  // Step 2 Explore live solver + 干净基线对比（供离群点投毒前/后定量对比）
  const cleanExplorePoints = useMemo(
    () => explorePoints.filter((p) => !p.id.startsWith("outlier-")),
    [explorePoints],
  );
  const exploreKMeans = useMemo(
    () => runKMeansTrace(explorePoints, { K: exploreK, initMode: exploreInit }),
    [explorePoints, exploreK, exploreInit],
  );
  const cleanExploreKMeans = useMemo(
    () => runKMeansTrace(cleanExplorePoints, { K: exploreK, initMode: exploreInit }),
    [cleanExplorePoints, exploreK, exploreInit],
  );
  const exploreDbscan = useMemo(
    () => runDbscan(explorePoints, { eps: exploreEps, minPts: exploreMinPts }),
    [explorePoints, exploreEps, exploreMinPts],
  );
  const hasExtremeOutlier = useMemo(
    () => explorePoints.some((p) => p.id.startsWith("outlier-")),
    [explorePoints],
  );
  const exploreOutlierKmDiag = useMemo(() => {
    const counts = new Array<number>(exploreK).fill(0);
    exploreKMeans.finalAssignments.forEach((c) => {
      if (c >= 0 && c < counts.length) counts[c] += 1;
    });
    const hijackedSingleton = counts.some((cnt) => cnt === 1);
    let maxCentroidShift = 0;
    for (const c of exploreKMeans.finalCentroids) {
      let nearest = Number.POSITIVE_INFINITY;
      for (const b of cleanExploreKMeans.finalCentroids) {
        const d = Math.hypot(c[0] - b[0], c[1] - b[1]);
        if (d < nearest) nearest = d;
      }
      if (Number.isFinite(nearest) && nearest > maxCentroidShift) {
        maxCentroidShift = nearest;
      }
    }
    return { counts, hijackedSingleton, maxCentroidShift };
  }, [
    exploreKMeans.finalAssignments,
    exploreKMeans.finalCentroids,
    cleanExploreKMeans.finalCentroids,
    exploreK,
  ]);
  const activeExplorePresetBtn = useMemo(() => {
    if (hasExtremeOutlier) return null;
    if (
      explorePreset === "four_blobs" &&
      exploreAlgo === "kmeans" &&
      exploreK === 4 &&
      exploreInit === "bad_trap"
    ) {
      return "bad_trap";
    }
    if (
      explorePreset === "four_blobs" &&
      exploreAlgo === "kmeans" &&
      exploreK === 4 &&
      exploreInit === "kmeans_pp"
    ) {
      return "kmeans_pp";
    }
    if (explorePreset === "two_moons" && exploreAlgo === "kmeans" && exploreK === 2) {
      return "moons_km";
    }
    if (
      explorePreset === "two_moons" &&
      exploreAlgo === "dbscan" &&
      Math.abs(exploreEps - 0.26) < 0.01
    ) {
      return "moons_db";
    }
    if (explorePreset === "varied_density" && exploreAlgo === "dbscan") {
      return "varied_db";
    }
    return null;
  }, [explorePreset, exploreAlgo, exploreK, exploreInit, exploreEps, hasExtremeOutlier]);

  // Step 3 Theory computations
  const slide0Trace = useMemo(
    () => runKMeansTrace(fourBlobs, { K: 4, initMode: "random", seed: 73 }),
    [fourBlobs],
  );
  const safeTraceIdx = Math.min(traceIdx, Math.max(0, slide0Trace.frames.length - 1));
  const activeTraceFrame = slide0Trace.frames[safeTraceIdx] ?? slide0Trace.frames[0];
  const nextTraceFrame = slide0Trace.frames[safeTraceIdx + 1];

  useEffect(() => {
    if (!traceAutoPlay || step !== "theory" || theorySlide !== 0) return undefined;
    const timer = window.setInterval(() => {
      setTraceIdx((prev) => {
        if (prev >= slide0Trace.frames.length - 1) {
          setTraceAutoPlay(false);
          return prev;
        }
        return prev + 1;
      });
    }, 850);
    return () => window.clearInterval(timer);
  }, [traceAutoPlay, step, theorySlide, slide0Trace.frames.length]);

  const badTrapResult = useMemo(
    () =>
      runKMeansTrace(fourBlobs, {
        K: 4,
        initMode: randomSeedShift === 0 ? "bad_trap" : "random",
        seed: 101 + randomSeedShift * 29,
      }),
    [fourBlobs, randomSeedShift],
  );
  const kmppResult = useMemo(
    () => runKMeansTrace(fourBlobs, { K: 4, initMode: "kmeans_pp" }),
    [fourBlobs],
  );
  const kppSteps = useMemo(
    () => computeKMeansPlusPlusSteps(fourBlobs, 4, 407),
    [fourBlobs],
  );
  const activeKppStep = kppSteps[Math.min(kppStepIdx, kppSteps.length - 1)] ?? kppSteps[0];
  const stabilityBenchmark = useMemo(
    () => runInitStabilityBenchmark(fourBlobs, 4, 10),
    [fourBlobs],
  );

  const elbowSweep = useMemo(() => computeElbowSweep(fourBlobs, 7), [fourBlobs]);
  const elbowModel = useMemo(
    () =>
      runKMeansTrace(fourBlobs, {
        K: elbowSelectedK,
        initMode: "kmeans_pp",
        seed: 700 + elbowSelectedK * 17,
      }),
    [fourBlobs, elbowSelectedK],
  );
  const silhouetteProfile = useMemo(
    () => computeSilhouetteProfile(fourBlobs, elbowModel.finalAssignments),
    [fourBlobs, elbowModel.finalAssignments],
  );

  const theoryDbPoints = useMemo(
    () => buildClusterDataset(theoryDbDataset),
    [theoryDbDataset],
  );
  const slide3DbTrace = useMemo(
    () => runDbscanTrace(theoryDbPoints, { eps: theoryEps, minPts: theoryMinPts }),
    [theoryDbPoints, theoryEps, theoryMinPts],
  );
  const kDistResult = useMemo(
    () => computeKDistanceCurve(theoryDbPoints, theoryMinPts),
    [theoryDbPoints, theoryMinPts],
  );
  const safeBfsIdx = Math.min(bfsFrameIdx, Math.max(0, slide3DbTrace.frames.length - 1));
  const activeBfsFrame = slide3DbTrace.frames[safeBfsIdx] ?? slide3DbTrace.frames[0];

  useEffect(() => {
    if (!bfsAutoPlay || step !== "theory" || theorySlide !== 3) return undefined;
    const timer = window.setInterval(() => {
      setBfsFrameIdx((prev) => {
        if (prev >= slide3DbTrace.frames.length - 1) {
          setBfsAutoPlay(false);
          return prev;
        }
        return prev + 1;
      });
    }, 650);
    return () => window.clearInterval(timer);
  }, [bfsAutoPlay, step, theorySlide, slide3DbTrace.frames.length]);

  // Step 4 Game & Lab
  const g1Quant = useMemo(
    () => quantizeCampusPhoto(ginkgoPhoto, g1K),
    [ginkgoPhoto, g1K],
  );
  const g1Comp = useMemo(
    () => computeRgbCompressionStats(ginkgoPhoto.pixels.length, g1K),
    [ginkgoPhoto.pixels.length, g1K],
  );
  const g2KmModel = useMemo(
    () => runKMeansTrace(twoMoons, { K: 2, initMode: "kmeans_pp" }),
    [twoMoons],
  );
  const g2DbModel = useMemo(
    () => runDbscan(twoMoons, { eps: g2Eps, minPts: g2MinPts }),
    [twoMoons, g2Eps, g2MinPts],
  );

  const labPoints = useMemo(() => buildClusterDataset(labPreset), [labPreset]);
  const labKmModel = useMemo(
    () => runKMeansTrace(labPoints, { K: labK, initMode: labInit }),
    [labPoints, labK, labInit],
  );
  const labDbModel = useMemo(
    () => runDbscan(labPoints, { eps: labEps, minPts: labMinPts }),
    [labPoints, labEps, labMinPts],
  );

  const handleTogglePixelSeed = (pixelIdx: number) => {
    setPickedPixelIndices((prev) => {
      if (prev.includes(pixelIdx)) {
        return prev.filter((id) => id !== pixelIdx);
      }
      if (prev.length >= 5) {
        return [...prev.slice(1), pixelIdx];
      }
      return [...prev, pixelIdx];
    });
  };

  const biasedRegionLabel =
    introSceneKey === "ginkgo_campus"
      ? "全点上方蓝天白云"
      : introSceneKey === "sunset_lake"
        ? "全点上方晚霞天幕"
        : "全点上方晴空区域";

  const handleSimulateBiasedHumanPick = () => {
    setSeedPickMode(true);
    // width=48 下按不同列 [4, 11, 18, 25, 32] 分布于顶部天幕带，彻底避免垂直重叠或顶边裁剪
    setPickedPixelIndices([52, 155, 66, 169, 128]);
    showMessage.info(`已模拟人类偏心选法：5 颗种子全部扎堆点在「${biasedRegionLabel}」！`);
  };

  const handleSelectIntroGuess = (key: string) => {
    const won = key === "kmeans_center";
    setPersisted((prev) => ({
      ...prev,
      pkPlayed: true,
      pkChoice: key,
      pkWon: won,
    }));
    if (won) {
      showMessage.success(
        "直觉很准！像素按三维 (R,G,B) 颜色聚团取均值，不用人工标签就能抽出 5 张主题色卡！",
      );
    } else {
      showMessage.info(
        "再想一想：没有人工标注类别时，怎样只依据像素颜色本身把相近像素归到同一组代表色？",
      );
    }
  };

  const applyExplorePreset = (
    kind: "bad_trap" | "kmeans_pp" | "moons_km" | "moons_db" | "varied_db",
  ) => {
    if (kind === "bad_trap") {
      setExplorePreset("four_blobs");
      setExplorePoints(buildClusterDataset("four_blobs"));
      setExploreAlgo("kmeans");
      setExploreK(4);
      setExploreInit("bad_trap");
    } else if (kind === "kmeans_pp") {
      setExplorePreset("four_blobs");
      setExplorePoints(buildClusterDataset("four_blobs"));
      setExploreAlgo("kmeans");
      setExploreK(4);
      setExploreInit("kmeans_pp");
    } else if (kind === "moons_km") {
      setExplorePreset("two_moons");
      setExplorePoints(buildClusterDataset("two_moons"));
      setExploreAlgo("kmeans");
      setExploreK(2);
      setExploreInit("kmeans_pp");
    } else if (kind === "moons_db") {
      setExplorePreset("two_moons");
      setExplorePoints(buildClusterDataset("two_moons"));
      setExploreAlgo("dbscan");
      setExploreEps(0.26);
      setExploreMinPts(4);
    } else {
      setExplorePreset("varied_density");
      setExplorePoints(buildClusterDataset("varied_density"));
      setExploreAlgo("dbscan");
      setExploreEps(0.26);
      setExploreMinPts(4);
    }
  };

  const handleToggleExtremeOutlier = () => {
    if (hasExtremeOutlier) {
      setExplorePoints((prev) => prev.filter((p) => !p.id.startsWith("outlier-")));
      showMessage.info("已清除极端离群毒点，坐标系恢复常规尺度。");
    } else {
      setExplorePoints((prev) => [...prev, createExtremeOutlier(`${Date.now()}`)]);
      showMessage.warning(
        "已投毒 1 颗坐标 (3.2, 2.9) 的极端离群点！切换 K-Means 与 DBSCAN 对比谁被劫持了！",
      );
    }
  };

  const handleAddExplorePoint = (x: number, y: number) => {
    const id = `usr-${Date.now()}-${Math.round(Math.random() * 1000)}`;
    setExplorePoints((prev) => [
      ...prev,
      {
        id,
        name: `自加点#${prev.length + 1}`,
        x,
        y,
        trueGroup: -1,
        isNoise: true,
      },
    ]);
  };

  const handleRemoveExplorePoint = (id: string) => {
    setExplorePoints((prev) => prev.filter((p) => p.id !== id));
    showMessage.info("已从工作台移除该散点并实时重算聚类！");
  };

  const handleVerifyG1 = () => {
    if (g1Quant.mse <= 1200 && g1Quant.K <= 6) {
      setPersisted((prev) => ({ ...prev, paletteWon: true }));
      showMessage.success(
        `色卡精炼通关！K=${g1Quant.K} 色保留了关键景观层次，均方色差 MSE=${g1Quant.mse}（体积压缩 ${g1Comp.savingsPercent}%）！`,
      );
    } else if (g1Quant.K > 6) {
      showMessage.warning(
        `当前 K=${g1Quant.K} 超出精炼上限（需 K ≤ 6 且 MSE ≤ 1200），试着调小 K 看哪一档仍能保真。`,
      );
    } else {
      showMessage.warning(
        `当前 K=${g1Quant.K} 色差 MSE=${g1Quant.mse} 偏高（目标 MSE ≤ 1200 且 K ≤ 6），试着增加主色数保留关键层次。`,
      );
    }
  };

  const handleVerifyG2 = () => {
    if (
      g2Algo === "dbscan" &&
      g2DbModel.clusterCount === 2 &&
      g2DbModel.noiseCount >= 3 &&
      g2DbModel.ari >= 0.9
    ) {
      setPersisted((prev) => ({ ...prev, moonsWon: true }));
      showMessage.success(
        `双月牙破局通关！DBSCAN 精准串出 ${g2DbModel.clusterCount} 弯月牙与 ${g2DbModel.noiseCount} 颗噪点（ARI=${g2DbModel.ari}）`,
      );
    } else if (g2Algo === "kmeans") {
      showMessage.warning(
        `当前 K-Means（ARI=${g2KmModel.ari}）按直线劈断了月牙，请切换到按局部密度蔓延的 DBSCAN。`,
      );
    } else {
      showMessage.warning(
        `当前 DBSCAN（ε=${g2Eps}, MinPts=${g2MinPts}）得 ${g2DbModel.clusterCount} 簇 / ${g2DbModel.noiseCount} 噪点 / ARI=${g2DbModel.ari}（目标：2 簇、噪点 ≥ 3、ARI ≥ 0.90），请微调 ε。`,
      );
    }
  };

  const handleLogLab = () => {
    logSeqRef.current += 1;
    const isKm = labAlgo === "kmeans";
    const ari = isKm ? labKmModel.ari : labDbModel.ari;
    const sil = isKm ? labKmModel.silhouette : labDbModel.silhouette;
    const clusters = isKm ? labK : labDbModel.clusterCount;
    const noiseCount = isKm ? 0 : labDbModel.noiseCount;
    const paramLabel = isKm ? `K=${labK} · ${labInit}` : `ε=${labEps} · MinPts=${labMinPts}`;
    const summary = `${CLUSTER_PRESET_META[labPreset].label.slice(0, 5)} · ${isKm ? "K-Means" : "DBSCAN"} · ${paramLabel}`;
    const entry: ClusterLabLog = {
      id: `cl-${Date.now()}-${logSeqRef.current}`,
      summary,
      preset: labPreset,
      algo: labAlgo,
      paramLabel,
      clusters,
      noiseCount,
      ari,
      silhouette: sil,
    };
    setPersisted((prev) => {
      const nextLogs = [entry, ...prev.labLogs].slice(0, 12);
      const best = nextLogs.reduce((b, c) => (c.ari > b.ari ? c : b), nextLogs[0]);
      return {
        ...prev,
        labLogs: nextLogs,
        bestAri: best.ari,
        bestSummary: best.summary,
      };
    });
    showMessage.success(`已记入聚类对照台账（ARI=${ari}）`);
  };

  const buildSandboxScript = (userCode: string) => {
    const pts = explorePoints.map((p) => [p.x, p.y]);
    const vdPts = variedDensity.map((p) => [p.x, p.y]);
    const sampledPixels = introScene.pixels.filter((_, idx) => idx % 4 === 0);
    return `CLUSTER_POINTS = ${JSON.stringify(pts)}\nVARIED_DENSITY_POINTS = ${JSON.stringify(vdPts)}\nPHOTO_PIXELS = ${JSON.stringify(sampledPixels)}\n\n${userCode}`;
  };

  const reportCards: ReportMetricCard[] = [
    {
      label: "情景引入 · 3D RGB 压缩与色卡",
      value: persisted.pkPlayed ? (persisted.pkWon ? "色卡直觉✓" : "完成思考") : "待体验",
      sub: `${introScene.pixels.length} 像素 ${introCompression.rawBytes}B → K=${introK} 仅 ${introCompression.compressedBytes}B（省 ${introCompression.savingsPercent}%）`,
      highlight: persisted.pkWon,
      jumpLabel: "看 3D 色云",
      jumpStep: "intro",
    },
    {
      label: "双关卡 · 色卡与月牙破局",
      value: `${persisted.paletteWon ? "色卡精炼✓" : "色卡待关"} · ${persisted.moonsWon ? "月牙破局✓" : "月牙待关"}`,
      sub: "K=5 提主题色 + DBSCAN 救双月牙",
      highlight: persisted.paletteWon && persisted.moonsWon,
      jumpLabel: "去闯关",
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "实验室最高 ARI 匹配度",
      value: persisted.bestAri !== undefined ? `${persisted.bestAri}` : "暂无记录",
      sub: persisted.bestSummary || "前往聚类实验室对比 4 大数据集",
      jumpLabel: "做实验",
      jumpStep: "experiment",
      jumpSubTab: "lab",
    },
    {
      label: "Python 编程接管",
      value: `${persisted.passedPythonLevels.length} / 3 关`,
      sub: "RGB 归队 · 移心与 SSE · 核心点扫描",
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
          { label: "ARI 匹配度", value: log.ari, decimals: 2, higherBetter: true },
          { label: "轮廓系数", value: log.silhouette, decimals: 2, higherBetter: true },
          { label: "发现簇数", value: log.clusters, decimals: 0 },
          { label: "识别噪点", value: log.noiseCount, decimals: 0 },
        ],
      })),
    [persisted.labLogs],
  );

  const generateAutoDraft = (): ClassroomReportDraft => {
    const k4Sweep = elbowSweep.find((e) => e.K === 4);
    const k3Prof = computeSilhouetteProfile(
      fourBlobs,
      runKMeansTrace(fourBlobs, { K: 3, initMode: "kmeans_pp", seed: 751 }).finalAssignments,
    );
    const noteBlock = persisted.exploreGuess.trim()
      ? `【小组探究笔记】${persisted.exploreGuess.trim()}\n`
      : "";
    const labLines =
      persisted.labLogs.length > 0
        ? persisted.labLogs
            .slice(0, 3)
            .map(
              (log) =>
                `${log.summary}（簇=${log.clusters} / 噪点=${log.noiseCount} / ARI=${log.ari} / 轮廓=${log.silhouette}）`,
            )
            .join("；")
        : "尚未在聚类实验室记录数据";
    return {
      groupName: persisted.reportDraft.groupName || "第 1 探究小组",
      members: persisted.reportDraft.members,
      section1: `${noteBlock}【实测数据】校园照「${PHOTO_SCENE_META[introSceneKey].title}」（${introScene.pixels.length} 像素）K=${introK} 压缩：${introCompression.rawBytes}B → ${introCompression.compressedBytes}B（省 ${introCompression.savingsPercent}%），MSE=${introQuant.mse}；10 轮盲测：K-Means++ ${stabilityBenchmark.ppSuccessCount}/10 达标（最高 SSE=${stabilityBenchmark.ppMaxSse}）vs 随机 ${stabilityBenchmark.randomSuccessCount}/10（最差 SSE=${stabilityBenchmark.randomMaxSse}）；肘部与轮廓：K=3 负轮廓 ${k3Prof.negativeCount} 个，K=4 轮廓系数 ${k4Sweep?.silhouette ?? 0.81}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
      section2: `【实测数据】当前工作台「${CLUSTER_PRESET_META[explorePreset].label}」：${
        exploreAlgo === "kmeans"
          ? `K-Means（K=${exploreK}, ${exploreInit}, SSE=${exploreKMeans.finalSse.toFixed(2)}, ARI=${exploreKMeans.ari}）`
          : `DBSCAN（ε=${exploreEps}, MinPts=${exploreMinPts}, ${exploreDbscan.clusterCount}簇/${exploreDbscan.noiseCount}噪点, ARI=${exploreDbscan.ari}）`
      }；闯关 1 色卡精炼：${persisted.paletteWon ? "已通关" : "待通关"}（当前 K=${g1Quant.K}, MSE=${g1Quant.mse}）；闯关 2 拯救双月牙：${persisted.moonsWon ? "已通关" : "待通关"}（K-Means ARI=${g2KmModel.ari} vs DBSCAN 当前 ARI=${g2DbModel.ari}）；实验室台账（${persisted.labLogs.length} 组）：${labLines}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
      section3: `【实测数据】Python 编程已通关 ${persisted.passedPythonLevels.length}/3 关；聚类实验室累计记录 ${persisted.labLogs.length} 组对照${
        persisted.bestAri !== undefined
          ? `（最高 ARI=${persisted.bestAri}，对应 ${persisted.bestSummary}）`
          : ""
      }。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们对 K-Means 与 DBSCAN 各自适用条件及失效场景的思考）`,
    };
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)]">
      <LessonHeaderBar
        step={step}
        onSelectStep={handleSelectStep}
        projectorMode={projectorMode}
        onToggleProjector={() => setProjectorMode((p) => !p)}
        coreQuestion={CLUSTERING_CORE_QUESTION}
        worksheet={buildMlLessonWorksheet("kmeans-dbscan", {
          draft: persisted.reportDraft,
          cards: reportCards,
          passedPythonLevels: persisted.passedPythonLevels,
          quizQuestions: CLUSTERING_QUIZ_QUESTIONS,
          quizAnswers: persisted.quizAnswers,
        })}
        rightSlot={
          <span className="hidden rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] xl:inline-flex">
            第 7 课 · 无监督聚类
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
                  校园风景照里没有「标签」，机器怎么自己抽出 5 色主题色卡？
                </h2>
                <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                  先切换 <MathFormula tex={String.raw`K`} /> 看画质与体积变化，再点图自选 5 颗种子与 K-Means++ 比色差（三维{" "}
                  <MathFormula tex={String.raw`(R, G, B)`} /> 空间无标签聚团）。
                </p>
              </header>

              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap gap-1.5">
                      {(Object.keys(PHOTO_SCENE_META) as PhotoSceneKey[]).map((key) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            setIntroSceneKey(key);
                            setHighlightSwatch(null);
                            setPickedPixelIndices([]);
                          }}
                          className={cn(
                            "rounded-md border px-3 py-1.5 text-xs font-medium",
                            introSceneKey === key
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {PHOTO_SCENE_META[key].title}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { k: 2, label: "K=2 (糊成两团)" },
                        { k: 4, label: "K=4" },
                        { k: 5, label: "K=5 (黄金 5 色)" },
                        { k: 8, label: "K=8" },
                      ].map((item) => (
                        <button
                          key={item.k}
                          type="button"
                          onClick={() => {
                            setIntroK(item.k);
                            setHighlightSwatch(null);
                          }}
                          className={cn(
                            "rounded-md border px-2.5 py-1.5 font-mono text-xs tabular-nums",
                            introK === item.k
                              ? "border-[var(--ws-color-indigo)] bg-[var(--ws-color-indigo-soft)] font-semibold text-[var(--ws-color-indigo)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 亲手点照片挑 5 颗种子 vs K-Means++ 工具条 */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSeedPickMode((v) => !v)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-semibold",
                          seedPickMode
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text)]",
                        )}
                      >
                        <Crosshair className="h-3.5 w-3.5" />
                        <span>
                          {seedPickMode ? "正在点图选种（点左图像素）" : "自选 5 颗种子 PK K-Means++"}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={handleSimulateBiasedHumanPick}
                        className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2.5 py-1 text-xs text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-warning)] hover:text-[var(--ws-color-warning)]"
                      >
                        模拟偏心选法（{biasedRegionLabel}）
                      </button>
                    </div>
                    {pickedPixelIndices.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setPickedPixelIndices([])}
                        className="text-xs text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-error)]"
                      >
                        清空手选种子 ({pickedPixelIndices.length}/5)
                      </button>
                    )}
                  </div>

                  <CampusPhotoQuantSvg
                    result={introQuant}
                    highlightedIndex={highlightSwatch}
                    onHighlightIndex={setHighlightSwatch}
                    seedPickMode={seedPickMode}
                    pickedPixelIndices={pickedPixelIndices}
                    onTogglePixelSeed={handleTogglePixelSeed}
                  />

                  {/* 自选 5 颗种子 PK K-Means++ 结果对比栏 */}
                  {manualSeedPk && (
                    <div className="space-y-2.5 rounded-lg border border-[var(--ws-color-indigo)] bg-[var(--ws-color-indigo-soft)] p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--ws-color-text)]">
                          手选 {pickedPixelIndices.length} 颗种子 vs K-Means++ 重建误差 PK
                        </span>
                        <div className="flex items-center gap-1.5">
                          {pickedPixelIndices.map((pxIdx, idx) => {
                            const rgb = introScene.pixels[pxIdx] ?? [0, 0, 0];
                            return (
                              <span
                                key={`sw-chip-${pxIdx}`}
                                className="inline-flex items-center gap-1 rounded border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-1.5 py-0.5 font-mono text-xs"
                              >
                                <span
                                  className="h-2.5 w-2.5 rounded-full"
                                  style={{ backgroundColor: `rgb(${rgb[0]},${rgb[1]},${rgb[2]})` }}
                                />
                                #{idx + 1}
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid gap-2 font-mono tabular-nums sm:grid-cols-3">
                        <div className="rounded bg-[var(--ws-color-surface)] p-2.5">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                            你选的颜色直接作色卡 <MathFormula tex={String.raw`\text{MSE}`} />
                          </div>
                          <div className="mt-1 text-base font-bold text-[var(--ws-color-error)]">
                            {manualSeedPk.directResult.mse}
                          </div>
                        </div>
                        <div className="rounded bg-[var(--ws-color-surface)] p-2.5">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                            从你选的起点迭代收敛后 <MathFormula tex={String.raw`\text{MSE}`} />
                          </div>
                          <div className="mt-1 text-base font-bold text-[var(--ws-color-warning)]">
                            {manualSeedPk.convergedResult.mse}
                          </div>
                        </div>
                        <div className="rounded bg-[var(--ws-color-surface)] p-2.5">
                          <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                            K-Means++ ({pickedPixelIndices.length} 色){" "}
                            <MathFormula tex={String.raw`\text{MSE}`} />
                          </div>
                          <div className="mt-1 text-base font-bold text-[var(--ws-color-primary)]">
                            {manualSeedPk.kmeansPpResult.mse}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 可旋转 3D RGB 颜色云投影 */}
                  <RgbColorCloud3DSvg
                    result={introQuant}
                    highlightedIndex={highlightSwatch}
                    onHighlightIndex={setHighlightSwatch}
                  />
                </div>

                {/* 右侧：存储压缩数学 + 无监督直觉抢答 */}
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ws-color-primary)]">
                    <Palette className="h-4 w-4" />
                    <span>为什么只用 {introK} 个色块就能认出整座校园？</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 font-mono text-xs tabular-nums">
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                      <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                        色卡压缩比
                      </div>
                      <div className="mt-1 text-lg font-bold text-[var(--ws-color-primary)]">
                        {introScene.pixels.length}→{introK} 色
                      </div>
                    </div>
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                      <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                        像素均方误差 <MathFormula tex={String.raw`\text{MSE}`} />
                      </div>
                      <div className="mt-1 text-lg font-bold text-[var(--ws-color-text)]">
                        {introQuant.mse}
                      </div>
                    </div>
                  </div>

                  {/* 精确存储压缩计算卡片 */}
                  <div className="space-y-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3 text-xs">
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      精确存储空间账单（24-bit 原图 vs 索引色卡）
                    </div>
                    <div className="space-y-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)]">
                      <div className="flex justify-between">
                        <span className="font-sans">
                          24-bit 原图 ({introScene.pixels.length} × 3B):
                        </span>
                        <strong className="text-[var(--ws-color-text)]">
                          {introCompression.rawBytes} B
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="font-sans">
                          调色板 ({introK} × 3B RGB):
                        </span>
                        <span>{introCompression.paletteBytes} B</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="font-sans">
                          索引表 ({introScene.pixels.length} ×{" "}
                          <MathFormula tex={String.raw`\lceil\log_2 K\rceil`} /> ={" "}
                          {introCompression.bitsPerIndex}bit):
                        </span>
                        <span>{introCompression.indexBytes} B</span>
                      </div>
                      <div className="flex justify-between border-t border-[var(--ws-color-border-secondary)] pt-1 text-[var(--ws-color-primary)]">
                        <span className="font-sans font-semibold">压缩后合计:</span>
                        <strong>
                          {introCompression.compressedBytes} B（省 {introCompression.savingsPercent}% ·{" "}
                          {introCompression.compressionRatio}×）
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-[var(--ws-color-border-secondary)] pt-3">
                    <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                      热身思考：没有老师标注像素标签，机器怎么选出这 {introK} 种代表色？
                    </div>
                    {[
                      {
                        key: "kmeans_center",
                        label: "A. 按 RGB 颜色距离把相似像素自动抱成 K 团，每团取颜色平均值",
                      },
                      {
                        key: "random_pick",
                        label: "B. 闭着眼睛从照片四个角落随机抄 5 个像素颜色",
                      },
                      {
                        key: "sort_bright",
                        label: "C. 只取整张照片最亮和最暗的两端色",
                      },
                    ].map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => handleSelectIntroGuess(opt.key)}
                        className={cn(
                          "w-full rounded-lg border p-2.5 text-left text-xs leading-relaxed transition-colors",
                          persisted.pkChoice === opt.key
                            ? opt.key === "kmeans_center"
                              ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] font-semibold text-[var(--ws-color-text)]"
                              : "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-text)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}

                    {persisted.pkPlayed && (
                      <div className="rounded-lg border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] p-3 text-xs leading-relaxed text-[var(--ws-color-text)]">
                        <strong>揭秘：</strong>无需标签！K-Means 在{" "}
                        <MathFormula tex={String.raw`(R, G, B)`} /> 空间找出{" "}
                        <MathFormula tex={String.raw`K`} /> 个稠密色团中心，高保真同时压掉 80%+ 存储体积。
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={() => handleSelectStep("explore")}
                  className="h-10 gap-1.5 text-xs"
                >
                  <span>进入 ② 小组探究</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}

          {/* ================= ② 小组探究 ================= */}
          {step === "explore" && (
            <div className="space-y-6">
              <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] pb-4">
                <div className="space-y-1">
                  <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                    02 · 小组探究（约 8 分钟）
                  </span>
                  <h2 className="m-0 text-2xl font-semibold text-[var(--ws-color-text)]">
                    动态无监督聚类工作台：坏初始点卡死 &amp; 月牙 / 变密度大考验
                  </h2>
                  <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">
                    先点右侧预设情景看两种算法何时翻车，再试「投毒离群点」或点击画布增删散点。
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { key: "bad_trap", label: "坏初始点卡死 (K=4)" },
                      { key: "kmeans_pp", label: "K-Means++ 远距破局" },
                      { key: "moons_km", label: "月牙图 K-Means 翻车" },
                      { key: "moons_db", label: "月牙图 DBSCAN 破局" },
                      { key: "varied_db", label: "变密度 DBSCAN 盲区" },
                    ] as const
                  ).map((item) => {
                    const isActive = activeExplorePresetBtn === item.key;
                    return (
                      <Button
                        key={item.key}
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => applyExplorePreset(item.key)}
                        className={cn(
                          "h-8 text-xs",
                          isActive
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {item.label}
                      </Button>
                    );
                  })}
                </div>
              </header>

              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                  <ClusterScatterSvg
                    points={explorePoints}
                    mode={exploreAlgo}
                    assignments={
                      exploreAlgo === "kmeans"
                        ? exploreKMeans.finalAssignments
                        : exploreDbscan.labels
                    }
                    centroids={
                      exploreAlgo === "kmeans" ? exploreKMeans.finalCentroids : undefined
                    }
                    roles={exploreAlgo === "dbscan" ? exploreDbscan.roles : undefined}
                    neighborCounts={
                      exploreAlgo === "dbscan" ? exploreDbscan.neighborCounts : undefined
                    }
                    eps={exploreEps}
                    minPts={exploreMinPts}
                    title={
                      exploreAlgo === "kmeans"
                        ? `当前算法：K-Means (${exploreInit === "bad_trap" ? "坏初始点陷阱" : exploreInit === "kmeans_pp" ? "K-Means++" : "随机种子"}, K=${exploreK})`
                        : `当前算法：DBSCAN 密度聚类 (ε=${exploreEps}, MinPts=${exploreMinPts})`
                    }
                    interactive
                    onAddPoint={handleAddExplorePoint}
                    onRemovePoint={handleRemoveExplorePoint}
                  />

                  <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs text-[var(--ws-color-text-secondary)]">
                    {CLUSTER_PRESET_META[explorePreset].desc}
                  </p>
                </div>

                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-5">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>数据集与聚类算法切换</span>
                      <button
                        type="button"
                        onClick={() => setExplorePoints(buildClusterDataset(explorePreset))}
                        className="inline-flex items-center gap-1 text-xs font-normal text-[var(--ws-color-primary)] hover:underline"
                      >
                        <RotateCcw className="h-3 w-3" />
                        重置当前数据集
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      {(Object.keys(CLUSTER_PRESET_META) as ClusterPresetKey[]).map((key) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            setExplorePreset(key);
                            setExplorePoints(buildClusterDataset(key));
                            setExploreK(key === "four_blobs" ? 4 : 2);
                          }}
                          className={cn(
                            "rounded-md border px-2 py-1.5 text-left text-xs font-medium",
                            explorePreset === key
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {CLUSTER_PRESET_META[key].label}
                        </button>
                      ))}
                    </div>

                    {/* 投毒 1 颗极端离群噪点 */}
                    <button
                      type="button"
                      onClick={handleToggleExtremeOutlier}
                      className={cn(
                        "flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors",
                        hasExtremeOutlier
                          ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                          : "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-text)]",
                      )}
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>
                        {hasExtremeOutlier
                          ? "已投毒极端离群点 (3.2, 2.9) · 点击移除毒点"
                          : "投毒 1 颗极端离群噪点 (测 K-Means 质心劫持 vs DBSCAN 隔离)"}
                      </span>
                    </button>

                    {hasExtremeOutlier && (
                      <div className="space-y-1 rounded-lg border border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] p-2.5 text-xs leading-relaxed text-[var(--ws-color-text)]">
                        <div>
                          <strong>毒点投毒前 → 后对比：</strong>
                          {exploreOutlierKmDiag.hijackedSingleton
                            ? "1 颗毒点劫持 1 个质心，迫使另两簇合并！"
                            : "K-Means 质心被大幅拉偏！"}
                        </div>
                        <div className="font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)]">
                          质心漂移{" "}
                          <MathFormula
                            tex={String.raw`\Delta = ${exploreOutlierKmDiag.maxCentroidShift.toFixed(2)}`}
                          />{" "}
                          · <MathFormula tex={String.raw`\text{SSE}`} />:{" "}
                          {cleanExploreKMeans.finalSse.toFixed(2)} →{" "}
                          {exploreKMeans.finalSse.toFixed(2)} ·{" "}
                          <MathFormula tex={String.raw`\text{ARI}`} />: {cleanExploreKMeans.ari} →{" "}
                          {exploreKMeans.ari}
                        </div>
                        <div>
                          DBSCAN：标灰 <code className="font-mono">×</code> 隔离，原簇 0 漂移（
                          {exploreDbscan.clusterCount} 簇，
                          <MathFormula tex={String.raw`\text{ARI} = ${exploreDbscan.ari}`} />）。
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-1.5 pt-1 text-xs">
                      {[
                        { key: "kmeans" as const, label: "K-Means（按质心距离）" },
                        { key: "dbscan" as const, label: "DBSCAN（按局部密度）" },
                      ].map((a) => (
                        <button
                          key={a.key}
                          type="button"
                          onClick={() => setExploreAlgo(a.key)}
                          className={cn(
                            "rounded-md border py-1.5 font-medium",
                            exploreAlgo === a.key
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {a.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {exploreAlgo === "kmeans" ? (
                    <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] p-3 text-xs">
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>
                            簇数量 <MathFormula tex={String.raw`K`} />
                          </span>
                          <span className="font-mono font-bold tabular-nums">{exploreK}</span>
                        </div>
                        <input
                          type="range"
                          min="2"
                          max="7"
                          step="1"
                          value={exploreK}
                          onChange={(e) => setExploreK(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { key: "bad_trap" as const, label: "坏初始点" },
                          { key: "random" as const, label: "纯随机" },
                          { key: "kmeans_pp" as const, label: "K-Means++" },
                        ].map((m) => (
                          <button
                            key={m.key}
                            type="button"
                            onClick={() => setExploreInit(m.key)}
                            className={cn(
                              "rounded border py-1 font-medium",
                              exploreInit === m.key
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] p-3 text-xs">
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>
                            邻域搜索半径 <MathFormula tex={String.raw`\varepsilon`} />
                          </span>
                          <span className="font-mono font-bold tabular-nums">{exploreEps}</span>
                        </div>
                        <input
                          type="range"
                          min="0.08"
                          max="0.65"
                          step="0.02"
                          value={exploreEps}
                          onChange={(e) => setExploreEps(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>
                            核心点最少邻居数 <MathFormula tex={String.raw`\text{MinPts}`} />
                          </span>
                          <span className="font-mono font-bold tabular-nums">{exploreMinPts}</span>
                        </div>
                        <input
                          type="range"
                          min="2"
                          max="8"
                          step="1"
                          value={exploreMinPts}
                          onChange={(e) => setExploreMinPts(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-indigo)]"
                        />
                      </label>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                      <div className="font-sans text-[var(--ws-color-text-tertiary)]">发现簇数</div>
                      <div className="mt-1 text-base font-bold text-[var(--ws-color-primary)]">
                        {exploreAlgo === "kmeans" ? exploreK : exploreDbscan.clusterCount}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                      <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                        {exploreAlgo === "kmeans" ? (
                          <>
                            误差 <MathFormula tex={String.raw`\text{SSE}`} />
                          </>
                        ) : (
                          "识别噪点"
                        )}
                      </div>
                      <div className="mt-1 text-base font-bold text-[var(--ws-color-text)]">
                        {exploreAlgo === "kmeans"
                          ? exploreKMeans.finalSse.toFixed(2)
                          : `${exploreDbscan.noiseCount} 个`}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                      <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                        真实匹配 <MathFormula tex={String.raw`\text{ARI}`} />
                      </div>
                      <div className="mt-1 text-base font-bold text-[var(--ws-color-indigo)]">
                        {exploreAlgo === "kmeans" ? exploreKMeans.ari : exploreDbscan.ari}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-[var(--ws-color-text)]">
                      小组观察与猜想记录（自动同步至汇报单）
                    </label>
                    <textarea
                      rows={3}
                      value={persisted.exploreGuess}
                      onChange={(e) =>
                        setPersisted((prev) => ({ ...prev, exploreGuess: e.target.value }))
                      }
                      placeholder="用 1–2 句记下发现：离群毒点、双月牙或变密度场景下谁失效了？为什么？"
                      className="w-full rounded-lg border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs text-[var(--ws-color-text)] outline-none focus:border-[var(--ws-color-primary)]"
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
              <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] pb-4">
                <div className="space-y-1">
                  <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                    03 · 理论讲解（约 8 分钟）
                  </span>
                  <h2 className="m-0 text-2xl font-semibold text-[var(--ws-color-text)]">
                    4 页互动图解：两步迭代 · K-Means++ 选种 · 肘部与轮廓刀锋 · k-距离与 DBSCAN
                  </h2>
                  <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">
                    按 1→4 逐页操作画布并核对核心公式；符号或原理有疑问，随时点公式右上角或提示卡。
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    "1. K-Means 两步接力",
                    "2. 初始点敏感 vs ++",
                    "3. 肘部法则选 K",
                    "4. DBSCAN 密度破月牙",
                  ].map((label, idx) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        setTraceAutoPlay(false);
                        setBfsAutoPlay(false);
                        setTheorySlide(idx as 0 | 1 | 2 | 3);
                      }}
                      className={cn(
                        "rounded-md border px-3 py-1.5 text-xs font-medium",
                        theorySlide === idx
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </header>

              {/* Slide 0: 真半步动画（仅归队 Assign vs 仅移心 Update） + Play/Pause + 单调下降曲线 */}
              {theorySlide === 0 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-4 lg:col-span-7">
                    <ClusterScatterSvg
                      points={fourBlobs}
                      mode="kmeans"
                      assignments={activeTraceFrame.assignments}
                      centroids={activeTraceFrame.centroids}
                      prevCentroids={activeTraceFrame.prevCentroids}
                      title={`第 ${activeTraceFrame.step} / ${slide0Trace.frames.length - 1} 半步 · SSE = ${activeTraceFrame.sse.toFixed(3)}`}
                    />
                    <SseConvergenceCurveSvg
                      frames={slide0Trace.frames}
                      activeStepIdx={safeTraceIdx}
                      onSelectStep={(idx) => {
                        setTraceAutoPlay(false);
                        setTraceIdx(idx);
                      }}
                    />
                  </div>
                  <div className="space-y-4 lg:col-span-5">
                    <p className="m-0 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                      交替点击下方<strong>「仅归队 Assign」</strong>与<strong>「仅移心 Update」</strong>，看左图质心逐步到位、
                      <MathFormula tex={String.raw`\text{SSE}`} /> 每半步单调不增直至收敛。
                    </p>

                    <MathFormulaCard
                      label="核心公式 · 欧氏距离归队与质心更新"
                      tex={String.raw`d(\mathbf{x}, \boldsymbol{\mu}_k) = \|\mathbf{x} - \boldsymbol{\mu}_k\|_2, \qquad \boldsymbol{\mu}_k = \frac{1}{|C_k|} \sum_{\mathbf{x} \in C_k} \mathbf{x}`}
                      plainExplain="① 仅归队：固定质心，把每个点分给欧氏距离最近的簇；② 仅移心：固定分组，把质心挪到队内所有点的算术平均重心。"
                      legend={[
                        {
                          tex: String.raw`d(\mathbf{x}, \boldsymbol{\mu}_k)`,
                          meaning: "样本 x 到第 k 个质心的欧氏距离（三维 RGB 同理）",
                        },
                        {
                          tex: String.raw`C_k,\, |C_k|`,
                          meaning: "当前归入第 k 簇的样本集合及其样本个数",
                        },
                        {
                          tex: String.raw`\boldsymbol{\mu}_k`,
                          meaning: "第 k 簇更新后的质心坐标（队内各维均值）",
                        },
                      ]}
                    />

                    <MathFormulaCard
                      label="优化目标 · 簇内误差平方和（SSE）"
                      tex={String.raw`\text{SSE} = \sum_{k=1}^{K} \sum_{\mathbf{x} \in C_k} \|\mathbf{x} - \boldsymbol{\mu}_k\|^2`}
                      plainExplain="所有样本到所属质心的距离平方和。归队找最近质心、移心取算术均值，这两步都保证 SSE 绝不上升。"
                      legend={[
                        { tex: String.raw`K`, meaning: "预先指定的聚类簇数" },
                        {
                          tex: String.raw`\|\mathbf{x} - \boldsymbol{\mu}_k\|^2`,
                          meaning: "样本到所属质心的欧氏距离平方",
                        },
                        {
                          tex: String.raw`\text{SSE}`,
                          meaning: "簇内误差平方和，越小说明同簇样本越紧致",
                        },
                      ]}
                    />

                    <div className="rounded-lg border border-[var(--ws-color-border-secondary)] p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="rounded bg-[var(--ws-color-primary-soft)] px-2 py-0.5 font-mono font-semibold text-[var(--ws-color-primary)]">
                          {activeTraceFrame.phase === "init"
                            ? "初始化 Init"
                            : activeTraceFrame.phase === "assign"
                              ? `R${activeTraceFrame.round} 仅归队 Assign`
                              : activeTraceFrame.phase === "update"
                                ? `R${activeTraceFrame.round} 仅移心 Update`
                                : "已收敛 Converged"}
                        </span>
                        <span className="font-mono text-[var(--ws-color-text-secondary)] tabular-nums">
                          <MathFormula tex={String.raw`\text{SSE} = ${activeTraceFrame.sse.toFixed(3)}`} />
                        </span>
                      </div>
                      <div className="mt-2 font-medium text-[var(--ws-color-text)]">
                        {activeTraceFrame.note}
                      </div>
                      <div className="mt-1.5 font-mono text-[var(--ws-color-text-tertiary)] tabular-nums">
                        质心移动距离：{activeTraceFrame.movedDist.toFixed(3)} · 换队样本数：
                        {activeTraceFrame.reassignedCount}
                      </div>
                    </div>

                    {/* 独立半步控制按钮 */}
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        onClick={() => {
                          setTraceAutoPlay(false);
                          setTraceIdx((prev) =>
                            Math.min(slide0Trace.frames.length - 1, prev + 1),
                          );
                        }}
                        disabled={
                          !nextTraceFrame ||
                          (nextTraceFrame.phase !== "assign" &&
                            nextTraceFrame.phase !== "converged")
                        }
                        className="h-9 gap-1.5 text-xs"
                      >
                        <StepForward className="h-3.5 w-3.5" />
                        <span>仅归队 Assign</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setTraceAutoPlay(false);
                          setTraceIdx((prev) =>
                            Math.min(slide0Trace.frames.length - 1, prev + 1),
                          );
                        }}
                        disabled={!nextTraceFrame || nextTraceFrame.phase !== "update"}
                        className="h-9 gap-1.5 border-[var(--ws-color-indigo)] text-xs text-[var(--ws-color-indigo)]"
                      >
                        <StepForward className="h-3.5 w-3.5" />
                        <span>仅移心 Update</span>
                      </Button>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          if (safeTraceIdx >= slide0Trace.frames.length - 1) {
                            setTraceIdx(0);
                          }
                          setTraceAutoPlay((p) => !p);
                        }}
                        className="h-9 flex-1 gap-1.5 text-xs"
                      >
                        {traceAutoPlay ? (
                          <Pause className="h-3.5 w-3.5" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        )}
                        <span>{traceAutoPlay ? "暂停自动" : "自动播放"}</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setTraceAutoPlay(false);
                          setTraceIdx(slide0Trace.frames.length - 1);
                        }}
                        className="h-9 text-xs"
                      >
                        一键跑到收敛
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setTraceAutoPlay(false);
                          setTraceIdx(0);
                        }}
                        className="h-9 gap-1 text-xs"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>重回第 0 步</span>
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {/* Slide 1: 坏初始点陷阱 vs K-Means++ (含 D² 概率气泡图 + 10 次稳定性对比) */}
              {theorySlide === 1 && (
                <div className="space-y-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                      先对比左右两图收敛差异，再点右侧<strong>换种子</strong>与下方<strong>第 1–4 颗</strong>观察远距气泡演化。
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <ConceptTipPopover
                        label="局部最优与 K-Means++ 原理"
                        title="为什么扎堆种子会卡死？K-Means++ 如何破局？"
                        align="right"
                      >
                        <p className="m-0">
                          <strong>局部最优陷阱：</strong>
                          <MathFormula tex={String.raw`\text{SSE}`} /> 是非凸目标，如果初始质心扎堆在同一角，迭代只能停在局部极小值（一团被硬劈两半、另两团被迫合并）。
                        </p>
                        <p className="m-0">
                          <strong>K-Means++ 破局：</strong>先随机挑第 1 颗种子，其余每颗按{" "}
                          <MathFormula tex={String.raw`P(\mathbf{x}) \propto D(\mathbf{x})^2`} />{" "}
                          轮盘抽样——离已有种子越远的空白簇权重越大，天然把初始质心撑开！
                        </p>
                      </ConceptTipPopover>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setRandomSeedShift((s) => (s + 1) % 5)}
                        className="h-8 text-xs"
                      >
                        换一批随机坏种子再比一次
                      </Button>
                    </div>
                  </div>

                  <div className="grid gap-5 lg:grid-cols-2">
                    <div className="rounded-lg border border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] p-3.5">
                      <ClusterScatterSvg
                        points={fourBlobs}
                        mode="kmeans"
                        assignments={badTrapResult.finalAssignments}
                        centroids={badTrapResult.finalCentroids}
                        title={`对照左：扎堆/随机初始点（SSE=${badTrapResult.finalSse.toFixed(2)} · ARI=${badTrapResult.ari}）`}
                      />
                    </div>
                    <div className="rounded-lg border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] p-3.5">
                      <ClusterScatterSvg
                        points={fourBlobs}
                        mode="kmeans"
                        assignments={kmppResult.finalAssignments}
                        centroids={kmppResult.finalCentroids}
                        title={`对照右：K-Means++ 远距选种（SSE=${kmppResult.finalSse.toFixed(2)} · ARI=${kmppResult.ari}）`}
                      />
                    </div>
                  </div>

                  <MathFormulaCard
                    label="核心公式 · K-Means++ 远距概率采样"
                    tex={String.raw`P(\mathbf{x}) = \frac{D(\mathbf{x})^2}{\sum_{\mathbf{x}' \in \mathcal{D}} D(\mathbf{x}')^2} \propto D(\mathbf{x})^2`}
                    plainExplain="每选下一颗初始质心前，先算每个样本到最近已有种子的距离平方；距离越远、抽中概率越大，显著降低扎堆概率。"
                    legend={[
                      {
                        tex: String.raw`D(\mathbf{x})`,
                        meaning: "样本 x 到当前已选种子集合中的最短欧氏距离",
                      },
                      {
                        tex: String.raw`P(\mathbf{x})`,
                        meaning: "样本 x 被抽中为下一颗初始质心的概率（全体之和为 1）",
                      },
                      { tex: String.raw`\mathcal{D}`, meaning: "全部待聚类样本集合" },
                    ]}
                  />

                  {/* 新增：K-Means++ D(x)² 选种气泡可视化 + 10 次随机 vs ++ 稳定性柱状图 */}
                  <div className="grid gap-5 border-t border-[var(--ws-color-border-secondary)] pt-5 lg:grid-cols-2">
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[var(--ws-color-text)]">
                          K-Means++ D(x)² 选种概率气泡演化
                        </span>
                        <div className="flex gap-1">
                          {kppSteps.map((s, idx) => (
                            <button
                              key={s.seedIndex}
                              type="button"
                              onClick={() => setKppStepIdx(idx)}
                              className={cn(
                                "rounded border px-2 py-0.5 font-mono text-xs",
                                kppStepIdx === idx
                                  ? "border-[var(--ws-color-indigo)] bg-[var(--ws-color-indigo-soft)] font-semibold text-[var(--ws-color-indigo)]"
                                  : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                              )}
                            >
                              第{s.seedIndex}颗
                            </button>
                          ))}
                        </div>
                      </div>
                      {activeKppStep && (
                        <>
                          <KMeansPlusPlusBubbleSvg
                            points={fourBlobs}
                            stepData={activeKppStep}
                          />
                          <p className="m-0 rounded bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs text-[var(--ws-color-text-secondary)]">
                            {activeKppStep.note}
                          </p>
                        </>
                      )}
                    </div>

                    <div className="space-y-3">
                      <InitStabilityChartSvg benchmark={stabilityBenchmark} />
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                        <strong>10 轮盲测：</strong>纯随机有{" "}
                        <strong className="text-[var(--ws-color-error)]">
                          {10 - stabilityBenchmark.randomSuccessCount} 次
                        </strong>{" "}
                        陷局部陷阱（最差{" "}
                        <MathFormula tex={String.raw`\text{SSE} = ${stabilityBenchmark.randomMaxSse}`} />
                        ）；K-Means++ 凭 <MathFormula tex={String.raw`D^2`} /> 排斥，
                        {stabilityBenchmark.ppSuccessCount}/10 轮达{" "}
                        <MathFormula tex={String.raw`\text{ARI} \ge 0.95`} />（最高{" "}
                        <MathFormula tex={String.raw`\text{SSE} = ${stabilityBenchmark.ppMaxSse}`} />）。
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Slide 2: 肘部法则 + 轮廓系数刀锋图选 K */}
              {theorySlide === 2 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-4 lg:col-span-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[var(--ws-color-text)]">
                          快速对照 <MathFormula tex={String.raw`K = 3 / 4 / 5`} />：
                        </span>
                        {[
                          { k: 3, label: "K=3 (欠分·负轮廓条)" },
                          { k: 4, label: "K=4 (均衡厚刀锋)" },
                          { k: 5, label: "K=5 (拆裂一簇)" },
                        ].map((btn) => (
                          <button
                            key={btn.k}
                            type="button"
                            onClick={() => setElbowSelectedK(btn.k)}
                            className={cn(
                              "rounded-md border px-2.5 py-1 font-mono text-xs font-medium",
                              elbowSelectedK === btn.k
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            {btn.label}
                          </button>
                        ))}
                      </div>
                      <ConceptTipPopover
                        label="SSE 肘部法则与轮廓系数速查"
                        title="手肘拐点怎么找？轮廓刀锋图怎么读？"
                        align="right"
                      >
                        <p className="m-0">
                          <strong>肘部法则：</strong>
                          <MathFormula tex={String.raw`\text{SSE}`} /> 随{" "}
                          <MathFormula tex={String.raw`K`} /> 增大必然下降（
                          <MathFormula tex={String.raw`K = N`} /> 时降为 0 但失去聚类意义），应选降幅骤缓的「手肘拐点」。
                        </p>
                        <p className="m-0">
                          <strong>轮廓刀锋图：</strong>每根横条对应 1 个样本的{" "}
                          <MathFormula tex={String.raw`s(i)`} />。
                          <MathFormula tex={String.raw`K = 3`} /> 冒出红色负条（错配）；
                          <MathFormula tex={String.raw`K = 4`} /> 刀锋厚实均衡且{" "}
                          <MathFormula tex={String.raw`\bar{s}`} /> 最高；
                          <MathFormula tex={String.raw`K = 5`} /> 硬劈一簇导致刀锋变窄、均值回落。
                        </p>
                      </ConceptTipPopover>
                    </div>

                    <ElbowCurveSvg
                      sweep={elbowSweep}
                      selectedK={elbowSelectedK}
                      recommendedK={4}
                      onSelectK={setElbowSelectedK}
                    />

                    <SilhouetteKnifePlotSvg
                      profile={silhouetteProfile}
                      selectedK={elbowSelectedK}
                    />

                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                      <strong>当前诊断：</strong>
                      {elbowSelectedK === 3
                        ? `K=3 强行合簇，出现 ${silhouetteProfile.negativeCount} 个负值红色错配条（均值=${silhouetteProfile.avgScore}），簇数不足。`
                        : elbowSelectedK === 4
                          ? `K=4 落于手肘拐点，4 把刀锋厚实且 0 负值错配（峰值均值=${silhouetteProfile.avgScore}）。`
                          : elbowSelectedK >= 5
                            ? `K=${elbowSelectedK} 越过拐点，完整簇被劈窄，轮廓均值回落至 ${silhouetteProfile.avgScore}。`
                            : "K=1 仅有一团无法算簇间距离，请点上方 K=3 / 4 / 5 对比。"}
                    </div>
                  </div>
                  <div className="space-y-4 lg:col-span-6">
                    <ClusterScatterSvg
                      points={fourBlobs}
                      mode="kmeans"
                      assignments={elbowModel.finalAssignments}
                      centroids={elbowModel.finalCentroids}
                      title={`当前选用 K=${elbowSelectedK}（轮廓系数=${elbowModel.silhouette.toFixed(3)} · SSE=${elbowModel.finalSse.toFixed(2)}）`}
                    />

                    <MathFormulaCard
                      label="核心公式 · 轮廓系数与平均轮廓系数"
                      tex={String.raw`s(i) = \frac{b(i) - a(i)}{\max\bigl(a(i),\, b(i)\bigr)}, \qquad \bar{s} = \frac{1}{N}\sum_{i=1}^{N} s(i)`}
                      plainExplain="比较样本「到本簇有多近 a(i)」和「到最近邻簇有多远 b(i)」：越接近 +1 分簇越清晰；小于 0 说明离隔壁簇更近、很可能分错了簇。"
                      legend={[
                        {
                          tex: String.raw`a(i)`,
                          meaning: "簇内不相似度：样本 i 到同簇其他点的平均距离",
                        },
                        {
                          tex: String.raw`b(i)`,
                          meaning: "簇间分离度：样本 i 到最近其他簇所有点的平均距离",
                        },
                        {
                          tex: String.raw`s(i) \in [-1, 1],\, \bar{s}`,
                          meaning: "单点轮廓系数与全体平均轮廓系数（越高越优）",
                        },
                      ]}
                    />
                  </div>
                </div>
              )}

              {/* Slide 3: DBSCAN 密度破月牙 + 排序 k-距离图 + BFS 密度波 + varied_density */}
              {theorySlide === 3 && (
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-4 lg:col-span-7">
                    <ClusterScatterSvg
                      points={theoryDbPoints}
                      mode="dbscan"
                      assignments={activeBfsFrame.labels}
                      roles={activeBfsFrame.roles}
                      neighborCounts={slide3DbTrace.neighborCounts}
                      eps={theoryEps}
                      minPts={theoryMinPts}
                      activeSeedIdx={activeBfsFrame.seedPointIdx}
                      wavePointIndices={activeBfsFrame.wavePointIndices}
                      title={`BFS 第 ${safeBfsIdx}/${slide3DbTrace.frames.length - 1} 步 · 簇数=${slide3DbTrace.clusterCount} · 核心=${slide3DbTrace.coreCount} · 噪点=${slide3DbTrace.noiseCount}`}
                    />

                    {/* BFS 密度波逐步扩散控制器 */}
                    <div className="space-y-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3 text-xs">
                      <div className="font-medium text-[var(--ws-color-text)]">
                        {activeBfsFrame.note}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setBfsAutoPlay(false);
                            setBfsFrameIdx((prev) =>
                              Math.min(slide3DbTrace.frames.length - 1, prev + 1),
                            );
                          }}
                          disabled={safeBfsIdx >= slide3DbTrace.frames.length - 1}
                          className="h-8 gap-1 text-xs"
                        >
                          <StepForward className="h-3.5 w-3.5" />
                          <span>单步扩散 BFS</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (safeBfsIdx >= slide3DbTrace.frames.length - 1) {
                              setBfsFrameIdx(0);
                            }
                            setBfsAutoPlay((p) => !p);
                          }}
                          className="h-8 gap-1 text-xs"
                        >
                          {bfsAutoPlay ? (
                            <Pause className="h-3.5 w-3.5" />
                          ) : (
                            <Play className="h-3.5 w-3.5" />
                          )}
                          <span>{bfsAutoPlay ? "暂停波扩散" : "播放密度波"}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setBfsAutoPlay(false);
                            setBfsFrameIdx(slide3DbTrace.frames.length - 1);
                          }}
                          className="h-8 text-xs"
                        >
                          直接看终局
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setBfsAutoPlay(false);
                            setBfsFrameIdx(0);
                          }}
                          className="h-8 text-xs"
                        >
                          重置 BFS
                        </Button>
                      </div>
                    </div>

                    <KDistanceElbowSvg
                      result={kDistResult}
                      currentEps={theoryEps}
                      onSelectEps={(eps) => {
                        setTheoryEps(eps);
                        setBfsAutoPlay(false);
                        setBfsFrameIdx(slide3DbTrace.frames.length - 1);
                      }}
                    />
                  </div>

                  <div className="space-y-4 lg:col-span-5">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[var(--ws-color-text)]">
                          切换检验数据集（体验固定 <MathFormula tex={String.raw`\varepsilon`} /> 盲区）：
                        </span>
                        <ConceptTipPopover
                          label="核心点/边界点/噪声点速查"
                          title="DBSCAN 三类点与密度可达定义"
                          align="right"
                        >
                          <p className="m-0">
                            <strong>核心点（Core）：</strong>
                            <MathFormula tex={String.raw`|N_\varepsilon(p)| \ge \text{MinPts}`} />，可继续向外接力扩簇。
                          </p>
                          <p className="m-0">
                            <strong>边界点（Border）：</strong>
                            <MathFormula tex={String.raw`|N_\varepsilon(p)| < \text{MinPts}`} />，但落入某核心点{" "}
                            <MathFormula tex={String.raw`q`} /> 的邻域{" "}
                            <MathFormula tex={String.raw`p \in N_\varepsilon(q)`} />（直接密度可达）。
                          </p>
                          <p className="m-0">
                            <strong>噪声点（Noise）：</strong>既非核心点、也无法由任何核心点通过核心链密度可达，标为离群点（
                            <MathFormula tex={String.raw`-1`} />）。
                          </p>
                          <p className="m-0">
                            <strong>科学定 <MathFormula tex={String.raw`\varepsilon`} />：</strong>在左下排序{" "}
                            <MathFormula tex={String.raw`k = \text{MinPts} - 1`} /> 距离图找由平缓骤升的拐点划线即可。
                          </p>
                        </ConceptTipPopover>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { key: "two_moons" as const, label: "交错双月牙" },
                          { key: "noisy_rings" as const, label: "大小同心环" },
                          { key: "varied_density" as const, label: "高低双密度 (ε盲区)" },
                        ].map((ds) => (
                          <button
                            key={ds.key}
                            type="button"
                            onClick={() => {
                              setTheoryDbDataset(ds.key);
                              setBfsAutoPlay(false);
                              setBfsFrameIdx(999);
                            }}
                            className={cn(
                              "rounded-md border px-2.5 py-1 text-xs font-medium",
                              theoryDbDataset === ds.key
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            {ds.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <MathFormulaCard
                      label="核心公式 · DBSCAN ε-邻域与核心点条件"
                      tex={String.raw`N_\varepsilon(p) = \{\, q \in D \mid d(p, q) \le \varepsilon \,\}, \qquad |N_\varepsilon(p)| \ge \text{MinPts}`}
                      plainExplain="以半径 ε 画圈数邻居（含自身）：人数够 MinPts 就是核心点，相邻核心点接力形成密度可达链，可沿任意弯曲形状扩簇。"
                      legend={[
                        {
                          tex: String.raw`N_\varepsilon(p)`,
                          meaning: "点 p 的 ε-邻域（距离不超过 ε 的所有样本集合）",
                        },
                        {
                          tex: String.raw`|N_\varepsilon(p)| \ge \text{MinPts}`,
                          meaning: "核心点判定门槛；不满足则按是否落入核心点邻域分边界点/噪声点",
                        },
                        {
                          tex: String.raw`\text{密度可达}`,
                          meaning: "经由一串核心点邻域相连，因此能串出双月牙与同心环",
                        },
                      ]}
                    />

                    <p className="m-0 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                      点左侧<strong>「单步扩散 BFS」</strong>看核心点接力，或在左下{" "}
                      <MathFormula tex={String.raw`k = \text{MinPts} - 1`} /> 图点击拐点（建议{" "}
                      <MathFormula tex={String.raw`\varepsilon \approx ${kDistResult.suggestedEps}`} />）。
                    </p>

                    {theoryDbDataset === "varied_density" && (
                      <div className="rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] p-3 text-xs leading-relaxed text-[var(--ws-color-text)]">
                        <strong>变密度固定 ε 盲区警告：</strong>左团紧密（需{" "}
                        <MathFormula tex={String.raw`\varepsilon \approx 0.14`} />）、右团稀疏（需{" "}
                        <MathFormula tex={String.raw`\varepsilon \ge 0.34`} />）。放大{" "}
                        <MathFormula tex={String.raw`\varepsilon`} /> 会把两团粘成{" "}
                        <strong>{slide3DbTrace.clusterCount} 团</strong>，调小又把右团判成{" "}
                        <strong>{slide3DbTrace.noiseCount} 颗噪点</strong>。
                      </div>
                    )}

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setTheoryEps(0.12);
                          setTheoryMinPts(4);
                          setBfsFrameIdx(999);
                        }}
                        className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1.5 text-xs font-medium"
                      >
                        ε=0.12 全变噪点
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTheoryEps(0.26);
                          setTheoryMinPts(4);
                          setBfsFrameIdx(999);
                        }}
                        className="rounded-md border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ws-color-primary)]"
                      >
                        ε=0.26 黄金密度
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTheoryEps(0.6);
                          setTheoryMinPts(4);
                          setBfsFrameIdx(999);
                        }}
                        className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1.5 text-xs font-medium"
                      >
                        ε=0.60 融成一团
                      </button>
                    </div>

                    <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] p-3.5 text-xs">
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>
                            邻域半径 <MathFormula tex={String.raw`\varepsilon`} />
                          </span>
                          <span className="font-mono font-bold tabular-nums">{theoryEps}</span>
                        </div>
                        <input
                          type="range"
                          min="0.08"
                          max="0.65"
                          step="0.02"
                          value={theoryEps}
                          onChange={(e) => {
                            setTheoryEps(Number(e.target.value));
                            setBfsAutoPlay(false);
                            setBfsFrameIdx(999);
                          }}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span>
                            核心点阈值 <MathFormula tex={String.raw`\text{MinPts}`} />
                          </span>
                          <span className="font-mono font-bold tabular-nums">{theoryMinPts}</span>
                        </div>
                        <input
                          type="range"
                          min="2"
                          max="8"
                          step="1"
                          value={theoryMinPts}
                          onChange={(e) => {
                            setTheoryMinPts(Number(e.target.value));
                            setBfsAutoPlay(false);
                            setBfsFrameIdx(999);
                          }}
                          className="w-full accent-[var(--ws-color-indigo)]"
                        />
                      </label>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setTheoryEps(kDistResult.suggestedEps);
                          setBfsFrameIdx(999);
                        }}
                        className="h-8 w-full text-xs"
                      >
                        按 k-距离拐点自动设为 ε = {kDistResult.suggestedEps}
                      </Button>
                    </div>

                    <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">簇数</div>
                        <div className="mt-1 text-base font-bold text-[var(--ws-color-primary)]">
                          {slide3DbTrace.clusterCount}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">噪点</div>
                        <div className="mt-1 text-base font-bold">{slide3DbTrace.noiseCount}</div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          <MathFormula tex={String.raw`\text{ARI}`} />
                        </div>
                        <div className="mt-1 text-base font-bold text-[var(--ws-color-success)]">
                          {slide3DbTrace.ari}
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
                    色卡与月牙双关卡 · 聚类算法对照实验室 · Python 接管
                  </h2>
                  <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">
                    按「双关卡 → 对照实验室 → 浏览器 Python」依次验证，调参遇到卡点可点右侧提示卡。
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    { key: "game" as const, icon: Gamepad2, label: "攻防破局双关卡" },
                    { key: "lab" as const, icon: FlaskConical, label: "聚类算法对照实验室" },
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
                      关卡 1 · 色卡精炼师 {persisted.paletteWon ? "✓" : ""}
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
                      关卡 2 · 拯救双月牙 {persisted.moonsWon ? "✓" : ""}
                    </button>
                  </div>

                  {gameLevel === 1 ? (
                    <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                      <div className="lg:col-span-8">
                        <CampusPhotoQuantSvg result={g1Quant} />
                      </div>
                      <div className="space-y-4 lg:col-span-4">
                        <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                          <strong>通关条件：</strong>保真重绘银杏教学楼，同时满足{" "}
                          <MathFormula tex={String.raw`K \le 6`} /> 且{" "}
                          <MathFormula tex={String.raw`\text{MSE} \le 1200`} />。
                        </div>

                        <MathFormulaCard
                          label="量化指标 · 三维 RGB 均方误差"
                          tex={String.raw`\text{MSE} = \frac{1}{N} \sum_{i=1}^{N} \|\mathbf{p}_i - \boldsymbol{\mu}_{c_i}\|_2^2`}
                          plainExplain="把每个像素原色替换为所属主题色后的平均距离平方；K 越大色差越小，但色卡体积会上升。"
                          legend={[
                            { tex: String.raw`\mathbf{p}_i`, meaning: "第 i 个像素的原始 (R, G, B) 颜色向量" },
                            { tex: String.raw`\boldsymbol{\mu}_{c_i}`, meaning: "该像素所归属的主题色卡质心" },
                          ]}
                        />

                        <div className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                              主题色卡数 <MathFormula tex={String.raw`K`} />
                            </div>
                            <div className="mt-1 text-lg font-bold text-[var(--ws-color-primary)]">
                              {g1Quant.K} 色
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                              重建误差 <MathFormula tex={String.raw`\text{MSE}`} />
                            </div>
                            <div className="mt-1 text-lg font-bold text-[var(--ws-color-text)]">
                              {g1Quant.mse}
                            </div>
                          </div>
                        </div>

                        <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)]">
                          压缩账单：{g1Comp.rawBytes}B → {g1Comp.compressedBytes}B（省 {g1Comp.savingsPercent}%）
                        </div>

                        <label className="block space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span>
                              主题色卡数量 <MathFormula tex={String.raw`K`} />
                            </span>
                            <span className="font-mono font-bold tabular-nums">{g1K}</span>
                          </div>
                          <input
                            type="range"
                            min="2"
                            max="10"
                            step="1"
                            value={g1K}
                            onChange={(e) => setG1K(Number(e.target.value))}
                            className="w-full accent-[var(--ws-color-primary)]"
                          />
                        </label>

                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setG1K(5)}
                            className="h-9 text-xs"
                          >
                            设为 5 色黄金色卡 (K=5)
                          </Button>
                          <Button
                            type="button"
                            onClick={handleVerifyG1}
                            className="h-9 flex-1 gap-1.5 text-xs"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>提交色卡精炼方案验枪</span>
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                      <div className="lg:col-span-7">
                        <ClusterScatterSvg
                          points={twoMoons}
                          mode={g2Algo}
                          assignments={
                            g2Algo === "kmeans"
                              ? g2KmModel.finalAssignments
                              : g2DbModel.labels
                          }
                          centroids={
                            g2Algo === "kmeans" ? g2KmModel.finalCentroids : undefined
                          }
                          roles={g2Algo === "dbscan" ? g2DbModel.roles : undefined}
                          neighborCounts={
                            g2Algo === "dbscan" ? g2DbModel.neighborCounts : undefined
                          }
                          eps={g2Eps}
                          minPts={g2MinPts}
                          title="关卡 2：从 K-Means 劈断月牙切换到 DBSCAN 密度恢复双月牙 + 噪点"
                        />
                      </div>
                      <div className="space-y-4 lg:col-span-5">
                        <div className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                          <div className="min-w-0 flex-1">
                            <strong>通关条件：</strong>切到 DBSCAN 调参，达成{" "}
                            <MathFormula tex={String.raw`\text{簇数} = 2`} />、
                            <MathFormula tex={String.raw`\text{噪点} \ge 3`} /> 且{" "}
                            <MathFormula tex={String.raw`\text{ARI} \ge 0.90`} />。
                          </div>
                          <ConceptTipPopover
                            label="ε 与 MinPts 调参秘籍"
                            title="DBSCAN 调参三步口诀"
                            variant="tip"
                            align="right"
                          >
                            <p className="m-0">
                              <strong>1. 先定 <MathFormula tex={String.raw`\text{MinPts}`} />：</strong>
                              二维平面常用经验值 <MathFormula tex={String.raw`\text{MinPts} \approx 2d = 4`} />，提高它能滤掉更多噪声。
                            </p>
                            <p className="m-0">
                              <strong>2. 再调 <MathFormula tex={String.raw`\varepsilon`} />：</strong>
                              过小（如 <MathFormula tex={String.raw`0.12`} />）会全变灰色噪点；过大（如{" "}
                              <MathFormula tex={String.raw`0.60`} />）会让两弯月牙跨缝粘成 1 团。
                            </p>
                            <p className="m-0">
                              <strong>3. 结合画布：</strong>悬停散点看{" "}
                              <MathFormula tex={String.raw`\varepsilon`} /> 搜索圈，让圈刚好连住同弯相邻点、但不跨过月牙间空白带。
                            </p>
                          </ConceptTipPopover>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5 text-xs">
                          <button
                            type="button"
                            onClick={() => setG2Algo("kmeans")}
                            className={cn(
                              "rounded-md border py-2 font-medium",
                              g2Algo === "kmeans"
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            K-Means (K=2)
                          </button>
                          <button
                            type="button"
                            onClick={() => setG2Algo("dbscan")}
                            className={cn(
                              "rounded-md border py-2 font-medium",
                              g2Algo === "dbscan"
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                            )}
                          >
                            DBSCAN 密度聚类
                          </button>
                        </div>

                        {g2Algo === "dbscan" && (
                          <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] p-3 text-xs">
                            <label className="block space-y-1">
                              <div className="flex justify-between">
                                <span>
                                  邻域半径 <MathFormula tex={String.raw`\varepsilon`} />
                                </span>
                                <span className="font-mono font-bold tabular-nums">{g2Eps}</span>
                              </div>
                              <input
                                type="range"
                                min="0.08"
                                max="0.65"
                                step="0.02"
                                value={g2Eps}
                                onChange={(e) => setG2Eps(Number(e.target.value))}
                                className="w-full accent-[var(--ws-color-primary)]"
                              />
                            </label>
                            <label className="block space-y-1">
                              <div className="flex justify-between">
                                <span>
                                  最小邻居数 <MathFormula tex={String.raw`\text{MinPts}`} />
                                </span>
                                <span className="font-mono font-bold tabular-nums">
                                  {g2MinPts}
                                </span>
                              </div>
                              <input
                                type="range"
                                min="2"
                                max="8"
                                step="1"
                                value={g2MinPts}
                                onChange={(e) => setG2MinPts(Number(e.target.value))}
                                className="w-full accent-[var(--ws-color-indigo)]"
                              />
                            </label>
                          </div>
                        )}

                        <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                              发现簇数
                            </div>
                            <div className="mt-1 text-base font-bold text-[var(--ws-color-primary)]">
                              {g2Algo === "kmeans" ? 2 : g2DbModel.clusterCount}
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                              噪点数
                            </div>
                            <div className="mt-1 text-base font-bold">
                              {g2Algo === "kmeans" ? 0 : g2DbModel.noiseCount}
                            </div>
                          </div>
                          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                            <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                              <MathFormula tex={String.raw`\text{ARI}`} /> 匹配
                            </div>
                            <div className="mt-1 text-base font-bold text-[var(--ws-color-success)]">
                              {g2Algo === "kmeans" ? g2KmModel.ari : g2DbModel.ari}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setG2Algo("dbscan");
                              setG2Eps(0.26);
                              setG2MinPts(4);
                            }}
                            className="h-9 text-xs"
                          >
                            设为黄金密度 (ε=0.26, MinPts=4)
                          </Button>
                          <Button
                            type="button"
                            onClick={handleVerifyG2}
                            className="h-9 flex-1 gap-1.5 text-xs"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>提交双月牙破局方案验枪</span>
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
                  <div className="space-y-3 lg:col-span-7">
                    <ClusterScatterSvg
                      points={labPoints}
                      mode={labAlgo}
                      assignments={
                        labAlgo === "kmeans" ? labKmModel.finalAssignments : labDbModel.labels
                      }
                      centroids={labAlgo === "kmeans" ? labKmModel.finalCentroids : undefined}
                      roles={labAlgo === "dbscan" ? labDbModel.roles : undefined}
                      neighborCounts={
                        labAlgo === "dbscan" ? labDbModel.neighborCounts : undefined
                      }
                      eps={labEps}
                      minPts={labMinPts}
                      title="K-Means vs DBSCAN 四大经典数据集对照舞台"
                    />
                    <p className="m-0 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs text-[var(--ws-color-text-secondary)]">
                      {CLUSTER_PRESET_META[labPreset].desc}
                    </p>
                  </div>

                  <div className="space-y-4 lg:col-span-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-[var(--ws-color-text-secondary)]">
                        同一数据集先记 K-Means 再记 DBSCAN，下方自动生成对照。
                      </span>
                      <ConceptTipPopover
                        label="K-Means vs DBSCAN 选型速查"
                        title="什么时候选 K-Means，什么时候选 DBSCAN？"
                        variant="tip"
                        align="right"
                      >
                        <p className="m-0">
                          <strong>球状/近似凸簇（含 RGB 提色）：</strong>选{" "}
                          <strong>K-Means++</strong>，配合肘部法则 + 轮廓系数{" "}
                          <MathFormula tex={String.raw`\bar{s}`} /> 定{" "}
                          <MathFormula tex={String.raw`K`} />。
                        </p>
                        <p className="m-0">
                          <strong>弯曲月牙 / 同心环 / 含离群噪点：</strong>选{" "}
                          <strong>DBSCAN</strong>，无需预设簇数且自动隔离噪点。
                        </p>
                        <p className="m-0">
                          <strong>高低变密度簇：</strong>固定{" "}
                          <MathFormula tex={String.raw`\varepsilon`} /> 的标准 DBSCAN 会失效，工程上改用变尺度算法（如 HDBSCAN / OPTICS）。
                        </p>
                      </ConceptTipPopover>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      {(Object.keys(CLUSTER_PRESET_META) as ClusterPresetKey[]).map((key) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            setLabPreset(key);
                            setLabK(key === "four_blobs" ? 4 : 2);
                          }}
                          className={cn(
                            "rounded-md border px-2 py-1.5 text-left text-xs font-medium",
                            labPreset === key
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {CLUSTER_PRESET_META[key].label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 text-xs">
                      {[
                        { key: "kmeans" as const, label: "K-Means" },
                        { key: "dbscan" as const, label: "DBSCAN" },
                      ].map((k) => (
                        <button
                          key={k.key}
                          type="button"
                          onClick={() => setLabAlgo(k.key)}
                          className={cn(
                            "rounded-md border py-1.5 font-medium",
                            labAlgo === k.key
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {k.label}
                        </button>
                      ))}
                    </div>

                    <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] p-3.5 text-xs">
                      {labAlgo === "kmeans" ? (
                        <>
                          <label className="block space-y-1">
                            <div className="flex justify-between">
                              <span>
                                簇数量 <MathFormula tex={String.raw`K`} />
                              </span>
                              <span className="font-mono tabular-nums">{labK}</span>
                            </div>
                            <input
                              type="range"
                              min="2"
                              max="7"
                              step="1"
                              value={labK}
                              onChange={(e) => setLabK(Number(e.target.value))}
                              className="w-full accent-[var(--ws-color-primary)]"
                            />
                          </label>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                { key: "bad_trap", label: "坏初始点" },
                                { key: "random", label: "纯随机" },
                                { key: "kmeans_pp", label: "K-Means++" },
                              ] as const
                            ).map((m) => (
                              <button
                                key={m.key}
                                type="button"
                                onClick={() => setLabInit(m.key)}
                                className={cn(
                                  "rounded border py-1 font-medium",
                                  labInit === m.key
                                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                    : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                                )}
                              >
                                {m.label}
                              </button>
                            ))}
                          </div>
                        </>
                      ) : (
                        <>
                          <label className="block space-y-1">
                            <div className="flex justify-between">
                              <span>
                                邻域半径 <MathFormula tex={String.raw`\varepsilon`} />
                              </span>
                              <span className="font-mono tabular-nums">{labEps}</span>
                            </div>
                            <input
                              type="range"
                              min="0.08"
                              max="0.65"
                              step="0.02"
                              value={labEps}
                              onChange={(e) => setLabEps(Number(e.target.value))}
                              className="w-full accent-[var(--ws-color-primary)]"
                            />
                          </label>
                          <label className="block space-y-1">
                            <div className="flex justify-between">
                              <span>
                                核心门槛 <MathFormula tex={String.raw`\text{MinPts}`} />
                              </span>
                              <span className="font-mono tabular-nums">{labMinPts}</span>
                            </div>
                            <input
                              type="range"
                              min="2"
                              max="8"
                              step="1"
                              value={labMinPts}
                              onChange={(e) => setLabMinPts(Number(e.target.value))}
                              className="w-full accent-[var(--ws-color-indigo)]"
                            />
                          </label>
                        </>
                      )}
                    </div>

                    {labPreset === "varied_density" && labAlgo === "dbscan" && (
                      <div className="rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] p-2.5 text-xs text-[var(--ws-color-text)]">
                        实验提示：把 <MathFormula tex={String.raw`\varepsilon`} /> 从 0.14 拉到 0.40 并分别入账，验证单一固定{" "}
                        <MathFormula tex={String.raw`\varepsilon`} /> 无法同时分出两簇。
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">簇数</div>
                        <div className="mt-1 text-base font-bold">
                          {labAlgo === "kmeans" ? labK : labDbModel.clusterCount}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          <MathFormula tex={String.raw`\text{ARI}`} />
                        </div>
                        <div className="mt-1 text-base font-bold text-[var(--ws-color-primary)]">
                          {labAlgo === "kmeans" ? labKmModel.ari : labDbModel.ari}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          轮廓系数 <MathFormula tex={String.raw`\bar{s}`} />
                        </div>
                        <div className="mt-1 text-base font-bold">
                          {labAlgo === "kmeans" ? labKmModel.silhouette : labDbModel.silhouette}
                        </div>
                      </div>
                    </div>

                    <Button type="button" onClick={handleLogLab} className="h-9 w-full gap-1.5 text-xs">
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      <span>记入聚类对照台账</span>
                    </Button>

                    {persisted.labLogs.length > 0 && (
                      <div className="space-y-2 border-t border-[var(--ws-color-border-secondary)] pt-3">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span>聚类对照台账（{persisted.labLogs.length}）</span>
                          <button
                            type="button"
                            onClick={() =>
                              setPersisted((prev) => ({
                                ...prev,
                                labLogs: [],
                                bestAri: undefined,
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
                                ARI {log.ari}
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
                  emptyHint="切换算法、数据集或参数后再记入 1 组，下方自动对比 ARI、轮廓系数、簇数与噪点数变化。"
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
                      浏览器 Python 已自动注入 <code className="font-mono">PHOTO_PIXELS</code>、
                      <code className="font-mono">CLUSTER_POINTS</code>（{explorePoints.length} 点）与{" "}
                      <code className="font-mono">VARIED_DENSITY_POINTS</code>，可直接浏览器实测！
                    </span>
                  }
                  buildSandboxScript={buildSandboxScript}
                  runChallengeLabel="运行并验证我的聚类代码"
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
              courseBadge="机器学习 · 第 7 课"
              lessonTitle="K-Means 与 DBSCAN：给校园风景照提 5 色主题色卡"
              cards={reportCards}
              sectionLabels={[
                "3D RGB 色云压缩 & K-Means++ / 轮廓刀锋发现",
                "为什么双月牙靠 DBSCAN 破局，而变密度簇暴露固定 ε 盲区？",
                "无监督学习思路总结与未来应用场景",
              ]}
              sectionPlaceholders={[
                "记录 RGB 空间压缩比、自选 5 颗种子 PK 与 K=3/4/5 轮廓刀锋差异……",
                "总结极端离群点劫持质心、k-距离定 ε 与高低双密度簇固定 ε 失败原因……",
                "写下你们想把聚类算法用在哪类无标签生活问题中……",
              ]}
              draft={persisted.reportDraft}
              onChangeDraft={(next) => setPersisted((prev) => ({ ...prev, reportDraft: next }))}
              onGenerateAutoDraft={generateAutoDraft}
              quizQuestions={CLUSTERING_QUIZ_QUESTIONS}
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
