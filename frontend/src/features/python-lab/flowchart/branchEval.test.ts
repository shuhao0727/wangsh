import { describe, expect, it } from "vitest";
import { computeBranchEvaluation, isPrevStepInsideLoopBody } from "./branchEval";
import type { FlowScope, TraceFrame, TraceStep } from "../types";

function makeFrame(name: string, line: number): TraceFrame {
  return { name, line, locals: {}, isActive: true };
}

function makeStep(
  index: number,
  line: number,
  funcName = "<module>",
  event: TraceStep["event"] = "line",
  depth = 1,
): TraceStep {
  const frames = Array.from({ length: depth }, (_, i) =>
    makeFrame(i === depth - 1 ? funcName : "<module>", line),
  );
  return {
    index,
    event,
    line,
    funcName,
    stdoutOffset: 0,
    frames,
    heap: {},
  };
}

const SAMPLE_SCOPES: FlowScope[] = [
  {
    id: "<module>",
    label: "主程序",
    startLine: 1,
    blocks: [
      {
        id: "b_for",
        kind: "loop",
        loopKind: "for",
        line: 2,
        endLine: 6,
        label: "i < 3 ?",
        initLabel: "i = 0",
        stepLabel: "i = i + 1",
        fullLabel: "for i in range(3):",
        body: [
          {
            id: "b_if",
            kind: "branch",
            line: 3,
            endLine: 6,
            label: "i % 2 == 0 ?",
            fullLabel: "if i % 2 == 0:",
            thenBody: [
              { id: "b_print_even", kind: "io", ioKind: "output", line: 4, endLine: 4, label: "输出 i", fullLabel: "print(i)" },
            ],
            elseBody: [
              { id: "b_print_odd", kind: "io", ioKind: "output", line: 6, endLine: 6, label: "输出 -1", fullLabel: "print(-1)" },
            ],
          },
        ],
      },
      { id: "b_done", kind: "io", ioKind: "output", line: 7, endLine: 7, label: "输出 完成", fullLabel: "print('done')" },
    ],
  },
];

describe("branchEval 单步判断框真假分支求值", () => {
  it("准确判定 if-else 进入「是」或「否」分支（即使中途调用辅助函数）", () => {
    const steps: TraceStep[] = [
      makeStep(0, 2),
      makeStep(1, 3), // if 判断
      makeStep(2, 10, "helper", "call", 2), // 条件或进入前嵌套调用
      makeStep(3, 11, "helper", "return", 2),
      makeStep(4, 4), // 进入 thenBody
      makeStep(5, 2), // 回到循环头
      makeStep(6, 3), // 第二轮 if 判断
      makeStep(7, 6), // 进入 elseBody
      makeStep(8, 2), // 循环头判定结束
      makeStep(9, 7), // 退出循环到 line 7
      makeStep(10, 7, "<module>", "finish", 1),
    ];

    const evalIfTrue = computeBranchEvaluation(SAMPLE_SCOPES, "<module>", steps, 1);
    expect(evalIfTrue).toMatchObject({ blockId: "b_if", outcome: "true", label: "True → 是" });

    const evalIfFalse = computeBranchEvaluation(SAMPLE_SCOPES, "<module>", steps, 6);
    expect(evalIfFalse).toMatchObject({ blockId: "b_if", outcome: "false", label: "False → 否" });

    const evalLoopEnter = computeBranchEvaluation(SAMPLE_SCOPES, "<module>", steps, 0);
    expect(evalLoopEnter).toMatchObject({ blockId: "b_for", outcome: "true" });

    const evalLoopExit = computeBranchEvaluation(SAMPLE_SCOPES, "<module>", steps, 8);
    expect(evalLoopExit).toMatchObject({ blockId: "b_for", outcome: "false" });

    expect(computeBranchEvaluation(SAMPLE_SCOPES, "<module>", steps, 10)).toBeNull();
  });

  it("isPrevStepInsideLoopBody 准确区分循环首次进入与循环体回跳", () => {
    const firstPre = makeStep(0, 1);
    const bodyStep = makeStep(3, 4);
    expect(isPrevStepInsideLoopBody(SAMPLE_SCOPES, "<module>", 2, firstPre)).toBe(false);
    expect(isPrevStepInsideLoopBody(SAMPLE_SCOPES, "<module>", 2, bodyStep)).toBe(true);
    expect(isPrevStepInsideLoopBody(SAMPLE_SCOPES, "<module>", 2, null)).toBe(false);
  });
});
