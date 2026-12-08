// Shared text/filename/time helpers for hot-question analysis results
import dayjs from "dayjs";

export const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export const safeFilePart = (value: string) =>
  value.replace(/[\\/:*?"<>|]+/g, "_").replace(/\s+/g, "_").slice(0, 80) || "report";

export const mergeAnalysisDateAndClockTime = (
  baseIso: string | undefined,
  timeText: string,
) => {
  const match = timeText.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match || !baseIso) return null;

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3] || 0);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) {
    return null;
  }

  const base = dayjs(baseIso);
  if (!base.isValid()) return null;

  return base
    .hour(hour)
    .minute(minute)
    .second(second)
    .millisecond(0)
    .toISOString();
};
