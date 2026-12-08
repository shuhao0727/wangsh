import type { forwardRef as ForwardRefFn } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Reader from "./Reader";

const authMock = vi.hoisted(() => ({
  state: {
    user: { id: 10, role_code: "student", full_name: "张同学", username: "202601" },
    isAuthenticated: true,
    isLoading: false,
    error: null,
  },
}));

const apiMock = vi.hoisted(() => ({
  list: vi.fn(),
  get: vi.fn(),
  fetchReaderPdf: vi.fn(),
}));

vi.mock("@hooks/useAuth", () => ({
  default: () => authMock.state,
}));

vi.mock("@hooks/useDebounce", () => ({
  useDebounce: <T,>(val: T) => val,
}));

vi.mock("@services", async (importOriginal) => {
  const mod = await importOriginal<Record<string, unknown>>();
  return {
    ...mod,
    publicTypstNotesApi: apiMock,
  };
});

vi.mock("@components/Pdf/PdfCanvasVirtualViewer", async () => {
  const reactMod = await vi.importActual<{ forwardRef: typeof ForwardRefFn }>("react");
  const Viewer = reactMod.forwardRef((props: { watermarkText?: string; data?: Uint8Array | null }, _ref) => (
    <div data-testid="mock-pdf-viewer" data-watermark={props.watermarkText || ""} data-bytes={props.data?.byteLength || 0} />
  ));
  return { default: Viewer };
});

describe("Informatics Reader", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMock.state = {
      user: { id: 10, role_code: "student", full_name: "张同学", username: "202601" },
      isAuthenticated: true,
      isLoading: false,
      error: null,
    };
    apiMock.list.mockResolvedValue([
      {
        id: 1,
        title: "1.1 最短路",
        category_path: "图论",
        updated_at: "2026-12-08T00:00:00Z",
        compiled_at: "2026-12-08T00:01:00Z",
        pdf_ready: true,
      },
      {
        id: 2,
        title: "2.1 背包问题",
        category_path: "动态规划",
        updated_at: "2026-12-08T00:00:00Z",
        compiled_at: null,
        pdf_ready: false,
      },
    ]);
    apiMock.get.mockResolvedValue({
      id: 1,
      title: "1.1 最短路",
      category_path: "图论",
      summary: "Dijkstra 与 SPFA",
      toc: [{ level: 1, text: "Dijkstra" }],
      updated_at: "2026-12-08T00:00:00Z",
      compiled_at: "2026-12-08T00:01:00Z",
      pdf_ready: true,
    });
    apiMock.fetchReaderPdf.mockResolvedValue({
      arrayBuffer: async () => new Uint8Array([37, 80, 68, 70]).buffer,
    });
  });

  it("renders synced note tree, loads authenticated PDF with watermark, and searches cleanly", async () => {
    render(
      <MemoryRouter initialEntries={["/informatics"]}>
        <Routes>
          <Route path="/informatics" element={<Reader />} />
        </Routes>
      </MemoryRouter>,
    );

    const viewer = await screen.findByTestId("mock-pdf-viewer");
    expect(viewer).toHaveAttribute("data-watermark", "张同学 · 202601");
    expect(screen.getAllByText("图论")).toHaveLength(2);
    expect(screen.getByText("Dijkstra")).toBeInTheDocument();

    const searchInput = screen.getByRole("textbox", { name: "搜索信息学讲义" });
    fireEvent.change(searchInput, { target: { value: "背包" } });
    await waitFor(() =>
      expect(apiMock.list).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 500, search: "背包" }),
        expect.any(Object),
      ),
    );
  });

  it("loads compiled PDF directly for unauthenticated visitor without watermark", async () => {
    authMock.state = {
      user: null as never,
      isAuthenticated: false,
      isLoading: false,
      error: null,
    };

    render(
      <MemoryRouter initialEntries={["/informatics?note=1"]}>
        <Routes>
          <Route path="/informatics" element={<Reader />} />
        </Routes>
      </MemoryRouter>,
    );

    const viewer = await screen.findByTestId("mock-pdf-viewer");
    expect(viewer).toHaveAttribute("data-watermark", "");
    expect(apiMock.fetchReaderPdf).toHaveBeenCalledWith(1, expect.any(String), expect.any(Object));
  });

  it("allows guest role to read compiled PDF and renders uncompiled state card when pdf_ready is false", async () => {
    authMock.state.user = { id: 99, role_code: "guest", full_name: "访客", username: "guest" };

    const { unmount } = render(
      <MemoryRouter initialEntries={["/informatics?note=1"]}>
        <Routes>
          <Route path="/informatics" element={<Reader />} />
        </Routes>
      </MemoryRouter>,
    );

    const viewer = await screen.findByTestId("mock-pdf-viewer");
    expect(viewer).toHaveAttribute("data-watermark", "");
    expect(apiMock.fetchReaderPdf).toHaveBeenCalled();
    unmount();

    apiMock.get.mockResolvedValueOnce({
      id: 2,
      title: "2.1 背包问题",
      category_path: "动态规划",
      summary: "",
      toc: [],
      updated_at: "2026-12-08T00:00:00Z",
      compiled_at: null,
      pdf_ready: false,
    });

    render(
      <MemoryRouter initialEntries={["/informatics?note=2"]}>
        <Routes>
          <Route path="/informatics" element={<Reader />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("当前讲义 PDF 暂未生成")).toBeInTheDocument();
  });

  it("displays retry action when list fetch fails and recovers on retry", async () => {
    apiMock.list
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce([
        {
          id: 3,
          title: "3.1 搜索与剪枝",
          category_path: "搜索",
          summary: "",
          updated_at: "2026-12-08T00:00:00Z",
          compiled_at: "2026-12-08T00:01:00Z",
          pdf_ready: true,
        },
      ]);

    render(
      <MemoryRouter initialEntries={["/informatics"]}>
        <Routes>
          <Route path="/informatics" element={<Reader />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("讲义列表加载失败")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "重新加载" }));

    expect(await screen.findByText("3.1 搜索与剪枝")).toBeInTheDocument();
    expect(apiMock.list).toHaveBeenCalledTimes(2);
  });

  it("highlights the first heading per page by default, switches on same-page click, and refreshes active note detail", async () => {
    apiMock.get
      .mockResolvedValueOnce({
        id: 1,
        title: "1.1 最短路",
        category_path: "图论",
        summary: "Dijkstra 与 SPFA",
        toc: [
          { level: 1, text: "问题模型与算法直觉", page: 1 },
          { level: 2, text: "贪心性质与松弛操作", page: 1 },
          { level: 1, text: "优先队列优化", page: 2 },
        ],
        updated_at: "2026-12-08T00:00:00Z",
        compiled_at: "2026-12-08T00:01:00Z",
        pdf_ready: true,
      })
      .mockResolvedValueOnce({
        id: 1,
        title: "1.1 最短路（已更新）",
        category_path: "图论",
        summary: "更新后摘要",
        toc: [
          { level: 1, text: "问题模型与算法直觉", page: 1 },
          { level: 2, text: "贪心性质与松弛操作", page: 1 },
          { level: 1, text: "优先队列优化", page: 2 },
        ],
        updated_at: "2026-12-08T00:05:00Z",
        compiled_at: "2026-12-08T00:05:00Z",
        pdf_ready: true,
      });

    render(
      <MemoryRouter initialEntries={["/informatics?note=1"]}>
        <Routes>
          <Route path="/informatics" element={<Reader />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByTestId("mock-pdf-viewer");
    const firstTocBtn = screen.getByRole("button", { name: /问题模型与算法直觉/ });
    const secondTocBtn = screen.getByRole("button", { name: /贪心性质与松弛操作/ });
    expect(firstTocBtn).toHaveClass("is-active");
    expect(secondTocBtn).not.toHaveClass("is-active");

    fireEvent.click(secondTocBtn);
    expect(secondTocBtn).toHaveClass("is-active");
    expect(firstTocBtn).not.toHaveClass("is-active");

    fireEvent.click(screen.getByRole("button", { name: "刷新讲义列表" }));
    expect(await screen.findByRole("heading", { name: "1.1 最短路（已更新）" })).toBeInTheDocument();
    expect(apiMock.get).toHaveBeenCalledTimes(2);
  });
});
