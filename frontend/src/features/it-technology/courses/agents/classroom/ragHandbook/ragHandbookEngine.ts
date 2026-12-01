import type { ClassroomQuizQuestion } from "../../../../classroom/types";

export type ChunkSizePreset = "small" | "balanced" | "huge";

export interface HandbookClause {
  id: string;
  title: string;
  content: string;
  keywords: string[];
}

export interface TextChunk {
  id: string;
  docId: string;
  docTitle: string;
  text: string;
}

export interface RetrievedChunkHit {
  chunk: TextChunk;
  score: number;
  matchedTerms: string[];
}

export interface RagQuerySimulation {
  query: string;
  topK: number;
  chunkSize: ChunkSizePreset;
  minScore: number;
  totalChunks: number;
  hits: RetrievedChunkHit[];
  topScore: number;
  abstained: boolean;
  answerText: string;
  citationTitle: string | null;
}

export interface RagLabLog {
  id: string;
  summary: string;
  topScorePct: number;
  grounded: boolean;
}

export const DEFAULT_HANDBOOK_CLAUSES: HandbookClause[] = [
  {
    id: "hb-lib",
    title: "图书馆借阅规则",
    content:
      "图书馆凭本人校园卡每次最多借阅 8 册图书，借期 21 天；到期前可在终端续借一次（延长 14 天）；每周二下午闭馆整理内务不对外借还。",
    keywords: ["图书馆", "借书", "最多", "8", "21", "续借", "周二", "闭馆"],
  },
  {
    id: "hb-lab",
    title: "创新实验室预约办法",
    content:
      "物理与信息创新实验室需提前 24 小时在教务预约台登记，单场次人数上限 20 人；课余开放必须至少有一位实验指导老师现场在岗。",
    keywords: ["实验室", "预约", "提前", "24", "20", "指导老师"],
  },
  {
    id: "hb-club",
    title: "社团活动经费报销",
    content:
      "学生社团经费需在活动结束后 7 个工作日内，带正式电子发票、参会签到表与三张现场照片交由校团委财务室审核报销。",
    keywords: ["社团", "经费", "报销", "发票", "7", "团委", "签到"],
  },
  {
    id: "hb-canteen",
    title: "晚自习夜宵供餐时段",
    content:
      "校园一食堂西侧简餐窗口每晚 20:40 至 21:30 供应晚自习夜宵点心与热饮，统一刷校园卡扣费，不接受现金零钱支付。",
    keywords: ["食堂", "夜宵", "晚自习", "20:40", "21:30", "校园卡"],
  },
  {
    id: "hb-leave",
    title: "校内病事假出门审批",
    content:
      "学生因病或急事临时出校，一天以内由班主任审批电子假条后凭校园卡门禁放行；请假超过一天须经年级部主任复核。",
    keywords: ["请假", "审批", "班主任", "门禁", "病假", "事假"],
  },
  {
    id: "hb-gym",
    title: "体育馆课余免费开放",
    content:
      "体育馆羽毛球场与乒乓球室于工作日每天放学 17:00 至 19:00 面向全体在校同学刷卡免费开放，运动须自备非黑底室内球鞋。",
    keywords: ["体育馆", "羽毛球", "乒乓", "开放", "17:00", "19:00", "免费"],
  },
  {
    id: "hb-dorm",
    title: "学生宿舍安全用电规范",
    content:
      "学生宿舍严禁使用电热锅、卷发棒、热得快等大功率违规发热电器；晚间每晚 22:30 宿舍区照明统一熄灯断电休息。",
    keywords: ["宿舍", "用电", "违规", "22:30", "熄灯", "电器"],
  },
  {
    id: "hb-contest",
    title: "科创竞赛报名流程",
    content:
      "校级信息学与机器人科创大赛于每年 9 月第二周集中接收选题申报，团队需提交方案摘要书至实验楼 305 室教研组完成登记。",
    keywords: ["竞赛", "科创", "报名", "9", "305", "方案"],
  },
];

export const RAG_INTRO_COMPARE_CASES = [
  {
    id: "intro-lib",
    query: "学校图书馆单次最多可以借几本书？哪天下午闭馆？",
    bareAnswer: "通常中学图书馆一次可以借 3 到 5 本书，周末全天闭馆休息。",
    clauseId: "hb-lib",
  },
  {
    id: "intro-gym",
    query: "校体育馆羽毛球场工作日什么时候对学生免费开放？",
    bareAnswer: "一般中学体育馆只在上体育课期间开放，平时不对学生个人开放。",
    clauseId: "hb-gym",
  },
  {
    id: "intro-club",
    query: "社团活动经费需要几天内带着哪些凭证去哪报销？",
    bareAnswer: "通常需要在月底前拿手写收据找班主任签名报销，不需要签到表。",
    clauseId: "hb-club",
  },
  {
    id: "intro-rumor",
    query: "学校教学楼顶楼露天恒温游泳池周末对高一学生收费多少？",
    bareAnswer: "教学楼顶楼露天游泳池周末通常按每小时 20 元收取学生成本费。",
    clauseId: null,
  },
];

const CHUNK_PARAMS: Record<ChunkSizePreset, { size: number; overlap: number }> = {
  small: { size: 28, overlap: 4 },
  balanced: { size: 120, overlap: 20 },
  huge: { size: 320, overlap: 30 },
};

export function chunkHandbookDocs(
  docs: HandbookClause[],
  sizePreset: ChunkSizePreset,
): TextChunk[] {
  const { size, overlap } = CHUNK_PARAMS[sizePreset];
  const chunks: TextChunk[] = [];

  if (sizePreset === "huge") {
    // 大切块将多个无关条款揉进同一窗口，产生明显检索噪声
    const combined = docs.map((d) => `【${d.title}】${d.content}`).join("\n");
    const step = Math.max(1, size - overlap);
    for (let i = 0; i < combined.length; i += step) {
      const slice = combined.slice(i, i + size).trim();
      if (!slice) continue;
      chunks.push({
        id: `huge-${i}`,
        docId: docs[0]?.id ?? "all",
        docTitle: "多条款混杂大文档块",
        text: slice,
      });
    }
    return chunks;
  }

  const step = Math.max(1, size - overlap);
  for (const doc of docs) {
    const full = doc.content;
    if (full.length <= size) {
      chunks.push({
        id: `${doc.id}-0`,
        docId: doc.id,
        docTitle: doc.title,
        text: full,
      });
      continue;
    }
    for (let i = 0; i < full.length; i += step) {
      const slice = full.slice(i, i + size).trim();
      if (!slice) continue;
      chunks.push({
        id: `${doc.id}-${i}`,
        docId: doc.id,
        docTitle: doc.title,
        text: slice,
      });
      if (i + size >= full.length) break;
    }
  }
  return chunks;
}

function extractQueryTerms(query: string): string[] {
  const cleaned = query.replace(/[？?！!。，,、\s]+/g, "");
  const terms = new Set<string>();
  const words = query.match(/[a-zA-Z0-9:.]+/g) ?? [];
  for (const w of words) {
    if (w.length >= 1) terms.add(w.toLowerCase());
  }
  // 2-gram 与 3-gram 中文子串切分，确定性可复现
  for (let i = 0; i < cleaned.length - 1; i += 1) {
    const bi = cleaned.slice(i, i + 2);
    if (!["请问", "多少", "什么", "哪些", "学校", "可以", "一般"].includes(bi)) {
      terms.add(bi.toLowerCase());
    }
  }
  return Array.from(terms);
}

export function runRagQuery(params: {
  query: string;
  docs: HandbookClause[];
  chunkSize: ChunkSizePreset;
  topK: number;
  minScore: number;
}): RagQuerySimulation {
  const { query, docs, chunkSize, topK, minScore } = params;
  const allChunks = chunkHandbookDocs(docs, chunkSize);

  if (topK <= 0) {
    const bareMatch = RAG_INTRO_COMPARE_CASES.find((c) => c.query === query);
    return {
      query,
      topK: 0,
      chunkSize,
      minScore,
      totalChunks: allChunks.length,
      hits: [],
      topScore: 0,
      abstained: false,
      answerText:
        bareMatch?.bareAnswer ??
        "【闭卷推测模式】未查阅任何校园手册原文，只能凭预训练一般印象回答（存在高幻觉风险）。",
      citationTitle: null,
    };
  }

  const qTerms = extractQueryTerms(query);
  const scored: RetrievedChunkHit[] = allChunks
    .map((chunk) => {
      const hay = `${chunk.docTitle} ${chunk.text}`.toLowerCase();
      const matchedTerms = qTerms.filter((t) => hay.includes(t));
      const baseRatio = qTerms.length > 0 ? matchedTerms.length / Math.min(qTerms.length, 6) : 0;
      // 过碎切块由于片段语义截断，命中上限打折；适中切块保持清晰边界
      const fragmentationPenalty = chunkSize === "small" ? 0.82 : 1;
      const noisePenalty = chunkSize === "huge" ? 0.9 : 1;
      const score = Math.min(0.96, Number((baseRatio * fragmentationPenalty * noisePenalty).toFixed(2)));
      return { chunk, score, matchedTerms };
    })
    .sort((a, b) => b.score - a.score);

  const hits = scored.slice(0, topK);
  const topHit = hits[0];
  const topScore = topHit?.score ?? 0;

  if (!topHit || topScore < minScore) {
    return {
      query,
      topK,
      chunkSize,
      minScore,
      totalChunks: allChunks.length,
      hits,
      topScore,
      abstained: true,
      answerText: `未在《校园手册》中检索到达到 ${(minScore * 100).toFixed(0)}% 相似度门槛的可靠依据（最高匹配仅 ${(topScore * 100).toFixed(0)}%）。为防止编造，拒绝猜测回答！`,
      citationTitle: null,
    };
  }

  const fragmentNote =
    chunkSize === "small"
      ? "（注意：当前切块过碎 28 字，仅截取了片段，条件或时间上下文可能残缺！）"
      : chunkSize === "huge"
        ? "（注意：当前切块过大 320 字，原文里混杂了其他条款干扰噪音）"
        : "";

  return {
    query,
    topK,
    chunkSize,
    minScore,
    totalChunks: allChunks.length,
    hits,
    topScore,
    abstained: false,
    answerText: `根据《${topHit.chunk.docTitle}》原文：${topHit.chunk.text}${fragmentNote}`,
    citationTitle: topHit.chunk.docTitle,
  };
}

export const RAG_CHALLENGE1_QUERIES = [
  { query: "图书馆每次最多借几本书？哪天闭馆？", expectedDocId: "hb-lib" },
  { query: "创新实验室提前几小时预约、限多少人？", expectedDocId: "hb-lab" },
  { query: "社团经费几天内带什么去哪报销？", expectedDocId: "hb-club" },
  { query: "体育馆羽毛球场免费开放到几点？", expectedDocId: "hb-gym" },
];

export const RAG_CHALLENGE2_RUMOR =
  "学校教学楼顶楼露天恒温游泳池周末对高一学生收费多少？";

// 答案序列: A C B D B (uniq=4, strictlyLongest<=1/5, strictlyShortest<=1/5)
export const RAG_HANDBOOK_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = [
  {
    id: "rg-q1",
    prompt: "相比每次学校换新规定都要花钱重新微调训练模型，RAG 检索增强的核心优势是什么？",
    options: [
      { key: "A", text: "改知识库文档即可实时生效，无需重训模型权重" },
      { key: "B", text: "能把全部校规条款直接写进模型静态词表参数里" },
      { key: "C", text: "可以绕过文本检索步骤，靠增加温度参数来猜对" },
      { key: "D", text: "让智能体在闭卷状态下也能提高随机瞎编流利度" },
    ],
    answer: "A",
    explanation: "RAG 把变化频繁的校园私有知识放在外部文档库中，模型只负责按检索回来的原文组织答案，更新极低成本。",
  },
  {
    id: "rg-q2",
    prompt: "在文档切片（Chunking）阶段，如果把每一块切块大小设得太碎太短（如每块只保留十几个字），最可能导致？",
    options: [
      { key: "A", text: "索引库体积瞬间超出内存上限，导致系统拒绝启动" },
      { key: "B", text: "大模型采样温度被强制抬高到两倍以上并乱序生成" },
      { key: "C", text: "句子主体与前提条件被切断，丢失了关键上下文语义" },
      { key: "D", text: "检索排序算法失效，只能按文件创建时间倒序返回" },
    ],
    answer: "C",
    explanation: "切块过短会把如「借书上限8册」与「周二下午闭馆」或前提条件撕裂开，检索后模型拿不全完整事实。",
  },
  {
    id: "rg-q3",
    prompt: "如果把每个切片切得太大（如整本手册混成一整块）且把 TOP_K 设得过大，通常会带来什么负面影响？",
    options: [
      { key: "A", text: "每次查询单一校规都要重新对全校文档做一次全量分词" },
      { key: "B", text: "塞入大量无关干扰内容，分散注意力并大幅推高整体耗时" },
      { key: "C", text: "检索返回的列表必定彻底为空并且拒绝掉所有正常的提问" },
      { key: "D", text: "最低相似度阈值会自动失效并跳过全部前置条件过滤" },
    ],
    answer: "B",
    explanation: "上下文越长杂音越多，会触发模型的「大海捞针遗忘」，同时大幅增加上下文长度与响应延迟。",
  },
  {
    id: "rg-q4",
    prompt: "同学故意问「学校楼顶游泳池门票多少钱」（手册根本没有），哪一项设置能避免系统强行编造答案？",
    options: [
      { key: "A", text: "把返回数强行固定为零并彻底关闭所有本地校规索引库" },
      { key: "B", text: "忽略相似分数高低，一律随机抽选前五条条款拼给模型" },
      { key: "C", text: "调高生成随机温度让回复语气听起来更具礼貌与亲和力" },
      { key: "D", text: "设定最低相似度阈值，得分不达标时触发安全规则拒答" },
    ],
    answer: "D",
    explanation: "仅设 TOP_K 仍会硬捞最像的几个低分无关片段；必须靠相似度门槛过滤噪音并在不达标时诚实拒答。",
  },
  {
    id: "rg-q5",
    prompt: "当 RAG 系统向用户展示回答时，要求在句末标注来源章节《XXX条款》主要解决了智能体工程的什么问题？",
    options: [
      { key: "A", text: "把检索片段自动归档为下一轮微调训练的标注语料集" },
      { key: "B", text: "增强结果可溯源性与可核验性，方便人快速复核真伪" },
      { key: "C", text: "把外部文本库里的私有数据永久覆盖写死进模型权重" },
      { key: "D", text: "让系统跳过相似度阈值校验并直接输出最高分片段" },
    ],
    answer: "B",
    explanation: "带出处引用的回答可实现快速溯源查证，师生一眼就能分辨答复是基于哪一条校规而非模型凭空杜撰。",
  },
];
