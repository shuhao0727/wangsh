import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Eye, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { echarts, readChartPalette, type ECharts } from "@/lib/echarts";
import type { ExamOverviewResponse, StudentRecordsResponse } from "@/services/it/exam";
import { formatDurationLabel, formatLocalDateTime, getSectionLabel } from "./utils";

export function formatTrendTooltipPlainText(title: string, pct: number): string {
  return title + "\n得分率：" + pct + "%";
}

const DEFAULT_WRONG_PAGE_SIZE = 20;
const WRONG_PAGE_SIZE_OPTIONS = [10, 20, 50] as const;
const ATTEMPT_PAGE_SIZE = 10;

interface StudentRecordsViewProps {
  overview: ExamOverviewResponse | null;
  records: StudentRecordsResponse | null;
  loading: boolean;
  onStartWrongRetry: (opts?: { questionId?: number; questionType?: string }) => void;
  onResolveWrongItem: (questionId: number) => void;
  onReviewAttempt: (attemptId: number) => void;
  onPracticeModule: (moduleName: string) => void;
}

function buildPageNumbers(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | "ellipsis"> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push("ellipsis");
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push("ellipsis");
  pages.push(total);
  return pages;
}

function getMasteryTone(rate: number): {
  barColor: string;
  textClass: string;
  label: string;
} {
  if (rate >= 80) {
    return {
      barColor: "var(--ws-color-success)",
      textClass: "text-[var(--ws-color-success)]",
      label: "掌握良好",
    };
  }
  if (rate >= 60) {
    return {
      barColor: "var(--ws-color-primary)",
      textClass: "text-primary",
      label: "待巩固",
    };
  }
  return {
    barColor: "var(--ws-color-warning)",
    textClass: "text-[var(--ws-color-warning)]",
    label: "需强化",
  };
}

function getScoreBadgeClass(pct: number): string {
  if (pct >= 80) {
    return "border-[color-mix(in_srgb,var(--ws-color-success)_28%,transparent)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]";
  }
  if (pct >= 60) {
    return "border-[color-mix(in_srgb,var(--ws-color-primary)_28%,transparent)] bg-[var(--ws-color-primary-soft)] text-primary";
  }
  return "border-[color-mix(in_srgb,var(--ws-color-warning)_30%,transparent)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]";
}

const StudentRecordsView: React.FC<StudentRecordsViewProps> = ({
  overview,
  records,
  loading,
  onStartWrongRetry,
  onResolveWrongItem,
  onReviewAttempt,
  onPracticeModule,
}) => {
  const [wrongSection, setWrongSection] = useState<string>("all");
  const [wrongPage, setWrongPage] = useState<number>(1);
  const [wrongPageSize, setWrongPageSize] = useState<number>(DEFAULT_WRONG_PAGE_SIZE);
  const [attemptPage, setAttemptPage] = useState<number>(1);
  const trendRef = useRef<HTMLDivElement | null>(null);
  const wrongSectionRef = useRef<HTMLElement | null>(null);

  const trendData = useMemo(() => {
    const list = [...(records?.attempts || [])].slice(0, 15).reverse();
    return list.map((a, idx) => {
      const localDt = formatLocalDateTime(a.submitted_at);
      return {
        label: localDt ? localDt.slice(5, 10) : "第" + (idx + 1) + "次",
        pct: a.total_score > 0 ? Math.round((a.earned_score * 1000) / a.total_score) / 10 : 0,
        title: a.title,
      };
    });
  }, [records?.attempts]);

  const masteryData = useMemo(
    () =>
      [...(records?.module_mastery || [])].sort((a, b) =>
        a.module.localeCompare(b.module, "zh-CN", { numeric: true }),
      ),
    [records?.module_mastery],
  );

  useEffect(() => {
    if (!trendRef.current || trendData.length === 0) return;
    const chart: ECharts = echarts.init(trendRef.current, undefined, { renderer: "svg" });
    const palette = readChartPalette();
    chart.setOption({
      tooltip: {
        trigger: "axis",
        renderMode: "richText",
        formatter: (params: Array<{ dataIndex: number }>) => {
          const item = trendData[params[0]?.dataIndex ?? 0];
          return item ? formatTrendTooltipPlainText(item.title, item.pct) : "";
        },
      },
      grid: { top: "12%", right: "4%", bottom: "14%", left: "10%" },
      xAxis: {
        type: "category",
        data: trendData.map((d) => d.label),
        axisLabel: { color: palette.textSecondary, fontSize: 12 },
        axisLine: { lineStyle: { color: palette.border } },
      },
      yAxis: {
        type: "value",
        min: 0,
        max: 100,
        axisLabel: { color: palette.textSecondary, fontSize: 12, formatter: "{value}%" },
        splitLine: { lineStyle: { color: palette.border, type: "dashed" } },
      },
      series: [
        {
          type: "line",
          smooth: true,
          symbolSize: 7,
          data: trendData.map((d) => d.pct),
          lineStyle: { color: palette.primary, width: 2 },
          itemStyle: { color: palette.primary },
          areaStyle: { color: palette.primarySoft },
        },
      ],
    });
    const onResize = () => chart.resize();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      chart.dispose();
    };
  }, [trendData]);

  const filteredWrong = useMemo(() => {
    const list = records?.wrong_book || [];
    if (wrongSection === "all") return list;
    return list.filter((w) => w.section_type === wrongSection);
  }, [records?.wrong_book, wrongSection]);

  const wrongTotalPages = Math.max(1, Math.ceil(filteredWrong.length / wrongPageSize));
  const safeWrongPage = Math.min(wrongPage, wrongTotalPages);
  const pagedWrong = useMemo(() => {
    const start = (safeWrongPage - 1) * wrongPageSize;
    return filteredWrong.slice(start, start + wrongPageSize);
  }, [filteredWrong, safeWrongPage, wrongPageSize]);

  useEffect(() => {
    setWrongPage(1);
  }, [wrongSection, wrongPageSize]);

  const goWrongPage = (next: number) => {
    const clamped = Math.max(1, Math.min(wrongTotalPages, next));
    setWrongPage(clamped);
    wrongSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  useEffect(() => {
    if (wrongPage > wrongTotalPages) {
      setWrongPage(wrongTotalPages);
    }
  }, [wrongPage, wrongTotalPages]);

  const allAttempts = useMemo(() => records?.attempts || [], [records?.attempts]);
  const attemptTotalPages = Math.max(1, Math.ceil(allAttempts.length / ATTEMPT_PAGE_SIZE));
  const safeAttemptPage = Math.min(attemptPage, attemptTotalPages);
  const pagedAttempts = useMemo(() => {
    const start = (safeAttemptPage - 1) * ATTEMPT_PAGE_SIZE;
    return allAttempts.slice(start, start + ATTEMPT_PAGE_SIZE);
  }, [allAttempts, safeAttemptPage]);

  const summary = overview?.student_summary;
  const practicedCount = summary?.practiced_questions ?? 0;
  const totalUnique = overview?.bank_stats.total_unique ?? 0;
  const coveragePct = totalUnique > 0 ? Math.min(100, Math.round((practicedCount * 100) / totalUnique)) : 0;
  const wrongCount = summary?.wrong_book_count ?? 0;
  const bestMockScore = summary?.best_mock_score ?? 0;
  const avgMockScore = summary?.avg_mock_score ?? 0;
  const mockAttemptCount = summary?.mock_attempt_count ?? 0;
  const latestTrendPct = trendData.length > 0 ? trendData[trendData.length - 1].pct : null;

  return (
    <div className="it-exam-scroll-body">
      {/* 顶部一体 KPI 指标带（零套娃卡片，发丝线分隔 + 等宽对齐） */}
      <section
        aria-label="学习概况指标"
        className="grid grid-cols-2 border-b border-[var(--ws-color-border-secondary)] bg-[color-mix(in_srgb,var(--ws-color-surface-2)_36%,var(--ws-color-surface))] sm:grid-cols-4"
      >
        <div className="space-y-1.5 border-b border-r border-[var(--ws-color-border-secondary)] px-6 py-5 sm:border-b-0">
          <div className="flex items-center justify-between gap-2 text-xs text-text-secondary">
            <span>已练唯一母题</span>
            <span className="font-mono tabular-nums text-text-tertiary">{coveragePct}%</span>
          </div>
          <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
            <span className="text-2xl font-bold leading-none text-text-base">{practicedCount}</span>
            <span className="text-xs text-text-tertiary">/ {totalUnique} 题</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--ws-color-surface-3)]">
            <div
              className="h-full rounded-full bg-primary transition-[width]"
              style={{ width: coveragePct + "%" }}
            />
          </div>
        </div>

        <div className="space-y-1.5 border-b border-[var(--ws-color-border-secondary)] px-6 py-5 sm:border-b-0 sm:border-r">
          <div className="flex items-center gap-1.5 text-xs text-text-secondary">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: wrongCount > 0 ? "var(--ws-color-error)" : "var(--ws-color-success)" }}
            />
            <span>待消灭错题</span>
          </div>
          <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
            <span
              className={
                "text-2xl font-bold leading-none " +
                (wrongCount > 0 ? "text-destructive" : "text-[var(--ws-color-success)]")
              }
            >
              {wrongCount}
            </span>
            <span className="text-xs text-text-tertiary">道</span>
          </div>
          <div className="text-xs text-text-tertiary">
            {wrongCount > 0 ? "支持按题型筛选针对性重练" : "当前错题已全部清空"}
          </div>
        </div>

        <div className="space-y-1.5 border-r border-[var(--ws-color-border-secondary)] px-6 py-5">
          <div className="flex items-center gap-1.5 text-xs text-text-secondary">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: "var(--ws-color-primary)" }}
            />
            <span>模拟考最高分</span>
          </div>
          <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
            <span className="text-2xl font-bold leading-none text-primary">{bestMockScore}</span>
            <span className="text-xs text-text-tertiary">/ 100 分</span>
          </div>
          <div className="text-xs text-text-tertiary">全真 100 分标准卷历史最佳</div>
        </div>

        <div className="space-y-1.5 px-6 py-5">
          <div className="flex items-center gap-1.5 text-xs text-text-secondary">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: "var(--ws-color-success)" }}
            />
            <span>模拟考平均分</span>
          </div>
          <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
            <span className="text-2xl font-bold leading-none text-[var(--ws-color-success)]">{avgMockScore}</span>
            <span className="text-xs text-text-tertiary">分</span>
          </div>
          <div className="font-mono text-xs tabular-nums text-text-tertiary">
            累计完成 {mockAttemptCount} 次模考
          </div>
        </div>
      </section>

      {/* 学情分析双栏：左趋势折线图 + 右模块掌握度进度条 */}
      <div className="grid grid-cols-1 border-b border-[var(--ws-color-border-secondary)] lg:grid-cols-12">
        <section className="space-y-3 border-b border-[var(--ws-color-border-secondary)] p-6 lg:col-span-6 lg:border-b-0 lg:border-r">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-text-base">近 15 次练习与模考得分率趋势</h3>
              {latestTrendPct !== null && (
                <span className="rounded-sm border border-[color-mix(in_srgb,var(--ws-color-primary)_26%,transparent)] bg-[var(--ws-color-primary-soft)] px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-primary">
                  最近 {latestTrendPct}%
                </span>
              )}
            </div>
            <span className="text-xs text-text-tertiary">单位：%</span>
          </div>
          {trendData.length > 0 ? (
            <div ref={trendRef} className="it-exam-chart-box" />
          ) : (
            <div className="flex h-48 items-center justify-center rounded-md border border-[var(--ws-color-border-secondary)] bg-[color-mix(in_srgb,var(--ws-color-surface-2)_36%,var(--ws-color-surface))] text-xs text-text-tertiary">
              完成首次练习或模拟考后自动生成得分率曲线
            </div>
          )}
        </section>

        <section className="space-y-3 p-6 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-text-base">知识模块掌握度</h3>
              {masteryData.length > 0 && (
                <span className="font-mono text-xs tabular-nums text-text-tertiary">
                  共 {masteryData.length} 个模块
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-text-tertiary">
              <span className="inline-flex items-center gap-1">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: "var(--ws-color-success)" }}
                />
                ≥80%
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: "var(--ws-color-primary)" }}
                />
                60–79%
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: "var(--ws-color-warning)" }}
                />
                &lt;60%
              </span>
            </div>
          </div>

          {masteryData.length > 0 ? (
            <div className="max-h-[15.5rem] divide-y divide-[var(--ws-color-border-secondary)] overflow-y-auto pr-1">
              {masteryData.map((m) => {
                const clampedRate = Math.max(0, Math.min(100, m.rate));
                const tone = getMasteryTone(clampedRate);
                return (
                  <button
                    key={m.module}
                    type="button"
                    onClick={() => onPracticeModule(m.module)}
                    title={"点击针对「" + m.module + "」专项练习"}
                    className="group block w-full space-y-2 rounded-sm px-2.5 py-2.5 text-left transition-colors hover:bg-[var(--ws-table-row-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)]"
                  >
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="min-w-0 truncate font-medium text-text-base group-hover:text-primary">
                        {m.module}
                      </span>
                      <div className="flex shrink-0 items-center gap-2.5 font-mono tabular-nums">
                        <span className="text-text-tertiary">
                          {m.mastered}/{m.practiced} 题
                        </span>
                        <span className={"w-11 text-right font-semibold " + tone.textClass}>
                          {clampedRate}%
                        </span>
                        <span className="hidden text-xs font-sans text-primary opacity-0 transition-opacity group-hover:opacity-100 sm:inline">
                          专项练
                        </span>
                      </div>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--ws-color-surface-3)]">
                      <div
                        className="h-full rounded-full transition-[width]"
                        style={{ width: clampedRate + "%", backgroundColor: tone.barColor }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex h-48 items-center justify-center rounded-md border border-[var(--ws-color-border-secondary)] bg-[color-mix(in_srgb,var(--ws-color-surface-2)_36%,var(--ws-color-surface))] text-xs text-text-tertiary">
              暂无模块掌握度统计，完成练习后自动汇总
            </div>
          )}
        </section>
      </div>

      {/* 错题本列表（全宽连续排布，避免窄列截断与挤压） */}
      <section
        ref={wrongSectionRef}
        className="space-y-4 border-b border-[var(--ws-color-border-secondary)] px-6 py-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-text-base">我的错题本</h3>
            <span className="inline-flex items-center rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-mono text-xs tabular-nums text-text-secondary">
              {filteredWrong.length} 道
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { key: "all", label: "全部" },
              { key: "choice", label: "选择" },
              { key: "operation", label: "操作" },
              { key: "comprehensive", label: "综合" },
            ].map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setWrongSection(t.key)}
                className={
                  "it-exam-filter-pill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)] focus-visible:ring-offset-1" +
                  (wrongSection === t.key ? " it-exam-filter-pill-active" : "")
                }
              >
                {t.label}
              </button>
            ))}
            <Button
              size="sm"
              className="ml-1 h-[var(--ws-control-height)] px-3.5 text-xs shadow-none"
              disabled={loading || !filteredWrong.length}
              onClick={() => onStartWrongRetry()}
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              重练错题
            </Button>
          </div>
        </div>

        {filteredWrong.length === 0 ? (
          <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[color-mix(in_srgb,var(--ws-color-surface-2)_34%,var(--ws-color-surface))] py-10 text-center text-xs text-text-tertiary">
            当前分类下暂无待消灭错题
          </div>
        ) : (
          <>
            <div className="divide-y divide-[var(--ws-color-border-secondary)] border-y border-[var(--ws-color-border-secondary)]">
              {pagedWrong.map((w) => (
                <div
                  key={w.question_id}
                  className="flex flex-col justify-between gap-3 px-3 py-3 transition-colors hover:bg-[var(--ws-table-row-hover)] sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="truncate text-sm font-medium text-text-base" title={w.title}>
                      {w.title}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-text-tertiary">
                      <span className="inline-flex items-center rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 text-text-secondary">
                        {getSectionLabel(w.section_type, w.question_type)}
                      </span>
                      {w.knowledge_tag && (
                        <span className="truncate max-w-[22rem]" title={w.knowledge_tag}>
                          {w.knowledge_tag}
                        </span>
                      )}
                      <span className="font-mono tabular-nums text-text-secondary">
                        上次 {w.last_score} / {w.max_score} 分
                      </span>
                      <span className="inline-flex items-center rounded-sm border border-[color-mix(in_srgb,var(--ws-color-error)_26%,transparent)] bg-[var(--ws-color-error-soft)] px-1.5 py-0.5 font-mono font-medium tabular-nums text-destructive">
                        错 {w.wrong_count} 次
                      </span>
                      {w.last_practiced_at && (
                        <span className="font-mono tabular-nums">
                          {formatLocalDateTime(w.last_practiced_at)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-[var(--ws-control-height-sm)] px-2.5 text-xs text-text-secondary shadow-none hover:bg-[var(--ws-color-success-soft)] hover:text-[var(--ws-color-success)]"
                      onClick={() => onResolveWrongItem(w.question_id)}
                    >
                      <Check className="mr-1 h-3.5 w-3.5" />
                      已掌握
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-[var(--ws-control-height-sm)] border-[var(--ws-color-border)] bg-surface px-3 text-xs text-primary shadow-none hover:border-[color-mix(in_srgb,var(--ws-color-primary)_44%,var(--ws-color-border))] hover:bg-[var(--ws-color-primary-soft)] hover:text-primary"
                      onClick={() =>
                        onStartWrongRetry({ questionId: w.question_id, questionType: w.question_type })
                      }
                    >
                      <Play className="mr-1 h-3 w-3" />
                      重做
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <nav
              aria-label="错题本分页"
              className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-text-tertiary"
            >
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono tabular-nums">
                  第 {safeWrongPage} / {wrongTotalPages} 页 · 共 {filteredWrong.length} 道
                </span>
                <select
                  aria-label="错题本每页条数"
                  value={wrongPageSize}
                  onChange={(e) => setWrongPageSize(Number(e.target.value))}
                  className="it-exam-select it-exam-select-sm font-mono tabular-nums"
                >
                  {WRONG_PAGE_SIZE_OPTIONS.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz} 道/页
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-[var(--ws-control-height-sm)] px-2.5 text-xs shadow-none"
                  disabled={safeWrongPage <= 1}
                  onClick={() => goWrongPage(safeWrongPage - 1)}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  上一页
                </Button>
                {buildPageNumbers(safeWrongPage, wrongTotalPages).map((item, idx) =>
                  item === "ellipsis" ? (
                    <span key={"e-" + idx} className="px-1">
                      …
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      onClick={() => goWrongPage(item)}
                      aria-current={item === safeWrongPage ? "page" : undefined}
                      className={
                        "h-[var(--ws-control-height-sm)] min-w-7 rounded-sm border-0 px-2 font-mono text-xs font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)] " +
                        (item === safeWrongPage
                          ? "bg-primary text-primary-foreground"
                          : "bg-transparent text-text-secondary hover:bg-[var(--ws-color-workspace-muted)]")
                      }
                    >
                      {item}
                    </button>
                  ),
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-[var(--ws-control-height-sm)] px-2.5 text-xs shadow-none"
                  disabled={safeWrongPage >= wrongTotalPages}
                  onClick={() => goWrongPage(safeWrongPage + 1)}
                >
                  下一页
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </nav>
          </>
        )}
      </section>

      {/* 历史练习与模考记录表（标准对齐表格，右对齐等宽数字列） */}
      <section className="space-y-4 px-6 py-5 pb-10">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-text-base">历史练习与模考记录</h3>
            <span className="inline-flex items-center rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-mono text-xs tabular-nums text-text-secondary">
              共 {allAttempts.length} 条
            </span>
          </div>
        </div>

        {allAttempts.length === 0 ? (
          <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[color-mix(in_srgb,var(--ws-color-surface-2)_34%,var(--ws-color-surface))] py-10 text-center text-xs text-text-tertiary">
            暂无已提交的练习或模拟考记录
          </div>
        ) : (
          <>
            <div className="overflow-x-auto border-y border-[var(--ws-color-border-secondary)]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-table-header-bg)] text-text-secondary">
                    <th className="px-3.5 py-2.5 font-semibold">考试 / 练习名称</th>
                    <th className="whitespace-nowrap px-3.5 py-2.5 font-semibold">提交时间</th>
                    <th className="whitespace-nowrap px-3.5 py-2.5 text-right font-semibold">用时</th>
                    <th className="whitespace-nowrap px-3.5 py-2.5 text-right font-semibold">得分</th>
                    <th className="whitespace-nowrap px-3.5 py-2.5 text-right font-semibold">得分率</th>
                    <th className="whitespace-nowrap px-3.5 py-2.5 text-right font-semibold">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ws-color-border-secondary)]">
                  {pagedAttempts.map((a) => {
                    const pct = a.total_score > 0 ? Math.round((a.earned_score * 100) / a.total_score) : 0;
                    return (
                      <tr
                        key={a.id}
                        className="transition-colors hover:bg-[var(--ws-table-row-hover)]"
                      >
                        <td className="max-w-[22rem] px-3.5 py-3">
                          <div className="truncate text-sm font-medium text-text-base" title={a.title}>
                            {a.title}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-3 font-mono tabular-nums text-text-secondary">
                          {formatLocalDateTime(a.submitted_at)}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-3 text-right font-mono tabular-nums text-text-secondary">
                          {formatDurationLabel(a.duration_seconds)}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-3 text-right font-mono text-sm font-semibold tabular-nums text-text-base">
                          {a.earned_score}
                          <span className="font-normal text-text-tertiary"> / {a.total_score}</span>
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-3 text-right">
                          <span
                            className={
                              "inline-flex min-w-12 justify-center rounded-sm border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums " +
                              getScoreBadgeClass(pct)
                            }
                          >
                            {pct}%
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-3 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-[var(--ws-control-height-sm)] border-[var(--ws-color-border)] bg-surface px-2.5 text-xs text-primary shadow-none hover:border-[color-mix(in_srgb,var(--ws-color-primary)_44%,var(--ws-color-border))] hover:bg-[var(--ws-color-primary-soft)] hover:text-primary"
                            onClick={() => onReviewAttempt(a.id)}
                          >
                            <Eye className="mr-1 h-3.5 w-3.5" />
                            复盘
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {attemptTotalPages > 1 && (
              <nav
                aria-label="历史记录分页"
                className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-text-tertiary"
              >
                <span className="font-mono tabular-nums">
                  第 {safeAttemptPage} / {attemptTotalPages} 页 · 共 {allAttempts.length} 条
                </span>
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-[var(--ws-control-height-sm)] px-2.5 text-xs shadow-none"
                    disabled={safeAttemptPage <= 1}
                    onClick={() => setAttemptPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    上一页
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-[var(--ws-control-height-sm)] px-2.5 text-xs shadow-none"
                    disabled={safeAttemptPage >= attemptTotalPages}
                    onClick={() => setAttemptPage((p) => Math.min(attemptTotalPages, p + 1))}
                  >
                    下一页
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </nav>
            )}
          </>
        )}
      </section>
    </div>
  );
};

export default StudentRecordsView;
