import React from "react";
import { cn } from "@/lib/utils";
import type { MazeGridViewData } from "../types";

const ARROWS: Record<string, string> = {
  up: "↑",
  down: "↓",
  left: "←",
  right: "→",
};

export const MazeGridView: React.FC<{ view: MazeGridViewData }> = ({ view }) => {
  return (
    <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3.5">
      <div className="mb-3">
        <h4 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">{view.title}</h4>
        {view.subtitle && (
          <p className="m-0 mt-0.5 text-xs text-[var(--ws-color-text-tertiary)]">{view.subtitle}</p>
        )}
      </div>
      <div
        className="grid gap-1.5"
        style={{ gridTemplateColumns: `repeat(${Math.max(1, view.cols)}, minmax(0, 1fr))` }}
      >
        {view.cells.map((cell) => {
          const badge =
            cell.cellType === "start"
              ? "起点"
              : cell.cellType === "goal"
                ? "宝藏"
                : cell.cellType === "trap"
                  ? "陷阱"
                  : cell.cellType === "wall"
                    ? "墙"
                    : cell.arrow
                      ? ARROWS[cell.arrow]
                      : "";
          return (
            <div
              key={`${cell.r}-${cell.c}`}
              className={cn(
                "flex min-h-14 flex-col items-center justify-center rounded border px-1 py-1.5 text-xs font-medium",
                cell.cellType === "wall" &&
                  "border-[var(--ws-color-border-strong)] bg-[var(--ws-color-text-tertiary)] text-[var(--ws-color-surface)]",
                cell.cellType === "goal" &&
                  "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]",
                cell.cellType === "trap" &&
                  "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]",
                cell.cellType === "start" &&
                  "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]",
                cell.cellType === "empty" &&
                  (cell.onPath
                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text)]"),
              )}
            >
              <span className="text-sm font-semibold">{badge}</span>
              {typeof cell.value === "number" && cell.cellType !== "wall" && (
                <span className="font-mono text-xs tabular-nums opacity-80">{cell.value.toFixed(1)}</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
