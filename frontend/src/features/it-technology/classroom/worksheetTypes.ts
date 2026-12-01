import type { ClassroomReportDraft, ReportMetricCard } from "./types";

export type WorksheetDownloadMode = "blank" | "filled";

export interface WorksheetTableSpec {
  title: string;
  columns: string[];
  /** 每列宽百分比（合计建议 100），不填则按列数均分 */
  colWidthsPct?: number[];
  /** 表格初始行：留空字符串 "" 会渲染为可书写/填写格子 */
  rows: string[][];
  note?: string;
}

export interface WorksheetPromptItem {
  label: string;
  hint?: string;
  answerLines?: number;
}

export interface WorksheetPythonItem {
  level: 1 | 2 | 3;
  title: string;
}

export interface LessonWorksheetTemplate {
  lessonId: string;
  courseTitle: string;
  lessonNumber: number;
  shortTitle: string;
  lessonTitle: string;
  durationMinutes: number;
  coreGoal: string;
  step1Intro: {
    title: string;
    prompt: string;
    recordHint: string;
  };
  step2Explore: {
    title: string;
    guide: string;
    table: WorksheetTableSpec;
  };
  step3Theory: {
    title: string;
    prompts: WorksheetPromptItem[];
  };
  step4Experiment: {
    title: string;
    guide: string;
    table?: WorksheetTableSpec;
    discoveryPrompt: string;
    pythonLevels: WorksheetPythonItem[];
    sandboxPrompt: string;
  };
  step5Report: {
    title: string;
    sectionLabels: [string, string, string];
    reflectionPrompt: string;
  };
}

export interface LessonWorksheetLiveData {
  draft: ClassroomReportDraft;
  cards: ReportMetricCard[];
  passedPythonLevels: number[];
  quizCorrect: number;
  quizTotal: number;
  quizAnswered: number;
  extraRecords?: { label: string; value: string }[];
}

export function hasLiveWorksheetProgress(liveData?: LessonWorksheetLiveData): boolean {
  if (!liveData) return false;
  const { draft, passedPythonLevels, quizAnswered } = liveData;
  if (
    draft.groupName.trim().length > 0 ||
    draft.members.trim().length > 0 ||
    draft.section1.trim().length > 0 ||
    draft.section2.trim().length > 0 ||
    draft.section3.trim().length > 0
  ) {
    return true;
  }
  return passedPythonLevels.length > 0 || quizAnswered > 0;
}
