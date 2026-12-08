/**
 * 新建任务分析向导 — SSE 流式分析进度面板
 */
import type React from "react";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface AnalysisProgressPanelProps {
  progress: number;
  progressSteps: string[];
  partialResults: string[];
  selectedAgentName: string;
  selectedAnalysisAgentName: string;
  onCancel: () => void;
}

export const AnalysisProgressPanel: React.FC<AnalysisProgressPanelProps> = ({
  progress,
  progressSteps,
  partialResults,
  selectedAgentName,
  selectedAnalysisAgentName,
  onCancel,
}) => {
  return (
    <main className="flex flex-1 items-center justify-center overflow-y-auto px-5 py-8 sm:px-6">
      <section
        aria-label="分析执行进度"
        className="w-full max-w-2xl overflow-hidden rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-surface"
      >
        <div className="border-b border-[var(--ws-color-border-secondary)] px-6 py-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-medium text-text-base">
                  正在分析课程热点问题
                </h2>
                <p className="mt-0.5 text-xs text-text-tertiary">
                  数据源：{selectedAgentName} · 分析引擎：{selectedAnalysisAgentName}
                </p>
              </div>
            </div>
            <span className="font-mono text-base font-medium tabular-nums text-primary">
              {progress}%
            </span>
          </div>

          <div
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="任务分析进度"
            className="mt-5 h-2 overflow-hidden rounded-full bg-[var(--ws-color-surface-2)]"
          >
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div>
            <div className="mb-2 text-xs font-medium text-text-tertiary">执行日志</div>
            <div
              role="log"
              aria-live="polite"
              className="max-h-48 space-y-1.5 overflow-y-auto rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] px-3.5 py-3"
            >
              {progressSteps.map((s, idx) => {
                const isLatest = idx === progressSteps.length - 1;
                return (
                  <div
                    key={`step-log-${idx}`}
                    className={`flex items-start gap-2 text-sm ${
                      isLatest ? "font-medium text-text-base" : "text-text-secondary"
                    }`}
                  >
                    <span
                      className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                      aria-hidden="true"
                    />
                    <span>{s}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {partialResults.length > 0 && (
            <div>
              <div className="mb-2 text-xs font-medium text-text-tertiary">阶段产出</div>
              <ul className="divide-y divide-[var(--ws-color-border-secondary)] rounded-sm border border-[var(--ws-color-border-secondary)] bg-surface">
                {partialResults.map((r, idx) => (
                  <li key={`partial-${idx}`} className="px-3.5 py-2.5 text-sm text-text-secondary">
                    {r}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] px-6 py-3.5">
          <span className="text-xs text-text-tertiary">
            完成后将自动跳转至分析结果报告页
          </span>
          <Button
            type="button"
            variant="outline"
            className="h-9 px-3.5"
            onClick={onCancel}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            取消分析
          </Button>
        </footer>
      </section>
    </main>
  );
};
