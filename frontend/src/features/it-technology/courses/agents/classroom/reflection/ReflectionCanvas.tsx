import React from "react";
import {
  simulateReflectionLoop,
  type ReflectionSimulationResult,
  type RubricItemKey,
} from "./reflectionEngine";

export function ReflectionLoopSvg({
  executedRounds,
  stoppedEarly,
}: {
  executedRounds: number;
  stoppedEarly: boolean;
}) {
  const width = 680;
  const height = 228;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full select-none"
      role="img"
      aria-label="Actor-Critic 自我反思循环流程图"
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
      <text x={24} y={32} fontSize={13} fontWeight={700} fill="var(--ws-color-text)">
        Actor-Critic 闭环精修流程（已执行 {executedRounds} 轮反思 · {stoppedEarly ? "触发达标早停 ✓" : "按指定轮次运行"}）
      </text>

      {/* Node 1: Actor */}
      <rect
        x={24}
        y={56}
        width={136}
        height={72}
        rx={10}
        fill="var(--ws-color-surface-2)"
        stroke="var(--ws-color-border)"
        strokeWidth={1.5}
      />
      <text x={92} y={84} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--ws-color-text)">
        1. Actor 生成器
      </text>
      <text x={92} y={108} textAnchor="middle" fontSize={12} fill="var(--ws-color-text-secondary)">
        产出初稿 (58分)
      </text>

      <line x1={160} y1={92} x2={192} y2={92} stroke="var(--ws-color-indigo)" strokeWidth={2} />

      {/* Node 2: Critic */}
      <rect
        x={194}
        y={56}
        width={148}
        height={72}
        rx={10}
        fill="var(--ws-color-indigo-soft)"
        stroke="var(--ws-color-indigo)"
        strokeWidth={1.6}
      />
      <text x={268} y={84} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--ws-color-indigo)">
        2. Critic 审稿人
      </text>
      <text x={268} y={108} textAnchor="middle" fontSize={12} fill="var(--ws-color-text-secondary)">
        对照 Rubric 挑刺
      </text>

      <line x1={342} y1={92} x2={374} y2={92} stroke="var(--ws-color-primary)" strokeWidth={2} />

      {/* Node 3: Revisor */}
      <rect
        x={376}
        y={56}
        width={142}
        height={72}
        rx={10}
        fill="var(--ws-color-primary-soft)"
        stroke="var(--ws-color-primary)"
        strokeWidth={1.6}
      />
      <text x={447} y={84} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--ws-color-primary)">
        3. Revisor 重写
      </text>
      <text x={447} y={108} textAnchor="middle" fontSize={12} fill="var(--ws-color-text-secondary)">
        逐条定向修补缺陷
      </text>

      <line x1={518} y1={92} x2={548} y2={92} stroke="var(--ws-color-primary)" strokeWidth={2} />

      {/* Node 4: Early Stop Gate */}
      <rect
        x={550}
        y={56}
        width={106}
        height={72}
        rx={10}
        fill={stoppedEarly ? "var(--ws-color-primary-soft)" : "var(--ws-color-surface-2)"}
        stroke={stoppedEarly ? "var(--ws-color-primary)" : "var(--ws-color-border)"}
        strokeWidth={1.6}
      />
      <text x={603} y={84} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--ws-color-text)">
        4. 门控交卷
      </text>
      <text x={603} y={108} textAnchor="middle" fontSize={12} fontWeight={600} fill="var(--ws-color-primary)">
        {stoppedEarly ? "达标早停!" : "按序输出"}
      </text>

      {/* Loopback feedback arc */}
      <path
        d="M 447 128 L 447 166 L 268 166 L 268 128"
        fill="none"
        stroke="var(--ws-color-warning)"
        strokeWidth={1.8}
        strokeDasharray="5 4"
      />
      <text x={358} y={188} textAnchor="middle" fontSize={12} fontWeight={600} fill="var(--ws-color-text)">
        未达门槛则打回 Critic 再检一轮（最多 2～3 轮收敛）
      </text>
    </svg>
  );
}

export function ReflectionScoreCurveSvg({
  sim,
  enabledRubrics,
  stopThreshold,
}: {
  sim: ReflectionSimulationResult;
  enabledRubrics: RubricItemKey[];
  stopThreshold: number;
}) {
  const width = 640;
  const height = 248;

  // 预计算完整 R0..R3 参考曲线，突出当前实际执行到了哪一轮
  const fullCurve = simulateReflectionLoop({
    taskId: sim.taskId,
    rounds: 3,
    enabledRubrics,
    stopThreshold: 101,
  }).snapshots;

  const xs = [116, 232, 348, 464];
  const minScore = 50;
  const maxScore = 100;
  const plotTop = 58;
  const plotBottom = 196;
  const toY = (s: number) =>
    Math.round(plotBottom - ((s - minScore) / (maxScore - minScore)) * (plotBottom - plotTop));

  const thresholdY = toY(Math.max(minScore, Math.min(maxScore, stopThreshold)));
  const pathAll = fullCurve.map((pt, i) => `${i === 0 ? "M" : "L"} ${xs[i]} ${toY(pt.score)}`).join(" ");
  const executedPoints = sim.snapshots;
  const pathActive = executedPoints
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${xs[i]} ${toY(pt.score)}`)
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full select-none"
      role="img"
      aria-label="自我反思轮次提分曲线与边际递减示意图"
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
      <text x={24} y={30} fontSize={13} fontWeight={700} fill="var(--ws-color-text)">
        反思提分曲线（初稿 {sim.initialScore} 分 → 当前 {sim.finalScore} 分 · 总消耗 {sim.totalTokenCost} Tokens）
      </text>

      {/* Grid lines */}
      {[60, 75, 90].map((val) => {
        const gy = toY(val);
        return (
          <g key={val}>
            <line
              x1={76}
              y1={gy}
              x2={494}
              y2={gy}
              stroke="var(--ws-color-border-secondary)"
              strokeDasharray="3 3"
            />
            <text x={66} y={gy + 4} textAnchor="end" fontSize={12} fill="var(--ws-color-text-tertiary)">
              {val}
            </text>
          </g>
        );
      })}

      {/* Early stop threshold line in dedicated right lane */}
      <line
        x1={76}
        y1={thresholdY}
        x2={494}
        y2={thresholdY}
        stroke="var(--ws-color-indigo)"
        strokeWidth={1.6}
        strokeDasharray="6 4"
      />
      <text
        x={504}
        y={thresholdY + 4}
        fontSize={12}
        fontWeight={700}
        fill="var(--ws-color-indigo)"
      >
        门槛 {stopThreshold} 分
      </text>

      {/* Full muted reference curve */}
      <path d={pathAll} fill="none" stroke="var(--ws-color-border)" strokeWidth={2.5} strokeDasharray="4 4" />

      {/* Active executed path */}
      {executedPoints.length > 1 && (
        <path d={pathActive} fill="none" stroke="var(--ws-color-primary)" strokeWidth={3.2} />
      )}

      {/* Points and well-separated labels */}
      {fullCurve.map((pt, i) => {
        const cx = xs[i];
        const cy = toY(pt.score);
        const active = i <= sim.executedRounds;
        // Alternate cleanly so R0 stays above, R1 below-dot clear of diagonal, R2 above threshold, R3 below
        const labelY = pt.round === 0 || pt.round === 2 ? cy - 16 : cy + 24;
        return (
          <g key={pt.round}>
            <circle
              cx={cx}
              cy={cy}
              r={6}
              fill={active ? "var(--ws-color-primary)" : "var(--ws-color-surface-2)"}
              stroke={active ? "var(--ws-color-surface)" : "var(--ws-color-border)"}
              strokeWidth={2}
            />
            <text
              x={cx}
              y={labelY}
              textAnchor="middle"
              fontSize={12}
              fontWeight={700}
              fill={active ? "var(--ws-color-primary)" : "var(--ws-color-text-tertiary)"}
              paintOrder="stroke"
              stroke="var(--ws-color-surface)"
              strokeWidth={4}
            >
              R{pt.round}:{pt.score}分
            </text>
            <text
              x={cx}
              y={224}
              textAnchor="middle"
              fontSize={12}
              fontWeight={600}
              fill="var(--ws-color-text-secondary)"
            >
              {pt.round === 0 ? "初稿" : `第${pt.round}轮`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
