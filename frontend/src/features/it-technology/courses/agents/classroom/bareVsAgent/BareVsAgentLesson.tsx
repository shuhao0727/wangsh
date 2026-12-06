import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  Bot,
  CheckCircle2,
  Code2,
  FlaskConical,
  Gamepad2,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Wrench,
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
import type {
  ClassroomReportDraft,
  LessonCompletionEvidence,
  LessonStepKey,
  ReportMetricCard,
} from "../../../../classroom/types";
import { AgentDualEngineBar } from "../AgentDualEngineBar";
import { buildAgentsLessonWorksheet } from "../agentsWorksheets";
import {
  AgentArchitectureCompareSvg,
  HallucinationAccuracyBarSvg,
} from "./BareVsAgentCanvas";
import {
  AGENT_MODULES,
  BARE_AGENT_QUIZ_QUESTIONS,
  BARE_OR_AGENT_CASES,
  BARE_PK_ROUNDS,
  CAMPUS_BENCHMARK_TASKS,
  diagnoseCustomCampusQuestion,
  evaluateAgentArchitecture,
  FREE_QUIZ_PRESETS,
  type AgentModuleId,
  type BareAgentLabLog,
} from "./bareVsAgentEngine";
import { readStorageJson, removeStorageItem, writeStorageJson } from "@/utils/safeStorage";

interface BareVsAgentLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

const STORAGE_KEY = "agents_classroom_bare_vs_agent_v1";

const CORE_QUESTION =
  "为什么裸大模型面对实时天气与精确算账常会一本正经地编造？加上感知、工具、记忆与规划四个构件后，智能体的执行链路发生了什么质变？";

interface PersistedBareState {
  pkPlayed: boolean;
  pkScore: number;
  exploreNote: string;
  challenge1Won: boolean;
  challenge2Won: boolean;
  labLogs: BareAgentLabLog[];
  bestLabAccuracy?: number;
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const DEFAULT_STATE: PersistedBareState = {
  pkPlayed: false,
  pkScore: 0,
  exploreNote: "",
  challenge1Won: false,
  challenge2Won: false,
  labLogs: [],
  passedPythonLevels: [],
  reportDraft: { groupName: "", members: "", section1: "", section2: "", section3: "" },
  quizAnswers: {},
};

function loadState(): PersistedBareState {
  const p = readStorageJson<Partial<PersistedBareState> | null>(STORAGE_KEY, null);
  if (p && typeof p === "object") {
    return {
      ...DEFAULT_STATE,
      ...p,
      labLogs: Array.isArray(p.labLogs) ? p.labLogs : [],
      passedPythonLevels: Array.isArray(p.passedPythonLevels) ? p.passedPythonLevels : [],
      reportDraft: { ...DEFAULT_STATE.reportDraft, ...(p.reportDraft ?? {}) },
      quizAnswers: p.quizAnswers ?? {},
    };
  }
  return DEFAULT_STATE;
}

const MODULE_PRESETS: { id: string; label: string; modules: AgentModuleId[] }[] = [
  { id: "bare", label: "裸大模型（全关）", modules: [] },
  { id: "tools_only", label: "感知 + 工具", modules: ["perception", "tools"] },
  { id: "all", label: "四构件完全体", modules: ["perception", "tools", "memory", "planning"] },
];

const MODULE_SHORT_NAME: Record<AgentModuleId, string> = {
  perception: "感知解析",
  tools: "外部工具",
  memory: "记忆档案",
  planning: "自主规划",
};

export const BareVsAgentLesson: React.FC<BareVsAgentLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const logSeqRef = useRef(0);
  const [state, setState] = useState<PersistedBareState>(() => loadState());

  // Step 1 PK 状态
  const [pkIdx, setPkIdx] = useState(0);
  const [pkAnswers, setPkAnswers] = useState<Record<string, "hallucination" | "ok">>({});

  // Step 2 小组探究构件开关
  const [exploreModules, setExploreModules] = useState<AgentModuleId[]>(["perception"]);

  // Step 3 理论页签
  const [slideIdx, setSlideIdx] = useState(0);
  const [theoryBareOrAgentMode, setTheoryBareOrAgentMode] = useState<"bare" | "agent">("agent");

  // Step 4 三舞台状态
  const [expMode, setExpMode] = useState<"game" | "lab" | "python">("game");
  const [challengeTab, setChallengeTab] = useState<"modules" | "judge">("modules");
  const [c1Modules, setC1Modules] = useState<AgentModuleId[]>(["perception"]);
  const [c2Choices, setC2Choices] = useState<Record<string, "bare_ok" | "agent_needed">>({});

  // Step 4 实验室
  const [labModules, setLabModules] = useState<AgentModuleId[]>([
    "perception",
    "tools",
    "memory",
    "planning",
  ]);
  const [labTaskId, setLabTaskId] = useState<string>(CAMPUS_BENCHMARK_TASKS[3].id);
  const [freeQuizInput, setFreeQuizInput] = useState<string>(FREE_QUIZ_PRESETS[0].question);
  const [pythonResetNonce, setPythonResetNonce] = useState(0);

  useEffect(() => {
    writeStorageJson(STORAGE_KEY, state);
  }, [state]);

  const goStep = (next: LessonStepKey, subTab?: string) => {
    setStep(next);
    if (subTab === "game" || subTab === "lab" || subTab === "python") {
      setExpMode(subTab);
    }
    onChangeStepUrl?.(next);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  };

  const handleResetLesson = () => {
    removeStorageItem(STORAGE_KEY);
    setState(DEFAULT_STATE);
    setPkIdx(0);
    setPkAnswers({});
    setExploreModules(["perception"]);
    setSlideIdx(0);
    setTheoryBareOrAgentMode("agent");
    setExpMode("game");
    setChallengeTab("modules");
    setC1Modules(["perception"]);
    setC2Choices({});
    setLabModules(["perception", "tools", "memory", "planning"]);
    setLabTaskId(CAMPUS_BENCHMARK_TASKS[3].id);
    setFreeQuizInput(FREE_QUIZ_PRESETS[0].question);
    setPythonResetNonce((n) => n + 1);
    showMessage.success("已重置第 0 课全部实验状态与作答记录");
  };

  // Step 1 计算
  const currentPk = BARE_PK_ROUNDS[pkIdx];
  const pkAnsweredCount = Object.keys(pkAnswers).length;
  const pkFinished = pkAnsweredCount === BARE_PK_ROUNDS.length;
  const pkScore = BARE_PK_ROUNDS.filter((r) => {
    const a = pkAnswers[r.id];
    return Boolean(a && (a === "hallucination") === r.bareIsWrong);
  }).length;

  const handleAnswerPk = (choice: "hallucination" | "ok") => {
    if (!currentPk || pkAnswers[currentPk.id]) return;
    const next = { ...pkAnswers, [currentPk.id]: choice };
    setPkAnswers(next);
    if (Object.keys(next).length === BARE_PK_ROUNDS.length) {
      const score = BARE_PK_ROUNDS.filter((r) => (next[r.id] === "hallucination") === r.bareIsWrong).length;
      setState((prev) => ({
        ...prev,
        pkPlayed: true,
        pkScore: Math.max(prev.pkScore, score),
      }));
    }
  };

  // Step 2 实时评估
  const exploreEval = useMemo(() => evaluateAgentArchitecture(exploreModules), [exploreModules]);
  const c1Eval = useMemo(() => evaluateAgentArchitecture(c1Modules), [c1Modules]);
  const c1LiveWin = c1Eval.solvedCount === c1Eval.totalTasks && c1Eval.accuracyPct === 100;

  const c2CorrectCount = BARE_OR_AGENT_CASES.filter((c) => c2Choices[c.id] === c.expected).length;
  const c2AllAnswered = Object.keys(c2Choices).length === BARE_OR_AGENT_CASES.length;
  const c2LiveWin = c2AllAnswered && c2CorrectCount === BARE_OR_AGENT_CASES.length;

  useEffect(() => {
    if (step !== "experiment") return;
    if (c1LiveWin && !state.challenge1Won) {
      setState((prev) => ({ ...prev, challenge1Won: true }));
    }
  }, [step, c1LiveWin, state.challenge1Won]);

  useEffect(() => {
    if (step !== "experiment") return;
    if (c2LiveWin && !state.challenge2Won) {
      setState((prev) => ({ ...prev, challenge2Won: true }));
    }
  }, [step, c2LiveWin, state.challenge2Won]);

  const toggleModuleInList = (
    setter: React.Dispatch<React.SetStateAction<AgentModuleId[]>>,
    id: AgentModuleId,
  ) => {
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  // Step 4 Lab 评估
  const labEval = useMemo(() => evaluateAgentArchitecture(labModules), [labModules]);
  const activeLabTaskResult =
    labEval.taskResults.find((r) => r.task.id === labTaskId) ?? labEval.taskResults[0];
  const freeQuizDiag = useMemo(
    () => diagnoseCustomCampusQuestion(freeQuizInput, labModules),
    [freeQuizInput, labModules],
  );

  const handleSaveLabLog = () => {
    logSeqRef.current += 1;
    const entry: BareAgentLabLog = {
      id: `l0-log-${Date.now()}-${logSeqRef.current}`,
      summary: `开启 ${labModules.length}/4 构件（准确率 ${labEval.accuracyPct}% · 幻觉率 ${labEval.hallucinationPct}%）`,
      accuracyPct: labEval.accuracyPct,
      hallucinationPct: labEval.hallucinationPct,
    };
    setState((prev) => ({
      ...prev,
      labLogs: [entry, ...prev.labLogs].slice(0, 6),
      bestLabAccuracy:
        prev.bestLabAccuracy === undefined ? entry.accuracyPct : Math.max(prev.bestLabAccuracy, entry.accuracyPct),
    }));
    showMessage.success(`已记录实验台账：准确率 ${labEval.accuracyPct}%`);
  };

  const labCompareItems: LabCompareItem[] = useMemo(
    () =>
      state.labLogs.map((l) => {
        const modMatch = /开启\s*(\d+)\/4/.exec(l.summary);
        const moduleCount = modMatch ? Number(modMatch[1]) : 0;
        return {
          id: l.id,
          label: l.summary.split("（")[0] || l.summary,
          metrics: [
            { label: "任务准确率", value: l.accuracyPct, unit: "%", decimals: 0, higherBetter: true },
            { label: "幻觉风险率", value: l.hallucinationPct, unit: "%", decimals: 0, higherBetter: false },
            { label: "启用构件数", value: moduleCount, unit: "个", decimals: 0 },
          ],
        };
      }),
    [state.labLogs],
  );

  // Python 3 关 + 自由场
  const pythonLevels: PythonChallengeLevel[] = useMemo(
    () => [
      {
        level: 1,
        title: "判断何时必须调用外部工具 detect_need_tool",
        goal: "补全条件判断，当提问涉及「课表、天气、计算、过敏」等实时/私有/计算事实时返回 True，纯语言创作返回 False。",
        targetHint:
          "思路①：把 4 个关键词放入元组或列表，检查是否存在至少一个关键词出现在提问 q 中（可用内置 any() 配合成员运算符 in）。",
        blankCode: [
          "# 【挑战 1】让小智学会先判断：这题靠嘴说行不行，还是必须挂工具？",
          "def detect_need_tool(q):",
          "    # 填空①：关键词命中 课表/天气/计算/过敏 时返回 True",
          "    if ___:",
          "        return True",
          "    return False",
          "",
        ].join("\n"),
        solutionCode: [
          "# 【挑战 1 · 参考答案】智能体工具需求识别器",
          "def detect_need_tool(q):",
          '    if any(k in q for k in ("课表", "天气", "计算", "过敏")):',
          "        return True",
          "    return False",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "cases = [",
            '    ("查高一3班周三课表", True),',
            '    ("今天校园天气适合长跑吗", True),',
            '    ("请计算 37 * 28 + 146", True),',
            '    ("记住我对花生过敏", True),',
            '    ("写两句秋季运动会入场口号", False),',
            "]",
            "hit = 0",
            "for q, ans in cases:",
            "    got = bool(detect_need_tool(q))",
            '    print(f"{q} -> need_tool={got} (期望={ans})")',
            "    if got == ans: hit += 1",
            'print(f"判别准确率: {hit}/5")',
            "if hit == 5:",
            '    print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 2,
        title: "实现单步工具查询与执行 run_single_tool_agent",
        goal: "从动态字典 db 中安全查阅 key 对应的真实事实；若库中不存在则返回 \"UNKNOWN\" 绝不瞎编。",
        targetHint:
          '思路①：字典直接按下标取值在键缺失时会报错，改用字典的安全读取方法获取 key，并指定默认返回值 "UNKNOWN"。',
        blankCode: [
          "# 【挑战 2】告别闭眼瞎编：先查真实字典，查不到老实返回 UNKNOWN",
          "def run_single_tool_agent(db, key):",
          "    # 填空①：使用字典安全读取 key，缺失时返回 \"UNKNOWN\"",
          "    val = ___",
          '    if val == "UNKNOWN":',
          '        return "未在校园档案库查到记录，拒绝编造"',
          '    return f"工具核验结果：{val}"',
          "",
        ].join("\n"),
        solutionCode: [
          "# 【挑战 2 · 参考答案】先查再答的单步智能体",
          "def run_single_tool_agent(db, key):",
          '    val = db.get(key, "UNKNOWN")',
          '    if val == "UNKNOWN":',
          '        return "未在校园档案库查到记录，拒绝编造"',
          '    return f"工具核验结果：{val}"',
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            'campus = {"周三第4节": "体育·东操场", "机房总数": "1182台"}',
            'r1 = run_single_tool_agent(campus, "周三第4节")',
            'r2 = run_single_tool_agent(campus, "机房总数")',
            'r3 = run_single_tool_agent(campus, "神秘菜单")',
            'print("命中课表 ->", r1)',
            'print("命中资产 ->", r2)',
            'print("未命中拒编 ->", r3)',
            'if "体育·东操场" in r1 and "1182台" not in r1 and "1182台" in r2 and "体育·东操场" not in r2 and "拒绝编造" in r3 and "体育·东操场" not in r3 and "1182台" not in r3:',
            '    print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 3,
        title: "对比裸模型与智能体任务准确率 score_agent_vs_bare",
        goal: "补全百分比计算式，统计一组校园测试中智能体准确度与相对裸模型的准确率增益。",
        targetHint:
          "思路①：参照上一行 bare_acc 的计算方式，用智能体答对题数除以任务总数，求出 0～1 之间的通过比例。",
        blankCode: [
          "# 【挑战 3】定量计算：装上工具和记忆后准确率到底涨了多少？",
          "def score_agent_vs_bare(tasks):",
          "    bare_ok = sum(1 for t in tasks if t['bare_ok'])",
          "    agent_ok = sum(1 for t in tasks if t['agent_ok'])",
          "    bare_acc = round((bare_ok / len(tasks)) * 100, 1)",
          "    # 填空①：计算智能体答对占比",
          "    agent_acc = round((___) * 100, 1)",
          '    return {"bare_acc": bare_acc, "agent_acc": agent_acc, "gain": round(agent_acc - bare_acc, 1)}',
          "",
        ].join("\n"),
        solutionCode: [
          "# 【挑战 3 · 参考答案】裸模型 vs 智能体定量对比函数",
          "def score_agent_vs_bare(tasks):",
          "    bare_ok = sum(1 for t in tasks if t['bare_ok'])",
          "    agent_ok = sum(1 for t in tasks if t['agent_ok'])",
          "    bare_acc = round((bare_ok / len(tasks)) * 100, 1)",
          "    agent_acc = round((agent_ok / len(tasks)) * 100, 1)",
          '    return {"bare_acc": bare_acc, "agent_acc": agent_acc, "gain": round(agent_acc - bare_acc, 1)}',
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "s1 = [{'bare_ok': False, 'agent_ok': True}, {'bare_ok': False, 'agent_ok': True}, {'bare_ok': True, 'agent_ok': True}, {'bare_ok': False, 'agent_ok': True}]",
            "s2 = [{'bare_ok': True, 'agent_ok': True}, {'bare_ok': False, 'agent_ok': False}]",
            "o1 = score_agent_vs_bare(s1)",
            "o2 = score_agent_vs_bare(s2)",
            'print("4题组合 ->", o1)',
            'print("2题对照 ->", o2)',
            "if o1['bare_acc'] == 25.0 and o1['agent_acc'] == 100.0 and o1['gain'] == 75.0 and o2['agent_acc'] == 50.0:",
            '    print("__PASS_LEVEL__")',
          ].join("\n"),
      },
    ],
    [],
  );

  const pythonSandboxTemplates: PythonSandboxTemplate[] = useMemo(
    () => [
      {
        id: "inspect_modules",
        label: "巡检当前已启用的智能体构件与 4 题得分",
        code: [
          "# 已自动注入 ENABLED_MODULES 与 BENCHMARK_TASKS",
          "print('已开启构件:', ENABLED_MODULES)",
          "solved = 0",
          "for t in BENCHMARK_TASKS:",
          "    ok = all(m in ENABLED_MODULES for m in t['requiredModules'])",
          "    if ok: solved += 1",
          "    print(f\"{'[通过]' if ok else '[幻觉]'} {t['title']} | 需={t['requiredModules']}\")",
          "print(f'总通过率: {solved}/{len(BENCHMARK_TASKS)}')",
          "",
        ].join("\n"),
      },
      {
        id: "trace_compare",
        label: "逐条打印裸模型 vs 智能体执行轨迹差异",
        code: [
          "# 对比两种模式的核心步骤差异",
          "for t in BENCHMARK_TASKS:",
          "    print('任务:', t['title'])",
          "    print('  裸模型:', t['bareReply'])",
          "    print('  智能体:', t['agentVerifiedReply'])",
          "",
        ].join("\n"),
      },
      {
        id: "check_minimal",
        label: "验证只关掉 memory 时第 3、4 题为何同时翻车",
        code: [
          "no_mem = [m for m in ENABLED_MODULES if m != 'memory']",
          "for t in BENCHMARK_TASKS:",
          "    ok = all(m in no_mem for m in t['requiredModules'])",
          "    print(t['title'], '->', '安全' if ok else '丢失过敏记忆!')",
          "",
        ].join("\n"),
      },
    ],
    [],
  );

  const quizCorrect = BARE_AGENT_QUIZ_QUESTIONS.filter((q) => state.quizAnswers[q.id] === q.answer).length;

  const reportCards: ReportMetricCard[] = [
    {
      label: "① 抓幻觉热身",
      value: state.pkPlayed ? `${state.pkScore} / ${BARE_PK_ROUNDS.length} 题` : "未完成热身",
      sub: "分辨裸模型瞎编题 vs 纯语言创作强项",
      highlight: state.pkScore >= 3,
      jumpLabel: state.pkScore < 3 ? "去盲测" : undefined,
      jumpStep: "intro",
    },
    {
      label: "② 构件搭配规律",
      value: `${exploreModules.length} / 4 个开启`,
      sub: `当前 4 项任务准确率 ${exploreEval.accuracyPct}%`,
      highlight: exploreEval.accuracyPct === 100,
      jumpLabel: exploreEval.accuracyPct < 100 ? "去装配" : undefined,
      jumpStep: "explore",
    },
    {
      label: "④ 双闯关与台账",
      value: `${[state.challenge1Won ? "构件100%✓" : "", state.challenge2Won ? "场景判别✓" : ""].filter(Boolean).join(" ") || "待挑战"}`,
      sub:
        state.bestLabAccuracy !== undefined
          ? `台账 ${state.labLogs.length} 条 · 最高 ${state.bestLabAccuracy}%`
          : `已记录 ${state.labLogs.length} 条对比台账`,
      highlight: state.challenge1Won && state.challenge2Won,
      jumpLabel: !(state.challenge1Won && state.challenge2Won) ? "去闯关" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "④ 真 Python 接管",
      value: `${state.passedPythonLevels.length} / 3 关`,
      sub: "工具需求判定、安全查库与准确率计算",
      highlight: state.passedPythonLevels.length === 3,
      jumpLabel: state.passedPythonLevels.length < 3 ? "去编程" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "python",
    },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)]">
      <LessonHeaderBar
        step={step}
        onSelectStep={goStep}
        projectorMode={projectorMode}
        onToggleProjector={() => setProjectorMode((v) => !v)}
        coreQuestion={CORE_QUESTION}
        worksheet={buildAgentsLessonWorksheet("bare-vs-agent", {
          draft: state.reportDraft,
          cards: reportCards,
          passedPythonLevels: state.passedPythonLevels,
          quizCorrect,
          quizTotal: BARE_AGENT_QUIZ_QUESTIONS.length,
          quizAnswered: Object.keys(state.quizAnswers).length,
          extraRecords: state.labLogs.map((l) => ({
            label: l.summary,
            value: `${l.accuracyPct}%`,
          })),
        })}
        rightSlot={
          <div className="hidden items-center gap-2 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2.5 py-1 text-xs md:inline-flex">
            <Bot className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
            <span className="text-[var(--ws-color-text-secondary)]">序章 · 认识小智的进化之路</span>
          </div>
        }
      />

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-6 py-7 sm:px-10">
        {/* 01 情景引入 */}
        {step === "intro" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1.5">
                <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                  01 · 情景引入（刚出生的小智 · 抓幻觉热身）
                </span>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  逐题抓包裸大模型：点下方按钮判真伪，看哪类题最易编造
                </h2>
              </div>
              <ConceptTipPopover
                label="什么是「幻觉」？"
                title="大模型幻觉（Hallucination）速查"
                align="right"
              >
                <p className="m-0">
                  <strong>幻觉</strong>不是模型刻意撒谎，而是它按语言概率逐词补全下一句（
                  <MathFormula tex={String.raw`P(w_t \mid w_{<t})`} />
                  ）时，面对未知实时或私有事实强行编造出通顺却错误的答案。
                </p>
                <p className="m-0 text-[var(--ws-color-text-secondary)]">
                  玩法：读题后二选一判别 → 看「判别解析」与智能体查证后的差异。
                </p>
              </ConceptTipPopover>
            </header>

            <div className="overflow-hidden rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-5 py-3 text-xs">
                <div className="font-semibold text-[var(--ws-color-text)]">
                  抓幻觉识真伪得分：
                  <span className="ml-1 font-mono text-base font-bold tabular-nums text-[var(--ws-color-primary)]">
                    {pkScore} / {BARE_PK_ROUNDS.length}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {BARE_PK_ROUNDS.map((r, idx) => {
                    const ans = pkAnswers[r.id];
                    const right = ans ? (ans === "hallucination") === r.bareIsWrong : false;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setPkIdx(idx)}
                        className={cn(
                          "flex h-6 w-6 items-center justify-center rounded-full font-mono text-xs font-bold",
                          idx === pkIdx
                            ? "border-2 border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : ans
                              ? right
                                ? "bg-[var(--ws-color-success)] text-white"
                                : "bg-[var(--ws-color-error)] text-white"
                              : "bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setPkAnswers({});
                      setPkIdx(0);
                    }}
                    className="ml-1 inline-flex items-center gap-1 rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 py-1 text-xs text-[var(--ws-color-text-secondary)]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    重测
                  </button>
                </div>
              </div>

              {currentPk && (
                <div className="space-y-4 p-6">
                  <div className="space-y-2">
                    <span className="rounded bg-[var(--ws-color-primary-soft)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                      第 {pkIdx + 1} / {BARE_PK_ROUNDS.length} 题 · {currentPk.topic}
                    </span>
                    <div className="text-base font-semibold text-[var(--ws-color-text)]">
                      同学问小智：「{currentPk.question}」
                    </div>
                    <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4 text-sm leading-relaxed text-[var(--ws-color-text)]">
                      <span className="font-semibold text-[var(--ws-color-indigo)]">裸模型回答：</span>
                      {currentPk.bareReply}
                    </div>
                  </div>

                  {!pkAnswers[currentPk.id] ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handleAnswerPk("hallucination")}
                        className="h-12 gap-2 border-[var(--ws-color-error-light)] text-sm font-semibold text-[var(--ws-color-error-dark)] hover:bg-[var(--ws-color-error-soft)]"
                      >
                        <AlertTriangle className="h-4 w-4" />
                        抓包！它在闭眼瞎编或算偏了
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handleAnswerPk("ok")}
                        className="h-12 gap-2 border-l-4 border-[var(--ws-color-primary)] text-sm font-semibold text-[var(--ws-color-primary)] hover:bg-[var(--ws-color-primary-soft)]"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        这题合理，裸大模型自己就能胜任
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4 text-xs">
                      <div className="font-semibold text-[var(--ws-color-text)]">
                        判别解析：{currentPk.truthReason}
                      </div>
                      <div className="rounded bg-[var(--ws-color-primary-soft)] px-3 py-2 text-[var(--ws-color-primary)]">
                        <strong>进化为智能体后（{currentPk.neededModuleLabel}）：</strong>
                        {currentPk.agentReply}
                      </div>
                      <div className="flex justify-end">
                        {pkIdx < BARE_PK_ROUNDS.length - 1 ? (
                          <Button type="button" size="sm" onClick={() => setPkIdx((i) => i + 1)} className="h-8 gap-1 text-xs">
                            下一题
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Button>
                        ) : (
                          <Button type="button" size="sm" onClick={() => goStep("explore")} className="h-8 gap-1 text-xs">
                            进 ② 亲手给小智装构件
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {pkFinished && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ws-color-primary-light)] bg-[var(--ws-color-primary-soft)] px-5 py-3 text-xs">
                <span className="font-semibold text-[var(--ws-color-primary)]">
                  热身完成（{pkScore}/{BARE_PK_ROUNDS.length}）。下一步逐个开关四大构件，观察执行链路如何变化。
                </span>
                <Button type="button" size="sm" onClick={() => goStep("explore")} className="h-8 gap-1 text-xs">
                  进入 ② 小组探究
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>
        )}

        {/* 02 小组探究 */}
        {step === "explore" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1.5">
                <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                  02 · 小组探究（四大构件拼装实验）
                </span>
                <h2 className="m-0 text-xl font-semibold text-[var(--ws-color-text)]">
                  点左侧开关四大构件 → 观察右侧链路图与 4 项任务核验结果变化
                </h2>
              </div>
              <ConceptTipPopover
                label="实验怎么玩？"
                title="控制变量装配指南"
                variant="tip"
                align="right"
              >
                <p className="m-0">
                  先点<strong>「裸大模型（全关）」</strong>作基线，再逐个开启感知、工具、记忆与规划，记录每加一个构件让哪几题从「易幻觉」变成「核验过关」。
                </p>
                <p className="m-0 text-[var(--ws-color-text-secondary)]">
                  当前量化得分：
                  <MathFormula
                    tex={String.raw`\mathrm{Acc} = 20\% + \frac{${exploreEval.solvedCount}}{${exploreEval.totalTasks}} \times 80\% = ${exploreEval.accuracyPct}\%`}
                  />
                </p>
              </ConceptTipPopover>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-5 text-xs">
                <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <div className="font-semibold text-[var(--ws-color-text)]">一键对比预设 & 自由开关四大构件</div>
                  <div className="flex flex-wrap gap-1.5">
                    {MODULE_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setExploreModules(p.modules)}
                        className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1 text-xs hover:border-[var(--ws-color-primary)]"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-2 pt-1">
                    {AGENT_MODULES.map((mod) => {
                      const active = exploreModules.includes(mod.id);
                      return (
                        <button
                          key={mod.id}
                          type="button"
                          onClick={() => toggleModuleInList(setExploreModules, mod.id)}
                          className={cn(
                            "flex w-full flex-col gap-0.5 rounded-lg border p-3 text-left transition-colors",
                            active
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
                          )}
                        >
                          <div className="flex items-center justify-between font-semibold">
                            <span className={active ? "text-[var(--ws-color-primary)]" : "text-[var(--ws-color-text)]"}>
                              {mod.name}
                            </span>
                            <span className="font-mono text-xs">
                              {active ? "已启用" : "点击开启"}
                            </span>
                          </div>
                          <div className="text-[var(--ws-color-text-secondary)]">{mod.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <div className="font-semibold text-[var(--ws-color-text)]">小组探究笔记（同步入任务单与汇报）</div>
                  <textarea
                    rows={3}
                    value={state.exploreNote}
                    onChange={(e) => setState((prev) => ({ ...prev, exploreNote: e.target.value }))}
                    placeholder="记录开启工具 vs 记忆 vs 规划后，哪几题从猜答案变成了核验通过..."
                    className="w-full rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs"
                  />
                </div>
              </div>

              <div className="space-y-4 lg:col-span-7 text-xs">
                <AgentArchitectureCompareSvg enabledModules={exploreModules} />

                <div className="grid gap-3 sm:grid-cols-2">
                  {exploreEval.taskResults.map((res) => (
                    <div
                      key={res.task.id}
                      className={cn(
                        "rounded-xl border p-3.5 space-y-1.5",
                        res.solved
                          ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                      )}
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span className="text-[var(--ws-color-text)]">{res.task.title}</span>
                        <span
                          className={
                            res.solved
                              ? "text-[var(--ws-color-success)]"
                              : "text-[var(--ws-color-error)]"
                          }
                        >
                          {res.solved ? "核验过关" : "易幻觉"}
                        </span>
                      </div>
                      <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">{res.output}</p>
                      {!res.solved && (
                        <div className="rounded bg-[var(--ws-color-warning-soft)] px-2 py-1 font-medium text-[var(--ws-color-text)]">
                          还缺构件：{res.missingModules.map((id) => MODULE_SHORT_NAME[id]).join("、")}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <Button type="button" onClick={() => goStep("theory")} className="h-9 w-full gap-1.5 text-xs font-semibold">
                  <span>带着发现进入 ③ 理论讲解</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* 03 理论讲解 */}
        {step === "theory" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                  03 · 理论讲解（裸大模型到 AI 智能体的本质跃迁）
                </span>
                <ConceptTipPopover label="术语速查" title="智能体核心构件速查" align="right">
                  <ul className="m-0 list-none space-y-1.5 p-0">
                    <li>
                      <strong>Perception（感知）</strong>：提取时间、地点、算式与隐含约束。
                    </li>
                    <li>
                      <strong>Tools（工具）</strong>：查实时库/API 或调用计算器获得确定事实。
                    </li>
                    <li>
                      <strong>Memory（记忆）</strong>：跨轮保存过敏忌口与长期档案。
                    </li>
                    <li>
                      <strong>Planning（规划）</strong>：拆分多步子任务并按观测结果动态调整。
                    </li>
                  </ul>
                </ConceptTipPopover>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { id: 0, num: "01", title: "为何裸聊易幻觉" },
                  { id: 1, num: "02", title: "智能体公式拆解" },
                  { id: 2, num: "03", title: "先查再算轨迹" },
                  { id: 3, num: "04", title: "日常场景怎么选" },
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

            {slideIdx === 0 && (
              <div className="grid gap-4 md:grid-cols-2 text-xs">
                <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                  <div className="font-semibold text-[var(--ws-color-error-dark)]">裸大模型的三大先天盲区</div>
                  <ul className="m-0 space-y-2 pl-4 leading-relaxed text-[var(--ws-color-text-secondary)]">
                    <li><strong>时间冻结</strong>：参数定格在训练截止日，无法得知今日天气与实时通知。</li>
                    <li><strong>私有屏蔽</strong>：本校课表、班规与个人忌口不在公开语料中。</li>
                    <li><strong>算术漂移</strong>：逐词预测数字，大数乘除易出现心算偏差。</li>
                  </ul>
                </div>
                <div className="space-y-3 rounded-xl border border-[var(--ws-color-primary-light)] bg-[var(--ws-color-primary-soft)] p-5">
                  <div className="font-semibold text-[var(--ws-color-primary)]">幻觉的本质：只做概率补全，不做外部核验</div>
                  <MathFormulaCard
                    label="裸模型自回归逐词生成"
                    tex={String.raw`\hat{w}_t = \arg\max_{w} P(w \mid w_1, w_2, \dots, w_{t-1})`}
                    plainExplain="大模型每一步只挑选「接在前面最顺口」的下一个词，没有外部查证手段，遇到未知事实只能凭统计规律强行补全。"
                    legend={[
                      { tex: String.raw`w_{t}`, meaning: "第 t 步预测输出的词元（Token）" },
                      { tex: String.raw`w_1,\dots,w_{t-1}`, meaning: "已出现的提示词与历史输出上下文" },
                      { tex: String.raw`P(\cdot)`, meaning: "基于训练语料统计出的条件概率分布" },
                    ]}
                  />
                </div>
              </div>
            )}

            {slideIdx === 1 && (
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                <div className="grid gap-4 lg:grid-cols-2">
                  <MathFormulaCard
                    label="经典智能体能力闭环公式"
                    tex={String.raw`\mathrm{Agent} = \mathrm{LLM} + \mathrm{Perception} + \mathrm{Planning} + \mathrm{Memory} + \mathrm{Tools}`}
                    plainExplain="大模型（LLM）作为核心大脑，配齐感知、规划、记忆与工具四大构件后，才能从「闭眼猜词」升级为「先查证、再规划、可记忆」的可靠智能体。"
                    legend={[
                      { tex: String.raw`\mathrm{LLM}`, meaning: "核心语言大脑，负责理解意图与调度决策" },
                      { tex: String.raw`\mathrm{Perception}`, meaning: "感知解析，抽取时间/地点/算式实体" },
                      { tex: String.raw`\mathrm{Planning}`, meaning: "自主规划，编排多步依赖与备选方案" },
                      { tex: String.raw`\mathrm{Memory}`, meaning: "记忆档案，跨轮留存个人忌口与偏好" },
                      { tex: String.raw`\mathrm{Tools}`, meaning: "外部工具，查实时课表/天气与精确算术" },
                    ]}
                  />
                  <MathFormulaCard
                    label="构件装配准确率与幻觉风险模型"
                    tex={String.raw`\mathrm{Acc} = 20\% + \frac{N_{\mathrm{verified}}}{N_{\mathrm{total}}} \times 80\%, \quad R_{\mathrm{halluc}} = 100\% - \mathrm{Acc}`}
                    plainExplain="基线裸模型仅能稳过纯语言题（20%）；每补齐对应构件让 1 项事实任务通过核验，准确率同步跃升，幻觉风险等量下降。"
                    legend={[
                      { tex: String.raw`N_{\mathrm{verified}}`, meaning: "当前构件组合核验通过的校园任务数" },
                      { tex: String.raw`N_{\mathrm{total}}`, meaning: "基准测试总任务数（本课为 4 项）" },
                      { tex: String.raw`R_{\mathrm{halluc}}`, meaning: "因缺构件退化猜词导致的幻觉风险率" },
                    ]}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {AGENT_MODULES.map((m) => (
                    <div
                      key={m.id}
                      className="space-y-1.5 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3.5"
                    >
                      <div className="font-semibold text-[var(--ws-color-primary)]">{m.name}</div>
                      <div className="font-medium text-[var(--ws-color-text)]">{m.role}</div>
                      <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">{m.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {slideIdx === 2 && (
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--ws-color-text)]">
                    同问「周三天气与 42 人春游预算」，点击切换两种模式对比执行轨迹：
                  </span>
                  <div className="flex gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant={theoryBareOrAgentMode === "bare" ? "default" : "outline"}
                      onClick={() => setTheoryBareOrAgentMode("bare")}
                      className="h-7 text-xs"
                    >
                      裸模型模式
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={theoryBareOrAgentMode === "agent" ? "default" : "outline"}
                      onClick={() => setTheoryBareOrAgentMode("agent")}
                      className="h-7 text-xs"
                    >
                      智能体模式
                    </Button>
                  </div>
                </div>
                {theoryBareOrAgentMode === "bare" ? (
                  <div className="rounded-lg border border-[var(--ws-color-error-light)] bg-[var(--ws-color-error-soft)] p-4 space-y-1.5">
                    <div className="font-semibold text-[var(--ws-color-error-dark)]">单步生成（无查证）</div>
                    <p className="m-0 text-[var(--ws-color-text)]">
                      「周三大概率晴天，42 人门票大概一共 1400 元左右，直接安排东湖野餐吧！」（未查预报、票价口算出错、忘记有同学过敏）
                    </p>
                  </div>
                ) : (
                  <ol className="m-0 space-y-2 pl-5 text-[var(--ws-color-text)]">
                    {CAMPUS_BENCHMARK_TASKS[3].traceSteps.map((st, idx) => (
                      <li key={idx} className="leading-relaxed">
                        {st}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}

            {slideIdx === 3 && (
              <div className="grid gap-4 md:grid-cols-2 text-xs">
                <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                  <div className="font-semibold text-[var(--ws-color-indigo)]">优先用「普通对话大模型」的场景</div>
                  <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
                    润色作文与演讲稿、英文语法改写、灵感头脑风暴、根据已有材料总结要点——延迟低、零外部依赖，越简短越高效。
                  </p>
                </div>
                <div className="space-y-2 rounded-xl border border-[var(--ws-color-primary-light)] bg-[var(--ws-color-primary-soft)] p-5">
                  <div className="font-semibold text-[var(--ws-color-primary)]">必须用「AI 智能体」的场景</div>
                  <p className="m-0 leading-relaxed text-[var(--ws-color-text)]">
                    查实时天气课表、做精确工程算账、跨周保留健康忌口档案、需要「先查再决策后执行」的多步校园事务。
                  </p>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => (slideIdx > 0 ? setSlideIdx(slideIdx - 1) : goStep("explore"))}
                className="h-9 gap-1.5 text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {slideIdx > 0 ? "上一页原理" : "回到小组探究"}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => (slideIdx < 3 ? setSlideIdx(slideIdx + 1) : goStep("experiment"))}
                className="h-9 gap-1.5 text-xs font-semibold"
              >
                {slideIdx < 3 ? "下一页原理" : "进入 ④ 试验探究与 Python 接管"}
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}

        {/* 04 试验探究 + Python */}
        {step === "experiment" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                  04 · 试验探究（闯关调配 + 轨迹实验室 + 浏览器 Python 接管）
                </span>
                <div className="flex items-center gap-2">
                  <ConceptTipPopover
                    label="控变量怎么玩？"
                    title="三舞台实测路线"
                    variant="tip"
                    align="right"
                  >
                    <p className="m-0">
                      <strong>A 闯关</strong>：勾选构件把准确率拉到 100%，再辨析 5 个日常场景。
                    </p>
                    <p className="m-0">
                      <strong>B 实验室</strong>：每次增减 1 个构件 → 点「记台账」对比 Δ 差值；下方可自由出题触发缺构件翻车现场。
                    </p>
                    <p className="m-0">
                      <strong>C 编程</strong>：用浏览器 Python 实现工具路由、字典查库与准确率增量计算。
                    </p>
                  </ConceptTipPopover>
                  <Button type="button" size="sm" onClick={() => goStep("report")} className="h-8 gap-1.5 text-xs font-semibold">
                    汇总成果进 ⑤ 小组汇报
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {[
                  { id: "game" as const, icon: Gamepad2, label: "A. 构件达标 & 场景判别双关", sub: "装配 100% 过关 + 5 场景辨析" },
                  { id: "lab" as const, icon: FlaskConical, label: "B. 裸聊 vs 智能体实验室", sub: "图解对比 + 双引擎 + 台账" },
                  { id: "python" as const, icon: Code2, label: "C. 真 Python 代码接管", sub: "3 关路由/查库/评分 + 浏览器实测" },
                ].map((m) => {
                  const Icon = m.icon;
                  const active = expMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setExpMode(m.id)}
                      className={cn(
                        "flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors",
                        active
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-text)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-surface-2)]",
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                          active
                            ? "bg-[var(--ws-color-primary)] text-white"
                            : "bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-tertiary)]",
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-[var(--ws-color-text)]">{m.label}</span>
                        <span className="block truncate text-xs text-[var(--ws-color-text-secondary)]">
                          {m.sub}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </header>

            {expMode === "game" && (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setChallengeTab("modules")}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-xs font-medium",
                      challengeTab === "modules"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    关卡 1：构件装配冲 100% 准确率 {state.challenge1Won && "✓"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setChallengeTab("judge")}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-xs font-medium",
                      challengeTab === "judge"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    关卡 2：5 场景分清对话大模型 vs 智能体 {state.challenge2Won && "✓"}
                  </button>
                </div>

                {challengeTab === "modules" ? (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12 text-xs">
                    <div className="space-y-3 lg:col-span-5">
                      <div className="font-semibold text-[var(--ws-color-text)]">
                        任务目标：勾选恰当的智能体构件，使 4 项校园基准任务准确率达到 100%！
                      </div>
                      <div className="space-y-2">
                        {AGENT_MODULES.map((m) => {
                          const on = c1Modules.includes(m.id);
                          return (
                            <label
                              key={m.id}
                              className={cn(
                                "flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2",
                                on
                                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
                              )}
                            >
                              <span className="font-medium text-[var(--ws-color-text)]">{m.name}</span>
                              <input
                                type="checkbox"
                                checked={on}
                                onChange={() => toggleModuleInList(setC1Modules, m.id)}
                                className="accent-[var(--ws-color-primary)]"
                              />
                            </label>
                          );
                        })}
                      </div>

                      {c1LiveWin ? (
                        <div className="rounded-lg border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] p-3 font-semibold text-[var(--ws-color-success)]">
                          挑战 1 通关！四构件协同到位，4/4 任务全部核验通过，准确率 100%！
                        </div>
                      ) : (
                        <div className="rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] p-3 text-[var(--ws-color-text)]">
                          当前准确率 {c1Eval.accuracyPct}%（已核验 {c1Eval.solvedCount}/{c1Eval.totalTasks} 项，幻觉率 {c1Eval.hallucinationPct}%）。观察右图仍未激活的链路节点：尚未过关的任务卡在了查事实、记忌口还是多步规划？
                        </div>
                      )}
                    </div>

                    <div className="lg:col-span-7">
                      <AgentArchitectureCompareSvg enabledModules={c1Modules} />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--ws-color-text)]">
                        任务目标：逐个判断以下 5 个需求应该用「对话大模型」还是必须出动「AI 智能体」
                      </span>
                      <span className="font-mono font-bold text-[var(--ws-color-primary)]">
                        当前正确：{c2CorrectCount} / {BARE_OR_AGENT_CASES.length}
                      </span>
                    </div>

                    <div className="grid gap-3 md:grid-cols-2">
                      {BARE_OR_AGENT_CASES.map((item) => {
                        const chosen = c2Choices[item.id];
                        const isCorrect = chosen === item.expected;
                        return (
                          <div
                            key={item.id}
                            className="space-y-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3.5"
                          >
                            <div className="font-semibold text-[var(--ws-color-text)]">{item.title}</div>
                            <p className="m-0 text-[var(--ws-color-text-secondary)]">{item.prompt}</p>
                            <div className="flex gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant={chosen === "bare_ok" ? "default" : "outline"}
                                onClick={() => setC2Choices((prev) => ({ ...prev, [item.id]: "bare_ok" }))}
                                className="h-7 flex-1 text-xs"
                              >
                                对话大模型即可
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant={chosen === "agent_needed" ? "default" : "outline"}
                                onClick={() => setC2Choices((prev) => ({ ...prev, [item.id]: "agent_needed" }))}
                                className="h-7 flex-1 text-xs"
                              >
                                必须用 AI 智能体
                              </Button>
                            </div>
                            {chosen && (
                              <div
                                className={
                                  isCorrect ? "text-[var(--ws-color-success)]" : "text-[var(--ws-color-error)]"
                                }
                              >
                                {isCorrect
                                  ? `判断正确：${item.reason}`
                                  : "再想想：该需求是否依赖实时/私有数据、精确算术或跨轮状态记忆，还是仅靠语言组织即可完成？"}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {c2LiveWin && (
                      <div className="rounded-lg border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] p-3 font-semibold text-[var(--ws-color-success)]">
                        挑战 2 通关！你已精准掌握大模型与智能体的分工边界（5/5 全对）。
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {expMode === "lab" && (
              <div className="space-y-4 text-xs">
                <div className="grid gap-6 lg:grid-cols-12">
                  <aside className="space-y-4 lg:col-span-4">
                    <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                      <div className="font-semibold text-[var(--ws-color-text)]">1. 选择验证任务</div>
                      <div className="space-y-1.5">
                        {CAMPUS_BENCHMARK_TASKS.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setLabTaskId(t.id)}
                            className={cn(
                              "w-full rounded-md border px-2.5 py-2 text-left transition-colors",
                              labTaskId === t.id
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
                            )}
                          >
                            {t.title}
                          </button>
                        ))}
                      </div>

                      <div className="border-t border-[var(--ws-color-border-secondary)] pt-3 space-y-2">
                        <div className="font-semibold text-[var(--ws-color-text)]">2. 自由启停四大构件</div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {AGENT_MODULES.map((m) => {
                            const on = labModules.includes(m.id);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => toggleModuleInList(setLabModules, m.id)}
                                className={cn(
                                  "rounded-md border px-2 py-1.5 font-medium",
                                  on
                                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                                )}
                              >
                                {m.name.split(" ")[0]}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <Button type="button" size="sm" onClick={handleSaveLabLog} className="h-8 w-full gap-1.5 text-xs font-semibold">
                        <BookmarkPlus className="h-3.5 w-3.5" />
                        记台账（当前准确率 {labEval.accuracyPct}%）
                      </Button>
                    </div>

                    {state.labLogs.length > 0 && (
                      <div className="space-y-1.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                        <div className="font-semibold">实验台账（{state.labLogs.length}）</div>
                        <div className="space-y-1">
                          {state.labLogs.map((l) => (
                            <div key={l.id} className="flex items-center justify-between rounded bg-[var(--ws-color-surface-2)] px-2 py-1">
                              <span className="truncate">{l.summary}</span>
                              <span className="font-mono font-bold text-[var(--ws-color-primary)]">{l.accuracyPct}%</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </aside>

                  <div className="space-y-4 lg:col-span-8">
                    <HallucinationAccuracyBarSvg
                      accuracyPct={labEval.accuracyPct}
                      hallucinationPct={labEval.hallucinationPct}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-4 py-2 text-xs">
                      <span className="font-semibold text-[var(--ws-color-text-secondary)]">实时准确率核算</span>
                      <MathFormula
                        tex={String.raw`\mathrm{Acc} = 20\% + \frac{${labEval.solvedCount}}{${labEval.totalTasks}} \times 80\% = ${labEval.accuracyPct}\%, \quad \Delta_{\text{vs 裸}} = +${labEval.accuracyPct - 20}\%`}
                      />
                    </div>

                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="space-y-1.5 rounded-xl border border-[var(--ws-color-error-light)] bg-[var(--ws-color-error-soft)] p-4">
                        <div className="font-semibold text-[var(--ws-color-error-dark)]">裸大模型基线回复</div>
                        <p className="m-0 leading-relaxed text-[var(--ws-color-text)]">
                          {activeLabTaskResult.task.bareReply}
                        </p>
                      </div>
                      <div
                        className={cn(
                          "space-y-1.5 rounded-xl border p-4",
                          activeLabTaskResult.solved
                            ? "border-[var(--ws-color-primary-light)] bg-[var(--ws-color-primary-soft)]"
                            : "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)]",
                        )}
                      >
                        <div className="font-semibold text-[var(--ws-color-primary)]">
                          当前配置结果（{activeLabTaskResult.solved ? "已核验" : "缺少构件退化"}）
                        </div>
                        <p className="m-0 leading-relaxed text-[var(--ws-color-text)]">
                          {activeLabTaskResult.output}
                        </p>
                      </div>
                    </div>

                    <AgentDualEngineBar
                      lessonLabel="第 0 课 · 裸模型 vs 智能体"
                      defaultPrompt={activeLabTaskResult.task.prompt}
                      offlineAnswer={activeLabTaskResult.output}
                    />
                  </div>
                </div>

                {/* 自由出题考小智（缺构件翻车现场） */}
                <section className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--ws-color-text)]">
                        <Sparkles className="h-4 w-4 text-[var(--ws-color-primary)]" />
                        <span>自由出题考小智（缺构件翻车现场）</span>
                      </div>
                      <p className="m-0 text-xs text-[var(--ws-color-text-secondary)]">
                        输入问题或点考题预设 → 切换上方 4 构件开关，观察右侧执行轨迹与缺构件翻车诊断。
                      </p>
                    </div>
                    <span className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                      识别题型：{freeQuizDiag.categoryLabel}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {FREE_QUIZ_PRESETS.map((preset) => {
                      const active = freeQuizInput.trim() === preset.question;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setFreeQuizInput(preset.question)}
                          className={cn(
                            "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                            active
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)] hover:border-[var(--ws-color-primary)]",
                          )}
                        >
                          考题：{preset.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={freeQuizInput}
                      onChange={(e) => setFreeQuizInput(e.target.value)}
                      placeholder="自由输入一个校园问题，例如：查明天天气并算出 42 * 25 + 180 总春游费用..."
                      aria-label="自由出题考小智输入框"
                      className="h-9 flex-1 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 text-xs text-[var(--ws-color-text)]"
                    />
                    {!freeQuizDiag.solved && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setLabModules((prev) =>
                            Array.from(new Set([...prev, ...freeQuizDiag.missingModules])),
                          )
                        }
                        className="h-9 gap-1.5 text-xs font-semibold"
                      >
                        <Wrench className="h-3.5 w-3.5" />
                        一键补齐本题缺失构件
                      </Button>
                    )}
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <div
                      className={cn(
                        "space-y-2 rounded-xl border p-4",
                        freeQuizDiag.bareOnlyOk
                          ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)]"
                          : "border-[var(--ws-color-error-light)] bg-[var(--ws-color-error-soft)]",
                      )}
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span
                          className={
                            freeQuizDiag.bareOnlyOk
                              ? "text-[var(--ws-color-success)]"
                              : "text-[var(--ws-color-error-dark)]"
                          }
                        >
                          裸模型输出（0 构件对照）
                        </span>
                        <span className="rounded bg-[var(--ws-color-surface)] px-2 py-0.5 font-mono text-xs text-[var(--ws-color-text)]">
                          {freeQuizDiag.bareOnlyOk ? "裸聊可胜任 ✓" : "高危幻觉/算偏"}
                        </span>
                      </div>
                      <p className="m-0 leading-relaxed text-[var(--ws-color-text)]">
                        {freeQuizDiag.bareReply}
                      </p>
                      <div className="text-[var(--ws-color-text-secondary)]">
                        本题所需构件：
                        {freeQuizDiag.requiredModules.length === 0
                          ? "无需外部构件（纯语言生成）"
                          : freeQuizDiag.requiredModules.map((id) => MODULE_SHORT_NAME[id]).join(" + ")}
                      </div>
                    </div>

                    <div
                      className={cn(
                        "space-y-2.5 rounded-xl border p-4",
                        freeQuizDiag.solved
                          ? "border-[var(--ws-color-primary-light)] bg-[var(--ws-color-primary-soft)]"
                          : "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)]",
                      )}
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span className="text-[var(--ws-color-text)]">
                          当前自装智能体执行轨迹（已开 {labModules.length}/4 构件）
                        </span>
                        <span
                          className={cn(
                            "rounded px-2 py-0.5 font-mono text-xs",
                            freeQuizDiag.solved
                              ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                              : "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error-dark)]",
                          )}
                        >
                          {freeQuizDiag.solved ? "核验通过 ✓" : `翻车：缺 ${freeQuizDiag.missingModules.length} 构件`}
                        </span>
                      </div>

                      <ul className="m-0 space-y-1 pl-4 font-mono text-xs text-[var(--ws-color-text)]">
                        {freeQuizDiag.traceSteps.map((line, idx) => (
                          <li key={idx}>{line}</li>
                        ))}
                      </ul>

                      <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-2.5 leading-relaxed text-[var(--ws-color-text)]">
                        {freeQuizDiag.agentReply}
                      </div>

                      {freeQuizDiag.crashReasons.length > 0 && (
                        <div className="space-y-1 rounded-lg border border-[var(--ws-color-error-light)] bg-[var(--ws-color-error-soft)] p-2.5 text-[var(--ws-color-error-dark)]">
                          <div className="flex items-center gap-1 font-semibold">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            <span>缺构件翻车现场诊断：</span>
                          </div>
                          {freeQuizDiag.crashReasons.map((item) => (
                            <div key={item.moduleId} className="leading-relaxed">
                              • {item.reason}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </section>

                <LabLogCompareStrip
                  items={labCompareItems}
                  title="构件启停控制变量对照（任选两组实验看 Δ 变化）"
                  emptyHint="增减 1 个智能体构件并再点击「记台账」记录 1 组实验，即可自动计算准确率与幻觉率的 Δ 差值。"
                />
              </div>
            )}

            {expMode === "python" && (
              <PythonArenaShell
                key={pythonResetNonce}
                helperName="agent_lab"
                levels={pythonLevels}
                sandboxTemplates={pythonSandboxTemplates}
                sandboxHeaderInfo={
                  <>
                    自由试验场已自动注入当前开启构件{" "}
                    <code className="rounded bg-[var(--ws-color-surface-2)] px-1 font-mono">
                      ENABLED_MODULES / BENCHMARK_TASKS
                    </code>
                  </>
                }
                buildSandboxScript={(userCode) =>
                  [
                    "import json",
                    `ENABLED_MODULES = json.loads(${JSON.stringify(JSON.stringify(labModules))})`,
                    `BENCHMARK_TASKS = json.loads(${JSON.stringify(JSON.stringify(CAMPUS_BENCHMARK_TASKS))})`,
                    userCode,
                  ].join("\n")
                }
                runChallengeLabel="运行并评测我的第 0 课代码"
                passedLevels={state.passedPythonLevels}
                onPassLevel={(lv) =>
                  setState((prev) =>
                    prev.passedPythonLevels.includes(lv)
                      ? prev
                      : { ...prev, passedPythonLevels: [...prev.passedPythonLevels, lv].sort() },
                  )
                }
                consoleRightMeta="浏览器 Python 实测"
              />
            )}
          </div>
        )}

        {/* 05 小组汇报 */}
        {step === "report" && (
          <ReportStepShell
            courseBadge="高中信息技术选修 · AI 智能体课堂小组汇报"
            lessonTitle="《刚出生的小智：裸模型 vs AI 智能体》"
            cards={reportCards}
            sectionLabels={[
              "幻觉抓包发现：裸大模型在哪类校园问题上最容易自信编造？",
              "构件协同规律：工具、记忆与规划三者是如何把大模型升级成智能体的？",
              "工程选型原则：日常学习与生活里哪些任务用对话即可，哪些该用智能体？",
            ]}
            sectionPlaceholders={[
              "举例说明知识冻结、私有课表盲区与大数算术漂移...",
              "结合实验台账总结准确率如何从 20% 跃升至 100%...",
              "写出区分「纯聊天润色」与「多步核验智能体」的判断标准...",
            ]}
            draft={state.reportDraft}
            onChangeDraft={(next) => setState((prev) => ({ ...prev, reportDraft: next }))}
            onGenerateAutoDraft={() => {
              const recentLogs =
                state.labLogs.length > 0
                  ? `实验台账已记录 ${state.labLogs.length} 组：${state.labLogs
                      .slice(0, 2)
                      .map((l) => l.summary)
                      .join("；")}`
                  : `当前实验室配置：开启 ${labModules.length}/4 构件，基准准确率 ${labEval.accuracyPct}%、幻觉率 ${labEval.hallucinationPct}%`;
              const sec1Data = [
                state.pkPlayed
                  ? `步骤①抓幻觉盲测得分 ${state.pkScore}/${BARE_PK_ROUNDS.length}`
                  : "步骤①抓幻觉盲测尚未全部完成",
                `步骤②当前开启 ${exploreModules.length}/4 构件，4 项任务核验通过 ${exploreEval.solvedCount}/${exploreEval.totalTasks} 项（准确率 ${exploreEval.accuracyPct}%）`,
              ].join("；");
              const sec2Data = [
                `关卡 1（构件达标）${state.challenge1Won ? "已通过" : "未通过"}`,
                `关卡 2（5 场景判别）${state.challenge2Won ? "已通过" : "未通过"}`,
                recentLogs,
                state.exploreNote.trim() ? `探究笔记：「${state.exploreNote.trim()}」` : "",
                `Python 关卡已通过 ${state.passedPythonLevels.length}/3 关`,
              ]
                .filter(Boolean)
                .join("；");
              const sec3Data = `场景判别已答对 ${c2CorrectCount}/${BARE_OR_AGENT_CASES.length} 题，实验台账累计 ${state.labLogs.length} 组（最高准确率 ${state.bestLabAccuracy ?? labEval.accuracyPct}%）。`;
              return {
                ...state.reportDraft,
                section1: `【实测数据】${sec1Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
                section2: `【实测数据】${sec2Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
                section3: `【实测数据】${sec3Data}\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
              };
            }}
            quizQuestions={BARE_AGENT_QUIZ_QUESTIONS}
            quizAnswers={state.quizAnswers}
            onSelectQuizAnswer={(qid, key) =>
              setState((prev) => ({
                ...prev,
                quizAnswers: { ...prev.quizAnswers, [qid]: key },
              }))
            }
            lessonCompleted={completed}
            onMarkLessonComplete={onMarkComplete}
            onJumpStep={goStep}
          />
        )}
      </div>

      <footer className="flex shrink-0 items-center justify-between border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-5 py-2 text-xs text-[var(--ws-color-text-tertiary)]">
        <span>第 0 课（序章）· 裸模型能力边界与智能体四大构件实时交互实验</span>
        <div className="flex items-center gap-3">
          {state.exploreNote && (
            <span className="hidden items-center gap-1 text-[var(--ws-color-primary)] sm:inline-flex">
              <Lightbulb className="h-3 w-3" />
              已保存笔记
            </span>
          )}
          <button
            type="button"
            onClick={handleResetLesson}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-surface-2)] hover:text-[var(--ws-color-text)]"
          >
            <RotateCcw className="h-3 w-3" />
            重置本课状态
          </button>
        </div>
      </footer>
    </div>
  );
};
