/**
 * 多课时对比分析页面
 * 从 URL params 读取 ids，并行加载记录，展示对比视图
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Lightbulb,
} from "lucide-react";
import { echarts } from "@/lib/echarts";
import dayjs from "dayjs";
import { Button } from "@/components/ui/button";
import { showMessage } from "@/lib/toast";
import { agentDataApi } from "@services/znt/api";
import { escapeHtml } from "./normalize";
import {
  AGENT_CHART_FONT_SIZE,
  chartSurfaceStroke,
  getAgentChartAxisStyle,
  getAgentChartTheme,
  getAgentChartTooltipStyle,
  getRestrainedSeriesColors,
} from "./components/chartTheme";
import { navigateBackFromTaskAnalysis } from "./results/SharedResultLayout";
import TaskAnalysisStateShell from "./results/TaskAnalysisStateShell";

export type AnalysisRecord = {
  id: number;
  title: string;
  class_name?: string;
  created_at: string;
  result: any;
};

export type NormalizedAnalysisRecord = AnalysisRecord & {
  normalizedResult: any;
  compareKey: string;
};

export type SharedGenerativeTopic = {
  topic: string;
  count: number;
};

export type UniqueGenerativeTopic = {
  topic: string;
  recordTitle: string;
  recordId: number;
};

const BLOOM_KEYS = ["记忆", "理解", "应用", "分析", "评价", "创造"];
const COMPARE_LEGEND_MAX_CHARS = 24;
const DEFAULT_UNIQUE_PREVIEW_COUNT = 8;
const TIMELINE_LINE_WIDTH = 2.2;
const BLOOM_BAR_MAX_WIDTH = 44;

export const getCompareRecordFullTitle = (
  record: Pick<AnalysisRecord, "id" | "title">,
): string => String(record.title || "").trim() || `#${record.id}`;

export const formatCompareRecordTitleWithId = (
  record: Pick<AnalysisRecord, "id" | "title">,
): string => {
  const rawTitle = String(record.title || "").trim();
  return rawTitle ? `${rawTitle} #${record.id}` : `#${record.id}`;
};

export const formatCompareDate = (createdAt?: string): string => {
  if (!createdAt) return "";
  const parsed = dayjs(createdAt);
  return parsed.isValid() ? parsed.format("YYYY-MM-DD") : "";
};

export const truncateCompareText = (text: string, maxChars: number): string => {
  const normalized = String(text || "").trim();
  const chars = Array.from(normalized);
  if (chars.length <= maxChars) return normalized;
  return `${chars.slice(0, maxChars).join("")}…`;
};

export const formatBloomAxisLabel = (
  record: Pick<AnalysisRecord, "id" | "title">,
  recordCount = 2,
): string => {
  const rawTitle = String(record.title || "").trim();
  const idTag = `#${record.id}`;
  if (!rawTitle) return idTag;
  const lineChars = recordCount <= 3 ? 14 : recordCount <= 5 ? 11 : 9;
  const maxTitleChars = Math.max(4, lineChars * 2 - idTag.length - 1);
  const clippedTitle = truncateCompareText(rawTitle, maxTitleChars);
  const combined = `${clippedTitle} ${idTag}`;
  const chars = Array.from(combined);
  if (chars.length <= lineChars) return combined;
  return `${chars.slice(0, lineChars).join("")}\n${chars.slice(lineChars).join("")}`;
};

export const buildTimelineLegendNames = (
  records: Array<Pick<AnalysisRecord, "id" | "title" | "created_at">>,
  maxChars = COMPARE_LEGEND_MAX_CHARS,
): string[] => {
  const trimmedTitles = records.map((record) => String(record.title || "").trim());
  const baseNames = records.map((record, index) =>
    trimmedTitles[index] ? truncateCompareText(trimmedTitles[index], maxChars) : `#${record.id}`,
  );
  const counts = new Map<string, number>();
  baseNames.forEach((name) => counts.set(name, (counts.get(name) || 0) + 1));

  return baseNames.map((name, index) => {
    const idTag = `#${records[index].id}`;
    if (!trimmedTitles[index]) return idTag;
    if ((counts.get(name) || 0) <= 1) return `${name} ${idTag}`;
    const date = formatCompareDate(records[index].created_at);
    return date ? `${name} (${date.slice(5)}) ${idTag}` : `${name} ${idTag}`;
  });
};

const getRecordBloomDistribution = (
  record: NormalizedAnalysisRecord,
): Record<string, number> | null => {
  const direct = record.normalizedResult?.bloom;
  if (direct && typeof direct === "object" && Object.keys(direct).length > 0) {
    return direct as Record<string, number>;
  }
  const buckets = Array.isArray(record.normalizedResult?.timeline_buckets)
    ? record.normalizedResult.timeline_buckets
    : [];
  const summed: Record<string, number> = {};
  let hasBucketBloom = false;
  buckets.forEach((bucket: any) => {
    const bucketBloom = bucket?.bloom ?? bucket?.bloom_distribution;
    if (!bucketBloom || typeof bucketBloom !== "object") return;
    Object.entries(bucketBloom).forEach(([bloomKey, count]) => {
      if (typeof count === "number" && Number.isFinite(count)) {
        summed[bloomKey] = (summed[bloomKey] || 0) + count;
        hasBucketBloom = true;
      }
    });
  });
  return hasBucketBloom ? summed : null;
};

export const bloomSeriesData = (records: NormalizedAnalysisRecord[], key: string) =>
  records.map((record) => {
    const value = getRecordBloomDistribution(record)?.[key];
    // 缺失层级保持空值，不用 0 冒充“没有提问”。
    return typeof value === "number" ? value : null;
  });

export const timelineSeriesData = (records: NormalizedAnalysisRecord[]) => {
  const legendNames = buildTimelineLegendNames(records);
  return records.map((record, index) => {
    const buckets = Array.isArray(record.normalizedResult?.timeline_buckets)
      ? record.normalizedResult.timeline_buckets
      : [];
    const sortedPoints = buckets
      .map((bucket: any) => {
        const ms = Date.parse(bucket?.bucket_start);
        return Number.isFinite(ms)
          ? { ms, count: Number(bucket?.question_count) || 0 }
          : null;
      })
      .filter(
        (point: { ms: number; count: number } | null): point is { ms: number; count: number } =>
          point !== null,
      )
      .sort((a: { ms: number; count: number }, b: { ms: number; count: number }) => a.ms - b.ms);
    const seriesOrigin = sortedPoints.length > 0 ? sortedPoints[0].ms : 0;
    return {
      name: legendNames[index],
      fullTitle: formatCompareRecordTitleWithId(record),
      dateLabel: formatCompareDate(record.created_at),
      data: sortedPoints.map(
        (point: { ms: number; count: number }) =>
          [(point.ms - seriesOrigin) / 60000, point.count] as [number, number],
      ),
    };
  });
};

export const buildGenerativeComparison = (records: NormalizedAnalysisRecord[]) => {
  if (records.length < 2) {
    return {
      shared: [] as SharedGenerativeTopic[],
      unique: [] as UniqueGenerativeTopic[],
    };
  }
  const topicCount = new Map<string, number>();
  const topicFirstRecord = new Map<string, { title: string; id: number }>();

  records.forEach((record) => {
    const rawTopics = Array.isArray(record.normalizedResult?.uncovered)
      ? record.normalizedResult.uncovered
      : [];
    const uniqueTopics = [
      ...new Set<string>(
        rawTopics
          .map((item: any) => (typeof item?.topic === "string" ? item.topic.trim() : ""))
          .filter((topic: string) => topic.length > 0),
      ),
    ];
    uniqueTopics.forEach((topic) => {
      topicCount.set(topic, (topicCount.get(topic) || 0) + 1);
      if (!topicFirstRecord.has(topic)) {
        topicFirstRecord.set(topic, {
          title: getCompareRecordFullTitle(record),
          id: record.id,
        });
      }
    });
  });

  const shared: SharedGenerativeTopic[] = [...topicCount.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .map(([topic, count]) => ({ topic, count }));

  const unique: UniqueGenerativeTopic[] = [...topicCount.entries()]
    .filter(([, count]) => count === 1)
    .map(([topic]) => {
      const origin = topicFirstRecord.get(topic);
      return {
        topic,
        recordTitle: origin?.title || "",
        recordId: origin?.id || 0,
      };
    });

  return { shared, unique };
};

const normalizeRecord = (record: AnalysisRecord, index: number): NormalizedAnalysisRecord => ({
  ...record,
  normalizedResult: record?.result?.result || record?.result || {},
  compareKey: `${record.id}-${index}`,
});

const getAnalysisTypeLabel = (analysisType: string | null) => {
  if (analysisType === "chains" || analysisType === "student_chains") return "问题链对比";
  if (analysisType === "hot" || analysisType === "hot_questions") return "热点提问对比";
  return "任务分析对比";
};

const formatMinuteTick = (value: number): string =>
  `${Number.isInteger(value) ? value : Number(value.toFixed(1))} min`;

const getTotalQuestions = (record: NormalizedAnalysisRecord): number => {
  const buckets = Array.isArray(record.normalizedResult?.timeline_buckets)
    ? record.normalizedResult.timeline_buckets
    : [];
  return buckets.reduce((sum: number, bucket: any) => sum + (Number(bucket?.question_count) || 0), 0);
};

const TaskAnalysisComparePage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const ids = useMemo(
    () =>
      (searchParams.get("ids") || "")
        .split(",")
        .map(Number)
        .filter((id) => Number.isSafeInteger(id) && id > 0),
    [searchParams],
  );
  const analysisType = searchParams.get("type");
  const [records, setRecords] = useState<NormalizedAnalysisRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [retryToken, setRetryToken] = useState(0);
  const [showAllUnique, setShowAllUnique] = useState(false);

  const bloomRef = React.useRef<HTMLDivElement>(null);
  const timelineRef = React.useRef<HTMLDivElement>(null);

  const handleRetry = useCallback(() => {
    setRetryToken((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (ids.length < 2) {
      setRecords([]);
      setLoadError("");
      setLoading(false);
      return;
    }
    let cancelled = false;
    const fetcher =
      analysisType === "chains" || analysisType === "student_chains"
        ? agentDataApi.getChainAnalysis
        : analysisType === "hot" || analysisType === "hot_questions"
          ? agentDataApi.getHotAnalysis
          : agentDataApi.getTaskAnalysis;
    setLoading(true);
    setLoadError("");
    setRecords([]);
    setShowAllUnique(false);
    void (async () => {
      try {
        const results = await Promise.all(ids.map((id) => fetcher(id)));
        const failed = results
          .map((result, index) => ({ result, id: ids[index] }))
          .filter(({ result }) => !result.success);
        if (failed.length > 0) {
          const details = failed
            .map(({ result, id }) => `#${id} ${result.message || "获取失败"}`)
            .join("；");
          throw new Error(details);
        }
        if (!cancelled) {
          const validRecords = results
            .map((result) => result.data as AnalysisRecord | null | undefined)
            .filter((item): item is AnalysisRecord => Boolean(item))
            .map((item, index) => normalizeRecord(item, index));
          setRecords(validRecords);
        }
      } catch (error) {
        if (cancelled) return;
        const detail = error instanceof Error ? error.message : "获取失败";
        setLoadError(detail);
        showMessage.error(`对比分析加载失败：${detail}`);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ids, analysisType, retryToken]);

  const hasBloomData = useMemo(
    () =>
      records.length >= 2 &&
      BLOOM_KEYS.some((key) => bloomSeriesData(records, key).some((value) => value !== null)),
    [records],
  );

  const timelineSeries = useMemo(() => timelineSeriesData(records), [records]);
  const hasTimelineData = useMemo(
    () => records.length >= 2 && timelineSeries.some((series) => series.data.length > 0),
    [records, timelineSeries],
  );

  const generativeComparison = useMemo(() => buildGenerativeComparison(records), [records]);

  const recordIndicatorColors = useMemo(() => {
    const theme = getAgentChartTheme();
    return records.map((_, index) => theme.beamColors[index % theme.beamColors.length]);
  }, [records]);

  // Bloom 对比图
  useEffect(() => {
    if (!bloomRef.current || !hasBloomData) return;
    const container = bloomRef.current;
    const chart = echarts.init(container);
    const theme = getAgentChartTheme();
    const restrainedColors = getRestrainedSeriesColors(theme);
    const axisStyle = getAgentChartAxisStyle(theme);
    const tooltipStyle = getAgentChartTooltipStyle(theme);
    const surfaceStroke = chartSurfaceStroke();

    const series = BLOOM_KEYS.map((key, idx) => ({
      name: key,
      type: "bar" as const,
      stack: "bloom",
      barMaxWidth: BLOOM_BAR_MAX_WIDTH,
      barCategoryGap: "42%",
      itemStyle: {
        color: restrainedColors[idx % restrainedColors.length],
        borderColor: surfaceStroke,
        borderWidth: 1,
      },
      emphasis: {
        focus: "series" as const,
      },
      data: bloomSeriesData(records, key),
    }));

    chart.setOption({
      animationDuration: 320,
      textStyle: {
        color: theme.textBase,
        fontSize: AGENT_CHART_FONT_SIZE,
        fontFamily: "inherit",
      },
      tooltip: {
        ...tooltipStyle,
        trigger: "axis",
        confine: true,
        axisPointer: {
          type: "shadow",
          shadowStyle: { color: theme.primarySoft },
        },
        formatter: (params: unknown) => {
          const items = (Array.isArray(params) ? params : [params]) as Array<{
            dataIndex?: number;
            seriesName?: string;
            value?: number | null;
            marker?: string;
          }>;
          const recordIndex = items[0]?.dataIndex;
          const record = recordIndex !== undefined ? records[recordIndex] : undefined;
          if (!record) return "";
          const fullTitle = escapeHtml(formatCompareRecordTitleWithId(record));
          const dateLabel = formatCompareDate(record.created_at);
          const validItems = items.filter((item) => typeof item.value === "number");
          const total = validItems.reduce((sum, item) => sum + Number(item.value || 0), 0);
          const rows =
            validItems.length > 0
              ? validItems
                  .map((item) => {
                    const count = Number(item.value || 0);
                    const pct = total > 0 ? `（${Math.round((count / total) * 100)}%）` : "";
                    return `<div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;margin-top:0.2rem;"><span>${item.marker || ""}${escapeHtml(item.seriesName || "")}</span><strong style="font-weight:500;font-variant-numeric:tabular-nums;">${count} 条${pct}</strong></div>`;
                  })
                  .join("")
              : `<div style="margin-top:0.25rem;color:${theme.textMuted};">暂无 Bloom 层级统计</div>`;
          return [
            `<div style="max-width:18rem;white-space:normal;line-height:1.45;font-weight:500;color:${theme.textBase};">${fullTitle}</div>`,
            dateLabel
              ? `<div style="margin-top:0.15rem;color:${theme.textMuted};font-variant-numeric:tabular-nums;">${escapeHtml(dateLabel)} · 合计 ${total} 条</div>`
              : `<div style="margin-top:0.15rem;color:${theme.textMuted};font-variant-numeric:tabular-nums;">合计 ${total} 条</div>`,
            `<div style="margin-top:0.35rem;border-top:var(--ws-border-width) solid ${theme.border};padding-top:0.25rem;">${rows}</div>`,
          ].join("");
        },
      },
      legend: {
        data: BLOOM_KEYS,
        top: "top",
        left: "center",
        itemWidth: 12,
        itemHeight: 8,
        itemGap: 16,
        textStyle: { color: theme.textSecondary, fontSize: AGENT_CHART_FONT_SIZE },
      },
      grid: {
        left: "2%",
        right: "3%",
        top: "18%",
        bottom: "4%",
        containLabel: true,
      },
      xAxis: {
        type: "category",
        data: records.map((record) => formatBloomAxisLabel(record, records.length)),
        axisLine: axisStyle.axisLine,
        axisTick: axisStyle.axisTick,
        axisLabel: {
          ...axisStyle.axisLabel,
          interval: 0,
          lineHeight: 18,
        },
        splitLine: { show: false },
      },
      yAxis: {
        type: "value",
        name: "提问数（条）",
        minInterval: 1,
        nameGap: 14,
        nameTextStyle: {
          color: theme.textSecondary,
          fontSize: AGENT_CHART_FONT_SIZE,
          align: "left",
        },
        axisLine: { show: false },
        axisTick: axisStyle.axisTick,
        axisLabel: axisStyle.axisLabel,
        splitLine: axisStyle.splitLine,
      },
      series,
    });

    const resize = () => chart.resize();
    window.addEventListener("resize", resize);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    observer?.observe(container);
    return () => {
      window.removeEventListener("resize", resize);
      observer?.disconnect();
      chart.dispose();
    };
  }, [records, hasBloomData]);

  // 时序对比图
  useEffect(() => {
    if (!timelineRef.current || !hasTimelineData) return;
    const container = timelineRef.current;
    const chart = echarts.init(container);
    const theme = getAgentChartTheme();
    const axisStyle = getAgentChartAxisStyle(theme);
    const tooltipStyle = getAgentChartTooltipStyle(theme);
    const surfaceStroke = chartSurfaceStroke();
    const lineColors = theme.beamColors;

    const series = timelineSeries.map((recordSeries, idx) => {
      const color = lineColors[idx % lineColors.length];
      return {
        name: recordSeries.name,
        type: "line" as const,
        smooth: 0.25,
        showSymbol: recordSeries.data.length <= 24,
        symbol: "circle",
        symbolSize: 6,
        data: recordSeries.data,
        lineStyle: { color, width: TIMELINE_LINE_WIDTH },
        itemStyle: { color, borderColor: surfaceStroke, borderWidth: 1.5 },
        emphasis: { focus: "series" as const },
      };
    });

    chart.setOption({
      animationDuration: 320,
      textStyle: {
        color: theme.textBase,
        fontSize: AGENT_CHART_FONT_SIZE,
        fontFamily: "inherit",
      },
      tooltip: {
        ...tooltipStyle,
        trigger: "axis",
        confine: true,
        axisPointer: {
          type: "line",
          lineStyle: { color: theme.laneLine, type: "dashed" },
        },
        formatter: (params: unknown) => {
          const items = (Array.isArray(params) ? params : [params]) as Array<{
            seriesIndex?: number;
            seriesName?: string;
            marker?: string;
            value?: [number, number];
          }>;
          const firstMinute = items[0]?.value?.[0];
          const minuteHeader =
            typeof firstMinute === "number" && Number.isFinite(firstMinute)
              ? `相对时间：${formatMinuteTick(firstMinute)}`
              : "时序分布";
          const rows = items
            .map((item) => {
              const meta =
                item.seriesIndex !== undefined ? timelineSeries[item.seriesIndex] : undefined;
              const title = escapeHtml(meta?.fullTitle || item.seriesName || "");
              const datePart = meta?.dateLabel
                ? `<span style="margin-left:0.35rem;color:${theme.textMuted};font-variant-numeric:tabular-nums;">${escapeHtml(meta.dateLabel)}</span>`
                : "";
              const count = Array.isArray(item.value) ? item.value[1] : 0;
              return `<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:1rem;margin-top:0.3rem;"><div style="max-width:15rem;white-space:normal;line-height:1.45;">${item.marker || ""}<span>${title}</span>${datePart}</div><strong style="flex-shrink:0;white-space:nowrap;font-weight:500;font-variant-numeric:tabular-nums;">${count} 条</strong></div>`;
            })
            .join("");
          return [
            `<div style="font-weight:500;color:${theme.textBase};font-variant-numeric:tabular-nums;">${escapeHtml(minuteHeader)}</div>`,
            `<div style="margin-top:0.3rem;border-top:var(--ws-border-width) solid ${theme.border};padding-top:0.2rem;">${rows}</div>`,
          ].join("");
        },
      },
      legend: {
        type: "scroll",
        top: "top",
        left: "center",
        itemWidth: 14,
        itemHeight: 8,
        itemGap: 16,
        pageIconColor: theme.primary,
        pageIconInactiveColor: theme.border,
        pageTextStyle: { color: theme.textSecondary, fontSize: AGENT_CHART_FONT_SIZE },
        textStyle: { color: theme.textSecondary, fontSize: AGENT_CHART_FONT_SIZE },
      },
      grid: {
        left: "2%",
        right: "4%",
        top: "18%",
        bottom: "4%",
        containLabel: true,
      },
      xAxis: {
        type: "value",
        name: "分钟",
        nameGap: 10,
        nameTextStyle: { color: theme.textSecondary, fontSize: AGENT_CHART_FONT_SIZE },
        axisLine: axisStyle.axisLine,
        axisTick: axisStyle.axisTick,
        axisLabel: {
          ...axisStyle.axisLabel,
          formatter: (value: number) => formatMinuteTick(value),
        },
        splitLine: axisStyle.splitLine,
      },
      yAxis: {
        type: "value",
        name: "提问数（条）",
        minInterval: 1,
        nameGap: 14,
        nameTextStyle: {
          color: theme.textSecondary,
          fontSize: AGENT_CHART_FONT_SIZE,
          align: "left",
        },
        axisLine: { show: false },
        axisTick: axisStyle.axisTick,
        axisLabel: axisStyle.axisLabel,
        splitLine: axisStyle.splitLine,
      },
      series,
    });

    const resize = () => chart.resize();
    window.addEventListener("resize", resize);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    observer?.observe(container);
    return () => {
      window.removeEventListener("resize", resize);
      observer?.disconnect();
      chart.dispose();
    };
  }, [timelineSeries, hasTimelineData]);

  if (ids.length < 2) {
    return (
      <TaskAnalysisStateShell
        mode="empty"
        headerTitle="多课时对比分析"
        title="请至少选择 2 条分析记录进行对比"
        description="请在任务分析列表中勾选 2 条及以上记录后，再次发起多课时对比分析。"
        backLabel="返回任务分析"
      />
    );
  }

  if (loading) {
    return (
      <TaskAnalysisStateShell
        mode="loading"
        headerTitle="多课时对比分析"
        title={`正在加载 ${ids.length} 条分析记录`}
      />
    );
  }

  if (loadError) {
    return (
      <TaskAnalysisStateShell
        mode="error"
        headerTitle="多课时对比分析"
        title="对比分析加载失败"
        description={loadError}
        onRetry={handleRetry}
        backLabel="返回任务分析"
      />
    );
  }

  if (records.length < 2) {
    return (
      <TaskAnalysisStateShell
        mode="empty"
        headerTitle="多课时对比分析"
        title="暂无足够的可对比记录"
        description="未能加载到至少 2 条有效分析记录，请确认记录状态后重试。"
        onRetry={handleRetry}
        backLabel="返回任务分析"
      />
    );
  }

  const visibleUniqueTopics = showAllUnique
    ? generativeComparison.unique
    : generativeComparison.unique.slice(0, DEFAULT_UNIQUE_PREVIEW_COUNT);
  const hasMoreUnique = generativeComparison.unique.length > DEFAULT_UNIQUE_PREVIEW_COUNT;

  return (
    <div className="ws-task-analysis-shell flex h-screen flex-col">
      <header className="ws-task-analysis-header sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] bg-surface px-5 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 shrink-0 gap-1.5 px-2.5 text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
            onClick={navigateBackFromTaskAnalysis}
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            返回
          </Button>
          <div className="h-4 w-px shrink-0 bg-[var(--ws-color-border)]" aria-hidden="true" />
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-[length:var(--ws-text-md)] font-medium leading-tight tracking-tight text-text-base">
              多课时对比分析
            </h1>
            <span className="inline-flex shrink-0 items-center rounded-full bg-primary-soft px-2.5 py-0.5 font-mono text-xs font-medium tabular-nums text-primary">
              {records.length} 条记录
            </span>
          </div>
        </div>
        <span className="hidden shrink-0 items-center rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-0.5 text-xs font-medium text-text-secondary sm:inline-flex">
          {getAnalysisTypeLabel(analysisType)}
        </span>
      </header>

      <main className="flex-1 overflow-y-auto">
        <div className="ws-task-analysis-content space-y-5">
          {/* ① 对比概览（单层 C1 净白对比区） */}
          <section className="overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-surface">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] px-5 py-4">
              <div>
                <h2 className="text-base font-medium text-text-base">对比概览</h2>
                <p className="mt-0.5 text-xs text-text-tertiary">
                  横向对照各课时的提问规模、任务单外生发问题、爆发点与主问题链推进阶段
                </p>
              </div>
              <span className="font-mono text-xs tabular-nums text-text-tertiary">
                共对比 {records.length} 课时
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-table-header-bg)] text-left">
                    <th className="min-w-36 px-5 py-3 text-xs font-medium text-text-secondary">
                      对比指标
                    </th>
                    {records.map((record, index) => {
                      const fullTitle = getCompareRecordFullTitle(record);
                      const fullTitleWithId = formatCompareRecordTitleWithId(record);
                      const dateLabel = formatCompareDate(record.created_at);
                      return (
                        <th
                          key={record.compareKey}
                          className="min-w-44 px-5 py-3 align-top font-medium"
                        >
                          <div className="flex items-start gap-2">
                            <span
                              className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: recordIndicatorColors[index] }}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <span
                                title={fullTitleWithId}
                                className="line-clamp-2 text-sm font-medium leading-snug text-text-base"
                              >
                                {fullTitle}
                              </span>
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs font-normal tabular-nums text-text-tertiary">
                                <span className="font-mono">#{record.id}</span>
                                {dateLabel && <span>{dateLabel}</span>}
                                {record.class_name && !fullTitle.includes(record.class_name) && (
                                  <span className="truncate">{record.class_name}</span>
                                )}
                              </div>
                            </div>
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ws-color-border-secondary)]">
                  <tr className="transition-colors hover:bg-[var(--ws-table-row-hover)]">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-text-base">提问总数</div>
                      <div className="mt-0.5 text-xs text-text-tertiary">课堂有效提问累计</div>
                    </td>
                    {records.map((record) => {
                      const total = getTotalQuestions(record);
                      return (
                        <td key={record.compareKey} className="px-5 py-3.5 align-middle">
                          <span className="font-mono text-base font-medium tabular-nums text-text-base">
                            {total}
                          </span>
                          <span className="ml-1 text-xs text-text-tertiary">条</span>
                        </td>
                      );
                    })}
                  </tr>
                  <tr className="transition-colors hover:bg-[var(--ws-table-row-hover)]">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-text-base">生发问题</div>
                      <div className="mt-0.5 text-xs text-text-tertiary">任务单外延伸议题</div>
                    </td>
                    {records.map((record) => {
                      const count = Array.isArray(record.normalizedResult?.uncovered)
                        ? record.normalizedResult.uncovered.length
                        : 0;
                      return (
                        <td key={record.compareKey} className="px-5 py-3.5 align-middle">
                          <span
                            className={`font-mono text-base font-medium tabular-nums ${count > 0 ? "text-warning" : "text-text-tertiary"}`}
                          >
                            {count}
                          </span>
                          <span className="ml-1 text-xs text-text-tertiary">项</span>
                        </td>
                      );
                    })}
                  </tr>
                  <tr className="transition-colors hover:bg-[var(--ws-table-row-hover)]">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-text-base">爆发点</div>
                      <div className="mt-0.5 text-xs text-text-tertiary">提问密度集中峰值</div>
                    </td>
                    {records.map((record) => {
                      const count = Array.isArray(record.normalizedResult?.burst_points)
                        ? record.normalizedResult.burst_points.length
                        : 0;
                      return (
                        <td key={record.compareKey} className="px-5 py-3.5 align-middle">
                          <span
                            className={`font-mono text-base font-medium tabular-nums ${count > 0 ? "text-destructive" : "text-text-tertiary"}`}
                          >
                            {count}
                          </span>
                          <span className="ml-1 text-xs text-text-tertiary">处</span>
                        </td>
                      );
                    })}
                  </tr>
                  <tr className="transition-colors hover:bg-[var(--ws-table-row-hover)]">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-text-base">主问题链</div>
                      <div className="mt-0.5 text-xs text-text-tertiary">核心探究推进阶段</div>
                    </td>
                    {records.map((record) => {
                      const count = Array.isArray(record.normalizedResult?.main_question_chain)
                        ? record.normalizedResult.main_question_chain.length
                        : 0;
                      return (
                        <td key={record.compareKey} className="px-5 py-3.5 align-middle">
                          <span
                            className={`font-mono text-base font-medium tabular-nums ${count > 0 ? "text-[var(--ws-color-indigo)]" : "text-text-tertiary"}`}
                          >
                            {count}
                          </span>
                          <span className="ml-1 text-xs text-text-tertiary">阶段</span>
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* ② Bloom 认知层级对比 */}
          <section className="ws-task-analysis-section">
            <div className="mb-4">
              <h2 className="text-base font-medium text-text-base">Bloom 认知层级对比</h2>
              <p className="mt-0.5 text-xs text-text-tertiary">
                观察不同课时学生提问在六个认知层级上的结构分布，悬停柱体可查看完整课时标题与各层级占比
              </p>
            </div>
            {hasBloomData ? (
              <div ref={bloomRef} className="h-80 w-full" />
            ) : (
              <div className="flex h-48 flex-col items-center justify-center rounded-md border border-dashed border-[var(--ws-color-border)] bg-[var(--ws-color-workspace-muted)] px-4 text-center">
                <p className="text-sm font-medium text-text-secondary">暂无 Bloom 认知层级数据</p>
                <p className="mt-1 text-xs text-text-tertiary">
                  当前所选课时记录未包含可对比的认知层级统计
                </p>
              </div>
            )}
          </section>

          {/* ③ 时序提问量对比 */}
          <section className="ws-task-analysis-section">
            <div className="mb-4">
              <h2 className="text-base font-medium text-text-base">时序提问量对比</h2>
              <p className="mt-0.5 text-xs text-text-tertiary">
                X 轴按各课时首个有效时段对齐为课堂相对分钟数，便于比较不同课时的提问波峰先后与密度
              </p>
            </div>
            {hasTimelineData ? (
              <div ref={timelineRef} className="h-80 w-full" />
            ) : (
              <div className="flex h-48 flex-col items-center justify-center rounded-md border border-dashed border-[var(--ws-color-border)] bg-[var(--ws-color-workspace-muted)] px-4 text-center">
                <p className="text-sm font-medium text-text-secondary">暂无时序提问分布数据</p>
                <p className="mt-1 text-xs text-text-tertiary">
                  当前所选课时记录未包含有效的时间分桶数据
                </p>
              </div>
            )}
          </section>

          {/* ④ 生发问题对比 */}
          <section className="ws-task-analysis-section">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-base font-medium text-text-base">生发问题对比</h2>
                <p className="mt-0.5 text-xs text-text-tertiary">
                  跨课时重复出现的生发问题反映任务单中的系统性盲区，单课时问题可作为课堂即时回应素材
                </p>
              </div>
              <div className="flex items-center gap-2 font-mono text-xs tabular-nums text-text-tertiary">
                <span>系统性 {generativeComparison.shared.length} 项</span>
                <span aria-hidden="true">·</span>
                <span>偶发性 {generativeComparison.unique.length} 项</span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* 系统性盲区 */}
              <div className="flex flex-col overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-surface">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] bg-error-soft px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                    <span className="truncate text-sm font-medium text-destructive">
                      系统性盲区
                    </span>
                    <span className="hidden text-xs text-text-secondary sm:inline">
                      多课时重复
                    </span>
                  </div>
                  <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-destructive">
                    {generativeComparison.shared.length} 项
                  </span>
                </div>
                {generativeComparison.shared.length > 0 ? (
                  <ul className="divide-y divide-[var(--ws-color-border-secondary)] px-4">
                    {generativeComparison.shared.map((item, idx) => (
                      <li
                        key={item.topic}
                        className="flex items-start justify-between gap-3 py-3 text-sm"
                      >
                        <div className="flex min-w-0 items-start gap-2.5">
                          <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-error-soft font-mono text-xs font-medium tabular-nums text-destructive">
                            {idx + 1}
                          </span>
                          <span className="leading-relaxed text-text-base">{item.topic}</span>
                        </div>
                        <span className="mt-0.5 shrink-0 rounded-full bg-error-soft px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-destructive">
                          {item.count}/{records.length} 课时
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center px-5 py-8 text-center">
                    <CheckCircle2
                      className="mb-2 h-5 w-5 text-success"
                      aria-hidden="true"
                    />
                    <p className="text-sm font-medium text-text-secondary">
                      暂未发现跨课时重复盲区
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-text-tertiary">
                      所选课时的生发议题相对独立，暂无在多节课反复出现的共性盲区
                    </p>
                  </div>
                )}
              </div>

              {/* 偶发性问题 */}
              <div className="flex flex-col overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-surface">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-table-header-bg)] px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <CircleDot
                      className="h-4 w-4 shrink-0 text-[var(--ws-color-indigo)]"
                      aria-hidden="true"
                    />
                    <span className="truncate text-sm font-medium text-text-base">
                      偶发性问题
                    </span>
                    <span className="hidden text-xs text-text-tertiary sm:inline">
                      仅出现一次
                    </span>
                  </div>
                  <span className="shrink-0 rounded-full bg-[var(--ws-color-indigo-soft)] px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-[var(--ws-color-indigo)]">
                    {generativeComparison.unique.length} 项
                  </span>
                </div>
                {generativeComparison.unique.length > 0 ? (
                  <>
                    <ul className="divide-y divide-[var(--ws-color-border-secondary)] px-4">
                      {visibleUniqueTopics.map((item) => (
                        <li
                          key={`${item.recordId}-${item.topic}`}
                          className="flex items-start justify-between gap-3 py-3 text-sm"
                        >
                          <span className="min-w-0 leading-relaxed text-text-secondary">
                            {item.topic}
                          </span>
                          {item.recordTitle && (
                            <span
                              title={item.recordTitle}
                              className="mt-0.5 max-w-36 shrink-0 truncate rounded bg-[var(--ws-color-surface-2)] px-2 py-0.5 text-xs text-text-tertiary"
                            >
                              {item.recordTitle}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                    {hasMoreUnique && (
                      <div className="border-t border-[var(--ws-color-border-secondary)] px-4 py-2 text-center">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs text-text-secondary hover:text-text-base"
                          onClick={() => setShowAllUnique((prev) => !prev)}
                        >
                          {showAllUnique ? (
                            <>
                              收起部分条目
                              <ChevronUp className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
                            </>
                          ) : (
                            <>
                              展开全部 {generativeComparison.unique.length} 项
                              <ChevronDown className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
                            </>
                          )}
                        </Button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center px-5 py-8 text-center">
                    <CircleDot
                      className="mb-2 h-5 w-5 text-text-tertiary"
                      aria-hidden="true"
                    />
                    <p className="text-sm font-medium text-text-secondary">
                      暂无单课时偶发性问题
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-text-tertiary">
                      {generativeComparison.shared.length > 0
                        ? "当前所有生发问题均已在多个课时中重复出现"
                        : "所选课时记录暂未识别出任务单外的生发问题"}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {(generativeComparison.shared.length > 0 || generativeComparison.unique.length > 0) && (
              <div className="mt-4 flex items-start gap-2.5 rounded-md border border-[var(--ws-color-border-secondary)] bg-primary-soft px-4 py-3 text-xs leading-relaxed text-text-base">
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <div>
                  <span className="font-medium text-primary">教学建议：</span>
                  {generativeComparison.shared.length > 0 ? (
                    <span>
                      已识别{" "}
                      <strong className="font-medium tabular-nums text-primary">
                        {generativeComparison.shared.length}
                      </strong>{" "}
                      项跨课时系统性盲区，建议优先补充至下次任务单的支架提示与前置示例；
                      {generativeComparison.unique.length > 0
                        ? `其余 ${generativeComparison.unique.length} 项偶发性问题可作为课堂即时追问与个别化反馈素材。`
                        : "后续可在课堂小结阶段集中复盘上述共性难点。"}
                    </span>
                  ) : (
                    <span>
                      当前未发现跨课时共性盲区，任务单整体覆盖较稳定；
                      <strong className="font-medium tabular-nums text-primary">
                        {generativeComparison.unique.length}
                      </strong>{" "}
                      项单课时偶发性问题可结合对应班级的学习进度作针对性回应。
                    </span>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};

export default TaskAnalysisComparePage;
