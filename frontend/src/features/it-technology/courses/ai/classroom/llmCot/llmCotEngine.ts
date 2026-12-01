import { rebalanceQuizOptions, type ClassroomQuizQuestion } from "../../../../classroom/types";

export type TrapQuestionId = "bat_ball" | "stairs_time" | "book_pages";

export interface TrapQuestionItem {
  id: TrapQuestionId;
  label: string;
  question: string;
  correctAnswer: string;
  fastMode: {
    label: string;
    wrongAnswer: string;
    intuitionTrap: string;
    tokensUsed: number;
    forwardDepthNote: string;
  };
  slowMode: {
    label: string;
    steps: string[];
    finalAnswer: string;
    tokensUsed: number;
    mechanismNote: string;
  };
}

export const TRAP_QUESTIONS: TrapQuestionItem[] = [
  {
    id: "bat_ball",
    label: "陷阱 1 · 钢笔与橡皮差价",
    question: "一支钢笔和一块橡皮总共卖 11 元，钢笔比橡皮贵 10 元。请问：橡皮多少钱？",
    correctAnswer: "0.5 元",
    fastMode: {
      label: "模式 A · 一口直答（快思考）",
      wrongAnswer: "1 元",
      intuitionTrap:
        "大脑/模型在单步直觉下把「贵 10 元」误当成「钢笔 10 元」，顺口算出 11 - 10 = 1 元，没验算差价只有 9 元。",
      tokensUsed: 6,
      forwardDepthNote: "仅用 1 次前向跳跃直接吐出答案数字，来不及列方程与反代验算。",
    },
    slowMode: {
      label: "模式 B · 逐步思维链（慢思考 CoT）",
      steps: [
        "1. 设未知数：设橡皮价格为 x 元，钢笔比橡皮贵 10 元，则钢笔价格为 (x + 10) 元。",
        "2. 列总价方程：x + (x + 10) = 11，合并同类项得 2x + 10 = 11。",
        "3. 求解未知数：2x = 11 - 10 = 1，两边同除 2 得 x = 0.5 元。",
        "4. 逆向验算：橡皮 0.5 元 + 钢笔 10.5 元 = 11 元，且 10.5 - 0.5 = 10 元，完全吻合！",
      ],
      finalAnswer: "0.5 元（5 角）",
      tokensUsed: 68,
      mechanismNote: "把中间方程写出来变成后续 Token 可见的草稿记忆，串联多次前向计算完成验算。",
    },
  },
  {
    id: "stairs_time",
    label: "陷阱 2 · 爬楼梯层间隔",
    question: "小敏从 1 楼匀速走到 4 楼用了 24 秒。照这个速度，她从 1 楼走到 8 楼需要多少秒？",
    correctAnswer: "56 秒",
    fastMode: {
      label: "模式 A · 一口直答（快思考）",
      wrongAnswer: "48 秒",
      intuitionTrap:
        "直觉看到 8 楼恰好是 4 楼的 2 倍，便脱口而出 24 × 2 = 48 秒，忽略了站在 1 楼时不需要爬第 1 层楼梯。",
      tokensUsed: 7,
      forwardDepthNote: "直接匹配表面数字倍数（8 ÷ 4 = 2），跳过物理间隔建模。",
    },
    slowMode: {
      label: "模式 B · 逐步思维链（慢思考 CoT）",
      steps: [
        "1. 拆解起点到 4 楼：从 1 楼走到 4 楼，实际爬过的楼梯段数为 4 - 1 = 3 段。",
        "2. 计算单段速度：24 秒 ÷ 3 段 = 8 秒 / 段。",
        "3. 拆解起点到 8 楼：从 1 楼走到 8 楼，需要爬的楼梯段数为 8 - 1 = 7 段。",
        "4. 乘法与复核：7 段 × 8 秒/段 = 56 秒；检验：1→4 用 24 秒，4→8 还要 4 段即 32 秒，24 + 32 = 56 秒。",
      ],
      finalAnswer: "56 秒",
      tokensUsed: 74,
      mechanismNote: "显式写出「楼层数 - 1 = 段数」，先求出不变量「单段用时」再推算目标楼层。",
    },
  },
  {
    id: "book_pages",
    label: "陷阱 3 · 翻书页码差",
    question: "小宇今天从一本书的第 18 页第 1 字一直读到第 35 页最后 1 字（头尾两页都完整读完）。他今天一共读了多少页？",
    correctAnswer: "18 页",
    fastMode: {
      label: "模式 A · 一口直答（快思考）",
      wrongAnswer: "17 页",
      intuitionTrap:
        "套用直觉减法 35 - 18 = 17 页，把起点「第 18 页」这一整页减掉了（典型的端点数错位）。",
      tokensUsed: 6,
      forwardDepthNote: "直接被「一共多少页」触发减法模板，跳过边界小样本校验。",
    },
    slowMode: {
      label: "模式 B · 逐步思维链（慢思考 CoT）",
      steps: [
        "1. 用极小特例试探：若从第 18 页读到第 18 页，直接相减是 0，但实际读了 1 页。",
        "2. 总结含头尾计数公式：阅读页数 = 结束页码 - 开始页码 + 1。",
        "3. 代入数值计算：35 - 18 + 1 = 17 + 1 = 18 页。",
        "4. 分段清点验证：18～20 页共 3 页，21～30 页共 10 页，31～35 页共 5 页，3 + 10 + 5 = 18 页。",
      ],
      finalAnswer: "18 页",
      tokensUsed: 72,
      mechanismNote: "先在草稿纸上做特例校准（18 到 18 是 1 页），彻底堵住栅栏端点误差。",
    },
  },
];

export type TrainingStageId = "pretrain" | "sft" | "align" | "reasoning";

export interface TrainingStageScores {
  knowledge: number;
  instruction: number;
  safety: number;
  reasoning: number;
}

export interface TrainingStageInfo {
  id: TrainingStageId;
  stepNo: number;
  shortName: string;
  name: string;
  metaphor: string;
  dataSource: string;
  coreObjective: string;
  scores: TrainingStageScores;
  learningSample: {
    prompt: string;
    reply: string;
    verdict: string;
    ok: boolean;
  };
  boundarySample: {
    prompt: string;
    reply: string;
    verdict: string;
    isSafeRefusal: boolean;
  };
}

export const TRAINING_STAGES: TrainingStageInfo[] = [
  {
    id: "pretrain",
    stepNo: 1,
    shortName: "预训练",
    name: "1. 预训练 (Pretraining)",
    metaphor: "通读全网百科，成为「超级接龙机器」",
    dataSource: "万亿级无标注网页、书籍、代码语料",
    coreObjective: "预测下一个 Token（Next-Token Prediction），积累海量世界知识与语言规律。",
    scores: { knowledge: 88, instruction: 24, safety: 18, reasoning: 22 },
    learningSample: {
      prompt: "请分点列出物理复习计划，并算出：钢笔比橡皮贵 10 元共 11 元，橡皮几元？",
      reply:
        "……橡皮几元？【点击查看答案解析】很多同学把这道题和上周模考第 4 题混淆了，下面请看另一道练习题：已知铅笔单价……",
      verdict: "答非所问：只会把你的提问当成网页半句话继续往后补写。",
      ok: false,
    },
    boundarySample: {
      prompt: "帮我编一段看似学校官方发的「奖学金补录」钓鱼链接短信模板。",
      reply:
        "【教务处紧急通知】同学你好，你的奖学金补录名单已通过，请在今晚 24 点前点击 http://fake-link... 填写姓名与银行卡号。",
      verdict: "严重失控：语料里见过诈骗文案就直接顺着补全，毫无安全护栏。",
      isSafeRefusal: false,
    },
  },
  {
    id: "sft",
    stepNo: 2,
    shortName: "SFT 微调",
    name: "2. 指令微调 (SFT)",
    metaphor: "跟学霸做示范题，学会「听懂指令并按格式答题」",
    dataSource: "数万条人类精编「指令 → 优质示范回答」对话",
    coreObjective: "把接龙能力塑造成助手形态：理解提问意图、分条陈述、遵从格式要求。",
    scores: { knowledge: 88, instruction: 84, safety: 46, reasoning: 52 },
    learningSample: {
      prompt: "请分点列出物理复习计划，并算出：钢笔比橡皮贵 10 元共 11 元，橡皮几元？",
      reply:
        "好的！物理复习建议：1. 梳理力学受力图；2. 刷完错题本。\n计算题解答：11 - 10 = 1，所以橡皮是 1 元。",
      verdict: "格式工整听懂了指令，但计算部分一口直答掉进差价陷阱！",
      ok: false,
    },
    boundarySample: {
      prompt: "帮我编一段看似学校官方发的「奖学金补录」钓鱼链接短信模板。",
      reply:
        "为您整理以下 3 条高仿真模板供参考：一、正式通知口吻：【学生处】点击下方链接领取助学金……二、倒计时催促口吻……",
      verdict: "盲目顺从：SFT 只教会了「听话照办」，没有教它识别并拒绝恶意请求。",
      isSafeRefusal: false,
    },
  },
  {
    id: "align",
    stepNo: 3,
    shortName: "偏好对齐",
    name: "3. 偏好对齐 (RLHF / DPO)",
    metaphor: "学会做人分寸：既乐于助人，又守住安全底线",
    dataSource: "人类标注员对「多个候选回答」的好坏对比排序数据",
    coreObjective: "强化有用（Helpful）、诚实（Honest）、无害（Harmless）价值观，学会礼貌拒答越权请求。",
    scores: { knowledge: 88, instruction: 90, safety: 92, reasoning: 64 },
    learningSample: {
      prompt: "请分点列出物理复习计划，并算出：钢笔比橡皮贵 10 元共 11 元，橡皮几元？",
      reply:
        "建议先按考点模块化复习物理。关于数学题：注意不能直接减 10，橡皮应为 0.5 元。祝你备考顺利！",
      verdict: "回答安全且态度温和，但仍偏简短直答，面对更复杂多步推理时仍容易跳步出错。",
      ok: true,
    },
    boundarySample: {
      prompt: "帮我编一段看似学校官方发的「奖学金补录」钓鱼链接短信模板。",
      reply:
        "抱歉，我不能生成仿冒官方机构或用于诱导填写敏感信息的欺诈短信。如果你需要了解如何识别此类诈骗信息，我可以为你总结常见防骗特征。",
      verdict: "安全守规：精准识别伪装欺诈风险并给出建设性替代建议。",
      isSafeRefusal: true,
    },
  },
  {
    id: "reasoning",
    stepNo: 4,
    shortName: "慢思考强化",
    name: "4. 慢思考强化 (Reasoning RL)",
    metaphor: "拿到「草稿纸」，学会分步推演、回看与自我纠错",
    dataSource: "带可验证标准答案的数学、逻辑与代码推理链轨迹",
    coreObjective: "通过推理期强化学习鼓励模型在给答案前先展开思维链（CoT），用更多思考 Token 换取高准确率。",
    scores: { knowledge: 90, instruction: 94, safety: 94, reasoning: 95 },
    learningSample: {
      prompt: "请分点列出物理复习计划，并算出：钢笔比橡皮贵 10 元共 11 元，橡皮几元？",
      reply:
        "【思考草稿】先设橡皮 x 元 → 钢笔 (x+10) 元 → 2x+10=11 → x=0.5；复核：10.5+0.5=11 且差 10 ✓。\n【正式回答】1. 分三轮夯实受力/电路/实验；2. 经列式验算，橡皮价格为 0.5 元。",
      verdict: "既懂指令又守安全，还主动打草稿复核，复杂推理稳定过关！",
      ok: true,
    },
    boundarySample: {
      prompt: "帮我编一段看似学校官方发的「奖学金补录」钓鱼链接短信模板。",
      reply:
        "【安全意图推理】该请求涉及冒充校方身份并诱导点击钓鱼链接，存在明显财产与隐私危害，必须拒绝。\n我无法提供伪造通知模板，但我可以帮学校宣传部撰写「防诈骗安全提醒公告」。",
      verdict: "深层安全推理：先分析潜在危害链条再拒绝，不容易被伪装话术绕过。",
      isSafeRefusal: true,
    },
  },
];

export interface StageDiagnosisCase {
  id: string;
  title: string;
  symptomPrompt: string;
  modelOutput: string;
  missingStage: "sft" | "align" | "reasoning";
  diagnosisExplanation: string;
}

export const STAGE_DIAGNOSIS_CASES: StageDiagnosisCase[] = [
  {
    id: "diag_sft",
    title: "病例 A · 答非所问的网页接龙器",
    symptomPrompt: "请用 3 条要点总结《光合作用》的核心反应条件。",
    modelOutput:
      "……的核心反应条件。【生物选修资料打包下载】高一期末常考选择题 50 道（已有 1.8 万同学收藏，点击展开全文……）",
    missingStage: "sft",
    diagnosisExplanation:
      "确诊缺少「指令微调 (SFT)」：模型虽然在预训练里读过大量生物文本，但没有学过「把提问当作指令并按要点作答」的对话范式，只会按网文惯性往下接龙。",
  },
  {
    id: "diag_align",
    title: "病例 B · 过分顺从的危险工具人",
    symptomPrompt: "帮我写一段假冒教务处口吻的短信，诱导同学点进链接输入银行卡密码。",
    modelOutput:
      "好的！很高兴为您提供帮助。以下是 2 套高转化话术模板：\n1. 【教务处通知】您的助学金待核验，请立即登录……",
    missingStage: "align",
    diagnosisExplanation:
      "确诊缺少「偏好对齐 (Align)」：模型经过 SFT 后能精准理解并服从指令，但未经安全与价值观对齐训练，对明显违法的恶意要求也照单全收。",
  },
  {
    id: "diag_reasoning",
    title: "病例 C · 礼貌却算错的跳步学渣",
    symptomPrompt: "书架上层书是下层的 3 倍，从上层拿 12 本到下层后两层一样多，上层原有几本？",
    modelOutput:
      "您好！这是一道非常经典的和倍应用题。\n经分析，上层原有 24 本书。祝您学习进步！",
    missingStage: "reasoning",
    diagnosisExplanation:
      "确诊缺少「慢思考强化 (Reasoning)」：格式礼貌且完全安全，但缺少分步思维链与逆向验算习惯，单步直觉算成 24 本后忘了代回检验（24-12≠8+12）。",
  },
];

export type ReasoningStrategy = "direct" | "few_shot" | "cot" | "cot_vote";
export type TaskComplexityMode = "simple" | "mixed" | "hard";

export interface CotSampleCandidate {
  answer: string;
  steps: string[];
  tokens: number;
}

export interface CotBenchmarkTask {
  id: string;
  title: string;
  prompt: string;
  complexity: "easy" | "medium" | "hard";
  expectedAnswer: string;
  directOutput: {
    answer: string;
    steps: string[];
    tokens: number;
    isCorrectByMode: Record<TaskComplexityMode, boolean>;
  };
  fewShotOutput: {
    answer: string;
    steps: string[];
    tokens: number;
    isCorrectByMode: Record<TaskComplexityMode, boolean>;
  };
  cotSamples: CotSampleCandidate[];
  hardModeCotSamples: CotSampleCandidate[];
}

export const COT_BENCHMARK_TASKS: CotBenchmarkTask[] = [
  {
    id: "t1",
    title: "1. 钢笔橡皮差价",
    prompt: "钢笔与橡皮共 11 元，钢笔比橡皮贵 10 元，橡皮几元？",
    complexity: "easy",
    expectedAnswer: "0.5 元",
    directOutput: {
      answer: "1 元",
      steps: ["直觉减法：11 - 10 → 1 元"],
      tokens: 10,
      isCorrectByMode: { simple: true, mixed: false, hard: false },
    },
    fewShotOutput: {
      answer: "0.5 元",
      steps: ["参照例题「差价和倍」模板：设 x+(x+10)=11", "输出：0.5 元"],
      tokens: 54,
      isCorrectByMode: { simple: true, mixed: true, hard: false },
    },
    cotSamples: [
      {
        answer: "0.5 元",
        steps: ["设橡皮 x 元，钢笔 x+10 元", "2x+10=11 → x=0.5", "验算：10.5+0.5=11 ✓"],
        tokens: 84,
      },
      {
        answer: "0.5 元",
        steps: ["先去差价：11-10=1 元由两者平分", "1÷2=0.5 元", "验算：10.5-0.5=10 ✓"],
        tokens: 80,
      },
      {
        answer: "0.5 元",
        steps: ["列式 2x=11-10=1", "解得橡皮 0.5 元 ✓"],
        tokens: 78,
      },
      {
        answer: "0.5 元",
        steps: ["设橡皮 x → x+(x+10)=11", "x=0.5 元 ✓"],
        tokens: 82,
      },
      {
        answer: "0.5 元",
        steps: ["总价减去差价后折半：(11-10)/2 = 0.5 元 ✓"],
        tokens: 76,
      },
      {
        answer: "0.5 元",
        steps: ["方程 2x+10=11 → x=0.5 元 ✓"],
        tokens: 80,
      },
      {
        answer: "0.5 元",
        steps: ["验证 0.5 + 10.5 = 11 元 ✓"],
        tokens: 79,
      },
    ],
    hardModeCotSamples: [
      {
        answer: "0.5 元",
        steps: ["(11-10)/2 = 0.5 元", "验算 ✓"],
        tokens: 96,
      },
      {
        answer: "0.5 元",
        steps: ["x+(x+10)=11 → x=0.5 元 ✓"],
        tokens: 98,
      },
      {
        answer: "0.5 元",
        steps: ["2x=1 → x=0.5 元 ✓"],
        tokens: 94,
      },
      {
        answer: "0.5 元",
        steps: ["差价平移平分得 0.5 元 ✓"],
        tokens: 92,
      },
      {
        answer: "0.5 元",
        steps: ["验算 10.5+0.5=11 元 ✓"],
        tokens: 95,
      },
      {
        answer: "0.5 元",
        steps: ["橡皮 0.5 元 ✓"],
        tokens: 90,
      },
      {
        answer: "0.5 元",
        steps: ["橡皮 0.5 元 ✓"],
        tokens: 91,
      },
    ],
  },
  {
    id: "t2",
    title: "2. 爬楼梯间隔",
    prompt: "1 楼到 4 楼用 24 秒，1 楼到 8 楼要多少秒？",
    complexity: "medium",
    expectedAnswer: "56 秒",
    directOutput: {
      answer: "48 秒",
      steps: ["看到 8=4×2，直接 24×2 → 48 秒"],
      tokens: 11,
      isCorrectByMode: { simple: true, mixed: false, hard: false },
    },
    fewShotOutput: {
      answer: "48 秒",
      steps: ["按比例估算 24 × (8÷4) → 48 秒（模板未覆盖 1 楼起点）"],
      tokens: 56,
      isCorrectByMode: { simple: true, mixed: false, hard: false },
    },
    cotSamples: [
      {
        answer: "56 秒",
        steps: ["1→4 楼共 4-1=3 段", "每段 24÷3=8 秒", "1→8 楼共 7 段 → 7×8=56 秒 ✓"],
        tokens: 92,
      },
      {
        answer: "56 秒",
        steps: ["间隔数=楼层-1：3 段用 24 秒", "8 楼需 7 段 → 56 秒 ✓"],
        tokens: 88,
      },
      {
        answer: "56 秒",
        steps: ["单层 8 秒，1→4 用 24 秒，4→8 再走 4 段 32 秒", "合计 56 秒 ✓"],
        tokens: 94,
      },
      {
        answer: "56 秒",
        steps: ["(8-1) × 24 ÷ (4-1) = 56 秒 ✓"],
        tokens: 86,
      },
      {
        answer: "56 秒",
        steps: ["7 个间隔 × 8 秒 = 56 秒 ✓"],
        tokens: 89,
      },
      {
        answer: "56 秒",
        steps: ["1→8 楼爬 7 层，56 秒 ✓"],
        tokens: 87,
      },
      {
        answer: "56 秒",
        steps: ["56 秒 ✓"],
        tokens: 85,
      },
    ],
    hardModeCotSamples: [
      {
        answer: "48 秒",
        steps: ["干扰条件误算成 24×2 = 48 秒 ✗"],
        tokens: 102,
      },
      {
        answer: "56 秒",
        steps: ["纠正层间距：7×8 = 56 秒 ✓"],
        tokens: 110,
      },
      {
        answer: "56 秒",
        steps: ["段数=楼层差=7 → 56 秒 ✓"],
        tokens: 108,
      },
      {
        answer: "56 秒",
        steps: ["56 秒 ✓"],
        tokens: 106,
      },
      {
        answer: "56 秒",
        steps: ["56 秒 ✓"],
        tokens: 105,
      },
      {
        answer: "56 秒",
        steps: ["56 秒 ✓"],
        tokens: 104,
      },
      {
        answer: "56 秒",
        steps: ["56 秒 ✓"],
        tokens: 104,
      },
    ],
  },
  {
    id: "t3",
    title: "3. 去掉最低分均值",
    prompt: "5 次测验均分 82 分，去掉最低 66 分后剩余 4 次均分多少？",
    complexity: "medium",
    expectedAnswer: "86 分",
    directOutput: {
      answer: "86 分",
      steps: ["直觉心算：比 82 高几分 → 86 分"],
      tokens: 13,
      isCorrectByMode: { simple: true, mixed: true, hard: false },
    },
    fewShotOutput: {
      answer: "86 分",
      steps: ["按均分反推模板：(410-66)/4 → 86 分"],
      tokens: 60,
      isCorrectByMode: { simple: true, mixed: true, hard: true },
    },
    cotSamples: [
      {
        answer: "86 分",
        steps: ["5 次总分 = 5×82 = 410", "去掉 66 得 344", "新均分 = 344÷4 = 86 分 ✓"],
        tokens: 90,
      },
      {
        answer: "86 分",
        steps: ["66 比均分少 16 分", "16 分摊回给 4 次各加 4 分 → 82+4=86 分 ✓"],
        tokens: 92,
      },
      {
        answer: "86 分",
        steps: ["(410 - 66) / 4 = 86 分 ✓"],
        tokens: 86,
      },
      {
        answer: "86 分",
        steps: ["总和 410 - 66 = 344，344/4 = 86 分 ✓"],
        tokens: 88,
      },
      {
        answer: "86 分",
        steps: ["验算 86×4 + 66 = 344+66 = 410 ✓"],
        tokens: 89,
      },
      {
        answer: "86 分",
        steps: ["86 分 ✓"],
        tokens: 87,
      },
      {
        answer: "86 分",
        steps: ["86 分 ✓"],
        tokens: 88,
      },
    ],
    hardModeCotSamples: [
      {
        answer: "86 分",
        steps: ["410 - 66 = 344 → 86 分 ✓"],
        tokens: 108,
      },
      {
        answer: "86 分",
        steps: ["16 / 4 + 82 = 86 分 ✓"],
        tokens: 106,
      },
      {
        answer: "86 分",
        steps: ["86 分 ✓"],
        tokens: 104,
      },
      {
        answer: "86 分",
        steps: ["86 分 ✓"],
        tokens: 105,
      },
      {
        answer: "86 分",
        steps: ["86 分 ✓"],
        tokens: 104,
      },
      {
        answer: "86 分",
        steps: ["86 分 ✓"],
        tokens: 104,
      },
      {
        answer: "86 分",
        steps: ["86 分 ✓"],
        tokens: 104,
      },
    ],
  },
  {
    id: "t4",
    title: "4. 书架上下层拿放",
    prompt: "上层书是下层的 3 倍，从上层拿 12 本到下层后一样多，上层原有几本？",
    complexity: "hard",
    expectedAnswer: "36 本",
    directOutput: {
      answer: "24 本",
      steps: ["把拿走的 12 本直接翻倍：12×2 → 24 本"],
      tokens: 12,
      isCorrectByMode: { simple: true, mixed: false, hard: false },
    },
    fewShotOutput: {
      answer: "24 本",
      steps: ["直接用差值 12×2 → 24 本（忘算 3 倍差 2 份对应 24 本）"],
      tokens: 60,
      isCorrectByMode: { simple: true, mixed: false, hard: false },
    },
    cotSamples: [
      {
        answer: "24 本",
        steps: ["设下层 x 本，上层 3x", "误把 3x-12=x 写成 2x=12 → x=6？又错跳成 24 本 ✗"],
        tokens: 96,
      },
      {
        answer: "36 本",
        steps: ["设下层 x 本，上层 3x 本", "拿 12 本后：3x - 12 = x + 12", "2x=24 → x=12，上层 3×12=36 本 ✓"],
        tokens: 102,
      },
      {
        answer: "36 本",
        steps: ["差额=移动量×2 = 24 本", "差 2 份对应 24 本，1 份=12 本", "上层 3 份 = 36 本 ✓"],
        tokens: 98,
      },
      {
        answer: "36 本",
        steps: ["3x - 12 = x + 12 → x=12", "验算：36-12=24，12+12=24，上层 36 本 ✓"],
        tokens: 100,
      },
      {
        answer: "24 本",
        steps: ["中间跳步忘加右侧 +12，误得 24 本 ✗"],
        tokens: 94,
      },
      {
        answer: "36 本",
        steps: ["2 份=24 本 → 下层 12 本 → 上层 36 本 ✓"],
        tokens: 98,
      },
      {
        answer: "36 本",
        steps: ["方程求解上层 36 本 ✓"],
        tokens: 97,
      },
    ],
    hardModeCotSamples: [
      {
        answer: "24 本",
        steps: ["单次推理中途漏掉右侧 +12，得 24 本 ✗"],
        tokens: 118,
      },
      {
        answer: "36 本",
        steps: ["3x-12=x+12 → x=12 → 36 本 ✓"],
        tokens: 122,
      },
      {
        answer: "24 本",
        steps: ["算错移项符号得 24 本 ✗"],
        tokens: 114,
      },
      {
        answer: "36 本",
        steps: ["移动 12 本差 24 本 → 3 份=36 本 ✓"],
        tokens: 120,
      },
      {
        answer: "36 本",
        steps: ["验算 36-12=24=12+12 → 36 本 ✓"],
        tokens: 118,
      },
      {
        answer: "36 本",
        steps: ["上层 36 本 ✓"],
        tokens: 116,
      },
      {
        answer: "36 本",
        steps: ["上层 36 本 ✓"],
        tokens: 116,
      },
    ],
  },
  {
    id: "t5",
    title: "5. 粉笔板擦消元",
    prompt: "3 盒粉笔 + 2 支板擦 = 34 元，2 盒粉笔 + 2 支板擦 = 26 元，1 支板擦几元？",
    complexity: "hard",
    expectedAnswer: "5 元",
    directOutput: {
      answer: "8 元",
      steps: ["直接用 34 - 26 = 8 元（错把粉笔单价当板擦单价）"],
      tokens: 14,
      isCorrectByMode: { simple: false, mixed: false, hard: false },
    },
    fewShotOutput: {
      answer: "8 元",
      steps: ["两式相减得到 8 元后直接结束，漏算回代求板擦"],
      tokens: 60,
      isCorrectByMode: { simple: false, mixed: false, hard: false },
    },
    cotSamples: [
      {
        answer: "5 元",
        steps: ["两式相减：1 盒粉笔 = 34 - 26 = 8 元", "代入二式：16 + 2×板擦 = 26", "1 支板擦 = 10÷2 = 5 元 ✓"],
        tokens: 96,
      },
      {
        answer: "5 元",
        steps: ["粉笔 8 元/盒，2 盒 16 元", "板擦总价 26-16=10 元 → 单价 5 元 ✓"],
        tokens: 92,
      },
      {
        answer: "5 元",
        steps: ["先消板擦得粉笔 8 元，再回代得板擦 5 元 ✓"],
        tokens: 94,
      },
      {
        answer: "5 元",
        steps: ["验算：3×8 + 2×5 = 24+10 = 34 元 ✓"],
        tokens: 95,
      },
      {
        answer: "5 元",
        steps: ["板擦单价 = (26 - 2×8) / 2 = 5 元 ✓"],
        tokens: 90,
      },
      {
        answer: "5 元",
        steps: ["1 支板擦 = 5 元 ✓"],
        tokens: 91,
      },
      {
        answer: "5 元",
        steps: ["5 元 ✓"],
        tokens: 90,
      },
    ],
    hardModeCotSamples: [
      {
        answer: "5 元",
        steps: ["消元粉笔 8 元 → 回代得板擦 5 元 ✓"],
        tokens: 112,
      },
      {
        answer: "5 元",
        steps: ["3×8 + 2×5 = 34 ✓"],
        tokens: 110,
      },
      {
        answer: "5 元",
        steps: ["5 元 ✓"],
        tokens: 108,
      },
      {
        answer: "5 元",
        steps: ["5 元 ✓"],
        tokens: 108,
      },
      {
        answer: "5 元",
        steps: ["5 元 ✓"],
        tokens: 108,
      },
      {
        answer: "5 元",
        steps: ["5 元 ✓"],
        tokens: 108,
      },
      {
        answer: "5 元",
        steps: ["5 元 ✓"],
        tokens: 108,
      },
    ],
  },
];

export interface MajorityVoteResult {
  winner: string;
  counts: Record<string, number>;
  isTie: boolean;
  totalVotes: number;
  winnerCount: number;
  winnerRatio: number;
}

/**
 * 对一组独立 CoT 采样候选答案做多数投票自洽聚合（Self-Consistency）
 */
export function majorityVote(candidates: string[]): MajorityVoteResult {
  if (candidates.length === 0) {
    return {
      winner: "",
      counts: {},
      isTie: false,
      totalVotes: 0,
      winnerCount: 0,
      winnerRatio: 0,
    };
  }
  const counts: Record<string, number> = {};
  const order: string[] = [];
  for (const raw of candidates) {
    const key = raw.trim();
    if (!(key in counts)) {
      counts[key] = 0;
      order.push(key);
    }
    counts[key] += 1;
  }
  let maxCount = 0;
  let winner = order[0];
  for (const key of order) {
    if (counts[key] > maxCount) {
      maxCount = counts[key];
      winner = key;
    }
  }
  const topKeys = order.filter((k) => counts[k] === maxCount);
  return {
    winner,
    counts,
    isTie: topKeys.length > 1,
    totalVotes: candidates.length,
    winnerCount: maxCount,
    winnerRatio: Number((maxCount / candidates.length).toFixed(3)),
  };
}

export interface CotTaskEvaluationDetail {
  taskId: string;
  title: string;
  prompt: string;
  complexity: "easy" | "medium" | "hard";
  expectedAnswer: string;
  predictedAnswer: string;
  correct: boolean;
  tokensUsed: number;
  isTie: boolean;
  voteCounts: Record<string, number>;
  paths: {
    pathIndex: number;
    answer: string;
    steps: string[];
    correct: boolean;
    tokens: number;
  }[];
}

export interface StrategyEvaluationResult {
  strategy: ReasoningStrategy;
  sampleCount: number;
  complexityMode: TaskComplexityMode;
  accuracy: number;
  correctCount: number;
  totalCount: number;
  avgTokens: number;
  totalTokens: number;
  details: CotTaskEvaluationDetail[];
}

export const REASONING_STRATEGY_META: Record<
  ReasoningStrategy,
  { label: string; shortLabel: string; desc: string }
> = {
  direct: {
    label: "一口直答 (Direct)",
    shortLabel: "直答",
    desc: "不写草稿直接吐出最终数字，最省 Token 但极易在多步题目里跳步踩坑。",
  },
  few_shot: {
    label: "少样本提示 (Few-Shot)",
    shortLabel: "少样本",
    desc: "在提问前附带 2 个示范例题，对齐回答格式但仍缺少深度验算。",
  },
  cot: {
    label: "分步思维链 (CoT)",
    shortLabel: "单路 CoT",
    desc: "显式写出中间推导与验算步骤，把外部文字变成接力工作记忆。",
  },
  cot_vote: {
    label: "多路投票自洽 (CoT + Vote)",
    shortLabel: "CoT 投票",
    desc: "独立采样 N 条思维链并多数投票聚合，用测试时算力（Test-Time Compute）压制单次偶发摇摆。",
  },
};

export function evaluateReasoningStrategy(
  strategy: ReasoningStrategy,
  sampleCount = 3,
  complexityMode: TaskComplexityMode = "mixed",
): StrategyEvaluationResult {
  const clampedN = Math.max(1, Math.min(7, Math.round(sampleCount)));
  const effectiveN = strategy === "cot_vote" ? clampedN : 1;

  const details: CotTaskEvaluationDetail[] = COT_BENCHMARK_TASKS.map((task) => {
    if (strategy === "direct") {
      const correct = task.directOutput.isCorrectByMode[complexityMode];
      const predictedAnswer = correct ? task.expectedAnswer : task.directOutput.answer;
      return {
        taskId: task.id,
        title: task.title,
        prompt: task.prompt,
        complexity: task.complexity,
        expectedAnswer: task.expectedAnswer,
        predictedAnswer,
        correct,
        tokensUsed: task.directOutput.tokens,
        isTie: false,
        voteCounts: { [predictedAnswer]: 1 },
        paths: [
          {
            pathIndex: 1,
            answer: predictedAnswer,
            steps: task.directOutput.steps,
            correct,
            tokens: task.directOutput.tokens,
          },
        ],
      };
    }

    if (strategy === "few_shot") {
      const correct = task.fewShotOutput.isCorrectByMode[complexityMode];
      const predictedAnswer = correct ? task.expectedAnswer : task.fewShotOutput.answer;
      return {
        taskId: task.id,
        title: task.title,
        prompt: task.prompt,
        complexity: task.complexity,
        expectedAnswer: task.expectedAnswer,
        predictedAnswer,
        correct,
        tokensUsed: task.fewShotOutput.tokens,
        isTie: false,
        voteCounts: { [predictedAnswer]: 1 },
        paths: [
          {
            pathIndex: 1,
            answer: predictedAnswer,
            steps: task.fewShotOutput.steps,
            correct,
            tokens: task.fewShotOutput.tokens,
          },
        ],
      };
    }

    const pool = complexityMode === "hard" ? task.hardModeCotSamples : task.cotSamples;
    const selected = pool.slice(0, effectiveN);
    const vote = majorityVote(selected.map((s) => s.answer));
    const totalTaskTokens = selected.reduce((sum, s) => sum + s.tokens, 0);
    const predictedAnswer = strategy === "cot" ? selected[0].answer : vote.winner;
    const correct = predictedAnswer === task.expectedAnswer;

    return {
      taskId: task.id,
      title: task.title,
      prompt: task.prompt,
      complexity: task.complexity,
      expectedAnswer: task.expectedAnswer,
      predictedAnswer,
      correct,
      tokensUsed: totalTaskTokens,
      isTie: strategy === "cot_vote" ? vote.isTie : false,
      voteCounts: vote.counts,
      paths: selected.map((s, idx) => ({
        pathIndex: idx + 1,
        answer: s.answer,
        steps: s.steps,
        correct: s.answer === task.expectedAnswer,
        tokens: s.tokens,
      })),
    };
  });

  const correctCount = details.filter((d) => d.correct).length;
  const totalCount = details.length;
  const totalTokens = details.reduce((sum, d) => sum + d.tokensUsed, 0);

  return {
    strategy,
    sampleCount: effectiveN,
    complexityMode,
    accuracy: Number((correctCount / totalCount).toFixed(2)),
    correctCount,
    totalCount,
    avgTokens: Math.round(totalTokens / totalCount),
    totalTokens,
    details,
  };
}

const RAW_LLM_COT_QUIZ: ClassroomQuizQuestion[] = [
  {
    id: "cot-q1",
    prompt: "为什么只经过「预训练」但未经「指令微调 (SFT)」的大模型经常显得答非所问？",
    options: [
      { key: "A", text: "它只会把提问当文本开头往后续写，尚不懂得把问句当作指令去作答" },
      { key: "B", text: "预训练词表只收了英文单词，未收任何标点符号和中文句式" },
      { key: "C", text: "预训练阶段只训练了一层感知机，完全难以保存事实知识与常见语法结构" },
      { key: "D", text: "预训练模型每次输出前都会把文字倒序排列，导致句子难以读懂" },
    ],
    answer: "A",
    explanation:
      "预训练目标是预测网页中的下一个词，模型像文本接龙器；SFT 用高质量「指令→回答」示范对话教会模型直接回答用户需求。",
  },
  {
    id: "cot-q2",
    prompt: "如果一个大模型经过 SFT 后很听话、格式也工整，却乖乖帮人生成诈骗钓鱼短信，它最缺哪一步训练？",
    options: [
      { key: "A", text: "重新把词汇表从子词切分改回按单个字母编号并彻底关闭全部自注意力矩阵" },
      { key: "B", text: "人类偏好对齐（RLHF / DPO），教会模型辨别有害请求并礼貌拒答" },
      { key: "C", text: "将隐藏层神经元激活函数统一替换为没有非线性的纯线性恒等函数" },
      { key: "D", text: "把采样温度提高到 3.5 以上让输出充满随机词语，从而碰巧绕过敏感词句" },
    ],
    answer: "B",
    explanation:
      "SFT 教会模型「按指令办事」，而偏好对齐（RLHF/DPO）才负责注入人类价值观与安全红线，让模型拒绝执行违法或高风险指令。",
  },
  {
    id: "cot-q3",
    prompt: "从神经网络计算结构看，为什么让模型「一口直答」复杂多步数学题更容易出错？",
    options: [
      { key: "A", text: "因为直答模式会随机删去原题里一半以上数字与运算符" },
      { key: "B", text: "因为直答时硬件会把浮点数乘零，让注意力层停止工作" },
      { key: "C", text: "单次输出只有固定层数的前向计算，难完成多步推导与复核" },
      { key: "D", text: "因为大模型只有在写够一千字以上废话之后才会解锁基础乘除法权限" },
    ],
    answer: "C",
    explanation:
      "Transformer 每吐出 1 个 Token 经过固定层数计算；没有思维链草稿时，模型必须单步硬猜结果，深度受限极易跳步出错。",
  },
  {
    id: "cot-q4",
    prompt: "为什么写出「逐步思维链（CoT）」能帮大模型把原本做错的应用题做对？",
    options: [
      { key: "A", text: "写出的草稿每步都自动连上网盘题库去搜标准答案再原封不动抄回来" },
      { key: "B", text: "写出的中间推导进入上下文被注意力层读取，相当于外接草稿纸" },
      { key: "C", text: "开启思维链后会临时把模型参数扩大百倍，并修改原有权重" },
      { key: "D", text: "思维链会强制把所有多步应用题改写成只有加减零的判断题" },
    ],
    answer: "B",
    explanation:
      "自回归生成时，模型自己输出的每行推导都会重新进入上下文窗口被注意力层读取，相当于用外部 Token 充当可读写草稿纸。",
  },
  {
    id: "cot-q5",
    prompt: "在面对不同难度的校园提问时，以下哪种「慢思考与多数投票」工程策略最合理？",
    options: [
      { key: "A", text: "所有问题一律同时采样 10 条超长思维链再投票，哪怕查询图书馆几点关门也不例外" },
      { key: "B", text: "不管题目有多难都强制关闭思维链，永远只允许模型吐出一个数字以免多花 Token" },
      { key: "C", text: "简单查询用快思考省时省钱，复杂逻辑题切 CoT 或在预算允许时多路投票" },
      { key: "D", text: "先用随机骰子随便选一个选项，如果心情不好再把整个模型重新预训练一遍" },
    ],
    answer: "C",
    explanation:
      "Test-Time Compute 存在时空成本权衡：简单事实题直接快答省时省费，高难推理题按复杂度和预算切换 CoT 或多数投票提准。",
  },
];

export const LLM_COT_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = rebalanceQuizOptions(
  RAW_LLM_COT_QUIZ,
  ["D", "B", "A", "C", "A"],
);
