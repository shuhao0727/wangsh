import DOMPurify from "dompurify";
import type {
  AttemptDetailResponse,
  ExamAnswerValue,
  ExamOptionItem,
  ExamQuestionPublic,
  ExamSubQuestion,
  QuestionGradeResult,
  SubmitAttemptResponse,
} from "@/services/it/exam";

export const BLANK_MARKERS = ["①", "②", "③", "④", "⑤"] as const;

const FENCED_CODE_RE = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
const INLINE_CODE_RE = /`([^`\n]+)`/g;
const FILENAME_HIGHLIGHT_RE = /[“"]([^”"\n]{1,60}\.(?:xlsx|xls|accdb|mdb|py|zip))[”"]/gi;

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function renderSafeHtml(raw: string): string {
  const placeholders: string[] = [];
  const stash = (html: string) => {
    const token = "@@ITEXAM_TOKEN_" + placeholders.length + "@@";
    placeholders.push(html);
    return token;
  };

  let src = (raw || "").replace(/\r\n/g, "\n");

  // 1. 先保护多行代码块与行内代码，防止其中的 **、-、# 等符号被 Markdown 规则误伤（如 Python 幂运算 **）
  src = src.replace(FENCED_CODE_RE, (_m, _lang: string, body: string) => {
    const trimmed = body.replace(/\n$/, "");
    return stash("<pre class='it-exam-md-code'><code>" + escapeHtmlText(trimmed) + "</code></pre>");
  });
  src = src.replace(INLINE_CODE_RE, (_m, body: string) => {
    return stash("<code class='it-exam-inline-code'>" + escapeHtmlText(body) + "</code>");
  });

  // 2. 格式化标题、分条列表、示例引用框、加粗与文件名高亮
  let formatted = src
    .replace(/^###\s+(.*)$/gm, "<div class='it-exam-heading-inline'>$1</div>")
    .replace(
      /^>\s*(?:例[：:]\s*)(.*)$/gm,
      "<div class='it-exam-example-box'><span class='it-exam-example-badge'>例</span><div class='min-w-0 flex-1'>$1</div></div>",
    )
    .replace(/^>\s+(.*)$/gm, "<div class='it-exam-example-box'><div class='min-w-0 flex-1'>$1</div></div>")
    .replace(/^-\s+(.*)$/gm, "<div class='it-exam-bullet-item'>$1</div>")
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(FILENAME_HIGHLIGHT_RE, "“<code class='it-exam-inline-code'>$1</code>”")
    .replace(/<\/div>\n+/g, "</div>")
    .replace(/@@ITEXAM_TOKEN_(\d+)@@\n+/g, (m, idxStr) => {
      const h = placeholders[Number(idxStr)] || "";
      return h.startsWith("<pre") ? "@@ITEXAM_TOKEN_" + idxStr + "@@" : m;
    })
    .replace(/\n{2,}/g, "<br/>")
    .replace(/\n/g, "<br/>");

  // 3. 还原代码块与行内代码
  formatted = formatted.replace(/@@ITEXAM_TOKEN_(\d+)@@/g, (_m, idxStr) => placeholders[Number(idxStr)] || "");

  return DOMPurify.sanitize(formatted, {
    ADD_ATTR: ["class"],
  });
}

export function formatTimer(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const mm = String(Math.floor(sec / 60)).padStart(2, "0");
  const ss = String(sec % 60).padStart(2, "0");
  return mm + ":" + ss;
}

export function formatExamTimestamp(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDurationLabel(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  if (mins === 0) return rem + " 秒";
  return mins + " 分 " + rem + " 秒";
}

export function formatLocalDateTime(iso?: string | null): string {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return iso.slice(0, 16).replace("T", " ");
  }
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  const hh = String(dt.getHours()).padStart(2, "0");
  const mi = String(dt.getMinutes()).padStart(2, "0");
  return yyyy + "-" + mm + "-" + dd + " " + hh + ":" + mi;
}

const HTML_ENTITY_DECODE_MAP: Record<string, string> = {
  "&nbsp;": " ",
  "&lt;": "<",
  "&gt;": ">",
  "&amp;": "&",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
};

const CJK_PUNCT_MAP: Record<string, string> = {
  "。": ".",
  "、": ",",
  "“": '"',
  "”": '"',
  "‘": "'",
  "’": "'",
  "—": "-",
  "–": "-",
};

function normalizeComparableChar(ch: string): string {
  const code = ch.charCodeAt(0);
  if (code >= 0xff01 && code <= 0xff5e) {
    return String.fromCharCode(code - 0xfee0).toLowerCase();
  }
  if (ch in CJK_PUNCT_MAP) {
    return CJK_PUNCT_MAP[ch];
  }
  return ch.toLowerCase();
}

function decodeCommonHtmlEntities(raw: string): string {
  return raw.replace(/&(?:nbsp|lt|gt|amp|quot|#39|apos);/gi, (m) => {
    return HTML_ENTITY_DECODE_MAP[m.toLowerCase()] ?? m;
  });
}

function stripPairedInlineMarkdown(raw: string): string {
  return raw
    .replace(/`([^`\n]+?)`/g, "$1")
    .replace(/\*\*(?!\s)([^*\n]+?)(?<!\s)\*\*/g, "$1");
}

function normalizeOptionComparableText(raw: string): string {
  const withImgSentinel = (raw || "").replace(/<img\b[^>]*>/gi, "@@IMG@@");
  const withoutTags = withImgSentinel
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(?:p|div|li|tr)>/gi, " ")
    .replace(/<\/?[a-z][a-z0-9]*(?:\s[^>]*)?>/gi, "");
  const plain = stripPairedInlineMarkdown(decodeCommonHtmlEntities(withoutTags));

  let norm = "";
  for (let i = 0; i < plain.length; i += 1) {
    const ch = plain[i];
    if (/\s|\u3000/.test(ch)) continue;
    norm += normalizeComparableChar(ch);
  }
  const trimmedPunct = norm.replace(/[,.;:]+$/, "");
  return trimmedPunct.length > 0 ? trimmedPunct : norm;
}

function stripLeadingOptionLabel(text: string, upperLabel: string): string {
  const trimmed = (text || "").trim();
  const fullwidthLabel = String.fromCharCode(upperLabel.charCodeAt(0) + 0xfee0);
  const re = new RegExp(
    "^(?:[（(]\\s*[" +
      upperLabel +
      fullwidthLabel +
      "]\\s*[）)][\\s.．、:：]*|[" +
      upperLabel +
      fullwidthLabel +
      "][ \\t\\u3000]*[.．、:：)）][\\s\\u3000]*)",
    "i",
  );
  const stripped = trimmed.replace(re, "").trim();
  return stripped.length > 0 ? stripped : trimmed;
}

function matchOptionMarkerAt(
  plain: string,
  pos: number,
  upperLabel: string,
  requireBoundaryBeforeWhitespaceForm: boolean,
  allowZeroSepBeforePunctForm: boolean,
): { nextPos: number } | null {
  const rest = plain.slice(pos);
  const fullwidthLabel = String.fromCharCode(upperLabel.charCodeAt(0) + 0xfee0);
  const cls = "[" + upperLabel + fullwidthLabel + "]";

  // Form 1: (A) / （A）
  const parenRe = new RegExp("^[（(][ \\t\\u3000]*" + cls + "[ \\t\\u3000]*[）)][ \\t\\u3000]*[.．、:：]?[ \\t\\u3000]*", "i");
  const parenMatch = rest.match(parenRe);
  if (parenMatch) {
    return { nextPos: pos + parenMatch[0].length };
  }

  // Form 2: A. / A． / A、 / A: / A： / A) / A）
  const punctRe = new RegExp("^" + cls + "[ \\t\\u3000]*[.．、:：)）][ \\t\\u3000]*", "i");
  const punctMatch = rest.match(punctRe);
  if (punctMatch) {
    if (!allowZeroSepBeforePunctForm && pos > 0 && /[A-Za-z0-9_]/.test(plain[pos - 1])) {
      return null;
    }
    return { nextPos: pos + punctMatch[0].length };
  }

  // Form 3: A <space> (whitespace-separated inline option)
  const spaceRe = new RegExp("^" + cls + "[ \\t\\u3000]+", "i");
  const spaceMatch = rest.match(spaceRe);
  if (spaceMatch) {
    if (requireBoundaryBeforeWhitespaceForm) {
      return null;
    }
    return { nextPos: pos + spaceMatch[0].length };
  }

  return null;
}

function matchesTrailingInlineOptionSequence(
  plainTail: string,
  parsedOptions: Array<{ label: string; expectedNorm: string }>,
  expectClosingParen: boolean,
): boolean {
  const normalizedTail = stripPairedInlineMarkdown(plainTail);
  let pos = 0;

  while (pos < normalizedTail.length && /[\s\u3000]/.test(normalizedTail[pos])) {
    pos += 1;
  }

  for (let i = 0; i < parsedOptions.length; i += 1) {
    let hadSep = i === 0;
    if (i > 0) {
      const beforeSep = pos;
      while (pos < normalizedTail.length && /[\s\u3000,.;:，。；：、/|]/.test(normalizedTail[pos])) {
        pos += 1;
      }
      hadSep = pos > beforeSep;
    }

    const prevCharIsAsciiWord = pos > 0 && /[A-Za-z0-9_]/.test(normalizedTail[pos - 1]);
    const marker = matchOptionMarkerAt(
      normalizedTail,
      pos,
      parsedOptions[i].label,
      i > 0 && !hadSep,
      !prevCharIsAsciiWord,
    );
    if (!marker) return false;
    pos = marker.nextPos;

    const expected = parsedOptions[i].expectedNorm;
    let j = 0;
    while (j < expected.length) {
      while (pos < normalizedTail.length && /[\s\u3000]/.test(normalizedTail[pos])) {
        pos += 1;
      }
      if (pos >= normalizedTail.length) return false;
      if (normalizeComparableChar(normalizedTail[pos]) !== expected[j]) {
        return false;
      }
      pos += 1;
      j += 1;
    }

    // Consume optional trailing punctuation attached directly to this option item
    while (pos < normalizedTail.length && /[,.;:，。；：、]/.test(normalizedTail[pos])) {
      pos += 1;
    }
  }

  while (pos < normalizedTail.length && /[\s\u3000,.;:，。；：、!！]/.test(normalizedTail[pos])) {
    pos += 1;
  }

  if (expectClosingParen && pos < normalizedTail.length && (normalizedTail[pos] === ")" || normalizedTail[pos] === "）")) {
    pos += 1;
    while (pos < normalizedTail.length && /[\s\u3000。.;；!！]/.test(normalizedTail[pos])) {
      pos += 1;
    }
  }

  return pos === normalizedTail.length;
}

function hasVisibleStemContent(raw: string): boolean {
  if (/<img\b/i.test(raw)) return true;
  const plain = decodeCommonHtmlEntities(raw.replace(/<[^>]+>/g, "")).replace(/[\s\u3000]+/g, "");
  return plain.length > 0;
}

/**
 * 当题干下方已渲染结构化 options（>= 2 个，如 A/B/C/D）时，
 * 若题干末尾段落或尾行依次包含与结构化选项 label + 文本相匹配的内联选项列表，
 * 则安全剥离该重复尾段；否则保持原题干不变，避免误删正文正常提及的 A/B 方案或图示。
 */
export function stripTrailingInlineOptions(
  stem: string,
  options?: ExamOptionItem[] | null,
): string {
  const raw = stem || "";
  if (!raw.trim() || !Array.isArray(options) || options.length < 2) {
    return raw;
  }

  const parsedOptions: Array<{ label: string; expectedNorm: string }> = [];
  for (const opt of options) {
    const label = String(opt?.label ?? "").trim().toUpperCase();
    if (!/^[A-Z]$/.test(label)) return raw;
    const strippedText = stripLeadingOptionLabel(String(opt?.text ?? ""), label);
    const expectedNorm = normalizeOptionComparableText(strippedText);
    if (!expectedNorm || expectedNorm.includes("@@img@@")) {
      return raw;
    }
    parsedOptions.push({ label, expectedNorm });
  }

  const firstLabel = parsedOptions[0].label;
  const firstFullwidth = String.fromCharCode(firstLabel.charCodeAt(0) + 0xfee0);
  const candidateRe = new RegExp("[" + firstLabel + firstFullwidth + "]", "gi");

  const candidateIndices: number[] = [];
  let match: RegExpExecArray | null;
  while ((match = candidateRe.exec(raw)) !== null) {
    const idx = match.index;
    if (idx > 0 && /[A-Za-z0-9_]/.test(raw[idx - 1])) continue;
    candidateIndices.push(idx);
  }

  // 从后向前优先尝试，避免题干正文前段恰好出现同名选项词干扰尾部剥离
  for (let c = candidateIndices.length - 1; c >= 0; c -= 1) {
    let startIdx = candidateIndices[c];

    // 若首个选项采用 (A) 或 （A） 形式，将起点回退到左括号之前
    const beforeCharIdx = (() => {
      let k = startIdx - 1;
      while (k >= 0 && /[ \t\u3000]/.test(raw[k])) k -= 1;
      return k;
    })();
    if (beforeCharIdx >= 0 && (raw[beforeCharIdx] === "(" || raw[beforeCharIdx] === "（")) {
      const afterLabelMatch = raw.slice(startIdx + 1).match(/^[ \t\u3000]*[）)]/);
      if (afterLabelMatch) {
        startIdx = beforeCharIdx;
      }
    }

    // 若起点紧贴包裹行内标签（如 <b>A.</b> / <strong>A.</strong>）或成对 Markdown 加粗 **A.**，一并回退
    let cutIdx = startIdx;
    while (true) {
      const prefixSlice = raw.slice(0, cutIdx);
      const inlineOpen = prefixSlice.match(/<(?:strong|b|span|em|i|font)(?:\s[^>]*)?>$/i);
      if (inlineOpen) {
        cutIdx -= inlineOpen[0].length;
        continue;
      }
      if (prefixSlice.endsWith("**") && raw.slice(cutIdx).includes("**")) {
        cutIdx -= 2;
        continue;
      }
      break;
    }

    // 检查整个内联选项列表是否被一对括号完整包裹，如 “（A.柱状图 B.折线图）”
    let wrappedOpenParen: "(" | "（" | null = null;
    let wrappedCutIdx = cutIdx;
    {
      let k = cutIdx - 1;
      while (k >= 0 && /[ \t\u3000]/.test(raw[k])) k -= 1;
      if (k >= 0 && (raw[k] === "(" || raw[k] === "（")) {
        wrappedOpenParen = raw[k] as "(" | "（";
        wrappedCutIdx = k;
      }
    }

    const tail = raw.slice(cutIdx);
    // 尾部若包含图片则绝不误删
    if (/<img\b/i.test(tail)) continue;

    const plainTail = decodeCommonHtmlEntities(
      tail
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/(?:p|div|li|tr)>/gi, "\n")
        .replace(/<\/?[a-z][a-z0-9]*(?:\s[^>]*)?>/gi, ""),
    );

    const matchedPlain = matchesTrailingInlineOptionSequence(plainTail, parsedOptions, false);
    const matchedWrapped =
      !matchedPlain && wrappedOpenParen !== null
        ? matchesTrailingInlineOptionSequence(plainTail, parsedOptions, true)
        : false;

    if (!matchedPlain && !matchedWrapped) {
      continue;
    }

    let prefix = raw.slice(0, matchedWrapped ? wrappedCutIdx : cutIdx);

    // 若被整对括号包裹且前缀尚未以括号/标点收尾（例如 “最合适的是（A.柱状图 B.折线图）。”），保留空括号占位与句末标点
    if (matchedWrapped && wrappedOpenParen) {
      const trimmedPrefix = prefix.trimEnd();
      const alreadyTerminated = /[（ ）()。.？?：:；;]$/.test(trimmedPrefix);
      if (!alreadyTerminated) {
        const trailingEndPunct = plainTail.trimEnd().match(/[）)]([。.？?!！])$/)?.[1] ?? "";
        prefix = trimmedPrefix + (wrappedOpenParen === "（" ? "（ ）" : "( )") + trailingEndPunct;
      }
    }

    // 平衡尾段被剥离的块级闭合标签（如 <p>题干<br/>A.a B.b</p> vs <p>题干</p><p>A.a B.b</p>）
    const tailClosingBlock = tail.match(/<\/(p|div)>\s*$/i);
    prefix = prefix.replace(/(?:<br\s*\/?>|\s|\u3000|&nbsp;)+$/gi, "");

    if (tailClosingBlock) {
      const tagName = tailClosingBlock[1].toLowerCase();
      const openBlockRe = new RegExp("<" + tagName + "(?:\\s[^>]*)?>(?:\\s|\\u3000|&nbsp;)*$", "i");
      if (openBlockRe.test(prefix)) {
        prefix = prefix.replace(openBlockRe, "").replace(/(?:<br\s*\/?>|\s|\u3000|&nbsp;)+$/gi, "");
      } else {
        const tailOpenCount = (tail.match(new RegExp("<" + tagName + "(?:\\s|>)", "gi")) || []).length;
        const tailCloseCount = (tail.match(new RegExp("<\\/" + tagName + ">", "gi")) || []).length;
        if (tailCloseCount > tailOpenCount) {
          prefix = prefix + "</" + tagName + ">";
        }
      }
    }

    const cleaned = prefix.trimEnd();
    if (!hasVisibleStemContent(cleaned)) {
      return raw;
    }
    return cleaned;
  }

  return raw;
}

export function getChoiceOptions(question: ExamQuestionPublic): ExamOptionItem[] {
  if (!Array.isArray(question.options_json)) return [];
  return question.options_json.filter(
    (item): item is ExamOptionItem =>
      Boolean(item && typeof item === "object" && "label" in item && "text" in item),
  );
}

export function getSubQuestions(question: ExamQuestionPublic): ExamSubQuestion[] {
  if (!Array.isArray(question.options_json)) return [];
  return question.options_json.filter(
    (item): item is ExamSubQuestion =>
      Boolean(item && typeof item === "object" && "sub_number" in item && "type" in item),
  );
}

export function isQuestionAnswered(val: ExamAnswerValue | undefined): boolean {
  if (val === undefined || val === null) return false;
  if (typeof val === "string") return val.trim().length > 0;
  if (typeof val === "boolean") return true;
  if (Array.isArray(val)) return val.some((x) => String(x ?? "").trim().length > 0);
  if (typeof val === "object") {
    if ("uploaded_filename" in val && typeof val.uploaded_filename === "string") {
      return val.uploaded_filename.trim().length > 0;
    }
    return Object.values(val).some((v) => {
      if (Array.isArray(v)) return v.some((x) => String(x ?? "").trim().length > 0);
      if (typeof v === "boolean") return true;
      return String(v ?? "").trim().length > 0;
    });
  }
  return false;
}

export function assemblePythonCode(
  template: string,
  blankValues: Record<string, string>,
  blankLabels: string[],
): string {
  let code = template || "";
  const labels = blankLabels.length > 0 ? blankLabels : ["①", "②", "③"];
  labels.forEach((label, idx) => {
    const val = (blankValues[String(idx + 1)] || "").trim();
    const replacement = val || "# 待填 " + label;
    code = code.split(label).join(replacement);
  });
  return code;
}

export function extractErrorStatus(err: unknown): number | null {
  if (err && typeof err === "object") {
    const status = (err as { response?: { status?: unknown } }).response?.status;
    if (typeof status === "number") return status;
  }
  return null;
}

export function extractErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === "object") {
    const maybeResp = (err as { response?: { data?: { detail?: unknown } } }).response;
    if (typeof maybeResp?.data?.detail === "string" && maybeResp.data.detail.trim()) {
      return maybeResp.data.detail;
    }
    if ("message" in err && typeof (err as { message?: unknown }).message === "string") {
      return (err as { message: string }).message;
    }
  }
  return fallback;
}

const ATTEMPT_CLOSED_HINTS = [
  "已提交",
  "已放弃",
  "已结束",
  "自动交卷",
  "结算",
  "请勿重复交卷",
  "未找到答题记录",
  "未找到答卷记录",
];

export function isAttemptSettledOrClosedError(err: unknown): boolean {
  const status = extractErrorStatus(err);
  if (status !== null && status !== 400 && status !== 404) {
    return false;
  }
  const msg = extractErrorMessage(err, "");
  return ATTEMPT_CLOSED_HINTS.some((hint) => msg.includes(hint));
}

export function buildSubmitResponseFromDetail(detail: AttemptDetailResponse): {
  paperResult: SubmitAttemptResponse;
  gradeMap: Record<number, QuestionGradeResult>;
  answers: Record<string, ExamAnswerValue>;
} {
  const gradeMap: Record<number, QuestionGradeResult> = {};
  const gradedItems: QuestionGradeResult[] = [];
  const answers: Record<string, ExamAnswerValue> = {};
  for (const item of detail.items || []) {
    const qid = item.question?.id;
    if (typeof qid !== "number") continue;
    if (item.grade) {
      gradeMap[qid] = item.grade;
      gradedItems.push(item.grade);
    }
    if (item.student_answer !== undefined && item.student_answer !== null) {
      answers[String(qid)] = item.student_answer as ExamAnswerValue;
    }
  }
  const summary = detail.ai_summary || "";
  return {
    paperResult: {
      attempt_id: detail.attempt_id,
      title: detail.title,
      mode: detail.mode,
      status: "submitted",
      earned_score: detail.earned_score,
      total_score: detail.total_score,
      duration_seconds: detail.duration_seconds,
      ai_summary: summary,
      section_breakdown: detail.section_breakdown || {},
      graded_items: gradedItems,
      auto_settled_timeout: summary.includes("已超时自动"),
    },
    gradeMap,
    answers,
  };
}

export function getSectionLabel(sectionType: string, questionType?: string): string {
  if (questionType === "op_python") return "Python 编程";
  if (questionType === "op_excel") return "WPS/Excel 表格";
  if (questionType === "op_access") return "Access 数据库";
  if (sectionType === "choice") return "选择题";
  if (sectionType === "comprehensive") return "综合分析";
  return "操作题";
}
