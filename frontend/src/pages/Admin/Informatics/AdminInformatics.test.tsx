import { showMessage } from "@/lib/toast";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminInformatics from "./index";

const authMock = vi.hoisted(() => ({
  role: "admin",
}));

const notesApiMock = vi.hoisted(() => ({
  list: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  compilePdf: vi.fn(),
  compilePdfAsync: vi.fn(),
  getCompileJob: vi.fn(),
}));

const categoriesApiMock = vi.hoisted(() => ({
  list: vi.fn(),
}));

vi.mock("@hooks/useAuth", () => ({
  default: () => ({
    user: { id: 1, role_code: authMock.role, full_name: "管理员", username: "admin" },
    isAuthenticated: true,
    isLoading: false,
  }),
}));

vi.mock("@hooks/useDebounce", () => ({
  useDebounce: <T,>(val: T) => val,
}));

vi.mock("@services", async (importOriginal) => {
  const mod = await importOriginal<Record<string, unknown>>();
  return {
    ...mod,
    typstNotesApi: notesApiMock,
    typstCategoriesApi: categoriesApiMock,
  };
});

describe("AdminInformatics console", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMock.role = "admin";
    notesApiMock.list.mockResolvedValue([
      {
        id: 11,
        title: "图论导论",
        category_path: "同步分类/图论",
        source_path: "chapters/01-graph/main.typ",
        summary: "导读",
        published: true,
        pdf_ready: true,
        updated_at: "2026-12-08T00:00:00Z",
        compiled_at: "2026-12-08T00:05:00Z",
      },
    ]);
    categoriesApiMock.list.mockResolvedValue([
      { id: 1, path: "手工分类", sort_order: 1, updated_at: "2026-12-08T00:00:00Z" },
    ]);
    notesApiMock.compilePdfAsync.mockRejectedValue({ response: { status: 400 } });
    notesApiMock.compilePdf.mockResolvedValue(new Blob(["%PDF-1.7"]));
  });

  it("omits inline editor creation, shows admin GitHub sync button, and supports recompilation", async () => {
    render(
      <MemoryRouter>
        <AdminInformatics />
      </MemoryRouter>,
    );

    expect(await screen.findByText("图论导论")).toBeInTheDocument();
    expect(screen.getByText("chapters/01-graph/main.typ")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /新建/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /GitHub 同步/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /重编/ }));
    await waitFor(() => expect(notesApiMock.compilePdf).toHaveBeenCalledWith(11));
  });

  it("hides GitHub sync button for teacher role while retaining note operations", async () => {
    authMock.role = "teacher";

    render(
      <MemoryRouter>
        <AdminInformatics />
      </MemoryRouter>,
    );

    expect(await screen.findByText("图论导论")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /GitHub 同步/ })).not.toBeInTheDocument();
  });

  it("stops compile polling immediately when Celery job state is REVOKED", async () => {
    notesApiMock.compilePdfAsync.mockResolvedValueOnce({ job_id: "job-revoked", note_id: 11 });
    notesApiMock.getCompileJob.mockResolvedValueOnce({
      job_id: "job-revoked",
      state: "REVOKED",
    });
    const errorSpy = vi.spyOn(showMessage, "error").mockImplementation(() => "");
    const origSetTimeout = window.setTimeout.bind(window);
    const timeoutSpy = vi.spyOn(window, "setTimeout").mockImplementation(((
      cb: TimerHandler,
      delay?: number,
      ...args: unknown[]
    ) => {
      if (delay === 1000 && typeof cb === "function") {
        return origSetTimeout(cb, 0, ...args);
      }
      return origSetTimeout(cb, delay, ...args);
    }) as typeof window.setTimeout);

    try {
      render(
        <MemoryRouter>
          <AdminInformatics />
        </MemoryRouter>,
      );

      expect(await screen.findByText("图论导论")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /重编/ }));

      await waitFor(() => expect(notesApiMock.getCompileJob).toHaveBeenCalledTimes(1), {
        timeout: 2500,
      });
      await waitFor(() => expect(errorSpy).toHaveBeenCalledWith("编译任务已取消"), {
        timeout: 2500,
      });
      expect(notesApiMock.compilePdf).not.toHaveBeenCalled();
    } finally {
      timeoutSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });

  it("retains discovered category options when filtered search returns empty list", async () => {
    notesApiMock.list
      .mockResolvedValueOnce([
        {
          id: 11,
          title: "图论导论",
          category_path: "同步分类/图论",
          source_path: "chapters/01-graph/main.typ",
          summary: "导读",
          published: true,
          pdf_ready: true,
          updated_at: "2026-12-08T00:00:00Z",
          compiled_at: "2026-12-08T00:05:00Z",
        },
      ])
      .mockResolvedValueOnce([]);

    render(
      <MemoryRouter>
        <AdminInformatics />
      </MemoryRouter>,
    );

    expect(await screen.findByText("图论导论")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("textbox", { name: "搜索讲义" }), {
      target: { value: "不存在的关键词" },
    });

    await waitFor(() =>
      expect(notesApiMock.list).toHaveBeenCalledWith(
        expect.objectContaining({ search: "不存在的关键词" }),
      ),
    );
    await waitFor(() => expect(screen.queryByText("图论导论")).not.toBeInTheDocument());

    fireEvent.keyDown(screen.getByRole("combobox", { name: "按分类筛选" }), {
      key: "ArrowDown",
    });
    expect(await screen.findByRole("option", { name: "同步分类/图论" })).toBeInTheDocument();
  });

  it("disables public preview for unpublished drafts while keeping links enabled for published notes", async () => {
    notesApiMock.list.mockResolvedValueOnce([
      {
        id: 11,
        title: "已发布讲义",
        category_path: "图论",
        published: true,
        pdf_ready: true,
        updated_at: "2026-12-08T00:00:00Z",
        compiled_at: "2026-12-08T00:05:00Z",
      },
      {
        id: 12,
        title: "未发布草稿",
        category_path: "搜索",
        published: false,
        pdf_ready: false,
        updated_at: "2026-12-08T00:00:00Z",
        compiled_at: null,
      },
    ]);

    render(
      <MemoryRouter>
        <AdminInformatics />
      </MemoryRouter>,
    );

    expect(await screen.findByText("已发布讲义")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "预览" })).toHaveAttribute("href", "/informatics?note=11");
    expect(screen.getByRole("button", { name: "预览" })).toBeDisabled();
  });
});
