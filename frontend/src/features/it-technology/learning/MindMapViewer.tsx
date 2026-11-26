import React, { useEffect, useRef } from "react";
import { ensureContentRuntime } from "@/lib/contentRuntimeLoader";

interface Props {
  markdown: string;
  onNodeClick?: (text: string) => void;
  compact?: boolean;
  /** 相对缩放倍率（例如 1 = 100%），供外层工具栏驱动缩放 */
  zoomScale?: number;
  /** 递增计数，触发自适应视图 fit() */
  fitTrigger?: number;
}

const MindMapViewer: React.FC<Props> = ({
  markdown,
  onNodeClick: _onNodeClick,
  compact,
  zoomScale,
  fitTrigger,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const renderedRef = useRef(false);
  const mmInstanceRef = useRef<any>(null);
  const prevZoomScaleRef = useRef<number>(1);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    // 思维导图只用得到 markmap（d3 + lib + view），进入组件时才拉取。
    void ensureContentRuntime("markmap").catch(() => undefined);
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let fitFrame: number | null = null;
    let fitObserver: ResizeObserver | null = null;
    let mmInstance: any = null;

    const render = () => {
      const m = (window as any).markmap;
      if (!m?.Transformer || !m?.Markmap) {
        timer = setTimeout(render, 200);
        return;
      }
      if (cancelled) return;

      const transformer = new m.Transformer();
      const { root } = transformer.transform(markdown);
      container.innerHTML = "";
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      const bounds = container.getBoundingClientRect();
      const width = Math.max(1, Math.round(bounds.width || container.clientWidth || 1));
      const height = Math.max(
        1,
        Math.round(bounds.height || container.clientHeight || (compact ? 160 : 500)),
      );
      svg.setAttribute("width", String(width));
      svg.setAttribute("height", String(height));
      svg.style.width = "100%";
      svg.style.height = "100%";
      container.appendChild(svg);
      const instance = m.Markmap.create(svg, {
        autoFit: false,
        duration: compact ? 0 : 300,
      });
      mmInstance = instance;
      mmInstanceRef.current = instance;
      prevZoomScaleRef.current = 1;

      const fitWhenMeasurable = () => {
        if (cancelled || mmInstance !== instance) return;
        const viewport = svg.getBoundingClientRect();
        const layout = instance.state?.rect;
        const layoutIsFinite =
          !layout ||
          [layout.x1, layout.x2, layout.y1, layout.y2].every(Number.isFinite);
        if (viewport.width > 0 && viewport.height > 0 && layoutIsFinite) {
          fitObserver?.disconnect();
          fitObserver = null;
          void instance.fit();
          return;
        }
        if (!fitObserver && typeof ResizeObserver !== "undefined") {
          fitObserver = new ResizeObserver(fitWhenMeasurable);
          fitObserver.observe(container);
        }
      };

      void instance.setData(root).then(() => {
        if (cancelled || mmInstance !== instance) return;
        renderedRef.current = true;
        fitFrame = window.requestAnimationFrame(fitWhenMeasurable);
      });
    };

    render();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      if (fitFrame != null) window.cancelAnimationFrame(fitFrame);
      fitObserver?.disconnect();
      if (mmInstance) {
        try {
          mmInstance.destroy();
        } catch {}
      }
      if (mmInstanceRef.current === mmInstance) {
        mmInstanceRef.current = null;
      }
      if (container && renderedRef.current) container.innerHTML = "";
      renderedRef.current = false;
    };
  }, [compact, markdown]);

  useEffect(() => {
    if (zoomScale == null || !Number.isFinite(zoomScale) || zoomScale <= 0) return;
    const instance = mmInstanceRef.current;
    const prev = prevZoomScaleRef.current || 1;
    if (Math.abs(zoomScale - prev) < 0.001) return;
    const factor = zoomScale / prev;
    prevZoomScaleRef.current = zoomScale;
    if (instance?.rescale) {
      try {
        void instance.rescale(factor);
      } catch {}
    }
  }, [zoomScale]);

  useEffect(() => {
    if (!fitTrigger) return;
    const instance = mmInstanceRef.current;
    prevZoomScaleRef.current = 1;
    if (instance?.fit) {
      try {
        void instance.fit();
      } catch {}
    }
  }, [fitTrigger]);

  return (
    <div
      ref={containerRef}
      className={`mindmap-container w-full overflow-hidden ${compact ? "h-40 min-h-40" : "h-full min-h-96"}`}
    />
  );
};

export default MindMapViewer;
