import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { TooltipProvider } from "@/components/ui/tooltip";

const {
  getArticleMock,
  createArticleMock,
  updateArticleMock,
  listCategoriesMock,
  listStylesMock,
  getStyleMock,
  upsertStyleMock,
  updateStyleMock,
  removeStyleMock,
  toastSuccessMock,
  toastErrorMock,
} = vi.hoisted(() => ({
  getArticleMock: vi.fn(),
  createArticleMock: vi.fn(),
  updateArticleMock: vi.fn(),
  listCategoriesMock: vi.fn(),
  listStylesMock: vi.fn(),
  getStyleMock: vi.fn(),
  upsertStyleMock: vi.fn(),
  updateStyleMock: vi.fn(),
  removeStyleMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}));

vi.mock("@/lib/toast", () => ({
  showMessage: {
    success: toastSuccessMock,
    error: toastErrorMock,
    warning: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock("@/hooks/useBreakpoint", () => ({
  useBreakpoint: () => ({ sm: true, md: true, lg: true, xl: true, xxl: true }),
}));

vi.mock("@services", () => ({
  articleApi: {
    getArticle: getArticleMock,
    createArticle: createArticleMock,
    updateArticle: updateArticleMock,
  },
  categoryApi: {
    listCategories: listCategoriesMock,
  },
  markdownStylesApi: {
    list: listStylesMock,
    get: getStyleMock,
    upsert: upsertStyleMock,
    update: updateStyleMock,
    remove: removeStyleMock,
  },
}));

import ArticleEditorPage from "@pages/Admin/Articles/EditorPage";

function renderAt(initialPath: string) {
  return render(
    <TooltipProvider>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/admin/articles/editor/new" element={<ArticleEditorPage />} />
          <Route path="/admin/articles/editor/:id" element={<ArticleEditorPage />} />
          <Route path="/admin/articles" element={<div>文章列表页</div>} />
        </Routes>
      </MemoryRouter>
    </TooltipProvider>,
  );
}

describe("AdminArticleEditorPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listCategoriesMock.mockResolvedValue({
      data: { categories: [{ id: 1, name: "信息科技" }] },
    });
    listStylesMock.mockResolvedValue([
      { key: "dew_clean", title: "玉露清岚", sort_order: 1 },
    ]);
    getStyleMock.mockResolvedValue({
      key: "dew_clean",
      title: "玉露清岚",
      sort_order: 1,
      content: "h1 { color: teal; }",
    });
    createArticleMock.mockResolvedValue({
      data: { id: 99, slug: "test-article", title: "测试文章", updated_at: "2026-11-25T10:00:00Z" },
    });
    upsertStyleMock.mockResolvedValue({
      key: "note_style",
      title: "笔记风",
      sort_order: 0,
      content: "",
    });
    updateStyleMock.mockResolvedValue({
      key: "dew_clean",
      title: "玉露清岚更新",
      sort_order: 2,
      content: "h1 { color: green; }",
    });
  });

  it("renders create mode, allows switching to preview mode and returning to split mode", async () => {
    renderAt("/admin/articles/editor/new");

    await waitFor(() => {
      expect(screen.getByLabelText("文章标题")).toBeTruthy();
    });

    // Switch to preview-only mode — editor unmounts, preview toolbar must keep mode switcher
    fireEvent.click(screen.getByRole("button", { name: "预览" }));
    expect(screen.queryByPlaceholderText("请输入文章内容，支持 Markdown 格式…")).toBeNull();

    // User can return to split mode from preview toolbar
    const splitBtn = screen.getByRole("button", { name: "分屏" });
    expect(splitBtn).toBeTruthy();
    fireEvent.click(splitBtn);
    expect(screen.getByPlaceholderText("请输入文章内容，支持 Markdown 格式…")).toBeTruthy();
  });

  it("shows error recovery panel when loading article fails and recovers on retry", async () => {
    getArticleMock
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce({
        data: {
          id: 42,
          title: "已存在文章",
          slug: "existing-article",
          summary: "摘要文本",
          content: "# 正文内容足够十个字符以上",
          published: true,
          category_id: 1,
          style_key: "dew_clean",
          custom_css: "",
        },
      });

    renderAt("/admin/articles/editor/42");

    await waitFor(() => {
      expect(screen.getByText("无法打开文章")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "重新加载" }));

    await waitFor(() => {
      expect((screen.getByLabelText("文章标题") as HTMLInputElement).value).toBe("已存在文章");
    });
  });

  it("submits valid new article with a single success toast and navigates to list", async () => {
    renderAt("/admin/articles/editor/new");

    await waitFor(() => {
      expect(screen.getByLabelText("文章标题")).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText("文章标题"), { target: { value: "测试文章标题" } });
    fireEvent.change(screen.getByPlaceholderText("请输入文章内容，支持 Markdown 格式…"), {
      target: { value: "# 这是超过十个字的测试文章正文内容" },
    });

    fireEvent.click(screen.getByRole("button", { name: "创建文章" }));

    await waitFor(() => {
      expect(screen.getByText("文章列表页")).toBeTruthy();
    });
    expect(createArticleMock).toHaveBeenCalledTimes(1);
    expect(toastSuccessMock).toHaveBeenCalledTimes(1);
  });

  it("opens MarkdownStyleManagerModal and supports saving style scheme", async () => {
    renderAt("/admin/articles/editor/new");

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "管理样式" })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "管理样式" }));

    await waitFor(() => {
      expect(screen.getByText("管理 CSS 样式方案")).toBeTruthy();
    });

    await waitFor(() => {
      expect(screen.getByLabelText("CSS 源码")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => {
      expect(updateStyleMock).toHaveBeenCalledTimes(1);
    });
    expect(toastSuccessMock).toHaveBeenCalledWith("样式方案已保存");
  });
});
