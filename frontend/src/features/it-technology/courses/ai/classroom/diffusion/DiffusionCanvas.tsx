import React from "react";
import {
  computeAlphaBar,
  type DiffusionFrame,
  type DiffusionSchedule,
  type RgbPixelGrid,
} from "./diffusionEngine";

/**
 * 1. 16×16 RGB 矢量像素画布 SVG（高清无锯齿渲染任何去噪/加噪中间帧）
 */
export const RgbPixelGridSvg: React.FC<{
  grid: RgbPixelGrid;
  caption?: string;
  compact?: boolean;
}> = ({ grid, caption, compact = false }) => {
  const cell = 10;
  const size = 16 * cell;
  return (
    <div className={compact ? "space-y-1" : "space-y-1.5"}>
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="block h-auto w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-slate-900"
      >
        {grid.map((row, r) =>
          row.map((rgb, c) => {
            const rr = Math.round(rgb[0] * 255);
            const gg = Math.round(rgb[1] * 255);
            const bb = Math.round(rgb[2] * 255);
            return (
              <rect
                key={`${r}-${c}`}
                x={c * cell}
                y={r * cell}
                width={cell + 0.3}
                height={cell + 0.3}
                fill={`rgb(${rr}, ${gg}, ${bb})`}
              />
            );
          }),
        )}
      </svg>
      {caption && (
        <div className="text-center font-mono text-xs text-[var(--ws-color-text-secondary)]">
          {caption}
        </div>
      )}
    </div>
  );
};

/**
 * 2. 反向去噪五阶段演化胶片条（可点击聚焦中间帧）
 */
export const DenoiseFilmstripSvg: React.FC<{
  frames: DiffusionFrame[];
  selectedIdx: number;
  onSelectFrame: (idx: number) => void;
}> = ({ frames, selectedIdx, onSelectFrame }) => {
  if (frames.length === 0) return null;
  const pickIndices = Array.from(
    new Set([
      0,
      Math.floor((frames.length - 1) * 0.25),
      Math.floor((frames.length - 1) * 0.55),
      Math.floor((frames.length - 1) * 0.8),
      frames.length - 1,
    ]),
  );

  const gridColsClass =
    pickIndices.length <= 2
      ? "grid-cols-2"
      : pickIndices.length === 3
        ? "grid-cols-3"
        : pickIndices.length === 4
          ? "grid-cols-4"
          : "grid-cols-5";

  return (
    <div className={`grid ${gridColsClass} gap-2`}>
      {pickIndices.map((idx) => {
        const f = frames[idx];
        const active = selectedIdx === idx;
        return (
          <button
            key={idx}
            type="button"
            onClick={() => onSelectFrame(idx)}
            className={`rounded-lg border p-1.5 text-left transition-all ${
              active
                ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] ring-1 ring-[var(--ws-color-primary)]"
                : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]"
            }`}
          >
            <RgbPixelGridSvg grid={f.image} compact />
            <div className="mt-1 text-center font-mono text-xs font-medium text-[var(--ws-color-text)]">
              {f.tLabel}
            </div>
          </button>
        );
      })}
    </div>
  );
};

/**
 * 3. 加噪/信号衰减调度曲线与 PSNR 恢复图 SVG
 */
export const NoiseScheduleSvg: React.FC<{
  schedule: DiffusionSchedule;
  currentT: number;
  totalT: number;
}> = ({ schedule, currentT, totalT }) => {
  const wSvg = 520;
  const hSvg = 188;
  const padL = 48;
  const padR = 24;
  const padT = 26;
  const padB = 34;
  const pW = wSvg - padL - padR;
  const pH = hSvg - padT - padB;

  const sigPts: string[] = [];
  const noisePts: string[] = [];
  for (let i = 0; i <= 20; i += 1) {
    const ab = computeAlphaBar(i, 20, schedule);
    const x = padL + (i / 20) * pW;
    const ySig = padT + (1 - Math.sqrt(ab)) * pH;
    const yNoi = padT + (1 - Math.sqrt(1 - ab)) * pH;
    sigPts.push(`${x.toFixed(1)},${ySig.toFixed(1)}`);
    noisePts.push(`${x.toFixed(1)},${yNoi.toFixed(1)}`);
  }

  const curX = padL + (currentT / Math.max(1, totalT)) * pW;
  const curAb = computeAlphaBar(currentT, totalT, schedule);

  return (
    <svg
      viewBox={`0 0 ${wSvg} ${hSvg}`}
      className="block h-auto w-full rounded-xl border border-[var(--ws-color-border-secondary)] bg-[#FAFCFC]"
    >
      <text x={padL} y={18} fontSize={12} fontWeight={550} fill="var(--ws-color-text-secondary)">
        信号占比 √ᾱ_t (绿) vs 噪声占比 √(1-ᾱ_t) (红) · 调度：{schedule}
      </text>
      <rect x={padL} y={padT} width={pW} height={pH} fill="#FFFFFF" stroke="#E2E8F0" />
      <polyline fill="none" stroke="#086F60" strokeWidth={2.5} points={sigPts.join(" ")} />
      <polyline fill="none" stroke="#DC2626" strokeWidth={2.5} strokeDasharray="5 3" points={noisePts.join(" ")} />
      <line x1={curX} y1={padT} x2={curX} y2={padT + pH} stroke="#2563EB" strokeWidth={2} />
      <circle
        cx={curX}
        cy={padT + (1 - Math.sqrt(curAb)) * pH}
        r={5}
        fill="#086F60"
        stroke="#FFFFFF"
        strokeWidth={1.5}
      />
      <text x={padL} y={hSvg - 10} fontSize={12} fill="#64748B" className="font-mono">
        t=0 (原图)
      </text>
      <text x={padL + pW} y={hSvg - 10} textAnchor="end" fontSize={12} fill="#64748B" className="font-mono">
        t={totalT} (纯雪花)
      </text>
    </svg>
  );
};
