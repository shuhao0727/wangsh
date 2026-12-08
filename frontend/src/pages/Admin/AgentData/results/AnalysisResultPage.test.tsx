import { Profiler } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@services/api";
import TaskAnalysisResultPage from "../TaskAnalysisResultPage";
import HotAnalysisResultPage from "./HotAnalysisResultPage";

const hot = "/ai-agents/analysis/hot-questions";

function response(data: unknown, status = 200): AxiosResponse {
  return { data, status, statusText: "", headers: {}, config: { headers: new AxiosHeaders() } };
}

function record(id: number, title: string) {
  return response({
    id,
    title,
    agent_id: null,
    class_name: null,
    start_at: null,
    end_at: null,
    result: {},
    created_at: "2026-11-18T10:00:00Z",
    task_sheet: "",
  });
}

function httpError(status: number, detail: string) {
  return new AxiosError(`HTTP ${status}`, undefined, undefined, undefined, response({ detail }, status));
}

function openReport(url: string, onCommit?: () => void) {
  const router = createMemoryRouter(
    [
      { path: "/task-analysis/:analysisId", element: <TaskAnalysisResultPage /> },
      { path: "/task-analysis/hot/:analysisId", element: <HotAnalysisResultPage /> },
    ],
    { initialEntries: [url] },
  );
  render(
    <Profiler id="report" onRender={() => onCommit?.()}>
      <RouterProvider router={router} />
    </Profiler>,
  );
  return router;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("analysis result routes", () => {
  it.each([
    ["/task-analysis/13", 404, "记录不存在"],
    ["/task-analysis/hot/13", 503, "服务暂不可用"],
  ] as const)("renders error shell for %s after HTTP %i without leaking other reports", async (target, status, message) => {
    const get = vi.spyOn(api.client, "get").mockImplementation((path) => {
      if (path === `${hot}/13`) return Promise.reject(httpError(status, message));
      return Promise.resolve(record(13, "其他报告"));
    });
    openReport(target);
    expect(await screen.findByText(new RegExp(message))).toBeVisible();
    expect(screen.queryByRole("heading", { name: "其他报告" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "导出" })).not.toBeInTheDocument();
    expect(get.mock.calls.map(([path]) => path)).toEqual([`${hot}/13`]);
  });

  it("removes the previous report and its open export menu on the first commit after navigation", async () => {
    let rejectTarget!: (error: AxiosError) => void;
    vi.spyOn(api.client, "get")
      .mockResolvedValueOnce(record(12, "上一条报告"))
      .mockReturnValueOnce(new Promise<AxiosResponse>((_, reject) => {
        rejectTarget = reject;
      }));
    const commitsAfterSwitch: Array<string | null> = [];
    let switched = false;
    const router = openReport("/task-analysis/12", () => {
      if (switched) commitsAfterSwitch.push(document.querySelector("h1")?.textContent ?? null);
    });
    await screen.findByRole("heading", { name: "上一条报告" });
    fireEvent.click(screen.getByRole("button", { name: "导出" }));
    expect(screen.getByRole("button", { name: /Markdown/ })).toBeVisible();

    switched = true;
    await act(async () => {
      await router.navigate("/task-analysis/13");
    });
    expect(screen.queryByRole("button", { name: /导出|Markdown/ })).not.toBeInTheDocument();
    await act(async () => {
      rejectTarget(httpError(404, "记录不存在"));
    });
    expect(commitsAfterSwitch).not.toContain("上一条报告");
    expect(screen.getByText("记录不存在")).toBeVisible();
    expect(screen.queryByRole("button", { name: /导出|Markdown/ })).not.toBeInTheDocument();
  });

  it("exports the hot report in Markdown and HTML with current title", async () => {
    const get = vi.spyOn(api.client, "get")
      .mockResolvedValueOnce(record(12, "热点甲"))
      .mockResolvedValueOnce(record(13, "热点乙"));
    const createObjectURL = vi.fn<(_blob: Blob) => string>(() => "blob:analysis-report");
    vi.stubGlobal("URL", class extends URL {
      static createObjectURL = createObjectURL;
      static revokeObjectURL = vi.fn();
    });
    const filenames: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      filenames.push(this.download);
    });

    const router = openReport("/task-analysis/hot/12");
    expect(await screen.findByRole("heading", { name: "热点甲" })).toBeVisible();
    await act(async () => {
      await router.navigate("/task-analysis/hot/13");
    });
    expect(await screen.findByRole("heading", { name: "热点乙" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "导出" }));
    fireEvent.click(screen.getByRole("button", { name: /HTML 报告/ }));
    expect(filenames).toEqual([expect.stringMatching(/^热点分析_热点乙_\d{8}\.html$/)]);
    const content = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(createObjectURL.mock.calls[0][0]);
    });
    expect(content).toContain("热点乙");
    expect(content).not.toContain("热点甲");
    expect(get.mock.calls.map(([path]) => path)).toEqual([`${hot}/12`, `${hot}/13`]);
  });

  it.each([
    "/task-analysis/invalid",
    "/task-analysis/0",
  ])("renders invalid id state shell without requesting API for %s", async (url) => {
    const get = vi.spyOn(api.client, "get").mockResolvedValue(record(1, "不应加载"));
    openReport(url);
    expect(await screen.findByText("记录不存在")).toBeVisible();
    expect(get).not.toHaveBeenCalled();
  });
});
