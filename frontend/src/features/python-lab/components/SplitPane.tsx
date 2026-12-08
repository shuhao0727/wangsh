import type React from "react";
import { useCallback, useEffect, useRef } from "react";

export interface SplitPaneProps {
  direction: "horizontal" | "vertical";
  ratio: number;
  defaultRatio: number;
  minRatio?: number;
  maxRatio?: number;
  onRatioChange: (nextRatio: number) => void;
  first: React.ReactNode;
  second: React.ReactNode;
  ariaLabel?: string;
}

export const SplitPane: React.FC<SplitPaneProps> = ({
  direction,
  ratio,
  defaultRatio,
  minRatio = 25,
  maxRatio = 75,
  onRatioChange,
  first,
  second,
  ariaLabel = "调整分栏比例",
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const clampRatio = useCallback(
    (value: number) => Math.min(maxRatio, Math.max(minRatio, Math.round(value * 10) / 10)),
    [maxRatio, minRatio],
  );

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!draggingRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      if (direction === "horizontal") {
        if (rect.width <= 0) return;
        const pct = ((e.clientX - rect.left) / rect.width) * 100;
        onRatioChange(clampRatio(pct));
      } else {
        if (rect.height <= 0) return;
        const pct = ((e.clientY - rect.top) / rect.height) * 100;
        onRatioChange(clampRatio(pct));
      }
    };

    const onPointerUp = () => {
      draggingRef.current = false;
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [clampRatio, direction, onRatioChange]);

  const isHorizontal = direction === "horizontal";

  return (
    <div
      ref={containerRef}
      className={`flex h-full min-h-0 w-full min-w-0 ${isHorizontal ? "flex-row" : "flex-col"}`}
    >
      <div
        className="flex min-h-0 min-w-0 shrink-0 flex-col overflow-hidden"
        style={{ flexBasis: `${ratio}%` }}
      >
        {first}
      </div>

      <div
        role="separator"
        tabIndex={0}
        aria-label={ariaLabel}
        aria-orientation={isHorizontal ? "vertical" : "horizontal"}
        aria-valuemin={minRatio}
        aria-valuemax={maxRatio}
        aria-valuenow={Math.round(ratio)}
        title="拖拽调整大小（双击恢复默认比例）"
        onPointerDown={(e) => {
          e.preventDefault();
          draggingRef.current = true;
        }}
        onDoubleClick={() => onRatioChange(defaultRatio)}
        onKeyDown={(e) => {
          const decKey = isHorizontal ? "ArrowLeft" : "ArrowUp";
          const incKey = isHorizontal ? "ArrowRight" : "ArrowDown";
          if (e.key === decKey) {
            e.preventDefault();
            onRatioChange(clampRatio(ratio - 2));
          } else if (e.key === incKey) {
            e.preventDefault();
            onRatioChange(clampRatio(ratio + 2));
          }
        }}
        className={`group relative z-10 flex shrink-0 items-center justify-center bg-[var(--ws-color-border-secondary)] transition-colors hover:bg-[var(--ws-color-primary-light)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-primary)] ${
          isHorizontal ? "w-1.5 cursor-col-resize" : "h-1.5 cursor-row-resize"
        }`}
      >
        <span
          className={`rounded-full bg-[var(--ws-color-border-strong)] group-hover:bg-[var(--ws-color-primary)] ${
            isHorizontal ? "h-8 w-0.5" : "h-0.5 w-8"
          }`}
          aria-hidden="true"
        />
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {second}
      </div>
    </div>
  );
};
