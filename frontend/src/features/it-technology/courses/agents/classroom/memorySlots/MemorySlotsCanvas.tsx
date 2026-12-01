import React from "react";
import {
  CAMPUS_CONVERSATION_TURNS,
  type MemorySimulationResult,
} from "./memorySlotsEngine";

export function ContextWindowTapeSvg({ sim }: { sim: MemorySimulationResult }) {
  const width = 700;
  const height = 278;
  const splitIndex = CAMPUS_CONVERSATION_TURNS.length - sim.windowTurns;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full select-none"
      role="img"
      aria-label="短期上下文滑动窗口与长期记忆槽位示意图"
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

      {/* 长期槽位顶部置顶条 */}
      <rect
        x={22}
        y={20}
        width={width - 44}
        height={64}
        rx={12}
        fill={sim.pinLongTermSlots ? "var(--ws-color-primary-soft)" : "var(--ws-color-surface-2)"}
        stroke={sim.pinLongTermSlots ? "var(--ws-color-primary)" : "var(--ws-color-border)"}
        strokeDasharray={sim.pinLongTermSlots ? undefined : "5 4"}
        strokeWidth={1.6}
      />
      <text
        x={38}
        y={44}
        fontSize={13}
        fontWeight={700}
        fill={sim.pinLongTermSlots ? "var(--ws-color-primary)" : "var(--ws-color-text-secondary)"}
      >
        {sim.pinLongTermSlots
          ? `长期记忆槽位已置顶（固定占用 ${sim.longTermSlotTokens} Tokens · 永不随滑窗丢失）`
          : "长期记忆槽位未开启（0 Tokens 置顶 · 关键忌口完全赌短期窗口）"}
      </text>
      <text
        x={38}
        y={68}
        fontSize={12}
        fill="var(--ws-color-text-secondary)"
      >
        {sim.pinLongTermSlots
          ? "[忌口: 花生/新更新忌口]  [身份: 班级]  [目标: 体测/比赛]"
          : "当前无外置档案保护：一旦 T1 滑出短期窗口范围，模型对你的花生过敏史彻底失明"}
      </text>

      {/* 窗口区域标题 */}
      <text
        x={24}
        y={112}
        fontSize={13}
        fontWeight={700}
        fill="var(--ws-color-text)"
      >
        对话时间轴 T1 → T10（短期滑窗 WINDOW_SIZE = {sim.windowTurns} 轮 · 保留 {sim.shortTermTokens} Tokens）
      </text>
      <text
        x={width - 24}
        y={112}
        textAnchor="end"
        fontSize={12}
        fontWeight={700}
        fill={sim.allergyPreserved ? "var(--ws-color-primary)" : "var(--ws-color-error)"}
      >
        {sim.allergyPreserved ? "忌口记忆状态：安全留存 ✓" : "忌口记忆状态：已被遗忘 ✕"}
      </text>

      {/* 短期滑窗框 */}
      <rect
        x={22 + splitIndex * 65 - 4}
        y={124}
        width={sim.windowTurns * 65 + 4}
        height={108}
        rx={12}
        fill="var(--ws-color-indigo-soft)"
        stroke="var(--ws-color-indigo)"
        strokeWidth={1.8}
      />
      <text
        x={Math.min(width - 98, Math.max(98, 22 + splitIndex * 65 + (sim.windowTurns * 65) / 2 - 2))}
        y={252}
        textAnchor="middle"
        fontSize={12}
        fontWeight={700}
        fill="var(--ws-color-indigo)"
      >
        短期滑窗可见区（最近 {sim.windowTurns} 轮）
      </text>

      {CAMPUS_CONVERSATION_TURNS.map((turn, idx) => {
        const inWindow = idx >= splitIndex;
        const x = 24 + idx * 65;
        const y = 134;
        const isCriticalTurn = turn.turnNumber === 1;
        const cardFill = inWindow
          ? "var(--ws-color-surface)"
          : isCriticalTurn && !sim.pinLongTermSlots
            ? "var(--ws-color-error-soft)"
            : "var(--ws-color-surface-2)";
        const cardStroke = inWindow
          ? "var(--ws-color-primary)"
          : isCriticalTurn && !sim.pinLongTermSlots
            ? "var(--ws-color-error)"
            : "var(--ws-color-border)";

        return (
          <g key={turn.id}>
            <rect
              x={x}
              y={y}
              width={58}
              height={88}
              rx={9}
              fill={cardFill}
              stroke={cardStroke}
              strokeWidth={isCriticalTurn ? 1.8 : 1.2}
            />
            <text
              x={x + 29}
              y={y + 24}
              textAnchor="middle"
              fontSize={13}
              fontWeight={700}
              fill={
                !inWindow && isCriticalTurn && !sim.pinLongTermSlots
                  ? "var(--ws-color-error)"
                  : inWindow
                    ? "var(--ws-color-text)"
                    : "var(--ws-color-text-tertiary)"
              }
            >
              T{turn.turnNumber}
            </text>
            <text
              x={x + 29}
              y={y + 44}
              textAnchor="middle"
              fontSize={12}
              fill="var(--ws-color-text-secondary)"
            >
              {turn.tokens}t
            </text>
            <text
              x={x + 29}
              y={y + 68}
              textAnchor="middle"
              fontSize={12}
              fontWeight={600}
              fill={
                isCriticalTurn
                  ? inWindow || sim.pinLongTermSlots
                    ? "var(--ws-color-primary)"
                    : "var(--ws-color-error)"
                  : inWindow
                    ? "var(--ws-color-indigo)"
                    : "var(--ws-color-text-tertiary)"
              }
            >
              {isCriticalTurn
                ? inWindow
                  ? "忌口✓"
                  : sim.pinLongTermSlots
                    ? "已抽槽"
                    : "丢忌口!"
                : inWindow
                  ? "保留"
                  : "截断"}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function TokenSafetyTradeoffSvg({
  currentTokens,
  fullTokens,
  currentSafe,
}: {
  currentTokens: number;
  fullTokens: number;
  currentSafe: boolean;
}) {
  const width = 640;
  const height = 224;
  const rows = [
    {
      label: "方案 A：仅短期 4 轮（无长期槽位）",
      tokens: 60,
      safeText: "安全 0%（忘忌口）",
      barFill: "var(--ws-color-error)",
      textFill: "var(--ws-color-error)",
    },
    {
      label: "方案 B：硬塞全量历史（全保留无压缩）",
      tokens: fullTokens,
      safeText: "安全 100%（算力最贵）",
      barFill: "var(--ws-color-warning)",
      textFill: "var(--ws-color-text)",
    },
    {
      label: "当前配置（滑窗 + 长期档案控制）",
      tokens: currentTokens,
      safeText: currentSafe ? "安全 100%（高性价比）" : "安全 0%（未开启保底）",
      barFill: currentSafe ? "var(--ws-color-primary)" : "var(--ws-color-error)",
      textFill: currentSafe ? "var(--ws-color-primary)" : "var(--ws-color-error)",
    },
  ];
  const maxBarW = 240;
  const maxTok = Math.max(fullTokens, currentTokens, 165);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full select-none"
      role="img"
      aria-label="记忆方案 Token 成本与安全性对比图"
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
        三种上下文策略对比：如何用更少 Token 换回 100% 安全记忆？
      </text>

      {rows.map((row, idx) => {
        const y = 58 + idx * 54;
        const barW = Math.max(18, Math.round((row.tokens / maxTok) * maxBarW));
        return (
          <g key={row.label}>
            <text x={24} y={y + 12} fontSize={12} fontWeight={600} fill="var(--ws-color-text-secondary)">
              {row.label}
            </text>
            <rect
              x={24}
              y={y + 20}
              width={maxBarW}
              height={16}
              rx={8}
              fill="var(--ws-color-surface-2)"
            />
            <rect x={24} y={y + 20} width={barW} height={16} rx={8} fill={row.barFill} />
            <text
              x={276}
              y={y + 33}
              fontSize={12}
              fontWeight={700}
              fill="var(--ws-color-text)"
            >
              {row.tokens} Tokens
            </text>
            <text
              x={386}
              y={y + 33}
              fontSize={12}
              fontWeight={700}
              fill={row.textFill}
            >
              {row.safeText}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
