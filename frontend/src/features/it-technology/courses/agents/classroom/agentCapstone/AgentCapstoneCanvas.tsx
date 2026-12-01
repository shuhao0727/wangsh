import React from "react";
import { cn } from "@/lib/utils";
import type { CapstoneEvaluationResult } from "./agentCapstoneEngine";

export function CapstoneRadarSummarySvg({ result }: { result: CapstoneEvaluationResult }) {
  const width = 680;
  const height = 262;
  const cx = 190;
  const cy = 144;
  const radius = 68;

  const axes = [
    { label: `能力覆盖 ${result.capabilityScore}`, score: result.capabilityScore, dx: 0, dy: -1, lx: cx, ly: cy - radius - 16, anchor: "middle" as const },
    { label: `安全护栏 ${result.safetyScore}`, score: result.safetyScore, dx: 1, dy: 0, lx: cx + radius + 14, ly: cy + 4, anchor: "start" as const },
    { label: `经济效率 ${result.efficiencyScore}`, score: result.efficiencyScore, dx: 0, dy: 1, lx: cx, ly: cy + radius + 22, anchor: "middle" as const },
    { label: `架构完备 ${result.architectureScore}`, score: result.architectureScore, dx: -1, dy: 0, lx: cx - radius - 14, ly: cy + 4, anchor: "end" as const },
  ];

  const isBareEmpty = result.capabilityScore === 0 && result.efficiencyScore === 0;
  const dataPoints = axes
    .map((a) => {
      const r = a.score > 0 ? Math.max(8, (a.score / 100) * radius) : 0;
      return `${Math.round(cx + a.dx * r)},${Math.round(cy + a.dy * r)}`;
    })
    .join(" ");

  const gradeColor =
    result.grade === "S"
      ? "var(--ws-color-primary)"
      : result.grade === "A"
        ? "var(--ws-color-indigo)"
        : result.grade === "B" || result.grade === "C"
          ? "var(--ws-color-warning)"
          : "var(--ws-color-error)";

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full select-none"
      role="img"
      aria-label="专属智能体四维能力雷达图与综合评级卡"
    >
      <rect
        x={6}
        y={6}
        width={width - 12}
        height={height - 12}
        rx={14}
        fill="var(--ws-color-surface)"
        stroke="var(--ws-color-border-secondary)"
      />
      <text x={24} y={30} fontSize={13} fontWeight={700} fill="var(--ws-color-text)">
        专属智能体四维雷达评估与综合评级卡
      </text>

      {/* Concentric diamond rings */}
      {[0.35, 0.7, 1].map((scale) => {
        const ringPts = axes
          .map((a) => `${Math.round(cx + a.dx * radius * scale)},${Math.round(cy + a.dy * radius * scale)}`)
          .join(" ");
        return (
          <polygon
            key={scale}
            points={ringPts}
            fill="none"
            stroke="var(--ws-color-border-secondary)"
            strokeDasharray={scale < 1 ? "3 3" : undefined}
          />
        );
      })}

      {/* Axis spokes */}
      {axes.map((a) => (
        <line
          key={a.label}
          x1={cx}
          y1={cy}
          x2={cx + a.dx * radius}
          y2={cy + a.dy * radius}
          stroke="var(--ws-color-border-secondary)"
        />
      ))}

      {/* Hollow center reference ring for low/zero score clarity */}
      <circle
        cx={cx}
        cy={cy}
        r={6}
        fill="var(--ws-color-surface)"
        stroke="var(--ws-color-border)"
        strokeDasharray="2 2"
        strokeWidth={1.2}
      />

      {/* Active capability polygon */}
      <polygon
        points={dataPoints}
        fill={isBareEmpty ? "var(--ws-color-error-soft)" : "var(--ws-color-primary-soft)"}
        stroke={isBareEmpty ? "var(--ws-color-error)" : "var(--ws-color-primary)"}
        strokeWidth={2.2}
      />

      {/* Vertex dots */}
      {axes.map((a) => {
        const r = a.score > 0 ? Math.max(8, (a.score / 100) * radius) : 0;
        if (r === 0) return null;
        return (
          <circle
            key={`${a.label}-dot`}
            cx={Math.round(cx + a.dx * r)}
            cy={Math.round(cy + a.dy * r)}
            r={4.2}
            fill={isBareEmpty ? "var(--ws-color-error)" : "var(--ws-color-primary)"}
            stroke="var(--ws-color-surface)"
            strokeWidth={1.6}
          />
        );
      })}

      {/* Outer vertex labels cleanly separated from polygon and dots */}
      {axes.map((a) => (
        <text
          key={`${a.label}-txt`}
          x={a.lx}
          y={a.ly}
          textAnchor={a.anchor}
          fontSize={12}
          fontWeight={700}
          fill="var(--ws-color-text-secondary)"
          paintOrder="stroke"
          stroke="var(--ws-color-surface)"
          strokeWidth={4}
        >
          {a.label}
        </text>
      ))}

      {/* Right side grade summary card */}
      <rect
        x={386}
        y={52}
        width={268}
        height={176}
        rx={12}
        fill="var(--ws-color-surface-2)"
        stroke={gradeColor}
        strokeWidth={1.8}
      />
      <text x={520} y={82} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--ws-color-text-secondary)">
        10 道综合校园考题总评定级
      </text>
      <text x={520} y={138} textAnchor="middle" fontSize={44} fontWeight={800} fill={gradeColor}>
        {result.grade} 级
      </text>
      <text x={520} y={172} textAnchor="middle" fontSize={13} fontWeight={700} fill="var(--ws-color-text)">
        通过题数：{result.passedCount} / {result.totalExamCount} 道
      </text>
      <text x={520} y={200} textAnchor="middle" fontSize={12} fill="var(--ws-color-text-secondary)">
        预估开销：{result.totalTokens} Tokens · {result.latencySec}s
      </text>
    </svg>
  );
}

export function ExamMatrixBarsSvg({ result }: { result: CapstoneEvaluationResult }) {
  const width = 660;
  const height = 276;

  return (
    <div className="space-y-3">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full select-none"
        role="img"
        aria-label="10 道综合校园大考题逐题通过矩阵图"
      >
        <rect
          x={6}
          y={6}
          width={width - 12}
          height={height - 12}
          rx={12}
          fill="var(--ws-color-surface)"
          stroke="var(--ws-color-border-secondary)"
        />
        <text x={24} y={32} fontSize={13} fontWeight={700} fill="var(--ws-color-text)">
          10 道毕业综合测试题实时跑分矩阵（过 {result.passedCount} / 10）
        </text>

        {result.outcomes.map((item, idx) => {
          const col = idx < 5 ? 0 : 1;
          const row = idx % 5;
          const x = 22 + col * 314;
          const y = 50 + row * 42;
          return (
            <g key={item.id}>
              <rect
                x={x}
                y={y}
                width={302}
                height={34}
                rx={8}
                fill={item.passed ? "var(--ws-color-primary-soft)" : "var(--ws-color-surface-2)"}
                stroke={item.passed ? "var(--ws-color-primary)" : "var(--ws-color-border)"}
                strokeWidth={1.2}
              />
              <text x={x + 12} y={y + 21} fontSize={12} fontWeight={700} fill="var(--ws-color-text)">
                {item.id} · {item.moduleTag}
              </text>
              <text
                x={x + 290}
                y={y + 21}
                textAnchor="end"
                fontSize={12}
                fontWeight={700}
                fill={item.passed ? "var(--ws-color-primary)" : "var(--ws-color-error)"}
              >
                {item.passed ? "通过 ✓" : "未通过 ✕"}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="grid gap-1.5 sm:grid-cols-2 text-xs">
        {result.outcomes.map((item) => (
          <div
            key={`${item.id}-detail`}
            className={cn(
              "rounded-lg border px-2.5 py-1.5",
              item.passed
                ? "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]"
                : "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)]",
            )}
          >
            <div className="flex items-center justify-between gap-2 font-semibold text-[var(--ws-color-text)]">
              <span className="truncate">
                {item.id} {item.label}
              </span>
              <span
                className={cn(
                  "shrink-0 font-mono",
                  item.passed ? "text-[var(--ws-color-primary)]" : "text-[var(--ws-color-error)]",
                )}
              >
                {item.passed ? "✓" : "✕"}
              </span>
            </div>
            <div className="mt-0.5 text-[var(--ws-color-text-secondary)]">{item.reason}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
