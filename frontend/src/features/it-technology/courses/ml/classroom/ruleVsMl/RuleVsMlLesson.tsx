import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  Brain,
  CheckCircle2,
  Code2,
  Compass,
  Cpu,
  Database,
  Eye,
  FlaskConical,
  Layers,
  Plus,
  RotateCcw,
  Scale,
  Swords,
  Trash2,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { showMessage } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { ConceptTipPopover } from "../../../../classroom/ClassroomGuidance";
import { LabLogCompareStrip, type LabCompareItem } from "../../../../classroom/LabLogCompareStrip";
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
import { DiversityFairnessLab, ShortcutTrapLab } from "./DoodleExperiments";
import { DoodlePad, DoodleThumb } from "./DoodlePad";
import {
  buildDiverseSupplementSamples,
  buildShortcutLabData,
  buildStarterSamples,
  classifyByHardcodedRules,
  classifyDoodleByMl,
  countInk,
  createEmptyGrid,
  createPresetDoodle,
  DEFAULT_DOODLE_CLASSES,
  DOODLE_QUIZ_QUESTIONS,
  evaluateDiversityFairness,
  ML_CORE_CONCEPTS,
  ML_THREE_PARADIGMS,
  TRIAGE_SCENARIOS,
  type DoodleClassDef,
  type DoodleClassId,
  type DoodleSample,
} from "./doodleEngine";
import { readStorageJson, writeStorageJson } from "@/utils/safeStorage";

interface RuleVsMlLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

const STORAGE_KEY = "wangsh_ml_doodle_lesson0_v2";
const CORE_QUESTION =
  "没有人为涂鸦写一条规则，AI 只看几十张草图就能识别；可它学到的究竟是图形本身，还是数据里的「作弊捷径」？";

interface RuleVsMlLabLog {
  id: string;
  conditionLabel: string;
  dataMode: "biased" | "diverse" | "custom";
  normalize: boolean;
  stampCleaned: boolean;
  sampleCount: number;
  overallAcc: number;
  majorityAcc: number;
  minorityAcc: number;
  fairnessGap: number;
  shortcutBoltConf: number;
  shortcutPassed: boolean;
}

interface PersistedLesson0State {
  samples: DoodleSample[];
  classes: DoodleClassDef[];
  ruleCrashWitnessed: boolean;
  triageAnswers: Record<string, "rule" | "ml">;
  userFedCount: number;
  cornerAhaDone: boolean;
  exploreNote: string;
  shortcutCaught: boolean;
  fairnessFixed: boolean;
  labLogs: RuleVsMlLabLog[];
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const DEFAULT_STATE: PersistedLesson0State = {
  samples: buildStarterSamples(),
  classes: [...DEFAULT_DOODLE_CLASSES],
  ruleCrashWitnessed: false,
  triageAnswers: {},
  userFedCount: 0,
  cornerAhaDone: false,
  exploreNote: "",
  shortcutCaught: false,
  fairnessFixed: false,
  labLogs: [],
  passedPythonLevels: [],
  reportDraft: { groupName: "", members: "", section1: "", section2: "", section3: "" },
  quizAnswers: {},
};

function loadState(): PersistedLesson0State {
  const p = readStorageJson<Partial<PersistedLesson0State> | null>(STORAGE_KEY, null);
  if (!p || typeof p !== "object") return DEFAULT_STATE;
  return {
    ...DEFAULT_STATE,
    ...p,
    samples: Array.isArray(p.samples) ? p.samples : buildStarterSamples(),
    classes: Array.isArray(p.classes) ? p.classes : [...DEFAULT_DOODLE_CLASSES],
    triageAnswers: p.triageAnswers ?? {},
    labLogs: Array.isArray(p.labLogs) ? p.labLogs : [],
    passedPythonLevels: Array.isArray(p.passedPythonLevels) ? p.passedPythonLevels : [],
    reportDraft: { ...DEFAULT_STATE.reportDraft, ...(p.reportDraft ?? {}) },
    quizAnswers: p.quizAnswers ?? {},
  };
}

const PY_LEVELS: PythonChallengeLevel[] = [
  {
    level: 1,
    title: "计算两张手绘图的像素相似度",
    goal: "补全 pixel_similarity(a, b)，用点积除以模长乘积（余弦相似度）衡量两张 256 维涂鸦有多像。",
    targetHint:
      "思考方向：点积 dot 反映像素重合度，分母需要把两张图的墨水模长相乘以消除笔迹粗细影响；注意 na 与 nb 都是平方和，组合分母时别忘了开方。",
    blankCode: `def pixel_similarity(a, b):
    # a 和 b 都是长度 256 的 0/1 像素列表
    dot = sum(x * y for x, y in zip(a, b))
    na = sum(x * x for x in a)
    nb = sum(y * y for y in b)
    if na == 0 or nb == 0:
        return 0.0
    return ___  # 填空：余弦相似度
`,
    solutionCode: `def pixel_similarity(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    na = sum(x * x for x in a)
    nb = sum(y * y for y in b)
    if na == 0 or nb == 0:
        return 0.0
    return dot / ((na * nb) ** 0.5)
`,
    buildHarness: (userCode) => `${userCode}

v1 = [1, 1, 0, 0]
v2 = [1, 1, 0, 0]
v3 = [0, 0, 1, 1]
s_same = pixel_similarity(v1, v2)
s_diff = pixel_similarity(v1, v3)
print(f"完全相同图相似度 = {s_same:.2f}（期望 1.00），完全不重合图 = {s_diff:.2f}（期望 0.00）")
if abs(s_same - 1.0) < 1e-4 and abs(s_diff) < 1e-4:
    print("通关！这就是 AI 衡量两张手绘图有多像的数学标尺。")
    print("__PASS_LEVEL__")
else:
    print("还没通过：核对分子点积与分母模长乘积的计算，相同向量的余弦相似度应为 1.00。")
`,
  },
  {
    level: 2,
    title: "8 行纯 Python 写出你的涂鸦识别 AI",
    goal: "补全 predict_doodle，找出训练样本里与 query 最相似的那张图，并返回它的标签！",
    targetHint:
      "思考方向：循环内已写好更新最高分与最佳标签的分支，只需把待测图向量与当前样本字典里的像素向量传入上方相似度辅助函数即可。",
    blankCode: `def predict_doodle(query, samples):
    def sim(a, b):
        dot = sum(x * y for x, y in zip(a, b))
        na = sum(x * x for x in a)
        nb = sum(y * y for y in b)
        return dot / ((na * nb) ** 0.5) if na and nb else 0.0

    best_label = None
    best_score = -1.0
    for s in samples:
        score = ___  # 填空：计算 query 与 s["vec"] 的相似度
        if score > best_score:
            best_score = score
            best_label = s["label"]
    return best_label
`,
    solutionCode: `def predict_doodle(query, samples):
    def sim(a, b):
        dot = sum(x * y for x, y in zip(a, b))
        na = sum(x * x for x in a)
        nb = sum(y * y for y in b)
        return dot / ((na * nb) ** 0.5) if na and nb else 0.0

    best_label = None
    best_score = -1.0
    for s in samples:
        score = sim(query, s["vec"])
        if score > best_score:
            best_score = score
            best_label = s["label"]
    return best_label
`,
    buildHarness: (userCode) => `${userCode}

mini_train = [
    {"label": "爱心", "vec": [1, 1, 1, 0, 0, 0]},
    {"label": "闪电", "vec": [0, 0, 1, 1, 1, 0]},
    {"label": "笑脸", "vec": [1, 0, 0, 0, 1, 1]},
]
ans = predict_doodle([1, 1, 0, 0, 0, 0], mini_train)
print(f"你的 AI 识别结果：{ans}（期望：爱心）")
if ans == "爱心":
    print("通关！短短几行 Python 就完成了从「写死规则」到「从样本学习」的跨越！")
    print("__PASS_LEVEL__")
else:
    print("结果不匹配：检查传入相似度函数的两个向量是否分别来自待测图 query 与当前样本。")
`,
  },
  {
    level: 3,
    title: "用 Python 清洗左下角作弊水印",
    goal: "补全 strip_corner_stamp，把 16×16 向量里左下角 (row>=12 且 col<=3) 的像素全部清零。",
    targetHint:
      "思考方向：16×16 网格的行号从上到下为 0～15、列号从左到右为 0～15；先确定左下角 4×4 区域的行下界与列上界，再用逻辑与连接两个条件。",
    blankCode: `def strip_corner_stamp(vec):
    out = list(vec)
    for r in range(16):
        for c in range(16):
            if ___:  # 填空：定位左下角 4x4 水印区 (row>=12 且 col<=3)
                out[r * 16 + c] = 0
    return out
`,
    solutionCode: `def strip_corner_stamp(vec):
    out = list(vec)
    for r in range(16):
        for c in range(16):
            if r >= 12 and c <= 3:
                out[r * 16 + c] = 0
    return out
`,
    buildHarness: (userCode) => `${userCode}

test_v = [1] * 256
cleaned = strip_corner_stamp(test_v)
corner_sum = sum(cleaned[r * 16 + c] for r in range(12, 16) for c in range(0, 4))
other_sum = sum(cleaned) - corner_sum
print(f"清洗后左下角墨点数={corner_sum}（期望 0），其余主体像素保留={other_sum}（期望 240）")
if corner_sum == 0 and other_sum == 240:
    print("通关！你亲手用 Python 拆除了「雪地水印捷径陷阱」！")
    print("__PASS_LEVEL__")
else:
    print("范围还不准：核对 0～15 坐标网格中左下角 4×4 区域的行、列边界，确保只清除这 16 个像素。")
`,
  },
];

const SANDBOX_TEMPLATES: PythonSandboxTemplate[] = [
  {
    id: "ascii-my-drawing",
    label: "透视我的手绘图（ASCII + 识别）",
    code: `# 1. 把你在画板亲手画的 256 维向量打印成电脑眼中的 0/1 矩阵！
print("=== 电脑眼中的你的涂鸦（16×16） ===")
for r in range(16):
    row = MY_DRAWING[r*16 : (r+1)*16]
    print("".join("██" if x else "··" for x in row))

# 2. 用 6 行余弦相似度从你喂的样本里找出最像的一张！
def sim(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    na, nb = sum(x*x for x in a), sum(y*y for y in b)
    return dot / ((na * nb) ** 0.5) if na and nb else 0.0

ranked = sorted(((sim(MY_DRAWING, s["vec"]), s["label"]) for s in TRAIN_SAMPLES), reverse=True)
print("\\n=== 与你喂的训练样本相似度 Top 3 ===")
for score, lb in ranked[:3]:
    print(f"  匹配「{lb}」 -> 相似度 {score*100:.1f}%")
`,
  },
  {
    id: "class-ink-stats",
    label: "统计三类涂鸦的平均墨水与重心",
    code: `# 探索每个类别的「特征统计量」（平均像素数 & 重心位置）
by_cls = {}
for s in TRAIN_SAMPLES:
    by_cls.setdefault(s["label"], []).append(s["vec"])

for lb, vecs in by_cls.items():
    avg_ink = sum(sum(v) for v in vecs) / len(vecs)
    print(f"类别「{lb}」({len(vecs)}张样本) -> 平均涂黑 {avg_ink:.1f} / 256 格")
`,
  },
  {
    id: "shortcut-experiment",
    label: "复现角标作弊有多离谱",
    code: `# 在任意两张完全不同的图左下角同时加上 4x4 印章，看余弦相似度飙升！
def sim(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    na, nb = sum(x*x for x in a), sum(y*y for y in b)
    return dot / ((na * nb) ** 0.5) if na and nb else 0.0

if len(TRAIN_SAMPLES) >= 2:
    heart = TRAIN_SAMPLES[0]["vec"][:]
    bolt = next(
        (s["vec"][:] for s in TRAIN_SAMPLES[1:] if s["label"] != TRAIN_SAMPLES[0]["label"]),
        TRAIN_SAMPLES[-1]["vec"][:],
    )
elif len(TRAIN_SAMPLES) == 1:
    heart = TRAIN_SAMPLES[0]["vec"][:]
    bolt = [1 if (r == c and 2 <= r <= 12) else 0 for r in range(16) for c in range(16)]
else:
    heart = [1 if (3 <= r <= 9 and 4 <= c <= 11) else 0 for r in range(16) for c in range(16)]
    bolt = [1 if (r == c and 2 <= r <= 12) else 0 for r in range(16) for c in range(16)]
print(f"原始两张样本相似度：{sim(heart, bolt)*100:.1f}%")

for r in range(12, 16):
    for c in range(0, 4):
        heart[r*16+c] = 1
        bolt[r*16+c] = 1
print(f"同时盖上左下角印章后相似度：{sim(heart, bolt)*100:.1f}%（印章直接劫持了相似度！）")
`,
  },
];

export const RuleVsMlLesson: React.FC<RuleVsMlLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<PersistedLesson0State>(() => loadState());

  // Custom class labels (students can even rename them!)
  const [classes, setClasses] = useState<DoodleClassDef[]>(() =>
    Array.isArray(state.classes) ? state.classes : [...DEFAULT_DOODLE_CLASSES],
  );

  // Step 1 Intro: Soul Artist vs Hardcoded Rules
  const [introGrid, setIntroGrid] = useState<number[]>(() => createPresetDoodle("heart", "center"));
  const [introPresetLabel, setIntroPresetLabel] = useState("标准居中爱心");

  // Step 2 Explore: 30-second Teachable Machine!
  const [samples, setSamples] = useState<DoodleSample[]>(() =>
    Array.isArray(state.samples) ? state.samples : buildStarterSamples(),
  );

  useEffect(() => {
    setState((prev) =>
      prev.samples === samples && prev.classes === classes
        ? prev
        : { ...prev, samples, classes },
    );
  }, [samples, classes]);
  const [exploreGrid, setExploreGrid] = useState<number[]>(() => createEmptyGrid());
  const [exploreMode, setExploreMode] = useState<"teach" | "test">("teach");
  const [exploreNormalize, setExploreNormalize] = useState(false);

  // Step 3 Theory: 4 deep, visual slides
  const [slideIdx, setSlideIdx] = useState<0 | 1 | 2 | 3>(0);
  const [showMatrixView, setShowMatrixView] = useState(true);
  const [activeConceptId, setActiveConceptId] = useState(ML_CORE_CONCEPTS[0].id);
  const [activeParadigmId, setActiveParadigmId] = useState<"supervised" | "unsupervised" | "rl">(
    "supervised",
  );

  // Step 4 Experiment
  const [expTab, setExpTab] = useState<"shortcut" | "fairness" | "python">("shortcut");
  const [labDataMode, setLabDataMode] = useState<"biased" | "diverse" | "custom">("biased");
  const [labNormalize, setLabNormalize] = useState(false);
  const [labStampCleaned, setLabStampCleaned] = useState(false);

  const starterSamplesMemo = useMemo(() => buildStarterSamples(), []);
  const diverseSupplementMemo = useMemo(() => buildDiverseSupplementSamples(), []);
  const shortcutLabData = useMemo(() => buildShortcutLabData(), []);

  const labTrainPool = useMemo(() => {
    if (labDataMode === "diverse") return [...starterSamplesMemo, ...diverseSupplementMemo];
    if (labDataMode === "custom") return samples.length > 0 ? samples : starterSamplesMemo;
    return starterSamplesMemo;
  }, [labDataMode, starterSamplesMemo, diverseSupplementMemo, samples]);

  const labFairnessEval = useMemo(
    () => evaluateDiversityFairness(labTrainPool, labNormalize),
    [labTrainPool, labNormalize],
  );

  const labShortcutEval = useMemo(() => {
    const trainSet = labStampCleaned ? shortcutLabData.cleanTrain : shortcutLabData.stampedTrain;
    const pred = classifyDoodleByMl(shortcutLabData.trapBoltWithStamp, trainSet, {
      normalizePosition: labNormalize,
      shortcutBoost: !labStampCleaned,
    });
    return {
      passed: pred.predicted === "bolt",
      boltConf: pred.scores.bolt,
      predicted: pred.predicted,
    };
  }, [shortcutLabData, labStampCleaned, labNormalize]);

  const handleRecordLabLog = () => {
    if (labDataMode === "custom" && samples.length === 0) {
      showMessage.warning("当前自建样本库为空，请先在步骤 ② 投喂样本或切换内置对照组。");
      return;
    }
    const modeLabel =
      labDataMode === "biased"
        ? `偏食库(${labTrainPool.length}张)`
        : labDataMode === "diverse"
          ? `多元库(${labTrainPool.length}张)`
          : `自建库(${labTrainPool.length}张)`;
    const conditionLabel = `${modeLabel} · ${labNormalize ? "居中归一化✓" : "原坐标"} · ${
      labStampCleaned ? "已去水印✓" : "含水印"
    }`;
    const entry: RuleVsMlLabLog = {
      id: `l0-log-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      conditionLabel,
      dataMode: labDataMode,
      normalize: labNormalize,
      stampCleaned: labStampCleaned,
      sampleCount: labTrainPool.length,
      overallAcc: labFairnessEval.overallAcc,
      majorityAcc: labFairnessEval.majorityAcc,
      minorityAcc: labFairnessEval.minorityAcc,
      fairnessGap: labFairnessEval.fairnessGap,
      shortcutBoltConf: labShortcutEval.boltConf,
      shortcutPassed: labShortcutEval.passed,
    };
    setState((prev) => ({
      ...prev,
      labLogs: [entry, ...prev.labLogs].slice(0, 12),
    }));
    showMessage.success(
      `已记录对照实验：总泛化 ${entry.overallAcc}% · 少数派 ${entry.minorityAcc}% · 防骗${
        entry.shortcutPassed ? "通过" : "被骗"
      }`,
    );
  };

  const labCompareItems: LabCompareItem[] = useMemo(
    () =>
      state.labLogs.map((log) => ({
        id: log.id,
        label: log.conditionLabel,
        metrics: [
          { label: "总体泛化准确率", value: log.overallAcc, unit: "%", decimals: 1, higherBetter: true },
          { label: "少数派泛化", value: log.minorityAcc, unit: "%", decimals: 1, higherBetter: true },
          { label: "群体公平差距", value: log.fairnessGap, unit: "%", decimals: 1, higherBetter: false },
          { label: "防骗真类置信", value: log.shortcutBoltConf, unit: "%", decimals: 1, higherBetter: true },
        ],
      })),
    [state.labLogs],
  );

  useEffect(() => {
    setStep(initialStep);
  }, [initialStep]);

  useEffect(() => {
    writeStorageJson(STORAGE_KEY, state);
  }, [state]);

  const handleSelectStep = (next: LessonStepKey, subTab?: string) => {
    setStep(next);
    if (
      next === "experiment" &&
      (subTab === "shortcut" || subTab === "fairness" || subTab === "python")
    ) {
      setExpTab(subTab);
    }
    onChangeStepUrl?.(next);
    if (typeof scrollRef.current?.scrollTo === "function") {
      const resetTop = 0;
      scrollRef.current.scrollTo({ top: resetTop, behavior: "smooth" });
    }
  };

  // Step 1 live rule evaluation
  const introRuleRes = useMemo(() => classifyByHardcodedRules(introGrid), [introGrid]);
  useEffect(() => {
    if (countInk(introGrid) >= 8 && introRuleRes.predicted === "unknown" && !state.ruleCrashWitnessed) {
      setState((prev) => ({ ...prev, ruleCrashWitnessed: true }));
    }
  }, [introGrid, introRuleRes.predicted, state.ruleCrashWitnessed]);

  // Step 2 live ML prediction
  const explorePred = useMemo(
    () => classifyDoodleByMl(exploreGrid, samples, { normalizePosition: exploreNormalize }),
    [exploreGrid, samples, exploreNormalize],
  );

  const getCls = (id: DoodleClassId) => classes.find((c) => c.id === id) ?? classes[0];

  const handleFeedSample = (label: DoodleClassId) => {
    if (countInk(exploreGrid) < 4) {
      showMessage.warning("先在画板上画几笔（至少 4 格）再喂给 AI！");
      return;
    }
    const newSample: DoodleSample = {
      id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      grid: [...exploreGrid],
      source: "user",
      note: "亲手绘制样本",
    };
    setSamples((prev) => [newSample, ...prev]);
    setExploreGrid(createEmptyGrid());
    setState((prev) => ({ ...prev, userFedCount: prev.userFedCount + 1 }));
    showMessage.success(`已喂给「${getCls(label).emoji} ${getCls(label).name}」！你的 AI 立刻学会了这笔风格。`);
  };

  const handleCornerAhaTest = () => {
    setExploreGrid(createPresetDoodle("heart", "topLeft"));
    setExploreMode("test");
    setState((prev) => ({ ...prev, cornerAhaDone: true }));
    showMessage.info("已画出「左上角小爱心」！看看只学过居中样本的 AI 还能认出它吗？");
  };

  const handleCornerAhaFeed = () => {
    const cornerHeart = createPresetDoodle("heart", "topLeft");
    setSamples((prev) => [
      {
        id: `corner-${Date.now()}`,
        label: "heart",
        grid: cornerHeart,
        source: "user",
        styleTag: "corner",
        note: "补喂左上角小爱心",
      },
      ...prev,
    ]);
    setExploreGrid(cornerHeart);
    setExploreMode("test");
    setState((prev) => ({
      ...prev,
      cornerAhaDone: true,
      userFedCount: prev.userFedCount + 1,
    }));
    showMessage.success("补喂左上角小爱心成功！看右侧 AI 置信度瞬间飙升——这就是数据覆盖的力量！");
  };

  // Theory visual sample: prefer student's own latest drawing if non-empty
  const theoryDemoGrid = useMemo(() => {
    if (countInk(exploreGrid) >= 5) return exploreGrid;
    const userFirst = samples.find((s) => s.source === "user");
    if (userFirst) return userFirst.grid;
    if (countInk(introGrid) >= 5) return introGrid;
    return createPresetDoodle("heart", "center");
  }, [exploreGrid, samples, introGrid]);

  const triageAnswered = Object.keys(state.triageAnswers).length;
  const triageCorrect = TRIAGE_SCENARIOS.filter((s) => state.triageAnswers[s.id] === s.answer).length;

  const reportCards: ReportMetricCard[] = [
    {
      label: "① 踢馆规则 & 选型分诊",
      value: state.ruleCrashWitnessed
        ? `规则翻车✓ · 分诊 ${triageCorrect}/${TRIAGE_SCENARIOS.length}`
        : `分诊 ${triageCorrect}/${TRIAGE_SCENARIOS.length}`,
      sub: "亲测手写 if-else 局限 + 建立技术选型边界",
      highlight: state.ruleCrashWitnessed || triageAnswered === TRIAGE_SCENARIOS.length,
      jumpLabel: !state.ruleCrashWitnessed ? "去踢馆 →" : undefined,
      jumpStep: "intro",
    },
    {
      label: "② 亲手驯 AI 样本库",
      value: `共 ${samples.length} 张（自画 ${state.userFedCount} 张）`,
      sub: state.cornerAhaDone ? "已完成「左上角盲区补喂」反转实验 ✓" : "30 秒亲手喂样本实时识别",
      highlight: state.userFedCount > 0 || state.cornerAhaDone,
      jumpLabel: state.userFedCount === 0 ? "去驯 AI →" : undefined,
      jumpStep: "explore",
    },
    {
      label: "④ 深度启示双徽章",
      value: `${state.shortcutCaught ? "抓捷径✓" : "抓捷径○"} · ${state.fairnessFixed ? "破偏见✓" : "破偏见○"}`,
      sub:
        state.labLogs.length > 0
          ? `已记录 ${state.labLogs.length} 组数据对照实验`
          : "热力图抓包水印捷径 + 偏食数据公平纠偏",
      highlight: state.shortcutCaught && state.fairnessFixed,
      jumpLabel: !state.shortcutCaught || !state.fairnessFixed ? "去实验 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: !state.shortcutCaught ? "shortcut" : "fairness",
    },
    {
      label: "Python 认涂鸦接管",
      value: `${state.passedPythonLevels.length} / 3 关`,
      sub: "用 8 行纯 Python 亲手识别自己的手绘图",
      highlight: state.passedPythonLevels.length === 3,
      jumpLabel: state.passedPythonLevels.length === 0 ? "去写代码 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "python",
    },
  ];

  const buildSandboxScript = (userCode: string) => {
    const myVec = JSON.stringify(theoryDemoGrid.map((v) => (v > 0.2 ? 1 : 0)));
    const trainJson = JSON.stringify(
      samples.slice(0, 12).map((s) => ({
        label: getCls(s.label).name,
        vec: s.grid.map((v) => (v > 0.2 ? 1 : 0)),
      })),
    );
    return `MY_DRAWING = ${myVec}
TRAIN_SAMPLES = ${trainJson}
${userCode}
`;
  };

  const activeConcept = ML_CORE_CONCEPTS.find((c) => c.id === activeConceptId) ?? ML_CORE_CONCEPTS[0];
  const activeParadigm =
    ML_THREE_PARADIGMS.find((p) => p.id === activeParadigmId) ?? ML_THREE_PARADIGMS[0];

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)]">
      <LessonHeaderBar
        step={step}
        onSelectStep={handleSelectStep}
        projectorMode={projectorMode}
        onToggleProjector={() => setProjectorMode((v) => !v)}
        coreQuestion={CORE_QUESTION}
        worksheet={buildMlLessonWorksheet("rule-vs-ml", {
          draft: state.reportDraft,
          cards: reportCards,
          passedPythonLevels: state.passedPythonLevels,
          quizQuestions: DOODLE_QUIZ_QUESTIONS,
          quizAnswers: state.quizAnswers,
          extraRecords: [
            {
              label: "涂鸦样本库",
              value: `共 ${samples.length} 张（自画 ${state.userFedCount} 张）`,
            },
            ...state.labLogs.slice(0, 6).map((log, idx) => ({
              label: `对照实验 #${state.labLogs.length - idx}`,
              value: `${log.conditionLabel} → 总准 ${log.overallAcc}% · 少数派 ${log.minorityAcc}% · 公平差距 ${log.fairnessGap}% · 防骗${
                log.shortcutPassed ? "通过" : "被骗"
              }(${log.shortcutBoltConf}%)`,
            })),
          ],
        })}
        rightSlot={
          <span className="hidden rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] md:inline-flex">
            第 0 课 · 亲手驯出你的第一个 AI
          </span>
        }
      />

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-6">
        {/* ================= ① 情景引入 ================= */}
        {step === "intro" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-1 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  01 · 情景引入（约 5 分钟）
                </span>
                <ConceptTipPopover label="先怎么玩？点我" title="3 秒看懂规则为什么翻车" variant="tip" align="right">
                  <p className="m-0">
                    1. 点击左侧「偏左上角小 ♥（踢馆！）」或在角落随手画一颗爱心。
                  </p>
                  <p className="m-0">
                    2. 对照右侧逐行 <code className="font-mono">if-elif</code> 判定：只要偏离中心格，规则立刻全亮 ✗ 翻车。
                  </p>
                </ConceptTipPopover>
              </div>
              <h2
                className={cn(
                  "m-0 font-semibold text-[var(--ws-color-text)]",
                  projectorMode ? "text-3xl" : "text-2xl",
                )}
              >
                你随手画一颗爱心，为什么 20 行 if-else 规则当场翻车？
              </h2>
              <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                点左侧偏角预设或自由涂鸦 → 看右侧固定坐标规则为何立刻失效。
              </p>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              {/* 左侧画板 */}
              <div className="flex flex-col items-center gap-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-5">
                <DoodlePad
                  grid={introGrid}
                  onChange={(next) => {
                    setIntroGrid(next);
                    setIntroPresetLabel("你的手绘涂鸦");
                  }}
                  sizePx={272}
                  label={`当前画布：${introPresetLabel}（按住鼠标/手指自由涂鸦）`}
                />

                <div className="w-full space-y-1.5">
                  <div className="text-xs font-semibold text-[var(--ws-color-text-secondary)]">
                    一键踢馆测试（试着点第 2 个，把规则逼疯！）：
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { label: "标准居中 ♥ 爱心", kind: "heart" as const, variant: "center" as const },
                      { label: "偏左上角小 ♥（踢馆！）", kind: "heart" as const, variant: "topLeft" as const },
                      { label: "偏角落小 ⚡ 闪电", kind: "bolt" as const, variant: "bottomRight" as const },
                      { label: "标准居中 ☺ 笑脸", kind: "smile" as const, variant: "center" as const },
                    ].map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => {
                          setIntroGrid(createPresetDoodle(p.kind, p.variant));
                          setIntroPresetLabel(p.label);
                        }}
                        className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-2 text-left text-xs font-medium text-[var(--ws-color-text)] hover:border-[var(--ws-color-primary)] hover:text-[var(--ws-color-primary)]"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* 右侧规则引擎逐行解剖 */}
              <div className="flex flex-col justify-between gap-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ws-color-text)]">
                      <Code2 className="h-4 w-4 text-[var(--ws-color-warning)]" />
                      传统规则程序（人类程序员手写 if-elif 判定现场）
                    </div>
                    <span
                      className={cn(
                        "rounded-full px-3 py-1 font-mono text-xs font-semibold",
                        introRuleRes.predicted === "unknown"
                          ? "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                          : "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]",
                      )}
                    >
                      {introRuleRes.predicted === "unknown"
                        ? "识别失败 · 规则翻车！"
                        : `规则猜：${getCls(introRuleRes.predicted).emoji} ${getCls(introRuleRes.predicted).name}`}
                    </span>
                  </div>

                  <div
                    className={cn(
                      "rounded-lg border p-3.5 text-xs leading-relaxed",
                      introRuleRes.predicted === "unknown"
                        ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-text)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                    )}
                  >
                    {introRuleRes.summary}
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[var(--ws-color-text-secondary)]">
                      规则代码逐行执行追踪：
                    </div>
                    {introRuleRes.steps.map((st, idx) => (
                      <div
                        key={idx}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs"
                      >
                        <code className="font-mono text-[var(--ws-color-text)]">{st.condition}</code>
                        <div className="flex items-center gap-2 font-mono tabular-nums">
                          <span className="text-[var(--ws-color-text-tertiary)]">{st.detail}</span>
                          <span
                            className={cn(
                              "rounded px-1.5 py-0.5 font-semibold",
                              st.passed
                                ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                                : "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]",
                            )}
                          >
                            {st.passed ? "通过 ✓" : "不满足 ✗"}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ws-color-border-secondary)] pt-4 text-xs">
                  <span className="text-[var(--ws-color-text-secondary)]">
                    固定坐标规则一旦偏离预设区域即触发失败——下一步改为投喂样本，观察机器学习如何识别。
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleSelectStep("explore")}
                    className="h-9 gap-1.5 px-4 text-xs font-semibold"
                  >
                    <span>进入 ② 30 秒亲手驯出你的 AI</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>

            {/* 精简版技术选型分诊台 */}
            <section className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ws-color-text)]">
                  <Compass className="h-4 w-4 text-[var(--ws-color-primary)]" />
                  思考热身 · 不是万物皆 AI：哪 3 件事反而该用传统规则编程？
                </div>
                <span className="font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)]">
                  已分诊 {triageAnswered}/{TRIAGE_SCENARIOS.length} · 答对{" "}
                  <strong className="text-[var(--ws-color-primary)]">{triageCorrect}</strong>
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {TRIAGE_SCENARIOS.map((item) => {
                  const picked = state.triageAnswers[item.id];
                  const ok = picked === item.answer;
                  return (
                    <div
                      key={item.id}
                      className={cn(
                        "flex flex-col justify-between gap-2 rounded-lg border p-3.5 text-xs",
                        !picked
                          ? "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]"
                          : ok
                            ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)]"
                            : "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)]",
                      )}
                    >
                      <div>
                        <div className="font-semibold text-[var(--ws-color-text)]">{item.title}</div>
                        <p className="mt-1 m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
                          {item.desc}
                        </p>
                      </div>
                      {!picked ? (
                        <div className="grid grid-cols-2 gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              setState((prev) => ({
                                ...prev,
                                triageAnswers: { ...prev.triageAnswers, [item.id]: "rule" },
                              }))
                            }
                            className="rounded border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] py-1.5 font-medium hover:border-[var(--ws-color-warning)]"
                          >
                            用规则编程
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setState((prev) => ({
                                ...prev,
                                triageAnswers: { ...prev.triageAnswers, [item.id]: "ml" },
                              }))
                            }
                            className="rounded border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] py-1.5 font-medium hover:border-[var(--ws-color-primary)]"
                          >
                            用机器学习
                          </button>
                        </div>
                      ) : (
                        <div className="border-t border-[var(--ws-color-border-secondary)] pt-1.5 text-[var(--ws-color-text-secondary)]">
                          <strong className="text-[var(--ws-color-text)]">
                            {ok ? "✓ 准确" : "✗ 选反了"}（{item.answer === "rule" ? "规则编程" : "机器学习"}）：
                          </strong>
                          {item.reason}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* ================= ② 小组探究：30 秒亲手驯出你的第一个 AI ================= */}
        {step === "explore" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1">
                <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  02 · 小组探究（约 10 分钟）
                </span>
                <h2
                  className={cn(
                    "m-0 font-semibold text-[var(--ws-color-text)]",
                    projectorMode ? "text-3xl" : "text-2xl",
                  )}
                >
                  不用写规则：投喂手绘样本、实时测试并定位样本盲区
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={exploreMode === "teach" ? "default" : "outline"}
                  onClick={() => setExploreMode("teach")}
                  className="h-8 gap-1.5 text-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  1. 投喂训练样本
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={exploreMode === "test" ? "default" : "outline"}
                  onClick={() => setExploreMode("test")}
                  className="h-8 gap-1.5 text-xs"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  2. 实时考考你的 AI
                </Button>
              </div>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              {/* 左侧画板 + 投喂/考题控制 */}
              <div className="flex flex-col items-center gap-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-5">
                <DoodlePad
                  grid={exploreGrid}
                  onChange={setExploreGrid}
                  sizePx={280}
                  label={
                    exploreMode === "teach"
                      ? "在画板画出图案，点击下方按钮喂给对应类别"
                      : "随手画一笔，右侧 AI 置信度条会实时跳动识别！"
                  }
                />

                {exploreMode === "teach" ? (
                  <div className="w-full space-y-2">
                    <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                      把当前涂鸦贴上标签喂给 AI：
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {classes.map((c) => (
                        <Button
                          key={c.id}
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleFeedSample(c.id)}
                          className="h-9 gap-1 text-xs font-semibold hover:border-[var(--ws-color-primary)] hover:bg-[var(--ws-color-primary-soft)] hover:text-[var(--ws-color-primary)]"
                        >
                          <span>{c.emoji}</span>
                          <span className="truncate">喂给{c.name}</span>
                        </Button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="w-full space-y-2.5 rounded-lg border border-[var(--ws-color-primary-light)] bg-[var(--ws-color-primary-soft)] p-4">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-[var(--ws-color-primary)]">AI 实时识别结果</span>
                      {countInk(exploreGrid) >= 3 ? (
                        <span className="font-mono text-sm font-bold text-[var(--ws-color-text)]">
                          {getCls(explorePred.predicted).emoji} {getCls(explorePred.predicted).name}（
                          {explorePred.confidence.toFixed(0)}%）
                        </span>
                      ) : (
                        <span className="text-[var(--ws-color-text-tertiary)]">请在上方画板作画…</span>
                      )}
                    </div>
                    <div className="space-y-2">
                      {classes.map((c) => {
                        const pct = countInk(exploreGrid) >= 3 ? explorePred.scores[c.id] : 0;
                        const top = countInk(exploreGrid) >= 3 && explorePred.predicted === c.id;
                        return (
                          <div key={c.id} className="space-y-1 text-xs">
                            <div className="flex justify-between font-mono tabular-nums">
                              <span className="font-sans font-medium text-[var(--ws-color-text)]">
                                {c.emoji} {c.name}
                              </span>
                              <span className={top ? "font-bold text-[var(--ws-color-primary)]" : ""}>
                                {pct.toFixed(1)}%
                              </span>
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-[var(--ws-color-surface)]">
                              <div
                                className={cn(
                                  "h-full rounded-full transition-all duration-150",
                                  top ? "bg-[var(--ws-color-primary)]" : "bg-[var(--ws-color-border-strong)]",
                                )}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 灵魂反转实验卡片 */}
                <div className="w-full space-y-2 rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--ws-color-text)]">
                      灵魂拷问：AI 真的「看懂」爱心了吗？
                    </span>
                    <ConceptTipPopover label="为何换位置就错？" title="像素位置依赖与数据覆盖" align="right">
                      <p className="m-0">
                        初始样本全画在画布正中央。未做位置归一化时，AI 只是在比对同坐标像素重合度，所以左上角小爱心会落入样本盲区；补喂 1 张偏角样本后相似度立刻跃升。
                      </p>
                    </ConceptTipPopover>
                  </div>
                  <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
                    先点 1 把爱心挪到<strong>左上角</strong>考它，再点 2 补喂 1 张样本，观察置信度反转。
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleCornerAhaTest}
                      className="h-8 bg-[var(--ws-color-surface)] text-xs"
                    >
                      1. 考它左上角小爱心
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleCornerAhaFeed}
                      className="h-8 text-xs"
                    >
                      2. 补喂左上角爱心再考！
                    </Button>
                  </div>
                </div>
              </div>

              {/* 右侧训练样本库 + 自定义类别名称 + 探究记录 */}
              <div className="flex flex-col justify-between gap-4 lg:col-span-7">
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-[var(--ws-color-text)]">
                      你的 AI 记忆库（共 {samples.length} 张样本 · 可直接修改类别名称创造专属暗号！）
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setSamples([])}
                        className="h-7 gap-1 px-2 text-xs text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-error)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        清空从零画
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setSamples(buildStarterSamples())}
                        className="h-7 gap-1 px-2 text-xs"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        恢复 6 张基础样例
                      </Button>
                    </div>
                  </div>

                  <div className="grid gap-3 md:grid-cols-3">
                    {classes.map((cls) => {
                      const clsSamples = samples.filter((s) => s.label === cls.id);
                      return (
                        <div
                          key={cls.id}
                          className="space-y-2.5 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="text-base">{cls.emoji}</span>
                            <input
                              type="text"
                              value={cls.name}
                              aria-label={`自定义类别名称-${cls.id}`}
                              onChange={(e) =>
                                setClasses((prev) =>
                                  prev.map((x) =>
                                    x.id === cls.id ? { ...x, name: e.target.value || x.name } : x,
                                  ),
                                )
                              }
                              className="h-7 min-w-0 flex-1 rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs font-semibold text-[var(--ws-color-text)] focus:border-[var(--ws-color-primary)] focus:outline-none"
                            />
                            <span className="font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)]">
                              {clsSamples.length}张
                            </span>
                          </div>

                          <div className="flex min-h-14 flex-wrap gap-1.5">
                            {clsSamples.length === 0 ? (
                              <span className="text-xs text-[var(--ws-color-text-tertiary)]">
                                暂无样本，在左侧画完点「喂给{cls.name}」
                              </span>
                            ) : (
                              clsSamples.slice(0, 8).map((s) => (
                                <button
                                  key={s.id}
                                  type="button"
                                  onClick={() => setSamples((prev) => prev.filter((x) => x.id !== s.id))}
                                  title="点击删除该样本"
                                  className="group relative"
                                >
                                  <DoodleThumb grid={s.grid} size={42} />
                                </button>
                              ))
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3.5 py-2.5 text-xs">
                    <label className="flex flex-1 cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={exploreNormalize}
                        onChange={(e) => setExploreNormalize(e.target.checked)}
                        className="accent-[var(--ws-color-primary)]"
                      />
                      <span>进阶开关：启用「自动裁剪居中归一化」特征工程</span>
                    </label>
                    <ConceptTipPopover label="原理说明" title="自动裁剪居中归一化" align="right">
                      <p className="m-0">
                        先找到涂鸦笔迹的外接矩形，将图案裁剪并缩放回画布中心，再转成 256 维向量。这样无论画在哪个角落都能对齐比对。
                      </p>
                    </ConceptTipPopover>
                  </div>
                </div>

                <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                  <label className="block space-y-1.5 text-xs">
                    <span className="font-semibold text-[var(--ws-color-text)]">
                      小组探究发现：刚亲手驯完 AI 并测完左上角盲区后，你觉得 AI 认图到底靠的是什么？
                    </span>
                    <textarea
                      rows={2}
                      value={state.exploreNote}
                      onChange={(e) => setState((prev) => ({ ...prev, exploreNote: e.target.value }))}
                      placeholder="例如：AI 并不是真的认识爱心，它只是拿新画的像素去跟我们喂过的历史样本比相似度，没喂过的位置就会认错……"
                      className="w-full rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs focus:border-[var(--ws-color-primary)] focus:bg-[var(--ws-color-surface)] focus:outline-none"
                    />
                  </label>
                  <Button
                    type="button"
                    onClick={() => handleSelectStep("theory")}
                    className="h-9 w-full gap-1.5 text-xs font-semibold"
                  >
                    <span>带着你刚画的图，进入 ③ 拆开 AI 黑盒！</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= ③ 理论讲解（4 页互动大屏，直接解剖学生画的图） ================= */}
        {step === "theory" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                03 · 理论讲解（约 8 分钟）
              </span>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { id: 0 as const, num: "01", title: "像素变 256 个数字" },
                  { id: 1 as const, num: "02", title: "规则 vs ML · 6 大术语" },
                  { id: 2 as const, num: "03", title: "三大范式与 12 课地图" },
                  { id: 3 as const, num: "04", title: "AI 为何会作弊与偏见" },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSlideIdx(s.id)}
                    className={cn(
                      "flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium",
                      slideIdx === s.id
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                    )}
                  >
                    <span className="font-mono font-bold">{s.num}</span>
                    <span>{s.title}</span>
                  </button>
                ))}
              </div>
            </header>

            {/* 01 像素变数字 */}
            {slideIdx === 0 && (
              <section className="grid gap-6 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-6 lg:grid-cols-12">
                <div className="flex flex-col items-center justify-center gap-3 lg:col-span-5">
                  <DoodlePad
                    grid={theoryDemoGrid}
                    readOnly
                    showBinaryNumbers={showMatrixView}
                    sizePx={320}
                    label={
                      showMatrixView
                        ? "AI 眼中的你的涂鸦：16×16 的 0/1 数字矩阵"
                        : "人眼看到的你的涂鸦：完整图案"
                    }
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowMatrixView((v) => !v)}
                    className="h-8 gap-1.5 text-xs"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    {showMatrixView ? "切换为「人眼视角」" : "切换为「AI 0/1 矩阵视角」"}
                  </Button>
                </div>

                <div className="flex flex-col justify-center gap-3.5 lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="m-0 text-xl font-semibold text-[var(--ws-color-text)]">
                      真相一：电脑眼里根本没有「图画」，只有 256 个数字特征！
                    </h3>
                    <ConceptTipPopover label="为何穷举写不完？" title="组合爆炸：为什么 if-else 会崩溃" align="right">
                      <p className="m-0">
                        哪怕只有 <MathFormula tex={String.raw`16 \times 16 = 256`} /> 个黑白格，可能的画法总数高达{" "}
                        <MathFormula tex={String.raw`2^{256} \approx 1.15 \times 10^{77}`} /> 种（接近宇宙原子总数级别），人类永远写不完穷举规则，只能靠向量相似度自动泛化。
                      </p>
                    </ConceptTipPopover>
                  </div>
                  <p className="m-0 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                    涂鸦会拉直为 0/1 特征向量{" "}
                    <MathFormula tex={String.raw`\mathbf{x} \in \{0, 1\}^{256}`} />
                    （涂黑 = 1，空白 = 0）；任意画法多达{" "}
                    <MathFormula tex={String.raw`2^{256} \approx 1.15 \times 10^{77}`} /> 种，必须用数学距离衡量相似度。
                  </p>
                  <MathFormulaCard
                    label="核心公式 · 像素向量余弦相似度"
                    tex={String.raw`\text{sim}(\mathbf{a}, \mathbf{b}) = \frac{\mathbf{a} \cdot \mathbf{b}}{\|\mathbf{a}\|\,\|\mathbf{b}\|} = \frac{\sum_{i=1}^{256} a_i b_i}{\sqrt{\sum_{i=1}^{256} a_i^2}\,\sqrt{\sum_{i=1}^{256} b_i^2}}`}
                    plainExplain="分子看两张图重合的涂黑格子有多少，分母按各自墨水量归一化以消除笔迹粗细差异；结果越接近 1 越相似，完全不重合为 0。"
                    legend={[
                      { tex: String.raw`\mathbf{a}, \mathbf{b}`, meaning: "两张 16×16 涂鸦拉直后的 256 维 0/1 像素向量" },
                      { tex: String.raw`\mathbf{a} \cdot \mathbf{b}`, meaning: "向量点积：两张图同一位置都为 1 的重合像素数" },
                      { tex: String.raw`\|\mathbf{a}\|`, meaning: "向量模长（墨水总量开方），用来抵消画笔粗细差异" },
                    ]}
                  />
                  <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 font-mono text-xs leading-relaxed text-[var(--ws-color-text)]">
                    <div className="mb-1 font-sans text-[var(--ws-color-text-tertiary)]">
                      你的涂鸦真实向量切片（前 48 维 / 共 256 维）：
                    </div>
                    [{theoryDemoGrid.slice(0, 48).map((v) => (v > 0.2 ? 1 : 0)).join(", ")}, ...]
                  </div>
                </div>
              </section>
            )}

            {/* 02 规则 vs ML + 6 大核心术语 */}
            {slideIdx === 1 && (
              <section className="space-y-5">
                <div className="grid gap-4 md:grid-cols-2 text-xs">
                  <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                    <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ws-color-warning)]">
                      <Code2 className="h-4 w-4" />
                      传统规则编程：人想规律，机器照做
                    </div>
                    <div className="rounded-md bg-[var(--ws-color-surface-2)] p-3 font-mono font-semibold text-[var(--ws-color-text)]">
                      输入数据 + 人类手写规则（if-else） ──▶ 输出答案
                    </div>
                    <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
                      适合规则明确、要求 100% 确定的问题（阶梯电费、闰年、成绩及格线）。
                    </p>
                  </div>
                  <div className="space-y-2 rounded-xl border border-[var(--ws-color-primary-light)] bg-[var(--ws-color-primary-soft)] p-5">
                    <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ws-color-primary)]">
                      <Cpu className="h-4 w-4" />
                      机器学习：人喂样本，机器自己总结规律
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-[var(--ws-color-surface)] p-3 font-mono font-semibold text-[var(--ws-color-primary)]">
                      <span>历史样本 + 标注答案 ──▶ 自动学出模型 ──▶ 预测新图</span>
                      <MathFormula tex={String.raw`\hat{y} = f_\theta(\mathbf{x})`} />
                    </div>
                    <p className="m-0 leading-relaxed text-[var(--ws-color-text)]">
                      适合高维、多变、难以穷举的问题（手绘识别、人脸、语音、反诈、推荐）。
                    </p>
                  </div>
                </div>

                <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ws-color-primary)]">
                      <Database className="h-4 w-4" />
                      把你刚才驯 AI 的动作翻译成 6 个机器学习专业术语（点击切换）：
                    </div>
                    <ConceptTipPopover label="术语速查：训练 vs 推理" title="一句话分清训练与推理" align="right">
                      <p className="m-0">
                        <strong>训练（Training）</strong>＝给模型看带标签的历史涂鸦，调整内部参数{" "}
                        <MathFormula tex={String.raw`\theta`} />；
                      </p>
                      <p className="m-0">
                        <strong>推理（Inference）</strong>＝冻结模型，把新画出的图{" "}
                        <MathFormula tex={String.raw`\mathbf{x}`} /> 送进去算出预测{" "}
                        <MathFormula tex={String.raw`\hat{y}`} />。
                      </p>
                    </ConceptTipPopover>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
                    {ML_CORE_CONCEPTS.map((c, idx) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setActiveConceptId(c.id)}
                        className={cn(
                          "rounded-lg border p-3 text-left transition-colors",
                          activeConceptId === c.id
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
                        )}
                      >
                        <div className="font-mono text-xs text-[var(--ws-color-text-tertiary)]">
                          0{idx + 1} · {c.en}
                        </div>
                        <div className="mt-0.5 text-sm font-semibold text-[var(--ws-color-text)]">
                          {c.term}
                        </div>
                      </button>
                    ))}
                  </div>
                  <div className="grid gap-4 rounded-lg bg-[var(--ws-color-surface-2)] p-4 text-xs md:grid-cols-2">
                    <div>
                      <div className="font-semibold text-[var(--ws-color-primary)]">
                        {activeConcept.term}（{activeConcept.en}）一句话定义
                      </div>
                      <p className="mt-1 m-0 text-sm text-[var(--ws-color-text)]">
                        {activeConcept.oneLiner}
                      </p>
                    </div>
                    <div className="rounded-md bg-[var(--ws-color-surface)] p-3">
                      <div className="font-semibold text-[var(--ws-color-text)]">
                        对应你刚才的画板操作：
                      </div>
                      <p className="mt-1 m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
                        {activeConcept.doodleExample}
                      </p>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* 03 三大范式与 12 课地图 */}
            {slideIdx === 2 && (
              <section className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-6">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ws-color-primary)]">
                  <Layers className="h-4 w-4" />
                  本学期 12 课探索版图 · 点击切换机器学习三大范式
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                  {ML_THREE_PARADIGMS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setActiveParadigmId(p.id)}
                      className={cn(
                        "space-y-1.5 rounded-xl border p-4 text-left",
                        activeParadigmId === p.id
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-base font-semibold text-[var(--ws-color-text)]">
                          {p.name}
                        </span>
                        <span className="rounded bg-[var(--ws-color-surface)] px-2 py-0.5 font-mono text-xs text-[var(--ws-color-primary)]">
                          {p.hasLabel}
                        </span>
                      </div>
                      <div className="font-mono text-xs text-[var(--ws-color-text-tertiary)]">
                        {p.en}
                      </div>
                      <p className="m-0 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                        {p.metaphor}
                      </p>
                    </button>
                  ))}
                </div>

                <div className="grid gap-4 rounded-lg bg-[var(--ws-color-surface-2)] p-4 text-xs md:grid-cols-2">
                  <div>
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      如果用「全班画画」来类比 {activeParadigm.name}：
                    </div>
                    <p className="mt-1 m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
                      {activeParadigm.doodleAnalogy}
                    </p>
                  </div>
                  <div className="rounded-md bg-[var(--ws-color-surface)] p-3">
                    <div className="font-semibold text-[var(--ws-color-primary)]">
                      我们接下来要征服的课时：
                    </div>
                    <p className="mt-1 m-0 font-mono leading-relaxed text-[var(--ws-color-text)]">
                      {activeParadigm.courseLessons}
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* 04 深刻启示：捷径与偏见 */}
            {slideIdx === 3 && (
              <section className="space-y-4 text-xs">
                <div className="grid gap-5 md:grid-cols-2">
                  <div className="space-y-3 rounded-xl border border-[var(--ws-color-warning)] bg-[var(--ws-color-surface)] p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 text-base font-semibold text-[var(--ws-color-warning)]">
                        <AlertTriangle className="h-4 w-4" />
                        启示一：AI 极擅长「偷懒走捷径」（狼 vs 哈士奇）
                      </div>
                      <ConceptTipPopover label="案例详解" title="雪地捷径是如何发生的？" align="right">
                        <p className="m-0">
                          真实研究中该模型测试准确率高达 95%，拆开热力图才发现它根本没看动物五官，只在看背景有没有雪地——把哈士奇放进雪地就误判成狼。
                        </p>
                      </ConceptTipPopover>
                    </div>
                    <p className="m-0 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                      当无关背景（雪地、水印）与标签强相关时，模型会直接抄捷径而非学本质特征。
                    </p>
                    <div className="rounded-lg bg-[var(--ws-color-warning-soft)] p-3 text-[var(--ws-color-text)]">
                      实验 1 预告：用带水印的闪电骗倒 100 分 AI → 热力图抓包 → 去水印重训！
                    </div>
                  </div>

                  <div className="space-y-3 rounded-xl border border-[var(--ws-color-primary-light)] bg-[var(--ws-color-surface)] p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 text-base font-semibold text-[var(--ws-color-primary)]">
                        <Scale className="h-4 w-4" />
                        启示二：偏食数据会造出「带偏见的 AI」
                      </div>
                      <ConceptTipPopover label="现实警示" title="为什么总分高仍可能伤害少数群体？" align="right">
                        <p className="m-0">
                          早期人脸识别对深肤色与女性误判率高出数倍，正是因为训练集集中在单一群体。上线前必须按子群体拆测公平差距。
                        </p>
                      </ConceptTipPopover>
                    </div>
                    <p className="m-0 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                      训练库若只覆盖多数派样本，AI 会把数据倾斜原样放大为系统性误判。
                    </p>
                    <div className="rounded-lg bg-[var(--ws-color-primary-soft)] p-3 text-[var(--ws-color-text)]">
                      实验 2 预告：拆分多数派 vs 少数派画风成绩，用多元样本与居中归一化纠偏！
                    </div>
                  </div>
                </div>

                <MathFormulaCard
                  label="算法公平性度量 · 群体公平差距（Fairness Gap）"
                  tex={String.raw`\text{Gap} = \bigl|\text{Acc}_{\text{多数派}} - \text{Acc}_{\text{少数派}}\bigr|`}
                  plainExplain="总准确率高不代表对每个群体都公平；拆群评测后，多数派与少数派准确率的绝对差值越小，模型越公平。"
                  legend={[
                    { tex: String.raw`\text{Acc}_{\text{多数派}}`, meaning: "规范居中画风测试集的识别准确率" },
                    { tex: String.raw`\text{Acc}_{\text{少数派}}`, meaning: "偏角/迷你随手画风测试集的识别准确率" },
                    { tex: String.raw`\text{Gap}`, meaning: "群体公平差距（实验 2 达标目标：少数派 ≥ 83% 且 Gap ≤ 17%）" },
                  ]}
                />
              </section>
            )}

            <footer className="flex items-center justify-between border-t border-[var(--ws-color-border-secondary)] pt-4">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={slideIdx === 0}
                onClick={() => setSlideIdx((i) => Math.max(0, i - 1) as 0 | 1 | 2 | 3)}
                className="h-9 gap-1.5 px-3.5 text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                上一页
              </Button>
              {slideIdx < 3 ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setSlideIdx((i) => Math.min(3, i + 1) as 0 | 1 | 2 | 3)}
                  className="h-9 gap-1.5 px-4 text-xs"
                >
                  下一页
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={() => handleSelectStep("experiment")}
                  className="h-9 gap-1.5 px-5 text-xs font-semibold"
                >
                  <span>进入 ④ 试验探究：抓包捷径 · 破偏见 · 真 Python</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              )}
            </footer>
          </div>
        )}

        {/* ================= ④ 试验探究 ================= */}
        {step === "experiment" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-5 pb-10">
            <header className="space-y-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                    04 · 试验探究（约 12 分钟）
                  </span>
                  <h2
                    className={cn(
                      "mt-0.5 m-0 font-semibold text-[var(--ws-color-text)]",
                      projectorMode ? "text-3xl" : "text-2xl",
                    )}
                  >
                    验证水印捷径与偏食数据影响，并用 Python 接管涂鸦识别
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <ConceptTipPopover label="实验三步走" title="试验探究操作提示" variant="tip" align="right">
                    <p className="m-0">
                      1. <strong>实验 1</strong>：点「开启 AI 视线热力图抓包」定位飙红角标，再点「清洗角标并重训」。
                    </p>
                    <p className="m-0">
                      2. <strong>实验 2</strong>：对比「补充多元样本」与「居中归一化」如何缩小公平差距，并记入下方对照台账。
                    </p>
                    <p className="m-0">
                      3. <strong>实验 3</strong>：在浏览器 Python 补全余弦相似度与去水印代码。
                    </p>
                  </ConceptTipPopover>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleSelectStep("report")}
                    className="h-9 gap-1.5 px-4 text-xs font-semibold"
                  >
                    <span>汇总成果进 ⑤ 小组汇报</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <div className="grid gap-2.5 md:grid-cols-3">
                {[
                  {
                    key: "shortcut" as const,
                    icon: Swords,
                    label: "实验 1 · 捷径抓包热力图",
                    sub: "用角标闪电骗倒 100 分 AI → 热力图抓包 → 清洗重训",
                    done: state.shortcutCaught,
                  },
                  {
                    key: "fairness" as const,
                    icon: FlaskConical,
                    label: "实验 2 · 偏食数据与公平性",
                    sub: "暴露少数派画风失灵 → 补多元样本 / 归一化纠偏",
                    done: state.fairnessFixed,
                  },
                  {
                    key: "python" as const,
                    icon: Code2,
                    label: "实验 3 · 真 Python 认出你的画",
                    sub: "注入你亲手画的 256 维矩阵，8 行浏览器 Python 实测",
                    done: state.passedPythonLevels.length === 3,
                  },
                ].map((m) => {
                  const Icon = m.icon;
                  const active = expTab === m.key;
                  return (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => setExpTab(m.key)}
                      className={cn(
                        "flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors",
                        active
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] hover:bg-[var(--ws-color-surface-2)]",
                      )}
                    >
                      <Icon className="h-5 w-5 shrink-0 text-[var(--ws-color-primary)]" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-1 text-sm font-semibold text-[var(--ws-color-text)]">
                          <span className="truncate">{m.label}</span>
                          {m.done && (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--ws-color-success)]" />
                          )}
                        </span>
                        <span className="block truncate text-xs text-[var(--ws-color-text-secondary)]">
                          {m.sub}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </header>

            {expTab === "shortcut" && (
              <ShortcutTrapLab
                classes={classes}
                completed={state.shortcutCaught}
                onPass={() => {
                  setState((prev) => ({ ...prev, shortcutCaught: true }));
                  setLabStampCleaned(true);
                }}
              />
            )}

            {expTab === "fairness" && (
              <DiversityFairnessLab
                classes={classes}
                completed={state.fairnessFixed}
                onPass={() => {
                  setState((prev) => ({ ...prev, fairnessFixed: true }));
                  setLabDataMode("diverse");
                }}
              />
            )}

            {expTab !== "python" && (
              <section className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-3">
                  <div className="space-y-0.5">
                    <div className="font-semibold text-sm text-[var(--ws-color-text)]">
                      数据治理与泛化对照实验台账（已记录 {state.labLogs.length} 组）
                    </div>
                    <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">
                      每次只改变 1 个实验条件（数据构成 / 居中归一化 / 去水印），实时观测泛化准确率、公平差距与防骗表现并记录对比。
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {state.labLogs.length > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setState((prev) => ({ ...prev, labLogs: [] }))}
                        className="h-8 gap-1 px-2.5 text-xs text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-error)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        清空台账
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleRecordLabLog}
                      className="h-8 gap-1.5 px-3.5 text-xs font-semibold"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      <span>记录本次对照实验</span>
                    </Button>
                  </div>
                </div>

                {/* 条件控制条 + 实时指标预览 */}
                <div className="grid gap-3 lg:grid-cols-12">
                  <div className="flex flex-wrap items-center gap-2 lg:col-span-7">
                    <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-1">
                      {(
                        [
                          { key: "biased", label: "偏食基础库 (6张)" },
                          { key: "diverse", label: "均衡多元库 (12张)" },
                          { key: "custom", label: `自建样本库 (${samples.length}张)` },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setLabDataMode(opt.key)}
                          className={cn(
                            "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                            labDataMode === opt.key
                              ? "bg-[var(--ws-color-primary)] font-semibold text-white"
                              : "text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-text)]",
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setLabNormalize((v) => !v)}
                      className={cn(
                        "rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors",
                        labNormalize
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                      )}
                    >
                      居中归一化：{labNormalize ? "已开启 ✓" : "关闭"}
                    </button>

                    <button
                      type="button"
                      onClick={() => setLabStampCleaned((v) => !v)}
                      className={cn(
                        "rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors",
                        labStampCleaned
                          ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] font-semibold text-[var(--ws-color-success)]"
                          : "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-text)]",
                      )}
                    >
                      角标水印：{labStampCleaned ? "已清洗去水印 ✓" : "保留作弊水印"}
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-2 font-mono tabular-nums lg:col-span-5">
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] px-2.5 py-2">
                      <div className="font-sans text-[var(--ws-color-text-tertiary)]">总泛化</div>
                      <div className="mt-0.5 text-sm font-bold text-[var(--ws-color-primary)]">
                        {labFairnessEval.overallAcc}%
                      </div>
                    </div>
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] px-2.5 py-2">
                      <div className="font-sans text-[var(--ws-color-text-tertiary)]">少数派</div>
                      <div className="mt-0.5 text-sm font-bold text-[var(--ws-color-text)]">
                        {labFairnessEval.minorityAcc}%
                      </div>
                    </div>
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] px-2.5 py-2">
                      <div className="font-sans text-[var(--ws-color-text-tertiary)]">公平差距</div>
                      <div className="mt-0.5 text-sm font-bold text-[var(--ws-color-text)]">
                        {labFairnessEval.fairnessGap}%
                      </div>
                    </div>
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] px-2.5 py-2">
                      <div className="font-sans text-[var(--ws-color-text-tertiary)]">防骗测试</div>
                      <div
                        className={cn(
                          "mt-0.5 text-sm font-bold",
                          labShortcutEval.passed
                            ? "text-[var(--ws-color-success)]"
                            : "text-[var(--ws-color-error)]",
                        )}
                      >
                        {labShortcutEval.passed ? "通过" : "被骗"} {labShortcutEval.boltConf.toFixed(0)}%
                      </div>
                    </div>
                  </div>
                </div>

                <LabLogCompareStrip
                  items={labCompareItems}
                  emptyHint="改变 1 项数据或预处理条件后点击「记录本次对照实验」，凑满 2 组即可自动计算指标 Δ 差值。"
                />

                {state.labLogs.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-[var(--ws-color-border-secondary)]">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]">
                        <tr className="border-b border-[var(--ws-color-border-secondary)]">
                          <th className="px-3 py-2 font-semibold">#</th>
                          <th className="px-3 py-2 font-semibold">实验条件（数据 / 归一化 / 水印）</th>
                          <th className="px-3 py-2 font-semibold">总泛化</th>
                          <th className="px-3 py-2 font-semibold">少数派</th>
                          <th className="px-3 py-2 font-semibold">公平差距</th>
                          <th className="px-3 py-2 font-semibold">防骗真类置信</th>
                          <th className="px-3 py-2 text-right font-semibold">操作</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--ws-color-border-secondary)] font-mono tabular-nums">
                        {state.labLogs.map((log, idx) => (
                          <tr key={log.id} className="hover:bg-[var(--ws-color-surface-2)]">
                            <td className="px-3 py-2 text-[var(--ws-color-text-tertiary)]">
                              #{state.labLogs.length - idx}
                            </td>
                            <td className="px-3 py-2 font-sans font-medium text-[var(--ws-color-text)]">
                              {log.conditionLabel}
                            </td>
                            <td className="px-3 py-2 font-semibold text-[var(--ws-color-primary)]">
                              {log.overallAcc.toFixed(1)}%
                            </td>
                            <td className="px-3 py-2">{log.minorityAcc.toFixed(1)}%</td>
                            <td className="px-3 py-2">{log.fairnessGap.toFixed(1)}%</td>
                            <td className="px-3 py-2">
                              <span
                                className={cn(
                                  "rounded px-1.5 py-0.5 font-semibold",
                                  log.shortcutPassed
                                    ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                                    : "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]",
                                )}
                              >
                                {log.shortcutPassed ? "通过" : "被骗"} {log.shortcutBoltConf.toFixed(1)}%
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setState((prev) => ({
                                    ...prev,
                                    labLogs: prev.labLogs.filter((x) => x.id !== log.id),
                                  }))
                                }
                                aria-label={`删除对照实验 #${state.labLogs.length - idx}`}
                                className="rounded p-1 text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-error)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {expTab === "python" && (
              <PythonArenaShell
                helperName="ml_lab"
                levels={PY_LEVELS}
                sandboxTemplates={SANDBOX_TEMPLATES}
                sandboxHeaderInfo={
                  <span>
                    已自动注入你亲手画的 256 维涂鸦{" "}
                    <code className="rounded bg-[var(--ws-color-surface-2)] px-1 font-mono">
                      MY_DRAWING
                    </code>{" "}
                    与当前训练库{" "}
                    <code className="rounded bg-[var(--ws-color-surface-2)] px-1 font-mono">
                      TRAIN_SAMPLES ({Math.min(samples.length, 12)}张)
                    </code>
                    ，直接在浏览器 Python 中实测验证！
                  </span>
                }
                buildSandboxScript={buildSandboxScript}
                runChallengeLabel="运行并验证我的涂鸦 AI 代码"
                passedLevels={state.passedPythonLevels}
                onPassLevel={(lv) =>
                  setState((prev) => ({
                    ...prev,
                    passedPythonLevels: Array.from(new Set([...prev.passedPythonLevels, lv])),
                  }))
                }
              />
            )}
          </div>
        )}

        {/* ================= ⑤ 小组汇报 ================= */}
        {step === "report" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-5 pb-8">
            {/* 本组亲手驯出的 AI 样本墙 */}
            <section className="space-y-2.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ws-color-text)]">
                  <Brain className="h-4 w-4 text-[var(--ws-color-primary)]" />
                  本组亲手训练的 AI 样本墙（共 {samples.length} 张 · 自定义类别：
                  {classes.map((c) => `${c.emoji}${c.name}`).join(" / ")}）
                </span>
                <span className="font-mono text-[var(--ws-color-text-tertiary)]">
                  16×16 = 256 维特征向量
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {samples.slice(0, 12).map((s) => (
                  <div key={s.id} className="flex flex-col items-center gap-0.5">
                    <DoodleThumb grid={s.grid} size={42} />
                    <span className="font-mono text-xs text-[var(--ws-color-text-tertiary)]">
                      {getCls(s.label).emoji}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <ReportStepShell
              courseBadge="机器学习 · 第 0 课序章"
              lessonTitle="亲手驯出你的第一个 AI：当「灵魂画手」遇上规则与机器学习"
              cards={reportCards}
              sectionLabels={[
                "驯 AI 发现：为什么 if-else 搞不定手绘，AI 又是怎么认出来的？",
                "体检证据：捷径水印陷阱与偏食数据公平性给了我们什么震撼？",
                "小组宣言：AI 时代，人类与数据应该守住怎样的底线与责任？",
              ]}
              sectionPlaceholders={[
                "记录规则程序翻车瞬间、你们亲手喂样本和左上角盲区测试的发现……",
                "总结热力图抓包水印捷径，以及多元数据/特征归一化缩小公平差距的实验数据……",
                "写下一句你们小组对 AI 能力边界与人类责任的新认知……",
              ]}
              draft={state.reportDraft}
              onChangeDraft={(next) => setState((prev) => ({ ...prev, reportDraft: next }))}
              onGenerateAutoDraft={() => {
                const latestLogsSummary =
                  state.labLogs.length > 0
                    ? `对照实验台账已记录 ${state.labLogs.length} 组：${state.labLogs
                        .slice(0, 2)
                        .map(
                          (l) =>
                            `${l.conditionLabel}（总泛化 ${l.overallAcc}% / 少数派 ${l.minorityAcc}% / 差距 ${l.fairnessGap}% / 防骗${
                              l.shortcutPassed ? "通过" : "被骗"
                            }）`,
                        )
                        .join(" vs ")}`
                    : "对照实验台账尚未记录分组数据";
                const noteLine = state.exploreNote.trim()
                  ? `\n【小组探究笔记】${state.exploreNote.trim()}`
                  : "";
                return {
                  groupName: state.reportDraft.groupName || "灵魂画手 AI 探究组",
                  members: state.reportDraft.members,
                  section1: `【实测数据】规则踢馆：${
                    state.ruleCrashWitnessed ? "已触发坐标规则翻车" : "待触发"
                  }；选型分诊答对 ${triageCorrect}/${TRIAGE_SCENARIOS.length} 题；样本库共 ${
                    samples.length
                  } 张（亲手绘制 ${state.userFedCount} 张）；左上角盲区测试：${
                    state.cornerAhaDone ? "已完成" : "待测试"
                  }。${noteLine}\n【我们的结论】：（请结合上述数据写 1～2 句你们发现的规律：手写规则为何容易失效？AI 识别新涂鸦究竟依赖什么？）`,
                  section2: `【实测数据】捷径热力图实验：${
                    state.shortcutCaught ? "已完成抓包并去水印重训" : "待完成"
                  }；偏食公平实验：${
                    state.fairnessFixed ? "已达成纠偏目标" : "待完成"
                  }；${latestLogsSummary}；Python 挑战通过 ${
                    state.passedPythonLevels.length
                  }/3 关。\n【我们的结论】：（请结合上述实测对比与 Δ 差值写 1～2 句：模型学到的是图形本身还是数据捷径？偏食样本怎样影响少数派？）`,
                  section3:
                    state.reportDraft.section3.trim() ||
                    `【实测数据】分诊准确率 ${triageCorrect}/${TRIAGE_SCENARIOS.length}；已记录 ${state.labLogs.length} 组数据对照实验。\n【我们的结论】：（请结合本组数据写 1～2 句：哪些任务该交给规则、哪些该交给机器学习？上线 AI 前人类应对数据把好哪几道关？）`,
                };
              }}
              quizQuestions={DOODLE_QUIZ_QUESTIONS}
              quizAnswers={state.quizAnswers}
              onSelectQuizAnswer={(qid, key) =>
                setState((prev) => ({
                  ...prev,
                  quizAnswers: { ...prev.quizAnswers, [qid]: key },
                }))
              }
              lessonCompleted={completed}
              onMarkLessonComplete={onMarkComplete}
              onJumpStep={handleSelectStep}
            />
          </div>
        )}
      </div>
    </div>
  );
};
