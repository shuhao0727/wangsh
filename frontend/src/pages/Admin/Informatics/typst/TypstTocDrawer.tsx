import React from "react";
import { FileText, List } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

type TocEntry = {
  level?: number;
  text: string;
  offset?: number;
};

type Props = {
  open: boolean;
  toc: TocEntry[];
  onClose: () => void;
  onJump: (it: any) => void;
};

export default function TypstTocDrawer({ open, toc, onClose, onJump }: Props) {
  const items = toc || [];

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side="right"
        className="flex w-[min(86vw,24rem)] flex-col gap-0 p-0 sm:max-w-[24rem]"
      >
        <SheetHeader className="shrink-0 border-b border-border-secondary px-5 py-4 text-left">
          <div className="flex items-center gap-2 pr-6">
            <List className="h-4 w-4 text-primary" />
            <SheetTitle className="text-base font-semibold text-text-base">目录</SheetTitle>
            <Badge variant="neutral" className="ml-auto font-normal tabular-nums">
              {items.length} 项
            </Badge>
          </div>
          <SheetDescription className="text-xs text-text-tertiary">
            点击章节标题可快速定位至源码对应位置
          </SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          {items.length > 0 ? (
            <nav aria-label="文档目录" className="flex flex-col gap-0.5">
              {items.map((it, idx) => {
                const level = Math.max(1, Number(it.level || 1));
                const indentPx = Math.min(level - 1, 4) * 14;
                return (
                  <button
                    key={`${idx}-${it.text}`}
                    type="button"
                    onClick={() => onJump(it)}
                    style={{ paddingLeft: `${10 + indentPx}px` }}
                    className={cn(
                      "group flex w-full items-center gap-2 rounded-md py-2 pr-3 text-left transition-colors hover:bg-[var(--ws-color-workspace-muted)]",
                      level === 1
                        ? "text-sm font-medium text-text-base"
                        : "text-xs text-text-secondary",
                    )}
                  >
                    <span
                      className={cn(
                        "shrink-0 font-mono text-xs tabular-nums",
                        level === 1
                          ? "text-primary"
                          : "text-text-tertiary group-hover:text-primary",
                      )}
                    >
                      H{level}
                    </span>
                    <span className="min-w-0 flex-1 truncate group-hover:text-primary">
                      {it.text}
                    </span>
                  </button>
                );
              })}
            </nav>
          ) : (
            <div className="flex h-full min-h-[14rem] flex-col items-center justify-center px-4 text-center">
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-border-secondary bg-[var(--ws-color-workspace-muted)] text-text-tertiary">
                <FileText className="h-4 w-4" />
              </div>
              <p className="text-sm font-medium text-text-secondary">暂无目录</p>
              <p className="mt-1 text-xs leading-relaxed text-text-tertiary">
                文档可能未包含标题（= / ==），或尚未成功编译生成目录结构
              </p>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
