import { FileSpreadsheet, type LucideIcon } from "lucide-react";
import { featureFlagsApi } from "@/services/system/featureFlags";
import { xbkPublicConfigApi, type XbkPublicMode } from "@/services/xbk/publicConfig";

export type PersonalProgramTone = "primary" | "info" | "violet" | "indigo" | "warning";

export type ProgramFlagStatus = "enabled" | "disabled" | "error";

export interface PersonalProgramPublicModeOption {
  value: XbkPublicMode;
  label: string;
  badge: string;
  description: string;
  warning?: boolean;
}

export interface PersonalProgramAccessPolicy {
  whenEnabled: "anonymous" | "authenticated";
  whenDisabled: "staff_only" | "admin_only" | "hidden";
  enabledBadge: string;
  disabledBadge: string;
  privacyNotice: string;
}

export interface PersonalProgramDefinition {
  id: string;
  code: string;
  name: string;
  shortName: string;
  summary: string;
  capabilities: readonly string[];
  route: string;
  icon: LucideIcon;
  tone: PersonalProgramTone;
  flagKey: string;
  accessPolicy: PersonalProgramAccessPolicy;
  keywords: readonly string[];
  publicModes?: readonly PersonalProgramPublicModeOption[];
  legacyReadFallback?: () => Promise<boolean>;
  readConfigFallback?: () => Promise<{ enabled: boolean; publicMode?: XbkPublicMode }>;
}

export interface ProgramConfigSnapshot {
  status: ProgramFlagStatus;
  publicMode?: XbkPublicMode;
}

/**
 * 个人程序板块单一注册表（1 -> N 扩展唯一真相源）。
 * 新增独立程序时在此登记定义与开关 Key，前后台目录、权限提示及命令检索会自动同步。
 */
export const PERSONAL_PROGRAMS: readonly PersonalProgramDefinition[] = [
  {
    id: "xbk",
    code: "XBK",
    flagKey: "xbk_public_enabled",
    name: "校本课（XBK）选课系统",
    shortName: "校本课 (XBK)",
    summary: "学生名册维护、课程目录管理、选课统计与工作簿导入导出",
    capabilities: ["学生名册", "课程目录", "选课统计与导出"],
    route: "/xbk",
    icon: FileSpreadsheet,
    tone: "primary",
    accessPolicy: {
      whenEnabled: "anonymous",
      whenDisabled: "staff_only",
      enabledBadge: "前台开放",
      disabledBadge: "仅教职工/管理员可见",
      privacyNotice:
        "默认仅开放自助查课与公开课程目录（需核对学号与姓名，防全校名册枚举）；仅在显式切换为「全表公开」后才允许匿名浏览全校名册；关闭时教师可只读查看、管理员可维护。",
    },
    publicModes: [
      {
        value: "self_lookup",
        label: "自助查课（推荐）",
        badge: "自助查课",
        description: "访客/学生凭学年、学期、学号与姓名核对本人选课结果，同时可查看不含学生隐私的公开课程目录。",
      },
      {
        value: "full_roster",
        label: "全表公开",
        badge: "全表公开",
        description: "允许未登录访客只读浏览全部学生名册、选课总表与汇总统计。",
        warning: true,
      },
    ],
    keywords: ["校本课", "xbk", "选课", "分班", "名册", "工作簿", "查课"],
    legacyReadFallback: async () => Boolean((await xbkPublicConfigApi.get()).enabled),
    readConfigFallback: async () => {
      const cfg = await xbkPublicConfigApi.get();
      return {
        enabled: Boolean(cfg.enabled),
        publicMode: cfg.public_mode,
      };
    },
  },
] as const;

export function isHttpNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { status?: unknown; response?: { status?: unknown } };
  return err.status === 404 || err.response?.status === 404;
}

export async function readPersonalProgramEnabled(
  program: PersonalProgramDefinition,
): Promise<boolean> {
  try {
    const res = await featureFlagsApi.getPublic(program.flagKey);
    return Boolean(res?.value?.enabled);
  } catch (error) {
    if (isHttpNotFoundError(error) && program.legacyReadFallback) {
      return Boolean(await program.legacyReadFallback());
    }
    throw error;
  }
}

export async function readAllPersonalProgramStatuses(
  programs: readonly PersonalProgramDefinition[] = PERSONAL_PROGRAMS,
): Promise<Record<string, ProgramFlagStatus>> {
  const results = await Promise.allSettled(
    programs.map((program) => readPersonalProgramEnabled(program)),
  );
  const statuses: Record<string, ProgramFlagStatus> = {};
  programs.forEach((program, index) => {
    const result = results[index];
    if (result.status === "fulfilled") {
      statuses[program.id] = result.value ? "enabled" : "disabled";
    } else {
      statuses[program.id] = "error";
    }
  });
  return statuses;
}

function resolveDefaultMode(program: PersonalProgramDefinition): XbkPublicMode | undefined {
  return program.publicModes?.[0]?.value;
}

export async function readPersonalProgramConfig(
  program: PersonalProgramDefinition,
): Promise<{ enabled: boolean; publicMode?: XbkPublicMode }> {
  let enabled: boolean;
  let publicMode: XbkPublicMode | undefined;
  try {
    const res = await featureFlagsApi.getPublic(program.flagKey);
    const val = (res?.value ?? {}) as { enabled?: unknown; public_mode?: unknown };
    enabled = Boolean(val.enabled);
    if (val.public_mode === "self_lookup" || val.public_mode === "full_roster") {
      publicMode = val.public_mode;
    }
  } catch (error) {
    if (isHttpNotFoundError(error) && (program.readConfigFallback || program.legacyReadFallback)) {
      if (program.readConfigFallback) {
        const cfg = await program.readConfigFallback();
        return {
          enabled: Boolean(cfg.enabled),
          publicMode: cfg.publicMode ?? resolveDefaultMode(program),
        };
      }
      return {
        enabled: Boolean(await program.legacyReadFallback?.()),
        publicMode: resolveDefaultMode(program),
      };
    }
    throw error;
  }

  if (program.publicModes && !publicMode && program.readConfigFallback) {
    try {
      const cfg = await program.readConfigFallback();
      if (cfg && typeof cfg === "object" && cfg.publicMode) {
        publicMode = cfg.publicMode;
      }
    } catch {
      // Public batch flag succeeded; fallback metadata is best-effort only.
    }
  }

  return {
    enabled,
    publicMode: publicMode ?? resolveDefaultMode(program),
  };
}

export async function readAllPersonalProgramConfigs(
  programs: readonly PersonalProgramDefinition[] = PERSONAL_PROGRAMS,
): Promise<Record<string, ProgramConfigSnapshot>> {
  const results = await Promise.allSettled(
    programs.map((program) => readPersonalProgramConfig(program)),
  );
  const configs: Record<string, ProgramConfigSnapshot> = {};
  programs.forEach((program, index) => {
    const result = results[index];
    if (result.status === "fulfilled") {
      configs[program.id] = {
        status: result.value.enabled ? "enabled" : "disabled",
        publicMode: result.value.publicMode,
      };
    } else {
      configs[program.id] = { status: "error" };
    }
  });
  return configs;
}

export async function savePersonalProgramEnabled(
  program: PersonalProgramDefinition,
  enabled: boolean,
): Promise<boolean> {
  const res = await featureFlagsApi.save({
    key: program.flagKey,
    value: { enabled },
  });
  const next = res?.value?.enabled;
  return typeof next === "boolean" ? next : enabled;
}

export async function savePersonalProgramConfig(
  program: PersonalProgramDefinition,
  patch: { enabled?: boolean; publicMode?: XbkPublicMode },
): Promise<{ enabled: boolean; publicMode?: XbkPublicMode }> {
  const payloadValue: Record<string, unknown> = {};
  if (patch.enabled !== undefined) payloadValue.enabled = patch.enabled;
  if (patch.publicMode !== undefined) payloadValue.public_mode = patch.publicMode;
  const res = await featureFlagsApi.save({
    key: program.flagKey,
    value: payloadValue,
  });
  const raw = (res?.value ?? {}) as { enabled?: unknown; public_mode?: unknown };
  const confirmedEnabled =
    typeof raw.enabled === "boolean" ? raw.enabled : Boolean(patch.enabled);
  const confirmedMode =
    raw.public_mode === "self_lookup" || raw.public_mode === "full_roster"
      ? raw.public_mode
      : patch.publicMode;
  return {
    enabled: confirmedEnabled,
    publicMode: confirmedMode,
  };
}
