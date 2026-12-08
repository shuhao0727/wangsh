import type { HeapObject, TraceStep, TraceValue } from "../types";

export function formatShortValue(val: TraceValue, heap: Record<string, HeapObject>): string {
  if (val.kind !== "ref") {
    return val.repr;
  }
  const obj = heap[val.id];
  if (!obj) return `<${val.typeName}>`;
  if (obj.kind === "list" || obj.kind === "tuple") {
    const open = obj.kind === "list" ? "[" : "(";
    const close = obj.kind === "list" ? "]" : ")";
    const preview = obj.items
      .slice(0, 5)
      .map((item) => (item.kind === "ref" ? `[…]` : item.repr))
      .join(", ");
    const suffix = obj.length > 5 ? `, …(${obj.length})` : "";
    return `${open}${preview}${suffix}${close}`;
  }
  if (obj.kind === "dict") {
    const preview = obj.entries
      .slice(0, 3)
      .map(([k, v]) => `${k}: ${v.kind === "ref" ? "{…}" : v.repr}`)
      .join(", ");
    const suffix = obj.length > 3 ? `, …(${obj.length})` : "";
    return `{${preview}${suffix}}`;
  }
  if (obj.kind === "set") {
    const preview = obj.items
      .slice(0, 4)
      .map((item) => (item.kind === "ref" ? "{…}" : item.repr))
      .join(", ");
    return `{${preview}${obj.length > 4 ? ", …" : ""}}`;
  }
  return `<${obj.typeName}>`;
}

/**
 * 为当前执行行提取行尾变量内联微标（仅保留本行出现过的变量，最多 3 个）。
 */
export function buildInlineVariableAnnotations(
  step: TraceStep | null,
  code: string,
): Array<{ line: number; text: string }> {
  if (!step || !step.line || step.frames.length === 0) return [];
  const activeFrame = step.frames[step.frames.length - 1];
  const entries = Object.entries(activeFrame.locals);
  if (entries.length === 0) return [];

  const lines = code.split(/\r?\n/);
  const lineText = lines[step.line - 1] || "";

  const matched: string[] = [];
  for (const [name, val] of entries) {
    if (matched.length >= 3) break;
    const idRegex = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
    if (idRegex.test(lineText)) {
      const formatted = formatShortValue(val, step.heap);
      matched.push(`${name}=${formatted.length > 22 ? formatted.slice(0, 21) + "…" : formatted}`);
    }
  }

  if (matched.length === 0 && step.event === "return" && activeFrame.returnValue) {
    const retText = formatShortValue(activeFrame.returnValue, step.heap);
    matched.push(`return → ${retText}`);
  }

  if (matched.length === 0) return [];
  const summary = matched.join(", ");
  return [{ line: step.line, text: summary.length > 56 ? summary.slice(0, 55) + "…" : summary }];
}
