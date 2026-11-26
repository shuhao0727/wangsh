/**
 * 使用记录面板 — 搜索栏 + 结果区上下文导出栏 + AdminTablePanel（无外框表格 + 底部固定分页）
 * 使用 TanStack Query hooks 替代手动 useState/useEffect 数据获取
 */

import { showMessage } from "@/lib/toast";
import React, { useCallback, useMemo, useState } from "react";
import {
  type ColumnDef,
  type RowSelectionState,
  type Updater,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import dayjs from "dayjs";
import { Download, Loader2 } from "lucide-react";

import SearchBar from "./SearchBar";
import DetailModal from "./DetailModal";
import { getAgentDataColumns } from "./columns";
import { PREVIEW_USAGE_RECORDS } from "./usageRecordPreview";
import { AdminTablePanel } from "@components/Admin";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { DataTable, DataTablePagination } from "@/components/ui/data-table";

import type { AgentUsageData, SearchFilterParams } from "@services/znt/types";
import { agentDataApi } from "@services/agents";
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from "@/constants/tableDefaults";
import { useAgentDataList } from "@hooks/queries/useAgentDataQuery";
import { cn } from "@/lib/utils";

const UsageRecordPanel: React.FC<{
  onFilterChange?: (params: SearchFilterParams) => void;
}> = ({ onFilterChange }) => {
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [exportLoading, setExportLoading] = useState(false);
  const [searchParams, setSearchParams] = useState<SearchFilterParams>({
    page: 1,
    page_size: DEFAULT_PAGE_SIZE,
  });
  const [detailVisible, setDetailVisible] = useState(false);
  const [currentRecord, setCurrentRecord] = useState<AgentUsageData | null>(null);

  // TanStack Query — 数据查询
  const {
    data: agentListData,
    isLoading,
    isError,
    isSuccess,
    isFetching,
    refetch,
  } = useAgentDataList({
    searchParams,
    page: currentPage,
    pageSize,
  });

  const apiItems = useMemo(() => agentListData?.items ?? [], [agentListData?.items]);
  const hasActiveFilters = Object.entries(searchParams).some(
    ([key, value]) =>
      !["page", "page_size"].includes(key) &&
      value != null &&
      String(value).trim() !== "",
  );
  const isPreviewData =
    import.meta.env.DEV &&
    isSuccess &&
    !isFetching &&
    apiItems.length === 0 &&
    currentPage === 1 &&
    !hasActiveFilters;
  const data = useMemo(
    () => (isPreviewData ? PREVIEW_USAGE_RECORDS : apiItems),
    [apiItems, isPreviewData],
  );
  const total = isPreviewData
    ? PREVIEW_USAGE_RECORDS.length
    : (agentListData?.total ?? 0);

  const selectedRecords = useMemo(() => {
    if (isPreviewData || selectedRowKeys.length === 0) return [];
    const selectedSet = new Set(selectedRowKeys.map(String));
    return data.filter((record) => selectedSet.has(String(record.id)));
  }, [data, isPreviewData, selectedRowKeys]);

  const rowSelection = useMemo<RowSelectionState>(
    () =>
      Object.fromEntries(
        selectedRecords.map((record) => [String(record.id), true]),
      ),
    [selectedRecords],
  );

  const handleRowSelectionChange = useCallback(
    (updater: Updater<RowSelectionState>) => {
      const nextSelection =
        typeof updater === "function" ? updater(rowSelection) : updater;
      const nextKeys = Object.keys(nextSelection)
        .filter((key) => nextSelection[key])
        .map((key) => Number(key));
      setSelectedRowKeys(nextKeys);
    },
    [rowSelection],
  );

  const columns = useMemo(
    () =>
      getAgentDataColumns((record) => {
        setCurrentRecord(record);
        setDetailVisible(true);
      }),
    [],
  );

  const handleSearch = (params: SearchFilterParams) => {
    setSelectedRowKeys([]);
    setSearchParams({ ...params, page: 1, page_size: pageSize });
    setCurrentPage(1);
    onFilterChange?.(params);
  };

  const handleReset = () => {
    setSelectedRowKeys([]);
    setSearchParams({ page: 1, page_size: pageSize });
    setCurrentPage(1);
    onFilterChange?.({});
  };

  const handlePageChange = (page: number, size?: number) => {
    setSelectedRowKeys([]);
    setCurrentPage(page);
    if (size) setPageSize(size);
    setSearchParams((prev) => ({ ...prev, page, page_size: size || pageSize }));
  };

  const handleExportSelected = async () => {
    const sessionIds = selectedRecords
      .map((r) => r.session_id)
      .filter((s): s is string => Boolean(s));
    if (!sessionIds.length) {
      showMessage.warning("请先勾选要导出的会话");
      return;
    }
    try {
      setExportLoading(true);
      const res = await agentDataApi.exportSelectedConversations(sessionIds);
      if (!res.success) {
        showMessage.error(res.message || "导出失败");
        return;
      }
      const url = window.URL.createObjectURL(res.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = `conversations_${dayjs().format("YYYYMMDD_HHmmss")}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      showMessage.success("已导出");
    } catch {
      showMessage.error("导出失败");
    } finally {
      setExportLoading(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const tableColumns = useMemo<ColumnDef<AgentUsageData>[]>(
    () => [
      {
        id: "select",
        header: ({ table: tableInstance }) => (
          <div className="flex items-center justify-center">
            <Checkbox
              checked={
                tableInstance.getIsAllPageRowsSelected() ||
                (tableInstance.getIsSomePageRowsSelected()
                  ? "indeterminate"
                  : false)
              }
              disabled={isPreviewData}
              onCheckedChange={(checked) => {
                tableInstance.toggleAllPageRowsSelected(checked === true);
              }}
              aria-label={
                isPreviewData ? "开发预览记录不可导出" : "选择当前页全部记录"
              }
            />
          </div>
        ),
        cell: ({ row }) => (
          <div className="flex items-center justify-center">
            <Checkbox
              checked={row.getIsSelected()}
              disabled={isPreviewData}
              onCheckedChange={(checked) => {
                row.toggleSelected(checked === true);
              }}
              aria-label={`选择记录 ${row.original.id}`}
            />
          </div>
        ),
        size: 44,
        meta: { headerClassName: "w-11", cellClassName: "w-11 align-middle" },
      },
      ...columns.map((column, index): ColumnDef<AgentUsageData> => {
        const isActionColumn = column.key === "action";
        const isCenteredColumn = column.key === "response_time";
        const isFlexColumn = column.size === 0;
        const dataIndex =
          "dataIndex" in column
            ? (column.dataIndex as keyof AgentUsageData | undefined)
            : undefined;
        return {
          id: String(column.key || dataIndex || index),
          header: isActionColumn
            ? () => <div className="text-right">{column.title}</div>
            : isCenteredColumn
              ? () => <div className="text-center">{column.title}</div>
              : column.title,
          size: typeof column.size === "number" ? column.size : undefined,
          minSize: isFlexColumn ? 0 : undefined,
          meta: {
            headerClassName: isActionColumn
              ? "whitespace-nowrap text-right"
              : isCenteredColumn
                ? "whitespace-nowrap text-center"
                : "whitespace-nowrap",
            cellClassName: isActionColumn
              ? "align-middle text-right"
              : isCenteredColumn
                ? "align-middle text-center"
                : "align-middle",
          },
          cell: (context) => {
            const value = dataIndex ? context.row.original[dataIndex] : undefined;
            const renderFn = column.render as
              | ((
                  val: unknown,
                  record: AgentUsageData,
                  rowIndex: number,
                ) => React.ReactNode)
              | undefined;
            const cell =
              typeof renderFn === "function"
                ? renderFn(value, context.row.original, context.row.index)
                : (value as React.ReactNode);
            return cell ?? "—";
          },
        };
      }),
    ],
    [columns, isPreviewData],
  );

  const table = useReactTable({
    data,
    columns: tableColumns,
    state: { rowSelection },
    getRowId: (row) => String(row.id),
    enableRowSelection: !isPreviewData,
    onRowSelectionChange: handleRowSelectionChange,
    getCoreRowModel: getCoreRowModel(),
  });

  const filterToolbar = (
    <>
      {isPreviewData ? (
        <div className="mb-2.5 rounded-sm bg-surface-2 px-3 py-1.5 text-xs text-text-secondary">
          当前显示开发预览记录，仅用于检查详情排版，不会写入真实数据。
        </div>
      ) : null}
      <SearchBar
        className={cn(selectedRecords.length > 0 && "!mb-2")}
        searchParams={searchParams}
        onSearch={handleSearch}
        onReset={handleReset}
      />
      {selectedRecords.length > 0 ? (
        <div
          role="region"
          aria-label="批量操作栏"
          className="mb-2.5 flex flex-none flex-wrap items-center justify-between gap-2.5 rounded-[var(--ws-radius-sm)] bg-primary-soft px-3.5 py-2 text-sm"
        >
          <div className="flex items-center gap-2 text-text-base">
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 font-mono text-xs font-semibold tabular-nums text-primary-foreground">
              {selectedRecords.length}
            </span>
            <span className="font-medium">
              已选择 {selectedRecords.length} 条记录
            </span>
            <span className="text-xs text-text-tertiary">（当前页）</span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-[var(--ws-control-height-sm)] px-2.5 text-sm text-text-secondary hover:bg-surface hover:text-text-base"
              onClick={() => setSelectedRowKeys([])}
              disabled={exportLoading}
            >
              取消选择
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportSelected}
              disabled={exportLoading}
              aria-label={exportLoading ? "正在导出选中会话" : "导出选中会话"}
              title={exportLoading ? "正在导出选中会话" : "导出选中会话"}
              className="h-[var(--ws-control-height-sm)] border-[var(--ws-color-primary-light)] bg-surface px-3 font-mono text-sm tabular-nums text-primary hover:border-primary hover:bg-surface hover:text-primary-hover"
            >
              {exportLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              导出选中 ({selectedRecords.length})
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AdminTablePanel
        ariaLabel="使用记录列表"
        filters={filterToolbar}
        loading={isLoading}
        error={isError}
        errorDescription="请求未能完成，请稍后重试。"
        onRetry={() => void refetch()}
        noResults={!isLoading && !isError && data.length === 0 && hasActiveFilters}
        noResultsDescription="可以调整筛选条件或关键词。"
        isEmpty={!isLoading && !isError && data.length === 0 && !hasActiveFilters}
        emptyDescription="等待学生使用智能体后即可查看。"
        pagination={
          total > 0 ? (
            <DataTablePagination
              currentPage={currentPage}
              totalPages={totalPages}
              total={total}
              pageSize={pageSize}
              pageSizeOptions={[...PAGE_SIZE_OPTIONS]}
              onPageChange={handlePageChange}
            />
          ) : undefined
        }
      >
        <DataTable
          table={table}
          tableClassName="w-full min-w-[58rem] table-fixed"
          getRowClassName={() => "group"}
        />
      </AdminTablePanel>

      <DetailModal
        visible={detailVisible}
        record={currentRecord}
        onClose={() => setDetailVisible(false)}
      />
    </div>
  );
};

export default UsageRecordPanel;
