import React, { useRef, useState } from "react";
import { Eraser, Grid3X3, Paintbrush, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { createEmptyGrid, drawLineOnGrid, GRID_SIZE } from "./doodleEngine";

interface DoodlePadProps {
  grid: number[];
  onChange?: (next: number[]) => void;
  readOnly?: boolean;
  /** 可选：叠加 AI 关注热力图（-1~+1，正值标红代表 AI 重点盯着该像素） */
  heatmap?: number[];
  /** 可选：在格子里直接显示 0/1 数字矩阵 */
  showBinaryNumbers?: boolean;
  /** 可选：高亮左下角作弊水印框 */
  highlightCornerZone?: boolean;
  sizePx?: number;
  label?: string;
}

export const DoodlePad: React.FC<DoodlePadProps> = ({
  grid,
  onChange,
  readOnly = false,
  heatmap,
  showBinaryNumbers = false,
  highlightCornerZone = false,
  sizePx = 272,
  label,
}) => {
  const [tool, setTool] = useState<"pen" | "eraser">("pen");
  const [brush, setBrush] = useState<1 | 2>(1);
  const [showGridLines, setShowGridLines] = useState(true);
  const drawingRef = useRef(false);
  const lastCellRef = useRef<{ r: number; c: number } | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);

  const cellFromEvent = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const c = Math.floor(((e.clientX - rect.left) / rect.width) * GRID_SIZE);
    const r = Math.floor(((e.clientY - rect.top) / rect.height) * GRID_SIZE);
    if (r < 0 || r >= GRID_SIZE || c < 0 || c >= GRID_SIZE) return null;
    return { r, c };
  };

  const paintTo = (r: number, c: number) => {
    if (readOnly || !onChange) return;
    const prev = lastCellRef.current ?? { r, c };
    const next = drawLineOnGrid(
      grid,
      prev.r,
      prev.c,
      r,
      c,
      brush,
      tool === "pen" ? 1 : 0,
    );
    lastCellRef.current = { r, c };
    onChange(next);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (readOnly) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drawingRef.current = true;
    const cell = cellFromEvent(e);
    if (cell) {
      lastCellRef.current = cell;
      paintTo(cell.r, cell.c);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawingRef.current || readOnly) return;
    const cell = cellFromEvent(e);
    if (cell) paintTo(cell.r, cell.c);
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastCellRef.current = null;
  };

  return (
    <div className="inline-flex flex-col gap-2">
      {label && (
        <div className="text-xs font-medium text-[var(--ws-color-text-secondary)]">{label}</div>
      )}

      <div
        ref={boardRef}
        role="application"
        aria-label={label || "16x16 交互手绘画板"}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        style={{ width: sizePx, height: sizePx, touchAction: "none" }}
        className={cn(
          "relative grid select-none overflow-hidden rounded-xl border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)]",
          !readOnly && "cursor-crosshair",
        )}
      >
        <div
          className="grid h-full w-full"
          style={{
            gridTemplateColumns: `repeat(${GRID_SIZE}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${GRID_SIZE}, minmax(0, 1fr))`,
          }}
        >
          {grid.map((v, idx) => {
            const r = Math.floor(idx / GRID_SIZE);
            const c = idx % GRID_SIZE;
            const inked = v > 0.2;
            const heat = heatmap ? heatmap[idx] : 0;
            const inCorner = highlightCornerZone && r >= 12 && c <= 3;

            let bgStyle: React.CSSProperties | undefined;
            if (heatmap && Math.abs(heat) > 0.12) {
              const alpha = Math.min(0.85, Math.abs(heat) * 0.9);
              bgStyle = {
                backgroundColor:
                  heat > 0
                    ? `rgba(220, 38, 38, ${alpha.toFixed(2)})`
                    : `rgba(8, 111, 96, ${(alpha * 0.45).toFixed(2)})`,
              };
            }

            return (
              <div
                key={idx}
                style={bgStyle}
                className={cn(
                  "flex items-center justify-center transition-colors duration-75",
                  showGridLines && "border-r border-b border-[var(--ws-color-border-secondary)]",
                  !heatmap && inked && "bg-[var(--ws-color-primary)]",
                  heatmap && inked && "ring-1 ring-inset ring-[var(--ws-color-text)]",
                  inCorner && "outline outline-1 outline-[var(--ws-color-error)]",
                )}
              >
                {showBinaryNumbers && (
                  <span
                    className={cn(
                      "font-mono text-xs leading-none tabular-nums",
                      inked ? "font-medium text-white" : "text-[var(--ws-color-text-tertiary)]",
                    )}
                    style={{ fontSize: sizePx >= 320 ? 12 : 12 }}
                  >
                    {inked ? "1" : "0"}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {!readOnly && onChange && (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setTool("pen")}
            className={cn(
              "h-7 gap-1 px-2.5 text-xs",
              tool === "pen" &&
                "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]",
            )}
          >
            <Paintbrush className="h-3.5 w-3.5" />
            画笔
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setTool("eraser")}
            className={cn(
              "h-7 gap-1 px-2.5 text-xs",
              tool === "eraser" &&
                "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]",
            )}
          >
            <Eraser className="h-3.5 w-3.5" />
            橡皮
          </Button>
          <button
            type="button"
            onClick={() => setBrush((b) => (b === 1 ? 2 : 1))}
            className="h-7 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 font-mono text-xs text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)]"
          >
            笔粗 {brush}px
          </button>
          <button
            type="button"
            onClick={() => setShowGridLines((v) => !v)}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)]"
            title="开关网格线"
          >
            <Grid3X3 className="h-3.5 w-3.5" />
          </button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => onChange(createEmptyGrid())}
            className="ml-auto h-7 gap-1 px-2 text-xs text-[var(--ws-color-text-secondary)] hover:text-[var(--ws-color-error)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            清空
          </Button>
        </div>
      )}
    </div>
  );
};

interface DoodleThumbProps {
  grid: number[];
  size?: number;
  highlightCorner?: boolean;
  className?: string;
}

export const DoodleThumb: React.FC<DoodleThumbProps> = ({
  grid,
  size = 44,
  highlightCorner = false,
  className,
}) => (
  <svg
    viewBox={`0 0 ${GRID_SIZE} ${GRID_SIZE}`}
    width={size}
    height={size}
    className={cn(
      "shrink-0 rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
      className,
    )}
    role="img"
    aria-label="手绘涂鸦缩略图"
  >
    {grid.map((v, idx) => {
      if (v <= 0.2) return null;
      const r = Math.floor(idx / GRID_SIZE);
      const c = idx % GRID_SIZE;
      const isCorner = highlightCorner && r >= 12 && c <= 3;
      return (
        <rect
          key={idx}
          x={c}
          y={r}
          width={1}
          height={1}
          fill={isCorner ? "var(--ws-color-error)" : "var(--ws-color-primary)"}
        />
      );
    })}
  </svg>
);
