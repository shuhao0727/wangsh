import React, { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import type {
  BoostingRoundSnapshot,
  MelonFeatureKey,
  SplitLine,
  TreeNode,
  WatermelonSample,
} from "./decisionTreeEngine";

const PLOT_W = 560;
const PLOT_H = 310;
const PLOT_X0 = 52;
const PLOT_X1 = 22;
const PLOT_Y0 = 20;
const PLOT_Y1 = 44;

const CURVE_W = 560;
const CURVE_H = 250;
const CURVE_X0 = 52;
const CURVE_X1 = 24;
const CURVE_Y0 = 22;
const CURVE_Y1 = 44;

const TREE_W = 580;
const TREE_PAD_X = 24;
const TREE_PAD_Y = 36;
const TREE_LEVEL_H = 66;
const MAX_DRAW_DEPTH = 3;

function mapPlotX(density: number): number {
  const clamped = Math.max(0, Math.min(100, density));
  return PLOT_X0 + (clamped / 100) * (PLOT_W - PLOT_X0 - PLOT_X1);
}

function mapPlotY(knockSound: number): number {
  const clamped = Math.max(0, Math.min(100, knockSound));
  return PLOT_H - PLOT_Y1 - (clamped / 100) * (PLOT_H - PLOT_Y0 - PLOT_Y1);
}

function mapCurveX(idx: number, len: number): number {
  const denom = Math.max(1, len - 1);
  return CURVE_X0 + (idx / denom) * (CURVE_W - CURVE_X0 - CURVE_X1);
}

function mapCurveY(pct: number): number {
  const clamped = Math.max(0, Math.min(100, pct));
  return CURVE_H - CURVE_Y1 - (clamped / 100) * (CURVE_H - CURVE_Y0 - CURVE_Y1);
}

interface MelonBoundarySvgProps {
  samples: WatermelonSample[];
  predictProb: (density: number, knockSound: number) => number;
  splitLines?: SplitLine[];
  manualSplit?: { feature: MelonFeatureKey; threshold: number };
  sampleResiduals?: Record<string, number>;
  interactive?: boolean;
  addActual?: 0 | 1;
  onAddSample?: (density: number, knockSound: number, actual: 0 | 1) => void;
  onRemoveSample?: (id: string) => void;
  onHoverSample?: (sample: WatermelonSample | null) => void;
  title?: string;
}

export const MelonBoundarySvg: React.FC<MelonBoundarySvgProps> = ({
  samples,
  predictProb,
  splitLines,
  manualSplit,
  sampleResiduals,
  interactive = false,
  addActual = 1,
  onAddSample,
  onRemoveSample,
  onHoverSample,
  title = "西瓜特征平面与决策边界（横轴：密度 · 纵轴：敲击清脆度）",
}) => {
  const [hovered, setHovered] = useState<WatermelonSample | null>(null);

  const gridCells = useMemo(() => {
    const nx = 25;
    const ny = 25;
    const innerW = PLOT_W - PLOT_X0 - PLOT_X1;
    const innerH = PLOT_H - PLOT_Y0 - PLOT_Y1;
    const cw = innerW / nx;
    const ch = innerH / ny;
    const cells: {
      key: string;
      x: number;
      y: number;
      w: number;
      h: number;
      isSweet: boolean;
      opacity: number;
    }[] = [];

    for (let iy = 0; iy < ny; iy += 1) {
      const k = ((iy + 0.5) / ny) * 100;
      for (let ix = 0; ix < nx; ix += 1) {
        const d = ((ix + 0.5) / nx) * 100;
        const p = predictProb(d, k);
        const conf = Math.abs(p - 0.5) * 2;
        cells.push({
          key: `${ix}-${iy}`,
          x: PLOT_X0 + ix * cw,
          y: PLOT_H - PLOT_Y1 - (iy + 1) * ch,
          w: cw + 0.5,
          h: ch + 0.5,
          isSweet: p >= 0.5,
          opacity: 0.06 + conf * 0.16,
        });
      }
    }
    return cells;
  }, [predictProb]);

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!interactive || !onAddSample) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * PLOT_W;
    const py = ((e.clientY - rect.top) / rect.height) * PLOT_H;
    if (px < PLOT_X0 || px > PLOT_W - PLOT_X1 || py < PLOT_Y0 || py > PLOT_H - PLOT_Y1) return;
    const density = Math.round(((px - PLOT_X0) / (PLOT_W - PLOT_X0 - PLOT_X1)) * 100);
    const knock = Math.round(((PLOT_H - PLOT_Y1 - py) / (PLOT_H - PLOT_Y0 - PLOT_Y1)) * 100);
    onAddSample(Math.max(5, Math.min(95, density)), Math.max(5, Math.min(95, knock)), addActual);
  };

  const hoveredProb = hovered ? predictProb(hovered.density, hovered.knockSound) : null;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">{title}</span>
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
          aria-label="西瓜特征分布与决策边界图"
        >
          {/* 决策区域概率热力网格 */}
          {gridCells.map((c) => (
            <rect
              key={c.key}
              x={c.x}
              y={c.y}
              width={c.w}
              height={c.h}
              fill={c.isSweet ? "var(--ws-color-success)" : "var(--ws-color-error)"}
              fillOpacity={c.opacity}
            />
          ))}

          {/* 坐标轴网格 */}
          {[0, 25, 50, 75, 100].map((v) => (
            <g key={`grid-${v}`}>
              <line
                x1={PLOT_X0}
                y1={mapPlotY(v)}
                x2={PLOT_W - PLOT_X1}
                y2={mapPlotY(v)}
                stroke="var(--ws-color-border-secondary)"
                strokeWidth={1}
              />
              <text
                x={PLOT_X0 - 8}
                y={mapPlotY(v) + 4}
                textAnchor="end"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
              >
                {v}
              </text>
              <line
                x1={mapPlotX(v)}
                y1={PLOT_Y0}
                x2={mapPlotX(v)}
                y2={PLOT_H - PLOT_Y1}
                stroke="var(--ws-color-border-secondary)"
                strokeWidth={1}
              />
              <text
                x={mapPlotX(v)}
                y={PLOT_H - PLOT_Y1 + 17}
                textAnchor="middle"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
              >
                {v}
              </text>
            </g>
          ))}

          <text
            x={(PLOT_X0 + PLOT_W - PLOT_X1) / 2}
            y={PLOT_H - 6}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            瓜身密度（0 ~ 100）
          </text>
          <text
            x={14}
            y={(PLOT_Y0 + PLOT_H - PLOT_Y1) / 2}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
            transform={`rotate(-90 14 ${(PLOT_Y0 + PLOT_H - PLOT_Y1) / 2})`}
          >
            敲击清脆度
          </text>

          {/* 决策树轴对齐切割线 */}
          {splitLines?.map((ln, idx) =>
            ln.feature === "density" ? (
              <line
                key={`sl-${idx}`}
                x1={mapPlotX(ln.threshold)}
                y1={mapPlotY(ln.maxOther)}
                x2={mapPlotX(ln.threshold)}
                y2={mapPlotY(ln.minOther)}
                stroke="var(--ws-color-text)"
                strokeWidth={ln.depth === 0 ? 2 : 1.3}
                strokeOpacity={Math.max(0.25, 0.78 - ln.depth * 0.12)}
                strokeDasharray={ln.depth === 0 ? undefined : "5 3"}
              />
            ) : (
              <line
                key={`sl-${idx}`}
                x1={mapPlotX(ln.minOther)}
                y1={mapPlotY(ln.threshold)}
                x2={mapPlotX(ln.maxOther)}
                y2={mapPlotY(ln.threshold)}
                stroke="var(--ws-color-text)"
                strokeWidth={ln.depth === 0 ? 2 : 1.3}
                strokeOpacity={Math.max(0.25, 0.78 - ln.depth * 0.12)}
                strokeDasharray={ln.depth === 0 ? undefined : "5 3"}
              />
            ),
          )}

          {/* 手动切分刀线 */}
          {manualSplit &&
            (manualSplit.feature === "density" ? (
              <line
                x1={mapPlotX(manualSplit.threshold)}
                y1={PLOT_Y0}
                x2={mapPlotX(manualSplit.threshold)}
                y2={PLOT_H - PLOT_Y1}
                stroke="var(--ws-color-warning)"
                strokeWidth={2.4}
                strokeDasharray="6 4"
              />
            ) : (
              <line
                x1={PLOT_X0}
                y1={mapPlotY(manualSplit.threshold)}
                x2={PLOT_W - PLOT_X1}
                y2={mapPlotY(manualSplit.threshold)}
                stroke="var(--ws-color-warning)"
                strokeWidth={2.4}
                strokeDasharray="6 4"
              />
            ))}

          {/* 样本散点（含 Boosting 残差光环与噪点标示） */}
          {samples.map((s) => {
            const cx = mapPlotX(s.density);
            const cy = mapPlotY(s.knockSound);
            const isSweet = s.actual === 1;
            const isTest = s.split === "test";
            const isHovered = hovered?.id === s.id;
            const residual = sampleResiduals?.[s.id] ?? 0;
            const fill = isSweet ? "var(--ws-color-success)" : "var(--ws-color-error)";

            return (
              <g
                key={s.id}
                onMouseEnter={() => {
                  setHovered(s);
                  onHoverSample?.(s);
                }}
                onMouseLeave={() => {
                  setHovered(null);
                  onHoverSample?.(null);
                }}
                onClick={(ev) => {
                  if (interactive && onRemoveSample && !isTest) {
                    ev.stopPropagation();
                    onRemoveSample(s.id);
                  }
                }}
                className={interactive && !isTest ? "cursor-pointer" : "cursor-default"}
              >
                {residual > 0.35 && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={6 + residual * 9}
                    fill="var(--ws-color-warning)"
                    fillOpacity={0.22}
                    stroke="var(--ws-color-warning)"
                    strokeWidth={1.2}
                  />
                )}
                {s.noisy && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={8.5}
                    fill="none"
                    stroke="var(--ws-color-warning)"
                    strokeWidth={1.6}
                    strokeDasharray="3 2"
                  />
                )}
                {isTest ? (
                  <polygon
                    points={`${cx},${cy - 5.5} ${cx + 5.5},${cy} ${cx},${cy + 5.5} ${cx - 5.5},${cy}`}
                    fill="var(--ws-color-surface)"
                    stroke={fill}
                    strokeWidth={isHovered ? 2.8 : 2.1}
                  />
                ) : (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isHovered ? 7 : 5}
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
            好甜瓜（训）
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--ws-color-error)]" />
            生/次瓜（训）
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rotate-45 border-2 border-[var(--ws-color-success)] bg-[var(--ws-color-surface)]" />
            新摊测试瓜
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full border border-dashed border-[var(--ws-color-warning)]" />
            标错噪点瓜
          </span>
        </div>

        <div className="font-mono text-xs text-[var(--ws-color-text-secondary)] tabular-nums">
          {hovered && hoveredProb !== null ? (
            <span>
              {hovered.name}（密度{hovered.density} · 清脆{hovered.knockSound}）· 真值
              {hovered.actual === 1 ? "好瓜" : "次瓜"} · 模型判定{" "}
              <strong className="text-[var(--ws-color-primary)]">
                {hoveredProb >= 0.5 ? "好瓜" : "次瓜"}（{(hoveredProb * 100).toFixed(0)}%）
              </strong>
            </span>
          ) : (
            <span>
              {interactive
                ? "点击空白坐标加瓜，悬停散点联动追踪树路径"
                : "悬停任意西瓜查看判定与决策路径"}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

interface LayoutTreeItem {
  node: TreeNode;
  x: number;
  y: number;
  parentX?: number;
  parentY?: number;
  branchLabel?: string;
  truncatedChildren?: boolean;
}

function layoutTreeItems(root: TreeNode): { items: LayoutTreeItem[]; maxDrawnDepth: number } {
  const items: LayoutTreeItem[] = [];
  let maxDrawnDepth = 0;

  function walk(
    node: TreeNode,
    xMin: number,
    xMax: number,
    parentX?: number,
    parentY?: number,
    branchLabel?: string,
  ) {
    const x = (xMin + xMax) / 2;
    const y = TREE_PAD_Y + node.depth * TREE_LEVEL_H;
    maxDrawnDepth = Math.max(maxDrawnDepth, node.depth);
    const hasChildren = Boolean(node.left && node.right);
    const truncated = hasChildren && node.depth >= MAX_DRAW_DEPTH;

    items.push({
      node,
      x,
      y,
      parentX,
      parentY,
      branchLabel,
      truncatedChildren: truncated,
    });

    if (!truncated && node.left && node.right) {
      const mid = (xMin + xMax) / 2;
      walk(node.left, xMin, mid, x, y, "≤");
      walk(node.right, mid, xMax, x, y, ">");
    }
  }

  walk(root, TREE_PAD_X, TREE_W - TREE_PAD_X);
  return { items, maxDrawnDepth };
}

interface DecisionTreeDiagramSvgProps {
  root: TreeNode;
  highlightedNodeIds?: string[];
  title?: string;
}

export const DecisionTreeDiagramSvg: React.FC<DecisionTreeDiagramSvgProps> = ({
  root,
  highlightedNodeIds = [],
  title = "实时决策树分裂结构图（悬停左侧西瓜高亮决策路径）",
}) => {
  const { items, maxDrawnDepth } = useMemo(() => layoutTreeItems(root), [root]);
  const svgH = Math.max(170, TREE_PAD_Y * 2 + maxDrawnDepth * TREE_LEVEL_H + 34);
  const highlightSet = useMemo(() => new Set(highlightedNodeIds), [highlightedNodeIds]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">{title}</span>
        {highlightedNodeIds.length > 0 && (
          <span className="font-mono text-[var(--ws-color-primary)] tabular-nums">
            已锁定路径（{highlightedNodeIds.length} 层）
          </span>
        )}
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${TREE_W} ${svgH}`}
          className="block w-full select-none"
          role="img"
          aria-label="CART 决策树节点与分裂路径图"
        >
          {/* 先画连线 */}
          {items.map((item) => {
            if (item.parentX === undefined || item.parentY === undefined) return null;
            const activeEdge = highlightSet.has(item.node.id);
            const midX = (item.parentX + item.x) / 2;
            const midY = (item.parentY + item.y) / 2;
            return (
              <g key={`edge-${item.node.id}`}>
                <line
                  x1={item.parentX}
                  y1={item.parentY + 18}
                  x2={item.x}
                  y2={item.y - 18}
                  stroke={activeEdge ? "var(--ws-color-primary)" : "var(--ws-color-border-strong)"}
                  strokeWidth={activeEdge ? 2.6 : 1.4}
                />
                {item.branchLabel && (
                  <text
                    x={midX}
                    y={midY}
                    textAnchor="middle"
                    fontSize={12}
                    fontWeight={600}
                    fill={
                      activeEdge ? "var(--ws-color-primary)" : "var(--ws-color-text-tertiary)"
                    }
                  >
                    {item.branchLabel}
                  </text>
                )}
              </g>
            );
          })}

          {/* 再画节点 */}
          {items.map((item) => {
            const { node, x, y, truncatedChildren } = item;
            const isLeaf = !node.left || !node.right || truncatedChildren;
            const active = highlightSet.has(node.id);
            const boxW = node.depth >= 3 ? 66 : node.depth === 2 ? 104 : 126;
            const boxH = 38;
            const featureName = node.feature === "density" ? "密度" : "清脆";

            return (
              <g key={node.id}>
                <rect
                  x={x - boxW / 2}
                  y={y - boxH / 2}
                  width={boxW}
                  height={boxH}
                  rx={8}
                  fill={
                    isLeaf
                      ? node.predicted === 1
                        ? "var(--ws-color-success-soft)"
                        : "var(--ws-color-error-soft)"
                      : "var(--ws-color-surface)"
                  }
                  stroke={
                    active
                      ? "var(--ws-color-primary)"
                      : isLeaf
                        ? node.predicted === 1
                          ? "var(--ws-color-success)"
                          : "var(--ws-color-error)"
                        : "var(--ws-color-border-strong)"
                  }
                  strokeWidth={active ? 2.4 : 1.2}
                />
                <text
                  x={x}
                  y={y - 3}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={600}
                  fill="var(--ws-color-text)"
                >
                  {truncatedChildren
                    ? `深层(${node.sampleCount}瓜)`
                    : isLeaf
                      ? `${node.predicted === 1 ? "好瓜" : "次瓜"} ${(node.predProb * 100).toFixed(0)}%`
                      : `${featureName}≤${node.threshold}`}
                </text>
                <text
                  x={x}
                  y={y + 13}
                  textAnchor="middle"
                  fontSize={12}
                  fill="var(--ws-color-text-tertiary)"
                >
                  {node.posCount}好/{node.negCount}次
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

interface DepthOverfitCurveSvgProps {
  points: { x: number; trainAcc: number; testAcc: number }[];
  currentX: number;
  xLabel: string;
  onSelectX?: (x: number) => void;
  title?: string;
}

export const DepthOverfitCurveSvg: React.FC<DepthOverfitCurveSvgProps> = ({
  points,
  currentX,
  xLabel,
  onSelectX,
  title = "模型复杂度 vs 训练/新瓜摊测试准确率曲线",
}) => {
  const len = points.length;

  const trainPath = useMemo(
    () =>
      points
        .map(
          (pt, idx) =>
            `${idx === 0 ? "M" : "L"}${mapCurveX(idx, len).toFixed(1)},${mapCurveY(pt.trainAcc).toFixed(1)}`,
        )
        .join(" "),
    [points, len],
  );

  const testPath = useMemo(
    () =>
      points
        .map(
          (pt, idx) =>
            `${idx === 0 ? "M" : "L"}${mapCurveX(idx, len).toFixed(1)},${mapCurveY(pt.testAcc).toFixed(1)}`,
        )
        .join(" "),
    [points, len],
  );

  const activeIdx = Math.max(
    0,
    points.findIndex((p) => p.x === currentX),
  );
  const activeCx = mapCurveX(activeIdx, len);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">{title}</span>
        <div className="flex items-center gap-3 text-xs text-[var(--ws-color-text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 border-b-2 border-dashed border-[var(--ws-color-warning)]" />
            训练准确率
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-[var(--ws-color-primary)]" />
            新瓜摊测试准确率
          </span>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${CURVE_W} ${CURVE_H}`}
          className="block w-full select-none"
          role="img"
          aria-label="训练与测试准确率对比曲线"
        >
          {[40, 60, 80, 100].map((pct) => (
            <g key={`cy-${pct}`}>
              <line
                x1={CURVE_X0}
                y1={mapCurveY(pct)}
                x2={CURVE_W - CURVE_X1}
                y2={mapCurveY(pct)}
                stroke="var(--ws-color-border-secondary)"
                strokeWidth={1}
              />
              <text
                x={CURVE_X0 - 8}
                y={mapCurveY(pct) + 4}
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
              x1={activeCx}
              y1={CURVE_Y0}
              x2={activeCx}
              y2={CURVE_H - CURVE_Y1}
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

          {points.map((pt, idx) => {
            const cx = mapCurveX(idx, len);
            const isActive = pt.x === currentX;
            return (
              <g
                key={pt.x}
                onClick={() => onSelectX?.(pt.x)}
                className={onSelectX ? "cursor-pointer" : "cursor-default"}
              >
                <text
                  x={cx}
                  y={CURVE_H - CURVE_Y1 + 17}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={isActive ? 700 : 400}
                  fill={isActive ? "var(--ws-color-primary)" : "var(--ws-color-text-tertiary)"}
                >
                  {pt.x}
                </text>
                <circle
                  cx={cx}
                  cy={mapCurveY(pt.testAcc)}
                  r={isActive ? 6.5 : 4}
                  fill={isActive ? "var(--ws-color-primary)" : "var(--ws-color-surface)"}
                  stroke="var(--ws-color-primary)"
                  strokeWidth={2}
                />
              </g>
            );
          })}

          <text
            x={(CURVE_X0 + CURVE_W - CURVE_X1) / 2}
            y={CURVE_H - 6}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            {xLabel}（点击圆点快速跳转）
          </text>
        </svg>
      </div>
    </div>
  );
};

type EnsembleComparisonStripProps =
  | {
      mode: "bagging";
      votes: { treeIndex: number; predicted: 0 | 1; prob: number }[];
      ensembleProb: number;
      avgSingleTestAcc: number;
      forestTestAcc: number;
      targetName: string;
    }
  | {
      mode: "boosting";
      rounds: BoostingRoundSnapshot[];
      activeRound: number;
      onSelectRound?: (r: number) => void;
    };

export const EnsembleComparisonStrip: React.FC<EnsembleComparisonStripProps> = (props) => {
  if (props.mode === "bagging") {
    const sweetVotes = props.votes.filter((v) => v.predicted === 1).length;
    const sourVotes = props.votes.length - sweetVotes;
    return (
      <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[var(--ws-color-text)]">
            森林集体投票现场：{props.targetName}
          </span>
          <span className="font-mono text-[var(--ws-color-primary)] tabular-nums">
            {sweetVotes} 棵投好瓜 vs {sourVotes} 棵投次瓜 → 综合{" "}
            {(props.ensembleProb * 100).toFixed(0)}%
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {props.votes.map((v) => (
            <div
              key={v.treeIndex}
              title={`第 ${v.treeIndex} 棵树：${v.predicted === 1 ? "好瓜" : "次瓜"} (${(v.prob * 100).toFixed(0)}%)`}
              className={cn(
                "rounded border px-2 py-1 font-mono text-xs font-semibold tabular-nums",
                v.predicted === 1
                  ? "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                  : "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] text-[var(--ws-color-error)]",
              )}
            >
              #{v.treeIndex} {v.predicted === 1 ? "好" : "次"}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
          <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-2.5">
            <div className="font-sans text-[var(--ws-color-text-tertiary)]">单棵随机树均分</div>
            <div className="mt-1 text-base font-bold text-[var(--ws-color-text)]">
              {props.avgSingleTestAcc.toFixed(1)}%
            </div>
          </div>
          <div className="rounded-lg bg-[var(--ws-color-primary-soft)] p-2.5">
            <div className="font-sans text-[var(--ws-color-primary)]">森林集体投票测试率</div>
            <div className="mt-1 text-base font-bold text-[var(--ws-color-primary)]">
              {props.forestTestAcc.toFixed(1)}%
            </div>
          </div>
        </div>
      </div>
    );
  }

  const maxRes = Math.max(0.4, ...props.rounds.map((r) => r.avgAbsResidual));
  return (
    <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">
          梯度提升（Boosting）逐轮错题残差递减条
        </span>
        <span className="font-mono text-[var(--ws-color-primary)] tabular-nums">
          当前第 {props.activeRound} / {props.rounds.length} 轮
        </span>
      </div>

      <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
        {props.rounds.map((r) => {
          const active = r.round === props.activeRound;
          const pct = Math.max(12, Math.round((r.avgAbsResidual / maxRes) * 100));
          return (
            <button
              key={r.round}
              type="button"
              onClick={() => props.onSelectRound?.(r.round)}
              className={cn(
                "flex flex-col items-center rounded-lg border p-1.5 text-xs transition-colors",
                active
                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
              )}
            >
              <div className="flex h-12 w-3 items-end overflow-hidden rounded bg-[var(--ws-color-surface)]">
                <div
                  className="w-full rounded bg-[var(--ws-color-warning)] transition-all"
                  style={{ height: `${pct}%` }}
                />
              </div>
              <span className="mt-1 font-mono text-xs font-semibold tabular-nums text-[var(--ws-color-text)]">
                R{r.round}
              </span>
              <span className="font-mono text-xs text-[var(--ws-color-primary)] tabular-nums">
                {r.testAcc.toFixed(0)}%
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
