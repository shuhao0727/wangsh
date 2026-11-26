import { showMessage } from "@/lib/toast";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, List, Minus, Plus, RotateCcw, TriangleAlert } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { publicTypstNotesApi } from "@services";
import type { PublicTypstNote } from "@services";
import {
  isCanceledTypstRequest,
  isUncompiledPdfError as checkUncompiledPdfError,
} from "@/services/informatics/publicTypstNotes";
import PdfCanvasVirtualViewer, {
  type PdfCanvasVirtualViewerHandle,
} from "@components/Pdf/PdfCanvasVirtualViewer";
import readerEmptyUrl from "@/assets/informatics/reader-empty.svg";
import "./Informatics.css";

type PdfOutlineNode = {
  title?: string;
  dest?: unknown;
  items?: PdfOutlineNode[];
};

type PdfDocumentLike = {
  numPages?: number;
  getOutline?: () => Promise<PdfOutlineNode[] | null>;
  getDestination?: (name: string) => Promise<unknown>;
  getPageIndex?: (ref: object) => Promise<number>;
};

type PdfOutlineFlatItem = {
  title: string;
  pageNumber: number;
};

type NormalizedTocItem = {
  text: string;
  level: 1 | 2 | 3 | 4;
  pageNumber?: number;
};

type HttpErrorLike = {
  status?: unknown;
  message?: unknown;
  response?: {
    status?: unknown;
    data?: {
      detail?: unknown;
    };
  };
};

const DEFAULT_PDF_SCALE = 1.35;
const ZOOM_STEPS = [75, 85, 100, 115, 130, 150] as const;

const extractErrorStatus = (err: unknown): number | null => {
  if (!err || typeof err !== "object") return null;
  const e = err as HttpErrorLike;
  if (typeof e.status === "number") return e.status;
  if (typeof e.response?.status === "number") return e.response.status;
  return null;
};

const extractErrorMessage = (err: unknown, fallback: string): string => {
  if (err && typeof err === "object") {
    const e = err as HttpErrorLike;
    const detail = e.response?.data?.detail;
    if (typeof detail === "string" && detail.trim()) return detail.trim();
    if (typeof e.message === "string" && e.message.trim()) return e.message.trim();
  }
  return fallback;
};

const extractHeadingText = (h: unknown): string => {
  if (!h) return "";
  if (typeof h === "string") return h;
  if (typeof h === "object") {
    const rec = h as Record<string, unknown>;
    if (typeof rec.text === "string") return rec.text;
    if (typeof rec.title === "string") return rec.title;
  }
  return "";
};

const normalizeHeadingKey = (text: string): string =>
  text.replace(/\s+/g, " ").trim().toLowerCase();

const formatDate = (value?: string): string => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const formatTime = (date: Date): string => {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
};

const clampLevel = (level: number): 1 | 2 | 3 | 4 => {
  if (level <= 1) return 1;
  if (level === 2) return 2;
  if (level === 3) return 3;
  return 4;
};

const InformaticsDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const parsedNoteId = Number(id);
  const noteId = Number.isInteger(parsedNoteId) && parsedNoteId > 0 ? parsedNoteId : null;
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState<PublicTypstNote | null>(null);
  const [noteError, setNoteError] = useState<string>("");
  const [noteErrorStatus, setNoteErrorStatus] = useState<number | null>(null);

  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfRechecking, setPdfRechecking] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<string>("");
  const [pdfError, setPdfError] = useState<string>("");
  const [pdfErrorStatus, setPdfErrorStatus] = useState<number | null>(null);
  const [rawPdfData, setRawPdfData] = useState<Uint8Array | null>(null);
  const [pageCount, setPageCount] = useState<number>(0);
  const [pdfOutline, setPdfOutline] = useState<PdfOutlineFlatItem[]>([]);
  const [activeTocIndex, setActiveTocIndex] = useState<number | null>(null);

  const [zoom, setZoom] = useState<number>(100);
  const [outlineDrawerOpen, setOutlineDrawerOpen] = useState(false);

  const noteTokenRef = useRef(0);
  const renderTokenRef = useRef(0);
  const outlineTokenRef = useRef(0);
  const noteAbortRef = useRef<AbortController | null>(null);
  const pdfAbortRef = useRef<AbortController | null>(null);
  const viewerWrapRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<PdfCanvasVirtualViewerHandle | null>(null);

  const pdfScale = useMemo(
    () => Number((DEFAULT_PDF_SCALE * (zoom / 100)).toFixed(2)),
    [zoom],
  );

  const pdfMaxWidth = useMemo(
    () => Math.round(980 * Math.max(1, zoom / 100)),
    [zoom],
  );

  // PDF.js 会将 Uint8Array 底层 ArrayBuffer 转移给 Worker；每次缩放传入独立副本避免 detached buffer
  const viewerPdfData = useMemo(
    () => (rawPdfData && Number.isFinite(pdfScale) ? rawPdfData.slice() : null),
    [rawPdfData, pdfScale],
  );

  const loadPdf = useCallback(
    async (
      targetNote: PublicTypstNote,
      cacheKey?: string | number,
      options?: { isRecheck?: boolean },
    ) => {
      const isRecheck = Boolean(options?.isRecheck);
      pdfAbortRef.current?.abort();
      const controller = new AbortController();
      pdfAbortRef.current = controller;

      const token = ++renderTokenRef.current;
      outlineTokenRef.current = token;
      if (isRecheck) {
        setPdfRechecking(true);
      } else {
        setPdfLoading(true);
        setPdfError("");
        setPdfErrorStatus(null);
        setLastCheckedAt("");
        setRawPdfData(null);
        setPageCount(0);
        setPdfOutline([]);
        setActiveTocIndex(null);
      }

      if (!isRecheck && targetNote.pdf_ready === false) {
        setPdfErrorStatus(404);
        setPdfError("PDF 暂未生成，请联系管理员编译");
        setPdfLoading(false);
        return;
      }

      try {
        let effectiveNote = targetNote;
        if (isRecheck) {
          const fresh = await publicTypstNotesApi.get(targetNote.id, {
            signal: controller.signal,
            silent: true,
          });
          if (renderTokenRef.current !== token) return;
          setNote(fresh);
          effectiveNote = fresh;
          if (fresh.pdf_ready === false) {
            setPdfErrorStatus(404);
            setPdfError("PDF 暂未生成，请联系管理员编译");
            setLastCheckedAt(formatTime(new Date()));
            return;
          }
        }

        const blob = await publicTypstNotesApi.exportPdf(
          effectiveNote.id,
          isRecheck
            ? effectiveNote.updated_at || Date.now()
            : cacheKey ?? effectiveNote.updated_at ?? Date.now(),
          {
            signal: controller.signal,
            silent: true,
            forceRecheck: isRecheck,
            cacheVersionKey: effectiveNote.updated_at,
          },
        );
        const data = new Uint8Array(await blob.arrayBuffer());
        if (renderTokenRef.current !== token) return;
        setPdfError("");
        setPdfErrorStatus(null);
        setLastCheckedAt("");
        setRawPdfData(data);
      } catch (err: unknown) {
        if (isCanceledTypstRequest(err) || renderTokenRef.current !== token) return;
        const status = extractErrorStatus(err);
        const msg = extractErrorMessage(err, "渲染失败");
        const uncompiled = checkUncompiledPdfError(status, msg);
        setPdfErrorStatus(status);
        setPdfError(msg);
        if (isRecheck) {
          setLastCheckedAt(formatTime(new Date()));
        }
        // 未编译讲义由居中状态卡平稳承接，不再重复弹出红色报错 Toast
        if (!uncompiled && isRecheck) {
          showMessage.error(msg);
        }
      } finally {
        if (renderTokenRef.current === token) {
          setPdfLoading(false);
          setPdfRechecking(false);
        }
      }
    },
    [],
  );

  const loadNote = useCallback(async () => {
    noteAbortRef.current?.abort();
    pdfAbortRef.current?.abort();
    const controller = new AbortController();
    noteAbortRef.current = controller;

    const nToken = ++noteTokenRef.current;
    renderTokenRef.current += 1;
    outlineTokenRef.current = renderTokenRef.current;

    setNote(null);
    setNoteError("");
    setNoteErrorStatus(null);
    setRawPdfData(null);
    setPdfError("");
    setPdfErrorStatus(null);
    setPdfLoading(false);
    setPdfRechecking(false);
    setLastCheckedAt("");
    setPageCount(0);
    setPdfOutline([]);
    setActiveTocIndex(null);
    setZoom(100);
    setOutlineDrawerOpen(false);

    if (!noteId) {
      setLoading(false);
      setNoteErrorStatus(404);
      setNoteError("内容不存在");
      return;
    }

    setLoading(true);
    try {
      const fetched = await publicTypstNotesApi.get(noteId, {
        signal: controller.signal,
        silent: true,
      });
      if (noteTokenRef.current !== nToken) return;
      setNote(fetched);
      setLoading(false);
      void loadPdf(fetched, fetched.updated_at || Date.now());
    } catch (err: unknown) {
      if (isCanceledTypstRequest(err) || noteTokenRef.current !== nToken) return;
      const status = extractErrorStatus(err);
      const msg = extractErrorMessage(err, "内容不存在");
      setNoteErrorStatus(status);
      setNoteError(msg);
      setLoading(false);
      if (status !== 404 && !msg.includes("不存在")) {
        showMessage.error(msg);
      }
    }
  }, [noteId, loadPdf]);

  useEffect(() => {
    void loadNote();
    return () => {
      noteAbortRef.current?.abort();
      pdfAbortRef.current?.abort();
      noteTokenRef.current += 1;
      renderTokenRef.current += 1;
      outlineTokenRef.current += 1;
    };
  }, [loadNote]);

  useEffect(() => {
    const el = viewerWrapRef.current;
    if (!el) return;
    const prevent = (e: Event) => e.preventDefault();
    el.addEventListener("contextmenu", prevent);
    el.addEventListener("copy", prevent);
    el.addEventListener("cut", prevent);
    el.addEventListener("paste", prevent);
    return () => {
      el.removeEventListener("contextmenu", prevent);
      el.removeEventListener("copy", prevent);
      el.removeEventListener("cut", prevent);
      el.removeEventListener("paste", prevent);
    };
  }, [noteId]);

  // 视口拉宽到桌面端（>= 1024px）时自动收起窄屏大纲抽屉，避免与常驻左栏重复
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(min-width: 64rem)");
    const handleChange = (e: MediaQueryListEvent) => {
      if (e.matches) setOutlineDrawerOpen(false);
    };
    if (mq.matches) setOutlineDrawerOpen(false);
    mq.addEventListener("change", handleChange);
    return () => mq.removeEventListener("change", handleChange);
  }, []);

  const handlePdfLoaded = useCallback((pdf: PdfDocumentLike) => {
    const token = outlineTokenRef.current;
    const pages = Number(pdf?.numPages) || 0;
    if (outlineTokenRef.current === token) {
      setPageCount(pages);
    }
    void (async () => {
      try {
        const rawOutline = pdf?.getOutline ? await pdf.getOutline() : null;
        const flat: PdfOutlineFlatItem[] = [];
        const walk = async (list: PdfOutlineNode[]) => {
          for (const it of list || []) {
            let pageNumber = 1;
            try {
              let dest: unknown = it?.dest;
              if (typeof dest === "string" && pdf?.getDestination) {
                dest = await pdf.getDestination(dest);
              }
              if (Array.isArray(dest) && dest.length > 0) {
                const ref = dest[0];
                if (typeof ref === "object" && ref !== null && pdf?.getPageIndex) {
                  const pageIndex = await pdf.getPageIndex(ref);
                  pageNumber = Number(pageIndex) + 1;
                } else if (typeof ref === "number") {
                  pageNumber = ref + 1;
                }
              }
            } catch {
              pageNumber = 1;
            }
            const itemTitle = String(it?.title || "").trim();
            if (itemTitle) {
              flat.push({ title: itemTitle, pageNumber });
            }
            if (it?.items?.length) await walk(it.items);
          }
        };
        if (rawOutline) {
          await walk(rawOutline);
        }
        if (outlineTokenRef.current === token) {
          setPdfOutline(flat);
        }
      } catch {
        if (outlineTokenRef.current === token) {
          setPdfOutline([]);
        }
      }
    })();
  }, []);

  const summaryText = useMemo(() => (note?.summary || "").trim(), [note?.summary]);

  const tocItems = useMemo<NormalizedTocItem[]>(() => {
    const rawList = Array.isArray(note?.toc) ? note.toc : [];
    const parsed: Array<{ text: string; rawLevel: number; pageNumber?: number }> = [];
    for (const item of rawList) {
      const text = extractHeadingText(item).trim();
      if (!text) continue;
      const rec = item && typeof item === "object" ? (item as Record<string, unknown>) : null;
      const numLevel = Number(rec?.level);
      const rawLevel = Number.isFinite(numLevel) && numLevel >= 1 ? Math.floor(numLevel) : 1;
      const numPage = Number(rec?.pageNumber ?? rec?.page);
      const pageNumber = Number.isFinite(numPage) && numPage >= 1 ? Math.floor(numPage) : undefined;
      parsed.push({ text, rawLevel, pageNumber });
    }
    if (!parsed.length) return [];
    const minLevel = parsed.reduce((min, it) => Math.min(min, it.rawLevel), Infinity);
    return parsed.map((it) => ({
      text: it.text,
      level: clampLevel(it.rawLevel - minLevel + 1),
      pageNumber: it.pageNumber,
    }));
  }, [note?.toc]);

  const pdfOutlinePageByIndex = useMemo<Record<number, number>>(() => {
    if (!tocItems.length || !pdfOutline.length) return {};
    const buckets = new Map<string, number[]>();
    for (const entry of pdfOutline) {
      const key = normalizeHeadingKey(entry.title);
      if (!key) continue;
      const list = buckets.get(key) || [];
      list.push(entry.pageNumber);
      buckets.set(key, list);
    }
    const result: Record<number, number> = {};
    const sameLength = pdfOutline.length === tocItems.length;
    tocItems.forEach((item, idx) => {
      const key = normalizeHeadingKey(item.text);
      const queue = buckets.get(key);
      if (queue && queue.length > 0) {
        const nextPage = queue.shift();
        if (typeof nextPage === "number") {
          result[idx] = nextPage;
          return;
        }
      }
      if (sameLength && pdfOutline[idx]) {
        result[idx] = pdfOutline[idx].pageNumber;
      }
    });
    return result;
  }, [tocItems, pdfOutline]);

  const hasOutlinePanel = Boolean(
    !loading && !noteError && (summaryText.length > 0 || tocItems.length > 0),
  );

  const isNotFoundError =
    noteErrorStatus === 404 || noteError.includes("不存在") || !noteId;

  const isUncompiledPdfError = checkUncompiledPdfError(pdfErrorStatus, pdfError);

  const title = useMemo(() => {
    if (note?.title) return note.title;
    if (noteError) return isNotFoundError ? "讲义不存在" : "讲义加载失败";
    return "讲义详情";
  }, [note?.title, noteError, isNotFoundError]);

  const displayUpdatedAt = useMemo(
    () => formatDate(note?.updated_at),
    [note?.updated_at],
  );

  const isZoomModified = zoom !== 100;
  const pdfInteractiveReady =
    Boolean(rawPdfData) && !loading && !pdfLoading && !pdfError && !noteError;
  const canZoomOut = pdfInteractiveReady && zoom > ZOOM_STEPS[0];
  const canZoomIn = pdfInteractiveReady && zoom < ZOOM_STEPS[ZOOM_STEPS.length - 1];

  const handleZoomOut = useCallback(() => {
    setZoom((cur) => {
      const lower = [...ZOOM_STEPS].reverse().find((step) => step < cur);
      return lower ?? ZOOM_STEPS[0];
    });
  }, []);

  const handleZoomIn = useCallback(() => {
    setZoom((cur) => {
      const higher = ZOOM_STEPS.find((step) => step > cur);
      return higher ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
    });
  }, []);

  const handleZoomReset = useCallback(() => {
    setZoom((cur) => (cur !== 100 ? 100 : cur));
  }, []);

  const handleRetryPdf = useCallback(() => {
    if (!note || pdfRechecking) return;
    void loadPdf(note, Date.now(), { isRecheck: true });
  }, [note, pdfRechecking, loadPdf]);

  useEffect(() => {
    if (!pdfInteractiveReady) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === "-") {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key === "0") {
        e.preventDefault();
        handleZoomReset();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pdfInteractiveReady, handleZoomIn, handleZoomOut, handleZoomReset]);

  const handleTocJump = useCallback((idx: number, pageNumber: number) => {
    setActiveTocIndex(idx);
    viewerRef.current?.scrollToPage(pageNumber);
    setOutlineDrawerOpen(false);
  }, []);

  const renderOutlineContent = (inDrawer: boolean) => (
    <div className="informatics-detail-aside-inner">
      <div
        className={`informatics-detail-aside-header${inDrawer ? " informatics-detail-aside-header--drawer" : ""}`}
      >
        <div className="informatics-sidebar-brand">
          <span className="informatics-sidebar-icon" aria-hidden="true">
            <List className="h-3.5 w-3.5" />
          </span>
          <h2 className="informatics-sidebar-title">讲义大纲</h2>
        </div>
        {tocItems.length > 0 ? (
          <span
            className="informatics-sidebar-count"
            aria-label={`共 ${tocItems.length} 节`}
          >
            {tocItems.length} 节
          </span>
        ) : (
          <span className="informatics-sidebar-count">摘要</span>
        )}
      </div>

      <div className="informatics-detail-aside-body">
        {summaryText ? (
          <section
            className={`informatics-detail-summary${tocItems.length > 0 ? " informatics-detail-summary--with-toc" : ""}`}
            aria-label="讲义摘要"
          >
            <div className="informatics-detail-section-label">摘要</div>
            <p className="informatics-detail-summary-text">{summaryText}</p>
          </section>
        ) : null}

        {tocItems.length > 0 ? (
          <nav className="informatics-detail-toc" aria-label="文档目录">
            {summaryText || isUncompiledPdfError ? (
              <div className="informatics-detail-section-row">
                <div className="informatics-detail-section-label">目录</div>
                {isUncompiledPdfError ? (
                  <span className="informatics-detail-section-hint">章节预览</span>
                ) : null}
              </div>
            ) : null}
            <ol className="informatics-detail-toc-list">
              {tocItems.map((item, idx) => {
                const resolvedPage = item.pageNumber ?? pdfOutlinePageByIndex[idx];
                const isActive = activeTocIndex === idx;
                const rowContent = (
                  <>
                    <span
                      className="informatics-outline-dot"
                      data-level={item.level}
                      aria-hidden="true"
                    />
                    <span className="informatics-detail-toc-text">{item.text}</span>
                    {resolvedPage ? (
                      <span className="informatics-outline-page">p.{resolvedPage}</span>
                    ) : null}
                  </>
                );
                return (
                  <li key={`${idx}-${item.text}`} className="informatics-detail-toc-li">
                    {resolvedPage ? (
                      <button
                        type="button"
                        className={`appearance-none informatics-detail-toc-item informatics-detail-toc-item--interactive${isActive ? " informatics-detail-toc-item--active" : ""}`}
                        data-level={item.level}
                        title={item.text}
                        aria-label={`${item.text}，第 ${resolvedPage} 页`}
                        aria-current={isActive ? "location" : undefined}
                        onClick={() => handleTocJump(idx, resolvedPage)}
                      >
                        {rowContent}
                      </button>
                    ) : (
                      <div
                        className="informatics-detail-toc-item"
                        data-level={item.level}
                        title={item.text}
                      >
                        {rowContent}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>
        ) : null}
      </div>
    </div>
  );

  const showPaperSkeleton = loading || (pdfLoading && !noteError);
  const showPdfStage = !showPaperSkeleton && !noteError && !pdfError && Boolean(viewerPdfData);

  return (
    <TooltipProvider delayDuration={150}>
      <div className="informatics-page informatics-detail-shell ws-embedded-controls">
        <div className="informatics-detail-workspace">
          {hasOutlinePanel ? (
            <aside className="informatics-detail-aside" aria-label="讲义大纲">
              {renderOutlineContent(false)}
            </aside>
          ) : null}

          <section className="informatics-detail-main" aria-label="讲义阅读区">
            <header className="informatics-detail-header">
              <div className="informatics-detail-heading">
                <Button
                  variant="ghost"
                  className="informatics-detail-back-btn"
                  aria-label="返回列表"
                  onClick={() => void navigate("/informatics")}
                >
                  <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="informatics-detail-back-label">返回列表</span>
                </Button>

                <span className="informatics-detail-divider" aria-hidden="true" />

                {loading ? (
                  <>
                    <h1 className="sr-only">正在加载讲义</h1>
                    <Skeleton className="h-5 w-44 max-w-full rounded-[var(--ws-radius-sm)]" />
                  </>
                ) : (
                  <h1 className="informatics-detail-title" title={title}>
                    {title}
                  </h1>
                )}

              </div>

              <div className="informatics-detail-actions">
                {!loading &&
                !noteError &&
                (displayUpdatedAt || (pageCount > 0 && !pdfLoading && !pdfError)) ? (
                  <div className="informatics-detail-meta-group">
                    {pageCount > 0 && !pdfLoading && !pdfError ? (
                      <span className="informatics-detail-meta">共 {pageCount} 页</span>
                    ) : null}
                    {pageCount > 0 && !pdfLoading && !pdfError && displayUpdatedAt ? (
                      <span className="informatics-meta-dot" aria-hidden="true">
                        ·
                      </span>
                    ) : null}
                    {displayUpdatedAt ? (
                      <span className="informatics-detail-meta">
                        更新于 {displayUpdatedAt}
                      </span>
                    ) : null}
                  </div>
                ) : null}

                {pdfInteractiveReady ? (
                  <>
                    {displayUpdatedAt || pageCount > 0 ? (
                      <span className="informatics-toolbar-divider" aria-hidden="true" />
                    ) : null}
                    <div
                      className="informatics-zoom-group"
                      data-zoom-modified={isZoomModified ? "true" : "false"}
                      role="group"
                      aria-label="页面缩放控制"
                    >
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          className="informatics-zoom-btn"
                          aria-label="缩小页面"
                          disabled={!canZoomOut}
                          onClick={handleZoomOut}
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent>缩小页面</TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          className="informatics-zoom-value"
                          data-zoom-modified={isZoomModified ? "true" : "false"}
                          aria-label={
                            isZoomModified
                              ? `当前缩放 ${zoom}%，点击重置为 100%`
                              : "当前缩放 100%，点击可重置缩放"
                          }
                          disabled={!pdfInteractiveReady}
                          onClick={handleZoomReset}
                        >
                          {zoom}%
                        </button>
                      </TooltipTrigger>
                      <TooltipContent>
                        {isZoomModified ? "点击重置为 100%" : "点击重置缩放（当前 100%）"}
                      </TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          className="informatics-zoom-btn"
                          aria-label="放大页面"
                          disabled={!canZoomIn}
                          onClick={handleZoomIn}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent>放大页面</TooltipContent>
                    </Tooltip>
                    </div>
                  </>
                ) : null}

                {hasOutlinePanel ? (
                  <Button
                    variant="outline"
                    className="informatics-detail-outline-trigger"
                    aria-label="打开讲义大纲"
                    onClick={() => setOutlineDrawerOpen(true)}
                  >
                    <List className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="informatics-detail-outline-trigger-label">大纲</span>
                  </Button>
                ) : null}
              </div>
            </header>

            <div
              className="informatics-typst-viewer informatics-detail-viewer no-copy"
              ref={viewerWrapRef}
            >
              {showPaperSkeleton ? (
                <div className="informatics-paper-skeleton" aria-label="正在加载讲义内容">
                  <div className="space-y-6">
                    <div className="informatics-paper-skeleton-head">
                      <Skeleton className="h-3.5 w-24 rounded-[var(--ws-radius-pill)]" />
                      <Skeleton className="h-7 w-1/2 rounded-[var(--ws-radius-sm)]" />
                      <Skeleton className="h-3.5 w-1/3 rounded-[var(--ws-radius-sm)]" />
                    </div>
                    <div className="space-y-2.5">
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-11/12" />
                      <Skeleton className="h-4 w-10/12" />
                      <Skeleton className="h-4 w-9/12" />
                    </div>
                    <Skeleton className="h-32 w-full rounded-[var(--ws-radius-md)]" />
                    <div className="space-y-2.5">
                      <Skeleton className="h-5 w-1/3 rounded-[var(--ws-radius-sm)]" />
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-11/12" />
                      <Skeleton className="h-4 w-4/5" />
                    </div>
                  </div>
                </div>
              ) : null}

              {!loading && noteError ? (
                <div
                  className="informatics-state-panel informatics-state-panel--centered"
                  role={isNotFoundError ? "status" : "alert"}
                  aria-live={isNotFoundError ? "polite" : "assertive"}
                >
                  <img
                    src={readerEmptyUrl}
                    alt=""
                    aria-hidden="true"
                    className="informatics-state-illustration"
                  />
                  <span
                    className={`informatics-state-pill ${isNotFoundError ? "informatics-state-pill--warning" : "informatics-state-pill--error"}`}
                  >
                    <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{isNotFoundError ? "讲义不存在" : "加载异常"}</span>
                  </span>
                  <h2 className="informatics-state-title">
                    {isNotFoundError ? "讲义不存在或已下架" : "加载讲义失败"}
                  </h2>
                  <p className="informatics-state-desc">
                    {isNotFoundError
                      ? "你访问的竞赛讲义可能已被撤回、删除，或链接地址不正确。"
                      : noteError}
                  </p>
                  <div className="informatics-state-actions informatics-state-actions--center">
                    {!isNotFoundError ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="informatics-state-action-btn"
                        onClick={() => {
                          void loadNote();
                        }}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        重试加载
                      </Button>
                    ) : null}
                    <Button
                      variant={isNotFoundError ? "default" : "outline"}
                      size="sm"
                      className="informatics-state-action-btn"
                      onClick={() => void navigate("/informatics")}
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      返回讲义列表
                    </Button>
                  </div>
                </div>
              ) : null}

              {!loading && !noteError && !pdfLoading && pdfError ? (
                isUncompiledPdfError ? (
                  <div
                    className="informatics-state-panel informatics-state-panel--centered"
                    role="status"
                    aria-live="polite"
                  >
                    <img
                      src={readerEmptyUrl}
                      alt=""
                      aria-hidden="true"
                      className="informatics-state-illustration"
                    />
                    <span className="informatics-state-pill informatics-state-pill--warning">
                      <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>PDF 暂未编译</span>
                    </span>
                    <h2 className="informatics-state-title">讲义 PDF 暂未编译</h2>
                    <p className="informatics-state-desc">
                      该讲义尚未生成可预览的 PDF，请联系管理员在管理端保存并编译后重试。
                    </p>
                    <div className="informatics-state-actions informatics-state-actions--center">
                      <Button
                        variant="outline"
                        size="sm"
                        className="informatics-state-action-btn"
                        disabled={pdfRechecking}
                        onClick={handleRetryPdf}
                      >
                        <RotateCcw
                          className={`h-3.5 w-3.5${pdfRechecking ? " informatics-refresh-icon--spinning" : ""}`}
                        />
                        {pdfRechecking ? "正在检查..." : "重新检查"}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="informatics-state-action-btn"
                        onClick={() => void navigate("/informatics")}
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        返回列表
                      </Button>
                    </div>
                    {lastCheckedAt ? (
                      <p
                        className="informatics-state-checked-note"
                        role="status"
                        aria-live="polite"
                      >
                        已于 {lastCheckedAt} 重新检查，PDF 仍未编译
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <div
                    className="informatics-state-panel informatics-state-panel--error"
                    role="alert"
                    aria-live="assertive"
                  >
                    <div className="informatics-state-error-hero">
                      <img
                        src={readerEmptyUrl}
                        alt=""
                        aria-hidden="true"
                        className="informatics-state-illustration informatics-state-illustration--compact"
                      />
                      <div className="min-w-0 flex-1">
                        <span className="informatics-state-pill informatics-state-pill--error">
                          <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>渲染异常</span>
                        </span>
                        <h2 className="informatics-state-title">PDF 渲染失败</h2>
                        <p className="informatics-state-desc">
                          加载当前讲义 PDF 时发生错误，以下为详细诊断信息：
                        </p>
                      </div>
                    </div>
                    <pre className="informatics-error-pre">{pdfError}</pre>
                    <p className="informatics-state-tip">
                      提示：若网络波动或讲义正在重新编译，可点击下方按钮重试渲染。
                    </p>
                    <div className="informatics-state-actions">
                      <Button
                        variant="outline"
                        size="sm"
                        className="informatics-state-action-btn"
                        onClick={handleRetryPdf}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        重试加载
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="informatics-state-action-btn"
                        onClick={() => void navigate("/informatics")}
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        返回列表
                      </Button>
                    </div>
                  </div>
                )
              ) : null}

              <div
                className={showPdfStage ? "informatics-pdf-stage" : "hidden"}
                data-zoomed={zoom > 100 ? "true" : "false"}
              >
                <PdfCanvasVirtualViewer
                  ref={viewerRef}
                  data={viewerPdfData}
                  scale={pdfScale}
                  maxWidth={pdfMaxWidth}
                  pagePadding={0}
                  pageGap={20}
                  rootRef={viewerWrapRef}
                  onPdfLoaded={handlePdfLoaded}
                />
              </div>
            </div>
          </section>
        </div>

        {hasOutlinePanel ? (
          <Sheet open={outlineDrawerOpen} onOpenChange={setOutlineDrawerOpen}>
            <SheetContent
              side="left"
              className="informatics-mobile-sheet informatics-detail-sheet flex w-[min(86vw,20rem)] flex-col gap-0 p-0 sm:max-w-none"
            >
              <SheetHeader className="sr-only">
                <SheetTitle>讲义大纲</SheetTitle>
                <SheetDescription>查看当前讲义摘要与章节目录</SheetDescription>
              </SheetHeader>
              {renderOutlineContent(true)}
            </SheetContent>
          </Sheet>
        ) : null}
      </div>
    </TooltipProvider>
  );
};

export default InformaticsDetailPage;
