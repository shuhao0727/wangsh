import React, { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import type { KnnLabel } from "@/services/knn";
import { MathFormula } from "../../../../classroom/MathFormula";
import {
  computePca2dBounds,
  PCA_SPORT_TOKEN_META,
  type CameraProjectionPoint,
  type CameraProjectionResult,
  type Class6dPcaResult,
  type Class6dStudentView,
  type PcaModelResult,
  type Point2D,
} from "./pcaEngine";

const CAM_W = 500;
const CAM_H = 370;
const CAM_PAD_L = 98;
const CAM_PAD_R = 98;
const CAM_PAD_T = 22;
const CAM_PAD_B = 44;

const STRIP_W = 500;
const STRIP_H = 82;
const STRIP_PAD_L = 44;
const STRIP_PAD_R = 24;

const STAR_W = 580;
const STAR_H = 360;
const STAR_PAD_L = 54;
const STAR_PAD_R = 26;
const STAR_PAD_T = 24;
const STAR_PAD_B = 44;

const SCREE_W = 540;
const SCREE_H = 274;
const SCREE_PAD_L = 50;
const SCREE_PAD_R = 46;
const SCREE_PAD_T = 38;
const SCREE_PAD_B = 44;

const HEAT_W = 520;
const HEAT_H = 316;
const HEAT_PAD_L = 88;
const HEAT_PAD_R = 20;
const HEAT_PAD_T = 22;
const HEAT_PAD_B = 62;

const RING_W = 500;
const RING_H = 340;
const RING_PAD_L = 112;
const RING_PAD_R = 112;
const RING_PAD_T = 22;
const RING_PAD_B = 42;

const SPORT_LABELS_ORDER: readonly KnnLabel[] = ["球类对抗", "力量类", "耐力类", "技巧类"];

function mapRange(
  val: number,
  domMin: number,
  domMax: number,
  pxMin: number,
  pxMax: number,
): number {
  const span = Math.max(1e-9, domMax - domMin);
  return pxMin + ((val - domMin) / span) * (pxMax - pxMin);
}

function mapCamX(x: number, bounds: { minX: number; maxX: number }): number {
  return mapRange(x, bounds.minX, bounds.maxX, CAM_PAD_L, CAM_W - CAM_PAD_R);
}

function mapCamY(y: number, bounds: { minY: number; maxY: number }): number {
  return mapRange(y, bounds.minY, bounds.maxY, CAM_H - CAM_PAD_B, CAM_PAD_T);
}

function mapStarX(x: number, bounds: { minX: number; maxX: number }): number {
  return mapRange(x, bounds.minX, bounds.maxX, STAR_PAD_L, STAR_W - STAR_PAD_R);
}

function mapStarY(y: number, bounds: { minY: number; maxY: number }): number {
  return mapRange(y, bounds.minY, bounds.maxY, STAR_H - STAR_PAD_B, STAR_PAD_T);
}

function mapScreeBarX(idx: number, count: number): { x: number; w: number; center: number } {
  const innerW = SCREE_W - SCREE_PAD_L - SCREE_PAD_R;
  const slotW = innerW / Math.max(1, count);
  const w = Math.min(44, slotW * 0.58);
  const center = SCREE_PAD_L + (idx + 0.5) * slotW;
  return { x: center - w / 2, w, center };
}

function mapScreeY(pct: number): number {
  const clamped = Math.max(0, Math.min(100, pct));
  return SCREE_H - SCREE_PAD_B - (clamped / 100) * (SCREE_H - SCREE_PAD_T - SCREE_PAD_B);
}

function mapRingX(x: number): number {
  return mapRange(x, -1.2, 1.2, RING_PAD_L, RING_W - RING_PAD_R);
}

function mapRingY(y: number): number {
  return mapRange(y, -1.2, 1.2, RING_H - RING_PAD_B, RING_PAD_T);
}

function clipAxisLineInBox(
  cx: number,
  cy: number,
  thetaDeg: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): [[number, number], [number, number]] {
  const rad = (thetaDeg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const ts: number[] = [];
  if (Math.abs(ux) > 1e-6) {
    for (const bx of [minX, maxX]) {
      const t = (bx - cx) / ux;
      const py = cy + t * uy;
      if (py >= minY - 1e-3 && py <= maxY + 1e-3) ts.push(t);
    }
  }
  if (Math.abs(uy) > 1e-6) {
    for (const by of [minY, maxY]) {
      const t = (by - cy) / uy;
      const px = cx + t * ux;
      if (px >= minX - 1e-3 && px <= maxX + 1e-3) ts.push(t);
    }
  }
  if (ts.length < 2) {
    return [
      [cx - ux * 20, cy - uy * 20],
      [cx + ux * 20, cy + uy * 20],
    ];
  }
  const tMin = Math.min(...ts);
  const tMax = Math.max(...ts);
  return [
    [cx + tMin * ux, cy + tMin * uy],
    [cx + tMax * ux, cy + tMax * uy],
  ];
}

function renderSportMarker(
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
        rx={2}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
    );
  }
  if (shape === "triangle") {
    const h = r * 1.15;
    return (
      <polygon
        points={`${cx},${cy - h} ${cx - h},${cy + h * 0.78} ${cx + h},${cy + h * 0.78}`}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
    );
  }
  if (shape === "diamond") {
    const d = r * 1.15;
    return (
      <polygon
        points={`${cx},${cy - d} ${cx + d},${cy} ${cx},${cy + d} ${cx - d},${cy}`}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
    );
  }
  return (
    <circle cx={cx} cy={cy} r={r} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
  );
}

function rawModeJitter(id: string): { dx: number; dy: number } {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) {
    h = (h * 37 + id.charCodeAt(i)) % 997;
  }
  const a = ((h % 360) * Math.PI) / 180;
  const r = 0.08 + ((h % 5) / 5) * 0.08;
  return { dx: Math.cos(a) * r, dy: Math.sin(a) * r };
}

function buildTicks(minVal: number, maxVal: number, count = 5): number[] {
  const step = (maxVal - minVal) / Math.max(1, count - 1);
  return Array.from({ length: count }, (_, i) => minVal + i * step);
}

function buildRoundTicksInRange(minVal: number, maxVal: number, step: number): number[] {
  const first = Math.ceil((minVal - 1e-9) / step) * step;
  const ticks: number[] = [];
  for (let v = first; v <= maxVal + 1e-9; v += step) {
    ticks.push(Math.abs(v) < 1e-9 ? 0 : Number(v.toFixed(4)));
  }
  return ticks;
}

// ───────────────────────────────────────────────────────────────────────────
// 1. CameraProjection2DSvg: 2D 散点 + 旋转投影轴 + 红垂线损失 + 1D 影子带 + 能量条
// ───────────────────────────────────────────────────────────────────────────

interface CameraProjection2DSvgProps {
  projection: CameraProjectionResult;
  xLabel?: string;
  yLabel?: string;
  showOptimalAxis?: boolean;
  showDropLines?: boolean;
  showShadows?: boolean;
  showEnergyBar?: boolean;
  showCenteredOrigin?: boolean;
  title?: string;
}

export const CameraProjection2DSvg: React.FC<CameraProjection2DSvgProps> = ({
  projection,
  xLabel = "学习专注投入度",
  yLabel = "体能综合测试分",
  showOptimalAxis = false,
  showDropLines = true,
  showShadows = true,
  showEnergyBar = true,
  showCenteredOrigin = false,
  title = "2D 相机旋转投影：拉大影子分布 ⟺ 压低红色垂线丢失",
}) => {
  const [hovered, setHovered] = useState<CameraProjectionPoint | null>(null);

  const bounds = useMemo(() => {
    let minDataX = Number.POSITIVE_INFINITY;
    let maxDataX = Number.NEGATIVE_INFINITY;
    let minDataY = Number.POSITIVE_INFINITY;
    let maxDataY = Number.NEGATIVE_INFINITY;
    for (const p of projection.points) {
      if (p.x < minDataX) minDataX = p.x;
      if (p.x > maxDataX) maxDataX = p.x;
      if (p.y < minDataY) minDataY = p.y;
      if (p.y > maxDataY) maxDataY = p.y;
    }
    if (
      Number.isFinite(minDataX) &&
      minDataX >= 0 &&
      maxDataX <= 100 &&
      minDataY >= 0 &&
      maxDataY <= 100
    ) {
      return { minX: 0, maxX: 100, minY: 0, maxY: 100 };
    }
    const raw = computePca2dBounds(projection.points, 0.16);
    const minSpan = Math.max(raw.maxX - raw.minX, raw.maxY - raw.minY, 20);
    const midX = (raw.minX + raw.maxX) / 2;
    const midY = (raw.minY + raw.maxY) / 2;
    const half = Math.ceil((minSpan * 0.54) / 10) * 10;
    return {
      minX: midX - half,
      maxX: midX + half,
      minY: midY - half,
      maxY: midY + half,
    };
  }, [projection.points]);

  const [cx, cy] = projection.centroid;

  const yTickPositions = useMemo(() => {
    if (showCenteredOrigin) {
      return buildRoundTicksInRange(bounds.minY - cy, bounds.maxY - cy, 25).map((d) => ({
        coord: cy + d,
        label: d,
      }));
    }
    return buildRoundTicksInRange(bounds.minY, bounds.maxY, 25).map((v) => ({
      coord: v,
      label: v,
    }));
  }, [bounds.minY, bounds.maxY, showCenteredOrigin, cy]);

  const xTickPositions = useMemo(() => {
    if (showCenteredOrigin) {
      return buildRoundTicksInRange(bounds.minX - cx, bounds.maxX - cx, 25).map((d) => ({
        coord: cx + d,
        label: d,
      }));
    }
    return buildRoundTicksInRange(bounds.minX, bounds.maxX, 25).map((v) => ({
      coord: v,
      label: v,
    }));
  }, [bounds.minX, bounds.maxX, showCenteredOrigin, cx]);
  const activeAxis = useMemo(
    () =>
      clipAxisLineInBox(
        cx,
        cy,
        projection.thetaDeg,
        bounds.minX,
        bounds.maxX,
        bounds.minY,
        bounds.maxY,
      ),
    [cx, cy, projection.thetaDeg, bounds],
  );

  const optimalAxis = useMemo(
    () =>
      clipAxisLineInBox(
        cx,
        cy,
        projection.optimalThetaDeg,
        bounds.minX,
        bounds.maxX,
        bounds.minY,
        bounds.maxY,
      ),
    [cx, cy, projection.optimalThetaDeg, bounds],
  );

  const maxAbsT = useMemo(() => {
    const vals = projection.points.map((p) => Math.abs(p.t));
    return Math.max(12, ...vals, 45);
  }, [projection.points]);

  const testPairStrip = useMemo(() => {
    const ptA = projection.points.find((p) => p.id === "T-A");
    const ptB = projection.points.find((p) => p.id === "T-B");
    if (!ptA || !ptB) return null;
    const sxA = mapRange(
      ptA.t,
      -maxAbsT,
      maxAbsT,
      STRIP_PAD_L + 10,
      STRIP_W - STRIP_PAD_R - 10,
    );
    const sxB = mapRange(
      ptB.t,
      -maxAbsT,
      maxAbsT,
      STRIP_PAD_L + 10,
      STRIP_W - STRIP_PAD_R - 10,
    );
    return {
      gap: Math.abs(ptA.t - ptB.t),
      sxA,
      sxB,
      sxMin: Math.min(sxA, sxB),
      sxMax: Math.max(sxA, sxB),
      collide: Math.abs(sxA - sxB) < 18,
    };
  }, [projection.points, maxAbsT]);

  const retainedPct = Math.max(0, Math.min(100, projection.retainedPct));
  const errorPct = Math.max(0, Math.min(100, projection.errorPct));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">{title}</span>
        <span className="font-mono font-semibold tabular-nums text-[var(--ws-color-primary)]">
          当前 <MathFormula tex={`\\theta = ${projection.thetaDeg.toFixed(0)}^\\circ`} /> · 保留{" "}
          {retainedPct.toFixed(1)}%
        </span>
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${CAM_W} ${CAM_H}`}
          className="block w-full select-none"
          role="img"
          aria-label="二维散点旋转投影与正交误差连线图"
        >
          {/* 坐标网格与刻度 */}
          {yTickPositions.map((tk, idx) => {
            const py = mapCamY(tk.coord, bounds);
            const isZero = showCenteredOrigin && tk.label === 0;
            return (
              <g key={`cy-${idx}`}>
                <line
                  x1={CAM_PAD_L}
                  y1={py}
                  x2={CAM_W - CAM_PAD_R}
                  y2={py}
                  stroke={isZero ? "var(--ws-color-border-strong)" : "var(--ws-color-border-secondary)"}
                  strokeWidth={isZero ? 1.3 : 1}
                />
                <text
                  x={CAM_PAD_L - 8}
                  y={py + 4}
                  textAnchor="end"
                  fontSize={12}
                  fill="var(--ws-color-text-tertiary)"
                >
                  {tk.label}
                </text>
              </g>
            );
          })}

          {xTickPositions.map((tk, idx) => {
            const px = mapCamX(tk.coord, bounds);
            const isZero = showCenteredOrigin && tk.label === 0;
            return (
              <g key={`cx-${idx}`}>
                <line
                  x1={px}
                  y1={CAM_PAD_T}
                  x2={px}
                  y2={CAM_H - CAM_PAD_B}
                  stroke={isZero ? "var(--ws-color-border-strong)" : "var(--ws-color-border-secondary)"}
                  strokeWidth={isZero ? 1.3 : 1}
                />
                <text
                  x={px}
                  y={CAM_H - CAM_PAD_B + 17}
                  textAnchor="middle"
                  fontSize={12}
                  fill="var(--ws-color-text-tertiary)"
                >
                  {tk.label}
                </text>
              </g>
            );
          })}

          <text
            x={(CAM_PAD_L + CAM_W - CAM_PAD_R) / 2}
            y={CAM_H - 6}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            {showCenteredOrigin ? `${xLabel}（已中心化 Δx）` : xLabel}
          </text>
          <text
            x={Math.max(14, CAM_PAD_L - 44)}
            y={(CAM_PAD_T + CAM_H - CAM_PAD_B) / 2}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
            transform={`rotate(-90 ${Math.max(14, CAM_PAD_L - 44)} ${(CAM_PAD_T + CAM_H - CAM_PAD_B) / 2})`}
          >
            {showCenteredOrigin ? `${yLabel}（Δy）` : yLabel}
          </text>

          {/* PCA 最优 PC1 参考虚线 */}
          {showOptimalAxis && (
            <line
              x1={mapCamX(optimalAxis[0][0], bounds)}
              y1={mapCamY(optimalAxis[0][1], bounds)}
              x2={mapCamX(optimalAxis[1][0], bounds)}
              y2={mapCamY(optimalAxis[1][1], bounds)}
              stroke="var(--ws-color-success)"
              strokeWidth={2}
              strokeDasharray="6 4"
              strokeOpacity={0.9}
            />
          )}

          {/* 当前拍照投影轴 */}
          <line
            x1={mapCamX(activeAxis[0][0], bounds)}
            y1={mapCamY(activeAxis[0][1], bounds)}
            x2={mapCamX(activeAxis[1][0], bounds)}
            y2={mapCamY(activeAxis[1][1], bounds)}
            stroke="var(--ws-color-indigo)"
            strokeWidth={2.4}
          />

          {/* 红色正交垂线投影损失段 */}
          {showDropLines &&
            projection.points.map((pt) => (
              <line
                key={`drop-${pt.id}`}
                x1={mapCamX(pt.x, bounds)}
                y1={mapCamY(pt.y, bounds)}
                x2={mapCamX(pt.projX, bounds)}
                y2={mapCamY(pt.projY, bounds)}
                stroke="var(--ws-color-error)"
                strokeWidth={hovered?.id === pt.id ? 2.4 : 1.4}
                strokeOpacity={hovered?.id === pt.id ? 1 : 0.7}
              />
            ))}

          {/* 投影在轴上的 1D 影子点 */}
          {showShadows &&
            projection.points.map((pt) => (
              <circle
                key={`sh-${pt.id}`}
                cx={mapCamX(pt.projX, bounds)}
                cy={mapCamY(pt.projY, bounds)}
                r={pt.isTest ? 4.4 : 3.1}
                fill={pt.isTest ? "var(--ws-color-warning)" : "var(--ws-color-indigo)"}
                stroke="var(--ws-color-surface)"
                strokeWidth={1}
                fillOpacity={0.92}
              />
            ))}

          {/* 重心原点标记 */}
          <g>
            <circle
              cx={mapCamX(cx, bounds)}
              cy={mapCamY(cy, bounds)}
              r={5}
              fill="var(--ws-color-surface)"
              stroke="var(--ws-color-text)"
              strokeWidth={1.8}
            />
            <text
              x={mapCamX(cx, bounds) - 12}
              y={mapCamY(cy, bounds) - 16}
              textAnchor="end"
              fontSize={12}
              fontWeight={600}
              fill="var(--ws-color-text)"
              stroke="var(--ws-color-surface)"
              strokeWidth={3.5}
              strokeLinejoin="round"
              paintOrder="stroke"
            >
              {showCenteredOrigin ? "原点 (0,0)" : "重心 μ"}
            </text>
          </g>

          {/* 原始散点 */}
          {projection.points.map((pt) => {
            const px = mapCamX(pt.x, bounds);
            const py = mapCamY(pt.y, bounds);
            const isHovered = hovered?.id === pt.id;
            const fill = pt.isTest
              ? "var(--ws-color-warning)"
              : pt.category === "领先组"
                ? "var(--ws-color-primary)"
                : pt.category === "稳步组"
                  ? "var(--ws-color-info)"
                  : "var(--ws-color-violet)";

            return (
              <g
                key={pt.id}
                onMouseEnter={() => setHovered(pt)}
                onMouseLeave={() => setHovered(null)}
                className="cursor-pointer"
              >
                {pt.isTest ? (
                  <>
                    <polygon
                      points={`${px},${py - 6.5} ${px + 6.5},${py} ${px},${py + 6.5} ${px - 6.5},${py}`}
                      fill={fill}
                      stroke="var(--ws-color-surface)"
                      strokeWidth={1.6}
                    />
                    <text
                      x={pt.id === "T-A" ? px - 10 : px + 10}
                      y={py - 8}
                      textAnchor={pt.id === "T-A" ? "end" : "start"}
                      fontSize={12}
                      fontWeight={700}
                      fill="var(--ws-color-text)"
                      stroke="var(--ws-color-surface)"
                      strokeWidth={3.5}
                      strokeLinejoin="round"
                      paintOrder="stroke"
                    >
                      {pt.id === "T-A" ? "A" : "B"}
                    </text>
                  </>
                ) : (
                  <circle
                    cx={px}
                    cy={py}
                    r={isHovered ? 6.8 : 4.8}
                    fill={fill}
                    stroke="var(--ws-color-surface)"
                    strokeWidth={1.3}
                  />
                )}
              </g>
            );
          })}
        </svg>

        {/* 1D 降维后的投影影子数轴 */}
        {showShadows && (
          <div className="border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-1">
            <svg
              viewBox={`0 0 ${STRIP_W} ${STRIP_H}`}
              className="block w-full select-none"
              role="img"
              aria-label="一维投影影子分布条"
            >
              <text
                x={STRIP_PAD_L}
                y={17}
                fontSize={12}
                fontWeight={600}
                fill="var(--ws-color-text-secondary)"
              >
                降维成 1D 后的影子排布（
                {testPairStrip
                  ? testPairStrip.gap < 1.5
                    ? `A ↔ B 重影撞车（间距 ${testPairStrip.gap.toFixed(1)}）`
                    : `A ↔ B 间距 ${testPairStrip.gap.toFixed(1)}`
                  : "投影轴"}
                ）
              </text>
              {testPairStrip && testPairStrip.sxMax - testPairStrip.sxMin > 4 && (
                <g>
                  <line
                    x1={testPairStrip.sxMin}
                    y1={33}
                    x2={testPairStrip.sxMax}
                    y2={33}
                    stroke="var(--ws-color-warning)"
                    strokeWidth={2}
                  />
                  <line
                    x1={testPairStrip.sxMin}
                    y1={29}
                    x2={testPairStrip.sxMin}
                    y2={42}
                    stroke="var(--ws-color-warning)"
                    strokeWidth={1.5}
                  />
                  <line
                    x1={testPairStrip.sxMax}
                    y1={29}
                    x2={testPairStrip.sxMax}
                    y2={42}
                    stroke="var(--ws-color-warning)"
                    strokeWidth={1.5}
                  />
                </g>
              )}
              <line
                x1={STRIP_PAD_L}
                y1={50}
                x2={STRIP_W - STRIP_PAD_R}
                y2={50}
                stroke="var(--ws-color-indigo)"
                strokeWidth={2}
              />
              {projection.points.map((pt) => {
                const sx = mapRange(
                  pt.t,
                  -maxAbsT,
                  maxAbsT,
                  STRIP_PAD_L + 10,
                  STRIP_W - STRIP_PAD_R - 10,
                );
                return (
                  <g key={`st-${pt.id}`}>
                    <circle
                      cx={sx}
                      cy={50}
                      r={pt.isTest ? 5.2 : 3.4}
                      fill={pt.isTest ? "var(--ws-color-warning)" : "var(--ws-color-primary)"}
                      stroke="var(--ws-color-surface)"
                      strokeWidth={1}
                      fillOpacity={0.9}
                    />
                    {pt.isTest && (
                      <text
                        x={sx}
                        y={
                          testPairStrip?.collide
                            ? pt.id === "T-A"
                              ? 36
                              : 72
                            : 72
                        }
                        textAnchor="middle"
                        fontSize={12}
                        fontWeight={700}
                        fill="var(--ws-color-text)"
                        stroke="var(--ws-color-surface-2)"
                        strokeWidth={3.5}
                        strokeLinejoin="round"
                        paintOrder="stroke"
                      >
                        {pt.id === "T-A" ? "A" : "B"}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      {/* 方差保留 vs 投影丢失 能量条 */}
      {showEnergyBar && (
        <div className="space-y-1.5 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums">
            <span className="font-semibold text-[var(--ws-color-primary)]">
              保留方差：{retainedPct.toFixed(1)}%（{projection.projectedVar.toFixed(1)}）
            </span>
            <span className="font-semibold text-[var(--ws-color-error)]">
              垂线丢失：{errorPct.toFixed(1)}%（{projection.orthoError.toFixed(1)}）
            </span>
          </div>
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--ws-color-surface)]">
            <div
              className="h-full bg-[var(--ws-color-primary)] transition-all"
              style={{ width: `${retainedPct.toFixed(2)}%` }}
            />
            <div
              className="h-full bg-[var(--ws-color-error)] transition-all"
              style={{ width: `${errorPct.toFixed(2)}%` }}
            />
          </div>
        </div>
      )}

      {/* 图例与悬停提示 */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-[var(--ws-color-text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-[var(--ws-color-indigo)]" />
            拍照投影轴 (<MathFormula tex="\theta" />)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-[var(--ws-color-error)]" />
            红线垂线误差
          </span>
          {showOptimalAxis && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 border-b-2 border-dashed border-[var(--ws-color-success)]" />
              最优 PC1 ({projection.optimalThetaDeg.toFixed(0)}°)
            </span>
          )}
        </div>
        <div className="font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)]">
          {hovered ? (
            <span>
              {hovered.name} ({hovered.x}, {hovered.y}) · 投影{" "}
              <MathFormula tex={`t = ${hovered.t.toFixed(1)}`} /> · 垂线误差{" "}
              {hovered.perpDist.toFixed(1)}
            </span>
          ) : (
            <span>悬停散点查看投影坐标与垂线误差</span>
          )}
        </div>
      </div>
    </div>
  );
};

// ───────────────────────────────────────────────────────────────────────────
// 2. ClassStarMapBiplotSvg: 32 名同学 2D 星图 + 3 名异常生虚线环 + 6 维载荷箭头 + 悬停还原对比
// ───────────────────────────────────────────────────────────────────────────

interface ClassStarMapBiplotSvgProps {
  result: Class6dPcaResult;
  mode: "pca" | "raw2d";
  showBiplot: boolean;
  selectedStudentId?: string | null;
  onSelectStudent?: (student: Class6dStudentView | null) => void;
  title?: string;
}

export const ClassStarMapBiplotSvg: React.FC<ClassStarMapBiplotSvgProps> = ({
  result,
  mode,
  showBiplot,
  selectedStudentId = null,
  onSelectStudent,
  title = "全班 6 维运动档案 → 2D 降维星图",
}) => {
  const [hovered, setHovered] = useState<Class6dStudentView | null>(null);

  const plotPoints = useMemo(
    () =>
      result.students.map((st) => {
        if (mode === "raw2d") {
          const jit = rawModeJitter(st.id);
          return {
            student: st,
            x: st.transformedFeatures[0] + jit.dx,
            y: st.transformedFeatures[1] + jit.dy,
          };
        }
        return {
          student: st,
          x: st.pc1,
          y: st.pc2,
        };
      }),
    [result.students, mode],
  );

  const bounds = useMemo(() => {
    const base = computePca2dBounds(
      plotPoints.map((p) => ({ x: p.x, y: p.y })),
      0.16,
    );
    if (mode === "raw2d") {
      return {
        minX: Math.min(-0.6, base.minX),
        maxX: Math.max(7.6, base.maxX),
        minY: Math.min(-0.6, base.minY),
        maxY: Math.max(7.6, base.maxY),
      };
    }
    // 对称涵盖原点 (0,0) 使 Biplot 箭头从中心散射
    const maxAbsX = Math.max(1.2, Math.abs(base.minX), Math.abs(base.maxX));
    const maxAbsY = Math.max(1.2, Math.abs(base.minY), Math.abs(base.maxY));
    return {
      minX: -maxAbsX,
      maxX: maxAbsX,
      minY: -maxAbsY,
      maxY: maxAbsY,
    };
  }, [plotPoints, mode]);

  const xTicks = useMemo(() => buildTicks(bounds.minX, bounds.maxX, 5), [bounds]);
  const yTicks = useMemo(() => buildTicks(bounds.minY, bounds.maxY, 5), [bounds]);

  const biplotArrows = useMemo(() => {
    if (!showBiplot || mode !== "pca" || result.model.components.length < 2) return [];
    const pc1 = result.model.components[0];
    const pc2 = result.model.components[1];
    const originX = mapStarX(0, bounds);
    const originY = mapStarY(0, bounds);
    const halfSpanX = (STAR_W - STAR_PAD_L - STAR_PAD_R) * 0.36;
    const halfSpanY = (STAR_H - STAR_PAD_T - STAR_PAD_B) * 0.36;
    const maxLoading = Math.max(
      0.2,
      ...result.featureNames.map((_, j) => Math.hypot(pc1[j] ?? 0, pc2[j] ?? 0)),
    );

    const items = result.featureNames.map((name, j) => {
      const lx = pc1[j] ?? 0;
      const ly = pc2[j] ?? 0;
      const mag = Math.hypot(lx, ly);
      const normScale = mag / maxLoading;
      const ux = mag > 1e-6 ? lx / mag : 0;
      const uy = mag > 1e-6 ? ly / mag : 0;
      const tipX = originX + (lx / maxLoading) * halfSpanX;
      const tipY = originY - (ly / maxLoading) * halfSpanY;
      const labelX = Math.max(
        STAR_PAD_L + 36,
        Math.min(STAR_W - STAR_PAD_R - 36, tipX + ux * 22),
      );
      const labelY = Math.max(
        STAR_PAD_T + 14,
        Math.min(STAR_H - STAR_PAD_B - 10, tipY - uy * 18),
      );
      return {
        dimIndex: j,
        name,
        lx,
        ly,
        normScale,
        originX,
        originY,
        tipX,
        tipY,
        labelX,
        labelY,
      };
    });

    // 去重叠：优先把偏上方的载荷文字继续向顶部空域错开，避免下压到簇群散点
    const sortedIndices = items
      .map((_, idx) => idx)
      .filter((idx) => items[idx].normScale >= 0.08)
      .sort((a, b) => items[a].labelY - items[b].labelY);
    for (let pass = 0; pass < 6; pass += 1) {
      for (let aPos = 0; aPos < sortedIndices.length; aPos += 1) {
        for (let bPos = aPos + 1; bPos < sortedIndices.length; bPos += 1) {
          const i = sortedIndices[aPos];
          const k = sortedIndices[bPos];
          const dx = Math.abs(items[i].labelX - items[k].labelX);
          const dy = items[k].labelY - items[i].labelY;
          if (dx < 68 && Math.abs(dy) < 18) {
            const need = 18 - Math.abs(dy);
            const upRoom = items[i].labelY - (STAR_PAD_T + 14);
            const pushUp = Math.min(upRoom, need * 0.85);
            const pushDown = need - pushUp;
            items[i].labelY = Math.max(STAR_PAD_T + 14, items[i].labelY - pushUp);
            items[k].labelY = Math.min(STAR_H - STAR_PAD_B - 10, items[k].labelY + pushDown);
          }
        }
      }
    }

    return items;
  }, [showBiplot, mode, result.model.components, result.featureNames, bounds]);

  const studentPixelItems = useMemo(
    () =>
      plotPoints.map(({ student, x, y }) => ({
        student,
        px: mapStarX(x, bounds),
        py: mapStarY(y, bounds),
      })),
    [plotPoints, bounds],
  );

  const inspected = useMemo(() => {
    if (hovered) return hovered;
    if (selectedStudentId) {
      return result.students.find((s) => s.id === selectedStudentId) ?? null;
    }
    return null;
  }, [hovered, selectedStudentId, result.students]);

  const labeledStudentAnnotations = useMemo(() => {
    const labeled = studentPixelItems
      .filter(({ student }) => student.isOutlier || inspected?.id === student.id)
      // 异常生优先占空位，避免悬停/选中同学与异常标签互撞
      .sort((a, b) => Number(b.student.isOutlier) - Number(a.student.isOutlier));

    const placedBoxes: { cx: number; cy: number }[] = [];
    return labeled.map(({ student, px, py }) => {
      const candidates: {
        x: number;
        y: number;
        anchor: "middle" | "start" | "end";
        centerX: number;
        centerY: number;
      }[] = [
        {
          x: Math.max(STAR_PAD_L + 22, Math.min(STAR_W - STAR_PAD_R - 22, px)),
          y: py - 15,
          anchor: "middle",
          centerX: Math.max(STAR_PAD_L + 22, Math.min(STAR_W - STAR_PAD_R - 22, px)),
          centerY: py - 19,
        },
        {
          x: Math.max(STAR_PAD_L + 22, Math.min(STAR_W - STAR_PAD_R - 22, px)),
          y: py + 23,
          anchor: "middle",
          centerX: Math.max(STAR_PAD_L + 22, Math.min(STAR_W - STAR_PAD_R - 22, px)),
          centerY: py + 19,
        },
        {
          x: Math.min(STAR_W - STAR_PAD_R - 4, px + 14),
          y: py + 4,
          anchor: "start",
          centerX: Math.min(STAR_W - STAR_PAD_R - 22, px + 30),
          centerY: py,
        },
        {
          x: Math.max(STAR_PAD_L + 4, px - 14),
          y: py + 4,
          anchor: "end",
          centerX: Math.max(STAR_PAD_L + 22, px - 30),
          centerY: py,
        },
      ];

      const scoreCand = (cand: (typeof candidates)[number]): number => {
        if (
          cand.centerX < STAR_PAD_L + 18 ||
          cand.centerX > STAR_W - STAR_PAD_R - 18 ||
          cand.y < STAR_PAD_T + 12 ||
          cand.y > STAR_H - STAR_PAD_B - 6
        ) {
          return -1e6;
        }
        let minClearance = 1e6;
        for (const other of studentPixelItems) {
          if (other.student.id === student.id) continue;
          const d = Math.hypot((cand.centerX - other.px) * 0.65, cand.centerY - other.py);
          if (d < minClearance) minClearance = d;
        }
        for (const arr of biplotArrows) {
          if (arr.normScale < 0.08) continue;
          const dLbl = Math.hypot((cand.centerX - arr.labelX) * 0.55, cand.centerY - arr.labelY);
          const dTip = Math.hypot((cand.centerX - arr.tipX) * 0.7, cand.centerY - arr.tipY);
          minClearance = Math.min(minClearance, dLbl, dTip);
        }
        for (const box of placedBoxes) {
          const overlapX = Math.abs(cand.centerX - box.cx) < 42;
          const overlapY = Math.abs(cand.centerY - box.cy) < 18;
          if (overlapX && overlapY) {
            minClearance -= 120;
          } else {
            minClearance = Math.min(
              minClearance,
              Math.hypot((cand.centerX - box.cx) * 0.55, cand.centerY - box.cy),
            );
          }
        }
        return minClearance;
      };

      let best = candidates[0];
      let bestScore = scoreCand(candidates[0]);
      for (let i = 1; i < candidates.length; i += 1) {
        const sc = scoreCand(candidates[i]);
        if (sc > bestScore) {
          bestScore = sc;
          best = candidates[i];
        }
      }
      placedBoxes.push({ cx: best.centerX, cy: best.centerY });
      return {
        student,
        px,
        py,
        labelX: best.x,
        labelY: best.y,
        anchor: best.anchor,
      };
    });
  }, [studentPixelItems, inspected, biplotArrows]);

  const retainedShowPct =
    mode === "raw2d" ? result.rawFirst2RetainedPct : result.pc2RetainedPct;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">{title}</span>
        <span className="font-mono font-semibold tabular-nums text-[var(--ws-color-primary)]">
          {mode === "raw2d"
            ? `硬选前 2 维 · 仅保留 ${retainedShowPct.toFixed(1)}%`
            : `PCA 2D · 保留 ${retainedShowPct.toFixed(1)}% (${result.students.length} 人)`}
        </span>
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${STAR_W} ${STAR_H}`}
          className="block w-full select-none"
          role="img"
          aria-label="全班 6 维运动数据二维星图与 Biplot 载荷图"
        >
          {/* 网格与轴 */}
          {yTicks.map((yv, idx) => {
            const py = mapStarY(yv, bounds);
            return (
              <g key={`sy-${idx}`}>
                <line
                  x1={STAR_PAD_L}
                  y1={py}
                  x2={STAR_W - STAR_PAD_R}
                  y2={py}
                  stroke="var(--ws-color-border-secondary)"
                  strokeWidth={Math.abs(yv) < 0.05 ? 1.4 : 1}
                />
                <text
                  x={STAR_PAD_L - 8}
                  y={py + 4}
                  textAnchor="end"
                  fontSize={12}
                  fill="var(--ws-color-text-tertiary)"
                >
                  {yv.toFixed(1)}
                </text>
              </g>
            );
          })}

          {xTicks.map((xv, idx) => {
            const px = mapStarX(xv, bounds);
            const isFirst = idx === 0;
            const isLast = idx === xTicks.length - 1;
            return (
              <g key={`sx-${idx}`}>
                <line
                  x1={px}
                  y1={STAR_PAD_T}
                  x2={px}
                  y2={STAR_H - STAR_PAD_B}
                  stroke="var(--ws-color-border-secondary)"
                  strokeWidth={Math.abs(xv) < 0.05 ? 1.4 : 1}
                />
                <text
                  x={isFirst ? px + 4 : isLast ? px - 4 : px}
                  y={STAR_H - STAR_PAD_B + 17}
                  textAnchor={isFirst ? "start" : isLast ? "end" : "middle"}
                  fontSize={12}
                  fill="var(--ws-color-text-tertiary)"
                >
                  {xv.toFixed(1)}
                </text>
              </g>
            );
          })}

          <text
            x={(STAR_PAD_L + STAR_W - STAR_PAD_R) / 2}
            y={STAR_H - 6}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            {mode === "raw2d"
              ? `${result.rawFirst2FeatureNames[0]}（天/周）`
              : `第一主成分 PC1（${(result.model.explainedVarianceRatio[0] * 100).toFixed(1)}% 方差）`}
          </text>
          <text
            x={14}
            y={(STAR_PAD_T + STAR_H - STAR_PAD_B) / 2}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
            transform={`rotate(-90 14 ${(STAR_PAD_T + STAR_H - STAR_PAD_B) / 2})`}
          >
            {mode === "raw2d"
              ? `${result.rawFirst2FeatureNames[1]}（天/周）`
              : `第二主成分 PC2（${((result.model.explainedVarianceRatio[1] ?? 0) * 100).toFixed(1)}% 方差）`}
          </text>

          {/* Biplot 6 维载荷箭头（线段与箭头在散点下方，文字标签统一放在散点上层） */}
          {biplotArrows.map((arr) => {
            if (arr.normScale < 0.04) return null;
            const dx = arr.tipX - arr.originX;
            const dy = arr.tipY - arr.originY;
            const len = Math.hypot(dx, dy) || 1;
            const ux = dx / len;
            const uy = dy / len;
            const headBackX = arr.tipX - ux * 8;
            const headBackY = arr.tipY - uy * 8;
            const perpX = -uy * 4;
            const perpY = ux * 4;
            return (
              <g key={`bp-${arr.dimIndex}`}>
                <line
                  x1={arr.originX}
                  y1={arr.originY}
                  x2={arr.tipX}
                  y2={arr.tipY}
                  stroke="var(--ws-color-error)"
                  strokeWidth={1.8}
                  strokeOpacity={0.78}
                />
                <polygon
                  points={`${arr.tipX},${arr.tipY} ${headBackX + perpX},${headBackY + perpY} ${headBackX - perpX},${headBackY - perpY}`}
                  fill="var(--ws-color-error)"
                  fillOpacity={0.85}
                />
              </g>
            );
          })}

          {/* 32 名同学星图散点 */}
          {studentPixelItems.map(({ student, px, py }) => {
            const meta = PCA_SPORT_TOKEN_META[student.label];
            const isActive = inspected?.id === student.id;
            return (
              <g
                key={student.id}
                role="button"
                tabIndex={0}
                aria-label={`${student.name}（${student.label}${student.isOutlier ? " · 异常样本" : ""}）`}
                aria-pressed={isActive}
                onMouseEnter={() => setHovered(student)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelectStudent?.(isActive ? null : student)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelectStudent?.(isActive ? null : student);
                  }
                }}
                className="cursor-pointer focus:outline-none"
              >
                {student.isOutlier && (
                  <circle
                    cx={px}
                    cy={py}
                    r={10.5}
                    fill="none"
                    stroke="var(--ws-color-error)"
                    strokeWidth={1.6}
                    strokeDasharray="3 2"
                  />
                )}
                {isActive && (
                  <circle
                    cx={px}
                    cy={py}
                    r={12}
                    fill="none"
                    stroke="var(--ws-color-text)"
                    strokeWidth={1.6}
                  />
                )}
                {renderSportMarker(
                  meta.shape,
                  px,
                  py,
                  isActive ? 6.8 : 5.2,
                  meta.color,
                  "var(--ws-color-surface)",
                  1.4,
                )}
              </g>
            );
          })}

          {/* Biplot 6 维载荷标签（绘制在散点之上并带白色描边光晕） */}
          {biplotArrows.map((arr) => {
            if (arr.normScale < 0.04) return null;
            return (
              <text
                key={`bpl-${arr.dimIndex}`}
                x={arr.labelX}
                y={arr.labelY}
                textAnchor="middle"
                fontSize={12}
                fontWeight={600}
                fill="var(--ws-color-error-dark)"
                stroke="var(--ws-color-surface)"
                strokeWidth={3.5}
                strokeLinejoin="round"
                paintOrder="stroke"
                className="pointer-events-none"
              >
                {arr.name}
              </text>
            );
          })}

          {/* 异常生 / 选中学生标签（四向避让散点、Biplot 与已放置标签，带白色光晕） */}
          {labeledStudentAnnotations.map(({ student, labelX, labelY, anchor }) => (
            <text
              key={`st-lbl-${student.id}`}
              x={labelX}
              y={labelY}
              textAnchor={anchor}
              fontSize={12}
              fontWeight={600}
              fill={student.isOutlier ? "var(--ws-color-error-dark)" : "var(--ws-color-text)"}
              stroke="var(--ws-color-surface)"
              strokeWidth={3.5}
              strokeLinejoin="round"
              paintOrder="stroke"
              className="pointer-events-none"
            >
              {student.name}
            </text>
          ))}
        </svg>
      </div>

      {/* 图例 */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-[var(--ws-color-text-secondary)]">
          {SPORT_LABELS_ORDER.map((lb) => {
            const meta = PCA_SPORT_TOKEN_META[lb];
            return (
              <span key={lb} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: meta.color }}
                />
                {lb}
              </span>
            );
          })}
          <span className="inline-flex items-center gap-1.5 text-[var(--ws-color-error-dark)]">
            <span className="h-3 w-3 rounded-full border border-dashed border-[var(--ws-color-error)]" />
            异常问卷生 (08/16/24号)
          </span>
        </div>
        <span className="text-[var(--ws-color-text-tertiary)]">
          悬停或点击同学，查看 6 维真值 vs 2D 还原近似
        </span>
      </div>

      {/* 悬停/选中同学的 6 维真值 vs 2D 还原对比卡片 */}
      <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3 text-xs">
        {inspected ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-[var(--ws-color-text)]">
                  {inspected.name} · {inspected.label}
                </strong>
                {inspected.isOutlier && (
                  <span className="rounded bg-[var(--ws-color-error-soft)] px-2 py-0.5 font-semibold text-[var(--ws-color-error-dark)]">
                    异常样本：{inspected.note || "疑似错填问卷"}
                  </span>
                )}
              </div>
              <span className="font-mono tabular-nums text-[var(--ws-color-text-secondary)]">
                2D 坐标 ({inspected.pc1.toFixed(2)}, {inspected.pc2.toFixed(2)}) · 2D 均方根误差{" "}
                {inspected.reconstructionError2D.toFixed(2)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {result.featureNames.map((fname, j) => (
                <div
                  key={fname}
                  className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 py-1.5 font-mono tabular-nums"
                >
                  <div className="truncate font-sans text-xs text-[var(--ws-color-text-tertiary)]">
                    {fname}
                  </div>
                  <div className="mt-0.5 whitespace-nowrap text-xs font-semibold text-[var(--ws-color-text)]">
                    原{inspected.transformedFeatures[j].toFixed(0)}→
                    <span className="text-[var(--ws-color-primary)]">
                      {inspected.reconstructed2DRaw[j].toFixed(1)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="text-[var(--ws-color-text-tertiary)]">
            悬停或点击任意同学圆点，对比「原始 6 维」与「PCA 2D 还原」。
          </div>
        )}
      </div>
    </div>
  );
};

// ───────────────────────────────────────────────────────────────────────────
// 3. ScreeCovarianceSvg: 可点击碎石图 + 累计方差曲线 + 6×6 相关性热力图
// ───────────────────────────────────────────────────────────────────────────

interface ScreeCovarianceSvgProps {
  model: PcaModelResult;
  selectedK: number;
  onSelectK?: (k: number) => void;
  layout?: "split" | "scree-only" | "heatmap-only";
  screeTitle?: string;
  heatmapTitle?: string;
}

export const ScreeCovarianceSvg: React.FC<ScreeCovarianceSvgProps> = ({
  model,
  selectedK,
  onSelectK,
  layout = "split",
  screeTitle = "碎石图与累计保留率（点击任意主成分柱预览 k 维重建）",
  heatmapTitle = "6×6 特征皮尔逊相关性热力图（看清哪些维度高度冗余）",
}) => {
  const kCount = model.eigenvalues.length;
  const activeCumPct = (model.cumulativeVarianceRatio[Math.max(0, selectedK - 1)] ?? 1) * 100;

  const cumLinePath = useMemo(() => {
    if (kCount === 0) return "";
    return model.cumulativeVarianceRatio
      .map((ratio, idx) => {
        const { center } = mapScreeBarX(idx, kCount);
        const py = mapScreeY(ratio * 100);
        return `${idx === 0 ? "M" : "L"}${center.toFixed(1)},${py.toFixed(1)}`;
      })
      .join(" ");
  }, [model.cumulativeVarianceRatio, kCount]);

  const screeBlock = (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">{screeTitle}</span>
        <span className="font-mono font-semibold tabular-nums text-[var(--ws-color-primary)]">
          <MathFormula tex={`k = ${selectedK}`} /> 累计保留 {activeCumPct.toFixed(1)}%
        </span>
      </div>
      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${SCREE_W} ${SCREE_H}`}
          className="block w-full select-none"
          role="img"
          aria-label="主成分碎石图与累计保留方差曲线"
        >
          {[0, 25, 50, 75, 85, 100].map((pct) => {
            const py = mapScreeY(pct);
            const isTarget = pct === 85;
            return (
              <g key={`sc-${pct}`}>
                <line
                  x1={SCREE_PAD_L}
                  y1={py}
                  x2={SCREE_W - SCREE_PAD_R}
                  y2={py}
                  stroke={isTarget ? "var(--ws-color-warning)" : "var(--ws-color-border-secondary)"}
                  strokeWidth={isTarget ? 1.4 : 1}
                  strokeDasharray={isTarget ? "5 3" : undefined}
                />
                <text
                  x={SCREE_PAD_L - 8}
                  y={py + 4}
                  textAnchor="end"
                  fontSize={12}
                  fill={isTarget ? "var(--ws-color-warning)" : "var(--ws-color-text-tertiary)"}
                >
                  {pct}%
                </text>
              </g>
            );
          })}

          {model.explainedVarianceRatio.map((ratio, idx) => {
            const k = idx + 1;
            const { x, w, center } = mapScreeBarX(idx, kCount);
            const pct = ratio * 100;
            const barTop = mapScreeY(pct);
            const barBottom = mapScreeY(0);
            const barH = Math.max(2, barBottom - barTop);
            const kept = k <= selectedK;

            return (
              <g
                key={`bar-${k}`}
                onClick={() => onSelectK?.(k)}
                className={onSelectK ? "cursor-pointer" : "cursor-default"}
              >
                <rect
                  x={x}
                  y={barTop}
                  width={w}
                  height={barH}
                  rx={4}
                  fill={kept ? "var(--ws-color-primary)" : "var(--ws-color-border-strong)"}
                  fillOpacity={kept ? 0.85 : 0.45}
                />
                <text
                  x={center}
                  y={idx === 0 ? Math.max(16, barTop - 15) : Math.max(16, barTop - 8)}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={kept ? 700 : 400}
                  fill={kept ? "var(--ws-color-primary)" : "var(--ws-color-text-tertiary)"}
                  stroke="var(--ws-color-surface)"
                  strokeWidth={3.5}
                  strokeLinejoin="round"
                  paintOrder="stroke"
                >
                  {pct.toFixed(1)}%
                </text>
                <text
                  x={center}
                  y={SCREE_H - SCREE_PAD_B + 17}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={k === selectedK ? 700 : 400}
                  fill={k === selectedK ? "var(--ws-color-indigo)" : "var(--ws-color-text-secondary)"}
                >
                  PC{k}
                </text>
              </g>
            );
          })}

          {cumLinePath && (
            <path
              d={cumLinePath}
              fill="none"
              stroke="var(--ws-color-indigo)"
              strokeWidth={2.4}
            />
          )}

          {model.cumulativeVarianceRatio.map((ratio, idx) => {
            const k = idx + 1;
            const { center } = mapScreeBarX(idx, kCount);
            const cy = mapScreeY(ratio * 100);
            const isSel = k === selectedK;
            return (
              <g
                key={`cum-${k}`}
                onClick={() => onSelectK?.(k)}
                className={onSelectK ? "cursor-pointer" : "cursor-default"}
              >
                <circle
                  cx={center}
                  cy={cy}
                  r={isSel ? 6.5 : 4.5}
                  fill={isSel ? "var(--ws-color-indigo)" : "var(--ws-color-surface)"}
                  stroke="var(--ws-color-indigo)"
                  strokeWidth={2}
                />
                {idx > 0 && (
                  <text
                    x={center}
                    y={Math.max(16, cy - 11)}
                    textAnchor="middle"
                    fontSize={12}
                    fontWeight={isSel ? 700 : 500}
                    fill="var(--ws-color-indigo)"
                    stroke="var(--ws-color-surface)"
                    strokeWidth={3.5}
                    strokeLinejoin="round"
                    paintOrder="stroke"
                  >
                    {(ratio * 100).toFixed(0)}%
                  </text>
                )}
              </g>
            );
          })}

          <text
            x={(SCREE_PAD_L + SCREE_W - SCREE_PAD_R) / 2}
            y={SCREE_H - 6}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            主成分编号（柱状=单维贡献 · 折线=累计信息保留率 · 橙线=85% 目标）
          </text>
        </svg>
      </div>
    </div>
  );

  const dims = model.featureNames;
  const nDims = dims.length;
  const cellW = nDims > 0 ? (HEAT_W - HEAT_PAD_L - HEAT_PAD_R) / nDims : 50;
  const cellH = nDims > 0 ? (HEAT_H - HEAT_PAD_T - HEAT_PAD_B) / nDims : 36;

  const heatmapBlock = (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">{heatmapTitle}</span>
        <span className="font-mono text-xs text-[var(--ws-color-text-secondary)]">
          绿=正相关 · 红=负相关
        </span>
      </div>
      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${HEAT_W} ${HEAT_H}`}
          className="block w-full select-none"
          role="img"
          aria-label="特征相关系数矩阵热力图"
        >
          {model.correlationMatrix.map((row, rIdx) => (
            <g key={`hr-${rIdx}`}>
              <text
                x={HEAT_PAD_L - 8}
                y={HEAT_PAD_T + (rIdx + 0.5) * cellH + 4}
                textAnchor="end"
                fontSize={12}
                fontWeight={500}
                fill="var(--ws-color-text-secondary)"
              >
                {dims[rIdx]}
              </text>
              {row.map((val, cIdx) => {
                const absVal = Math.min(1, Math.abs(val));
                const x = HEAT_PAD_L + cIdx * cellW;
                const y = HEAT_PAD_T + rIdx * cellH;
                const isHigh = absVal >= 0.65;
                const fillColor =
                  val >= 0 ? "var(--ws-color-primary)" : "var(--ws-color-error)";
                return (
                  <g key={`hc-${rIdx}-${cIdx}`}>
                    <rect
                      x={x + 1.5}
                      y={y + 1.5}
                      width={Math.max(4, cellW - 3)}
                      height={Math.max(4, cellH - 3)}
                      rx={4}
                      fill={fillColor}
                      fillOpacity={0.08 + absVal * 0.78}
                      stroke="var(--ws-color-border-secondary)"
                      strokeWidth={0.8}
                    />
                    <text
                      x={x + cellW / 2}
                      y={y + cellH / 2 + 4}
                      textAnchor="middle"
                      fontSize={12}
                      fontWeight={isHigh ? 700 : 500}
                      fill={isHigh ? "var(--ws-color-surface)" : "var(--ws-color-text)"}
                    >
                      {val.toFixed(2)}
                    </text>
                  </g>
                );
              })}
            </g>
          ))}

          {dims.map((nm, cIdx) => (
            <text
              key={`hcol-${cIdx}`}
              x={HEAT_PAD_L + (cIdx + 0.5) * cellW}
              y={HEAT_H - HEAT_PAD_B + 18}
              textAnchor="middle"
              fontSize={12}
              fontWeight={500}
              fill="var(--ws-color-text-secondary)"
            >
              {nm.slice(0, 4)}
            </text>
          ))}

          <text
            x={(HEAT_PAD_L + HEAT_W - HEAT_PAD_R) / 2}
            y={HEAT_H - 8}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            高相关对（如 0.93 / 0.81）代表信息高度重叠，正是 PCA 能大幅压缩的源泉
          </text>
        </svg>
      </div>
    </div>
  );

  if (layout === "scree-only") return screeBlock;
  if (layout === "heatmap-only") return heatmapBlock;

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {screeBlock}
      {heatmapBlock}
    </div>
  );
};

// ───────────────────────────────────────────────────────────────────────────
// 4. NonlinearRingsPcaSvg: 同心圆非线性流形反例，证明线性 PCA 无法切开弯曲流形
// ───────────────────────────────────────────────────────────────────────────

interface NonlinearRingsPcaSvgProps {
  points: (Point2D & { ringLabel: "内圈" | "外环" })[];
  thetaDeg: number;
  title?: string;
}

export const NonlinearRingsPcaSvg: React.FC<NonlinearRingsPcaSvgProps> = ({
  points,
  thetaDeg,
  title = "非线性同心圆反例：任何直线投影方向都会让内圈与外环混叠",
}) => {
  const rad = (thetaDeg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const axisLine = clipAxisLineInBox(0, 0, thetaDeg, -1.15, 1.15, -1.15, 1.15);

  const projected = useMemo(() => {
    const items = points.map((p) => {
      const t = p.x * ux + p.y * uy;
      return {
        ...p,
        t,
        projX: t * ux,
        projY: t * uy,
      };
    });
    const sorted = [...items].sort((a, b) => a.t - b.t);
    let bestAcc = 0;
    for (let i = 0; i <= sorted.length; i += 1) {
      const cut = i === 0 ? -9 : i === sorted.length ? 9 : (sorted[i - 1].t + sorted[i].t) / 2;
      const a1 =
        sorted.filter((v) => (v.t <= cut ? "内圈" : "外环") === v.ringLabel).length /
        Math.max(1, sorted.length);
      const a2 =
        sorted.filter((v) => (v.t > cut ? "内圈" : "外环") === v.ringLabel).length /
        Math.max(1, sorted.length);
      bestAcc = Math.max(bestAcc, a1, a2);
    }
    return { items, bestLinearSepPct: bestAcc * 100 };
  }, [points, ux, uy]);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">{title}</span>
        <span className="font-mono font-semibold tabular-nums text-[var(--ws-color-error)]">
          当前 {thetaDeg.toFixed(0)}° 最佳 1D 切分仅 {projected.bestLinearSepPct.toFixed(1)}%
        </span>
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${RING_W} ${RING_H}`}
          className="block w-full select-none"
          role="img"
          aria-label="同心圆非线性分布线性 PCA 失效反例图"
        >
          {[-1, -0.5, 0, 0.5, 1].map((v) => (
            <g key={`rg-${v}`}>
              <line
                x1={RING_PAD_L}
                y1={mapRingY(v)}
                x2={RING_W - RING_PAD_R}
                y2={mapRingY(v)}
                stroke="var(--ws-color-border-secondary)"
                strokeWidth={v === 0 ? 1.3 : 1}
              />
              <text
                x={RING_PAD_L - 8}
                y={mapRingY(v) + 4}
                textAnchor="end"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
              >
                {v.toFixed(1)}
              </text>
              <line
                x1={mapRingX(v)}
                y1={RING_PAD_T}
                x2={mapRingX(v)}
                y2={RING_H - RING_PAD_B}
                stroke="var(--ws-color-border-secondary)"
                strokeWidth={v === 0 ? 1.3 : 1}
              />
              <text
                x={mapRingX(v)}
                y={RING_H - RING_PAD_B + 17}
                textAnchor="middle"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
              >
                {v.toFixed(1)}
              </text>
            </g>
          ))}

          <line
            x1={mapRingX(axisLine[0][0])}
            y1={mapRingY(axisLine[0][1])}
            x2={mapRingX(axisLine[1][0])}
            y2={mapRingY(axisLine[1][1])}
            stroke="var(--ws-color-indigo)"
            strokeWidth={2.2}
          />

          {projected.items.map((pt) => (
            <g key={pt.id}>
              <line
                x1={mapRingX(pt.x)}
                y1={mapRingY(pt.y)}
                x2={mapRingX(pt.projX)}
                y2={mapRingY(pt.projY)}
                stroke="var(--ws-color-border-strong)"
                strokeWidth={1}
                strokeOpacity={0.55}
              />
              <circle
                cx={mapRingX(pt.projX)}
                cy={mapRingY(pt.projY)}
                r={3.2}
                fill={pt.ringLabel === "内圈" ? "var(--ws-color-success)" : "var(--ws-color-error)"}
                fillOpacity={0.9}
              />
              <circle
                cx={mapRingX(pt.x)}
                cy={mapRingY(pt.y)}
                r={4.8}
                fill={pt.ringLabel === "内圈" ? "var(--ws-color-success)" : "var(--ws-color-error)"}
                stroke="var(--ws-color-surface)"
                strokeWidth={1.3}
              />
            </g>
          ))}

          <text
            x={(RING_PAD_L + RING_W - RING_PAD_R) / 2}
            y={RING_H - 6}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            绿点（内圈）被红点（外环）360° 包围：直线上投影必然左右重叠！
          </text>
        </svg>
      </div>

      <div className={cn("rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs text-[var(--ws-color-text-secondary)]")}>
        任意直线投影都会让内圈绿点与外环红点混叠；处理弯曲或同心流形需用{" "}
        <strong>Kernel PCA</strong> 或引入 <MathFormula tex="r^2 = x^2 + y^2" /> 非线性升维。
      </div>
    </div>
  );
};
