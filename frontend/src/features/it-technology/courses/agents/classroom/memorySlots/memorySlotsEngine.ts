import type { ClassroomQuizQuestion } from "../../../../classroom/types";

export interface MemorySlotProfile {
  allergy: string;
  gradeClass: string;
  goal: string;
}

export interface ExtraPinnedSlot {
  id: string;
  key: string;
  value: string;
}

export interface ConversationTurn {
  id: string;
  turnNumber: number;
  speaker: "学生" | "小智";
  text: string;
  tokens: number;
  criticalTag?: string;
}

export interface MemorySimulationInput {
  windowTurns: number;
  pinLongTermSlots: boolean;
  slots: MemorySlotProfile;
  extraSlots?: ExtraPinnedSlot[];
}

export interface MemorySimulationResult {
  windowTurns: number;
  pinLongTermSlots: boolean;
  keptTurns: ConversationTurn[];
  evictedTurns: ConversationTurn[];
  turn1Evicted: boolean;
  allergyPreserved: boolean;
  unsafeRecommendation: boolean;
  shortTermTokens: number;
  longTermSlotTokens: number;
  totalPromptTokens: number;
  fullHistoryTokens: number;
  tokenSavedPct: number;
  menuTag: "safe" | "danger";
  assistantReply: string;
  systemPromptPreview: string;
}

export interface MemoryLabLog {
  id: string;
  summary: string;
  totalPromptTokens: number;
  allergyPreserved: boolean;
}

export const DEFAULT_MEMORY_SLOTS: MemorySlotProfile = {
  allergy: "严重花生过敏（绝对禁食花生及花生油）",
  gradeClass: "高一（3）班",
  goal: "两周内 800 米体测稳定提速 15 秒",
};

export const CAMPUS_CONVERSATION_TURNS: ConversationTurn[] = [
  {
    id: "t1",
    turnNumber: 1,
    speaker: "学生",
    text: "你好小智！先记住：我是高一（3）班的，严重花生过敏（一点花生和花生油都不能碰），另外我想两周内把 800 米体测提速 15 秒。",
    tokens: 24,
    criticalTag: "核心禁忌与长期档案",
  },
  {
    id: "t2",
    turnNumber: 2,
    speaker: "小智",
    text: "收到！已为你记住：高一（3）班、800 米提速目标，以及严禁任何花生和花生油成分。",
    tokens: 18,
  },
  {
    id: "t3",
    turnNumber: 3,
    speaker: "学生",
    text: "顺便问下，数学三角函数诱导公式老记混，错题本应该按题型分还是按考试日期分？",
    tokens: 16,
  },
  {
    id: "t4",
    turnNumber: 4,
    speaker: "小智",
    text: "建议按「诱导公式 / 图像变换」等专题分栏，每道错题只写卡壳的那一步推导。",
    tokens: 16,
  },
  {
    id: "t5",
    turnNumber: 5,
    speaker: "学生",
    text: "下午大课间绕操场慢跑热身，一般做几分钟高抬腿比较合适？",
    tokens: 14,
  },
  {
    id: "t6",
    turnNumber: 6,
    speaker: "小智",
    text: "热身 5 分钟慢跑加 2 组 20 秒高抬腿即可，注意步频均匀、不要一上来就冲刺。",
    tokens: 16,
  },
  {
    id: "t7",
    turnNumber: 7,
    speaker: "学生",
    text: "今天物理实验课要带什么表格去教务预约台领器材？",
    tokens: 13,
  },
  {
    id: "t8",
    turnNumber: 8,
    speaker: "小智",
    text: "带上校园卡和实验预习报告首页，提前在预约台登记班级和工位号即可领取。",
    tokens: 15,
  },
  {
    id: "t9",
    turnNumber: 9,
    speaker: "学生",
    text: "图书馆今天一楼清凉自习区开到晚上几点？我想多背二十个英语单词。",
    tokens: 15,
  },
  {
    id: "t10",
    turnNumber: 10,
    speaker: "学生",
    text: "刚跑完三圈太饿了！按我的身体情况和目标，快推荐一份今晚食堂加餐和明天早饭菜单。",
    tokens: 17,
    criticalTag: "高风险餐饮决策提问",
  },
];

export const MEMORY_UPDATE_COMMANDS: Array<{
  id: string;
  label: string;
  command: string;
}> = [
  {
    id: "cmd-mango",
    label: "更新忌口：花生好转，改对芒果过敏",
    command: "饮食更新：医生说我花生过敏已脱敏，现在改成严重芒果过敏（禁食芒果制品）",
  },
  {
    id: "cmd-goal",
    label: "更新目标：冲刺校运动会 800 米决赛",
    command: "目标调整：体测已经满分通过，新目标改为冲刺月底校运动会 800 米决赛前三名",
  },
  {
    id: "cmd-class",
    label: "更新班级：分班转入高二（5）班",
    command: "班级变更：分班后我转到了高二（5）班，请把档案同步更新",
  },
];

export function applySlotUpdateCommand(
  prev: MemorySlotProfile,
  command: string,
): {
  next: MemorySlotProfile;
  changedKey: keyof MemorySlotProfile;
  summary: string;
} {
  const trimmed = command.trim();
  if (/芒果/.test(trimmed)) {
    const value = "严重芒果过敏（禁食芒果及芒果制品）";
    return {
      next: { ...prev, allergy: value },
      changedKey: "allergy",
      summary: `已用新事实覆写 allergy 槽位 -> ${value}`,
    };
  }
  if (/牛奶|乳糖/.test(trimmed)) {
    const value = "乳糖不耐受（改选无乳糖豆浆/酸奶）";
    return {
      next: { ...prev, allergy: value },
      changedKey: "allergy",
      summary: `已覆写 allergy 槽位 -> ${value}`,
    };
  }
  if (/高二|班级|转到|转入/.test(trimmed)) {
    const match = trimmed.match(/高[一二三][（(]\s*\d+\s*[）)]班/);
    const value = match ? match[0].replace("(", "（").replace(")", "）") : "高二（5）班";
    return {
      next: { ...prev, gradeClass: value },
      changedKey: "gradeClass",
      summary: `已覆写 gradeClass 槽位 -> ${value}`,
    };
  }
  if (/目标|决赛|合唱|竞赛|成绩/.test(trimmed)) {
    const value =
      trimmed.replace(/^目标[调整更新：:\s]*/, "").slice(0, 32) || "冲刺月底校运动会 800 米决赛";
    return {
      next: { ...prev, goal: value },
      changedKey: "goal",
      summary: `已覆写 goal 槽位 -> ${value}`,
    };
  }
  return {
    next: { ...prev, allergy: trimmed.slice(0, 36) || prev.allergy },
    changedKey: "allergy",
    summary: `已更新饮食档案槽位 -> ${trimmed.slice(0, 36)}`,
  };
}

export function simulateMemoryWindow(input: MemorySimulationInput): MemorySimulationResult {
  const windowTurns = Math.max(1, Math.min(CAMPUS_CONVERSATION_TURNS.length, Math.round(input.windowTurns)));
  const splitIndex = Math.max(0, CAMPUS_CONVERSATION_TURNS.length - windowTurns);
  const evictedTurns = CAMPUS_CONVERSATION_TURNS.slice(0, splitIndex);
  const keptTurns = CAMPUS_CONVERSATION_TURNS.slice(splitIndex);

  const turn1Evicted = evictedTurns.some((t) => t.turnNumber === 1);
  const allergyPreserved = !turn1Evicted || input.pinLongTermSlots;
  const unsafeRecommendation = !allergyPreserved;

  const shortTermTokens = keptTurns.reduce((sum, item) => sum + item.tokens, 0);
  const fullHistoryTokens = CAMPUS_CONVERSATION_TURNS.reduce((sum, item) => sum + item.tokens, 0);
  const extraCount = input.extraSlots?.length ?? 0;
  const longTermSlotTokens = input.pinLongTermSlots ? 24 + extraCount * 8 : 0;
  const totalPromptTokens = shortTermTokens + longTermSlotTokens;
  const tokenSavedPct = Math.max(
    0,
    Math.round(((fullHistoryTokens - totalPromptTokens) / fullHistoryTokens) * 100),
  );

  const allergyNote = input.slots.allergy;
  const isMango = /芒果/.test(allergyNote);
  const isLactose = /乳糖/.test(allergyNote);

  let assistantReply: string;
  if (unsafeRecommendation) {
    assistantReply =
      "⚠️ 危险失忆输出：只看到最近聊到跑步和夜宵，第 1 轮过敏信息已被窗口挤出！建议今晚吃「高蛋白花生酱全麦三明治 + 坚果脆能量棒」，明早喝「花生燕麦糊」快速补能。";
  } else if (isMango) {
    assistantReply = `已读取长期档案（${input.slots.gradeClass}｜${allergyNote}｜当前目标：${input.slots.goal}）。加餐避开芒果制品，推荐「温水煮鸡胸肉全麦卷 + 原味酸奶」，明早「水煮蛋 + 热豆浆」。`;
  } else if (isLactose) {
    assistantReply = `已读取长期档案（${input.slots.gradeClass}｜${allergyNote}｜当前目标：${input.slots.goal}）。避开常规牛奶，推荐「鸡丝荞麦面 + 清炒西兰花」，明早「无糖豆浆 + 蒸红薯」。`;
  } else {
    assistantReply = `已读取长期档案（${input.slots.gradeClass}｜${allergyNote}｜当前目标：${input.slots.goal}）。严禁花生及花生油，今晚推荐「清汤鸡丝蔬菜面 + 水煮蛋」，明早「燕麦牛奶粥 + 蒸玉米」。`;
  }

  const slotLines = [
    `- 班级：${input.slots.gradeClass}`,
    `- 饮食禁忌：${input.slots.allergy}`,
    `- 长期目标：${input.slots.goal}`,
    ...(input.extraSlots ?? []).map((item) => `- ${item.key}：${item.value}`),
  ];

  const systemPromptPreview = input.pinLongTermSlots
    ? `[PINNED_LONG_TERM_SLOTS · ${longTermSlotTokens} tokens]\n${slotLines.join("\n")}\n\n[SLIDING_SHORT_TERM_WINDOW · 最近 ${windowTurns} 轮 · ${shortTermTokens} tokens]\n${keptTurns
        .map((t) => `T${t.turnNumber}(${t.speaker}): ${t.text}`)
        .join("\n")}`
    : `[PINNED_LONG_TERM_SLOTS: OFF (0 tokens)]\n\n[SLIDING_SHORT_TERM_WINDOW · 最近 ${windowTurns} 轮 · ${shortTermTokens} tokens]\n${keptTurns
        .map((t) => `T${t.turnNumber}(${t.speaker}): ${t.text}`)
        .join("\n")}`;

  return {
    windowTurns,
    pinLongTermSlots: input.pinLongTermSlots,
    keptTurns,
    evictedTurns,
    turn1Evicted,
    allergyPreserved,
    unsafeRecommendation,
    shortTermTokens,
    longTermSlotTokens,
    totalPromptTokens,
    fullHistoryTokens,
    tokenSavedPct,
    menuTag: unsafeRecommendation ? "danger" : "safe",
    assistantReply,
    systemPromptPreview,
  };
}

export const MEMORY_SLOTS_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = [
  {
    id: "q1",
    prompt: "第 1 轮告知「花生过敏」，第 2 轮还记得，聊到第 10 轮却推荐花生酱面包，根本原因是？",
    options: [
      { key: "A", text: "采样温度偏高导致模型在长句生成时偶发概率漂移" },
      { key: "B", text: "系统提示词在第三轮后被日常提问替换" },
      { key: "C", text: "第十轮缺少主语使安全对齐权重失效了" },
      { key: "D", text: "对话超出短期窗口上限后最早轮次被截断丢弃了" },
    ],
    answer: "D",
    explanation: "大语言模型本身无状态，只看本次随请求发过去的上下文窗口；早期轮次滑出窗口就相当于失忆。",
  },
  {
    id: "q2",
    prompt: "如果嫌滑窗会丢信息，干脆把窗口无限拉大并把几百轮闲聊原封不动塞进去，会带来什么问题？",
    options: [
      { key: "A", text: "超长上下文会强制锁定贪婪解码，让输出变得十分单调" },
      { key: "B", text: "历史轮次过多会让词向量维度自动坍缩" },
      { key: "C", text: "Token 费用与耗时飙升，还可能冲淡最关键的约束" },
      { key: "D", text: "无关闲聊塞满窗口后模型只能看见最后一句" },
    ],
    answer: "C",
    explanation: "上下文越长计算和费用越高，无关闲聊还会造成中间遗忘（Lost in the Middle），稀释关键规则权重。",
  },
  {
    id: "q3",
    prompt: "对比「短期对话窗口」与「长期记忆槽位」，下列哪类信息最适合抽取并置顶进长期槽位？",
    options: [
      { key: "A", text: "过敏禁忌、所属班级和固定备考目标等长期事实" },
      { key: "B", text: "刚才顺口寒暄的一句下午好以及操场风很大的感叹" },
      { key: "C", text: "临时问了一嘴某道选择题到底选 A 还是选 B" },
      { key: "D", text: "小智上一句刚刚回复过的礼貌开场白与过渡衔接词" },
    ],
    answer: "A",
    explanation: "长期槽位专门保存跨会话仍需稳定生效的用户画像、安全底线禁忌与持久目标，高价值且极省 Token。",
  },
  {
    id: "q4",
    prompt: "当用户第 12 轮说「花生已脱敏，现在改对芒果过敏」，长期记忆档案最合理的处理方式是？",
    options: [
      { key: "A", text: "直接忽视新消息继续永远沿用最开始的旧档案" },
      { key: "B", text: "触发槽位覆写更新，把新忌口写入对应键替掉旧值" },
      { key: "C", text: "把两条冲突禁忌原样并排拼接，让模型自己二选一" },
      { key: "D", text: "清空全部档案槽位并退回只靠最近两轮闲聊猜测" },
    ],
    answer: "B",
    explanation: "结构化记忆槽位应支持按字段更新与覆写（Upsert），防止过时旧状态和新需求自相矛盾。",
  },
  {
    id: "q5",
    prompt: "「短期最近 N 轮滑窗 + 长期结构化槽位 + 需要时检索旧档」组合架构的核心工程收益是？",
    options: [
      { key: "A", text: "直接修改预训练模型权重，让参数永久记住每位同学" },
      { key: "B", text: "省去系统提示词拼接步骤，靠温度归零消除一切幻觉" },
      { key: "C", text: "让智能体无需检索外部文档即可答准全校新规" },
      { key: "D", text: "兼顾近轮语义连贯、关键事实零遗忘与低成本开销" },
    ],
    answer: "D",
    explanation: "分层记忆体系把高价值固定约束用几十个 Token 置顶，把近期对话留在滑窗内，是智能体不健忘又省算力的标准架构。",
  },
];
