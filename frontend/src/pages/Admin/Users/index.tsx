/**
 * 用户管理主页面
 * 使用自定义Hook和组件架构
 */

import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  type ColumnDef,
  type RowSelectionState,
  type Updater,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable, DataTablePagination } from "@/components/ui/data-table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";

import { useUsers } from "./hooks/useUsers";
import { useUsersStats } from "@hooks/queries/useUsersQuery";
import { getUserColumns } from "./columns";
import UserForm from "./components/UserForm";
import UserDetailModal from "./components/UserDetailModal";
import ImportResultDialog from "./components/ImportResultDialog";
import type { UserImportResult } from "@services/users";
import {
  formatUserSecondaryId,
  getRoleMeta,
  ROLE_ORDER,
  roleOptions,
  statusOptions,
} from "./data";
import type { User } from "./types";
import { AdminPage, AdminTablePanel, AdminFilterBar } from "@components/Admin";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import { PAGE_SIZE_OPTIONS } from "@/constants/tableDefaults";
import { cn } from "@/lib/utils";

const AdminUsers: React.FC = () => {
  const { state, actions, closeForm, closeDetail, listError, refetch } = useUsers();
  const { data: stats } = useUsersStats();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null);
  const [batchDeleteTargets, setBatchDeleteTargets] = useState<User[]>([]);
  const [importResult, setImportResult] = useState<UserImportResult | null>(null);
  const {
    handleEdit,
    handleView,
    setSelectedRowKeys,
  } = actions;

  const handleDeleteRequest = useCallback((id: number) => setDeleteTarget(id), []);

  const baseColumns = useMemo(
    () =>
      getUserColumns({
        handleEdit,
        handleDelete: handleDeleteRequest,
        handleView,
      }),
    [handleEdit, handleView, handleDeleteRequest],
  );

  const selectedUsers = useMemo(() => {
    const selectedIds = new Set(state.selectedRowKeys);
    return state.users.filter((user) => selectedIds.has(user.id));
  }, [state.selectedRowKeys, state.users]);
  const rowSelection = useMemo<RowSelectionState>(() =>
    Object.fromEntries(selectedUsers.map((user) => [String(user.id), true])),
    [selectedUsers],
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
    [setSelectedRowKeys, rowSelection],
  );

  const columns = useMemo<ColumnDef<User>[]>(
    () => [
      {
        id: "select",
        header: ({ table }) => (
          <div className="flex items-center justify-center">
            <Checkbox
              aria-label="选择当前页全部用户"
              disabled={state.loading}
              checked={
                table.getIsAllPageRowsSelected() ||
                (table.getIsSomePageRowsSelected() ? "indeterminate" : false)
              }
              onCheckedChange={(checked) =>
                table.toggleAllPageRowsSelected(checked === true)
              }
            />
          </div>
        ),
        cell: ({ row }) => (
          <div className="flex items-center justify-center">
            <Checkbox
              aria-label={`选择用户 ${row.original.full_name}`}
              disabled={state.loading}
              checked={row.getIsSelected()}
              onCheckedChange={(checked) => row.toggleSelected(checked === true)}
            />
          </div>
        ),
        enableSorting: false,
        enableHiding: false,
        size: 44,
        meta: { className: "w-11 align-middle" },
      },
      ...baseColumns,
    ],
    [baseColumns, state.loading],
  );

  const table = useReactTable({
    data: state.users,
    columns,
    state: { rowSelection },
    getRowId: (row) => String(row.id),
    enableRowSelection: true,
    onRowSelectionChange: handleRowSelectionChange,
    getCoreRowModel: getCoreRowModel(),
  });

  const totalPages = Math.max(1, Math.ceil(state.total / state.pageSize));
  const hasFilterCriteria =
    Boolean(state.searchKeyword.trim()) ||
    state.roleFilter !== undefined ||
    state.statusFilter !== undefined;
  const hasActiveFilters = hasFilterCriteria || state.selectedRowKeys.length > 0;

  const roleStatEntries = useMemo(() => {
    if (!stats?.by_role) return [];
    const seen = new Set<string>();
    const entries: Array<{ role: string; label: string; count: number }> = [];
    for (const role of ROLE_ORDER) {
      if (typeof stats.by_role[role] === "number") {
        seen.add(role);
        entries.push({
          role,
          label: getRoleMeta(role).shortLabel,
          count: stats.by_role[role],
        });
      }
    }
    for (const [role, count] of Object.entries(stats.by_role)) {
      if (!seen.has(role) && typeof count === "number") {
        entries.push({
          role,
          label: getRoleMeta(role).shortLabel,
          count,
        });
      }
    }
    return entries;
  }, [stats?.by_role]);

  const hasValidStats = Boolean(stats && typeof stats.total === "number");
  const inactiveCount = stats?.inactive ?? 0;

  const workspaceToolbar = (
    <>
      {hasValidStats && stats ? (
        <dl className="ws-c1-stat-inline m-0 text-sm" aria-label="用户统计概览">
          <div className="ws-c1-stat-chip !items-center">
            <span
              className="grid h-6 w-6 place-content-center rounded-sm bg-primary-soft text-primary"
              aria-hidden="true"
            >
              <Users className="h-3.5 w-3.5" />
            </span>
            <dt>总用户</dt>
            <dd className="m-0">
              <strong className="!text-primary">{stats.total.toLocaleString("zh-CN")}</strong>
            </dd>
          </div>

          <div className="ws-c1-stat-chip !items-center">
            <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
            <dt>活跃</dt>
            <dd className="m-0">
              <strong>{(stats.active ?? 0).toLocaleString("zh-CN")}</strong>
            </dd>
          </div>

          <div className="ws-c1-stat-chip !items-center">
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                inactiveCount > 0 ? "bg-error" : "bg-text-tertiary opacity-40",
              )}
              aria-hidden="true"
            />
            <dt>停用</dt>
            <dd className="m-0">
              <strong className={inactiveCount > 0 ? "!text-error" : "!text-[var(--ws-color-text-tertiary)]"}>
                {inactiveCount.toLocaleString("zh-CN")}
              </strong>
            </dd>
          </div>

          {roleStatEntries.length > 0 ? (
            <>
              <span
                className="hidden h-3.5 w-px bg-[var(--ws-color-border)] sm:inline-block"
                aria-hidden="true"
              />
              {roleStatEntries.map(({ role, label, count }) => (
                <div key={role} className="ws-c1-stat-chip !items-center">
                  <span
                    className={cn("h-1.5 w-1.5 rounded-full", getRoleMeta(role).dotClassName)}
                    aria-hidden="true"
                  />
                  <dt>{label}</dt>
                  <dd className="m-0">
                    <strong>{count.toLocaleString("zh-CN")}</strong>
                  </dd>
                </div>
              ))}
            </>
          ) : null}
        </dl>
      ) : null}

      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        accept=".xlsx,.csv,.txt"
        onChange={async (e) => {
          const input = e.currentTarget;
          const file = input.files?.[0];
          if (!file) return;
          try {
            const result = await actions.handleFileUpload(file);
            if (result?.error_count) setImportResult(result);
          } finally {
            input.value = "";
          }
        }}
      />

      <AdminFilterBar
        className={cn("flex-none", selectedUsers.length > 0 && "!mb-2.5")}
        searchSlot={
          <div className="relative w-56 sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" />
            <Input
              aria-label="搜索用户姓名、学号或用户名"
              placeholder="搜索姓名、学号或用户名"
              value={state.searchKeyword}
              className={
                state.searchKeyword
                  ? "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)] pr-8"
                  : "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)]"
              }
              onChange={(e) => actions.handleSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  actions.handleSearch((e.target as HTMLInputElement).value);
                }
              }}
            />
            {state.searchKeyword ? (
              <button
                type="button"
                aria-label="清空搜索"
                title="清空搜索"
                onClick={() => actions.handleSearch("")}
                className="absolute right-2 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-text-tertiary transition-colors hover:bg-[var(--ws-color-surface-3)] hover:text-text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-primary-light)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        }
        filterSlot={
          <>
            <Select
              value={state.roleFilter ?? "__all__"}
              onValueChange={(value) =>
                actions.handleRoleFilter(value === "__all__" ? undefined : value)
              }
            >
              <SelectTrigger
                className="h-[var(--ws-control-height)] w-32"
                aria-label="按角色筛选"
              >
                <SelectValue placeholder="角色" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__" className="text-sm">全部角色</SelectItem>
                {roleOptions.map((role) => (
                  <SelectItem key={role.value} value={role.value} className="text-sm">
                    {role.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={state.statusFilter === undefined ? "__all__" : String(state.statusFilter)}
              onValueChange={(value) => {
                if (value === "__all__") {
                  actions.handleStatusFilter(undefined);
                  return;
                }
                actions.handleStatusFilter(value === "true");
              }}
            >
              <SelectTrigger
                className="h-[var(--ws-control-height)] w-32"
                aria-label="按用户状态筛选"
              >
                <SelectValue placeholder="状态" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__" className="text-sm">全部状态</SelectItem>
                {statusOptions.map((status) => (
                  <SelectItem key={String(status.value)} value={String(status.value)} className="text-sm">
                    {status.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {hasActiveFilters ? (
              <Button
                variant="ghost"
                className="h-[var(--ws-control-height)] px-2.5 text-sm text-text-secondary hover:text-primary"
                onClick={actions.handleReset}
                aria-label="重置筛选和选择"
                title="重置筛选和选择"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                重置
              </Button>
            ) : null}
          </>
        }
        actionSlot={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="h-[var(--ws-control-height)]">
                  <Download className="h-4 w-4" />
                  模板
                  <ChevronDown className="h-3.5 w-3.5 text-text-tertiary" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem className="text-sm" onClick={() => actions.handleDownloadTemplate("xlsx")}>
                  <FileSpreadsheet className="h-4 w-4 text-primary" />
                  下载 XLSX 模板
                </DropdownMenuItem>
                <DropdownMenuItem className="text-sm" onClick={() => actions.handleDownloadTemplate("csv")}>
                  <FileText className="h-4 w-4 text-text-secondary" />
                  下载 CSV 模板
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              variant="outline"
              className="h-[var(--ws-control-height)]"
              aria-label="导入用户"
              title="导入用户"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-4 w-4" />
              导入用户
            </Button>

            <Button className="h-[var(--ws-control-height)]" onClick={actions.handleAddUser}>
              <Plus className="h-4 w-4" />
              添加用户
            </Button>
          </>
        }
      />

      {selectedUsers.length > 0 ? (
        <div
          role="region"
          aria-label="批量操作栏"
          className="mb-3 flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--ws-radius-sm)] bg-primary-soft px-4 py-2 text-sm"
        >
          <div className="flex items-center gap-2 text-text-base">
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 font-mono text-xs font-semibold tabular-nums text-primary-foreground">
              {selectedUsers.length}
            </span>
            <span className="font-medium">已选择 {selectedUsers.length} 名用户</span>
            <span className="text-xs text-[var(--ws-color-text-tertiary)]">（当前页）</span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="h-[var(--ws-control-height-sm)] px-2.5 text-sm text-text-secondary hover:bg-surface hover:text-text-base"
              onClick={() => actions.setSelectedRowKeys([])}
              disabled={state.loading}
            >
              取消选择
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setBatchDeleteTargets(selectedUsers)}
              className="h-[var(--ws-control-height-sm)] border-transparent bg-error-soft px-3 text-sm text-destructive hover:bg-destructive hover:text-destructive-foreground"
              disabled={state.loading}
            >
              <Trash2 className="h-3.5 w-3.5" />
              删除 ({selectedUsers.length})
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );

  return (
    <AdminPage scrollable={false}>
      <AdminTablePanel
        ariaLabel="用户列表"
        filters={workspaceToolbar}
        loading={state.loading}
        isEmpty={state.users.length === 0 && !hasFilterCriteria}
        noResults={state.users.length === 0 && hasFilterCriteria}
        error={listError}
        errorDescription="无法加载用户列表"
        onRetry={() => void refetch()}
        emptyDescription="暂无用户数据，可添加单个用户或使用模板批量导入"
        emptyAction={
          <Button onClick={actions.handleAddUser}>
            <Plus className="h-4 w-4" />
            添加用户
          </Button>
        }
        noResultsDescription="未找到符合筛选条件的用户，请尝试调整关键词或筛选状态"
        pagination={
          state.users.length > 0 ? (
            <DataTablePagination
              currentPage={state.currentPage}
              totalPages={totalPages}
              total={state.total}
              pageSize={state.pageSize}
              pageSizeOptions={[...PAGE_SIZE_OPTIONS]}
              onPageChange={actions.handlePageChange}
            />
          ) : undefined
        }
      >
        <DataTable
          table={table}
          tableClassName="min-w-[54rem]"
          getRowClassName={() => "group"}
        />
      </AdminTablePanel>

      <UserForm
        visible={state.formVisible}
        editingUser={state.editingUser}
        onSubmit={actions.handleFormSubmit}
        onCancel={closeForm}
      />

      <UserDetailModal
        visible={state.detailVisible}
        currentUser={state.currentUser}
        onCancel={closeDetail}
        onEdit={actions.handleEdit}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        title="确认删除"
        description={
          deleteTarget !== null
            ? `确定要删除用户【${state.users.find((u) => u.id === deleteTarget)?.full_name ?? ""}】吗？`
            : ""
        }
        confirmText="删除"
        variant="destructive"
        onConfirm={async () => {
          if (deleteTarget !== null) {
            await actions.handleDelete(deleteTarget);
            setDeleteTarget(null);
          }
        }}
      />
      <ConfirmDialog
        open={batchDeleteTargets.length > 0}
        onOpenChange={(open) => { if (!open) setBatchDeleteTargets([]); }}
        title="确认批量删除"
        description={`确定要删除以下 ${batchDeleteTargets.length} 个用户吗？此操作不可撤销。`}
        confirmText="删除"
        variant="destructive"
        loading={state.loading}
        onConfirm={() => actions.handleBatchDelete(batchDeleteTargets.map((user) => user.id))}
      >
        <ul className="m-0 max-h-48 list-none space-y-1.5 overflow-y-auto rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] p-3 text-sm">
          {batchDeleteTargets.map((user) => (
            <li
              key={user.id}
              className="flex items-center justify-between gap-3 rounded-[var(--ws-radius-sm)] bg-surface px-3 py-1.5"
            >
              <span className="truncate font-medium text-text-base">{user.full_name}</span>
              <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)]">
                {formatUserSecondaryId(user)}
              </span>
            </li>
          ))}
        </ul>
      </ConfirmDialog>
      {importResult && <ImportResultDialog result={importResult} onClose={() => setImportResult(null)} />}
    </AdminPage>
  );
};

export default AdminUsers;
