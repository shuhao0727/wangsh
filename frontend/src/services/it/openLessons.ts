import {
  BookOpen,
  ClipboardList,
  Code,
  Compass,
  Cpu,
  FlaskConical,
  Globe,
  LockKeyhole,
  Presentation,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { api } from "@services";

export interface OpenLessonCategory {
  id: number;
  slug: string;
  name: string;
  description?: string | null;
  sort_order: number;
  is_active: boolean;
  lesson_count: number;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface OpenLessonItem {
  id: number;
  code: string;
  category_id?: number | null;
  category_name?: string | null;
  category_slug?: string | null;
  title: string;
  subtitle?: string | null;
  href: string;
  open_in_new_tab: boolean;
  icon_key: string;
  is_builtin: boolean;
  manager_href?: string | null;
  manager_label?: string | null;
  sort_order: number;
  is_enabled: boolean;
  lesson_type?: "link" | "package" | string;
  package_version?: number;
  student_entry?: string | null;
  teacher_entry?: string | null;
  tutor_agent_id?: number | null;
  tutor_agent_name?: string | null;
  active_batch_id?: number | null;
  hosted_student_url?: string | null;
  hosted_teacher_url?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface OpenLessonsCatalog {
  categories: OpenLessonCategory[];
  lessons: OpenLessonItem[];
}

export interface OpenLessonBindableAgent {
  id: number;
  name: string;
  agent_type: string;
  model_name?: string | null;
  is_active: boolean;
}

export interface PublicOpenLessonDetail {
  id: number;
  code: string;
  title: string;
  subtitle?: string | null;
  lesson_type: string;
  package_version: number;
  student_entry?: string | null;
  teacher_entry?: string | null;
  hosted_student_url?: string | null;
  hosted_teacher_url?: string | null;
  has_tutor: boolean;
  tutor_agent_name?: string | null;
  active_batch_id: number;
  active_batch_label: string;
}

export interface RelayBatchItem {
  id: number;
  label: string;
  is_active: boolean;
  submission_count: number;
  state: Record<string, unknown>;
  created_at?: string | null;
}

export interface RelaySubmissionItem {
  id: number;
  batch_id: number;
  client_id?: string | null;
  student_name?: string | null;
  payload: unknown;
  created_at?: string | null;
}

export interface LessonPackageFileMeta {
  path: string;
  size: number;
  is_html: boolean;
  editable: boolean;
}

export interface LessonFilesResponse {
  lesson_id: number;
  code: string;
  package_version: number;
  student_entry?: string | null;
  teacher_entry?: string | null;
  files: LessonPackageFileMeta[];
  backups: { has_prev: boolean; has_orig: boolean };
  relay_prompt: string;
}

export interface StudioDebugPatch {
  file: string;
  find: string;
  replace: string;
  reason?: string;
  matched?: boolean;
}

export interface StudioDebugResponse {
  summary: string;
  patches: StudioDebugPatch[];
  raw_reply: string;
  inspected_files: string[];
}

export interface OpenLessonCategoryPayload {
  name: string;
  slug?: string | null;
  description?: string | null;
  sort_order?: number;
  is_active?: boolean;
}

export interface OpenLessonPayload {
  title: string;
  subtitle?: string | null;
  category_id?: number | null;
  clear_category?: boolean;
  lesson_type?: "link" | "package";
  href?: string | null;
  open_in_new_tab?: boolean;
  icon_key?: string;
  student_entry?: string | null;
  teacher_entry?: string | null;
  clear_teacher_entry?: boolean;
  tutor_agent_id?: number | null;
  clear_tutor_agent?: boolean;
  sort_order?: number;
  is_enabled?: boolean;
}

export const OPEN_LESSON_ICON_OPTIONS: Array<{ key: string; label: string; icon: LucideIcon }> = [
  { key: "presentation", label: "公开课", icon: Presentation },
  { key: "sparkles", label: "AI / 灵感", icon: Sparkles },
  { key: "code", label: "代码 / Python", icon: Code },
  { key: "cpu", label: "算力 / 模型", icon: Cpu },
  { key: "lock", label: "算法 / 密码", icon: LockKeyhole },
  { key: "clipboard", label: "采集 / 表单", icon: ClipboardList },
  { key: "flask", label: "实验", icon: FlaskConical },
  { key: "book", label: "教材 / 资料", icon: BookOpen },
  { key: "compass", label: "探索", icon: Compass },
  { key: "globe", label: "外链 / 网页", icon: Globe },
];

const ICON_MAP: Record<string, LucideIcon> = Object.fromEntries(
  OPEN_LESSON_ICON_OPTIONS.map((item) => [item.key, item.icon]),
);

export interface OpenLessonTone {
  fg: string;
  bg: string;
}

const TONE_PALETTE: readonly OpenLessonTone[] = [
  { fg: "var(--ws-color-indigo)", bg: "var(--ws-color-indigo-soft)" },
  { fg: "var(--ws-color-info)", bg: "var(--ws-color-info-soft)" },
  { fg: "var(--ws-color-primary)", bg: "var(--ws-color-primary-soft)" },
  { fg: "var(--ws-color-warning)", bg: "var(--ws-color-warning-soft)" },
  { fg: "var(--ws-color-violet)", bg: "var(--ws-color-violet-soft)" },
  { fg: "var(--ws-color-success)", bg: "var(--ws-color-success-soft)" },
] as const;

const KNOWN_SLUG_TONES: Record<string, OpenLessonTone> = {
  ai: TONE_PALETTE[0],
  python: TONE_PALETTE[1],
  xbk: TONE_PALETTE[2],
  algorithm: TONE_PALETTE[3],
};

export function getOpenLessonCategoryTone(slug?: string | null): OpenLessonTone {
  const key = (slug || "").trim().toLowerCase();
  if (!key || key === "__uncategorized__") {
    return { fg: "var(--ws-color-text-secondary)", bg: "var(--ws-color-surface-2)" };
  }
  if (KNOWN_SLUG_TONES[key]) return KNOWN_SLUG_TONES[key];
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return TONE_PALETTE[hash % TONE_PALETTE.length];
}

export function resolveOpenLessonIcon(iconKey?: string | null): LucideIcon {
  if (!iconKey) return Presentation;
  return ICON_MAP[iconKey.toLowerCase()] ?? Presentation;
}

export interface TutorStreamCallbacks {
  onDelta: (chunk: string) => void;
  onDone?: (fullText: string) => void;
  onError?: (message: string) => void;
}

function parseSseFrame(
  rawFrame: string,
  callbacks: TutorStreamCallbacks,
  state: { acc: string; failed: boolean },
) {
  let eventName = "message";
  const dataLines: string[] = [];
  for (const line of rawFrame.split("\n")) {
    if (line.startsWith("event:")) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trim());
    }
  }
  if (!dataLines.length) return;
  const rawData = dataLines.join("\n");
  if (rawData === "[DONE]") return;
  try {
    const parsed = JSON.parse(rawData) as {
      event?: string;
      answer?: string;
      message?: string;
      error?: string;
    };
    const evt = eventName || parsed.event || "message";
    if (evt === "error" || parsed.error) {
      state.failed = true;
      callbacks.onError?.(parsed.message || parsed.error || "助教暂时无法回复，请稍后重试");
      return;
    }
    if ((evt === "message_delta" || evt === "message" || parsed.event === "message") && typeof parsed.answer === "string") {
      state.acc += parsed.answer;
      callbacks.onDelta(parsed.answer);
      return;
    }
    if (evt === "message_end" && typeof parsed.answer === "string" && !state.acc) {
      state.acc = parsed.answer;
      callbacks.onDelta(parsed.answer);
    }
  } catch {
    // Ignore non-JSON keepalive lines
  }
}

export const openLessonsApi = {
  getPublicCatalog: async (): Promise<OpenLessonsCatalog> => {
    const res = await api.client.get<OpenLessonsCatalog>("/it/open-lessons", {
      silent: true,
    } as Record<string, unknown>);
    return res.data;
  },

  getPublicDetail: async (code: string): Promise<PublicOpenLessonDetail> => {
    const res = await api.client.get<PublicOpenLessonDetail>(`/it/open-lessons/public/${encodeURIComponent(code)}`, {
      silent: true,
    } as Record<string, unknown>);
    return res.data;
  },

  getAdminCatalog: async (): Promise<OpenLessonsCatalog> => {
    const res = await api.client.get<OpenLessonsCatalog>("/admin/it/open-lessons");
    return res.data;
  },

  listBindableAgents: async (): Promise<OpenLessonBindableAgent[]> => {
    const res = await api.client.get<OpenLessonBindableAgent[]>("/admin/it/open-lessons/agents");
    return res.data;
  },

  createCategory: async (payload: OpenLessonCategoryPayload): Promise<OpenLessonCategory> => {
    const res = await api.client.post<OpenLessonCategory>("/admin/it/open-lessons/categories", payload);
    return res.data;
  },

  updateCategory: async (
    id: number,
    payload: Partial<OpenLessonCategoryPayload>,
  ): Promise<OpenLessonCategory> => {
    const res = await api.client.put<OpenLessonCategory>(`/admin/it/open-lessons/categories/${id}`, payload);
    return res.data;
  },

  deleteCategory: async (id: number): Promise<void> => {
    await api.client.delete(`/admin/it/open-lessons/categories/${id}`);
  },

  createLesson: async (payload: OpenLessonPayload): Promise<OpenLessonItem> => {
    const res = await api.client.post<OpenLessonItem>("/admin/it/open-lessons/lessons", payload);
    return res.data;
  },

  updateLesson: async (id: number, payload: Partial<OpenLessonPayload>): Promise<OpenLessonItem> => {
    const res = await api.client.put<OpenLessonItem>(`/admin/it/open-lessons/lessons/${id}`, payload);
    return res.data;
  },

  deleteLesson: async (id: number): Promise<void> => {
    await api.client.delete(`/admin/it/open-lessons/lessons/${id}`);
  },

  uploadPackage: async (
    lessonId: number,
    file: File,
  ): Promise<{ lesson: OpenLessonItem; files: string[]; html_files: string[] }> => {
    const form = new FormData();
    form.append("file", file);
    const res = await api.client.post<{ lesson: OpenLessonItem; files: string[]; html_files: string[] }>(
      `/admin/it/open-lessons/lessons/${lessonId}/package`,
      form,
      { headers: { "Content-Type": "multipart/form-data" }, timeout: 60_000 },
    );
    return res.data;
  },

  listFiles: async (lessonId: number): Promise<LessonFilesResponse> => {
    const res = await api.client.get<LessonFilesResponse>(`/admin/it/open-lessons/lessons/${lessonId}/files`);
    return res.data;
  },

  readFile: async (lessonId: number, path: string): Promise<{ path: string; content: string }> => {
    const res = await api.client.get<{ path: string; content: string }>(
      `/admin/it/open-lessons/lessons/${lessonId}/file`,
      { params: { path } },
    );
    return res.data;
  },

  saveFile: async (lessonId: number, path: string, content: string): Promise<{ saved: boolean; path: string }> => {
    const res = await api.client.put<{ saved: boolean; path: string }>(
      `/admin/it/open-lessons/lessons/${lessonId}/file`,
      { path, content },
    );
    return res.data;
  },

  runDebugAi: async (
    lessonId: number,
    payload: { agent_id: number; instruction: string; target_files?: string[]; console_logs?: string },
  ): Promise<StudioDebugResponse> => {
    const res = await api.client.post<StudioDebugResponse>(
      `/admin/it/open-lessons/lessons/${lessonId}/debug-ai`,
      payload,
      { timeout: 120_000 },
    );
    return res.data;
  },

  applyPatches: async (
    lessonId: number,
    patches: StudioDebugPatch[],
  ): Promise<{ applied: boolean; updated_files: string[]; backups: { has_prev: boolean; has_orig: boolean } }> => {
    const res = await api.client.post<{
      applied: boolean;
      updated_files: string[];
      backups: { has_prev: boolean; has_orig: boolean };
    }>(`/admin/it/open-lessons/lessons/${lessonId}/apply-patches`, { patches });
    return res.data;
  },

  restoreBackup: async (
    lessonId: number,
    target: "prev" | "orig",
  ): Promise<{ restored: boolean; target: string; backups: { has_prev: boolean; has_orig: boolean } }> => {
    const res = await api.client.post<{
      restored: boolean;
      target: string;
      backups: { has_prev: boolean; has_orig: boolean };
    }>(`/admin/it/open-lessons/lessons/${lessonId}/restore`, { target });
    return res.data;
  },

  listBatches: async (code: string): Promise<{ active_batch_id: number; batches: RelayBatchItem[] }> => {
    const res = await api.client.get<{ active_batch_id: number; batches: RelayBatchItem[] }>(
      `/it/open-lessons/relay/${encodeURIComponent(code)}/batches`,
    );
    return res.data;
  },

  createBatch: async (code: string, label: string, activate = true): Promise<RelayBatchItem> => {
    const res = await api.client.post<RelayBatchItem>(
      `/it/open-lessons/relay/${encodeURIComponent(code)}/batches`,
      { label, activate },
    );
    return res.data;
  },

  activateBatch: async (code: string, batchId: number): Promise<RelayBatchItem> => {
    const res = await api.client.put<RelayBatchItem>(
      `/it/open-lessons/relay/${encodeURIComponent(code)}/batches/active`,
      { batch_id: batchId },
    );
    return res.data;
  },

  listSubmissions: async (
    code: string,
    batchId?: number,
  ): Promise<{ batch_id: number; batch_label: string; total: number; items: RelaySubmissionItem[] }> => {
    const res = await api.client.get<{
      batch_id: number;
      batch_label: string;
      total: number;
      items: RelaySubmissionItem[];
    }>(`/it/open-lessons/relay/${encodeURIComponent(code)}/list`, {
      params: batchId ? { batch_id: batchId } : undefined,
    });
    return res.data;
  },

  clearSubmissions: async (code: string, batchId?: number): Promise<{ cleared: boolean; deleted_count: number }> => {
    const res = await api.client.delete<{ cleared: boolean; deleted_count: number }>(
      `/it/open-lessons/relay/${encodeURIComponent(code)}/clear`,
      { params: batchId ? { batch_id: batchId } : undefined },
    );
    return res.data;
  },

  exportBatchCsv: async (code: string, batchId?: number, fallbackName = "open_lesson.csv"): Promise<void> => {
    const res = await api.client.get<Blob>(`/it/open-lessons/relay/${encodeURIComponent(code)}/export`, {
      params: batchId ? { batch_id: batchId } : undefined,
      responseType: "blob",
      timeout: 60_000,
    });
    const url = window.URL.createObjectURL(res.data);
    const link = document.createElement("a");
    link.href = url;
    link.download = fallbackName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },

  streamTutorChat: async (
    code: string,
    payload: {
      message: string;
      history: Array<{ role: "user" | "assistant"; content: string }>;
      client_id?: string;
    },
    callbacks: TutorStreamCallbacks,
    signal?: AbortSignal,
  ): Promise<void> => {
    const resp = await fetch(`/api/v1/it/open-lessons/relay/${encodeURIComponent(code)}/tutor/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(payload),
      signal,
    });
    if (!resp.ok) {
      let msg = "AI 助教请求失败，请稍后再试";
      try {
        const errJson = (await resp.json()) as { detail?: string };
        if (errJson.detail) msg = errJson.detail;
      } catch {
        // fallback message
      }
      callbacks.onError?.(msg);
      return;
    }
    const reader = resp.body?.getReader();
    if (!reader) {
      callbacks.onError?.("浏览器不支持流式响应");
      return;
    }
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    const state = { acc: "", failed: false };
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";
        for (const frame of parts) {
          if (frame.trim()) parseSseFrame(frame, callbacks, state);
        }
      }
      buffer += decoder.decode().replace(/\r\n/g, "\n");
      if (buffer.trim()) {
        for (const frame of buffer.split("\n\n")) {
          if (frame.trim()) parseSseFrame(frame, callbacks, state);
        }
      }
      if (!state.failed) callbacks.onDone?.(state.acc);
    } finally {
      reader.releaseLock();
    }
  },
};
