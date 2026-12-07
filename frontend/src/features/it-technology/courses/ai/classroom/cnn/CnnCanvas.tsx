import React, { useEffect, useRef, useState } from "react";
import { MathFormula } from "../../../../classroom/MathFormula";
import {
  applyConv2d,
  compareMlpVsCnnParams,
  IMG_SIZE,
  inspectConvPatch,
} from "./cnnEngine";

function clampKernelValue(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number(val.toFixed(4))));
}

export interface KernelCellInputProps {
  value: number;
  min: number;
  max: number;
  step: number;
  ariaLabel: string;
  className?: string;
  onCommit: (nextVal: number) => void;
}

/** 支持清空、负号与小数中间态而不回弹的卷积核单元格输入框 */
export const KernelCellInput: React.FC<KernelCellInputProps> = ({
  value,
  min,
  max,
  step,
  ariaLabel,
  className,
  onCommit,
}) => {
  const [draft, setDraft] = useState(() => String(value));
  const prevValueRef = useRef(value);

  useEffect(() => {
    if (prevValueRef.current !== value) {
      prevValueRef.current = value;
      setDraft(String(value));
    }
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.trim();
    if (!/^-?\d*\.?\d*$/.test(raw)) return;
    setDraft(raw);
    if (
      raw === "" ||
      raw === "-" ||
      raw === "." ||
      raw === "-." ||
      raw === "-0" ||
      raw.endsWith(".")
    ) {
      return;
    }
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      onCommit(clampKernelValue(parsed, min, max));
    }
  };

  const handleBlur = () => {
    if (draft === "" || draft === "-" || draft === "." || draft === "-.") {
      setDraft(String(value));
      return;
    }
    const parsed = Number(draft);
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = clampKernelValue(parsed, min, max);
    prevValueRef.current = clamped;
    setDraft(String(clamped));
    onCommit(clamped);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const delta = e.key === "ArrowUp" ? step : -step;
    const parsed = Number(draft);
    const base = draft !== "" && Number.isFinite(parsed) ? parsed : value;
    const next = clampKernelValue(base + delta, min, max);
    prevValueRef.current = next;
    setDraft(String(next));
    onCommit(next);
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      value={draft}
      onChange={handleChange}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      className={className}
      aria-label={ariaLabel}
    />
  );
};

function cellColor(val: number, maxAbs: number): { bg: string; fg: string } {
  if (Math.abs(val) < 1e-4) return { bg: "#FFFFFF", fg: "#64748B" };
  const ratio = Math.min(1, Math.abs(val) / Math.max(0.5, maxAbs));
  if (val > 0) {
    const alpha = (0.14 + ratio * 0.72).toFixed(2);
    return {
      bg: `rgba(8, 111, 96, ${alpha})`,
      fg: ratio > 0.55 ? "#FFFFFF" : "var(--ws-color-text)",
    };
  }
  const alpha = (0.14 + ratio * 0.68).toFixed(2);
  return {
    bg: `rgba(220, 38, 38, ${alpha})`,
    fg: ratio > 0.55 ? "#FFFFFF" : "#7F1D1D",
  };
}

/**
 * 1. 3×3 卷积滑动窗口 + 9 项乘加公式 + 特征图/MaxPool 联动 SVG/网格组
 */
export const ConvSlidingDemoSvg: React.FC<{
  image: number[][];
  kernel: number[][];
  onChangeKernelCell?: (r: number, c: number, val: number) => void;
  stride: 1 | 2;
  zeroPad: 0 | 1;
  useRelu: boolean;
  showPooled: boolean;
  hideKernel?: boolean;
  windowPos: { r: number; c: number };
  onSelectWindow: (r: number, c: number) => void;
}> = ({
  image,
  kernel,
  onChangeKernelCell,
  stride,
  zeroPad,
  useRelu,
  showPooled,
  hideKernel = false,
  windowPos,
  onSelectWindow,
}) => {
  const conv = applyConv2d(image, kernel, { stride, zeroPad });
  const safeR = Math.max(0, Math.min(conv.outRows - 1, windowPos.r));
  const safeC = Math.max(0, Math.min(conv.outCols - 1, windowPos.c));
  const detail = inspectConvPatch(image, kernel, safeR, safeC, { stride, zeroPad });
  const activeMap = useRelu ? conv.reluMap : conv.rawMap;
  const shownMap = showPooled && conv.poolRows > 0 ? conv.pooledMap : activeMap;

  const maxAbs = Math.max(
    1,
    ...shownMap.flatMap((row) => row.map((v) => Math.abs(v))),
  );

  // 原图上被 3×3 滑窗覆盖的区域（原图坐标系）
  const winStartR = safeR * stride - zeroPad;
  const winStartC = safeC * stride - zeroPad;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
        {/* 左：12×12 原图 + 3×3 蓝色扫描窗 */}
        <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 lg:col-span-5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--ws-color-text)]">
              输入图像（{IMG_SIZE}×{IMG_SIZE} · 点击切换 3×3 滑窗）
            </span>
            <span className="font-mono text-[var(--ws-color-text-tertiary)]">
              Pad={zeroPad} · Stride={stride}
            </span>
          </div>
          <div className="grid grid-cols-12 gap-0.5 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-1.5">
            {image.map((row, r) =>
              row.map((val, c) => {
                const inWin =
                  r >= winStartR && r <= winStartR + 2 && c >= winStartC && c <= winStartC + 2;
                return (
                  <button
                    key={`${r}-${c}`}
                    type="button"
                    onClick={() => {
                      const targetR = Math.max(0, Math.min(conv.outRows - 1, Math.floor((r + zeroPad - 1) / stride)));
                      const targetC = Math.max(0, Math.min(conv.outCols - 1, Math.floor((c + zeroPad - 1) / stride)));
                      onSelectWindow(targetR, targetC);
                    }}
                    className={`aspect-square rounded-sm border transition-all ${
                      inWin
                        ? "border-[var(--ws-color-primary)] ring-1 ring-[var(--ws-color-primary)]"
                        : "border-transparent"
                    } ${val > 0.5 ? "bg-slate-800" : "bg-[var(--ws-color-surface)]"}`}
                    aria-label={`原图像素 ${r},${c}`}
                  />
                );
              }),
            )}
          </div>
        </div>

        {/* 中：3×3 卷积核（盲猜模式遮蔽，探究模式可点击调整） */}
        <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 lg:col-span-3">
          <div className="text-xs font-medium text-[var(--ws-color-text)]">
            {hideKernel ? "3×3 神秘滤镜核（待揭晓）" : "3×3 卷积核权重"}
          </div>
          {hideKernel ? (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-1.5">
                {Array.from({ length: 9 }, (_, idx) => (
                  <div
                    key={idx}
                    className="flex h-9 items-center justify-center rounded-md border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] font-mono text-sm font-medium text-[var(--ws-color-text-tertiary)]"
                  >
                    ?
                  </div>
                ))}
              </div>
              <p className="m-0 text-xs leading-relaxed text-[var(--ws-color-text-tertiary)]">
                神秘滤镜权重已遮蔽，观察右侧绿色特征图方向后再作答！
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-1.5">
                {kernel.map((row, kr) =>
                  row.map((w, kc) => {
                    const { bg, fg } = cellColor(w, 2);
                    return (
                      <div
                        key={`${kr}-${kc}`}
                        className="flex flex-col items-center justify-center rounded-md border border-[var(--ws-color-border-secondary)] p-1.5"
                        style={{ backgroundColor: bg, color: fg }}
                      >
                        {onChangeKernelCell ? (
                          <KernelCellInput
                            value={w}
                            min={-8}
                            max={8}
                            step={0.5}
                            onCommit={(nextVal) => onChangeKernelCell(kr, kc, nextVal)}
                            className="w-full bg-transparent text-center font-mono text-xs font-medium focus:outline-none"
                            ariaLabel={`卷积核权重 ${kr},${kc}`}
                          />
                        ) : (
                          <span className="font-mono text-xs font-medium">{w.toFixed(1)}</span>
                        )}
                      </div>
                    );
                  }),
                )}
              </div>
              <p className="m-0 text-xs leading-relaxed text-[var(--ws-color-text-tertiary)]">
                绿=增强对应像素，红=减去抵消，0=忽略该格。
              </p>
            </>
          )}
        </div>

        {/* 右：输出特征图 / MaxPool 降维热力图 */}
        <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 lg:col-span-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--ws-color-text)]">
              {showPooled ? "2×2 最大池化输出" : useRelu ? "ReLU 卷积特征图" : "原始卷积打分"}（
              {shownMap.length}×{shownMap[0]?.length ?? 0}）
            </span>
          </div>
          <div
            className="grid gap-0.5 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-1.5"
            style={{
              gridTemplateColumns: `repeat(${Math.max(1, shownMap[0]?.length ?? 1)}, minmax(0, 1fr))`,
            }}
          >
            {shownMap.map((row, r) =>
              row.map((v, c) => {
                const { bg } = cellColor(v, maxAbs);
                const selected = !showPooled && r === safeR && c === safeC;
                return (
                  <button
                    key={`${r}-${c}`}
                    type="button"
                    onClick={() => {
                      if (!showPooled) onSelectWindow(r, c);
                    }}
                    title={`(${r},${c}) 值=${v.toFixed(2)}`}
                    className={`aspect-square rounded-sm border ${
                      selected
                        ? "border-blue-600 ring-2 ring-blue-500"
                        : "border-transparent"
                    }`}
                    style={{ backgroundColor: bg }}
                    aria-label={`特征图格 ${r},${c}`}
                  />
                );
              }),
            )}
          </div>
        </div>
      </div>

      {/* 逐格点积透明公式条 */}
      <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
        {hideKernel ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--ws-color-text-secondary)]">
            <span className="font-medium text-[var(--ws-color-text)]">
              滑窗 ({safeR}, {safeC}) 点积公式已隐藏（防剧透）
            </span>
            <span>提交猜测后立即揭晓 3×3 滤镜核与 9 项乘加拆解！</span>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-[var(--ws-color-text)]">
                滑窗 ({safeR}, {safeC}) 实算拆解：9 项「像素 × 核权重」相加
              </span>
              <span className="font-mono font-medium text-[var(--ws-color-primary)]">
                原始总和 = {detail.sum.toFixed(2)} ｜ ReLU 后 = {detail.reluVal.toFixed(2)}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ws-color-surface-2)] px-3 py-1.5 text-[var(--ws-color-text-secondary)]">
              <MathFormula
                tex={String.raw`(I * K)[${safeR},${safeC}] = \sum_{u=0}^{2}\sum_{v=0}^{2} I_{r+u,c+v}\,K_{u,v} = ${detail.sum.toFixed(2)}`}
              />
              <MathFormula
                tex={String.raw`O = \left\lfloor\frac{${IMG_SIZE} - 3 + 2\cdot ${zeroPad}}{${stride}}\right\rfloor + 1 = ${conv.outRows}`}
              />
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-1.5 sm:grid-cols-9">
              {detail.terms.map((t, idx) => (
                <div
                  key={idx}
                  className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-1.5 text-center font-mono"
                >
                  <div className="text-[var(--ws-color-text-tertiary)]">
                    {t.pixel.toFixed(0)}×{t.weight.toFixed(1)}
                  </div>
                  <div
                    className={`font-medium ${
                      t.product > 0
                        ? "text-[var(--ws-color-primary)]"
                        : t.product < 0
                          ? "text-red-600"
                          : "text-[var(--ws-color-text-tertiary)]"
                    }`}
                  >
                    {t.product >= 0 ? `+${t.product.toFixed(1)}` : t.product.toFixed(1)}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

/**
 * 2. 12×12 互动手写板（支持正常书写与最多 3 像素对抗修改追踪）
 */
export const DigitDrawPad: React.FC<{
  grid: number[][];
  onChangeGrid: (next: number[][]) => void;
  adversarialMode?: boolean;
  advChangedKeys?: string[];
  onResetAdv?: () => void;
}> = ({ grid, onChangeGrid, adversarialMode = false, advChangedKeys = [], onResetAdv }) => {
  const [drawTool, setDrawTool] = useState<1 | 0>(1);
  const draggingRef = useRef(false);

  const toggleOrPaint = (r: number, c: number, forceToggle = false) => {
    const nextVal = forceToggle ? (grid[r][c] > 0.5 ? 0 : 1) : drawTool;
    if (grid[r][c] === nextVal) return;
    if (adversarialMode && !advChangedKeys.includes(`${r}-${c}`) && advChangedKeys.length >= 3) {
      return;
    }
    const copy = grid.map((row, ri) =>
      ri === r ? row.map((v, ci) => (ci === c ? nextVal : v)) : row,
    );
    onChangeGrid(copy);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        {!adversarialMode ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDrawTool(1)}
              className={`rounded-md border px-2.5 py-1 font-medium ${
                drawTool === 1
                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                  : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]"
              }`}
            >
              画笔（涂黑）
            </button>
            <button
              type="button"
              onClick={() => setDrawTool(0)}
              className={`rounded-md border px-2.5 py-1 font-medium ${
                drawTool === 0
                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                  : "border-[var(--ws-color-border-secondary)] text-[var(--ws-color-text-secondary)]"
              }`}
            >
              橡皮擦
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <span className="font-medium text-red-700">
              3 像素对抗修改额度：已改 {advChangedKeys.length} / 3 格
            </span>
            {onResetAdv && (
              <button
                type="button"
                onClick={onResetAdv}
                className="text-xs font-medium text-[var(--ws-color-primary)] hover:underline"
              >
                还原原数字
              </button>
            )}
          </div>
        )}
      </div>

      <div
        onPointerMove={(e) => {
          if (!draggingRef.current || adversarialMode) return;
          const rect = e.currentTarget.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return;
          const c = Math.max(0, Math.min(11, Math.floor(((e.clientX - rect.left) / rect.width) * 12)));
          const r = Math.max(0, Math.min(11, Math.floor(((e.clientY - rect.top) / rect.height) * 12)));
          toggleOrPaint(r, c, false);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
        onPointerLeave={() => {
          draggingRef.current = false;
        }}
        className="grid touch-none select-none grid-cols-12 gap-0.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2"
      >
        {grid.map((row, r) =>
          row.map((val, c) => {
            const isAdvCell = advChangedKeys.includes(`${r}-${c}`);
            return (
              <button
                key={`${r}-${c}`}
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.parentElement?.setPointerCapture?.(e.pointerId);
                  draggingRef.current = !adversarialMode;
                  toggleOrPaint(r, c, adversarialMode);
                }}
                onClick={(e) => {
                  if (e.detail === 0) {
                    toggleOrPaint(r, c, adversarialMode);
                  }
                }}
                className={`aspect-square rounded-sm border transition-colors ${
                  isAdvCell
                    ? "border-red-600 ring-2 ring-red-400"
                    : "border-[var(--ws-color-border-secondary)]"
                } ${val > 0.5 ? "bg-slate-800" : "bg-[var(--ws-color-surface)]"}`}
                aria-label={`手写格 ${r},${c}`}
              />
            );
          }),
        )}
      </div>
    </div>
  );
};

/**
 * 3. 四通道卷积 + 最大池化实时特征条
 */
export const FeatureChannelStripSvg: React.FC<{
  channelNames: string[];
  channels: number[][][];
  pooledChannels: number[][][];
}> = ({ channelNames, channels, pooledChannels }) => (
  <div className="grid gap-2.5 sm:grid-cols-2">
    {channelNames.map((name, idx) => {
      const ch = channels[idx] ?? [];
      const pool = pooledChannels[idx] ?? [];
      const maxVal = Math.max(0.5, ...ch.flatMap((r) => r));
      return (
        <div
          key={name}
          className="space-y-1.5 rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs"
        >
          <div className="flex items-center justify-between font-medium text-[var(--ws-color-text)]">
            <span>通道 {idx + 1} · {name}</span>
            <span className="font-mono text-[var(--ws-color-text-tertiary)]">
              {ch.length}² → 池化 {pool.length}²
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="grid flex-1 grid-cols-10 gap-0.5 rounded bg-[var(--ws-color-surface)] p-1">
              {ch.map((row, r) =>
                row.map((v, c) => (
                  <div
                    key={`${r}-${c}`}
                    className="aspect-square rounded-sm"
                    style={{ backgroundColor: cellColor(v, maxVal).bg }}
                  />
                )),
              )}
            </div>
            <div className="grid w-14 shrink-0 grid-cols-5 gap-0.5 rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-1">
              {pool.map((row, r) =>
                row.map((v, c) => (
                  <div
                    key={`${r}-${c}`}
                    className="aspect-square rounded-sm"
                    style={{ backgroundColor: cellColor(v, maxVal).bg }}
                  />
                )),
              )}
            </div>
          </div>
        </div>
      );
    })}
  </div>
);

/**
 * 4. CNN vs MLP 参数对比流水线图
 */
export const CnnPipelineFlowSvg: React.FC<{
  numFilters: number;
  kernelSize: number;
}> = ({ numFilters, kernelSize }) => {
  const cmp = compareMlpVsCnnParams(IMG_SIZE, 1, numFilters, kernelSize, 10);
  const convSide = IMG_SIZE - kernelSize + 1;
  const poolSide = Math.max(1, Math.floor(convSide / 2));

  return (
    <div className="space-y-2">
      <svg
        viewBox="0 0 600 136"
        className="block h-auto w-full rounded-xl border border-[var(--ws-color-border-secondary)] bg-[#FAFCFC]"
      >
        {[
          { x: 16, w: 112, title: "输入图像", sub: `${IMG_SIZE}×${IMG_SIZE} = 144 像素`, fill: "#FFFFFF" },
          {
            x: 158,
            w: 132,
            title: `${numFilters} 个 ${kernelSize}×${kernelSize} 卷积`,
            sub: `${numFilters}×${convSide}×${convSide} · ReLU`,
            fill: "#EFF6FF",
          },
          {
            x: 320,
            w: 124,
            title: "2×2 最大池化",
            sub: `${numFilters}×${poolSide}×${poolSide} 摘要`,
            fill: "#E6F4F1",
          },
          {
            x: 474,
            w: 110,
            title: "分类输出层",
            sub: "10 类 (0~9)",
            fill: "#FEF3C7",
          },
        ].map((blk, i, arr) => (
          <g key={blk.title}>
            <rect
              x={blk.x}
              y={26}
              width={blk.w}
              height={68}
              rx={8}
              fill={blk.fill}
              stroke="#CBD5E1"
              strokeWidth={1.5}
            />
            <text
              x={blk.x + blk.w / 2}
              y={54}
              textAnchor="middle"
              fontSize={12}
              fontWeight={550}
              fill="var(--ws-color-text)"
            >
              {blk.title}
            </text>
            <text
              x={blk.x + blk.w / 2}
              y={76}
              textAnchor="middle"
              fontSize={12}
              fill="#475569"
              className="font-mono"
            >
              {blk.sub}
            </text>
            {i < arr.length - 1 && (
              <text
                x={blk.x + blk.w + 15}
                y={64}
                textAnchor="middle"
                fontSize={14}
                fontWeight={550}
                fill="#086F60"
              >
                →
              </text>
            )}
          </g>
        ))}

        <text x={300} y={120} textAnchor="middle" fontSize={12} fontWeight={500} fill="#086F60">
          参数对比：全连接第一层需 {cmp.mlpFirstLayerParams.toLocaleString()} 个参数 vs CNN 总参数 {cmp.totalCnnParams.toLocaleString()} 个（压缩约 {cmp.reductionRatio} 倍）
        </text>
      </svg>
    </div>
  );
};
