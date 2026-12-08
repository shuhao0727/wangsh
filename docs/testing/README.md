# 测试与验证

> 状态：active
> Owner：testing
> 最近复核：2026-12-03（测试入口、CI 触发与功能矩阵）

本页维护验证方法、功能矩阵和证据管理规则。

## 文档

| 文件 | 描述 |
|------|------|
| [TEST_STATUS.md](TEST_STATUS.md) | 当前基线、最近检查摘要和未完成项 |
| [归档索引](../archive/README.md#已归档正文) | 按日期或发布版本查找详细测试批次 |

## 测试体系概览

WangSh 项目采用多层次测试策略：

### 后端测试
- **单元测试**：`backend/tests/` — pytest + pytest-asyncio
- **冒烟测试**：`backend/scripts/smoke_*.py` — 各脚本覆盖指定功能，不能据文件存在认定所有模块已验收
- **长时巡检**：`backend/scripts/soak_*.py` — 仅按需排查专用脚本（原 PythonLab Phase C 服务端 soak 已随 Phase 2 退役）
- 详见 [backend/tests/README.md](../../backend/tests/README.md) 和 [backend/scripts/README.md](../../backend/scripts/README.md)

### 前端测试
- **单元/组件测试**：Vitest + React Testing Library
- **浏览器验证**：直接运行 `frontend/scripts/` 下的 Playwright 脚本，如生产 UI 冒烟；PythonLab 工作台由 Chrome + WebKit 双浏览器人工/专项验证（原旧版后端调试冒烟已随 Phase 2 退役）。仓库未配置独立的 `playwright.config.*` E2E 套件。
- **静态 UI 审计**：`frontend/scripts/ui-audit.mjs` 扫描前端源码并与基线比较。
- 详见 [frontend/docs/TESTING_SETUP.md](../../frontend/docs/TESTING_SETUP.md)

### 生产冒烟
- **全量冒烟**：`scripts/prod-smoke/run.py` — 按模块顺序执行
- **证据安全**：步骤日志与 Compose 服务日志落盘前会统一脱敏；子进程使用环境白名单，结果目录/文件使用私有权限（历史 2.2.x 含子脚本 JSON/Phase C 轮次日志）
- 详见 [scripts/README.md](../../scripts/README.md)

### CI 门禁
- **通用质量**：`ci-quality.yml` 检查仓库配置，运行 pytest、前端脚本测试、Vitest、类型检查、lint 和构建等门禁。
- **文档质量**：`markdown-quality.yml` — 相对链接、锚点、生命周期、归档索引、
  章节数量和动态文档统计
- **PythonLab 专项门禁（Phase 2 已退役）**：原 `pr-pythonlab-owner-gate.yml`、`pr-pythonlab-phasec-gate.yml` 与 `pythonlab-pr-runtime.yml` 及 `backend/scripts/` 沙箱 smoke/soak 脚本已随 Phase 2 浏览器本地 Pyodide 重构下线，现由 `ci-quality.yml` 前端测试与 Chrome/WebKit 真机验收覆盖。
- 详见 [CI/CD 指南](../operations/CICD.md)

## 完整功能验证矩阵

本表定义 Docker 开发模式下需要逐域验证的长期范围。当前结果摘要写入
[TEST_STATUS.md](TEST_STATUS.md)，详细现场证据按日期或版本保留在 `docs/archive/testing/`。

| # | 功能域 | 用户能力与主要入口 | 后端、Worker 或基础设施 | 主要验证入口 |
|---|---|---|---|---|
| 1 | 系统与开发栈 | 首页、管理仪表盘、系统设置 | health、overview、metrics、feature flags、PostgreSQL、Redis、Adminer | `/health`、`/docs`（仅 DEBUG 开启时）、Compose health、`test_health.py`、`tests/system/test_metrics.py` |
| 2 | 认证、会话与用户 | 登录、刷新、退出、按角色与配置验证重复登录、用户列表/导入、角色守卫 | `/auth`、`/users`、refresh token、session guard | `tests/auth/`、`tests/users/`、真实角色边界和替换登录 smoke |
| 3 | 文章与分类 | 文章列表/详情、管理、编辑、分类、Markdown 样式 | `/articles`、`/categories`、缓存隔离 | `tests/articles/`、`smoke_full_deploy.py`、`smoke_feature_suite.py` |
| 4 | AI 智能体 | 智能体管理、对话、SSE、会话详情、使用统计、模型发现 | `/ai-agents`、`/model-discovery`、外部提供商降级 | `tests/ai_agents/`、OpenAPI sweep；默认不调用真实外部 AI |
| 5 | 分组讨论 | 建组、入组、发言、禁言、切组、实时消息、讨论分析 | Redis 锁、Pub/Sub、SSE、Celery | `tests/group_discussion/`、`smoke_group_discussion.py` |
| 6 | Task Analysis | 新建、列表、对比、热点结果、学生问题链结果 | legacy/hot/chains 三类分析 API 和兼容回退 | 5 个 `/task-analysis/*` 页面、分析 API 定向回归 |
| 7 | 课堂互动与计划 | 活动、题目、作答、统计、计划、重置、结束 | `/classroom`、admin stream、Redis/SSE、Celery | `tests/classroom/`、课堂真实角色闭环 |
| 8 | Assessment | 配置、开放时间、题库、答题、评分、统计、个人/小组/群体画像 | `/assessment`、PostgreSQL、可选 AI 降级 | `tests/assessment/`、`smoke_assessment_flow.py`、管理端 4 页面 |
| 9 | 信息学与 Typst | 笔记列表/详情、分类/样式、编辑、PDF、GitHub 同步 | Typst API、异步编译 worker、文件资产 | `tests/informatics/`、`smoke_typst_pipeline.py`、详情/编辑页面 |
| 10 | PythonLab | 课标案例、Pyodide 本地运行、时间旅行调试、自动流程图、AI 助教 | 浏览器本地 Pyodide Worker + 7 个 `/api/v2/pythonlab/*` AI/提示词后端接口 | `frontend/src/features/python-lab/` Vitest、`backend/tests/pythonlab/`、Chrome + WebKit 真机实测 |
| 11 | 学习平台与思维导图 | Chapters、Content、Progress、个人/公共导图、管理编辑 | `/learning`、进度并发 upsert、Mindmap 生产只读边界 | `tests/learning/`、`smoke_feature_suite.py`、运行时/路由回归 |
| 12 | 机器学习、深度学习与大模型、AI 智能体 | 交互课堂、任务单、课程阅读与章节编辑 | 前端课堂运行时、`/ml` 与课程 fallback | 三门课的课堂交互、任务单下载、ML Book CRUD 与课程完整性 |
| 13 | IT 游戏与教学小游戏 | 游戏仓库、上传、下载、Range、日志、密码锁游戏和配置 | IT games API、ZIP/路径安全、下载计数 | `tests/it/`、真实上传/下载/删除闭环、游戏页面 |
| 14 | XBK 选课 | 学生、课程、志愿、选课、统计、导入导出 | `/xbk`、PostgreSQL | `tests/xbk/`、`scripts/xbk/`、`smoke_feature_suite.py` |
| 15 | XXJS 点名 | 班级导入、名单覆盖、点名数据、班级删除 | `/xxjs/dianming` | `tests/xxjs/`、`smoke_xxjs_dianming.py` |
| 16 | 个人节目与公共内容 | 个人节目、公共模块入口、404 页面 | 前端静态内容与权限路由 | 对应页面巡检、404 和路由合同 |
| 17 | 前端交互层 | 当前路由族、Dialog、Sheet、浮动面板、错误边界 | Vite 代理、TanStack Query、懒加载 | Vitest、系统 Chrome、UI audit、`UI-PAGES.md` |
| 18 | 数据库、任务与发布基础 | Alembic、bootstrap、日志脱敏、Celery 注册、两套 Compose | PostgreSQL migration、Redis、`typst-worker`（`typst,celery` 队列）、Caddy | system tests、迁移检查、worker ping、workflow contracts、构建 |
| 19 | 信息技术会考 | 开考、暂存与续答、提交、评分与复核 | 会考题库、套卷、答卷与评分服务 | `/it-technology/exam`、`backend/tests/it_exam/` |
| 20 | KNN 运动习惯采集 | 学生填写与重填，教师管理批次、导出与冻结 | 批次、名单与提交记录 | `/games/knn/:batchId`、`backend/tests/it/test_knn_collection_isolated.py`、`backend/tests/it/test_knn_refill_queries_isolated.py` |

## Docker 逐项测试计划

以下用于已获准的完整栈验收；普通修改按影响选择条目。测试环境、外部模型调用与清理范围先核准，
不可把开发 Compose 名称当作数据隔离证明。原始失败证据和待复核材料保留到结论确认。

1. **范围冻结**：记录分支、dirty worktree、版本和排除目录；测试期间不 reset、clean、
   stage、commit、push 或发布镜像。
2. **启动与基线**：用 `bash start-dev.sh --docker` 或当前等价 Compose 上下文启动开发
   栈，确认固定服务、`/health`、PostgreSQL、Redis、Alembic head 和 worker 注册状态。后端开启 DEBUG 时再检查 `/docs`。
3. **认证先行**：只建立一个管理员浏览器会话，再按管理员、教师、学生和匿名身份验证
   登录、`/auth/me`、refresh、logout、角色路由和越权拒绝。
4. **只读功能**：先验证公开列表、配置、统计、学习内容、模型发现和 OpenAPI GET sweep，
   区分预期 `401/403/404/422` 与真实回归。
5. **状态型功能**：使用唯一 `smoke-*` 前缀逐域执行 CRUD、课堂、讨论、测评、Typst、
   XBK、XXJS、Mindmap、ML Book 和 IT 游戏闭环；记录实际创建的 ID、键和路径，按该清单清理本次合成数据，
   不仅凭前缀匹配删除，保留失败所需的脱敏证据。
6. **异步与实时链路**：验证 Celery（`typst-worker` 统一处理 `typst,celery` 队列）、Typst 编译、Redis Pub/Sub、SSE，以及浏览器端 PythonLab Pyodide 工作台。
7. **完整浏览器面**：从 [App.tsx](../../frontend/src/App.tsx) 核对实际路由范围，
   [UI 路线图](../ui/UI_REDESIGN_ROADMAP.md) 查整理状态，[UI-PAGES](../ui/UI-PAGES.md) 查重点浮层；
   有效 fixture 页面不得出现 page error、失败请求、console error 或意外 `4xx/5xx`。
8. **代码门禁**：按改动范围运行 pytest、Vitest、前端脚本、TypeScript、构建、Python
   governance、workflow contracts、Markdown contracts 和 `git diff --check`。
9. **日志与残留**：检查 backend、frontend、worker、PostgreSQL 和 Redis 日志；核对本次创建的
   动态容器、测试数据、PDF/ZIP、账号、refresh token 与 Redis key 已按清单收尾；
   尚需复核的截图、报告和日志登记保存位置，不按残留自动删除。
10. **结果沉淀**：在 `TEST_STATUS.md` 更新当前摘要，详细批次按日期或版本归档；
    临时驱动与证据按下方规则处理，不把本地验证误写成 GitHub、Docker Hub 或生产部署完成。

## 测试文件和结果清理规则

- `backend/tests/test_*.py`、模块 `tests/`、Vitest 用例和已接入 CI 的 smoke/soak 属于
  长期回归资产，测试后保留。
- 一次性排障 `.py`、临时浏览器驱动默认放仓库外 scratch。截图、JSON 报告和 `test-results/`
  先判断是否承载无法重现的现场证据；结论已承接且不再依赖原件时才按授权删除。
- 删除仓库内测试或脚本前，确认已有等价替代，或对应功能已明确退役；核对并处理 workflow、README、
  npm 命令、生产 smoke 编排和代码引用，删除脚本还要在对应目录 `README.md` 记录清理原因。
- Git 已忽略且未跟踪的 pytest 缓存可在本地保留。清理 `__pycache__`、构建缓存和开发依赖时，先核对是否仍在使用。
- 统一整理与删除条件见[文档规范](../DOCUMENTATION_RULES.md#删除规范)，本页只补充测试对象的要求。

## 相关文档

- [CI/CD 指南](../operations/CICD.md) — 工作流与门禁
- [部署指南](../operations/DEPLOY.md) — 发布与环境约束
- [UI 路由与浮层入口](../ui/UI-PAGES.md) — 路由来源、重点浮层组件与路径
