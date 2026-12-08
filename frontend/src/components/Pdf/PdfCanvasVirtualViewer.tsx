import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { Loader2 } from "lucide-react";
import { logger } from "@services/logger";
import { getPdfJs } from "@/utils/pdfInit";
import "./PdfCanvasVirtualViewer.css";

export type PdfCanvasVirtualViewerHandle = {
  scrollToPage: (pageNumber: number) => void;
};

export type PdfJsOutlineEntryLike = {
  title?: unknown;
  dest?: unknown;
  items?: PdfJsOutlineEntryLike[];
};

export type PdfJsRenderTaskLike = {
  promise: Promise<unknown>;
  cancel?: () => void;
};

export type PdfJsPageLike = {
  getViewport: (params: { scale: number }) => { width: number; height: number };
  render: (params: {
    canvas: HTMLCanvasElement;
    viewport: { width: number; height: number };
  }) => PdfJsRenderTaskLike;
};

export type PdfJsDocumentLike = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfJsPageLike>;
  getOutline?: () => Promise<PdfJsOutlineEntryLike[] | null>;
  getDestination?: (dest: string) => Promise<unknown>;
  getPageIndex?: (ref: unknown) => Promise<number>;
  destroy?: () => Promise<void> | void;
};

type PdfJsLoadingTaskLike = {
  promise: Promise<PdfJsDocumentLike>;
  destroy?: () => Promise<void> | void;
};

type BasePageSize = {
  pageNumber: number;
  baseWidth: number;
  baseHeight: number;
};

type PageMeta = {
  pageNumber: number;
  width: number;
  height: number;
  cssWidth: number;
  cssHeight: number;
  effectiveScale: number;
};

type Props = {
  data: Uint8Array | null;
  scale?: number;
  rootRef?: RefObject<HTMLElement | null>;
  maxConcurrentRenders?: number;
  watermarkText?: string;
  onPdfLoaded?: (pdf: PdfJsDocumentLike) => void;
  onFirstPageWrapHeight?: (height: number) => void;
  onVisiblePageChange?: (pageNumber: number) => void;
};

const MAX_FIT_PAGE_WIDTH = 860;
const PAGE_VERTICAL_PADDING_FALLBACK = 28;

function buildWatermarkBackground(text: string): string {
  const safeText = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .slice(0, 48);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160" viewBox="0 0 240 160"><text x="120" y="88" text-anchor="middle" transform="rotate(-24 120 88)" fill="rgba(15, 23, 42, 0.065)" font-size="13" font-family="system-ui, -apple-system, sans-serif">${safeText}</text></svg>`;
  return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
}

const PdfCanvasVirtualViewer = forwardRef<PdfCanvasVirtualViewerHandle, Props>(
  (
    {
      data,
      scale = 1.25,
      rootRef,
      maxConcurrentRenders = 2,
      watermarkText,
      onPdfLoaded,
      onFirstPageWrapHeight,
      onVisiblePageChange,
    },
    ref,
  ) => {
    const [loading, setLoading] = useState(false);
    const [basePages, setBasePages] = useState<BasePageSize[]>([]);
    const [docVersion, setDocVersion] = useState(0);
    const [fitWidth, setFitWidth] = useState(0);

    const loadTokenRef = useRef(0);
    const observerTokenRef = useRef(0);
    const pageRefs = useRef<Array<HTMLDivElement | null>>([]);
    const canvasRefs = useRef<Array<HTMLCanvasElement | null>>([]);
    const inFlightRef = useRef<
      Map<number, { targetWidth: number; task?: PdfJsRenderTaskLike; canceled?: boolean }>
    >(new Map());
    const needsRerenderRef = useRef<Set<number>>(new Set());
    const renderedWidthRef = useRef<Array<number | null>>([]);
    const visibleRatiosRef = useRef<Map<number, number>>(new Map());
    const pdfRef = useRef<PdfJsDocumentLike | null>(null);
    const prevScaleRef = useRef(scale);
    const pageMetasRef = useRef<PageMeta[]>([]);
    const scrollRatioRef = useRef(0);
    const isRestoringScrollRef = useRef(false);
    const latestRenderPageRef = useRef<(pageIndex: number) => Promise<void>>(async () => {});

    const onPdfLoadedRef = useRef(onPdfLoaded);
    const onFirstPageWrapHeightRef = useRef(onFirstPageWrapHeight);
    const onVisiblePageChangeRef = useRef(onVisiblePageChange);
    onPdfLoadedRef.current = onPdfLoaded;
    onFirstPageWrapHeightRef.current = onFirstPageWrapHeight;
    onVisiblePageChangeRef.current = onVisiblePageChange;

    const queueRef = useRef<{ active: number; waiters: Array<() => void> }>({
      active: 0,
      waiters: [],
    });
    const acquire = useCallback(async () => {
      if (queueRef.current.active < maxConcurrentRenders) {
        queueRef.current.active += 1;
        return;
      }
      await new Promise<void>((resolve) => {
        queueRef.current.waiters.push(resolve);
      });
      queueRef.current.active += 1;
    }, [maxConcurrentRenders]);

    const release = useCallback(() => {
      queueRef.current.active = Math.max(0, queueRef.current.active - 1);
      const next = queueRef.current.waiters.shift();
      if (next) next();
    }, []);

    // 根据阅读舞台可用内宽自适应 100% 基准宽度，避免容器宽度变化与缩放产生溢出
    useLayoutEffect(() => {
      const el = rootRef?.current ?? null;
      if (!el) {
        setFitWidth(0);
        return;
      }
      const updateFitWidth = () => {
        const cs = getComputedStyle(el);
        const padLeft = Number.parseFloat(cs.paddingLeft) || 0;
        const padRight = Number.parseFloat(cs.paddingRight) || 0;
        const next = Math.max(0, Math.floor(el.clientWidth - padLeft - padRight - 2));
        setFitWidth((prev) => (prev === next ? prev : next));
      };
      updateFitWidth();
      if (typeof ResizeObserver === "undefined") return;
      const ro = new ResizeObserver(updateFitWidth);
      ro.observe(el);
      return () => {
        ro.disconnect();
      };
    }, [rootRef, data]);

    const pageMetas = useMemo<PageMeta[]>(() => {
      const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
      return basePages.map((bp) => {
        const targetBaseWidth =
          fitWidth > 0 && bp.baseWidth > 0 ? Math.min(fitWidth, MAX_FIT_PAGE_WIDTH) : bp.baseWidth;
        const effectiveScale = bp.baseWidth > 0 ? (targetBaseWidth / bp.baseWidth) * scale : scale;
        return {
          pageNumber: bp.pageNumber,
          width: Math.floor(bp.baseWidth * effectiveScale * dpr),
          height: Math.floor(bp.baseHeight * effectiveScale * dpr),
          cssWidth: Math.floor(bp.baseWidth * effectiveScale),
          cssHeight: Math.floor(bp.baseHeight * effectiveScale),
          effectiveScale,
        };
      });
    }, [basePages, fitWidth, scale]);
    pageMetasRef.current = pageMetas;

    useImperativeHandle(
      ref,
      () => ({
        scrollToPage: (pageNumber: number) => {
          const idx = Math.max(0, Math.min(pageNumber - 1, pageMetas.length - 1));
          const el = pageRefs.current[idx];
          if (!el) return;
          const root = rootRef?.current || null;
          if (root) {
            root.scrollTo({ top: Math.max(0, el.offsetTop - 8), behavior: "smooth" });
          } else {
            el.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        },
      }),
      [pageMetas.length, rootRef],
    );

    // 仅在 PDF 二进制源变化时解析文档，并在卸载或切换时销毁前一个 PDFDocumentProxy 释放内存
    useEffect(() => {
      const token = ++loadTokenRef.current;
      const activeInFlight = inFlightRef.current;
      const pendingRerenders = needsRerenderRef.current;
      let cancelled = false;
      let activeLoadingTask: PdfJsLoadingTaskLike | null = null;
      let activeDoc: PdfJsDocumentLike | null = null;

      if (pdfRef.current && typeof pdfRef.current.destroy === "function") {
        void Promise.resolve(pdfRef.current.destroy()).catch(() => {});
      }
      pdfRef.current = null;
      pageRefs.current = [];
      canvasRefs.current = [];
      activeInFlight.forEach((flight) => {
        try {
          flight.task?.cancel?.();
        } catch {
          // ignore cancel errors during document switch
        }
      });
      activeInFlight.clear();
      pendingRerenders.clear();
      renderedWidthRef.current = [];
      visibleRatiosRef.current.clear();

      if (!data) {
        setBasePages([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      setBasePages([]);

      const run = async () => {
        try {
          const pdfjs = await getPdfJs();
          if (cancelled || loadTokenRef.current !== token) return;
          // 传入独立副本，避免 pdf.js worker 转移底层 ArrayBuffer 后影响重试或重新渲染
          const loadingTask = pdfjs.getDocument({ data: data.slice() }) as unknown as PdfJsLoadingTaskLike;
          activeLoadingTask = loadingTask;
          const nextPdf = await loadingTask.promise;
          if (cancelled || loadTokenRef.current !== token) {
            if (typeof nextPdf?.destroy === "function") {
              void Promise.resolve(nextPdf.destroy()).catch(() => {});
            }
            return;
          }
          activeDoc = nextPdf;
          pdfRef.current = nextPdf;
          onPdfLoadedRef.current?.(nextPdf);

          const numPages = Number(nextPdf.numPages) || 0;
          const sizes: BasePageSize[] = new Array(numPages);
          let nextIndex = 1;
          const concurrency = Math.max(1, Math.min(4, numPages));
          await Promise.all(
            Array.from({ length: concurrency }, async () => {
              while (nextIndex <= numPages) {
                const i = nextIndex;
                nextIndex += 1;
                if (cancelled || loadTokenRef.current !== token) return;
                try {
                  const page = await nextPdf.getPage(i);
                  const viewport = page.getViewport({ scale: 1 });
                  sizes[i - 1] = {
                    pageNumber: i,
                    baseWidth: Number(viewport.width) || 0,
                    baseHeight: Number(viewport.height) || 0,
                  };
                } catch {
                  sizes[i - 1] = { pageNumber: i, baseWidth: 0, baseHeight: 0 };
                }
              }
            }),
          );

          if (cancelled || loadTokenRef.current !== token) return;
          renderedWidthRef.current = new Array(sizes.length).fill(null);
          setBasePages(sizes);
          setDocVersion((v) => v + 1);
          setLoading(false);
        } catch (err) {
          if (cancelled || loadTokenRef.current !== token) return;
          logger.error("Failed to load PDF:", err);
          setLoading(false);
        }
      };

      void run();

      return () => {
        cancelled = true;
        activeInFlight.forEach((flight) => {
          try {
            flight.task?.cancel?.();
          } catch {
            // ignore cancel errors on unmount
          }
        });
        activeInFlight.clear();
        pendingRerenders.clear();
        if (activeLoadingTask && typeof activeLoadingTask.destroy === "function") {
          void Promise.resolve(activeLoadingTask.destroy()).catch(() => {});
        }
        const docToDestroy = activeDoc || pdfRef.current;
        if (docToDestroy && typeof docToDestroy.destroy === "function") {
          void Promise.resolve(docToDestroy.destroy()).catch(() => {});
        }
        if (pdfRef.current === docToDestroy) {
          pdfRef.current = null;
        }
      };
    }, [data]);

    // 持续记录纵向滚动比例，避免 DOM 尺寸更新后再读取旧 scrollTop 导致偏移失真
    useEffect(() => {
      const root = rootRef?.current || null;
      if (!root) return;
      const onScroll = () => {
        if (isRestoringScrollRef.current) return;
        const scrollable = root.scrollHeight - root.clientHeight;
        scrollRatioRef.current =
          scrollable > 0 ? Math.min(1, Math.max(0, root.scrollTop / scrollable)) : 0;
      };
      onScroll();
      root.addEventListener("scroll", onScroll, { passive: true });
      return () => root.removeEventListener("scroll", onScroll);
    }, [docVersion, rootRef]);

    // 缩放变化后在绘制前同步恢复纵向滚动位置并按新缩放比例通知首屏高度
    useLayoutEffect(() => {
      if (!pageMetas.length) {
        prevScaleRef.current = scale;
        return;
      }
      if (pageMetas[0] && pageMetas[0].cssHeight > 0) {
        onFirstPageWrapHeightRef.current?.(pageMetas[0].cssHeight + PAGE_VERTICAL_PADDING_FALLBACK);
      }
      const root = rootRef?.current || null;
      if (root && prevScaleRef.current !== scale) {
        const nextScrollable = root.scrollHeight - root.clientHeight;
        if (nextScrollable > 0) {
          isRestoringScrollRef.current = true;
          root.scrollTop = Math.round(scrollRatioRef.current * nextScrollable);
          requestAnimationFrame(() => {
            isRestoringScrollRef.current = false;
          });
        }
      }
      prevScaleRef.current = scale;
    }, [pageMetas, rootRef, scale]);

    const renderPage = useCallback(
      async (pageIndex: number) => {
        const curPdf = pdfRef.current;
        if (!curPdf) return;
        const meta = pageMetas[pageIndex];
        const canvas = canvasRefs.current[pageIndex];
        if (!meta || !canvas || meta.width <= 0 || meta.height <= 0) return;
        const targetWidth = meta.width;
        if (renderedWidthRef.current[pageIndex] === targetWidth) return;

        const existing = inFlightRef.current.get(pageIndex);
        if (existing) {
          if (existing.targetWidth === targetWidth) return;
          // 连续缩放或容器宽度变化时取消旧宽度的在途渲染并标记重绘最新宽度
          needsRerenderRef.current.add(pageIndex);
          if (!existing.canceled) {
            existing.canceled = true;
            try {
              existing.task?.cancel?.();
            } catch {
              // ignore cancel errors from settled render task
            }
          }
          return;
        }

        const flight: { targetWidth: number; task?: PdfJsRenderTaskLike; canceled?: boolean } = {
          targetWidth,
        };
        inFlightRef.current.set(pageIndex, flight);
        await acquire();
        try {
          if (pdfRef.current !== curPdf) return;
          const latestMeta = pageMetasRef.current[pageIndex];
          if (!latestMeta || latestMeta.width !== targetWidth) {
            needsRerenderRef.current.add(pageIndex);
            return;
          }
          const page = await curPdf.getPage(latestMeta.pageNumber);
          if (pdfRef.current !== curPdf) return;
          const confirmMeta = pageMetasRef.current[pageIndex];
          if (!confirmMeta || confirmMeta.width !== targetWidth) {
            needsRerenderRef.current.add(pageIndex);
            return;
          }
          if (!canvas.getContext("2d")) return;
          canvas.width = latestMeta.width;
          canvas.height = latestMeta.height;
          const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
          const viewport = page.getViewport({ scale: dpr * latestMeta.effectiveScale });
          const task = page.render({ canvas, viewport });
          flight.task = task;
          await task.promise;
          const finalMeta = pageMetasRef.current[pageIndex];
          if (pdfRef.current === curPdf && finalMeta?.width === targetWidth) {
            renderedWidthRef.current[pageIndex] = targetWidth;
          } else if (pdfRef.current === curPdf) {
            needsRerenderRef.current.add(pageIndex);
          }
        } catch (err) {
          logger.debug("PDF page render skipped/failed", err);
        } finally {
          release();
          if (inFlightRef.current.get(pageIndex) === flight) {
            inFlightRef.current.delete(pageIndex);
          }
          if (pdfRef.current === curPdf && needsRerenderRef.current.delete(pageIndex)) {
            void latestRenderPageRef.current(pageIndex);
          }
        }
      },
      [acquire, pageMetas, release],
    );

    latestRenderPageRef.current = renderPage;

    useEffect(() => {
      if (!pageMetas.length) return;
      const token = ++observerTokenRef.current;
      const root = rootRef?.current || null;
      const obs = new IntersectionObserver(
        (entries) => {
          if (observerTokenRef.current !== token) return;
          let visibilityChanged = false;
          for (const e of entries) {
            const idxStr = (e.target as HTMLElement).dataset["pageIndex"];
            const idx = idxStr ? Number(idxStr) : NaN;
            if (!Number.isFinite(idx)) continue;
            if (e.isIntersecting) {
              visibleRatiosRef.current.set(idx, e.intersectionRatio);
              void renderPage(idx);
            } else {
              visibleRatiosRef.current.delete(idx);
            }
            visibilityChanged = true;
          }
          if (visibilityChanged && visibleRatiosRef.current.size > 0) {
            let bestIdx = 0;
            let bestRatio = -1;
            visibleRatiosRef.current.forEach((ratio, idx) => {
              if (ratio > bestRatio || (ratio === bestRatio && idx < bestIdx)) {
                bestRatio = ratio;
                bestIdx = idx;
              }
            });
            onVisiblePageChangeRef.current?.(bestIdx + 1);
          }
        },
        { root, rootMargin: "600px 0px", threshold: [0.01, 0.25, 0.6] },
      );

      pageRefs.current.forEach((el) => {
        if (el) obs.observe(el);
      });

      return () => {
        obs.disconnect();
      };
    }, [docVersion, pageMetas.length, renderPage, rootRef]);

    const watermarkBg = useMemo(
      () => (watermarkText?.trim() ? buildWatermarkBackground(watermarkText.trim()) : ""),
      [watermarkText],
    );

    if (!data) return null;

    return (
      <div className="ws-pdf-viewer">
        {loading ? (
          <div className="ws-pdf-viewer-loading">
            <Loader2 className="mx-auto h-5 w-5 animate-spin text-primary" />
          </div>
        ) : null}
        {pageMetas.map((m, idx) => (
          <div
            key={m.pageNumber}
            id={`page-${m.pageNumber}`}
            data-page-index={idx}
            ref={(el) => {
              pageRefs.current[idx] = el;
            }}
            className="ws-pdf-page-wrap"
          >
            <div
              className="ws-pdf-page-frame"
              style={{
                width:
                  m.cssWidth > 0 ? `calc(var(--ws-space-unit) * ${(m.cssWidth / 4).toFixed(2)})` : "100%",
                aspectRatio:
                  m.cssWidth > 0 && m.cssHeight > 0 ? `${m.cssWidth} / ${m.cssHeight}` : undefined,
              }}
            >
              <canvas
                ref={(el) => {
                  canvasRefs.current[idx] = el;
                }}
                className="ws-pdf-page-canvas"
              />
              {watermarkBg ? (
                <div
                  aria-hidden="true"
                  className="ws-pdf-watermark-layer"
                  style={{ backgroundImage: watermarkBg }}
                />
              ) : null}
            </div>
          </div>
        ))}
      </div>
    );
  },
);

export default PdfCanvasVirtualViewer;
