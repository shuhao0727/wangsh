import React, { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Plus, X, Target, ListChecks, Brain } from "lucide-react";
import type { MLBookChapter } from "@/services/ml/books";

interface MetadataPanelProps {
  chapter: Omit<MLBookChapter, "id" | "book_id" | "created_at" | "updated_at">;
  allChapters: MLBookChapter[];
  onChange: (updated: Omit<MLBookChapter, "id" | "book_id" | "created_at" | "updated_at">) => void;
}

const DIFFICULTY_OPTIONS = [
  { value: "beginner", label: "入门" },
  { value: "intermediate", label: "进阶" },
  { value: "advanced", label: "高级" },
  { value: "expert", label: "专家" },
];

const NEW_CHAPTER_SLUG = "__new__";

/** Editable string array helper */
const StringArrayField: React.FC<{
  label: string;
  icon: React.ReactNode;
  items: string[];
  onChange: (items: string[]) => void;
  placeholder: string;
}> = ({ label, icon, items, onChange, placeholder }) => {
  const [input, setInput] = useState("");
  const add = () => {
    const value = input.trim();
    if (!value) return;
    onChange([...items, value]);
    setInput("");
  };
  return (
    <div className="space-y-1.5">
      <Label className="flex items-center gap-1 text-xs font-medium text-text-secondary">
        {icon}
        {label}
      </Label>
      {items.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {items.map((item, index) => (
            <Badge key={`${item}-${index}`} variant="secondary" className="gap-1 text-xs font-normal">
              {item}
              <button
                type="button"
                aria-label={`移除 ${item}`}
                onClick={() => onChange(items.filter((_, itemIndex) => itemIndex !== index))}
                className="ml-0.5 rounded-sm p-0.5 hover:bg-[var(--ws-color-surface-2)]"
              >
                <X className="h-2.5 w-2.5" aria-hidden="true" />
              </button>
            </Badge>
          ))}
        </div>
      )}
      <div className="flex items-center gap-1">
        <Input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && add()}
          placeholder={placeholder}
          className="h-8 text-sm"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 w-8 shrink-0 p-0"
          onClick={add}
          aria-label={`添加${label}`}
          title={`添加${label}`}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
};

export const MetadataPanel: React.FC<MetadataPanelProps> = ({ chapter, allChapters, onChange }) => {
  const patch = (partial: Partial<typeof chapter>) => onChange({ ...chapter, ...partial });
  const isNewChapter = chapter.slug === NEW_CHAPTER_SLUG;
  const prerequisiteCandidates = allChapters.filter((candidate) => candidate.slug !== chapter.slug);

  return (
    <div className="ws-book-metadata flex h-full min-h-0 flex-col bg-surface">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2.5">
        <h3 className="text-xs font-semibold text-text-base">章节设置</h3>
        <span
          className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${
            isNewChapter
              ? "bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]"
              : "bg-[var(--ws-color-surface-2)] text-text-tertiary"
          }`}
        >
          {isNewChapter ? "新建章节" : `第 ${chapter.chapter_number || 1} 章`}
        </span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-3 pb-6">

      {/* Slug */}
      <div className="space-y-1">
        <Label htmlFor="ml-book-chapter-slug" className="text-xs text-text-tertiary">Slug</Label>
        <Input
          id="ml-book-chapter-slug"
          value={isNewChapter ? "" : chapter.slug}
          onChange={(event) => patch({ slug: event.target.value })}
          disabled={isNewChapter || Boolean(chapter.slug)}
          className="h-9 text-sm font-mono"
          placeholder={isNewChapter ? "保存时按标题自动生成" : "overview"}
        />
        {isNewChapter && <p className="text-xs text-text-tertiary">保存后按标题自动生成，创建后不可修改</p>}
      </div>

      {/* Chapter Number */}
      <div className="space-y-1">
        <Label htmlFor="ml-book-chapter-number" className="text-xs text-text-tertiary">章节序号</Label>
        <Input
          id="ml-book-chapter-number"
          type="number"
          min={1}
          value={chapter.chapter_number}
          onChange={(event) => patch({ chapter_number: Math.max(1, parseInt(event.target.value) || 1) })}
          className="h-9 text-sm tabular-nums"
        />
      </div>

      {/* Title */}
      <div className="space-y-1">
        <Label htmlFor="ml-book-chapter-title" className="text-xs text-text-tertiary">标题</Label>
        <Input
          id="ml-book-chapter-title"
          value={chapter.title}
          onChange={(event) => patch({ title: event.target.value })}
          className="h-9 text-sm"
          placeholder="章节标题"
        />
      </div>

      {/* Difficulty */}
      <div className="space-y-1">
        <Label htmlFor="ml-book-chapter-difficulty" className="text-xs text-text-tertiary">难度</Label>
        <Select value={chapter.difficulty ?? "beginner"} onValueChange={(value) => patch({ difficulty: value })}>
          <SelectTrigger id="ml-book-chapter-difficulty" className="h-9 text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DIFFICULTY_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Estimated Minutes */}
      <div className="space-y-1">
        <Label htmlFor="ml-book-chapter-minutes" className="text-xs text-text-tertiary">预计时长 (分钟)</Label>
        <Input
          id="ml-book-chapter-minutes"
          type="number"
          min={1}
          value={chapter.estimated_minutes ?? 30}
          onChange={(event) => patch({ estimated_minutes: Math.max(1, parseInt(event.target.value) || 1) })}
          className="h-9 text-sm tabular-nums"
        />
      </div>

      {/* Prerequisites */}
      <div className="space-y-1">
        <Label htmlFor="ml-book-chapter-prerequisites" className="text-xs text-text-tertiary">前置章节</Label>
        <Select
          value=""
          onValueChange={(slug) => {
            if (slug && !chapter.prerequisites.includes(slug)) {
              patch({ prerequisites: [...chapter.prerequisites, slug] });
            }
          }}
        >
          <SelectTrigger id="ml-book-chapter-prerequisites" className="h-9 text-sm">
            <SelectValue placeholder={prerequisiteCandidates.length > 0 ? "选择前置章节" : "暂无可选章节"} />
          </SelectTrigger>
          <SelectContent>
            {prerequisiteCandidates.map((candidate) => (
              <SelectItem key={candidate.slug} value={candidate.slug}>
                {candidate.chapter_number}. {candidate.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {chapter.prerequisites.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {chapter.prerequisites.map((slug) => (
              <Badge
                key={slug}
                variant="outline"
                className="cursor-pointer gap-1 border-[var(--ws-color-border-secondary)] text-xs font-normal"
                onClick={() => patch({ prerequisites: chapter.prerequisites.filter((item) => item !== slug) })}
              >
                {allChapters.find((candidate) => candidate.slug === slug)?.title ?? slug}
                <X className="h-2.5 w-2.5" aria-hidden="true" />
              </Badge>
            ))}
          </div>
        )}
      </div>

      {/* Summary */}
      <div className="space-y-1">
        <Label htmlFor="ml-book-chapter-summary" className="text-xs text-text-tertiary">摘要</Label>
        <Textarea
          id="ml-book-chapter-summary"
          value={chapter.summary ?? ""}
          onChange={(event) => patch({ summary: event.target.value })}
          className="h-16 resize-none text-sm"
          placeholder="章节摘要..."
        />
      </div>

      {/* Goals */}
      <StringArrayField
        label="学习目标"
        icon={<Target className="h-3 w-3" aria-hidden="true" />}
        items={chapter.goals ?? []}
        onChange={(items) => patch({ goals: items })}
        placeholder="添加学习目标"
      />

      {/* Checklist */}
      <StringArrayField
        label="检查清单"
        icon={<ListChecks className="h-3 w-3" aria-hidden="true" />}
        items={chapter.checklist ?? []}
        onChange={(items) => patch({ checklist: items })}
        placeholder="添加检查项"
      />

      {/* Keywords */}
      <StringArrayField
        label="关键词"
        icon={<Brain className="h-3 w-3" aria-hidden="true" />}
        items={chapter.keywords ?? []}
        onChange={(items) => patch({ keywords: items })}
        placeholder="添加关键词"
      />

      {/* Enabled Toggle */}
      <div className="flex items-center justify-between gap-2 border-t border-[var(--ws-color-border-secondary)] pt-2.5">
        <Label htmlFor="ml-book-chapter-enabled" className="text-xs font-medium text-text-secondary">启用章节</Label>
        <Switch
          id="ml-book-chapter-enabled"
          checked={chapter.enabled}
          onCheckedChange={(checked) => patch({ enabled: checked })}
        />
      </div>
      </div>
    </div>
  );
};
