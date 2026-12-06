import React, { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { MathFormula } from "../../../../classroom/MathFormula";
import type {
  AlphaSweepPoint,
  BayesianStepPoint,
  BayesianStepTrace,
  CorpusEvalResult,
  LexiconWordStat,
} from "./naiveBayesEngine";

const TRAJ_W = 580;
const TRAJ_H = 260;
const TRAJ_X0 = 52;
const TRAJ_X1 = 24;
const TRAJ_Y0 = 22;
const TRAJ_Y1 = 50;

const ALPHA_W = 560;
const ALPHA_H = 250;
const ALPHA_X0 = 52;
const ALPHA_X1 = 24;
const ALPHA_Y0 = 22;
const ALPHA_Y1 = 44;

const LEX_W = 580;
const LEX_ROW_H = 24;
const LEX_PAD_Y = 34;

function mapTrajX(idx: number, totalSteps: number): number {
  const denom = Math.max(1, totalSteps - 1);
  return TRAJ_X0 + (idx / denom) * (TRAJ_W - TRAJ_X0 - TRAJ_X1);
}

function mapTrajY(pct: number): number {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    TRAJ_H -
    TRAJ_Y1 -
    (clamped / 100) * (TRAJ_H - TRAJ_Y0 - TRAJ_Y1)
  );
}

function mapAlphaX(idx: number, len: number): number {
  const denom = Math.max(1, len - 1);
  return ALPHA_X0 + (idx / denom) * (ALPHA_W - ALPHA_X0 - ALPHA_X1);
}

function mapAlphaY(pct: number): number {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    ALPHA_H -
    ALPHA_Y1 -
    (clamped / 100) * (ALPHA_H - ALPHA_Y0 - ALPHA_Y1)
  );
}

interface BayesianTrajectorySvgProps {
  trace: BayesianStepTrace;
  threshold?: number;
  visibleSteps?: number;
  title?: string;
}

export const BayesianTrajectorySvg: React.FC<BayesianTrajectorySvgProps> = ({
  trace,
  threshold = 0.5,
  visibleSteps,
  title = "逐词贝叶斯后验信念演化轨迹",
}) => {
  const [hoveredStep, setHoveredStep] = useState<BayesianStepPoint | null>(null);

  const allSteps = trace.steps;
  const shownCount =
    visibleSteps !== undefined
      ? Math.max(1, Math.min(allSteps.length, visibleSteps))
      : allSteps.length;
  const activeSteps = useMemo(
    () => allSteps.slice(0, shownCount),
    [allSteps, shownCount],
  );
  const totalCount = allSteps.length;
  const thresholdPct = Math.max(1, Math.min(99, threshold * 100));

  const linePath = useMemo(
    () =>
      activeSteps
        .map(
          (pt, idx) =>
            `${idx === 0 ? "M" : "L"}${mapTrajX(idx, totalCount).toFixed(1)},${mapTrajY(pt.cumulativeSpamProb).toFixed(1)}`,
        )
        .join(" "),
    [activeSteps, totalCount],
  );

  const lastPoint = activeSteps[activeSteps.length - 1];
  const displayStep = hoveredStep ?? lastPoint;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">{title}</span>
        {lastPoint && (
          <span className="font-mono tabular-nums text-[var(--ws-color-primary)]">
            当前第 {activeSteps.length - 1}/{Math.max(0, totalCount - 1)} 词 · 后验{" "}
            {lastPoint.cumulativeSpamProb.toFixed(1)}%
          </span>
        )}
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${TRAJ_W} ${TRAJ_H}`}
          className="block w-full select-none"
          role="img"
          aria-label="逐词贝叶斯后验概率演化折线图"
        >
          {/* 上方拦截区与下方放行区底色 */}
          <rect
            x={TRAJ_X0}
            y={TRAJ_Y0}
            width={TRAJ_W - TRAJ_X0 - TRAJ_X1}
            height={Math.max(0, mapTrajY(thresholdPct) - TRAJ_Y0)}
            fill="var(--ws-color-error)"
            fillOpacity={0.05}
          />
          <rect
            x={TRAJ_X0}
            y={mapTrajY(thresholdPct)}
            width={TRAJ_W - TRAJ_X0 - TRAJ_X1}
            height={Math.max(0, mapTrajY(0) - mapTrajY(thresholdPct))}
            fill="var(--ws-color-success)"
            fillOpacity={0.05}
          />

          {/* 水平网格 */}
          {[0, 25, 50, 75, 100].map((pct) => (
            <g key={`ty-${pct}`}>
              <line
                x1={TRAJ_X0}
                y1={mapTrajY(pct)}
                x2={TRAJ_W - TRAJ_X1}
                y2={mapTrajY(pct)}
                stroke="var(--ws-color-border-secondary)"
                strokeWidth={1}
              />
              <text
                x={TRAJ_X0 - 8}
                y={mapTrajY(pct) + 4}
                textAnchor="end"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
              >
                {pct}%
              </text>
            </g>
          ))}

          {/* 拦截阈值线 */}
          <line
            x1={TRAJ_X0}
            y1={mapTrajY(thresholdPct)}
            x2={TRAJ_W - TRAJ_X1}
            y2={mapTrajY(thresholdPct)}
            stroke="var(--ws-color-warning)"
            strokeWidth={1.6}
            strokeDasharray="6 4"
          />
          <text
            x={TRAJ_W - TRAJ_X1 - 6}
            y={Math.max(TRAJ_Y0 + 13, mapTrajY(thresholdPct) - 6)}
            textAnchor="end"
            fontSize={12}
            fontWeight={600}
            fill="var(--ws-color-warning)"
          >
            拦截线 {thresholdPct.toFixed(0)}%
          </text>

          {/* 轨迹折线 */}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="var(--ws-color-primary)"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* X 轴词标签（过多词时抽稀展示，防止拥挤） */}
          {allSteps.map((pt, idx) => {
            const stride = totalCount > 12 ? 2 : 1;
            const showLabel =
              idx === 0 || idx === totalCount - 1 || idx % stride === 0;
            const cx = mapTrajX(idx, totalCount);
            const active = idx < activeSteps.length;
            const cy = mapTrajY(pt.cumulativeSpamProb);
            const isHovered = hoveredStep?.stepIndex === pt.stepIndex;

            return (
              <g
                key={`${pt.stepIndex}-${pt.token}`}
                onMouseEnter={() => setHoveredStep(pt)}
                onMouseLeave={() => setHoveredStep(null)}
                className="cursor-pointer"
              >
                <line
                  x1={cx}
                  y1={TRAJ_Y0}
                  x2={cx}
                  y2={TRAJ_H - TRAJ_Y1}
                  stroke="var(--ws-color-border-secondary)"
                  strokeWidth={1}
                  strokeOpacity={0.5}
                />

                {showLabel && (
                  <text
                    x={cx}
                    y={TRAJ_H - TRAJ_Y1 + 17}
                    textAnchor="middle"
                    fontSize={12}
                    fill={
                      active
                        ? "var(--ws-color-text-secondary)"
                        : "var(--ws-color-text-tertiary)"
                    }
                  >
                    {pt.token.length > 4 ? `${pt.token.slice(0, 3)}..` : pt.token}
                  </text>
                )}

                {active &&
                  (pt.zeroCollapsed ? (
                    <>
                      <circle
                        cx={cx}
                        cy={cy}
                        r={10}
                        fill="var(--ws-color-error)"
                        fillOpacity={0.2}
                      />
                      <polygon
                        points={`${cx},${cy - 7} ${cx + 7},${cy} ${cx},${cy + 7} ${cx - 7},${cy}`}
                        fill="var(--ws-color-error)"
                        stroke="var(--ws-color-surface)"
                        strokeWidth={1.6}
                      />
                    </>
                  ) : (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isHovered ? 6.5 : 4.8}
                      fill={
                        idx === 0
                          ? "var(--ws-color-indigo)"
                          : pt.logOdds > 0.05
                            ? "var(--ws-color-error)"
                            : pt.logOdds < -0.05
                              ? "var(--ws-color-success)"
                              : "var(--ws-color-primary)"
                      }
                      stroke="var(--ws-color-surface)"
                      strokeWidth={1.5}
                    />
                  ))}
              </g>
            );
          })}

          <text
            x={(TRAJ_X0 + TRAJ_W - TRAJ_X1) / 2}
            y={TRAJ_H - 6}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            先验起点 → 逐词投票推进（红点=推向诈骗 · 绿点=推向正常 · 红菱形=零概率断崖）
          </text>
        </svg>
      </div>

      {/* 原始连乘下溢 vs 对数累加对比条 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 font-mono text-xs tabular-nums">
        <span className="text-[var(--ws-color-text-secondary)]">
          {displayStep ? (
            <>
              步骤 #{displayStep.stepIndex}「
              <strong className="text-[var(--ws-color-text)]">{displayStep.token}</strong>
              」→ 后验{" "}
              <strong className="text-[var(--ws-color-primary)]">
                {displayStep.cumulativeSpamProb.toFixed(1)}%
              </strong>
              {displayStep.stepIndex > 0 &&
                ` (Δlog=${displayStep.logOdds > 0 ? "+" : ""}${displayStep.logOdds.toFixed(2)})`}
            </>
          ) : (
            "暂无词条"
          )}
        </span>
        <span className="text-[var(--ws-color-text-tertiary)]">
          直接连乘={trace.finalRawSpamProd.toExponential(1)} / {trace.finalRawHamProd.toExponential(1)}{" "}
          · 对数差={trace.finalLogDiff >= 0 ? "+" : ""}
          {trace.finalLogDiff.toFixed(2)}
        </span>
      </div>
    </div>
  );
};

interface LexiconOddsSvgProps {
  words: LexiconWordStat[];
  title?: string;
}

export const LexiconOddsSvg: React.FC<LexiconOddsSvgProps> = ({
  words,
  title = "词库极性光谱（P(词|诈骗) vs P(词|正常) 对数赔率）",
}) => {
  const [hoveredWord, setHoveredWord] = useState<LexiconWordStat | null>(null);

  const ranked = useMemo(() => {
    const spamTop = [...words]
      .filter((w) => w.logOdds > 0.15)
      .sort((a, b) => b.logOdds - a.logOdds)
      .slice(0, 6);
    const hamTop = [...words]
      .filter((w) => w.logOdds < -0.15)
      .sort((a, b) => a.logOdds - b.logOdds)
      .slice(0, 6);
    const neutralMid = [...words]
      .filter((w) => Math.abs(w.logOdds) <= 0.15)
      .slice(0, 2);
    return [...spamTop, ...neutralMid, ...hamTop];
  }, [words]);

  const svgH = Math.max(180, LEX_PAD_Y * 2 + ranked.length * LEX_ROW_H);
  const centerX = 320;
  const maxBarW = 190;
  const maxOdds = Math.max(
    1.5,
    ...ranked.map((w) => Math.abs(w.logOdds)),
  );

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">{title}</span>
        <span className="font-mono text-[var(--ws-color-text-tertiary)] tabular-nums">
          共统计 {words.length} 个去重词条
        </span>
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${LEX_W} ${svgH}`}
          className="block w-full select-none"
          role="img"
          aria-label="词库对数赔率红绿极性光谱图"
        >
          <text
            x={centerX - 12}
            y={20}
            textAnchor="end"
            fontSize={12}
            fontWeight={600}
            fill="var(--ws-color-success)"
          >
            ← 偏向正常校园通知
          </text>
          <text
            x={centerX + 12}
            y={20}
            textAnchor="start"
            fontSize={12}
            fontWeight={600}
            fill="var(--ws-color-error)"
          >
            偏向诈骗高危 →
          </text>
          <line
            x1={centerX}
            y1={28}
            x2={centerX}
            y2={svgH - 16}
            stroke="var(--ws-color-border-strong)"
            strokeWidth={1.2}
          />

          {ranked.map((item, idx) => {
            const y = LEX_PAD_Y + idx * LEX_ROW_H;
            const barW = Math.max(4, (Math.abs(item.logOdds) / maxOdds) * maxBarW);
            const isSpam = item.logOdds > 0.15;
            const isHam = item.logOdds < -0.15;
            const barX = isSpam ? centerX + 2 : isHam ? centerX - 2 - barW : centerX - 3;
            const isHovered = hoveredWord?.word === item.word;

            return (
              <g
                key={item.word}
                onMouseEnter={() => setHoveredWord(item)}
                onMouseLeave={() => setHoveredWord(null)}
                className="cursor-pointer"
              >
                <rect
                  x={12}
                  y={y}
                  width={LEX_W - 24}
                  height={LEX_ROW_H - 2}
                  rx={4}
                  fill={isHovered ? "var(--ws-color-surface-2)" : "transparent"}
                />
                <text
                  x={116}
                  y={y + 15}
                  textAnchor="end"
                  fontSize={12}
                  fontWeight={isHovered ? 700 : 500}
                  fill="var(--ws-color-text)"
                >
                  {item.word}
                </text>
                <rect
                  x={barX}
                  y={y + 5}
                  width={isSpam || isHam ? barW : 6}
                  height={12}
                  rx={3}
                  fill={
                    isSpam
                      ? "var(--ws-color-error)"
                      : isHam
                        ? "var(--ws-color-success)"
                        : "var(--ws-color-text-tertiary)"
                  }
                  fillOpacity={isHovered ? 1 : 0.82}
                />
                <text
                  x={LEX_W - 18}
                  y={y + 15}
                  textAnchor="end"
                  fontSize={12}
                  fill="var(--ws-color-text-secondary)"
                >
                  {item.logOdds > 0 ? `+${item.logOdds.toFixed(2)}` : item.logOdds.toFixed(2)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-2 font-mono text-xs tabular-nums text-[var(--ws-color-text-secondary)]">
        {hoveredWord ? (
          <span>
            词「<strong className="text-[var(--ws-color-text)]">{hoveredWord.word}</strong>」：诈频{" "}
            {hoveredWord.spamCount} / 正频 {hoveredWord.hamCount} ·{" "}
            <MathFormula tex={String.raw`P(\text{词}\mid\text{诈})`} />=
            {(hoveredWord.pGivenSpam * 100).toFixed(1)}% vs{" "}
            <MathFormula tex={String.raw`P(\text{词}\mid\text{正})`} />=
            {(hoveredWord.pGivenHam * 100).toFixed(1)}%
          </span>
        ) : (
          <span>
            悬停任意词条可查看精确条件概率{" "}
            <MathFormula tex={String.raw`P(\text{词}\mid\text{诈})`} /> 与{" "}
            <MathFormula tex={String.raw`P(\text{词}\mid\text{正})`} />
          </span>
        )}
      </div>
    </div>
  );
};

interface AlphaSmoothingCurveSvgProps {
  sweep: AlphaSweepPoint[];
  currentAlpha: number;
  threshold?: number;
  onSelectAlpha?: (alpha: number) => void;
  title?: string;
}

export const AlphaSmoothingCurveSvg: React.FC<AlphaSmoothingCurveSvgProps> = ({
  sweep,
  currentAlpha,
  threshold = 0.5,
  onSelectAlpha,
  title = "平滑系数 α 扫描曲线：零概率悬崖 vs 黄金区 vs 过度平滑稀释",
}) => {
  const len = sweep.length;
  const thresholdPct = Math.max(1, Math.min(99, threshold * 100));

  const pathD = useMemo(
    () =>
      sweep
        .map(
          (pt, idx) =>
            `${idx === 0 ? "M" : "L"}${mapAlphaX(idx, len).toFixed(1)},${mapAlphaY(pt.spamProb).toFixed(1)}`,
        )
        .join(" "),
    [sweep, len],
  );

  // 高亮距离 currentAlpha 最近的扫描点
  let activeIdx = 0;
  let minDiff = Number.POSITIVE_INFINITY;
  sweep.forEach((pt, idx) => {
    const d = Math.abs(pt.alpha - currentAlpha);
    if (d < minDiff) {
      minDiff = d;
      activeIdx = idx;
    }
  });

  const goldenStart = len > 3 ? mapAlphaX(1.5, len) : ALPHA_X0;
  const goldenEnd = len > 4 ? mapAlphaX(4.2, len) : ALPHA_W - ALPHA_X1;
  const diluteStart = len > 6 ? mapAlphaX(5.5, len) : ALPHA_W - ALPHA_X1;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ws-color-text)]">{title}</span>
        <span className="font-mono text-[var(--ws-color-primary)] tabular-nums">
          当前 α = {currentAlpha}
        </span>
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <svg
          viewBox={`0 0 ${ALPHA_W} ${ALPHA_H}`}
          className="block w-full select-none"
          role="img"
          aria-label="拉普拉斯平滑系数扫描曲线"
        >
          {/* 区域带：α=0 悬崖 / 0.5~2 黄金区 / >=10 过度平滑稀释 */}
          <rect
            x={ALPHA_X0}
            y={ALPHA_Y0}
            width={Math.max(16, goldenStart - ALPHA_X0)}
            height={mapAlphaY(0) - ALPHA_Y0}
            fill="var(--ws-color-error)"
            fillOpacity={0.05}
          />
          <rect
            x={goldenStart}
            y={ALPHA_Y0}
            width={Math.max(20, goldenEnd - goldenStart)}
            height={mapAlphaY(0) - ALPHA_Y0}
            fill="var(--ws-color-success)"
            fillOpacity={0.07}
          />
          <rect
            x={diluteStart}
            y={ALPHA_Y0}
            width={Math.max(20, ALPHA_W - ALPHA_X1 - diluteStart)}
            height={mapAlphaY(0) - ALPHA_Y0}
            fill="var(--ws-color-warning)"
            fillOpacity={0.06}
          />

          <text
            x={goldenStart + 4}
            y={ALPHA_Y0 + 14}
            fontSize={12}
            fill="var(--ws-color-success)"
          >
            推荐黄金区 (0.5~2)
          </text>
          <text
            x={ALPHA_W - ALPHA_X1 - 4}
            y={ALPHA_Y0 + 14}
            textAnchor="end"
            fontSize={12}
            fill="var(--ws-color-warning)"
          >
            过度平滑稀释 →
          </text>

          {[0, 25, 50, 75, 100].map((pct) => (
            <g key={`ay-${pct}`}>
              <line
                x1={ALPHA_X0}
                y1={mapAlphaY(pct)}
                x2={ALPHA_W - ALPHA_X1}
                y2={mapAlphaY(pct)}
                stroke="var(--ws-color-border-secondary)"
                strokeWidth={1}
              />
              <text
                x={ALPHA_X0 - 8}
                y={mapAlphaY(pct) + 4}
                textAnchor="end"
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
              >
                {pct}%
              </text>
            </g>
          ))}

          {/* 50% 拦截线 */}
          <line
            x1={ALPHA_X0}
            y1={mapAlphaY(thresholdPct)}
            x2={ALPHA_W - ALPHA_X1}
            y2={mapAlphaY(thresholdPct)}
            stroke="var(--ws-color-warning)"
            strokeWidth={1.5}
            strokeDasharray="6 4"
          />

          {pathD && (
            <path
              d={pathD}
              fill="none"
              stroke="var(--ws-color-primary)"
              strokeWidth={2.5}
            />
          )}

          {sweep.map((pt, idx) => {
            const cx = mapAlphaX(idx, len);
            const cy = mapAlphaY(pt.spamProb);
            const isActive = idx === activeIdx;
            return (
              <g
                key={pt.alpha}
                onClick={() => onSelectAlpha?.(pt.alpha)}
                className={onSelectAlpha ? "cursor-pointer" : "cursor-default"}
              >
                <text
                  x={cx}
                  y={ALPHA_H - ALPHA_Y1 + 17}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={isActive ? 700 : 400}
                  fill={isActive ? "var(--ws-color-primary)" : "var(--ws-color-text-tertiary)"}
                >
                  {pt.alpha}
                </text>
                <circle
                  cx={cx}
                  cy={cy}
                  r={isActive ? 7 : 4.5}
                  fill={
                    pt.zeroProbCollapse
                      ? "var(--ws-color-error)"
                      : isActive
                        ? "var(--ws-color-primary)"
                        : "var(--ws-color-surface)"
                  }
                  stroke={
                    pt.zeroProbCollapse ? "var(--ws-color-surface)" : "var(--ws-color-primary)"
                  }
                  strokeWidth={2}
                />
              </g>
            );
          })}

          <text
            x={(ALPHA_X0 + ALPHA_W - ALPHA_X1) / 2}
            y={ALPHA_H - 6}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-tertiary)"
          >
            拉普拉斯平滑系数 α（点击节点可直接切换）
          </text>
        </svg>
      </div>
    </div>
  );
};

interface NbMiniConfusionMatrixProps {
  evalResult: CorpusEvalResult;
  title?: string;
}

export const NbMiniConfusionMatrix: React.FC<NbMiniConfusionMatrixProps> = ({
  evalResult,
  title = "测试集 2×2 混淆矩阵与评估总览",
}) => {
  const { tp, fp, fn, tn, accuracy, precision, recall } = evalResult;
  return (
    <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
      <div className="flex items-center justify-between text-xs font-semibold text-[var(--ws-color-text)]">
        <span>{title}</span>
        <span className="font-mono text-[var(--ws-color-primary)] tabular-nums">
          共 {tp + fp + fn + tn} 条
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2 text-xs">
        <div className="flex items-center justify-center rounded bg-[var(--ws-color-surface-2)] p-1.5 text-[var(--ws-color-text-tertiary)]">
          真实 \ AI
        </div>
        <div className="flex items-center justify-center rounded bg-[var(--ws-color-surface-2)] p-1.5 font-semibold text-[var(--ws-color-text)]">
          拦截(诈)
        </div>
        <div className="flex items-center justify-center rounded bg-[var(--ws-color-surface-2)] p-1.5 font-semibold text-[var(--ws-color-text)]">
          放行(正)
        </div>

        <div className="flex items-center justify-center rounded bg-[var(--ws-color-surface-2)] p-1.5 font-semibold text-[var(--ws-color-text)]">
          真诈骗
        </div>
        <div className="rounded-lg border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] p-2 text-center">
          <div className="font-mono text-lg font-bold text-[var(--ws-color-success)] tabular-nums">
            {tp}
          </div>
          <div className="text-[var(--ws-color-text)]">精准拦截 TP</div>
        </div>
        <div
          className={cn(
            "rounded-lg border p-2 text-center",
            fn > 0
              ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)]"
              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]",
          )}
        >
          <div
            className={cn(
              "font-mono text-lg font-bold tabular-nums",
              fn > 0 ? "text-[var(--ws-color-error)]" : "text-[var(--ws-color-success)]",
            )}
          >
            {fn}
          </div>
          <div className="text-[var(--ws-color-text)]">漏网诈骗 FN</div>
        </div>

        <div className="flex items-center justify-center rounded bg-[var(--ws-color-surface-2)] p-1.5 font-semibold text-[var(--ws-color-text)]">
          真正常
        </div>
        <div className="rounded-lg border border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] p-2 text-center">
          <div className="font-mono text-lg font-bold text-[var(--ws-color-warning)] tabular-nums">
            {fp}
          </div>
          <div className="text-[var(--ws-color-text)]">误杀正常 FP</div>
        </div>
        <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2 text-center">
          <div className="font-mono text-lg font-bold text-[var(--ws-color-text)] tabular-nums">
            {tn}
          </div>
          <div className="text-[var(--ws-color-text-secondary)]">安心放行 TN</div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
        <div className="rounded bg-[var(--ws-color-surface-2)] px-2.5 py-1.5">
          <span className="font-sans text-[var(--ws-color-text-tertiary)]">准确 </span>
          <strong>{accuracy}%</strong>
        </div>
        <div className="rounded bg-[var(--ws-color-surface-2)] px-2.5 py-1.5">
          <span className="font-sans text-[var(--ws-color-text-tertiary)]">精确 </span>
          <strong className="text-[var(--ws-color-warning)]">{precision}%</strong>
        </div>
        <div className="rounded bg-[var(--ws-color-surface-2)] px-2.5 py-1.5">
          <span className="font-sans text-[var(--ws-color-text-tertiary)]">召回 </span>
          <strong className="text-[var(--ws-color-success)]">{recall}%</strong>
        </div>
      </div>
    </div>
  );
};
