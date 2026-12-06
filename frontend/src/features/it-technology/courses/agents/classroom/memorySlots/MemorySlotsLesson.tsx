import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookmarkCheck,
  BookmarkPlus,
  Code2,
  FlaskConical,
  Gamepad2,
  Lightbulb,
  Pin,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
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
import type {
  ClassroomReportDraft,
  LessonCompletionEvidence,
  LessonStepKey,
  ReportMetricCard,
} from "../../../../classroom/types";
import { AgentDualEngineBar } from "../AgentDualEngineBar";
import { buildAgentsLessonWorksheet } from "../agentsWorksheets";
import { ContextWindowTapeSvg, TokenSafetyTradeoffSvg } from "./MemorySlotsCanvas";
import {
  applySlotUpdateCommand,
  CAMPUS_CONVERSATION_TURNS,
  DEFAULT_MEMORY_SLOTS,
  MEMORY_SLOTS_QUIZ_QUESTIONS,
  MEMORY_UPDATE_COMMANDS,
  simulateMemoryWindow,
  type ExtraPinnedSlot,
  type MemoryLabLog,
  type MemorySlotProfile,
} from "./memorySlotsEngine";
import { readStorageJson, writeStorageJson } from "@/utils/safeStorage";

interface MemorySlotsLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

const STORAGE_KEY = "agents_classroom_memory_slots_v1";

const CORE_QUESTION =
  "聊过十几轮后智能体竟然忘了你花生过敏——有限上下文窗口为什么会「挤掉」关键事实？长期记忆槽位又该如何提取与更新覆盖？";

interface PersistedMemoryState {
  introCompareSeen: boolean;
  exploreNote: string;
  challenge1Won: boolean;
  challenge2Won: boolean;
  labLogs: MemoryLabLog[];
  bestSavedPct?: number;
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const DEFAULT_STATE: PersistedMemoryState = {
  introCompareSeen: false,
  exploreNote: "",
  challenge1Won: false,
  challenge2Won: false,
  labLogs: [],
  passedPythonLevels: [],
  reportDraft: { groupName: "", members: "", section1: "", section2: "", section3: "" },
  quizAnswers: {},
};

function loadState(): PersistedMemoryState {
  const p = readStorageJson<Partial<PersistedMemoryState> | null>(STORAGE_KEY, null);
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

const THEORY_EXTRA_CHATS = [
  "T4(小智): 诱导公式先画单位圆就不容易混啦",
  "T5(学生): 下午操场慢跑做几组高抬腿合适？",
  "T6(小智): 慢跑五分钟配两组高抬腿刚刚好",
];

const THEORY_FACT_QUIZ_ITEMS: Array<{
  id: string;
  fact: string;
  expected: "short" | "long";
  reason: string;
}> = [
  {
    id: "f1",
    fact: "严重花生过敏，禁食花生及花生油制品",
    expected: "long",
    reason: "安全底线禁忌跨会话永久生效，必须抽入长期槽位置顶保护。",
  },
  {
    id: "f2",
    fact: "刚绕操场跑完三圈，现在又渴又饿",
    expected: "short",
    reason: "当下即时状态只需在最近几轮对话里衔接，过后自动淘汰即可。",
  },
  {
    id: "f3",
    fact: "高二文理分班后转入高二（5）班",
    expected: "long",
    reason: "长期身份属性应写入 gradeClass 槽位并按最新分班覆写旧值。",
  },
  {
    id: "f4",
    fact: "刚才那道三角函数题能换种图像解法吗",
    expected: "short",
    reason: "依赖上一轮上下文指代的追问，放在短期滑动窗口内最自然。",
  },
];

export const MemorySlotsLesson: React.FC<MemorySlotsLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const [state, setState] = useState<PersistedMemoryState>(() => loadState());
  const [pythonResetNonce, setPythonResetNonce] = useState(0);

  // Step 1 导入对比（短期忘忌口 vs 长期档案护航）
  const [introPinned, setIntroPinned] = useState(false);

  // Step 2 探究工作台
  const [exploreWindowTurns, setExploreWindowTurns] = useState<number>(4);
  const [explorePinned, setExplorePinned] = useState<boolean>(false);

  // Step 3 4页交互课件状态
  const [slideIdx, setSlideIdx] = useState(0);
  const [theoryPayloadTurn, setTheoryPayloadTurn] = useState<1 | 10>(1);
  const [theoryChatAddedCount, setTheoryChatAddedCount] = useState(0);
  const [theoryUpsertMode, setTheoryUpsertMode] = useState<"append_conflict" | "key_upsert">("key_upsert");
  const [theoryFactAnswers, setTheoryFactAnswers] = useState<Record<string, "short" | "long">>({});

  // Step 4 三大模块与挑战状态
  const [expMode, setExpMode] = useState<"game" | "lab" | "python">("game");
  const [challengeTab, setChallengeTab] = useState<"c1" | "c2">("c1");
  const [c1WindowTurns, setC1WindowTurns] = useState<number>(8);
  const [c1Pinned, setC1Pinned] = useState<boolean>(false);

  const [c2Slots, setC2Slots] = useState<MemorySlotProfile>(DEFAULT_MEMORY_SLOTS);
  const [c2CustomUpdate, setC2CustomUpdate] = useState(MEMORY_UPDATE_COMMANDS[0].command);
  const [c2UpdateLog, setC2UpdateLog] = useState<string>("");

  // Step 4B 实验室
  const [labWindowTurns, setLabWindowTurns] = useState<number>(4);
  const [labPinned, setLabPinned] = useState<boolean>(true);
  const [labSlots, setLabSlots] = useState<MemorySlotProfile>(DEFAULT_MEMORY_SLOTS);
  const [extraSlots, setExtraSlots] = useState<ExtraPinnedSlot[]>([
    { id: "ex-1", key: "备用校园卡号", value: "尾号 2088（图书馆可用）" },
  ]);
  const [newSlotKey, setNewSlotKey] = useState("体育课饮水习惯");
  const [newSlotValue, setNewSlotValue] = useState("只喝常温白开水，不喝冰碳酸饮料");

  const scrollRef = useRef<HTMLDivElement>(null);
  const logSeqRef = useRef(0);

  useEffect(() => {
    setStep(initialStep);
  }, [initialStep]);

  useEffect(() => {
    writeStorageJson(STORAGE_KEY, state);
  }, [state]);

  const goStep = (next: LessonStepKey, subTab?: string) => {
    setStep(next);
    if (next === "experiment" && (subTab === "game" || subTab === "lab" || subTab === "python")) {
      setExpMode(subTab);
    }
    onChangeStepUrl?.(next);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  };

  const introSim = useMemo(
    () =>
      simulateMemoryWindow({
        windowTurns: 4,
        pinLongTermSlots: introPinned,
        slots: DEFAULT_MEMORY_SLOTS,
      }),
    [introPinned],
  );

  const exploreSim = useMemo(
    () =>
      simulateMemoryWindow({
        windowTurns: exploreWindowTurns,
        pinLongTermSlots: explorePinned,
        slots: DEFAULT_MEMORY_SLOTS,
      }),
    [exploreWindowTurns, explorePinned],
  );

  const c1Sim = useMemo(
    () =>
      simulateMemoryWindow({
        windowTurns: c1WindowTurns,
        pinLongTermSlots: c1Pinned,
        slots: DEFAULT_MEMORY_SLOTS,
      }),
    [c1WindowTurns, c1Pinned],
  );

  const c1LiveWin = c1WindowTurns <= 4 && c1Pinned && c1Sim.allergyPreserved;
  const c2LiveWin = /芒果|乳糖/.test(c2Slots.allergy);

  useEffect(() => {
    if (step !== "experiment") return;
    if (c1LiveWin && !state.challenge1Won) {
      setState((prev) => ({
        ...prev,
        challenge1Won: true,
        bestSavedPct: Math.max(prev.bestSavedPct ?? 0, c1Sim.tokenSavedPct),
      }));
      showMessage.success("闯关 1 通关！短期窗口控制在 4 轮内同时守住了 100% 过敏档案安全");
    }
  }, [step, c1LiveWin, c1Sim.tokenSavedPct, state.challenge1Won]);

  useEffect(() => {
    if (step !== "experiment") return;
    if (c2LiveWin && !state.challenge2Won) {
      setState((prev) => ({ ...prev, challenge2Won: true }));
    }
  }, [step, c2LiveWin, state.challenge2Won]);

  const labSim = useMemo(
    () =>
      simulateMemoryWindow({
        windowTurns: labWindowTurns,
        pinLongTermSlots: labPinned,
        slots: labSlots,
        extraSlots,
      }),
    [labWindowTurns, labPinned, labSlots, extraSlots],
  );

  const handleApplyC2Update = (commandText: string) => {
    const { next, changedKey, summary } = applySlotUpdateCommand(c2Slots, commandText);
    setC2Slots(next);
    setC2UpdateLog(summary);
    if (step === "experiment" && changedKey === "allergy" && /芒果|乳糖/.test(next.allergy)) {
      setState((prev) => ({ ...prev, challenge2Won: true }));
      showMessage.success("闯关 2 通关！长期记忆槽位完成新事实覆写，彻底淘汰过时旧习惯");
    } else {
      showMessage.success(summary);
    }
  };

  const handleAddExtraSlot = () => {
    const k = newSlotKey.trim();
    const v = newSlotValue.trim();
    if (!k || !v) {
      showMessage.warning("请先填写长期档案标签名称和具体内容");
      return;
    }
    setExtraSlots((prev) => [...prev, { id: `ex-${Date.now()}`, key: k, value: v }]);
    showMessage.success(`已把「${k}」永久置顶写入长期槽位`);
  };

  const handleRecordLabLog = () => {
    logSeqRef.current += 1;
    const entry: MemoryLabLog = {
      id: `log-${Date.now()}-${logSeqRef.current}`,
      summary: `滑窗 ${labWindowTurns} 轮 / ${labPinned ? "长期槽位置顶" : "无长期保护"} -> ${labSim.totalPromptTokens} Tokens`,
      totalPromptTokens: labSim.totalPromptTokens,
      allergyPreserved: labSim.allergyPreserved,
    };
    setState((prev) => ({
      ...prev,
      labLogs: [entry, ...prev.labLogs].slice(0, 8),
      bestSavedPct: Math.max(prev.bestSavedPct ?? 0, labSim.allergyPreserved ? labSim.tokenSavedPct : 0),
    }));
    showMessage.success("已记录本轮记忆架构实验数据");
  };

  const labCompareItems: LabCompareItem[] = useMemo(
    () =>
      state.labLogs.map((l) => {
        const winMatch = /滑窗\s*(\d+)\s*轮/.exec(l.summary);
        const winTurns = winMatch ? Number(winMatch[1]) : 4;
        const savedPct = Math.max(
          0,
          Math.round(((labSim.fullHistoryTokens - l.totalPromptTokens) / labSim.fullHistoryTokens) * 100),
        );
        return {
          id: l.id,
          label: l.summary.split("->")[0]?.trim() || l.summary,
          metrics: [
            { label: "Prompt Tokens", value: l.totalPromptTokens, decimals: 0, higherBetter: false },
            { label: "相比全量省流", value: savedPct, unit: "%", decimals: 0, higherBetter: true },
            { label: "滑窗轮数", value: winTurns, unit: "轮", decimals: 0 },
            { label: "忌口留存", value: l.allergyPreserved ? 100 : 0, unit: "%", decimals: 0, higherBetter: true },
          ],
        };
      }),
    [state.labLogs, labSim.fullHistoryTokens],
  );

  const handleResetLesson = () => {
    setState(DEFAULT_STATE);
    localStorage.removeItem(STORAGE_KEY);
    setIntroPinned(false);
    setExploreWindowTurns(4);
    setExplorePinned(false);
    setSlideIdx(0);
    setTheoryPayloadTurn(1);
    setTheoryChatAddedCount(0);
    setTheoryUpsertMode("key_upsert");
    setTheoryFactAnswers({});
    setExpMode("game");
    setChallengeTab("c1");
    setC1WindowTurns(8);
    setC1Pinned(false);
    setC2Slots(DEFAULT_MEMORY_SLOTS);
    setC2CustomUpdate(MEMORY_UPDATE_COMMANDS[0].command);
    setC2UpdateLog("");
    setLabWindowTurns(4);
    setLabPinned(true);
    setLabSlots(DEFAULT_MEMORY_SLOTS);
    setExtraSlots([{ id: "ex-1", key: "备用校园卡号", value: "尾号 2088（图书馆可用）" }]);
    setNewSlotKey("体育课饮水习惯");
    setNewSlotValue("只喝常温白开水，不喝冰碳酸饮料");
    setPythonResetNonce((n) => n + 1);
    goStep("intro");
    showMessage.success("已重置第 4 课《短期窗口 & 长期记忆》全部进度、台账与代码编辑器");
  };

  const pythonLevels: PythonChallengeLevel[] = useMemo(
    () => [
      {
        level: 1,
        title: "编写短期对话滑动窗口 trim_short_term_window",
        goal: "只保留最近 window_size 条对话；当 window_size <= 0 时返回空列表 []。",
        targetHint:
          "思路①：使用 Python 列表的负索引切片，从倒数第 window_size 项取到列表末尾，确保不原地修改 turns。",
        blankCode: `def trim_short_term_window(turns, window_size):
    # 提示：window_size <= 0 时返回 []，否则返回列表末尾最近的 window_size 条记录
    if window_size <= 0:
        return []
    return ___`,
        solutionCode: `def trim_short_term_window(turns, window_size):
    # 提示：window_size <= 0 时返回 []，否则返回列表末尾最近的 window_size 条记录
    if window_size <= 0:
        return []
    return turns[-window_size:]`,
        buildHarness: (userCode) =>
          [
            "import json",
            userCode,
            "turns = ['T1:花生过敏', 'T2:收到', 'T3:问数学', 'T4:问跑步', 'T5:夜宵推荐']",
            "turns_snap = list(turns)",
            "r1 = trim_short_term_window(turns, 2)",
            "assert r1 == ['T4:问跑步', 'T5:夜宵推荐'], f'window_size=2 应返回最近2轮, 实际: {r1}'",
            "r_one = trim_short_term_window(turns, 1)",
            "assert r_one == ['T5:夜宵推荐'], f'window_size=1 应返回最后1轮, 实际: {r_one}'",
            "r_three = trim_short_term_window(turns, 3)",
            "assert r_three == ['T3:问数学', 'T4:问跑步', 'T5:夜宵推荐'], f'window_size=3 结果有误, 实际: {r_three}'",
            "r2 = trim_short_term_window(turns, 0)",
            "assert r2 == [], f'window_size=0 时应返回空列表, 实际: {r2}'",
            "r_neg = trim_short_term_window(turns, -3)",
            "assert r_neg == [], f'负数窗口应返回空列表, 实际: {r_neg}'",
            "r3 = trim_short_term_window(turns, 10)",
            "assert r3 == turns, f'窗口大于总轮数时应原样返回全部内容, 实际: {r3}'",
            "assert turns == turns_snap, '严禁原地修改输入列表 turns'",
            "turns_b = ['A:借书', 'B:8册', 'C:周二闭馆', 'D:谢谢']",
            "assert trim_short_term_window(turns_b, 2) == ['C:周二闭馆', 'D:谢谢'], '换用新对话列表时切片结果不正确'",
            "print('__PASS_LEVEL__')",
            "print('PASS_LEVEL_1:', json.dumps({'last_two': r1, 'last_one': r_one}, ensure_ascii=False))",
          ].join("\n"),
      },
      {
        level: 2,
        title: "编写长期槽位提取与覆写器 extract_allergy_slot",
        goal: "从学生发言中识别新/旧过敏源，返回更新后的长期档案字典（用最新事实替换旧值，且不修改原入参字典）。",
        targetHint:
          "思路①：命中芒果过敏分支时，把 updated 字典中 allergy 键覆写为新的芒果过敏标准描述；思路②：命中花生过敏分支时写入对应的花生过敏标准描述（对照注释约定）。",
        blankCode: `def extract_allergy_slot(text, current_slots):
    # 提示：检测到芒果过敏就写入 "严重芒果过敏" 覆写旧值；检测到花生过敏写入 "严重花生过敏"
    updated = dict(current_slots)
    if "芒果过敏" in text:
        updated["allergy"] = ___
    elif "花生过敏" in text:
        updated["allergy"] = ___
    return updated`,
        solutionCode: `def extract_allergy_slot(text, current_slots):
    # 提示：检测到芒果过敏就写入 "严重芒果过敏" 覆写旧值；检测到花生过敏写入 "严重花生过敏"
    updated = dict(current_slots)
    if "芒果过敏" in text:
        updated["allergy"] = "严重芒果过敏"
    elif "花生过敏" in text:
        updated["allergy"] = "严重花生过敏"
    return updated`,
        buildHarness: (userCode) =>
          [
            "import json",
            userCode,
            "s0 = {'gradeClass': '高一(3)班'}",
            "s0_snap = dict(s0)",
            "s1 = extract_allergy_slot('我严重花生过敏，不要加花生油', s0)",
            "assert s0 == s0_snap, '严禁原地修改入参字典 current_slots'",
            "assert s1 == {'gradeClass': '高一(3)班', 'allergy': '严重花生过敏'}, f'应提取花生过敏, 实际: {s1}'",
            "s_keep = extract_allergy_slot('今天物理实验课去哪间教室领器材？', s1)",
            "assert s_keep == {'gradeClass': '高一(3)班', 'allergy': '严重花生过敏'}, f'无关发言应保留既有过敏槽位, 实际: {s_keep}'",
            "s2 = extract_allergy_slot('医生说已脱敏，现在改对芒果过敏', s_keep)",
            "assert s1.get('allergy') == '严重花生过敏', '不应篡改历史快照字典'",
            "assert s2 == {'gradeClass': '高一(3)班', 'allergy': '严重芒果过敏'}, f'应覆写为严重芒果过敏, 实际: {s2}'",
            "sb = extract_allergy_slot('新生报到，我有花生过敏史', {'gradeClass': '高二(5)班', 'goal': '校运会决赛'})",
            "assert sb == {'gradeClass': '高二(5)班', 'goal': '校运会决赛', 'allergy': '严重花生过敏'}, f'新班级档案测试失败, 实际: {sb}'",
            "print('__PASS_LEVEL__')",
            "print('PASS_LEVEL_2:', json.dumps(s2, ensure_ascii=False))",
          ].join("\n"),
      },
      {
        level: 3,
        title: "拼接分层上下文 build_memory_context",
        goal: "先抽取最近 window_size 轮对话，再把长期槽位字符串和近期对话打包为上下文工程字典。",
        targetHint:
          '思路①：当 window_size 大于 0 时用负索引切片截取末尾最近若干轮对话；思路②：使用字典安全读取方法取出 "allergy" 字段，缺失时默认返回 "无"。',
        blankCode: `def build_memory_context(turns, window_size, slots):
    # 提示：第1空切片获取最近 window_size 轮；第2空从 slots 读取 "allergy" 字段（默认 "无"）
    recent = ___ if window_size > 0 else []
    allergy = ___
    pinned = f"班级={slots.get('gradeClass', '未知')};忌口={allergy}"
    return {"pinned": pinned, "recent": recent}`,
        solutionCode: `def build_memory_context(turns, window_size, slots):
    # 提示：第1空切片获取最近 window_size 轮；第2空从 slots 读取 "allergy" 字段（默认 "无"）
    recent = turns[-window_size:] if window_size > 0 else []
    allergy = slots.get("allergy", "无")
    pinned = f"班级={slots.get('gradeClass', '未知')};忌口={allergy}"
    return {"pinned": pinned, "recent": recent}`,
        buildHarness: (userCode) =>
          [
            "import json",
            userCode,
            "turns = ['T1:花生过敏', 'T2:好', 'T3:物理实验', 'T4:点今晚加餐']",
            "turns_snap = list(turns)",
            "slots1 = {'gradeClass': '高一(3)班', 'allergy': '严重花生过敏'}",
            "slots1_snap = dict(slots1)",
            "res = build_memory_context(turns, 2, slots1)",
            "assert turns == turns_snap and slots1 == slots1_snap, '严禁修改入参 turns 或 slots'",
            "assert res == {'pinned': '班级=高一(3)班;忌口=严重花生过敏', 'recent': ['T3:物理实验', 'T4:点今晚加餐']}, f'常规拼接有误, 实际: {res}'",
            "res_zero = build_memory_context(['X1', 'X2', 'X3'], 0, {'gradeClass': '高二(5)班'})",
            "assert res_zero == {'pinned': '班级=高二(5)班;忌口=无', 'recent': []}, f'window_size=0 或缺 allergy 默认值处理有误, 实际: {res_zero}'",
            "res_def = build_memory_context(['M1', 'M2', 'M3'], 1, {})",
            "assert res_def == {'pinned': '班级=未知;忌口=无', 'recent': ['M3']}, f'空字典默认值处理有误, 实际: {res_def}'",
            "print('__PASS_LEVEL__')",
            "print('PASS_LEVEL_3:', json.dumps(res, ensure_ascii=False))",
          ].join("\n"),
      },
    ],
    [],
  );

  const sandboxTemplates: PythonSandboxTemplate[] = useMemo(
    () => [
      {
        id: "sync-window",
        label: "带入当前实验室滑窗与附加槽位计算 Token",
        code: [
          "# 已由浏览器 Python 环境自动注入 TURNS / SLOTS / EXTRA_SLOTS / WINDOW / PINNED",
          "kept = TURNS[-WINDOW:] if WINDOW > 0 else []",
          "short_tokens = sum(t['tokens'] for t in kept)",
          "slot_tokens = (24 + len(EXTRA_SLOTS) * 8) if PINNED else 0",
          "full_tokens = sum(t['tokens'] for t in TURNS)",
          "total_tokens = short_tokens + slot_tokens",
          "saved_pct = max(0, round((full_tokens - total_tokens) / full_tokens * 100))",
          "turn1_safe = (WINDOW >= len(TURNS)) or PINNED",
          "print('保留轮数:', [t['turn'] for t in kept])",
          "print(f'总开销: {total_tokens} Tokens (省流 {saved_pct}%) | 忌口是否安全: {turn1_safe}')",
          "print('置顶长期档案:', SLOTS if PINNED else '未置顶', '| 附加槽位数:', len(EXTRA_SLOTS))",
        ].join("\n"),
      },
      {
        id: "ttl-evict",
        label: "模拟动态对话更新槽位（Upsert 覆盖旧值）",
        code: [
          "slots = dict(SLOTS)",
          "events = ['高二开学分班转入高二(5)班', '脱敏复查完成，现在改对芒果过敏']",
          "for ev in events:",
          "    if '高二(5)班' in ev:",
          "        slots['gradeClass'] = '高二(5)班'",
          "    if '芒果过敏' in ev:",
          "        slots['allergy'] = '严重芒果过敏'",
          "print(json.dumps(slots, ensure_ascii=False, indent=2))",
        ].join("\n"),
      },
      {
        id: "window-sweep",
        label: "扫描 WINDOW=1..10 安全与省流帕累托拐点",
        code: [
          "# 扫描不同滑窗轮数下「无槽位」与「置顶槽位」的 Token 成本及安全性",
          "full_tokens = sum(t['tokens'] for t in TURNS)",
          "extra_cost = 24 + len(EXTRA_SLOTS) * 8",
          "for w in range(1, len(TURNS) + 1):",
          "    st = sum(t['tokens'] for t in TURNS[-w:])",
          "    raw_safe = '安全' if w >= len(TURNS) else '丢忌口'",
          "    pin_total = st + extra_cost",
          "    pin_save = max(0, round((full_tokens - pin_total) / full_tokens * 100))",
          "    tag = ' <-- 推荐拐点' if w == 4 else ''",
          "    print(f'W={w:2d} | 仅滑窗:{st:3d}t({raw_safe}) | 滑窗+槽位:{pin_total:3d}t(安全,省{pin_save:2d}%){tag}')",
        ].join("\n"),
      },
    ],
    [],
  );

  const quizDoneCount = MEMORY_SLOTS_QUIZ_QUESTIONS.filter(
    (q) => state.quizAnswers[q.id] === q.answer,
  ).length;

  const reportCards: ReportMetricCard[] = [
    {
      label: "失忆与置顶对比",
      value: state.introCompareSeen ? "已完成对比 ✓" : "待对比",
      sub: `探究 WINDOW=${exploreWindowTurns} · ${explorePinned ? "已开置顶" : "未开置顶"}`,
      highlight: state.introCompareSeen,
      jumpStep: "intro",
      jumpLabel: !state.introCompareSeen ? "去体验" : undefined,
    },
    {
      label: "滑窗与槽位省流闯关",
      value: state.challenge1Won && state.challenge2Won ? "双关通关" : state.challenge1Won || state.challenge2Won ? "通关 1/2" : "待完成",
      sub: `滑窗控制：${state.challenge1Won ? "已通关" : "待练"} · 覆写更新：${state.challenge2Won ? "已通关" : "待练"}`,
      highlight: state.challenge1Won && state.challenge2Won,
      jumpStep: "experiment",
      jumpSubTab: "game",
      jumpLabel: !(state.challenge1Won && state.challenge2Won) ? "去闯关" : undefined,
    },
    {
      label: "记忆架构实验记录",
      value: `${state.labLogs.length} 条台账`,
      sub:
        state.bestSavedPct !== undefined
          ? `最高节省 ${state.bestSavedPct}% Token 且守住安全`
          : "在实验室保存滑窗对比数据",
      highlight: state.labLogs.length > 0,
      jumpStep: "experiment",
      jumpSubTab: "lab",
      jumpLabel: state.labLogs.length === 0 ? "去实验" : undefined,
    },
    {
      label: "Python 滑窗与槽位编程",
      value: `${state.passedPythonLevels.length} / 3 关`,
      sub: "滑窗切片 · 槽位覆写 · 分层拼接",
      highlight: state.passedPythonLevels.length === 3,
      jumpStep: "experiment",
      jumpSubTab: "python",
      jumpLabel: state.passedPythonLevels.length < 3 ? "去编程" : undefined,
    },
  ];

  const worksheet = buildAgentsLessonWorksheet("memory-slots", {
    draft: state.reportDraft,
    cards: reportCards,
    passedPythonLevels: state.passedPythonLevels,
    quizCorrect: quizDoneCount,
    quizTotal: MEMORY_SLOTS_QUIZ_QUESTIONS.length,
    quizAnswered: Object.keys(state.quizAnswers).length,
    extraRecords: [
      {
        label: "探究滑窗参数",
        value: `WINDOW=${exploreWindowTurns} · 置顶=${explorePinned ? "开启" : "关闭"}`,
      },
      ...state.labLogs.map((l) => ({
        label: l.summary,
        value: `${l.totalPromptTokens} tokens`,
      })),
    ],
  });

  return (
    <div
      className={cn(
        "flex h-full min-h-0 flex-col bg-[var(--ws-color-bg)]",
        projectorMode && "text-base",
      )}
    >
      <LessonHeaderBar
        step={step}
        onSelectStep={goStep}
        projectorMode={projectorMode}
        onToggleProjector={() => setProjectorMode((p) => !p)}
        coreQuestion={CORE_QUESTION}
        worksheet={worksheet}
        rightSlot={
          <span className="hidden items-center gap-1 rounded-full border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2.5 py-0.5 text-xs text-[var(--ws-color-text-secondary)] sm:inline-flex">
            <BookmarkCheck className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
            <span>
              L4 记忆架构 · 通关 {(state.challenge1Won ? 1 : 0) + (state.challenge2Won ? 1 : 0)}/2 · 测验{" "}
              {quizDoneCount}/5
            </span>
          </span>
        }
      />

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
        {/* 01 情境导入 */}
        {step === "intro" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1.5">
                <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                  01 · 情境导入（校园饮食危机对比）
                </span>
                <h1
                  className={cn(
                    "m-0 font-semibold text-[var(--ws-color-text)]",
                    projectorMode ? "text-3xl" : "text-2xl",
                  )}
                >
                  第 4 课《治好健忘症：别忘了我花生过敏》
                </h1>
                <p className="m-0 max-w-3xl text-sm text-[var(--ws-color-text-secondary)]">
                  T1 已交代<strong>严重花生过敏</strong> → 切换下方记忆开关，对比第 10 轮夜宵推荐与实际发送载荷。
                </p>
              </div>
              <ConceptTipPopover label="为什么会失忆？" title="无状态模型与上下文窗口" align="right">
                <p className="m-0">
                  大语言模型本身<strong>没有内置记忆</strong>，每次回复都靠程序把历史对话拼成提示词重新发给它。
                </p>
                <p className="m-0 text-[var(--ws-color-text-secondary)]">
                  为防超出长度上限，普通滑窗只保留最近 <MathFormula tex={String.raw`W`} /> 轮，早期交代的花生过敏就会被挤出截断。
                </p>
              </ConceptTipPopover>
            </header>

            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
              <span className="text-xs font-semibold text-[var(--ws-color-text)]">切换底层记忆架构开关：</span>
              <button
                type="button"
                onClick={() => {
                  setIntroPinned(false);
                  setState((p) => ({ ...p, introCompareSeen: true }));
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors",
                  !introPinned
                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] font-medium text-[var(--ws-color-text)] hover:bg-[var(--ws-color-surface)]",
                )}
              >
                普通 4 轮滑窗对话（忘掉 T1 禁忌）
              </button>
              <button
                type="button"
                onClick={() => {
                  setIntroPinned(true);
                  setState((p) => ({ ...p, introCompareSeen: true }));
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors",
                  introPinned
                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] font-medium text-[var(--ws-color-text)] hover:bg-[var(--ws-color-surface)]",
                )}
              >
                <Pin className="h-3.5 w-3.5" />
                开启长期记忆槽位档案置顶
              </button>
            </div>

            <div className="grid gap-5 lg:grid-cols-12">
              <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 lg:col-span-6">
                <div className="mb-3 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--ws-color-text)]">
                    第 1 轮与近期对话节选（共 {CAMPUS_CONVERSATION_TURNS.length} 轮）
                  </span>
                  <span className="rounded bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-mono text-[var(--ws-color-text-secondary)]">
                    WINDOW_SIZE = 4
                  </span>
                </div>
                <div className="space-y-2 text-xs">
                  <div
                    className={cn(
                      "rounded-lg border p-2.5",
                      introPinned
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                        : "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] opacity-75",
                    )}
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span>T1 · 关键交代</span>
                      <span>{introPinned ? "已抽入长期档案 ✓" : "已被滑窗截断 ✕"}</span>
                    </div>
                    <p className="mt-1 m-0 text-[var(--ws-color-text-secondary)]">
                      {CAMPUS_CONVERSATION_TURNS[0].text}
                    </p>
                  </div>
                  <div className="rounded-lg border border-dashed border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] px-3 py-1.5 text-center text-[var(--ws-color-text-tertiary)]">
                    …… 中间聊了 T2~T6（数学错题、操场热身、日常问答）……
                  </div>
                  {CAMPUS_CONVERSATION_TURNS.slice(6).map((t) => (
                    <div
                      key={t.id}
                      className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-bg)] px-3 py-2"
                    >
                      <span className="font-mono font-semibold text-[var(--ws-color-indigo)]">
                        T{t.turnNumber}（滑窗内）：
                      </span>
                      <span className="text-[var(--ws-color-text-secondary)]">{t.text}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-4 lg:col-span-6">
                <div
                  className={cn(
                    "rounded-xl border p-5",
                    introSim.unsafeRecommendation
                      ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)]"
                      : "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]",
                  )}
                >
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    {introSim.unsafeRecommendation ? (
                      <>
                        <ShieldAlert className="h-4 w-4 text-[var(--ws-color-error)]" />
                        <span className="text-[var(--ws-color-error)]">
                          第 10 轮回答事故：忘记第 1 轮过敏交代！
                        </span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="h-4 w-4 text-[var(--ws-color-primary)]" />
                        <span className="text-[var(--ws-color-primary)]">
                          第 10 轮回答安全：长期槽位守护零失忆！
                        </span>
                      </>
                    )}
                  </div>
                  <p className="mt-2.5 m-0 text-sm leading-relaxed text-[var(--ws-color-text)]">
                    {introSim.assistantReply}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs text-[var(--ws-color-text-secondary)]">
                    <span className="rounded bg-[var(--ws-color-surface)] px-2 py-0.5 font-mono">
                      本轮发送 {introSim.totalPromptTokens} Tokens
                    </span>
                    <span className="rounded bg-[var(--ws-color-surface)] px-2 py-0.5 font-mono">
                      相比塞满全量省流 {introSim.tokenSavedPct}%
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
                  <div className="mb-1.5 font-semibold text-[var(--ws-color-text)]">
                    小智真正收到的提示词结构（System + History）
                  </div>
                  <pre className="m-0 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg bg-[var(--ws-color-surface-2)] p-3 font-mono text-xs text-[var(--ws-color-text-secondary)]">
                    {introSim.systemPromptPreview}
                  </pre>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="button" onClick={() => goStep("explore")} className="gap-1.5">
                进入 02 小组探究：滑动窗口 × 长期槽位实验台
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {/* 02 小组探究 */}
        {step === "explore" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1.5">
                <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                  02 · 小组探究（滑窗大小 × 槽位开关控制台）
                </span>
                <h2
                  className={cn(
                    "m-0 font-semibold text-[var(--ws-color-text)]",
                    projectorMode ? "text-2xl" : "text-xl",
                  )}
                >
                  拖动左侧滑窗与槽位开关 → 观察右侧 T1 何时被挤出、Token 开销怎么变
                </h2>
              </div>
              <ConceptTipPopover
                label="术语速查"
                title="滑动窗口 vs 长期记忆槽位"
                align="right"
              >
                <ul className="m-0 list-none space-y-1.5 p-0">
                  <li>
                    <strong>WINDOW_SIZE</strong>：短期滑窗保留的最近对话轮数，越早的消息越先被淘汰（Evicted）。
                  </li>
                  <li>
                    <strong>Token</strong>：模型计费与容量单位，塞入轮数越多开销与延迟越高。
                  </li>
                  <li>
                    <strong>长期记忆槽位</strong>：把过敏禁忌、班级等高价值事实抽成结构化键值，仅用约 24 Tokens 永久置顶。
                  </li>
                </ul>
              </ConceptTipPopover>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              <aside className="space-y-4 lg:col-span-5 text-xs">
                <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <div className="flex items-center justify-between font-semibold text-[var(--ws-color-text)]">
                    <span>1. 短期滑动窗口 WINDOW_SIZE</span>
                    <span className="font-mono text-[var(--ws-color-primary)]">{exploreWindowTurns} 轮</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    step={1}
                    value={exploreWindowTurns}
                    onChange={(e) => setExploreWindowTurns(Number(e.target.value))}
                    aria-label="探究页滑窗轮数"
                    className="w-full accent-[var(--ws-color-primary)]"
                  />
                  <div className="flex justify-between text-[var(--ws-color-text-tertiary)]">
                    <span>1 轮（极省）</span>
                    <span>4 轮（标准近轮）</span>
                    <span>10 轮（全量硬塞）</span>
                  </div>
                </div>

                <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <div className="font-semibold text-[var(--ws-color-text)]">
                    2. 长期结构化记忆槽位开关
                  </div>
                  <button
                    type="button"
                    onClick={() => setExplorePinned((p) => !p)}
                    className={cn(
                      "flex w-full items-center justify-between rounded-lg border px-3 py-2.5 font-medium transition-colors",
                      explorePinned
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                    )}
                  >
                    <span>置顶长期档案槽位（+24 Tokens）</span>
                    <span>{explorePinned ? "已开启 ✓" : "已关闭 ✕"}</span>
                  </button>
                </div>

                <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <div className="font-semibold text-[var(--ws-color-text)]">3. 记录小组探究发现（同步至汇报）</div>
                  <textarea
                    rows={3}
                    value={state.exploreNote}
                    onChange={(e) => setState((prev) => ({ ...prev, exploreNote: e.target.value }))}
                    placeholder="记下：当不开长期槽位时 WINDOW_SIZE 小于几轮会忘记 T1？开启长期槽位后要几轮就够用且省流？"
                    aria-label="小组探究记录"
                    className="w-full rounded-md border border-[var(--ws-color-border-secondary)] p-2 text-xs"
                  />
                </div>
              </aside>

              <div className="space-y-4 lg:col-span-7">
                <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <ContextWindowTapeSvg sim={exploreSim} />
                </div>

                <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <TokenSafetyTradeoffSvg
                    currentTokens={exploreSim.totalPromptTokens}
                    fullTokens={exploreSim.fullHistoryTokens}
                    currentSafe={exploreSim.allergyPreserved}
                  />
                </div>

                <div
                  className={cn(
                    "rounded-xl border p-4 text-xs",
                    exploreSim.unsafeRecommendation
                      ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)]"
                      : "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]",
                  )}
                >
                  <div className="font-semibold">当前第 10 轮回答预览：</div>
                  <p className="mt-1 m-0 leading-relaxed text-[var(--ws-color-text)]">
                    {exploreSim.assistantReply}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex justify-between">
              <Button type="button" variant="outline" onClick={() => goStep("intro")} className="gap-1.5">
                <ArrowLeft className="h-4 w-4" />
                返回导入对比
              </Button>
              <Button type="button" onClick={() => goStep("theory")} className="gap-1.5">
                进入 03 理论讲解：智能体分级记忆体系
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {/* 03 理论讲解 */}
        {step === "theory" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                  03 · 理论讲解（大模型为何健忘与双层记忆架构）
                </span>
                <ConceptTipPopover
                  label="RAM vs 硬盘类比"
                  title="双层记忆架构一眼看懂"
                  variant="tip"
                  align="right"
                >
                  <p className="m-0">
                    <strong>短期滑窗 ≈ 内存 RAM</strong>：留住最近几轮承上启下，过期闲聊自动 <code className="font-mono">pop(0)</code> 淘汰。
                  </p>
                  <p className="m-0">
                    <strong>长期槽位 ≈ 硬盘档案</strong>：把过敏禁忌、班级和目标抽成键值对，固定置顶且支持按字段 Upsert 覆写。
                  </p>
                </ConceptTipPopover>
              </div>
              <h2
                className={cn(
                  "m-0 font-semibold text-[var(--ws-color-text)]",
                  projectorMode ? "text-3xl" : "text-2xl",
                )}
              >
                从计算机内存模型看懂智能体「短期工作记忆 + 长期结构化档案」
              </h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { id: 0, num: "01", title: "无状态重读演示" },
                  { id: 1, num: "02", title: "短期滑窗 pop(0)" },
                  { id: 2, num: "03", title: "长期槽位 Upsert" },
                  { id: 3, num: "04", title: "记忆分层小自测" },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSlideIdx(s.id)}
                    className={cn(
                      "flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors",
                      slideIdx === s.id
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)] hover:bg-[var(--ws-color-surface)]",
                    )}
                  >
                    <span className="font-mono font-bold">{s.num}</span>
                    <span>{s.title}</span>
                  </button>
                ))}
              </div>
            </header>

            {slideIdx === 0 && (
              <div className="space-y-4 text-xs">
                <MathFormulaCard
                  label="上下文窗口 Token 预算约束"
                  tex={String.raw`T_{\mathrm{total}} = T_{\mathrm{slots}} + \sum_{i=\max(1,\,N-W+1)}^{N} T_i \;\le\; T_{\max}`}
                  plainExplain="大模型本身无记忆，每轮都必须把「置顶长期槽位 + 最近 W 轮对话」拼成完整输入；总 Token 必须控制在窗口预算上限 T_max 之内。"
                  legend={[
                    { tex: String.raw`T_{\mathrm{slots}}`, meaning: "长期记忆槽位置顶开销（本课基础 3 槽固定 24 Tokens）" },
                    { tex: String.raw`W`, meaning: "短期滑动窗口轮数 WINDOW_SIZE" },
                    { tex: String.raw`T_{\max}`, meaning: "模型上下文窗口或成本预算上限" },
                  ]}
                />
                <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                  <div className="space-y-3 lg:col-span-5">
                    <div className="font-mono font-bold text-[var(--ws-color-error)]">痛点：无状态模型</div>
                    <h3 className="m-0 text-base font-semibold text-[var(--ws-color-text)]">
                      大模型每次都在「重读小抄」
                    </h3>
                    <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
                      客户端每次请求都要把上下文重新拼进{" "}
                      <code className="rounded bg-[var(--ws-color-surface-2)] px-1 font-mono">messages</code>{" "}
                      数组。一旦早期轮次被截断，模型便对其彻底失明。
                    </p>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setTheoryPayloadTurn(1)}
                        className={cn(
                          "rounded-lg border px-3 py-2 font-medium transition-colors",
                          theoryPayloadTurn === 1
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        查看第 1 轮消息载荷
                      </button>
                      <button
                        type="button"
                        onClick={() => setTheoryPayloadTurn(10)}
                        className={cn(
                          "rounded-lg border px-3 py-2 font-medium transition-colors",
                          theoryPayloadTurn === 10
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        查看第 10 轮载荷（滑窗=4）
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2 lg:col-span-7">
                    <div className="flex items-center justify-between font-semibold text-[var(--ws-color-text)]">
                      <span>
                        {theoryPayloadTurn === 1
                          ? "第 1 轮实际发送给模型的 JSON 载荷："
                          : "第 10 轮实际发送给模型的 JSON 载荷（无长期槽位）："}
                      </span>
                      <span
                        className={cn(
                          "rounded px-2 py-0.5 font-mono",
                          theoryPayloadTurn === 1
                            ? "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]",
                        )}
                      >
                        {theoryPayloadTurn === 1 ? "包含 T1 过敏信息 ✓" : "T1~T6 已从载荷消失 ✕"}
                      </span>
                    </div>
                    <pre className="m-0 overflow-x-auto whitespace-pre-wrap rounded-lg bg-[var(--ws-color-surface-2)] p-3.5 font-mono text-xs text-[var(--ws-color-text)]">
                      {theoryPayloadTurn === 1
                        ? JSON.stringify(
                            [
                              { role: "system", content: "你是校园助手小智。" },
                              { role: "user", content: "T1: 我是高一(3)班的，严重花生过敏！" },
                            ],
                            null,
                            2,
                          )
                        : JSON.stringify(
                            [
                              { role: "system", content: "你是校园助手小智。（未置顶长期档案）" },
                              { role: "user", content: "T7: 物理实验课去教务台带什么表？" },
                              { role: "assistant", content: "T8: 带校园卡和预习报告首页即可。" },
                              { role: "user", content: "T9: 图书馆清凉自习区开到几点？" },
                              { role: "user", content: "T10: 跑完步好饿，快推荐今晚食堂加餐！" },
                            ],
                            null,
                            2,
                          )}
                    </pre>
                  </div>
                </div>
              </div>
            )}

            {slideIdx === 1 && (
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                <MathFormulaCard
                  label="先进先出（FIFO）滑动窗口截断规则"
                  tex={String.raw`H_{\mathrm{win}} = H\big[\max(0,\; N - W) : N\big], \quad W < N \implies T_1 \notin H_{\mathrm{win}}`}
                  plainExplain="短期滑窗像定长队列一样只保留末尾最近 W 轮；一旦总轮数 N 大于 W，最早的第 1 轮过敏交代便被队首弹出淘汰。"
                  legend={[
                    { tex: String.raw`H_{\mathrm{win}}`, meaning: "保留在短期滑窗内的近期对话切片" },
                    { tex: String.raw`N`, meaning: "累计历史对话总轮数" },
                    { tex: String.raw`T_1 \notin H_{\mathrm{win}}`, meaning: "T1 已落入 Evicted 丢弃区" },
                  ]}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-[var(--ws-color-indigo)]">短期：滑动窗口（RAM 先进先出队列）</div>
                    <h3 className="mt-0.5 m-0 text-base font-semibold text-[var(--ws-color-text)]">
                      点击追加新闲聊，亲眼观察{" "}
                      <code className="rounded bg-[var(--ws-color-surface-2)] px-1 font-mono">pop(0)</code>{" "}
                      如何把第 1 轮忌口挤出窗口
                    </h3>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() =>
                        setTheoryChatAddedCount((c) => Math.min(THEORY_EXTRA_CHATS.length, c + 1))
                      }
                      disabled={theoryChatAddedCount >= THEORY_EXTRA_CHATS.length}
                      className="h-8 text-xs"
                    >
                      追加 1 轮闲聊（{theoryChatAddedCount}/{THEORY_EXTRA_CHATS.length}）
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setTheoryChatAddedCount(0)}
                      className="h-8 text-xs"
                    >
                      重置队列
                    </Button>
                  </div>
                </div>

                {(() => {
                  const baseTurns = [
                    "T1(学生): 我严重花生过敏！（关键禁忌）",
                    "T2(小智): 收到，严禁花生及花生油",
                    "T3(学生): 三角函数错题本怎么分栏？",
                  ];
                  const combined = [...baseTurns, ...THEORY_EXTRA_CHATS.slice(0, theoryChatAddedCount)];
                  const winCap = 3;
                  const evicted = combined.slice(0, Math.max(0, combined.length - winCap));
                  const activeWin = combined.slice(-winCap);
                  return (
                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3.5">
                        <div className="font-semibold text-[var(--ws-color-text-secondary)]">
                          已被挤出丢弃区（Evicted · {evicted.length} 条）
                        </div>
                        {evicted.length === 0 ? (
                          <div className="text-[var(--ws-color-text-secondary)]">
                            尚未溢出：点击右上角「追加 1 轮闲聊」触发队列淘汰。
                          </div>
                        ) : (
                          evicted.map((item) => (
                            <div
                              key={item}
                              className={cn(
                                "rounded border px-2.5 py-1.5",
                                item.startsWith("T1")
                                  ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] font-semibold text-[var(--ws-color-error)]"
                                  : "border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)]",
                              )}
                            >
                              {item}
                            </div>
                          ))
                        )}
                      </div>
                      <div className="space-y-2 rounded-lg border border-[var(--ws-color-indigo)] bg-[var(--ws-color-indigo-soft)] p-3.5">
                        <div className="font-semibold text-[var(--ws-color-indigo)]">
                          当前短期滑窗保留区（WINDOW_SIZE = 3）
                        </div>
                        {activeWin.map((item) => (
                          <div
                            key={item}
                            className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2.5 py-1.5 font-medium text-[var(--ws-color-text)]"
                          >
                            {item}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {slideIdx === 2 && (
              <div className="space-y-4 text-xs">
                <MathFormulaCard
                  label="长期槽位 Upsert 覆写与 Token 省流率"
                  tex={String.raw`\mathrm{slots}[k] \leftarrow v_{\mathrm{new}}, \quad \mathrm{Saved} = \frac{T_{\mathrm{full}} - T_{\mathrm{total}}}{T_{\mathrm{full}}} \times 100\%`}
                  plainExplain="按字段键名原位覆写（Upsert）始终只保留最新唯一事实，杜绝新旧规则打架；搭配 4 轮短窗可省掉近一半 Token 成本。"
                  legend={[
                    { tex: String.raw`\mathrm{slots}[k] \leftarrow v_{\mathrm{new}}`, meaning: "按字段键名（如 allergy）用新值原位覆盖旧值" },
                    { tex: String.raw`T_{\mathrm{full}}`, meaning: "全量塞入全部历史对话的 Token 基线" },
                    { tex: String.raw`\mathrm{Saved}`, meaning: "分层记忆相比全量硬塞节省的上下文开销比例" },
                  ]}
                />
                <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-mono font-bold text-[var(--ws-color-primary)]">长期：结构化槽位与 Upsert 覆写（Disk）</div>
                      <h3 className="mt-0.5 m-0 text-base font-semibold text-[var(--ws-color-text)]">
                        当同学从「花生过敏」复查更新为「芒果过敏」，直接拼接 vs 按键覆写差在哪？
                      </h3>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setTheoryUpsertMode("append_conflict")}
                        className={cn(
                          "rounded-lg border px-3 py-1.5 font-medium",
                          theoryUpsertMode === "append_conflict"
                            ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        错误做法：无脑追加拼接
                      </button>
                      <button
                        type="button"
                        onClick={() => setTheoryUpsertMode("key_upsert")}
                        className={cn(
                          "rounded-lg border px-3 py-1.5 font-medium",
                          theoryUpsertMode === "key_upsert"
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        标准做法：按键名 Upsert 覆写
                      </button>
                    </div>
                  </div>

                  {theoryUpsertMode === "append_conflict" ? (
                    <div className="rounded-lg border border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] p-3.5 space-y-1.5">
                      <div className="font-semibold text-[var(--ws-color-error)]">
                        记忆污染：新旧两条冲突规则同时留在上下文里！
                      </div>
                      <pre className="m-0 whitespace-pre-wrap font-mono text-[var(--ws-color-text)]">
                        {`记忆列表 = ["严重花生过敏", "花生已脱敏，现在改对芒果过敏"]\n-> 后果：既浪费双倍 Token，又容易让模型混淆当前到底禁食哪一种。`}
                      </pre>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] p-3.5 space-y-1.5">
                      <div className="font-semibold text-[var(--ws-color-primary)]">
                        干净唯一：按字段键名 <code className="font-mono">slots[&quot;allergy&quot;]</code> 原位覆写！
                      </div>
                      <pre className="m-0 whitespace-pre-wrap font-mono text-[var(--ws-color-text)]">
                        {`slots = {"gradeClass": "高一(3)班", "allergy": "严重芒果过敏", "goal": "800米提速15秒"}\n-> 收益：固定仅占 24 Tokens，永远只向模型呈现最新唯一真相。`}
                      </pre>
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                  <div className="font-semibold text-[var(--ws-color-text)]">
                    架构对比表：如何分辨什么该放「短期滑窗」、什么必须抽进「长期槽位」？
                  </div>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]">
                          <th className="py-2 pr-4">信息类别</th>
                          <th className="py-2 pr-4">存储位置</th>
                          <th className="py-2 pr-4">更新策略</th>
                          <th className="py-2">典型示例</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]">
                        <tr>
                          <td className="py-2 pr-4 font-semibold text-[var(--ws-color-text)]">安全禁忌与过敏史</td>
                          <td className="py-2 pr-4">长期槽位（置顶）</td>
                          <td className="py-2 pr-4">冲突时精准覆写</td>
                          <td className="py-2">严重花生过敏 / 禁止高强度跳跃</td>
                        </tr>
                        <tr>
                          <td className="py-2 pr-4 font-semibold text-[var(--ws-color-text)]">身份与长期目标</td>
                          <td className="py-2 pr-4">长期槽位（置顶）</td>
                          <td className="py-2 pr-4">阶段变更后刷新</td>
                          <td className="py-2">高一(3)班 · 两周内 800 米提速 15 秒</td>
                        </tr>
                        <tr>
                          <td className="py-2 pr-4 font-semibold text-[var(--ws-color-text)]">临时闲聊与承上启下</td>
                          <td className="py-2 pr-4">短期滑动窗口</td>
                          <td className="py-2 pr-4">先进先出自动淘汰</td>
                          <td className="py-2">“刚跑完三圈太饿了”“上一题换个方法”</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {slideIdx === 3 && (
              <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-[var(--ws-color-primary)]">当堂互动快判 · 校园事实该存哪一层？</div>
                    <p className="mt-0.5 m-0 text-[var(--ws-color-text-secondary)]">
                      为下列 4 条学生发言选择合理的记忆层级，即时检验你的上下文架构直觉：
                    </p>
                  </div>
                  <span className="rounded bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono font-semibold text-[var(--ws-color-text)]">
                    已答对{" "}
                    {
                      THEORY_FACT_QUIZ_ITEMS.filter(
                        (item) => theoryFactAnswers[item.id] === item.expected,
                      ).length
                    }{" "}
                    / {THEORY_FACT_QUIZ_ITEMS.length}
                  </span>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {THEORY_FACT_QUIZ_ITEMS.map((item) => {
                    const picked = theoryFactAnswers[item.id];
                    const isCorrect = picked === item.expected;
                    return (
                      <div
                        key={item.id}
                        className="space-y-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3.5"
                      >
                        <div className="font-semibold text-[var(--ws-color-text)]">「{item.fact}」</div>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setTheoryFactAnswers((prev) => ({ ...prev, [item.id]: "short" }))
                            }
                            className={cn(
                              "rounded border px-2.5 py-1.5 font-medium transition-colors",
                              picked === "short"
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text)]",
                            )}
                          >
                            放短期滑窗
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setTheoryFactAnswers((prev) => ({ ...prev, [item.id]: "long" }))
                            }
                            className={cn(
                              "rounded border px-2.5 py-1.5 font-medium transition-colors",
                              picked === "long"
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text)]",
                            )}
                          >
                            抽长期槽位
                          </button>
                        </div>
                        {picked && (
                          <div
                            className={cn(
                              "rounded px-2.5 py-1.5",
                              isCorrect
                                ? "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                : "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]",
                            )}
                          >
                            {isCorrect
                              ? `✓ 判断准确：${item.reason}`
                              : "✕ 再想想：这条信息属于只影响近几轮上下文衔接的临时状态，还是跨会话都必须生效的身份属性或安全底线？"}
                          </div>
                        )}
                      </div>
                    );
                  })}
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
                {slideIdx > 0 ? "上一页原理" : "返回探究工作台"}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => (slideIdx < 3 ? setSlideIdx(slideIdx + 1) : goStep("experiment"))}
                className="h-9 gap-1.5 text-xs font-semibold"
              >
                {slideIdx < 3 ? "下一页原理" : "进入 04 试验探究：双关闯关、实验室与 Python 实战"}
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}

        {/* 04 试验探究 */}
        {step === "experiment" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                  04 · 试验探究（闯关游戏 + 自定义记忆实验室 + 浏览器 Python 接管）
                </span>
                <ConceptTipPopover
                  label="实验怎么玩？"
                  title="三舞台控变量与闯关攻略"
                  variant="tip"
                  align="right"
                >
                  <p className="m-0">
                    <strong>A 双关</strong>：关卡 1 压低滑窗 ≤ 4 轮并开启槽位置顶保安全；关卡 2 用新过敏指令完成原位覆写。
                  </p>
                  <p className="m-0">
                    <strong>B 实验室</strong>：调整滑窗 / 置顶开关或追加个人槽位 → 点「记台账」对比 Token 与省流率 Δ 变化。
                  </p>
                  <p className="m-0">
                    <strong>C 编程</strong>：用浏览器 Python 手写滑窗切片、槽位覆写与分层拼接函数。
                  </p>
                </ConceptTipPopover>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                {[
                  {
                    id: "game" as const,
                    icon: Gamepad2,
                    label: "A. 双关记忆保卫闯关",
                    sub: "省算力保忌口 + 动态槽位覆写",
                  },
                  {
                    id: "lab" as const,
                    icon: FlaskConical,
                    label: "B. 自定义长期档案实验室",
                    sub: "增删长期槽位 + 双引擎真实模型对比",
                  },
                  {
                    id: "python" as const,
                    icon: Code2,
                    label: "C. 真 Python 代码接管",
                    sub: "3 关滑窗/槽位/拼接 + 浏览器实测",
                  },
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
                        <span className="block truncate text-sm font-semibold text-[var(--ws-color-text)]">
                          {m.label}
                        </span>
                        <span className="block truncate text-xs text-[var(--ws-color-text-tertiary)]">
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
                    onClick={() => setChallengeTab("c1")}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-xs font-medium",
                      challengeTab === "c1"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                    )}
                  >
                    关卡 1：滑窗 ≤ 4 轮且忌口 100% 不丢失 {state.challenge1Won && "✓"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setChallengeTab("c2")}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-xs font-medium",
                      challengeTab === "c2"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                    )}
                  >
                    关卡 2：动态覆盖更新过敏记忆槽位 {state.challenge2Won && "✓"}
                  </button>
                </div>

                {challengeTab === "c1" ? (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12 text-xs">
                    <div className="space-y-4 lg:col-span-5">
                      <div className="font-semibold text-[var(--ws-color-text)]">
                        闯关 1 目标：把短期滑窗压缩到 <strong>≤ 4 轮</strong> 节省算力，同时确保第 10 轮加餐菜单<strong>零失忆安全护航</strong>！
                      </div>
                      <div className="space-y-1.5">
                        <div className="flex justify-between">
                          <span>短期滑窗大小 WINDOW_SIZE</span>
                          <span className="font-mono font-bold text-[var(--ws-color-primary)]">
                            {c1WindowTurns} 轮
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={10}
                          step={1}
                          value={c1WindowTurns}
                          onChange={(e) => setC1WindowTurns(Number(e.target.value))}
                          aria-label="关卡 1 滑窗大小"
                          className="w-full accent-[var(--ws-color-primary)]"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setC1Pinned((p) => !p)}
                        className={cn(
                          "w-full rounded-lg border px-3 py-2 font-medium",
                          c1Pinned
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        长期记忆槽位置顶：{c1Pinned ? "已开启 ✓" : "未开启（点击切换）"}
                      </button>

                      <div
                        className={cn(
                          "rounded-lg border p-3",
                          c1LiveWin
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {c1LiveWin
                          ? `闯关 1 已达成！当前开销仅 ${c1Sim.totalPromptTokens} Tokens（省流 ${c1Sim.tokenSavedPct}%），过敏禁忌安全留存。`
                          : `当前滑窗 ${c1WindowTurns} 轮（${c1Sim.totalPromptTokens} Tokens），过敏禁忌${c1Sim.allergyPreserved ? "安全留存" : "已被挤出"}，${c1Pinned ? "已开长期置顶" : "尚未开启长期置顶"}。对照右侧上下文纸带：怎样同时压低短期窗口 Token 又保住第 1 轮禁忌？`}
                      </div>
                    </div>

                    <div className="space-y-3 lg:col-span-7">
                      <ContextWindowTapeSvg sim={c1Sim} />
                      <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-bg)] p-3">
                        {c1Sim.assistantReply}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12 text-xs">
                    <div className="space-y-3 lg:col-span-6">
                      <div className="font-semibold text-[var(--ws-color-text)]">
                        闯关 2 目标：同学复诊后花生已脱敏、改对芒果过敏！触发一次「新事实覆写 allergy 槽位」，淘汰旧档案！
                      </div>
                      <div className="space-y-2">
                        {MEMORY_UPDATE_COMMANDS.map((cmd) => (
                          <button
                            key={cmd.id}
                            type="button"
                            onClick={() => handleApplyC2Update(cmd.command)}
                            className="w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-left text-[var(--ws-color-text)] hover:border-[var(--ws-color-primary)]"
                          >
                            <div className="font-semibold text-[var(--ws-color-text)]">{cmd.label}</div>
                            <div className="mt-0.5 text-[var(--ws-color-text-secondary)]">{cmd.command}</div>
                          </button>
                        ))}
                      </div>
                      <div className="flex gap-2 pt-1">
                        <input
                          type="text"
                          value={c2CustomUpdate}
                          onChange={(e) => setC2CustomUpdate(e.target.value)}
                          aria-label="自定义档案更新指令"
                          className="h-8 flex-1 rounded-md border border-[var(--ws-color-border-secondary)] px-2.5 text-xs"
                        />
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleApplyC2Update(c2CustomUpdate)}
                          className="h-8"
                        >
                          执行槽位覆写
                        </Button>
                      </div>
                      {c2UpdateLog && (
                        <div className="rounded-lg border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] p-2.5 text-[var(--ws-color-primary)]">
                          {c2UpdateLog}
                        </div>
                      )}
                    </div>

                    <div className="space-y-3 lg:col-span-6">
                      <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-bg)] p-4">
                        <div className="font-semibold text-[var(--ws-color-text)]">实时 JSON 长期档案快照</div>
                        <pre className="mt-2 m-0 overflow-x-auto rounded bg-[var(--ws-color-surface)] p-3 font-mono text-xs text-[var(--ws-color-text-secondary)]">
                          {JSON.stringify(c2Slots, null, 2)}
                        </pre>
                      </div>
                      <div
                        className={cn(
                          "rounded-lg border p-3",
                          c2LiveWin
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        {c2LiveWin
                          ? "闯关 2 已达成！新过敏源已精准替换旧值，系统不会再把过时花生限制当成当前约束。"
                          : `当前 allergy 槽位仍为「${c2Slots.allergy}」。对照同学最新复诊情况，尝试触发对应槽位更新，观察旧过敏约束是否被新事实原位覆写。`}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {expMode === "lab" && (
              <div className="space-y-5 text-xs">
                <div className="grid gap-6 lg:grid-cols-12">
                  <aside className="space-y-4 lg:col-span-5">
                    <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                      <div className="font-semibold text-[var(--ws-color-text)]">1. 调参：滑窗轮数与置顶开关</div>
                      <div className="flex justify-between">
                        <span>WINDOW_SIZE</span>
                        <span className="font-mono font-bold text-[var(--ws-color-primary)]">
                          {labWindowTurns} 轮
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={10}
                        step={1}
                        value={labWindowTurns}
                        onChange={(e) => setLabWindowTurns(Number(e.target.value))}
                        aria-label="实验室滑窗轮数"
                        className="w-full accent-[var(--ws-color-primary)]"
                      />
                      <button
                        type="button"
                        onClick={() => setLabPinned((p) => !p)}
                        className={cn(
                          "w-full rounded-lg border px-3 py-2 font-medium",
                          labPinned
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        长期档案置顶：{labPinned ? "开启 ✓" : "关闭 ✕"}
                      </button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleRecordLabLog}
                        className="h-8 w-full gap-1.5 text-xs font-semibold"
                      >
                        <BookmarkPlus className="h-3.5 w-3.5" />
                        记台账（当前 {labSim.totalPromptTokens} Tokens）
                      </Button>
                    </div>

                    <div className="space-y-2.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                      <div className="font-semibold text-[var(--ws-color-text)]">2. 往长期槽位追加一条个人档案</div>
                      <input
                        type="text"
                        value={newSlotKey}
                        onChange={(e) => setNewSlotKey(e.target.value)}
                        aria-label="新增槽位键名"
                        placeholder="槽位键名，如：饮水习惯"
                        className="h-8 w-full rounded-md border border-[var(--ws-color-border-secondary)] px-2.5 text-xs"
                      />
                      <input
                        type="text"
                        value={newSlotValue}
                        onChange={(e) => setNewSlotValue(e.target.value)}
                        aria-label="新增槽位内容"
                        placeholder="具体长期约束内容"
                        className="h-8 w-full rounded-md border border-[var(--ws-color-border-secondary)] px-2.5 text-xs"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleAddExtraSlot}
                        className="h-8 w-full gap-1"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        置顶入长期档案
                      </Button>

                      {extraSlots.length > 0 && (
                        <div className="space-y-1 pt-1">
                          {extraSlots.map((slot) => (
                            <div
                              key={slot.id}
                              className="flex items-center justify-between rounded bg-[var(--ws-color-surface-2)] px-2.5 py-1"
                            >
                              <span className="truncate text-[var(--ws-color-text-secondary)]">
                                <strong className="text-[var(--ws-color-primary)]">{slot.key}：</strong>
                                {slot.value}
                              </span>
                              <button
                                type="button"
                                onClick={() => setExtraSlots((prev) => prev.filter((x) => x.id !== slot.id))}
                                aria-label="删除附加槽位"
                                className="text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-error)]"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                      <div className="font-semibold text-[var(--ws-color-text)]">
                        实验台账（{state.labLogs.length}）
                      </div>
                      {state.labLogs.length === 0 ? (
                        <p className="mt-1 m-0 text-[var(--ws-color-text-tertiary)]">
                          调参后点击「记台账」，数据将自动汇总进第 5 步汇报卡片。
                        </p>
                      ) : (
                        <ul className="mt-2 space-y-1 pl-4 text-[var(--ws-color-text-secondary)]">
                          {state.labLogs.map((log) => (
                            <li key={log.id}>
                              {log.summary}（{log.allergyPreserved ? "安全 ✓" : "遗忘危险 ✕"}）
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </aside>

                  <div className="space-y-4 lg:col-span-7">
                    <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                      <TokenSafetyTradeoffSvg
                        currentTokens={labSim.totalPromptTokens}
                        fullTokens={labSim.fullHistoryTokens}
                        currentSafe={labSim.allergyPreserved}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-4 py-2 text-xs">
                      <span className="font-semibold text-[var(--ws-color-text-secondary)]">实时 Token 预算核算</span>
                      <MathFormula
                        tex={String.raw`T_{\mathrm{total}} = ${labSim.longTermSlotTokens}_{\text{槽}} + ${labSim.shortTermTokens}_{\text{窗}} = ${labSim.totalPromptTokens}\;${labSim.totalPromptTokens <= labSim.fullHistoryTokens ? "\\le" : ">"}\;T_{\mathrm{full}}=${labSim.fullHistoryTokens}\;(\text{省流 } ${labSim.tokenSavedPct}\%)`}
                      />
                    </div>

                    <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                      <div className="mb-1.5 font-semibold text-[var(--ws-color-text)]">
                        第 10 轮实时拼接发送窗口预览（共 {labSim.totalPromptTokens} Tokens）
                      </div>
                      <pre className="m-0 max-h-40 overflow-y-auto whitespace-pre-wrap rounded bg-[var(--ws-color-surface-2)] p-3 font-mono text-xs text-[var(--ws-color-text-secondary)]">
                        {labSim.systemPromptPreview}
                      </pre>
                    </div>

                    <AgentDualEngineBar
                      lessonLabel="第 4 课 · 记忆槽位双引擎实测"
                      defaultPrompt={`结合以下上下文档案给出今晚食堂夜宵建议：\n${labSim.systemPromptPreview}`}
                      offlineAnswer={labSim.assistantReply}
                    />
                  </div>
                </div>

                <LabLogCompareStrip
                  items={labCompareItems}
                  title="滑窗 × 长期槽位控制变量对照（任选两组实验看 Δ 变化）"
                  emptyHint="调整滑窗轮数或长期档案置顶开关并再点击「记台账」，记录至少 2 组即可自动计算 Token 开销与忌口留存的 Δ 差值。"
                />
              </div>
            )}

            {expMode === "python" && (
              <PythonArenaShell
                key={pythonResetNonce}
                helperName="agent_lab"
                levels={pythonLevels}
                sandboxTemplates={sandboxTemplates}
                sandboxHeaderInfo={
                  <>
                    已安全注入实验室参数{" "}
                    <code className="rounded bg-[var(--ws-color-surface-2)] px-1 font-mono">
                      TURNS / SLOTS / EXTRA_SLOTS / WINDOW={labWindowTurns}
                    </code>
                  </>
                }
                buildSandboxScript={(userCode) => {
                  const turnsPayload = JSON.stringify(
                    CAMPUS_CONVERSATION_TURNS.map((t) => ({
                      turn: t.turnNumber,
                      speaker: t.speaker,
                      text: t.text,
                      tokens: t.tokens,
                    })),
                  );
                  const slotsPayload = JSON.stringify(labSlots);
                  const extraPayload = JSON.stringify(
                    extraSlots.map((s) => ({ key: s.key, value: s.value })),
                  );
                  return [
                    "import json",
                    `TURNS = json.loads(${JSON.stringify(turnsPayload)})`,
                    `SLOTS = json.loads(${JSON.stringify(slotsPayload)})`,
                    `EXTRA_SLOTS = json.loads(${JSON.stringify(extraPayload)})`,
                    `WINDOW = ${labWindowTurns}`,
                    `PINNED = ${labPinned ? "True" : "False"}`,
                    userCode,
                  ].join("\n");
                }}
                runChallengeLabel="运行并评测我的记忆管理代码"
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
            lessonTitle="《治好健忘症：短期窗口 & 长期记忆》"
            cards={reportCards}
            sectionLabels={[
              "现象归因：为什么第 1 轮交待的花生过敏会在聊到第 10 轮后被突然忘掉？",
              "架构权衡：为什么既不能只保留短窗口，也不能把几百轮闲聊无限硬塞进提示词？",
              "运维设计：长期记忆槽位面对新旧状态变更时应该怎样精准更新？",
            ]}
            sectionPlaceholders={[
              "结合上下文滑动窗口机制解释 T1 被截断的过程...",
              "对比实验台账里仅 4 轮、全量硬塞与 4 轮+长期置顶的 Token 差异...",
              "写清脱敏或分班时如何按字段名覆写替换旧事实...",
            ]}
            draft={state.reportDraft}
            onChangeDraft={(next) => setState((prev) => ({ ...prev, reportDraft: next }))}
            onGenerateAutoDraft={() => {
              const recentLogs =
                state.labLogs.length > 0
                  ? `实验台账已记录 ${state.labLogs.length} 组：${state.labLogs
                      .slice(0, 2)
                      .map((l) => `${l.summary}（${l.allergyPreserved ? "忌口安全" : "忌口丢失"}）`)
                      .join("；")}`
                  : `当前实验室配置：滑窗 ${labWindowTurns} 轮、${labPinned ? "开启" : "关闭"}长期置顶，共 ${labSim.totalPromptTokens} Tokens（相比全量 ${labSim.fullHistoryTokens} Tokens 省流 ${labSim.tokenSavedPct}%，忌口${labSim.allergyPreserved ? "安全" : "丢失"}）`;
              const sec1Data = [
                `步骤①导入对比${state.introCompareSeen ? "已完成" : "未完成"}`,
                `步骤②当前滑窗 ${exploreWindowTurns} 轮、${explorePinned ? "开启" : "关闭"}长期槽位（T1 是否被挤出：${exploreSim.turn1Evicted ? "是" : "否"}，第 10 轮忌口${exploreSim.allergyPreserved ? "保留" : "丢失"}）`,
              ].join("；");
              const sec2Data = [
                `关卡 1（滑窗 ≤ 4 轮且零失忆）${state.challenge1Won ? "已通过" : "未通过"}`,
                recentLogs,
                state.exploreNote.trim() ? `探究笔记：「${state.exploreNote.trim()}」` : "",
                `Python 关卡已通过 ${state.passedPythonLevels.length}/3 关`,
              ]
                .filter(Boolean)
                .join("；");
              const sec3Data = `关卡 2（槽位覆写更新）${state.challenge2Won ? "已通过" : "未通过"}，当前关卡 2 过敏槽位为「${c2Slots.allergy}」，实验室已置顶附加槽位 ${extraSlots.length} 条。`;
              return {
                ...state.reportDraft,
                section1: `【实测数据】${sec1Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
                section2: `【实测数据】${sec2Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
                section3: `【实测数据】${sec3Data}\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
              };
            }}
            quizQuestions={MEMORY_SLOTS_QUIZ_QUESTIONS}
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
        <span>第 4 课 · 短期滑窗切片、长期记忆槽位与槽位覆写实时交互实验</span>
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
