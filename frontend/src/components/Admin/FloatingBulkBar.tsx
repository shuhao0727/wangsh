import React from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface FloatingBulkBarProps {
  /** 已选数量；为 0 时不挂载 */
  count: number;
  /** 单位文案，默认“项” */
  unit?: string;
  /** 无障碍区域标签，默认“批量操作栏” */
  ariaLabel?: string;
  /** 清空当前选中 */
  onClear: () => void;
  /** 批量操作按钮区 */
  children: React.ReactNode;
}

/**
 * 管理后台底部居中悬浮玻璃批量操作岛。
 * 勾选表格多行后弹性上浮，无论滚动到表格何处都能一键执行批量操作。
 */
export const FloatingBulkBar: React.FC<FloatingBulkBarProps> = ({
  count,
  unit = "项",
  ariaLabel = "批量操作栏",
  onClear,
  children,
}) => {
  if (count <= 0) return null;

  return (
    <div
      role="region"
      aria-label={ariaLabel}
      className="ws-bulk-island"
    >
      <span className="ws-bulk-island__count font-mono tabular-nums">
        {`已选 ${count} ${unit}`}
      </span>
      <span className="ws-bulk-island__sep" aria-hidden="true" />
      <div className="ws-bulk-island__actions">{children}</div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onClear}
        className="h-[var(--ws-control-height-sm)] gap-1 px-2 text-xs text-text-secondary hover:text-text-base"
        aria-label="取消选择"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
        取消
      </Button>
    </div>
  );
};
