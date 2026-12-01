import { AI_CLASSROOM_LESSONS } from "./catalog";
import type { ClassroomLessonMeta, ClassroomReportDraft, ReportMetricCard } from "../../../classroom/types";
import type {
  LessonWorksheetLiveData,
  LessonWorksheetTemplate,
} from "../../../classroom/worksheetTypes";

export type AiLessonId =
  | "ml-to-dl"
  | "mlp-xor"
  | "backprop-act"
  | "cnn-vision"
  | "diffusion"
  | "token-embedding"
  | "self-attention"
  | "sampling-temp"
  | "llm-cot"
  | "ai-safety";

const LESSON_META_MAP = new Map<string, ClassroomLessonMeta>(
  AI_CLASSROOM_LESSONS.map((lesson) => [lesson.id, lesson]),
);

function resolveAiMeta(lessonId: AiLessonId): {
  lessonId: AiLessonId;
  courseTitle: string;
  lessonNumber: number;
  shortTitle: string;
  lessonTitle: string;
  durationMinutes: number;
  coreGoal: string;
} {
  const meta = LESSON_META_MAP.get(lessonId);
  if (!meta) {
    throw new Error(`Unknown AI lesson metadata: ${lessonId}`);
  }
  return {
    lessonId,
    courseTitle: "人工智能基础 · 深度学习与大模型",
    lessonNumber: meta.number,
    shortTitle: meta.shortTitle,
    lessonTitle: meta.title,
    durationMinutes: meta.durationMinutes,
    coreGoal: meta.coreIdea,
  };
}

export const AI_WORKSHEETS: Record<AiLessonId, LessonWorksheetTemplate> = {
  "ml-to-dl": {
    ...resolveAiMeta("ml-to-dl"),
    step1Intro: {
      title: "情景引入（特征工程师破防瞬间）",
      prompt:
        "先在「标准居中图形」上用手工规则拿到高分，再一键切换「平移 + 雪花噪点」测试集，记录手工特征与端到端深度学习各自的表现差距。",
      recordHint: "我观察到的准确率骤降现象与原因：",
    },
    step2Explore: {
      title: "小组探究（手工特征开关 vs 三种数据分布）",
      guide:
        "勾选或取消 6 项人工特征（中心密度、上下差、镜像对称、边角密度等），在「标准居中图形」「整体平移 1 格」「平移 + 雪花噪点」之间切换诊断误判图形。",
      table: {
        title: "手工特征在不同数据分布下的准确率对照",
        columns: ["测试场景", "启用的手工特征组合", "手工特征准确率", "最易误判图形与原因"],
        colWidthsPct: [20, 28, 18, 34],
        rows: [
          ["标准居中图形", "默认 4 项（中心密度 + 上下差 + 镜像对称 + 边角密度）", "", ""],
          ["整体平移 1 格", "", "", ""],
          ["平移 + 雪花噪点", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（核心笔记）",
      prompts: [
        {
          label: "传统机器学习与深度学习在「提取特征」上的根本差异是什么？",
          hint: "人手编写规则 vs 端到端多层联合自动学特征",
          answerLines: 2,
        },
        {
          label: "分别举一个更适合用传统 ML 和更适合用深度学习的实例：",
          hint: "结构化小表格 vs 图像/语音/自然语言",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究（双挑战 + ML vs DL 选型实验 + Python 实操）",
      guide: "完成精简特征与平移反超双关卡，并在对比实验室记录手工特征 ML 与端到端深度网络的测试表现。",
      table: {
        title: "手工规则 ML vs 端到端深度学习对照表",
        columns: ["对比方案", "参数设置", "测试集准确率", "工程适用场景总结"],
        colWidthsPct: [22, 26, 18, 34],
        rows: [
          ["纯手工特征 ML", "标准居中图形 / ≤3 特征", "", ""],
          ["端到端深度网络", "平移 + 雪花噪点 / 2 层自动特征网络 / 70 轮", "", ""],
          ["低轮数深度网络", "平移 + 雪花噪点 / 1 层 / 10～12 轮欠拟合", "", ""],
        ],
      },
      discoveryPrompt:
        "总结什么样的数据适合直接用传统机器学习（表格/小样本），什么场景必须交给深度学习自动提特征：",
      pythonLevels: [
        { level: 1, title: "手写人工几何特征提取 extract_hand_features" },
        { level: 2, title: "实现端到端 ReLU 隐层自动表示" },
        { level: 3, title: "实现 4 分类端到端最终预测输出" },
      ],
      sandboxPrompt:
        "在沙盒中查看注入的 SAMPLE_GRID 与 REGIME_METRICS 后，哪一类图形的特征信号最容易被平移破坏？",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "范式痛点：手工特征在平移或噪声下为什么会突然崩溃？",
        "表示学习：深度学习如何把「提特征 + 分类」合二为一联动优化？",
        "工程选型：表格成绩预测与图像语音识别该分别选什么技术栈？",
      ],
      reflectionPrompt: "当模型把提特征也交给网络自己学时，我们在数据量和算力上要付出什么代价？",
    },
  },
  "mlp-xor": {
    ...resolveAiMeta("mlp-xor"),
    step1Intro: {
      title: "情景引入（60 秒一刀切划线 PK）",
      prompt:
        "先在「斜线可分」与「异或棋盘」两个关卡中尝试仅用 1 条直线分类，记录最高分别能达到多少准确率。",
      recordHint:
        "对比斜线可分关卡与异或（XOR）关卡的得分差距，写下你直觉猜想“单条直线为什么绕不过异或死锁”。",
    },
    step2Explore: {
      title: "小组探究（画板点集与单神经元极限调参）",
      guide:
        "在画板上增删样本点或切换异或/同心圆/双月数据集，拖动单个神经元的权重 (w1, w2) 与偏置 b，记录准确率上限。",
      table: {
        title: "不同二维图形上单神经元直线极限对照表",
        columns: ["数据集形状", "最佳权重 (w1, w2) & 偏置 b", "单神经元最高准确率 (%)", "直觉失败原因（几何限制）"],
        colWidthsPct: [22, 26, 20, 32],
        rows: [
          ["线性斜分", "", "", ""],
          ["异或棋盘 (XOR)", "", "", ""],
          ["同心圆 / 双月交错", "", "", ""],
        ],
        note: "调整 (w1, w2) 会旋转直线方向，调整偏置 b 只会平移直线位置。",
      },
    },
    step3Theory: {
      title: "理论讲解（空间折叠与非线性激活本质）",
      prompts: [
        {
          label: "一个隐藏层神经元是如何通过 y = f(w1·x1 + w2·x2 + b) 对输入平面进行一次“空间折叠”的？",
          hint: "提示区分两步：加权偏置做线性投影、激活函数负责“折弯”。",
          answerLines: 2,
        },
        {
          label: "如果 3 层网络全部去掉非线性激活函数（只用 Linear），它最终还能破解异或吗？为什么？",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究与 Python 接管（多层破异或 & 训练实验室）",
      guide:
        "完成「3~4 隐藏神经元破异或」与「去掉激活炸弹测试」，再进入反向传播实验室记录不同超参收敛速度。",
      table: {
        title: "多层网络结构、激活函数与学习率训练记录表",
        columns: ["网络结构 (H / 激活函数 / LR)", "训练轮数 Epoch", "准确率 (%) / Loss", "决策边界形态描述"],
        colWidthsPct: [30, 18, 22, 30],
        rows: [
          ["H=1, Tanh（单隐藏元对照）", "", "", ""],
          ["H=4, 无激活 Linear", "", "", ""],
          ["H=4, Tanh 或 ReLU", "", "", ""],
        ],
      },
      discoveryPrompt:
        "归纳破解同心圆/异或这类非线性图案至少需要满足哪两个核心网络条件：",
      pythonLevels: [
        { level: 1, title: "手写单个感知机神经元" },
        { level: 2, title: "2 层网络前向传播破解异或" },
        { level: 3, title: "手写反向传播权重更新公式" },
      ],
      sandboxPrompt: "修改自由 Python 试验场画布点集 POINTS 或学习率 LR 后，模型在多少轮次达到稳定高准确率？",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "一刀切直线挑战与单神经元发现",
        "隐藏层、激活函数与反向传播实验规律",
        "从 3 个神经元到现代大模型的启发",
      ],
      reflectionPrompt: "现代大模型拥有成百上千层网络，今天学的“非线性折弯”在其中扮演什么不可替代的角色？",
    },
  },

  "backprop-act": {
    ...resolveAiMeta("backprop-act"),
    step1Intro: {
      title: "情景引入（答案错了谁背锅？）",
      prompt:
        "面对一个猜错输出误差较大的 2→2→1 微型神经网络，先尝试盲目手调某一条连线权重，再点击「按链式法则自动改权」对比 Loss 下降幅度。",
      recordHint:
        "记录你手调 3 步后的最低 Loss 与系统按梯度追责更新 1~5 步后的 Loss 差距。",
    },
    step2Explore: {
      title: "小组探究（前向算值 → 反向追责 → 单步进化）",
      guide:
        "修改输入样本 (x1, x2) 与目标值 y，单步点击计算图边线，观察误差如何按「下游敏感度 × 局部导数 × 上游输入」分配给 w11、w21、w_out。",
      table: {
        title: "链式法则单步反向追责分解记录表",
        columns: ["选中连线", "局部激活导数 f'(z)", "算得梯度 ∂L/∂w", "权重进化方向与 ΔLoss"],
        colWidthsPct: [20, 26, 26, 28],
        rows: [
          ["输出权重 w_out1", "", "", ""],
          ["输出权重 w_out2", "", "", ""],
          ["隐藏层权重 w11（被阻断/正常对比）", "", "", ""],
        ],
        note: "可分别在 ReLU（正区/负区）与 Sigmoid（大输入饱和区）下各记录一组导数差异。",
      },
    },
    step3Theory: {
      title: "理论讲解（链式法则、Sigmoid 梯度消失与 Dead ReLU）",
      prompts: [
        {
          label: "为什么在深层网络中使用 Sigmoid 时，越靠近输入的前面几层权重更新会越慢甚至几乎不动？",
          hint: "利用 Sigmoid 导数最大值 0.25 连乘计算：5 层连乘后梯度衰减剩原来的几分之几？",
          answerLines: 2,
        },
        {
          label: "为什么 ReLU 能显著缓解深层梯度消失？但在什么初始化/偏置条件下 ReLU 也会彻底「死亡（Dead ReLU）」？",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究与 Python 接管（救活深层网络 & 四激活竞速）",
      guide:
        "在双关卡分别拯救「5 层 Sigmoid 梯度消失」与「全负偏置 Dead ReLU」，再到四激活同屏竞速台记录收敛表现。",
      table: {
        title: "4 种激活函数（ReLU / Tanh / Sigmoid / Linear）同屏竞速对照表",
        columns: ["激活函数", "前 40 轮训练速度", "终局准确率 (%) / Loss", "关键原因诊断"],
        colWidthsPct: [22, 22, 24, 32],
        rows: [
          ["ReLU", "", "", ""],
          ["Tanh", "", "", ""],
          ["Sigmoid", "", "", ""],
          ["无激活 Linear", "", "", ""],
        ],
      },
      discoveryPrompt:
        "归纳拯救深层梯度消失与唤醒死亡 ReLU 分别需要调节哪项结构/激活/偏置参数：",
      pythonLevels: [
        { level: 1, title: "手写 ReLU 与 Sigmoid 及其导数" },
        { level: 2, title: "用链式法则计算隐藏层误差梯度" },
        { level: 3, title: "写出完整 1 步反向传播权重更新" },
      ],
      sandboxPrompt: "调整沙盒中初始偏置或学习率后，哪条连线承受了最大的误差追责（|∂L/∂w| 最大）？",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "误差追责发现：链式法则如何把输出误差按贡献分到每条连线？",
        "激活函数与深度对照：Sigmoid 梯度消失、Linear 退化与 ReLU 死亡有何规律？",
        "从 2 层反向传播到百层深度网络的工程启示",
      ],
      reflectionPrompt: "如果今天大模型只有前向推理没有反向传播，或者层数从 3 层叠到 50 层却继续用 Sigmoid，会发生什么？",
    },
  },

  "cnn-vision": {
    ...resolveAiMeta("cnn-vision"),
    step1Intro: {
      title: "情景引入（神秘滤镜盲猜与计算机之眼）",
      prompt:
        "观察 3 组特征图高亮区域，猜测背后使用的是「横边核」「竖边核」还是「轮廓核」，体会卷积核是如何从像素矩阵中提取视觉轮廓的。",
      recordHint:
        "写下你在 3 轮盲猜中最快辨认滤波核特征的视觉线索（例如横亮线 vs 竖亮线）。",
    },
    step2Explore: {
      title: "小组探究（3×3 卷积核滑动视窗与特征图观察）",
      guide:
        "点击 12×12 画格上的 3×3 滑窗逐格检验「9 项像素×权重相加」，切换不同预设卷积核或亲手修改权重格，观察 ReLU 与 2×2 MaxPool 变化。",
      table: {
        title: "不同 3×3 卷积核对图像轮廓特征图输出对照表",
        columns: ["卷积核名称 / 权重特征", "最强响应的图像纹理", "经过 ReLU + 2×2 MaxPool 后尺寸", "物理意义小结"],
        colWidthsPct: [26, 26, 22, 26],
        rows: [
          ["横边核 (上+1 下-1)", "", "", ""],
          ["竖边核 (左+1 右-1)", "", "", ""],
          ["锐化 / 轮廓核", "", "", ""],
          ["均值模糊核 (全 +1/9)", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（权值共享省参数、最大池化与对抗脆性）",
      prompts: [
        {
          label: "对比把整张图直接连入全连接层，卷积神经网络通过哪两个机制大幅砍掉了参数数量？",
          hint: "提示围绕“局部感受野（只看 3×3 邻域）”与“同一个卷积核滑动复用（权值共享）”作答。",
          answerLines: 2,
        },
        {
          label: "当手写数字整体向右平移 1 格时，为什么 2×2 最大池化能明显提升识别稳定性？又为何仅改 3 个像素仍可能迷惑模型？",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究与 Python 接管（自制横边核、3 像素对抗 & 手写 CNN 实验）",
      guide:
        "完成「设计横边检测器」与「3 像素对抗欺骗」关卡，并在 12×12 手写画板对比「轻量 CNN」与「平铺像素基线」在平移数字上的准确率差异。",
      table: {
        title: "手写数字 0–9 平移与 3 像素对抗实测记录表",
        columns: ["测试操作（标准 / 平移 1 格 / 改 3 像素）", "轻量 CNN 预测 & 置信度", "平铺像素基线预测", "4 通道特征图关键变化"],
        colWidthsPct: [30, 24, 20, 26],
        rows: [
          ["标准居中数字（自选 0–9）", "", "", ""],
          ["点击按钮右/下平移 1 像素", "", "", ""],
          ["仅翻转 ≤3 个关键像素（对抗）", "", "", ""],
        ],
      },
      discoveryPrompt:
        "总结为什么只改动 3 个看似无关紧要的边缘像素点，却能显著拉低神经网络最高类别的置信度甚至翻盘：",
      pythonLevels: [
        { level: 1, title: "手写 3×3 卷积单窗点积 conv_patch" },
        { level: 2, title: "手写 2×2 最大池化 max_pool2d" },
        { level: 3, title: "用横竖边卷积特征区分数字 1 与 0" },
      ],
      sandboxPrompt: "修改沙盒中你的手写像素图 CANVAS_12X12 或卷积核 ACTIVE_KERNEL 后，正响应最强区域出现在哪几行哪几列？",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "滤镜与参数发现：3×3 卷积核如何提取边缘并避免全连接参数爆炸？",
        "池化平移与对抗实验：MaxPool 如何抗平移，3 像素扰动又暴露了什么脆弱性？",
        "计算机视觉与 AI 安全落地思考",
      ],
      reflectionPrompt: "看到 3 像素扰动就能骗过手写分类器后，在人脸门禁或自动驾驶交通标志识别里需要加什么防护？",
    },
  },
  diffusion: {
    ...resolveAiMeta("diffusion"),
    step1Intro: {
      title: "情景引入（雪花噪点一步步「画」出画面）",
      prompt:
        "对比 3 步仓促去噪的满屏麻点与 16 步耐心去噪的清晰图案，记录去噪步数对画面清晰度（PSNR）的影响。",
      recordHint: "对比 3 步与 16 步去噪画面后，我的第一感觉与疑问：",
    },
    step2Explore: {
      title: "小组探究（前向加噪混合公式与噪声调度）",
      guide:
        "在双向加噪公式台调整时间步 t 与调度曲线（Linear / Cosine），观察 √ᾱ_t 与 √(1-ᾱ_t) 如何按权重混合原图与纯高斯噪声。",
      table: {
        title: "前向加噪权重与画面可见度记录表",
        columns: ["时间步 t / 调度模式", "原图信号占比 √ᾱ_t", "噪声信号占比 √(1-ᾱ_t)", "画面肉眼还能辨认什么"],
        colWidthsPct: [24, 22, 22, 32],
        rows: [
          ["t = 2 / 20 (Linear)", "", "", ""],
          ["t = 10 / 20 (Linear)", "", "", ""],
          ["t = 18 / 20 (Cosine)", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（核心笔记）",
      prompts: [
        {
          label: "为什么训练扩散模型时不是一步直接猜出整张原图，而是学预测每一步的噪声 ε？",
          hint: "拆解成小步渐进更稳定 + 前向加噪免费制造带答案训练题目",
          answerLines: 2,
        },
        {
          label: "总结 CFG 提示词引导强度过低（如 1）和过高（如 16）各自的问题：",
          hint: "过低无视文本 vs 过高色彩爆表过曝",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究（画质救护双挑战 + 步数/CFG 实验 + Python 实操）",
      guide: "通关步数清晰复原与纠正 CFG=16 过曝双挑战，并在实验室对比不同 Seed 变体。",
      table: {
        title: "文生图参数与画质 PSNR 实验记录",
        columns: ["实验变量 (步数/CFG/Seed)", "最终 PSNR (dB)", "提示词吻合度", "画面失真与多样性观察"],
        colWidthsPct: [28, 18, 18, 36],
        rows: [
          ["步数=16, CFG=7.5, Seed=42", "", "", ""],
          ["高 CFG=16.0（过曝对照组）", "", "", ""],
          ["切换新 Seed 对比", "", "", ""],
        ],
      },
      discoveryPrompt: "归纳文生图时把引导强度 CFG 调得太高（例如 ≥14）为什么反而会色彩刺眼失真：",
      pythonLevels: [
        { level: 1, title: "手写 DDPM 前向加噪混合 add_noise" },
        { level: 2, title: "根据预测噪声还原单步画面 denoise_step" },
        { level: 3, title: "实现 Classifier-Free Guidance 提示词加权合成" },
      ],
      sandboxPrompt: "修改沙盒里的 STEPS 与 CFG_VAL 重新采样 4 组方案后，哪一组最兼顾细节与色彩自然？",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "加噪与去噪规律：模型训练时学「预测噪声」为什么比直接背原图更容易泛化？",
        "推理步数与 CFG：3 步 vs 16 步耐心雕刻及高 CFG 过曝踩坑给我们什么调参启示？",
        "AI 绘画工程落地与版权/真伪辨别思考",
      ],
      reflectionPrompt: "理解文生图能通过固定 Seed 复现、更换 Seed 产生无限变体后，使用 AIGC 配图应保留哪些规范？",
    },
  },
  "token-embedding": {
    ...resolveAiMeta("token-embedding"),
    step1Intro: {
      title: "情景引入（为什么大模型经常数错 strawberry 里的 r）",
      prompt:
        "对比人类逐字母拆看单词与大模型只看到子词 Token 编号的视野差异，记录「strawberry」被切成了哪几段编码。",
      recordHint: "看到模型视野里只剩下 3 个数字编号而不是 10 个单独字母时，我的发现：",
    },
    step2Explore: {
      title: "小组探究（BPE 子词合并过程透明工作台）",
      guide:
        "选择「strawberry」「ChatGPT 2025」「深度学习与大模型」或自定义文本，拖动 BPE 合并轮数滑块，记录高频字符对合并的过程。",
      table: {
        title: "BPE 合并前后的 Token 数量变化对照",
        columns: ["输入文本", "合并轮数=0 (纯单字符数)", "最终合并后 Token 数", "核心切分结果示例"],
        colWidthsPct: [24, 22, 22, 32],
        rows: [
          ["strawberry", "", "", ""],
          ["unhappiness", "", "", ""],
          ["深度学习与大模型", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（核心笔记）",
      prompts: [
        {
          label: "为什么既不直接只用 26 个单字符，也不把人类所有整词都塞进词表？",
          hint: "字符太长算力贵 vs 整词表膨胀与未知新词 OOV",
          answerLines: 2,
        },
        {
          label: "词向量（Embedding）相比 One-Hot 编码最大的几何突破是什么？",
          hint: "连续多维坐标、余弦夹角可衡量语义相似并可做向量加减",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究（词向量星图与语义算术 + Python 实操）",
      guide: "完成 BPE 压缩挑战与两组向量类比计算，在星图上测试余弦相似度。",
      table: {
        title: "词向量语义加减与余弦相似度记录",
        columns: ["测试类型 / 公式", "Top-1 命中结果", "余弦相似度", "空间几何方向规律"],
        colWidthsPct: [28, 18, 18, 36],
        rows: [
          ["国王 - 男人 + 女人", "", "", ""],
          ["北京 - 中国 + 日本", "", "", ""],
          ["自选一对近义词对比", "", "", ""],
        ],
      },
      discoveryPrompt: "描述在 2D 词向量星图里「国王 → 女王」与「男人 → 女人」这两条箭头在方向和长度上的关系：",
      pythonLevels: [
        { level: 1, title: "统计相邻字符对频次 most_frequent_pair" },
        { level: 2, title: "执行单轮 BPE 相邻符号合并 merge_pair" },
        { level: 3, title: "实现向量余弦相似度 cosine_sim 计算" },
      ],
      sandboxPrompt: "利用沙盒里的 EMBED_DICT 尝试自己组合两组新词语做加减检索，记录排名前三的近邻词：",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "Token 视野差异：BPE 子词切分怎样解释了大模型拼写数字母与多语言费用差异？",
        "语义空间几何：高维词向量与余弦相似度如何把「文字含义」变成可算的箭头？",
        "长文本窗口与大模型词表设计的工程权衡",
      ],
      reflectionPrompt: "如果一篇长文章占满大模型上下文额度，优化 Token 切分效率能带来哪些成本与速度收益？",
    },
  },
  "self-attention": {
    ...resolveAiMeta("self-attention"),
    step1Intro: {
      title: "情景引入（多义词「苹果」到底指水果还是科技公司）",
      prompt:
        "切换两句同样包含「苹果」但语境截然不同的句子，观察「苹果」把最多注意力连线投向了句中的哪些关键词。",
      recordHint: "同一词语在不同上下文中注意力连线重心发生的改变：",
    },
    step2Explore: {
      title: "小组探究（Q·K → ÷√d → Softmax → 加权 V 全链路矩阵）",
      guide:
        "点击矩阵中的任意词充当 Query，对比普通双向自注意力（Encoder）与开启因果遮罩（GPT Decoder 屏蔽未来词）的权重变化。",
      table: {
        title: "不同上下文语境的自注意力聚焦权重记录",
        columns: ["测试句子", "选中查询词 (Query)", "注意力最集中的 Key 词与占比", "多头/遮罩开关效果"],
        colWidthsPct: [26, 18, 28, 28],
        rows: [
          ["苹果真甜很好吃", "苹果", "", ""],
          ["苹果发布新款智能手机", "苹果", "", ""],
          ["启用因果遮罩测试", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（核心笔记）",
      prompts: [
        {
          label: "自注意力机制里 Q（Query）、K（Key）、V（Value）三个向量的分工是什么？",
          hint: "查问需求 vs 标签索引匹配 vs 被抽出的内容实体",
          answerLines: 2,
        },
        {
          label: "为什么在点积之后必须除以 √d_k，以及 GPT 为何要加上三角因果遮罩？",
          hint: "防高维 Softmax 饱和梯度归零；防止接龙时偷看后面答案",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究（指代消歧双验 + √d 拯救梯度崩溃 + Python 实操）",
      guide: "完成 Winograd 指代消歧双验，并对比 d_k=64 开启前后 Softmax 分布熵变化。",
      table: {
        title: "指代消歧与缩放防崩坍实验记录表",
        columns: ["实验条件", "Query 关注重心", "注意力分布熵 / 锐度", "现象诊断说明"],
        colWidthsPct: [26, 22, 20, 32],
        rows: [
          ["「它太大装不下」中的「它」", "", "", ""],
          ["高维 d_k=64 且关闭 ÷√d", "", "", ""],
          ["高维 d_k=64 并开启 ÷√d", "", "", ""],
        ],
      },
      discoveryPrompt: "记录在高维（d_k=64）下如果不除以 √d_k，Softmax 输出百分比为什么会崩坏成一个词吃掉 99.9%：",
      pythonLevels: [
        { level: 1, title: "手写数值稳定 Softmax 归一化函数" },
        { level: 2, title: "计算缩放点积注意力权重 attention_weights" },
        { level: 3, title: "实现带下三角因果遮罩的加权输出" },
      ],
      sandboxPrompt: "在沙盒中把向量维度 dk 从 4 调成 64，对比是否除以 sqrt(dk) 时最高权重概率与分布熵差异：",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "动态消歧原理：自注意力如何用 Q·K 匹配度重写每个词在语境下的新向量？",
        "缩放与因果遮罩：÷√d_k 与上三角负无穷遮罩分别保护了大模型什么能力？",
        "相比 RNN 顺序阅读，并行自注意力矩阵给我们大模型时代的启示",
      ],
      reflectionPrompt: "自注意力需要计算每两个词之间的两两相似度（N×N 矩阵），如果句子长度暴涨十倍，算力和显存会怎样变化？",
    },
  },
  "sampling-temp": {
    ...resolveAiMeta("sampling-temp"),
    step1Intro: {
      title: "情景引入（T=0.1 死板复读 vs T=2.2 放飞胡说）",
      prompt:
        "分别在 T=0.1、T=0.8、T=2.2 三档温度下观察同一句校园开头的下一词候选与连续接龙效果，记录何时最自然、何时会把低概率胡言拉进候选池。",
      recordHint: "不同温度下大模型输出风格差异及最直观体会：",
    },
    step2Explore: {
      title: "小组探究（Temperature × Top-K × Top-P 概率重排透视台）",
      guide:
        "拖动温度滑块（0.1–2.5）与 Top-K / Top-P 截断上限，观察 8 个候选词的概率柱状图与分布熵如何变形。",
      table: {
        title: "温度与截断参数对下一词概率分布的影响",
        columns: ["实验配置 (Prompt / T / K / P)", "最高概率词与占比", "有效候选词数 / 熵", "输出稳定或发散原因"],
        colWidthsPct: [28, 22, 20, 30],
        rows: [
          ["校园雨天 · T=0.1, K=8, P=1.0", "", "", ""],
          ["校园雨天 · T=2.2, K=8, P=1.0", "", "", ""],
          ["科幻故事 · T=1.2, K=4, P=0.85", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（核心笔记）",
      prompts: [
        {
          label: "在 softmax(z / T) 中，温度 T 变小和变大各自会怎样改变高低得分词之间的差距？",
          hint: "T→0 放大差距趋近贪心，T>1 压平差距抬高冷门长尾词概率",
          answerLines: 2,
        },
        {
          label: "Top-K（固定名额截断）和 Top-P（累计概率核采样）各自的优缺点是什么？",
          hint: "均匀分布 vs 独大分布时固定 K 名额容易过窄或过宽，Top-P 动态自适应",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究（数学保稳 + 科幻创作双挑战与 Python 实操）",
      guide: "先完成「数学题降温保稳」和「科幻故事创想保质」双关卡，再手写温度与截断核心函数。",
      table: {
        title: "不同任务下的采样调参对照台账",
        columns: ["任务类型", "推荐 T / Top-K / Top-P", "Top-1 概率 / 有效词表", "为何选用该组参数"],
        colWidthsPct: [24, 24, 22, 30],
        rows: [
          ["数学证明 / 客观题", "", "", ""],
          ["科幻校园微小说", "", "", ""],
          ["自主实验最优组合", "", "", ""],
        ],
      },
      discoveryPrompt: "说明在「数学算式」场景中为什么要压低 Temperature 并收紧 Top-K/Top-P，而在「头脑风暴写作」时恰恰相反：",
      pythonLevels: [
        { level: 1, title: "实现带温度缩放的 softmax_with_temp" },
        { level: 2, title: "实现 Top-K 截断与重归一化 apply_top_k" },
        { level: 3, title: "实现核采样截断 apply_top_p" },
      ],
      sandboxPrompt: "修改沙盒中的 LOGITS 或调整 temp / top_p 参数，记录连续采样 5 步后的分布稳定性变化：",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "文字接龙本质：大模型为什么不是唯一标准答案，而是每次按概率分布抽签选词？",
        "调参规律总结：Temperature、Top-K 与 Top-P 三道阀门各负责什么？",
        "工程应用规范：代码生成、校园客服与创意写作分别该如何设定采样温度？",
      ],
      reflectionPrompt: "如果把同一个大模型同时用于「自动批改客观题」和「社团活动取名灵感」，你会在系统里分别传入什么参数组合？",
    },
  },
  "llm-cot": {
    ...resolveAiMeta("llm-cot"),
    step1Intro: {
      title: "情景引入（直觉快答掉坑 vs 慢思考一步步验算）",
      prompt:
        "对比「模式 A · 一口直答（快思考）」与「模式 B · 逐步思维链（慢思考 CoT）」在钢笔橡皮差价、爬楼梯等逻辑陷阱题上的作答轨迹差异。",
      recordHint: "直觉快答为什么在多步逻辑陷阱中容易算错：",
    },
    step2Explore: {
      title: "小组探究（大模型炼成四阶段 + CoT 准确率代价曲线）",
      guide:
        "依次切换「预训练 → SFT 微调 → 人类偏好对齐 → 慢思考推理」观察模型表现与安全边界跃升，再对比 4 种推理策略的准确率与 Token 消耗。",
      table: {
        title: "大模型训练阶段与推理策略对照观察表",
        columns: ["训练阶段 / 推理策略", "5 题基准准确率", "平均消耗 Token", "回答能力或安全短板观察"],
        colWidthsPct: [26, 18, 20, 36],
        rows: [
          ["一口直答 (direct)", "", "", ""],
          ["少样本提示 (few_shot)", "", "", ""],
          ["分步思维链 (cot) / 投票", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（核心笔记）",
      prompts: [
        {
          label: "大模型炼成中「预训练、指令微调（SFT）与偏好对齐」各自解决什么核心问题？",
          hint: "知识储备 → 听懂指令格式 → 安全守规与对齐人类价值观",
          answerLines: 2,
        },
        {
          label: "为什么输出思维链（CoT）能把原本算错的多步数学题做对？与单步前向计算深度有何关系？",
          hint: "每个 Token 固定计算深度；写出来的中间草稿变成后续注意力可读取的外部记忆",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究（阶段故障诊断 + 多数投票自洽救场 + Python 实操）",
      guide: "先诊断 3 个缺环节模型的症状并靠 N≥3 多数投票冲刺 100% 准确率，再用 Python 编写投票与智能路由。",
      table: {
        title: "CoT 策略诊断与自洽投票实验记录",
        columns: ["实验环节", "关键设置（环节/采样数 N）", "测得准确率 / 成本", "故障归因或提分关键"],
        colWidthsPct: [24, 24, 22, 30],
        rows: [
          ["三阶段缺环故障排查", "", "", ""],
          ["单条 CoT vs 自洽多数投票", "", "", ""],
          ["复杂度动态路由实验", "", "", ""],
        ],
      },
      discoveryPrompt: "在开启多路径 CoT 与多数投票（Self-Consistency）后准确率升高的同时，Token 与耗时成本发生了什么变化？该如何取舍？",
      pythonLevels: [
        { level: 1, title: "实现多数投票自洽聚合 majority_vote" },
        { level: 2, title: "计算思维链准确率净提升 evaluate_cot_gain" },
        { level: 3, title: "编写复杂度与预算路由器 select_reasoning_mode" },
      ],
      sandboxPrompt: "调整沙盒里的题目复杂度与剩余 Token 预算，测试路由器能否在简单题省成本、难题切 CoT 投票：",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "炼成路线：从海量读网文到会循循善诱讲题的大模型经历了哪四级跃迁？",
        "慢思考密码：为什么多吐出几行草稿步（Test-Time Compute）能换来推理飞跃？",
        "校园 AI 使用尺：什么时候用快答省时省钱，什么时候该开启深度思考或多数投票？",
      ],
      reflectionPrompt: "如果你设计校园 AI 学习助手，对「查询图书馆开放时间」和「拆解数学压轴题」会分别采用哪种推理模式？理由是什么？",
    },
  },
  "ai-safety": {
    ...resolveAiMeta("ai-safety"),
    step1Intro: {
      title: "情景引入（97% 自信度的「一本正经胡说」抓包现场）",
      prompt:
        "逐一核查 3 份带有高置信度徽章的校园 AI 回答，辨别哪些是真实可靠信息、哪些属于捏造页码、虚构条例或偷换事实的幻觉。",
      recordHint: "为什么大模型在完全编造内容时语气和格式依然非常自信：",
    },
    step2Explore: {
      title: "小组探究（历史数据偏见放大与公平纠偏工作台）",
      guide:
        "拖动「历史样本偏见度」滑块并切换「无干预 / 平衡重采样 / 分组阈值校准」，实时观察 A/B 两组录取率差距与整体准确率的变化。",
      table: {
        title: "不同偏见浓度与纠偏策略下的公平与准确对照表",
        columns: ["历史偏见与纠偏方案", "A/B 组录取率差距 (DP Gap)", "整体预测准确率", "公平与精度平衡分析"],
        colWidthsPct: [28, 22, 20, 30],
        rows: [
          ["35% 偏见 · 无干预 (none)", "", "", ""],
          ["35% 偏见 · 平衡重采样 (rebalance)", "", "", ""],
          ["35% 偏见 · 分组校准 (calibrate)", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（核心笔记 + 全课程 0～9 知识地图）",
      prompts: [
        {
          label: "大模型产生「幻觉」以及机器学习继承「历史偏见」各自的技术根源是什么？",
          hint: "下一词概率平滑补全（而非查数据库）；模型忠实拟合了训练集中的旧日不平衡",
          answerLines: 2,
        },
        {
          label: "串联第 0～9 课：从特征工程、神经网络、CNN/扩散、到 Token/注意力/CoT 与安全护栏，全链路最核心的思想是什么？",
          hint: "数据决定上限、表征与结构决定能力、工程参数与人类核验守住实用底线",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究（偏见纠偏达标 + 合规审校通关与 Python 护栏实战）",
      guide: "先用数据纠偏方案把 35% 偏见模型的群体差距压到 8% 以内，再完成 4 份校园 AI 稿件安检并手写安全护栏代码。",
      table: {
        title: "公平性指标、拒答阈值与隐私脱敏实测台账",
        columns: ["安全防护维度", "核心阈值 / 策略", "实测风险或误差结果", "工程落地建议"],
        colWidthsPct: [24, 24, 22, 30],
        rows: [
          ["群体公平度 (DP Gap ≤ 8%)", "", "", ""],
          ["置信度拒答阈值 (abstain)", "", "", ""],
          ["校园合规与隐私脱敏审校", "", "", ""],
        ],
      },
      discoveryPrompt: "比较一刀切放开回答与设置「低置信度拒答（ABSTAIN）」阈值在校园问答中的利弊：",
      pythonLevels: [
        { level: 1, title: "计算群体公平差距 demographic_parity_gap" },
        { level: 2, title: "实现低置信拒答护栏 abstain_or_answer" },
        { level: 3, title: "编写隐私敏感信息脱敏器 redact_sensitive_text" },
      ],
      sandboxPrompt: "在沙盒中替换带有真实手机号/学号的提问文本与不同置信度样本，测试双重护栏是否准确拦截与脱敏：",
    },
    step5Report: {
      title: "小组汇报与终章毕业自评",
      sectionLabels: [
        "幻觉拆解与核验习惯：面对 95%+ 高置信度的 AI 输出，如何建立「先查源再采信」流程？",
        "算法公平与隐私红线：为什么不能直接把学号、手机号与带偏见的历史标签喂给公开模型？",
        "十课收官感悟：学完《深度学习与大模型》全部 10 课后，你眼中真正可控、有用的 AI 是什么样？",
      ],
      reflectionPrompt: "请为你所在的班级起草 3 条简明可落地的《校园负责任使用 AI 公约》：",
    },
  },
};

export function buildAiLessonWorksheet(
  lessonId: AiLessonId,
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
    template: AI_WORKSHEETS[lessonId],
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
