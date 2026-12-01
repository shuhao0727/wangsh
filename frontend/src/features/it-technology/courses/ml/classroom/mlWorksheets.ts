import { ML_CLASSROOM_LESSONS } from "./catalog";
import type { MlLessonMeta } from "./types";
import type { ClassroomReportDraft, ReportMetricCard } from "../../../classroom/types";
import type {
  LessonWorksheetLiveData,
  LessonWorksheetTemplate,
} from "../../../classroom/worksheetTypes";

export type MlLessonId =
  | "rule-vs-ml"
  | "knn"
  | "regression-gd"
  | "logistic-eval"
  | "naive-bayes"
  | "decision-tree-ensemble"
  | "svm"
  | "kmeans-dbscan"
  | "pca"
  | "q-learning"
  | "recommender"
  | "arena";

export function buildMlLessonWorksheet(
  lessonId: MlLessonId,
  params: {
    draft: ClassroomReportDraft;
    cards: ReportMetricCard[];
    passedPythonLevels: number[];
    quizQuestions: readonly { id: string; answer: string }[];
    quizAnswers: Record<string, string>;
    extraRecords?: { label: string; value: string }[];
  },
): { template: LessonWorksheetTemplate; liveData: LessonWorksheetLiveData } {
  const quizCorrect = params.quizQuestions.filter(
    (q) => params.quizAnswers[q.id] === q.answer,
  ).length;
  const quizAnswered = params.quizQuestions.filter((q) => Boolean(params.quizAnswers[q.id])).length;
  return {
    template: ML_WORKSHEETS[lessonId],
    liveData: {
      draft: params.draft,
      cards: params.cards,
      passedPythonLevels: params.passedPythonLevels,
      quizCorrect,
      quizTotal: params.quizQuestions.length,
      quizAnswered,
      extraRecords: params.extraRecords,
    },
  };
}

const LESSON_META_MAP = new Map<string, MlLessonMeta>(
  ML_CLASSROOM_LESSONS.map((lesson) => [lesson.id, lesson]),
);

function resolveMeta(lessonId: MlLessonId): {
  lessonId: MlLessonId;
  courseTitle: string;
  lessonNumber: number;
  shortTitle: string;
  lessonTitle: string;
  durationMinutes: number;
  coreGoal: string;
} {
  const meta = LESSON_META_MAP.get(lessonId);
  if (!meta) {
    throw new Error(`Unknown ML lesson metadata: ${lessonId}`);
  }
  return {
    lessonId,
    courseTitle: "人工智能基础 · 机器学习",
    lessonNumber: meta.number,
    shortTitle: meta.shortTitle,
    lessonTitle: meta.title,
    durationMinutes: meta.durationMinutes,
    coreGoal: meta.coreIdea,
  };
}

export const ML_WORKSHEETS: Record<MlLessonId, LessonWorksheetTemplate> = {
  "rule-vs-ml": {
    ...resolveMeta("rule-vs-ml"),
    step1Intro: {
      title: "情景引入（灵魂画手踢馆与选型分诊）",
      prompt:
        "在画板分别画一颗居中大爱心与一颗歪斜/偏小爱心，观察 20 行 if-else 规则与选型分诊挑战结果。",
      recordHint:
        "记录规则触发翻车的具体原因，并总结「何时写死规则、何时该让机器从样本中学习」。",
    },
    step2Explore: {
      title: "小组探究（喂样本驯 AI 与盲区反转实验）",
      guide:
        "切换不同位置的画板涂鸦并补充手绘样本，记录「补喂左上角/极端样本前后」识别结论与余弦相似度变化。",
      table: {
        title: "不同风格涂鸦喂样前后识别对照表",
        columns: ["涂鸦位置 / 风格", "喂样前识别结果", "补喂同类样本后识别", "观察到的关键变化"],
        colWidthsPct: [24, 22, 24, 30],
        rows: [
          ["居中标准爱心", "", "", ""],
          ["左上角偏斜涂鸦", "", "", ""],
          ["线框偏细 / 特大笑脸", "", "", ""],
          ["自定义极端测试图", "", "", ""],
        ],
        note: "对比补喂前后 Top-1 类别与相似度得分变化，体会训练样本覆盖面的决定作用。",
      },
    },
    step3Theory: {
      title: "理论讲解（像素向量与三大范式提炼）",
      prompts: [
        {
          label: "为什么 16×16 涂鸦在计算机眼里不是“形状名称”，而是一串 256 维数字分布？",
          hint: "结合像素灰度数组与余弦相似度说明“规则匹配”与“向量相似度匹配”的本质差异。",
          answerLines: 2,
        },
        {
          label: "监督学习、无监督学习与强化学习最核心的区分标准是什么？各举一个生活中的实例。",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究与 Python 接管（捷径水印与偏食纠偏）",
      guide:
        "在试验区分别完成「水印捷径抓包」与「偏食数据公平纠偏」实验，观察热力图权重转移与各子群准确率变化。",
      table: {
        title: "捷径陷阱与偏食纠偏实验对照记录",
        columns: ["实验阶段", "表面测试准确率", "真实原因（热力图 / 子群分布）", "纠偏后的结果"],
        colWidthsPct: [22, 18, 36, 24],
        rows: [
          ["含右下角作弊水印训练集", "", "", ""],
          ["清洗水印并复检无水印测试", "", "", ""],
          ["偏食数据（少数群体样本极少）", "", "", ""],
        ],
      },
      discoveryPrompt:
        "为什么准确率 100% 的模型依然可能是「假学霸」？补齐多样化样本后公平性发生了什么改变？",
      pythonLevels: [
        { level: 1, title: "计算两张手绘图的像素相似度" },
        { level: 2, title: "8 行纯 Python 写出你的涂鸦识别 AI" },
        { level: 3, title: "用 Python 清洗左下角作弊水印" },
      ],
      sandboxPrompt: "修改沙盒中你的手绘测试向量或样本数，记录识别信心度最显著的一次变化：",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "驯 AI 发现：为什么 if-else 搞不定手绘，AI 又是怎么认出来的？",
        "体检证据：捷径水印陷阱与偏食数据公平性给了我们什么震撼？",
        "小组宣言：AI 时代，人类与数据应该守住怎样的底线与责任？",
      ],
      reflectionPrompt: "本课后我最想用今天学到的数据审核方法检查哪种生活中的 AI 应用？",
    },
  },

  knn: {
    ...resolveMeta("knn"),
    step1Intro: {
      title: "情景引入（班级运动达人人机盲测 PK）",
      prompt:
        "先不看算法计算，只凭“最近 7 天参与各项运动天数”猜 5 位同学的运动类型，与 KNN 实时战绩对照。",
      recordHint: "记录你和 AI 各自的得分，并写下你在盲测中重点盯了哪 1–2 个特征。",
    },
    step2Explore: {
      title: "小组探究（数据侦探查异常与选清晰特征轴）",
      guide:
        "排查全班问卷中的异常/矛盾样本，切换二维投影横纵轴，并猜出 3 位新转学生的运动达人类型。",
      table: {
        title: "不同特征视角（X 轴 × Y 轴）与标疑排查记录表",
        columns: ["特征轴组合（X × Y）", "类别分群清晰度", "标疑发现的异常点", "对 3 位转学生的预测结果"],
        colWidthsPct: [24, 20, 28, 28],
        rows: [
          ["默认组合", "", "", ""],
          ["小组最清晰组合 1", "", "", ""],
          ["小组最清晰组合 2", "", "", ""],
        ],
        note: "可对照课堂右上方数据源（内置高一 3 班 / 导入班级真实 CSV）记录真实人数与异常条数。",
      },
    },
    step3Theory: {
      title: "理论讲解（距离度量与 K 值泛化边界）",
      prompts: [
        {
          label: "当 K=1 和 K 过大（例如接近样本总数）时，决策边界各会出现什么极端现象？",
          hint: "分别用“单个噪点孤岛”与“全局多数派吞并少数派”解释。",
          answerLines: 2,
        },
        {
          label: "为什么“耐力改用米做单位”会让准确率骤降？哪种预处理才能真正消除量纲压制？",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究与 Python 接管（卧底战、量纲炸弹与误差台账）",
      guide:
        "完成「卧底偷袭攻防」「量纲炸弹排雷」并在真实误差实验室保存至少 3 组控制变量对照记录。",
      table: {
        title: "真实误差实验室控制变量记录表",
        columns: ["特征范围 / 轴", "K 值 & 投票", "量纲处理 / 除异常", "留一法准确率 (%)"],
        colWidthsPct: [24, 24, 28, 24],
        rows: [
          ["实验 A（基线）", "", "", ""],
          ["实验 B（调 K 或加权）", "", "", ""],
          ["实验 C（开归一化/除异常）", "", "", ""],
        ],
      },
      discoveryPrompt:
        "记录你们小组挡住卧底偷袭的最小 K 值，以及归一化前后的最大准确率差值：",
      pythonLevels: [
        { level: 1, title: "挑战 1 · 手写欧氏距离 + 多数投票" },
        { level: 2, title: "挑战 2 · 升级「距离加权投票」" },
        { level: 3, title: "挑战 3 · 手写 Min-Max 归一化破量纲陷阱" },
      ],
      sandboxPrompt: "在自由沙盒或 Python 沙盒更改距离公式/维度后，哪项参数对全班评测提升最稳定？",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "热身 PK 与小组探究发现",
        "攻防游戏、实验室与代码验证规律",
        "真实校园应用避坑建议",
      ],
      reflectionPrompt: "如果下学期社团招新要用 KNN 做兴趣匹配，问卷采集前要先定好哪两条规范？",
    },
  },

  "regression-gd": {
    ...resolveMeta("regression-gd"),
    step1Intro: {
      title: "情景引入（中午食堂排队时长直觉预测 PK）",
      prompt:
        "根据当天排队人数、窗口开放数等直觉预测食堂等待分钟数，对比红色“误差正方形”总面积变化。",
      recordHint: "记录你手估线与最佳拟合线的均方误差（MSE）差距，思考为什么要用平方衡量误差。",
    },
    step2Explore: {
      title: "小组探究（拖直线找最小 MSE 与离群点拉偏）",
      guide:
        "拖动斜率 w 与截距 b，再加入极端离群点或弯曲队列样本，记录直线的倾斜变化与误差反应。",
      table: {
        title: "食堂排队数据拟合参数与离群点影响记录表",
        columns: ["实验数据状态", "你的斜率 w / 截距 b", "均方误差 MSE / MAE", "离群点拉偏方向与幅度"],
        colWidthsPct: [24, 24, 24, 28],
        rows: [
          ["正常工作日队列", "", "", ""],
          ["加入 1 个极端离群点", "", "", ""],
          ["切换非线性/弯曲高峰队列", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（MSE 碗面、负梯度下山与过拟合）",
      prompts: [
        {
          label: "梯度下降每一步为什么要沿“负梯度”方向更新参数？学习率 η 太大与太小各会发生什么？",
          hint: "结合三车同屏竞速曲线中的震荡发散 vs 龟速爬行作答。",
          answerLines: 2,
        },
        {
          label: "高次多项式能把训练误差压到极低，为什么到了测试区间外却会瞬间“飞天翻车”？",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究与 Python 接管（LR 竞速、L2 压平与外推警报）",
      guide:
        "对比学习率 η 的三车竞速结果，并在过拟合实验室调整多项式次数与 L2 正则强度 λ，观察外推表现。",
      table: {
        title: "学习率与正则化 λ 对照记录表",
        columns: ["试验场景（η / 次数 / λ）", "训练 MSE", "验证/测试 MSE", "曲线形态（收敛/震荡/外推）"],
        colWidthsPct: [28, 18, 20, 34],
        rows: [
          ["合适学习率 η（稳态）", "", "", ""],
          ["过大或过小学习率 η", "", "", ""],
          ["高次多项式 + 启用 L2 λ", "", "", ""],
        ],
      },
      discoveryPrompt:
        "记录让损失最快稳稳降到谷底的学习率区间，以及 L2 正则如何同时约束斜率系数与泛化误差：",
      pythonLevels: [
        { level: 1, title: "计算均方误差 MSE" },
        { level: 2, title: "写出一步梯度下降更新" },
        { level: 3, title: "驯服学习率：收敛食堂回归模型" },
      ],
      sandboxPrompt: "修改沙盒中的学习率、迭代步数或离群点权重后，模型斜率 w 收敛到了多少？",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "数据观察：离群点与弯曲队列对直线的影响",
        "梯度下降与过拟合规律（学习率 & L2 正则化）",
        "我们的建模收获与延伸思考",
      ],
      reflectionPrompt: "对于“用历史身高线性外推成年后身高”这类预测，本课哪一条实验证据能说明风险？",
    },
  },

  "logistic-eval": {
    ...resolveMeta("logistic-eval"),
    step1Intro: {
      title: "情景引入（体检初筛 95% 准确率废品陷阱）",
      prompt:
        "先猜想一个测试集上准确率高达 95% 的模型是否一定靠谱；进入值班挑战后对比它真实的召回率与漏诊人数。",
      recordHint: "写下在患病率仅 5% 的数据里，“全部猜健康”却能拿 95% 高分的原因。",
    },
    step2Explore: {
      title: "小组探究（拖动 Sigmoid 概率阈值与代价统计）",
      guide:
        "固定同一批学生的体检 S 曲线概率预测值，只改变判定阈值 T（如 0.25、0.50、0.75），观察混淆矩阵四格联动。",
      table: {
        title: "不同判定阈值 T 下的 2×2 混淆矩阵与漏诊/误报对照表",
        columns: ["判定阈值 T", "漏诊数 FN / 误报数 FP", "精确率 P / 召回率 R", "F1 分数 & 综合总代价"],
        colWidthsPct: [18, 28, 28, 26],
        rows: [
          ["宽松阈值 T = 0.25", "", "", ""],
          ["默认阈值 T = 0.50", "", "", ""],
          ["严格阈值 T = 0.75", "", "", ""],
          ["小组最满意阈值 T =", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（Sigmoid 映射、混淆矩阵与 AUC）",
      prompts: [
        {
          label: "Sigmoid 函数把任意实数线性打分 z 映射到哪个区间？当线性得分 z=0 时概率 P 是多少？",
          answerLines: 2,
        },
        {
          label: "为什么提高召回率往往会拉低精确率？AUC 衡量的是阈值选定前后哪一种整体能力？",
          hint: "结合“严防漏诊的体检初筛”与“尽量少误伤好人的垃圾拦截”两种代价比较。",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究与 Python 接管（双战场阈值攻防与代价矩阵）",
      guide:
        "分别在「漏诊代价极高（传染病/体检初筛）」与「误报代价极高（禁飞名单/精确推送）」双战场寻找最优阈值。",
      table: {
        title: "双战场不同代价矩阵下的最优阈值决策表",
        columns: ["业务战场场景", "FN 漏诊单次代价 / FP 误报代价", "你选定的阈值 T", "最终 F1 与总成本变化"],
        colWidthsPct: [24, 30, 20, 26],
        rows: [
          ["战场 A：校园传染病初筛", "", "", ""],
          ["战场 B：高精度重点推送", "", "", ""],
        ],
      },
      discoveryPrompt:
        "同一条 Sigmoid 模型在两个战场不需要重训参数，只改阈值就能胜出——背后的核心原因是什么？",
      pythonLevels: [
        { level: 1, title: "手写 Sigmoid 概率激活函数" },
        { level: 2, title: "手写精确率、召回率与 F1" },
        { level: 3, title: "调整阈值挽救漏诊高危同学" },
      ],
      sandboxPrompt: "调整沙盒正负例比例或代价权重后，你选出的最优判定阈值移动到了什么位置？",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "不平衡陷阱：为什么 95% 准确率的模型可能是废品？",
        "阈值跷跷板：我们如何根据代价选出最优判定门槛？",
        "我们的评估收获与跨场景迁移思考",
      ],
      reflectionPrompt: "今后看到广告宣称“AI 识别准确率高达 99%”时，你会优先追问哪两个指标？",
    },
  },

  "naive-bayes": {
    ...resolveMeta("naive-bayes"),
    step1Intro: {
      title: "情景引入（校园反诈短信真假人机 PK）",
      prompt:
        "快速判别 6 条校园短信属于「正常通知」还是「诈骗诱饵」，观察逐词红绿光谱中哪些词在疯狂推高诈骗后验概率。",
      recordHint: "列出 2 个最能触发“诈骗警报”的高权重关键词，以及 1 条容易骗过人工直觉的伪装短信。",
    },
    step2Explore: {
      title: "小组探究（词袋打乱测试与否定词盲区观察）",
      guide:
        "在反诈词库工作台随意调换短信词序，或输入“绝对不是诈骗”类含否定前缀文本，记录 AI 概率是否改变。",
      table: {
        title: "改写短信与打乱词序实验记录表",
        columns: ["实验短信改写方式", "诈骗后验概率", "Δ 概率变化", "暴露出的词袋特性"],
        colWidthsPct: [28, 20, 18, 34],
        rows: [
          ["原诈骗短信基准", "", "0%（基准）", ""],
          ["把所有词语顺序打乱", "", "", ""],
          ["加入否定词“绝非中奖退款”", "", "", ""],
          ["补喂新样本并复测", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（独立性假设、连乘下溢与拉普拉斯平滑）",
      prompts: [
        {
          label: "为什么把几个零点零几的小概率直接相乘可能引发浮点数“归零下溢”？工程上为什么要取对数改成相加？",
          answerLines: 2,
        },
        {
          label: "遇到训练集从未出现过的新生词时，如果不加平滑会发生什么？平滑系数 α 过大又会带来什么副作用？",
          hint: "结合实验室的「α 悬崖区 → 黄金区 → 过度平滑稀释区」曲线作答。",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究与 Python 接管（红队注水攻防与 α 调参）",
      guide:
        "尝试向垃圾短信结尾狂塞“教务处 / 图书馆 / 同学 / 通知”等正常词做红队注水攻防，并扫描不同 α 平滑参数。",
      table: {
        title: "α 平滑参数与红队注水攻防对照记录表",
        columns: ["实验条件（α 参数 / 注水词）", "测试准确率 / 判定结果", "后验概率变化", "原因分析（悬崖 / 稀释 / 对抗）"],
        colWidthsPct: [28, 22, 20, 30],
        rows: [
          ["无平滑 α = 0（遇生词）", "", "", ""],
          ["黄金平滑区 α ≈ 0.5–1.0", "", "", ""],
          ["过度平滑 α = 20+", "", "", ""],
          ["正常词红队注水攻击测试", "", "", ""],
        ],
      },
      discoveryPrompt:
        "记录最有效击穿“词袋模型”的注水伪装词数量，并解释为什么朴素假设既带来极高速度也留下盲区：",
      pythonLevels: [
        { level: 1, title: "实现拉普拉斯平滑条件概率" },
        { level: 2, title: "用对数相加替代连乘防下溢" },
        { level: 3, title: "修复生词零概率：守住反诈防火墙" },
      ],
      sandboxPrompt: "修改沙盒先验分布或测试短信内容后，哪个单一词语逆转了最终拦截结果？",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "词袋观察：为什么词序打乱 Δ=0%，否定词还会翻车？",
        "生词零概率、过度平滑与伪装注水攻防结论",
        "我们的工程收获与校园反诈建议",
      ],
      reflectionPrompt: "如果要升级校园反诈系统弥补纯词袋模型看懂“不是诈骗”的能力，你会建议加入什么特征？",
    },
  },

  "decision-tree-ensemble": {
    ...resolveMeta("decision-tree-ensemble"),
    step1Intro: {
      title: "情景引入（挑一颗好西瓜：人机盲测 & 单树翻车）",
      prompt:
        "仅凭色泽、纹理、敲声凭直觉挑瓜，并与深度过深死背噪声点的单棵决策树对比预测成绩。",
      recordHint: "记录你观察到最有用的一条判断线索（根节点先看什么特征），以及单树在噪声瓜上的翻车表现。",
    },
    step2Explore: {
      title: "小组探究（瓜园加瓜切树与悬停路径追踪）",
      guide:
        "在动态瓜园工作台增删西瓜或加入 1–2 颗贴错标签的坏瓜，悬停高亮树路径，观察最大深度与切分阈值变化。",
      table: {
        title: "决策树深度变化与加噪瓜园对照记录表",
        columns: ["树配置（深度 / 是否加噪）", "训练准确率", "测试/泛化准确率", "边界孤岛或树路径变化"],
        colWidthsPct: [26, 18, 22, 34],
        rows: [
          ["极浅树 maxDepth = 1", "", "", ""],
          ["适中深度 maxDepth = 3", "", "", ""],
          ["无限制深树 + 错标噪点瓜", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（基尼不纯度、剪枝、Bagging 与 Boosting）",
      prompts: [
        {
          label: "决策树每次划分节点时，如何利用基尼不纯度（或信息增益）挑选最“纯”的提问问题？",
          answerLines: 2,
        },
        {
          label: "随机森林（Bagging 并行投票）与梯度提升树（Boosting 串行改错）分别通过什么方式打败单棵树？",
          hint: "提示区分“抽样+多树并行民主投票降低方差”和“聚焦前树残差逐步修正偏差”。",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究与 Python 接管（剪枝平孤岛与集成双关卡）",
      guide:
        "调节最小叶节点样本数 minLeaf 实现后剪枝抹平噪点孤岛，并在集成实验室对比单树、随机森林与 GBDT 表现。",
      table: {
        title: "剪枝参数与集成模型泛化效果对照表",
        columns: ["模型类型（单树 / 剪枝 / 森林 / Boosting）", "训练精度", "验证精度", "噪声孤岛是否消除"],
        colWidthsPct: [34, 18, 20, 28],
        rows: [
          ["未剪枝单决策树", "", "", ""],
          ["增大 minLeaf 剪枝后单树", "", "", ""],
          ["随机森林（Bagging）", "", "", ""],
          ["梯度提升（Boosting）", "", "", ""],
        ],
      },
      discoveryPrompt:
        "为什么调高 minLeaf 常常略微拉低训练分数，却反而让陌生测试瓜园的准确率飙升？",
      pythonLevels: [
        { level: 1, title: "手写基尼不纯度 calc_gini" },
        { level: 2, title: "实现随机森林多数表决" },
        { level: 3, title: "剪枝防过拟合：拯救含噪瓜园" },
      ],
      sandboxPrompt: "修改沙盒候选特征切分顺序或森林树棵数后，投票结果稳定性变化如何？",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "单树边界与过拟合：深度太深或太浅分别发生了什么？",
        "剪枝与集成规律：随机森林（Bagging）和梯度提升（Boosting）如何破局？",
        "我们的挑瓜收获与现实选型思考",
      ],
      reflectionPrompt: "在“医院需要一眼看懂决策依据”与“比赛追求最高精度”两个场景中，你会分别选单树还是集成？",
    },
  },

  svm: {
    ...resolveMeta("svm"),
    step1Intro: {
      title: "情景引入（3 条 100% 全对直线的抗漂移 PK）",
      prompt:
        "先在 3 条训练集都 100% 正确的分类直线中凭直觉盲押最抗噪声的那一条，再见证测试点轻微抖动后的真实胜率。",
      recordHint: "写下为什么“同样 100% 答对已见样本”，最贴近点的那条线最先被新测试点突破。",
    },
    step2Explore: {
      title: "小组探究（删点测试支持向量与同心圆升维破局）",
      guide:
        "先删掉远离街道中央的内部数据点观察安全隔离带是否移动，再删边界支撑点并尝试二维平面切同心圆。",
      table: {
        title: "SVM 支持向量删点与升维探索记录表",
        columns: ["操作动作", "隔离带宽度 / 位置是否变化", "分类准确率", "揭示的几何秘密"],
        colWidthsPct: [26, 26, 18, 30],
        rows: [
          ["删掉远离隔离带的内部点", "", "", ""],
          ["删掉踩在虚线边上的支持向量", "", "", ""],
          ["2D 直线强行切同心圆", "", "", ""],
          ["增加 z = x² + y² 升维后再切", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（最大间隔、软间隔 C、ξ_i 与 RBF 核）",
      prompts: [
        {
          label: "为什么 α_i 稀疏柱状图中只有极少数样本 α_i > 0？惩罚参数 C 调得很大时会发生什么？",
          hint: "结合松弛变量 ξ_i 的容错代价分析“追求绝对零越界 vs 保持宽马路”。",
          answerLines: 2,
        },
        {
          label: "核技巧（如 RBF 高斯核）如何在不显式拼出超高维坐标的前提下完成非线性边界分割？参数 γ 过大有何风险？",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究与 Python 接管（量纲炸弹、软间隔 C 与 (C, γ) 网格）",
      guide:
        "触发「×10 量纲炸弹」观察距离尺度失真，再扫测 RBF 核中 (C, γ) 网格热力图寻找泛化最高点。",
      table: {
        title: "量纲缩放与 (C, γ) 网格搜索记录表",
        columns: ["实验参数组合", "训练准确率", "验证/测试准确率", "边界形态（欠拟合 / 宽街 / 过拟合岛）"],
        colWidthsPct: [28, 16, 20, 36],
        rows: [
          ["量纲 ×10 且未归一化", "", "", ""],
          ["低 γ 宽边界（平滑）", "", "", ""],
          ["超高 γ + 超大 C", "", "", ""],
          ["小组网格最优 (C, γ) =", "", "", ""],
        ],
      },
      discoveryPrompt:
        "记录在二维分布图上观察到的孤立过拟合小圆圈何时出现，以及最稳健的 (C, γ) 组合：",
      pythonLevels: [
        { level: 1, title: "手写合页损失 hinge_loss（软间隔越界代价）" },
        { level: 2, title: "实现 RBF 高斯核相似度 rbf_kernel" },
        { level: 3, title: "用 x²+y² 升维实现同心圆分类" },
      ],
      sandboxPrompt: "调整沙盒 RBF 的 γ 值或点距离偏差后，支持向量个数与得分最接近 0 的是哪些点？",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "间隔与支持向量：为什么删掉内部点马路依然不动，量纲 ×10 为何会翻车？",
        "软间隔 C、合页损失与核技巧：如何用 ξ_i 与高维映射平衡泛化？",
        "我们的学习收获与几何直觉总结",
      ],
      reflectionPrompt: "今天“加一维高度就瞬间线性可分”的思维给你解决复杂分类问题带来了什么启发？",
    },
  },

  "kmeans-dbscan": {
    ...resolveMeta("kmeans-dbscan"),
    step1Intro: {
      title: "情景引入（校园风景照无标签提取 5 色主题色卡）",
      prompt:
        "不提前告诉机器“天空蓝/屋檐红”等颜色标签，尝试手选 5 个代表色种子对照片像素分组压缩并对比自动提卡效果。",
      recordHint: "记录全图从原画 24-bit 色彩压缩到 K 色调色板后压缩率与肉眼观感的平衡点。",
    },
    step2Explore: {
      title: "小组探究（坏初始种子卡死、半步迭代与双月牙挑战）",
      guide:
        "故意把多个初始中心点放进同一簇触发 K-Means 卡死，再分别用 K-Means 与 DBSCAN 处理同心双月牙与变密度数据。",
      table: {
        title: "无监督聚类初值与异形数据集对照记录表",
        columns: ["实验设置（初始点 / 算法 / 数据集）", "SSE 误差或轮廓系数", "ARI / 视觉分群正误", "暴露的关键现象"],
        colWidthsPct: [28, 22, 22, 28],
        rows: [
          ["坏初始点集中同一角", "", "", ""],
          ["K-Means++ 分散选种", "", "", ""],
          ["K-Means 切双月牙", "", "", ""],
          ["DBSCAN 聚双月牙 / 变密度", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（两步交替收敛、轮廓刀锋图与 k-距离拐点）",
      prompts: [
        {
          label: "为什么轮廓系数 s(i) 会出现负值（红色错配条）？单靠“肘部法则看 SSE 下降”选 K 有什么不足？",
          hint: "结合 K=3 压缩 5 簇数据时的错分边缘点解释轮廓刀锋图。",
          answerLines: 2,
        },
        {
          label: "DBSCAN 依靠什么指标识别噪声点与连通任意形状？为什么固定半径 ε 会在「一边极密、一边稀疏」的变密度簇上失灵？",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究与 Python 接管（色卡压缩、肘部+轮廓与 k-距离调 ε）",
      guide:
        "利用 k-距离排序曲线查找陡升拐点选定 DBSCAN 半径 ε，并在 4 大数据集对照实验室验证两类算法边界。",
      table: {
        title: "4 大数据集聚类算法选型对照记录表",
        columns: ["数据集几何特征", "更优算法（K-Means / DBSCAN）", "关键参数（K 或 ε, minPts）", "SSE / 轮廓系数 / ARI"],
        colWidthsPct: [26, 26, 24, 24],
        rows: [
          ["球状均匀分布团块", "", "", ""],
          ["弯月牙嵌套分布", "", "", ""],
          ["稀疏与密集并存（变密度）", "", "", ""],
        ],
      },
      discoveryPrompt:
        "对照轮廓刀锋图与 ARI 指标，归纳「何时按距离切中心」vs「何时按密度连簇团」的实战口诀：",
      pythonLevels: [
        { level: 1, title: "像素 RGB 归队：找最近主题色卡" },
        { level: 2, title: "K-Means 移心更新与计算误差 SSE" },
        { level: 3, title: "DBSCAN 核心点雷达判定" },
      ],
      sandboxPrompt: "改变沙盒数据点坐标或 ε / minPts 阈值后，原本的噪声点如何转变为边界点或核心点？",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "3D RGB 色云压缩 & K-Means++ / 轮廓刀锋发现",
        "为什么双月牙靠 DBSCAN 破局，而变密度簇暴露固定 ε 盲区？",
        "无监督学习思路总结与未来应用场景",
      ],
      reflectionPrompt: "在校园图书馆藏书推荐或学生运动偏好分群里，无标签聚类的第一步最需留意什么？",
    },
  },

  pca: {
    ...resolveMeta("pca"),
    step1Intro: {
      title: "情景引入（找一条最不“重影”的 1D 合影轴）",
      prompt:
        "旋转散点投影直线角度 θ，同时盯紧两条数显进度条：轴上影子方差占比与垂直红线重建误差占比。",
      recordHint: "记录你们找到最大信息保留角度时的 θ、方差百分比与投影误差百分比，验证两者之和是否为 100%。",
    },
    step2Explore: {
      title: "小组探究（6 维班级运动档案 2D 星图与硬选 2 维对比）",
      guide:
        "查看直连第 1 课 32 名同学的 6 维运动数据，对比「直接硬挑 2 项特征」与「PCA 主成分 PC1+PC2 投影」的保留率差异。",
      table: {
        title: "硬选 2 维特征 vs PCA 降维信息保留率对照表",
        columns: ["降维方式", "前 2 轴方差累计保留率", "双载荷箭头 Biplot 主要贡献维度", "类别重叠/区分效果"],
        colWidthsPct: [24, 24, 28, 24],
        rows: [
          ["硬选任意 2 个原始运动项", "", "", ""],
          ["PCA 降维（未标准化原始量纲）", "", "", ""],
          ["PCA 降维（Z-Score 标准化后）", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（方差-误差能量守恒、正交载荷与协方差）",
      prompts: [
        {
          label: "为什么「最大化投影方差」与「最小化垂直重建误差」在几何上完全等价？",
          hint: "提示利用直角三角形勾股定理：样本到均值总距离² = 投影长度² + 垂直残差²。",
          answerLines: 2,
        },
        {
          label: "主成分 PC1 和 PC2 为什么要求互相垂直（正交）？什么时候应该看碎石图累计保留率来确定降到几维？",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究与 Python 接管（×60 量纲绑架排雷与 PCA 失效反例）",
      guide:
        "故意把某项运动改成按分钟计时（×60 量纲炸弹）看 PC1 如何被瞬间劫持，再引入极端离群生体验鲁棒性边界。",
      table: {
        title: "量纲炸弹、极端异常点与非线性结构对照记录表",
        columns: ["干扰实验条件", "PC1 被哪一维霸占 / 占比", "开启 Z-Score 标准化后结果", "PCA 局限性总结"],
        colWidthsPct: [24, 26, 26, 24],
        rows: [
          ["某维单位放大 ×60", "", "", ""],
          ["加入极端离群异常点", "", "", ""],
          ["螺旋/双月牙线性不可压分布", "", "", ""],
        ],
      },
      discoveryPrompt:
        "总结为什么 PCA 必须配合标准化预处理，以及“方差大的方向”为什么不一定等于“最有分类区分度的方向”：",
      pythonLevels: [
        { level: 1, title: "均值中心化与 1D 投影方差" },
        { level: 2, title: "手算 2×2 协方差矩阵" },
        { level: 3, title: "幂迭代 1 步找主成分 PC1" },
      ],
      sandboxPrompt: "修改沙盒 6 维样本矩阵权重后，幂迭代多少步能让主成分向量方向基本收敛不变？",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "最佳拍照角度与能量守恒：为什么拉大影子等于压低损失？",
        "6 维班级数据降维：硬选 2 维、量纲炸弹与异常生的影响",
        "PCA 的适用边界与我们的算法收获",
      ],
      reflectionPrompt: "做完这课后，今后处理高维问卷或传感器表做可视化时，第一步应该先检查什么？",
    },
  },

  "q-learning": {
    ...resolveMeta("q-learning"),
    step1Intro: {
      title: "情景引入（迷雾盲走与 AI 试错对比）",
      prompt:
        "在看不见全图的迷雾迷宫里靠自己步步摸索找宝藏，再对比 AI 从全 0 Q 表经数百轮训练后的步数与胜率变化。",
      recordHint: "记录你盲走通往终点用了几步、掉进了几次陷阱，以及 AI 训练收敛后的最优步数。",
    },
    step2Explore: {
      title: "小组探究（探索率 ε、折扣因子 γ 与 Q 表快照）",
      guide:
        "在实验台分别切换贪心利用、适度探索与随机乱走，观察格子里策略箭头从迷茫到指向捷径的过程。",
      table: {
        title: "探索率 ε 与折扣因子 γ 对 Q-Learning 训练影响记录表",
        columns: ["实验参数（ε / γ / 训练轮次）", "终局胜率 (%)", "平均通关步数", "策略箭头或 Q 值特点"],
        colWidthsPct: [28, 18, 22, 32],
        rows: [
          ["纯贪心 ε = 0（拒绝试错）", "", "", ""],
          ["合适探索 ε = 0.2（动态退火）", "", "", ""],
          ["高探索 ε = 0.8（乱撞居多）", "", "", ""],
          ["高远见 γ = 0.95 vs 短视 γ = 0.2", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（MDP、Bellman 时序差分与探索利用平衡）",
      prompts: [
        {
          label: "智能体在还没有到达终点前，依据公式中的哪一项把远方的宝藏奖惩一步步“倒传”回起点的？",
          hint: "提示写出关键思想：旧 Q 值 ← 结合当前即时奖励 r 与下一状态最大未来预期 max Q(s', a')。",
          answerLines: 2,
        },
        {
          label: "在风吹悬崖（windy_cliff）等危险环境下，为什么过高 ε 的在线试错策略更容易倾向走安全远路？",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究与 Python 接管（深巷长程探索与金币循环黑客攻防）",
      guide:
        "先拯救只顾来回刷半路金币、不去终点的“奖励黑客”智能体，再到对照实验台挑战多地形迷宫。",
      table: {
        title: "多地形迷宫与奖励设计攻防记录表",
        columns: ["迷宫场景 / 奖励规则", "Episodes & 学习率 α", "贪心路径胜率 (%)", "智能体真实行为（刷分/绕崖/直达）"],
        colWidthsPct: [28, 22, 18, 32],
        rows: [
          ["深巷远宝藏（需足够探索）", "", "", ""],
          ["漏洞版本（路过金币反复 +2）", "", "", ""],
          ["修复版本（防刷分奖励设计）", "", "", ""],
          ["风吹悬崖 windy_cliff", "", "", ""],
        ],
      },
      discoveryPrompt:
        "记录你如何调整金币奖励或惩罚步数成本，才迫使智能体放弃死循环刷金币而奔向终点：",
      pythonLevels: [
        { level: 1, title: "ε-greedy 动作选择" },
        { level: 2, title: "手算时序差分更新" },
        { level: 3, title: "从 Q 表提取贪心路径" },
      ],
      sandboxPrompt: "修改沙盒地图陷阱惩罚或学习率 α 后，哪一格最先长出反向避险箭头？",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "探索与利用：盲走和 ε 实验说明了什么？",
        "折扣与奖励设计：为什么智能体会刷金币或看不到远处宝藏？",
        "我们学到的强化学习心法",
      ],
      reflectionPrompt: "类比“刷金币却不到终点”的奖励黑客漏洞，现实中的积分榜单或绩效规则可能会诱发哪些漏洞？",
    },
  },

  recommender: {
    ...resolveMeta("recommender"),
    step1Intro: {
      title: "情景引入（用前 5 条评分盲猜第 6 部作品打分）",
      prompt:
        "阅读 12 位同学的社团/书影评分矩阵中你最关心的几位“同行者”，预判系统推荐给你得分最高的作品是哪部。",
      recordHint: "写下你猜测最合拍的两位“灵魂搭子”，并记录 AI 加权计算预测分与真实评分的误差。",
    },
    step2Explore: {
      title: "小组探究（改评分看榜单洗牌与去除均值偏置）",
      guide:
        "亲手改动你评分矩阵里的 1–2 个打分（如极高分或极低分），观察左侧灵魂搭子排序与推荐榜如何洗牌。",
      table: {
        title: "评分矩阵修改与相似度量对照记录表",
        columns: ["操作 / 度量方法", "Top-1 灵魂搭子", "推荐榜首位作品", "推荐榜变化与原因分析"],
        colWidthsPct: [24, 20, 24, 32],
        rows: [
          ["原始个人评分（余弦相似度）", "", "", ""],
          ["故意把科幻作品调到最高 5 分", "", "", ""],
          ["切换 Pearson（去中心化）度量", "", "", ""],
          ["把 K 邻居调成只看 1 人 vs 8 人", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（向量夹角、Pearson 去偏置与冷启动）",
      prompts: [
        {
          label: "A 同学平时手松总打 4–5 分，B 同学手严总打 1–3 分但两人喜好趋势完全一致——为什么余弦与 Pearson 的看法不同？",
          hint: "结合先减去每人自身平均分再算相关性分析。",
          answerLines: 2,
        },
        {
          label: "协同过滤为什么会出现“新同学 1 条评分”与“零评分新作品”两个冷启动死角？",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究与 Python 接管（冷启动急诊室与信息茧房破壁）",
      guide:
        "诊断冷启动 3 大病例，并在评估台对比 LOO 指标、覆盖率与类型多样性的权衡，探索如何刺破信息茧房。",
      table: {
        title: "冷启动病例急诊与信息茧房实验记录表",
        columns: ["病例 / 策略配置", "命中率 / MAE", "推荐类型多样度", "可解释原因与改进效果"],
        colWidthsPct: [26, 22, 22, 30],
        rows: [
          ["病例 1：新同学仅 1 个评分", "", "", ""],
          ["病例 2：新活动「天文观测夜」0 评分", "", "", ""],
          ["病例 3：开启茧房破壁 / 多样化推荐", "", "", ""],
        ],
      },
      discoveryPrompt:
        "当只追求绝对预测准度却把同质内容从 60% 滚雪球喂到 100% 时，什么关键指标暴露了系统危机？",
      pythonLevels: [
        { level: 1, title: "手算余弦相似度" },
        { level: 2, title: "加权平均预测评分" },
        { level: 3, title: "生成 Top-K 推荐榜" },
      ],
      sandboxPrompt: "调整沙盒用户偏好向量与热榜兜底权重后，原本 0 曝光冷门佳作如何进入推荐榜？",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "灵魂搭子与推荐榜：相似用户如何影响你的推荐？",
        "相似度度量、冷启动与信息茧房",
        "我们学到的推荐系统心法",
      ],
      reflectionPrompt: "下次刷短视频发现推荐越来越单一，你打算用哪 1 个实操习惯亲手“重置”算法的反馈循环？",
    },
  },

  arena: {
    ...resolveMeta("arena"),
    step1Intro: {
      title: "情景引入（算法世界杯：押会翻车的模型）",
      prompt:
        "面对双月牙非线性分布等挑战赛道，赛前竞猜哪类线性模型一定会当场翻车，并与 5 种典型算法同场实测比分对比。",
      recordHint: "记录你赛前押中了吗？写下直线决策边界遇上双月牙时无能为力的根本原因。",
    },
    step2Explore: {
      title: "小组探究（5 数据集 × 5 算法同场大比武）",
      guide:
        "依次切换 5 种不同几何性格数据集并适度调节噪声/容量参数，绘制一份你们小组的「算法性格适配成绩单」。",
      table: {
        title: "5 类数据性格 × 5 大算法同场 PK 记录表",
        columns: ["数据集性格", "本场冠军算法 & 测试分", "最易翻车算法 & 分数", "过拟合差（训练 - 测试）观察"],
        colWidthsPct: [22, 26, 24, 28],
        rows: [
          ["线性可分（清晰分界线）", "", "", ""],
          ["双月牙 / 弯月（非线性弯界）", "", "", ""],
          ["同心圆（径向套圈）", "", "", ""],
          ["含噪错标团（考验鲁棒性）", "", "", ""],
          ["极不平衡稀有类（考验 F1）", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（没有免费午餐定理、边界复杂度与 5-Fold 交叉验证）",
      prompts: [
        {
          label: "为什么机器学习不存在“永远第一的最强模型”？（结合线性偏置模型 vs 高自由度非线性模型回答）",
          answerLines: 2,
        },
        {
          label: "相比仅切一次 70/30 划分，为什么「5 折交叉验证」更能防止“凑巧切出一份简单考卷”导致的虚高误判？",
          hint: "提示结合第 0 课“是否必须用 AI”到第 11 课的选型流程思考。",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究与 Python 接管（算法经纪人、高噪调参急救与交叉验证）",
      guide:
        "分别扮演“业务需求经纪人”完成选型配对，并在高噪过拟合急救战中抑制决策树/KNN 过拟合差超过安全红线。",
      table: {
        title: "高噪调参急救与 5-Fold CV 评估记录表",
        columns: ["参赛模型 & 关键超参", "训练分数", "测试 F1 / CV 均值±标准差", "是否通过过拟合检查"],
        colWidthsPct: [28, 16, 30, 26],
        rows: [
          ["失控前高容量参数（如 K=1 / 深树）", "", "", ""],
          ["急救调参后安全参数", "", "", ""],
          ["小组最终冠军方案", "", "", ""],
        ],
      },
      discoveryPrompt:
        "归纳出「当数据极不平衡或噪声较多时，挑选模型不能只看最高一次准确率」的判断标准：",
      pythonLevels: [
        { level: 1, title: "手算 Precision / Recall / F1" },
        { level: 2, title: "KNN 邻居投票" },
        { level: 3, title: "按 F1 选模型" },
      ],
      sandboxPrompt: "修改沙盒真实标签与预测列表或新增候选模型得分后，选型排序依据 F1 有何变化？",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "数据性格如何决定算法选择？",
        "指标、复杂度与交叉验证：怎样负责任地选型？",
        "我们学到的机器学习选型心法",
      ],
      reflectionPrompt: "学完机器学习全部 12 课后，如果让你向下一届同学总结一句最硬核的 AI 工程避坑口诀，你会写什么？",
    },
  },
};
