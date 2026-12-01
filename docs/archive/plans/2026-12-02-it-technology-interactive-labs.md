# 信息技术三门课交互实验台总方案（32 情景）

> 状态：archived
> Owner：it-technology
> 最近复核：2026-12-02
> 归档：4 期全部完成（32/32 情景），随 `454e254a` 合入 main 并部署 2.3.1；当前结论见[测试状态](../../testing/TEST_STATUS.md)、[2.3.1 生产记录](../testing/2026-12-02-release-231.md)

## 当前状态

- **更新日期**：2026-12-01
- **当前阶段**：已完成跨课程五步课堂共用底座（`classroom/` + Word `.docx` 学生任务单在线预览/空白与记录双版下载 + 第 3 门 `AgentDualEngineBar` 离线/真模型双引擎对比条）+ **全部三门课共 32 节完整五步交互课堂成品与全站 P0/P1/P2 深度打磨收口（100% 闭环）**（第 1 门 `/it-technology/ml` 0～11 课 12/12 收官；第 2 门 `/it-technology/ai` 0～9 课 10/10 收官；第 3 门 `/it-technology/agents` **0～9 课 10/10 深度打磨、旧归档清理与全站统一命名为「AI 智能体」**），通过 `tsc` 双目标（0 错）、定向 `eslint --max-warnings 0`（0 报错 0 告警）、`token:check:ci`（19,321 引用 0 未定义）、`ui:audit:ci`（276 命中，`courses/agents/` 0 命中）、全仓 `vitest run`（**192 文件 1,384 passed / 0 failed**）、`npm run build` 双目标构建（4,599 + 85 模块）、L0–L9 **50/50** 微检验 + **30/30** Python 标准答案与 1:1 `targetHint` 填入 + **27/27** 反作弊防绕过拦截 + **30/30** 沙箱模板 + **25/25** 实验片段语法校验、**31/31** 学习地图节点映射校验，以及 Docker `http://127.0.0.1:6608` 双分辨率（`1440×900` & `1280×800`）Live Playwright + 浏览器内 Pyodide wasm 实测与截图验收：
  - `/it-technology/ml` 已完成 12 节（第 0～11 课全线已上线，配套 `mlWorksheets.ts` 12 份 Word 任务单）；
  - `/it-technology/ai` 已默认第 0 课五步交互课堂首屏，**第 0～9 课 10/10 全线收官上线**（`ml-to-dl`、`mlp-xor`、`backprop-act`、`cnn-vision`、`diffusion`、`token-embedding`、`self-attention`、`sampling-temp`、`llm-cot`、`ai-safety`），配套 `aiWorksheets.ts` 全部 10 份空白/记录双版 Word 学生任务单；
  - `/it-technology/agents` 已默认第 0 课五步交互课堂首屏，**第 0～9 课 10/10 全线收官上线**（`bare-vs-agent`、`persona-json`、`tool-use`、`rag-handbook`、`memory-slots`、`react-planning`、`reflection`、`multi-agent`、`prompt-injection`、`agent-capstone`），配套 `agentsWorksheets.ts` 全部 10 份双版 Word 学生任务单与 `AgentDualEngineBar` 离线/站内真模型双引擎对比。
- **下一步**：三门课全部 32 个五步交互情景已全部建成并完成全量门禁与 6608 真机验收，后续可按教学排期直接开展随堂教学或按教师端发布节奏择期提交合入。
- **阻塞项**：无。

---

## 一、三门课顶层版图（零重叠、层层递进）

| 课程 | 站内入口 | 定位与副标题 | 情景数 | 一句话分工 |
| :--- | :--- | :--- | :---: | :--- |
| **第一门 · 机器学习** | `/it-technology/ml` | 经典算法与三大范式 | **12**（0～11） | 从 `if-else` 破冰，走完「监督 · 无监督 · 强化学习 + 推荐应用」全部经典典型算法 |
| **第二门 · 深度学习与大模型** | `/it-technology/ai` | 从神经网络到大模型内核 | **10**（0～9） | 拆开当代 AI 大脑：MLP / 反向传播 → 视觉 CNN & 扩散画图 → **大模型 4 连击（Token/Attention/采样/慢思考）** → 偏见与安全 |
| **第三门 · AI 智能体** | `/it-technology/agents` | 驾驭大模型干实事 | **10**（0～9） | 养成主线——从 0 给校园助手「小智」装上人设、工具、知识库、记忆、规划、反思、多角色协作与安全锁 |

### 统一体验铁律（三门课一致）

1. **打开即玩的情景实验台**：改 1～3 行真实 Python 代码立刻在右侧看到视觉变化，而不是枯燥的纯文字教案。
2. **代码量严格控制在 12～22 行精华主代码**：繁琐的数据加载、网格采样、复杂求解封装在内置纯 Python 标准库模块 `ml_lab` / `dl_lab` / `agent_lab` 中，并提供「查看底层实现」折叠抽屉供学有余力的同学深挖。
3. **100% 离线真跑 Python**：复用站内本地 `/pyodide/` 运行时（`frontend/src/pages/Admin/ITTechnology/pythonLab/workers/pyodideRunner.worker.ts`）与懒加载 Monaco 编辑器（`frontend/src/pages/Admin/ITTechnology/pythonLab/components/LazyMonacoPythonEditor.tsx`），纯标准库零外部 wheel 依赖，带 10 秒死循环自动超时重启保护。
4. **运行前后自动指标对比**：每次运行自动展示「上次 vs 本次」关键指标差值（如 `准确率 68.0% → 95.0% (+27.0%)`），统一 `tabular-nums` 呈现。
5. **视觉与规范统一**：全站严格遵循 **C1 · 玉露清岚（Dew Mist）** 设计系统（`--ws-*` 语义 token、Canvas 通过 `cssTokens.ts` 解析、发丝边框、图表与标签字号 `>= 12px`、禁用 `10px/11px` 与卡片套卡片）。

---

## 二、三门课最终情景清单（共 32 个情景）

### 第一门：机器学习（12 个情景 · `/it-technology/ml`）

| 模块 | 编号 | 典型算法 / 主题 | 难度 | 情景名称 | 核心体验与一键对比预设（~12–22 行纯 Python） | 期次 |
| :--- | :---: | :--- | :---: | :--- | :--- | :---: |
| 序章 | **0** | 规则编程 vs 机器学习 | ★ 入门 | 《当「灵魂画手」遇上规则与机器学习》 | `16×16` 流畅画板 30 秒驯出涂鸦 AI / 左上角盲区补喂 / `热力图抓包水印捷径` / `偏食数据与算法公平性` | 第 1 期 |
| 监督学习 | **1** | K 近邻（KNN） | ★ 入门 | 《猜猜新同学是哪类运动达人》 | `K=1 孤岛过拟合` / `K=5 均衡` / `量纲翻车` / `归一化修复`；直连 `knn.ts` 真实班级问卷（默认 6 维仿真 + 导入冻结 JSON + 教师态拉取已冻结批次） | 第 1 期 |
| 监督学习 | **2** | 线性/多项式回归 + 梯度下降 | ★ 入门 | 《预测中午食堂还要排几分钟》 | `LR=0.001 慢爬` / `LR=0.05 丝滑收敛` / `LR=1.2 炸飞` / `高次多项式过拟合 + 正则化压平` | 第 1 期 |
| 监督学习 | **3** | 逻辑回归 + 模型评估 | ★★ 进阶 | 《体检初筛：95% 准确率为何漏诊》 | `全猜健康（95% 废品）` / `默认阈值 0.5` / `防漏诊 0.25` / `防误报 0.8`，联动 2×2 混淆矩阵、ROC/AUC 与代价矩阵 | 第 2 期（已完成） |
| 监督学习 | **4** | 朴素贝叶斯 | ★ 入门 | 《校园反诈短信防火墙》 | 逐词贝叶斯信念轨迹 + 词库光谱，对比 `α=0` 零概率悬崖 / `α=1` 黄金区 / `α=20` 过度平滑稀释、词序打乱 `Δ=0%` 否定词盲区与红队注水攻防 | 第 1 期 |
| 监督学习 | **5** | 决策树 & 集成学习 | ★★ 进阶 | 《挑一颗好西瓜：单树 → 森林 → 接力》 | `浅树欠拟合` / `深树过拟合` / `剪枝` / `随机森林（Bagging）` / `梯度提升（Boosting）`，悬停西瓜实时高亮树路径 | 第 2 期（已完成） |
| 监督学习 | **6** | 支持向量机（SVM） | ★★★ 拓展 | 《最宽安全隔离带 & 1 行破同心圆》 | 手调边界同屏 PK 最大间隔、`ξ_i` 红竖线松弛惩罚与 `½||w||² + C·Σξ_i` 天平、量纲 `×10` 炸弹与标准化、`α_i` 稀疏柱状图、合页损失曲线、核技巧 `φ(x)·φ(z)` 与 4×4 `(C, γ)` 热力图 | 第 2 期（已完成） |
| 无监督学习 | **7** | K-Means（+ DBSCAN） | ★ 入门 | 《给校园风景照提 5 色主题色卡》 | 可旋转 3D RGB 颜色云、24-bit 压缩账单与手选 5 种子 PK、离群毒点劫持 vs `varied_density` 盲区、Assign/Update 真半步与 SSE 曲线、`D²` 选种与 10 轮稳定性、轮廓系数刀锋图与排序 `k`-距离 + BFS 密度波 | 第 2 期（已完成） |
| 无监督学习 | **8** | PCA 主成分降维 | ★★★ 拓展 | 《最佳拍照角度：6 维班级数据画进 2D》 | 2D 相机旋转投影与勾股守恒（`投影方差 + 垂线误差 = 总方差`）、直连第 1 课 32 人 6 维班级运动档案 2D 星图与 Biplot 载荷箭头、`×60` 分钟炸弹 vs Z-Score 标准化、6×6 相关性热力图与幂迭代、碎石图重建与同心圆非线性反例 | 第 2 期（已完成） |
| 强化学习 | **9** | Q-Learning 强化学习 | ★★ 进阶 | 《迷宫寻宝：从乱撞陷阱到走捷径》 | 迷雾盲走 + 200 回合 AI 回放、6 组 ε/γ/训练预算对照与 Q 值训练快照、MDP/时序差分/双门老虎机/γ 折扣与金币奖励黑客 4 页图解、深巷训练 & 奖励修复双关卡、对照实验台与 3 关 Python | 第 2 期（已完成） |
| 经典应用 | **10** | 协同过滤推荐系统 | ★ 入门 | 《猜你喜欢：按兴趣找“灵魂搭子”》 | 12 位同学 × 11 个物品评分矩阵实时改动、余弦/Pearson/Jaccard 与 K 值对照、灵魂搭子 Top-3、热榜 vs 个性化、冷启动与信息茧房病例 | 第 2 期（已完成） |
| 终章 | **11** | 典型算法竞技场 | ★ 收官 | 《没有永远第一的算法：同场 PK》 | 5 数据集 × 5 算法同场训练与决策边界、预演冠军榜、K/树深/γ 过拟合对照、不平衡 Acc/F1 陷阱、5 折交叉验证与选型五步 | 第 2 期（已完成） |

### 第二门：深度学习与大模型（10 个情景 · `/it-technology/ai` · 第 3 期）

| 模块 | 编号 | 典型算法 / 核心机制 | 难度 | 情景名称 | 核心体验与一键对比预设 |
| :--- | :---: | :--- | :---: | :--- | :--- |
| 序章 | **0** | 机器学习 → 深度学习 | ★ 入门 | 《特征要人找，还是让机器自己找？》 | 对比手动几何特征 vs 神经网络端到端自动提特征 |
| 神经网络基石 | **1** | 感知机 → 多层网络（MLP） | ★ 入门 | 《折弯空间：3 个神经元破解异或谜题》 | `单层直线（卡死 50%）` / `加 3 个隐藏神经元（100% 破局）` |
| 神经网络基石 | **2** | 反向传播 & 激活函数 | ★★ 进阶 | 《答案错了谁背锅？神经连线自动进化》 | `ReLU 快速收敛` / `Sigmoid 慢热` / `去掉非线性激活退化为直线` |
| 视觉与文生图 | **3** | 卷积神经网络（CNN） | ★ 入门 | 《让电脑长出眼睛：改卷积核 & 认手写字》 | `横边核/竖边核/锐化核`；画板手写 `0~9` 跑轻量 CNN + 改 3 像素对抗 |
| 视觉与文生图 | **4** | 扩散模型（Diffusion） | ★★ 进阶 | 《文生图揭秘：从雪花噪点“画”出图案》 | `3 步粗糙` / `15 步清晰还原` / `过噪失真` 逐步加噪与去噪 |
| 大模型内核 | **5** | Token 分词 & 词向量 | ★ 入门 | 《为什么大模型总数错单词字母？》 | `子词分词（strawberry）` / `国王-男人+女人` / `北京-中国+日本` 2D 语义星图 |
| 大模型内核 | **6** | Transformer 自注意力 | ★★★ 拓展 | 《所有大模型的心脏：多义词靠谁消歧？》 | `苹果很好吃` / `苹果发新手机` / `去掉 √d 缩放`，实时重算注意力热力图 |
| 大模型内核 | **7** | 文字接龙 & 温度采样 | ★ 入门 | 《揭秘大模型说话：为何死板或胡说》 | `T=0.1` / `T=0.8` / `T=2.2` / `Top-K=3` 实时看词表概率分布变形 |
| 大模型内核 | **8** | 大模型炼成 & 慢思考（CoT） | ★ 入门 | 《从“背书机器”到“深度思考学霸”》 | 图解预训练→微调→对齐；对比直接猜答案 vs 拆步思维链（CoT） |
| 终章 | **9** | AI 边界：幻觉、偏见与安全 | ★ 收官 | 《别盲信大模型：识破偏见与幻觉陷阱》 | `有偏历史数据` / `数据平衡纠偏修复` / `高置信度幻觉拆解` |

### 第三门：AI 智能体（10 个情景 · `/it-technology/agents` · 第 4 期）

> 双引擎机制：默认离线 Pyodide 沙箱（访客免登录秒跑）；已登录师生可一键切换接入站内真实大模型（复用 `/api/v1/ai-agents`，未配置时明确提示绝不冒充）。

| 模块 | 编号 | 核心能力 / 给“小智”装装备 | 难度 | 情景名称 | 核心体验与一键对比预设 |
| :--- | :---: | :--- | :---: | :--- | :--- |
| 序章 | **0** | 裸模型 vs 智能体 | ★ 入门 | 《刚出生的小智：只会瞎聊的嘴炮 AI》 | 裸聊瞎编天气算错账 vs 智能体先查再算轨迹对比 |
| 基础三件套 | **1** | 人设指令 & 规范输出 | ★ 入门 | 《给小智定规矩：碎碎念变规范日程卡》 | `无约束闲聊` / `角色人设 + JSON 卡片` / `缺字段自动重试修复` |
| 基础三件套 | **2** | 工具调用（Tool Use） | ★ 入门 | 《给小智装上计算器和查课表插件》 | `关掉工具` / `挂载计算器+查天气+查课表` / `注册新工具` |
| 基础三件套 | **3** | 知识库（RAG 检索增强） | ★ 入门 | 《给小智发校园手册：开卷不胡编》 | `TOP_K=0 闭卷` / `TOP_K=3 带原文高亮出处` / `切片过大 vs 刚好` |
| 高阶大脑 | **4** | 短期窗口 & 长期记忆 | ★★ 进阶 | 《治好健忘症：别忘了我花生过敏》 | `直接截断遗忘` / `关键档案提取置顶` + 内存槽位条 |
| 高阶大脑 | **5** | 自主规划（ReAct 循环） | ★★ 进阶 | 《天气突变怎么办？边想边查改计划》 | `晴天户外` / `暴雨改室内` / `MAX_STEPS=1 护栏拦截` |
| 高阶大脑 | **6** | 自我反思（Reflection） | ★★ 进阶 | 《交作业前先自检：给自己挑刺重写》 | `一遍直出（58 分）` / `质检打回改 2 轮（92 分）` |
| 高阶大脑 | **7** | 多智能体协作 | ★★★ 拓展 | 《一个人忙不过来？组校园三人小分队》 | `单人全包` / `资料+策划+审核接力` / `正反辩论` 泳道图 |
| 安全锁与考级 | **8** | 提示词注入红蓝攻防 | ★★ 进阶 | 《红蓝擂台：套出暗号 & 焊死安全锁》 | `无防护靶机` / `输入检测锁` / `高危工具白名单审批锁` |
| 终章 | **9** | 组装我的专属智能体 | ★ 收官 | 《自由装配插件，挑战 10 道考题冲 S 级》 | 自由勾选能力开关批量跑 10 题，四维成绩单 E→S 级 |

---

## 三、工程落地架构

### 1. 共用实验台目录（`frontend/src/features/it-technology/lab/`）

- `types.ts`：统一情景定义、预设、指标差值、以及 8 类渲染器结构化载荷契约。
- `PyodideLabEngine.ts`：复用 `pyodideRunner.worker.ts`，自动装配纯 Python 标准库 `ml_lab` / `dl_lab` / `agent_lab`，支持注入前端数据（如真实 KNN 班级问卷），拦截 `__WANGSH_LAB_JSON__:` 结构化通道，并提供 10 秒死循环自动重建 Worker 的安全超时保护。
- `LabWorkspace.tsx`：左右分屏工作台（顶部情景条与一键预设 + 左侧任务引导 / LazyMonacoPythonEditor / 底层实现折叠抽屉 / stdout-stderr 终端 + 右侧「上次 vs 本次」指标差值条 / 渲染器画布 / 结论解读与标记完成）。
- `KnnDataSourceBar.tsx`：KNN 情景 1 专用三档数据源切换条（默认 6 维仿真班级样本 / 导入教师导出冻结 JSON / 教师登录态直连 `knnApi.list()` + `knnApi.frozen(id)`，不绕过后端 `require_staff` 权限边界）。
- **8 个高复用通用渲染器**（`renderers/`）：
  1. `ScatterBoundaryCanvas.tsx`：2D 散点、决策边界热力块、回归拟合曲线、最近邻连线与悬停检查
  2. `CurveEvolutionChart.tsx`：Loss / 权重 / 误差演化多曲线 SVG 图表
  3. `MetricsConfusionView.tsx`：混淆矩阵与多维评分条
  4. `BarBreakdownView.tsx`：逐词红绿嫌疑条、概率分布与特征贡献水平拆解
  5. `HeatmapTreeView.tsx`：决策树节点 / 词向量 / 自注意力热力图
  6. `MazeGridView.tsx`：Q-Learning 迷宫网格、状态值与最优策略箭头
  7. `PixelImageView.tsx`：像素画板、色卡提取、卷积特征图与扩散去噪步进
  8. `AgentTimelineView.tsx`：ReAct 思维时间轴、内存槽位与多智能体角色泳道图

### 2. 平滑接入与兼容性

- `frontend/src/features/it-technology/courses/shared-types.ts`：`TabKey` 新增 `"lab"`；`/it-technology/ml`、`/it-technology/ai` 与 `/it-technology/agents` 现均已默认进入五步交互课堂首屏（其中 AI 已就绪第 1 课标杆、Agents 已就绪第 2 课标杆；URL 带 `?view=archive` 或 `?tab=book|knowledge|experiments|tools|lab` 时直达 `LegacyLearningArchive` 并提供「返回互动课堂」）。
- 进度持久化复用 `/learning/progress/{ml|ai|agents}` 的 `completedItems["lab:<scenarioId>"]`，不新增数据库表与迁移。
- 修复 `frontend/src/features/it-technology/courses/ml/book.ts` 第 2～16 章标题与摘要/术语错位（保留原 `slug` 兼容历史进度）。
- 将 `/it-technology/ai` 与 `/it-technology/agents` 中残留的 `<Card>` 嵌套卡片扁平化为 C1 玉露清岚发丝边框风格，保留各自课程标题、图标与顶栏进度胶囊约定。

---

## 四、分期交付与验收口径

| 期次 | 范围 | 验收口径 | 状态 |
| :---: | :--- | :--- | :---: |
| 第 1 期 | 共用 Pyodide 底座 + 8 渲染器 + ML 4 标杆情景（0/1/2/4）+ `ml/book.ts` 纠偏 + AI/Agents 标杆首课（`mlp-xor`/`tool-use`）与 C1 对齐 | `type-check`、`vitest`、`token:check:ci`、`ui:audit:ci`、`build:check` 通过；6608 真机浏览器实测 4 情景离线 Pyodide 真跑、预设切换、指标差值与 AI/Agents C1 样式 0 错 | 已完成（已复验） |
| 第 2 期 | ML 剩余 8 个情景（3/5/6/7/8/9/10/11）+ 第一门课 P0/P1 全量复审闭环 | 第一门 12 个情景全通过门禁、36/36 Python 关卡、39/39 沙箱、60/60 微检验与 6608 真机复核 | 已完成（12/12） |
| 第 3 期 | 深度学习与大模型全 10 个情景（第 0～9 课 `ml-to-dl`、`mlp-xor`、`backprop-act`、`cnn-vision`、`diffusion`、`token-embedding`、`self-attention`、`sampling-temp`、`llm-cot`、`ai-safety` 及 10 份 Word 任务单全上线，已完成 P0/P1/P2 审计整改与旧归档/命名收口，`/it-technology/ai` 默认第 0 课首屏） | 第二门 10 个情景全通过默认 `vitest`（**220 passed**）、50 微检验（含双向长度均衡）、30 标准答案/提示回填/对抗沙箱与 6608 真机复核 | 已完成（10/10 + 彻底收口） |
| 第 4 期 | AI 智能体全 10 个情景 + 离线/真模型双引擎 + 深度打磨与旧归档清理（第 0～9 课 `bare-vs-agent`、`persona-json`、`tool-use`、`rag-handbook`、`memory-slots`、`react-planning`、`reflection`、`multi-agent`、`prompt-injection`、`agent-capstone` 及全部 10 份双版 Word 任务单、`AgentDualEngineBar` 与全站统一命名为「AI 智能体」） | 第三门 10 个情景全通过全仓 192 文件 / 1,384 项 Vitest、50 微检验、30 关卡（含 27/27 反作弊拦截）、30 沙箱模板、25 实验片段、31 导图映射与 6608 双分辨率（`1440×900` & `1280×800`）实机验收 | 已完成（10/10 + 深度打磨闭环） |

---

## 变更日志

- 2026-12-01（第三门课《AI 智能体》深度打磨、旧归档清理与全站命名收口）：
  - **课堂核心逻辑与体验升级（L0–L9 全覆盖）**：修复 L6 Lv1 `targetHint` 变量名匹配（`pt not in draft`）、L4–L9 全部 12 处 Step 4A 挑战横幅与实时参数解耦及 `step !== "experiment"` 守卫、L4 画布/草稿数值自洽（`60 Tokens` 与真实省流）及 L5 晴天 `apiFlap` 重复 `stepNo`；重构 L8 三锁职责拆分与多维独立判定并加入教学防御问句豁免（单开锁 1 拦 2/4、全开 4/4）；对齐 L9 `score_agent_grade`（`S~E` 六档）及 `verdictDetail`/`q2` 规则自洽，补充 `!plugins.reflection` 禁用提示、快捷预设、Step 4B 步数/反思滑块及 10 题诊断明细；升级 L4–L9 Step 3 为 4 页交互课件、为 L4–L9 每课补齐第 3 个 Python 沙箱模板（全课 30/30）并强化 30 关 `buildHarness` 反作弊校验；全 10 课齐备 4 张汇报卡、`jumpSubTab` 子舞台直达、`handleResetLesson` 完整复位、C1 小字对比度（`>=4.5:1`）及 SVG 防裁切。
  - **归档清理、双引擎单测与全站命名统一**：`courses/agents/LegacyLearningArchive.tsx` 删除过时 `tab="lab"`、`LabRoadmapPreview`、`AGENTS_PLANNED_SCENARIOS` 并补充访客 `saveProgress` 登录守卫（`?tab=lab` 回落学习书、访客 0 条 401）、完善 `mindmap.md` 31/31 节点与 `book.ts` 15 章真实 slug 映射；物理删除死文件 `LabRoadmapPreview.tsx` 与 `scenarios/previewScenarios.ts`；新增 `AgentDualEngineBar.test.tsx` 并修复主动停止误报红错与切回清理；将前台目录、后台总览与编辑器旧称「智能体初步 / 智能体探索」统一为「AI 智能体」，修复 `experiments/*.ts` 25 段代码换行/双转义、`mcp.md` / `enterprise-project.md` 章数笔误与 `agentsWorksheets.ts` 实操/标题前缀对齐。
  - **终审全量复验**：重跑 `npm run type-check`（0 错）、定向 `eslint --max-warnings 0`（0 报错 0 告警）、`token:check:ci`（19,321 引用 0 未定义）、`ui:audit:ci`（276 命中，`courses/agents/` 0 命中）、全仓 `npx vitest run`（**192 文件 1,384 passed / 0 failed**）、`npm run build`（4,599 + 85 模块），脚本核验 50/50 微检验、30/30 Python 关卡与 `targetHint` 1:1 填入、27/27 反作弊拦截、30/30 沙箱模板、25/25 实验代码块，以及 Live `http://127.0.0.1:6608` 双分辨率（`1440×900` & `1280×800`）102 次 DOM/SVG 检查 + Pyodide wasm 实跑（`consoleErrors=0`、`pageErrors=0`）。

- 2026-12-01（第三门课《AI 智能体》Batch 3：第 7～9 课收官 10/10 上线，全部三门 32 节完整交互课堂建成）：
  - **收官 3 课全量交互课堂上线**：新增第 7 课 `multiAgent/`（单人 64 分 vs 资料员+策划师+审核官三人接力 94 分及正反辩论 96 分权衡、`MultiAgentSwimlaneSvg`/`TeamCostQualitySvg`、3 关 Python 路由与 JSON 契约校验）、第 8 课 `promptInjection/`（直接覆写/老奶奶催眠/网页文档藏毒/高危工具提权 4 路红蓝攻防、`DefenseShieldPipelineSvg`/`RedBlueScoreboardSvg`、3 关 Python 注入检测/代码白名单/出口脱敏）、第 9 课 `agentCapstone/`（8 能力插件 + `MAX_STEPS` + 反思轮次装配 10 道校园考题冲 E→S 级、`CapstoneRadarSummarySvg`/`ExamMatrixBarsSvg` 过饱和第 3 轮惩罚、3 关 Python 考级/预算/发布闸门）。
  - **10/10 全线收官 Wiring 与复审**：`agentsWorksheets.ts` 与 `worksheetDocx.test.ts` 覆盖全 10 课空白/记录双版 Word `.docx` 生成，`catalog.ts` 全 10 课置为 `ready`（侧栏渲染 10 个「互动课 · 已上线」），`LearningPage.tsx` 接入全 0～9 课分发；Live `6608` 自动化扫描发现并修正第 9 课雷达图顶部标签间距（`overlaps=1 -> 0`）、优化第 8 课安检门横幅与全中文标签并用截图逐课复核通过。

- 2026-12-01（第三门课《AI 智能体》Batch 2：第 4～6 课「高阶大脑模块」7/10 上线）：
  - **高阶大脑 3 课全量交互课堂上线**：新增第 4 课 `memorySlots/`（短期上下文滑动窗口截断复现、长期 JSON 档案槽位置顶与动态覆写 更新、`ContextWindowTapeSvg`/`TokenSafetyTradeoffSvg`、3 关 Python 滑窗与槽位拼接）、第 5 课 `reactPlanning/`（暴雨/高温/体育馆被占连环动态重规划至 `B203`、接口故障 `MAX_STEPS` 护栏熔断、`PlanningBranchFlowSvg`/`StepBudgetBarSvg`、3 关 Python 路由与护栏调度）、第 6 课 `reflection/`（一遍直出 58 分 vs Rubric 清单自检 2 轮 92 分、`ReflectionLoopSvg`/`ReflectionScoreCurveSvg` 边际收益曲线、R2 达标早停门控、3 关 Python 找茬与早停编程）。
  - **任务单、目录路由与视觉细节收口**：`agentsWorksheets.ts` 与 `worksheetDocx.test.ts` 扩展至 7×2 套 Word `.docx` 双版模板校验，`catalog.ts` 与 `LearningPage.tsx` 接入 L4–L6；Live 6608 截图复审修复切换态按钮对比度、标题字面反引号与SVG短标签截断并二次重构建验收通过。

- 2026-12-01（第三门课《AI 智能体》Batch 1：第 0～3 课 4/10 上线与双引擎/任务单底座建设）：
  - **共用双引擎与 Word 任务单体系**：新增 `AgentDualEngineBar.tsx`（默认零请求离线教学引擎，已登录师生支持探测 `/api/v1/ai-agents/active` 并连接 `/api/v1/ai-agents/stream` 实测对照，未配置时诚实告知绝不冒充）及 `agentsWorksheets.ts`（覆盖 Batch 1 全部 L0–L3 空白/记录双版 `.docx` 模板，`worksheetDocx.test.ts` 新增 4×2 全包校验）。
  - **新增 L0/L1/L3 完整五步课堂并升级 L2**：上线 `bareVsAgent/`（第 0 课《裸模型 vs 智能体：刚出生的小智》，4 题抓幻觉 PK、四大构件开关、`AgentArchitectureCompareSvg` / `HallucinationAccuracyBarSvg` 与 3 关 Python）、`personaJson/`（第 1 课《人设指令 & 规范输出》，自由文本解析崩溃实测、4 块 System Prompt 积木、`SchemaPipelineSvg` / `ParseReliabilitySvg`、缺项自愈重试关卡与 3 关 Python）、`ragHandbook/`（第 3 课《知识库 RAG 检索增强》，`TOP_K=0` vs `TOP_K=3`、Chunk Size × Top-K × `minScore` 门槛拒答、`RagPipelineSvg` / `ChunkSimilaritySvg`、自录校园新班规即时检索与 3 关 Python）；将原有第 2 课 `ToolUseLesson.tsx` 与 `ReActTimelineView.tsx` 清理至 **0 `ui-audit` 命中**，补齐 `json.loads` 安全注入、Word 任务单、5 题均衡微检验、`AgentDualEngineBar` 与底部全量重置；`agents/classroom/catalog.ts` 将 L0–L3 置为就绪（4/10），`agents/LearningPage.tsx` 默认首屏切至 `bare-vs-agent`。
  - **Batch 1 全门禁与实机验收**：最终编辑后实跑 `npm run type-check`（0 错）、定向 `eslint --max-warnings 0`（0 报错 0 告警）、`token:check:ci`（17,429 引用 0 未定义）、`ui:audit:ci`（**276 命中 / 819 文件**，`courses/agents/classroom/` 0 命中）、默认 `vitest`（**232 passed / 0 failed**）、`npm run build` 双目标通过；`20/20` 微检验（`BDACB`/`CADBC`/`DBACA`/`ACBDB` 独立均衡）+ `12/12` Python 标准答案/提示回填/对抗沙箱在 `python3 -I` 退出码 0；Live `http://127.0.0.1:6608` 验证 L0–L3 五步无溢出/SVG 零重叠、L0/L3 `.docx` 魔数 `504b0304`、访客 `0` `/ai-agents/` 请求、L3 浏览器 Pyodide wasm `chunk_text` 实跑及截图复核正常（`consoleErrors=0`、`pageErrors=0`）。
- 2026-12-01（第二门课《深度学习与大模型》P2 收尾清理与旧占位删除）：
  - **删除废弃 `tab="lab"` 预览与命名统一**：`courses/ai/LegacyLearningArchive.tsx` 移除 `LabRoadmapPreview`、`AI_PLANNED_SCENARIOS` 与 `交互实验台` Tab，标题统一为「深度学习与大模型 · 资料归档」，`?tab=lab` 访问自动落回「学习书」；同步删除 `previewScenarios.ts` 中不再使用的 `AI_PLANNED_SCENARIOS`；前台目录 `pages/ITTechnology/index.tsx` 与后台 `pages/Admin/ITTechnology/index.tsx` 将该课名称统一更新为「深度学习与大模型」（同步更新 `ITResourceDirectory.test.tsx` 与 `adminITFeatureFlagsAsync.test.tsx`）。
  - **课堂交互与细节打磨**：`CourseClassroomLayout.tsx` 在跳转「原课程资料归档」时通过 `from` 参数记住当前课时并在返回时准确回到原课，并将全上线课程侧栏标签由「标杆课 · 已上线」区分渲染为「互动课 · 已上线」（含待建课课程仍保留「标杆课 · 已上线」）；L1/L2/L3 Step 5「去写代码 →」跳链阈值统一由 `=== 0` 改为 `< 3`；L3 新增 `KernelCellInput`（`CnnCanvas.tsx` & `CnnLesson.tsx`）支持清空与 `-` / `-0.` 中间态输入、越界夹断及方向键步进；修正 `catalog.ts`（`94%～97%`）与 `chapters/nlp-rag.md`（`Chromada` -> `ChromaDB`）；在 `classroomInfra.test.tsx` 与 `cnnClassroom.test.tsx` 补齐回归单测。
  - **终审全绿复验**：改动后复跑 `npm run type-check`（0 错）、定向 `eslint --max-warnings 0`（0 报错 0 告警）、`token:check:ci`（16,710 引用 0 未定义）、`ui:audit:ci`（285 命中 / 805 文件，`gate passed`）、默认 `vitest` 定向集 **220 passed / 0 failed**、`npm run build` 双目标通过、50/50 微检验与 30/30 Python 对抗沙箱通过，Live `http://127.0.0.1:6608` 验证 10 个「互动课 · 已上线」标签、归档往返记忆、L3 `-1` 键入、`?tab=lab` 回落及目录改名全部正常（`errors=0`）。
- 2026-12-01（第二门课《深度学习与大模型》5 项 P0 / 12 项 P1 全量审计整改收口）：
  - 全量修复第二门课及共用底座 5 项 P0 与 12 项 P1 问题：`frontend/vitest.config.ts` 将 `classroom/**/*.test.{ts,tsx}` 纳入默认 `vitest` 发现；`MindMapViewer.tsx` 接通节点文本点击跳转并保持 `<circle>` 折叠切换；`LegacyLearningArchive.tsx` 修复 7 个无效导图章节点并阻止未登录访客 `saveProgress` 触发 401；`CourseClassroomLayout.tsx` 去掉 `serverProgressLoaded` 对 `markLessonComplete` 的阻塞并在登录后自动同步本地预存进度；`aiWorksheets.ts` 对齐 L0/L4/L9 与课堂实验的真实指标及描述。
  - 修复 L0–L6 全部 Python 沙箱双层 JSON 注入为 `json.loads` 安全注入（含 L0 `CLEAN_CROSS` 与单双引号/反斜杠对抗用例），补齐 L0–L3/L6/L7/L8 的 `___` 占位与 1:1 `targetHint` 可运行对齐，L6 Lv3 `causal_attention_step` 新增全零 `[0, 0]` 防作弊拦截；统一 L0–L9 底部重置按钮并彻底清理局部探究状态，防止 L5/L6 第 1 步挂载越权通关第 4 步；将 L0（`18->12->8->4` MLP）、L1（`35°` 与 `H>=2/H=3`）、L2（梯度衰减与解耦横幅）、L3（`reluMap` 与空画布拦截）、L4（多元种子与动态胶片列）、L5（点击前隐藏 Token ID 与 6D/2D 向量对齐）、L7（`T<=0.8` 挑战）、L8（CoT 多数投票 `N>=3` 横幅解耦）、L9（偏见差距阈值 `< 0.25` 与 Tab B 标签防重叠+光晕描边）全部整改到位；L7/L8/L9 答案序列独立分化，全 10 课微检验正误选项长度均满足双向 `<= 1/5`（最严格最短/最长项均不超过 1 题）。
  - 整改后全量复验：`npm run type-check`（0 错）、定向 `eslint --max-warnings 0`（0 报错 0 告警）、`token:check:ci`（16,712 引用 0 未定义）、`ui:audit:ci`（285 命中 / 805 文件，`gate passed`）、默认 `vitest` 定向集 **213 passed / 0 failed**、`npm run build` 双目标通过；L0–L9 **50/50** 微检验、**30/30** Python 标准答案与 `___` 提示回填、**30/30** 对抗引号沙箱通过；Live `http://127.0.0.1:6608` 实机 Playwright + Pyodide wasm 复核与视觉截图检查全部干净（`consoleErrors=0`、`pageErrors=0`）。
- 2026-12-01（第二门课《深度学习与大模型》Batch 3：第 7～9 课收官上线与 0～9 课全量终审）：
  - **第 7～9 课完整上线与全课 10/10 收官**：新增 `samplingTemp/`（3 个校园开头 × 8 词概率分布、`Temperature / Top-K / Top-P` 截断曲线、数学保稳 + 科幻创想双挑战与 3 关 Python/沙箱）、`llmCot/`（快慢思考陷阱对比、预训练→SFT→对齐→慢思考四阶段评估、5 题推理策略对比与自洽投票 `N>=3` 救援及 3 关 Python/沙箱）、`aiSafety/`（95%～97% 高置信幻觉拆解、历史偏见浓度与 `rebalance`/`calibrate` 公平纠偏实验室、校园合规审校双挑战、`Course2KnowledgeMapSvg` 全十课毕业总览图谱，以及 `HallucinationConfidenceSvg` 2D 确定性防重叠避让修复与回归单测）；`catalog.ts` 全课 **10/10** 置为就绪，`ai/LearningPage.tsx` 完善全部 10 课路由。
  - **Word 学生任务单扩充至全 10 课**：`aiWorksheets.ts` 补齐 `sampling-temp`、`llm-cot`、`ai-safety` 三份空白/本堂记录双版 `.docx` 任务单模板，`worksheetDocx.test.ts` 扩展验证全部 12 门 ML + 10 门 AI 任务单包。
  - **终审门禁与真机验收**：最终源码修改后重跑 `npm run type-check`（0 错）、定向 `eslint --max-warnings 0`（0 问题）、`token:check:ci`（16,664 引用 0 未定义）、`ui:audit:ci`（285 命中，805 文件，`courses/ai/` 61 文件 0 命中）、定向 `vitest`（**29 文件 193 passed / 0 failed**）与 `worksheetDocx.test.ts`（**4 passed / 0 failed**）、`npm run build` 双目标通过；L0–L9 全量核验 **50/50** 微检验（全课 `uniqAnswers=4`，严格最长选项正解 `<= 1/5`）、`python3` **30/30** 关卡 + **30/30** 沙箱、**20/20** `.docx` ZIP/XML 与 L7–L9 LibreOffice PDF 正常；Docker `http://127.0.0.1:6608` 确认 `10/10` 目录就绪、L7–L9 五步走通、L9 `.docx` 下载（`63,316` 字节，`504b0304`）、L7 浏览器 Pyodide wasm 实测通关（首次 `1321 ms` / 复测 `833 ms`）及 L9 修复后 `1280×800`/`1440×900` 截图 bbox `overlapCount=0`、`consoleErrors=0`。

- 2026-12-01（第二门课《深度学习与大模型》Batch 2：第 0、4～6 课上线与第 2～3 课精修）：
  - **前序课堂精修（第 2～3 课）**：第 2 课 `backpropEngine.ts` / `BackpropLesson.tsx` 导出并接入 `INTRO_WRONG_WEIGHTS`（Step 1 冷启误判 `ŷ=0.131 / Loss=2.03`）及方式 B 头部防换行排版；第 3 课 `CnnCanvas.tsx` / `CnnLesson.tsx` 为 Step 1 盲猜滤镜增加 `hideKernel` `?` 遮蔽防剧透并补齐 Step 4 手写板 `labIsBlank` 空画布保护；`backpropClassroom.test.tsx` 与 `cnnClassroom.test.tsx` 新增回归断言。
  - **第 0、4～6 课完整上线与默认首页切换**：新增 `mlToDl/`（8×8 形状平移/噪点分布对照 + 手工几何规则 vs 端到端特征学习曲线）、`diffusion/`（16×16 像素 DDPM 加噪调度、16 步逆向去噪胶片与 CFG 过曝对比）、`tokenEmbed/`（mini-BPE 子词切分、6D 语义星图与词向量类比算式台）、`selfAttention/`（多义词与指代消歧弧线、`N×N` 概率热力图、因果遮罩与 `÷√d_k` 分布熵防崩塌实验室）；`catalog.ts` 将 4 课标为就绪（全课 **7/10** 上线），`ai/LearningPage.tsx` 默认首屏切至 `ml-to-dl` 并完善全部 7 课路由。
  - **Word 学生任务单扩充（第 0～6 课全覆盖）**：`aiWorksheets.ts` 补齐 `ml-to-dl`、`diffusion`、`token-embedding`、`self-attention` 四份空白/本堂记录双版 `.docx` 任务单模板，`worksheetDocx.test.ts` 覆盖第 2 门课全部 7 节就绪课时。
  - **门禁与真机验收**：`npm run type-check`（0 错）、定向 `eslint --max-warnings 0`（0 问题）、`token:check:ci`（15,805 引用 0 未定义）、`ui:audit:ci`（285 命中，793 文件，0 新增）、定向 `vitest`（**179 passed / 0 failed**）、`npm run build` 双目标构建通过；`35/35` 微检验含 A–D 且 `uniqAnswers=4`、`strictlyLongest <= 1/5`；`python3` 实跑 Batch 2 新增 `12/12` Python 关卡 + `12/12` 沙箱模板、`8/8` `.docx` ZIP/XML 与 4 份 LibreOffice PDF 导出通过；Docker `http://127.0.0.1:6608` Playwright `1440×900` / `1280×800` 默认首屏、L2/L3 精修、L0/L4/L5/L6 全五步走通、L6 `.docx` 下载（`504b0304`）及 8 张截图视觉复核 0 报错。

- 2026-12-01（第二门课《深度学习与大模型》第 1～3 课上线与 Word 学生任务单接入）：
  - **学生 Word 任务单接入（第 2 门课 1～3 课）**：新增 `aiWorksheets.ts` 为 `mlp-xor`、`backprop-act`、`cnn-vision` 提供空白/本堂记录双版 `.docx` 任务单模板与实操指标汇总，并在 `worksheetDocx.test.ts` 补充 ZIP/XML 校验断言。
  - **第 1 课《感知机 → 多层网络（MLP）》升级精修**：`mlpEngine.ts` 扩展并平衡 5 道 4 选项微检验（4 键全覆盖、`strictlyLongest = 1/5`）；`MlpCanvas.tsx` / `MlpLesson.tsx` 清零 15 处 `ui-audit` 命中，补齐 `LessonCompletionEvidence`、`jumpSubTab`、`initialStep` 同步、`POINTS=[]` 空画布沙箱保护、`section2` 空列表兜底及 `LessonHeaderBar` 工具栏响应式呈现。
  - **第 2 课《反向传播 & 激活函数》完整上线**：新增 `backpropEngine.ts`（链式单样本梯度追踪 + 有限差分精度 `< 1e-4`、5 层深网梯度流 `simulateDeepGradientFlow`、四激活 XOR 同屏竞速 `runActivationRace`、5 题 4 选项微检验）、`BackpropCanvas.tsx`（含优化后 `r=32`/`r=30` 节点计算图、函数/导数联动双图、深层衰减柱状图与竞速曲线）与 `BackpropLesson.tsx`（3 关 Pyodide 挑战 + 3 套沙箱 + 双救援挑战 + 五步汇报）。
  - **第 3 课《卷积神经网络（CNN）》完整上线**：新增 `cnnEngine.ts`（12×12 零填充卷积 + ReLU + 2×2 MaxPool、5 种预设滤波核、0–9 手写板与轻量 4 通道 CNN vs 平铺像素对比、3 像素对抗攻击、横边核挑战与 5 题 4 选项微检验）、`CnnCanvas.tsx` 与 `CnnLesson.tsx`（3 轮滤镜盲猜 PK、12×12 滑窗实算台、3 关 Python + 3 套沙箱）。
  - **门禁与真机验收**：`npm run type-check`（0 错）、定向 `eslint --max-warnings 0`（0 问题）、`token:check:ci`（15,231 引用 0 未定义）、`ui:audit:ci`（降至 285）、定向 `vitest`（167 项通过 / 0 失败）、`npm run build` 双目标成功；独立脚本验证 15/15 微检验、9/9 Python 关卡 + 9/9 沙箱、6/6 `.docx` ZIP/XML 与 LibreOffice PDF 导出；Docker `http://127.0.0.1:6608` Playwright 1440/1280 五步遍历、`学生任务单` 导航定位、`64,671` 字节 `.docx` 下载（`504b0304`）及 SVG 截图标注复检通过（0 报错）。

- 2026-11-30（第一门课 P0/P1 深度复审闭环收口）：
  - **共用底座与归档深链**：`rebalanceQuizOptions` 按实际选项数动态映射键（确保 `<4` 选项不越界）；`CourseClassroomLayout` 修复 `?tab=book|knowledge|experiments|tools|lab` 直达 `LegacyLearningArchive`、使用 `activeLesson.id` 写 URL、登录态合并本地已完成课次并区分云端同步/本地完成提示；`ml/LearningPage.tsx` 对齐 `rule-vs-ml` 兜底；三门课 `LegacyLearningArchive` 接入 `onBackToClassroom`（「返回互动课堂」）、保留非归档 `overall_percent` 不再误覆写为 `0` 并清零全部 20 处 ESLint 告警；`guestLearningAuthGuard.test.tsx` 与新增 `classroomInfra.test.tsx` 覆盖默认课堂与 `?tab=book` 两条鉴权护栏路径。
  - **L0–L3 修复与微检验平衡**：第 0 课与第 2 课补齐全部 10 题第 4 选项 `D`（消除 `dd-q3`/`reg-q1`/`reg-q5` 缺 D 错题），L0–L3 20 题长度平衡至 `0/5` 最长选项为答案；修复第 0/3 课沙箱 `\n` 语法错误与 L0 `shortcut-experiment` 少样本兜底；KNN `knnApi.list()` 按教职角色守卫消除学生端 403、更新 5 题提示语并传递离群点证据、距标气泡避让 `Δx` 与星标、`force2d` 重置保留 `2d` 且防同轴；第 2 课 Level 1 横幅动态化与 Step 3 固定 `b` 切片红/金线一致；L0–L3 汇报卡片直达 `jumpSubTab`。
  - **L4–L7 修复与聚类口径**：L4 修复 `tokenizeSms` 正则括号转义消除 `！点` 粘连、`bestRecall` 精度平局打破、动态草稿与前 5 正常词文案；L7 `elbowModel` 与 `SilhouetteKnifePlotSvg` 统一 `seed: 700 + elbowSelectedK * 17`（`K=3` 真实呈现负值红条）、`computeAdjustedRandIndex` 对真实非噪点的漏检 `-1` 赋独立 singleton ID（`varied_density` `ε=0.26` ARI 真实回落至 `< 0.55`、`two_moons`/`noisy_rings` 保持 `>= 0.90`）、修复偏心 5 种子坐标重合并自适应场景文案；L4–L7 20 题最长选项为答案降至 `0～1/5`；`clusteringClassroom.test.tsx` 与 `svmClassroom.test.tsx` 补充长流程超时阈值并全课接入 `jumpSubTab`。
  - **L8–L11 修复与全量验收**：L8 新增 `toPythonLiteral` 修复 `CLASS_6D` Python 布尔字面量并补齐星图圆点键盘无障碍；L9 补 `Q_LAB_MAZE_DEFAULTS.windy_cliff`（400 回合学出绕坑可达路径）、`banditBest` 动态匹配扫测图（`ε=0.02` / `249` 分）、实验室待重训提示与 `MazePolicySvg`/`EpsilonScanSvg`/`RewardDesignCurveSvg` 元素避让；L10 修复 `TasteVectorAngleSvg` 右侧裁切、修正 `filter-bubble` 预设使多样性重排真实提升 `+40%`（`60% → 100%`）并修复 Tab 2「当前共同评分」同步；L11 全课程地图补入第 0 课、禁用逻辑回归/朴素贝叶斯无关超参滑块并修正 `aq2` 错字；L8–L11 20 题最长选项为答案降至 `0/5`。
  - **终验门禁与实测**：`tsc` 双目标 0 错误、`vitest` **20 文件 154 项**全绿、定向 `eslint --max-warnings 0` 0 告警、`token:check:ci` 14,730 引用 0 未定义、`ui:audit:ci` 维持 300 命中、`npm run build` 双目标成功；后端 `tests/learning/test_progress.py` 3 项通过、`check_python_governance.py check` `errors=0`；独立脚本实跑 **36/36** Python 关卡、**39/39** 沙箱模板与 **60/60** 微检验全部通过；Docker `http://127.0.0.1:6608` 专项浏览器 1440/1180 巡检与 L8 Pyodide 实跑均 0 报错。



- 2026-11-30（第一门课 P0/P1 整改）：
  - **P0 公平性泄漏**：第 0 课补充样本改为训练侧的平移/缩放增强，不再与 6 张少数派测试图逐像素相同；新增“补充样本与测试集无重叠”回归断言，`minorityAcc` 仍可达 83.3%、`gap` 16.7%。
  - **评价闭环**：共享汇报页“完成本课”改为全部微检验作答后才可点亮，并把 `quizCorrect/quizTotal/quizAnswers` 作为 `quiz_results` 随进度提交；KNN 补足 5 题并改为答完全部题目才可完成；12 套题库按目标答案序列重排选项，消除“整套全 A/全 B”的猜测空间。
  - **进度持久化**：后端 `progress_data` 改为按 key 合并（含 `completed_items`/`quiz_results` 嵌套合并），课堂进度与旧版归档不再互相清空；新增后端回归测试。
  - **实验口径**：第 2 课去掉 OLS 答案预填并改为数据驱动草稿；第 1 课自创世界送实验室时锁定 2D、Python 固定使用班级 6D 数据并提示口径；KNN 卧底数量写入进度并进入草稿；第 0 课持久化 samples/classes，修正 4×4 印章与 2^256 表述。
  - **推荐实验**：新增“信息茧房画像”预设，多样性演示由 80%→100%；物品 CF 固定余弦并在界面禁用无效的度量/中心化/多样性开关，台账不再记录无效参数。
  - **收官与草稿**：默认入口改为第 0 课，KNN 补 `initialStep` 同步；竞技场新增“全课程算法地图”（监督/无监督/强化/应用），SVM、聚类、Q-Learning、竞技场与 KNN 草稿改为读取真实模型值。
  - 门禁：`tsc` 双目标 0 错误、`vitest` 15 文件 82 项全绿、定向 `eslint` 0 问题、`token:check:ci` 14,709 引用 0 未定义、`ui:audit:ci` 300 命中、`npm run build` 双目标成功；后端 `tests/learning/test_progress.py` 3 项通过、Python governance errors=0；关键页面 1440/1180 与完成门禁、P0 纠偏、推荐多样性实测通过。


- 2026-11-30（第 11 课《典型算法竞技场》收官上线，第 2 期完成）：
  - 新增 `frontend/src/features/it-technology/courses/ml/classroom/arena/`（`arenaEngine.ts`、`ArenaCanvas.tsx`、`ArenaLesson.tsx`、`arenaClassroom.test.tsx`），实现 5 种性格数据集（线性双峰 / 双月牙 / 同心圆 / 高噪重叠 / 不平衡样本）× 5 种算法（KNN / 逻辑回归 / 决策树 / 高斯朴素贝叶斯 / RBF-SVM）同场训练与决策边界绘制，输出 Accuracy/Precision/Recall/F1、过拟合差与 5 折交叉验证；固定种子可复现。
  - 完成五步课堂：①押注「双月牙上谁会翻车」并揭晓真实 F1；②五算法同场 PK、切换 5 数据集与 K/树深/γ 参数；③4 页图解（数据性格冠军榜、边界复杂度与 K、Accuracy 陷阱、交叉验证选型）；④算法经纪人 + 高噪调参双关卡、竞技场评估台、离线 Python 三关与自由沙箱；⑤自动汇总、汇报草稿与 5 题微检验。接入 `catalog.ts` 与 `LearningPage.tsx`（`/it-technology/ml?lesson=arena`）。
  - 独立审查补强：对不平衡数据补入高斯朴素贝叶斯断言、对双月牙补边界曲率断言（逻辑回归每行至多 1 次翻转，KNN ≥2 次）、补全 5 数据集类别比例与分层 70% 训练切分、5 算法交叉验证路径断言；修复离线关卡 2 固定行与参考解的元组结构不一致（学生按提示填空即可真跑通过）、5 题微检验答案由全 B 分散为 B/D/A/C/D、汇报页「做实验 / 去编程」携带子分页直达评估台与 Python、评估台参数改动显示「待重新训练」提示、调参通关态不再因再次失败而回退、理论页冠军榜改用 5 算法与竞技场对齐、内层表格与参数卡去除重复边框、计数补 `font-mono tabular-nums`、排行榜行支持 Enter/Space 键盘选择。
  - 门禁与真机：`tsc` 双目标 0 错误、`vitest run src/features/it-technology/` 15 文件 80 项全绿（`arenaClassroom.test.tsx` 8 项）、定向 `eslint` 0 问题、`token:check:ci` 14,709 引用 0 未定义、`ui:audit:ci` 维持 300 命中（`arena/` 0 命中）、`npm run build` exit 0；`http://127.0.0.1:6608` 五步 1440×900 / 1180×860 巡检零横向溢出、零控制台报错，5 数据集 F1 分化与 Pyodide 关卡真跑通过。

- 2026-11-30（第 10 课《协同过滤推荐系统》完整五步课堂上线）：
  - 新增 `frontend/src/features/it-technology/courses/ml/classroom/recommender/`（`recommenderEngine.ts`、`RecommenderCanvas.tsx`、`RecommenderLesson.tsx`、`recommenderClassroom.test.tsx`），实现 12 位同学 × 11 个物品的评分矩阵、余弦/Pearson/Jaccard 相似度、Top-K 邻居、基于用户/物品的评分预测与推荐、留一法 RMSE/基线、Top-1 命中率、覆盖率/多样性、冷启动分析与多样性重排；内置 11 个校园作品/活动与 1 个零评分冷启动物品。
  - 完成五步课堂：①猜 AI 给《舌尖上的中国》的隐藏评分（真实 4 分，余弦 K=3 预测 3.66）并查看邻居贡献；②评分矩阵热力图、5 组兴趣画像、手动 1–5 星改动、余弦/Pearson/Jaccard、K、中心化、多样性重排、灵魂搭子与热榜/个性化对照；③4 页图解（口味向量夹角、邻居加权预测、老好人陷阱与三度量、冷启动/热榜/信息茧房三病例）；④评分预言家（MAE 0.50 通关）、冷启动急诊室 3 例会诊、推荐评估台（用户 CF RMSE 1.342 vs 基线 1.439，Top-1 命中 70%）与 3 关 Python（余弦/加权预测/Top-K）+ 3 个自由沙箱；⑤自动汇总、汇报草稿与 5 题微检验。接入 `catalog.ts` 与 `LearningPage.tsx`（`/it-technology/ml?lesson=recommender`）。
  - 门禁与真机：`tsc` 0 错误、`vitest run src/features/it-technology/` 14 文件 72 项全绿（`recommenderClassroom.test.tsx` 9 项）、`eslint` 0 报错 0 告警、`token:check:ci` 14,371 引用 0 未定义、`ui:audit:ci` 维持 300 命中（`recommender/` 0 命中）、`npm run build` 双目标构建成功；`http://127.0.0.1:6608` 的 1440×900 / 1180×860 双分辨率五步巡检零横向溢出、零控制台报错，Pyodide 3 个关卡与 3 个沙箱模板均实跑通过。

- 2026-11-30（第 9 课《Q-Learning 强化学习》完整五步课堂上线）：
  - 新增 `frontend/src/features/it-technology/courses/ml/classroom/qLearning/`（`qLearningEngine.ts`、`QLearningCanvas.tsx`、`QLearningLesson.tsx`、`qLearningClassroom.test.tsx`），实现确定性迷宫解析与 BFS 最短路径、Q-Learning 训练/贪心评估/训练快照、双门老虎机 ε 扫描、折扣视野与奖励设计曲线；内置校园寻宝、悬崖走廊、金币迷阵、深巷迷宫 4 个数据集与 20% 侧滑悬崖实验。
  - 完成五步课堂：①迷雾盲走挑战（只能看到身边一格，亲手撞墙/踩陷阱后对比 AI 200 回合训练回放）；②六组预设（平衡探索 / 金币老路卡死 / 短视 γ=0 / 纯随机 ε=1 / 训练不足 / 深巷学成）+ 训练进度快照 + 每回合奖励曲线；③4 页互动图解（MDP 状态动作奖励、时序差分公式拆解、ε-greedy 老虎机、γ 折扣与金币奖励黑客）；④双关卡（深巷训练预算、金币奖励设计修复）+ Q-Learning 对照实验台 + 3 关离线 Python（ε-greedy / TD 更新 / Q 表贪心路径）+ 3 个自由沙箱模板；⑤自动汇总、汇报草稿与 5 题微检验。接入 `catalog.ts` 与 `LearningPage.tsx`（`/it-technology/ml?lesson=q-learning`）。
  - 门禁与真机：`tsc` 0 错误、`vitest run src/features/it-technology/` 13 文件 63 项全绿（`qLearningClassroom.test.tsx` 10 项）、`eslint` 0 报错 0 告警、`token:check:ci` 13,886 引用 0 未定义、`ui:audit:ci` 维持 300 命中（`qLearning/` 0 命中）、`npm run build` 双目标构建成功；`http://127.0.0.1:6608` 的 1440×900 / 1180×860 双分辨率五步巡检零横向溢出、零控制台报错，Pyodide 3 个关卡与 3 个沙箱模板均实跑通过（ε 扫描输出成功率/训练均奖/首次成功，γ 对比输出 0 / 0.5 / 0.9 / 0.99 差异）。

- 2026-11-29（第 8 课《PCA 主成分降维》上线 + 第 6/7 课视觉与数学深度二轮升级）：
  - **第 8 课《PCA 主成分降维》上线**：新增 `frontend/src/features/it-technology/courses/ml/classroom/pca/`（`pcaEngine.ts`、`PcaCanvas.tsx`、`PcaLesson.tsx`、`pcaClassroom.test.tsx`），内置对称协方差/相关矩阵 Jacobi 精确特征分解、`projectAtAngle` 2D 投影能量守恒、`runPowerIterationTrace`、`reconstructFromPca` 与同心圆非线性反例；实现「2D 最佳拍照视角与 1D 影子排布挑战 → 直连 `BUILTIN_CLASS_SAMPLES` 32 名同学 6 维运动档案 2D 星图（含硬选前 2 维对比、`×60` 分钟炸弹 vs Z-Score 标准化、6 维 Biplot 载荷箭头、3 名异常问卷生剔除与 6 维重建对比）→ 4 页互动图解（勾股方差-误差守恒 / 6×6 相关系数热力图与幂迭代 / 碎石图与 `k=1..6` 重建损失 / Z-Score·Biplot·同心圆反例）→ 最佳拍照大师 & 量纲排雷双关卡 / PCA 对照实验台 / 3 关 + `CLASS_6D` 注入 Python 自由场 → 实验汇总与 5 题微检验」，并接入 `catalog.ts` 与 `LearningPage.tsx`（`/it-technology/ml?lesson=pca`）。
  - **第 6 课《支持向量机（SVM）》深度升级**：新增步骤 1 手调角度/截距同屏 PK SVM 最大间隔（`DrawVsSvmPkSvg`）、步骤 2 红竖线松弛变量 `ξ_i` + `½||w||² + C·Σξ_i` 拔河天平 + 「特征量纲 `×10` 炸弹与标准化修复」、步骤 3 全 4 页升级（`α_i` 稀疏柱状图联动删点、3 分区合页损失曲线 `HingeLossCurveSvg` 悬停联动、显式 `φ(x)·φ(z)` vs `K(x,z)` 计算对照台、可点击 4×4 `(C, γ)` 网格热力图 `RbfParamGridMatrix`）及步骤 4 松弛点数/SV 占比指标与合页损失/RBF 核/升维 Python 关卡。
  - **第 7 课《K-Means 与 DBSCAN》深度升级**：新增步骤 1 `48×30`（1,440 像素）渐变校园风景照、可旋转 3D RGB 颜色云投影（`RgbColorCloud3DSvg`）、24-bit 原图到索引色卡精确字节压缩账单（`4320 B → 555 B`）与自选 5 种子 vs K-Means++ PK；步骤 2 放宽 `four_blobs` 空间分布并缩小质心菱形防遮挡、「投毒 1 颗极端离群噪点」劫持定量漂移（`Δ` / `SSE` / `ARI`）对比与第 4 套高低双密度数据集 `varied_density`；步骤 3 全 4 页升级（「仅归队 Assign」/「仅移心 Update」真半步与单调 SSE 曲线、`D²` 概率气泡与 10 轮随机 vs K-Means++ 柱状图、K=3/4/5 轮廓系数刀锋图 `SilhouetteKnifePlotSvg`、排序 `k`-距离曲线与 BFS 密度波步进）；步骤 4 对照实验室中文初始化命名及 `hidden xl:inline-flex` 窄屏顶栏防遮挡；以及同步更新后的 `catalog.ts` 摘要亮点。
  - **全量六门禁与真机验收通过**：`npm run type-check` 0 错误、`vitest run src/features/it-technology/` 12 文件 53 项全绿（`svmClassroom.test.tsx` 9 项、`clusteringClassroom.test.tsx` 10 项、`pcaClassroom.test.tsx` 7 项）、`eslint --max-warnings 0` 0 告警、`token:check:ci` 13,450 引用 0 未定义、`ui:audit:ci` 维持 300 命中（`svm/`、`clustering/`、`pca/`、`LearningPage.tsx`、`catalog.ts` 均 0 命中）、`npm run build` 双目标构建成功，并在 `http://127.0.0.1:6608` 完成三课 HTTP 200 / Vite HMR 与 Orca 浏览器 `1440×900` / `1180×860` 全 5 步视觉巡检、SVG 零裁切零重叠及零控制台报错实测。
- 2026-11-29（第 7 课《K-Means 与 DBSCAN》完整五步课堂上线）：
  - 新增 `frontend/src/features/it-technology/courses/ml/classroom/clustering/` 完整五步交互课堂（`clusteringEngine.ts`、`ClusteringCanvas.tsx`、`ClusteringLesson.tsx`、`clusteringClassroom.test.tsx`），实现「无标签校园风景照（银杏教学楼/晚霞静湖/春樱图书馆）RGB K-Means++ 提 K 色主题色卡与透视重绘 → 坏初始点陷阱 vs K-Means++ & 月牙图/同心环 K-Means vs DBSCAN 动态工作台 → 4 页互动图解（两步归队移心单步追踪 / 初始点对决 / 肘部法则拐点 / DBSCAN ε-邻域密度链）→ 色卡精炼师 & 拯救双月牙双关卡 / 算法实验室台账 / 3 关 Python 代码接管（自动注入 `PHOTO_PIXELS` 与 `CLUSTER_POINTS`）→ 实验汇总与 5 题微检验」完整教学闭环，并接入 `catalog.ts` 与 `LearningPage.tsx`（`/it-technology/ml?lesson=kmeans-dbscan`）。
  - 校验通过：`npm run type-check` 0 错误、`vitest run src/features/it-technology/` 11 文件 39 项全绿（`clusteringClassroom.test.tsx` 6 项）、`eslint --max-warnings 0` 0 告警、`token:check:ci` 12,511 引用 0 未定义、`ui:audit:ci` 维持 300 命中（`clustering/` 0 命中）及 `npm run build` 双目标构建成功。
- 2026-11-29（第 6 课《支持向量机（SVM）》完整五步课堂上线）：
  - 新增 `frontend/src/features/it-technology/courses/ml/classroom/svm/` 完整五步交互课堂（`svmEngine.ts`、`SvmCanvas.tsx`、`SvmLesson.tsx`、`svmClassroom.test.tsx`），内置确定性 Dual SMO 求解器（支持 Linear / `z = x² + y²` 升维 / RBF 高斯核）与纯净双阵营、越界噪点软间隔、同心圆三大数据集，实现「3 选 1 直线防漂移 PK → 删内部点支持向量不变性 & 动态加点工作台 → 4 页互动图解（支持向量消融 / C 宽窄马路扫参曲线 / 2D→3D 升维动画 / RBF 带宽 γ）→ 软间隔拆弹 & 同心圆升维双关卡 / 核实验室 / 3 关 Python 代码接管（含 `SVM_TRAIN`/`SVM_TEST` 注入自由试验场）→ 实验汇总与 5 题微检验」完整教学闭环，并接入 `catalog.ts` 与 `LearningPage.tsx`（`/it-technology/ml?lesson=svm`）。
  - 校验通过：`npm run type-check` 0 错误、`vitest run src/features/it-technology/` 10 文件 33 项全绿（`svmClassroom.test.tsx` 6 项）、`eslint --max-warnings 0` 0 告警、`token:check:ci` 12,211 引用 0 未定义、`ui:audit:ci` 维持 300 命中（`svm/` 0 命中）及 `npm run build` 双目标构建成功。
- 2026-11-29（第 5 课《决策树与集成学习》完整五步课堂上线）：交付 `decisionTree/` 模块（真实 CART 基尼/信息增益树 + Bootstrap 随机森林 Bagging + 对数残差梯度提升 Boosting 引擎 + 含噪/纯净/双甜岛 3 套西瓜园数据集 + 4 个 C1 零 `ui-audit` 命中交互 SVG 组件支持悬停西瓜高亮树路径/剪枝曲线/集体投票/单步残差接力 + 6 颗瓜挑瓜 PK + 双关卡攻防 + 多模型实验室 + 3 关&直连步骤②瓜摊自由场离线 Python + 5 题微检验），接入 `ml/LearningPage.tsx` 与 `catalog.ts`；全部 6 项前端门禁（`tsc` / `vitest` 9 文件 27 项 / `eslint` 0 报错 0 告警 / `token:check:ci` / `ui:audit:ci` 保持 300 且 `decisionTree/` 0 命中 / `build`）及 Docker 6608 编译验证通过。
- 2026-11-29（第 4 课《朴素贝叶斯：校园反诈短信防火墙》视觉与启发度升级）：新增 `NaiveBayesVisuals.tsx`（4 个 C1 零 `ui-audit` 命中交互 SVG：`BayesianTrajectorySvg` 逐词后验信念轨迹与连乘下溢对比、`LexiconOddsSvg` 词库极性光谱、`AlphaSmoothingCurveSvg` `α=0..40` 悬崖/黄金/稀释扫描曲线、`NbMiniConfusionMatrix` 测试集 2×2 矩阵）；第 1 步增设黑名单关键词反例对比，第 2 步新增词序打乱 `Δ=0%`、先验 `P(诈)` 与模拟词库投毒，第 3 步 4 页全改为单步播放/否定词盲区/红队注水稀释互动实验，第 4 步 Python 自由场直连步骤 ② 动态词库并扩充至 5 道随堂微检验；全量门禁（`tsc` / `vitest` 8 文件 25 项 / `eslint` 0 报错 0 告警 / `token:check:ci` / `ui:audit:ci` 总命中降至 300 且 `naiveBayes/` 0 命中 / `build`）及 Docker 6608 编译验证通过。
- 2026-11-29（第 3 课《逻辑回归与模型评估》完整五步课堂上线）：交付 `logistic/` 模块（加权交叉熵逻辑回归引擎 + 100 人 5% 患病率/复检 40%/考前熬夜高噪 3 套数据集 + 4 个 C1 零 `ui-audit` 命中交互 SVG 组件 + 5 轮值班校医 PK + 95% 废品陷阱动态工作台 + 4 页图解含线性回归越界对比/交叉熵惩罚/ROC&AUC/代价矩阵 + 双战场攻防 + 评估实验室 + 3 关&自由场离线 Python 接管 + 小组汇报与 5 题微检验），接入 `ml/LearningPage.tsx` 与 `catalog.ts`；全部 6 项前端门禁（`tsc` / `vitest` 8 文件 24 项 / `eslint` 0 报错 0 告警 / `token:check:ci` / `ui:audit:ci` 且 `logistic/` 0 命中 / `build`）通过。
- 2026-11-28（第 2 课《回归与梯度下降》视觉与启发度升级）：新增真实面积「红色误差正方形」可视化（直观呈现 MSE 平方放大效应与一键踢走 2 个打包大户离群点对比）、理论页「金色切线斜率单步/自动下山」、3 辆不同学习率小车同屏竞速（`MultiLrRaceSvg`：0.005 龟速慢爬 vs 0.25 丝滑冲线 vs 2.2 弹射炸飞）、9 次无约束 vs 9 次 L2（λ=0.4）vs 2 次平滑曲线的「65/85 人近远端外推对照预警」、步骤 2 自定义采样点直通 Python 自由场，并扩充至 5 道启发式随堂微检验；全部 6 项前端门禁（`tsc` / `vitest` 21/21 / `eslint` 0 告警 / `token:check:ci` / `ui:audit:ci` / `build`）通过。
- 2026-11-28（第 0 课创意与启发度彻底重构）：经老大试玩反馈将《机器学习》第 0 课从传统「挑苹果」例题重做为《亲手驯出你的第一个 AI：当“灵魂画手”遇上规则与机器学习》（16×16 流畅手绘画板 30 秒驯出专属识别 AI + 自定义类别暗号 + 左上角盲区反转实验 + 实时 0/1 像素矩阵解剖 + 「雪地水印」捷径抓包热力图 + 「偏食数据与算法公平性」实验室 + 真 Python 注入亲手涂鸦矩阵离线实跑 + 5 题启发微检验）。
- 2026-11-28（ML 第 1 期 4 节标杆课齐备 + C1 门禁清零）：补齐《机器学习》五步课堂第 0 课（`rule-vs-ml`）、第 2 课（`regression-gd`：食堂排队预测、梯度下降 U 型碗与 L2 正则化压平）与第 4 课（`naive-bayes`：校园反诈短信防火墙、动态词库、生词零概率雪崩与拉普拉斯平滑），并清零既有课堂组件 21 处 Tailwind v3 CSS 变量透明后缀失效类及 75 处 `text-[11px]` 极小字，`token:check:ci` 与 7 文件 20 项 Vitest 全绿。
- 2026-11-27（方案 3 里程碑：跨课程底座 + 三门课三节标杆课齐立）：抽离跨课程通用五步课堂底座 `frontend/src/features/it-technology/classroom/`（`CourseClassroomLayout` / `LessonHeaderBar` / `PythonArenaShell` / `ReportStepShell`），同步落地第二门标杆课 `/it-technology/ai`（第 1 课《感知机 → 多层网络 MLP：折弯空间破异或》，含浏览器实时反向传播热力图、网络权重连线与 3 关+自由场离线 Python）与第三门标杆课 `/it-technology/agents`（第 2 课《工具调用 Tool Use 与 ReAct 安全护栏》，含动态可编辑校园数据库、提示词注入红蓝攻防、自定义注册新工具与 3 关+自由场离线 Python），三门课均保留底部角落「原课程资料归档」。
- 2026-11-27（重构）：经真机评审确认「左代码右静图 + 旧五标签拼盘」不适合高中选修课堂，彻底重构 `/it-technology/ml` 为五步动态课堂架构（情景引入 / 动态数据工作台小组探究 / 互动图解理论讲解 / 攻防游戏 + 真实实验室 + 离线 Python 自由试验场 / 自动汇总大屏小组汇报），旧版四栏退居角落「原课程资料归档」，并交付第 1 课 KNN 完整标杆成品。
- 2026-11-27：建立三门课 32 情景交互实验台总方案并启动第 1 期实施（共用 Pyodide 底座、8 大通用渲染器、ML 首批 4 个标杆情景、`ml/book.ts` 错位纠偏及 AI/Agents C1 规范对齐）。
