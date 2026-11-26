import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AssessmentConfig,
  BasicProfileResponse,
  SessionListItem,
  SessionResultResponse,
  StatisticsResponse,
  StudentProfile,
} from "@services/assessment";

const chartOptionsCaptured: Array<Record<string, unknown>> = [];
const radarPropsCaptured: Array<{
  series?: Array<{ name: string; data: Record<string, number>; color?: string }>;
  size?: number;
}> = [];

const serviceMocks = vi.hoisted(() => ({
  getConfig: vi.fn(),
  getStatistics: vi.fn(),
  getConfigSessions: vi.fn(),
  getClassNames: vi.fn(),
  getSessionDetail: vi.fn(),
  getAdminBasicProfile: vi.fn(),
  allowRetest: vi.fn(),
  batchRetest: vi.fn(),
  exportXlsx: vi.fn(),
  profileList: vi.fn(),
  profileGenerate: vi.fn(),
  profileBatchGenerate: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  toastInfo: vi.fn(),
  toastWarning: vi.fn(),
}));

vi.mock("@services/assessment", () => ({
  assessmentConfigApi: {
    get: serviceMocks.getConfig,
  },
  assessmentSessionApi: {
    getStatistics: serviceMocks.getStatistics,
    getConfigSessions: serviceMocks.getConfigSessions,
    getClassNames: serviceMocks.getClassNames,
    getSessionDetail: serviceMocks.getSessionDetail,
    getAdminBasicProfile: serviceMocks.getAdminBasicProfile,
    allowRetest: serviceMocks.allowRetest,
    batchRetest: serviceMocks.batchRetest,
    exportXlsx: serviceMocks.exportXlsx,
  },
  profileApi: {
    list: serviceMocks.profileList,
    generate: serviceMocks.profileGenerate,
    batchGenerate: serviceMocks.profileBatchGenerate,
  },
}));

vi.mock("@/lib/toast", () => ({
  showMessage: {
    success: serviceMocks.toastSuccess,
    error: serviceMocks.toastError,
    info: serviceMocks.toastInfo,
    warning: serviceMocks.toastWarning,
  },
}));

vi.mock("echarts-for-react/lib/core", () => ({
  default: ({ option }: { option: Record<string, unknown> }) => {
    chartOptionsCaptured.push(option);
    return <div data-testid="echarts-mock" />;
  },
}));

vi.mock("@components/RadarChart", () => ({
  default: (props: {
    series?: Array<{ name: string; data: Record<string, number>; color?: string }>;
    size?: number;
  }) => {
    radarPropsCaptured.push(props);
    return (
      <div data-testid="radar-chart-mock">
        {props.series?.map((s) => s.name).join(" vs ")}
      </div>
    );
  },
}));

vi.mock("@components/ProfileView", () => ({
  BasicProfileView: ({ data }: { data: BasicProfileResponse }) => (
    <div data-testid="basic-profile-view">
      初级画像得分：{data.earned_score}/{data.total_score}
    </div>
  ),
  AdvancedProfileView: ({ profile }: { profile: StudentProfile }) => (
    <div data-testid="advanced-profile-view">
      三维画像摘要：{profile.result_text || "已生成"}
    </div>
  ),
  AdvancedProfileEmpty: ({
    onGenerate,
    loading,
  }: {
    onGenerate: () => void;
    loading?: boolean;
  }) => (
    <div data-testid="advanced-profile-empty">
      <button type="button" disabled={loading} onClick={onGenerate}>
        生成三维画像
      </button>
    </div>
  ),
}));

import StatisticsPage from "./StatisticsPage";

const mockConfig: AssessmentConfig = {
  id: 42,
  title: "Python 循环结构单元测评",
  agent_id: 9,
  agent_name: "信息科技助教",
  grade: "高一",
  teaching_objectives: "掌握 for / while 循环与嵌套结构",
  knowledge_points: JSON.stringify(["for循环", "while循环", "循环嵌套"]),
  total_score: 100,
  question_config: null,
  ai_prompt: null,
  time_limit_minutes: 45,
  available_start: null,
  available_end: null,
  enabled: true,
  created_by_user_id: 1,
  creator_name: "王老师",
  question_count: 10,
  session_count: 32,
  config_agents: [{ id: 9, name: "信息科技助教", agent_type: "general" }],
  created_at: "2026-11-01T08:00:00Z",
  updated_at: "2026-11-20T08:00:00Z",
};

const mockStatistics: StatisticsResponse = {
  config_id: 42,
  config_title: "Python 循环结构单元测评",
  total_students: 32,
  submitted_count: 30,
  avg_score: 82.4,
  max_score: 98,
  min_score: 52,
  pass_rate: 0.87,
  knowledge_rates: {
    "for循环": 92,
    "while循环": 74,
    "循环嵌套": 55,
  },
  score_distribution: [
    { range: "0-59", count: 4 },
    { range: "60-79", count: 8 },
    { range: "80-89", count: 10 },
    { range: "90-100", count: 8 },
  ],
  trend_data: [
    { date: "2026-11-20", count: 12, avg_score: 79.5 },
    { date: "2026-11-21", count: 18, avg_score: 84.3 },
  ],
};

const mockSessions: SessionListItem[] = [
  {
    id: 101,
    user_id: 2001,
    user_name: "林清禾",
    class_name: "高一(1)班",
    status: "graded",
    earned_score: 88,
    total_score: 100,
    started_at: "2026-11-21T09:00:00Z",
    submitted_at: "2026-11-21T09:12:30Z",
    created_at: "2026-11-21T09:00:00Z",
  },
  {
    id: 102,
    user_id: 2002,
    user_name: "陈远航",
    class_name: "高一(2)班",
    status: "in_progress",
    earned_score: null,
    total_score: 100,
    started_at: "2026-11-21T10:00:00Z",
    submitted_at: null,
    created_at: "2026-11-21T10:00:00Z",
  },
];

const mockDetail: SessionResultResponse = {
  session_id: 101,
  config_id: 42,
  config_title: "Python 循环结构单元测评",
  status: "graded",
  earned_score: 88,
  total_score: 100,
  started_at: "2026-11-21T09:00:00Z",
  submitted_at: "2026-11-21T09:12:30Z",
  basic_profile_id: 501,
  answers: [
    {
      id: 1,
      question_type: "choice",
      content: "下列哪段代码可以正确计算 1 到 10 的累加和？",
      options: JSON.stringify({ A: "range(1, 10)", B: "range(1, 11)" }),
      student_answer: "B",
      correct_answer: "B",
      is_correct: true,
      earned_score: 10,
      max_score: 10,
      explanation: "range(1, 11) 包含左端点 1 且不包含右端点 11。",
      ai_feedback: null,
    },
    {
      id: 2,
      question_type: "short_answer",
      content: "请说明 while 循环忘记更新条件变量会导致什么后果。",
      options: null,
      student_answer: "程序提前结束",
      correct_answer: "导致死循环，循环条件始终为真",
      is_correct: false,
      earned_score: 0,
      max_score: 12,
      explanation: "缺少条件更新语句会使循环终止条件永不满足。",
      ai_feedback: "请注意区分死循环与正常退出条件。",
    },
  ],
};

const mockBasicProfile: BasicProfileResponse = {
  id: 501,
  session_id: 101,
  user_id: 2001,
  config_id: 42,
  earned_score: 88,
  total_score: 100,
  knowledge_scores: JSON.stringify({ "for循环": 100, "循环嵌套": 60 }),
  wrong_points: JSON.stringify(["while循环边界条件"]),
  ai_summary: "基础扎实，需加强循环终止条件分析。",
  created_at: "2026-11-21T09:13:00Z",
};

const mockAdvancedProfile: StudentProfile = {
  id: 601,
  profile_type: "individual",
  target_id: "2001",
  config_id: 42,
  config_title: "Python 循环结构单元测评",
  discussion_session_id: null,
  agent_ids: "[9]",
  created_by_user_id: 1,
  creator_name: "王老师",
  data_sources: null,
  result_text: "算法迁移能力强",
  scores: null,
  created_at: "2026-11-21T09:15:00Z",
};

function collectFontSizes(node: unknown, out: number[] = []): number[] {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    node.forEach((item) => collectFontSizes(item, out));
    return out;
  }
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (key === "fontSize" && typeof value === "number") {
      out.push(value);
    } else if (value && typeof value === "object") {
      collectFontSizes(value, out);
    }
  }
  return out;
}

function collectRawVarStrings(node: unknown, out: string[] = []): string[] {
  if (typeof node === "string") {
    if (node.includes("var(--")) out.push(node);
    return out;
  }
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    node.forEach((item) => collectRawVarStrings(item, out));
    return out;
  }
  Object.values(node as Record<string, unknown>).forEach((value) =>
    collectRawVarStrings(value, out),
  );
  return out;
}

function renderStatisticsPage(initialUrl = "/admin/assessment/42/statistics") {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  const router = createMemoryRouter(
    [
      { path: "/admin/assessment/:id/statistics", element: <StatisticsPage /> },
      { path: "/admin/assessment", element: <div>测评列表页</div> },
      { path: "/admin/assessment/:id/questions", element: <div>题库设置页</div> },
    ],
    { initialEntries: [initialUrl] },
  );

  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );

  return { ...view, router, queryClient };
}

beforeEach(() => {
  chartOptionsCaptured.length = 0;
  radarPropsCaptured.length = 0;
  vi.clearAllMocks();

  serviceMocks.getConfig.mockResolvedValue(mockConfig);
  serviceMocks.getStatistics.mockResolvedValue(mockStatistics);
  serviceMocks.getConfigSessions.mockResolvedValue({
    items: mockSessions,
    total: mockSessions.length,
    page: 1,
    page_size: 20,
    total_pages: 1,
  });
  serviceMocks.getClassNames.mockResolvedValue(["高一(1)班", "高一(2)班"]);
  serviceMocks.getSessionDetail.mockResolvedValue(mockDetail);
  serviceMocks.getAdminBasicProfile.mockResolvedValue(mockBasicProfile);
  serviceMocks.profileList.mockResolvedValue({ items: [mockAdvancedProfile], total: 1 });
  serviceMocks.profileGenerate.mockResolvedValue(mockAdvancedProfile);
  serviceMocks.profileBatchGenerate.mockResolvedValue({ count: 1, items: [mockAdvancedProfile] });
  serviceMocks.allowRetest.mockResolvedValue({ message: "ok" });
  serviceMocks.batchRetest.mockResolvedValue({ message: "已重置", deleted_count: 1 });
  serviceMocks.exportXlsx.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
});

describe("AdminAssessmentStatisticsPage (C1 Dew Mist)", () => {
  it("renders header badges, KPI grid, knowledge breakdown, and student table", async () => {
    renderStatisticsPage();

    expect(
      await screen.findByRole("heading", { name: "Python 循环结构单元测评" }),
    ).toBeVisible();
    expect(screen.getByText("已启用")).toBeVisible();
    expect(screen.getByText("高一")).toBeVisible();

    // KPI metrics strip
    const kpiSection = screen.getByRole("region", { name: "测评统计指标" });
    expect(within(kpiSection).getByText("参与人数")).toBeVisible();
    expect(within(kpiSection).getByText("32")).toBeVisible();
    expect(within(kpiSection).getByText("82.4")).toBeVisible();
    expect(within(kpiSection).getByText("87%")).toBeVisible();

    // Knowledge mastery breakdown sorted ascending (weakest first: 循环嵌套 55% -> while循环 74% -> for循环 92%)
    const weakPoint = await screen.findByText("循环嵌套");
    const strongPoint = screen.getByText("for循环");
    expect(
      weakPoint.compareDocumentPosition(strongPoint) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Student list rows with formatted score and duration
    expect(await screen.findByText("林清禾")).toBeVisible();
    expect(screen.getByText("12分30秒")).toBeVisible();
    expect(screen.getByText("高一(1)班")).toBeVisible();
    expect(screen.getByText("陈远航")).toBeVisible();
  });

  it("enforces >= 12px font sizes and resolved palette tokens in ECharts options", async () => {
    renderStatisticsPage();

    await waitFor(() => {
      expect(chartOptionsCaptured.length).toBeGreaterThanOrEqual(2);
    });

    const latestTwo = chartOptionsCaptured.slice(-2);
    for (const option of latestTwo) {
      const sizes = collectFontSizes(option);
      expect(sizes.length).toBeGreaterThan(0);
      for (const size of sizes) {
        expect(size).toBeGreaterThanOrEqual(12);
      }
      expect(collectRawVarStrings(option)).toEqual([]);
    }
  });

  it("renders clean empty states when trend and score distribution have no data", async () => {
    serviceMocks.getStatistics.mockResolvedValue({
      ...mockStatistics,
      trend_data: [],
      score_distribution: [],
      knowledge_rates: {},
    });

    renderStatisticsPage();

    expect(
      await screen.findByText("当前筛选范围内暂无趋势数据"),
    ).toBeVisible();
    expect(screen.getByText("当前筛选范围内暂无分数分布")).toBeVisible();
    expect(screen.getByText("暂无知识点数据")).toBeVisible();
  });

  it("supports student search, row selection, batch retest confirmation, and export", async () => {
    renderStatisticsPage();

    await screen.findByText("林清禾");

    // Search student
    const searchInput = screen.getByRole("textbox", { name: "搜索学生" });
    fireEvent.change(searchInput, { target: { value: "林清禾" } });
    fireEvent.keyDown(searchInput, { key: "Enter" });

    await waitFor(() => {
      expect(serviceMocks.getConfigSessions).toHaveBeenCalledWith(
        42,
        expect.objectContaining({ search: "林清禾" }),
      );
    });

    // Clear search
    fireEvent.click(screen.getByRole("button", { name: "清空学生搜索" }));
    await waitFor(() => {
      expect(searchInput).toHaveValue("");
    });

    // Select a graded row & trigger batch retest confirmation
    const rowCheckbox = screen.getByRole("checkbox", { name: "选择学生 林清禾" });
    fireEvent.click(rowCheckbox);
    expect(screen.getByText("已选 1 人")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "批量重测" }));
    expect(
      await screen.findByText("确定让选中的 1 名学生重新测试？"),
    ).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "确认重测" }));
    await waitFor(() => {
      expect(serviceMocks.batchRetest).toHaveBeenCalledWith(42, {
        session_ids: [101],
      });
    });

    // Export
    fireEvent.click(screen.getByRole("button", { name: "导出" }));
    await waitFor(() => {
      expect(serviceMocks.exportXlsx).toHaveBeenCalledWith(42, expect.any(Object));
    });
  });

  it("opens answer detail dialog with structured options and wrong-only filter", async () => {
    renderStatisticsPage();

    await screen.findByText("林清禾");
    const detailButtons = screen.getAllByRole("button", { name: "详情" });
    fireEvent.click(detailButtons[0]);

    expect(await screen.findByText("答题详情")).toBeVisible();
    expect(
      await screen.findByText("下列哪段代码可以正确计算 1 到 10 的累加和？"),
    ).toBeVisible();
    // Wrong answer is expanded by default so teacher sees feedback immediately
    expect(
      screen.getByText("请注意区分死循环与正常退出条件。"),
    ).toBeVisible();

    // Expand all answers to inspect structured choice options on correct answer
    fireEvent.click(screen.getByRole("button", { name: "全部展开" }));
    expect(screen.getByText("range(1, 11)")).toBeVisible();

    // Filter to wrong answers only
    fireEvent.click(screen.getByRole("button", { name: /仅看错题/ }));
    expect(
      screen.queryByText("下列哪段代码可以正确计算 1 到 10 的累加和？"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("请说明 while 循环忘记更新条件变量会导致什么后果。"),
    ).toBeVisible();
  });

  it("opens student profile dialog, switches tabs, and regenerates advanced profile", async () => {
    renderStatisticsPage();

    await screen.findByText("林清禾");
    fireEvent.click(screen.getByRole("button", { name: "画像" }));

    expect(await screen.findByText("学生画像详情")).toBeVisible();
    expect(await screen.findByTestId("basic-profile-view")).toHaveTextContent(
      "初级画像得分：88/100",
    );

    // Switch to advanced tab
    const advancedTab = screen.getByRole("tab", { name: /三维画像/ });
    fireEvent.mouseDown(advancedTab);
    fireEvent.click(advancedTab);

    expect(
      await screen.findByTestId("advanced-profile-view"),
    ).toHaveTextContent("算法迁移能力强");

    fireEvent.click(screen.getByRole("button", { name: "重新生成画像" }));
    await waitFor(() => {
      expect(serviceMocks.profileGenerate).toHaveBeenCalledWith({
        profile_type: "individual",
        target_id: "2001",
        config_id: 42,
        agent_id: 9,
      });
    });
  });
});
