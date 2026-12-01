import React, { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import {
  binaryCrossEntropy,
  type ConfusionCell,
  type ConfusionEvalResult,
  type ScreeningPerson,
  type ThresholdSweepPoint,
} from "./logisticEngine";

const SVG_W = 580;
const SVG_H = 310;
const PAD_X0 = 56;
const PAD_X1 = 22;
const PAD_Y0 = 22;
const PAD_Y1 = 44;

const SEESAW_W = 560;
const SEESAW_H = 280;
const SEESAW_X0 = 52;
const SEESAW_X1 = 22;
const SEESAW_Y0 = 20;
const SEESAW_Y1 = 42;

function mapRiskToSvgX(xVal: number, maxRiskX: number): number {
  return (
    PAD_X0 +
    (Math.max(0, Math.min(maxRiskX, xVal)) / maxRiskX) * (SVG_W - PAD_X0 - PAD_X1)
  );
}

function mapProbToSvgY(probVal: number, yMin: number, yMax: number): number {
  const clamped = Math.max(yMin, Math.min(yMax, probVal));
  return (
    SVG_H -
    PAD_Y1 -
    ((clamped - yMin) / (yMax - yMin)) * (SVG_H - PAD_Y0 - PAD_Y1)
  );
}

function mapSeesawX(v: number): number {
  return SEESAW_X0 + Math.max(0, Math.min(1, v)) * (SEESAW_W - SEESAW_X0 - SEESAW_X1);
}

function mapSeesawY(pct: number): number {
  return (
    SEESAW_H -
    SEESAW_Y1 -
    (Math.max(0, Math.min(100, pct)) / 100) * (SEESAW_H - SEESAW_Y0 - SEESAW_Y1)
  );
}

function buildPrfSvgPath(
  sweep: ThresholdSweepPoint[],
  pick: (p: ThresholdSweepPoint) => number,
): string {
  return sweep
    .map(
      (pt, idx) =>
        `${idx === 0 ? "M" : "L"}${mapSeesawX(pt.threshold).toFixed(1)},${mapSeesawY(pick(pt)).toFixed(1)}`,
    )
    .join(" ");
}

interface SigmoidThresholdSvgProps {
  points: ScreeningPerson[];
  predictProb: (riskIndex: number) => number;
  threshold: number;
  linearPredict?: (riskIndex: number) => number;
  maxRiskX?: number;
  interactive?: boolean;
  addActual?: 0 | 1;
  onAddPerson?: (riskIndex: number, actual: 0 | 1) => void;
  onRemovePerson?: (id: string) => void;
  title?: string;
}

const CELL_LABEL: Record<ConfusionCell, string> = {
  TP: "精准揪出 (TP)",
  FN: "危险漏诊 (FN)",
  FP: "虚惊复查 (FP)",
  TN: "安心放行 (TN)",
};

function findThresholdBoundaryX(
  predictProb: (riskIndex: number) => number,
  threshold: number,
  maxRiskX: number,
): number | null {
  if (threshold > 1) return maxRiskX;
  if (threshold <= 0) return 0;
  const p0 = predictProb(0);
  const pMax = predictProb(maxRiskX);
  if (p0 >= threshold && pMax >= threshold) return 0;
  if (p0 < threshold && pMax < threshold) return maxRiskX;
  let lo = 0;
  let hi = maxRiskX;
  const increasing = pMax >= p0;
  for (let i = 0; i < 28; i += 1) {
    const mid = (lo + hi) / 2;
    const pm = predictProb(mid);
    if (increasing ? pm >= threshold : pm < threshold) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return (lo + hi) / 2;
}

export const SigmoidThresholdSvg: React.FC<SigmoidThresholdSvgProps> = ({
  points,
  predictProb,
  threshold,
  linearPredict,
  maxRiskX = 100,
  interactive = false,
  addActual = 1,
  onAddPerson,
  onRemovePerson,
  title = "逻辑回归 S 型概率曲线与预警阈值线",
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const showLinear = Boolean(linearPredict);
  const yMin = showLinear ? -0.22 : 0;
  const yMax = showLinear ? 1.22 : 1;

  const sx = (xVal: number) => mapRiskToSvgX(xVal, maxRiskX);
  const sy = (probVal: number) => mapProbToSvgY(probVal, yMin, yMax);

  const sigmoidPath = useMemo(() => {
    const segs: string[] = [];
    for (let i = 0; i <= 80; i += 1) {
      const xv = (i / 80) * maxRiskX;
      const yv = predictProb(xv);
      if (!Number.isFinite(yv)) continue;
      segs.push(
        `${segs.length === 0 ? "M" : "L"}${mapRiskToSvgX(xv, maxRiskX).toFixed(1)},${mapProbToSvgY(yv, yMin, yMax).toFixed(1)}`,
      );
    }
    return segs.join(" ");
  }, [predictProb, maxRiskX, yMin, yMax]);

  const linearPath = useMemo(() => {
    if (!linearPredict) return "";
    const segs: string[] = [];
    for (let i = 0; i <= 50; i += 1) {
      const xv = (i / 50) * maxRiskX;
      const yv = linearPredict(xv);
      if (!Number.isFinite(yv)) continue;
      segs.push(
        `${segs.length === 0 ? "M" : "L"}${mapRiskToSvgX(xv, maxRiskX).toFixed(1)},${mapProbToSvgY(yv, yMin, yMax).toFixed(1)}`,
      );
    }
    return segs.join(" ");
  }, [linearPredict, maxRiskX, yMin, yMax]);

  const boundaryX = useMemo(
    () => findThresholdBoundaryX(predictProb, threshold, maxRiskX),
    [predictProb, threshold, maxRiskX],
  );

  const plotted = useMemo(
    () =>
      points.map((pt, idx) => {
        const prob = predictProb(pt.riskIndex);
        const pred: 0 | 1 = prob >= threshold ? 1 : 0;
        let cell: ConfusionCell;
        if (pt.actual === 1 && pred === 1) cell = "TP";
        else if (pt.actual === 0 && pred === 1) cell = "FP";
        else if (pt.actual === 1 && pred === 0) cell = "FN";
        else cell = "TN";

        // 确定性微错开，避免 100 名样本挤在一条水平线上无法鼠标查看
        const jitter = ((idx * 17) % 9 - 4) * 0.015;
        const displayY = pt.actual === 1 ? 0.93 + jitter : 0.07 + jitter;
        return { pt, prob, pred, cell, displayY };
      }),
    [points, predictProb, threshold],
  );

  const hoveredItem = useMemo(
    () => (hoveredId ? plotted.find((item) => item.pt.id === hoveredId) ?? null : null),
    [hoveredId, plotted],
  );

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!interactive || !onAddPerson) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * SVG_W;
    const py = ((e.clientY - rect.top) / rect.height) * SVG_H;
    if (px < PAD_X0 || px > SVG_W - PAD_X1 || py < PAD_Y0 || py > SVG_H - PAD_Y1) return;
    const risk = Math.round(((px - PAD_X0) / (SVG_W - PAD_X0 - PAD_X1)) * maxRiskX);
    onAddPerson(Math.max(5, Math.min(98, risk)), addActual);
  };

  const xTicks =
    maxRiskX > 105 ? [0, 25, 50, 75, 100, 125] : [0, 20, 40, 60, 80, 100];
  const yTicks = showLinear ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.25, 0.5, 0.75, 1];
  const clampedTau = Math.max(0, Math.min(1, threshold));

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">{title}</span>
        {boundaryX !== null && (
          <span className="font-mono tabular-nums text-[var(--ws-color-primary)]">
            {threshold > 1
              ? "全猜健康模式（无任何预警）"
              : `分界线 ≈ ${boundaryX.toFixed(1)} 分 (τ=${threshold.toFixed(2)})`}
          </span>
        )}
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className={
            interactive
              ? "block w-full cursor-crosshair select-none"
              : "block w-full select-none"
          }
          onClick={handleSvgClick}
          role="img"
          aria-label="逻辑回归 Sigmoid 概率曲线与样本混淆分布图"
        >
          {/* 线性回归越界警告底带（仅叠加线性回归时显示） */}
          {showLinear && (
            <>
              <rect
                x={PAD_X0}
                y={PAD_Y0}
                width={SVG_W - PAD_X0 - PAD_X1}
                height={Math.max(0, sy(1) - PAD_Y0)}
                fill="var(--ws-color-error)"
                fillOpacity={0.07}
              />
              <rect
                x={PAD_X0}
                y={sy(0)}
                width={SVG_W - PAD_X0 - PAD_X1}
                height={Math.max(0, SVG_H - PAD_Y1 - sy(0))}
                fill="var(--ws-color-error)"
                fillOpacity={0.07}
              />
              <text
                x={PAD_X0 + 8}
                y={PAD_Y0 + 14}
                fontSize={12}
                fill="var(--ws-color-error)"
              >
                越界区（概率 &gt; 100% 无意义）
              </text>
              <text
                x={SVG_W - PAD_X1 - 6}
                y={SVG_H - PAD_Y1 - 6}
                textAnchor="end"
                fontSize={12}
                fill="var(--ws-color-error)"
              >
                越界区（概率 &lt; 0% 无意义）
              </text>
            </>
          )}

          {/* 放行健康区 vs 复查预警区底色 */}
          {boundaryX !== null && (
            <>
              <rect
                x={PAD_X0}
                y={sy(1)}
                width={Math.max(0, sx(boundaryX) - PAD_X0)}
                height={Math.max(0, sy(0) - sy(1))}
                fill="var(--ws-color-primary)"
                fillOpacity={0.04}
              />
              <rect
                x={sx(boundaryX)}
                y={sy(1)}
                width={Math.max(0, SVG_W - PAD_X1 - sx(boundaryX))}
                height={Math.max(0, sy(0) - sy(1))}
                fill="var(--ws-color-error)"
                fillOpacity={0.05}
              />
            </>
          )}

          {/* 网格与刻度 */}
          {yTicks.map((yv) => (
            <g key={`y-${yv}`}>
              <line
                x1={PAD_X0}
                y1={sy(yv)}
                x2={SVG_W - PAD_X1}
                y2={sy(yv)}
                stroke="var(--ws-color-border-secondary)"
                strokeWidth={1}
              />
              <text
                x={PAD_X0 - 8}
                y={sy(yv) + 4}
                textAnchor="end"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
              >
                {Math.round(yv * 100)}%
              </text>
            </g>
          ))}
          {xTicks.map((xv) => (
            <g key={`x-${xv}`}>
              <line
                x1={sx(xv)}
                y1={PAD_Y0}
                x2={sx(xv)}
                y2={SVG_H - PAD_Y1}
                stroke="var(--ws-color-border-secondary)"
                strokeWidth={1}
              />
              <text
                x={sx(xv)}
                y={SVG_H - PAD_Y1 + 17}
                textAnchor="middle"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
              >
                {xv}
              </text>
            </g>
          ))}

          {/* 坐标轴标题 */}
          <text
            x={(PAD_X0 + SVG_W - PAD_X1) / 2}
            y={SVG_H - 6}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            综合异常指数（0 ~ {maxRiskX}）
          </text>
          <text
            x={14}
            y={(PAD_Y0 + SVG_H - PAD_Y1) / 2}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
            transform={`rotate(-90 14 ${(PAD_Y0 + SVG_H - PAD_Y1) / 2})`}
          >
            高危预测概率
          </text>

          {/* 阈值水平线与垂直决策分界线 */}
          <line
            x1={PAD_X0}
            y1={sy(clampedTau)}
            x2={SVG_W - PAD_X1}
            y2={sy(clampedTau)}
            stroke="var(--ws-color-warning)"
            strokeWidth={1.8}
            strokeDasharray="6 4"
          />
          <text
            x={PAD_X0 + 8}
            y={Math.max(PAD_Y0 + 14, sy(clampedTau) - 6)}
            fontSize={12}
            fontWeight={600}
            fill="var(--ws-color-warning)"
          >
            {threshold > 1
              ? "阈值 τ=1.01（全猜健康 · 永不预警）"
              : `预警阈值 τ = ${threshold.toFixed(2)}`}
          </text>

          {boundaryX !== null && threshold <= 1 && (
            <line
              x1={sx(boundaryX)}
              y1={PAD_Y0}
              x2={sx(boundaryX)}
              y2={SVG_H - PAD_Y1}
              stroke="var(--ws-color-indigo)"
              strokeWidth={1.5}
              strokeDasharray="4 4"
            />
          )}

          {/* 对比：线性回归直线 */}
          {linearPath && (
            <path
              d={linearPath}
              fill="none"
              stroke="var(--ws-color-warning)"
              strokeWidth={2.2}
              strokeDasharray="7 4"
            />
          )}

          {/* Sigmoid S 型曲线 */}
          {sigmoidPath && (
            <path
              d={sigmoidPath}
              fill="none"
              stroke="var(--ws-color-primary)"
              strokeWidth={2.8}
              strokeLinecap="round"
            />
          )}

          {/* 受检同学散点（按 TP / FN / FP / TN 差异化视觉编码） */}
          {plotted.map(({ pt, cell, displayY }) => {
            const cx = sx(pt.riskIndex);
            const cy = sy(displayY);
            const isHovered = hoveredId === pt.id;
            const clickable = interactive && Boolean(onRemovePerson);

            return (
              <g
                key={pt.id}
                onMouseEnter={() => setHoveredId(pt.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={(ev) => {
                  if (interactive && onRemovePerson) {
                    ev.stopPropagation();
                    onRemovePerson(pt.id);
                  }
                }}
                className={clickable ? "cursor-pointer" : "cursor-default"}
              >
                {cell === "FN" && (
                  <>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={10}
                      fill="var(--ws-color-error)"
                      fillOpacity={0.18}
                    />
                    <polygon
                      points={`${cx},${cy - 7} ${cx + 7},${cy} ${cx},${cy + 7} ${cx - 7},${cy}`}
                      fill="var(--ws-color-error)"
                      stroke="var(--ws-color-surface)"
                      strokeWidth={1.5}
                    />
                  </>
                )}
                {cell === "TP" && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isHovered ? 7.5 : 6}
                    fill="var(--ws-color-success)"
                    stroke="var(--ws-color-surface)"
                    strokeWidth={1.6}
                  />
                )}
                {cell === "FP" && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isHovered ? 6.5 : 5}
                    fill="var(--ws-color-surface)"
                    stroke="var(--ws-color-warning)"
                    strokeWidth={2.2}
                  />
                )}
                {cell === "TN" && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isHovered ? 5.5 : 3.4}
                    fill="var(--ws-color-text-tertiary)"
                    fillOpacity={isHovered ? 0.95 : 0.55}
                  />
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* 图例与悬停单人详情条 */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-[var(--ws-color-text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--ws-color-success)]" />
            精准揪出 (TP)
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ws-color-error)]">
            <span className="h-2.5 w-2.5 rotate-45 bg-[var(--ws-color-error)]" />
            危险漏诊 (FN)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border-2 border-[var(--ws-color-warning)] bg-[var(--ws-color-surface)]" />
            虚惊复查 (FP)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--ws-color-text-tertiary)]" />
            安心放行 (TN)
          </span>
        </div>

        <div className="font-mono text-xs text-[var(--ws-color-text-secondary)] tabular-nums">
          {hoveredItem ? (
            <span>
              {hoveredItem.pt.name} · 指数 {hoveredItem.pt.riskIndex} · P=
              {(hoveredItem.prob * 100).toFixed(1)}% ·{" "}
              <strong
                className={
                  hoveredItem.cell === "FN"
                    ? "text-[var(--ws-color-error)]"
                    : "text-[var(--ws-color-text)]"
                }
              >
                {CELL_LABEL[hoveredItem.cell]}
              </strong>
              {hoveredItem.pt.note ? `（${hoveredItem.pt.note}）` : ""}
            </span>
          ) : (
            <span>
              {interactive
                ? "点击空白坐标可新增同学，点击散点可移除"
                : "鼠标悬停散点可查看个体概率与判定结果"}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

interface ConfusionMatrixCardProps {
  evalResult: ConfusionEvalResult;
  dummyResult?: ConfusionEvalResult;
  compact?: boolean;
}

export const ConfusionMatrixCard: React.FC<ConfusionMatrixCardProps> = ({
  evalResult,
  dummyResult,
  compact = false,
}) => {
  const { tp, fp, fn, tn, accuracy, precision, recall, f1, totalCost } = evalResult;
  const beatTrap =
    Boolean(dummyResult) &&
    recall > (dummyResult?.recall ?? 0) &&
    accuracy <= (dummyResult?.accuracy ?? 100);

  return (
    <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--ws-color-text)]">
          2×2 混淆矩阵与评估仪表盘（共 {evalResult.total} 人 · 高危 {evalResult.positives} 人）
        </span>
        <span className="font-mono text-xs text-[var(--ws-color-text-tertiary)] tabular-nums">
          医疗总代价：{totalCost}（漏诊×{evalResult.fnCost} + 复查×{evalResult.fpCost}）
        </span>
      </div>

      {/* 2x2 矩阵 */}
      <div className="grid grid-cols-3 gap-2 text-xs">
        <div className="flex items-center justify-center rounded bg-[var(--ws-color-surface-2)] p-2 text-center text-[var(--ws-color-text-tertiary)]">
          真实 \ 预测
        </div>
        <div className="flex items-center justify-center rounded bg-[var(--ws-color-surface-2)] p-2 text-center font-semibold text-[var(--ws-color-text)]">
          预警复查 (+)
        </div>
        <div className="flex items-center justify-center rounded bg-[var(--ws-color-surface-2)] p-2 text-center font-semibold text-[var(--ws-color-text)]">
          放行健康 (-)
        </div>

        <div className="flex items-center justify-center rounded bg-[var(--ws-color-surface-2)] p-2 text-center font-semibold text-[var(--ws-color-text)]">
          真实高危 (1)
        </div>
        <div className="rounded-lg border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] p-2.5 text-center">
          <div className="font-mono text-xl font-bold text-[var(--ws-color-success)] tabular-nums">
            {tp}
          </div>
          <div className="font-semibold text-[var(--ws-color-text)]">精准揪出 TP</div>
        </div>
        <div
          className={cn(
            "rounded-lg border p-2.5 text-center",
            fn > 0
              ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)]"
              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
          )}
        >
          <div
            className={cn(
              "font-mono text-xl font-bold tabular-nums",
              fn > 0 ? "text-[var(--ws-color-error)]" : "text-[var(--ws-color-success)]",
            )}
          >
            {fn}
          </div>
          <div className="font-semibold text-[var(--ws-color-text)]">
            {fn > 0 ? "危险漏诊 FN" : "零漏诊 FN=0"}
          </div>
        </div>

        <div className="flex items-center justify-center rounded bg-[var(--ws-color-surface-2)] p-2 text-center font-semibold text-[var(--ws-color-text)]">
          真实健康 (0)
        </div>
        <div className="rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] p-2.5 text-center">
          <div className="font-mono text-xl font-bold text-[var(--ws-color-warning)] tabular-nums">
            {fp}
          </div>
          <div className="font-semibold text-[var(--ws-color-text)]">虚惊复查 FP</div>
        </div>
        <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5 text-center">
          <div className="font-mono text-xl font-bold text-[var(--ws-color-text)] tabular-nums">
            {tn}
          </div>
          <div className="font-semibold text-[var(--ws-color-text-secondary)]">安心放行 TN</div>
        </div>
      </div>

      {/* 4 项核心指标进度条 */}
      <div className={cn("grid gap-2.5", compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4")}>
        {[
          {
            label: "准确率 Accuracy",
            val: accuracy,
            sub: `${tp + tn}/${evalResult.total}`,
            barColor: "bg-[var(--ws-color-text-secondary)]",
            textColor: "text-[var(--ws-color-text)]",
          },
          {
            label: "精确率 Precision",
            val: precision,
            sub: tp + fp > 0 ? `${tp}/${tp + fp} 真高危` : "无人预警",
            barColor: "bg-[var(--ws-color-warning)]",
            textColor: "text-[var(--ws-color-warning)]",
          },
          {
            label: "召回率 Recall",
            val: recall,
            sub: `${tp}/${evalResult.positives} 检出`,
            barColor: recall >= 80 ? "bg-[var(--ws-color-success)]" : "bg-[var(--ws-color-error)]",
            textColor:
              recall >= 80 ? "text-[var(--ws-color-success)]" : "text-[var(--ws-color-error)]",
          },
          {
            label: "F1 调和分数",
            val: f1,
            sub: "P 与 R 调和平均",
            barColor: "bg-[var(--ws-color-primary)]",
            textColor: "text-[var(--ws-color-primary)]",
          },
        ].map((m) => (
          <div
            key={m.label}
            className="space-y-1.5 rounded-lg bg-[var(--ws-color-surface-2)] p-2.5 text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="text-[var(--ws-color-text-secondary)]">{m.label}</span>
              <span className={cn("font-mono font-bold tabular-nums", m.textColor)}>
                {m.val.toFixed(1)}%
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[var(--ws-color-border-secondary)]">
              <div
                className={cn("h-full rounded-full transition-all", m.barColor)}
                style={{ width: `${Math.max(0, Math.min(100, m.val))}%` }}
              />
            </div>
            <div className="font-mono text-xs text-[var(--ws-color-text-tertiary)] tabular-nums">
              {m.sub}
            </div>
          </div>
        ))}
      </div>

      {beatTrap && dummyResult && (
        <div className="rounded-lg border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] px-3 py-2 text-xs leading-relaxed text-[var(--ws-color-text)]">
          反直觉真相：当前准确率 <strong>{accuracy.toFixed(1)}%</strong> 低于全猜健康的{" "}
          <strong>{dummyResult.accuracy.toFixed(1)}%</strong>，但召回率从{" "}
          <strong className="text-[var(--ws-color-error)]">0%</strong> 跃升到{" "}
          <strong className="text-[var(--ws-color-success)]">{recall.toFixed(1)}%</strong>——
          真正把高危同学找出来了！
        </div>
      )}
    </div>
  );
};

interface CrossEntropyCurveSvgProps {
  actual: 0 | 1;
  prob: number;
}

export const CrossEntropyCurveSvg: React.FC<CrossEntropyCurveSvgProps> = ({ actual, prob }) => {
  const cw = 540;
  const ch = 260;
  const cx0 = 54;
  const cx1 = 22;
  const cy0 = 20;
  const cy1 = 40;
  const maxLoss = 4.8;

  const px = (p: number) => cx0 + Math.max(0, Math.min(1, p)) * (cw - cx0 - cx1);
  const py = (loss: number) =>
    ch - cy1 - (Math.max(0, Math.min(maxLoss, loss)) / maxLoss) * (ch - cy0 - cy1);

  const curveY1 = useMemo(() => {
    const segs: string[] = [];
    for (let i = 1; i <= 99; i += 1) {
      const p = i / 100;
      const loss = -Math.log(p);
      segs.push(`${segs.length === 0 ? "M" : "L"}${px(p).toFixed(1)},${py(loss).toFixed(1)}`);
    }
    return segs.join(" ");
  }, []);

  const curveY0 = useMemo(() => {
    const segs: string[] = [];
    for (let i = 1; i <= 99; i += 1) {
      const p = i / 100;
      const loss = -Math.log(1 - p);
      segs.push(`${segs.length === 0 ? "M" : "L"}${px(p).toFixed(1)},${py(loss).toFixed(1)}`);
    }
    return segs.join(" ");
  }, []);

  const mseCurve = useMemo(() => {
    const segs: string[] = [];
    for (let i = 1; i <= 99; i += 1) {
      const p = i / 100;
      const loss = (actual - p) * (actual - p);
      segs.push(`${segs.length === 0 ? "M" : "L"}${px(p).toFixed(1)},${py(loss).toFixed(1)}`);
    }
    return segs.join(" ");
  }, [actual]);

  const bceVal = binaryCrossEntropy(actual, prob);
  const mseVal = (actual - prob) * (actual - prob);

  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${cw} ${ch}`}
          className="block w-full select-none"
          role="img"
          aria-label="交叉熵损失函数与平方误差对比曲线"
        >
          {[0, 1, 2, 3, 4].map((lv) => (
            <g key={`lv-${lv}`}>
              <line
                x1={cx0}
                y1={py(lv)}
                x2={cw - cx1}
                y2={py(lv)}
                stroke="var(--ws-color-border-secondary)"
                strokeWidth={1}
              />
              <text
                x={cx0 - 8}
                y={py(lv) + 4}
                textAnchor="end"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
              >
                {lv}
              </text>
            </g>
          ))}
          {[0, 0.25, 0.5, 0.75, 1].map((pv) => (
            <text
              key={`pv-${pv}`}
              x={px(pv)}
              y={ch - cy1 + 17}
              textAnchor="middle"
              fontSize={12}
              fill="var(--ws-color-text-tertiary)"
            >
              {pv.toFixed(2)}
            </text>
          ))}
          <text
            x={(cx0 + cw - cx1) / 2}
            y={ch - 6}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            模型预测高危概率 p
          </text>
          <text
            x={14}
            y={(cy0 + ch - cy1) / 2}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
            transform={`rotate(-90 14 ${(cy0 + ch - cy1) / 2})`}
          >
            单样本惩罚 Loss
          </text>

          {/* 对比曲线 */}
          <path
            d={mseCurve}
            fill="none"
            stroke="var(--ws-color-warning)"
            strokeWidth={2}
            strokeDasharray="5 4"
          />
          <path
            d={curveY1}
            fill="none"
            stroke="var(--ws-color-primary)"
            strokeWidth={actual === 1 ? 2.8 : 1.5}
            strokeOpacity={actual === 1 ? 1 : 0.3}
          />
          <path
            d={curveY0}
            fill="none"
            stroke="var(--ws-color-indigo)"
            strokeWidth={actual === 0 ? 2.8 : 1.5}
            strokeOpacity={actual === 0 ? 1 : 0.3}
          />

          {/* 探针虚线与交点 */}
          <line
            x1={px(prob)}
            y1={cy0}
            x2={px(prob)}
            y2={ch - cy1}
            stroke="var(--ws-color-text-tertiary)"
            strokeDasharray="3 3"
            strokeWidth={1.2}
          />
          <circle
            cx={px(prob)}
            cy={py(mseVal)}
            r={5}
            fill="var(--ws-color-warning)"
            stroke="var(--ws-color-surface)"
            strokeWidth={1.5}
          />
          <circle
            cx={px(prob)}
            cy={py(bceVal)}
            r={6.5}
            fill="var(--ws-color-error)"
            stroke="var(--ws-color-surface)"
            strokeWidth={1.8}
          />
          <text
            x={prob > 0.65 ? px(prob) - 10 : px(prob) + 10}
            y={Math.max(cy0 + 16, py(bceVal) + 4)}
            textAnchor={prob > 0.65 ? "end" : "start"}
            fontSize={12}
            fontWeight={600}
            fill="var(--ws-color-error)"
          >
            BCE = {bceVal.toFixed(2)}（MSE 仅 {mseVal.toFixed(2)}）
          </text>
        </svg>
      </div>
      <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--ws-color-text-secondary)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-[var(--ws-color-primary)]" />
          真实高危 y=1：-ln(p)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-[var(--ws-color-indigo)]" />
          真实健康 y=0：-ln(1-p)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-b-2 border-dashed border-[var(--ws-color-warning)]" />
          平方误差 MSE（上限仅 1.0）
        </span>
      </div>
    </div>
  );
};

interface ThresholdSeesawSvgProps {
  sweep: ThresholdSweepPoint[];
  rocPoints: { fpr: number; tpr: number; threshold: number }[];
  aucRoc: number;
  currentThreshold: number;
  mode: "prf" | "roc";
  onChangeMode?: (mode: "prf" | "roc") => void;
  onSelectThreshold?: (threshold: number) => void;
  bestF1Threshold?: number;
  lowestCostThreshold?: number;
}

export const ThresholdSeesawSvg: React.FC<ThresholdSeesawSvgProps> = ({
  sweep,
  rocPoints,
  aucRoc,
  currentThreshold,
  mode,
  onChangeMode,
  onSelectThreshold,
  bestF1Threshold,
  lowestCostThreshold,
}) => {
  const w = SEESAW_W;
  const h = SEESAW_H;
  const mx0 = SEESAW_X0;
  const mx1 = SEESAW_X1;
  const my0 = SEESAW_Y0;
  const my1 = SEESAW_Y1;

  const pxNorm = mapSeesawX;
  const pyPct = mapSeesawY;

  const precPath = useMemo(() => buildPrfSvgPath(sweep, (p) => p.precision), [sweep]);
  const recPath = useMemo(() => buildPrfSvgPath(sweep, (p) => p.recall), [sweep]);
  const f1Path = useMemo(() => buildPrfSvgPath(sweep, (p) => p.f1), [sweep]);
  const accPath = useMemo(() => buildPrfSvgPath(sweep, (p) => p.accuracy), [sweep]);

  const rocPath = useMemo(
    () =>
      rocPoints
        .map(
          (pt, idx) =>
            `${idx === 0 ? "M" : "L"}${mapSeesawX(pt.fpr).toFixed(1)},${mapSeesawY(pt.tpr * 100).toFixed(1)}`,
        )
        .join(" "),
    [rocPoints],
  );

  const rocAreaPath = useMemo(() => {
    if (rocPoints.length === 0) return "";
    return `${rocPath} L${mapSeesawX(1).toFixed(1)},${mapSeesawY(0).toFixed(1)} L${mapSeesawX(0).toFixed(1)},${mapSeesawY(0).toFixed(1)} Z`;
  }, [rocPath, rocPoints.length]);

  const currentRocPt = useMemo(() => {
    let best = rocPoints[0];
    let diff = Number.POSITIVE_INFINITY;
    for (const pt of rocPoints) {
      const d = Math.abs(pt.threshold - currentThreshold);
      if (d < diff) {
        diff = d;
        best = pt;
      }
    }
    return best;
  }, [rocPoints, currentThreshold]);

  const handlePrfClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (mode !== "prf" || !onSelectThreshold) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * w;
    if (px < mx0 || px > w - mx1) return;
    const raw = (px - mx0) / (w - mx0 - mx1);
    const snapped = Math.max(0.05, Math.min(0.95, Math.round(raw * 20) / 20));
    onSelectThreshold(Number(snapped.toFixed(2)));
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">
          {mode === "prf"
            ? "阈值权衡跷跷板（Precision / Recall / F1）"
            : `ROC 曲线（全阈值综合排序能力 AUC = ${aucRoc.toFixed(3)}）`}
        </span>
        {onChangeMode && (
          <div className="flex items-center gap-1 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-0.5">
            <button
              type="button"
              onClick={() => onChangeMode("prf")}
              className={cn(
                "rounded px-2.5 py-1 text-xs font-medium transition-colors",
                mode === "prf"
                  ? "bg-[var(--ws-color-surface)] font-semibold text-[var(--ws-color-primary)]"
                  : "text-[var(--ws-color-text-secondary)]",
              )}
            >
              P / R / F1 曲线
            </button>
            <button
              type="button"
              onClick={() => onChangeMode("roc")}
              className={cn(
                "rounded px-2.5 py-1 text-xs font-medium transition-colors",
                mode === "roc"
                  ? "bg-[var(--ws-color-surface)] font-semibold text-[var(--ws-color-primary)]"
                  : "text-[var(--ws-color-text-secondary)]",
              )}
            >
              ROC / AUC ({aucRoc.toFixed(2)})
            </button>
          </div>
        )}
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${w} ${h}`}
          className={
            mode === "prf" && onSelectThreshold
              ? "block w-full cursor-pointer select-none"
              : "block w-full select-none"
          }
          onClick={handlePrfClick}
          role="img"
          aria-label={mode === "prf" ? "阈值扫描 P/R/F1 曲线图" : "ROC 曲线与 AUC 图"}
        >
          {[0, 25, 50, 75, 100].map((pct) => (
            <g key={`pct-${pct}`}>
              <line
                x1={mx0}
                y1={pyPct(pct)}
                x2={w - mx1}
                y2={pyPct(pct)}
                stroke="var(--ws-color-border-secondary)"
                strokeWidth={1}
              />
              <text
                x={mx0 - 8}
                y={pyPct(pct) + 4}
                textAnchor="end"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
              >
                {pct}%
              </text>
            </g>
          ))}
          {[0, 0.25, 0.5, 0.75, 1].map((xv) => (
            <g key={`tx-${xv}`}>
              <line
                x1={pxNorm(xv)}
                y1={my0}
                x2={pxNorm(xv)}
                y2={h - my1}
                stroke="var(--ws-color-border-secondary)"
                strokeWidth={1}
              />
              <text
                x={pxNorm(xv)}
                y={h - my1 + 17}
                textAnchor="middle"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
              >
                {mode === "prf" ? xv.toFixed(2) : `${Math.round(xv * 100)}%`}
              </text>
            </g>
          ))}

          <text
            x={(mx0 + w - mx1) / 2}
            y={h - 6}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            {mode === "prf"
              ? "判定阈值 τ（点击曲线可快速定位阈值）"
              : "假阳性率 FPR（健康人被误报复查的比例）"}
          </text>

          {mode === "prf" ? (
            <>
              <path
                d={accPath}
                fill="none"
                stroke="var(--ws-color-text-tertiary)"
                strokeWidth={1.6}
                strokeDasharray="4 4"
              />
              <path
                d={precPath}
                fill="none"
                stroke="var(--ws-color-warning)"
                strokeWidth={2.2}
              />
              <path
                d={recPath}
                fill="none"
                stroke="var(--ws-color-success)"
                strokeWidth={2.2}
              />
              <path
                d={f1Path}
                fill="none"
                stroke="var(--ws-color-primary)"
                strokeWidth={2.8}
              />

              {bestF1Threshold !== undefined && (
                <line
                  x1={pxNorm(bestF1Threshold)}
                  y1={my0}
                  x2={pxNorm(bestF1Threshold)}
                  y2={h - my1}
                  stroke="var(--ws-color-indigo)"
                  strokeWidth={1.2}
                  strokeDasharray="3 3"
                />
              )}
              {lowestCostThreshold !== undefined && (
                <line
                  x1={pxNorm(lowestCostThreshold)}
                  y1={my0}
                  x2={pxNorm(lowestCostThreshold)}
                  y2={h - my1}
                  stroke="var(--ws-color-error)"
                  strokeWidth={1.2}
                  strokeDasharray="2 3"
                />
              )}

              {/* 当前阈值游标 */}
              <line
                x1={pxNorm(Math.min(1, currentThreshold))}
                y1={my0}
                x2={pxNorm(Math.min(1, currentThreshold))}
                y2={h - my1}
                stroke="var(--ws-color-text)"
                strokeWidth={1.8}
              />
              <text
                x={
                  currentThreshold > 0.72
                    ? pxNorm(Math.min(1, currentThreshold)) - 6
                    : pxNorm(Math.min(1, currentThreshold)) + 6
                }
                y={my0 + 14}
                textAnchor={currentThreshold > 0.72 ? "end" : "start"}
                fontSize={12}
                fontWeight={600}
                fill="var(--ws-color-text)"
              >
                当前 τ={currentThreshold.toFixed(2)}
              </text>
            </>
          ) : (
            <>
              {rocAreaPath && (
                <path d={rocAreaPath} fill="var(--ws-color-primary)" fillOpacity={0.11} />
              )}
              <line
                x1={pxNorm(0)}
                y1={pyPct(0)}
                x2={pxNorm(1)}
                y2={pyPct(100)}
                stroke="var(--ws-color-text-tertiary)"
                strokeWidth={1.4}
                strokeDasharray="5 5"
              />
              {rocPath && (
                <path
                  d={rocPath}
                  fill="none"
                  stroke="var(--ws-color-primary)"
                  strokeWidth={2.8}
                />
              )}
              {currentRocPt && (
                <>
                  <circle
                    cx={pxNorm(currentRocPt.fpr)}
                    cy={pyPct(currentRocPt.tpr * 100)}
                    r={6.5}
                    fill="var(--ws-color-warning)"
                    stroke="var(--ws-color-surface)"
                    strokeWidth={2}
                  />
                  <text
                    x={Math.min(w - mx1 - 10, pxNorm(currentRocPt.fpr) + 10)}
                    y={Math.max(my0 + 16, pyPct(currentRocPt.tpr * 100) + 16)}
                    fontSize={12}
                    fontWeight={600}
                    fill="var(--ws-color-warning)"
                  >
                    τ={currentThreshold.toFixed(2)} (FPR {(currentRocPt.fpr * 100).toFixed(0)}%, TPR{" "}
                    {(currentRocPt.tpr * 100).toFixed(0)}%)
                  </text>
                </>
              )}
            </>
          )}
        </svg>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--ws-color-text-secondary)]">
        {mode === "prf" ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 bg-[var(--ws-color-primary)]" />
              F1 分数
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 bg-[var(--ws-color-success)]" />
              召回率 Recall
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 bg-[var(--ws-color-warning)]" />
              精确率 Precision
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 border-b border-dashed border-[var(--ws-color-text-tertiary)]" />
              准确率（易受不平衡欺骗）
            </span>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 bg-[var(--ws-color-primary)]" />
              逻辑回归 ROC（AUC = {aucRoc.toFixed(3)}）
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 border-b border-dashed border-[var(--ws-color-text-tertiary)]" />
              瞎猜对角线（AUC = 0.500）
            </span>
          </>
        )}
      </div>
    </div>
  );
};
