import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, test, vi } from "vitest";

const { useAnalysisDetailMock, useBeamDataMock, chartMock, chartClickHandlers } = vi.hoisted(() => ({
  useAnalysisDetailMock: vi.fn(),
  useBeamDataMock: vi.fn(),
  chartMock: {
    setOption: vi.fn(),
    resize: vi.fn(),
    dispose: vi.fn(),
  },
  chartClickHandlers: new Map<string, (event: unknown) => void>(),
}));

vi.mock("@/lib/echarts", () => ({
  echarts: {
    init: vi.fn(() => ({
      ...chartMock,
      on: (name: string, cb: (event: unknown) => void) => chartClickHandlers.set(name, cb),
      off: (name: string) => chartClickHandlers.delete(name),
    })),
  },
}));

vi.mock("@/pages/Admin/AgentData/results/SharedResultLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  navigateBackFromTaskAnalysis: vi.fn(),
}));

vi.mock("@/pages/Admin/AgentData/results/hooks/useAnalysisDetail", () => ({
  useAnalysisDetail: () => useAnalysisDetailMock(),
}));

vi.mock("@/pages/Admin/AgentData/results/hooks/useNormalizedResult", () => ({
  useNormalizedResult: () => ({}),
}));

vi.mock("@/pages/Admin/AgentData/results/hooks/useBeamData", () => ({
  useBeamData: (...args: unknown[]) => useBeamDataMock(...args),
}));

import ChainAnalysisResultPage from "@/pages/Admin/AgentData/results/ChainAnalysisResultPage";
import ChainBeamChart from "@/pages/Admin/AgentData/components/ChainBeamChart";

const defaultDetail = {
  id: 1,
  title: "问题链分析",
  class_name: "高一 1 班",
  created_at: "2026-07-19T00:00:00Z",
};

const defaultBeamData = {
  resultData: { merged_groups: [], deep_analysis: {} },
  chainCount: 0,
  teacherAnchorCount: 0,
  questionTotal: 0,
  studentTotal: 0,
  savedStudentChains: [],
};

beforeEach(() => {
  chartMock.setOption.mockClear();
  chartMock.resize.mockClear();
  chartMock.dispose.mockClear();
  chartClickHandlers.clear();
  useAnalysisDetailMock.mockReturnValue({
    loading: false,
    isBeamView: true,
    detail: defaultDetail,
  });
  useBeamDataMock.mockReturnValue(defaultBeamData);
});

afterEach(() => {
  cleanup();
});

test("does not show time-bucket controls that do not change the analysis", () => {
  render(<ChainAnalysisResultPage />);

  expect(screen.queryByRole("button", { name: "1分钟" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "3分钟" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "5分钟" })).not.toBeInTheDocument();
});

describe("ChainAnalysisResultPage C1 refinement", () => {
  it("renders TaskAnalysisStateShell in loading and error modes with conditional retry", () => {
    useAnalysisDetailMock.mockReturnValue({
      loading: true,
      isBeamView: true,
      detail: null,
    });
    const { rerender } = render(<ChainAnalysisResultPage />);
    expect(screen.getByRole("status")).toBeVisible();
    expect(screen.getByText("正在加载问题链分析报告")).toBeInTheDocument();

    const retry = vi.fn();
    useAnalysisDetailMock.mockReturnValue({
      loading: false,
      isBeamView: true,
      detail: null,
      error: "服务暂不可用，请稍后重试",
      retry,
    });
    rerender(<ChainAnalysisResultPage />);
    expect(screen.getByRole("alert")).toBeVisible();
    const retryBtn = screen.getByRole("button", { name: "重新加载" });
    fireEvent.click(retryBtn);
    expect(retry).toHaveBeenCalledTimes(1);

    // 记录不存在时不显示重试按钮，且 mock 省略 retry 时不报错
    useAnalysisDetailMock.mockReturnValue({
      loading: false,
      isBeamView: true,
      detail: null,
      error: "记录不存在",
    });
    rerender(<ChainAnalysisResultPage />);
    expect(screen.getByRole("alert")).toBeVisible();
    expect(screen.getByText("记录不存在")).toBeVisible();
    expect(screen.queryByRole("button", { name: "重新加载" })).not.toBeInTheDocument();
  });

  it("renders unified summary panel, restrained distribution chart, and collapsible review/summary sections", () => {
    useBeamDataMock.mockReturnValue({
      resultData: {
        agent_name: "算法助教",
        merge_threshold: 0.35,
        question_type_distribution: { clarify: 4, apply: 3, debug: 2 },
        merged_groups: [
          {
            group_id: 1,
            topic_label: "循环边界条件",
            merged_time: "2026-07-19T08:10:00Z",
            question_ids: [101, 102],
            student_ids: [1, 2],
            representative_question: "为什么循环终止条件是 i < n？",
            questions: [
              { message_id: 101, user_id: 1, content: "为什么循环终止条件是 i < n？", created_at: "2026-07-19T08:10:00Z" },
              { message_id: 102, user_id: 2, content: "i <= n 会越界吗？", created_at: "2026-07-19T08:11:00Z" },
            ],
            member_count: 2,
          },
        ],
        deep_analysis: {
          merged_groups_review: {
            confirmed: [1],
            split: [{ group_id: 2, reason: "语义差异较大" }],
            new_merges: [{ topic_label: "变量初始化", reason: "均涉及初值设置" }],
          },
          executive_summary: "学生追问主要围绕循环边界展开。",
          intervention_plan: {
            whole_class: [{ action: "统一演示数组下标边界案例" }],
            individual: [{ student: "张三", action: "单独巩固循环变量递增逻辑" }],
          },
        },
      },
      chainCount: 4,
      teacherAnchorCount: 2,
      questionTotal: 10,
      studentTotal: 3,
      savedStudentChains: [],
    });

    render(<ChainAnalysisResultPage />);

    // 1. 统一摘要面板
    const overview = screen.getByLabelText("问题链分析概览");
    expect(within(overview).getByText("算法助教")).toBeVisible();
    expect(within(overview).getByText("高一 1 班")).toBeVisible();
    expect(within(overview).getByText("学生数")).toBeVisible();
    expect(within(overview).getByText("2.5")).toBeVisible();

    // 2. 问题类型分布图配置校验：barMaxWidth 16~18，字号 >= 12px
    expect(chartMock.setOption).toHaveBeenCalled();
    const distOption = chartMock.setOption.mock.calls.at(-1)?.[0] as {
      series: Array<{ barMaxWidth: number; label: { fontSize: number } }>;
      xAxis: { axisLabel: { fontSize: number } };
      yAxis: { axisLabel: { fontSize: number } };
    };
    expect(distOption.series[0].barMaxWidth).toBeGreaterThanOrEqual(16);
    expect(distOption.series[0].barMaxWidth).toBeLessThanOrEqual(18);
    expect(distOption.xAxis.axisLabel.fontSize).toBeGreaterThanOrEqual(12);
    expect(distOption.yAxis.axisLabel.fontSize).toBeGreaterThanOrEqual(12);
    expect(distOption.series[0].label.fontSize).toBeGreaterThanOrEqual(12);

    // 3. 折叠区统一样式与交互
    const mergeToggle = screen.getByRole("button", { name: /合并审查详情/ });
    expect(mergeToggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(mergeToggle);
    expect(mergeToggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/建议拆分 1 组/)).toBeVisible();

    const summaryToggle = screen.getByRole("button", { name: /LLM 认知诊断摘要/ });
    expect(summaryToggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("学生追问主要围绕循环边界展开。")).toBeVisible();
    fireEvent.click(summaryToggle);
    expect(summaryToggle).toHaveAttribute("aria-expanded", "false");
  });
});

describe("ChainBeamChart", () => {
  it("renders a calm C1 empty state when no student chains exist", () => {
    render(
      <ChainBeamChart
        mergedGroups={[]}
        studentChains={[]}
        teacherMarks={[]}
      />,
    );
    expect(screen.getByRole("status")).toBeVisible();
    expect(screen.getByText("暂无问题链数据")).toBeVisible();
  });

  it("supports toolbar filtering, hotspot detail expansion, and student chain navigation", () => {
    const start = "2026-07-19T08:00:00Z";
    render(
      <ChainBeamChart
        startTime={start}
        teacherMarks={[{ time: "2026-07-19T08:05:00Z", question: "循环不变量是什么？" }]}
        mergedGroups={[
          {
            group_id: 7,
            topic_label: "循环边界条件",
            merged_time: "2026-07-19T08:08:00Z",
            question_ids: [1, 2],
            student_ids: [10, 20],
            representative_question: "边界为什么不能取等号？",
            questions: [
              { message_id: 1, user_id: 10, content: "边界为什么不能取等号？", created_at: "2026-07-19T08:08:00Z" },
              { message_id: 2, user_id: 20, content: "取等号会导致越界吗？", created_at: "2026-07-19T08:09:00Z" },
            ],
            member_count: 2,
          },
        ]}
        studentChains={[
          {
            user_id: 10,
            user_name: "李明",
            questions: [
              { message_id: 1, content: "边界为什么不能取等号？", created_at: "2026-07-19T08:08:00Z" },
              { message_id: 3, content: "那倒序遍历该怎么写？", created_at: "2026-07-19T08:12:00Z" },
            ],
          },
          {
            user_id: 20,
            user_name: "王芳",
            questions: [
              { message_id: 2, content: "取等号会导致越界吗？", created_at: "2026-07-19T08:09:00Z" },
            ],
          },
          {
            user_id: 30,
            user_name: "赵强",
            questions: [
              { message_id: 4, content: "时间复杂度怎么算？", created_at: "2026-07-19T08:15:00Z" },
            ],
          },
        ]}
      />,
    );

    // 确认无 1/3/5 分钟无效分桶按钮
    expect(screen.queryByRole("button", { name: "1分钟" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "3分钟" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "5分钟" })).not.toBeInTheDocument();

    // 校验 ECharts 字号均 >= 12px
    const beamOption = chartMock.setOption.mock.calls.at(-1)?.[0] as {
      legend: { textStyle: { fontSize: number } };
      xAxis: { axisLabel: { fontSize: number }; nameTextStyle: { fontSize: number } };
    };
    expect(beamOption.legend.textStyle.fontSize).toBeGreaterThanOrEqual(12);
    expect(beamOption.xAxis.axisLabel.fontSize).toBeGreaterThanOrEqual(12);
    expect(beamOption.xAxis.nameTextStyle.fontSize).toBeGreaterThanOrEqual(12);

    // 筛选工具条：仅看汇聚（仅保留参与汇聚的 2 人）
    fireEvent.click(screen.getByRole("button", { name: /仅看汇聚/ }));
    expect(screen.getByText("当前 2/3 人")).toBeVisible();

    // 搜索筛选学生
    const input = screen.getByLabelText("筛选学生姓名");
    fireEvent.change(input, { target: { value: "不存在的学生" } });
    expect(screen.getByText("当前筛选条件下暂无匹配的问题链")).toBeVisible();

    fireEvent.click(screen.getAllByRole("button", { name: "重置筛选" })[0]);
    expect(screen.getByText("当前 3/3 人")).toBeVisible();

    // 点选热点展开汇聚详情，再跳转至学生完整问题链并收起
    fireEvent.click(screen.getByRole("button", { name: /循环边界条件/ }));
    const groupDetail = screen.getByLabelText("汇聚节点详情");
    expect(within(groupDetail).getByText("边界为什么不能取等号？")).toBeVisible();

    fireEvent.click(within(groupDetail).getByRole("button", { name: "李明" }));
    const studentDetail = screen.getByLabelText("学生问题链详情");
    expect(within(studentDetail).getByText("那倒序遍历该怎么写？")).toBeVisible();

    fireEvent.click(within(studentDetail).getByRole("button", { name: "收起详情" }));
    expect(screen.queryByLabelText("学生问题链详情")).not.toBeInTheDocument();
  });
});
