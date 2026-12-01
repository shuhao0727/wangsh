/**
 * 《深度学习与大模型》高中选修交互课主入口（/it-technology/ai）
 * 统一复用跨课程五步动态课堂底座，已上线第 0～9 课共 10 节完整交互课堂
 */

import React, { lazy } from "react";
import { Brain } from "lucide-react";
import { CourseClassroomLayout } from "../../classroom/CourseClassroomLayout";
import { AI_CLASSROOM_LESSONS, AI_MODULE_GROUPS } from "./classroom/catalog";
import { AiSafetyLesson } from "./classroom/aiSafety/AiSafetyLesson";
import { BackpropLesson } from "./classroom/backprop/BackpropLesson";
import { CnnLesson } from "./classroom/cnn/CnnLesson";
import { DiffusionLesson } from "./classroom/diffusion/DiffusionLesson";
import { LlmCotLesson } from "./classroom/llmCot/LlmCotLesson";
import { MlpLesson } from "./classroom/MlpLesson";
import { MlToDlLesson } from "./classroom/mlToDl/MlToDlLesson";
import { SamplingTempLesson } from "./classroom/samplingTemp/SamplingTempLesson";
import { SelfAttentionLesson } from "./classroom/selfAttention/SelfAttentionLesson";
import { TokenEmbedLesson } from "./classroom/tokenEmbed/TokenEmbedLesson";

const LegacyLearningArchive = lazy(() => import("./LegacyLearningArchive"));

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
      if (lesson.id === "mlp-xor") {
        return (
          <MlpLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "backprop-act") {
        return (
          <BackpropLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "cnn-vision") {
        return (
          <CnnLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "diffusion") {
        return (
          <DiffusionLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "token-embedding") {
        return (
          <TokenEmbedLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "self-attention") {
        return (
          <SelfAttentionLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "sampling-temp") {
        return (
          <SamplingTempLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "llm-cot") {
        return (
          <LlmCotLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "ai-safety") {
        return (
          <AiSafetyLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      return (
        <MlToDlLesson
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
