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
  RotateCcw,
  Users,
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
import { MultiAgentSwimlaneSvg, TeamCostQualitySvg } from "./MultiAgentCanvas";
import {
  MULTI_AGENT_QUIZ_QUESTIONS,
  MULTI_AGENT_ROLES,
  MULTI_AGENT_TASKS,
  simulateMultiAgentRun,
  type AgentRoleKey,
  type CollaborationMode,
  type MultiAgentLabLog,
  type MultiAgentTaskId,
} from "./multiAgentEngine";
import { readStorageJson, writeStorageJson } from "@/utils/safeStorage";

interface MultiAgentLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

const STORAGE_KEY = "agents_classroom_multi_agent_v1";

const CORE_QUESTION =
  "把复杂策划案交给单一大模型全包，和拆成「资料员 + 策划师 + 审核官」接力或辩论，质量、幻觉风险与 Token 成本分别发生了什么变化？";

interface PersistedMultiAgentState {
  introCompareSeen: boolean;
  exploreNote: string;
  challenge1Won: boolean;
  challenge2Won: boolean;
  labLogs: MultiAgentLabLog[];
  bestScoreSeen?: number;
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const DEFAULT_STATE: PersistedMultiAgentState = {
  introCompareSeen: false,
  exploreNote: "",
  challenge1Won: false,
  challenge2Won: false,
  labLogs: [],
  passedPythonLevels: [],
  reportDraft: { groupName: "", members: "", section1: "", section2: "", section3: "" },
  quizAnswers: {},
};

function loadState(): PersistedMultiAgentState {
  const p = readStorageJson<Partial<PersistedMultiAgentState> | null>(STORAGE_KEY, null);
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

export const MultiAgentLesson: React.FC<MultiAgentLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const [state, setState] = useState<PersistedMultiAgentState>(() => loadState());
  const [pythonResetNonce, setPythonResetNonce] = useState(0);

  // Step 1 导入对比
  const [introMode, setIntroMode] = useState<CollaborationMode>("solo");

  // Step 2 探究工作台
  const [exploreMode, setExploreMode] = useState<CollaborationMode>("pipeline_3");
  const [exploreTaskId, setExploreTaskId] = useState<MultiAgentTaskId>("sports_day");
  const [exploreRoles, setExploreRoles] = useState<AgentRoleKey[]>([
    "researcher",
    "planner",
    "reviewer",
  ]);
  const [exploreHandoff, setExploreHandoff] = useState(true);

  // Step 3 四页交互课件状态
  const [slideIdx, setSlideIdx] = useState(0);
  const [theorySplitView, setTheorySplitView] = useState<"solo" | "split">("split");
  const [theorySchemaView, setTheorySchemaView] = useState<"prose" | "json">("json");
  const [theoryRiskCase, setTheoryRiskCase] = useState<"weather" | "event" | "policy">("event");

  // Step 4 三大模块与双关挑战
  const [expMode, setExpMode] = useState<"game" | "lab" | "python">("game");
  const [challengeTab, setChallengeTab] = useState<"c1" | "c2">("c1");

  const [c1Roles, setC1Roles] = useState<AgentRoleKey[]>(["planner"]);
  const [c1Handoff, setC1Handoff] = useState(false);
  const [c1TeamMode, setC1TeamMode] = useState<CollaborationMode>("solo");

  const [c2Mode, setC2Mode] = useState<CollaborationMode>("debate_review");

  // Step 4B 实验室
  const [labTaskId, setLabTaskId] = useState<MultiAgentTaskId>("ai_policy");
  const [labCustomGoal, setLabCustomGoal] = useState("全年级秋季科技创新节策划与风控清单");
  const [labMode, setLabMode] = useState<CollaborationMode>("pipeline_3");
  const [labRoles, setLabRoles] = useState<AgentRoleKey[]>(["researcher", "planner", "reviewer"]);
  const [labHandoff, setLabHandoff] = useState(true);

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
    if (subTab === "game" || subTab === "lab" || subTab === "python") {
      setExpMode(subTab);
    }
    onChangeStepUrl?.(next);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  };

  const toggleRole = (list: AgentRoleKey[], role: AgentRoleKey): AgentRoleKey[] =>
    list.includes(role) ? list.filter((r) => r !== role) : [...list, role];

  const introSim = useMemo(
    () =>
      simulateMultiAgentRun({
        mode: introMode,
        taskId: "sports_day",
        activeRoles: ["researcher", "planner", "reviewer"],
        enableHandoffContract: true,
      }),
    [introMode],
  );

  const exploreSim = useMemo(
    () =>
      simulateMultiAgentRun({
        mode: exploreMode,
        taskId: exploreTaskId,
        activeRoles: exploreRoles,
        enableHandoffContract: exploreHandoff,
      }),
    [exploreMode, exploreTaskId, exploreRoles, exploreHandoff],
  );

  const c1Sim = useMemo(
    () =>
      simulateMultiAgentRun({
        mode: c1TeamMode,
        taskId: "sports_day",
        activeRoles: c1Roles,
        enableHandoffContract: c1Handoff,
      }),
    [c1TeamMode, c1Roles, c1Handoff],
  );

  const c2Sim = useMemo(
    () =>
      simulateMultiAgentRun({
        mode: c2Mode,
        taskId: "ai_policy",
        activeRoles: ["researcher", "planner", "reviewer"],
        enableHandoffContract: true,
      }),
    [c2Mode],
  );

  const c1LiveWin =
    c1TeamMode !== "solo" && c1Sim.overallScore >= 92 && c1Handoff && c1Roles.length === 3;
  const c2LiveWin = c2Sim.overallScore >= 90 && c2Sim.tokenCost <= 320;

  useEffect(() => {
    if (step !== "experiment") return;
    if (c1LiveWin && !state.challenge1Won) {
      setState((prev) => ({
        ...prev,
        challenge1Won: true,
        bestScoreSeen: Math.max(prev.bestScoreSeen ?? 0, c1Sim.overallScore),
      }));
      showMessage.success("闯关 1 通关！配齐三人角色并启用 JSON 交接契约，总分冲破 92 分");
    }
  }, [c1LiveWin, c1Sim.overallScore, state.challenge1Won, step]);

  useEffect(() => {
    if (step !== "experiment") return;
    if (c2LiveWin && !state.challenge2Won) {
      setState((prev) => ({ ...prev, challenge2Won: true }));
      showMessage.success("闯关 2 通关！三人标准流水线实现 94 分高质量与 310 Tokens 经济双赢");
    }
  }, [c2LiveWin, state.challenge2Won, step]);

  const labSim = useMemo(
    () =>
      simulateMultiAgentRun({
        mode: labMode,
        taskId: labTaskId,
        activeRoles: labRoles,
        enableHandoffContract: labHandoff,
        customGoal: labCustomGoal,
      }),
    [labMode, labTaskId, labRoles, labHandoff, labCustomGoal],
  );

  const handleRecordLabLog = () => {
    logSeqRef.current += 1;
    const roleDesc = labMode === "solo" ? "单模型" : `${labSim.activeRoles.length}角色`;
    const contractDesc = labMode === "solo" ? "无交接" : labHandoff ? "JSON契约" : "无契约";
    const entry: MultiAgentLabLog = {
      id: `log-${Date.now()}-${logSeqRef.current}`,
      summary: `${labMode === "solo" ? "单人" : labMode === "pipeline_3" ? "三人流水线" : "正反辩论"} · ${roleDesc} · ${contractDesc} -> ${labSim.overallScore}分`,
      overallScore: labSim.overallScore,
      tokenCost: labSim.tokenCost,
    };
    setState((prev) => ({
      ...prev,
      labLogs: [entry, ...prev.labLogs].slice(0, 8),
      bestScoreSeen: Math.max(prev.bestScoreSeen ?? 0, labSim.overallScore),
    }));
    showMessage.success("已记录本轮多智能体团队协同测试台账");
  };

  const labCompareItems: LabCompareItem[] = useMemo(
    () =>
      state.labLogs.map((log) => {
        const roleMatch = /(\d+)角色/.exec(log.summary);
        const roleCount = log.summary.includes("单模型") ? 1 : roleMatch ? Number(roleMatch[1]) : 0;
        const efficiency = log.tokenCost > 0 ? (log.overallScore / log.tokenCost) * 100 : 0;
        return {
          id: log.id,
          label: log.summary.split(" -> ")[0] || log.summary,
          metrics: [
            { label: "综合评分", value: log.overallScore, unit: " 分", decimals: 0, higherBetter: true },
            { label: "Token 开销", value: log.tokenCost, unit: "t", decimals: 0, higherBetter: false },
            { label: "在岗角色", value: roleCount, unit: " 人", decimals: 0 },
            { label: "每百t产出", value: efficiency, unit: " 分", decimals: 1, higherBetter: true },
          ],
        };
      }),
    [state.labLogs],
  );

  const handleResetLesson = () => {
    setState(DEFAULT_STATE);
    localStorage.removeItem(STORAGE_KEY);
    setIntroMode("solo");
    setExploreMode("pipeline_3");
    setExploreTaskId("sports_day");
    setExploreRoles(["researcher", "planner", "reviewer"]);
    setExploreHandoff(true);
    setSlideIdx(0);
    setTheorySplitView("split");
    setTheorySchemaView("json");
    setTheoryRiskCase("event");
    setExpMode("game");
    setChallengeTab("c1");
    setC1Roles(["planner"]);
    setC1Handoff(false);
    setC1TeamMode("solo");
    setC2Mode("debate_review");
    setLabTaskId("ai_policy");
    setLabCustomGoal("全年级秋季科技创新节策划与风控清单");
    setLabMode("pipeline_3");
    setLabRoles(["researcher", "planner", "reviewer"]);
    setLabHandoff(true);
    setPythonResetNonce((n) => n + 1);
    goStep("intro");
    showMessage.success("已重置第 7 课《多智能体协作》全部进度与代码编辑器");
  };

  const pythonLevels: PythonChallengeLevel[] = useMemo(
    () => [
      {
        level: 1,
        title: "编写分工路由器 assign_role_tasks",
        goal: "根据子任务字符串中的关键词分发角色：含「查」或「天气」分配给 'researcher'，含「审」分配给 'reviewer'，其余分配给 'planner'。",
        targetHint:
          "思路①：命中查询或天气类关键词时返回负责事实采集的角色代号；思路②：命中审核类关键词时返回负责质量把关的角色代号。",
        blankCode: `def assign_role_tasks(subtask):
    # 提示：含"查"或"天气"交资料员 "researcher"，含"审"交审核官 "reviewer"，其余交 "planner"
    if "查" in subtask or "天气" in subtask:
        return ___
    if "审" in subtask:
        return ___
    return "planner"`,
        solutionCode: `def assign_role_tasks(subtask):
    # 提示：含"查"或"天气"交资料员 "researcher"，含"审"交审核官 "reviewer"，其余交 "planner"
    if "查" in subtask or "天气" in subtask:
        return "researcher"
    if "审" in subtask:
        return "reviewer"
    return "planner"`,
        buildHarness: (userCode) =>
          [
            "import json",
            userCode,
            "assert assign_role_tasks('查周六校园天气') == 'researcher'",
            "assert assign_role_tasks('关注明日天气预警') == 'researcher'",
            "assert assign_role_tasks('核查校医室排班名单') == 'researcher'",
            "assert assign_role_tasks('排定器材入场时间') == 'planner'",
            "assert assign_role_tasks('编排开幕式物资预算') == 'planner'",
            "assert assign_role_tasks('审核应急医疗点名单') == 'reviewer'",
            "assert assign_role_tasks('终审防雨疏散方案') == 'reviewer'",
            "print('__PASS_LEVEL__')",
            "print('PASS_LEVEL_1:', json.dumps({'role': assign_role_tasks('明日天气')}, ensure_ascii=False))",
          ].join("\n"),
      },
      {
        level: 2,
        title: "编写 JSON 交接契约校验器 validate_handoff_packet",
        goal: "核验上游交接字典 packet 是否同时包含 'facts'、'constraints'、'risks' 三个必填字段；全部齐全返回 True，否则返回 False。",
        targetHint:
          "思路①：用内置函数 all() 遍历必填字段列表 required，逐一检查每个键是否都在交接字典 packet 中。",
        blankCode: `def validate_handoff_packet(packet):
    # 提示：检查 required 列表中的全部必填字段是否都在 packet 中（防传话失真）
    required = ["facts", "constraints", "risks"]
    return ___`,
        solutionCode: `def validate_handoff_packet(packet):
    # 提示：检查 required 列表中的全部必填字段是否都在 packet 中（防传话失真）
    required = ["facts", "constraints", "risks"]
    return all(k in packet for k in required)`,
        buildHarness: (userCode) =>
          [
            "import json",
            userCode,
            "assert validate_handoff_packet({'facts': ['暴雨'], 'constraints': ['室内'], 'risks': ['滑倒']}) is True",
            "assert validate_handoff_packet({'facts': [], 'constraints': [], 'risks': [], 'extra': 1}) is True",
            "assert validate_handoff_packet({'facts': ['暴雨'], 'constraints': ['室内']}) is False",
            "assert validate_handoff_packet({'facts': ['暴雨'], 'risks': ['滑倒']}) is False",
            "assert validate_handoff_packet({'constraints': ['室内'], 'risks': ['滑倒']}) is False",
            "assert validate_handoff_packet({'a': 1, 'b': 2, 'c': 3}) is False",
            "assert validate_handoff_packet({}) is False",
            "print('__PASS_LEVEL__')",
            "print('PASS_LEVEL_2:', json.dumps({'valid': True}))",
          ].join("\n"),
      },
      {
        level: 3,
        title: "编写审稿官门控汇总器 run_debate_vote",
        goal: "接收审核官检查结果 has_blocker（是否有致命漏洞）与质量分 score：若存在致命漏洞或 score < 85 则打回返工 'revise'，否则返回 'approved'。",
        targetHint:
          "思路①：若审核官发现致命漏洞或质量未达标，返回要求打回返工的状态词；思路②：全部达标时返回准予签发的状态词。",
        blankCode: `def run_debate_vote(has_blocker, score):
    # 提示：只要审核官发现 has_blocker 或 score < 85，返回 "revise"，否则返回 "approved"
    if has_blocker or score < 85:
        return ___
    return ___`,
        solutionCode: `def run_debate_vote(has_blocker, score):
    # 提示：只要审核官发现 has_blocker 或 score < 85，返回 "revise"，否则返回 "approved"
    if has_blocker or score < 85:
        return "revise"
    return "approved"`,
        buildHarness: (userCode) =>
          [
            "import json",
            userCode,
            "assert run_debate_vote(True, 95) == 'revise'",
            "assert run_debate_vote(True, 85) == 'revise'",
            "assert run_debate_vote(False, 70) == 'revise'",
            "assert run_debate_vote(False, 84) == 'revise'",
            "assert run_debate_vote(False, 85) == 'approved'",
            "assert run_debate_vote(False, 92) == 'approved'",
            "print('__PASS_LEVEL__')",
            "print('PASS_LEVEL_3:', json.dumps({'final': run_debate_vote(False, 85)}))",
          ].join("\n"),
      },
    ],
    [],
  );

  const sandboxPayloadJson = useMemo(
    () =>
      JSON.stringify({
        goal: labCustomGoal.trim() || "校园多智能体协同策划",
        mode: labMode,
        roles: labSim.activeRoles,
        handoffContract: labHandoff,
        score: labSim.overallScore,
        tokens: labSim.tokenCost,
      }),
    [labCustomGoal, labHandoff, labMode, labSim.activeRoles, labSim.overallScore, labSim.tokenCost],
  );

  const sandboxTemplates: PythonSandboxTemplate[] = useMemo(
    () => [
      {
        id: "sync-team",
        label: "带入当前实验室小队配置跑 JSON 接力流水线",
        code: [
          "# 已通过 json.loads 安全注入当前实验室 TEAM 配置",
          "packet = {'goal': TEAM['goal'], 'roles': TEAM['roles'], 'contract': TEAM['handoffContract']}",
          "print('协作模式:', TEAM['mode'], '| 综合评分:', TEAM['score'], '| 开销:', TEAM['tokens'], 'Tokens')",
          "print('标准化交接卡:', json.dumps(packet, ensure_ascii=False))",
        ].join("\n"),
      },
      {
        id: "handoff-loss",
        label: "对比「散文乱传话」vs「JSON 契约交接」字段保留率",
        code: [
          "required = ['deadline', 'budget', 'backup_room']",
          "loose_msg = '大概下周弄一下吧，尽量便宜点'",
          "json_packet = {'deadline': '周五14:00', 'budget': '500元', 'backup_room': 'B203'}",
          "print('散文含规范字段数:', sum(1 for k in required if k in loose_msg))",
          "print('JSON交接完整率:', f\"{sum(1 for k in required if k in json_packet)}/{len(required)}\")",
        ].join("\n"),
      },
      {
        id: "debate-budget-gate",
        label: "串联资料员→策划师→审核官 JSON 交接校验与预算门控模拟",
        code: [
          "required = ['facts', 'constraints', 'risks']",
          "handoff = {'facts': ['周六阵雨'], 'constraints': ['预算<=500元'], 'risks': ['器材搬运拥堵']} if TEAM['handoffContract'] else {'facts': ['周六阵雨']}",
          "missing = [k for k in required if k not in handoff]",
          "decision = 'revise' if (missing or TEAM['score'] < 85 or len(TEAM['roles']) < 3) else 'approved'",
          "print('交接缺失字段:', missing or '无(3/3齐全)', '-> 审核官门控:', decision)",
          "for arch, tok, sc in [('pipeline_3', 310, 94), ('debate_review', 420, 96)]:",
          "    gate = '预算达标✓' if tok <= 320 and sc >= 90 else '超出320t预算线✕'",
          "    print(f'{arch:14s} | {sc}分 | {tok} Tokens -> {gate}')",
        ].join("\n"),
      },
    ],
    [],
  );

  const quizDoneCount = MULTI_AGENT_QUIZ_QUESTIONS.filter(
    (q) => state.quizAnswers[q.id] === q.answer,
  ).length;

  const reportCards: ReportMetricCard[] = [
    {
      label: "① 单人与小队对照",
      value: state.introCompareSeen ? "已对比 ✓" : "待体验",
      sub: "见识单人 64 分漏检 vs 三人接力 94 分",
      highlight: state.introCompareSeen,
      jumpStep: "intro",
      jumpLabel: !state.introCompareSeen ? "去对比" : undefined,
    },
    {
      label: "② 团队与省流双关",
      value:
        state.challenge1Won && state.challenge2Won
          ? "双关通关"
          : state.challenge1Won || state.challenge2Won
            ? "通关 1/2"
            : "待完成",
      sub: `组队≥92：${state.challenge1Won ? "已过" : "待练"} · 控费≤320t：${state.challenge2Won ? "已过" : "待练"}`,
      highlight: state.challenge1Won && state.challenge2Won,
      jumpStep: "experiment",
      jumpSubTab: "game",
      jumpLabel: !(state.challenge1Won && state.challenge2Won) ? "去闯关" : undefined,
    },
    {
      label: "③ 多角色实验台账",
      value: `${state.labLogs.length} 条记录`,
      sub:
        state.bestScoreSeen !== undefined
          ? `最高团队方案分：${state.bestScoreSeen} 分`
          : "在实验室保存方案对比数据",
      highlight: state.labLogs.length > 0,
      jumpStep: "experiment",
      jumpSubTab: "lab",
      jumpLabel: state.labLogs.length === 0 ? "去实验" : undefined,
    },
    {
      label: "④ Python 路由编程",
      value: `${state.passedPythonLevels.length} / 3 关`,
      sub: "角色分发 · 契约校验 · 审稿门控",
      highlight: state.passedPythonLevels.length === 3,
      jumpStep: "experiment",
      jumpSubTab: "python",
      jumpLabel: state.passedPythonLevels.length < 3 ? "去编程" : undefined,
    },
  ];

  const worksheet = buildAgentsLessonWorksheet("multi-agent", {
    draft: state.reportDraft,
    cards: reportCards,
    passedPythonLevels: state.passedPythonLevels,
    quizCorrect: quizDoneCount,
    quizTotal: MULTI_AGENT_QUIZ_QUESTIONS.length,
    quizAnswered: Object.keys(state.quizAnswers).length,
    extraRecords: [
      {
        label: "探究配置",
        value: `${exploreMode} · 角色 ${exploreSim.activeRoles.length} · 契约=${exploreHandoff ? "开" : "关"} -> ${exploreSim.overallScore}分`,
      },
      ...state.labLogs.map((l) => ({ label: l.summary, value: `${l.tokenCost} tokens` })),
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
              L7 多智能体 · 通关 {(state.challenge1Won ? 1 : 0) + (state.challenge2Won ? 1 : 0)}/2 · 测验{" "}
              {quizDoneCount}/5
            </span>
          </span>
        }
      />

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
        {/* 01 情境导入 */}
        {step === "intro" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-1.5 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                01 · 情境导入（约 5 分钟 · 一个人硬扛 vs 三人分工小队）
              </span>
              <h1
                className={cn(
                  "m-0 font-semibold text-[var(--ws-color-text)]",
                  projectorMode ? "text-3xl" : "text-2xl",
                )}
              >
                第 7 课《一个人忙不过来？组校园三人小分队（Multi-Agent）》
              </h1>
            </header>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-semibold text-[var(--ws-color-text)]">
                  先切换执行架构，看右侧泳道分工与漏检变化：
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIntroMode("solo");
                    setState((p) => ({ ...p, introCompareSeen: true }));
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors",
                    introMode === "solo"
                      ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] font-medium text-[var(--ws-color-text)] hover:bg-[var(--ws-color-surface)]",
                  )}
                >
                  单人通才包办（64 分 · 遗漏风险点）
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIntroMode("pipeline_3");
                    setState((p) => ({ ...p, introCompareSeen: true }));
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors",
                    introMode === "pipeline_3"
                      ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] font-medium text-[var(--ws-color-text)] hover:bg-[var(--ws-color-surface)]",
                  )}
                >
                  <Users className="h-3.5 w-3.5" />
                  三人接力小分队（94 分 · 各司其职）
                </button>
              </div>
              <ConceptTipPopover
                label="术语速查"
                title="多智能体协作核心概念"
                align="right"
              >
                <p className="m-0">
                  <strong>角色解耦</strong>：把复杂任务拆给「资料员（查事实）→ 策划师（排流程）→ 审核官（挑红线）」，避免单模型注意力被稀释。
                </p>
                <p className="m-0 text-[var(--ws-color-text-secondary)]">
                  <strong>JSON 交接契约</strong>：用固定字段在角色之间传递事实，杜绝「传话筒失真」。
                </p>
              </ConceptTipPopover>
            </div>

            <div className="grid gap-5 lg:grid-cols-12">
              <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[var(--ws-color-text)]">
                  <span>{introSim.verdictTitle}</span>
                  <span className="rounded bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-mono">
                    <MathFormula tex={`T=${introSim.tokenCost}\\text{t},\\; t=${introSim.latencySec}\\text{s}`} />
                  </span>
                </div>
                <p className="m-0 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-bg)] p-3 text-sm leading-relaxed text-[var(--ws-color-text)]">
                  {introSim.finalOutput}
                </p>
                <div className="space-y-2">
                  {introSim.steps.map((st, idx) => (
                    <div
                      key={`${st.roleKey}-${idx}`}
                      className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5"
                    >
                      <div className="font-semibold text-[var(--ws-color-primary)]">{st.roleTitle}</div>
                      <div className="mt-0.5 text-[var(--ws-color-text-secondary)]">{st.outputSummary}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 lg:col-span-7">
                <MultiAgentSwimlaneSvg sim={introSim} />
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="button" onClick={() => goStep("explore")} className="gap-1.5">
                进入 02 小组探究：三人角色 × JSON 交接 × 辩论成本权衡
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {/* 02 小组探究 */}
        {step === "explore" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-1.5 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                02 · 小组探究（约 7 分钟 · 分工泳道与结构化契约台）
              </span>
              <h2
                className={cn(
                  "m-0 font-semibold text-[var(--ws-color-text)]",
                  projectorMode ? "text-2xl" : "text-xl",
                )}
              >
                调节协作模式、队员出勤与 JSON 契约，观察评分、失真与 Token 成本变化
              </h2>
            </header>

            <div className="grid gap-6 lg:grid-cols-12 text-xs">
              <aside className="space-y-4 lg:col-span-5">
                <div className="space-y-2.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <div className="font-semibold text-[var(--ws-color-text)]">1. 切换协作模式</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: "solo" as const, label: "单人包办" },
                      { id: "pipeline_3" as const, label: "三人流水线" },
                      { id: "debate_review" as const, label: "正反辩论版" },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setExploreMode(m.id)}
                        className={cn(
                          "rounded-md border px-2 py-2 font-medium",
                          exploreMode === m.id
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <div className="space-y-1 pt-1">
                    {MULTI_AGENT_TASKS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setExploreTaskId(t.id)}
                        className={cn(
                          "w-full rounded border px-2.5 py-1.5 text-left",
                          exploreTaskId === t.id
                            ? "border-[var(--ws-color-indigo)] bg-[var(--ws-color-indigo-soft)] font-semibold text-[var(--ws-color-indigo)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        {t.title}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[var(--ws-color-text)]">
                    <span>2. 队员出勤与结构化交接开关</span>
                    {exploreMode === "solo" ? (
                      <span className="rounded bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-normal text-[var(--ws-color-text-secondary)]">
                        单人模式下不启用分工
                      </span>
                    ) : (
                      <ConceptTipPopover
                        label="传话筒失真？"
                        title="为什么要签 JSON 交接契约？"
                        variant="tip"
                        align="right"
                      >
                        <p className="m-0">
                          若上游角色交出松散散文，下游极易漏看气象、预算或医护人数，系统将触发{" "}
                          <MathFormula tex="-12" /> 分契约惩罚；启用 JSON 交接包则字段零丢失。
                        </p>
                      </ConceptTipPopover>
                    )}
                  </div>
                  <div className={cn("space-y-1.5", exploreMode === "solo" && "opacity-50")}>
                    {MULTI_AGENT_ROLES.map((r) => {
                      const on = exploreRoles.includes(r.key);
                      return (
                        <button
                          key={r.key}
                          type="button"
                          disabled={exploreMode === "solo"}
                          onClick={() => setExploreRoles((prev) => toggleRole(prev, r.key))}
                          className={cn(
                            "flex w-full justify-between rounded border px-3 py-1.5 font-medium",
                            exploreMode === "solo" && "cursor-not-allowed",
                            on
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                          )}
                        >
                          <span>{r.title}</span>
                          <span>{on ? "已上岗 ✓" : "缺席"}</span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    disabled={exploreMode === "solo"}
                    onClick={() => setExploreHandoff((v) => !v)}
                    className={cn(
                      "w-full rounded border px-3 py-2 font-medium",
                      exploreMode === "solo" && "cursor-not-allowed opacity-50",
                      exploreHandoff
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-text)]",
                    )}
                  >
                    标准化 JSON 交接契约：{exploreHandoff ? "已开启 ✓" : "已关闭（易传话失真）"}
                  </button>
                  <textarea
                    rows={2}
                    value={state.exploreNote}
                    onChange={(e) => setState((prev) => ({ ...prev, exploreNote: e.target.value }))}
                    placeholder="记下：关掉 JSON 契约或拿掉审核官后总分跌到了几分？"
                    aria-label="小组探究记录"
                    className="w-full rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2 text-xs text-[var(--ws-color-text)]"
                  />
                </div>
              </aside>

              <div className="space-y-4 lg:col-span-7">
                <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <MultiAgentSwimlaneSvg sim={exploreSim} />
                </div>
                <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <TeamCostQualitySvg
                    currentScore={exploreSim.overallScore}
                    currentTokens={exploreSim.tokenCost}
                    mode={exploreMode}
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-between">
              <Button type="button" variant="outline" onClick={() => goStep("intro")} className="gap-1.5">
                <ArrowLeft className="h-4 w-4" />
                返回导入对比
              </Button>
              <Button type="button" onClick={() => goStep("theory")} className="gap-1.5">
                进入 03 理论讲解：分工原则与正反辩论陷阱
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {/* 03 理论讲解（升级为 4 页交互课件） */}
        {step === "theory" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                03 · 理论讲解（约 8 分钟 · 多智能体协同架构与拒绝过度编排）
              </span>
              <h2
                className={cn(
                  "m-0 font-semibold text-[var(--ws-color-text)]",
                  projectorMode ? "text-3xl" : "text-2xl",
                )}
              >
                职责拆分、JSON 交接契约与多智能体架构成本选型
              </h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { id: 0, num: "01", title: "单人瓶颈 vs 职责拆分" },
                  { id: 1, num: "02", title: "用 JSON 堵住传话失真" },
                  { id: 2, num: "03", title: "流水线 vs 正反辩论树" },
                  { id: 3, num: "04", title: "拒绝过度编排选型表" },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSlideIdx(s.id)}
                    className={cn(
                      "flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors",
                      slideIdx === s.id
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-surface-2)]",
                    )}
                  >
                    <span className="font-mono font-bold">{s.num}</span>
                    <span>{s.title}</span>
                  </button>
                ))}
              </div>
            </header>

            {slideIdx === 0 && (
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-[var(--ws-color-text)]">
                    单一职责原则（Single Responsibility）：点击对比系统提示词注意力分布
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ConceptTipPopover
                      label="为什么单人易漏检？"
                      title="注意力稀释与自我宽容"
                      variant="tip"
                      align="right"
                    >
                      <p className="m-0">
                        把「查事实 + 排预算 + 审红线」全塞进一条长指令时，模型会把重心放在写热闹正文上，容易漏掉暴雨备案，也很难对刚写完的草稿下狠手挑刺。
                      </p>
                    </ConceptTipPopover>
                    <button
                      type="button"
                      onClick={() => setTheorySplitView("solo")}
                      className={cn(
                        "rounded-md border px-3 py-1.5 font-medium",
                        theorySplitView === "solo"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                      )}
                    >
                      单人塞满长指令（64分）
                    </button>
                    <button
                      type="button"
                      onClick={() => setTheorySplitView("split")}
                      className={cn(
                        "rounded-md border px-3 py-1.5 font-medium",
                        theorySplitView === "split"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                      )}
                    >
                      三人角色解耦（94分）
                    </button>
                  </div>
                </div>
                {theorySplitView === "solo" ? (
                  <div className="rounded-lg border border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] p-4 space-y-1.5">
                    <div className="font-semibold text-[var(--ws-color-error)]">
                      痛点：大杂烩 Prompt 引发「顾头不顾尾」与自我宽容
                    </div>
                    <p className="m-0 leading-relaxed text-[var(--ws-color-text)]">
                      事实检索、排期预算与安全自检挤在同一次生成里，正文热闹却漏掉暴雨备选馆与校医排班。
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-3 md:grid-cols-3">
                    <div className="rounded-lg border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] p-3.5 space-y-1">
                      <div className="font-semibold text-[var(--ws-color-primary)]">1. 资料员 Researcher</div>
                      <p className="m-0 text-[var(--ws-color-text)]">只采集气象、场馆与校医基线事实，不编口号。</p>
                    </div>
                    <div className="rounded-lg border border-[var(--ws-color-indigo)] bg-[var(--ws-color-indigo-soft)] p-3.5 space-y-1">
                      <div className="font-semibold text-[var(--ws-color-indigo)]">2. 策划师 Planner</div>
                      <p className="m-0 text-[var(--ws-color-text)]">读事实包排定主备日程、预算与雨天切换流程。</p>
                    </div>
                    <div className="rounded-lg border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] p-3.5 space-y-1">
                      <div className="font-semibold text-[var(--ws-color-text)]">3. 审核官 Reviewer</div>
                      <p className="m-0 text-[var(--ws-color-text-secondary)]">独立对照校规红线挑刺，不合格直接退回重改。</p>
                    </div>
                  </div>
                )}
                <MathFormulaCard
                  label="团队综合评分与契约失真惩罚"
                  tex="S_{\text{team}} = \frac{S_{\text{acc}} + S_{\text{comp}}}{2} - 12 \cdot \mathbb{I}(\neg \text{Contract})"
                  plainExplain="小队总分是准确性与完整性的均值；如果未启用 JSON 交接契约，松散传话会导致关键约束遗失并直接扣 12 分。"
                  legend={[
                    { tex: "S_{\\text{team}}", meaning: "多智能体小队最终综合评分（满分 100）" },
                    { tex: "S_{\\text{acc}},\\; S_{\\text{comp}}", meaning: "基础准确分与完整分（配齐 3 角色最高可达 97 / 95）" },
                    { tex: "\\mathbb{I}(\\neg \\text{Contract})", meaning: "指示函数：关闭 JSON 契约时取 1（扣 12 分），开启取 0" },
                  ]}
                />
              </div>
            )}

            {slideIdx === 1 && (
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-[var(--ws-color-text)]">
                    消除「传话筒失真」：切换查看上下游交接报文格式差异
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setTheorySchemaView("prose")}
                      className={cn(
                        "rounded-md border px-3 py-1.5 font-medium",
                        theorySchemaView === "prose"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                      )}
                    >
                      散文聊天交接（丢字段）
                    </button>
                    <button
                      type="button"
                      onClick={() => setTheorySchemaView("json")}
                      className={cn(
                        "rounded-md border px-3 py-1.5 font-medium",
                        theorySchemaView === "json"
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                      )}
                    >
                      JSON Schema 契约（零失真）
                    </button>
                  </div>
                </div>
                {theorySchemaView === "prose" ? (
                  <div className="rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] p-4 space-y-1.5">
                    <div className="font-mono font-semibold text-[var(--ws-color-text)]">
                      资料员散文：「周六好像下午有阵雨，B馆应该空着，医务室最好留人值班……」
                    </div>
                    <p className="m-0 text-[var(--ws-color-text-secondary)]">
                      缺明确键名，策划师极易漏读医护人数与备选馆编号，总分直降 <MathFormula tex="12" /> 分。
                    </p>
                  </div>
                ) : (
                  <div className="rounded-lg border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] p-4 space-y-2">
                    <pre className="m-0 overflow-x-auto rounded bg-[var(--ws-color-code-bg)] p-3 font-mono text-[var(--ws-color-code-text)]">
{`{
  "facts": ["周六14:00阵雨预警", "室内B馆空闲"],
  "constraints": ["总预算<=500元", "至少2名校医驻场"],
  "risks": ["跨年级搬运器材通道拥堵"]
}`}
                    </pre>
                    <p className="m-0 text-[var(--ws-color-text)]">
                      下游按键名精确消费，缺字段立即由校验器拦截重来，实现上下游零歧义！
                    </p>
                  </div>
                )}
                <MathFormulaCard
                  label="JSON 交接契约完备性判定"
                  tex="\text{Valid}(P) \iff \{\text{facts},\, \text{constraints},\, \text{risks}\} \subseteq \text{keys}(P)"
                  plainExplain="只有当交接数据包同时包含事实、约束、风险三个必填键时，才允许流转给下一位角色。"
                  legend={[
                    { tex: "P", meaning: "上游智能体输出的 JSON 交接包（Packet）" },
                    { tex: "\\text{keys}(P)", meaning: "交接包中实际存在的字段键名集合" },
                  ]}
                />
              </div>
            )}

            {slideIdx === 2 && (
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                <div className="text-sm font-semibold text-[var(--ws-color-text)]">
                  顺序流水线（Sequential） vs 正反辩论（Debate）：点击校园真实任务看推荐选型
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {[
                    { id: "weather" as const, label: "任务 A：一句话查询今日气温穿衣提醒" },
                    { id: "event" as const, label: "任务 B：筹备年级趣味运动会完整排期" },
                    { id: "policy" as const, label: "任务 C：制定全校考试违纪申诉红线公约" },
                  ].map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setTheoryRiskCase(c.id)}
                      className={cn(
                        "rounded-lg border p-3 text-left font-medium",
                        theoryRiskCase === c.id
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                      )}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
                <MathFormulaCard
                  label="多角色 Token 预算与辩论审核门控"
                  tex="T_{\text{total}} = \sum_{r \in R} T_r \le 320, \qquad \text{Approved} \iff (\neg \text{Blocker}) \land (S \ge 85)"
                  plainExplain="总开销等于所有在岗角色 Token 之和；审核官发现致命漏洞或得分低于 85 分就会打回返工。"
                  legend={[
                    { tex: "T_r", meaning: "单个角色消耗（资料员 105t · 策划师 115t · 审核官 90t / 辩论 200t）" },
                    { tex: "T_{\\text{total}} \\le 320", meaning: "日常活动策划的经济预算红线（流水线 310t 达标，辩论 420t 超支）" },
                    { tex: "\\text{Blocker}", meaning: "审核官标记的致命冲突或安全红线漏项" },
                  ]}
                />
                <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4 leading-relaxed text-[var(--ws-color-text)]">
                  {theoryRiskCase === "weather" && (
                    <span>
                      <strong>推荐：单智能体直出（<MathFormula tex="140\text{t}" />）</strong> —— 简单查天气无需三人开会，避免过度编排。
                    </span>
                  )}
                  {theoryRiskCase === "event" && (
                    <span>
                      <strong>推荐：三人流水线 + JSON 契约（<MathFormula tex="310\text{t} \le 320\text{t}" /> · 94 分）</strong> —— 兼顾质量与预算，性价比最高。
                    </span>
                  )}
                  {theoryRiskCase === "policy" && (
                    <span>
                      <strong>推荐：正反辩论复核（<MathFormula tex="420\text{t}" /> · 96 分）</strong> —— 涉及校规红线，多花约 <MathFormula tex="35\%" /> 算力彻底堵死极端漏洞。
                    </span>
                  )}
                </div>
              </div>
            )}

            {slideIdx === 3 && (
              <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs space-y-4">
                <div className="text-sm font-semibold text-[var(--ws-color-text)]">
                  工程选型速查表：拒绝「杀鸡用牛刀」
                </div>
                <MathFormulaCard
                  label="每百 Token 质量产出比（性价比指标）"
                  tex="E = \frac{S_{\text{team}}}{T_{\text{total}}} \times 100 \quad \bigl(E_{\text{pipe}} \approx 30.3 > E_{\text{debate}} \approx 22.9\bigr)"
                  plainExplain="同等 100 Token 预算下，三人流水线比正反辩论产出更高分数；辩论只用于高风险制度与安全审查。"
                  legend={[
                    { tex: "E", meaning: "每消耗 100 Tokens 换得的方案分" },
                    { tex: "E_{\\text{pipe}},\\; E_{\\text{debate}}", meaning: "三人流水线（94/310）与正反辩论（96/420）的效率对照" },
                  ]}
                />
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3.5 space-y-1.5">
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      单智能体 Solo（<MathFormula tex="1\times" /> 成本）
                    </div>
                    <div className="text-[var(--ws-color-text-secondary)]">140t · 3.1s · 长任务 64 分</div>
                    <p className="m-0 text-[var(--ws-color-text-secondary)]">适合：短文本润色、单工具快问快答。</p>
                  </div>
                  <div className="rounded-lg border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] p-3.5 space-y-1.5">
                    <div className="font-semibold text-[var(--ws-color-primary)]">
                      三人流水线 Pipeline（<MathFormula tex="2.2\times" /> 成本）
                    </div>
                    <div className="text-[var(--ws-color-text)]">310t · 6.3s · 94 分（黄金平衡）</div>
                    <p className="m-0 text-[var(--ws-color-text)]">适合：多约束活动策划、数据报告。</p>
                  </div>
                  <div className="rounded-lg border border-[var(--ws-color-indigo)] bg-[var(--ws-color-indigo-soft)] p-3.5 space-y-1.5">
                    <div className="font-semibold text-[var(--ws-color-indigo)]">
                      正反辩论 Debate（<MathFormula tex="3\times" /> 成本）
                    </div>
                    <div className="text-[var(--ws-color-text)]">420t · 8.4s · 96 分（严苛兜底）</div>
                    <p className="m-0 text-[var(--ws-color-text)]">适合：校规制度、安全疏散与高风险评审。</p>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => (slideIdx > 0 ? setSlideIdx(slideIdx - 1) : goStep("explore"))}
                className="gap-1.5"
              >
                <ArrowLeft className="h-4 w-4" />
                {slideIdx > 0 ? "上一页原理" : "返回探究工作台"}
              </Button>
              <Button
                type="button"
                onClick={() => (slideIdx < 3 ? setSlideIdx(slideIdx + 1) : goStep("experiment"))}
                className="gap-1.5"
              >
                {slideIdx < 3 ? "下一页原理" : "进入 04 试验探究：双关编排挑战与 Python 角色协作"}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {/* 04 试验探究 */}
        {step === "experiment" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                04 · 试验探究（约 15 分钟 · 组队契约通关 + 多角色协同实验室 + 真 Python 代码接管）
              </span>
              <div className="grid gap-3 md:grid-cols-3">
                {[
                  {
                    id: "game" as const,
                    icon: Gamepad2,
                    label: "A. 双关协同编排闯关",
                    sub: "补齐团队冲击 92+ 分与性价比控费",
                  },
                  {
                    id: "lab" as const,
                    icon: FlaskConical,
                    label: "B. 自定义校园小分队实验室",
                    sub: "拟定任务派兵布阵 + 双引擎对照",
                  },
                  {
                    id: "python" as const,
                    icon: Code2,
                    label: "C. 真 Python 代码接管",
                    sub: "3 关路由/契约校验/裁决 + 浏览器 Python",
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
                            ? "bg-[var(--ws-color-primary)] text-[var(--ws-color-surface)]"
                            : "bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-[var(--ws-color-text)]">
                          {m.label}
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
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text)]",
                    )}
                  >
                    关卡 1：配齐三人小队与 JSON 契约突破 92 分 {state.challenge1Won && "✓"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setChallengeTab("c2")}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-xs font-medium",
                      challengeTab === "c2"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text)]",
                    )}
                  >
                    关卡 2：性价比调优（质量 ≥ 90 且 Token ≤ 320） {state.challenge2Won && "✓"}
                  </button>
                </div>

                {challengeTab === "c1" ? (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12 text-xs">
                    <div className="space-y-3 lg:col-span-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="font-semibold text-[var(--ws-color-text)]">
                          目标：重编架构、补齐 3 角色并开启 JSON 契约，突破 <strong>92 分</strong>
                        </div>
                        <ConceptTipPopover
                          label="组队提示"
                          title="怎样冲破 92 分？"
                          variant="tip"
                          align="right"
                        >
                          <p className="m-0">
                            按顺序操作：① 切到「多智能体流水线」→ ② 招募齐资料员、策划师、审核官 3 人 → ③ 打开「标准化 JSON 交接契约」消去 -12 分失真惩罚。
                          </p>
                        </ConceptTipPopover>
                      </div>
                      <div className="flex items-center gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-1.5 text-[var(--ws-color-text-secondary)]">
                        <span>通关条件：</span>
                        <MathFormula tex="S \ge 92 \;\land\; |R| = 3 \;\land\; \text{Contract}" />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setC1TeamMode((m) => (m === "solo" ? "pipeline_3" : "solo"))
                        }
                        className={cn(
                          "w-full rounded border px-3 py-2 font-medium",
                          c1TeamMode !== "solo"
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        团队架构：{c1TeamMode === "solo" ? "当前单人硬扛（点击切换多智能体流水线）" : "多智能体三人流水线 ✓"}
                      </button>
                      <div className={cn("space-y-1", c1TeamMode === "solo" && "opacity-50")}>
                        {MULTI_AGENT_ROLES.map((r) => {
                          const on = c1Roles.includes(r.key);
                          return (
                            <button
                              key={r.key}
                              type="button"
                              disabled={c1TeamMode === "solo"}
                              onClick={() => setC1Roles((prev) => toggleRole(prev, r.key))}
                              className={cn(
                                "flex w-full justify-between rounded border px-3 py-1.5 font-medium",
                                c1TeamMode === "solo" && "cursor-not-allowed",
                                on
                                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                              )}
                            >
                              <span>{r.title}</span>
                              <span>{on ? "已入队 ✓" : "待招募"}</span>
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        disabled={c1TeamMode === "solo"}
                        onClick={() => setC1Handoff((v) => !v)}
                        className={cn(
                          "w-full rounded border px-3 py-2 font-medium",
                          c1TeamMode === "solo" && "cursor-not-allowed opacity-50",
                          c1Handoff
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                        )}
                      >
                        标准化 JSON 交接契约：{c1Handoff ? "已开启 ✓" : "点击开启防传话失真"}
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
                          ? `闯关 1 已达成！三人协同 + JSON 契约拿到 ${c1Sim.overallScore} 分。`
                          : `当前 ${c1Sim.overallScore} 分（${c1TeamMode === "solo" ? "单人" : `在岗 ${c1Roles.length}/3 人`} · 契约${c1Handoff ? "开" : "关"}），距 92 分差 ${Math.max(0, 92 - c1Sim.overallScore)} 分。`}
                      </div>
                    </div>
                    <div className="lg:col-span-7">
                      <MultiAgentSwimlaneSvg sim={c1Sim} />
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12 text-xs">
                    <div className="space-y-3 lg:col-span-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="font-semibold text-[var(--ws-color-text)]">
                          目标：切换最经济的协同架构，兼顾高质量与预算红线
                        </div>
                        <ConceptTipPopover
                          label="选型提示"
                          title="怎么避开过度编排？"
                          variant="tip"
                          align="right"
                        >
                          <p className="m-0">
                            辩论模式虽然 96 分但耗 420t 超支；单人虽省流但仅 64 分。选择满足{" "}
                            <MathFormula tex="S \ge 90 \land T \le 320" /> 的黄金折中档！
                          </p>
                        </ConceptTipPopover>
                      </div>
                      <div className="flex items-center gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-1.5 text-[var(--ws-color-text-secondary)]">
                        <span>约束不等式：</span>
                        <MathFormula tex="S \ge 90 \;\land\; T_{\text{total}} \le 320" />
                      </div>
                      <div className="space-y-1.5">
                        {[
                          { id: "solo" as const, label: "单人包办（140 Tokens · 仅 64 分）" },
                          { id: "pipeline_3" as const, label: "三人顺序流水线（310 Tokens · 94 分）" },
                          { id: "debate_review" as const, label: "正反辩论复核（420 Tokens · 96 分）" },
                        ].map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setC2Mode(m.id)}
                            className={cn(
                              "w-full rounded border px-3 py-2 text-left font-medium",
                              c2Mode === m.id
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                            )}
                          >
                            {m.label}
                          </button>
                        ))}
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
                          ? `闯关 2 已达成！三人流水线以 ${c2Sim.tokenCost}t 拿下 ${c2Sim.overallScore} 分，避开过度编排。`
                          : `当前 ${c2Sim.overallScore} 分 / ${c2Sim.tokenCost}t —— ${c2Sim.tokenCost > 320 ? `超出 320t 预算线 ${c2Sim.tokenCost - 320}t，请降级架构。` : `距 90 分差 ${90 - c2Sim.overallScore} 分，单人模式漏检过多。`}`}
                      </div>
                    </div>
                    <div className="lg:col-span-7">
                      <TeamCostQualitySvg
                        currentScore={c2Sim.overallScore}
                        currentTokens={c2Sim.tokenCost}
                        mode={c2Mode}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {expMode === "lab" && (
              <div className="space-y-4 text-xs">
                <div className="grid gap-6 lg:grid-cols-12">
                <aside className="space-y-4 lg:col-span-5">
                  <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <div className="font-semibold text-[var(--ws-color-text)]">1. 选择参考模板或自定义校内协作任务</div>
                    <select
                      aria-label="参考模板场景"
                      value={labTaskId}
                      onChange={(e) => {
                        const nextId = e.target.value as MultiAgentTaskId;
                        setLabTaskId(nextId);
                        const tpl = MULTI_AGENT_TASKS.find((t) => t.id === nextId);
                        if (tpl) {
                          setLabCustomGoal(tpl.title);
                        }
                      }}
                      className="h-8 w-full rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 text-xs text-[var(--ws-color-text)]"
                    >
                      {MULTI_AGENT_TASKS.map((t) => (
                        <option key={t.id} value={t.id}>
                          模板：{t.title}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={labCustomGoal}
                      onChange={(e) => setLabCustomGoal(e.target.value)}
                      placeholder="输入自定义主题（留空则使用上方预设模板名）"
                      aria-label="自定义协作项目主题"
                      className="h-8 w-full rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2.5 text-xs text-[var(--ws-color-text)]"
                    />
                    <div className="grid grid-cols-3 gap-1">
                      {[
                        { id: "solo" as const, label: "单人" },
                        { id: "pipeline_3" as const, label: "三人流水线" },
                        { id: "debate_review" as const, label: "辩论复核" },
                      ].map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setLabMode(m.id)}
                          className={cn(
                            "rounded border px-2 py-1.5 font-medium",
                            labMode === m.id
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                          )}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                    <div className={cn("flex flex-wrap gap-1.5", labMode === "solo" && "opacity-50")}>
                      {MULTI_AGENT_ROLES.map((r) => (
                        <button
                          key={r.key}
                          type="button"
                          disabled={labMode === "solo"}
                          onClick={() => setLabRoles((prev) => toggleRole(prev, r.key))}
                          className={cn(
                            "rounded border px-2.5 py-1 font-medium",
                            labMode === "solo" && "cursor-not-allowed",
                            labRoles.includes(r.key)
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
                          )}
                        >
                          {r.title.slice(0, 3)}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={labMode === "solo"}
                      onClick={() => setLabHandoff((v) => !v)}
                      className={cn(
                        "w-full rounded border px-3 py-1.5 font-medium transition-colors",
                        labMode === "solo" && "cursor-not-allowed opacity-50",
                        labHandoff
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-text)]",
                      )}
                    >
                      JSON 契约：{labHandoff ? "开启 ✓" : "关闭（散文易失真）"}
                    </button>
                    <Button type="button" size="sm" onClick={handleRecordLabLog} className="w-full gap-1.5">
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      记台账（当前 {labSim.overallScore} 分 / {labSim.tokenCost}t）
                    </Button>
                  </div>

                  <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      实验台账（{state.labLogs.length}）
                    </div>
                    {state.labLogs.length === 0 ? (
                      <p className="mt-1 m-0 text-[var(--ws-color-text-secondary)]">
                        点击「记台账」即可保存多角色实验评分。
                      </p>
                    ) : (
                      <ul className="mt-2 space-y-1 pl-4 text-[var(--ws-color-text-secondary)]">
                        {state.labLogs.map((log) => (
                          <li key={log.id}>{log.summary}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </aside>

                <div className="space-y-4 lg:col-span-7">
                  <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                    <MultiAgentSwimlaneSvg sim={labSim} />
                  </div>
                  <AgentDualEngineBar
                    lessonLabel="第 7 课 · 多智能体协作接力实测"
                    defaultPrompt={`请分三步模拟「资料员、策划师、审核官」协同完成「${labCustomGoal.trim() || "校园活动总方案"}」，每一步用简短 JSON 字段交接并给出最终审核签发结论。`}
                    offlineAnswer={labSim.finalOutput}
                  />
                </div>
                </div>

                <LabLogCompareStrip
                  items={labCompareItems}
                  title="协作架构 × 角色配置 × JSON 契约控制变量对照（任选两组看 Δ 变化）"
                  emptyHint="切换单人/流水线/辩论模式、增减队员或开关 JSON 契约后再点击「记台账」，即可自动计算评分、Token 与性价比的 Δ 差值。"
                />
              </div>
            )}

            {expMode === "python" && (
              <PythonArenaShell
                key={pythonResetNonce}
                helperName="agent_lab"
                levels={pythonLevels}
                sandboxTemplates={sandboxTemplates}
                sandboxHeaderInfo="已绑定 json.loads 安全注入多角色小队参数 TEAM"
                buildSandboxScript={(userCode) =>
                  [
                    "import json",
                    `TEAM = json.loads(${JSON.stringify(sandboxPayloadJson)})`,
                    userCode,
                  ].join("\n")
                }
                runChallengeLabel="运行并评测我的多角色代码"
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
            lessonTitle="《一个人忙不过来？组校园三人小分队（多智能体协作）》"
            cards={reportCards}
            sectionLabels={[
              "角色分工：资料员、策划师、审核官拆分后如何降低单智能体漏检概率？",
              "交接规范：团队间为什么不能只靠松散闲聊接龙而需要 JSON 结构化交接契约？",
              "选型权衡：单人、三人流水线与正反辩论各自适用什么场景与成本预算？",
            ]}
            sectionPlaceholders={[
              "对比一人通才包办 64 分与三人各司其职 94 分的差异...",
              "写出 JSON 交接包防止传话失真与字段缺失的体会...",
              "记录既保质量≥90又不超预算的架构决策结论...",
            ]}
            draft={state.reportDraft}
            onChangeDraft={(next) => setState((prev) => ({ ...prev, reportDraft: next }))}
            onGenerateAutoDraft={() => {
              const modeName = (m: CollaborationMode) =>
                m === "solo" ? "单人包办" : m === "pipeline_3" ? "三人流水线" : "正反辩论";
              const recentLogs =
                state.labLogs.length > 0
                  ? `实验台账已记录 ${state.labLogs.length} 组：${state.labLogs
                      .slice(0, 2)
                      .map((l) => `${l.summary}（${l.tokenCost}t）`)
                      .join("；")}`
                  : `当前实验室配置：${modeName(labMode)} · ${labSim.activeRoles.length} 角色 · JSON 契约${labHandoff ? "开启" : "关闭"}，实测 ${labSim.overallScore} 分 / ${labSim.tokenCost} Tokens`;
              const sec1Data = [
                `步骤①单人 vs 三人对比${state.introCompareSeen ? "已完成" : "未完成"}`,
                `步骤②探究台：${modeName(exploreMode)} · ${exploreSim.activeRoles.length} 角色，综合评分 ${exploreSim.overallScore} 分（准确度 ${exploreSim.accuracyScore} / 完整度 ${exploreSim.completenessScore}）`,
              ].join("；");
              const sec2Data = [
                `关卡 1（三人+JSON契约≥92分）${state.challenge1Won ? "已通过" : "未通过"}`,
                recentLogs,
                state.exploreNote.trim() ? `探究笔记：「${state.exploreNote.trim()}」` : "",
                `Python 关卡已通过 ${state.passedPythonLevels.length}/3 关`,
              ]
                .filter(Boolean)
                .join("；");
              const sec3Data = `关卡 2（性价比控费≤320t）${state.challenge2Won ? "已通过" : "未通过"}，当前关卡 2 选用「${modeName(c2Mode)}」得 ${c2Sim.overallScore} 分 / ${c2Sim.tokenCost} Tokens（耗时 ${c2Sim.latencySec}s）`;
              return {
                ...state.reportDraft,
                section1: `【实测数据】${sec1Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
                section2: `【实测数据】${sec2Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
                section3: `【实测数据】${sec3Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
              };
            }}
            quizQuestions={MULTI_AGENT_QUIZ_QUESTIONS}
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

      <footer className="flex shrink-0 items-center justify-between border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-5 py-2 text-xs text-[var(--ws-color-text-secondary)]">
        <span>第 7 课 · 三人角色分工、JSON 交接契约与算力辩论权衡全在本地实时推演</span>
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
