import { afterEach, describe, expect, it, vi } from "vitest";

const mockPdfjs = {
  version: "6.5.438",
  GlobalWorkerOptions: {
    workerSrc: "",
  },
};

vi.mock("pdfjs-dist", () => mockPdfjs);
vi.mock("../services/logger", () => ({
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
  },
}));

describe("pdfInit workerSrc 配置", () => {
  const originalProd = import.meta.env.PROD;

  afterEach(() => {
    vi.unstubAllEnvs();
    (import.meta.env as Record<string, unknown>).PROD = originalProd;
    mockPdfjs.GlobalWorkerOptions.workerSrc = "";
    vi.resetModules();
  });

  it("生产模式下给 pdf.worker.min.mjs 附加 pdfjs 版本查询参数", async () => {
    (import.meta.env as Record<string, unknown>).PROD = true;
    vi.resetModules();

    const { getPdfJs } = await import("./pdfInit");
    await getPdfJs();

    expect(mockPdfjs.GlobalWorkerOptions.workerSrc).toBe(
      "/assets/pdf.worker.min.mjs?v=6.5.438",
    );
  });

  it("非生产模式下使用 node_modules 中的 worker 路径", async () => {
    (import.meta.env as Record<string, unknown>).PROD = false;
    vi.resetModules();

    const { getPdfJs } = await import("./pdfInit");
    await getPdfJs();

    expect(mockPdfjs.GlobalWorkerOptions.workerSrc).toBe(
      "/node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
    );
  });
});
