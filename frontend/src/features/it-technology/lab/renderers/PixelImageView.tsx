import React from "react";
import { alphaColor, readCssColor } from "@/lib/cssTokens";
import type { PixelImageViewData } from "../types";

export const PixelImageView: React.FC<{ view: PixelImageViewData }> = ({ view }) => {
  const ink = readCssColor("--ws-color-text");

  return (
    <div className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3.5">
      <div className="mb-3">
        <h4 className="m-0 text-sm font-semibold text-[var(--ws-color-text)]">{view.title}</h4>
        {view.subtitle && (
          <p className="m-0 mt-0.5 text-xs text-[var(--ws-color-text-tertiary)]">{view.subtitle}</p>
        )}
      </div>

      {view.palette && view.palette.length > 0 && (
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {view.palette.map((swatch) => (
            <div
              key={swatch.label + swatch.hex}
              className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2 text-xs"
            >
              <div className="mb-1.5 h-8 w-full rounded" style={{ backgroundColor: swatch.hex }} />
              <div className="font-medium text-[var(--ws-color-text)]">{swatch.label}</div>
              <div className="font-mono tabular-nums text-[var(--ws-color-text-tertiary)]">{swatch.ratio}</div>
            </div>
          ))}
        </div>
      )}

      {view.grids && view.grids.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {view.grids.map((grid) => (
            <div
              key={grid.title}
              className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5"
            >
              <div className="mb-2 text-xs font-semibold text-[var(--ws-color-text)]">{grid.title}</div>
              <div
                className="grid gap-0.5"
                style={{ gridTemplateColumns: `repeat(${Math.max(1, grid.cols)}, minmax(0, 1fr))` }}
              >
                {grid.values.map((v, idx) => (
                  <div
                    key={idx}
                    className="aspect-square rounded-[2px]"
                    style={{ backgroundColor: alphaColor(ink, Math.max(0.04, Math.min(1, v))) }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
