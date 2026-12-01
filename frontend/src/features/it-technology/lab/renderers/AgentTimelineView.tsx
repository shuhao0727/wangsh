import React from "react";
import { cn } from "@/lib/utils";
import type { AgentTimelineViewData } from "../types";

const STAGE_LABELS: Record<AgentTimelineViewData["steps"][number]["stage"], string> = {
  thought: "思考",
  action: "调用工具",
  observation: "观察结果",
  answer: "最终回复",
  guard: "安全护栏",
};

export const AgentTimelineView: React.FC<{ view: AgentTimelineViewData }> = ({ view }) => {
  return (
    <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3.5">
      <div className="mb-3">
        <h4 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">{view.title}</h4>
        {view.subtitle && (
          <p className="m-0 mt-0.5 text-xs text-[var(--ws-color-text-tertiary)]">{view.subtitle}</p>
        )}
      </div>

      {view.memorySlots && view.memorySlots.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {view.memorySlots.map((slot) => (
            <span
              key={slot.label}
              className={cn(
                "rounded border px-2 py-1 text-xs font-medium",
                slot.status === "pinned" &&
                  "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]",
                slot.status === "kept" &&
                  "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
                slot.status === "dropped" &&
                  "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)] line-through",
              )}
            >
              {slot.label}
            </span>
          ))}
        </div>
      )}

      <div className="space-y-2">
        {view.steps.map((s) => (
          <div
            key={`${s.step}-${s.title}`}
            className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs"
          >
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <span className="font-mono font-semibold tabular-nums text-[var(--ws-color-primary)]">
                #{s.step}
              </span>
              <span className="rounded bg-[var(--ws-color-surface)] px-1.5 py-0.5 font-medium text-[var(--ws-color-text)]">
                {s.role}
              </span>
              <span className="text-[var(--ws-color-text-tertiary)]">{STAGE_LABELS[s.stage]}</span>
              <span className="font-semibold text-[var(--ws-color-text)]">{s.title}</span>
            </div>
            <div className="whitespace-pre-wrap leading-relaxed text-[var(--ws-color-text-secondary)]">
              {s.content}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
