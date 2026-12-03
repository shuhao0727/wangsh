# WangSh 项目规则

适用于 `/Users/wsh/wangsh` 及其工作树。通用协作遵守 `/Users/wsh/.codex/AGENTS.md`；
本文件只规定 WangSh 项目约束，不扩展到其他项目。

## 1. 工作方式与入口

结合教师与学生的使用场景，从前端、后端、数据库和部署全链路判断需求。从根 README 进入开发流程，按任务查对应文档和当前源码。版本以依赖清单为准。
中文交流、授权范围、已有改动保护、并行协作和证据要求沿用全局规则。

| 任务 | 先查入口 |
|---|---|
| API、认证 | `docs/development/API.md`、`docs/features/AUTH.md` |
| 文档整理 | `docs/DOCUMENTATION_RULES.md` |
| 部署、CI | `docs/operations/DEPLOY.md`、`docs/operations/CICD.md` |
| PythonLab | `docs/features/PYTHONLAB.md`、相关 smoke/soak 说明 |
| 测试、脚本 | `backend/tests/README.md`、相应 `scripts/README.md` |

项目采用 React/TypeScript/Vite 与 FastAPI/SQLAlchemy/PostgreSQL/Redis/Celery；具体版本以依赖文件为准。
本地常用端口为前端 `6608`、后端 `8000`，启停入口为 `bash start-dev.sh` / `bash stop-dev.sh`。

## 2. Git、分支与工作树

- **commit、push、tag 分别按用户明确指令执行**；验证通过不代表获准提交，提交授权也不自动包含推送或部署。
- 禁止为清空工作区而提交、回滚或删除。未经明确授权，不用 `reset --hard`、`checkout --`、强推等破坏性操作。
- 暂存时显式列文件，禁止 `git add -A` / `git add .`。提交前检查状态、实际暂存差异及新增模块、测试、配置是否齐全。
- 默认 `main` 为集成主线，功能与跨模块修复用短期任务分支；Codex 新分支用 `codex/<主题>`。优先复用合适的分支/工作树，不因新开聊天重复创建。
- 同步前核对提交、上游、领先/落后及已暂存、未暂存、未跟踪内容；先保全并处理重叠修改，默认仅快进 `main`。有分叉先确定整合方式，不自动重写历史。
- 远端状态须联网核准；无法核准时注明是本地缓存。不同任务按可独立审查的范围组织，保留代码与必要测试的完整依赖。
- 切换源码基线、移动或删除工作树前，核对进程目录、Compose 来源、数据挂载、忽略的配置和验收证据。仍被运行环境使用的目录保留原位。
- 分支、工作树、标签、stash 分别判断。分支已合并不代表目录可删；stash 基底已合并不代表其改动已合入。获准清理后，仍须核对独有内容、用途和恢复方式。

## 3. 前端与交互

- 桌面界面沿用已定稿的 C1 玉露清岚浅色主题。排版、表格、工作区对齐、控件尺寸、纯文本摘要和静默刷新按照 [UI 规范](docs/ui/EMBEDDED_UI_STYLE_GUIDE.md) 第 4、7、14 节；颜色见 [语义色规范](frontend/src/styles/COLORS.md)，角色见 [角色矩阵](frontend/src/styles/ROLES.md)。
- CSS 变量源为 `frontend/src/styles/index.css`。Canvas 等不解析 CSS 变量的场景复用 `frontend/src/lib/cssTokens.ts`；改配色时同步其受测试约束的 fallback。
- 优先复用 `components/ui`、`components/Admin`，Admin 页面沿用 `AdminPage`、`AdminTablePanel`、`AdminFilterBar`、`ws-c1-stat-inline` 和 DataTable 系列；按钮与筛选控件统一 `--ws-control-height`（`32px`，紧凑档 `28px`、大尺寸 `38px`，圆角 `--ws-radius-sm: 0.5rem`），分页、列宽、空状态沿用现有默认值。
- 数据请求沿用 `services`、`hooks/queries`；TanStack Query 使用统一 `queryKeys`，提示使用 `showMessage`。
- 保留 Monaco、Graphviz、Typst、PDF、Xterm、PythonLab、markdown-vendor 的懒加载边界。大列表分页或虚拟化；有实际重计算时再考虑缓存。
- 优先使用现有 token、布局和样式，不随意新增 CSS 文件；页面滚动遵循现有 Admin/Layout 模式。
- PythonLab 调试按钮默认用原生 `title`、`aria-label`。涉及 tooltip、hover、pointer、focus 或调试切换时，验证 Chrome channel 与 WebKit 的真实点击、多断点连续 Continue；不能只用 JS click 或默认 Chromium 代替。

## 4. 后端、数据库与性能

- 路由、业务、模型、schema 分别沿用 `backend/app/api`、`services`、`models`、`schemas`；使用已有 `AsyncSession` 与依赖注入。
- 权限沿用 `backend/app/core/deps.py` 的用户/角色依赖，不绕过鉴权；Redis、Celery、SSE 保持既有降级和鉴权约定。
- 写入遵守业务事务边界，由该边界负责提交和失败回滚；不要在底层函数随意 commit，破坏上层操作的原子性。
- 新模型确保被 `backend/app/models/__init__.py` 导入。表结构、索引、约束、枚举和持久字段变更走 Alembic，先说明影响与回退方式，不用启动建表或裸 SQL 替代生产迁移。
- 展示、筛选优先复用现有字段。批量修复历史数据须明确范围、授权、恢复与验证方法；不顺手改业务数据。
- 查询优先批量处理，过滤与聚合下推 SQL；避免随数据量增长的循环 IO 和 N+1。确需有界逐条查询时说明上限与理由。
- 列表、分析输入、导出和内存加载必须有上限、分页或流式策略。数据处理与热点路径说明复杂度和规模增长影响，普通小改动无需形式化分析。
- 索引按实际查询、执行计划和写入代价决定；不能因列出现在 WHERE/JOIN 就直接建索引。新增后在合适环境用代表性数据验证。
- 性能优化至少提供查询次数、耗时或内存的一项前后实测；条件不足时明确未验证。允许必要迭代，不为“一次写对”拒绝修复，也不绕过质量门禁。
- 代理相关故障先核对 DNS、连接与后端安全策略；能访问不等于安全。SSRF 边界按 [AI 智能体说明](docs/features/AI_AGENTS.md) 核对，不为连通测试擅自扩大白名单。

## 5. 验证与记录

- 按改动选择最小可靠验证；前端 TS/样式改动至少在 `frontend/` 运行 `npm run type-check`，交互改动补真实浏览器验证。
- 前端按需运行 `npm run test`、`npm run lint`、`npm run build`；后端按测试说明在 `backend/` 运行相关 `pytest` 用例，不默认跑全套或连接生产数据。
- 改后端 Python 后，提交前在 `backend/` 运行 `python scripts/check_migration_guard.py` 与 `python scripts/check_python_governance.py check`，并加 `--base-ref <上次 CI 全绿的提交>` 比较：CI 在 pytest 之前执行这道门禁，复杂度基线只允许下降；上一次 CI 若提前失败，推送前 SHA 可能已含未被拦下的回归，不能当比较基准。
- PythonLab 按影响运行 smoke/soak；数据库、队列、真实模型等依赖未覆盖时单独说明，单元测试不能代替端到端验收。
- 启动前后按第 7.0 节核对实际连接；备份与启动使用同一目标。运行时验证和数据写入按已授权范围执行。
- 结论记录基线、环境、命令、实际结果和缺口。线上问题优先用获准的脱敏样本；日志仅保留必要、脱敏、限长的信息。
- 重要判断用当前源码、实际产物或独立验证交叉核对；有新改动、失败或未解疑点时再扩大检查。具体结果归入测试文档。

## 6. 发布与部署

- 默认先本地开发、验证，再集中发布；生产重建、重启、部署和迁移按已确认的范围与窗口执行，未授权先确认，不反复询问同一授权。
- 开发用 `docker-compose.dev.yml`，生产用 `docker-compose.yml`；不要混用或同时启动冲突的栈。
- 生产镜像走 `docker compose build` 或既有部署脚本；构建后运行 `bash scripts/deploy.sh verify-local-images`，确认镜像及目标平台。
- 发布以明确的构建提交为准，标签必须指向该提交；已发布标签不强推重写，需要订正时按授权新增标签。核对源码版本、构建记录、release-set、镜像 digest 与运行实例。
- 部署后同时检查健康、代码特征与关键行为；确认实际镜像和挂载来源，不能用“文件已复制到服务器”或“已 restart”代替生效验证。
- 发布方向为本地源码 → main → 服务器；服务器发布目录不作为开发来源。同步后核对运行代码和配置，保护环境密钥、数据及备份。
- 开发镜像沿用 `:dev`，正式镜像用发布版本；清理前核对容器、Compose、PythonLab 按需引用，不按标签年龄或数字大小判断用途。

发布细则：[构建源与标签](docs/operations/DEPLOY.md#标签必须打在构建源上血泪教训)、
[镜像命名与整理](docs/operations/DEPLOY.md#镜像命名与整理)、[版本管理](docs/operations/DEPLOY.md#版本管理)。

## 7. 文档、脚本与清理

文档归属、移动、归档、证据保留和文档检查按 [文档维护规范](docs/DOCUMENTATION_RULES.md) 执行。
跨模块脚本放 `scripts/`，模块脚本就近维护；一次性探针放仓库外临时目录。

### 7.0 运行环境唯一入口

- 本地开发栈从主仓库 `/Users/wsh/wangsh` 的 `start-dev.sh` 启动，首次使用 `.env.dev.example` 创建 `.env.dev` 并填写独立开发凭据；禁止缺文件时回退生产 `.env`。`.env.local` 只用于本机个人覆盖，最终生效值必须通过启动核验。
- 开发库端口固定 5433：宿主 5432 常被本机 Homebrew PostgreSQL 占用，`docker-compose.dev.yml` 把容器 5432 发布到 5433。改端口须同时改 compose 与 `.env.dev`。
- 开发 Compose 数据目录在 `data/dev/`（postgres、redis、uploads、typst_pdfs、pythonlab），生产用 `data/` 或已核准命名卷；本地进程上传/PDF 默认与开发挂载一致，PythonLab 原生工作根另按有效配置核对，不以容器内同名路径证明宿主隔离。启动前用 canonical Compose 配置和实际连接核验，不能只比较 YAML 文本；未能确认时停止后续启动。
- 启动后先核对 `/health` 与 6608 可达；本地进程的 `DATABASE_URL` 指向开发发布端口 `127.0.0.1:5433`，全容器模式指向开发服务 `postgres:5432`。生效连接必须与启动前核验目标一致，任一不符就停止，不继续写操作。

### 7.1 计划单源与变更日志

- **一个任务一份现行计划**。同一任务只保留一份 `active` 计划；新计划替代旧计划时，`active` 只落在最新那份，旧计划改 `superseded` 并写明替代入口，不并存、不各自演化。
- **每份现行计划从头部开始写「当前状态」**：更新日期、当前阶段、下一步、阻塞项；正文按阶段推进，不按时间流水追加。任何人打开最上面一段就能知道现在该做什么。
- 新问题统一登记在 `docs/plans/project-consolidation.md`，沿用既有编号；涉及现行计划时，从计划引用该项并标明是否阻塞。
- **变更留痕**：计划头部或附录维护按日期倒序的简短变更日志，一行一条，写清改了什么、为什么改；不删历史行，不靠覆盖旧文件表示变更。
- **交接摘要与计划分离**：接力摘要写过程与上下文，计划写目标、阶段和当前状态；计划移动、归档时同步其入口和引用。

## 8. 规则维护

项目规则正文统一维护在本文件，仓库根 `AGENTS.md` 是 Codex 入口，只引用正文。用户已授权维护经验证的长期项目约定；
只读任务除外。修改后回读并说明，本授权限于项目规则。
