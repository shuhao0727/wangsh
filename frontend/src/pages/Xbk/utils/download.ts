/**
 * XBK 文件名清洗与安全 Blob 下载辅助工具。
 *
 * 延迟释放 Object URL，避免 Safari/Firefox 在浏览器读取流之前过早回收导致下载空文件或中断。
 */

const ILLEGAL_FILENAME_CHARS_RE = /[\\/:*?"<>|\p{Cc}]+/gu;

export function sanitizeFilenameSegment(value: string): string {
  return value.replace(ILLEGAL_FILENAME_CHARS_RE, "_").trim();
}

export function extractContentDispositionFilename(
  header: unknown,
): string | null {
  if (typeof header !== "string" || !header) return null;
  const starMatch = header.match(/filename\*=UTF-8''([^;\r\n]+)/i);
  if (starMatch?.[1]) {
    try {
      const decoded = decodeURIComponent(starMatch[1].trim());
      const cleaned = sanitizeFilenameSegment(decoded);
      if (cleaned) return cleaned;
    } catch {
      // ignore malformed UTF-8 percent encoding
    }
  }
  const plainMatch = header.match(/filename="?([^";\r\n]+)"?/i);
  if (plainMatch?.[1]) {
    const cleaned = sanitizeFilenameSegment(plainMatch[1].trim());
    if (cleaned) return cleaned;
  }
  return null;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const safeName = sanitizeFilenameSegment(filename) || "xbk_export.xlsx";
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = safeName;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => {
    window.URL.revokeObjectURL(url);
  }, 1000);
}
