import {
  columnSizingFeature,
  columnVisibilityFeature,
  flexRender,
  rowSelectionFeature,
  tableFeatures,
  useTable,
  type CellData,
  type ColumnDef as TanStackColumnDef,
  type ReactTable,
  type Row as TanStackRow,
  type RowData,
  type RowSelectionState,
  type Table as TanStackTable,
  type TableOptions,
  type Updater,
} from "@tanstack/react-table";

export type DataTableColumnMeta = {
  className?: string;
  headerClassName?: string;
  cellClassName?: string;
};

export const appTableFeatures = tableFeatures({
  columnSizingFeature,
  columnVisibilityFeature,
  rowSelectionFeature,
  columnMeta: {} as DataTableColumnMeta,
});

export type AppTableFeatures = typeof appTableFeatures;
export type ColumnDef<TData extends RowData, TValue extends CellData = CellData> =
  TanStackColumnDef<AppTableFeatures, TData, TValue>;
export type AppTable<TData extends RowData> =
  | TanStackTable<AppTableFeatures, TData>
  | ReactTable<AppTableFeatures, TData>;
export type AppRow<TData extends RowData> = TanStackRow<AppTableFeatures, TData>;

/**
 * 项目统一的 TanStack Table v9 实例入口：按需注册列宽、列显隐与行选择特性。
 */
export function useAppTable<TData extends RowData>(
  options: Omit<TableOptions<AppTableFeatures, TData>, "features">,
): ReactTable<AppTableFeatures, TData> {
  return useTable({
    ...options,
    features: appTableFeatures,
  });
}

export { flexRender };
export type { RowData, RowSelectionState, Updater };
