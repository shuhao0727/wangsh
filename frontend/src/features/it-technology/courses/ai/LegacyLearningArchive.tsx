/**
 * 深度学习与大模型课程资料归档入口（薄配置包装，复用 SharedLegacyLearningArchive）。
 */

import type { FC, ReactNode } from "react";
import {
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FlaskConical,
  Map as MapIcon,
  Sparkles,
  Wrench,
} from "lucide-react";

import { AI_BOOK } from "@/features/it-technology/courses/ai/book";
import {
  CATEGORY_LABELS,
  DIFFICULTY_LABELS,
  EXPERIMENTS,
  MINDMAP_MARKDOWN,
  RESOURCE_TYPE_CONFIG,
  RESOURCES_DATA,
  TOOLS_DATA,
} from "@/features/it-technology/courses/ai/content";
import {
  SharedLegacyLearningArchive,
  type LegacyLearningArchiveProps,
  type SharedLegacyLearningArchiveConfig,
} from "@/features/it-technology/learning/SharedLegacyLearningArchive";

const CATEGORY_ICON_BY_KEY: Record<string, ReactNode> = {
  "llm-platforms": <Sparkles className="h-4 w-4 text-[var(--ws-color-primary)]" />,
  "dev-frameworks": <Wrench className="h-4 w-4 text-[var(--ws-color-primary)]" />,
  "vector-dbs": <BookOpen className="h-4 w-4 text-[var(--ws-color-primary)]" />,
  "image-gen": <FlaskConical className="h-4 w-4 text-[var(--ws-color-primary)]" />,
  "agent-frameworks": <MapIcon className="h-4 w-4 text-[var(--ws-color-primary)]" />,
  evaluation: <CheckCircle2 className="h-4 w-4 text-[var(--ws-color-primary)]" />,
  "cloud-platforms": <ExternalLink className="h-4 w-4 text-[var(--ws-color-primary)]" />,
};

const AI_MINDMAP_NODE_TO_SLUG: Record<string, string> = {
  "GPT 系列": "llm-pretraining",
  "BERT 系列": "finetune-alignment",
  Transformer: "transformer-attention",
  "RAG (检索增强生成)": "nlp-rag",
  CNN: "cnn-vision",
  "卷积神经网络 (CNN)": "cnn-vision",
  "强化学习": "reinforcement-learning",
  "扩散模型": "generative-ai-apps",
};

const AI_ARCHIVE_CONFIG: SharedLegacyLearningArchiveConfig = {
  moduleKey: "ai",
  headerTitle: "深度学习与大模型 · 资料归档",
  headerSubtitle: "系统化学习路径 · 知识体系 · 实战项目",
  headerIcon: <Sparkles className="h-4 w-4" />,
  mindmapTitle: "人工智能知识体系导图",
  book: AI_BOOK,
  defaultBookSlug: AI_BOOK.chapters[0]?.slug ?? "symbolic-search",
  defaultMindmapMarkdown: MINDMAP_MARKDOWN,
  resolveMindmapSlug: (text) => AI_MINDMAP_NODE_TO_SLUG[text],
  defaultExperiments: EXPERIMENTS,
  defaultTools: TOOLS_DATA,
  defaultResources: RESOURCES_DATA,
  categoryLabels: CATEGORY_LABELS,
  categoryIcons: CATEGORY_ICON_BY_KEY,
  difficultyLabels: DIFFICULTY_LABELS,
  resourceTypeConfig: RESOURCE_TYPE_CONFIG,
};

const LegacyLearningArchive: FC<LegacyLearningArchiveProps> = (props) => (
  <SharedLegacyLearningArchive {...props} config={AI_ARCHIVE_CONFIG} />
);

export default LegacyLearningArchive;
