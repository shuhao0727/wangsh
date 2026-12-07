import React, { useMemo, useRef } from "react";
import { forwardMlp, type MlpModel, type MlpPoint } from "./mlpEngine";

interface MlpCanvasProps {
  points: MlpPoint[];
  /** 若传入 model 则绘制神经网络非线性决策热力图 */
  model?: MlpModel | null;
  /** 若传入 linearLine 则绘制单神经元直线 w1*x1 + w2*x2 + b = 0 */
  linearLine?: { w1: number; w2: number; b: number } | null;
  /** 可选探针点（可点击/拖拽查看实时预测概率） */
  probePoint?: { x1: number; x2: number } | null;
  onChangeProbe?: (x1: number, x2: number) => void;
  /** 点击空白处添加新点 */
  onCanvasClickAdd?: (x1: number, x2: number) => void;
  /** 点击已有圆点回调（如翻转标签或选中） */
  onClickPoint?: (pt: MlpPoint) => void;
  misIds?: string[];
  hintText?: string;
  projectorMode?: boolean;
}

const W = 540;
const H = 400;
const PAD_T = 20;
const PAD_R = 20;
const PAD_B = 44;
const PAD_L = 52;
const PW = W - PAD_L - PAD_R;
const PH = H - PAD_T - PAD_B;

function toPxX(x1: number): number {
  const c = Math.max(-1.12, Math.min(1.12, x1));
  return PAD_L + ((c + 1.12) / 2.24) * PW;
}
function toPxY(x2: number): number {
  const c = Math.max(-1.12, Math.min(1.12, x2));
  return PAD_T + PH - ((c + 1.12) / 2.24) * PH;
}
function fromClient(clientX: number, clientY: number, svg: SVGSVGElement) {
  const r = svg.getBoundingClientRect();
  const sx = ((clientX - r.left) / r.width) * W;
  const sy = ((clientY - r.top) / r.height) * H;
  const x1 = ((sx - PAD_L) / PW) * 2.24 - 1.12;
  const x2 = ((PAD_T + PH - sy) / PH) * 2.24 - 1.12;
  return {
    x1: Math.max(-1, Math.min(1, Number(x1.toFixed(2)))),
    x2: Math.max(-1, Math.min(1, Number(x2.toFixed(2)))),
  };
}

export const MlpCanvas: React.FC<MlpCanvasProps> = ({
  points,
  model = null,
  linearLine = null,
  probePoint = null,
  onChangeProbe,
  onCanvasClickAdd,
  onClickPoint,
  misIds = [],
  hintText,
  projectorMode = false,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const misSet = useMemo(() => new Set(misIds), [misIds]);

  const RES = 22;
  const gridCells = useMemo(() => {
    if (!model && !linearLine) return [];
    const cells: { gx: number; gy: number; prob: number }[] = [];
    for (let gy = 0; gy < RES; gy += 1) {
      const x2 = 1.12 - ((gy + 0.5) / RES) * 2.24;
      for (let gx = 0; gx < RES; gx += 1) {
        const x1 = -1.12 + ((gx + 0.5) / RES) * 2.24;
        let prob = 0.5;
        if (model) {
          prob = forwardMlp(model, x1, x2).prob;
        } else if (linearLine) {
          const z = linearLine.w1 * x1 + linearLine.w2 * x2 + linearLine.b;
          prob = 1 / (1 + Math.exp(-Math.max(-12, Math.min(12, z * 3))));
        }
        cells.push({ gx, gy, prob });
      }
    }
    return cells;
  }, [model, linearLine]);

  // 计算单神经元直线在画布矩形内的两个端点
  const lineEndpoints = useMemo(() => {
    if (!linearLine) return null;
    const { w1, w2, b } = linearLine;
    const eps = 1e-4;
    const pts: [number, number][] = [];
    if (Math.abs(w2) > eps) {
      for (const x1 of [-1.12, 1.12]) {
        const x2 = -(w1 * x1 + b) / w2;
        if (x2 >= -1.12 && x2 <= 1.12) pts.push([x1, x2]);
      }
    }
    if (Math.abs(w1) > eps) {
      for (const x2 of [-1.12, 1.12]) {
        const x1 = -(w2 * x2 + b) / w1;
        if (x1 > -1.12 && x1 < 1.12) pts.push([x1, x2]);
      }
    }
    if (pts.length < 2) return null;
    return {
      x1: toPxX(pts[0][0]),
      y1: toPxY(pts[0][1]),
      x2: toPxX(pts[1][0]),
      y2: toPxY(pts[1][1]),
    };
  }, [linearLine]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;
    if (onClickPoint && (e.target as Element)?.closest?.("[data-mlp-dot='true']")) return;
    const { x1, x2 } = fromClient(e.clientX, e.clientY, svgRef.current);
    if (onCanvasClickAdd) {
      onCanvasClickAdd(x1, x2);
    } else if (onChangeProbe) {
      onChangeProbe(x1, x2);
    }
  };

  const cellW = PW / RES;
  const cellH = PH / RES;
  const fontSize = projectorMode ? 13 : 12;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ws-color-text-secondary)]">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="h-2.5 w-2.5 rounded-full bg-[#086F60]" />
            <span>正类 (1)</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#D97706]" />
            <span>负类 (0)</span>
          </span>
          {misIds.length > 0 && (
            <span className="inline-flex items-center gap-1 font-medium text-red-600">
              <span>✕ 错判 ({misIds.length})</span>
            </span>
          )}
        </div>
        {hintText && <span className="text-[var(--ws-color-primary)]">{hintText}</span>}
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        onPointerDown={handlePointerDown}
        className="block h-auto w-full touch-none select-none rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] cursor-crosshair"
      >
        <rect x={PAD_L} y={PAD_T} width={PW} height={PH} fill="#FAFCFC" stroke="#DDE7E5" />

        {/* 决策热力背景 */}
        {gridCells.map((c) => {
          const isPos = c.prob >= 0.5;
          const strength = Math.abs(c.prob - 0.5) * 2; // 0..1
          const alpha = (0.06 + strength * 0.24).toFixed(2);
          const fill = isPos
            ? `rgba(8, 111, 96, ${alpha})`
            : `rgba(217, 119, 6, ${alpha})`;
          return (
            <rect
              key={`${c.gx}-${c.gy}`}
              x={PAD_L + c.gx * cellW}
              y={PAD_T + c.gy * cellH}
              width={cellW + 0.6}
              height={cellH + 0.6}
              fill={fill}
            />
          );
        })}

        {/* 网格与坐标轴 */}
        {[-1, -0.5, 0, 0.5, 1].map((t) => {
          const px = toPxX(t);
          const py = toPxY(t);
          return (
            <g key={t}>
              <line
                x1={px}
                y1={PAD_T}
                x2={px}
                y2={PAD_T + PH}
                stroke={t === 0 ? "#CBD5E1" : "#EBF1F0"}
                strokeWidth={t === 0 ? 1.2 : 1}
              />
              <line
                x1={PAD_L}
                y1={py}
                x2={PAD_L + PW}
                y2={py}
                stroke={t === 0 ? "#CBD5E1" : "#EBF1F0"}
                strokeWidth={t === 0 ? 1.2 : 1}
              />
              <text
                x={px}
                y={PAD_T + PH + 18}
                textAnchor="middle"
                fontSize={fontSize}
                fill="#64748B"
                className="font-mono"
              >
                {t}
              </text>
              <text
                x={PAD_L - 10}
                y={py + 4}
                textAnchor="end"
                fontSize={fontSize}
                fill="#64748B"
                className="font-mono"
              >
                {t}
              </text>
            </g>
          );
        })}

        <text
          x={PAD_L + PW / 2}
          y={H - 8}
          textAnchor="middle"
          fontSize={fontSize}
          fontWeight={500}
          fill="var(--ws-color-text-secondary)"
        >
          输入特征 x₁
        </text>
        <text
          x={16}
          y={PAD_T + PH / 2}
          textAnchor="middle"
          fontSize={fontSize}
          fontWeight={500}
          fill="var(--ws-color-text-secondary)"
          transform={`rotate(-90 16 ${PAD_T + PH / 2})`}
        >
          输入特征 x₂
        </text>

        {/* 单神经元分界直线 */}
        {lineEndpoints && (
          <line
            x1={lineEndpoints.x1}
            y1={lineEndpoints.y1}
            x2={lineEndpoints.x2}
            y2={lineEndpoints.y2}
            stroke="var(--ws-color-text)"
            strokeWidth={2.6}
            strokeDasharray="6 4"
          />
        )}

        {/* 样本点 */}
        {points.map((pt) => {
          const cx = toPxX(pt.x1);
          const cy = toPxY(pt.x2);
          const isPos = pt.label === 1;
          const isMis = misSet.has(pt.id);
          return (
            <g
              key={pt.id}
              data-mlp-dot="true"
              onClick={(e) => {
                if (onClickPoint) {
                  e.stopPropagation();
                  onClickPoint(pt);
                }
              }}
              role={onClickPoint ? "button" : undefined}
              tabIndex={onClickPoint ? 0 : undefined}
              aria-label={onClickPoint ? `样本点 (${pt.x1}, ${pt.x2}) 类别 ${pt.label}` : undefined}
              onKeyDown={
                onClickPoint
                  ? (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        e.stopPropagation();
                        onClickPoint(pt);
                      }
                    }
                  : undefined
              }
              className={onClickPoint ? "cursor-pointer" : undefined}
            >
              <circle cx={cx} cy={cy} r={11} fill="transparent" />
              {isPos ? (
                <circle cx={cx} cy={cy} r={6} fill="#086F60" stroke="#FFFFFF" strokeWidth={1.8} />
              ) : (
                <rect
                  x={cx - 5.5}
                  y={cy - 5.5}
                  width={11}
                  height={11}
                  rx={2.5}
                  fill="#D97706"
                  stroke="#FFFFFF"
                  strokeWidth={1.8}
                />
              )}
              {isMis && (
                <g stroke="#DC2626" strokeWidth={2.2} strokeLinecap="round">
                  <line x1={cx - 8} y1={cy - 8} x2={cx + 8} y2={cy + 8} />
                  <line x1={cx + 8} y1={cy - 8} x2={cx - 8} y2={cy + 8} />
                </g>
              )}
            </g>
          );
        })}

        {/* 探针星标 */}
        {probePoint && (
          <g className="pointer-events-none">
            <circle
              cx={toPxX(probePoint.x1)}
              cy={toPxY(probePoint.x2)}
              r={11}
              fill="rgba(79,70,229,0.16)"
              stroke="#4F46E5"
              strokeWidth={1.8}
            />
            <polygon
              points={`${toPxX(probePoint.x1)},${toPxY(probePoint.x2) - 7} ${toPxX(probePoint.x1) + 7},${toPxY(probePoint.x2)} ${toPxX(probePoint.x1)},${toPxY(probePoint.x2) + 7} ${toPxX(probePoint.x1) - 7},${toPxY(probePoint.x2)}`}
              fill="#4F46E5"
              stroke="#FFFFFF"
              strokeWidth={1.5}
            />
          </g>
        )}
      </svg>
    </div>
  );
};

/** 实时神经网络权重拓扑图（连线粗细与颜色随反向传播实时跳动） */
export const MlpNetworkDiagram: React.FC<{
  model: MlpModel;
  probe?: { x1: number; x2: number } | null;
}> = ({ model, probe }) => {
  const trace = useMemo(
    () => (probe ? forwardMlp(model, probe.x1, probe.x2) : null),
    [model, probe],
  );
  const svgW = 340;
  const svgH = Math.max(210, model.hiddenSize * 34 + 36);
  const xIn = 52;
  const xHid = 172;
  const xOut = 288;
  const inYs = [svgH * 0.34, svgH * 0.66];
  const hidYs = Array.from(
    { length: model.hiddenSize },
    (_, i) => ((i + 0.5) / model.hiddenSize) * (svgH - 44) + 22,
  );
  const outY = svgH / 2;

  const weightStyle = (w: number) => ({
    stroke: w >= 0 ? "#086F60" : "#DC2626",
    strokeWidth: Math.max(1, Math.min(4.5, Math.abs(w) * 1.15)),
    opacity: Math.max(0.28, Math.min(0.95, Math.abs(w) * 0.45 + 0.2)),
  });

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs text-[var(--ws-color-text-secondary)]">
        <span className="font-medium text-[var(--ws-color-text)]">
          网络拓扑与实时权重（2 → {model.hiddenSize} → 1）
        </span>
        <span className="text-xs">
          <span className="text-[#086F60]">绿线正权</span> · <span className="text-red-600">红线负权</span>
        </span>
      </div>
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="block h-auto w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[#FAFCFC]"
      >
        {/* 输入 -> 隐藏层连线 */}
        {hidYs.map((hy, h) =>
          inYs.map((iy, i) => (
            <line
              key={`w1-${h}-${i}`}
              x1={xIn}
              y1={iy}
              x2={xHid}
              y2={hy}
              {...weightStyle(model.w1[h][i])}
            />
          )),
        )}
        {/* 隐藏层 -> 输出连线 */}
        {hidYs.map((hy, h) => (
          <line
            key={`w2-${h}`}
            x1={xHid}
            y1={hy}
            x2={xOut}
            y2={outY}
            {...weightStyle(model.w2[h])}
          />
        ))}

        {/* 输入节点 */}
        {inYs.map((iy, idx) => (
          <g key={`in-${idx}`}>
            <circle cx={xIn} cy={iy} r={16} fill="#FFFFFF" stroke="var(--ws-color-text)" strokeWidth={1.8} />
            <text
              x={xIn}
              y={iy + 4}
              textAnchor="middle"
              fontSize={12}
              fontWeight={550}
              fill="var(--ws-color-text)"
              className="font-mono"
            >
              x{idx + 1}
            </text>
          </g>
        ))}

        {/* 隐藏层节点 */}
        {hidYs.map((hy, h) => {
          const act = trace?.hiddenAct[h];
          return (
            <g key={`hid-${h}`}>
              <circle
                cx={xHid}
                cy={hy}
                r={13}
                fill={act !== undefined ? (act >= 0 ? "#E6F4F1" : "#FEF3C7") : "#FFFFFF"}
                stroke="#086F60"
                strokeWidth={1.8}
              />
              <text
                x={xHid}
                y={hy + 4}
                textAnchor="middle"
                fontSize={12}
                fontWeight={500}
                fill="var(--ws-color-text)"
                className="font-mono"
              >
                h{h + 1}
              </text>
            </g>
          );
        })}

        {/* 输出节点 */}
        <g>
          <circle
            cx={xOut}
            cy={outY}
            r={18}
            fill={trace ? (trace.prob >= 0.5 ? "#086F60" : "#D97706") : "#086F60"}
            stroke="#FFFFFF"
            strokeWidth={2}
          />
          <text
            x={xOut}
            y={outY + 4}
            textAnchor="middle"
            fontSize={12}
            fontWeight={550}
            fill="#FFFFFF"
            className="font-mono"
          >
            {trace ? trace.prob.toFixed(2) : "ŷ"}
          </text>
        </g>
      </svg>
    </div>
  );
};
