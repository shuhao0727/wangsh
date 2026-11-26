/**
 * 思维导图全屏预览页（C1 Dew Mist 玉露清岚精修）
 */
import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import MindMapViewer from "@/features/it-technology/learning/MindMapViewer";
import { markdownToMindMapData } from "@/features/it-technology/learning/mindMapData";
import { Button } from "@/components/ui/button";
import { showMessage } from "@/lib/toast";
import {
  isMindmapEditorRuntimeAvailable,
  MINDMAP_EDITOR_UNAVAILABLE_MESSAGE,
} from "@/lib/mindmapRuntime";
import {
  ArrowLeft,
  GitBranch,
  Maximize2,
  Minimize2,
  Pencil,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 2.2;
const ZOOM_STEP = 0.15;

const clampZoom = (value: number): number =>
  Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(value.toFixed(2))));

const MindmapPreview: React.FC = () => {
  const [params] = useSearchParams();
  const id = params.get("id");
  const [title, setTitle] = useState("");
  const [markdown, setMarkdown] = useState("");
  const [hasPreview, setHasPreview] = useState(false);
  const [zoomScale, setZoomScale] = useState(1);
  const [fitTrigger, setFitTrigger] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    try {
      const raw = localStorage.getItem("_wangsh_preview_data");
      if (raw) {
        const item = JSON.parse(raw);
        if (item && typeof item === "object") {
          const nextTitle = typeof item.title === "string" ? item.title : "";
          const nextMarkdown =
            typeof item.content?.markdown === "string"
              ? item.content.markdown
              : nextTitle
                ? `# ${nextTitle}`
                : "";
          setTitle(nextTitle);
          setMarkdown(nextMarkdown);
          setHasPreview(Boolean(nextTitle || nextMarkdown));
        }
      }
    } catch {
      // 忽略损坏的本地缓存
    }
  }, []);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, []);

  const handleBack = () => {
    if (window.opener && !window.opener.closed) {
      window.close();
      return;
    }
    navigate("/mindmaps");
  };

  const handleEdit = () => {
    if (!isMindmapEditorRuntimeAvailable()) {
      showMessage.warning(MINDMAP_EDITOR_UNAVAILABLE_MESSAGE);
      return;
    }
    const rootText = title || "未命名";
    const md = markdown || `# ${rootText}`;
    localStorage.setItem(
      "_wangsh_mindmap_data",
      JSON.stringify({
        root: markdownToMindMapData(md, rootText),
        theme: { template: "classic4", config: {} },
        layout: "logicalStructure",
        config: {},
        view: null,
      }),
    );
    const targetUrl = id
      ? `/mindmap-demo/index.html?id=${encodeURIComponent(id)}`
      : "/mindmap-demo/index.html";
    window.open(targetUrl, "_blank");
  };

  const handleZoomOut = () => {
    setZoomScale((prev) => clampZoom(prev - ZOOM_STEP));
  };

  const handleZoomIn = () => {
    setZoomScale((prev) => clampZoom(prev + ZOOM_STEP));
  };

  const handleFitView = () => {
    setZoomScale(1);
    setFitTrigger((prev) => prev + 1);
  };

  const handleToggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        const target = pageRef.current ?? document.documentElement;
        await target.requestFullscreen();
      }
    } catch {
      showMessage.warning("当前浏览器环境暂不支持全屏切换");
    }
  };

  return (
    <div
      ref={pageRef}
      className="flex h-[100dvh] min-h-[100dvh] flex-col bg-surface-2 text-text-base"
    >
      <header className="h-14 shrink-0 border-b border-border bg-surface px-4 md:px-6 flex items-center justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 shrink-0 gap-1.5 px-3 text-xs font-medium"
            onClick={handleBack}
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>返回导图广场</span>
          </Button>

          <div className="h-4 w-px shrink-0 bg-border" aria-hidden="true" />

          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2 text-primary"
              aria-hidden="true"
            >
              <GitBranch className="h-3.5 w-3.5" />
            </div>
            <h1 className="text-sm font-semibold text-text-base truncate">
              {title || "思维导图预览"}
            </h1>
            <span className="shrink-0 text-xs text-text-secondary bg-surface-2 border border-border rounded-full px-2.5 py-0.5">
              只读预览
            </span>
          </div>
        </div>

        {hasPreview && (
          <div className="flex shrink-0 items-center gap-2.5">
            <div
              className="inline-flex items-center rounded-lg border border-border bg-surface-2 p-0.5"
              role="group"
              aria-label="画布缩放控制"
            >
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={zoomScale <= MIN_ZOOM}
                title="缩小画布"
                aria-label="缩小画布"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface hover:text-text-base disabled:pointer-events-none disabled:opacity-40"
              >
                <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={handleFitView}
                title="点击重置为 100% 视图"
                aria-label="重置缩放比例"
                className="inline-flex h-7 items-center justify-center rounded-md px-2 font-mono tabular-nums text-xs font-medium text-text-base transition-colors hover:bg-surface"
              >
                {Math.round(zoomScale * 100)}%
              </button>

              <button
                type="button"
                onClick={handleZoomIn}
                disabled={zoomScale >= MAX_ZOOM}
                title="放大画布"
                aria-label="放大画布"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface hover:text-text-base disabled:pointer-events-none disabled:opacity-40"
              >
                <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <div className="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />

              <button
                type="button"
                onClick={handleFitView}
                title="自适应视图"
                aria-label="自适应视图"
                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-text-secondary transition-colors hover:bg-surface hover:text-text-base"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">自适应</span>
              </button>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleToggleFullscreen}
              title={isFullscreen ? "退出全屏" : "全屏预览"}
              className="h-8 gap-1.5 px-3 text-xs font-medium"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">退出全屏</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">全屏</span>
                </>
              )}
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={handleEdit}
              className="h-8 gap-1.5 px-3 text-xs font-medium"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>打开编辑器</span>
            </Button>
          </div>
        )}
      </header>

      <main className="flex min-h-0 flex-1 flex-col p-3 md:p-4">
        {hasPreview ? (
          <div className="flex-1 h-full rounded-xl border border-border bg-surface overflow-hidden relative">
            <MindMapViewer
              markdown={markdown}
              zoomScale={zoomScale}
              fitTrigger={fitTrigger}
            />
            <div className="pointer-events-none absolute bottom-3 right-3 rounded-full border border-border bg-[color-mix(in_srgb,var(--ws-color-surface)_90%,transparent)] px-3 py-1 text-xs text-text-tertiary backdrop-blur-sm">
              支持滚轮缩放与拖拽平移画布
            </div>
          </div>
        ) : (
          <section className="flex flex-1 items-center justify-center rounded-xl border border-border bg-surface p-6">
            <div className="flex max-w-sm flex-col items-center text-center">
              <div
                className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-surface-2 text-text-tertiary"
                aria-hidden="true"
              >
                <GitBranch className="h-6 w-6" />
              </div>
              <h2 className="text-base font-semibold text-text-base">
                暂无可预览的思维导图
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">
                未检测到思维导图预览数据，请从导图广场重新选择导图进行查看或编辑。
              </p>
              <Button
                type="button"
                size="sm"
                onClick={handleBack}
                className="mt-5 h-8 gap-1.5 px-4 text-xs font-medium"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>前往导图广场选择</span>
              </Button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
};

export default MindmapPreview;
