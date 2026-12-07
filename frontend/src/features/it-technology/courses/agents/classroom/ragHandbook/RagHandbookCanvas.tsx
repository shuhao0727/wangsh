import React from "react";
import type { RetrievedChunkHit } from "./ragHandbookEngine";

/**
 * 1. 闭卷瞎编 vs 开卷 RAG 流水线架构图
 */
export const RagPipelineSvg: React.FC<{
  topK: number;
  abstained: boolean;
}> = ({ topK, abstained }) => {
  const closed = topK <= 0;
  return (
    <svg
      viewBox="0 0 680 215"
      className="w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]"
      role="img"
      aria-label="闭卷与开卷 RAG 检索增强流程对比图"
    >
      <text x={18} y={24} fontSize={12} fontWeight={550} fill="var(--ws-color-text)">
        开卷 vs 闭卷工作流（{closed ? "当前：TOP_K=0 闭卷直答模式" : `当前：开卷 RAG（TOP_K=${topK}）`}）
      </text>

      {/* 上半：闭卷 */}
      <rect
        x={18}
        y={42}
        width={644}
        height={48}
        rx={8}
        fill={closed ? "#FEF2F2" : "#F8FAFC"}
        stroke={closed ? "#DC2626" : "#E2E8F0"}
        strokeDasharray={closed ? undefined : "4 4"}
      />
      <text x={34} y={71} fontSize={12} fontWeight={550} fill={closed ? "#B91C1C" : "#64748B"}>
        闭卷模式（TOP_K=0）：用户提问 → 不查《校园手册》 → 裸模型靠记忆硬猜（私有校规高幻觉）
      </text>

      {/* 下半：开卷 RAG */}
      {[
        { x: 18, w: 126, title: "1. 手册切块", sub: "Chunk + 重叠" },
        { x: 182, w: 132, title: `2. 检索 Top-${topK || 1}`, sub: "计算相关度排序" },
        { x: 352, w: 132, title: "3. minScore 门槛", sub: abstained ? "低于门槛拒答" : "达标附出处原文" },
        { x: 522, w: 140, title: "4. 严谨作答", sub: abstained ? "不知则拒编" : "带原文引用" },
      ].map((n, idx, arr) => {
        const active = !closed;
        const warnNode = active && abstained && idx >= 2;
        return (
          <g key={n.title}>
            <rect
              x={n.x}
              y={114}
              width={n.w}
              height={58}
              rx={8}
              fill={warnNode ? "#FEF3C7" : active ? "#DCF0E8" : "#F4F7F8"}
              stroke={warnNode ? "#D97706" : active ? "#086F60" : "#CBD5E1"}
              strokeWidth={active ? 1.8 : 1.2}
            />
            <text
              x={n.x + n.w / 2}
              y={139}
              textAnchor="middle"
              fontSize={12}
              fontWeight={550}
              fill={warnNode ? "#92400E" : active ? "#065B4E" : "#64748B"}
            >
              {n.title}
            </text>
            <text
              x={n.x + n.w / 2}
              y={159}
              textAnchor="middle"
              fontSize={12}
              fill={warnNode ? "var(--ws-color-text)" : active ? "var(--ws-color-primary)" : "var(--ws-color-text-secondary)"}
            >
              {n.sub}
            </text>
            {idx < arr.length - 1 && (
              <>
                <line
                  x1={n.x + n.w}
                  y1={143}
                  x2={arr[idx + 1].x - 6}
                  y2={143}
                  stroke={active ? "#086F60" : "#CBD5E1"}
                  strokeWidth={1.8}
                />
                <polygon
                  points={`${arr[idx + 1].x - 6},139 ${arr[idx + 1].x},143 ${arr[idx + 1].x - 6},147`}
                  fill={active ? "#086F60" : "#CBD5E1"}
                />
              </>
            )}
          </g>
        );
      })}

      <text x={340} y={198} textAnchor="middle" fontSize={12} fill="#475A57">
        核心口诀：手册切得整、Top-K 捞得准、阈值守住门，不知不瞎编
      </text>
    </svg>
  );
};

/**
 * 2. 检索命中片段相似度条形图 + 阈值拦截竖线
 */
export const ChunkSimilaritySvg: React.FC<{
  hits: RetrievedChunkHit[];
  minScore: number;
  topK: number;
}> = ({ hits, minScore, topK }) => {
  const padL = 156;
  const maxBarW = 338;
  const threshX = Math.round(padL + Math.min(0.98, Math.max(0.05, minScore)) * maxBarW);
  const shown = hits.slice(0, Math.max(1, topK));

  return (
    <svg
      viewBox="0 0 560 220"
      className="w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]"
      role="img"
      aria-label="知识库切片检索相似度与阈值门槛对比图"
    >
      <text x={16} y={22} fontSize={12} fontWeight={550} fill="var(--ws-color-text)">
        Top-{topK} 检索片段匹配度排行（虚线右侧才放行引用）
      </text>

      {topK <= 0 ? (
        <text x={280} y={120} textAnchor="middle" fontSize={13} fontWeight={500} fill="#DC2626">
          当前 TOP_K = 0（未查知识库），请上调 TOP_K 开启开卷检索
        </text>
      ) : (
        <>
          {/* 阈值标签单独置于顶部高区，不与柱条重叠 */}
          <rect x={threshX - 48} y={32} width={96} height={20} rx={5} fill="#FEF3C7" stroke="#D97706" />
          <text x={threshX} y={46} textAnchor="middle" fontSize={12} fontWeight={550} fill="#92400E">
            门槛 {(minScore * 100).toFixed(0)}%
          </text>
          <line x1={threshX} y1={52} x2={threshX} y2={204} stroke="#D97706" strokeWidth={2} strokeDasharray="5 4" />

          {shown.map((hit, idx) => {
            const y = 64 + idx * 30;
            const w = Math.max(6, Math.round(hit.score * maxBarW));
            const pass = hit.score >= minScore;
            const label =
              hit.chunk.docTitle.length > 8
                ? `${hit.chunk.docTitle.slice(0, 8)}…`
                : hit.chunk.docTitle;
            return (
              <g key={hit.chunk.id}>
                <text x={padL - 8} y={y + 15} textAnchor="end" fontSize={12} fontWeight={500} fill="#475A57">
                  #{idx + 1} {label}
                </text>
                <rect x={padL} y={y + 2} width={maxBarW} height={18} rx={4} fill="#F4F7F8" />
                <rect
                  x={padL}
                  y={y + 2}
                  width={w}
                  height={18}
                  rx={4}
                  fill={pass ? "#086F60" : "#94A3B8"}
                />
                <text
                  x={padL + w + 8}
                  y={y + 15}
                  fontSize={12}
                  fontWeight={550}
                  fill={pass ? "#065B4E" : "#64748B"}
                  paintOrder="stroke"
                  stroke="var(--ws-color-surface)"
                  strokeWidth={3}
                >
                  {(hit.score * 100).toFixed(0)}%
                </text>
              </g>
            );
          })}
        </>
      )}
    </svg>
  );
};
