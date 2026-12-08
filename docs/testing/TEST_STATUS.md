# 当前测试状态

> 状态：active
> Owner：testing
> 最近更新：2026-12-08

## 基线与边界

最近一次生产部署是 **2026-12-07 的 2.4.2**（继同日 `2.4.1` 部署之后）。构建源为 `27acb438`，当天 09:38–09:40（北京时间）完成停写配对备份（`paired-20261207-093823`）与六个应用容器切换，本版无新增 Alembic 迁移（保持 `20261206_0001`），PG/Redis 原容器未动，回退目标为 `2.4.1`。[2.3.3 生产部署记录](../archive/testing/2026-12-03-release-233.md) · [2.3.1 生产验收记录](../archive/testing/2026-12-02-release-231.md)

## 本轮结果

| 日期与环境 | 已验证内容 |
|---|---|
| 12-08 · `feat/pythonlab-redesign` Phase 2 本地收尾验收（分支待合入与发布） | 完成 PythonLab Phase 2 后端 Docker/WS/AST/沙箱下线及 4 业务镜像收敛、文档同步。本轮在本地通过：后端迁移守卫（53 文件）、Python 治理（`check` 与 `--base-ref 8113065f` 均 `errors=0 / warnings=92 / files=382 / functions=2768`）、后端定向 `pytest`（`248 passed, 53 skipped`，无专用 PG 跳过项）、自含端点警告合同（`19/19 OK`）、`test_release_images.py`（`24/24 OK`）、版本一致性（`2.4.2`）；仓库/部署/Compose/Caddy 合同（10 组 `.test.mjs` 共 `140/140`、`test_dev_processes.py` `35/35 OK`、`test_caddy_contract.py` `38/38 OK`、9 份 shell `bash -n` 及 prod/dev `docker compose config` 含 4 张业务镜像）；前端 `type-check`、`test:scripts`（`38/38`）、`token:check:ci`（0 未定义 / `20473 references`）、`ui:audit:ci`（`758 files / 61 hits`）、主站 Vitest（`151 files / 1,138 passed`）、`test:ai-partner`（`4 files / 59 passed`）、`eslint src`（`0 errors / 442 warnings`）与 `build:check`（双目标构建 + bundle budget 通过，Entry JS raw `636.6 KB` / Worker JS raw `1604.5 KB` / Total JS raw `15344.1 KB`）；Markdown 合约统计为 `128 files / 924 links / 0 missing`、`markdown-contracts.test.mjs` `15/15` 通过。未含全量后端全套、真实 Docker 构建及生产切流。 |
| 12-07 · 2.4.2 镜像发布与外网生产切流验收 | `main` 构建源 `27acb438` 完成六张 `linux/amd64` 镜像（`2.4.2`）构建与推送，`verify-local-images`（8/8）、`verify-release-set` 与本地 `RepoDigests`（6/6）一致，`SIM_VERSION=2.4.2 SIM_CLEANUP=true` 退出 0。发布前通过版本与环境一致性、仓库/网关合约（61 项 + `test_caddy_config.sh`）、后端迁移守卫、Python 治理（0 errors）、定向 `pytest`（555 项）、前端 `type-check` / ESLint 0 错误 / `token:check:ci` / `ui:audit:ci` / `test:scripts`（43 项）/ `test:ai-partner`（59 项）/ Vitest（203 文件 / 1,424 项）/ `build:check`。生产 `wangsh.cn` 配对备份后仅切换六应用容器（PG/Redis 原容器与 `20261206_0001` 迁移未动），经外网 `http://wangsh.cn:6608` 核验 `/api/health` 返回 `2.4.2 healthy`、`/` 与 `/assets/*.js` 单条 `Cache-Control` 正常、`/games/ai-partner/` 200 且缺失资源 404、容器日志无异常、Playwright 4 路由 `0 pageErrors / 0 unexpectedHttpErrors`。 |
| 12-07 · 2.4.1 界面精修与镜像发布验收 | `main` 构建源 `2ebae3cb` 完成六张 `linux/amd64` 镜像（`2.4.1`）本地构建与 Docker Hub 推送，`verify-local-images`（8/8）、`verify-release-set` 与本地 `RepoDigests`（6/6）一致。版本与环境一致性、工作流合约 61 项、双目标 `type-check`、ESLint 0 错误、`token:check:ci`、`ui:audit:ci`、`test:scripts`、`test:ai-partner`（59/59）、Vitest（201 文件 / 1,414 项）与 `build:check` 全通过；真实 Chromium `1440×900` 全页截图复核 0 `pageErrors`；隔离生产模拟 `SIM_VERSION=2.4.1 SIM_CLEANUP=true` 退出 0。 |
| 12-06 · 2.4.0 本地镜像与全栈升级验收 | `main` 构建源 `5542dce1` 完成六张 `linux/amd64` 镜像（`2.4.0`）本地构建与 Docker Hub 推送，`verify-local-images`（8/8）、`verify-release-set` 与本地 `RepoDigests`（6/6）一致。版本一致性、合约测试 107/107、迁移守卫（53 文件）与 Python 治理（`--base-ref origin/main`，`errors=0`）、前端 Vitest（201 文件 / 1,414 项 + ai-partner 59 项）、`type-check`、ESLint 0 错误、`token:check:ci`、`ui:audit:ci` 及 `build:check` 通过。默认隔离生产模拟 `SIM_VERSION=2.4.0` 退出 0；`SIM_RUN_PROD_SMOKE=true` 为 10 PASS / 2 WARN / 2 脚手架 FAIL（13/13 UI 路由 0 报错、`typst-pipeline` 与 3 项 PythonLab 沙箱/DAP 全通过；`auth-replaced-login-ui-smoke` 因 `AUTH_ADMIN_MULTI_SESSION=True`、`group-discussion-flow` 因合成空库未配模型密钥返回 503 失败，后端 0 个 500）。 |
| 12-03 · 生产 2.3.3 切流与局域网验收 | 隔离容器完成生产库 `pg_restore` 与 `alembic upgrade/downgrade/upgrade` 演练；正式切换后六应用容器全 `healthy`、`.Image` 6/6 一致、PG/Redis 未动。局域网核验 `/api/health` 返回 `2.3.3 healthy`，匿名 `/auth/me` 401，公共开关 15 键 `no-store`，公开课 4 分类/3 门内置课 `no-store`，公开讲义 50/50 `pdf_ready`，库计数一致且新代码生效；Playwright `1440×900` 访问 6 个核心路由全部 200、0 报错且单次批量公共开关。CI `47066281958` 的 `repo-config`/`backend-pytest`（4,209 项）与本地全量前端门禁（含 `ui:audit:ci` 260 命中）全部通过。 |
| 12-02 · 生产局域网（2.3.1） | 健康接口返回 `2.3.1 healthy`，匿名访问 `/api/v1/auth/me` 返回 401。浏览器只读检查确认机器学习 12/12、深度学习与大模型 10/10、AI 智能体 10/10 课在线，三门课默认课堂均正常渲染，控制台与页面报错均为 0。公开讲义 50/50 标记为 `pdf_ready`。 |
| 12-01 · 本地前端 | AI 智能体终审时，全仓前端 Vitest 192 个文件、1,384 项通过。双桌面视口走通 10 课全部 50 个步骤，类型检查与双目标构建通过。[各课终审与历次测试原文](../archive/testing/2026-12-02-test-status-batches.md) |
| 12-03 · 本地开发与隔离验证 | 运行中开发库经只读事务核对，revision 为 `20261202_0001`，与工作树 head 一致。开发浏览器走查 12 个访客地址；隔离栈完成选课、点名、测评、学习书与异步讲义编译流程。未做整班并发验收。 |
| 12-03 · PERF-01 | 隔离 PostgreSQL 16 / Redis 7 对照 10 个 SSE 帧，33 SELECT、22 GET 降为各 11 次（含订阅前一次），退出后下一帧终止。选课三组筛选元数据合并为 1 次请求、1 条 SQL，8 种参数组合与旧结果一致。Chrome 使用合成响应验证刷新与班级选择。隔离 PG 载入 24,000 条学生、24,000 条选课、240 条课程，预热后交替执行旧三请求并行／新单请求各 20 轮，元数据 ASGI 调用中位数从 12.06 ms 降至 10.24 ms（不含鉴权、浏览器网络和页面渲染）。 |
| 12-03 · 公共开关与管理页状态 | Chrome 开发模式下首页、信息科技目录和管理只读页每次完整加载各发 1 条公共开关 GET（此前 10、28、18 条）。真实开发栈访客目录共 3 条 API 读取，含 2 条独立的公开课目录请求。隔离 PostgreSQL 16 验证 15 个白名单键与原接口值一致，批量读取为 1 条 SELECT。已验证旧后端逐键回退、换账号取消回退、重试遇到迟到响应；后台 IT 开关管理页已修复刷新与保存双向互斥、StrictMode 迟到响应防护及只读/超管刷新失败项显示“未获取”，经 Chrome 延迟响应实测。前端主套件 195 文件 / 1,422 项、双目标 `type-check`、ESLint 与后端开关/指标 39 项通过。 |
| 12-03 · 限流与小组讨论 429 修复 | 后端 `tests/auth/` 453 项、`tests/group_discussion/` + `test_pythonlab_v2_flow_syntax_behavior.py` 全部通过（覆盖同 NAT 登录/刷新/PythonLab 语法检查并发不互限、同账号 2s / 同族 5s / 整 IP 突发窗口 429），迁移守卫与 Python 治理（`--base-ref d8541e25`）`errors=0`。真实开发栈（PG 16 + Redis 7 + Chrome 零 mock）实测同 IP 并发登录/刷新/语法检查 0 误杀 429、小组讨论 429 冷却横幅/禁点与返回原组全链路通过（0 残留测试数据）。 |
| 12-03 · 仓库文档 | Markdown 合约统计为 `128 files / 920 links / 0 missing`。文档合约测试 15/15、开发配置与启动脚本合同 13/13 通过；开发模板 Compose 渲染通过。 |

## 未验证与保留项

2.3.3 生产验收未覆盖学校真实 NAT 整班并发登录/刷新/小组讨论、PythonLab 真机调试和压力测试，也未从本机代理复测公网域名。[2.3.3 未覆盖与后续](../archive/testing/2026-12-03-release-233.md#未覆盖与后续)

真实课堂并发等跨批次事项见[项目未结台账](../plans/project-consolidation.md#未结事项)。历史失败、复验命令及各批限制均保存在[测试归档索引](../archive/README.md)所列批次中。
