import type { forwardRef as ForwardRefFn } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Detail from "./Detail";

const authMock = vi.hoisted(() => ({
  state: {
    user: { id: 5, role_code: "teacher", full_name: "王老师", username: "teacher01" },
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

vi.mock("@services", async (importOriginal) => {
  const mod = await importOriginal<Record<string, unknown>>();
  return {
    ...mod,
    publicTypstNotesApi: apiMock,
  };
});

vi.mock("@components/Pdf/PdfCanvasVirtualViewer", async () => {
  const reactMod = await vi.importActual<{ forwardRef: typeof ForwardRefFn }>("react");
  const Viewer = reactMod.forwardRef((props: { watermarkText?: string }, _ref) => (
    <div data-testid="detail-pdf-viewer" data-watermark={props.watermarkText || ""} />
  ));
  return { default: Viewer };
});

describe("Informatics Detail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("displays category badge, TOC outline, and authenticated PDF viewer with watermark", async () => {
    apiMock.get.mockResolvedValueOnce({
      id: 7,
      title: "树状数组与线段树",
      category_path: "数据结构",
      summary: "区间修改与查询",
      toc: [{ level: 1, text: "低位 Lowbit" }, { level: 2, text: "线段树懒标记" }],
      updated_at: "2026-12-08T00:00:00Z",
      compiled_at: "2026-12-08T00:05:00Z",
      pdf_ready: true,
    });
    apiMock.fetchReaderPdf.mockResolvedValueOnce({
      arrayBuffer: async () => new Uint8Array([37, 80, 68, 70]).buffer,
    });

    render(
      <MemoryRouter initialEntries={["/informatics/7"]}>
        <Routes>
          <Route path="/informatics/:id" element={<Detail />} />
        </Routes>
      </MemoryRouter>,
    );

    const viewer = await screen.findByTestId("detail-pdf-viewer");
    expect(viewer).toHaveAttribute("data-watermark", "王老师 · teacher01");
    expect(screen.getByText("数据结构")).toBeInTheDocument();
    expect(screen.getByText("低位 Lowbit")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /返回阅读目录/ })).toHaveAttribute("href", "/informatics?note=7");
  });

  it("retries metadata loading when clicking reload after metadata error", async () => {
    apiMock.get
      .mockRejectedValueOnce({ response: { status: 500 } })
      .mockResolvedValueOnce({
        id: 7,
        title: "恢复后的讲义",
        category_path: "数据结构",
        summary: "摘要",
        toc: [{ level: 1, text: "第一章" }],
        updated_at: "2026-12-08T00:00:00Z",
        compiled_at: "2026-12-08T00:05:00Z",
        pdf_ready: true,
      });
    apiMock.fetchReaderPdf.mockResolvedValueOnce({
      arrayBuffer: async () => new Uint8Array([37, 80, 68, 70]).buffer,
    });

    render(
      <MemoryRouter initialEntries={["/informatics/7"]}>
        <Routes>
          <Route path="/informatics/:id" element={<Detail />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("讲义载入失败")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "重新加载" }));

    await waitFor(() => expect(apiMock.get).toHaveBeenCalledTimes(2));
    expect(await screen.findByTestId("detail-pdf-viewer")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "恢复后的讲义" })).toBeInTheDocument();
  });
});
