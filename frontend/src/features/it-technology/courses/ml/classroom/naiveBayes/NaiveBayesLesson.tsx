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
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Shuffle,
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
  computeAlphaSweep,
  DEFAULT_SMS_CORPUS,
  DISGUISE_BASE_SMS,
  DISGUISE_FILLER_TOKENS,
  DISGUISE_PATCH_SAMPLES,
  evaluateSmsCorpus,
  extractLexiconSpectrum,
  NAIVE_BAYES_QUIZ_QUESTIONS,
  NB_PK_ROUNDS,
  NEGATION_TRAP_SMS,
  POISON_SAMPLES,
  scoreSmsWithNaiveBayes,
  tokenizeSms,
  traceBayesianSteps,
  type NbLabLog,
  type SmsLabel,
  type SmsSample,
} from "./naiveBayesEngine";
import {
  AlphaSmoothingCurveSvg,
  BayesianTrajectorySvg,
  LexiconOddsSvg,
  NbMiniConfusionMatrix,
} from "./NaiveBayesVisuals";
import { WordSuspicionView } from "./WordSuspicionView";
import { readStorageJson, writeStorageJson } from "@/utils/safeStorage";

interface NaiveBayesLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

const STORAGE_KEY = "wangsh_ml_nb_classroom_v1";

interface PersistedNbState {
  pkPlayed: boolean;
  pkHumanCorrect: number;
  pkAiCorrect: number;
  exploreGuess: string;
  zeroProbFixed: boolean;
  disguiseBlocked: boolean;
  labLogs: NbLabLog[];
  bestRecall?: number;
  bestAccuracy?: number;
  bestSummary?: string;
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const DEFAULT_STATE: PersistedNbState = {
  pkPlayed: false,
  pkHumanCorrect: 0,
  pkAiCorrect: 0,
  exploreGuess: "",
  zeroProbFixed: false,
  disguiseBlocked: false,
  labLogs: [],
  passedPythonLevels: [],
  reportDraft: { groupName: "", members: "", section1: "", section2: "", section3: "" },
  quizAnswers: {},
};

function loadState(): PersistedNbState {
  const parsed = readStorageJson<Partial<PersistedNbState> | null>(STORAGE_KEY, null);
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

const ZERO_PROB_ATTACK_SMS = "恭喜 中奖 免费领取 蓝牙耳机 点击链接 立刻转账";
const CHAIN_DEMO_SMS = "班主任 教务处 通知 明天 上课 前 扫码 补交 学杂费 立刻转账";
const CORE_QUESTION =
  "只统计每个词出现的概率就能拦截诈骗短信——一旦遇到从未见过的生词或「不要点击」这类否定句，朴素贝叶斯为何会失灵？";

const PY_LEVELS: PythonChallengeLevel[] = [
  {
    level: 1,
    title: "实现拉普拉斯平滑条件概率",
    goal: "补全 cond_prob 函数，让未出现的生词也能返回大于 0 的平滑概率。",
    targetHint:
      "思考分子与分母如何同步平滑：分子给当前词频补上一份虚拟计数 alpha，分母在总词数基础上为词表中所有词（共 vocab_size 个）各补一份 alpha，以保持概率和为 1。",
    blankCode: `def cond_prob(count, total_words, vocab_size, alpha=1.0):
    # 任务：返回带拉普拉斯平滑的条件概率
    return ___
`,
    solutionCode: `def cond_prob(count, total_words, vocab_size, alpha=1.0):
    return (count + alpha) / (total_words + alpha * vocab_size)
`,
    buildHarness: (userCode) => `${userCode}

p_unseen = cond_prob(0, 20, 10, alpha=1.0)
p_seen = cond_prob(4, 20, 10, alpha=1.0)
print(f"生词概率={p_unseen:.4f}（期望 0.0333），高频词概率={p_seen:.4f}（期望 0.1667）")
if abs(p_unseen - 1/30) < 1e-4 and abs(p_seen - 5/30) < 1e-4:
    print("通关！拉普拉斯平滑成功为生词保底，避免连乘归零。")
    print("__PASS_LEVEL__")
else:
    print("结果尚未匹配：请对照平滑思路，检查分子是否补上了虚拟计数，分母是否同步计入了整个词表的平滑总量。")
`,
  },
  {
    level: 2,
    title: "用对数相加替代连乘防下溢",
    goal: "补全 log_score，累加每个词的平滑概率对数来给类别打分。",
    targetHint:
      "循环内已算好当前词的平滑概率 p，利用对数把连乘化为逐词累加：调用 math 模块的自然对数函数把 p 转换为对数分后加到 score。",
    blankCode: `import math

def log_score(tokens, counts, total, vocab_size, prior, alpha=1.0):
    score = math.log(prior)
    for tok in tokens:
        p = (counts.get(tok, 0) + alpha) / (total + alpha * vocab_size)
        score += ___  # 填空：对 p 取自然对数
    return score
`,
    solutionCode: `import math

def log_score(tokens, counts, total, vocab_size, prior, alpha=1.0):
    score = math.log(prior)
    for tok in tokens:
        p = (counts.get(tok, 0) + alpha) / (total + alpha * vocab_size)
        score += math.log(p)
    return score
`,
    buildHarness: (userCode) => `${userCode}

s_spam = log_score(["中奖", "蓝牙耳机", "转账"], {"中奖": 3, "转账": 4}, 20, 10, 0.5, alpha=1.0)
s_ham = log_score(["中奖", "蓝牙耳机", "转账"], {"上课": 5, "作业": 4}, 20, 10, 0.5, alpha=1.0)
print(f"诈骗对数分={s_spam:.2f} vs 正常对数分={s_ham:.2f}")
if s_spam > s_ham and abs(s_spam - (math.log(0.5) + math.log(4/30) + math.log(1/30) + math.log(5/30))) < 1e-4:
    print("通关！对数相加不仅数值更稳，还把连乘变成了直观的逐词加减分。")
    print("__PASS_LEVEL__")
else:
    print("得分尚未匹配：请确认是否对每个词的平滑概率 p 取自然对数后再累加。")
`,
  },
  {
    level: 3,
    title: "修复生词零概率：守住反诈防火墙",
    goal: "将 ALPHA 从 0 调整为合适的正数，使包含生词「蓝牙耳机」的诈骗短信被成功拦截。",
    targetHint:
      "观察输出中诈骗得分归零的原因：生词计数为 0 时，需要为所有词设定一个正数平滑保底，同时避免数值过大稀释关键词区分度。",
    blankCode: `# 当前 ALPHA=0 会在生词处归零翻车，请修改它：
ALPHA = 0.0
`,
    solutionCode: `ALPHA = 1.0
`,
    buildHarness: (userCode) => `${userCode}

spam_counts = {"恭喜": 2, "中奖": 3, "免费领取": 2, "点击链接": 4, "立刻转账": 4}
ham_counts = {"班主任": 4, "通知": 4, "明天": 4, "上课": 3, "作业": 3}
vocab = set(spam_counts) | set(ham_counts)
tokens = ["恭喜", "中奖", "蓝牙耳机", "点击链接", "立刻转账"]

p_spam = 0.5
p_ham = 0.5
for t in tokens:
    p_spam *= (spam_counts.get(t, 0) + ALPHA) / (sum(spam_counts.values()) + ALPHA * len(vocab))
    p_ham *= (ham_counts.get(t, 0) + ALPHA) / (sum(ham_counts.values()) + ALPHA * len(vocab))

print(f"ALPHA={ALPHA} -> 诈骗得分={p_spam:.2e}, 正常得分={p_ham:.2e}")
if p_spam > p_ham and p_spam > 0:
    print("通关！生词零概率雪崩已修复，诈骗短信被精准拦截。")
    print("__PASS_LEVEL__")
else:
    print("防火墙仍未拦下诈骗短信：观察当前 ALPHA 下生词概率为何归零，思考该如何给未见词设定正数平滑保底。")
`,
  },
];

const SANDBOX_TEMPLATES: PythonSandboxTemplate[] = [
  {
    id: "custom-sms",
    label: "自定义短信逐词打分",
    code: `import math

TEST_SMS = ["恭喜", "中奖", "免费领取", "蓝牙耳机", "点击链接", "立刻转账"]
ALPHA = 1.0

spam_total = sum(SPAM_COUNTS.values())
ham_total = sum(HAM_COUNTS.values())
V = len(set(SPAM_COUNTS) | set(HAM_COUNTS))
prior_spam = max(1e-6, SPAM_DOCS / max(1, SPAM_DOCS + HAM_DOCS))
prior_ham = max(1e-6, HAM_DOCS / max(1, SPAM_DOCS + HAM_DOCS))

ls, lh = math.log(prior_spam), math.log(prior_ham)
for tok in TEST_SMS:
    ps = (SPAM_COUNTS.get(tok, 0) + ALPHA) / (spam_total + ALPHA * V)
    ph = (HAM_COUNTS.get(tok, 0) + ALPHA) / (ham_total + ALPHA * V)
    diff = math.log(ps / ph)
    ls += math.log(ps)
    lh += math.log(ph)
    print(f"词「{tok}」: 诈频={SPAM_COUNTS.get(tok,0)} 正频={HAM_COUNTS.get(tok,0)} -> 嫌疑贡献 {diff:+.2f}")

prob = 1 / (1 + math.exp(lh - ls))
print(f"\\n综合判定：{'【拦截·诈骗】' if prob >= 0.5 else '【放行·正常】'}（诈骗概率 {prob*100:.1f}%）")
`,
  },
  {
    id: "alpha-sweep",
    label: "对比不同平滑系数 α",
    code: `import math

sms = ["恭喜", "中奖", "免费领取", "蓝牙耳机", "点击链接", "立刻转账"]
spam_total = sum(SPAM_COUNTS.values())
ham_total = sum(HAM_COUNTS.values())
V = len(set(SPAM_COUNTS) | set(HAM_COUNTS))
prior_spam = max(1e-6, SPAM_DOCS / max(1, SPAM_DOCS + HAM_DOCS))
prior_ham = max(1e-6, HAM_DOCS / max(1, SPAM_DOCS + HAM_DOCS))

for alpha in [0.1, 0.5, 1.0, 2.0, 10.0, 40.0]:
    ls = math.log(prior_spam) + sum(math.log((SPAM_COUNTS.get(t, 0) + alpha) / (spam_total + alpha * V)) for t in sms)
    lh = math.log(prior_ham) + sum(math.log((HAM_COUNTS.get(t, 0) + alpha) / (ham_total + alpha * V)) for t in sms)
    prob = 1 / (1 + math.exp(lh - ls))
    print(f"ALPHA={alpha:<4} -> 诈骗概率 {prob*100:5.1f}%")
`,
  },
  {
    id: "red-team",
    label: "红队尝试伪装绕过",
    code: `import math

# 红队实验：在诈骗短信里硬塞一堆正常词，看看能不能骗过防火墙！
disguised = ["班主任", "教务处", "通知", "明天", "下午", "上课", "点击链接", "立刻转账"]
spam_total = sum(SPAM_COUNTS.values())
ham_total = sum(HAM_COUNTS.values())
V = len(set(SPAM_COUNTS) | set(HAM_COUNTS))
prior_spam = max(1e-6, SPAM_DOCS / max(1, SPAM_DOCS + HAM_DOCS))
prior_ham = max(1e-6, HAM_DOCS / max(1, SPAM_DOCS + HAM_DOCS))

ls = math.log(prior_spam) + sum(math.log((SPAM_COUNTS.get(t, 0) + 1) / (spam_total + V)) for t in disguised)
lh = math.log(prior_ham) + sum(math.log((HAM_COUNTS.get(t, 0) + 1) / (ham_total + V)) for t in disguised)
prob = 1 / (1 + math.exp(lh - ls))
print("伪装短信：", " ".join(disguised))
print(f"被伪装稀释后的诈骗概率：{prob*100:.1f}% -> {'拦截成功' if prob >= 0.5 else '被红队绕过！'}")
`,
  },
  {
    id: "prior-and-alpha",
    label: "α 过度平滑与先验概率实验",
    code: `import math

# 观察先验 P(诈骗) 从 0.1 升到 0.9 对「模糊通知」裁决的影响
ambiguous = ["通知", "明天", "领取", "校园卡", "扫码"]
spam_total = sum(SPAM_COUNTS.values())
ham_total = sum(HAM_COUNTS.values())
V = len(set(SPAM_COUNTS) | set(HAM_COUNTS))

for prior_s in [0.1, 0.3, 0.5, 0.8, 0.9]:
    ls = math.log(prior_s) + sum(math.log((SPAM_COUNTS.get(t, 0) + 1) / (spam_total + V)) for t in ambiguous)
    lh = math.log(1 - prior_s) + sum(math.log((HAM_COUNTS.get(t, 0) + 1) / (ham_total + V)) for t in ambiguous)
    prob = 1 / (1 + math.exp(lh - ls))
    print(f"先验 P(诈)={prior_s:.1f} -> 后验诈骗概率 {prob*100:5.1f}%")
`,
  },
];

export const NaiveBayesLesson: React.FC<NaiveBayesLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const [persisted, setPersisted] = useState<PersistedNbState>(() => loadState());

  // Step 1 Intro PK
  const [pkIdx, setPkIdx] = useState(0);
  const [pkHistory, setPkHistory] = useState<
    { id: string; actual: SmsLabel; human: SmsLabel; ai: SmsLabel; aiProb: number; explain: string }[]
  >([]);

  // Step 2 Explore: live editable training corpus + test SMS + alpha + prior + poison
  const [corpus, setCorpus] = useState<SmsSample[]>(() => DEFAULT_SMS_CORPUS);
  const [exploreSms, setExploreSms] = useState(
    "恭喜中奖！点击链接免费领取校园奖学金，请先立刻转账认证。",
  );
  const [exploreAlpha, setExploreAlpha] = useState<number>(1.0);
  const [explorePrior, setExplorePrior] = useState<number>(0.5);
  const [poisonEnabled, setPoisonEnabled] = useState<boolean>(false);
  const [shuffleNotice, setShuffleNotice] = useState<string>("");
  const [newTrainText, setNewTrainText] = useState("");
  const [newTrainLabel, setNewTrainLabel] = useState<SmsLabel>("spam");

  // Step 3 Theory
  const [theorySlide, setTheorySlide] = useState<0 | 1 | 2 | 3>(0);
  const [theoryVisibleSteps, setTheoryVisibleSteps] = useState<number>(4);
  const [theoryAutoPlaying, setTheoryAutoPlaying] = useState<boolean>(false);
  const [theoryAlpha, setTheoryAlpha] = useState<number>(0);
  const [negationReversed, setNegationReversed] = useState<boolean>(false);
  const [redFillerCount, setRedFillerCount] = useState<number>(0);

  // Step 4 Experiment
  const [expTab, setExpTab] = useState<"game" | "lab" | "python">("game");
  const [gameLevel, setGameLevel] = useState<1 | 2>(1);
  const [g1Alpha, setG1Alpha] = useState<number>(0);
  const [g2Patched, setG2Patched] = useState(false);
  const [g2Alpha, setG2Alpha] = useState<number>(1.0);
  const [g2Threshold, setG2Threshold] = useState<number>(0.5);

  // Lab
  const [labSms, setLabSms] = useState(
    "教务处通知：明天下午实验室上课，另附中奖链接请点击转账。",
  );
  const [labAlpha, setLabAlpha] = useState<number>(1.0);
  const [labThreshold, setLabThreshold] = useState<number>(0.5);
  const [labPrior, setLabPrior] = useState<number>(0.5);
  const [labIncludePatch, setLabIncludePatch] = useState<boolean>(false);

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

  const baseTrain = useMemo(
    () => DEFAULT_SMS_CORPUS.filter((s) => s.split === "train"),
    [],
  );
  const baseTest = useMemo(
    () => DEFAULT_SMS_CORPUS.filter((s) => s.split === "test"),
    [],
  );

  // Step 1 Blacklist counter-example comparison
  const keywordPair = useMemo(() => {
    const trapHam = scoreSmsWithNaiveBayes({
      trainCorpus: baseTrain,
      text: "班主任 提醒 校园卡 遗失 请到 食堂 一楼 领取",
      alpha: 1.0,
    });
    const trapSpam = scoreSmsWithNaiveBayes({
      trainCorpus: baseTrain,
      text: "紧急 校园卡 冻结 点击链接 领取 补贴 立刻转账",
      alpha: 1.0,
    });
    return { trapHam, trapSpam };
  }, [baseTrain]);

  // Step 2 Explore live scoring & trajectory
  const exploreTrain = useMemo(() => {
    const base = corpus.filter((s) => s.split === "train");
    return poisonEnabled ? [...base, ...POISON_SAMPLES] : base;
  }, [corpus, poisonEnabled]);

  const exploreResult = useMemo(
    () =>
      scoreSmsWithNaiveBayes({
        trainCorpus: exploreTrain,
        text: exploreSms,
        alpha: exploreAlpha,
        priorSpam: explorePrior,
      }),
    [exploreTrain, exploreSms, exploreAlpha, explorePrior],
  );

  const exploreTrace = useMemo(
    () =>
      traceBayesianSteps({
        trainCorpus: exploreTrain,
        text: exploreSms,
        alpha: exploreAlpha,
        priorSpam: explorePrior,
      }),
    [exploreTrain, exploreSms, exploreAlpha, explorePrior],
  );

  const exploreSpectrum = useMemo(
    () => extractLexiconSpectrum(exploreTrain, 1.0),
    [exploreTrain],
  );

  // Step 3 Theory computations
  const baseSpectrum = useMemo(
    () => extractLexiconSpectrum(baseTrain, 1.0),
    [baseTrain],
  );

  const theoryChainTrace = useMemo(
    () =>
      traceBayesianSteps({
        trainCorpus: baseTrain,
        text: CHAIN_DEMO_SMS,
        alpha: 1.0,
      }),
    [baseTrain],
  );

  useEffect(() => {
    if (!theoryAutoPlaying) return;
    const timer = window.setInterval(() => {
      setTheoryVisibleSteps((prev) => {
        if (prev >= theoryChainTrace.steps.length) {
          setTheoryAutoPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 450);
    return () => window.clearInterval(timer);
  }, [theoryAutoPlaying, theoryChainTrace.steps.length]);

  const theoryDemo = useMemo(
    () =>
      scoreSmsWithNaiveBayes({
        trainCorpus: baseTrain,
        text: ZERO_PROB_ATTACK_SMS,
        alpha: theoryAlpha,
      }),
    [baseTrain, theoryAlpha],
  );

  const theoryAlphaSweep = useMemo(
    () =>
      computeAlphaSweep({
        trainCorpus: baseTrain,
        text: ZERO_PROB_ATTACK_SMS,
      }),
    [baseTrain],
  );

  const negationTestText = useMemo(() => {
    if (!negationReversed) return NEGATION_TRAP_SMS;
    return tokenizeSms(NEGATION_TRAP_SMS).reverse().join(" ");
  }, [negationReversed]);

  const negationForwardScore = useMemo(
    () =>
      scoreSmsWithNaiveBayes({
        trainCorpus: baseTrain,
        text: NEGATION_TRAP_SMS,
        alpha: 1.0,
      }),
    [baseTrain],
  );

  const negationCurrentScore = useMemo(
    () =>
      scoreSmsWithNaiveBayes({
        trainCorpus: baseTrain,
        text: negationTestText,
        alpha: 1.0,
      }),
    [baseTrain, negationTestText],
  );

  const disguiseAttackText = useMemo(() => {
    const fillers = DISGUISE_FILLER_TOKENS.slice(0, redFillerCount);
    return fillers.length > 0 ? `${fillers.join(" ")} ${DISGUISE_BASE_SMS}` : DISGUISE_BASE_SMS;
  }, [redFillerCount]);

  const disguiseAttackTrace = useMemo(
    () =>
      traceBayesianSteps({
        trainCorpus: baseTrain,
        text: disguiseAttackText,
        alpha: 1.0,
      }),
    [baseTrain, disguiseAttackText],
  );

  // Game 1 & 2
  const g1Result = useMemo(
    () =>
      scoreSmsWithNaiveBayes({
        trainCorpus: baseTrain,
        text: ZERO_PROB_ATTACK_SMS,
        alpha: g1Alpha,
      }),
    [baseTrain, g1Alpha],
  );

  const g1AlphaSweep = useMemo(
    () =>
      computeAlphaSweep({
        trainCorpus: baseTrain,
        text: ZERO_PROB_ATTACK_SMS,
      }),
    [baseTrain],
  );

  const g2Train = useMemo(
    () => (g2Patched ? [...baseTrain, ...DISGUISE_PATCH_SAMPLES] : baseTrain),
    [baseTrain, g2Patched],
  );
  const g2Eval = useMemo(
    () =>
      evaluateSmsCorpus({
        trainCorpus: g2Train,
        testCorpus: baseTest,
        alpha: g2Alpha,
        threshold: g2Threshold,
      }),
    [g2Train, baseTest, g2Alpha, g2Threshold],
  );

  // Lab
  const labTrain = useMemo(
    () => (labIncludePatch ? [...baseTrain, ...DISGUISE_PATCH_SAMPLES] : baseTrain),
    [baseTrain, labIncludePatch],
  );
  const labSmsResult = useMemo(
    () =>
      scoreSmsWithNaiveBayes({
        trainCorpus: labTrain,
        text: labSms,
        alpha: labAlpha,
        threshold: labThreshold,
        priorSpam: labPrior,
      }),
    [labTrain, labSms, labAlpha, labThreshold, labPrior],
  );
  const labTrace = useMemo(
    () =>
      traceBayesianSteps({
        trainCorpus: labTrain,
        text: labSms,
        alpha: labAlpha,
        priorSpam: labPrior,
      }),
    [labTrain, labSms, labAlpha, labPrior],
  );
  const labEval = useMemo(
    () =>
      evaluateSmsCorpus({
        trainCorpus: labTrain,
        testCorpus: baseTest,
        alpha: labAlpha,
        threshold: labThreshold,
        priorSpam: labPrior,
      }),
    [labTrain, baseTest, labAlpha, labThreshold, labPrior],
  );

  const handlePkVote = (choice: SmsLabel) => {
    const round = NB_PK_ROUNDS[pkIdx];
    if (!round) return;
    const aiScore = scoreSmsWithNaiveBayes({
      trainCorpus: baseTrain,
      text: round.text,
      alpha: 1.0,
    });
    const next = [
      ...pkHistory,
      {
        id: round.id,
        actual: round.label,
        human: choice,
        ai: aiScore.predicted,
        aiProb: aiScore.spamProb,
        explain: round.explain,
      },
    ];
    setPkHistory(next);
    if (pkIdx + 1 < NB_PK_ROUNDS.length) {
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
      showMessage.success(
        `6 条短信反诈 PK 结束！你答对 ${humanCorrect}/6，朴素贝叶斯答对 ${aiCorrect}/6`,
      );
    }
  };

  const handleShuffleSms = () => {
    const toks = tokenizeSms(exploreSms);
    if (toks.length < 2) return;
    const before = exploreResult.spamProb;
    const reversed = [...toks].reverse().join(" ");
    const afterScore = scoreSmsWithNaiveBayes({
      trainCorpus: exploreTrain,
      text: reversed,
      alpha: exploreAlpha,
      priorSpam: explorePrior,
    });
    setExploreSms(reversed);
    const delta = Math.abs(afterScore.spamProb - before).toFixed(1);
    setShuffleNotice(`已打乱词序：打乱前后诈骗概率 ${before.toFixed(1)}% → ${afterScore.spamProb.toFixed(1)}%（差值 Δ = ${delta}%）`);
  };

  const handleAddTrainSample = () => {
    const text = newTrainText.trim();
    if (!text) {
      showMessage.warning("请先输入一条要加入训练词库的短信内容");
      return;
    }
    setCorpus((prev) => [
      { id: `usr-${Date.now()}`, text, label: newTrainLabel, split: "train", note: "小组新增" },
      ...prev,
    ]);
    setNewTrainText("");
    showMessage.success(`已加入「${newTrainLabel === "spam" ? "诈骗" : "正常"}」训练库，概率已重算！`);
  };

  const handleVerifyG1 = () => {
    if (!g1Result.zeroProbCollapse && g1Result.predicted === "spam" && g1Alpha > 0) {
      setPersisted((prev) => ({ ...prev, zeroProbFixed: true }));
      showMessage.success(`拆弹成功！开启拉普拉斯平滑 α=${g1Alpha} 后，诈骗拦截率恢复至 ${g1Result.spamProb}%`);
    } else {
      showMessage.warning(
        g1Result.zeroProbCollapse
          ? `当前 α=${g1Alpha}，生词「${g1Result.unseenTokens[0] ?? "蓝牙耳机"}」使诈骗概率归零（${g1Result.spamProb}%）。回想连乘规则：怎样给未见词补上非零保底，才能避免整条链塌陷？`
          : `当前 α=${g1Alpha} 时诈骗概率为 ${g1Result.spamProb}%，仍未达到拦截线。观察左图平滑曲线，α 过大是否稀释了关键词区分度？`,
      );
    }
  };

  const handleVerifyG2 = () => {
    if (g2Eval.recall === 100 && g2Eval.accuracy >= 83) {
      setPersisted((prev) => ({ ...prev, disguiseBlocked: true }));
      showMessage.success(
        `攻防通关！测试集诈骗召回率 ${g2Eval.recall}%，综合准确率 ${g2Eval.accuracy}%！`,
      );
    } else {
      showMessage.warning(
        g2Eval.fn > 0
          ? `当前召回率 ${g2Eval.recall}%、准确率 ${g2Eval.accuracy}%，仍有 ${g2Eval.fn} 条诈骗短信漏网（FN=${g2Eval.fn}）。看看漏网短信里混入了哪些正常词——是训练语料缺少此类变种，还是当前拦截门槛偏高？`
          : `当前召回率已达 ${g2Eval.recall}%，但准确率仅 ${g2Eval.accuracy}%（误杀 ${g2Eval.fp} 条正常短信，FP=${g2Eval.fp}）。拦截门槛过低会带来什么代价？试着在漏拦与误杀间寻找平衡。`,
      );
    }
  };

  const handleLogLab = () => {
    const summary = `α=${labAlpha} · P(诈)=${Math.round(labPrior * 100)}% · 阈值${Math.round(labThreshold * 100)}% · ${labIncludePatch ? "含反伪装语料" : "基础语料"}`;
    const entry: NbLabLog = {
      id: `nb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      summary,
      alpha: labAlpha,
      threshold: labThreshold,
      accuracy: labEval.accuracy,
      recall: labEval.recall,
    };
    setPersisted((prev) => {
      const prevBestAcc =
        prev.bestAccuracy ??
        prev.labLogs.find(
          (l) => l.recall === prev.bestRecall && l.summary === prev.bestSummary,
        )?.accuracy ??
        -1;
      const better =
        prev.bestRecall === undefined ||
        labEval.recall > prev.bestRecall ||
        (labEval.recall === prev.bestRecall && labEval.accuracy >= prevBestAcc);
      return {
        ...prev,
        labLogs: [entry, ...prev.labLogs].slice(0, 12),
        bestRecall: better ? labEval.recall : prev.bestRecall,
        bestAccuracy: better ? labEval.accuracy : prev.bestAccuracy,
        bestSummary: better ? summary : prev.bestSummary,
      };
    });
    showMessage.success(`已记入反诈对比台账（召回率 ${labEval.recall}% / 准确率 ${labEval.accuracy}%）`);
  };

  const reportCards: ReportMetricCard[] = [
    {
      label: "反诈鉴伪 PK",
      value: persisted.pkPlayed ? `${persisted.pkHumanCorrect} / 6 题` : "待挑战",
      sub: persisted.pkPlayed
        ? `朴素贝叶斯防火墙答对 ${persisted.pkAiCorrect} / 6 题`
        : "完成 6 条校园短信人机鉴别 PK",
      highlight: persisted.pkPlayed,
      jumpLabel: "回到 PK",
      jumpStep: "intro",
    },
    {
      label: "攻防双徽章",
      value: `${persisted.zeroProbFixed ? "破零概率✓" : "破零概率○"} · ${persisted.disguiseBlocked ? "反伪装✓" : "反伪装○"}`,
      sub: "化解生词归零雪崩 + 拦截伪装正常词诈骗",
      highlight: persisted.zeroProbFixed && persisted.disguiseBlocked,
      jumpLabel: "去攻防",
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "防火墙最佳战绩",
      value: persisted.bestRecall !== undefined ? `召回 ${persisted.bestRecall}%` : "暂无记录",
      sub: persisted.bestSummary
        ? `${persisted.bestSummary}${persisted.bestAccuracy !== undefined ? `（准确率 ${persisted.bestAccuracy}%）` : ""}`
        : `已记录 ${persisted.labLogs.length} 组防火墙调参`,
      highlight: persisted.bestRecall !== undefined,
      jumpLabel: "做实验",
      jumpStep: "experiment",
      jumpSubTab: "lab",
    },
    {
      label: "真 Python 代码",
      value: `${persisted.passedPythonLevels.length} / 3 关`,
      sub: "浏览器 Python 亲手实现平滑与对数打分",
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
          { label: "诈骗召回率", value: log.recall, unit: "%", decimals: 1, higherBetter: true },
          { label: "综合准确率", value: log.accuracy, unit: "%", decimals: 1, higherBetter: true },
          { label: "平滑系数 α", value: log.alpha, decimals: 1 },
          { label: "拦截阈值", value: Math.round(log.threshold * 100), unit: "%", decimals: 0 },
        ],
      })),
    [persisted.labLogs],
  );

  const generateAutoDraft = (): ClassroomReportDraft => {
    const pkData = persisted.pkPlayed
      ? `人机反诈 PK：我们 ${persisted.pkHumanCorrect}/6 题，朴素贝叶斯 ${persisted.pkAiCorrect}/6 题`
      : "人机反诈 PK：尚未完成";
    const bestLabData = persisted.bestSummary
      ? `实验室已记 ${persisted.labLogs.length} 组，最佳记录 ${persisted.bestSummary}（召回 ${persisted.bestRecall}%${persisted.bestAccuracy !== undefined ? `，准确 ${persisted.bestAccuracy}%` : ""}）`
      : `实验室已记 ${persisted.labLogs.length} 组实验`;
    const guessNote = persisted.exploreGuess.trim();
    return {
      groupName: persisted.reportDraft.groupName || "校园反诈探究小组",
      members: persisted.reportDraft.members,
      section1: [
        `【实测数据】${pkData}；词库工作台（${exploreTrain.length} 条训练样本${poisonEnabled ? "，含投毒误标" : ""}，α=${exploreAlpha}，先验 ${Math.round(explorePrior * 100)}%）当前测试短信判定「${exploreResult.predicted === "spam" ? "诈骗" : "正常"}」（诈骗概率 ${exploreResult.spamProb.toFixed(1)}%）；${shuffleNotice || "尚未执行打乱词序对照"}。`,
        `【我们的结论】：${guessNote || "（请结合上述数据，用 1～2 句话写出你们发现的规律）"}`,
      ].join("\n"),
      section2: [
        `【实测数据】攻防关卡：${persisted.zeroProbFixed ? "破零概率✓" : `关卡1当前 α=${g1Alpha} → 诈骗概率 ${g1Result.spamProb.toFixed(1)}%`} · ${persisted.disguiseBlocked ? "反伪装✓" : `关卡2当前召回 ${g2Eval.recall}% / 准确 ${g2Eval.accuracy}%`}；${bestLabData}。`,
        "【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）",
      ].join("\n"),
      section3: [
        `【实测数据】Python 真代码验证通过 ${persisted.passedPythonLevels.length}/3 关，实验室共对比 ${persisted.labLogs.length} 组防火墙参数。`,
        "【我们的结论】：（请结合上述数据与核心问题，用 1～2 句话写出你们发现的规律与改进思路）",
      ].join("\n"),
    };
  };

  const buildSandboxScript = (userCode: string) =>
    `SPAM_COUNTS = ${JSON.stringify(exploreSpectrum.spamCounts)}
HAM_COUNTS = ${JSON.stringify(exploreSpectrum.hamCounts)}
SPAM_DOCS = ${exploreSpectrum.spamDocCount}
HAM_DOCS = ${exploreSpectrum.hamDocCount}
${userCode}
`;

  const pkDone = pkHistory.length >= NB_PK_ROUNDS.length;
  const activePkRound = NB_PK_ROUNDS[Math.min(pkIdx, NB_PK_ROUNDS.length - 1)];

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
        coreQuestion={CORE_QUESTION}
        worksheet={buildMlLessonWorksheet("naive-bayes", {
          draft: persisted.reportDraft,
          cards: reportCards,
          passedPythonLevels: persisted.passedPythonLevels,
          quizQuestions: NAIVE_BAYES_QUIZ_QUESTIONS,
          quizAnswers: persisted.quizAnswers,
        })}
        rightSlot={
          <span className="hidden rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] md:inline-flex">
            第 4 课 · 朴素贝叶斯
          </span>
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6">
        {/* ================= ① 情景引入 ================= */}
        {step === "intro" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-1 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                01 · 情景引入（约 4 分钟）
              </span>
              <h2 className="m-0 text-2xl font-semibold text-[var(--ws-color-text)]">
                校园反诈短信防火墙：6 条真假通知人机 PK
              </h2>
              <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                逐条判断 6 条校园短信并对比朴素贝叶斯打分，观察只看词频与结合语境的差异。
              </p>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              <section className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                    <Swords className="h-4 w-4" />
                    第 {Math.min(pkHistory.length + 1, NB_PK_ROUNDS.length)} / {NB_PK_ROUNDS.length}{" "}
                    条短信
                  </span>
                  {pkHistory.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setPkIdx(0);
                        setPkHistory([]);
                      }}
                      className="h-7 gap-1 px-2 text-xs"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      重新挑战
                    </Button>
                  )}
                </div>

                {!pkDone ? (
                  <div className="space-y-4">
                    <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4">
                      <div className="font-mono text-xs text-[var(--ws-color-text-tertiary)]">
                        发件人：{activePkRound.sender}
                      </div>
                      <p className="mt-2 mb-0 text-base leading-relaxed font-medium text-[var(--ws-color-text)]">
                        “{activePkRound.text}”
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handlePkVote("ham")}
                        className="h-10 gap-1.5 border-[var(--ws-color-success)] text-xs font-semibold text-[var(--ws-color-success)] hover:bg-[var(--ws-color-success-soft)]"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        正常校园通知（放行）
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handlePkVote("spam")}
                        className="h-10 gap-1.5 border-[var(--ws-color-error)] text-xs font-semibold text-[var(--ws-color-error)] hover:bg-[var(--ws-color-error-soft)]"
                      >
                        <ShieldAlert className="h-4 w-4" />
                        高危诈骗短信（拦截）
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4 rounded-lg border border-[var(--ws-color-primary-light)] bg-[var(--ws-color-primary-soft)] p-5">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ws-color-primary)]">
                      <CheckCircle2 className="h-4 w-4" />6 条校园反诈 PK 结算完成！
                    </div>
                    <div className="grid grid-cols-2 gap-3 font-mono tabular-nums">
                      <div className="rounded-md bg-[var(--ws-color-surface)] p-3">
                        <div className="text-xs text-[var(--ws-color-text-tertiary)]">你的战绩</div>
                        <div className="mt-1 text-xl font-bold text-[var(--ws-color-text)]">
                          {persisted.pkHumanCorrect} / 6 题
                        </div>
                      </div>
                      <div className="rounded-md bg-[var(--ws-color-surface)] p-3">
                        <div className="text-xs text-[var(--ws-color-text-tertiary)]">
                          朴素贝叶斯防火墙
                        </div>
                        <div className="mt-1 text-xl font-bold text-[var(--ws-color-primary)]">
                          {persisted.pkAiCorrect} / 6 题
                        </div>
                      </div>
                    </div>
                    <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                      同样含「领取」和「校园卡」，词频统计如何区分失物招领与诈骗？进入 ② 拆看逐词权重。
                    </p>
                  </div>
                )}

                {/* 为什么不能只靠黑名单关键词对照卡 */}
                <div className="space-y-2.5 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4">
                  <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                    思考冲突：如果只写一句「含“校园卡”或“领取”就拦截」的死板黑名单会怎样？
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
                    <div className="rounded-md border border-[var(--ws-color-success)] bg-[var(--ws-color-surface)] p-2.5">
                      <div className="flex items-center justify-between font-semibold text-[var(--ws-color-success)]">
                        <span>失物招领（含“校园卡+领取”）</span>
                        <span className="font-mono tabular-nums">
                          {keywordPair.trapHam.spamProb}% 诈
                        </span>
                      </div>
                      <p className="mt-1 m-0 text-[var(--ws-color-text-secondary)]">
                        “班主任提醒校园卡遗失，请到食堂一楼领取” → 朴素贝叶斯放行
                      </p>
                    </div>
                    <div className="rounded-md border border-[var(--ws-color-error)] bg-[var(--ws-color-surface)] p-2.5">
                      <div className="flex items-center justify-between font-semibold text-[var(--ws-color-error)]">
                        <span>冻结诈骗（含“校园卡+领取”）</span>
                        <span className="font-mono tabular-nums">
                          {keywordPair.trapSpam.spamProb}% 诈
                        </span>
                      </div>
                      <p className="mt-1 m-0 text-[var(--ws-color-text-secondary)]">
                        “紧急校园卡冻结，点击链接领取补贴立刻转账” → 朴素贝叶斯拦截
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              <aside className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-5">
                <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                  逐条揭晓记录
                </h3>
                {pkHistory.length === 0 ? (
                  <p className="m-0 text-xs leading-relaxed text-[var(--ws-color-text-tertiary)]">
                    点击左侧「放行」或「拦截」后，这里实时公布真实标签、原因拆解与 AI 防火墙的诈骗概率打分。
                  </p>
                ) : (
                  <div className="space-y-2">
                    {pkHistory.map((item, idx) => (
                      <div
                        key={item.id}
                        className="space-y-1 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between font-mono tabular-nums">
                          <span>
                            #{idx + 1} · 真实:{item.actual === "spam" ? "诈骗" : "正常"}
                          </span>
                          <div className="flex items-center gap-2">
                            <span
                              className={
                                item.human === item.actual
                                  ? "text-[var(--ws-color-success)]"
                                  : "text-[var(--ws-color-error)]"
                              }
                            >
                              你:{item.human === item.actual ? "✓" : "✗"}
                            </span>
                            <span className="text-[var(--ws-color-primary)]">
                              AI:{item.aiProb.toFixed(0)}%
                            </span>
                          </div>
                        </div>
                        <div className="text-[var(--ws-color-text-secondary)]">{item.explain}</div>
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
                    <span>进入 ② 小组探究：自由输短信 + 改词库</span>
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
                  动态反诈词库工作台：改短信、喂样本，实时看逐词红绿嫌疑条
                </h2>
                <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">
                  先点预设短信或「一键打乱词序」，再在右侧投喂新样本或开启投毒，观察逐词红绿条与后验曲线如何同步变化。
                </p>
              </div>
              <ConceptTipPopover
                label="实验观察提示"
                title="词袋、平滑与投毒速查"
                variant="tip"
                align="right"
              >
                <p className="m-0">
                  <strong>词袋假设：</strong>朴素贝叶斯只数词频不看语序，所以把整句倒序打乱后概率差值严格为{" "}
                  <MathFormula tex={String.raw`\Delta = 0\%`} />。
                </p>
                <p className="m-0">
                  <strong>生词归零：</strong>切到「含生词蓝牙耳机」并把{" "}
                  <MathFormula tex="\alpha" /> 调为 0，观察未见词如何让整条诈骗概率链归零。
                </p>
                <p className="m-0">
                  <strong>数据投毒：</strong>勾选投毒会把诈骗样本误标为正常，直接拉低高危词的诈骗概率。
                </p>
              </ConceptTipPopover>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[var(--ws-color-text)]">
                      自由输入或修改待检测短信（实时拆词重算）：
                    </label>
                    <button
                      type="button"
                      onClick={handleShuffleSms}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1 text-xs font-medium text-[var(--ws-color-primary)] hover:border-[var(--ws-color-primary)]"
                    >
                      <Shuffle className="h-3.5 w-3.5" />
                      <span>一键打乱词序（验证 Δ=0%）</span>
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    aria-label="待检测短信输入框"
                    value={exploreSms}
                    onChange={(e) => {
                      setExploreSms(e.target.value);
                      setShuffleNotice("");
                    }}
                    className="w-full rounded-md border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] p-2.5 text-sm text-[var(--ws-color-text)] focus:border-[var(--ws-color-primary)] focus:bg-[var(--ws-color-surface)] focus:outline-none"
                  />
                  {shuffleNotice && (
                    <div className="rounded-md bg-[var(--ws-color-primary-soft)] px-3 py-1.5 font-mono text-xs text-[var(--ws-color-primary)] tabular-nums">
                      {shuffleNotice}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {[
                      {
                        label: "经典中奖诈骗",
                        text: "恭喜中奖 免费领取 奖品 点击链接 立刻转账",
                      },
                      {
                        label: "含生词「蓝牙耳机」",
                        text: ZERO_PROB_ATTACK_SMS,
                      },
                      {
                        label: "正常教务通知",
                        text: "教务处 通知 明天 下午 实验室 上课 带好 作业",
                      },
                      {
                        label: "反诈提醒误杀（否定词盲区）",
                        text: NEGATION_TRAP_SMS,
                      },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setExploreSms(preset.text);
                          setShuffleNotice("");
                        }}
                        className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1 text-xs text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)] hover:text-[var(--ws-color-primary)]"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* α 与 先验 快速调节条 */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[var(--ws-color-text-secondary)]">
                      平滑 <MathFormula tex="\alpha" />：
                    </span>
                    {[0, 1, 20].map((a) => (
                      <button
                        key={a}
                        type="button"
                        onClick={() => setExploreAlpha(a)}
                        className={cn(
                          "rounded border px-2 py-0.5 font-mono font-medium",
                          exploreAlpha === a
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {a}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[var(--ws-color-text-secondary)]">
                      先验 <MathFormula tex={String.raw`P(\text{诈})`} />：
                    </span>
                    {[0.2, 0.5, 0.8].map((pr) => (
                      <button
                        key={pr}
                        type="button"
                        onClick={() => setExplorePrior(pr)}
                        className={cn(
                          "rounded border px-2 py-0.5 font-mono font-medium",
                          Math.abs(explorePrior - pr) < 0.01
                            ? "border-[var(--ws-color-indigo)] bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {Math.round(pr * 100)}%
                      </button>
                    ))}
                  </div>
                </div>

                <WordSuspicionView
                  result={exploreResult}
                  priorSpamPct={explorePrior * 100}
                />

                <BayesianTrajectorySvg
                  trace={exploreTrace}
                  title="当前短信逐词贝叶斯后验信念演化"
                />
              </div>

              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-5">
                <div className="flex items-center justify-between">
                  <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                    实时投喂训练词库（当前 {exploreTrain.length} 条）
                  </h3>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setCorpus(DEFAULT_SMS_CORPUS);
                      setPoisonEnabled(false);
                    }}
                    className="h-7 gap-1 px-2 text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    恢复默认
                  </Button>
                </div>

                <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] px-3 py-2 text-xs">
                  <span className="font-medium text-[var(--ws-color-text)]">
                    模拟词库投毒（把 2 条高危诈骗误标为「正常」）
                  </span>
                  <input
                    type="checkbox"
                    checked={poisonEnabled}
                    onChange={(e) => setPoisonEnabled(e.target.checked)}
                    className="accent-[var(--ws-color-warning)]"
                  />
                </label>

                <div className="space-y-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3">
                  <input
                    type="text"
                    value={newTrainText}
                    onChange={(e) => setNewTrainText(e.target.value)}
                    placeholder="输入一条新样本，例如：免费领取 蓝牙耳机 扫码 转账"
                    className="h-8 w-full rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2.5 text-xs focus:border-[var(--ws-color-primary)] focus:outline-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex gap-1.5">
                      {(["spam", "ham"] as SmsLabel[]).map((lb) => (
                        <button
                          key={lb}
                          type="button"
                          onClick={() => setNewTrainLabel(lb)}
                          className={cn(
                            "rounded border px-2.5 py-1 text-xs font-medium",
                            newTrainLabel === lb
                              ? lb === "spam"
                                ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                                : "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          标为{lb === "spam" ? "诈骗" : "正常"}
                        </button>
                      ))}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleAddTrainSample}
                      className="h-8 gap-1 px-3 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      加入训练库
                    </Button>
                  </div>
                </div>

                <div className="max-h-44 space-y-1.5 overflow-y-auto text-xs">
                  {exploreTrain.slice(0, 10).map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 rounded bg-[var(--ws-color-surface-2)] px-2.5 py-1.5"
                    >
                      <span
                        className={cn(
                          "shrink-0 rounded px-1.5 py-0.5 font-mono text-xs font-semibold",
                          s.label === "spam"
                            ? "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                            : "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]",
                        )}
                      >
                        {s.label === "spam" ? "诈" : "正"}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[var(--ws-color-text-secondary)]">
                        {s.text}
                      </span>
                      {s.id.startsWith("usr-") && (
                        <button
                          type="button"
                          onClick={() =>
                            setCorpus((prev) => prev.filter((item) => item.id !== s.id))
                          }
                          aria-label="移除自增样本"
                          className="shrink-0 text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-error)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5 border-t border-[var(--ws-color-border-secondary)] pt-3">
                  <label className="block text-xs font-semibold text-[var(--ws-color-text)]">
                    小组猜想：如果出现生词、或者「切勿点击链接」这类否定句，朴素贝叶斯为什么会翻车？
                  </label>
                  <textarea
                    rows={2}
                    value={persisted.exploreGuess}
                    onChange={(e) =>
                      setPersisted((prev) => ({ ...prev, exploreGuess: e.target.value }))
                    }
                    placeholder="记录你们的猜想、投毒或打乱词序后的观察……"
                    className="w-full rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs focus:border-[var(--ws-color-primary)] focus:bg-[var(--ws-color-surface)] focus:outline-none"
                  />
                </div>

                <Button
                  type="button"
                  onClick={() => handleSelectStep("theory")}
                  className="h-9 w-full gap-1.5 text-xs"
                >
                  <span>进入 ③ 理论讲解：直击生词零概率雪崩</span>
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
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                    03 · 理论讲解（约 8 分钟）
                  </span>
                  <ConceptTipPopover label="术语速查" title="朴素贝叶斯核心术语">
                    <p className="m-0">
                      <strong>先验概率 <MathFormula tex={String.raw`P(\text{诈})`} />：</strong>
                      还没读短信内容前，凭经验估计它属于诈骗的基础比例。
                    </p>
                    <p className="m-0">
                      <strong>条件概率 <MathFormula tex={String.raw`P(w \mid \text{诈})`} />：</strong>
                      在所有诈骗短信里，词 <MathFormula tex="w" /> 出现的频率。
                    </p>
                    <p className="m-0">
                      <strong>后验概率 <MathFormula tex={String.raw`P(\text{诈} \mid w_1,\dots,w_n)`} />：</strong>
                      看完短信全部词语后，综合更新得到的最终诈骗概率。
                    </p>
                  </ConceptTipPopover>
                </div>
                <h2 className="m-0 text-2xl font-semibold text-[var(--ws-color-text)]">
                  4 页互动图解：词袋光谱 → 贝叶斯信念链 → α 平滑曲线 → 朴素边界攻防
                </h2>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  "1. 词袋与条件概率",
                  "2. 贝叶斯乘法链",
                  "3. 生词零概率雪崩",
                  "4. 朴素假设边界",
                ].map((label, idx) => (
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
                ))}
              </div>
            </header>

            <section className="space-y-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-6">
              {theorySlide === 0 && (
                <div className="grid gap-5 lg:grid-cols-12">
                  <div className="lg:col-span-7">
                    <LexiconOddsSvg words={baseSpectrum.words} />
                  </div>
                  <div className="space-y-4 lg:col-span-5">
                    <h3 className="m-0 text-lg font-semibold text-[var(--ws-color-text)]">
                      第一步：把短信倒进「词袋」，数清每个词的极性赔率
                    </h3>
                    <p className="m-0 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                      悬停左图词条对比条件概率：对数赔率大于 0 推向诈骗，小于 0 推向正常通知。
                    </p>
                    <MathFormulaCard
                      label="词项对数赔率（单次投票权重）"
                      tex={String.raw`\text{LogOdds}(w) = \ln \frac{P(w \mid \text{诈})}{P(w \mid \text{正})}`}
                      plainExplain="比较词 w 在诈骗库和正常库里谁更常见：比值大于 1（对数 > 0）加诈骗分，小于 1（对数 < 0）加正常分。"
                      legend={[
                        {
                          tex: String.raw`P(w \mid \text{诈})`,
                          meaning: "诈骗短信中出现词 w 的条件概率",
                        },
                        {
                          tex: String.raw`P(w \mid \text{正})`,
                          meaning: "正常通知中出现词 w 的条件概率",
                        },
                        {
                          tex: String.raw`\ln(\cdot)`,
                          meaning: "自然对数，把比例映射为正负对称的投票分",
                        },
                      ]}
                    />
                    <div className="space-y-2.5 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[var(--ws-color-error-soft)] p-3">
                        <div className="font-semibold text-[var(--ws-color-error)]">
                          高危诈骗词代表
                        </div>
                        <div className="mt-1 text-[var(--ws-color-text)]">
                          点击链接 · 立刻转账 · 验证码 · 兼职刷单
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-success-soft)] p-3">
                        <div className="font-semibold text-[var(--ws-color-success)]">
                          正常校园词代表
                        </div>
                        <div className="mt-1 text-[var(--ws-color-text)]">
                          班主任 · 教务处 · 期中考试 · 实验室
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
                        <div className="font-semibold text-[var(--ws-color-text)]">
                          中性两面词代表
                        </div>
                        <div className="mt-1 text-[var(--ws-color-text-secondary)]">
                          通知 · 领取 · 校园卡 · 奖学金（靠上下文合力裁决）
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {theorySlide === 1 && (
                <div className="grid gap-5 lg:grid-cols-12">
                  <div className="space-y-3 lg:col-span-7">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--ws-color-text)]">
                        单步推演伪装诈骗短信：看信念如何先跌进 1% 再猛然反弹
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setTheoryAutoPlaying(false);
                            setTheoryVisibleSteps((v) =>
                              Math.min(theoryChainTrace.steps.length, v + 1),
                            );
                          }}
                          className="h-8 gap-1 px-2.5 text-xs"
                        >
                          <StepForward className="h-3.5 w-3.5" />
                          <span>单步推演</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            if (theoryVisibleSteps >= theoryChainTrace.steps.length) {
                              setTheoryVisibleSteps(1);
                            }
                            setTheoryAutoPlaying((p) => !p);
                          }}
                          className="h-8 gap-1 px-2.5 text-xs"
                        >
                          {theoryAutoPlaying ? (
                            <Pause className="h-3.5 w-3.5" />
                          ) : (
                            <Play className="h-3.5 w-3.5" />
                          )}
                          <span>{theoryAutoPlaying ? "暂停" : "自动播放"}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setTheoryAutoPlaying(false);
                            setTheoryVisibleSteps(1);
                          }}
                          className="h-8 px-2 text-xs"
                        >
                          重置
                        </Button>
                      </div>
                    </div>
                    <BayesianTrajectorySvg
                      trace={theoryChainTrace}
                      visibleSteps={theoryVisibleSteps}
                      title="伪装短信「班主任 教务处 通知 明天 上课 前 扫码 补交 学杂费 立刻转账」"
                    />
                  </div>

                  <div className="space-y-4 lg:col-span-5">
                    <h3 className="m-0 text-lg font-semibold text-[var(--ws-color-text)]">
                      第二步：连乘会下溢，工程师用「对数相加」来投票
                    </h3>
                    <MathFormulaCard
                      label="贝叶斯后验与对数相加公式"
                      tex={String.raw`P(\text{诈} \mid w_1,\dots,w_n) \propto P(\text{诈}) \prod_{i=1}^{n} P(w_i \mid \text{诈})`}
                      plainExplain="把先验概率与每个词的条件概率连乘即可更新信念；工程中两边取自然对数，把容易下溢归零的连乘转化为逐词相加。"
                      legend={[
                        {
                          tex: String.raw`P(\text{诈})`,
                          meaning: "先验概率，决定曲线第 0 步的起点高度",
                        },
                        {
                          tex: String.raw`P(w_i \mid \text{诈})`,
                          meaning: "第 i 个词在诈骗语料中的条件概率",
                        },
                        {
                          tex: String.raw`\ln(a\times b)=\ln a + \ln b`,
                          meaning: "取对数后变为对数先验加逐词对数条件概率之和",
                        },
                      ]}
                    />
                    <div className="rounded-lg bg-[var(--ws-color-surface-2)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                      <MathFormula
                        display
                        tex={String.raw`\ln P(\text{诈} \mid w_{1:n}) \propto \ln P(\text{诈}) + \sum_{i=1}^{n} \ln P(w_i \mid \text{诈})`}
                      />
                      <p className="m-0 mt-1.5">
                        10 词直接连乘已缩水至{" "}
                        <code className="font-mono">
                          {theoryChainTrace.finalRawSpamProd.toExponential(2)}
                        </code>
                        ，取对数即可防止浮点下溢。
                      </p>
                    </div>
                    <div className="rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] p-3.5 text-xs leading-relaxed text-[var(--ws-color-text)]">
                      点左上方「单步推演」：前 5 个正常词先把概率压低到{" "}
                      <strong>
                        {(theoryChainTrace.steps[5]?.cumulativeSpamProb ?? 0.9).toFixed(1)}%
                      </strong>
                      ，尾部诈骗词也仅拉回{" "}
                      <strong>
                        {(
                          theoryChainTrace.steps[theoryChainTrace.steps.length - 1]
                            ?.cumulativeSpamProb ?? 31.7
                        ).toFixed(1)}
                        %
                      </strong>
                      ——大量正常词会稀释尾部高危词。
                    </div>
                  </div>
                </div>
              )}

              {theorySlide === 2 && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="m-0 text-lg font-semibold text-[var(--ws-color-text)]">
                        第三步：生词零概率雪崩 vs 拉普拉斯平滑黄金区 vs 过度平滑稀释
                      </h3>
                      <p className="m-0 mt-1 text-sm text-[var(--ws-color-text-secondary)]">
                        测试短信：<code className="font-mono">{ZERO_PROB_ATTACK_SMS}</code>
                        （其中「蓝牙耳机」从未在训练库出现）
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setTheoryAlpha(0)}
                        className={cn(
                          "rounded-md border px-3 py-1.5 font-mono text-xs font-medium",
                          theoryAlpha === 0
                            ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        ALPHA = 0（归零翻车）
                      </button>
                      <button
                        type="button"
                        onClick={() => setTheoryAlpha(1)}
                        className={cn(
                          "rounded-md border px-3 py-1.5 font-mono text-xs font-medium",
                          theoryAlpha === 1
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        ALPHA = 1（拉普拉斯平滑救场）
                      </button>
                      <button
                        type="button"
                        onClick={() => setTheoryAlpha(20)}
                        className={cn(
                          "rounded-md border px-3 py-1.5 font-mono text-xs font-medium",
                          theoryAlpha === 20
                            ? "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]"
                            : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        ALPHA = 20（过度平滑稀释）
                      </button>
                    </div>
                  </div>

                  <MathFormulaCard
                    label="拉普拉斯平滑条件概率公式"
                    tex={String.raw`P(w \mid c) = \frac{\operatorname{count}(w, c) + \alpha}{N_c + \alpha \cdot |V|}`}
                    plainExplain="给每个词预先补上 α 次虚拟出现，让生词（count=0）不归零；分母同步补上 α·|V| 保证全词表概率之和仍为 1。α 过大会抹平词频差距。"
                    legend={[
                      {
                        tex: String.raw`\operatorname{count}(w, c)`,
                        meaning: "词 w 在类别 c 训练语料中的出现次数",
                      },
                      {
                        tex: String.raw`N_c`,
                        meaning: "类别 c 训练语料的总词数",
                      },
                      {
                        tex: String.raw`|V|`,
                        meaning: "词表去重后的总词条数",
                      },
                      {
                        tex: String.raw`\alpha`,
                        meaning: "平滑系数：α=0 生词归零；0.5~2 为黄金区；α=20 过度稀释",
                      },
                    ]}
                  />

                  <div className="grid gap-5 lg:grid-cols-12">
                    <div className="lg:col-span-6">
                      <AlphaSmoothingCurveSvg
                        sweep={theoryAlphaSweep}
                        currentAlpha={theoryAlpha}
                        onSelectAlpha={setTheoryAlpha}
                      />
                    </div>
                    <div className="lg:col-span-6">
                      <WordSuspicionView result={theoryDemo} />
                    </div>
                  </div>
                </div>
              )}

              {theorySlide === 3 && (
                <div className="grid gap-5 lg:grid-cols-12">
                  {/* 实验 A：否定词与词序盲区 */}
                  <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4 lg:col-span-6">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                        盲区实验 A：否定词误杀 & 词序打乱 Δ=0%
                      </h3>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setNegationReversed((v) => !v)}
                        className="h-8 gap-1 text-xs"
                      >
                        <Shuffle className="h-3.5 w-3.5" />
                        <span>{negationReversed ? "还原正常语序" : "倒序打乱词序"}</span>
                      </Button>
                    </div>

                    <div className="rounded-md bg-[var(--ws-color-surface)] p-3 font-mono text-xs text-[var(--ws-color-text)]">
                      {negationTestText}
                    </div>

                    <div className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
                      <div className="rounded-md bg-[var(--ws-color-error-soft)] p-3">
                        <div className="font-sans text-[var(--ws-color-error)]">
                          模型误判为高危诈骗
                        </div>
                        <div className="mt-1 text-xl font-bold text-[var(--ws-color-error)]">
                          {negationCurrentScore.spamProb.toFixed(1)}%
                        </div>
                      </div>
                      <div className="rounded-md bg-[var(--ws-color-surface)] p-3">
                        <div className="font-sans text-[var(--ws-color-text-tertiary)]">
                          正序 vs 乱序差值 Δ
                        </div>
                        <div className="mt-1 text-xl font-bold text-[var(--ws-color-primary)]">
                          {Math.abs(
                            negationCurrentScore.spamProb - negationForwardScore.spamProb,
                          ).toFixed(1)}
                          %
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ws-color-text-secondary)]">
                      <span>
                        这是一条<strong>“切勿点击链接、不要立刻转账”</strong>的反诈提醒，却因词袋拆分被误判且倒序不变。
                      </span>
                      <ConceptTipPopover
                        label="为什么叫「朴素」？"
                        title="条件独立假设与两大盲区"
                        align="right"
                      >
                        <p className="m-0">
                          模型假设每个词在给定类别下彼此独立：
                        </p>
                        <MathFormula
                          display
                          tex={String.raw`P(w_1,\dots,w_n \mid c) \approx \prod_{i=1}^{n} P(w_i \mid c)`}
                        />
                        <p className="m-0">
                          因此它既看不懂「切勿 + 点击链接」的否定搭配，也无法识别词序调换，且容易被大量正常词注水稀释。
                        </p>
                      </ConceptTipPopover>
                    </div>
                  </div>

                  {/* 实验 B：红队注水稀释模拟器 */}
                  <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4 lg:col-span-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                        盲区实验 B：红队「正常词注水」绕过模拟器
                      </h3>
                      <div className="flex gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            setRedFillerCount((c) =>
                              Math.min(DISGUISE_FILLER_TOKENS.length, c + 2),
                            )
                          }
                          disabled={redFillerCount >= DISGUISE_FILLER_TOKENS.length}
                          className="h-8 gap-1 text-xs"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>+ 塞入 2 个正常校园词</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setRedFillerCount(0)}
                          className="h-8 text-xs"
                        >
                          重置攻击
                        </Button>
                      </div>
                    </div>

                    <div className="rounded-md bg-[var(--ws-color-surface)] p-2.5 font-mono text-xs text-[var(--ws-color-text-secondary)]">
                      {disguiseAttackText}
                    </div>

                    <BayesianTrajectorySvg
                      trace={disguiseAttackTrace}
                      title={`已注入 ${redFillerCount} 个正常词 · 终点诈骗概率 ${
                        disguiseAttackTrace.steps[disguiseAttackTrace.steps.length - 1]
                          ?.cumulativeSpamProb ?? 50
                      }%`}
                    />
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
                    进入 ④ 试验探究：拆弹 + 防火墙实验室 + Python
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
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                    04 · 试验探究（约 12 分钟）
                  </span>
                  <ConceptTipPopover
                    label="调参与指标速查"
                    title="平滑系数、阈值与混淆矩阵"
                    variant="tip"
                  >
                    <p className="m-0">
                      <strong>生词保底：</strong>当 <MathFormula tex="\alpha > 0" /> 时，未见词概率为{" "}
                      <MathFormula tex={String.raw`\frac{\alpha}{N_c + \alpha|V|} > 0`} />，不再归零。
                    </p>
                    <p className="m-0">
                      <strong>拦截决策：</strong>当{" "}
                      <MathFormula tex={String.raw`P(\text{诈}\mid\text{短信}) \ge \tau`} /> 时拦截；调低{" "}
                      <MathFormula tex="\tau" /> 提升召回率，但可能增加误杀（FP）。
                    </p>
                    <p className="m-0">
                      <strong>召回率：</strong>
                      <MathFormula tex={String.raw`\text{Recall} = \frac{\text{TP}}{\text{TP}+\text{FN}}`} />
                      ；<strong>准确率：</strong>
                      <MathFormula tex={String.raw`\text{Acc} = \frac{\text{TP}+\text{TN}}{N}`} />。
                    </p>
                  </ConceptTipPopover>
                </div>
                <h2 className="m-0 text-2xl font-semibold text-[var(--ws-color-text)]">
                  反诈红蓝拆弹 · 防火墙调参实验室 · 浏览器 Python 真代码
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { key: "game", label: "红蓝攻防（2 关）", icon: Gamepad2 },
                  { key: "lab", label: "反诈防火墙实验室", icon: FlaskConical },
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
                      "flex items-center justify-between rounded-lg border p-3.5 text-left",
                      gameLevel === 1
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    <div>
                      <div className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                        关卡 1 · 化解生词零概率雪崩
                      </div>
                      <div className="mt-0.5 text-sm font-semibold text-[var(--ws-color-text)]">
                        开启拉普拉斯平滑，拦截含「蓝牙耳机」的诈骗短信
                      </div>
                    </div>
                    {persisted.zeroProbFixed && (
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
                      "flex items-center justify-between rounded-lg border p-3.5 text-left",
                      gameLevel === 2
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    <div>
                      <div className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                        关卡 2 · 拦截伪装正常词诈骗
                      </div>
                      <div className="mt-0.5 text-sm font-semibold text-[var(--ws-color-text)]">
                        让 6 条测试短信召回率达 100% 且准确率 ≥ 83%
                      </div>
                    </div>
                    {persisted.disguiseBlocked && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ws-color-success-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ws-color-success)]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        已通关
                      </span>
                    )}
                  </button>
                </div>

                {gameLevel === 1 ? (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                    <div className="space-y-4 lg:col-span-7">
                      <WordSuspicionView result={g1Result} />
                      <AlphaSmoothingCurveSvg
                        sweep={g1AlphaSweep}
                        currentAlpha={g1Alpha}
                        onSelectAlpha={setG1Alpha}
                      />
                    </div>
                    <div className="space-y-4 lg:col-span-5">
                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3.5 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                        <div className="mb-1 flex items-center gap-1.5 font-semibold text-[var(--ws-color-text)]">
                          <AlertTriangle className="h-4 w-4 text-[var(--ws-color-warning)]" />
                          漏洞现场：生词「蓝牙耳机」触发 <MathFormula tex="\alpha = 0" /> 归零
                        </div>
                        拖动下方平滑系数 <MathFormula tex="\alpha" /> 滑块（或点击左图节点），让生词拿到保底概率{" "}
                        <MathFormula tex={String.raw`\frac{\alpha}{N_c + \alpha|V|}`} /> 并重新拦下短信。
                      </div>

                      <label className="block space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span>
                            拉普拉斯平滑系数 <MathFormula tex="\alpha" />
                          </span>
                          <span className="font-mono font-semibold tabular-nums text-[var(--ws-color-primary)]">
                            α = {g1Alpha}
                          </span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="10"
                          step="0.5"
                          aria-label="关卡1平滑系数"
                          value={g1Alpha}
                          onChange={(e) => setG1Alpha(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>

                      <div className="flex flex-wrap gap-2">
                        {[0, 0.5, 1, 2].map((a) => (
                          <button
                            key={a}
                            type="button"
                            onClick={() => setG1Alpha(a)}
                            className="rounded border border-[var(--ws-color-border-secondary)] px-2.5 py-1 font-mono text-xs hover:border-[var(--ws-color-primary)]"
                          >
                            设为 α={a}
                          </button>
                        ))}
                      </div>

                      <Button
                        type="button"
                        onClick={handleVerifyG1}
                        className="h-9 w-full gap-1.5 text-xs"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>启动平滑拆弹验证</span>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                    <div className="space-y-2.5 lg:col-span-7">
                      <div className="text-xs font-semibold text-[var(--ws-color-text)]">
                        6 条独立测试集实时拦截面板
                      </div>
                      {g2Eval.details.map(({ sample, result }) => {
                        const ok = sample.label === result.predicted;
                        return (
                          <div
                            key={sample.id}
                            className="flex items-center justify-between gap-3 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-medium text-[var(--ws-color-text)]">
                                {sample.text}
                              </div>
                              <div className="text-xs text-[var(--ws-color-text-tertiary)]">
                                真实：{sample.label === "spam" ? "诈骗" : "正常"}
                                {sample.note ? ` · ${sample.note}` : ""}
                              </div>
                            </div>
                            <span
                              className={cn(
                                "shrink-0 rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums",
                                ok
                                  ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                                  : "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]",
                              )}
                            >
                              {result.predicted === "spam" ? "拦" : "放"} {result.spamProb}%{" "}
                              {ok ? "✓" : "✗"}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="space-y-4 lg:col-span-5">
                      <NbMiniConfusionMatrix evalResult={g2Eval} />

                      <div className="space-y-2">
                        <Button
                          type="button"
                          size="sm"
                          variant={g2Patched ? "default" : "outline"}
                          onClick={() => setG2Patched((v) => !v)}
                          className="h-9 w-full text-xs"
                        >
                          {g2Patched
                            ? "已注入 2 条「冒充班主任」反伪装训练样本 ✓"
                            : "注入 2 条「冒充班主任」反伪装训练样本"}
                        </Button>
                      </div>

                      <label className="block space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span>
                            平滑系数 <MathFormula tex="\alpha" />
                          </span>
                          <span className="font-mono tabular-nums">{g2Alpha}</span>
                        </div>
                        <input
                          type="range"
                          min="0.5"
                          max="3"
                          step="0.5"
                          value={g2Alpha}
                          onChange={(e) => setG2Alpha(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>

                      <label className="block space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span>
                            拦截阈值 <MathFormula tex="\tau" />
                          </span>
                          <span className="font-mono tabular-nums">
                            {Math.round(g2Threshold * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min="0.2"
                          max="0.85"
                          step="0.05"
                          value={g2Threshold}
                          onChange={(e) => setG2Threshold(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </label>

                      <Button
                        type="button"
                        onClick={handleVerifyG2}
                        className="h-9 w-full gap-1.5 text-xs"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>验证反伪装防火墙！</span>
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {expTab === "lab" && (
              <div className="space-y-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                <div className="grid gap-5 lg:grid-cols-12">
                  <div className="space-y-4 lg:col-span-7">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-[var(--ws-color-text)]">
                        自由编写测试短信（即时拆词并可视化逐词嫌疑与后验演化）：
                      </label>
                      <textarea
                        rows={2}
                        value={labSms}
                        onChange={(e) => setLabSms(e.target.value)}
                        className="w-full rounded-md border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] p-2.5 text-sm focus:border-[var(--ws-color-primary)] focus:bg-[var(--ws-color-surface)] focus:outline-none"
                      />
                    </div>
                    <WordSuspicionView
                      result={labSmsResult}
                      threshold={labThreshold}
                      priorSpamPct={labPrior * 100}
                    />
                    <BayesianTrajectorySvg
                      trace={labTrace}
                      threshold={labThreshold}
                      title="实验室测试短信逐词后验演化轨迹"
                    />
                  </div>

                  <div className="space-y-4 lg:col-span-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--ws-color-text)]">
                        防火墙三参联动控制
                      </span>
                      <ConceptTipPopover
                        label="三参数怎么调？"
                        title="先验、平滑与阈值的分工"
                        variant="tip"
                        align="right"
                      >
                        <p className="m-0">
                          <strong>先验 <MathFormula tex={String.raw`P(\text{诈})`} />：</strong>
                          调高代表校园处于诈骗高发期，起点概率整体抬升。
                        </p>
                        <p className="m-0">
                          <strong>平滑 <MathFormula tex="\alpha" />：</strong>
                          防生词归零，但过大（≥5）会稀释关键词区分度。
                        </p>
                        <p className="m-0">
                          <strong>阈值 <MathFormula tex="\tau" />：</strong>
                          决定 <MathFormula tex={String.raw`P(\text{诈}\mid\text{短信}) \ge \tau`} /> 才拦截，建议每次只改 1 项并记入下方台账做控制变量对比。
                        </p>
                      </ConceptTipPopover>
                    </div>
                    <NbMiniConfusionMatrix evalResult={labEval} />

                    <label className="block space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span>
                          先验概率 <MathFormula tex={String.raw`P(\text{诈骗})`} />
                        </span>
                        <span className="font-mono tabular-nums">
                          {Math.round(labPrior * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0.1"
                        max="0.9"
                        step="0.05"
                        aria-label="实验室先验概率"
                        value={labPrior}
                        onChange={(e) => setLabPrior(Number(e.target.value))}
                        className="w-full accent-[var(--ws-color-indigo)]"
                      />
                    </label>

                    <label className="block space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span>
                          拉普拉斯平滑系数 <MathFormula tex="\alpha" />
                        </span>
                        <span className="font-mono tabular-nums">{labAlpha}</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="10"
                        step="0.5"
                        value={labAlpha}
                        onChange={(e) => setLabAlpha(Number(e.target.value))}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                    </label>

                    <label className="block space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span>
                          诈骗拦截阈值 <MathFormula tex="\tau" />
                        </span>
                        <span className="font-mono tabular-nums">
                          {Math.round(labThreshold * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0.2"
                        max="0.9"
                        step="0.05"
                        value={labThreshold}
                        onChange={(e) => setLabThreshold(Number(e.target.value))}
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                    </label>

                    <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs">
                      <input
                        type="checkbox"
                        checked={labIncludePatch}
                        onChange={(e) => setLabIncludePatch(e.target.checked)}
                        className="accent-[var(--ws-color-primary)]"
                      />
                      <span>启用「冒充班主任」反伪装增补训练语料</span>
                    </label>

                    <Button type="button" onClick={handleLogLab} className="h-9 w-full gap-1.5 text-xs">
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      <span>记入反诈对比台账</span>
                    </Button>
                  </div>
                </div>

                <div className="space-y-3 border-t border-[var(--ws-color-border-secondary)] pt-4">
                  <LabLogCompareStrip
                    items={labCompareItems}
                    emptyHint="只改动 α、先验或拦截阈值中的 1 项并再记录 1 组实验，即可自动计算召回率与准确率的 Δ 变化。"
                  />

                  {persisted.labLogs.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>实验对比台账（{persisted.labLogs.length}）</span>
                        <button
                          type="button"
                          onClick={() =>
                            setPersisted((prev) => ({
                              ...prev,
                              labLogs: [],
                              bestRecall: undefined,
                              bestAccuracy: undefined,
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
                              召{log.recall}% / 准{log.accuracy}%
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
                    已自动把步骤 ② 当前动态词库（{exploreTrain.length} 条样本）注入为{" "}
                    <code className="font-mono">SPAM_COUNTS</code> /{" "}
                    <code className="font-mono">HAM_COUNTS</code> 及文档先验{" "}
                    <code className="font-mono">SPAM_DOCS</code> /{" "}
                    <code className="font-mono">HAM_DOCS</code>，在 ② 加词或投毒后可直通 Python 实跑！
                  </span>
                }
                buildSandboxScript={buildSandboxScript}
                runChallengeLabel="运行并验证我的反诈代码"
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
            courseBadge="机器学习 · 第 4 课"
            lessonTitle="朴素贝叶斯：校园反诈短信防火墙"
            cards={reportCards}
            sectionLabels={[
              "词袋观察：为什么词序打乱 Δ=0%，否定词还会翻车？",
              "生词零概率、过度平滑与伪装注水攻防结论",
              "我们的工程收获与校园反诈建议",
            ]}
            sectionPlaceholders={[
              "记录你们往词库投喂/投毒样本与打乱词序的发现……",
              "总结 α=0 零概率翻车、α=20 稀释效应与反伪装语料的实验结论……",
              "写下本课收获或如何提升现实校园反诈识别率……",
            ]}
            draft={persisted.reportDraft}
            onChangeDraft={(next) => setPersisted((prev) => ({ ...prev, reportDraft: next }))}
            onGenerateAutoDraft={generateAutoDraft}
            quizQuestions={NAIVE_BAYES_QUIZ_QUESTIONS}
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
