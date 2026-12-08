/**
 * 《深度学习与大模型》高中选修交互课主入口（/it-technology/ai）
 * 统一复用跨课程五步动态课堂底座，已上线第 0～9 课共 10 节完整交互课堂
 */

import React, { lazy } from "react";
import { Brain } from "lucide-react";
import { CourseClassroomLayout } from "../../classroom/CourseClassroomLayout";
import type { LessonCompletionEvidence, LessonStepKey } from "../../classroom/types";
import { AI_CLASSROOM_LESSONS, AI_MODULE_GROUPS } from "./classroom/catalog";

type LessonComponentProps = {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
};

type LazyLessonComponent = React.LazyExoticComponent<React.ComponentType<LessonComponentProps>>;

const AiSafetyLesson = lazy(() =>
  import("./classroom/aiSafety/AiSafetyLesson").then((m) => ({ default: m.AiSafetyLesson })),
);
const BackpropLesson = lazy(() =>
  import("./classroom/backprop/BackpropLesson").then((m) => ({ default: m.BackpropLesson })),
);
const CnnLesson = lazy(() =>
  import("./classroom/cnn/CnnLesson").then((m) => ({ default: m.CnnLesson })),
);
const DiffusionLesson = lazy(() =>
  import("./classroom/diffusion/DiffusionLesson").then((m) => ({ default: m.DiffusionLesson })),
);
const LlmCotLesson = lazy(() =>
  import("./classroom/llmCot/LlmCotLesson").then((m) => ({ default: m.LlmCotLesson })),
);
const MlpLesson = lazy(() =>
  import("./classroom/MlpLesson").then((m) => ({ default: m.MlpLesson })),
);
const MlToDlLesson = lazy(() =>
  import("./classroom/mlToDl/MlToDlLesson").then((m) => ({ default: m.MlToDlLesson })),
);
const SamplingTempLesson = lazy(() =>
  import("./classroom/samplingTemp/SamplingTempLesson").then((m) => ({ default: m.SamplingTempLesson })),
);
const SelfAttentionLesson = lazy(() =>
  import("./classroom/selfAttention/SelfAttentionLesson").then((m) => ({ default: m.SelfAttentionLesson })),
);
const TokenEmbedLesson = lazy(() =>
  import("./classroom/tokenEmbed/TokenEmbedLesson").then((m) => ({ default: m.TokenEmbedLesson })),
);

const LegacyLearningArchive = lazy(() => import("./LegacyLearningArchive"));

const AI_LESSON_COMPONENTS: Record<string, LazyLessonComponent> = {
  "ml-to-dl": MlToDlLesson,
  "mlp-xor": MlpLesson,
  "backprop-act": BackpropLesson,
  "cnn-vision": CnnLesson,
  diffusion: DiffusionLesson,
  "token-embedding": TokenEmbedLesson,
  "self-attention": SelfAttentionLesson,
  "sampling-temp": SamplingTempLesson,
  "llm-cot": LlmCotLesson,
  "ai-safety": AiSafetyLesson,
};

interface AILearningPageProps {
  embedded?: boolean;
}

const AILearningPage: React.FC<AILearningPageProps> = ({ embedded = false }) => (
  <CourseClassroomLayout
    courseKey="ai"
    courseTitle="深度学习与大模型"
    courseSubtitle="高中选修"
    courseIcon={<Brain className="h-4 w-4" />}
    lessons={AI_CLASSROOM_LESSONS}
    moduleGroups={AI_MODULE_GROUPS}
    defaultLessonId="ml-to-dl"
    embedded={embedded}
    renderLesson={({ lesson, initialStep, onChangeStepUrl, completed, onMarkComplete }) => {
      const LessonComponent = AI_LESSON_COMPONENTS[lesson.id] ?? MlToDlLesson;
      return (
        <LessonComponent
          initialStep={initialStep}
          onChangeStepUrl={onChangeStepUrl}
          completed={completed}
          onMarkComplete={onMarkComplete}
        />
      );
    }}
    renderLegacyArchive={({ embedded: isEmb, onBackToClassroom }) => (
      <LegacyLearningArchive embedded={isEmb} onBackToClassroom={onBackToClassroom} />
    )}
  />
);

export default AILearningPage;
