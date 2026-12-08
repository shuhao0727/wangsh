import { useCallback, type FC, type RefObject, type SyntheticEvent } from "react";
import {
  AlertCircle,
  BookOpen,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import PdfCanvasVirtualViewer, {
  type PdfCanvasVirtualViewerHandle,
  type PdfJsDocumentLike,
} from "@components/Pdf/PdfCanvasVirtualViewer";
import type { PdfLoadStatus } from "../types";

type PdfStageProps = {
  status: PdfLoadStatus;
  pdfData: Uint8Array | null;
  scale: number;
  watermarkText: string;
  errorMessage?: string;
  onRecheck?: () => void;
  onPdfLoaded?: (pdf: PdfJsDocumentLike) => void;
  onVisiblePageChange?: (page: number) => void;
  viewerRef: RefObject<PdfCanvasVirtualViewerHandle | null>;
  scrollRef: RefObject<HTMLDivElement | null>;
};

const BLOCKED_COPY_KEYS = new Set(["c", "p", "s"]);

const PdfStage: FC<PdfStageProps> = ({
  status,
  pdfData,
  scale,
  watermarkText,
  errorMessage,
  onRecheck,
  onPdfLoaded,
  onVisiblePageChange,
  viewerRef,
  scrollRef,
}) => {
  const preventEvent = useCallback((e: SyntheticEvent) => {
    e.preventDefault();
  }, []);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && BLOCKED_COPY_KEYS.has(e.key.toLowerCase())) {
      e.preventDefault();
    }
  }, []);

  const renderStateCard = () => {
    if (status === "idle") {
      return (
        <div className="informatics-state-card">
          <BookOpen className="h-9 w-9 text-[var(--ws-color-primary)]" />
          <h2>选择一篇讲义开始阅读</h2>
          <p>请从左侧目录挑选章节，支持分类检索与章节大纲快速跳转。</p>
        </div>
      );
    }

    if (status === "loading") {
      return (
        <div className="informatics-state-card" role="status" aria-live="polite">
          <Loader2 className="h-8 w-8 animate-spin text-[var(--ws-color-primary)]" />
          <p>正在载入讲义内容…</p>
        </div>
      );
    }

    if (status === "uncompiled") {
      return (
        <div className="informatics-state-card">
          <AlertCircle className="h-9 w-9 text-[var(--ws-color-warning)]" />
          <h2>当前讲义 PDF 暂未生成</h2>
          <p>{errorMessage || "管理员正在同步或尚未编译该章节，请稍后刷新检查。"}</p>
          {onRecheck ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2 gap-1.5"
              onClick={onRecheck}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              重新检查
            </Button>
          ) : null}
        </div>
      );
    }

    if (status === "not_found" || status === "error") {
      return (
        <div className="informatics-state-card">
          <AlertCircle className="h-9 w-9 text-[var(--ws-color-error)]" />
          <h2>{status === "not_found" ? "讲义不存在或已下线" : "讲义载入失败"}</h2>
          <p>{errorMessage || "请检查网络连接后重试。"}</p>
          {onRecheck ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2 gap-1.5"
              onClick={onRecheck}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              重新加载
            </Button>
          ) : null}
        </div>
      );
    }

    return (
      <PdfCanvasVirtualViewer
        ref={viewerRef}
        data={pdfData}
        scale={scale}
        rootRef={scrollRef}
        watermarkText={watermarkText}
        onPdfLoaded={onPdfLoaded}
        onVisiblePageChange={onVisiblePageChange}
      />
    );
  };

  return (
    <div
      ref={scrollRef}
      tabIndex={-1}
      className="informatics-stage informatics-no-copy"
      onContextMenu={preventEvent}
      onCopy={preventEvent}
      onCut={preventEvent}
      onPaste={preventEvent}
      onDragStart={preventEvent}
      onKeyDown={handleKeyDown}
    >
      {renderStateCard()}
    </div>
  );
};

export default PdfStage;
