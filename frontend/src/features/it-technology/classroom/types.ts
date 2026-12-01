export type LessonStepKey = "intro" | "explore" | "theory" | "experiment" | "report";

export interface LessonStepMeta {
  key: LessonStepKey;
  index: number;
  label: string;
  shortLabel: string;
  minutes: number;
  goal: string;
}

export const FIVE_STEP_FLOW: LessonStepMeta[] = [
  {
    key: "intro",
    index: 1,
    label: "情景引入",
    shortLabel: "情景",
    minutes: 4,
    goal: "60 秒互动热身赛，激发好奇心并引出本课核心问题",
  },
  {
    key: "explore",
    index: 2,
    label: "小组探究",
    shortLabel: "探究",
    minutes: 8,
    goal: "亲手编辑动态数据并实时观察结果变化，形成猜想与疑问",
  },
  {
    key: "theory",
    index: 3,
    label: "理论讲解",
    shortLabel: "理论",
    minutes: 8,
    goal: "4 页可交互动态图解，逐一拆解底层机制与核心原理",
  },
  {
    key: "experiment",
    index: 4,
    label: "试验探究",
    shortLabel: "试验",
    minutes: 12,
    goal: "攻防破局游戏 + 自由造场景 + 真实科学实验室 + Python 真代码接管",
  },
  {
    key: "report",
    index: 5,
    label: "小组汇报",
    shortLabel: "汇报",
    minutes: 8,
    goal: "自动汇总战绩与实验证据，大屏展示并完成当堂微检验",
  },
];

export interface ClassroomLessonMeta {
  id: string;
  number: number;
  moduleGroup: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  scenarioTag: string;
  coreIdea: string;
  durationMinutes: number;
  status: "ready" | "planned";
  highlights: string[];
}

export interface ClassroomQuizQuestion {
  id: string;
  prompt: string;
  options: { key: string; text: string }[];
  answer: string;
  explanation: string;
}

/**
 * 按给定答案序列重排选项，避免整套题库正确答案全部落在同一个键上。
 * 只改变选项顺序和 key，不改变题干、选项文本、答案含义与解释。
 */
export function rebalanceQuizOptions(
  questions: ClassroomQuizQuestion[],
  targetKeys: string[],
): ClassroomQuizQuestion[] {
  const baseKeys = ["A", "B", "C", "D"];
  if (targetKeys.length === 0) return questions;
  return questions.map((question, index) => {
    const optionCount = question.options.length;
    if (optionCount === 0) return question;
    const keys =
      optionCount <= baseKeys.length
        ? baseKeys.slice(0, optionCount)
        : question.options.map((option, optionIndex) => baseKeys[optionIndex] ?? option.key);
    const rawTarget = targetKeys[index % targetKeys.length];
    const directIndex = keys.indexOf(rawTarget);
    const baseIndex = baseKeys.indexOf(rawTarget);
    const targetIndex =
      directIndex >= 0
        ? directIndex
        : baseIndex >= 0
          ? baseIndex % keys.length
          : -1;
    const correct = question.options.find((option) => option.key === question.answer);
    if (!correct || targetIndex < 0) return question;
    const resolvedKey = keys[targetIndex];
    const others = question.options.filter((option) => option.key !== question.answer);
    const reordered = [...others];
    reordered.splice(targetIndex, 0, correct);
    return {
      ...question,
      answer: resolvedKey,
      options: reordered.map((option, optionIndex) => ({
        ...option,
        key: keys[optionIndex] ?? option.key,
      })),
    };
  });
}

export interface ClassroomReportDraft {
  groupName: string;
  members: string;
  section1: string;
  section2: string;
  section3: string;
}

export interface ReportMetricCard {
  label: string;
  value: string;
  sub: string;
  highlight?: boolean;
  jumpLabel?: string;
  jumpStep?: LessonStepKey;
  /** 跳转到某一步时的默认子分页（如课堂内的 闯关/评估台/Python）。 */
  jumpSubTab?: string;
}

/** 完成本课时一并提交的当堂评价证据，供课程进度记录。 */
export interface LessonCompletionEvidence {
  quizCorrect?: number;
  quizTotal?: number;
  quizAnswers?: Record<string, string>;
}
