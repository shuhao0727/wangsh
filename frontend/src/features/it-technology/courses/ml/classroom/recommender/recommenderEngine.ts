/**
 * 第 10 课《协同过滤推荐系统：猜你喜欢》引擎
 *
 * 提供用户-物品评分矩阵、余弦/Pearson/Jaccard 相似度、Top-K 邻居、
 * 基于用户与基于物品的评分预测、推荐排序、离线评估、冷启动与信息茧房分析。
 * 全部为确定性计算，课堂演示与单元测试可复现。
 */

import { rebalanceQuizOptions, type ClassroomQuizQuestion } from "../../../../classroom/types";

export type RecCategory =
  | "科幻"
  | "运动"
  | "推理"
  | "纪录片"
  | "喜剧"
  | "游戏"
  | "音乐"
  | "户外";

export interface RecItem {
  key: string;
  title: string;
  shortTitle: string;
  category: RecCategory;
  desc: string;
}

export const REC_ITEMS: readonly RecItem[] = [
  {
    key: "interstellar",
    title: "星际远征",
    shortTitle: "星际",
    category: "科幻",
    desc: "太空舰队穿越虫洞，硬核科幻电影。",
  },
  {
    key: "slamdunk",
    title: "灌篮高手",
    shortTitle: "灌篮",
    category: "运动",
    desc: "湘北篮球队的热血全国大赛。",
  },
  {
    key: "conan",
    title: "名侦探柯南",
    shortTitle: "柯南",
    category: "推理",
    desc: "真相只有一个，经典推理番。",
  },
  {
    key: "documentary",
    title: "舌尖上的中国",
    shortTitle: "舌尖",
    category: "纪录片",
    desc: "一方水土养一方人，美食人文纪录片。",
  },
  {
    key: "talkshow",
    title: "脱口秀大会",
    shortTitle: "脱口秀",
    category: "喜剧",
    desc: "五分钟讲个段子，轻松喜剧综艺。",
  },
  {
    key: "genshin",
    title: "原神",
    shortTitle: "原神",
    category: "游戏",
    desc: "提瓦特大陆的开放世界冒险。",
  },
  {
    key: "haikyuu",
    title: "排球少年",
    shortTitle: "排球",
    category: "运动",
    desc: "乌野高中排球部的逆袭故事。",
  },
  {
    key: "threebody",
    title: "三体",
    shortTitle: "三体",
    category: "科幻",
    desc: "黑暗森林法则，中国科幻小说里程碑。",
  },
  {
    key: "musicfest",
    title: "校园歌手大赛",
    shortTitle: "歌手",
    category: "音乐",
    desc: "校园好声音，音乐现场活动。",
  },
  {
    key: "hiking",
    title: "国家公园徒步",
    shortTitle: "徒步",
    category: "户外",
    desc: "山野与星空，周末户外徒步。",
  },
  {
    key: "stargazing",
    title: "天文观测夜",
    shortTitle: "天文",
    category: "科幻",
    desc: "冷启动新活动：还没有任何同学评分。",
  },
] as const;

export const COLD_START_ITEM_INDEX = 10;
export const COLD_START_ITEM_TITLE = REC_ITEMS[COLD_START_ITEM_INDEX].title;

export interface RecUser {
  id: string;
  name: string;
  persona: string;
  ratings: (number | null)[];
}

const MISSING: Record<string, number[]> = {
  U01: [4, 8],
  U02: [1, 6],
  U03: [3, 7],
  U04: [1, 5],
  U05: [3, 9],
  U06: [],
  U07: [3, 8],
  U08: [0, 9],
  U09: [6, 9],
  U10: [4, 6],
  U11: [3, 7],
  U12: [0, 6],
};

const RAW_USERS: Array<{
  id: string;
  name: string;
  persona: string;
  ratings: number[];
}> = [
  {
    id: "U01",
    name: "林晓",
    persona: "科幻考据党",
    ratings: [5, 1, 4, 3, 2, 3, 1, 5, 2, 2, 0],
  },
  {
    id: "U02",
    name: "陈默",
    persona: "硬核推理迷",
    ratings: [5, 1, 5, 4, 1, 2, 1, 5, 1, 3, 0],
  },
  {
    id: "U03",
    name: "周野",
    persona: "球场热血派",
    ratings: [3, 5, 2, 2, 3, 4, 5, 1, 3, 4, 0],
  },
  {
    id: "U04",
    name: "苏晴",
    persona: "纪录片文艺控",
    ratings: [2, 1, 3, 5, 2, 1, 1, 3, 4, 5, 0],
  },
  {
    id: "U05",
    name: "王浩",
    persona: "游戏喜剧人",
    ratings: [4, 3, 3, 1, 5, 5, 2, 2, 2, 1, 0],
  },
  {
    id: "U06",
    name: "李萌",
    persona: "老好人（全打 3 分）",
    ratings: [3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 0],
  },
  {
    id: "U07",
    name: "赵一",
    persona: "户外运动狂",
    ratings: [1, 5, 2, 3, 2, 3, 5, 1, 2, 5, 0],
  },
  {
    id: "U08",
    name: "何雨",
    persona: "音乐综艺粉",
    ratings: [2, 2, 3, 2, 5, 3, 2, 2, 5, 2, 0],
  },
  {
    id: "U09",
    name: "郑凯",
    persona: "推理游戏双修",
    ratings: [4, 2, 5, 2, 3, 5, 2, 3, 2, 1, 0],
  },
  {
    id: "U10",
    name: "许安",
    persona: "科幻户外派",
    ratings: [4, 2, 3, 4, 1, 2, 2, 4, 2, 5, 0],
  },
  {
    id: "U11",
    name: "唐糖",
    persona: "喜剧运动番",
    ratings: [1, 4, 2, 1, 5, 4, 4, 1, 4, 1, 0],
  },
  {
    id: "U12",
    name: "方哲",
    persona: "纪录片徒步",
    ratings: [3, 2, 2, 5, 1, 1, 2, 4, 2, 5, 0],
  },
];

export const REC_USERS: RecUser[] = RAW_USERS.map((user) => {
  const missing = new Set(MISSING[user.id] ?? []);
  return {
    ...user,
    ratings: user.ratings.map((rating, index) =>
      missing.has(index) || index === COLD_START_ITEM_INDEX ? null : rating,
    ),
  };
});

export const CURRENT_USER_ID = "YOU";

export const DEFAULT_CURRENT_RATINGS: (number | null)[] = [
  5,
  1,
  4,
  null,
  null,
  null,
  null,
  5,
  2,
  null,
  null,
];

/** 情景引入：当前用户对《舌尖上的中国》的隐藏真实评分。 */
export const INTRO_HIDDEN_ITEM_INDEX = 3;
export const INTRO_HIDDEN_TRUE_RATING = 4;

/** 关卡 1「评分预言家」：转学生小岚的可见评分与三条隐藏真值。 */
export const REC_CHALLENGE = {
  name: "转学生小岚",
  visibleRatings: [5, 1, 4, null, 3, null, null, 5, null, null, null] as (
    | number
    | null
  )[],
  hiddenItems: [3, 5, 6],
  hiddenTruth: [5, 2, 1],
};


export interface RecPreset {
  key: string;
  label: string;
  tag: string;
  ratings: (number | null)[];
  note: string;
}

export const REC_PRESETS: RecPreset[] = [
  {
    key: "scifi",
    label: "科幻考据党",
    tag: "爱星际、三体、柯南",
    ratings: [...DEFAULT_CURRENT_RATINGS],
    note: "你给《星际远征》《三体》打了 5 分，系统会去找同样迷恋科幻与推理的同学，再把他们喜欢、你还没体验过的作品推给你。",
  },
  {
    key: "sports",
    label: "热血运动派",
    tag: "爱灌篮、排球、徒步",
    ratings: [2, 5, 2, null, null, null, 5, 1, 3, 4, null],
    note: "把运动类评分拉高后，邻居会换成球场热血派；推荐榜应从科幻纪录片转向运动番、户外活动和游戏。",
  },
  {
    key: "arts",
    label: "纪录片文艺控",
    tag: "爱舌尖、徒步、音乐",
    ratings: [3, 1, 3, 5, null, null, 1, 4, 4, null, null],
    note: "文艺向评分会让纪录片/户外同好浮上来；但如果你已经把同类作品都看完了，系统可能只能给出低分新片，暴露推荐覆盖面有限。",
  },
  {
    key: "comedy",
    label: "游戏喜剧人",
    tag: "爱原神、脱口秀",
    ratings: [4, 3, null, 1, 5, 5, null, 2, 2, null, null],
    note: "高游戏、高喜剧评分会把同样爱玩爱笑的同学排到前面，推荐榜出现排球、徒步等跨品类内容。",
  },
  {
    key: "filter-bubble",
    label: "信息茧房画像",
    tag: "只评 3 部，科幻/运动扎堆",
    ratings: [null, null, null, 3, 1, null, null, null, 1, null, null],
    note: "示例画像只评了《舌尖上的中国》《脱口秀大会》《校园歌手大赛》，Top-5 推荐全部挤在科幻（2 部）、运动（2 部）与游戏（1 部），类别覆盖只有 60%；开启多样性重排后，会补入推理与户外，升至 100%（+40%）。",
  },
  {
    key: "cold",
    label: "冷启动新生",
    tag: "只有 1 个评分",
    ratings: [5, null, null, null, null, null, null, null, null, null, null],
    note: "只评了 1 部作品时，共同评分太少，系统找不到可靠邻居，只能退回全站平均分/热榜兜底；这就是冷启动。",
  },
];

export type RecSimilarityMetric = "cosine" | "pearson" | "jaccard";

export interface RecOptions {
  metric: RecSimilarityMetric;
  k: number;
  minShared: number;
  centered: boolean;
  diversify: boolean;
}

export const REC_DEFAULT_OPTIONS: RecOptions = {
  metric: "cosine",
  k: 3,
  minShared: 2,
  centered: false,
  diversify: false,
};

export const REC_K_LIMITS = { min: 1, max: 8 } as const;

/* ────────────────────────────── 基础统计 ────────────────────────────── */

export function ratedIndices(ratings: readonly (number | null)[]): number[] {
  return ratings
    .map((rating, index) => (rating === null ? -1 : index))
    .filter((index) => index >= 0);
}

export function meanRating(ratings: readonly (number | null)[]): number {
  const indices = ratedIndices(ratings);
  if (indices.length === 0) return 0;
  return indices.reduce((sum, index) => sum + (ratings[index] ?? 0), 0) / indices.length;
}

export function itemStats(users: readonly RecUser[]): {
  averages: (number | null)[];
  counts: number[];
} {
  const counts = new Array<number>(REC_ITEMS.length).fill(0);
  const sums = new Array<number>(REC_ITEMS.length).fill(0);
  for (const user of users) {
    user.ratings.forEach((rating, index) => {
      if (rating === null) return;
      counts[index] += 1;
      sums[index] += rating;
    });
  }
  return {
    averages: sums.map((sum, index) =>
      counts[index] > 0 ? sum / counts[index] : null,
    ),
    counts,
  };
}

export function matrixFillRate(users: readonly RecUser[]): number {
  const total = users.length * REC_ITEMS.length;
  if (total === 0) return 0;
  const filled = users.reduce(
    (sum, user) => sum + user.ratings.filter((rating) => rating !== null).length,
    0,
  );
  return (filled / total) * 100;
}

/* ────────────────────────────── 相似度 ────────────────────────────── */

export interface SimilarityResult {
  score: number;
  sharedCount: number;
  sharedItems: number[];
}

export function similarity(
  a: readonly (number | null)[],
  b: readonly (number | null)[],
  metric: RecSimilarityMetric,
): SimilarityResult {
  const sharedItems: number[] = [];
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    if (a[i] !== null && b[i] !== null) sharedItems.push(i);
  }
  const sharedCount = sharedItems.length;
  if (sharedCount === 0) return { score: 0, sharedCount, sharedItems };

  if (metric === "jaccard") {
    const aRated = new Set(ratedIndices(a));
    const bRated = new Set(ratedIndices(b));
    const union = new Set([...aRated, ...bRated]);
    return {
      score: union.size > 0 ? sharedCount / union.size : 0,
      sharedCount,
      sharedItems,
    };
  }

  if (metric === "pearson") {
    if (sharedCount < 2) return { score: 0, sharedCount, sharedItems };
    const meanA =
      sharedItems.reduce((sum, i) => sum + (a[i] ?? 0), 0) / sharedCount;
    const meanB =
      sharedItems.reduce((sum, i) => sum + (b[i] ?? 0), 0) / sharedCount;
    let numerator = 0;
    let varianceA = 0;
    let varianceB = 0;
    for (const i of sharedItems) {
      const da = (a[i] ?? 0) - meanA;
      const db = (b[i] ?? 0) - meanB;
      numerator += da * db;
      varianceA += da * da;
      varianceB += db * db;
    }
    const denominator = Math.sqrt(varianceA * varianceB);
    return {
      score: denominator > 0 ? numerator / denominator : 0,
      sharedCount,
      sharedItems,
    };
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const i of sharedItems) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denominator = Math.sqrt(normA * normB);
  return {
    score: denominator > 0 ? dot / denominator : 0,
    sharedCount,
    sharedItems,
  };
}

/* ────────────────────────────── 邻居与预测 ────────────────────────────── */

export interface RecNeighbor {
  user: RecUser;
  similarity: number;
  sharedCount: number;
  sharedItems: number[];
}

export function findNeighbors(
  target: readonly (number | null)[],
  users: readonly RecUser[],
  options: RecOptions,
  excludeUserId?: string,
): RecNeighbor[] {
  return users
    .filter((user) => user.id !== excludeUserId)
    .map((user) => {
      const sim = similarity(target, user.ratings, options.metric);
      return {
        user,
        similarity: sim.score,
        sharedCount: sim.sharedCount,
        sharedItems: sim.sharedItems,
      };
    })
    .filter(
      (neighbor) =>
        neighbor.similarity > 0 && neighbor.sharedCount >= options.minShared,
    )
    .sort((a, b) => {
      if (b.similarity !== a.similarity) return b.similarity - a.similarity;
      if (b.sharedCount !== a.sharedCount) return b.sharedCount - a.sharedCount;
      return a.user.id.localeCompare(b.user.id);
    })
    .slice(0, Math.max(1, options.k));
}

export interface RecContribution {
  label: string;
  similarity: number;
  rating: number;
  weight: number;
  /** 中心化预测时使用「评分 − 该邻居均分」 */
  centeredRating: number;
}

export interface RecPrediction {
  itemIndex: number;
  predicted: number | null;
  neighborCount: number;
  totalWeight: number;
  contributions: RecContribution[];
  fallback: boolean;
  confidencePct: number;
  itemAverage: number | null;
  itemCount: number;
}

function buildPrediction(
  itemIndex: number,
  neighborContribs: RecContribution[],
  target: readonly (number | null)[],
  options: RecOptions,
  stats: { averages: (number | null)[]; counts: number[] },
): RecPrediction {
  const totalWeight = neighborContribs.reduce((sum, c) => sum + c.weight, 0);
  let predicted: number | null = null;
  let fallback = false;
  if (neighborContribs.length > 0 && totalWeight > 0) {
    if (options.centered) {
      const targetMean = meanRating(target) || 3;
      const weighted = neighborContribs.reduce(
        (sum, c) => sum + c.weight * c.centeredRating,
        0,
      );
      predicted = targetMean + weighted / totalWeight;
    } else {
      predicted =
        neighborContribs.reduce((sum, c) => sum + c.weight * c.rating, 0) /
        totalWeight;
    }
    predicted = Math.min(5, Math.max(1, predicted));
  } else {
    fallback = true;
    predicted = stats.averages[itemIndex] ?? 3;
  }
  return {
    itemIndex,
    predicted: predicted === null ? null : Number(predicted.toFixed(3)),
    neighborCount: neighborContribs.length,
    totalWeight,
    contributions: neighborContribs,
    fallback,
    confidencePct:
      neighborContribs.length === 0
        ? 0
        : Math.min(100, Math.round((totalWeight / Math.max(1, options.k)) * 100)),
    itemAverage: stats.averages[itemIndex],
    itemCount: stats.counts[itemIndex],
  };
}

export function predictUserRating(
  target: readonly (number | null)[],
  users: readonly RecUser[],
  itemIndex: number,
  options: RecOptions,
  stats: { averages: (number | null)[]; counts: number[] } = itemStats(users),
  excludeUserId?: string,
): RecPrediction {
  const neighbors = findNeighbors(target, users, options, excludeUserId);
  const contributions: RecContribution[] = [];
  for (const neighbor of neighbors) {
    const rating = neighbor.user.ratings[itemIndex];
    if (rating === null) continue;
    contributions.push({
      label: neighbor.user.name,
      similarity: neighbor.similarity,
      rating,
      weight: neighbor.similarity,
      centeredRating: rating - meanRating(neighbor.user.ratings),
    });
  }
  return buildPrediction(itemIndex, contributions, target, options, stats);
}

/* ────────────────────────────── 推荐结果 ────────────────────────────── */

export interface RecResult {
  mode: "user" | "item";
  options: RecOptions;
  neighbors: RecNeighbor[];
  predictions: RecPrediction[];
  recommendations: RecPrediction[];
  popularUnrated: RecPrediction[];
  itemStats: { averages: (number | null)[]; counts: number[] };
  fallbackCount: number;
  diversityPct: number;
  categories: RecCategory[];
}

function diversifyPredictions(
  predictions: RecPrediction[],
  limit: number,
): RecPrediction[] {
  const selected: RecPrediction[] = [];
  const usedCategories = new Set<RecCategory>();
  for (const prediction of predictions) {
    if (selected.length >= limit) break;
    const category = REC_ITEMS[prediction.itemIndex].category;
    if (usedCategories.has(category)) continue;
    selected.push(prediction);
    usedCategories.add(category);
  }
  if (selected.length < limit) {
    for (const prediction of predictions) {
      if (selected.length >= limit) break;
      if (!selected.includes(prediction)) selected.push(prediction);
    }
  }
  return selected;
}

export function recommendForUser(
  target: readonly (number | null)[],
  users: readonly RecUser[],
  options: RecOptions,
): RecResult {
  const stats = itemStats(users);
  const neighbors = findNeighbors(target, users, options);
  const rated = new Set(ratedIndices(target));
  const predictions: RecPrediction[] = [];
  for (let itemIndex = 0; itemIndex < REC_ITEMS.length; itemIndex += 1) {
    if (rated.has(itemIndex)) continue;
    if (stats.counts[itemIndex] === 0) continue;
    predictions.push(
      predictUserRating(target, users, itemIndex, options, stats),
    );
  }
  predictions.sort((a, b) => {
    const pa = a.predicted ?? 0;
    const pb = b.predicted ?? 0;
    if (pb !== pa) return pb - pa;
    return (b.itemAverage ?? 0) - (a.itemAverage ?? 0);
  });
  const recommendations = options.diversify
    ? diversifyPredictions(predictions, 5)
    : predictions.slice(0, 5);

  const popularCandidates = predictions
    .filter((prediction) => prediction.itemCount > 0)
    .sort((a, b) => {
      const aa = a.itemAverage ?? 0;
      const bb = b.itemAverage ?? 0;
      if (bb !== aa) return bb - aa;
      return b.itemCount - a.itemCount;
    })
    .slice(0, 5);

  const uniqueCategories = new Set(
    recommendations.map((prediction) => REC_ITEMS[prediction.itemIndex].category),
  );

  return {
    mode: "user",
    options,
    neighbors,
    predictions,
    recommendations,
    popularUnrated: popularCandidates,
    itemStats: stats,
    fallbackCount: recommendations.filter((prediction) => prediction.fallback)
      .length,
    diversityPct:
      recommendations.length > 0
        ? (uniqueCategories.size / recommendations.length) * 100
        : 0,
    categories: Array.from(uniqueCategories),
  };
}

/* ────────────────────────────── 基于物品 ────────────────────────────── */

export interface ItemSimilarity {
  itemIndex: number;
  similarity: number;
  sharedCount: number;
}

export function itemSimilarities(
  users: readonly RecUser[],
  itemIndex: number,
  excludeUserId?: string,
): ItemSimilarity[] {
  const source = users
    .filter((user) => user.id !== excludeUserId)
    .map((user) => user.ratings[itemIndex]);
  return REC_ITEMS.map((_, otherIndex) => {
    if (otherIndex === itemIndex) return null;
    const targetColumn = users
      .filter((user) => user.id !== excludeUserId)
      .map((user) => user.ratings[otherIndex]);
    const sim = similarity(source, targetColumn, "cosine");
    return {
      itemIndex: otherIndex,
      similarity: sim.score,
      sharedCount: sim.sharedCount,
    };
  })
    .filter((entry): entry is ItemSimilarity => entry !== null)
    .filter((entry) => entry.similarity > 0)
    .sort((a, b) => b.similarity - a.similarity);
}

export function predictItemBasedRating(
  target: readonly (number | null)[],
  users: readonly RecUser[],
  itemIndex: number,
  k: number,
  stats: { averages: (number | null)[]; counts: number[] } = itemStats(users),
  excludeUserId?: string,
): RecPrediction {
  const similarities = itemSimilarities(users, itemIndex, excludeUserId)
    .filter((entry) => target[entry.itemIndex] !== null)
    .slice(0, Math.max(1, k));
  const contributions: RecContribution[] = similarities.map((entry) => ({
    label: REC_ITEMS[entry.itemIndex].shortTitle,
    similarity: entry.similarity,
    rating: target[entry.itemIndex] ?? 0,
    weight: entry.similarity,
    centeredRating: target[entry.itemIndex] ?? 0,
  }));
  return buildPrediction(
    itemIndex,
    contributions,
    target,
    { ...REC_DEFAULT_OPTIONS, k },
    stats,
  );
}

export function recommendItemBased(
  target: readonly (number | null)[],
  users: readonly RecUser[],
  k: number,
): RecResult {
  const stats = itemStats(users);
  const rated = new Set(ratedIndices(target));
  const predictions: RecPrediction[] = [];
  for (let itemIndex = 0; itemIndex < REC_ITEMS.length; itemIndex += 1) {
    if (rated.has(itemIndex)) continue;
    if (stats.counts[itemIndex] === 0) continue;
    predictions.push(
      predictItemBasedRating(target, users, itemIndex, k, stats),
    );
  }
  predictions.sort((a, b) => (b.predicted ?? 0) - (a.predicted ?? 0));
  const recommendations = predictions.slice(0, 5);
  const popularCandidates = [...predictions]
    .sort((a, b) => (b.itemAverage ?? 0) - (a.itemAverage ?? 0))
    .slice(0, 5);
  const categories = new Set(
    recommendations.map((prediction) => REC_ITEMS[prediction.itemIndex].category),
  );
  return {
    mode: "item",
    options: { ...REC_DEFAULT_OPTIONS, k },
    neighbors: [],
    predictions,
    recommendations,
    popularUnrated: popularCandidates,
    itemStats: stats,
    fallbackCount: recommendations.filter((prediction) => prediction.fallback)
      .length,
    diversityPct:
      recommendations.length > 0
        ? (categories.size / recommendations.length) * 100
        : 0,
    categories: Array.from(categories),
  };
}

/* ────────────────────────────── 离线评估 ────────────────────────────── */

export interface RecEvaluation {
  mode: "user" | "item";
  metric: RecSimilarityMetric;
  k: number;
  centered: boolean;
  diversify: boolean;
  rmse: number;
  mae: number;
  baselineRmse: number;
  hitRatePct: number;
  coveragePct: number;
  diversityPct: number;
  sampleCount: number;
  holdoutCount: number;
}

function predictForMode(
  target: readonly (number | null)[],
  users: readonly RecUser[],
  itemIndex: number,
  options: RecOptions,
  stats: { averages: (number | null)[]; counts: number[] },
  mode: "user" | "item",
  excludeUserId: string,
): RecPrediction {
  return mode === "user"
    ? predictUserRating(target, users, itemIndex, options, stats, excludeUserId)
    : predictItemBasedRating(target, users, itemIndex, options.k, stats, excludeUserId);
}

export function evaluateRecommender(
  options: RecOptions,
  mode: "user" | "item" = "user",
): RecEvaluation {
  const stats = itemStats(REC_USERS);
  let squaredError = 0;
  let absoluteError = 0;
  let baselineSquaredError = 0;
  let sampleCount = 0;
  let hitCount = 0;
  let holdoutCount = 0;
  const recommendedItems = new Set<number>();
  let diversitySum = 0;
  let diversityCount = 0;

  REC_USERS.forEach((user) => {
    const rated = ratedIndices(user.ratings);
    if (rated.length === 0) return;

    // 全部评分做留一法：既衡量评分误差，也检查 Top-3 是否命中被藏起来的物品。
    for (const heldOut of rated) {
      const target = [...user.ratings];
      target[heldOut] = null;
      const prediction = predictForMode(
        target,
        REC_USERS,
        heldOut,
        { ...options, diversify: false },
        stats,
        mode,
        user.id,
      );
      const predicted = prediction.predicted ?? 3;
      const trueRating = user.ratings[heldOut] ?? 3;
      squaredError += (predicted - trueRating) ** 2;
      absoluteError += Math.abs(predicted - trueRating);

      // 基线：用「其他用户」对该物品的平均分，避免把被藏起来的真实评分泄漏进基线。
      let baselineSum = 0;
      let baselineCount = 0;
      for (const other of REC_USERS) {
        if (other.id === user.id) continue;
        const rating = other.ratings[heldOut];
        if (rating === null) continue;
        baselineSum += rating;
        baselineCount += 1;
      }
      const baseline =
        baselineCount > 0
          ? baselineSum / baselineCount
          : meanRating(
              REC_USERS.filter((other) => other.id !== user.id).flatMap(
                (other) => other.ratings,
              ),
            );
      baselineSquaredError += (baseline - trueRating) ** 2;
      sampleCount += 1;

      const unratedCandidates: RecPrediction[] = [];
      const allCandidates: RecPrediction[] = [];
      for (let itemIndex = 0; itemIndex < REC_ITEMS.length; itemIndex += 1) {
        if (stats.counts[itemIndex] === 0) continue;
        const candidate = predictForMode(
          target,
          REC_USERS,
          itemIndex,
          { ...options, diversify: false },
          stats,
          mode,
          user.id,
        );
        allCandidates.push(candidate);
        if (target[itemIndex] === null) {
          unratedCandidates.push(candidate);
        }
      }
      unratedCandidates.sort((a, b) => (b.predicted ?? 0) - (a.predicted ?? 0));
      allCandidates.sort((a, b) => (b.predicted ?? 0) - (a.predicted ?? 0));
      const rankedUnrated = unratedCandidates.slice(0, 3);
      const selectedTop5 =
        mode === "user" && options.diversify
          ? diversifyPredictions(allCandidates, 5)
          : allCandidates.slice(0, 5);
      const selectedCategories = new Set(
        selectedTop5.map((prediction) => REC_ITEMS[prediction.itemIndex].category),
      );
      diversitySum += selectedCategories.size / Math.max(1, selectedTop5.length);
      diversityCount += 1;
      // 命中率按 Top-1 统计：隐藏物品是否被排到未评分候选第一位。
      if (rankedUnrated[0]?.itemIndex === heldOut) {
        hitCount += 1;
      }
      selectedTop5.forEach((candidate) => recommendedItems.add(candidate.itemIndex));
      holdoutCount += 1;
    }
  });

  const count = Math.max(1, sampleCount);
  return {
    mode,
    metric: options.metric,
    k: options.k,
    centered: options.centered,
    diversify: options.diversify,
    rmse: Number(Math.sqrt(squaredError / count).toFixed(3)),
    mae: Number((absoluteError / count).toFixed(3)),
    baselineRmse: Number(Math.sqrt(baselineSquaredError / count).toFixed(3)),
    hitRatePct: holdoutCount > 0 ? (hitCount / holdoutCount) * 100 : 0,
    coveragePct: (recommendedItems.size / (REC_ITEMS.length - 1)) * 100,
    diversityPct:
      diversityCount > 0 ? (diversitySum / diversityCount) * 100 : 0,
    sampleCount,
    holdoutCount,
  };
}

/* ────────────────────────────── 冷启动与度量对比 ────────────────────────────── */

export interface ColdStartAnalysis {
  newUserNeighbors: RecNeighbor[];
  newUserRecommendations: RecPrediction[];
  newUserFallbackCount: number;
  newItemIndex: number;
  newItemCount: number;
  newItemAverage: number | null;
  newItemRecommendable: boolean;
  fillRatePct: number;
}

export function analyzeColdStart(): ColdStartAnalysis {
  const coldUser = REC_PRESETS.find((preset) => preset.key === "cold")!;
  const result = recommendForUser(coldUser.ratings, REC_USERS, REC_DEFAULT_OPTIONS);
  const stats = itemStats(REC_USERS);
  return {
    newUserNeighbors: result.neighbors,
    newUserRecommendations: result.recommendations,
    newUserFallbackCount: result.fallbackCount,
    newItemIndex: COLD_START_ITEM_INDEX,
    newItemCount: stats.counts[COLD_START_ITEM_INDEX],
    newItemAverage: stats.averages[COLD_START_ITEM_INDEX],
    newItemRecommendable: stats.counts[COLD_START_ITEM_INDEX] >= 2,
    fillRatePct: matrixFillRate(REC_USERS),
  };
}

export interface MetricPair {
  userId: string;
  name: string;
  cosine: number;
  pearson: number;
  jaccard: number;
  sharedCount: number;
}

export function compareMetricPairs(
  target: readonly (number | null)[],
  userIds: readonly string[],
): MetricPair[] {
  return userIds
    .map((id) => REC_USERS.find((user) => user.id === id))
    .filter((user): user is RecUser => Boolean(user))
    .map((user) => {
      const cosine = similarity(target, user.ratings, "cosine");
      const pearson = similarity(target, user.ratings, "pearson");
      const jaccard = similarity(target, user.ratings, "jaccard");
      return {
        userId: user.id,
        name: user.name,
        cosine: Number(cosine.score.toFixed(3)),
        pearson: Number(pearson.score.toFixed(3)),
        jaccard: Number(jaccard.score.toFixed(3)),
        sharedCount: cosine.sharedCount,
      };
    });
}

export interface CategoryPreference {
  category: RecCategory;
  score: number;
}

export function categoryPreferences(
  ratings: readonly (number | null)[],
): CategoryPreference[] {
  const byCategory = new Map<RecCategory, { sum: number; count: number }>();
  REC_ITEMS.forEach((item, index) => {
    const rating = ratings[index];
    if (rating === null) return;
    const entry = byCategory.get(item.category) ?? { sum: 0, count: 0 };
    entry.sum += rating;
    entry.count += 1;
    byCategory.set(item.category, entry);
  });
  return Array.from(byCategory.entries()).map(([category, entry]) => ({
    category,
    score: Number((entry.sum / entry.count).toFixed(2)),
  }));
}

/* ────────────────────────────── 随堂微检验 ────────────────────────────── */

const REC_QUIZ_QUESTIONS_RAW: ClassroomQuizQuestion[] = [
  {
    id: "rq1",
    prompt: "协同过滤推荐系统最核心的假设是什么？",
    options: [
      { key: "A", text: "物品本身的价格或热度越高，所有新老用户就越容易给出五星好评" },
      { key: "B", text: "品味相似的用户，未来也可能喜欢相似的物品" },
      { key: "C", text: "全站所有用户都会无条件喜欢当前评分人数最多的那批热门排行榜作品" },
      { key: "D", text: "系统必须先读取每部作品的完整题材标签与剧情简介才能开始生成推荐" },
    ],
    answer: "B",
    explanation:
      "协同过滤不依赖物品内容，而是利用「相似用户的历史评分」来预测你的偏好；这也是它叫协同（众人协作）的原因。",
  },
  {
    id: "rq2",
    prompt: "如果两位用户只有 1 个共同评分物品，余弦相似度最可能有什么问题？",
    options: [
      { key: "A", text: "只要这 1 项评分同为正数，余弦相似度就恒等于 1，可当作可靠邻近度" },
      { key: "B", text: "样本太少导致相似度极不稳定，容易把偶然相同当成灵魂搭子" },
      { key: "C", text: "余弦公式会在分母自动减去个人均分，直接退化成 Pearson 相关系数" },
      { key: "D", text: "系统检测到共同评分数小于 2 后，会自动把这两位用户从数据表里永久删除" },
    ],
    answer: "B",
    explanation:
      "共同评分越少，相似度越容易被单个评分左右。工程上通常要求最小共同评分数，或用显著性加权降低小样本邻居的权重。",
  },
  {
    id: "rq3",
    prompt: "为什么「所有作品都打 3 分」的老好人，在 Pearson 相似度里几乎和谁都不像？",
    options: [
      { key: "A", text: "因为 3 分刚好落在评分量表中间偏低的位置，Pearson 公式会直接跳过低分" },
      { key: "B", text: "Pearson 先减个人均分，老好人无偏好波动致分母为 0" },
      { key: "C", text: "因为 Pearson 公式只统计两人共同评过多少部作品，不比较具体星级高低" },
      { key: "D", text: "因为 Pearson 会把全部评分直接相加放大，固定打 3 分很容易超出数值上限" },
    ],
    answer: "B",
    explanation:
      "Pearson 关注的是「相对于自己平均口味，哪些高哪些低」。老好人每条都是 3 分，减去均分后全是 0，没有可比较的偏好方向，因此相似度没有意义。",
  },
  {
    id: "rq4",
    prompt: "新上线的「天文观测夜」还没有任何同学评分，协同过滤最可能怎样？",
    options: [
      { key: "A", text: "系统照样可以直接从其他旧物品借来相似邻居，为每个人准确预测星级" },
      { key: "B", text: "矩阵无评分找不到相似邻居，需内容标签、专家分或探索流量破冰" },
      { key: "C", text: "系统会给零评分的新物品默认填入满分 5 分，然后强行推荐给全班所有同学" },
      { key: "D", text: "只要其他用户彼此相似度很高，这个新物品和所有人的余弦相似度都会变成 1" },
    ],
    answer: "B",
    explanation:
      "这就是物品冷启动：协同过滤依赖历史评分，没有评分就没有协同信号。实际系统会用内容特征、知识图谱、专家标注或探索流量来破冰。",
  },
  {
    id: "rq5",
    prompt: "只按「最相似邻居最喜欢」排序，长期可能带来什么风险？",
    options: [
      { key: "A", text: "推荐列表会自动变得越来越多元跨界，用户每天都能接触到全新的冷门类别" },
      { key: "B", text: "易陷信息茧房、内容趋向单一，热门挤占曝光且冷门好物难被看见" },
      { key: "C", text: "由于大家都找同一群邻居借评分，全站所有用户最终都会收到完全一样的榜单" },
      { key: "D", text: "不断把推荐结果展示给用户后，原来的用户-物品评分矩阵会越来越空越来越稀疏" },
    ],
    answer: "B",
    explanation:
      "相似邻居往往共享同一类偏好，反复推荐同类内容会收窄视野；流行度偏差还会让热门物品获得更多曝光。工程上会加入多样性重排、探索流量和覆盖率监控。",
  },
];

export const REC_QUIZ_QUESTIONS = rebalanceQuizOptions(REC_QUIZ_QUESTIONS_RAW, ['A', 'C', 'D', 'B', 'A']);

export const REC_CATEGORY_META: Record<
  RecCategory,
  { color: string; short: string }
> = {
  科幻: { color: "var(--ws-color-indigo)", short: "科幻" },
  运动: { color: "var(--ws-color-success)", short: "运动" },
  推理: { color: "var(--ws-color-violet)", short: "推理" },
  纪录片: { color: "var(--ws-color-warning)", short: "纪录片" },
  喜剧: { color: "var(--ws-color-error)", short: "喜剧" },
  游戏: { color: "var(--ws-color-info)", short: "游戏" },
  音乐: { color: "var(--ws-color-purple)", short: "音乐" },
  户外: { color: "var(--ws-color-primary)", short: "户外" },
};