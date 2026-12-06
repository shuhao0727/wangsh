/**
 * Admin 列表默认宽度与密度预设（供 DataTable 读取）。
 */

const TABLE_MIN_WIDTH_PRESETS = {
  sm: "min-w-[40rem]",
  md: "min-w-[56.25rem]",
  lg: "min-w-[68.75rem]",
  xl: "min-w-[81.25rem]",
} as const;

type TableDensity = "compact" | "default" | "comfortable";

const densityStyles: Record<TableDensity, string> = {
  compact: "[&_tbody_td]:py-1.5 [&_thead_th]:h-8",
  default: "[&_tbody_td]:py-2.5 [&_thead_th]:h-[var(--ws-control-height)]",
  comfortable: "[&_tbody_td]:py-3.5 [&_thead_th]:h-12",
};

export {
  TABLE_MIN_WIDTH_PRESETS,
  densityStyles,
  type TableDensity,
};
