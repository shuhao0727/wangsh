import React, { useEffect, useMemo, useState } from "react";
import { BookOpen, Code2, FileSpreadsheet, Play, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { KnowledgePointItem } from "@/services/it/exam";
import { renderSafeHtml } from "./utils";

interface KnowledgeManualViewProps {
  knowledgePoints: KnowledgePointItem[];
  highlightedKeyword?: string;
  onPracticeKnowledgePoint: (kp: KnowledgePointItem) => void;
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
  const [selectedId, setSelectedId] = useState<number | null>(null);

  useEffect(() => {
    if (knowledgePoints.length > 0 && selectedId === null) {
      setSelectedId(knowledgePoints[0].id);
    }
  }, [knowledgePoints, selectedId]);

  useEffect(() => {
    if (!knowledgePoints.length || !highlightedKeyword) return;
    const hit = matchKnowledgePoint(knowledgePoints, highlightedKeyword);
    if (hit) {
      setSelectedId(hit.id);
    }
  }, [knowledgePoints, highlightedKeyword]);

  const filtered = useMemo(() => {
    const kw = search.trim().toLowerCase();
    if (!kw) return knowledgePoints;
    return knowledgePoints.filter(
      (kp) =>
        kp.module_name.toLowerCase().includes(kw) ||
        kp.title.toLowerCase().includes(kw) ||
        kp.summary_md.toLowerCase().includes(kw),
    );
  }, [knowledgePoints, search]);

  const activeKp = useMemo(
    () => filtered.find((k) => k.id === selectedId) || filtered[0] || null,
    [filtered, selectedId],
  );

  const renderCategoryIcon = (cat: string) => {
    if (cat === "python") return <Code2 className="h-3.5 w-3.5 shrink-0 text-primary" />;
    if (cat === "office") return <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-primary" />;
    return <BookOpen className="h-3.5 w-3.5 shrink-0 text-primary" />;
  };

  return (
    <div className="it-exam-split-body">
      <aside className="w-full shrink-0 border-b border-border-secondary p-3 lg:w-72 lg:border-b-0 lg:border-r flex flex-col min-h-0">
        <div className="relative mb-2.5 shrink-0">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-tertiary" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="检索知识点（如 TCP、循环）..."
            className="h-8 border-0 bg-[var(--ws-color-workspace-muted)] pl-8 text-xs shadow-none"
          />
        </div>
        <nav className="flex-1 min-h-0 space-y-0.5 overflow-y-auto pr-0.5" aria-label="常考知识点目录">
          {filtered.map((kp) => {
            const active = activeKp?.id === kp.id;
            return (
              <button
                key={kp.id}
                type="button"
                onClick={() => setSelectedId(kp.id)}
                className={
                  "flex w-full items-center justify-between gap-2 rounded-md border-0 px-2.5 py-2 text-left text-xs transition-colors " +
                  (active
                    ? "bg-[var(--ws-color-primary-soft)] font-semibold text-primary"
                    : "bg-transparent text-text-secondary hover:bg-[var(--ws-color-workspace-muted)] hover:text-text-base")
                }
              >
                <span className="flex min-w-0 items-center gap-2">
                  {renderCategoryIcon(kp.category)}
                  <span className="truncate">{kp.module_name}</span>
                </span>
                {typeof kp.question_count === "number" && kp.question_count > 0 && (
                  <span className="shrink-0 text-text-tertiary">{kp.question_count} 题</span>
                )}
              </button>
            );
          })}
          {filtered.length === 0 && (
            <div className="py-8 text-center text-xs text-text-tertiary">未找到相关知识点</div>
          )}
        </nav>
      </aside>

      <section className="flex-1 min-w-0 min-h-0 overflow-y-auto p-5 sm:p-6">
        {activeKp ? (
          <div className="mx-auto max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-secondary pb-3">
              <div>
                <div className="text-xs font-medium text-primary">
                  {activeKp.category === "python"
                    ? "Python 编程实操考点"
                    : activeKp.category === "office"
                      ? "Excel / Access 实操考点"
                      : "会考理论核心模块"}
                </div>
                <h2 className="mt-0.5 text-base font-bold text-text-base">{activeKp.module_name}</h2>
              </div>
              <Button size="sm" onClick={() => onPracticeKnowledgePoint(activeKp)}>
                <Play className="mr-1.5 h-3.5 w-3.5" />
                抽本模块专项题
              </Button>
            </div>
            <article
              className="it-exam-rich-html text-sm"
              dangerouslySetInnerHTML={{ __html: renderSafeHtml(activeKp.summary_md) }}
            />
          </div>
        ) : (
          <div className="py-12 text-center text-sm text-text-tertiary">请选择左侧知识点模块查看考点精讲</div>
        )}
      </section>
    </div>
  );
};

export default KnowledgeManualView;
