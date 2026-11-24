import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Eye, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { echarts, readChartPalette, type ECharts } from "@/lib/echarts";
import { showMessage } from "@/lib/toast";
import {
  itExamApi,
  type AdminAnalyticsResponse,
  type AttemptDetailResponse,
} from "@/services/it/exam";
import AttemptReviewDialog from "@/pages/ITTechnology/itExam/AttemptReviewDialog";
import ExamImageLightbox from "@/pages/ITTechnology/itExam/ExamImageLightbox";
import { extractErrorMessage, formatDurationLabel } from "@/pages/ITTechnology/itExam/utils";

export const RECORD_PAGE_SIZE = 20;
export const UNSET_STUDY_YEAR_TOKEN = "__UNSET__";
const CLASS_SCOPE_SEP = "::";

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

const AnalyticsTab: React.FC = () => {
  const [studyYear, setStudyYear] = useState("");
  const [selectedClassKey, setSelectedClassKey] = useState("");
  const [modeFilter, setModeFilter] = useState("");
  const [data, setData] = useState<AdminAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const [recordPage, setRecordPage] = useState(1);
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
    try {
      const res = await itExamApi.getAdminAnalytics({
        study_year: activeScope.study_year,
        class_name: activeScope.class_name,
        mode: modeFilter || undefined,
        page: recordPage,
        page_size: RECORD_PAGE_SIZE,
      });
      setData(res);
    } catch (err) {
      showMessage.error(extractErrorMessage(err, "加载成绩与学情数据失败"));
    } finally {
      setLoading(false);
    }
  }, [activeScope.study_year, activeScope.class_name, modeFilter, recordPage]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const filteredClasses = useMemo(() => {
    const list = data?.available_classes || [];
    if (!studyYear) return list;
    return list.filter((c) => c.study_year === studyYear);
  }, [data?.available_classes, studyYear]);

  useEffect(() => {
    if (!masteryRef.current || !data?.module_mastery.length) return;
    const chart: ECharts = echarts.init(masteryRef.current, undefined, { renderer: "svg" });
    const palette = readChartPalette();
    chart.setOption({
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { top: "6%", right: "6%", bottom: "12%", left: "4%", containLabel: true },
      xAxis: {
        type: "value",
        min: 0,
        max: 100,
        axisLabel: { color: palette.textSecondary, fontSize: 11, formatter: "{value}%" },
        splitLine: { lineStyle: { color: palette.border, type: "dashed" } },
      },
      yAxis: {
        type: "category",
        data: data.module_mastery.map((m) => m.module),
        axisLabel: { color: palette.text, fontSize: 11 },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 16,
          data: data.module_mastery.map((m) => ({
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
    return () => {
      window.removeEventListener("resize", onResize);
      chart.dispose();
    };
  }, [data?.module_mastery]);

  useEffect(() => {
    if (!trendRef.current || !data?.daily_trend.length) return;
    const chart: ECharts = echarts.init(trendRef.current, undefined, { renderer: "svg" });
    const palette = readChartPalette();
    chart.setOption({
      tooltip: { trigger: "axis" },
      grid: { top: "10%", right: "4%", bottom: "14%", left: "10%" },
      xAxis: {
        type: "category",
        data: data.daily_trend.map((d) => d.date),
        axisLabel: { color: palette.textSecondary, fontSize: 11 },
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
          name: "日均得分率",
          type: "line",
          smooth: true,
          data: data.daily_trend.map((d) => d.avg_percent),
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-secondary pb-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="按学年筛选"
            value={studyYear}
            onChange={(e) => {
              setStudyYear(e.target.value);
              setSelectedClassKey("");
              setRecordPage(1);
            }}
            className="h-8 rounded-md border border-border-secondary bg-surface px-2.5"
          >
            <option value="">全部学年</option>
            {(data?.study_years || []).map((yr) => (
              <option key={yr} value={yr}>{yr} 学年</option>
            ))}
          </select>

          <select
            aria-label="按班级筛选"
            value={selectedClassKey}
            onChange={(e) => {
              setSelectedClassKey(e.target.value);
              setRecordPage(1);
            }}
            className="h-8 rounded-md border border-border-secondary bg-surface px-2.5"
          >
            <option value="">全部班级</option>
            {filteredClasses.map((c) => {
              const scopeVal = encodeClassScopeKey(c.study_year, c.class_name);
              return (
                <option key={scopeVal} value={scopeVal}>
                  {c.study_year ? c.study_year + " · " : "未设学年 · "}
                  {c.class_name}
                </option>
              );
            })}
          </select>

          <select
            aria-label="按练习模式筛选"
            value={modeFilter}
            onChange={(e) => {
              setModeFilter(e.target.value);
              setRecordPage(1);
            }}
            className="h-8 rounded-md border border-border-secondary bg-surface px-2.5"
          >
            <option value="">全部模式</option>
            <option value="mock">仅模拟考试</option>
            <option value="choice">选择专项</option>
            <option value="operation">操作实训</option>
            <option value="comprehensive">综合分析</option>
          </select>
        </div>

        <Button size="sm" variant="outline" disabled={exporting} onClick={() => void handleExport()}>
          {exporting ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Download className="mr-1.5 h-3.5 w-3.5" />}
          导出 Excel 成绩单
        </Button>
      </div>

      <div className="grid grid-cols-2 divide-y divide-border-secondary border-b border-border-secondary sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="p-4">
          <div className="text-xs text-text-tertiary">总交卷人次</div>
          <div className="mt-1 text-xl font-bold text-text-base">{data?.summary.total_submissions ?? 0}</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-text-tertiary">平均得分率</div>
          <div className="mt-1 text-xl font-bold text-primary">{data?.summary.avg_score_percent ?? 0}%</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-text-tertiary">最高得分率</div>
          <div className="mt-1 text-xl font-bold text-[var(--ws-color-success)]">{data?.summary.max_score_percent ?? 0}%</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-text-tertiary">及格率 (≥60%)</div>
          <div className="mt-1 text-xl font-bold text-[var(--ws-color-warning)]">{data?.summary.pass_rate ?? 0}%</div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg bg-[var(--ws-color-workspace-muted)] p-4 space-y-2">
          <h3 className="text-sm font-semibold text-text-base">班级知识模块掌握度</h3>
          {data?.module_mastery.length ? (
            <div ref={masteryRef} className="h-60 w-full" />
          ) : (
            <div className="flex h-52 items-center justify-center text-xs text-text-tertiary">暂无模块作答统计</div>
          )}
        </div>
        <div className="rounded-lg bg-[var(--ws-color-workspace-muted)] p-4 space-y-2">
          <h3 className="text-sm font-semibold text-text-base">近 14 天日均得分率趋势</h3>
          {data?.daily_trend.length ? (
            <div ref={trendRef} className="h-60 w-full" />
          ) : (
            <div className="flex h-52 items-center justify-center text-xs text-text-tertiary">暂无历史交卷趋势</div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-8 lg:border-r lg:border-border-secondary lg:pr-4 space-y-3">
          <h3 className="text-sm font-semibold text-text-base">学生答卷成绩单（点击「查卷」复盘明细）</h3>
          {loading ? (
            <div className="py-10 text-center text-xs text-text-tertiary">加载成绩中...</div>
          ) : !data?.student_records.length ? (
            <div className="py-10 text-center text-xs text-text-tertiary">当前筛选条件下暂无学生交卷记录</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border-secondary bg-[var(--ws-color-workspace-muted)] text-text-secondary">
                    <th className="px-2.5 py-2 font-medium">学生</th>
                    <th className="px-2.5 py-2 font-medium">班级</th>
                    <th className="px-2.5 py-2 font-medium">试卷</th>
                    <th className="px-2.5 py-2 font-medium">得分</th>
                    <th className="px-2.5 py-2 font-medium">用时</th>
                    <th className="px-2.5 py-2 font-medium text-right">复盘</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-secondary">
                  {data.student_records.map((r) => (
                    <tr key={r.attempt_id} className="hover:bg-[var(--ws-color-workspace-muted)]">
                      <td className="px-2.5 py-2">
                        <div className="font-medium text-text-base">{r.full_name}</div>
                        <div className="text-text-tertiary">{r.student_id}</div>
                      </td>
                      <td className="px-2.5 py-2 text-text-secondary">{r.class_name}</td>
                      <td className="max-w-xs truncate px-2.5 py-2 text-text-secondary">{r.title}</td>
                      <td className="px-2.5 py-2 font-bold">
                        <span className={r.score_percent >= 60 ? "text-[var(--ws-color-success)]" : "text-destructive"}>
                          {r.earned_score}/{r.total_score} ({r.score_percent}%)
                        </span>
                      </td>
                      <td className="px-2.5 py-2 text-text-tertiary">{formatDurationLabel(r.duration_seconds)}</td>
                      <td className="px-2.5 py-2 text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs text-primary"
                          onClick={() => void handleInspectAttempt(r.attempt_id)}
                        >
                          <Eye className="mr-1 h-3.5 w-3.5" />
                          查卷
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {((data.total_records ?? data.summary.total_submissions ?? data.student_records.length) > RECORD_PAGE_SIZE) && (() => {
                const totalRecords = data.total_records ?? data.summary.total_submissions ?? data.student_records.length;
                const totalPages = Math.max(1, Math.ceil(totalRecords / RECORD_PAGE_SIZE));
                return (
                  <div className="mt-3 flex items-center justify-between border-t border-border-secondary pt-2.5 text-xs text-text-tertiary">
                    <span>
                      第 {recordPage} / {totalPages} 页 · 共 {totalRecords} 条
                    </span>
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        disabled={recordPage <= 1}
                        onClick={() => setRecordPage((p) => Math.max(1, p - 1))}
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        上一页
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        disabled={recordPage >= totalPages}
                        onClick={() => setRecordPage((p) => Math.min(totalPages, p + 1))}
                      >
                        下一页
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 space-y-3">
          <h3 className="text-sm font-semibold text-text-base">高频错题排行 TOP 20</h3>
          {!data?.top_wrong_questions.length ? (
            <div className="py-10 text-center text-xs text-text-tertiary">暂无错题统计</div>
          ) : (
            <div className="max-h-96 divide-y divide-border-secondary overflow-y-auto pr-1 text-xs">
              {data.top_wrong_questions.map((w, idx) => (
                <div key={w.question_id} className="py-2 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-text-base">
                      {idx + 1}. {w.title}
                    </span>
                    <span className="shrink-0 font-semibold text-destructive">错 {w.wrong_count} 次</span>
                  </div>
                  <div className="text-text-tertiary">
                    {w.knowledge_tag || "综合"} · 共作答 {w.attempt_count} 人次
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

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
