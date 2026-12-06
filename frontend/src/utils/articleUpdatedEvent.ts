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
const sourceId = crypto.randomUUID();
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

  if (typeof BroadcastChannel !== "undefined") {
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.postMessage(evt);
    ch.close();
  }

  return { id: evt.id, ts: evt.ts, sourceId: evt.sourceId };
};

export const subscribeArticleUpdated = (
  handler: (payload: ArticleUpdatedPayload, meta: ArticleUpdatedEventMeta) => void,
): (() => void) => {
  if (typeof BroadcastChannel === "undefined") {
    return () => {};
  }

  const ch = new BroadcastChannel(CHANNEL_NAME);
  const onMessage = (e: MessageEvent) => {
    if (!isArticleUpdatedEvent(e.data) || e.data.sourceId === sourceId) return;
    const { payload, id, ts, sourceId: from } = e.data;
    handler(payload, { id, ts, sourceId: from });
  };
  ch.addEventListener("message", onMessage);

  return () => {
    ch.removeEventListener("message", onMessage);
    ch.close();
  };
};
