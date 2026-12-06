/**
 * AI 智能体课程资料归档入口（薄配置包装，复用 SharedLegacyLearningArchive）。
 */

import type { FC, ReactNode } from "react";
import { BarChart3, Bot, Cpu, Layers, Puzzle, Wrench } from "lucide-react";

import { AGENTS_BOOK, AGENTS_MINDMAP_NODE_TO_SLUG } from "@/features/it-technology/courses/agents/book";
import mindmapMd from "@/features/it-technology/courses/agents/chapters/mindmap.md?raw";
import {
  AGENT_TOOL_CATEGORY_LABELS,
  DIFFICULTY_LABELS,
  RESOURCE_TYPE_CONFIG,
  RESOURCES_DATA,
  TOOLS_DATA,
  experimentLevels,
} from "@/features/it-technology/courses/agents/content";
import {
  SharedLegacyLearningArchive,
  normalizeExperimentsMap,
  type LegacyArchiveExperiment,
  type LegacyLearningArchiveProps,
  type SharedLegacyLearningArchiveConfig,
} from "@/features/it-technology/learning/SharedLegacyLearningArchive";

const CN_DIFFICULTY_TO_KEY: Record<string, LegacyArchiveExperiment["difficulty"]> = {
  "初级": "beginner",
  "中级": "intermediate",
  "高级": "advanced",
  "专家": "expert",
};

/** 将 experimentLevels 中的 agent 实验条目映射为标准 LegacyArchiveExperiment */
function agentItemToExperiment(item: Record<string, unknown>): LegacyArchiveExperiment {
  const rawDiff = (item.difficulty as string) || "初级";
  return {
    name: (item.name as string) || "",
    difficulty: CN_DIFFICULTY_TO_KEY[rawDiff] || "beginner",
    data: (item.desc as string) || "",
    tools: Array.isArray(item.tools) ? (item.tools as string[]) : [],
    skills: [],
    goal: (item.goal as string) || "",
    estimated_time: (item.estimated_time as string) || "",
    deliverables: (item.desc as string) || "",
    steps: Array.isArray(item.steps) ? (item.steps as string[]) : undefined,
    code: (item.code as string) || undefined,
    expected_output: (item.expected_output as string) || undefined,
    reflection: Array.isArray(item.reflection) ? (item.reflection as string[]) : undefined,
    download_url: undefined,
    data_source: (item.data_source as string) || undefined,
  };
}

function buildFallbackExperimentsFromArray(
  arr: Record<string, unknown>[],
): Record<string, LegacyArchiveExperiment[]> {
  const grouped: Record<string, LegacyArchiveExperiment[]> = {};
  for (const level of arr) {
    const badge = (level.badge as string) || "beginner";
    const items = Array.isArray(level.items) ? (level.items as Record<string, unknown>[]) : [];
    grouped[badge] = items.map((item) => agentItemToExperiment(item));
  }
  return grouped;
}

const FALLBACK_EXPERIMENTS = buildFallbackExperimentsFromArray(
  experimentLevels as unknown as Record<string, unknown>[],
);

function normalizeAgentsExperiments(raw: unknown): Record<string, LegacyArchiveExperiment[]> {
  if (Array.isArray(raw)) {
    return buildFallbackExperimentsFromArray(raw as Record<string, unknown>[]);
  }
  return normalizeExperimentsMap(raw, FALLBACK_EXPERIMENTS);
}

const CATEGORY_ICON_BY_KEY: Record<string, ReactNode> = {
  "核心框架": <Layers className="h-4 w-4 text-[var(--ws-color-primary)]" />,
  "开发工具": <Wrench className="h-4 w-4 text-[var(--ws-color-primary)]" />,
  "MCP生态": <Puzzle className="h-4 w-4 text-[var(--ws-color-primary)]" />,
  "向量数据库": <Cpu className="h-4 w-4 text-[var(--ws-color-primary)]" />,
  "可观测性": <BarChart3 className="h-4 w-4 text-[var(--ws-color-primary)]" />,
};

const AGENTS_ARCHIVE_CONFIG: SharedLegacyLearningArchiveConfig = {
  moduleKey: "agents",
  headerTitle: "AI 智能体 · 课程资料归档",
  headerSubtitle: "15 章百科学习书 · 知识体系 · 动手实验与工具箱",
  headerIcon: <Bot className="h-4 w-4" />,
  mindmapTitle: "AI 智能体知识体系导图",
  book: AGENTS_BOOK,
  defaultBookSlug: AGENTS_BOOK.chapters[0]?.slug ?? "agent-concept",
  defaultMindmapMarkdown: mindmapMd,
  resolveMindmapSlug: (text, bookData) => {
    const slug = AGENTS_MINDMAP_NODE_TO_SLUG[text.trim()];
    return slug && bookData.chapters.some((ch) => ch.slug === slug) ? slug : undefined;
  },
  defaultExperiments: FALLBACK_EXPERIMENTS,
  normalizeExperiments: normalizeAgentsExperiments,
  defaultTools: TOOLS_DATA,
  defaultResources: RESOURCES_DATA,
  categoryLabels: AGENT_TOOL_CATEGORY_LABELS,
  categoryIcons: CATEGORY_ICON_BY_KEY,
  difficultyLabels: DIFFICULTY_LABELS,
  resourceTypeConfig: RESOURCE_TYPE_CONFIG,
  experimentSearchPlaceholder: "搜索实验、工具或技能",
};

const LegacyLearningArchive: FC<LegacyLearningArchiveProps> = (props) => (
  <SharedLegacyLearningArchive {...props} config={AGENTS_ARCHIVE_CONFIG} />
);

export default LegacyLearningArchive;
