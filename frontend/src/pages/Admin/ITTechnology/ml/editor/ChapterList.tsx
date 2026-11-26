import React from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { BookOpen, Plus, Trash2, GripVertical } from "lucide-react";
import type { MLBookChapter, ReorderItem } from "@/services/ml/books";

interface ChapterListProps {
  chapters: MLBookChapter[];
  activeSlug: string;
  onSelectChapter: (slug: string) => void;
  onDeleteChapter: (slug: string) => void;
  onToggleChapter: (slug: string, enabled: boolean) => void;
  onReorder: (items: ReorderItem[]) => void;
  onNewChapter: () => void;
}

const DIFFICULTY_LABELS: Record<string, string> = {
  beginner: "入门",
  intermediate: "进阶",
  advanced: "高级",
  expert: "专家",
};

export const ChapterList: React.FC<ChapterListProps> = ({
  chapters,
  activeSlug,
  onSelectChapter,
  onDeleteChapter,
  onToggleChapter,
  onReorder,
  onNewChapter,
}) => {
  const enabledCount = chapters.filter((chapter) => chapter.enabled).length;

  const handleDragStart = (event: React.DragEvent, slug: string) => {
    event.dataTransfer.setData("text/plain", slug);
    event.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  };

  const handleDrop = (event: React.DragEvent, targetSlug: string) => {
    event.preventDefault();
    const draggedSlug = event.dataTransfer.getData("text/plain");
    if (draggedSlug === targetSlug) return;

    const newChapters = [...chapters];
    const draggedIdx = newChapters.findIndex((chapter) => chapter.slug === draggedSlug);
    const targetIdx = newChapters.findIndex((chapter) => chapter.slug === targetSlug);
    if (draggedIdx === -1 || targetIdx === -1) return;

    const [removed] = newChapters.splice(draggedIdx, 1);
    newChapters.splice(targetIdx, 0, removed);

    const reorderItems: ReorderItem[] = newChapters.map((chapter, index) => ({
      slug: chapter.slug,
      chapter_number: index + 1,
    }));
    onReorder(reorderItems);
  };

  return (
    <div className="ws-book-chapters flex h-full min-h-0 flex-col bg-surface">
      {/* Header */}
      <div className="shrink-0 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-text-base">章节目录</span>
          <span className="shrink-0 text-xs text-text-tertiary tabular-nums">{enabledCount}/{chapters.length} 启用</span>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-[var(--ws-color-border-secondary)]">
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: chapters.length > 0 ? `${Math.round((enabledCount / chapters.length) * 100)}%` : "0%" }}
          />
        </div>
      </div>

      {/* Chapter Items */}
      <nav aria-label="书籍章节" className="min-h-0 flex-1 overflow-auto p-1.5">
        {chapters.length === 0 && (
          <div className="mx-0.5 mt-1 flex flex-col items-center gap-1.5 rounded-md border border-dashed border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-6 text-center">
            <BookOpen className="h-5 w-5 text-text-tertiary" aria-hidden="true" />
            <span className="text-xs font-medium text-text-secondary">暂无章节</span>
            <span className="text-xs leading-5 text-text-tertiary">
              右侧已进入新建章节草稿，填写标题后点击顶部「保存」即可创建第一章。
            </span>
          </div>
        )}
        {chapters.map((chapter, index) => {
          const active = chapter.slug === activeSlug;
          const difficultyLabel = chapter.difficulty ? DIFFICULTY_LABELS[chapter.difficulty] ?? chapter.difficulty : "";
          return (
            <div
              key={chapter.slug}
              draggable
              onDragStart={(event) => handleDragStart(event, chapter.slug)}
              onDragOver={handleDragOver}
              onDrop={(event) => handleDrop(event, chapter.slug)}
              className={`group mb-0.5 flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md border-l-2 px-2 py-1.5 text-xs transition-colors ${
                active
                  ? "border-primary bg-primary-soft font-medium text-primary"
                  : "border-transparent text-text-secondary hover:bg-[var(--ws-color-surface-2)] hover:text-text-base"
              } ${chapter.enabled ? "" : "opacity-60"}`}
              role="button"
              tabIndex={0}
              aria-current={active ? "true" : undefined}
              onKeyDown={(event) => {
                if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                  event.preventDefault();
                  onSelectChapter(chapter.slug);
                }
              }}
              onClick={() => onSelectChapter(chapter.slug)}
            >
              <GripVertical
                className="h-3 w-3 shrink-0 cursor-grab text-text-tertiary opacity-0 transition-opacity group-hover:opacity-100"
                aria-hidden="true"
              />
              <span className="w-5 shrink-0 text-right tabular-nums text-text-tertiary">{index + 1}</span>
              <span className="min-w-0 flex-1 truncate">{chapter.title || "未命名章节"}</span>
              <div className="flex shrink-0 items-center gap-0.5">
                {difficultyLabel && (
                  <span className="hidden rounded bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 text-xs text-text-tertiary md:inline">
                    {difficultyLabel}
                  </span>
                )}
                <Switch
                  aria-label={`${chapter.title} 启用状态`}
                  checked={chapter.enabled}
                  onClick={(event) => event.stopPropagation()}
                  onCheckedChange={(checked) => onToggleChapter(chapter.slug, checked)}
                  className="scale-75"
                />
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 w-6 p-0 opacity-60 hover:bg-error-soft hover:opacity-100 focus-visible:opacity-100"
                  onClick={(event) => {
                    event.stopPropagation();
                    onDeleteChapter(chapter.slug);
                  }}
                  title="删除章节"
                  aria-label={`删除章节 ${chapter.title}`}
                >
                  <Trash2 className="h-3 w-3 text-destructive" aria-hidden="true" />
                </Button>
              </div>
            </div>
          );
        })}
      </nav>

      {/* Add Chapter Button */}
      <div className="shrink-0 border-t border-[var(--ws-color-border-secondary)] p-2">
        <Button variant="outline" size="sm" className="w-full gap-1.5" onClick={onNewChapter}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          新增章节
        </Button>
      </div>
    </div>
  );
};
