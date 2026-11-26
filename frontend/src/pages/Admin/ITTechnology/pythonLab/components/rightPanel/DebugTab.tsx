import React, { useMemo, useState } from "react";
import {
  type ColumnDef,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { Maximize2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import {
  getDebugCapabilityNote,
  isDebugCapabilitySupported,
  type DebugCapabilityMapV1,
} from "../../adapters/debugCapabilityMap";
import type { RunnerState } from "../../hooks/useDapRunner";

type ColumnLike = {
  title?: React.ReactNode;
  dataIndex?: string;
  key?: string;
  size?: number;
  width?: number | string;
  ellipsis?: boolean;
  render?: (value: any, record: any, index: number) => React.ReactNode;
};

const CompactDataTable: React.FC<{
  rows: any[];
  columns: ColumnLike[];
  rowKey: string;
  emptyText: string;
}> = ({ rows, columns, rowKey, emptyText }) => {
  const normalizedRows = useMemo(() => {
    const seen = new Map<string, number>();
    return rows.map((row, index) => {
      const baseKey = String(row?.[rowKey] ?? index);
      const duplicateIndex = seen.get(baseKey) ?? 0;
      seen.set(baseKey, duplicateIndex + 1);
      return {
        ...row,
        __rowKey: duplicateIndex === 0 ? baseKey : `${baseKey}__dup_${duplicateIndex}`,
      };
    });
  }, [rowKey, rows]);

  const tableColumns = useMemo<ColumnDef<any>[]>(
    () =>
      columns.map((col, index): ColumnDef<any> => ({
        id: String(col.key || col.dataIndex || index),
        header: () => <>{col.title ?? ""}</>,
        accessorFn: (row: any) => (col.dataIndex ? row?.[col.dataIndex] : row),
        size: typeof col.size === "number" ? col.size : typeof col.width === "number" ? col.width : undefined,
        meta: {
          className: col.ellipsis ? "max-w-64 truncate font-mono tabular-nums" : undefined,
        },
        cell: ({ row }) => {
          const raw = col.dataIndex ? row.original?.[col.dataIndex] : undefined;
          const rendered =
            typeof col.render === "function"
              ? col.render(raw, row.original, row.index)
              : raw;
          return rendered as React.ReactNode;
        },
      })),
    [columns],
  );

  const table = useReactTable({
    data: normalizedRows,
    columns: tableColumns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.__rowKey,
  });

  return (
    <DataTable
      table={table}
      tableClassName="text-xs tabular-nums"
      emptyState={
        <div className="flex h-12 items-center justify-center text-xs text-text-tertiary">
          {emptyText}
        </div>
      }
    />
  );
};

export function DebugTab(props: {
  runner: RunnerState;
  variableColumns: any;
  debugCapabilities?: DebugCapabilityMapV1;
  onAddWatch: (expr: string) => void;
  onRemoveWatch: (expr: string) => void;
  onExpand?: () => void;
  showExpandButton?: boolean;
}) {
  const {
    runner,
    variableColumns,
    debugCapabilities,
    onAddWatch,
    onRemoveWatch,
    onExpand,
    showExpandButton,
  } = props;

  const [watchInput, setWatchInput] = useState("");
  const variablesSupported = isDebugCapabilitySupported(debugCapabilities, "variables");
  const watchSupported = isDebugCapabilitySupported(debugCapabilities, "watch");
  const variablesNotice = getDebugCapabilityNote(debugCapabilities, "variables");
  const watchNotice = getDebugCapabilityNote(debugCapabilities, "watch");

  const changedSet = useMemo(() => new Set<string>((runner.changedVars || []).map((x) => String(x))), [runner.changedVars]);
  const enhancedVariableColumns = useMemo(
    () =>
      Array.isArray(variableColumns)
        ? variableColumns.map((c: any) => {
            const key = String(c?.key ?? "");
            const dataIndex = String(c?.dataIndex ?? "");
            if (key !== "name" && dataIndex !== "name") return c;
            const baseRender = c?.render;
            return {
              ...c,
              render: (v: any, r: any, idx: number) => {
                const name = String(r?.name ?? v ?? "");
                const changed = changedSet.has(name);
                const content = typeof baseRender === "function" ? baseRender(v, r, idx) : name;
                return changed ? <span className="font-bold text-primary">{content}</span> : content;
              },
            };
          })
        : variableColumns,
    [changedSet, variableColumns]
  );

  const watchColumns = useMemo<ColumnLike[]>(
    () => [
      { title: "表达式", dataIndex: "expr", key: "expr", size: 120 },
      { title: "值", dataIndex: "value", key: "value", ellipsis: true },
      { title: "类型", dataIndex: "type", key: "type", size: 80 },
      {
        title: "",
        key: "actions",
        size: 50,
        render: (_: any, r: { expr: string }) => (
          <Button
            variant="ghost"
            size="sm"
            aria-label={`移除表达式 ${r.expr}`}
            className="h-6 w-6 p-0 text-text-tertiary hover:bg-error-soft hover:text-destructive"
            onClick={() => onRemoveWatch(r.expr)}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        ),
      },
    ],
    [onRemoveWatch]
  );

  return (
    <div className="h-full overflow-y-auto bg-surface p-3">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-text-secondary">变量</span>
          {showExpandButton !== false ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
              onClick={onExpand}
            >
              <Maximize2 className="h-3.5 w-3.5" />
              调试器放大
            </Button>
          ) : null}
        </div>
        <CompactDataTable
          rows={Array.isArray(runner.variables) ? runner.variables : []}
          columns={Array.isArray(enhancedVariableColumns) ? (enhancedVariableColumns as ColumnLike[]) : []}
          rowKey="name"
          emptyText={variablesSupported ? "暂无变量" : "当前运行模式不提供变量面板"}
        />
        {!variablesSupported && variablesNotice ? (
          <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[color-mix(in_srgb,var(--ws-color-surface-2)_60%,transparent)] px-2.5 py-1.5 text-xs text-text-tertiary">
            {variablesNotice}
          </div>
        ) : null}
        <div className="border-t border-[var(--ws-color-border-secondary)] pt-3">
          <span className="text-xs font-semibold text-text-secondary">表达式</span>
        </div>
        <div className="flex items-center gap-2">
          <Input
            id="pythonlab-watch-expression-input"
            name="pythonlab-watch-expression-input"
            aria-label="调试表达式输入框"
            className="h-8 border-[var(--ws-color-border-secondary)] bg-surface font-mono text-xs"
            placeholder={watchSupported ? "添加表达式..." : "当前运行模式不支持监视表达式"}
            value={watchInput}
            disabled={!watchSupported}
            onChange={(e) => setWatchInput(e.target.value)}
            onKeyDown={(e) => {
              if (!watchSupported) return;
              if (e.key !== "Enter") return;
              if (watchInput.trim()) {
                onAddWatch(watchInput.trim());
                setWatchInput("");
              }
            }}
          />
          <Button
            variant="outline"
            size="sm"
            aria-label="添加监视表达式"
            className="h-8 w-8 shrink-0 p-0"
            disabled={!watchSupported}
            onClick={() => {
              if (!watchSupported) return;
              if (watchInput.trim()) {
                onAddWatch(watchInput.trim());
                setWatchInput("");
              }
            }}
          >
            <Plus className="h-4 w-4" />
          </Button>
        </div>
        {!watchSupported && watchNotice ? (
          <div className="text-xs text-text-tertiary">{watchNotice}</div>
        ) : null}
        <CompactDataTable
          rows={Array.isArray(runner.watchResults) ? runner.watchResults : []}
          columns={watchColumns as ColumnLike[]}
          rowKey="expr"
          emptyText="暂无表达式"
        />
        {!runner.watchResults.length && runner.watchExprs.length > 0 && (
          <div className="py-2 text-center text-xs text-text-tertiary">等待下次暂停时计算...</div>
        )}
      </div>
    </div>
  );
}
