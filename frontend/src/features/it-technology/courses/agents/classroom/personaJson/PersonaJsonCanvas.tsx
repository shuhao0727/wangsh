import React from "react";

/**
 * 1. System Prompt -> JSON Validator -> 自愈重试 -> 日程卡流水线图
 */
export const SchemaPipelineSvg: React.FC<{
  parseOk: boolean;
  validOk: boolean;
  retryUsed: boolean;
}> = ({ parseOk, validOk, retryUsed }) => {
  const validatorFill = validOk ? "#DCF0E8" : parseOk ? "#FEF3C7" : "#FEE2E2";
  const validatorStroke = validOk ? "#086F60" : parseOk ? "#D97706" : "#DC2626";
  const validatorText = validOk ? "#065B4E" : parseOk ? "#92400E" : "#991B1B";

  return (
    <svg
      viewBox="0 0 680 215"
      className="w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]"
      role="img"
      aria-label="结构化 JSON 输出与自动重试校验流水线图"
    >
      <text x={18} y={24} fontSize={12} fontWeight={550} fill="var(--ws-color-text)">
        结构化契约流水线（System Prompt → 语法/Schema 校验 → 失败自愈重试 → UI 日程卡片）
      </text>

      {/* 1: System + User Prompt */}
      <rect x={16} y={52} width={140} height={54} rx={8} fill="#EEF2FF" stroke="#4F46E5" />
      <text x={86} y={74} textAnchor="middle" fontSize={12} fontWeight={550} fill="#4F46E5">
        系统指令 + 通知
      </text>
      <text x={86} y={93} textAnchor="middle" fontSize={12} fill="#475A57">
        人设/JSON/Schema
      </text>

      <line x1={156} y1={79} x2={188} y2={79} stroke="#64748B" strokeWidth={1.8} />
      <polygon points="188,74 196,79 188,84" fill="#64748B" />

      {/* 2: Model Raw Output */}
      <rect x={196} y={52} width={128} height={54} rx={8} fill="#F4F7F8" stroke="#94A3B8" />
      <text x={260} y={74} textAnchor="middle" fontSize={12} fontWeight={550} fill="var(--ws-color-text)">
        模型首次输出
      </text>
      <text x={260} y={93} textAnchor="middle" fontSize={12} fill="#475A57">
        {parseOk ? "可解析 JSON" : "含闲聊/散文"}
      </text>

      <line x1={324} y1={79} x2={356} y2={79} stroke={validatorStroke} strokeWidth={1.8} />
      <polygon points="356,74 364,79 356,84" fill={validatorStroke} />

      {/* 3: Validator */}
      <rect x={364} y={52} width={142} height={54} rx={8} fill={validatorFill} stroke={validatorStroke} strokeWidth={1.8} />
      <text x={435} y={74} textAnchor="middle" fontSize={12} fontWeight={550} fill={validatorText}>
        JSON Schema 校验
      </text>
      <text x={435} y={93} textAnchor="middle" fontSize={12} fill={validatorText}>
        {validOk ? (retryUsed ? "重试后校验通过" : "一次 5 字段通过") : "校验拦截失败"}
      </text>

      <line x1={506} y1={79} x2={538} y2={79} stroke={validOk ? "#086F60" : "#CBD5E1"} strokeWidth={1.8} />
      <polygon points="538,74 546,79 538,84" fill={validOk ? "#086F60" : "#CBD5E1"} />

      {/* 4: Card Render */}
      <rect
        x={546}
        y={52}
        width={118}
        height={54}
        rx={8}
        fill={validOk ? "#DCF0E8" : "#FEF2F2"}
        stroke={validOk ? "#086F60" : "#FCA5A5"}
      />
      <text
        x={605}
        y={74}
        textAnchor="middle"
        fontSize={12}
        fontWeight={550}
        fill={validOk ? "#065B4E" : "#B91C1C"}
      >
        UI 日程卡片
      </text>
      <text
        x={605}
        y={93}
        textAnchor="middle"
        fontSize={12}
        fill={validOk ? "#086F60" : "#B91C1C"}
      >
        {validOk ? "渲染成功" : "解析崩溃"}
      </text>

      {/* Retry Loop */}
      <path
        d="M 435 106 L 435 154 L 260 154 L 260 114"
        fill="none"
        stroke={retryUsed ? "#D97706" : "#CBD5E1"}
        strokeWidth={2}
        strokeDasharray={retryUsed ? undefined : "5 4"}
      />
      <polygon
        points="255,114 260,106 265,114"
        fill={retryUsed ? "#D97706" : "#CBD5E1"}
      />
      <rect
        x={276}
        y={140}
        width={142}
        height={26}
        rx={6}
        fill={retryUsed ? "#FEF3C7" : "#F8FAFC"}
        stroke={retryUsed ? "#D97706" : "#CBD5E1"}
      />
      <text
        x={347}
        y={157}
        textAnchor="middle"
        fontSize={12}
        fontWeight={500}
        fill={retryUsed ? "#92400E" : "#64748B"}
      >
        {retryUsed ? "已回传缺项重试自愈" : "自愈重试反馈环"}
      </text>

      <text x={340} y={196} textAnchor="middle" fontSize={12} fill="#475A57">
        靠「Prompt 约束 + 代码校验 + 报错重试」三道保障把文本稳定转成数据结构
      </text>
    </svg>
  );
};

/**
 * 2. 4 份通知批量解析 pass rate 柱状对比图
 */
export const ParseReliabilitySvg: React.FC<{
  parsePassPct: number;
  schemaValidPct: number;
  finalSuccessPct: number;
}> = ({ parsePassPct, schemaValidPct, finalSuccessPct }) => {
  const baseY = 162;
  const maxBarH = 108;
  const bars = [
    { label: "首次 JSON 合法", pct: parsePassPct, x: 56, fill: "#4F46E5", textFill: "#3730A3" },
    { label: "首轮 Schema 完整", pct: schemaValidPct, x: 196, fill: "#D97706", textFill: "#92400E" },
    { label: "重试后最终入库", pct: finalSuccessPct, x: 336, fill: "#086F60", textFill: "#065B4E" },
  ];

  return (
    <svg
      viewBox="0 0 470 205"
      className="w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]"
      role="img"
      aria-label="结构化解析稳定性柱状图"
    >
      <text x={18} y={24} fontSize={12} fontWeight={550} fill="var(--ws-color-text)">
        4 份校园通知提取稳定性对比（解析率 → 完整度 → 自愈最终成功率）
      </text>
      <line x1={28} y1={baseY} x2={446} y2={baseY} stroke="#CBD5E1" strokeWidth={1.5} />

      {bars.map((b) => {
        const h = Math.max(4, Math.round((b.pct / 100) * maxBarH));
        const y = baseY - h;
        return (
          <g key={b.label}>
            <rect x={b.x} y={y} width={64} height={h} rx={5} fill={b.fill} />
            <text
              x={b.x + 32}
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
            <text x={b.x + 32} y={baseY + 20} textAnchor="middle" fontSize={12} fill="#475A57">
              {b.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
};
