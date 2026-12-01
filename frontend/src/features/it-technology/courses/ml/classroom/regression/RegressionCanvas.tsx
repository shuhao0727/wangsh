import React, { useMemo, useState } from "react";
import type { CanteenPoint, GdStep } from "./regressionEngine";

interface CanteenScatterCanvasProps {
  points: CanteenPoint[];
  predict: (people: number) => number;
  comparePredict?: (people: number) => number;
  compareLabel?: string;
  mainLabel?: string;
  showResiduals?: boolean;
  /** 可视化真实「误差正方形」：边长 = 残差像素长度，直观展示 MSE 为什么叫均方误差！ */
  showErrorSquares?: boolean;
  showTestPoints?: boolean;
  interactive?: boolean;
  onAddPoint?: (people: number, waitMin: number) => void;
  onRemovePoint?: (id: string) => void;
}

const W = 560;
const H = 310;
const PAD = { left: 48, right: 20, top: 20, bottom: 42 };
const MAX_X = 62;
const MAX_Y = 21;

function sx(people: number): number {
  return PAD.left + (Math.max(0, Math.min(MAX_X, people)) / MAX_X) * (W - PAD.left - PAD.right);
}

function sy(waitMin: number): number {
  const clamped = Math.max(0, Math.min(MAX_Y, waitMin));
  return H - PAD.bottom - (clamped / MAX_Y) * (H - PAD.top - PAD.bottom);
}

export const CanteenScatterCanvas: React.FC<CanteenScatterCanvasProps> = ({
  points,
  predict,
  comparePredict,
  compareLabel,
  mainLabel = "当前预测线",
  showResiduals = true,
  showErrorSquares = false,
  showTestPoints = false,
  interactive = false,
  onAddPoint,
  onRemovePoint,
}) => {
  const [hovered, setHovered] = useState<CanteenPoint | null>(null);

  const colors = {
    primary: "var(--ws-color-primary)",
    indigo: "var(--ws-color-indigo)",
    error: "var(--ws-color-error)",
    warning: "var(--ws-color-warning)",
    grid: "var(--ws-color-border-secondary)",
    axis: "var(--ws-color-text-tertiary)",
    surface: "var(--ws-color-surface)",
  };

  const buildPath = (fn: (x: number) => number): string => {
    const segs: string[] = [];
    for (let i = 0; i <= 70; i += 1) {
      const x = 2 + (i / 70) * 58;
      const y = fn(x);
      if (!Number.isFinite(y)) continue;
      const clampedY = Math.max(-1, Math.min(MAX_Y + 1, y));
      segs.push(`${segs.length === 0 ? "M" : "L"}${sx(x).toFixed(1)},${sy(clampedY).toFixed(1)}`);
    }
    return segs.join(" ");
  };

  const mainPath = useMemo(() => buildPath(predict), [predict]);
  const comparePath = useMemo(
    () => (comparePredict ? buildPath(comparePredict) : ""),
    [comparePredict],
  );

  const visiblePoints = showTestPoints
    ? points
    : points.filter((p) => p.split === "train");

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!interactive || !onAddPoint) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const py = ((e.clientY - rect.top) / rect.height) * H;
    if (px < PAD.left || px > W - PAD.right || py < PAD.top || py > H - PAD.bottom) return;
    const people = Math.round(((px - PAD.left) / (W - PAD.left - PAD.right)) * MAX_X);
    const waitMin = Number(
      (((H - PAD.bottom - py) / (H - PAD.top - PAD.bottom)) * MAX_Y).toFixed(1),
    );
    onAddPoint(Math.max(4, Math.min(58, people)), Math.max(1, Math.min(20, waitMin)));
  };

  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className={interactive ? "block w-full cursor-crosshair select-none" : "block w-full select-none"}
          onClick={handleSvgClick}
          role="img"
          aria-label="食堂排队人数与等待时长散点与回归拟合图"
        >
          {/* 网格线 */}
          {[0, 5, 10, 15, 20].map((yVal) => (
            <g key={yVal}>
              <line
                x1={PAD.left}
                y1={sy(yVal)}
                x2={W - PAD.right}
                y2={sy(yVal)}
                stroke={colors.grid}
                strokeWidth={1}
              />
              <text
                x={PAD.left - 8}
                y={sy(yVal) + 4}
                textAnchor="end"
                fontSize={12}
                fill={colors.axis}
              >
                {yVal}
              </text>
            </g>
          ))}
          {[10, 20, 30, 40, 50, 60].map((xVal) => (
            <g key={xVal}>
              <line
                x1={sx(xVal)}
                y1={PAD.top}
                x2={sx(xVal)}
                y2={H - PAD.bottom}
                stroke={colors.grid}
                strokeWidth={1}
              />
              <text
                x={sx(xVal)}
                y={H - PAD.bottom + 18}
                textAnchor="middle"
                fontSize={12}
                fill={colors.axis}
              >
                {xVal}人
              </text>
            </g>
          ))}

          {/* 坐标轴标题 */}
          <text
            x={(PAD.left + W - PAD.right) / 2}
            y={H - 6}
            textAnchor="middle"
            fontSize={12}
            fill={colors.axis}
          >
            食堂排队人数（人）
          </text>
          <text
            x={14}
            y={(PAD.top + H - PAD.bottom) / 2}
            textAnchor="middle"
            fontSize={12}
            fill={colors.axis}
            transform={`rotate(-90 14 ${(PAD.top + H - PAD.bottom) / 2})`}
          >
            等待时间（分钟）
          </text>

          {/* 可选：真实误差正方形（面积直观展示平方误差！） */}
          {showErrorSquares &&
            visiblePoints
              .filter((pt) => pt.split === "train")
              .map((pt) => {
                const pred = predict(pt.people);
                if (!Number.isFinite(pred)) return null;
                const y1 = sy(pt.waitMin);
                const y2 = sy(Math.max(0, Math.min(MAX_Y, pred)));
                const side = Math.min(130, Math.abs(y1 - y2));
                if (side < 2) return null;
                const topY = Math.min(y1, y2);
                const px = sx(pt.people);
                const rectX = px + side > W - PAD.right ? px - side : px;
                return (
                  <rect
                    key={`sq-${pt.id}`}
                    x={rectX}
                    y={topY}
                    width={side}
                    height={side}
                    fill={pt.note ? colors.error : colors.warning}
                    fillOpacity={pt.note ? 0.22 : 0.14}
                    stroke={pt.note ? colors.error : colors.warning}
                    strokeWidth={1}
                    strokeOpacity={0.55}
                  />
                );
              })}

          {/* 残差竖线 */}
          {showResiduals &&
            visiblePoints.map((pt) => {
              const pred = predict(pt.people);
              if (!Number.isFinite(pred)) return null;
              const clampedPred = Math.max(0, Math.min(MAX_Y, pred));
              return (
                <line
                  key={`res-${pt.id}`}
                  x1={sx(pt.people)}
                  y1={sy(pt.waitMin)}
                  x2={sx(pt.people)}
                  y2={sy(clampedPred)}
                  stroke={pt.split === "test" ? colors.indigo : colors.error}
                  strokeWidth={1.6}
                  strokeDasharray="3 3"
                  opacity={0.78}
                />
              );
            })}

          {/* 对照曲线 */}
          {comparePath && (
            <path
              d={comparePath}
              fill="none"
              stroke={colors.warning}
              strokeWidth={2}
              strokeDasharray="6 4"
            />
          )}

          {/* 主拟合曲线 */}
          {mainPath && (
            <path
              d={mainPath}
              fill="none"
              stroke={colors.primary}
              strokeWidth={2.6}
              strokeLinecap="round"
            />
          )}

          {/* 数据点 */}
          {visiblePoints.map((pt) => {
            const cx = sx(pt.people);
            const cy = sy(pt.waitMin);
            const isTest = pt.split === "test";
            const isOutlier = Boolean(pt.note);
            return (
              <g
                key={pt.id}
                onMouseEnter={() => setHovered(pt)}
                onMouseLeave={() => setHovered(null)}
                onClick={(ev) => {
                  if (interactive && onRemovePoint && !isTest) {
                    ev.stopPropagation();
                    onRemovePoint(pt.id);
                  }
                }}
                className={interactive && !isTest ? "cursor-pointer" : undefined}
              >
                {isTest ? (
                  <polygon
                    points={`${cx},${cy - 6} ${cx + 6},${cy} ${cx},${cy + 6} ${cx - 6},${cy}`}
                    fill={colors.indigo}
                    stroke={colors.surface}
                    strokeWidth={1.5}
                  />
                ) : (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isOutlier ? 7 : 5.5}
                    fill={isOutlier ? colors.error : colors.primary}
                    stroke={colors.surface}
                    strokeWidth={1.8}
                  />
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* 图例与悬停提示 */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ws-color-text-secondary)]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--ws-color-primary)]" />
            训练点
          </span>
          {showTestPoints && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rotate-45 bg-[var(--ws-color-indigo)]" />
              未见测试点
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-[var(--ws-color-primary)]" />
            {mainLabel}
          </span>
          {compareLabel && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 border-t-2 border-dashed border-[var(--ws-color-warning)]" />
              {compareLabel}
            </span>
          )}
        </div>
        <span className="font-mono tabular-nums text-[var(--ws-color-text-tertiary)]">
          {hovered
            ? `${hovered.people}人 · 实测 ${hovered.waitMin}分 · 预测 ${predict(hovered.people).toFixed(1)}分${hovered.note ? `（${hovered.note}）` : ""}`
            : interactive
              ? "点击空白新增采样点 · 点击圆点可移除"
              : "悬停数据点查看单点误差"}
        </span>
      </div>
    </div>
  );
};

interface LossLandscapeSvgProps {
  curve: { w: number; mse: number }[];
  steps: GdStep[];
  highlightStep?: number;
  showTangent?: boolean;
}

export const LossLandscapeSvg: React.FC<LossLandscapeSvgProps> = ({
  curve,
  steps,
  highlightStep,
  showTangent = false,
}) => {
  const colors = {
    primary: "var(--ws-color-primary)",
    error: "var(--ws-color-error)",
    warning: "var(--ws-color-warning)",
    grid: "var(--ws-color-border-secondary)",
    axis: "var(--ws-color-text-tertiary)",
    surface: "var(--ws-color-surface)",
  };

  const wMin = -0.05;
  const wMax = 0.55;
  const maxMse = Math.max(25, ...curve.map((c) => c.mse));
  const lw = 480;
  const lh = 220;
  const pad = { l: 44, r: 18, t: 18, b: 36 };

  const xOf = (w: number) =>
    pad.l + Math.max(0, Math.min(1, (w - wMin) / (wMax - wMin))) * (lw - pad.l - pad.r);
  const yOf = (m: number) =>
    lh - pad.b - Math.max(0, Math.min(1, m / maxMse)) * (lh - pad.t - pad.b);

  const bowlPath = curve
    .map((c, idx) => `${idx === 0 ? "M" : "L"}${xOf(c.w).toFixed(1)},${yOf(c.mse).toFixed(1)}`)
    .join(" ");

  const limit =
    highlightStep !== undefined
      ? Math.min(steps.length, highlightStep + 1)
      : Math.min(steps.length, 30);
  const visibleSteps = steps.slice(0, Math.max(1, limit));
  const active = visibleSteps[visibleSteps.length - 1];

  // 在当前小球位置画出切线斜率指示线
  let tangentCoords: { x1: number; y1: number; x2: number; y2: number } | null = null;
  if (showTangent && active && !active.exploded) {
    const dw = 0.08;
    const slopePhys = active.gradW * 60;
    let w1 = Math.max(wMin, active.w - dw);
    let w2 = Math.min(wMax, active.w + dw);
    let y1 = active.mse + slopePhys * (w1 - active.w);
    let y2 = active.mse + slopePhys * (w2 - active.w);
    if (y1 > maxMse && Math.abs(slopePhys) > 1e-9) {
      w1 = active.w + (maxMse - active.mse) / slopePhys;
      y1 = maxMse;
    } else if (y1 < 0 && Math.abs(slopePhys) > 1e-9) {
      w1 = active.w - active.mse / slopePhys;
      y1 = 0;
    }
    if (y2 > maxMse && Math.abs(slopePhys) > 1e-9) {
      w2 = active.w + (maxMse - active.mse) / slopePhys;
      y2 = maxMse;
    } else if (y2 < 0 && Math.abs(slopePhys) > 1e-9) {
      w2 = active.w - active.mse / slopePhys;
      y2 = 0;
    }
    tangentCoords = { x1: xOf(w1), y1: yOf(y1), x2: xOf(w2), y2: yOf(y2) };
  }

  return (
    <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
      <svg
        viewBox={`0 0 ${lw} ${lh}`}
        className="block w-full select-none"
        role="img"
        aria-label="梯度下降损失函数 U 型碗与迭代轨迹图"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const val = Math.round(maxMse * ratio);
          return (
            <g key={ratio}>
              <line x1={pad.l} y1={yOf(val)} x2={lw - pad.r} y2={yOf(val)} stroke={colors.grid} />
              <text x={pad.l - 6} y={yOf(val) + 4} textAnchor="end" fontSize={12} fill={colors.axis}>
                {val}
              </text>
            </g>
          );
        })}

        <path d={bowlPath} fill="none" stroke={colors.primary} strokeWidth={2.2} opacity={0.85} />

        {visibleSteps.length > 1 && (
          <path
            d={visibleSteps
              .map((s, idx) => `${idx === 0 ? "M" : "L"}${xOf(s.w).toFixed(1)},${yOf(s.mse).toFixed(1)}`)
              .join(" ")}
            fill="none"
            stroke={active?.exploded ? colors.error : colors.warning}
            strokeWidth={1.8}
            strokeDasharray="4 3"
          />
        )}

        {tangentCoords && (
          <line
            x1={tangentCoords.x1}
            y1={tangentCoords.y1}
            x2={tangentCoords.x2}
            y2={tangentCoords.y2}
            stroke={colors.error}
            strokeWidth={2}
            strokeLinecap="round"
          />
        )}

        {visibleSteps.map((s) => (
          <circle
            key={s.step}
            cx={xOf(s.w)}
            cy={yOf(s.mse)}
            r={s === active ? 6.5 : 3.2}
            fill={s.exploded ? colors.error : s === active ? colors.primary : colors.warning}
            stroke={colors.surface}
            strokeWidth={1.5}
          />
        ))}

        <text x={(pad.l + lw - pad.r) / 2} y={lh - 8} textAnchor="middle" fontSize={12} fill={colors.axis}>
          斜率参数 w（每增加 1 人多等几分钟）
        </text>
      </svg>
    </div>
  );
};

interface MultiLrRaceSvgProps {
  curve: { w: number; mse: number }[];
  tracks: { label: string; color: string; steps: GdStep[] }[];
  frame: number;
}

/** 三辆不同学习率小车同屏竞速：龟速慢爬 vs 丝滑冲线 vs 弹射炸飞 */
export const MultiLrRaceSvg: React.FC<MultiLrRaceSvgProps> = ({ curve, tracks, frame }) => {
  const wMin = -0.05;
  const wMax = 0.55;
  const maxMse = Math.max(25, ...curve.map((c) => c.mse));
  const lw = 520;
  const lh = 225;
  const pad = { l: 44, r: 18, t: 18, b: 36 };

  const xOf = (w: number) =>
    pad.l + Math.max(0, Math.min(1, (w - wMin) / (wMax - wMin))) * (lw - pad.l - pad.r);
  const yOf = (m: number) =>
    lh - pad.b - Math.max(0, Math.min(1, m / maxMse)) * (lh - pad.t - pad.b);

  const bowlPath = curve
    .map((c, idx) => `${idx === 0 ? "M" : "L"}${xOf(c.w).toFixed(1)},${yOf(c.mse).toFixed(1)}`)
    .join(" ");

  return (
    <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
      <svg
        viewBox={`0 0 ${lw} ${lh}`}
        className="block w-full select-none"
        role="img"
        aria-label="三种学习率同屏竞速轨迹图"
      >
        {[0, 0.5, 1].map((ratio) => {
          const val = Math.round(maxMse * ratio);
          return (
            <g key={ratio}>
              <line
                x1={pad.l}
                y1={yOf(val)}
                x2={lw - pad.r}
                y2={yOf(val)}
                stroke="var(--ws-color-border-secondary)"
              />
              <text
                x={pad.l - 6}
                y={yOf(val) + 4}
                textAnchor="end"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
              >
                {val}
              </text>
            </g>
          );
        })}

        <path d={bowlPath} fill="none" stroke="var(--ws-color-border-strong)" strokeWidth={2} />

        {tracks.map((tr) => {
          const vis = tr.steps.slice(0, Math.min(tr.steps.length, frame + 1));
          const head = vis[vis.length - 1];
          if (!head) return null;
          return (
            <g key={tr.label}>
              {vis.length > 1 && (
                <path
                  d={vis
                    .map((s, i) => `${i === 0 ? "M" : "L"}${xOf(s.w).toFixed(1)},${yOf(s.mse).toFixed(1)}`)
                    .join(" ")}
                  fill="none"
                  stroke={tr.color}
                  strokeWidth={2}
                  strokeDasharray="4 3"
                  opacity={0.75}
                />
              )}
              <circle
                cx={xOf(head.w)}
                cy={yOf(head.mse)}
                r={7}
                fill={tr.color}
                stroke="var(--ws-color-surface)"
                strokeWidth={2}
              />
            </g>
          );
        })}

        <text
          x={(pad.l + lw - pad.r) / 2}
          y={lh - 8}
          textAnchor="middle"
          fontSize={12}
          fill="var(--ws-color-text-tertiary)"
        >
          第 {frame} 步三车实时位置（越接近碗底 MSE 越小）
        </text>
      </svg>
    </div>
  );
};
