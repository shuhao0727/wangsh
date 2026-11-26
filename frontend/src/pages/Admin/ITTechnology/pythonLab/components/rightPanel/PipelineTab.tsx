import React, { useRef, useState } from "react";
import DOMPurify from "dompurify";
import { Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FlowBeautifyResult } from "../../flow/beautify";
import { FloatingPopup } from "../FloatingPopup";

// Graphviz 生成的 SVG 无法解析 DOT 颜色中的 CSS 变量，预览层直接使用主题色。
const referenceGraphClassName =
  "[&_g.graph>polygon]:fill-surface-2 [&_g.node>:is(path,ellipse,polygon)]:fill-surface [&_svg_text]:fill-text-base";

export function PipelineTab(props: {
  beautifyResult?: FlowBeautifyResult | null;
  beautifyLoading?: boolean;
  beautifyError?: string | null;
  onRefreshBeautify?: () => void;
}) {
  const {
    beautifyResult,
    beautifyLoading,
    beautifyError,
    onRefreshBeautify,
  } = props;

  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerScale, setViewerScale] = useState(1);
  const viewerBoxRef = useRef<HTMLDivElement | null>(null);
  const viewerDragRef = useRef<{ sx: number; sy: number; sl: number; st: number } | null>(null);

  const fitFullGraph = () => {
    const host = viewerBoxRef.current;
    if (!host || !beautifyResult) return;
    const svg = host.querySelector("svg") as any;
    if (!svg) return;
    const vb = svg.viewBox && svg.viewBox.baseVal ? svg.viewBox.baseVal : null;
    const w = vb && vb.width ? Number(vb.width) : svg.getBBox ? Number(svg.getBBox().width) : 0;
    const h = vb && vb.height ? Number(vb.height) : svg.getBBox ? Number(svg.getBBox().height) : 0;
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return;
    const scale = Math.max(0.01, Math.min(6, Math.min(host.clientWidth / w, host.clientHeight / h)));
    setViewerScale(Number(scale.toFixed(2)));
    host.scrollLeft = 0;
    host.scrollTop = 0;
  };

  return (
    <>
      <div className="flex h-full flex-col gap-2 overflow-auto bg-surface p-3">
        <div className="flex shrink-0 items-center justify-between gap-2">
          <div className="text-xs font-semibold text-text-secondary">完整流程图参考</div>
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs shadow-none" onClick={() => onRefreshBeautify?.()}>
              刷新
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 gap-1 px-2.5 text-xs shadow-none"
              onClick={() => {
                setViewerScale(1);
                setViewerOpen(true);
              }}
            >
              <Maximize2 className="h-3.5 w-3.5" />
              放大查看
            </Button>
          </div>
        </div>
        {beautifyLoading ? (
          <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[color-mix(in_srgb,var(--ws-color-surface-2)_60%,transparent)] p-4 text-center text-xs text-text-secondary">
            渲染中…（首次加载 wasm 可能较慢）
          </div>
        ) : beautifyError ? (
          <div className="grid gap-1.5 rounded-md border border-[var(--ws-color-border-secondary)] bg-error-soft p-3">
            <span className="text-xs font-medium text-destructive">Graphviz 渲染失败：{beautifyError}</span>
            <span className="text-xs text-text-secondary">可尝试：点击“刷新”，或刷新页面后重试。</span>
          </div>
        ) : beautifyResult ? (
          <div
            className="overflow-auto rounded-md border border-[var(--ws-color-border-secondary)] bg-surface p-2"
            style={{ maxHeight: "calc(var(--ws-space-unit) * 135)" }}
          >
            <div
              className={referenceGraphClassName}
              dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(beautifyResult.svg, { USE_PROFILES: { svg: true }, ADD_TAGS: ["use"] }) }}
            />
          </div>
        ) : (
          <div className="rounded-md border border-dashed border-[var(--ws-color-border-secondary)] bg-[color-mix(in_srgb,var(--ws-color-surface-2)_50%,transparent)] p-4 text-center text-xs text-text-tertiary">
            暂无 Graphviz 数据（请先在画布上构建流程）
          </div>
        )}
      </div>

      <FloatingPopup
        open={viewerOpen}
        title="完整流程图（Graphviz）"
        initialSize={{ w: 1020, h: 760 }}
        onClose={() => setViewerOpen(false)}
        scrollable={false}
      >
        <div className="flex h-full flex-col gap-3">
          <div className="sticky top-0 z-[2] shrink-0 border-b border-[var(--ws-color-border-secondary)] bg-surface pb-2.5">
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="sm" className="h-7 w-7 p-0 text-xs shadow-none" onClick={() => setViewerScale((s) => Math.max(0.02, Number((s - 0.1).toFixed(2))))}>
                -
              </Button>
              <span className="min-w-12 text-center text-xs tabular-nums text-text-secondary">{Math.round(viewerScale * 100)}%</span>
              <Button variant="outline" size="sm" className="h-7 w-7 p-0 text-xs shadow-none" onClick={() => setViewerScale((s) => Math.min(6, Number((s + 0.1).toFixed(2))))}>
                +
              </Button>
              <div className="mx-1 h-4 w-px bg-[var(--ws-color-border-secondary)]" />
              <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs shadow-none" onClick={fitFullGraph}>
                适配全图
              </Button>
              <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs shadow-none" onClick={() => setViewerScale(1)}>
                重置
              </Button>
            </div>
          </div>
          <div
            ref={viewerBoxRef}
            className="min-h-0 flex-1 cursor-grab overflow-auto rounded-md border border-[var(--ws-color-border-secondary)] bg-surface p-2"
            onPointerDown={(evt) => {
              const host = viewerBoxRef.current;
              if (!host) return;
              (evt.currentTarget as HTMLElement).setPointerCapture(evt.pointerId);
              viewerDragRef.current = { sx: evt.clientX, sy: evt.clientY, sl: host.scrollLeft, st: host.scrollTop };
            }}
            onPointerMove={(evt) => {
              const host = viewerBoxRef.current;
              const d = viewerDragRef.current;
              if (!host || !d) return;
              host.scrollLeft = d.sl - (evt.clientX - d.sx);
              host.scrollTop = d.st - (evt.clientY - d.sy);
            }}
            onPointerUp={() => {
              viewerDragRef.current = null;
            }}
          >
            {beautifyResult ? (
              <div
                className={referenceGraphClassName}
                style={{ transform: `scale(${viewerScale})`, transformOrigin: "0 0" }}
                dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(beautifyResult.svg, { USE_PROFILES: { svg: true, svgFilters: true }, ADD_TAGS: ["use"] }) }}
              />
            ) : (
              <span className="text-sm text-text-secondary">暂无 Graphviz 数据（请先在画布上构建流程）</span>
            )}
          </div>
        </div>
      </FloatingPopup>
    </>
  );
}
