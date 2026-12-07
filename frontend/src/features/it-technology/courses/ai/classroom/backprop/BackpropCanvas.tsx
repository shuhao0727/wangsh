import React, { useMemo, useState } from "react";
import {
  ACT_META,
  evalActivation,
  evalActivationDeriv,
  type BackpropActKind,
  type BackpropEdgeId,
  type BackpropStepTrace,
  type DeepGradientFlowResult,
  type RaceSeriesEntry,
} from "./backpropEngine";

const ACT_COLORS: Record<"relu" | "tanh" | "sigmoid" | "linear", string> = {
  relu: "#086F60",
  tanh: "#2563EB",
  sigmoid: "#D97706",
  linear: "#94A3B8",
};

/**
 * 1. 可点击 2→2→1 反向传播计算图 SVG
 * 展示前向数值（上行）与反向梯度追责流（红/绿箭头粗细与可点击公式）。
 */
export const BackpropFlowGraphSvg: React.FC<{
  trace: BackpropStepTrace;
  phase: "forward" | "backward" | "update";
  selectedEdgeId: BackpropEdgeId;
  onSelectEdge: (id: BackpropEdgeId) => void;
  projectorMode?: boolean;
}> = ({ trace, phase, selectedEdgeId, onSelectEdge, projectorMode = false }) => {
  const W = 580;
  const H = 264;
  const xIn = 78;
  const xHid = 285;
  const xOut = 492;
  const inYs = [74, 190];
  const hidYs = [74, 190];
  const outY = 132;
  const fz = projectorMode ? 13 : 12;

  const maxAbsGrad = Math.max(
    0.05,
    ...trace.edges.map((e) => e.absGrad),
  );

  const edgeCoordMap: Record<BackpropEdgeId, { x1: number; y1: number; x2: number; y2: number; lx: number; ly: number }> = {
    w11: { x1: xIn + 22, y1: inYs[0], x2: xHid - 32, y2: hidYs[0], lx: 174, ly: 58 },
    w12: { x1: xIn + 22, y1: inYs[1] - 8, x2: xHid - 32, y2: hidYs[0] + 10, lx: 152, ly: 108 },
    w21: { x1: xIn + 22, y1: inYs[0] + 8, x2: xHid - 32, y2: hidYs[1] - 10, lx: 152, ly: 162 },
    w22: { x1: xIn + 22, y1: inYs[1], x2: xHid - 32, y2: hidYs[1], lx: 174, ly: 212 },
    w_out1: { x1: xHid + 32, y1: hidYs[0] + 6, x2: xOut - 30, y2: outY - 8, lx: 392, ly: 82 },
    w_out2: { x1: xHid + 32, y1: hidYs[1] - 6, x2: xOut - 30, y2: outY + 8, lx: 392, ly: 188 },
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ws-color-text-secondary)]">
        <span className="font-medium text-[var(--ws-color-text)]">
          2 → 2 → 1 神经连线算图（点击任意连线查看链式求导公式）
        </span>
        <span className="font-mono">
          Loss = {trace.loss.toFixed(4)} → 更新后 {trace.nextLoss.toFixed(4)}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full rounded-xl border border-[var(--ws-color-border-secondary)] bg-[#FAFCFC]"
      >
        <text x={xIn} y={24} textAnchor="middle" fontSize={fz} fontWeight={550} fill="#475569">
          输入层 x
        </text>
        <text x={xHid} y={24} textAnchor="middle" fontSize={fz} fontWeight={550} fill="#086F60">
          隐藏层 ({ACT_META[trace.act].shortName})
        </text>
        <text x={xOut} y={24} textAnchor="middle" fontSize={fz} fontWeight={550} fill="#B45309">
          输出预测 ŷ
        </text>

        {trace.edges.map((edge) => {
          const pos = edgeCoordMap[edge.id];
          const isSelected = selectedEdgeId === edge.id;
          const blameRatio = Math.min(1, edge.absGrad / maxAbsGrad);
          const strokeWidth = isSelected
            ? 4.2
            : phase === "forward"
              ? 2.2
              : Math.max(1.5, 1.5 + blameRatio * 3.4);
          const strokeColor =
            phase === "forward"
              ? edge.weight >= 0
                ? "#086F60"
                : "#64748B"
              : edge.absGrad < 1e-4
                ? "#CBD5E1"
                : edge.grad > 0
                  ? "#DC2626"
                  : "#086F60";

          const shownVal =
            phase === "forward"
              ? `w=${edge.weight.toFixed(2)}`
              : phase === "backward"
                ? `g=${edge.grad.toFixed(2)}`
                : `${edge.weight.toFixed(2)}→${edge.nextWeight.toFixed(2)}`;

          return (
            <g
              key={edge.id}
              onClick={() => onSelectEdge(edge.id)}
              className="cursor-pointer"
              tabIndex={0}
              role="button"
              aria-label={`检查连线 ${edge.label}`}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectEdge(edge.id);
                }
              }}
            >
              <line
                x1={pos.x1}
                y1={pos.y1}
                x2={pos.x2}
                y2={pos.y2}
                stroke="transparent"
                strokeWidth={14}
              />
              <line
                x1={pos.x1}
                y1={pos.y1}
                x2={pos.x2}
                y2={pos.y2}
                stroke={strokeColor}
                strokeWidth={strokeWidth}
                strokeDasharray={phase === "backward" && edge.absGrad > 1e-4 ? "6 3" : undefined}
              />
              <rect
                x={pos.lx - 44}
                y={pos.ly - 11}
                width={88}
                height={18}
                rx={4}
                fill={isSelected ? "#EFF6FF" : "#FFFFFF"}
                stroke={isSelected ? "#2563EB" : "#CBD5E1"}
                strokeWidth={isSelected ? 1.5 : 1}
              />
              <text
                x={pos.lx}
                y={pos.ly + 2}
                textAnchor="middle"
                fontSize={12}
                fontWeight={isSelected ? 550 : 500}
                fill={isSelected ? "#1D4ED8" : "var(--ws-color-text-secondary)"}
                className="font-mono"
              >
                {shownVal}
              </text>
            </g>
          );
        })}

        {/* 输入节点 */}
        {[trace.x1, trace.x2].map((val, idx) => (
          <g key={`x-${idx}`}>
            <circle cx={xIn} cy={inYs[idx]} r={21} fill="#FFFFFF" stroke="var(--ws-color-text)" strokeWidth={1.8} />
            <text x={xIn} y={inYs[idx] - 2} textAnchor="middle" fontSize={12} fontWeight={550} fill="var(--ws-color-text)">
              x{idx + 1}
            </text>
            <text x={xIn} y={inYs[idx] + 13} textAnchor="middle" fontSize={12} fill="#475569" className="font-mono">
              {val.toFixed(1)}
            </text>
          </g>
        ))}

        {/* 隐藏层节点 */}
        {[0, 1].map((h) => {
          const dead = Math.abs(trace.daDz[h]) < 1e-5;
          return (
            <g key={`h-${h}`}>
              <circle
                cx={xHid}
                cy={hidYs[h]}
                r={32}
                fill={dead ? "#FEF2F2" : "#E6F4F1"}
                stroke={dead ? "#DC2626" : "#086F60"}
                strokeWidth={2}
              />
              <text
                x={xHid}
                y={hidYs[h] - 5}
                textAnchor="middle"
                fontSize={12}
                fontWeight={550}
                fill="var(--ws-color-text)"
              >
                h{h + 1}
              </text>
              <text
                x={xHid}
                y={hidYs[h] + 10}
                textAnchor="middle"
                fontSize={12}
                fill={dead ? "#DC2626" : "#086F60"}
                className="font-mono"
              >
                {phase === "backward" ? `f'=${trace.daDz[h].toFixed(2)}` : `a=${trace.ah[h].toFixed(2)}`}
              </text>
            </g>
          );
        })}

        {/* 输出节点 */}
        <g>
          <circle
            cx={xOut}
            cy={outY}
            r={30}
            fill={Math.abs(trace.dOut) < 0.2 ? "#E6F4F1" : "#FEF3C7"}
            stroke={Math.abs(trace.dOut) < 0.2 ? "#086F60" : "#D97706"}
            strokeWidth={2.2}
          />
          <text x={xOut} y={outY - 4} textAnchor="middle" fontSize={12} fontWeight={550} fill="var(--ws-color-text)">
            ŷ={trace.yHat.toFixed(2)}
          </text>
          <text x={xOut} y={outY + 11} textAnchor="middle" fontSize={12} fill="#B45309" className="font-mono">
            y={trace.target}
          </text>
        </g>

        <text x={W / 2} y={H - 10} textAnchor="middle" fontSize={12} fill="#64748B">
          {phase === "forward"
            ? "阶段 1：前向算出预测值 ŷ 与交叉熵误差 Loss"
            : phase === "backward"
              ? "阶段 2：红/绿粗线显示误差梯度 ∂L/∂w 追责大小（灰线表示梯度接近零）"
              : "阶段 3：按 w_new = w - lr · ∂L/∂w 自动进化"}
        </text>
      </svg>
    </div>
  );
};

/**
 * 2. 激活函数 f(z) 与导数 f'(z) 双联探针图
 */
export const ActivationDerivDualSvg: React.FC<{
  act: BackpropActKind;
  probeZ: number;
  onChangeProbeZ: (z: number) => void;
}> = ({ act, probeZ, onChangeProbeZ }) => {
  const W = 540;
  const H = 220;
  const midX = 270;
  const padT = 26;
  const padB = 34;

  const renderPanel = (isDeriv: boolean, xStart: number) => {
    const pW = 220;
    const pH = H - padT - padB;
    const xs = Array.from({ length: 41 }, (_, i) => -5 + i * 0.25);
    const ys = xs.map((z) => (isDeriv ? evalActivationDeriv(z, act) : evalActivation(z, act)));
    const yMin = isDeriv ? -0.2 : act === "tanh" ? -1.4 : act === "linear" ? -5 : -0.6;
    const yMax = isDeriv ? 1.3 : act === "linear" ? 5 : 2.6;

    const toPx = (x: number) => xStart + ((x + 5) / 10) * pW;
    const toPy = (y: number) =>
      padT + pH - ((Math.max(yMin, Math.min(yMax, y)) - yMin) / (yMax - yMin)) * pH;

    const pts = xs.map((x, idx) => `${toPx(x)},${toPy(ys[idx])}`).join(" ");
    const valAtProbe = isDeriv ? evalActivationDeriv(probeZ, act) : evalActivation(probeZ, act);
    const px = toPx(probeZ);
    const py = toPy(valAtProbe);

    return (
      <g>
        <text x={xStart + pW / 2} y={18} textAnchor="middle" fontSize={12} fontWeight={550} fill="var(--ws-color-text-secondary)">
          {isDeriv ? `导数斜率 f'(z) = ${valAtProbe.toFixed(3)}` : `激活值 f(z) = ${valAtProbe.toFixed(3)}`}
        </text>
        <rect x={xStart} y={padT} width={pW} height={pH} fill="#FFFFFF" stroke="#E2E8F0" />
        <line x1={xStart} y1={toPy(0)} x2={xStart + pW} y2={toPy(0)} stroke="#CBD5E1" strokeWidth={1} />
        <line x1={toPx(0)} y1={padT} x2={toPx(0)} y2={padT + pH} stroke="#CBD5E1" strokeWidth={1} />
        <polyline
          fill="none"
          stroke={isDeriv ? "#DC2626" : "#086F60"}
          strokeWidth={2.4}
          points={pts}
        />
        <line x1={px} y1={padT} x2={px} y2={padT + pH} stroke="#2563EB" strokeDasharray="3 3" />
        <circle cx={px} cy={py} r={5} fill="#2563EB" stroke="#FFFFFF" strokeWidth={1.5} />
        <text x={xStart} y={H - 10} fontSize={12} fill="#64748B" className="font-mono">
          z=-5
        </text>
        <text x={xStart + pW} y={H - 10} textAnchor="end" fontSize={12} fill="#64748B" className="font-mono">
          z=+5
        </text>
      </g>
    );
  };

  return (
    <div className="space-y-2">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full rounded-xl border border-[var(--ws-color-border-secondary)] bg-[#FAFCFC]"
      >
        {renderPanel(false, 24)}
        {renderPanel(true, midX + 22)}
      </svg>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <span className="font-medium text-[var(--ws-color-text-secondary)]">拖动输入强度 z 探测导数：</span>
        <input
          type="range"
          min={-5}
          max={5}
          step={0.25}
          value={probeZ}
          onChange={(e) => onChangeProbeZ(Number(e.target.value))}
          className="flex-1 accent-[var(--ws-color-primary)]"
          aria-label="探测激活函数输入 z"
        />
        <span className="font-mono font-medium tabular-nums text-[var(--ws-color-primary)]">
          z = {probeZ.toFixed(2)}
        </span>
      </div>
    </div>
  );
};

/**
 * 3. 深层梯度回传衰减条形图
 */
export const GradientDecayBarSvg: React.FC<{ flow: DeepGradientFlowResult }> = ({ flow }) => {
  const W = 520;
  const H = 190;
  const padL = 56;
  const padR = 24;
  const padT = 26;
  const padB = 34;
  const pW = W - padL - padR;
  const pH = H - padT - padB;
  const n = flow.layerMagnitudes.length;
  const barSlot = pW / Math.max(1, n);
  const barW = Math.min(44, barSlot * 0.62);

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="block h-auto w-full rounded-xl border border-[var(--ws-color-border-secondary)] bg-[#FAFCFC]"
    >
      <text x={padL} y={18} fontSize={12} fontWeight={550} fill="var(--ws-color-text-secondary)">
        各隐藏层收到的梯度强度（相对输出层 = 1.00）
      </text>
      <rect x={padL} y={padT} width={pW} height={pH} fill="#FFFFFF" stroke="#E2E8F0" />
      {flow.layerMagnitudes.map((mag, idx) => {
        const clamped = Math.min(1.5, mag);
        const hBar = Math.max(2, (clamped / 1.5) * pH);
        const x = padL + idx * barSlot + (barSlot - barW) / 2;
        const y = padT + pH - hBar;
        const danger = mag < 0.05;
        const insideBar = y - 6 < padT + 14;
        return (
          <g key={idx}>
            <rect
              x={x}
              y={y}
              width={barW}
              height={hBar}
              rx={4}
              fill={danger ? "#DC2626" : "#086F60"}
              opacity={0.85}
            />
            <text
              x={x + barW / 2}
              y={insideBar ? padT + 16 : Math.max(padT + 14, y - 6)}
              textAnchor="middle"
              fontSize={12}
              fontWeight={550}
              fill={insideBar ? "#FFFFFF" : danger ? "#DC2626" : "#086F60"}
              className="font-mono"
            >
              {mag >= 0.01 ? mag.toFixed(2) : mag.toExponential(0)}
            </text>
            <text
              x={x + barW / 2}
              y={H - 12}
              textAnchor="middle"
              fontSize={12}
              fill="#475569"
              className="font-mono"
            >
              {idx === 0 ? "L1(浅)" : idx === n - 1 ? `L${idx + 1}(深)` : `L${idx + 1}`}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

/**
 * 4. 四激活函数同屏训练曲线对比 SVG
 */
export const ActivationRaceChartSvg: React.FC<{
  series: RaceSeriesEntry[];
  metric: "accuracy" | "loss";
}> = ({ series, metric }) => {
  const [hoveredAct, setHoveredAct] = useState<string | null>(null);
  const W = 520;
  const H = 215;
  const padL = 48;
  const padR = 20;
  const padT = 20;
  const padB = 34;
  const pW = W - padL - padR;
  const pH = H - padT - padB;

  const { maxEp, maxY } = useMemo(() => {
    const allPts = series.flatMap((s) => s.history);
    const mEp = Math.max(1, ...allPts.map((p) => p.epoch));
    const mY =
      metric === "accuracy"
        ? 100
        : Math.max(0.8, ...allPts.map((p) => p.loss));
    return { maxEp: mEp, maxY: mY };
  }, [series, metric]);

  const toX = (ep: number) => padL + (ep / maxEp) * pW;
  const toY = (val: number) =>
    padT + pH - (Math.max(0, Math.min(maxY, val)) / maxY) * pH;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-[var(--ws-color-text)]">
          四激活同屏竞速（{metric === "accuracy" ? "准确率 % ↑" : "交叉熵 Loss ↓"}）
        </span>
        <div className="flex flex-wrap items-center gap-3">
          {series.map((s) => (
            <button
              key={s.act}
              type="button"
              onMouseEnter={() => setHoveredAct(s.act)}
              onMouseLeave={() => setHoveredAct(null)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ws-color-text-secondary)]"
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: ACT_COLORS[s.act] }}
              />
              <span>
                {s.label} ({s.finalAccuracy.toFixed(0)}%)
              </span>
            </button>
          ))}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full rounded-xl border border-[var(--ws-color-border-secondary)] bg-[#FAFCFC]"
      >
        <rect x={padL} y={padT} width={pW} height={pH} fill="#FFFFFF" stroke="#E2E8F0" />
        {[0, 0.5, 1].map((frac) => {
          const val = maxY * frac;
          const y = toY(val);
          return (
            <g key={frac}>
              <line x1={padL} y1={y} x2={padL + pW} y2={y} stroke="#F1F5F9" />
              <text x={padL - 8} y={y + 4} textAnchor="end" fontSize={12} fill="#64748B" className="font-mono">
                {metric === "accuracy" ? `${Math.round(val)}%` : val.toFixed(1)}
              </text>
            </g>
          );
        })}

        {series.map((s) => {
          const pts = s.history
            .map((h) => `${toX(h.epoch)},${toY(metric === "accuracy" ? h.accuracy : h.loss)}`)
            .join(" ");
          const dimmed = hoveredAct !== null && hoveredAct !== s.act;
          return (
            <polyline
              key={s.act}
              fill="none"
              stroke={ACT_COLORS[s.act]}
              strokeWidth={hoveredAct === s.act ? 3.2 : 2.2}
              strokeDasharray={s.act === "linear" ? "5 4" : undefined}
              opacity={dimmed ? 0.25 : 0.95}
              points={pts}
            />
          );
        })}

        <text x={padL} y={H - 10} fontSize={12} fill="#64748B" className="font-mono">
          Epoch 0
        </text>
        <text x={padL + pW} y={H - 10} textAnchor="end" fontSize={12} fill="#64748B" className="font-mono">
          Epoch {maxEp}
        </text>
      </svg>
    </div>
  );
};
