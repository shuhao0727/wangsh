import type { FriendlyPythonError } from "@/lib/python/errorTranslator";

export type TraceValue =
  | {
      kind:
        | "none"
        | "bool"
        | "int"
        | "float"
        | "range"
        | "function"
        | "module"
        | "class"
        | "other";
      repr: string;
      num?: number | null;
    }
  | {
      kind: "str";
      repr: string;
      text: string;
      length: number;
      truncated?: boolean;
    }
  | {
      kind: "ref";
      id: string;
      typeName: string;
    };

export type HeapObject =
  | {
      id: string;
      kind: "list" | "tuple" | "set";
      typeName: string;
      length: number;
      truncated?: boolean;
      items: TraceValue[];
    }
  | {
      id: string;
      kind: "dict" | "instance";
      typeName: string;
      length: number;
      truncated?: boolean;
      entries: Array<[string, TraceValue]>;
    };

export type TraceFrame = {
  name: string;
  line: number;
  locals: Record<string, TraceValue>;
  returnValue?: TraceValue;
  isActive: boolean;
};

export type TraceStepEvent = "call" | "line" | "return" | "exception" | "finish";

export type TraceStep = {
  index: number;
  event: TraceStepEvent;
  line: number;
  funcName: string;
  stdoutOffset: number;
  frames: TraceFrame[];
  heap: Record<string, HeapObject>;
  exceptionMessage?: string;
};

export type TraceResult = {
  ok: boolean;
  needInput?: boolean;
  prompt?: string;
  consumedCount?: number;
  steps: TraceStep[];
  stdout: string;
  stderr: string;
  truncated: boolean;
  truncateReason?: string | null;
  error?: {
    rawType: string;
    rawMessage: string;
    line?: number;
    col?: number;
    traceback?: string;
  } | null;
};

export type FlowBlock =
  | {
      id: string;
      kind: "action";
      line: number;
      endLine: number;
      label: string;
      rawLabel?: string;
      fullLabel: string;
    }
  | {
      id: string;
      kind: "io";
      ioKind: "input" | "output";
      line: number;
      endLine: number;
      label: string;
      rawLabel?: string;
      fullLabel: string;
    }
  | {
      id: string;
      kind: "subroutine";
      callee: string;
      line: number;
      endLine: number;
      label: string;
      rawLabel?: string;
      fullLabel: string;
    }
  | {
      id: string;
      kind: "branch";
      line: number;
      endLine: number;
      label: string;
      rawLabel?: string;
      fullLabel: string;
      thenBody: FlowBlock[];
      elseBody: FlowBlock[];
    }
  | {
      id: string;
      kind: "loop";
      loopKind: "for" | "while";
      line: number;
      endLine: number;
      label: string;
      rawLabel?: string;
      initLabel?: string;
      stepLabel?: string;
      fullLabel: string;
      body: FlowBlock[];
    }
  | {
      id: string;
      kind: "return";
      line: number;
      endLine: number;
      label: string;
      rawLabel?: string;
      fullLabel: string;
    }
  | {
      id: string;
      kind: "jump";
      jumpKind: "break" | "continue";
      line: number;
      endLine: number;
      label: string;
      rawLabel?: string;
      fullLabel: string;
    }
  | {
      id: string;
      kind: "try";
      line: number;
      endLine: number;
      label: string;
      rawLabel?: string;
      fullLabel: string;
      tryBody: FlowBlock[];
      handlerBody: FlowBlock[];
    };

export type FlowchartLabelMode = "textbook" | "code";

export type FlowchartBranchEval = {
  blockId: string;
  line: number;
  outcome: "true" | "false";
  label: string;
  condition: string;
};

export type FlowScope = {
  id: string;
  label: string;
  startLine: number;
  blocks: FlowBlock[];
};

export type SubscriptHint = {
  container: string;
  indexVar: string;
};

export type SyntaxIssue = {
  line: number;
  col: number;
  endLine?: number | null;
  endCol?: number | null;
  message: string;
  rawType?: string;
};

export type AnalyzeResult = {
  ok: boolean;
  syntaxErrors: SyntaxIssue[];
  scopes: FlowScope[];
  subscriptHints: SubscriptHint[];
  truncated: boolean;
};

export type LayoutPreset = "teaching" | "projector" | "coding";
export type VisualizerTab = "memory" | "flowchart" | "split";
export type CurriculumModule =
  | "必修1 · 顺序与解析"
  | "必修1 · 选择结构"
  | "必修1 · 循环与枚举"
  | "选必1 · 字符串与线性表"
  | "选必1 · 函数与经典算法";
export type PythonLabLevel = "入门" | "基础" | "进阶";
export type ExampleKind = "demo" | "debug" | "challenge";

export type SelfCheckCase = {
  id: string;
  label: string;
  stdin: string;
  expectedStdout: string;
};

export type SelfCheckCaseResult = {
  id: string;
  label: string;
  passed: boolean;
  actualStdout: string;
  expectedStdout: string;
  error?: string;
  timedOut?: boolean;
  needMoreInput?: boolean;
};

export type SelfCheckRunResult = {
  ok: boolean;
  compileError?: string;
  passedCount: number;
  totalCount: number;
  results: SelfCheckCaseResult[];
};

export type PythonLabExample = {
  id: string;
  module: CurriculumModule;
  kind: ExampleKind;
  textbookUnit?: string;
  title: string;
  level: PythonLabLevel;
  tags: string[];
  tip: string;
  bugHint?: string;
  solutionHint?: string;
  presetStdin?: string;
  selfCheckCases?: SelfCheckCase[];
  code: string;
};

export type EnginePhase =
  | "idle"
  | "booting"
  | "ready"
  | "running"
  | "tracing"
  | "waiting_input"
  | "error";

export type PendingInputRequest = {
  prompt: string;
  mode: "run" | "trace";
};

export type EngineRunError = FriendlyPythonError;
