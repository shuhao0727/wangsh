import React, { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, Eye, Loader2, RefreshCw, Save } from "lucide-react";
import EmptyState from "@/components/Common/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { showMessage } from "@/lib/toast";
import { itExamApi, type KnowledgePointItem } from "@/services/it/exam";
import { extractErrorMessage, renderSafeHtml } from "@/pages/ITTechnology/itExam/utils";

const KnowledgePointsTab: React.FC = () => {
  const [items, setItems] = useState<KnowledgePointItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selectedIdRef = useRef<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);

  const [moduleName, setModuleName] = useState("");
  const [title, setTitle] = useState("");
  const [summaryMd, setSummaryMd] = useState("");
  const [sortOrder, setSortOrder] = useState(0);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await itExamApi.listAdminKnowledgePoints();
      const list = res.items || [];
      setItems(list);
      if (list.length > 0) {
        const hasPrev = selectedIdRef.current !== null && list.some((it) => it.id === selectedIdRef.current);
        setSelectedId((prev) => (prev !== null && list.some((it) => it.id === prev) ? prev : list[0].id));
        if (!hasPrev) {
          const first = list[0];
          selectedIdRef.current = first.id;
          setModuleName(first.module_name);
          setTitle(first.title);
          setSummaryMd(first.summary_md);
          setSortOrder(first.sort_order);
        }
      } else {
        selectedIdRef.current = null;
        setSelectedId(null);
      }
    } catch (err) {
      const msg = extractErrorMessage(err, "加载常考知识点失败");
      setError(msg);
      showMessage.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const handleSelect = (kp: KnowledgePointItem) => {
    selectedIdRef.current = kp.id;
    setSelectedId(kp.id);
    setModuleName(kp.module_name);
    setTitle(kp.title);
    setSummaryMd(kp.summary_md);
    setSortOrder(kp.sort_order);
    setPreviewMode(false);
  };

  const handleSave = async () => {
    if (selectedId === null) return;
    setSaving(true);
    try {
      const updated = await itExamApi.updateKnowledgePoint(selectedId, {
        module_name: moduleName.trim(),
        title: title.trim(),
        summary_md: summaryMd,
        sort_order: Number(sortOrder) || 0,
      });
      setItems((prev) => prev.map((it) => (it.id === updated.id ? { ...it, ...updated } : it)));
      showMessage.success("知识点总结已保存并同步到学生端");
    } catch (err) {
      showMessage.error(extractErrorMessage(err, "保存知识点失败"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div
        role="status"
        className="flex flex-1 items-center justify-center gap-2 py-12 text-xs text-text-tertiary"
      >
        <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
        加载常考知识点目录...
      </div>
    );
  }

  if (error && items.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <EmptyState
          variant="error"
          description={error}
          action={
            <Button variant="outline" size="sm" onClick={() => void loadList()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              重试
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 overflow-y-auto pr-0.5 lg:grid-cols-12 lg:overflow-hidden lg:pr-0">
      <div className="flex flex-col border-b border-[var(--ws-color-border-secondary)] pb-4 lg:col-span-4 lg:min-h-0 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-5">
        <div className="flex shrink-0 items-center justify-between px-2 pb-2 text-xs font-semibold text-text-secondary">
          <span>全部常考知识点</span>
          <span className="font-mono text-text-tertiary tabular-nums">{items.length} 个模块</span>
        </div>
        <div className="max-h-56 space-y-1 overflow-y-auto pr-1 lg:max-h-none lg:min-h-0 lg:flex-1">
          {items.map((kp) => {
            const active = kp.id === selectedId;
            return (
              <button
                key={kp.id}
                type="button"
                aria-current={active ? "true" : undefined}
                onClick={() => handleSelect(kp)}
                className={
                  "flex w-full items-center justify-between gap-2 rounded-sm px-3 py-2 text-left text-sm transition-colors " +
                  (active
                    ? "bg-primary-soft font-semibold text-primary"
                    : "text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base")
                }
              >
                <span className="inline-flex min-w-0 items-center gap-2">
                  <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{kp.module_name}</span>
                </span>
                <span className="shrink-0 font-mono text-xs text-text-tertiary tabular-nums">
                  {kp.question_count ?? 0} 题
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col space-y-3.5 pb-4 lg:col-span-8 lg:min-h-0 lg:pb-0">
        {selectedId !== null ? (
          <>
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-2.5">
              <h3 className="text-sm font-semibold text-text-base">编辑考点总结</h3>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-[var(--ws-control-height-sm)]"
                  onClick={() => setPreviewMode((v) => !v)}
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  {previewMode ? "返回编辑" : "效果预览"}
                </Button>
                <Button
                  size="sm"
                  className="h-[var(--ws-control-height-sm)]"
                  disabled={saving}
                  onClick={() => void handleSave()}
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  保存更改
                </Button>
              </div>
            </div>

            <div className="grid shrink-0 grid-cols-1 gap-3 text-xs sm:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="kp-module-name" className="text-text-secondary">
                  模块显示名称
                </label>
                <Input
                  id="kp-module-name"
                  className="h-[var(--ws-control-height)] text-sm"
                  value={moduleName}
                  onChange={(e) => setModuleName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="kp-title" className="text-text-secondary">
                  匹配题库关键词
                </label>
                <Input
                  id="kp-title"
                  className="h-[var(--ws-control-height)] text-sm"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="kp-sort-order" className="text-text-secondary">
                  排序权重
                </label>
                <Input
                  id="kp-sort-order"
                  type="number"
                  className="h-[var(--ws-control-height)] font-mono text-sm tabular-nums"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(Number(e.target.value))}
                />
              </div>
            </div>

            {previewMode ? (
              <div
                className="it-exam-rich-html min-h-0 flex-1 overflow-y-auto rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4 text-sm"
                dangerouslySetInnerHTML={{ __html: renderSafeHtml(summaryMd) }}
              />
            ) : (
              <Textarea
                aria-label="考点总结 Markdown 内容"
                className="min-h-[18rem] flex-1 resize-none font-mono text-xs leading-relaxed"
                value={summaryMd}
                onChange={(e) => setSummaryMd(e.target.value)}
              />
            )}
          </>
        ) : (
          <div className="py-12 text-center text-sm text-text-tertiary">请选择左侧知识点模块</div>
        )}
      </div>
    </div>
  );
};

export default KnowledgePointsTab;
