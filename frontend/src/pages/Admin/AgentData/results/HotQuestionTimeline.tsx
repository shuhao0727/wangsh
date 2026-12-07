import { useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, Clock, X } from "lucide-react";
import { echarts, type EChartsCoreOption } from "@/lib/echarts";
import { alphaColor } from "@/lib/cssTokens";
import { Button } from "@/components/ui/button";
import { escapeHtml } from "../normalize";
import {
  AGENT_CHART_FONT_SIZE,
  chartSurfaceStroke,
  getAgentChartAxisStyle,
  getAgentChartTheme,
  getAgentChartTooltipStyle,
} from "../components/chartTheme";
import { intervalLabel, isGenerative, labelText, timeLabel, type HotTimelineModel } from "./hotTimeline";

type Filter = "all" | "response" | "generative" | "unrelated" | "unclassified";
const FILTER_LABELS: Record<Filter, string> = { all: "全部", response: "回应", generative: "生成性", unrelated: "无关", unclassified: "未归类/待确认" };
// 有归类时点击堆叠柱的哪一段，就筛选哪一类；旧记录的折线仍代表生成性。
const SERIES_FILTER: Record<string, Filter> = {
  questions: "all", generative: "generative", response: "response", unrelated: "unrelated", unclassified: "unclassified",
};

const GRID_LEFT = 54;
const GRID_RIGHT = 20;
const TEACHER_GRID_TOP = 18;
const TEACHER_GRID_HEIGHT = 22;
const MAIN_GRID_TOP_WITH_TEACHERS = 64;
const MAIN_GRID_TOP_DEFAULT = 36;
const MAIN_GRID_BOTTOM = 38;
const LINE_STROKE_WIDTH = 2;
const TEACHER_MARK_LINE_WIDTH = 1;

const displayCount = (value: number | null) => value === null ? "未记录" : `${value} 条`;
const questionText = (event: HotTimelineModel["points"][number]["events"][number]) => event.content || event.question || "（本条未保存原问文本）";

const classifiedBadgeClass = (label?: HotTimelineModel["events"][number]["label"]) => {
  if (!label) return "border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] text-text-tertiary";
  if (label.ambiguous) return "bg-warning-soft font-medium text-warning";
  if (label.category === "generative") return "bg-[var(--ws-color-violet-soft)] font-medium text-[var(--ws-color-accent)]";
  if (label.category === "response") return "bg-primary-soft font-medium text-primary";
  return "bg-[var(--ws-color-surface-2)] text-text-secondary";
};

const filterCapsuleClass = (filter: Filter, active: boolean, classified: boolean) => {
  if (!active) {
    return "h-7 rounded-full border border-transparent px-2.5 text-xs text-text-secondary transition-colors hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base";
  }
  if (filter === "response") {
    return "h-7 rounded-full border border-[color-mix(in_srgb,var(--ws-color-primary)_22%,transparent)] bg-primary-soft px-2.5 text-xs font-medium text-primary hover:bg-primary-soft hover:text-primary";
  }
  if (filter === "generative") {
    return classified
      ? "h-7 rounded-full border border-[color-mix(in_srgb,var(--ws-color-accent)_22%,transparent)] bg-[var(--ws-color-violet-soft)] px-2.5 text-xs font-medium text-[var(--ws-color-accent)] hover:bg-[var(--ws-color-violet-soft)] hover:text-[var(--ws-color-accent)]"
      : "h-7 rounded-full border border-[color-mix(in_srgb,var(--ws-color-info)_22%,transparent)] bg-[var(--ws-color-info-soft)] px-2.5 text-xs font-medium text-info hover:bg-[var(--ws-color-info-soft)] hover:text-info";
  }
  if (filter === "unclassified") {
    return "h-7 rounded-full border border-[color-mix(in_srgb,var(--ws-color-warning)_22%,transparent)] bg-warning-soft px-2.5 text-xs font-medium text-warning hover:bg-warning-soft hover:text-warning";
  }
  return "h-7 rounded-full border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] px-2.5 text-xs font-medium text-text-base hover:bg-[var(--ws-color-surface-2)] hover:text-text-base";
};

export default function HotQuestionTimeline({ model }: { model: HotTimelineModel }) {
  const chartRef = useRef<HTMLDivElement>(null);
  const selectId = useId();
  const [selection, setSelection] = useState<{ index: number; filter: Filter } | null>(null);
  const hasStatistics = model.start !== null && model.end !== null && model.points.some((point) => point.total !== null);
  const point = selection ? model.points[selection.index] : undefined;
  const matches = (event: HotTimelineModel["events"][number], filter: Filter) => {
    if (filter === "all") return true;
    if (!model.classified) return isGenerative(event);
    // 待确认条目归入“未归类”，不混进任何确定类别
    // “未归类”与图表口径一致：没有标签、待确认，或后端根本没收到这条（无 message_id）
    if (filter === "unclassified") return event.message_id === undefined || !event.label || Boolean(event.label.ambiguous);
    return !event.label?.ambiguous && event.label?.category === filter;
  };
  const selectedEvents = point?.events.filter((event) => matches(event, selection!.filter)) || [];
  // 未归类里包含待确认条目，必须能筛选出来，否则用户看不到低置信度的原问
  const filters: Filter[] = model.classified ? ["all", "response", "generative", "unrelated", "unclassified"] : ["all", "generative"];
  const completeEvents = point?.total !== null && point?.events.length === point?.total;

  useEffect(() => {
    if (!chartRef.current || !hasStatistics) return;
    const element = chartRef.current;
    const chart = echarts.init(element);
    const theme = getAgentChartTheme();
    const axisStyle = getAgentChartAxisStyle(theme);
    const tooltipStyle = getAgentChartTooltipStyle(theme);
    const surfaceStroke = chartSurfaceStroke();
    const unclassifiedFill = alphaColor(theme.textMuted, 0.24);
    const unclassifiedStroke = alphaColor(theme.textMuted, 0.55);
    const hasTeachers = model.teachers.length > 0;
    const mainGrid = hasTeachers ? 1 : 0;
    const midpoint = (item: { start: number; end: number }) => (item.start + item.end) / 2;
    const timeAxis = { type: "time" as const, min: model.start!, max: model.end! };
    const tooltip = (params: unknown) => {
      const items = (Array.isArray(params) ? params : [params]) as Array<{ seriesId?: string; dataIndex?: number }>;
      const teacher = items.find((item) => item.seriesId === "teachers");
      if (teacher?.dataIndex !== undefined) {
        const mark = model.teachers[teacher.dataIndex];
        return model.teachers.filter((item) => item.time === mark.time)
          .map((item) => `<div><strong style="font-weight:500;">${escapeHtml(item.label)} · ${escapeHtml(timeLabel(item.time))}</strong><br>${escapeHtml(item.question)}</div>`).join("<br>");
      }
      const index = items.find((item) => item.seriesId && item.seriesId in SERIES_FILTER)?.dataIndex;
      if (index === undefined || !model.points[index]) return "";
      const current = model.points[index];
      const examples = current.events.length ? current.events.map(questionText) : current.examples;
      return [
        `<strong style="font-weight:500;">${escapeHtml(intervalLabel(current))}</strong>`,
        `学生提问：${displayCount(current.total)}`,
        ...(model.classified ? [
          `回应教师：${displayCount(current.response ?? null)}`,
          `生成性：${displayCount(current.generative)}`,
          `无关：${displayCount(current.unrelated ?? null)}`,
          ...(current.unclassified ? [`未归类：${displayCount(current.unclassified)}`] : []),
        ] : [`其中生成性：${displayCount(current.generative)}`]),
        `参与学生：${current.students === null ? "未记录" : `${current.students} 人`}`,
        ...examples.slice(0, 2).map((text) => `<div style="margin-top:0.375rem;white-space:normal">${escapeHtml(text.length > 90 ? `${text.slice(0, 90)}…` : text)}</div>`),
        `<div style="margin-top:0.375rem;color:${theme.textMuted}">点击查看该时段原问</div>`,
      ].join("<br>");
    };
    const teacherMarkLine = hasTeachers ? {
      silent: true,
      symbol: ["none", "none"] as [string, string],
      animation: false,
      z: 1,
      lineStyle: {
        color: theme.teacherSoft,
        type: "dashed" as const,
        width: TEACHER_MARK_LINE_WIDTH,
      },
      label: { show: false },
      data: [...new Set(model.teachers.map((item) => item.time))].map((time) => ({ xAxis: time })),
    } : undefined;
    const render = () => {
      chart.resize();
      const range = model.end! - model.start!;
      const barWidth = model.step ? Math.max(1, Math.min(42, (element.clientWidth - 90) * model.step / range * 0.65)) : 12;
      chart.setOption<EChartsCoreOption>({
        animation: false,
        textStyle: { color: theme.textBase, fontFamily: "inherit", fontSize: AGENT_CHART_FONT_SIZE },
        grid: [
          // ECharts 为带 bar 系列的时间轴自动内缩 barWidth / 2，教师散点轴同步补偿以保证 T 标记菱形与竖向虚线 0px 对齐
          ...(hasTeachers ? [{ left: GRID_LEFT + barWidth / 2, right: GRID_RIGHT + barWidth / 2, top: TEACHER_GRID_TOP, height: TEACHER_GRID_HEIGHT }] : []),
          {
            left: GRID_LEFT,
            right: GRID_RIGHT,
            top: hasTeachers ? MAIN_GRID_TOP_WITH_TEACHERS : MAIN_GRID_TOP_DEFAULT,
            bottom: MAIN_GRID_BOTTOM,
          },
        ],
        tooltip: {
          ...tooltipStyle,
          trigger: "axis",
          confine: true,
          formatter: tooltip,
          extraCssText: "max-width:min(300px,80vw);white-space:normal;line-height:1.6;",
        },
        xAxis: [
          ...(hasTeachers ? [{ ...timeAxis, gridIndex: 0, show: false }] : []),
          {
            ...timeAxis,
            gridIndex: mainGrid,
            splitNumber: 6,
            axisLine: axisStyle.axisLine,
            axisTick: axisStyle.axisTick,
            axisLabel: {
              ...axisStyle.axisLabel,
              formatter: (value: number) => timeLabel(value),
              hideOverlap: true,
            },
            axisPointer: { label: { show: false } },
            splitLine: { show: false },
          },
        ],
        yAxis: [
          ...(hasTeachers ? [{ type: "value" as const, gridIndex: 0, min: 0, max: 2, show: false }] : []),
          {
            type: "value",
            gridIndex: mainGrid,
            min: 0,
            minInterval: 1,
            name: "问题数（条）",
            nameTextStyle: {
              color: theme.textSecondary,
              fontSize: AGENT_CHART_FONT_SIZE,
              align: "left",
              padding: [0, 0, 4, -36],
            },
            axisLabel: axisStyle.axisLabel,
            axisLine: { show: false },
            axisTick: axisStyle.axisTick,
            splitLine: axisStyle.splitLine,
          },
        ],
        dataZoom: model.points.length > 80 ? [{ type: "inside", xAxisIndex: hasTeachers ? [0, 1] : [0], filterMode: "none" }] : [],
        series: [
          ...(model.classified ? ([
            ["response", "回应教师", theme.primary, (item: HotTimelineModel["points"][number]) => item.response ?? null],
            ["generative", "生成性", theme.accent, (item: HotTimelineModel["points"][number]) => item.generative],
            ["unrelated", "无关", theme.textMuted, (item: HotTimelineModel["points"][number]) => item.unrelated ?? null],
            ["unclassified", "未归类", unclassifiedFill, (item: HotTimelineModel["points"][number]) => item.unclassified ?? null],
          ] as const).map(([id, name, color, value], seriesIndex) => ({
            id,
            name,
            type: "bar" as const,
            stack: "questions",
            xAxisIndex: mainGrid,
            yAxisIndex: mainGrid,
            // 堆叠柱中值为 0 的分项传 null，消除未归类系列 1px 描边在 X 轴及柱顶残留的灰线；
            // 整桶已知为 0 时仅在无描边的首系列保留 0 锚点，确保悬停 0 数量时段仍能触发轴浮层。
            data: model.points.map((item) => {
              const raw = value(item);
              const plotted = raw === 0 ? (id === "response" && item.total === 0 ? 0 : null) : raw;
              return [midpoint(item), plotted];
            }),
            barWidth,
            itemStyle: id === "unclassified"
              ? { color, borderColor: unclassifiedStroke, borderWidth: 1, opacity: 1 }
              : { color, opacity: id === "unrelated" ? 0.5 : 0.85 },
            emphasis: { itemStyle: { opacity: 1 } },
            ...(seriesIndex === 0 && teacherMarkLine ? { markLine: teacherMarkLine } : {}),
          })) : [
            {
              id: "questions",
              name: "学生提问",
              type: "bar" as const,
              xAxisIndex: mainGrid,
              yAxisIndex: mainGrid,
              data: model.points.map((item) => [midpoint(item), item.total]),
              barWidth,
              itemStyle: { color: theme.primary, opacity: 0.78, borderRadius: [2, 2, 0, 0] },
              emphasis: { itemStyle: { opacity: 1 } },
              ...(teacherMarkLine ? { markLine: teacherMarkLine } : {}),
            },
            {
              id: "generative",
              name: "其中生成性",
              type: "line" as const,
              xAxisIndex: mainGrid,
              yAxisIndex: mainGrid,
              data: model.points.map((item) => [midpoint(item), item.generative]),
              connectNulls: false,
              smooth: false,
              showSymbol: true,
              symbol: "circle",
              symbolSize: 7,
              lineStyle: { color: theme.info, width: LINE_STROKE_WIDTH },
              itemStyle: { color: theme.info, borderColor: surfaceStroke, borderWidth: 1.5 },
              z: 3,
            },
          ]),
          ...(hasTeachers ? [{
            id: "teachers",
            name: "教师提问",
            type: "scatter" as const,
            xAxisIndex: 0,
            yAxisIndex: 0,
            data: model.teachers.map((item) => [item.time, 1]),
            symbol: "diamond",
            symbolSize: 10,
            itemStyle: { color: theme.teacher, borderColor: surfaceStroke, borderWidth: 1.5 },
            label: {
              show: true,
              position: "top" as const,
              formatter: (params: { dataIndex: number }) => model.teachers[params.dataIndex].label,
              color: theme.textSecondary,
              fontSize: AGENT_CHART_FONT_SIZE,
              fontWeight: 600,
              distance: 5,
            },
            labelLayout: { hideOverlap: true },
            tooltip: { ...tooltipStyle, trigger: "item" as const, formatter: tooltip },
          }] : []),
        ],
      });
    };
    chart.on("click", (event: { seriesId?: string; dataIndex?: number }) => {
      if (event.seriesId && event.seriesId in SERIES_FILTER && event.dataIndex !== undefined) {
        setSelection({ index: event.dataIndex, filter: SERIES_FILTER[event.seriesId] });
      }
    });
    const onBlankClick = (event: { target?: unknown; offsetX: number; offsetY: number }) => {
      if (event.target || !chart.containPixel({ gridIndex: mainGrid }, [event.offsetX, event.offsetY])) return;
      const [time] = chart.convertFromPixel({ gridIndex: mainGrid }, [event.offsetX, event.offsetY]) as number[];
      const index = model.points.findIndex((item) => time >= item.start && time < item.end);
      if (index >= 0) setSelection({ index, filter: "all" });
    };
    chart.getZr().on("click", onBlankClick);
    render();
    const observer = new ResizeObserver(render);
    observer.observe(element);
    return () => {
      observer.disconnect();
      chart.getZr().off("click", onBlankClick);
      chart.dispose();
    };
  }, [model, hasStatistics]);

  return (
    <section
      aria-label="课堂提问时间图"
      className="space-y-3.5 rounded-md border border-[var(--ws-color-border-secondary)] bg-surface p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 border-b border-[var(--ws-color-border-secondary)] pb-3">
        <div>
          <h2 className="text-base font-medium text-text-base">课堂提问变化</h2>
          <p className="mt-0.5 text-xs text-text-tertiary">
            {model.step ? `按 ${model.step / 60000} 分钟统计` : "按保存的时段统计"} · {model.classified ? "柱形按归类堆叠：回应教师、生成性、无关" : "生成性问题包含在学生提问总数中"}{hasStatistics && " · 点击时段查看原问"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-text-secondary">
          {model.classified ? <>
            <span className="inline-flex items-center gap-1.5">
              <i className="h-2.5 w-2.5 rounded-[0.125rem] bg-primary opacity-85" aria-hidden="true" />
              回应教师
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i className="h-2.5 w-2.5 rounded-[0.125rem] bg-[var(--ws-color-accent)] opacity-85" aria-hidden="true" />
              生成性
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i className="h-2.5 w-2.5 rounded-[0.125rem] bg-text-tertiary opacity-50" aria-hidden="true" />
              无关
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i className="h-2.5 w-2.5 rounded-[0.125rem] border border-[var(--ws-color-border-strong)] bg-[var(--ws-color-surface-3)]" aria-hidden="true" />
              未归类
            </span>
          </> : <>
            <span className="inline-flex items-center gap-1.5">
              <i className="h-2.5 w-2.5 rounded-[0.125rem] bg-primary opacity-75" aria-hidden="true" />
              学生提问
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i className="h-0.5 w-3.5 rounded-full bg-info" aria-hidden="true" />
              其中生成性
            </span>
          </>}
          {model.teachers.length > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <i className="h-2 w-2 rotate-45 bg-warning" aria-hidden="true" />
              教师提问
            </span>
          )}
        </div>
      </div>

      {hasStatistics ? (
        <div
          ref={chartRef}
          role="img"
          aria-label={model.classified ? "横轴为时间，纵轴为问题数；柱形按回应教师、生成性、无关堆叠。可通过下方查看时段选择原问。" : "横轴为时间，纵轴为问题数；柱形为全部有效学生提问，折线为其中的生成性问题。可通过下方查看时段选择原问。"}
          className="h-80 w-full sm:h-96"
        />
      ) : (
        <div
          role="status"
          className="flex h-48 items-center justify-center rounded-md border border-dashed border-[var(--ws-color-border)] bg-[var(--ws-color-workspace-muted)] text-sm text-text-tertiary"
        >
          本记录没有可绘制的时间统计
        </div>
      )}

      {model.notices.length > 0 && (
        <div className="space-y-1 rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] px-3 py-2 text-xs leading-relaxed text-text-secondary">
          {model.notices.map((notice) => <p key={notice}>{notice}</p>)}
        </div>
      )}

      {model.points.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ws-color-border-secondary)] pt-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <label htmlFor={selectId} className="inline-flex items-center gap-1.5 text-xs font-medium text-text-secondary">
              <Clock className="h-3.5 w-3.5 text-text-tertiary" aria-hidden="true" />
              查看时段
            </label>
            <div className="relative inline-flex max-w-full items-center">
              <select
                id={selectId}
                aria-label="查看时段"
                className="h-8 min-w-52 max-w-full cursor-pointer appearance-none rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border)] bg-surface pl-3 pr-8 font-mono text-sm tabular-nums text-text-base outline-none transition-colors hover:border-[var(--ws-color-border-strong)] hover:bg-[var(--ws-color-workspace-muted)] focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring"
                value={selection?.index ?? ""}
                onChange={(event) => setSelection(event.target.value === "" ? null : { index: Number(event.target.value), filter: "all" })}
              >
                <option value="">选择时段查看原问</option>
                {model.points.map((item, index) => (
                  <option key={item.start} value={index}>
                    {intervalLabel(item)} · {displayCount(item.total)}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-text-tertiary"
                aria-hidden="true"
              />
            </div>
          </div>
          {hasStatistics && !point && (
            <span className="text-xs text-text-tertiary">点击图上柱体或从下拉选择时段查看原问</span>
          )}
        </div>
      )}

      {point && (
        <section
          aria-label="时段原问"
          className="space-y-3 rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h3 className="font-mono text-sm font-medium tabular-nums text-text-base">{intervalLabel(point)}</h3>
              <p className="font-mono text-xs tabular-nums text-text-tertiary">
                学生提问 {displayCount(point.total)}
                {model.classified
                  ? ` · 回应 ${displayCount(point.response ?? null)} · 生成性 ${displayCount(point.generative)} · 无关 ${displayCount(point.unrelated ?? null)}`
                  : ` · 其中生成性 ${displayCount(point.generative)}`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[var(--ws-color-border-secondary)] bg-surface p-0.5">
                {filters.map((filter) => {
                  const active = selection!.filter === filter;
                  const text = filter === "all" ? FILTER_LABELS.all : model.classified ? FILTER_LABELS[filter] : "仅生成性";
                  return (
                    <Button
                      key={filter}
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-pressed={active}
                      onClick={() => setSelection({ index: selection!.index, filter })}
                      className={filterCapsuleClass(filter, active, model.classified)}
                    >
                      {text}
                    </Button>
                  );
                })}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelection(null)}
                className="h-8 gap-1 border-[var(--ws-color-border)] bg-surface px-2.5 text-xs text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                收起
              </Button>
            </div>
          </div>

          {point.total === 0 && !point.events.length ? (
            <p className="rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-surface px-3.5 py-2.5 text-xs text-text-tertiary">
              本时段没有有效学生提问。
            </p>
          ) : (
            <>
              {point.events.length > 0 && (
                <p className="text-xs leading-relaxed text-text-tertiary">
                  {completeEvents
                    ? `已保存本时段全部 ${point.events.length} 条有效原问。`
                    : `仅展示已保存的 ${point.events.length} 条有效原问，不能还原本时段全部记录。`}
                  {selection?.filter !== "all" && (model.classified
                    ? ` 当前仅显示“${FILTER_LABELS[selection!.filter]}”的原问。`
                    : " 当前仅显示已标记为迁移、延伸的原问。")}
                </p>
              )}

              {selectedEvents.length > 0 ? (
                <ol className="divide-y divide-[var(--ws-color-border-secondary)] rounded-md border border-[var(--ws-color-border-secondary)] bg-surface">
                  {selectedEvents.map((event, index) => (
                    <li key={`${event.message_id ?? event.time}-${index}`} className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                        <time className="font-mono tabular-nums text-text-tertiary">{timeLabel(event.time)}</time>
                        <span className="font-medium text-text-secondary">
                          {event.user_name || (event.student_id ? `学生 ${event.student_id}` : "学生信息未记录")}
                        </span>
                        {model.classified ? (
                          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs ${classifiedBadgeClass(event.label)}`}>
                            {labelText(event.label, model.subtypeLabels)}
                          </span>
                        ) : (
                          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs ${isGenerative(event) ? "bg-[var(--ws-color-info-soft)] font-medium text-info" : "bg-[var(--ws-color-surface-2)] text-text-secondary"}`}>
                            {event.question_type_label || (isGenerative(event) ? "生成性问题" : event.question_type ? "其他有效提问" : "分类未记录")}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-text-base">
                        {questionText(event)}
                      </p>
                      {event.label?.reason && (
                        <p className="mt-2 border-l-2 border-[var(--ws-color-border)] pl-2.5 text-xs leading-relaxed text-text-secondary">
                          判断依据：{event.label.reason}
                        </p>
                      )}
                      {event.label?.ambiguous && (
                        <p className="mt-2 flex items-start gap-1.5 rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] border-l-2 border-l-warning bg-warning-soft px-3 py-1.5 text-xs leading-relaxed text-text-base">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
                          <span>
                            多次判定未取得多数（{event.label.votes ?? "?"} 次中同意 {Math.round((event.label.agreement ?? 0) * 100)}%），请以原话为准
                          </span>
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              ) : selection?.filter !== "all" ? (
                <p className="rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-surface px-3.5 py-2.5 text-xs text-text-tertiary">
                  {model.classified
                    ? `本时段没有“${FILTER_LABELS[selection!.filter]}”的问题。`
                    : point.generative === 0
                      ? "本时段没有生成性问题。"
                      : "未保存可筛选的生成性原问；切换“全部”可查看已保存内容。"}
                </p>
              ) : point.examples.length > 0 ? (
                <div className="space-y-2 rounded-md border border-[var(--ws-color-border-secondary)] bg-surface p-3.5">
                  <p className="text-xs text-text-tertiary">典型原问摘要：本记录仅保存了摘要，不能还原全部原问或逐条分类。</p>
                  <ol className="divide-y divide-[var(--ws-color-border-secondary)] text-sm leading-relaxed text-text-base">
                    {point.examples.map((text, index) => (
                      <li key={index} className="whitespace-pre-wrap break-words py-2 first:pt-0 last:pb-0">
                        {text}
                      </li>
                    ))}
                  </ol>
                </div>
              ) : (
                <p className="rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-surface px-3.5 py-2.5 text-xs text-text-tertiary">
                  本记录未保存该时段的原问明细。
                </p>
              )}
            </>
          )}
        </section>
      )}
    </section>
  );
}
