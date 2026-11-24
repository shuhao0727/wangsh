import type {
  DrawExamResponse,
  ExamAnswerValue,
  QuestionGradeResult,
} from "@/services/it/exam";
import type { PersistedTabSession } from "./sessionStore";
import { isQuestionAnswered } from "./utils";

export interface ServerTimingInput {
  duration_minutes?: number;
  elapsed_seconds?: number;
  remaining_seconds?: number | null;
  duration_seconds?: number;
  started_at?: string;
}

export interface TimerAnchor {
  serverElapsedSec: number;
  serverRemainingSec: number | null;
  timerSyncedAt: number;
}

function stableNormalize(val: unknown): unknown {
  if (val === null || val === undefined) return null;
  if (Array.isArray(val)) return val.map(stableNormalize);
  if (typeof val === "object") {
    const sorted: Record<string, unknown> = {};
    Object.keys(val as Record<string, unknown>)
      .sort()
      .forEach((k) => {
        sorted[k] = stableNormalize((val as Record<string, unknown>)[k]);
      });
    return sorted;
  }
  return val;
}

export function answerValuesEqual(a: ExamAnswerValue | undefined, b: ExamAnswerValue | undefined): boolean {
  const aAns = isQuestionAnswered(a);
  const bAns = isQuestionAnswered(b);
  if (!aAns && !bAns) return true;
  if (aAns !== bAns) return false;
  return JSON.stringify(stableNormalize(a)) === JSON.stringify(stableNormalize(b));
}

export function answerMapsEqual(
  a: Record<string, ExamAnswerValue> | undefined,
  b: Record<string, ExamAnswerValue> | undefined,
): boolean {
  const mapA = a || {};
  const mapB = b || {};
  const keys = new Set([...Object.keys(mapA), ...Object.keys(mapB)]);
  for (const k of keys) {
    if (!answerValuesEqual(mapA[k], mapB[k])) return false;
  }
  return true;
}

export function isGradedOfficeAnswer(val: ExamAnswerValue | undefined): boolean {
  if (!val || typeof val !== "object" || Array.isArray(val)) return false;
  if (!("uploaded_filename" in val)) return false;
  const filename = typeof val.uploaded_filename === "string" ? val.uploaded_filename.trim() : "";
  return filename.length > 0 && Boolean("graded" in val && val.graded);
}

function parseStartedAtElapsedSec(startedAt: string | undefined, nowMs: number): number {
  if (!startedAt) return 0;
  const parsed = Date.parse(startedAt);
  if (!Number.isFinite(parsed) || nowMs <= parsed) return 0;
  return Math.floor((nowMs - parsed) / 1000);
}

export function extractServerTiming(
  source: ServerTimingInput,
  fallbackDurationMinutes: number,
  nowMs: number,
): TimerAnchor {
  const durationMinutes = source.duration_minutes ?? fallbackDurationMinutes ?? 0;
  const totalSec = Math.max(0, durationMinutes * 60);

  if (totalSec > 0 && typeof source.remaining_seconds === "number" && Number.isFinite(source.remaining_seconds)) {
    const remainingSec = Math.max(0, Math.min(totalSec, Math.floor(source.remaining_seconds)));
    const elapsedSec =
      typeof source.elapsed_seconds === "number" && Number.isFinite(source.elapsed_seconds)
        ? Math.max(0, Math.floor(source.elapsed_seconds))
        : Math.max(0, totalSec - remainingSec);
    const parsedStart = source.started_at ? Date.parse(source.started_at) : NaN;
    const expectedSyncAt = Number.isFinite(parsedStart) ? parsedStart + (totalSec - remainingSec) * 1000 : NaN;
    const timerSyncedAt =
      Number.isFinite(expectedSyncAt) && expectedSyncAt <= nowMs && nowMs - expectedSyncAt < 1000
        ? expectedSyncAt
        : nowMs;
    return {
      serverElapsedSec: elapsedSec,
      serverRemainingSec: remainingSec,
      timerSyncedAt,
    };
  }

  if (typeof source.elapsed_seconds === "number" && Number.isFinite(source.elapsed_seconds)) {
    const elapsedSec = Math.max(0, Math.floor(source.elapsed_seconds));
    return {
      serverElapsedSec: elapsedSec,
      serverRemainingSec: totalSec > 0 ? Math.max(0, totalSec - elapsedSec) : null,
      timerSyncedAt: nowMs,
    };
  }

  const fromDuration = Math.max(0, Math.floor(source.duration_seconds || 0));
  const fromStart = totalSec > 0 ? parseStartedAtElapsedSec(source.started_at, nowMs) : 0;
  const elapsedSec = Math.max(fromDuration, fromStart);
  return {
    serverElapsedSec: elapsedSec,
    serverRemainingSec: totalSec > 0 ? Math.max(0, totalSec - elapsedSec) : null,
    timerSyncedAt: nowMs,
  };
}

export function computeEffectiveTimer(
  state: PersistedTabSession | null | undefined,
  nowMs: number,
): { elapsedSec: number; remainingSec: number } {
  if (!state) return { elapsedSec: 0, remainingSec: 0 };
  const totalSec = Math.max(0, (state.session.duration_minutes || 0) * 60);
  if (state.paperResult) {
    const finalElapsed = Math.max(0, Math.floor(state.elapsedSec || 0));
    return {
      elapsedSec: finalElapsed,
      remainingSec: totalSec > 0 ? Math.max(0, totalSec - finalElapsed) : 0,
    };
  }

  if (totalSec > 0) {
    if (typeof state.serverRemainingSec === "number" && typeof state.timerSyncedAt === "number") {
      const deltaSec = Math.max(0, Math.floor((nowMs - state.timerSyncedAt) / 1000));
      const remainingSec = Math.max(0, state.serverRemainingSec - deltaSec);
      const baseElapsed =
        typeof state.serverElapsedSec === "number"
          ? state.serverElapsedSec
          : Math.max(0, totalSec - state.serverRemainingSec);
      const elapsedSec = Math.min(totalSec, Math.max(baseElapsed + deltaSec, totalSec - remainingSec));
      return { elapsedSec, remainingSec };
    }
    const localElapsed = Math.max(0, Math.floor(state.elapsedSec || 0));
    return {
      elapsedSec: localElapsed,
      remainingSec: Math.max(0, totalSec - localElapsed),
    };
  }

  return {
    elapsedSec: Math.max(0, Math.floor(state.elapsedSec || 0)),
    remainingSec: 0,
  };
}

export function hasUnsavedLocalDraft(state: PersistedTabSession | null | undefined): boolean {
  if (!state || state.paperResult) return false;
  if (state.cloudDirty === true) return true;
  if ((state.dirtyAnswerKeys?.length ?? 0) > 0) return true;
  if (state.cloudDirty === undefined) {
    const baseline = state.lastSyncedAnswers ?? state.session.draft_answers ?? {};
    return !answerMapsEqual(state.answers, baseline);
  }
  return false;
}

export function sortedNumberArraysEqual(a: number[], b: number[]): boolean {
  const sa = Array.from(new Set(a)).sort((x, y) => x - y);
  const sb = Array.from(new Set(b)).sort((x, y) => x - y);
  if (sa.length !== sb.length) return false;
  return sa.every((v, idx) => v === sb[idx]);
}

function parseServerGrades(active: DrawExamResponse): Record<number, QuestionGradeResult> {
  const restored: Record<number, QuestionGradeResult> = {};
  if (active.graded_items) {
    Object.entries(active.graded_items).forEach(([k, v]) => {
      const idNum = Number(k);
      if (!Number.isNaN(idNum) && v) restored[idNum] = v;
    });
  }
  return restored;
}

export function mergeLocalWithServerAttempt(
  local: PersistedTabSession | undefined,
  active: DrawExamResponse,
  nowMs: number,
): { nextSession: PersistedTabSession; shouldMarkDirty: boolean; cloudChangedAnswers: boolean } {
  const timing = extractServerTiming(active, active.duration_minutes, nowMs);
  const serverAnswers = active.draft_answers || {};
  const serverGrades = parseServerGrades(active);
  const serverRev = active.draft_revision ?? 0;
  const clampedServerIdx = Math.min(active.current_index ?? 0, Math.max(0, active.questions.length - 1));

  if (!local || local.session.attempt_id !== active.attempt_id || local.paperResult) {
    return {
      nextSession: {
        session: active,
        currentIndex: clampedServerIdx,
        answers: { ...serverAnswers },
        grades: serverGrades,
        flaggedIds: active.flagged_ids || [],
        paperResult: null,
        elapsedSec: timing.serverElapsedSec,
        savedAt: nowMs,
        serverElapsedSec: timing.serverElapsedSec,
        serverRemainingSec: timing.serverRemainingSec,
        timerSyncedAt: timing.timerSyncedAt,
        serverDraftRevision: serverRev,
        cloudDirty: false,
        dirtyAnswerKeys: [],
        lastSyncedAnswers: { ...serverAnswers },
      },
      shouldMarkDirty: false,
      cloudChangedAnswers: false,
    };
  }

  const serverIsStale =
    typeof active.draft_revision === "number" &&
    typeof local.serverDraftRevision === "number" &&
    active.draft_revision < local.serverDraftRevision;
  if (serverIsStale) {
    const curTimer = computeEffectiveTimer(local, nowMs);
    const shouldAdvanceTimer = timing.serverElapsedSec > curTimer.elapsedSec;
    return {
      nextSession: {
        ...local,
        ...(shouldAdvanceTimer
          ? {
              elapsedSec: timing.serverElapsedSec,
              serverElapsedSec: timing.serverElapsedSec,
              serverRemainingSec: timing.serverRemainingSec,
              timerSyncedAt: timing.timerSyncedAt,
            }
          : {}),
      },
      shouldMarkDirty: hasUnsavedLocalDraft(local),
      cloudChangedAnswers: false,
    };
  }

  const localIsDirty = hasUnsavedLocalDraft(local);
  const explicitDirtyKeys = new Set(local.dirtyAnswerKeys || []);
  const mergedAnswers: Record<string, ExamAnswerValue> = { ...serverAnswers };
  const localBaseRev =
    typeof local.serverDraftRevision === "number"
      ? local.serverDraftRevision
      : typeof local.session.draft_revision === "number"
        ? local.session.draft_revision
        : 0;
  const serverIsStrictlyNewer =
    typeof active.draft_revision === "number" && active.draft_revision > localBaseRev;
  const baseAnswers = local.lastSyncedAnswers ?? local.session.draft_answers ?? {};
  const isServerSupersededKey = (k: string): boolean => {
    const serverGrade = serverGrades[Number(k)];
    if (isGradedOfficeAnswer(serverAnswers[k]) ||
        serverGrade?.question_type === "op_excel" || serverGrade?.question_type === "op_access") {
      return true;
    }
    if (!serverIsStrictlyNewer) return false;
    const writer = active.question_writers?.[k];
    if (writer && writer.rev > localBaseRev) {
      const sentSeq = writer.session && local.sentDraftSeqs?.[writer.session];
      return !(
        explicitDirtyKeys.has(k) &&
        typeof sentSeq === "number" && writer.seq !== null && writer.seq <= sentSeq
      );
    }
    return !answerValuesEqual(serverAnswers[k], baseAnswers[k]) || Boolean(serverGrade);
  };

  if (explicitDirtyKeys.size > 0) {
    for (const k of explicitDirtyKeys) {
      if (isServerSupersededKey(k)) {
        continue;
      }
      if (k in local.answers) {
        mergedAnswers[k] = local.answers[k];
      } else {
        delete mergedAnswers[k];
      }
    }
    if (local.cloudDirty !== false) {
      for (const [k, v] of Object.entries(local.answers)) {
        if (isServerSupersededKey(k)) continue;
        if (isQuestionAnswered(v) && !isQuestionAnswered(serverAnswers[k]) && !explicitDirtyKeys.has(k)) {
          mergedAnswers[k] = v;
        }
      }
    }
  } else if (local.cloudDirty === true) {
    for (const [k, v] of Object.entries(local.answers)) {
      if (isServerSupersededKey(k)) continue;
      if (serverIsStrictlyNewer && isQuestionAnswered(serverAnswers[k])) continue;
      mergedAnswers[k] = v;
    }
    if (local.lastSyncedAnswers) {
      for (const k of Object.keys(local.lastSyncedAnswers)) {
        if (!(k in local.answers) && !isServerSupersededKey(k)) {
          delete mergedAnswers[k];
        }
      }
    }
  } else if (localIsDirty) {
    for (const [k, v] of Object.entries(local.answers)) {
      if (isServerSupersededKey(k)) continue;
      if (serverIsStrictlyNewer && isQuestionAnswered(serverAnswers[k])) continue;
      if (isQuestionAnswered(v) && !answerValuesEqual(v, serverAnswers[k])) {
        mergedAnswers[k] = v;
      }
    }
  }

  const mergedGrades: Record<number, QuestionGradeResult> = { ...local.grades, ...serverGrades };
  for (const qidStr of Object.keys(mergedGrades)) {
    const idNum = Number(qidStr);
    const g = mergedGrades[idNum];
    if (!g || g.question_type === "op_excel" || g.question_type === "op_access") continue;
    const differsFromServer = !answerValuesEqual(mergedAnswers[qidStr], serverAnswers[qidStr]);
    const staleLocalOnlyGrade =
      !(idNum in serverGrades) && !answerValuesEqual(mergedAnswers[qidStr], local.answers[qidStr]);
    if (differsFromServer || staleLocalOnlyGrade) {
      delete mergedGrades[idNum];
    }
  }

  const serverFlags = active.flagged_ids || [];
  const baseFlags = local.session.flagged_ids || [];
  const serverChangedFlags = !sortedNumberArraysEqual(serverFlags, baseFlags);
  const localChangedFlags = !sortedNumberArraysEqual(local.flaggedIds, baseFlags);
  const keepLocalFlags = localIsDirty && (!serverIsStrictlyNewer || (localChangedFlags && !serverChangedFlags));
  const mergedFlaggedIds = keepLocalFlags ? [...local.flaggedIds] : serverFlags;

  const baseIdx = local.session.current_index ?? 0;
  const localChangedIdx = local.currentIndex !== baseIdx;
  const serverChangedIdx = clampedServerIdx !== baseIdx;
  const mergedIndex =
    localIsDirty && (!serverIsStrictlyNewer || (localChangedIdx && !serverChangedIdx))
      ? Math.min(local.currentIndex, Math.max(0, active.questions.length - 1))
      : Math.min(
          Math.max(0, serverIsStrictlyNewer ? clampedServerIdx : local.currentIndex ?? clampedServerIdx),
          Math.max(0, active.questions.length - 1),
        );

  const dirtyAnswerKeys = Array.from(new Set([...Object.keys(mergedAnswers), ...Object.keys(serverAnswers)])).filter(
    (k) => !answerValuesEqual(mergedAnswers[k], serverAnswers[k]),
  );
  const flagsDiffer = keepLocalFlags && !sortedNumberArraysEqual(mergedFlaggedIds, serverFlags);
  const indexDiffers = localIsDirty && mergedIndex !== clampedServerIdx;
  const shouldMarkDirty = dirtyAnswerKeys.length > 0 || flagsDiffer || indexDiffers;

  const isMock = active.duration_minutes > 0;
  const nextElapsed = isMock
    ? timing.serverElapsedSec
    : Math.max(local.elapsedSec || 0, timing.serverElapsedSec);
  const cloudChangedAnswers = !answerMapsEqual(local.answers, mergedAnswers);

  return {
    nextSession: {
      ...local,
      session: active,
      currentIndex: mergedIndex,
      answers: mergedAnswers,
      grades: mergedGrades,
      flaggedIds: mergedFlaggedIds,
      paperResult: null,
      elapsedSec: nextElapsed,
      savedAt: nowMs,
      serverElapsedSec: timing.serverElapsedSec,
      serverRemainingSec: timing.serverRemainingSec,
      timerSyncedAt: timing.timerSyncedAt,
      serverDraftRevision: Math.max(local.serverDraftRevision ?? 0, serverRev),
      cloudDirty: shouldMarkDirty,
      dirtyAnswerKeys,
      lastSyncedAnswers: { ...serverAnswers },
    },
    shouldMarkDirty,
    cloudChangedAnswers,
  };
}

export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = (err as { name?: unknown }).name;
  const code = (err as { code?: unknown }).code;
  return name === "AbortError" || name === "CanceledError" || code === "ERR_CANCELED";
}
