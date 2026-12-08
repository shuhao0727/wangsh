import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import axios from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import XbkPage from "./index";
import { getCurrentAcademicYear, getCurrentTerm } from "./academicYear";
import { xbkDataApi, xbkPublicConfigApi } from "@services";
import { showMessage } from "@/lib/toast";

const { authBoundary } = vi.hoisted(() => ({
  authBoundary: {
    isAdmin: false,
    isAuthenticated: false,
    roleCode: undefined as string | undefined,
  },
}));

vi.mock("./components/XbkAnalyticsCharts", () => ({
  default: ({ mode }: { mode: string }) => <div data-testid={`chart-${mode}`} />,
}));

vi.mock("@services", () => ({
  xbkPublicConfigApi: {
    get: vi.fn(async () => ({ enabled: true, public_mode: "full_roster" })),
  },
  xbkDataApi: {
    getMeta: vi.fn(),
    getSummary: vi.fn(),
    listCourseResults: vi.fn(),
    listStudents: vi.fn(),
    listCourses: vi.fn(),
    listSelections: vi.fn(),
    getStudentsWithEmptySelection: vi.fn(),
    getStudentsWithoutSelection: vi.fn(),
    getCourseStats: vi.fn(),
    getClassStats: vi.fn(),
    getCapacityMatrix: vi.fn(),
    exportCurrentTable: vi.fn(),
  },
}));

vi.mock("@hooks/useAuth", () => ({
  default: () => ({
    isAdmin: () => authBoundary.isAdmin,
    isAuthenticated: authBoundary.isAuthenticated || Boolean(authBoundary.roleCode) || authBoundary.isAdmin,
    user: authBoundary.roleCode ? { role_code: authBoundary.roleCode } : undefined,
  }),
}));

vi.mock("@/lib/toast", () => ({
  showMessage: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

vi.mock("./components/XbkImportModal", () => ({
  XbkImportModal: ({
    open,
    onSuccess,
  }: {
    open: boolean;
    onSuccess: (applied: { year?: string; term?: string }) => void;
  }) =>
    open ? (
      <div role="dialog" aria-label="单项导入">
        <button
          type="button"
          onClick={() =>
            void onSuccess({ year: "2099-2100", term: "暑期课程" })
          }
        >
          完成单项导入
        </button>
      </div>
    ) : null,
}));

vi.mock("./components/XbkCourseSelectionWorkbookModal", () => ({
  XbkCourseSelectionWorkbookModal: ({
    open,
    onSuccess,
  }: {
    open: boolean;
    onSuccess: () => void | Promise<void>;
  }) =>
    open ? (
      <div role="dialog" aria-label="学生选课表导入">
        <button type="button" onClick={() => void onSuccess()}>
          完成学生选课表导入
        </button>
      </div>
    ) : null,
}));

vi.mock("./components/XbkExportModal", () => ({ XbkExportModal: () => null }));
vi.mock("./components/XbkDeleteModal", () => ({ XbkDeleteModal: () => null }));
vi.mock("./components/XbkEditModal", () => ({ XbkEditModal: () => null }));
vi.mock("./components/XbkBatchOpsModal", () => ({ XbkBatchOpsModal: () => null }));

const defaultTerm = getCurrentTerm();
const zeroSummary = {
  students: 0,
  courses: 0,
  selections: 0,
  no_selection_students: 0,
  unselected_count: 0,
  suspended_count: 0,
};
const serverError = {
  response: { status: 500, data: { detail: "Internal Server Error" } },
};

const makeClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });

const renderPage = (initialEntry = "/xbk") => {
  const client = makeClient();
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <XbkPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

const kpiValues = () =>
  Array.from(
    document.querySelectorAll(".xbk-kpis .value"),
    (el) => el.textContent,
  );

const selectFilterOption = async (
  user: ReturnType<typeof userEvent.setup>,
  name: string,
  option: string,
) => {
  await user.click(screen.getByRole("combobox", { name }));
  await user.click(await screen.findByRole("option", { name: option }));
};

const metaQueries = (start = 0) =>
  vi.mocked(xbkDataApi.getMeta).mock.calls.slice(start).map(([params]) => {
    const uri = axios.getUri({ url: "/xbk/data/meta", params });
    return Object.fromEntries(new URL(uri, "http://xbk.test").searchParams);
  });

const failAll = () => {
  vi.mocked(xbkDataApi.getMeta).mockRejectedValue(serverError);
  vi.mocked(xbkDataApi.getSummary).mockRejectedValue(serverError);
  vi.mocked(xbkDataApi.listCourseResults).mockRejectedValue(serverError);
};

const succeedAll = () => {
  vi.mocked(xbkDataApi.getMeta).mockResolvedValue({
    years: ["2026-2027"],
    terms: [defaultTerm],
    classes: [],
  });
  vi.mocked(xbkDataApi.getSummary).mockResolvedValue(zeroSummary);
  vi.mocked(xbkDataApi.listCourseResults).mockResolvedValue({
    total: 0,
    items: [],
  });
  vi.mocked(xbkDataApi.listCourses).mockResolvedValue({
    total: 0,
    items: [],
  });
  vi.mocked(xbkDataApi.listStudents).mockResolvedValue({
    total: 0,
    items: [],
  });
  vi.mocked(xbkDataApi.getStudentsWithEmptySelection).mockResolvedValue({
    total: 0,
    items: [],
  });
  vi.mocked(xbkDataApi.getStudentsWithoutSelection).mockResolvedValue({
    total: 0,
    items: [],
  });
  vi.mocked(xbkDataApi.getCourseStats).mockResolvedValue({ items: [] });
  vi.mocked(xbkDataApi.getClassStats).mockResolvedValue({ items: [] });
  vi.mocked(xbkDataApi.getCapacityMatrix).mockResolvedValue({
    classes: [],
    courses: [],
    cells: [],
  });
};

beforeEach(() => {
  authBoundary.isAdmin = false;
  authBoundary.isAuthenticated = false;
  authBoundary.roleCode = undefined;
  vi.clearAllMocks();
  vi.mocked(xbkPublicConfigApi.get).mockResolvedValue({
    enabled: true,
    public_mode: "full_roster",
  });
  succeedAll();
});

afterEach(cleanup);

describe("XBK page load failures", () => {
  it("keeps the selected class when all-scope metadata fails and requests it again on retry", async () => {
    const user = userEvent.setup();
    const metadata = {
      years: ["2026-2027"],
      terms: [defaultTerm],
      classes: ["1班"],
    };
    vi.mocked(xbkDataApi.getMeta).mockResolvedValue(metadata);
    renderPage();
    await screen.findByText("暂无数据");
    await selectFilterOption(user, "学期", "全部学期");
    await user.clear(screen.getByRole("textbox", { name: "学年" }));
    await user.tab();
    await selectFilterOption(user, "班级", "1班");
    await waitFor(() =>
      expect(xbkDataApi.listCourseResults).toHaveBeenLastCalledWith(
        expect.objectContaining({ class_name: "1班" }),
      ),
    );
    const originalParams = vi
      .mocked(xbkDataApi.listCourseResults)
      .mock.calls.at(-1)![0];
    const originalSummaryParams = vi
      .mocked(xbkDataApi.getSummary)
      .mock.calls.at(-1)![0];
    const listCallCount = vi.mocked(xbkDataApi.listCourseResults).mock.calls
      .length;
    const summaryCallCount = vi.mocked(xbkDataApi.getSummary).mock.calls.length;
    const metaCallCount = vi.mocked(xbkDataApi.getMeta).mock.calls.length;
    failAll();
    await user.click(screen.getByRole("button", { name: /^刷新$/ }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("筛选选项加载失败"),
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "重试加载" })).toBeEnabled(),
    );
    expect(screen.getByRole("combobox", { name: "班级" })).toHaveTextContent(
      "1班",
    );
    await user.click(screen.getByRole("button", { name: "重试加载" }));
    await waitFor(() =>
      expect(xbkDataApi.listCourseResults).toHaveBeenCalledTimes(
        listCallCount + 2,
      ),
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "重试加载" })).toBeEnabled(),
    );
    expect(screen.getByRole("combobox", { name: "班级" })).toHaveTextContent(
      "1班",
    );
    expect(
      vi
        .mocked(xbkDataApi.listCourseResults)
        .mock.calls.slice(listCallCount)
        .map(([params]) => params),
    ).toEqual([originalParams, originalParams]);
    expect(
      vi
        .mocked(xbkDataApi.getSummary)
        .mock.calls.slice(summaryCallCount)
        .map(([params]) => params),
    ).toEqual([originalSummaryParams, originalSummaryParams]);
    expect(showMessage.success).not.toHaveBeenCalled();

    succeedAll();
    vi.mocked(xbkDataApi.getMeta).mockResolvedValue(metadata);
    await user.click(screen.getByRole("button", { name: "重试加载" }));
    await waitFor(() =>
      expect(showMessage.success).toHaveBeenCalledWith("已刷新"),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(xbkDataApi.listCourseResults).toHaveBeenLastCalledWith(originalParams);
    expect(metaQueries(metaCallCount)).toEqual(Array(3).fill({ scope: "filter" }));
  });

  it("offers classes from the loaded roster when the first metadata request fails", async () => {
    const user = userEvent.setup();
    vi.mocked(xbkDataApi.getMeta).mockRejectedValue(serverError);
    vi.mocked(xbkDataApi.listStudents).mockResolvedValue({
      total: 1,
      items: [
        {
          id: 1,
          year: getCurrentAcademicYear(),
          term: defaultTerm,
          class_name: "7班",
          student_no: "001",
          name: "名册学生",
        },
      ],
    });
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("筛选选项加载失败");
    await user.click(screen.getByRole("tab", { name: "学生名册" }));
    await screen.findByText("名册学生");
    await selectFilterOption(user, "班级", "7班");
    await waitFor(() =>
      expect(xbkDataApi.listStudents).toHaveBeenLastCalledWith(
        expect.objectContaining({ class_name: "7班" }),
      ),
    );
    expect(screen.getByRole("combobox", { name: "班级" })).toHaveTextContent("7班");
    expect(metaQueries()).toEqual([
      { scope: "filter", year: getCurrentAcademicYear(), term: defaultTerm },
    ]);
  });

  it("still clears an invalid selected class when successful metadata no longer includes it", async () => {
    const user = userEvent.setup();
    vi.mocked(xbkDataApi.getMeta).mockResolvedValue({
      years: ["2026-2027"],
      terms: [defaultTerm],
      classes: ["1班"],
    });
    renderPage();
    await screen.findByText("暂无数据");
    await user.click(screen.getByRole("combobox", { name: "班级" }));
    await user.click(await screen.findByRole("option", { name: /^1班$/ }));
    await waitFor(() =>
      expect(xbkDataApi.listCourseResults).toHaveBeenLastCalledWith(
        expect.objectContaining({ class_name: "1班" }),
      ),
    );
    vi.mocked(xbkDataApi.getMeta).mockResolvedValue({
      years: ["2026-2027"],
      terms: [defaultTerm],
      classes: [],
    });
    await user.click(screen.getByRole("button", { name: /^刷新$/ }));
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "班级" })).toHaveTextContent(
        "全部班级",
      ),
    );
    await waitFor(() =>
      expect(xbkDataApi.listCourseResults).toHaveBeenLastCalledWith(
        expect.objectContaining({ class_name: undefined }),
      ),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("three 500s persist without zero KPIs or empty results; retry keeps parameters and never reports success", async () => {
    failAll();
    renderPage();
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("选课总表加载失败"),
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "筛选选项加载失败；统计数据加载失败",
    );
    expect(kpiValues().slice(0, 5).map((v) => v?.replace(/\(.*\)/, ""))).toEqual(
      Array(5).fill("—"),
    );
    expect(screen.queryByText("暂无数据")).not.toBeInTheDocument();
    expect(
      document.querySelector(".xbk-table-pagination"),
    ).not.toBeInTheDocument();
    const originalParams = vi.mocked(xbkDataApi.listCourseResults).mock
      .calls[0][0];
    expect(originalParams).toMatchObject({
      year: expect.stringMatching(/^\d{4}-\d{4}$/),
      term: defaultTerm,
      page: 1,
      size: 50,
    });
    fireEvent.click(screen.getByRole("button", { name: "重试加载" }));
    await waitFor(() =>
      expect(xbkDataApi.listCourseResults).toHaveBeenCalledTimes(2),
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "加载失败不代表没有数据",
    );
    expect(showMessage.success).not.toHaveBeenCalled();
  });

  it("successful retry clears errors and permits true zero/empty data and pagination", async () => {
    failAll();
    renderPage();
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("选课总表加载失败"),
    );
    succeedAll();
    fireEvent.click(screen.getByRole("button", { name: "重试加载" }));
    await screen.findByText("暂无数据");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(kpiValues().slice(0, 5)).toEqual(Array(5).fill("0"));
    expect(document.querySelector(".xbk-table-pagination")).toBeInTheDocument();
    expect(showMessage.success).toHaveBeenCalledWith("已刷新");
  });

  it("an independent summary failure does not hide a successfully empty table", async () => {
    vi.mocked(xbkDataApi.getSummary).mockRejectedValue(serverError);
    renderPage();
    await screen.findByText("暂无数据");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "统计数据加载失败",
    );
    expect(screen.getByRole("alert")).not.toHaveTextContent("选课总表加载失败");
    expect(kpiValues().slice(0, 5)).toEqual(Array(5).fill("—"));
  });

  it("a later list failure hides old rows but preserves successful summary counts", async () => {
    vi.mocked(xbkDataApi.getSummary).mockResolvedValue({
      ...zeroSummary,
      students: 12,
      courses: 3,
    });
    vi.mocked(xbkDataApi.listCourseResults).mockResolvedValue({
      total: 1,
      items: [
        {
          id: 1,
          year: "2026-2027",
          term: defaultTerm,
          student_no: "00001",
          student_name: "回归学生",
          course_code: "C01",
          course_name: "回归课程",
        },
      ],
    });
    renderPage();
    await screen.findByText("回归学生");
    vi.mocked(xbkDataApi.listCourseResults).mockRejectedValue(serverError);
    fireEvent.click(screen.getByRole("button", { name: /^刷新$/ }));
    await screen.findByText("列表加载失败，暂不显示数据。");
    expect(screen.queryByText("回归学生")).not.toBeInTheDocument();
    expect(kpiValues().slice(0, 2)).toEqual(["12", "3"]);
    expect(showMessage.success).not.toHaveBeenCalled();
  });
});

describe("XBK filtered table export", () => {
  it("explicitly exports all filtered results via export menu, independent of visible page", async () => {
    authBoundary.isAdmin = true;
    const user = userEvent.setup();
    const rows = Array.from({ length: 52 }, (_, index) => ({
      id: index + 1,
      year: "2026-2027",
      term: defaultTerm,
      student_no: `AUDIT-${String(index + 1).padStart(3, "0")}`,
      student_name: `验收学生${index + 1}`,
      course_code: "C01",
      course_name: "验收课程",
    }));
    vi.mocked(xbkDataApi.listCourseResults).mockImplementation(
      async ({ page = 1, size = 50 }) => ({
        total: rows.length,
        items: rows.slice((page - 1) * size, page * size),
      }),
    );
    vi.mocked(xbkDataApi.exportCurrentTable).mockResolvedValue(
      new Blob(["workbook"]),
    );
    const createUrl = vi.fn(() => "blob:xbk-filtered-export");
    const revokeUrl = vi.fn();
    vi.stubGlobal(
      "URL",
      Object.assign(class extends URL {}, {
        createObjectURL: createUrl,
        revokeObjectURL: revokeUrl,
      }),
    );
    const anchorClick = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    try {
      renderPage();
      await screen.findByText("验收学生1");

      await user.click(screen.getByRole("button", { name: "导出报表菜单" }));
      await user.click(
        await screen.findByRole("menuitem", { name: "导出当前筛选结果" }),
      );
      await waitFor(() =>
        expect(xbkDataApi.exportCurrentTable).toHaveBeenCalledTimes(1),
      );

      await user.click(screen.getByRole("button", { name: /^下一页$/ }));
      await screen.findByText("验收学生52");

      await user.click(screen.getByRole("button", { name: "导出报表菜单" }));
      await user.click(
        await screen.findByRole("menuitem", { name: "导出当前筛选结果" }),
      );
      await waitFor(() =>
        expect(xbkDataApi.exportCurrentTable).toHaveBeenCalledTimes(2),
      );

      const params = vi
        .mocked(xbkDataApi.exportCurrentTable)
        .mock.calls.map(([value]) => value);
      expect(params[0]).toEqual(params[1]);
      expect(params[0]).toMatchObject({
        scope: "course_results",
        format: "xlsx",
      });
      expect(params[0]).not.toHaveProperty("page");
      expect(params[0]).not.toHaveProperty("size");
      expect(showMessage.success).toHaveBeenLastCalledWith(
        "已导出当前筛选的全部结果",
      );
    } finally {
      anchorClick.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});

describe("XBK dynamic term filters and URL params", () => {
  it("normalizes typed year on blur and keeps illegal drafts local", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("暂无数据");
    const yearInput = screen.getByRole("textbox", { name: "学年" });

    await user.clear(yearInput);
    await user.type(yearInput, "2030");
    expect(yearInput).toHaveValue("2030");
    await user.tab();
    expect(yearInput).toHaveValue("2030-2031");
    await waitFor(() =>
      expect(xbkDataApi.listCourseResults).toHaveBeenLastCalledWith(
        expect.objectContaining({ year: "2030-2031" }),
      ),
    );

    const listCallsBefore = vi.mocked(xbkDataApi.listCourseResults).mock.calls.length;
    await user.clear(yearInput);
    await user.type(yearInput, "2027-2029");
    expect(await screen.findByText("格式：YYYY-YYYY")).toBeInTheDocument();
    expect(vi.mocked(xbkDataApi.listCourseResults).mock.calls.length).toBe(
      listCallsBefore,
    );
  });

  it("maps legacy ?tab=selections query param cleanly onto course_results", async () => {
    renderPage("/xbk?tab=selections&grade=%E9%AB%98%E4%B8%80");
    await screen.findByText("暂无数据");
    expect(
      screen.getByRole("tab", { name: "选课总表" }),
    ).toHaveAttribute("aria-selected", "true");
    await waitFor(() =>
      expect(xbkDataApi.listCourseResults).toHaveBeenLastCalledWith(
        expect.objectContaining({ grade: "高一" }),
      ),
    );
  });
});

describe("XBK import menu, permissions, and paging", () => {
  it("exposes grouped import entries for admins and writes actual period back", async () => {
    authBoundary.isAdmin = true;
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("暂无数据");

    await user.click(screen.getByRole("button", { name: "导入数据菜单" }));
    for (const label of [
      "导入学生选课表",
      "导入学生名单",
      "导入课程目录",
      "导入选课记录",
    ]) {
      expect(
        await screen.findByRole("menuitem", { name: label }),
      ).toBeInTheDocument();
    }
    await user.click(screen.getByRole("menuitem", { name: "导入学生选课表" }));
    expect(
      screen.getByRole("dialog", { name: "学生选课表导入" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "完成学生选课表导入" }));
    await user.click(screen.getByRole("button", { name: "导入数据菜单" }));
    await user.click(await screen.findByRole("menuitem", { name: "导入学生名单" }));
    await user.click(screen.getByRole("button", { name: "完成单项导入" }));

    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "学年" })).toHaveValue(
        "2099-2100",
      ),
    );
    expect(screen.getByRole("combobox", { name: "学期" })).toHaveTextContent(
      "暑期课程",
    );
  });

  it("hides admin menus from non-admins and supports search across unselected tab", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("暂无数据");

    expect(
      screen.queryByRole("button", { name: "导入数据菜单" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "导出报表菜单" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "教务工具菜单" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: "统计与容量矩阵" }),
    ).toBeInTheDocument();

    const search = screen.getByRole("textbox", { name: "搜索" });
    await user.type(search, "张三");
    await user.click(screen.getByRole("tab", { name: "未选名单" }));
    await waitFor(() =>
      expect(xbkDataApi.getStudentsWithEmptySelection).toHaveBeenLastCalledWith(
        expect.objectContaining({ search_text: "张三" }),
      ),
    );
  });

  it("clamps the page back to the last page when the total shrinks", async () => {
    const user = userEvent.setup();
    const rows = Array.from({ length: 52 }, (_, index) => ({
      id: index + 1,
      year: "2026-2027",
      term: defaultTerm,
      student_no: `P-${index + 1}`,
      student_name: `分页学生${index + 1}`,
      course_code: "C01",
    }));
    vi.mocked(xbkDataApi.listCourseResults).mockImplementation(
      async ({ page = 1, size = 50 }) => ({
        total: rows.length,
        items: rows.slice((page - 1) * size, page * size),
      }),
    );
    renderPage();
    await screen.findByText("分页学生1");
    await user.click(screen.getByRole("button", { name: /^下一页$/ }));
    await screen.findByText("分页学生52");
    expect(screen.getByText(/2\s*\/\s*2/)).toBeInTheDocument();

    vi.mocked(xbkDataApi.listCourseResults).mockResolvedValue({
      total: 3,
      items: rows.slice(0, 3),
    });
    await user.click(screen.getByRole("button", { name: /^刷新$/ }));
    await waitFor(() => expect(screen.getByText(/1\s*\/\s*1/)).toBeInTheDocument());
    expect(screen.getByText("分页学生1")).toBeInTheDocument();
  });
});

function XbkDestination() {
  return <p data-testid="xbk-destination">{useLocation().pathname}</p>;
}

const renderPageWithDestinations = () => {
  const client = makeClient();
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/xbk"]}>
        <Routes>
          <Route path="/xbk" element={<XbkPage />} />
          <Route path="*" element={<XbkDestination />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe("XBK tiered public gate, teacher access, and error recovery", () => {
  it("shows closed state to non-staff and returns to /personal-programs", async () => {
    vi.mocked(xbkPublicConfigApi.get).mockResolvedValueOnce({ enabled: false });
    const user = userEvent.setup();
    renderPageWithDestinations();

    expect(
      await screen.findByRole("heading", { level: 2, name: "暂未开放" }),
    ).toBeInTheDocument();
    expect(xbkDataApi.getMeta).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "返回个人程序" }));
    expect(screen.getByTestId("xbk-destination")).toHaveTextContent(
      "/personal-programs",
    );
  });

  it("renders self-lookup view for anonymous visitors under self_lookup mode without querying roster endpoints", async () => {
    vi.mocked(xbkPublicConfigApi.get).mockResolvedValueOnce({
      enabled: true,
      public_mode: "self_lookup",
    });
    renderPageWithDestinations();

    expect(
      await screen.findByRole("heading", { level: 1, name: /本人选课查询/ }),
    ).toBeInTheDocument();
    expect(xbkDataApi.listCourseResults).not.toHaveBeenCalled();
    expect(xbkDataApi.listStudents).not.toHaveBeenCalled();
  });

  it("allows authenticated teacher to read workbench when disabled without admin write menus", async () => {
    authBoundary.isAuthenticated = true;
    authBoundary.isAdmin = false;
    authBoundary.roleCode = "teacher";
    vi.mocked(xbkPublicConfigApi.get).mockResolvedValueOnce({
      enabled: false,
      public_mode: "self_lookup",
    });
    renderPageWithDestinations();

    await screen.findByText("暂无数据");
    expect(screen.getByRole("status")).toHaveTextContent(
      "当前前台未开放，仅教职工与管理员可只读查阅",
    );
    expect(
      screen.queryByRole("button", { name: "前往程序管理" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "导入数据菜单" }),
    ).not.toBeInTheDocument();
  });

  it("allows super_admin to access /xbk when disabled and jump to /admin/personal-programs", async () => {
    authBoundary.isAuthenticated = true;
    authBoundary.isAdmin = true;
    authBoundary.roleCode = "super_admin";
    vi.mocked(xbkPublicConfigApi.get).mockResolvedValueOnce({
      enabled: false,
      public_mode: "self_lookup",
    });
    const user = userEvent.setup();
    renderPageWithDestinations();

    await screen.findByText("暂无数据");
    expect(screen.getByRole("status")).toHaveTextContent(
      "当前前台未开放，仅管理员可见与维护",
    );

    await user.click(screen.getByRole("button", { name: "前往程序管理" }));
    expect(screen.getByTestId("xbk-destination")).toHaveTextContent(
      "/admin/personal-programs",
    );
  });

  it("renders config error alert with retry and recovers when config succeeds", async () => {
    vi.mocked(xbkPublicConfigApi.get)
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce({ enabled: true, public_mode: "full_roster" });
    const user = userEvent.setup();
    renderPageWithDestinations();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("配置加载失败");

    await user.click(screen.getByRole("button", { name: "重试" }));

    await screen.findByText("暂无数据");
    expect(xbkPublicConfigApi.get).toHaveBeenCalledTimes(2);
  });

  it("supports KPI quick jumps, hides class filter on courses tab, and passes status on student export", async () => {
    authBoundary.isAuthenticated = true;
    authBoundary.isAdmin = true;
    authBoundary.roleCode = "admin";
    vi.mocked(xbkDataApi.getSummary).mockResolvedValue({
      students: 10,
      courses: 3,
      selections: 7,
      no_selection_students: 2,
      unselected_count: 2,
      suspended_count: 1,
      overbooked_bucket_count: 1,
    });
    vi.mocked(xbkDataApi.exportCurrentTable).mockResolvedValue(new Blob(["xlsx"]));
    const createUrl = vi.fn(() => "blob:xbk-kpi-test");
    const revokeUrl = vi.fn();
    vi.stubGlobal(
      "URL",
      Object.assign(class extends URL {}, {
        createObjectURL: createUrl,
        revokeObjectURL: revokeUrl,
      }),
    );
    const anchorClick = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    const user = userEvent.setup();
    try {
      renderPage();
      await screen.findByText("暂无数据");

      await user.click(screen.getByRole("button", { name: /未选/ }));
      expect(screen.getByRole("tab", { name: "未选名单" })).toHaveAttribute(
        "aria-selected",
        "true",
      );

      await user.click(screen.getByRole("button", { name: /课程/ }));
      expect(screen.getByRole("tab", { name: "课程目录" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      expect(screen.queryByRole("combobox", { name: "班级" })).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: /学生/ }));
      await selectFilterOption(user, "学生状态", "休学");
      await user.click(screen.getByRole("button", { name: "导出报表菜单" }));
      await user.click(
        await screen.findByRole("menuitem", { name: "导出当前筛选结果" }),
      );
      await waitFor(() =>
        expect(xbkDataApi.exportCurrentTable).toHaveBeenCalledWith(
          expect.objectContaining({ scope: "students", status: "suspended" }),
        ),
      );

      await user.click(screen.getByRole("button", { name: /超额/ }));
      expect(
        await screen.findByRole("tab", { name: "班级 × 课程容量矩阵" }),
      ).toHaveAttribute("aria-selected", "true");
    } finally {
      anchorClick.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("does not leak previous tab rows via placeholderData while switching to unselected tab", async () => {
    authBoundary.isAuthenticated = true;
    authBoundary.isAdmin = true;
    authBoundary.roleCode = "admin";
    vi.mocked(xbkDataApi.listCourseResults).mockResolvedValue({
      total: 1,
      items: [
        {
          id: 101,
          year: "2026-2027",
          term: defaultTerm,
          grade: "高一",
          class_name: "1班",
          student_no: "20260107",
          student_name: "林待选",
          course_code: "101",
          course_name: "Python创意编程",
        },
      ],
    });
    let resolveUnselected: (value: {
      total: number;
      items: Array<{
        id: number;
        year: string;
        term: string;
        grade: string;
        class_name: string;
        student_no: string;
        name: string;
        status: "active";
      }>;
    }) => void = () => {};
    vi.mocked(xbkDataApi.getStudentsWithEmptySelection).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveUnselected = resolve;
        }),
    );

    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByText("林待选")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "未选名单" }));

    await waitFor(() =>
      expect(xbkDataApi.getStudentsWithEmptySelection).toHaveBeenCalledTimes(1),
    );
    expect(screen.queryByText("林待选")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "补录选课" }),
    ).not.toBeInTheDocument();

    act(() => {
      resolveUnselected({
        total: 1,
        items: [
          {
            id: 7,
            year: "2026-2027",
            term: defaultTerm,
            grade: "高一",
            class_name: "1班",
            student_no: "20260107",
            name: "林待选",
            status: "active",
          },
        ],
      });
    });

    expect(
      await screen.findByRole("button", { name: "补录选课" }),
    ).toBeInTheDocument();
  });
});
