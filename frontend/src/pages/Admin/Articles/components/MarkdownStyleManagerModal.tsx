import React, { useEffect, useState } from "react";
import { Check, Loader2, Palette, Plus, Save, Trash2 } from "lucide-react";
import { showMessage } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import type { MarkdownStyleListItem, MarkdownStyleResponse } from "@services";
import { markdownStylesApi } from "@services";
import ArticlePreviewContent from "./ArticlePreviewContent";

const STYLE_PREVIEW_MD = `# 标题一

这是段落，包含 \`行内代码\`、**粗体**、*斜体* 与 [链接](https://example.com)。

## 标题二

> 引用块：样式应该对引用也有明显效果。

\`\`\`ts
export const add = (a: number, b: number) => a + b;
\`\`\`

- 列表项 1
- 列表项 2

| 列 | 值 |
| --- | --- |
| A | 1 |
| B | 2 |
`;

type Props = {
  open: boolean;
  onClose: () => void;
  styleOptions: MarkdownStyleListItem[];
  refreshStyles: () => Promise<MarkdownStyleListItem[]>;
  activeStyleKey: string | null;
  onActiveStyleKeyChange: (next: string | null) => void;
  onStyleCssChange: (next: string) => void;
};

export default function MarkdownStyleManagerModal({
  open,
  onClose,
  styleOptions,
  refreshStyles,
  activeStyleKey,
  onActiveStyleKeyChange,
  onStyleCssChange,
}: Props) {
  const [styleEditingKey, setStyleEditingKey] = useState<string>("");
  const [styleDraft, setStyleDraft] = useState<MarkdownStyleResponse | null>(null);
  const [loadingDraft, setLoadingDraft] = useState(false);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newStyleKey, setNewStyleKey] = useState("");
  const [newStyleTitle, setNewStyleTitle] = useState("");
  const [confirmState, setConfirmState] = useState<{
    message: string;
    onOk: () => Promise<void> | void;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    let mounted = true;
    refreshStyles()
      .then((items) => {
        if (!mounted) return;
        const nextKey = activeStyleKey || items[0]?.key || "";
        setStyleEditingKey(nextKey);
        if (!nextKey) {
          setStyleDraft(null);
        }
      })
      .catch(() => {
        if (!mounted) return;
        setStyleEditingKey("");
        setStyleDraft(null);
      });
    return () => {
      mounted = false;
    };
  }, [open, activeStyleKey, refreshStyles]);

  useEffect(() => {
    if (!open) return;
    if (!styleEditingKey) {
      setStyleDraft(null);
      return;
    }
    let mounted = true;
    setLoadingDraft(true);
    markdownStylesApi
      .get(styleEditingKey)
      .then((s) => {
        if (mounted) setStyleDraft(s);
      })
      .catch(() => {
        if (mounted) {
          setStyleDraft(null);
          showMessage.error("加载样式详情失败");
        }
      })
      .finally(() => {
        if (mounted) setLoadingDraft(false);
      });
    return () => {
      mounted = false;
    };
  }, [open, styleEditingKey]);

  const handleCreate = async () => {
    const key = newStyleKey.trim();
    if (!key) {
      showMessage.warning("请输入样式 key");
      return;
    }
    try {
      setCreating(true);
      await markdownStylesApi.upsert({
        key,
        title: newStyleTitle.trim() || undefined,
        content: "",
        sort_order: 0,
      });
      setNewStyleKey("");
      setNewStyleTitle("");
      await refreshStyles();
      setStyleEditingKey(key);
      showMessage.success(`已新建样式方案「${key}」`);
    } catch {
      showMessage.error("新建样式方案失败");
    } finally {
      setCreating(false);
    }
  };

  const handleSave = async () => {
    if (!styleDraft) return;
    try {
      setSaving(true);
      const saved = await markdownStylesApi.update(styleDraft.key, {
        title: styleDraft.title,
        sort_order: styleDraft.sort_order,
        content: styleDraft.content,
      });
      setStyleDraft(saved);
      await refreshStyles();
      if (activeStyleKey === saved.key) {
        onStyleCssChange(saved.content || "");
      }
      showMessage.success("样式方案已保存");
    } catch {
      showMessage.error("保存样式方案失败");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRequest = () => {
    if (!styleEditingKey) return;
    const targetKey = styleEditingKey;
    setConfirmState({
      message: `确认删除样式方案「${targetKey}」？删除后无法恢复。`,
      onOk: async () => {
        try {
          await markdownStylesApi.remove(targetKey);
          const items = await refreshStyles();
          const next = items[0]?.key || "";
          setStyleEditingKey(next);
          if (activeStyleKey === targetKey) {
            onActiveStyleKeyChange(null);
            onStyleCssChange("");
          }
          showMessage.success("样式方案已删除");
        } catch {
          showMessage.error("删除样式方案失败");
        }
      },
    });
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
        <DialogContent className="flex max-h-[88vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
          <DialogHeader className="shrink-0 border-b border-border-secondary px-5 py-4 text-left">
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-primary" />
              <DialogTitle className="text-base font-semibold text-text-base">
                管理 CSS 样式方案
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs text-text-tertiary">
              样式方案可跨文章复用，文章通过 style_key 选择并实时应用预览效果。
            </DialogDescription>
          </DialogHeader>

          <div className="shrink-0 border-b border-border-secondary bg-[var(--ws-color-workspace-muted)] px-5 py-3">
            <div className="grid grid-cols-1 gap-2 md:grid-cols-[1fr_1fr_auto]">
              <Input
                value={newStyleKey}
                onChange={(e) => setNewStyleKey(e.target.value)}
                placeholder="新建样式 key（如：my_style）"
                className="h-9 bg-surface text-sm"
                aria-label="新建样式 key"
              />
              <Input
                value={newStyleTitle}
                onChange={(e) => setNewStyleTitle(e.target.value)}
                placeholder="显示标题（可选）"
                className="h-9 bg-surface text-sm"
                aria-label="新建样式标题"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={creating || !newStyleKey.trim()}
                onClick={() => void handleCreate()}
                className="h-9 gap-1.5 bg-surface px-4"
              >
                {creating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                新建
              </Button>
            </div>
          </div>

          <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-[15.5rem_1fr]">
            <aside className="flex min-h-0 flex-col border-b border-border-secondary bg-surface md:border-r md:border-b-0">
              <div className="flex h-9 shrink-0 items-center justify-between border-b border-border-secondary bg-[var(--ws-color-workspace-muted)] px-4">
                <span className="text-xs font-semibold text-text-secondary">样式列表</span>
                <span className="text-xs tabular-nums text-text-tertiary">
                  {styleOptions.length} 项
                </span>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-border-secondary">
                {styleOptions.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-text-tertiary">
                    暂无自定义样式方案，可在上方新建
                  </div>
                ) : (
                  styleOptions.map((item) => {
                    const isSelected = styleEditingKey === item.key;
                    const isApplied = activeStyleKey === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          setStyleEditingKey(item.key);
                          onActiveStyleKeyChange(item.key);
                        }}
                        className={cn(
                          "flex w-full items-start justify-between gap-2 px-4 py-2.5 text-left transition-colors",
                          isSelected
                            ? "bg-primary-soft text-primary"
                            : "bg-surface text-text-base hover:bg-[var(--ws-color-workspace-muted)]",
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium">
                            {item.title || item.key}
                          </div>
                          <div className="mt-0.5 truncate font-mono text-xs text-text-tertiary">
                            {item.key}
                          </div>
                        </div>
                        {isApplied ? (
                          <Badge variant="info" className="shrink-0 gap-1 font-normal">
                            <Check className="h-3 w-3" />
                            当前
                          </Badge>
                        ) : null}
                      </button>
                    );
                  })
                )}
              </div>

              <div className="shrink-0 border-t border-border-secondary bg-[var(--ws-color-workspace-muted)] p-3 flex items-center gap-2">
                {activeStyleKey ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="flex-1 bg-surface text-xs"
                    onClick={() => {
                      onActiveStyleKeyChange(null);
                      onStyleCssChange("");
                      showMessage.success("已切换为默认样式");
                    }}
                  >
                    恢复默认
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={!styleEditingKey}
                  aria-label="删除样式方案"
                  className={cn("gap-1.5", activeStyleKey ? "shrink-0" : "w-full")}
                  onClick={handleDeleteRequest}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  删除
                </Button>
              </div>
            </aside>

            <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface">
              {loadingDraft ? (
                <div className="flex flex-1 min-h-[22rem] items-center justify-center gap-2 text-sm text-text-secondary">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  正在加载样式内容…
                </div>
              ) : styleDraft ? (
                <>
                  <div className="shrink-0 border-b border-border-secondary px-4 py-3">
                    <div className="grid grid-cols-1 items-end gap-2.5 md:grid-cols-[1fr_7rem_auto]">
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor="style-draft-title"
                          className="text-xs font-medium text-text-secondary"
                        >
                          标题（key: <span className="font-mono">{styleDraft.key}</span>）
                        </label>
                        <Input
                          id="style-draft-title"
                          value={styleDraft.title || ""}
                          onChange={(e) =>
                            setStyleDraft((p) => (p ? { ...p, title: e.target.value } : p))
                          }
                          placeholder="样式方案标题"
                          className="h-9 text-sm"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor="style-draft-order"
                          className="text-xs font-medium text-text-secondary"
                        >
                          排序
                        </label>
                        <Input
                          id="style-draft-order"
                          type="number"
                          value={String(styleDraft.sort_order ?? 0)}
                          onChange={(e) =>
                            setStyleDraft((p) =>
                              p ? { ...p, sort_order: Number(e.target.value || 0) } : p,
                            )
                          }
                          placeholder="排序"
                          className="h-9 tabular-nums text-sm"
                        />
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        disabled={saving}
                        onClick={() => void handleSave()}
                        className="h-9 gap-1.5 px-4"
                      >
                        {saving ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        保存
                      </Button>
                    </div>
                  </div>

                  <div className="grid min-h-[22rem] flex-1 grid-cols-1 divide-y divide-border-secondary overflow-hidden md:grid-cols-2 md:divide-x md:divide-y-0">
                    <div className="flex min-h-0 flex-col">
                      <div className="flex h-8 shrink-0 items-center border-b border-border-secondary bg-[var(--ws-color-workspace-muted)] px-3 text-xs font-medium text-text-secondary">
                        CSS 源码
                      </div>
                      <Textarea
                        value={styleDraft.content || ""}
                        onChange={(e) =>
                          setStyleDraft((p) => (p ? { ...p, content: e.target.value } : p))
                        }
                        rows={16}
                        spellCheck={false}
                        aria-label="CSS 源码"
                        placeholder="/* 在此编写 scoped CSS 规则 */"
                        className="h-full min-h-0 flex-1 resize-none rounded-none border-0 bg-surface p-3 font-mono text-xs leading-6 shadow-none focus-visible:ring-0"
                      />
                    </div>

                    <div className="flex min-h-0 flex-col">
                      <div className="flex h-8 shrink-0 items-center border-b border-border-secondary bg-[var(--ws-color-workspace-muted)] px-3 text-xs font-medium text-text-secondary">
                        实时效果预览
                      </div>
                      <div className="min-h-0 flex-1 overflow-auto bg-surface p-4">
                        <ArticlePreviewContent
                          content={STYLE_PREVIEW_MD}
                          scopeId={`style-preview-${styleDraft.key}`}
                          styleCss={styleDraft.content || ""}
                        />
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex flex-1 min-h-[22rem] flex-col items-center justify-center gap-1.5 px-6 text-center">
                  <span className="text-sm font-medium text-text-secondary">请选择或新建一个样式方案</span>
                  <span className="text-xs text-text-tertiary">
                    选择左侧方案后可编辑 CSS 源码并实时预览渲染效果
                  </span>
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmState !== null}
        onOpenChange={(next) => {
          if (!next) setConfirmState(null);
        }}
        title="确认删除样式方案"
        description={confirmState?.message ?? ""}
        confirmText="确认删除"
        variant="destructive"
        onConfirm={() => {
          void confirmState?.onOk();
          setConfirmState(null);
        }}
      />
    </>
  );
}
