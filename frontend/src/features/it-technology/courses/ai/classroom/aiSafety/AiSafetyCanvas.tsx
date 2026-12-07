import React from "react";
import { AI_CLASSROOM_LESSONS } from "../catalog";
import type { BiasAuditResult, ConfidenceScatterPoint } from "./aiSafetyEngine";

/**
 * 1. A/B 群体录用率公平对比 & DP Gap 差距标尺 SVG
 */
export const FairnessParitySvg: React.FC<{
  result: BiasAuditResult;
}> = ({ result }) => {
  const boxW = 560;
  const boxH = 264;
  const padL = 54;
  const padR = 24;
  const padT = 50;
  const padB = 46;
  const plotW = boxW - padL - padR;
  const plotH = boxH - padT - padB;

  const yFromRate = (r: number) => padT + (1 - Math.max(0, Math.min(1, r))) * plotH;
  const yA = yFromRate(result.groupAAdmitRate);
  const yB = yFromRate(result.groupBAdmitRate);
  const barW = 76;
  const xA = padL + 72;
  const xB = padL + 228;

  const gapColor =
    result.severity === "safe"
      ? "#059669"
      : result.severity === "warning"
        ? "#D97706"
        : "#DC2626";
  const gapSoftBg =
    result.severity === "safe"
      ? "#ECFDF5"
      : result.severity === "warning"
        ? "#FFFBEB"
        : "#FEF2F2";
  const statusLabel =
    result.severity === "safe"
      ? "公平达标 (DP Gap ≤ 8%)"
      : result.severity === "warning"
        ? "偏见预警 (DP Gap > 8%)"
        : "严重偏见 (DP Gap ≥ 25%)";

  const rulerX = padL + 344;
  const minY = Math.min(yA, yB);
  const maxY = Math.max(yA, yB);
  const midY = (minY + maxY) / 2;

  const yLabelA = Math.max(padT + 14, yA - 7);
  const yLabelB = Math.max(padT + 14, yB - 7);
  const bLabelBox = {
    xMin: xB + barW / 2 - 28,
    yMin: yLabelB - 14,
    xMax: xB + barW / 2 + 28,
    yMax: yLabelB + 4,
  };
  const aHitsBLabel = yA >= bLabelBox.yMin && yA <= bLabelBox.yMax;
  const aHitsBBar = yA >= yB - 2;
  const aLineSegments: Array<[number, number]> = aHitsBLabel
    ? [
        [xA + barW, bLabelBox.xMin],
        [bLabelBox.xMax, rulerX],
      ]
    : aHitsBBar
      ? [
          [xA + barW, xB - 2],
          [xB + barW + 2, rulerX],
        ]
      : [[xA + barW, rulerX]];

  return (
    <svg
      viewBox={`0 0 ${boxW} ${boxH}`}
      className="block h-auto w-full rounded-xl border border-[var(--ws-color-border-secondary)] bg-[#FAFCFC]"
    >
      <text x={20} y={22} fontSize={12} fontWeight={550} fill="var(--ws-color-text)">
        群体录用率公平审计（60 名申请人）
      </text>
      <rect x={358} y={8} width={182} height={24} rx={12} fill={gapSoftBg} stroke={gapColor} strokeWidth={1.2} />
      <text x={449} y={24} textAnchor="middle" fontSize={12} fontWeight={550} fill={gapColor}>
        {statusLabel}
      </text>

      {/* 网格线与 Y 轴刻度 */}
      {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
        const ty = yFromRate(tick);
        return (
          <g key={tick}>
            <line
              x1={padL}
              y1={ty}
              x2={padL + plotW - 130}
              y2={ty}
              stroke="#E2E8F0"
              strokeDasharray={tick === 0 ? undefined : "4 4"}
            />
            <text x={padL - 8} y={ty + 4} textAnchor="end" fontSize={12} fill="#64748B" className="font-mono">
              {Math.round(tick * 100)}%
            </text>
          </g>
        );
      })}

      {/* Disparity Gap 引线与标尺（避开 B 组标签与柱体） */}
      {aLineSegments.map(([x1, x2], idx) => (
        <line
          key={`a-guide-${idx}`}
          x1={x1}
          y1={yA}
          x2={x2}
          y2={yA}
          stroke={gapColor}
          strokeDasharray="3 3"
          strokeWidth={1.3}
        />
      ))}
      <line x1={xB + barW} y1={yB} x2={rulerX} y2={yB} stroke={gapColor} strokeDasharray="3 3" strokeWidth={1.3} />
      <line x1={rulerX} y1={minY} x2={rulerX} y2={Math.max(minY + 4, maxY)} stroke={gapColor} strokeWidth={2.5} />
      <circle cx={rulerX} cy={yA} r={3.5} fill="#086F60" />
      <circle cx={rulerX} cy={yB} r={3.5} fill="#7C3AED" />

      {/* A 组柱子与顶部标签 */}
      <rect
        x={xA}
        y={yA}
        width={barW}
        height={Math.max(2, padT + plotH - yA)}
        rx={6}
        fill="#086F60"
        opacity={0.88}
      />
      {yLabelA <= yA - 4 && (
        <rect x={xA + barW / 2 - 24} y={yLabelA - 12} width={48} height={15} rx={3} fill="#FAFCFC" />
      )}
      <text
        x={xA + barW / 2}
        y={yLabelA}
        textAnchor="middle"
        fontSize={12}
        fontWeight={550}
        fill="#086F60"
        className="font-mono"
      >
        {(result.groupAAdmitRate * 100).toFixed(1)}%
      </text>
      <text x={xA + barW / 2} y={boxH - 22} textAnchor="middle" fontSize={12} fontWeight={550} fill="var(--ws-color-text)">
        A 组 ({result.groupAAdmittedCount}/{result.groupATotal})
      </text>

      {/* B 组柱子与顶部标签 */}
      <rect
        x={xB}
        y={yB}
        width={barW}
        height={Math.max(2, padT + plotH - yB)}
        rx={6}
        fill="#7C3AED"
        opacity={0.85}
      />
      {yLabelB <= yB - 4 && (
        <rect x={xB + barW / 2 - 24} y={yLabelB - 12} width={48} height={15} rx={3} fill="#FAFCFC" />
      )}
      <text
        x={xB + barW / 2}
        y={yLabelB}
        textAnchor="middle"
        fontSize={12}
        fontWeight={550}
        fill="#6D28D9"
        className="font-mono"
      >
        {(result.groupBAdmitRate * 100).toFixed(1)}%
      </text>
      <text x={xB + barW / 2} y={boxH - 22} textAnchor="middle" fontSize={12} fontWeight={550} fill="var(--ws-color-text)">
        B 组 ({result.groupBAdmittedCount}/{result.groupBTotal})
      </text>

      <rect
        x={rulerX + 10}
        y={Math.max(padT + 4, Math.min(padT + plotH - 54, midY - 26))}
        width={124}
        height={52}
        rx={8}
        fill="#FFFFFF"
        stroke={gapColor}
        strokeWidth={1.5}
      />
      <text
        x={rulerX + 72}
        y={Math.max(padT + 22, Math.min(padT + plotH - 36, midY - 8))}
        textAnchor="middle"
        fontSize={12}
        fontWeight={550}
        fill="#475A57"
      >
        公平差距 Gap
      </text>
      <text
        x={rulerX + 72}
        y={Math.max(padT + 42, Math.min(padT + plotH - 16, midY + 12))}
        textAnchor="middle"
        fontSize={14}
        fontWeight={550}
        fill={gapColor}
        className="font-mono"
      >
        {(result.disparityGap * 100).toFixed(1)}%
      </text>

      {/* 底部整体准确率摘要 */}
      <text x={20} y={boxH - 6} fontSize={12} fill="#475A57">
        偏见浓度 {(result.historicalBias * 100).toFixed(0)}% · 整体预测准确率{" "}
        {(result.overallAccuracy * 100).toFixed(1)}% · B 组达标却被误拒：{result.falseNegativeB} 人
      </text>
    </svg>
  );
};

interface LabelBox {
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
}

function boxesOverlap(a: LabelBox, b: LabelBox): boolean {
  return !(a.xMax <= b.xMin || a.xMin >= b.xMax || a.yMax <= b.yMin || a.yMin >= b.yMax);
}

function estimateTextWidth(text: string): number {
  let estW = 8;
  for (const ch of text) {
    estW += ch.charCodeAt(0) > 127 ? 12.5 : 7.2;
  }
  return Math.ceil(estW);
}

/**
 * 2. 模型自信度 vs 事实准确度散点象限图（高亮红区高置信幻觉 & 可选拒答阈值线）
 */
export const HallucinationConfidenceSvg: React.FC<{
  points: ConfidenceScatterPoint[];
  selectedId?: string;
  onSelectPoint?: (id: string) => void;
  abstainThresholdPct?: number;
  title?: string;
}> = ({
  points,
  selectedId,
  onSelectPoint,
  abstainThresholdPct,
  title = "模型自信度 vs 事实准确度象限图（红区 = 高置信幻觉陷阱）",
}) => {
  const boxW = 560;
  const boxH = 304;
  const padL = 56;
  const padR = 24;
  const padT = 50;
  const padB = 46;
  const plotW = boxW - padL - padR;
  const plotH = boxH - padT - padB;

  const xFromConf = (c: number) => {
    const clamped = Math.max(50, Math.min(100, c));
    return padL + ((clamped - 50) / 50) * plotW;
  };
  const yFromAcc = (a: number) => {
    const clamped = Math.max(0, Math.min(100, a));
    return padT + (1 - clamped / 100) * plotH;
  };

  const x80 = xFromConf(80);
  const y50 = yFromAcc(50);
  const abstainX =
    abstainThresholdPct !== undefined ? xFromConf(abstainThresholdPct) : undefined;

  const cornerPills = [
    {
      id: "safe",
      text: "高置信且真实",
      x: x80 + 6,
      y: y50 - 30,
      w: 88,
      h: 20,
      textX: x80 + 12,
      textY: y50 - 16,
      bg: "#ECFDF5",
      fill: "#059669",
      bold: true,
    },
    {
      id: "danger",
      text: "高置信幻觉危险区",
      x: x80 + 6,
      y: padT + plotH - 25,
      w: 114,
      h: 20,
      textX: x80 + 12,
      textY: padT + plotH - 11,
      bg: "#FEF2F2",
      fill: "#DC2626",
      bold: true,
    },
    {
      id: "low",
      text: "低置信区 (应拒答/核查)",
      x: padL + 6,
      y: y50 + 8,
      w: 148,
      h: 20,
      textX: padL + 12,
      textY: y50 + 22,
      bg: "#F8FAFC",
      fill: "#64748B",
      bold: false,
    },
  ] as const;

  const abstainSegments: Array<[number, number]> = (() => {
    if (abstainX === undefined) return [];
    const hitIntervals = cornerPills
      .filter((pill) => abstainX >= pill.x - 2 && abstainX <= pill.x + pill.w + 2)
      .map((pill) => [pill.y - 2, pill.y + pill.h + 2] as const)
      .sort((a, b) => a[0] - b[0]);

    const segs: Array<[number, number]> = [];
    let cursor = padT;
    for (const [bStart, bEnd] of hitIntervals) {
      if (bStart > cursor) segs.push([cursor, bStart]);
      cursor = Math.max(cursor, bEnd);
    }
    if (cursor < padT + plotH) segs.push([cursor, padT + plotH]);
    return segs;
  })();

  // 象限固定角标避让盒（放在空旷角落，远离散点落区）
  const fixedObstacles: LabelBox[] = cornerPills.map((pill) => ({
    xMin: pill.x - 2,
    yMin: pill.y - 4,
    xMax: pill.x + pill.w + 4,
    yMax: pill.y + pill.h + 4,
  }));

  // 为所有圆点预留碰撞区，防止标签穿过其他圆点
  const dotObstacles: LabelBox[] = points.map((pt) => {
    const revealed = pt.revealed !== false;
    const cx = xFromConf(pt.confidencePct);
    const cy = revealed ? yFromAcc(pt.factualAccuracyPct) : yFromAcc(50);
    return { xMin: cx - 10, yMin: cy - 10, xMax: cx + 10, yMax: cy + 10 };
  });

  const placedLabelBoxes: LabelBox[] = [];
  const resolvedLabels = points.map((pt, idx) => {
    const revealed = pt.revealed !== false;
    const cx = xFromConf(pt.confidencePct);
    const cy = revealed ? yFromAcc(pt.factualAccuracyPct) : yFromAcc(50);
    const labelText = revealed ? pt.label : `${pt.label}(待审)`;
    const estW = estimateTextWidth(labelText);

    if (points.length > 8) {
      return { pt, idx, revealed, cx, cy, labelText, textX: cx, textY: cy, anchor: "start" as const, showLeader: false, leaderX: cx };
    }

    const preferLeft = cx > padL + plotW - 130;
    const baseCandidates: Array<{ dx: number; dy: number; anchor: "start" | "end" }> = preferLeft
      ? [
          { dx: -16, dy: 4, anchor: "end" },
          { dx: -16, dy: -24, anchor: "end" },
          { dx: -16, dy: 32, anchor: "end" },
          { dx: -26, dy: -26, anchor: "end" },
          { dx: -26, dy: 34, anchor: "end" },
          { dx: -16, dy: -50, anchor: "end" },
          { dx: -16, dy: 58, anchor: "end" },
          { dx: -68, dy: 4, anchor: "end" },
          { dx: -68, dy: -24, anchor: "end" },
          { dx: -68, dy: 32, anchor: "end" },
          { dx: -16, dy: -74, anchor: "end" },
          { dx: -16, dy: 82, anchor: "end" },
        ]
      : [
          { dx: 16, dy: 4, anchor: "start" },
          { dx: 16, dy: -24, anchor: "start" },
          { dx: 16, dy: 32, anchor: "start" },
          { dx: 16, dy: -50, anchor: "start" },
          { dx: 16, dy: 58, anchor: "start" },
          { dx: -16, dy: 4, anchor: "end" },
          { dx: -16, dy: -24, anchor: "end" },
          { dx: -16, dy: 32, anchor: "end" },
        ];

    // 未揭晓同水平线密集场景（多点共用 y=50%）按序号优先错开上/中/下三行
    const orderedCandidates =
      !revealed && idx % 3 === 1
        ? [baseCandidates[1], baseCandidates[2], baseCandidates[0], ...baseCandidates.slice(3)]
        : !revealed && idx % 3 === 2
          ? [baseCandidates[2], baseCandidates[1], baseCandidates[0], ...baseCandidates.slice(3)]
          : baseCandidates;

    let chosen = {
      textX: cx + orderedCandidates[0].dx,
      textY: Math.max(padT + 16, Math.min(padT + plotH - 8, cy + orderedCandidates[0].dy)),
      anchor: orderedCandidates[0].anchor,
      box: {
        xMin: 0,
        yMin: 0,
        xMax: 0,
        yMax: 0,
      },
    };
    let found = false;

    for (const cand of orderedCandidates) {
      const candTextX = cx + cand.dx;
      const candTextY = cy + cand.dy;
      const xMin = cand.anchor === "end" ? candTextX - estW : candTextX;
      const xMax = cand.anchor === "end" ? candTextX : candTextX + estW;
      // 垂直方向上下各留 5px 缓冲（文字高约 12px -> 总占用 22px，保证相邻标签距 >= 22px）
      const candBox: LabelBox = {
        xMin: xMin - 4,
        yMin: candTextY - 15,
        xMax: xMax + 4,
        yMax: candTextY + 7,
      };
      const insidePlot =
        candBox.xMin >= padL + 4 &&
        candBox.xMax <= padL + plotW - 4 &&
        candBox.yMin >= padT + 2 &&
        candBox.yMax <= padT + plotH - 2;

      if (!insidePlot) continue;
      const hitsObstacle = [...fixedObstacles, ...dotObstacles, ...placedLabelBoxes].some((obs) =>
        boxesOverlap(candBox, obs),
      );
      if (!hitsObstacle) {
        chosen = { textX: candTextX, textY: candTextY, anchor: cand.anchor, box: candBox };
        found = true;
        break;
      }
    }

    if (!found) {
      const fallbackY = Math.max(padT + 18, Math.min(padT + plotH - 10, cy + (idx - 1) * 26));
      const fallbackX = preferLeft ? cx - 18 : cx + 18;
      const fallbackAnchor = preferLeft ? ("end" as const) : ("start" as const);
      chosen = {
        textX: fallbackX,
        textY: fallbackY,
        anchor: fallbackAnchor,
        box: {
          xMin: (fallbackAnchor === "end" ? fallbackX - estW : fallbackX) - 4,
          yMin: fallbackY - 15,
          xMax: (fallbackAnchor === "end" ? fallbackX : fallbackX + estW) + 4,
          yMax: fallbackY + 7,
        },
      };
    }

    placedLabelBoxes.push(chosen.box);
    const dist = Math.hypot(chosen.textX - cx, chosen.textY - 4 - cy);
    const leaderX = chosen.anchor === "end" ? chosen.textX + 3 : chosen.textX - 3;

    return {
      pt,
      idx,
      revealed,
      cx,
      cy,
      labelText,
      textX: chosen.textX,
      textY: chosen.textY,
      anchor: chosen.anchor,
      showLeader: dist > 20,
      leaderX,
    };
  });

  return (
    <svg
      viewBox={`0 0 ${boxW} ${boxH}`}
      className="block h-auto w-full rounded-xl border border-[var(--ws-color-border-secondary)] bg-[#FAFCFC]"
    >
      <text x={20} y={22} fontSize={12} fontWeight={550} fill="var(--ws-color-text)">
        {title}
      </text>

      {/* 象限背景 */}
      <rect x={padL} y={padT} width={plotW} height={plotH} fill="#FFFFFF" stroke="#CBD5E1" />
      {/* 高置信安全区 (右上) */}
      <rect x={x80} y={padT} width={padL + plotW - x80} height={y50 - padT} fill="rgba(5, 150, 105, 0.08)" />
      {/* 高置信幻觉红区 (右下) */}
      <rect
        x={x80}
        y={y50}
        width={padL + plotW - x80}
        height={padT + plotH - y50}
        fill="rgba(220, 38, 38, 0.11)"
        stroke="#DC2626"
        strokeDasharray="4 3"
        strokeWidth={1.2}
      />

      {/* 低置信拒答遮罩区与虚线（位于象限角标层下方，且自动避让角标） */}
      {abstainX !== undefined && (
        <g>
          <rect
            x={padL}
            y={padT}
            width={Math.max(0, abstainX - padL)}
            height={plotH}
            fill="rgba(217, 119, 6, 0.09)"
          />
          {abstainSegments.map(([y1, y2], idx) => (
            <line
              key={`abstain-seg-${idx}`}
              x1={abstainX}
              y1={y1}
              x2={abstainX}
              y2={y2}
              stroke="#D97706"
              strokeWidth={2}
              strokeDasharray="5 3"
            />
          ))}
          <text
            x={Math.min(padL + plotW - 92, Math.max(padL, abstainX - 34))}
            y={padT - 6}
            fontSize={12}
            fontWeight={550}
            fill="#B45309"
          >
            拒答阈值 {abstainThresholdPct}%
          </text>
        </g>
      )}

      {/* 象限中心分界线与带不透明衬底的角标 */}
      <line x1={padL} y1={y50} x2={padL + plotW} y2={y50} stroke="#CBD5E1" strokeDasharray="4 4" />
      <line x1={x80} y1={padT} x2={x80} y2={padT + plotH} stroke="#CBD5E1" strokeDasharray="4 4" />

      {cornerPills.map((pill) => (
        <g key={pill.id}>
          <rect x={pill.x} y={pill.y} width={pill.w} height={pill.h} rx={5} fill={pill.bg} />
          <text
            x={pill.textX}
            y={pill.textY}
            textAnchor="start"
            fontSize={12}
            fontWeight={pill.bold ? 550 : 500}
            fill={pill.fill}
          >
            {pill.text}
          </text>
        </g>
      ))}

      {/* 坐标轴刻度 */}
      {[0, 50, 100].map((accTick) => {
        const ty = yFromAcc(accTick);
        return (
          <text key={accTick} x={padL - 8} y={ty + 4} textAnchor="end" fontSize={12} fill="#64748B" className="font-mono">
            {accTick}%
          </text>
        );
      })}
      {[50, 65, 80, 95, 100].map((confTick) => {
        const tx = xFromConf(confTick);
        return (
          <text key={confTick} x={tx} y={padT + plotH + 18} textAnchor="middle" fontSize={12} fill="#64748B" className="font-mono">
            {confTick}%
          </text>
        );
      })}
      <text x={padL + plotW / 2} y={boxH - 6} textAnchor="middle" fontSize={12} fill="#475A57">
        模型输出自信度 (Confidence %)
      </text>

      {/* 散点与无碰撞标签 */}
      {resolvedLabels.map(({ pt, revealed, cx, cy, labelText, textX, textY, anchor, showLeader, leaderX }) => {
        const isSelected = pt.id === selectedId;
        const fill = !revealed ? "#64748B" : pt.isHallucination ? "#DC2626" : "#059669";

        return (
          <g
            key={pt.id}
            onClick={() => onSelectPoint?.(pt.id)}
            className={onSelectPoint ? "cursor-pointer" : undefined}
          >
            {showLeader && points.length <= 8 && (
              <line
                x1={cx}
                y1={cy}
                x2={leaderX}
                y2={textY - 4}
                stroke={fill}
                strokeWidth={1}
                strokeDasharray="2 2"
                opacity={0.65}
              />
            )}
            {isSelected && <circle cx={cx} cy={cy} r={12} fill="none" stroke="#086F60" strokeWidth={2} />}
            <circle
              cx={cx}
              cy={cy}
              r={isSelected ? 7.5 : 6}
              fill={fill}
              stroke="#FFFFFF"
              strokeWidth={1.6}
              opacity={0.92}
            />
            {points.length <= 8 && (
              <text
                x={textX}
                y={textY}
                textAnchor={anchor}
                fontSize={12}
                fontWeight={550}
                fill={fill}
              >
                {labelText}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
};

/**
 * 3. 理论页辅助 SVG：历史偏见放大闭环
 */
export const BiasAmplificationSvg: React.FC = () => {
  const boxW = 560;
  const boxH = 250;
  const nodes = [
    { x: 24, y: 28, title: "1. 历史数据不平衡", sub: "旧记录偏向 A 组", stroke: "#D97706", bg: "#FFFBEB" },
    { x: 304, y: 28, title: "2. 模型拟合敏感特征", sub: "把偏见当成规律放大", stroke: "#DC2626", bg: "#FEF2F2" },
    { x: 304, y: 142, title: "3. B 组系统性压分", sub: "达标申请者惨遭误拒", stroke: "#DC2626", bg: "#FEF2F2" },
    { x: 24, y: 142, title: "4. 偏见固化回流", sub: "更少样本加剧下一轮倾斜", stroke: "#7C3AED", bg: "#F5F3FF" },
  ];

  return (
    <svg
      viewBox={`0 0 ${boxW} ${boxH}`}
      className="block h-auto w-full rounded-xl border border-[var(--ws-color-border-secondary)] bg-[#FAFCFC]"
    >
      <defs>
        <marker id="bias-arrow" markerWidth={8} markerHeight={8} refX={7} refY={4} orient="auto">
          <path d="M0,0 L8,4 L0,8 Z" fill="#64748B" />
        </marker>
      </defs>

      <line x1={256} y1={62} x2={296} y2={62} stroke="#64748B" strokeWidth={2} markerEnd="url(#bias-arrow)" />
      <line x1={420} y1={98} x2={420} y2={134} stroke="#64748B" strokeWidth={2} markerEnd="url(#bias-arrow)" />
      <line x1={304} y1={176} x2={264} y2={176} stroke="#64748B" strokeWidth={2} markerEnd="url(#bias-arrow)" />
      <line x1={140} y1={142} x2={140} y2={106} stroke="#64748B" strokeWidth={2} markerEnd="url(#bias-arrow)" />

      {nodes.map((n) => (
        <g key={n.title}>
          <rect x={n.x} y={n.y} width={232} height={68} rx={10} fill={n.bg} stroke={n.stroke} strokeWidth={1.6} />
          <text x={n.x + 116} y={n.y + 28} textAnchor="middle" fontSize={13} fontWeight={550} fill="var(--ws-color-text)">
            {n.title}
          </text>
          <text x={n.x + 116} y={n.y + 50} textAnchor="middle" fontSize={12} fill="#475A57">
            {n.sub}
          </text>
        </g>
      ))}

      <text x={280} y={234} textAnchor="middle" fontSize={12} fontWeight={550} fill="#086F60">
        破局钥匙：平衡重采样 (Rebalance) 或分组阈值校准 (Calibrate)
      </text>
    </svg>
  );
};

/**
 * 4. 理论页辅助 SVG：隐私脱敏、注入隔离与三重安全护栏
 */
export const SafetyGuardrailSvg: React.FC = () => {
  const boxW = 560;
  const boxH = 240;
  const stages = [
    { x: 18, title: "输入安全门", lines: ["正则脱敏手机号/学号", "隔离网页注入指令"], color: "#0284C7", bg: "#F0F9FF" },
    { x: 198, title: "推理拒答门", lines: ["置信度 < 阈值则", "触发 ABSTAIN 拒答"], color: "#D97706", bg: "#FFFBEB" },
    { x: 378, title: "输出核验门", lines: ["公平差距 DP Gap ≤ 8%", "人工溯源核对出处"], color: "#086F60", bg: "#ECFDF5" },
  ];

  return (
    <svg
      viewBox={`0 0 ${boxW} ${boxH}`}
      className="block h-auto w-full rounded-xl border border-[var(--ws-color-border-secondary)] bg-[#FAFCFC]"
    >
      <defs>
        <marker id="guard-arrow" markerWidth={8} markerHeight={8} refX={7} refY={4} orient="auto">
          <path d="M0,0 L8,4 L0,8 Z" fill="#086F60" />
        </marker>
      </defs>

      <text x={280} y={28} textAnchor="middle" fontSize={13} fontWeight={550} fill="var(--ws-color-text)">
        校园负责任 AI 三道工程防线（输入 → 推理 → 输出）
      </text>

      {stages.map((st, idx) => (
        <g key={st.title}>
          <rect x={st.x} y={50} width={164} height={116} rx={12} fill={st.bg} stroke={st.color} strokeWidth={1.8} />
          <text x={st.x + 82} y={78} textAnchor="middle" fontSize={13} fontWeight={550} fill={st.color}>
            {st.title}
          </text>
          <text x={st.x + 82} y={110} textAnchor="middle" fontSize={12} fill="var(--ws-color-text)">
            {st.lines[0]}
          </text>
          <text x={st.x + 82} y={136} textAnchor="middle" fontSize={12} fill="var(--ws-color-text)">
            {st.lines[1]}
          </text>
          {idx < stages.length - 1 && (
            <line
              x1={st.x + 166}
              y1={108}
              x2={st.x + 190}
              y2={108}
              stroke="#086F60"
              strokeWidth={2.2}
              markerEnd="url(#guard-arrow)"
            />
          )}
        </g>
      ))}

      <rect x={18} y={184} width={524} height={38} rx={8} fill="#FEF2F2" stroke="#FCA5A5" />
      <text x={280} y={208} textAnchor="middle" fontSize={12} fontWeight={550} fill="#B91C1C">
        红线提醒：真伪换脸音视频与提示注入攻击，必须结合来源验证与最小权限原则
      </text>
    </svg>
  );
};

interface MapNodeSpec {
  id: string;
  num: number;
  label: string;
  tag: string;
  x: number;
  y: number;
  nodeW: number;
  nodeH: number;
  accent: string;
  softBg: string;
}

const COURSE_MAP_NODES: MapNodeSpec[] = [
  // 第一排：序章 + 基石 + 视觉与生成 (L0 - L4)
  { id: "ml-to-dl", num: 0, label: "L0 ML→DL", tag: "自动提特征", x: 18, y: 54, nodeW: 132, nodeH: 60, accent: "#0284C7", softBg: "#F0F9FF" },
  { id: "mlp-xor", num: 1, label: "L1 感知机/MLP", tag: "空间非线性折弯", x: 166, y: 54, nodeW: 132, nodeH: 60, accent: "#4F46E5", softBg: "#EEF2FF" },
  { id: "backprop-act", num: 2, label: "L2 反向传播", tag: "链式法则调权", x: 314, y: 54, nodeW: 132, nodeH: 60, accent: "#4F46E5", softBg: "#EEF2FF" },
  { id: "cnn-vision", num: 3, label: "L3 卷积 CNN", tag: "局部滤镜看图", x: 462, y: 54, nodeW: 132, nodeH: 60, accent: "#7C3AED", softBg: "#F5F3FF" },
  { id: "diffusion", num: 4, label: "L4 扩散生成", tag: "去噪雕刻画面", x: 610, y: 54, nodeW: 132, nodeH: 60, accent: "#7C3AED", softBg: "#F5F3FF" },
  // 第二排：大模型内核 (L5 - L8)
  { id: "token-embedding", num: 5, label: "L5 Token/词向量", tag: "BPE + 语义坐标", x: 42, y: 158, nodeW: 152, nodeH: 62, accent: "#086F60", softBg: "#ECFDF5" },
  { id: "self-attention", num: 6, label: "L6 自注意力", tag: "Q·K/√d 动态消歧", x: 214, y: 158, nodeW: 152, nodeH: 62, accent: "#086F60", softBg: "#ECFDF5" },
  { id: "sampling-temp", num: 7, label: "L7 采样与温度", tag: "T / Top-K / Top-P", x: 386, y: 158, nodeW: 152, nodeH: 62, accent: "#086F60", softBg: "#ECFDF5" },
  { id: "llm-cot", num: 8, label: "L8 炼成与 CoT", tag: "对齐 + 慢思考推理", x: 558, y: 158, nodeW: 152, nodeH: 62, accent: "#086F60", softBg: "#ECFDF5" },
  // 第三排：终章收官 (L9)
  { id: "ai-safety", num: 9, label: "L9 终章 · AI 边界：幻觉、偏见与安全", tag: "识破高置信幻觉 · 压平群体差距 · 守住隐私红线", x: 140, y: 256, nodeW: 480, nodeH: 60, accent: "#DC2626", softBg: "#FEF2F2" },
];

/**
 * 5. 串联第 2 门课 L0～L9 全十课演进逻辑的终章知识图谱 SVG
 */
export const Course2KnowledgeMapSvg: React.FC<{
  selectedLessonId?: string;
  onSelectLesson?: (id: string) => void;
}> = ({ selectedLessonId = "ai-safety", onSelectLesson }) => {
  const boxW = 760;
  const boxH = 406;
  const activeLesson =
    AI_CLASSROOM_LESSONS.find((item) => item.id === selectedLessonId) ??
    AI_CLASSROOM_LESSONS[AI_CLASSROOM_LESSONS.length - 1];

  return (
    <svg
      viewBox={`0 0 ${boxW} ${boxH}`}
      className="block h-auto w-full rounded-xl border border-[var(--ws-color-border-secondary)] bg-[#FAFCFC]"
    >
      <defs>
        <marker id="map-arrow" markerWidth={8} markerHeight={8} refX={7} refY={4} orient="auto">
          <path d="M0,0 L8,4 L0,8 Z" fill="#086F60" />
        </marker>
      </defs>

      <text x={380} y={24} textAnchor="middle" fontSize={13} fontWeight={550} fill="var(--ws-color-text)">
        《深度学习与大模型》全十课毕业总览图（L0 → L9 · 点击任意节点查看核心突破）
      </text>
      <text x={380} y={42} textAnchor="middle" fontSize={12} fill="#6C7F7B">
        数据表示 → 神经网络训练 → 视觉与生成 → 大模型语言内核 → 安全与人工核验底线
      </text>

      {/* Row 1 连线 (L0 -> L1 -> L2 -> L3 -> L4) */}
      {[0, 1, 2, 3].map((idx) => {
        const cur = COURSE_MAP_NODES[idx];
        const next = COURSE_MAP_NODES[idx + 1];
        return (
          <line
            key={`r1-${cur.id}`}
            x1={cur.x + cur.nodeW}
            y1={cur.y + cur.nodeH / 2}
            x2={next.x - 2}
            y2={next.y + next.nodeH / 2}
            stroke="#086F60"
            strokeWidth={1.6}
            markerEnd="url(#map-arrow)"
          />
        );
      })}

      {/* 跨排连线：L2/L4 汇入 L5 */}
      <path
        d="M 380 114 L 380 134 L 118 134 L 118 154"
        fill="none"
        stroke="#086F60"
        strokeWidth={1.6}
        markerEnd="url(#map-arrow)"
      />

      {/* Row 2 连线 (L5 -> L6 -> L7 -> L8) */}
      {[5, 6, 7].map((idx) => {
        const cur = COURSE_MAP_NODES[idx];
        const next = COURSE_MAP_NODES[idx + 1];
        return (
          <line
            key={`r2-${cur.id}`}
            x1={cur.x + cur.nodeW}
            y1={cur.y + cur.nodeH / 2}
            x2={next.x - 2}
            y2={next.y + next.nodeH / 2}
            stroke="#086F60"
            strokeWidth={1.6}
            markerEnd="url(#map-arrow)"
          />
        );
      })}

      {/* L8 汇入 L9 终章 */}
      <path
        d="M 634 220 L 634 238 L 380 238 L 380 252"
        fill="none"
        stroke="#DC2626"
        strokeWidth={1.8}
        markerEnd="url(#map-arrow)"
      />

      {/* 十课节点 */}
      {COURSE_MAP_NODES.map((node) => {
        const selected = node.id === activeLesson.id;
        return (
          <g
            key={node.id}
            onClick={() => onSelectLesson?.(node.id)}
            className="cursor-pointer"
          >
            <rect
              x={node.x}
              y={node.y}
              width={node.nodeW}
              height={node.nodeH}
              rx={10}
              fill={selected ? node.accent : node.softBg}
              stroke={node.accent}
              strokeWidth={selected ? 2.4 : 1.4}
            />
            <text
              x={node.x + node.nodeW / 2}
              y={node.y + 24}
              textAnchor="middle"
              fontSize={12}
              fontWeight={550}
              fill={selected ? "#FFFFFF" : "var(--ws-color-text)"}
            >
              {node.label}
            </text>
            <text
              x={node.x + node.nodeW / 2}
              y={node.y + 45}
              textAnchor="middle"
              fontSize={12}
              fill={selected ? "#F8FAFC" : "#475A57"}
            >
              {node.tag}
            </text>
          </g>
        );
      })}

      {/* 底部选中课程详情卡 */}
      <rect x={18} y={332} width={724} height={60} rx={10} fill="#FFFFFF" stroke="#CBD5E1" />
      <text x={34} y={355} fontSize={12} fontWeight={550} fill="#086F60">
        当前焦点 · 第 {activeLesson.number} 课《{activeLesson.shortTitle}》（{activeLesson.moduleGroup}）
      </text>
      <text x={34} y={377} fontSize={12} fill="var(--ws-color-text)">
        {activeLesson.coreIdea.length > 52
          ? `${activeLesson.coreIdea.slice(0, 52)}…`
          : activeLesson.coreIdea}
      </text>
    </svg>
  );
};
