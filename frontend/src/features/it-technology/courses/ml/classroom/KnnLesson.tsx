import React, { useEffect, useMemo, useRef, useState } from "react";
import { Database, Download, RotateCcw, Upload } from "lucide-react";
import { showMessage } from "@/lib/toast";
import { useOptionalAuth } from "@hooks/useAuth";
import { knnApi, type BatchSummary } from "@/services/knn";
import {
  BUILTIN_CLASS_SAMPLES,
  DIMENSION_META,
  KNN_QUIZ_QUESTIONS,
  MYSTERY_STUDENTS,
  fromFrozenBatch,
  parseKnnCsv,
} from "./knnData";
import { countStep4Achievements } from "./knnProgress";
import { buildMlLessonWorksheet } from "./mlWorksheets";
import { KnnStepIntro } from "./KnnStepIntro";
import { KnnStepExplore } from "./KnnStepExplore";
import { KnnStepTheory } from "./KnnStepTheory";
import { KnnStepExperiment } from "./KnnStepExperiment";
import { KnnStepReport } from "./KnnStepReport";
import {
  type GameProgress,
  type GroupExploreState,
  type GroupReportDraft,
  type KnnStudentSample,
  type LabLogEntry,
  type LessonStepKey,
} from "./types";
import { LessonHeaderBar } from "../../../classroom/LessonHeaderBar";
import type { LessonCompletionEvidence, ReportMetricCard } from "../../../classroom/types";
import { writeStorageJson } from "@/utils/safeStorage";

interface KnnLessonProps {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
}

const STORAGE_KEY = "ml_classroom_knn_state_v2";
const CORE_QUESTION =
  "只看身边最近的几位同学就能预测新同学的运动类型——邻居数 K、特征选择和单位量纲里，哪一项最容易让 KNN 翻车？";
const DEFAULT_MY_PROFILE: [number, number, number, number, number, number] = [4, 2, 3, 2, 3, 2];

interface PersistedLessonState {
  myProfile: [number, number, number, number, number, number];
  exploreState: GroupExploreState;
  progress: GameProgress;
  reportDraft: GroupReportDraft;
  quizAnswers: Record<string, string>;
}

const DEFAULT_EXPLORE_STATE: GroupExploreState = {
  flaggedIds: [],
  predictions: {},
  revealedCheck: false,
  selectedFeatures: [0, 2],
  ruleIdea: "",
  selectedQuestion: "",
  customQuestion: "",
};

const DEFAULT_PROGRESS: GameProgress = {
  pk: { played: false, humanScore: 0, aiScore: 0, totalRounds: 5 },
  spyAttackWon: false,
  spyDefenseWon: false,
  scaleBombWon: false,
  scaleDefenseWon: false,
  sandboxVisited: false,
  labLogs: [],
  passedPythonLevels: [],
};

const DEFAULT_REPORT_DRAFT: GroupReportDraft = {
  groupName: "",
  members: "",
  guessReflection: "",
  experimentFinding: "",
  realWorldAdvice: "",
};

function loadPersisted(): PersistedLessonState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedLessonState>;
      const validProfile =
        Array.isArray(parsed.myProfile) && parsed.myProfile.length === 6
          ? (parsed.myProfile.map((n) => Math.max(0, Math.min(7, Number(n) || 0))) as [
              number,
              number,
              number,
              number,
              number,
              number,
            ])
          : DEFAULT_MY_PROFILE;
      return {
        myProfile: validProfile,
        exploreState: { ...DEFAULT_EXPLORE_STATE, ...(parsed.exploreState ?? {}) },
        progress: {
          ...DEFAULT_PROGRESS,
          ...(parsed.progress ?? {}),
          pk: { ...DEFAULT_PROGRESS.pk, ...(parsed.progress?.pk ?? {}) },
          labLogs: Array.isArray(parsed.progress?.labLogs) ? parsed.progress.labLogs : [],
          passedPythonLevels: Array.isArray(parsed.progress?.passedPythonLevels)
            ? parsed.progress.passedPythonLevels
            : [],
        },
        reportDraft: { ...DEFAULT_REPORT_DRAFT, ...(parsed.reportDraft ?? {}) },
        quizAnswers: parsed.quizAnswers ?? {},
      };
    }
  } catch {
    /* ignore */
  }
  return {
    myProfile: DEFAULT_MY_PROFILE,
    exploreState: DEFAULT_EXPLORE_STATE,
    progress: DEFAULT_PROGRESS,
    reportDraft: DEFAULT_REPORT_DRAFT,
    quizAnswers: {},
  };
}

export const KnnLesson: React.FC<KnnLessonProps> = ({
  initialStep = "intro",
  onChangeStepUrl,
  completed,
  onMarkComplete,
}) => {
  const auth = useOptionalAuth();
  const isAuthenticated = Boolean(auth?.isAuthenticated);
  const authLoading = Boolean(auth?.isLoading);
  const roleCode = auth?.user?.role_code || "guest";
  const canLoadStaffBatches =
    isAuthenticated &&
    !authLoading &&
    (roleCode === "teacher" || roleCode === "admin" || roleCode === "super_admin");

  const [step, setStep] = useState<LessonStepKey>(initialStep);
  const [expMode, setExpMode] = useState<"game" | "lab" | "python">("game");
  const [projectorMode, setProjectorMode] = useState(false);

  const [samples, setSamples] = useState<KnnStudentSample[]>(BUILTIN_CLASS_SAMPLES);
  const [sourceLabel, setSourceLabel] = useState("高一(3)班内置样本");
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string>("builtin");
  const [isModified, setIsModified] = useState(false);
  const [loadingBatch, setLoadingBatch] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const [persisted, setPersisted] = useState<PersistedLessonState>(() => loadPersisted());

  useEffect(() => {
    setStep(initialStep);
  }, [initialStep]);

  useEffect(() => {
    writeStorageJson(STORAGE_KEY, persisted);
  }, [persisted]);

  useEffect(() => {
    if (!canLoadStaffBatches) {
      setBatches([]);
      return;
    }
    let cancelled = false;
    knnApi
      .list()
      .then((list) => {
        if (!cancelled) {
          setBatches(list.filter((b) => Boolean(b.frozen_at)));
        }
      })
      .catch(() => {
        /* 普通账号或无权限时静默回退 */
      });
    return () => {
      cancelled = true;
    };
  }, [canLoadStaffBatches]);

  const goStep = (next: LessonStepKey, subTab?: string) => {
    setStep(next);
    if (next === "experiment" && (subTab === "game" || subTab === "lab" || subTab === "python")) {
      setExpMode(subTab);
    }
    onChangeStepUrl?.(next);
    if (typeof scrollRef.current?.scrollTo === "function") {
      const resetTop = 0;
      scrollRef.current.scrollTo({ top: resetTop, behavior: "smooth" });
    }
  };

  // ── 动态数据集增删改查 / 导出 / 恢复 ──
  const handleUpdateSample = (id: string, patch: Partial<KnnStudentSample>) => {
    setSamples((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
    setIsModified(true);
  };

  const handleAddSample = (sample: KnnStudentSample) => {
    setSamples((prev) => [sample, ...prev]);
    setIsModified(true);
  };

  const handleDeleteSample = (id: string) => {
    if (samples.length <= 5) {
      showMessage.warning("请至少保留 5 条样本以保证 KNN 正常运行");
      return;
    }
    setSamples((prev) => prev.filter((s) => s.id !== id));
    setIsModified(true);
  };

  const handleResetSamples = () => {
    setSelectedBatchId("builtin");
    setSamples(BUILTIN_CLASS_SAMPLES);
    setSourceLabel("高一(3)班内置样本");
    setIsModified(false);
    showMessage.success(`已恢复高一(3)班内置 ${BUILTIN_CLASS_SAMPLES.length} 人样本`);
  };

  const handleApplySandboxSamples = (sandboxSamples: KnnStudentSample[], label: string) => {
    setSelectedBatchId("sandbox");
    setSamples(sandboxSamples);
    setSourceLabel(label);
    setIsModified(true);
    showMessage.success(`已将「${label}」载入全局实验台，正在切入真实实验室评测！`);
  };

  const handleExportCsv = () => {
    const header = ["姓名", ...DIMENSION_META.map((d) => d.name), "运动类型"];
    const rows = samples.map((s) => [s.name, ...s.features.map(String), s.label]);
    const csv = [header, ...rows]
      .map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `knn-dataset-${samples.length}rows.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showMessage.success(`已导出当前 ${samples.length} 条样本为 CSV`);
  };

  const handleSelectBatch = async (val: string) => {
    setSelectedBatchId(val);
    if (val === "builtin") {
      setSamples(BUILTIN_CLASS_SAMPLES);
      setSourceLabel("高一(3)班内置样本");
      setIsModified(false);
      showMessage.success(`已切回高一(3)班内置 ${BUILTIN_CLASS_SAMPLES.length} 人样本`);
      return;
    }
    if (val === "csv" || val === "sandbox") return;
    setLoadingBatch(true);
    try {
      const frozen = await knnApi.frozen(val);
      const parsed = fromFrozenBatch(frozen);
      if (parsed.length < 4) {
        showMessage.warning("该采集批次有效样本不足 4 人，已保留当前数据");
        return;
      }
      const meta = batches.find((b) => b.id === val);
      setSamples(parsed);
      setSourceLabel(meta ? `真实班级：${meta.title}` : `真实批次（${parsed.length}人）`);
      setIsModified(false);
      showMessage.success(`已载入真实班级采集数据（${parsed.length} 人）`);
    } catch {
      showMessage.error("读取班级冻结批次失败，已保留当前数据");
    } finally {
      setLoadingBatch(false);
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const text = await file.text();
    const parsed = parseKnnCsv(text);
    if (parsed.length < 4) {
      showMessage.error("未识别到足够的有效数据（需含 6 项运动天数与类别列）");
      return;
    }
    setSelectedBatchId("csv");
    setSamples(parsed);
    setSourceLabel(`CSV：${file.name.replace(/\.csv$/i, "")}`);
    setIsModified(true);
    showMessage.success(`成功导入 ${parsed.length} 条真实班级运动记录！`);
  };

  const handleChangeMyProfile = (next: [number, number, number, number, number, number]) => {
    setPersisted((prev) => ({ ...prev, myProfile: next }));
  };

  const updateProgress = (patch: Partial<GameProgress>) => {
    setPersisted((prev) => ({
      ...prev,
      progress: { ...prev.progress, ...patch },
    }));
  };

  const handleAddLabLog = (entry: LabLogEntry) => {
    setPersisted((prev) => {
      const nextLogs = [entry, ...prev.progress.labLogs].slice(0, 20);
      const isNewBest = entry.accuracy >= (prev.progress.bestLabAcc ?? 0);
      return {
        ...prev,
        progress: {
          ...prev.progress,
          labLogs: nextLogs,
          bestLabAcc: isNewBest ? entry.accuracy : prev.progress.bestLabAcc,
          bestLabSummary: isNewBest ? entry.summary : prev.progress.bestLabSummary,
        },
      };
    });
  };

  const handleDeleteLabLog = (id: string) => {
    setPersisted((prev) => ({
      ...prev,
      progress: {
        ...prev.progress,
        labLogs: prev.progress.labLogs.filter((l) => l.id !== id),
      },
    }));
  };

  const handlePassPythonLevel = (level: number) => {
    setPersisted((prev) => {
      const exists = prev.progress.passedPythonLevels.includes(level);
      if (exists) return prev;
      return {
        ...prev,
        progress: {
          ...prev.progress,
          passedPythonLevels: [...prev.progress.passedPythonLevels, level].sort(),
        },
      };
    });
  };

  const knnWorksheet = useMemo(() => {
    const p = persisted.progress;
    const guessCorrect = MYSTERY_STUDENTS.filter(
      (m) => persisted.exploreState.predictions[m.id] === m.trueLabel,
    ).length;
    const flaggedTotal = persisted.exploreState.flaggedIds.length;
    const achievedCount = countStep4Achievements(p);
    const cards: ReportMetricCard[] = [
      {
        label: "① 人机盲测 PK 战绩",
        value: p.pk.played ? `人 ${p.pk.humanScore} : ${p.pk.aiScore} AI` : "未打热身赛",
        sub: persisted.exploreState.bestAxisPair
          ? `最佳视角：${persisted.exploreState.bestAxisPair}`
          : `标疑 ${flaggedTotal} 条 · 猜对转学生 ${guessCorrect}/3`,
        highlight: p.pk.played,
      },
      {
        label: "④ 骗过 AI 攻防通关",
        value: `已完成 ${achievedCount} / 5 项成就`,
        sub: p.spyDefenseK ? `防守成功 K=${p.spyDefenseK}` : "含卧底战 / 量纲战 / 自由造世界",
        highlight: achievedCount >= 3,
      },
      {
        label: "④ 真实实验室最高分",
        value: p.bestLabAcc !== undefined ? `${p.bestLabAcc.toFixed(1)}%` : "未记台账",
        sub: p.bestLabSummary || `已保存 ${p.labLogs.length} 条实验对照`,
        highlight: p.bestLabAcc !== undefined,
      },
      {
        label: "④ 真 Python 代码接管",
        value: `${p.passedPythonLevels.length} / 3 关`,
        sub: "浏览器 Python 全班真跑验证",
        highlight: p.passedPythonLevels.length === 3,
      },
    ];
    return buildMlLessonWorksheet("knn", {
      draft: {
        groupName: persisted.reportDraft.groupName,
        members: persisted.reportDraft.members,
        section1: persisted.reportDraft.guessReflection,
        section2: persisted.reportDraft.experimentFinding,
        section3: persisted.reportDraft.realWorldAdvice,
      },
      cards,
      passedPythonLevels: p.passedPythonLevels,
      quizQuestions: KNN_QUIZ_QUESTIONS,
      quizAnswers: persisted.quizAnswers,
      extraRecords: [
        { label: "班级数据源", value: `${sourceLabel}（${samples.length} 人）` },
        ...p.labLogs.slice(0, 6).map((log, idx) => ({
          label: `实验台账 #${p.labLogs.length - idx}`,
          value: `${log.summary} → LOOCV ${log.accuracy.toFixed(1)}% (${log.correctCount}/${log.totalCount})`,
        })),
      ],
    });
  }, [persisted, samples.length, sourceLabel]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ws-color-bg)]">
      {/* 56px 课头：五步导航 + 学生任务单 + 动态数据源控制 + 投屏 */}
      <LessonHeaderBar
        step={step}
        onSelectStep={goStep}
        projectorMode={projectorMode}
        onToggleProjector={() => setProjectorMode((v) => !v)}
        coreQuestion={CORE_QUESTION}
        worksheet={knnWorksheet}
        rightSlot={
          <div className="hidden items-center gap-1.5 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 py-1 text-xs lg:inline-flex">
            <Database className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
            <select
              value={selectedBatchId}
              disabled={loadingBatch}
              onChange={(e) => void handleSelectBatch(e.target.value)}
              aria-label="切换班级数据源"
              className="max-w-36 bg-transparent text-xs text-[var(--ws-color-text)] focus:outline-none"
            >
              <option value="builtin">高一(3)班样本</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title} ({b.submitted}人)
                </option>
              ))}
              {selectedBatchId === "csv" && <option value="csv">{sourceLabel}</option>}
              {selectedBatchId === "sandbox" && <option value="sandbox">{sourceLabel}</option>}
            </select>
            <span className="rounded bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)]">
              {samples.length}人
            </span>
            {isModified && (
              <button
                type="button"
                onClick={handleResetSamples}
                className="inline-flex items-center gap-0.5 text-xs text-amber-700 hover:underline"
                title="恢复默认班级数据"
              >
                <RotateCcw className="h-3 w-3" />
                <span>还原</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-0.5 text-xs text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-primary)]"
              title="导入 /games/knn 导出的 CSV"
            >
              <Upload className="h-3 w-3" />
              <span>导入</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-0.5 text-xs text-[var(--ws-color-text-tertiary)] hover:text-[var(--ws-color-primary)]"
              title="将当前编辑后的数据集导出为 CSV"
            >
              <Download className="h-3 w-3" />
              <span>导出</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => void handleCsvUpload(e)}
            />
          </div>
        }
      />

      {/* 右侧大呼吸感单列内容区 */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-6 py-8 sm:px-10">
        {step === "intro" && (
          <KnnStepIntro
            samples={samples}
            sourceLabel={sourceLabel}
            pkResult={persisted.progress.pk}
            onFinishPk={(pk) => updateProgress({ pk })}
            projectorMode={projectorMode}
            onNext={() => goStep("explore")}
          />
        )}

        {step === "explore" && (
          <KnnStepExplore
            samples={samples}
            onUpdateSample={handleUpdateSample}
            onAddSample={handleAddSample}
            onDeleteSample={handleDeleteSample}
            onResetSamples={handleResetSamples}
            onExportCsv={handleExportCsv}
            myProfile={persisted.myProfile}
            onChangeMyProfile={handleChangeMyProfile}
            state={persisted.exploreState}
            onChangeState={(next) => setPersisted((prev) => ({ ...prev, exploreState: next }))}
            projectorMode={projectorMode}
            onNext={() => goStep("theory")}
          />
        )}

        {step === "theory" && (
          <KnnStepTheory
            samples={samples}
            exploreState={persisted.exploreState}
            projectorMode={projectorMode}
            onNext={() => goStep("experiment")}
          />
        )}

        {step === "experiment" && (
          <KnnStepExperiment
            samples={samples}
            myProfile={persisted.myProfile}
            onChangeMyProfile={handleChangeMyProfile}
            onAddSample={handleAddSample}
            onApplySandboxSamples={handleApplySandboxSamples}
            progress={persisted.progress}
            onUpdateProgress={updateProgress}
            onAddLabLog={handleAddLabLog}
            onDeleteLabLog={handleDeleteLabLog}
            onPassPythonLevel={handlePassPythonLevel}
            projectorMode={projectorMode}
            onNext={() => goStep("report")}
            sandboxActive={selectedBatchId === "sandbox"}
            pythonSamples={selectedBatchId === "sandbox" ? BUILTIN_CLASS_SAMPLES : samples}
            mode={expMode}
            onChangeMode={setExpMode}
          />
        )}

        {step === "report" && (
          <KnnStepReport
            sourceLabel={sourceLabel}
            exploreState={persisted.exploreState}
            flaggedOutlierHitCount={
              persisted.exploreState.flaggedIds.filter(
                (id) => samples.find((s) => s.id === id)?.isOutlier,
              ).length
            }
            totalOutlierCount={samples.filter((s) => s.isOutlier).length}
            progress={persisted.progress}
            reportDraft={persisted.reportDraft}
            onChangeReportDraft={(next) => setPersisted((prev) => ({ ...prev, reportDraft: next }))}
            quizAnswers={persisted.quizAnswers}
            onSelectQuizAnswer={(qid, key) =>
              setPersisted((prev) => ({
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
    </div>
  );
};
