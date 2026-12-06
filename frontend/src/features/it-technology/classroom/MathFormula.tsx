import React, { useMemo } from "react";
import katex from "katex";
import { cn } from "@/lib/utils";
import { ConceptTipPopover } from "./ClassroomGuidance";

interface MathFormulaProps {
  /** 标准 LaTeX 数学表达式 */
  tex: string;
  /** 是否以居中块级公式展示（默认行内） */
  display?: boolean;
  className?: string;
}

/**
 * 课堂专用 KaTeX 公式渲染组件：复用项目已打包的 katex + katex.min.css，
 * 以真实教材级数学排版展示分式、上下标与希腊字母。
 */
export const MathFormula: React.FC<MathFormulaProps> = ({
  tex,
  display = false,
  className,
}) => {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex, {
        displayMode: display,
        throwOnError: false,
        strict: "ignore",
      });
    } catch {
      return tex;
    }
  }, [tex, display]);

  if (display) {
    return (
      <div
        className={cn(
          "overflow-x-auto py-1 text-center text-[var(--ws-color-text)] [&_.katex]:text-lg sm:[&_.katex]:text-xl",
          className,
        )}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }

  return (
    <span
      className={cn("inline-block align-baseline text-[var(--ws-color-text)]", className)}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

export interface MathSymbolLegendItem {
  tex: string;
  meaning: string;
}

interface MathFormulaCardProps {
  /** 公式名称或白话标题 */
  label: string;
  /** 块级 LaTeX 表达式 */
  tex: string;
  /** 可选：点击弹出的白话解读与符号含义小卡片（默认隐藏，减少页面文字） */
  plainExplain?: string;
  legend?: MathSymbolLegendItem[];
  className?: string;
}

/**
 * 极简教材公式框：页面只呈现标题与 KaTeX 正式排版公式；
 * 学生看不懂字母含义时，点击右上角「符号说明」弹出小卡片即可。
 */
export const MathFormulaCard: React.FC<MathFormulaCardProps> = ({
  label,
  tex,
  plainExplain,
  legend,
  className,
}) => {
  const hasHelp = Boolean(plainExplain) || Boolean(legend && legend.length > 0);
  return (
    <div
      className={cn(
        "space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] border-l-4 border-l-[var(--ws-color-primary)] bg-[var(--ws-color-surface-2)] px-4 py-3",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--ws-color-primary)]">{label}</span>
        {hasHelp && (
          <ConceptTipPopover label="看不懂符号？点我" title={`${label} · 白话解读`} align="right">
            {plainExplain && <p className="m-0 font-medium">{plainExplain}</p>}
            {legend && legend.length > 0 && (
              <ul className="m-0 list-none space-y-1.5 p-0">
                {legend.map((item) => (
                  <li key={item.tex} className="flex items-baseline gap-1.5">
                    <MathFormula tex={item.tex} className="font-semibold text-[var(--ws-color-primary)]" />
                    <span>：{item.meaning}</span>
                  </li>
                ))}
              </ul>
            )}
          </ConceptTipPopover>
        )}
      </div>

      <div className="rounded-lg bg-[var(--ws-color-surface)] px-3 py-2.5">
        <MathFormula tex={tex} display />
      </div>
    </div>
  );
};
