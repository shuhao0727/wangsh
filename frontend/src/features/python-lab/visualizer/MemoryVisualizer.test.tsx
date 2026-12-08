import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MemoryVisualizer } from "./MemoryVisualizer";
import { buildInlineVariableAnnotations } from "./inlineAnnotations";
import type { TraceStep } from "../types";

function makeSortStep(index: number, nums: number[], iVal: number, jVal: number): TraceStep {
  return {
    index,
    event: "line",
    line: 5,
    funcName: "<module>",
    stdoutOffset: 0,
    frames: [
      {
        name: "<module>",
        line: 5,
        isActive: true,
        locals: {
          nums: { kind: "ref", id: "1001", typeName: "list" },
          alias: { kind: "ref", id: "1001", typeName: "list" },
          i: { kind: "int", repr: String(iVal), num: iVal },
          j: { kind: "int", repr: String(jVal), num: jVal },
        },
      },
    ],
    heap: {
      "1001": {
        id: "1001",
        kind: "list",
        typeName: "list",
        length: nums.length,
        items: nums.map((n) => ({ kind: "int", repr: String(n), num: n })),
      },
    },
  };
}

describe("MemoryVisualizer 与行内变量微标", () => {
  it("渲染列表下标格、变更高亮、共享引用及 j 指针", () => {
    const prev = makeSortStep(3, [5, 2, 8], 0, 0);
    const curr = makeSortStep(4, [2, 5, 8], 0, 1);

    const { container } = render(
      <MemoryVisualizer
        currentStep={curr}
        prevStep={prev}
        subscriptHints={[{ container: "nums", indexVar: "j" }]}
      />,
    );

    expect(screen.getAllByText(/共享引用/).length).toBeGreaterThanOrEqual(1);
    const pointer = container.querySelector('[data-index-pointer="nums:j=1"]');
    expect(pointer).toBeInTheDocument();
    const changedJ = container.querySelector('[data-var-name="j"]');
    expect(changedJ).toHaveAttribute("data-var-changed", "true");
  });

  it("在函数返回步骤渲染返回值卡片并生成行内变量提示", () => {
    const step: TraceStep = {
      index: 2,
      event: "return",
      line: 3,
      funcName: "fact",
      stdoutOffset: 0,
      frames: [
        {
          name: "<module>",
          line: 5,
          isActive: false,
          locals: {},
        },
        {
          name: "fact",
          line: 3,
          isActive: true,
          locals: { n: { kind: "int", repr: "3", num: 3 } },
          returnValue: { kind: "int", repr: "6", num: 6 },
        },
      ],
      heap: {},
    };

    render(<MemoryVisualizer currentStep={step} prevStep={null} subscriptHints={[]} />);
    expect(screen.getByText("函数返回值")).toBeInTheDocument();
    expect(screen.getByText("6")).toBeInTheDocument();

    const hints = buildInlineVariableAnnotations(step, "def fact(n):\n    if n <= 1: return 1\n    return n * fact(n - 1)");
    expect(hints).toHaveLength(1);
    expect(hints[0].line).toBe(3);
    expect(hints[0].text).toContain("n=3");
  });
});
