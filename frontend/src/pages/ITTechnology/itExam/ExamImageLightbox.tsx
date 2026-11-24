import React, { useEffect } from "react";
import { X, ZoomIn } from "lucide-react";

interface ExamImageLightboxProps {
  src: string | null;
  onClose: () => void;
}

const ExamImageLightbox: React.FC<ExamImageLightboxProps> = ({ src, onClose }) => {
  useEffect(() => {
    if (!src) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [src, onClose]);

  if (!src) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="题目图片预览"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] max-w-[92vw] rounded-xl bg-surface p-3 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-center justify-between gap-4 border-b border-border-secondary pb-2 text-xs text-text-secondary">
          <span className="inline-flex items-center gap-1.5 font-medium text-text-base">
            <ZoomIn className="h-3.5 w-3.5 text-primary" />
            高清大图预览（按 Esc 或点击空白处关闭）
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭大图预览"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-text-secondary hover:bg-surface-2 hover:text-text-base"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <img
          src={src}
          alt="题目插图放大预览"
          className="max-h-[78vh] max-w-[86vw] rounded-lg object-contain"
        />
      </div>
    </div>
  );
};

export default ExamImageLightbox;
