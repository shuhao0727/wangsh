import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { XbkAnalyticsView } from "@/pages/Xbk/components/XbkAnalyticsView";
import { xbkDataApi } from "@/services";

vi.mock("@/pages/Xbk/components/XbkAnalyticsCharts", () => ({
  default: () => <div data-testid="mock-xbk-chart" />,
}));

vi.mock("@/services", () => ({
  xbkDataApi: {
    getCourseStats: vi.fn(),
    getClassStats: vi.fn(),
    getCapacityMatrix: vi.fn(),
  },
}));

describe("XBK presentation contracts", () => {
  beforeEach(() => {
    vi.mocked(xbkDataApi.getCourseStats).mockResolvedValue({
      items: [
        {
          course_code: "C01",
          course_name: "超额课程",
          count: 12,
          allowed_total: 10,
          remaining: -2,
          fill_rate: 120,
        },
      ],
    } as never);
    vi.mocked(xbkDataApi.getClassStats).mockResolvedValue({ items: [] } as never);
    vi.mocked(xbkDataApi.getCapacityMatrix).mockResolvedValue({
      classes: [],
      courses: [],
      cells: [],
    } as never);
  });

  it("marks courses over their limit as danger", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    render(
      <QueryClientProvider client={client}>
        <XbkAnalyticsView filters={{ year: "2026-2027", term: "上学期" }} />
      </QueryClientProvider>,
    );

    const badge = await screen.findByText("-2");
    expect(badge).toHaveClass("bg-error-soft");
  });

  it("labels export as all filtered results rather than the current page", () => {
    const workbenchSrc = readFileSync(
      resolve(process.cwd(), "src/pages/Xbk/components/XbkWorkbench.tsx"),
      "utf8",
    );
    const toolbarSrc = readFileSync(
      resolve(process.cwd(), "src/pages/Xbk/components/XbkHeaderAndToolbar.tsx"),
      "utf8",
    );

    expect(workbenchSrc).toContain("handleExportCurrentTable");
    expect(workbenchSrc).toContain("已导出当前筛选的全部结果");
    expect(toolbarSrc).toContain("导出当前筛选结果");
  });
});
