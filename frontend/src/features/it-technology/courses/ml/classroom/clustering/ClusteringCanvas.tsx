import React, { useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { MathFormula } from "../../../../classroom/MathFormula";
import {
  projectRgbTo2D,
  rgbToCss,
  type ClusterAlgoMode,
  type ClusterPoint,
  type DbscanRole,
  type ElbowPoint,
  type InitStabilityBenchmark,
  type KDistanceResult,
  type KMeansFrame,
  type KMeansPlusPlusStep,
  type PhotoQuantizationResult,
  type SilhouetteProfile,
} from "./clusteringEngine";

const PHOTO_CELL = 8;

const SCATTER_W = 540;
const SCATTER_H = 386;
const PAD_X0 = 48;
const PAD_Y0 = 22;
const PLOT_W = 462;
const PLOT_H = 304;

const CLOUD_W = 520;
const CLOUD_H = 336;
const CLOUD_CX0 = CLOUD_W / 2;
const CLOUD_CY0 = CLOUD_H / 2;
const CLOUD_SCALE = 152;

function mapCloudPt(x2d: number, y2d: number): [number, number] {
  return [CLOUD_CX0 + x2d * CLOUD_SCALE, CLOUD_CY0 + y2d * CLOUD_SCALE];
}

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

const ELBOW_W = 520;
const ELBOW_H = 220;
const EL_PAD_X = 52;
const EL_PAD_Y = 30;
const EL_PLOT_W = 440;
const EL_PLOT_H = 148;

const CHART_W = 520;
const CHART_H = 242;
const CH_PAD_X = 54;
const CH_PAD_Y = 30;
const CH_PLOT_W = 440;
const CH_PLOT_H = 168;

const KNIFE_W = 520;
const KNIFE_PAD_L = 94;
const KNIFE_PAD_R = 24;
const KNIFE_PAD_T = 30;
const KNIFE_PAD_B = 34;

const CLUSTER_COLORS = [
  "var(--ws-color-primary)",
  "var(--ws-color-indigo)",
  "var(--ws-color-warning)",
  "var(--ws-color-error)",
  "var(--ws-color-purple)",
  "var(--ws-color-info)",
  "var(--ws-color-success)",
  "var(--ws-color-accent)",
] as const;

function getClusterColor(clusterId: number): string {
  if (clusterId < 0) return "var(--ws-color-text-tertiary)";
  return CLUSTER_COLORS[clusterId % CLUSTER_COLORS.length];
}

function roleLabel(role: DbscanRole): string {
  if (role === "core") return "核心点";
  if (role === "border") return "边界点";
  return "离群噪点";
}

interface CampusPhotoQuantSvgProps {
  result: PhotoQuantizationResult;
  highlightedIndex?: number | null;
  onHighlightIndex?: (idx: number | null) => void;
  seedPickMode?: boolean;
  pickedPixelIndices?: number[];
  onTogglePixelSeed?: (pixelIdx: number) => void;
}

export const CampusPhotoQuantSvg: React.FC<CampusPhotoQuantSvgProps> = ({
  result,
  highlightedIndex = null,
  onHighlightIndex,
  seedPickMode = false,
  pickedPixelIndices = [],
  onTogglePixelSeed,
}) => {
  const { scene, K, palette, assignments, quantizedPixels, mse } = result;
  const svgW = scene.width * PHOTO_CELL;
  const svgH = scene.height * PHOTO_CELL;

  const paletteGridClass =
    palette.length <= 2
      ? "grid-cols-2"
      : palette.length <= 4
        ? "grid-cols-2 md:grid-cols-4"
        : palette.length === 5
          ? "grid-cols-2 sm:grid-cols-3 xl:grid-cols-5"
          : "grid-cols-2 sm:grid-cols-4";

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        {/* 原图 */}
        <div className="space-y-1.5 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
            <span className="truncate font-semibold text-[var(--ws-color-text)]">
              原图：{scene.title}
            </span>
            <span className="shrink-0 whitespace-nowrap font-mono text-[var(--ws-color-text-tertiary)] tabular-nums">
              {seedPickMode
                ? `点图选种 ${pickedPixelIndices.length}/5`
                : `${scene.width}×${scene.height} RGB`}
            </span>
          </div>
          <div className="overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)]">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className={cn(
                "block w-full select-none",
                seedPickMode ? "cursor-crosshair" : "cursor-default",
              )}
              role="img"
              aria-label={`${scene.title}原始校园像素风景照`}
            >
              {scene.pixels.map((rgb, i) => {
                const col = i % scene.width;
                const row = Math.floor(i / scene.width);
                const isPicked = pickedPixelIndices.includes(i);
                return (
                  <rect
                    key={i}
                    x={col * PHOTO_CELL}
                    y={row * PHOTO_CELL}
                    width={PHOTO_CELL + 0.35}
                    height={PHOTO_CELL + 0.35}
                    fill={rgbToCss(rgb)}
                    stroke={isPicked ? "var(--ws-color-surface)" : "none"}
                    strokeWidth={isPicked ? 1.2 : 0}
                    onClick={() => {
                      if (seedPickMode && onTogglePixelSeed) {
                        onTogglePixelSeed(i);
                      }
                    }}
                  />
                );
              })}

              {/* 人类自选种子钉子标记 */}
              {pickedPixelIndices.map((pxIdx, idx) => {
                const col = pxIdx % scene.width;
                const row = Math.floor(pxIdx / scene.width);
                const cx = col * PHOTO_CELL + PHOTO_CELL / 2;
                const cy = row * PHOTO_CELL + PHOTO_CELL / 2;
                const rgb = scene.pixels[pxIdx] ?? [0, 0, 0];
                const lum = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
                const textFill =
                  lum > 155 ? "var(--ws-color-text)" : "var(--ws-color-surface)";
                return (
                  <g
                    key={`seed-pin-${pxIdx}`}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      if (seedPickMode && onTogglePixelSeed) {
                        onTogglePixelSeed(pxIdx);
                      }
                    }}
                    className={seedPickMode ? "cursor-pointer" : undefined}
                  >
                    <circle
                      cx={cx}
                      cy={cy}
                      r={8.5}
                      fill={rgbToCss(rgb)}
                      stroke="var(--ws-color-surface)"
                      strokeWidth={2.2}
                    />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={10}
                      fill="none"
                      stroke="var(--ws-color-text)"
                      strokeWidth={1.1}
                    />
                    <text
                      x={cx}
                      y={cy + 4}
                      textAnchor="middle"
                      fontSize={12}
                      fontWeight={700}
                      fill={textFill}
                    >
                      {idx + 1}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* K 色主题重绘图 */}
        <div className="space-y-1.5 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
            <span className="whitespace-nowrap font-semibold text-[var(--ws-color-primary)]">
              {K} 色 K-Means++ 重绘图
            </span>
            <span className="shrink-0 whitespace-nowrap font-mono text-[var(--ws-color-text-secondary)] tabular-nums">
              <MathFormula tex={String.raw`\text{MSE}`} /> = {mse}
            </span>
          </div>
          <div className="overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)]">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="block w-full select-none"
              role="img"
              aria-label={`${scene.title}${K}色聚类主题重绘图`}
            >
              {quantizedPixels.map((rgb, i) => {
                const col = i % scene.width;
                const row = Math.floor(i / scene.width);
                const clusterIdx = assignments[i];
                const dimmed =
                  highlightedIndex !== null && highlightedIndex !== clusterIdx;
                const activeMatch =
                  highlightedIndex !== null && highlightedIndex === clusterIdx;
                return (
                  <rect
                    key={i}
                    x={col * PHOTO_CELL}
                    y={row * PHOTO_CELL}
                    width={PHOTO_CELL + 0.35}
                    height={PHOTO_CELL + 0.35}
                    fill={rgbToCss(rgb)}
                    fillOpacity={dimmed ? 0.16 : 1}
                    stroke={activeMatch ? "var(--ws-color-text)" : "none"}
                    strokeWidth={activeMatch ? 0.8 : 0}
                  />
                );
              })}
            </svg>
          </div>
        </div>
      </div>

      {/* 提取出的 K 色主题色卡 */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[var(--ws-color-text)]">
            {K} 色主题色卡（点击或悬停定位原画与 3D 色云）
          </span>
          {highlightedIndex !== null && (
            <button
              type="button"
              onClick={() => onHighlightIndex?.(null)}
              className="text-xs font-medium text-[var(--ws-color-primary)] hover:underline"
            >
              取消高亮显示全部
            </button>
          )}
        </div>
        <div className={cn("grid gap-2", paletteGridClass)}>
          {palette.map((sw) => {
            const active = highlightedIndex === sw.index;
            return (
              <button
                key={`${sw.index}-${sw.hex}`}
                type="button"
                onClick={() => onHighlightIndex?.(active ? null : sw.index)}
                onMouseEnter={() => onHighlightIndex?.(sw.index)}
                onMouseLeave={() => onHighlightIndex?.(null)}
                className={cn(
                  "rounded-lg border p-2.5 text-left text-xs transition-all",
                  active
                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] ring-1 ring-[var(--ws-color-primary)]"
                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] hover:border-[var(--ws-color-border-strong)]",
                )}
              >
                <div
                  className="mb-2 h-6 w-full rounded border border-[var(--ws-color-border-secondary)]"
                  style={{ backgroundColor: sw.css }}
                />
                <div className="flex items-center justify-between gap-1 text-xs">
                  <span className="whitespace-nowrap font-semibold text-[var(--ws-color-text)]">
                    主色 {sw.index + 1}
                  </span>
                  <span className="whitespace-nowrap font-mono font-semibold text-[var(--ws-color-primary)] tabular-nums">
                    {sw.ratio}%
                  </span>
                </div>
                <div className="mt-0.5 font-mono text-xs text-[var(--ws-color-text-tertiary)] tabular-nums">
                  {sw.hex}
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--ws-color-surface-2)]">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(4, Math.min(100, sw.ratio))}%`,
                      backgroundColor: sw.css,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface RgbColorCloud3DSvgProps {
  result: PhotoQuantizationResult;
  highlightedIndex?: number | null;
  onHighlightIndex?: (idx: number | null) => void;
}

const RGB_CUBE_CORNERS: [number, number, number][] = [
  [0, 0, 0],
  [255, 0, 0],
  [0, 255, 0],
  [255, 255, 0],
  [0, 0, 255],
  [255, 0, 255],
  [0, 255, 255],
  [255, 255, 255],
];

const RGB_CUBE_EDGES: [number, number][] = [
  [0, 1],
  [0, 2],
  [0, 4],
  [1, 3],
  [1, 5],
  [2, 3],
  [2, 6],
  [4, 5],
  [4, 6],
  [3, 7],
  [5, 7],
  [6, 7],
];

export const RgbColorCloud3DSvg: React.FC<RgbColorCloud3DSvgProps> = ({
  result,
  highlightedIndex = null,
  onHighlightIndex,
}) => {
  const [yawDeg, setYawDeg] = useState<number>(38);
  const [pitchDeg, setPitchDeg] = useState<number>(24);
  const dragRef = useRef<{ active: boolean; x: number; y: number; yaw: number; pitch: number }>({
    active: false,
    x: 0,
    y: 0,
    yaw: 38,
    pitch: 24,
  });

  const projectedCorners = useMemo(
    () =>
      RGB_CUBE_CORNERS.map((rgb) => {
        const p = projectRgbTo2D(rgb, yawDeg, pitchDeg);
        const [sx, sy] = mapCloudPt(p.x2d, p.y2d);
        return { sx, sy, depth: p.depth };
      }),
    [yawDeg, pitchDeg],
  );

  const projectedCenters = useMemo(
    () =>
      result.palette.map((sw) => {
        const p = projectRgbTo2D(sw.rgb, yawDeg, pitchDeg);
        const [sx, sy] = mapCloudPt(p.x2d, p.y2d);
        return { sw, sx, sy, depth: p.depth, scale: p.scale };
      }),
    [result.palette, yawDeg, pitchDeg],
  );

  const projectedPixels = useMemo(() => {
    const list = result.scene.pixels.map((rgb, i) => {
      const p = projectRgbTo2D(rgb, yawDeg, pitchDeg);
      const [sx, sy] = mapCloudPt(p.x2d, p.y2d);
      return {
        idx: i,
        rgb,
        css: rgbToCss(rgb),
        clusterIdx: result.assignments[i] ?? 0,
        sx,
        sy,
        depth: p.depth,
        scale: p.scale,
      };
    });
    list.sort((a, b) => a.depth - b.depth);
    return list;
  }, [result.scene.pixels, result.assignments, yawDeg, pitchDeg]);

  const centerByCluster = useMemo(() => {
    const map = new Map<number, (typeof projectedCenters)[number]>();
    projectedCenters.forEach((c) => map.set(c.sw.index, c));
    return map;
  }, [projectedCenters]);

  const rAxisEnd = projectedCorners[1];
  const gAxisEnd = projectedCorners[2];
  const bAxisEnd = projectedCorners[4];
  const originCorner = projectedCorners[0];

  const placeAxisLabel = (end: { sx: number; sy: number }) => {
    const dx = end.sx - CLOUD_CX0;
    const dy = end.sy - CLOUD_CY0;
    const len = Math.max(1, Math.hypot(dx, dy));
    return {
      lx: clampVal(end.sx + (dx / len) * 18, 28, CLOUD_W - 28),
      ly: clampVal(end.sy + (dy / len) * 16 + 4, 18, CLOUD_H - 12),
    };
  };
  const rLabelPos = placeAxisLabel(rAxisEnd);
  const gLabelPos = placeAxisLabel(gAxisEnd);
  const bLabelPos = placeAxisLabel(bAxisEnd);

  const centerLabelPositions = useMemo(() => {
    const sorted = projectedCenters.slice().sort((a, b) => a.depth - b.depth);
    const placed: { x: number; y: number }[] = [
      { x: rLabelPos.lx, y: rLabelPos.ly },
      { x: gLabelPos.lx, y: gLabelPos.ly },
      { x: bLabelPos.lx, y: bLabelPos.ly },
    ];
    return sorted.map((item) => {
      const candidates: [number, number][] = [
        [item.sx, item.sy - 13],
        [item.sx, item.sy + 21],
        [item.sx - 24, item.sy + 4],
        [item.sx + 24, item.sy + 4],
      ];
      let best: [number, number] = candidates[0];
      let bestPenalty = Number.POSITIVE_INFINITY;
      for (const [cxCand, cyCand] of candidates) {
        const clampedX = clampVal(cxCand, 26, CLOUD_W - 26);
        const clampedY = clampVal(cyCand, 16, CLOUD_H - 10);
        let penalty = 0;
        for (const p of placed) {
          if (Math.abs(clampedX - p.x) < 40 && Math.abs(clampedY - p.y) < 18) {
            penalty += 100;
          }
        }
        if (penalty < bestPenalty) {
          bestPenalty = penalty;
          best = [clampedX, clampedY];
        }
      }
      placed.push({ x: best[0], y: best[1] });
      return { ...item, lx: best[0], ly: best[1] };
    });
  }, [projectedCenters, rLabelPos.lx, rLabelPos.ly, gLabelPos.lx, gLabelPos.ly, bLabelPos.lx, bLabelPos.ly]);

  return (
    <div className="space-y-3 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">
          3D RGB 颜色云空间投影（{result.scene.pixels.length} 点 →{" "}
          <MathFormula tex={String.raw`K = ${result.K}`} /> 质心）
        </span>
        <div className="flex flex-wrap gap-1">
          {[
            { label: "默认斜视", y: 38, p: 24 },
            { label: "看 R-G 面", y: 0, p: 0 },
            { label: "看 G-B 面", y: -90, p: 0 },
            { label: "旋转 +30°", y: yawDeg + 30, p: pitchDeg },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setYawDeg(((preset.y + 180) % 360) - 180);
                setPitchDeg(preset.p);
              }}
              className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 py-0.5 text-xs text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)] hover:text-[var(--ws-color-primary)]"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${CLOUD_W} ${CLOUD_H}`}
          className="block w-full touch-none cursor-grab select-none active:cursor-grabbing"
          role="img"
          aria-label="可拖拽旋转的三维 RGB 颜色点云聚类投影图"
          onPointerDown={(ev) => {
            ev.currentTarget.setPointerCapture?.(ev.pointerId);
            dragRef.current = {
              active: true,
              x: ev.clientX,
              y: ev.clientY,
              yaw: yawDeg,
              pitch: pitchDeg,
            };
          }}
          onPointerMove={(ev) => {
            if (!dragRef.current.active) return;
            const dx = ev.clientX - dragRef.current.x;
            const dy = ev.clientY - dragRef.current.y;
            const nextYaw = ((dragRef.current.yaw + dx * 0.65 + 540) % 360) - 180;
            const nextPitch = Math.max(-75, Math.min(75, dragRef.current.pitch + dy * 0.55));
            setYawDeg(Math.round(nextYaw));
            setPitchDeg(Math.round(nextPitch));
          }}
          onPointerUp={() => {
            dragRef.current.active = false;
          }}
          onPointerCancel={() => {
            dragRef.current.active = false;
          }}
          onPointerLeave={() => {
            dragRef.current.active = false;
          }}
        >
          {/* 立方体棱边 */}
          {RGB_CUBE_EDGES.map(([a, b], idx) => (
            <line
              key={`edge-${idx}`}
              x1={projectedCorners[a].sx}
              y1={projectedCorners[a].sy}
              x2={projectedCorners[b].sx}
              y2={projectedCorners[b].sy}
              stroke="var(--ws-color-border)"
              strokeWidth={1}
              strokeDasharray={a === 0 || b === 0 ? undefined : "3 3"}
              strokeOpacity={0.65}
            />
          ))}

          {/* R / G / B 主坐标轴 */}
          <line
            x1={originCorner.sx}
            y1={originCorner.sy}
            x2={rAxisEnd.sx}
            y2={rAxisEnd.sy}
            stroke="var(--ws-color-error)"
            strokeWidth={1.8}
          />
          <line
            x1={originCorner.sx}
            y1={originCorner.sy}
            x2={gAxisEnd.sx}
            y2={gAxisEnd.sy}
            stroke="var(--ws-color-success)"
            strokeWidth={1.8}
          />
          <line
            x1={originCorner.sx}
            y1={originCorner.sy}
            x2={bAxisEnd.sx}
            y2={bAxisEnd.sy}
            stroke="var(--ws-color-info)"
            strokeWidth={1.8}
          />

          <text
            x={rLabelPos.lx}
            y={rLabelPos.ly}
            textAnchor="middle"
            fontSize={12}
            fontWeight={700}
            fill="var(--ws-color-error)"
            paintOrder="stroke"
            stroke="var(--ws-color-surface)"
            strokeWidth={3.5}
          >
            R(红)
          </text>
          <text
            x={gLabelPos.lx}
            y={gLabelPos.ly}
            textAnchor="middle"
            fontSize={12}
            fontWeight={700}
            fill="var(--ws-color-success)"
            paintOrder="stroke"
            stroke="var(--ws-color-surface)"
            strokeWidth={3.5}
          >
            G(绿)
          </text>
          <text
            x={bLabelPos.lx}
            y={bLabelPos.ly}
            textAnchor="middle"
            fontSize={12}
            fontWeight={700}
            fill="var(--ws-color-info)"
            paintOrder="stroke"
            stroke="var(--ws-color-surface)"
            strokeWidth={3.5}
          >
            B(蓝)
          </text>

          {/* 采样像素与所属颜色中心的连线 */}
          {projectedPixels.map((pt) => {
            const center = centerByCluster.get(pt.clusterIdx);
            if (!center) return null;
            const isHighlighted =
              highlightedIndex === null
                ? pt.idx % 10 === 0
                : pt.clusterIdx === highlightedIndex && pt.idx % 6 === 0;
            if (!isHighlighted) return null;
            return (
              <line
                key={`link-${pt.idx}`}
                x1={pt.sx}
                y1={pt.sy}
                x2={center.sx}
                y2={center.sy}
                stroke={center.sw.css}
                strokeWidth={highlightedIndex !== null ? 1.15 : 0.75}
                strokeOpacity={highlightedIndex !== null ? 0.52 : 0.32}
              />
            );
          })}

          {/* 三维像素点云 */}
          {projectedPixels.map((pt) => {
            const dimmed =
              highlightedIndex !== null && highlightedIndex !== pt.clusterIdx;
            const radius = (highlightedIndex === pt.clusterIdx ? 2.6 : 1.8) * pt.scale;
            return (
              <circle
                key={`px-${pt.idx}`}
                cx={pt.sx}
                cy={pt.sy}
                r={radius}
                fill={pt.css}
                fillOpacity={dimmed ? 0.14 : 0.9}
                stroke="var(--ws-color-border-strong)"
                strokeWidth={dimmed ? 0 : 0.3}
              />
            );
          })}

          {/* K 个 RGB 主题色质心标点 */}
          {centerLabelPositions.map(({ sw, sx, sy, lx, ly }) => {
            const active = highlightedIndex === sw.index;
            return (
              <g
                key={`c3d-${sw.index}`}
                onMouseEnter={() => onHighlightIndex?.(sw.index)}
                onMouseLeave={() => onHighlightIndex?.(null)}
                onClick={() => onHighlightIndex?.(active ? null : sw.index)}
                className="cursor-pointer"
              >
                <circle
                  cx={sx}
                  cy={sy}
                  r={active ? 10 : 7.5}
                  fill={sw.css}
                  stroke="var(--ws-color-text)"
                  strokeWidth={active ? 2.4 : 1.6}
                />
                <text
                  x={lx}
                  y={ly}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={700}
                  fill="var(--ws-color-text)"
                  paintOrder="stroke"
                  stroke="var(--ws-color-surface)"
                  strokeWidth={3.5}
                >
                  主色{sw.index + 1}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="grid gap-3 text-xs sm:grid-cols-2">
        <label className="block space-y-1">
          <div className="flex justify-between">
            <span>水平旋转 Yaw（可拖拽画布）</span>
            <span className="font-mono font-semibold tabular-nums">{yawDeg}°</span>
          </div>
          <input
            type="range"
            aria-label="3D RGB 水平旋转视角"
            min="-180"
            max="180"
            step="2"
            value={yawDeg}
            onChange={(e) => setYawDeg(Number(e.target.value))}
            className="w-full accent-[var(--ws-color-primary)]"
          />
        </label>
        <label className="block space-y-1">
          <div className="flex justify-between">
            <span>俯仰角度 Pitch</span>
            <span className="font-mono font-semibold tabular-nums">{pitchDeg}°</span>
          </div>
          <input
            type="range"
            aria-label="3D RGB 俯仰角度"
            min="-75"
            max="75"
            step="2"
            value={pitchDeg}
            onChange={(e) => setPitchDeg(Number(e.target.value))}
            className="w-full accent-[var(--ws-color-indigo)]"
          />
        </label>
      </div>
    </div>
  );
};

interface ClusterScatterSvgProps {
  points: ClusterPoint[];
  mode: ClusterAlgoMode;
  assignments: number[];
  centroids?: [number, number][];
  prevCentroids?: [number, number][];
  roles?: DbscanRole[];
  neighborCounts?: number[];
  eps?: number;
  minPts?: number;
  activeSeedIdx?: number | null;
  wavePointIndices?: number[];
  title?: string;
  interactive?: boolean;
  onAddPoint?: (x: number, y: number) => void;
  onRemovePoint?: (id: string) => void;
}

export const ClusterScatterSvg: React.FC<ClusterScatterSvgProps> = ({
  points,
  mode,
  assignments,
  centroids = [],
  prevCentroids = [],
  roles = [],
  neighborCounts = [],
  eps = 0.26,
  minPts = 4,
  activeSeedIdx = null,
  wavePointIndices = [],
  title,
  interactive = false,
  onAddPoint,
  onRemovePoint,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const domain = useMemo(() => {
    let maxCoord = 1;
    for (const pt of points) {
      maxCoord = Math.max(maxCoord, Math.abs(pt.x), Math.abs(pt.y));
    }
    for (const c of centroids) {
      maxCoord = Math.max(maxCoord, Math.abs(c[0]), Math.abs(c[1]));
    }
    return maxCoord > 1.05 ? Number((maxCoord * 1.1).toFixed(2)) : 1;
  }, [points, centroids]);

  const mapX = (x: number) => PAD_X0 + ((x + domain) / (2 * domain)) * PLOT_W;
  const mapY = (y: number) => PAD_Y0 + ((domain - y) / (2 * domain)) * PLOT_H;
  const unmapX = (svgX: number) => {
    const norm = ((svgX - PAD_X0) / PLOT_W) * 2 * domain - domain;
    return Number(Math.max(-domain * 0.96, Math.min(domain * 0.96, norm)).toFixed(3));
  };
  const unmapY = (svgY: number) => {
    const norm = domain - ((svgY - PAD_Y0) / PLOT_H) * 2 * domain;
    return Number(Math.max(-domain * 0.96, Math.min(domain * 0.96, norm)).toFixed(3));
  };

  const hasAnyAssigned = useMemo(
    () => assignments.some((a) => a >= 0),
    [assignments],
  );

  // Voronoi 背景单元格（仅 K-Means 模式且已有样本归队时渲染）
  const voronoiCells = useMemo(() => {
    if (mode !== "kmeans" || centroids.length === 0 || !hasAnyAssigned) return [];
    const cols = 22;
    const rows = 16;
    const cellW = PLOT_W / cols;
    const cellH = PLOT_H / rows;
    const cells: { x: number; y: number; w: number; h: number; clusterId: number }[] = [];

    for (let r = 0; r < rows; r += 1) {
      const worldY = domain - ((r + 0.5) / rows) * 2 * domain;
      for (let c = 0; c < cols; c += 1) {
        const worldX = -domain + ((c + 0.5) / cols) * 2 * domain;
        let bestK = 0;
        let bestD = Number.POSITIVE_INFINITY;
        for (let k = 0; k < centroids.length; k += 1) {
          const dx = worldX - centroids[k][0];
          const dy = worldY - centroids[k][1];
          const d = dx * dx + dy * dy;
          if (d < bestD) {
            bestD = d;
            bestK = k;
          }
        }
        cells.push({
          x: PAD_X0 + c * cellW,
          y: PAD_Y0 + r * cellH,
          w: cellW + 0.6,
          h: cellH + 0.6,
          clusterId: bestK,
        });
      }
    }
    return cells;
  }, [mode, centroids, hasAnyAssigned, domain]);

  const handleSvgClick = (ev: React.MouseEvent<SVGSVGElement>) => {
    if (!interactive || !onAddPoint || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const svgX = ((ev.clientX - rect.left) / rect.width) * SCATTER_W;
    const svgY = ((ev.clientY - rect.top) / rect.height) * SCATTER_H;
    if (
      svgX < PAD_X0 ||
      svgX > PAD_X0 + PLOT_W ||
      svgY < PAD_Y0 ||
      svgY > PAD_Y0 + PLOT_H
    ) {
      return;
    }
    onAddPoint(unmapX(svgX), unmapY(svgY));
  };

  const waveSet = useMemo(() => new Set(wavePointIndices), [wavePointIndices]);
  const hoveredPoint = hoveredIdx !== null ? points[hoveredIdx] : undefined;
  const hoveredAssign = hoveredIdx !== null ? assignments[hoveredIdx] ?? -1 : -1;
  const hoveredRole = hoveredIdx !== null ? roles[hoveredIdx] ?? "core" : "core";
  const hoveredNb = hoveredIdx !== null ? neighborCounts[hoveredIdx] ?? 0 : 0;

  const epsRx = (eps / (2 * domain)) * PLOT_W;
  const epsRy = (eps / (2 * domain)) * PLOT_H;
  const activeSeedPoint =
    activeSeedIdx !== null && activeSeedIdx !== undefined ? points[activeSeedIdx] : undefined;

  const axisTicks = domain > 1 ? [-3, -1.5, 0, 1.5, 3] : [-1, -0.5, 0, 0.5, 1];

  const centroidLabelOffsets = useMemo(() => {
    const placed: { x: number; y: number }[] = [];
    return centroids.map(([cxVal, cyVal]) => {
      const cx = PAD_X0 + ((cxVal + domain) / (2 * domain)) * PLOT_W;
      const cy = PAD_Y0 + ((domain - cyVal) / (2 * domain)) * PLOT_H;
      const candidates: [number, number][] = [
        [cx, cy - 11],
        [cx, cy + 20],
        [cx - 19, cy + 4],
        [cx + 19, cy + 4],
        [cx - 14, cy - 20],
        [cx + 14, cy - 20],
      ];
      let best: [number, number] = candidates[0];
      let bestScore = Number.POSITIVE_INFINITY;
      for (const [tx, ty] of candidates) {
        const lx = clampVal(tx, PAD_X0 + 14, PAD_X0 + PLOT_W - 14);
        const ly = clampVal(ty, PAD_Y0 + 14, PAD_Y0 + PLOT_H - 6);
        let penalty = 0;
        for (const p of placed) {
          if (Math.abs(lx - p.x) < 28 && Math.abs(ly - p.y) < 15) {
            penalty += 100;
          }
        }
        // 避免压在其他质心点图形中心上
        for (const [oxVal, oyVal] of centroids) {
          const ox = PAD_X0 + ((oxVal + domain) / (2 * domain)) * PLOT_W;
          const oy = PAD_Y0 + ((domain - oyVal) / (2 * domain)) * PLOT_H;
          if (Math.hypot(lx - ox, ly - 4 - oy) < 14) {
            penalty += 40;
          }
        }
        if (penalty < bestScore) {
          bestScore = penalty;
          best = [lx, ly];
        }
      }
      placed.push({ x: best[0], y: best[1] });
      return best;
    });
  }, [centroids, domain]);

  return (
    <div className="space-y-2">
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[var(--ws-color-text)]">{title}</span>
          {domain > 1 && (
            <span className="rounded bg-[var(--ws-color-warning-soft)] px-2 py-0.5 font-mono text-xs text-[var(--ws-color-warning)]">
              坐标系扩至 ±{domain}
            </span>
          )}
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SCATTER_W} ${SCATTER_H}`}
          onClick={handleSvgClick}
          className={cn(
            "block w-full select-none",
            interactive ? "cursor-crosshair" : "cursor-default",
          )}
          role="img"
          aria-label={title || "二维无监督聚类交互画布"}
        >
          {/* 坐标系背景 */}
          <rect
            x={PAD_X0}
            y={PAD_Y0}
            width={PLOT_W}
            height={PLOT_H}
            fill="var(--ws-color-surface-2)"
            stroke="var(--ws-color-border)"
            strokeWidth={1.2}
          />

          {/* Voronoi 势场格（K-Means） */}
          {voronoiCells.map((cell, idx) => (
            <rect
              key={idx}
              x={cell.x}
              y={cell.y}
              width={cell.w}
              height={cell.h}
              fill={getClusterColor(cell.clusterId)}
              fillOpacity={0.11}
            />
          ))}

          {/* 网格刻度线 */}
          {axisTicks
            .filter((t) => Math.abs(t) <= domain)
            .map((t) => {
              const sx = mapX(t);
              const sy = mapY(t);
              const isZero = Math.abs(t) < 1e-6;
              return (
                <g key={`tick-${t}`}>
                  <line
                    x1={sx}
                    y1={PAD_Y0}
                    x2={sx}
                    y2={PAD_Y0 + PLOT_H}
                    stroke={isZero ? "var(--ws-color-border)" : "var(--ws-color-border-secondary)"}
                    strokeDasharray="4 3"
                  />
                  <line
                    x1={PAD_X0}
                    y1={sy}
                    x2={PAD_X0 + PLOT_W}
                    y2={sy}
                    stroke={isZero ? "var(--ws-color-border)" : "var(--ws-color-border-secondary)"}
                    strokeDasharray="4 3"
                  />
                  <text
                    x={sx}
                    y={PAD_Y0 + PLOT_H + 18}
                    textAnchor="middle"
                    fontSize={12}
                    fill="var(--ws-color-text-tertiary)"
                  >
                    {t.toFixed(1)}
                  </text>
                  <text
                    x={PAD_X0 - 7}
                    y={sy + 4}
                    textAnchor="end"
                    fontSize={12}
                    fill="var(--ws-color-text-tertiary)"
                  >
                    {t.toFixed(1)}
                  </text>
                </g>
              );
            })}

          {/* 若坐标系扩大容纳离群点，绘制原始 [-1, 1] 核心区框 */}
          {domain > 1 && (
            <rect
              x={mapX(-1)}
              y={mapY(1)}
              width={mapX(1) - mapX(-1)}
              height={mapY(-1) - mapY(1)}
              fill="none"
              stroke="var(--ws-color-border-strong)"
              strokeWidth={1.1}
              strokeDasharray="4 3"
            />
          )}

          {/* 坐标轴标题（字号 >= 12，与刻度保持清晰间距） */}
          <text
            x={PAD_X0 + PLOT_W / 2}
            y={SCATTER_H - 8}
            textAnchor="middle"
            fontSize={12}
            fontWeight={600}
            fill="var(--ws-color-text-secondary)"
          >
            特征 X
          </text>
          <text
            x={14}
            y={PAD_Y0 + PLOT_H / 2}
            textAnchor="middle"
            fontSize={12}
            fontWeight={600}
            fill="var(--ws-color-text-secondary)"
            transform={`rotate(-90 14 ${PAD_Y0 + PLOT_H / 2})`}
          >
            特征 Y
          </text>

          {/* BFS 活跃种子点 ε 搜索圈 */}
          {activeSeedPoint && mode === "dbscan" && (
            <ellipse
              cx={mapX(activeSeedPoint.x)}
              cy={mapY(activeSeedPoint.y)}
              rx={epsRx}
              ry={epsRy}
              fill="var(--ws-color-warning)"
              fillOpacity={0.14}
              stroke="var(--ws-color-warning)"
              strokeWidth={2}
              strokeDasharray="4 2"
            />
          )}

          {/* 悬停交互视觉引导线 / DBSCAN ε 半径圈 */}
          {hoveredPoint && mode === "kmeans" && centroids[hoveredAssign] && (
            <line
              x1={mapX(hoveredPoint.x)}
              y1={mapY(hoveredPoint.y)}
              x2={mapX(centroids[hoveredAssign][0])}
              y2={mapY(centroids[hoveredAssign][1])}
              stroke={getClusterColor(hoveredAssign)}
              strokeWidth={1.8}
              strokeDasharray="4 3"
            />
          )}
          {hoveredPoint && mode === "dbscan" && (
            <ellipse
              cx={mapX(hoveredPoint.x)}
              cy={mapY(hoveredPoint.y)}
              rx={epsRx}
              ry={epsRy}
              fill="var(--ws-color-primary)"
              fillOpacity={0.09}
              stroke="var(--ws-color-primary)"
              strokeWidth={1.6}
              strokeDasharray="5 3"
            />
          )}

          {/* 样本散点 */}
          {points.map((pt, idx) => {
            const cx = mapX(pt.x);
            const cy = mapY(pt.y);
            const assign = assignments[idx] ?? -1;
            const role: DbscanRole = roles[idx] ?? (assign < 0 ? "noise" : "core");
            const color = getClusterColor(assign);
            const hovered = hoveredIdx === idx;
            const inWave = waveSet.has(idx);
            const isSeed = activeSeedIdx === idx;
            const inHoveredEps =
              hoveredPoint &&
              mode === "dbscan" &&
              Math.hypot(pt.x - hoveredPoint.x, pt.y - hoveredPoint.y) <= eps;

            return (
              <g
                key={pt.id}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={(ev) => {
                  if (interactive && onRemovePoint) {
                    ev.stopPropagation();
                    onRemovePoint(pt.id);
                  }
                }}
                className={interactive ? "cursor-pointer" : "cursor-default"}
              >
                {(inWave || isSeed) && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isSeed ? 10 : 8}
                    fill="none"
                    stroke={isSeed ? "var(--ws-color-warning)" : "var(--ws-color-primary)"}
                    strokeWidth={isSeed ? 2.2 : 1.5}
                  />
                )}
                {mode === "dbscan" && role === "noise" ? (
                  <g>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={hovered ? 7.5 : 5.8}
                      fill="var(--ws-color-surface)"
                      fillOpacity={0.9}
                      stroke="var(--ws-color-text-tertiary)"
                      strokeWidth={1.2}
                    />
                    <line
                      x1={cx - 3.2}
                      y1={cy - 3.2}
                      x2={cx + 3.2}
                      y2={cy + 3.2}
                      stroke="var(--ws-color-text-tertiary)"
                      strokeWidth={1.8}
                    />
                    <line
                      x1={cx + 3.2}
                      y1={cy - 3.2}
                      x2={cx - 3.2}
                      y2={cy + 3.2}
                      stroke="var(--ws-color-text-tertiary)"
                      strokeWidth={1.8}
                    />
                  </g>
                ) : (
                  <g>
                    {inHoveredEps && idx !== hoveredIdx && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={7.5}
                        fill="none"
                        stroke="var(--ws-color-primary)"
                        strokeWidth={1.5}
                      />
                    )}
                    {mode === "dbscan" && role === "border" && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={6.8}
                        fill="none"
                        stroke={color}
                        strokeWidth={1.4}
                        strokeDasharray="2 2"
                      />
                    )}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={hovered ? 6.4 : mode === "dbscan" && role === "border" ? 4.0 : 4.8}
                      fill={color}
                      fillOpacity={assign < 0 ? 0.65 : 1}
                      stroke="var(--ws-color-surface)"
                      strokeWidth={1.3}
                    />
                  </g>
                )}
              </g>
            );
          })}

          {/* K-Means 质心轨迹与精巧菱形质心星标（缩减体积避免遮盖簇内散点） */}
          {mode === "kmeans" &&
            centroids.map(([cxVal, cyVal], k) => {
              const cx = mapX(cxVal);
              const cy = mapY(cyVal);
              const prev = prevCentroids[k];
              const color = getClusterColor(k);
              return (
                <g key={`centroid-${k}`}>
                  {prev && (
                    <>
                      <circle
                        cx={mapX(prev[0])}
                        cy={mapY(prev[1])}
                        r={3.5}
                        fill="none"
                        stroke={color}
                        strokeWidth={1.4}
                        strokeOpacity={0.55}
                      />
                      <line
                        x1={mapX(prev[0])}
                        y1={mapY(prev[1])}
                        x2={cx}
                        y2={cy}
                        stroke={color}
                        strokeWidth={1.8}
                        strokeDasharray="4 2"
                      />
                    </>
                  )}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={7.8}
                    fill="var(--ws-color-surface)"
                    fillOpacity={0.86}
                    stroke={color}
                    strokeWidth={1.8}
                  />
                  <polygon
                    points={`${cx},${cy - 4.8} ${cx + 4.8},${cy} ${cx},${cy + 4.8} ${cx - 4.8},${cy}`}
                    fill={color}
                  />
                  <text
                    x={centroidLabelOffsets[k]?.[0] ?? cx}
                    y={centroidLabelOffsets[k]?.[1] ?? Math.max(PAD_Y0 + 14, cy - 11)}
                    textAnchor="middle"
                    fontSize={12}
                    fontWeight={700}
                    fill="var(--ws-color-text)"
                    paintOrder="stroke"
                    stroke="var(--ws-color-surface)"
                    strokeWidth={3.5}
                  >
                    C{k + 1}
                  </text>
                </g>
              );
            })}
        </svg>
      </div>

      {/* 图例与悬停微距检测条 */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-[var(--ws-color-text-secondary)]">
          {mode === "kmeans" ? (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rotate-45 bg-[var(--ws-color-primary)]" />
                菱形 = 簇质心 <MathFormula tex={String.raw`C_k\,(\boldsymbol{\mu}_k)`} />
              </span>
              <span>淡色块 = Voronoi 直线分界区</span>
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[var(--ws-color-primary)]" />
                实心圆 = 核心点（
                <MathFormula tex={String.raw`|N_\varepsilon| \ge ${minPts}`} />）
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full border border-dashed border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]" />
                虚环点 = 边界点
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="font-mono font-bold text-[var(--ws-color-text-tertiary)]">
                  ×
                </span>
                灰色叉 = 离群噪点
              </span>
            </>
          )}
        </div>

        <div className="font-mono text-xs text-[var(--ws-color-text-secondary)] tabular-nums">
          {hoveredPoint ? (
            mode === "kmeans" && centroids[hoveredAssign] ? (
              <span>
                {hoveredPoint.name} → 归属{" "}
                <MathFormula tex={String.raw`C_{${hoveredAssign + 1}}`} /> · 欧氏距离{" "}
                <MathFormula
                  tex={String.raw`d = ${Math.hypot(
                    hoveredPoint.x - centroids[hoveredAssign][0],
                    hoveredPoint.y - centroids[hoveredAssign][1],
                  ).toFixed(3)}`}
                />
              </span>
            ) : (
              <span>
                {hoveredPoint.name} · <MathFormula tex={String.raw`\varepsilon = ${eps}`} /> 内共{" "}
                {hoveredNb} 点（需 <MathFormula tex={String.raw`\ge ${minPts}`} />）→{" "}
                {roleLabel(hoveredRole)}
              </span>
            )
          ) : (
            <span>
              {interactive
                ? "点空白处加测试点，点已有散点移除"
                : mode === "dbscan"
                  ? (
                    <>
                      悬停任意散点，查看它的 <MathFormula tex={String.raw`\varepsilon`} />-邻域搜索圈
                    </>
                  )
                  : "悬停散点查看所属质心与欧氏距离"}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

interface SseConvergenceCurveSvgProps {
  frames: KMeansFrame[];
  activeStepIdx: number;
  onSelectStep?: (idx: number) => void;
}

export const SseConvergenceCurveSvg: React.FC<SseConvergenceCurveSvgProps> = ({
  frames,
  activeStepIdx,
  onSelectStep,
}) => {
  const maxSse = Math.max(1, ...frames.map((f) => f.sse));
  const lastStep = Math.max(1, frames.length - 1);

  const mapX = (idx: number) => CH_PAD_X + (idx / lastStep) * CH_PLOT_W;
  const mapY = (sse: number) => CH_PAD_Y + (1 - sse / (maxSse * 1.08)) * CH_PLOT_H;

  const polylinePts = frames
    .map((f, idx) => `${mapX(idx).toFixed(1)},${mapY(f.sse).toFixed(1)}`)
    .join(" ");

  const activeFrame = frames[activeStepIdx] ?? frames[0];
  const prevFrame = activeStepIdx > 0 ? frames[activeStepIdx - 1] : undefined;
  const delta = prevFrame ? prevFrame.sse - activeFrame.sse : 0;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">
          每半步单调下降曲线（Assign 圆点与 Update 菱形交替压缩{" "}
          <MathFormula tex={String.raw`\text{SSE}`} />）
        </span>
        {activeFrame && (
          <span className="font-mono text-[var(--ws-color-primary)] tabular-nums">
            第 {activeStepIdx} 帧 · <MathFormula tex={String.raw`\text{SSE}`} /> ={" "}
            {activeFrame.sse.toFixed(3)}
            {delta > 1e-4 ? ` (-${delta.toFixed(3)})` : ""}
          </span>
        )}
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${CHART_W} ${CHART_H}`}
          className="block w-full select-none"
          role="img"
          aria-label="K-Means 半步迭代 SSE 单调下降曲线"
        >
          <rect
            x={CH_PAD_X}
            y={CH_PAD_Y}
            width={CH_PLOT_W}
            height={CH_PLOT_H}
            fill="var(--ws-color-surface-2)"
            stroke="var(--ws-color-border)"
          />
          {[0, 0.5, 1].map((frac) => {
            const y = CH_PAD_Y + frac * CH_PLOT_H;
            const val = ((1 - frac) * maxSse * 1.08).toFixed(1);
            return (
              <g key={frac}>
                <line
                  x1={CH_PAD_X}
                  y1={y}
                  x2={CH_PAD_X + CH_PLOT_W}
                  y2={y}
                  stroke="var(--ws-color-border-secondary)"
                  strokeDasharray="3 3"
                />
                <text
                  x={CH_PAD_X - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize={12}
                  fill="var(--ws-color-text-tertiary)"
                >
                  {val}
                </text>
              </g>
            );
          })}

          <polyline
            fill="none"
            stroke="var(--ws-color-primary)"
            strokeWidth={2.2}
            points={polylinePts}
          />

          {frames.map((frame, idx) => {
            const x = mapX(idx);
            const y = mapY(frame.sse);
            const isActive = idx === activeStepIdx;
            const isUpdate = frame.phase === "update";
            const fillColor =
              frame.phase === "converged"
                ? "var(--ws-color-success)"
                : isUpdate
                  ? "var(--ws-color-indigo)"
                  : "var(--ws-color-primary)";
            const shortLabel =
              frame.phase === "init"
                ? "初"
                : frame.phase === "converged"
                  ? "终"
                  : isUpdate
                    ? `U${frame.round}`
                    : `A${frame.round}`;
            const showLabel =
              frames.length <= 12 ||
              idx === 0 ||
              idx === frames.length - 1 ||
              idx % 2 === 1 ||
              isActive;
            return (
              <g
                key={idx}
                onClick={() => onSelectStep?.(idx)}
                className={onSelectStep ? "cursor-pointer" : undefined}
              >
                {isActive && (
                  <line
                    x1={x}
                    y1={CH_PAD_Y}
                    x2={x}
                    y2={CH_PAD_Y + CH_PLOT_H}
                    stroke="var(--ws-color-warning)"
                    strokeWidth={1.6}
                    strokeDasharray="3 2"
                  />
                )}
                {isUpdate ? (
                  <polygon
                    points={`${x},${y - (isActive ? 7 : 5)} ${x + (isActive ? 7 : 5)},${y} ${x},${y + (isActive ? 7 : 5)} ${x - (isActive ? 7 : 5)},${y}`}
                    fill={isActive ? fillColor : "var(--ws-color-surface)"}
                    stroke={fillColor}
                    strokeWidth={2}
                  />
                ) : (
                  <circle
                    cx={x}
                    cy={y}
                    r={isActive ? 6.5 : 4.5}
                    fill={isActive ? fillColor : "var(--ws-color-surface)"}
                    stroke={fillColor}
                    strokeWidth={2}
                  />
                )}
                {showLabel && (
                  <text
                    x={x}
                    y={CHART_H - 12}
                    textAnchor="middle"
                    fontSize={12}
                    fontWeight={isActive ? 700 : 400}
                    fill={isActive ? "var(--ws-color-text)" : "var(--ws-color-text-tertiary)"}
                  >
                    {shortLabel}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

interface KMeansPlusPlusBubbleSvgProps {
  points: ClusterPoint[];
  stepData: KMeansPlusPlusStep;
}

export const KMeansPlusPlusBubbleSvg: React.FC<KMeansPlusPlusBubbleSvgProps> = ({
  points,
  stepData,
}) => {
  const mapX = (x: number) => PAD_X0 + ((x + 1) / 2) * PLOT_W;
  const mapY = (y: number) => PAD_Y0 + ((1 - y) / 2) * PLOT_H;
  const maxP = Math.max(1e-6, stepData.maxProb);
  const newSeedPt = points[stepData.newSeedPointIndex];

  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${SCATTER_W} ${SCATTER_H}`}
          className="block w-full select-none"
          role="img"
          aria-label="K-Means++ 距离平方 D² 选种概率气泡图"
        >
          <rect
            x={PAD_X0}
            y={PAD_Y0}
            width={PLOT_W}
            height={PLOT_H}
            fill="var(--ws-color-surface-2)"
            stroke="var(--ws-color-border)"
          />
          <text
            x={PAD_X0 + PLOT_W / 2}
            y={SCATTER_H - 10}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            圆泡面积正比于选种概率 P(x) ∝ D(x)²（离已有种子越远，气泡越大）
          </text>

          {points.map((pt, i) => {
            const cx = mapX(pt.x);
            const cy = mapY(pt.y);
            const prob = stepData.probabilities[i] ?? 0;
            const norm = prob / maxP;
            const bubbleR = 4 + Math.sqrt(norm) * 22;
            const isNext = i === stepData.newSeedPointIndex;
            return (
              <g key={pt.id}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={bubbleR}
                  fill={isNext ? "var(--ws-color-warning)" : "var(--ws-color-indigo)"}
                  fillOpacity={0.14 + norm * 0.24}
                  stroke={isNext ? "var(--ws-color-warning)" : "var(--ws-color-indigo)"}
                  strokeWidth={isNext ? 2 : 0.9}
                  strokeOpacity={isNext ? 0.95 : 0.45}
                />
                <circle
                  cx={cx}
                  cy={cy}
                  r={isNext ? 5.2 : 3.6}
                  fill={isNext ? "var(--ws-color-warning)" : "var(--ws-color-text-secondary)"}
                  stroke="var(--ws-color-surface)"
                  strokeWidth={1.2}
                />
              </g>
            );
          })}

          {stepData.chosenSeeds.map(([sx, sy], idx) => {
            const px = mapX(sx);
            const py = mapY(sy);
            const isLatest = idx === stepData.chosenSeeds.length - 1;
            const color = isLatest ? "var(--ws-color-warning)" : "var(--ws-color-primary)";
            return (
              <g key={`kpp-seed-${idx}`}>
                <polygon
                  points={`${px},${py - 7.5} ${px + 7.5},${py} ${px},${py + 7.5} ${px - 7.5},${py}`}
                  fill={color}
                  stroke="var(--ws-color-surface)"
                  strokeWidth={1.6}
                />
                <text
                  x={px}
                  y={py - 11}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={700}
                  fill="var(--ws-color-text)"
                  paintOrder="stroke"
                  stroke="var(--ws-color-surface)"
                  strokeWidth={3.5}
                >
                  S{idx + 1}
                </text>
              </g>
            );
          })}

          {newSeedPt && (
            <text
              x={PAD_X0 + 12}
              y={PAD_Y0 + 20}
              fontSize={12}
              fontWeight={600}
              fill="var(--ws-color-primary)"
              paintOrder="stroke"
              stroke="var(--ws-color-surface)"
              strokeWidth={3.5}
            >
              {`第 ${stepData.seedIndex} 颗选中: ${newSeedPt.name} (P=${(
                (stepData.probabilities[stepData.newSeedPointIndex] ?? 0) * 100
              ).toFixed(1)}%)`}
            </text>
          )}
        </svg>
      </div>
    </div>
  );
};

interface InitStabilityChartSvgProps {
  benchmark: InitStabilityBenchmark;
}

export const InitStabilityChartSvg: React.FC<InitStabilityChartSvgProps> = ({
  benchmark,
}) => {
  const maxSse = Math.max(0.5, benchmark.randomMaxSse, benchmark.ppMaxSse);
  const groupW = CH_PLOT_W / benchmark.trials.length;
  const barW = Math.max(8, groupW * 0.34);

  const mapH = (sse: number) => (sse / (maxSse * 1.12)) * CH_PLOT_H;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">
          10 次独立试验 SSE 稳定性对比（纯随机初始化 vs K-Means++）
        </span>
        <span className="font-mono text-[var(--ws-color-text-secondary)] tabular-nums">
          随机达标 {benchmark.randomSuccessCount}/10（
          <MathFormula tex={String.raw`\overline{\text{SSE}} = ${benchmark.randomMeanSse}`} />）· ++达标{" "}
          {benchmark.ppSuccessCount}/10（
          <MathFormula tex={String.raw`\overline{\text{SSE}} = ${benchmark.ppMeanSse}`} />）
        </span>
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${CHART_W} ${CHART_H}`}
          className="block w-full select-none"
          role="img"
          aria-label="10次随机初始化与K-Means++最终SSE稳定性柱状图"
        >
          <text
            x={CH_PAD_X}
            y={18}
            fontSize={12}
            fontWeight={600}
            fill="var(--ws-color-error)"
          >
            红/橙柱 = 纯随机多次陷入高 SSE 局部陷阱
          </text>
          <text
            x={CH_PAD_X + CH_PLOT_W}
            y={18}
            textAnchor="end"
            fontSize={12}
            fontWeight={600}
            fill="var(--ws-color-primary)"
          >
            青柱 = K-Means++ 10次全低误差
          </text>

          <rect
            x={CH_PAD_X}
            y={CH_PAD_Y}
            width={CH_PLOT_W}
            height={CH_PLOT_H}
            fill="var(--ws-color-surface-2)"
            stroke="var(--ws-color-border)"
          />

          {[0, 0.5, 1].map((frac) => {
            const y = CH_PAD_Y + frac * CH_PLOT_H;
            const v = ((1 - frac) * maxSse * 1.12).toFixed(1);
            return (
              <g key={frac}>
                <line
                  x1={CH_PAD_X}
                  y1={y}
                  x2={CH_PAD_X + CH_PLOT_W}
                  y2={y}
                  stroke="var(--ws-color-border-secondary)"
                  strokeDasharray="3 3"
                />
                <text
                  x={CH_PAD_X - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize={12}
                  fill="var(--ws-color-text-tertiary)"
                >
                  {v}
                </text>
              </g>
            );
          })}

          {benchmark.trials.map((tr, i) => {
            const gx = CH_PAD_X + i * groupW + groupW / 2;
            const hRand = Math.max(4, mapH(tr.randomSse));
            const hPp = Math.max(4, mapH(tr.kmeansPpSse));
            const randTrapped = tr.randomAri < 0.95;
            return (
              <g key={tr.trial}>
                <rect
                  x={gx - barW - 1.5}
                  y={CH_PAD_Y + CH_PLOT_H - hRand}
                  width={barW}
                  height={hRand}
                  rx={2}
                  fill={randTrapped ? "var(--ws-color-error)" : "var(--ws-color-warning)"}
                  fillOpacity={0.85}
                />
                <rect
                  x={gx + 1.5}
                  y={CH_PAD_Y + CH_PLOT_H - hPp}
                  width={barW}
                  height={hPp}
                  rx={2}
                  fill="var(--ws-color-primary)"
                  fillOpacity={0.92}
                />
                <text
                  x={gx}
                  y={CHART_H - 12}
                  textAnchor="middle"
                  fontSize={12}
                  fill="var(--ws-color-text-secondary)"
                >
                  #{tr.trial}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

interface ElbowCurveSvgProps {
  sweep: ElbowPoint[];
  selectedK: number;
  recommendedK?: number;
  onSelectK?: (k: number) => void;
}

export const ElbowCurveSvg: React.FC<ElbowCurveSvgProps> = ({
  sweep,
  selectedK,
  recommendedK = 4,
  onSelectK,
}) => {
  const maxSse = Math.max(1, ...sweep.map((s) => s.sse));
  const minK = sweep[0]?.K ?? 1;
  const maxK = sweep[sweep.length - 1]?.K ?? 7;

  const mapX = (k: number) =>
    EL_PAD_X + ((k - minK) / Math.max(1, maxK - minK)) * EL_PLOT_W;
  const mapY = (sse: number) =>
    EL_PAD_Y + (1 - sse / (maxSse * 1.08)) * EL_PLOT_H;

  const linePoints = sweep
    .map((pt) => `${mapX(pt.K).toFixed(1)},${mapY(pt.sse).toFixed(1)}`)
    .join(" ");

  const activeEntry = sweep.find((s) => s.K === selectedK) ?? sweep[0];

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">
          肘部法则（Elbow Method）：<MathFormula tex={String.raw`\text{SSE}`} /> 随簇数{" "}
          <MathFormula tex={String.raw`K`} /> 的折线与拐点
        </span>
        {activeEntry && (
          <span className="font-mono text-[var(--ws-color-primary)] tabular-nums">
            <MathFormula tex={String.raw`K = ${activeEntry.K}`} /> ·{" "}
            <MathFormula tex={String.raw`\text{SSE} = ${activeEntry.sse.toFixed(2)}`} /> ·{" "}
            <MathFormula tex={String.raw`\bar{s} = ${activeEntry.silhouette.toFixed(3)}`} />
          </span>
        )}
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${ELBOW_W} ${ELBOW_H}`}
          className="block w-full select-none"
          role="img"
          aria-label="K 值与 SSE 肘部法则折线图"
        >
          <rect
            x={EL_PAD_X}
            y={EL_PAD_Y}
            width={EL_PLOT_W}
            height={EL_PLOT_H}
            fill="var(--ws-color-surface-2)"
            stroke="var(--ws-color-border)"
          />

          {/* 水平参考刻度线 */}
          {[0, 0.5, 1].map((frac) => {
            const y = EL_PAD_Y + frac * EL_PLOT_H;
            const sseVal = ((1 - frac) * maxSse * 1.08).toFixed(0);
            return (
              <g key={frac}>
                <line
                  x1={EL_PAD_X}
                  y1={y}
                  x2={EL_PAD_X + EL_PLOT_W}
                  y2={y}
                  stroke="var(--ws-color-border-secondary)"
                  strokeDasharray="3 3"
                />
                <text
                  x={EL_PAD_X - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize={12}
                  fill="var(--ws-color-text-tertiary)"
                >
                  {sseVal}
                </text>
              </g>
            );
          })}

          <polyline
            fill="none"
            stroke="var(--ws-color-primary)"
            strokeWidth={2.4}
            points={linePoints}
          />

          {sweep.map((pt) => {
            const x = mapX(pt.K);
            const y = mapY(pt.sse);
            const isSelected = pt.K === selectedK;
            const isElbow = pt.K === recommendedK;
            return (
              <g
                key={pt.K}
                onClick={() => onSelectK?.(pt.K)}
                className={onSelectK ? "cursor-pointer" : "cursor-default"}
              >
                {isElbow && (
                  <>
                    <circle
                      cx={x}
                      cy={y}
                      r={12}
                      fill="none"
                      stroke="var(--ws-color-warning)"
                      strokeWidth={2}
                      strokeDasharray="3 2"
                    />
                    <text
                      x={x}
                      y={y - 17}
                      textAnchor="middle"
                      fontSize={12}
                      fontWeight={700}
                      fill="var(--ws-color-warning)"
                      paintOrder="stroke"
                      stroke="var(--ws-color-surface)"
                      strokeWidth={3.5}
                    >
                      最佳手肘 K={pt.K}
                    </text>
                  </>
                )}
                <circle
                  cx={x}
                  cy={y}
                  r={isSelected ? 6.5 : 4.8}
                  fill={isSelected ? "var(--ws-color-primary)" : "var(--ws-color-surface)"}
                  stroke="var(--ws-color-primary)"
                  strokeWidth={2.2}
                />
                <text
                  x={x}
                  y={ELBOW_H - 12}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={isSelected ? 700 : 400}
                  fill={
                    isSelected
                      ? "var(--ws-color-primary)"
                      : "var(--ws-color-text-secondary)"
                  }
                >
                  K={pt.K}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

interface SilhouetteKnifePlotSvgProps {
  profile: SilhouetteProfile;
  selectedK: number;
}

export const SilhouetteKnifePlotSvg: React.FC<SilhouetteKnifePlotSvgProps> = ({
  profile,
  selectedK,
}) => {
  if (profile.blades.length < 2) {
    return (
      <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4 text-xs text-[var(--ws-color-text-secondary)]">
        当前 <MathFormula tex={String.raw`K = ${selectedK}`} /> 只有 1 个簇，轮廓系数需要至少 2 个簇才能比较簇内距离{" "}
        <MathFormula tex={String.raw`a(i)`} /> 与邻簇距离{" "}
        <MathFormula tex={String.raw`b(i)`} />，请切换{" "}
        <MathFormula tex={String.raw`K = 3 / 4 / 5`} />。
      </div>
    );
  }

  const plotW = KNIFE_W - KNIFE_PAD_L - KNIFE_PAD_R;
  const barStep = 3.8;
  const bladeGap = 10;
  const totalBarsHeight = profile.blades.reduce(
    (sum, b) => sum + b.bars.length * barStep + bladeGap,
    0,
  );
  const svgH = Math.max(220, KNIFE_PAD_T + totalBarsHeight + KNIFE_PAD_B);
  const plotH = svgH - KNIFE_PAD_T - KNIFE_PAD_B;

  const minVal = -0.35;
  const maxVal = 1.0;
  const mapValX = (val: number) => {
    const clamped = Math.max(minVal, Math.min(maxVal, val));
    return KNIFE_PAD_L + ((clamped - minVal) / (maxVal - minVal)) * plotW;
  };
  const zeroX = mapValX(0);
  const avgX = mapValX(profile.avgScore);

  let cursorY = KNIFE_PAD_T + 4;
  const renderedBlades = profile.blades.map((blade) => {
    const startY = cursorY;
    const rows = blade.bars.map((bar) => {
      const y = cursorY;
      cursorY += barStep;
      return { bar, y };
    });
    const endY = cursorY;
    cursorY += bladeGap;
    return { blade, startY, endY, rows };
  });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">
          轮廓系数刀锋图（Silhouette · <MathFormula tex={String.raw`K = ${selectedK}`} />）
        </span>
        <span className="font-mono tabular-nums text-[var(--ws-color-text-secondary)]">
          均值 <MathFormula tex={String.raw`\bar{s} = ${profile.avgScore.toFixed(3)}`} /> · 负值错配点{" "}
          <strong
            className={
              profile.negativeCount > 0
                ? "text-[var(--ws-color-error)]"
                : "text-[var(--ws-color-success)]"
            }
          >
            {profile.negativeCount} 个
          </strong>
        </span>
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${KNIFE_W} ${svgH}`}
          className="block w-full select-none"
          role="img"
          aria-label={`K=${selectedK} 逐点轮廓系数条形排序刀锋图`}
        >
          <rect
            x={KNIFE_PAD_L}
            y={KNIFE_PAD_T}
            width={plotW}
            height={plotH}
            fill="var(--ws-color-surface-2)"
            stroke="var(--ws-color-border)"
          />

          {/* 负数警示阴影区 */}
          <rect
            x={KNIFE_PAD_L}
            y={KNIFE_PAD_T}
            width={zeroX - KNIFE_PAD_L}
            height={plotH}
            fill="var(--ws-color-error)"
            fillOpacity={0.07}
          />

          {/* 刻度与 0 基准线 */}
          {[-0.2, 0, 0.4, 0.8].map((tick) => {
            const x = mapValX(tick);
            return (
              <g key={tick}>
                <line
                  x1={x}
                  y1={KNIFE_PAD_T}
                  x2={x}
                  y2={KNIFE_PAD_T + plotH}
                  stroke={tick === 0 ? "var(--ws-color-border-strong)" : "var(--ws-color-border-secondary)"}
                  strokeWidth={tick === 0 ? 1.4 : 1}
                  strokeDasharray={tick === 0 ? undefined : "3 3"}
                />
                <text
                  x={x}
                  y={svgH - 12}
                  textAnchor="middle"
                  fontSize={12}
                  fill="var(--ws-color-text-tertiary)"
                >
                  {tick.toFixed(1)}
                </text>
              </g>
            );
          })}

          {/* 逐簇逐点排序条形刀锋 */}
          {renderedBlades.map(({ blade, startY, endY, rows }) => {
            const color = getClusterColor(blade.clusterId);
            const midY = (startY + endY) / 2;
            return (
              <g key={`blade-${blade.clusterId}`}>
                <text
                  x={KNIFE_PAD_L - 8}
                  y={midY + 4}
                  textAnchor="end"
                  fontSize={12}
                  fontWeight={600}
                  fill={color}
                >
                  {`簇${blade.clusterId + 1} (${blade.size})`}
                </text>
                {rows.map(({ bar, y }) => {
                  const valX = mapValX(bar.score);
                  const x = bar.score >= 0 ? zeroX : valX;
                  const w = Math.max(1.5, Math.abs(valX - zeroX));
                  return (
                    <rect
                      key={bar.pointId}
                      x={x}
                      y={y}
                      width={w}
                      height={barStep - 0.8}
                      fill={bar.score < 0 ? "var(--ws-color-error)" : color}
                      fillOpacity={bar.score < 0 ? 0.95 : 0.84}
                    />
                  );
                })}
              </g>
            );
          })}

          {/* 平均轮廓系数参考虚线 */}
          <line
            x1={avgX}
            y1={KNIFE_PAD_T}
            x2={avgX}
            y2={KNIFE_PAD_T + plotH}
            stroke="var(--ws-color-warning)"
            strokeWidth={2}
            strokeDasharray="5 3"
          />
          <text
            x={avgX}
            y={KNIFE_PAD_T - 9}
            textAnchor={avgX > KNIFE_PAD_L + plotW * 0.78 ? "end" : "middle"}
            fontSize={12}
            fontWeight={700}
            fill="var(--ws-color-warning)"
            paintOrder="stroke"
            stroke="var(--ws-color-surface)"
            strokeWidth={3.5}
          >
            {`均值=${profile.avgScore.toFixed(2)}`}
          </text>
        </svg>
      </div>
    </div>
  );
};

interface KDistanceElbowSvgProps {
  result: KDistanceResult;
  currentEps: number;
  onSelectEps?: (eps: number) => void;
}

export const KDistanceElbowSvg: React.FC<KDistanceElbowSvgProps> = ({
  result,
  currentEps,
  onSelectEps,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const sorted = result.sorted;
  const maxY = Math.max(0.65, result.maxDist * 1.08, currentEps * 1.15);
  const n = Math.max(2, sorted.length);

  const mapX = (rank: number) => CH_PAD_X + ((rank - 1) / (n - 1)) * CH_PLOT_W;
  const mapY = (dist: number) => CH_PAD_Y + (1 - dist / maxY) * CH_PLOT_H;

  const linePts = sorted
    .map((pt) => `${mapX(pt.rank).toFixed(1)},${mapY(pt.kDist).toFixed(1)}`)
    .join(" ");

  const epsY = mapY(currentEps);
  const sugY = mapY(result.suggestedEps);

  const handleClick = (ev: React.MouseEvent<SVGSVGElement>) => {
    if (!onSelectEps || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.height <= 0) return;
    const svgY = ((ev.clientY - rect.top) / rect.height) * CHART_H;
    if (svgY < CH_PAD_Y || svgY > CH_PAD_Y + CH_PLOT_H) return;
    const val = (1 - (svgY - CH_PAD_Y) / CH_PLOT_H) * maxY;
    const snapped = Number(Math.max(0.08, Math.min(0.65, Math.round(val * 50) / 50)).toFixed(2));
    onSelectEps(snapped);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">
          排序 k-距离图（
          <MathFormula tex={String.raw`k = \text{MinPts} - 1 = ${result.k}`} />）科学定 ε 拐点
        </span>
        <span className="font-mono text-[var(--ws-color-primary)] tabular-nums">
          拐点建议 <MathFormula tex={String.raw`\varepsilon \approx ${result.suggestedEps}`} /> · 当前{" "}
          <MathFormula tex={String.raw`\varepsilon = ${currentEps}`} />
        </span>
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${CHART_W} ${CHART_H}`}
          onClick={handleClick}
          className={cn(
            "block w-full select-none",
            onSelectEps ? "cursor-pointer" : "cursor-default",
          )}
          role="img"
          aria-label="排序 k-distance 曲线图用于科学选择 DBSCAN 邻域半径"
        >
          <rect
            x={CH_PAD_X}
            y={CH_PAD_Y}
            width={CH_PLOT_W}
            height={CH_PLOT_H}
            fill="var(--ws-color-surface-2)"
            stroke="var(--ws-color-border)"
          />

          {[0, 0.5, 1].map((frac) => {
            const y = CH_PAD_Y + frac * CH_PLOT_H;
            const dVal = ((1 - frac) * maxY).toFixed(2);
            return (
              <g key={frac}>
                <line
                  x1={CH_PAD_X}
                  y1={y}
                  x2={CH_PAD_X + CH_PLOT_W}
                  y2={y}
                  stroke="var(--ws-color-border-secondary)"
                  strokeDasharray="3 3"
                />
                <text
                  x={CH_PAD_X - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize={12}
                  fill="var(--ws-color-text-tertiary)"
                >
                  {dVal}
                </text>
              </g>
            );
          })}

          {/* 科学建议 ε 线 */}
          <line
            x1={CH_PAD_X}
            y1={sugY}
            x2={CH_PAD_X + CH_PLOT_W}
            y2={sugY}
            stroke="var(--ws-color-success)"
            strokeWidth={1.4}
            strokeDasharray="2 3"
          />

          {/* 当前 ε 阈值横线 */}
          <line
            x1={CH_PAD_X}
            y1={epsY}
            x2={CH_PAD_X + CH_PLOT_W}
            y2={epsY}
            stroke="var(--ws-color-warning)"
            strokeWidth={2}
            strokeDasharray="5 3"
          />
          <text
            x={CH_PAD_X + 10}
            y={Math.max(CH_PAD_Y + 16, Math.min(CH_PAD_Y + CH_PLOT_H - 8, epsY - 6))}
            fontSize={12}
            fontWeight={700}
            fill="var(--ws-color-warning)"
            paintOrder="stroke"
            stroke="var(--ws-color-surface)"
            strokeWidth={3.5}
          >
            {`当前半径 ε=${currentEps.toFixed(2)}（点击图面高度可快速设定）`}
          </text>

          <polyline
            fill="none"
            stroke="var(--ws-color-indigo)"
            strokeWidth={2}
            points={linePts}
          />

          {sorted.map((pt) => {
            const cx = mapX(pt.rank);
            const cy = mapY(pt.kDist);
            const aboveEps = pt.kDist > currentEps;
            return (
              <circle
                key={pt.pointId}
                cx={cx}
                cy={cy}
                r={aboveEps ? 4 : 2.8}
                fill={aboveEps ? "var(--ws-color-error)" : "var(--ws-color-primary)"}
                stroke="var(--ws-color-surface)"
                strokeWidth={0.8}
              />
            );
          })}

          <text
            x={CH_PAD_X + CH_PLOT_W / 2}
            y={CHART_H - 10}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            {`按第 ${result.k} 近邻距离升序排列的样本点 (1 ~ ${sorted.length})`}
          </text>
        </svg>
      </div>
    </div>
  );
};
