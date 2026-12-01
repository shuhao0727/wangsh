import React from "react";
import { alphaColor, readCssColor } from "@/lib/cssTokens";
import type { HeatmapTreeViewData } from "../types";

export const HeatmapTreeView: React.FC<{ view: HeatmapTreeViewData }> = ({ view }) => {
  const primary = readCssColor("--ws-color-primary");

  return (
    <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3.5">
      <div className="mb-3">
        <h4 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">{view.title}</h4>
        {view.subtitle && (
          <p className="m-0 mt-0.5 text-xs text-[var(--ws-color-text-tertiary)]">{view.subtitle}</p>
        )}
      </div>

      {view.mode === "heatmap" && view.values && view.rowLabels && view.colLabels ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr>
                <th className="border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-1.5 text-left text-[var(--ws-color-text-secondary)]">
                  词 / 维度
                </th>
                {view.colLabels.map((col) => (
                  <th
                    key={col}
                    className="border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-1.5 text-center font-medium text-[var(--ws-color-text)]"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.rowLabels.map((row, rIdx) => (
                <tr key={row}>
                  <td className="border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-1.5 font-medium text-[var(--ws-color-text)]">
                    {row}
                  </td>
                  {(view.values?.[rIdx] ?? []).map((val, cIdx) => {
                    const alpha = Math.max(0.06, Math.min(0.85, Math.abs(val)));
                    return (
                      <td
                        key={cIdx}
                        className="border border-[var(--ws-color-border-secondary)] px-2 py-1.5 text-center font-mono tabular-nums text-[var(--ws-color-text)]"
                        style={{ backgroundColor: alphaColor(primary, alpha) }}
                      >
                        {val.toFixed(2)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-1.5">
          {(view.treeNodes ?? []).map((node) => (
            <div
              key={node.id}
              className="flex items-center justify-between gap-2 rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs"
              style={{ marginLeft: Math.min(node.depth, 5) * 18 }}
            >
              <span className="font-semibold text-[var(--ws-color-text)]">{node.label}</span>
              {node.detail && (
                <span className="font-mono tabular-nums text-[var(--ws-color-text-secondary)]">
                  {node.detail}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
