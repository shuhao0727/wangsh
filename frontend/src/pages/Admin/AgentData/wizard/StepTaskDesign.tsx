/**
 * 新建任务分析向导 — Step 2：教学设计与课堂锚点
 */
import type React from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  CONTROL_SURFACE_CLASS,
  FIELD_LABEL_CLASS,
  FOCUS_RING_CLASS,
  TASK_SHEET_OUTLINE_PRESETS,
  type TeacherMark,
} from "./types";

interface StepTaskDesignProps {
  taskSheet: string;
  onTaskSheetChange: (value: string) => void;
  onApplyPreset: (content: string) => void;
  teacherMarks: TeacherMark[];
  onAddTeacherMark: () => void;
  onRemoveTeacherMark: (index: number) => void;
  onUpdateTeacherMark: (index: number, field: "time" | "question", value: string) => void;
}

export const StepTaskDesign: React.FC<StepTaskDesignProps> = ({
  taskSheet,
  onTaskSheetChange,
  onApplyPreset,
  teacherMarks,
  onAddTeacherMark,
  onRemoveTeacherMark,
  onUpdateTeacherMark,
}) => {
  const taskSheetLines = taskSheet.trim() ? taskSheet.trim().split("\n").length : 0;

  return (
    <section aria-labelledby="wizard-step-2-title" className="space-y-6">
      <div className="border-b border-[var(--ws-color-border-secondary)] pb-4">
        <h2 id="wizard-step-2-title" className="text-base font-medium text-text-base">
          教学设计与课堂锚点
        </h2>
        <p className="mt-1 text-sm text-text-secondary">
          提供本课任务单（必填）与教师关键提问节点，帮助精准区分回应型与生成性问题。
        </p>
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="wizard-task-sheet" className={FIELD_LABEL_CLASS}>
            任务单内容
            <span className="ml-1 text-destructive" aria-hidden="true">
              *
            </span>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {TASK_SHEET_OUTLINE_PRESETS.map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={() => onApplyPreset(preset.content)}
                className={`rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] px-2.5 py-1 text-xs font-medium text-text-secondary transition-colors hover:border-[var(--ws-color-border)] hover:text-primary ${FOCUS_RING_CLASS}`}
              >
                + {preset.label}
              </button>
            ))}
            {taskSheet.trim().length > 0 && (
              <button
                type="button"
                onClick={() => onTaskSheetChange("")}
                className={`rounded-sm px-2 py-1 text-xs text-text-tertiary transition-colors hover:bg-error-soft hover:text-destructive ${FOCUS_RING_CLASS}`}
              >
                清空
              </button>
            )}
          </div>
        </div>

        <Textarea
          id="wizard-task-sheet"
          aria-label="任务单内容"
          className={`mt-2 min-h-48 resize-y border-[var(--ws-color-border)] bg-surface px-4 py-3 text-base leading-relaxed text-text-base ${FOCUS_RING_CLASS}`}
          placeholder={
            "粘贴任务单中的核心问题与探究要求...\n\n例如：\n1. 编写一个 for 循环打印 1 到 10\n2. 用 if 判断奇偶数"
          }
          value={taskSheet}
          onChange={(e) => onTaskSheetChange(e.target.value)}
        />
        <div className="mt-1.5 flex items-center justify-between text-xs text-text-tertiary">
          <span>第一行将自动作为本次分析的默认标题。</span>
          <span className="font-mono tabular-nums">
            {taskSheet.length} 字 · {taskSheetLines} 行
          </span>
        </div>
      </div>

      <div className="border-t border-[var(--ws-color-border-secondary)] pt-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className={FIELD_LABEL_CLASS}>教师提问标记</span>
              <span className="rounded-full bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-text-secondary">
                {teacherMarks.length} 条
              </span>
            </div>
            <p className="mt-0.5 text-xs text-text-tertiary">
              标记课堂中教师提出主问题的时刻；不填写时系统将自动识别教师提问锚点。
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={onAddTeacherMark}
            className="h-9 px-3.5 text-sm"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            添加提问节点
          </Button>
        </div>

        {teacherMarks.length === 0 ? (
          <div className="rounded-sm border border-dashed border-[var(--ws-color-border)] bg-[var(--ws-color-workspace-muted)] px-4 py-5 text-center text-xs text-text-tertiary">
            暂未添加教师提问标记。系统将根据对话时序自动识别教师主问题。
          </div>
        ) : (
          <div className="divide-y divide-[var(--ws-color-border-secondary)] overflow-hidden rounded-sm border border-[var(--ws-color-border-secondary)] bg-surface">
            {teacherMarks.map((mark, idx) => (
              <div
                key={`teacher-mark-${idx}`}
                className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center"
              >
                <span className="w-6 shrink-0 text-center font-mono text-xs font-medium tabular-nums text-text-tertiary">
                  {idx + 1}
                </span>
                <Input
                  type="time"
                  aria-label={`第 ${idx + 1} 条提问时间`}
                  value={mark.time}
                  onChange={(e) => onUpdateTeacherMark(idx, "time", e.target.value)}
                  className={`${CONTROL_SURFACE_CLASS} w-full shrink-0 font-mono tabular-nums sm:w-32`}
                />
                <Input
                  aria-label={`第 ${idx + 1} 条提问内容`}
                  value={mark.question}
                  onChange={(e) => onUpdateTeacherMark(idx, "question", e.target.value)}
                  className={`${CONTROL_SURFACE_CLASS} min-w-0 flex-1`}
                  placeholder="输入教师课堂提问内容或引导语"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => onRemoveTeacherMark(idx)}
                  aria-label={`移除第 ${idx + 1} 条提问标记`}
                  className="h-9 w-9 shrink-0 text-text-tertiary hover:bg-error-soft hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            ))}
          </div>
        )}
        {teacherMarks.some((m) => !m.time.trim() && m.question.trim()) && (
          <p className="mt-2 text-xs text-warning">
            提示：未填写时刻的提问节点不会计入课堂时间轴，请补充对应时刻。
          </p>
        )}
      </div>
    </section>
  );
};
