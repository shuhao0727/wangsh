import React, { useEffect, useMemo, useRef, useState } from "react";
import { alphaColor, readCssColor } from "@/lib/cssTokens";
import type { ScatterBoundaryView, ScatterPoint } from "../types";

const CLASS_TOKENS = [
  "--ws-color-indigo",
  "--ws-color-primary",
  "--ws-color-warning",
  "--ws-color-violet",
  "--ws-color-info",
  "--ws-color-error",
] as const;

interface HoveredInfo {
  point: ScatterPoint;
  px: number;
  py: number;
}

export const ScatterBoundaryCanvas: React.FC<{ view: ScatterBoundaryView }> = ({ view }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ width: 520, height: 320 });
  const [hovered, setHovered] = useState<HoveredInfo | null>(null);

  const padding = useMemo(() => ({ top: 18, right: 20, bottom: 44, left: 54 }), []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const w = Math.max(300, Math.floor(el.clientWidth));
      const h = Math.max(260, Math.min(350, Math.round(w * 0.58)));
      setSize({ width: w, height: h });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const classColors = useMemo(
    () => CLASS_TOKENS.map((token) => readCssColor(token)),
    [],
  );

  const toCanvas = useMemo(() => {
    const [xMin, xMax] = view.xDomain;
    const [yMin, yMax] = view.yDomain;
    const plotW = Math.max(10, size.width - padding.left - padding.right);
    const plotH = Math.max(10, size.height - padding.top - padding.bottom);
    const xSpan = Math.max(1e-6, xMax - xMin);
    const ySpan = Math.max(1e-6, yMax - yMin);
    return {
      plotW,
      plotH,
      x: (vx: number) => padding.left + ((vx - xMin) / xSpan) * plotW,
      y: (vy: number) => padding.top + (1 - (vy - yMin) / ySpan) * plotH,
    };
  }, [view.xDomain, view.yDomain, size.width, size.height, padding]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size.width * dpr);
    canvas.height = Math.round(size.height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    const surface = readCssColor("--ws-color-surface");
    const border = readCssColor("--ws-color-border-secondary");
    const textSecondary = readCssColor("--ws-color-text-secondary");
    const textPrimary = readCssColor("--ws-color-text");

    ctx.fillStyle = surface;
    ctx.fillRect(0, 0, size.width, size.height);

    // 1. 决策边界背景网格
    if (view.grid && view.grid.nx > 0 && view.grid.ny > 0) {
      const { nx, ny, values } = view.grid;
      const cellW = toCanvas.plotW / nx;
      const cellH = toCanvas.plotH / ny;
      for (let iy = 0; iy < ny; iy++) {
        for (let ix = 0; ix < nx; ix++) {
          const cls = values[iy * nx + ix] ?? 0;
          const baseColor = classColors[Math.abs(cls) % classColors.length];
          ctx.fillStyle = alphaColor(baseColor, 0.14);
          const rx = padding.left + ix * cellW;
          const ry = padding.top + (ny - 1 - iy) * cellH;
          ctx.fillRect(rx, ry, cellW + 0.6, cellH + 0.6);
        }
      }
    }

    // 2. 网格线与坐标轴刻度（字号严格 >= 12px）
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillStyle = textSecondary;

    const ticks = 4;
    const [xMin, xMax] = view.xDomain;
    const [yMin, yMax] = view.yDomain;

    for (let i = 0; i <= ticks; i++) {
      const ratio = i / ticks;
      const gx = padding.left + ratio * toCanvas.plotW;
      const gy = padding.top + (1 - ratio) * toCanvas.plotH;

      ctx.beginPath();
      ctx.moveTo(gx, padding.top);
      ctx.lineTo(gx, padding.top + toCanvas.plotH);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(padding.left, gy);
      ctx.lineTo(padding.left + toCanvas.plotW, gy);
      ctx.stroke();

      const xVal = xMin + ratio * (xMax - xMin);
      const yVal = yMin + ratio * (yMax - yMin);
      const fmt = (v: number) => (Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(1));

      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(fmt(xVal), gx, padding.top + toCanvas.plotH + 6);

      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(fmt(yVal), padding.left - 8, gy);
    }

    // 轴标题
    ctx.font = "12px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = textPrimary;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(view.xLabel, padding.left + toCanvas.plotW / 2, size.height - 4);

    ctx.save();
    ctx.translate(14, padding.top + toCanvas.plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(view.yLabel, 0, 0);
    ctx.restore();

    // 3. 回归/拟合曲线
    if (view.curves && view.curves.length > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(padding.left, padding.top, toCanvas.plotW, toCanvas.plotH);
      ctx.clip();

      for (const curve of view.curves) {
        if (curve.points.length < 2) continue;
        ctx.beginPath();
        ctx.strokeStyle = readCssColor(curve.colorToken || "--ws-color-primary");
        ctx.lineWidth = 2.5;
        ctx.setLineDash(curve.dashed ? [6, 4] : []);
        curve.points.forEach(([cx, cy], idx) => {
          const px = toCanvas.x(cx);
          const py = toCanvas.y(cy);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 4. KNN 最近邻连线
    if (view.neighborLinks && view.neighborLinks.length > 0) {
      const linkColor = readCssColor("--ws-color-text-secondary");
      ctx.save();
      ctx.strokeStyle = alphaColor(linkColor, 0.72);
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      for (const lk of view.neighborLinks) {
        ctx.beginPath();
        ctx.moveTo(toCanvas.x(lk.fromX), toCanvas.y(lk.fromY));
        ctx.lineTo(toCanvas.x(lk.toX), toCanvas.y(lk.toY));
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 5. 数据点（train 实心圆、test 菱形、query 星标）
    const drawStar = (cx: number, cy: number, outerR: number, innerR: number) => {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const angle = (Math.PI / 5) * i - Math.PI / 2;
        const sx = cx + Math.cos(angle) * r;
        const sy = cy + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.closePath();
    };

    for (const pt of view.points) {
      const px = toCanvas.x(pt.x);
      const py = toCanvas.y(pt.y);
      if (px < padding.left - 4 || px > padding.left + toCanvas.plotW + 4) continue;
      if (py < padding.top - 4 || py > padding.top + toCanvas.plotH + 4) continue;

      const color = classColors[Math.abs(pt.classIndex) % classColors.length];

      if (pt.split === "query") {
        drawStar(px, py, 9, 4.2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = surface;
        ctx.stroke();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = textPrimary;
        ctx.stroke();
      } else if (pt.split === "test") {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = surface;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2;
        ctx.fillRect(-4.2, -4.2, 8.4, 8.4);
        ctx.strokeRect(-4.2, -4.2, 8.4, 8.4);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = surface;
        ctx.stroke();
      }
    }

    // 绘图区外框发丝线
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.strokeRect(padding.left, padding.top, toCanvas.plotW, toCanvas.plotH);

    ctx.restore();
  }, [view, size, padding, toCanvas, classColors]);

  const handlePointerInspect = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const mx = event.clientX - rect.left;
    const my = event.clientY - rect.top;
    let best: HoveredInfo | null = null;
    let bestDist = 18;
    for (const pt of view.points) {
      const px = toCanvas.x(pt.x);
      const py = toCanvas.y(pt.y);
      const d = Math.hypot(mx - px, my - py);
      if (d < bestDist) {
        bestDist = d;
        best = { point: pt, px, py };
      }
    }
    setHovered(best);
  };

  return (
    <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3.5">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">{view.title}</h4>
          {view.subtitle && (
            <p className="m-0 mt-0.5 text-xs text-[var(--ws-color-text-tertiary)]">{view.subtitle}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--ws-color-text-secondary)]">
          {view.classNames.map((name, idx) => (
            <span key={name} className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: classColors[idx % classColors.length] }}
              />
              <span>{name}</span>
            </span>
          ))}
        </div>
      </div>

      <div ref={containerRef} className="relative w-full">
        <canvas
          ref={canvasRef}
          style={{ width: size.width, height: size.height }}
          className="block w-full touch-none cursor-crosshair rounded"
          onPointerDown={handlePointerInspect}
          onPointerMove={handlePointerInspect}
          onPointerLeave={() => setHovered(null)}
        />
        {hovered && (
          <div
            className="pointer-events-none absolute z-10 max-w-xs rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2.5 py-1.5 text-xs shadow-sm"
            style={{
              left: Math.min(size.width - 210, Math.max(8, hovered.px + 12)),
              top: Math.max(8, hovered.py - 46),
            }}
          >
            <div className="font-semibold text-[var(--ws-color-text)]">
              {hovered.point.title || hovered.point.label}
            </div>
            {hovered.point.detail && (
              <div className="mt-0.5 font-mono tabular-nums text-[var(--ws-color-text-secondary)]">
                {hovered.point.detail}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
