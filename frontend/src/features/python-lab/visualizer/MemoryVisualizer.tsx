import type React from "react";
import { useMemo, useState } from "react";
import { ArrowUp, Layers, Link2 } from "lucide-react";
import type { HeapObject, SubscriptHint, TraceFrame, TraceStep, TraceValue } from "../types";
import { formatShortValue } from "./inlineAnnotations";

export interface MemoryVisualizerProps {
  currentStep: TraceStep | null;
  prevStep: TraceStep | null;
  subscriptHints: SubscriptHint[];
  onSelectLine?: (line: number) => void;
}

const COMMON_INDEX_NAMES = new Set([
  "i",
  "j",
  "k",
  "idx",
  "pos",
  "left",
  "right",
  "mid",
  "low",
  "high",
  "l",
  "r",
  "min_idx",
  "max_idx",
  "p",
  "q",
]);

function valueSignature(v: TraceValue | undefined): string {
  if (!v) return "";
  if (v.kind === "ref") return `ref:${v.id}`;
  return `${v.kind}:${v.repr}`;
}

function findPrevFrame(prevStep: TraceStep | null, frameIndex: number, frameName: string): TraceFrame | null {
  if (!prevStep || !prevStep.frames[frameIndex]) return null;
  const candidate = prevStep.frames[frameIndex];
  return candidate.name === frameName ? candidate : null;
}

export const MemoryVisualizer: React.FC<MemoryVisualizerProps> = ({
  currentStep,
  prevStep,
  subscriptHints,
  onSelectLine,
}) => {
  const [manualFrameIdx, setManualFrameIdx] = useState<number | null>(null);

  const frames = currentStep?.frames ?? [];
  const selectedFrameIdx =
    manualFrameIdx !== null && manualFrameIdx >= 0 && manualFrameIdx < frames.length
      ? manualFrameIdx
      : Math.max(0, frames.length - 1);

  const selectedFrame = frames[selectedFrameIdx] ?? null;
  const prevFrame = currentStep
    ? findPrevFrame(prevStep, selectedFrameIdx, selectedFrame?.name ?? "")
    : null;

  // 收集当前步所有可见栈帧里的变量对堆对象的引用映射，用于识别共享引用 (b = a)
  const refOwners = useMemo(() => {
    const map = new Map<string, string[]>();
    if (!currentStep) return map;
    for (const f of currentStep.frames) {
      const scopeLabel = f.name === "<module>" ? "主程序" : f.name;
      for (const [varName, val] of Object.entries(f.locals)) {
        if (val.kind === "ref") {
          const list = map.get(val.id) ?? [];
          list.push(f.name === "<module>" ? varName : `${scopeLabel}.${varName}`);
          map.set(val.id, list);
        }
      }
    }
    return map;
  }, [currentStep]);

  // AST 索引关联映射：container -> Set<indexVar>
  const hintMap = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const h of subscriptHints) {
      const s = m.get(h.container) ?? new Set<string>();
      s.add(h.indexVar);
      m.set(h.container, s);
    }
    return m;
  }, [subscriptHints]);

  // 当前栈帧所有整数变量，用于给列表加指针指示器
  const intLocals = useMemo(() => {
    const res: Array<{ name: string; num: number }> = [];
    if (!selectedFrame) return res;
    for (const [name, val] of Object.entries(selectedFrame.locals)) {
      if (val.kind === "int" && typeof val.num === "number") {
        res.push({ name, num: val.num });
      }
    }
    return res;
  }, [selectedFrame]);

  if (!currentStep) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-text-secondary">
        <Layers className="h-8 w-8 text-[var(--ws-color-primary)] opacity-75" aria-hidden="true" />
        <p className="text-sm font-medium text-text-base">尚未启动可视化单步追踪</p>
        <p className="max-w-sm text-xs text-text-tertiary">
          点击顶部「单步调试」即可从第 1 行逐步查看调用栈帧、变量变化、列表下标指针（如 i / j / mid）与字典内容，并支持随时后退对比。
        </p>
      </div>
    );
  }

  const heap = currentStep.heap;
  const localEntries = selectedFrame ? Object.entries(selectedFrame.locals) : [];
  const scalarLocals = localEntries.filter(([, v]) => v.kind !== "ref");
  const refLocals = localEntries.filter(([, v]) => v.kind === "ref");

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3 text-xs">
      {/* 调用栈帧区 */}
      <section aria-label="调用栈帧">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-xs font-semibold text-text-secondary">
            调用栈（共 {frames.length} 帧）
          </span>
          {selectedFrame?.line ? (
            <button
              type="button"
              onClick={() => onSelectLine?.(selectedFrame.line)}
              className="text-xs text-[var(--ws-color-primary)] hover:underline"
            >
              定位第 {selectedFrame.line} 行
            </button>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {frames.map((frame, idx) => {
            const isSelected = idx === selectedFrameIdx;
            const title = frame.name === "<module>" ? "主程序 <module>" : `${frame.name}()`;
            return (
              <button
                key={`${frame.name}-${idx}`}
                type="button"
                onClick={() => setManualFrameIdx(idx)}
                className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-xs font-medium transition-colors ${
                  isSelected
                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-secondary hover:text-text-base"
                }`}
              >
                <span className="font-mono">{title}</span>
                <span className="rounded-sm bg-[var(--ws-color-surface-2)] px-1 text-xs tabular-nums text-text-tertiary">
                  L{frame.line}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 函数返回值横幅 */}
      {selectedFrame?.returnValue && (
        <div className="flex items-center justify-between rounded-sm border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] px-3 py-2 text-xs text-[var(--ws-color-success)]">
          <span className="font-semibold">函数返回值</span>
          <span className="font-mono font-semibold">
            {formatShortValue(selectedFrame.returnValue, heap)}
          </span>
        </div>
      )}

      {/* 异常横幅 */}
      {currentStep.event === "exception" && currentStep.exceptionMessage && (
        <div className="rounded-sm border border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)] px-3 py-2 font-mono text-xs text-[var(--ws-color-error)]">
          {currentStep.exceptionMessage}
        </div>
      )}

      {/* 栈帧局部变量（标量与短字符串） */}
      <section aria-label="局部变量">
        <h3 className="mb-1.5 text-xs font-semibold text-text-secondary">变量面板</h3>
        {localEntries.length === 0 ? (
          <div className="rounded-sm border border-dashed border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs text-text-tertiary">
            当前作用域暂无变量
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {scalarLocals.map(([name, val]) => {
              if (val.kind === "ref") return null;
              const prevVal = prevFrame?.locals[name];
              const changed =
                prevStep !== null && valueSignature(prevVal) !== valueSignature(val);
              return (
                <div
                  key={name}
                  data-var-name={name}
                  data-var-changed={changed ? "true" : "false"}
                  className={`flex items-center gap-2 rounded-sm border px-2.5 py-1.5 font-mono text-xs transition-colors ${
                    changed
                      ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-muted)] text-[var(--ws-color-primary)]"
                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-base"
                  }`}
                >
                  <span className="font-semibold">{name}</span>
                  <span className="text-text-tertiary">=</span>
                  <span className="break-all font-medium">{val.repr}</span>
                  {val.kind === "str" && val.text.length > 0 && val.text.length <= 16 && (
                    <span className="text-xs text-text-tertiary">({val.length}字)</span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 堆数据结构可视化（列表指针 / 字典 / 集合 / 实例） */}
      {refLocals.length > 0 && (
        <section aria-label="数据结构可视化" className="flex flex-col gap-3">
          <h3 className="text-xs font-semibold text-text-secondary">数据结构与内存引用</h3>
          {refLocals.map(([varName, val]) => {
            if (val.kind !== "ref") return null;
            const obj: HeapObject | undefined = heap[val.id];
            if (!obj) return null;

            const prevObj = prevStep?.heap[val.id];
            const owners = refOwners.get(val.id) ?? [];
            const isShared = owners.length > 1;

            // 计算该列表/元组对应的活跃指针（如 i/j/mid/left/right）
            const matchingHints = hintMap.get(varName);
            const activePointers =
              obj.kind === "list" || obj.kind === "tuple"
                ? intLocals.filter(
                    (iv) =>
                      (matchingHints?.has(iv.name) || COMMON_INDEX_NAMES.has(iv.name)) &&
                      iv.num >= -1 &&
                      iv.num <= obj.length,
                  )
                : [];

            return (
              <div
                key={`${varName}-${obj.id}`}
                data-heap-var={varName}
                className="rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] p-2.5"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-text-base">
                      {varName}
                    </span>
                    <span className="rounded-sm bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 font-mono text-xs text-text-secondary">
                      {obj.typeName} · {obj.length} 项
                    </span>
                    <span className="font-mono text-xs text-text-tertiary">#{obj.id.slice(-4)}</span>
                  </div>
                  {isShared && (
                    <span
                      title={`多个变量指向同一内存对象：${owners.join(", ")}`}
                      className="inline-flex items-center gap-1 rounded-sm bg-[var(--ws-color-warning-soft)] px-2 py-0.5 text-xs font-medium text-[var(--ws-color-warning)]"
                    >
                      <Link2 className="h-3 w-3" aria-hidden="true" />
                      共享引用：{owners.join(" / ")}
                    </span>
                  )}
                </div>

                {(obj.kind === "list" || obj.kind === "tuple") && (
                  <div className="overflow-x-auto pb-1">
                    {obj.items.length === 0 ? (
                      <div className="text-xs text-text-tertiary">空列表 []</div>
                    ) : (
                      <div className="inline-flex items-start gap-1">
                        {obj.items.map((item, idx) => {
                          const prevItem =
                            prevObj && (prevObj.kind === "list" || prevObj.kind === "tuple")
                              ? prevObj.items[idx]
                              : undefined;
                          const cellChanged =
                            prevObj !== undefined &&
                            valueSignature(prevItem) !== valueSignature(item);
                          const cellPointers = activePointers.filter((p) => p.num === idx);

                          return (
                            <div
                              key={idx}
                              data-list-cell={`${varName}[${idx}]`}
                              className="flex min-w-10 flex-col items-center"
                            >
                              <span className="mb-0.5 font-mono text-xs tabular-nums text-text-tertiary">
                                [{idx}]
                              </span>
                              <div
                                className={`flex h-9 min-w-10 items-center justify-center rounded-sm border px-2 font-mono text-xs font-semibold transition-colors ${
                                  cellChanged
                                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-muted)] text-[var(--ws-color-primary)]"
                                    : cellPointers.length > 0
                                      ? "border-[var(--ws-color-info)] bg-[var(--ws-color-info-soft)] text-text-base"
                                      : "border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] text-text-base"
                                }`}
                              >
                                {formatShortValue(item, heap)}
                              </div>
                              {cellPointers.length > 0 && (
                                <div className="mt-1 flex flex-col items-center gap-0.5">
                                  {cellPointers.map((ptr) => (
                                    <span
                                      key={ptr.name}
                                      data-index-pointer={`${varName}:${ptr.name}=${ptr.num}`}
                                      className="inline-flex items-center gap-0.5 rounded-sm bg-[var(--ws-color-info)] px-1.5 py-0.5 font-mono text-xs font-medium text-white"
                                    >
                                      <ArrowUp className="h-3 w-3" aria-hidden="true" />
                                      {ptr.name}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                        {activePointers
                          .filter((p) => p.num < 0 || p.num >= obj.items.length)
                          .map((p) => (
                            <div
                              key={`oob-${p.name}`}
                              className="ml-2 flex flex-col items-center self-center rounded-sm border border-dashed border-[var(--ws-color-warning)] bg-[var(--ws-color-warning-soft)] px-2 py-1 font-mono text-xs text-[var(--ws-color-warning)]"
                            >
                              {p.name}={p.num}
                            </div>
                          ))}
                      </div>
                    )}
                    {obj.truncated && (
                      <div className="mt-1 text-xs text-text-tertiary">
                        已截断展示前 50 项（共 {obj.length} 项）
                      </div>
                    )}
                  </div>
                )}

                {(obj.kind === "dict" || obj.kind === "instance") && (
                  <div className="overflow-x-auto">
                    {obj.entries.length === 0 ? (
                      <div className="text-xs text-text-tertiary">空字典 {"{}"}</div>
                    ) : (
                      <table className="w-full border-collapse font-mono text-xs">
                        <tbody>
                          {obj.entries.map(([k, v]) => {
                            const prevEntry =
                              prevObj && (prevObj.kind === "dict" || prevObj.kind === "instance")
                                ? prevObj.entries.find(([pk]) => pk === k)?.[1]
                                : undefined;
                            const rowChanged =
                              prevObj !== undefined &&
                              valueSignature(prevEntry) !== valueSignature(v);
                            return (
                              <tr
                                key={k}
                                className={`border-t border-[var(--ws-color-border-secondary)] ${
                                  rowChanged ? "bg-[var(--ws-color-primary-soft)]" : ""
                                }`}
                              >
                                <td className="w-1/3 py-1 pr-2 font-semibold text-[var(--ws-color-primary)]">
                                  {k}
                                </td>
                                <td className="py-1 text-text-base">{formatShortValue(v, heap)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}

                {obj.kind === "set" && (
                  <div className="flex flex-wrap gap-1.5">
                    {obj.items.length === 0 ? (
                      <span className="text-xs text-text-tertiary">空集合 set()</span>
                    ) : (
                      obj.items.map((item, idx) => (
                        <span
                          key={idx}
                          className="rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-mono text-xs text-text-base"
                        >
                          {formatShortValue(item, heap)}
                        </span>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
};
