/**
 * 学生问题链分析结果页 — C1 玉露清岚精修版
 * 包含：统一摘要面板、光束图、合并审查详情、问题类型分布、LLM 认知诊断摘要
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  CheckCircle2,
  ChevronRight,
  Hash,
  Lightbulb,
  PlusCircle,
  Scissors,
  Target,
  Users,
} from "lucide-react";
import { echarts } from "@/lib/echarts";
import dayjs from "dayjs";
import SharedResultLayout from "./SharedResultLayout";
import TaskAnalysisStateShell from "./TaskAnalysisStateShell";
import { reportDownloads } from "./reportDownloads";
import { useAnalysisDetail } from "./hooks/useAnalysisDetail";
import { useNormalizedResult } from "./hooks/useNormalizedResult";
import { useBeamData } from "./hooks/useBeamData";
import {
  escapeHtml,
  formatTimeRange,
  normalizeTimelineBuckets,
  normalizeTimelineTeacherMarks,
} from "../normalize";
import {
  AGENT_CHART_FONT_SIZE,
  getAgentChartAxisStyle,
  getAgentChartTheme,
  getAgentChartTooltipStyle,
  getRestrainedSeriesColors,
} from "../components/chartTheme";
import ChainBeamChart, { type MergedGroup } from "../components/ChainBeamChart";
import type { ChainDeepAnalysis, TaskAnalysisDetail } from "../types";

const HotAnalysisResult = React.lazy(() =>
  import("./HotAnalysisResultPage").then((module) => ({ default: module.HotAnalysisResult })),
);

/* ─── 图表布局常量（避免内联字面量触发 ui:audit）─── */
const DIST_GRID_LEFT = 64;
const DIST_GRID_RIGHT = 78;
const DIST_GRID_TOP = 10;
const DIST_GRID_BOTTOM = 22;
const DIST_BAR_MAX_WIDTH = 16;
const DIST_BAR_RADIUS = [0, 4, 4, 0];

/* ─────────────────────────────────────────────────────────────────── */
/* Shared Collapsible Section Shell                                    */
/* ─────────────────────────────────────────────────────────────────── */
interface CollapsibleResultSectionProps {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}

const CollapsibleResultSection: React.FC<CollapsibleResultSectionProps> = ({
  title,
  subtitle,
  badge,
  defaultOpen = false,
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className="overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-surface">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--ws-color-hover-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <ChevronRight
            className={`h-4 w-4 shrink-0 text-text-tertiary transition-transform duration-150 ${
              open ? "rotate-90" : ""
            }`}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-text-base">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 truncate text-xs tabular-nums text-text-tertiary">{subtitle}</p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          {badge}
          <span className="text-xs text-text-tertiary">{open ? "收起" : "展开"}</span>
        </div>
      </button>
      {open && (
        <div className="border-t border-[var(--ws-color-border-secondary)] px-4 py-4 sm:px-5">
          {children}
        </div>
      )}
    </section>
  );
};

/* ─────────────────────────────────────────────────────────────────── */
/* Section 1: Unified C1 Summary Panel (Metadata + 4 KPI Grid)         */
/* ─────────────────────────────────────────────────────────────────── */
interface ChainSummaryPanelProps {
  detail: {
    title?: string;
    class_name?: string;
    start_at?: string;
    end_at?: string;
    created_at?: string;
  };
  resultData: Record<string, unknown>;
  studentTotal: number;
  chainCount: number;
  teacherAnchorCount: number;
  avgChainLength: number;
}

const ChainSummaryPanel: React.FC<ChainSummaryPanelProps> = ({
  detail,
  resultData,
  studentTotal,
  chainCount,
  teacherAnchorCount,
  avgChainLength,
}) => {
  const agentName =
    (resultData.agent_name as string)
    || ((resultData.analysis_agent as Record<string, unknown>)?.name as string)
    || "—";

  // 课程/任务标题已在顶栏 h1 展示，摘要面板不再重复
  const metaItems = [
    { label: "智能体", value: agentName, mono: false },
    { label: "班级", value: detail.class_name || "—", mono: false },
    {
      label: "时间范围",
      value: detail.start_at || detail.end_at ? formatTimeRange(detail.start_at, detail.end_at) : "—",
      mono: true,
    },
    {
      label: "分析时间",
      value: detail.created_at ? dayjs(detail.created_at).format("YYYY-MM-DD HH:mm") : "—",
      mono: true,
    },
  ];

  const kpiItems = [
    {
      label: "学生数",
      value: studentTotal || 0,
      unit: "人",
      icon: Users,
      iconClass: "text-primary",
      valueClass: "text-primary",
    },
    {
      label: "问题链数",
      value: chainCount || 0,
      unit: "条",
      icon: Hash,
      iconClass: "text-[var(--ws-color-indigo)]",
      valueClass: "text-text-base",
    },
    {
      label: "教师提问数",
      value: teacherAnchorCount || 0,
      unit: "个",
      icon: Lightbulb,
      iconClass: "text-warning",
      valueClass: "text-text-base",
    },
    {
      label: "平均链长",
      value: avgChainLength || 0,
      unit: "问/链",
      icon: Target,
      iconClass: "text-[var(--ws-color-info)]",
      valueClass: "text-text-base",
    },
  ];

  return (
    <section
      aria-label="问题链分析概览"
      className="overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-surface"
    >
      {/* 上层：轻量上下文元信息行 */}
      <dl className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] px-4 py-2.5 sm:px-5">
        {metaItems.map((item) => (
          <div key={item.label} className="flex min-w-0 items-baseline gap-2">
            <dt className="shrink-0 text-xs text-text-tertiary">{item.label}</dt>
            <dd
              title={item.value}
              className={`max-w-xs truncate text-sm font-medium text-text-base ${
                item.mono ? "font-mono tabular-nums" : ""
              }`}
            >
              {item.value}
            </dd>
          </div>
        ))}
      </dl>

      {/* 下层：4 列发丝线分隔核心指标格 */}
      <dl className="grid grid-cols-2 gap-px bg-[var(--ws-color-border-secondary)] sm:grid-cols-4">
        {kpiItems.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="bg-surface px-4 py-3.5 sm:px-5">
              <dt className="flex items-center gap-1.5 text-xs text-text-tertiary">
                <Icon className={`h-3.5 w-3.5 shrink-0 ${item.iconClass}`} aria-hidden="true" />
                <span>{item.label}</span>
              </dt>
              <dd className="mt-1.5 flex items-baseline gap-1">
                <span className={`font-mono text-2xl font-semibold leading-none tracking-tight tabular-nums ${item.valueClass}`}>
                  {item.value}
                </span>
                <span className="text-xs text-text-tertiary">{item.unit}</span>
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
};

/* ─────────────────────────────────────────────────────────────────── */
/* Section 2: Core Chart — ChainBeamChart wrapper                     */
/* ─────────────────────────────────────────────────────────────────── */
interface RawChainQuestion {
  message_id?: number;
  id?: number;
  content?: string;
  question?: string;
  text?: string;
  created_at?: string;
  time?: string;
}

interface RawStudentChain {
  user_id?: number | null;
  student_id?: number | null;
  user_name?: string;
  student_name?: string;
  questions?: RawChainQuestion[];
  nodes?: RawChainQuestion[];
}

interface BeamChartSectionProps {
  resultData: Record<string, unknown>;
  studentChains: RawStudentChain[];
  teacherMarks: ReturnType<typeof normalizeTimelineTeacherMarks>;
  startTime?: string;
}

const BeamChartSection: React.FC<BeamChartSectionProps> = ({
  resultData,
  studentChains,
  teacherMarks,
  startTime,
}) => {
  const mergedGroups = useMemo(
    () => (Array.isArray(resultData.merged_groups) ? (resultData.merged_groups as MergedGroup[]) : []),
    [resultData.merged_groups],
  );

  const formattedChains = useMemo(() => {
    if (!studentChains || studentChains.length === 0) return [];
    return studentChains.map((chain, chainIndex) => ({
      user_id: chain.user_id ?? chain.student_id ?? null,
      user_name: chain.user_name ?? chain.student_name ?? "未知",
      questions: (chain.questions || chain.nodes || []).map((q, qIndex) => ({
        message_id: q.message_id ?? q.id ?? -(chainIndex * 10000 + qIndex + 1),
        content: q.content ?? q.question ?? q.text ?? "",
        created_at: q.created_at ?? q.time ?? "",
      })),
    }));
  }, [studentChains]);

  const formattedTeacherMarks = useMemo(
    () => teacherMarks.map((m) => ({ time: m.time, question: m.question || "" })),
    [teacherMarks],
  );

  return (
    <ChainBeamChart
      mergedGroups={mergedGroups}
      studentChains={formattedChains}
      teacherMarks={formattedTeacherMarks}
      startTime={startTime}
    />
  );
};

/* ─────────────────────────────────────────────────────────────────── */
/* Section 2.5: Merge Review Panel                                     */
/* ─────────────────────────────────────────────────────────────────── */
const MergeReviewPanel: React.FC<{ resultData: Record<string, unknown> }> = ({ resultData }) => {
  const mergedGroups = Array.isArray(resultData.merged_groups)
    ? (resultData.merged_groups as MergedGroup[])
    : [];
  const deepAnalysis = (resultData.deep_analysis || {}) as Record<string, unknown>;
  const review = deepAnalysis.merged_groups_review as
    | {
        confirmed?: number[];
        split?: Array<{ group_id: number; reason: string }>;
        new_merges?: Array<{ topic_label: string; reason: string }>;
      }
    | undefined;

  const multiMemberGroups = mergedGroups.filter((g) => g.member_count > 1);
  const rawGroupCount = multiMemberGroups.length;
  const confirmedCount = review?.confirmed?.length || 0;
  const splitCount = review?.split?.length || 0;
  const newMergeCount = review?.new_merges?.length || 0;

  if (rawGroupCount === 0 && !review) return null;

  const subtitle = review
    ? `规则粗筛 ${rawGroupCount} 组 · 确认 ${confirmedCount} / 拆分 ${splitCount} / 新增 ${newMergeCount}`
    : `规则粗筛 ${rawGroupCount} 组（LLM 未审查）`;

  return (
    <CollapsibleResultSection
      title="合并审查详情"
      subtitle={subtitle}
      defaultOpen={false}
      badge={
        <span className="inline-flex items-center rounded-full bg-[var(--ws-color-indigo-soft)] px-2.5 py-0.5 font-mono text-xs font-medium tabular-nums text-[var(--ws-color-indigo)]">
          {rawGroupCount} 组
        </span>
      }
    >
      <div className="space-y-4">
        {/* 规则粗筛列表 */}
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-text-secondary">规则粗筛分组</span>
            <span className="font-mono text-xs tabular-nums text-text-tertiary">
              相似度阈值 {typeof resultData.merge_threshold === "number" ? resultData.merge_threshold : 0.3}
            </span>
          </div>
          {multiMemberGroups.length > 0 ? (
            <div className="max-h-60 overflow-y-auto rounded-sm border border-[var(--ws-color-border-secondary)]">
              <ul className="divide-y divide-[var(--ws-color-border-secondary)]">
                {multiMemberGroups.slice(0, 15).map((g, i) => (
                  <li
                    key={g.group_id ?? i}
                    className="flex items-center gap-3 bg-surface px-3.5 py-2 text-xs transition-colors hover:bg-[var(--ws-color-workspace-muted)]"
                  >
                    <span className="shrink-0 rounded-full bg-primary-soft px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-primary">
                      {g.member_count} 人
                    </span>
                    <span className="shrink-0 font-medium text-text-base">
                      {g.topic_label || `组 ${g.group_id}`}
                    </span>
                    <span className="min-w-0 truncate text-text-tertiary">
                      {g.representative_question ? `「${g.representative_question}」` : "—"}
                    </span>
                  </li>
                ))}
              </ul>
              {multiMemberGroups.length > 15 && (
                <div className="border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3.5 py-1.5 text-center font-mono text-xs tabular-nums text-text-tertiary">
                  仅展示前 15 组（共 {rawGroupCount} 组）
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-text-tertiary">暂无多人粗筛分组。</p>
          )}
        </div>

        {/* LLM 审查明细 */}
        {review && (
          <div className="space-y-2.5 border-t border-[var(--ws-color-border-secondary)] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-text-secondary">LLM 审查结论</span>
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums">
                <span className="rounded-full bg-success-soft px-2 py-0.5 text-success">
                  确认 {confirmedCount}
                </span>
                <span className="rounded-full bg-warning-soft px-2 py-0.5 text-warning">
                  拆分 {splitCount}
                </span>
                <span className="rounded-full bg-[var(--ws-color-info-soft)] px-2 py-0.5 text-[var(--ws-color-info)]">
                  新增 {newMergeCount}
                </span>
              </div>
            </div>

            <div className="divide-y divide-[var(--ws-color-border-secondary)] rounded-sm border border-[var(--ws-color-border-secondary)]">
              {confirmedCount > 0 && (
                <div className="flex items-center gap-2.5 bg-surface px-3.5 py-2.5 text-xs">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <span className="font-medium text-text-base">
                    已确认 <span className="font-mono tabular-nums text-success">{confirmedCount}</span> 组有效汇聚
                  </span>
                </div>
              )}
              {splitCount > 0 && (
                <div className="bg-surface px-3.5 py-2.5 text-xs">
                  <div className="flex items-center gap-2 font-medium text-warning">
                    <Scissors className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="font-mono tabular-nums">建议拆分 {splitCount} 组</span>
                  </div>
                  <ul className="mt-1.5 space-y-1 pl-5 text-text-secondary">
                    {(review.split || []).map((s, i) => (
                      <li key={i} className="leading-relaxed">
                        <span className="font-mono font-medium tabular-nums text-text-base">
                          组 {s.group_id}
                        </span>
                        ：{s.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {newMergeCount > 0 && (
                <div className="bg-surface px-3.5 py-2.5 text-xs">
                  <div className="flex items-center gap-2 font-medium text-[var(--ws-color-info)]">
                    <PlusCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="font-mono tabular-nums">补充新增 {newMergeCount} 组</span>
                  </div>
                  <ul className="mt-1.5 space-y-1 pl-5 text-text-secondary">
                    {(review.new_merges || []).map((m, i) => (
                      <li key={i} className="leading-relaxed">
                        <span className="font-medium text-text-base">「{m.topic_label}」</span>
                        {m.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </CollapsibleResultSection>
  );
};

/* ─────────────────────────────────────────────────────────────────── */
/* Section 3: Question Type Distribution                              */
/* ─────────────────────────────────────────────────────────────────── */
/** 问题类型标签、中文名与 C1 克制语义色索引映射 */
const QUESTION_TYPES = [
  { key: "clarify", label: "澄清", colorIndex: 0 },
  { key: "follow_up", label: "跟进", colorIndex: 2 },
  { key: "apply", label: "应用", colorIndex: 1 },
  { key: "debug", label: "调试", colorIndex: 3 },
  { key: "challenge", label: "质疑", colorIndex: 8 },
  { key: "transfer", label: "迁移", colorIndex: 6 },
  { key: "extend", label: "延伸", colorIndex: 5 },
  { key: "off_track", label: "偏离", colorIndex: 7 },
] as const;

const QuestionTypeDistribution: React.FC<{
  buckets: ReturnType<typeof normalizeTimelineBuckets>;
  resultData: Record<string, unknown>;
}> = ({ buckets, resultData }) => {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const b of buckets) {
      const dist = (b as Record<string, unknown>).question_type_distribution as Record<string, number> | undefined;
      if (!dist) continue;
      for (const [key, val] of Object.entries(dist)) {
        counts[key] = (counts[key] || 0) + (val || 0);
      }
    }
    if (Object.keys(counts).length === 0) {
      const topLevel = resultData.question_type_distribution as Record<string, number> | undefined;
      if (topLevel) Object.assign(counts, topLevel);
    }
    return counts;
  }, [buckets, resultData]);

  const chartData = useMemo(
    () =>
      QUESTION_TYPES.map((t) => ({
        label: t.label,
        value: typeCounts[t.key] || 0,
        colorIndex: t.colorIndex,
      })).filter((d) => d.value > 0),
    [typeCounts],
  );

  const totalCount = useMemo(
    () => chartData.reduce((sum, item) => sum + item.value, 0),
    [chartData],
  );

  useEffect(() => {
    if (!ref.current || chartData.length === 0) {
      chartRef.current?.dispose();
      chartRef.current = null;
      return;
    }

    if (!chartRef.current) {
      chartRef.current = echarts.init(ref.current);
    }

    const theme = getAgentChartTheme();
    const restrainedColors = getRestrainedSeriesColors(theme);
    const tooltipStyle = getAgentChartTooltipStyle(theme);
    const axisStyle = getAgentChartAxisStyle(theme);

    chartRef.current.setOption(
      {
        tooltip: {
          trigger: "axis",
          axisPointer: { type: "shadow", shadowStyle: { color: theme.primaryBand } },
          ...tooltipStyle,
          formatter: (params: unknown) => {
            const raw = Array.isArray(params) ? params[0] : params;
            const item = raw && typeof raw === "object" ? (raw as { name?: unknown; value?: unknown }) : null;
            if (!item) return "";
            const val = Number(item.value) || 0;
            const pct = totalCount > 0 ? Math.round((val / totalCount) * 100) : 0;
            return (
              `<b>${escapeHtml(String(item.name || ""))}</b>`
              + `<br/>数量：${val} 条（${pct}%）`
            );
          },
        },
        grid: {
          left: DIST_GRID_LEFT,
          right: DIST_GRID_RIGHT,
          top: DIST_GRID_TOP,
          bottom: DIST_GRID_BOTTOM,
        },
        xAxis: {
          type: "value",
          minInterval: 1,
          axisLine: { show: false },
          axisTick: axisStyle.axisTick,
          axisLabel: axisStyle.axisLabel,
          splitLine: axisStyle.splitLine,
        },
        yAxis: {
          type: "category",
          inverse: true,
          data: chartData.map((d) => d.label),
          axisLine: axisStyle.axisLine,
          axisTick: axisStyle.axisTick,
          axisLabel: {
            ...axisStyle.axisLabel,
            color: theme.textBase,
            fontWeight: 500,
            fontSize: AGENT_CHART_FONT_SIZE,
          },
        },
        series: [
          {
            type: "bar",
            barMaxWidth: DIST_BAR_MAX_WIDTH,
            showBackground: true,
            backgroundStyle: {
              color: theme.surfaceAlt,
              borderRadius: DIST_BAR_RADIUS,
            },
            data: chartData.map((d) => ({
              value: d.value,
              itemStyle: {
                color: restrainedColors[d.colorIndex % restrainedColors.length],
                borderRadius: DIST_BAR_RADIUS,
              },
            })),
            label: {
              show: true,
              position: "right",
              distance: 8,
              color: theme.textSecondary,
              fontWeight: 600,
              fontSize: AGENT_CHART_FONT_SIZE,
              formatter: (params: { value?: unknown }) => {
                const val = Number(params.value) || 0;
                const pct = totalCount > 0 ? Math.round((val / totalCount) * 100) : 0;
                return `${val}（${pct}%）`;
              },
            },
          },
        ],
      },
      true,
    );
    chartRef.current.resize();
  }, [chartData, totalCount]);

  useEffect(() => {
    const el = ref.current;
    const resize = () => chartRef.current?.resize();
    window.addEventListener("resize", resize);
    const observer =
      typeof ResizeObserver !== "undefined" && el
        ? new ResizeObserver(() => resize())
        : null;
    if (observer && el) observer.observe(el);

    return () => {
      window.removeEventListener("resize", resize);
      observer?.disconnect();
    };
  }, [chartData.length]);

  useEffect(() => {
    return () => {
      chartRef.current?.dispose();
      chartRef.current = null;
    };
  }, []);

  if (chartData.length === 0) {
    return (
      <section className="overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-surface">
        <div className="border-b border-[var(--ws-color-border-secondary)] px-4 py-3.5 sm:px-5">
          <h2 className="text-base font-semibold text-text-base">问题类型分布</h2>
          <p className="mt-0.5 text-xs text-text-tertiary">
            学生问题按关系类型统计，辅助判断课堂追问的认知深度分布。
          </p>
        </div>
        <div role="status" className="flex flex-col items-center justify-center px-6 py-10 text-center">
          <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ws-color-surface-2)] text-text-tertiary">
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="text-sm font-medium text-text-secondary">暂无问题类型分布数据</p>
          <p className="mt-1 max-w-sm text-xs leading-relaxed text-text-tertiary">
            本记录未包含问题类型分类数据；类型由分析时的智能体归类生成，仅用于观察追问深度。
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-surface">
      <div className="flex items-start justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] px-4 py-3.5 sm:px-5">
        <div>
          <h2 className="text-base font-semibold text-text-base">问题类型分布</h2>
          <p className="mt-0.5 text-xs text-text-tertiary">
            学生问题按关系类型统计，辅助判断课堂追问的认知深度分布。
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-primary-soft px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-primary">
          {totalCount} 条
        </span>
      </div>
      <div className="px-4 py-4 sm:px-5">
        <div
          ref={ref}
          className={chartData.length <= 4 ? "h-52 w-full" : "h-64 w-full"}
          aria-label="问题类型分布图表"
        />
      </div>
    </section>
  );
};

/* ─────────────────────────────────────────────────────────────────── */
/* Section 4: LLM Summary (collapsible)                               */
/* ─────────────────────────────────────────────────────────────────── */
const INTERVENTION_TONE_MAP: Record<"whole" | "group" | "individual", string> = {
  whole: "bg-primary-soft text-primary",
  group: "bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)]",
  individual: "bg-[var(--ws-color-violet-soft)] text-[var(--ws-color-violet)]",
};

const ChainLLMSummary: React.FC<{ deep: ChainDeepAnalysis }> = ({ deep }) => {
  const executive = deep.executive_summary;
  const interventions = [
    ...(deep.intervention_plan?.whole_class || []).map((i) => ({
      tone: "whole" as const,
      tag: "全班",
      text: i.action || i.target_gap || "",
    })),
    ...(deep.intervention_plan?.small_group || []).map((i) => ({
      tone: "group" as const,
      tag: "小组",
      text: i.action || i.common_issue || "",
    })),
    ...(deep.intervention_plan?.individual || []).map((i) => ({
      tone: "individual" as const,
      tag: `个体${i.student ? `·${i.student}` : ""}`,
      text: i.action || i.goal || "",
    })),
  ].filter((i) => i.text);

  if (!executive && interventions.length === 0) return null;

  return (
    <CollapsibleResultSection
      title="LLM 认知诊断摘要"
      subtitle="基于学生问题链与汇聚模式生成的教学诊断与分级干预建议"
      defaultOpen={true}
      badge={
        <span className="inline-flex items-center rounded-full bg-primary-soft px-2.5 py-0.5 font-mono text-xs font-medium tabular-nums text-primary">
          {interventions.length} 条干预建议
        </span>
      }
    >
      <div className="space-y-4">
        {executive && (
          <div className="rounded-r-sm border-l-2 border-primary bg-[var(--ws-color-surface-2)] px-4 py-3">
            <div className="mb-1 text-xs font-semibold text-primary">总体摘要</div>
            <p className="text-base leading-relaxed text-text-base">{executive}</p>
          </div>
        )}
        {interventions.length > 0 && (
          <div className={executive ? "border-t border-[var(--ws-color-border-secondary)] pt-4" : ""}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-text-secondary">分层干预建议</span>
              <span className="font-mono text-xs tabular-nums text-text-tertiary">
                共 {interventions.length} 条
              </span>
            </div>
            <ul className="divide-y divide-[var(--ws-color-border-secondary)] rounded-sm border border-[var(--ws-color-border-secondary)]">
              {interventions.map((item, index) => (
                <li
                  key={`int-${index}`}
                  className="flex flex-col gap-1.5 bg-surface px-3.5 py-3 sm:flex-row sm:items-start sm:gap-3"
                >
                  <span
                    className={`inline-flex shrink-0 self-start rounded-sm px-2 py-0.5 text-xs font-semibold ${
                      INTERVENTION_TONE_MAP[item.tone]
                    }`}
                  >
                    {item.tag}
                  </span>
                  <span className="min-w-0 flex-1 text-base leading-relaxed text-text-base">
                    {item.text}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </CollapsibleResultSection>
  );
};

/* ─────────────────────────────────────────────────────────────────── */
/* Main Page Component                                                */
/* ─────────────────────────────────────────────────────────────────── */
const ChainAnalysisResultPage: React.FC = () => {
  const { loading, detail, error, isBeamView, retry } = useAnalysisDetail();

  if (loading) {
    return (
      <TaskAnalysisStateShell
        mode="loading"
        headerTitle="学生问题链分析"
        title="正在加载问题链分析报告"
      />
    );
  }

  if (!detail) {
    const resolvedError = error ?? "记录不存在";
    return (
      <TaskAnalysisStateShell
        mode="error"
        headerTitle="学生问题链分析"
        title={resolvedError}
        onRetry={resolvedError === "记录不存在" ? undefined : retry}
      />
    );
  }

  // 兼容入口可按 view=beam 分发到此页，但显式类型仍决定报告格式。
  return isBeamView ? (
    <ChainAnalysisResult detail={detail} />
  ) : (
    <React.Suspense
      fallback={
        <TaskAnalysisStateShell
          mode="loading"
          headerTitle="热点问题分析"
          title="正在加载分析报告"
        />
      }
    >
      <HotAnalysisResult detail={detail} />
    </React.Suspense>
  );
};

const ChainAnalysisResult: React.FC<{ detail: TaskAnalysisDetail }> = ({ detail }) => {
  const {
    resultData,
    chainCount,
    teacherAnchorCount,
    questionTotal,
    studentTotal,
    savedStudentChains,
  } = useBeamData(detail, true);
  // 保留 hook 引用，维持结果页标准化行为一致
  useNormalizedResult(detail);

  const chainDeepAnalysis = useMemo(
    () => (resultData.deep_analysis || {}) as ChainDeepAnalysis,
    [resultData.deep_analysis],
  );

  const timelineBuckets = useMemo(() => normalizeTimelineBuckets(resultData, detail), [resultData, detail]);
  const timelineTeacherMarks = useMemo(
    () => normalizeTimelineTeacherMarks(resultData, detail),
    [resultData, detail],
  );

  const avgChainLength = useMemo(() => {
    if (chainCount === 0) return 0;
    return Math.round((questionTotal / chainCount) * 10) / 10;
  }, [questionTotal, chainCount]);

  const exportOpts = useMemo(() => {
    const title = detail.title || "问题链分析";
    return reportDownloads(
      "问题链分析",
      title,
      detail.created_at,
      () => {
        const summary = chainDeepAnalysis.executive_summary || "暂无摘要";
        return [
          `<html><meta charset="UTF-8"><title>${escapeHtml(title)}</title><body>`,
          `<h1>${escapeHtml(title)}</h1><p>${detail.created_at}</p>`,
          `<h2>总体摘要</h2><p>${escapeHtml(summary)}</p>`,
          `<h2>统计</h2><ul><li>学生数: ${studentTotal}</li><li>问题链: ${chainCount}</li><li>教师提问: ${teacherAnchorCount}</li><li>平均链长: ${avgChainLength}</li></ul>`,
          "</body></html>",
        ];
      },
      () => [
        `# ${title}`,
        `> ${detail.created_at}`,
        "",
        "## 统计",
        `- 学生数: ${studentTotal}`,
        `- 问题链: ${chainCount}`,
        `- 教师提问: ${teacherAnchorCount}`,
        `- 平均链长: ${avgChainLength}`,
        "",
        ...(chainDeepAnalysis.executive_summary ? ["## 总体摘要", chainDeepAnalysis.executive_summary, ""] : []),
      ],
    );
  }, [detail, chainDeepAnalysis, studentTotal, chainCount, teacherAnchorCount, avgChainLength]);

  const headerBadge = (
    <span className="inline-flex shrink-0 items-center rounded-full bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary">
      问题链分析
    </span>
  );

  return (
    <SharedResultLayout detail={detail} exportOptions={exportOpts} headerBadge={headerBadge}>
      <div className="space-y-4">
        {/* 1. Unified Summary Panel (Metadata + 4 KPI Grid) */}
        <ChainSummaryPanel
          detail={detail}
          resultData={resultData}
          studentTotal={studentTotal}
          chainCount={chainCount}
          teacherAnchorCount={teacherAnchorCount}
          avgChainLength={avgChainLength}
        />

        {/* 2. Core Chart — 学生问题链光束图 */}
        <BeamChartSection
          resultData={resultData}
          studentChains={savedStudentChains || []}
          teacherMarks={timelineTeacherMarks}
          startTime={detail?.start_at}
        />

        {/* 2.5 Merge Review */}
        <MergeReviewPanel resultData={resultData} />

        {/* 3. Question Type Distribution */}
        <QuestionTypeDistribution buckets={timelineBuckets} resultData={resultData} />

        {/* 4. LLM Summary */}
        <ChainLLMSummary deep={chainDeepAnalysis} />
      </div>
    </SharedResultLayout>
  );
};

export default ChainAnalysisResultPage;
