/**
 * 将 Markdown 富文本（回答摘要、会话历史预览等）清洗为适合列表单行/双行展示的纯文本。
 * 去除标题井号（# / ####）、代码块围栏、行内反引号、强调符号、引用符号与多余空白。
 */
export function stripMarkdownPreview(raw?: string | null, fallback = ""): string {
  if (!raw) return fallback;
  const cleaned = raw
    // 移除 fenced code block 围栏行（保留代码内容或用空格衔接）
    .replace(/```[^\n]*\n?/g, " ")
    // Markdown 链接 [文本](url) -> 文本；图片 ![alt](url) -> alt
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    // 行首标题井号（# ~ ######）、引用（>）、无序/有序列表标记
    .replace(/^\s{0,3}#{1,6}\s*/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    // 表格分隔线 | --- | --- |
    .replace(/^\s*\|?(?:\s*:?-+:?\s*\|)+\s*$/gm, " ")
    .replace(/\|/g, " ")
    // 去除行内反引号但保留代码中的 * 与 _ 运算符/标识符
    .replace(/`([^`]+)`/g, "$1")
    // 加粗、删除线（避免误伤代码中的单个 * 或 _）
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/`/g, "")
    // 合并所有换行与连续空白
    .replace(/\s+/g, " ")
    .trim();

  return cleaned || fallback;
}
