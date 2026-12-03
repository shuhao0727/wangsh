import React, { useEffect, useState } from "react";
import { ArrowRight, GitCompareArrows } from "lucide-react";
import { cn } from "@/lib/utils";

export interface LabCompareMetric {
  label: string;
  value: number;
  unit?: string;
  decimals?: number;
  /** true = 越高越好，false = 越低越好，undefined = 中性指标 */
  higherBetter?: boolean;
}

export interface LabCompareItem {
  id: string;
  label: string;
  metrics: LabCompareMetric[];
}

interface LabLogCompareStripProps {
  items: LabCompareItem[];
  title?: string;
  emptyHint?: string;
  className?: string;
}

function formatMetric(value: number, decimals = 1, unit = ""): string {
  const fixed = Number.isFinite(value) ? value.toFixed(decimals) : "0";
  return `${fixed}${unit}`;
}

/**
 * 控制变量双实验差值对照条：
 * 让各课 Step 4 实验台账从「静态流水表」升级为「任意两组实验 Δ 指标直觉对照」。
 */
export const LabLogCompareStrip: React.FC<LabLogCompareStripProps> = ({
  items,
  title = "控制变量对照（选任意两组实验看 Δ 变化）",
  emptyHint = "改变 1 个关键参数并再记录 1 组实验，即可自动计算两组实验的指标变化量（Δ）。",
  className,
}) => {
  const [leftId, setLeftId] = useState<string>("");
  const [rightId, setRightId] = useState<string>("");

  useEffect(() => {
    if (items.length < 2) {
      setLeftId(items[0]?.id ?? "");
      setRightId("");
      return;
    }
    setLeftId((prev) =>
      items.some((item) => item.id === prev) ? prev : items[1].id,
    );
    setRightId((prev) =>
      items.some((item) => item.id === prev) ? prev : items[0].id,
    );
  }, [items]);

  if (items.length < 2) {
    return (
      <div
        className={cn(
          "flex items-center gap-2 rounded-lg border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3.5 py-2.5 text-xs text-[var(--ws-color-text-secondary)]",
          className,
        )}
      >
        <GitCompareArrows className="h-3.5 w-3.5 shrink-0 text-[var(--ws-color-primary)]" />
        <span>
          当前已记录 <strong className="font-mono text-[var(--ws-color-text)]">{items.length}</strong> 组实验：
          {emptyHint}
        </span>
      </div>
    );
  }

  const left = items.find((i) => i.id === leftId) ?? items[1];
  const right = items.find((i) => i.id === rightId) ?? items[0];

  return (
    <div
      className={cn(
        "space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3.5 text-xs",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ws-color-text)]">
          <GitCompareArrows className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
          <span>{title}</span>
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="基准实验 A"
            value={left.id}
            onChange={(e) => setLeftId(e.target.value)}
            className="h-7 max-w-64 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs text-[var(--ws-color-text)]"
          >
            {items.map((item, idx) => (
              <option key={item.id} value={item.id}>
                #{items.length - idx} {item.label}
              </option>
            ))}
          </select>
          <ArrowRight className="h-3.5 w-3.5 text-[var(--ws-color-text-tertiary)]" />
          <select
            aria-label="对比实验 B"
            value={right.id}
            onChange={(e) => setRightId(e.target.value)}
            className="h-7 max-w-64 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs text-[var(--ws-color-text)]"
          >
            {items.map((item, idx) => (
              <option key={item.id} value={item.id}>
                #{items.length - idx} {item.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {left.metrics.map((lm, idx) => {
          const rm = right.metrics[idx];
          if (!rm) return null;
          const decimals = lm.decimals ?? 1;
          const unit = lm.unit ?? "";
          const delta = rm.value - lm.value;
          const absDelta = Math.abs(delta);
          const eps = decimals === 0 ? 0.5 : Math.pow(10, -decimals) / 2;
          const unchanged = absDelta < eps;
          const improved =
            !unchanged &&
            lm.higherBetter !== undefined &&
            (lm.higherBetter ? delta > 0 : delta < 0);
          const worsened =
            !unchanged &&
            lm.higherBetter !== undefined &&
            (lm.higherBetter ? delta < 0 : delta > 0);
          const sign = delta > 0 ? "+" : "";

          return (
            <div
              key={lm.label}
              className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3 py-2"
            >
              <div className="text-xs text-[var(--ws-color-text-secondary)]">{lm.label}</div>
              <div className="mt-1 flex items-baseline justify-between gap-2 font-mono tabular-nums">
                <span className="text-xs text-[var(--ws-color-text-tertiary)]">
                  {formatMetric(lm.value, decimals, unit)} →{" "}
                  <strong className="text-sm text-[var(--ws-color-text)]">
                    {formatMetric(rm.value, decimals, unit)}
                  </strong>
                </span>
                <span
                  className={cn(
                    "rounded px-1.5 py-0.5 text-xs font-semibold",
                    unchanged
                      ? "bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-tertiary)]"
                      : improved
                        ? "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                        : worsened
                          ? "bg-red-50 text-red-700"
                          : "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]",
                  )}
                >
                  {unchanged ? "Δ 0" : `Δ ${sign}${formatMetric(delta, decimals, unit)}`}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
