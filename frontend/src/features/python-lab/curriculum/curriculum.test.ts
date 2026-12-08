import { describe, expect, it } from "vitest";
import {
  DEFAULT_EXAMPLE_ID,
  LEGACY_EXAMPLE_ALIASES,
  PYTHON_CURRICULUM_MODULES,
  PYTHON_LAB_EXAMPLES,
  resolvePythonExample,
} from "./examples";
import { FEATURED_SNIPPETS, PYTHON_CODE_SNIPPETS, SNIPPET_CATEGORIES } from "./snippets";

describe("教科版高中信息技术结构积木与微实验课程库契约", () => {
  it("结构积木覆盖 6 个教科版分类且数量充足、ID 唯一、含快捷积木", () => {
    expect(SNIPPET_CATEGORIES).toHaveLength(6);
    expect(PYTHON_CODE_SNIPPETS.length).toBeGreaterThanOrEqual(24);

    const ids = new Set(PYTHON_CODE_SNIPPETS.map((s) => s.id));
    expect(ids.size).toBe(PYTHON_CODE_SNIPPETS.length);

    const coveredCategories = new Set(PYTHON_CODE_SNIPPETS.map((s) => s.category));
    for (const cat of SNIPPET_CATEGORIES) {
      expect(coveredCategories.has(cat.id)).toBe(true);
    }

    expect(FEATURED_SNIPPETS.some((s) => (s.shortLabel ?? s.label) === "+for")).toBe(true);
    for (const item of PYTHON_CODE_SNIPPETS) {
      expect(item.code.trim().length).toBeGreaterThan(0);
    }
  });

  it("微实验覆盖教科版 5 大模块与 3 种教学模式，且自检任务全部配置测试用例", () => {
    const ids = new Set(PYTHON_LAB_EXAMPLES.map((e) => e.id));
    expect(ids.size).toBe(PYTHON_LAB_EXAMPLES.length);
    expect(ids.has(DEFAULT_EXAMPLE_ID)).toBe(true);

    const modulesCovered = new Set(PYTHON_LAB_EXAMPLES.map((e) => e.module));
    for (const mod of PYTHON_CURRICULUM_MODULES) {
      expect(modulesCovered.has(mod)).toBe(true);
    }

    const demos = PYTHON_LAB_EXAMPLES.filter((e) => e.kind === "demo");
    const debugs = PYTHON_LAB_EXAMPLES.filter((e) => e.kind === "debug");
    const challenges = PYTHON_LAB_EXAMPLES.filter((e) => e.kind === "challenge");

    expect(demos.length).toBeGreaterThanOrEqual(15);
    expect(debugs.length).toBeGreaterThanOrEqual(4);
    expect(challenges.length).toBeGreaterThanOrEqual(4);

    for (const item of [...debugs, ...challenges]) {
      expect(item.selfCheckCases?.length ?? 0).toBeGreaterThanOrEqual(3);
      expect(Boolean(item.bugHint || item.solutionHint)).toBe(true);
      for (const tc of item.selfCheckCases ?? []) {
        expect(tc.label.trim().length).toBeGreaterThan(0);
        expect(tc.expectedStdout.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("所有历史 URL 别名均能解析到存在的案例", () => {
    for (const [alias, target] of Object.entries(LEGACY_EXAMPLE_ALIASES)) {
      const resolved = resolvePythonExample(alias);
      expect(resolved.id).toBe(target);
    }
  });
});
