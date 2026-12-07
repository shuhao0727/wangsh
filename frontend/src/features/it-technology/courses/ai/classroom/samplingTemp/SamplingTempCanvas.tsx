import React from "react";
import {
  buildTempEntropySweep,
  type ContinuationResult,
  type SamplingDistributionResult,
  type SamplingPromptId,
  type SamplingTokenResult,
} from "./samplingTempEngine";

function formatCutBadge(item: SamplingTokenResult): string {
  if (item.kept) return "✓ 保留";
  if (item.cutReason === "top_k") return "✕ Top-K";
  if (item.cutReason === "top_p") return "✕ Top-P";
  return "✕ K&P截断";
}

/**
 * 1. 8 个候选词 Logit 与概率变形柱状图（含 Top-K / Top-P 截断红绿标记与点击检视）
 */
export const LogitProbBarSvg: React.FC<{
  result: SamplingDistributionResult;
  selectedTokenIdx?: number;
  onSelectToken?: (idx: number) => void;
}> = ({ result, selectedTokenIdx, onSelectToken }) => {
  const sorted = [...result.items].sort((a, b) => a.rank - b.rank);
  const keptCount = sorted.filter((it) => it.kept).length;
  const hasCutoff = keptCount > 0 && keptCount < sorted.length;
  const svgW = 620;
  const svgH = hasCutoff ? 356 : 334;
  const padL = 126;
  const padR = 178;
  const trackW = svgW - padL - padR;
  const startY = 48;
  const rowStep = 31;
  const cutGap = 22;
  const barH = 18;

  return (
    <svg
      viewBox={`0 0 ${svgW} ${svgH}`}
      className="block h-auto w-full rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]"
      role="img"
      aria-label="8个候选词概率变形与截断柱状图"
    >
      <rect x={0} y={0} width={svgW} height={svgH} rx={12} fill="var(--ws-color-surface)" />

      <text x={18} y={24} fontSize={12} fontWeight={550} fill="var(--ws-color-text)">
        候选词概率分布（T={result.temperature.toFixed(1)} · K={result.topK} · P={result.topP.toFixed(2)}）
      </text>
      <text
        x={svgW - 18}
        y={24}
        textAnchor="end"
        fontSize={12}
        fontWeight={550}
        fill="var(--ws-color-primary)"
        className="font-mono"
      >
        Top1={(result.top1Prob * 100).toFixed(1)}% · 保留 {result.effectiveVocabSize}/8 · 熵={result.normalizedEntropy.toFixed(2)}
      </text>

      {sorted.map((item, rowIdx) => {
        const extraY = hasCutoff && rowIdx >= keptCount ? cutGap : 0;
        const rowY = startY + rowIdx * rowStep + extraY;
        const barCenterY = rowY + barH / 2 + 4;
        const isSelected = selectedTokenIdx === item.index;
        const rawW = Math.max(2, item.rawProb * trackW);
        const finalW = item.kept ? Math.max(3, item.finalProb * trackW) : 0;

        const barColor = !item.kept
          ? "var(--ws-color-error-soft)"
          : item.category === "tail"
            ? "var(--ws-color-warning)"
            : item.rank === 0
              ? "var(--ws-color-primary)"
              : "var(--ws-color-indigo)";

        const statusColor = item.kept
          ? item.category === "tail"
            ? "var(--ws-color-warning)"
            : "var(--ws-color-success)"
          : "var(--ws-color-error)";

        return (
          <g
            key={`${item.index}-${item.token}`}
            onClick={() => onSelectToken?.(item.index)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelectToken?.(item.index);
              }
            }}
            role={onSelectToken ? "button" : undefined}
            tabIndex={onSelectToken ? 0 : undefined}
            aria-label={`候选词 ${item.token} 最终概率 ${(item.finalProb * 100).toFixed(1)}%`}
            className={onSelectToken ? "cursor-pointer" : undefined}
          >
            {isSelected && (
              <rect
                x={10}
                y={rowY - 4}
                width={svgW - 20}
                height={barH + 8}
                rx={6}
                fill="var(--ws-color-primary-soft)"
                stroke="var(--ws-color-primary)"
                strokeWidth={1}
              />
            )}

            <text
              x={18}
              y={barCenterY}
              fontSize={12}
              fontWeight={550}
              fill={item.kept ? "var(--ws-color-text)" : "var(--ws-color-text-tertiary)"}
              className="font-mono"
            >
              #{item.rank + 1}
            </text>
            <text
              x={44}
              y={barCenterY}
              fontSize={12}
              fontWeight={item.rank === 0 ? 550 : 500}
              fill={
                !item.kept
                  ? "var(--ws-color-text-tertiary)"
                  : item.category === "tail"
                    ? "var(--ws-color-warning)"
                    : "var(--ws-color-text)"
              }
            >
              {item.token}
            </text>

            <rect
              x={padL}
              y={rowY}
              width={trackW}
              height={barH}
              rx={5}
              fill="var(--ws-color-surface-2)"
              stroke="var(--ws-color-border-secondary)"
              strokeWidth={1}
            />

            {!item.kept ? (
              <rect
                x={padL}
                y={rowY}
                width={rawW}
                height={barH}
                rx={5}
                fill="var(--ws-color-error-soft)"
                stroke="var(--ws-color-error)"
                strokeWidth={1.2}
                strokeDasharray="4 2"
              />
            ) : (
              <>
                {rawW > finalW + 2 || finalW > rawW + 2 ? (
                  <rect
                    x={padL}
                    y={rowY + 2}
                    width={rawW}
                    height={barH - 4}
                    rx={4}
                    fill="var(--ws-color-border)"
                    opacity={0.35}
                  />
                ) : null}
                <rect
                  x={padL}
                  y={rowY}
                  width={finalW}
                  height={barH}
                  rx={5}
                  fill={barColor}
                  opacity={0.92}
                />
              </>
            )}

            <text
              x={padL + trackW + 10}
              y={barCenterY}
              fontSize={12}
              fontWeight={550}
              fill={item.kept ? "var(--ws-color-text)" : "var(--ws-color-text-tertiary)"}
              className="font-mono"
            >
              {(item.finalProb * 100).toFixed(1)}%
            </text>

            <text
              x={svgW - 18}
              y={barCenterY}
              textAnchor="end"
              fontSize={12}
              fontWeight={550}
              fill={statusColor}
            >
              {formatCutBadge(item)}
            </text>
          </g>
        );
      })}

      {hasCutoff && (() => {
        const cutY = startY + keptCount * rowStep + (cutGap - 13) / 2;
        return (
          <g>
            <line
              x1={18}
              y1={cutY}
              x2={svgW - 18}
              y2={cutY}
              stroke="var(--ws-color-error)"
              strokeWidth={1.5}
              strokeDasharray="5 4"
            />
            <rect
              x={padL + trackW / 2 - 58}
              y={cutY - 9}
              width={116}
              height={18}
              rx={9}
              fill="var(--ws-color-surface)"
              stroke="var(--ws-color-error)"
              strokeWidth={1}
            />
            <text
              x={padL + trackW / 2}
              y={cutY + 4}
              textAnchor="middle"
              fontSize={12}
              fontWeight={550}
              fill="var(--ws-color-error)"
            >
              截断淘汰阈值线
            </text>
          </g>
        );
      })()}

      <text x={18} y={svgH - 12} fontSize={12} fill="var(--ws-color-text-tertiary)">
        深青=高频核心词 · 靛蓝=创意扩展词 · 琥珀=保留的长尾词 · 虚线红框=被 Top-K / Top-P 淘汰
      </text>
    </svg>
  );
};

/**
 * 2. 温度 T vs 分布熵 / Top-1 概率曲线 SVG
 */
export const TempEntropyCurveSvg: React.FC<{
  promptId: SamplingPromptId;
  temperature: number;
  topK: number;
  topP: number;
  onSelectTemp?: (temp: number) => void;
}> = ({ promptId, temperature, topK, topP, onSelectTemp }) => {
  const sweep = buildTempEntropySweep(promptId, topK, topP);
  const svgW = 580;
  const svgH = 276;
  const padL = 56;
  const padR = 26;
  const padT = 58;
  const padB = 48;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const toX = (t: number) => padL + ((t - 0.1) / 2.4) * plotW;
  const toY = (val: number) => padT + (1 - val) * plotH;

  const top1Path = sweep
    .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${toX(pt.temperature).toFixed(1)} ${toY(pt.top1Prob).toFixed(1)}`)
    .join(" ");
  const entPath = sweep
    .map(
      (pt, idx) =>
        `${idx === 0 ? "M" : "L"} ${toX(pt.temperature).toFixed(1)} ${toY(pt.normalizedEntropy).toFixed(1)}`,
    )
    .join(" ");

  const closestPt =
    sweep.reduce((best, cur) =>
      Math.abs(cur.temperature - temperature) < Math.abs(best.temperature - temperature) ? cur : best,
    ) ?? sweep[0];

  const curX = toX(closestPt.temperature);
  const top1Y = toY(closestPt.top1Prob);
  const entY = toY(closestPt.normalizedEntropy);
  const nearCross = Math.abs(top1Y - entY) < 26;
  const top1LabelY = nearCross ? Math.min(top1Y, entY) - 10 : top1Y - 10;
  const entLabelY = nearCross ? Math.max(top1Y, entY) + 18 : entY + 18;
  const anchorRight = curX > padL + plotW * 0.72;

  const xTicks = [0.1, 0.5, 1.0, 1.5, 2.0, 2.5];
  const yTicks = [0, 0.5, 1.0];

  return (
    <svg
      viewBox={`0 0 ${svgW} ${svgH}`}
      className="block h-auto w-full rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]"
      role="img"
      aria-label="温度系数与分布熵及Top1概率变化曲线"
    >
      <rect x={0} y={0} width={svgW} height={svgH} rx={12} fill="var(--ws-color-surface)" />

      <text x={18} y={22} fontSize={12} fontWeight={550} fill="var(--ws-color-text)">
        温度 T 对分布锐度与熵的影响曲线
      </text>
      <circle cx={344} cy={18} r={5} fill="var(--ws-color-primary)" />
      <text x={354} y={22} fontSize={12} fontWeight={500} fill="var(--ws-color-primary)">
        Top-1 最高概率
      </text>
      <circle cx={466} cy={18} r={5} fill="var(--ws-color-indigo)" />
      <text x={476} y={22} fontSize={12} fontWeight={500} fill="var(--ws-color-indigo)">
        归一化熵 H
      </text>

      {/* 背景区域分带 */}
      <rect x={padL} y={padT} width={plotW} height={plotH} fill="var(--ws-color-surface-2)" rx={4} />
      <rect x={toX(0.1)} y={padT} width={toX(0.35) - toX(0.1)} height={plotH} fill="var(--ws-color-info-soft)" />
      <rect x={toX(0.6)} y={padT} width={toX(1.1) - toX(0.6)} height={plotH} fill="var(--ws-color-primary-soft)" />
      <rect x={toX(1.8)} y={padT} width={toX(2.5) - toX(1.8)} height={plotH} fill="var(--ws-color-error-soft)" />

      <text x={toX(0.22)} y={padT - 7} textAnchor="middle" fontSize={12} fontWeight={500} fill="var(--ws-color-info)">
        稳健区
      </text>
      <text x={toX(0.85)} y={padT - 7} textAnchor="middle" fontSize={12} fontWeight={500} fill="var(--ws-color-primary)">
        灵动黄金区
      </text>
      <text x={toX(2.15)} y={padT - 7} textAnchor="middle" fontSize={12} fontWeight={500} fill="var(--ws-color-error)">
        发散高噪区
      </text>

      {/* 网格与刻度 */}
      {yTicks.map((yt) => {
        const yPos = toY(yt);
        return (
          <g key={`yt-${yt}`}>
            <line
              x1={padL}
              y1={yPos}
              x2={padL + plotW}
              y2={yPos}
              stroke="var(--ws-color-border-secondary)"
              strokeWidth={1}
            />
            <text
              x={padL - 8}
              y={yPos + 4}
              textAnchor="end"
              fontSize={12}
              fill="var(--ws-color-text-tertiary)"
              className="font-mono"
            >
              {Math.round(yt * 100)}%
            </text>
          </g>
        );
      })}

      {xTicks.map((xt) => {
        const xPos = toX(xt);
        const clickable = Boolean(onSelectTemp);
        return (
          <g
            key={`xt-${xt}`}
            onClick={() => onSelectTemp?.(xt)}
            className={clickable ? "cursor-pointer" : undefined}
          >
            <line
              x1={xPos}
              y1={padT + plotH}
              x2={xPos}
              y2={padT + plotH + 5}
              stroke="var(--ws-color-border)"
              strokeWidth={1}
            />
            <text
              x={xt === 0.1 ? xPos + 6 : xPos}
              y={padT + plotH + 20}
              textAnchor="middle"
              fontSize={12}
              fontWeight={Math.abs(xt - temperature) < 0.08 ? 550 : 500}
              fill={
                Math.abs(xt - temperature) < 0.08
                  ? "var(--ws-color-primary)"
                  : "var(--ws-color-text-tertiary)"
              }
              className="font-mono"
            >
              {xt.toFixed(1)}
            </text>
          </g>
        );
      })}

      <text x={padL + plotW / 2} y={svgH - 8} textAnchor="middle" fontSize={12} fill="var(--ws-color-text-secondary)">
        温度系数 Temperature (T){onSelectTemp ? "（点击刻度或曲线可跳转温度）" : ""}
      </text>

      {/* 曲线 */}
      <path d={top1Path} fill="none" stroke="var(--ws-color-primary)" strokeWidth={2.5} />
      <path d={entPath} fill="none" stroke="var(--ws-color-indigo)" strokeWidth={2.5} />

      {/* 当前 T 游标 */}
      <line
        x1={curX}
        y1={padT}
        x2={curX}
        y2={padT + plotH}
        stroke="var(--ws-color-text)"
        strokeWidth={1.5}
        strokeDasharray="4 3"
      />
      <circle cx={curX} cy={top1Y} r={5.5} fill="var(--ws-color-primary)" stroke="var(--ws-color-surface)" strokeWidth={2} />
      <circle cx={curX} cy={entY} r={5.5} fill="var(--ws-color-indigo)" stroke="var(--ws-color-surface)" strokeWidth={2} />

      <text
        x={anchorRight ? curX - 10 : curX + 10}
        y={Math.max(padT + 14, top1LabelY)}
        textAnchor={anchorRight ? "end" : "start"}
        fontSize={12}
        fontWeight={550}
        fill="var(--ws-color-primary)"
        stroke="var(--ws-color-surface)"
        strokeWidth={4}
        paintOrder="stroke"
        className="font-mono"
      >
        Top1 {(closestPt.top1Prob * 100).toFixed(0)}%
      </text>
      <text
        x={anchorRight ? curX - 10 : curX + 10}
        y={Math.min(padT + plotH - 8, entLabelY)}
        textAnchor={anchorRight ? "end" : "start"}
        fontSize={12}
        fontWeight={550}
        fill="var(--ws-color-indigo)"
        stroke="var(--ws-color-surface)"
        strokeWidth={4}
        paintOrder="stroke"
        className="font-mono"
      >
        熵 {closestPt.normalizedEntropy.toFixed(2)}
      </text>

      {/* 交互点击热区 */}
      {onSelectTemp && (
        <rect
          x={padL}
          y={padT}
          width={plotW}
          height={plotH}
          fill="transparent"
          className="cursor-crosshair"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.width <= 0) return;
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            const nextT = Math.max(0.1, Math.min(2.5, Number((0.1 + ratio * 2.4).toFixed(1))));
            onSelectTemp(nextT);
          }}
        />
      )}
    </svg>
  );
};

/**
 * 3. 自回归 4 步文字接龙概率树 SVG（展示每步如何抽签及贪心 vs 温度分支）
 */
export const GreedyVsSampleTreeSvg: React.FC<{
  continuation: ContinuationResult;
}> = ({ continuation }) => {
  const svgW = 640;
  const svgH = 264;
  const colPositions = [24, 178, 332, 486];
  const boxW = 130;

  const badgeText = continuation.hasTailToken
    ? "⚠ 混入荒诞长尾词"
    : continuation.temperature <= 0.3
      ? "🔒 低温锁定高概率主干"
      : "✨ 灵动合理接龙";
  const badgeColor = continuation.hasTailToken
    ? "var(--ws-color-error)"
    : continuation.temperature <= 0.3
      ? "var(--ws-color-info)"
      : "var(--ws-color-primary)";

  return (
    <svg
      viewBox={`0 0 ${svgW} ${svgH}`}
      className="block h-auto w-full rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]"
      role="img"
      aria-label="4步自回归文字接龙抽签树"
    >
      <rect x={0} y={0} width={svgW} height={svgH} rx={12} fill="var(--ws-color-surface)" />

      <text x={18} y={24} fontSize={12} fontWeight={550} fill="var(--ws-color-text)">
        4 步文字接龙抽签轨迹（T={continuation.temperature.toFixed(1)} · Seed #{continuation.seed}）
      </text>
      <text x={svgW - 18} y={24} textAnchor="end" fontSize={12} fontWeight={550} fill={badgeColor}>
        {badgeText}
      </text>

      {continuation.steps.map((st, idx) => {
        const colX = colPositions[idx];
        const centerX = colX + boxW / 2;
        const chosenFill =
          st.chosen.category === "tail"
            ? "var(--ws-color-error)"
            : st.chosen.category === "creative"
              ? "var(--ws-color-indigo)"
              : "var(--ws-color-primary)";

        const nextX = idx < 3 ? colPositions[idx + 1] : null;
        const displayToken =
          st.chosen.token.length > 7 ? `${st.chosen.token.slice(0, 6)}…` : st.chosen.token;

        return (
          <g key={`step-${st.stepIndex}`}>
            {nextX !== null && (
              <line
                x1={colX + boxW}
                y1={80}
                x2={nextX - 4}
                y2={80}
                stroke="var(--ws-color-primary)"
                strokeWidth={2}
                strokeDasharray="4 2"
              />
            )}

            <text
              x={centerX}
              y={50}
              textAnchor="middle"
              fontSize={12}
              fontWeight={550}
              fill="var(--ws-color-text-secondary)"
            >
              第 {st.stepIndex} 步抽签
            </text>

            <rect x={colX} y={60} width={boxW} height={40} rx={8} fill={chosenFill} />
            <text
              x={centerX}
              y={84}
              textAnchor="middle"
              fontSize={12}
              fontWeight={550}
              fill="var(--ws-color-surface)"
            >
              {displayToken}
            </text>

            <text
              x={centerX}
              y={116}
              textAnchor="middle"
              fontSize={12}
              fontWeight={500}
              fill="var(--ws-color-text-secondary)"
              className="font-mono"
            >
              选中 {(st.chosen.finalProb * 100).toFixed(0)}%
            </text>

            {st.topCandidates.map((cand, cIdx) => {
              const rowY = 132 + cIdx * 34;
              const isPicked = cand.index === st.chosen.index;
              const shortCand =
                cand.token.length > 5 ? `${cand.token.slice(0, 4)}…` : cand.token;

              return (
                <g key={`c-${st.stepIndex}-${cand.index}`}>
                  <rect
                    x={colX + 4}
                    y={rowY}
                    width={boxW - 8}
                    height={26}
                    rx={6}
                    fill={isPicked ? "var(--ws-color-primary-soft)" : "var(--ws-color-surface-2)"}
                    stroke={isPicked ? "var(--ws-color-primary)" : "var(--ws-color-border-secondary)"}
                    strokeWidth={1}
                  />
                  <text
                    x={colX + 12}
                    y={rowY + 17}
                    fontSize={12}
                    fontWeight={isPicked ? 550 : 500}
                    fill={isPicked ? "var(--ws-color-primary)" : "var(--ws-color-text-secondary)"}
                  >
                    {isPicked ? "★ " : ""}
                    {shortCand}
                  </text>
                  <text
                    x={colX + boxW - 10}
                    y={rowY + 17}
                    textAnchor="end"
                    fontSize={12}
                    fill="var(--ws-color-text-tertiary)"
                    className="font-mono"
                  >
                    {(cand.finalProb * 100).toFixed(0)}%
                  </text>
                </g>
              );
            })}
          </g>
        );
      })}

      <text x={18} y={svgH - 10} fontSize={12} fill="var(--ws-color-text-tertiary)">
        实心主干=本轮实际选词 · 下方列表=该步前 3 候选概率（★ 表示中签分支）
      </text>
    </svg>
  );
};

/**
 * 4. Top-K 固定名额 vs Top-P 自适应核采样对比图 SVG
 */
export const NucleusCompareSvg: React.FC<{
  topK: number;
  topP: number;
}> = ({ topK, topP }) => {
  const svgW = 600;
  const svgH = 248;
  const scenarios = [
    {
      title: "场景 A · 独大分布（模型极笃定）",
      probs: [0.92, 0.04, 0.02, 0.01, 0.01],
      labels: ["5", "5.0", "大约", "7", "西瓜"],
      startX: 20,
    },
    {
      title: "场景 B · 平缓分布（多词势均力敌）",
      probs: [0.28, 0.25, 0.22, 0.16, 0.09],
      labels: ["点名", "分发", "调试", "广播", "巡航"],
      startX: 312,
    },
  ];

  const computeKeepCountP = (probs: number[], p: number) => {
    let cum = 0;
    let count = 0;
    for (let i = 0; i < probs.length; i += 1) {
      if (i === 0 || cum < p - 1e-9) {
        count += 1;
        cum += probs[i];
      } else {
        break;
      }
    }
    return count;
  };

  return (
    <svg
      viewBox={`0 0 ${svgW} ${svgH}`}
      className="block h-auto w-full rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]"
      role="img"
      aria-label="Top-K 与 Top-P 核采样自适应能力对比"
    >
      <rect x={0} y={0} width={svgW} height={svgH} rx={12} fill="var(--ws-color-surface)" />

      {scenarios.map((sc) => {
        const keepK = Math.min(sc.probs.length, Math.max(1, topK));
        const keepP = computeKeepCountP(sc.probs, topP);
        const panelW = 268;
        const barAreaH = 112;
        const baseY = 178;
        const slotW = 48;
        const barW = 28;

        return (
          <g key={sc.title}>
            <rect
              x={sc.startX}
              y={14}
              width={panelW}
              height={svgH - 28}
              rx={10}
              fill="var(--ws-color-surface-2)"
              stroke="var(--ws-color-border-secondary)"
            />
            <text
              x={sc.startX + 14}
              y={36}
              fontSize={12}
              fontWeight={550}
              fill="var(--ws-color-text)"
            >
              {sc.title}
            </text>
            <text
              x={sc.startX + 14}
              y={54}
              fontSize={12}
              fontWeight={500}
              fill="var(--ws-color-primary)"
              className="font-mono"
            >
              Top-K={topK} 留 {keepK} 词 · Top-P={topP.toFixed(2)} 留 {keepP} 词
            </text>

            {sc.probs.map((prob, idx) => {
              const bx = sc.startX + 16 + idx * slotW;
              const bh = Math.max(6, prob * barAreaH);
              const by = baseY - bh;
              const inP = idx < keepP;
              const inK = idx < keepK;

              return (
                <g key={`${sc.title}-${idx}`}>
                  <rect
                    x={bx}
                    y={by}
                    width={barW}
                    height={bh}
                    rx={4}
                    fill={inP ? "var(--ws-color-primary)" : inK ? "var(--ws-color-warning)" : "var(--ws-color-border)"}
                    opacity={inP || inK ? 0.9 : 0.45}
                  />
                  <text
                    x={bx + barW / 2}
                    y={by - 5}
                    textAnchor="middle"
                    fontSize={12}
                    fontWeight={550}
                    fill="var(--ws-color-text-secondary)"
                    className="font-mono"
                  >
                    {Math.round(prob * 100)}%
                  </text>
                  <text
                    x={bx + barW / 2}
                    y={baseY + 18}
                    textAnchor="middle"
                    fontSize={12}
                    fill="var(--ws-color-text)"
                  >
                    {sc.labels[idx]}
                  </text>
                </g>
              );
            })}

            <text
              x={sc.startX + 14}
              y={svgH - 22}
              fontSize={12}
              fill="var(--ws-color-text-tertiary)"
            >
              {keepP === 1
                ? "核采样果断只留 1 词，避免塞进干扰词"
                : `核采样动态保留前 ${keepP} 词维持创意`}
            </text>
          </g>
        );
      })}
    </svg>
  );
};
