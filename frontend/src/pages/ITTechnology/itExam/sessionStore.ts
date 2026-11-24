import type {
  DrawExamResponse,
  ExamAnswerValue,
  QuestionGradeResult,
  SubmitAttemptResponse,
} from "@/services/it/exam";

export type SessionTabKey = "choice" | "operation" | "comprehensive" | "mock";

export interface PersistedTabSession {
  session: DrawExamResponse;
  currentIndex: number;
  answers: Record<string, ExamAnswerValue>;
  grades: Record<number, QuestionGradeResult>;
  flaggedIds: number[];
  paperResult: SubmitAttemptResponse | null;
  elapsedSec: number;
  savedAt: number;
  serverElapsedSec?: number;
  serverRemainingSec?: number | null;
  timerSyncedAt?: number;
  serverDraftRevision?: number;
  cloudDirty?: boolean;
  dirtyAnswerKeys?: string[];
  lastSyncedAnswers?: Record<string, ExamAnswerValue>;
  // 每个页面会话已发送的最大草稿序号，保留到最新草稿回执到达。
  sentDraftSeqs?: Record<string, number>;
}

const STORAGE_PREFIX = "ws_it_exam_state_v2:";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function getStorageKey(userKey: string): string {
  return STORAGE_PREFIX + (userKey || "guest");
}

export function loadAllTabSessions(userKey: string): Partial<Record<SessionTabKey, PersistedTabSession>> {
  try {
    const raw = window.localStorage.getItem(getStorageKey(userKey));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PersistedTabSession>;
    if (!parsed || typeof parsed !== "object") return {};
    const now = Date.now();
    const result: Partial<Record<SessionTabKey, PersistedTabSession>> = {};
    (["choice", "operation", "comprehensive", "mock"] as SessionTabKey[]).forEach((tab) => {
      const item = parsed[tab];
      if (
        item &&
        item.session &&
        Array.isArray(item.session.questions) &&
        item.session.questions.length > 0 &&
        typeof item.savedAt === "number" &&
        now - item.savedAt < MAX_AGE_MS
      ) {
        result[tab] = item;
      }
    });
    return result;
  } catch {
    return {};
  }
}

export function saveTabSession(
  userKey: string,
  tab: SessionTabKey,
  data: PersistedTabSession | null,
): number {
  const now = Date.now();
  try {
    const all = loadAllTabSessions(userKey);
    if (data === null) {
      delete all[tab];
    } else {
      all[tab] = { ...data, savedAt: now };
    }
    window.localStorage.setItem(getStorageKey(userKey), JSON.stringify(all));
  } catch {
    // 忽略隐私模式或配额超限
  }
  return now;
}

export function formatSavedTime(ts: number | null): string {
  if (!ts) return "";
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return hh + ":" + mm + ":" + ss;
}

export function modeToSessionTab(mode: string): SessionTabKey {
  if (mode === "mock_random" || mode === "mock_paper") return "mock";
  if (mode === "operation") return "operation";
  if (mode === "comprehensive") return "comprehensive";
  return "choice";
}
