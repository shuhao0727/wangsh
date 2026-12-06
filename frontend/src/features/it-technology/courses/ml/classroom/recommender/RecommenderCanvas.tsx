/**
 * 第 10 课《协同过滤推荐系统》SVG 可视化组件
 *
 * C1 玉露清岚：颜色全部使用 --ws-color-* 语义 token，字号不小于 12px，
 * 布局使用 viewBox 自适应，不写任意 px 的 Tailwind 类。
 */

import React, { useId } from "react";
import { cn } from "@/lib/utils";
import { MathFormula } from "../../../../classroom/MathFormula";
import {
  REC_CATEGORY_META,
  REC_ITEMS,
  type MetricPair,
  type RecContribution,
  type RecPrediction,
  type RecUser,
} from "./recommenderEngine";

const MATRIX_W = 620;
const MATRIX_PAD_L = 96;
const MATRIX_PAD_R = 12;
const MATRIX_TOP = 72;
const MATRIX_ROW_H = 28;
const MATRIX_BOTTOM = 38;

export interface MatrixRow {
  id: string;
  name: string;
  persona: string;
  ratings: readonly (number | null)[];
}

export interface RatingMatrixHeatmapSvgProps {
  users: readonly RecUser[];
  currentRatings?: readonly (number | null)[];
  currentName?: string;
  selectedCell?: { rowId: string; itemIndex: number } | null;
  onSelectCell?: (rowId: string, itemIndex: number) => void;
  highlightRowId?: string;
  title?: string;
  subtitle?: string;
  showColdColumn?: boolean;
}

function ratingFill(rating: number | null): { fill: string; opacity: number; text: string } {
  if (rating === null) {
    return {
      fill: "var(--ws-color-surface-2)",
      opacity: 1,
      text: "—",
    };
  }
  return {
    fill: "var(--ws-color-primary)",
    opacity: 0.08 + (Math.max(1, Math.min(5, rating)) - 1) * 0.13,
    text: `${rating}`,
  };
}

export const RatingMatrixHeatmapSvg: React.FC<RatingMatrixHeatmapSvgProps> = ({
  users,
  currentRatings,
  currentName = "你",
  selectedCell = null,
  onSelectCell,
  highlightRowId,
  title = "用户 × 物品评分矩阵",
  subtitle = "颜色越深评分越高；灰色横线表示未评分。最后一列是天文学观测夜，暂时没有任何评分。",
  showColdColumn = true,
}) => {
  const titleId = useId();
  const rows: MatrixRow[] = currentRatings
    ? [
        {
          id: "YOU",
          name: currentName,
          persona: "当前用户",
          ratings: currentRatings,
        },
        ...users,
      ]
    : [...users];
  const cellW =
    (MATRIX_W - MATRIX_PAD_L - MATRIX_PAD_R) / REC_ITEMS.length;
  const height = MATRIX_TOP + rows.length * MATRIX_ROW_H + MATRIX_BOTTOM;
  const coldStartColumnEmpty = users.every(
    (user) => user.ratings[REC_ITEMS.length - 1] === null,
  );

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-[var(--ws-color-text)]">{title}</div>
          <p className="m-0 mt-0.5 text-xs leading-relaxed text-[var(--ws-color-text-tertiary)]">
            {subtitle}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ws-color-text-tertiary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--ws-color-primary)] opacity-20" />
            低分
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--ws-color-primary)] opacity-70" />
            高分
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--ws-color-surface-2)]" />
            未评分
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${MATRIX_W} ${height}`}
        role="img"
        aria-labelledby={titleId}
        className="h-auto w-full"
      >
        <title id={titleId}>{title}</title>
        <rect
          x={0}
          y={0}
          width={MATRIX_W}
          height={height}
          rx={10}
          fill="var(--ws-color-surface)"
        />

        {REC_ITEMS.map((item, itemIndex) => {
          const x = MATRIX_PAD_L + itemIndex * cellW + cellW / 2;
          const isCold = itemIndex === REC_ITEMS.length - 1;
          return (
            <g key={`col-${item.key}`}>
              <text
                x={x}
                y={MATRIX_TOP - 28}
                textAnchor="end"
                fontSize={12}
                fill={
                  isCold
                    ? "var(--ws-color-warning)"
                    : "var(--ws-color-text-secondary)"
                }
                transform={`rotate(-38 ${x} ${MATRIX_TOP - 28})`}
              >
                {item.shortTitle}
              </text>
              {isCold && showColdColumn && coldStartColumnEmpty && (
                <rect
                  x={MATRIX_PAD_L + itemIndex * cellW + 1}
                  y={MATRIX_TOP - 4}
                  width={cellW - 2}
                  height={rows.length * MATRIX_ROW_H + 8}
                  rx={4}
                  fill="none"
                  stroke="var(--ws-color-warning)"
                  strokeWidth={1.4}
                  strokeDasharray="4 4"
                />
              )}
            </g>
          );
        })}

        {rows.map((row, rowIndex) => {
          const y = MATRIX_TOP + rowIndex * MATRIX_ROW_H;
          const highlighted =
            row.id === "YOU" || row.id === highlightRowId;
          return (
            <g key={`row-${row.id}`}>
              <text
                x={MATRIX_PAD_L - 10}
                y={y + MATRIX_ROW_H / 2 + 4}
                textAnchor="end"
                fontSize={12}
                fontWeight={highlighted ? 700 : 500}
                fill={
                  highlighted
                    ? "var(--ws-color-primary)"
                    : "var(--ws-color-text-secondary)"
                }
              >
                {row.id === "YOU" ? `${row.name}（我）` : `${row.id} ${row.name}`}
              </text>
              {REC_ITEMS.map((item, itemIndex) => {
                const rating = row.ratings[itemIndex] ?? null;
                const color = ratingFill(rating);
                const selected =
                  selectedCell?.rowId === row.id &&
                  selectedCell.itemIndex === itemIndex;
                const clickable = Boolean(onSelectCell);
                return (
                  <g
                    key={`${row.id}-${item.key}`}
                    role={clickable ? "button" : undefined}
                    tabIndex={clickable ? 0 : undefined}
                    aria-label={`${row.name} 对 ${item.title} 的评分 ${rating ?? "未评分"}`}
                    onClick={
                      clickable
                        ? () => onSelectCell?.(row.id, itemIndex)
                        : undefined
                    }
                    onKeyDown={
                      clickable
                        ? (event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              onSelectCell?.(row.id, itemIndex);
                            }
                          }
                        : undefined
                    }
                    className={clickable ? "cursor-pointer" : undefined}
                  >
                    <rect
                      x={MATRIX_PAD_L + itemIndex * cellW + 1}
                      y={y + 1}
                      width={cellW - 2}
                      height={MATRIX_ROW_H - 2}
                      rx={3}
                      fill={
                        highlighted && rating !== null
                          ? "var(--ws-color-primary)"
                          : color.fill
                      }
                      fillOpacity={
                        highlighted && rating !== null
                          ? Math.min(0.8, color.opacity + 0.12)
                          : color.opacity
                      }
                      stroke={
                        selected
                          ? "var(--ws-color-indigo)"
                          : highlighted
                            ? "var(--ws-color-primary-light)"
                            : "var(--ws-color-border-secondary)"
                      }
                      strokeWidth={selected ? 2 : 1}
                    />
                    <text
                      x={MATRIX_PAD_L + itemIndex * cellW + cellW / 2}
                      y={y + MATRIX_ROW_H / 2 + 4}
                      textAnchor="middle"
                      fontSize={12}
                      fontWeight={rating !== null && rating >= 4 ? 700 : 500}
                      fill={
                        rating === null
                          ? "var(--ws-color-text-tertiary)"
                          : "var(--ws-color-text)"
                      }
                    >
                      {color.text}
                    </text>
                    <title>
                      {`${row.name} · ${item.title} · ${rating === null ? "未评分" : `${rating} 分`}`}
                    </title>
                  </g>
                );
              })}
            </g>
          );
        })}

        {showColdColumn && coldStartColumnEmpty && (
          <text
            x={
              MATRIX_PAD_L +
              (REC_ITEMS.length - 0.5) * cellW
            }
            y={height - 12}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-warning)"
          >
            冷启动
          </text>
        )}

        <text
          x={MATRIX_PAD_L}
          y={height - 12}
          fontSize={12}
          fill="var(--ws-color-text-tertiary)"
        >
          每一行是一位同学的兴趣评分；同一列是同一件作品。
        </text>
      </svg>
    </div>
  );
};

/* ────────────────────────────── 口味向量夹角 ────────────────────────────── */

interface VectorPoint {
  label: string;
  sciFi: number;
  sports: number;
  color: string;
}

export interface TasteVectorAngleSvgProps {
  current: VectorPoint;
  neighbor: VectorPoint;
  title?: string;
}

const VEC_W = 520;
const VEC_H = 312;
const VEC_PAD_L = 56;
const VEC_PAD_R = 44;
const VEC_PAD_T = 24;
const VEC_PAD_B = 50;

function vectorPoint(value: number): number {
  return Math.min(5, Math.max(0, value));
}

export const TasteVectorAngleSvg: React.FC<TasteVectorAngleSvgProps> = ({
  current,
  neighbor,
  title = "把口味画成向量：夹角越小，兴趣越接近",
}) => {
  const titleId = useId();
  const innerW = VEC_W - VEC_PAD_L - VEC_PAD_R;
  const innerH = VEC_H - VEC_PAD_T - VEC_PAD_B;
  const originX = VEC_PAD_L;
  const originY = VEC_H - VEC_PAD_B;
  const xOf = (value: number) => originX + (vectorPoint(value) / 5) * innerW;
  const yOf = (value: number) => originY - (vectorPoint(value) / 5) * innerH;

  const cX = xOf(current.sciFi);
  const cY = yOf(current.sports);
  const nX = xOf(neighbor.sciFi);
  const nY = yOf(neighbor.sports);
  const cLen = Math.hypot(current.sciFi, current.sports);
  const nLen = Math.hypot(neighbor.sciFi, neighbor.sports);
  const cosine2d =
    cLen > 0 && nLen > 0
      ? (current.sciFi * neighbor.sciFi + current.sports * neighbor.sports) /
        (cLen * nLen)
      : 0;
  const angle = (Math.acos(Math.min(1, Math.max(-1, cosine2d))) * 180) / Math.PI;
  const currentNearRight = cX > VEC_W - VEC_PAD_R - 46;
  const neighborNearRight = nX > VEC_W - VEC_PAD_R - 58;
  const chordMidX = (cX + nX) / 2;
  const chordMidY = (cY + nY) / 2;
  const chordNearRight = chordMidX > VEC_W - VEC_PAD_R - 72;
  const endpointsClose = Math.hypot(cX - nX, cY - nY) < 28;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-xs font-semibold text-[var(--ws-color-text)]">{title}</div>
        <div className="font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)]">
          2D 切片 <MathFormula tex={`\\cos\\theta = ${cosine2d.toFixed(3)}`} /> · 夹角 {angle.toFixed(1)}°
        </div>
      </div>
      <svg
        viewBox={`0 0 ${VEC_W} ${VEC_H}`}
        role="img"
        aria-labelledby={titleId}
        className="h-auto w-full"
      >
        <title id={titleId}>{title}</title>
        <rect
          x={0}
          y={0}
          width={VEC_W}
          height={VEC_H}
          rx={8}
          fill="var(--ws-color-surface)"
        />
        {[1, 2, 3, 4, 5].map((tick) => (
          <g key={`vec-tick-${tick}`}>
            <line
              x1={xOf(tick)}
              y1={originY}
              x2={xOf(tick)}
              y2={originY + 4}
              stroke="var(--ws-color-border-secondary)"
            />
            <line
              x1={originX - 4}
              y1={yOf(tick)}
              x2={originX}
              y2={yOf(tick)}
              stroke="var(--ws-color-border-secondary)"
            />
            <text
              x={xOf(tick)}
              y={originY + 18}
              textAnchor="middle"
              fontSize={12}
              fill="var(--ws-color-text-tertiary)"
              className="font-mono"
            >
              {tick}
            </text>
            <text
              x={originX - 8}
              y={yOf(tick) + 4}
              textAnchor="end"
              fontSize={12}
              fill="var(--ws-color-text-tertiary)"
              className="font-mono"
            >
              {tick}
            </text>
          </g>
        ))}
        <line
          x1={originX}
          y1={originY}
          x2={VEC_W - VEC_PAD_R}
          y2={originY}
          stroke="var(--ws-color-border-strong)"
          strokeWidth={1.2}
        />
        <line
          x1={originX}
          y1={originY}
          x2={originX}
          y2={VEC_PAD_T}
          stroke="var(--ws-color-border-strong)"
          strokeWidth={1.2}
        />
        <text
          x={VEC_W - VEC_PAD_R}
          y={originY + 34}
          textAnchor="end"
          fontSize={12}
          fill="var(--ws-color-text-secondary)"
        >
          科幻偏好 →
        </text>
        <text
          x={originX + 8}
          y={VEC_PAD_T + 10}
          fontSize={12}
          fill="var(--ws-color-text-secondary)"
        >
          ↑ 运动偏好
        </text>

        <line
          x1={originX}
          y1={originY}
          x2={cX}
          y2={cY}
          stroke={current.color}
          strokeWidth={3}
          strokeLinecap="round"
        />
        <circle cx={cX} cy={cY} r={5} fill={current.color} />
        <text
          x={currentNearRight ? cX - 8 : cX + 8}
          y={cY - 8}
          textAnchor={currentNearRight ? "end" : "start"}
          fontSize={12}
          fontWeight={700}
          fill={current.color}
          stroke="var(--ws-color-surface)"
          strokeWidth={3.5}
          strokeLinejoin="round"
          paintOrder="stroke"
        >
          {current.label}
        </text>

        <line
          x1={originX}
          y1={originY}
          x2={nX}
          y2={nY}
          stroke={neighbor.color}
          strokeWidth={3}
          strokeLinecap="round"
        />
        <circle cx={nX} cy={nY} r={5} fill={neighbor.color} />
        <text
          x={neighborNearRight ? nX - 8 : nX + 8}
          y={endpointsClose && Math.abs(cY - nY) < 20 ? nY + 16 : nY - 8}
          textAnchor={neighborNearRight ? "end" : "start"}
          fontSize={12}
          fontWeight={700}
          fill={neighbor.color}
          stroke="var(--ws-color-surface)"
          strokeWidth={3.5}
          strokeLinejoin="round"
          paintOrder="stroke"
        >
          {neighbor.label}
        </text>

        <line
          x1={cX}
          y1={cY}
          x2={nX}
          y2={nY}
          stroke="var(--ws-color-text-tertiary)"
          strokeWidth={1.2}
          strokeDasharray="4 4"
        />
        <text
          x={chordNearRight ? chordMidX - 8 : chordMidX + 8}
          y={chordMidY - 6}
          textAnchor={chordNearRight ? "end" : "start"}
          fontSize={12}
          fill="var(--ws-color-text-tertiary)"
          stroke="var(--ws-color-surface)"
          strokeWidth={3.5}
          strokeLinejoin="round"
          paintOrder="stroke"
        >
          夹角 θ = {angle.toFixed(0)}°
        </text>
      </svg>
      <p className="m-0 text-xs leading-relaxed text-[var(--ws-color-text-tertiary)]">
        科幻 × 运动二维切片用于直观观察夹角；真实相似度由全部 11 件作品计算。
      </p>
    </div>
  );
};

/* ────────────────────────────── 邻居贡献图 ────────────────────────────── */

interface NeighborContributionSvgProps {
  prediction: RecPrediction;
  itemTitle: string;
  title?: string;
  maxContributions?: number;
}

const CONTRIB_W = 540;
const CONTRIB_PAD_L = 92;
const CONTRIB_PAD_R = 82;
const CONTRIB_TOP = 44;
const CONTRIB_ROW_H = 34;
const CONTRIB_BOTTOM = 34;

export const NeighborContributionSvg: React.FC<NeighborContributionSvgProps> = ({
  prediction,
  itemTitle,
  title = "相似邻居的评分如何加权成你的预测",
  maxContributions = 6,
}) => {
  const titleId = useId();
  const contributions: RecContribution[] = prediction.contributions.slice(
    0,
    maxContributions,
  );
  const height = CONTRIB_TOP + Math.max(1, contributions.length) * CONTRIB_ROW_H + CONTRIB_BOTTOM;
  const innerW = CONTRIB_W - CONTRIB_PAD_L - CONTRIB_PAD_R;
  const xOfRating = (rating: number) =>
    CONTRIB_PAD_L + ((Math.max(1, Math.min(5, rating)) - 1) / 4) * innerW;
  const maxWeight = Math.max(
    1e-6,
    ...contributions.map((contribution) => contribution.weight),
  );
  const predictionX =
    prediction.predicted === null ? null : xOfRating(prediction.predicted);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-xs font-semibold text-[var(--ws-color-text)]">
          {title} · 《{itemTitle}》
        </div>
        <div className="font-mono text-xs tabular-nums text-[var(--ws-color-primary)]">
          加权预测 {prediction.predicted?.toFixed(2) ?? "—"} 分
        </div>
      </div>
      <svg
        viewBox={`0 0 ${CONTRIB_W} ${height}`}
        role="img"
        aria-labelledby={titleId}
        className="h-auto w-full"
      >
        <title id={titleId}>{title}</title>
        <rect
          x={0}
          y={0}
          width={CONTRIB_W}
          height={height}
          rx={8}
          fill="var(--ws-color-surface)"
        />
        {[1, 2, 3, 4, 5].map((tick) => (
          <g key={`contrib-axis-${tick}`}>
            <line
              x1={xOfRating(tick)}
              y1={CONTRIB_TOP - 8}
              x2={xOfRating(tick)}
              y2={height - CONTRIB_BOTTOM}
              stroke="var(--ws-color-border-secondary)"
              strokeWidth={1}
            />
            <text
              x={xOfRating(tick)}
              y={height - 12}
              textAnchor="middle"
              fontSize={12}
              fill="var(--ws-color-text-tertiary)"
              className="font-mono"
            >
              {tick}★
            </text>
          </g>
        ))}

        {contributions.length === 0 && (
          <text
            x={CONTRIB_W / 2}
            y={CONTRIB_TOP + 28}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            没有邻居给这部作品评过分，系统退回全站平均分。
          </text>
        )}

        {contributions.map((contribution, index) => {
          const y = CONTRIB_TOP + index * CONTRIB_ROW_H;
          const barH = 8;
          const barY = y + 10;
          const ratingX = xOfRating(contribution.rating);
          const weightPct = Math.max(
            0.12,
            Math.min(1, contribution.weight / maxWeight),
          );
          return (
            <g key={`${contribution.label}-${index}`}>
              <text
                x={CONTRIB_PAD_L - 10}
                y={y + 18}
                textAnchor="end"
                fontSize={12}
                fill="var(--ws-color-text-secondary)"
              >
                {contribution.label}
              </text>
              <rect
                x={CONTRIB_PAD_L}
                y={barY}
                width={innerW}
                height={barH}
                rx={4}
                fill="var(--ws-color-surface-2)"
              />
              <rect
                x={CONTRIB_PAD_L}
                y={barY}
                width={Math.max(0, ratingX - CONTRIB_PAD_L)}
                height={barH}
                rx={4}
                fill="var(--ws-color-primary)"
                fillOpacity={0.16 + 0.55 * weightPct}
              />
              <circle
                cx={ratingX}
                cy={barY + barH / 2}
                r={5}
                fill="var(--ws-color-primary)"
                stroke="var(--ws-color-surface)"
                strokeWidth={1.5}
              />
              <text
                x={CONTRIB_W - 8}
                y={y + 16}
                textAnchor="end"
                fontSize={12}
                fill="var(--ws-color-text-secondary)"
                className="font-mono"
              >
                {contribution.rating} 分 × {contribution.similarity.toFixed(2)}
              </text>
            </g>
          );
        })}

        {predictionX !== null && (
          <g>
            <line
              x1={predictionX}
              y1={CONTRIB_TOP - 18}
              x2={predictionX}
              y2={height - CONTRIB_BOTTOM}
              stroke="var(--ws-color-indigo)"
              strokeWidth={2}
              strokeDasharray="4 3"
            />
            <text
              x={predictionX + 6}
              y={CONTRIB_TOP - 20}
              fontSize={12}
              fontWeight={700}
              fill="var(--ws-color-indigo)"
            >
              预测 {prediction.predicted?.toFixed(2)}
            </text>
          </g>
        )}
      </svg>
      <p className="m-0 text-xs leading-relaxed text-[var(--ws-color-text-tertiary)]">
        圆点为邻居对《{itemTitle}》的评分，颜色深浅代表相似度权重，紫色虚线为加权预测值。
      </p>
    </div>
  );
};

/* ────────────────────────────── 相似度度量对比 ────────────────────────────── */

interface MetricComparisonSvgProps {
  pairs: readonly MetricPair[];
  selectedUserId: string;
  onSelectUser: (userId: string) => void;
}

const METRIC_W = 560;
const METRIC_H = 260;
const METRIC_PAD_L = 48;
const METRIC_PAD_R = 16;
const METRIC_PAD_T = 24;
const METRIC_PAD_B = 44;

const METRIC_SERIES: Array<{
  key: "cosine" | "pearson" | "jaccard";
  label: string;
  color: string;
}> = [
  { key: "cosine", label: "余弦", color: "var(--ws-color-primary)" },
  { key: "pearson", label: "Pearson", color: "var(--ws-color-indigo)" },
  { key: "jaccard", label: "Jaccard", color: "var(--ws-color-warning)" },
];

export const MetricComparisonSvg: React.FC<MetricComparisonSvgProps> = ({
  pairs,
  selectedUserId,
  onSelectUser,
}) => {
  const titleId = useId();
  const innerW = METRIC_W - METRIC_PAD_L - METRIC_PAD_R;
  const innerH = METRIC_H - METRIC_PAD_T - METRIC_PAD_B;
  const groupW = innerW / Math.max(1, pairs.length);
  const barW = Math.min(28, (groupW - 18) / 3);
  const zeroY = METRIC_PAD_T + innerH / 2;
  const yOf = (value: number) =>
    zeroY - (Math.max(-1, Math.min(1, value)) * innerH) / 2;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-xs font-semibold text-[var(--ws-color-text)]">
          同一批共同评分，三种度量给出的相似度
        </div>
        <div className="flex flex-wrap gap-2 text-xs text-[var(--ws-color-text-tertiary)]">
          {METRIC_SERIES.map((series) => (
            <span key={series.key} className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: series.color }}
              />
              {series.label}
            </span>
          ))}
        </div>
      </div>
      <svg
        viewBox={`0 0 ${METRIC_W} ${METRIC_H}`}
        role="img"
        aria-labelledby={titleId}
        className="h-auto w-full"
      >
        <title id={titleId}>三种相似度度量对比</title>
        <rect
          x={0}
          y={0}
          width={METRIC_W}
          height={METRIC_H}
          rx={8}
          fill="var(--ws-color-surface)"
        />
        {[-1, -0.5, 0, 0.5, 1].map((tick) => (
          <g key={`metric-tick-${tick}`}>
            <line
              x1={METRIC_PAD_L}
              y1={yOf(tick)}
              x2={METRIC_W - METRIC_PAD_R}
              y2={yOf(tick)}
              stroke={
                tick === 0
                  ? "var(--ws-color-border-strong)"
                  : "var(--ws-color-border-secondary)"
              }
            />
            <text
              x={METRIC_PAD_L - 6}
              y={yOf(tick) + 4}
              textAnchor="end"
              fontSize={12}
              fill="var(--ws-color-text-tertiary)"
              className="font-mono"
            >
              {tick.toFixed(1)}
            </text>
          </g>
        ))}

        {pairs.map((pair, pairIndex) => {
          const groupX = METRIC_PAD_L + pairIndex * groupW;
          const selected = pair.userId === selectedUserId;
          return (
            <g
              key={pair.userId}
              role="button"
              tabIndex={0}
              aria-label={`选择 ${pair.name}`}
              onClick={() => onSelectUser(pair.userId)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelectUser(pair.userId);
                }
              }}
              className="cursor-pointer"
            >
              <rect
                x={groupX + 2}
                y={METRIC_PAD_T}
                width={groupW - 4}
                height={innerH}
                rx={4}
                fill={selected ? "var(--ws-color-primary-soft)" : "transparent"}
              />
              {METRIC_SERIES.map((series, seriesIndex) => {
                const value = pair[series.key];
                const x = groupX + 8 + seriesIndex * barW;
                const y = value >= 0 ? yOf(value) : zeroY;
                const height = Math.max(1, Math.abs(yOf(value) - zeroY));
                return (
                  <g key={series.key}>
                    <rect
                      x={x}
                      y={y}
                      width={barW - 4}
                      height={height}
                      rx={2.5}
                      fill={series.color}
                      fillOpacity={selected ? 0.9 : 0.55}
                    >
                      <title>
                        {`${pair.name} · ${series.label} ${value.toFixed(3)}`}
                      </title>
                    </rect>
                  </g>
                );
              })}
              <text
                x={groupX + groupW / 2}
                y={METRIC_H - 16}
                textAnchor="middle"
                fontSize={12}
                fontWeight={selected ? 700 : 500}
                fill={
                  selected
                    ? "var(--ws-color-primary)"
                    : "var(--ws-color-text-secondary)"
                }
              >
                {pair.name}
              </text>
              <text
                x={groupX + groupW / 2}
                y={METRIC_H - 2}
                textAnchor="middle"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
                className="font-mono"
              >
                共同 {pair.sharedCount} 项
              </text>
            </g>
          );
        })}
      </svg>
      <div className="grid gap-1 text-xs sm:grid-cols-3">
        {pairs.map((pair) => (
          <div
            key={`metric-values-${pair.userId}`}
            className={cn(
              "rounded px-2 py-1 text-center",
              pair.userId === selectedUserId
                ? "bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-text)]"
                : "bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
            )}
          >
            <span className="mr-1 text-[var(--ws-color-text)]">{pair.name}</span>
            <span className="font-mono tabular-nums">
              余弦 {pair.cosine.toFixed(2)} · Pearson {pair.pearson.toFixed(2)} · Jaccard {pair.jaccard.toFixed(2)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const RecommendationReasonBadge: React.FC<{
  prediction: RecPrediction;
  className?: string;
}> = ({ prediction, className }) => {
  const top = [...prediction.contributions].sort(
    (a, b) => b.weight * Math.abs(b.centeredRating) - a.weight * Math.abs(a.centeredRating),
  )[0];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded px-1.5 py-0.5 text-xs",
        prediction.fallback
          ? "bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]"
          : "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]",
        className,
      )}
    >
      {prediction.fallback
        ? "邻居评分不足，退回全站均分"
        : top
          ? `${top.label} 给了 ${top.rating} 分`
          : "根据相似邻居加权"}
    </span>
  );
};

export const CategoryTag: React.FC<{ category: RecItemCategory }> = ({
  category,
}) => (
  <span
    className="rounded px-1.5 py-0.5 text-xs font-medium"
    style={{
      color: REC_CATEGORY_META[category].color,
      backgroundColor: "var(--ws-color-surface-2)",
    }}
  >
    {category}
  </span>
);

type RecItemCategory = (typeof REC_ITEMS)[number]["category"];