import type { LearningBook, LearningBookChapter } from "@/features/it-technology/learning/types";
import { chapterMarkdown } from "./chapters";

type ChapterDifficulty = LearningBookChapter["difficulty"];

interface ChapterSeed {
  slug: string;
  title: string;
  summary: string;
  difficulty: ChapterDifficulty;
  minutes: number;
  focus: string;
  scenario: string;
  method: string;
  output: string;
  terms: [string, string][];
  group?: string;
  markdown?: string;
  references?: { title: string; source: string; note: string; url?: string }[];
}

const buildMarkdown = (chapter: ChapterSeed) => `# ${chapter.title}

## 学习定位
${chapter.summary}本章不是把概念当作孤立名词背诵，而是把它放回真实项目的工作流中理解：先明确问题边界，再判断数据是否足够，再选择可解释、可验证、可迭代的方法。学习 ${chapter.focus} 时，最容易犯的错误是只记住工具名称，却不知道何时使用、如何评估、怎样向他人说明结果。因此本章会把核心概念、判断标准、课堂实验和作品化产出串成一个闭环。

## 核心框架
在 ${chapter.scenario} 场景里，机器学习首先是一种从数据中归纳规律的工程方法。你需要区分目标变量、特征、样本、噪声、偏差和约束，知道哪些信息可以进入模型，哪些信息会造成泄漏。然后使用 ${chapter.method} 建立基线，把复杂方案与简单方案比较，而不是一开始就追求“最先进”。每一次建模都应记录数据来源、处理步骤、参数选择、指标变化和失败原因。这样的记录比单次高分更重要，因为它能帮助学习者把经验迁移到新的任务中。

## 实践节奏
1. 用一页纸写清楚业务问题、可用数据、预期输出和不可接受的风险。
2. 建立最小可运行管线，先让数据从读取、清洗、训练、评估到报告完整跑通。
3. 每次只改变一个因素，例如特征、模型、阈值或验证方式，并记录变化前后的证据。
4. 最后把 ${chapter.output} 整理成可展示作品，说明它解决了什么问题、还有哪些限制、下一步如何改进。

> 判断是否真正掌握本章，不看你能否复述定义，而看你能否用自己的数据复现一条完整证据链，并能解释为什么这个方案值得信任。
`;

const makeChapter = (seed: ChapterSeed): LearningBookChapter => ({
  slug: seed.slug,
  title: seed.title,
  summary: seed.summary,
  estimatedMinutes: seed.minutes,
  difficulty: seed.difficulty,
  goals: [
    `解释 ${seed.focus} 在机器学习项目中的位置`,
    "把概念转化为可执行的数据与建模步骤",
    "用指标和记录说明模型改进是否真实有效",
  ],
  group: seed.group,
  markdown: chapterMarkdown[seed.slug] ?? seed.markdown ?? buildMarkdown(seed),
  checklist: [
    "能写出本章主题的输入、处理、输出和风险",
    "能建立一个最小可运行实验并保存结果",
    "能说明至少一个常见误区及其规避方式",
  ],
  experiments: [
    {
      title: `${seed.title} 小型实证任务`,
      goal: `围绕 ${seed.scenario} 完成一次可复盘的学习实验`,
      steps: [
        "选择一个公开或课堂数据集，写下字段含义和目标问题",
        "完成数据读取、基础检查、处理和一个基线模型或分析流程",
        "记录关键指标、可视化结果、失败原因和下一步改进计划",
      ],
      output: seed.output,
      difficulty: seed.difficulty,
    },
  ],
  glossary: seed.terms.map(([term, definition]) => ({ term, definition })),
  references: seed.references ?? [
    {
      title: `${seed.title} 延伸阅读`,
      source: "可选参考",
      note: "作为课后拓展材料使用，不作为本章学习的必需入口；优先完成页面内的概念、实验和作品产出。",
    },
  ],
});

/**
 * 注意：各章 slug 保持历史键值以兼容已持久化的学习进度，
 * 标题、摘要、场景与术语严格与 chapters/*.md 正文一一对应。
 */
const chapters: ChapterSeed[] = [
  {
    slug: "overview",
    title: "第1章：机器学习是什么",
    summary: "建立机器学习的整体地图，理解核心定义、三大学习范式、八阶段项目工作流，以及传统编程与机器学习的本质区别。",
    difficulty: "beginner",
    minutes: 35,
    group: "认知篇",
    focus: "机器学习全流程",
    scenario: "校园果园筛选、成绩分析与学习行为观察",
    method: "问题定义、数据画像、基线建模和泛化评估",
    output: "一张机器学习项目路线图和一个项目选题说明",
    terms: [["样本", "一条可用于分析或训练的记录。"], ["特征", "描述样本的输入信息。"], ["标签", "模型希望预测或解释的目标。"]],
  },
  {
    slug: "math-foundations",
    title: "第2章：K近邻（KNN）",
    summary: "用“物以类聚”的直觉掌握 K 近邻分类原理，理解距离度量、K 值选择对过拟合与平滑边界的影响，以及特征归一化的必要性。",
    difficulty: "beginner",
    minutes: 40,
    group: "监督学习",
    focus: "K 近邻分类",
    scenario: "根据班级 6 维运动偏好问卷预测新同学的运动类型",
    method: "欧氏距离计算、K 值投票、Min-Max 归一化与留一法验证",
    output: "一份不同 K 值与量纲归一化前后的分类对比实验报告",
    terms: [["欧氏距离", "衡量两个多维特征向量之间直线远近的度量。"], ["超参数 K", "决定由最近多少位邻居参与投票的参数。"], ["归一化", "把不同量纲的特征缩放到同一数值区间，防止大数值主导距离。"]],
  },
  {
    slug: "python-data-stack",
    title: "第3章：朴素贝叶斯",
    summary: "通过贝叶斯定理理解条件概率如何逆推事件原因，掌握文本分类中的词频统计、独立性假设与拉普拉斯平滑防零概率技巧。",
    difficulty: "beginner",
    minutes: 35,
    group: "监督学习",
    focus: "朴素贝叶斯文本分类",
    scenario: "构建校园反诈短信防火墙，逐词拆解可疑程度",
    method: "先验概率、词条件概率、对数似然累加与拉普拉斯平滑",
    output: "一个能解释逐词嫌疑贡献的反诈短信分类器",
    terms: [["先验概率", "在看到具体特征前某类别本身出现的比例。"], ["条件概率", "在已知类别的前提下某个特征词出现的概率。"], ["拉普拉斯平滑", "给每个词计数加一个小常数 α，避免未见过生词导致连乘归零。"]],
  },
  {
    slug: "data-cleaning",
    title: "第4章：决策树",
    summary: "理解决策树如何像“20 个问题”一样层层提问切分数据，掌握信息熵、基尼不纯度与剪枝控制树深的核心思想。",
    difficulty: "intermediate",
    minutes: 40,
    group: "监督学习",
    focus: "决策树分类与剪枝",
    scenario: "根据色泽、敲声与甜度等特征挑选一颗好西瓜",
    method: "基尼系数/信息增益分裂、最大深度限制与树结构可视化",
    output: "一棵可人工读懂规则的分类决策树与深度对比记录",
    terms: [["基尼不纯度", "衡量节点中样本类别混杂程度的指标，越小越纯。"], ["信息增益", "一次提问划分后不确定性减少的幅度。"], ["剪枝", "限制树深或叶节点样本数以防止死记噪点过拟合。"]],
  },
  {
    slug: "supervised-learning",
    title: "第5章：随机森林",
    summary: "理解“三个臭皮匠顶个诸葛亮”的集成思想，掌握自助采样、特征随机与多棵决策树并行投票（Bagging）为何能显著降低方差。",
    difficulty: "intermediate",
    minutes: 45,
    group: "监督学习",
    focus: "随机森林与 Bagging 集成",
    scenario: "用多棵有差异的决策树联合判断表格分类任务并稳定边界",
    method: "Bootstrap 采样、特征子集随机、多数投票与特征重要性排序",
    output: "一份单棵决策树与随机森林的稳定性对比实验报告",
    terms: [["Bagging", "并行训练多个基模型后投票或平均以降低波动。"], ["Bootstrap 采样", "有放回随机抽样构造差异化训练集。"], ["特征重要性", "统计各特征在森林分裂中贡献的不纯度下降总和。"]],
  },
  {
    slug: "unsupervised-learning",
    title: "第6章：支持向量机（SVM）",
    summary: "理解如何在两类样本间画出“最宽安全隔离带”，掌握支持向量、惩罚系数 C 权衡以及核技巧升维破解线性不可分数据。",
    difficulty: "intermediate",
    minutes: 42,
    group: "监督学习",
    focus: "最大间隔分类与核技巧",
    scenario: "寻找最宽安全隔离带并用特征升维切开同心圆数据",
    method: "最大间隔超平面、软间隔参数 C 与高维核映射",
    output: "一份不同 C 值与二维升维前后的分类边界对比说明",
    terms: [["支持向量", "距离分界线最近、直接决定隔离带位置的关键样本。"], ["间隔（Margin）", "分类超平面到最近支持向量的安全距离。"], ["核技巧", "把低维线性不可分样本映射到高维空间后再线性切分。"]],
  },
  {
    slug: "model-evaluation",
    title: "第7章：逻辑回归",
    summary: "理解 Sigmoid 函数如何把线性打分压缩成 0~1 的事件概率，掌握分类阈值调节与交叉熵损失在二分类场景中的应用。",
    difficulty: "intermediate",
    minutes: 40,
    group: "监督学习",
    focus: "逻辑回归与概率分类",
    scenario: "体检初筛与风险预警中的概率输出与阈值权衡",
    method: "线性组合、Sigmoid 映射、交叉熵损失与决策阈值调整",
    output: "一个输出风险概率并支持调节阈值的二分类演示",
    terms: [["Sigmoid 函数", "将任意实数平滑映射到 (0, 1) 区间的 S 型曲线。"], ["决策阈值", "把预测概率判定为正类或负类的临界值（默认 0.5）。"], ["对数损失", "对自信却猜错的样本施加极大惩罚的分类损失函数。"]],
  },
  {
    slug: "feature-engineering",
    title: "第8章：线性回归",
    summary: "用数学画一条最“贴”数据的直线，掌握均方误差（MSE）、梯度下降步长（学习率）以及多项式拟合中的过拟合与正则化。",
    difficulty: "intermediate",
    minutes: 42,
    group: "监督学习",
    focus: "线性回归与梯度下降",
    scenario: "根据排队人数与窗口数预测中午食堂等待分钟数",
    method: "最小二乘、梯度下降迭代、多项式特征扩展与 L2 正则化",
    output: "一份不同学习率收敛曲线与高次拟合正则化对比记录",
    terms: [["均方误差（MSE）", "所有样本预测值与真实值误差平方的平均数。"], ["学习率", "每次沿梯度反方向更新参数的步长，过大发散、过小慢爬。"], ["正则化", "对过大权重施加惩罚以抑制高次多项式剧烈抖动。"]],
  },
  {
    slug: "ensemble-learning",
    title: "第9章：模型评估",
    summary: "建立科学打分意识，理解类别不平衡下准确率陷阱，掌握混淆矩阵、精确率、召回率、F1 与交叉验证在真实决策中的取舍。",
    difficulty: "intermediate",
    minutes: 44,
    group: "监督学习",
    focus: "模型评估与混淆矩阵",
    scenario: "拆解体检初筛中 95% 准确率却全部漏诊的典型误区",
    method: "2×2 混淆矩阵、精确率/召回率/F1 权衡与 K 折交叉验证",
    output: "一份包含混淆矩阵与业务阈值建议的模型评估报告",
    terms: [["混淆矩阵", "按真实标签与预测标签统计 TP/FP/TN/FN 的二维表格。"], ["召回率", "所有真实正例中被成功检出的比例，漏诊越少越高。"], ["F1 分数", "精确率与召回率的调和平均，兼顾误报与漏报。"]],
  },
  {
    slug: "deep-learning",
    title: "第10章：K-Means聚类",
    summary: "在没有标准答案的情况下让机器自动“分班”，理解质心迭代收敛过程、肘部法则选 K、K-Means++ 初始化与非球形数据局限。",
    difficulty: "intermediate",
    minutes: 40,
    group: "无监督学习",
    focus: "K-Means 聚类分析",
    scenario: "给校园风景照自动提取 5 色主题色卡并对样本分组",
    method: "质心初始化、样本归簇、质心重算迭代与轮廓系数评估",
    output: "一份校园主题色卡提取结果与不同 K 值对比说明",
    terms: [["质心", "每个聚类簇内所有样本特征的均值中心点。"], ["轮廓系数", "综合衡量簇内紧密度与簇间分离度的无监督指标。"], ["K-Means++", "让初始质心彼此尽量远离的改进策略，减少陷入坏解。"]],
  },
  {
    slug: "nlp",
    title: "第11章：PCA降维",
    summary: "学会寻找高维数据的“最佳拍照角度”，理解方差最大化、主成分正交投影以及如何把多维特征压缩到 2D 可视化并保留主要信息。",
    difficulty: "advanced",
    minutes: 45,
    group: "无监督学习",
    focus: "主成分分析（PCA）",
    scenario: "把 6 维班级运动偏好数据压缩投影为 2D 全班星图",
    method: "中心化、协方差矩阵、特征方向投影与方差解释率分析",
    output: "一张高维数据 2D 主成分投影图与信息保留率说明",
    terms: [["主成分", "数据投影后方差最大且彼此正交的新坐标轴方向。"], ["方差解释率", "前几个主成分保留了原始数据总信息量的百分比。"], ["维度灾难", "特征过多导致样本稀疏、距离失效与计算开销暴增的现象。"]],
  },
  {
    slug: "computer-vision",
    title: "第12章：强化学习基础",
    summary: "理解智能体如何在环境中通过“试错—奖励—更新策略”自主学习，掌握状态、动作、奖励、折扣因子 γ 与 Q-Learning 表格更新。",
    difficulty: "advanced",
    minutes: 48,
    group: "强化学习与深度学习",
    focus: "强化学习与 Q-Learning",
    scenario: "让迷宫寻宝小人从随机撞陷阱逐步摸索出最短捷径",
    method: "ε-贪心探索、贝尔曼方程更新 Q 表与策略箭头可视化",
    output: "一个记录探索率与折扣因子对比的迷宫最优路径实验",
    terms: [["Q 值", "在某状态下采取某动作预期能获得的长期累计奖励。"], ["探索与利用", "尝试未知新路径（探索）与沿用已知好经验（利用）的权衡。"], ["折扣因子 γ", "衡量未来奖励相对于眼前奖励重要程度的参数。"]],
  },
  {
    slug: "recommendation-systems",
    title: "第13章：神经网络基础",
    summary: "从单层感知机的线性局限出发，理解多层隐藏神经元与非线性激活函数如何“折弯空间”，并掌握前向传播与反向传播链式求导。",
    difficulty: "advanced",
    minutes: 48,
    group: "强化学习与深度学习",
    focus: "多层感知机与反向传播",
    scenario: "用 3 个隐藏神经元破解单层直线无解的异或（XOR）谜题",
    method: "加权求和、ReLU/Sigmoid 激活、反向传播梯度更新",
    output: "一份激活函数对比与神经网络决策边界演化记录",
    terms: [["感知机", "对输入做加权求和并经阈值输出的最基础人工神经元。"], ["激活函数", "引入非线性变换的关键组件，让多层网络能拟合复杂边界。"], ["反向传播", "将输出误差按链式法则逐层回传以计算每个权重的梯度。"]],
  },
  {
    slug: "rag",
    title: "第14章：卷积神经网络（CNN）",
    summary: "揭秘电脑如何“长出眼睛”看懂图像，理解卷积核滑动提取边缘纹理、池化压缩特征尺寸以及端到端手写数字识别流程。",
    difficulty: "advanced",
    minutes: 48,
    group: "强化学习与深度学习",
    focus: "卷积神经网络与视觉特征",
    scenario: "手改横边/竖边卷积核提取图像轮廓并识别手写数字 0~9",
    method: "局部卷积核滤波、特征图激活、最大池化与全连接分类",
    output: "一组不同卷积核的特征提取对比图与手写数字测试记录",
    terms: [["卷积核", "在图像局部滑动计算加权和以提取边缘或纹理的小矩阵。"], ["特征图", "图像经卷积核扫描后生成的局部响应二维矩阵。"], ["池化", "通过取局部最大值或均值缩小特征尺寸并增强平移鲁棒性。"]],
  },
  {
    slug: "mlops",
    title: "第15章：特征工程",
    summary: "理解“数据和特征决定了机器学习的上限”，掌握缺失值处理、类别编码、量纲缩放、构造交互特征以及防范数据泄漏的系统方法。",
    difficulty: "intermediate",
    minutes: 44,
    group: "核心工具",
    focus: "特征构造、选择与防泄漏",
    scenario: "清洗并提炼校园学习与行为记录特征，让简单模型发挥高分",
    method: "标准化、One-Hot 编码、交互特征构造与先划分后拟合规范",
    output: "一份特征清单、构造前后的指标对比与防泄漏检查表",
    terms: [["独热编码", "把无大小顺序的离散类别转为 0/1 向量表示。"], ["特征缩放", "统一数值特征的尺度区间，加速优化并避免距离偏置。"], ["数据泄漏", "训练阶段不小心引入预测时不可获知的信息导致虚高分数。"]],
  },
  {
    slug: "portfolio",
    title: "第16章：损失函数",
    summary: "理解模型优化的“指南针”——损失函数如何量化预测有多错，掌握均方误差、平均绝对误差、交叉熵的适用边界与梯度形态。",
    difficulty: "advanced",
    minutes: 40,
    group: "核心工具",
    focus: "损失函数设计与优化目标",
    scenario: "在含异常值回归与二分类任务中对比不同损失函数的表现",
    method: "MSE / MAE / Cross-Entropy 曲线对比与异常值敏感度实验",
    output: "一份常见损失函数选型对照表与梯度行为分析笔记",
    terms: [["损失函数", "衡量模型预测值与真实目标差距大小的目标函数。"], ["交叉熵", "衡量预测概率分布与真实标签分布差异的分类损失。"], ["局部最优", "优化过程停留在非全局最低点山谷的现象。"]],
  },
];

export const ML_BOOK: LearningBook = {
  moduleKey: "ml",
  title: "机器学习百科式学习书",
  subtitle: "从数据理解到模型作品的完整成长路径",
  description: "面向信息技术课堂和项目学习的机器学习内置教材，强调概念、实验、证据和作品产出。",
  audience: "适合具备基础 Python 或数据表格经验，准备系统学习机器学习的学生与教师。",
  outcomes: [
    "能独立描述机器学习项目从问题定义到评估复盘的完整流程",
    "能完成经典监督、无监督与强化学习实验，并用指标和图表解释结果",
    "能把一次建模过程整理成可展示、可复现的学习作品",
  ],
  chapters: chapters.map(makeChapter),
};
