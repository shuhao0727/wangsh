import { describe, expect, it } from "vitest";
import { layoutFlowScope } from "./layout";
import type { FlowScope } from "../types";

function boxesOverlap(
  a: { cx: number; cy: number; boxW: number; boxH: number },
  b: { cx: number; cy: number; boxW: number; boxH: number },
): boolean {
  const ax1 = a.cx - a.boxW / 2;
  const ax2 = a.cx + a.boxW / 2;
  const ay1 = a.cy - a.boxH / 2;
  const ay2 = a.cy + a.boxH / 2;

  const bx1 = b.cx - b.boxW / 2;
  const bx2 = b.cx + b.boxW / 2;
  const by1 = b.cy - b.boxH / 2;
  const by2 = b.cy + b.boxH / 2;

  return ax1 < bx2 && ax2 > bx1 && ay1 < by2 && ay2 > by1;
}

describe("flowchart GB/T 1526 自动正交布局引擎", () => {
  it("空主程序仍生成起止节点与连线", () => {
    const scope: FlowScope = { id: "<module>", label: "主程序", startLine: 1, blocks: [] };
    const layout = layoutFlowScope(scope);
    expect(layout.nodes.map((n) => n.kind)).toEqual(["start", "end"]);
    expect(layout.edges).toHaveLength(1);
    expect(layout.totalW).toBeGreaterThan(100);
    expect(layout.totalH).toBeGreaterThan(100);
  });

  it("嵌套分支与循环布局不产生任何节点矩形重叠并包含回路标记", () => {
    const scope: FlowScope = {
      id: "<module>",
      label: "主程序",
      startLine: 1,
      blocks: [
        { id: "b1", kind: "io", ioKind: "input", line: 1, endLine: 1, label: "n = int(input())", fullLabel: "n = int(input())" },
        {
          id: "b2",
          kind: "loop",
          loopKind: "for",
          line: 2,
          endLine: 7,
          label: "遍历 i ∈ range(n)",
          fullLabel: "for i in range(n):",
          body: [
            {
              id: "b3",
              kind: "branch",
              line: 3,
              endLine: 6,
              label: "i % 2 == 0",
              fullLabel: "if i % 2 == 0:",
              thenBody: [
                { id: "b4", kind: "io", ioKind: "output", line: 4, endLine: 4, label: "print(i)", fullLabel: "print(i)" },
              ],
              elseBody: [
                { id: "b5", kind: "jump", jumpKind: "continue", line: 6, endLine: 6, label: "进入下轮循环 (continue)", fullLabel: "continue" },
              ],
            },
          ],
        },
        { id: "b6", kind: "subroutine", callee: "done", line: 8, endLine: 8, label: "done()", fullLabel: "done()" },
      ],
    };

    const layout = layoutFlowScope(scope);
    expect(layout.nodes.some((n) => n.shape === "parallelogram")).toBe(true);
    expect(layout.nodes.some((n) => n.shape === "diamond")).toBe(true);
    expect(layout.nodes.some((n) => n.shape === "subroutine")).toBe(true);
    expect(layout.edges.some((e) => e.kind === "loop_back")).toBe(true);
    expect(layout.edges.some((e) => e.label === "是")).toBe(true);
    expect(layout.edges.some((e) => e.label === "否")).toBe(true);

    for (let i = 0; i < layout.nodes.length; i++) {
      for (let j = i + 1; j < layout.nodes.length; j++) {
        expect(boxesOverlap(layout.nodes[i], layout.nodes[j])).toBe(false);
      }
    }
  });

  it("函数作用域中的 return 与 break 能正确生成布局且保持画布正尺寸", () => {
    const scope: FlowScope = {
      id: "binary_search",
      label: "def binary_search(arr, target)",
      startLine: 1,
      blocks: [
        {
          id: "b1",
          kind: "loop",
          loopKind: "while",
          line: 2,
          endLine: 7,
          label: "left <= right",
          fullLabel: "while left <= right:",
          body: [
            {
              id: "b2",
              kind: "branch",
              line: 3,
              endLine: 6,
              label: "arr[mid] == target",
              fullLabel: "if arr[mid] == target:",
              thenBody: [
                { id: "b3", kind: "return", line: 4, endLine: 4, label: "返回 mid", fullLabel: "返回 mid" },
              ],
              elseBody: [
                { id: "b4", kind: "jump", jumpKind: "break", line: 6, endLine: 6, label: "跳出循环 (break)", fullLabel: "break" },
              ],
            },
          ],
        },
        { id: "b5", kind: "return", line: 8, endLine: 8, label: "返回 -1", fullLabel: "返回 -1" },
      ],
    };

    const layout = layoutFlowScope(scope);
    expect(layout.nodes[0].label).toContain("binary_search");
    expect(layout.edges.some((e) => e.kind === "jump")).toBe(true);
    for (const node of layout.nodes) {
      expect(node.cx - node.boxW / 2).toBeGreaterThanOrEqual(0);
      expect(node.cy - node.boxH / 2).toBeGreaterThanOrEqual(0);
    }
  });
});
