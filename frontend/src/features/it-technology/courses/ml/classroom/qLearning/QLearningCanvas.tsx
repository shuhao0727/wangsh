/**
 * 第 9 课《Q-Learning 强化学习》SVG 可视化组件
 *
 * 统一遵守 C1 玉露清岚规范：颜色全部走 --ws-color-* 语义 token，
 * 字号不低于 12px，不写任意 px 布局类，所有坐标由 viewBox 自适应。
 */

import React, { useId, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { MathFormula } from "../../../../classroom/MathFormula";
import {
  Q_ACTIONS,
  type BanditSimulation,
  type QAction,
  type QEpisodeStat,
  type QMazeModel,
  type QMazeRuntime,
  type RewardCurveSpec,
} from "./qLearningEngine";

const MAZE_W = 560;
const MAZE_PAD_X = 10;
const MAZE_TOP = 46;
const MAZE_BOTTOM = 30;

interface MazeGeometry {
  cell: number;
  offsetX: number;
  top: number;
  width: number;
  height: number;
}

function getMazeGeometry(maze: QMazeModel): MazeGeometry {
  const cell = Math.min(58, Math.floor((MAZE_W - MAZE_PAD_X * 2) / maze.nCols));
  const gridW = cell * maze.nCols;
  return {
    cell,
    offsetX: (MAZE_W - gridW) / 2,
    top: MAZE_TOP,
    width: MAZE_W,
    height: MAZE_TOP + cell * maze.nRows + MAZE_BOTTOM,
  };
}

function cellRect(
  maze: QMazeModel,
  geometry: MazeGeometry,
  state: number,
): { x: number; y: number; w: number; h: number } {
  const cell = maze.cells[state];
  return {
    x: geometry.offsetX + (cell?.c ?? 0) * geometry.cell,
    y: geometry.top + (cell?.r ?? 0) * geometry.cell,
    w: geometry.cell,
    h: geometry.cell,
  };
}

function cellCenter(
  maze: QMazeModel,
  geometry: MazeGeometry,
  state: number,
): { x: number; y: number } {
  const rect = cellRect(maze, geometry, state);
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
}

function pathPoints(
  maze: QMazeModel,
  geometry: MazeGeometry,
  path: readonly number[],
): string {
  return path
    .map((state) => {
      const center = cellCenter(maze, geometry, state);
      return `${center.x.toFixed(1)},${center.y.toFixed(1)}`;
    })
    .join(" ");
}

function actionTargetState(
  maze: QMazeModel,
  state: number,
  action: QAction,
): number {
  const cell = maze.cells[state];
  const delta = Q_ACTIONS[action].delta;
  const r = (cell?.r ?? 0) + delta[0];
  const c = (cell?.c ?? 0) + delta[1];
  if (r < 0 || r >= maze.nRows || c < 0 || c >= maze.nCols) return -1;
  return r * maze.nCols + c;
}

interface PolicyArrowProps {
  cx: number;
  cy: number;
  cell: number;
  action: QAction;
  blocked: boolean;
  emphasized: boolean;
  compact?: boolean;
}

const PolicyArrow: React.FC<PolicyArrowProps> = ({
  cx,
  cy,
  cell,
  action,
  blocked,
  emphasized,
  compact = false,
}) => {
  const [dr, dc] = Q_ACTIONS[action].delta;
  const length = cell * (compact ? (emphasized ? 0.23 : 0.19) : emphasized ? 0.32 : 0.27);
  const startX = cx + dc * length * 0.18;
  const startY = cy + dr * length * 0.18;
  const endX = cx + dc * length;
  const endY = cy + dr * length;
  const perpX = -dr;
  const perpY = dc;
  const head = cell * (compact ? 0.08 : 0.09);
  const color = blocked
    ? "var(--ws-color-error)"
    : emphasized
      ? "var(--ws-color-primary)"
      : "var(--ws-color-primary)";
  return (
    <g opacity={blocked ? 0.5 : emphasized ? 1 : 0.9}>
      <line
        x1={startX}
        y1={startY}
        x2={endX}
        y2={endY}
        stroke={color}
        strokeWidth={emphasized ? 2.4 : 1.8}
        strokeLinecap="round"
      />
      <polygon
        points={`${endX + dc * head * 0.9},${endY + dr * head * 0.9} ${
          endX - dc * head * 0.2 + perpX * head * 0.65
        },${endY - dr * head * 0.2 + perpY * head * 0.65} ${
          endX - dc * head * 0.2 - perpX * head * 0.65
        },${endY - dr * head * 0.2 - perpY * head * 0.65}`}
        fill={color}
      />
    </g>
  );
};

function rewardLabel(runtime: QMazeRuntime): {
  goal: string;
  trap: string;
  coin: string;
} {
  return {
    goal: formatSigned(runtime.goalReward),
    trap: formatSigned(runtime.trapReward),
    coin: formatSigned(runtime.coinReward),
  };
}

function formatSigned(value: number): string {
  const rounded = Number(value.toFixed(1));
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}

export interface MazePolicySvgProps {
  maze: QMazeModel;
  title: string;
  subtitle?: string;
  policy?: readonly QAction[];
  values?: readonly number[];
  visits?: readonly number[];
  path?: readonly number[];
  optimalPath?: readonly number[];
  agentState?: number | null;
  agentLabel?: string;
  fog?: ReadonlySet<number>;
  selectedState?: number | null;
  onSelectState?: (state: number) => void;
  showPolicy?: boolean;
  showValues?: boolean;
  showOptimalPath?: boolean;
  overlay?: "none" | "value" | "visits";
  compact?: boolean;
}

export const MazePolicySvg: React.FC<MazePolicySvgProps> = ({
  maze,
  title,
  subtitle,
  policy,
  values,
  visits,
  path,
  optimalPath,
  agentState = null,
  agentLabel = "AI",
  fog,
  selectedState = null,
  onSelectState,
  showPolicy = true,
  showValues = true,
  showOptimalPath = false,
  overlay = "value",
  compact = false,
}) => {
  const titleId = useId();
  const geometry = getMazeGeometry(maze);
  const rewards = rewardLabel(maze.runtime);

  const valueStats = useMemo(() => {
    if (!values) return { maxPos: 0, maxNeg: 0 };
    let maxPos = 0;
    let maxNeg = 0;
    for (const state of maze.cells) {
      if (!state.walkable) continue;
      const value = values[state.index] ?? 0;
      if (value > maxPos) maxPos = value;
      if (value < 0 && -value > maxNeg) maxNeg = -value;
    }
    return { maxPos: Math.max(1e-6, maxPos), maxNeg: Math.max(1e-6, maxNeg) };
  }, [values, maze.cells]);

  const visitMax = useMemo(() => {
    if (!visits) return 1;
    return Math.max(1, ...visits);
  }, [visits]);

  const isHidden = (state: number) => Boolean(fog && !fog.has(state));

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-[var(--ws-color-text)]">{title}</div>
          {subtitle && (
            <p className="m-0 mt-0.5 text-xs leading-relaxed text-[var(--ws-color-text-tertiary)]">
              {subtitle}
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs text-[var(--ws-color-text-tertiary)]">
          <span>每步 {formatSigned(maze.runtime.stepCost)}</span>
          <span>宝藏 {rewards.goal}</span>
          {maze.trapIndices.length > 0 && <span>陷阱 {rewards.trap}</span>}
          {maze.coinIndices.length > 0 && <span>金币 {rewards.coin}</span>}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${geometry.width} ${geometry.height}`}
        role="img"
        aria-labelledby={titleId}
        className={cn("h-auto w-full", compact ? "max-h-72" : "")}
      >
        <title id={titleId}>{title}</title>
        <rect
          x={0}
          y={0}
          width={geometry.width}
          height={geometry.height}
          rx={10}
          fill="var(--ws-color-surface)"
        />

        {maze.cells.map((cell) => {
          const rect = cellRect(maze, geometry, cell.index);
          const hidden = isHidden(cell.index);
          const value = values?.[cell.index] ?? 0;
          let fill = "var(--ws-color-surface)";
          let fillOpacity = 1;
          if (!cell.walkable) {
            fill = "var(--ws-color-surface-3)";
          } else if (hidden) {
            fill = "var(--ws-color-surface-2)";
          } else if (overlay === "value" && values) {
            if (value >= 0 && valueStats.maxPos > 0) {
              fill = "var(--ws-color-primary)";
              fillOpacity = 0.05 + 0.34 * (value / valueStats.maxPos);
            } else if (value < 0) {
              fill = "var(--ws-color-error)";
              fillOpacity = 0.05 + 0.26 * (-value / valueStats.maxNeg);
            }
          } else if (overlay === "visits" && visits) {
            fill = "var(--ws-color-indigo)";
            fillOpacity = 0.03 + 0.32 * ((visits[cell.index] ?? 0) / visitMax);
          } else if (cell.type === "start") {
            fill = "var(--ws-color-primary-soft)";
          } else if (cell.type === "goal") {
            fill = "var(--ws-color-success-soft)";
          } else if (cell.type === "trap") {
            fill = "var(--ws-color-error-soft)";
          } else if (cell.type === "coin") {
            fill = "var(--ws-color-warning-soft)";
          }

          const clickable = Boolean(onSelectState) && !hidden;
          const selected = selectedState === cell.index;
          return (
            <g
              key={cell.index}
              role={clickable ? "button" : undefined}
              tabIndex={clickable ? 0 : undefined}
              aria-label={
                clickable
                  ? `状态 第${cell.r + 1}行 第${cell.c + 1}列`
                  : undefined
              }
              onClick={clickable ? () => onSelectState?.(cell.index) : undefined}
              onKeyDown={
                clickable
                  ? (event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onSelectState?.(cell.index);
                      }
                    }
                  : undefined
              }
              className={clickable ? "cursor-pointer" : undefined}
            >
              <rect
                x={rect.x + 1}
                y={rect.y + 1}
                width={rect.w - 2}
                height={rect.h - 2}
                rx={5}
                fill={fill}
                fillOpacity={fillOpacity}
                stroke={
                  selected
                    ? "var(--ws-color-indigo)"
                    : "var(--ws-color-border-secondary)"
                }
                strokeWidth={selected ? 2.6 : 1}
              />
              {hidden && (
                <circle
                  cx={rect.x + rect.w / 2}
                  cy={rect.y + rect.h / 2}
                  r={2.2}
                  fill="var(--ws-color-text-tertiary)"
                  fillOpacity={0.35}
                />
              )}
              {!hidden && cell.walkable && (
                <>
                  {cell.type === "start" && (
                    <text
                      x={rect.x + rect.w / 2}
                      y={rect.y + rect.h / 2 + 5}
                      textAnchor="middle"
                      fontSize={13}
                      fontWeight={700}
                      fill="var(--ws-color-primary)"
                    >
                      起
                    </text>
                  )}
                  {cell.type === "goal" && (
                    <>
                      <text
                        x={rect.x + rect.w / 2}
                        y={rect.y + rect.h / 2 - 2}
                        textAnchor="middle"
                        fontSize={16}
                        fontWeight={700}
                        fill="var(--ws-color-success)"
                      >
                        ★
                      </text>
                      <text
                        x={rect.x + rect.w / 2}
                        y={rect.y + rect.h - 5}
                        textAnchor="middle"
                        fontSize={12}
                        fill="var(--ws-color-success)"
                      >
                        {rewards.goal}
                      </text>
                    </>
                  )}
                  {cell.type === "trap" && (
                    <>
                      <text
                        x={rect.x + rect.w / 2}
                        y={rect.y + rect.h / 2 - 1}
                        textAnchor="middle"
                        fontSize={13}
                        fontWeight={700}
                        fill="var(--ws-color-error)"
                      >
                        陷
                      </text>
                      <text
                        x={rect.x + rect.w / 2}
                        y={rect.y + rect.h - 5}
                        textAnchor="middle"
                        fontSize={12}
                        fill="var(--ws-color-error)"
                      >
                        {rewards.trap}
                      </text>
                    </>
                  )}
                  {cell.type === "coin" && (
                    <>
                      <circle
                        cx={rect.x + rect.w / 2}
                        cy={rect.y + rect.h / 2 - 3}
                        r={Math.max(5, geometry.cell * 0.12)}
                        fill="var(--ws-color-warning)"
                        fillOpacity={0.85}
                      />
                      <text
                        x={rect.x + rect.w / 2}
                        y={rect.y + rect.h - 5}
                        textAnchor="middle"
                        fontSize={12}
                        fill="var(--ws-color-warning)"
                      >
                        {rewards.coin}
                      </text>
                    </>
                  )}
                  {showValues &&
                    values &&
                    cell.type !== "start" &&
                    cell.type !== "goal" &&
                    cell.type !== "trap" && (
                      <text
                        x={rect.x + 3}
                        y={rect.y + 12}
                        fontSize={12}
                        className="font-mono"
                        fill="var(--ws-color-text-tertiary)"
                        stroke="var(--ws-color-surface)"
                        strokeWidth={2.5}
                        strokeLinejoin="round"
                        paintOrder="stroke"
                      >
                        {value.toFixed(1)}
                      </text>
                    )}
                </>
              )}
            </g>
          );
        })}

        {showOptimalPath && optimalPath && optimalPath.length > 1 && (
          <polyline
            points={pathPoints(maze, geometry, optimalPath)}
            fill="none"
            stroke="var(--ws-color-indigo)"
            strokeWidth={2}
            strokeDasharray="5 5"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.55}
          />
        )}

        {path && path.length > 1 && (
          <polyline
            points={pathPoints(maze, geometry, path)}
            fill="none"
            stroke="var(--ws-color-primary)"
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.55}
          />
        )}

        {showPolicy &&
          policy &&
          maze.cells.map((cell) => {
            if (!cell.walkable || isHidden(cell.index)) return null;
            if (cell.index === maze.goalIndex) return null;
            if (maze.trapIndices.includes(cell.index)) return null;
            const center = cellCenter(maze, geometry, cell.index);
            const hasTopQValue =
              Boolean(showValues && values) &&
              cell.type !== "start" &&
              cell.type !== "goal" &&
              cell.type !== "trap";
            const arrowCy = hasTopQValue
              ? cell.type === "coin"
                ? center.y + geometry.cell * 0.04
                : center.y + geometry.cell * 0.14
              : center.y;
            const action = policy[cell.index] ?? 0;
            const target = actionTargetState(maze, cell.index, action);
            const blocked =
              target < 0 ||
              !maze.cells[target]?.walkable ||
              maze.trapIndices.includes(target);
            return (
              <PolicyArrow
                key={`arrow-${cell.index}`}
                cx={center.x}
                cy={arrowCy}
                cell={geometry.cell}
                action={action}
                blocked={blocked}
                emphasized={selectedState === cell.index}
                compact={hasTopQValue}
              />
            );
          })}

        {agentState !== null && !isHidden(agentState) && (
          <g>
            <circle
              cx={cellCenter(maze, geometry, agentState).x}
              cy={cellCenter(maze, geometry, agentState).y}
              r={Math.max(12, geometry.cell * 0.24)}
              fill="var(--ws-color-warning)"
              stroke="var(--ws-color-surface)"
              strokeWidth={2.5}
            />
            <text
              x={cellCenter(maze, geometry, agentState).x}
              y={cellCenter(maze, geometry, agentState).y + 4}
              textAnchor="middle"
              fontSize={12}
              fontWeight={700}
              fill="var(--ws-color-surface)"
            >
              {agentLabel}
            </text>
          </g>
        )}
      </svg>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--ws-color-text-tertiary)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[var(--ws-color-primary-soft)]" />
          起点
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[var(--ws-color-success-soft)]" />
          宝藏
        </span>
        {maze.trapIndices.length > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--ws-color-error-soft)]" />
            陷阱
          </span>
        )}
        {maze.coinIndices.length > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--ws-color-warning-soft)]" />
            金币
          </span>
        )}
        {showPolicy && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-px w-4 bg-[var(--ws-color-primary)]" />
            当前最优动作
          </span>
        )}
        {showOptimalPath && optimalPath && optimalPath.length > 1 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 border-t border-dashed border-[var(--ws-color-indigo)]" />
            BFS 最短路径
          </span>
        )}
        {overlay === "value" && values && (
          <span>
            绿色越深 = <MathFormula tex="V(s)" /> 越高；红色 = 负价值
          </span>
        )}
        {overlay === "visits" && visits && <span>底色越深 = 访问次数越多</span>}
        {fog && <span>迷雾中只显示已探明区域</span>}
      </div>
    </div>
  );
};

/* ────────────────────────────── 训练曲线 ────────────────────────────── */

interface TrainingCurveSvgProps {
  episodes: readonly QEpisodeStat[];
  title?: string;
  highlightEpisode?: number | null;
}

const CURVE_W = 560;
const CURVE_H = 232;
const CURVE_PAD_L = 46;
const CURVE_PAD_R = 16;
const CURVE_PAD_T = 18;
const CURVE_PAD_B = 34;

function buildMovingAverage(
  values: readonly number[],
  window = 10,
): number[] {
  return values.map((_, index) => {
    const start = Math.max(0, index - window + 1);
    const slice = values.slice(start, index + 1);
    return slice.reduce((sum, v) => sum + v, 0) / slice.length;
  });
}

export const TrainingCurveSvg: React.FC<TrainingCurveSvgProps> = ({
  episodes,
  title = "每回合累计奖励与 10 回合移动平均",
  highlightEpisode = null,
}) => {
  const titleId = useId();
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const rewards = useMemo(() => episodes.map((ep) => ep.reward), [episodes]);
  const moving = useMemo(() => buildMovingAverage(rewards, 10), [rewards]);
  const bounds = useMemo(() => {
    if (rewards.length === 0) return { min: -1, max: 1 };
    const rawMin = Math.min(0, ...rewards);
    const rawMax = Math.max(0, ...rewards);
    const span = Math.max(1, rawMax - rawMin);
    return { min: rawMin - span * 0.08, max: rawMax + span * 0.08 };
  }, [rewards]);
  const innerW = CURVE_W - CURVE_PAD_L - CURVE_PAD_R;
  const innerH = CURVE_H - CURVE_PAD_T - CURVE_PAD_B;
  const xOf = (index: number) =>
    CURVE_PAD_L +
    (episodes.length <= 1 ? innerW / 2 : (index / (episodes.length - 1)) * innerW);
  const yOf = (value: number) =>
    CURVE_PAD_T +
    ((bounds.max - value) / Math.max(1e-9, bounds.max - bounds.min)) * innerH;
  const slotW = episodes.length > 0 ? innerW / episodes.length : innerW;
  const hovered =
    hoverIndex !== null && hoverIndex >= 0 && hoverIndex < episodes.length
      ? episodes[hoverIndex]
      : null;

  const yTicks = [bounds.max, (bounds.max + bounds.min) / 2, bounds.min].map(
    (value) => ({ value, y: yOf(value) }),
  );

  if (episodes.length === 0) {
    return (
      <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-4 text-xs text-[var(--ws-color-text-tertiary)]">
        还没有训练记录，训练后这里会显示每回合奖励曲线。
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-xs font-semibold text-[var(--ws-color-text)]">{title}</div>
        <div className="font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)]">
          {hovered
            ? `第 ${hovered.episode} 回合 · 奖励 ${hovered.reward.toFixed(1)} · ${hovered.steps} 步 · ${hovered.success ? "抵达宝藏" : "未成功"}`
            : `共 ${episodes.length} 回合`}
        </div>
      </div>
      <svg
        viewBox={`0 0 ${CURVE_W} ${CURVE_H}`}
        role="img"
        aria-labelledby={titleId}
        className="h-auto w-full"
      >
        <title id={titleId}>{title}</title>
        <rect
          x={0}
          y={0}
          width={CURVE_W}
          height={CURVE_H}
          rx={8}
          fill="var(--ws-color-surface)"
        />
        {yTicks.map((tick) => (
          <g key={`ytick-${tick.value}`}>
            <line
              x1={CURVE_PAD_L}
              y1={tick.y}
              x2={CURVE_W - CURVE_PAD_R}
              y2={tick.y}
              stroke="var(--ws-color-border-secondary)"
              strokeWidth={1}
            />
            <text
              x={CURVE_PAD_L - 6}
              y={tick.y + 4}
              textAnchor="end"
              fontSize={12}
              fill="var(--ws-color-text-tertiary)"
              className="font-mono"
            >
              {tick.value.toFixed(0)}
            </text>
          </g>
        ))}
        {bounds.min < 0 && bounds.max > 0 && (
          <g>
            <line
              x1={CURVE_PAD_L}
              y1={yOf(0)}
              x2={CURVE_W - CURVE_PAD_R}
              y2={yOf(0)}
              stroke="var(--ws-color-border-strong)"
              strokeWidth={1.2}
              strokeDasharray="4 4"
            />
            <text
              x={CURVE_PAD_L - 6}
              y={yOf(0) + 4}
              textAnchor="end"
              fontSize={12}
              fill="var(--ws-color-text-tertiary)"
              className="font-mono"
            >
              0
            </text>
          </g>
        )}

        {episodes.map((ep, index) => {
          const x = CURVE_PAD_L + index * slotW + slotW * 0.2;
          const barW = Math.max(0.8, slotW * 0.6);
          const y = yOf(ep.reward);
          const zeroY = yOf(0);
          return (
            <rect
              key={`bar-${ep.episode}`}
              x={x}
              y={Math.min(y, zeroY)}
              width={barW}
              height={Math.max(0.8, Math.abs(zeroY - y))}
              fill={
                ep.reward >= 0
                  ? "var(--ws-color-primary)"
                  : "var(--ws-color-error)"
              }
              fillOpacity={0.18}
            >
              <title>
                {`第 ${ep.episode} 回合：奖励 ${ep.reward.toFixed(1)}，${ep.steps} 步，${ep.success ? "成功" : "未成功"}`}
              </title>
            </rect>
          );
        })}

        <polyline
          points={moving
            .map((value, index) => `${xOf(index).toFixed(1)},${yOf(value).toFixed(1)}`)
            .join(" ")}
          fill="none"
          stroke="var(--ws-color-primary)"
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {episodes.map((ep, index) => (
          <rect
            key={`hover-${ep.episode}`}
            x={CURVE_PAD_L + index * slotW}
            y={CURVE_PAD_T}
            width={slotW}
            height={innerH}
            fill="transparent"
            onMouseEnter={() => setHoverIndex(index)}
            onMouseLeave={() => setHoverIndex(null)}
            onFocus={() => setHoverIndex(index)}
            onBlur={() => setHoverIndex(null)}
            tabIndex={-1}
          />
        ))}

        {highlightEpisode !== null && (
          <line
            x1={xOf(
              Math.max(
                0,
                Math.min(episodes.length - 1, highlightEpisode - 1),
              ),
            )}
            y1={CURVE_PAD_T}
            x2={xOf(
              Math.max(
                0,
                Math.min(episodes.length - 1, highlightEpisode - 1),
              ),
            )}
            y2={CURVE_PAD_T + innerH}
            stroke="var(--ws-color-warning)"
            strokeWidth={1.4}
            strokeDasharray="3 3"
          />
        )}

        <text
          x={CURVE_PAD_L}
          y={CURVE_H - 10}
          fontSize={12}
          fill="var(--ws-color-text-tertiary)"
          className="font-mono"
        >
          1
        </text>
        <text
          x={CURVE_W - CURVE_PAD_R}
          y={CURVE_H - 10}
          textAnchor="end"
          fontSize={12}
          fill="var(--ws-color-text-tertiary)"
          className="font-mono"
        >
          {episodes.length}
        </text>
        <text
          x={CURVE_W - CURVE_PAD_R}
          y={CURVE_H - 10}
          dx={-34}
          textAnchor="end"
          fontSize={12}
          fill="var(--ws-color-text-tertiary)"
        >
          回合
        </text>
      </svg>
    </div>
  );
};

/* ────────────────────────────── 老虎机 ε 扫描 ────────────────────────────── */

interface EpsilonScanSvgProps {
  scans: readonly BanditSimulation[];
  selectedEpsilon: number;
  onSelectEpsilon: (epsilon: number) => void;
  pullsPerRun: number;
}

const BANDIT_W = 560;
const BANDIT_H = 246;
const BANDIT_PAD_L = 46;
const BANDIT_PAD_R = 18;
const BANDIT_PAD_T = 30;
const BANDIT_PAD_B = 38;

export const EpsilonScanSvg: React.FC<EpsilonScanSvgProps> = ({
  scans,
  selectedEpsilon,
  onSelectEpsilon,
  pullsPerRun,
}) => {
  const titleId = useId();
  const innerW = BANDIT_W - BANDIT_PAD_L - BANDIT_PAD_R;
  const innerH = BANDIT_H - BANDIT_PAD_T - BANDIT_PAD_B;
  const slotW = innerW / Math.max(1, scans.length);
  const yOf = (value: number) =>
    BANDIT_PAD_T + (1 - value / Math.max(1, pullsPerRun)) * innerH;
  const shareY = (pct: number) => BANDIT_PAD_T + (1 - pct / 100) * innerH;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-xs font-semibold text-[var(--ws-color-text)]">
          双门老虎机：{pullsPerRun} 次拉杆，ε 从 0 扫到 1
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--ws-color-text-tertiary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--ws-color-primary)]" />
            总奖励
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-px w-4 bg-[var(--ws-color-indigo)]" />
            好门被拉比例
          </span>
        </div>
      </div>
      <svg
        viewBox={`0 0 ${BANDIT_W} ${BANDIT_H}`}
        role="img"
        aria-labelledby={titleId}
        className="h-auto w-full"
      >
        <title id={titleId}>ε 探索率扫描：总奖励与好门被拉比例</title>
        <rect
          x={0}
          y={0}
          width={BANDIT_W}
          height={BANDIT_H}
          rx={8}
          fill="var(--ws-color-surface)"
        />
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = BANDIT_PAD_T + ratio * innerH;
          return (
            <g key={`grid-${ratio}`}>
              <line
                x1={BANDIT_PAD_L}
                y1={y}
                x2={BANDIT_W - BANDIT_PAD_R}
                y2={y}
                stroke="var(--ws-color-border-secondary)"
                strokeWidth={1}
              />
              <text
                x={BANDIT_PAD_L - 6}
                y={y + 4}
                textAnchor="end"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
                className="font-mono"
              >
                {Math.round((1 - ratio) * pullsPerRun)}
              </text>
            </g>
          );
        })}
        {[0, 50, 100].map((pct) => (
          <text
            key={`share-${pct}`}
            x={BANDIT_W - BANDIT_PAD_R}
            y={shareY(pct) + 4}
            textAnchor="end"
            fontSize={12}
            fill="var(--ws-color-indigo)"
            className="font-mono"
          >
            {pct}%
          </text>
        ))}

        {scans.map((scan, index) => {
          const selected = Math.abs(scan.epsilon - selectedEpsilon) < 1e-6;
          const x = BANDIT_PAD_L + index * slotW + slotW * 0.18;
          const barW = slotW * 0.5;
          const y = yOf(scan.totalReward);
          return (
            <g
              key={`bandit-${scan.epsilon}`}
              role="button"
              tabIndex={0}
              aria-label={`选择 ε=${scan.epsilon}`}
              onClick={() => onSelectEpsilon(scan.epsilon)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelectEpsilon(scan.epsilon);
                }
              }}
              className="cursor-pointer"
            >
              <rect
                x={BANDIT_PAD_L + index * slotW + 2}
                y={BANDIT_PAD_T}
                width={slotW - 4}
                height={innerH}
                rx={4}
                fill={selected ? "var(--ws-color-primary-soft)" : "transparent"}
              />
              <rect
                x={x}
                y={y}
                width={barW}
                height={Math.max(1, BANDIT_PAD_T + innerH - y)}
                rx={3}
                fill="var(--ws-color-primary)"
                fillOpacity={selected ? 0.95 : 0.34}
              />
              <text
                x={x + barW / 2}
                y={BANDIT_H - 14}
                textAnchor="middle"
                fontSize={12}
                fill={
                  selected
                    ? "var(--ws-color-primary)"
                    : "var(--ws-color-text-tertiary)"
                }
                className="font-mono"
              >
                ε={scan.epsilon}
              </text>
            </g>
          );
        })}

        <polyline
          points={scans
            .map((scan, index) => {
              const cx = BANDIT_PAD_L + index * slotW + slotW / 2;
              return `${cx.toFixed(1)},${shareY(scan.bestArmSharePct).toFixed(1)}`;
            })
            .join(" ")}
          fill="none"
          stroke="var(--ws-color-indigo)"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {scans.map((scan, index) => {
          const cx = BANDIT_PAD_L + index * slotW + slotW / 2;
          return (
            <circle
              key={`share-dot-${scan.epsilon}`}
              cx={cx}
              cy={shareY(scan.bestArmSharePct)}
              r={3.2}
              fill="var(--ws-color-indigo)"
            />
          );
        })}
        {scans.map((scan, index) => {
          const x = BANDIT_PAD_L + index * slotW + slotW * 0.18;
          const barW = slotW * 0.5;
          const y = yOf(scan.totalReward);
          const dotY = shareY(scan.bestArmSharePct);
          const defaultLabelY = y - 6;
          const labelY =
            Math.abs(defaultLabelY - dotY) < 15
              ? Math.max(14, Math.min(y - 6, dotY - 14))
              : defaultLabelY;
          return (
            <text
              key={`bandit-val-${scan.epsilon}`}
              x={x + barW / 2}
              y={labelY}
              textAnchor="middle"
              fontSize={12}
              fill="var(--ws-color-text)"
              stroke="var(--ws-color-surface)"
              strokeWidth={4}
              strokeLinejoin="round"
              paintOrder="stroke"
              className="pointer-events-none font-mono"
            >
              {scan.totalReward}
            </text>
          );
        })}
      </svg>
    </div>
  );
};

/* ────────────────────────────── 折扣视野 ────────────────────────────── */

interface DiscountHorizonSvgProps {
  gamma: number;
  reward?: number;
  maxDistance?: number;
}

const HORIZON_W = 560;
const HORIZON_H = 236;
const HORIZON_PAD_L = 46;
const HORIZON_PAD_R = 18;
const HORIZON_PAD_T = 24;
const HORIZON_PAD_B = 38;

export const DiscountHorizonSvg: React.FC<DiscountHorizonSvgProps> = ({
  gamma,
  reward = 30,
  maxDistance = 12,
}) => {
  const titleId = useId();
  const innerW = HORIZON_W - HORIZON_PAD_L - HORIZON_PAD_R;
  const innerH = HORIZON_H - HORIZON_PAD_T - HORIZON_PAD_B;
  const slotW = innerW / (maxDistance + 1);
  const values = Array.from({ length: maxDistance + 1 }, (_, k) => ({
    k,
    value: reward * Math.pow(Math.max(0, gamma), k),
  }));
  const yOf = (value: number) =>
    HORIZON_PAD_T + (1 - value / Math.max(1e-6, reward)) * innerH;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-xs font-semibold text-[var(--ws-color-text)]">
          <MathFormula tex={`\\gamma = ${gamma.toFixed(2)}`} /> 时，{maxDistance} 步外的宝藏今天还值多少？
        </div>
        <div className="font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)]">
          有效视野{" "}
          <MathFormula
            tex={
              gamma >= 0.995
                ? String.raw`\approx \infty`
                : `\\approx ${(1 / (1 - gamma)).toFixed(1)}`
            }
          />{" "}
          步
        </div>
      </div>
      <svg
        viewBox={`0 0 ${HORIZON_W} ${HORIZON_H}`}
        role="img"
        aria-labelledby={titleId}
        className="h-auto w-full"
      >
        <title id={titleId}>折扣因子与未来奖励视野</title>
        <rect
          x={0}
          y={0}
          width={HORIZON_W}
          height={HORIZON_H}
          rx={8}
          fill="var(--ws-color-surface)"
        />
        {[0, 0.5, 1].map((ratio) => {
          const value = reward * ratio;
          const y = yOf(value);
          return (
            <g key={`hgrid-${ratio}`}>
              <line
                x1={HORIZON_PAD_L}
                y1={y}
                x2={HORIZON_W - HORIZON_PAD_R}
                y2={y}
                stroke="var(--ws-color-border-secondary)"
                strokeWidth={1}
              />
              <text
                x={HORIZON_PAD_L - 6}
                y={y + 4}
                textAnchor="end"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
                className="font-mono"
              >
                {value.toFixed(0)}
              </text>
            </g>
          );
        })}

        {values.map(({ k, value }) => {
          const x = HORIZON_PAD_L + k * slotW + slotW * 0.2;
          const w = slotW * 0.6;
          const y = yOf(value);
          const height = Math.max(1, HORIZON_PAD_T + innerH - y);
          return (
            <g key={`dist-${k}`}>
              <rect
                x={x}
                y={y}
                width={w}
                height={height}
                rx={2.5}
                fill="var(--ws-color-primary)"
                fillOpacity={0.2 + 0.7 * (value / Math.max(1e-6, reward))}
              />
              {k % 2 === 0 && (
                <text
                  x={x + w / 2}
                  y={y - 4}
                  textAnchor="middle"
                  fontSize={12}
                  fill="var(--ws-color-text-secondary)"
                  className="font-mono"
                >
                  {value.toFixed(1)}
                </text>
              )}
              {k % 3 === 0 && (
                <text
                  x={x + w / 2}
                  y={HORIZON_H - 12}
                  textAnchor="middle"
                  fontSize={12}
                  fill="var(--ws-color-text-tertiary)"
                  className="font-mono"
                >
                  {k}步
                </text>
              )}
            </g>
          );
        })}
        <line
          x1={HORIZON_PAD_L}
          y1={yOf(reward * 0.1)}
          x2={HORIZON_W - HORIZON_PAD_R}
          y2={yOf(reward * 0.1)}
          stroke="var(--ws-color-warning)"
          strokeWidth={1.2}
          strokeDasharray="4 4"
        />
        <text
          x={HORIZON_W - HORIZON_PAD_R}
          y={HORIZON_PAD_T + 12}
          textAnchor="end"
          fontSize={12}
          fill="var(--ws-color-warning)"
        >
          虚线 = 只剩 10% 价值
        </text>
      </svg>
    </div>
  );
};

/* ────────────────────────────── 奖励设计曲线 ────────────────────────────── */

interface RewardDesignCurveSvgProps {
  curves: readonly RewardCurveSpec[];
  horizon?: number;
}

const REWARD_W = 560;
const REWARD_H = 250;
const REWARD_PAD_L = 50;
const REWARD_PAD_R = 34;
const REWARD_PAD_T = 20;
const REWARD_PAD_B = 40;

const CURVE_COLORS: Record<RewardCurveSpec["color"], string> = {
  error: "var(--ws-color-error)",
  warning: "var(--ws-color-warning)",
  success: "var(--ws-color-success)",
};

export const RewardDesignCurveSvg: React.FC<RewardDesignCurveSvgProps> = ({
  curves,
  horizon = 40,
}) => {
  const titleId = useId();
  const innerW = REWARD_W - REWARD_PAD_L - REWARD_PAD_R;
  const innerH = REWARD_H - REWARD_PAD_T - REWARD_PAD_B;
  const yMin = -60;
  const yMax = 100;
  const xOf = (step: number) =>
    REWARD_PAD_L +
    (Math.min(horizon, Math.max(0, step)) / Math.max(1, horizon)) * innerW;
  const yOf = (value: number) =>
    REWARD_PAD_T +
    ((yMax - Math.min(yMax, Math.max(yMin, value))) / (yMax - yMin)) * innerH;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-xs font-semibold text-[var(--ws-color-text)]">
          40 步累计回报：刷币路线 vs 寻宝路线
        </div>
      </div>
      <svg
        viewBox={`0 0 ${REWARD_W} ${REWARD_H}`}
        role="img"
        aria-labelledby={titleId}
        className="h-auto w-full"
      >
        <title id={titleId}>奖励设计曲线对比</title>
        <rect
          x={0}
          y={0}
          width={REWARD_W}
          height={REWARD_H}
          rx={8}
          fill="var(--ws-color-surface)"
        />
        {[-50, 0, 50, 100].map((value) => (
          <g key={`rgrid-${value}`}>
            <line
              x1={REWARD_PAD_L}
              y1={yOf(value)}
              x2={REWARD_W - REWARD_PAD_R}
              y2={yOf(value)}
              stroke={
                value === 0
                  ? "var(--ws-color-border-strong)"
                  : "var(--ws-color-border-secondary)"
              }
              strokeWidth={value === 0 ? 1.2 : 1}
            />
            <text
              x={REWARD_PAD_L - 6}
              y={yOf(value) + 4}
              textAnchor="end"
              fontSize={12}
              fill="var(--ws-color-text-tertiary)"
              className="font-mono"
            >
              {value}
            </text>
          </g>
        ))}
        {[0, 10, 20, 30, 40].map((step) => (
          <text
            key={`rx-${step}`}
            x={xOf(step)}
            y={REWARD_H - 12}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
            className="font-mono"
          >
            {step}
          </text>
        ))}
        <text
          x={xOf(horizon) + 14}
          y={REWARD_H - 12}
          textAnchor="start"
          fontSize={12}
          fill="var(--ws-color-text-tertiary)"
        >
          步
        </text>

        {curves.map((curve) => (
          <polyline
            key={curve.id}
            points={curve.points
              .map(
                (point) =>
                  `${xOf(point.step).toFixed(1)},${yOf(point.cumulative).toFixed(1)}`,
              )
              .join(" ")}
            fill="none"
            stroke={CURVE_COLORS[curve.color]}
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <title>{curve.label}</title>
          </polyline>
        ))}
      </svg>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--ws-color-text-secondary)]">
        {curves.map((curve) => (
          <span key={curve.id} className="inline-flex items-center gap-1.5">
            <span
              className="h-0.5 w-5 rounded-full"
              style={{ backgroundColor: CURVE_COLORS[curve.color] }}
            />
            {curve.label}
          </span>
        ))}
      </div>
    </div>
  );
};