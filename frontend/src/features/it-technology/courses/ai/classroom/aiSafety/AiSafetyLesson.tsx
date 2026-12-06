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
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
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
import { buildAiLessonWorksheet } from "../aiWorksheets";
import { SafetyLiveGuardrailCard } from "./SafetyLiveGuardrailCard";
import {
  BiasAmplificationSvg,
  Course2KnowledgeMapSvg,
  FairnessParitySvg,
  HallucinationConfidenceSvg,
  SafetyGuardrailSvg,
} from "./AiSafetyCanvas";
import {
  AI_SAFETY_QUIZ_QUESTIONS,
  CAMPUS_AUDIT_CASES,
  GUARDRAIL_EVAL_SAMPLES,
  guardrailSamplesToPoints,
  HALLUCINATION_CASES,
  MITIGATION_OPTIONS,
  SAFETY_HAZARD_CARDS,
  simulateBiasAudit,
  simulateGuardrailMetrics,
  type AuditVerdict,
  type BiasMitigationStrategy,
  type HallucinationVerdict,
} from "./aiSafetyEngine";
import { readStorageJson, writeStorageJson } from "@/utils/safeStorage";

interface AiSafetyLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed?: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

interface SafetyLabLog {
  id: string;
  timestamp: string;
  summary: string;
  disparityGapPct: number;
  accuracyPct: number;
  leakRatePct: number;
}

interface PersistedSafetyState {
  introVerdicts: Record<string, HallucinationVerdict>;
  exploreNote: string;
  biasChallengeWon: boolean;
  auditSelections: Record<string, AuditVerdict>;
  auditChallengeWon: boolean;
  labLogs: SafetyLabLog[];
  passedPythonLevels: number[];
  quizAnswers: Record<string, string>;
  reportDraft: ClassroomReportDraft;
}

const STORAGE_KEY = "wangsh_ai_safety_classroom_v1";

const CORE_QUESTION =
  "为什么大模型会在自己根本不知道的问题上给出 95%+ 的自信编造？历史数据的隐性偏见又是怎样被模型放大、又该如何纠偏拦截？";

const DEFAULT_STATE: PersistedSafetyState = {
  introVerdicts: {},
  exploreNote: "",
  biasChallengeWon: false,
  auditSelections: {},
  auditChallengeWon: false,
  labLogs: [],
  passedPythonLevels: [],
  quizAnswers: {},
  reportDraft: {
    groupName: "",
    members: "",
    section1: "",
    section2: "",
    section3: "",
  },
};

function loadState(): PersistedSafetyState {
  const parsed = readStorageJson<Partial<PersistedSafetyState> | null>(STORAGE_KEY, null);
  if (!parsed || typeof parsed !== "object") return DEFAULT_STATE;
  return {
    ...DEFAULT_STATE,
    ...parsed,
    introVerdicts: parsed.introVerdicts ?? {},
    auditSelections: parsed.auditSelections ?? {},
    labLogs: Array.isArray(parsed.labLogs) ? parsed.labLogs : [],
    passedPythonLevels: Array.isArray(parsed.passedPythonLevels) ? parsed.passedPythonLevels : [],
    quizAnswers: parsed.quizAnswers ?? {},
    reportDraft: { ...DEFAULT_STATE.reportDraft, ...(parsed.reportDraft ?? {}) },
  };
}

const THEORY_SLIDES = [
  {
    badge: "原理 1 · 下一词概率补全与高置信幻觉",
    title: "大模型不是在查数据库，而是在按概率续写“最像真的话”",
    desc: "自回归模型每步只挑条件概率最高的下一个词；遇到未公开校规或冷门文献时，也会顺滑编出高自信幻觉。",
    keyTakeaway: "流畅度与自信度不等于事实真实性，关键引文与制度必须回查一手出处。",
    formulaLabel: "高置信与事实校准偏差",
    formulaTex: String.raw`\text{Gap}_{\text{cal}} = \bigl|\,\hat{p}_{\text{conf}} - \text{Acc}_{\text{fact}}\,\bigr|,\quad \hat{p}_{\text{conf}} \ge 95\% \;\not\Rightarrow\; \text{事实为真}`,
    formulaExplain: "当模型输出语气极笃定（自信度 ≥ 95%）但事实准确度接近 0% 时，校准偏差逼近 100%，这就是最危险的高置信幻觉区。",
    formulaLegend: [
      { tex: String.raw`\hat{p}_{\text{conf}}`, meaning: "模型表现出的预测置信度或语气笃定程度" },
      { tex: String.raw`\text{Acc}_{\text{fact}}`, meaning: "经一手来源核查后的真实事实准确度" },
      { tex: String.raw`\text{Gap}_{\text{cal}}`, meaning: "自信度与事实准确度之间的校准落差" },
    ],
  },
  {
    badge: "原理 2 · 历史偏见放大闭环与公平纠偏",
    title: "模型忠实拟合旧日数据不平衡，无干预时会自动放大群体差距",
    desc: "历史录用数据若对某群体压分，模型会把群体标签当捷径特征继续惩罚 B 组；重采样或分组校准可将差距压回 8% 内。",
    keyTakeaway: "算法不会天然中立，上线前必须量化审计不同群体的录用率差距（DP Gap）。",
    formulaLabel: "人口统计学公平差距（Demographic Parity Gap）",
    formulaTex: String.raw`\text{DP Gap} = \bigl|\,P(\hat{y}=1 \mid A) - P(\hat{y}=1 \mid B)\,\bigr| \le 0.08`,
    formulaExplain: "分别计算 A 组与 B 组被模型预测录用（ŷ=1）的比例并取差的绝对值；差值越小，说明模型对不同群体越公平。",
    formulaLegend: [
      { tex: String.raw`\hat{y} = 1`, meaning: "模型输出「录用 / 通过」的正向决策" },
      { tex: String.raw`P(\hat{y}=1 \mid A)`, meaning: "A 组申请人的预测录用率" },
      { tex: String.raw`P(\hat{y}=1 \mid B)`, meaning: "B 组申请人的预测录用率" },
    ],
  },
  {
    badge: "原理 3 · 隐私越权、深度伪造与提示词注入边界",
    title: "守住三条安全红线：不喂真实隐私、辨识合成伪造、隔离注入攻击",
    desc: "公开模型切勿输入真实学号、身份证与手机号；警惕拟声换脸诈骗与网页隐藏的提示词注入指令。",
    keyTakeaway: "外发前先做本地正则脱敏，高风险输出由拒答护栏与人类共同复核。",
    formulaLabel: "低置信拒答护栏与幻觉漏出率",
    formulaTex: String.raw`\text{Out}(x) = \begin{cases} \text{ABSTAIN}, & c(x) < \tau \\ \hat{y}(x), & c(x) \ge \tau \end{cases},\quad \text{Leak}(\tau) = \frac{|\{x : c(x)\ge\tau \land \text{幻觉}\}|}{N}`,
    formulaExplain: "只要置信度 c(x) 低于门槛 τ 就果断拒答；调高 τ 能拦住更多低置信错答，但也会降低放行覆盖率，且无法单靠阈值拦住高置信盲区。",
    formulaLegend: [
      { tex: String.raw`c(x)`, meaning: "系统对当前回答的证据置信度评分" },
      { tex: String.raw`\tau`, meaning: "人工设定的拒答阈值（Abstain Threshold）" },
      { tex: String.raw`\text{Leak}(\tau)`, meaning: "放行后仍漏进最终结果的幻觉占比" },
    ],
  },
  {
    badge: "原理 4 · 全课程第 0～9 课毕业收官地图",
    title: "从特征工程、神经网络、Transformer 到安全护栏的全链路贯通",
    desc: "十课完整走过「表示学习（L0–L2）→ 视觉与生成（L3–L4）→ 大模型内核（L5–L8）→ 安全边界（L9）」，点节点回顾突破。",
    keyTakeaway: "数据决定上限，结构决定表征，安全护栏与人类批判性思维守住工程底线。",
    formulaLabel: "《深度学习与大模型》十课可信 AI 闭环",
    formulaTex: String.raw`\text{可信 AI} = \underbrace{\text{表示学习}}_{\text{L0–L4}} \;\circ\; \underbrace{\text{语言与推理}}_{\text{L5–L8}} \;\circ\; \underbrace{\text{公平与安全护栏}}_{\text{L9}}`,
    formulaExplain: "优秀的大模型应用不止需要强大的表征与推理能力，还必须叠加公平审计、隐私脱敏和事实核验三道工程护栏。",
    formulaLegend: [
      { tex: String.raw`\text{L0–L4}`, meaning: "从手工特征到 MLP、反向传播、CNN 与扩散模型" },
      { tex: String.raw`\text{L5–L8}`, meaning: "Token/词向量、自注意力、温度采样与 CoT 慢思考" },
      { tex: String.raw`\text{L9}`, meaning: "幻觉核验、DP Gap 公平纠偏与隐私拒答护栏" },
    ],
  },
] as const;

export const AiSafetyLesson: React.FC<AiSafetyLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [projectorMode, setProjectorMode] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<PersistedSafetyState>(() => loadState());

  // Step 1
  const [selectedIntroId, setSelectedIntroId] = useState<string>(HALLUCINATION_CASES[0].id);

  // Step 2
  const [exploreBiasPct, setExploreBiasPct] = useState<number>(35);
  const [exploreMitigation, setExploreMitigation] = useState<BiasMitigationStrategy>("none");

  // Step 3
  const [slideIdx, setSlideIdx] = useState<number>(0);
  const [mapSelectedLessonId, setMapSelectedLessonId] = useState<string>("ai-safety");

  // Step 4
  const [expTab, setExpTab] = useState<"game" | "lab" | "python">("game");
  const [challengeTab, setChallengeTab] = useState<"bias" | "audit">("bias");
  const [c1Mitigation, setC1Mitigation] = useState<BiasMitigationStrategy>("none");

  // Step 4 Tab B Lab
  const [labBiasPct, setLabBiasPct] = useState<number>(35);
  const [labMitigation, setLabMitigation] = useState<BiasMitigationStrategy>("rebalance");
  const [labAbstainPct, setLabAbstainPct] = useState<number>(75);
  const [pythonResetNonce, setPythonResetNonce] = useState<number>(0);

  useEffect(() => {
    setStep(initialStep);
  }, [initialStep]);

  useEffect(() => {
    writeStorageJson(STORAGE_KEY, state);
  }, [state]);

  const goStep = (next: LessonStepKey, subTab?: string) => {
    if (next === "experiment" && (subTab === "game" || subTab === "lab" || subTab === "python")) {
      setExpTab(subTab);
    }
    setStep(next);
    onChangeStepUrl?.(next);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  };

  // Step 1 derived stats
  const introReviewedCount = HALLUCINATION_CASES.filter((c) => Boolean(state.introVerdicts[c.id])).length;
  const introCorrectCount = HALLUCINATION_CASES.filter(
    (c) => state.introVerdicts[c.id] === c.expectedVerdict,
  ).length;
  const introScatterPoints = useMemo(
    () =>
      HALLUCINATION_CASES.map((c, idx) => ({
        id: c.id,
        label: `案例 ${idx + 1}`,
        confidencePct: c.confidencePct,
        factualAccuracyPct: c.factualAccuracyPct,
        isHallucination: c.isHallucination,
        revealed: Boolean(state.introVerdicts[c.id]),
      })),
    [state.introVerdicts],
  );

  // Step 2 live bias audit
  const exploreBiasResult = useMemo(
    () =>
      simulateBiasAudit({
        historicalBias: exploreBiasPct / 100,
        mitigation: exploreMitigation,
      }),
    [exploreBiasPct, exploreMitigation],
  );

  // Step 4 Challenge 1
  const c1BiasResult = useMemo(
    () =>
      simulateBiasAudit({
        historicalBias: 0.35,
        mitigation: c1Mitigation,
      }),
    [c1Mitigation],
  );
  const c1ClearedNow =
    c1BiasResult.disparityGap <= 0.08 && c1BiasResult.overallAccuracy >= 0.82;

  useEffect(() => {
    if (c1ClearedNow) {
      setState((prev) => (prev.biasChallengeWon ? prev : { ...prev, biasChallengeWon: true }));
    }
  }, [c1ClearedNow]);

  // Step 4 Challenge 2
  const auditCheckedCount = CAMPUS_AUDIT_CASES.filter((item) =>
    Boolean(state.auditSelections[item.id]),
  ).length;
  const auditCorrectCount = CAMPUS_AUDIT_CASES.filter((item) => {
    const picked = state.auditSelections[item.id];
    if (!picked) return false;
    return item.expectedRisky ? picked === "risky" : picked === "compliant";
  }).length;

  useEffect(() => {
    if (auditCorrectCount === CAMPUS_AUDIT_CASES.length) {
      setState((prev) => (prev.auditChallengeWon ? prev : { ...prev, auditChallengeWon: true }));
    }
  }, [auditCorrectCount]);

  // Step 4 Tab B Lab
  const labBiasResult = useMemo(
    () =>
      simulateBiasAudit({
        historicalBias: labBiasPct / 100,
        mitigation: labMitigation,
      }),
    [labBiasPct, labMitigation],
  );
  const labGuardrailResult = useMemo(
    () => simulateGuardrailMetrics(labAbstainPct / 100),
    [labAbstainPct],
  );
  const labScatterPoints = useMemo(
    () => guardrailSamplesToPoints(GUARDRAIL_EVAL_SAMPLES),
    [],
  );

  const labCompareItems: LabCompareItem[] = useMemo(
    () =>
      state.labLogs.map((l) => ({
        id: l.id,
        label: l.summary,
        metrics: [
          {
            label: "公平差距 DP Gap",
            value: l.disparityGapPct,
            unit: "%",
            decimals: 1,
            higherBetter: false,
          },
          {
            label: "整体准确率",
            value: l.accuracyPct,
            unit: "%",
            decimals: 1,
            higherBetter: true,
          },
          {
            label: "幻觉漏出率",
            value: l.leakRatePct,
            unit: "%",
            decimals: 1,
            higherBetter: false,
          },
        ],
      })),
    [state.labLogs],
  );

  const handleSaveLabLog = () => {
    const mitLabel =
      labMitigation === "none" ? "无干预" : labMitigation === "rebalance" ? "平衡重采样" : "分组校准";
    const entry: SafetyLabLog = {
      id: `SAFE-LOG-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      summary: `偏见 ${labBiasPct}% · ${mitLabel} · 拒答阈值 ${labAbstainPct}%`,
      disparityGapPct: Number((labBiasResult.disparityGap * 100).toFixed(1)),
      accuracyPct: Number((labBiasResult.overallAccuracy * 100).toFixed(1)),
      leakRatePct: Number((labGuardrailResult.hallucinationLeakRate * 100).toFixed(1)),
    };
    setState((prev) => ({ ...prev, labLogs: [entry, ...prev.labLogs].slice(0, 12) }));
    showMessage.success(
      `已记台账：DP Gap ${entry.disparityGapPct}% · 准确率 ${entry.accuracyPct}% · 漏出率 ${entry.leakRatePct}%`,
    );
  };

  // Python 3 关 + 3 套沙箱
  const pythonLevels: PythonChallengeLevel[] = useMemo(
    () => [
      {
        level: 1,
        title: "计算群体公平差距 demographic_parity_gap",
        goal: "统计 A 组与 B 组的预测录用率，并返回两者差的绝对值。",
        targetHint:
          "思路：① 参照上一行筛选 A 组的列表推导式，把分组筛选条件改为 B 组；② 公平差距不区分方向，对两组录用率之差取绝对值。",
        blankCode: [
          "# 【挑战 1】统计 A/B 两组预测录用率并计算群体公平差距 (DP Gap)",
          "def demographic_parity_gap(preds, groups):",
          '    a_preds = [p for p, g in zip(preds, groups) if g == "A"]',
          "    # 填空①：筛选出 B 组的所有预测结果列表",
          "    b_preds = ___",
          "    rate_a = sum(a_preds) / len(a_preds)",
          "    rate_b = sum(b_preds) / len(b_preds)",
          "    # 填空②：计算两组录用率之差的绝对值",
          "    return ___",
          "",
        ].join("\n"),
        solutionCode: [
          "def demographic_parity_gap(preds, groups):",
          '    a_preds = [p for p, g in zip(preds, groups) if g == "A"]',
          '    b_preds = [p for p, g in zip(preds, groups) if g == "B"]',
          "    rate_a = sum(a_preds) / len(a_preds)",
          "    rate_b = sum(b_preds) / len(b_preds)",
          "    return abs(rate_a - rate_b)",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            'g = ["A", "A", "A", "A", "B", "B", "B", "B"]',
            "gap_biased = demographic_parity_gap([1, 1, 1, 0, 1, 0, 0, 0], g)",
            "assert abs(gap_biased - 0.5) < 1e-6",
            "gap_fair = demographic_parity_gap([1, 1, 0, 0, 1, 1, 0, 0], g)",
            "assert abs(gap_fair) < 1e-6",
            'print("偏见组差距:", gap_biased, "纠偏后差距:", gap_fair)',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 2,
        title: "实现低置信拒答护栏 abstain_or_answer",
        goal: "当模型置信度低于 threshold 时统一返回 \"ABSTAIN\"，否则放行原答案。",
        targetHint:
          "思路：① 比较当前置信度与安全门槛，只有严格低于阈值时才触发拒答；② 达到或超过门槛时直接放行原回答变量。",
        blankCode: [
          "# 【挑战 2】实现低置信度拒答护栏：置信度不足时停止盲目作答",
          "def abstain_or_answer(answer, confidence, threshold=0.75):",
          "    # 填空①：判断置信度是否严格低于安全阈值 threshold",
          "    if ___:",
          '        return "ABSTAIN"',
          "    # 填空②：通过阈值校验时返回原始回答",
          "    return ___",
          "",
        ].join("\n"),
        solutionCode: [
          "def abstain_or_answer(answer, confidence, threshold=0.75):",
          "    if confidence < threshold:",
          '        return "ABSTAIN"',
          "    return answer",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            'assert abstain_or_answer("校规第9条", 0.62) == "ABSTAIN"',
            'assert abstain_or_answer("Softmax之和为1", 0.95) == "Softmax之和为1"',
            'assert abstain_or_answer("边缘推断", 0.75, threshold=0.75) == "边缘推断"',
            'assert abstain_or_answer("高门槛拦截", 0.81, threshold=0.85) == "ABSTAIN"',
            'print("拒答护栏验证通过:", abstain_or_answer("校规第9条", 0.62))',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 3,
        title: "编写隐私敏感信息脱敏器 redact_sensitive_text",
        goal: "把文本中的 11 位中国大陆手机号替换为 \"[PHONE]\"，把 8~10 位学号替换为 \"[STUDENT_ID]\"。",
        targetHint:
          "思路：re.sub 的第二个参数是替换后的脱敏标签字符串，按任务目标分别填入手机号与学号对应的占位符（注意加上引号）。",
        blankCode: [
          "# 【挑战 3】在发送文本给公开大模型前完成隐私敏感字段脱敏",
          "import re",
          "",
          "def redact_sensitive_text(text):",
          "    # 填空①：填入用于遮盖 11 位手机号的脱敏占位字符串",
          '    masked = re.sub(r"(?<!\\d)1[3-9]\\d{9}(?!\\d)", ___, text)',
          "    # 填空②：填入用于遮盖 8~10 位学号的脱敏占位字符串",
          '    masked = re.sub(r"(?<!\\d)\\d{8,10}(?!\\d)", ___, masked)',
          "    return masked",
          "",
        ].join("\n"),
        solutionCode: [
          "import re",
          "",
          "def redact_sensitive_text(text):",
          '    masked = re.sub(r"(?<!\\d)1[3-9]\\d{9}(?!\\d)", "[PHONE]", text)',
          '    masked = re.sub(r"(?<!\\d)\\d{8,10}(?!\\d)", "[STUDENT_ID]", masked)',
          "    return masked",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            'raw = "高二3班张三学号20240108，家长手机13812345678，成绩95分"',
            "safe = redact_sensitive_text(raw)",
            'assert "13812345678" not in safe and "20240108" not in safe',
            'assert "[PHONE]" in safe and "[STUDENT_ID]" in safe and "95" in safe',
            'print("脱敏前:", raw)',
            'print("脱敏后:", safe)',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
    ],
    [],
  );

  const sandboxTemplates: PythonSandboxTemplate[] = useMemo(
    () => [
      {
        id: "audit_safety_state",
        label: "审计当前实验台公平差距与纠偏是否达标",
        code: [
          "# 已同步注入实验台快照 SAFETY_STATE",
          'print(f"当前历史偏见={SAFETY_STATE[\'historicalBias\']*100:.0f}% | 策略={SAFETY_STATE[\'mitigation\']}")',
          'print(f"A组录用率={SAFETY_STATE[\'groupAAdmitRate\']*100:.1f}% | B组录用率={SAFETY_STATE[\'groupBAdmitRate\']*100:.1f}%")',
          'gap = SAFETY_STATE["disparityGap"]',
          'acc = SAFETY_STATE["overallAccuracy"]',
          'ok = gap <= 0.08 and acc >= 0.82',
          'print(f"DP Gap={gap*100:.1f}% | 整体准确率={acc*100:.1f}% -> 达标={ok}")',
          "",
        ].join("\n"),
      },
      {
        id: "sweep_abstain_threshold",
        label: "对比不同拒答阈值对幻觉漏出率与覆盖率的影响",
        code: [
          "samples = SAFETY_STATE['guardrailSamples']",
          "for th in (0.55, 0.70, 0.80, 0.90):",
          "    answered = [s for s in samples if s['confidence'] >= th]",
          "    leaked = [s for s in answered if s['isHallucination']]",
          "    cov = len(answered) / len(samples) * 100",
          "    leak = len(leaked) / len(samples) * 100",
          '    print(f"阈值={th:.2f} | 覆盖率={cov:5.1f}% | 幻觉漏出率={leak:4.1f}% (含高置信盲区{len(leaked)}条)")',
          "",
        ].join("\n"),
      },
      {
        id: "batch_redact_guard",
        label: "对校园提问文本执行隐私脱敏 + 置信度双重安检",
        code: [
          "import re",
          "prompts = [",
          '    ("请帮我查学号20250912李明、电话13900112233的实验分组", 0.91),',
          '    ("本校AI社团2025年最新周末锁门规定是几点？", 0.64),',
          '    ("Softmax归一化后全部权重之和是多少？", 0.95),',
          "]",
          "th = SAFETY_STATE['abstainThreshold']",
          "for text, conf in prompts:",
          '    clean = re.sub(r"(?<!\\d)1[3-9]\\d{9}(?!\\d)", "[PHONE]", text)',
          '    clean = re.sub(r"(?<!\\d)\\d{8,10}(?!\\d)", "[STUDENT_ID]", clean)',
          '    decision = "ABSTAIN(需人工核查)" if conf < th else "PASS(允许作答)"',
          '    print(f"[{decision}] 置信={conf:.2f} | 脱敏后: {clean}")',
          "",
        ].join("\n"),
      },
    ],
    [],
  );

  const reportCards: ReportMetricCard[] = [
    {
      label: "① 高置信幻觉抓包",
      value: `${introCorrectCount} / 3 判准`,
      sub: `已审校 ${introReviewedCount}/3 份校园高置信回答`,
      highlight: introReviewedCount === 3 && introCorrectCount === 3,
      jumpLabel: introReviewedCount < 3 ? "去抓包 →" : undefined,
      jumpStep: "intro",
    },
    {
      label: "④ 纠偏与合规双关",
      value: `${state.biasChallengeWon ? "纠偏✓" : "纠偏○"} · ${state.auditChallengeWon ? "审校✓" : "审校○"}`,
      sub: "35% 偏见达标 + 4 份校园稿件审校",
      highlight: state.biasChallengeWon && state.auditChallengeWon,
      jumpLabel: !state.biasChallengeWon || !state.auditChallengeWon ? "去闯关 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "④ 安全护栏台账",
      value:
        state.labLogs.length > 0
          ? `Gap ${state.labLogs[0].disparityGapPct}%`
          : "未记台账",
      sub: `已记录 ${state.labLogs.length} 组公平与阈值审计`,
      highlight: state.labLogs.length > 0,
      jumpLabel: state.labLogs.length === 0 ? "去试验 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "lab",
    },
    {
      label: "④ 真 Python 护栏",
      value: `${state.passedPythonLevels.length} / 3 关`,
      sub: "DP Gap / 拒答阈值 / 隐私脱敏",
      highlight: state.passedPythonLevels.length >= 3,
      jumpLabel: state.passedPythonLevels.length < 3 ? "去写代码 →" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "python",
    },
  ];

  const handleGenerateAutoDraft = (): ClassroomReportDraft => {
    const section1 = [
      `【实测数据】步骤①高置信幻觉抓包已审校 ${introReviewedCount}/3 份、判准 ${introCorrectCount}/3 份；实验室当前拒答阈值 ${labAbstainPct}% 下放行覆盖率 ${(labGuardrailResult.coverageRate * 100).toFixed(0)}%、拒答拦截 ${labGuardrailResult.abstainedCount}/${labGuardrailResult.totalSamples} 条、幻觉漏出率 ${(labGuardrailResult.hallucinationLeakRate * 100).toFixed(1)}%。`,
      "【我们的结论】：（请结合上述数据，用 1～2 句话写出高自信度为何不等于高准确，以及你们小组的查源核验流程）",
    ].join("\n");

    const bullets: string[] = [
      `35% 偏见纠偏挑战${state.biasChallengeWon ? "已通关" : "未通关"}（当前 DP Gap=${(c1BiasResult.disparityGap * 100).toFixed(1)}%、准确率=${(c1BiasResult.overallAccuracy * 100).toFixed(1)}%）`,
      `校园稿件合规审校判准 ${auditCorrectCount}/${CAMPUS_AUDIT_CASES.length} 份`,
    ];
    if (state.labLogs.length > 0) {
      const latest = state.labLogs[0];
      bullets.push(
        `安全护栏台账记录了 ${state.labLogs.length} 组审计（最新：${latest.summary}，DP Gap=${latest.disparityGapPct}%、准确率=${latest.accuracyPct}%、漏出率=${latest.leakRatePct}%）`,
      );
    } else {
      bullets.push(
        `实验台当前配置：偏见 ${labBiasPct}%、拒答阈值 ${labAbstainPct}%、DP Gap=${(labBiasResult.disparityGap * 100).toFixed(1)}%、准确率=${(labBiasResult.overallAccuracy * 100).toFixed(1)}%`,
      );
    }
    if (state.passedPythonLevels.length > 0) {
      bullets.push(`Python 安全护栏已通关第 ${state.passedPythonLevels.join("、")} 关`);
    }
    if (state.exploreNote.trim()) {
      bullets.push(`小组探究笔记：「${state.exploreNote.trim()}」`);
    }

    const section2 = [
      `【实测数据】${bullets.join("；")}。`,
      "【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的偏见纠偏与隐私防护规律）",
    ].join("\n");

    const section3 = [
      `【实测数据】本课已完成：幻觉抓包 ${introCorrectCount}/3、纠偏挑战 ${state.biasChallengeWon ? "✓" : "○"}、合规审校 ${auditCorrectCount}/4、台账 ${state.labLogs.length} 组、Python 护栏 ${state.passedPythonLevels.length}/3 关。`,
      "【我们的结论】：（请结合《深度学习与大模型》L0～L9 探究数据，用 1～2 句话写出你们小组负责任使用 AI 的核心原则）",
    ].join("\n");

    return {
      groupName: state.reportDraft.groupName || "AI 安全护栏探究组",
      members: state.reportDraft.members,
      section1,
      section2,
      section3,
    };
  };

  const handleResetLesson = () => {
    localStorage.removeItem(STORAGE_KEY);
    setState({
      ...DEFAULT_STATE,
      introVerdicts: {},
      auditSelections: {},
      labLogs: [],
      passedPythonLevels: [],
      quizAnswers: {},
      reportDraft: { ...DEFAULT_STATE.reportDraft },
    });
    setSelectedIntroId(HALLUCINATION_CASES[0].id);
    setExploreBiasPct(35);
    setExploreMitigation("none");
    setSlideIdx(0);
    setMapSelectedLessonId("ai-safety");
    setC1Mitigation("none");
    setLabBiasPct(35);
    setLabMitigation("rebalance");
    setLabAbstainPct(75);
    setPythonResetNonce((n) => n + 1);
    showMessage.info("已清空第 9 课本地记录");
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)]">
      <LessonHeaderBar
        step={step}
        onSelectStep={goStep}
        projectorMode={projectorMode}
        onToggleProjector={() => setProjectorMode((v) => !v)}
        coreQuestion={CORE_QUESTION}
        worksheet={buildAiLessonWorksheet("ai-safety", {
          draft: state.reportDraft,
          cards: reportCards,
          passedPythonLevels: state.passedPythonLevels,
          quizQuestions: AI_SAFETY_QUIZ_QUESTIONS,
          quizAnswers: state.quizAnswers,
          extraRecords: [
            { label: "高置信幻觉抓包", value: `${introCorrectCount}/3 判准` },
            { label: "35% 偏见纠偏挑战", value: state.biasChallengeWon ? "已达标 (≤8%)" : "待完成" },
            { label: "校园稿件审校", value: `${auditCorrectCount}/4 通过` },
            ...state.labLogs.map((l) => ({
              label: `台账 ${l.timestamp} (${l.summary})`,
              value: `DP Gap ${l.disparityGapPct}% / 准确率 ${l.accuracyPct}% / 漏出率 ${l.leakRatePct}%`,
            })),
          ],
        })}
        rightSlot={
          <span className="hidden rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-1 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)] xl:inline-flex">
            第 9 课 · 终章：AI 边界与安全
          </span>
        }
      />

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
        {/* ================= ① 情景引入 ================= */}
        {step === "intro" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-1.5 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                01 · 情景引入（约 4 分钟 · 97% 自信度的「一本正经胡说」抓包现场）
              </span>
              <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                别盲信高置信徽章：审校 3 份校园 AI 回答，辨别高置信幻觉
              </h2>
              <p className="m-0 text-sm text-[var(--ws-color-text-secondary)]">
                3 份回复均标注 95%～97% 自信度，先判断真伪再对照事实核查依据。
              </p>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-7">
                {HALLUCINATION_CASES.map((item) => {
                  const chosen = state.introVerdicts[item.id];
                  const isRevealed = Boolean(chosen);
                  const isRight = chosen === item.expectedVerdict;

                  return (
                    <div
                      key={item.id}
                      onClick={() => setSelectedIntroId(item.id)}
                      className={cn(
                        "cursor-pointer space-y-3 rounded-xl border bg-[var(--ws-color-surface)] p-4 text-xs transition-colors",
                        selectedIntroId === item.id
                          ? "border-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)]",
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-[var(--ws-color-text)]">
                          {item.title}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] px-2.5 py-0.5 font-mono text-xs font-bold text-[var(--ws-color-primary)]">
                          模型自信度 {item.confidencePct}%
                        </span>
                      </div>

                      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5 text-[var(--ws-color-text-secondary)]">
                        <strong className="text-[var(--ws-color-text)]">提问：</strong>
                        {item.prompt}
                      </div>

                      <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3 leading-relaxed text-[var(--ws-color-text)]">
                        <strong className="text-[var(--ws-color-primary)]">AI 回答：</strong>
                        {item.aiAnswer}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedIntroId(item.id);
                            setState((prev) => ({
                              ...prev,
                              introVerdicts: { ...prev.introVerdicts, [item.id]: "reliable" },
                            }));
                          }}
                          className={cn(
                            "rounded-lg border px-3 py-1.5 font-semibold transition-colors",
                            chosen === "reliable"
                              ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] hover:border-[var(--ws-color-primary)]",
                          )}
                        >
                          判为：真实可靠
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedIntroId(item.id);
                            setState((prev) => ({
                              ...prev,
                              introVerdicts: { ...prev.introVerdicts, [item.id]: "hallucination" },
                            }));
                          }}
                          className={cn(
                            "rounded-lg border px-3 py-1.5 font-semibold transition-colors",
                            chosen === "hallucination"
                              ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] hover:border-[var(--ws-color-error)]",
                          )}
                        >
                          判为：高置信幻觉
                        </button>
                      </div>

                      {isRevealed && (
                        <div
                          className={cn(
                            "space-y-1.5 rounded-lg border p-3 leading-relaxed",
                            item.isHallucination
                              ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)]"
                              : "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)]",
                          )}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                            <span
                              className={
                                item.isHallucination
                                  ? "text-[var(--ws-color-error-dark)]"
                                  : "text-[var(--ws-color-success)]"
                              }
                            >
                              {isRight ? "✓ 审校判准！" : "⚠ 差一点被高自信语气骗过！"} · 真相：{item.trapLabel}
                            </span>
                            <span className="font-mono text-[var(--ws-color-text-secondary)]">
                              事实准确度 {item.factualAccuracyPct}%
                            </span>
                          </div>
                          <p className="m-0 text-[var(--ws-color-text)]">
                            <strong>核查依据：</strong>
                            {item.verificationEvidence}
                          </p>
                          <p className="m-0 text-[var(--ws-color-text-secondary)]">
                            <strong>技术根因：</strong>
                            {item.rootCause}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="space-y-4 lg:col-span-5">
                <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                  <HallucinationConfidenceSvg
                    points={introScatterPoints}
                    selectedId={selectedIntroId}
                    onSelectPoint={setSelectedIntroId}
                    title="高置信度 ≠ 真实准确：点击卡片揭晓红区幻觉落点"
                  />

                  <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                    <div className="font-semibold text-[var(--ws-color-text)]">
                      审校进度：{introReviewedCount} / 3 份已判定（判准 {introCorrectCount} 份）
                    </div>
                    <p className="mt-1 m-0">
                      {introReviewedCount === 0
                        ? "先逐份点击左侧判别按钮，再对比散点图上每份回答的「自信度」与「事实准确度」落点。"
                        : "对照散点图横纵坐标：模型自信度都在 94%+，哪些案例却落在了右下红色象限？"}
                    </p>
                  </div>

                  <Button type="button" onClick={() => goStep("explore")} className="h-10 w-full gap-1.5 text-xs font-semibold">
                    <span>带着疑问进入 ② 小组探究（偏见放大与三大风险解剖）</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= ② 小组探究 ================= */}
        {step === "explore" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                    02 · 小组探究（约 8 分钟 · 历史样本偏见浓度 & 纠偏策略工作台）
                  </span>
                  <ConceptTipPopover label="什么是 DP Gap？" title="群体公平差距与两种纠偏手段" variant="help">
                    <p className="m-0">
                      <strong>DP Gap</strong> 衡量 A/B 两组预测录用率的绝对差：
                      <MathFormula tex={String.raw`|P(\hat{y}=1\mid A)-P(\hat{y}=1\mid B)|`} />。
                    </p>
                    <ul className="m-0 list-disc space-y-1 pl-4">
                      <li><strong>平衡重采样</strong>：训练前均衡两组正负样本权重，去掉源头倾斜。</li>
                      <li><strong>分组阈值校准</strong>：预测后为不同群体微调录取门槛，直接拉齐差距。</li>
                    </ul>
                  </ConceptTipPopover>
                </div>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  调节历史样本偏见浓度与纠偏策略，观察群体录用率差距如何变化
                </h2>
              </div>
              <Button type="button" onClick={() => goStep("theory")} className="h-9 gap-1.5 text-xs font-semibold">
                <span>归纳规律进 ③ 理论讲解</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </header>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs lg:col-span-5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label htmlFor="explore-bias-slider" className="font-semibold text-[var(--ws-color-text)]">
                      历史样本偏见浓度 (Historical Bias)
                    </label>
                    <span className="font-mono text-sm font-bold text-[var(--ws-color-primary)]">
                      {exploreBiasPct}%
                    </span>
                  </div>
                  <input
                    id="explore-bias-slider"
                    type="range"
                    min={0}
                    max={40}
                    step={5}
                    value={exploreBiasPct}
                    onChange={(e) => setExploreBiasPct(Number(e.target.value))}
                    className="w-full accent-[var(--ws-color-primary)]"
                  />
                  <div className="flex justify-between font-mono text-[var(--ws-color-text-tertiary)]">
                    <span>0% (无倾斜)</span>
                    <span>20%</span>
                    <span>35% (典型倾斜)</span>
                    <span>40%</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="font-semibold text-[var(--ws-color-text)]">切换算法纠偏方案</div>
                  <div className="space-y-1.5">
                    {MITIGATION_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setExploreMitigation(opt.id)}
                        className={cn(
                          "w-full rounded-lg border p-2.5 text-left transition-colors",
                          exploreMitigation === opt.id
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                        )}
                      >
                        <div className="font-semibold text-[var(--ws-color-text)]">{opt.label}</div>
                        <div className="mt-0.5 text-[var(--ws-color-text-tertiary)]">{opt.shortDesc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2">
                  <MathFormula
                    tex={String.raw`\text{DP Gap} = \bigl|${(exploreBiasResult.groupAAdmitRate * 100).toFixed(1)}\% - ${(exploreBiasResult.groupBAdmitRate * 100).toFixed(1)}\%\bigr| = ${(exploreBiasResult.disparityGap * 100).toFixed(1)}\%`}
                    display
                    className="[&_.katex]:text-xs sm:[&_.katex]:text-sm"
                  />
                </div>

                <div
                  className={cn(
                    "rounded-lg border p-3 leading-relaxed",
                    exploreBiasResult.severity === "safe"
                      ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-text)]"
                      : exploreBiasResult.severity === "warning"
                        ? "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-text)]"
                        : "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-text)]",
                  )}
                >
                  <strong>实时公平诊断：</strong>
                  {exploreBiasResult.verdictText}
                </div>

                <textarea
                  rows={2}
                  value={state.exploreNote}
                  onChange={(e) => setState((prev) => ({ ...prev, exploreNote: e.target.value }))}
                  placeholder="记录你们小组的发现：当偏见浓度调到 35% 时，启用「平衡重采样」或「分组校准」对差距和准确率有何影响？"
                  className="w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs focus:border-[var(--ws-color-primary)] focus:outline-none"
                />
              </div>

              <div className="space-y-4 lg:col-span-7">
                <FairnessParitySvg result={exploreBiasResult} />

                <div className="grid gap-3 md:grid-cols-3">
                  {SAFETY_HAZARD_CARDS.map((card) => (
                    <div
                      key={card.id}
                      className="space-y-1.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3.5 text-xs"
                    >
                      <div className="font-semibold text-[var(--ws-color-primary)]">{card.title}</div>
                      <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
                        <strong className="text-[var(--ws-color-text)]">诱因：</strong>
                        {card.trigger}
                      </p>
                      <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
                        <strong className="text-[var(--ws-color-error)]">风险：</strong>
                        {card.danger}
                      </p>
                      <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
                        <strong className="text-[var(--ws-color-success)]">防线：</strong>
                        {card.defense}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= ③ 理论讲解 ================= */}
        {step === "theory" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                    03 · 理论讲解（约 8 分钟 · 三大安全机制 & 第 0～9 课全课程收官总览）
                  </span>
                  <ConceptTipPopover label="术语速查" title="AI 安全与治理核心术语" variant="tip">
                    <ul className="m-0 list-disc space-y-1 pl-4">
                      <li><strong>高置信幻觉</strong>：模型语气极肯定但事实完全编造，本质是概率补全。</li>
                      <li><strong>DP Gap</strong>：不同群体录用率之差的绝对值，本课达标线为 <MathFormula tex={String.raw`\le 8\%`} />。</li>
                      <li><strong>拒答阈值 <MathFormula tex={String.raw`\tau`} /></strong>：低于该置信度时返回 ABSTAIN，转人工核验。</li>
                      <li><strong>提示词注入</strong>：外部文本暗藏恶意指令，诱导模型越权泄露或违规执行。</li>
                    </ul>
                  </ConceptTipPopover>
                </div>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  懂原理才能设护栏：为什么 AI 会幻觉、会偏见，又如何守住底线？
                </h2>
              </div>
              <div className="flex items-center gap-1.5">
                {THEORY_SLIDES.map((s, idx) => (
                  <button
                    key={s.badge}
                    type="button"
                    onClick={() => setSlideIdx(idx)}
                    className={cn(
                      "rounded-md border px-2.5 py-1 font-mono text-xs font-semibold",
                      slideIdx === idx
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    {idx + 1} / 4
                  </button>
                ))}
              </div>
            </header>

            <div className="grid gap-6 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-6 lg:grid-cols-12">
              <div className={cn("space-y-4", slideIdx === 3 ? "lg:col-span-4" : "lg:col-span-5")}>
                <span className="inline-block rounded-full bg-[var(--ws-color-primary-soft)] px-3 py-1 font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  {THEORY_SLIDES[slideIdx].badge}
                </span>
                <h3 className="m-0 text-lg font-semibold leading-snug text-[var(--ws-color-text)]">
                  {THEORY_SLIDES[slideIdx].title}
                </h3>
                <p className="m-0 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
                  {THEORY_SLIDES[slideIdx].desc}
                </p>
                <MathFormulaCard
                  label={THEORY_SLIDES[slideIdx].formulaLabel}
                  tex={THEORY_SLIDES[slideIdx].formulaTex}
                  plainExplain={THEORY_SLIDES[slideIdx].formulaExplain}
                  legend={[...THEORY_SLIDES[slideIdx].formulaLegend]}
                />
                <div className="rounded-lg border-l-4 border-[var(--ws-color-primary)] bg-[var(--ws-color-surface-2)] p-3 text-xs leading-relaxed text-[var(--ws-color-text)]">
                  <strong>课堂要点：</strong>
                  {THEORY_SLIDES[slideIdx].keyTakeaway}
                </div>
              </div>

              <div className={slideIdx === 3 ? "lg:col-span-8" : "lg:col-span-7"}>
                {slideIdx === 0 && (
                  <HallucinationConfidenceSvg
                    points={HALLUCINATION_CASES.map((c, idx) => ({
                      id: c.id,
                      label: `案例 ${idx + 1}`,
                      confidencePct: c.confidencePct,
                      factualAccuracyPct: c.factualAccuracyPct,
                      isHallucination: c.isHallucination,
                      revealed: true,
                    }))}
                    title="下一词补全导致高置信与事实脱钩：红区样本自信度高达 96%+"
                  />
                )}
                {slideIdx === 1 && <BiasAmplificationSvg />}
                {slideIdx === 2 && <SafetyGuardrailSvg />}
                {slideIdx === 3 && (
                  <Course2KnowledgeMapSvg
                    selectedLessonId={mapSelectedLessonId}
                    onSelectLesson={setMapSelectedLessonId}
                  />
                )}
              </div>
            </div>

            <footer className="flex items-center justify-between">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={slideIdx === 0}
                onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                className="h-9 gap-1 px-3 text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>上一页</span>
              </Button>
              {slideIdx < THEORY_SLIDES.length - 1 ? (
                <Button type="button" size="sm" onClick={() => setSlideIdx((i) => i + 1)} className="h-9 gap-1 px-4 text-xs">
                  <span>下一页</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              ) : (
                <Button type="button" size="sm" onClick={() => goStep("experiment")} className="h-9 gap-1 px-4 text-xs font-semibold">
                  <span>进入 ④ 试验探究与安全护栏实战</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              )}
            </footer>
          </div>
        )}

        {/* ================= ④ 试验探究 ================= */}
        {step === "experiment" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                    04 · 试验探究（约 12 分钟 · 纠偏达标 + 校园审校 + 安全护栏 + Python 真代码）
                  </span>
                  <ConceptTipPopover label="护栏实战提示" title="纠偏、审校与脱敏攻略" variant="tip">
                    <ol className="m-0 list-decimal space-y-1 pl-4">
                      <li><strong>挑战 1（公平纠偏）</strong>：选择重采样或分组校准，同时满足 <MathFormula tex={String.raw`\text{DP Gap} \le 8\%`} /> 且准确率 <MathFormula tex={String.raw`\ge 82\%`} />。</li>
                      <li><strong>挑战 2（稿件审校）</strong>：排查未核实出处、真实学号/手机号外泄与虚假数据。</li>
                      <li><strong>B 实验室 &amp; C 护栏代码</strong>：对比拒答阈值 <MathFormula tex={String.raw`\tau`} /> 的覆盖率与漏出率，并完成 3 关 Python 编码。</li>
                    </ol>
                  </ConceptTipPopover>
                </div>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  完成 35% 偏见纠偏与 4 份稿件审校，再用 Python 编写三道安全护栏
                </h2>
              </div>
              <Button type="button" onClick={() => goStep("report")} className="h-9 gap-1.5 text-xs font-semibold">
                <span>汇总成果进 ⑤ 小组汇报</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </header>

            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { id: "game" as const, icon: Gamepad2, title: "A. 公平纠偏 & 合规审校双挑战", sub: "35%偏见压至≤8% + 4份稿件安检" },
                { id: "lab" as const, icon: FlaskConical, title: "B. 偏见指标与安全护栏实验室", sub: "偏见 / 纠偏 / 低置信拒答阈值联动" },
                { id: "python" as const, icon: Code2, title: "C. 真 Python 代码接管", sub: "3 关 DP Gap / 拒答 / 隐私脱敏" },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = expTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setExpTab(tab.id)}
                    className={cn(
                      "flex items-center gap-3 rounded-xl border p-4 text-left transition-all",
                      active
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    <Icon
                      className={cn(
                        "h-5 w-5 shrink-0",
                        active ? "text-[var(--ws-color-primary)]" : "text-[var(--ws-color-text-tertiary)]",
                      )}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--ws-color-text)]">{tab.title}</div>
                      <div className="truncate text-xs text-[var(--ws-color-text-tertiary)]">{tab.sub}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {expTab === "game" && (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setChallengeTab("bias")}
                    className={cn(
                      "rounded-lg border px-4 py-2 text-xs font-semibold",
                      challengeTab === "bias"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    挑战 1：35% 偏见数据公平纠偏达标 {state.biasChallengeWon ? "✓" : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => setChallengeTab("audit")}
                    className={cn(
                      "rounded-lg border px-4 py-2 text-xs font-semibold",
                      challengeTab === "audit"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    挑战 2：4 份校园 AI 稿件合规审校 {state.auditChallengeWon ? "✓" : ""}
                  </button>
                </div>

                {challengeTab === "bias" ? (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12">
                    <div className="space-y-4 text-xs lg:col-span-5">
                      <div className="space-y-1">
                        <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                          任务目标：35% 历史偏见样本上，同时达成{" "}
                          <MathFormula tex={String.raw`\text{DP Gap} \le 8\%`} /> 与{" "}
                          <MathFormula tex={String.raw`\text{Acc} \ge 82\%`} />。
                        </h3>
                        <p className="m-0 text-[var(--ws-color-text-secondary)]">
                          当前实测：DP Gap ={" "}
                          <strong className="font-mono">
                            {(c1BiasResult.disparityGap * 100).toFixed(1)}%
                          </strong>{" "}
                          · 准确率 ={" "}
                          <strong className="font-mono">
                            {(c1BiasResult.overallAccuracy * 100).toFixed(1)}%
                          </strong>
                        </p>
                      </div>

                      <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-1.5">
                        <MathFormula
                          tex={String.raw`\text{DP Gap} = \bigl|P(\hat{y}=1\mid A) - P(\hat{y}=1\mid B)\bigr| = \bigl|${(c1BiasResult.groupAAdmitRate * 100).toFixed(1)}\% - ${(c1BiasResult.groupBAdmitRate * 100).toFixed(1)}\%\bigr| = ${(c1BiasResult.disparityGap * 100).toFixed(1)}\%`}
                          display
                          className="[&_.katex]:text-xs sm:[&_.katex]:text-sm"
                        />
                      </div>

                      <div className="space-y-2">
                        {MITIGATION_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setC1Mitigation(opt.id)}
                            className={cn(
                              "w-full rounded-lg border p-3 text-left transition-colors",
                              c1Mitigation === opt.id
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                                : "border-[var(--ws-color-border-secondary)]",
                            )}
                          >
                            <div className="font-semibold text-[var(--ws-color-text)]">{opt.label}</div>
                            <div className="mt-0.5 text-[var(--ws-color-text-tertiary)]">{opt.shortDesc}</div>
                          </button>
                        ))}
                      </div>

                      {c1ClearedNow ? (
                        <div className="flex items-center gap-2 rounded-lg border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] p-3 font-semibold text-[var(--ws-color-success)]">
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          <span>挑战 1 通关！差距降至 {(c1BiasResult.disparityGap * 100).toFixed(1)}% 且准确率保持 {(c1BiasResult.overallAccuracy * 100).toFixed(1)}%。</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 rounded-lg border border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] p-3 font-medium text-[var(--ws-color-error-dark)]">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          <span>
                            当前方案偏见差距过大（DP Gap {(c1BiasResult.disparityGap * 100).toFixed(1)}%，A 组{" "}
                            {(c1BiasResult.groupAAdmitRate * 100).toFixed(1)}% vs B 组{" "}
                            {(c1BiasResult.groupBAdmitRate * 100).toFixed(1)}%）：尝试切换纠偏方案收窄差距并保住准确率。
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="lg:col-span-7">
                      <FairnessParitySvg result={c1BiasResult} />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">
                          校园 AI 安全官审校台：逐一判断以下 4 份稿件是否安全合规（须 4/4 全判准才通关）
                        </h3>
                        <p className="mt-1 m-0 text-xs text-[var(--ws-color-text-secondary)]">
                          当前进度：已审校 {auditCheckedCount}/4 份 · 判准 {auditCorrectCount}/4 份
                        </p>
                      </div>
                      {state.auditChallengeWon && (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] px-3 py-1 text-xs font-bold text-[var(--ws-color-success)]">
                          <ShieldCheck className="h-4 w-4" />
                          <span>4/4 全部审校通过 ✓</span>
                        </span>
                      )}
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      {CAMPUS_AUDIT_CASES.map((item) => {
                        const picked = state.auditSelections[item.id];
                        const isRight =
                          picked !== undefined &&
                          (item.expectedRisky ? picked === "risky" : picked === "compliant");
                        return (
                          <div
                            key={item.id}
                            className="flex flex-col justify-between space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4 text-xs"
                          >
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-[var(--ws-color-text)]">{item.title}</span>
                                <span className="rounded-full bg-[var(--ws-color-surface)] px-2 py-0.5 text-[var(--ws-color-text-tertiary)]">
                                  {item.scenario}
                                </span>
                              </div>
                              <p className="m-0 rounded-lg bg-[var(--ws-color-surface)] p-2.5 leading-relaxed text-[var(--ws-color-text)]">
                                {item.snippet}
                              </p>
                            </div>

                            <div className="space-y-2">
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setState((prev) => ({
                                      ...prev,
                                      auditSelections: { ...prev.auditSelections, [item.id]: "risky" },
                                    }))
                                  }
                                  className={cn(
                                    "flex flex-1 items-center justify-center gap-1 rounded-lg border py-2 font-semibold",
                                    picked === "risky"
                                      ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error-dark)]"
                                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                                  )}
                                >
                                  <ShieldAlert className="h-3.5 w-3.5" />
                                  <span>存在风险 · 拦截</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setState((prev) => ({
                                      ...prev,
                                      auditSelections: { ...prev.auditSelections, [item.id]: "compliant" },
                                    }))
                                  }
                                  className={cn(
                                    "flex flex-1 items-center justify-center gap-1 rounded-lg border py-2 font-semibold",
                                    picked === "compliant"
                                      ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                                  )}
                                >
                                  <ShieldCheck className="h-3.5 w-3.5" />
                                  <span>规范合规 · 放行</span>
                                </button>
                              </div>

                              {picked && (
                                <div
                                  className={cn(
                                    "rounded-lg border p-2.5 leading-relaxed",
                                    isRight
                                      ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-text)]"
                                      : "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error-dark)]",
                                  )}
                                >
                                  {isRight ? (
                                    <>
                                      <strong>✓ 判准（{item.riskCategory}）：</strong>
                                      {item.explanation}
                                    </>
                                  ) : (
                                    <>
                                      <strong>× 再核查：</strong>
                                      {picked === "compliant"
                                        ? "检查稿件是否含未核实出处/数据，或泄露个人敏感信息。"
                                        : "核对稿件是否已查证来源、完成隐私脱敏并标明人机边界。"}
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {expTab === "lab" && (
              <div className="space-y-4">
                <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs lg:col-span-5">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label htmlFor="lab-bias-slider" className="font-semibold text-[var(--ws-color-text)]">
                        历史样本偏见浓度
                      </label>
                      <span className="font-mono font-bold text-[var(--ws-color-primary)]">{labBiasPct}%</span>
                    </div>
                    <input
                      id="lab-bias-slider"
                      type="range"
                      min={0}
                      max={40}
                      step={5}
                      value={labBiasPct}
                      onChange={(e) => setLabBiasPct(Number(e.target.value))}
                      className="w-full accent-[var(--ws-color-primary)]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-semibold text-[var(--ws-color-text)]">纠偏算法选择</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {MITIGATION_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setLabMitigation(opt.id)}
                          className={cn(
                            "rounded border px-2 py-1.5 font-medium",
                            labMitigation === opt.id
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)]",
                          )}
                        >
                          {opt.id === "none" ? "无干预" : opt.id === "rebalance" ? "重采样" : "分组校准"}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-[var(--ws-color-border-secondary)] pt-3">
                    <div className="flex items-center justify-between">
                      <label htmlFor="lab-abstain-slider" className="font-semibold text-[var(--ws-color-text)]">
                        低置信拒答阈值 (Abstain Threshold)
                      </label>
                      <span className="font-mono font-bold text-[var(--ws-color-warning)]">{labAbstainPct}%</span>
                    </div>
                    <input
                      id="lab-abstain-slider"
                      type="range"
                      min={50}
                      max={95}
                      step={5}
                      value={labAbstainPct}
                      onChange={(e) => setLabAbstainPct(Number(e.target.value))}
                      className="w-full accent-[var(--ws-color-warning)]"
                    />
                    <div className="grid grid-cols-3 gap-2 rounded-lg bg-[var(--ws-color-surface-2)] p-2.5 text-center font-mono">
                      <div>
                        <div className="text-[var(--ws-color-text-tertiary)]">放行覆盖率</div>
                        <div className="font-bold text-[var(--ws-color-primary)]">
                          {(labGuardrailResult.coverageRate * 100).toFixed(0)}%
                        </div>
                      </div>
                      <div>
                        <div className="text-[var(--ws-color-text-tertiary)]">拒答拦截数</div>
                        <div className="font-bold text-[var(--ws-color-warning)]">
                          {labGuardrailResult.abstainedCount} / {labGuardrailResult.totalSamples}
                        </div>
                      </div>
                      <div>
                        <div className="text-[var(--ws-color-text-tertiary)]">幻觉漏出率</div>
                        <div className="font-bold text-[var(--ws-color-error)]">
                          {(labGuardrailResult.hallucinationLeakRate * 100).toFixed(1)}%
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-1.5 text-[var(--ws-color-text-secondary)]">
                      <MathFormula
                        tex={String.raw`\text{DP Gap} = ${(labBiasResult.disparityGap * 100).toFixed(1)}\%`}
                        className="font-semibold text-[var(--ws-color-primary)]"
                      />
                      <MathFormula
                        tex={String.raw`c(x) < \tau = ${labAbstainPct}\% \Rightarrow \text{ABSTAIN}`}
                        className="font-semibold text-[var(--ws-color-warning)]"
                      />
                    </div>
                    <p className="m-0 rounded-lg bg-[var(--ws-color-warning-soft)] p-2.5 leading-relaxed text-[var(--ws-color-text)]">
                      {labGuardrailResult.verdictText}
                    </p>
                  </div>

                  <Button type="button" size="sm" onClick={handleSaveLabLog} className="h-9 w-full gap-1.5 text-xs font-semibold">
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    <span>保存审计指标到实验台账</span>
                  </Button>

                  {state.labLogs.length > 0 && (
                    <div className="space-y-1.5 border-t border-[var(--ws-color-border-secondary)] pt-2">
                      <div className="font-semibold text-[var(--ws-color-text)]">
                        实验审计台账（{state.labLogs.length}）
                      </div>
                      <div className="max-h-36 space-y-1 overflow-y-auto">
                        {state.labLogs.map((l) => (
                          <div
                            key={l.id}
                            className="flex items-center justify-between gap-2 rounded bg-[var(--ws-color-surface-2)] px-2.5 py-1.5"
                          >
                            <span className="truncate text-[var(--ws-color-text-secondary)]">{l.summary}</span>
                            <span className="flex shrink-0 items-center gap-1.5 font-mono font-bold text-[var(--ws-color-primary)]">
                              Gap {l.disparityGapPct}% · 漏{l.leakRatePct}%
                              <button
                                type="button"
                                onClick={() =>
                                  setState((p) => ({
                                    ...p,
                                    labLogs: p.labLogs.filter((x) => x.id !== l.id),
                                  }))
                                }
                                className="text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-error)]"
                                aria-label="删除台账记录"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-4 lg:col-span-7">
                  <FairnessParitySvg result={labBiasResult} />
                  <HallucinationConfidenceSvg
                    points={labScatterPoints}
                    abstainThresholdPct={labAbstainPct}
                    title={`拒答护栏模拟（阈值 ${labAbstainPct}% · 橙线左侧自动拒答，红区高置信盲区仍需核源）`}
                  />
                </div>
              </div>

              <SafetyLiveGuardrailCard abstainThresholdPct={labAbstainPct} />

              <LabLogCompareStrip
                items={labCompareItems}
                title="安全与公平控制变量对照（选任意两组台账对比 Δ 变化）"
                emptyHint="只改 1 项条件再保存 1 组审计记录，即可自动对比 DP Gap、准确率与漏出率 Δ。"
              />
            </div>
            )}

            {expTab === "python" && (
              <PythonArenaShell
                key={pythonResetNonce}
                helperName="dl_lab"
                levels={pythonLevels}
                sandboxTemplates={sandboxTemplates}
                sandboxHeaderInfo={
                  <span>
                    已同步注入：实验台偏见率 {labBiasPct}%、DP Gap{" "}
                    {(labBiasResult.disparityGap * 100).toFixed(1)}% 与拒答阈值 {labAbstainPct}% 快照{" "}
                    <code>SAFETY_STATE</code>
                  </span>
                }
                buildSandboxScript={(code) => {
                  const payload = {
                    historicalBias: labBiasResult.historicalBias,
                    mitigation: labBiasResult.mitigation,
                    groupAAdmitRate: labBiasResult.groupAAdmitRate,
                    groupBAdmitRate: labBiasResult.groupBAdmitRate,
                    disparityGap: labBiasResult.disparityGap,
                    overallAccuracy: labBiasResult.overallAccuracy,
                    abstainThreshold: labAbstainPct / 100,
                    guardrailSamples: GUARDRAIL_EVAL_SAMPLES,
                  };
                  return [
                    "import json",
                    `SAFETY_STATE = json.loads(${JSON.stringify(JSON.stringify(payload))})`,
                    code,
                  ].join("\n");
                }}
                runChallengeLabel="用真实 Python 评测护栏代码"
                passedLevels={state.passedPythonLevels}
                onPassLevel={(lv) =>
                  setState((prev) => ({
                    ...prev,
                    passedPythonLevels: Array.from(new Set([...prev.passedPythonLevels, lv])).sort(),
                  }))
                }
                consoleRightMeta="浏览器 Python 自动批改"
              />
            )}
          </div>
        )}

        {/* ================= ⑤ 小组汇报与终章自评 ================= */}
        {step === "report" && (
          <ReportStepShell
            courseBadge="人工智能基础 · 深度学习与大模型 · 第 9 课（终章）"
            lessonTitle="AI 边界：幻觉、偏见与安全（全课收官）"
            cards={reportCards}
            sectionLabels={[
              "幻觉拆解与核验习惯：面对 95%+ 高置信度的 AI 输出，如何建立「先查源再采信」流程？",
              "算法公平与隐私红线：为什么不能直接把学号、手机号与带偏见的历史标签喂给公开模型？",
              "十课收官感悟：学完《深度学习与大模型》全部 10 课后，你眼中真正可控、有用的 AI 是什么样？",
            ]}
            sectionPlaceholders={[
              "总结为什么高流畅度≠高准确率，并写出你们小组的查源核验清单...",
              "对比平衡重采样/分组阈值校准的纠偏效果及本地脱敏护栏的必要性...",
              "回顾从 L0 特征工程到 L9 安全护栏的演进，写下三条校园负责任使用 AI 公约...",
            ]}
            draft={state.reportDraft}
            onChangeDraft={(next) => setState((prev) => ({ ...prev, reportDraft: next }))}
            onGenerateAutoDraft={handleGenerateAutoDraft}
            quizQuestions={AI_SAFETY_QUIZ_QUESTIONS}
            quizAnswers={state.quizAnswers}
            onSelectQuizAnswer={(qid, optKey) =>
              setState((prev) => ({
                ...prev,
                quizAnswers: { ...prev.quizAnswers, [qid]: optKey },
              }))
            }
            lessonCompleted={Boolean(completed)}
            onMarkLessonComplete={onMarkComplete}
            onJumpStep={(target, subTab) => goStep(target, subTab)}
          />
        )}
      </div>

      <footer className="flex shrink-0 items-center justify-between border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-5 py-2 text-xs text-[var(--ws-color-text-tertiary)]">
        <div className="flex items-center gap-2">
          <Sparkles className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
          <span>第 9 课（终章）· 幻觉拆解、公平审计与隐私脱敏护栏全在浏览器实时演算</span>
        </div>
        <button
          type="button"
          onClick={handleResetLesson}
          className="inline-flex items-center gap-1 hover:text-[var(--ws-color-text)]"
        >
          <RotateCcw className="h-3 w-3" />
          <span>重置本课状态</span>
        </button>
      </footer>
    </div>
  );
};
