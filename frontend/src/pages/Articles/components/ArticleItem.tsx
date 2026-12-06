import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  Binary,
  BookOpen,
  Code2,
  FileText,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import dayjs from "dayjs";
import { Badge } from "@/components/ui/badge";
import { stripMarkdownPreview } from "@/utils/stripMarkdownPreview";
import { readStorageJson, writeStorageJson } from "@/utils/safeStorage";
import type { ArticleWithRelations } from "@services";

export type CategoryToneKey = "indigo" | "info" | "violet" | "warning" | "success";

export interface CategoryVisual {
  tone: CategoryToneKey;
  badgeVariant: CategoryToneKey;
  dotClassName: string;
  iconBoxClassName: string;
}

export interface CategoryLike {
  slug?: string | null;
  name?: string | null;
}

const CATEGORY_VISUALS: Record<CategoryToneKey, CategoryVisual> = {
  indigo: {
    tone: "indigo",
    badgeVariant: "indigo",
    dotClassName: "bg-[var(--ws-color-indigo)]",
    iconBoxClassName:
      "bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--ws-color-indigo)_20%,transparent)]",
  },
  info: {
    tone: "info",
    badgeVariant: "info",
    dotClassName: "bg-[var(--ws-color-info)]",
    iconBoxClassName:
      "bg-[var(--ws-color-info-soft)] text-[var(--ws-color-info)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--ws-color-info)_20%,transparent)]",
  },
  violet: {
    tone: "violet",
    badgeVariant: "violet",
    dotClassName: "bg-[var(--ws-color-violet)]",
    iconBoxClassName:
      "bg-[var(--ws-color-violet-soft)] text-[var(--ws-color-violet)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--ws-color-violet)_20%,transparent)]",
  },
  warning: {
    tone: "warning",
    badgeVariant: "warning",
    dotClassName: "bg-[var(--ws-color-warning)]",
    iconBoxClassName:
      "bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--ws-color-warning)_22%,transparent)]",
  },
  success: {
    tone: "success",
    badgeVariant: "success",
    dotClassName: "bg-[var(--ws-color-success)]",
    iconBoxClassName:
      "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--ws-color-success)_20%,transparent)]",
  },
};

const CATEGORY_ICON_MAP: Record<CategoryToneKey | "primary", LucideIcon> = {
  info: Code2,
  violet: Sparkles,
  indigo: Binary,
  warning: BookOpen,
  success: FileText,
  primary: FileText,
};

const CATEGORY_TONE_ORDER: readonly CategoryToneKey[] = [
  "indigo",
  "info",
  "violet",
  "warning",
  "success",
];

const CATEGORY_SEMANTIC_RULES: ReadonlyArray<{
  tone: CategoryToneKey;
  pattern: RegExp;
}> = [
  {
    tone: "indigo",
    pattern: /(^|[\s_-])oi([\s_-]|$)|信息学|竞赛|算法|algorithm|csp|noip|informatics/i,
  },
  {
    tone: "info",
    pattern: /python|实验|编程|代码|lab|code|dev|开发|工具|技术|tech/i,
  },
  {
    tone: "violet",
    pattern: /(^|[\s_-])ai([\s_-]|$)|智能|模型|prompt|agent|大模型|专题|topic|llm/i,
  },
  {
    tone: "warning",
    pattern: /lecture|讲义|课堂|教案|课程|笔记|note|guide|教程|tutorial|复盘/i,
  },
  {
    tone: "success",
    pattern: /other|general|default|notice|公告|通知|其他|其它|综合|分享|随笔|实践|项目/i,
  },
];

const hashCategoryKey = (input: string): number => {
  let hash = 5381;
  for (let i = 0; i < input.length; i += 1) {
    hash = ((hash << 5) + hash + input.charCodeAt(i)) >>> 0;
  }
  return hash;
};

export interface CategoryToneOption {
  key: CategoryToneKey;
  label: string;
  swatchClassName: string;
}

// eslint-disable-next-line react-refresh/only-export-components
export const CATEGORY_TONE_OPTIONS: readonly CategoryToneOption[] = [
  { key: "indigo", label: "靛蓝", swatchClassName: "bg-[var(--ws-color-indigo)]" },
  { key: "info", label: "天青", swatchClassName: "bg-[var(--ws-color-info)]" },
  { key: "violet", label: "紫罗兰", swatchClassName: "bg-[var(--ws-color-violet)]" },
  { key: "warning", label: "暖琥珀", swatchClassName: "bg-[var(--ws-color-warning)]" },
  { key: "success", label: "玉露青", swatchClassName: "bg-[var(--ws-color-success)]" },
];

const CATEGORY_TONES_STORAGE_KEY = "ws_article_category_tones_v1";
const CATEGORY_TONES_EVENT = "ws:article-category-tones-change";

const isValidToneKey = (value: unknown): value is CategoryToneKey =>
  value === "indigo" ||
  value === "info" ||
  value === "violet" ||
  value === "warning" ||
  value === "success";

// eslint-disable-next-line react-refresh/only-export-components
export const readCategoryCustomTones = (): Record<string, CategoryToneKey> => {
  const parsed = readStorageJson<Record<string, unknown> | null>(CATEGORY_TONES_STORAGE_KEY, null);
  if (!parsed || typeof parsed !== "object") return {};
  const clean: Record<string, CategoryToneKey> = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (isValidToneKey(v)) clean[k] = v;
  }
  return clean;
};

// eslint-disable-next-line react-refresh/only-export-components
export const getCategoryCustomTone = (
  category?: CategoryLike | null,
): CategoryToneKey | null => {
  const slug = String(category?.slug || "").trim().toLowerCase();
  const name = String(category?.name || "").trim().toLowerCase();
  if (!slug && !name) return null;
  const map = readCategoryCustomTones();
  if (slug && map[slug]) return map[slug];
  if (name && map[name]) return map[name];
  return null;
};

// eslint-disable-next-line react-refresh/only-export-components
export const setCategoryCustomTone = (
  category: CategoryLike,
  tone: CategoryToneKey | null,
  previousCategory?: CategoryLike | null,
): void => {
  const map = readCategoryCustomTones();
  const prevSlug = String(previousCategory?.slug || "").trim().toLowerCase();
  const prevName = String(previousCategory?.name || "").trim().toLowerCase();
  const slug = String(category.slug || "").trim().toLowerCase();
  const name = String(category.name || "").trim().toLowerCase();

  if (prevSlug && prevSlug !== slug) delete map[prevSlug];
  if (prevName && prevName !== name) delete map[prevName];

  const primaryKey = slug || name;
  if (!primaryKey) return;
  if (tone) {
    map[primaryKey] = tone;
    if (name && name !== primaryKey) delete map[name];
  } else {
    delete map[primaryKey];
    if (slug) delete map[slug];
    if (name) delete map[name];
  }
  writeStorageJson(CATEGORY_TONES_STORAGE_KEY, map);
  window.dispatchEvent(new CustomEvent(CATEGORY_TONES_EVENT));
};

// eslint-disable-next-line react-refresh/only-export-components
export const useCategoryToneVersion = (): number => {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === CATEGORY_TONES_STORAGE_KEY) bump();
    };
    window.addEventListener(CATEGORY_TONES_EVENT, bump);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CATEGORY_TONES_EVENT, bump);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return version;
};

// eslint-disable-next-line react-refresh/only-export-components
export const getCategoryVisualByTone = (tone: CategoryToneKey): CategoryVisual =>
  CATEGORY_VISUALS[tone];

// eslint-disable-next-line react-refresh/only-export-components
export const getAutoCategoryVisual = (category?: CategoryLike | null): CategoryVisual => {
  const slug = String(category?.slug || "").trim().toLowerCase();
  const name = String(category?.name || "").trim().toLowerCase();
  const combined = `${slug} ${name}`.trim();

  if (!combined) {
    return CATEGORY_VISUALS.success;
  }

  for (const rule of CATEGORY_SEMANTIC_RULES) {
    if (rule.pattern.test(combined)) {
      return CATEGORY_VISUALS[rule.tone];
    }
  }

  const stableKey = slug || name;
  const tone = CATEGORY_TONE_ORDER[hashCategoryKey(stableKey) % CATEGORY_TONE_ORDER.length];
  return CATEGORY_VISUALS[tone];
};

// eslint-disable-next-line react-refresh/only-export-components
export const getCategoryVisual = (category?: CategoryLike | null): CategoryVisual => {
  const customTone = getCategoryCustomTone(category);
  if (customTone) {
    return CATEGORY_VISUALS[customTone];
  }
  return getAutoCategoryVisual(category);
};

const ArticleItem: React.FC<{ article: ArticleWithRelations }> = ({ article }) => {
  useCategoryToneVersion();
  const categoryVisual = article.category ? getCategoryVisual(article.category) : null;
  const itemTone: CategoryToneKey | "primary" = categoryVisual?.tone ?? "primary";
  const CategoryIcon = CATEGORY_ICON_MAP[itemTone];

  const titleText = article.title?.trim() || "未命名文章";
  const authorName =
    article.author?.full_name?.trim() || article.author?.username?.trim() || "";

  const cleanSummary = useMemo(() => {
    const fromSummary = stripMarkdownPreview(article.summary);
    if (fromSummary) return fromSummary;
    const contentSnippet = article.content ? article.content.slice(0, 600) : "";
    return stripMarkdownPreview(contentSnippet);
  }, [article.summary, article.content]);

  const primaryTimestamp = article.published_at || article.created_at || "";
  const createdDate = primaryTimestamp ? dayjs(primaryTimestamp) : null;
  const createdDay = createdDate?.isValid() ? createdDate.format("YYYY-MM-DD") : "";
  const createdFull = createdDate?.isValid() ? createdDate.format("YYYY-MM-DD HH:mm") : "";

  const updatedDate = article.updated_at ? dayjs(article.updated_at) : null;
  const updatedDay = updatedDate?.isValid() ? updatedDate.format("YYYY-MM-DD") : "";
  const showUpdatedDay = Boolean(updatedDay && createdDay && updatedDay !== createdDay);
  const updatedFull = updatedDate?.isValid() ? updatedDate.format("YYYY-MM-DD HH:mm") : "";

  const hasViewCount =
    typeof article.view_count === "number" && Number.isFinite(article.view_count);

  const createdTitleParts: string[] = [];
  if (createdFull) {
    createdTitleParts.push(`发布于 ${createdFull}`);
  }
  if (showUpdatedDay && updatedFull) {
    createdTitleParts.push(`更新于 ${updatedFull}`);
  }
  if (hasViewCount) {
    createdTitleParts.push(`阅读 ${article.view_count} 次`);
  }
  const createdTitle = createdTitleParts.join(" · ");

  const metaEntries: Array<{
    key: string;
    node: React.ReactNode;
  }> = [];

  if (createdDay) {
    metaEntries.push({
      key: "created",
      node: (
        <time
          className="meta-item font-mono tabular-nums"
          dateTime={primaryTimestamp}
          title={createdTitle || undefined}
        >
          {createdDay}
        </time>
      ),
    });
  }

  if (authorName) {
    metaEntries.push({
      key: "author",
      node: (
        <span className="meta-item meta-item--author" title={authorName}>
          {authorName}
        </span>
      ),
    });
  }

  const hasCategoryBadge = Boolean(article.category?.name && categoryVisual);

  return (
    <Link
      className="article-item-row"
      data-tone={itemTone}
      to={`/articles/${article.slug}`}
    >
      <span className="article-item-icon" aria-hidden="true">
        <CategoryIcon />
      </span>

      <div className="article-item-body">
        <div className="article-row-head">
          <h2 className="article-card-title" title={titleText}>
            {titleText}
          </h2>

          {hasCategoryBadge && article.category && categoryVisual ? (
            <Badge
              variant={categoryVisual.badgeVariant}
              data-tone={categoryVisual.tone}
              className="article-card-category"
            >
              <span
                className={`article-card-category-dot ${categoryVisual.dotClassName}`}
                aria-hidden="true"
              />
              <span className="article-card-category-label">{article.category.name}</span>
            </Badge>
          ) : null}
        </div>

        <div className="article-row-foot">
          {cleanSummary ? (
            <p className="article-card-summary" title={cleanSummary}>
              {cleanSummary}
            </p>
          ) : (
            <p className="article-card-summary article-card-summary--empty">暂无摘要</p>
          )}

          <div className="article-row-aside">
            {metaEntries.length > 0 ? (
              <div className="article-card-meta">
                {metaEntries.map((entry, index) => (
                  <span key={entry.key} className="article-meta-entry">
                    {index > 0 ? (
                      <span className="article-meta-sep" aria-hidden="true">
                        ·
                      </span>
                    ) : null}
                    {entry.node}
                  </span>
                ))}
              </div>
            ) : null}

            <span className="article-card-action" aria-hidden="true">
              <span className="article-card-action-label">阅读</span>
              <ArrowUpRight className="article-card-arrow" />
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
};

export default React.memo(ArticleItem);
