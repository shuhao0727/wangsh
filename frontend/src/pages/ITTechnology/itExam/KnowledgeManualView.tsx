import React, { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight, Code2, FileSpreadsheet, Play, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { KnowledgePointItem } from "@/services/it/exam";
import { renderSafeHtml } from "./utils";

interface KnowledgeManualViewProps {
  knowledgePoints: KnowledgePointItem[];
  highlightedKeyword?: string;
  onPracticeKnowledgePoint: (kp: KnowledgePointItem) => void;
}

type CategoryFilter = "all" | "theory" | "python" | "office";

function normalizeCategory(cat: string): "theory" | "python" | "office" {
  if (cat === "python") return "python";
  if (cat === "office") return "office";
  return "theory";
}

function getCategoryMeta(cat: string): {
  label: string;
  shortLabel: string;
  badgeClass: string;
  iconClass: string;
} {
  const kind = normalizeCategory(cat);
  if (kind === "python") {
    return {
      label: "Python 编程实操考点",
      shortLabel: "Python",
      badgeClass:
        "border-[color-mix(in_srgb,var(--ws-color-indigo)_24%,transparent)] bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)]",
      iconClass: "text-[var(--ws-color-indigo)]",
    };
  }
  if (kind === "office") {
    return {
      label: "Excel / Access 实操考点",
      shortLabel: "Office",
      badgeClass:
        "border-[color-mix(in_srgb,var(--ws-color-info)_24%,transparent)] bg-[var(--ws-color-info-soft)] text-[var(--ws-color-info)]",
      iconClass: "text-[var(--ws-color-info)]",
    };
  }
  return {
    label: "会考理论核心模块",
    shortLabel: "理论",
    badgeClass:
      "border-[color-mix(in_srgb,var(--ws-color-primary)_26%,transparent)] bg-[var(--ws-color-primary-soft)] text-primary",
    iconClass: "text-primary",
  };
}

function matchKnowledgePoint(kps: KnowledgePointItem[], rawKeyword: string): KnowledgePointItem | undefined {
  const kw = rawKeyword.trim().toLowerCase();
  if (!kw) return undefined;
  const prefix = kw.split(/[·\-—]/)[0].replace(/^\d+[.．、\s]*/, "").trim();

  const exact = kps.find((kp) => {
    const mod = kp.module_name.toLowerCase();
    const title = kp.title.toLowerCase();
    return (
      mod.includes(kw) ||
      title.includes(kw) ||
      kw.includes(mod) ||
      (title.length >= 2 && kw.includes(title)) ||
      (prefix.length >= 2 && (mod.includes(prefix) || title.includes(prefix)))
    );
  });
  if (exact) return exact;

  if (kw.includes("python")) return kps.find((kp) => kp.category === "python");
  if (kw.includes("excel") || kw.includes("wps") || kw.includes("access")) {
    return kps.find((kp) => kp.category === "office");
  }
  return undefined;
}

const KnowledgeManualView: React.FC<KnowledgeManualViewProps> = ({
  knowledgePoints,
  highlightedKeyword,
  onPracticeKnowledgePoint,
}) => {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const articlePaneRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (knowledgePoints.length > 0 && selectedId === null) {
      setSelectedId(knowledgePoints[0].id);
    }
  }, [knowledgePoints, selectedId]);

  useEffect(() => {
    if (!knowledgePoints.length || !highlightedKeyword) return;
    const hit = matchKnowledgePoint(knowledgePoints, highlightedKeyword);
    if (hit) {
      setCategoryFilter("all");
      setSearch("");
      setSelectedId(hit.id);
    }
  }, [knowledgePoints, highlightedKeyword]);

  const availableCategories = useMemo(() => {
    const present = new Set<"theory" | "python" | "office">();
    knowledgePoints.forEach((kp) => present.add(normalizeCategory(kp.category)));
    const ordered: Array<{ key: CategoryFilter; label: string }> = [{ key: "all", label: "全部" }];
    if (present.has("theory")) ordered.push({ key: "theory", label: "理论" });
    if (present.has("python")) ordered.push({ key: "python", label: "Python" });
    if (present.has("office")) ordered.push({ key: "office", label: "Office" });
    return ordered;
  }, [knowledgePoints]);

  const filtered = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return knowledgePoints.filter((kp) => {
      if (categoryFilter !== "all" && normalizeCategory(kp.category) !== categoryFilter) {
        return false;
      }
      if (!kw) return true;
      return (
        kp.module_name.toLowerCase().includes(kw) ||
        kp.title.toLowerCase().includes(kw) ||
        kp.summary_md.toLowerCase().includes(kw)
      );
    });
  }, [knowledgePoints, categoryFilter, search]);

  const activeIndex = useMemo(() => {
    if (filtered.length === 0) return -1;
    const idx = filtered.findIndex((k) => k.id === selectedId);
    return idx >= 0 ? idx : 0;
  }, [filtered, selectedId]);

  const activeKp = activeIndex >= 0 ? filtered[activeIndex] : null;
  const prevKp = activeIndex > 0 ? filtered[activeIndex - 1] : null;
  const nextKp = activeIndex >= 0 && activeIndex < filtered.length - 1 ? filtered[activeIndex + 1] : null;

  const selectChapter = (id: number) => {
    setSelectedId(id);
    articlePaneRef.current?.scrollTo({ top: 0 });
  };

  const renderCategoryIcon = (cat: string, className?: string) => {
    const meta = getCategoryMeta(cat);
    const cls = "h-3.5 w-3.5 shrink-0 " + (className || meta.iconClass);
    if (cat === "python") return <Code2 className={cls} />;
    if (cat === "office") return <FileSpreadsheet className={cls} />;
    return <BookOpen className={cls} />;
  };

  const activeCategoryMeta = activeKp ? getCategoryMeta(activeKp.category) : null;

  return (
    <div className="it-exam-split-body">
      {/* 左侧章节目录（桌面端宽度由 .it-exam-manual-sidebar 统一为 19.5rem） */}
      <aside className="it-exam-manual-sidebar gap-3 p-4">
        <div className="flex items-center justify-between gap-2 shrink-0">
          <span className="text-xs font-semibold text-text-base">考点章节目录</span>
          <span className="font-mono text-xs tabular-nums text-text-tertiary">
            {filtered.length} / {knowledgePoints.length} 章
          </span>
        </div>

        <div className="relative shrink-0">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-tertiary" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="检索知识点（如 TCP、循环）..."
            aria-label="检索知识点"
            className="h-[var(--ws-control-height)] border border-[var(--ws-color-border)] bg-surface pl-8 pr-7 text-xs shadow-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-[var(--ws-color-focus-ring)]"
          />
          {search && (
            <button
              type="button"
              aria-label="清空知识点搜索"
              onClick={() => setSearch("")}
              className="absolute right-2 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-sm text-text-tertiary transition-colors hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)]"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {availableCategories.length > 2 && (
          <div
            className={
              "grid shrink-0 gap-1 " +
              (availableCategories.length >= 4 ? "grid-cols-4" : "grid-cols-3")
            }
            role="group"
            aria-label="按类别筛选知识点"
          >
            {availableCategories.map((cat) => {
              const isSelected = categoryFilter === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => setCategoryFilter(cat.key)}
                  className={
                    "inline-flex h-[var(--ws-control-height-sm)] items-center justify-center whitespace-nowrap rounded-sm border px-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)] focus-visible:ring-offset-1 " +
                    (isSelected
                      ? "border-[color-mix(in_srgb,var(--ws-color-primary)_32%,transparent)] bg-[var(--ws-color-primary-soft)] font-semibold text-primary"
                      : "border-[var(--ws-color-border-secondary)] bg-surface text-text-secondary hover:border-[var(--ws-color-border)] hover:text-text-base")
                  }
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        )}

        <nav className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1" aria-label="常考知识点目录">
          {filtered.map((kp) => {
            const active = activeKp?.id === kp.id;
            return (
              <button
                key={kp.id}
                type="button"
                title={kp.module_name}
                aria-current={active ? "true" : undefined}
                onClick={() => selectChapter(kp.id)}
                className={
                  "flex w-full items-center justify-between gap-2.5 rounded-md border px-3 py-2.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)] " +
                  (active
                    ? "border-[color-mix(in_srgb,var(--ws-color-primary)_30%,transparent)] bg-[var(--ws-color-primary-soft)] font-semibold text-primary"
                    : "border-transparent bg-transparent text-text-secondary hover:border-[var(--ws-color-border-secondary)] hover:bg-surface hover:text-text-base")
                }
              >
                <span className="flex min-w-0 items-center gap-2">
                  {renderCategoryIcon(kp.category, active ? "text-primary" : undefined)}
                  <span className="truncate leading-snug">{kp.module_name}</span>
                </span>
                {typeof kp.question_count === "number" && kp.question_count > 0 && (
                  <span
                    className={
                      "shrink-0 rounded-sm px-1.5 py-0.5 font-mono text-xs tabular-nums " +
                      (active
                        ? "bg-surface text-primary"
                        : "bg-[var(--ws-color-surface-2)] text-text-tertiary")
                    }
                  >
                    {kp.question_count} 题
                  </span>
                )}
              </button>
            );
          })}
          {filtered.length === 0 && (
            <div className="space-y-2 py-10 text-center text-xs text-text-tertiary">
              <div>未找到相关知识点</div>
              {(search || categoryFilter !== "all") && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setCategoryFilter("all");
                  }}
                  className="text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)]"
                >
                  显示全部章节
                </button>
              )}
            </div>
          )}
        </nav>
      </aside>

      {/* 右侧考点正文阅读区（宽舒桌面阅读列 + 流式水平留白） */}
      <section ref={articlePaneRef} className="it-exam-manual-pane">
        {activeKp && activeCategoryMeta ? (
          <div className="it-exam-manual-article space-y-7">
            <header className="space-y-3 border-b border-[var(--ws-color-border-secondary)] pb-5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={
                    "inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs font-medium " +
                    activeCategoryMeta.badgeClass
                  }
                >
                  {renderCategoryIcon(activeKp.category)}
                  {activeCategoryMeta.label}
                </span>
                {typeof activeKp.question_count === "number" && activeKp.question_count > 0 && (
                  <span className="inline-flex items-center rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-mono text-xs tabular-nums text-text-secondary">
                    关联真题 {activeKp.question_count} 道
                  </span>
                )}
                <span className="font-mono text-xs tabular-nums text-text-tertiary">
                  第 {activeIndex + 1} / {filtered.length} 章
                </span>
              </div>

              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 sm:items-center">
                <div className="min-w-0 flex-1 space-y-1">
                  <h2 className="break-words text-xl font-semibold leading-snug tracking-tight text-text-base sm:text-2xl">
                    {activeKp.module_name}
                  </h2>
                  {activeKp.title && activeKp.title !== activeKp.module_name && (
                    <p className="text-sm leading-relaxed text-text-secondary">{activeKp.title}</p>
                  )}
                </div>
                <Button
                  size="sm"
                  className="h-[var(--ws-control-height)] shrink-0 px-3.5 text-xs shadow-none"
                  onClick={() => onPracticeKnowledgePoint(activeKp)}
                >
                  <Play className="mr-1.5 h-3.5 w-3.5" />
                  抽本模块专项题
                </Button>
              </div>
            </header>

            <article
              className="it-exam-rich-html it-exam-manual-prose"
              dangerouslySetInnerHTML={{ __html: renderSafeHtml(activeKp.summary_md) }}
            />

            {filtered.length > 1 && (
              <nav
                aria-label="章节切换"
                className="flex flex-col gap-3 border-t border-[var(--ws-color-border-secondary)] pt-5 sm:flex-row sm:items-center sm:justify-between"
              >
                {prevKp ? (
                  <button
                    type="button"
                    onClick={() => selectChapter(prevKp.id)}
                    className="inline-flex max-w-full items-center gap-2 rounded-md border border-[var(--ws-color-border-secondary)] bg-surface px-3.5 py-2 text-left text-xs text-text-secondary transition-colors hover:border-[var(--ws-color-border)] hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)] sm:max-w-[48%]"
                  >
                    <ChevronLeft className="h-4 w-4 shrink-0 text-text-tertiary" />
                    <span className="min-w-0 truncate">
                      <span className="mr-1.5 text-text-tertiary">上一章</span>
                      <span className="font-medium text-text-base">{prevKp.module_name}</span>
                    </span>
                  </button>
                ) : (
                  <span className="hidden sm:inline" />
                )}

                {nextKp ? (
                  <button
                    type="button"
                    onClick={() => selectChapter(nextKp.id)}
                    className="inline-flex max-w-full items-center justify-end gap-2 rounded-md border border-[var(--ws-color-border-secondary)] bg-surface px-3.5 py-2 text-right text-xs text-text-secondary transition-colors hover:border-[var(--ws-color-border)] hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)] sm:max-w-[48%]"
                  >
                    <span className="min-w-0 truncate">
                      <span className="mr-1.5 text-text-tertiary">下一章</span>
                      <span className="font-medium text-text-base">{nextKp.module_name}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-text-tertiary" />
                  </button>
                ) : (
                  <span className="hidden sm:inline" />
                )}
              </nav>
            )}
          </div>
        ) : (
          <div className="flex h-full min-h-48 items-center justify-center text-sm text-text-tertiary">
            请选择左侧知识点模块查看考点精讲
          </div>
        )}
      </section>
    </div>
  );
};

export default KnowledgeManualView;
