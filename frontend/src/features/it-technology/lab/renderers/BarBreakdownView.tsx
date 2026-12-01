import React from "react";
import { cn } from "@/lib/utils";
import type { BarBreakdownViewData, LabTone } from "../types";

const BANNER_STYLE: Record<LabTone, string> = {
  success: "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]",
  warning: "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]",
  error: "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]",
  info: "border-[var(--ws-color-info)] bg-[var(--ws-color-info-soft)] text-[var(--ws-color-info)]",
  neutral: "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]",
};

const BAR_FILL: Record<LabTone, string> = {
  success: "bg-[var(--ws-color-success)]",
  warning: "bg-[var(--ws-color-warning)]",
  error: "bg-[var(--ws-color-error)]",
  info: "bg-[var(--ws-color-info)]",
  neutral: "bg-[var(--ws-color-primary)]",
};

export const BarBreakdownView: React.FC<{ view: BarBreakdownViewData }> = ({ view }) => {
  const maxAbs = Math.max(
    1,
    ...view.items.map((item) => Math.abs(item.value)),
  );

  return (
    <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3.5">
      <div className="mb-3">
        <h4 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">{view.title}</h4>
        {view.subtitle && (
          <p className="m-0 mt-0.5 text-xs text-[var(--ws-color-text-secondary)]">{view.subtitle}</p>
        )}
      </div>

      {view.banner && (
        <div
          className={cn(
            "mb-3.5 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2.5",
            BANNER_STYLE[view.banner.tone],
          )}
        >
          <div>
            <div className="text-xs font-medium opacity-85">{view.banner.label}</div>
            {view.banner.detail && (
              <div className="mt-0.5 text-xs text-[var(--ws-color-text-secondary)]">
                {view.banner.detail}
              </div>
            )}
          </div>
          <div className="font-mono text-base font-bold tabular-nums">{view.banner.valueText}</div>
        </div>
      )}

      {view.mode === "diverging" && (view.leftLegend || view.rightLegend) && (
        <div className="mb-2 flex items-center justify-between text-xs font-medium">
          <span className="text-[var(--ws-color-success)]">{view.leftLegend}</span>
          <span className="text-[var(--ws-color-error)]">{view.rightLegend}</span>
        </div>
      )}

      <div className="space-y-2.5">
        {view.items.map((item) => {
          const pct = Math.min(100, Math.round((Math.abs(item.value) / maxAbs) * 100));
          const tone = item.tone ?? "neutral";
          return (
            <div key={item.label} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-semibold text-[var(--ws-color-text)]">{item.label}</span>
                  {item.tag && (
                    <span className="shrink-0 rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 text-xs text-[var(--ws-color-text-secondary)]">
                      {item.tag}
                    </span>
                  )}
                </div>
                <span className="shrink-0 font-mono font-medium tabular-nums text-[var(--ws-color-text-secondary)]">
                  {item.formatted}
                </span>
              </div>

              {view.mode === "diverging" ? (
                <div className="grid grid-cols-2 items-center gap-0 overflow-hidden rounded bg-[var(--ws-color-surface-2)]">
                  <div className="flex h-3 justify-end border-r border-[var(--ws-color-border-strong)]">
                    {item.value < 0 && (
                      <div
                        className="h-full rounded-l bg-[var(--ws-color-success)] transition-all"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    )}
                  </div>
                  <div className="flex h-3 justify-start">
                    {item.value > 0 && (
                      <div
                        className="h-full rounded-r bg-[var(--ws-color-error)] transition-all"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    )}
                  </div>
                </div>
              ) : (
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--ws-color-surface-2)]">
                  <div
                    className={cn("h-full rounded-full transition-all", BAR_FILL[tone])}
                    style={{ width: `${Math.max(item.value > 0 ? 4 : 0, Math.min(100, item.value))}%` }}
                  />
                </div>
              )}

              {item.detail && (
                <div className="text-xs text-[var(--ws-color-text-tertiary)]">{item.detail}</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
