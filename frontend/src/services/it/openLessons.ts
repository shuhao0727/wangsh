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
  created_at?: string | null;
  updated_at?: string | null;
}

export interface OpenLessonsCatalog {
  categories: OpenLessonCategory[];
  lessons: OpenLessonItem[];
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
  href?: string;
  open_in_new_tab?: boolean;
  icon_key?: string;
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

export const openLessonsApi = {
  getPublicCatalog: async (): Promise<OpenLessonsCatalog> => {
    const res = await api.client.get<OpenLessonsCatalog>("/it/open-lessons", {
      silent: true,
    } as Record<string, unknown>);
    return res.data;
  },

  getAdminCatalog: async (): Promise<OpenLessonsCatalog> => {
    const res = await api.client.get<OpenLessonsCatalog>("/admin/it/open-lessons");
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

  createLesson: async (payload: OpenLessonPayload & { href: string }): Promise<OpenLessonItem> => {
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
};
