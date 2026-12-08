import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

export interface MarkdownBodyProps {
  content: string;
  className?: string;
}

const MarkdownBody: React.FC<MarkdownBodyProps> = ({ content, className }) => (
  <div
    className={cn(
      "max-w-none break-words text-base leading-7 text-text-base",
      "[&_a]:font-medium [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2",
      "[&_blockquote]:my-2.5 [&_blockquote]:rounded-r-sm [&_blockquote]:border-l-2 [&_blockquote]:border-primary [&_blockquote]:bg-surface [&_blockquote]:px-3 [&_blockquote]:py-1.5 [&_blockquote]:text-text-secondary",
      "[&_code]:rounded [&_code]:bg-[var(--ws-color-surface-3)] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_code]:text-[var(--ws-color-primary-active)]",
      "[&_h1]:mb-2 [&_h1]:mt-3 [&_h1]:text-base [&_h1]:font-medium [&_h1]:leading-snug [&_h1:first-child]:mt-0",
      "[&_h2]:mb-2 [&_h2]:mt-3 [&_h2]:text-base [&_h2]:font-medium [&_h2]:leading-snug [&_h2:first-child]:mt-0",
      "[&_h3]:mb-1.5 [&_h3]:mt-2.5 [&_h3]:text-sm [&_h3]:font-medium [&_h3]:leading-snug [&_h3:first-child]:mt-0",
      "[&_h4]:mb-1.5 [&_h4]:mt-2 [&_h4]:text-sm [&_h4]:font-medium [&_h4]:leading-snug",
      "[&_hr]:my-3 [&_hr]:border-0 [&_hr]:border-t [&_hr]:border-[var(--ws-color-border-secondary)]",
      "[&_li]:my-1 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5",
      "[&_p]:mb-2.5 [&_p:last-child]:mb-0",
      "[&_pre]:my-2.5 [&_pre]:max-w-full [&_pre]:overflow-x-auto [&_pre]:rounded-[var(--ws-radius-sm)] [&_pre]:bg-[var(--ws-color-code-bg)] [&_pre]:px-3.5 [&_pre]:py-3 [&_pre]:font-mono [&_pre]:text-xs [&_pre]:leading-6 [&_pre]:text-[var(--ws-color-code-text)] [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-xs [&_pre_code]:text-inherit",
      "[&_table]:my-2.5 [&_table]:w-full [&_table]:border-collapse [&_table]:text-xs [&_td]:border [&_td]:border-[var(--ws-color-border-secondary)] [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:border [&_th]:border-[var(--ws-color-border-secondary)] [&_th]:bg-surface-2 [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-medium",
      "[&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5",
      className,
    )}
  >
    <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
  </div>
);

export default MarkdownBody;
