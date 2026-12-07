import React, { useMemo, useRef, useState } from "react";
import { LABELS } from "@/services/knn";
import {
  computeBoundaryGrid,
  DIMENSION_META,
  getDimensionMax,
  getDimensionUnit,
  getDisplayFeatureValue,
  LABEL_META,
  type KnnPrediction,
} from "./knnData";
import type { KnnExperimentConfig, KnnStudentSample } from "./types";

interface KnnInteractiveCanvasProps {
  samples: KnnStudentSample[];
  config: KnnExperimentConfig;
  /** 当前被测/拖拽的查询点（6 维原始天数 0~7） */
  queryFeatures: number[];
  queryLabelText?: string;
  prediction?: KnnPrediction | null;
  /** 允许鼠标点击或拖拽移动查询点 */
  interactiveQuery?: boolean;
  onChangeQueryPoint?: (xVal: number, yVal: number) => void;
  /** 点击画布空白处回调（用于游戏投放卧底点或自由造世界画点） */
  onCanvasClickPoint?: (xVal: number, yVal: number) => void;
  /** 是否隐藏星标查询点（自由画板模式可选隐藏） */
  hideQueryPoint?: boolean;
  /** 右上角自定义操作提示 */
  customHintText?: string;
  /** 是否显示 2D 决策边界背景色块 */
  showBoundary?: boolean;
  /** 是否绘制到 K 个最近邻居的连线与距离数值 */
  showNeighbors?: boolean;
  /** 是否在最近邻上画勾股直角三角形（理论讲解第 2 步） */
  showDistanceTriangle?: boolean;
  /** 是否突出高亮异常样本圈 */
  highlightOutliers?: boolean;
  /** 当前模型错判的样本 ID（在画布上标出醒目红叉） */
  misclassifiedIds?: string[];
  /** 被点选查看详情的学生回调 */
  selectedSampleId?: string | null;
  onSelectSample?: (sample: KnnStudentSample | null) => void;
  /** 投屏大字模式 */
  projectorMode?: boolean;
}

const SVG_W = 580;
const SVG_H = 420;
const PAD_T = 24;
const PAD_R = 24;
const PAD_B = 52;
const PAD_L = 68;
const PLOT_W = SVG_W - PAD_L - PAD_R;
const PLOT_H = SVG_H - PAD_T - PAD_B;

/** 同一整数格点上多个同学的确定性微偏移（仅视觉错开，不影响任何真实数学计算） */
function visualJitter(id: string): { dx: number; dy: number } {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) {
    h = (h * 31 + id.charCodeAt(i)) % 997;
  }
  const angle = (h % 360) * (Math.PI / 180);
  const mag = 0.08 + ((h % 7) / 7) * 0.1;
  return { dx: Math.cos(angle) * mag, dy: Math.sin(angle) * mag };
}

function toPxX(val0to7: number): number {
  const clamped = Math.max(-0.35, Math.min(7.35, val0to7));
  return PAD_L + ((clamped + 0.35) / 7.7) * PLOT_W;
}

function toPxY(val0to7: number): number {
  const clamped = Math.max(-0.35, Math.min(7.35, val0to7));
  return PAD_T + PLOT_H - ((clamped + 0.35) / 7.7) * PLOT_H;
}

function fromPx(clientX: number, clientY: number, svgEl: SVGSVGElement): { x: number; y: number } {
  const rect = svgEl.getBoundingClientRect();
  const sx = ((clientX - rect.left) / rect.width) * SVG_W;
  const sy = ((clientY - rect.top) / rect.height) * SVG_H;
  const xRatio = (sx - PAD_L) / PLOT_W;
  const yRatio = (PAD_T + PLOT_H - sy) / PLOT_H;
  const x = Math.max(0, Math.min(7, Number((xRatio * 7.7 - 0.35).toFixed(1))));
  const y = Math.max(0, Math.min(7, Number((yRatio * 7.7 - 0.35).toFixed(1))));
  return { x, y };
}

function renderShape(
  shape: "circle" | "square" | "triangle" | "diamond",
  cx: number,
  cy: number,
  r: number,
  fill: string,
  stroke: string,
  strokeWidth: number,
) {
  if (shape === "square") {
    return (
      <rect
        x={cx - r * 0.88}
        y={cy - r * 0.88}
        width={r * 1.76}
        height={r * 1.76}
        rx={2.5}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
    );
  }
  if (shape === "triangle") {
    const h = r * 1.15;
    const pts = `${cx},${cy - h} ${cx - h},${cy + h * 0.78} ${cx + h},${cy + h * 0.78}`;
    return <polygon points={pts} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />;
  }
  if (shape === "diamond") {
    const d = r * 1.15;
    const pts = `${cx},${cy - d} ${cx + d},${cy} ${cx},${cy + d} ${cx - d},${cy}`;
    return <polygon points={pts} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />;
  }
  return <circle cx={cx} cy={cy} r={r} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />;
}

export const KnnInteractiveCanvas: React.FC<KnnInteractiveCanvasProps> = ({
  samples,
  config,
  queryFeatures,
  queryLabelText = "待预测同学",
  prediction,
  interactiveQuery = false,
  onChangeQueryPoint,
  onCanvasClickPoint,
  hideQueryPoint = false,
  customHintText,
  showBoundary = false,
  showNeighbors = true,
  showDistanceTriangle = false,
  highlightOutliers = false,
  misclassifiedIds,
  selectedSampleId = null,
  onSelectSample,
  projectorMode = false,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [hoveredSample, setHoveredSample] = useState<KnnStudentSample | null>(null);

  const xDim = DIMENSION_META[config.xIndex] ?? DIMENSION_META[0];
  const yDim = DIMENSION_META[config.yIndex] ?? DIMENSION_META[2];
  const trapDim = config.scaleTrapDim;
  const xUnit = getDimensionUnit(config.xIndex, config.scaleTrap, trapDim);
  const yUnit = getDimensionUnit(config.yIndex, config.scaleTrap, trapDim);
  const xMaxDisplay = getDimensionMax(config.xIndex, config.scaleTrap, config.scaleTrapFactor, trapDim);
  const yMaxDisplay = getDimensionMax(config.yIndex, config.scaleTrap, config.scaleTrapFactor, trapDim);
  const misSet = useMemo(() => new Set(misclassifiedIds ?? []), [misclassifiedIds]);

  const visibleSamples = useMemo(() => {
    let list = config.excludeOutliers ? samples.filter((s) => !s.isOutlier) : samples;
    if (config.excludedIds && config.excludedIds.length > 0) {
      const blocked = new Set(config.excludedIds);
      list = list.filter((s) => !blocked.has(s.id));
    }
    return list;
  }, [samples, config.excludeOutliers, config.excludedIds]);

  const boundaryResolution = 26;
  const boundaryCells = useMemo(() => {
    if (!showBoundary) return [];
    return computeBoundaryGrid(samples, config, boundaryResolution);
  }, [showBoundary, samples, config]);

  const neighborIdSet = useMemo(
    () => new Set((prediction?.neighbors ?? []).map((n) => n.sample.id)),
    [prediction],
  );

  const qxVal = queryFeatures[config.xIndex] ?? 3;
  const qyVal = queryFeatures[config.yIndex] ?? 3;
  const qPxX = toPxX(qxVal);
  const qPxY = toPxY(qyVal);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;
    if (onSelectSample && (e.target as Element)?.closest?.("[data-sample-hit='true']")) return;
    if (onCanvasClickPoint) {
      const { x, y } = fromPx(e.clientX, e.clientY, svgRef.current);
      onCanvasClickPoint(x, y);
      return;
    }
    if (!interactiveQuery || !onChangeQueryPoint) return;
    setDragging(true);
    if (typeof e.currentTarget.setPointerCapture === "function") {
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const { x, y } = fromPx(e.clientX, e.clientY, svgRef.current);
    onChangeQueryPoint(x, y);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging || !interactiveQuery || !onChangeQueryPoint || !svgRef.current) return;
    const { x, y } = fromPx(e.clientX, e.clientY, svgRef.current);
    onChangeQueryPoint(x, y);
  };

  const handlePointerUp = () => {
    if (dragging) setDragging(false);
  };

  // 最近 1 个邻居用于理论讲解的勾股直角三角形
  const nearestHit = prediction?.neighbors[0] ?? null;
  const nearestCoords = useMemo(() => {
    if (!nearestHit) return null;
    const j = visualJitter(nearestHit.sample.id);
    return {
      px: toPxX(nearestHit.sample.features[config.xIndex] + j.dx),
      py: toPxY(nearestHit.sample.features[config.yIndex] + j.dy),
      rawX: nearestHit.sample.features[config.xIndex],
      rawY: nearestHit.sample.features[config.yIndex],
    };
  }, [nearestHit, config.xIndex, config.yIndex]);

  // 当处于 2D 欧氏且视觉比例一致时绘制辅助圆圈
  const visualRadiusPx = useMemo(() => {
    if (!showNeighbors || !prediction || prediction.neighbors.length === 0) return null;
    const farthest = prediction.neighbors[prediction.neighbors.length - 1];
    const j = visualJitter(farthest.sample.id);
    const fx = toPxX(farthest.sample.features[config.xIndex] + j.dx);
    const fy = toPxY(farthest.sample.features[config.yIndex] + j.dy);
    const distPx = Math.hypot(fx - qPxX, fy - qPxY);
    return Math.max(18, Math.min(220, distPx + 6));
  }, [showNeighbors, prediction, config.xIndex, config.yIndex, qPxX, qPxY]);

  const cellW = (PLOT_W * (7 / 7.7)) / boundaryResolution;
  const cellH = (PLOT_H * (7 / 7.7)) / boundaryResolution;
  const gridOriginX = toPxX(0);
  const gridTopY = toPxY(7);

  const fontSizeTick = projectorMode ? 13 : 12;
  const fontSizeAxis = projectorMode ? 14 : 13;

  // 动态计算星标黑色标签宽度（中文按 13px、ASCII 按 8px），绝不贴边截断
  const queryBadgeWidth = useMemo(() => {
    let est = 0;
    for (const ch of queryLabelText) {
      est += ch.charCodeAt(0) > 127 ? 13 : 8;
    }
    return Math.max(76, Math.min(168, est + 24));
  }, [queryLabelText]);

  // 邻居距离标签防重叠布局（避开星标、星标文字牌、勾股三角形标签、样本圆点以及已放置标签）
  const neighborBadgePositions = useMemo(() => {
    if (!showNeighbors || !prediction || prediction.neighbors.length > 5) {
      return new Map<string, { x: number; y: number }>();
    }
    const dotCoords = prediction.neighbors.map((hit) => {
      const j = visualJitter(hit.sample.id);
      return {
        id: hit.sample.id,
        sx: toPxX(hit.sample.features[config.xIndex] + j.dx),
        sy: toPxY(hit.sample.features[config.yIndex] + j.dy),
      };
    });

    const obstacles: [number, number, number, number][] = [
      [qPxX - 17, qPxX + 17, qPxY - 17, qPxY + 17],
      [qPxX - queryBadgeWidth / 2 - 2, qPxX + queryBadgeWidth / 2 + 2, qPxY - 36, qPxY - 10],
    ];
    if (showDistanceTriangle && nearestCoords && nearestHit) {
      const cornerX = qPxX;
      const cornerY = nearestCoords.py;
      const dxMidX = (cornerX + nearestCoords.px) / 2;
      const dxLabelY = cornerY >= qPxY ? cornerY + 18 : cornerY - 10;
      const dyMidY = (qPxY + cornerY) / 2 + 4;
      const dyOnLeft = nearestCoords.px >= qPxX;
      const dyLabelX = cornerX + (dyOnLeft ? -10 : 10);
      obstacles.push([dxMidX - 36, dxMidX + 36, dxLabelY - 15, dxLabelY + 7]);
      obstacles.push([
        dyOnLeft ? dyLabelX - 68 : dyLabelX - 4,
        dyOnLeft ? dyLabelX + 4 : dyLabelX + 68,
        dyMidY - 15,
        dyMidY + 7,
      ]);
    }

    const badgeHW = 23;
    const badgeHH = 11;
    const overlapsBox = (cx: number, cy: number, box: [number, number, number, number]) =>
      cx + badgeHW > box[0] &&
      cx - badgeHW < box[1] &&
      cy + badgeHH > box[2] &&
      cy - badgeHH < box[3];

    const placed: { id: string; x: number; y: number }[] = [];
    for (const dot of dotCoords) {
      const dx = dot.sx - qPxX;
      const dy = dot.sy - qPxY;
      const len = Math.hypot(dx, dy) || 1;
      let nx = -dy / len;
      let ny = dx / len;
      if (showDistanceTriangle && nearestCoords && dot.id === nearestHit?.sample.id) {
        // 优先向远离直角顶点 (qPxX, dot.sy) 的斜边外侧偏移，避开 Δx/Δy 折线标签
        const awayX = dx * 0.5;
        const awayY = -dy * 0.5;
        if (nx * awayX + ny * awayY < 0) {
          nx = -nx;
          ny = -ny;
        }
      }

      const candidates: [number, number][] = [
        [qPxX + dx * 0.5 + nx * 16, qPxY + dy * 0.5 + ny * 16],
        [qPxX + dx * 0.55 + nx * 24, qPxY + dy * 0.55 + ny * 24],
        [qPxX + dx * 0.72 + nx * 22, qPxY + dy * 0.72 + ny * 22],
        [dot.sx + (dx >= 0 ? 32 : -32), dot.sy - 14],
        [dot.sx + (dx >= 0 ? 32 : -32), dot.sy + 18],
        [dot.sx, dot.sy + (dy >= 0 ? 24 : -24)],
        [qPxX + dx * 0.5 - nx * 18, qPxY + dy * 0.5 - ny * 18],
        [qPxX + dx * 0.7 - nx * 24, qPxY + dy * 0.7 - ny * 24],
      ];
      const hasCollision = (cx: number, cy: number) => {
        if (obstacles.some((box) => overlapsBox(cx, cy, box))) return true;
        if (placed.some((p) => Math.abs(p.x - cx) < 48 && Math.abs(p.y - cy) < 23)) return true;
        if (dotCoords.some((d) => Math.abs(d.sx - cx) < 28 && Math.abs(d.sy - cy) < 18)) return true;
        return false;
      };
      let bx = candidates[0][0];
      let by = candidates[0][1];
      let found = false;
      for (const [cx, cy] of candidates) {
        const clampedX = Math.max(PAD_L + 26, Math.min(PAD_L + PLOT_W - 26, cx));
        const clampedY = Math.max(PAD_T + 14, Math.min(PAD_T + PLOT_H - 14, cy));
        if (!hasCollision(clampedX, clampedY)) {
          bx = clampedX;
          by = clampedY;
          found = true;
          break;
        }
      }
      if (!found) {
        bx = Math.max(PAD_L + 26, Math.min(PAD_L + PLOT_W - 26, candidates[3][0]));
        by = Math.max(PAD_T + 14, Math.min(PAD_T + PLOT_H - 14, candidates[3][1]));
      }
      placed.push({ id: dot.id, x: bx, y: by });
    }
    return new Map(placed.map((p) => [p.id, { x: p.x, y: p.y }]));
  }, [
    showNeighbors,
    prediction,
    config.xIndex,
    config.yIndex,
    qPxX,
    qPxY,
    queryBadgeWidth,
    showDistanceTriangle,
    nearestCoords,
    nearestHit,
  ]);

  return (
    <div className="flex flex-col gap-2">
      {/* 图例与交互提示栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ws-color-text-secondary)]">
        <div className="flex flex-wrap items-center gap-3">
          {LABELS.map((label) => {
            const meta = LABEL_META[label];
            return (
              <span key={label} className="inline-flex items-center gap-1.5 font-medium">
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                  {renderShape(meta.shape, 6, 6, 4.5, meta.color, "#ffffff", 1)}
                </svg>
                <span>{label}</span>
              </span>
            );
          })}
          {!hideQueryPoint && (
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ws-color-text)]">
              <span className="inline-block h-3 w-3 rotate-45 border-2 border-[var(--ws-color-text)] bg-[#F59E0B]" />
              <span>{queryLabelText}</span>
            </span>
          )}
        </div>
        {(customHintText || interactiveQuery || onCanvasClickPoint) && (
          <span className="font-medium text-[var(--ws-color-primary)]">
            {customHintText || (onCanvasClickPoint ? "直接点击画布投放样本点" : "可直接点击或拖动星标移动位置")}
          </span>
        )}
      </div>

      {/* 主 SVG 画布 */}
      <div className="relative overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className={`block h-auto w-full select-none ${interactiveQuery || onCanvasClickPoint ? "touch-none cursor-crosshair" : "cursor-default"}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerUp}
          role="img"
          aria-label={`KNN 二维散点分布图，横轴${xDim.name}，纵轴${yDim.name}`}
        >
          {/* 绘图区底色 */}
          <rect
            x={PAD_L}
            y={PAD_T}
            width={PLOT_W}
            height={PLOT_H}
            fill="#FAFCFC"
            stroke="var(--ws-color-border-secondary)"
            strokeWidth={1}
          />

          {/* 2D 决策边界色块 */}
          {showBoundary &&
            boundaryCells.map((cell) => {
              const meta = LABEL_META[cell.label];
              const cx = gridOriginX + cell.gx * cellW;
              const cy = gridTopY + (boundaryResolution - 1 - cell.gy) * cellH;
              return (
                <rect
                  key={`${cell.gx}-${cell.gy}`}
                  x={cx}
                  y={cy}
                  width={cellW + 0.6}
                  height={cellH + 0.6}
                  fill={meta.softBg}
                />
              );
            })}

          {/* 刻度网格线（0 ~ 7 天） */}
          {[0, 1, 2, 3, 4, 5, 6, 7].map((tick) => {
            const px = toPxX(tick);
            const py = toPxY(tick);
            const xDisp = getDisplayFeatureValue(tick, config.xIndex, config.scaleTrap, undefined, config.scaleTrapFactor, trapDim);
            const yDisp = getDisplayFeatureValue(tick, config.yIndex, config.scaleTrap, undefined, config.scaleTrapFactor, trapDim);
            return (
              <g key={tick}>
                <line
                  x1={px}
                  y1={PAD_T}
                  x2={px}
                  y2={PAD_T + PLOT_H}
                  stroke="#E5ECEB"
                  strokeWidth={1}
                />
                <line
                  x1={PAD_L}
                  y1={py}
                  x2={PAD_L + PLOT_W}
                  y2={py}
                  stroke="#E5ECEB"
                  strokeWidth={1}
                />
                <text
                  x={px}
                  y={PAD_T + PLOT_H + 18}
                  textAnchor="middle"
                  fontSize={fontSizeTick}
                  fill="#64748B"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {xDisp >= 1000 ? `${xDisp / 1000}k` : xDisp}
                </text>
                <text
                  x={PAD_L - 10}
                  y={py + 4}
                  textAnchor="end"
                  fontSize={fontSizeTick}
                  fill="#64748B"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {yDisp >= 1000 ? `${yDisp / 1000}k` : yDisp}
                </text>
              </g>
            );
          })}

          {/* 坐标轴名称 */}
          <text
            x={PAD_L + PLOT_W / 2}
            y={SVG_H - 10}
            textAnchor="middle"
            fontSize={fontSizeAxis}
            fontWeight={500}
            fill="var(--ws-color-text)"
          >
            {xDim.name}（{xUnit}，0~{xMaxDisplay}）
          </text>
          <text
            x={18}
            y={PAD_T + PLOT_H / 2}
            textAnchor="middle"
            fontSize={fontSizeAxis}
            fontWeight={500}
            fill="var(--ws-color-text)"
            transform={`rotate(-90 18 ${PAD_T + PLOT_H / 2})`}
          >
            {yDim.name}（{yUnit}，0~{yMaxDisplay}）
          </text>

          {/* K 近邻搜索圆（2D 直观提示圈） */}
          {showNeighbors && visualRadiusPx !== null && config.featureScope === "2d" && !config.scaleTrap && (
            <circle
              cx={qPxX}
              cy={qPxY}
              r={visualRadiusPx}
              fill="rgba(8, 111, 96, 0.045)"
              stroke="#086F60"
              strokeWidth={1.25}
              strokeDasharray="5 4"
            />
          )}

          {/* 理论讲解第 2 步：勾股直角三角形（直角顶点放于底侧，绝不遮挡星标顶部文字） */}
          {showDistanceTriangle && nearestCoords && nearestHit && (() => {
            const cornerX = qPxX;
            const cornerY = nearestCoords.py;
            const dxMidX = (cornerX + nearestCoords.px) / 2;
            const dxLabelY = cornerY >= qPxY ? cornerY + 18 : cornerY - 10;
            const dyMidY = (qPxY + cornerY) / 2 + 4;
            const dyOnLeft = nearestCoords.px >= qPxX;
            const dyLabelX = cornerX + (dyOnLeft ? -10 : 10);
            return (
              <g>
                <line
                  x1={cornerX}
                  y1={cornerY}
                  x2={nearestCoords.px}
                  y2={cornerY}
                  stroke="#0F766E"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                />
                <line
                  x1={cornerX}
                  y1={qPxY}
                  x2={cornerX}
                  y2={cornerY}
                  stroke="#4F46E5"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                />
                <rect
                  x={dxMidX - 34}
                  y={dxLabelY - 13}
                  width={68}
                  height={18}
                  rx={4}
                  fill="rgba(255,255,255,0.92)"
                />
                <text
                  x={dxMidX}
                  y={dxLabelY}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={500}
                  fill="#0F766E"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  Δx = {Math.abs(qxVal - nearestCoords.rawX).toFixed(1)}
                </text>
                <rect
                  x={dyOnLeft ? dyLabelX - 66 : dyLabelX - 2}
                  y={dyMidY - 13}
                  width={68}
                  height={18}
                  rx={4}
                  fill="rgba(255,255,255,0.92)"
                />
                <text
                  x={dyLabelX}
                  y={dyMidY}
                  textAnchor={dyOnLeft ? "end" : "start"}
                  fontSize={12}
                  fontWeight={500}
                  fill="#4F46E5"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  Δy = {Math.abs(qyVal - nearestCoords.rawY).toFixed(1)}
                </text>
              </g>
            );
          })()}

          {/* K 个最近邻居虚线连线（底层） */}
          {showNeighbors &&
            prediction?.neighbors.map((hit) => {
              const j = visualJitter(hit.sample.id);
              const sx = toPxX(hit.sample.features[config.xIndex] + j.dx);
              const sy = toPxY(hit.sample.features[config.yIndex] + j.dy);
              const color = LABEL_META[hit.sample.label].color;
              return (
                <g key={`line-${hit.sample.id}`}>
                  {config.metric === "manhattan" ? (
                    <polyline
                      points={`${qPxX},${qPxY} ${sx},${qPxY} ${sx},${sy}`}
                      fill="none"
                      stroke={color}
                      strokeWidth={1.8}
                      strokeDasharray="4 3"
                      opacity={0.85}
                    />
                  ) : (
                    <line
                      x1={qPxX}
                      y1={qPxY}
                      x2={sx}
                      y2={sy}
                      stroke={color}
                      strokeWidth={1.8}
                      strokeDasharray="4 3"
                      opacity={0.85}
                    />
                  )}
                </g>
              );
            })}

          {/* 班级已知同学散点 */}
          {visibleSamples.map((sample) => {
            const j = visualJitter(sample.id);
            const cx = toPxX(sample.features[config.xIndex] + j.dx);
            const cy = toPxY(sample.features[config.yIndex] + j.dy);
            const meta = LABEL_META[sample.label];
            const isNeighbor = showNeighbors && neighborIdSet.has(sample.id);
            const isSelected = selectedSampleId === sample.id;
            const r = isNeighbor ? (projectorMode ? 8 : 7) : projectorMode ? 6.5 : 5.5;

            return (
              <g
                key={sample.id}
                data-sample-hit="true"
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectSample?.(isSelected ? null : sample);
                }}
                onMouseEnter={() => setHoveredSample(sample)}
                onMouseLeave={() => setHoveredSample((curr) => (curr?.id === sample.id ? null : curr))}
              >
                {/* 异常样本红色虚线警示环 / 玩家卧底点醒目双环 */}
                {((highlightOutliers && sample.isOutlier) || sample.isSpy) && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r + 5.5}
                    fill={sample.isSpy ? "rgba(220, 38, 38, 0.14)" : "none"}
                    stroke="#DC2626"
                    strokeWidth={sample.isSpy ? 2.2 : 1.8}
                    strokeDasharray={sample.isSpy ? undefined : "3 2"}
                  />
                )}
                {/* 被选中/邻居高亮光晕 */}
                {(isNeighbor || isSelected) && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r + 4}
                    fill="none"
                    stroke={isSelected ? "var(--ws-color-text)" : meta.color}
                    strokeWidth={2}
                    opacity={0.75}
                  />
                )}
                {/* 扩大点击热区 */}
                <circle cx={cx} cy={cy} r={12} fill="transparent" data-sample-hit="true" />
                {renderShape(
                  meta.shape,
                  cx,
                  cy,
                  r,
                  meta.color,
                  "#FFFFFF",
                  isNeighbor ? 2 : 1.4,
                )}
                {misSet.has(sample.id) && (
                  <g stroke="#DC2626" strokeWidth={2.2} strokeLinecap="round">
                    <line x1={cx - r - 3} y1={cy - r - 3} x2={cx + r + 3} y2={cy + r + 3} />
                    <line x1={cx + r + 3} y1={cy - r - 3} x2={cx - r - 3} y2={cy + r + 3} />
                  </g>
                )}
              </g>
            );
          })}

          {/* 邻居距离数值胶囊（置于圆点上方，避让圆点与星标） */}
          {showNeighbors &&
            prediction &&
            prediction.neighbors.length <= 5 &&
            prediction.neighbors.map((hit) => {
              const badgePos = neighborBadgePositions.get(hit.sample.id);
              if (!badgePos) return null;
              const color = LABEL_META[hit.sample.label].color;
              return (
                <g key={`badge-${hit.sample.id}`} className="pointer-events-none">
                  <rect
                    x={badgePos.x - 22}
                    y={badgePos.y - 10}
                    width={44}
                    height={20}
                    rx={4}
                    fill="rgba(255,255,255,0.96)"
                    stroke={color}
                    strokeWidth={0.9}
                  />
                  <text
                    x={badgePos.x}
                    y={badgePos.y + 4}
                    textAnchor="middle"
                    fontSize={12}
                    fontWeight={500}
                    fill="var(--ws-color-text)"
                    style={{ fontVariantNumeric: "tabular-nums" }}
                  >
                    {hit.distance >= 100 ? Math.round(hit.distance) : hit.distance.toFixed(1)}
                  </text>
                </g>
              );
            })}

          {/* 待预测查询点（醒目星标，可拖拽） */}
          {!hideQueryPoint && (
          <g className={interactiveQuery ? "cursor-grab active:cursor-grabbing" : ""}>
            <circle
              cx={qPxX}
              cy={qPxY}
              r={15}
              fill="rgba(245, 158, 11, 0.16)"
              stroke="#D97706"
              strokeWidth={1.5}
            />
            <polygon
              points={`${qPxX},${qPxY - 10} ${qPxX + 10},${qPxY} ${qPxX},${qPxY + 10} ${qPxX - 10},${qPxY}`}
              fill="#F59E0B"
              stroke="var(--ws-color-text)"
              strokeWidth={2}
            />
            <rect
              x={qPxX - queryBadgeWidth / 2}
              y={qPxY - 34}
              width={queryBadgeWidth}
              height={21}
              rx={5}
              fill="var(--ws-color-text)"
              opacity={0.92}
            />
            <text
              x={qPxX}
              y={qPxY - 20}
              textAnchor="middle"
              fontSize={12}
              fontWeight={500}
              fill="#FFFFFF"
            >
              {queryLabelText}
            </text>
          </g>
          )}
        </svg>

        {/* 悬停气泡（右下角固定，绝不挡点和鼠标） */}
        {hoveredSample && (
          <div className="pointer-events-none absolute right-2.5 bottom-2.5 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3 py-2 text-xs shadow-sm backdrop-blur-sm">
            <div className="flex items-center gap-2 font-medium text-[var(--ws-color-text)]">
              <span>{hoveredSample.name}</span>
              <span
                className="rounded px-1.5 py-0.5 text-xs text-white"
                style={{ backgroundColor: LABEL_META[hoveredSample.label].color }}
              >
                {hoveredSample.label}
              </span>
              {hoveredSample.isOutlier && (
                <span className="rounded bg-red-50 px-1.5 py-0.5 text-xs font-medium text-red-700">
                  异常样本
                </span>
              )}
            </div>
            <div className="mt-1 grid grid-cols-3 gap-x-3 gap-y-0.5 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)]">
              {DIMENSION_META.map((d) => (
                <span key={d.index}>
                  {d.name.slice(0, 2)}:{hoveredSample.features[d.index]}天
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
