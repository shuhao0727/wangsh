import React, { useMemo } from "react";
import type { ExamOptionItem } from "@/services/it/exam";
import { renderSafeHtml, stripTrailingInlineOptions } from "./utils";

interface ExamStemViewProps {
  stem: string;
  questionType: string;
  options?: ExamOptionItem[];
  onPreviewImage: (src: string) => void;
}

type StemBlock =
  | { kind: "paragraph"; text: string }
  | { kind: "callout"; label: string; text: string }
  | { kind: "steps"; items: Array<{ num: string; text: string }> }
  | { kind: "code"; lines: string[] };

const STEP_LINE_RE = /^[（(](\d+)[)）]\s*(.+)$/;
const CALLOUT_LINE_RE = /^(例如|示例|样例|输入示例|输出示例|注|提示|公式|规则)[：:，,\s]*(.*)$/;
const CODE_LINE_RE =
  /^(?:def |for |while |if |elif |else\s*:|print\s*\(|input\s*\(|import |from |return\b|break\b|continue\b|pass\b|class |[a-zA-Z_][a-zA-Z0-9_[\].,\s]*(?:[+\-*/%]|\/\/)?=\s*[^\u4e00-\u9fff]| {2,}\S)/;

function parseStemBlocks(raw: string, questionType: string): StemBlock[] {
  const lines = (raw || "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trimEnd());

  const blocks: StemBlock[] = [];
  let stepBuf: Array<{ num: string; text: string }> = [];
  let codeBuf: string[] = [];

  const flushSteps = () => {
    if (stepBuf.length > 0) {
      blocks.push({ kind: "steps", items: stepBuf });
      stepBuf = [];
    }
  };
  const flushCode = () => {
    if (codeBuf.length > 0) {
      blocks.push({ kind: "code", lines: codeBuf });
      codeBuf = [];
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushSteps();
      flushCode();
      continue;
    }

    const stepMatch = trimmed.match(STEP_LINE_RE);
    if (
      stepMatch &&
      (questionType === "op_excel" || questionType === "op_access" || questionType === "op_python")
    ) {
      flushCode();
      stepBuf.push({ num: stepMatch[1], text: stepMatch[2] });
      continue;
    }
    flushSteps();

    if ((questionType === "single" || questionType === "composite") && CODE_LINE_RE.test(line)) {
      codeBuf.push(line);
      continue;
    }
    flushCode();

    const calloutMatch = trimmed.match(CALLOUT_LINE_RE);
    if (calloutMatch && !trimmed.includes("<img") && questionType !== "single") {
      const hasColon =
        trimmed.startsWith(calloutMatch[1] + ":") || trimmed.startsWith(calloutMatch[1] + "：");
      blocks.push({
        kind: "callout",
        label: calloutMatch[1],
        text: calloutMatch[2]
          ? calloutMatch[1] + (hasColon ? "：" : "") + calloutMatch[2]
          : trimmed,
      });
      continue;
    }

    blocks.push({ kind: "paragraph", text: trimmed });
  }

  flushSteps();
  flushCode();
  return blocks;
}

const ExamStemView: React.FC<ExamStemViewProps> = ({ stem, questionType, options, onPreviewImage }) => {
  const cleanedStem = useMemo(
    () => (options && options.length >= 2 ? stripTrailingInlineOptions(stem, options) : stem),
    [stem, options],
  );
  const blocks = useMemo(() => parseStemBlocks(cleanedStem, questionType), [cleanedStem, questionType]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.tagName === "IMG") {
      const src = (target as HTMLImageElement).src;
      if (src) onPreviewImage(src);
    }
  };

  const isChoice = questionType === "single";

  return (
    <div className="it-exam-stem space-y-3" onClick={handleClick}>
      {blocks.map((block, idx) => {
        if (block.kind === "code") {
          return (
            <pre key={idx} className="it-exam-stem-code">
              <code>{block.lines.join("\n")}</code>
            </pre>
          );
        }
        if (block.kind === "callout") {
          return (
            <div key={idx} className="it-exam-stem-callout">
              <div
                className="it-exam-rich-html text-sm"
                dangerouslySetInnerHTML={{ __html: renderSafeHtml(block.text) }}
              />
            </div>
          );
        }
        if (block.kind === "steps") {
          return (
            <ol key={idx} className="it-exam-stem-steps">
              {block.items.map((st, sIdx) => (
                <li key={sIdx} className="it-exam-stem-step-item">
                  <span className="it-exam-stem-step-num">{st.num}</span>
                  <div
                    className="it-exam-rich-html min-w-0 flex-1 text-sm"
                    dangerouslySetInnerHTML={{ __html: renderSafeHtml(st.text) }}
                  />
                </li>
              ))}
            </ol>
          );
        }
        return (
          <div
            key={idx}
            className={"it-exam-rich-html " + (isChoice ? "it-exam-stem-lead-choice" : "it-exam-stem-lead")}
            dangerouslySetInnerHTML={{ __html: renderSafeHtml(block.text) }}
          />
        );
      })}
    </div>
  );
};

export default ExamStemView;
