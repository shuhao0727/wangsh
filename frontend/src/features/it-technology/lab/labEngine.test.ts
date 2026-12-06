import { describe, expect, it } from "vitest";
import { extractLabOutput, LAB_HELPER_SOURCES } from "./PyodideLabEngine";
import { ML_BOOK } from "../courses/ml/book";

describe("交互实验台 Pyodide 底座与辅助库契约", () => {
  it("extractLabOutput 准确剥离结构化载荷并保留纯净 stdout", () => {
    const raw = [
      "[KNN] K=5 准确率 87.5%",
      '__WANGSH_LAB_JSON__:{"headline":"OK","metrics":[],"views":[]}',
      "后续普通日志",
      "",
    ].join("\n");
    const { cleanStdout, payload } = extractLabOutput(raw);
    expect(cleanStdout).toBe("[KNN] K=5 准确率 87.5%\n后续普通日志");
    expect(payload?.headline).toBe("OK");
  });

  it("内置 Python 实验辅助库提供核心教学入口", () => {
    expect(LAB_HELPER_SOURCES.ml_lab).toContain("def run_knn(");
    expect(LAB_HELPER_SOURCES.ml_lab).toContain("def run_regression(");
    expect(LAB_HELPER_SOURCES.ml_lab).toContain("def run_naive_bayes(");
  });

  it("ML_BOOK 第 2~16 章标题与摘要已对齐且保留原有 slug", () => {
    const bySlug = new Map(ML_BOOK.chapters.map((c) => [c.slug, c]));
    expect(bySlug.get("math-foundations")?.title).toContain("KNN");
    expect(bySlug.get("math-foundations")?.summary).toContain("近邻");
    expect(bySlug.get("python-data-stack")?.title).toContain("朴素贝叶斯");
    expect(bySlug.get("python-data-stack")?.summary).toContain("贝叶斯");
    expect(bySlug.get("data-cleaning")?.title).toContain("决策树");
    expect(bySlug.get("data-cleaning")?.summary).toContain("决策树");
    expect(bySlug.get("portfolio")?.title).toContain("损失函数");
    expect(bySlug.get("portfolio")?.summary).toContain("损失函数");
  });
});
