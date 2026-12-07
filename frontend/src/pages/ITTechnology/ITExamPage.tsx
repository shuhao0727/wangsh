import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Code2,
  Eye,
  Flag,
  Layers,
  ListChecks,
  Loader2,
  Play,
  RotateCcw,
  Save,
  Send,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { AnimatedNumber } from "@/components/Common/AnimatedNumber";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import useAuth from "@hooks/useAuth";
import { showMessage } from "@/lib/toast";
import {
  itExamApi,
  type AttemptDetailResponse,
  type DrawExamResponse,
  type ExamAnswerValue,
  type ExamOverviewResponse,
  type QuestionGradeResult,
  type StudentRecordsResponse,
} from "@/services/it/exam";
import AttemptReviewDialog from "./itExam/AttemptReviewDialog";
import ChoiceQuestionView from "./itExam/ChoiceQuestionView";
import ComprehensiveQuestionView from "./itExam/ComprehensiveQuestionView";
import ExamAnswerSheet from "./itExam/ExamAnswerSheet";
import ExamImageLightbox from "./itExam/ExamImageLightbox";
import ExamStemView from "./itExam/ExamStemView";
import KnowledgeManualView from "./itExam/KnowledgeManualView";
import MockExamHub from "./itExam/MockExamHub";
import OfficeUploadPanel from "./itExam/OfficeUploadPanel";
import PythonExamRunner from "./itExam/PythonExamRunner";
import StudentRecordsView from "./itExam/StudentRecordsView";
import {
  formatSavedTime,
  loadAllTabSessions,
  modeToSessionTab,
  saveTabSession,
  type PersistedTabSession,
  type SessionTabKey,
} from "./itExam/sessionStore";
import {
  answerMapsEqual,
  answerValuesEqual,
  computeEffectiveTimer,
  extractServerTiming,
  hasUnsavedLocalDraft,
  isAbortError,
  mergeLocalWithServerAttempt,
  sortedNumberArraysEqual,
} from "./itExam/draftSync";
import {
  buildSubmitResponseFromDetail,
  extractErrorMessage,
  extractErrorStatus,
  formatTimer,
  getChoiceOptions,
  getSectionLabel,
  isAttemptSettledOrClosedError,
  isQuestionAnswered,
  renderSafeHtml,
} from "./itExam/utils";
import "./itExam/itExam.css";
import { CelebrationBurst } from "@/features/woodland/CelebrationBurst";
import { HomeMorningSproutIcon } from "@/features/woodland/WoodlandIllustrations";

type ExamTab = "choice" | "operation" | "comprehensive" | "mock" | "knowledge" | "records";

const TAB_ITEMS: Array<{ key: ExamTab; label: string; icon: React.ReactNode }> = [
  { key: "choice", label: "选择专项", icon: <ListChecks className="h-3.5 w-3.5" /> },
  { key: "operation", label: "操作实训", icon: <Code2 className="h-3.5 w-3.5" /> },
  { key: "comprehensive", label: "综合分析", icon: <Layers className="h-3.5 w-3.5" /> },
  { key: "mock", label: "模拟考场", icon: <Clock className="h-3.5 w-3.5" /> },
  { key: "knowledge", label: "考点手册", icon: <BookOpen className="h-3.5 w-3.5" /> },
  { key: "records", label: "学情与错题", icon: <Award className="h-3.5 w-3.5" /> },
];

const VALID_TABS: ExamTab[] = ["choice", "operation", "comprehensive", "mock", "knowledge", "records"];
const SESSION_TABS: SessionTabKey[] = ["choice", "operation", "comprehensive", "mock"];

function isSessionTab(tab: ExamTab): tab is SessionTabKey {
  return (SESSION_TABS as string[]).includes(tab);
}

function getSessionBaseRevision(state: PersistedTabSession | null | undefined): number | undefined {
  if (!state) return undefined;
  if (typeof state.serverDraftRevision === "number") return state.serverDraftRevision;
  if (typeof state.session.draft_revision === "number") return state.session.draft_revision;
  return undefined;
}

function isDraftRevisionConflictError(err: unknown): boolean {
  if (extractErrorStatus(err) === 409) return true;
  if (err && typeof err === "object") {
    const detail = (err as { response?: { data?: { detail?: unknown } } }).response?.data?.detail;
    if (detail && typeof detail === "object" && (detail as { code?: unknown }).code === "draft_revision_conflict") {
      return true;
    }
  }
  return false;
}

const ITExamPage: React.FC = () => {
  const navigate = useNavigate();
  const auth = useAuth();
  const authLoading = Boolean(auth.isLoading);
  const isLoggedIn = auth.isLoggedIn();
  const userKey = auth.user?.id ? String(auth.user.id) : "guest";
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get("tab") || "choice") as ExamTab;
  const [activeTab, setActiveTab] = useState<ExamTab>(VALID_TABS.includes(initialTab) ? initialTab : "choice");

  const [overview, setOverview] = useState<ExamOverviewResponse | null>(null);
  const [overviewFetchedAt, setOverviewFetchedAt] = useState<number>(0);
  const [overviewUserKey, setOverviewUserKey] = useState<string | null>(null);
  const userKeyRef = useRef(userKey);
  userKeyRef.current = userKey;
  const prevUserKeyRef = useRef(userKey);
  const overviewReqSeqRef = useRef(0);
  const [records, setRecords] = useState<StudentRecordsResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingSession, setLoadingSession] = useState(false);

  // 专项筛选条件
  const [choiceTag, setChoiceTag] = useState("");
  const [opType, setOpType] = useState<"" | "op_python" | "op_excel" | "op_access">("");
  const [drawCount, setDrawCount] = useState<number>(15);

  // 分 Tab 独立持久化会话（切标签、刷新页面、离开再返回都不会丢！）
  const [tabSessions, setTabSessions] = useState<Partial<Record<SessionTabKey, PersistedTabSession>>>(() =>
    loadAllTabSessions(userKey),
  );
  const [checkingId, setCheckingId] = useState<number | null>(null);
  const [uploadingId, setUploadingId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [submitConfirmOpen, setSubmitConfirmOpen] = useState(false);
  const [pendingRedraw, setPendingRedraw] = useState<{
    mode: string;
    opts?: {
      question_id?: number;
      question_type?: string;
      knowledge_tag?: string;
      paper_code?: string;
      count?: number;
    };
  } | null>(null);

  // 辅助 UI 状态
  const [kpHighlight, setKpHighlight] = useState("");
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewDetail, setReviewDetail] = useState<AttemptDetailResponse | null>(null);
  const [celebrateSignal, setCelebrateSignal] = useState(0);

  const [timerNowMs, setTimerNowMs] = useState<number>(() => Date.now());

  const tabSessionsRef = useRef(tabSessions);
  const dirtyTabsRef = useRef<Set<SessionTabKey>>(new Set());
  const draftVersionRef = useRef<Record<SessionTabKey, number>>({
    choice: 0,
    operation: 0,
    comprehensive: 0,
    mock: 0,
  });
  const clientSessionIdRef = useRef<string>(
    "web-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8),
  );
  const clientSeqRef = useRef<Record<SessionTabKey, number>>({
    choice: 0,
    operation: 0,
    comprehensive: 0,
    mock: 0,
  });
  const inFlightSaveSeqRef = useRef<Record<SessionTabKey, number>>({
    choice: 0,
    operation: 0,
    comprehensive: 0,
    mock: 0,
  });
  const inFlightSaveAbortRef = useRef<Partial<Record<SessionTabKey, AbortController>>>({});
  const cloudCheckedRef = useRef<Set<string>>(new Set());
  const reconcilingAttemptsRef = useRef<Set<number>>(new Set());
  const overviewReconciledKeysRef = useRef<Set<string>>(new Set());
  const overviewSyncedKeysRef = useRef<Set<string>>(new Set());
  const resyncedAttemptKeysRef = useRef<Set<string>>(new Set());
  const inFlightResyncKeysRef = useRef<Set<string>>(new Set());
  const pendingForcedResyncRef = useRef<
    Map<string, { tab: SessionTabKey; attemptId: number; notifyOnConflict: boolean }>
  >(new Map());
  const freshlyCreatedAtRef = useRef<Map<number, number>>(new Map());
  const pendingChecksRef = useRef(new Set<{ attemptId: number }>());
  const pendingUploadsRef = useRef<Map<number, Set<Promise<void>>>>(new Map());

  const cancelInFlightDraftSave = useCallback((tab: SessionTabKey): number => {
    const ctrl = inFlightSaveAbortRef.current[tab];
    if (ctrl) {
      ctrl.abort();
      delete inFlightSaveAbortRef.current[tab];
    }
    const nextSeq = Math.max(clientSeqRef.current[tab] || 0, inFlightSaveSeqRef.current[tab] || 0) + 1;
    clientSeqRef.current[tab] = nextSeq;
    inFlightSaveSeqRef.current[tab] = nextSeq;
    return nextSeq;
  }, []);

  // 切换用户或刷新页面时重新加载本地缓存，并恢复未上传云端的脏草稿标记
  useEffect(() => {
    if (prevUserKeyRef.current !== userKey) {
      prevUserKeyRef.current = userKey;
      overviewReqSeqRef.current += 1;
      setOverviewUserKey(null);
      setOverviewFetchedAt(0);
    }
    const loaded = loadAllTabSessions(userKey);
    tabSessionsRef.current = loaded;
    setTabSessions(loaded);
    setTimerNowMs(Date.now());
    dirtyTabsRef.current.clear();
    SESSION_TABS.forEach((tab) => {
      cancelInFlightDraftSave(tab);
      if (hasUnsavedLocalDraft(loaded[tab])) {
        draftVersionRef.current[tab] = (draftVersionRef.current[tab] || 0) + 1;
        dirtyTabsRef.current.add(tab);
      }
    });
    cloudCheckedRef.current.clear();
    reconcilingAttemptsRef.current.clear();
    overviewReconciledKeysRef.current.clear();
    overviewSyncedKeysRef.current.clear();
    resyncedAttemptKeysRef.current.clear();
    inFlightResyncKeysRef.current.clear();
    pendingForcedResyncRef.current.clear();
    freshlyCreatedAtRef.current.clear();
  }, [userKey, cancelInFlightDraftSave]);

  const activeSessionTab: SessionTabKey | null = isSessionTab(activeTab) ? activeTab : null;
  const currentTabState = activeSessionTab ? tabSessions[activeSessionTab] || null : null;

  const session = currentTabState?.session || null;
  const currentIndex = currentTabState?.currentIndex ?? 0;
  const answers = useMemo(() => currentTabState?.answers || {}, [currentTabState?.answers]);
  const grades = useMemo(() => currentTabState?.grades || {}, [currentTabState?.grades]);
  const flaggedSet = useMemo(() => new Set(currentTabState?.flaggedIds || []), [currentTabState?.flaggedIds]);
  const paperResult = currentTabState?.paperResult || null;
  const effectiveTimer = useMemo(
    () => computeEffectiveTimer(currentTabState, timerNowMs),
    [currentTabState, timerNowMs],
  );
  const elapsedSec = effectiveTimer.elapsedSec;
  const remainingSec = effectiveTimer.remainingSec;

  const isMockInProgress = Boolean(
    activeSessionTab === "mock" &&
      session &&
      (session.mode === "mock_random" || session.mode === "mock_paper") &&
      !paperResult,
  );
  const isWorkspaceShowingSession = Boolean(session && activeSessionTab);
  const currentQuestion = session?.questions[currentIndex] || null;
  const currentGrade = currentQuestion ? grades[currentQuestion.id] : undefined;

  const mutateTabSession = useCallback(
    (
      tab: SessionTabKey,
      updater: (prev: PersistedTabSession | undefined) => PersistedTabSession | null,
      markCloudDirty = true,
    ) => {
      if (markCloudDirty) {
        cancelInFlightDraftSave(tab);
      }
      const sessions = tabSessionsRef.current;
      const nextItem = updater(sessions[tab]);
      const nextMap = { ...sessions };
      if (nextItem === null) {
        delete nextMap[tab];
        saveTabSession(userKey, tab, null);
        dirtyTabsRef.current.delete(tab);
      } else {
        const toPersist: PersistedTabSession =
          markCloudDirty && !nextItem.paperResult ? { ...nextItem, cloudDirty: true } : nextItem;
        const ts = saveTabSession(userKey, tab, toPersist);
        nextMap[tab] = { ...toPersist, savedAt: ts };
        setLastSavedAt(ts);
        if (markCloudDirty && !toPersist.paperResult) {
          draftVersionRef.current[tab] = (draftVersionRef.current[tab] || 0) + 1;
          dirtyTabsRef.current.add(tab);
        }
      }
      tabSessionsRef.current = nextMap;
      setTabSessions(nextMap);
    },
    [userKey, cancelInFlightDraftSave],
  );

  // 将 URL tab 同步到本地状态（绝不销毁会话！）
  useEffect(() => {
    const paramTab = searchParams.get("tab") as ExamTab | null;
    if (paramTab && VALID_TABS.includes(paramTab) && paramTab !== activeTab) {
      setTimerNowMs(Date.now());
      setActiveTab(paramTab);
    }
  }, [searchParams, activeTab]);

  const switchTab = useCallback(
    (next: ExamTab) => {
      setTimerNowMs(Date.now());
      setActiveTab(next);
      setSearchParams({ tab: next }, { replace: true });
    },
    [setSearchParams],
  );

  const loadOverview = useCallback(async () => {
    const startedAt = Date.now();
    const reqSeq = ++overviewReqSeqRef.current;
    const reqUserKey = userKeyRef.current;
    setLoadingOverview(true);
    try {
      const data = await itExamApi.getOverview();
      if (reqSeq !== overviewReqSeqRef.current || reqUserKey !== userKeyRef.current) return;
      setOverview(data);
      setOverviewFetchedAt(startedAt);
      setOverviewUserKey(reqUserKey);
    } catch (err) {
      if (reqSeq !== overviewReqSeqRef.current) return;
      showMessage.error(extractErrorMessage(err, "加载会考题库概览失败"));
    } finally {
      if (reqSeq === overviewReqSeqRef.current) {
        setLoadingOverview(false);
      }
    }
  }, []);

  const loadRecords = useCallback(async () => {
    if (!isLoggedIn || authLoading) return;
    try {
      const data = await itExamApi.getMyRecords();
      setRecords(data);
    } catch {
      // 未登录时不打扰
    }
  }, [isLoggedIn, authLoading]);

  useEffect(() => {
    if (authLoading) return;
    void loadOverview();
  }, [authLoading, loadOverview, userKey]);

  const reconcileSettledAttempt = useCallback(
    async (
      tab: SessionTabKey,
      attemptId: number,
      opts?: { notifyText?: string },
    ) => {
      if (reconcilingAttemptsRef.current.has(attemptId)) return;
      reconcilingAttemptsRef.current.add(attemptId);
      try {
        const detail = await itExamApi.getAttemptDetail(attemptId);
        if (detail.status && detail.status !== "submitted") {
          if (detail.status === "abandoned") {
            dirtyTabsRef.current.delete(tab);
            mutateTabSession(
              tab,
              (prev) => (prev && prev.session.attempt_id === attemptId ? null : prev ?? null),
              false,
            );
            showMessage.warning(opts?.notifyText || "该场答卷已在服务端结束或结算，已清理本地过期考场状态");
            void loadOverview();
            void loadRecords();
          }
          return;
        }
        dirtyTabsRef.current.delete(tab);
        const settled = buildSubmitResponseFromDetail(detail);
        mutateTabSession(
          tab,
          (prev) => {
            if (!prev || prev.session.attempt_id !== attemptId) return prev ?? null;
            return {
              ...prev,
              answers: settled.answers,
              grades: settled.gradeMap,
              paperResult: settled.paperResult,
              elapsedSec: detail.duration_seconds,
              cloudDirty: false,
              dirtyAnswerKeys: [],
              lastSyncedAnswers: { ...settled.answers },
            };
          },
          false,
        );
        showMessage.warning(
          opts?.notifyText ||
            "该场答卷已在服务端完成结算，已同步成绩：" + detail.earned_score + " / " + detail.total_score,
        );
        void loadOverview();
        void loadRecords();
      } catch (detailErr) {
        const status = extractErrorStatus(detailErr);
        const msg = extractErrorMessage(detailErr, "");
        const isStillInProgress400 =
          status === 400 &&
          (msg.includes("仅支持复盘已交卷") || msg.includes("进行中") || msg.includes("未交卷"));
        const shouldClear =
          status === 404 ||
          status === 403 ||
          status === 410 ||
          (!isStillInProgress400 && isAttemptSettledOrClosedError(detailErr));
        if (shouldClear) {
          dirtyTabsRef.current.delete(tab);
          mutateTabSession(
            tab,
            (prev) => (prev && prev.session.attempt_id === attemptId ? null : prev ?? null),
            false,
          );
          showMessage.warning(opts?.notifyText || "该场答卷已在服务端结束或结算，已清理本地过期考场状态");
          void loadOverview();
          void loadRecords();
        }
      } finally {
        reconcilingAttemptsRef.current.delete(attemptId);
      }
    },
    [mutateTabSession, loadOverview, loadRecords],
  );

  useEffect(() => {
    if (activeTab === "records" && isLoggedIn && !authLoading) {
      void loadRecords();
    }
  }, [activeTab, isLoggedIn, authLoading, loadRecords]);

  // 恢复或校准云端未交卷会话（严格同步服务端剩余时间与版本号，同时保留本地尚未上传的脏答案）
  const applyResumedAttempt = useCallback(
    (tab: SessionTabKey, active: DrawExamResponse, opts?: { notifyOnConflict?: boolean }) => {
      const nowMs = Date.now();
      const prevBefore = tabSessionsRef.current[tab];
      const preMerged = mergeLocalWithServerAttempt(prevBefore, active, nowMs);
      mutateTabSession(
        tab,
        (prev) => {
          const { nextSession, shouldMarkDirty } = mergeLocalWithServerAttempt(prev, active, nowMs);
          if (shouldMarkDirty) {
            draftVersionRef.current[tab] = (draftVersionRef.current[tab] || 0) + 1;
            dirtyTabsRef.current.add(tab);
          } else {
            dirtyTabsRef.current.delete(tab);
          }
          return nextSession;
        },
        false,
      );
      setTimerNowMs(nowMs);
      if (opts?.notifyOnConflict && preMerged.cloudChangedAnswers) {
        showMessage.info("已同步云端最新作答进度，避免旧草稿覆盖已保存答案");
      }
    },
    [mutateTabSession],
  );

  const resyncActiveAttempt = useCallback(
    async (
      tab: SessionTabKey,
      expectedAttemptId: number,
      opts?: { force?: boolean; notifyOnConflict?: boolean },
    ) => {
      if (!isLoggedIn || authLoading) return;
      const resyncKey = userKey + ":" + tab + ":" + expectedAttemptId;
      if (!opts?.force && resyncedAttemptKeysRef.current.has(resyncKey)) return;
      if (inFlightResyncKeysRef.current.has(resyncKey)) {
        if (opts?.force) {
          const prevQueued = pendingForcedResyncRef.current.get(resyncKey);
          pendingForcedResyncRef.current.set(resyncKey, {
            tab,
            attemptId: expectedAttemptId,
            notifyOnConflict: Boolean(prevQueued?.notifyOnConflict || opts.notifyOnConflict),
          });
        }
        return;
      }
      inFlightResyncKeysRef.current.add(resyncKey);
      resyncedAttemptKeysRef.current.add(resyncKey);
      try {
        const curBefore = tabSessionsRef.current[tab];
        const modeParam = curBefore?.session.mode === "wrong_retry" ? "wrong_retry" : tab;
        const active = await itExamApi.getActiveAttempt(modeParam, expectedAttemptId);
        if (active === undefined) return;
        const latestLocal = tabSessionsRef.current[tab];
        if (!latestLocal || latestLocal.session.attempt_id !== expectedAttemptId || latestLocal.paperResult) {
          return;
        }
        if (
          active &&
          active.attempt_id === expectedAttemptId &&
          Array.isArray(active.questions) &&
          active.questions.length > 0
        ) {
          applyResumedAttempt(tab, active, { notifyOnConflict: opts?.notifyOnConflict });
        } else {
          void reconcileSettledAttempt(tab, expectedAttemptId);
        }
      } catch {
        // 静默忽略网络瞬断，保留本地进度；允许后续重试
        resyncedAttemptKeysRef.current.delete(resyncKey);
      } finally {
        inFlightResyncKeysRef.current.delete(resyncKey);
        const queued = pendingForcedResyncRef.current.get(resyncKey);
        if (queued) {
          pendingForcedResyncRef.current.delete(resyncKey);
          const latestLocal = tabSessionsRef.current[queued.tab];
          if (latestLocal && latestLocal.session.attempt_id === queued.attemptId && !latestLocal.paperResult) {
            void resyncActiveAttempt(queued.tab, queued.attemptId, {
              force: true,
              notifyOnConflict: queued.notifyOnConflict,
            });
          }
        }
      }
    },
    [isLoggedIn, authLoading, userKey, applyResumedAttempt, reconcileSettledAttempt],
  );

  useEffect(() => {
    if (authLoading || !isLoggedIn || overviewUserKey !== userKey || !overview?.active_drafts || !activeSessionTab) return;
    if (activeSessionTab === "mock") return; // 模考由大厅「继续作答」或已有本地会话恢复
    if (tabSessions[activeSessionTab]) return;
    const serverDraft = overview.active_drafts[activeSessionTab];
    const checkKey = userKey + ":" + activeSessionTab + ":" + (serverDraft?.attempt_id || 0);
    if (!serverDraft || cloudCheckedRef.current.has(checkKey)) return;
    cloudCheckedRef.current.add(checkKey);
    void (async () => {
      try {
        const active = await itExamApi.getActiveAttempt(activeSessionTab);
        if (active && active.questions.length > 0) {
          applyResumedAttempt(activeSessionTab, active);
        }
      } catch {
        // 静默忽略
      }
    })();
  }, [authLoading, isLoggedIn, overviewUserKey, overview?.active_drafts, activeSessionTab, tabSessions, userKey, applyResumedAttempt]);

  // 与服务端概览对账：既同步进行中会话的服务端时钟与草稿版本，也将已结算会话转为终态
  useEffect(() => {
    if (authLoading || !isLoggedIn || !overview?.active_drafts || overviewFetchedAt <= 0 || overviewUserKey !== userKey) return;
    const activeIds = Array.isArray(overview.active_attempt_ids) ? overview.active_attempt_ids : null;
    for (const tab of SESSION_TABS) {
      const local = tabSessions[tab];
      if (!local || local.paperResult) continue;
      const localId = local.session.attempt_id;
      const createdAt = freshlyCreatedAtRef.current.get(localId);
      if (createdAt !== undefined && createdAt >= overviewFetchedAt) continue;
      const serverKey = local.session.mode === "wrong_retry" ? "wrong_retry" : tab;
      const serverDraft = overview.active_drafts[serverKey];
      if (serverDraft && serverDraft.attempt_id === localId) {
        const syncKey = userKey + ":" + tab + ":" + localId + ":" + overviewFetchedAt;
        if (!overviewSyncedKeysRef.current.has(syncKey)) {
          overviewSyncedKeysRef.current.add(syncKey);
          const nowMs = Date.now();
          const timing = extractServerTiming(serverDraft, local.session.duration_minutes, nowMs);
          const localRev =
            typeof local.serverDraftRevision === "number"
              ? local.serverDraftRevision
              : typeof local.session.draft_revision === "number"
                ? local.session.draft_revision
                : 0;
          const serverHasNewerRev =
            typeof serverDraft.draft_revision === "number" && serverDraft.draft_revision > localRev;
          mutateTabSession(
            tab,
            (prev) => {
              if (!prev || prev.session.attempt_id !== localId || prev.paperResult) return prev ?? null;
              const isMock = prev.session.duration_minutes > 0;
              return {
                ...prev,
                elapsedSec: isMock ? timing.serverElapsedSec : Math.max(prev.elapsedSec, timing.serverElapsedSec),
                serverElapsedSec: timing.serverElapsedSec,
                serverRemainingSec: timing.serverRemainingSec,
                timerSyncedAt: timing.timerSyncedAt,
              };
            },
            false,
          );
          setTimerNowMs(nowMs);
          const resyncKey = userKey + ":" + tab + ":" + localId;
          if (serverKey === tab || serverKey === "wrong_retry") {
            if (serverHasNewerRev) {
              void resyncActiveAttempt(tab, localId, { force: true });
            } else if (!resyncedAttemptKeysRef.current.has(resyncKey)) {
              void resyncActiveAttempt(tab, localId);
            }
          }
        }
        continue;
      }
      if (activeIds && activeIds.includes(localId)) {
        const resyncKey = userKey + ":" + tab + ":" + localId;
        if (!resyncedAttemptKeysRef.current.has(resyncKey)) {
          void resyncActiveAttempt(tab, localId);
        }
        continue;
      }
      const checkKey = userKey + ":" + tab + ":" + localId + ":" + overviewFetchedAt;
      if (overviewReconciledKeysRef.current.has(checkKey)) continue;
      overviewReconciledKeysRef.current.add(checkKey);
      void reconcileSettledAttempt(tab, localId);
    }
  }, [
    overview?.active_drafts,
    overview?.active_attempt_ids,
    overviewFetchedAt,
    overviewUserKey,
    tabSessions,
    userKey,
    isLoggedIn,
    authLoading,
    mutateTabSession,
    resyncActiveAttempt,
    reconcileSettledAttempt,
  ]);

  // 计时器：模考按服务端剩余秒数倒计时；练习按活跃秒累加。
  const timerAttemptId = session?.attempt_id;
  const timerDurationMinutes = session?.duration_minutes;
  const timerSyncedAt = currentTabState?.timerSyncedAt;
  useEffect(() => {
    if (!activeSessionTab || timerAttemptId === undefined || timerDurationMinutes === undefined || paperResult) return;
    setTimerNowMs(Date.now());
    let alignTimer: number | undefined;
    let intervalTimer: number | undefined;
    const tick = () => {
      setTimerNowMs(Date.now());
      if (timerDurationMinutes <= 0 && document.visibilityState !== "hidden") {
        const sessions = tabSessionsRef.current;
        const cur = sessions[activeSessionTab];
        if (!cur || cur.paperResult) return;
        const next = { ...sessions, [activeSessionTab]: { ...cur, elapsedSec: cur.elapsedSec + 1 } };
        tabSessionsRef.current = next;
        setTabSessions(next);
      }
    };
    if (timerDurationMinutes > 0 && typeof timerSyncedAt === "number" && Number.isFinite(timerSyncedAt)) {
      const offsetMs = Math.max(0, Date.now() - timerSyncedAt) % 1000;
      const firstDelay = offsetMs > 0 ? 1000 - offsetMs : 1000;
      alignTimer = window.setTimeout(() => {
        tick();
        intervalTimer = window.setInterval(tick, 1000);
      }, firstDelay);
    } else {
      intervalTimer = window.setInterval(tick, 1000);
    }
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      setTimerNowMs(Date.now());
      const cur = tabSessionsRef.current[activeSessionTab];
      if (cur && !cur.paperResult && cur.session.duration_minutes > 0) {
        void resyncActiveAttempt(activeSessionTab, cur.session.attempt_id, { force: true });
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      if (alignTimer !== undefined) window.clearTimeout(alignTimer);
      if (intervalTimer !== undefined) window.clearInterval(intervalTimer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [activeSessionTab, timerAttemptId, timerDurationMinutes, timerSyncedAt, paperResult, resyncActiveAttempt]);

  // 同步暂存草稿至云端（携带单调序号与服务端版本，自动取消/忽略乱序过期请求）
  const persistCloudDraft = useCallback(
    async (tab: SessionTabKey, silent = true) => {
      const state = tabSessionsRef.current[tab];
      if (!state || !state.session || state.paperResult) return;
      const nowMs = Date.now();
      const effectiveTiming = computeEffectiveTimer(state, nowMs);
      if (!isLoggedIn) {
        saveTabSession(userKey, tab, { ...state, elapsedSec: effectiveTiming.elapsedSec });
        setLastSavedAt(nowMs);
        if (!silent) showMessage.success("当前进度已保存至本地浏览器");
        return;
      }
      const targetAttemptId = state.session.attempt_id;
      // 判分请求使用严格版本校验。截止前最后一秒的答案优先尝试保存。
      const urgentAnswer = tab === "mock" && effectiveTiming.remainingSec === 1 && Boolean(state.dirtyAnswerKeys?.length);
      if (!urgentAnswer && (
        pendingUploadsRef.current.has(targetAttemptId) ||
        Array.from(pendingChecksRef.current).some((check) => check.attemptId === targetAttemptId)
      )) return;

      const capturedVersion = draftVersionRef.current[tab] || 0;
      const seq = cancelInFlightDraftSave(tab);
      const controller = new AbortController();
      inFlightSaveAbortRef.current[tab] = controller;
      const baseRevision = getSessionBaseRevision(state);
      const clientSessionId = clientSessionIdRef.current;
      // 即使请求被取消或刷新时尚未收到回执，仍可识别已经被服务端接受的写入。
      mutateTabSession(tab, () => ({
        ...state,
        elapsedSec: effectiveTiming.elapsedSec,
        sentDraftSeqs: { ...state.sentDraftSeqs, [clientSessionId]: seq },
      }), false);
      if (!silent) setSavingDraft(true);
      try {
        const resp = await itExamApi.saveDraft(
          targetAttemptId,
          {
            duration_seconds: effectiveTiming.elapsedSec,
            answers: state.answers,
            flagged_ids: state.flaggedIds,
            current_index: state.currentIndex,
            base_revision: baseRevision,
            client_seq: seq,
            client_session_id: clientSessionId,
          },
          { signal: controller.signal },
        );
        if (inFlightSaveAbortRef.current[tab] === controller) {
          delete inFlightSaveAbortRef.current[tab];
        }
        // 忽略被更新操作或更新请求取代的乱序旧响应
        if (seq < (inFlightSaveSeqRef.current[tab] || 0)) {
          return;
        }
        const respNowMs = Date.now();
        const latestState = tabSessionsRef.current[tab];
        if (!latestState || latestState.session.attempt_id !== targetAttemptId || latestState.paperResult) {
          return;
        }
        const serverRev =
          resp && typeof resp.draft_revision === "number" ? resp.draft_revision : undefined;
        if (serverRev !== undefined && serverRev < (getSessionBaseRevision(latestState) ?? 0)) return;
        const serverTiming =
          resp &&
          (typeof resp.remaining_seconds === "number" ||
            typeof resp.elapsed_seconds === "number" ||
            typeof resp.duration_seconds === "number")
            ? extractServerTiming(resp, latestState.session.duration_minutes, respNowMs)
            : null;
        const isStaleResp = Boolean(resp && (resp.stale === true || resp.saved === false));
        const hasProtectedIds = Boolean(
          resp && Array.isArray(resp.protected_question_ids) && resp.protected_question_ids.length > 0,
        );
        const needsServerResync = isStaleResp || hasProtectedIds;
        const versionUnchanged = (draftVersionRef.current[tab] || 0) === capturedVersion;

        if (!needsServerResync && versionUnchanged) {
          dirtyTabsRef.current.delete(tab);
        } else if (isStaleResp) {
          dirtyTabsRef.current.add(tab);
        }

        mutateTabSession(
          tab,
          (prev) => {
            if (!prev || prev.session.attempt_id !== targetAttemptId || prev.paperResult) return prev ?? null;
            const isMock = prev.session.duration_minutes > 0;
            const timerPatch = serverTiming
              ? {
                  elapsedSec: isMock
                    ? serverTiming.serverElapsedSec
                    : Math.max(prev.elapsedSec, serverTiming.serverElapsedSec),
                  serverElapsedSec: serverTiming.serverElapsedSec,
                  serverRemainingSec: serverTiming.serverRemainingSec,
                  timerSyncedAt: serverTiming.timerSyncedAt,
                }
              : {};
            if (needsServerResync) {
              return {
                ...prev,
                ...timerPatch,
              };
            }
            const nextRev =
              serverRev !== undefined
                ? Math.max(prev.serverDraftRevision ?? 0, serverRev)
                : prev.serverDraftRevision;
            const metadataChanged =
              (prev.session.current_index ?? 0) !== state.currentIndex ||
              !sortedNumberArraysEqual(prev.session.flagged_ids || [], state.flaggedIds);
            return {
              ...prev,
              ...timerPatch,
              session: metadataChanged
                ? { ...prev.session, current_index: state.currentIndex, flagged_ids: state.flaggedIds }
                : prev.session,
              serverDraftRevision: nextRev,
              lastSyncedAnswers: { ...state.answers },
              sentDraftSeqs: undefined,
              ...(versionUnchanged ? { cloudDirty: false, dirtyAnswerKeys: [] } : {}),
            };
          },
          false,
        );
        if (serverTiming) {
          setTimerNowMs(respNowMs);
        }
        if (needsServerResync) {
          void resyncActiveAttempt(tab, targetAttemptId, { force: true, notifyOnConflict: true });
        }
        setLastSavedAt(respNowMs);
        if (!silent && !isStaleResp) showMessage.success("当前作答进度已同步保存（本地 + 云端）");
      } catch (err) {
        if (inFlightSaveAbortRef.current[tab] === controller) {
          delete inFlightSaveAbortRef.current[tab];
        }
        if (isAbortError(err)) {
          return;
        }
        if (isDraftRevisionConflictError(err)) {
          dirtyTabsRef.current.add(tab);
          void resyncActiveAttempt(tab, targetAttemptId, { force: true, notifyOnConflict: true });
        } else if (isAttemptSettledOrClosedError(err)) {
          dirtyTabsRef.current.delete(tab);
          void reconcileSettledAttempt(tab, targetAttemptId);
        } else if (!silent) {
          showMessage.warning("云端暂存失败，进度已安全保存在本地浏览器");
        }
      } finally {
        if (!silent) setSavingDraft(false);
      }
    },
    [isLoggedIn, userKey, mutateTabSession, reconcileSettledAttempt, resyncActiveAttempt, cancelInFlightDraftSave],
  );

  // 每 6 秒自动将有改动的会话静默同步到云端 + 离页前即时落盘
  useEffect(() => {
    const syncTimer = window.setInterval(() => {
      dirtyTabsRef.current.forEach((tab) => {
        void persistCloudDraft(tab, true);
      });
    }, 6000);
    const flushAllLocal = () => {
      const nowMs = Date.now();
      const all = tabSessionsRef.current;
      SESSION_TABS.forEach((t) => {
        const cur = all[t];
        if (!cur) return;
        const timing = computeEffectiveTimer(cur, nowMs);
        saveTabSession(userKey, t, {
          ...cur,
          elapsedSec: timing.elapsedSec,
          cloudDirty: cur.cloudDirty || dirtyTabsRef.current.has(t),
        });
      });
    };
    window.addEventListener("beforeunload", flushAllLocal);
    window.addEventListener("pagehide", flushAllLocal);
    return () => {
      window.clearInterval(syncTimer);
      window.removeEventListener("beforeunload", flushAllLocal);
      window.removeEventListener("pagehide", flushAllLocal);
      flushAllLocal();
    };
  }, [persistCloudDraft, userKey]);

  // 最后 15 秒缩短自动暂存间隔，剩最后一秒时立即发送已更改的草稿。
  const isMockFinalCountdown = Boolean(
    isMockInProgress && session && session.duration_minutes > 0 && remainingSec > 0 && remainingSec <= 15,
  );
  const isMockLastSecond = isMockFinalCountdown && remainingSec === 1;
  useEffect(() => {
    if (!isMockFinalCountdown) return;
    const mockState = tabSessionsRef.current.mock;
    if (!mockState || !hasUnsavedLocalDraft(mockState)) return;
    const flushDraft = () => {
      const latest = tabSessionsRef.current.mock;
      if (
        latest &&
        hasUnsavedLocalDraft(latest) &&
        !inFlightSaveAbortRef.current.mock &&
        (isMockLastSecond || computeEffectiveTimer(latest, Date.now()).remainingSec > 0)
      ) {
        void persistCloudDraft("mock", true);
      }
    };
    if (isMockLastSecond || computeEffectiveTimer(mockState, Date.now()).remainingSec <= 1) {
      flushDraft();
      return;
    }
    const urgentTimer = window.setTimeout(flushDraft, 1000);
    return () => window.clearTimeout(urgentTimer);
  }, [
    isMockFinalCountdown,
    isMockLastSecond,
    currentTabState?.answers,
    currentTabState?.flaggedIds,
    currentTabState?.currentIndex,
    currentTabState?.cloudDirty,
    persistCloudDraft,
  ]);

  const executeDraw = useCallback(
    async (
      mode: string,
      opts?: {
        question_id?: number;
        question_type?: string;
        knowledge_tag?: string;
        paper_code?: string;
        count?: number;
      },
    ) => {
      setLoadingSession(true);
      try {
        const res = await itExamApi.draw({
          mode,
          question_id: opts?.question_id,
          question_type: opts?.question_type,
          knowledge_tag: opts?.knowledge_tag,
          paper_code: opts?.paper_code,
          count: opts?.count ?? drawCount,
        });
        const targetTab = mode === "wrong_retry"
          ? ((res.questions[0]?.section_type as SessionTabKey) || "choice")
          : modeToSessionTab(mode);
        const nowMs = Date.now();
        const timing = extractServerTiming(res, res.duration_minutes, nowMs);
        freshlyCreatedAtRef.current.set(res.attempt_id, nowMs);
        cancelInFlightDraftSave(targetTab);
        dirtyTabsRef.current.delete(targetTab);
        mutateTabSession(
          targetTab,
          () => ({
            session: res,
            currentIndex: 0,
            answers: res.draft_answers || {},
            grades: {},
            flaggedIds: res.flagged_ids || [],
            paperResult: null,
            elapsedSec: timing.serverElapsedSec,
            savedAt: nowMs,
            serverElapsedSec: timing.serverElapsedSec,
            serverRemainingSec: timing.serverRemainingSec,
            timerSyncedAt: timing.timerSyncedAt,
            serverDraftRevision: res.draft_revision ?? 0,
            cloudDirty: false,
            dirtyAnswerKeys: [],
            lastSyncedAnswers: { ...(res.draft_answers || {}) },
          }),
          false,
        );
        setTimerNowMs(nowMs);
        switchTab(targetTab);
        showMessage.success("已抽取 " + res.questions.length + " 道题目，作答进度将自动保存");
      } catch (err) {
        showMessage.error(extractErrorMessage(err, "抽取题目失败，请先登录后重试"));
      } finally {
        setLoadingSession(false);
      }
    },
    [drawCount, mutateTabSession, switchTab, cancelInFlightDraftSave],
  );

  const handleDraw = useCallback(
    (
      mode: string,
      opts?: {
        question_id?: number;
        question_type?: string;
        knowledge_tag?: string;
        paper_code?: string;
        count?: number;
      },
      force = false,
    ) => {
      const targetTab = mode === "wrong_retry" ? null : modeToSessionTab(mode);
      const existing = targetTab ? tabSessionsRef.current[targetTab] : null;
      const hasUnfinishedAnswers = Boolean(
        existing &&
          !existing.paperResult &&
          Object.values(existing.answers).some((v) => isQuestionAnswered(v)),
      );
      if (!force && hasUnfinishedAnswers) {
        setPendingRedraw({ mode, opts });
        return;
      }
      void executeDraw(mode, opts);
    },
    [executeDraw],
  );

  const handleResumeMock = useCallback(async (attemptId: number) => {
    setLoadingSession(true);
    try {
      const active = await itExamApi.getActiveAttempt("mock", attemptId);
      if (!active || active.attempt_id !== attemptId) {
        showMessage.warning("未找到可恢复的模拟考草稿");
        void loadOverview();
        return;
      }
      applyResumedAttempt("mock", active);
      switchTab("mock");
      showMessage.success("已恢复上次未交卷的模拟考试");
    } catch (err) {
      showMessage.error(extractErrorMessage(err, "恢复模拟考失败"));
    } finally {
      setLoadingSession(false);
    }
  }, [applyResumedAttempt, loadOverview, switchTab]);

  const handleDiscardMock = useCallback(
    async (attemptId: number) => {
      setLoadingSession(true);
      try {
        await itExamApi.discardAttempt(attemptId);
        mutateTabSession("mock", () => null, false);
        showMessage.success("已放弃上次未交卷的模拟考试");
        void loadOverview();
      } catch (err) {
        showMessage.error(extractErrorMessage(err, "放弃草稿失败"));
      } finally {
        setLoadingSession(false);
      }
    },
    [loadOverview, mutateTabSession],
  );

  const handleClearCurrentSession = useCallback(async () => {
    if (!activeSessionTab || !currentTabState) return;
    if (isLoggedIn && !currentTabState.paperResult) {
      try {
        await itExamApi.discardAttempt(currentTabState.session.attempt_id);
      } catch {
        // 忽略远端清理异常
      }
    }
    mutateTabSession(activeSessionTab, () => null, false);
    void loadOverview();
  }, [activeSessionTab, currentTabState, isLoggedIn, mutateTabSession, loadOverview]);

  const updateAnswer = useCallback(
    (qId: number, val: ExamAnswerValue) => {
      if (!activeSessionTab) return;
      const qKey = String(qId);
      mutateTabSession(activeSessionTab, (prev) => {
        if (!prev) return null;
        const nextDirtyKeys = Array.from(new Set([...(prev.dirtyAnswerKeys || []), qKey]));
        return {
          ...prev,
          answers: { ...prev.answers, [qKey]: val },
          cloudDirty: true,
          dirtyAnswerKeys: nextDirtyKeys,
        };
      });
    },
    [activeSessionTab, mutateTabSession],
  );

  const setIndexInTab = useCallback(
    (nextIndex: number) => {
      if (!activeSessionTab) return;
      mutateTabSession(activeSessionTab, (prev) => {
        if (!prev) return null;
        const clamped = Math.max(0, Math.min(prev.session.questions.length - 1, nextIndex));
        return { ...prev, currentIndex: clamped };
      });
    },
    [activeSessionTab, mutateTabSession],
  );

  const toggleFlag = useCallback(
    (qId: number) => {
      if (!activeSessionTab) return;
      mutateTabSession(activeSessionTab, (prev) => {
        if (!prev) return null;
        const set = new Set(prev.flaggedIds);
        if (set.has(qId)) set.delete(qId);
        else set.add(qId);
        return { ...prev, flaggedIds: Array.from(set) };
      });
    },
    [activeSessionTab, mutateTabSession],
  );

  const handleCheckCurrent = useCallback(async () => {
    if (!currentQuestion || !session || !activeSessionTab) return;
    const ans = answers[String(currentQuestion.id)];
    if (!isQuestionAnswered(ans)) {
      showMessage.warning("请先作答后再判分");
      return;
    }
    const targetTab = activeSessionTab;
    const targetAttemptId = session.attempt_id;
    const targetQid = currentQuestion.id;
    const targetQKey = String(targetQid);
    const checkSeq = cancelInFlightDraftSave(targetTab);
    const pendingCheck = { attemptId: targetAttemptId };
    pendingChecksRef.current.add(pendingCheck);
    setCheckingId(targetQid);
    try {
      const preCheckState = tabSessionsRef.current[targetTab];
      const baseRevision = getSessionBaseRevision(
        preCheckState && preCheckState.session.attempt_id === targetAttemptId ? preCheckState : currentTabState,
      );
      const res = await itExamApi.checkQuestion(
        targetQid,
        ans,
        targetAttemptId,
        {
          ...(typeof baseRevision === "number" ? { base_revision: baseRevision } : {}),
          client_seq: checkSeq,
          client_session_id: clientSessionIdRef.current,
        },
      );
      const beforeMutate = tabSessionsRef.current[targetTab];
      const prevRevBefore =
        beforeMutate && beforeMutate.session.attempt_id === targetAttemptId
          ? (beforeMutate.serverDraftRevision ?? beforeMutate.session.draft_revision ?? 0)
          : (baseRevision ?? 0);
      const needsResyncAfterCheck = Boolean(
        res.stale_base_revision ||
          (typeof res.draft_revision === "number" && res.draft_revision !== prevRevBefore + 1),
      );
      mutateTabSession(
        targetTab,
        (prev) => {
          if (!prev || prev.session.attempt_id !== targetAttemptId) return prev ?? null;
          const prevRev = prev.serverDraftRevision ?? prev.session.draft_revision ?? 0;
          const canAdvanceRev =
            !res.stale_base_revision &&
            typeof res.draft_revision === "number" &&
            res.draft_revision === prevRev + 1;
          const nextRev = canAdvanceRev ? res.draft_revision : prev.serverDraftRevision;
          const answerStillMatches = answerValuesEqual(prev.answers[targetQKey], ans);
          const nextLastSynced = {
            ...(prev.lastSyncedAnswers ?? prev.session.draft_answers ?? {}),
            [targetQKey]: ans,
          };
          const nextDirtyKeys = (prev.dirtyAnswerKeys || []).filter(
            (k) => !(k === targetQKey && answerStillMatches),
          );
          const remainingDirty =
            nextDirtyKeys.length > 0 || !answerMapsEqual(prev.answers, nextLastSynced) ||
            prev.currentIndex !== (prev.session.current_index ?? 0) ||
            !sortedNumberArraysEqual(prev.flaggedIds, prev.session.flagged_ids || []);
          if (remainingDirty) {
            dirtyTabsRef.current.add(targetTab);
          } else {
            dirtyTabsRef.current.delete(targetTab);
          }
          return {
            ...prev,
            grades: answerStillMatches ? { ...prev.grades, [targetQid]: res } : prev.grades,
            serverDraftRevision: nextRev,
            lastSyncedAnswers: nextLastSynced,
            dirtyAnswerKeys: nextDirtyKeys,
            cloudDirty: remainingDirty,
          };
        },
        false,
      );
      if (needsResyncAfterCheck) {
        void resyncActiveAttempt(targetTab, targetAttemptId, { force: true, notifyOnConflict: true });
      }
      if (res.is_correct) showMessage.success("回答正确！（+" + res.earned_score + " 分）");
      else showMessage.warning("得分 " + res.earned_score + "/" + res.max_score + "，请查看解析");
      void loadOverview();
    } catch (err) {
      if (isDraftRevisionConflictError(err)) {
        void resyncActiveAttempt(targetTab, targetAttemptId, { force: true, notifyOnConflict: true });
        showMessage.warning("云端作答进度已有更新，正在为您自动同步最新版本，请同步后重试验答");
      } else if (isAttemptSettledOrClosedError(err)) {
        void reconcileSettledAttempt(targetTab, targetAttemptId);
      } else {
        showMessage.error(extractErrorMessage(err, "判分失败"));
      }
    } finally {
      pendingChecksRef.current.delete(pendingCheck);
      setCheckingId((prev) => (prev === targetQid ? null : prev));
    }
  }, [currentQuestion, session, activeSessionTab, currentTabState, answers, mutateTabSession, loadOverview, reconcileSettledAttempt, resyncActiveAttempt, cancelInFlightDraftSave]);

  const handleUploadOfficeFile = useCallback(
    async (file: File) => {
      if (!currentQuestion || !session || !activeSessionTab) return;
      const targetTab = activeSessionTab;
      const targetAttemptId = session.attempt_id;
      const targetQid = currentQuestion.id;
      const targetQKey = String(targetQid);
      const uploadSeq = cancelInFlightDraftSave(targetTab);
      setUploadingId(targetQid);
      const runUpload = (async () => {
        try {
          const preUploadState = tabSessionsRef.current[targetTab];
          const baseRevision = getSessionBaseRevision(
            preUploadState && preUploadState.session.attempt_id === targetAttemptId ? preUploadState : currentTabState,
          );
          const res = await itExamApi.uploadGradeOffice(
            targetQid,
            file,
            targetAttemptId,
            {
              ...(typeof baseRevision === "number" ? { base_revision: baseRevision } : {}),
              client_seq: uploadSeq,
              client_session_id: clientSessionIdRef.current,
            },
          );
          const beforeMutate = tabSessionsRef.current[targetTab];
          const prevRevBefore =
            beforeMutate && beforeMutate.session.attempt_id === targetAttemptId
              ? (beforeMutate.serverDraftRevision ?? beforeMutate.session.draft_revision ?? 0)
              : (baseRevision ?? 0);
          const needsResyncAfterUpload = Boolean(
            res.stale_base_revision ||
              (typeof res.draft_revision === "number" && res.draft_revision !== prevRevBefore + 1),
          );
          mutateTabSession(
            targetTab,
            (prev) => {
              if (!prev || prev.session.attempt_id !== targetAttemptId) return prev ?? null;
              const uploadedAnswer = { uploaded_filename: file.name, file_retained: false, graded: true };
              const nextAnswers = {
                ...prev.answers,
                [targetQKey]: uploadedAnswer,
              };
              const nextGrades = res.mock_blind_recorded
                ? prev.grades
                : { ...prev.grades, [targetQid]: res };
              const prevRev = prev.serverDraftRevision ?? prev.session.draft_revision ?? 0;
              const canAdvanceRev =
                !res.stale_base_revision &&
                typeof res.draft_revision === "number" &&
                res.draft_revision === prevRev + 1;
              const nextRev = canAdvanceRev ? res.draft_revision : prev.serverDraftRevision;
              const nextLastSynced = {
                ...(prev.lastSyncedAnswers ?? prev.session.draft_answers ?? {}),
                [targetQKey]: uploadedAnswer,
              };
              const nextDirtyKeys = (prev.dirtyAnswerKeys || []).filter((k) => k !== targetQKey);
              return {
                ...prev,
                answers: nextAnswers,
                grades: nextGrades,
                serverDraftRevision: nextRev,
                lastSyncedAnswers: nextLastSynced,
                dirtyAnswerKeys: nextDirtyKeys,
              };
            },
            false,
          );
          if (needsResyncAfterUpload) {
            void resyncActiveAttempt(targetTab, targetAttemptId, { force: true, notifyOnConflict: true });
          }
          if (res.mock_blind_recorded) {
            showMessage.success("已上传并完成静默阅卷（交卷后统一公布得分）");
          } else {
            showMessage.success("阅卷完成：得分 " + res.earned_score + " / " + res.max_score);
            void loadOverview();
          }
        } catch (err) {
          if (isDraftRevisionConflictError(err)) {
            void resyncActiveAttempt(targetTab, targetAttemptId, { force: true, notifyOnConflict: true });
            showMessage.warning("云端作答进度已有更新，正在为您自动同步最新版本，请同步后重新上传");
          } else if (isAttemptSettledOrClosedError(err)) {
            void reconcileSettledAttempt(targetTab, targetAttemptId);
          } else {
            showMessage.error(extractErrorMessage(err, "上传评分失败"));
          }
        } finally {
          setUploadingId((prev) => (prev === targetQid ? null : prev));
        }
      })();
      const bucket = pendingUploadsRef.current.get(targetAttemptId) || new Set<Promise<void>>();
      bucket.add(runUpload);
      pendingUploadsRef.current.set(targetAttemptId, bucket);
      void runUpload.finally(() => {
        const cur = pendingUploadsRef.current.get(targetAttemptId);
        if (cur) {
          cur.delete(runUpload);
          if (cur.size === 0) pendingUploadsRef.current.delete(targetAttemptId);
        }
      });
      await runUpload;
    },
    [currentQuestion, session, activeSessionTab, currentTabState, mutateTabSession, loadOverview, reconcileSettledAttempt, resyncActiveAttempt, cancelInFlightDraftSave],
  );

  const handleSubmitAttempt = useCallback(async () => {
    if (!session || !activeSessionTab) return;
    const targetTab = activeSessionTab;
    const targetAttemptId = session.attempt_id;
    cancelInFlightDraftSave(targetTab);
    setSubmitting(true);
    setSubmitConfirmOpen(false);
    try {
      const inFlight = pendingUploadsRef.current.get(targetAttemptId);
      if (inFlight && inFlight.size > 0) {
        await Promise.allSettled(Array.from(inFlight));
      }
      const latestSession = tabSessionsRef.current[targetTab];
      const matchedLatest =
        latestSession && latestSession.session.attempt_id === targetAttemptId ? latestSession : null;
      const finalAnswers = matchedLatest ? matchedLatest.answers : answers;
      const finalDuration = matchedLatest
        ? computeEffectiveTimer(matchedLatest, Date.now()).elapsedSec
        : elapsedSec;
      const finalBaseRevision = getSessionBaseRevision(matchedLatest ?? currentTabState);
      const submitSeq = cancelInFlightDraftSave(targetTab);
      const res = await itExamApi.submitAttempt(targetAttemptId, {
        duration_seconds: finalDuration,
        answers: finalAnswers,
        ...(typeof finalBaseRevision === "number" ? { base_revision: finalBaseRevision } : {}),
        client_seq: submitSeq,
        client_session_id: clientSessionIdRef.current,
      });
      const gradeMap: Record<number, QuestionGradeResult> = {};
      const gradedAnswers: Record<string, ExamAnswerValue> = {};
      for (const item of res.graded_items) {
        gradeMap[item.question_id] = item;
        if (item.student_answer !== undefined && item.student_answer !== null) {
          gradedAnswers[String(item.question_id)] = item.student_answer as ExamAnswerValue;
        }
      }
      const resolvedAnswers =
        res.submitted_answers && typeof res.submitted_answers === "object"
          ? res.submitted_answers
          : res.auto_settled_timeout
            ? gradedAnswers
            : null;
      dirtyTabsRef.current.delete(targetTab);
      mutateTabSession(
        targetTab,
        (prev) => {
          if (!prev || prev.session.attempt_id !== targetAttemptId) return prev ?? null;
          const nextAnswers = resolvedAnswers !== null ? resolvedAnswers : prev.answers;
          return {
            ...prev,
            answers: nextAnswers,
            paperResult: res,
            grades: gradeMap,
            elapsedSec: res.duration_seconds ?? finalDuration,
            cloudDirty: false,
            dirtyAnswerKeys: [],
            lastSyncedAnswers: { ...nextAnswers },
          };
        },
        false,
      );
      if (res.auto_settled_timeout) {
        showMessage.warning("考试时间已到，系统已按截止前云端暂存进度自动结算：" + res.earned_score + " / " + res.total_score);
      } else {
        showMessage.success("交卷成功！本次得分 " + res.earned_score + " / " + res.total_score);
        if (res.total_score > 0 && res.earned_score / res.total_score >= 0.85) {
          setCelebrateSignal((c) => c + 1);
        }
      }
      void loadOverview();
      void loadRecords();
    } catch (err) {
      if (isAttemptSettledOrClosedError(err)) {
        await reconcileSettledAttempt(targetTab, targetAttemptId);
      } else {
        showMessage.error(extractErrorMessage(err, "交卷评分失败"));
      }
    } finally {
      setSubmitting(false);
    }
  }, [session, activeSessionTab, currentTabState, elapsedSec, answers, mutateTabSession, loadOverview, loadRecords, reconcileSettledAttempt, cancelInFlightDraftSave]);

  // 模拟考 45 分钟到点自动交卷
  const autoSubmittedRef = useRef<number | null>(null);
  useEffect(() => {
    if (!isMockInProgress || !session || session.duration_minutes <= 0) return;
    if (remainingSec <= 0 && autoSubmittedRef.current !== session.attempt_id) {
      autoSubmittedRef.current = session.attempt_id;
      showMessage.warning("考试时间已到，系统正在自动交卷...");
      void handleSubmitAttempt();
    }
  }, [remainingSec, isMockInProgress, session, handleSubmitAttempt]);

  // 键盘快捷键（选择题 A-D + 左右切题）
  useEffect(() => {
    if (!isWorkspaceShowingSession || !session || !currentQuestion) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setIndexInTab(currentIndex - 1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setIndexInTab(currentIndex + 1);
      } else if (currentQuestion.section_type === "choice" && !paperResult) {
        const upper = e.key.toUpperCase();
        const opts = getChoiceOptions(currentQuestion);
        if (opts.some((o) => o.label.toUpperCase() === upper)) {
          e.preventDefault();
          updateAnswer(currentQuestion.id, upper);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isWorkspaceShowingSession, session, currentQuestion, currentIndex, paperResult, setIndexInTab, updateAnswer]);

  const handleOpenReview = useCallback(async (attemptId: number) => {
    setReviewOpen(true);
    setReviewLoading(true);
    try {
      const detail = await itExamApi.getAttemptDetail(attemptId);
      setReviewDetail(detail);
    } catch (err) {
      showMessage.error(extractErrorMessage(err, "加载答卷复盘详情失败"));
      setReviewOpen(false);
    } finally {
      setReviewLoading(false);
    }
  }, []);

  const handleResolveWrong = useCallback(
    async (questionId: number) => {
      try {
        await itExamApi.resolveWrongBookItem(questionId);
        showMessage.success("已将该题移出错题本");
        void loadRecords();
        void loadOverview();
      } catch (err) {
        showMessage.error(extractErrorMessage(err, "操作失败"));
      }
    },
    [loadRecords, loadOverview],
  );

  const theoryModules = useMemo(
    () => (overview?.knowledge_points || []).filter((kp) => kp.category === "theory"),
    [overview?.knowledge_points],
  );

  const unansweredCount = useMemo(() => {
    if (!session) return 0;
    return session.questions.filter((q) => !isQuestionAnswered(answers[String(q.id)])).length;
  }, [session, answers]);



  const timerTone =
    remainingSec <= 300
      ? "border-[color-mix(in_srgb,var(--ws-color-error)_35%,transparent)] bg-[var(--ws-color-error-soft)] text-destructive font-medium"
      : remainingSec <= 600
        ? "border-[color-mix(in_srgb,var(--ws-color-warning)_35%,transparent)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)] font-medium"
        : "text-text-base font-medium";

  const savedLabel = formatSavedTime(lastSavedAt || currentTabState?.savedAt || null);

  return (
    <div className="it-exam-viewport">
      <div className="it-exam-canvas">
        {/* 顶部 C1 工作区栏 */}
        <header className="it-exam-topbar">
          {isMockInProgress && session ? (
            <>
              <div className="it-exam-topbar-brand min-w-0">
                <span className="inline-flex h-[var(--ws-control-height-sm)] shrink-0 items-center gap-1 rounded-full border border-[color-mix(in_srgb,var(--ws-color-primary)_26%,transparent)] bg-[var(--ws-color-primary-soft)] px-2.5 text-xs font-medium text-primary">
                  <Clock className="h-3.5 w-3.5" />
                  模拟考场
                </span>
                <span className="it-exam-topbar-divider" aria-hidden="true" />
                <h1 className="it-exam-topbar-title truncate">{session.title}</h1>
                {savedLabel && (
                  <span className="hidden shrink-0 font-mono text-xs tabular-nums text-text-tertiary sm:inline">
                    · 已保存 {savedLabel}
                  </span>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <span className={"it-exam-timer-badge " + timerTone}>
                  <Clock className="h-3.5 w-3.5" />
                  <span>{formatTimer(remainingSec)}</span>
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-[var(--ws-control-height)] px-3 text-xs"
                  disabled={savingDraft}
                  onClick={() => void persistCloudDraft("mock", false)}
                >
                  <Save className="mr-1 h-3.5 w-3.5" />
                  暂存
                </Button>
                <Button
                  size="sm"
                  className="h-[var(--ws-control-height)] px-3.5 text-xs"
                  disabled={submitting || uploadingId !== null}
                  onClick={() => setSubmitConfirmOpen(true)}
                >
                  {submitting ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Send className="mr-1.5 h-3.5 w-3.5" />}
                  交卷评分
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className="it-exam-topbar-brand">
                <button
                  type="button"
                  className="it-exam-back-btn"
                  onClick={() => navigate("/it-technology")}
                  aria-label="返回信息技术"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>信息技术</span>
                </button>
                <span className="it-exam-topbar-divider" aria-hidden="true" />
                <h1 className="it-exam-topbar-title">信息技术会考</h1>
                {overview && (
                  <span className="it-exam-stats-pill inline-flex">
                    母题 {overview.bank_stats.total_unique} 道 · 真题 {overview.papers.length} 套
                  </span>
                )}
              </div>

              <nav className="it-exam-tab-track" aria-label="会考板块切换">
                {TAB_ITEMS.map((item) => {
                  const active = activeTab === item.key;
                  const hasLive = isSessionTab(item.key) && Boolean(tabSessions[item.key] && !tabSessions[item.key]?.paperResult);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => switchTab(item.key)}
                      className={"it-exam-tab-btn" + (active ? " it-exam-tab-btn-active" : "")}
                    >
                      {item.icon}
                      <span>{item.label}</span>
                      {hasLive && !active && (
                        <span className="h-1.5 w-1.5 rounded-full bg-primary" title="有进行中的作答进度" />
                      )}
                    </button>
                  );
                })}
              </nav>
            </>
          )}
        </header>

        {/* 专项筛选子工具栏（全部控件统一 32px / --ws-control-height） */}
        {!isMockInProgress && (activeTab === "choice" || activeTab === "operation" || activeTab === "comprehensive") && (
          <div className="it-exam-subbar">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {activeTab === "choice" && (
                <>
                  <span className="font-medium text-text-secondary">模块</span>
                  <select
                    aria-label="选择考点模块"
                    value={choiceTag}
                    onChange={(e) => setChoiceTag(e.target.value)}
                    className="it-exam-select"
                  >
                    <option value="">全部 8 大理论模块</option>
                    {theoryModules.map((kp) => (
                      <option key={kp.id} value={kp.title}>
                        {kp.module_name}（{kp.question_count ?? 0}题）
                      </option>
                    ))}
                  </select>
                  <span className="ml-1 font-medium text-text-secondary">题量</span>
                  <select
                    aria-label="选择抽题数量"
                    value={drawCount}
                    onChange={(e) => setDrawCount(Number(e.target.value))}
                    className="it-exam-select font-mono tabular-nums"
                  >
                    <option value={10}>10 题</option>
                    <option value={15}>15 题</option>
                    <option value={25}>25 题</option>
                  </select>
                </>
              )}

              {activeTab === "operation" && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { key: "", label: "全部操作题 (" + (overview?.bank_stats.operation ?? 0) + ")" },
                    { key: "op_python", label: "Python 编程 (" + (overview?.bank_stats.op_python ?? 0) + ")" },
                    { key: "op_excel", label: "WPS/Excel (" + (overview?.bank_stats.op_excel ?? 0) + ")" },
                    { key: "op_access", label: "Access (" + (overview?.bank_stats.op_access ?? 0) + ")" },
                  ].map((item) => {
                    const active = opType === item.key;
                    return (
                      <button
                        key={item.key || "all"}
                        type="button"
                        onClick={() => setOpType(item.key as "" | "op_python" | "op_excel" | "op_access")}
                        className={"it-exam-filter-pill tabular-nums" + (active ? " it-exam-filter-pill-active" : "")}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {activeTab === "comprehensive" && (
                <span className="inline-flex h-[var(--ws-control-height)] items-center text-text-secondary">
                  综合分析去重母题共{" "}
                  <strong className="mx-1 font-mono font-medium tabular-nums text-text-base">
                    {overview?.bank_stats.comprehensive ?? 0}
                  </strong>{" "}
                  道 · 左材料右子题对照作答
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isWorkspaceShowingSession && !paperResult && savedLabel && (
                <span className="hidden h-[var(--ws-control-height)] items-center font-mono text-xs tabular-nums text-text-tertiary sm:inline-flex">
                  已自动保存 {savedLabel}
                </span>
              )}
              {isWorkspaceShowingSession && !paperResult && activeSessionTab && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-[var(--ws-control-height)] px-3 text-xs"
                  disabled={savingDraft}
                  onClick={() => void persistCloudDraft(activeSessionTab, false)}
                >
                  <Save className="mr-1 h-3.5 w-3.5" />
                  暂存
                </Button>
              )}
              <Button
                size="sm"
                variant={isWorkspaceShowingSession ? "secondary" : "default"}
                className="h-[var(--ws-control-height)] px-3 text-xs"
                disabled={loadingSession}
                onClick={() =>
                  handleDraw(activeTab, {
                    question_type: activeTab === "operation" ? opType || undefined : undefined,
                    knowledge_tag: activeTab === "choice" ? choiceTag || undefined : undefined,
                    count: activeTab === "choice" ? drawCount : activeTab === "operation" ? 3 : 2,
                  })
                }
              >
                {loadingSession ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Play className="mr-1.5 h-3.5 w-3.5" />}
                {isWorkspaceShowingSession ? "换一批" : "开始防重抽题"}
              </Button>
              {isWorkspaceShowingSession && !paperResult && (
                <Button
                  size="sm"
                  className="h-[var(--ws-control-height)] px-3.5 text-xs"
                  disabled={submitting || uploadingId !== null}
                  onClick={() => setSubmitConfirmOpen(true)}
                >
                  <Send className="mr-1 h-3.5 w-3.5" />
                  提交本组
                </Button>
              )}
            </div>
          </div>
        )}

        {/* 整卷提交玉露学情成绩单 */}
        {paperResult && isWorkspaceShowingSession && (() => {
          const scorePct =
            paperResult.total_score > 0
              ? Math.round((paperResult.earned_score / paperResult.total_score) * 100)
              : 0;
          const moduleMap = new Map<string, { label: string; correct: number; total: number }>();
          let firstWrongIndex = -1;
          (session?.questions || []).forEach((q, idx) => {
            const g = grades[q.id];
            const modLabel =
              q.knowledge_tag?.trim() ||
              getSectionLabel(q.section_type, q.question_type);
            const cur = moduleMap.get(modLabel) ?? { label: modLabel, correct: 0, total: 0 };
            cur.total += 1;
            if (g?.is_correct) {
              cur.correct += 1;
            } else if (firstWrongIndex < 0) {
              firstWrongIndex = idx;
            }
            moduleMap.set(modLabel, cur);
          });
          const moduleStats = Array.from(moduleMap.values())
            .sort((a, b) => a.correct / a.total - b.correct / b.total)
            .slice(0, 4);

          return (
            <div
              className="it-exam-report-card shrink-0 border-b border-[var(--ws-color-border-secondary)] px-5 py-3.5"
              role="region"
              aria-label="玉露学情成绩单"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-text-base">
                    <Award className="h-4 w-4 text-primary" />
                    <span>{paperResult.title} · 得分</span>
                    <span className="font-mono text-base font-medium tabular-nums text-primary">
                      <AnimatedNumber
                        value={paperResult.earned_score}
                        decimals={Number.isInteger(paperResult.earned_score) ? 0 : 1}
                      />{" "}
                      / {paperResult.total_score}
                    </span>
                    <span className="inline-flex items-center rounded-full border border-[color-mix(in_srgb,var(--ws-color-primary)_24%,transparent)] bg-[var(--ws-color-surface)] px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-primary">
                      得分率 <AnimatedNumber value={scorePct} suffix="%" />
                    </span>
                    {paperResult.total_score > 0 &&
                      paperResult.earned_score / paperResult.total_score >= 0.85 && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[color-mix(in_srgb,var(--ws-color-dawn)_38%,transparent)] bg-[var(--ws-color-dawn-soft)] px-2 py-0.5 text-xs font-medium text-[var(--ws-color-primary)]">
                          <HomeMorningSproutIcon className="h-3.5 w-3.5" />
                          {paperResult.earned_score >= paperResult.total_score ? "满分通关" : "高分通过"}
                        </span>
                      )}
                  </div>
                  <p className="text-xs text-text-secondary">{paperResult.ai_summary}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {firstWrongIndex >= 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-[var(--ws-control-height)] px-3 text-xs text-[var(--ws-color-warning)] border-[color-mix(in_srgb,var(--ws-color-warning)_36%,transparent)] hover:bg-[var(--ws-color-warning-soft)]"
                      onClick={() => setIndexInTab(firstWrongIndex)}
                    >
                      跳至首道错题
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-[var(--ws-control-height)] px-3 text-xs"
                    onClick={() => void handleOpenReview(paperResult.attempt_id)}
                  >
                    <Eye className="mr-1.5 h-3.5 w-3.5" />
                    逐题复盘
                  </Button>
                  <Button
                    size="sm"
                    className="h-[var(--ws-control-height)] px-3.5 text-xs"
                    onClick={() => void handleClearCurrentSession()}
                  >
                    <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                    返回大厅
                  </Button>
                </div>
              </div>

              {moduleStats.length > 0 && (
                <div className="it-exam-report-bars mt-3">
                  {moduleStats.map((mod) => {
                    const ratio = mod.total > 0 ? Math.round((mod.correct / mod.total) * 100) : 0;
                    const tone = ratio >= 80 ? "good" : ratio >= 50 ? "mid" : "weak";
                    return (
                      <div key={mod.label} className="it-exam-report-bar-item">
                        <div className="it-exam-report-bar-head">
                          <span className="truncate" title={mod.label}>{mod.label}</span>
                          <span className="font-mono tabular-nums">{mod.correct}/{mod.total}</span>
                        </div>
                        <div className="it-exam-report-bar-track" aria-hidden="true">
                          <div
                            className={`it-exam-report-bar-fill it-exam-report-bar-fill--${tone}`}
                            style={{ transform: `scaleX(${Math.max(0.06, ratio / 100)})` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {/* 主体内容区（独立滚动，绝不裁切！） */}
        {activeTab === "mock" && !isWorkspaceShowingSession && (
          <MockExamHub
            papers={overview?.papers || []}
            activeMock={overview?.active_mock_attempt}
            loading={loadingSession || loadingOverview}
            onStartRandomMock={() => handleDraw("mock_random", { count: 29 }, true)}
            onStartPaper={(code) => handleDraw("mock_paper", { paper_code: code, count: 29 }, true)}
            onResumeMock={(id) => void handleResumeMock(id)}
            onDiscardMock={(id) => void handleDiscardMock(id)}
          />
        )}

        {activeTab === "knowledge" && (
          <KnowledgeManualView
            knowledgePoints={overview?.knowledge_points || []}
            highlightedKeyword={kpHighlight}
            onPracticeKnowledgePoint={(kp) => {
              if (kp.category === "python") {
                setOpType("op_python");
                handleDraw("operation", { question_type: "op_python", count: 3 });
              } else if (kp.category === "office") {
                setOpType("op_excel");
                handleDraw("operation", { question_type: "op_excel", count: 2 });
              } else {
                setChoiceTag(kp.title);
                handleDraw("choice", { knowledge_tag: kp.title, count: 15 });
              }
            }}
          />
        )}

        {activeTab === "records" && (
          <StudentRecordsView
            overview={overview}
            records={records}
            loading={loadingSession}
            onStartWrongRetry={(opts) =>
              handleDraw(
                "wrong_retry",
                {
                  question_id: opts?.questionId,
                  question_type: opts?.questionType,
                  count: opts?.questionId ? 1 : 10,
                },
                true,
              )
            }
            onResolveWrongItem={(qid) => void handleResolveWrong(qid)}
            onReviewAttempt={(id) => void handleOpenReview(id)}
            onPracticeModule={(mod) => {
              setChoiceTag(mod);
              handleDraw("choice", { knowledge_tag: mod, count: 15 });
            }}
          />
        )}

        {/* 专项未抽题时的 C1 发丝模块入口 */}
        {(activeTab === "choice" || activeTab === "operation" || activeTab === "comprehensive") && !isWorkspaceShowingSession && (
          <div className="it-exam-scroll-body px-5 py-6">
            <div className="it-exam-question-shell-wide space-y-5">
              <div className="space-y-1.5">
                <h2 className="text-base font-medium text-text-base">
                  {activeTab === "choice"
                    ? "按 8 大理论模块精准刷题（共 " + (overview?.bank_stats.choice ?? 0) + " 道去重母题）"
                    : activeTab === "operation"
                      ? "操作题专项实训（共 " + (overview?.bank_stats.operation ?? 0) + " 道 · Python 浏览器试运行 + Office 内存阅卷）"
                      : "综合分析情境大题（共 " + (overview?.bank_stats.comprehensive ?? 0) + " 道 · 左材料右子题对照作答）"}
                </h2>
                <p className="text-xs leading-relaxed text-text-secondary">
                  {activeTab === "choice"
                    ? "点击任意理论模块立即按「未做新题 > 历史错题 > 最早做过」防重抽题；作答过程实时自动保存，切换标签或刷新页面均不丢失。"
                    : activeTab === "operation"
                      ? "选择上方题型筛选后点击「开始防重抽题」或点选下方专项入口，进入沉浸式实训工作台，作答过程全程自动保存。"
                      : "直接点击「开始防重抽题」或下方入口进入双栏对照工作台，左侧吸顶展示情境材料，右侧分步子题作答并全程自动保存。"}
                </p>
              </div>

              {activeTab === "choice" && theoryModules.length > 0 && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {theoryModules.map((kp) => {
                    const isSelected = choiceTag === kp.title;
                    return (
                      <button
                        key={kp.id}
                        type="button"
                        onClick={() => {
                          setChoiceTag(kp.title);
                          handleDraw("choice", { knowledge_tag: kp.title, count: drawCount });
                        }}
                        className={"it-exam-module-card group" + (isSelected ? " it-exam-module-card-active" : "")}
                      >
                        <div className="line-clamp-2 text-sm font-medium leading-snug text-text-base" title={kp.module_name}>
                          {kp.module_name}
                        </div>
                        <div className="flex items-center justify-between gap-3 pt-1">
                          <span className="font-mono text-xs tabular-nums text-text-tertiary">
                            {kp.question_count ?? 0} 道关联母题
                          </span>
                          <ChevronRight
                            className={
                              "h-4 w-4 shrink-0 transition-colors " +
                              (isSelected ? "text-primary" : "text-text-tertiary group-hover:text-primary")
                            }
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {activeTab === "operation" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {[
                    {
                      key: "op_python" as const,
                      title: "Python 编程填空",
                      desc: (overview?.bank_stats.op_python ?? 0) + " 道 · 代码空位联动 + 浏览器 Pyodide 试运行",
                    },
                    {
                      key: "op_excel" as const,
                      title: "WPS / Excel 表格操作",
                      desc: (overview?.bank_stats.op_excel ?? 0) + " 道 · 素材下载 + 内存即判即焚",
                    },
                    {
                      key: "op_access" as const,
                      title: "Access 数据库操作",
                      desc: (overview?.bank_stats.op_access ?? 0) + " 道 · 数据表与查询结构自动评分",
                    },
                  ].map((item) => {
                    const isSelected = opType === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          setOpType(item.key);
                          handleDraw("operation", { question_type: item.key, count: 3 });
                        }}
                        className={"it-exam-module-card group" + (isSelected ? " it-exam-module-card-active" : "")}
                      >
                        <div className="space-y-1.5">
                          <div className="text-sm font-medium text-text-base">{item.title}</div>
                          <div className="text-xs leading-relaxed tabular-nums text-text-tertiary">{item.desc}</div>
                        </div>
                        <div className="flex items-center justify-between gap-3 pt-1 text-xs font-medium text-primary">
                          <span>进入实训</span>
                          <ChevronRight className="h-4 w-4 shrink-0" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {activeTab === "comprehensive" && (
                <div className="it-exam-soft-block flex flex-wrap items-center justify-between gap-4 px-4 py-4">
                  <div className="space-y-1">
                    <div className="text-sm font-medium text-text-base">
                      双栏对照实训 · 左侧吸顶情境材料 + 右侧分步子题作答
                    </div>
                    <p className="text-xs text-text-secondary">
                      每次按防重策略抽取 2 道大题，涵盖单选、多选、判断与填空子题，支持即时逐题判分。
                    </p>
                  </div>
                  <Button
                    size="sm"
                    className="h-[var(--ws-control-height)] shrink-0 px-4 text-xs"
                    disabled={loadingSession}
                    onClick={() => handleDraw("comprehensive", { count: 2 })}
                  >
                    <Play className="mr-1.5 h-3.5 w-3.5" />
                    抽取 2 道综合分析情境大题
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 答题主工作区：左侧独立滚动题面 + 右侧固定答题卡轨 */}
        {isWorkspaceShowingSession && session && currentQuestion && (
          <div className="it-exam-split-body">
            <main className="it-exam-main-pane">
              <div
                className={
                  "space-y-5 pb-8 " +
                  (currentQuestion.section_type === "comprehensive"
                    ? "it-exam-question-shell-wide"
                    : "it-exam-question-shell")
                }
              >
                {/* 题头元信息与存疑 */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-sm border border-[color-mix(in_srgb,var(--ws-color-primary)_26%,transparent)] bg-[var(--ws-color-primary-soft)] px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-primary">
                      第 {currentIndex + 1} / {session.questions.length} 题
                    </span>
                    <span className="inline-flex items-center rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-0.5 text-xs font-medium tabular-nums text-text-secondary">
                      {getSectionLabel(currentQuestion.section_type, currentQuestion.question_type)} · {currentQuestion.score} 分
                    </span>
                    {currentQuestion.knowledge_tag && (
                      <button
                        type="button"
                        onClick={() => {
                          setKpHighlight(currentQuestion.knowledge_tag || "");
                          switchTab("knowledge");
                        }}
                        className="rounded-sm border-0 bg-transparent px-1 py-0.5 text-xs text-text-secondary underline-offset-2 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)]"
                        title="前往考点手册（当前答题进度自动保留）"
                      >
                        {currentQuestion.knowledge_tag}
                      </button>
                    )}
                    {currentQuestion.appear_count > 1 && (
                      <span className="inline-flex items-center rounded-sm border border-[color-mix(in_srgb,var(--ws-color-warning)_26%,transparent)] bg-[var(--ws-color-warning-soft)] px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-[var(--ws-color-warning)]">
                        高频 ×{currentQuestion.appear_count}
                      </span>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className={
                      "h-[var(--ws-control-height-sm)] px-2.5 text-xs " +
                      (flaggedSet.has(currentQuestion.id)
                        ? "border border-[color-mix(in_srgb,var(--ws-color-warning)_32%,transparent)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)] hover:bg-[var(--ws-color-warning-soft)] hover:text-[var(--ws-color-warning)]"
                        : "text-text-tertiary hover:text-text-base")
                    }
                    onClick={() => toggleFlag(currentQuestion.id)}
                  >
                    <Flag className={"mr-1 h-3.5 w-3.5 " + (flaggedSet.has(currentQuestion.id) ? "fill-current" : "")} />
                    {flaggedSet.has(currentQuestion.id) ? "已标存疑" : "标记存疑"}
                  </Button>
                </div>

                {/* 题干（综合题与选择题在各自视图内部渲染经清洗的题干；操作题在此统一渲染） */}
                {currentQuestion.section_type !== "comprehensive" && currentQuestion.section_type !== "choice" && (
                  <ExamStemView
                    stem={currentQuestion.stem_md}
                    questionType={currentQuestion.question_type}
                    onPreviewImage={setLightboxSrc}
                  />
                )}

                {/* 题型交互区 */}
                {currentQuestion.section_type === "choice" && (
                  <ChoiceQuestionView
                    question={currentQuestion}
                    selected={typeof answers[String(currentQuestion.id)] === "string" ? (answers[String(currentQuestion.id)] as string) : ""}
                    onSelect={(label) => updateAnswer(currentQuestion.id, label)}
                    grade={isMockInProgress ? undefined : currentGrade}
                    disabled={Boolean(paperResult)}
                    onPreviewImage={setLightboxSrc}
                  />
                )}

                {currentQuestion.question_type === "op_python" && (
                  <PythonExamRunner
                    question={currentQuestion}
                    attemptId={session.attempt_id}
                    value={
                      typeof answers[String(currentQuestion.id)] === "object" &&
                      answers[String(currentQuestion.id)] !== null &&
                      !Array.isArray(answers[String(currentQuestion.id)])
                        ? (answers[String(currentQuestion.id)] as Record<string, string>)
                        : {}
                    }
                    onChange={(next) => updateAnswer(currentQuestion.id, next)}
                    grade={isMockInProgress ? undefined : currentGrade}
                    disabled={Boolean(paperResult)}
                  />
                )}

                {(currentQuestion.question_type === "op_excel" || currentQuestion.question_type === "op_access") && (
                  <OfficeUploadPanel
                    question={currentQuestion}
                    attemptId={session.attempt_id}
                    uploadedFilename={
                      typeof answers[String(currentQuestion.id)] === "object" &&
                      answers[String(currentQuestion.id)] !== null &&
                      "uploaded_filename" in (answers[String(currentQuestion.id)] as Record<string, unknown>)
                        ? String((answers[String(currentQuestion.id)] as Record<string, unknown>).uploaded_filename || "")
                        : undefined
                    }
                    grade={isMockInProgress ? undefined : currentGrade}
                    uploading={uploadingId === currentQuestion.id}
                    disabled={Boolean(paperResult)}
                    onUploadFile={(file) => void handleUploadOfficeFile(file)}
                  />
                )}

                {currentQuestion.section_type === "comprehensive" && (
                  <ComprehensiveQuestionView
                    question={currentQuestion}
                    value={
                      typeof answers[String(currentQuestion.id)] === "object" &&
                      answers[String(currentQuestion.id)] !== null &&
                      !Array.isArray(answers[String(currentQuestion.id)])
                        ? (answers[String(currentQuestion.id)] as Record<string, string | boolean | string[]>)
                        : {}
                    }
                    onChange={(next) => updateAnswer(currentQuestion.id, next)}
                    grade={isMockInProgress ? undefined : currentGrade}
                    disabled={Boolean(paperResult)}
                    onPreviewImage={setLightboxSrc}
                  />
                )}

                {/* 判分与解析结果（练习模式或交卷后展示） */}
                {currentGrade && !isMockInProgress && (
                  <div
                    className={
                      "space-y-2.5 rounded-md border p-4 text-sm " +
                      (currentGrade.is_correct
                        ? "border-[color-mix(in_srgb,var(--ws-color-success)_28%,transparent)] bg-[var(--ws-color-success-soft)]"
                        : "border-[color-mix(in_srgb,var(--ws-color-warning)_30%,transparent)] bg-[var(--ws-color-warning-soft)]")
                    }
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium">
                      <span
                        className={
                          "font-mono tabular-nums " +
                          (currentGrade.is_correct ? "text-[var(--ws-color-success)]" : "text-[var(--ws-color-warning)]")
                        }
                      >
                        {currentGrade.is_correct ? "回答正确" : "判分反馈"} · 得分 {currentGrade.earned_score} / {currentGrade.max_score}
                      </span>
                      {currentGrade.correct_answer !== undefined && currentQuestion.section_type === "choice" && (
                        <span className="text-text-secondary">
                          标准答案：<strong className="font-mono font-medium text-text-base">{String(currentGrade.correct_answer)}</strong>
                        </span>
                      )}
                    </div>
                    {currentGrade.feedback && <div className="text-sm leading-relaxed text-text-base">{currentGrade.feedback}</div>}
                    {currentGrade.analysis_md && (
                      <div
                        className="it-exam-rich-html border-t border-[var(--ws-color-border-secondary)] pt-2.5 text-sm text-text-secondary"
                        dangerouslySetInnerHTML={{ __html: renderSafeHtml(currentGrade.analysis_md) }}
                      />
                    )}
                  </div>
                )}

                {/* 底部切题与单题核对栏 */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--ws-color-border-secondary)] pt-5">
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-[var(--ws-control-height)] px-3 text-xs"
                      disabled={currentIndex === 0}
                      onClick={() => setIndexInTab(currentIndex - 1)}
                    >
                      <ChevronLeft className="mr-1 h-4 w-4" />
                      上一题
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-[var(--ws-control-height)] px-3 text-xs"
                      disabled={currentIndex >= session.questions.length - 1}
                      onClick={() => setIndexInTab(currentIndex + 1)}
                    >
                      下一题
                      <ChevronRight className="ml-1 h-4 w-4" />
                    </Button>
                  </div>

                  <div className="flex items-center gap-2">
                    {!isMockInProgress &&
                      !paperResult &&
                      currentQuestion.question_type !== "op_excel" &&
                      currentQuestion.question_type !== "op_access" && (
                        <Button
                          size="sm"
                          variant="secondary"
                          className="h-[var(--ws-control-height)] px-3.5 text-xs"
                          disabled={checkingId === currentQuestion.id}
                          onClick={() => void handleCheckCurrent()}
                        >
                          {checkingId === currentQuestion.id ? (
                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                          )}
                          立即判分并看解析
                        </Button>
                      )}
                    {!paperResult && currentIndex === session.questions.length - 1 && (
                      <Button
                        size="sm"
                        className="h-[var(--ws-control-height)] px-3.5 text-xs"
                        disabled={submitting || uploadingId !== null}
                        onClick={() => setSubmitConfirmOpen(true)}
                      >
                        <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                        {isMockInProgress ? "交卷评分" : "提交本组计入成绩"}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </main>

            <aside className="it-exam-sheet-rail">
              <ExamAnswerSheet
                questions={session.questions}
                currentIndex={currentIndex}
                answers={answers}
                grades={grades}
                flaggedIds={flaggedSet}
                isMockMode={isMockInProgress}
                onSelectIndex={setIndexInTab}
              />
            </aside>
          </div>
        )}
      </div>

      {/* 交卷确认弹窗 */}
      <AlertDialog open={submitConfirmOpen} onOpenChange={setSubmitConfirmOpen}>
        <AlertDialogContent className="border border-[var(--ws-color-border-secondary)] bg-surface p-6 gap-4">
          <AlertDialogHeader>
            <AlertDialogTitle>{isMockInProgress ? "确认结束模拟考试并交卷？" : "确认提交本组练习并评分？"}</AlertDialogTitle>
            <AlertDialogDescription>
              {unansweredCount > 0
                ? "当前还有 " + unansweredCount + " 道题未作答，交卷后未答题目将计 0 分并自动收录进错题本。"
                : "所有题目均已作答，交卷后系统将生成逐题评分解析并记录到个人学情曲线。"}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 pt-2 sm:space-x-0">
            <AlertDialogCancel className="h-[var(--ws-control-height)]">继续检查</AlertDialogCancel>
            <AlertDialogAction
              className="h-[var(--ws-control-height)]"
              disabled={submitting || uploadingId !== null}
              onClick={() => void handleSubmitAttempt()}
            >
              确认交卷
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 换一批确认弹窗（防止误触丢失当前未提交作答） */}
      <AlertDialog open={pendingRedraw !== null} onOpenChange={(open) => !open && setPendingRedraw(null)}>
        <AlertDialogContent className="border border-[var(--ws-color-border-secondary)] bg-surface p-6 gap-4">
          <AlertDialogHeader>
            <AlertDialogTitle>切换为一组新题目？</AlertDialogTitle>
            <AlertDialogDescription>
              当前这组题目还有未提交的作答内容。重新抽题将替换为新的一组题目；如果你想保留当前成绩，请先点击「提交本组」。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 pt-2 sm:space-x-0">
            <AlertDialogCancel className="h-[var(--ws-control-height)]">保留当前进度</AlertDialogCancel>
            <AlertDialogAction
              className="h-[var(--ws-control-height)]"
              onClick={() => {
                const req = pendingRedraw;
                setPendingRedraw(null);
                if (req) void executeDraw(req.mode, req.opts);
              }}
            >
              确认换新题
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ExamImageLightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />
      <AttemptReviewDialog
        open={reviewOpen}
        loading={reviewLoading}
        detail={reviewDetail}
        onClose={() => setReviewOpen(false)}
        onPreviewImage={setLightboxSrc}
      />
      <CelebrationBurst trigger={celebrateSignal} sound="milestone" />
    </div>
  );
};

export default ITExamPage;
