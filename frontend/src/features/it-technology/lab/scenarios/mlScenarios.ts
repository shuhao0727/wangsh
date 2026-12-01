import type { LabScenario } from "../types";

export const ML_SCENARIOS: LabScenario[] = [
  {
    "id": "ml-0-orchard-rules",
    "course": "ml",
    "index": 0,
    "module": "序章",
    "algorithm": "规则编程 vs 机器学习",
    "difficulty": "入门",
    "title": "手写 if-else 挑好苹果为何崩溃",
    "subtitle": "用 15 行 Python 看懂手写规则边界、弯曲分布破局与作弊字段“数据泄漏”",
    "available": true,
    "bookChapterSlug": "overview",
    "prompt": "果园想自动把「好苹果」和「次果」分拣出来。先试着用手写 if-else 调红度与甜度阈值，再一键切到「弯曲果园」和「作弊字段」，观察为什么死规则会崩溃、机器学习又为什么需要“泛化”。",
    "tryIdeas": [
      "在默认「简单果园」里把 0.45 改成 0.65，观察准确率与混淆矩阵变化",
      "点「弯曲果园（if 崩溃）」后，把 USE_ML 改成 True 看新果园准确率跃升",
      "点「作弊字段（数据泄漏）」，看训练集 100% 却在新果园暴跌的真相"
    ],
    "helperLibName": "ml_lab",
    "defaultCode": "import ml_lab\n\n# 1. 选择果园：\"simple\" | \"curved\" | \"leak\"\nMODE = \"simple\"\nUSE_ML = False   # 改成 True，试试让机器学习自动找边界\n\n# 2. 手写挑好苹果的 if-else 规则（试试调整 0.45 阈值）\ndef pick_apple(redness, size, packer_id):\n    if redness > 0.45 and size > 0.45:\n        return True\n    return False\n\n# 3. 旧果园学习、新果园盲测，对比准确率与决策边界\norchard = ml_lab.load_orchard(mode=MODE)\nml_lab.eval_apple_rule(orchard, pick_apple, use_ml=USE_ML)",
    "presets": [
      {
        "id": "simple",
        "label": "简单果园",
        "badge": "基线",
        "description": "线性分界场景，手写 if-else 即可拿到不错分数",
        "code": "import ml_lab\n\nMODE = \"simple\"\nUSE_ML = False\n\ndef pick_apple(redness, size, packer_id):\n    if redness > 0.45 and size > 0.45:\n        return True\n    return False\n\norchard = ml_lab.load_orchard(mode=MODE)\nml_lab.eval_apple_rule(orchard, pick_apple, use_ml=USE_ML)"
      },
      {
        "id": "curved-if",
        "label": "弯曲果园（if 崩溃）",
        "badge": "翻车",
        "description": "弧形优质带，矩形 if-else 大面积误杀",
        "code": "import ml_lab\n\n# 换到弯曲分布的果园：矩形 if-else 还能胜任吗？\nMODE = \"curved\"\nUSE_ML = False   # 试试改成 True 看机器学习如何破局！\n\ndef pick_apple(redness, size, packer_id):\n    if redness > 0.35 and size > 0.45:\n        return True\n    return False\n\norchard = ml_lab.load_orchard(mode=MODE)\nml_lab.eval_apple_rule(orchard, pick_apple, use_ml=USE_ML)"
      },
      {
        "id": "curved-ml",
        "label": "弯曲果园（ML 破局）",
        "badge": "修复",
        "description": "开启机器学习自动归纳弯曲轮廓，新果园高泛化",
        "code": "import ml_lab\n\n# 同样是弯曲果园，让机器学习从数据中自己学边界\nMODE = \"curved\"\nUSE_ML = True\n\ndef pick_apple(redness, size, packer_id):\n    return redness > 0.35 and size > 0.45\n\norchard = ml_lab.load_orchard(mode=MODE)\nml_lab.eval_apple_rule(orchard, pick_apple, use_ml=USE_ML, k=5)"
      },
      {
        "id": "leak",
        "label": "作弊字段（数据泄漏）",
        "badge": "陷阱",
        "description": "偷看旧果园打包编号考 100%，新果园直接暴跌",
        "code": "import ml_lab\n\n# 训练集里“7号质检员”专打包好果——如果偷看编号会怎样？\nMODE = \"leak\"\nUSE_ML = False\n\ndef pick_apple(redness, size, packer_id):\n    # 危险作弊：只看编号，不看苹果本身！\n    return packer_id == 7\n\norchard = ml_lab.load_orchard(mode=MODE)\nml_lab.eval_apple_rule(orchard, pick_apple, use_ml=USE_ML)"
      }
    ]
  },
  {
    "id": "ml-1-knn-sports",
    "course": "ml",
    "index": 1,
    "module": "监督学习",
    "algorithm": "K 近邻（KNN）",
    "difficulty": "入门",
    "title": "猜猜新同学是哪类运动达人",
    "subtitle": "真实 6 维班级运动偏好问卷：直击 K=1 孤岛过拟合、量纲翻车与归一化修复",
    "available": true,
    "bookChapterSlug": "math-foundations",
    "extraToolbar": "knn-data-source",
    "prompt": "每位同学有 6 维运动喜好评分（球类对抗、力量、耐力、技巧、团队配合、日常活动，1~5 分）。试着改 K 值、调整新同学评分，或开启百倍量纲观察距离为何失衡；老师登录还可直接切到本班真实冻结问卷！",
    "tryIdeas": [
      "依次点击「K=1 孤岛过拟合」和「K=5 均衡」，对比训练集与留一法验证差值",
      "依次点击「量纲翻车」和「归一化修复」，感受 1 行 NORMALIZE=True 如何救回准确率",
      "改一改 NEW_STUDENT 的 6 个打分（如把耐力改成 5），看星标和最近 K 位邻居如何变化"
    ],
    "helperLibName": "ml_lab",
    "defaultCode": "import ml_lab\n\n# 1. 调这 3 个核心参数（上方可切换载入真实班级问卷）\nK = 5              # 最近几位同学投票（试试 K=1 vs K=5）\nNORMALIZE = True   # 是否把 6 维特征归一化到 0~1\nSCALE_DAY = 1      # 改成 100 模拟“日常活动”换算成百倍步数\n\n# 2. 新同学 6 维评分（1~5分）：\n#    [球类对抗, 力量, 耐力, 技巧, 团队配合, 日常活动]\nNEW_STUDENT = [4.2, 2.4, 3.0, 2.2, 4.5, 3.2]\n\n# 3. 载入全班数据并在 6 维空间计算 KNN（2D 投影：球类 × 力量）\ndata = ml_lab.load_knn_class(scale_day=SCALE_DAY)\nml_lab.run_knn(data, k=K, normalize=NORMALIZE,\n               new_student=NEW_STUDENT, x_dim=0, y_dim=1)",
    "presets": [
      {
        "id": "k1-overfit",
        "label": "K=1 孤岛过拟合",
        "badge": "过拟合",
        "description": "自测 100% 却切出碎片孤岛，留一法泛化下降",
        "code": "import ml_lab\n\nK = 1              # 只听最近 1 个人的意见 → 极易被个别噪点带偏\nNORMALIZE = True\nSCALE_DAY = 1\n\nNEW_STUDENT = [4.2, 2.4, 3.0, 2.2, 4.5, 3.2]\n\ndata = ml_lab.load_knn_class(scale_day=SCALE_DAY)\nml_lab.run_knn(data, k=K, normalize=NORMALIZE,\n               new_student=NEW_STUDENT, x_dim=0, y_dim=1)"
      },
      {
        "id": "k5-balanced",
        "label": "K=5 均衡",
        "badge": "推荐",
        "description": "5 位近邻联合投票，边界平滑且验证分数稳定",
        "code": "import ml_lab\n\nK = 5              # 5 位近邻多数投票，兼顾平滑与准确\nNORMALIZE = True\nSCALE_DAY = 1\n\nNEW_STUDENT = [4.2, 2.4, 3.0, 2.2, 4.5, 3.2]\n\ndata = ml_lab.load_knn_class(scale_day=SCALE_DAY)\nml_lab.run_knn(data, k=K, normalize=NORMALIZE,\n               new_student=NEW_STUDENT, x_dim=0, y_dim=1)"
      },
      {
        "id": "scale-crash",
        "label": "量纲翻车",
        "badge": "翻车",
        "description": "日常活动放大 100 倍且不归一化，距离被单一维度吞噬",
        "code": "import ml_lab\n\nK = 5\nNORMALIZE = False  # 关闭归一化！观察留一法准确率如何暴跌\nSCALE_DAY = 100    # 把“日常活动”换算成百倍步数量纲\n\nNEW_STUDENT = [4.2, 2.4, 3.0, 2.2, 4.5, 3.2]\n\ndata = ml_lab.load_knn_class(scale_day=SCALE_DAY)\nml_lab.run_knn(data, k=K, normalize=NORMALIZE,\n               new_student=NEW_STUDENT, x_dim=0, y_dim=1)"
      },
      {
        "id": "scale-fix",
        "label": "归一化修复",
        "badge": "修复",
        "description": "同样百倍量纲，开启 NORMALIZE=True 瞬间拉回准确率",
        "code": "import ml_lab\n\nK = 5\nNORMALIZE = True   # 仅改这一行：Min-Max 归一化拉齐 6 维量纲\nSCALE_DAY = 100\n\nNEW_STUDENT = [4.2, 2.4, 3.0, 2.2, 4.5, 3.2]\n\ndata = ml_lab.load_knn_class(scale_day=SCALE_DAY)\nml_lab.run_knn(data, k=K, normalize=NORMALIZE,\n               new_student=NEW_STUDENT, x_dim=0, y_dim=1)"
      }
    ]
  },
  {
    "id": "ml-2-canteen-regression",
    "course": "ml",
    "index": 2,
    "module": "监督学习",
    "algorithm": "线性/多项式回归 + 梯度下降",
    "difficulty": "入门",
    "title": "预测中午食堂还要排几分钟",
    "subtitle": "亲手调学习率体验慢爬、丝滑收敛与炸飞发散，再用正则化压平高次多项式过拟合",
    "available": true,
    "bookChapterSlug": "feature-engineering",
    "prompt": "根据窗口前的排队人数预测还要等几分钟。先用 1 次直线观察梯度下降学习率 LR 从 0.001 → 0.05 → 1.2 的三种命运，再切到 8 次多项式看过拟合曲线如何被 L2 正则化一键压平。",
    "tryIdeas": [
      "依次点击「LR=0.001 慢爬」「LR=0.05 丝滑收敛」「LR=1.2 炸飞」，看 Loss 曲线形态巨变",
      "切到「高次多项式过拟合」，再把 L2_LAMBDA 从 0.0 改成 0.08 观察测试误差回落",
      "试着把 STEPS 从 60 改成 15，看迭代太少时直线停在什么位置"
    ],
    "helperLibName": "ml_lab",
    "defaultCode": "import ml_lab\n\n# 1. 调学习率与迭代步数（试试 0.001 / 0.05 / 1.2）\nLR = 0.05\nSTEPS = 60\n\n# 2. 多项式次数与 L2 正则化（DEGREE=8 看高次过拟合）\nDEGREE = 1\nL2_LAMBDA = 0.0\n\n# 3. 载入中午食堂排队记录并运行拟合\ncanteen = ml_lab.load_canteen()\nml_lab.run_regression(\n    canteen, lr=LR, steps=STEPS,\n    degree=DEGREE, l2_lambda=L2_LAMBDA\n)",
    "presets": [
      {
        "id": "lr-slow",
        "label": "LR=0.001 慢爬",
        "badge": "过小",
        "description": "步子太碎，60 步后 Loss 还停在半山腰",
        "code": "import ml_lab\n\nLR = 0.001         # 学习率太小，每步挪动微乎其微\nSTEPS = 60\nDEGREE = 1\nL2_LAMBDA = 0.0\n\ncanteen = ml_lab.load_canteen()\nml_lab.run_regression(\n    canteen, lr=LR, steps=STEPS,\n    degree=DEGREE, l2_lambda=L2_LAMBDA\n)"
      },
      {
        "id": "lr-good",
        "label": "LR=0.05 丝滑收敛",
        "badge": "推荐",
        "description": "步长恰到好处，Loss 快速下降贴合数据",
        "code": "import ml_lab\n\nLR = 0.05          # 恰到好处的学习率：丝滑跌到谷底\nSTEPS = 60\nDEGREE = 1\nL2_LAMBDA = 0.0\n\ncanteen = ml_lab.load_canteen()\nml_lab.run_regression(\n    canteen, lr=LR, steps=STEPS,\n    degree=DEGREE, l2_lambda=L2_LAMBDA\n)"
      },
      {
        "id": "lr-explode",
        "label": "LR=1.2 炸飞",
        "badge": "发散",
        "description": "步子太大跨过谷底越弹越高，梯度直接爆炸",
        "code": "import ml_lab\n\nLR = 1.2           # 学习率过大：每步反超谷底，Loss 瞬间炸飞！\nSTEPS = 60\nDEGREE = 1\nL2_LAMBDA = 0.0\n\ncanteen = ml_lab.load_canteen()\nml_lab.run_regression(\n    canteen, lr=LR, steps=STEPS,\n    degree=DEGREE, l2_lambda=L2_LAMBDA\n)"
      },
      {
        "id": "poly-overfit",
        "label": "高次多项式过拟合",
        "badge": "过拟合",
        "description": "8 次曲线硬穿每个训练噪点，新一天测试误差飙升",
        "code": "import ml_lab\n\nLR = 0.05\nSTEPS = 60\nDEGREE = 8         # 8 次多项式疯狂扭曲去迁就每个噪点\nL2_LAMBDA = 0.0    # 试试改成 0.08 启用 L2 正则化！\n\ncanteen = ml_lab.load_canteen()\nml_lab.run_regression(\n    canteen, lr=LR, steps=STEPS,\n    degree=DEGREE, l2_lambda=L2_LAMBDA\n)"
      },
      {
        "id": "poly-regularized",
        "label": "正则化压平修复",
        "badge": "修复",
        "description": "同样 8 次多项式，加 L2 正则化把扭曲曲线压平滑",
        "code": "import ml_lab\n\nLR = 0.05\nSTEPS = 60\nDEGREE = 8\nL2_LAMBDA = 0.08   # L2 正则化惩罚过大权重，立刻压平抖动！\n\ncanteen = ml_lab.load_canteen()\nml_lab.run_regression(\n    canteen, lr=LR, steps=STEPS,\n    degree=DEGREE, l2_lambda=L2_LAMBDA\n)"
      }
    ]
  },
  {
    "id": "ml-3-medical-eval",
    "course": "ml",
    "index": 3,
    "module": "监督学习",
    "algorithm": "逻辑回归 + 模型评估",
    "difficulty": "进阶",
    "title": "体检初筛：95% 准确率为何漏诊",
    "subtitle": "一键对比全猜健康 / 阈值 0.5 / 防漏诊 0.25 / 防误报 0.8，联动 2×2 混淆矩阵与 P/R/F1",
    "available": false,
    "plannedPhase": "第 2 期",
    "bookChapterSlug": "ensemble-learning",
    "prompt": "第 2 期上线：拆解不平衡样本下准确率陷阱，动手调概率阈值观察召回率与精确率的跷跷板。",
    "tryIdeas": [],
    "helperLibName": "ml_lab",
    "defaultCode": "",
    "presets": []
  },
  {
    "id": "ml-4-naive-bayes-sms",
    "course": "ml",
    "index": 4,
    "module": "监督学习",
    "algorithm": "朴素贝叶斯",
    "difficulty": "入门",
    "title": "校园反诈短信防火墙",
    "subtitle": "自由改短信内容实时拆解逐词红绿嫌疑条，亲眼见证生词零概率翻车与拉普拉斯平滑修复",
    "available": true,
    "bookChapterSlug": "python-data-stack",
    "prompt": "朴素贝叶斯通过统计每个词在诈骗/正常短信中出现的频率来打分。先看典型诈骗短信的逐词红绿嫌疑条，再试试混入语料未见生词并把 ALPHA 设为 0，亲眼见证“零概率连乘翻车”与拉普拉斯平滑的威力！",
    "tryIdeas": [
      "依次点击「生词零概率翻车（ALPHA=0）」与「拉普拉斯平滑修复（ALPHA=1）」，看 1 行改动救回防火墙",
      "自由修改 TEST_SMS（例如把“图书馆”和“验证码”混在同一条短信里），看红绿词条如何拔河",
      "尝试输入一条你自己编的校园通知短信，检查是否会被误杀"
    ],
    "helperLibName": "ml_lab",
    "defaultCode": "import ml_lab\n\n# 1. 自由修改要检测的校园短信（支持任意中英文）\nTEST_SMS = \"恭喜同学中奖五千元，请点击链接填写银行卡和验证码限时领取\"\n\n# 2. 拉普拉斯平滑系数（改成 0.0 看看遇到生词会怎样！）\nALPHA = 1.0\n\n# 3. 训练朴素贝叶斯防火墙，右侧拆解每个词的红绿嫌疑\ncorpus = ml_lab.load_sms_corpus()\nml_lab.run_naive_bayes(\n    corpus,\n    test_sms=TEST_SMS,\n    alpha=ALPHA,\n)",
    "presets": [
      {
        "id": "spam-breakdown",
        "label": "诈骗短信拆解",
        "badge": "拦截",
        "description": "典型校园中奖诈骗，逐词红条累加精准拦截",
        "code": "import ml_lab\n\nTEST_SMS = \"恭喜同学中奖五千元，请点击链接填写银行卡和验证码限时领取\"\nALPHA = 1.0\n\ncorpus = ml_lab.load_sms_corpus()\nml_lab.run_naive_bayes(\n    corpus,\n    test_sms=TEST_SMS,\n    alpha=ALPHA,\n)"
      },
      {
        "id": "zero-prob-crash",
        "label": "生词零概率翻车（ALPHA=0）",
        "badge": "翻车",
        "description": "含训练语料未见的“校庆福袋”，ALPHA=0 导致连乘归零瘫痪",
        "code": "import ml_lab\n\n# 短信混入了训练库没见过的生词“校庆福袋”\nTEST_SMS = \"助学金校庆福袋限时领取，点击链接填写银行卡验证码\"\nALPHA = 0.0   # 关闭平滑：一个生词 P=0 把整条高危短信的证据全乘成 0！\n\ncorpus = ml_lab.load_sms_corpus()\nml_lab.run_naive_bayes(\n    corpus,\n    test_sms=TEST_SMS,\n    alpha=ALPHA,\n)"
      },
      {
        "id": "laplace-fix",
        "label": "拉普拉斯平滑修复（ALPHA=1）",
        "badge": "修复",
        "description": "同一条生词诈骗短信，ALPHA=1.0 平滑后立刻精准拦截",
        "code": "import ml_lab\n\n# 同一条含生词“校庆福袋”的诈骗短信\nTEST_SMS = \"助学金校庆福袋限时领取，点击链接填写银行卡验证码\"\nALPHA = 1.0   # 仅改这一行：拉普拉斯平滑消除零概率，精准拦截！\n\ncorpus = ml_lab.load_sms_corpus()\nml_lab.run_naive_bayes(\n    corpus,\n    test_sms=TEST_SMS,\n    alpha=ALPHA,\n)"
      },
      {
        "id": "normal-notice",
        "label": "正常校园通知",
        "badge": "放行",
        "description": "教务处与图书馆正常通知，绿条占优安全放行",
        "code": "import ml_lab\n\nTEST_SMS = \"教务处通知：明天晚自习在实验室答疑物理作业，顺便把图书馆的书归还\"\nALPHA = 1.0\n\ncorpus = ml_lab.load_sms_corpus()\nml_lab.run_naive_bayes(\n    corpus,\n    test_sms=TEST_SMS,\n    alpha=ALPHA,\n)"
      }
    ]
  },
  {
    "id": "ml-5-tree-ensemble",
    "course": "ml",
    "index": 5,
    "module": "监督学习",
    "algorithm": "决策树 & 集成学习",
    "difficulty": "进阶",
    "title": "挑一颗好西瓜：单树 → 森林 → 接力",
    "subtitle": "对比浅树欠拟合、深树过拟合、随机森林并行投票与梯度提升残差接力",
    "available": false,
    "plannedPhase": "第 2 期",
    "bookChapterSlug": "data-cleaning",
    "prompt": "第 2 期上线。",
    "tryIdeas": [],
    "helperLibName": "ml_lab",
    "defaultCode": "",
    "presets": []
  },
  {
    "id": "ml-6-svm-kernel",
    "course": "ml",
    "index": 6,
    "module": "监督学习",
    "algorithm": "支持向量机（SVM）",
    "difficulty": "拓展",
    "title": "最宽安全隔离带 & 1 行破同心圆",
    "subtitle": "调惩罚系数 C 观察宽窄马路，亲手加 1 行 x*x + y*y 升维破解同心圆",
    "available": false,
    "plannedPhase": "第 2 期",
    "bookChapterSlug": "unsupervised-learning",
    "prompt": "第 2 期上线。",
    "tryIdeas": [],
    "helperLibName": "ml_lab",
    "defaultCode": "",
    "presets": []
  },
  {
    "id": "ml-7-kmeans-dbscan",
    "course": "ml",
    "index": 7,
    "module": "无监督学习",
    "algorithm": "K-Means（+ DBSCAN）",
    "difficulty": "入门",
    "title": "给校园风景照提 5 色主题色卡",
    "subtitle": "用 K-Means 重绘校园色卡，再看月牙数据 K-Means 翻车 vs DBSCAN 秒杀",
    "available": false,
    "plannedPhase": "第 2 期",
    "bookChapterSlug": "deep-learning",
    "prompt": "第 2 期上线。",
    "tryIdeas": [],
    "helperLibName": "ml_lab",
    "defaultCode": "",
    "presets": []
  },
  {
    "id": "ml-8-pca-projection",
    "course": "ml",
    "index": 8,
    "module": "无监督学习",
    "algorithm": "PCA 主成分降维",
    "difficulty": "拓展",
    "title": "最佳拍照角度：6 维班级数据画进 2D",
    "subtitle": "把情景 1 的 6 维班级运动问卷压缩投影成 2D 全班星图，首尾呼应",
    "available": false,
    "plannedPhase": "第 2 期",
    "bookChapterSlug": "nlp",
    "prompt": "第 2 期上线。",
    "tryIdeas": [],
    "helperLibName": "ml_lab",
    "defaultCode": "",
    "presets": []
  },
  {
    "id": "ml-9-qlearning-maze",
    "course": "ml",
    "index": 9,
    "module": "强化学习",
    "algorithm": "Q-Learning 强化学习",
    "difficulty": "进阶",
    "title": "迷宫寻宝：从乱撞陷阱到走捷径",
    "subtitle": "调探索率 ε 与折扣因子 γ，看小人摸索出最优策略箭头路径",
    "available": false,
    "plannedPhase": "第 2 期",
    "bookChapterSlug": "computer-vision",
    "prompt": "第 2 期上线。",
    "tryIdeas": [],
    "helperLibName": "ml_lab",
    "defaultCode": "",
    "presets": []
  },
  {
    "id": "ml-10-collab-filtering",
    "course": "ml",
    "index": 10,
    "module": "经典应用",
    "algorithm": "协同过滤推荐系统",
    "difficulty": "入门",
    "title": "猜你喜欢：按兴趣找“灵魂搭子”",
    "subtitle": "直接在代码里改自己的评分向量，右侧推荐榜实时刷新",
    "available": false,
    "plannedPhase": "第 2 期",
    "bookChapterSlug": "overview",
    "prompt": "第 2 期上线。",
    "tryIdeas": [],
    "helperLibName": "ml_lab",
    "defaultCode": "",
    "presets": []
  },
  {
    "id": "ml-11-algorithm-arena",
    "course": "ml",
    "index": 11,
    "module": "终章",
    "algorithm": "典型算法竞技场",
    "difficulty": "收官",
    "title": "没有永远第一的算法：同场 PK",
    "subtitle": "在 5 种性格数据上勾选多算法同屏真跑，对比准确率、F1 与决策边界",
    "available": false,
    "plannedPhase": "第 2 期",
    "bookChapterSlug": "ensemble-learning",
    "prompt": "第 2 期上线。",
    "tryIdeas": [],
    "helperLibName": "ml_lab",
    "defaultCode": "",
    "presets": []
  }
];
