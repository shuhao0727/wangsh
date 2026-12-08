import { useCallback, useEffect, useMemo, useRef, useState, type FC } from "react";
import { useParams } from "react-router-dom";
import { publicTypstNotesApi, type PublicTypstNote } from "@services";
import useAuth from "@hooks/useAuth";
import type {
  PdfCanvasVirtualViewerHandle,
  PdfJsDocumentLike,
} from "@components/Pdf/PdfCanvasVirtualViewer";
import { useInformaticsPdf } from "./hooks/useInformaticsPdf";
import ZoomControls from "./components/ZoomControls";
import PdfStage from "./components/PdfStage";
import TocRail from "./components/TocRail";
import type { PdfOutlineItem } from "./types";
import {
  buildWatermarkLabel,
  extractPdfOutline,
  mergeTocWithOutline,
  normalizeTocItems,
} from "./utils";
import "./Informatics.css";

const MIN_SCALE = 0.75;
const MAX_SCALE = 2.25;
const DEFAULT_SCALE = 1;
const SCALE_STEP = 0.15;

function clampScale(next: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(next * 100) / 100));
}

const Detail: FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const noteId = Number(id);
  const validId = Number.isInteger(noteId) && noteId > 0;

  const [note, setNote] = useState<PublicTypstNote | null>(null);
  const [metaStatus, setMetaStatus] = useState<"loading" | "ready" | "not_found" | "error">(
    validId ? "loading" : "not_found",
  );
  const [metaError, setMetaError] = useState("");
  const [metaReloadKey, setMetaReloadKey] = useState(0);
  const [scale, setScale] = useState(DEFAULT_SCALE);
  const [tocOpen, setTocOpen] = useState(true);
  const [pdfOutline, setPdfOutline] = useState<PdfOutlineItem[]>([]);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);

  const viewerRef = useRef<PdfCanvasVirtualViewerHandle | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const outlineTokenRef = useRef(0);

  useEffect(() => {
    outlineTokenRef.current += 1;
    setPdfOutline([]);
    setNumPages(0);
    setCurrentPage(1);
    if (!validId) {
      setNote(null);
      setMetaStatus("not_found");
      setMetaError("无效的讲义编号");
      return;
    }

    const controller = new AbortController();
    let active = true;
    setMetaStatus("loading");
    setMetaError("");

    const load = async () => {
      try {
        const detail = await publicTypstNotesApi.get(noteId, {
          signal: controller.signal,
          silent: true,
        });
        if (!active || controller.signal.aborted) return;
        setNote(detail);
        setMetaStatus("ready");
      } catch (err: unknown) {
        if (!active || controller.signal.aborted) return;
        const status = (err as { response?: { status?: number } })?.response?.status;
        setNote(null);
        setMetaStatus(status === 404 ? "not_found" : "error");
        setMetaError(status === 404 ? "讲义不存在或已下线" : "获取讲义信息失败");
      }
    };

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [metaReloadKey, noteId, validId]);

  const { status, pdfData, errorMessage, recheck } = useInformaticsPdf(note, {
    onNoteRefreshed: (fresh) => setNote(fresh),
  });

  const effectiveStatus =
    metaStatus === "loading"
      ? "loading"
      : metaStatus === "not_found"
        ? "not_found"
        : metaStatus === "error"
          ? "error"
          : status;

  const handlePdfLoaded = useCallback((pdfDoc: PdfJsDocumentLike) => {
    const token = ++outlineTokenRef.current;
    setNumPages(Number(pdfDoc?.numPages) || 0);
    setCurrentPage(1);
    void extractPdfOutline(pdfDoc).then((outline) => {
      if (outlineTokenRef.current === token) {
        setPdfOutline(outline);
      }
    });
  }, []);

  const tocItems = useMemo(
    () => mergeTocWithOutline(normalizeTocItems(note?.toc), pdfOutline),
    [note?.toc, pdfOutline],
  );
  const hasToc = tocItems.length > 0 || Boolean((note?.summary || "").trim());
  const watermarkText = useMemo(() => buildWatermarkLabel(user), [user]);

  return (
    <div className="informatics-detail">
      <ZoomControls
        backUrl={validId ? `/informatics?note=${noteId}` : "/informatics"}
        backLabel="返回阅读目录"
        title={note?.title || (metaStatus === "loading" ? "载入中…" : "讲义详情")}
        categoryPath={(note?.category_path || "").trim() || undefined}
        scale={scale}
        minScale={MIN_SCALE}
        maxScale={MAX_SCALE}
        onZoomOut={() => setScale((s) => clampScale(s - SCALE_STEP))}
        onZoomIn={() => setScale((s) => clampScale(s + SCALE_STEP))}
        onResetZoom={() => setScale(DEFAULT_SCALE)}
        currentPage={currentPage}
        numPages={numPages}
        hasToc={hasToc}
        tocOpen={tocOpen}
        onToggleToc={() => setTocOpen((v) => !v)}
      />

      <div className="informatics-workspace">
        <PdfStage
          status={effectiveStatus}
          pdfData={pdfData}
          scale={scale}
          watermarkText={watermarkText}
          errorMessage={metaError || errorMessage}
          onRecheck={
            metaStatus === "error"
              ? () => setMetaReloadKey((k) => k + 1)
              : metaStatus === "not_found"
                ? undefined
                : recheck
          }
          onPdfLoaded={handlePdfLoaded}
          onVisiblePageChange={setCurrentPage}
          viewerRef={viewerRef}
          scrollRef={scrollRef}
        />

        {hasToc && tocOpen ? (
          <TocRail
            items={tocItems}
            currentPage={currentPage}
            summary={note?.summary}
            onJumpToPage={(pageNumber) => viewerRef.current?.scrollToPage(pageNumber)}
          />
        ) : null}
      </div>
    </div>
  );
};

export default Detail;
