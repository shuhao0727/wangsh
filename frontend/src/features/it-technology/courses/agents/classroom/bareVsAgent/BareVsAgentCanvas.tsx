import React from "react";
import type { AgentModuleId } from "./bareVsAgentEngine";

/**
 * 1. 裸大模型单步猜词 vs AI 智能体四大构件闭环对比图
 */
export const AgentArchitectureCompareSvg: React.FC<{
  enabledModules: AgentModuleId[];
}> = ({ enabledModules }) => {
  const set = new Set<AgentModuleId>(enabledModules);
  const items: {
    id: AgentModuleId;
    label: string;
    x: number;
  }[] = [
    { id: "perception", label: "感知 Perception", x: 16 },
    { id: "planning", label: "规划 Planning", x: 184 },
    { id: "tools", label: "工具 Tools", x: 352 },
    { id: "memory", label: "记忆 Memory", x: 520 },
  ];

  return (
    <svg
      viewBox="0 0 680 230"
      className="w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]"
      role="img"
      aria-label="裸大模型与 AI 智能体架构对比图"
    >
      {/* 上半区：裸大模型直出链路 */}
      <text x={18} y={24} fontSize={12} fontWeight={550} fill="#B91C1C">
        裸大模型（单次概率接龙 · 无记忆/无工具）
      </text>
      <rect x={18} y={36} width={150} height={42} rx={8} fill="#F4F7F8" stroke="#CBD5E1" />
      <text x={93} y={61} textAnchor="middle" fontSize={12} fontWeight={500} fill="var(--ws-color-text)">
        问题 Prompt
      </text>

      <line x1={168} y1={57} x2={228} y2={57} stroke="#94A3B8" strokeWidth={2} />
      <polygon points="228,52 238,57 228,62" fill="#94A3B8" />

      <rect x={238} y={36} width={186} height={42} rx={8} fill="#FEE2E2" stroke="#FCA5A5" />
      <text x={331} y={61} textAnchor="middle" fontSize={12} fontWeight={500} fill="#991B1B">
        闭眼按语言概率猜词
      </text>

      <line x1={424} y1={57} x2={484} y2={57} stroke="#DC2626" strokeWidth={2} />
      <polygon points="484,52 494,57 484,62" fill="#DC2626" />

      <rect x={494} y={36} width={168} height={42} rx={8} fill="#FEF2F2" stroke="#FCA5A5" />
      <text x={578} y={61} textAnchor="middle" fontSize={12} fontWeight={500} fill="#B91C1C">
        无查证输出（易幻觉）
      </text>

      {/* 分隔线 */}
      <line x1={16} y1={98} x2={664} y2={98} stroke="#E2E8F0" strokeDasharray="5 5" />

      {/* 下半区：AI 智能体闭环 */}
      <text x={18} y={122} fontSize={12} fontWeight={550} fill="#086F60">
        AI 智能体（LLM 大脑 + 可插拔构件闭环）
      </text>

      {items.map((node, idx) => {
        const active = set.has(node.id);
        const w = 144;
        const h = 48;
        const y = 138;
        return (
          <g key={node.id}>
            <rect
              x={node.x}
              y={y}
              width={w}
              height={h}
              rx={9}
              fill={active ? "#DCF0E8" : "#F8FAFC"}
              stroke={active ? "#086F60" : "#CBD5E1"}
              strokeWidth={active ? 2 : 1.2}
              strokeDasharray={active ? undefined : "4 3"}
            />
            <text
              x={node.x + w / 2}
              y={y + 21}
              textAnchor="middle"
              fontSize={12}
              fontWeight={550}
              fill={active ? "#065B4E" : "#64748B"}
            >
              {node.label}
            </text>
            <text
              x={node.x + w / 2}
              y={y + 39}
              textAnchor="middle"
              fontSize={12}
              fontWeight={500}
              fill={active ? "var(--ws-color-primary)" : "var(--ws-color-text-secondary)"}
            >
              {active ? "已开启" : "未开启"}
            </text>
            {idx < items.length - 1 && (
              <>
                <line
                  x1={node.x + w}
                  y1={y + h / 2}
                  x2={items[idx + 1].x - 6}
                  y2={y + h / 2}
                  stroke={active ? "#086F60" : "#CBD5E1"}
                  strokeWidth={1.8}
                />
                <polygon
                  points={`${items[idx + 1].x - 6},${y + h / 2 - 4} ${items[idx + 1].x},${y + h / 2} ${items[idx + 1].x - 6},${y + h / 2 + 4}`}
                  fill={active ? "#086F60" : "#CBD5E1"}
                />
              </>
            )}
          </g>
        );
      })}

      <text x={340} y={214} textAnchor="middle" fontSize={12} fontWeight={500} fill="#475A57">
        构件越完整，系统从「凭印象猜」越彻底转向「先查证再作答」
      </text>
    </svg>
  );
};

/**
 * 2. 任务准确率 vs 幻觉风险条形对比图
 */
export const HallucinationAccuracyBarSvg: React.FC<{
  accuracyPct: number;
  hallucinationPct: number;
}> = ({ accuracyPct, hallucinationPct }) => {
  const baseY = 166;
  const maxBarH = 112;
  const bars = [
    { label: "裸模型准确率", pct: 20, x: 44, fill: "#94A3B8", textFill: "#475A57" },
    { label: "当前准确率", pct: accuracyPct, x: 152, fill: "#086F60", textFill: "#065B4E" },
    { label: "裸模型幻觉率", pct: 80, x: 268, fill: "#FCA5A5", textFill: "#991B1B" },
    { label: "当前幻觉率", pct: hallucinationPct, x: 376, fill: "#DC2626", textFill: "#B91C1C" },
  ];

  return (
    <svg
      viewBox="0 0 470 210"
      className="w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]"
      role="img"
      aria-label="智能体准确率与幻觉率对比图"
    >
      <text x={18} y={24} fontSize={12} fontWeight={550} fill="var(--ws-color-text)">
        4 项校园任务综合实测对比（裸模型基线 vs 当前构件组合）
      </text>
      <line x1={28} y1={baseY} x2={446} y2={baseY} stroke="#CBD5E1" strokeWidth={1.5} />

      {bars.map((b) => {
        const h = Math.max(4, Math.round((b.pct / 100) * maxBarH));
        const y = baseY - h;
        return (
          <g key={b.label}>
            <rect x={b.x} y={y} width={52} height={h} rx={5} fill={b.fill} />
            <text
              x={b.x + 26}
              y={y - 7}
              textAnchor="middle"
              fontSize={12}
              fontWeight={550}
              fill={b.textFill}
              paintOrder="stroke"
              stroke="var(--ws-color-surface)"
              strokeWidth={3}
            >
              {b.pct}%
            </text>
            <text x={b.x + 26} y={baseY + 20} textAnchor="middle" fontSize={12} fill="#475A57">
              {b.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
};
