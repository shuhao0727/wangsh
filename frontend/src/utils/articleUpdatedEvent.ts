import { createUuid } from "@/lib/uuid";

export type ArticleUpdatedPayload = {
  articleId: number;
  action: "created" | "updated";
  updatedAt?: string;
  slug?: string;
  oldSlug?: string;
  newSlug?: string;
  title?: string;
};

export type ArticleUpdatedEventMeta = {
  id: string;
  ts: number;
  sourceId: string;
};

type ArticleUpdatedEvent = ArticleUpdatedEventMeta & {
  type: "article_updated";
  payload: ArticleUpdatedPayload;
};

const CHANNEL_NAME = "ws:article-updated:v1";
const STORAGE_KEY = "ws:article-updated:v1";

const createSourceId = (): string => {
  try {
    return createUuid();
  } catch {
    return `tab-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }
};
const sourceId = createSourceId();
let seq = 0;

const isArticleUpdatedEvent = (data: unknown): data is ArticleUpdatedEvent => {
  if (!data || typeof data !== "object") return false;
  const evt = data as Partial<ArticleUpdatedEvent>;
  return (
    evt.type === "article_updated" &&
    typeof evt.id === "string" &&
    typeof evt.ts === "number" &&
    typeof evt.sourceId === "string" &&
    Boolean(evt.payload) &&
    typeof evt.payload?.articleId === "number" &&
    (evt.payload.action === "created" || evt.payload.action === "updated")
  );
};

export const publishArticleUpdated = (
  payload: ArticleUpdatedPayload,
): ArticleUpdatedEventMeta => {
  const now = Date.now();
  const evt: ArticleUpdatedEvent = {
    type: "article_updated",
    id: `${sourceId}:${now}:${seq++}`,
    ts: now,
    sourceId,
    payload,
  };

  let sentViaChannel = false;
  if (typeof BroadcastChannel !== "undefined") {
    try {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      try {
        ch.postMessage(evt);
        sentViaChannel = true;
      } finally {
        ch.close();
      }
    } catch {
      sentViaChannel = false;
    }
  }

  if (!sentViaChannel && typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(evt));
    } catch {
      // ignore storage quota / restricted context error
    }
  }

  return { id: evt.id, ts: evt.ts, sourceId: evt.sourceId };
};

export const subscribeArticleUpdated = (
  handler: (payload: ArticleUpdatedPayload, meta: ArticleUpdatedEventMeta) => void,
): (() => void) => {
  const deliverIfExternal = (raw: unknown) => {
    if (!isArticleUpdatedEvent(raw) || raw.sourceId === sourceId) return;
    const { payload, id, ts, sourceId: from } = raw;
    handler(payload, { id, ts, sourceId: from });
  };

  if (typeof BroadcastChannel !== "undefined") {
    try {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      const onMessage = (e: MessageEvent) => {
        deliverIfExternal(e.data);
      };
      ch.addEventListener("message", onMessage);

      return () => {
        ch.removeEventListener("message", onMessage);
        ch.close();
      };
    } catch {
      // BroadcastChannel 不可用或抛 SecurityError 时回落 storage 事件
    }
  }

  if (typeof window === "undefined") {
    return () => {};
  }

  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY || !e.newValue) return;
    try {
      deliverIfExternal(JSON.parse(e.newValue));
    } catch {
      // ignore invalid JSON payload
    }
  };
  window.addEventListener("storage", onStorage);

  return () => {
    window.removeEventListener("storage", onStorage);
  };
};
