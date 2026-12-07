import React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Pencil,
  List,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Save,
  Settings,
  Trash2,
  Upload,
} from "lucide-react";
import type { TypstAssetListItem, TypstCategoryListItem } from "@services";

type Props = {
  sideCollapsed: boolean;
  submitting: boolean;
  noteId?: number;
  isCreateMode: boolean;
  compiledAt?: string | null;

  title: string;
  summary: string;
  categoryPath: string;
  categoryOptions: TypstCategoryListItem[];
  published: boolean;
  styleKey: string;
  styleOptions: string[];
  autoPreview: boolean;
  assetPrefix: string;
  assets: TypstAssetListItem[];
  assetSearch: string;

  onOpenToc: () => void;
  onToggleCollapsed: () => void;
  onRefreshPreview: () => void;
  onSave: () => void;

  onSetTitle: (v: string) => void;
  onSetSummary: (v: string) => void;
  onSetCategoryPath: (v: string) => void;
  onSetPublished: (v: boolean) => void;
  onSetStyleKey: (v: string) => void;
  onOpenStyleEditor: () => void;
  onOpenCategoryManage: () => void;
  onAddCategory: () => void;
  onSetAutoPreview: (v: boolean) => void;
  onSetAssetPrefix: (v: string) => void;
  onUploadClick: () => void;
  onUploadFiles: (files: FileList | null) => void;
  onRefreshAssets: () => void;
  onDeleteAsset: (asset: TypstAssetListItem) => void;
  onSetAssetSearch: (v: string) => void;
  assetInputRef: React.RefObject<HTMLInputElement | null>;
};

function PanelSection({
  title,
  extra,
  children,
}: {
  title: string;
  extra?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="typst-side-section">
      <div className="typst-side-section-head">
        <span className="text-xs font-medium text-text-secondary">{title}</span>
        {extra}
      </div>
      <div className="typst-side-section-body">{children}</div>
    </section>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <p className="mb-1 text-xs font-medium text-text-secondary">{children}</p>;
}

const formatBytes = (size?: number | null) => {
  if (!size || size <= 0) return "-";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
};

export default function TypstSidebar({
  sideCollapsed,
  submitting,
  noteId,
  isCreateMode,
  compiledAt,
  title,
  summary,
  categoryPath,
  categoryOptions,
  published,
  styleKey,
  styleOptions,
  autoPreview,
  assetPrefix,
  assets,
  assetSearch,
  onOpenToc,
  onToggleCollapsed,
  onRefreshPreview,
  onSave,
  onSetTitle,
  onSetSummary,
  onSetCategoryPath,
  onSetPublished,
  onSetStyleKey,
  onOpenStyleEditor,
  onOpenCategoryManage,
  onAddCategory,
  onSetAutoPreview,
  onSetAssetPrefix,
  onUploadClick,
  onUploadFiles,
  onRefreshAssets,
  onDeleteAsset,
  onSetAssetSearch,
  assetInputRef,
}: Props) {
  const assetsShown = (assets || []).filter((a) => {
    const q = (assetSearch || "").trim().toLowerCase();
    if (!q) return true;
    return String(a.path || "").toLowerCase().includes(q);
  });

  const categoryListId = React.useId();
  const mergedStyleOptions =
    styleKey && !styleOptions.includes(styleKey)
      ? [styleKey, ...styleOptions]
      : styleOptions;

  return (
    <TooltipProvider delayDuration={120}>
      <aside className={`typst-editor-side ${sideCollapsed ? "typst-editor-side-collapsed" : ""}`}>
        <div className={`typst-editor-side-toolbar ${sideCollapsed ? "collapsed" : ""}`}>
          {!sideCollapsed && (
            <div className="flex items-center gap-1.5">
              <span className="px-1.5 text-xs font-medium text-text-base">笔记设置</span>
              <span aria-hidden="true" className="h-3.5 w-px bg-border-secondary" />
              <div className="flex items-center gap-0.5">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={onOpenToc}
                    aria-label="目录"
                    className="h-7 w-7 p-0 text-text-secondary hover:bg-surface hover:text-text-base"
                  >
                    <List className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>目录</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={onRefreshPreview}
                    disabled={!noteId}
                    aria-label="刷新预览"
                    className="h-7 w-7 p-0 text-text-secondary hover:bg-surface hover:text-text-base"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>刷新预览</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={onSave}
                    disabled={submitting}
                    aria-label="保存"
                    className="h-7 w-7 p-0 text-text-secondary hover:bg-surface hover:text-text-base"
                  >
                    <Save className="h-3.5 w-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>保存</TooltipContent>
              </Tooltip>
              </div>
            </div>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onToggleCollapsed}
                aria-label={sideCollapsed ? "展开侧边栏" : "收起侧边栏"}
                className="h-7 w-7 p-0 text-text-secondary hover:bg-surface hover:text-text-base"
              >
                {sideCollapsed ? (
                  <PanelLeftOpen className="h-4 w-4" />
                ) : (
                  <PanelLeftClose className="h-4 w-4" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{sideCollapsed ? "展开侧边栏" : "收起侧边栏"}</TooltipContent>
          </Tooltip>
        </div>

        {sideCollapsed ? null : (
          <div className="typst-editor-side-scroll">
            <PanelSection
              title="基本信息"
              extra={
                <Badge variant={isCreateMode ? "info" : "success"} className="font-normal">
                  {isCreateMode ? "新建草稿" : "编辑中"}
                </Badge>
              }
            >
              <div>
                <FieldLabel>标题</FieldLabel>
                <Input
                  value={title}
                  onChange={(e) => onSetTitle(e.target.value)}
                  placeholder="请输入标题"
                  className="h-9 text-sm"
                />
              </div>

              <div>
                <FieldLabel>摘要</FieldLabel>
                <Textarea
                  value={summary}
                  onChange={(e) => onSetSummary(e.target.value)}
                  rows={3}
                  placeholder="用于前台列表展示"
                  className="resize-none text-sm leading-relaxed"
                />
              </div>

              <div>
                <FieldLabel>分类</FieldLabel>
                <Input
                  value={categoryPath}
                  list={categoryListId}
                  onChange={(e) => onSetCategoryPath(e.target.value)}
                  placeholder="选择或输入，例如：竞赛/CSP/基础"
                  className="h-9 text-sm"
                />
                <datalist id={categoryListId}>
                  {categoryOptions.map((c) => (
                    <option key={c.path} value={c.path} />
                  ))}
                </datalist>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onOpenCategoryManage}
                    size="sm"
                    className="gap-1.5"
                  >
                    <Settings className="h-3.5 w-3.5" /> 管理分类
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onAddCategory}
                    size="sm"
                    className="gap-1.5"
                  >
                    <Plus className="h-3.5 w-3.5" /> 添加
                  </Button>
                </div>
              </div>

              <div className="flex h-9 items-center justify-between rounded-md border border-border-secondary bg-[var(--ws-color-workspace-muted)] px-3">
                <span className="text-xs font-medium text-text-secondary">发布状态</span>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-text-tertiary">
                    {published ? "已发布" : "未发布"}
                  </span>
                  <Switch aria-label="笔记发布状态" checked={published} onCheckedChange={onSetPublished} />
                </div>
              </div>

              <div>
                <FieldLabel>样式</FieldLabel>
                <div className="flex gap-2">
                  <Select
                    value={styleKey || "__none__"}
                    onValueChange={(v) => onSetStyleKey(v === "__none__" ? "" : v)}
                  >
                    <SelectTrigger className="h-9 flex-1 text-sm">
                      <SelectValue placeholder="选择样式" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">默认样式</SelectItem>
                      {mergedStyleOptions.map((k) => (
                        <SelectItem key={k} value={k}>
                          {k}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onOpenStyleEditor}
                    className="h-9 w-9 shrink-0 p-0"
                    aria-label="编辑样式"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-border-secondary pt-2.5 text-xs">
                <span className="text-text-tertiary">编译状态</span>
                {compiledAt ? (
                  <Badge variant="info" className="font-normal">
                    已编译
                  </Badge>
                ) : (
                  <Badge variant="neutral" className="font-normal">
                    未编译
                  </Badge>
                )}
              </div>
            </PanelSection>

            <PanelSection title="写作偏好">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-text-tertiary">快捷保存</span>
                <kbd className="rounded border border-border-secondary bg-[var(--ws-color-workspace-muted)] px-1.5 py-0.5 font-mono text-xs text-text-secondary">
                  Ctrl/⌘ + Enter
                </kbd>
              </div>
              <div className="flex h-9 items-center justify-between rounded-md border border-border-secondary bg-[var(--ws-color-workspace-muted)] px-3">
                <span className="text-xs text-text-secondary">保存后自动刷新预览</span>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-text-tertiary">
                    {autoPreview ? "开" : "关"}
                  </span>
                  <Switch aria-label="自动预览" checked={autoPreview} onCheckedChange={onSetAutoPreview} />
                </div>
              </div>
            </PanelSection>

            <PanelSection
              title="图片 / 资源"
              extra={
                <span className="text-xs tabular-nums text-text-tertiary">
                  {(assets || []).length} 个
                </span>
              }
            >
              <div>
                <FieldLabel>上传到目录</FieldLabel>
                <Input
                  value={assetPrefix}
                  onChange={(e) => onSetAssetPrefix(e.target.value)}
                  placeholder="images"
                  className="h-9 font-mono text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onUploadClick}
                  disabled={submitting}
                  className="gap-1.5"
                >
                  <Upload className="h-3.5 w-3.5" /> 上传资源
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onRefreshAssets}
                  disabled={submitting || !noteId}
                  className="gap-1.5"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> 刷新列表
                </Button>
                <input
                  id="typst-asset-upload"
                  name="typst-asset-upload"
                  aria-label="上传资源"
                  ref={assetInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => onUploadFiles(e.target.files)}
                />
              </div>

              <Input
                value={assetSearch}
                onChange={(e) => onSetAssetSearch(e.target.value)}
                placeholder="搜索资源路径…"
                className="h-8 text-xs"
              />

              <div className="max-h-56 overflow-y-auto rounded-md border border-border-secondary bg-surface divide-y divide-border-secondary">
                {assetsShown.length === 0 ? (
                  <div className="px-3 py-4 text-center text-xs text-text-tertiary">
                    暂无资源
                  </div>
                ) : (
                  assetsShown.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-mono text-xs text-text-base" title={a.path}>
                          {a.path}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-text-tertiary">
                          <span className="truncate">{a.mime}</span>
                          <span className="font-mono tabular-nums">
                            {formatBytes(a.size_bytes)}
                            {a.uploaded_by_id ? ` · u${a.uploaded_by_id}` : ""}
                          </span>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`删除 ${a.path}`}
                        className="h-7 w-7 shrink-0 p-0 text-text-tertiary hover:bg-error-soft hover:text-destructive"
                        onClick={() => onDeleteAsset(a)}
                        disabled={!noteId}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </PanelSection>
          </div>
        )}
      </aside>
    </TooltipProvider>
  );
}
