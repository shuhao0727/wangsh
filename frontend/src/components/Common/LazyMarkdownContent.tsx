import React, { Suspense } from "react";

const MarkdownBody = React.lazy(() => import("./MarkdownBody"));

export interface LazyMarkdownContentProps {
  content: string;
  className?: string;
}

export const LazyMarkdownContent: React.FC<LazyMarkdownContentProps> = ({
  content,
  className,
}) => (
  <Suspense
    fallback={
      <div className="whitespace-pre-wrap break-words text-sm text-text-secondary">
        {content}
      </div>
    }
  >
    <MarkdownBody content={content} className={className} />
  </Suspense>
);

export default LazyMarkdownContent;
