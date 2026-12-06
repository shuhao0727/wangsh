import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { readStorageJson, removeStorageItem, writeStorageJson } from "@/utils/safeStorage";
import type { ClassroomReportDraft, LessonStepKey } from "./types";

/**
 * 所有五步交互课堂共享的持久化字段子集。
 * 单课可在其上扩展任意本课专属交互进度字段。
 */
export interface ClassroomPersistedBase {
  labLogs: unknown[];
  passedPythonLevels: number[];
  reportDraft: ClassroomReportDraft;
  quizAnswers: Record<string, string>;
}

/**
 * 归一化读取到的本地课堂进度：兜底数组与报告草稿结构，防止旧版本缓存字段缺失导致崩溃。
 */
export function normalizeClassroomState<T extends ClassroomPersistedBase>(
  parsed: Partial<T> | null,
  fallback: T,
): T {
  if (!parsed || typeof parsed !== "object") {
    return fallback;
  }
  return {
    ...fallback,
    ...parsed,
    labLogs: Array.isArray(parsed.labLogs) ? parsed.labLogs : fallback.labLogs,
    passedPythonLevels: Array.isArray(parsed.passedPythonLevels)
      ? parsed.passedPythonLevels
      : fallback.passedPythonLevels,
    reportDraft: {
      ...fallback.reportDraft,
      ...(parsed.reportDraft && typeof parsed.reportDraft === "object" ? parsed.reportDraft : {}),
    },
    quizAnswers:
      parsed.quizAnswers && typeof parsed.quizAnswers === "object"
        ? parsed.quizAnswers
        : fallback.quizAnswers,
  };
}

/**
 * 统一的课堂本地状态持久化 Hook：
 * 自动完成安全读取、结构归一化、变更落盘与一键重置，替代各课重复的 loadState + useEffect 样板代码。
 */
export function usePersistedLessonState<T extends ClassroomPersistedBase>(
  storageKey: string,
  defaultState: T,
  normalize: (parsed: Partial<T> | null, fallback: T) => T = normalizeClassroomState,
): readonly [T, Dispatch<SetStateAction<T>>, () => void] {
  const [state, setState] = useState<T>(() =>
    normalize(readStorageJson<Partial<T> | null>(storageKey, null), defaultState),
  );

  useEffect(() => {
    writeStorageJson(storageKey, state);
  }, [storageKey, state]);

  const resetState = useCallback(() => {
    removeStorageItem(storageKey);
    setState(defaultState);
  }, [storageKey, defaultState]);

  return [state, setState, resetState] as const;
}

/**
 * 统一的五步课堂步骤导航 Hook：同步 URL `initialStep` 并在切步时回调 URL 更新与可选副作用。
 */
export function useLessonStep(
  initialStep: LessonStepKey = "intro",
  onChangeStepUrl?: (step: LessonStepKey) => void,
  onStepWillChange?: (next: LessonStepKey, subTab?: string) => void,
): readonly [LessonStepKey, (next: LessonStepKey, subTab?: string) => void] {
  const [step, setStep] = useState<LessonStepKey>(initialStep);

  useEffect(() => {
    setStep(initialStep);
  }, [initialStep]);

  const goStep = useCallback(
    (next: LessonStepKey, subTab?: string) => {
      setStep(next);
      onStepWillChange?.(next, subTab);
      onChangeStepUrl?.(next);
    },
    [onChangeStepUrl, onStepWillChange],
  );

  return [step, goStep] as const;
}
