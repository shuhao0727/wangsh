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
  const masteryRef = useRef<HTMLDivElement | null>(null);
  const wrongSectionRef = useRef<HTMLDivElement | null>(null);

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

  const masteryData = useMemo(() => records?.module_mastery || [], [records?.module_mastery]);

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
      grid: { top: "10%", right: "4%", bottom: "14%", left: "10%" },
      xAxis: {
        type: "category",
        data: trendData.map((d) => d.label),
        axisLabel: { color: palette.textSecondary, fontSize: 11 },
        axisLine: { lineStyle: { color: palette.border } },
      },
      yAxis: {
        type: "value",
        min: 0,
        max: 100,
        axisLabel: { color: palette.textSecondary, fontSize: 11, formatter: "{value}%" },
        splitLine: { lineStyle: { color: palette.border, type: "dashed" } },
      },
      series: [
        {
          type: "line",
          smooth: true,
          symbolSize: 7,
          data: trendData.map((d) => d.pct),
          lineStyle: { color: palette.primary },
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

  useEffect(() => {
    if (!masteryRef.current || masteryData.length === 0) return;
    const chart: ECharts = echarts.init(masteryRef.current, undefined, { renderer: "svg" });
    const palette = readChartPalette();
    chart.setOption({
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        renderMode: "richText",
        formatter: (params: Array<{ dataIndex: number }>) => {
          const item = masteryData[params[0]?.dataIndex ?? 0];
          return item ? item.module + "\n掌握率：" + item.rate + "%" : "";
        },
      },
      grid: { top: "6%", right: "6%", bottom: "12%", left: "2%", containLabel: true },
      xAxis: {
        type: "value",
        min: 0,
        max: 100,
        axisLabel: { color: palette.textSecondary, fontSize: 11, formatter: "{value}%" },
        splitLine: { lineStyle: { color: palette.border, type: "dashed" } },
      },
      yAxis: {
        type: "category",
        data: masteryData.map((m) => m.module),
        axisLabel: {
          color: palette.text,
          fontSize: 11,
          formatter: (val: string) => (val.length > 14 ? val.slice(0, 14) + "…" : val),
        },
        axisLine: { lineStyle: { color: palette.border } },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 16,
          data: masteryData.map((m) => ({
            value: m.rate,
            itemStyle: {
              color: m.rate >= 80 ? palette.success : m.rate >= 60 ? palette.primary : palette.warning,
              borderRadius: [0, 4, 4, 0],
            },
          })),
        },
      ],
    });
    chart.on("click", (params: { name?: string }) => {
      if (params.name) onPracticeModule(params.name);
    });
    const onResize = () => chart.resize();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      chart.dispose();
    };
  }, [masteryData, onPracticeModule]);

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

  return (
    <div className="it-exam-scroll-body">
      {/* 顶部无边框指标带 */}
      <div className="grid grid-cols-2 divide-y divide-border-secondary border-b border-border-secondary sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="px-5 py-3.5">
          <div className="text-xs text-text-tertiary">已练唯一母题</div>
          <div className="mt-1 text-xl font-bold text-text-base">
            {summary?.practiced_questions ?? 0}
            <span className="ml-1 text-xs font-normal text-text-tertiary">/ {overview?.bank_stats.total_unique ?? 0}</span>
          </div>
        </div>
        <div className="px-5 py-3.5">
          <div className="text-xs text-text-tertiary">待消灭错题</div>
          <div className="mt-1 text-xl font-bold text-destructive">{summary?.wrong_book_count ?? 0}</div>
        </div>
        <div className="px-5 py-3.5">
          <div className="text-xs text-text-tertiary">模拟考最高分</div>
          <div className="mt-1 text-xl font-bold text-primary">{summary?.best_mock_score ?? 0}</div>
        </div>
        <div className="px-5 py-3.5">
          <div className="text-xs text-text-tertiary">模拟考平均分</div>
          <div className="mt-1 text-xl font-bold text-[var(--ws-color-success)]">
            {summary?.avg_mock_score ?? 0}
            <span className="ml-1 text-xs font-normal text-text-tertiary">（{summary?.mock_attempt_count ?? 0} 次）</span>
          </div>
        </div>
      </div>

      {/* ECharts 双图 */}
      <div className="grid grid-cols-1 border-b border-border-secondary lg:grid-cols-2">
        <div className="p-5 lg:border-r lg:border-border-secondary space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-text-base">近 15 次练习与模考得分率趋势</h3>
            <span className="text-xs text-text-tertiary">单位：%</span>
          </div>
          {trendData.length > 0 ? (
            <div ref={trendRef} className="it-exam-chart-box" />
          ) : (
            <div className="flex h-44 items-center justify-center text-xs text-text-tertiary">
              完成首次练习或模拟考后自动生成曲线
            </div>
          )}
        </div>

        <div className="p-5 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-text-base">知识模块掌握率</h3>
            <span className="text-xs text-text-tertiary">点击柱条可练薄弱模块</span>
          </div>
          {masteryData.length > 0 ? (
            <div ref={masteryRef} className="it-exam-chart-box" />
          ) : (
            <div className="flex h-44 items-center justify-center text-xs text-text-tertiary">
              暂无模块掌握度统计
            </div>
          )}
        </div>
      </div>

      {/* 错题本（分页） + 历史成绩单（分页） */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div ref={wrongSectionRef} className="p-5 lg:col-span-6 lg:border-r lg:border-border-secondary space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-text-base">
              我的错题本（{filteredWrong.length}）
            </h3>
            <div className="flex items-center gap-1">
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
                    "rounded border-0 px-2 py-1 text-xs " +
                    (wrongSection === t.key
                      ? "bg-[var(--ws-color-primary-soft)] font-semibold text-primary"
                      : "bg-transparent text-text-tertiary hover:bg-[var(--ws-color-workspace-muted)]")
                  }
                >
                  {t.label}
                </button>
              ))}
              <Button
                size="sm"
                className="ml-1 h-7 px-2.5 text-xs"
                disabled={loading || !filteredWrong.length}
                onClick={() => onStartWrongRetry()}
              >
                <RotateCcw className="mr-1 h-3 w-3" />
                重练错题
              </Button>
            </div>
          </div>

          {filteredWrong.length === 0 ? (
            <div className="py-10 text-center text-xs text-text-tertiary">
              当前分类下暂无待消灭错题
            </div>
          ) : (
            <>
              <div className="divide-y divide-border-secondary">
                {pagedWrong.map((w) => (
                  <div key={w.question_id} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0 space-y-0.5">
                      <div className="truncate text-sm font-medium text-text-base">{w.title}</div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-text-tertiary">
                        <span>{getSectionLabel(w.section_type, w.question_type)}</span>
                        {w.knowledge_tag && <span>· {w.knowledge_tag}</span>}
                        <span className="text-destructive">· 错 {w.wrong_count} 次</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs text-text-secondary hover:text-[var(--ws-color-success)]"
                        onClick={() => onResolveWrongItem(w.question_id)}
                      >
                        <Check className="mr-1 h-3 w-3" />
                        已掌握
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs text-primary hover:bg-[var(--ws-color-primary-soft)]"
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
                className="flex flex-wrap items-center justify-between gap-2 border-t border-border-secondary pt-3 text-xs text-text-tertiary"
              >
                <div className="flex items-center gap-2">
                  <span>
                    第 {safeWrongPage} / {wrongTotalPages} 页 · 共 {filteredWrong.length} 道
                  </span>
                  <select
                    aria-label="错题本每页条数"
                    value={wrongPageSize}
                    onChange={(e) => setWrongPageSize(Number(e.target.value))}
                    className="h-7 rounded border-0 bg-[var(--ws-color-workspace-muted)] px-1.5 text-xs text-text-secondary focus:outline-none focus:ring-1 focus:ring-primary"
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
                    className="h-7 px-2 text-xs"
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
                          "h-7 min-w-7 rounded border-0 px-2 text-xs font-medium transition-colors " +
                          (item === safeWrongPage
                            ? "bg-primary text-white"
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
                    className="h-7 px-2 text-xs"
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
        </div>

        <div className="p-5 lg:col-span-6 space-y-3">
          <h3 className="text-sm font-semibold text-text-base">
            历史练习与模考记录（{allAttempts.length}）
          </h3>
          {allAttempts.length === 0 ? (
            <div className="py-10 text-center text-xs text-text-tertiary">暂无已提交的练习或模拟考记录</div>
          ) : (
            <>
              <div className="divide-y divide-border-secondary">
                {pagedAttempts.map((a) => {
                  const pct = a.total_score > 0 ? Math.round((a.earned_score * 100) / a.total_score) : 0;
                  return (
                    <div key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0 space-y-0.5">
                        <div className="truncate text-sm font-medium text-text-base">{a.title}</div>
                        <div className="text-xs text-text-tertiary">
                          {formatLocalDateTime(a.submitted_at)} · 用时 {formatDurationLabel(a.duration_seconds)}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <div className="text-right">
                          <div className="text-sm font-bold text-primary">
                            {a.earned_score} / {a.total_score}
                          </div>
                          <div className="text-xs text-text-tertiary">{pct}%</div>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs text-primary hover:bg-[var(--ws-color-primary-soft)]"
                          onClick={() => onReviewAttempt(a.id)}
                        >
                          <Eye className="mr-1 h-3.5 w-3.5" />
                          复盘
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {attemptTotalPages > 1 && (
                <nav
                  aria-label="历史记录分页"
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-border-secondary pt-3 text-xs text-text-tertiary"
                >
                  <span>
                    第 {safeAttemptPage} / {attemptTotalPages} 页 · 共 {allAttempts.length} 条
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs"
                      disabled={safeAttemptPage <= 1}
                      onClick={() => setAttemptPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      上一页
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs"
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
        </div>
      </div>
    </div>
  );
};

export default StudentRecordsView;
