/**
 * 新建任务分析向导 — 顶部 4 步进度轨
 */
import React from "react";
import { Check } from "lucide-react";
import { FOCUS_RING_CLASS, STEP_ITEMS } from "./types";

interface WizardStepRailProps {
  currentStep: number;
  onJumpToDoneStep: (step: number) => void;
}

export const WizardStepRail: React.FC<WizardStepRailProps> = ({
  currentStep,
  onJumpToDoneStep,
}) => {
  return (
    <nav
      aria-label="创建步骤"
      className="border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] px-5 py-4 sm:px-7"
    >
      <ol className="flex items-center">
        {STEP_ITEMS.map(({ step: s, label }, idx) => {
          const done = s < currentStep;
          const active = s === currentStep;
          return (
            <React.Fragment key={label}>
              {idx > 0 && (
                <li
                  aria-hidden="true"
                  className={`mx-2 h-px flex-1 transition-colors sm:mx-3 ${
                    s <= currentStep ? "bg-primary" : "bg-[var(--ws-color-border)]"
                  }`}
                />
              )}
              <li className="shrink-0">
                <button
                  type="button"
                  disabled={!done && !active}
                  onClick={() => {
                    if (done) onJumpToDoneStep(s);
                  }}
                  aria-current={active ? "step" : undefined}
                  className={`group inline-flex items-center gap-2 rounded-sm border px-2.5 py-1.5 text-sm transition-colors ${FOCUS_RING_CLASS} ${
                    active
                      ? "border-[var(--ws-color-border)] bg-surface font-medium text-primary"
                      : done
                        ? "cursor-pointer border-transparent bg-transparent font-medium text-text-base hover:bg-[var(--ws-color-hover-bg)] hover:text-primary"
                        : "cursor-default border-transparent bg-transparent font-normal text-text-tertiary"
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-medium tabular-nums transition-colors ${
                      active
                        ? "bg-primary text-primary-foreground"
                        : done
                          ? "bg-primary-soft text-primary"
                          : "border border-[var(--ws-color-border)] bg-surface text-text-tertiary"
                    }`}
                  >
                    {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : s}
                  </span>
                  <span className="whitespace-nowrap">{label}</span>
                </button>
              </li>
            </React.Fragment>
          );
        })}
      </ol>
    </nav>
  );
};
