import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, LocateFixed, ZoomIn, ZoomOut } from "lucide-react";
import { readCssColor } from "@/lib/cssTokens";
import type { FlowScope } from "../types";
import { layoutFlowScope, type LayoutEdge, type LayoutNode } from "./layout";

export interface FlowchartSvgProps {
  scopes: FlowScope[];
  selectedScopeId: string;
  onSelectScope: (scopeId: string) => void;
  activeLine?: number | null;
  visitedLines?: Set<number>;
  hasSyntaxError?: boolean;
  truncated?: boolean;
  onSelectLine?: (line: number) => void;
}

function buildPolygonPoints(node: LayoutNode): string {
  const { cx, cy, boxW, boxH } = node;
  const hw = boxW / 2;
  const hh = boxH / 2;

  if (node.shape === "diamond") {
    return `${cx},${cy - hh} ${cx + hw},${cy} ${cx},${cy + hh} ${cx - hw},${cy}`;
  }
  if (node.shape === "parallelogram") {
    const skew = 12;
    return `${cx - hw + skew},${cy - hh} ${cx + hw + skew},${cy - hh} ${cx + hw - skew},${cy + hh} ${cx - hw - skew},${cy + hh}`;
  }
  return "";
}

function edgePolylineAttr(edge: LayoutEdge): string {
  return edge.points.map((p) => `${p.x},${p.y}`).join(" ");
}

export const FlowchartSvg: React.FC<FlowchartSvgProps> = ({
  scopes,
  selectedScopeId,
  onSelectScope,
  activeLine = null,
  visitedLines,
  hasSyntaxError = false,
  truncated = false,
  onSelectLine,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const activeScope = useMemo(() => {
    if (scopes.length === 0) {
      return { id: "<module>", label: "主程序", startLine: 1, blocks: [] } satisfies FlowScope;
    }
    return scopes.find((s) => s.id === selectedScopeId) ?? scopes[0];
  }, [scopes, selectedScopeId]);

  const layout = useMemo(() => layoutFlowScope(activeScope), [activeScope]);

  const fitView = useCallback(() => {
    const el = containerRef.current;
    if (!el) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    const cw = Math.max(240, el.clientWidth - 24);
    const ch = Math.max(180, el.clientHeight - 24);
    const scale = Math.min(1.15, Math.max(0.45, Math.min(cw / layout.totalW, ch / layout.totalH)));
    setZoom(Number(scale.toFixed(2)));
    setPan({ x: 0, y: 0 });
  }, [layout.totalH, layout.totalW]);

  useEffect(() => {
    fitView();
  }, [activeScope.id, fitView]);

  const handleWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.1 : 0.1;
    setZoom((prev) => Number(Math.min(2.2, Math.max(0.4, prev + delta)).toFixed(2)));
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement).closest("[data-flow-node='true']")) return;
      if ((e.target as HTMLElement).closest("button")) return;
      dragRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        origX: pan.x,
        origY: pan.y,
      };
    },
    [pan.x, pan.y],
  );

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  }, []);

  const handlePointerUp = useCallback(() => {
    dragRef.current.active = false;
  }, []);

  const buildResolvedSvgMarkup = useCallback(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return null;
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(layout.totalW));
    clone.setAttribute("height", String(layout.totalH));
    clone.setAttribute("viewBox", `0 0 ${layout.totalW} ${layout.totalH}`);

    const raw = new XMLSerializer().serializeToString(clone);
    const tokenReplacements: Array<[string, string]> = [
      ["var(--ws-color-surface)", readCssColor("--ws-color-surface")],
      ["var(--ws-color-surface-2)", readCssColor("--ws-color-surface-2")],
      ["var(--ws-color-bg)", readCssColor("--ws-color-bg")],
      ["var(--ws-color-text)", readCssColor("--ws-color-text")],
      ["var(--ws-color-text-secondary)", readCssColor("--ws-color-text-secondary")],
      ["var(--ws-color-text-tertiary)", readCssColor("--ws-color-text-tertiary")],
      ["var(--ws-color-primary)", readCssColor("--ws-color-primary")],
      ["var(--ws-color-primary-muted)", readCssColor("--ws-color-primary-muted")],
      ["var(--ws-color-primary-soft)", readCssColor("--ws-color-primary-soft")],
      ["var(--ws-color-border)", readCssColor("--ws-color-border")],
      ["var(--ws-color-info)", readCssColor("--ws-color-info")],
      ["var(--ws-color-info-soft)", readCssColor("--ws-color-info-soft")],
      ["var(--ws-color-warning)", readCssColor("--ws-color-warning")],
      ["var(--ws-color-warning-soft)", readCssColor("--ws-color-warning-soft")],
      ["var(--ws-color-success)", readCssColor("--ws-color-success")],
      ["var(--ws-color-success-soft)", readCssColor("--ws-color-success-soft")],
      ["var(--ws-color-indigo)", readCssColor("--ws-color-indigo")],
      ["var(--ws-color-indigo-soft)", readCssColor("--ws-color-indigo-soft")],
    ];
    let resolved = raw;
    for (const [tokenExpr, value] of tokenReplacements) {
      resolved = resolved.replaceAll(tokenExpr, value);
    }
    return resolved;
  }, [layout.totalH, layout.totalW]);

  const handleExportSvg = useCallback(() => {
    const markup = buildResolvedSvgMarkup();
    if (!markup) return;
    const blob = new Blob([markup], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `flowchart-${activeScope.id === "<module>" ? "main" : activeScope.id}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  }, [activeScope.id, buildResolvedSvgMarkup]);

  const handleExportPng = useCallback(() => {
    const markup = buildResolvedSvgMarkup();
    if (!markup) return;
    const img = new Image();
    const svgBlob = new Blob([markup], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = layout.totalW * scale;
      canvas.height = layout.totalH * scale;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = readCssColor("--ws-color-surface");
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((pngBlob) => {
          if (!pngBlob) return;
          const pngUrl = URL.createObjectURL(pngBlob);
          const a = document.createElement("a");
          a.href = pngUrl;
          a.download = `flowchart-${activeScope.id === "<module>" ? "main" : activeScope.id}.png`;
          a.click();
          URL.revokeObjectURL(pngUrl);
        }, "image/png");
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }, [activeScope.id, buildResolvedSvgMarkup, layout.totalH, layout.totalW]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--ws-color-surface)]">
      {/* 顶栏：函数作用域切换 + 缩放/导出工具 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-1.5">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {scopes.map((scope) => {
            const selected = scope.id === activeScope.id;
            return (
              <button
                key={scope.id}
                type="button"
                onClick={() => onSelectScope(scope.id)}
                className={`rounded-sm border px-2 py-0.5 text-xs font-medium transition-colors ${
                  selected
                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-secondary hover:text-text-base"
                }`}
              >
                {scope.label}
              </button>
            );
          })}
          {hasSyntaxError && (
            <span className="rounded-sm bg-[var(--ws-color-warning-soft)] px-2 py-0.5 text-xs text-[var(--ws-color-warning)]">
              语法待修正（保留上次流程图）
            </span>
          )}
          {truncated && (
            <span className="rounded-sm bg-[var(--ws-color-info-soft)] px-2 py-0.5 text-xs text-[var(--ws-color-info)]">
              流程图节点过多已截断
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            title="缩小流程图"
            aria-label="缩小流程图"
            onClick={() => setZoom((z) => Number(Math.max(0.4, z - 0.15).toFixed(2)))}
            className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-secondary hover:text-text-base"
          >
            <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <span className="min-w-10 text-center text-xs tabular-nums text-text-secondary">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            title="放大流程图"
            aria-label="放大流程图"
            onClick={() => setZoom((z) => Number(Math.min(2.2, z + 0.15).toFixed(2)))}
            className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-secondary hover:text-text-base"
          >
            <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            title="适应画布尺寸"
            aria-label="适应画布尺寸"
            onClick={fitView}
            className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-secondary hover:text-text-base"
          >
            <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            title="导出 SVG 矢量流程图"
            aria-label="导出 SVG"
            onClick={handleExportSvg}
            className="inline-flex h-7 items-center gap-1 rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs text-text-secondary hover:text-text-base"
          >
            <Download className="h-3 w-3" aria-hidden="true" />
            SVG
          </button>
          <button
            type="button"
            title="导出高清 PNG 图片"
            aria-label="导出 PNG"
            onClick={handleExportPng}
            className="inline-flex h-7 items-center gap-1 rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-2 text-xs text-text-secondary hover:text-text-base"
          >
            PNG
          </button>
        </div>
      </div>

      {/* SVG 可拖拽画布 */}
      <div
        ref={containerRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative flex flex-1 min-h-0 cursor-grab items-center justify-center overflow-hidden bg-[var(--ws-color-bg)] active:cursor-grabbing"
      >
        <div
          className="origin-center transition-transform duration-75"
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
        >
          <svg
            ref={svgRef}
            width={layout.totalW}
            height={layout.totalH}
            viewBox={`0 0 ${layout.totalW} ${layout.totalH}`}
            role="img"
            aria-label={`流程图：${layout.scopeLabel}`}
            className="select-none"
          >
            <defs>
              <marker
                id="wsFlowArrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--ws-color-text-tertiary)" />
              </marker>
              <marker
                id="wsFlowArrowActive"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--ws-color-primary)" />
              </marker>
            </defs>

            {/* 边 */}
            {layout.edges.map((edge) => {
              const strokeColor =
                edge.kind === "loop_back"
                  ? "var(--ws-color-info)"
                  : edge.kind === "false"
                    ? "var(--ws-color-warning)"
                    : "var(--ws-color-text-tertiary)";
              return (
                <g key={edge.id}>
                  <polyline
                    points={edgePolylineAttr(edge)}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={1.6}
                    strokeDasharray={edge.kind === "loop_back" ? "5 3" : undefined}
                    markerEnd="url(#wsFlowArrow)"
                  />
                  {edge.label && edge.labelPos && (
                    <g>
                      <rect
                        x={edge.labelPos.x - 11}
                        y={edge.labelPos.y - 9}
                        width={22}
                        height={18}
                        rx={4}
                        fill="var(--ws-color-surface)"
                        stroke="var(--ws-color-border)"
                        strokeWidth={0.8}
                      />
                      <text
                        x={edge.labelPos.x}
                        y={edge.labelPos.y + 4}
                        textAnchor="middle"
                        fontSize={11}
                        fontWeight={600}
                        fill={
                          edge.kind === "true"
                            ? "var(--ws-color-success)"
                            : edge.kind === "false"
                              ? "var(--ws-color-warning)"
                              : "var(--ws-color-text-secondary)"
                        }
                      >
                        {edge.label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* 节点 */}
            {layout.nodes.map((node) => {
              const isActive =
                activeLine !== null &&
                node.line !== null &&
                activeLine >= node.line &&
                activeLine <= (node.endLine ?? node.line);
              const isVisited =
                !isActive && node.line !== null && Boolean(visitedLines?.has(node.line));

              let fill = "var(--ws-color-surface)";
              let stroke = "var(--ws-color-border)";
              let textColor = "var(--ws-color-text)";
              let strokeWidth = 1.4;

              if (node.kind === "start" || node.kind === "end") {
                fill = "var(--ws-color-primary-soft)";
                stroke = "var(--ws-color-primary)";
                textColor = "var(--ws-color-primary)";
              } else if (node.kind === "io") {
                fill = "var(--ws-color-info-soft)";
                stroke = "var(--ws-color-info)";
              } else if (node.kind === "subroutine") {
                fill = "var(--ws-color-indigo-soft)";
                stroke = "var(--ws-color-indigo)";
              } else if (node.kind === "branch" || node.kind === "loop") {
                fill = "var(--ws-color-warning-soft)";
                stroke = "var(--ws-color-warning)";
              }

              if (isVisited) {
                fill = "var(--ws-color-primary-soft)";
                stroke = "var(--ws-color-primary)";
              }
              if (isActive) {
                fill = "var(--ws-color-primary-muted)";
                stroke = "var(--ws-color-primary)";
                strokeWidth = 2.6;
                textColor = "var(--ws-color-primary)";
              }

              const x = node.cx - node.boxW / 2;
              const y = node.cy - node.boxH / 2;

              return (
                <g
                  key={node.id}
                  data-flow-node="true"
                  data-flow-active={isActive ? "true" : "false"}
                  className={node.line ? "cursor-pointer" : "cursor-default"}
                  onClick={() => {
                    if (node.line && onSelectLine) onSelectLine(node.line);
                  }}
                >
                  <title>{node.line ? `第 ${node.line} 行：${node.fullLabel}` : node.fullLabel}</title>

                  {node.shape === "pill" && (
                    <rect
                      x={x}
                      y={y}
                      width={node.boxW}
                      height={node.boxH}
                      rx={node.boxH / 2}
                      ry={node.boxH / 2}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                    />
                  )}

                  {node.shape === "rect" && (
                    <rect
                      x={x}
                      y={y}
                      width={node.boxW}
                      height={node.boxH}
                      rx={6}
                      ry={6}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                    />
                  )}

                  {node.shape === "subroutine" && (
                    <>
                      <rect
                        x={x}
                        y={y}
                        width={node.boxW}
                        height={node.boxH}
                        rx={4}
                        ry={4}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={strokeWidth}
                      />
                      <line
                        x1={x + 10}
                        y1={y}
                        x2={x + 10}
                        y2={y + node.boxH}
                        stroke={stroke}
                        strokeWidth={1.2}
                      />
                      <line
                        x1={x + node.boxW - 10}
                        y1={y}
                        x2={x + node.boxW - 10}
                        y2={y + node.boxH}
                        stroke={stroke}
                        strokeWidth={1.2}
                      />
                    </>
                  )}

                  {(node.shape === "diamond" || node.shape === "parallelogram") && (
                    <polygon
                      points={buildPolygonPoints(node)}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                      strokeLinejoin="round"
                    />
                  )}

                  <text
                    x={node.cx}
                    y={node.cy + 4}
                    textAnchor="middle"
                    fontSize={12}
                    fontWeight={isActive ? 700 : 500}
                    fontFamily="var(--ws-font-mono)"
                    fill={textColor}
                  >
                    {node.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
};
