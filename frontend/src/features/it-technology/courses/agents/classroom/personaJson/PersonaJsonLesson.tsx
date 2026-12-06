import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  Calendar,
  Code2,
  FlaskConical,
  Gamepad2,
  Lightbulb,
  MapPin,
  RotateCcw,
  ShieldCheck,
  User,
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
import { PersonaNoticeWorkshopCard } from "./PersonaNoticeWorkshopCard";
import { ParseReliabilitySvg, SchemaPipelineSvg } from "./PersonaJsonCanvas";
import {
  evaluateBatchExtraction,
  MESSY_CAMPUS_NOTICES,
  PERSONA_JSON_QUIZ_QUESTIONS,
  PROMPT_BLOCKS,
  simulateNoticeExtraction,
  type PersonaJsonLabLog,
  type PromptBlockId,
} from "./personaJsonEngine";
import { readStorageJson, removeStorageItem, writeStorageJson } from "@/utils/safeStorage";

interface PersonaJsonLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

const STORAGE_KEY = "agents_classroom_persona_json_v1";

const CORE_QUESTION =
  "只靠口头叮嘱大模型，输出仍是散漫闲聊导致程序解析崩溃——怎样用 System Prompt 与 JSON Schema 契约，配合缺字段重试把回答变成可靠数据？";

interface PersistedPersonaState {
  introTestedCrash: boolean;
  introTestedJson: boolean;
  exploreNote: string;
  challenge1Won: boolean;
  challenge2Won: boolean;
  labLogs: PersonaJsonLabLog[];
  bestFinalPct?: number;
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const DEFAULT_STATE: PersistedPersonaState = {
  introTestedCrash: false,
  introTestedJson: false,
  exploreNote: "",
  challenge1Won: false,
  challenge2Won: false,
  labLogs: [],
  passedPythonLevels: [],
  reportDraft: { groupName: "", members: "", section1: "", section2: "", section3: "" },
  quizAnswers: {},
};

function loadState(): PersistedPersonaState {
  const p = readStorageJson<Partial<PersistedPersonaState> | null>(STORAGE_KEY, null);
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

export const PersonaJsonLesson: React.FC<PersonaJsonLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const logSeqRef = useRef(0);
  const [state, setState] = useState<PersistedPersonaState>(() => loadState());

  // Step 1 状态
  const [introMode, setIntroMode] = useState<"chatty" | "structured">("chatty");
  const [introParsedOnce, setIntroParsedOnce] = useState(false);

  // Step 2 小组探究状态
  const [exploreBlocks, setExploreBlocks] = useState<PromptBlockId[]>(["role"]);
  const [exploreNoticeId, setExploreNoticeId] = useState<string>(MESSY_CAMPUS_NOTICES[0].id);

  // Step 3 理论讲解页签 & 页内微互动
  const [slideIdx, setSlideIdx] = useState(0);
  const [theorySchemaOn, setTheorySchemaOn] = useState(false);

  // Step 4 三舞台状态
  const [expMode, setExpMode] = useState<"game" | "lab" | "python">("game");
  const [challengeTab, setChallengeTab] = useState<"contract" | "retry">("contract");
  const [c1Blocks, setC1Blocks] = useState<PromptBlockId[]>(["role"]);
  const [c1Temp, setC1Temp] = useState(0.9);
  const [c2InjectFault, setC2InjectFault] = useState(true);
  const [c2RetryOn, setC2RetryOn] = useState(false);

  // Step 4 Lab 状态
  const [labBlocks, setLabBlocks] = useState<PromptBlockId[]>([
    "role",
    "jsonOnly",
    "schemaContract",
    "fallbackRule",
  ]);
  const [labRetryOn, setLabRetryOn] = useState(true);
  const [labTemp, setLabTemp] = useState(0.2);
  const [labInjectFault, setLabInjectFault] = useState(false);
  const [labNoticeId, setLabNoticeId] = useState<string>(MESSY_CAMPUS_NOTICES[0].id);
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
    setIntroMode("chatty");
    setIntroParsedOnce(false);
    setExploreBlocks(["role"]);
    setExploreNoticeId(MESSY_CAMPUS_NOTICES[0].id);
    setSlideIdx(0);
    setTheorySchemaOn(false);
    setExpMode("game");
    setChallengeTab("contract");
    setC1Blocks(["role"]);
    setC1Temp(0.9);
    setC2InjectFault(true);
    setC2RetryOn(false);
    setLabBlocks(["role", "jsonOnly", "schemaContract", "fallbackRule"]);
    setLabRetryOn(true);
    setLabTemp(0.2);
    setLabInjectFault(false);
    setLabNoticeId(MESSY_CAMPUS_NOTICES[0].id);
    setPythonResetNonce((n) => n + 1);
    showMessage.success("已重置第 1 课全部探究进度与实验状态");
  };

  const toggleBlockInList = (
    setter: React.Dispatch<React.SetStateAction<PromptBlockId[]>>,
    id: PromptBlockId,
  ) => {
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  // Step 1 计算
  const introNotice = MESSY_CAMPUS_NOTICES[0];
  const introEval = useMemo(
    () =>
      simulateNoticeExtraction(
        introNotice,
        introMode === "chatty" ? [] : ["role", "jsonOnly", "schemaContract", "fallbackRule"],
        { retryOnError: false, injectMissingField: false, temperature: 0.2 },
      ),
    [introNotice, introMode],
  );

  const handleRunIntroParse = () => {
    setIntroParsedOnce(true);
    if (introMode === "chatty") {
      setState((prev) => ({ ...prev, introTestedCrash: true }));
    } else {
      setState((prev) => ({ ...prev, introTestedJson: true }));
    }
  };

  // Step 2 计算
  const exploreNotice =
    MESSY_CAMPUS_NOTICES.find((n) => n.id === exploreNoticeId) ?? MESSY_CAMPUS_NOTICES[0];
  const exploreEval = useMemo(
    () =>
      simulateNoticeExtraction(exploreNotice, exploreBlocks, {
        retryOnError: false,
        injectMissingField: false,
        temperature: 0.3,
      }),
    [exploreNotice, exploreBlocks],
  );
  const assembledPromptText = useMemo(() => {
    const active = PROMPT_BLOCKS.filter((b) => exploreBlocks.includes(b.id));
    if (active.length === 0) return "（当前无任何 System Prompt 约束，由模型自由发挥）";
    return active.map((b) => `- ${b.snippet}`).join("\n");
  }, [exploreBlocks]);

  // Step 4 Challenge 1 & 2
  const c1Batch = useMemo(
    () =>
      evaluateBatchExtraction(c1Blocks, {
        retryOnError: false,
        injectMissingField: false,
        temperature: c1Temp,
      }),
    [c1Blocks, c1Temp],
  );
  const c1LiveWin = c1Batch.schemaValidPct === 100 && c1Batch.finalSuccessPct === 100;

  const c2Batch = useMemo(
    () =>
      evaluateBatchExtraction(["role", "jsonOnly", "schemaContract", "fallbackRule"], {
        retryOnError: c2RetryOn,
        injectMissingField: c2InjectFault,
        temperature: 0.2,
      }),
    [c2RetryOn, c2InjectFault],
  );
  const c2LiveWin =
    c2InjectFault &&
    c2RetryOn &&
    c2Batch.finalSuccessPct === 100 &&
    c2Batch.results.every((r) => r.retryTriggered);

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

  // Step 4 Lab 计算
  const labBatch = useMemo(
    () =>
      evaluateBatchExtraction(labBlocks, {
        retryOnError: labRetryOn,
        injectMissingField: labInjectFault,
        temperature: labTemp,
      }),
    [labBlocks, labRetryOn, labInjectFault, labTemp],
  );
  const activeLabResult =
    labBatch.results.find((r) => r.notice.id === labNoticeId) ?? labBatch.results[0];

  const handleSaveLabLog = () => {
    logSeqRef.current += 1;
    const entry: PersonaJsonLabLog = {
      id: `l1-log-${Date.now()}-${logSeqRef.current}`,
      summary: `${labBlocks.length}块约束 · T=${labTemp.toFixed(1)} · ${labRetryOn ? "开重试" : "关重试"}（最终成功 ${labBatch.finalSuccessPct}%）`,
      finalSuccessPct: labBatch.finalSuccessPct,
      parsePassPct: labBatch.parsePassPct,
    };
    setState((prev) => ({
      ...prev,
      labLogs: [entry, ...prev.labLogs].slice(0, 6),
      bestFinalPct:
        prev.bestFinalPct === undefined ? entry.finalSuccessPct : Math.max(prev.bestFinalPct, entry.finalSuccessPct),
    }));
    showMessage.success(`已记录实验台账：最终入库成功率 ${labBatch.finalSuccessPct}%`);
  };

  const labCompareItems: LabCompareItem[] = useMemo(
    () =>
      state.labLogs.map((l) => {
        const tempMatch = /T=(\d+(?:\.\d+)?)/.exec(l.summary);
        const tempVal = tempMatch ? Number(tempMatch[1]) : 0.2;
        return {
          id: l.id,
          label: l.summary.split("（")[0] || l.summary,
          metrics: [
            { label: "最终入库率", value: l.finalSuccessPct, unit: "%", decimals: 0, higherBetter: true },
            { label: "首轮解析率", value: l.parsePassPct, unit: "%", decimals: 0, higherBetter: true },
            { label: "采样温度 T", value: tempVal, decimals: 1 },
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
        title: "校对日程卡必填字段 validate_schedule_card",
        goal: "补全列表推导式，找齐 REQUIRED 中缺失、为 None 或为空白字符串的键名，保证日程卡片组件永不拿到空值。",
        targetHint:
          "思路①：逐个检查必填键 k，同时拦截两类非法情况——字典中缺失或值为 None，或者转成字符串去除首尾空白后为空。",
        blankCode: [
          "# 【挑战 1】编写日程卡字段契约校验器",
          'REQUIRED = ["title", "date", "location", "owner", "priority"]',
          "",
          "def validate_schedule_card(card):",
          "    # 填空①：找出 card 中缺失、为 None 或值为空白的必填键",
          "    missing = [k for k in REQUIRED if ___]",
          "    return missing",
          "",
        ].join("\n"),
        solutionCode: [
          "# 【挑战 1 · 参考答案】日程卡字段契约校验器",
          'REQUIRED = ["title", "date", "location", "owner", "priority"]',
          "",
          "def validate_schedule_card(card):",
          "    missing = [k for k in REQUIRED if card.get(k) is None or not str(card[k]).strip()]",
          "    return missing",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            'full = {"title": "机器人社迎新", "date": "周五", "location": "B302", "owner": "林哲", "priority": "高"}',
            'bad = {"title": "机器人社迎新", "date": "  ", "location": None, "owner": "林哲", "priority": "高"}',
            "m1 = validate_schedule_card(full)",
            "m2 = validate_schedule_card(bad)",
            'print("完整卡片缺项 ->", m1)',
            'print("残缺卡片缺项 ->", m2)',
            'if m1 == [] and m2 == ["date", "location"]:',
            '    print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 2,
        title: "从混乱文本提取 JSON 块 extract_json_block",
        goal: "模型有时会在 JSON 前后加上「好的」或 Markdown 代码围栏，用边界查找提取最外层 {...} 并解析为字典。",
        targetHint:
          '思路①：左括号已从左侧定位，右括号需从字符串末尾反向查找最后一个 "}" 的位置，避免嵌套对象被提前截断。',
        blankCode: [
          "# 【挑战 2】从夹带寒暄或 ```json 的回复里安全剥出 JSON 对象",
          "import json",
          "",
          "def extract_json_block(text):",
          '    start = text.find("{")',
          "    # 填空①：从右侧查找最后一个右大括号位置",
          "    end = ___",
          "    if start == -1 or end <= start:",
          "        return None",
          "    return json.loads(text[start:end + 1])",
          "",
        ].join("\n"),
        solutionCode: [
          "# 【挑战 2 · 参考答案】JSON 边界提取器",
          "import json",
          "",
          "def extract_json_block(text):",
          '    start = text.find("{")',
          '    end = text.rfind("}")',
          "    if start == -1 or end <= start:",
          "        return None",
          "    return json.loads(text[start:end + 1])",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            'raw = "没问题！```json\\n{\\"title\\": \\"社团迎新\\", \\"location\\": \\"B302\\"}\\n``` 别迟到！"',
            'nested = "已提取：{\\"meta\\":{\\"v\\":1},\\"location\\":\\"B302\\"} 请查收"',
            'plain = "今天天气不错，大家自由活动"',
            "d1 = extract_json_block(raw)",
            "d2 = extract_json_block(nested)",
            "d3 = extract_json_block(plain)",
            'print("混杂文本解析 ->", d1)',
            'print("嵌套对象解析 ->", d2)',
            'print("纯文本解析 ->", d3)',
            'if isinstance(d1, dict) and d1.get("location") == "B302" and isinstance(d2, dict) and d2.get("meta") == {"v": 1} and d2.get("location") == "B302" and d3 is None:',
            '    print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 3,
        title: "缺字段自动追问重试 repair_missing_fields",
        goal: "循环调用大模型并校验必填键：当 missing 为空时立即返回合法卡片，否则把缺失字段清单喂回下一轮提示词重试！",
        targetHint:
          "思路①：判断缺失字段列表 missing 是否为空；若没有任何缺失键，说明卡片已符合 Schema 契约，可直接返回。",
        blankCode: [
          "# 【挑战 3】实现「Schema 校验失败 → 回传缺失字段重试」自愈闭环",
          'REQUIRED = ["title", "date", "location", "owner", "priority"]',
          "",
          "def repair_missing_fields(ask_llm, initial_prompt):",
          "    prompt = initial_prompt",
          "    for _attempt in range(3):",
          "        card = ask_llm(prompt)",
          "        missing = [k for k in REQUIRED if card.get(k) is None or not str(card[k]).strip()]",
          "        # 填空①：当没有任何缺失字段时立即返回 card",
          "        if ___:",
          "            return card",
          '        prompt = f"缺少必填字段 {missing}，请补齐后重新输出"',
          "    return None",
          "",
        ].join("\n"),
        solutionCode: [
          "# 【挑战 3 · 参考答案】Schema 自愈重试闭环",
          'REQUIRED = ["title", "date", "location", "owner", "priority"]',
          "",
          "def repair_missing_fields(ask_llm, initial_prompt):",
          "    prompt = initial_prompt",
          "    for _attempt in range(3):",
          "        card = ask_llm(prompt)",
          "        missing = [k for k in REQUIRED if card.get(k) is None or not str(card[k]).strip()]",
          "        if not missing:",
          "            return card",
          '        prompt = f"缺少必填字段 {missing}，请补齐后重新输出"',
          "    return None",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            "calls = []",
            "def fake_llm(p):",
            "    calls.append(p)",
            '    if "缺少必填字段" in p and "location" in p:',
            '        return {"title": "运动会", "date": "周六", "location": "东操场", "owner": "陈老师", "priority": "高"}',
            '    return {"title": "运动会", "date": "周六", "owner": "陈老师", "priority": "高"}',
            'res = repair_missing_fields(fake_llm, "提取运动会通知")',
            'always_bad = lambda _p: {"title": "缺失项太多"}',
            'res_fail = repair_missing_fields(always_bad, "提取通知")',
            'print("自愈轮数:", len(calls), "最终卡片:", res)',
            'if len(calls) == 2 and res and res.get("location") == "东操场" and res_fail is None:',
            '    print("__PASS_LEVEL__")',
          ].join("\n"),
      },
    ],
    [],
  );

  const pythonSandboxTemplates: PythonSandboxTemplate[] = useMemo(
    () => [
      {
        id: "build_prompt",
        label: "组合当前开启的系统指令积木并检查覆盖率",
        code: [
          "# 已自动注入 ENABLED_BLOCKS 与 CAMPUS_NOTICES",
          "print('已勾选的系统提示词积木:', ENABLED_BLOCKS)",
          "print(f'待提取通知共 {len(CAMPUS_NOTICES)} 条:')",
          "for n in CAMPUS_NOTICES:",
          "    print(f\"  - [{n['tag']}] 期望字段 -> {n['expectedCard']}\")",
          "",
        ].join("\n"),
      },
      {
        id: "validate_cards",
        label: "批量检验所有期望日程卡是否全部满足 5 个必填键",
        code: [
          "req = ['title', 'date', 'location', 'owner', 'priority']",
          "for n in CAMPUS_NOTICES:",
          "    card = n['expectedCard']",
          "    miss = [k for k in req if not str(card.get(k, '')).strip()]",
          "    print(n['tag'], '-> 校验通过' if not miss else f'缺项 {miss}')",
          "",
        ].join("\n"),
      },
      {
        id: "sim_temperature",
        label: "对比高温 vs 低温下 JSON 契约失效风险",
        code: [
          "has_json = 'jsonOnly' in ENABLED_BLOCKS",
          "has_schema = 'schemaContract' in ENABLED_BLOCKS",
          "has_fallback = 'fallbackRule' in ENABLED_BLOCKS",
          "for temp in [0.2, 0.9]:",
          "    parse_ok = has_json and temp <= 0.7",
          "    schema_ok = parse_ok and has_schema and has_fallback",
          "    print(f'T={temp} | 积木={ENABLED_BLOCKS} | 通知={len(CAMPUS_NOTICES)}条 -> parse={parse_ok}, schema={schema_ok}')",
          "",
        ].join("\n"),
      },
    ],
    [],
  );

  const quizCorrect = PERSONA_JSON_QUIZ_QUESTIONS.filter(
    (q) => state.quizAnswers[q.id] === q.answer,
  ).length;

  const reportCards: ReportMetricCard[] = [
    {
      label: "① 文本崩溃对比",
      value: state.introTestedCrash && state.introTestedJson ? "双对比完成 ✓" : "待完整对照",
      sub: "见证闲聊 JSON.parse 报错 vs 规范卡片",
      highlight: state.introTestedCrash && state.introTestedJson,
      jumpLabel: !(state.introTestedCrash && state.introTestedJson) ? "去复现" : undefined,
      jumpStep: "intro",
    },
    {
      label: "② 提示词积木组装",
      value: `${exploreBlocks.length} / 4 块开启`,
      sub: exploreEval.finalValid ? "当前样本提取合规 ✓" : "当前组合仍存在格式缺口",
      highlight: exploreEval.finalValid,
      jumpLabel: !exploreEval.finalValid ? "去调块" : undefined,
      jumpStep: "explore",
    },
    {
      label: "④ 契约闯关与台账",
      value: `${[state.challenge1Won ? "契约100%✓" : "", state.challenge2Won ? "自愈重试✓" : ""].filter(Boolean).join(" ") || "待通关"}`,
      sub:
        state.bestFinalPct !== undefined
          ? `台账 ${state.labLogs.length} 条 · 最高入库率 ${state.bestFinalPct}%`
          : `已记录 ${state.labLogs.length} 条调优实验`,
      highlight: state.challenge1Won && state.challenge2Won,
      jumpLabel: !(state.challenge1Won && state.challenge2Won) ? "去闯关" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "④ 真 Python 接管",
      value: `${state.passedPythonLevels.length} / 3 关`,
      sub: "字段校验、JSON 提取与自愈重试循环",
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
        worksheet={buildAgentsLessonWorksheet("persona-json", {
          draft: state.reportDraft,
          cards: reportCards,
          passedPythonLevels: state.passedPythonLevels,
          quizCorrect,
          quizTotal: PERSONA_JSON_QUIZ_QUESTIONS.length,
          quizAnswered: Object.keys(state.quizAnswers).length,
          extraRecords: state.labLogs.map((l) => ({
            label: l.summary,
            value: `${l.finalSuccessPct}%`,
          })),
        })}
        rightSlot={
          <div className="hidden items-center gap-2 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2.5 py-1 text-xs md:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
            <span className="text-[var(--ws-color-text-secondary)]">第 1 课 · 人设与 JSON 契约</span>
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
                  01 · 情景引入（自由聊天 vs 严格 JSON 解析对比）
                </span>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  切换左侧输出模式并点击解析 → 对比为何散文让卡片崩溃、JSON 却能秒入库
                </h2>
              </div>
              <ConceptTipPopover
                label="为什么会崩溃？"
                title="自然语言 vs JSON 数据接口"
                align="right"
              >
                <p className="m-0">
                  前端卡片组件依赖 <code className="font-mono">JSON.parse()</code> 精确读取字段；哪怕开头只多了一句「好呀！」，语法解析也会当场报错。
                </p>
                <p className="m-0 text-[var(--ws-color-text-secondary)]">
                  玩法：先测「无规矩」复现崩溃 → 再切「加人设 · 严格 JSON 输出」验证自动渲染。
                </p>
              </ConceptTipPopover>
            </header>

            <div className="grid gap-6 lg:grid-cols-12 text-xs">
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-6">
                <div className="font-semibold text-[var(--ws-color-text)]">收到的社团混乱微信通知：</div>
                <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3.5 leading-relaxed text-[var(--ws-color-text)]">
                  {introNotice.rawNotice}
                </div>

                <div className="space-y-2">
                  <div className="font-semibold text-[var(--ws-color-text)]">1. 切换大模型输出方式：</div>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant={introMode === "chatty" ? "default" : "outline"}
                      onClick={() => setIntroMode("chatty")}
                      className="h-9 text-xs"
                    >
                      无规矩 · 自由碎碎念回复
                    </Button>
                    <Button
                      type="button"
                      variant={introMode === "structured" ? "default" : "outline"}
                      onClick={() => setIntroMode("structured")}
                      className="h-9 text-xs"
                    >
                      加人设 · 严格 JSON 输出
                    </Button>
                  </div>
                </div>

                <pre className="m-0 max-h-40 overflow-auto rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3 font-mono text-xs leading-relaxed text-[var(--ws-color-text)]">
                  {introEval.firstRawText}
                </pre>

                <Button type="button" onClick={handleRunIntroParse} className="h-9 w-full text-xs font-semibold">
                  把这段输出喂给 UI 日程卡片解析器（JSON.parse）
                </Button>
              </div>

              <div className="flex flex-col justify-between space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-6">
                <div className="space-y-3">
                  <div className="font-semibold text-[var(--ws-color-text)]">2. 下游 UI 日程卡片组件渲染结果：</div>
                  {!introParsedOnce ? (
                    <div className="flex min-h-48 items-center justify-center rounded-xl border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-6 text-center text-[var(--ws-color-text-tertiary)]">
                      点击左侧按钮执行 <code className="mx-1 font-mono">JSON.parse(reply)</code>，看前端组件能否正常显示日程卡片！
                    </div>
                  ) : introEval.finalCard ? (
                    <div className="space-y-3 rounded-xl border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] p-4">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[var(--ws-color-success)]">
                          解析成功 · 校园日程卡片已自动入库
                        </span>
                        <span className="rounded bg-[var(--ws-color-primary)] px-2 py-0.5 font-mono text-xs font-semibold text-white">
                          优先级：{introEval.finalCard.priority}
                        </span>
                      </div>
                      <div className="rounded-lg bg-[var(--ws-color-surface)] p-4 space-y-2 border border-[var(--ws-color-border-secondary)]">
                        <div className="text-sm font-bold text-[var(--ws-color-text)]">
                          {introEval.finalCard.title}
                        </div>
                        <div className="flex flex-wrap gap-3 text-xs text-[var(--ws-color-text-secondary)]">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
                            {introEval.finalCard.date}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
                            {introEval.finalCard.location}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <User className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
                            {introEval.finalCard.owner}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-xl border border-[var(--ws-color-error-light)] bg-[var(--ws-color-error-soft)] p-4">
                      <div className="flex items-center gap-1.5 font-semibold text-[var(--ws-color-error-dark)]">
                        <AlertTriangle className="h-4 w-4" />
                        <span>SyntaxError: JSON.parse 解析崩溃！</span>
                      </div>
                      <p className="m-0 leading-relaxed text-[var(--ws-color-text)]">
                        程序遇到开头汉字「好呀！」就当场抛出异常崩溃了。虽然人能读懂，但代码无法从中自动取出时间、地点和负责人。
                      </p>
                    </div>
                  )}
                </div>

                <Button type="button" onClick={() => goStep("explore")} className="h-9 w-full gap-1.5 text-xs font-semibold">
                  进入 ② 小组探究 · 给小智拼装人设积木
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* 02 小组探究 */}
        {step === "explore" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1.5">
                <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                  02 · 小组探究（四块 System Prompt 积木拼装台）
                </span>
                <h2 className="m-0 text-xl font-semibold text-[var(--ws-color-text)]">
                  逐块勾选左侧系统指令积木 → 观察右侧流水线与 JSON 输出如何收敛达标
                </h2>
              </div>
              <ConceptTipPopover label="术语速查" title="System Prompt 与 JSON Schema" align="right">
                <ul className="m-0 list-none space-y-1.5 p-0">
                  <li>
                    <strong>System Prompt</strong>：开发者预设在对话顶端的系统规矩，优先级高于闲聊输入。
                  </li>
                  <li>
                    <strong>JSON Only</strong>：禁止输出寒暄与 Markdown 代码围栏，保障 <code className="font-mono">JSON.parse</code> 通过。
                  </li>
                  <li>
                    <strong>JSON Schema</strong>：锁定必填字段名与类型（如必须叫 <code className="font-mono">location</code> 不能写 <code className="font-mono">place</code>）。
                  </li>
                </ul>
              </ConceptTipPopover>
            </header>

            <div className="grid gap-6 lg:grid-cols-12 text-xs">
              <div className="space-y-4 lg:col-span-5">
                <div className="space-y-2.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <div className="font-semibold text-[var(--ws-color-text)]">1. 选择校园通知样本</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {MESSY_CAMPUS_NOTICES.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => setExploreNoticeId(n.id)}
                        className={cn(
                          "rounded-md border px-2.5 py-1.5 text-left font-medium",
                          exploreNoticeId === n.id
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
                        )}
                      >
                        {n.tag}
                      </button>
                    ))}
                  </div>
                  <div className="rounded bg-[var(--ws-color-surface-2)] p-2.5 leading-relaxed text-[var(--ws-color-text-secondary)]">
                    {exploreNotice.rawNotice}
                  </div>
                </div>

                <div className="space-y-2.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <div className="font-semibold text-[var(--ws-color-text)]">2. 勾选系统提示词（System Prompt）积木</div>
                  <div className="space-y-2">
                    {PROMPT_BLOCKS.map((blk) => {
                      const active = exploreBlocks.includes(blk.id);
                      return (
                        <button
                          key={blk.id}
                          type="button"
                          onClick={() => toggleBlockInList(setExploreBlocks, blk.id)}
                          className={cn(
                            "w-full rounded-lg border p-3 text-left transition-colors",
                            active
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
                          )}
                        >
                          <div className="flex items-center justify-between font-semibold">
                            <span className={active ? "text-[var(--ws-color-primary)]" : "text-[var(--ws-color-text)]"}>
                              {blk.label}
                            </span>
                            <span className="font-mono">{active ? "已启用" : "未启用"}</span>
                          </div>
                          <div className="mt-1 text-[var(--ws-color-text-secondary)]">{blk.effect}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="space-y-4 lg:col-span-7">
                <SchemaPipelineSvg
                  parseOk={exploreEval.firstParseOk}
                  validOk={exploreEval.finalValid}
                  retryUsed={exploreEval.retryTriggered}
                />

                <div className="grid gap-3 md:grid-cols-2">
                  <div className="space-y-1.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <div className="font-semibold text-[var(--ws-color-indigo)]">组装后的 System Prompt</div>
                    <pre className="m-0 whitespace-pre-wrap rounded bg-[var(--ws-color-surface-2)] p-2.5 font-mono text-xs leading-relaxed text-[var(--ws-color-text)]">
                      {assembledPromptText}
                    </pre>
                  </div>
                  <div className="space-y-1.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <div className="flex items-center justify-between font-semibold">
                      <span className="text-[var(--ws-color-text)]">模型输出与 Schema 状态</span>
                      <span className={exploreEval.finalValid ? "text-[var(--ws-color-success)]" : "text-[var(--ws-color-error)]"}>
                        {exploreEval.finalValid ? "5 字段达标 ✓" : exploreEval.firstParseOk ? "缺必填键" : "无法解析 JSON"}
                      </span>
                    </div>
                    <pre className="m-0 max-h-36 overflow-auto rounded bg-[var(--ws-color-surface-2)] p-2.5 font-mono text-xs text-[var(--ws-color-text)]">
                      {exploreEval.firstRawText}
                    </pre>
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <div className="font-semibold text-[var(--ws-color-text)]">小组探究笔记</div>
                  <textarea
                    rows={2}
                    value={state.exploreNote}
                    onChange={(e) => setState((prev) => ({ ...prev, exploreNote: e.target.value }))}
                    placeholder="记下「只加 JSON Only 不加 Schema 契约」时模型还会出什么差错..."
                    className="w-full rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2 text-xs"
                  />
                </div>

                <Button type="button" onClick={() => goStep("theory")} className="h-9 w-full gap-1.5 text-xs font-semibold">
                  <span>带着规律进 ③ 理论讲解</span>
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
                  03 · 理论讲解（人设权威、JSON Schema 契约与自愈重试）
                </span>
                <ConceptTipPopover
                  label="三道防线速览"
                  title="结构化输出三层工程保障"
                  variant="tip"
                  align="right"
                >
                  <p className="m-0">
                    1. <strong>Prompt 契约</strong>：用 System Prompt 锁死角色、纯 JSON 与 5 个键名。
                  </p>
                  <p className="m-0">
                    2. <strong>低温采样</strong>：保持 <MathFormula tex={String.raw`T \in [0.1, 0.3]`} /> 压低发散与格式漂移。
                  </p>
                  <p className="m-0">
                    3. <strong>校验与重试</strong>：代码层拦截缺项并回传错误，在重试上限内自愈补齐。
                  </p>
                </ConceptTipPopover>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { id: 0, num: "01", title: "System vs User 权威" },
                  { id: 1, num: "02", title: "JSON Schema 契约" },
                  { id: 2, num: "03", title: "校验→重试自愈环" },
                  { id: 3, num: "04", title: "温度与确定性权衡" },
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
                  <div className="font-semibold text-[var(--ws-color-indigo)]">System Prompt（系统指令层）</div>
                  <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
                    由程序开发者预设，放在对话最顶端，定义智能体的角色、任务目标、禁用话术与严格输出格式契约。
                  </p>
                </div>
                <div className="space-y-2 rounded-xl border border-[var(--ws-color-primary-light)] bg-[var(--ws-color-primary-soft)] p-5">
                  <div className="font-semibold text-[var(--ws-color-primary)]">User Prompt（用户输入层）</div>
                  <p className="m-0 leading-relaxed text-[var(--ws-color-text)]">
                    来自外界或班群的原始混乱通知文本。有了 System Prompt 定规矩，不管通知口吻多随意，输出都能保持统一结构。
                  </p>
                </div>
              </div>
            )}

            {slideIdx === 1 && (
              <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 space-y-4 text-xs">
                <MathFormulaCard
                  label="JSON Schema 必填字段契约校验式"
                  tex={String.raw`\mathrm{Valid}(y) \iff \mathrm{JSON}(y) \;\land\; \forall k \in K_{\mathrm{req}},\; y[k] \neq \varnothing`}
                  plainExplain="输出文本 y 必须先通过 JSON 语法解析，再确保 5 个必填键全部存在且非空，才能安全送入 UI 日程组件。"
                  legend={[
                    { tex: String.raw`\mathrm{JSON}(y)`, meaning: "输出文本能被 JSON.parse 无报错解析" },
                    { tex: String.raw`K_{\mathrm{req}}`, meaning: "5 项必填键 {title, date, location, owner, priority}" },
                    { tex: String.raw`y[k] \neq \varnothing`, meaning: "键存在、非 null 且去除首尾空白后非空" },
                  ]}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-[var(--ws-color-text)]">
                    对比切开关：缺 Schema 键名漂移 vs 全积木 5 键锁定
                  </div>
                  <div className="flex gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant={!theorySchemaOn ? "default" : "outline"}
                      onClick={() => setTheorySchemaOn(false)}
                      className="h-7 text-xs"
                    >
                      缺 Schema
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={theorySchemaOn ? "default" : "outline"}
                      onClick={() => setTheorySchemaOn(true)}
                      className="h-7 text-xs"
                    >
                      全积木契约
                    </Button>
                  </div>
                </div>
                <div
                  className={cn(
                    "rounded-lg border p-3.5",
                    theorySchemaOn
                      ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)]"
                      : "border-[var(--ws-color-error-light)] bg-[var(--ws-color-error-soft)]",
                  )}
                >
                  <div
                    className={cn(
                      "font-semibold",
                      theorySchemaOn ? "text-[var(--ws-color-primary)]" : "text-[var(--ws-color-error-dark)]",
                    )}
                  >
                    {theorySchemaOn ? "全积木锁定 5 键 Schema：卡片稳定渲染" : "缺 Schema 时常见翻车：键名漂移"}
                  </div>
                  <pre className="m-0 mt-1 overflow-x-auto font-mono text-xs text-[var(--ws-color-text)]">
                    {theorySchemaOn
                      ? '{ "title": "机器人社迎新", "date": "周五 16:40", "location": "B302", "owner": "林哲", "priority": "高" }'
                      : '{ "name": "机器人社迎新", "place": "B302" }'}
                  </pre>
                  <p className="m-0 mt-1.5 text-[var(--ws-color-text-secondary)]">
                    {theorySchemaOn
                      ? "5 个必填键与 UI 接口一一对齐，写入日程库零报错。"
                      : "程序读 card.location 却拿到 place，地点字段当场变空！"}
                  </p>
                </div>
              </div>
            )}

            {slideIdx === 2 && (
              <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 space-y-4 text-xs">
                <MathFormulaCard
                  label="校验通过率与自愈重试上限护栏"
                  tex={String.raw`\mathrm{PassRate} = \frac{N_{\mathrm{valid}}}{N_{\mathrm{batch}}} \times 100\%, \quad 1 \le r \le R_{\max}\;(R_{\max} = 2)`}
                  plainExplain="首轮偶发漏字段时，把具体缺失键反馈给模型自动重出；同时用最大重试次数 R_max 兜底，避免无限循环耗尽额度。"
                  legend={[
                    { tex: String.raw`N_{\mathrm{valid}}`, meaning: "最终通过语法与 Schema 校验的通知条数" },
                    { tex: String.raw`N_{\mathrm{batch}}`, meaning: "本批测试总通知数（本课为 4 条）" },
                    { tex: String.raw`R_{\max}`, meaning: "最大允许自愈重试次数（超过即拒绝入库）" },
                  ]}
                />
                <div className="text-sm font-semibold text-[var(--ws-color-text)]">
                  Validate & Retry 三步自愈闭环
                </div>
                <ol className="m-0 space-y-1.5 pl-5 text-[var(--ws-color-text-secondary)] leading-relaxed">
                  <li><strong>校验拦截</strong>：代码扫描必填键，定位缺少 <code className="font-mono">location</code>。</li>
                  <li><strong>报错回传</strong>：把缺项清单追加给模型，要求按原 Schema 补全重出。</li>
                  <li><strong>有界收口</strong>：在 <MathFormula tex={String.raw`r \le R_{\max}`} /> 内校验通过则入库，否则安全拦截脏数据。</li>
                </ol>
              </div>
            )}

            {slideIdx === 3 && (
              <div className="space-y-4 text-xs">
                <MathFormulaCard
                  label="采样温度 T 对输出分布的影响"
                  tex={String.raw`P(w_i) = \frac{\exp(z_i / T)}{\sum_j \exp(z_j / T)}, \quad \text{结构化推荐 } 0.1 \le T \le 0.3`}
                  plainExplain="温度 T 越低，最高分合法 JSON Token 的概率越集中；T > 0.7 时长尾词概率抬头，极易多出寒暄语或漂移键名。"
                  legend={[
                    { tex: String.raw`z_i`, meaning: "模型为候选词 w_i 打出的原始得分（logit）" },
                    { tex: String.raw`T`, meaning: "采样温度：低温稳格式，高温增随机发散" },
                  ]}
                />
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] p-4 space-y-1.5">
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      高温风险（<MathFormula tex={String.raw`T > 0.7`} />）
                    </div>
                    <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
                      随机性升高会诱发模型在 JSON 外附带客套话，或把缺省地点编造成错误教室。
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--ws-color-primary-light)] bg-[var(--ws-color-primary-soft)] p-4 space-y-1.5">
                    <div className="font-semibold text-[var(--ws-color-primary)]">
                      黄金组合（<MathFormula tex={String.raw`T \le 0.3`} /> + 契约 + 重试）
                    </div>
                    <p className="m-0 leading-relaxed text-[var(--ws-color-text)]">
                      4 块 System Prompt 积木 + 低温压发散 + 代码层 Schema 校验与最多 2 次自愈重试。
                    </p>
                  </div>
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
                  04 · 试验探究（双关卡 + 结构化稳定性实验室 + 浏览器 Python 接管）
                </span>
                <div className="flex items-center gap-2">
                  <ConceptTipPopover
                    label="实验怎么玩？"
                    title="三舞台控制变量指南"
                    variant="tip"
                    align="right"
                  >
                    <p className="m-0">
                      <strong>A 双关</strong>：先凑齐积木并把温度压到稳定区间冲 100%，再切关卡 2 用自愈重试救回漏项故障。
                    </p>
                    <p className="m-0">
                      <strong>B 实验室</strong>：每次只改积木 / 温度 / 重试中的 1 项 → 点「记台账」对比 Δ 差值；下方可自由改写通知测故障定位。
                    </p>
                    <p className="m-0">
                      <strong>C 编程</strong>：用浏览器 Python 手写校验器、JSON 边界提取与重试循环。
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
                  { id: "game" as const, icon: Gamepad2, label: "A. Schema 契约 & 自愈重试双关", sub: "100% 通过 + 漏项自动修复" },
                  { id: "lab" as const, icon: FlaskConical, label: "B. 温度 × 约束 × 重试实验室", sub: "批量测 4 份通知 + 双引擎 + 台账" },
                  { id: "python" as const, icon: Code2, label: "C. 真 Python 代码接管", sub: "3 关校验/提取/重试 + 浏览器实测" },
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
                    onClick={() => setChallengeTab("contract")}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-xs font-medium",
                      challengeTab === "contract"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    关卡 1：拼齐提示词契约冲 100% {state.challenge1Won && "✓"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setChallengeTab("retry")}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-xs font-medium",
                      challengeTab === "retry"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    关卡 2：缺字段自愈重试救场 {state.challenge2Won && "✓"}
                  </button>
                </div>

                {challengeTab === "contract" ? (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12 text-xs">
                    <div className="space-y-3 lg:col-span-5">
                      <div className="font-semibold text-[var(--ws-color-text)]">
                        任务目标：组装提示词积木并控制合理采样温度，使 4 份校园通知全部首次 5 字段达标！
                      </div>
                      <div className="space-y-1.5">
                        {PROMPT_BLOCKS.map((blk) => {
                          const on = c1Blocks.includes(blk.id);
                          return (
                            <label
                              key={blk.id}
                              className={cn(
                                "flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2",
                                on
                                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
                              )}
                            >
                              <span className="font-medium text-[var(--ws-color-text)]">{blk.label}</span>
                              <input
                                type="checkbox"
                                checked={on}
                                onChange={() => toggleBlockInList(setC1Blocks, blk.id)}
                                className="accent-[var(--ws-color-primary)]"
                              />
                            </label>
                          );
                        })}
                      </div>

                      <div className="space-y-1 pt-2">
                        <div className="flex justify-between">
                          <span>采样温度 Temperature</span>
                          <span className="font-mono font-bold text-[var(--ws-color-primary)]">{c1Temp.toFixed(1)}</span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={1.1}
                          step={0.1}
                          value={c1Temp}
                          onChange={(e) => setC1Temp(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                          aria-label="关卡1采样温度"
                        />
                      </div>

                      {c1LiveWin ? (
                        <div className="rounded-lg border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] p-3 font-semibold text-[var(--ws-color-primary)]">
                          挑战 1 通关！JSON 解析与 Schema 完整度均为 100%！
                        </div>
                      ) : (
                        <div className="rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] p-3 text-[var(--ws-color-text)]">
                          当前 JSON 解析率 {c1Batch.parsePassPct}%、首次 5 字段完整率 {c1Batch.schemaValidPct}%（已启 {c1Blocks.length}/4 块积木，T={c1Temp.toFixed(1)}）。观察右图卡在哪一步：是寒暄打断解析、字段契约未约定，还是过高温度带来了随机漂移？
                        </div>
                      )}
                    </div>

                    <div className="lg:col-span-7">
                      <ParseReliabilitySvg
                        parsePassPct={c1Batch.parsePassPct}
                        schemaValidPct={c1Batch.schemaValidPct}
                        finalSuccessPct={c1Batch.finalSuccessPct}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12 text-xs">
                    <div className="space-y-3 lg:col-span-5">
                      <div className="font-semibold text-[var(--ws-color-text)]">
                        任务目标：模拟大模型首轮偶发遗漏 location 字段，开启代码级「校验报错自动重试」挽回 100% 入库！
                      </div>
                      <label className="flex items-center justify-between rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2.5">
                        <span>注入故障：模型首轮漏掉 location</span>
                        <input
                          type="checkbox"
                          checked={c2InjectFault}
                          onChange={(e) => setC2InjectFault(e.target.checked)}
                          className="accent-[var(--ws-color-primary)]"
                        />
                      </label>
                      <label className="flex items-center justify-between rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2.5">
                        <span>开启「Schema 失败自动重试」自愈循环</span>
                        <input
                          type="checkbox"
                          checked={c2RetryOn}
                          onChange={(e) => setC2RetryOn(e.target.checked)}
                          className="accent-[var(--ws-color-primary)]"
                        />
                      </label>

                      {c2LiveWin ? (
                        <div className="rounded-lg border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] p-3 font-semibold text-[var(--ws-color-success)]">
                          挑战 2 通关！首轮漏项被校验器及时拦截，已通过自动重试 100% 补全入库！
                        </div>
                      ) : (
                        <div className="rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] p-3 text-[var(--ws-color-text)]">
                          {c2InjectFault
                            ? `当前最终入库率 ${c2Batch.finalSuccessPct}%（首轮缺少必填键 location 被校验拦截）。查看右侧日志：当首轮输出残缺时，代码侧还缺哪一步闭环才能把错误回传给模型补齐？`
                            : "当前已关闭故障注入，无法验证偶发漏项的容错能力；请先保留漏项故障，再检验系统的自愈表现。"}
                        </div>
                      )}
                    </div>

                    <div className="space-y-3 lg:col-span-7">
                      <SchemaPipelineSvg
                        parseOk={c2Batch.results[0].firstParseOk}
                        validOk={c2Batch.results[0].finalValid}
                        retryUsed={c2Batch.results[0].retryTriggered}
                      />
                      <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3 space-y-1">
                        <div className="font-semibold text-[var(--ws-color-text)]">系统校验日志（第 1 条通知示例）</div>
                        {c2Batch.results[0].retryTrace.map((line, i) => (
                          <div key={i} className="font-mono text-xs text-[var(--ws-color-text-secondary)]">
                            {line}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {expMode === "lab" && (
              <div className="space-y-4 text-xs">
                <div className="grid gap-6 lg:grid-cols-12">
                  <aside className="space-y-4 lg:col-span-4">
                    <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                      <div className="font-semibold text-[var(--ws-color-text)]">自由组合约束条件与重试参数</div>
                      <div className="space-y-1.5">
                        {PROMPT_BLOCKS.map((blk) => {
                          const on = labBlocks.includes(blk.id);
                          return (
                            <button
                              key={blk.id}
                              type="button"
                              onClick={() => toggleBlockInList(setLabBlocks, blk.id)}
                              className={cn(
                                "flex w-full items-center justify-between rounded-md border px-2.5 py-1.5 text-left",
                                on
                                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
                              )}
                            >
                              <span>{blk.label}</span>
                              <span>{on ? "开" : "关"}</span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="space-y-1 border-t border-[var(--ws-color-border-secondary)] pt-2">
                        <div className="flex justify-between">
                          <span>Temperature</span>
                          <span className="font-mono font-bold text-[var(--ws-color-primary)]">{labTemp.toFixed(1)}</span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={1.1}
                          step={0.1}
                          value={labTemp}
                          onChange={(e) => setLabTemp(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                          aria-label="实验室采样温度"
                        />
                      </div>

                      <label className="flex items-center justify-between rounded border border-[var(--ws-color-border-secondary)] px-2.5 py-1.5">
                        <span>自愈重试 Retry</span>
                        <input
                          type="checkbox"
                          checked={labRetryOn}
                          onChange={(e) => setLabRetryOn(e.target.checked)}
                          className="accent-[var(--ws-color-primary)]"
                        />
                      </label>
                      <label className="flex items-center justify-between rounded border border-[var(--ws-color-border-secondary)] px-2.5 py-1.5">
                        <span>模拟漏字段 Fault</span>
                        <input
                          type="checkbox"
                          checked={labInjectFault}
                          onChange={(e) => setLabInjectFault(e.target.checked)}
                          className="accent-[var(--ws-color-primary)]"
                        />
                      </label>

                      <Button type="button" size="sm" onClick={handleSaveLabLog} className="h-8 w-full gap-1.5 text-xs font-semibold">
                        <BookmarkPlus className="h-3.5 w-3.5" />
                        记台账（入库成功率 {labBatch.finalSuccessPct}%）
                      </Button>
                    </div>

                    {state.labLogs.length > 0 && (
                      <div className="space-y-1.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                        <div className="font-semibold">实验台账（{state.labLogs.length}）</div>
                        <div className="space-y-1">
                          {state.labLogs.map((l) => (
                            <div key={l.id} className="flex items-center justify-between rounded bg-[var(--ws-color-surface-2)] px-2 py-1">
                              <span className="truncate">{l.summary}</span>
                              <span className="font-mono font-bold text-[var(--ws-color-primary)]">{l.finalSuccessPct}%</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </aside>

                  <div className="space-y-4 lg:col-span-8">
                    <ParseReliabilitySvg
                      parsePassPct={labBatch.parsePassPct}
                      schemaValidPct={labBatch.schemaValidPct}
                      finalSuccessPct={labBatch.finalSuccessPct}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-4 py-2 text-xs">
                      <span className="font-semibold text-[var(--ws-color-text-secondary)]">实时契约通过率核算</span>
                      <MathFormula
                        tex={String.raw`\mathrm{Parse}=${labBatch.parsePassPct}\%,\;\mathrm{Schema}=${labBatch.schemaValidPct}\%,\;\mathrm{Final}=${labBatch.finalSuccessPct}\%\;(T=${labTemp.toFixed(1)})`}
                      />
                    </div>

                    <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--ws-color-text)]">查看单条通知执行明细：</span>
                        <div className="flex flex-wrap gap-1.5">
                          {MESSY_CAMPUS_NOTICES.map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => setLabNoticeId(n.id)}
                              className={cn(
                                "rounded border px-2 py-0.5 text-xs",
                                labNoticeId === n.id
                                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                  : "border-[var(--ws-color-border-secondary)]",
                              )}
                            >
                              {n.tag}
                            </button>
                          ))}
                        </div>
                      </div>
                      <pre className="m-0 rounded bg-[var(--ws-color-surface-2)] p-3 font-mono text-xs text-[var(--ws-color-text)]">
                        {activeLabResult.finalCard
                          ? JSON.stringify(activeLabResult.finalCard, null, 2)
                          : activeLabResult.firstRawText}
                      </pre>
                    </div>

                    <AgentDualEngineBar
                      lessonLabel="第 1 课 · 人设与 JSON 输出"
                      defaultPrompt={`请仅输出严格 JSON（键名 title, date, location, owner, priority），不要任何前后说明，整理通知：${activeLabResult.notice.rawNotice}`}
                      offlineAnswer={
                        activeLabResult.finalCard
                          ? JSON.stringify(activeLabResult.finalCard)
                          : activeLabResult.firstRawText
                      }
                    />
                  </div>
                </div>

                <PersonaNoticeWorkshopCard
                  enabledBlocks={labBlocks}
                  temperature={labTemp}
                  retryOnError={labRetryOn}
                  onToggleRetry={setLabRetryOn}
                />

                <LabLogCompareStrip
                  items={labCompareItems}
                  title="契约 × 温度 × 重试控制变量对照（任选两组实验看 Δ 变化）"
                  emptyHint="改变 1 项提示词积木、采样温度或重试开关并再点击「记台账」，即可自动计算首轮解析率与最终入库率的 Δ 差值。"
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
                    自由试验场已注入当前开启的{" "}
                    <code className="rounded bg-[var(--ws-color-surface-2)] px-1 font-mono">
                      ENABLED_BLOCKS / CAMPUS_NOTICES
                    </code>
                  </>
                }
                buildSandboxScript={(userCode) =>
                  [
                    "import json",
                    `ENABLED_BLOCKS = json.loads(${JSON.stringify(JSON.stringify(labBlocks))})`,
                    `CAMPUS_NOTICES = json.loads(${JSON.stringify(JSON.stringify(MESSY_CAMPUS_NOTICES))})`,
                    userCode,
                  ].join("\n")
                }
                runChallengeLabel="运行并评测我的结构化代码"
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
            lessonTitle="《给小智定规矩：人设指令与规范 JSON 输出》"
            cards={reportCards}
            sectionLabels={[
              "格式痛点：自由散文输出为什么没法直接连入程序组件和数据库？",
              "契约与重试：System Prompt + JSON Schema + 自动重试各自承担什么角色？",
              "温度与工程规范：在结构化提取场景下如何配置 Temperature 与代码校验？",
            ]}
            sectionPlaceholders={[
              "结合 UI 卡片崩溃现象说明机器接口要求...",
              "记录实验台账中开启/关闭 Schema 校验与自愈重试的成功率对比...",
              "写下你们组总结 结构化抽取任务的最佳温度与兜底规则...",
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
                  : `当前实验室配置：${labBlocks.length}/4 块积木、T=${labTemp.toFixed(1)}、${labRetryOn ? "开启" : "关闭"}重试，首轮解析率 ${labBatch.parsePassPct}%、最终入库率 ${labBatch.finalSuccessPct}%`;
              const sec1Data = [
                `步骤①闲聊崩溃复现${state.introTestedCrash ? "已完成" : "未完成"}，严格 JSON 入库对照${state.introTestedJson ? "已完成" : "未完成"}`,
                `步骤②当前开启 ${exploreBlocks.length}/4 块积木（首次解析${exploreEval.firstParseOk ? "通过" : "失败"}，5 字段校验${exploreEval.finalValid ? "合规" : "存在缺口"}）`,
              ].join("；");
              const sec2Data = [
                `关卡 1（契约 100%）${state.challenge1Won ? "已通过" : "未通过"}`,
                `关卡 2（缺字段自愈重试）${state.challenge2Won ? "已通过" : "未通过"}`,
                recentLogs,
                state.exploreNote.trim() ? `探究笔记：「${state.exploreNote.trim()}」` : "",
                `Python 关卡已通过 ${state.passedPythonLevels.length}/3 关`,
              ]
                .filter(Boolean)
                .join("；");
              const sec3Data = `实验室当前采样温度 T=${labTemp.toFixed(1)}，台账累计 ${state.labLogs.length} 组（最高入库率 ${state.bestFinalPct ?? labBatch.finalSuccessPct}%）。`;
              return {
                ...state.reportDraft,
                section1: `【实测数据】${sec1Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
                section2: `【实测数据】${sec2Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
                section3: `【实测数据】${sec3Data}\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
              };
            }}
            quizQuestions={PERSONA_JSON_QUIZ_QUESTIONS}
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
        <span>第 1 课 · 人设指令、JSON Schema 契约与自愈重试实时交互实验</span>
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
