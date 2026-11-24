const MANIFEST_MARKER = "待删清单：";
const TOKEN_REGEX = /确认令牌：\s*([0-9a-fA-F]{64})/;
const HEX_64_REGEX = /^[0-9a-fA-F]{64}$/;

function isValidPathList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (item): item is string =>
        typeof item === "string" && item.trim().length > 0,
    )
  );
}

/**
 * JSON 字符串感知的方括号扫描器：从 `待删清单：` 紧随的 `[` 开始扫描，
 * 正确跳过字符串字面量内的 `]`、`]。`、转义引号 `\"` 与反斜杠 `\\`，
 * 避免尾部附加 `[...]` 文案或特殊文件名导致截断。
 */
export function parsePendingDeletePaths(
  errorSummary?: string | null,
): string[] | undefined {
  if (!errorSummary) return undefined;

  let searchFrom = 0;
  while (searchFrom < errorSummary.length) {
    const markerIdx = errorSummary.indexOf(MANIFEST_MARKER, searchFrom);
    if (markerIdx < 0) return undefined;

    let start = markerIdx + MANIFEST_MARKER.length;
    while (start < errorSummary.length && /\s/.test(errorSummary[start])) {
      start += 1;
    }

    if (start < errorSummary.length && errorSummary[start] === "[") {
      let depth = 0;
      let inString = false;
      let escaped = false;
      let end = -1;

      for (let i = start; i < errorSummary.length; i += 1) {
        const ch = errorSummary[i];
        if (inString) {
          if (escaped) {
            escaped = false;
          } else if (ch === "\\") {
            escaped = true;
          } else if (ch === '"') {
            inString = false;
          }
          continue;
        }
        if (ch === '"') {
          inString = true;
        } else if (ch === "[") {
          depth += 1;
        } else if (ch === "]") {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }

      if (end > start) {
        const raw = errorSummary.slice(start, end);
        try {
          const parsed: unknown = JSON.parse(raw);
          if (isValidPathList(parsed)) {
            return parsed;
          }
        } catch {
          // 当前位置不是合法 JSON 字符串数组，继续向后查找下一个标记
        }
      }
    }

    searchFrom = markerIdx + MANIFEST_MARKER.length;
  }

  return undefined;
}

/**
 * 优先使用后端结构化返回的 `pending_delete_paths`，
 * 在历史记录或旧响应无结构化字段时回退到 `parsePendingDeletePaths(errorSummary)`。
 */
export function resolvePendingDeletePaths(
  structuredPaths?: string[] | null,
  errorSummary?: string | null,
): string[] | undefined {
  if (isValidPathList(structuredPaths)) {
    return structuredPaths;
  }
  return parsePendingDeletePaths(errorSummary);
}

/**
 * 从错误摘要中提取绑定仓库、分支与待删目标 ID 的 64 位十六进制确认令牌。
 */
export function parsePendingDeleteToken(
  errorSummary?: string | null,
): string | undefined {
  if (!errorSummary) return undefined;
  const match = TOKEN_REGEX.exec(errorSummary);
  return match ? match[1].toLowerCase() : undefined;
}

/**
 * 优先使用后端结构化返回的 confirm_delete_token，
 * 若缺失或无效则回退从 errorSummary 中解析。
 */
export function resolvePendingDeleteToken(
  structuredToken?: string | null,
  errorSummary?: string | null,
): string | undefined {
  const trimmed = typeof structuredToken === "string" ? structuredToken.trim() : "";
  if (HEX_64_REGEX.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  return parsePendingDeleteToken(errorSummary);
}

export interface GithubSyncTargetTuple {
  repo_owner: string;
  repo_name: string;
  branch: string;
}

export function parseGithubRepoUrl(
  repoUrl?: string | null,
): { repo_owner: string; repo_name: string } | undefined {
  const s = typeof repoUrl === "string" ? repoUrl.trim() : "";
  if (!s) return undefined;
  let raw = "";
  if (s.startsWith("git@github.com:")) {
    raw = s.slice("git@github.com:".length);
  } else {
    try {
      const parsed = new URL(s);
      raw = parsed.pathname.replace(/^\/+/, "");
    } catch {
      raw = s.replace(/^https?:\/\/[^/]+\//i, "").replace(/^\/+/, "");
    }
  }
  if (raw.endsWith(".git")) {
    raw = raw.slice(0, -4);
  }
  const parts = raw
    .split("/")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return undefined;
  return { repo_owner: parts[0], repo_name: parts[1] };
}

export function resolveSyncTargetFromForm(
  repoUrl?: string | null,
  branch?: string | null,
): GithubSyncTargetTuple | undefined {
  const parsed = parseGithubRepoUrl(repoUrl);
  const b = typeof branch === "string" ? branch.trim() : "";
  if (!parsed || !b) return undefined;
  return {
    repo_owner: parsed.repo_owner,
    repo_name: parsed.repo_name,
    branch: b,
  };
}

export function resolveSyncTargetFromSettings(
  settings?: {
    repo_url?: string | null;
    repo_owner?: string | null;
    repo_name?: string | null;
    branch?: string | null;
  } | null,
): GithubSyncTargetTuple | undefined {
  if (!settings) return undefined;
  const b = typeof settings.branch === "string" ? settings.branch.trim() : "";
  if (!b) return undefined;
  const owner =
    typeof settings.repo_owner === "string" ? settings.repo_owner.trim() : "";
  const repo =
    typeof settings.repo_name === "string" ? settings.repo_name.trim() : "";
  if (owner && repo) {
    return { repo_owner: owner, repo_name: repo, branch: b };
  }
  return resolveSyncTargetFromForm(settings.repo_url, b);
}

export function syncTargetsEqual(
  a?: GithubSyncTargetTuple | null,
  b?: GithubSyncTargetTuple | null,
): boolean {
  if (!a || !b) return false;
  return (
    a.repo_owner === b.repo_owner &&
    a.repo_name === b.repo_name &&
    a.branch === b.branch
  );
}

export interface MassDeleteConfirmationState {
  pendingDeletePaths?: string[];
  pendingDeleteToken?: string;
  runId?: number;
  runTarget?: GithubSyncTargetTuple;
  targetLabel?: string;
  targetMatched: boolean;
  canConfirm: boolean;
}

export function resolveMassDeleteConfirmation(params: {
  lastRun?: {
    id?: number | null;
    status?: string | null;
    repo_owner?: string | null;
    repo_name?: string | null;
    branch?: string | null;
    error_summary?: string | null;
    pending_delete_paths?: string[] | null;
    confirm_delete_token?: string | null;
  } | null;
  syncSettings?: {
    repo_url?: string | null;
    repo_owner?: string | null;
    repo_name?: string | null;
    branch?: string | null;
  } | null;
  syncForm?: {
    repo_url?: string | null;
    branch?: string | null;
  } | null;
  syncTaskStatus?: {
    task_id?: string | null;
    state?: string | null;
    ready?: boolean | null;
    run_id?: number | null;
    repo_owner?: string | null;
    repo_name?: string | null;
    branch?: string | null;
  } | null;
}): MassDeleteConfirmationState {
  const { lastRun, syncSettings, syncForm, syncTaskStatus } = params;
  if (!lastRun || lastRun.status !== "failed") {
    return { targetMatched: false, canConfirm: false };
  }
  const pendingDeletePaths = resolvePendingDeletePaths(
    lastRun.pending_delete_paths,
    lastRun.error_summary,
  );
  const pendingDeleteToken = resolvePendingDeleteToken(
    lastRun.confirm_delete_token,
    lastRun.error_summary,
  );
  const runId =
    typeof lastRun.id === "number" && lastRun.id > 0 ? lastRun.id : undefined;
  const owner =
    typeof lastRun.repo_owner === "string" ? lastRun.repo_owner.trim() : "";
  const repo =
    typeof lastRun.repo_name === "string" ? lastRun.repo_name.trim() : "";
  const branch =
    typeof lastRun.branch === "string" ? lastRun.branch.trim() : "";
  const runTarget =
    owner && repo && branch
      ? { repo_owner: owner, repo_name: repo, branch }
      : undefined;
  const targetLabel = runTarget
    ? `${runTarget.repo_owner}/${runTarget.repo_name}@${runTarget.branch}`
    : undefined;

  if (!pendingDeletePaths || pendingDeletePaths.length === 0) {
    return {
      pendingDeleteToken,
      runId,
      runTarget,
      targetLabel,
      targetMatched: false,
      canConfirm: false,
    };
  }

  const settingsTarget = resolveSyncTargetFromSettings(syncSettings);
  const formTarget = resolveSyncTargetFromForm(
    syncForm?.repo_url,
    syncForm?.branch,
  );
  let taskMatches = true;
  if (
    syncTaskStatus &&
    syncTaskStatus.task_id &&
    syncTaskStatus.task_id !== "__local__" &&
    syncTaskStatus.ready
  ) {
    const taskRunId =
      typeof syncTaskStatus.run_id === "number" && syncTaskStatus.run_id > 0
        ? syncTaskStatus.run_id
        : undefined;
    if (!taskRunId || taskRunId !== runId) {
      taskMatches = false;
    } else {
      const tOwner = (syncTaskStatus.repo_owner || "").trim();
      const tRepo = (syncTaskStatus.repo_name || "").trim();
      const tBranch = (syncTaskStatus.branch || "").trim();
      if (
        !runTarget ||
        (tOwner && tOwner !== runTarget.repo_owner) ||
        (tRepo && tRepo !== runTarget.repo_name) ||
        (tBranch && tBranch !== runTarget.branch)
      ) {
        taskMatches = false;
      }
    }
  }

  const targetMatched = Boolean(
    runId &&
      runTarget &&
      taskMatches &&
      syncTargetsEqual(runTarget, settingsTarget) &&
      syncTargetsEqual(runTarget, formTarget),
  );
  const canConfirm = Boolean(
    targetMatched && pendingDeletePaths.length > 0 && pendingDeleteToken,
  );

  return {
    pendingDeletePaths,
    pendingDeleteToken,
    runId,
    runTarget,
    targetLabel,
    targetMatched,
    canConfirm,
  };
}
