import React, { useMemo, useState } from "react";
import { AlertTriangle, Bot, ChevronRight, Clock, Info, Layers, Sparkles, Users } from "lucide-react";
import dayjs from "dayjs";
import SharedResultLayout from "./SharedResultLayout";
import TaskAnalysisStateShell from "./TaskAnalysisStateShell";
import { useAnalysisDetail } from "./hooks/useAnalysisDetail";
import { useNormalizedResult } from "./hooks/useNormalizedResult";
import { escapeHtml } from "../normalize";
import { reportDownloads } from "./reportDownloads";
import HotQuestionTimeline from "./HotQuestionTimeline";
import HotPhaseList from "./HotPhaseList";
import { buildHotPhases, buildHotTimeline, intervalLabel, labelText } from "./hotTimeline";
import type { HotDeepAnalysis, TaskAnalysisDetail, TaskAnalysisResult } from "../types";

const displayCount = (value: number | null, unit: string) => value === null ? "未记录" : `${value} ${unit}`;
const formatShare = (part: number | null, total: number | null) => {
  if (part === null || total === null || total <= 0) return null;
  return `占比 ${Math.round((part / total) * 100)}%`;
};

// 分阶段导出：每个教师提问后学生的回应与生成性问题原文。
const phaseMarkdown = (phases: ReturnType<typeof buildHotPhases>, subtypeLabels: Record<string, string>) => phases.flatMap((phase) => [
  `## ${phase.ref ?? "课前提问"}${phase.question ? `：${phase.question}` : ""}`,
  "",
  `回应 ${phase.responseTotal} 条（${Object.entries(phase.responses).map(([key, value]) => `${subtypeLabels[key] || key} ${value}`).join("，") || "无"}）；仍回应更早提问 ${phase.earlierResponses} 条；生成性 ${phase.generative.length} 条；无关 ${phase.unrelated} 条。`,
  "",
  ...phase.generative.map((event) => `- [${labelText(event.label, subtypeLabels)}] ${event.content || event.question || ""}${event.label?.reason ? `（${event.label.reason}）` : ""}`),
  "",
]);

const auditLabels: Record<string, string> = {
  anchor_denominator_mismatch: "教师关联统计分母与有效问题数不一致",
  confidence_distribution_mismatch: "教师关联置信度统计与匹配数不一致",
  anchor_match_count_mismatch: "教师关联匹配条数不一致",
  anchor_coverage_mismatch: "教师关联覆盖率与匹配数不一致",
};

type MetricTile = {
  label: string;
  count: number | null;
  unit: string;
  dotClass: string;
  valueClass: string;
  share?: string | null;
};

type NormalizedSuggestion = {
  priority?: string;
  title?: string;
  action: string;
  reason?: string;
};

const priorityBadgeClass = (priority?: string) => {
  const normalized = (priority || "").trim().toLowerCase();
  if (normalized === "high" || normalized === "高" || normalized === "p0" || normalized === "p1") {
    return "bg-warning-soft text-warning";
  }
  if (normalized === "medium" || normalized === "中" || normalized === "p2") {
    return "bg-primary-soft text-primary";
  }
  return "bg-[var(--ws-color-surface-2)] text-text-secondary";
};

const priorityLabel = (priority?: string) => {
  const raw = (priority || "").trim();
  const normalized = raw.toLowerCase();
  if (normalized === "high") return "高优先级";
  if (normalized === "medium") return "中优先级";
  if (normalized === "low") return "常规建议";
  return raw;
};

const HotDeepInsightSection: React.FC<{ resultData: TaskAnalysisResult }> = ({ resultData }) => {
  const [open, setOpen] = useState(true);
  const deep = (resultData.deep_analysis && typeof resultData.deep_analysis === "object"
    ? resultData.deep_analysis
    : undefined) as HotDeepAnalysis | undefined;

  const executiveSummary =
    deep?.executive_summary?.trim() || deep?.data_profile?.summary?.trim() || "";
  const blindSpots = (deep?.task_sheet_analysis?.blind_spots || []).filter(
    (item) => item.topic?.trim() || item.insight?.trim(),
  );
  const underperformed = (deep?.task_sheet_analysis?.underperformed_topics || []).filter(
    (item) => item.topic?.trim() || item.possible_reason?.trim(),
  );
  const bloomGap = deep?.task_sheet_analysis?.bloom_gap_analysis?.trim() || "";
  const themes = (deep?.theme_analysis || []).filter(
    (item) => item.theme?.trim() && (item.diagnosis?.trim() || item.student_behavior?.trim()),
  );

  const suggestions = useMemo<NormalizedSuggestion[]>(() => {
    const items: NormalizedSuggestion[] = [];
    const seen = new Set<string>();
    const pushUnique = (entry: NormalizedSuggestion) => {
      const action = entry.action.trim();
      if (!action || seen.has(action)) return;
      seen.add(action);
      items.push({
        priority: entry.priority?.trim() || undefined,
        title: entry.title?.trim() || undefined,
        action,
        reason: entry.reason?.trim() || undefined,
      });
    };

    for (const item of deep?.teaching_suggestions || []) {
      const action = item.suggested_action?.trim() || item.observation?.trim() || "";
      const reason = item.suggested_action?.trim()
        ? item.root_cause?.trim() || item.observation?.trim()
        : item.root_cause?.trim();
      pushUnique({ priority: item.priority, title: item.category, action, reason });
    }
    for (const item of resultData.teaching_suggestions || []) {
      const action = item.suggestion?.trim() || item.reason?.trim() || "";
      const reason = item.suggestion?.trim() ? item.reason?.trim() : undefined;
      pushUnique({ priority: item.priority, title: item.theme, action, reason });
    }
    return items;
  }, [deep?.teaching_suggestions, resultData.teaching_suggestions]);

  const hasTaskSheetInsights = blindSpots.length > 0 || underperformed.length > 0 || Boolean(bloomGap);
  const hasContent = Boolean(executiveSummary || hasTaskSheetInsights || themes.length > 0 || suggestions.length > 0);
  if (!hasContent) return null;

  const badgeParts: string[] = [];
  if (blindSpots.length + underperformed.length > 0) {
    badgeParts.push(`${blindSpots.length + underperformed.length} 项盲区`);
  }
  if (themes.length > 0) badgeParts.push(`${themes.length} 个主题`);
  if (suggestions.length > 0) badgeParts.push(`${suggestions.length} 条建议`);

  return (
    <section
      aria-label="AI 深度洞察摘要"
      className="overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-surface"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--ws-color-hover-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <ChevronRight
            className={`h-4 w-4 shrink-0 text-text-tertiary transition-transform duration-150 ${open ? "rotate-90" : ""}`}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <h2 className="text-base font-semibold text-text-base">AI 深度洞察摘要</h2>
            </div>
            <p className="mt-0.5 truncate text-xs text-text-tertiary">
              结合课堂提问与任务单生成的盲区洞察、主题诊断与教学建议，仅供教学参考
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          {badgeParts.length > 0 && (
            <span className="hidden items-center rounded-full bg-primary-soft px-2.5 py-0.5 font-mono text-xs font-medium tabular-nums text-primary sm:inline-flex">
              {badgeParts.join(" · ")}
            </span>
          )}
          <span className="text-xs text-text-tertiary">{open ? "收起" : "展开"}</span>
        </div>
      </button>

      {open && (
        <div className="space-y-4 border-t border-[var(--ws-color-border-secondary)] px-4 py-4 sm:px-5">
          {executiveSummary && (
            <div className="rounded-r-[var(--ws-radius-sm)] border-l-2 border-primary bg-[var(--ws-color-workspace-muted)] px-3.5 py-2.5">
              <div className="mb-1 text-xs font-semibold text-primary">核心结论</div>
              <p className="whitespace-pre-line text-sm leading-relaxed text-text-base">{executiveSummary}</p>
            </div>
          )}

          {hasTaskSheetInsights && (
            <div className={executiveSummary ? "border-t border-[var(--ws-color-border-secondary)] pt-4" : ""}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-text-secondary">任务单盲区洞察</h3>
                {blindSpots.length + underperformed.length > 0 && (
                  <span className="font-mono text-xs tabular-nums text-text-tertiary">
                    共 {blindSpots.length + underperformed.length} 项
                  </span>
                )}
              </div>
              {(blindSpots.length > 0 || underperformed.length > 0) && (
                <ul className="divide-y divide-[var(--ws-color-border-secondary)] rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)]">
                  {blindSpots.map((spot, index) => (
                    <li key={`blind-${spot.topic || index}`} className="px-3.5 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {spot.topic && <span className="text-sm font-medium text-text-base">{spot.topic}</span>}
                        <span className="inline-flex items-center rounded-full bg-warning-soft px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-warning">
                          {typeof spot.actual_questions === "number" ? `提问 ${spot.actual_questions} 条` : "任务单盲区"}
                        </span>
                      </div>
                      {spot.insight && (
                        <p className="mt-1 text-xs leading-relaxed text-text-secondary">{spot.insight}</p>
                      )}
                    </li>
                  ))}
                  {underperformed.map((item, index) => (
                    <li key={`under-${item.topic || index}`} className="px-3.5 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {item.topic && <span className="text-sm font-medium text-text-base">{item.topic}</span>}
                        <span className="inline-flex items-center rounded-full bg-[var(--ws-color-surface-2)] px-2 py-0.5 text-xs font-medium text-text-secondary">
                          薄弱主题
                        </span>
                      </div>
                      {item.possible_reason && (
                        <p className="mt-1 text-xs leading-relaxed text-text-secondary">{item.possible_reason}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {bloomGap && (
                <p className="mt-2.5 rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] px-3.5 py-2 text-xs leading-relaxed text-text-secondary">
                  认知层级差距：{bloomGap}
                </p>
              )}
            </div>
          )}

          {themes.length > 0 && (
            <div className={executiveSummary || hasTaskSheetInsights ? "border-t border-[var(--ws-color-border-secondary)] pt-4" : ""}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-text-secondary">主题诊断</h3>
                <span className="font-mono text-xs tabular-nums text-text-tertiary">共 {themes.length} 个主题</span>
              </div>
              <ul className="divide-y divide-[var(--ws-color-border-secondary)] rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)]">
                {themes.map((item, index) => (
                  <li key={`theme-${item.theme || index}`} className="px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-text-base">{item.theme}</span>
                      {item.overall_bloom_level && (
                        <span className="inline-flex items-center rounded-full bg-[var(--ws-color-indigo-soft)] px-2 py-0.5 text-xs font-medium text-[var(--ws-color-indigo)]">
                          {item.overall_bloom_level}
                        </span>
                      )}
                      {item.covered_by_task_sheet === false && (
                        <span className="inline-flex items-center rounded-full bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning">
                          任务单外
                        </span>
                      )}
                      {typeof item.question_count === "number" && (
                        <span className="ml-auto font-mono text-xs tabular-nums text-text-tertiary">
                          {item.question_count} 条提问
                          {typeof item.unique_students === "number" ? ` · ${item.unique_students} 人` : ""}
                        </span>
                      )}
                    </div>
                    {item.diagnosis && (
                      <p className="mt-1 text-xs leading-relaxed text-text-secondary">{item.diagnosis}</p>
                    )}
                    {item.student_behavior && item.student_behavior !== item.diagnosis && (
                      <p className="mt-1 text-xs leading-relaxed text-text-tertiary">学生表现：{item.student_behavior}</p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {suggestions.length > 0 && (
            <div className={executiveSummary || hasTaskSheetInsights || themes.length > 0 ? "border-t border-[var(--ws-color-border-secondary)] pt-4" : ""}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-text-secondary">教学建议</h3>
                <span className="font-mono text-xs tabular-nums text-text-tertiary">共 {suggestions.length} 条</span>
              </div>
              <ul className="divide-y divide-[var(--ws-color-border-secondary)] rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)]">
                {suggestions.map((item, index) => (
                  <li key={`sug-${index}`} className="px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {item.priority && (
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${priorityBadgeClass(item.priority)}`}>
                          {priorityLabel(item.priority)}
                        </span>
                      )}
                      {item.title && (
                        <span className="text-xs font-medium text-text-secondary">{item.title}</span>
                      )}
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-text-base">{item.action}</p>
                    {item.reason && (
                      <p className="mt-1 text-xs leading-relaxed text-text-secondary">依据：{item.reason}</p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

const HotAnalysisResultPage: React.FC = () => {
  const { loading, detail, error, retry } = useAnalysisDetail();
  if (loading) {
    return (
      <TaskAnalysisStateShell
        mode="loading"
        headerTitle="热点问题分析"
        title="正在加载热点问题分析"
      />
    );
  }
  if (!detail) {
    const errorTitle = error ?? "记录不存在";
    const isNotFound = errorTitle.includes("不存在");
    return (
      <TaskAnalysisStateShell
        mode="error"
        headerTitle="热点问题分析"
        title={errorTitle}
        onRetry={!isNotFound && typeof retry === "function" ? retry : undefined}
      />
    );
  }
  return <HotAnalysisResult detail={detail} />;
};

export const HotAnalysisResult: React.FC<{ detail: TaskAnalysisDetail }> = ({ detail }) => {
  const { resultData } = useNormalizedResult(detail);
  const model = useMemo(() => buildHotTimeline(resultData, detail), [resultData, detail]);
  const phases = useMemo(() => buildHotPhases(model), [model]);
  const totals = resultData.question_classification?.totals;
  const classifyState = resultData.classification_status;
  const audit = resultData.analysis_audit;
  const quality = resultData.data_quality;
  const auditNeedsReview = audit?.teacher_anchor_statistics_consistent === false || Boolean(audit?.warnings?.length);
  const granularity = model.step ? `${model.step / 60000} 分钟` : "未记录";
  const timeRange = model.start !== null && model.end !== null
    ? `${dayjs(model.start).format("YYYY-MM-DD HH:mm")} – ${dayjs(model.end).format(dayjs(model.start).isSame(model.end, "day") ? "HH:mm" : "YYYY-MM-DD HH:mm")}` : "未记录";

  const rawResult = resultData as Record<string, unknown>;
  const agentName = typeof rawResult.agent_name === "string" ? rawResult.agent_name.trim() : "";
  const agentDisplay = agentName || (detail?.agent_id ? `#${detail.agent_id}` : "");
  const hasTaskSheet = Boolean(detail.task_sheet?.trim());

  const contextItems = [
    ...(agentDisplay ? [{ key: "agent", label: "智能体", value: agentDisplay, icon: Bot, mono: !agentName }] : []),
    { key: "class", label: "班级", value: detail?.class_name || "全部班级", icon: Users, mono: false },
    { key: "range", label: "分析时段", value: timeRange, icon: Clock, mono: true },
    { key: "step", label: "统计粒度", value: granularity, icon: Layers, mono: true },
  ];

  const metrics: MetricTile[] = [
    {
      label: "参与学生",
      count: model.students,
      unit: "人",
      dotClass: "bg-[var(--ws-color-indigo)]",
      valueClass: "text-text-base",
    },
    {
      label: "有效提问",
      count: model.total,
      unit: "条",
      dotClass: totals ? "bg-info" : "bg-primary",
      valueClass: totals ? "text-text-base" : "text-primary",
    },
    ...(totals ? [
      {
        label: "回应教师",
        count: totals.response,
        unit: "条",
        dotClass: "bg-primary",
        valueClass: "text-text-base",
        share: formatShare(totals.response, model.total),
      },
      {
        label: "生成性问题",
        count: totals.generative,
        unit: "条",
        dotClass: "bg-[var(--ws-color-accent)]",
        valueClass: "text-[var(--ws-color-accent)]",
        share: formatShare(totals.generative, model.total),
      },
      {
        label: "无关",
        count: totals.unrelated,
        unit: "条",
        dotClass: "bg-text-tertiary",
        valueClass: "text-text-secondary",
        share: formatShare(totals.unrelated, model.total),
      },
    ] : [
      {
        label: "其中生成性问题",
        count: model.generative,
        unit: "条",
        dotClass: "bg-info",
        valueClass: "text-info",
        share: formatShare(model.generative, model.total),
      },
    ]),
  ];

  const exportOptions = useMemo(() => {
    const title = detail.title || "热点问题分析";
    const value = (number: number | null) => number === null ? "未记录" : String(number);
    const rows = model.points.map((point) => [intervalLabel(point), value(point.total), value(point.generative), value(point.students)]);
    const notes = ["生成性问题为有效学生提问中的迁移、延伸子集，按保存的分类自动识别，不等同于学习效果。", ...model.notices];
    const summary = `班级：${detail.class_name || "全部班级"}；分析时段：${timeRange}；统计粒度：${granularity}；参与学生：${displayCount(model.students, "人")}；有效提问：${displayCount(model.total, "条")}；其中生成性问题：${displayCount(model.generative, "条")}`;
    return reportDownloads("热点分析", title, detail.created_at, () => [
        "<!doctype html><html lang=\"zh-CN\"><meta charset=\"UTF-8\">",
        `<title>${escapeHtml(title)}</title><body><h1>${escapeHtml(title)}</h1><p>${escapeHtml(summary)}</p>`,
        "<table><thead><tr><th>时间段</th><th>有效提问</th><th>其中生成性</th><th>参与学生</th></tr></thead><tbody>",
        ...rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`),
        "</tbody></table>", ...notes.map((note) => `<p>${escapeHtml(note)}</p>`), "</body></html>",
      ], () => [
        `# ${title}`, "", summary, "", "| 时间段 | 有效提问 | 其中生成性 | 参与学生 |", "| --- | ---: | ---: | ---: |",
        ...rows.map((row) => `| ${row.join(" | ")} |`), "", ...phaseMarkdown(phases, model.subtypeLabels), ...notes,
      ]);
  }, [detail, model, phases, timeRange, granularity]);

  return (
    <SharedResultLayout
      detail={detail}
      exportOptions={exportOptions}
      showTaskSheet={hasTaskSheet}
      headerBadge={
        <span className="inline-flex shrink-0 items-center rounded-full bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary">
          热点分析
        </span>
      }
    >
      <div className="space-y-4">
        <section
          aria-label="分析基础信息"
          className="overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-surface"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] px-4 py-2.5 sm:px-5">
            <dl className="flex flex-wrap items-center gap-x-6 gap-y-1.5 text-xs">
              {contextItems.map(({ key, label, value, icon: Icon, mono }) => (
                <div key={key} className="inline-flex min-w-0 items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5 shrink-0 text-text-tertiary" aria-hidden="true" />
                  <dt className="shrink-0 text-text-tertiary">{label}</dt>
                  <dd
                    title={value}
                    className={`max-w-xs truncate font-medium text-text-base ${mono ? "font-mono tabular-nums" : ""}`}
                  >
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            {totals && totals.unclassified > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-2.5 py-0.5 font-mono text-xs font-medium tabular-nums text-warning">
                待确认 / 未归类 {totals.unclassified} 条
              </span>
            )}
          </div>
          <dl className={`grid grid-cols-2 gap-px bg-[var(--ws-color-border-secondary)] ${totals ? "sm:grid-cols-5" : "sm:grid-cols-3"}`}>
            {metrics.map((metric, index) => {
              const spanFullOnMobile = metrics.length % 2 === 1 && index === metrics.length - 1;
              return (
                <div
                  key={metric.label}
                  className={`bg-surface px-4 py-3.5 sm:px-5 ${spanFullOnMobile ? "col-span-2 sm:col-span-1" : ""}`}
                >
                  <dt className="flex items-center gap-1.5 text-xs font-medium text-text-tertiary">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${metric.dotClass}`} aria-hidden="true" />
                    <span className="truncate">{metric.label}</span>
                  </dt>
                  {metric.count === null ? (
                    <dd className="mt-1.5 text-sm font-medium text-text-tertiary">未记录</dd>
                  ) : (
                    <dd className="relative mt-1.5 flex items-baseline gap-1">
                      <span className="sr-only select-none">{`${metric.count} ${metric.unit}`}</span>
                      <span
                        aria-hidden="true"
                        className={`font-mono text-2xl font-semibold leading-none tracking-tight tabular-nums ${metric.valueClass}`}
                      >
                        {metric.count}
                      </span>
                      <span aria-hidden="true" className="text-xs font-normal text-text-tertiary">
                        {metric.unit}
                      </span>
                    </dd>
                  )}
                  {metric.share && (
                    <p className="mt-1.5 font-mono text-xs tabular-nums text-text-tertiary">{metric.share}</p>
                  )}
                </div>
              );
            })}
          </dl>
        </section>

        {auditNeedsReview && (
          <p
            role="status"
            className="flex items-start gap-2.5 rounded-md border border-[var(--ws-color-border-secondary)] border-l-2 border-l-warning bg-warning-soft px-4 py-2.5 text-xs leading-relaxed text-text-base"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <span>本次统计存在待复核项，可在下方“统计说明与任务单”查看。</span>
          </p>
        )}
        {classifyState?.status && classifyState.status !== "completed" && (
          <p
            role="status"
            className="flex items-start gap-2.5 rounded-md border border-[var(--ws-color-border-secondary)] border-l-2 border-l-info bg-[var(--ws-color-info-soft)] px-4 py-2.5 text-xs leading-relaxed text-text-secondary"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" aria-hidden="true" />
            <span>
              {classifyState.status === "skipped"
                ? `未配置分析智能体，未做回应 / 生成性归类${classifyState.reason ? `（${classifyState.reason}）` : ""}；生成性暂按关键词估计。`
                : classifyState.status === "empty"
                  ? "分析智能体未返回有效归类结果，生成性暂按关键词估计。"
                  : `部分问题未能归类：${classifyState.reason || ""}`}
            </span>
          </p>
        )}

        <HotQuestionTimeline model={model} />
        <HotPhaseList phases={phases} model={model} />
        <HotDeepInsightSection resultData={resultData} />

        <details className="group overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-surface text-xs text-text-secondary">
          <summary className="flex cursor-pointer list-none items-center gap-2.5 px-4 py-3.5 transition-colors hover:bg-[var(--ws-color-hover-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden sm:px-5">
            <ChevronRight
              className="h-4 w-4 shrink-0 text-text-tertiary transition-transform duration-150 group-open:rotate-90"
              aria-hidden="true"
            />
            <span className="text-base font-semibold text-text-base">统计说明与任务单</span>
            {auditNeedsReview && (
              <span className="inline-flex items-center rounded-full bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning">
                含待复核项
              </span>
            )}
            <span className="ml-auto shrink-0 text-xs text-text-tertiary group-open:hidden">展开</span>
            <span className="ml-auto hidden shrink-0 text-xs text-text-tertiary group-open:inline">收起</span>
          </summary>
          <div className="space-y-2.5 border-t border-[var(--ws-color-border-secondary)] px-4 py-3.5 leading-relaxed sm:px-5">
            <p>{totals
              ? "仅统计通过质量筛选的学生提问。回应 / 生成性 / 无关由分析智能体结合教学设计和教师提问逐条判断，计数由程序统计；生成性指与本课有关但不在回应任何教师提问的问题。归类不等同于学习效果评价。"
              : "仅统计通过质量筛选的学生提问，生成性问题按已保存的“迁移＋延伸”分类自动识别；该分类不等同于学习效果评价。"}</p>
            <p>教师提问仅用于时间定位，标记与学生提问的先后关系不代表因果关系。统计粒度：{granularity}。</p>
            <p className="text-text-tertiary">
              原始学生消息{" "}
              <span className="font-mono font-medium tabular-nums text-text-secondary">
                {quality?.raw_count ?? resultData.summary?.raw_count ?? "未记录"}
              </span>{" "}
              条，排除{" "}
              <span className="font-mono font-medium tabular-nums text-text-secondary">
                {quality?.excluded_count ?? audit?.excluded_event_count ?? "未记录"}
              </span>{" "}
              条。
              {!audit && "本记录未保存统计审计信息，不视为审计通过。"}
            </p>
            {auditNeedsReview && (
              <div className="space-y-1 rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] border-l-2 border-l-warning bg-warning-soft px-3 py-2 text-text-base">
                {audit?.warnings?.map((warning) => (
                  <p key={warning} className="text-warning">{auditLabels[warning] || `待复核：${warning}`}</p>
                ))}
                {!audit?.warnings?.length && (
                  <p className="text-warning">本记录的教师关联统计存在不一致，需回到原始记录复核。</p>
                )}
              </div>
            )}
            {hasTaskSheet && (
              <p className="border-t border-[var(--ws-color-border-secondary)] pt-2.5 text-text-tertiary">
                任务单原文已在页面顶部「任务单」折叠栏展示，可随时展开对照查看。
              </p>
            )}
          </div>
        </details>
      </div>
    </SharedResultLayout>
  );
};

export default HotAnalysisResultPage;
