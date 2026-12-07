import type React from "react";
import type { Badge } from "@/components/ui/badge";
import { formatRgba, parseColor, readChartPalette } from "@/lib/cssTokens";
import type { StatisticsResponse } from "@services/assessment";

export const FILTER_ALL = "__all__";
export const TREND_LINE_WIDTH = 2.5;
export const CHART_AXIS_FONT_SIZE = 12;

export type RadarPick =
  | { type: "all" }
  | { type: "class"; value: string }
  | { type: "student"; value: number };

export type RadarOption = {
  label: string;
  value: string;
  group: string;
};

export type StudentDialogMeta = {
  userName: string | null;
  className: string | null;
};

export type ParsedOptionItem = { key?: string; text: string };

export const statusMap: Record<
  string,
  {
    label: string;
    variant: React.ComponentProps<typeof Badge>["variant"];
    dotClass: string;
  }
> = {
  in_progress: {
    label: "答题中",
    variant: "info",
    dotClass: "bg-[var(--ws-color-info)]",
  },
  submitted: {
    label: "已提交",
    variant: "warning",
    dotClass: "bg-warning",
  },
  graded: {
    label: "已评分",
    variant: "success",
    dotClass: "bg-success",
  },
};

export const questionTypeLabelMap: Record<string, string> = {
  choice: "选择题",
  fill: "填空题",
  short_answer: "简答题",
};

export const interpolateScoreColor = (c1: string, c2: string, t: number) => {
  const start = parseColor(c1);
  const end = parseColor(c2);
  if (!start || !end) return c1;
  return formatRgba({
    red: Math.round(start.red + (end.red - start.red) * t),
    green: Math.round(start.green + (end.green - start.green) * t),
    blue: Math.round(start.blue + (end.blue - start.blue) * t),
    alpha: start.alpha + (end.alpha - start.alpha) * t,
  });
};

export const formatDateTime = (iso: string | null | undefined): string => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${day} ${hh}:${mm}`;
};

export const formatDuration = (
  startedAt: string | null | undefined,
  submittedAt: string | null | undefined,
): string => {
  if (!startedAt || !submittedAt) return "—";
  const startMs = new Date(startedAt).getTime();
  const endMs = new Date(submittedAt).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return "—";
  const totalSec = Math.round((endMs - startMs) / 1000);
  if (totalSec < 60) return `${totalSec}秒`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) {
    return secs > 0 ? `${mins}分${String(secs).padStart(2, "0")}秒` : `${mins}分`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hours}时${String(remMins).padStart(2, "0")}分`;
};

export const parseAnswerOptions = (raw: string | null): ParsedOptionItem[] | null => {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .map((item) => ({ text: String(item ?? "").trim() }))
        .filter((item) => item.text.length > 0);
    }
    if (parsed && typeof parsed === "object") {
      return Object.entries(parsed as Record<string, unknown>)
        .map(([key, value]) => ({
          key: key.trim(),
          text: String(value ?? "").trim(),
        }))
        .filter((item) => item.text.length > 0);
    }
  } catch {
    return null;
  }
  return null;
};

export const getMasteryVisual = (rate: number) => {
  if (rate >= 80) {
    return { barClass: "bg-success", textClass: "text-success" };
  }
  if (rate >= 60) {
    return { barClass: "bg-primary", textClass: "text-primary" };
  }
  if (rate >= 40) {
    return { barClass: "bg-warning", textClass: "text-warning" };
  }
  return { barClass: "bg-destructive", textClass: "text-destructive" };
};

interface TooltipRow {
  axisValue?: string;
  marker?: string;
  seriesName?: string;
  value?: number | string | null;
}

export function buildTrendChartOption(
  trendData: StatisticsResponse["trend_data"] | null | undefined,
) {
  if (!trendData?.length) return null;
  const palette = readChartPalette();
  const counts = trendData.map((p) => p.count);
  const avgScores = trendData.map((p) => p.avg_score);
  return {
    color: [palette.primary, palette.warning],
    tooltip: {
      trigger: "axis",
      axisPointer: {
        type: "cross",
        crossStyle: { color: palette.textTertiary },
      },
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderWidth: 1,
      textStyle: { color: palette.text, fontSize: CHART_AXIS_FONT_SIZE },
      formatter: (params: TooltipRow | TooltipRow[]) => {
        const rows = Array.isArray(params) ? params : [params];
        const date = rows[0]?.axisValue ?? "";
        const lines = rows.map((row) => {
          const value =
            row.seriesName === "平均分" && row.value != null
              ? Number(row.value).toFixed(1)
              : row.value;
          return `${row.marker ?? ""}${row.seriesName ?? ""}：${value ?? "—"}`;
        });
        return [`<strong style="font-weight:500;">${date}</strong>`, ...lines].join("<br />");
      },
    },
    legend: {
      data: ["提交数", "平均分"],
      top: "top",
      left: "center",
      itemWidth: 12,
      itemHeight: 8,
      textStyle: {
        fontSize: CHART_AXIS_FONT_SIZE,
        color: palette.textSecondary,
      },
    },
    grid: {
      top: "20%",
      right: "5%",
      bottom: "8%",
      left: "3%",
      containLabel: true,
    },
    xAxis: {
      type: "category",
      data: trendData.map((p) => p.date),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: palette.border } },
      axisLabel: {
        fontSize: CHART_AXIS_FONT_SIZE,
        color: palette.textSecondary,
        hideOverlap: true,
      },
    },
    yAxis: [
      {
        type: "value",
        name: "提交数",
        nameTextStyle: {
          fontSize: CHART_AXIS_FONT_SIZE,
          color: palette.textSecondary,
        },
        minInterval: 1,
        axisLabel: {
          fontSize: CHART_AXIS_FONT_SIZE,
          color: palette.textSecondary,
        },
        axisLine: { show: false },
        splitLine: {
          lineStyle: { color: palette.borderSecondary, type: "dashed" },
        },
      },
      {
        type: "value",
        name: "平均分",
        nameTextStyle: {
          fontSize: CHART_AXIS_FONT_SIZE,
          color: palette.textSecondary,
        },
        axisLabel: {
          fontSize: CHART_AXIS_FONT_SIZE,
          color: palette.textSecondary,
        },
        axisLine: { show: false },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: "提交数",
        type: "bar",
        data: counts,
        barMaxWidth: 24,
        itemStyle: { borderRadius: [4, 4, 0, 0] },
        emphasis: { focus: "series" },
      },
      {
        name: "平均分",
        type: "line",
        yAxisIndex: 1,
        data: avgScores,
        smooth: true,
        connectNulls: true,
        symbol: "circle",
        symbolSize: 6,
        lineStyle: { width: TREND_LINE_WIDTH },
        areaStyle: { opacity: 0.08 },
        emphasis: { focus: "series" },
      },
    ],
  };
}

export function buildScoreDistributionOption(
  dist: StatisticsResponse["score_distribution"] | null | undefined,
) {
  if (!dist?.length) return null;
  const palette = readChartPalette();
  const totalBuckets = dist.length;
  const totalCount = dist.reduce((sum, bucket) => sum + bucket.count, 0);
  return {
    tooltip: {
      trigger: "axis",
      axisPointer: {
        type: "shadow",
        shadowStyle: { color: palette.hoverBg },
      },
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderWidth: 1,
      textStyle: { color: palette.text, fontSize: CHART_AXIS_FONT_SIZE },
      formatter: (params: TooltipRow | TooltipRow[]) => {
        const row = Array.isArray(params) ? params[0] : params;
        const count = Number(row?.value ?? 0);
        const percent =
          totalCount > 0 ? `${((count / totalCount) * 100).toFixed(1)}%` : "0%";
        return [
          `<strong style="font-weight:500;">${row?.axisValue ?? ""}</strong>`,
          `${row?.marker ?? ""}人数：${count}`,
          `占比：${percent}`,
        ].join("<br />");
      },
    },
    grid: {
      top: "16%",
      right: "4%",
      bottom: "8%",
      left: "3%",
      containLabel: true,
    },
    xAxis: {
      type: "category",
      data: dist.map((b) => b.range),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: palette.border } },
      axisLabel: {
        fontSize: CHART_AXIS_FONT_SIZE,
        color: palette.textSecondary,
        hideOverlap: true,
      },
    },
    yAxis: {
      type: "value",
      name: "人数",
      nameTextStyle: {
        fontSize: CHART_AXIS_FONT_SIZE,
        color: palette.textSecondary,
      },
      minInterval: 1,
      axisLabel: {
        fontSize: CHART_AXIS_FONT_SIZE,
        color: palette.textSecondary,
      },
      axisLine: { show: false },
      splitLine: {
        lineStyle: { color: palette.borderSecondary, type: "dashed" },
      },
    },
    series: [
      {
        name: "人数",
        type: "bar",
        barMaxWidth: 34,
        data: dist.map((b, idx) => {
          const ratio = totalBuckets > 1 ? idx / (totalBuckets - 1) : 0;
          const color =
            ratio < 0.5
              ? interpolateScoreColor(palette.error, palette.warning, ratio * 2)
              : interpolateScoreColor(
                  palette.warning,
                  palette.success,
                  (ratio - 0.5) * 2,
                );
          return {
            value: b.count,
            itemStyle: { color, borderRadius: [4, 4, 0, 0] },
          };
        }),
        label: {
          show: true,
          position: "top",
          color: palette.textSecondary,
          fontSize: CHART_AXIS_FONT_SIZE,
          formatter: ({ value }: { value: number }) =>
            value > 0 ? String(value) : "",
        },
        emphasis: { focus: "series" },
      },
    ],
  };
}
