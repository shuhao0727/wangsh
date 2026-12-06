/**
 * 机器学习课程资料归档入口（薄配置包装，复用 SharedLegacyLearningArchive）。
 */

import type { FC, ReactNode } from "react";
import {
  BarChart3,
  Brain,
  Building2,
  Database,
  FlaskConical,
  GraduationCap,
  Sparkles,
  Zap,
} from "lucide-react";

import { ML_BOOK } from "@/features/it-technology/courses/ml/book";
import {
  CATEGORY_LABELS,
  DIFFICULTY_LABELS,
  EXPERIMENTS,
  MINDMAP_MARKDOWN,
  RESOURCE_TYPE_CONFIG,
  RESOURCES_DATA,
  TOOLS_DATA,
} from "@/features/it-technology/courses/ml/content";
import {
  SharedLegacyLearningArchive,
  type LegacyLearningArchiveProps,
  type SharedLegacyLearningArchiveConfig,
} from "@/features/it-technology/learning/SharedLegacyLearningArchive";

const CATEGORY_ICON_BY_KEY: Record<string, ReactNode> = {
  "python-libs": <Brain className="h-4 w-4 text-[var(--ws-color-primary)]" />,
  "ml-frameworks": <Sparkles className="h-4 w-4 text-[var(--ws-color-primary)]" />,
  "data-tools": <Database className="h-4 w-4 text-[var(--ws-color-primary)]" />,
  visualization: <BarChart3 className="h-4 w-4 text-[var(--ws-color-primary)]" />,
  deployment: <Building2 className="h-4 w-4 text-[var(--ws-color-primary)]" />,
  "experiment-tracking": <FlaskConical className="h-4 w-4 text-[var(--ws-color-primary)]" />,
  "llm-tools": <GraduationCap className="h-4 w-4 text-[var(--ws-color-primary)]" />,
  "cloud-platforms": <Zap className="h-4 w-4 text-[var(--ws-color-primary)]" />,
};

const ML_MINDMAP_NODE_TO_SLUG: Record<string, string> = {
  "K近邻 (KNN)": "math-foundations",
  "朴素贝叶斯": "python-data-stack",
  "决策树": "data-cleaning",
  "随机森林": "supervised-learning",
  "支持向量机 (SVM)": "unsupervised-learning",
  "逻辑回归": "model-evaluation",
  "线性回归": "feature-engineering",
  "模型评估": "ensemble-learning",
  "K-Means": "deep-learning",
  PCA: "nlp",
  "Q-Learning": "computer-vision",
  "神经网络基础": "recommendation-systems",
  "卷积神经网络 (CNN)": "rag",
  "特征工程": "mlops",
  "损失函数": "portfolio",
};

const ML_ARCHIVE_CONFIG: SharedLegacyLearningArchiveConfig = {
  moduleKey: "ml",
  headerTitle: "机器学习学习中心",
  headerSubtitle: "系统化学习路径 · 知识体系 · 实战项目",
  headerIcon: <Brain className="h-4 w-4" />,
  mindmapTitle: "机器学习知识体系导图",
  book: ML_BOOK,
  defaultBookSlug: ML_BOOK.chapters[0]?.slug ?? "overview",
  defaultMindmapMarkdown: MINDMAP_MARKDOWN,
  resolveMindmapSlug: (text) => ML_MINDMAP_NODE_TO_SLUG[text],
  defaultExperiments: EXPERIMENTS,
  defaultTools: TOOLS_DATA,
  defaultResources: RESOURCES_DATA,
  categoryLabels: CATEGORY_LABELS,
  categoryIcons: CATEGORY_ICON_BY_KEY,
  difficultyLabels: DIFFICULTY_LABELS,
  resourceTypeConfig: RESOURCE_TYPE_CONFIG,
  preserveLegacyStages: true,
};

const LegacyLearningArchive: FC<LegacyLearningArchiveProps> = (props) => (
  <SharedLegacyLearningArchive {...props} config={ML_ARCHIVE_CONFIG} />
);

export default LegacyLearningArchive;
