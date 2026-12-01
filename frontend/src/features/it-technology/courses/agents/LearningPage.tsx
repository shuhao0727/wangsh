/**
 * 《AI 智能体》高中选修交互课主入口（/it-technology/agents）
 * 统一复用跨课程五步动态课堂底座，第 0～9 课全部 10/10 已上线
 */

import React, { lazy } from "react";
import { Bot } from "lucide-react";
import { CourseClassroomLayout } from "../../classroom/CourseClassroomLayout";
import { AGENTS_CLASSROOM_LESSONS, AGENTS_MODULE_GROUPS } from "./classroom/catalog";
import { AgentCapstoneLesson } from "./classroom/agentCapstone/AgentCapstoneLesson";
import { BareVsAgentLesson } from "./classroom/bareVsAgent/BareVsAgentLesson";
import { MemorySlotsLesson } from "./classroom/memorySlots/MemorySlotsLesson";
import { MultiAgentLesson } from "./classroom/multiAgent/MultiAgentLesson";
import { PersonaJsonLesson } from "./classroom/personaJson/PersonaJsonLesson";
import { PromptInjectionLesson } from "./classroom/promptInjection/PromptInjectionLesson";
import { RagHandbookLesson } from "./classroom/ragHandbook/RagHandbookLesson";
import { ReactPlanningLesson } from "./classroom/reactPlanning/ReactPlanningLesson";
import { ReflectionLesson } from "./classroom/reflection/ReflectionLesson";
import { ToolUseLesson } from "./classroom/ToolUseLesson";

const LegacyLearningArchive = lazy(() => import("./LegacyLearningArchive"));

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
      if (lesson.id === "persona-json") {
        return (
          <PersonaJsonLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "tool-use") {
        return (
          <ToolUseLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "rag-handbook") {
        return (
          <RagHandbookLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "memory-slots") {
        return (
          <MemorySlotsLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "react-planning") {
        return (
          <ReactPlanningLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "reflection") {
        return (
          <ReflectionLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "multi-agent") {
        return (
          <MultiAgentLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "prompt-injection") {
        return (
          <PromptInjectionLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "agent-capstone") {
        return (
          <AgentCapstoneLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      return (
        <BareVsAgentLesson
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
