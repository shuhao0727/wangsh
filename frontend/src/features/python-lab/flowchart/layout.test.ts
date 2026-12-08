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

  it("嵌套分支与教科版 for 展开布局不产生任何节点重叠，且回边汇入判断框上方入口干线", () => {
    const scope: FlowScope = {
      id: "<module>",
      label: "主程序",
      startLine: 1,
      blocks: [
        {
          id: "b1",
          kind: "io",
          ioKind: "input",
          line: 1,
          endLine: 1,
          label: "输入 n",
          rawLabel: "n = int(input())",
          fullLabel: "n = int(input())",
        },
        {
          id: "b2",
          kind: "loop",
          loopKind: "for",
          line: 2,
          endLine: 7,
          label: "i < n ?",
          rawLabel: "for i in range(n)",
          initLabel: "i = 0",
          stepLabel: "i = i + 1",
          fullLabel: "for i in range(n):",
          body: [
            {
              id: "b3",
              kind: "branch",
              line: 3,
              endLine: 6,
              label: "i % 2 == 0 ?",
              rawLabel: "i % 2 == 0",
              fullLabel: "if i % 2 == 0:",
              thenBody: [
                {
                  id: "b4",
                  kind: "io",
                  ioKind: "output",
                  line: 4,
                  endLine: 4,
                  label: "输出 i",
                  rawLabel: "print(i)",
                  fullLabel: "print(i)",
                },
              ],
              elseBody: [
                {
                  id: "b5",
                  kind: "jump",
                  jumpKind: "continue",
                  line: 6,
                  endLine: 6,
                  label: "进入下轮循环",
                  rawLabel: "continue",
                  fullLabel: "continue",
                },
              ],
            },
          ],
        },
        {
          id: "b6",
          kind: "subroutine",
          callee: "done",
          line: 8,
          endLine: 8,
          label: "done()",
          rawLabel: "done()",
          fullLabel: "done()",
        },
      ],
    };

    const layout = layoutFlowScope(scope, { labelMode: "textbook" });
    expect(layout.nodes.some((n) => n.shape === "parallelogram" && n.label === "输入 n")).toBe(true);
    expect(layout.nodes.some((n) => n.role === "loop_init" && n.label === "i = 0")).toBe(true);
    expect(layout.nodes.some((n) => n.role === "loop_step" && n.label === "i = i + 1")).toBe(true);

    const loopDiamond = layout.nodes.find((n) => n.id === "b2");
    expect(loopDiamond?.shape).toBe("diamond");
    expect(loopDiamond?.label).toBe("i < n ?");

    const backEdge = layout.edges.find((e) => e.kind === "loop_back");
    expect(backEdge).toBeDefined();
    const endPt = backEdge!.points[backEdge!.points.length - 1];
    // 严格遵守 GB/T 1526：回路线汇入判断框中心轴上方入口干线（而非插入菱形左顶点）
    expect(endPt.x).toBe(loopDiamond!.cx);
    expect(endPt.y).toBeLessThan(loopDiamond!.cy - loopDiamond!.boxH / 2);

    expect(layout.edges.some((e) => e.label === "是")).toBe(true);
    expect(layout.edges.some((e) => e.label === "否")).toBe(true);

    // 唯二圆角起止框
    expect(layout.nodes.filter((n) => n.shape === "pill").map((n) => n.kind)).toEqual(["start", "end"]);

    for (let i = 0; i < layout.nodes.length; i++) {
      for (let j = i + 1; j < layout.nodes.length; j++) {
        expect(boxesOverlap(layout.nodes[i], layout.nodes[j])).toBe(false);
      }
    }

    // 切换到原始代码模式后显示 rawLabel 且不展开 init/step
    const codeLayout = layoutFlowScope(scope, { labelMode: "code" });
    expect(codeLayout.nodes.some((n) => n.label === "n = int(input())")).toBe(true);
    expect(codeLayout.nodes.some((n) => n.label === "for i in range(n)")).toBe(true);
    expect(codeLayout.nodes.some((n) => n.role === "loop_init" || n.role === "loop_step")).toBe(false);
  });

  it("函数作用域中的 return 采用直角处理框并正确汇入唯一结束起止框", () => {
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
          label: "left <= right ?",
          fullLabel: "while left <= right:",
          body: [
            {
              id: "b2",
              kind: "branch",
              line: 3,
              endLine: 7,
              label: "arr[mid] == target ?",
              fullLabel: "if arr[mid] == target:",
              thenBody: [
                { id: "b3", kind: "return", line: 4, endLine: 4, label: "返回 mid", fullLabel: "return mid" },
              ],
              elseBody: [
                {
                  id: "b4",
                  kind: "branch",
                  line: 5,
                  endLine: 7,
                  label: "arr[mid] < target ?",
                  fullLabel: "elif arr[mid] < target:",
                  thenBody: [
                    { id: "b4a", kind: "action", line: 6, endLine: 6, label: "left = mid + 1", fullLabel: "left = mid + 1" },
                  ],
                  elseBody: [
                    { id: "b4b", kind: "jump", jumpKind: "break", line: 7, endLine: 7, label: "跳出循环", fullLabel: "break" },
                  ],
                },
              ],
            },
          ],
        },
        { id: "b5", kind: "return", line: 8, endLine: 8, label: "返回 -1", fullLabel: "return -1" },
      ],
    };

    const layout = layoutFlowScope(scope);
    expect(layout.nodes[0].label).toContain("binary_search");
    expect(layout.nodes.filter((n) => n.kind === "return").every((n) => n.shape === "rect")).toBe(true);
    expect(layout.nodes.filter((n) => n.shape === "pill").map((n) => n.kind)).toEqual(["start", "end"]);
    expect(layout.edges.some((e) => e.kind === "jump")).toBe(true);

    // 确认 return_mid 回流到结束框的水平横段位于全部中间节点之下、不穿过 return -1 方框
    const endNode = layout.nodes.find((n) => n.kind === "end")!;
    const retMain = layout.nodes.find((n) => n.id === "b5")!;
    const retMidEdge = layout.edges.find((e) => e.fromId === "b3" && e.toId === "__end__")!;
    expect(retMidEdge).toBeDefined();
    const horizYs = retMidEdge.points.slice(1, -1).map((p) => p.y);
    expect(horizYs.every((y) => y > retMain.cy + retMain.boxH / 2 && y < endNode.cy - endNode.boxH / 2)).toBe(true);

    // while 循环无 init 时同样回边汇入菱形顶上方干线且所有坐标 >= 0
    const whileDiamond = layout.nodes.find((n) => n.id === "b1")!;
    const whileBack = layout.edges.find((e) => e.kind === "loop_back")!;
    const whileEndPt = whileBack.points[whileBack.points.length - 1];
    expect(whileEndPt.x).toBe(whileDiamond.cx);
    expect(whileEndPt.y).toBeLessThan(whileDiamond.cy - whileDiamond.boxH / 2);

    for (const node of layout.nodes) {
      expect(node.cx - node.boxW / 2).toBeGreaterThanOrEqual(0);
      expect(node.cy - node.boxH / 2).toBeGreaterThanOrEqual(0);
    }
    for (let i = 0; i < layout.nodes.length; i++) {
      for (let j = i + 1; j < layout.nodes.length; j++) {
        expect(boxesOverlap(layout.nodes[i], layout.nodes[j])).toBe(false);
      }
    }
  });
});
