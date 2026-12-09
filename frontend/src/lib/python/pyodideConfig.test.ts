import { describe, expect, it } from "vitest";
import frontendPkg from "../../../package.json";
import {
  PYODIDE_BASE_URL,
  PYODIDE_VERSION,
  resolvePyodideBaseUrl,
} from "./pyodideConfig";

describe("pyodideConfig 单源版本化路径", () => {
  it("PYODIDE_VERSION 与 frontend/package.json 中的 pyodide 依赖完全一致", () => {
    expect(PYODIDE_VERSION).toBe(frontendPkg.dependencies.pyodide);
    expect(PYODIDE_BASE_URL).toBe(`/pyodide/${PYODIDE_VERSION}/`);
  });

  it("resolvePyodideBaseUrl 默认解析为带版本号的完整 URL，并支持相对/绝对覆盖", () => {
    expect(resolvePyodideBaseUrl("https://wangsh.cn:6608")).toBe(
      `https://wangsh.cn:6608/pyodide/${PYODIDE_VERSION}/`,
    );
    expect(resolvePyodideBaseUrl("https://wangsh.cn:6608", "/custom-pyodide")).toBe(
      "https://wangsh.cn:6608/custom-pyodide/",
    );
    expect(
      resolvePyodideBaseUrl("https://wangsh.cn:6608", "https://cdn.example.com/pyodide/0.29.5"),
    ).toBe("https://cdn.example.com/pyodide/0.29.5/");
  });
});
