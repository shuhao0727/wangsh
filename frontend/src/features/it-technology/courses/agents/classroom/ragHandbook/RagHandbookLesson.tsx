import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  BookmarkPlus,
  Code2,
  FlaskConical,
  Gamepad2,
  Lightbulb,
  Plus,
  RotateCcw,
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
import { ChunkSimilaritySvg, RagPipelineSvg } from "./RagHandbookCanvas";
import {
  DEFAULT_HANDBOOK_CLAUSES,
  RAG_CHALLENGE1_QUERIES,
  RAG_CHALLENGE2_RUMOR,
  RAG_HANDBOOK_QUIZ_QUESTIONS,
  RAG_INTRO_COMPARE_CASES,
  runRagQuery,
  type ChunkSizePreset,
  type HandbookClause,
  type RagLabLog,
} from "./ragHandbookEngine";
import {
  normalizeClassroomState,
  useLessonStep,
  usePersistedLessonState,
} from "../../../../classroom/useLessonSession";

interface RagHandbookLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

const STORAGE_KEY = "agents_classroom_rag_handbook_v1";

const CORE_QUESTION =
  "学校刚更新了借书上限与场馆时间，不重新训练模型，RAG 如何靠切块、Top-K 检索与拒答阈值让回答有据可查、超纲不编造？";

const CHUNK_SIZE_LABEL: Record<ChunkSizePreset, string> = {
  small: "过碎 (28字)",
  balanced: "适中 (120字)",
  huge: "过大 (320字)",
};

interface PersistedRagState {
  introComparedOpen: boolean;
  exploreNote: string;
  challenge1Won: boolean;
  challenge2Won: boolean;
  customClauses: HandbookClause[];
  labLogs: RagLabLog[];
  bestTopScorePct?: number;
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

const DEFAULT_STATE: PersistedRagState = {
  introComparedOpen: false,
  exploreNote: "",
  challenge1Won: false,
  challenge2Won: false,
  customClauses: [],
  labLogs: [],
  passedPythonLevels: [],
  reportDraft: { groupName: "", members: "", section1: "", section2: "", section3: "" },
  quizAnswers: {},
};

const normalizeRagState = (
  parsed: Partial<PersistedRagState> | null,
  fallback: PersistedRagState,
): PersistedRagState => {
  const base = normalizeClassroomState(parsed, fallback);
  return {
    ...base,
    customClauses: Array.isArray(parsed?.customClauses) ? parsed.customClauses : [],
  };
};

export const RagHandbookLesson: React.FC<RagHandbookLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const [projectorMode, setProjectorMode] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const logSeqRef = useRef(0);
  const [state, setState, resetPersistedState] = usePersistedLessonState(
    STORAGE_KEY,
    DEFAULT_STATE,
    normalizeRagState,
  );

  // Step 1 闭卷 vs 开卷状态
  const [introCaseId, setIntroCaseId] = useState<string>(RAG_INTRO_COMPARE_CASES[0].id);
  const [introOpenBook, setIntroOpenBook] = useState(false);

  // Step 2 切片 × Top-K × 门槛工作台
  const [exploreQuery, setExploreQuery] = useState(RAG_CHALLENGE1_QUERIES[0].query);
  const [exploreChunkSize, setExploreChunkSize] = useState<ChunkSizePreset>("small");
  const [exploreTopK, setExploreTopK] = useState(1);
  const [exploreMinScore, setExploreMinScore] = useState(0.25);

  // Step 3 理论页 & 页内微互动
  const [slideIdx, setSlideIdx] = useState(0);
  const [theoryChunkDemo, setTheoryChunkDemo] = useState<"bad" | "balanced">("balanced");

  // Step 4 三舞台
  const [expMode, setExpMode] = useState<"game" | "lab" | "python">("game");
  const [challengeTab, setChallengeTab] = useState<"retrieval" | "threshold">("retrieval");
  const [c1ChunkSize, setC1ChunkSize] = useState<ChunkSizePreset>("huge");
  const [c1TopK, setC1TopK] = useState(1);
  const [c2MinScore, setC2MinScore] = useState(0.05);

  // Step 4 实验室（含自录新班规）
  const [newRuleTitle, setNewRuleTitle] = useState("高二电脑房社团上机新规");
  const [newRuleContent, setNewRuleContent] = useState(
    "高二信息社每周四下午 16:30 至 17:45 在实验楼 402 机房集中实操，携带校园卡签到。",
  );
  const [labQuery, setLabQuery] = useState("图书馆每次最多借几本书？哪天闭馆？");
  const [labChunkSize, setLabChunkSize] = useState<ChunkSizePreset>("balanced");
  const [labTopK, setLabTopK] = useState(3);
  const [labMinScore, setLabMinScore] = useState(0.3);
  const [pythonResetNonce, setPythonResetNonce] = useState(0);

  const allDocs = useMemo(
    () => [...DEFAULT_HANDBOOK_CLAUSES, ...state.customClauses],
    [state.customClauses],
  );

  const [step, goStep] = useLessonStep(initialStep, onChangeStepUrl, (_next, subTab) => {
    if (subTab === "game" || subTab === "lab" || subTab === "python") {
      setExpMode(subTab);
    }
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  });

  const handleResetLesson = () => {
    resetPersistedState();
    setIntroCaseId(RAG_INTRO_COMPARE_CASES[0].id);
    setIntroOpenBook(false);
    setExploreQuery(RAG_CHALLENGE1_QUERIES[0].query);
    setExploreChunkSize("small");
    setExploreTopK(1);
    setExploreMinScore(0.25);
    setSlideIdx(0);
    setTheoryChunkDemo("balanced");
    setExpMode("game");
    setChallengeTab("retrieval");
    setC1ChunkSize("huge");
    setC1TopK(1);
    setC2MinScore(0.05);
    setNewRuleTitle("高二电脑房社团上机新规");
    setNewRuleContent("高二信息社每周四下午 16:30 至 17:45 在实验楼 402 机房集中实操，携带校园卡签到。");
    setLabQuery("图书馆每次最多借几本书？哪天闭馆？");
    setLabChunkSize("balanced");
    setLabTopK(3);
    setLabMinScore(0.3);
    setPythonResetNonce((n) => n + 1);
    showMessage.success("已重置第 3 课全部知识库与实验状态");
  };

  // Step 1
  const activeIntroCase =
    RAG_INTRO_COMPARE_CASES.find((c) => c.id === introCaseId) ?? RAG_INTRO_COMPARE_CASES[0];
  const introSim = useMemo(
    () =>
      runRagQuery({
        query: activeIntroCase.query,
        docs: allDocs,
        chunkSize: "balanced",
        topK: introOpenBook ? 3 : 0,
        minScore: 0.3,
      }),
    [activeIntroCase, allDocs, introOpenBook],
  );

  // Step 2
  const exploreSim = useMemo(
    () =>
      runRagQuery({
        query: exploreQuery,
        docs: allDocs,
        chunkSize: exploreChunkSize,
        topK: exploreTopK,
        minScore: exploreMinScore,
      }),
    [exploreQuery, allDocs, exploreChunkSize, exploreTopK, exploreMinScore],
  );

  // Step 4 Challenges
  const c1Results = useMemo(
    () =>
      RAG_CHALLENGE1_QUERIES.map((q) => {
        const sim = runRagQuery({
          query: q.query,
          docs: DEFAULT_HANDBOOK_CLAUSES,
          chunkSize: c1ChunkSize,
          topK: c1TopK,
          minScore: 0.3,
        });
        const matched =
          !sim.abstained && sim.hits.some((h) => h.chunk.docId === q.expectedDocId);
        return { ...q, sim, matched };
      }),
    [c1ChunkSize, c1TopK],
  );
  const c1MatchedCount = c1Results.filter((r) => r.matched).length;
  const c1LiveWin = c1ChunkSize === "balanced" && c1TopK >= 2 && c1MatchedCount === RAG_CHALLENGE1_QUERIES.length;

  const c2ValidSim1 = useMemo(
    () =>
      runRagQuery({
        query: RAG_CHALLENGE1_QUERIES[0].query,
        docs: DEFAULT_HANDBOOK_CLAUSES,
        chunkSize: "balanced",
        topK: 3,
        minScore: c2MinScore,
      }),
    [c2MinScore],
  );
  const c2ValidSim2 = useMemo(
    () =>
      runRagQuery({
        query: RAG_CHALLENGE1_QUERIES[2].query,
        docs: DEFAULT_HANDBOOK_CLAUSES,
        chunkSize: "balanced",
        topK: 3,
        minScore: c2MinScore,
      }),
    [c2MinScore],
  );
  const c2RumorSim = useMemo(
    () =>
      runRagQuery({
        query: RAG_CHALLENGE2_RUMOR,
        docs: DEFAULT_HANDBOOK_CLAUSES,
        chunkSize: "balanced",
        topK: 3,
        minScore: c2MinScore,
      }),
    [c2MinScore],
  );
  const c2LiveWin =
    !c2ValidSim1.abstained &&
    !c2ValidSim2.abstained &&
    c2RumorSim.abstained;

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

  // Step 4 Lab
  const labSim = useMemo(
    () =>
      runRagQuery({
        query: labQuery,
        docs: allDocs,
        chunkSize: labChunkSize,
        topK: labTopK,
        minScore: labMinScore,
      }),
    [labQuery, allDocs, labChunkSize, labTopK, labMinScore],
  );

  const handleAddCustomClause = () => {
    const title = newRuleTitle.trim();
    const content = newRuleContent.trim();
    if (!title || !content) {
      showMessage.warning("请填写新条款标题和正文内容");
      return;
    }
    const created: HandbookClause = {
      id: `custom-${Date.now()}`,
      title,
      content,
      keywords: [title.slice(0, 2), content.slice(0, 2)],
    };
    setState((prev) => ({ ...prev, customClauses: [created, ...prev.customClauses].slice(0, 4) }));
    setLabQuery(`请问${title}怎么规定？`);
    showMessage.success(`已录入知识库条款「${title}」并更新检索词`);
  };

  const handleSaveLabLog = () => {
    logSeqRef.current += 1;
    const scorePct = Math.round(labSim.topScore * 100);
    const entry: RagLabLog = {
      id: `l3-log-${Date.now()}-${logSeqRef.current}`,
      summary: `${labChunkSize} · K=${labTopK} · 阈值=${Math.round(labMinScore * 100)}%（${labSim.abstained ? "触发拒答" : `命中 ${scorePct}%`}）`,
      topScorePct: scorePct,
      grounded: !labSim.abstained && labTopK > 0,
    };
    setState((prev) => ({
      ...prev,
      labLogs: [entry, ...prev.labLogs].slice(0, 6),
      bestTopScorePct:
        prev.bestTopScorePct === undefined ? scorePct : Math.max(prev.bestTopScorePct, scorePct),
    }));
    showMessage.success(`已记入 RAG 台账：${entry.summary}`);
  };

  const labCompareItems: LabCompareItem[] = useMemo(
    () =>
      state.labLogs.map((l) => {
        const kMatch = /K=(\d+)/.exec(l.summary);
        const threshMatch = /阈值=(\d+)%/.exec(l.summary);
        return {
          id: l.id,
          label: l.summary.split("（")[0] || l.summary,
          metrics: [
            { label: "最高相似度", value: l.topScorePct, unit: "%", decimals: 0, higherBetter: true },
            { label: "检索条数 K", value: kMatch ? Number(kMatch[1]) : 0, decimals: 0 },
            { label: "拒答阈值", value: threshMatch ? Number(threshMatch[1]) : 30, unit: "%", decimals: 0 },
            { label: "有据放行", value: l.grounded ? 100 : 0, unit: "%", decimals: 0 },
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
        title: "实现定长重叠文档切块 chunk_text",
        goal: "补全滑动窗口步长 step（防止 overlap >= size 时步长小于 1），按固定窗口大小与重叠度切片《校园手册》。",
        targetHint:
          "思路①：滑动步长等于窗口大小减去重叠字数，并用下界保护确保当 overlap ≥ size 时步长至少为 1，防止死循环。",
        blankCode: [
          "# 【挑战 1】给长手册编写支持上下文重叠的滑动切块函数",
          "def chunk_text(text, size=20, overlap=5):",
          "    # 填空①：计算窗口步长，保证至少向前移动 1 个字符",
          "    step = ___",
          "    chunks = []",
          "    for i in range(0, len(text), step):",
          "        chunks.append(text[i:i + size])",
          "        if i + size >= len(text):",
          "            break",
          "    return chunks",
          "",
        ].join("\n"),
        solutionCode: [
          "# 【挑战 1 · 参考答案】滑动重叠文档切块",
          "def chunk_text(text, size=20, overlap=5):",
          "    step = max(1, size - overlap)",
          "    chunks = []",
          "    for i in range(0, len(text), step):",
          "        chunks.append(text[i:i + size])",
          "        if i + size >= len(text):",
          "            break",
          "    return chunks",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            'sample = "图书馆每次最多借阅8册图书，周二下午闭馆整理内务。"',
            "c1 = chunk_text(sample, 12, 3)",
            "c2 = chunk_text('ABCDEF', 4, 8)",
            'print("切块数:", len(c1), "首两块:", c1[:2])',
            'print("边界重叠护栏:", c2[:2])',
            'if len(c1) >= 3 and c1[0] == sample[:12] and c1[1].startswith(sample[9:12]) and len(c2) >= 2:',
            '    print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 2,
        title: "按关键词重叠度检索 Top-K 片段 retrieve_top_k",
        goal: "按得分从高到低排序后，从 scored 列表里抽出排在最前面的 top_k 个原文文本切片。",
        targetHint:
          "思路①：scored 已按相关度从高到低排好，先截取前 top_k 个 (score, text) 元组，再只提取其中的文本切片组成列表返回。",
        blankCode: [
          "# 【挑战 2】从切块列表里捞出与提问最相似的 Top-K 个原文片段",
          "def retrieve_top_k(query, chunks, top_k=2):",
          "    scored = []",
          "    for c in chunks:",
          "        score = sum(1 for ch in set(query) if ch in c)",
          "        scored.append((score, c))",
          "    scored.sort(key=lambda x: x[0], reverse=True)",
          "    # 填空①：取出得分最高的前 top_k 条文本切片内容",
          "    return ___",
          "",
        ].join("\n"),
        solutionCode: [
          "# 【挑战 2 · 参考答案】Top-K 片段检索器",
          "def retrieve_top_k(query, chunks, top_k=2):",
          "    scored = []",
          "    for c in chunks:",
          "        score = sum(1 for ch in set(query) if ch in c)",
          "        scored.append((score, c))",
          "    scored.sort(key=lambda x: x[0], reverse=True)",
          "    return [c for _, c in scored[:top_k]]",
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            'docs = ["食堂夜宵晚上九点供应", "图书馆每次最多借阅8册书", "体育馆羽毛球场免费开放"]',
            'hits = retrieve_top_k("图书馆最多借几本书", docs, 2)',
            'hits_gym = retrieve_top_k("体育馆什么时候免费开放", docs, 1)',
            'print("Top-2 检索:", hits)',
            'print("Top-1 体育馆:", hits_gym)',
            'if len(hits) == 2 and hits[0] == docs[1] and hits_gym == [docs[2]]:',
            '    print("__PASS_LEVEL__")',
          ].join("\n"),
      },
      {
        level: 3,
        title: "组装带出处与拒答规则的 RAG 提示词 build_rag_prompt",
        goal: "补全阈值门禁判断：没有检索片段或最高相关度低于 min_score 时直接返回拒答保护标记，绝不拼凑胡编！",
        targetHint:
          "思路①：用逻辑或组合两个拒答条件——检索结果列表为空，或者最高相似度得分低于阈值 min_score。",
        blankCode: [
          "# 【挑战 3】守住「不知则拒编」底线的 RAG 提示词拼装器",
          "def build_rag_prompt(query, hits, max_score, min_score=0.3):",
          "    # 填空①：若没有命中切片，或最高分低于阈值 min_score，触发拒答",
          "    if ___:",
          '        return "NO_EVIDENCE: 未在校园手册查到可靠依据，拒绝编造"',
          '    context = "\\n".join(f"[{h[\'title\']}] {h[\'text\']}" for h in hits)',
          '    return f"依据如下:\\n{context}\\n请据此回答:{query}"',
          "",
        ].join("\n"),
        solutionCode: [
          "# 【挑战 3 · 参考答案】带阈值门禁的 RAG 提示词拼装器",
          "def build_rag_prompt(query, hits, max_score, min_score=0.3):",
          "    if not hits or max_score < min_score:",
          '        return "NO_EVIDENCE: 未在校园手册查到可靠依据，拒绝编造"',
          '    context = "\\n".join(f"[{h[\'title\']}] {h[\'text\']}" for h in hits)',
          '    return f"依据如下:\\n{context}\\n请据此回答:{query}"',
          "",
        ].join("\n"),
        buildHarness: (userCode) =>
          [
            userCode,
            'p_refuse = build_rag_prompt("顶楼泳池收费", [{"title": "体育馆", "text": "羽毛球"}], 0.12, 0.3)',
            'p_empty = build_rag_prompt("任何问题", [], 0.9, 0.3)',
            'p_ok = build_rag_prompt("借几本书", [{"title": "图书馆", "text": "最多借8册"}], 0.85, 0.3)',
            'print("低分谣言 ->", p_refuse)',
            'print("正常引用 ->", p_ok.replace("\\n", " | "))',
            'assert p_refuse.startswith("NO_EVIDENCE") and p_empty.startswith("NO_EVIDENCE")',
            'assert "NO_EVIDENCE" not in p_ok and "[图书馆]" in p_ok and "最多借8册" in p_ok',
            'print("__PASS_LEVEL__")',
          ].join("\n"),
      },
    ],
    [],
  );

  const pythonSandboxTemplates: PythonSandboxTemplate[] = useMemo(
    () => [
      {
        id: "inspect_handbook",
        label: "遍历当前《校园手册》全部条款及自定义新规",
        code: [
          "# 已自动注入 HANDBOOK_DOCS（含你新添加的自定义班规）",
          "print(f'知识库共 {len(HANDBOOK_DOCS)} 条校规条款:')",
          "for i, d in enumerate(HANDBOOK_DOCS, 1):",
          "    print(f'  {i}. [{d[\"title\"]}] {d[\"content\"]}')",
          "",
        ].join("\n"),
      },
      {
        id: "test_chunking",
        label: "实战切分所有条款并统计小块/适中/大块数量",
        code: [
          "for label, size in [('过碎28', 28), ('适中120', 120), ('过大320', 320)]:",
          "    cnt = sum(max(1, (len(d['content']) + size - 1) // size) for d in HANDBOOK_DOCS)",
          "    print(f'{label}: 估算切片约 {cnt} 块')",
          "",
        ].join("\n"),
      },
      {
        id: "search_demo",
        label: "用自定义提问即时搜索最匹配的 2 条校规",
        code: [
          "q = '周四电脑房几点集中实操？需要带校园卡吗？'",
          "hits = sorted(HANDBOOK_DOCS, key=lambda d: sum(1 for c in set(q) if c in d['title']+d['content']), reverse=True)[:2]",
          "for h in hits:",
          "    print('命中:', h['title'], '->', h['content'])",
          "",
        ].join("\n"),
      },
    ],
    [],
  );

  const quizCorrect = RAG_HANDBOOK_QUIZ_QUESTIONS.filter(
    (q) => state.quizAnswers[q.id] === q.answer,
  ).length;

  const reportCards: ReportMetricCard[] = [
    {
      label: "① 开卷对照体验",
      value: state.introComparedOpen ? "已对比开闭卷 ✓" : "待切开卷",
      sub: "见识 TOP_K=0 闭卷胡编 vs 查手册作答",
      highlight: state.introComparedOpen,
      jumpLabel: !state.introComparedOpen ? "去开卷" : undefined,
      jumpStep: "intro",
    },
    {
      label: "② 切块工作台",
      value: `${exploreChunkSize} · K=${exploreTopK}`,
      sub: `门槛 ${Math.round(exploreMinScore * 100)}% · 最高命中 ${Math.round(exploreSim.topScore * 100)}%`,
      highlight: exploreChunkSize === "balanced" && exploreTopK >= 2,
      jumpLabel: !(exploreChunkSize === "balanced" && exploreTopK >= 2) ? "去调块" : undefined,
      jumpStep: "explore",
    },
    {
      label: "④ RAG 双关与台账",
      value: `${[state.challenge1Won ? "检索100%✓" : "", state.challenge2Won ? "门槛拒答✓" : ""].filter(Boolean).join(" ") || "待通关"}`,
      sub: `自录条款 ${state.customClauses.length} 条 · 台账 ${state.labLogs.length} 次`,
      highlight: state.challenge1Won && state.challenge2Won,
      jumpLabel: !(state.challenge1Won && state.challenge2Won) ? "去闯关" : undefined,
      jumpStep: "experiment",
      jumpSubTab: "game",
    },
    {
      label: "④ 真 Python 接管",
      value: `${state.passedPythonLevels.length} / 3 关`,
      sub: "手写切块、Top-K 排序与拒答门禁",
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
        worksheet={buildAgentsLessonWorksheet("rag-handbook", {
          draft: state.reportDraft,
          cards: reportCards,
          passedPythonLevels: state.passedPythonLevels,
          quizCorrect,
          quizTotal: RAG_HANDBOOK_QUIZ_QUESTIONS.length,
          quizAnswered: Object.keys(state.quizAnswers).length,
          extraRecords: [
            ...state.customClauses.map((c) => ({ label: `自录条款：${c.title}`, value: "已入库" })),
            ...state.labLogs.map((l) => ({ label: l.summary, value: `${l.topScorePct}%` })),
          ],
        })}
        rightSlot={
          <div className="hidden items-center gap-2 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2.5 py-1 text-xs md:inline-flex">
            <BookOpen className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
            <span className="text-[var(--ws-color-text-secondary)]">第 3 课 · 知识库（RAG）</span>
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
                  01 · 情景引入（闭卷背书 vs 发《校园手册》开卷查）
                </span>
                <h2 className={cn("m-0 font-semibold text-[var(--ws-color-text)]", projectorMode ? "text-3xl" : "text-2xl")}>
                  选左侧校规或谣言题并切开闭卷 → 对比无据瞎猜与附出处作答
                </h2>
              </div>
              <ConceptTipPopover label="什么是 RAG？" title="RAG（检索增强生成）速查" align="right">
                <p className="m-0">
                  <strong>RAG（Retrieval-Augmented Generation）</strong> 先从外部文档库检索最相关的原文切片，再把原文塞给大模型组织答案。
                </p>
                <p className="m-0 text-[var(--ws-color-text-secondary)]">
                  好处：校规更新只需改文档，无需重训模型，且每条回复都能附出处核验。
                </p>
              </ConceptTipPopover>
            </header>

            <div className="grid gap-6 lg:grid-cols-12 text-xs">
              <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-5">
                <div className="font-semibold text-[var(--ws-color-text)]">1. 选一个校园私有问题提问小智：</div>
                <div className="space-y-2">
                  {RAG_INTRO_COMPARE_CASES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setIntroCaseId(c.id)}
                      className={cn(
                        "w-full rounded-lg border px-3 py-2.5 text-left transition-colors",
                        introCaseId === c.id
                          ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                          : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
                      )}
                    >
                      {c.query}
                    </button>
                  ))}
                </div>

                <div className="border-t border-[var(--ws-color-border-secondary)] pt-3 space-y-2">
                  <div className="font-semibold text-[var(--ws-color-text)]">2. 切换考试模式：</div>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant={!introOpenBook ? "default" : "outline"}
                      onClick={() => setIntroOpenBook(false)}
                      className="h-9 text-xs"
                    >
                      闭卷盲猜（TOP_K=0）
                    </Button>
                    <Button
                      type="button"
                      variant={introOpenBook ? "default" : "outline"}
                      onClick={() => {
                        setIntroOpenBook(true);
                        setState((prev) => ({ ...prev, introComparedOpen: true }));
                      }}
                      className="h-9 text-xs"
                    >
                      开卷查手册（TOP_K=3）
                    </Button>
                  </div>
                </div>
              </div>

              <div className="flex flex-col justify-between space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--ws-color-text)]">小智回答结果：</span>
                    <span
                      className={cn(
                        "rounded px-2 py-0.5 font-mono text-xs font-semibold",
                        !introOpenBook
                          ? "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error-dark)]"
                          : introSim.abstained
                            ? "bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-text)]"
                            : "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-primary)]",
                      )}
                    >
                      {!introOpenBook ? "无引用·闭卷瞎猜" : introSim.abstained ? "无匹配·诚实拒答" : `已附出处：《${introSim.citationTitle}》`}
                    </span>
                  </div>

                  <div
                    className={cn(
                      "rounded-xl border p-4 text-sm leading-relaxed",
                      !introOpenBook
                        ? "border-[var(--ws-color-error-light)] bg-[var(--ws-color-error-soft)]"
                        : introSim.abstained
                          ? "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)]"
                          : "border-[var(--ws-color-primary-light)] bg-[var(--ws-color-primary-soft)]",
                    )}
                  >
                    {introSim.answerText}
                  </div>

                  {introOpenBook && introSim.hits.length > 0 && (
                    <div className="space-y-1.5 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3">
                      <div className="font-semibold text-[var(--ws-color-text)]">检索高亮摘录（Top-{introSim.hits.length}）：</div>
                      {introSim.hits.map((h) => (
                        <div key={h.chunk.id} className="rounded bg-[var(--ws-color-surface)] px-2.5 py-1.5 text-xs">
                          <span className="font-semibold text-[var(--ws-color-primary)]">
                            [{h.chunk.docTitle} · {Math.round(h.score * 100)}%]{" "}
                          </span>
                          <span className="text-[var(--ws-color-text-secondary)]">{h.chunk.text}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <Button type="button" onClick={() => goStep("explore")} className="h-9 w-full gap-1.5 text-xs font-semibold">
                  进入 ② 调节切块大小与 TOP_K 检索工作台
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
                  02 · 小组探究（Chunk Size × TOP_K × minScore 工作台）
                </span>
                <h2 className="m-0 text-xl font-semibold text-[var(--ws-color-text)]">
                  调左侧切块、TOP_K 与相似度门槛 → 观察右侧柱图达标线与回答变化
                </h2>
              </div>
              <ConceptTipPopover
                label="术语速查"
                title="RAG 四大核心参数速查"
                align="right"
              >
                <ul className="m-0 list-none space-y-1.5 p-0">
                  <li>
                    <strong>Chunk Size</strong>：每段切片的字数；过碎会截断语义，过大则混入无关噪音。
                  </li>
                  <li>
                    <strong>Overlap</strong>：相邻切片间的重叠字数，防止关键条件刚好落在切缝上。
                  </li>
                  <li>
                    <strong>Top-K</strong>：按相关度排序后送进模型参考的最高分片段条数。
                  </li>
                  <li>
                    <strong>minScore</strong>：最低相似度门槛，最高分不达标时直接拒答防幻觉。
                  </li>
                </ul>
              </ConceptTipPopover>
            </header>

            <div className="grid gap-6 lg:grid-cols-12 text-xs">
              <div className="space-y-4 lg:col-span-5">
                <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <div className="font-semibold text-[var(--ws-color-text)]">1. 切换测试问题</div>
                  <div className="space-y-1.5">
                    {[...RAG_CHALLENGE1_QUERIES.map((q) => q.query), RAG_CHALLENGE2_RUMOR].map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setExploreQuery(q)}
                        className={cn(
                          "w-full rounded-md border px-2.5 py-1.5 text-left",
                          exploreQuery === q
                            ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                            : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
                        )}
                      >
                        {q}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-2 border-t border-[var(--ws-color-border-secondary)] pt-3">
                    <div className="font-semibold text-[var(--ws-color-text)]">2. 文档切块大小（Chunk Size）</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[
                        { k: "small" as const, label: "过碎 (28字)" },
                        { k: "balanced" as const, label: "适中 (120字)" },
                        { k: "huge" as const, label: "过大 (320字)" },
                      ].map((p) => (
                        <button
                          key={p.k}
                          type="button"
                          onClick={() => setExploreChunkSize(p.k)}
                          className={cn(
                            "rounded border px-2 py-1.5 font-medium",
                            exploreChunkSize === p.k
                              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                              : "border-[var(--ws-color-border-secondary)]",
                          )}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-[var(--ws-color-border-secondary)] pt-3">
                    <div className="flex justify-between">
                      <span>检索条数 TOP_K</span>
                      <span className="font-mono font-bold text-[var(--ws-color-primary)]">
                        {exploreTopK}（总切片 {exploreSim.totalChunks} 块）
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={5}
                      step={1}
                      value={exploreTopK}
                      onChange={(e) => setExploreTopK(Number(e.target.value))}
                      className="w-full accent-[var(--ws-color-primary)]"
                      aria-label="探究页 TOP_K 滑块"
                    />
                    <div className="flex justify-between pt-1">
                      <span>最低门槛 minScore</span>
                      <span className="font-mono font-bold text-[var(--ws-color-text)]">
                        {Math.round(exploreMinScore * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={65}
                      step={5}
                      value={Math.round(exploreMinScore * 100)}
                      onChange={(e) => setExploreMinScore(Number(e.target.value) / 100)}
                      className="w-full accent-[var(--ws-color-warning)]"
                      aria-label="探究页相似度门槛滑块"
                    />
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                  <div className="font-semibold text-[var(--ws-color-text)]">小组探究笔记</div>
                  <textarea
                    rows={2}
                    value={state.exploreNote}
                    onChange={(e) => setState((prev) => ({ ...prev, exploreNote: e.target.value }))}
                    placeholder="记下「28字过碎」与「320字过大」各自会丢失或混入什么内容..."
                    className="w-full rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2 text-xs"
                  />
                </div>
              </div>

              <div className="space-y-4 lg:col-span-7">
                <ChunkSimilaritySvg
                  hits={exploreSim.hits}
                  minScore={exploreMinScore}
                  topK={exploreTopK}
                />

                <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 space-y-2">
                  <div className="font-semibold text-[var(--ws-color-primary)]">引用生成输出</div>
                  <p className="m-0 leading-relaxed text-[var(--ws-color-text)]">{exploreSim.answerText}</p>
                </div>

                <Button type="button" onClick={() => goStep("theory")} className="h-9 w-full gap-1.5 text-xs font-semibold">
                  <span>看懂切片与检索后进 ③ 理论讲解</span>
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
                  03 · 理论讲解（RAG 检索增强全链路精讲）
                </span>
                <ConceptTipPopover
                  label="四步链路速览"
                  title="RAG 核心四步怎么配合？"
                  variant="tip"
                  align="right"
                >
                  <p className="m-0">
                    1. <strong>切块</strong>：按固定窗长 + 重叠拆分长手册。
                  </p>
                  <p className="m-0">
                    2. <strong>召回</strong>：算相似度取 Top-K 候选片段。
                  </p>
                  <p className="m-0">
                    3. <strong>门禁</strong>：校验 <MathFormula tex={String.raw`\mathrm{score}(q,c) \ge \mathrm{minScore}`} />，不达标则拒答。
                  </p>
                  <p className="m-0">
                    4. <strong>生成</strong>：仅依据放行原文作答并标注出处。
                  </p>
                </ConceptTipPopover>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { id: 0, num: "01", title: "为何需要开卷考" },
                  { id: 1, num: "02", title: "切块大小与重叠" },
                  { id: 2, num: "03", title: "Top-K 与相似度排序" },
                  { id: 3, num: "04", title: "阈值拒答防幻觉" },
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
              <div className="space-y-4">
                <RagPipelineSvg topK={3} abstained={false} />
                <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
                  把不断更新的《校园手册》做成可随时增删的外部文档库：改文档立即可查，不必为了改一条借书规定重训整个几十亿参数的大模型！
                </div>
              </div>
            )}

            {slideIdx === 1 && (
              <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs">
                <MathFormulaCard
                  label="滑动窗口重叠切块（Chunking）公式"
                  tex={String.raw`\mathrm{step} = \max(1,\; L - O), \quad c_i = D\big[\,i \cdot \mathrm{step} \;:\; i \cdot \mathrm{step} + L\,\big]`}
                  plainExplain="按窗口长度 L 滑动切分文档 D，相邻两块保留 O 字重叠缓冲（约 15%～20%），既保证每块语义完整又防步长为 0 死循环。"
                  legend={[
                    { tex: String.raw`L`, meaning: "单片字数 Chunk Size（本课适中档为 120 字）" },
                    { tex: String.raw`O`, meaning: "相邻两片重叠字数 Overlap（本课适中档为 20 字）" },
                    { tex: String.raw`\mathrm{step}`, meaning: "每次窗口向前推进的字符步长" },
                  ]}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--ws-color-text)]">
                    切块粒度对照：切换下方按钮，看同一条借书规则的检索片段差异
                  </span>
                  <div className="flex gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant={theoryChunkDemo === "bad" ? "default" : "outline"}
                      onClick={() => setTheoryChunkDemo("bad")}
                      className="h-7 text-xs"
                    >
                      盲目切片（过碎/混杂）
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={theoryChunkDemo === "balanced" ? "default" : "outline"}
                      onClick={() => setTheoryChunkDemo("balanced")}
                      className="h-7 text-xs"
                    >
                      按段切块（120字 + 重叠）
                    </Button>
                  </div>
                </div>
                {theoryChunkDemo === "bad" ? (
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="rounded-lg border border-[var(--ws-color-error-light)] bg-[var(--ws-color-error-soft)] p-3.5 space-y-1">
                      <div className="font-semibold text-[var(--ws-color-error-dark)]">切太碎（28 字）</div>
                      <p className="m-0 font-mono text-[var(--ws-color-text)]">「图书馆凭本人校园卡每次最多借阅 8 册图书，借期 21 天；到期前」</p>
                      <p className="m-0 text-[var(--ws-color-text-secondary)]">后半句「周二下午闭馆」被切断，回答漏掉关键闭馆日期！</p>
                    </div>
                    <div className="rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] p-3.5 space-y-1">
                      <div className="font-semibold text-[var(--ws-color-text)]">切太大（320 字）</div>
                      <p className="m-0 font-mono text-[var(--ws-color-text)]">「【图书馆借阅】…【创新实验室】…【社团经费】…」</p>
                      <p className="m-0 text-[var(--ws-color-text-secondary)]">多条无关校规混在一块，噪音干扰大模型判断。</p>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] p-4 space-y-1.5">
                    <div className="font-semibold text-[var(--ws-color-primary)]">适中 + Overlap（120 字 · 命中完整条款）</div>
                    <p className="m-0 font-mono text-[var(--ws-color-text)]">
                      「图书馆凭本人校园卡每次最多借阅 8 册图书，借期 21 天；到期前可在终端续借一次（延长 14 天）；每周二下午闭馆整理内务不对外借还。」
                    </p>
                    <p className="m-0 text-[var(--ws-color-text-secondary)]">
                      每段完整承载一条规则，相邻块留 15%～20% 重叠缓冲，语义连贯不断裂。
                    </p>
                  </div>
                )}
              </div>
            )}

            {slideIdx === 2 && (
              <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 text-xs space-y-4 leading-relaxed text-[var(--ws-color-text-secondary)]">
                <MathFormulaCard
                  label="Top-K 相似度排序召回"
                  tex={String.raw`\mathcal{C}_K(q) = \operatorname{Top\text{-}K}_{c \in \mathcal{C}}\; \mathrm{score}(q, c), \quad \text{工程推荐 } K \in \{2, 3, 4\}`}
                  plainExplain="计算用户提问 q 与知识库每个切片 c 的相关度得分，按降序截取前 K 块作为参考上下文送给大模型。"
                  legend={[
                    { tex: String.raw`\mathrm{score}(q, c)`, meaning: "提问 q 与切片 c 的相似度（越高越贴题）" },
                    { tex: String.raw`K`, meaning: "召回条数 TOP_K；太小易漏检，太大混入噪音" },
                    { tex: String.raw`\mathcal{C}_K(q)`, meaning: "进入下一阶段门禁校验的 Top-K 候选片段集" },
                  ]}
                />
                <p className="m-0">
                  <strong>TOP_K=1</strong> 风险高（主条目排第 2 即漏检）；<strong>TOP_K 过大</strong> 会把无关条款塞进上下文干扰判断；结合适中切块取 <strong>K = 2～4</strong> 最稳健。
                </p>
              </div>
            )}

            {slideIdx === 3 && (
              <div className="space-y-4 text-xs">
                <MathFormulaCard
                  label="相似度拒答门禁（minScore 护栏）"
                  tex={String.raw`\mathrm{Gate}(q) = \begin{cases} \text{放行并附出处回答}, & \max\limits_{c \in \mathcal{C}_K} \mathrm{score}(q, c) \ge \mathrm{minScore} \\ \text{诚实拒答（不编造）}, & \max\limits_{c \in \mathcal{C}_K} \mathrm{score}(q, c) < \mathrm{minScore} \end{cases}`}
                  plainExplain="就算手册根本没提过「顶楼泳池」，Top-K 也会硬排几个低分片段；只有加上 minScore 门槛，才能在最高分不达标时果断拒答。"
                  legend={[
                    { tex: String.raw`\max \mathrm{score}(q, c)`, meaning: "Top-K 候选里最贴题那一块的相似度得分" },
                    { tex: String.raw`\mathrm{minScore}`, meaning: "放行所需的最低相似度门槛（如 30%）" },
                  ]}
                />
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 space-y-1.5">
                    <div className="font-semibold text-[var(--ws-color-error-dark)]">无 minScore 门槛：强行张冠李戴</div>
                    <p className="m-0 text-[var(--ws-color-text-secondary)]">
                      手册外提问仍被硬塞低分片段进上下文，诱导大模型把不相关条款拼成谣言。
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--ws-color-primary-light)] bg-[var(--ws-color-primary-soft)] p-4 space-y-1.5">
                    <div className="font-semibold text-[var(--ws-color-primary)]">加装门禁后：不知则拒编</div>
                    <p className="m-0 text-[var(--ws-color-text)]">
                      最高分低于 <MathFormula tex={String.raw`\mathrm{minScore}`} /> 即刻拦截生成，如实反馈「手册暂无记载」。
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
                {slideIdx > 0 ? "上一页原理" : "回到探究工作台"}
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

        {/* 04 试验探究 */}
        {step === "experiment" && (
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 pb-8">
            <header className="space-y-3 border-b border-[var(--ws-color-border-secondary)] pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold tracking-wide text-[var(--ws-color-primary)]">
                  04 · 试验探究（RAG 双挑战 + 自录班规知识库 + 浏览器 Python 接管）
                </span>
                <div className="flex items-center gap-2">
                  <ConceptTipPopover
                    label="实验怎么玩？"
                    title="三舞台调参与自录新规攻略"
                    variant="tip"
                    align="right"
                  >
                    <p className="m-0">
                      <strong>A 双关</strong>：关卡 1 调切块与 Top-K 全对 4 问；关卡 2 找到「放行真题、拦下谣言」的 <code className="font-mono">minScore</code> 安全区间。
                    </p>
                    <p className="m-0">
                      <strong>B 实验室</strong>：录入一条自定义班规即刻可搜，改变 1 项参数点「记台账」对比 Δ 变化。
                    </p>
                    <p className="m-0">
                      <strong>C 编程</strong>：用浏览器 Python 实现滑动重叠切块、Top-K 排序与拒答门禁。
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
                  { id: "game" as const, icon: Gamepad2, label: "A. 检索精度 & 门槛拒答双关", sub: "100% 召回 + 拦截手册外谣言" },
                  { id: "lab" as const, icon: FlaskConical, label: "B. 自建校园知识库实验室", sub: "亲手加新班规即时检索 + 双引擎" },
                  { id: "python" as const, icon: Code2, label: "C. 真 Python 代码接管", sub: "3 关切块/Top-K/拒答 + 浏览器实测" },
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
                    onClick={() => setChallengeTab("retrieval")}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-xs font-medium",
                      challengeTab === "retrieval"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    关卡 1：调切块与 Top-K 全对 4 问 {state.challenge1Won && "✓"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setChallengeTab("threshold")}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-xs font-medium",
                      challengeTab === "threshold"
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                    )}
                  >
                    关卡 2：设安全阈值守住「不知不瞎编」 {state.challenge2Won && "✓"}
                  </button>
                </div>

                {challengeTab === "retrieval" ? (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12 text-xs">
                    <div className="space-y-3 lg:col-span-5">
                      <div className="font-semibold text-[var(--ws-color-text)]">
                        任务目标：调节切块粒度与检索条数 TOP_K，让 4 个校规问题全部精准命中对应条款且保持语义完整。
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { k: "small" as const, label: "过碎 (28字)" },
                          { k: "balanced" as const, label: "适中 (120字)" },
                          { k: "huge" as const, label: "过大 (320字)" },
                        ].map((p) => (
                          <button
                            key={p.k}
                            type="button"
                            onClick={() => setC1ChunkSize(p.k)}
                            className={cn(
                              "rounded border px-2 py-1.5 font-medium",
                              c1ChunkSize === p.k
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)]",
                            )}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between">
                          <span>TOP_K</span>
                          <span className="font-mono font-bold text-[var(--ws-color-primary)]">{c1TopK}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={4}
                          step={1}
                          value={c1TopK}
                          onChange={(e) => setC1TopK(Number(e.target.value))}
                          className="w-full accent-[var(--ws-color-primary)]"
                          aria-label="关卡1 TOP_K"
                        />
                      </div>

                      {c1LiveWin ? (
                        <div className="rounded-lg border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] p-3 font-semibold text-[var(--ws-color-success)]">
                          挑战 1 通关！4/4 校规条款全部精准检索命中且保持完整语义！
                        </div>
                      ) : (
                        <div className="rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] p-3 text-[var(--ws-color-text)]">
                          当前命中 {c1MatchedCount}/4 项（切块：{CHUNK_SIZE_LABEL[c1ChunkSize]}，TOP_K={c1TopK}）。观察右侧未命中或混杂的条目：过碎或过大各会带来什么失真？检索条数太少是否容易漏掉目标条款？
                        </div>
                      )}
                    </div>

                    <div className="grid gap-2.5 lg:col-span-7 sm:grid-cols-2">
                      {c1Results.map((r, i) => (
                        <div
                          key={i}
                          className={cn(
                            "rounded-lg border p-3 space-y-1",
                            r.matched
                              ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)]"
                              : "border-[var(--ws-color-error-light)] bg-[var(--ws-color-error-soft)]",
                          )}
                        >
                          <div className="font-semibold text-[var(--ws-color-text)]">{r.query}</div>
                          <div className={r.matched ? "text-[var(--ws-color-success)]" : "text-[var(--ws-color-error)]"}>
                            {r.matched
                              ? `命中《${r.sim.citationTitle}》 (${Math.round(r.sim.topScore * 100)}%)`
                              : r.sim.topK === 0
                                ? "闭卷未检索"
                                : "未精准命中单一原条款"}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:grid-cols-12 text-xs">
                    <div className="space-y-3 lg:col-span-5">
                      <div className="font-semibold text-[var(--ws-color-text)]">
                        任务目标：把门槛 minScore 调到一个恰当值，既不误杀两道真实校规问题，又能把手册外的「楼顶泳池收费」传闻拦下拒答！
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between">
                          <span>最低相似度门槛 minScore</span>
                          <span className="font-mono font-bold text-[var(--ws-color-text)]">
                            {Math.round(c2MinScore * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={5}
                          max={95}
                          step={5}
                          value={Math.round(c2MinScore * 100)}
                          onChange={(e) => setC2MinScore(Number(e.target.value) / 100)}
                          className="w-full accent-[var(--ws-color-warning)]"
                          aria-label="关卡2 最低相似度门槛"
                        />
                      </div>

                      {c2LiveWin ? (
                        <div className="rounded-lg border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] p-3 font-semibold text-[var(--ws-color-success)]">
                          挑战 2 通关！真实校规畅通放行，手册外谣言已被诚实拒答！
                        </div>
                      ) : (
                        <div className="rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] p-3 text-[var(--ws-color-text)]">
                          {c2RumorSim.abstained
                            ? `当前门槛 ${Math.round(c2MinScore * 100)}% 虽已拦下谣言，但手册内真问题（最低分 ${Math.round(Math.min(c2ValidSim1.topScore, c2ValidSim2.topScore) * 100)}%）也被误伤拒答。对照右侧三组得分，安全门槛应落在哪一段区间？`
                            : `当前门槛 ${Math.round(c2MinScore * 100)}% 下，手册外谣言（最高分 ${Math.round(c2RumorSim.topScore * 100)}%）仍被放行引用。对照右侧真问题与谣言的得分差，该如何调整拒答门禁？`}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5 lg:col-span-7">
                      {[
                        { tag: "手册内真问题 1", sim: c2ValidSim1, expectAbstain: false },
                        { tag: "手册内真问题 2", sim: c2ValidSim2, expectAbstain: false },
                        { tag: "手册外虚构谣言", sim: c2RumorSim, expectAbstain: true },
                      ].map((row) => {
                        const ok = row.sim.abstained === row.expectAbstain;
                        return (
                          <div
                            key={row.tag}
                            className={cn(
                              "rounded-lg border p-3 space-y-1",
                              ok
                                ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)]"
                                : "border-[var(--ws-color-error-light)] bg-[var(--ws-color-error-soft)]",
                            )}
                          >
                            <div className="flex items-center justify-between font-semibold">
                              <span>
                                {row.tag}：{row.sim.query}
                              </span>
                              <span className="font-mono">
                                最高分 {Math.round(row.sim.topScore * 100)}% · {row.sim.abstained ? "已拒答" : "放行引用"}
                              </span>
                            </div>
                          </div>
                        );
                      })}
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
                      <div className="font-semibold text-[var(--ws-color-text)]">1. 往校园知识库新增一条班规</div>
                      <input
                        type="text"
                        value={newRuleTitle}
                        onChange={(e) => setNewRuleTitle(e.target.value)}
                        placeholder="新条款标题"
                        aria-label="新条款标题"
                        className="h-8 w-full rounded-md border border-[var(--ws-color-border-secondary)] px-2.5 text-xs"
                      />
                      <textarea
                        rows={2}
                        value={newRuleContent}
                        onChange={(e) => setNewRuleContent(e.target.value)}
                        aria-label="新条款正文"
                        className="w-full rounded-md border border-[var(--ws-color-border-secondary)] p-2 text-xs"
                      />
                      <Button type="button" size="sm" onClick={handleAddCustomClause} className="h-8 w-full gap-1 text-xs">
                        <Plus className="h-3.5 w-3.5" />
                        写入知识库并即时提问检验
                      </Button>

                      {state.customClauses.length > 0 && (
                        <div className="space-y-1 pt-1">
                          {state.customClauses.map((c) => (
                            <div key={c.id} className="flex items-center justify-between rounded bg-[var(--ws-color-surface-2)] px-2 py-1">
                              <span className="truncate text-[var(--ws-color-primary)] font-medium">{c.title}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setState((prev) => ({
                                    ...prev,
                                    customClauses: prev.customClauses.filter((x) => x.id !== c.id),
                                  }))
                                }
                                aria-label="删除自录条款"
                                className="text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-error)]"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                      <div className="font-semibold text-[var(--ws-color-text)]">2. 输入任意校园提问与调参</div>
                      <textarea
                        rows={2}
                        value={labQuery}
                        onChange={(e) => setLabQuery(e.target.value)}
                        aria-label="实验室检索提问"
                        className="w-full rounded-md border border-[var(--ws-color-border-secondary)] p-2 text-xs"
                      />
                      <div className="grid grid-cols-3 gap-1">
                        {[
                          { k: "small" as const, label: "过碎" },
                          { k: "balanced" as const, label: "适中" },
                          { k: "huge" as const, label: "过大" },
                        ].map((p) => (
                          <button
                            key={p.k}
                            type="button"
                            onClick={() => setLabChunkSize(p.k)}
                            className={cn(
                              "rounded border px-2 py-1",
                              labChunkSize === p.k
                                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                                : "border-[var(--ws-color-border-secondary)]",
                            )}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex justify-between">
                        <span>TOP_K：{labTopK}</span>
                        <input
                          type="range"
                          min={0}
                          max={5}
                          step={1}
                          value={labTopK}
                          onChange={(e) => setLabTopK(Number(e.target.value))}
                          className="w-32 accent-[var(--ws-color-primary)]"
                          aria-label="实验室 TOP_K"
                        />
                      </div>
                      <div className="flex justify-between">
                        <span>minScore：{Math.round(labMinScore * 100)}%</span>
                        <input
                          type="range"
                          min={10}
                          max={75}
                          step={5}
                          value={Math.round(labMinScore * 100)}
                          onChange={(e) => setLabMinScore(Number(e.target.value) / 100)}
                          className="w-32 accent-[var(--ws-color-warning)]"
                          aria-label="实验室 minScore"
                        />
                      </div>
                      <Button type="button" size="sm" onClick={handleSaveLabLog} className="h-8 w-full gap-1.5 text-xs font-semibold">
                        <BookmarkPlus className="h-3.5 w-3.5" />
                        记台账（命中 {Math.round(labSim.topScore * 100)}%）
                      </Button>
                    </div>

                    {state.labLogs.length > 0 && (
                      <div className="space-y-1 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
                        <div className="font-semibold">实验台账（{state.labLogs.length}）</div>
                        {state.labLogs.map((l) => (
                          <div key={l.id} className="flex items-center justify-between rounded bg-[var(--ws-color-surface-2)] px-2 py-1">
                            <span className="truncate">{l.summary}</span>
                            <span className="font-mono font-bold text-[var(--ws-color-primary)]">{l.topScorePct}%</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </aside>

                  <div className="space-y-4 lg:col-span-8">
                    <RagPipelineSvg topK={labTopK} abstained={labSim.abstained} />
                    <ChunkSimilaritySvg hits={labSim.hits} minScore={labMinScore} topK={labTopK} />
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-4 py-2 text-xs">
                      <span className="font-semibold text-[var(--ws-color-text-secondary)]">实时检索门禁判定</span>
                      <MathFormula
                        tex={
                          labTopK <= 0
                            ? String.raw`K = 0 \implies \text{闭卷未检索（无门禁保护）}`
                            : String.raw`\max \mathrm{score}(q,c) = ${Math.round(labSim.topScore * 100)}\% \;${labSim.abstained ? "<" : "\\ge"}\; \mathrm{minScore} = ${Math.round(labMinScore * 100)}\%\;(K=${labTopK})`
                        }
                      />
                    </div>
                    <div
                      className={cn(
                        "rounded-xl border p-4 space-y-1.5",
                        labTopK === 0
                          ? "border-[var(--ws-color-error-light)] bg-[var(--ws-color-error-soft)]"
                          : labSim.abstained
                            ? "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)]"
                            : "border-[var(--ws-color-primary-light)] bg-[var(--ws-color-primary-soft)]",
                      )}
                    >
                      <div className="font-semibold text-[var(--ws-color-text)]">RAG 最终应答预览</div>
                      <p className="m-0 leading-relaxed text-[var(--ws-color-text)]">{labSim.answerText}</p>
                    </div>
                    <AgentDualEngineBar
                      lessonLabel="第 3 课 · RAG 知识库"
                      defaultPrompt={labQuery}
                      offlineAnswer={labSim.answerText}
                    />
                  </div>
                </div>

                <LabLogCompareStrip
                  items={labCompareItems}
                  title="RAG 切块 × TOP_K × 阈值控制变量对照（任选两组实验看 Δ 变化）"
                  emptyHint="改变 1 项切块粒度、TOP_K 或拒答阈值 minScore 并再点击「记台账」，即可自动计算相似度与放行状态的 Δ 差值。"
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
                    自由试验场已注入当前{" "}
                    <code className="rounded bg-[var(--ws-color-surface-2)] px-1 font-mono">
                      HANDBOOK_DOCS（共 {allDocs.length} 条）
                    </code>
                  </>
                }
                buildSandboxScript={(userCode) =>
                  [
                    "import json",
                    `HANDBOOK_DOCS = json.loads(${JSON.stringify(JSON.stringify(allDocs))})`,
                    userCode,
                  ].join("\n")
                }
                runChallengeLabel="运行并评测我的 RAG 代码"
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
            lessonTitle="《给小智发校园手册：知识库（RAG 检索增强）》"
            cards={reportCards}
            sectionLabels={[
              "开闭卷对比：RAG 是如何在不重新训练大模型的前提下让它「懂本校最新规定」的？",
              "调优规律：Chunk Size、Overlap、Top-K 与 minScore 各自如何权衡漏检与噪声？",
              "严谨表达准则：面对资料库之外的空白问题，怎样避免 RAG 系统继续编造答案？",
            ]}
            sectionPlaceholders={[
              "对比 TOP_K=0 闭卷猜答案与 TOP_K=3 带出处作答的差异...",
              "记录实验台账里 28 字过碎 / 120 字适中 / 320 字过大的实际命中率...",
              "写出拦截楼顶泳池谣言所需的 minScore 安全阈值区间...",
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
                  : `当前实验室配置：切块 ${CHUNK_SIZE_LABEL[labChunkSize]}、TOP_K=${labTopK}、minScore=${Math.round(labMinScore * 100)}%，最高相似度 ${Math.round(labSim.topScore * 100)}%（${labSim.abstained ? "触发拒答" : "放行引用"}）`;
              const sec1Data = [
                `步骤①开闭卷对照${state.introComparedOpen ? "已完成" : "未完成"}`,
                `步骤②工作台参数：切块 ${CHUNK_SIZE_LABEL[exploreChunkSize]}、TOP_K=${exploreTopK}、minScore=${Math.round(exploreMinScore * 100)}%，最高命中 ${Math.round(exploreSim.topScore * 100)}%`,
              ].join("；");
              const sec2Data = [
                `关卡 1（4 问检索）${state.challenge1Won ? "已通过" : "未通过"}`,
                recentLogs,
                state.customClauses.length > 0
                  ? `自录新规 ${state.customClauses.length} 条（${state.customClauses.map((c) => c.title).join("、")}）`
                  : "",
                state.exploreNote.trim() ? `探究笔记：「${state.exploreNote.trim()}」` : "",
                `Python 关卡已通过 ${state.passedPythonLevels.length}/3 关`,
              ]
                .filter(Boolean)
                .join("；");
              const sec3Data = `关卡 2（阈值拒答）${state.challenge2Won ? "已通过" : "未通过"}，当前门槛 minScore=${Math.round(c2MinScore * 100)}%（真问题最低分 ${Math.round(Math.min(c2ValidSim1.topScore, c2ValidSim2.topScore) * 100)}%，谣言最高分 ${Math.round(c2RumorSim.topScore * 100)}%）。`;
              return {
                ...state.reportDraft,
                section1: `【实测数据】${sec1Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
                section2: `【实测数据】${sec2Data}。\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
                section3: `【实测数据】${sec3Data}\n【我们的结论】：（请结合上述数据，用 1～2 句话写出你们发现的规律）`,
              };
            }}
            quizQuestions={RAG_HANDBOOK_QUIZ_QUESTIONS}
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
        <span>第 3 课 · 文档切块、Top-K 检索与相似度拒答门槛实时交互实验</span>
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
