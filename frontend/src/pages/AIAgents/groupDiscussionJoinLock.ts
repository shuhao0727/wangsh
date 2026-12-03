export type JoinLockHint = {
  lockedGroupNo: string | null;
  remainingSeconds: number;
  expiresAt: number;
  rawMessage: string;
};

const COMBINED_JOIN_LOCK_PATTERN = /组号已锁定为\s*([^\s，,组]+)\s*组?\s*[，,]\s*切换小组需等待\s*\d+\s*秒[（(]还剩\s*(\d+)\s*秒[）)]/;
const LEGACY_JOIN_LOCK_PATTERN = /组号已锁定为\s*([^\s，,组]+)\s*组?\s*[，,]\s*(\d+)\s*秒内不可更改/;
const WAIT_ONLY_JOIN_LOCK_PATTERN = /切换小组需等待\s*\d+\s*秒[（(]还剩\s*(\d+)\s*秒[）)]/;

export const parseJoinLockHint = (
  message?: string | null,
  nowMs: number = Date.now(),
  fallbackLockedGroupNo?: string | null,
): JoinLockHint | null => {
  const text = (message || "").trim();
  if (!text) return null;

  let lockedGroupNo: string | null = null;
  let remainingSeconds = 0;

  const combined = text.match(COMBINED_JOIN_LOCK_PATTERN);
  if (combined) {
    lockedGroupNo = String(combined[1] || "").trim() || null;
    remainingSeconds = Math.max(0, Number(combined[2] || 0));
  } else {
    const legacy = text.match(LEGACY_JOIN_LOCK_PATTERN);
    if (legacy) {
      lockedGroupNo = String(legacy[1] || "").trim() || null;
      remainingSeconds = Math.max(0, Number(legacy[2] || 0));
    } else {
      const waitOnly = text.match(WAIT_ONLY_JOIN_LOCK_PATTERN);
      if (!waitOnly) return null;
      const fallback = String(fallbackLockedGroupNo || "").trim();
      lockedGroupNo = fallback || null;
      remainingSeconds = Math.max(0, Number(waitOnly[1] || 0));
    }
  }

  if (remainingSeconds <= 0) {
    return null;
  }
  return {
    lockedGroupNo,
    remainingSeconds,
    expiresAt: nowMs + remainingSeconds * 1000,
    rawMessage: text,
  };
};

export const getJoinLockRemainingSeconds = (
  hint: JoinLockHint | null,
  nowMs: number = Date.now(),
): number => {
  if (!hint) return 0;
  return Math.max(0, Math.ceil((hint.expiresAt - nowMs) / 1000));
};
