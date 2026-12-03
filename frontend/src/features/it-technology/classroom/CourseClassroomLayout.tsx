import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@services";
import { useOptionalAuth } from "@hooks/useAuth";
import { showMessage } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  FIVE_STEP_FLOW,
  type ClassroomLessonMeta,
  type LessonCompletionEvidence,
  type LessonStepKey,
} from "./types";

interface CourseClassroomLayoutProps {
  courseKey: "ml" | "ai" | "agents";
  courseTitle: string;
  courseSubtitle?: string;
  courseIcon: React.ReactNode;
  lessons: ClassroomLessonMeta[];
  moduleGroups: readonly string[];
  defaultLessonId: string;
  embedded?: boolean;
  renderLesson: (ctx: {
    lesson: ClassroomLessonMeta;
    initialStep: LessonStepKey;
    onChangeStepUrl: (step: LessonStepKey) => void;
    completed: boolean;
    onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
  }) => React.ReactNode;
  renderLegacyArchive: (ctx: {
    embedded: boolean;
    onBackToClassroom: () => void;
  }) => React.ReactNode;
}

const VALID_STEPS: readonly LessonStepKey[] = ["intro", "explore", "theory", "experiment", "report"];
const LEGACY_ARCHIVE_TABS = new Set(["book", "knowledge", "experiments", "tools", "lab"]);

function parseStep(raw: string | null): LessonStepKey {
  if (raw && (VALID_STEPS as readonly string[]).includes(raw)) {
    return raw as LessonStepKey;
  }
  return "intro";
}

function loadLocalCompleted(storageKey: string): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, boolean>;
      if (parsed && typeof parsed === "object") return parsed;
    }
  } catch {
    /* ignore */
  }
  return {};
}

const PlannedLessonView: React.FC<{
  lesson: ClassroomLessonMeta;
  benchmarkLabel: string;
  onJumpBenchmark: () => void;
}> = ({ lesson, benchmarkLabel, onJumpBenchmark }) => (
  <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[var(--ws-color-bg)] px-6 py-10 sm:px-10">
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-6">
      <div className="space-y-2 border-b border-[var(--ws-color-border-secondary)] pb-6">
        <div className="flex items-center gap-2 text-xs">
          <span className="rounded bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-mono font-semibold text-[var(--ws-color-text-secondary)]">
            第 {lesson.number} 课
          </span>
          <span className="text-[var(--ws-color-text-tertiary)]">{lesson.scenarioTag}</span>
          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[var(--ws-color-text-tertiary)]">
            <Clock className="h-3.5 w-3.5" />
            {lesson.durationMinutes} 分钟
          </span>
        </div>
        <h2 className="m-0 text-2xl font-semibold text-[var(--ws-color-text)]">{lesson.title}</h2>
        <p className="m-0 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
          {lesson.subtitle}
        </p>
      </div>

      <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
        <div className="text-xs font-semibold text-[var(--ws-color-primary)]">本课核心认知目标</div>
        <p className="mt-1.5 m-0 text-sm leading-relaxed text-[var(--ws-color-text)]">
          {lesson.coreIdea}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {lesson.highlights.map((h) => (
            <span
              key={h}
              className="rounded-md bg-[var(--ws-color-surface-2)] px-2.5 py-1 text-xs text-[var(--ws-color-text-secondary)]"
            >
              {h}
            </span>
          ))}
        </div>
      </div>

      <div className="rounded-lg border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
        <div className="text-xs font-semibold text-[var(--ws-color-text)]">
          将按本课程已定稿的五步动态课堂结构建设
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[var(--ws-color-text-secondary)]">
          {FIVE_STEP_FLOW.map((s) => (
            <span
              key={s.key}
              className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-1"
            >
              {s.index}. {s.label}
            </span>
          ))}
        </div>
        <div className="mt-4">
          <Button type="button" size="sm" onClick={onJumpBenchmark} className="h-9 gap-1.5 px-4 text-xs">
            <span>先体验本课标杆课：{benchmarkLabel}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  </div>
);

export const CourseClassroomLayout: React.FC<CourseClassroomLayoutProps> = ({
  courseKey,
  courseTitle,
  courseSubtitle = "高中选修",
  courseIcon,
  lessons,
  moduleGroups,
  defaultLessonId,
  embedded = false,
  renderLesson,
  renderLegacyArchive,
}) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const auth = useOptionalAuth();
  const isAuthenticated = Boolean(auth?.isAuthenticated);
  const authLoading = Boolean(auth?.isLoading);

  const storageKey = `it_tech_classroom_progress_${courseKey}_v1`;
  const viewParam = searchParams.get("view");
  const tabParam = searchParams.get("tab");
  const isArchiveView = viewParam === "archive" || (tabParam !== null && LEGACY_ARCHIVE_TABS.has(tabParam));
  const activeLessonId = searchParams.get("lesson") || defaultLessonId;
  const stepParam = parseStep(searchParams.get("step"));
  const benchmarkLesson = lessons.find((l) => l.id === defaultLessonId) ?? lessons[0];
  const activeLesson = lessons.find((l) => l.id === activeLessonId) ?? benchmarkLesson;

  const [completedLessons, setCompletedLessons] = useState<Record<string, boolean>>(() =>
    loadLocalCompleted(storageKey),
  );
  const [rawCompletedItems, setRawCompletedItems] = useState<Record<string, boolean>>({});
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileDrawerOpen]);

  useEffect(() => {
    if (isArchiveView || authLoading || !isAuthenticated) {
      return;
    }
    let cancelled = false;
    const sync = async () => {
      try {
        const res = await api.get(`/learning/progress/${courseKey}`);
        if (cancelled) return;
        const data = (res.data?.data ?? {}) as { completed_items?: Record<string, boolean> };
        const items = data.completed_items ?? {};
        const localCompleted = loadLocalCompleted(storageKey);
        const mergedItems: Record<string, boolean> = { ...items };
        const mapped: Record<string, boolean> = { ...localCompleted };
        let hasUnsyncedLocal = false;
        for (const lesson of lessons) {
          if (items[`lesson:${lesson.id}`]) {
            mapped[lesson.id] = true;
          } else if (localCompleted[lesson.id]) {
            mergedItems[`lesson:${lesson.id}`] = true;
            hasUnsyncedLocal = true;
          }
        }
        setRawCompletedItems(mergedItems);
        setCompletedLessons(mapped);
        if (hasUnsyncedLocal) {
          const doneCount = lessons.filter((l) => mapped[l.id]).length;
          const overallPercent = lessons.length > 0 ? Math.round((doneCount / lessons.length) * 100) : 0;
          try {
            await api.post(`/learning/progress/${courseKey}`, {
              overall_percent: overallPercent,
              completed_items: mergedItems,
            });
          } catch {
            /* 忽略网络异常，不阻塞 UI */
          }
        }
      } catch {
        /* 保留本地完成状态，不阻塞课堂使用 */
      }
    };
    void sync();
    return () => {
      cancelled = true;
    };
  }, [isArchiveView, authLoading, isAuthenticated, courseKey, lessons, storageKey]);

  const markLessonComplete = useCallback(
    async (lessonId: string, evidence?: LessonCompletionEvidence) => {
      const nextCompleted = { ...completedLessons, [lessonId]: true };
      setCompletedLessons(nextCompleted);
      try {
        localStorage.setItem(storageKey, JSON.stringify(nextCompleted));
      } catch {
        /* ignore */
      }

      const nextItems: Record<string, boolean> = { ...rawCompletedItems };
      for (const [id, done] of Object.entries(nextCompleted)) {
        if (done) nextItems[`lesson:${id}`] = true;
      }
      setRawCompletedItems(nextItems);

      let syncedToServer = false;
      if (isAuthenticated) {
        const doneCount = lessons.filter((l) => nextCompleted[l.id]).length;
        const overallPercent = lessons.length > 0 ? Math.round((doneCount / lessons.length) * 100) : 0;
        try {
          await api.post(`/learning/progress/${courseKey}`, {
            overall_percent: overallPercent,
            completed_items: nextItems,
            ...(evidence !== undefined
              ? { quiz_results: { [lessonId]: evidence } }
              : {}),
          });
          syncedToServer = true;
        } catch {
          /* 本地已保存 */
        }
      }
      showMessage.success(
        !isAuthenticated
          ? "本课已在本地点亮完成（登录后可同步云端）"
          : syncedToServer
            ? "本课已点亮完成并同步进度！"
            : "本课已在本地点亮完成（云端同步暂不可用，请稍后重试）",
      );
    },
    [completedLessons, rawCompletedItems, isAuthenticated, lessons, courseKey, storageKey],
  );

  const selectLesson = (lessonId: string) => {
    const next = new URLSearchParams();
    next.set("lesson", lessonId);
    const target = lessons.find((l) => l.id === lessonId);
    if (target?.status === "ready") next.set("step", "intro");
    setSearchParams(next, { replace: false });
    setMobileDrawerOpen(false);
  };

  const updateStepUrl = (step: LessonStepKey) => {
    const next = new URLSearchParams(searchParams);
    next.set("lesson", activeLesson?.id ?? defaultLessonId);
    next.set("step", step);
    setSearchParams(next, { replace: true });
  };

  const openArchive = () => {
    const next = new URLSearchParams();
    next.set("view", "archive");
    if (activeLesson?.id) {
      next.set("from", activeLesson.id);
    }
    setSearchParams(next, { replace: false });
  };

  const closeArchive = () => {
    const next = new URLSearchParams();
    const fromLesson = searchParams.get("from");
    const targetLesson =
      fromLesson && lessons.some((lesson) => lesson.id === fromLesson)
        ? fromLesson
        : defaultLessonId;
    next.set("lesson", targetLesson);
    setSearchParams(next, { replace: false });
  };

  if (isArchiveView) {
    return (
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center bg-[var(--ws-color-bg)] text-sm text-[var(--ws-color-text-secondary)]">
            正在加载原课程资料归档...
          </div>
        }
      >
        {renderLegacyArchive({ embedded, onBackToClassroom: closeArchive })}
      </Suspense>
    );
  }

  const doneCount = lessons.filter((l) => completedLessons[l.id]).length;
  const hasPlannedLessons = lessons.some((l) => l.status !== "ready");

  const renderSidebarBody = (isMobileDrawer: boolean) => (
    <>
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] px-3.5">
        <div className="flex min-w-0 items-center gap-2">
          {!embedded && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => navigate("/")}
              aria-label="返回首页"
              className="h-8 w-8 shrink-0 text-[var(--ws-color-text-secondary)]"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
          )}
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]">
            {courseIcon}
          </span>
          <div className="min-w-0">
            <h1 className="m-0 truncate text-sm font-semibold text-[var(--ws-color-text)]">
              {courseTitle}
            </h1>
            <div className="text-xs text-[var(--ws-color-text-secondary)]">
              {courseSubtitle} · 已通关{" "}
              <span className="font-mono tabular-nums">
                {doneCount}/{lessons.length}
              </span>
            </div>
          </div>
        </div>
        {isMobileDrawer ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setMobileDrawerOpen(false)}
            aria-label="关闭课程目录"
            className="h-8 w-8 shrink-0 text-[var(--ws-color-text-secondary)]"
          >
            <X className="h-4 w-4" />
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setDesktopSidebarOpen(false)}
            aria-label="收起课程目录"
            title="收起左侧目录以扩大实验区视野"
            className="h-7 w-7 shrink-0 text-[var(--ws-color-text-secondary)]"
          >
            <PanelLeftClose className="h-4 w-4" />
          </Button>
        )}
      </div>

      <nav aria-label={`${courseTitle}课程目录`} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-2.5 py-3.5">
        {moduleGroups.map((groupName) => {
          const groupLessons = lessons.filter((l) => l.moduleGroup === groupName);
          if (groupLessons.length === 0) return null;
          return (
            <div key={groupName}>
              <div className="mb-1.5 flex items-center justify-between px-2 text-xs font-semibold text-[var(--ws-color-text-secondary)]">
                <span>{groupName}</span>
                <span className="font-mono text-xs font-normal tabular-nums opacity-80">
                  {groupLessons.length}
                </span>
              </div>
              <ul className="m-0 list-none space-y-0.5 p-0">
                {groupLessons.map((lesson) => {
                  const selected = lesson.id === activeLesson.id;
                  const done = Boolean(completedLessons[lesson.id]);
                  const isReady = lesson.status === "ready";
                  return (
                    <li key={lesson.id}>
                      <button
                        type="button"
                        onClick={() => selectLesson(lesson.id)}
                        className={cn(
                          "flex w-full items-start gap-2 rounded-md px-2 py-2 text-left transition-colors",
                          selected
                            ? "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                            : "text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-surface-2)] hover:text-[var(--ws-color-text)]",
                        )}
                      >
                        <span
                          className={cn(
                            "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded font-mono text-xs font-semibold tabular-nums",
                            selected
                              ? "bg-[var(--ws-color-primary)] text-white"
                              : isReady
                                ? "bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]"
                                : "bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                          )}
                        >
                          {lesson.number}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div
                            className={cn(
                              "truncate text-xs leading-snug",
                              selected ? "font-semibold" : "font-medium",
                            )}
                          >
                            {lesson.shortTitle}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-xs opacity-75">
                            <span>
                              {isReady ? (hasPlannedLessons ? "标杆课 · 已上线" : "互动课 · 已上线") : "待建设"}
                            </span>
                            {done && (
                              <CheckCircle2 className="h-3 w-3 text-[var(--ws-color-success)]" />
                            )}
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-[var(--ws-color-border-secondary)] px-3 py-2.5">
        <button
          type="button"
          onClick={() => {
            setMobileDrawerOpen(false);
            openArchive();
          }}
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs text-[var(--ws-color-text-secondary)] transition-colors hover:bg-[var(--ws-color-surface-2)] hover:text-[var(--ws-color-text)]"
        >
          <Archive className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">原课程资料归档</span>
        </button>
      </div>
    </>
  );

  return (
    <div
      className={cn(
        "relative flex w-full overflow-hidden bg-[var(--ws-color-bg)]",
        embedded ? "h-full" : "h-screen",
      )}
    >
      {/* ── 桌面端左侧课程目录（可一键收起扩大实验区） ── */}
      {desktopSidebarOpen && (
        <aside className="hidden w-64 shrink-0 flex-col border-r border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] lg:flex">
          {renderSidebarBody(false)}
        </aside>
      )}

      {/* ── 平板 / 手机端滑出式课程目录抽屉 ── */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden" role="dialog" aria-modal="true" aria-label={`${courseTitle}课程目录抽屉`}>
          <div
            className="fixed inset-0 bg-black/30"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="relative z-10 flex w-64 max-w-xs flex-col border-r border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] shadow-xl">
            {renderSidebarBody(true)}
          </aside>
        </div>
      )}

      {/* ── 右侧：当前课内容区 ── */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* 平板/手机端顶部目录条 + 桌面端收起后的展开条 */}
        <div
          className={cn(
            "flex shrink-0 items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3 py-1.5 text-xs",
            desktopSidebarOpen ? "lg:hidden" : "flex",
          )}
        >
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 text-xs font-medium text-[var(--ws-color-text)] hover:border-[var(--ws-color-primary)] lg:hidden"
            >
              <Menu className="h-3.5 w-3.5 shrink-0 text-[var(--ws-color-primary)]" />
              <span>课程目录</span>
            </button>
            {!desktopSidebarOpen && (
              <button
                type="button"
                onClick={() => setDesktopSidebarOpen(true)}
                className="hidden h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 text-xs font-medium text-[var(--ws-color-text)] hover:border-[var(--ws-color-primary)] lg:inline-flex"
              >
                <PanelLeftOpen className="h-3.5 w-3.5 shrink-0 text-[var(--ws-color-primary)]" />
                <span>展开课程目录</span>
              </button>
            )}
            <span className="truncate font-medium text-[var(--ws-color-text)]">
              {courseTitle} · 第 {activeLesson.number} 课 {activeLesson.shortTitle}
            </span>
          </div>
          <span className="shrink-0 font-mono text-xs text-[var(--ws-color-text-secondary)] tabular-nums">
            {doneCount}/{lessons.length}
          </span>
        </div>
        {activeLesson.status === "ready" ? (
          renderLesson({
            lesson: activeLesson,
            initialStep: stepParam,
            onChangeStepUrl: updateStepUrl,
            completed: Boolean(completedLessons[activeLesson.id]),
            onMarkComplete: (evidence?: LessonCompletionEvidence) =>
              void markLessonComplete(activeLesson.id, evidence),
          })
        ) : (
          <PlannedLessonView
            lesson={activeLesson}
            benchmarkLabel={`第 ${benchmarkLesson.number} 课 ${benchmarkLesson.shortTitle}`}
            onJumpBenchmark={() => selectLesson(benchmarkLesson.id)}
          />
        )}
      </div>
    </div>
  );
};
