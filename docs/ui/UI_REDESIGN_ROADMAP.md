# 全站桌面 UI 改版路线图

> 状态：active
> Owner：frontend
> 最近复核：2026-11-27
> 路由基线：`frontend/src/App.tsx`，本机 `52ec610` 加现有会考等未提交改动。规则：[嵌入式规范](EMBEDDED_UI_STYLE_GUIDE.md)；浮层：[入口清单](UI-PAGES.md)。

## 当前状态

- **已定稿的方向**：采用 **C1 · 玉露清岚（Dew Mist）** 设计语言（薄雾翡翠渐变画布、柔玉浅青浮层与凹槽 `#EFF6F2`、净白无框主工作区 `#FFFFFF`、深青主操作 `#086F60`、无横格线柔玉表头与柔和悬停反馈、等宽 `tabular-nums` 数据排版）。页面呈现跟随任务，不要求所有页面都长得像首页；样例中的假账号、假统计、假开关不进入业务实现。
- **当前阶段**｜阶段 1～4 全部就绪：在全站 11 批 52 页面族 + 2 个独立入口与两轮回归审计的基础上，已完成全仓二次扫描（清零 `ai/agents` 课程页双图标/残留 Emoji/星标 `aria-label` 与 `TemplatePalette` 硬编码琥珀色，丢弃 `package-lock.json` 噪声），并将净改动无损迁移至 `main`（`0749ea1`）基线、完成 3 份重叠发布/台账文档三方合并与 7 个原子提交拆分。
- **下一步**｜待老大终审 `git log --stat` 与全量门禁结果后，执行本地 `git merge --no-ff` 合入 `main`（不 push、不部署）。
- **待确认**｜无阻断页面项；检查与全量门禁结果见 [测试状态](../testing/TEST_STATUS.md)。未提交、未合并、未部署。
- **实施边界**：保留会考、Typst 等在制改动和所有鉴权、路由、查询串、未保存提示及懒加载。桌面优先，不新做手机设计；不移除已有窄屏导航。登录页不单独重排，保留品牌插画、表单和访客流程，共享控件继承新 token；独立工具先检查接线，不改画布内部工作方式。不改后端接口、数据库结构，不部署。

## 变更日志

- 2026-11-27 回归第二包与 `main`（`0749ea1`）方案 A 对齐完成（阶段 1～3）：① 修复全站 28 文件共 90 处 Tailwind v3.4 透明度修饰符静默失效（18 处 `[var(--ws-...)]/xx` 与 50+ 处命名语义色 `/xx` 统一改用 `color-mix()` / 软底语义 token），并在 `frontend/scripts/token-check.mjs` 与 `token-check.test.mjs` 补齐永久防回潮守卫；② 将 5 文件 8 处原生 `confirm`/`prompt`（`learning/EditorPage`、`TabEditorPage`、`MindMapEditor`、`Admin/AIAgents`、`TaskAnalysisListPanel`）替换为共享 Radix `ConfirmDialog`/`Dialog` 并更新 3 个单测，同时清零 `TabEditorPage.tsx` 4 处 `ui:audit` 命中；③ 按方案 A 将 `backend/app/services/informatics/typst_notes.py` 基于 `0749ea1` 三方合并，抽离 `typst_pdf_ready.py` 与 `_resolve_typst_pdf_storage_dir` 消除 3 项 Python 治理错误（`errors=0`，后端 `tests/informatics` + 配置单测 `121 passed`），核验 33 个重叠前端文件均为 `0749ea1` 超集无回归；④ 全量通过 `type-check`、`eslint`、主应用 Vitest（`155 文件 / 1,179 项`）、AI 同学（`4 文件 / 59 项`）、前端脚本（`41 / 41 项`）、`token:check:ci`（`8,525` 引用 0 未定义 0 陷阱）、`ui:audit:ci`（`230 → 226`）、`build:check`、文档合同（`120 文件 / 840 链接 / 0 缺失`，`14 / 14`）与 Playwright 1440×900 实机复核。
- 2026-11-26 四路回归审计「第一包」收口完成：修复登录态 `BasicLayout` 顶栏搜索按钮在 `1280×800` 及长用户名下折行与重叠（`searchH=32px`、`gapPx=+46px`）；修复全部 26+ 处 Tailwind v3 任意 CSS 变量静默失效（`shadow-[var(--ws-...)]` 与 `ClassroomPanel` 6 处 `text-[var(--ws-text-md)]`）；将 ML/AI/Agents 三门课程实验详情弹窗统一为共享 Radix `Dialog`（去除旧样式、emoji 与焦点劫持）；修复 `AuthenticatedGuard` 在 `/privacy` 访客提示错配与 `RoleGuard` 无返回死胡同并补单测；收敛 `TemplatePalette` 最后 1 处 `text-[11px]` 与 `alert-dialog`/`sheet` 硬编码阴影；删除 3 个零业务引用死组件（`StatCard.tsx`、`PanelCard.tsx`、`SplitPanePage.tsx`）及死样式；同步修正 `/login?redirect=/admin`、控件高度 `32px`、XBK 6 弹窗、`COLORS.md`、`EMBEDDED_UI_STYLE_GUIDE.md` 与 `UI-PAGES.md` 口径。全量通过 `type-check`、`test`（`155 文件 / 1,179 项`）、`test:ai-partner`（`59 项`）、`test:scripts`（`40 项`）、`token:check:ci`（`8,473` 引用 0 未定义）、`ui:audit:ci`（`245 → 230`）与 `build:check`。
- 2026-11-26 全站收尾精修与 5 项技术债清理完成：修复 `Xbk.css` `.xbk-table-native` 稀疏数据行纵向拉伸（保留空表 `colspan` 居中满高），Playwright 实机验证 4 档视口与 6 弹窗 0 错；`PdfCanvasVirtualViewer` 改为传入 `data.slice()` 副本防御缩放 `detached ArrayBuffer` 并补单测；删除无引用 `AppLauncherCard.tsx` 与 `floatingBtnRegistry.ts`；清理 `index.css` 与 `ui-polish.css` 中废弃旧卡片/浮动入口样式类；同步 `COLORS.md` 控件高度注释（`32/28/38px`）。全量通过 `type-check`、主应用 Vitest（`156 文件 / 1,182 项`）、AI 同学（`4 文件 / 59 项`）、脚本单测（`40 项`）、`token:check:ci`（`8,523` 引用 0 未定义）、`ui:audit:ci`（总命中 `256 → 245`）与 `build:check`。
- 2026-11-26 第 11 批完成：复核 `/login`（含 `/login?redirect=/admin` 管理员登录态）保留品牌插画、表单校验、密码显隐与访客入口无回归；精修 `pages/NotFound/index.tsx` 居中排版、品牌徽标、等宽路径胶囊与主次操作按钮；复核 `/games/ai-partner/index.html` 与 `/mindmap-demo/index.html` 并对齐 `frontend/ai-partner/src/leaderboard.css` 的边框/圆角/阴影 token。通过 `type-check`、`test:ai-partner`（4 文件 / 59 项）、`test:scripts`（40 项）、`token:check:ci`、`ui:audit:ci`、`build:check` 与五视口 Playwright 实机截图验收。
- 2026-11-26 第 10 批回访，固定 XBK 桌面筛选栏宽度。PythonLab 复验三个真实断点和终端输出，归档已核实的失败测试归属记录。
- 2026-11-26 第 9 批教材按反馈加宽正文，第 10 批完成互动课程、密码锁、KNN 采样、PythonLab 和 XBK 精修。PythonLab 参考图预览恢复主题配色，真实调试待复验。
- 2026-11-26 第 6～7 批深度复查精修与第 8 批五页重做验收（Docker 开发者模式）：启动完整 Docker 开发者栈（`wangsh-frontend` 挂载当前 worktree + Vite HMR 热更新直连 `wangsh-backend:8000`），由多 Agent 分片完成第 6 批（`6-1`～`6-5` 统一 56px 顶栏、发丝线分隔与指标排版）、第 7 批（`7-2` Typst 侧栏「笔记设置」标题与底部留白、`7-4` 满额配分绿色语义圆点、`7-5` 统计图表紧凑空态）精修，以及第 8 批 5 页（`/admin/it-technology/ml-book-editor` 默认分屏与空章节草稿引导、`/admin/it-technology/learning/:moduleKey` 去重章节号与分屏预览、`/admin/it-technology/learning/:moduleKey/:section` 统一分段切换器与贯穿子顶栏、`/admin/it-technology/mindmap/:moduleKey` 默认分栏画布与一键插入示例导图、`/admin/games/config` 保存状态胶囊/快捷键与字符规则校验）重做。全量通过 `npm run type-check`、第 6～8 批专项单测 `12 文件 / 88 项`、`token:check:ci`（8,003 引用 0 未定义）、`ui:audit:ci`（总命中 410 → 407，第 6～8 批全部文件 0 命中）、`git diff --check` 与 `http://127.0.0.1:6608` 15 页 `1440×900` Playwright 实机截图验收（`overflowX=0`、`pageerror=0`）。
- 2026-11-25 第 7 批五页精细化改造与全量复验：完成后台专用内容与测评工作区 5 页（`/admin/articles/editor/new|:id` 及 `MarkdownStyleManagerModal`、`/admin/informatics/editor/new|:id` 及 `TypstTocDrawer`、`/admin/assessment/editor/new|:id`、`/admin/assessment/:id/questions` 及固定/自适题管理弹窗、`/admin/assessment/:id/statistics` 及作答详情/学生画像弹窗），联动优化 `RadarChart`（双系列深青/靛蓝对比与 280px+ 中宽容器标签换行防截断）、`ProfileView`（等宽数字与三维画像雷达）并清理 `Articles/Detail.css` 非媒体查询 `px` 声明；将 `src/pages/Admin/Assessment/**/*.test.{ts,tsx}` 纳入 `vitest.config.ts`。全量通过 `npm run type-check`、第 7 批专项单测 `5 文件 / 26 项`、主应用 Vitest `155 文件 / 1,176 项`、AI 伙伴 `4 文件 / 59 项`、前端脚本 `40 项`、`npm run build:check`（总 JS 13.09 MB WARN）、`token:check:ci`（7,617 引用 0 未定义）、`ui:audit:ci`（总命中 454 → 410，第 7 批 0 命中）、`eslint src --quiet`（0 错误）、`git diff --check` 与四档桌面（`1280×800` / `1440×900` / `1680×1050` / `1920×1080`）Playwright 验收（20/20 路由视口 `overflowX=0`、`pageerror=0`）。
- 2026-11-25 第 6 批五页精细化改造与全量复验：完成智能体任务分析全链路 5 页（`/task-analysis/new`、`/task-analysis/compare`、`/task-analysis/:analysisId`、`/task-analysis/hot/:analysisId`、`/task-analysis/chains/:analysisId`），提取 `TaskAnalysisStateShell` 统一加载/错误态与安全重试，收敛 `HotQuestionTimeline` / `HotPhaseList` / `ChainBeamChart` 至 C1 发丝线布局与 `>= 12px` `chartTheme`，修复 `hotTimeline.ts` 缺失 `teacher_ref` 时出现 `回应 undefined` 缺陷并在 `lib/echarts.ts` 注册 `MarkLineComponent` 恢复链束图教师锚点虚线。通过专项单测 `6 文件 / 56 项`、`type-check`、`ui:audit:ci`（第 6 批 0 命中）、`token:check:ci` 与 Playwright 实机验证（`pageErrors=[]`、`consoleErrors=[]`）。
- 2026-11-25 第 5 批五页精细化改造与全量复验：完成 `/articles/:slug`（`Detail.tsx`/`Detail.css`）、`/informatics/:id`（`Detail.tsx`/`Informatics.css` 及移动端大纲 `Sheet`）、`/it-technology/games`（`GamesRepo.tsx`/`GamesRepo.css`/`GameCard.tsx`/`GameDetailModal.tsx`）、`/privacy`（`Privacy/index.tsx`/`PrivacyConsentPanel.tsx` 及撤回确认弹窗）、`/it-technology/exam`（`ITExamPage.tsx`/`itExam.css`/`itExam/*`，含 `MockExamHub` 破坏性红色确认按钮与 `ExamAnswerSheet` 去除 Tailwind v3 `shadow-[var(` 误编译）。全量通过 `npm run type-check`、专项单测 `4 文件 / 41 项`、主应用 Vitest `149 文件 / 1,120 项`、AI 伙伴 `4 文件 / 59 项`、前端脚本 `40 项`、`npm run build:check`（总 JS 12.87 MB WARN）、`token:check:ci`（6,644 引用 0 未定义）、`ui:audit:ci`（总命中 469 → 454，第 5 批 5 页均 0 命中）、`eslint src --quiet`（0 错误）、Tailwind v3 误编译扫描（第 5 批 0 命中）、`git diff --check` 及 `1280×800` / `1440×900` / `1680×1050` / `1920×1080` + `390×844` 实机复检（25/25 `overflowX=0`、`0` `pageerror`）。
- 2026-11-25 第 4 批五页反馈精细化改造、单测白名单补录与全量实机复验：将 `src/pages/PersonalPrograms/**/*.test.{ts,tsx}` 纳入 `frontend/vitest.config.ts` 默认门禁；按五项反馈完成 `/home` 极简无冗余一屏化、`/it-technology` 静默降级消除 `.it-partial-banner` 黄条及左右栏头 `0px` 对齐、`/articles` 两行左右均衡列表项与末条无裁切、`/informatics` 左右栏头 `0px` 齐平与 `32px` 缩放/新标签页控件垂直居中及侧栏单行标题、`/personal-programs` 去冗收敛为纯 XBK 应用入口。全量通过 `npm run type-check`、专项单测 `5 文件 / 37 项`、主应用 Vitest `149 文件 / 1,115 项`、`npm run build:check`（总 JS 12.81 MB WARN）、`token:check:ci`（5,619 引用 0 未定义）、`ui:audit:ci`（469 命中；第 4 批 5 页自身文件均 0 命中，`/it-technology: 8` 归属第 5 批 `itExam.css`、`/articles: 7` 归属第 5 批 `Detail.*`）、第 4 批 ESLint 0 错、Tailwind 误编译 0 命中、文档合同门禁与 `git diff --check`，并完成 `http://localhost:6608` 四档桌面视口 + `375×812` 移动视口 30 组实机几何/交互验收与 `1440×900` 截图取证（`/tmp/batch4-after/`）。

- 2026-11-24 第 4 批五页终轮打磨与全量门禁复验：同步精修 5 个前台核心页，其中 `/personal-programs` 升级为全宽 XBK 工作台展示结构（工作台概述 + 01/02/03 标准作业流程 + 工作台规格 + 三大能力支柱 + 平台治理注脚）并验证加载/开放/未开放/失败重试四态与焦点环；全量复跑 `npm run type-check`、主应用 Vitest `148 文件 / 1,107 项`、AI 伙伴 `4 文件 / 59 项`、`npm run build:check`（12.82 MB WARN）、`token:check:ci`（5,858 引用 0 未定义）、`ui:audit:ci`（470 命中，`/home: 0`、`/informatics: 0`、`/personal-programs: 0`）、ESLint 0 错、Tailwind 误编译 0 命中与 `git diff --check`，并完成 `http://localhost:16780` 四档桌面视口 + `375×812` 移动视口及核心交互实机验收（临时证据见 `/tmp/batch4-verify/`）。
- 2026-11-24 `/home` 极简重构与预览恢复：移除 Hero 统计卡、Bento 卡片堆叠与文章/讲义动态列表，收敛为开放排版问候 + 单面发丝线等分 5 模块导览条 + 清透神经网络演示舞台 + 极简发丝线页脚；四档桌面视口（`1280×800` / `1440×900` / `1680×1050` / `1920×1080`）均实现一屏 `0` 纵横溢出与顶栏 `0px` 对齐，移动端 `375×812` `0` 横向溢出；通过 `type-check`、`token:check:ci`（5,381 引用 0 未定义）、`ui:audit:ci`（`/home: 0`）、ESLint 0 错及 Home 专项 Vitest 13 项，并恢复 `http://localhost:16780` 预览服务。

- 2026-11-24 第 4 批二轮深度精修与实机全态验收：升级 `/home` 为清透编辑风 Hero（去盒中盒一体发丝线「平台实时概览」右翼）+ 3 旗舰 2 宽卡 Bento 入口（顶缘柔光与氛围渐变）+ 「最新文章 / 精选竞赛讲义」双列动态（复用 `getCategoryVisual` 语义色点）+ 浅色科研论文风格神经网络交互舞台；收紧 `/it-technology` 会考 2×2 卡片内距消除副标题折行并保持左右底边 `0px` 齐平；统一 `/articles` 元信息分隔符 token；清零 `/informatics` 审计命中（`470→469`）。通过 `type-check`、主应用 Vitest `1,109` 项 + AI 伙伴 `59` 项、`build:check`、`token:check:ci`（5,605 引用 0 未定义）、`ui:audit:ci`（469）、ESLint 0 错，及 `1440×900` 桌面与 `375×812` 移动 5 路由 0 溢出 0 报错验收。

- 2026-11-24 第 4 批前台核心门户与公共列表（5 页）并行精修与四视口验收：完成 `/home`（顶部角色问候行、五色语义模块入口、深青神经网络画布与 `>= 12px` SVG 标尺、页脚外链对齐）、`/it-technology`（全高一体壳层 + 四色语义分组 + 书封底栏基线对齐 + `?view=rollcall` 同步打磨）、`/articles`（去卡片套娃一体化双栏 + 多色分类侧栏 + 摘要 Markdown 清洗 + 吸底分页）、`/informatics`（去双 `PanelCard` 一体化双栏 + 分段列表/大纲切换 + 75%–150% 缩放 `Uint8Array.slice()` 隔离防 Worker detach + 纸面骨架与全态提示）、`/personal-programs`（顶栏 0px 对齐 + 1/2/3 列嵌入式网格防单卡宽屏拉伸 + 卸载旧 `AppLauncherCard` + 加载/可用/未开放/失败重试四态）。同步修复 `ITResourceDirectory.tsx` / `Reader.tsx` 共 5 处 Tailwind v3 `text-[var(--ws-text-*)]` 误编译为 `color` 的陷阱（改为 `text-[length:var(--ws-text-*)]`），清理 `Informatics.css`（77→1）与 `ITTechnology.css`（1→0）`px` 审计命中。全量门禁与 `http://localhost:16780` 四档视口 20/20 几何对齐及交互实测通过。

- 2026-11-24 第 3 批深检修复与四视口全量复验：覆盖全部 12 条相关路由与子页签深检并修复发现问题——① 预编译并验证 12/12 篇公开信息学讲义 PDF（全 HTTP 200）；② `PdfCanvasVirtualViewer` 改用响应式 `maxWidth: 100%` + `aspectRatio`，消除 1280px 编辑器分屏溢出；③ `TypstNoteEditor` 同步更新 `savedNote`（草稿自动编译后徽章即时刷新为「已编译」）并精修侧栏与行号对齐；④ `MindMapEditorLib` 升级至 `z-[var(--ws-z-modal)]` 完整覆盖后台侧栏并清理硬编码样式与禁用态回归；⑤ 会考切换页签同步顶栏副标题、常考知识点切换消除冗余请求（实测 0 次重拉）；⑥ `KnnManager` 补齐详情吸底操作栏、设计体系 `Checkbox` 与四色运动意向徽章，同步对齐 `GameUploadModal`、`Admin/System` 与 `TypstMetrics` 细节。复跑全量门禁：`type-check`、Vitest **148 文件 / 1,106 项** + AI 伙伴 **4 文件 / 59 项**、`build:check`、`token:check:ci`（4,167 引用 0 未定义）、`ui:audit:ci`（降至 470 命中）、`src` ESLint 0 错误、`git diff --check`，及四档视口真实后端 Playwright 验收与 5 组拼图视觉复检通过（注：`1680×1050` 下 `admin-it-mindmap` 偶发 1 次外部 CDN markmap `net::ERR_CONNECTION_CLOSED`，`failedRequests` 为空，其余三视口 0 报错）。
- 2026-11-24 第 3 批真实数据精修与复验：按老大反馈向本机开发库（`5433`）灌入全量演示数据（14 篇信息学讲义与 GitHub 同步记录、10 款 IT 游戏资源、4 班 49 人点名名单、3 个 KNN 批次 28 条提交、9 份思维导图、16 份会考答卷与 328 条全 11 模块掌握度记录）；将 `/admin/it-technology?view=exam-bank` 底部分页栏固定于视口底边（四档视口 `inVP=true`，同步验证点名/信息学/游戏分页吸底），精修真实数据下的表格列宽、KNN 详情与学情页布局，修复 `AnalyticsTab` 知识模块柱状图字典序错排（`10.` 排回 `9.` 后）与同名截断碰撞（按视觉宽度格式化 y 轴标签）。复跑 `type-check`、`token:check:ci`（4,119 引用 0 未定义）、`ui:audit:ci`（494 命中）、68 项单测、ESLint 0 错误及四视口真实数据 Playwright 验收与视觉复检全绿。
- 2026-11-24 第 3 批完成与实机验收（5 页 + 5 个 IT 子视图 + 关联弹窗）：完成 `/admin/it-technology`（主目录按 C1 无框嵌入式条目与公开课顺序精修，消除 `maxWidth={1320}` 跳变，统一 `dianming`/`knn`/`exam-bank`/`exam-analytics`/`mindmap` 返回头条与扁平发丝线工作区，移除导图子视图重复顶栏，修复会考 ECharts 坐标轴 `11px→12px` 与 `AgentConfigModal` 失效 `/25` 透明度类）、`/admin/informatics`（顶栏 `.ws-c1-stat-inline` 集成 GitHub 同步状态、统一 `AdminFilterBar` 与吸底表头、弹窗单主按钮层级）、`/admin/it-technology/games`（补齐返回 IT 应用管理头条、顶部摘要条、多色分类徽章与复用弹窗 token 对齐）、`/admin/personal-programs`（取消嵌套双层卡片，平铺发丝线条目 0px 对齐）及 `/admin/system`（「系统概览 / Typst 指标」去卡片套娃、下划线页签去双底边、双栏观测与 Typst 指标行基线精确齐平）。通过 `type-check`、`token:check:ci`（4,102 引用 0 未定义）、`ui:audit:ci`（495 命中）、68 项单测、ESLint 0 错误与 `16780` 实机四视口截图复验。

- 2026-11-23 第 2 批完成与实机验收（5 页 + `ActivityDetailDrawer`）：完成 `/admin/agent-data`、`/admin/group-discussion`、`/admin/assessment`、`/admin/classroom-interaction`、`/admin/classroom-plan` 的 C1 · 玉露清岚去卡片一体化重构与全状态打磨；收敛 `ActivityDetailDrawer` 共享抽屉并与课堂互动/课堂计划统一题型与状态色系（`进行中` 翡翠绿活点、`待开始` 天蓝、`草稿` 琥珀、`已结束` 灰、`填空` 紫罗兰）；清除第 2 批 40+ 处 Tailwind 3.4 下 CSS 变量 `/opacity` 静默失效类；实机截图拦截并修复 `/admin/group-discussion` 三个 `TabsContent` 固定 `flex` 覆盖 `hidden` 导致消息区被截为 1/3 高的布局缺陷，以及 `AgentData` 紧凑标签内距。`type-check`、`token:check:ci`、`ui:audit:ci`（499 命中）、65 项单测及四档桌面 Playwright 隔离夹具验收全过（真实 8000 后端登录态待老大本机核验）。

- 2026-11-23 规则沉淀 + 第 1 批精修（v4 · 6 级固定字阶与细节打磨）：将已确认的长期规则（C1 玉露清岚多色语义、6 级固定字阶 `12/13/14/16/18/24px` 禁 `clamp()` 与 `<12px`、去卡片一体化、紧凑表格与吸底分页、全高页 `0px` 对齐、Markdown 预览纯文本清洗与静默刷新防吞点击）正式沉淀至 `CLAUDE.md` 第 3 节、`docs/ui/EMBEDDED_UI_STYLE_GUIDE.md`（第 7、14 节）与 `frontend/src/styles/COLORS.md`；同步对第 1 批 5 页做收口精修（`/ai-agents` 中文 IME 防误发/多行输入自增高/流式内联停止与 13px 代码表字号、`/admin/dashboard` 清除最后一处 `clamp()` 字号并拉开观测数值层级、`/admin/users` 与 `/admin/articles` 统一统计条基线/搜索框 token 内距/操作列静息态与无框提示、`/admin/ai-agents` 名称列点击直达详情与危险悬停反馈）。
- 2026-11-23 第 1 批精修（v3 · 去卡片一体化 + 紧凑表格与吸底分页）：响应老大三项细化要求：① 移除 `/ai-agents` 空态 4 张提示例句卡并改为底部贴边一体化工作台，精修用户气泡、Markdown/代码块排版与聚焦态宽幅输入区（并生成 Playwright 预览拦截的真实对话 + 输入态效果图，业务源码零假数据）；② 表格工作区固定全高并将分页控件吸底锚定（1440×900 下统一对齐底部 `861px`），收紧表格单行高度至 `46px`；③ 全面去卡片化——取消摘要条外框、取消表格外框、将状态概览 5 张 KPI 卡与运行观测/会话环境整合为发丝线分区的一体化直落画布。全量通过 `type-check`、`token:check:ci`、`ui:audit:ci`（513 基线零新增）、155 项单测与 `1440×900` / `1280×800` 真机验收。
- 2026-11-23 第 1 批精修（v2）：响应老大复核反馈（色彩偏单调、`/ai-agents` 输入框过窄、表格松散无框），完成三项系统性精修：① 将内层控件/摘要面由单一淡绿升级为清透中性白面 + 发丝边框 + 翡翠/靛蓝/紫罗兰/琥珀/天蓝多色语义体系；② 统一 `/ai-agents` 消息流、欢迎建议卡与宽幅纯白输入卡为同宽主列（1440 下 854px，占对话画布 81%）并区分三枚停靠工具胶囊语义色；③ 重构 `DataTable` 与 `AdminTablePanel` 为一体化圆角细框表格卡（浅灰表头 + 水平发丝分隔线 + 紧贴表尾分页，消除短列表底部大面积空白），同步精修后台 4 页角色/类型/动作层次。`type-check`、`token:check:ci`、`ui:audit:ci`、155 项关联单测与 `1440×900` / `1280×800` 真机验收全绿。
- 2026-11-23 批次 0 + 第 1 批完成（C1 玉露清岚）：落定 C1 视觉体系与公共壳层（消除双管理后台入口、修复后台「返回首页」跳 `/login`、统一顶栏与内容对齐基线、升级无横格线柔玉 `DataTable` 与共用 `.ws-c1-stat-inline`）；并行完成第 1 批 5 页（`/ai-agents`、`/admin/dashboard`、`/admin/users`、`/admin/ai-agents`、`/admin/articles`），通过 `type-check`、`token:check:ci`、`ui:audit:ci`（5 路由 0 命中）、148 项单测及 `1440×900` / `1280×800` 实机浏览器验收。
- 2026-11-23 逐页深磨计划：基于 65 分真机复核反馈，定位双管理后台入口、`AdminLayout` 返回首页误跳 `/login`、顶栏与 full-height 页内宽偏差、`/ai-agents` 悬浮按钮压盖与对齐错位、管理后台内容冗余杂乱等根因；将全部 52 个页面族 + 2 个独立入口重排为「批次 0 公共壳层 + 第 1～11 批（5 页/批）多 Agent 深度打磨队列」，同步登记至台账 `UI-01`。
- 2026-11-23 真 API 复验：发现访客目录也发出了三个受保护的进度请求（401）；将个人进度与公共开关分离，以身份为边界，访客只读目录。
- 2026-11-23 复核：导航搜索应区分未读取与已公开；补齐首页同名别称及 768px 边界。目录不得把会考配置请求失败解释为启用；只有超管可操作开启开关。文章接口没有全库草稿条件，快捷入口和列表均明确为本页筛选，不在本次 UI 变更中改后端合同。上述项纳入 UI-01 收尾。
- 2026-11-23：把三份定稿样例、迁移顺序、验证与权限边界纳入原路线图；补齐隐私和会考两个页面族。以下保留原编号及已有验收备注，不作为本轮完成证据。

## 已定位的共性问题（批次 0 前置治理）

以下问题跨页面生效，必须先由主控单线程在 **批次 0** 收口，再启动每批 5 页的并行子 Agent，避免并发改公共文件冲突：

| 编号 | 现象（用户反馈 / 代码实证） | 根因位置 | 批次 0 处理动作 |
|---|---|---|---|
| G-1 | **有两个管理后台入口**，且名称与打开方式分裂；后台账号菜单「返回首页」误跳登录页 | `frontend/src/layouts/BasicLayout.tsx:112-114`（顶栏 `管理后台` 同页跳）；`frontend/src/components/Auth/UserMenu.tsx:174-184`（下拉 `后端管理` 新标签开）；`frontend/src/layouts/AdminLayout.tsx:165`（`window.location.href = "/login"`） | 前台收敛为单一管理后台入口（默认保留顶栏 `管理后台`，移除 `UserMenu` 重复 `后端管理`）；修正 `AdminLayout` 账号菜单「返回首页」指向 `/home` 并与顶栏去重 |
| G-2 | **前台全高页面与顶栏左右边缘错位约 30px** | `BasicLayout.css:18-27` `.top-header-inner` 内宽为 `min(100%, --ws-shell-max-width) - 2*--ws-space-3`；`BasicLayout.tsx:225-226` 给 `main` 再加左右 `--ws-space-3`，而 `/ai-agents` 等子页再设 `maxWidth: --ws-shell-max-width` 无内距 | 统一 `BasicLayout` 的 full-height 与普通滚动页的横向容器对齐基线，让顶栏 Logo/用户区与下方内容左右边界严格对齐 |
| G-3 | **管理后台整体显得杂乱、各页边距与面板风格跳变** | `AdminLayout.css` 顶栏/侧栏留白偏散；`AdminPage` 有的页传 `maxWidth={1320}` 有的不传、padding 混用 `clamp(...)` 与 `--ws-panel-padding`；`AdminTablePanel` / `AdminFilterBar` 与各页手写 `rounded-md border` / 统计条叠加导致边框套边框 | 统一 `AdminLayout` 侧栏分组密度与顶栏层级，统一 `AdminPage` / `AdminTablePanel` / `AdminFilterBar` 的单层表面边界、筛选控件高度（`--ws-control-height: 32px`）、表头与分页视觉基线 |
| G-4 | **共享样式历史遗留** | `frontend/src/styles/ui-polish.css` 中对单页写死的 `margin/padding/!important` 规则与新设计 token 冲突 | 清理与新规范冲突的全局覆盖，保证逐页打磨不受隐式全局样式干扰 |

## 多 Agent 并行打磨协议（5 页 / 批）

### 1. 文件边界与并发隔离铁律

- 每批并发启动 **5 个独立子 Agent**（末批 2 个），**1 个 Agent 只负责 1 个页面族**。
- 子 Agent **只能修改下表「独占文件范围」列出的文件**；严禁编辑 `BasicLayout`、`AdminLayout`、`UserMenu`、`components/Admin/*`、`styles/index.css`、`styles/ui-polish.css` 或跨页共享模块（如 `SharedResultLayout.tsx`、`BookReader.*`）。若发现跨页共享问题，记录到返回摘要，由主控在批次间隙统一处理。
- 严格保留原有业务逻辑、权限守卫、查询参数、表单校验、未保存提示与 API 合同，不改后端、不改数据库。

### 2. 单页深度审核与打磨 6 维标准（目标：65 分 → 90+ 分）

每个页面族必须逐项过审并落地改进，不以“套了 token”算完成：

1. **信息层级与减噪**：消除重复标题、重复导航入口、重复数据摘要和边框套娃；用字号/字重/墨绿与灰绿对比建立第一眼视觉焦点。
2. **严格网格与基线对齐**：页面左右边界与顶栏容器齐平；同一行搜索框、下拉选择、按钮统一 `--ws-control-height`（32px）与垂直居中；多栏布局的顶栏横线与列宽严格对齐，无悬浮元素压盖操作区。
3. **间距节奏与呼吸感**：筛选栏、统计区、内容主体、底部分页有清晰的区块节奏；长表格列宽、截断与操作列样式统一（不混搭纯图标与长文字按钮）。
4. **设计语言一致与美感**：全面收敛至纸白底 + 净白内容面 + 墨绿文字 + 深青主操作 + 细边线，清理残留的 `bg-gray/slate`、过重阴影与不统一圆角。
5. **全状态与宿主浮层完备**：同步打磨加载骨架、空态、筛选无结果、失败重试、无权限态，以及挂在该页面上的全部 Dialog / Sheet / 浮动面板。
6. **响应式与无障碍底线**：桌面四档（`1280×800`、`1440×900`、`1680×1050`、`1920×1080`）无整页横向滚动、无折行错位、无截断重叠；按钮/图标具备可访问名称与可见焦点环。

### 3. 每批收尾验收门禁（主控统一执行）

1. **静态与单测**：跑 `npm run type-check` 与本批受影响页面的 Vitest 测试。
2. **真机浏览器逐页核查**：在本地运行中的 `http://localhost:16780`（直连真实 `8000` 开发 API）逐页打开本批 5 个页面，核查控制台无报错、布局对齐、主交互可走通（含 `1440×900` 主桌面及 `1280×800` / `1920×1080` 抽查）。
3. **回填路线图与汇报**：更新下方对应 5 行的「状态」与变更摘要，向老大汇报实测结果与任何未覆盖项，确认后再启动下一批。

## 全站 52 个页面族分批打磨清单（按优先级，5 页 / 批）

覆盖口径：`frontend/src/App.tsx` 共 61 条路由声明，扣除 4 条兼容重定向（`/`、`/admin`、`/admin/articles/new`、`/admin/articles/edit/:id`），再合并 5 对同组件参数路由，含 404 为 **52 个页面族**；另有 2 个独立教学 HTML 入口随第 11 批复核。原 `#1`～`#52` 编号保持不变，便于追溯。

### 批次 0：公共壳层与导航基座（主控前置，串行完成）

| 序号 | 范围 | 独占文件 | 治理重点 | 状态 |
|---|---|---|---|---|
| 0-1 | 前台顶栏与用户菜单 | `layouts/BasicLayout.tsx`、`layouts/BasicLayout.css`、`components/Auth/UserMenu.tsx` | 消除双管理后台入口、统一全高/滚动内容区与顶栏左右对齐基线 | 已完成（已实机验收） |
| 0-2 | 管理后台外壳与共享面板 | `layouts/AdminLayout.tsx`、`layouts/AdminLayout.css`、`layouts/AdminEditorLayout.tsx`、`components/Admin/*`、`styles/ui-polish.css` | 修复侧栏账号菜单「返回首页」误跳 `/login`；统一侧栏呼吸感、顶栏层级、`AdminPage`/`AdminTablePanel`/`AdminFilterBar` 视觉规范 | 已完成（已实机验收） |

### 第 1 批：核心痛点与管理后台高频首页（5 页）

| 批内 | 原号 | 路由 | 页面组件 | 独占文件范围 | 深度审核与打磨重点 | 关联浮层 | 状态 |
|---:|---:|---|---|---|---|---|---|
| 1-1 | #39 | `/ai-agents` | `AIAgentsPage` | `pages/AIAgents/*` | **核心痛点**：修复内容壳与顶栏对齐错位；重做三枚 `fixed left-0` 悬浮按钮停靠机制，彻底消除压盖左侧栏；对齐左右两栏顶部分隔线；去除侧栏下拉+信息卡+聊天顶栏三重重复展示；优化消息气泡、空白欢迎态与输入区对齐 | `GroupDiscussionPanel`、`AssessmentPanel`、`ClassroomPanel`、登录弹窗 | 已完成（已实机验收） |
| 1-2 | #29 | `/admin/dashboard` | `AdminDashboardPage` | `pages/Admin/Dashboard/*` | **核心痛点**：去掉与左侧侧栏重复的 10 张「工作区直达」冗余卡片，消除杂乱感；重构顶部健康条、KPI 指标带、服务检查、运行观测与常用操作的网格比例和视觉层级 | — | 已完成（已实机验收） |
| 1-3 | #4 | `/admin/users` | `AdminUsersPage` | `pages/Admin/Users/*` | 收敛统计摘要条、筛选栏与批量操作工具栏，消除双层拥挤；统一列宽/对齐、角色状态徽章与操作列 | `UserDetailModal`、`UserForm`、`ImportResultDialog` | 已完成（已实机验收） |
| 1-4 | #5 | `/admin/ai-agents` | `AdminAIAgentsPage` | `pages/Admin/AIAgents/*` | 收敛统计区+搜索栏+表格层次，统一类型/状态/测试/编辑操作列与空错态 | `AgentDetail`、`AgentForm` | 已完成（已实机验收） |
| 1-5 | #2 | `/admin/articles` | `AdminArticlesPage` | `pages/Admin/Articles/index.tsx`、`CategoryManageModal.tsx` | 收敛搜索/分类/状态筛选与右侧动作条对齐，优化标题+slug+状态列密度，明确草稿本页筛选提示 | `CategoryManageModal`、`CategoryEditDialog` | 已完成（已实机验收） |

### 第 2 批：后台核心数据与课堂工作区（5 页）

| 批内 | 原号 | 路由 | 页面组件 | 独占文件范围 | 深度审核与打磨重点 | 关联浮层 | 状态 |
|---:|---:|---|---|---|---|---|---|
| 2-1 | #1 | `/admin/agent-data` | `AdminAgentDataPage` | `pages/Admin/AgentData/index.tsx`、`StatisticsCards`、`UsageRecordPanel`、`TaskAnalysisListPanel`、`SearchBar`、`DetailModal`、`columns`（不含 `GroupDiscussion/` 与独立分析页） | 拆解过挤的 6 指标+3 页签+双行 7 筛选条件顶栏；清晰分层摘要、页签、筛选与数据表，优化空态覆盖层与导出操作对齐 | `DetailModal` | 已完成（已实机验收） |
| 2-2 | #6 | `/admin/group-discussion` | `AdminGroupDiscussionPage` | `pages/Admin/GroupDiscussion/*`、`pages/Admin/AgentData/components/GroupDiscussion/*` | 清理 26 处零散卡片/圆角/边框样式；重构筛选区、会话列表与右侧消息详情分栏比例与留白 | 详情/删除弹窗 | 已完成（已实机验收） |
| 2-3 | #3 | `/admin/assessment` | `AdminAssessmentPage` | `pages/Admin/Assessment/index.tsx` | 统一筛选条、主次按钮、表格列宽与发布/启停状态标识，收敛弹窗表单间距 | 测评快速配置弹窗 | 已完成（已实机验收） |
| 2-4 | #7 | `/admin/classroom-interaction` | `AdminClassroomInteractionPage` | `pages/Admin/ClassroomInteraction/*` | 整合活动筛选、操作栏、表格与分页节奏；优化题型/进行中状态标签与抽屉触发操作 | `ActivityDetailDrawer`、`ActivityFormDialog` | 已完成（已实机验收） |
| 2-5 | #8 | `/admin/classroom-plan` | `AdminClassroomPlanPage` | `pages/Admin/ClassroomPlan/*` | 清理 19 处零散容器样式；优化左侧计划列表与右侧步骤编排/实时控制区对齐与主次操作层次 | `ActivityDetailDrawer` | 已完成（已实机验收） |

### 第 3 批：后台内容、IT 应用与系统设置（5 页）

| 批内 | 原号 | 路由 | 页面组件 | 独占文件范围 | 深度审核与打磨重点 | 关联浮层 | 状态 |
|---:|---:|---|---|---|---|---|---|
| 3-1 | #11 | `/admin/it-technology` | `AdminITTechnologyPage` | `pages/Admin/ITTechnology/index.tsx`、`DianmingManager`、`KnnManager/*`、`ITExamManager`、`itExam/*`、`learning/MindMapManager.tsx`、`learning/MindMapEditorLib.tsx`、`components/AgentConfigModal.tsx` | 统一主目录与各 `?view=` 子视图（5 类分支 / 8 个枚举值）的页面宽度和返回头条（消除 `maxWidth={1320}` 与全宽混用跳变）；理顺开关、分组网格与子管理面板密度 | `AgentConfigModal`、KNN/会考/导图弹窗 | 已完成（已实机验收） |
| 3-2 | #9 | `/admin/informatics` | `AdminInformaticsPage` | `pages/Admin/Informatics/index.tsx` | 清理 15 处旧边框/色板；整合 GitHub 同步状态条、搜索分类栏与讲义列表操作列 | 同步/配置弹窗 | 已完成（已实机验收） |
| 3-3 | #12 | `/admin/it-technology/games` | `AdminGamesManagerPage` | `pages/Admin/ITTechnology/GamesManager.tsx` | 统一顶部搜索/分类筛选（空/错态保持可操作）、上传动作按钮与资源列表列宽对齐 | 上传/编辑弹窗 | 已完成（已实机验收） |
| 3-4 | #17 | `/admin/personal-programs` | `AdminPersonalProgramsPage` | `pages/Admin/PersonalPrograms/*` | 优化横向工作条目排版、应用说明层级与开关/打开按钮间距 | — | 已完成（已实机验收） |
| 3-5 | #18 | `/admin/system` | `AdminSystemPage` | `pages/Admin/System/*` | 精修「系统概览 / Typst 指标」页签下基础信息、前台导航可见性开关与观测指标的栅格对齐与只读数值排版 | — | 已完成（已实机验收） |

### 第 4 批：前台核心门户与公共列表（5 页）

| 批内 | 原号 | 路由 | 页面组件 | 独占文件范围 | 深度审核与打磨重点 | 关联浮层 | 状态 |
|---:|---:|---|---|---|---|---|---|
| 4-1 | #32 | `/home` | `HomePage` | `pages/Home/*` | 纯白微玉编辑风顶带（~78px + 蓝图暗纹 + 日期胶囊）+ 单层 66px 五色模块卡 + 博物馆级全链路神经网络交互舞台（去雾斑留精密点阵与聚焦列带、四档桌面视口 `0` 溢出）+ 极简发丝线页脚，与顶栏 `0px` 对齐 | — | 已完成（已实机验收） |
| 4-2 | #35 | `/it-technology` | `ITTechnologyPage` | `pages/ITTechnology/index.tsx`、`ITResourceDirectory.tsx`、`ClassSelector.tsx`、`RollCallPlayer.tsx`、`ITTechnology.css` | 静默降级未注册开关移除 `.it-partial-banner` 黄条，全高一体壳层左右栏头 `56px` / 底边 `0px` 齐平、四色语义目录无重叠裁切、分类与搜索过滤及 `?view=rollcall` 点名视图全验通过 | 点名视图切换 | 已完成（已实机验收） |
| 4-3 | #30 | `/articles` | `ArticlesPage` | `pages/Articles/index.tsx`、`Articles.css`、`components/ArticleItem.tsx` | 去卡片套娃重构一体化双栏，文章列表标题对齐后台 `14px/500`、摘要 `12px`、左侧图标 `32px` 与骨架屏 1:1 同步，左右栏头 `0px` 齐平且末条无裁切 | — | 已完成（已实机验收） |
| 4-4 | #33 | `/informatics` | `InformaticsPage` | `pages/Informatics/Reader.tsx`、`Informatics.css` | 去双 `PanelCard` 一体化阅读工作区，左右栏头 `56px` / 底边 `0px` 齐平，缩放组与「新标签页打开」同高 `32px` 垂直居中，侧栏讲义收敛为单行标题，列表/大纲分段切换与 75%–150% 缩放交互完备 | 移动端目录抽屉 | 已完成（已实机验收） |
| 4-5 | #38 | `/personal-programs` | `PersonalProgramsPage` | `pages/PersonalPrograms/index.tsx`、`PersonalPrograms.css`、`PersonalPrograms.test.tsx` | 彻底拆除 `.pp-showcase` 套娃展卡、假 UI 图与冗余胶囊，收敛为单层 C1 壳层 + 全幅扁平目录行（`76px`）与四态完备并纳入默认 Vitest 门禁 | — | 已完成（已实机验收） |

### 第 5 批：前台阅读详情、资源库、隐私与会考（5 页）

| 批内 | 原号 | 路由 | 页面组件 | 独占文件范围 | 深度审核与打磨重点 | 关联浮层 | 状态 |
|---:|---:|---|---|---|---|---|---|
| 5-1 | #31 | `/articles/:slug` | `ArticleDetailPage` | `pages/Articles/Detail.tsx`、`pages/Articles/Detail.css` | 升级为 C1 一体化双栏阅读壳（56px 齐平顶栏、左侧目录轨道、68–76ch 舒适行宽、摘要条与 Markdown 代码块/引用/表格排版及错误重试卡） | — | 已完成（已实机验收） |
| 5-2 | #34 | `/informatics/:id` | `InformaticsDetailPage` | `pages/Informatics/Detail.tsx`、`pages/Informatics/Informatics.css` | 对齐列表页 C1 一体化 PDF 阅读壳、56px 顶栏与缩放胶囊、左侧大纲轨、未编译/失败态面板与移动端大纲抽屉 | 移动端目录 Sheet | 已完成（已实机验收） |
| 5-3 | #36 | `/it-technology/games` | `GamesRepoPage` | `pages/ITTechnology/GamesRepo.tsx`、`GamesRepo.css`、`components/GameCard.tsx`、`components/GameDetailModal.tsx` | 重构为 C1 扁平无阴影资源库壳层、分类彩色圆点筛选胶囊、四列网格密度与干净的详情/下载弹窗及空错态 | `GameDetailModal` | 已完成（已实机验收） |
| 5-4 | #51 | `/privacy` | `PrivacyPage` | `pages/Privacy/index.tsx`、`components/PrivacyConsentPanel.tsx`、`PrivacyConsentPanel.test.tsx` | 统一居中阅读容器宽度、同意/撤回语义徽章、授权与最近更新审计时间戳及撤回二次确认弹窗层级 | 撤回确认弹窗 | 已完成（已实机验收） |
| 5-5 | #52 | `/it-technology/exam` | `ITExamPage` | `pages/ITTechnology/ITExamPage.tsx`、`pages/ITTechnology/itExam/itExam.css`、`pages/ITTechnology/itExam/*` | 全面对齐 C1 壳层、六页签导航、倒计时栏、答题卡（修复 Tailwind v3 误编译）与作答区排版，统一 `MockExamHub` 破坏性红色确认按钮并保留草稿/编程运行/交卷全流程 | 交卷/换题/放弃模考确认、成绩复盘与图片灯箱 | 已完成（已实机验收） |

### 第 6 批：智能体任务分析全链路（5 页）

> 若 5 页共用的 `pages/Admin/AgentData/results/SharedResultLayout.tsx` 需要调整，由主控在启动本批前统一改完，子 Agent 不碰该共享文件。

| 批内 | 原号 | 路由 | 页面组件 | 独占文件范围 | 深度审核与打磨重点 | 关联浮层 | 状态 |
|---:|---:|---|---|---|---|---|---|
| 6-1 | #24 | `/task-analysis/new` | `TaskAnalysisNewPage` | `pages/Admin/AgentData/TaskAnalysisNewPage.tsx` | 清理 20 处零散样式；优化四步向导步骤指示条、表单列对齐、预览摘要与底部操作栏 | — | 已完成（已实机验收） |
| 6-2 | #25 | `/task-analysis/compare` | `TaskAnalysisComparePage` | `pages/Admin/AgentData/TaskAnalysisComparePage.tsx` | 优化课次选择筛选栏、多维对比区、结果表格与导出操作对齐 | — | 已完成（已实机验收） |
| 6-3 | #26 | `/task-analysis/:analysisId` | `TaskAnalysisResultPage` | `pages/Admin/AgentData/TaskAnalysisResultPage.tsx`、`results/TaskAnalysisStateShell.tsx` | 统一结果分发页加载态、错误态、返回按钮与页面留白 | — | 已完成（已实机验收） |
| 6-4 | #27 | `/task-analysis/hot/:analysisId` | `HotAnalysisResultPage` | `pages/Admin/AgentData/results/HotAnalysisResultPage.tsx`、`HotPhaseList.tsx`、`HotQuestionTimeline.tsx`、`hotTimeline.ts` | 精修头部元信息、连续时间轴柱线图容器边界、教师时间标记（修复 `teacher_ref` 缺省回退）、阶段列表与原问展开区排版 | — | 已完成（已实机验收） |
| 6-5 | #28 | `/task-analysis/chains/:analysisId` | `ChainAnalysisResultPage` | `pages/Admin/AgentData/results/ChainAnalysisResultPage.tsx`、`pages/Admin/AgentData/components/ChainBeamChart.tsx`、`lib/echarts.ts` | 清理 15 处旧卡片样式；精修问题链筛选条、链束图容器比例与 `MarkLineComponent` 教师锚点线、详情展开与导出栏 | — | 已完成（已实机验收） |

### 第 7 批：后台专用内容与测评工作区（5 页）

| 批内 | 原号 | 路由 | 页面组件 | 独占文件范围 | 深度审核与打磨重点 | 关联浮层 | 状态 |
|---:|---:|---|---|---|---|---|---|
| 7-1 | #20 | `/admin/articles/editor/new\|:id` | `AdminArticleEditorPage` | `pages/Admin/Articles/EditorPage.tsx`、`EditForm.*`、`LineNumberedMarkdownTextArea.tsx`、`components/ArticleMarkdown*`、`ArticlePreviewContent.tsx`、`MarkdownStyleManagerModal.tsx` | 精修编辑顶栏按钮组、元数据折叠表单、分屏编辑/实时预览分隔线与保存状态提示 | `MarkdownStyleManagerModal` | 已完成（已实机验收） |
| 7-2 | #10 | `/admin/informatics/editor/new\|:id` | `AdminTypstEditorPage` | `pages/Admin/Informatics/EditorPage.tsx`、`TypstNoteEditor.tsx`、`typst/*` | 精修左侧属性/目录栏、Typst 代码编辑区与右侧编译 PDF 预览分屏边界、编译状态栏对齐 | `TypstTocDrawer` | 已完成（已实机验收） |
| 7-3 | #21 | `/admin/assessment/editor/new\|:id` | `AdminAssessmentEditorPage` | `pages/Admin/Assessment/EditorPage.tsx` | 精修测评配置表单分组间距、标签宽度、保存/取消底部操作栏对齐 | — | 已完成（已实机验收） |
| 7-4 | #22 | `/admin/assessment/:id/questions` | `AdminAssessmentQuestionsPage` | `pages/Admin/Assessment/QuestionsPage.tsx` | 清理 14 处零散样式；优化题目筛选、批量动作栏、题干截断与行内操作对齐 | 题目编辑/AI 生成/预览弹窗 | 已完成（已实机验收） |
| 7-5 | #23 | `/admin/assessment/:id/statistics` | `AdminAssessmentStatisticsPage` | `pages/Admin/Assessment/StatisticsPage.tsx`、`components/RadarChart.tsx`、`components/ProfileView.tsx` | 清理 14 处旧样式；优化指标卡、成绩/掌握度图表网格对齐、雷达双色对比（深青/靛蓝）与学生作答/初级/三维画像弹窗排版 | 学生作答/画像弹窗 | 已完成（已实机验收） |

### 第 8 批：信息技术课程编辑器与游戏配置（5 页）

| 批内 | 原号 | 路由 | 页面组件 | 独占文件范围 | 深度审核与打磨重点 | 关联浮层 | 状态 |
|---:|---:|---|---|---|---|---|---|
| 8-1 | #13 | `/admin/it-technology/ml-book-editor` | `AdminMLBookEditorPage` | `pages/Admin/ITTechnology/ml/editor/*` | 精修章节树侧栏、顶栏章节与保存状态徽章、默认分屏编辑/预览面板发丝分隔线、空章节草稿引导与工具按钮统一尺寸 | — | 已完成（已实机验收） |
| 8-2 | #14 | `/admin/it-technology/learning/:moduleKey` | `AdminLearningEditorPage` | `pages/Admin/ITTechnology/learning/EditorPage.tsx` | 精修学习书编辑器 56px 顶栏、章节选择（消除重复章号）与编辑/预览分栏视觉层次（保留未保存态提示与离开拦截） | — | 已完成（已实机验收） |
| 8-3 | #15 | `/admin/it-technology/learning/:moduleKey/:section` | `AdminTabEditorPage` | `pages/Admin/ITTechnology/learning/TabEditorPage.tsx` | 精修 56px 工具栏与分段切换器尺寸、左右条目列表与详情编辑区贯穿子顶栏对齐、JSON 校验提示条及空态呈现 | — | 已完成（已实机验收） |
| 8-4 | #16 | `/admin/it-technology/mindmap/:moduleKey` | `AdminMindMapEditorPage` | `pages/Admin/ITTechnology/learning/MindMapEditor.tsx` | 统一导图编辑器 56px 顶部工具栏、默认分栏 Markdown/画布边界、空画布一键插入示例导图与缩放控件对齐 | — | 已完成（已实机验收） |
| 8-5 | #19 | `/admin/games/config` | `GameConfigPage` | `pages/Games/GameConfig.tsx` | 精修密码池配置两列对齐表单、顶栏保存状态胶囊与快捷键提示、等宽数量统计标签、字符规则与重复项校验提示及返回操作 | — | 已完成（已实机验收） |

### 第 9 批：全屏教材与思维导图工作区（5 页）

> 若三门全屏教材共用的 `features/it-technology/learning/BookReader.*` 需调整，由主控在启动本批前统一微调，避免 #40/#41/#42 并行冲突。

| 批内 | 原号 | 路由 | 页面组件 | 独占文件范围 | 深度审核与打磨重点 | 关联浮层 | 状态 |
|---:|---:|---|---|---|---|---|---|
| 9-1 | #40 | `/it-technology/ml` | `MLFullPage` | `pages/ITTechnology/MLFullPage.tsx` | 核查顶部返回与书籍导航对齐、阅读行宽（`68rem`）与页签切换手感，实验详情弹窗统一为 Radix `Dialog` | 实验详情弹窗 | 已完成（已实机验收） |
| 9-2 | #41 | `/it-technology/ai` | `AIFullPage` | `pages/ITTechnology/AIFullPage.tsx` | 与 ML 教材页保持完全一致的顶部工具条、目录密度、阅读排版与实验详情 Radix `Dialog` | 实验详情弹窗 | 已完成（已实机验收） |
| 9-3 | #42 | `/it-technology/agents` | `AgentsFullPage` | `pages/ITTechnology/AgentsFullPage.tsx` | 与 ML/AI 教材页保持完全一致的框架、细节抛光与实验详情 Radix `Dialog` | 实验详情弹窗 | 已完成（已实机验收） |
| 9-4 | #45 | `/mindmaps` | `MindmapGalleryPage` | `pages/MindmapGallery.tsx` | 精修顶部返回/搜索栏、导图画廊卡片网格对齐、标签层级与空态 | — | 已完成（已实机验收） |
| 9-5 | #46 | `/mindmap-preview` | `MindmapPreviewPage` | `pages/MindmapPreview.tsx` | 精修顶部工具栏、缩放/全屏控件对齐、返回路径与画布边框边界 | — | 已完成（已实机验收） |

### 第 10 批：教学游戏、免登录采样、PythonLab 与基准页（5 页）

| 批内 | 原号 | 路由 | 页面组件 | 独占文件范围 | 深度审核与打磨重点 | 关联浮层 | 状态 |
|---:|---:|---|---|---|---|---|---|
| 10-1 | #43 | `/games` | `GamesPage` | `pages/Games/index.tsx` | 精修游戏列表顶栏、筛选与卡片网格密度、空态对齐 | — | 已完成（已实机验收） |
| 10-2 | #44 | `/games/lock-cracker` | `LockCrackerPage` | `pages/Games/LockCracker.tsx` | 精修游戏画板外框、规则说明栏、密码输入与操作按钮对齐 | — | 已完成（已实机验收） |
| 10-3 | #50 | `/games/knn(/:batchId)` | `KnnPage` | `pages/Games/Knn/*` | 精修批次搜索列表、学号核对卡片、六项运动天数及一项运动意向排版与提交确认页视觉节奏 | — | 已完成（已实机验收） |
| 10-4 | #37 | `/it-technology/python-lab(/:id)` | `ITTechnologyPythonLabPage` | `pages/ITTechnology/PythonLab.tsx`、`pages/Admin/ITTechnology/pythonLab/*` | 仅抛光顶部运行控制栏、左右分栏边框与右侧 Debug/优化面板配色对齐，不改画布与 DAP 内部机制 | `OptimizationDialog` | 已完成（已实机验收） |
| 10-5 | #47 | `/xbk` | `XbkPage` | `pages/Xbk/*` | 作为嵌入式基准页做回归检查，统一 6 个弹窗表单间距与按钮顺序，固定桌面筛选栏宽度并修复稀疏数据行纵向拉伸 | 分析/编辑/删除/导入/导出/工作簿 6 弹窗 | 已完成（已实机验收） |

### 第 11 批：登录页、404 与 2 个独立 HTML 入口复核（2 页 + 2 独立入口）

| 批内 | 原号 | 路由 | 页面组件 | 独占文件范围 | 深度审核与打磨重点 | 关联浮层 | 状态 |
|---:|---:|---|---|---|---|---|---|
| 11-1 | #48 | `/login` | `LoginPage` | `pages/Auth/Login.tsx`（仅复核，不重排） | 按边界保留品牌插画、表单与访客流程，仅核查共享控件 token 继承、焦距与对齐无回归 | — | 已完成（已实机验收） |
| 11-2 | #49 | `*` | `NotFoundPage` | `pages/NotFound/index.tsx` | 精修 404 排版居中、品牌标识、错误文案层级、当前路径胶囊与返回首页/上一页按钮风格 | — | 已完成（已实机验收） |
| 11-附 | — | `/games/ai-partner/index.html`、`/mindmap-demo/index.html`（仅开发态） | 独立 HTML 入口 | `frontend/ai-partner/src/leaderboard.css` 等 | 3D 场景与旧导图运行时不动，复核两入口打开无回归（`/mindmap-demo` 按约定在生产构建中剔除）并对齐榜单浮层 `--ws-border-width`/`--ws-radius-lg`/`--ws-shadow-lg` | 榜单浮层 | 已完成（已实机验收） |

> 说明：`/`、`/admin`、`/admin/articles/new`、`/admin/articles/edit/:id` 为路由层重定向入口，不新增页面族。2026-10-20 补录 `/games/knn(/:batchId)` 为 `#50`，2026-11-23 补录 `/privacy` 为 `#51`、`/it-technology/exam` 为 `#52`，合计 **52 个页面族**。

## 第一轮基线回顾（从三份样板到全站）

| 阶段 | 改哪里、做什么 | 可以结束本阶段的证据 |
|---|---|---|
| A · 公共外壳 | `styles/index.css`、`lib/cssTokens.ts`、`layouts/BasicLayout.*`。沿用 `--ws-*`；使用样例的纸白背景、墨绿正文、深青主操作、细边线；杏色只用于演示重点。统一品牌、活动导航和可见焦点，不靠悬停才能找到首页导航。 | CSS/Canvas token 契约通过；五模块跳转、用户菜单及功能开关可用，桌面无整页横向滚动。 |
| B · 学习首页 | `pages/Home/`。上方五个真实模块；下方离线演示 **35→10→8→6→3** 的逐层推断。8 秒一轮、保持当前数字，保留暂停、续播、分步、键盘改像素和减少动态效果。保留原有可配置外链，不嵌入整个 Demo。 | 同一个输入连续循环不被换掉；0 添一横变为 8；离开页面停止动画；切后台页签不重复创建时钟。 |
| C · 学习目录 | `pages/ITTechnology/`。左侧分类、右侧按 AI 课程／课堂工具／公开课／会考练习展示；就地搜索已有条目。不做收藏，不加重复大标题。使用正式开关、课程进度和真实打开动作，非样例弹窗。 | 14 项是配置全开时的基线，不硬编码计数。逐项核对目的地；关闭项、读取失败、无结果、重试和点名返回均有正确表现。 |
| D · 管理后台 | `layouts/AdminLayout.tsx`、`pages/Admin/Dashboard/` 和 `components/Admin/`。独立侧栏和身份区；概览使用真实健康、统计、服务详情。用户、文章、智能体、导航配置保留各自管理页，不移植 Demo 假数据或缩水菜单。 | 教师／管理员／超管只看到自己可用的操作。数据未取得不能显示为正常或 0；筛选、翻页、详情、返回原列表能走通。 |
| E · 将规范应用到其他页面族 | 见上方 52 族分批清单。管理列表走共享筛选栏、表格、分页；公共资源与文章保留分类、阅读行宽和返回位置；课堂互动和分析保留当前活动与数据范围。长内容页、全屏教材、导图、PDF、代码与试卷按自己的工作区处理，避免全局 CSS 抢占滚动或强行套卡片。 | 分组对照代表页（文章列表→正文、XBK、三门教材、课堂、分析、编辑器、会考），同时检查空／错／加载／禁用和权限。特殊页单独记录；不以“继承了 token”代替逐页交互通过。 |
| F · 验收与回退 | 先前端 `type-check`、受影响 Vitest、token/视觉门禁，再跑构建与静态产物检查。桌面检查 1280×800、1440×900、1680×1050、1920×1080；交互用隔离样本。按样板／共享层／专用页拆开差异，合入前可独立撤回。 | 记录命令、基线、浏览器范围和缺口到 `docs/testing/TEST_STATUS.md`；页面可用、视觉确认、真实账号联调、生产发布分别记账。 |

## 非页面交互界面

这些界面不单独占用页面整理顺序，但在宿主页面所在批次一并打磨与检查：

| 类型 | 数量 | 范围 |
|---|---:|---|
| Dialog | 15+ | 重点已登记见 [UI-PAGES.md](UI-PAGES.md)（含文章分类/样式、用户/智能体/AgentData 详情、XBK 6 弹窗、入口搜索、三门课程实验弹窗等） |
| Sheet / Drawer | 3 | 课堂活动详情、Typst 目录、信息学阅读目录 |
| 浮动面板 | 2 | 分组讨论面板、PythonLab 优化对比（另含 `/ai-agents` 挂载的自主检测、课堂互动浮窗） |

详细组件和文件位置见 [UI-PAGES.md](UI-PAGES.md)。

## 完成记录模板

每批（5 页）完成后，在本文件对应行更新状态（`待打磨` → `已打磨待确认` → `已确认`），并补充以下信息到 `docs/testing/TEST_STATUS.md` 或批次汇报：

- 实际修改的组件、样式和共享控件文件。
- 四档桌面尺寸（`1280×800`、`1440×900`、`1680×1050`、`1920×1080`）及必要的窄屏检查结果。
- 搜索、筛选、下拉、页签、主次按钮、分页、空/错/加载状态的真实交互结果。
- 未覆盖的真实数据、权限、模型请求或高风险编辑流程。
- 临时截图和指标证据的外部路径；不把一次性截图提交到仓库。
