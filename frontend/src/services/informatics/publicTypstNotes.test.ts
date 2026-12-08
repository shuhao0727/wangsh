import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import {
  classifyTypstPdfError,
  clearUncompiledPdfCache,
  isCanceledTypstRequest,
  isUncompiledPdfError,
  publicTypstNotesApi,
} from "./publicTypstNotes";

vi.mock("../api", () => ({
  api: {
    get: vi.fn(),
  },
}));

const mockedGet = vi.mocked(api.get);

describe("publicTypstNotesApi", () => {
  beforeEach(() => {
    mockedGet.mockReset();
    clearUncompiledPdfCache();
  });

  it("silences expected 404 logs and caches uncompiled PDF responses by note id + version", async () => {
    const errorBlob = new Blob(
      [JSON.stringify({ detail: "PDF 暂未生成，请联系管理员编译" })],
      { type: "application/json" },
    );
    mockedGet.mockRejectedValueOnce({
      response: { status: 404, data: errorBlob },
    });

    await expect(
      publicTypstNotesApi.fetchReaderPdf(21, "2026-11-24T04:53:09.432407Z"),
    ).rejects.toMatchObject({
      message: "PDF 暂未生成，请联系管理员编译",
      status: 404,
      kind: "uncompiled",
    });

    expect(mockedGet).toHaveBeenCalledTimes(1);
    expect(mockedGet).toHaveBeenCalledWith(
      "/public/informatics/typst-notes/21/pdf",
      expect.objectContaining({ silent: true, responseType: "blob" }),
    );

    // Repeat call for same revision hits in-memory cache without another HTTP 404 request
    await expect(
      publicTypstNotesApi.fetchReaderPdf(21, "2026-11-24T04:53:09.432407Z"),
    ).rejects.toMatchObject({
      message: "PDF 暂未生成，请联系管理员编译",
      status: 404,
      kind: "uncompiled",
      fromCache: true,
    });
    expect(mockedGet).toHaveBeenCalledTimes(1);

    // Explicit forceRecheck bypasses cache and clears it upon 200 success
    const pdfBlob = new Blob(["%PDF-1.7"], { type: "application/pdf" });
    mockedGet.mockResolvedValueOnce({ data: pdfBlob } as never);

    const res = await publicTypstNotesApi.fetchReaderPdf(21, Date.now(), {
      forceRecheck: true,
      cacheVersionKey: "2026-11-24T04:53:09.432407Z",
    });
    expect(res).toBe(pdfBlob);
    expect(mockedGet).toHaveBeenCalledTimes(2);
  });

  it("classifies 404 uncompiled vs not_found, server errors, and canceled requests", async () => {
    expect(classifyTypstPdfError(404, "PDF 暂未生成，请联系管理员编译")).toBe("uncompiled");
    expect(classifyTypstPdfError(404, "内容不存在")).toBe("not_found");
    expect(classifyTypstPdfError(500, "服务器错误")).toBe("error");

    expect(isUncompiledPdfError(404, "PDF 暂未生成，请联系管理员编译")).toBe(true);
    expect(isUncompiledPdfError(404, "内容不存在")).toBe(false);
    expect(isUncompiledPdfError(500, "服务器错误")).toBe(false);

    expect(isCanceledTypstRequest({ code: "ERR_CANCELED" })).toBe(true);
    expect(isCanceledTypstRequest({ name: "AbortError" })).toBe(true);
    expect(isCanceledTypstRequest(new Error("boom"))).toBe(false);

    mockedGet.mockRejectedValueOnce({ response: { status: 404, data: { detail: "内容不存在" } } });
    await expect(publicTypstNotesApi.fetchReaderPdf(5)).rejects.toMatchObject({
      status: 404,
      kind: "not_found",
    });

    mockedGet.mockRejectedValueOnce({ response: { status: 500, data: { detail: "内部错误" } } });
    await expect(publicTypstNotesApi.fetchReaderPdf(5)).rejects.toMatchObject({
      status: 500,
      kind: "error",
    });
  });

  it("preserves category_path, pdf_ready, and compiled_at metadata from list/get", async () => {
    mockedGet
      .mockResolvedValueOnce({
        data: [
          {
            id: 21,
            title: "未编译讲义",
            category_path: "图论",
            updated_at: "2026-11-25T10:00:00Z",
            compiled_at: null,
            pdf_ready: false,
          },
          {
            id: 22,
            title: "已编译讲义",
            category_path: "动态规划",
            updated_at: "2026-11-25T10:00:00Z",
            compiled_at: "2026-11-25T10:05:00Z",
            pdf_ready: true,
          },
        ],
      } as never)
      .mockResolvedValueOnce({
        data: {
          id: 21,
          title: "未编译讲义",
          category_path: "图论",
          toc: [{ level: 1, text: "最短路" }],
          updated_at: "2026-11-25T10:00:00Z",
          compiled_at: null,
          pdf_ready: false,
        },
      } as never)
      .mockResolvedValueOnce({
        data: {
          id: 21,
          title: "未编译讲义",
          category_path: "图论",
          toc: [{ level: 1, text: "最短路" }],
          updated_at: "2026-11-25T10:06:00Z",
          compiled_at: "2026-11-25T10:06:00Z",
          pdf_ready: true,
        },
      } as never)
      .mockResolvedValueOnce({
        data: new Blob(["%PDF-1.7"], { type: "application/pdf" }),
      } as never);

    const list = await publicTypstNotesApi.list({ limit: 500 });
    expect(list[0].pdf_ready).toBe(false);
    expect(list[1].pdf_ready).toBe(true);

    const beforeCompile = await publicTypstNotesApi.get(21, { silent: true });
    expect(beforeCompile.category_path).toBe("图论");
    expect(beforeCompile.pdf_ready).toBe(false);

    const afterCompile = await publicTypstNotesApi.get(21, { silent: true });
    expect(afterCompile.pdf_ready).toBe(true);
    const blob = await publicTypstNotesApi.fetchReaderPdf(21, afterCompile.updated_at, {
      silent: true,
      forceRecheck: true,
      cacheVersionKey: afterCompile.updated_at,
    });
    expect(blob).toBeInstanceOf(Blob);
    expect(mockedGet).toHaveBeenCalledTimes(4);
    expect(mockedGet).toHaveBeenLastCalledWith(
      "/public/informatics/typst-notes/21/pdf",
      expect.objectContaining({ silent: true, responseType: "blob" }),
    );
  });
});
