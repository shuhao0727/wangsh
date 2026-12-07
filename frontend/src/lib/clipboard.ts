/**
 * 兼容 HTTPS、localhost 及校园机房局域网 HTTP（如 http://192.168.x.x:6608）的剪贴板复制工具。
 */
export async function copyTextSafe(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 回落到隐藏 textarea 方案（兼容非 HTTPS 局域网与部分移动端浏览器）
    }
  }
  if (typeof document === "undefined" || !document.body) return false;

  const prevActive =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const host = prevActive?.closest('[role="dialog"]') ?? document.body;

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  textarea.style.top = "0";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";

  try {
    host.appendChild(textarea);
    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    return Boolean(document.execCommand("copy"));
  } catch {
    return false;
  } finally {
    textarea.remove();
    if (prevActive && prevActive !== textarea && document.contains(prevActive)) {
      try {
        prevActive.focus({ preventScroll: true });
      } catch {
        // ignore focus restore failure
      }
    }
  }
}
