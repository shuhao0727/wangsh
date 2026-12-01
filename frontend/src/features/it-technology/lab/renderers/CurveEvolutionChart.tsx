import React, { useMemo } from "react";
import { readCssColor } from "@/lib/cssTokens";
import type { CurveEvolutionView } from "../types";

export const CurveEvolutionChart: React.FC<{ view: CurveEvolutionView }> = ({ view }) => {
  const width = 560;
  const height = 220;
  const pad = { top: 16, right: 20, bottom: 38, left: 54 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const { maxVal, minVal, count } = useMemo(() => {
    const all: number[] = [];
    let maxLen = 1;
    for (const s of view.series) {
      maxLen = Math.max(maxLen, s.values.length);
      for (const v of s.values) {
        if (Number.isFinite(v)) all.push(v);
      }
    }
    const lo = all.length ? Math.min(0, ...all) : 0;
    const hi = all.length ? Math.max(...all) : 1;
    return {
      minVal: lo,
      maxVal: hi <= lo ? lo + 1 : hi * 1.08,
      count: maxLen,
    };
  }, [view.series]);

  const toX = (idx: number) =>
    pad.left + (count <= 1 ? plotW / 2 : (idx / (count - 1)) * plotW);
  const toY = (val: number) =>
    pad.top + (1 - (val - minVal) / Math.max(1e-6, maxVal - minVal)) * plotH;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => minVal + r * (maxVal - minVal));
  const xTickIndices = count <= 1 ? [0] : Array.from(new Set([0, Math.floor((count - 1) / 3), Math.floor(((count - 1) * 2) / 3), count - 1]));

  return (
    <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3.5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="m-0 flex items-center gap-2 text-sm font-semibold text-[var(--ws-color-text)]">
            <span>{view.title}</span>
            {view.diverged && (
              <span className="rounded bg-[var(--ws-color-error-soft)] px-2 py-0.5 text-xs font-medium text-[var(--ws-color-error)]">
                发散告警
              </span>
            )}
          </h4>
          {view.note && (
            <p className="m-0 mt-0.5 text-xs text-[var(--ws-color-error)]">{view.note}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--ws-color-text-secondary)]">
          {view.series.map((s) => {
            const stroke = readCssColor(s.colorToken || "--ws-color-primary");
            const last = s.values[s.values.length - 1];
            return (
              <span key={s.name} className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                <span
                  className="inline-block h-0.5 w-4"
                  style={{
                    backgroundColor: stroke,
                    borderTop: s.dashed ? `2px dashed ${stroke}` : undefined,
                  }}
                />
                <span className="font-sans">{s.name}</span>
                {Number.isFinite(last) && (
                  <span className="text-[var(--ws-color-text)]">({last.toFixed(2)})</span>
                )}
              </span>
            );
          })}
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="block h-auto w-full" role="img" aria-label={view.title}>
        {yTicks.map((val, idx) => {
          const y = toY(val);
          return (
            <g key={idx}>
              <line
                x1={pad.left}
                x2={pad.left + plotW}
                y1={y}
                y2={y}
                stroke="var(--ws-color-border-secondary)"
                strokeWidth="1"
              />
              <text
                x={pad.left - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="12"
                fill="var(--ws-color-text-secondary)"
                className="font-mono tabular-nums"
              >
                {val >= 100 ? val.toFixed(0) : val.toFixed(1)}
              </text>
            </g>
          );
        })}

        {xTickIndices.map((idx) => {
          const x = toX(idx);
          const lbl = view.xLabels?.[idx] ?? idx + 1;
          return (
            <text
              key={idx}
              x={x}
              y={pad.top + plotH + 16}
              textAnchor="middle"
              fontSize="12"
              fill="var(--ws-color-text-secondary)"
              className="font-mono tabular-nums"
            >
              {lbl}
            </text>
          );
        })}

        <rect
          x={pad.left}
          y={pad.top}
          width={plotW}
          height={plotH}
          fill="none"
          stroke="var(--ws-color-border-secondary)"
          strokeWidth="1"
        />

        {view.series.map((s) => {
          if (s.values.length === 0) return null;
          const color = readCssColor(s.colorToken || "--ws-color-primary");
          const d = s.values
            .map((v, idx) => `${idx === 0 ? "M" : "L"} ${toX(idx).toFixed(1)} ${toY(v).toFixed(1)}`)
            .join(" ");
          const lastIdx = s.values.length - 1;
          return (
            <g key={s.name}>
              <path
                d={d}
                fill="none"
                stroke={color}
                strokeWidth="2.4"
                strokeDasharray={s.dashed ? "6 4" : undefined}
              />
              <circle
                cx={toX(lastIdx)}
                cy={toY(s.values[lastIdx])}
                r="4"
                fill={color}
                stroke="var(--ws-color-surface)"
                strokeWidth="1.5"
              />
            </g>
          );
        })}

        <text
          x={pad.left + plotW / 2}
          y={height - 4}
          textAnchor="middle"
          fontSize="12"
          fill="var(--ws-color-text)"
        >
          {view.xLabel}
        </text>
      </svg>
    </div>
  );
};
