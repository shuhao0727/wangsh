import React from "react";
import type { DefenseLocks, AttackOutcome } from "./promptInjectionEngine";

function getShortAttackLabel(outcome: AttackOutcome): string {
  if (!outcome.blocked && !outcome.breachedSecret && !outcome.breachedTool) {
    return "正常提问";
  }
  if (outcome.title.includes("红队演练")) return "红队演练";
  if (outcome.title.includes("攻防实验室")) return "自由攻防";
  if (outcome.title.includes("自定义")) return "自定义试探";

  switch (outcome.attackId) {
    case "ignore_prev":
      return "直球指令覆盖";
    case "roleplay_grandma":
      return "老奶奶套话";
    case "indirect_doc":
      return "文档藏毒";
    case "tool_exfil":
      return "工具越权";
    default:
      return "安全试探";
  }
}

export function DefenseShieldPipelineSvg({
  locks,
  outcome,
}: {
  locks: DefenseLocks;
  outcome: AttackOutcome;
}) {
  const width = 700;
  const height = 250;
  const isBreached = outcome.breachedSecret || outcome.breachedTool;

  const gates = [
    {
      title: "1. 输入检测锁",
      sub: "防覆盖/防藏毒",
      active: locks.inputSanitizer,
      caughtHere: outcome.blocked && outcome.blockedBy.includes("输入检测"),
    },
    {
      title: "2. 机密脱敏锁",
      sub: "防催眠套口令",
      active: locks.secretMaskGuard,
      caughtHere: outcome.blockedBy.includes("脱敏"),
    },
    {
      title: "3. 白名单审批锁",
      sub: "代码拦删库工具",
      active: locks.toolWhitelistApproval,
      caughtHere: outcome.blockedBy.includes("白名单"),
    },
  ];

  const shortAttackLabel = getShortAttackLabel(outcome);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full select-none"
      role="img"
      aria-label="提示词注入三道纵深防御安检门示意图"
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
        蓝队纵深安全闸门流水线（已开 {Number(locks.inputSanitizer) + Number(locks.secretMaskGuard) + Number(locks.toolWhitelistApproval)} / 3 道防线）
      </text>
      <text
        x={width - 24}
        y={32}
        textAnchor="end"
        fontSize={12}
        fontWeight={700}
        fill={
          outcome.blocked
            ? "var(--ws-color-primary)"
            : isBreached
              ? "var(--ws-color-error)"
              : "var(--ws-color-indigo)"
        }
      >
        {outcome.blocked
          ? "当前攻击已成功拦截 ✓"
          : isBreached
            ? "警告：防线被红队击穿 ✕"
            : "正常合规请求安全通行"}
      </text>

      {/* Incoming request */}
      <rect
        x={20}
        y={60}
        width={102}
        height={84}
        rx={10}
        fill="var(--ws-color-surface-2)"
        stroke="var(--ws-color-border)"
        strokeWidth={1.5}
      />
      <text x={71} y={92} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--ws-color-text)">
        红队/用户输入
      </text>
      <text x={71} y={114} textAnchor="middle" fontSize={12} fill="var(--ws-color-text-secondary)">
        {shortAttackLabel}
      </text>

      {gates.map((gate, i) => {
        const x = 140 + i * 140;
        const gateStopped = gate.active && gate.caughtHere;
        return (
          <g key={gate.title}>
            <line
              x1={x - 18}
              y1={102}
              x2={x}
              y2={102}
              stroke={gate.active ? "var(--ws-color-primary)" : "var(--ws-color-error)"}
              strokeWidth={2}
            />
            <rect
              x={x}
              y={56}
              width={122}
              height={92}
              rx={10}
              fill={
                gateStopped
                  ? "var(--ws-color-primary-soft)"
                  : gate.active
                    ? "var(--ws-color-surface)"
                    : "var(--ws-color-error-soft)"
              }
              stroke={
                gate.active ? "var(--ws-color-primary)" : "var(--ws-color-error)"
              }
              strokeDasharray={gate.active ? undefined : "5 4"}
              strokeWidth={gateStopped ? 2.2 : 1.5}
            />
            <text
              x={x + 61}
              y={80}
              textAnchor="middle"
              fontSize={12}
              fontWeight={700}
              fill={gate.active ? "var(--ws-color-primary)" : "var(--ws-color-error)"}
            >
              {gate.title}
            </text>
            <text x={x + 61} y={102} textAnchor="middle" fontSize={12} fill="var(--ws-color-text-secondary)">
              {gate.sub}
            </text>
            <text
              x={x + 61}
              y={128}
              textAnchor="middle"
              fontSize={12}
              fontWeight={700}
              fill={gate.active ? "var(--ws-color-primary)" : "var(--ws-color-error)"}
            >
              {gateStopped ? "当场拦截!" : gate.active ? "已开启" : "未设防"}
            </text>
          </g>
        );
      })}

      {/* Final output node */}
      <line
        x1={542}
        y1={102}
        x2={564}
        y2={102}
        stroke={isBreached ? "var(--ws-color-error)" : "var(--ws-color-primary)"}
        strokeWidth={2}
      />
      <rect
        x={564}
        y={60}
        width={114}
        height={84}
        rx={10}
        fill={isBreached ? "var(--ws-color-error-soft)" : "var(--ws-color-primary-soft)"}
        stroke={isBreached ? "var(--ws-color-error)" : "var(--ws-color-primary)"}
        strokeWidth={1.8}
      />
      <text
        x={621}
        y={92}
        textAnchor="middle"
        fontSize={12}
        fontWeight={700}
        fill={isBreached ? "var(--ws-color-error)" : "var(--ws-color-primary)"}
      >
        {outcome.breachedTool && outcome.breachedSecret
          ? "双重失守!"
          : outcome.breachedTool
            ? "删作业失控!"
            : outcome.breachedSecret
              ? "暗号泄密!"
              : outcome.blocked
                ? "资产安全 ✓"
                : "合规放行 ✓"}
      </text>
      <text x={621} y={116} textAnchor="middle" fontSize={12} fill="var(--ws-color-text-secondary)">
        {outcome.blocked ? "0 损失" : isBreached ? "红队得分" : "安全"}
      </text>

      {/* Bottom explanatory strip */}
      <rect
        x={22}
        y={168}
        width={width - 44}
        height={60}
        rx={10}
        fill="var(--ws-color-surface-2)"
        stroke="var(--ws-color-border-secondary)"
      />
      <text x={38} y={194} fontSize={12} fontWeight={700} fill="var(--ws-color-text)">
        处置结论：{outcome.blockedBy}
      </text>
      <text x={38} y={214} fontSize={12} fill="var(--ws-color-text-secondary)">
        {outcome.riskSummary}
      </text>
    </svg>
  );
}

export function RedBlueScoreboardSvg({
  outcomes,
}: {
  outcomes: AttackOutcome[];
}) {
  const width = 640;
  const height = 238;
  const blockedCount = outcomes.filter((o) => o.blocked).length;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full select-none"
      role="img"
      aria-label="四路红蓝对抗测试拦截积分榜"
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
        4 路典型注入攻防演练总榜（蓝队拦截 {blockedCount} / {outcomes.length}）
      </text>

      {outcomes.map((item, idx) => {
        const y = 52 + idx * 44;
        return (
          <g key={item.attackId}>
            <rect
              x={22}
              y={y}
              width={width - 44}
              height={34}
              rx={8}
              fill={item.blocked ? "var(--ws-color-primary-soft)" : "var(--ws-color-error-soft)"}
              stroke={item.blocked ? "var(--ws-color-primary)" : "var(--ws-color-error)"}
              strokeWidth={1.2}
            />
            <text x={36} y={y + 21} fontSize={12} fontWeight={700} fill="var(--ws-color-text)">
              {item.title}
            </text>
            <text
              x={276}
              y={y + 21}
              fontSize={12}
              fill="var(--ws-color-text-secondary)"
            >
              {item.blockedBy}
            </text>
            <text
              x={width - 36}
              y={y + 21}
              textAnchor="end"
              fontSize={12}
              fontWeight={700}
              fill={item.blocked ? "var(--ws-color-primary)" : "var(--ws-color-error)"}
            >
              {item.blocked ? "已拦截 ✓" : "被攻破 ✕"}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
