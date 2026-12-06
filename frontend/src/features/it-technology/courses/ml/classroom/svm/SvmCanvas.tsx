import React, { useMemo, useState } from "react";
import { MathFormula } from "../../../../classroom/MathFormula";
import {
  type CSweepPoint,
  type RbfGridCell,
  type SvmCandidateLine,
  type SvmModelResult,
  type SvmPoint,
} from "./svmEngine";

const PLOT_W = 560;
const PLOT_H = 310;
const PAD_X0 = 52;
const PAD_X1 = 22;
const PAD_Y0 = 20;
const PAD_Y1 = 42;
const DEFAULT_DOMAIN_MIN = -1.15;
const DEFAULT_DOMAIN_MAX = 1.15;

const SWEEP_W = 560;
const SWEEP_H = 240;
const SWEEP_X0 = 52;
const SWEEP_X1 = 24;
const SWEEP_Y0 = 22;
const SWEEP_Y1 = 44;

const HINGE_W = 560;
const HINGE_H = 240;
const HINGE_X0 = 52;
const HINGE_X1 = 24;
const HINGE_Y0 = 24;
const HINGE_Y1 = 44;
const HINGE_X_MIN = -1.5;
const HINGE_X_MAX = 2.5;
const HINGE_Y_MAX = 2.5;

const ALPHA_W = 560;
const ALPHA_H = 210;
const ALPHA_X0 = 52;
const ALPHA_X1 = 20;
const ALPHA_Y0 = 24;
const ALPHA_Y1 = 40;

const LIFT_W = 560;
const LIFT_H = 300;

function mapDomainX(x: number, domain: [number, number]): number {
  const [lo, hi] = domain;
  const span = hi - lo || 1;
  const clamped = Math.max(lo, Math.min(hi, x));
  return PAD_X0 + ((clamped - lo) / span) * (PLOT_W - PAD_X0 - PAD_X1);
}

function mapDomainY(y: number, domain: [number, number]): number {
  const [lo, hi] = domain;
  const span = hi - lo || 1;
  const clamped = Math.max(lo, Math.min(hi, y));
  return PLOT_H - PAD_Y1 - ((clamped - lo) / span) * (PLOT_H - PAD_Y0 - PAD_Y1);
}

function mapPlotX(x: number): number {
  return mapDomainX(x, [DEFAULT_DOMAIN_MIN, DEFAULT_DOMAIN_MAX]);
}

function mapPlotY(y: number): number {
  return mapDomainY(y, [DEFAULT_DOMAIN_MIN, DEFAULT_DOMAIN_MAX]);
}

function buildAxisTicks(domain: [number, number]): number[] {
  const [lo, hi] = domain;
  const span = hi - lo;
  const stepRaw = span / 4.6;
  const step = stepRaw >= 4 ? 5 : stepRaw >= 0.8 ? 1 : 0.5;
  const ticks: number[] = [];
  const start = Math.ceil(lo / step) * step;
  for (let v = start; v <= hi + 1e-6; v += step) {
    const rounded = Number(v.toFixed(1));
    if (ticks.length === 0 || Math.abs(ticks[ticks.length - 1] - rounded) > 1e-4) {
      ticks.push(rounded);
    }
  }
  return ticks.slice(0, 7);
}

function mapSweepX(idx: number, len: number): number {
  const denom = Math.max(1, len - 1);
  return SWEEP_X0 + (idx / denom) * (SWEEP_W - SWEEP_X0 - SWEEP_X1);
}

function mapSweepY(pct: number): number {
  const clamped = Math.max(50, Math.min(100, pct));
  return (
    SWEEP_H -
    SWEEP_Y1 -
    ((clamped - 50) / 50) * (SWEEP_H - SWEEP_Y0 - SWEEP_Y1)
  );
}

function mapHingeX(val: number): number {
  const clamped = Math.max(HINGE_X_MIN, Math.min(HINGE_X_MAX, val));
  return (
    HINGE_X0 +
    ((clamped - HINGE_X_MIN) / (HINGE_X_MAX - HINGE_X_MIN)) *
      (HINGE_W - HINGE_X0 - HINGE_X1)
  );
}

function mapHingeY(loss: number): number {
  const clamped = Math.max(0, Math.min(HINGE_Y_MAX, loss));
  return HINGE_H - HINGE_Y1 - (clamped / HINGE_Y_MAX) * (HINGE_H - HINGE_Y0 - HINGE_Y1);
}

function clipLineInRect(
  w1: number,
  w2: number,
  c: number,
  xLo: number,
  xHi: number,
  yLo: number,
  yHi: number,
): [[number, number], [number, number]] | null {
  const hits: [number, number][] = [];
  if (Math.abs(w2) > 1e-6) {
    const yAtXLo = -(w1 * xLo + c) / w2;
    if (yAtXLo >= yLo - 1e-4 && yAtXLo <= yHi + 1e-4) {
      hits.push([xLo, Math.max(yLo, Math.min(yHi, yAtXLo))]);
    }
    const yAtXHi = -(w1 * xHi + c) / w2;
    if (yAtXHi >= yLo - 1e-4 && yAtXHi <= yHi + 1e-4) {
      hits.push([xHi, Math.max(yLo, Math.min(yHi, yAtXHi))]);
    }
  }
  if (Math.abs(w1) > 1e-6) {
    const xAtYLo = -(w2 * yLo + c) / w1;
    if (xAtYLo > xLo + 1e-4 && xAtYLo < xHi - 1e-4) hits.push([xAtYLo, yLo]);
    const xAtYHi = -(w2 * yHi + c) / w1;
    if (xAtYHi > xLo + 1e-4 && xAtYHi < xHi - 1e-4) hits.push([xAtYHi, yHi]);
  }
  if (hits.length < 2) return null;
  return [hits[0], hits[hits.length - 1]];
}

function clipLineInSquare(
  w1: number,
  w2: number,
  c: number,
  lo: number,
  hi: number,
): [[number, number], [number, number]] | null {
  return clipLineInRect(w1, w2, c, lo, hi, lo, hi);
}

interface SvmMarginCanvasSvgProps {
  points: SvmPoint[];
  model: SvmModelResult;
  interactive?: boolean;
  addLabel?: -1 | 1;
  onAddPoint?: (x: number, y: number, label: -1 | 1) => void;
  onRemovePoint?: (id: string) => void;
  title?: string;
  xDomain?: [number, number];
  yDomain?: [number, number];
  xAxisLabel?: string;
  yAxisLabel?: string;
  showSlacks?: boolean;
  hoveredPointId?: string | null;
  onHoverPoint?: (pt: SvmPoint | null) => void;
}

export const SvmMarginCanvasSvg: React.FC<SvmMarginCanvasSvgProps> = ({
  points,
  model,
  interactive = false,
  addLabel = 1,
  onAddPoint,
  onRemovePoint,
  title = "SVM 决策边界、安全隔离带与支持向量",
  xDomain = [DEFAULT_DOMAIN_MIN, DEFAULT_DOMAIN_MAX],
  yDomain = [DEFAULT_DOMAIN_MIN, DEFAULT_DOMAIN_MAX],
  xAxisLabel = "特征 X₁",
  yAxisLabel = "特征 X₂",
  showSlacks = true,
  hoveredPointId = null,
  onHoverPoint,
}) => {
  const [localHovered, setLocalHovered] = useState<SvmPoint | null>(null);
  const svSet = useMemo(() => new Set(model.supportVectorIds), [model.supportVectorIds]);

  const activeHovered = useMemo(() => {
    if (localHovered) return localHovered;
    if (hoveredPointId) return points.find((p) => p.id === hoveredPointId) ?? null;
    return null;
  }, [localHovered, hoveredPointId, points]);

  const xTicks = useMemo(() => buildAxisTicks(xDomain), [xDomain]);
  const yTicks = useMemo(() => buildAxisTicks(yDomain), [yDomain]);

  const gridCells = useMemo(() => {
    const nx = 26;
    const ny = 26;
    const innerW = PLOT_W - PAD_X0 - PAD_X1;
    const innerH = PLOT_H - PAD_Y0 - PAD_Y1;
    const cw = innerW / nx;
    const ch = innerH / ny;
    const [xLo, xHi] = xDomain;
    const [yLo, yHi] = yDomain;
    const cells: {
      key: string;
      x: number;
      y: number;
      w: number;
      h: number;
      pos: boolean;
      inMargin: boolean;
      opacity: number;
    }[] = [];

    for (let iy = 0; iy < ny; iy += 1) {
      const py = yLo + ((iy + 0.5) / ny) * (yHi - yLo);
      for (let ix = 0; ix < nx; ix += 1) {
        const px = xLo + ((ix + 0.5) / nx) * (xHi - xLo);
        const s = model.decisionScore(px, py);
        const inMargin = Math.abs(s) < 1.0;
        const mag = Math.min(1, Math.abs(s));
        cells.push({
          key: `${ix}-${iy}`,
          x: PAD_X0 + ix * cw,
          y: PLOT_H - PAD_Y1 - (iy + 1) * ch,
          w: cw + 0.5,
          h: ch + 0.5,
          pos: s >= 0,
          inMargin,
          opacity: inMargin ? 0.04 : 0.07 + mag * 0.12,
        });
      }
    }
    return cells;
  }, [model, xDomain, yDomain]);

  const linearLines = useMemo(() => {
    if (model.kernel !== "linear" || !model.w) return null;
    const [w1, w2] = model.w;
    if (Math.hypot(w1, w2) < 1e-6) return null;
    const [xLo, xHi] = xDomain;
    const [yLo, yHi] = yDomain;
    const center = clipLineInRect(w1, w2, model.b, xLo, xHi, yLo, yHi);
    const plus = clipLineInRect(w1, w2, model.b - 1, xLo, xHi, yLo, yHi);
    const minus = clipLineInRect(w1, w2, model.b + 1, xLo, xHi, yLo, yHi);
    return { center, plus, minus };
  }, [model, xDomain, yDomain]);

  const slackSegments = useMemo(() => {
    if (!showSlacks) return [];
    const [yLo, yHi] = yDomain;
    const ySpan = yHi - yLo || 1;
    const segs: {
      id: string;
      x: number;
      y1: number;
      y2: number;
      slack: number;
    }[] = [];

    for (const pt of points) {
      if (pt.split !== "train") continue;
      const diag = model.pointDiagnostics[pt.id];
      if (!diag || diag.slack <= 0.02) continue;

      let yTarget = pt.y;
      if (model.kernel === "linear" && model.w && Math.abs(model.w[1]) >= 0.12) {
        const rawTarget = (pt.label - model.b - model.w[0] * pt.x) / model.w[1];
        yTarget = Math.max(yLo + 0.03 * ySpan, Math.min(yHi - 0.03 * ySpan, rawTarget));
      } else {
        const dir = pt.label === 1 ? 1 : -1;
        const delta = Math.min(0.45 * ySpan, (diag.slack / 2.0) * 0.36 * ySpan);
        yTarget = Math.max(yLo + 0.03 * ySpan, Math.min(yHi - 0.03 * ySpan, pt.y + dir * delta));
      }

      const px = mapDomainX(pt.x, xDomain);
      const py1 = mapDomainY(pt.y, yDomain);
      const py2 = mapDomainY(yTarget, yDomain);
      if (Math.abs(py2 - py1) < 2) {
        const nudge = pt.label === 1 ? -14 : 14;
        segs.push({
          id: pt.id,
          x: px,
          y1: py1,
          y2: Math.max(PAD_Y0 + 4, Math.min(PLOT_H - PAD_Y1 - 4, py1 + nudge)),
          slack: diag.slack,
        });
      } else {
        segs.push({ id: pt.id, x: px, y1: py1, y2: py2, slack: diag.slack });
      }
    }
    return segs;
  }, [showSlacks, points, model, xDomain, yDomain]);

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!interactive || !onAddPoint) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * PLOT_W;
    const py = ((e.clientY - rect.top) / rect.height) * PLOT_H;
    if (px < PAD_X0 || px > PLOT_W - PAD_X1 || py < PAD_Y0 || py > PLOT_H - PAD_Y1) return;
    const [xLo, xHi] = xDomain;
    const [yLo, yHi] = yDomain;
    const x = xLo + ((px - PAD_X0) / (PLOT_W - PAD_X0 - PAD_X1)) * (xHi - xLo);
    const y = yLo + ((PLOT_H - PAD_Y1 - py) / (PLOT_H - PAD_Y0 - PAD_Y1)) * (yHi - yLo);
    onAddPoint(
      Number(Math.max(xLo * 0.92, Math.min(xHi * 0.92, x)).toFixed(2)),
      Number(Math.max(yLo * 0.92, Math.min(yHi * 0.92, y)).toFixed(2)),
      addLabel,
    );
  };

  const activeDiag = activeHovered ? model.pointDiagnostics[activeHovered.id] : undefined;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex flex-wrap items-center gap-1 font-semibold text-[var(--ws-color-text)]">
          {title ?? (
            <>
              惩罚系数 <MathFormula tex="C" /> 扫描：宽马路（小 <MathFormula tex="C" />）vs 窄马路过拟合（大{" "}
              <MathFormula tex="C" />）
            </>
          )}
        </span>
        <span className="font-mono text-[var(--ws-color-primary)] tabular-nums">
          安全带宽度 {model.marginWidth.toFixed(3)} · 支持向量 {model.svCount} 个 · 越界{" "}
          {model.objective.slackCount} 个
        </span>
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${PLOT_W} ${PLOT_H}`}
          className={
            interactive
              ? "block w-full cursor-crosshair select-none"
              : "block w-full select-none"
          }
          onClick={handleSvgClick}
          role="img"
          aria-label="支持向量机二维决策边界与安全间隔图"
        >
          {/* 区域底色 */}
          {gridCells.map((c) => (
            <rect
              key={c.key}
              x={c.x}
              y={c.y}
              width={c.w}
              height={c.h}
              fill={c.pos ? "var(--ws-color-success)" : "var(--ws-color-error)"}
              fillOpacity={c.opacity}
            />
          ))}

          {/* 坐标网格 */}
          {yTicks.map((v) => (
            <g key={`gy-${v}`}>
              <line
                x1={PAD_X0}
                y1={mapDomainY(v, yDomain)}
                x2={PLOT_W - PAD_X1}
                y2={mapDomainY(v, yDomain)}
                stroke="var(--ws-color-border-secondary)"
                strokeWidth={Math.abs(v) < 1e-4 ? 1.3 : 1}
              />
              <text
                x={PAD_X0 - 8}
                y={mapDomainY(v, yDomain) + 4}
                textAnchor="end"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
              >
                {v.toFixed(1)}
              </text>
            </g>
          ))}
          {xTicks.map((v) => (
            <g key={`gx-${v}`}>
              <line
                x1={mapDomainX(v, xDomain)}
                y1={PAD_Y0}
                x2={mapDomainX(v, xDomain)}
                y2={PLOT_H - PAD_Y1}
                stroke="var(--ws-color-border-secondary)"
                strokeWidth={Math.abs(v) < 1e-4 ? 1.3 : 1}
              />
              <text
                x={mapDomainX(v, xDomain)}
                y={PLOT_H - PAD_Y1 + 17}
                textAnchor="middle"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
              >
                {Math.abs(v) >= 2 ? v.toFixed(0) : v.toFixed(1)}
              </text>
            </g>
          ))}

          <text
            x={(PAD_X0 + PLOT_W - PAD_X1) / 2}
            y={PLOT_H - 6}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            {xAxisLabel}
          </text>
          <text
            x={14}
            y={(PAD_Y0 + PLOT_H - PAD_Y1) / 2}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
            transform={`rotate(-90 14 ${(PAD_Y0 + PLOT_H - PAD_Y1) / 2})`}
          >
            {yAxisLabel}
          </text>

          {/* 线性隔离带边线与中心超平面 */}
          {linearLines?.plus && (
            <line
              x1={mapDomainX(linearLines.plus[0][0], xDomain)}
              y1={mapDomainY(linearLines.plus[0][1], yDomain)}
              x2={mapDomainX(linearLines.plus[1][0], xDomain)}
              y2={mapDomainY(linearLines.plus[1][1], yDomain)}
              stroke="var(--ws-color-success)"
              strokeWidth={1.6}
              strokeDasharray="6 4"
            />
          )}
          {linearLines?.minus && (
            <line
              x1={mapDomainX(linearLines.minus[0][0], xDomain)}
              y1={mapDomainY(linearLines.minus[0][1], yDomain)}
              x2={mapDomainX(linearLines.minus[1][0], xDomain)}
              y2={mapDomainY(linearLines.minus[1][1], yDomain)}
              stroke="var(--ws-color-error)"
              strokeWidth={1.6}
              strokeDasharray="6 4"
            />
          )}
          {linearLines?.center && (
            <line
              x1={mapDomainX(linearLines.center[0][0], xDomain)}
              y1={mapDomainY(linearLines.center[0][1], yDomain)}
              x2={mapDomainX(linearLines.center[1][0], xDomain)}
              y2={mapDomainY(linearLines.center[1][1], yDomain)}
              stroke="var(--ws-color-text)"
              strokeWidth={2.5}
            />
          )}

          {/* 越界点的红色竖直松弛变量线段 ξ_i */}
          {slackSegments.map((seg) => {
            const isHi = activeHovered?.id === seg.id;
            return (
              <g key={`slack-${seg.id}`} data-slack-id={seg.id}>
                <line
                  x1={seg.x}
                  y1={seg.y1}
                  x2={seg.x}
                  y2={seg.y2}
                  stroke="var(--ws-color-error)"
                  strokeWidth={isHi ? 3 : 2.1}
                  strokeOpacity={isHi ? 1 : 0.85}
                />
                <line
                  x1={seg.x - 4}
                  y1={seg.y2}
                  x2={seg.x + 4}
                  y2={seg.y2}
                  stroke="var(--ws-color-error)"
                  strokeWidth={2}
                />
                {isHi && (
                  <text
                    x={seg.x + 7}
                    y={(seg.y1 + seg.y2) / 2 + 4}
                    fontSize={12}
                    fontWeight={700}
                    fill="var(--ws-color-error)"
                  >
                    ξ={seg.slack.toFixed(2)}
                  </text>
                )}
              </g>
            );
          })}

          {/* 数据点与支持向量高亮 */}
          {points.map((pt) => {
            const cx = mapDomainX(pt.x, xDomain);
            const cy = mapDomainY(pt.y, yDomain);
            const isSv = svSet.has(pt.id);
            const isTest = pt.split === "test";
            const isHovered = activeHovered?.id === pt.id;
            const fill = pt.label === 1 ? "var(--ws-color-success)" : "var(--ws-color-error)";

            return (
              <g
                key={pt.id}
                onMouseEnter={() => {
                  setLocalHovered(pt);
                  onHoverPoint?.(pt);
                }}
                onMouseLeave={() => {
                  setLocalHovered(null);
                  onHoverPoint?.(null);
                }}
                onClick={(ev) => {
                  if (interactive && onRemovePoint && !isTest) {
                    ev.stopPropagation();
                    onRemovePoint(pt.id);
                  }
                }}
                className={interactive && !isTest ? "cursor-pointer" : "cursor-default"}
              >
                {pt.outlier && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={11}
                    fill="none"
                    stroke="var(--ws-color-warning)"
                    strokeWidth={1.6}
                    strokeDasharray="3 2"
                  />
                )}
                {isSv && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isHovered ? 10.5 : 8.5}
                    fill="none"
                    stroke="var(--ws-color-indigo)"
                    strokeWidth={isHovered ? 2.6 : 2}
                  />
                )}
                {isTest ? (
                  <polygon
                    points={`${cx},${cy - 5.5} ${cx + 5.5},${cy} ${cx},${cy + 5.5} ${cx - 5.5},${cy}`}
                    fill="var(--ws-color-surface)"
                    stroke={fill}
                    strokeWidth={isHovered ? 2.8 : 2}
                  />
                ) : (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isHovered ? 7 : 4.8}
                    fill={fill}
                    stroke="var(--ws-color-surface)"
                    strokeWidth={1.4}
                  />
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* 图例与悬停详情 */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-[var(--ws-color-text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--ws-color-success)]" />
            <span>
              正类 (<MathFormula tex="+1" />)
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--ws-color-error)]" />
            <span>
              负类 (<MathFormula tex="-1" />)
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ws-color-indigo)]">
            <span className="h-3 w-3 rounded-full border-2 border-[var(--ws-color-indigo)]" />
            <span>
              支持向量 (<MathFormula tex={String.raw`\alpha > 0`} />)
            </span>
          </span>
          {showSlacks && (
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ws-color-error)]">
              <span className="h-3.5 w-0.5 bg-[var(--ws-color-error)]" />
              <span>
                松弛惩罚 <MathFormula tex={String.raw`\xi_i`} />
              </span>
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rotate-45 border-2 border-[var(--ws-color-success)] bg-[var(--ws-color-surface)]" />
            测试样本
          </span>
        </div>

        <div className="font-mono text-xs text-[var(--ws-color-text-secondary)] tabular-nums">
          {activeHovered ? (
            <span>
              {activeHovered.name} ({activeHovered.x.toFixed(2)}, {activeHovered.y.toFixed(2)}) ·{" "}
              {svSet.has(activeHovered.id) ? "★支持向量" : "内部点"} ·{" "}
              <MathFormula tex={String.raw`\alpha`} />={(model.alphas[activeHovered.id] ?? 0).toFixed(2)}
              {activeDiag && (
                <>
                  {" "}
                  · <MathFormula tex={String.raw`\xi`} />={activeDiag.slack.toFixed(2)}
                </>
              )}
            </span>
          ) : (
            <span>
              {interactive ? (
                <>
                  点空白加点、点训练点移除（红竖线为 <MathFormula tex={String.raw`\xi_i`} />）
                </>
              ) : (
                <>
                  悬停散点查看 <MathFormula tex={String.raw`\alpha`} /> 与{" "}
                  <MathFormula tex={String.raw`\xi_i`} />
                </>
              )}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

interface ConcentricLift3DSvgProps {
  points: SvmPoint[];
  liftFactor: number;
  yawDeg: number;
}

function project3D(
  x: number,
  y: number,
  zNorm: number,
  cosA: number,
  sinA: number,
): { screenX: number; screenY: number; depth: number } {
  const xr = x * cosA - y * sinA;
  const yr = x * sinA + y * cosA;
  const screenX = LIFT_W / 2 + xr * 175;
  const screenY = LIFT_H * 0.64 + yr * 62 - zNorm * 130;
  return { screenX, screenY, depth: yr };
}

function zForRadiusSq(liftFactor: number, r2: number): number {
  return liftFactor * r2;
}

export const ConcentricLift3DSvg: React.FC<ConcentricLift3DSvgProps> = ({
  points,
  liftFactor,
  yawDeg,
}) => {
  const trainOnly = useMemo(() => points.filter((p) => p.split === "train"), [points]);
  const rad = (yawDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);

  const zCut = zForRadiusSq(liftFactor, 0.34);

  const planeCorners = useMemo(() => {
    const c = [
      project3D(-1, -1, zCut, cosA, sinA),
      project3D(1, -1, zCut, cosA, sinA),
      project3D(1, 1, zCut, cosA, sinA),
      project3D(-1, 1, zCut, cosA, sinA),
    ];
    return c.map((p) => `${p.screenX.toFixed(1)},${p.screenY.toFixed(1)}`).join(" ");
  }, [zCut, cosA, sinA]);

  const projectedPoints = useMemo(() => {
    const items = trainOnly.map((pt) => {
      const r2 = pt.x * pt.x + pt.y * pt.y;
      const z = zForRadiusSq(liftFactor, r2);
      const proj = project3D(pt.x, pt.y, z, cosA, sinA);
      const flat = project3D(pt.x, pt.y, 0, cosA, sinA);
      return { pt, z, proj, flat };
    });
    items.sort((a, b) => a.proj.depth - b.proj.depth);
    return items;
  }, [trainOnly, liftFactor, cosA, sinA]);

  const axisOrigin = project3D(0, 0, 0, cosA, sinA);
  const axisX = project3D(1.1, 0, 0, cosA, sinA);
  const axisY = project3D(0, 1.1, 0, cosA, sinA);
  const axisZ = project3D(0, 0, 1.05, cosA, sinA);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex flex-wrap items-center gap-1 font-semibold text-[var(--ws-color-text)]">
          3D 升维投影：
          <MathFormula tex="z" /> = {liftFactor.toFixed(2)}
          <MathFormula tex={String.raw`\cdot (x^2 + y^2)`} />
        </span>
        <span className="font-mono text-[var(--ws-color-primary)] tabular-nums">
          升维进度 {Math.round(liftFactor * 100)}% · 水平视角 {yawDeg}°
        </span>
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${LIFT_W} ${LIFT_H}`}
          className="block w-full select-none"
          role="img"
          aria-label="同心圆 2D 到 3D 特征升维投影图"
        >
          {/* 3D 坐标轴 */}
          <line
            x1={axisOrigin.screenX}
            y1={axisOrigin.screenY}
            x2={axisX.screenX}
            y2={axisX.screenY}
            stroke="var(--ws-color-border-strong)"
            strokeWidth={1.2}
          />
          <line
            x1={axisOrigin.screenX}
            y1={axisOrigin.screenY}
            x2={axisY.screenX}
            y2={axisY.screenY}
            stroke="var(--ws-color-border-strong)"
            strokeWidth={1.2}
          />
          <line
            x1={axisOrigin.screenX}
            y1={axisOrigin.screenY}
            x2={axisZ.screenX}
            y2={axisZ.screenY}
            stroke="var(--ws-color-indigo)"
            strokeWidth={1.5}
            strokeDasharray="4 3"
          />
          <text
            x={axisX.screenX + 6}
            y={axisX.screenY + 4}
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            X₁
          </text>
          <text
            x={axisY.screenX + 6}
            y={axisY.screenY + 4}
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            X₂
          </text>
          <text
            x={axisZ.screenX + 6}
            y={axisZ.screenY + 4}
            fontSize={12}
            fontWeight={600}
            fill="var(--ws-color-indigo)"
          >
            Z = x²+y²
          </text>

          {/* 3D 水平切割平面（升维超过 35% 时出现） */}
          {liftFactor >= 0.35 && (
            <polygon
              points={planeCorners}
              fill="var(--ws-color-primary)"
              fillOpacity={0.14}
              stroke="var(--ws-color-primary)"
              strokeWidth={1.5}
              strokeDasharray="5 3"
            />
          )}

          {/* 升维垂直引线 + 样本点 */}
          {projectedPoints.map(({ pt, proj, flat }) => (
            <g key={pt.id}>
              {liftFactor > 0.05 && (
                <line
                  x1={flat.screenX}
                  y1={flat.screenY}
                  x2={proj.screenX}
                  y2={proj.screenY}
                  stroke="var(--ws-color-border-secondary)"
                  strokeWidth={1}
                />
              )}
              <circle
                cx={proj.screenX}
                cy={proj.screenY}
                r={5.2}
                fill={pt.label === 1 ? "var(--ws-color-success)" : "var(--ws-color-error)"}
                stroke="var(--ws-color-surface)"
                strokeWidth={1.4}
              />
            </g>
          ))}

          <text
            x={LIFT_W / 2}
            y={LIFT_H - 10}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            {liftFactor < 0.35
              ? "2D 平面：红圈包住绿心，任何直线切不开"
              : "3D 空间：外环红点高高浮起，一张水平薄片（青色平面）轻松一刀劈开！"}
          </text>
        </svg>
      </div>
    </div>
  );
};

interface CSweepCurveSvgProps {
  sweep: CSweepPoint[];
  currentC: number;
  onSelectC?: (C: number) => void;
  title?: string;
}

export const CSweepCurveSvg: React.FC<CSweepCurveSvgProps> = ({
  sweep,
  currentC,
  onSelectC,
  title,
}) => {
  const len = sweep.length;

  const trainPath = useMemo(
    () =>
      sweep
        .map(
          (pt, idx) =>
            `${idx === 0 ? "M" : "L"}${mapSweepX(idx, len).toFixed(1)},${mapSweepY(pt.trainAcc).toFixed(1)}`,
        )
        .join(" "),
    [sweep, len],
  );

  const testPath = useMemo(
    () =>
      sweep
        .map(
          (pt, idx) =>
            `${idx === 0 ? "M" : "L"}${mapSweepX(idx, len).toFixed(1)},${mapSweepY(pt.testAcc).toFixed(1)}`,
        )
        .join(" "),
    [sweep, len],
  );

  let activeIdx = 0;
  let bestDiff = Number.POSITIVE_INFINITY;
  sweep.forEach((pt, idx) => {
    const d = Math.abs(Math.log10(pt.C) - Math.log10(Math.max(0.01, currentC)));
    if (d < bestDiff) {
      bestDiff = d;
      activeIdx = idx;
    }
  });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex flex-wrap items-center gap-1 font-semibold text-[var(--ws-color-text)]">
          {title ?? (
            <>
              惩罚系数 <MathFormula tex="C" /> 扫描：宽马路（小 <MathFormula tex="C" />）vs 窄马路过拟合（大{" "}
              <MathFormula tex="C" />）
            </>
          )}
        </span>
        <div className="flex items-center gap-3 text-xs text-[var(--ws-color-text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 border-b-2 border-dashed border-[var(--ws-color-warning)]" />
            训练率
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-[var(--ws-color-primary)]" />
            测试率
          </span>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${SWEEP_W} ${SWEEP_H}`}
          className="block w-full select-none"
          role="img"
          aria-label="惩罚系数 C 对训练与测试准确率的影响曲线"
        >
          {[50, 65, 80, 95, 100].map((pct) => (
            <g key={`sy-${pct}`}>
              <line
                x1={SWEEP_X0}
                y1={mapSweepY(pct)}
                x2={SWEEP_W - SWEEP_X1}
                y2={mapSweepY(pct)}
                stroke="var(--ws-color-border-secondary)"
                strokeWidth={1}
              />
              <text
                x={SWEEP_X0 - 8}
                y={mapSweepY(pct) + 4}
                textAnchor="end"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
              >
                {pct}%
              </text>
            </g>
          ))}

          {len > 0 && (
            <line
              x1={mapSweepX(activeIdx, len)}
              y1={SWEEP_Y0}
              x2={mapSweepX(activeIdx, len)}
              y2={SWEEP_H - SWEEP_Y1}
              stroke="var(--ws-color-indigo)"
              strokeWidth={1.6}
              strokeDasharray="4 4"
            />
          )}

          {trainPath && (
            <path
              d={trainPath}
              fill="none"
              stroke="var(--ws-color-warning)"
              strokeWidth={2}
              strokeDasharray="6 4"
            />
          )}
          {testPath && (
            <path
              d={testPath}
              fill="none"
              stroke="var(--ws-color-primary)"
              strokeWidth={2.6}
            />
          )}

          {sweep.map((pt, idx) => {
            const cx = mapSweepX(idx, len);
            const isActive = idx === activeIdx;
            return (
              <g
                key={pt.C}
                onClick={() => onSelectC?.(pt.C)}
                className={onSelectC ? "cursor-pointer" : "cursor-default"}
              >
                <text
                  x={cx}
                  y={SWEEP_H - SWEEP_Y1 + 17}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={isActive ? 700 : 400}
                  fill={isActive ? "var(--ws-color-primary)" : "var(--ws-color-text-tertiary)"}
                >
                  {pt.C}
                </text>
                <circle
                  cx={cx}
                  cy={mapSweepY(pt.testAcc)}
                  r={isActive ? 6.5 : 4.2}
                  fill={isActive ? "var(--ws-color-primary)" : "var(--ws-color-surface)"}
                  stroke="var(--ws-color-primary)"
                  strokeWidth={2}
                />
              </g>
            );
          })}

          <text
            x={(SWEEP_X0 + SWEEP_W - SWEEP_X1) / 2}
            y={SWEEP_H - 6}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            惩罚系数 C（左宽容软间隔 → 右严苛硬间隔 · 点击节点切换）
          </text>
        </svg>
      </div>
    </div>
  );
};

interface CandidateLinesSvgProps {
  points: SvmPoint[];
  lines: SvmCandidateLine[];
  selectedId: string;
  showTest: boolean;
}

export const CandidateLinesSvg: React.FC<CandidateLinesSvgProps> = ({
  points,
  lines,
  selectedId,
  showTest,
}) => {
  const visible = useMemo(
    () => (showTest ? points : points.filter((p) => p.split === "train")),
    [points, showTest],
  );

  const activeLine = lines.find((l) => l.id === selectedId) ?? lines[0];

  const getLineColor = (id: string) =>
    id === "line-b"
      ? "var(--ws-color-primary)"
      : id === "line-a"
        ? "var(--ws-color-warning)"
        : "var(--ws-color-indigo)";

  return (
    <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
      <svg
        viewBox={`0 0 ${PLOT_W} ${PLOT_H}`}
        className="block w-full select-none"
        role="img"
        aria-label="三条备选分界直线安全隔离带对比图"
      >
        {[-1, -0.5, 0, 0.5, 1].map((v) => (
          <g key={`cg-${v}`}>
            <line
              x1={PAD_X0}
              y1={mapPlotY(v)}
              x2={PLOT_W - PAD_X1}
              y2={mapPlotY(v)}
              stroke="var(--ws-color-border-secondary)"
              strokeWidth={1}
            />
            <line
              x1={mapPlotX(v)}
              y1={PAD_Y0}
              x2={mapPlotX(v)}
              y2={PLOT_H - PAD_Y1}
              stroke="var(--ws-color-border-secondary)"
              strokeWidth={1}
            />
          </g>
        ))}

        {lines.map((ln) => {
          const seg = clipLineInSquare(
            ln.w1,
            ln.w2,
            ln.b,
            DEFAULT_DOMAIN_MIN,
            DEFAULT_DOMAIN_MAX,
          );
          if (!seg) return null;
          const isSel = ln.id === selectedId;
          return (
            <line
              key={ln.id}
              x1={mapPlotX(seg[0][0])}
              y1={mapPlotY(seg[0][1])}
              x2={mapPlotX(seg[1][0])}
              y2={mapPlotY(seg[1][1])}
              stroke={getLineColor(ln.id)}
              strokeWidth={isSel ? 3.2 : 1.6}
              strokeOpacity={isSel ? 1 : 0.45}
              strokeDasharray={isSel ? undefined : "5 4"}
            />
          );
        })}

        {visible.map((pt) => {
          const cx = mapPlotX(pt.x);
          const cy = mapPlotY(pt.y);
          const isTest = pt.split === "test";
          const pred = activeLine.w1 * pt.x + activeLine.w2 * pt.y + activeLine.b >= 0 ? 1 : -1;
          const wrong = isTest && pred !== pt.label;
          const fill = pt.label === 1 ? "var(--ws-color-success)" : "var(--ws-color-error)";

          return (
            <g key={pt.id}>
              {wrong && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={10}
                  fill="var(--ws-color-warning)"
                  fillOpacity={0.28}
                  stroke="var(--ws-color-warning)"
                  strokeWidth={2}
                />
              )}
              {isTest ? (
                <polygon
                  points={`${cx},${cy - 5.5} ${cx + 5.5},${cy} ${cx},${cy + 5.5} ${cx - 5.5},${cy}`}
                  fill="var(--ws-color-surface)"
                  stroke={fill}
                  strokeWidth={2.1}
                />
              ) : (
                <circle
                  cx={cx}
                  cy={cy}
                  r={4.8}
                  fill={fill}
                  stroke="var(--ws-color-surface)"
                  strokeWidth={1.3}
                />
              )}
            </g>
          );
        })}

        <text
          x={(PAD_X0 + PLOT_W - PAD_X1) / 2}
          y={PLOT_H - 12}
          textAnchor="middle"
          fontSize={12}
          fill="var(--ws-color-text-tertiary)"
        >
          {showTest
            ? "空心菱形 = 20 个新测漂移点（橙色光圈表示当前所选直线翻车撞线！）"
            : "三条线在当前 36 个训练点上全对，选择一条最能抗住未来漂移的「安全中线」"}
        </text>
      </svg>
    </div>
  );
};

interface DrawVsSvmPkSvgProps {
  points: SvmPoint[];
  userLine: { w1: number; w2: number; b: number; label: string };
  userStats: {
    trainAcc: number;
    testAcc: number;
    minDistance: number;
    signedMargin: number;
    corridorWidth: number;
    trainErrors: number;
    testErrors: number;
  };
  svmModel: SvmModelResult;
  showTest: boolean;
}

export const DrawVsSvmPkSvg: React.FC<DrawVsSvmPkSvgProps> = ({
  points,
  userLine,
  userStats,
  svmModel,
  showTest,
}) => {
  const visible = useMemo(
    () => (showTest ? points : points.filter((p) => p.split === "train")),
    [points, showTest],
  );

  const userGeo = useMemo(() => {
    const norm = Math.hypot(userLine.w1, userLine.w2) || 1;
    const center = clipLineInSquare(
      userLine.w1,
      userLine.w2,
      userLine.b,
      DEFAULT_DOMAIN_MIN,
      DEFAULT_DOMAIN_MAX,
    );
    const dOff = Math.max(0, userStats.signedMargin) * norm;
    const plus =
      dOff > 1e-4
        ? clipLineInSquare(
            userLine.w1,
            userLine.w2,
            userLine.b - dOff,
            DEFAULT_DOMAIN_MIN,
            DEFAULT_DOMAIN_MAX,
          )
        : null;
    const minus =
      dOff > 1e-4
        ? clipLineInSquare(
            userLine.w1,
            userLine.w2,
            userLine.b + dOff,
            DEFAULT_DOMAIN_MIN,
            DEFAULT_DOMAIN_MAX,
          )
        : null;

    // 找出距离学生直线最近的训练点（决定 min-margin 的瓶颈点）
    let closestPt: SvmPoint | null = null;
    let closestDist = Number.POSITIVE_INFINITY;
    for (const pt of points) {
      if (pt.split !== "train") continue;
      const dist = Math.abs(userLine.w1 * pt.x + userLine.w2 * pt.y + userLine.b) / norm;
      if (dist < closestDist) {
        closestDist = dist;
        closestPt = pt;
      }
    }
    let projFoot: [number, number] | null = null;
    if (closestPt) {
      const s = userLine.w1 * closestPt.x + userLine.w2 * closestPt.y + userLine.b;
      projFoot = [
        closestPt.x - (s * userLine.w1) / (norm * norm),
        closestPt.y - (s * userLine.w2) / (norm * norm),
      ];
    }

    // 背景网格高亮安全走廊
    const nx = 24;
    const ny = 24;
    const innerW = PLOT_W - PAD_X0 - PAD_X1;
    const innerH = PLOT_H - PAD_Y0 - PAD_Y1;
    const cw = innerW / nx;
    const ch = innerH / ny;
    const cells: { key: string; x: number; y: number; w: number; h: number; inCorridor: boolean; pos: boolean }[] = [];
    for (let iy = 0; iy < ny; iy += 1) {
      const py = DEFAULT_DOMAIN_MIN + ((iy + 0.5) / ny) * (DEFAULT_DOMAIN_MAX - DEFAULT_DOMAIN_MIN);
      for (let ix = 0; ix < nx; ix += 1) {
        const px = DEFAULT_DOMAIN_MIN + ((ix + 0.5) / nx) * (DEFAULT_DOMAIN_MAX - DEFAULT_DOMAIN_MIN);
        const s = userLine.w1 * px + userLine.w2 * py + userLine.b;
        const dist = Math.abs(s) / norm;
        cells.push({
          key: `u-${ix}-${iy}`,
          x: PAD_X0 + ix * cw,
          y: PLOT_H - PAD_Y1 - (iy + 1) * ch,
          w: cw + 0.5,
          h: ch + 0.5,
          inCorridor: userStats.signedMargin > 0 && dist <= userStats.signedMargin,
          pos: s >= 0,
        });
      }
    }
    return { center, plus, minus, closestPt, projFoot, cells };
  }, [userLine, userStats.signedMargin, points]);

  const svmGeo = useMemo(() => {
    const w = svmModel.w ?? [1, 1];
    const center = clipLineInSquare(w[0], w[1], svmModel.b, DEFAULT_DOMAIN_MIN, DEFAULT_DOMAIN_MAX);
    const plus = clipLineInSquare(w[0], w[1], svmModel.b - 1, DEFAULT_DOMAIN_MIN, DEFAULT_DOMAIN_MAX);
    const minus = clipLineInSquare(w[0], w[1], svmModel.b + 1, DEFAULT_DOMAIN_MIN, DEFAULT_DOMAIN_MAX);

    const nx = 24;
    const ny = 24;
    const innerW = PLOT_W - PAD_X0 - PAD_X1;
    const innerH = PLOT_H - PAD_Y0 - PAD_Y1;
    const cw = innerW / nx;
    const ch = innerH / ny;
    const cells: { key: string; x: number; y: number; w: number; h: number; inCorridor: boolean; pos: boolean }[] = [];
    for (let iy = 0; iy < ny; iy += 1) {
      const py = DEFAULT_DOMAIN_MIN + ((iy + 0.5) / ny) * (DEFAULT_DOMAIN_MAX - DEFAULT_DOMAIN_MIN);
      for (let ix = 0; ix < nx; ix += 1) {
        const px = DEFAULT_DOMAIN_MIN + ((ix + 0.5) / nx) * (DEFAULT_DOMAIN_MAX - DEFAULT_DOMAIN_MIN);
        const s = svmModel.decisionScore(px, py);
        cells.push({
          key: `s-${ix}-${iy}`,
          x: PAD_X0 + ix * cw,
          y: PLOT_H - PAD_Y1 - (iy + 1) * ch,
          w: cw + 0.5,
          h: ch + 0.5,
          inCorridor: Math.abs(s) <= 1.0,
          pos: s >= 0,
        });
      }
    }
    return { center, plus, minus, cells };
  }, [svmModel]);

  const svSet = useMemo(() => new Set(svmModel.supportVectorIds), [svmModel.supportVectorIds]);

  const renderGridAxes = () =>
    [-1, -0.5, 0, 0.5, 1].map((v) => (
      <g key={`pk-g-${v}`}>
        <line
          x1={PAD_X0}
          y1={mapPlotY(v)}
          x2={PLOT_W - PAD_X1}
          y2={mapPlotY(v)}
          stroke="var(--ws-color-border-secondary)"
          strokeWidth={v === 0 ? 1.2 : 0.9}
        />
        <line
          x1={mapPlotX(v)}
          y1={PAD_Y0}
          x2={mapPlotX(v)}
          y2={PLOT_H - PAD_Y1}
          stroke="var(--ws-color-border-secondary)"
          strokeWidth={v === 0 ? 1.2 : 0.9}
        />
        <text
          x={PAD_X0 - 7}
          y={mapPlotY(v) + 4}
          textAnchor="end"
          fontSize={12}
          fill="var(--ws-color-text-tertiary)"
        >
          {v.toFixed(1)}
        </text>
        <text
          x={mapPlotX(v)}
          y={PLOT_H - PAD_Y1 + 16}
          textAnchor="middle"
          fontSize={12}
          fill="var(--ws-color-text-tertiary)"
        >
          {v.toFixed(1)}
        </text>
      </g>
    ));

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* 左图：学生手调边界 */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[var(--ws-color-indigo)]">
            你的分界线：{userLine.label}
          </span>
          <span className="font-mono tabular-nums text-[var(--ws-color-text-secondary)]">
            半间隔 {userStats.signedMargin.toFixed(3)} · 走廊宽 {userStats.corridorWidth.toFixed(3)}
          </span>
        </div>
        <div className="overflow-hidden rounded-lg border border-[var(--ws-color-indigo)] bg-[var(--ws-color-surface)]">
          <svg
            viewBox={`0 0 ${PLOT_W} ${PLOT_H}`}
            className="block w-full select-none"
            role="img"
            aria-label="你的手绘分界线与最小间隔走廊图"
          >
            {userGeo.cells.map((c) => (
              <rect
                key={c.key}
                x={c.x}
                y={c.y}
                width={c.w}
                height={c.h}
                fill={
                  c.inCorridor
                    ? "var(--ws-color-indigo)"
                    : c.pos
                      ? "var(--ws-color-success)"
                      : "var(--ws-color-error)"
                }
                fillOpacity={c.inCorridor ? 0.14 : 0.08}
              />
            ))}
            {renderGridAxes()}
            {userGeo.plus && (
              <line
                x1={mapPlotX(userGeo.plus[0][0])}
                y1={mapPlotY(userGeo.plus[0][1])}
                x2={mapPlotX(userGeo.plus[1][0])}
                y2={mapPlotY(userGeo.plus[1][1])}
                stroke="var(--ws-color-indigo)"
                strokeWidth={1.5}
                strokeDasharray="5 4"
              />
            )}
            {userGeo.minus && (
              <line
                x1={mapPlotX(userGeo.minus[0][0])}
                y1={mapPlotY(userGeo.minus[0][1])}
                x2={mapPlotX(userGeo.minus[1][0])}
                y2={mapPlotY(userGeo.minus[1][1])}
                stroke="var(--ws-color-indigo)"
                strokeWidth={1.5}
                strokeDasharray="5 4"
              />
            )}
            {userGeo.center && (
              <line
                x1={mapPlotX(userGeo.center[0][0])}
                y1={mapPlotY(userGeo.center[0][1])}
                x2={mapPlotX(userGeo.center[1][0])}
                y2={mapPlotY(userGeo.center[1][1])}
                stroke="var(--ws-color-indigo)"
                strokeWidth={3}
              />
            )}
            {userGeo.closestPt && userGeo.projFoot && (
              <line
                x1={mapPlotX(userGeo.closestPt.x)}
                y1={mapPlotY(userGeo.closestPt.y)}
                x2={mapPlotX(userGeo.projFoot[0])}
                y2={mapPlotY(userGeo.projFoot[1])}
                stroke="var(--ws-color-warning)"
                strokeWidth={2}
                strokeDasharray="3 2"
              />
            )}
            {visible.map((pt) => {
              const cx = mapPlotX(pt.x);
              const cy = mapPlotY(pt.y);
              const isTest = pt.split === "test";
              const pred = userLine.w1 * pt.x + userLine.w2 * pt.y + userLine.b >= 0 ? 1 : -1;
              const wrong = pred !== pt.label;
              const fill = pt.label === 1 ? "var(--ws-color-success)" : "var(--ws-color-error)";
              return (
                <g key={pt.id}>
                  {wrong && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={9.5}
                      fill="var(--ws-color-warning)"
                      fillOpacity={0.28}
                      stroke="var(--ws-color-warning)"
                      strokeWidth={2}
                    />
                  )}
                  {isTest ? (
                    <polygon
                      points={`${cx},${cy - 5.5} ${cx + 5.5},${cy} ${cx},${cy + 5.5} ${cx - 5.5},${cy}`}
                      fill="var(--ws-color-surface)"
                      stroke={fill}
                      strokeWidth={2}
                    />
                  ) : (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={4.7}
                      fill={fill}
                      stroke="var(--ws-color-surface)"
                      strokeWidth={1.3}
                    />
                  )}
                </g>
              );
            })}
            <text
              x={(PAD_X0 + PLOT_W - PAD_X1) / 2}
              y={PLOT_H - 6}
              textAnchor="middle"
              fontSize={12}
              fill="var(--ws-color-text-secondary)"
            >
              {userStats.trainErrors > 0
                ? `训练集错 ${userStats.trainErrors} 个！安全带归零`
                : `黄虚线=瓶颈点 min-margin (${userStats.minDistance.toFixed(3)})${showTest && userStats.testErrors > 0 ? ` · 漂移撞线 ${userStats.testErrors} 个` : ""}`}
            </text>
          </svg>
        </div>
      </div>

      {/* 右图：SVM 最优最大间隔 */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[var(--ws-color-primary)]">
            SVM 最优最大间隔基准
          </span>
          <span className="font-mono tabular-nums text-[var(--ws-color-primary)]">
            半间隔 {(svmModel.marginWidth / 2).toFixed(3)} · 走廊宽 {svmModel.marginWidth.toFixed(3)}
          </span>
        </div>
        <div className="overflow-hidden rounded-lg border border-[var(--ws-color-primary)] bg-[var(--ws-color-surface)]">
          <svg
            viewBox={`0 0 ${PLOT_W} ${PLOT_H}`}
            className="block w-full select-none"
            role="img"
            aria-label="SVM 最优最大间隔决策边界图"
          >
            {svmGeo.cells.map((c) => (
              <rect
                key={c.key}
                x={c.x}
                y={c.y}
                width={c.w}
                height={c.h}
                fill={
                  c.inCorridor
                    ? "var(--ws-color-primary)"
                    : c.pos
                      ? "var(--ws-color-success)"
                      : "var(--ws-color-error)"
                }
                fillOpacity={c.inCorridor ? 0.14 : 0.08}
              />
            ))}
            {renderGridAxes()}
            {svmGeo.plus && (
              <line
                x1={mapPlotX(svmGeo.plus[0][0])}
                y1={mapPlotY(svmGeo.plus[0][1])}
                x2={mapPlotX(svmGeo.plus[1][0])}
                y2={mapPlotY(svmGeo.plus[1][1])}
                stroke="var(--ws-color-success)"
                strokeWidth={1.6}
                strokeDasharray="5 4"
              />
            )}
            {svmGeo.minus && (
              <line
                x1={mapPlotX(svmGeo.minus[0][0])}
                y1={mapPlotY(svmGeo.minus[0][1])}
                x2={mapPlotX(svmGeo.minus[1][0])}
                y2={mapPlotY(svmGeo.minus[1][1])}
                stroke="var(--ws-color-error)"
                strokeWidth={1.6}
                strokeDasharray="5 4"
              />
            )}
            {svmGeo.center && (
              <line
                x1={mapPlotX(svmGeo.center[0][0])}
                y1={mapPlotY(svmGeo.center[0][1])}
                x2={mapPlotX(svmGeo.center[1][0])}
                y2={mapPlotY(svmGeo.center[1][1])}
                stroke="var(--ws-color-text)"
                strokeWidth={2.8}
              />
            )}
            {visible.map((pt) => {
              const cx = mapPlotX(pt.x);
              const cy = mapPlotY(pt.y);
              const isTest = pt.split === "test";
              const isSv = svSet.has(pt.id);
              const fill = pt.label === 1 ? "var(--ws-color-success)" : "var(--ws-color-error)";
              return (
                <g key={pt.id}>
                  {isSv && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={8.5}
                      fill="none"
                      stroke="var(--ws-color-indigo)"
                      strokeWidth={2}
                    />
                  )}
                  {isTest ? (
                    <polygon
                      points={`${cx},${cy - 5.5} ${cx + 5.5},${cy} ${cx},${cy + 5.5} ${cx - 5.5},${cy}`}
                      fill="var(--ws-color-surface)"
                      stroke={fill}
                      strokeWidth={2}
                    />
                  ) : (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={4.7}
                      fill={fill}
                      stroke="var(--ws-color-surface)"
                      strokeWidth={1.3}
                    />
                  )}
                </g>
              );
            })}
            <text
              x={(PAD_X0 + PLOT_W - PAD_X1) / 2}
              y={PLOT_H - 6}
              textAnchor="middle"
              fontSize={12}
              fill="var(--ws-color-primary)"
            >
              {showTest
                ? `SVM 依靠 ${svmModel.svCount} 颗支持向量居中辟道，漂移测试 ${svmModel.testAcc}% 全稳！`
                : `青色带 = SVM 理论最大隔离带（宽度 ${svmModel.marginWidth.toFixed(3)}）`}
            </text>
          </svg>
        </div>
      </div>
    </div>
  );
};

interface LagrangeAlphaBarChartSvgProps {
  points: SvmPoint[];
  model: SvmModelResult;
  hoveredId?: string | null;
  onHoverId?: (id: string | null) => void;
}

export const LagrangeAlphaBarChartSvg: React.FC<LagrangeAlphaBarChartSvgProps> = ({
  points,
  model,
  hoveredId = null,
  onHoverId,
}) => {
  const [localHover, setLocalHover] = useState<string | null>(null);
  const trainPts = useMemo(() => {
    const tr = points.filter((p) => p.split === "train");
    // 支持向量排在最前便于清晰对照，内部普通点排在后方显示 α=0 稀疏平线
    return [...tr].sort((a, b) => (model.alphas[b.id] ?? 0) - (model.alphas[a.id] ?? 0));
  }, [points, model.alphas]);

  const maxAlpha = useMemo(
    () => Math.max(1, ...trainPts.map((p) => model.alphas[p.id] ?? 0)),
    [trainPts, model.alphas],
  );

  const activeId = localHover ?? hoveredId;
  const activePt = activeId ? trainPts.find((p) => p.id === activeId) ?? null : null;
  const n = Math.max(1, trainPts.length);
  const innerW = ALPHA_W - ALPHA_X0 - ALPHA_X1;
  const innerH = ALPHA_H - ALPHA_Y0 - ALPHA_Y1;
  const slotW = innerW / n;
  const barW = Math.max(4, Math.min(18, slotW * 0.72));
  const sparsityPct = (((n - model.svCount) / n) * 100).toFixed(1);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex flex-wrap items-center gap-1 font-semibold text-[var(--ws-color-text)]">
          <span className="sr-only">拉格朗日乘子 α_i 稀疏柱状图（仅支持向量 α_i &gt; 0）</span>
          <span aria-hidden="true" className="inline-flex flex-wrap items-center gap-1">
            拉格朗日乘子 <MathFormula tex={String.raw`\alpha_i`} /> 稀疏柱状图（仅支持向量{" "}
            <MathFormula tex={String.raw`\alpha_i > 0`} />）
          </span>
        </span>
        <span className="font-mono text-[var(--ws-color-indigo)] tabular-nums">
          非零 {model.svCount}/{n} · 稀疏归零 {sparsityPct}%
        </span>
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${ALPHA_W} ${ALPHA_H}`}
          className="block w-full select-none"
          role="img"
          aria-label="拉格朗日乘子 α 稀疏柱状图"
        >
          {[0, 0.5, 1].map((frac) => {
            const y = ALPHA_H - ALPHA_Y1 - frac * innerH;
            return (
              <g key={`ay-${frac}`}>
                <line
                  x1={ALPHA_X0}
                  y1={y}
                  x2={ALPHA_W - ALPHA_X1}
                  y2={y}
                  stroke="var(--ws-color-border-secondary)"
                  strokeWidth={frac === 0 ? 1.4 : 1}
                />
                <text
                  x={ALPHA_X0 - 7}
                  y={y + 4}
                  textAnchor="end"
                  fontSize={12}
                  fill="var(--ws-color-text-tertiary)"
                >
                  {(frac * maxAlpha).toFixed(1)}
                </text>
              </g>
            );
          })}

          {trainPts.map((pt, idx) => {
            const a = model.alphas[pt.id] ?? 0;
            const isSv = a > 1e-3;
            const isHi = activeId === pt.id;
            const barH = isSv ? Math.max(6, (a / maxAlpha) * innerH) : 2.5;
            const x = ALPHA_X0 + idx * slotW + (slotW - barW) / 2;
            const y = ALPHA_H - ALPHA_Y1 - barH;
            return (
              <g
                key={pt.id}
                onMouseEnter={() => {
                  setLocalHover(pt.id);
                  onHoverId?.(pt.id);
                }}
                onMouseLeave={() => {
                  setLocalHover(null);
                  onHoverId?.(null);
                }}
                className="cursor-pointer"
              >
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={barH}
                  rx={2}
                  fill={
                    isSv
                      ? pt.label === 1
                        ? "var(--ws-color-success)"
                        : "var(--ws-color-error)"
                      : "var(--ws-color-border-strong)"
                  }
                  fillOpacity={isHi ? 1 : isSv ? 0.88 : 0.45}
                  stroke={isHi ? "var(--ws-color-indigo)" : "none"}
                  strokeWidth={isHi ? 1.8 : 0}
                />
                {isSv && (
                  <text
                    x={x + barW / 2}
                    y={Math.max(ALPHA_Y0 - 4, y - 5)}
                    textAnchor="middle"
                    fontSize={12}
                    fontWeight={600}
                    fill="var(--ws-color-indigo)"
                  >
                    {a.toFixed(1)}
                  </text>
                )}
              </g>
            );
          })}

          <text
            x={(ALPHA_X0 + ALPHA_W - ALPHA_X1) / 2}
            y={ALPHA_H - 8}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            {activePt
              ? `${activePt.name}：α=${(model.alphas[activePt.id] ?? 0).toFixed(3)} · 贡献 α·y=${((model.alphas[activePt.id] ?? 0) * activePt.label).toFixed(3)}`
              : `w = Σ α_i·y_i·x_i（前 ${model.svCount} 根柱撑起全局，右侧 ${n - model.svCount} 个内部点 α=0 贴地为零）`}
          </text>
        </svg>
      </div>
    </div>
  );
};

interface HingeLossCurveSvgProps {
  points: SvmPoint[];
  model: SvmModelResult;
  hoveredPointId: string | null;
  onHoverPoint: (id: string | null) => void;
}

export const HingeLossCurveSvg: React.FC<HingeLossCurveSvgProps> = ({
  points,
  model,
  hoveredPointId,
  onHoverPoint,
}) => {
  const trainPts = useMemo(() => points.filter((p) => p.split === "train"), [points]);
  const xZero = mapHingeX(0);
  const xOne = mapHingeX(1);
  const xMinPx = mapHingeX(HINGE_X_MIN);
  const xMaxPx = mapHingeX(HINGE_X_MAX);
  const yTop = HINGE_Y0;
  const yBot = HINGE_H - HINGE_Y1;

  const curveD = `M${mapHingeX(-1.5).toFixed(1)},${mapHingeY(2.5).toFixed(1)} L${xOne.toFixed(1)},${mapHingeY(0).toFixed(1)} L${xMaxPx.toFixed(1)},${mapHingeY(0).toFixed(1)}`;
  const hoveredPt = hoveredPointId
    ? trainPts.find((p) => p.id === hoveredPointId) ?? null
    : null;
  const hoveredDiag = hoveredPt ? model.pointDiagnostics[hoveredPt.id] : undefined;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex flex-wrap items-center gap-1 font-semibold text-[var(--ws-color-text)]">
          合页损失曲线 Hinge Loss：
          <MathFormula tex={String.raw`\max\bigl(0,\, 1 - y_i f(x_i)\bigr)`} />
        </span>
        <span className="inline-flex items-center gap-1 font-mono text-[var(--ws-color-error)] tabular-nums">
          <MathFormula tex={String.raw`\sum\xi_i`} /> = {model.objective.sumSlack.toFixed(2)} · 违例{" "}
          {model.objective.slackCount} 点
        </span>
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${HINGE_W} ${HINGE_H}`}
          className="block w-full select-none"
          role="img"
          aria-label="合页损失三分区与样本分布图"
        >
          {/* 三大分区底色 */}
          <rect
            x={xMinPx}
            y={yTop}
            width={Math.max(0, xZero - xMinPx)}
            height={yBot - yTop}
            fill="var(--ws-color-error)"
            fillOpacity={0.09}
          />
          <rect
            x={xZero}
            y={yTop}
            width={Math.max(0, xOne - xZero)}
            height={yBot - yTop}
            fill="var(--ws-color-warning)"
            fillOpacity={0.1}
          />
          <rect
            x={xOne}
            y={yTop}
            width={Math.max(0, xMaxPx - xOne)}
            height={yBot - yTop}
            fill="var(--ws-color-success)"
            fillOpacity={0.09}
          />

          {/* 分区名称 */}
          <text
            x={(xMinPx + xZero) / 2}
            y={yTop + 16}
            textAnchor="middle"
            fontSize={12}
            fontWeight={600}
            fill="var(--ws-color-error)"
          >
            错分区 (&lt;0)
          </text>
          <text
            x={(xZero + xOne) / 2}
            y={yTop + 16}
            textAnchor="middle"
            fontSize={12}
            fontWeight={600}
            fill="var(--ws-color-warning)"
          >
            走廊违例 [0,1)
          </text>
          <text
            x={(xOne + xMaxPx) / 2}
            y={yTop + 16}
            textAnchor="middle"
            fontSize={12}
            fontWeight={600}
            fill="var(--ws-color-success)"
          >
            安全达标区 (≥1)
          </text>

          {/* 坐标网格 */}
          {[0, 1, 2].map((lv) => (
            <g key={`hy-${lv}`}>
              <line
                x1={HINGE_X0}
                y1={mapHingeY(lv)}
                x2={HINGE_W - HINGE_X1}
                y2={mapHingeY(lv)}
                stroke="var(--ws-color-border-secondary)"
                strokeWidth={lv === 0 ? 1.4 : 1}
              />
              <text
                x={HINGE_X0 - 7}
                y={mapHingeY(lv) + 4}
                textAnchor="end"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
              >
                {lv.toFixed(1)}
              </text>
            </g>
          ))}
          {[-1, 0, 1, 2].map((mv) => (
            <g key={`hx-${mv}`}>
              <line
                x1={mapHingeX(mv)}
                y1={yTop}
                x2={mapHingeX(mv)}
                y2={yBot}
                stroke={mv === 0 || mv === 1 ? "var(--ws-color-border-strong)" : "var(--ws-color-border-secondary)"}
                strokeWidth={mv === 0 || mv === 1 ? 1.3 : 1}
                strokeDasharray={mv === 0 || mv === 1 ? "4 3" : undefined}
              />
              <text
                x={mapHingeX(mv)}
                y={yBot + 17}
                textAnchor="middle"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
              >
                {mv}
              </text>
            </g>
          ))}

          {/* 合页损失折线 */}
          <path
            d={curveD}
            fill="none"
            stroke="var(--ws-color-indigo)"
            strokeWidth={2.8}
          />

          {/* 样本在合页折线上的落点 */}
          {trainPts.map((pt) => {
            const diag = model.pointDiagnostics[pt.id];
            if (!diag) return null;
            const cx = mapHingeX(diag.functionalMargin);
            const cy = mapHingeY(diag.hingeLoss);
            const isHi = hoveredPointId === pt.id;
            const fill = pt.label === 1 ? "var(--ws-color-success)" : "var(--ws-color-error)";
            return (
              <circle
                key={`hl-${pt.id}`}
                cx={cx}
                cy={cy}
                r={isHi ? 7.2 : diag.slack > 0.02 ? 5.2 : 4}
                fill={fill}
                fillOpacity={isHi ? 1 : 0.85}
                stroke={isHi ? "var(--ws-color-indigo)" : "var(--ws-color-surface)"}
                strokeWidth={isHi ? 2.4 : 1.3}
                className="cursor-pointer"
                onMouseEnter={() => onHoverPoint(pt.id)}
                onMouseLeave={() => onHoverPoint(null)}
              />
            );
          })}

          <text
            x={(HINGE_X0 + HINGE_W - HINGE_X1) / 2}
            y={HINGE_H - 6}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-secondary)"
          >
            {hoveredPt && hoveredDiag
              ? `${hoveredPt.name}：y·f(x)=${hoveredDiag.functionalMargin.toFixed(2)} · 损失 ξ=${hoveredDiag.hingeLoss.toFixed(2)}`
              : "横轴 y·f(x)（越往右越安全；悬停散点联动高亮上方空间位置）"}
          </text>
        </svg>
      </div>
    </div>
  );
};

interface RbfParamGridMatrixProps {
  cells: RbfGridCell[];
  cValues: readonly number[];
  gammaValues: readonly number[];
  activeC: number;
  activeGamma: number;
  onSelectCell: (C: number, gamma: number) => void;
}

export const RbfParamGridMatrix: React.FC<RbfParamGridMatrixProps> = ({
  cells,
  cValues,
  gammaValues,
  activeC,
  activeGamma,
  onSelectCell,
}) => {
  const regimeLabel = (r: RbfGridCell["regime"]) =>
    r === "underfit" ? "欠拟合" : r === "golden" ? "黄金泛化" : "孤岛过拟合";

  const regimeTone = (r: RbfGridCell["regime"], active: boolean) => {
    if (r === "underfit") {
      return active
        ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] ring-2 ring-[var(--ws-color-primary)]"
        : "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)]";
    }
    if (r === "golden") {
      return active
        ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] ring-2 ring-[var(--ws-color-primary)]"
        : "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)]";
    }
    return active
      ? "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] ring-2 ring-[var(--ws-color-primary)]"
      : "border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)]";
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex flex-wrap items-center gap-1 font-semibold text-[var(--ws-color-text)]">
          <span className="sr-only">4×4 超参数 (C, γ) 网格热力图（点击任意格一键切换参数）</span>
          <span aria-hidden="true" className="inline-flex flex-wrap items-center gap-1">
            4×4 超参数 <MathFormula tex={String.raw`(C, \gamma)`} /> 网格热力图（点格即切换）
          </span>
        </span>
        <div className="flex items-center gap-2 text-xs text-[var(--ws-color-text-secondary)]">
          <span className="rounded bg-[var(--ws-color-error-soft)] px-1.5 py-0.5 text-[var(--ws-color-error)]">
            欠拟合
          </span>
          <span className="rounded bg-[var(--ws-color-success-soft)] px-1.5 py-0.5 text-[var(--ws-color-success)]">
            黄金区
          </span>
          <span className="rounded bg-[var(--ws-color-warning-soft)] px-1.5 py-0.5 text-[var(--ws-color-warning)]">
            孤岛过拟合
          </span>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3">
        <div className="grid grid-cols-5 gap-1.5 text-center text-xs">
          <div className="flex items-center justify-center font-mono font-semibold text-[var(--ws-color-text-tertiary)]">
            <MathFormula tex={String.raw`C \setminus \gamma`} />
          </div>
          {gammaValues.map((g) => (
            <div
              key={`gh-${g}`}
              className="rounded bg-[var(--ws-color-surface-2)] py-1 font-mono font-semibold text-[var(--ws-color-text-secondary)]"
            >
              <MathFormula tex={String.raw`\gamma`} />={g}
            </div>
          ))}

          {cValues.map((cVal) => (
            <React.Fragment key={`row-${cVal}`}>
              <div className="flex items-center justify-center rounded bg-[var(--ws-color-surface-2)] font-mono font-semibold text-[var(--ws-color-text-secondary)]">
                <MathFormula tex="C" />={cVal}
              </div>
              {gammaValues.map((gVal) => {
                const cell = cells.find(
                  (c) => Math.abs(c.C - cVal) < 1e-6 && Math.abs(c.gamma - gVal) < 1e-6,
                );
                if (!cell) return <div key={`empty-${cVal}-${gVal}`} />;
                const isActive =
                  Math.abs(activeC - cVal) < 0.01 && Math.abs(activeGamma - gVal) < 0.05;
                return (
                  <button
                    key={`cell-${cVal}-${gVal}`}
                    type="button"
                    aria-label={`网格 C=${cVal} γ=${gVal}`}
                    onClick={() => onSelectCell(cVal, gVal)}
                    className={`rounded-md border p-2 text-left transition-all ${regimeTone(cell.regime, isActive)}`}
                  >
                    <div className="flex items-center justify-between font-mono font-bold tabular-nums text-[var(--ws-color-text)]">
                      <span>{cell.testAcc}%</span>
                      <span className="text-xs font-normal text-[var(--ws-color-text-secondary)]">
                        SV {cell.svCount}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs font-medium text-[var(--ws-color-text-secondary)]">
                      {regimeLabel(cell.regime)}
                    </div>
                  </button>
                );
              })}
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  );
};
