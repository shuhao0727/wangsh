import React from "react";
import type { MultiAgentSimulationResult } from "./multiAgentEngine";

export function MultiAgentSwimlaneSvg({ sim }: { sim: MultiAgentSimulationResult }) {
  const width = 700;
  const height = 278;

  const roleY: Record<string, number> = {
    researcher: 62,
    planner: 132,
    reviewer: 202,
  };

  const isEmptyTeam = sim.mode !== "solo" && sim.activeRoles.length === 0;
  const contractActive = sim.mode !== "solo" && !isEmptyTeam && sim.enableHandoffContract;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full select-none"
      role="img"
      aria-label="多智能体角色泳道接力协作与 JSON 契约交接图"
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
        角色协作泳道图（{sim.mode === "solo" ? "单人硬扛" : sim.mode === "pipeline_3" ? "三人顺序流水线" : "正反辩论复核"} · 综合 {sim.overallScore} 分）
      </text>
      <text
        x={width - 24}
        y={32}
        textAnchor="end"
        fontSize={12}
        fontWeight={700}
        fill={
          isEmptyTeam
            ? "var(--ws-color-error)"
            : contractActive
              ? "var(--ws-color-primary)"
              : "var(--ws-color-text-secondary)"
        }
      >
        {sim.mode === "solo"
          ? "单节点瓶颈"
          : isEmptyTeam
            ? "请至少勾选 1 位角色"
            : sim.enableHandoffContract
              ? "JSON 交接契约：开启 ✓"
              : "散文传递：易失真 ✕"}
      </text>

      {[
        { key: "researcher", name: "资料员" },
        { key: "planner", name: "策划师" },
        { key: "reviewer", name: "审核官" },
      ].map((lane) => {
        const y = roleY[lane.key];
        const step = sim.steps.find((s) => s.roleKey === lane.key);
        const active = Boolean(step);
        const isSoloBlock = sim.mode === "solo" && lane.key !== "planner";

        return (
          <g key={lane.key}>
            <rect
              x={22}
              y={y}
              width={width - 44}
              height={54}
              rx={10}
              fill={
                active
                  ? step?.handoffValid
                    ? "var(--ws-color-primary-soft)"
                    : "var(--ws-color-warning-soft)"
                  : "var(--ws-color-surface-2)"
              }
              stroke={
                active
                  ? step?.handoffValid
                    ? "var(--ws-color-primary)"
                    : "var(--ws-color-warning)"
                  : "var(--ws-color-border-secondary)"
              }
              strokeWidth={active ? 1.6 : 1}
              opacity={isSoloBlock ? 0.55 : 1}
            />
            <text
              x={38}
              y={y + 24}
              fontSize={12}
              fontWeight={700}
              fill={active ? "var(--ws-color-text)" : "var(--ws-color-text-secondary)"}
            >
              {lane.name}
            </text>
            <text
              x={38}
              y={y + 42}
              fontSize={12}
              fill="var(--ws-color-text-secondary)"
            >
              {active
                ? `${step!.outputSummary.slice(0, 38)}${step!.outputSummary.length > 38 ? "…" : ""}`
                : isSoloBlock
                  ? "未拆分独立角色（由单模型兼任，易漏要点）"
                  : isEmptyTeam
                    ? "尚未指派成员，请至少勾选 1 位角色"
                    : "未启用该工位成员"}
            </text>
            {active && (
              <text
                x={width - 36}
                y={y + 24}
                textAnchor="end"
                fontSize={12}
                fontWeight={700}
                fill="var(--ws-color-indigo)"
              >
                {step!.tokensUsed}t / {step!.elapsedSec}s
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function TeamCostQualitySvg({
  currentScore,
  currentTokens,
  mode,
}: {
  currentScore: number;
  currentTokens: number;
  mode: MultiAgentSimulationResult["mode"];
}) {
  const width = 640;
  const height = 224;
  const rows = [
    {
      label: "单智能体全包（省但易漏）",
      score: 64,
      tokens: 140,
      fill: "var(--ws-color-warning)",
    },
    {
      label: "三人标准流水线（推荐平衡）",
      score: 94,
      tokens: 310,
      fill: "var(--ws-color-primary)",
    },
    {
      label: `当前方案（${mode === "solo" ? "单人" : mode === "pipeline_3" ? "三人流水线" : "正反辩论"}）`,
      score: currentScore,
      tokens: currentTokens,
      fill: currentScore >= 90 ? "var(--ws-color-primary)" : "var(--ws-color-indigo)",
    },
  ];
  const barMax = 250;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full select-none"
      role="img"
      aria-label="协作架构方案质量评分与算力 Token 消耗对比"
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
        方案质量评分 vs Token 成本权衡表
      </text>

      {rows.map((row, idx) => {
        const y = 58 + idx * 54;
        const barW = Math.max(18, Math.round((row.score / 100) * barMax));
        return (
          <g key={row.label}>
            <text x={24} y={y + 12} fontSize={12} fontWeight={600} fill="var(--ws-color-text-secondary)">
              {row.label}
            </text>
            <rect x={24} y={y + 20} width={barMax} height={16} rx={8} fill="var(--ws-color-surface-2)" />
            <rect x={24} y={y + 20} width={barW} height={16} rx={8} fill={row.fill} />
            <text x={286} y={y + 33} fontSize={12} fontWeight={700} fill="var(--ws-color-text)">
              {row.score} 分
            </text>
            <text x={360} y={y + 33} fontSize={12} fontWeight={600} fill="var(--ws-color-text-secondary)">
              耗费 {row.tokens} Tokens
            </text>
          </g>
        );
      })}
    </svg>
  );
}
