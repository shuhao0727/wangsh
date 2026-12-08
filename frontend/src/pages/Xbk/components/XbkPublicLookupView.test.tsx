import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { XbkPublicLookupView } from "./XbkPublicLookupView";
import { xbkDataApi } from "@services";

const auth = vi.hoisted(() => ({
  isAuthenticated: false,
  user: undefined as { role_code: string } | undefined,
}));

vi.mock("@hooks/useAuth", () => ({ default: () => auth }));
vi.mock("@services", () => ({
  xbkDataApi: {
    getMeta: vi.fn(),
    listCourses: vi.fn(),
    getCourseStats: vi.fn(),
    publicLookup: vi.fn(),
    getMySelection: vi.fn(),
  },
}));

function renderLookup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={client}>
      <XbkPublicLookupView />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  auth.isAuthenticated = false;
  auth.user = undefined;
  vi.clearAllMocks();
  vi.mocked(xbkDataApi.getMeta).mockResolvedValue({
    years: ["2026-2027"],
    terms: ["上学期"],
    classes: [],
  });
  vi.mocked(xbkDataApi.listCourses).mockResolvedValue({
    total: 1,
    items: [
      {
        id: 1,
        year: "2026-2027",
        term: "上学期",
        grade: "高一",
        course_code: "101",
        course_name: "人工智能启蒙",
        teacher: "王老师",
        quota: 2,
        location: "信息楼301",
      },
    ],
  });
  vi.mocked(xbkDataApi.getCourseStats).mockResolvedValue({
    items: [{ course_code: "101", course_name: "人工智能启蒙", count: 4 }],
  });
});

afterEach(cleanup);

describe("XbkPublicLookupView", () => {
  it("submits exact lookup and renders non-PII course catalog without roster enumeration", async () => {
    vi.mocked(xbkDataApi.publicLookup).mockResolvedValueOnce({
      year: "2026-2027",
      term: "上学期",
      grade: "高一",
      class_name: "1班",
      student_no: "20260101",
      name: "张同学",
      status: "active",
      selection_status: "已选",
      course_code: "101",
      course_name: "人工智能启蒙",
      teacher: "王老师",
      location: "信息楼301",
    });

    renderLookup();
    expect(await screen.findByText("人工智能启蒙")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("学号"), { target: { value: "20260101" } });
    fireEvent.change(screen.getByLabelText("姓名"), { target: { value: "张同学" } });
    fireEvent.click(screen.getByRole("button", { name: "查询本人选课" }));

    const resultRegion = await screen.findByRole("region", { name: "本人选课结果" });
    expect(resultRegion).toHaveTextContent("张同学");
    expect(resultRegion).toHaveTextContent("101");
    expect(resultRegion).toHaveTextContent("已选");
  });

  it("shows friendly 404 alert and supports authenticated one-click lookup", async () => {
    auth.isAuthenticated = true;
    auth.user = { role_code: "student" };
    vi.mocked(xbkDataApi.publicLookup).mockRejectedValueOnce({
      response: { status: 404, data: { detail: "未查到匹配的选课记录" } },
    });
    vi.mocked(xbkDataApi.getMySelection).mockResolvedValueOnce({
      year: "2026-2027",
      term: "上学期",
      grade: "高一",
      class_name: "2班",
      student_no: "20260201",
      name: "李同学",
      status: "suspended",
      selection_status: "休学",
      course_code: "休学",
      course_name: "休学",
    });

    renderLookup();
    fireEvent.change(screen.getByLabelText("学号"), { target: { value: "bad" } });
    fireEvent.change(screen.getByLabelText("姓名"), { target: { value: "错名" } });
    fireEvent.click(screen.getByRole("button", { name: "查询本人选课" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("未查到匹配的选课记录");

    fireEvent.click(screen.getByRole("button", { name: "一键查我的选课" }));
    await waitFor(() => expect(xbkDataApi.getMySelection).toHaveBeenCalled());
    const resultRegion = await screen.findByRole("region", { name: "本人选课结果" });
    expect(resultRegion).toHaveTextContent("李同学");
    expect(resultRegion).toHaveTextContent("休学");
  });

  it("clears previous lookup result when year changes and shows placeholder before stats arrive", async () => {
    vi.mocked(xbkDataApi.getMeta).mockResolvedValue({
      years: ["2026-2027", "2025-2026"],
      terms: ["上学期", "下学期"],
      classes: [],
    });
    vi.mocked(xbkDataApi.getCourseStats).mockReturnValue(new Promise(() => {}));
    vi.mocked(xbkDataApi.publicLookup).mockResolvedValueOnce({
      year: "2026-2027",
      term: "上学期",
      grade: "高一",
      class_name: "1班",
      student_no: "20260101",
      name: "张同学",
      status: "active",
      selection_status: "已选",
      course_code: "101",
      course_name: "人工智能启蒙",
    });

    renderLookup();
    expect(await screen.findByText("人工智能启蒙")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("学号"), { target: { value: "20260101" } });
    fireEvent.change(screen.getByLabelText("姓名"), { target: { value: "张同学" } });
    fireEvent.click(screen.getByRole("button", { name: "查询本人选课" }));
    expect(await screen.findByRole("region", { name: "本人选课结果" })).toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole("combobox", { name: "查询学期" }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "下学期" }));
    expect(screen.queryByRole("region", { name: "本人选课结果" })).not.toBeInTheDocument();
  });
});
