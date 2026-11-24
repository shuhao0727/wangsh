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
