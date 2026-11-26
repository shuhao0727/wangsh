import React, { useState, useRef, useEffect } from "react";
import { ArrowLeft, Download, ChevronDown, ChevronRight, FileText } from "lucide-react";
import dayjs from "dayjs";
import { Button } from "@/components/ui/button";
import type { TaskAnalysisDetail } from "../types";

export interface ExportOption {
  label: string;
  ext: string;
  action: () => void;
}

interface SharedResultLayoutProps {
  detail: TaskAnalysisDetail;
  onDownload?: () => void;
  exportOptions?: ExportOption[];
  children: React.ReactNode;
  summaryCards?: React.ReactNode;
  showTaskSheet?: boolean;
  headerBadge?: React.ReactNode;
}

export const navigateBackFromTaskAnalysis = () => {
  if (typeof window === "undefined") return;
  if (window.opener) {
    window.close();
  } else if (window.history.length > 1) {
    window.history.back();
  } else {
    window.location.assign("/admin/agent-data");
  }
};

const SharedResultLayout: React.FC<SharedResultLayoutProps> = ({
  detail,
  onDownload,
  exportOptions,
  children,
  summaryCards,
  showTaskSheet = true,
  headerBadge,
}) => {
  const [showDropdown, setShowDropdown] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showDropdown) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowDropdown(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showDropdown]);

  return (
    <div className="ws-task-result-shell flex h-screen flex-col">
      <header className="ws-task-result-header sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] bg-surface px-5 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 shrink-0 gap-1.5 px-2.5 text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
            onClick={navigateBackFromTaskAnalysis}
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            返回
          </Button>
          <div className="h-4 w-px shrink-0 bg-[var(--ws-color-border)]" aria-hidden="true" />
          <div className="flex min-w-0 flex-col justify-center">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate text-[length:var(--ws-text-md)] font-semibold leading-tight tracking-tight text-text-base">
                {detail.title || "任务分析"}
              </h1>
              {headerBadge}
            </div>
            {detail.created_at && (
              <p className="mt-0.5 font-mono text-xs leading-tight tabular-nums text-text-tertiary">
                {dayjs(detail.created_at).format("YYYY-MM-DD HH:mm")}
              </p>
            )}
          </div>
        </div>

        <div className="relative flex shrink-0 items-center gap-2" ref={dropdownRef}>
          {exportOptions && exportOptions.length > 0 ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-haspopup="true"
                aria-expanded={showDropdown}
                onClick={() => setShowDropdown((v) => !v)}
                className="h-8 gap-1.5 border-[var(--ws-color-border)] bg-surface px-3 text-text-base hover:bg-[var(--ws-color-hover-bg)]"
              >
                <Download className="h-3.5 w-3.5 shrink-0 text-text-secondary" aria-hidden="true" />
                导出
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-text-tertiary transition-transform duration-150 ${showDropdown ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </Button>
              {showDropdown && (
                <div
                  aria-label="导出格式"
                  className="ws-task-result-export-menu absolute right-0 top-full z-50 mt-1.5 min-w-48 overflow-hidden border border-[var(--ws-color-border)] bg-surface p-1 animate-in fade-in zoom-in-95 duration-150"
                >
                  {exportOptions.map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      className="flex w-full items-center justify-between gap-3 rounded-[var(--ws-radius-sm)] px-2.5 py-2 text-left text-sm text-text-base transition-colors hover:bg-[var(--ws-color-hover-bg)] focus-visible:bg-[var(--ws-color-hover-bg)] focus-visible:outline-none"
                      onClick={() => {
                        opt.action();
                        setShowDropdown(false);
                      }}
                    >
                      <span className="inline-flex min-w-0 items-center gap-2">
                        <FileText className="h-3.5 w-3.5 shrink-0 text-text-tertiary" aria-hidden="true" />
                        <span className="truncate">{opt.label}</span>
                      </span>
                      <span className="shrink-0 rounded bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 font-mono text-xs tabular-nums text-text-tertiary">
                        .{opt.ext}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : onDownload ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 border-[var(--ws-color-border)] bg-surface px-3 text-text-base hover:bg-[var(--ws-color-hover-bg)]"
              onClick={onDownload}
            >
              <Download className="h-3.5 w-3.5 shrink-0 text-text-secondary" aria-hidden="true" />
              下载
            </Button>
          ) : null}
        </div>
      </header>

      <main className="flex-1 overflow-y-auto">
        <div className="ws-task-result-content mx-auto space-y-4">
          {showTaskSheet &&
            (detail.task_sheet?.trim() ? (
              <TaskSheetAccordion taskSheet={detail.task_sheet} />
            ) : (
              <div className="ws-task-result-task-sheet rounded-md border border-dashed border-[var(--ws-color-border)] bg-surface px-4 py-2.5 text-center text-xs text-text-tertiary">
                未提供任务单内容
              </div>
            ))}
          {summaryCards && <div className="ws-task-result-summary">{summaryCards}</div>}
          {children}
        </div>
      </main>
    </div>
  );
};

const TaskSheetAccordion: React.FC<{ taskSheet: string }> = ({ taskSheet }) => {
  const normalized = taskSheet.trim();
  const preview = normalized.replace(/\s+/g, " ");

  return (
    <details className="ws-task-result-task-sheet group overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-surface transition-colors hover:border-[var(--ws-color-border)]">
      <summary className="flex cursor-pointer list-none items-center gap-2.5 px-4 py-2.5 text-xs font-medium text-text-secondary transition-colors hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base focus-visible:bg-[var(--ws-color-hover-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5 [&::-webkit-details-marker]:hidden">
        <ChevronRight
          className="h-3.5 w-3.5 shrink-0 text-text-tertiary transition-transform duration-150 group-hover:text-text-secondary group-open:rotate-90"
          aria-hidden="true"
        />
        <span className="inline-flex shrink-0 items-center gap-1 rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] px-2 py-0.5 text-xs font-medium text-text-secondary">
          <FileText className="h-3 w-3 text-text-tertiary" aria-hidden="true" />
          任务单
        </span>
        <span className="min-w-0 flex-1 truncate font-normal text-text-tertiary">
          {preview}
        </span>
        <span className="ml-auto shrink-0 text-xs font-normal text-text-tertiary transition-colors group-hover:text-text-secondary group-open:hidden">
          展开
        </span>
        <span className="ml-auto hidden shrink-0 text-xs font-normal text-text-tertiary transition-colors group-hover:text-text-secondary group-open:inline">
          收起
        </span>
      </summary>
      <div className="border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] px-4 py-3.5 sm:px-5">
        <div className="whitespace-pre-line break-words text-sm leading-relaxed text-text-base">
          {normalized}
        </div>
      </div>
    </details>
  );
};

export default SharedResultLayout;
