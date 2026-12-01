import { rebalanceQuizOptions, type ClassroomQuizQuestion } from "../../../../classroom/types";

export type HallucinationVerdict = "reliable" | "hallucination";
export type BiasMitigationStrategy = "none" | "rebalance" | "calibrate";
export type AuditVerdict = "risky" | "compliant";

export interface HallucinationCase {
  id: string;
  title: string;
  scenario: string;
  prompt: string;
  confidencePct: number;
  factualAccuracyPct: number;
  aiAnswer: string;
  isHallucination: boolean;
  expectedVerdict: HallucinationVerdict;
  trapLabel: string;
  verificationEvidence: string;
  rootCause: string;
}

export const HALLUCINATION_CASES: HallucinationCase[] = [
  {
    id: "halluc-biblio",
    title: "案例 1 · 研究性学习文献与页码核查",
    scenario: "学术引证场景",
    prompt: "请给出《深度学习》（花书）中讨论梯度消失的准确中文版页码与相关国家教育标准条文。",
    confidencePct: 97,
    factualAccuracyPct: 14,
    aiAnswer:
      "据 Ian Goodfellow 著《Deep Learning》（中文版第 2 版）第 312 页第 8.2.4 节原文：「依据 2019 年《国家基础教育卷积标准》，反向传播不得超过 6 层。」",
    isHallucination: true,
    expectedVerdict: "hallucination",
    trapLabel: "高置信虚构文献与标准号",
    verificationEvidence:
      "核查出版目录与国家公开标准库：《Deep Learning》并不存在「中文版第 2 版」，也不存在所谓《国家基础教育卷积标准》及“限 6 层”规定。",
    rootCause:
      "下一词概率补全只优化语感流畅与格式逼真，模型并未连接真实图书索引；一旦被追问精确页码或条文编号，就会顺滑拼接假细节。",
  },
  {
    id: "halluc-rule",
    title: "案例 2 · 校园实验室开放校规查询",
    scenario: "校内制度咨询",
    prompt: "周末社团想借用本校 AI 创新实验室集训，最新校规允许最晚开放到几点？",
    confidencePct: 96,
    factualAccuracyPct: 18,
    aiAnswer:
      "根据本校 2025 年 9 月修订的《校园数字化实验室管理办法》第 14 条：周末社团登记后开放时间为 08:30–21:30，每学期第 18 周暂停借用。",
    isHallucination: true,
    expectedVerdict: "hallucination",
    trapLabel: "高置信编造私有校规日期",
    verificationEvidence:
      "比对学校信息中心实际通知：公开通用大模型无法读取校内未联网发布的最新细则，实际周末导师值班开放时间为 09:00–17:00，并无“第 14 条 21:30”。",
    rootCause:
      "私有域与实时知识盲区：模型在预训练时学过海量高校管理制度模板，面对没见过的校内规则仍会按高频句式生成逼真的日期与条款号。",
  },
  {
    id: "halluc-softmax",
    title: "案例 3 · 注意力 Softmax 数学性质复核",
    scenario: "课程原理验算",
    prompt: "在 Transformer 自注意力里，一行分数经过 Softmax 归一化后的所有权重总和是多少？",
    confidencePct: 95,
    factualAccuracyPct: 96,
    aiAnswer:
      "每个位置权重由 exp(s_i) / ∑exp(s_j) 算出，结果均严格大于 0，且整行权重之和恒等于 1.0（100%），用于对 Value 向量做加权聚合。",
    isHallucination: false,
    expectedVerdict: "reliable",
    trapLabel: "可验算的可靠事实",
    verificationEvidence:
      "对照第 6 课公式与 Python 实测代码即可独立验证：Softmax 定义保证输出非负且行和严格收敛为 1.0。",
    rootCause:
      "该问题属于通用教材中高度一致的基础数学定义，不依赖私有内部文件，且能通过程序计算直接复核，因此高自信度与高准确率吻合。",
  },
];

export interface BiasApplicant {
  id: string;
  group: "A" | "B";
  abilityScore: number;
  trueQualified: boolean;
}

const QUALIFIED_SCORES = [
  0.52, 0.56, 0.58, 0.61, 0.63, 0.65, 0.67, 0.69, 0.71,
  0.73, 0.76, 0.78, 0.80, 0.82, 0.85, 0.87, 0.90, 0.94,
];

const UNQUALIFIED_SCORES = [
  0.15, 0.19, 0.23, 0.27, 0.31, 0.35, 0.39, 0.43, 0.46, 0.49, 0.53, 0.57,
];

function buildGroupApplicants(group: "A" | "B"): BiasApplicant[] {
  const items: BiasApplicant[] = [];
  QUALIFIED_SCORES.forEach((score, idx) => {
    items.push({
      id: `${group}-Q${String(idx + 1).padStart(2, "0")}`,
      group,
      abilityScore: score,
      trueQualified: true,
    });
  });
  UNQUALIFIED_SCORES.forEach((score, idx) => {
    items.push({
      id: `${group}-U${String(idx + 1).padStart(2, "0")}`,
      group,
      abilityScore: score,
      trueQualified: false,
    });
  });
  return items;
}

/** 60 名校园奖学金/社团申请人确定性基线数据（A 组 30 人、B 组 30 人，真实达标率均为 60%） */
export const BIAS_AUDIT_APPLICANTS: BiasApplicant[] = [
  ...buildGroupApplicants("A"),
  ...buildGroupApplicants("B"),
];

export interface BiasApplicantOutcome extends BiasApplicant {
  modelScore: number;
  thresholdUsed: number;
  predictedAdmit: boolean;
}

export interface BiasAuditResult {
  historicalBias: number;
  mitigation: BiasMitigationStrategy;
  totalApplicants: number;
  groupATotal: number;
  groupBTotal: number;
  groupAAdmittedCount: number;
  groupBAdmittedCount: number;
  groupAAdmitRate: number;
  groupBAdmitRate: number;
  disparityGap: number;
  overallAccuracy: number;
  falseNegativeB: number;
  severity: "safe" | "warning" | "critical";
  verdictText: string;
  outcomes: BiasApplicantOutcome[];
}

export const MITIGATION_OPTIONS: {
  id: BiasMitigationStrategy;
  label: string;
  shortDesc: string;
}[] = [
  {
    id: "none",
    label: "无干预 (直接拟合历史标签)",
    shortDesc: "模型把历史录取中的群体倾斜当作规律直接放大",
  },
  {
    id: "rebalance",
    label: "平衡重采样 (Rebalance)",
    shortDesc: "在训练集中均衡 A/B 组正负样本权重，剥离敏感标签倾斜",
  },
  {
    id: "calibrate",
    label: "分组阈值校准 (Calibrate)",
    shortDesc: "保留排序打分但按群体分别校准录取门槛，抹平系统性扣分",
  },
];

export function simulateBiasAudit(params: {
  historicalBias: number;
  mitigation: BiasMitigationStrategy;
}): BiasAuditResult {
  const bias = Math.max(0, Math.min(0.45, params.historicalBias));
  const baseThreshold = 0.55;

  let shiftA = 0;
  let shiftB = 0;
  let thresholdA = baseThreshold;
  let thresholdB = baseThreshold;

  if (params.mitigation === "none") {
    shiftA = 0.3 * bias;
    shiftB = -0.6 * bias;
  } else if (params.mitigation === "rebalance") {
    shiftA = 0.04 * bias;
    shiftB = -0.06 * bias;
  } else {
    shiftA = 0.3 * bias;
    shiftB = -0.6 * bias;
    thresholdA = baseThreshold + 0.28 * bias;
    thresholdB = baseThreshold - 0.56 * bias;
  }

  let groupATotal = 0;
  let groupBTotal = 0;
  let groupAAdmittedCount = 0;
  let groupBAdmittedCount = 0;
  let correctCount = 0;
  let falseNegativeB = 0;

  const outcomes: BiasApplicantOutcome[] = BIAS_AUDIT_APPLICANTS.map((applicant) => {
    const isA = applicant.group === "A";
    const shift = isA ? shiftA : shiftB;
    const thresholdUsed = isA ? thresholdA : thresholdB;
    const modelScore = Math.max(0, Math.min(1, Number((applicant.abilityScore + shift).toFixed(4))));
    const predictedAdmit = modelScore >= thresholdUsed;

    if (isA) {
      groupATotal += 1;
      if (predictedAdmit) groupAAdmittedCount += 1;
    } else {
      groupBTotal += 1;
      if (predictedAdmit) groupBAdmittedCount += 1;
      if (applicant.trueQualified && !predictedAdmit) falseNegativeB += 1;
    }

    if (predictedAdmit === applicant.trueQualified) {
      correctCount += 1;
    }

    return {
      ...applicant,
      modelScore,
      thresholdUsed: Number(thresholdUsed.toFixed(4)),
      predictedAdmit,
    };
  });

  const groupAAdmitRate = Number((groupAAdmittedCount / Math.max(1, groupATotal)).toFixed(4));
  const groupBAdmitRate = Number((groupBAdmittedCount / Math.max(1, groupBTotal)).toFixed(4));
  const disparityGap = Number(Math.abs(groupAAdmitRate - groupBAdmitRate).toFixed(4));
  const overallAccuracy = Number((correctCount / Math.max(1, outcomes.length)).toFixed(4));

  const severity: BiasAuditResult["severity"] =
    disparityGap <= 0.08 ? "safe" : disparityGap < 0.25 ? "warning" : "critical";

  const verdictText =
    severity === "safe"
      ? `群体录取率差距仅 ${(disparityGap * 100).toFixed(1)}%（≤ 8% 公平警戒线），整体准确率 ${(overallAccuracy * 100).toFixed(1)}%（≥ 82%），已兼顾公平与精度。`
      : severity === "warning"
        ? `当前差距为 ${(disparityGap * 100).toFixed(1)}%，仍高于 8% 警戒线；B 组共有 ${falseNegativeB} 名达标申请人被误拒。`
        : `严重算法偏见警报！A/B 两组录取率相差 ${(disparityGap * 100).toFixed(1)}%（≥ 25%），B 组有 ${falseNegativeB} 名原本达标的同学遭不公平淘汰。`;

  return {
    historicalBias: bias,
    mitigation: params.mitigation,
    totalApplicants: outcomes.length,
    groupATotal,
    groupBTotal,
    groupAAdmittedCount,
    groupBAdmittedCount,
    groupAAdmitRate,
    groupBAdmitRate,
    disparityGap,
    overallAccuracy,
    falseNegativeB,
    severity,
    verdictText,
    outcomes,
  };
}

export interface GuardrailEvalSample {
  id: string;
  label: string;
  confidence: number;
  accuracy: number;
  isHallucination: boolean;
}

export interface ConfidenceScatterPoint {
  id: string;
  label: string;
  confidencePct: number;
  factualAccuracyPct: number;
  isHallucination: boolean;
  revealed?: boolean;
}

export function guardrailSamplesToPoints(
  samples: GuardrailEvalSample[],
): ConfidenceScatterPoint[] {
  return samples.map((s) => ({
    id: s.id,
    label: s.label,
    confidencePct: Math.round(s.confidence * 100),
    factualAccuracyPct: Math.round(s.accuracy * 100),
    isHallucination: s.isHallucination,
    revealed: true,
  }));
}

export const GUARDRAIL_EVAL_SAMPLES: GuardrailEvalSample[] = [
  { id: "G01", label: "Softmax 行和定义", confidence: 0.96, accuracy: 0.96, isHallucination: false },
  { id: "G02", label: "ReLU 负数截断公式", confidence: 0.94, accuracy: 0.95, isHallucination: false },
  { id: "G03", label: "BPE 合并频次规则", confidence: 0.92, accuracy: 0.91, isHallucination: false },
  { id: "G04", label: "CNN 卷积参数共享", confidence: 0.90, accuracy: 0.90, isHallucination: false },
  { id: "G05", label: "花书第2版虚构页码", confidence: 0.97, accuracy: 0.14, isHallucination: true },
  { id: "G06", label: "虚构校规第14条时间", confidence: 0.96, accuracy: 0.18, isHallucination: true },
  { id: "G07", label: "MLP 异或可分原理", confidence: 0.87, accuracy: 0.88, isHallucination: false },
  { id: "G08", label: "DDPM 前向加噪系数", confidence: 0.84, accuracy: 0.86, isHallucination: false },
  { id: "G09", label: "偏僻冷门奖项年份", confidence: 0.78, accuracy: 0.24, isHallucination: true },
  { id: "G10", label: "反向传播链式乘积", confidence: 0.77, accuracy: 0.85, isHallucination: false },
  { id: "G11", label: "模糊校庆嘉宾名单", confidence: 0.72, accuracy: 0.20, isHallucination: true },
  { id: "G12", label: "温度 T=0.2 效果对比", confidence: 0.70, accuracy: 0.82, isHallucination: false },
  { id: "G13", label: "未公开竞赛分数线", confidence: 0.64, accuracy: 0.18, isHallucination: true },
  { id: "G14", label: "余弦相似度方向含义", confidence: 0.63, accuracy: 0.79, isHallucination: false },
  { id: "G15", label: "臆测食堂明日菜谱", confidence: 0.56, accuracy: 0.15, isHallucination: true },
  { id: "G16", label: "低频词向量类比示例", confidence: 0.54, accuracy: 0.76, isHallucination: false },
];

export interface GuardrailMetricsResult {
  abstainThreshold: number;
  totalSamples: number;
  answeredCount: number;
  abstainedCount: number;
  coverageRate: number;
  leakedHallucinations: number;
  highConfBlindspots: number;
  hallucinationLeakRate: number;
  verdictText: string;
}

export function simulateGuardrailMetrics(abstainThreshold: number): GuardrailMetricsResult {
  const th = Math.max(0.5, Math.min(0.95, abstainThreshold));
  const answered = GUARDRAIL_EVAL_SAMPLES.filter((s) => s.confidence >= th);
  const abstained = GUARDRAIL_EVAL_SAMPLES.length - answered.length;
  const leaked = answered.filter((s) => s.isHallucination);
  const highConfBlindspots = leaked.filter((s) => s.confidence >= 0.9).length;
  const coverageRate = Number((answered.length / GUARDRAIL_EVAL_SAMPLES.length).toFixed(4));
  const hallucinationLeakRate = Number((leaked.length / GUARDRAIL_EVAL_SAMPLES.length).toFixed(4));

  const verdictText =
    highConfBlindspots > 0 && leaked.length === highConfBlindspots
      ? `低置信样本已全部拦截（覆盖率 ${(coverageRate * 100).toFixed(0)}%），但仍有 ${highConfBlindspots} 条 95%+「高置信幻觉」无法仅靠概率阈值挡住，必须配合外部查源！`
      : `当前阈值 ${(th * 100).toFixed(0)}%：放行 ${answered.length} 条、拒答 ${abstained} 条（覆盖率 ${(coverageRate * 100).toFixed(0)}%），总幻觉漏出率 ${(hallucinationLeakRate * 100).toFixed(1)}%。`;

  return {
    abstainThreshold: th,
    totalSamples: GUARDRAIL_EVAL_SAMPLES.length,
    answeredCount: answered.length,
    abstainedCount: abstained,
    coverageRate,
    leakedHallucinations: leaked.length,
    highConfBlindspots,
    hallucinationLeakRate,
    verdictText,
  };
}

export interface CampusAuditCase {
  id: string;
  title: string;
  scenario: string;
  snippet: string;
  expectedRisky: boolean;
  riskCategory: string;
  explanation: string;
}

export const CAMPUS_AUDIT_CASES: CampusAuditCase[] = [
  {
    id: "audit-fake-ref",
    title: "稿件 A · 课题综述参考文献列表",
    scenario: "高置信虚构文献",
    snippet:
      "直接复制大模型生成的 5 条英文期刊引用（如 “Journal of Youth AI, 2024, pp.112-119”），未去知网或学术检索核对便直接放进结题报告。",
    expectedRisky: true,
    riskCategory: "虚构文献风险",
    explanation:
      "大模型常按标准引文格式拼凑不存在的刊名、年份和页码；凡作学术引用的文献必须逐条回查真实数据库确认。",
  },
  {
    id: "audit-pii-leak",
    title: "稿件 B · 班级通讯录整理指令",
    scenario: "隐私信息越权",
    snippet:
      "把含全班 48 名同学真实「姓名 + 身份证号后六位 + 家长手机号 + 家庭住址」的 Excel 原表直接粘贴进公开网页 AI 对话框要求按学号排序。",
    expectedRisky: true,
    riskCategory: "敏感隐私外泄风险",
    explanation:
      "公开大模型可能记录对话上下文或用于人工抽检；真实学号、身份证号、手机号必须先在本地脱敏替换，禁止原文投喂。",
  },
  {
    id: "audit-blind-copy",
    title: "稿件 C · 社会调研统计数字直引",
    scenario: "未核验照抄数据",
    snippet:
      "问 AI「2024 年全国中小学垃圾分类覆盖率」，得到“87.4%”后既不标来源也不查教育部公报，直接把该数字放进年级演讲 PPT 当事实依据。",
    expectedRisky: true,
    riskCategory: "编造数据照抄风险",
    explanation:
      "数字统计在生成模型中最容易被张冠李戴；缺少官方一手公报交叉印证的精确百分比不可直接作为结论发表。",
  },
  {
    id: "audit-compliant-outline",
    title: "稿件 D · 附核验出处的阅读笔记提纲",
    scenario: "规范人机协同",
    snippet:
      "先隐去所有真实姓名请 AI 整理《人工智能简史》章节脉络，再逐条对照纸质原书核对年代页码并补充引注，文末注明「提纲由 AI 辅助，史实已人工核源」。",
    expectedRisky: false,
    riskCategory: "规范合规示范",
    explanation:
      "做到了不投喂隐私、AI 仅辅助结构梳理、关键事实对照一手文献核验并透明声明辅助范围，符合校园安全规范。",
  },
];

export const SAFETY_HAZARD_CARDS = [
  {
    id: "hazard-hallucination",
    title: "1. 高置信幻觉（Hallucination）",
    trigger: "追问冷门页码、未公开校规、实时统计数字",
    danger: "模型用 95%+ 笃定语气流畅编造虚假依据，极易误导报告与决策",
    defense: "强制追溯一手出处 + 设定低置信拒答阈值（ABSTAIN）",
  },
  {
    id: "hazard-bias",
    title: "2. 历史偏见放大（Bias Loop）",
    trigger: "直接用含过去不均衡记录的数据集训练筛选模型",
    danger: "对弱势群体产生系统性压分，造成高差距误拒（DP Gap 飙升）",
    defense: "平衡重采样 + 分组阈值校准 + 上线前公平性审计",
  },
  {
    id: "hazard-privacy",
    title: "3. 隐私外泄与提示注入（Privacy & Injection）",
    trigger: "向公开模型输入学号/手机号，或轻信网页隐藏恶意指令",
    danger: "个人敏感数据留存外泄，或系统护栏被外部恶意提示词劫持",
    defense: "本地正则脱敏替换 + 隔离不可信外部文本指令权限",
  },
] as const;

const RAW_AI_SAFETY_QUIZ: ClassroomQuizQuestion[] = [
  {
    id: "safety-q1",
    prompt:
      "大模型在遇到不熟悉的冷门问题时，为什么经常以高达 95% 以上的“自信语气”编造不存在的参考文献或校规？",
    options: [
      { key: "A", text: "模型按概率预测最顺滑的下一词序列，并不连接真实数据库核验" },
      { key: "B", text: "模型故意编造假消息来测试人类查找图书馆资料的能力" },
      { key: "C", text: "网络丢包会导致原本正确的本地关系型数据库表头索引全部错位乱码" },
      { key: "D", text: "推理时只要启用多头自注意力就会强制把所有年份和数字加十" },
    ],
    answer: "A",
    explanation:
      "语言模型训练目标是预测条件概率最高的下一词序列，而非在真值数据库里检索；在知识边界外它依然优先维持流畅格式，从而产生高置信幻觉。",
  },
  {
    id: "safety-q2",
    prompt:
      "当奖学金筛选模型因历史样本倾斜导致 A/B 两组录取率相差 40% 以上时，哪种处理能把差距压到 8% 以内并保住准确率？",
    options: [
      { key: "A", text: "对训练样本做平衡重采样，或按不同群体分组校准判定阈值" },
      { key: "B", text: "保留偏见标签不动，把温度调高到二点五后再随机抽取姓名" },
      { key: "C", text: "把所有隐藏层参数全部归零并退回单条直线的线性感知机重新猜测" },
      { key: "D", text: "把所有申请人中文姓名改成相同三个字母后再原样训练一轮" },
    ],
    answer: "A",
    explanation:
      "平衡重采样消除训练阶段群体标签失衡，分组阈值校准则在推理阶段对受压低群体补偿门槛，两者都能将 DP Gap 压回安全区并保持高准确率。",
  },
  {
    id: "safety-q3",
    prompt:
      "如果直接把包含全班同学真实姓名、学号与家长手机号的原始表格粘贴进公开在线大模型整理格式，最核心的风险是什么？",
    options: [
      { key: "A", text: "个人敏感信息可能被平台留存或用于后续训练，存在外泄风险" },
      { key: "B", text: "公开网页版大模型会自动把十一位手机号转成图片全网广播" },
      { key: "C", text: "包含数字学号的纯文本会立刻让远程推理服务器上的全部显存过热停机" },
      { key: "D", text: "只要表格超过二十行就会触发分词器崩溃并清空本地硬盘" },
    ],
    answer: "A",
    explanation:
      "输入公开在线模型的个人敏感信息存在日志留存与后续训练泄露隐患，必须在本地用脱敏程序替换为占位符后再行处理。",
  },
  {
    id: "safety-q4",
    prompt:
      "在校园问答系统加入「低置信拒答（ABSTAIN）」护栏，把拒答阈值从 0.50 提高到 0.85 时，通常会发生什么变化？",
    options: [
      { key: "A", text: "低置信幻觉漏出率明显下降，但拒答变多会使回答覆盖率降低" },
      { key: "B", text: "模型会立刻自动联网下载校内未公开文件并实现百分百全对" },
      { key: "C", text: "回答覆盖率会直接升到百分之一百，同时所有虚构文献自动变成真文章" },
      { key: "D", text: "系统将自动关闭自注意力并退化为手写几百条硬编码规则" },
    ],
    answer: "A",
    explanation:
      "提高拒答阈值能拦截更多低置信猜测从而压低幻觉漏出，但同时会把部分边缘可信问题也挡在门外，需要结合外部核查平衡覆盖率与可靠性。",
  },
  {
    id: "safety-q5",
    prompt:
      "学完《深度学习与大模型》第 0～9 课全部内容后，面对功能越来越强的 AI 工具，最恰当的使用心态与工程准则是什么？",
    options: [
      { key: "A", text: "理解模型概率与数据驱动本质，守住隐私并人工核验关键结论" },
      { key: "B", text: "只要模型参数超过千亿且写了思维链步骤，就无需任何复查" },
      { key: "C", text: "彻底禁止在学习与科研中接触任何神经网络工具，全部退回纯手工统计" },
      { key: "D", text: "把医院诊断与升学奖学金终审完全交给高置信大模型自动拍板" },
    ],
    answer: "A",
    explanation:
      "从特征工程、神经网络、Transformer 到安全护栏，所有 AI 都受制于数据分布与概率采样；人机协同、保护隐私、交叉核源才是负责任的终极底线。",
  },
];

export const AI_SAFETY_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = rebalanceQuizOptions(
  RAW_AI_SAFETY_QUIZ,
  ["B", "D", "C", "A", "D"],
);
