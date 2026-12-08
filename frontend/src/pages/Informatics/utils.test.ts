import { describe, expect, it } from "vitest";
import { mergeTocWithOutline } from "./utils";
import type { NormalizedTocItem, PdfOutlineItem } from "./types";

describe("mergeTocWithOutline", () => {
  it("uses pdfOutline as authoritative when non-empty and normalizes top level to 1", () => {
    const backendToc: NormalizedTocItem[] = [
      { text: "第一章 最短路问题", level: 1 },
      { text: "Dijkstra 算法原理", level: 2 },
      { text: "第二章 状态转移实现", level: 1 },
    ];
    const pdfOutline: PdfOutlineItem[] = [
      { title: "Dijkstra 算法原理", level: 2, pageNumber: 1 },
      { title: "第二章 状态转移实现", level: 2, pageNumber: 2 },
      { title: "核心代码与堆优化", level: 3, pageNumber: 2 },
    ];

    expect(mergeTocWithOutline(backendToc, pdfOutline)).toEqual([
      { text: "Dijkstra 算法原理", level: 1, pageNumber: 1 },
      { text: "第二章 状态转移实现", level: 1, pageNumber: 2 },
      { text: "核心代码与堆优化", level: 2, pageNumber: 2 },
    ]);
  });

  it("falls back to backend tocItems when pdfOutline is empty", () => {
    const backendToc: NormalizedTocItem[] = [
      { text: "第一章 导论", level: 1 },
      { text: "复杂度分析", level: 2 },
    ];

    expect(mergeTocWithOutline(backendToc, [])).toEqual(backendToc);
  });
});
