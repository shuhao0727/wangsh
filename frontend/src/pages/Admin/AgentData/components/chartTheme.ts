/**
 * 学情分析图表配色（Canvas 渲染器专用）。
 *
 * ECharts 在这里用默认 Canvas 渲染器，`var(--ws-color-*)` 传进去不生效
 * （fillStyle 赋值失败会静默变黑），所以必须先用 `@/lib/cssTokens` 解析成具体色值。
 * 镜像值与 index.css 的一致性由 `cssTokens.contract.test.ts` 守住。
 */
import { alphaColor, parseColor, readChartPalette } from "@/lib/cssTokens";

/** C1 固定字阶下限：图表内所有坐标轴、图例与数据标签不得小于 12px。 */
export const AGENT_CHART_FONT_SIZE = 12;

/** 多系列区分色：按 COLORS.md 约定一律取自 --ws-tag-* palette，不新增硬编码色。 */
const beamPalette = (tags: ReturnType<typeof readChartPalette>["tags"]): string[] => [
  tags.teal,
  tags.indigo,
  tags.sky,
  tags.amber,
  tags.pink,
  tags.blue,
  tags.green,
  tags.red,
  tags.purple,
  tags.orange,
];

export const getAgentChartTheme = () => {
  const palette = readChartPalette();
  const { primary, accent, warning, danger, border, surface } = palette;

  return {
    textBase: palette.text,
    textSecondary: palette.textSecondary,
    textMuted: palette.textTertiary,
    surface,
    surfaceElevated: alphaColor(surface, 0.96),
    surfaceAlt: palette.surfaceAlt,
    border,
    grid: alphaColor(border, 0.55),
    laneLine: alphaColor(primary, 0.28),
    laneLineMuted: alphaColor(border, 0.55),
    teacher: warning,
    teacherSoft: alphaColor(warning, 0.35),
    burst: danger,
    burstGlow: alphaColor(danger, 0.45),
    burstSoft: alphaColor(danger, 0.08),
    burstBorder: alphaColor(danger, 0.38),
    uncovered: warning,
    uncoveredBorder: danger,
    uncoveredSoft: alphaColor(danger, 0.14),
    uncoveredShadow: alphaColor(danger, 0.3),
    primary,
    accent,
    info: palette.info,
    primarySoft: palette.primarySoft,
    primaryBand: alphaColor(primary, 0.07),
    primaryBrush: alphaColor(primary, 0.08),
    beamColors: beamPalette(palette.tags),
  };
};

export type AgentChartTheme = ReturnType<typeof getAgentChartTheme>;

/** 克制柔化的多系列填充色（用于柱状图等大面积色块，避免高饱和刺眼）。 */
export const getRestrainedSeriesColors = (theme: AgentChartTheme): string[] =>
  theme.beamColors.map((color) => alphaColor(color, 0.84));

/** 统一 ECharts Tooltip 视觉配置（12px 字阶 + 净白浮层 + 发丝边框）。 */
export const getAgentChartTooltipStyle = (theme: AgentChartTheme) => ({
  backgroundColor: theme.surfaceElevated,
  borderColor: theme.border,
  borderWidth: 1,
  textStyle: { color: theme.textBase, fontSize: AGENT_CHART_FONT_SIZE },
});

/** 统一 ECharts 坐标轴标签与分割线视觉配置（保证 >= 12px）。 */
export const getAgentChartAxisStyle = (theme: AgentChartTheme) => ({
  axisLine: { lineStyle: { color: theme.border } },
  axisTick: { show: false },
  axisLabel: { color: theme.textSecondary, fontSize: AGENT_CHART_FONT_SIZE },
  splitLine: { lineStyle: { color: theme.grid, type: "dashed" as const } },
});

/** 组件内需要“白色描边”时用它，避免硬编码 #fff。 */
export const chartSurfaceStroke = (): string => readChartPalette().surface;

/** 校验工具：确保某值已是具体色（用于把 option 交给 Canvas 前自检）。 */
export const isConcreteChartColor = (value: string): boolean => parseColor(value) !== null;
