/**
 * 小组讨论侧边面板 — 消息合并与按 userId 作用域隔离的本地缓存读写
 */
import type { RefObject } from "react";
import type { GroupDiscussionMessage } from "@services/agents";

export function scrollDiscussionListToBottom(listRef: RefObject<HTMLDivElement | null>) {
  setTimeout(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, 100);
}

export type DiscussionMessage = GroupDiscussionMessage & { is_mine: boolean };
export type MessageLoadResult = "ok" | "forbidden" | "missing" | "error";

export type DiscussionStorageKeys = {
  SESSION_ID: string;
  GROUP_NO: string;
  GROUP_NAME: string;
};

export function mergeMessages(
  previous: DiscussionMessage[],
  items: GroupDiscussionMessage[],
  userId?: number,
) {
  const byId = new Map(previous.map((message) => [message.id, message]));
  for (const item of items) {
    byId.set(item.id, { ...item, is_mine: item.user_id === userId });
  }
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

export function getDiscussionStorageKeys(userId?: number): DiscussionStorageKeys | null {
  if (typeof userId !== "number" || !Number.isInteger(userId) || userId <= 0) {
    return null;
  }
  return {
    SESSION_ID: `gd_session_id:u:${userId}`,
    GROUP_NO: `gd_group_no:u:${userId}`,
    GROUP_NAME: `gd_group_name:u:${userId}`,
  };
}

export function readStoredDiscussionSession(userId?: number): {
  sessionId: number | null;
  groupNo: string;
  groupName: string;
} {
  const keys = getDiscussionStorageKeys(userId);
  if (!keys) return { sessionId: null, groupNo: "", groupName: "" };
  try {
    const rawId = localStorage.getItem(keys.SESSION_ID);
    const parsedId = rawId ? Number(rawId) : null;
    return {
      sessionId: parsedId && Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null,
      groupNo: localStorage.getItem(keys.GROUP_NO) || "",
      groupName: localStorage.getItem(keys.GROUP_NAME) || "",
    };
  } catch {
    return { sessionId: null, groupNo: "", groupName: "" };
  }
}

export function writeStoredDiscussionSession(
  userId: number | undefined,
  sessionId: number,
  groupNo: string,
  groupName: string,
) {
  const storageKeys = getDiscussionStorageKeys(userId);
  if (!storageKeys) return;
  try {
    localStorage.setItem(storageKeys.SESSION_ID, String(sessionId));
    localStorage.setItem(storageKeys.GROUP_NO, groupNo);
    localStorage.setItem(storageKeys.GROUP_NAME, groupName);
  } catch {}
}

export function clearStoredDiscussionSession(userId?: number) {
  const storageKeys = getDiscussionStorageKeys(userId);
  if (!storageKeys) return;
  try {
    localStorage.removeItem(storageKeys.SESSION_ID);
    localStorage.removeItem(storageKeys.GROUP_NO);
    localStorage.removeItem(storageKeys.GROUP_NAME);
  } catch {}
}
