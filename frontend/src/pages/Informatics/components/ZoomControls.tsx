import type { FC } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  ExternalLink,
  Folder,
  ListTree,
  PanelLeftClose,
  PanelLeftOpen,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";

type ZoomControlsProps = {
  title?: string;
  categoryPath?: string;
  scale: number;
  minScale?: number;
  maxScale?: number;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onResetZoom: () => void;
  currentPage?: number;
  numPages?: number;
  sidebarOpen?: boolean;
  onToggleSidebar?: () => void;
  hasToc?: boolean;
  tocOpen?: boolean;
  onToggleToc?: () => void;
  standaloneUrl?: string;
  backUrl?: string;
  backLabel?: string;
};

const ZoomControls: FC<ZoomControlsProps> = ({
  title,
  categoryPath,
  scale,
  minScale = 0.75,
  maxScale = 2.25,
  onZoomOut,
  onZoomIn,
  onResetZoom,
  currentPage,
  numPages,
  sidebarOpen,
  onToggleSidebar,
  hasToc,
  tocOpen,
  onToggleToc,
  standaloneUrl,
  backUrl,
  backLabel,
}) => {
  const pct = Math.round(scale * 100);

  return (
    <header className="informatics-toolbar">
      <div className="informatics-toolbar-left">
        {backUrl ? (
          <>
            <Button asChild variant="ghost" size="sm" className="h-8 gap-1.5 shrink-0">
              <Link to={backUrl}>
                <ArrowLeft className="h-4 w-4" />
                {backLabel || "返回"}
              </Link>
            </Button>
            <span className="informatics-toolbar-divider" aria-hidden="true" />
          </>
        ) : null}

        {onToggleSidebar ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={onToggleSidebar}
            aria-label={sidebarOpen ? "收起侧栏" : "展开侧栏"}
            title={sidebarOpen ? "收起侧栏" : "展开侧栏"}
          >
            {sidebarOpen ? (
              <PanelLeftClose className="h-4 w-4" />
            ) : (
              <PanelLeftOpen className="h-4 w-4" />
            )}
          </Button>
        ) : null}

        <div className="informatics-toolbar-title-group">
          {title ? <h1 className="informatics-toolbar-title">{title}</h1> : null}
          {categoryPath ? (
            <span className="informatics-category-crumb" title={categoryPath}>
              <Folder className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{categoryPath}</span>
            </span>
          ) : null}
        </div>
      </div>

      <div className="informatics-toolbar-right">
        {numPages && numPages > 0 ? (
          <>
            <span className="informatics-page-indicator" aria-label="页码">
              {currentPage || 1} / {numPages} 页
            </span>
            <span className="informatics-toolbar-divider" aria-hidden="true" />
          </>
        ) : null}

        <div className="informatics-zoom-group" role="group" aria-label="缩放控制">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={onZoomOut}
            disabled={scale <= minScale + 0.01}
            aria-label="缩小"
            title="缩小"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="informatics-zoom-pct h-7"
            onClick={onResetZoom}
            aria-label="重置缩放"
            title="点击重置为默认比例"
          >
            {pct}%
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={onZoomIn}
            disabled={scale >= maxScale - 0.01}
            aria-label="放大"
            title="放大"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
        </div>

        {hasToc && onToggleToc ? (
          <Button
            type="button"
            variant={tocOpen ? "secondary" : "ghost"}
            size="sm"
            className="h-8 gap-1.5"
            onClick={onToggleToc}
            aria-expanded={Boolean(tocOpen)}
          >
            <ListTree className="h-3.5 w-3.5" />
            <span>大纲</span>
          </Button>
        ) : null}

        {standaloneUrl ? (
          <Button asChild variant="ghost" size="icon" className="h-8 w-8">
            <Link to={standaloneUrl} title="独立页面阅读" aria-label="独立页面阅读">
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </Button>
        ) : null}
      </div>
    </header>
  );
};

export default ZoomControls;
