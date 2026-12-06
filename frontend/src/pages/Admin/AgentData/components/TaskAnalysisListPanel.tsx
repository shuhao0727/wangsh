/**
 * 任务分析列表面板 — 使用 AdminTablePanel + DataTable 统一表格风格
 */
import React, { useCallback, useEffect, useState, useMemo, useRef } from "react";
import {
  type ColumnDef,
  type RowSelectionState,
  type Updater,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable } from "@/components/ui/data-table";
import { AdminTablePanel, FloatingBulkBar } from "@components/Admin";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import {
  AlertCircle,
  Download,
  ExternalLink,
  GitCompare,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import dayjs from "dayjs";
import { agentDataApi } from "@services/znt/api";
import { showMessage } from "@/lib/toast";

type AnalysisRecord = {
  id: number;
  title: string;
  created_at: string;
  uncovered_count: number;
  theme_count?: number;
  question_count?: number;
  teacher_anchor_count?: number;
  burst_count?: number;
  chain_count?: number;
  ai_chain_node_count?: number;
};

const TaskAnalysisListPanel: React.FC<{ analysisType?: "hot" | "chains"; detailView?: string }> = ({
  analysisType,
  detailView,
}) => {
  const isChain = analysisType ? analysisType === "chains" : detailView === "beam";
  const resolvedView = detailView || (isChain ? "beam" : "timeline");
  const newAnalysisUrl = `/task-analysis/new?type=${isChain ? "chains" : "hot"}`;
  const [records, setRecords] = useState<AnalysisRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [deleteTarget, setDeleteTarget] = useState<AnalysisRecord | null>(null);
  const loadRequestRef = useRef(0);
  const scopeGenerationRef = useRef(0);

  const loadRecords = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    setLoading(true);
    setLoadError("");
    try {
      const res = isChain
        ? await agentDataApi.listChainAnalyses()
        : await agentDataApi.listHotAnalyses();
      if (!res.success) {
        throw new Error(res.message || "加载失败");
      }
      if (requestId === loadRequestRef.current) {
        setRecords(res.data as AnalysisRecord[]);
      }
    } catch (error) {
      if (requestId !== loadRequestRef.current) return;
      const detail = error instanceof Error ? error.message : "加载失败";
      const message = `分析记录加载失败：${detail}`;
      setLoadError(message);
      showMessage.error(message);
    } finally {
      if (requestId === loadRequestRef.current) {
        setLoading(false);
      }
    }
  }, [isChain]);

  useEffect(() => {
    scopeGenerationRef.current += 1;
    setSelectedIds(new Set());
    void loadRecords();
    return () => {
      scopeGenerationRef.current += 1;
      loadRequestRef.current += 1;
    };
  }, [loadRecords]);

  const executeDelete = useCallback(async (id: number) => {
    const scopeGeneration = scopeGenerationRef.current;
    try {
      const res = isChain
        ? await agentDataApi.deleteChainAnalysis(id)
        : await agentDataApi.deleteHotAnalysis(id);
      if (!res.success) {
        throw new Error(res.message || "删除失败");
      }
      showMessage.success("已删除");
      if (scopeGeneration === scopeGenerationRef.current) {
        await loadRecords();
      }
    } catch (error) {
      showMessage.error(error instanceof Error ? error.message : "删除失败");
    }
  }, [isChain, loadRecords]);

  const handleRequestDelete = useCallback((record: AnalysisRecord) => {
    setDeleteTarget(record);
  }, []);

  const handleDownload = useCallback(async (id: number) => {
    try {
      const res = isChain
        ? await agentDataApi.getChainAnalysis(id)
        : await agentDataApi.getHotAnalysis(id);
      if (!res.success) {
        throw new Error(res.message || "获取失败");
      }
      const d: any = res.data;
      const r = d.result || {};
      const lines: string[] = [];
      lines.push(`# ${d.title || "分析报告"}`);
      lines.push(`> 生成时间：${d.created_at || ""}`);
      lines.push("");
      const wc = r.word_cloud || [];
      if (wc.length > 0) { lines.push("## 热点词 Top 10"); wc.slice(0, 10).forEach((w: any) => lines.push(`- **${w.word || w.name}** (${w.count || w.value}次)`)); lines.push(""); }
      const cov = r.covered || [];
      if (cov.length > 0) { lines.push("## 任务单已覆盖"); cov.forEach((c: any) => lines.push(`- ${c.topic} (${c.count}次)`)); lines.push(""); }
      const uncov = r.uncovered || [];
      if (uncov.length > 0) { lines.push("## 学生生成性问题"); uncov.forEach((u: any) => { lines.push(`### ${u.topic} (${u.count}次)`); (u.questions || []).forEach((q: string) => lines.push(`- ${q}`)); lines.push(""); }); }
      const suggestions = r.teaching_suggestions || [];
      if (suggestions.length > 0) { lines.push("## 教学建议"); suggestions.forEach((s: any) => lines.push(`- **${s.theme}**：${s.suggestion || ""}`)); lines.push(""); }
      const md = lines.join("\n");
      const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `任务分析_${d.title || ""}_${dayjs(d.created_at).format("YYYYMMDD")}.md`; a.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      showMessage.error(error instanceof Error ? error.message : "获取失败");
    }
  }, [isChain]);

  const filtered = useMemo(
    () =>
      search.trim()
        ? records.filter((r) => r.title.toLowerCase().includes(search.toLowerCase()))
        : records,
    [records, search],
  );

  const rowSelection = useMemo<RowSelectionState>(
    () => Object.fromEntries([...selectedIds].map((id) => [String(id), true])),
    [selectedIds],
  );

  const handleRowSelectionChange = useCallback(
    (updater: Updater<RowSelectionState>) => {
      const next =
        typeof updater === "function" ? updater(rowSelection) : updater;
      setSelectedIds(
        new Set(
          Object.keys(next)
            .filter((key) => next[key])
            .map((key) => Number(key)),
        ),
      );
    },
    [rowSelection],
  );

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((r) => selectedIds.has(r.id));
  const someFilteredSelected =
    !allFilteredSelected && filtered.some((r) => selectedIds.has(r.id));

  const columns = useMemo<ColumnDef<AnalysisRecord>[]>(() => [
    {
      id: "select",
      header: () => (
        <div className="flex items-center justify-center">
          <Checkbox
            checked={
              allFilteredSelected
                ? true
                : someFilteredSelected
                  ? "indeterminate"
                  : false
            }
            onCheckedChange={(checked) => {
              setSelectedIds(checked === true ? new Set(filtered.map((r) => r.id)) : new Set());
            }}
            aria-label="选择全部"
          />
        </div>
      ),
      cell: ({ row }) => (
        <div className="flex items-center justify-center">
          <Checkbox
            checked={selectedIds.has(row.original.id)}
            onCheckedChange={(checked) => {
              const next = new Set(selectedIds);
              if (checked === true) {
                next.add(row.original.id);
              } else {
                next.delete(row.original.id);
              }
              setSelectedIds(next);
            }}
            aria-label={`选择分析记录 ${row.original.title}`}
          />
        </div>
      ),
      size: 44,
      meta: { headerClassName: "w-11", cellClassName: "w-11 align-middle" },
    },
    {
      id: "title",
      header: "标题",
      accessorKey: "title",
      size: 0,
      minSize: 0,
      meta: { headerClassName: "whitespace-nowrap", cellClassName: "align-middle" },
      cell: ({ row, getValue }) => {
        const title = getValue<string>();
        const href = `/task-analysis/${row.original.id}?view=${resolvedView}&type=${isChain ? "chains" : "hot"}`;
        return (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="block max-w-full truncate text-base font-medium leading-5 text-text-base transition-colors hover:text-primary focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title={title}
          >
            {title}
          </a>
        );
      },
    },
    {
      id: "created_at",
      header: "时间",
      accessorKey: "created_at",
      size: 120,
      meta: { headerClassName: "whitespace-nowrap", cellClassName: "align-middle" },
      cell: ({ getValue }) => {
        const rawDate = getValue<string>();
        return (
          <time
            dateTime={rawDate || undefined}
            className="whitespace-nowrap font-mono text-xs tabular-nums text-text-tertiary"
            title={rawDate ? dayjs(rawDate).format("YYYY-MM-DD HH:mm:ss") : undefined}
          >
            {rawDate ? dayjs(rawDate).format("MM-DD HH:mm") : "—"}
          </time>
        );
      },
    },
    {
      id: "discovery",
      header: "发现",
      size: 260,
      meta: { headerClassName: "whitespace-nowrap", cellClassName: "align-middle" },
      cell: ({ row }) => (
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
          <Badge
            variant={isChain ? "violet" : "warning"}
            className="shrink-0 whitespace-nowrap font-mono text-xs font-medium tabular-nums"
          >
            {isChain
              ? `${(row.original.chain_count || row.original.uncovered_count || 0).toLocaleString("zh-CN")} 条链`
              : `${(row.original.theme_count || row.original.uncovered_count || 0).toLocaleString("zh-CN")} 个主题`}
          </Badge>
          <span className="truncate font-mono text-xs tabular-nums text-text-tertiary">
            {isChain
              ? `锚点 ${(row.original.teacher_anchor_count || 0).toLocaleString("zh-CN")} · 主线 ${(row.original.ai_chain_node_count || 0).toLocaleString("zh-CN")}`
              : `${(row.original.question_count || 0).toLocaleString("zh-CN")} 个问题 · ${(row.original.burst_count || 0).toLocaleString("zh-CN")} 个爆发点`}
          </span>
        </div>
      ),
    },
    {
      id: "actions",
      header: () => <div className="text-right">操作</div>,
      size: 140,
      meta: {
        headerClassName: "whitespace-nowrap text-right",
        cellClassName: "align-middle text-right",
      },
      cell: ({ row }) => (
        <div className="inline-flex items-center justify-end gap-1 opacity-80 transition-opacity duration-150 group-hover:opacity-100 group-data-[state=selected]:opacity-100 focus-within:opacity-100">
          <a
            href={`/task-analysis/${row.original.id}?view=${resolvedView}&type=${isChain ? "chains" : "hot"}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-[var(--ws-control-height-sm)] items-center gap-1 whitespace-nowrap rounded-sm px-2 text-xs font-medium text-primary transition-colors hover:bg-primary-soft hover:text-primary-hover"
          >
            {resolvedView === "beam" ? "光束图" : "时序"}
            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
          </a>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => void handleDownload(row.original.id)}
            title="下载报告"
            aria-label="下载报告"
            className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] rounded-sm p-0 text-text-secondary hover:bg-[var(--ws-color-info-soft)] hover:text-[var(--ws-color-info)]"
          >
            <Download className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => handleRequestDelete(row.original)}
            title="删除记录"
            aria-label="删除记录"
            className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] rounded-sm p-0 text-text-secondary hover:bg-error-soft hover:text-destructive"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ], [
    allFilteredSelected,
    someFilteredSelected,
    isChain,
    resolvedView,
    filtered,
    selectedIds,
    handleRequestDelete,
    handleDownload,
  ]);

  const table = useReactTable({
    data: filtered,
    columns,
    state: { rowSelection },
    getRowId: (row) => String(row.id),
    enableRowSelection: true,
    onRowSelectionChange: handleRowSelectionChange,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        className="ws-admin-filter-bar flex flex-none flex-wrap items-center justify-between gap-2.5"
        role="toolbar"
        aria-label={isChain ? "问题链分析工具栏" : "热点问题分析工具栏"}
      >
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
          <div className="relative w-full max-w-sm" role="search" aria-label="搜索分析记录">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary"
              aria-hidden="true"
            />
            <Input
              aria-label="搜索分析记录"
              placeholder="搜索分析记录..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={
                search
                  ? "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)] pr-8 text-sm"
                  : "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)] text-sm"
              }
            />
            {search ? (
              <button
                type="button"
                aria-label="清空搜索"
                title="清空搜索"
                onClick={() => setSearch("")}
                className="absolute right-2 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-text-tertiary transition-colors hover:bg-[var(--ws-color-surface-3)] hover:text-text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
          {!loading && !loadError && records.length > 0 ? (
            <span className="whitespace-nowrap font-mono text-xs tabular-nums text-text-tertiary">
              {search.trim()
                ? `匹配 ${filtered.length.toLocaleString("zh-CN")} / ${records.length.toLocaleString("zh-CN")} 条`
                : `共 ${records.length.toLocaleString("zh-CN")} 条`}
            </span>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {selectedIds.size >= 2 ? (
            <Button
              type="button"
              variant="outline"
              className="h-[var(--ws-control-height)] border-[var(--ws-color-primary-light)] bg-primary-soft px-3.5 font-mono text-sm tabular-nums text-primary hover:border-primary hover:bg-primary-soft"
              onClick={() =>
                window.open(
                  `/task-analysis/compare?type=${isChain ? "chains" : "hot"}&ids=${[...selectedIds].join(",")}`,
                  "_blank",
                )
              }
            >
              <GitCompare className="h-4 w-4" />
              对比分析 ({selectedIds.size})
            </Button>
          ) : null}
          <Button
            type="button"
            className="h-[var(--ws-control-height)] px-4 text-sm"
            onClick={() => window.open(newAnalysisUrl, "_blank")}
          >
            <Plus className="h-4 w-4" />
            {isChain ? "新建问题链分析" : "新建热点分析"}
          </Button>
        </div>
      </div>

      {loadError ? (
        <div
          role="alert"
          className="flex flex-1 flex-col items-center justify-center gap-3 border-t border-[var(--ws-color-border-secondary)] bg-transparent p-6 text-sm text-destructive"
        >
          <AlertCircle className="h-5 w-5 text-destructive" aria-hidden="true" />
          <p className="m-0 text-center">{loadError}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="text-sm"
            onClick={() => void loadRecords()}
          >
            重新加载
          </Button>
        </div>
      ) : (
        <AdminTablePanel
          ariaLabel={isChain ? "学生问题链分析列表" : "热点问题分析列表"}
          loading={loading}
          isEmpty={!loading && records.length === 0}
          emptyDescription={isChain ? "暂无学生问题链分析记录" : "暂无热点问题分析记录"}
          noResults={!loading && records.length > 0 && filtered.length === 0}
          noResultsDescription="未找到匹配的分析记录"
        >
          <DataTable
            table={table}
            tableClassName="w-full min-w-[52rem] table-fixed"
            getRowClassName={() => "group"}
          />
        </AdminTablePanel>
      )}

      <FloatingBulkBar
        count={selectedIds.size}
        unit="条分析"
        onClear={() => setSelectedIds(new Set())}
      >
        <Button
          type="button"
          size="sm"
          className="h-7 gap-1 px-2.5 text-xs"
          disabled={selectedIds.size < 2}
          title={selectedIds.size < 2 ? "至少选择 2 条记录才能对比分析" : "打开多记录对比视图"}
          onClick={() =>
            window.open(
              `/task-analysis/compare?type=${isChain ? "chains" : "hot"}&ids=${[...selectedIds].join(",")}`,
              "_blank",
            )
          }
        >
          <GitCompare className="h-3.5 w-3.5" />
          {selectedIds.size < 2 ? "再选 1 条以对比" : `对比分析 (${selectedIds.size})`}
        </Button>
      </FloatingBulkBar>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="确认删除分析记录"
        description={`确定要删除分析记录「${deleteTarget?.title || ""}」吗？此操作不可恢复。`}
        confirmText="删除"
        variant="destructive"
        onConfirm={() => {
          const target = deleteTarget;
          setDeleteTarget(null);
          if (target) void executeDelete(target.id);
        }}
      />
    </div>
  );
};

export default TaskAnalysisListPanel;
