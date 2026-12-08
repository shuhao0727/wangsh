import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { XbkAnalyticsView } from "./XbkAnalyticsView";
import { xbkDataApi } from "@services";

vi.mock("./XbkAnalyticsCharts", () => ({
  default: ({ mode }: { mode: string }) => (
    <div data-testid={`xbk-chart-${mode}`} />
  ),
}));

vi.mock("@services", () => ({
  xbkDataApi: {
    getCourseStats: vi.fn(),
    getClassStats: vi.fn(),
    getCapacityMatrix: vi.fn(),
  },
}));

function renderAnalytics() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={client}>
      <XbkAnalyticsView filters={{ year: "2026-2027", term: "上学期" }} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(xbkDataApi.getCourseStats).mockResolvedValue({
    items: [
      {
        course_code: "101",
        course_name: "趣味编程",
        grade: "高一",
        count: 5,
        allowed_total: 4,
        remaining: -1,
        fill_rate: 125,
      },
    ],
  });
  vi.mocked(xbkDataApi.getClassStats).mockResolvedValue({
    items: [
      {
        grade: "高一",
        class_name: "1班",
        count: 40,
        selected_count: 38,
        unselected_count: 1,
        suspended_count: 1,
        completion_rate: 97.4,
      },
    ],
  });
  vi.mocked(xbkDataApi.getCapacityMatrix).mockResolvedValue({
    classes: [{ grade: "高一", class_name: "1班", active_count: 39 }],
    courses: [{ course_code: "101", course_name: "趣味编程", grade: "高一", quota: 2 }],
    cells: [
      {
        grade: "高一",
        class_name: "1班",
        course_code: "101",
        used: 3,
        quota: 2,
        remaining: -1,
        status: "overbooked",
      },
    ],
  });
});

afterEach(cleanup);

describe("XbkAnalyticsView", () => {
  it("switches across courses, classes, and capacity matrix sub-views", async () => {
    renderAnalytics();
    expect(await screen.findByText("趣味编程")).toBeInTheDocument();
    expect(screen.getByText("125%")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "班级选课进度" }));
    expect(await screen.findByText("高一1班")).toBeInTheDocument();
    expect(screen.getByText("97.4%")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "班级 × 课程容量矩阵" }));
    expect(await screen.findByLabelText("容量矩阵状态图例")).toHaveTextContent("超额");
    expect(screen.getByText("3/2")).toBeInTheDocument();
  });

  it("highlights per-class overbooked badge even when total count <= allowed_total", async () => {
    vi.mocked(xbkDataApi.getCourseStats).mockResolvedValueOnce({
      items: [
        {
          course_code: "102",
          course_name: "机器人",
          grade: "高一",
          count: 3,
          allowed_total: 6,
          remaining: 3,
          fill_rate: 50,
          overbooked_class_count: 1,
        },
      ],
    });
    renderAnalytics();
    expect(await screen.findByText("机器人")).toBeInTheDocument();
    expect(screen.getByText("超额 1 班")).toBeInTheDocument();
  });

  it("renders error alert with retry when stats request fails", async () => {
    vi.mocked(xbkDataApi.getCourseStats).mockRejectedValueOnce(new Error("down"));
    renderAnalytics();
    expect(await screen.findByRole("alert")).toHaveTextContent("分析数据加载失败");
    fireEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByText("趣味编程")).toBeInTheDocument();
  });
});
