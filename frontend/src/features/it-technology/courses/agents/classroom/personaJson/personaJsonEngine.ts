import type { ClassroomQuizQuestion } from "../../../../classroom/types";

export type PromptBlockId = "role" | "jsonOnly" | "schemaContract" | "fallbackRule";

export interface ScheduleCardData {
  title: string;
  date: string;
  location: string;
  owner: string;
  priority: "高" | "中";
}

export interface MessyNoticeSample {
  id: string;
  tag: string;
  rawNotice: string;
  expectedCard: ScheduleCardData;
}

export interface PromptBlockMeta {
  id: PromptBlockId;
  label: string;
  snippet: string;
  effect: string;
}

export interface StructuredEvalResult {
  notice: MessyNoticeSample;
  firstRawText: string;
  firstParseOk: boolean;
  firstMissingFields: string[];
  retryTriggered: boolean;
  retryTrace: string[];
  finalCard: ScheduleCardData | null;
  finalValid: boolean;
}

export interface BatchSchemaSummary {
  enabledBlocks: PromptBlockId[];
  retryOnError: boolean;
  temperature: number;
  parsePassPct: number;
  schemaValidPct: number;
  finalSuccessPct: number;
  results: StructuredEvalResult[];
}

export interface PersonaJsonLabLog {
  id: string;
  summary: string;
  finalSuccessPct: number;
  parsePassPct: number;
}

export interface CustomNoticePreset {
  id: string;
  label: string;
  text: string;
}

export interface WorkshopFieldCheck {
  field: keyof ScheduleCardData;
  label: string;
  firstOk: boolean;
  finalValue: string | null;
}

export interface CustomNoticeWorkshopResult extends StructuredEvalResult {
  fieldChecks: WorkshopFieldCheck[];
  errorLocationTitle: string;
  errorLocationDetail: string;
}

export const SCHEDULE_REQUIRED_FIELDS: (keyof ScheduleCardData)[] = [
  "title",
  "date",
  "location",
  "owner",
  "priority",
];

export const PROMPT_BLOCKS: PromptBlockMeta[] = [
  {
    id: "role",
    label: "1. 角色人设 (Role)",
    snippet: "你是严谨的校园教务日程提取助手，只能忠实提取通知中出现过的事实。",
    effect: "确定身份与任务重心，减少无关闲聊和表情符号。",
  },
  {
    id: "jsonOnly",
    label: "2. 纯净格式令 (JSON Only)",
    snippet: "仅输出合法 JSON 对象本身，禁止在 JSON 前后附加任何寒暄或 Markdown 说明文字。",
    effect: "避免前端 JSON.parse() 因「好的，我帮你整理如下：」开头而直接崩溃。",
  },
  {
    id: "schemaContract",
    label: "3. Schema 字段契约",
    snippet: "必须且仅包含以下 5 个字符串键：title、date、location、owner、priority（高/中）。",
    effect: "保证卡片组件读取每个键时不会遇到 undefined 或错名键（如 place 代替 location）。",
  },
  {
    id: "fallbackRule",
    label: "4. 缺项兜底规则",
    snippet: "如通知某项未注明且无法推断，显式填写「待定」，绝不留空字符串或编造。",
    effect: "防止漏字段或高温度下的幻觉填充。",
  },
];

export const MESSY_CAMPUS_NOTICES: MessyNoticeSample[] = [
  {
    id: "notice-robotics",
    tag: "社团招新",
    rawNotice:
      "同学们看过来啦！！周五放学 16:40 机器人社在创新楼 B302 举办新学期迎新与机器狗试飞体验，找高二1班林哲学长报名就行～超重要别迟到！",
    expectedCard: {
      title: "机器人社迎新与试飞体验",
      date: "本周五 16:40",
      location: "创新楼 B302",
      owner: "林哲（高二1班）",
      priority: "高",
    },
  },
  {
    id: "notice-sports",
    tag: "运动会检录",
    rawNotice:
      "关于秋季田径运动会：周六上午 08:20 请所有长跑项目运动员到东操场北侧检录处集合核对号码牌，负责人体育组陈老师。",
    expectedCard: {
      title: "秋季运动会长跑检录",
      date: "本周六 08:20",
      location: "东操场北侧检录处",
      owner: "体育组陈老师",
      priority: "高",
    },
  },
  {
    id: "notice-lab",
    tag: "实验室安全",
    rawNotice:
      "下周一中午 12:30—13:10 化学探究实验室做开放清洁整理，参与值日的同学准时到实验楼 204，找王老师领护目镜和名单。",
    expectedCard: {
      title: "化学探究实验室清洁整理",
      date: "下周一 12:30",
      location: "实验楼 204",
      owner: "王老师",
      priority: "中",
    },
  },
  {
    id: "notice-volunteer",
    tag: "志愿服务",
    rawNotice:
      "周日下午 14:00 学校图书馆一楼招募 8 名图书上架小志愿者，想参加的找团委苏敏老师登记即可。",
    expectedCard: {
      title: "图书馆一楼志愿上架",
      date: "本周日 14:00",
      location: "图书馆一楼",
      owner: "团委苏敏老师",
      priority: "中",
    },
  },
];

export function simulateNoticeExtraction(
  notice: MessyNoticeSample,
  blocks: PromptBlockId[],
  options: {
    retryOnError: boolean;
    injectMissingField: boolean;
    temperature: number;
  },
): StructuredEvalResult {
  const set = new Set<PromptBlockId>(blocks);
  const hasJsonOnly = set.has("jsonOnly");
  const hasSchema = set.has("schemaContract");
  const hasRole = set.has("role");
  const hasFallback = set.has("fallbackRule");

  // 1. 首次模型输出是否能通过 JSON.parse
  const firstParseOk = hasJsonOnly && options.temperature <= 0.7;
  if (!firstParseOk) {
    const bareText = `好呀！我已经帮你看到啦～「${notice.expectedCard.title}」定在 ${notice.expectedCard.date}，记得去 ${notice.expectedCard.location} 找 ${notice.expectedCard.owner} 哦！🎉`;
    const retryTrace = [
      "Attempt #1：模型输出含寒暄与 emoji 的自由散文",
      "Validator：SyntaxError - 无法解析为 JSON 对象",
    ];
    if (options.retryOnError && hasSchema) {
      retryTrace.push("Retry Prompt：仅输出合法 JSON，勿加任何前后缀！");
      retryTrace.push("Attempt #2：自愈重试返回合法 5 字段 JSON");
      return {
        notice,
        firstRawText: bareText,
        firstParseOk: false,
        firstMissingFields: [...SCHEDULE_REQUIRED_FIELDS],
        retryTriggered: true,
        retryTrace,
        finalCard: notice.expectedCard,
        finalValid: true,
      };
    }
    return {
      notice,
      firstRawText: bareText,
      firstParseOk: false,
      firstMissingFields: [...SCHEDULE_REQUIRED_FIELDS],
      retryTriggered: false,
      retryTrace,
      finalCard: null,
      finalValid: false,
    };
  }

  // 2. JSON 可解析时，是否缺人设、缺字段或命名出错
  const dropsLocation =
    options.injectMissingField || !hasRole || !hasSchema || !hasFallback || options.temperature > 0.7;
  if (dropsLocation) {
    const partialObj = hasSchema
      ? {
          title: notice.expectedCard.title,
          date: notice.expectedCard.date,
          owner: notice.expectedCard.owner,
          priority: notice.expectedCard.priority,
        }
      : {
          name: notice.expectedCard.title,
          time: notice.expectedCard.date,
          place: notice.expectedCard.location,
        };
    const missing = SCHEDULE_REQUIRED_FIELDS.filter(
      (f) => !(f in partialObj),
    );
    const firstRawText = JSON.stringify(partialObj, null, 2);
    const retryTrace = [
      `Attempt #1：JSON 语法合法，但 Schema 校验缺少字段 [${missing.join(", ")}]`,
    ];
    if (options.retryOnError && hasSchema) {
      retryTrace.push(`Retry Prompt：上次结果缺少 ${missing.join(", ")}，请补充完整 5 个必需键`);
      retryTrace.push("Attempt #2：校验 5/5 字段全部通过，成功写入日程卡");
      return {
        notice,
        firstRawText,
        firstParseOk: true,
        firstMissingFields: missing,
        retryTriggered: true,
        retryTrace,
        finalCard: notice.expectedCard,
        finalValid: true,
      };
    }
    return {
      notice,
      firstRawText,
      firstParseOk: true,
      firstMissingFields: missing,
      retryTriggered: false,
      retryTrace,
      finalCard: null,
      finalValid: false,
    };
  }

  // 3. 一次直接成功
  const rawValid = JSON.stringify(notice.expectedCard, null, 2);
  return {
    notice,
    firstRawText: rawValid,
    firstParseOk: true,
    firstMissingFields: [],
    retryTriggered: false,
    retryTrace: ["Attempt #1：JSON 解析通过且 Schema 5 项必填字段齐备"],
    finalCard: notice.expectedCard,
    finalValid: true,
  };
}

export function evaluateBatchExtraction(
  blocks: PromptBlockId[],
  options: {
    retryOnError: boolean;
    injectMissingField: boolean;
    temperature: number;
  },
): BatchSchemaSummary {
  const results = MESSY_CAMPUS_NOTICES.map((n) =>
    simulateNoticeExtraction(n, blocks, options),
  );
  const total = results.length;
  const parsePassPct = Math.round(
    (results.filter((r) => r.firstParseOk).length / total) * 100,
  );
  const schemaValidPct = Math.round(
    (results.filter((r) => r.firstParseOk && r.firstMissingFields.length === 0).length / total) * 100,
  );
  const finalSuccessPct = Math.round(
    (results.filter((r) => r.finalValid).length / total) * 100,
  );
  return {
    enabledBlocks: [...blocks],
    retryOnError: options.retryOnError,
    temperature: options.temperature,
    parsePassPct,
    schemaValidPct,
    finalSuccessPct,
    results,
  };
}

// 答案序列: C A D B C (uniq=4, strictlyLongest=0/5, strictlyShortest<=1/5)
export const PERSONA_JSON_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = [
  {
    id: "pj-q1",
    prompt: "下游前端卡片组件直接调用 JSON.parse(reply) 却频繁报错崩溃，最常见的元凶是什么？",
    options: [
      { key: "A", text: "大模型词表不支持输出中文标点和阿拉伯数字" },
      { key: "B", text: "输入通知里的日期文本没有提前转换成时间戳" },
      { key: "C", text: "模型回复前后夹带寒暄文字或缺少标准引号括号" },
      { key: "D", text: "单次请求长度超过前端卡片最大像素宽度限制" },
    ],
    answer: "C",
    explanation: "只要在 JSON 大括号外出现「好的！我为您整理如下：」或格式损坏的标点，JSON.parse 就会立即抛出语法错误。",
  },
  {
    id: "pj-q2",
    prompt: "当用户输入和系统指令（System Prompt）在输出格式要求上发生冲突时，规范程序一般如何处理？",
    options: [
      { key: "A", text: "系统提示词拥有更高约束优先级，规定输出结构底线" },
      { key: "B", text: "以最后一条用户消息为准，自动覆盖系统格式要求" },
      { key: "C", text: "跳过所有提示词约束并将两段文字直接拼接后输出" },
      { key: "D", text: "把冲突字段留空并交由大模型自由发挥补充自然语言" },
    ],
    answer: "A",
    explanation: "System Prompt 位于系统指令槽位，用来锚定智能体角色身份、格式规范与不可逾越的边界。",
  },
  {
    id: "pj-q3",
    prompt: "为什么光要求「只输出 JSON」还不够，往往还要附带明确的 Schema 字段清单？",
    options: [
      { key: "A", text: "加上清单后就能省略代码层的任何格式校验与异常捕获" },
      { key: "B", text: "清单会自动把模型采样温度固定为零并锁死全部随机性" },
      { key: "C", text: "附带清单可以让大模型不读通知原文就直接推算日期" },
      { key: "D", text: "锁定精确键名类型避免用别名代替导致取字段崩溃" },
    ],
    answer: "D",
    explanation: "JSON 语法正确不代表键名一致；Schema 契约锁定了 exact keys 与枚举范围，防止下游取字段拿不到数据。",
  },
  {
    id: "pj-q4",
    prompt: "代码侧实施「校验失败 → 自动重试（Validate & Retry）」自愈机制时，发给模型下一轮消息的核心内容是？",
    options: [
      { key: "A", text: "原封不动重复发送上一轮提示词，等待模型随机碰对" },
      { key: "B", text: "指出具体缺失字段或报错原因，要求按原契约重出" },
      { key: "C", text: "调高采样温度到最大值并清空系统角色人设限制" },
      { key: "D", text: "放弃 JSON 格式要求，改用纯自然语言段落重新提取" },
    ],
    answer: "B",
    explanation: "将具体校验错误信息（如缺少 location 字段）回传给模型重试，能显著提高二次提取的准确率。",
  },
  {
    id: "pj-q5",
    prompt: "把混乱通知精准抽取成严谨 JSON 日程卡时，通常更推荐怎么设置大模型采样温度（Temperature）？",
    options: [
      { key: "A", text: "尽量拉高采样温度到两倍以上以丰富每张卡片的文字修辞" },
      { key: "B", text: "每轮随机切换高低温度让同一批通知呈现不同排版风格" },
      { key: "C", text: "设在较低区间压低发散，保障字段键名与格式稳定的输出" },
      { key: "D", text: "只靠调高温度替代 Schema 契约来自动补全缺失的字段" },
    ],
    answer: "C",
    explanation: "结构化抽取看重精准、稳定、可重复；低温（如 0.1～0.3）能压低发散与格式破坏概率。",
  },
];

export const WORKSHOP_NOTICE_PRESETS: CustomNoticePreset[] = [
  {
    id: "ws-nightmarket",
    label: "社团创意夜市",
    text: "紧急通知大家！！本周五晚上 18:30 校园科创创意夜市将在南区风雨操场火热开摊，摊主务必提前半小时找学生会周明学长签到领灯牌，超重要别迟到！",
  },
  {
    id: "ws-dubbing",
    label: "动漫配音大赛",
    text: "哈喽小伙伴们～下周三下午 15:10 动漫社在音乐厅 102 举办「声临其境」校园配音大赛决赛，想当大众评审的同学直接联系林雪老师领荧光棒啦！",
  },
  {
    id: "ws-nolocation",
    label: "缺地点残缺通知",
    text: "明天中午 12:20 编程竞赛集训队开赛前动员会，请所有入选队员找信息组赵凯老师领取模拟卷（教室待定，请先留意群消息）。",
  },
];

const FIELD_LABEL_MAP: Record<keyof ScheduleCardData, string> = {
  title: "活动标题 (title)",
  date: "日期时间 (date)",
  location: "活动地点 (location)",
  owner: "负责人 (owner)",
  priority: "优先级 (priority)",
};

export function parseCustomCampusNotice(rawText: string): ScheduleCardData {
  const text = rawText.trim() || WORKSHOP_NOTICE_PRESETS[0].text;

  // 提取日期时间
  const dateMatch = text.match(
    /(?:本周[一二三四五六日天]|下周[一二三四五六日天]|周[一二三四五六日天]|明天|后天|今晚|今天|\d{1,2}月\d{1,2}[日号])(?:\s*(?:上午|下午|中午|晚上|晚|早))?(?:\s*\d{1,2}[:：]\d{2})?/,
  );
  const date = dateMatch ? dateMatch[0].replace(/：/g, ":").replace(/\s+/g, " ").trim() : "待定";

  // 提取地点
  const locMatch = text.match(
    /(?:南区风雨操场|东操场[^\s，。！!；;、]*|西操场[^\s，。！!；;、]*|创新楼\s*[A-Z]?\d{3}|实验楼\s*[A-Z]?\d{3}|教学楼\s*[A-Z]?\d{3}|音乐厅\s*\d{0,3}|图书馆[^\s，。！!；;、]*|体育馆[^\s，。！!；;、]*|汇报厅[^\s，。！!；;、]*|报告厅[^\s，。！!；;、]*|礼堂[^\s，。！!；;、]*|操场[^\s，。！!；;、]*|[A-Z]\d{3}[^\s，。！!；;、]*)/,
  );
  const location = locMatch ? locMatch[0].trim() : "待定";

  // 提取负责人
  const ownerMatch =
    text.match(/(?:找|联系|负责人[：:]?\s*)([\u4e00-\u9fa5]{1,8}(?:老师|学长|学姐|同学|主任|社长))/) ??
    text.match(/([\u4e00-\u9fa5]{1,4}(?:老师|学长|学姐|主任|社长))/);
  const owner = ownerMatch ? ownerMatch[1].trim() : "待定";

  // 提取标题
  const quoteTitle = text.match(/[「《]([^」》]{2,20})[」》]/);
  const eventTitle = text.match(
    /(?:举办|开展|举行|招募|关于|开)([^\s，。！!；;（(]{3,18})/,
  );
  let title = "校园待办日程";
  if (quoteTitle) {
    title = quoteTitle[1].trim();
  } else if (text.includes("科创创意夜市")) {
    title = "校园科创创意夜市";
  } else if (text.includes("赛前动员会")) {
    title = "编程竞赛赛前动员会";
  } else if (eventTitle) {
    title = eventTitle[1].replace(/[：:]/g, "").trim();
  } else {
    const cleaned = text
      .replace(/^(?:紧急通知大家|同学们看过来啦|哈喽小伙伴们|通知)[！!～~，,：:\s]*/, "")
      .split(/[，。！!；;]/)[0]
      .trim();
    if (cleaned.length >= 2) {
      title = cleaned.slice(0, 16);
    }
  }

  // 提取优先级
  const priority: "高" | "中" = /紧急|务必|超重要|重要|别迟到|必到|立刻|截止|决赛/.test(text)
    ? "高"
    : "中";

  return { title, date, location, owner, priority };
}

export function evaluateCustomNoticeWorkshop(
  rawText: string,
  blocks: PromptBlockId[],
  options: {
    retryOnError: boolean;
    injectMissingField: boolean;
    temperature: number;
  },
): CustomNoticeWorkshopResult {
  const expectedCard = parseCustomCampusNotice(rawText);
  const sample: MessyNoticeSample = {
    id: "custom-workshop-notice",
    tag: "工坊自定义通知",
    rawNotice: rawText.trim() || WORKSHOP_NOTICE_PRESETS[0].text,
    expectedCard,
  };
  const evalRes = simulateNoticeExtraction(sample, blocks, options);
  const missingSet = new Set(evalRes.firstMissingFields);
  const fieldChecks: WorkshopFieldCheck[] = SCHEDULE_REQUIRED_FIELDS.map((field) => ({
    field,
    label: FIELD_LABEL_MAP[field],
    firstOk: evalRes.firstParseOk && !missingSet.has(field),
    finalValue: evalRes.finalCard ? evalRes.finalCard[field] : null,
  }));

  let errorLocationTitle = "首轮校验一次通过 ✓";
  let errorLocationDetail =
    "Attempt #1 直接通过 JSON.parse() 语法检查与 5 项必填 Schema 契约，无需触发重试。";

  if (!evalRes.firstParseOk) {
    errorLocationTitle = "SyntaxError · 首轮 JSON.parse 语法解析崩溃";
    errorLocationDetail = !blocks.includes("jsonOnly")
      ? "定位原因：未启用「纯净格式令 (JSON Only)」，模型在开头夹带寒暄散文与表情，解析器在第 1 个汉字处抛出语法异常。"
      : `定位原因：采样温度 T=${options.temperature.toFixed(1)} 过高（> 0.7），模型发散夹带多余说明文字导致解析崩溃。`;
  } else if (evalRes.firstMissingFields.length > 0) {
    errorLocationTitle = `SchemaValidationError · 缺少必填键 [${evalRes.firstMissingFields.join(", ")}]`;
    errorLocationDetail = options.injectMissingField
      ? `定位原因：故障注入模拟模型偶发漏掉 ${evalRes.firstMissingFields.join(" / ")} 字段，被代码层校验器精准拦截。`
      : !blocks.includes("schemaContract")
        ? "定位原因：未启用「Schema 字段契约」，模型擅自输出别名键（name/time/place），与组件接口 5 键失配。"
        : "定位原因：缺少人设或兜底规则积木，导致首轮必填字段残缺。";
  }

  return {
    ...evalRes,
    fieldChecks,
    errorLocationTitle,
    errorLocationDetail,
  };
}
