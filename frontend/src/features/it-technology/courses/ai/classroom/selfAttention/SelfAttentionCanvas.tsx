import React from "react";
import type { SelfAttentionResult } from "./selfAttentionEngine";

/**
 * 1. 多义词注意力连线弧线图 SVG（点击词元切换 Query，弧线粗细按权重缩放）
 */
export const AttentionArcDiagramSvg: React.FC<{
  result: SelfAttentionResult;
  focusQueryIdx: number;
  onSelectQuery: (idx: number) => void;
}> = ({ result, focusQueryIdx, onSelectQuery }) => {
  const tokens = result.preset.tokens;
  const n = tokens.length;
  const wSvg = 560;
  const hSvg = 216;
  const padX = 48;
  const stepX = n > 1 ? (wSvg - padX * 2) / (n - 1) : 0;
  const rowY = 152;
  const safeQ = Math.max(0, Math.min(n - 1, focusQueryIdx));
  const activeRow = result.rows[safeQ];

  return (
    <svg
      viewBox={`0 0 ${wSvg} ${hSvg}`}
      className="block h-auto w-full rounded-xl border border-[var(--ws-color-border-secondary)] bg-[#FAFCFC]"
    >
      <text x={20} y={22} fontSize={12} fontWeight={550} fill="var(--ws-color-text-secondary)">
        点击词元作 Query：弧线越粗表示「{activeRow.queryToken}」对其依赖越强
      </text>

      {activeRow.keys.map((kItem) => {
        if (kItem.masked) return null;
        const x1 = padX + safeQ * stepX;
        const x2 = padX + kItem.keyIdx * stepX;
        const dist = Math.abs(kItem.keyIdx - safeQ);
        const arcH = dist === 0 ? 34 : 26 + dist * 24;
        const midX = (x1 + x2) / 2;
        const isSelf = dist === 0;
        const dPath = isSelf
          ? `M ${x1 - 8} ${rowY - 18} C ${x1 - 24} ${rowY - 62}, ${x1 + 24} ${rowY - 62}, ${x1 + 8} ${rowY - 18}`
          : `M ${x1} ${rowY - 18} Q ${midX} ${rowY - arcH - 22} ${x2} ${rowY - 18}`;
        const strong = kItem.weight >= 0.25;
        return (
          <g key={kItem.keyIdx}>
            <path
              d={dPath}
              fill="none"
              stroke={strong ? "#086F60" : "#94A3B8"}
              strokeWidth={Math.max(1.2, kItem.weight * 8.5)}
              opacity={Math.max(0.25, Math.min(0.95, 0.2 + kItem.weight * 1.4))}
            />
          </g>
        );
      })}

      {tokens.map((tok, idx) => {
        const cx = padX + idx * stepX;
        const isQ = idx === safeQ;
        const kInfo = activeRow.keys[idx];
        const pctText = kInfo.masked ? "遮罩" : `${Math.round(kInfo.weight * 100)}%`;

        return (
          <g
            key={`${tok}-${idx}`}
            role="button"
            tabIndex={0}
            aria-label={`选择词元 ${tok} 作为 Query`}
            onClick={() => onSelectQuery(idx)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelectQuery(idx);
              }
            }}
            className="cursor-pointer"
          >
            <rect
              x={cx - 32}
              y={rowY - 18}
              width={64}
              height={32}
              rx={8}
              fill={isQ ? "#086F60" : kInfo.masked ? "#F1F5F9" : "#FFFFFF"}
              stroke={isQ ? "#086F60" : kInfo.keyIdx === activeRow.topKeyIdx ? "#D97706" : "#CBD5E1"}
              strokeWidth={isQ || kInfo.keyIdx === activeRow.topKeyIdx ? 2 : 1.2}
            />
            <text
              x={cx}
              y={rowY + 3}
              textAnchor="middle"
              fontSize={12}
              fontWeight={550}
              fill={isQ ? "#FFFFFF" : kInfo.masked ? "#94A3B8" : "var(--ws-color-text)"}
            >
              {tok}
            </text>
            <text
              x={cx}
              y={rowY + 32}
              textAnchor="middle"
              fontSize={12}
              fontWeight={550}
              fill={kInfo.masked ? "#94A3B8" : kInfo.weight >= 0.25 ? "#086F60" : "#64748B"}
              className="font-mono"
            >
              {pctText}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

/**
 * 2. N×N 交互式自注意力概率权重热力图
 */
export const AttentionHeatmapSvg: React.FC<{
  result: SelfAttentionResult;
  focusQueryIdx: number;
  onSelectQuery: (idx: number) => void;
}> = ({ result, focusQueryIdx, onSelectQuery }) => {
  const tokens = result.preset.tokens;

  return (
    <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-[var(--ws-color-text)]">
          自注意力概率权重矩阵（行 = Query，列 = Key · 每行总和 = 100%）
        </span>
        <span className="font-mono text-[var(--ws-color-text-secondary)]">
          均值分布熵 = {result.meanEntropy.toFixed(2)}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-center font-mono">
          <thead>
            <tr>
              <th className="p-1.5 text-left text-xs text-[var(--ws-color-text-tertiary)]">
                Q \ K
              </th>
              {tokens.map((tok, j) => (
                <th key={`h-${j}`} className="p-1.5 text-xs font-medium text-[var(--ws-color-text)]">
                  {tok}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.rows.map((row) => {
              const isFocus = row.queryIdx === focusQueryIdx;
              return (
                <tr
                  key={`r-${row.queryIdx}`}
                  tabIndex={0}
                  onClick={() => onSelectQuery(row.queryIdx)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectQuery(row.queryIdx);
                    }
                  }}
                  className={`cursor-pointer transition-colors ${
                    isFocus ? "ring-1 ring-[var(--ws-color-primary)]" : ""
                  }`}
                >
                  <td className="p-1.5 text-left text-xs font-medium text-[var(--ws-color-text)]">
                    {row.queryToken}
                  </td>
                  {row.keys.map((cell) => {
                    const pct = Math.round(cell.weight * 100);
                    const bg = cell.masked
                      ? "#F1F5F9"
                      : `rgba(8, 111, 96, ${(0.08 + cell.weight * 0.85).toFixed(2)})`;
                    const fg = cell.masked
                      ? "#94A3B8"
                      : cell.weight > 0.45
                        ? "#FFFFFF"
                        : "var(--ws-color-text)";
                    return (
                      <td
                        key={`c-${row.queryIdx}-${cell.keyIdx}`}
                        className="border border-white p-2 text-xs font-medium"
                        style={{ backgroundColor: bg, color: fg }}
                      >
                        {cell.masked ? "—" : `${pct}%`}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/**
 * 3. 高维无缩放梯度崩塌 vs ÷√d_k 救活分布柱状对照 SVG
 */
export const ScalingEntropySvg: React.FC<{
  weights: number[];
  tokens: string[];
  entropy: number;
  dimSize: number;
  useScaling: boolean;
}> = ({ weights, tokens, entropy, dimSize, useScaling }) => {
  const wSvg = 500;
  const hSvg = 194;
  const padL = 44;
  const padR = 20;
  const padT = 30;
  const padB = 34;
  const pW = wSvg - padL - padR;
  const pH = hSvg - padT - padB;
  const maxBarH = pH - 20;
  const slot = pW / Math.max(1, tokens.length);
  const barW = Math.min(44, slot * 0.56);
  const collapsed = entropy < 0.15;

  return (
    <svg
      viewBox={`0 0 ${wSvg} ${hSvg}`}
      className="block h-auto w-full rounded-xl border border-[var(--ws-color-border-secondary)] bg-[#FAFCFC]"
    >
      <text x={padL} y={19} fontSize={12} fontWeight={550} fill={collapsed ? "#DC2626" : "#086F60"}>
        d_k={dimSize} · {useScaling ? "已除以 √d_k" : "未缩放"} · 分布熵={entropy.toFixed(2)}
        {collapsed ? "（⚠ 分布崩塌成单峰）" : "（健康分布）"}
      </text>
      <rect x={padL} y={padT} width={pW} height={pH} fill="#FFFFFF" stroke="#E2E8F0" />
      {tokens.map((tok, i) => {
        const wVal = weights[i] ?? 0;
        const barH = Math.max(2, wVal * maxBarH);
        const x = padL + i * slot + (slot - barW) / 2;
        const y = padT + pH - barH;
        const isCollapsedBar = collapsed && wVal > 0.8;
        return (
          <g key={`${tok}-${i}`}>
            <rect
              x={x}
              y={y}
              width={barW}
              height={barH}
              rx={4}
              fill={isCollapsedBar ? "#DC2626" : "#086F60"}
              opacity={0.85}
            />
            <text
              x={x + barW / 2}
              y={y - 5}
              textAnchor="middle"
              fontSize={12}
              fontWeight={550}
              fill={isCollapsedBar ? "#DC2626" : "var(--ws-color-text-secondary)"}
              className="font-mono"
            >
              {(wVal * 100).toFixed(0)}%
            </text>
            <text
              x={x + barW / 2}
              y={hSvg - 10}
              textAnchor="middle"
              fontSize={12}
              fill="#475569"
            >
              {tok}
            </text>
          </g>
        );
      })}
    </svg>
  );
};
