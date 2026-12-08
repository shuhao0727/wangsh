import React, { Suspense, useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import {
  useXbkCapacityMatrix,
  useXbkClassStats,
  useXbkCourseStats,
} from "@/hooks/queries/useXbkQueries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatXbkClassName } from "../className";
import type { XbkFilterState } from "../types";

const LazyAnalyticsCharts = React.lazy(() => import("./XbkAnalyticsCharts"));

export type AnalyticsSubView = "courses" | "classes" | "matrix";

const MATRIX_STATUS_LEGEND: ReadonlyArray<{ status: string; label: string; sample: string }> = [
  { status: "available", label: "余量充足", sample: "1/5" },
  { status: "tight", label: "余量紧张", sample: "4/5" },
  { status: "full", label: "已满", sample: "5/5" },
  { status: "overbooked", label: "超额", sample: "6/5" },
  { status: "empty", label: "未选", sample: "0/5" },
  { status: "ineligible", label: "不适用", sample: "—" },
];

const MATRIX_STATUS_CLASS: Record<string, string> = {
  available: "bg-[var(--ws-color-surface)] text-text-base",
  tight: "bg-[var(--ws-color-primary-soft)] text-primary",
  full: "bg-warning-soft text-warning font-medium",
  overbooked: "bg-error-soft text-destructive font-medium",
  empty: "bg-[var(--ws-color-surface)] text-text-tertiary",
  ineligible: "bg-[var(--ws-color-surface-2)] text-text-tertiary",
};

interface XbkAnalyticsViewProps {
  filters: XbkFilterState;
  initialSubView?: AnalyticsSubView;
  subViewSignal?: number;
}

export const XbkAnalyticsView: React.FC<XbkAnalyticsViewProps> = ({
  filters,
  initialSubView = "courses",
  subViewSignal = 0,
}) => {
  const [subView, setSubView] = useState<AnalyticsSubView>(initialSubView);

  useEffect(() => {
    if (subViewSignal > 0 && initialSubView) {
      setSubView(initialSubView);
    }
  }, [initialSubView, subViewSignal]);

  const courseStatsQuery = useXbkCourseStats(filters, subView === "courses");
  const classStatsQuery = useXbkClassStats(filters, subView === "classes");
  const matrixQuery = useXbkCapacityMatrix(filters, subView === "matrix");

  const matrixLookup = useMemo(() => {
    const map = new Map<
      string,
      { used: number; quota: number; remaining: number; status: string }
    >();
    for (const cell of matrixQuery.data?.cells ?? []) {
      map.set(
        `${cell.grade ?? ""}::${cell.class_name}::${cell.course_code}`,
        cell,
      );
    }
    return map;
  }, [matrixQuery.data?.cells]);

  const activeQuery =
    subView === "courses"
      ? courseStatsQuery
      : subView === "classes"
        ? classStatsQuery
        : matrixQuery;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="统计维度"
          className="inline-flex flex-wrap gap-1.5 rounded-sm bg-[var(--ws-color-surface-2)] p-1"
        >
          {(
            [
              ["courses", "课程容量分布"],
              ["classes", "班级选课进度"],
              ["matrix", "班级 × 课程容量矩阵"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={subView === key}
              onClick={() => setSubView(key)}
              className={`rounded-sm px-3 py-1.5 text-xs transition-colors ${
                subView === key
                  ? "bg-[var(--ws-color-surface)] font-medium text-primary shadow-none"
                  : "text-text-secondary hover:text-text-base"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <Button
          variant="outline"
          size="sm"
          className="h-8"
          disabled={activeQuery.isFetching}
          onClick={() => void activeQuery.refetch()}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${activeQuery.isFetching ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          刷新分析
        </Button>
      </div>

      {activeQuery.isError ? (
        <div
          role="alert"
          className="rounded-sm border border-error bg-error-soft p-6 text-center text-sm"
        >
          <p className="font-medium text-text-base">分析数据加载失败</p>
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => void activeQuery.refetch()}
          >
            重试
          </Button>
        </div>
      ) : activeQuery.isPending ? (
        <div className="space-y-3" role="status" aria-label="正在加载分析图表">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : subView === "courses" ? (
        <>
          <div className="rounded-sm border border-[var(--ws-color-border-secondary)] p-3">
            <Suspense
              fallback={
                <div className="flex h-64 items-center justify-center text-xs text-text-tertiary">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  正在加载图表…
                </div>
              }
            >
              <LazyAnalyticsCharts
                mode="courses"
                courseStats={courseStatsQuery.data?.items ?? []}
                classStats={[]}
              />
            </Suspense>
          </div>
          <div className="overflow-auto rounded-sm border border-[var(--ws-color-border-secondary)]">
            <table className="w-full text-left text-sm">
              <thead className="bg-[var(--ws-color-surface-2)] text-xs text-text-secondary">
                <tr>
                  <th className="px-3 py-2 font-medium">课程</th>
                  <th className="px-3 py-2 font-medium">适用年级</th>
                  <th className="px-3 py-2 text-right font-medium">已选</th>
                  <th className="px-3 py-2 text-right font-medium">总限额</th>
                  <th className="px-3 py-2 text-right font-medium">剩余</th>
                  <th className="px-3 py-2 text-right font-medium">满员率</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ws-color-border-secondary)]">
                {(courseStatsQuery.data?.items.length ?? 0) === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-8 text-center text-sm text-text-tertiary">
                      当前筛选条件下暂无课程统计数据
                    </td>
                  </tr>
                ) : (courseStatsQuery.data?.items ?? []).map((item) => {
                  const isVirtual =
                    item.course_code === "未选" ||
                    item.course_code === "休学" ||
                    item.course_code === "免修";
                  const overbookedClasses = item.overbooked_class_count ?? 0;
                  const isOver =
                    !isVirtual &&
                    (overbookedClasses > 0 ||
                      (typeof item.allowed_total === "number" &&
                        item.count > item.allowed_total));
                  return (
                    <tr key={`${item.course_code}-${item.grade ?? "all"}`}>
                      <td className="px-3 py-2">
                        <span className="font-mono text-xs text-text-tertiary">
                          {item.course_code}
                        </span>{" "}
                        <span className="font-medium text-text-base">
                          {item.course_name || item.course_code}
                        </span>
                        {overbookedClasses > 0 && (
                          <Badge variant="danger" className="ml-2 font-mono tabular-nums">
                            超额 {overbookedClasses} 班
                          </Badge>
                        )}
                      </td>
                      <td className="px-3 py-2 text-xs text-text-secondary">
                        {item.grade || (isVirtual ? "-" : "不限")}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {item.count}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-text-secondary">
                        {isVirtual ? "-" : (item.allowed_total ?? "-")}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {isVirtual ? (
                          "-"
                        ) : isOver ? (
                          <Badge variant="danger">{item.remaining}</Badge>
                        ) : (
                          (item.remaining ?? "-")
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-text-secondary">
                        {isVirtual || typeof item.fill_rate !== "number"
                          ? "-"
                          : `${item.fill_rate}%`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : subView === "classes" ? (
        <>
          <div className="rounded-sm border border-[var(--ws-color-border-secondary)] p-3">
            <Suspense
              fallback={
                <div className="flex h-64 items-center justify-center text-xs text-text-tertiary">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  正在加载图表…
                </div>
              }
            >
              <LazyAnalyticsCharts
                mode="classes"
                courseStats={[]}
                classStats={classStatsQuery.data?.items ?? []}
              />
            </Suspense>
          </div>
          <div className="overflow-auto rounded-sm border border-[var(--ws-color-border-secondary)]">
            <table className="w-full text-left text-sm">
              <thead className="bg-[var(--ws-color-surface-2)] text-xs text-text-secondary">
                <tr>
                  <th className="px-3 py-2 font-medium">班级</th>
                  <th className="px-3 py-2 text-right font-medium">在籍</th>
                  <th className="px-3 py-2 text-right font-medium">已选</th>
                  <th className="px-3 py-2 text-right font-medium">未选</th>
                  <th className="px-3 py-2 text-right font-medium">休学/免修</th>
                  <th className="px-3 py-2 text-right font-medium">完成率</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ws-color-border-secondary)]">
                {(classStatsQuery.data?.items.length ?? 0) === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-8 text-center text-sm text-text-tertiary">
                      当前筛选条件下暂无班级统计数据
                    </td>
                  </tr>
                ) : (classStatsQuery.data?.items ?? []).map((cls) => (
                  <tr key={`${cls.grade ?? "g"}-${cls.class_name}`}>
                    <td className="px-3 py-2 font-medium text-text-base">
                      {formatXbkClassName(cls.grade, cls.class_name)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {cls.count}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-primary">
                      {cls.selected_count ?? cls.count}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-warning">
                      {cls.unselected_count ?? 0}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-text-secondary">
                      {cls.suspended_count ?? 0}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {typeof cls.completion_rate === "number"
                        ? `${cls.completion_rate}%`
                        : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="space-y-2.5">
          <div
            className="flex flex-wrap items-center gap-2 text-xs text-text-secondary"
            aria-label="容量矩阵状态图例"
          >
            <span className="text-text-tertiary">图例：</span>
            {MATRIX_STATUS_LEGEND.map((item) => (
              <span
                key={item.status}
                className="inline-flex items-center gap-1.5"
              >
                <span
                  className={`inline-block rounded-sm border border-[var(--ws-color-border-secondary)] px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${MATRIX_STATUS_CLASS[item.status] ?? ""}`}
                >
                  {item.sample}
                </span>
                <span>{item.label}</span>
              </span>
            ))}
          </div>

          <div className="overflow-auto rounded-sm border border-[var(--ws-color-border-secondary)]">
            {(matrixQuery.data?.classes.length ?? 0) === 0 ||
            (matrixQuery.data?.courses.length ?? 0) === 0 ? (
              <div className="p-8 text-center text-sm text-text-tertiary">
                当前筛选条件下暂无容量矩阵数据
              </div>
            ) : (
              <table className="w-full min-w-max text-left text-xs">
                <thead className="sticky top-0 z-20 bg-[var(--ws-color-surface-2)] text-text-secondary">
                  <tr>
                    <th className="sticky left-0 z-30 bg-[var(--ws-color-surface-2)] px-3 py-2 font-medium">
                      班级 \ 课程
                    </th>
                    {(matrixQuery.data?.courses ?? []).map((c) => (
                      <th key={c.course_code} className="px-2.5 py-2 text-center font-medium">
                        <div className="font-mono">{c.course_code}</div>
                        <div className="max-w-[7rem] truncate text-[11px] font-normal text-text-tertiary">
                          {c.course_name}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ws-color-border-secondary)]">
                  {(matrixQuery.data?.classes ?? []).map((cls) => (
                    <tr key={`${cls.grade ?? "g"}-${cls.class_name}`}>
                      <td className="sticky left-0 z-10 bg-[var(--ws-color-surface)] px-3 py-2 font-medium text-text-base whitespace-nowrap">
                        {formatXbkClassName(cls.grade, cls.class_name)}
                      </td>
                      {(matrixQuery.data?.courses ?? []).map((course) => {
                        const cell = matrixLookup.get(
                          `${cls.grade ?? ""}::${cls.class_name}::${course.course_code}`,
                        );
                        const status = cell?.status ?? "ineligible";
                        return (
                          <td
                            key={course.course_code}
                            className={`px-2.5 py-2 text-center font-mono tabular-nums ${MATRIX_STATUS_CLASS[status] ?? ""}`}
                          >
                            {status === "ineligible"
                              ? "—"
                              : `${cell?.used ?? 0}/${cell?.quota ?? 0}`}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default XbkAnalyticsView;
