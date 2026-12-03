import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Eye, Loader2, RefreshCw, RotateCcw } from "lucide-react";
import EmptyState from "@/components/Common/EmptyState";
import { Button } from "@/components/ui/button";
import { DataTablePagination } from "@/components/ui/data-table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { echarts, readChartPalette, type ECharts } from "@/lib/echarts";
import { showMessage } from "@/lib/toast";
import {
  itExamApi,
  type AdminAnalyticsResponse,
  type AttemptDetailResponse,
} from "@/services/it/exam";
import AttemptReviewDialog from "@/pages/ITTechnology/itExam/AttemptReviewDialog";
import ExamImageLightbox from "@/pages/ITTechnology/itExam/ExamImageLightbox";
import { extractErrorMessage, formatDurationLabel, formatExamTimestamp } from "@/pages/ITTechnology/itExam/utils";

export const RECORD_PAGE_SIZE = 20;
export const UNSET_STUDY_YEAR_TOKEN = "__UNSET__";
const CLASS_SCOPE_SEP = "::";
const ALL_FILTER_VALUE = "__all__";

export function encodeClassScopeKey(studyYear: string, className: string): string {
  const normalizedYear = studyYear.trim() || UNSET_STUDY_YEAR_TOKEN;
  return normalizedYear + CLASS_SCOPE_SEP + className;
}

export function resolveAnalyticsScope(
  selectedYear: string,
  selectedClassKey: string,
): { study_year?: string; class_name?: string } {
  if (!selectedClassKey) {
    return { study_year: selectedYear || undefined, class_name: undefined };
  }
  const sepIdx = selectedClassKey.indexOf(CLASS_SCOPE_SEP);
  if (sepIdx >= 0) {
    const scopeYear = selectedClassKey.slice(0, sepIdx);
    const scopeClass = selectedClassKey.slice(sepIdx + CLASS_SCOPE_SEP.length);
    return {
      study_year: scopeYear || selectedYear || UNSET_STUDY_YEAR_TOKEN,
      class_name: scopeClass || undefined,
    };
  }
  return { study_year: selectedYear || undefined, class_name: selectedClassKey };
}

function extractModuleOrder(name: string): number {
  const m = /^\s*(\d+)\s*[.、]/.exec(name);
  return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER;
}

function formatModuleAxisLabel(label: string, maxUnits = 20): string {
  let units = 0;
  let cut = 0;
  for (let i = 0; i < label.length; i += 1) {
    const code = label.charCodeAt(i);
    const w = code > 127 ? 2 : 1;
    if (units + w > maxUnits) {
      return `${label.slice(0, cut).trimEnd()}…`;
    }
    units += w;
    cut = i + 1;
  }
  return label;
}

const AnalyticsTab: React.FC = () => {
  const [studyYear, setStudyYear] = useState("");
  const [selectedClassKey, setSelectedClassKey] = useState("");
  const [modeFilter, setModeFilter] = useState("");
  const [data, setData] = useState<AdminAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [recordPage, setRecordPage] = useState(1);
  const [recordPageSize, setRecordPageSize] = useState(RECORD_PAGE_SIZE);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewDetail, setReviewDetail] = useState<AttemptDetailResponse | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  const masteryRef = useRef<HTMLDivElement | null>(null);
  const trendRef = useRef<HTMLDivElement | null>(null);

  const activeScope = useMemo(
    () => resolveAnalyticsScope(studyYear, selectedClassKey),
    [studyYear, selectedClassKey],
  );

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await itExamApi.getAdminAnalytics({
        study_year: activeScope.study_year,
        class_name: activeScope.class_name,
        mode: modeFilter || undefined,
        page: recordPage,
        page_size: recordPageSize,
      });
      setData(res);
    } catch (err) {
      const msg = extractErrorMessage(err, "加载成绩与学情数据失败");
      setError(msg);
      showMessage.error(msg);
    } finally {
      setLoading(false);
    }
  }, [activeScope.study_year, activeScope.class_name, modeFilter, recordPage, recordPageSize]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const filteredClasses = useMemo(() => {
    const list = data?.available_classes || [];
    if (!studyYear) return list;
    return list.filter((c) => c.study_year === studyYear);
  }, [data?.available_classes, studyYear]);

  useEffect(() => {
    const container = masteryRef.current;
    if (!container || !data?.module_mastery.length) return;
    const sortedMastery = [...data.module_mastery].sort((a, b) => {
      const diff = extractModuleOrder(a.module) - extractModuleOrder(b.module);
      return diff !== 0 ? diff : a.module.localeCompare(b.module, "zh-CN");
    });
    const chart: ECharts = echarts.init(container, undefined, { renderer: "svg" });
    const palette = readChartPalette();
    chart.setOption({
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        valueFormatter: (value: unknown) => `${value}%`,
      },
      grid: { top: "4%", right: "12%", bottom: "10%", left: "2%", containLabel: true },
      xAxis: {
        type: "value",
        min: 0,
        max: 100,
        axisLabel: { color: palette.textSecondary, fontSize: 12, formatter: "{value}%" },
        splitLine: { lineStyle: { color: palette.border, type: "dashed" } },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: sortedMastery.map((m) => m.module),
        axisLine: { lineStyle: { color: palette.border } },
        axisTick: { show: false },
        axisLabel: {
          color: palette.text,
          fontSize: 12,
          interval: 0,
          formatter: (val: string) => formatModuleAxisLabel(val, 20),
        },
      },
      series: [
        {
          name: "平均掌握率",
          type: "bar",
          barMaxWidth: 12,
          label: {
            show: true,
            position: "right",
            distance: 6,
            formatter: "{c}%",
            color: palette.textSecondary,
            fontSize: 12,
          },
          data: sortedMastery.map((m) => ({
            value: m.rate,
            itemStyle: {
              color: m.rate >= 80 ? palette.success : m.rate >= 60 ? palette.primary : palette.warning,
              borderRadius: [0, 4, 4, 0],
            },
          })),
        },
      ],
    });
    const onResize = () => chart.resize();
    window.addEventListener("resize", onResize);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => {
        chart.resize();
      });
      observer.observe(container);
    }
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", onResize);
      chart.dispose();
    };
  }, [data?.module_mastery]);

  useEffect(() => {
    const container = trendRef.current;
    if (!container || !data?.daily_trend.length) return;
    const chart: ECharts = echarts.init(container, undefined, { renderer: "svg" });
    const palette = readChartPalette();
    chart.setOption({
      tooltip: {
        trigger: "axis",
        valueFormatter: (value: unknown) => `${value}%`,
      },
      grid: { top: "6%", right: "4%", bottom: "10%", left: "2%", containLabel: true },
      xAxis: {
        type: "category",
        data: data.daily_trend.map((d) => d.date),
        axisLine: { lineStyle: { color: palette.border } },
        axisTick: { show: false },
        axisLabel: { color: palette.textSecondary, fontSize: 12 },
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
          name: "日均得分率",
          type: "line",
          smooth: true,
          symbolSize: 6,
          data: data.daily_trend.map((d) => d.avg_percent),
          lineStyle: { color: palette.primary },
          itemStyle: { color: palette.primary },
          areaStyle: { color: palette.primarySoft },
        },
      ],
    });
    const onResize = () => chart.resize();
    window.addEventListener("resize", onResize);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => {
        chart.resize();
      });
      observer.observe(container);
    }
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", onResize);
      chart.dispose();
    };
  }, [data?.daily_trend]);

  const handleExport = async () => {
    setExporting(true);
    try {
      await itExamApi.exportAdminAnalyticsExcel({
        study_year: activeScope.study_year,
        class_name: activeScope.class_name,
        mode: modeFilter || undefined,
      });
      showMessage.success("成绩单 Excel 已开始下载");
    } catch (err) {
      showMessage.error(extractErrorMessage(err, "导出成绩单失败"));
    } finally {
      setExporting(false);
    }
  };

  const handleInspectAttempt = async (attemptId: number) => {
    setReviewOpen(true);
    setReviewLoading(true);
    setReviewDetail(null);
    try {
      const detail = await itExamApi.getAdminAttemptDetail(attemptId);
      setReviewDetail(detail);
    } catch (err) {
      showMessage.error(extractErrorMessage(err, "加载学生答卷明细失败"));
      setReviewOpen(false);
    } finally {
      setReviewLoading(false);
    }
  };

  const hasFilters = Boolean(studyYear || selectedClassKey || modeFilter);
  const passRate = data?.summary.pass_rate ?? 0;
  const passRateColor =
    passRate >= 80 ? "text-success" : passRate >= 60 ? "text-primary" : "text-warning";

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-0.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--ws-color-border-secondary)] pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={studyYear || ALL_FILTER_VALUE}
            onValueChange={(value) => {
              setStudyYear(value === ALL_FILTER_VALUE ? "" : value);
              setSelectedClassKey("");
              setRecordPage(1);
            }}
          >
            <SelectTrigger aria-label="按学年筛选" className="h-[var(--ws-control-height)] w-36 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_FILTER_VALUE}>全部学年</SelectItem>
              {(data?.study_years || []).map((yr) => (
                <SelectItem key={yr} value={yr}>{yr} 学年</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={selectedClassKey || ALL_FILTER_VALUE}
            onValueChange={(value) => {
              setSelectedClassKey(value === ALL_FILTER_VALUE ? "" : value);
              setRecordPage(1);
            }}
          >
            <SelectTrigger aria-label="按班级筛选" className="h-[var(--ws-control-height)] w-48 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_FILTER_VALUE}>全部班级</SelectItem>
              {filteredClasses.map((c) => {
                const scopeVal = encodeClassScopeKey(c.study_year, c.class_name);
                return (
                  <SelectItem key={scopeVal} value={scopeVal}>
                    {c.study_year ? c.study_year + " · " : "未设学年 · "}
                    {c.class_name}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>

          <Select
            value={modeFilter || ALL_FILTER_VALUE}
            onValueChange={(value) => {
              setModeFilter(value === ALL_FILTER_VALUE ? "" : value);
              setRecordPage(1);
            }}
          >
            <SelectTrigger aria-label="按练习模式筛选" className="h-[var(--ws-control-height)] w-36 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_FILTER_VALUE}>全部模式</SelectItem>
              <SelectItem value="mock">仅模拟考试</SelectItem>
              <SelectItem value="choice">选择专项</SelectItem>
              <SelectItem value="operation">操作实训</SelectItem>
              <SelectItem value="comprehensive">综合分析</SelectItem>
            </SelectContent>
          </Select>

          {hasFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-[var(--ws-control-height)] px-2.5 text-text-secondary hover:text-text-base"
              onClick={() => {
                setStudyYear("");
                setSelectedClassKey("");
                setModeFilter("");
                setRecordPage(1);
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              重置
            </Button>
          ) : null}
        </div>

        <Button
          variant="outline"
          className="h-[var(--ws-control-height)]"
          disabled={exporting}
          onClick={() => void handleExport()}
        >
          {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Download className="h-3.5 w-3.5" aria-hidden="true" />}
          导出 Excel 成绩单
        </Button>
      </div>

      {error && !data ? (
        <div className="flex items-center justify-center py-12">
          <EmptyState
            variant="error"
            description={error}
            action={
              <Button variant="outline" size="sm" onClick={() => void loadAnalytics()}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                重试
              </Button>
            }
          />
        </div>
      ) : loading && !data ? (
        <div
          role="status"
          className="flex items-center justify-center gap-2 py-16 text-xs text-text-tertiary"
        >
          <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
          正在加载成绩与学情数据...
        </div>
      ) : (
        <>
          {error ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[var(--ws-color-error-light)] bg-error-soft px-3.5 py-2.5 text-xs text-error"
            >
              <span>{error}</span>
              <Button
                variant="outline"
                size="sm"
                className="h-[var(--ws-control-height-sm)]"
                onClick={() => void loadAnalytics()}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                重试
              </Button>
            </div>
          ) : null}

          <div className="grid grid-cols-2 border-b border-[var(--ws-color-border-secondary)] sm:grid-cols-4">
            <div className="border-b border-r border-[var(--ws-color-border-secondary)] py-3 pr-4 sm:border-b-0 sm:pl-0 sm:pr-4">
              <div className="text-xs text-text-tertiary">总交卷人次</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-text-base tabular-nums">
                {data?.summary.total_submissions ?? 0}
              </div>
            </div>
            <div className="border-b border-[var(--ws-color-border-secondary)] py-3 pl-4 sm:border-b-0 sm:border-r sm:px-4">
              <div className="text-xs text-text-tertiary">平均得分率</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-primary tabular-nums">
                {data?.summary.avg_score_percent ?? 0}%
              </div>
            </div>
            <div className="border-r border-[var(--ws-color-border-secondary)] py-3 pr-4 sm:px-4">
              <div className="text-xs text-text-tertiary">最高得分率</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-success tabular-nums">
                {data?.summary.max_score_percent ?? 0}%
              </div>
            </div>
            <div className="py-3 pl-4 sm:pl-4 sm:pr-0">
              <div className="text-xs text-text-tertiary">及格率 (≥60%)</div>
              <div className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${passRateColor}`}>
                {passRate}%
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 border-b border-[var(--ws-color-border-secondary)] pb-4 lg:grid-cols-2">
            <div className="space-y-2 lg:border-r lg:border-[var(--ws-color-border-secondary)] lg:pr-6">
              <h3 className="text-sm font-semibold text-text-base">班级知识模块掌握度</h3>
              {data?.module_mastery.length ? (
                <div ref={masteryRef} className="h-72 w-full" />
              ) : (
                <div className="flex h-52 items-center justify-center text-sm text-text-tertiary">暂无模块作答统计</div>
              )}
            </div>
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-text-base">近 14 天日均得分率趋势</h3>
              {data?.daily_trend.length ? (
                <div ref={trendRef} className="h-72 w-full" />
              ) : (
                <div className="flex h-52 items-center justify-center text-sm text-text-tertiary">暂无历史交卷趋势</div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 pb-2 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-8 lg:border-r lg:border-[var(--ws-color-border-secondary)] lg:pr-6">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-text-base">学生答卷成绩单</h3>
                <span className="text-xs text-text-tertiary">点击「查卷」复盘明细</span>
              </div>
              {loading ? (
                <div role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-text-tertiary">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
                  加载成绩中...
                </div>
              ) : !data?.student_records.length ? (
                <div className="py-10 text-center text-sm text-text-tertiary">当前筛选条件下暂无学生交卷记录</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-y border-[var(--ws-color-border-secondary)] bg-[var(--ws-table-header-bg)] text-xs font-semibold text-text-secondary">
                        <th className="px-2.5 py-2.5 font-semibold">学生</th>
                        <th className="px-2.5 py-2.5 font-semibold">班级</th>
                        <th className="px-2.5 py-2.5 font-semibold">试卷</th>
                        <th className="px-2.5 py-2.5 font-semibold">得分</th>
                        <th className="px-2.5 py-2.5 font-semibold">用时</th>
                        <th className="px-2.5 py-2.5 font-semibold">交卷时间</th>
                        <th className="px-2.5 py-2.5 text-right font-semibold">复盘</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--ws-color-border-secondary)]">
                      {data.student_records.map((r) => (
                        <tr key={r.attempt_id} className="transition-colors hover:bg-[var(--ws-table-row-hover)]">
                          <td className="px-2.5 py-2.5">
                            <div className="font-medium text-text-base">{r.full_name}</div>
                            <div className="font-mono text-xs text-text-tertiary tabular-nums">{r.student_id}</div>
                          </td>
                          <td className="px-2.5 py-2.5 text-xs text-text-secondary whitespace-nowrap">{r.class_name}</td>
                          <td className="max-w-xs truncate px-2.5 py-2.5 text-xs text-text-secondary" title={r.title}>
                            {r.title}
                          </td>
                          <td className="px-2.5 py-2.5 font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                            <span className={r.score_percent >= 60 ? "text-success" : "text-destructive"}>
                              {r.earned_score}/{r.total_score} ({r.score_percent}%)
                            </span>
                          </td>
                          <td className="px-2.5 py-2.5 font-mono text-xs text-text-tertiary tabular-nums whitespace-nowrap">
                            {formatDurationLabel(r.duration_seconds)}
                          </td>
                          <td className="px-2.5 py-2.5 font-mono text-xs text-text-tertiary tabular-nums whitespace-nowrap">
                            {formatExamTimestamp(r.submitted_at)}
                          </td>
                          <td className="px-2.5 py-2.5 text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-[var(--ws-control-height-sm)] px-2 text-xs text-primary hover:bg-primary-soft hover:text-primary"
                              onClick={() => void handleInspectAttempt(r.attempt_id)}
                            >
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              查卷
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {(() => {
                    const totalRecords =
                      data.total_records ?? data.summary.total_submissions ?? data.student_records.length;
                    if (totalRecords <= 0) {
                      return null;
                    }
                    const totalPages = Math.max(1, Math.ceil(totalRecords / recordPageSize));
                    return (
                      <div className="mt-3 border-t border-[var(--ws-color-border-secondary)] pt-2.5">
                        <DataTablePagination
                          currentPage={recordPage}
                          totalPages={totalPages}
                          total={totalRecords}
                          pageSize={recordPageSize}
                          pageSizeOptions={[10, 20, 50]}
                          onPageChange={(nextPage, nextPageSize) => {
                            if (nextPageSize && nextPageSize !== recordPageSize) {
                              setRecordPageSize(nextPageSize);
                              setRecordPage(1);
                              return;
                            }
                            setRecordPage(Math.max(1, Math.min(totalPages, nextPage)));
                          }}
                        />
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>

            <div className="space-y-3 lg:col-span-4">
              <h3 className="text-sm font-semibold text-text-base">高频错题排行 TOP 20</h3>
              {!data?.top_wrong_questions.length ? (
                <div className="py-10 text-center text-sm text-text-tertiary">暂无错题统计</div>
              ) : (
                <div className="max-h-96 divide-y divide-[var(--ws-color-border-secondary)] overflow-y-auto pr-1 text-xs">
                  {data.top_wrong_questions.map((w, idx) => (
                    <div key={w.question_id} className="space-y-0.5 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium text-text-base" title={w.title}>
                          <span className="mr-1.5 font-mono text-xs text-text-tertiary tabular-nums">
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                          {w.title}
                        </span>
                        <span className="shrink-0 font-mono text-xs font-semibold text-destructive tabular-nums">
                          错 {w.wrong_count} 次
                        </span>
                      </div>
                      <div className="font-mono text-xs text-text-tertiary tabular-nums">
                        {w.knowledge_tag || "综合"} · 共作答 {w.attempt_count} 人次
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      <AttemptReviewDialog
        open={reviewOpen}
        loading={reviewLoading}
        detail={reviewDetail}
        onClose={() => setReviewOpen(false)}
        onPreviewImage={setLightboxSrc}
      />
      <ExamImageLightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />
    </div>
  );
};

export default AnalyticsTab;
