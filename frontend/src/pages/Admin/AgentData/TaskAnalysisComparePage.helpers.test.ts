import { describe, expect, it } from "vitest";
import {
  bloomSeriesData,
  buildGenerativeComparison,
  buildTimelineLegendNames,
  formatBloomAxisLabel,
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
  it("keeps missing Bloom levels as gaps instead of zero", () => {
    const data = bloomSeriesData([
      record(1, { bloom: { 记忆: 3 } }),
      record(2, { bloom: { 记忆: 0, 理解: 2 } }),
      record(3, {}),
    ], "理解");
    expect(data).toEqual([null, 2, null]);
  });

  it("uses real bucket_start minutes and aligns records by the earliest bucket", () => {
    const series = timelineSeriesData([
      record(1, { timeline_buckets: [
        { bucket_start: "2026-01-01T00:00:00Z", question_count: 1 },
        { bucket_start: "2026-01-01T00:03:00Z", question_count: 2 },
      ] }),
      record(2, { timeline_buckets: [
        { bucket_start: "2026-01-01T00:01:00Z", question_count: 3 },
      ] }),
    ]);
    expect(series[0].data).toEqual([[0, 1], [3, 2]]);
    expect(series[1].data).toEqual([[1, 3]]);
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

  it("wraps long Bloom axis labels into at most two lines with ellipsis", () => {
    const label = formatBloomAxisLabel(
      { id: 1, title: "高一（3）班人工智能与数据可视化课堂深度探究任务分析完整对比标题" },
      2,
    );
    expect(label.split("\n").length).toBe(2);
    expect(label.endsWith("…")).toBe(true);
  });

  it("disambiguates duplicate timeline legend titles with date or id", () => {
    const names = buildTimelineLegendNames([
      { id: 1, title: "二分查找探究", created_at: "2026-11-18T10:00:00Z" },
      { id: 2, title: "二分查找探究", created_at: "2026-11-19T10:00:00Z" },
      { id: 3, title: "二分查找探究", created_at: "2026-11-19T14:00:00Z" },
    ]);
    expect(new Set(names).size).toBe(3);
    expect(names[0]).toContain("11-18");
    expect(names[1]).toContain("#2");
    expect(names[2]).toContain("#3");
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
