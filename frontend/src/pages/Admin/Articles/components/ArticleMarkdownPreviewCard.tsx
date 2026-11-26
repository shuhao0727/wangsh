import React from "react";
import { Eye } from "lucide-react";
import { cn } from "@/lib/utils";
import ArticlePreviewContent from "./ArticlePreviewContent";
import type { ArticleEditorViewMode } from "./ArticleMarkdownEditorCard";

type Props = {
  content: string;
  scopeId: string;
  styleCss?: string | null;
  customCss?: string | null;
  viewMode?: ArticleEditorViewMode;
  canSplit?: boolean;
  onViewModeChange?: (mode: ArticleEditorViewMode) => void;
};

export default function ArticleMarkdownPreviewCard({
  content,
  scopeId,
  styleCss,
  customCss,
  viewMode = "split",
  canSplit = true,
  onViewModeChange,
}: Props) {
  const modeOptions: Array<{
    value: ArticleEditorViewMode;
    label: string;
    visible: boolean;
  }> = [
    { value: "split", label: "分屏", visible: canSplit },
    { value: "edit", label: "编辑", visible: true },
    { value: "preview", label: "预览", visible: true },
  ];

  return (
    <div className="article-preview-card">
      <div className="article-preview-card-body">
        <div className="article-preview-toolbar">
          <Eye className="h-3.5 w-3.5 text-primary" />
          <span className="text-xs font-semibold text-text-base">实时预览</span>
          <div className="flex-1" />
          {viewMode === "preview" && onViewModeChange ? (
            <div
              role="group"
              aria-label="编辑视图模式"
              className="inline-flex shrink-0 items-center rounded-md border border-border-secondary bg-surface p-0.5"
            >
              {modeOptions
                .filter((item) => item.visible)
                .map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={viewMode === item.value}
                    onClick={() => onViewModeChange(item.value)}
                    className={cn(
                      "rounded-sm px-2.5 py-0.5 text-xs leading-5 transition-colors",
                      viewMode === item.value
                        ? "bg-primary-soft font-medium text-primary"
                        : "text-text-secondary hover:text-text-base",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
            </div>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-text-tertiary">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
              同步更新
            </span>
          )}
        </div>
        <div className="article-preview-body">
          <div className="mx-auto w-full max-w-[48rem]">
            <ArticlePreviewContent
              content={content}
              scopeId={scopeId}
              styleCss={styleCss}
              customCss={customCss}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
