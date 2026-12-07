import React from "react";
import {
  REASONING_STRATEGY_META,
  TRAINING_STAGES,
  type CotTaskEvaluationDetail,
  type ReasoningStrategy,
  type TrainingStageId,
} from "./llmCotEngine";

/**
 * 1. 大模型炼成四阶段演化流程 SVG（预训练 → SFT → 偏好对齐 → 慢思考强化）
 */
export const TrainingPipelineSvg: React.FC<{
  activeStage: TrainingStageId;
  onSelectStage?: (stage: TrainingStageId) => void;
}> = ({ activeStage, onSelectStage }) => {
  const boxW = 660;
  const boxH = 248;
  const padX = 24;
  const cardW = 136;
  const gapX = 22;
  const cardY = 44;
  const cardH = 148;
  const activeInfo =
    TRAINING_STAGES.find((s) => s.id === activeStage) ?? TRAINING_STAGES[0];

  return (
    <svg
      viewBox={`0 0 ${boxW} ${boxH}`}
      className="block h-auto w-full select-none rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]"
      role="img"
      aria-label="大模型炼成四级演化流程图"
    >
      <defs>
        <marker
          id="cotStageArrow"
          markerWidth="8"
          markerHeight="8"
          refX="6"
          refY="3"
          orient="auto"
        >
          <path d="M0,0 L0,6 L7,3 z" fill="var(--ws-color-border-strong)" />
        </marker>
      </defs>

      <text
        x={padX}
        y={24}
        fontSize={13}
        fontWeight={550}
        fill="var(--ws-color-text)"
      >
        大模型炼成四阶段跃迁（点击卡片切换解剖阶段能力）
      </text>

      {TRAINING_STAGES.map((stage, idx) => {
        const cardX = padX + idx * (cardW + gapX);
        const isActive = stage.id === activeStage;
        const nextX = cardX + cardW;
        const barMaxW = cardW - 20;

        return (
          <g key={stage.id}>
            {idx < TRAINING_STAGES.length - 1 && (
              <line
                x1={nextX + 3}
                y1={cardY + cardH / 2}
                x2={nextX + gapX - 4}
                y2={cardY + cardH / 2}
                stroke="var(--ws-color-border-strong)"
                strokeWidth={1.8}
                markerEnd="url(#cotStageArrow)"
              />
            )}

            <g
              onClick={() => onSelectStage?.(stage.id)}
              className={onSelectStage ? "cursor-pointer" : undefined}
            >
              <rect
                x={cardX}
                y={cardY}
                width={cardW}
                height={cardH}
                rx={12}
                fill={
                  isActive
                    ? "var(--ws-color-primary-soft)"
                    : "var(--ws-color-surface-2)"
                }
                stroke={
                  isActive
                    ? "var(--ws-color-primary)"
                    : "var(--ws-color-border)"
                }
                strokeWidth={isActive ? 2.2 : 1.2}
              />

              <rect
                x={cardX + 10}
                y={cardY + 12}
                width={58}
                height={22}
                rx={11}
                fill={
                  isActive
                    ? "var(--ws-color-primary)"
                    : "var(--ws-color-surface)"
                }
                stroke={
                  isActive
                    ? "var(--ws-color-primary)"
                    : "var(--ws-color-border-secondary)"
                }
              />
              <text
                x={cardX + 39}
                y={cardY + 27}
                textAnchor="middle"
                fontSize={12}
                fontWeight={550}
                fill={
                  isActive
                    ? "var(--ws-color-surface)"
                    : "var(--ws-color-text-secondary)"
                }
              >
                阶段 {stage.stepNo}
              </text>

              <text
                x={cardX + 10}
                y={cardY + 54}
                fontSize={14}
                fontWeight={550}
                fill="var(--ws-color-text)"
              >
                {stage.shortName}
              </text>

              <text
                x={cardX + 10}
                y={cardY + 73}
                fontSize={12}
                fill="var(--ws-color-text-tertiary)"
              >
                {stage.id === "pretrain"
                  ? "海量续写"
                  : stage.id === "sft"
                    ? "问答示范"
                    : stage.id === "align"
                      ? "安全护栏"
                      : "草稿验算"}
              </text>

              <text
                x={cardX + 10}
                y={cardY + 98}
                fontSize={12}
                fill="var(--ws-color-text-secondary)"
              >
                守规 {stage.scores.safety}
              </text>
              <rect
                x={cardX + 10}
                y={cardY + 105}
                width={barMaxW}
                height={6}
                rx={3}
                fill="var(--ws-color-surface)"
              />
              <rect
                x={cardX + 10}
                y={cardY + 105}
                width={Math.max(4, (stage.scores.safety / 100) * barMaxW)}
                height={6}
                rx={3}
                fill="var(--ws-color-info)"
              />

              <text
                x={cardX + 10}
                y={cardY + 127}
                fontSize={12}
                fill="var(--ws-color-text-secondary)"
              >
                推理 {stage.scores.reasoning}
              </text>
              <rect
                x={cardX + 10}
                y={cardY + 134}
                width={barMaxW}
                height={6}
                rx={3}
                fill="var(--ws-color-surface)"
              />
              <rect
                x={cardX + 10}
                y={cardY + 134}
                width={Math.max(4, (stage.scores.reasoning / 100) * barMaxW)}
                height={6}
                rx={3}
                fill="var(--ws-color-primary)"
              />
            </g>
          </g>
        );
      })}

      <rect
        x={padX}
        y={204}
        width={boxW - padX * 2}
        height={30}
        rx={8}
        fill="var(--ws-color-surface-2)"
        stroke="var(--ws-color-border-secondary)"
      />
      <text
        x={padX + 12}
        y={223}
        fontSize={12}
        fontWeight={500}
        fill="var(--ws-color-primary)"
      >
        当前定位：{activeInfo.name} — {activeInfo.metaphor}
      </text>
    </svg>
  );
};

export interface CotStrategyPoint {
  strategy: ReasoningStrategy;
  accuracy: number;
  avgTokens: number;
}

/**
 * 2. 推理策略准确率 vs Token 代价对照 SVG（上半区准确率柱图 + 下半区 Token 消耗柱图）
 */
export const CotAccuracyCostSvg: React.FC<{
  points: CotStrategyPoint[];
  activeStrategy: ReasoningStrategy;
  onSelectStrategy?: (strategy: ReasoningStrategy) => void;
}> = ({ points, activeStrategy, onSelectStrategy }) => {
  const boxW = 640;
  const boxH = 282;
  const padL = 56;
  const padR = 24;
  const plotW = boxW - padL - padR;

  const accTop = 54;
  const accH = 100;
  const accBottom = accTop + accH;

  const tokTop = 188;
  const tokH = 52;
  const tokBottom = tokTop + tokH;

  const maxTokens = Math.max(280, ...points.map((p) => p.avgTokens));
  const colW = plotW / Math.max(1, points.length);
  const barW = 48;

  const accLinePoints = points
    .map((pt, i) => {
      const cx = padL + (i + 0.5) * colW;
      const y = accBottom - pt.accuracy * accH;
      return `${cx},${y}`;
    })
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${boxW} ${boxH}`}
      className="block h-auto w-full select-none rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]"
      role="img"
      aria-label="CoT 推理策略准确率与 Token 消耗对照图"
    >
      <text
        x={20}
        y={22}
        fontSize={13}
        fontWeight={550}
        fill="var(--ws-color-text)"
      >
        准确率 vs 平均消耗 Token 对照图（点击任意列切换策略）
      </text>

      <circle cx={434} cy={18} r={5} fill="var(--ws-color-primary)" />
      <text
        x={444}
        y={22}
        fontSize={12}
        fill="var(--ws-color-text-secondary)"
      >
        基准准确率
      </text>
      <circle cx={532} cy={18} r={5} fill="var(--ws-color-warning)" />
      <text
        x={542}
        y={22}
        fontSize={12}
        fill="var(--ws-color-text-secondary)"
      >
        Token 代价
      </text>

      {[0, 0.5, 1].map((tick) => {
        const ty = accBottom - tick * accH;
        return (
          <g key={`acc-grid-${tick}`}>
            <line
              x1={padL}
              y1={ty}
              x2={boxW - padR}
              y2={ty}
              stroke="var(--ws-color-border-secondary)"
              strokeDasharray={tick === 0 ? undefined : "4 4"}
            />
            <text
              x={padL - 8}
              y={ty + 4}
              textAnchor="end"
              fontSize={12}
              fill="var(--ws-color-text-tertiary)"
              className="font-mono"
            >
              {Math.round(tick * 100)}%
            </text>
          </g>
        );
      })}

      <line
        x1={padL}
        y1={tokBottom}
        x2={boxW - padR}
        y2={tokBottom}
        stroke="var(--ws-color-border)"
      />
      <text
        x={padL - 8}
        y={tokTop + tokH / 2 + 4}
        textAnchor="end"
        fontSize={12}
        fill="var(--ws-color-text-tertiary)"
      >
        Tokens
      </text>

      {points.length > 1 && (
        <polyline
          points={accLinePoints}
          fill="none"
          stroke="var(--ws-color-primary)"
          strokeWidth={2}
          strokeDasharray="5 3"
          opacity={0.75}
        />
      )}

      {points.map((pt, idx) => {
        const cx = padL + (idx + 0.5) * colW;
        const isActive = pt.strategy === activeStrategy;
        const barAccH = Math.max(4, pt.accuracy * accH);
        const barAccY = accBottom - barAccH;
        const barTokH = Math.max(6, (pt.avgTokens / maxTokens) * tokH);
        const barTokY = tokBottom - barTokH;
        const meta = REASONING_STRATEGY_META[pt.strategy];

        return (
          <g
            key={pt.strategy}
            onClick={() => onSelectStrategy?.(pt.strategy)}
            className={onSelectStrategy ? "cursor-pointer" : undefined}
          >
            {isActive && (
              <rect
                x={cx - colW * 0.44}
                y={34}
                width={colW * 0.88}
                height={240}
                rx={10}
                fill="var(--ws-color-primary-soft)"
                stroke="var(--ws-color-primary)"
                strokeWidth={1.4}
              />
            )}

            <rect
              x={cx - barW / 2}
              y={barAccY}
              width={barW}
              height={barAccH}
              rx={6}
              fill={
                isActive
                  ? "var(--ws-color-primary)"
                  : "var(--ws-color-primary-light)"
              }
              stroke={
                isActive ? "var(--ws-color-primary-hover)" : "none"
              }
            />
            <circle
              cx={cx}
              cy={barAccY}
              r={4}
              fill="var(--ws-color-primary)"
              stroke="var(--ws-color-surface)"
              strokeWidth={1.5}
            />
            <text
              x={cx}
              y={barAccY - 9}
              textAnchor="middle"
              fontSize={12}
              fontWeight={550}
              fill={
                isActive
                  ? "var(--ws-color-primary)"
                  : "var(--ws-color-text)"
              }
              stroke="var(--ws-color-surface)"
              strokeWidth={3}
              paintOrder="stroke"
              className="font-mono"
            >
              {Math.round(pt.accuracy * 100)}%
            </text>

            <rect
              x={cx - barW / 2}
              y={barTokY}
              width={barW}
              height={barTokH}
              rx={5}
              fill={
                isActive
                  ? "var(--ws-color-warning)"
                  : "var(--ws-color-warning-soft)"
              }
              stroke="var(--ws-color-warning)"
              strokeWidth={1.2}
            />
            <text
              x={cx}
              y={barTokY - 6}
              textAnchor="middle"
              fontSize={12}
              fontWeight={550}
              fill="var(--ws-color-warning)"
              stroke="var(--ws-color-surface)"
              strokeWidth={3}
              paintOrder="stroke"
              className="font-mono"
            >
              {pt.avgTokens} tok
            </text>

            <text
              x={cx}
              y={266}
              textAnchor="middle"
              fontSize={12}
              fontWeight={isActive ? 550 : 500}
              fill={
                isActive
                  ? "var(--ws-color-primary)"
                  : "var(--ws-color-text-secondary)"
              }
            >
              {meta.shortLabel}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

function clipStepText(text: string, maxChars = 11): string {
  const clean = text.replace(/^[0-9]+[.\s]*/, "").trim();
  return clean.length > maxChars ? `${clean.slice(0, maxChars)}…` : clean;
}

/**
 * 3. 直答跳步出错 vs CoT 链与多数投票收敛路径 SVG
 */
export const ReasoningTraceGraphSvg: React.FC<{
  strategy: ReasoningStrategy;
  detail: CotTaskEvaluationDetail;
}> = ({ strategy, detail }) => {
  const boxW = 640;
  const boxH = 296;
  const inputX = 20;
  const inputY = 114;
  const inputW = 88;
  const inputH = 74;

  const outX = 504;
  const outY = 96;
  const outW = 116;
  const outH = 110;

  const firstPath = detail.paths[0];
  const voteEntries = Object.entries(detail.voteCounts).sort(
    (a, b) => b[1] - a[1],
  );

  const areaTop = 46;
  const areaH = 232;
  const pathCount = detail.paths.length;
  const lanePitch = Math.min(46, Math.floor(areaH / Math.max(1, pathCount)));
  const totalLanesH = pathCount * lanePitch;
  const laneStartY = areaTop + (areaH - totalLanesH) / 2;
  const pillH = Math.min(30, Math.max(24, lanePitch - 8));

  return (
    <svg
      viewBox={`0 0 ${boxW} ${boxH}`}
      className="block h-auto w-full select-none rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]"
      role="img"
      aria-label="思维链推理路径与多数投票收敛图"
    >
      <defs>
        <marker
          id="cotTraceArrow"
          markerWidth="8"
          markerHeight="8"
          refX="6"
          refY="3"
          orient="auto"
        >
          <path d="M0,0 L0,6 L7,3 z" fill="var(--ws-color-primary)" />
        </marker>
        <marker
          id="cotWarnArrow"
          markerWidth="8"
          markerHeight="8"
          refX="6"
          refY="3"
          orient="auto"
        >
          <path d="M0,0 L0,6 L7,3 z" fill="var(--ws-color-error)" />
        </marker>
      </defs>

      <text
        x={20}
        y={24}
        fontSize={13}
        fontWeight={550}
        fill="var(--ws-color-text)"
      >
        推理路径图：{detail.title}
      </text>
      <text
        x={620}
        y={24}
        textAnchor="end"
        fontSize={12}
        fontWeight={550}
        fill="var(--ws-color-primary)"
      >
        标准答案：{detail.expectedAnswer}
      </text>

      {/* 左侧题目输入节点 */}
      <rect
        x={inputX}
        y={inputY}
        width={inputW}
        height={inputH}
        rx={10}
        fill="var(--ws-color-surface-2)"
        stroke="var(--ws-color-border-strong)"
        strokeWidth={1.4}
      />
      <text
        x={inputX + inputW / 2}
        y={inputY + 32}
        textAnchor="middle"
        fontSize={12}
        fontWeight={550}
        fill="var(--ws-color-text)"
      >
        题目输入
      </text>
      <text
        x={inputX + inputW / 2}
        y={inputY + 52}
        textAnchor="middle"
        fontSize={12}
        fill="var(--ws-color-text-tertiary)"
      >
        {detail.tokensUsed} tok
      </text>

      {/* 中间拓扑 */}
      {strategy === "direct" && (
        <g>
          <line
            x1={inputX + inputW + 4}
            y1={151}
            x2={outX - 6}
            y2={151}
            stroke={
              detail.correct
                ? "var(--ws-color-primary)"
                : "var(--ws-color-error)"
            }
            strokeWidth={2.4}
            strokeDasharray="6 4"
            markerEnd={
              detail.correct
                ? "url(#cotTraceArrow)"
                : "url(#cotWarnArrow)"
            }
          />
          <rect
            x={196}
            y={120}
            width={220}
            height={62}
            rx={10}
            fill={
              detail.correct
                ? "var(--ws-color-primary-soft)"
                : "var(--ws-color-error-soft)"
            }
            stroke={
              detail.correct
                ? "var(--ws-color-primary)"
                : "var(--ws-color-error)"
            }
          />
          <text
            x={306}
            y={145}
            textAnchor="middle"
            fontSize={12}
            fontWeight={550}
            fill={
              detail.correct
                ? "var(--ws-color-primary)"
                : "var(--ws-color-error)"
            }
          >
            {detail.correct
              ? "单步直觉恰好命中"
              : "跳步直答 · 无中间草稿"}
          </text>
          <text
            x={306}
            y={166}
            textAnchor="middle"
            fontSize={12}
            fill="var(--ws-color-text-secondary)"
          >
            单次前向深度固定，缺验算链
          </text>
        </g>
      )}

      {(strategy === "few_shot" || strategy === "cot") && firstPath && (
        <g>
          {firstPath.steps.slice(0, 3).map((stepText, idx, arr) => {
            const count = arr.length;
            const nodeW = count === 1 ? 260 : count === 2 ? 156 : 108;
            const gap = count === 1 ? 0 : 18;
            const totalW = count * nodeW + (count - 1) * gap;
            const startX = 132 + Math.max(0, (348 - totalW) / 2);
            const x = startX + idx * (nodeW + gap);
            const y = 120;
            const h = 62;
            const prevEndX = idx === 0 ? inputX + inputW + 2 : x - gap;
            const prevEndY = 151;

            return (
              <g key={`step-${idx}`}>
                <line
                  x1={prevEndX}
                  y1={prevEndY}
                  x2={x - 3}
                  y2={151}
                  stroke="var(--ws-color-primary)"
                  strokeWidth={1.8}
                  markerEnd="url(#cotTraceArrow)"
                />
                <rect
                  x={x}
                  y={y}
                  width={nodeW}
                  height={h}
                  rx={8}
                  fill="var(--ws-color-primary-soft)"
                  stroke="var(--ws-color-primary)"
                  strokeWidth={1.4}
                />
                <text
                  x={x + nodeW / 2}
                  y={y + 24}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={550}
                  fill="var(--ws-color-primary)"
                >
                  {strategy === "few_shot" ? `示范步骤 ${idx + 1}` : `草稿 ${idx + 1}`}
                </text>
                <text
                  x={x + nodeW / 2}
                  y={y + 45}
                  textAnchor="middle"
                  fontSize={12}
                  fill="var(--ws-color-text)"
                >
                  {clipStepText(stepText, count === 3 ? 7 : 12)}
                </text>
                {idx === count - 1 && (
                  <line
                    x1={x + nodeW + 2}
                    y1={151}
                    x2={outX - 4}
                    y2={151}
                    stroke="var(--ws-color-primary)"
                    strokeWidth={1.8}
                    markerEnd="url(#cotTraceArrow)"
                  />
                )}
              </g>
            );
          })}
        </g>
      )}

      {strategy === "cot_vote" &&
        detail.paths.map((path, idx) => {
          const laneCy = laneStartY + idx * lanePitch + lanePitch / 2;
          const laneY = laneCy - pillH / 2;
          const laneFill = path.correct
            ? "var(--ws-color-success-soft)"
            : "var(--ws-color-error-soft)";
          const laneStroke = path.correct
            ? "var(--ws-color-success)"
            : "var(--ws-color-error)";

          return (
            <g key={`vote-lane-${path.pathIndex}`}>
              <path
                d={`M ${inputX + inputW} 151 C 122 151, 122 ${laneCy}, 138 ${laneCy}`}
                fill="none"
                stroke="var(--ws-color-border-strong)"
                strokeWidth={1.4}
              />
              <rect
                x={138}
                y={laneY}
                width={244}
                height={pillH}
                rx={6}
                fill="var(--ws-color-surface-2)"
                stroke="var(--ws-color-border)"
              />
              <text
                x={148}
                y={laneCy + 4}
                fontSize={12}
                fontWeight={500}
                fill="var(--ws-color-text)"
              >
                路径 {path.pathIndex}：{clipStepText(path.steps[0] ?? "分步推演", 12)}
              </text>

              <line
                x1={382}
                y1={laneCy}
                x2={394}
                y2={laneCy}
                stroke="var(--ws-color-border-strong)"
                strokeWidth={1.4}
              />
              <rect
                x={394}
                y={laneY}
                width={82}
                height={pillH}
                rx={6}
                fill={laneFill}
                stroke={laneStroke}
              />
              <text
                x={435}
                y={laneCy + 4}
                textAnchor="middle"
                fontSize={12}
                fontWeight={550}
                fill={laneStroke}
              >
                {path.answer} {path.correct ? "✓" : "✗"}
              </text>

              <path
                d={`M 476 ${laneCy} C 490 ${laneCy}, 490 151, ${outX} 151`}
                fill="none"
                stroke={laneStroke}
                strokeWidth={1.6}
                opacity={0.8}
              />
            </g>
          );
        })}

      {/* 右侧输出 / 多数投票收敛节点 */}
      <rect
        x={outX}
        y={outY}
        width={outW}
        height={outH}
        rx={10}
        fill={
          detail.correct
            ? "var(--ws-color-success-soft)"
            : "var(--ws-color-error-soft)"
        }
        stroke={
          detail.correct
            ? "var(--ws-color-success)"
            : "var(--ws-color-error)"
        }
        strokeWidth={2}
      />
      <text
        x={outX + outW / 2}
        y={outY + 24}
        textAnchor="middle"
        fontSize={12}
        fontWeight={550}
        fill="var(--ws-color-text-secondary)"
      >
        {strategy === "cot_vote" ? "多数投票汇聚" : "模型输出"}
      </text>
      <text
        x={outX + outW / 2}
        y={outY + 54}
        textAnchor="middle"
        fontSize={16}
        fontWeight={550}
        fill={
          detail.correct
            ? "var(--ws-color-success)"
            : "var(--ws-color-error)"
        }
      >
        {detail.predictedAnswer}
      </text>
      <text
        x={outX + outW / 2}
        y={outY + 78}
        textAnchor="middle"
        fontSize={12}
        fontWeight={500}
        fill={
          detail.correct
            ? "var(--ws-color-success)"
            : "var(--ws-color-error)"
        }
      >
        {detail.correct ? "✓ 与真值一致" : "✗ 推理出错"}
      </text>
      {strategy === "cot_vote" && voteEntries[0] && (
        <text
          x={outX + outW / 2}
          y={outY + 98}
          textAnchor="middle"
          fontSize={12}
          fill="var(--ws-color-text-tertiary)"
        >
          {detail.isTie
            ? `平票 ${voteEntries[0][1]}:${voteEntries[1]?.[1] ?? 0}`
            : `得票 ${voteEntries[0][1]}/${detail.paths.length}`}
        </text>
      )}
    </svg>
  );
};
