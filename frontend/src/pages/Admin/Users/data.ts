/**
 * 用户管理相关数据与 C1 视觉语义映射
 */

import type { BadgeProps } from "@/components/ui/badge";

export const roleOptions = [
  { value: "admin", label: "管理员" },
  { value: "teacher", label: "教师" },
  { value: "student", label: "学生" },
];

// 状态选项
export const statusOptions = [
  { value: true, label: "活跃" },
  { value: false, label: "停用" },
];

// 学年选项
export const studyYearOptions = [
  { value: "2023", label: "2023" },
  { value: "2024", label: "2024" },
  { value: "2025", label: "2025" },
  { value: "2026", label: "2026" },
];

export const ROLE_ORDER = ["student", "teacher", "admin", "super_admin"] as const;

export interface RoleVisualMeta {
  label: string;
  shortLabel: string;
  badgeVariant: NonNullable<BadgeProps["variant"]>;
  badgeClassName?: string;
  avatarClassName: string;
  dotClassName: string;
}

const ROLE_META_MAP: Record<string, RoleVisualMeta> = {
  super_admin: {
    label: "超级管理员",
    shortLabel: "超管",
    badgeVariant: "warning",
    avatarClassName: "bg-warning-soft text-warning ring-1 ring-inset ring-[var(--ws-color-border-secondary)]",
    dotClassName: "bg-warning",
  },
  admin: {
    label: "管理员",
    shortLabel: "管理员",
    badgeVariant: "indigo",
    avatarClassName: "bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)] ring-1 ring-inset ring-[var(--ws-color-border-secondary)]",
    dotClassName: "bg-[var(--ws-color-indigo)]",
  },
  teacher: {
    label: "教师",
    shortLabel: "教师",
    badgeVariant: "info",
    avatarClassName: "bg-[var(--ws-color-info-soft)] text-[var(--ws-color-info)] ring-1 ring-inset ring-[var(--ws-color-border-secondary)]",
    dotClassName: "bg-[var(--ws-color-info)]",
  },
  student: {
    label: "学生",
    shortLabel: "学生",
    badgeVariant: "neutral",
    avatarClassName: "bg-primary-soft text-primary ring-1 ring-inset ring-[var(--ws-color-border-secondary)]",
    dotClassName: "bg-primary",
  },
};

export function getRoleMeta(roleCode: string): RoleVisualMeta {
  return (
    ROLE_META_MAP[roleCode] ?? {
      label: roleCode || "未知角色",
      shortLabel: roleCode || "其他",
      badgeVariant: "neutral",
      avatarClassName: "bg-[var(--ws-color-surface-2)] text-text-secondary",
      dotClassName: "bg-text-tertiary",
    }
  );
}

export function getUserInitial(fullName?: string | null, username?: string | null): string {
  const source = fullName?.trim() || username?.trim() || "";
  return source ? source.slice(0, 1).toUpperCase() : "?";
}

export function formatUserSecondaryId(user: {
  id: number;
  student_id?: string | null;
  username?: string | null;
}): string {
  const studentId = user.student_id?.trim();
  const username = user.username?.trim();
  if (studentId && username && username !== studentId) {
    return `${studentId} · @${username}`;
  }
  if (studentId) return studentId;
  if (username) return `@${username}`;
  return `ID ${user.id}`;
}
