import React from "react";
import { useFormContext } from "react-hook-form";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  BarChart2,
  Bold,
  Clock,
  Code,
  FileCode2,
  Image,
  Italic,
  Link,
  List,
  ListOrdered,
  Pencil,
} from "lucide-react";
import LineNumberedMarkdownTextArea from "../LineNumberedMarkdownTextArea";
import type { ArticleFormValues } from "../EditForm";

type Tool = {
  icon: React.ReactNode;
  tooltip: string;
  action: () => void;
  group: "inline" | "block";
};

export type ArticleEditorViewMode = "split" | "edit" | "preview";

type Props = {
  viewMode: ArticleEditorViewMode;
  canSplit: boolean;
  onViewModeChange: (mode: ArticleEditorViewMode) => void;
};

export default function ArticleMarkdownEditorCard({
  viewMode,
  canSplit,
  onViewModeChange,
}: Props) {
  const {
    watch,
    setValue,
    formState: { errors },
  } = useFormContext<ArticleFormValues>();
  const content = watch("content") || "";

  const insertText = (text: string) => {
    const textarea = document.getElementById("article-content-textarea") as HTMLTextAreaElement | null;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const next = content.substring(0, start) + text + content.substring(end);
    setValue("content", next, { shouldDirty: true, shouldValidate: true });
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + text.length, start + text.length);
    }, 0);
  };

  const formatTools: Tool[] = [
    { icon: <Bold className="h-3.5 w-3.5" />, tooltip: "粗体", action: () => insertText("**粗体文字**"), group: "inline" },
    { icon: <Italic className="h-3.5 w-3.5" />, tooltip: "斜体", action: () => insertText("*斜体文字*"), group: "inline" },
    { icon: <Code className="h-3.5 w-3.5" />, tooltip: "行内代码", action: () => insertText("`代码`"), group: "inline" },
    { icon: <Link className="h-3.5 w-3.5" />, tooltip: "链接", action: () => insertText("[链接文字](https://)"), group: "inline" },
    { icon: <ListOrdered className="h-3.5 w-3.5" />, tooltip: "有序列表", action: () => insertText("1. 列表项"), group: "block" },
    { icon: <List className="h-3.5 w-3.5" />, tooltip: "无序列表", action: () => insertText("- 列表项"), group: "block" },
    { icon: <Image className="h-3.5 w-3.5" />, tooltip: "图片", action: () => insertText("![图片描述](图片链接)"), group: "block" },
  ];

  const inlineTools = formatTools.filter((t) => t.group === "inline");
  const blockTools = formatTools.filter((t) => t.group === "block");

  const modeOptions: Array<{
    value: ArticleEditorViewMode;
    label: string;
    visible: boolean;
  }> = [
    { value: "split", label: "分屏", visible: canSplit },
    { value: "edit", label: "编辑", visible: true },
    { value: "preview", label: "预览", visible: true },
  ];

  const lineCount = Math.max(1, content.split("\n").length);
  const estimatedMinutes = Math.max(1, Math.ceil(content.length / 500));

  return (
    <div className="article-editor-card">
      <div className="article-editor-toolbar">
        <div className="flex shrink-0 items-center gap-1.5 pr-2 border-r border-border-secondary">
          <Pencil className="h-3.5 w-3.5 text-primary" />
          <span className="text-xs font-semibold text-text-base">编辑</span>
        </div>

        <div className="flex min-w-0 items-center gap-0.5">
          {inlineTools.map((tool) => (
            <Tooltip key={tool.tooltip}>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={tool.tooltip}
                  onClick={tool.action}
                  className="h-7 w-7 shrink-0 p-0 text-text-secondary hover:bg-surface hover:text-text-base"
                >
                  {tool.icon}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{tool.tooltip}</TooltipContent>
            </Tooltip>
          ))}
          <span aria-hidden="true" className="mx-1 h-3.5 w-px shrink-0 bg-[var(--ws-color-border-secondary)]" />
          {blockTools.map((tool) => (
            <Tooltip key={tool.tooltip}>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={tool.tooltip}
                  onClick={tool.action}
                  className="h-7 w-7 shrink-0 p-0 text-text-secondary hover:bg-surface hover:text-text-base"
                >
                  {tool.icon}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{tool.tooltip}</TooltipContent>
            </Tooltip>
          ))}
        </div>

        <div className="flex-1" />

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
      </div>

      <div className="article-editor-body">
        <LineNumberedMarkdownTextArea
          id="article-content-textarea"
          value={content}
          placeholder="请输入文章内容，支持 Markdown 格式…"
          onChange={(next) =>
            setValue("content", next, { shouldDirty: true, shouldValidate: true })
          }
        />
        {errors.content?.message ? (
          <div
            role="alert"
            className="shrink-0 border-t border-[color-mix(in_srgb,var(--ws-color-error)_20%,transparent)] border-l-2 border-l-destructive bg-error-soft px-3 py-1.5 text-xs text-destructive"
          >
            {String(errors.content.message)}
          </div>
        ) : null}
      </div>

      <div className="article-editor-footer">
        <span className="inline-flex items-center gap-1.5 text-xs text-text-tertiary">
          <FileCode2 className="h-3.5 w-3.5 text-text-tertiary" />
          Markdown
        </span>
        <span className="inline-flex items-center gap-1 border-l border-border-secondary pl-3 text-xs tabular-nums text-text-secondary">
          <BarChart2 className="h-3.5 w-3.5 text-primary" />
          {lineCount} 行 · {content.length} 字
        </span>
        <span className="inline-flex items-center gap-1 border-l border-border-secondary pl-3 text-xs tabular-nums text-text-secondary">
          <Clock className="h-3.5 w-3.5 text-success" />
          预计 {estimatedMinutes} 分钟阅读
        </span>
      </div>
    </div>
  );
}
