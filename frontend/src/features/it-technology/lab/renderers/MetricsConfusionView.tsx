import React from "react";
import { cn } from "@/lib/utils";
import type { LabTone, MetricsConfusionViewData } from "../types";

const TONE_BAR: Record<LabTone, string> = {
  success: "bg-[var(--ws-color-success)]",
  warning: "bg-[var(--ws-color-warning)]",
  error: "bg-[var(--ws-color-error)]",
  info: "bg-[var(--ws-color-info)]",
  neutral: "bg-[var(--ws-color-primary)]",
};

export const MetricsConfusionView: React.FC<{ view: MetricsConfusionViewData }> = ({ view }) => {
  const total = view.matrix.flat().reduce((acc, n) => acc + n, 0) || 1;

  return (
    <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3.5">
      <div className="mb-3">
        <h4 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">{view.title}</h4>
        {view.subtitle && (
          <p className="m-0 mt-0.5 text-xs text-[var(--ws-color-text-tertiary)]">{view.subtitle}</p>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr>
                <th className="border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-2 text-left font-medium text-[var(--ws-color-text-secondary)]">
                  真实  预测
                </th>
                {view.labels.map((lb) => (
                  <th
                    key={lb}
                    className="border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-2 text-center font-semibold text-[var(--ws-color-text)]"
                  >
                    预测：{lb}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.matrix.map((row, rIdx) => (
                <tr key={view.labels[rIdx] ?? rIdx}>
                  <td className="border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-2 font-semibold text-[var(--ws-color-text)]">
                    真实：{view.labels[rIdx]}
                  </td>
                  {row.map((cell, cIdx) => {
                    const isDiag = rIdx === cIdx;
                    const pct = Math.round((cell / total) * 100);
                    return (
                      <td
                        key={cIdx}
                        className={cn(
                          "border border-[var(--ws-color-border-secondary)] px-3 py-2.5 text-center font-mono tabular-nums",
                          isDiag
                            ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                            : cell > 0
                              ? "bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]"
                              : "bg-[var(--ws-color-surface)] text-[var(--ws-color-text-tertiary)]",
                        )}
                      >
                        <div className="text-base font-semibold">{cell}</div>
                        <div className="text-xs opacity-80">{pct}%</div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {view.scores && view.scores.length > 0 && (
          <div className="flex flex-col justify-center gap-3">
            {view.scores.map((sc) => {
              const clamped = Math.max(0, Math.min(100, sc.value));
              return (
                <div key={sc.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--ws-color-text-secondary)]">{sc.label}</span>
                    <span className="font-mono font-semibold tabular-nums text-[var(--ws-color-text)]">
                      {sc.formatted}
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--ws-color-surface-2)]">
                    <div
                      className={cn("h-full rounded-full transition-all", TONE_BAR[sc.tone ?? "neutral"])}
                      style={{ width: `${clamped}%` }}
                    />
                  </div>
                  {sc.hint && <p className="m-0 text-xs text-[var(--ws-color-text-tertiary)]">{sc.hint}</p>}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
