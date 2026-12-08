import React, { useEffect, useRef } from "react";
import { echarts, readChartPalette, readCssColor, type ECharts } from "@/lib/echarts";
import type { XbkClassStatItem, XbkCourseStatItem } from "@services";
import { formatXbkClassName } from "../className";

interface XbkCourseChartProps {
  mode: "courses" | "classes";
  courseStats: XbkCourseStatItem[];
  classStats: XbkClassStatItem[];
}

const VIRTUAL_CODES = new Set(["未选", "休学", "免修", "休学或其他"]);

const XbkAnalyticsCharts: React.FC<XbkCourseChartProps> = ({
  mode,
  courseStats,
  classStats,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const courseItems = courseStats.filter((item) => !VIRTUAL_CODES.has(item.course_code));
  const hasData = mode === "courses" ? courseItems.length > 0 : classStats.length > 0;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !hasData) return;

    const chart: ECharts = echarts.init(el, undefined, { renderer: "svg" });
    const palette = readChartPalette();
    const capacityColor = readCssColor("--ws-color-border-strong");

    if (mode === "courses") {
      const needsZoom = courseItems.length > 14;
      const zoomEnd = needsZoom ? Math.round((14 / courseItems.length) * 100) : 100;

      chart.setOption({
        tooltip: {
          trigger: "axis",
          axisPointer: { type: "shadow" },
        },
        legend: {
          top: 0,
          textStyle: { color: palette.textSecondary, fontSize: 12 },
        },
        grid: {
          left: 16,
          right: 16,
          top: 34,
          bottom: needsZoom ? 44 : 24,
          containLabel: true,
        },
        dataZoom: needsZoom
          ? [
              { type: "inside", start: 0, end: zoomEnd },
              { type: "slider", height: 14, bottom: 4, start: 0, end: zoomEnd },
            ]
          : undefined,
        xAxis: {
          type: "category",
          data: courseItems.map((i) => i.course_name || i.course_code),
          axisLabel: {
            color: palette.textSecondary,
            fontSize: 11,
            interval: 0,
            rotate: courseItems.length > 8 ? 25 : 0,
          },
          axisLine: { lineStyle: { color: palette.borderSecondary } },
        },
        yAxis: {
          type: "value",
          axisLabel: { color: palette.textSecondary, fontSize: 11 },
          splitLine: { lineStyle: { color: palette.borderSecondary } },
        },
        series: [
          {
            name: "已选人数",
            type: "bar",
            barMaxWidth: 28,
            itemStyle: { color: palette.primary, borderRadius: [3, 3, 0, 0] },
            data: courseItems.map((i) => {
              const over =
                (i.overbooked_class_count ?? 0) > 0 ||
                (typeof i.allowed_total === "number" && i.count > i.allowed_total);
              return {
                value: i.count,
                itemStyle: over ? { color: palette.error } : undefined,
              };
            }),
          },
          {
            name: "总容量",
            type: "bar",
            barMaxWidth: 28,
            itemStyle: {
              color: capacityColor,
              borderRadius: [3, 3, 0, 0],
            },
            data: courseItems.map((i) => i.allowed_total ?? 0),
          },
        ],
      });
    } else {
      const needsZoom = classStats.length > 14;
      const zoomEnd = needsZoom ? Math.round((14 / classStats.length) * 100) : 100;
      chart.setOption({
        tooltip: {
          trigger: "axis",
          axisPointer: { type: "shadow" },
        },
        legend: {
          top: 0,
          textStyle: { color: palette.textSecondary, fontSize: 12 },
        },
        grid: {
          left: 16,
          right: 16,
          top: 34,
          bottom: needsZoom ? 44 : 24,
          containLabel: true,
        },
        dataZoom: needsZoom
          ? [
              { type: "inside", start: 0, end: zoomEnd },
              { type: "slider", height: 14, bottom: 4, start: 0, end: zoomEnd },
            ]
          : undefined,
        xAxis: {
          type: "category",
          data: classStats.map((i) => formatXbkClassName(i.grade, i.class_name)),
          axisLabel: {
            color: palette.textSecondary,
            fontSize: 11,
            interval: 0,
            rotate: classStats.length > 8 ? 25 : 0,
          },
          axisLine: { lineStyle: { color: palette.borderSecondary } },
        },
        yAxis: {
          type: "value",
          axisLabel: { color: palette.textSecondary, fontSize: 11 },
          splitLine: { lineStyle: { color: palette.borderSecondary } },
        },
        series: [
          {
            name: "已选",
            type: "bar",
            stack: "total",
            barMaxWidth: 28,
            itemStyle: { color: palette.primary },
            data: classStats.map((i) => i.selected_count ?? i.count),
          },
          {
            name: "未选",
            type: "bar",
            stack: "total",
            barMaxWidth: 28,
            itemStyle: { color: palette.warning },
            data: classStats.map((i) => i.unselected_count ?? 0),
          },
          {
            name: "休学/免修",
            type: "bar",
            stack: "total",
            barMaxWidth: 28,
            itemStyle: { color: palette.textTertiary },
            data: classStats.map((i) => i.suspended_count ?? 0),
          },
        ],
      });
    }

    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => chart.resize())
        : null;
    observer?.observe(el);

    return () => {
      observer?.disconnect();
      chart.dispose();
    };
  }, [classStats, courseItems, hasData, mode]);

  if (!hasData) {
    return (
      <div className="flex h-64 w-full items-center justify-center text-sm text-text-tertiary">
        暂无统计图表数据
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="h-64 w-full"
      aria-label={mode === "courses" ? "课程容量统计图表" : "班级选课进度图表"}
    />
  );
};

export default XbkAnalyticsCharts;
