import { useCallback, useEffect, useMemo, useRef, useState, type FC } from "react";
import { useSearchParams } from "react-router-dom";
import {
  clearUncompiledPdfCache,
  publicTypstNotesApi,
  type PublicTypstNote,
  type PublicTypstNoteListItem,
} from "@services";
import useAuth from "@hooks/useAuth";
import { useDebounce } from "@hooks/useDebounce";
import type {
  PdfCanvasVirtualViewerHandle,
  PdfJsDocumentLike,
} from "@components/Pdf/PdfCanvasVirtualViewer";
import { useInformaticsPdf } from "./hooks/useInformaticsPdf";
import DocTreeSidebar from "./components/DocTreeSidebar";
import ZoomControls from "./components/ZoomControls";
import PdfStage from "./components/PdfStage";
import TocRail from "./components/TocRail";
import type { PdfOutlineItem } from "./types";
import {
  buildDocTree,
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
const SIDEBAR_PREF_KEY = "inf_reader_sidebar_open";

function clampScale(next: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(next * 100) / 100));
}

const Reader: FC = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [notes, setNotes] = useState<PublicTypstNoteListItem[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState(false);
  const [listReloadKey, setListReloadKey] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebounce(searchQuery, 260);

  const [sidebarOpen, setSidebarOpen] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_PREF_KEY) !== "false";
    } catch {
      return true;
    }
  });
  const [tocOpen, setTocOpen] = useState(true);

  const [noteDetail, setNoteDetail] = useState<PublicTypstNote | null>(null);
  const [scale, setScale] = useState(DEFAULT_SCALE);
  const [pdfOutline, setPdfOutline] = useState<PdfOutlineItem[]>([]);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);

  const viewerRef = useRef<PdfCanvasVirtualViewerHandle | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const outlineTokenRef = useRef(0);

  // URL 查询参数作为选中讲义的唯一真值，避免快速切换目录时本地 state 与路由相互回写
  const selectedId = useMemo(() => {
    const raw = Number(searchParams.get("note"));
    return Number.isInteger(raw) && raw > 0 ? raw : null;
  }, [searchParams]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setListLoading(true);
    setListError(false);

    const loadList = async () => {
      try {
        const items = await publicTypstNotesApi.list(
          { limit: 500, search: debouncedSearch.trim() || undefined },
          { signal: controller.signal, silent: true },
        );
        if (!active || controller.signal.aborted) return;
        setNotes(items);
        setListError(false);
        setListLoading(false);
      } catch {
        if (!active || controller.signal.aborted) return;
        setListError(true);
        setListLoading(false);
      }
    };

    void loadList();
    return () => {
      active = false;
      controller.abort();
    };
  }, [debouncedSearch, listReloadKey]);

  useEffect(() => {
    if (listLoading || listError || !notes.length || debouncedSearch.trim()) return;
    if (selectedId && notes.some((n) => n.id === selectedId)) return;
    const fallbackId = notes[0].id;
    setSearchParams({ note: String(fallbackId) }, { replace: true });
  }, [debouncedSearch, listError, listLoading, notes, selectedId, setSearchParams]);

  useEffect(() => {
    outlineTokenRef.current += 1;
    setPdfOutline([]);
    setNumPages(0);
    setCurrentPage(1);
    if (!selectedId) {
      setNoteDetail(null);
    }
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId) return;

    const controller = new AbortController();
    let active = true;
    const loadDetail = async () => {
      try {
        const detail = await publicTypstNotesApi.get(selectedId, {
          signal: controller.signal,
          silent: true,
        });
        if (!active || controller.signal.aborted) return;
        setNoteDetail(detail);
      } catch {
        if (!active || controller.signal.aborted) return;
        setNoteDetail(null);
      }
    };

    void loadDetail();
    return () => {
      active = false;
      controller.abort();
    };
  }, [listReloadKey, selectedId]);

  const handleRefreshList = useCallback(() => {
    if (selectedId) clearUncompiledPdfCache(selectedId);
    setListReloadKey((k) => k + 1);
  }, [selectedId]);

  const handleSelectNote = useCallback(
    (noteId: number) => {
      setSearchParams({ note: String(noteId) }, { replace: true });
    },
    [setSearchParams],
  );

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_PREF_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const selectedListItem = useMemo(
    () => notes.find((n) => n.id === selectedId) ?? null,
    [notes, selectedId],
  );
  const activeNote = noteDetail && noteDetail.id === selectedId ? noteDetail : selectedListItem;

  const { status, pdfData, errorMessage, recheck } = useInformaticsPdf(activeNote, {
    onNoteRefreshed: (fresh: PublicTypstNote) => setNoteDetail(fresh),
  });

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

  const { nodes: treeNodes } = useMemo(() => buildDocTree(notes), [notes]);
  const tocItems = useMemo(
    () => mergeTocWithOutline(normalizeTocItems(noteDetail?.toc), pdfOutline),
    [noteDetail?.toc, pdfOutline],
  );
  const hasToc = tocItems.length > 0 || Boolean((noteDetail?.summary || "").trim());
  const watermarkText = useMemo(() => buildWatermarkLabel(user), [user]);

  return (
    <div className="informatics-reader">
      <DocTreeSidebar
        open={sidebarOpen}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        treeNodes={treeNodes}
        notesCount={notes.length}
        selectedNoteId={selectedId}
        onSelectNote={handleSelectNote}
        loading={listLoading}
        listError={listError}
        onRetryList={handleRefreshList}
      />

      <section className="informatics-main" aria-label="讲义阅读区">
        <ZoomControls
          title={activeNote?.title || "信息学竞赛讲义"}
          categoryPath={
            (noteDetail?.category_path || selectedListItem?.category_path || "").trim() || undefined
          }
          scale={scale}
          minScale={MIN_SCALE}
          maxScale={MAX_SCALE}
          onZoomOut={() => setScale((s) => clampScale(s - SCALE_STEP))}
          onZoomIn={() => setScale((s) => clampScale(s + SCALE_STEP))}
          onResetZoom={() => setScale(DEFAULT_SCALE)}
          currentPage={currentPage}
          numPages={numPages}
          sidebarOpen={sidebarOpen}
          onToggleSidebar={toggleSidebar}
          hasToc={hasToc}
          tocOpen={tocOpen}
          onToggleToc={() => setTocOpen((v) => !v)}
          standaloneUrl={selectedId ? `/informatics/${selectedId}` : undefined}
        />

        <div className="informatics-workspace">
          <PdfStage
            status={selectedId ? status : listLoading ? "loading" : "idle"}
            pdfData={pdfData}
            scale={scale}
            watermarkText={watermarkText}
            errorMessage={errorMessage}
            onRecheck={recheck}
            onPdfLoaded={handlePdfLoaded}
            onVisiblePageChange={setCurrentPage}
            viewerRef={viewerRef}
            scrollRef={scrollRef}
          />

          {hasToc && tocOpen ? (
            <TocRail
              items={tocItems}
              currentPage={currentPage}
              summary={noteDetail?.summary}
              onJumpToPage={(pageNumber) => viewerRef.current?.scrollToPage(pageNumber)}
            />
          ) : null}
        </div>
      </section>
    </div>
  );
};

export default Reader;
