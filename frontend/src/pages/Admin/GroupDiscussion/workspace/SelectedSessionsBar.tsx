/**
 * 小组讨论管理工作台 — 已选会话批量操作栏
 */
import type React from "react";
import { GitCompareArrows, Layers, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface SelectedSessionsBarProps {
  selectedCount: number;
  batchDeleting: boolean;
  onOpenLearningCompare: () => void;
  onOpenCrossSystem: () => void;
  onRequestBatchDelete: () => void;
  onClearSelection: () => void;
}

export const SelectedSessionsBar: React.FC<SelectedSessionsBarProps> = ({
  selectedCount,
  batchDeleting,
  onOpenLearningCompare,
  onOpenCrossSystem,
  onRequestBatchDelete,
  onClearSelection,
}) => {
  if (selectedCount <= 0) return null;

  return (
    <div
      role="region"
      aria-label="已选会话操作"
      className="mb-3 flex flex-none flex-wrap items-center justify-between gap-2.5 rounded-[var(--ws-radius-sm)] bg-primary-soft px-3.5 py-2 text-sm"
    >
      <div className="flex items-center gap-2 text-text-base">
        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 font-mono text-xs font-medium tabular-nums text-primary-foreground">
          {selectedCount}
        </span>
        <span className="font-medium">
          已选 <span className="font-mono tabular-nums">{selectedCount}</span> 个会话
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="已选会话批量操作">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-[var(--ws-control-height-sm)] shrink-0 bg-surface"
          disabled={selectedCount < 2}
          title={
            selectedCount < 2
              ? "请至少选择 2 个会话以进行横向对比"
              : "对已选会话进行横向对比分析"
          }
          onClick={onOpenLearningCompare}
        >
          <GitCompareArrows className="h-3.5 w-3.5 text-[var(--ws-color-indigo)]" />
          <span>
            横向对比（<span className="font-mono tabular-nums">{selectedCount}</span>）
          </span>
        </Button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-[var(--ws-control-height-sm)] shrink-0 bg-surface"
          onClick={onOpenCrossSystem}
        >
          <Layers className="h-3.5 w-3.5 text-[var(--ws-color-violet)]" />
          <span>
            跨系统（<span className="font-mono tabular-nums">{selectedCount}</span>）
          </span>
        </Button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-[var(--ws-control-height-sm)] shrink-0 border-transparent bg-error-soft text-destructive hover:bg-destructive hover:text-destructive-foreground"
          disabled={batchDeleting}
          onClick={onRequestBatchDelete}
        >
          {batchDeleting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Trash2 className="h-3.5 w-3.5" />
          )}
          <span>
            批量删除（<span className="font-mono tabular-nums">{selectedCount}</span>）
          </span>
        </Button>

        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-[var(--ws-control-height-sm)] shrink-0 text-text-secondary hover:bg-surface hover:text-text-base"
          onClick={onClearSelection}
        >
          清空选择
        </Button>
      </div>
    </div>
  );
};
