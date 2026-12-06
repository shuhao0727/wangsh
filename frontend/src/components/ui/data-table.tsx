import * as React from "react"
import { flexRender, type Row, type Table as TanStackTable } from "@tanstack/react-table"
import { ChevronLeft, ChevronRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { cn } from "@/lib/utils"
import { SproutSeedlingIllustration } from "@/features/woodland/WoodlandIllustrations"
import { densityStyles, TABLE_MIN_WIDTH_PRESETS, type TableDensity } from "./tableDefaults"

type DataTableProps<TData> = {
  table: TanStackTable<TData>
  className?: string
  style?: React.CSSProperties
  tableClassName?: string
  tableWrapperClassName?: string
  tableScrollContainer?: boolean
  emptyState?: React.ReactNode
  /** 加载状态：true 时用骨架行替代正文 */
  loading?: boolean
  /** 骨架行数，默认 5 */
  loadingRows?: number
  getRowClassName?: (row: Row<TData>) => string | undefined
  onRowClick?: (row: Row<TData>) => void
  /** 表格密度预设 */
  density?: TableDensity
  /** 表格最小宽度，避免横滚时布局崩塌 */
  minWidthPreset?: keyof typeof TABLE_MIN_WIDTH_PRESETS
  /** 表头吸顶 */
  stickyHeader?: boolean
}

type DataTableColumnMeta = {
  className?: string
  headerClassName?: string
  cellClassName?: string
}

const getColumnMeta = (meta: unknown): DataTableColumnMeta | undefined => {
  return meta as DataTableColumnMeta | undefined
}

const getHeaderClassName = (meta: unknown) => {
  const columnMeta = getColumnMeta(meta)
  return columnMeta?.headerClassName ?? columnMeta?.className
}

const getCellClassName = (meta: unknown) => {
  const columnMeta = getColumnMeta(meta)
  return columnMeta?.cellClassName ?? columnMeta?.className
}

const defaultEmptyState = (
  <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center text-sm text-text-tertiary">
    <SproutSeedlingIllustration className="h-12 w-12" />
    <span>暂无数据</span>
  </div>
)

function DataTable<TData>({
  table,
  className,
  style,
  tableClassName,
  tableWrapperClassName,
  tableScrollContainer = true,
  emptyState = defaultEmptyState,
  loading = false,
  loadingRows = 5,
  getRowClassName,
  onRowClick,
  density = "default",
  minWidthPreset,
  stickyHeader = false,
}: DataTableProps<TData>) {
  const headerGroups = table.getHeaderGroups()
  const rows = table.getRowModel().rows
  const columnCount = table.getVisibleLeafColumns().length || 1

  return (
    <div
      className={cn(
        !stickyHeader && "overflow-hidden",
        "ws-data-table rounded-md border border-border",
        minWidthPreset && TABLE_MIN_WIDTH_PRESETS[minWidthPreset],
        className,
      )}
      style={style}
    >
      <Table
        className={cn(
          tableClassName,
          densityStyles[density],
          stickyHeader && "[&_thead]:sticky [&_thead]:top-0 [&_thead]:z-10 [&_thead_th]:bg-background",
        )}
        wrapperClassName={tableWrapperClassName}
        scrollContainer={tableScrollContainer}
      >
        <TableHeader>
          {headerGroups.map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <TableHead
                  key={header.id}
                  className={cn(getHeaderClassName(header.column.columnDef.meta))}
                  style={{
                    width: header.getSize() > 0 ? header.getSize() : undefined,
                  }}
                >
                  {header.isPlaceholder
                    ? null
                    : flexRender(header.column.columnDef.header, header.getContext())}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {loading ? (
            Array.from({ length: loadingRows }).map((_, idx) => (
              <TableRow key={`skeleton-${idx}`} aria-hidden="true">
                {Array.from({ length: columnCount }).map((__, cIdx) => (
                  <TableCell key={`skeleton-cell-${idx}-${cIdx}`}>
                    <Skeleton className="h-4 w-full max-w-[220px]" />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : rows.length ? (
            rows.map((row) => (
              <TableRow
                key={row.id}
                data-state={row.getIsSelected() ? "selected" : undefined}
                className={cn(getRowClassName?.(row))}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
              >
                {row.getVisibleCells().map((cell) => {
                  return (
                    <TableCell
                      key={cell.id}
                      className={cn(getCellClassName(cell.column.columnDef.meta))}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  )
                })}
              </TableRow>
            ))
          ) : (
            <TableRow className="data-table-empty-row">
              <TableCell colSpan={columnCount}>{emptyState}</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  )
}

type DataTablePaginationProps = {
  currentPage: number
  totalPages: number
  total: number
  pageSize: number
  pageSizeOptions?: number[]
  onPageChange: (page: number, pageSize?: number) => void
  className?: string
}

function DataTablePagination({
  currentPage,
  totalPages,
  total,
  pageSize,
  pageSizeOptions = [10, 20, 50, 100],
  onPageChange,
  className,
}: DataTablePaginationProps) {
  const displayTotalPages = Math.max(1, totalPages)

  const changePage = React.useCallback(
    (nextPage: number, nextPageSize?: number) => {
      const normalizedPageSize = nextPageSize ?? pageSize
      if (!Number.isFinite(normalizedPageSize) || normalizedPageSize <= 0) return
      const normalizedTotalPages = Math.max(1, Math.ceil(total / normalizedPageSize))
      const normalizedPage = Math.min(Math.max(1, nextPage), normalizedTotalPages)
      if (normalizedPage === currentPage && normalizedPageSize === pageSize) return
      onPageChange(normalizedPage, normalizedPageSize === pageSize ? undefined : normalizedPageSize)
    },
    [currentPage, pageSize, total, onPageChange],
  )

  const createClickPageHandler = React.useCallback(
    (nextPage: number) =>
      (event: React.MouseEvent<HTMLButtonElement>) => {
        event.preventDefault()
        event.stopPropagation()
        changePage(nextPage)
      },
    [changePage],
  )

  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-3 text-sm text-text-secondary w-full", className)}>
      <span className="whitespace-nowrap text-xs text-text-tertiary tabular-nums">
        共 <strong className="font-mono font-semibold text-text-secondary">{total}</strong> 条记录
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={String(pageSize)} onValueChange={(value) => changePage(1, Number(value))}>
          <SelectTrigger className="h-[var(--ws-control-height-sm)] w-[5.75rem] border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-2.5 text-xs text-text-base" aria-label="每页条数">
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            {pageSizeOptions.map((size) => (
              <SelectItem key={size} value={String(size)}>
                {size} / 页
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="inline-flex items-center gap-1">
          <Button
            variant="outline"
            size="sm"
            className="h-[var(--ws-control-height-sm)] gap-1 px-2 text-xs text-text-secondary hover:text-primary"
            disabled={currentPage <= 1}
            onClick={createClickPageHandler(currentPage - 1)}
            aria-label="上一页"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            上一页
          </Button>
          <span className="inline-flex h-[var(--ws-control-height-sm)] min-w-[3.5rem] items-center justify-center rounded-sm bg-[var(--ws-color-surface-2)] px-2 font-mono text-xs font-medium text-text-base tabular-nums">
            {currentPage} / {displayTotalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            className="h-[var(--ws-control-height-sm)] gap-1 px-2 text-xs text-text-secondary hover:text-primary"
            disabled={currentPage >= displayTotalPages}
            onClick={createClickPageHandler(currentPage + 1)}
            aria-label="下一页"
          >
            下一页
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  )
}

export { DataTable, DataTablePagination }
