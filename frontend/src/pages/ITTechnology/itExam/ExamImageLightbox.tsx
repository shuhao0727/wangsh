import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { X, ZoomIn } from "lucide-react";

interface ExamImageLightboxProps {
  src: string | null;
  onClose: () => void;
}

const ExamImageLightbox: React.FC<ExamImageLightboxProps> = ({ src, onClose }) => {
  useEffect(() => {
    if (!src) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [src, onClose]);

  if (!src || typeof document === "undefined") return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="题目图片预览"
      className="pointer-events-auto fixed inset-0 z-[var(--ws-z-tooltip)] flex items-center justify-center bg-[var(--ws-color-overlay)] p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] max-w-[92vw] rounded-md border border-[var(--ws-color-border-secondary)] bg-surface p-3 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-center justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] pb-2 text-xs text-text-secondary">
          <span className="inline-flex items-center gap-1.5 font-medium text-text-base">
            <ZoomIn className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            高清大图预览（按 Esc 或点击空白处关闭）
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭大图预览"
            className="inline-flex h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] items-center justify-center rounded-sm text-text-secondary transition-colors hover:bg-surface-2 hover:text-text-base"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <img
          src={src}
          alt="题目插图放大预览"
          className="max-h-[78vh] max-w-[86vw] rounded-sm object-contain"
        />
      </div>
    </div>,
    document.body,
  );
};

export default ExamImageLightbox;
