# 全站桌面 UI 改版路线图

> 状态：active
> Owner：frontend
> 最近复核：2026-11-23
> 路由基线：`frontend/src/App.tsx`，本机 `52ec610` 加现有会考等未提交改动。规则：[嵌入式规范](EMBEDDED_UI_STYLE_GUIDE.md)；浮层：[入口清单](UI-PAGES.md)。

## 当前状态

- **已定稿的方向**：以学习首页、信息技术目录和管理后台三个桌面样例为准。页面呈现跟随任务，不要求所有页面都长得像首页。样例中的假账号、假统计、假开关不进入业务实现。
- **当前阶段**：三份交互样例已验收过关键路径；开始正式前端迁移。下一步先贯通公共导航及三个样板，再按下表逐族验收。原型验收不代替正式站验收。
- **实施边界**：保留会考、Typst 等在制改动和所有鉴权、路由、查询串、未保存提示及懒加载。桌面优先，不新做手机设计；不移除已有窄屏导航。登录页保持原样，独立工具先检查接线，不改画布内部工作方式。不改数据库、不部署。

## 从三份样板到全站

| 阶段 | 改哪里、做什么 | 可以结束本阶段的证据 |
|---|---|---|
| A · 公共外壳 | `styles/index.css`、`lib/cssTokens.ts`、`layouts/BasicLayout.*`。沿用 `--ws-*`；使用样例的纸白背景、墨绿正文、深青主操作、细边线；杏色只用于演示重点。统一品牌、活动导航和可见焦点，不靠悬停才能找到首页导航。 | CSS/Canvas token 契约通过；五模块跳转、用户菜单及功能开关可用，桌面无整页横向滚动。 |
| B · 学习首页 | `pages/Home/`。上方五个真实模块；下方离线演示 **35→10→8→6→3** 的逐层推断。8 秒一轮、保持当前数字，保留暂停、续播、分步、键盘改像素和减少动态效果。保留原有可配置外链，不嵌入整个 Demo。 | 同一个输入连续循环不被换掉；0 添一横变为 8；离开页面停止动画；切后台页签不重复创建时钟。 |
| C · 学习目录 | `pages/ITTechnology/`。左侧分类、右侧按 AI 课程／课堂工具／公开课／会考练习展示；就地搜索已有条目。不做收藏，不加重复大标题。使用正式开关、课程进度和真实打开动作，非样例弹窗。 | 14 项是配置全开时的基线，不硬编码计数。逐项核对目的地；关闭项、读取失败、无结果、重试和点名返回均有正确表现。 |
| D · 管理后台 | `layouts/AdminLayout.tsx`、`pages/Admin/Dashboard/` 和 `components/Admin/`。独立侧栏和身份区；概览使用真实健康、统计、服务详情。用户、文章、智能体、导航配置保留各自管理页，不移植 Demo 假数据或缩水菜单。 | 教师／管理员／超管只看到自己可用的操作。数据未取得不能显示为正常或 0；筛选、翻页、详情、返回原列表能走通。 |
| E · 将规范应用到其他页面族 | 见下面的 52 族清单。管理列表走共享筛选栏、表格、分页；公共资源与文章保留分类、阅读行宽和返回位置；课堂互动和分析保留当前活动与数据范围。长内容页、全屏教材、导图、PDF、代码与试卷按自己的工作区处理，避免全局 CSS 抢占滚动或强行套卡片。 | 分组对照代表页（文章列表→正文、XBK、三门教材、课堂、分析、编辑器、会考），同时检查空／错／加载／禁用和权限。特殊页单独记录；不以“继承了 token”代替逐页交互通过。 |
| F · 验收与回退 | 先前端 `type-check`、受影响 Vitest、token/视觉门禁，再跑构建与静态产物检查。桌面检查 1280×800、1440×900、1680×1050、1920×1080；交互用隔离样本。按样板／共享层／专用页拆开差异，合入前可独立撤回。 | 记录命令、基线、浏览器范围和缺口到 `docs/testing/TEST_STATUS.md`；页面可用、视觉确认、真实账号联调、生产发布分别记账。 |

覆盖口径：61 条路由声明，扣除 4 条路由层兼容跳转，再合并 5 对同组件参数入口，含 404 为 **52 个页面族**。另有 `/games/ai-partner/index.html` 与 `/mindmap-demo/index.html` 两个独立教学入口，不并入路由数。

## 变更日志

- 2026-11-23：把三份定稿样例、迁移顺序、验证与权限边界纳入原路线图；补齐隐私和会考两个页面族。以下保留原编号及已有验收备注，不作为本轮完成证据。

## 执行规则

1. 默认每次处理一个页面族；用户明确指定批量时，可并行处理多个文件边界清楚的页面族，先保留业务行为，再调整嵌入关系、控件尺寸、字号、间距、边框和阴影。
2. 以 `/xbk` 为视觉基准：控件融入所在区域，筛选、搜索、页签、工具栏、表格和分页连成同一工作区。
3. 使用现有 `--ws-*` 语义 token 和共享 UI 组件；特殊编辑器、阅读器、画布和游戏页面保留专用布局。
4. 每个页面至少检查 `1280×800`、`1440×900`、`1680×1050`、`1920×1080`；窄屏页面再检查响应式折行、横向滚动和弹层边界。
5. 完成页面后记录：代码文件、视觉变化、交互回归、浏览器尺寸、未覆盖场景和证据路径；用户确认后才推进下一页。
6. 不主动修改登录页业务和视觉；重定向入口不重复计入页面族。

**状态列已于 2026-11-02 清空。** 原表记录的完成/待确认进度属于 2026-10-16 整体回退
（`cba3c0e`）之前的快照，回退后已不再对应任何页面；保留旧状态会误导执行方。
下表只作为**页面族清单与处理顺序**使用，实际完成情况以当次浏览器验证记录为准，
不在此累计。

## 推荐处理顺序

### 第一批：后台数据工作区

| 顺序 | 路由 | 页面组件 | 页面类型 | 状态 | 处理重点 |
|---:|---|---|---|---|---|
| 1 | `/admin/agent-data` | `AdminAgentDataPage` | 数据列表、统计、筛选 | — | 按嵌入式规范整理 |
| 2 | `/admin/articles` | `AdminArticlesPage` | 后台列表 | — | 按嵌入式规范整理 |
| 3 | `/admin/assessment` | `AdminAssessmentPage` | 后台列表 | — | 按嵌入式规范整理 |
| 4 | `/admin/users` | `AdminUsersPage` | 后台列表 | — | 按嵌入式规范整理 |
| 5 | `/admin/ai-agents` | `AdminAIAgentsPage` | 后台列表、卡片 | — | 按嵌入式规范整理 |
| 6 | `/admin/group-discussion` | `AdminGroupDiscussionPage` | 讨论工作区 | — | 筛选与会话操作分组，修正搜索 landmark 范围；待检查详情和浮动讨论面板关系 |
| 7 | `/admin/classroom-interaction` | `AdminClassroomInteractionPage` | 课堂工作区 | — | 活动筛选、操作栏、列表与分页整合；保留活动详情抽屉和操作逻辑 |
| 8 | `/admin/classroom-plan` | `AdminClassroomPlanPage` | 计划工作区 | — | 列表与计划详情/编辑改为分栏连续布局；待检查不同面板状态 |

### 第二批：内容与学习管理

| 顺序 | 路由 | 页面组件 | 页面类型 | 状态 | 处理重点 |
|---:|---|---|---|---|---|
| 9 | `/admin/informatics` | `AdminInformaticsPage` | 内容列表 | — | 搜索、分类、管理动作、表格和分页整合进同一工作区 |
| 10 | `/admin/informatics/editor/new\|:id` | `AdminTypstEditorPage` | 专用编辑器 | **待用户确认** | 压平侧栏与正文边界，侧栏独立滚动；窄屏退出分屏，保留 Typst 编译与编辑流程 |
| 11 | `/admin/it-technology` | `AdminITTechnologyPage` | 内容管理 | — | 无外框、无分割底栏，图标名称与操作融入页面；公开课收拢 AI 同学、密码锁与 KNN；移除重复分类与说明，宽屏四列、按工作区宽度减列 |
| 12 | `/admin/it-technology/games` | `AdminGamesManagerPage` | 资源管理 | — | 搜索与分类在空态和错误态仍可操作，保留上传、资源列表与分页工作流 |
| 13 | `/admin/it-technology/ml-book-editor` | `AdminMLBookEditorPage` | 书籍编辑器 | — | 按嵌入式规范整理 |
| 14 | `/admin/it-technology/learning/:moduleKey` | `AdminLearningEditorPage` | 学习内容编辑器 | — | 移除重复顶栏和预览目录；窄屏提供章节选择，编辑与预览显示当前未保存内容 |
| 15 | `/admin/it-technology/learning/:moduleKey/:section` | `AdminTabEditorPage` | 学习页签编辑器 | — | 工具栏统一尺寸，窄屏列表与编辑区上下排列；无条目时保存禁用并显示空态 |
| 16 | `/admin/it-technology/mindmap/:moduleKey` | `AdminMindMapEditorPage` | 思维导图编辑器 | — | 统一导图工具栏、标题和编辑区域，保留画布与 Markdown 专用工作流 |
| 17 | `/admin/personal-programs` | `AdminPersonalProgramsPage` | 后台列表 | — | 单应用入口改为横向工作条目，开关与打开入口保持相邻 |
| 18 | `/admin/system` | `AdminSystemPage` | 系统设置 | — | 分区页签、设置字段与观测指标连续排布，只读设置使用文本表达 |
| 19 | `/admin/games/config` | `GameConfigPage` | 配置工作区 | — | 密码池标签、数量、输入与提示对齐，移除重复标题，返回操作可在当前标签页使用 |

### 第三批：测评与任务分析

| 顺序 | 路由 | 页面组件 | 页面类型 | 状态 | 处理重点 |
|---:|---|---|---|---|---|
| 20 | `/admin/articles/editor/new\|:id` | `AdminArticleEditorPage` | 文章编辑器 | 专用布局 | 标题、分类、样式、摘要、正文编辑和保存状态 |
| 21 | `/admin/assessment/editor/new\|:id` | `AdminAssessmentEditorPage` | 测评编辑器 | **待用户确认** | 表单分组、题目编辑、操作栏和保存状态；已移除重复返回栏，保留专用编辑器布局 |
| 22 | `/admin/assessment/:id/questions` | `AdminAssessmentQuestionsPage` | 题目管理 | — | 题目列表、筛选、排序、编辑和批量操作；工作区、空状态和行内控件已压平 |
| 23 | `/admin/assessment/:id/statistics` | `AdminAssessmentStatisticsPage` | 统计分析 | — | 按嵌入式规范整理 |
| 24 | `/task-analysis/new` | `TaskAnalysisNewPage` | 四步向导 | — | 步骤导航、表单密度、主次操作和错误状态；已检查桌面与 390px 窄屏 |
| 25 | `/task-analysis/compare` | `TaskAnalysisComparePage` | 对比分析 | — | 课次筛选、对比区域、结果表和导出操作；错误状态保持嵌入式头部与连续背景 |
| 26 | `/task-analysis/:analysisId` | `TaskAnalysisResultPage` | 结果分发页 | — | 结果入口、加载、错误和返回路径；共享结果布局已取消渐变和重复卡片层级 |
| 27 | `/task-analysis/hot/:analysisId` | `HotAnalysisResultPage` | 热点分析 | — | 基础信息与连续时间柱线图，保留空时段、教师时间标记和按时段查看原问；说明折叠，已用模拟数据检查桌面与窄屏，真实课堂记录待验收 |
| 28 | `/task-analysis/chains/:analysisId` | `ChainAnalysisResultPage` | 问题链分析 | — | 链路视图、筛选、详情和导出操作；复用共享结果工作区 |

### 第四批：后台概览与公共内容页

| 顺序 | 路由 | 页面组件 | 页面类型 | 状态 | 处理重点 |
|---:|---|---|---|---|---|
| 29 | `/admin/dashboard` | `AdminDashboardPage` | 仪表盘 | — | 指标、快捷入口、图表和工作区间距；状态区、服务检查和标题栏已连续化 |
| 30 | `/articles` | `ArticlesPage` | 公共列表 | — | 搜索、分类、文章列表、分页和空状态；清除筛选、分页操作补充无障碍名称 |
| 31 | `/articles/:slug` | `ArticleDetailPage` | 公共详情 | — | 标题、元信息、正文和返回/相关推荐关系 |
| 32 | `/home` | `HomePage` | 首页 | — | 五个模块在桌面同排、窄屏自动换行；模块与 Dify AI、NAS 入口均采用透明无边框的嵌入式样式，保留悬停与键盘焦点反馈 |
| 33 | `/informatics` | `InformaticsPage` | 公共列表 | — | 笔记筛选、卡片/列表、分页和阅读入口 |
| 34 | `/informatics/:id` | `InformaticsDetailPage` | PDF 阅读器 | — | 阅读区、目录 Sheet、工具栏和移动端边界；当前无有效已发布笔记可验正文 |
| 35 | `/it-technology` | `ITTechnologyPage` | 学习入口 | — | 桌面两列、窄屏单列的无边框嵌入式入口；弱化图标底色，以间距区分分组，保留进度与禁用状态 |
| 36 | `/it-technology/games` | `GamesRepoPage` | 资源库浏览 | — | 搜索、分类、下载入口和空状态；当前资源库为空 |
| 37 | `/it-technology/python-lab(/:id)` | `ITTechnologyPythonLabPage` | 代码实验室 | — | 编辑器、运行控制、面板、调试和真实点击可靠性 |
| 38 | `/personal-programs` | `PersonalProgramsPage` | 公共列表 | — | 节目卡片、筛选、详情入口和状态 |
| 39 | `/ai-agents` | `AIAgentsPage` | 对话工作区 | — | 对话区、智能体选择、分组讨论面板和输入区 |

### 第五批：全屏学习、游戏与思维导图

| 顺序 | 路由 | 页面组件 | 页面类型 | 状态 | 处理重点 |
|---:|---|---|---|---|---|
| 40 | `/it-technology/ml` | `MLFullPage` | 全屏学习书籍 | — | 书籍导航、内容阅读和专用工具栏 |
| 41 | `/it-technology/ai` | `AIFullPage` | 全屏学习书籍 | — | 与 ML 页面保持同一阅读密度和交互规则 |
| 42 | `/it-technology/agents` | `AgentsFullPage` | 全屏学习书籍 | — | 与 ML/AI 页面保持一致的阅读框架；用户已认可上一批整体效果 |
| 43 | `/games` | `GamesPage` | 游戏列表 | — | 游戏入口、卡片密度、筛选和空状态；用户已认可上一批整体效果 |
| 44 | `/games/lock-cracker` | `LockCrackerPage` | 教学游戏 | — | 游戏区、说明、控制和响应式可用性；用户已认可上一批整体效果 |
| 45 | `/mindmaps` | `MindmapGalleryPage` | 思维导图广场 | — | 搜索、画廊、预览入口和空状态；用户已认可上一批整体效果 |
| 46 | `/mindmap-preview` | `MindmapPreviewPage` | 思维导图预览 | — | 画布、缩放、返回和内容边界；用户已认可上一批整体效果 |
| 50 | `/games/knn(/:batchId)` | `KnnPage` | 免登录采集 | — | 搜索/批次列表、学号核对、12 项单选项、意向与确认页；教师管理在 `/admin/it-technology?view=knn` 一并检查 |

### 第六批：基准与系统页面

| 顺序 | 路由 | 页面组件 | 页面类型 | 状态 | 处理重点 |
|---:|---|---|---|---|---|
| 47 | `/xbk` | `XbkPage` | 选课工作区 | — | 当前嵌入式视觉基准；后续页面以其控件尺寸、对齐和工作区关系为参照 |
| 48 | `/login` | `LoginPage` | 登录页 | — | 本轮不主动修改登录页 |
| 49 | `*` | `NotFoundPage` | 404 页面 | — | 错误信息、返回入口和页面边界；用户已认可上一批整体效果 |
| 51 | `/privacy` | `PrivacyPage` | 同意管理 | — | 采用阅读宽度与清楚的同意状态，保持登录守卫和撤回流程 |
| 52 | `/it-technology/exam` | `ITExamPage` | 会考练习与作答 | — | 保留六个页签、草稿／倒计时／交卷工作区；后台题库与学情子视图随信息技术管理检查 |

> 说明：`/`、`/admin`、`/admin/articles/new`、`/admin/articles/edit/:id` 是重定向入口，不新增页面族；它们分别进入登录页、后台仪表盘或文章编辑器。2026-11-23 起按 52 个页面族计算；编号 51、52 分别为隐私和会考。
>
> 2026-10-20：补录 2.1.6 新增的 `/games/knn`、`/games/knn/:batchId`（`KnnPage`）。两者共用同一组件，
> 按本文“同组件参数路由合并为一个页面族”的规则计为第 50 个页面族；原 49 个页面族的编号不变。

## 非页面交互界面

这些界面不单独占用页面整理顺序，但在宿主页面完成时一并检查：

| 类型 | 数量 | 范围 |
|---|---:|---|
| Dialog | 12 | 文章分类、文章样式、用户详情、智能体详情与配置、AgentData 详情、XBK 分析/编辑/删除/导入/导出 |
| Sheet / Drawer | 3 | 课堂活动详情、Typst 目录、信息学阅读目录 |
| 浮动面板 | 2 | 分组讨论面板、PythonLab 优化对比 |

详细组件和文件位置见 [UI-PAGES.md](UI-PAGES.md)。

## 完成记录模板

每个页面完成后，在本文件对应行更新状态，并补充以下信息到 `TEST_STATUS.md` 或页面 owner 文档：

- 实际修改的组件、样式和共享控件文件。
- 四档桌面尺寸及必要的窄屏检查结果。
- 搜索、筛选、下拉、页签、主次按钮、分页、空/错/加载状态的真实交互结果。
- 未覆盖的真实数据、权限、模型请求或高风险编辑流程。
- 临时截图和指标证据的外部路径；不把一次性截图提交到仓库。
