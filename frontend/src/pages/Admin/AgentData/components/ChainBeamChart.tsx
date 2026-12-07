/**
 * 问题链光束图 — 学生轨迹汇聚版
 *
 * 每条线 = 一名学生的问题链轨迹
 * 相似问题（不同学生、时间差≤2分钟）合并为共享汇聚点
 * 多条线在共享点处汇聚 → 形成"光束"效果
 * 教师提问用琥珀色竖虚线标记
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GitBranch, Layers, Lightbulb, RotateCcw, Search, Users, X } from "lucide-react";
import { echarts } from "@/lib/echarts";
import dayjs from "dayjs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AGENT_CHART_FONT_SIZE,
  chartSurfaceStroke,
  getAgentChartAxisStyle,
  getAgentChartTheme,
  getAgentChartTooltipStyle,
  getRestrainedSeriesColors,
} from "./chartTheme";
import { alphaColor } from "@/lib/cssTokens";
import { escapeHtml, shortText } from "../normalize";

/* ─── 类型 ─── */
export interface MergedGroup {
  group_id: number;
  topic_label: string;
  merged_time: string; // ISO timestamp
  question_ids: number[];
  student_ids: (number | null)[];
  representative_question: string;
  questions: Array<{ message_id: number; user_id: number | null; content: string; created_at: string }>;
  member_count: number;
}

interface StudentChainQuestion {
  message_id: number;
  content: string;
  created_at: string;
}

interface StudentChain {
  user_id: number | null;
  user_name: string;
  questions: StudentChainQuestion[];
}

interface TeacherMark {
  time: string;
  question: string;
}

interface ChainBeamChartProps {
  mergedGroups: MergedGroup[];
  studentChains: StudentChain[];
  teacherMarks: TeacherMark[];
  startTime?: string; // ISO, 用于计算相对分钟
}

interface NormalizedStudent {
  key: string;
  id: number | null;
  name: string;
  questions: StudentChainQuestion[];
}

type ViewMode = "all" | "shared";

type BeamSelection =
  | { kind: "group"; groupId: number }
  | { kind: "student"; studentKey: string; activeMessageId?: number };

/* ─── 图表布局与视觉常量（统一几何管理，避免内联硬编码数字）─── */
const MAX_STUDENTS = 25;
const BEAM_GRID_LEFT = 40;
const BEAM_GRID_RIGHT = 24;
const BEAM_GRID_TOP = 58;
const BEAM_GRID_BOTTOM = 44;
const BEAM_LEGEND_TOP = 4;
const BEAM_LEGEND_SIDE = 12;
const BEAM_LEGEND_ITEM_WIDTH = 14;
const BEAM_LEGEND_ITEM_HEIGHT = 8;
const BEAM_LINE_STROKE = 1.75;
const BEAM_LINE_EMPHASIS_STROKE = 3;
const TEACHER_LINE_STROKE = 1.5;

const safeTimestamp = (iso?: string): number | null => {
  if (!iso) return null;
  const ts = dayjs(iso).valueOf();
  return Number.isFinite(ts) ? ts : null;
};

const formatClockTime = (iso?: string): string => {
  const ts = safeTimestamp(iso);
  return ts !== null ? dayjs(ts).format("HH:mm") : "—";
};

const studentKeyOf = (chain: StudentChain, fallbackIdx: number): string =>
  chain.user_id !== null && chain.user_id !== undefined
    ? `id:${chain.user_id}`
    : `name:${chain.user_name || `student-${fallbackIdx}`}`;

const ChainBeamChart: React.FC<ChainBeamChartProps> = ({
  mergedGroups,
  studentChains,
  teacherMarks,
  startTime,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>("all");
  const [studentQuery, setStudentQuery] = useState("");
  const [showTeacherMarks, setShowTeacherMarks] = useState(true);
  const [selection, setSelection] = useState<BeamSelection | null>(null);

  // 合并同学生链并按提问数排序（60 人班级取 Top 25 活跃学生，避免拥挤与卡顿）
  const { students, totalStudentCount } = useMemo(() => {
    const byKey = new Map<string, NormalizedStudent>();
    studentChains.forEach((sc, idx) => {
      const key = studentKeyOf(sc, idx);
      const existing = byKey.get(key);
      if (existing) {
        existing.questions.push(...sc.questions);
      } else {
        byKey.set(key, {
          key,
          id: sc.user_id,
          name: sc.user_name || "未知学生",
          questions: [...sc.questions],
        });
      }
    });

    const sorted = [...byKey.values()]
      .filter((s) => s.questions.length > 0)
      .sort((a, b) => b.questions.length - a.questions.length);

    return {
      totalStudentCount: sorted.length,
      students: sorted.slice(0, MAX_STUDENTS),
    };
  }, [studentChains]);

  const studentByKey = useMemo(() => {
    const map = new Map<string, NormalizedStudent>();
    students.forEach((s) => map.set(s.key, s));
    return map;
  }, [students]);

  const studentById = useMemo(() => {
    const map = new Map<number, NormalizedStudent>();
    students.forEach((s) => {
      if (s.id !== null) map.set(s.id, s);
    });
    return map;
  }, [students]);

  // 基准时间（用于计算相对分钟）
  const baseTime = useMemo(() => {
    const explicitStart = safeTimestamp(startTime);
    if (explicitStart !== null) return explicitStart;
    let earliest = Infinity;
    mergedGroups.forEach((g) => {
      const t = safeTimestamp(g.merged_time);
      if (t !== null && t < earliest) earliest = t;
    });
    students.forEach((s) => {
      s.questions.forEach((q) => {
        const t = safeTimestamp(q.created_at);
        if (t !== null && t < earliest) earliest = t;
      });
    });
    return Number.isFinite(earliest) ? earliest : Date.now();
  }, [mergedGroups, students, startTime]);

  const toMinute = useCallback(
    (iso?: string): number => {
      const ts = safeTimestamp(iso);
      if (ts === null) return 0;
      return Math.round((ts - baseTime) / 60000);
    },
    [baseTime],
  );

  // 构建合并点索引：message_id → group
  const messageToGroup = useMemo(() => {
    const map = new Map<number, MergedGroup>();
    mergedGroups.forEach((g) => {
      (g.question_ids || []).forEach((id) => map.set(id, g));
    });
    return map;
  }, [mergedGroups]);

  // 多人共享汇聚点（按时间排序）
  const sharedGroups = useMemo(
    () =>
      mergedGroups
        .filter((g) => g.member_count > 1)
        .slice()
        .sort((a, b) => (safeTimestamp(a.merged_time) ?? 0) - (safeTimestamp(b.merged_time) ?? 0)),
    [mergedGroups],
  );

  const sharedGroupById = useMemo(() => {
    const map = new Map<number, MergedGroup>();
    sharedGroups.forEach((g) => map.set(g.group_id, g));
    return map;
  }, [sharedGroups]);

  // 参与过共享汇聚点的学生集合
  const sharedStudentKeys = useMemo(() => {
    const keys = new Set<string>();
    students.forEach((student) => {
      const hasSharedQuestion = student.questions.some((q) => {
        const group = messageToGroup.get(q.message_id);
        return Boolean(group && group.member_count > 1);
      });
      if (hasSharedQuestion) {
        keys.add(student.key);
      }
    });
    sharedGroups.forEach((g) => {
      (g.student_ids || []).forEach((sid) => {
        if (sid !== null) {
          const matched = studentById.get(sid);
          if (matched) keys.add(matched.key);
        }
      });
    });
    return keys;
  }, [students, messageToGroup, sharedGroups, studentById]);

  // 筛选后的学生列表
  const trimmedQuery = studentQuery.trim().toLowerCase();
  const visibleStudents = useMemo(() => {
    return students.filter((student) => {
      if (viewMode === "shared" && !sharedStudentKeys.has(student.key)) return false;
      if (trimmedQuery && !student.name.toLowerCase().includes(trimmedQuery)) return false;
      return true;
    });
  }, [students, viewMode, sharedStudentKeys, trimmedQuery]);

  const visibleStudentIndex = useMemo(() => {
    const map = new Map<string, number>();
    visibleStudents.forEach((s, idx) => map.set(s.key, idx));
    return map;
  }, [visibleStudents]);

  // 筛选后可见的共享汇聚点
  const visibleSharedGroups = useMemo(() => {
    if (visibleStudents.length === 0) return [];
    if (!trimmedQuery) return sharedGroups;
    const visibleMsgIds = new Set<number>();
    const visibleIds = new Set<number>();
    visibleStudents.forEach((s) => {
      if (s.id !== null) visibleIds.add(s.id);
      s.questions.forEach((q) => visibleMsgIds.add(q.message_id));
    });
    return sharedGroups.filter(
      (g) =>
        (g.question_ids || []).some((qid) => visibleMsgIds.has(qid))
        || (g.student_ids || []).some((sid) => sid !== null && visibleIds.has(sid)),
    );
  }, [sharedGroups, visibleStudents, trimmedQuery]);

  // 为每个合并组计算当前视图的 Y 坐标
  const groupYMap = useMemo(() => {
    const map = new Map<number, number>();
    const centerY = Math.max(0, (visibleStudents.length - 1) / 2);
    const findStudentY = (sid: number | null, questionIds: number[]): number[] => {
      const yValues: number[] = [];
      if (sid !== null) {
        const st = studentById.get(sid);
        const y = st ? visibleStudentIndex.get(st.key) : undefined;
        if (y !== undefined) yValues.push(y);
      }
      if (yValues.length === 0 && questionIds.length > 0) {
        visibleStudents.forEach((s, idx) => {
          if (s.questions.some((q) => questionIds.includes(q.message_id))) {
            yValues.push(idx);
          }
        });
      }
      return yValues;
    };

    mergedGroups.forEach((g) => {
      if (g.member_count <= 1) {
        const ys = findStudentY(g.student_ids?.[0] ?? null, g.question_ids || []);
        map.set(g.group_id, ys.length > 0 ? ys[0] : 0);
      } else {
        const yValues: number[] = [];
        (g.student_ids || []).forEach((sid) => {
          if (sid !== null) {
            const st = studentById.get(sid);
            const y = st ? visibleStudentIndex.get(st.key) : undefined;
            if (y !== undefined) yValues.push(y);
          }
        });
        if (yValues.length === 0) {
          visibleStudents.forEach((s, idx) => {
            if (s.questions.some((q) => (g.question_ids || []).includes(q.message_id))) {
              yValues.push(idx);
            }
          });
        }
        const avgY =
          yValues.length > 0
            ? yValues.reduce((sum, val) => sum + val, 0) / yValues.length
            : centerY;
        map.set(g.group_id, avgY);
      }
    });
    return map;
  }, [mergedGroups, visibleStudents, visibleStudentIndex, studentById]);

  const totalQuestions = useMemo(
    () => students.reduce((sum, s) => sum + s.questions.length, 0),
    [students],
  );

  const hasActiveFilter =
    viewMode !== "all"
    || trimmedQuery.length > 0
    || (teacherMarks.length > 0 && !showTeacherMarks);

  const resetFilters = useCallback(() => {
    setViewMode("all");
    setStudentQuery("");
    setShowTeacherMarks(true);
  }, []);

  // 按当前可见学生数自适应容器比例（纯 Tailwind/rem，不引入硬编码 px）
  const chartHeightClass = useMemo(() => {
    if (visibleStudents.length <= 6) return "h-80 sm:h-96";
    if (visibleStudents.length <= 14) return "h-96 sm:h-[27rem]";
    return "h-[28rem] sm:h-[32rem]";
  }, [visibleStudents.length]);

  // 渲染 ECharts 光束图与点击联动
  useEffect(() => {
    if (!ref.current || visibleStudents.length === 0) {
      chartRef.current?.dispose();
      chartRef.current = null;
      return;
    }

    if (!chartRef.current) {
      chartRef.current = echarts.init(ref.current);
    }

    const chart = chartRef.current;
    const theme = getAgentChartTheme();
    const seriesColors = getRestrainedSeriesColors(theme);
    const axisStyle = getAgentChartAxisStyle(theme);
    const tooltipStyle = getAgentChartTooltipStyle(theme);
    const surfaceStroke = chartSurfaceStroke();

    let minMinute = 0;
    let maxMinute = 20;
    visibleStudents.forEach((s) => {
      s.questions.forEach((q) => {
        const m = toMinute(q.created_at);
        if (m < minMinute) minMinute = m;
        if (m + 2 > maxMinute) maxMinute = m + 2;
      });
    });
    if (showTeacherMarks) {
      teacherMarks.forEach((mark) => {
        const m = toMinute(mark.time);
        if (m < minMinute) minMinute = m;
        if (m + 2 > maxMinute) maxMinute = m + 2;
      });
    }

    const teacherLines = showTeacherMarks
      ? teacherMarks.map((mark, index) => ({
          xAxis: toMinute(mark.time),
          label: {
            formatter: `T${index + 1}`,
            position: "end" as const,
            distance: 6,
            fontSize: AGENT_CHART_FONT_SIZE,
            color: theme.teacher,
            fontWeight: 600,
          },
          lineStyle: {
            color: theme.teacher,
            width: TEACHER_LINE_STROKE,
            type: "dashed" as const,
            opacity: 0.65,
          },
        }))
      : [];

    const series: Record<string, unknown>[] = [];

    visibleStudents.forEach((student, sIdx) => {
      const color = seriesColors[sIdx % seriesColors.length];
      const isSelectedStudent = selection?.kind === "student" && selection.studentKey === student.key;
      const points = student.questions
        .map((q) => {
          const group = messageToGroup.get(q.message_id);
          const minute = toMinute(q.created_at);
          const y = group ? (groupYMap.get(group.group_id) ?? sIdx) : sIdx;
          return { minute, y, question: q.content, group, messageId: q.message_id, createdAt: q.created_at };
        })
        .sort((a, b) => a.minute - b.minute);

      series.push({
        name: student.name,
        type: "line",
        smooth: 0.38,
        symbol: "circle",
        symbolSize: (_value: unknown, params: { dataIndex: number }) => {
          const p = points[params.dataIndex];
          return p?.group && p.group.member_count > 1 ? Math.min(18, 8 + p.group.member_count * 1.5) : 7;
        },
        lineStyle: {
          color,
          width: isSelectedStudent ? BEAM_LINE_EMPHASIS_STROKE : BEAM_LINE_STROKE,
          opacity: isSelectedStudent ? 0.95 : 0.62,
        },
        itemStyle: {
          color,
          borderColor: surfaceStroke,
          borderWidth: 1.5,
        },
        emphasis: {
          focus: "series",
          lineStyle: { width: BEAM_LINE_EMPHASIS_STROKE, opacity: 1 },
          itemStyle: { borderWidth: 2, shadowBlur: 6, shadowColor: alphaColor(color, 0.45) },
        },
        data: points.map((p) => ({
          value: [p.minute, p.y],
          question: p.question,
          studentName: student.name,
          studentKey: student.key,
          messageId: p.messageId,
          createdAt: p.createdAt,
          group: p.group,
        })),
        z: isSelectedStudent ? 18 : 5 + sIdx,
      });
    });

    // 共享汇聚点外环高亮层
    const sharedData = visibleSharedGroups.map((g) => {
      const isSelectedGroup = selection?.kind === "group" && selection.groupId === g.group_id;
      return {
        value: [toMinute(g.merged_time), groupYMap.get(g.group_id) ?? 0],
        symbolSize: Math.min(30, 12 + g.member_count * 2.5),
        group: g,
        itemStyle: isSelectedGroup
          ? {
              color: alphaColor(theme.primary, 0.22),
              borderColor: theme.primary,
              borderWidth: 2,
            }
          : undefined,
      };
    });

    if (sharedData.length > 0) {
      series.push({
        name: "共享汇聚点",
        type: "scatter",
        symbol: "circle",
        symbolSize: (_val: unknown, params: { data?: { symbolSize?: number } }) =>
          params.data?.symbolSize ?? 14,
        itemStyle: {
          color: alphaColor(theme.primary, 0.12),
          borderColor: alphaColor(theme.primary, 0.55),
          borderWidth: 1.5,
        },
        emphasis: {
          scale: 1.15,
          itemStyle: {
            color: alphaColor(theme.primary, 0.2),
            borderColor: theme.primary,
            borderWidth: 2,
          },
        },
        data: sharedData,
        z: 20,
      });
    }

    if (series.length > 0 && teacherLines.length > 0) {
      series[0].markLine = { silent: true, symbol: ["none", "none"], data: teacherLines };
    }

    const spanMinutes = maxMinute - minMinute;

    chart.setOption(
      {
        animationDuration: 600,
        animationEasing: "cubicOut",
        tooltip: {
          trigger: "item",
          confine: true,
          ...tooltipStyle,
          formatter: (params: { data?: Record<string, unknown>; color?: string; seriesName?: string }) => {
            const d = params.data;
            if (!d) return "";
            const g = d.group as MergedGroup | undefined;
            if (g && g.member_count > 1) {
              const names = (g.student_ids || [])
                .map((sid) => (sid !== null ? studentById.get(sid)?.name : undefined) || "学生")
                .filter((name, idx, arr) => arr.indexOf(name) === idx)
                .join("、");
              return (
                `<span style="font-weight:550">${escapeHtml(g.topic_label || `汇聚组 ${g.group_id}`)}</span> · 第 ${toMinute(g.merged_time)} 分钟`
                + `<br/><span style="color:${theme.primary};font-weight:500">多人汇聚 · ${g.member_count} 人</span>`
                + (names ? `<br/><span style="color:${theme.textSecondary}">学生：${escapeHtml(names)}</span>` : "")
                + `<br/>「${escapeHtml(shortText(g.representative_question || "", 44))}」`
                + `<br/><span style="color:${theme.textMuted}">点击查看完整问题列表</span>`
              );
            }
            const name = String(d.studentName || params.seriesName || "");
            const q = String(d.question || "");
            const val = d.value as number[] | undefined;
            const min = Array.isArray(val) ? val[0] : 0;
            return (
              `<span style="font-weight:550;color:${params.color || theme.primary}">${escapeHtml(name)}</span> · 第 ${min} 分钟`
              + (q ? `<br/>「${escapeHtml(shortText(q, 44))}」` : "")
              + `<br/><span style="color:${theme.textMuted}">点击展开该生完整问题链</span>`
            );
          },
        },
        legend: {
          type: "scroll",
          top: BEAM_LEGEND_TOP,
          left: BEAM_LEGEND_SIDE,
          right: BEAM_LEGEND_SIDE,
          itemWidth: BEAM_LEGEND_ITEM_WIDTH,
          itemHeight: BEAM_LEGEND_ITEM_HEIGHT,
          itemGap: 14,
          pageIconColor: theme.primary,
          pageIconInactiveColor: theme.border,
          pageTextStyle: { color: theme.textSecondary, fontSize: AGENT_CHART_FONT_SIZE },
          textStyle: { color: theme.textSecondary, fontSize: AGENT_CHART_FONT_SIZE },
        },
        grid: {
          left: BEAM_GRID_LEFT,
          right: BEAM_GRID_RIGHT,
          top: BEAM_GRID_TOP,
          bottom: BEAM_GRID_BOTTOM,
        },
        xAxis: {
          type: "value",
          name: "课堂时间（分钟）",
          nameLocation: "middle",
          nameGap: 28,
          nameTextStyle: { color: theme.textSecondary, fontSize: AGENT_CHART_FONT_SIZE },
          min: minMinute,
          max: maxMinute,
          interval: spanMinutes <= 60 ? 5 : undefined,
          splitNumber: spanMinutes > 60 ? 8 : undefined,
          axisLine: axisStyle.axisLine,
          axisTick: axisStyle.axisTick,
          axisLabel: {
            ...axisStyle.axisLabel,
            formatter: "{value}'",
          },
          splitLine: axisStyle.splitLine,
        },
        yAxis: {
          type: "value",
          show: false,
          min: -0.6,
          max: Math.max(0.6, visibleStudents.length - 0.4),
        },
        series,
      },
      true,
    );

    chart.resize();

    const handleClick = (params: { data?: unknown }) => {
      if (!params.data || typeof params.data !== "object") return;
      const d = params.data as Record<string, unknown>;
      const g = d.group as MergedGroup | undefined;
      if (g && g.member_count > 1) {
        setSelection({ kind: "group", groupId: g.group_id });
        return;
      }
      const studentKey = d.studentKey as string | undefined;
      if (studentKey) {
        setSelection({
          kind: "student",
          studentKey,
          activeMessageId: typeof d.messageId === "number" ? d.messageId : undefined,
        });
      }
    };

    chart.off("click");
    chart.on("click", handleClick);

    return () => {
      chart.off("click", handleClick);
    };
  }, [
    visibleStudents,
    visibleSharedGroups,
    teacherMarks,
    showTeacherMarks,
    groupYMap,
    messageToGroup,
    selection,
    studentById,
    toMinute,
  ]);

  // 响应式尺寸同步与卸载清理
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
  }, [visibleStudents.length]);

  useEffect(() => {
    return () => {
      chartRef.current?.dispose();
      chartRef.current = null;
    };
  }, []);

  // 解析当前选中的汇聚组或学生问题链
  const selectedGroup =
    selection?.kind === "group" ? sharedGroupById.get(selection.groupId) ?? null : null;
  const selectedStudent =
    selection?.kind === "student" ? studentByKey.get(selection.studentKey) ?? null : null;

  const selectedStudentTimeline = useMemo(() => {
    if (!selectedStudent) return [];
    return selectedStudent.questions
      .slice()
      .sort((a, b) => (safeTimestamp(a.created_at) ?? 0) - (safeTimestamp(b.created_at) ?? 0));
  }, [selectedStudent]);

  // 快速定位热点（优先展示人数最多的共享汇聚点，若无则展示活跃学生）
  const quickHotspots = useMemo(
    () =>
      visibleSharedGroups
        .slice()
        .sort((a, b) => b.member_count - a.member_count)
        .slice(0, 6),
    [visibleSharedGroups],
  );

  // 平静 C1 空态
  if (students.length === 0) {
    return (
      <section
        aria-label="学生问题链光束图"
        className="rounded-md border border-[var(--ws-color-border-secondary)] bg-surface"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] px-4 py-3.5 sm:px-5">
          <div>
            <h2 className="text-base font-medium text-text-base">学生问题链光束图</h2>
            <p className="mt-0.5 text-xs text-text-tertiary">
              展示课堂内学生连续追问轨迹与多人相似问题的汇聚节点。
            </p>
          </div>
        </div>
        <div
          role="status"
          className="flex flex-col items-center justify-center px-6 py-12 text-center"
        >
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--ws-color-surface-2)] text-text-tertiary">
            <GitBranch className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="text-base font-medium text-text-base">暂无问题链数据</p>
          <p className="mt-1 max-w-sm text-xs leading-relaxed text-text-tertiary">
            本次分析尚未提取到可绘制的学生连续提问轨迹，可核对分析时段或课堂对话记录。
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="学生问题链光束图"
      className="overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-surface"
    >
      {/* 标题与轻量统计胶囊 */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] px-4 py-3.5 sm:px-5">
        <div className="min-w-0">
          <h2 className="text-base font-medium text-text-base">学生问题链光束图</h2>
          <p className="mt-0.5 text-xs text-text-tertiary">
            每条轨迹对应一名学生的追问路径，光束汇聚点表示多名学生提出相似问题；点击节点可展开原文详情。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums">
          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-0.5 text-text-secondary">
            <Users className="h-3.5 w-3.5 text-text-tertiary" aria-hidden="true" />
            {totalStudentCount > MAX_STUDENTS
              ? `活跃前 ${students.length}/${totalStudentCount} 人`
              : `${students.length} 名学生`}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-0.5 font-medium text-primary">
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            {sharedGroups.length} 汇聚点
          </span>
          <span className="inline-flex items-center rounded-full border border-[var(--ws-color-border-secondary)] bg-surface px-2.5 py-0.5 text-text-secondary">
            {totalQuestions} 次提问
          </span>
          {teacherMarks.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-0.5 font-medium text-warning">
              <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
              {teacherMarks.length} 教师提问
            </span>
          )}
        </div>
      </div>

      {/* 筛选工具条 + 视觉图例说明 */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-4 py-2.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="光束路径视图"
            className="inline-flex items-center rounded-sm border border-[var(--ws-color-border)] bg-surface p-0.5"
          >
            <button
              type="button"
              aria-pressed={viewMode === "all"}
              onClick={() => setViewMode("all")}
              className={`rounded-sm px-2.5 py-1 text-xs font-medium transition-colors ${
                viewMode === "all"
                  ? "bg-primary-soft text-primary"
                  : "text-text-secondary hover:text-text-base"
              }`}
            >
              全部路径
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "shared"}
              onClick={() => setViewMode("shared")}
              className={`inline-flex items-center gap-1 rounded-sm px-2.5 py-1 text-xs font-medium transition-colors ${
                viewMode === "shared"
                  ? "bg-primary-soft text-primary"
                  : "text-text-secondary hover:text-text-base"
              }`}
            >
              <span>仅看汇聚</span>
              <span className="font-mono text-xs tabular-nums text-text-tertiary">
                {sharedStudentKeys.size}
              </span>
            </button>
          </div>

          <div className="relative w-44 sm:w-52">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-tertiary"
              aria-hidden="true"
            />
            <Input
              type="text"
              value={studentQuery}
              onChange={(e) => setStudentQuery(e.target.value)}
              placeholder="筛选学生姓名..."
              aria-label="筛选学生姓名"
              className="h-8 bg-surface pl-8 pr-7 text-xs"
            />
            {studentQuery && (
              <button
                type="button"
                aria-label="清除学生筛选"
                onClick={() => setStudentQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-text-tertiary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {teacherMarks.length > 0 && (
            <button
              type="button"
              aria-pressed={showTeacherMarks}
              onClick={() => setShowTeacherMarks((v) => !v)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-sm border px-2.5 text-xs font-medium transition-colors ${
                showTeacherMarks
                  ? "border-[var(--ws-color-border)] bg-warning-soft text-warning"
                  : "border-[var(--ws-color-border)] bg-surface text-text-secondary hover:text-text-base"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${showTeacherMarks ? "bg-warning" : "bg-[var(--ws-color-border-strong)]"}`}
                aria-hidden="true"
              />
              教师提问标记
            </button>
          )}

          {hasActiveFilter && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetFilters}
              className="h-8 px-2 text-xs text-text-secondary hover:text-text-base"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              重置筛选
            </Button>
          )}
        </div>

        {/* 图例说明与当前显示统计 */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-tertiary">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3.5 rounded-full bg-primary" aria-hidden="true" />
            学生路径
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-primary bg-primary-soft" aria-hidden="true" />
            共享汇聚点
          </span>
          {teacherMarks.length > 0 && showTeacherMarks && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 border-t border-dashed border-warning" aria-hidden="true" />
              教师提问
            </span>
          )}
          <span className="font-mono tabular-nums text-text-secondary">
            当前 {visibleStudents.length}/{students.length} 人
          </span>
        </div>
      </div>

      {/* 光束图画布区域 */}
      <div className="px-3 py-3 sm:px-4">
        {visibleStudents.length === 0 ? (
          <div
            role="status"
            className="flex flex-col items-center justify-center rounded-sm border border-dashed border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] px-6 py-12 text-center"
          >
            <p className="text-base font-medium text-text-base">当前筛选条件下暂无匹配的问题链</p>
            <p className="mt-1 text-xs text-text-tertiary">
              可切换回「全部路径」或清空学生姓名筛选以恢复完整光束视图。
            </p>
            <Button type="button" variant="outline" size="sm" onClick={resetFilters} className="mt-4">
              重置筛选
            </Button>
          </div>
        ) : (
          <div
            ref={ref}
            className={`${chartHeightClass} w-full`}
            aria-label="学生问题链光束图画布"
          />
        )}
      </div>

      {/* 选中节点 / 问题链详情展开区 */}
      <div className="border-t border-[var(--ws-color-border-secondary)]">
        {selectedGroup ? (
          <div aria-label="汇聚节点详情" className="bg-surface px-4 py-4 sm:px-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-full bg-[var(--ws-color-indigo-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--ws-color-indigo)]">
                    共享汇聚点
                  </span>
                  <h3 className="text-base font-medium text-text-base">
                    {selectedGroup.topic_label || `汇聚组 ${selectedGroup.group_id}`}
                  </h3>
                  <span className="font-mono text-xs tabular-nums text-text-tertiary">
                    第 {toMinute(selectedGroup.merged_time)} 分钟 · {formatClockTime(selectedGroup.merged_time)} · {selectedGroup.member_count} 名学生
                  </span>
                </div>
                {selectedGroup.representative_question && (
                  <p className="text-sm leading-relaxed text-text-secondary">
                    代表性提问：「{selectedGroup.representative_question}」
                  </p>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSelection(null)}
                className="h-8 shrink-0 px-2 text-xs text-text-secondary"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                收起详情
              </Button>
            </div>

            {selectedGroup.questions && selectedGroup.questions.length > 0 ? (
              <ul className="mt-3 divide-y divide-[var(--ws-color-border-secondary)] rounded-sm border border-[var(--ws-color-border-secondary)]">
                {selectedGroup.questions.map((q) => {
                  const student = q.user_id !== null ? studentById.get(q.user_id) : undefined;
                  return (
                    <li
                      key={q.message_id}
                      className="flex flex-col gap-1.5 bg-surface px-3.5 py-2.5 sm:flex-row sm:items-start sm:gap-3"
                    >
                      <div className="flex shrink-0 items-center gap-2">
                        {student ? (
                          <button
                            type="button"
                            onClick={() =>
                              setSelection({
                                kind: "student",
                                studentKey: student.key,
                                activeMessageId: q.message_id,
                              })
                            }
                            className="inline-flex items-center rounded-sm bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary transition-colors hover:bg-[var(--ws-color-primary-light)]"
                          >
                            {student.name}
                          </button>
                        ) : (
                          <span className="inline-flex items-center rounded-sm bg-[var(--ws-color-surface-2)] px-2 py-0.5 text-xs font-medium text-text-secondary">
                            学生
                          </span>
                        )}
                        <span className="font-mono text-xs tabular-nums text-text-tertiary">
                          第 {toMinute(q.created_at)}′ · {formatClockTime(q.created_at)}
                        </span>
                      </div>
                      <p className="min-w-0 flex-1 text-sm leading-relaxed text-text-base">
                        {q.content || "（无提问正文）"}
                      </p>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-3 text-xs text-text-tertiary">该汇聚点未附带逐条原问明细。</p>
            )}
          </div>
        ) : selectedStudent ? (
          <div aria-label="学生问题链详情" className="bg-surface px-4 py-4 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-medium text-primary">
                  学生问题链
                </span>
                <h3 className="text-base font-medium text-text-base">{selectedStudent.name}</h3>
                <span className="font-mono text-xs tabular-nums text-text-tertiary">
                  共 {selectedStudentTimeline.length} 条追问
                </span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSelection(null)}
                className="h-8 shrink-0 px-2 text-xs text-text-secondary"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                收起详情
              </Button>
            </div>

            <ol className="mt-3 divide-y divide-[var(--ws-color-border-secondary)] rounded-sm border border-[var(--ws-color-border-secondary)]">
              {selectedStudentTimeline.map((q, index) => {
                const isActive =
                  selection?.kind === "student" && selection.activeMessageId === q.message_id;
                const linkedGroup = messageToGroup.get(q.message_id);
                return (
                  <li
                    key={q.message_id}
                    className={`flex flex-col gap-1.5 px-3.5 py-2.5 sm:flex-row sm:items-start sm:gap-3 ${
                      isActive ? "bg-primary-soft" : "bg-surface"
                    }`}
                  >
                    <div className="flex shrink-0 items-center gap-2 font-mono text-xs tabular-nums">
                      <span
                        className={`inline-flex h-5 min-w-6 items-center justify-center rounded-sm px-1.5 font-medium ${
                          isActive
                            ? "bg-primary text-primary-foreground"
                            : "bg-[var(--ws-color-surface-2)] text-text-secondary"
                        }`}
                      >
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="text-text-tertiary">
                        第 {toMinute(q.created_at)}′ · {formatClockTime(q.created_at)}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="text-sm leading-relaxed text-text-base">
                        {q.content || "（无提问正文）"}
                      </p>
                      {linkedGroup && linkedGroup.member_count > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelection({ kind: "group", groupId: linkedGroup.group_id })
                          }
                          className="inline-flex items-center gap-1 rounded-full bg-[var(--ws-color-indigo-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--ws-color-indigo)] transition-colors hover:bg-[var(--ws-color-hover-bg)]"
                        >
                          <Layers className="h-3 w-3" aria-hidden="true" />
                          <span>
                            汇聚：{linkedGroup.topic_label || `组 ${linkedGroup.group_id}`}（{linkedGroup.member_count} 人）
                          </span>
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 bg-[var(--ws-color-surface-2)] px-4 py-3 sm:px-5">
            <span className="text-xs text-text-secondary">
              {quickHotspots.length > 0
                ? "点击图中节点或下方汇聚热点查看详情："
                : "点击图中节点或选择学生快速展开问题链："}
            </span>
            {quickHotspots.length > 0
              ? quickHotspots.map((group) => (
                  <button
                    key={group.group_id}
                    type="button"
                    onClick={() => setSelection({ kind: "group", groupId: group.group_id })}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ws-color-border)] bg-surface px-2.5 py-1 text-xs text-text-base transition-colors hover:border-primary hover:bg-primary-soft hover:text-primary"
                  >
                    <span className="max-w-44 truncate font-medium">
                      {group.topic_label || `汇聚组 ${group.group_id}`}
                    </span>
                    <span className="font-mono tabular-nums text-primary">
                      {group.member_count}人
                    </span>
                  </button>
                ))
              : visibleStudents.slice(0, 6).map((student) => (
                  <button
                    key={student.key}
                    type="button"
                    onClick={() => setSelection({ kind: "student", studentKey: student.key })}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ws-color-border)] bg-surface px-2.5 py-1 text-xs text-text-base transition-colors hover:border-primary hover:bg-primary-soft hover:text-primary"
                  >
                    <span className="font-medium">{student.name}</span>
                    <span className="font-mono tabular-nums text-text-tertiary">
                      {student.questions.length}问
                    </span>
                  </button>
                ))}
          </div>
        )}
      </div>
    </section>
  );
};

export default ChainBeamChart;
