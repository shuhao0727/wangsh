import React from "react";
import DOMPurify from "dompurify";
import { FileText } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { toScopedCss } from "@utils/scopedCss";

type Props = {
  content: string;
  scopeId: string;
  styleCss?: string | null;
  customCss?: string | null;
};

export default function ArticlePreviewContent({ content, scopeId, styleCss, customCss }: Props) {
  if (!content || content.trim() === "") {
    return (
      <div className="flex h-full min-h-[14rem] flex-col items-center justify-center px-6 text-center">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg border border-border-secondary bg-[var(--ws-color-workspace-muted)] text-text-tertiary">
          <FileText className="h-5 w-5" />
        </div>
        <span className="text-sm font-medium text-text-secondary">
          开始输入内容，预览将在此处显示
        </span>
        <span className="mt-1.5 text-xs text-text-tertiary">
          支持 Markdown 语法：标题、列表、表格、代码块与链接
        </span>
      </div>
    );
  }

  const combinedCss = `${styleCss || ""}\n${customCss || ""}`;
  const scopedCss = combinedCss.trim()
    ? toScopedCss(combinedCss, `.ws-markdown[data-article-scope="${scopeId}"]`)
    : "";

  return (
    <div className="ws-markdown flex-1 min-h-0" data-article-scope={scopeId}>
      {scopedCss ? (
        <style
          dangerouslySetInnerHTML={{
            __html: DOMPurify.sanitize(scopedCss, { FORCE_BODY: true }),
          }}
        />
      ) : null}
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
    </div>
  );
}
