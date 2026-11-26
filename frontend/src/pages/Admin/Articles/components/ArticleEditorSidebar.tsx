import React from "react";
import { Controller, useFormContext } from "react-hook-form";
import { SlidersHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { MarkdownStyleListItem } from "@services";
import type { ArticleFormValues } from "../EditForm";

type Props = {
  categories: any[];
  loading: boolean;
  styleOptions: MarkdownStyleListItem[];
  styleKey: string | null;
  onStyleKeyChange: (next: string | null) => void;
  onOpenStyleManager: () => void;
};

export default function ArticleEditorSidebar({
  categories,
  loading,
  styleOptions,
  styleKey,
  onStyleKeyChange,
  onOpenStyleManager,
}: Props) {
  const {
    control,
    register,
    watch,
    formState: { errors },
  } = useFormContext<ArticleFormValues>();
  const summary = watch("summary") || "";

  return (
    <div className="article-side-sections">
      <section className="article-side-section">
        <div className="article-side-section-title">基本信息</div>
        <div className="article-side-section-body">
          <div className="article-form-field">
            <label htmlFor="article-title" className="article-form-label">
              文章标题
            </label>
            <Input
              id="article-title"
              placeholder="请输入文章标题"
              maxLength={200}
              className="h-9 text-sm"
              {...register("title")}
            />
            {errors.title?.message ? (
              <p className="article-form-error">{String(errors.title.message)}</p>
            ) : null}
          </div>

          <div className="article-form-field">
            <label htmlFor="article-published-switch" className="article-form-label">
              发布状态
            </label>
            <Controller
              control={control}
              name="published"
              render={({ field }) => (
                <div className="flex h-9 items-center justify-between rounded-md border border-border bg-[var(--ws-color-workspace-muted)] px-3">
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={field.value ? "success" : "neutral"}
                      className="font-normal"
                    >
                      {field.value ? "已发布" : "草稿"}
                    </Badge>
                    <span className="text-xs text-text-tertiary">
                      {field.value ? "前台可见" : "仅后台可见"}
                    </span>
                  </div>
                  <Switch
                    id="article-published-switch"
                    checked={Boolean(field.value)}
                    onCheckedChange={field.onChange}
                    aria-label="发布状态"
                  />
                </div>
              )}
            />
          </div>

          <div className="article-form-field">
            <label className="article-form-label">分类</label>
            <Controller
              control={control}
              name="category_id"
              render={({ field }) => (
                <Select
                  value={field.value || "__none__"}
                  onValueChange={(v) => field.onChange(v === "__none__" ? "" : v)}
                  disabled={loading}
                >
                  <SelectTrigger className="h-9 text-sm" aria-label="文章分类">
                    <SelectValue placeholder="选择分类" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">未分类</SelectItem>
                    {categories.map((category) => (
                      <SelectItem key={category.id} value={String(category.id)}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          <div className="article-form-field">
            <div className="flex items-center justify-between">
              <label htmlFor="article-summary" className="article-form-label">
                文章摘要
              </label>
              <span className="text-xs tabular-nums text-text-tertiary">
                {summary.length}/500
              </span>
            </div>
            <Textarea
              id="article-summary"
              rows={3}
              maxLength={500}
              placeholder="留空时自动截取正文前 200 字"
              className="resize-none text-sm leading-relaxed"
              {...register("summary")}
            />
            {errors.summary?.message ? (
              <p className="article-form-error">{String(errors.summary.message)}</p>
            ) : null}
          </div>
        </div>
      </section>

      <section className="article-side-section">
        <div className="flex items-center justify-between">
          <div className="article-side-section-title">样式方案</div>
          <span className="text-xs tabular-nums text-text-tertiary">
            {styleOptions.length} 套可选
          </span>
        </div>
        <div className="article-side-section-body">
          <Controller
            control={control}
            name="style_key"
            render={({ field }) => (
              <Select
                value={(styleKey ?? field.value) || "__none__"}
                onValueChange={(v) => {
                  const next = v === "__none__" ? null : v;
                  field.onChange(next);
                  onStyleKeyChange(next);
                }}
              >
                <SelectTrigger className="h-9 text-sm" aria-label="CSS 样式方案">
                  <SelectValue placeholder="选择 CSS 样式方案" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">默认样式</SelectItem>
                  {styleOptions.map((s) => (
                    <SelectItem key={s.key} value={s.key}>
                      {s.title ? `${s.title}（${s.key}）` : s.key}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />

          <Button
            type="button"
            size="sm"
            variant="outline"
            className="w-full gap-1.5"
            onClick={onOpenStyleManager}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            管理样式
          </Button>
        </div>
      </section>
    </div>
  );
}
