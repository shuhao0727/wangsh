import React from "react";
import type { PlanningSimulationResult } from "./reactPlanningEngine";

export function PlanningBranchFlowSvg({ sim }: { sim: PlanningSimulationResult }) {
  const width = 700;
  const height = 270;
  const isReact = sim.mode === "react_dynamic";
  const weatherLabel =
    sim.weather === "sunny"
      ? "晴朗微风"
      : sim.weather === "rainstorm"
        ? "突发暴雨"
        : "38°C 高温";

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full select-none"
      role="img"
      aria-label="静态硬编码路径与 ReAct 动态重规划分支流程图"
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
        规划决策流水线（模式：{isReact ? "ReAct 边想边查" : "静态一次剧本"} · 实耗 {sim.stepsUsed} 步 / 上限 {sim.maxSteps}）
      </text>

      {/* Step 1 Node */}
      <rect
        x={24}
        y={58}
        width={138}
        height={66}
        rx={10}
        fill="var(--ws-color-primary-soft)"
        stroke="var(--ws-color-primary)"
        strokeWidth={1.6}
      />
      <text x={93} y={84} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--ws-color-primary)">
        1. 任务起点
      </text>
      <text x={93} y={106} textAnchor="middle" fontSize={12} fill="var(--ws-color-text-secondary)">
        周六校活动安排
      </text>

      {/* Branch A: Static line or ReAct weather probe */}
      <line
        x1={162}
        y1={91}
        x2={196}
        y2={91}
        stroke={isReact ? "var(--ws-color-indigo)" : "var(--ws-color-error)"}
        strokeWidth={2}
      />

      <rect
        x={198}
        y={54}
        width={154}
        height={74}
        rx={10}
        fill={isReact ? "var(--ws-color-indigo-soft)" : "var(--ws-color-surface-2)"}
        stroke={isReact ? "var(--ws-color-indigo)" : "var(--ws-color-border)"}
        strokeWidth={1.6}
      />
      <text x={275} y={78} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--ws-color-text)">
        {isReact ? "2. 查天气工具" : "跳过天气观测"}
      </text>
      <text
        x={275}
        y={98}
        textAnchor="middle"
        fontSize={12}
        fontWeight={600}
        fill={sim.weather === "sunny" ? "var(--ws-color-primary)" : "var(--ws-color-text)"}
      >
        {isReact ? `观测：${weatherLabel}` : "盲猜照常户外"}
      </text>
      <text x={275} y={116} textAnchor="middle" fontSize={12} fill="var(--ws-color-text-tertiary)">
        {sim.guardTriggered && sim.maxSteps === 1 ? "MAX_STEPS=1 停机" : isReact ? "触发条件判断" : "直奔露天操场"}
      </text>

      {/* Branch to Gym check or Outdoor */}
      <line
        x1={352}
        y1={91}
        x2={388}
        y2={91}
        stroke={sim.planSafe ? "var(--ws-color-primary)" : "var(--ws-color-error)"}
        strokeWidth={2}
      />

      <rect
        x={390}
        y={54}
        width={142}
        height={74}
        rx={10}
        fill={sim.weather === "sunny" || !isReact ? "var(--ws-color-surface-2)" : "var(--ws-color-primary-soft)"}
        stroke={sim.weather === "sunny" || !isReact ? "var(--ws-color-border)" : "var(--ws-color-primary)"}
        strokeWidth={1.5}
      />
      <text x={461} y={78} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--ws-color-text)">
        {!isReact
          ? "3. 原路硬上"
          : sim.weather === "sunny"
            ? "3. 确认露天"
            : "3. 改查室内"}
      </text>
      <text x={461} y={100} textAnchor="middle" fontSize={12} fill="var(--ws-color-text-secondary)">
        {!isReact
          ? "露天草坪（无备选）"
          : sim.weather === "sunny"
            ? "草坪正常"
            : sim.indoorGymOpen
              ? "体育馆可用 ✓"
              : "体育馆已占 -> B203"}
      </text>

      {/* Final Node */}
      <line
        x1={532}
        y1={91}
        x2={560}
        y2={91}
        stroke={sim.planSafe ? "var(--ws-color-primary)" : "var(--ws-color-error)"}
        strokeWidth={2}
      />
      <rect
        x={562}
        y={54}
        width={114}
        height={74}
        rx={10}
        fill={sim.planSafe ? "var(--ws-color-primary-soft)" : "var(--ws-color-error-soft)"}
        stroke={sim.planSafe ? "var(--ws-color-primary)" : "var(--ws-color-error)"}
        strokeWidth={1.8}
      />
      <text
        x={619}
        y={82}
        textAnchor="middle"
        fontSize={12}
        fontWeight={700}
        fill={sim.planSafe ? "var(--ws-color-primary)" : "var(--ws-color-error)"}
      >
        {sim.planSafe ? "安全落地 ✓" : sim.guardTriggered ? "护栏止损!" : "行程翻车 ✕"}
      </text>
      <text x={619} y={106} textAnchor="middle" fontSize={12} fill="var(--ws-color-text-secondary)">
        {sim.guardTriggered
          ? sim.finalVenue.includes("MAX_STEPS=1")
            ? "预算不足未定"
            : sim.finalVenue.includes("体育馆满员")
              ? "预算耗尽未定"
              : sim.finalVenue.includes("接口") || sim.finalVenue.includes("人工")
                ? "接口熔断止损"
                : "步数护栏截断"
          : sim.finalVenue.includes("体育馆")
            ? "校体育馆主馆"
            : sim.finalVenue.includes("B203")
              ? "B203 汇报厅"
              : sim.finalVenue.includes("露天")
                ? "露天草坪操场"
                : sim.finalVenue.slice(0, 7)}
      </text>

      {/* Bottom ReAct Loop Summary Strip */}
      <rect
        x={24}
        y={152}
        width={width - 48}
        height={92}
        rx={12}
        fill="var(--ws-color-surface-2)"
        stroke="var(--ws-color-border-secondary)"
      />
      <text x={42} y={180} fontSize={13} fontWeight={700} fill="var(--ws-color-text)">
        最终定案地点：{sim.finalVenue}
      </text>
      <text x={42} y={204} fontSize={12} fill="var(--ws-color-text-secondary)">
        {sim.verdictTitle}
      </text>
      <text x={42} y={228} fontSize={12} fill="var(--ws-color-text-tertiary)">
        闭环关键：Thought（判断差距）→ Action（真实调用天气/场地工具）→ Observation（按返回事实改道）
      </text>
    </svg>
  );
}

export function StepBudgetBarSvg({
  stepsUsed,
  maxSteps,
  guardTriggered,
}: {
  stepsUsed: number;
  maxSteps: number;
  guardTriggered: boolean;
}) {
  const width = 640;
  const height = 196;
  const slotCount = 6;
  const startX = 28;
  const slotW = 88;
  const gap = 12;
  const guardX = startX + maxSteps * (slotW + gap) - gap / 2;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full select-none"
      role="img"
      aria-label="MAX_STEPS 步数预算与熔断护栏刻度图"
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
        步数保险丝刻度条（已用 {stepsUsed} 步 · 允许上限 MAX_STEPS = {maxSteps}）
      </text>

      {/* Top clear lane dedicated to MAX_STEPS dashed threshold label */}
      <text
        x={Math.min(width - 96, Math.max(115, guardX))}
        y={58}
        textAnchor="middle"
        fontSize={12}
        fontWeight={700}
        fill="var(--ws-color-error)"
      >
        护栏上限 MAX_STEPS={maxSteps}
      </text>

      <line
        x1={guardX}
        y1={66}
        x2={guardX}
        y2={156}
        stroke="var(--ws-color-error)"
        strokeWidth={2}
        strokeDasharray="5 4"
      />

      {Array.from({ length: slotCount }, (_, idx) => {
        const sNo = idx + 1;
        const x = startX + idx * (slotW + gap);
        const y = 78;
        const executed = sNo <= stepsUsed;
        const withinBudget = sNo <= maxSteps;
        const isStopBoundary = guardTriggered && sNo === maxSteps;

        const fill = isStopBoundary
          ? "var(--ws-color-error-soft)"
          : executed
            ? "var(--ws-color-primary-soft)"
            : withinBudget
              ? "var(--ws-color-surface-2)"
              : "var(--ws-color-bg)";
        const stroke = isStopBoundary
          ? "var(--ws-color-error)"
          : executed
            ? "var(--ws-color-primary)"
            : "var(--ws-color-border-secondary)";

        return (
          <g key={sNo}>
            <rect x={x} y={y} width={slotW} height={66} rx={10} fill={fill} stroke={stroke} strokeWidth={1.6} />
            <text x={x + slotW / 2} y={y + 26} textAnchor="middle" fontSize={13} fontWeight={700} fill="var(--ws-color-text)">
              Step {sNo}
            </text>
            <text
              x={x + slotW / 2}
              y={y + 48}
              textAnchor="middle"
              fontSize={12}
              fontWeight={600}
              fill={
                isStopBoundary
                  ? "var(--ws-color-error)"
                  : executed
                    ? "var(--ws-color-primary)"
                    : withinBudget
                      ? "var(--ws-color-text-tertiary)"
                      : "var(--ws-color-error)"
              }
            >
              {isStopBoundary ? "护栏停机" : executed ? "已执行" : withinBudget ? "待命" : "禁用区"}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
