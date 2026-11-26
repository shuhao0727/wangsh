/**
 * 课堂互动浮动窗口 - 学生端
 * 视图：idle → vote/fill_blank → submitted → result
 */
import { showMessage } from "@/lib/toast";
import React, { useCallback, useEffect, useRef, useState } from "react";
import ReactDOM from "react-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { X, Pin, PinOff, Zap, RotateCcw, Loader2, Clock, CircleCheck } from "lucide-react";
import type { Activity, ActivityStats, OptionItem } from "@services/classroom";
import { classroomApi } from "@services/classroom";
import type { Plan } from "@services/classroomPlan";
import { planApi } from "@services/classroomPlan";
import { config as appConfig } from "@services";
import { getStoredAccessToken } from "@services/api";
import { cn } from "@/lib/utils";
import { formatBlankAnswers, parseBlankAnswers } from "@/lib/classroomAnswers";
import "./ChatArea.css";

const STORAGE_KEYS = {
  POS: "ci_floating_pos",
  SIZE: "ci_floating_size",
  PINNED: "ci_floating_pinned",
};

type ViewType = "idle" | "vote" | "fill_blank" | "submitted" | "result" | "review";

interface Props {
  isAuthenticated: boolean;
  isStudent: boolean;
  isAdmin: boolean;
  userId?: number;
}

const DEFAULT_W = 420;
const DEFAULT_H = 480;

const getCodeTemplate = (activity: Activity | null): string => {
  if (!activity || activity.activity_type !== "fill_blank") return "";
  if (!Array.isArray(activity.options)) return "";
  const codeOpt = activity.options.find((o) => o.key === "__code__");
  return codeOpt?.text || "";
};

const getBlankCount = (activity: Activity | null): number => {
  if (!activity || activity.activity_type !== "fill_blank") return 1;
  const code = getCodeTemplate(activity);
  if (code) return Math.max(1, (code.match(/___/g) || []).length);
  const marks = String(activity.title || "").match(/\(\d+\)/g) || [];
  if (marks.length > 0) return marks.length;
  const byAnswer = parseBlankAnswers(activity.correct_answer).length;
  return Math.max(1, byAnswer);
};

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
      <div
        className="h-full transition-all"
        style={{ width: `${safePercent}%`, backgroundColor: color }}
      />
    </div>
  );
};

const CircleProgress = ({
  percent,
  size = 80,
  strokeColor = "var(--ws-color-purple)",
}: {
  percent: number;
  size?: number;
  strokeColor?: string;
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
      <span className="absolute text-xs font-semibold text-text-secondary">
        {Math.round(safePercent)}%
      </span>
    </div>
  );
};

const ClassroomPanel: React.FC<Props> = ({ isAuthenticated, isStudent, isAdmin, userId }) => {
  const canParticipate = isAuthenticated && isStudent && userId != null;
  const canManage = isAuthenticated && isAdmin;
  const canShowEntry = canParticipate || canManage;
  const participantId = canParticipate ? userId : null;
  const participantIdRef = useRef<number | null>(participantId);
  participantIdRef.current = participantId;
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(() => {
    try { return localStorage.getItem(STORAGE_KEYS.PINNED) === "true"; } catch { return false; }
  });
  const [pos, setPos] = useState(() => {
    const defaultX = Math.max(16, (typeof window !== "undefined" ? window.innerWidth : 1280) - DEFAULT_W - 24);
    try { const s = localStorage.getItem(STORAGE_KEYS.POS); return s ? JSON.parse(s) : { x: defaultX, y: 92 }; } catch { return { x: defaultX, y: 92 }; }
  });
  const [size] = useState(() => {
    try { const s = localStorage.getItem(STORAGE_KEYS.SIZE); return s ? JSON.parse(s) : { w: DEFAULT_W, h: DEFAULT_H }; } catch { return { w: DEFAULT_W, h: DEFAULT_H }; }
  });

  const [view, setView] = useState<ViewType>("idle");
  useEffect(() => { viewRef.current = view; }, [view]);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [selectedAnswer, setSelectedAnswer] = useState<string>("");
  const [multiSelected, setMultiSelected] = useState<string[]>([]);
  const [fillAnswers, setFillAnswers] = useState<string[]>([""]);
  const [submitting, setSubmitting] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [myAnswer, setMyAnswer] = useState<string | null>(null);
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [stats, setStats] = useState<ActivityStats | null>(null);
  const [activePlan, setActivePlan] = useState<Plan | null>(null);
  const [itemAnswers, setItemAnswers] = useState<Record<number, { my_answer: string | null; correct_answer: string | null; is_correct: boolean | null }>>({});
  const [selectedDoneActivityId, setSelectedDoneActivityId] = useState<number | null>(null);
  const [reviewStats, setReviewStats] = useState<ActivityStats | null>(null);
  const [reviewStatsLoading, setReviewStatsLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [unavailableFor, setUnavailableFor] = useState<number | null>(null);
  const unavailable = participantId != null && unavailableFor === participantId;

  const timerRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const countdownRefreshRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeRequestSeqRef = useRef(0);
  const unavailableForRef = useRef<number | null>(null);
  const reviewRequestSeqRef = useRef(0);
  const refreshingRef = useRef(false);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const viewRef = useRef<ViewType>("idle");
  const floatingRef = useRef<HTMLDivElement>(null);
  const activityRef = useRef<Activity | null>(null);
  const openRef = useRef(false);

  useEffect(() => { activityRef.current = activity; }, [activity]);
  useEffect(() => { openRef.current = open; }, [open]);

  // 拖拽
  const handleDragStart = useCallback((e: React.PointerEvent) => {
    if (pinned || (e.target as HTMLElement).closest("button, input, textarea, .ci-option-item")) return;
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }, [pinned, pos]);
  const handleDragMove = useCallback((e: React.PointerEvent) => {
    if (!dragRef.current) return;
    setPos({ x: dragRef.current.origX + (e.clientX - dragRef.current.startX), y: dragRef.current.origY + (e.clientY - dragRef.current.startY) });
  }, []);
  const handleDragEnd = useCallback(() => {
    if (dragRef.current) {
      dragRef.current = null;
      setPos((cur: { x: number; y: number }) => { try { localStorage.setItem(STORAGE_KEYS.POS, JSON.stringify(cur)); } catch {} return cur; });
    }
  }, []);

  const handleResizeUp = useCallback(() => {
    if (floatingRef.current) {
      const rect = floatingRef.current.getBoundingClientRect();
      try { localStorage.setItem(STORAGE_KEYS.SIZE, JSON.stringify({ w: rect.width, h: rect.height })); } catch {}
    }
  }, []);

  // 互斥
  useEffect(() => {
    const handler = (e: Event) => { if ((e as CustomEvent).detail !== "classroom" && open) setOpen(false); };
    window.addEventListener("panel-open", handler);
    return () => window.removeEventListener("panel-open", handler);
  }, [open]);

  const handleOpen = useCallback(() => {
    setOpen(true);
    window.dispatchEvent(new CustomEvent("panel-open", { detail: "classroom" }));
  }, []);

  // 轮询活动
  const checkActive = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent ?? true;
    const requestParticipantId = participantId;
    if (silent && requestParticipantId != null && unavailableForRef.current === requestParticipantId) {
      return "unavailable" as const;
    }
    const requestSeq = ++activeRequestSeqRef.current;
    const isCurrentRequest = () => (
      participantIdRef.current === requestParticipantId
      && activeRequestSeqRef.current === requestSeq
    );
    if (
      requestParticipantId == null
      || participantIdRef.current !== requestParticipantId
    ) {
      if (!silent) showMessage.warning("请先登录后再刷新");
      return false;
    }
    const activity = activityRef.current;
    const open = openRef.current;
    try {
      const [list, plan] = await Promise.all([
        classroomApi.getActive(),
        planApi.getActivePlan().catch(() => null),
      ]);
      if (!isCurrentRequest()) return false;
      unavailableForRef.current = null;
      setUnavailableFor(null);
      setActivePlan(plan);
      if (list.length > 0) {
        const a = list[0];
        if (!activity || activity.id !== a.id || activity.status !== a.status || viewRef.current === "idle") {
          if (viewRef.current === "review" && activity && a.id !== activity.id) {
            showMessage.info("老师开始了新题目");
          }
          setActivity(a);
          if (a.my_answer) {
            setMyAnswer(a.my_answer);
            setView("submitted");
          } else {
            setView(a.activity_type === "vote" ? "vote" : "fill_blank");
            setSelectedAnswer("");
            setMultiSelected([]);
            setFillAnswers(Array(getBlankCount(a)).fill(""));
          }
          if (a.remaining_seconds != null && a.remaining_seconds > 0) {
            setRemaining(a.remaining_seconds);
          }
          if (!open) handleOpen();
        }
      } else if (activity && activity.status === "active") {
        // 活动结束了
        const result = await classroomApi.getResult(activity.id);
        if (!isCurrentRequest()) return false;
        setMyAnswer(result.my_answer);
        setIsCorrect(result.is_correct);
        setStats(result.stats);
        setActivity({ ...activity, status: "ended", correct_answer: result.correct_answer });
        // 记录本题答案
        setItemAnswers(prev => ({ ...prev, [activity.id]: { my_answer: result.my_answer, correct_answer: result.correct_answer, is_correct: result.is_correct } }));
        // 如果有计划进行中，回到 idle 等待下一题；否则显示结果
        if (plan && plan.status === "active") {
          setView("idle");
          setActivity(null);
        } else {
          setView("result");
        }
      } else if (viewRef.current !== "idle" && viewRef.current !== "result" && viewRef.current !== "submitted" && !plan) {
        setView("idle");
        setActivity(null);
      }
      return true;
    } catch (error) {
      if (!isCurrentRequest()) return false;
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 403 || status === 404) {
        unavailableForRef.current = requestParticipantId;
        setUnavailableFor(requestParticipantId);
        clearTimeout(countdownRefreshRef.current ?? undefined);
        countdownRefreshRef.current = null;
        setActivePlan(null);
        setActivity(null);
        setRemaining(null);
        setReviewStats(null);
        setView("idle");
        return "unavailable" as const;
      }
      if (!silent) showMessage.error("刷新失败，请稍后重试");
      return false;
    }
  }, [participantId, handleOpen]);

  useEffect(() => {
    activeRequestSeqRef.current += 1;
    reviewRequestSeqRef.current += 1;
    unavailableForRef.current = null;
    activityRef.current = null;
    openRef.current = false;
    viewRef.current = "idle";
    setUnavailableFor(null);
    if (countdownRefreshRef.current) {
      clearTimeout(countdownRefreshRef.current);
      countdownRefreshRef.current = null;
    }
    setOpen(false);
    setView("idle");
    setActivity(null);
    setActivePlan(null);
    setSelectedAnswer("");
    setMultiSelected([]);
    setFillAnswers([""]);
    setMyAnswer(null);
    setIsCorrect(null);
    setStats(null);
    setRemaining(null);
    setItemAnswers({});
    setSelectedDoneActivityId(null);
    setReviewStats(null);
    setReviewStatsLoading(false);
    setSubmitting(false);
    setRefreshing(false);
    refreshingRef.current = false;
  }, [participantId]);

  const handleManualRefresh = useCallback(async () => {
    if (refreshingRef.current) return;
    const requestParticipantId = participantIdRef.current;
    if (requestParticipantId == null) return;
    refreshingRef.current = true;
    setRefreshing(true);
    try {
      const ok = await checkActive({ silent: false });
      if (ok === true && participantIdRef.current === requestParticipantId) {
        showMessage.success("已刷新");
      }
    } finally {
      if (participantIdRef.current === requestParticipantId) {
        refreshingRef.current = false;
        setRefreshing(false);
      }
    }
  }, [checkActive]);

  // Only poll while disconnected, with finite backoff and one pending read.
  useEffect(() => {
    if (participantId == null || unavailable) return;
    let disposed = false;
    let terminal = false;
    let connected = false;
    let polling = false;
    let readVersion = 0;
    let pollFailures = 0;
    let reconnectFailures = 0;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let stream: EventSource | undefined;
    const delay = (failures: number) => Math.min(3000 * 2 ** failures, 60000);
    const schedulePoll = () => {
      if (disposed || terminal || (connected && !pollFailures) || polling || pollTimer !== undefined) return;
      pollTimer = setTimeout(runPoll, delay(pollFailures));
    };
    const requestRead = () => {
      if (disposed || terminal || (pollFailures > 0 && pollTimer !== undefined)) return;
      clearTimeout(pollTimer);
      void runPoll();
    };
    async function runPoll() {
      pollTimer = undefined;
      if (disposed || terminal) return;
      polling = true;
      const version = ++readVersion;
      const result = await checkActive({ silent: true });
      // New activity notifications need not wait for a slower result read.
      if (disposed || version !== readVersion) return;
      polling = false;
      if (result === "unavailable") terminal = true;
      pollFailures = result === true ? 0 : Math.min(pollFailures + 1, 5);
      schedulePoll();
    }
    const onDisconnect = () => {
      if (disposed || terminal) return;
      stream?.close();
      stream = undefined;
      connected = false;
      schedulePoll();
      reconnectTimer = setTimeout(connect, delay(reconnectFailures));
      reconnectFailures = Math.min(reconnectFailures + 1, 5);
    };
    function connect() {
      if (disposed || terminal) return;
      const token = getStoredAccessToken();
      const query = token ? `?token=${encodeURIComponent(token)}` : "";
      try {
        const source = new EventSource(`${appConfig.apiUrl}/classroom/stream${query}`, { withCredentials: true });
        stream = source;
        source.onmessage = (event) => {
          if (disposed || terminal || stream !== source) return;
          try {
            if (JSON.parse(event.data || "{}")?.type === "connected") {
              connected = true;
              reconnectFailures = 0;
              requestRead();
              return;
            }
          } catch { /* a non-JSON update can still trigger a refresh */ }
          requestRead();
        };
        source.onerror = () => { if (stream === source) onDisconnect(); };
      } catch {
        onDisconnect();
      }
    }
    void runPoll();
    connect();
    return () => {
      disposed = true;
      clearTimeout(pollTimer);
      clearTimeout(reconnectTimer);
      stream?.close();
    };
  }, [participantId, checkActive, unavailable]);

  // 倒计时
  useEffect(() => {
    if (remaining == null || remaining <= 0) return;
    timerRef.current = setInterval(() => {
      setRemaining(prev => {
        if (prev == null || prev <= 1) {
          clearInterval(timerRef.current);
          const scheduledParticipantId = participantIdRef.current;
          countdownRefreshRef.current = setTimeout(() => {
            countdownRefreshRef.current = null;
            if (
              scheduledParticipantId != null
              && participantIdRef.current === scheduledParticipantId
            ) {
              void checkActive({ silent: true });
            }
          }, 500);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [remaining, checkActive]);

  // 提交答案
  const handleSubmit = async () => {
    if (!activity) return;
    const requestParticipantId = participantIdRef.current;
    if (requestParticipantId == null) return;
    let answer = "";
    if (activity.activity_type === "vote") {
      answer = activity.allow_multiple ? multiSelected.sort().join(",") : selectedAnswer;
    } else {
      const trimmed = fillAnswers.map((v) => v.trim());
      const blankCount = getBlankCount(activity);
      answer = blankCount > 1 ? JSON.stringify(trimmed) : (trimmed[0] || "");
    }
    if (!answer) { showMessage.warning("请先作答"); return; }
    setSubmitting(true);
    try {
      const resp = await classroomApi.respond(activity.id, answer);
      if (participantIdRef.current !== requestParticipantId) return;
      setItemAnswers(prev => ({ ...prev, [activity.id]: { my_answer: resp.answer, correct_answer: null, is_correct: resp.is_correct } }));
      if (activityRef.current?.id === activity.id && activityRef.current.status === "active") {
        setMyAnswer(resp.answer);
        setIsCorrect(resp.is_correct);
        setView("submitted");
        showMessage.success("已提交");
      }
    } catch (e: any) {
      if (participantIdRef.current === requestParticipantId) {
        showMessage.error(e.message || "提交失败");
      }
    } finally {
      if (participantIdRef.current === requestParticipantId) {
        setSubmitting(false);
      }
    }
  };

  // 清理
  useEffect(() => () => {
    participantIdRef.current = null;
    activeRequestSeqRef.current += 1;
    reviewRequestSeqRef.current += 1;
    if (timerRef.current) clearInterval(timerRef.current);
    if (countdownRefreshRef.current) clearTimeout(countdownRefreshRef.current);
  }, []);

  // 打开历史题目回顾
  const openReview = useCallback(async (activityId: number) => {
    const requestParticipantId = participantIdRef.current;
    if (requestParticipantId == null) return;
    const requestSeq = ++reviewRequestSeqRef.current;
    const isCurrentRequest = () => (
      participantIdRef.current === requestParticipantId
      && reviewRequestSeqRef.current === requestSeq
    );
    setSelectedDoneActivityId(activityId);
    setReviewStats(null);
    setView("review");
    setReviewStatsLoading(true);
    try {
      const result = await classroomApi.getResult(activityId);
      if (!isCurrentRequest()) return;
      setReviewStats(result.stats);
      setItemAnswers((prev) => ({ ...prev, [activityId]: {
        my_answer: result.my_answer,
        correct_answer: result.correct_answer ?? null,
        is_correct: result.is_correct,
      } }));
    } catch {
      if (isCurrentRequest()) {
        showMessage.error("加载班级数据失败");
      }
    } finally {
      if (isCurrentRequest()) {
        setReviewStatsLoading(false);
      }
    }
  }, []);

  const formatTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  // 浮动按钮拖拽（仅垂直）
  if (!canShowEntry) return null;

  const opensManagementPage = !canParticipate && canManage;
  const hasLiveActivity = Boolean(activity && activity.status === "active" && !myAnswer);

  const dockedChip = opensManagementPage ? (
    <a
      href="/admin/classroom-interaction"
      className="ai-dock-chip ai-dock-chip--classroom"
    >
      <Zap className="h-3.5 w-3.5 shrink-0" />
      <span>课堂互动</span>
    </a>
  ) : (
    <button
      type="button"
      aria-pressed={open}
      onClick={() => (open ? setOpen(false) : handleOpen())}
      className={cn(
        "ai-dock-chip ai-dock-chip--classroom",
        open && "ai-dock-chip--active",
      )}
    >
      <Zap className="h-3.5 w-3.5 shrink-0" />
      <span>课堂互动</span>
      {hasLiveActivity && (
        <span
          aria-hidden="true"
          className="ai-dock-dot animate-pulse bg-[var(--ws-color-purple)]"
        />
      )}
    </button>
  );

  if (opensManagementPage || !open) return dockedChip;

  const panel = (
    <div ref={floatingRef} onMouseUp={handleResizeUp} style={{
      position: "fixed", left: pos.x, top: pos.y, width: size.w, height: size.h,
      zIndex: "var(--ws-z-floating-panel)", resize: "both",
    }} className="ai-c1-panel flex flex-col">
      {/* 标题栏 */}
      <div
        onPointerDown={handleDragStart} onPointerMove={handleDragMove} onPointerUp={handleDragEnd}
        className={cn(
          "ai-c1-panel-header flex-shrink-0 select-none",
          pinned ? "cursor-default" : "cursor-move",
        )}
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-[var(--ws-color-text)]">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-purple-soft)] text-[var(--ws-color-purple)]">
            <Zap className="h-3.5 w-3.5" />
          </span>
          课堂互动
        </span>
        <div className="flex gap-1" onPointerDown={e => e.stopPropagation()}>
          <InlineTooltip title={pinned ? "取消固定" : "固定窗口"}>
            <Button
              variant="ghost"
              size="icon"
              aria-label={pinned ? "取消固定" : "固定窗口"}
              className="ai-c1-panel-action h-8 w-8"
              onClick={() => { const v = !pinned; setPinned(v); try { localStorage.setItem(STORAGE_KEYS.PINNED, String(v)); } catch {} }}
            >
              {pinned ? <Pin className="h-4 w-4" /> : <PinOff className="h-4 w-4" />}
            </Button>
          </InlineTooltip>
          <Button
            variant="ghost"
            size="icon"
            className="ai-c1-panel-action h-8 w-8"
            aria-label="刷新"
            disabled={refreshing}
            onClick={() => { void handleManualRefresh(); }}
          >
            {refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="关闭窗口"
            className="ai-c1-panel-action h-8 w-8"
            onClick={() => setOpen(false)}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* 内容区 */}
      <div className="flex flex-1 flex-col overflow-hidden bg-[var(--ws-color-surface)]">
        {/* 题目进度条 - 始终显示在顶部（有计划时）*/}
        {activePlan && (() => {
          const sortedItems = [...activePlan.items].sort((a, b) => a.order_index - b.order_index);
          return (
            <div className="border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-[var(--ws-space-3)] pt-[var(--ws-space-2)] pb-[var(--ws-space-2)]">
              <div className="mb-1.5 text-xs font-semibold tracking-wide text-[var(--ws-color-purple)]">{activePlan.title}</div>
              {/* 横排题号进度 */}
              <div className="flex flex-wrap gap-1.5">
                {sortedItems.map((item, idx) => {
                  const isItemActive = item.status === "active";
                  const isItemDone = item.status === "ended";
                  const isPending = item.status === "pending";
                  const ans = item.activity?.id != null ? itemAnswers[item.activity.id] : undefined;
                  const isReviewing = view === "review" && item.activity?.id === selectedDoneActivityId;
                  const dotColor = isItemActive ? "var(--ws-color-purple)"
                    : isItemDone ? (ans?.is_correct === true ? "var(--ws-color-success)" : ans?.is_correct === false ? "var(--ws-color-error)" : "var(--ws-color-warning)")
                    : "var(--ws-color-surface-2)";
                  return (
                    <InlineTooltip key={item.id} title={isPending ? "未开始" : isItemActive ? "进行中" : item.activity?.title}>
                      <div
                        onClick={() => {
                          if (isPending) return;
                          if (isItemActive) { void checkActive({ silent: true }); return; }
                          if (isItemDone && item.activity?.id != null) {
                              if (isReviewing) {
                                setView("idle");
                                setSelectedDoneActivityId(null);
                              } else {
                                void openReview(item.activity.id);
                              }
                            }
                          }}
                        style={{
                          background: dotColor,
                          color: isPending ? "var(--ws-color-text-tertiary)" : "var(--ws-color-surface)",
                          boxShadow: isReviewing
                            ? "0 0 0 0.1875rem color-mix(in srgb, var(--ws-color-purple) 25%, transparent)"
                            : isItemActive
                              ? "0 0 0 0.1875rem color-mix(in srgb, var(--ws-color-purple) 18%, transparent)"
                              : "none",
                          outline: isReviewing || isItemActive ? "var(--ws-border-accent-width) solid var(--ws-color-purple)" : "none",
                          outlineOffset: 1,
                          opacity: isPending ? 0.5 : 1,
                        }}
                        className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums transition-all ${isPending ? "cursor-not-allowed" : "cursor-pointer"}`}
                      >
                        {idx + 1}
                      </div>
                    </InlineTooltip>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* 主内容区 */}
        <div className="flex-1 overflow-auto bg-bg p-[var(--ws-panel-padding)]">
          {/* 倒计时 */}
          {remaining != null && remaining > 0 && (view === "vote" || view === "fill_blank" || view === "submitted") && (
            <div className="mb-3 text-center">
              <Badge variant="warning" className="px-[var(--ws-space-2)] py-[calc(var(--ws-space-1)/2)] text-base font-semibold tabular-nums">
                {formatTime(remaining)}
              </Badge>
            </div>
          )}

          {/* IDLE */}
          {view === "idle" && (
            <div className="flex h-full flex-col items-center justify-center py-10">
              {unavailable ? (
                <p role="status" className="text-sm text-text-secondary">暂时无法读取课堂。请确认班级后刷新。</p>
              ) : activePlan ? (
                <div className="flex flex-col items-center text-center text-text-tertiary">
                  <Clock className="mb-3 h-9 w-9 opacity-45" />
                  <div className="mb-1 text-sm font-medium text-text-secondary">等待下一题</div>
                  <div className="text-xs text-text-tertiary">老师开始后将自动弹出题目</div>
                </div>
              ) : (
                <div className="flex flex-col items-center text-center text-text-tertiary">
                  <Zap className="mb-3 h-10 w-10 opacity-35" />
                  <div className="text-sm text-text-secondary">暂无进行中的活动</div>
                </div>
              )}
            </div>
          )}

          {/* VOTE */}
          {view === "vote" && activity && (
            <div>
              <div className="mb-4 text-base font-semibold leading-relaxed text-text-base">{activity.title}</div>
              {activity.allow_multiple ? (
                <div className="flex flex-col gap-2">
                  {(activity.options || []).map(opt => (
                    <label
                      key={opt.key}
                      className="ci-option-item flex cursor-pointer items-center gap-[var(--ws-space-2)] rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3.5 py-2.5 text-sm text-[var(--ws-color-text)] transition-all hover:border-[var(--ws-color-primary)] hover:bg-[var(--ws-color-surface-2)]"
                    >
                      <input
                        type="checkbox"
                        checked={multiSelected.includes(opt.key)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setMultiSelected((prev) => {
                            if (checked) return prev.includes(opt.key) ? prev : [...prev, opt.key];
                            return prev.filter((key) => key !== opt.key);
                          });
                        }}
                        className="h-4 w-4 accent-[var(--ws-color-primary)]"
                      />
                      <span>
                        <Badge variant="info" className="mr-[var(--ws-space-1)] px-[var(--ws-space-1)] py-0 text-xs">
                          {opt.key}
                        </Badge>
                        {opt.text}
                      </span>
                    </label>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {(activity.options || []).map(opt => (
                    <label
                      key={opt.key}
                      className="ci-option-item flex cursor-pointer items-center gap-[var(--ws-space-2)] rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3.5 py-2.5 text-sm text-[var(--ws-color-text)] transition-all hover:border-[var(--ws-color-primary)] hover:bg-[var(--ws-color-surface-2)]"
                    >
                      <input
                        type="radio"
                        name={`classroom-vote-${activity.id}`}
                        checked={selectedAnswer === opt.key}
                        onChange={() => setSelectedAnswer(opt.key)}
                        className="h-4 w-4 accent-[var(--ws-color-primary)]"
                      />
                      <span>
                        <Badge variant="info" className="mr-[var(--ws-space-1)] px-[var(--ws-space-1)] py-0 text-xs">
                          {opt.key}
                        </Badge>
                        {opt.text}
                      </span>
                    </label>
                  ))}
                </div>
              )}
              <Button className="mt-5 w-full !border-[var(--ws-color-purple)] !bg-[var(--ws-color-purple)] hover:!bg-[var(--ws-color-purple-hover)]" onClick={handleSubmit} disabled={submitting}>
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}提交答案
              </Button>
            </div>
          )}

          {/* FILL BLANK */}
          {view === "fill_blank" && activity && (() => {
            const codeTemplate = getCodeTemplate(activity);
            const blankCount = getBlankCount(activity);
            const renderCodeWithBlanks = (code: string) => {
              const parts = code.split("___");
              return parts.map((part, i) => (
                <React.Fragment key={i}>
                  <span>{part}</span>
                  {i < parts.length - 1 && (
                  <span className="mx-[calc(var(--ws-space-1)/2)] rounded-sm bg-[var(--ws-color-code-purple)] px-[var(--ws-space-1)] text-xs font-[inherit] text-primary-foreground">▢ {i + 1}</span>
                  )}
                </React.Fragment>
              ));
            };
            return (
              <div>
                <div className="mb-3 text-base font-semibold leading-relaxed text-text-base">{activity.title}</div>
                {codeTemplate && (
                  <pre className="mb-4 overflow-auto break-all whitespace-pre-wrap rounded-md bg-code-bg px-[var(--ws-space-2)] py-[var(--ws-space-2)] font-mono text-sm leading-[1.6] text-code-text">
                    {renderCodeWithBlanks(codeTemplate)}
                  </pre>
                )}
                {Array.from({ length: blankCount }).map((_, idx) => (
                  <div key={idx} className="mb-2">
                    <div className="mb-1 text-xs text-text-tertiary">空位 {idx + 1}</div>
                    <Input value={fillAnswers[idx] || ""} onChange={e => { const a = [...fillAnswers]; a[idx] = e.target.value; setFillAnswers(a); }} placeholder={`填写第 ${idx + 1} 处答案`} maxLength={120} className="bg-surface font-mono" />
                  </div>
                ))}
                <Button className="!mt-4 w-full !border-[var(--ws-color-purple)] !bg-[var(--ws-color-purple)] hover:!bg-[var(--ws-color-purple-hover)]" onClick={handleSubmit} disabled={submitting}>
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}提交答案
                </Button>
              </div>
            );
          })()}

          {/* SUBMITTED */}
          {view === "submitted" && activity && (
            <div className="flex flex-col items-center py-8 text-center">
              <CircleCheck className="mb-3 h-10 w-10 text-success" />
              <div className="mb-2 text-base font-semibold text-text-base">已提交</div>
              <div className="mb-1 text-sm text-text-secondary">你的答案：{formatBlankAnswers(myAnswer)}</div>
              <div className="text-xs text-text-tertiary">等待老师结束活动后查看结果…</div>
            </div>
          )}

          {/* RESULT */}
          {view === "result" && activity && (
            <div>
              <div className="mb-3 text-base font-semibold leading-relaxed text-text-base">{activity.title}</div>
              <div
                className={cn(
                  "mb-4 rounded-md border px-4 py-3",
                  isCorrect === true
                    ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)]"
                    : isCorrect === false
                      ? "border-[var(--ws-color-error-light)] bg-[var(--ws-color-error-soft)]"
                      : "border-[var(--ws-color-border-secondary)] bg-surface"
                )}
              >
                <div className="mb-1 text-xs text-text-tertiary">我的答案</div>
                <div
                  className={cn(
                    "text-base font-bold",
                    isCorrect === true
                      ? "text-[var(--ws-color-success)]"
                      : isCorrect === false
                        ? "text-[var(--ws-color-error)]"
                        : "text-text-base"
                  )}
                >
                  {formatBlankAnswers(myAnswer) || "未作答"}{isCorrect === true && " ✓ 正确"}{isCorrect === false && " ✗ 错误"}
                </div>
                {activity.correct_answer && (
                  <div className="mt-1 text-sm text-text-secondary">参考答案：{formatBlankAnswers(activity.correct_answer)}</div>
                )}
              </div>
              {stats && activity.activity_type === "vote" && Array.isArray(activity.options) && (
                <div>
                  <div className="mb-2.5 text-sm font-semibold text-text-secondary">班级投票结果 <span className="text-xs font-normal text-text-tertiary tabular-nums">· {stats.total_responses} 人参与</span></div>
                  {(activity.options as OptionItem[]).map((opt) => {
                    const count = stats.option_counts?.[opt.key] || 0;
                    const pct = stats.total_responses > 0 ? Math.round(count / stats.total_responses * 100) : 0;
                    const isMyAnswer = myAnswer?.split(",").includes(opt.key);
                    const isCorrectOpt = activity.correct_answer?.split(",").includes(opt.key);
                    return (
                      <div key={opt.key} className="mb-2.5">
                        <div className="mb-1 flex items-center justify-between text-sm">
                          <span className={cn(isCorrectOpt ? "font-semibold text-[var(--ws-color-success)]" : "text-text-base")}>
                            {opt.key}. {opt.text}
                            {isMyAnswer && (
                              <Badge variant="purple" className="ml-[var(--ws-space-1)] px-[var(--ws-space-1)] py-0 text-xs">
                                我选的
                              </Badge>
                            )}
                          </span>
                          <span className="text-xs text-text-tertiary tabular-nums">{count} ({pct}%)</span>
                        </div>
                        <LineProgress percent={pct} color={isCorrectOpt ? "var(--ws-color-success)" : isMyAnswer ? "var(--ws-color-purple)" : "var(--ws-color-primary)"} />
                      </div>
                    );
                  })}
                </div>
              )}
              {stats && activity.activity_type === "fill_blank" && stats.correct_rate != null && (
                <div className="py-4 text-center">
                  <CircleProgress percent={stats.correct_rate} size={80} strokeColor="var(--ws-color-purple)" />
                  <div className="mt-2 text-xs text-text-tertiary tabular-nums">班级正确率 · {stats.total_responses} 人参与</div>
                </div>
              )}
            </div>
          )}

          {/* REVIEW */}
          {view === "review" && (() => {
            if (!activePlan) return null;
            const sortedItems = [...activePlan.items].sort((a, b) => a.order_index - b.order_index);
            const doneItems = sortedItems.filter(it => it.status === "ended" && it.activity?.id != null);
            const curIdx = doneItems.findIndex(it => it.activity!.id === selectedDoneActivityId);
            const item = curIdx >= 0 ? doneItems[curIdx] : null;
            const ans = item?.activity ? itemAnswers[item.activity.id] : undefined;
            const reviewActivity = item?.activity ?? null;
            if (!item || !reviewActivity) return null;
            const globalIdx = sortedItems.indexOf(item);
            return (
              <div className="flex min-h-full flex-col">
                <div className="mb-3 flex items-center justify-between">
                  <Badge variant="purple" className="px-2 py-0.5 text-xs tabular-nums">
                    第 {globalIdx + 1} 题回顾
                  </Badge>
                  <Button variant="ghost" size="sm" className="!text-xs !text-text-tertiary" onClick={() => { setView("idle"); setSelectedDoneActivityId(null); }}>关闭 x</Button>
                </div>
                <div className="mb-3.5 text-base font-semibold leading-relaxed text-text-base">{reviewActivity.title}</div>
                <div
                  className={cn(
                    "mb-3.5 rounded-md border px-3.5 py-2.5",
                    ans?.is_correct === true
                      ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)]"
                      : ans?.is_correct === false
                        ? "border-[var(--ws-color-error-light)] bg-[var(--ws-color-error-soft)]"
                        : "border-[var(--ws-color-border-secondary)] bg-surface"
                  )}
                >
                  <div className="mb-0.5 text-xs text-text-tertiary">我的答案</div>
                  <div
                    className={cn(
                      "text-sm font-bold",
                      ans?.is_correct === true
                        ? "text-[var(--ws-color-success)]"
                        : ans?.is_correct === false
                          ? "text-[var(--ws-color-error)]"
                          : "text-text-base"
                    )}
                  >
                    {formatBlankAnswers(ans?.my_answer) || "未作答"}{ans?.is_correct === true && " ✓ 正确"}{ans?.is_correct === false && " ✗ 错误"}
                  </div>
                  {ans?.correct_answer && (
                    <div className="mt-0.5 text-xs text-text-secondary">参考答案：{formatBlankAnswers(ans.correct_answer)}</div>
                  )}
                  {ans?.is_correct == null && <div className="mt-0.5 text-xs text-[var(--ws-color-warning)]">等待公布结果…</div>}
                </div>
                {reviewActivity.activity_type === "vote" && Array.isArray(reviewActivity.options) && (
                  <div className="mb-3.5">
                    <div className="mb-2 text-sm font-semibold text-text-secondary">班级投票结果
                      {reviewStats && <span className="text-xs font-normal text-text-tertiary tabular-nums"> · {reviewStats.total_responses} 人参与</span>}
                    </div>
                    {(reviewActivity.options as OptionItem[]).map((opt) => {
                      const isMyAns = ans?.my_answer?.split(",").includes(opt.key);
                      const isCorrectOpt = reviewActivity.correct_answer?.split(",").includes(opt.key);
                      const count = reviewStats?.option_counts?.[opt.key] || 0;
                      const pct = reviewStats && reviewStats.total_responses > 0 ? Math.round(count / reviewStats.total_responses * 100) : 0;
                      return (
                        <div key={opt.key} className="mb-2.5">
                          <div className="mb-0.5 flex items-center justify-between text-sm">
                            <span className={cn(isCorrectOpt ? "font-semibold text-[var(--ws-color-success)]" : "text-text-base")}>
                              {opt.key}. {opt.text}
                              {isMyAns && (
                                <Badge variant="purple" className="ml-[var(--ws-space-1)] px-[var(--ws-space-1)] py-0 text-xs">
                                  我选的
                                </Badge>
                              )}
                            </span>
                            {reviewStats && <span className="text-xs text-text-tertiary tabular-nums">{count} ({pct}%)</span>}
                          </div>
                          {reviewStats ? (
                            <LineProgress percent={pct} color={isCorrectOpt ? "var(--ws-color-success)" : isMyAns ? "var(--ws-color-purple)" : "var(--ws-color-primary)"} />
                          ) : reviewStatsLoading ? (
                            <div className="h-1.5 rounded bg-surface-2" />
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
                {reviewActivity.activity_type === "fill_blank" && reviewStats && reviewStats.correct_rate != null && (
                  <div className="mb-3.5 py-3 text-center">
                    <CircleProgress percent={reviewStats.correct_rate} size={80} strokeColor="var(--ws-color-purple)" />
                    <div className="mt-2 text-xs text-text-tertiary tabular-nums">班级正确率 · {reviewStats.total_responses} 人参与</div>
                  </div>
                )}
                {reviewStatsLoading && <div className="mb-3 text-center text-xs text-text-tertiary">加载班级数据中…</div>}
                <div className="mt-2 flex gap-2 border-t border-[var(--ws-color-border-secondary)] pt-4">
                  <Button variant="outline" className="flex-1" disabled={curIdx <= 0} onClick={() => doneItems[curIdx - 1] && openReview(doneItems[curIdx - 1].activity!.id)}>&#8249; 上一题</Button>
                  <Button className="flex-1 !border-[var(--ws-color-purple)] !bg-[var(--ws-color-purple)] hover:!bg-[var(--ws-color-purple-hover)]" disabled={curIdx >= doneItems.length - 1} onClick={() => doneItems[curIdx + 1] && openReview(doneItems[curIdx + 1].activity!.id)}>下一题 &#8250;</Button>
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {dockedChip}
      {ReactDOM.createPortal(
        <TooltipProvider delayDuration={120}>{panel}</TooltipProvider>,
        document.body,
      )}
    </>
  );
};

export default ClassroomPanel;
