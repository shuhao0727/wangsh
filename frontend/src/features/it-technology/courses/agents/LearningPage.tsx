/**
 * 《AI 智能体》高中选修交互课主入口（/it-technology/agents）
 * 统一复用跨课程五步动态课堂底座，第 0～9 课全部 10/10 已上线
 */

import React, { lazy } from "react";
import { Bot } from "lucide-react";
import { CourseClassroomLayout } from "../../classroom/CourseClassroomLayout";
import type { LessonCompletionEvidence, LessonStepKey } from "../../classroom/types";
import { AGENTS_CLASSROOM_LESSONS, AGENTS_MODULE_GROUPS } from "./classroom/catalog";

type LessonComponentProps = {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
};

type LazyLessonComponent = React.LazyExoticComponent<React.ComponentType<LessonComponentProps>>;

const AgentCapstoneLesson = lazy(() =>
  import("./classroom/agentCapstone/AgentCapstoneLesson").then((m) => ({ default: m.AgentCapstoneLesson })),
);
const BareVsAgentLesson = lazy(() =>
  import("./classroom/bareVsAgent/BareVsAgentLesson").then((m) => ({ default: m.BareVsAgentLesson })),
);
const MemorySlotsLesson = lazy(() =>
  import("./classroom/memorySlots/MemorySlotsLesson").then((m) => ({ default: m.MemorySlotsLesson })),
);
const MultiAgentLesson = lazy(() =>
  import("./classroom/multiAgent/MultiAgentLesson").then((m) => ({ default: m.MultiAgentLesson })),
);
const PersonaJsonLesson = lazy(() =>
  import("./classroom/personaJson/PersonaJsonLesson").then((m) => ({ default: m.PersonaJsonLesson })),
);
const PromptInjectionLesson = lazy(() =>
  import("./classroom/promptInjection/PromptInjectionLesson").then((m) => ({ default: m.PromptInjectionLesson })),
);
const RagHandbookLesson = lazy(() =>
  import("./classroom/ragHandbook/RagHandbookLesson").then((m) => ({ default: m.RagHandbookLesson })),
);
const ReactPlanningLesson = lazy(() =>
  import("./classroom/reactPlanning/ReactPlanningLesson").then((m) => ({ default: m.ReactPlanningLesson })),
);
const ReflectionLesson = lazy(() =>
  import("./classroom/reflection/ReflectionLesson").then((m) => ({ default: m.ReflectionLesson })),
);
const ToolUseLesson = lazy(() =>
  import("./classroom/ToolUseLesson").then((m) => ({ default: m.ToolUseLesson })),
);

const LegacyLearningArchive = lazy(() => import("./LegacyLearningArchive"));

const AGENTS_LESSON_COMPONENTS: Record<string, LazyLessonComponent> = {
  "bare-vs-agent": BareVsAgentLesson,
  "persona-json": PersonaJsonLesson,
  "tool-use": ToolUseLesson,
  "rag-handbook": RagHandbookLesson,
  "memory-slots": MemorySlotsLesson,
  "react-planning": ReactPlanningLesson,
  reflection: ReflectionLesson,
  "multi-agent": MultiAgentLesson,
  "prompt-injection": PromptInjectionLesson,
  "agent-capstone": AgentCapstoneLesson,
};

interface AgentsLearningPageProps {
  embedded?: boolean;
}

const AgentsLearningPage: React.FC<AgentsLearningPageProps> = ({ embedded = false }) => (
  <CourseClassroomLayout
    courseKey="agents"
    courseTitle="AI 智能体"
    courseSubtitle="高中选修"
    courseIcon={<Bot className="h-4 w-4" />}
    lessons={AGENTS_CLASSROOM_LESSONS}
    moduleGroups={AGENTS_MODULE_GROUPS}
    defaultLessonId="bare-vs-agent"
    embedded={embedded}
    renderLesson={({ lesson, initialStep, onChangeStepUrl, completed, onMarkComplete }) => {
      const LessonComponent = AGENTS_LESSON_COMPONENTS[lesson.id] ?? BareVsAgentLesson;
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

export default AgentsLearningPage;
