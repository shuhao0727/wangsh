/**
 * 自主检测浮动窗口 - 学生端
 * 3 个视图：列表 → 答题 → 结果（含画像 Tab）
 */
import { showMessage } from "@/lib/toast";
import React, { useCallback, useEffect, useRef, useState } from "react";
import ReactDOM from "react-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleX,
  FilePenLine,
  Loader2,
  Pin,
  PinOff,
  RotateCcw,
  X,
} from "lucide-react";
import { BasicProfileView, AdvancedProfileView, AdvancedProfileEmpty } from "@components/ProfileView";
import {
  assessmentSessionApi,
  profileApi,
  type AvailableAssessment,
  type QuestionForStudent,
  type AnswerResult,
  type SessionResultResponse,
  type BasicProfileResponse,
  type StudentProfile,
} from "@services/assessment";
import EmptyState from "@components/Common/EmptyState";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import { cn } from "@/lib/utils";
import "./ChatArea.css";

const STORAGE_KEYS = {
  FLOATING_POS: "assessment_floating_pos",
  FLOATING_SIZE: "assessment_floating_size",
  FLOATING_PINNED: "assessment_floating_pinned",
};

type ViewType = "list" | "quiz" | "result";

interface Props {
  isAuthenticated: boolean;
  isStudent: boolean;
  isAdmin: boolean;
  userId?: number;
}

const DEFAULT_W = 560;
const DEFAULT_H = 620;
const PROFILE_POLL_INTERVAL_MS = 3000;
const MAX_PROFILE_POLL_ATTEMPTS = 40; // 约 2 分钟

/** 同一 config_id 只保留最新一条画像 */
function dedup(profiles: StudentProfile[]): StudentProfile[] {
  const map = new Map<string, StudentProfile>();
  for (const p of profiles) {
    const key = `${p.config_id ?? ""}`;
    const existing = map.get(key);
    if (!existing || p.id > existing.id) map.set(key, p);
  }
  return Array.from(map.values()).sort((a, b) => b.id - a.id);
}

function parseQuestionOptions(options: string | null): string[] {
  if (!options) return [];
  try {
    const parsed = JSON.parse(options);
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === "object") {
      return Object.entries(parsed).map(([key, value]) => `${key}. ${value}`);
    }
  } catch {
    // Historical questions may have no valid option list.
  }
  return [];
}

const clampPercent = (value?: number | null) => {
  if (typeof value !== "number" || Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(100, value));
};

const InlineTooltip = ({
  title,
  children,
}: {
  title: React.ReactNode;
  children: React.ReactElement;
}) => (
  <Tooltip>
    <TooltipTrigger asChild>{children}</TooltipTrigger>
    <TooltipContent>{title}</TooltipContent>
  </Tooltip>
);

const LineProgress = ({
  percent,
  color,
}: {
  percent: number;
  color: string;
}) => {
  const safePercent = clampPercent(percent);
  return (
    <div className="h-1.5 w-full overflow-hidden rounded bg-[var(--ws-color-border-secondary)]">
      <div className="h-full transition-all" style={{ width: `${safePercent}%`, backgroundColor: color }} />
    </div>
  );
};

const CircleProgress = ({
  percent,
  size = 56,
  strokeColor = "var(--ws-color-purple)",
  text,
}: {
  percent: number;
  size?: number;
  strokeColor?: string;
  text?: React.ReactNode;
}) => {
  const safePercent = clampPercent(percent);
  const strokeWidth = Math.max(6, Math.round(size * 0.1));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (safePercent / 100) * circumference;
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--ws-color-border-secondary)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
      </svg>
      <span className="absolute text-sm font-semibold" style={{ color: strokeColor }}>
        {text ?? `${Math.round(safePercent)}%`}
      </span>
    </div>
  );
};

const AssessmentPanel: React.FC<Props> = ({ isAuthenticated, userId }) => {
  // ─── 窗口状态 ───
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(() => {
    try { return localStorage.getItem(STORAGE_KEYS.FLOATING_PINNED) === "true"; } catch { return false; }
  });
  const [pos, setPos] = useState(() => {
    const defaultX = Math.max(16, (typeof window !== "undefined" ? window.innerWidth : 1280) - DEFAULT_W - 24);
    try {
      const s = localStorage.getItem(STORAGE_KEYS.FLOATING_POS);
      return s ? JSON.parse(s) : { x: defaultX, y: 92 };
    } catch { return { x: defaultX, y: 92 }; }
  });
  const [size, _setSize] = useState(() => {
    try {
      const s = localStorage.getItem(STORAGE_KEYS.FLOATING_SIZE);
      return s ? JSON.parse(s) : { w: DEFAULT_W, h: DEFAULT_H };
    } catch { return { w: DEFAULT_W, h: DEFAULT_H }; }
  });

  // ─── 业务状态 ───
  const [view, setView] = useState<ViewType>("list");
  const [loading, setLoading] = useState(false);
  const [availableList, setAvailableList] = useState<AvailableAssessment[]>([]);
  // 答题
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [configTitle, setConfigTitle] = useState("");
  const [questions, setQuestions] = useState<QuestionForStudent[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answerResults, setAnswerResults] = useState<Map<number, AnswerResult>>(new Map());
  const [submittingAnswerId, setSubmittingAnswerId] = useState<number | null>(null);
  // Shared synchronous lock: React disabled state cannot protect same-batch events
  // or a confirmation callback that was captured before an answer started saving.
  const submittingRef = useRef(false);
  const submittedSessionRef = useRef<number | null>(null);
  const answerDraftsRef = useRef(new Map<number, string>());
  const failedAnswersRef = useRef(new Set<number>());
  // 答题进度提示
  const [answerProgress, setAnswerProgress] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [answerInput, setAnswerInput] = useState("");
  const [timeLimitMin, setTimeLimitMin] = useState(0);
  const [startedAt, setStartedAt] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<string>("");
  // 结果
  const [sessionResult, setSessionResult] = useState<SessionResultResponse | null>(null);
  // 画像
  const [basicProfile, setBasicProfile] = useState<BasicProfileResponse | null>(null);
  const [advancedProfiles, setAdvancedProfiles] = useState<StudentProfile[]>([]);
  const [resultTab, setResultTab] = useState("detail");
  // 画像生成进度
  const [profileProgress, setProfileProgress] = useState(0);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const profilePollAttemptRef = useRef(0);
  // 开始检测进度
  const [startingConfigId, setStartingConfigId] = useState<number | null>(null);

  const [confirmState, setConfirmState] = useState<{ message: string; onOk: () => void } | null>(null);

  // ─── 拖拽 ───
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const handleDragStart = useCallback((e: React.PointerEvent) => {
    if (pinned || (e.target as HTMLElement).closest("button, input, textarea, .assessment-radio-option")) return;
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }, [pinned, pos]);

  const handleDragMove = useCallback((e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setPos({ x: dragRef.current.origX + dx, y: dragRef.current.origY + dy });
  }, []);

  const handleDragEnd = useCallback(() => {
    if (dragRef.current) {
      dragRef.current = null;
      try { localStorage.setItem(STORAGE_KEYS.FLOATING_POS, JSON.stringify(pos)); } catch {}
    }
  }, [pos]);

  // ─── 互斥：监听其他面板打开 ───
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail !== "assessment" && open && view !== "quiz") setOpen(false);
    };
    window.addEventListener("panel-open", handler);
    return () => window.removeEventListener("panel-open", handler);
  }, [open, view]);

  const handleOpen = useCallback(() => {
    setOpen(true);
    window.dispatchEvent(new CustomEvent("panel-open", { detail: "assessment" }));
  }, []);

  // ─── 倒计时 ───
  useEffect(() => {
    if (view !== "quiz" || !timeLimitMin || !startedAt) { setCountdown(""); return; }
    const deadline = new Date(startedAt).getTime() + timeLimitMin * 60000;
    const tick = () => {
      const left = Math.max(0, deadline - Date.now());
      if (left <= 0) { setCountdown("00:00"); return; }
      const m = Math.floor(left / 60000);
      const s = Math.floor((left % 60000) / 1000);
      setCountdown(`${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [view, timeLimitMin, startedAt]);

  // ─── 加载可用列表 ───
  const loadAvailable = useCallback(async () => {
    if (!userId) return;
    try {
      setLoading(true);
      const list = await assessmentSessionApi.available({ includeInProgress: true });
      setAvailableList(list);
    } catch (e: any) {
      showMessage.error(e.message || "加载失败");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (open && view === "list") void loadAvailable();
  }, [open, view, loadAvailable]);

  // ─── 开始/继续检测 ───
  const showQuiz = useCallback((session: {
    session_id: number;
    config_title: string;
    time_limit_minutes: number;
    started_at: string | null;
  }, questions: QuestionForStudent[]) => {
    setSessionId(session.session_id);
    setConfigTitle(session.config_title);
    setTimeLimitMin(session.time_limit_minutes);
    setStartedAt(session.started_at);
    setQuestions(questions);
    setCurrentIdx(0);
    setAnswerResults(new Map());
    answerDraftsRef.current.clear();
    failedAnswersRef.current.clear();
    submittedSessionRef.current = null;
    setAnswerInput("");
    setView("quiz");
  }, []);

  const handleStart = useCallback(async (configId: number) => {
    try {
      setStartingConfigId(configId);
      const session = await assessmentSessionApi.start(configId);
      showQuiz(session, await assessmentSessionApi.getQuestions(session.session_id));
    } catch (e: any) {
      showMessage.error(e.message || "开始检测失败");
    } finally {
      setStartingConfigId(null);
    }
  }, [showQuiz]);

  // ─── 提交单题 ───
  const handleSubmitAnswer = useCallback(async (answerId: number, answer: string) => {
    if (!sessionId || !answer.trim()) return;
    if (submittingRef.current || submittedSessionRef.current === sessionId) return;
    try {
      submittingRef.current = true;
      answerDraftsRef.current.set(answerId, answer);
      setSubmittingAnswerId(answerId);
      // 乐观更新：立即显示选中状态
      setQuestions((prev) =>
        prev.map((q) => q.answer_id === answerId ? { ...q, student_answer: answer } : q)
      );
      setAnswerProgress("AI 判题中...");
      const result = await assessmentSessionApi.submitAnswer(sessionId, {
        answer_id: answerId,
        student_answer: answer.trim(),
      });
      answerDraftsRef.current.delete(answerId);
      failedAnswersRef.current.delete(answerId);
      setAnswerResults((prev) => new Map(prev).set(answerId, result));
      setQuestions((prev) =>
        prev.map((q) => q.answer_id === answerId ? { ...q, student_answer: answer, is_answered: true } : q)
      );
      // 自适应：答错后后端返回新题，追加到题目列表
      if (result.next_question) {
        const nq = result.next_question;
        setQuestions((prev) => [
          ...prev,
          {
            answer_id: nq.answer_id,
            question_type: nq.question_type,
            content: nq.content,
            options: nq.options,
            score: nq.score,
            student_answer: null,
            is_answered: false,
            is_adaptive: nq.is_adaptive,
            knowledge_point: nq.knowledge_point,
            attempt_seq: nq.attempt_seq,
          },
        ]);
      }
      setAnswerProgress(null);
    } catch (e: any) {
      setAnswerProgress(null);
      // Keep the draft visible and require a successful explicit retry before settlement.
      failedAnswersRef.current.add(answerId);
      showMessage.error(e.message || "提交答案失败");
    } finally {
      submittingRef.current = false;
      setSubmittingAnswerId(null);
    }
  }, [sessionId]);

  // ─── 启动画像轮询 ───
  const startProfilePolling = useCallback((sid: number) => {
    if (pollingRef.current) clearInterval(pollingRef.current);
    profilePollAttemptRef.current = 0;
    setProfileProgress(10);
    pollingRef.current = setInterval(async () => {
      profilePollAttemptRef.current += 1;
      if (profilePollAttemptRef.current > MAX_PROFILE_POLL_ATTEMPTS) {
        if (pollingRef.current) {
          clearInterval(pollingRef.current);
          pollingRef.current = null;
        }
        setProfileProgress(95);
        showMessage.warning("画像生成耗时较长，请稍后手动刷新结果查看");
        return;
      }
      try {
        const status = await assessmentSessionApi.getProfileStatus(sid);
        if (status.basic_ready && !status.advanced_ready) {
          setProfileProgress(60);
          // 加载初级画像
          const bp = await assessmentSessionApi.getBasicProfile(sid).catch(() => null);
          if (bp) setBasicProfile(bp);
        }
        if (status.advanced_ready) {
          setProfileProgress(100);
          // 加载三维画像
          const advResp = await profileApi.getMyProfiles({ limit: 10 }).catch(() => ({ items: [] as StudentProfile[] }));
          setAdvancedProfiles(dedup(advResp.items));
          // 也确保初级画像已加载
          const bp = await assessmentSessionApi.getBasicProfile(sid).catch(() => null);
          if (bp) setBasicProfile(bp);
          // 停止轮询
          if (pollingRef.current) {
            clearInterval(pollingRef.current);
            pollingRef.current = null;
          }
        }
      } catch {
        // 轮询失败静默忽略
      }
    }, PROFILE_POLL_INTERVAL_MS);
  }, []);

  // ─── 提交整卷 ───
  const handleSubmitAll = useCallback(async () => {
    if (!sessionId) return;
    if (submittingRef.current) {
      showMessage.warning("答案保存或检测提交中，请稍候再提交检测");
      return;
    }
    if (answerDraftsRef.current.size || failedAnswersRef.current.size) {
      showMessage.warning("仍有未保存或保存失败的答案，请先保存成功后再提交检测");
      return;
    }
    submittingRef.current = true;
    try {
      setSubmitting(true);
      showMessage.loading({ content: "正在提交并评分，请稍候...", key: "submit", duration: 0 });
      if (submittedSessionRef.current !== sessionId) {
        await assessmentSessionApi.submit(sessionId);
        submittedSessionRef.current = sessionId;
        showMessage.success({ content: "提交成功", key: "submit" });
      }
      // 立即加载答题详情
      const result = await assessmentSessionApi.getResult(sessionId);
      setSessionResult(result);
      setBasicProfile(null);
      setAdvancedProfiles([]);
      setResultTab("detail");
      setView("result");
      // 启动后台画像轮询
      startProfilePolling(sessionId);
    } catch (e: any) {
      showMessage.error({ content: e.message || "提交失败", key: "submit" });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [sessionId, startProfilePolling]);

  // ─── 查看结果 ───
  const handleViewResult = useCallback(async (sid: number) => {
    try {
      setLoading(true);
      setProfileProgress(0);
      if (pollingRef.current) { clearInterval(pollingRef.current); pollingRef.current = null; }
      profilePollAttemptRef.current = 0;
      const [result, basic, advResp] = await Promise.all([
        assessmentSessionApi.getResult(sid),
        assessmentSessionApi.getBasicProfile(sid).catch(() => null),
        profileApi.getMyProfiles({ limit: 10 }).catch(() => ({ items: [] as StudentProfile[] })),
      ]);
      setSessionId(sid);
      setSessionResult(result);
      setBasicProfile(basic);
      setAdvancedProfiles(dedup(advResp.items));
      setResultTab("detail");
      setView("result");
    } catch (e: any) {
      showMessage.error(e.message || "加载结果失败");
    } finally {
      setLoading(false);
    }
  }, []);

  const handleContinue = useCallback(async (sid: number | null) => {
    if (sid === null) return;
    try {
      setLoading(true);
      const session = await assessmentSessionApi.resume(sid);
      if (session.status === "in_progress") {
        showQuiz(session, session.questions);
      } else {
        await handleViewResult(session.session_id);
      }
    } catch (e: any) {
      showMessage.error(e.message || "续答检测失败");
      await loadAvailable();
    } finally {
      setLoading(false);
    }
  }, [handleViewResult, loadAvailable, showQuiz]);

  // ─── 手动刷新（按当前视图） ───
  const handleManualRefresh = useCallback(() => {
    if (view === "list") {
      void loadAvailable();
      return;
    }
    if (view === "result" && sessionId) {
      void handleViewResult(sessionId);
      return;
    }
    if (view === "quiz") {
      showMessage.info("答题进行中，暂无可刷新的内容");
      return;
    }
    showMessage.info("当前暂无可刷新的内容");
  }, [view, sessionId, loadAvailable, handleViewResult]);

  // 清理轮询
  useEffect(() => {
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
      profilePollAttemptRef.current = 0;
    };
  }, []);

  useEffect(() => {
    if (isAuthenticated) return;
    setOpen(false);
    setView("list");
    setLoading(false);
    setSessionId(null);
    setQuestions([]);
    setCurrentIdx(0);
    setAnswerResults(new Map());
    setSubmittingAnswerId(null);
    setAnswerProgress(null);
    setSubmitting(false);
    setAnswerInput("");
    setSessionResult(null);
    setBasicProfile(null);
    setAdvancedProfiles([]);
    setProfileProgress(0);
    setStartingConfigId(null);
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
    profilePollAttemptRef.current = 0;
  }, [isAuthenticated]);

  if (!isAuthenticated) return null;

  const hasInProgressQuiz =
    view === "quiz" ||
    availableList.some((item) => item.session_status === "in_progress");

  // 停靠顶栏工具胶囊
  const dockedChip = (
    <button
      type="button"
      aria-pressed={open}
      onClick={() => {
        if (!open) handleOpen();
        else if (view !== "quiz") setOpen(false);
      }}
      className={cn(
        "ai-dock-chip ai-dock-chip--assessment",
        open && "ai-dock-chip--active",
      )}
    >
      <FilePenLine className="h-3.5 w-3.5 shrink-0" />
      <span>自我评价</span>
      {hasInProgressQuiz && (
        <span
          aria-hidden="true"
          className="ai-dock-dot bg-[var(--ws-color-warning)]"
        />
      )}
    </button>
  );

  // ─── 渲染列表视图 ───
  const renderList = () => (
    <div className="flex-1 overflow-auto bg-[var(--ws-color-bg)] p-3.5">
      {loading ? (
        <div className="py-10 text-center">
          <Loader2 className="mx-auto h-5 w-5 animate-spin text-[var(--ws-color-text-tertiary)]" />
        </div>
      ) : availableList.length === 0 ? (
        <div className="py-10 text-center text-sm text-[var(--ws-color-text-tertiary)]">暂无可用检测</div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {availableList.map((item) => (
            <div
              key={item.id}
              className="rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3.5 transition-all hover:border-[var(--ws-color-primary)] hover:shadow-sm"
            >
              <div className="mb-1 text-sm font-semibold text-text-base">{item.title}</div>
              <div className="mb-2.5 text-xs text-text-tertiary tabular-nums">
                总分 {item.total_score}
                {item.time_limit_minutes > 0 && <span> · {item.time_limit_minutes}分钟</span>}
              </div>
              {!item.session_status && (
                startingConfigId === item.id ? (
                  <div className="flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    <span className="text-xs text-primary">AI 正在出题，请稍候...</span>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    onClick={() => handleStart(item.id)}
                    disabled={startingConfigId !== null}
                  >
                    开始检测
                  </Button>
                )
              )}
              {item.session_status === "in_progress" && (
                <Button size="sm" onClick={() => handleContinue(item.session_id)}>继续答题</Button>
              )}
              {(item.session_status === "submitted" || item.session_status === "graded") && item.session_id !== null && (
                <div className="flex items-center gap-2">
                  {item.earned_score !== null && (
                    <Badge variant="success" className="tabular-nums">{item.earned_score}/{item.total_score} 分</Badge>
                  )}
                  <Button variant="outline" size="sm" onClick={() => handleViewResult(item.session_id!)}>查看结果</Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const updateAnswerInput = (answerId: number, value: string) => {
    if (submittingRef.current || submittedSessionRef.current === sessionId) return;
    if (value.trim() || failedAnswersRef.current.has(answerId)) answerDraftsRef.current.set(answerId, value);
    else answerDraftsRef.current.delete(answerId);
    setAnswerInput(value);
  };

  const goToQuestion = (index: number) => {
    setCurrentIdx(index);
    setAnswerInput(answerDraftsRef.current.get(questions[index].answer_id) ?? "");
  };

  // ─── 渲染答题视图 ───
  const renderQuiz = () => {
    const q = questions[currentIdx];
    if (!q) return <div className="p-5">加载中...</div>;
    const result = answerResults.get(q.answer_id);
    const answered = !!result || q.is_answered;
    const answerDisabled = answered || submittingAnswerId !== null || submitting || submittedSessionRef.current === sessionId;
    const options = parseQuestionOptions(q.options);

    return (
      <div className="flex flex-1 flex-col overflow-hidden bg-bg">
        {/* 顶部进度 */}
        <div className="flex items-center justify-between border-b border-[var(--ws-color-border-secondary)] bg-surface px-3 py-2">
          <span className="text-sm font-semibold text-text-base tabular-nums">第 {currentIdx + 1}/{questions.length} 题</span>
          {countdown && (
            <Badge variant="danger" className="tabular-nums">
              {countdown}
            </Badge>
          )}
        </div>
        {/* 题号导航 */}
        <div className="flex flex-wrap gap-1.5 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3.5 py-2">
          {questions.map((qq, i) => {
            const done = answerResults.has(qq.answer_id) || qq.is_answered;
            return (
              <button
                type="button"
                key={qq.answer_id}
                onClick={() => goToQuestion(i)}
                className="flex h-6 w-6 items-center justify-center rounded-sm text-xs font-medium tabular-nums transition-colors"
                style={{
                  background:
                    i === currentIdx
                      ? "var(--ws-color-primary)"
                      : done
                        ? "var(--ws-color-success)"
                        : "var(--ws-color-surface)",
                  color:
                    i === currentIdx || done
                      ? "var(--ws-color-surface)"
                      : "var(--ws-color-text-secondary)",
                  border: qq.is_adaptive
                    ? "var(--ws-border-accent-width) solid var(--ws-color-purple)"
                    : "var(--ws-border-width) solid var(--ws-color-border-secondary)",
                }}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
        {/* 题目内容 */}
        <div className="flex-1 overflow-y-auto p-3.5">
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <Badge
              variant={q.question_type === "choice" ? "info" : q.question_type === "fill" ? "success" : "warning"}
              className="border-none"
            >
              {q.question_type === "choice" ? "选择题" : q.question_type === "fill" ? "填空题" : "简答题"} ({q.score}分)
            </Badge>
            {q.is_adaptive && (
              <Badge variant="purple">
                自适应练习{q.attempt_seq && q.attempt_seq > 1 ? ` · 第${q.attempt_seq}次` : ""}
              </Badge>
            )}
          </div>
          <div className="mb-3 whitespace-pre-wrap text-sm leading-relaxed text-text-base">{q.content}</div>

          {/* 选择题 */}
          {q.question_type === "choice" && (
            <div className="flex flex-col gap-2">
              {options.map((opt, i) => {
                const letter = opt.charAt(0);
                let style: React.CSSProperties = {};
                if (result) {
                  if (letter === result.correct_answer?.charAt(0)) style = { color: "var(--ws-color-success)", fontWeight: 600 };
                  if (letter === q.student_answer?.charAt(0) && !result.is_correct) style = { color: "var(--ws-color-error)", textDecoration: "line-through" };
                }
                return (
                  <label
                    key={i}
                    className="assessment-radio-option flex cursor-pointer items-center gap-2.5 rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3.5 py-2.5 text-sm text-[var(--ws-color-text)] transition-all hover:border-[var(--ws-color-primary)] hover:bg-[var(--ws-color-surface-2)]"
                  >
                    <input
                      type="radio"
                      name={`assessment-choice-${q.answer_id}`}
                      value={letter}
                      checked={(q.student_answer || undefined) === letter}
                      disabled={answerDisabled}
                      onChange={() => {
                        if (!answered && !submittingRef.current) {
                          void handleSubmitAnswer(q.answer_id, letter);
                        }
                      }}
                      className="h-4 w-4 accent-[var(--ws-color-primary)]"
                    />
                    <span style={style}>{opt}</span>
                  </label>
                );
              })}
            </div>
          )}

          {q.question_type === "choice" && !result && failedAnswersRef.current.has(q.answer_id) && (
            <Button
              size="sm"
              className="mt-2"
              disabled={submittingAnswerId !== null || submitting}
              onClick={() => void handleSubmitAnswer(q.answer_id, answerDraftsRef.current.get(q.answer_id) ?? "")}
            >
              重试保存
            </Button>
          )}

          {/* 填空题 */}
          {q.question_type === "fill" && (
            <div>
              <Input
                value={answered ? (q.student_answer || "") : answerInput}
                onChange={(e) => updateAnswerInput(q.answer_id, e.target.value)}
                disabled={answerDisabled}
                placeholder="输入答案"
                className="bg-surface"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !answered && answerInput.trim()) {
                    void handleSubmitAnswer(q.answer_id, answerInput);
                  }
                }}
              />
              {!answered && submittingAnswerId !== q.answer_id && (
                <Button
                  size="sm"
                  className="mt-2"
                  onClick={() => answerInput.trim() && void handleSubmitAnswer(q.answer_id, answerInput)}
                >
                  提交
                </Button>
              )}
            </div>
          )}

          {/* 简答题 */}
          {q.question_type === "short_answer" && (
            <div>
              <Textarea
                rows={4}
                value={answered ? (q.student_answer || "") : answerInput}
                onChange={(e) => updateAnswerInput(q.answer_id, e.target.value)}
                disabled={answerDisabled}
                placeholder="输入答案"
                className="bg-surface"
                onBlur={() => {
                  if (!answered && !failedAnswersRef.current.has(q.answer_id) && answerInput.trim()) {
                    void handleSubmitAnswer(q.answer_id, answerInput);
                  }
                }}
              />
              {!answered && answerInput.trim() && (
                <Button
                  size="sm"
                  className="mt-2"
                  onClick={() => void handleSubmitAnswer(q.answer_id, answerInput)}
                >
                  保存
                </Button>
              )}
            </div>
          )}

          {/* 判题进度 */}
          {submittingAnswerId === q.answer_id && answerProgress && (
            <div className="mt-3 flex items-center gap-2 rounded-md border border-[var(--ws-color-border-secondary)] bg-primary-soft p-2.5">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              <span className="text-sm text-primary">{answerProgress}</span>
            </div>
          )}

          {/* 反馈 */}
          {result && (
            <div className={`mt-3 rounded-md border p-2.5 ${result.is_correct ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)]" : "border-[var(--ws-color-error-light)] bg-[var(--ws-color-error-soft)]"}`}>
              {result.is_correct !== null && (
                <div className="mb-1 text-sm font-medium">
                  {result.is_correct
                    ? <span className="inline-flex items-center gap-1 text-[var(--ws-color-success)]"><CircleCheck className="h-4 w-4" /> 正确 +{result.earned_score}分</span>
                    : <span className="inline-flex items-center gap-1 text-[var(--ws-color-error)]"><CircleX className="h-4 w-4" /> 错误 +{result.earned_score || 0}分</span>}
                </div>
              )}
              {result.explanation && <div className="text-xs text-text-secondary">解析：{result.explanation}</div>}
              {result.ai_feedback && <div className="mt-1 text-xs text-text-secondary">AI 反馈：{result.ai_feedback}</div>}
              {result.next_question && (
                <div className="mt-[var(--ws-space-1)] text-xs text-[var(--ws-color-purple)]">
                  知识点「{result.next_question.knowledge_point}」已追加练习题，请继续作答
                </div>
              )}
              {result.mastery_status === "mastered" && (
                <div className="mt-1.5 text-xs text-[var(--ws-color-success)]">
                  该知识点已掌握
                </div>
              )}
            </div>
          )}
        </div>
        {/* 底部导航 */}
        <div className="flex justify-between border-t border-[var(--ws-color-border-secondary)] bg-surface px-3 py-2">
          <Button
            variant="outline"
            size="sm"
            disabled={currentIdx === 0}
            onClick={() => goToQuestion(currentIdx - 1)}
          >
            <ChevronLeft className="h-4 w-4" />
            上一题
          </Button>
          {currentIdx < questions.length - 1 ? (
            <Button
              size="sm"
              onClick={() => goToQuestion(currentIdx + 1)}
            >
              下一题
              <ChevronRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button
              size="sm"
              disabled={submitting}
              onClick={() => {
                if (submittingRef.current) {
                  showMessage.warning("答案保存或检测提交中，请稍候再提交检测");
                  return;
                }
                setConfirmState({ message: "确定提交检测？提交后无法修改答案。", onOk: () => { void handleSubmitAll(); } });
              }}
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              提交检测
            </Button>
          )}
        </div>
      </div>
    );
  };

  // ─── 渲染结果视图 ───
  const renderResult = () => {
    if (!sessionResult) {
      return (
        <div className="p-5 text-center">
          <Loader2 className="mx-auto h-5 w-5 animate-spin text-text-tertiary" />
        </div>
      );
    }
    const r = sessionResult;
    const pct = r.total_score > 0 ? Math.round(((r.earned_score || 0) / r.total_score) * 100) : 0;

    return (
      <div className="flex flex-1 flex-col overflow-y-auto bg-bg">
        {/* 顶部得分条 */}
        <div className="flex items-center gap-3.5 border-b border-[var(--ws-color-border-secondary)] bg-surface px-4 py-3">
          <CircleProgress
            percent={pct}
            size={56}
            strokeColor={pct >= 60 ? "var(--ws-color-success)" : "var(--ws-color-error)"}
            text={`${pct}%`}
          />
          <div>
            <div className="text-2xl font-bold text-text-base tabular-nums">
              {r.earned_score ?? 0}
              <span className="text-sm font-normal text-text-tertiary"> / {r.total_score}</span>
            </div>
            <div className="mt-0.5 text-xs text-text-tertiary tabular-nums">
              {r.submitted_at ? new Date(r.submitted_at).toLocaleString("zh-CN") : ""}
            </div>
          </div>
        </div>

        {/* 画像生成进度条 */}
        {profileProgress > 0 && profileProgress < 100 && (
          <div className="border-b border-[var(--ws-color-border-secondary)] bg-surface px-4 py-2">
            <LineProgress percent={profileProgress} color="var(--ws-color-primary)" />
            <div className="mt-1 text-xs text-text-tertiary">
              {profileProgress < 60 ? "生成初级画像..." : "生成三维画像..."}
            </div>
          </div>
        )}

        {/* Tab 区域 */}
        <Tabs value={resultTab} onValueChange={setResultTab} className="flex flex-1 flex-col">
          <TabsList className="w-full border-b border-[var(--ws-color-border-secondary)] bg-surface px-4">
            <TabsTrigger value="detail">答题详情</TabsTrigger>
            <TabsTrigger value="basic">初级画像</TabsTrigger>
            <TabsTrigger value="advanced">三维画像</TabsTrigger>
          </TabsList>

          <TabsContent value="detail" className="mt-0 flex-1 overflow-y-auto px-4 py-3">
            {r.answers.map((a, i) => (
              <details key={a.id} className="mb-2 overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-surface">
                <summary className="flex cursor-pointer items-center gap-1.5 px-3 py-2 text-sm text-text-base">
                  <span className="font-medium tabular-nums">第{i + 1}题</span>
                  {a.is_correct === true && <CircleCheck className="h-4 w-4 text-[var(--ws-color-success)]" />}
                  {a.is_correct === false && <CircleX className="h-4 w-4 text-[var(--ws-color-error)]" />}
                  <span className="text-xs text-text-tertiary tabular-nums">+{a.earned_score || 0}/{a.max_score}</span>
                </summary>
                <div className="border-t border-[var(--ws-color-border-secondary)] px-3 py-2 text-sm text-text-base">
                  <div className="mb-1">{a.content}</div>
                  {a.question_type === "choice" && parseQuestionOptions(a.options).map((option, index) => (
                    <div key={index} className="text-text-secondary">{option}</div>
                  ))}
                  <div className="mt-1">
                    我的答案：
                    <span className={a.is_correct ? "font-medium text-[var(--ws-color-success)]" : "font-medium text-[var(--ws-color-error)]"}>
                      {a.student_answer || "未作答"}
                    </span>
                  </div>
                  <div className="text-text-secondary">正确答案：{a.correct_answer}</div>
                  {a.explanation && <div className="mt-1 text-xs text-text-tertiary">解析：{a.explanation}</div>}
                  {a.ai_feedback && <div className="mt-1 text-xs text-text-tertiary">AI 反馈：{a.ai_feedback}</div>}
                </div>
              </details>
            ))}
          </TabsContent>

          <TabsContent value="basic" className="mt-0 flex-1 overflow-y-auto p-4">
            {basicProfile ? <BasicProfileView data={basicProfile} /> : <EmptyState description="暂无画像数据" />}
          </TabsContent>

          <TabsContent value="advanced" className="mt-0 flex-1 overflow-y-auto p-4">
            {advancedProfiles.length > 0 ? (
              <div className="mb-4">
                <AdvancedProfileView profile={advancedProfiles[0]} />
              </div>
            ) : (
              <AdvancedProfileEmpty />
            )}
          </TabsContent>
        </Tabs>
      </div>
    );
  };

  // ─── 渲染窗口 ───
  const renderWindow = () => (
    <div
      className="ai-c1-panel flex flex-col"
      style={{
        position: "fixed", left: pos.x, top: pos.y,
        width: size.w, height: size.h,
        // During a quiz, keep the active panel above the blocking overlay.
        zIndex: view === "quiz" ? "var(--ws-z-modal)" : "var(--ws-z-floating-panel)",
        resize: "both", minWidth: "20rem", minHeight: "25rem",
      }}
    >
      {/* 头部 */}
      <div
        className="ai-c1-panel-header select-none"
        style={{ cursor: pinned ? "default" : "move" }}
        onPointerDown={handleDragStart}
        onPointerMove={handleDragMove}
        onPointerUp={handleDragEnd}
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-[var(--ws-color-text)]">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]">
            <FilePenLine className="h-3.5 w-3.5" />
          </span>
          {view === "list" ? "自我评价" : view === "quiz" ? configTitle : "自我评价"}
        </span>
        <div className="flex gap-1" onPointerDown={e => e.stopPropagation()}>
          {view !== "list" && view !== "quiz" && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="返回列表"
              className="ai-c1-panel-action h-8 w-8"
              onClick={() => setView("list")}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            aria-label={pinned ? "取消固定" : "固定窗口"}
            className="ai-c1-panel-action h-8 w-8"
            onClick={() => { const v = !pinned; setPinned(v); try { localStorage.setItem(STORAGE_KEYS.FLOATING_PINNED, String(v)); } catch {} }}
          >
            {pinned ? <Pin className="h-4 w-4" /> : <PinOff className="h-4 w-4" />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="刷新"
            className="ai-c1-panel-action h-8 w-8"
            disabled={loading}
            onClick={handleManualRefresh}
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
          </Button>
          <InlineTooltip title={view === "quiz" ? "自我检查中不可关闭，请先提交" : "关闭"}>
            <Button
              variant="ghost"
              size="icon"
              aria-label="关闭窗口"
              className="ai-c1-panel-action h-8 w-8"
              disabled={view === "quiz"}
              onClick={() => setOpen(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </InlineTooltip>
        </div>
      </div>
      {/* 内容 */}
      {view === "list" && renderList()}
      {view === "quiz" && renderQuiz()}
      {view === "result" && renderResult()}
    </div>
  );

  const isQuizzing = open && view === "quiz";

  return (
    <>
      {dockedChip}
      {ReactDOM.createPortal(
        <TooltipProvider delayDuration={120}>
          <>
            {/* 答题时遮罩：模糊背景 + 禁止交互 */}
            {isQuizzing && (
              <div
                className="fixed inset-0 backdrop-blur-sm"
                style={{
                  zIndex: "var(--ws-z-panel-overlay)",
                  background: "var(--ws-color-overlay)",
                }}
              />
            )}
            {open && renderWindow()}

            <ConfirmDialog
              open={confirmState !== null}
              onOpenChange={(open) => { if (!open) setConfirmState(null); }}
              title="确认操作"
              description={confirmState?.message ?? ""}
              confirmText="确认"
              variant="destructive"
              onConfirm={() => { confirmState?.onOk(); setConfirmState(null); }}
            />
          </>
        </TooltipProvider>,
        document.body,
      )}
    </>
  );
};

export default AssessmentPanel;
