import { describe, expect, it } from "vitest";
import {
  bloomSeriesData,
  buildGenerativeComparison,
  buildTimelineLegendNames,
  formatBloomAxisLabel,
  formatCompareRecordTitleWithId,
  timelineSeriesData,
} from "@/pages/Admin/AgentData/TaskAnalysisComparePage";

const record = (id: number, result: any) => ({
  id,
  title: `T${id}`,
  created_at: "2026-01-01T00:00:00Z",
  result,
  normalizedResult: result,
  compareKey: `${id}-0`,
});

describe("comparison chart data", () => {
  it("keeps missing Bloom levels as gaps instead of zero and falls back to bucket distributions", () => {
    const data = bloomSeriesData([
      record(1, { bloom: { 记忆: 3 } }),
      record(2, { bloom: { 记忆: 0, 理解: 2 } }),
      record(3, {}),
    ], "理解");
    expect(data).toEqual([null, 2, null]);

    const fallbackRecords = [
      record(11, {
        timeline_buckets: [
          { bloom: { 记忆: 2, 理解: 1 } },
          { bloom_distribution: { 记忆: 3 } },
        ],
      }),
      record(12, {
        bloom: { 记忆: 9 },
        timeline_buckets: [{ bloom: { 记忆: 1, 理解: 4 } }],
      }),
      record(13, { timeline_buckets: [{ question_count: 5 }] }),
    ];
    expect(bloomSeriesData(fallbackRecords, "记忆")).toEqual([5, 9, null]);
    expect(bloomSeriesData(fallbackRecords, "理解")).toEqual([1, null, null]);
    expect(bloomSeriesData(fallbackRecords, "应用")).toEqual([null, null, null]);
  });

  it("aligns each session independently to its own earliest bucket_start even across days", () => {
    const series = timelineSeriesData([
      record(1, { timeline_buckets: [
        { bucket_start: "2026-01-01T08:00:00Z", question_count: 1 },
        { bucket_start: "2026-01-01T08:03:00Z", question_count: 2 },
      ] }),
      record(2, { timeline_buckets: [
        { bucket_start: "2026-01-03T14:10:00Z", question_count: 3 },
        { bucket_start: "2026-01-03T14:15:00Z", question_count: 4 },
      ] }),
    ]);
    expect(series[0].data).toEqual([[0, 1], [3, 2]]);
    expect(series[1].data).toEqual([[0, 3], [5, 4]]);
  });

  it("sorts out-of-order buckets within a session before computing relative minutes", () => {
    const series = timelineSeriesData([
      record(1, { timeline_buckets: [
        { bucket_start: "2026-01-01T08:05:00Z", question_count: 5 },
        { bucket_start: "2026-01-01T08:01:00Z", question_count: 2 },
      ] }),
    ]);
    expect(series[0].data).toEqual([[0, 2], [4, 5]]);
  });

  it("ignores buckets without a valid timestamp", () => {
    const series = timelineSeriesData([
      record(1, { timeline_buckets: [
        { bucket_start: "invalid", question_count: 9 },
        { bucket_start: "2026-01-01T00:02:00Z", question_count: 4 },
      ] }),
    ]);
    expect(series[0].data).toEqual([[0, 4]]);
  });

  it("wraps long Bloom axis labels into at most two lines with ellipsis and #id disambiguation", () => {
    const label1 = formatBloomAxisLabel(
      { id: 1, title: "高一（3）班人工智能与数据可视化课堂深度探究任务分析完整对比标题" },
      2,
    );
    const label2 = formatBloomAxisLabel(
      { id: 2, title: "高一（3）班人工智能与数据可视化课堂深度探究任务分析完整对比标题" },
      2,
    );
    expect(label1.split("\n").length).toBe(2);
    expect(label1).toContain("…");
    expect(label1).toContain("#1");
    expect(label2).toContain("#2");
    expect(label1).not.toBe(label2);
    expect(formatBloomAxisLabel({ id: 9, title: "  " }, 2)).toBe("#9");
  });

  it("includes #id in timeline legend and header titles while keeping date disambiguation", () => {
    const names = buildTimelineLegendNames([
      { id: 1, title: "二分查找探究", created_at: "2026-11-18T10:00:00Z" },
      { id: 2, title: "二分查找探究", created_at: "2026-11-19T10:00:00Z" },
      { id: 3, title: "二分查找探究", created_at: "2026-11-19T14:00:00Z" },
      { id: 4, title: "排序算法对比", created_at: "2026-11-20T09:00:00Z" },
      { id: 5, title: "", created_at: "2026-11-20T10:00:00Z" },
    ]);
    expect(new Set(names).size).toBe(5);
    expect(names[0]).toContain("11-18");
    expect(names[0]).toContain("#1");
    expect(names[1]).toContain("#2");
    expect(names[2]).toContain("#3");
    expect(names[3]).toBe("排序算法对比 #4");
    expect(names[4]).toBe("#5");
    expect(formatCompareRecordTitleWithId({ id: 7, title: "图论复习" })).toBe("图论复习 #7");
    expect(formatCompareRecordTitleWithId({ id: 8, title: "" })).toBe("#8");
  });

  it("separates shared systematic gaps from single-session unique topics", () => {
    const res = buildGenerativeComparison([
      record(1, { uncovered: [{ topic: "边界条件" }, { topic: "边界条件" }, { topic: "递归栈溢出" }] }),
      record(2, { uncovered: [{ topic: "边界条件" }, { topic: "复杂度推导" }] }),
    ]);
    expect(res.shared).toEqual([{ topic: "边界条件", count: 2 }]);
    expect(res.unique.map((u) => u.topic)).toEqual(["递归栈溢出", "复杂度推导"]);
  });
});
