/**
 * 第 11 课《典型算法竞技场》SVG 可视化组件
 *
 * 决策边界、数据集散点、算法缩略图与交叉验证柱状图。
 * 颜色使用 C1 语义 token；字号不低于 12px；布局由 viewBox 自适应。
 */

import React, { useId } from "react";
import { cn } from "@/lib/utils";
import { MathFormula } from "../../../../classroom/MathFormula";
import {
  ARENA_ALGORITHM_META,
  type ArenaCrossValidation,
  type ArenaDataset,
  type ArenaModelResult,
} from "./arenaEngine";

const PLOT_W = 560;
const PLOT_H = 430;
const PAD_L = 44;
const PAD_R = 18;
const PAD_T = 38;
const PAD_B = 38;

function mapX(dataset: ArenaDataset, x: number): number {
  return (
    PAD_L +
    ((x - dataset.bounds.minX) /
      Math.max(1e-9, dataset.bounds.maxX - dataset.bounds.minX)) *
      (PLOT_W - PAD_L - PAD_R)
  );
}

function mapY(dataset: ArenaDataset, y: number): number {
  return (
    PAD_T +
    ((dataset.bounds.maxY - y) /
      Math.max(1e-9, dataset.bounds.maxY - dataset.bounds.minY)) *
      (PLOT_H - PAD_T - PAD_B)
  );
}

interface ArenaBoundarySvgProps {
  dataset: ArenaDataset;
  result: ArenaModelResult;
  title?: string;
  subtitle?: string;
  showPoints?: boolean;
}

export const ArenaBoundarySvg: React.FC<ArenaBoundarySvgProps> = ({
  dataset,
  result,
  title = "决策边界与测试点",
  subtitle,
  showPoints = true,
}) => {
  const titleId = useId();
  const plotW = PLOT_W - PAD_L - PAD_R;
  const plotH = PLOT_H - PAD_T - PAD_B;
  const cellW = plotW / result.gridSize;
  const cellH = plotH / result.gridSize;
  const predictAt = (x: number, y: number): 0 | 1 => {
    const col = Math.min(
      result.gridSize - 1,
      Math.max(
        0,
        Math.floor(
          ((x - dataset.bounds.minX) /
            Math.max(1e-9, dataset.bounds.maxX - dataset.bounds.minX)) *
            result.gridSize,
        ),
      ),
    );
    const row = Math.min(
      result.gridSize - 1,
      Math.max(
        0,
        Math.floor(
          ((dataset.bounds.maxY - y) /
            Math.max(1e-9, dataset.bounds.maxY - dataset.bounds.minY)) *
            result.gridSize,
        ),
      ),
    );
    return result.boundary[row * result.gridSize + col] === 1 ? 1 : 0;
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-sm font-semibold text-[var(--ws-color-text)]">{title}</div>
          <p className="m-0 mt-0.5 text-xs text-[var(--ws-color-text-tertiary)]">
            {subtitle ?? `${dataset.name} · ${result.label}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 font-mono text-xs tabular-nums">
          <span className="rounded bg-[var(--ws-color-surface-2)] px-2 py-1">
            Acc {result.metrics.accuracy.toFixed(1)}%
          </span>
          <span className="rounded bg-[var(--ws-color-surface-2)] px-2 py-1">
            F1 {result.metrics.f1.toFixed(1)}%
          </span>
          <span className="rounded bg-[var(--ws-color-surface-2)] px-2 py-1 text-[var(--ws-color-text-tertiary)]">
            训练 {result.metrics.trainAccuracy.toFixed(0)}% / 测试 {result.metrics.accuracy.toFixed(0)}%
          </span>
        </div>
      </div>
      <svg
        viewBox={`0 0 ${PLOT_W} ${PLOT_H}`}
        role="img"
        aria-labelledby={titleId}
        className="h-auto w-full"
      >
        <title id={titleId}>{title}</title>
        <rect
          x={PAD_L}
          y={PAD_T}
          width={plotW}
          height={plotH}
          rx={6}
          fill="var(--ws-color-surface)"
          stroke="var(--ws-color-border-secondary)"
        />
        {result.boundary.map((value, index) => {
          const row = Math.floor(index / result.gridSize);
          const col = index % result.gridSize;
          return (
            <rect
              key={`cell-${index}`}
              x={PAD_L + col * cellW}
              y={PAD_T + row * cellH}
              width={cellW + 0.35}
              height={cellH + 0.35}
              fill={
                value === 1
                  ? "var(--ws-color-warning)"
                  : "var(--ws-color-primary)"
              }
              fillOpacity={0.16}
            />
          );
        })}

        {showPoints &&
          dataset.points.map((point) => {
            const predicted = predictAt(point.x, point.y);
            const wrong = predicted !== point.label;
            const testPoint = point.split === "test";
            const color =
              point.label === 1
                ? "var(--ws-color-warning)"
                : "var(--ws-color-primary)";
            return (
              <g key={point.id}>
                <circle
                  cx={mapX(dataset, point.x)}
                  cy={mapY(dataset, point.y)}
                  r={testPoint ? 3.6 : 3.2}
                  fill={testPoint ? "var(--ws-color-surface)" : color}
                  fillOpacity={testPoint ? 1 : 0.82}
                  stroke={wrong ? "var(--ws-color-error)" : color}
                  strokeWidth={wrong ? 2.2 : 1.2}
                />
                <title>
                  {`${point.split === "train" ? "训练" : "测试"}点 · 真实 ${point.label} · 预测 ${predicted}${wrong ? " · 分错" : ""}`}
                </title>
              </g>
            );
          })}

        <text
          x={PAD_L}
          y={PLOT_H - 16}
          fontSize={12}
          className="font-mono tabular-nums"
          fill="var(--ws-color-text-tertiary)"
        >
          {dataset.shortName} · 训练 {dataset.trainCount} / 测试 {dataset.testCount}
        </text>
        <text
          x={PLOT_W - PAD_R}
          y={PLOT_H - 16}
          textAnchor="end"
          fontSize={12}
          className="font-mono tabular-nums"
          fill="var(--ws-color-text-tertiary)"
        >
          {ARENA_ALGORITHM_META[result.algorithm].short} · K/深度/γ 参数已生效
        </text>
      </svg>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--ws-color-text-tertiary)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--ws-color-primary)]" />
          类别 0（训练实心 / 测试空心）
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--ws-color-warning)]" />
          类别 1
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border-2 border-[var(--ws-color-error)] bg-[var(--ws-color-surface)]" />
          红圈 = 分错
        </span>
      </div>
    </div>
  );
};

/* ────────────────────────────── 缩略图 ────────────────────────────── */

const THUMB_W = 250;
const THUMB_H = 168;
const THUMB_PAD = 8;

interface ArenaThumbnailSvgProps {
  dataset: ArenaDataset;
  result: ArenaModelResult;
  selected?: boolean;
}

export const ArenaThumbnailSvg: React.FC<ArenaThumbnailSvgProps> = ({
  dataset,
  result,
  selected = false,
}) => {
  const titleId = useId();
  const plotW = THUMB_W - THUMB_PAD * 2;
  const plotH = THUMB_H - THUMB_PAD * 2;
  const cellW = plotW / result.gridSize;
  const cellH = plotH / result.gridSize;
  return (
    <svg
      viewBox={`0 0 ${THUMB_W} ${THUMB_H}`}
      role="img"
      aria-labelledby={titleId}
      className={cn("h-auto w-full rounded-md", selected ? "ring-2 ring-[var(--ws-color-primary)]" : "")}
    >
      <title id={titleId}>{`${result.label} 在 ${dataset.shortName} 上的决策边界`}</title>
      <rect
        x={0}
        y={0}
        width={THUMB_W}
        height={THUMB_H}
        rx={6}
        fill="var(--ws-color-surface)"
      />
      {result.boundary.map((value, index) => {
        const row = Math.floor(index / result.gridSize);
        const col = index % result.gridSize;
        return (
          <rect
            key={`thumb-${index}`}
            x={THUMB_PAD + col * cellW}
            y={THUMB_PAD + row * cellH}
            width={cellW + 0.4}
            height={cellH + 0.4}
            fill={
              value === 1
                ? "var(--ws-color-warning)"
                : "var(--ws-color-primary)"
            }
            fillOpacity={0.2}
          />
        );
      })}
      {dataset.points.map((point) => {
        const x =
          THUMB_PAD +
          ((point.x - dataset.bounds.minX) /
            Math.max(1e-9, dataset.bounds.maxX - dataset.bounds.minX)) *
            plotW;
        const y =
          THUMB_PAD +
          ((dataset.bounds.maxY - point.y) /
            Math.max(1e-9, dataset.bounds.maxY - dataset.bounds.minY)) *
            plotH;
        return (
          <circle
            key={`thumb-pt-${point.id}`}
            cx={x}
            cy={y}
            r={1.8}
            fill={
              point.label === 1
                ? "var(--ws-color-warning)"
                : "var(--ws-color-primary)"
            }
            fillOpacity={0.75}
          />
        );
      })}
    </svg>
  );
};

/* ────────────────────────────── 数据集散点 ────────────────────────────── */

interface DatasetMiniSvgProps {
  dataset: ArenaDataset;
  title?: string;
}

export const DatasetMiniSvg: React.FC<DatasetMiniSvgProps> = ({
  dataset,
  title,
}) => {
  const titleId = useId();
  return (
    <div className="space-y-1">
      {title && (
        <div className="text-xs font-semibold text-[var(--ws-color-text)]">{title}</div>
      )}
      <svg
        viewBox={`0 0 ${THUMB_W} ${THUMB_H}`}
        role="img"
        aria-labelledby={titleId}
        className="h-auto w-full rounded-md"
      >
        <title id={titleId}>{title ?? dataset.name}</title>
        <rect
          x={0}
          y={0}
          width={THUMB_W}
          height={THUMB_H}
          rx={6}
          fill="var(--ws-color-surface-2)"
        />
        {dataset.points.map((point) => {
          const x =
            THUMB_PAD +
            ((point.x - dataset.bounds.minX) /
              Math.max(1e-9, dataset.bounds.maxX - dataset.bounds.minX)) *
              (THUMB_W - THUMB_PAD * 2);
          const y =
            THUMB_PAD +
            ((dataset.bounds.maxY - point.y) /
              Math.max(1e-9, dataset.bounds.maxY - dataset.bounds.minY)) *
              (THUMB_H - THUMB_PAD * 2);
          return (
            <circle
              key={`mini-${point.id}`}
              cx={x}
              cy={y}
              r={2.2}
              fill={
                point.label === 1
                  ? "var(--ws-color-warning)"
                  : "var(--ws-color-primary)"
              }
              fillOpacity={0.82}
            />
          );
        })}
      </svg>
    </div>
  );
};

/* ────────────────────────────── 交叉验证 ────────────────────────────── */

interface CrossValidationBarsSvgProps {
  cv: ArenaCrossValidation;
}

const CV_W = 540;
const CV_H = 240;
const CV_PAD_L = 46;
const CV_PAD_R = 18;
const CV_PAD_T = 26;
const CV_PAD_B = 42;

export const CrossValidationBarsSvg: React.FC<CrossValidationBarsSvgProps> = ({
  cv,
}) => {
  const titleId = useId();
  const innerW = CV_W - CV_PAD_L - CV_PAD_R;
  const innerH = CV_H - CV_PAD_T - CV_PAD_B;
  const slotW = innerW / Math.max(1, cv.folds.length);
  const yOf = (value: number) =>
    CV_PAD_T + (1 - Math.max(0, Math.min(100, value)) / 100) * innerH;
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-xs font-semibold text-[var(--ws-color-text)]">
          5 折交叉验证：各折验证准确率
        </div>
        <div className="font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)]">
          均值{" "}
          <MathFormula
            tex={`\\bar{s} = ${cv.meanAccuracy.toFixed(1)}\\% \\pm ${cv.stdAccuracy.toFixed(1)}\\%`}
          />{" "}
          · 平均 <MathFormula tex="F_1" /> {cv.meanF1.toFixed(1)}%
        </div>
      </div>
      <svg
        viewBox={`0 0 ${CV_W} ${CV_H}`}
        role="img"
        aria-labelledby={titleId}
        className="h-auto w-full"
      >
        <title id={titleId}>五折交叉验证各折准确率</title>
        <rect
          x={0}
          y={0}
          width={CV_W}
          height={CV_H}
          rx={8}
          fill="var(--ws-color-surface)"
        />
        {[0, 25, 50, 75, 100].map((tick) => (
          <g key={`cv-tick-${tick}`}>
            <line
              x1={CV_PAD_L}
              y1={yOf(tick)}
              x2={CV_W - CV_PAD_R}
              y2={yOf(tick)}
              stroke="var(--ws-color-border-secondary)"
            />
            <text
              x={CV_PAD_L - 6}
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
        <rect
          x={CV_PAD_L}
          y={yOf(cv.meanAccuracy + cv.stdAccuracy)}
          width={innerW}
          height={Math.max(
            1,
            yOf(cv.meanAccuracy - cv.stdAccuracy) -
              yOf(cv.meanAccuracy + cv.stdAccuracy),
          )}
          fill="var(--ws-color-primary)"
          fillOpacity={0.08}
        />
        <line
          x1={CV_PAD_L}
          y1={yOf(cv.meanAccuracy)}
          x2={CV_W - CV_PAD_R}
          y2={yOf(cv.meanAccuracy)}
          stroke="var(--ws-color-primary)"
          strokeWidth={1.6}
          strokeDasharray="5 4"
        />
        {cv.folds.map((fold, index) => {
          const x = CV_PAD_L + index * slotW + slotW * 0.2;
          const barW = slotW * 0.56;
          const y = yOf(fold.accuracy);
          return (
            <g key={`cv-fold-${fold.fold}`}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={Math.max(1, CV_PAD_T + innerH - y)}
                rx={3}
                fill="var(--ws-color-primary)"
                fillOpacity={0.72}
              >
                <title>{`第 ${fold.fold} 折：Acc ${fold.accuracy.toFixed(1)}% · F1 ${fold.f1.toFixed(1)}%`}</title>
              </rect>
              <text
                x={x + barW / 2}
                y={y - 5}
                textAnchor="middle"
                fontSize={12}
                fill="var(--ws-color-text-secondary)"
                className="font-mono"
              >
                {fold.accuracy.toFixed(0)}
              </text>
              <text
                x={x + barW / 2}
                y={CV_H - 14}
                textAnchor="middle"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
              >
                折 {fold.fold}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};