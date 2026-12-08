import React, { useState } from "react";
import { FileDown, Monitor } from "lucide-react";
import { cn } from "@/lib/utils";
import { FIVE_STEP_FLOW, type LessonStepKey } from "./types";
import { WorksheetPreviewDialog } from "./WorksheetPreviewDialog";
import type { LessonWorksheetLiveData, LessonWorksheetTemplate } from "./worksheetTypes";

interface LessonHeaderBarProps {
  step: LessonStepKey;
  onSelectStep: (step: LessonStepKey) => void;
  projectorMode: boolean;
  onToggleProjector: () => void;
  /** 本课核心探究问题，常驻于五步导航下方锚定实验主线 */
  coreQuestion?: string;
  rightSlot?: React.ReactNode;
  worksheet?: {
    template: LessonWorksheetTemplate;
    liveData?: LessonWorksheetLiveData;
  };
}

export const LessonHeaderBar: React.FC<LessonHeaderBarProps> = ({
  step,
  onSelectStep,
  projectorMode,
  onToggleProjector,
  coreQuestion,
  rightSlot,
  worksheet,
}) => {
  const [worksheetOpen, setWorksheetOpen] = useState(false);

  return (
    <>
      <header className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-4 py-2 sm:px-5">
        <nav aria-label="五步课堂流程" className="flex min-w-0 max-w-full items-center gap-1 overflow-x-auto">
          {FIVE_STEP_FLOW.map((item, idx) => {
            const active = step === item.key;
            return (
              <React.Fragment key={item.key}>
                <button
                  type="button"
                  onClick={() => onSelectStep(item.key)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                    active
                      ? "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                      : "text-[var(--ws-color-text-secondary)] hover:bg-[var(--ws-color-surface-2)] hover:text-[var(--ws-color-text)]",
                  )}
                  title={item.goal}
                >
                  <span
                    className={cn(
                      "flex h-4 w-4 items-center justify-center rounded-full font-mono text-xs font-medium tabular-nums",
                      active
                        ? "bg-[var(--ws-color-primary)] text-white"
                        : "bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                    )}
                  >
                    {item.index}
                  </span>
                  <span>{item.label}</span>
                </button>
                {idx < FIVE_STEP_FLOW.length - 1 && (
                  <span className="h-px w-3 shrink-0 bg-[var(--ws-color-border-secondary)]" />
                )}
              </React.Fragment>
            );
          })}
          {worksheet && (
            <>
              <span
                aria-hidden="true"
                className="mx-1 h-4 w-px shrink-0 bg-[var(--ws-color-border-secondary)]"
              />
              <button
                type="button"
                onClick={() => setWorksheetOpen(true)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ws-color-text-secondary)] transition-colors hover:border-[var(--ws-color-primary)] hover:bg-[var(--ws-color-primary-soft)] hover:text-[var(--ws-color-primary)]"
                title="预览并下载 Word 格式学生实验任务单 (.docx)"
              >
                <FileDown className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
                <span>学生任务单</span>
              </button>
            </>
          )}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          {rightSlot}
          <button
            type="button"
            onClick={onToggleProjector}
            className={cn(
              "inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-colors",
              projectorMode
                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white"
                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-text)]",
            )}
            title="放大字号方便教室大屏投屏"
          >
            <Monitor className="h-3.5 w-3.5" />
            <span>{projectorMode ? "投屏中" : "投屏"}</span>
          </button>
        </div>
      </header>

      {coreQuestion && (
        <div className="shrink-0 border-b border-[color-mix(in_srgb,var(--ws-color-primary)_20%,transparent)] bg-[var(--ws-color-primary-soft)] px-4 py-2 sm:px-6">
          <div className="mx-auto flex w-full max-w-screen-2xl items-center gap-2.5">
            <span className="shrink-0 rounded bg-[var(--ws-color-primary)] px-2 py-0.5 font-mono text-xs font-medium text-white">
              核心问题
            </span>
            <p
              className={cn(
                "m-0 font-medium text-[var(--ws-color-text)]",
                projectorMode ? "text-base" : "text-xs sm:text-sm",
              )}
            >
              {coreQuestion}
            </p>
          </div>
        </div>
      )}

      {worksheet && (
        <WorksheetPreviewDialog
          open={worksheetOpen}
          onOpenChange={setWorksheetOpen}
          template={worksheet.template}
          liveData={worksheet.liveData}
        />
      )}
    </>
  );
};
