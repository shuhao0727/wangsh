export interface XbkStructuredError {
  message: string;
  code?: string;
  issues: unknown[];
}

const PYDANTIC_LOC_LABELS: Record<string, string> = {
  year: "学年",
  term: "学期",
  grade: "年级",
  class_name: "班级",
  student_no: "学号",
  name: "姓名",
  gender: "性别",
  status: "状态",
  course_code: "课程代码",
  course_name: "课程名称",
  teacher: "课程负责人",
  quota: "各班限报人数",
  location: "上课地点",
  source_year: "来源学年",
  source_term: "来源学期",
  target_year: "目标学年",
  target_term: "目标学期",
  target_class_name: "目标班级",
};

function formatPydanticItem(item: unknown): string {
  if (!item || typeof item !== "object") return String(item ?? "");
  const obj = item as { msg?: unknown; loc?: unknown };
  const rawMsg = typeof obj.msg === "string" ? obj.msg.trim() : "";
  if (!rawMsg) return JSON.stringify(item);
  const locList = Array.isArray(obj.loc) ? obj.loc : [];
  const lastLoc = locList.length > 0 ? String(locList[locList.length - 1]) : "";
  const label = PYDANTIC_LOC_LABELS[lastLoc];
  if (label && !rawMsg.includes(label)) {
    return `${label}: ${rawMsg}`;
  }
  return rawMsg;
}

function translateRawClientError(message: string, fallback: string): string {
  const trimmed = message.trim();
  if (!trimmed) return fallback;
  if (trimmed === "Not authenticated" || trimmed === "Could not validate credentials") {
    return fallback;
  }
  if (/^Network Error$/i.test(trimmed)) {
    return "网络连接失败，请检查网络或服务状态后重试";
  }
  if (/timeout of \d+ms exceeded/i.test(trimmed) || /^ECONNABORTED$/i.test(trimmed)) {
    return "请求处理超时，文件较大或服务器繁忙，请稍后重试";
  }
  if (/^Request failed with status code \d+$/i.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}

function parseDetailValue(detail: unknown, fallback: string): string {
  if (typeof detail === "string" && detail.trim()) {
    return translateRawClientError(detail, fallback);
  }
  if (Array.isArray(detail)) {
    const joined = detail.map(formatPydanticItem).filter(Boolean).join("; ");
    if (joined) return joined;
  }
  if (detail && typeof detail === "object") {
    const obj = detail as {
      message?: unknown;
      row?: unknown;
      errors?: unknown;
    };
    if (Array.isArray(obj.errors) && obj.errors.length > 0) {
      const joinedErrors = obj.errors
        .map((item) => String(item ?? "").trim())
        .filter(Boolean)
        .join("；");
      if (joinedErrors) {
        return typeof obj.row === "number"
          ? `第 ${obj.row} 行：${joinedErrors}`
          : joinedErrors;
      }
    }
    if (typeof obj.message === "string" && obj.message.trim()) {
      return translateRawClientError(obj.message, fallback);
    }
    return JSON.stringify(detail);
  }
  return fallback;
}

export function extractXbkErrorMessage(error: unknown, fallback: string): string {
  const err = error as {
    response?: { status?: number; data?: { detail?: unknown } };
    message?: unknown;
  } | null;
  const detail = err?.response?.data?.detail;
  if (detail !== undefined && detail !== null) {
    return parseDetailValue(detail, fallback);
  }
  if (typeof err?.message === "string" && err.message.trim()) {
    return translateRawClientError(err.message, fallback);
  }
  return fallback;
}

export function extractXbkStructuredError(
  error: unknown,
  fallback: string,
): XbkStructuredError {
  const err = error as {
    response?: { data?: { detail?: unknown } };
    message?: unknown;
  } | null;
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string") {
    return { message: translateRawClientError(detail, fallback), issues: [] };
  }
  if (Array.isArray(detail)) {
    return {
      message: parseDetailValue(detail, fallback),
      issues: detail,
    };
  }
  if (detail && typeof detail === "object") {
    const obj = detail as {
      message?: unknown;
      code?: unknown;
      issues?: unknown;
      row?: unknown;
      errors?: unknown;
    };
    if (Array.isArray(obj.errors) && obj.errors.length > 0) {
      return {
        message: parseDetailValue(detail, fallback),
        code: typeof obj.code === "string" ? obj.code : undefined,
        issues: Array.isArray(obj.issues) ? obj.issues : [],
      };
    }
    return {
      message:
        typeof obj.message === "string" && obj.message.trim()
          ? translateRawClientError(obj.message, fallback)
          : fallback,
      code: typeof obj.code === "string" ? obj.code : undefined,
      issues: Array.isArray(obj.issues) ? obj.issues : [],
    };
  }
  return {
    message:
      typeof err?.message === "string" && err.message.trim()
        ? translateRawClientError(err.message, fallback)
        : fallback,
    issues: [],
  };
}

export async function extractXbkAsyncErrorMessage(
  error: unknown,
  fallback: string,
  statusMessages?: { unauthorized?: string; forbidden?: string },
): Promise<string> {
  const err = error as {
    response?: { status?: number; data?: unknown };
    message?: unknown;
  } | null;
  const status = err?.response?.status;
  const statusFallback =
    status === 401
      ? (statusMessages?.unauthorized ?? "登录已过期，请重新登录后重试")
      : status === 403
        ? (statusMessages?.forbidden ?? "没有操作权限，请使用管理员账号登录")
        : fallback;
  try {
    const raw = err?.response?.data;
    const data = raw instanceof Blob ? JSON.parse(await raw.text()) : raw;
    const detail = (data as { detail?: unknown } | null)?.detail;
    if (detail !== undefined && detail !== null) {
      return parseDetailValue(detail, statusFallback);
    }
    if (typeof err?.message === "string" && err.message.trim()) {
      return translateRawClientError(err.message, statusFallback);
    }
    return statusFallback;
  } catch {
    return statusFallback;
  }
}
