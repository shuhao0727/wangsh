import React from "react";
import { AlertCircle, ArrowLeft, FileSearch, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { navigateBackFromTaskAnalysis } from "./SharedResultLayout";

export interface TaskAnalysisStateShellProps {
  mode: "loading" | "error" | "empty";
  headerTitle?: string;
  title?: string;
  description?: string;
  onRetry?: () => void;
  onBack?: () => void;
  backLabel?: string;
}

const TaskAnalysisStateShell: React.FC<TaskAnalysisStateShellProps> = ({
  mode,
  headerTitle = "任务分析报告",
  title,
  description,
  onRetry,
  onBack,
  backLabel = "返回任务分析",
}) => {
  const handleBack = onBack ?? navigateBackFromTaskAnalysis;
  const resolvedTitle =
    title ||
    (mode === "loading"
      ? "正在加载分析报告"
      : mode === "empty"
        ? "暂无分析数据"
        : "获取任务分析失败");

  const resolvedDescription =
    description ||
    (mode === "error"
      ? resolvedTitle === "记录不存在"
        ? "该分析记录可能已被删除，或当前链接参数有误。"
        : "请检查网络或后端分析服务状态后重试。"
      : mode === "empty"
        ? "当前条件下还没有可展示的分析内容。"
        : undefined);

  const isNotFound = resolvedTitle.includes("不存在");

  return (
    <div className="ws-task-result-shell flex min-h-screen flex-col">
      <header className="ws-task-result-header sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] bg-surface px-5 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 shrink-0 gap-1.5 px-2.5 text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
            onClick={handleBack}
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            返回
          </Button>
          <div className="h-4 w-px shrink-0 bg-[var(--ws-color-border)]" aria-hidden="true" />
          <span className="truncate text-[length:var(--ws-text-md)] font-semibold leading-tight tracking-tight text-text-base">
            {headerTitle}
          </span>
        </div>
      </header>

      {mode === "loading" ? (
        <main
          role="status"
          aria-live="polite"
          className="ws-task-result-content mx-auto w-full flex-1 space-y-4"
        >
          <span className="sr-only">{resolvedTitle}</span>
          <div className="overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-surface shadow-none">
            <div className="flex flex-wrap items-center gap-5 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] px-4 py-3 sm:px-5">
              <div className="h-3.5 w-36 animate-pulse rounded bg-[var(--ws-color-surface-3)]" />
              <div className="h-3.5 w-24 animate-pulse rounded bg-[var(--ws-color-surface-2)]" />
              <div className="h-3.5 w-44 animate-pulse rounded bg-[var(--ws-color-surface-2)]" />
            </div>
            <div className="grid grid-cols-2 gap-px bg-[var(--ws-color-border-secondary)] sm:grid-cols-4">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="space-y-2.5 bg-surface px-4 py-3.5 sm:px-5">
                  <div className="h-3 w-16 animate-pulse rounded bg-[var(--ws-color-surface-2)]" />
                  <div className="h-6 w-20 animate-pulse rounded bg-[var(--ws-color-surface-3)]" />
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-surface p-4 shadow-none sm:p-5">
            <div className="space-y-2 border-b border-[var(--ws-color-border-secondary)] pb-3">
              <div className="h-4 w-32 animate-pulse rounded bg-[var(--ws-color-surface-3)]" />
              <div className="h-3 w-60 animate-pulse rounded bg-[var(--ws-color-surface-2)]" />
            </div>
            <div className="mt-4 h-64 w-full animate-pulse rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)]" />
          </div>
        </main>
      ) : (
        <main className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
          <div
            role={mode === "error" ? "alert" : "status"}
            className="w-full max-w-md rounded-md border border-[var(--ws-color-border-secondary)] bg-surface px-6 py-8 text-center shadow-none"
          >
            <div
              className={`mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full border border-[var(--ws-color-border-secondary)] ${
                mode === "error" && !isNotFound
                  ? "bg-error-soft text-destructive"
                  : "bg-[var(--ws-color-surface-2)] text-text-secondary"
              }`}
            >
              {mode === "error" && !isNotFound ? (
                <AlertCircle className="h-5 w-5" aria-hidden="true" />
              ) : (
                <FileSearch className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <h2 className="text-lg font-semibold tracking-tight text-text-base">{resolvedTitle}</h2>
            {resolvedDescription && (
              <p className="mt-2 text-sm leading-relaxed text-text-secondary">{resolvedDescription}</p>
            )}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 border-[var(--ws-color-border)] bg-surface px-3 text-text-base hover:bg-[var(--ws-color-hover-bg)]"
                onClick={handleBack}
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-text-secondary" aria-hidden="true" />
                {backLabel}
              </Button>
              {onRetry && (
                <Button type="button" size="sm" className="h-8 gap-1.5 px-3" onClick={onRetry}>
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  重新加载
                </Button>
              )}
            </div>
          </div>
        </main>
      )}
    </div>
  );
};

export default TaskAnalysisStateShell;
