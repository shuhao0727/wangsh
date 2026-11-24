import React, { useCallback, useEffect, useState } from "react";
import { BookOpen, Eye, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { showMessage } from "@/lib/toast";
import { itExamApi, type KnowledgePointItem } from "@/services/it/exam";
import { extractErrorMessage, renderSafeHtml } from "@/pages/ITTechnology/itExam/utils";

const KnowledgePointsTab: React.FC = () => {
  const [items, setItems] = useState<KnowledgePointItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);

  const [moduleName, setModuleName] = useState("");
  const [title, setTitle] = useState("");
  const [summaryMd, setSummaryMd] = useState("");
  const [sortOrder, setSortOrder] = useState(0);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await itExamApi.listAdminKnowledgePoints();
      const list = res.items || [];
      setItems(list);
      if (list.length > 0 && selectedId === null) {
        const first = list[0];
        setSelectedId(first.id);
        setModuleName(first.module_name);
        setTitle(first.title);
        setSummaryMd(first.summary_md);
        setSortOrder(first.sort_order);
      }
    } catch (err) {
      showMessage.error(extractErrorMessage(err, "加载常考知识点失败"));
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const handleSelect = (kp: KnowledgePointItem) => {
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
      <div className="py-12 text-center text-xs text-text-tertiary">
        加载常考知识点目录...
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="lg:col-span-4 lg:border-r lg:border-border-secondary lg:pr-4 space-y-1">
        <div className="px-2 pb-1 text-xs font-semibold text-text-secondary">
          全部常考知识点（{items.length} 个模块）
        </div>
        {items.map((kp) => {
          const active = kp.id === selectedId;
          return (
            <button
              key={kp.id}
              type="button"
              onClick={() => handleSelect(kp)}
              className={
                "flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs transition-colors " +
                (active
                  ? "bg-[var(--ws-color-primary-soft)] font-semibold text-primary"
                  : "text-text-secondary hover:bg-[var(--ws-color-workspace-muted)]")
              }
            >
              <span className="inline-flex min-w-0 items-center gap-2">
                <BookOpen className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{kp.module_name}</span>
              </span>
              <span className="shrink-0 text-text-tertiary">{kp.question_count ?? 0} 题</span>
            </button>
          );
        })}
      </div>

      <div className="lg:col-span-8 space-y-3">
        {selectedId !== null ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-secondary pb-2.5">
              <h3 className="text-sm font-semibold text-text-base">编辑考点总结</h3>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => setPreviewMode((v) => !v)}>
                  <Eye className="mr-1.5 h-3.5 w-3.5" />
                  {previewMode ? "返回编辑" : "效果预览"}
                </Button>
                <Button size="sm" disabled={saving} onClick={() => void handleSave()}>
                  {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1.5 h-3.5 w-3.5" />}
                  保存更改
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs">
              <div className="space-y-1">
                <label className="text-text-secondary">模块显示名称</label>
                <Input className="h-8 text-xs" value={moduleName} onChange={(e) => setModuleName(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-text-secondary">匹配题库关键词</label>
                <Input className="h-8 text-xs" value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-text-secondary">排序权重</label>
                <Input
                  type="number"
                  className="h-8 text-xs"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(Number(e.target.value))}
                />
              </div>
            </div>

            {previewMode ? (
              <div
                className="it-exam-rich-html min-h-72 rounded-lg bg-[var(--ws-color-workspace-muted)] p-4 text-sm"
                dangerouslySetInnerHTML={{ __html: renderSafeHtml(summaryMd) }}
              />
            ) : (
              <Textarea
                rows={16}
                className="font-mono text-xs leading-relaxed"
                value={summaryMd}
                onChange={(e) => setSummaryMd(e.target.value)}
              />
            )}
          </>
        ) : (
          <div className="py-12 text-center text-xs text-text-tertiary">请选择左侧知识点模块</div>
        )}
      </div>
    </div>
  );
};

export default KnowledgePointsTab;
