import type { FlowBlock, FlowScope, FlowchartBranchEval, TraceStep } from "../types";

function blockContainsLine(blocks: FlowBlock[], line: number): boolean {
  for (const b of blocks) {
    if (line >= b.line && line <= b.endLine) {
      return true;
    }
  }
  return false;
}

function findBlockByLine(
  blocks: FlowBlock[],
  line: number,
): Extract<FlowBlock, { kind: "branch" | "loop" }> | null {
  for (const b of blocks) {
    if ((b.kind === "branch" || b.kind === "loop") && b.line === line) {
      return b;
    }
    if (b.kind === "branch") {
      const inner = findBlockByLine(b.thenBody, line) ?? findBlockByLine(b.elseBody, line);
      if (inner) return inner;
    } else if (b.kind === "loop") {
      const inner = findBlockByLine(b.body, line);
      if (inner) return inner;
    } else if (b.kind === "try") {
      const inner = findBlockByLine(b.tryBody, line) ?? findBlockByLine(b.handlerBody, line);
      if (inner) return inner;
    }
  }
  return null;
}

function findNextStepInSameFrame(
  steps: TraceStep[],
  stepIndex: number,
  currentStep: TraceStep,
): TraceStep | null {
  const depth = currentStep.frames.length;
  for (let i = stepIndex + 1; i < steps.length; i++) {
    const candidate = steps[i];
    if (candidate.event === "exception") {
      return null;
    }
    if (candidate.frames.length > depth) {
      continue;
    }
    if (
      candidate.frames.length === depth &&
      candidate.funcName === currentStep.funcName &&
      candidate.line === currentStep.line &&
      candidate.event === "line"
    ) {
      continue;
    }
    return candidate;
  }
  return null;
}

/**
 * 基于已录制的 AST 流程结构与 Trace 执行轨迹，判定当前条件判断框将走向「是」还是「否」。
 */
export function computeBranchEvaluation(
  scopes: FlowScope[],
  selectedScopeId: string,
  steps: TraceStep[],
  stepIndex: number,
): FlowchartBranchEval | null {
  if (steps.length === 0 || stepIndex < 0 || stepIndex >= steps.length) {
    return null;
  }
  const currentStep = steps[stepIndex];
  if (currentStep.event === "finish" || currentStep.event === "exception" || currentStep.event === "return") {
    return null;
  }

  const activeScope = scopes.find((s) => s.id === selectedScopeId) ?? scopes[0];
  if (!activeScope) return null;
  if (currentStep.funcName !== activeScope.id) return null;

  const targetBlock = findBlockByLine(activeScope.blocks, currentStep.line);
  if (!targetBlock) return null;

  const nextStep = findNextStepInSameFrame(steps, stepIndex, currentStep);
  if (!nextStep) return null;

  const currentDepth = currentStep.frames.length;
  const stayedInFrame = nextStep.frames.length === currentDepth && nextStep.funcName === currentStep.funcName;

  if (targetBlock.kind === "branch") {
    const enteredThen = stayedInFrame && blockContainsLine(targetBlock.thenBody, nextStep.line);
    return {
      blockId: targetBlock.id,
      line: targetBlock.line,
      outcome: enteredThen ? "true" : "false",
      label: enteredThen ? "True → 是" : "False → 否",
      condition: targetBlock.label,
    };
  }

  const enteredLoopBody = stayedInFrame && blockContainsLine(targetBlock.body, nextStep.line);
  return {
    blockId: targetBlock.id,
    line: targetBlock.line,
    outcome: enteredLoopBody ? "true" : "false",
    label: enteredLoopBody ? "True → 是（进入循环）" : "False → 否（退出循环）",
    condition: targetBlock.label,
  };
}

/**
 * 判断前一步是否位于循环体内部，用于区分 for 循环首次进入与循环步长回跳。
 */
export function isPrevStepInsideLoopBody(
  scopes: FlowScope[],
  selectedScopeId: string,
  loopLine: number,
  prevStep: TraceStep | null,
): boolean {
  if (!prevStep) return false;
  const activeScope = scopes.find((s) => s.id === selectedScopeId) ?? scopes[0];
  if (!activeScope || prevStep.funcName !== activeScope.id) return false;
  const block = findBlockByLine(activeScope.blocks, loopLine);
  if (!block || block.kind !== "loop") return false;
  return blockContainsLine(block.body, prevStep.line);
}
