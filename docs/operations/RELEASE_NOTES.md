# 发布与运维记录

> 状态：active
> Owner：release-ops
> 最近整理：2026-11-04
> 归档条件：版本记录不再承担当前指导作用，独有证据保留并更新索引后归档。

本文按版本和日期保留变更、配置影响、发布证据与回滚点。下方“已部署”“未发布”均为
对应批次的记录，不代表当前生产状态；本次只整理目录与历史分层，未重新验证历史发布。
当前操作见 [部署指南](DEPLOY.md)，实际验收见 [测试状态](../testing/TEST_STATUS.md)。
2026-10-31 及更早的未发布批次记录已删除（lucid 工作树已删除、改动未合入 main）。
2026-10-24 及更早的正式版本记录见 发布历史（正文已清理）。

近期版本：[2.5.3](#253-正式发布与生产部署)、[2.5.2](#252-正式发布与生产部署)、[2.5.1](#251-正式发布与生产部署)、[2.5.0](#250-正式发布与生产部署)、[2.4.2](#242-正式发布与生产部署)、[2.4.1](#241-正式发布与生产部署)、[2.4.0](#240-正式镜像发布已由-241-跳过部署)、[2.3.3](#233-正式发布与生产部署)、[2.3.2](#232-正式镜像发布已由-233-跳过部署)、[2.3.1](#231-正式发布与生产部署)、[2.3.0](#230-正式发布与生产切换)、[2.2.13](#2213-正式镜像发布)、[2.2.12](#2212-正式镜像发布)、[2.2.11](#v2211安全修复与复审修复2026-11-17-镜像已发布生产待部署)、[2.2.10](#v2210pythonlab-调试容器断网与启动恢复2026-11-06-已部署)、[2.2.9](#v229228-审查修复2026-11-06-已部署)、[2.2.8](#v228linux-docker内dap通道2026-11-04-已部署)、
[2.2.2](#v222ai-伙伴评分真正可用2026-10-29-0950-已部署)、
[2.2.1](#v221dify-连续对话与评分修复s4-缺陷性能与前端体验2026-10-28-2339-已部署)、
[2.2.0](#v220代码审查瘦身热点归类与使用记录详情2026-10-26-2052-部署)。

历史命令中的 `build_images.sh` 已删除，仅供追溯；当前构建入口为
`scripts/deploy.sh build` 或 `scripts/deploy.sh build-amd64`。

## 2.5.3 正式发布与生产部署

- 2026-12-19，`main` 含首页神经网络交互图 Canvas 重构 `25b8fc80` 与全站 C1 玉露清岚视觉去重框收敛 `414ffe9d`、构建源 `4dba82cfc783fb861d5f55a66d79d8da95d983af`。附注 tag `2.5.3`（对象 `ffce1e55c19e6cedcdfb66b0e802436020bf271b`）指向构建源。本版使用上游 Debian 源执行本地 `DEBIAN_MIRROR=http://deb.debian.org/debian DEBIAN_SECURITY_MIRROR=http://deb.debian.org/debian-security ENV_FILE=.env.example bash scripts/deploy.sh build-amd64` 完成四张 `linux/amd64` 业务镜像构建并经 `push-amd64` 推送 Docker Hub，推送前确认 `:2.5.3` 四个标签均不存在；`verify-local-images`、`SIM_VERSION=2.5.3 SIM_CLEANUP=true bash scripts/deploy.sh simulate` 及远端 manifest digest 与本地 `RepoDigests` 4/4 一致。
- `release-set-2.5.3.txt` 原文件 SHA-256 为 `5b6d582b4157472c9fdca2e3ece4dae61b2aa9d190ba5dc3b8e7911026d54720`：
  - `shuhao07/wangsh-backend:2.5.3` → `sha256:b827d0478a25a52e3c009534c24a791eb6e9c64ae75847d4bedd37106ea60f71`
  - `shuhao07/wangsh-typst-worker:2.5.3` → `sha256:44f7f5bfec2ca98661edf67448c4cd4109f3872f7052749ac83afa5ec3a6b94b`
  - `shuhao07/wangsh-frontend:2.5.3` → `sha256:57bca17429bbebfa8478e6523eb0a54128f0f69e7aac03ab3a5c8bf0498df01b`
  - `shuhao07/wangsh-gateway:2.5.3` → `sha256:6bfa6bb0e9f0f29f6d7b35d51086801c2afd2025b0d3e140939fd787177c6581`
- 主要变更（131 个纯前端文件，`+2165 / -2628`，无后端、Caddy 或 Alembic 迁移变更）：
  - **首页神经网络交互图 Canvas 重构（`25b8fc80`，8 文件）**：新增 `networkCanvasRenderer.ts` 与 `networkCanvasRenderer.test.ts`，将首页手写数字识别网络从 SVG 重构为物理光流 Canvas 2D 渲染（含跨层彗星光流、节点轻涟漪、减少动态瞬时收敛与神经元命中检测），并同步精简 `NetworkDiagram.tsx` / `DigitNetwork.tsx` / `DigitNetwork.css`。
  - **全站 C1 玉露清岚去重框与阴影收敛（`414ffe9d`，123 文件）**：收敛 `--ws-color-border` / `--ws-color-border-secondary` 与非浮层阴影，前台壳宽 2K/4K 温和封顶 `1680px`，统一清理基础布局、`Admin` 公共组件及前后台页面的嵌套边框与冗余底盒。
- 发布前验证：版本与环境一致性（`2.5.3`）、仓库与部署脚本合约（`155/155`）、前端双目标 `type-check` / ESLint（`0 errors / 377 warnings`）/ `token:check:ci`（`0 undefined / 19363 references`）/ `ui:audit:ci`（`823 files / 82 hits`，较 `2.5.2` 下降）/ `test:scripts`（`41/41`）/ `test:ai-partner`（`4 files / 59 passed`）/ 全仓 Vitest（`169 files / 1,209 passed`）/ `build:check`（313 chunks，Entry JS raw `641.5 KB` / Worker JS raw `1615.3 KB` / Total JS raw `15351.6 KB`，较 `2.5.2` 下降 12 KB）；隔离生产模拟 `SIM_VERSION=2.5.3 SIM_CLEANUP=true`（退出 0，清理零残留）。
- 生产切换与局域网验收（`192.168.5.3` / `http://192.168.5.3:6608`；切换时外网 `wangsh.cn:6607`/`6608` 不可达）：2026-12-19 17:23–17:24 确认进行中课堂活动为 `0` 后完成停写、配对备份 `/home/shuhao/wangsh-releases/2.5.3/backups/paired-20261219-172301`（`postgres.dump` 35M 经 `pg_restore --list` 校验 1005 行 + `redis.rdb` 24K + `SHA256SUMS`），4 张镜像由本机经局域网 `docker save | gzip -1 | ssh ... docker load` 传输并在 `image-verify-253.json` 核验 4/4 `RootFS.Layers` 与 `linux/amd64` 一致，经 `docker-compose.offline-2.5.3.json`（`--no-deps --no-build --pull never`）切换 4 个应用容器全部 `healthy`。`wangsh-postgres` 与 `wangsh-redis-1` 原容器（`StartedAt=2026-12-17T10:04:34Z`）及数据集未动，Alembic 保持 `20261208_0003 (head)`，`current` 已切换指向 `2.5.3/source`；`wangsh-typst-worker` `celery inspect ping` 返回 `OK pong`，`wangsh-frontend` `/usr/share/caddy/pyodide/` 仅有 `0.29.5`，4 容器切换后日志 `0` 报错（后端仅 `uvicorn.error` 常规启动 `INFO`）。局域网 `http://192.168.5.3:6608` 实测：`/api/health` 返回 `2.5.3 healthy`（`debug_mode=false`）、匿名 `/api/v1/auth/me` 与 `/api/v1/ai-agents/active` 均 `401`、`/` 返回 `200` 且单条 `no-cache, no-store, must-revalidate`、`/assets/index-CflwtDrH.js` 与 `/pyodide/0.29.5/pyodide.mjs` 均 `200` + `immutable`、旧 `/pyodide/pyodide.mjs` `404`、`/games/ai-partner/` `200` 且缺失资源 `404`、`/favicon.svg` `200` + `no-cache`；真实 Chrome 访问 `/home`、`/`、`/login`、`/it-technology`、`/it-technology/python-lab/var_swap`、`/games/ai-partner/` 均 `0 pageErrors / 0 badHttp / overflowX=0`，`/home` 新 Canvas 神经网络图（`1000×357` CSS / `994×355` 画布）像素渲染正常。回滚锚点保留为 `2.5.2`（`/home/shuhao/wangsh-releases/2.5.2/source/docker-compose.offline-2.5.2.json`、服务器已驻留 `:2.5.2` 镜像及本次 `paired-20261219-172301` 备份，无库表结构变更）。

## 2.5.2 正式发布与生产部署

- 2026-12-09，`main` 含日志治理提交 `9aaad6a6` 与 Pyodide 修复提交 `7708492`、构建源 `bab73334a69f082784c61d037e08e89c4a272970`。附注 tag `2.5.2`（对象 `6a1fef732c846d5b8a61427ff5f356c213c1867d`）指向构建源。本版因默认阿里云 Debian 镜像拉取 `fonts-noto-cjk` 停滞，按 `DEPLOY.md` 改用上游源执行本地 `DEBIAN_MIRROR=http://deb.debian.org/debian DEBIAN_SECURITY_MIRROR=http://deb.debian.org/debian-security ENV_FILE=.env.example bash scripts/deploy.sh build-amd64` 在 41s 内完成四张 `linux/amd64` 业务镜像构建并经 `push-amd64` 推送 Docker Hub，推送前确认 `:2.5.2` 四个标签均不存在；`verify-local-images`（6/6 `linux/amd64`）、`verify-release-set` 及远端 manifest digest 与本地 `RepoDigests` 4/4 一致。
- `release-set-2.5.2.txt` 原文件 SHA-256 为 `61db16c94ebdafae25dca16b34c51eb2868dfa7bd1c693e0cd833fc967c9ea21`：
  - `shuhao07/wangsh-backend:2.5.2` → `sha256:6c5f9e5f31160102ef623c2d4190c4843c73175d289d33224b302b15a9ce36eb`
  - `shuhao07/wangsh-typst-worker:2.5.2` → `sha256:215ad56992e08625288c244f1dd1435c3f70c303c9f658ee7e15c7d9249d2289`
  - `shuhao07/wangsh-frontend:2.5.2` → `sha256:6cf64431e632bfa14777fafc81deec5644bcfcced2e1bcb7cc51b0ba1c2e8574`
  - `shuhao07/wangsh-gateway:2.5.2` → `sha256:6bfa6bb0e9f0f29f6d7b35d51086801c2afd2025b0d3e140939fd787177c6581`
- 主要变更：
  - **Pyodide 版本化路径与静态资源分级缓存（彻底消除跨版本 `IN_NODE` 混版崩溃）**：`copy-pyodide.js` 改将运行时唯一复制到 `public/pyodide/<version>/`（`0.29.5`）并清理旧平铺/历史目录；新增 `pyodideConfig.ts` 单源同步 PythonLab、IT 考试与 IT 交互实验台，并在 `pyodide.worker.ts` 补齐相对 `baseUrl` 规范化；`pdfInit.ts` 为生产 `pdf.worker.min.mjs` 附加 `?v=<pdfjs.version>`；`frontend/caddy/Caddyfile.prod` 修正为仅对带内容哈希（`/assets/*` 排除 `/assets/pdf.worker.min.mjs`、`/static/*`）和带 SemVer 版本号子目录（`/pyodide/<semver>/*`）启用 `immutable`，其余无版本固定文件（旧 `/pyodide/*`、`pdf.worker.min.mjs`、`favicon.*`、`manifest.json`、`robots.txt`）默认 `no-cache` 且缺失严格 404，同步更新 `Dockerfile.prod` 与构建合约。
  - **日志治理与网关脱敏（`9aaad6a6`）**：后端强制落实 `LOG_LEVEL`、跳过探活日志并脱敏 SSE 查询参数 `token`，Caddy 网关与前端 Caddy 同步跳过本地探活日志并对 query token 脱敏。无新增 Alembic 迁移。
- 发布前验证：版本与环境一致性（`2.5.2`）、工作流与部署脚本合同（`54/54`）、Caddy 安全与网关合同（`test_caddy_config.sh` PASS）、后端迁移守卫（56 文件）、Python 治理（`--base-ref b250e2b6`，`errors=0 / warnings=100`）、前端双目标 `type-check` / ESLint（`0 errors`）/ `token:check:ci`（`0 undefined / 20204 references`）/ `ui:audit:ci`（`821 files / 85 hits` 过基线）/ `test:scripts`（`41/41`）/ `test:ai-partner`（`4 files / 59 passed`）/ 全仓 Vitest（`168 files / 1,205 passed`）/ `build:check`（313 chunks，Entry JS raw `641.5 KB` / Worker JS raw `1615.3 KB` / Total JS raw `15363.6 KB`）；临时 `caddy:2.11.9-alpine` 容器实测 9 条静态缓存头与 404 全绿、Chrome 与 WebKit 对候选生产栈与 Vite 开发栈 4 组 E2E 全通；隔离生产模拟 `SIM_VERSION=2.5.2 SIM_CLEANUP=true`（退出 0，清理零残留）。
- 生产切换与外网验收（`wangsh.cn` / `http://wangsh.cn:6608`）：2026-12-09 17:06–17:07 完成停写、成对备份 `/home/shuhao/wangsh-releases/2.5.2/backups/paired-20261209-170627`（`postgres.dump` 34M 经 `pg_restore --list` 校验 1005 行 + `redis.rdb` 110K；首轮试跑因 `pipefail` 下 `| head` 触发 SIGPIPE 自动安全拉回原写服务，清理后二轮完整落盘），4 张镜像由本机经 `docker save | gzip -1 | ssh ... docker load` 传输并在 `image-verify-252.json` 核验 `4/4` 逐层（`RootFS.Layers`、`Config`、`linux/amd64`）与本机一致，经 `docker-compose.offline-2.5.2.json`（`--no-deps --no-build --pull never`）切换 4 个应用容器全部 `healthy`（均无 `/var/run/docker.sock` 挂载）。`wangsh-postgres` 与 `wangsh-redis-1` 原容器（`StartedAt=2026-12-06T13:05:27...`）及数据集未动，Alembic 保持 `20261208_0003 (head)`，`current` 已切换指向 `2.5.2/source`；`wangsh-typst-worker` `celery inspect ping` 返回 `OK pong`，`wangsh-frontend` `/usr/share/caddy/pyodide/` 仅有 `0.29.5`，4 容器切换后日志 `0` 报错（证据 `post-switch-252.json`）。外网 `http://wangsh.cn:6608` 实测：`/api/health` 返回 `2.5.2 healthy`（`debug_mode=false`）、匿名 `/api/v1/auth/me` 与 `/api/v1/ai-agents/active` 均 `401`、`/games/ai-partner/` `200` 且 `/games/ai-partner/missing.js` `404`、`/pyodide/0.29.5/pyodide.mjs` 与 `.asm.wasm` `200` 且带 `public, max-age=31536000, immutable`、旧 `/pyodide/pyodide.mjs` `404 Not Found`、`/assets/pdf.worker.min.mjs` 与 `/favicon.svg` `200` 且带 `no-cache`、`/` 与 `/it-technology/python-lab/var_swap` `200` 且单条 `no-cache, no-store, must-revalidate`；真实 Chrome 与 WebKit 访问 `http://wangsh.cn:6608/it-technology/python-lab/var_swap` 均 5 条 `/pyodide/0.29.5/*` 请求全 200、流程图 7 节点完整渲染、点击「运行」输出 `交换前: 12 25` / `交换后: 25 12`、点击「单步调试」并步进 `1 / 7 步 -> 2 / 7 步 -> 1 / 7 步` 正常、`0 pageErrors`、`0` 非预期控制台报错、`overflowX=0`。回滚锚点保留为 `2.5.1`（`/home/shuhao/wangsh-releases/2.5.1/source/docker-compose.offline-2.5.1.json`、服务器已驻留 `:2.5.1` 镜像及本次 `paired-20261209-170627` 备份，无库表结构变更）。

## 2.5.1 正式发布与生产部署

- 2026-12-08，`main` 修复提交 `7a830d33`、构建源 `b250e2b6a50b5bafd313ceb3aa97c29729e3eaa9`。附注 tag `2.5.1`（对象 `fbc6bba99c7f0680da4e32feea2edf9ceda0c9fa`）指向构建源。本版为**本地 `ENV_FILE=.env.example bash scripts/deploy.sh build-amd64` 构建**四张 `linux/amd64` 业务镜像并经 `push-amd64` 推送 Docker Hub，推送前确认 `:2.5.1` 四个标签均不存在；`verify-local-images`（6/6 `linux/amd64`）、`verify-release-set` 及远端 manifest digest 与本地 `RepoDigests` 4/4 一致。
- `release-set-2.5.1.txt` 原文件 SHA-256 为 `f2577d79067e250f3df8fb6e00334e825737adb91a73f66d1b4f84b456c3f081`：
  - `shuhao07/wangsh-backend:2.5.1` → `sha256:5b52e37194fd0319a9304d341be3f99c6c7d003e18507dd9bbeb2efa0c04c134`
  - `shuhao07/wangsh-typst-worker:2.5.1` → `sha256:23977c619d016b8c82a1e9a404f6d711d8566199b06c0220f8e551595547c136`
  - `shuhao07/wangsh-frontend:2.5.1` → `sha256:61f5e68f6873b4ff81c863b3e7f0bb3d58ada64f08616c426120f5330c6488c7`
  - `shuhao07/wangsh-gateway:2.5.1` → `sha256:6a5e9491af0a807ae1ef16f8fcd61fb1b98c6f61476123b37aef2c64fece8f9f`
- 主要变更：
  - **Dify Agent 双重拼接修复（三层去重）与流式请求头加固**：针对 Dify `agent-chat` 应用在 `agent_message` 分片后于 `message_end` 前追加整段 `message` 汇总帧导致的答案 2× 重复问题，分别在流式解析层（`chat_stream_dify_helpers.py`）、后端落库聚合层（`chat_persistence.py` / `chat_stream_helpers.py` `dedupe_agent_summary_delta`）及前端流引擎（`useStreamEngine.ts` `appendDedupedTrailingMessage`）实现精确/前缀去重；同时在 `DifyProvider.build_stream_headers()` 为 Dify SSE 显式添加 `Accept: text/event-stream` 与 `Accept-Encoding: identity`（保留 Chatflow `workflow_started`/`node_*` 节点流式展示）。无新增 Alembic 迁移。
- 发布前验证：版本与环境一致性（`2.5.1`）、脚本合同测试、`gateway/tests/test_caddy_config.sh`（PASS）、后端迁移守卫（56 文件）、Python 治理（`--base-ref a724167d`，`errors=0`）、后端 `tests/ai_agents/`（`399 passed`）与独立端点安全合同（`19 tests OK`）、前端双目标 `type-check` / ESLint（`0 errors`）/ `token:check:ci`（`0 undefined / 20204 references`）/ `ui:audit:ci`（`85 hits / 818 files` 过基线）/ `test:scripts`（`38` passed）/ `test:ai-partner`（`4 files / 59 passed`）/ 全仓 Vitest（`166 files / 1201 passed`，重跑首轮瞬态计时波动 `RollCallPlayer.test.tsx` 7/7 后全绿）/ `build:check`（312 chunks，Entry JS raw `641.5 KB` / Worker JS raw `1615.2 KB` / Total JS raw `15361.2 KB`），以及本机隔离生产模拟 `SIM_VERSION=2.5.1 SIM_CLEANUP=true`（退出 0，清理零残留）全通过。
- 生产切换与局域网验收（`192.168.5.3` / `http://192.168.5.3:6608`）：2026-12-08 22:08–22:10 完成停写、配对备份 `/home/shuhao/wangsh-releases/2.5.1/backups/paired-20261208-220817`（`postgres.dump` 34M 经 `pg_restore --list` 校验 + `redis.rdb` 504K），4 张镜像与本机 `4/4` 逐层及 `Config` 一致，经 `docker-compose.offline-2.5.1.json` 按批切换 4 个应用容器全部 `healthy`（均无 `/var/run/docker.sock` 挂载）。`wangsh-postgres` 与 `wangsh-redis-1` 原容器（`StartedAt=2026-12-06T13:05:27...`）及数据集未动，Alembic 保持 `20261208_0003 (head)`，`current` 已切换指向 `2.5.1/source`；`wangsh-typst-worker` `celery inspect ping` 返回 `OK pong`，4 容器近 5 分钟日志 0 报错。局域网核验 `/api/health` 返回 `2.5.1 healthy`、`/` 与 `/assets/index-BsIo-yS-.js` 单条 `Cache-Control`、匿名 `/api/v1/auth/me` 与 `/api/v1/ai-agents/active` 均 `401`、`/games/ai-partner/` `200` 且缺失资源 `404`；容器内只读实流探针（无任何落库写入）实测 `#26 图形打印` 产出 2 条 `agent_message` 且无后续重复 `message` 汇总帧（答案 75 字无 2× 重复）、`#19 顺序结构` 正常流式返回 `workflow_started`/`node_*` 与 51 条 `message` 分片（65 字）。回滚锚点保留为 `2.5.0`（`/home/shuhao/wangsh-releases/2.5.0/source/docker-compose.offline-2.5.0.json`、服务器已驻留 `:2.5.0` 镜像及本次 `paired-20261208-220817` 备份，无库表结构变更）。

## 2.5.0 正式发布与生产部署

- 2026-12-08，`main` 构建源 `a724167d3af6fa0bfc4753283a9ee7ccdc410e12`。附注 tag `2.5.0`（对象 `8ef68cbb7c67f36dd1b7f6db702d4ca1d6d67d68`）指向构建源。本版为**本地 `ENV_FILE=.env.example bash scripts/deploy.sh build-amd64` 构建**四张 `linux/amd64` 业务镜像（Phase 2 起退役 `wangsh-pythonlab-worker` 与 `pythonlab-sandbox`）并经 `push-amd64` 推送 Docker Hub，推送前确认 `:2.5.0` 四个标签均不存在；`verify-local-images`（6/6 `linux/amd64`）、`verify-release-set` 及远端 manifest digest 与本地 `RepoDigests` 4/4 一致。
- `release-set-2.5.0.txt` 原文件 SHA-256 为 `103dbff62fa72c3f3ff0ba3817db82d38af125d541461c0e211f3fff3f93d5c3`：
  - `shuhao07/wangsh-backend:2.5.0` → `sha256:4a315c45dd7f50a6cd3d2c4638666be48289590a398cf1ffa38741fafd0f14d9`
  - `shuhao07/wangsh-typst-worker:2.5.0` → `sha256:514ba2153fc7d86d33c4cfaac4adf7993ae3d88b68d88a58c6233e96cd89be90`
  - `shuhao07/wangsh-frontend:2.5.0` → `sha256:17bc718e8c9c72177613bb867d41c5ab6b6333e0d7cc70b6da6601a6a0218593`
  - `shuhao07/wangsh-gateway:2.5.0` → `sha256:6a5e9491af0a807ae1ef16f8fcd61fb1b98c6f61476123b37aef2c64fece8f9f`
- 主要变更：
  - **PythonLab 全面重设计（Phase 1 + Phase 2）**：切换至浏览器本地 Pyodide Web Worker + `sys.settrace` 可回退时间轴与 GB/T 1526 教材规范流程图（含独立全屏页、6 类 28 块结构积木、35 个微实验与苏格拉底 AI 助教），彻底退役服务端 Docker 沙箱（`wangsh-pythonlab-worker`、`pythonlab-sandbox`、WS/DAP/AST 接口）并移除 `/var/run/docker.sock` 挂载，生产业务镜像由 6 张收敛为 4 张。
  - **AI 智能体与小组讨论板块重整**：安全与并发底座收口（`/ai-agents/active` 最小 DTO、CGNAT SSRF 防护、5 秒节流会话复核、共用 Redis pubsub 广播、退役 `analysis_async` / `chain_agent`），新增 Alembic 迁移 `20261208_0002`（`znt_conversation_sessions` 会话头表与流式原子落库）与 `20261208_0003`（`znt_agents.visibility` 学生/后台可见性拆分），拆解巨型前端组件并收口小组讨论角色至管理员。
  - **信息学竞赛、校本选课（XBK）、个人程序与底座升级**：信息学重构 C1 三栏阅读空间、免登录内联 PDF 与 GitHub 同步控制台并退役在线编辑器；XBK 新增迁移 `20261208_0001`（`xbk_students.status` 与去重约束）、批量调班与 C1 工作台；个人程序落地可扩展注册表与分级公开模式；随机点名重做扭蛋机画布动效；统一升级 Caddy `2.11.9-alpine`（zstd + CI 校验）、Typst `0.15.1`、Xterm 6 并修复 `UI-03/C-R2/A-3/A-4/C-2`。
- 发布前验证：GitHub Actions `markdown-quality`（Run `48062221434`）与 `ci-quality`（Run `48062221459`：`backend-pytest`、`frontend-quality`、`repo-config`）全部 `success`；本机隔离生产模拟 `SIM_VERSION=2.5.0` 完成空库迁移至 `20261208_0003`、Typst 异步编译 10/10、登录态 UI 烟测 `prod-smoke-ui.mjs` 12/12 PASS、15 条专项重构路由 + PythonLab Pyodide 生产环境实跑输出 `排序结果: [1, 2, 3, 5, 8]` 及 6 容器日志 0 报错；服务器 `192.168.5.3` 用真实生产库只读副本完成 `20261206_0001 → 20261208_0003 → 20261206_0001 → 20261208_0003` 隔离迁移与回退演练。
- 生产切换与局域网验收（`192.168.5.3` / `http://192.168.5.3:6608`）：2026-12-08 20:59–21:00 完成停写、配对备份 `/home/shuhao/wangsh-releases/2.5.0/backups/paired-20261208-205911`（`postgres.dump` 33M + `redis.rdb` 528K）、移除退役容器 `wangsh-pythonlab-worker` / `wangsh-pythonlab-sandbox`，经 `docker-compose.offline-2.5.0.json`（4/4 `RootFS.Layers` 与 `Config` 与本机一致）按批切换 4 个应用容器全部 `healthy`（均无 `/var/run/docker.sock` 挂载）。`wangsh-postgres` 与 `wangsh-redis-1` 原容器（`StartedAt=2026-12-06T13:05:27Z`）及数据集未动，Alembic 升至 `20261208_0003 (head)`（`znt_conversation_sessions` 回填 1,503 条、`xbk_students.status` 1,909 条、`znt_agents.visibility` 8 student / 15 backend_only），`current` 已切换指向 `2.5.0/source`；`wangsh-typst-worker` `celery inspect ping` 返回 `OK pong`，容器日志 0 报错。局域网核验 `/api/health` 返回 `2.5.0 healthy`、`/` 与 `/assets/*.js` 单条 `Cache-Control`、匿名 `/api/v1/auth/me` 与 `/api/v1/ai-agents/active` 均 `401`、`/games/ai-partner/` 200 且缺失资源 404，Playwright 7 路由纯访客只读 `0 pageErrors / 0 server500s / 0 unexpectedErrors`。回滚锚点保留为 `2.4.2`（`/home/shuhao/wangsh-releases/2.4.2/source/docker-compose.offline-2.4.2.json`、服务器已驻留 `:2.4.2` 镜像及本次 `paired-20261208-205911` 备份；回滚时需按 `20261208_0001..0003` downgrade 条件评估数据兼容性）。

## 2.4.2 正式发布与生产部署

- 2026-12-07，`main` 构建源 `27acb438ba377cd3df26559d5ef33374b871f872`。附注 tag `2.4.2` 指向构建源。本版为**本地 `ENV_FILE=.env.example bash scripts/deploy.sh build-amd64` 手工构建**六张 `linux/amd64` 镜像并经 `push-amd64` 推送 Docker Hub，推送前确认 `:2.4.2` 六个标签均不存在；`verify-local-images`（8/8）、`verify-release-set` 及远端 manifest digest 与本地 `RepoDigests` 6/6 一致。
- `release-set-2.4.2.txt` 原文件 SHA-256 为 `494f9b4d910da8398b62f46d97d7cad89fd474a2bd394193ddcb34df8cb8d94d`：
  - `shuhao07/wangsh-backend:2.4.2` → `sha256:ed780bfc731e232e3f016842ff6dc1d02c3b0359f90ee4da2dc645ae0a2f1327`
  - `shuhao07/wangsh-typst-worker:2.4.2` → `sha256:b7b6eab3b4837d3cb5bd10171865d09606bbee48eadc2a3dc05e15f9a997405a`
  - `shuhao07/wangsh-pythonlab-worker:2.4.2` → `sha256:597e14e5b8648c34bcbf21373acdfa17f0c5fafa0f1ec483a3c40374ec7e8191`
  - `shuhao07/pythonlab-sandbox:2.4.2` → `sha256:cf4488975f123f0d8277af8b2d925e58874edf4b3ebe8c0177c70f9b8df5909a`
  - `shuhao07/wangsh-frontend:2.4.2` → `sha256:32e37cfa6ccad474bce5aa9f94767f5e19e3f0f7d460919ed920e3758f7aafaa`
  - `shuhao07/wangsh-gateway:2.4.2` → `sha256:0c4fe8fb05b772c5aca569da9a4d5b2655862541dfbbdae8477c91f0feee4d54`
- 主要变更：
  - **后端与网关加固**：统一 `ai_agent.py` / `crud.py` 智能体两类统计口径（历史非 `dify` 归入 `general`）与真实 `count_agents` 分页；加固公开课包中文文件名编码（GB18030）与静态资产显式 MIME、允许管理员预览未发布公开课；替换 Python 3.13 / Pydantic v2 / SQLAlchemy 2 弃用写法（`datetime.utcnow`、`.dict()`、`.from_orm()`）；`gateway/Caddyfile` 消除反代层重复/冲突 `Cache-Control` 响应头，交由前端 Caddy 单源控制；无新增 Alembic 迁移。
  - **前端兼容与全站视觉精修**：新增 `clipboard.ts`（兼容非 HTTPS 局域网与 Radix 弹窗焦点陷阱）并全站迁移；修复非 HTTPS 下 `crypto.randomUUID` 与 `BroadcastChannel` 异常并强化分析/助教 SSE 流解析及公开课上传失败自动回滚；重排后台侧栏分组、适配登录页窄屏布局并对齐智能体筛选与统计；统一柔化文字色 Token、收轻全站字重层次并收口 `ai-partner` 独立页语义配色。
- 发布前验证：版本与环境一致性、仓库与网关合约（61/61）、后端迁移守卫、Python 治理（`--base-ref 24c90e6f`，0 errors）、定向 `pytest`（555 passed）、前端双目标 `type-check` / ESLint（0 errors）/ `token:check:ci`（20,310 引用 0 未定义）/ `ui:audit:ci`（105 命中过基线）/ `test:scripts`（43/43）/ `test:ai-partner`（59/59）/ Vitest（203 文件 / 1,424 用例）/ `build:check` 与隔离生产模拟 `SIM_VERSION=2.4.2 SIM_CLEANUP=true`（退出 0）全通过。
- 生产切换与外网验收（`wangsh.cn` / `http://wangsh.cn:6608`）：2026-12-07 09:38–09:40 完成停写、配对备份 `/home/shuhao/wangsh-releases/2.4.2/backups/paired-20261207-093823`（`postgres.dump` 33M + `redis.rdb` 521K）及 6 张 `:2.4.2` 镜像（逐层与本地一致）经 `docker-compose.offline-2.4.2.json` 切换，`wangsh-postgres` 与 `wangsh-redis-1` 原容器及数据集未动，Alembic 版本维持 `20261206_0001`。外网核验 `/api/health` 返回 `2.4.2 healthy`、`/` 与 `/assets/*.js` 单条 `Cache-Control` 正常、`/games/ai-partner/` 200 且缺失资源 404、Playwright 4 路由 `0 pageErrors / 0 unexpectedHttpErrors`。回滚锚点保留为 `2.4.1`（`/home/shuhao/wangsh-releases/2.4.1/source/docker-compose.offline-2.4.1.json`）。

## 2.4.1 正式发布与生产部署

- 2026-12-07，`main` 构建源 `2ebae3cba16dd0a6f6c8538f184a7756efead0b5`。附注 tag `2.4.1` 指向构建源。本版为**本地 `ENV_FILE=.env.example bash scripts/deploy.sh build-amd64` 手工构建**六张 `linux/amd64` 镜像并经 `push-amd64` 推送 Docker Hub，推送前确认 `:2.4.1` 六个标签均不存在；`verify-local-images`、`verify-release-set` 及远端 manifest digest 与本地 `RepoDigests` 6/6 一致。
- `release-set.txt` 原文件 SHA-256 为 `409719ef79b857b68a825ba4e2a342106ac18f6f09a867e581981f7aac2c7162`：
  - `shuhao07/wangsh-backend:2.4.1` → `sha256:0ddfce0556065f8d71912384ec44ec6e2eda7c43f416251b5414ec4d1343512b`
  - `shuhao07/wangsh-typst-worker:2.4.1` → `sha256:665ad7dae9c46205c59996652b97851a1b2975c9548bc3a3618bf9c84cba4118`
  - `shuhao07/wangsh-pythonlab-worker:2.4.1` → `sha256:7612a7fe596e62e17cfc076b9d796cd435ca28ee4f54535511478ec7bc4aae3b`
  - `shuhao07/pythonlab-sandbox:2.4.1` → `sha256:cf4488975f123f0d8277af8b2d925e58874edf4b3ebe8c0177c70f9b8df5909a`
  - `shuhao07/wangsh-frontend:2.4.1` → `sha256:25c2afda1cfbfdeec7d6dab23481191d450afa93ef9c4a1dbc9606fcbdc0124d`
  - `shuhao07/wangsh-gateway:2.4.1` → `sha256:1b25051c33993bcd4a16f2adacd0420c5091cb972f77b3b9f1094ebd4beab857`
- 主要变更（在 `2.4.0` 基础上完成全站 19 文件 UI/UX 精修）：
  - **限时测评与课堂互动重构**：`ClassroomDock` 专注弹窗由通天高度 `inset-y-6` 改为垂直居中自适应高度并合并三层冗余顶栏；`AssessmentPanel` 隐藏答题中无效刷新/置灰关闭按钮、改为分级语义倒计时、圆形字母徽章与高亮选项卡片、结果页左侧返回与空态兜底；`ClassroomPanel` 为“已提交”状态提供居中确认卡片并补充选项选中高亮与语义倒计时。
  - **全站交互与视觉细节打磨**：全局 Sonner 提示改至顶栏下方居中显示不再遮挡用户菜单；弹窗/抽屉关闭钮改为 `focus-visible` 消除鼠标点击聚焦绿框；`AIAgents` 自动展开当前/最近会话分组并平衡欢迎卡标题；修复 `MindmapGallery` 角标遮挡预览图、`EntrySearch` 模块原生图标、公开课创建弹窗中文上传框与对齐、会考模块自然数字排序、3 轴雷达图底部留白、`QuietTree` SVG 矢量图标替换及后台文案/筛选栏宽度细节。
- 发布前验证：版本一致性（`2.4.1`）、工作流与环境合约（61 项）、双目标 `type-check`、ESLint 0 错误、`token:check:ci`（20,246 引用 0 未定义）、`ui:audit:ci`（111 命中过基线）、`test:scripts`、`test:ai-partner`（59/59）、Vitest（201 文件 / 1,414 用例）、`build:check` 与真实 Chromium `1440×900` 全页复核（0 `pageErrors`）全部通过；`verify-local-images`（8/8）、隔离生产模拟 `SIM_VERSION=2.4.1 SIM_CLEANUP=true bash scripts/deploy.sh simulate` 退出 0，`verify-release-set` 与远端 `RepoDigests` 6/6 一致。该版本随后于 2026-12-07 01:07 完成 `wangsh.cn` 生产部署并将数据库迁移至 `20261206_0001_open_lesson_packages_and_relay.py`，现已由 `2.4.2` 接替上线。

## 2.4.0 正式镜像发布（已由 2.4.1 跳过部署）

- 2026-12-06，`main` 构建源 `5542dce1d8e0d438c08531a9710615eba93ec259`。附注 tag `2.4.0` 指向构建源。本版为**本地 `ENV_FILE=.env.example bash scripts/deploy.sh build-amd64` 手工构建**六张 `linux/amd64` 镜像并经 `push-amd64` 推送 Docker Hub，推送前确认 `:2.4.0` 六个标签均不存在；`verify-local-images`、`verify-release-set` 及远端 manifest digest 与本地 `RepoDigests` 6/6 一致。
- `release-set.txt` 原文件 SHA-256 为 `094252d12e9e3d04e9dc8cf3aacd65e4c348087bf32ec17684085495ebf674b`：
  - `shuhao07/wangsh-backend:2.4.0` → `sha256:9a22017f5ad4fc3c1ef2620516559e61178746e9b853020a1822f6b74574d2d3`
  - `shuhao07/wangsh-typst-worker:2.4.0` → `sha256:58093728d6be4a8df41fb3c8bd83a2369b7e9144670e38cc17a0c8ae54240281`
  - `shuhao07/wangsh-pythonlab-worker:2.4.0` → `sha256:484e518003f6a449fab25167f202b705881f0c850f477c4b65ff60da1b10633c`
  - `shuhao07/pythonlab-sandbox:2.4.0` → `sha256:cf4488975f123f0d8277af8b2d925e58874edf4b3ebe8c0177c70f9b8df5909a`
  - `shuhao07/wangsh-frontend:2.4.0` → `sha256:5fb24439ebacdbee1db7a2749de6f820bec3d063d007cd875013368151eff1e9`
  - `shuhao07/wangsh-gateway:2.4.0` → `sha256:1b25051c33993bcd4a16f2adacd0420c5091cb972f77b3b9f1094ebd4beab857`
- 主要变更：
  - **界面与架构重构**：学生端 `AIAgents` 三浮窗整合为统一停靠侧栏 `ClassroomDock`；管理后台导航重构为 4 组并将 `GroupDiscussion` 独立归位；新增公开课交互包解析、同源 `postMessage` 中继与 AI 助教配额治理及对应 Alembic 迁移 `20261206_0001_open_lesson_packages_and_relay.py`；合并三份 `LegacyLearningArchive` 为 `SharedLegacyLearningArchive` 并拆解后端测评与校本选课重型模块；清理死 CSS 规则、死代码及 CRA 工具链残留。
  - **全栈运行时与依赖大升级**：Python `3.13.18`、Node `24`、FastAPI `0.165`、SQLAlchemy `2.1`、Pydantic `2.14`、React `19.3`、Vite `8.4`、TypeScript `6.0`、Tailwind CSS `4.3`（切换 `@tailwindcss/vite` + `tw-animate-css` 并修复 `translate`/`transform` 叠加及生产 CSS 变量覆盖）、TanStack Table `9.3`、ESLint `10`、Vitest `5`、ECharts `6.1`、Monaco `0.58`、Three `0.187`、PDF.js `6.5`（ESM worker）与 Pyodide `0.29.5`。
- 发布前验证：版本一致性（`2.4.0`）、工作流与环境合约测试（107/107）、后端迁移守卫（53 文件）与 Python 治理（`--base-ref origin/main`，`errors=0`）、前端双目标 `type-check` / ESLint（0 errors）/ `test:scripts`（42/42）/ `token:check:ci`（0 未定义）/ `ui:audit:ci` / `test:ai-partner`（59/59）/ Vitest（201 文件 / 1,414 用例）/ `build:check`（入口 JS 636.1 KB，总 JS 15.83 MB）均通过；本地默认隔离生产模拟 `SIM_VERSION=2.4.0 SIM_CLEANUP=true bash scripts/deploy.sh simulate` 退出 0；完整 `SIM_RUN_PROD_SMOKE=true` 跑出 `10 PASS / 2 WARN / 2 harness FAIL`（13/13 UI 页面 0 报错、`typst-pipeline` 与 3 项 PythonLab 沙箱/DAP 用例全通过；2 项 `FAIL` 为 `auth-replaced-login-ui-smoke` 因 `AUTH_ADMIN_MULTI_SESSION=True` 允许超管多端会话，及合成空库未配置模型密钥导致 `group-discussion-flow` 对比分析返回 503）。当前仅完成镜像推送，尚未部署生产（升级含迁移 `20261206_0001_open_lesson_packages_and_relay.py`）。

## 2.3.3 正式发布与生产部署

- 2026-12-03，`main` 构建源 `6fcb653a8aa1b438f305f60d16ab73b3e4dd94f0`。附注 tag `2.3.3` 指向构建源。本版为**本地 `ENV_FILE=.env.example bash scripts/deploy.sh build-amd64` 手工构建**六张 `linux/amd64` 镜像并经 `push-amd64` 推送 Docker Hub，推送前确认 `:2.3.3` 六个标签均不存在；`verify-local-images` 及逐项远端 manifest digest 与本地 `RepoDigests` 6/6 一致。
- `release-set.txt` 原文件 SHA-256 为 `ccace5f9bfc17973a02ccae7c787a03111174caffa9b52dab383dc6301f38b5e`：
  - `shuhao07/wangsh-backend:2.3.3` → `sha256:02d70bd0097a62747a75ade29f35501d8695b4721831ea10f37405c08cf4df18`
  - `shuhao07/wangsh-typst-worker:2.3.3` → `sha256:67fa86c7c6a8236e20ba17a8008e92c522fd0df3d9fbdc1db8afaaeaf09d1f90`
  - `shuhao07/wangsh-pythonlab-worker:2.3.3` → `sha256:4d85817ec3b096e8dadf685a38aefb5470642b71e2c8f13d76ebe7b51b77addd`
  - `shuhao07/pythonlab-sandbox:2.3.3` → `sha256:ece8a6b53921f90f1afd198d7633f94c50d378c7925864d706c15cf290dd8b7b`
  - `shuhao07/wangsh-frontend:2.3.3` → `sha256:1b891faae63e1e2848881820e7f3bdb56e163309aa7f55d82d83d4c1c30702bf`
  - `shuhao07/wangsh-gateway:2.3.3` → `sha256:fe6bf1e83e67c40f1b2c689056e9120a2937c92992974e3d3840529bfc180b45`
- 在 `2.3.2` 基础上新增修复（生产已直接由 `2.3.1` 跳过 `2.3.2` 升至 `2.3.3`）：
  - **学校 NAT 出口 429 修复（`AUTH-NAT-429-01`）**：`/auth/login` 改为 `login:{client_ip}:{account_sha256[:16]}`（2 秒/同账号）、`/auth/refresh` 改为 `refresh:{client_ip}:fam:{family}`（5 秒/同会话族，兜底令牌摘要）；`RateLimiter.check_window` 为登录、刷新与 `pythonlab/syntax/check` 统一提供 180 次/60 秒整 IP 滑动窗口保护，解决学校共用出口 IP 下学生互相 429。
  - **小组讨论换组冷却 429 修复（`GD-JOIN-429-01`）**：后端冷却 429 附 `Retry-After` 并在 `/join` 路由补齐 `组号已锁定为 X 组`；前端 `parseJoinLockHint` 兼容新旧三种文案，加入/创建补在途防重入锁与冷却期按钮禁用（仅保留“返回原组”）。
- 2026-12-03 16:45–16:46（北京时间，停流约 1 分钟）完成生产受控切换：CI 补查并经 `2e467158` 修复测试桩/lockfile 后，`ci-quality` `47066281958` 的 `repo-config` 与 `backend-pytest`（4,209 项）、`markdown-quality` `47064674788` 及本地全量前端 Vitest（195 文件 / 1,424 项）+ `test:ai-partner` + `type-check` + `lint` 均通过；服务器六镜像逐层核验 6/6 一致，隔离容器完成生产库 `pg_restore` 与 `alembic upgrade/downgrade/upgrade` 演练（`20261121_0001 -> 20261202_0001`）。停流后完成配对备份（`paired-20261203-164504`：`postgres.dump` 33 MB / `redis.rdb` 525 KB）与正式 Alembic 升级，以固定摘要 `docker-compose.offline-2.3.3.json` 仅替换六个应用容器并全部 `healthy`，`wangsh-postgres` 与 `wangsh-redis-1` 原容器未动；`/api/health` 返回 `2.3.3 healthy`（database/redis healthy）后原子切换 `current -> 2.3.3/source`；回退版本为 `2.3.1`。局域网补跑只读与 Playwright 验收全通过：匿名 `/auth/me` 401、公共开关 15 键 `no-store`、公开课 4 分类/3 门内置课 `no-store`、公开讲义 50/50 `pdf_ready`、6 个核心路由 `1440×900` 0 控制台/页面报错，证据落盘 `post-switch-233.json`。[生产批次记录](../archive/testing/2026-12-03-release-233.md)

## 2.3.2 正式镜像发布（已由 2.3.3 跳过部署）

- 2026-12-03，`main` 构建源 `d8541e2542114c6caae99b474a9fce49cc59952e`。附注 tag `2.3.2` 指向构建源。本版为**本地 `ENV_FILE=.env.example bash scripts/deploy.sh build-amd64` 手工构建**六张 `linux/amd64` 镜像并经 `push-amd64` 推送 Docker Hub，推送前确认 `:2.3.2` 六个标签均不存在；`verify-local-images`、`verify-release-set` 及远端 manifest digest 与本地 `RepoDigests` 6/6 一致。
- `release-set.txt` 原文件 SHA-256 为 `759583e2a52b82bb2ef0a6a619e7945c95334bdfee7d5954da8d04c7df965632`：
  - `shuhao07/wangsh-backend:2.3.2` → `sha256:da8fccc7ec83fffe0f54b34c62c28cfb35231861f1438bb505e281348eadf51d`
  - `shuhao07/wangsh-typst-worker:2.3.2` → `sha256:336285491a1cee91a82fb1cd316142d6451db0833b19b971b456d529a9e543ee`
  - `shuhao07/wangsh-pythonlab-worker:2.3.2` → `sha256:438f490191365bd8d26da27b8aa30ca4efd332405ab350ffe3080c96acb6a211`
  - `shuhao07/pythonlab-sandbox:2.3.2` → `sha256:ece8a6b53921f90f1afd198d7633f94c50d378c7925864d706c15cf290dd8b7b`
  - `shuhao07/wangsh-frontend:2.3.2` → `sha256:dbd86649caa88a930637f7659a24ad907d939750c4ce95f330a7782ee5a6d85b`
  - `shuhao07/wangsh-gateway:2.3.2` → `sha256:fe6bf1e83e67c40f1b2c689056e9120a2937c92992974e3d3840529bfc180b45`
- 主要变更：
  - **性能与并发（PERF-01）**：流式会话正常复核合并为单次 Redis GET + 单次 SQL 并修正连接池等待期过期边界；XBK 筛选元数据合并为 `scope=filter` 单请求单 SQL（分开更新时须**先后端、后前端**）；新增公共开关批量端点 `GET /api/v1/system/public/feature-flags` 及前端在途去重/旧版 404 回退；修复信息科技目录重试迟到覆盖与后台开关管理页刷新/保存并发冲突及失败项“未获取”状态提示。
  - **认证与安全**：管理员多端登录不互踢且仅复用仍有有效 refresh token 的会话族（防止全撤销/全过期后旧 access 恢复资格）；开发一键登录受生产/非 DEBUG 强校验保护。
  - **功能与体验**：新增公开课目录与分类管理（含 Alembic 迁移 `20261202_0001_it_open_lessons.py`，部署前须核对迁移升级）；优化会考学情班级过滤、隐藏智能体阅卷与答卷时间戳；打磨三门课交互课堂实操卡片与首页模块布局；完成项目规则、文档合约与测试状态归档整理。
- 发布前验证：版本一致性（`2.3.2`）、Markdown 合约（`126 files / 886 links / 0 missing`）、后端迁移守卫（52 文件）与 Python 治理（`errors=0`）、后端定向回归 204 项、前端 Vitest 195 文件 / 1,422 项、双目标 `type-check`、`build:check`（总 JS 16.12 MB / 上限 17 MB）及 `token:check:ci`（0 错误）均通过。当前仅完成镜像推送，尚未部署生产。

## 2.3.1 正式发布与生产部署

- 2026-12-02，`main` 构建源 `454e254af8a5275b5c7da94b6064d8efbcaace72`。主线 ci-quality
  `46679270447` 与 markdown-quality `46679271365` 通过。本版为**本地 `deploy.sh build-amd64`
  手工构建**六张 `linux/amd64` 镜像并推送 Docker Hub，推送前确认 `:2.3.1` 六个标签均不存在；
  registry digest 与本地 `RepoDigests` 6/6 一致。发布 tag `2.3.1` 指向构建源。
- `release-set.txt` 原文件 SHA-256 为 `0ad547e0c6c38ba7f4deefc843d169e54cedfde6e5edac66db3152c4ebfdb0dc`。
- 主要变更：三门课 32 个五步交互课堂与离线 Pyodide 实验台（ML 12、AI 10、Agents 10）、
  Word 学生任务单双版下载、Agents 离线/真模型双引擎、游客与加载态跳过受保护请求；
  学习进度改为按 key 合并，课堂与旧版归档互不覆盖；前端总 JS 预算上限经确认由 15 MB
  调整为 17 MB（实测 15.90 MB）。无 Alembic 迁移。
- 2026-12-02 00:54（北京时间，停流约 1 分钟）完成生产切换：无 Docker Hub 直连的服务器经
  局域网 `docker save | load` 接收六镜像并逐层核验；配对备份（`postgres.dump` 33 MB /
  `redis.rdb` 526 KB）与隔离恢复（计数 `503|1|1439|13256` 与生产一致）通过后，以固定摘要
  `docker-compose.offline-2.3.1.json` 只替换六个应用容器，PG/Redis 原容器未动。
  局域网 `2.3.1 healthy`、匿名 401、三门课互动课 12/10/10 浏览器只读 0 报错、公开讲义
  50/50 `pdf_ready`；回退版本为 `2.3.0`。[生产批次记录](../archive/testing/2026-12-02-release-231.md)

## 2.3.0 正式发布与生产切换

- 2026-11-27，`main` 构建源 `87b1438e00da88e564173427706c0eeb3af958fb`。主线 CI [45865859187](https://github.com/shuhao0727/wangsh/actions/runs/45865859187)、文档门禁 `45865859190` 与 [Docker Hub 发布](https://github.com/shuhao0727/wangsh/actions/runs/45865861273) 均通过，六张 `:2.3.0` `linux/amd64` 正式镜像已推送。工件 `release-set-45865861273`（ID `15140474235`）的 `release-set.txt` 原文件 SHA-256 为 `e85397a5948aa89c8570a8931684676ddcd5de16373539ed7798d30ee29a25c4`。
- 主要变更：全站 11 批 52 个页面族 + 2 个独立 HTML 入口的 C1 · 玉露清岚（Dew Mist）桌面 UI 改版与 Token 防回潮门禁；会考题库系统（新增 Alembic 迁移 `20261121_0001_it_exam_bank.py`，创建 5 张 `it_exam_*` 表）；信息学 Typst GitHub 同步对账与公开讲义 `pdf_ready` 就绪判断；以及已合入的 `C-1`、`A-R1`、`OPS-07` 等修复。
- 2026-11-27 07:12:37–07:16:15（北京时间，停流 3 分 38 秒）完成生产受控离线切换：配对备份与私有网络隔离恢复验证（含 `20261026_0001 -> 20261121_0001` 迁移演练）全部通过后，以固定摘要 Compose 替换六应用容器并原子切换 `current -> 2.3.0/source`，PG/Redis 原容器未动。局域网健康 `2.3.0 healthy`、公开讲义 `pdf_ready`（0 `export.pdf` 404）、会考题库（1,439 题 / 52 套卷）与 C1 渲染均实测通过；回退版本为 `2.2.13`。[生产批次记录](../archive/testing/2026-11-27-release-230.md)

## 2.2.13 正式镜像发布

- 2026-11-20，`main` 构建源 `52ec610a628e8300017ce513562a413cdcbda5f1`。主线 CI `44751729756` 与 [发布任务](https://github.com/shuhao0727/wangsh/actions/runs/44753374959) 成功，六张 `:2.2.13` 已推送，`latest` 步骤跳过。
- 工件 `release-set-44753374959`（ID `14637316350`）的 `release-set.txt` 原文件 SHA-256 为 `7902c1cf9fd0448bef19d48ed64d29e586a7e3d012e0859fc76321412a95765c`。本机独立核对六个正式标签摘要及 `linux/amd64` 平台。23:24 服务器六张镜像已按清单预拉并核验，2.2.13 正式镜像已在 Mac 独立栈通过登录、课堂、上传、Typst 异步 PDF 和同账号 Chrome/WebKit 调试验收。2026-11-21 00:22 已切换生产，局域网首页和健康通过，回退版本为 2.2.10。[生产批次记录](../archive/testing/2026-11-21-release-2213.md)

## 2.2.12 正式镜像发布

- 2026-11-20 从 `main` 的 `d851d84340faa5e0a8ff3e2cc415af874e474756` 构建。[主线 CI](https://github.com/shuhao0727/wangsh/actions/runs/44709416475) 和 [Docker Hub 发布](https://github.com/shuhao0727/wangsh/actions/runs/44710744941) 均通过。六张 `shuhao07/*:2.2.12` 镜像已发布，`latest` 推送步骤跳过。
- [发布工件](https://github.com/shuhao0727/wangsh/actions/runs/44710744941/artifacts/14616324888) 有效至 2027-02-18 09:26:33 UTC。`release-set.txt` 为 890 字节，原文件 SHA-256 为 `9e115e6208524bdaa7cac31576a5897cfb845abbd5b22cb8d77dd7534963ca4e`。六个 Docker Hub manifest digest 与清单逐项一致，按摘要核对的镜像配置均为 `linux/amd64`。
- 同清单的正式镜像已通过 [Mac Docker 隔离验收](../archive/testing/2026-11-20-mac-2212-validation.md#正式镜像隔离验收)。生产切换待办，上次核验的生产版本为 2.2.10。

## 2.2.12 Mac 本地候选（2026-11-20）

- 以 `main` 的 `59a7992` 和独立构建目录的 2.2.12 版本配置构建六张 `linux/amd64` 镜像。
- 后端镜像预建由应用账号拥有的 `/app/uploads`，使新建上传卷可写。用新卷复验游戏 ZIP 上传、全文和分段下载、日志与删除。已有业务卷的权限需按实际部署目标核对。
- PythonLab 同一沙箱的自动停止与重复显式停止共用已核验的回收结果。旧记录被后继覆盖后，worker 核对旧容器 ID 确实不存在再确认停止。Mac Docker 同一账号的连续 DAP 和双浏览器调试通过，本机候选镜像已更新。

## 2026-11-19 全站整改第四批（本地验证）

- 合并同范围 XBK 元数据请求、KNN 重填名单读取及课堂计划锁前读。教师不再订阅全局管理流；课堂读到终态后停止自动请求，重新可用时可手动恢复。
- 共享课堂填空兼容解析和分析报告下载，删除 CFG 不可达分支。新角色联测由现有阻断 pytest 收集。
- 隐私导出查询失败后回滚并记录失败审计；生产镜像模拟配置使用独立网络内的 Redis。未执行完整镜像模拟或生产部署。

## 2026-11-18 全站整改第三批（本地验证）

- 四份普通问卷可冻结匿名 KNN 快照，支持默认与指定学生 A。
- AI 聊天保留本轮提问，小组讨论按游标接续，AI 伙伴同号重新登录可保留未保存方案。
- PythonLab 区分停止受理与确认终态，重启等待旧会话回收，刷新可停止同账号同实验的旧会话。长连接进入业务处理前释放入场数据库事务。2026-11-20 修正回收索引及同账号批量停止。未确认的会话仍可清理，停止任务按实际沙箱归属完成。
- 章节编辑与阅读回读同一正文，ML 支持章节号交换，密码锁阻止保存空池。系统和 XBK 设置失败时显示未知，文章分类与搜索合并，键盘导航可见。

本批尚未提交或发布。隔离验证范围与剩余运行环境见[测试状态](../testing/TEST_STATUS.md)。

## 2026-11-18 全站整改第二批（本地验证）

- Typst 预览与分屏编译已保存版本。编辑已有笔记时保留原入口和项目其他文件。
- 智能体表单测试已保存的连接配置。PythonLab 的截断或降级流程图保留展示，手动和自动同步均保留源码。
- 分析详情按类型和 ID 读取。目标失败时停止对应视图的导出，保留旧式无类型链接的 404 回退。

## 2026-11-18 用户管理、点名与选课整改（本地验证）

- 筛选和翻页清除原选择，批量删除确认框列出本次请求对应的账号。
- CSV、XLSX 导入更新用户时，留空角色和状态分别保留原值。重复表头在写入前拒绝。导入结果显示新增、更新、失败数量及失败行原因。
- 点名名单编辑锁定原年份和班级。XBK 导入按原文件行报告年级冲突，课程调整年级范围时保护现有有效选课。

验证范围见[当前测试状态](../testing/TEST_STATUS.md)。改动尚未发布。

## 2026-11-18 全站整改第一批（本地验证）

- 课堂活动可填班、复制历史活动补班后投放。课堂计划可在当前活动超时或被单独结束后继续推进。
- 测评关窗后仍可恢复本人进行中的会话。续答按点击时的时限计时，已交卷时打开原结果。生成题评分、师生答卷和导出使用作答快照，知识点统计优先采用作答记录。
- 通用后台与课堂后台事件流按订阅频道持续核对角色，权限撤除后关闭旧流。

验证范围见[当前测试状态](../testing/TEST_STATUS.md)。本批代码在本地任务分支，尚未发布。

## 历史发布留痕订正（2026-11-04 核验）

以下三条为 2026-11-04 四方台账对齐时逐个核实的结论，用于说明历史版本的可复现边界。
不据此补推镜像、不改写已发布 tag。

- **2.2.5 发布链路缺失，镜像源码不可自证**：`2.2.5` tag 指向 `189205c`，但该提交没有
  `dockerhub-amd64` 发布 run（该 workflow 历史 run 中不存在对应记录），六个 DockerHub 仓库
  也没有 `2.2.5-build-<run>` staging tag 与 `release-set-*` artifact。同提交的 `ci-quality`
  run 41592108696 结论为 **failure**。DockerHub 上存在 `2.2.5` 镜像标签，但缺少 workflow
  与清单证据链，不能证明其与 tag 代码一致。2.2.5 从未部署生产，已被 2.2.6 取代。
- **2.2.1 镜像构建源与 tag 不一致**：`2.2.1` tag 指向 `a3a5a54`；DockerHub 上的 2.2.1
  镜像构建自更早的提交（tag 说明中自述），即镜像早于标签代码。已发布标签不重写，
  该差异保留为历史事实。
- **2.2.2 / 2.2.3 未发布到 DockerHub**：`2.2.2`、`2.2.3` 在 git 有 tag，但在
  `wangsh-backend`、`wangsh-typst-worker`、`wangsh-pythonlab-worker`、`pythonlab-sandbox`、
  `wangsh-frontend`、`wangsh-gateway` 六个仓库全部返回 404。服务器本地保有 2.2.2 回滚镜像集
  （五个 `:2.2.2` 加 `pythonlab-sandbox:2.2.1`），**这是该版本唯一的镜像副本**，
  清理服务器时必须保留。

---

## v2.2.11：安全修复与复审修复（2026-11-17 镜像已发布，生产待部署）

- 构建源 `15c818c`（ci-quality run 44002036552 通过）；`dockerhub-amd64` run 44002776220 发布六镜像，release-set SHA256 `090ff2346c3735313a98fa4557a6c57c41d8928b2dee03cb4690e9c305f7b502`；附注 tag `2.2.11` 已推送 `origin`，对象 `bfce336`、peeled `15c818c`。
- 生产仍为 2.2.10。2026-11-17 操作机到服务器 SSH 6607/22 均为 TCP 可连但握手被关闭，6608 HTTP/HTTPS 空响应；停流、备份、切换和部署后验收均未执行。服务器通道恢复后按 DEPLOY.md 继续。
- 以下各条“未提交、未发布”是修复当时状态；本次已提交并发布六镜像与 tag，生产待部署。

- **PYLAB-IDOR-01（P1）**：`POST /api/v2/pythonlab/optimize/apply/{log_id}` 与 `GET /api/v2/pythonlab/optimize/rollback/{log_id}` 原先只要求登录，服务层仅按自增 `log_id` 查询，未校验 `OptimizeLog.user_id`；任何已登录账号可枚举 ID 读取他人 `original_content` 或把他人记录置为 applied。修复：API 传入当前用户，服务层按 `id + user_id` 查询，不匹配统一返回 404；补双用户 apply/rollback 回归。验证：定向 pytest 18 passed；PythonLab 模块 419 passed / 3 skipped（排除已知自含收集用例）。未提交、未发布、未部署。
- **OPS-07**：`stop-dev.sh --all` 在任何 compose down 前用 `docker compose config` 取 canonical 项目名，并检查 `docker ps -a` 中同一项目是否有由其他目录创建的容器；检测到、项目名无法确定或查询失败均拒绝，需显式 `--include-prod` 才继续。验证：脚本合同 14/14、`bash -n` 通过。未提交、未发布。
- **治理例外清理**：`articles.py` 的重复文章序列化抽到 `presenters.py`（766→563 行），`docker.py` 天花板由 756 降至 658；两条 2026-11-15 到期的 file-size 例外移除。`check_python_governance.py check` 与 `--base-ref 154aae0` 均 **errors=0 / warnings=42**。验证：articles 相关 pytest 18 passed（含 7 个序列化路径回归）。未提交、未发布。
- **真实开发栈验收（2026-11-16）**：dev 栈 7 容器，PG/Redis 挂载 `data/dev/*`，backend 源码挂载并 reload；真实 HTTP + asyncpg 验证越权与文章序列化 **31/31 通过**（B 不能 apply/rollback A，A 不能访问 B；文章管理/公开端点字段符合 schema）。`stop-dev.sh --all` 跨目录拒绝、`--include-prod` 仅移除临时测试项目，真实 7 容器 ID 前后一致；测试日志/文章/分类 0 残留，4 个合成用户已清理。未覆盖：生产、浏览器 UI、PythonLab 沙箱调试。
- **深度审计 P1 修复（2026-11-16）**：PythonLab workspace 符号链接改为父目录临时文件 + `os.replace`，不再跟随学生放置的链接；syntax/cfg 加 256KB 上限、CFG 2000 节点上限，AI messages 50 条/256KB、flow 256KB，AST/CFG 移入有界线程池；DAP 首响应前缓冲上限 8MB/2000 条。验证：PythonLab 430 passed / 3 skipped，真实 dev HTTP 6/6，治理 errors=0 / warnings=42。未提交、未发布；真实 debug WS 未压测。
- **深度审计 P2 修复（2026-11-16）**：对话/测评/小组讨论导出统一 `force_text_workbook`；用户导入在 openpyxl 前接 XBK ZIP 预算；小组讨论 SSE 改短会话、每 5 秒复核成员、移除后断流，改名返回 session；文章更新用 `model_fields_set` 支持显式 null 清空。验证：组合 pytest 1061 passed / 20 skipped，真实 dev HTTP 12/12，治理 errors=0 / warnings=42。未提交、未发布。
- **复审修复（2026-11-17）**：小组讨论 SSE 空闲路径每 5 秒复核、收到消息前复核；flow/parse 服务端钳制 limits 并接入 `run_cpu`；前端消费 `access_revoked` 并停止 403 轮询；syntax/cfg 捕获 `RecursionError`；补 CPU 并发、Excel 逐工作簿断言、baseline 清理。验证：后端 1499 passed / 23 skipped，前端 3 passed + type-check，治理 errors=0 / warnings=42；真实 dev 验证 14/14（SSE 空闲撤销、flow 钳制/truncated、invalid limit 400、syntax/cfg/flow RecursionError），测试数据 0 残留。未提交、未发布。

---

## v2.2.10：PythonLab 调试容器断网与启动恢复（2026-11-06 已部署）

- 构建源 `154aae0`（ci-quality run 42161748042 通过）；发布 workflow run 42162473928 发布六镜像，release-set SHA256 `eeb55305dba1e95a6fb1f85c2473aa6abb602fed9acf0c5287008d5071c7d584`。服务器访问不了 Docker Hub，六镜像经 OCI 归档传输并逐 blob 校验后导入。
- 服务器隔离合成栈 Chrome/WebKit 各 4/4，两名合成学生同时调试各 6/6，调试容器 `NetworkMode=none`、无端口、容器内出站 `Network is unreachable`；2026-11-06 14:13 停流做配对快照，隔离恢复 54 表 / 49 序列 / 2226 Redis 键 / 3 份业务归档一致；按服务切换，PG/Redis 未重建，`current` 指向 2.2.10，停流约 5 分 46 秒。
- 部署后（不登录）：六镜像等于 release-set、详细健康全部 ok、未登录调用 flow 测试连接 401、日志无错误；操作机经域名入口 http 返回 2.2.10 healthy。未做：生产调试会话的网络核对（部署后尚无会话容器）、登录态浏览器验收、外部 https 入口确认。
- 证据：[批次记录](../archive/testing/2026-11-06-release-2210.md)；服务器 `/home/shuhao/wangsh-releases/2.2.10/{backups,evidence}`。回滚目标 2.2.9，步骤见服务器 `2.2.10/ROLLBACK-2210.md`。
- 两项都只改后端（5 个运行文件），无数据库迁移。
- git tag：2026-11-06 附注 tag `2.2.10` 已创建并推送 `origin`，指向构建源 `154aae0`；远端附注对象、构建提交、发布 workflow 和 release-set SHA256 均已核验。

### PythonLab 调试容器断网（PYLAB-NET-01，`a8fcb44`，已推送 origin/main，推送后 ci-quality run 42149242348 通过）

- 问题：debug 容器在默认 bridge 上、可出站，学生代码的联网限制只靠工作区里可改写的 `sitecustomize`（PythonLab 文档 OPS-01）。学生代码可以访问外网与 bridge 上可达的服务。
- 修复：`backend/app/core/sandbox/docker.py` 让 debug 也 `--network none`，不再发布宿主端口；启动以容器内就绪检查（`/proc/net/tcp`）为准。复用要求两种模式都无网络。`dap_ws` 对 Docker 会话不再要求宿主端口（DAP 本就经 `docker exec` 在容器内连接），旧 TCP 会话保留端口校验。
- 验证（本地开发栈）：PythonLab/sandbox pytest 488 passed / 60 skipped；容器内绕过 `sitecustomize` 的 TCP/UDP 出站均 `Network is unreachable`、DNS 失败；两名合成学生同时调试各 6/6；Chrome channel 与 WebKit 真实点击各 4/4；独立审查通过。未覆盖：生产验证。
- 切换与回滚（按代码推断，未实测）：backend 与 pythonlab-worker 同版本切换；回滚到 2.2.9 后，2.2.10 建的调试会话以 4410 关闭，2.2.10 建的沙箱容器不能被 2.2.9 复用，等清理任务回收后学生重新开始调试即可。**订正（2026-11-06 部署前工具审查）**：部署流程的冻结步骤遇到任何 `pythonlab_*` 动态容器就拒绝停流（`freeze_and_backup.py`），旧版本的调试容器不会带进新版本；沙箱复用先比对镜像（`Config.Image` 带版本号），跨版本复用报的是"运行环境资源或镜像不兼容"，不是网络或端口错误。部署后核对带 `wangsh.pythonlab.runtime-mode=debug` 标签的容器 `NetworkMode` 均为 `none`。
- 详情见[审查问题修复计划](../archive/plans/2026-11-05-release-228-review-fixes.md)。

### worker 在启动中途丢失后，会话恢复必定失败（PYLAB-03，`900a8ab`，已推送，推送后 ci-quality run 42155133967 通过：pytest 3819 passed / 123 skipped）

- 问题：worker 在会话 `STARTING` 中途丢失、启动任务再次执行时，恢复路径本应接管已建好的那一代容器，但期望挂载值是没有 `await` 的协程对象，复用检查必报"运行环境工作区不兼容"，会话进 `FAILED`，学生需重新启动。失败是关闭方向，不越权、不删资源。
- 范围：`d972f5d`（2026-09-12 治理复杂度拆分）引入；2.1.6 至 2.2.9 均受影响，包括生产 2.2.9。
- 修复：`backend/app/tasks/pythonlab.py` 的 `_recovery_expected_config` 改回 `await`。
- 验证（本地）：新增走真实 Celery 任务的恢复测试（plain/debug × 重试/重投递）与三种拒绝用例，修复前恢复用例均失败；独立审查通过；开发栈真实 Docker 两种模式都接管同一容器与同一 generation，修复前写法在同一环境复现该错误。未覆盖：真实 worker SIGKILL 加 broker 重投的端到端。
- 切换：无额外步骤；已因本缺陷进入 `FAILED` 的会话不会自动恢复。

---

## v2.2.9：2.2.8 审查修复（2026-11-06 已部署）

- 构建提交 `50f8c9f`；发布 workflow run 42050650608 发布六镜像，release-set SHA256 `0471e46b166b3b65b59405289fdc1dd7c3e9e3c6229bee7f0413c26b45fc276e`。服务器访问不了 Docker Hub，六镜像经操作机按 digest 生成 OCI 归档传输，服务器逐 blob 校验后导入。
- 服务器隔离合成栈 Chrome/WebKit 各 4/4，两名合成学生同时调试各 6/6；2026-11-06 07:26 停流做配对快照，隔离恢复 54 表 / 49 序列 / 2225 Redis 键 / 3 份业务归档一致；按服务切换，PG/Redis 未重建，`current` 指向 2.2.9，停流约 4.5 分钟。
- 部署后（不登录）：六镜像等于 release-set、详细健康全部 ok、未登录调用 flow 测试连接 401、日志无错误。外部入口：2026-11-06 07:48 老大用手机流量（不经操作机代理）打开 `https://wangsh.cn:6608` 正常；同一时段网关记录 47 个外部来源请求（200×45、401×1、429×1），确认外部入口经 2.2.9 网关可用。登录态浏览器验收未做。
- 证据：[批次记录](../archive/testing/2026-11-06-release-229.md)；服务器 `/home/shuhao/wangsh-releases/2.2.9/{backups,evidence}`。
- git tag：2026-11-06 附注 tag `2.2.9` 已创建并推送 `origin`，指向构建源 `50f8c9f`；与 `2.2.10` 一起原子推送，远端附注对象与构建身份核验一致。

逐条方案、审查结论与剩余验收见[审查问题修复计划](../archive/plans/2026-11-05-release-228-review-fixes.md)。提交：`d6375a3` SSRF-FLOW-01、`199c5e9` D3、`2d239cf` A-1/A-2/FE-TEST-01、`0fa64ca` D-R2、`98f1c46` PYLAB-02；`50bb866` 为 A-2 治理复杂度修复（行为不变）。

### PythonLab 多人同时调试端口冲突（PYLAB-02）

- 问题：调试容器固定发布宿主 `127.0.0.1:5678:5678`，同机第二个调试容器启动失败（`port is already allocated`），学生看到"运行环境启动失败"。该行早于 2.2.2，生产 2.2.8 受影响。
- 修复：`backend/app/core/sandbox/docker.py` 改为 `-p 127.0.0.1::5678`，仍只绑定回环地址，宿主端口由 Docker 分配，实际端口由既有 `_get_dynamic_port()` 读回。DAP 数据经 `docker exec` 在容器内连接，不经宿主端口；但读回端口仍是启动门槛（读不回时新建容器报超时，`dap_ws` 要求端口大于 0）。
- 同批收紧（独立审查发现的回归）：修复后同机可并存多个调试容器，原 debugpy `--listen 0.0.0.0` 会让同一 bridge 上其他学生的代码直连本调试器；改为 `--listen 127.0.0.1`，容器内 DAP 代理本就连 `127.0.0.1`，不受影响。
- 验证（本地）：修复前 provider 层两名合成用户复现第二个失败；修复后 PythonLab/sandbox 相关 pytest 472 passed / 60 skipped；provider 层两名合成用户同时启动成功（宿主端口不同）、各自 DAP `initialize` 返回 success、容器内 debugpy 仅监听 `127.0.0.1:5678`。未覆盖：真实浏览器双人同时调试、生产验证（待发布后）。
- 未变：debug 容器仍在默认 bridge、可出站（PythonLab 文档 OPS-01），学生代码的联网限制仅靠可绕过的 `sitecustomize`，已列为 PYLAB-NET-01，见[审查问题修复计划](../archive/plans/2026-11-05-release-228-review-fixes.md)。

### flow 测试连接可被任何登录用户用来请求内网（SSRF-FLOW-01，P1）

- 问题：`POST /api/v2/pythonlab/flow/test_agent_connection` 只要求登录，服务器按请求体 `api_url` 发出请求、跟随重定向、失败时回显上游响应体前 600 字；学生账号直接调用即可让服务器访问局域网或本机服务并读回内容。由 `39293d2`（2026-04-11）引入，生产 2.2.8 受影响。
- 修复：接口改为仅管理员可调（前端唯一入口本就在管理员页）；`code_generator.py` 的 `chat_completion` 在发出请求前做出站硬校验，被拒时直接返回"目标地址不允许"、不重试；不再跟随重定向，3xx 判失败；HTTP 错误对外只返回状态码与固定文案，响应体限 500 字、替换密钥后只写服务端日志。
- 行为变化：①管理员"测试连接"不再显示上游错误原文（例如 DeepSeek "model not exist"），排错需看服务端日志；②学生可达的 AI 对话、代码优化、流程图生成三个接口的地址取自管理员 feature flag，同样受出站硬校验约束。flag 指向私网或 `host.docker.internal` 且不在 `AGENT_TRUSTED_INTERNAL_ENDPOINTS` 白名单内时，上线后会报"目标地址不允许"。2026-11-05 只读核对生产：生效的 `python_lab_agent_config` 指向公网服务商，校验通过、不重定向，不受影响。
- 验证（本地）：新增 13 条测试（内网、回环、元数据地址被拒且不发请求；302 不跟随；500 不回显；学生、教师 403，管理员可调）全部通过；独立审查通过。开发栈 API 与管理员页浏览器验收通过（合成供应商桩）。生产 flag 只读核对通过。

### 智能体"测试连接"恢复可用，出站不再跟随重定向（A-1、A-2、FE-TEST-01）

- 问题：①2.2.5 起（`aeae945`）"测试连接"把拼接前的相对路径交给出站校验，所有智能体测试恒失败（A-1）；②智能体出站跟随重定向，硬校验只查首个地址，上游 302 可把请求带到内网（A-2）；③前端按外层信封判定，把测试失败显示成"成功"（FE-TEST-01）。
- 修复：测试连接校验实际请求的完整地址（Dify 校验 `api_endpoint`）；对话（普通/Dify、流式/阻塞）与测试连接逐请求不跟随重定向，3xx 判失败、提示"请填写最终地址"、不回显响应体；前端两处改按 `data.success` 判定并显示 `data.message`。
- 行为变化：依赖 http→https 或补斜杠跳转的智能体地址会开始失败，需改填最终地址；学生端对话页遇此类错误只显示固定文案，排查用管理员测试连接。
- 验证（本地）：新增后端测试 13 条、前端 4 例通过；独立审查通过。开发栈合成桩下测试连接成功、302 不跟随、学生流式对话正常，两处管理员页浏览器显示正确。生产只读核对：智能体当前全部停用；公网地址不重定向，Dify 内网白名单地址未发请求、重定向情况未核，重新启用后用管理员测试连接确认。

### 发布 workflow 拒绝覆盖已发布的版本 tag（D-R2）

- 问题：main 版本号仍是 2.2.8 时，按默认参数重跑发布 workflow 能过全部门禁并覆盖已发布的 2.2.8 六个镜像，之后从 registry 回滚到 2.2.8 会拉到新镜像。
- 修复：`dockerhub-amd64.yml` 在登录之后、构建之前逐个检查六个版本 tag；任一已存在，或 registry 未明确回答 not found，即失败退出。合同测试实际执行该步骤，并经 6 种变异验证能拦住失效改动。门禁说明见 [CI/CD](CICD.md)。

### 回退仓库 compose 顶层 `name: wangsh`（D3）

- `a129e14` 给仓库 `docker-compose.yml` 加的 `name: wangsh` 已删除，文件恢复为与 2.2.8 一致。该行只在 main 上，从未随版本发布。保留它会让服务器发布目录里的裸 `compose down` 或 `stop-dev.sh --all` 有机会作用于生产项目；生产命令照旧显式传 `-p wangsh`。

### 同版本还包含（2.2.8 部署后已在 main 的修复）

- **D6 计分修正（会改变学生成绩）**：固定题逐题计分，仅自适应题按知识点保留首轮；同一知识点多道固定题不再折叠。上线前须告知教师（`a129e14`）。
- **发布命令作用域**：`deploy.sh` 的 `pull-up`/`up-no-build` 只对六个业务服务 `--no-deps` 启动，不再触及 postgres/redis（`6da7580`）。
- **前端失败态（UI-03）**：公开启动器 flag 加载失败显示错误与重试，不再伪装为"管理员未开启"；点名班级选择器区分无权限、加载失败与无数据（`6da7580`）。
- **D14**：移除不可实例化的 k8s sandbox provider 注册，未知 provider 启动即报错；**D13**：prod-smoke 只在失败时写 `failures.md`（`a129e14`）。
- 没有 Alembic 迁移；沙箱镜像目录与 2.2.8 相同，镜像随版本号重新发布。

## v2.2.8：Linux Docker内DAP通道（2026-11-04 已部署）

- 修复源 `210655a` 经 PR #17 六项门禁合入 main 的 `2d9dda0`；
  [workflow41783222115](https://github.com/shuhao0727/wangsh/actions/runs/41783222115) 发布六镜像，
  release-set SHA256 `cda44253f4ba39880ed45c20b16fc817392e2d5e3ee4cf020043cdf8bc9e9ba0`。
- 六镜像按 digest 精确到达服务器（三个原生拉取，三个经本次授权的临时 SSH 通道 + OCI 原 digest 传输，
  逐 blob 校验，未重建或重打包 manifest），官方 registry 核验 `images=6`。
- 纯正式镜像隔离合成栈 Chrome/WebKit 各 4/4 通过；随即停流做 PG/Redis 配对快照与
  上传/PDF/PythonLab 归档，隔离恢复 54 表/49 序列/2221 Redis 键/3 份业务归档全部一致，
  新代码在恢复数据上正常启动。
- 按服务切换：PG/Redis 未重建（ID、启动时间、挂载不变），应用与网关切到 2.2.8，
  `current` 指向 `/home/shuhao/wangsh-releases/2.2.8/source`；部署后专用合成 admin 账号
  在真实浏览器 Chrome/WebKit 各 4/4 通过后按精确 ID 停用并软删除。
- 证据：`docs/archive/testing/2026-11-04-release-228.md`；服务器
  `/home/shuhao/wangsh-releases/2.2.8/{backups,evidence}`。

## v2.2.8（原记录）：Linux Docker内DAP通道（发布准备）

- 2.2.7正式候选证实：沙箱内部debugpy监听正常，但backend容器无法访问Linux宿主loopback
  映射。按可信session/token/exact container ID在workspace fence内建立Docker exec固定代理，
  仅连接沙箱自身127.0.0.1；不公开DAP、不回退其他主机、失败取消回收传输。
- 服务器修订合成栈Chrome/WebKit原四场景各4/4通过；后端隔离205项、JWT/ASGI78项通过，
  治理errors0/warnings41、baseline未变。当前准备2.2.8新构建，不覆盖已发2.2.7。

## v2.2.7：已发布，Linux正式候选阻断（2026-11-04，未部署）

- 修复ce78e0d及Linux关闭断言续修d87f7e9经6项PR门禁合入main的5e6c369；
  [workflow41763078161](https://github.com/shuhao0727/wangsh/actions/runs/41763078161)成功发布六镜像，
  2.2.7 tag精确指向构建源，release-set SHA256为
  b694677b5234d943f59e29be9323e1e5a70eea96446ce6e9a4033d4acaa4c969。
- 六镜像官方registry、本地RepoDigest/amd64及打包源码hash核准；mirror缺失的layer按用户
  允许的SSH+OCI原digest无损传输，逐blob校验，未改manifest或跳过清单门禁。
- 服务器正式候选Chrome输入通过，但调试首次暂停前失败；内部5678可连、backend三个宿主
  候选地址均拒绝，确认Linux回环可达性缺口。生产未停流，转入2.2.8，不覆盖已发版本。

## 2026-11-04：PythonLab TTY附着竞态修复（本地候选 → 随 2.2.8 发布）

- debug终端从“Docker attach进程已创建”改为Engine101握手后就绪，使用当前Docker上下文，
  按可信session/token/exact container ID附着；失败/取消清理本次传输，不删未知容器。
- binary ready确认与程序文本分离；前端按当前会话门控启动/configurationDone/Continue/Step，
  断开、stop/reset或旧世代失效；保留TTY单路输出与原烟测完成门限，不用固定延时。
- 最终修订生产build的原Chrome channel/WebKit四场景各4/4通过，普通debug输出8、多断点5且
  session0；后端191项、JWT/SQLite/ASGI78项、主前端875项通过（PythonLab295为子集）。
  调试input及无断点既有合同补验通过；WebKit原有DAP关闭console信息保留，实际范围见测试状态。
- **订正（2026-11-05）**：本段最初写“未提交的本地修订、未发布/部署”。该修复先经 PR #17 合入 main
  的 `5e6c369`（2.2.7 标签提交），再包含于 2.2.8 构建源 `2d9dda0`，随 2.2.7/2.2.8 发布，2.2.8 已部署生产。
  当时所述“未发布”仅指写下该段时的状态，不代表当前；原始记录保留，结论以上述订正为准。

## v2.2.6：镜像已发布，生产未部署（2026-11-04核对）

- 2026-11-03由构建源 `c45ad0ef2cdbd7844874fcfbfc6c5e817408d42c` 完成
  [发布workflow41661803455](https://github.com/shuhao0727/wangsh/actions/runs/41661803455)，
  source-guard、三项quality-gate与build-and-push成功；六个linux/amd64镜像及release-set已发布。
  2026-11-04联网复核workflow及远端2.2.6标签仍精确指向构建源，不重发或覆盖旧2.2.5。
- artifact为 `release-set-41661803455`，清单SHA256为
  `f663933820e95584499a7190b6c56cf7b2a3816d78a23a8fb589b07026721ea7`；
  六镜像身份及本轮验收详见[批次证据](../archive/testing/2026-11-04-release-226.md)。
- 覆盖门禁、调试状态守卫、严格smoke与PDF禁eval修复；lock中is-docker恢复为同tarball/
  integrity对应的实际2.2.1元数据，未升级该依赖，不宣称依赖漏洞清零。
- 外网SSH已恢复，后续只使用 `wangsh.cn:6607`。现场仍为2.2.2/healthy；PG/Redis实际bind
  与备用production Compose命名卷不一致，独立候选配置保留真实挂载，不重建基础设施。
- 候选完整合成smoke14项及13页UI通过，但原脚本Chrome/WebKit普通debug均缺最终输出8；
  独立时序/附着等待对照支持TTY竞态，尚未修复，不能把延迟诊断当发布验收通过。
- 服务器官方registry manifest核验连接超时，发布门禁仍阻断；未停流、配对备份/隔离恢复或
  切换应用。镜像已发布不等于生产已生效，当前结论见测试状态与RELEASE-01。
- 订正：本节此前停留“发布准备/尚未构建”，落后于已完成workflow；本轮按现存清单及联网
  结果订正，不以旧文档重复发布，也不将本机验收冒充生产部署。

## 2026-11-03：RELEASE-01 门禁修复（已合入main，未部署）

- 复用Provider出站端点校验与认证固定身份投影，消除相对原基线的复杂度/文件规模回归，
  保留原白名单、请求前拒绝、取消传播、账号状态和凭据匹配合同；未放宽治理baseline。
- 前端lock只补三个缺失的 `@emnapi/*` peer/传递条目，普通 `npm ci` 干净安装通过；
  不改直接依赖版本，不用 `--legacy-peer-deps` 代替CI准入。
- 端点软保存19项自含测试保留独立 `-I -B -S` 执行，普通pytest只精确排除该模块，避免
  正常app导入冲突；新增workflow合同守住两处，不减少用例或coverage范围。
- 调试Continue/Step及握手running fallback增加同步世代/session/lifecycle守卫；补真实hook
  交错回归，防止旧响应覆盖新暂停/停止；不把该独立竞态未经证据归为原owner CI失败根因。
- pointer smoke核对精确断点行、已停止/输出/会话清零，保留原超时；新增Chrome/WebKit入口、
  固定错误码/阶段摘要与helper合同，不输出原始错误快照；两项PR门禁同步覆盖helper变更。
- PDF预览显式关闭PDF.js动态求值，缓解CVE-2024-4367路径；不升级整批依赖或宣称audit清零。
- 已发2.2.5 tag/镜像保持不变；本地复验不等于远端CI通过，也不解除生产发布阻断。
  实际结果与未覆盖项见[当前测试状态](../testing/TEST_STATUS.md)。

## 2026-11-02：高优先级审查修复（本地未提交、未发布）

- 运维入口先固定显式调用方相对配置/备份/清单/恢复路径，父回滚和备份子进程沿用同一目标。
- 开发入口拒绝按固定名称删除容器，先核对 Compose 来源和 bind；启停共用 exact-PID 归属守卫，
  保留未知来源进程，修正无进程状态和符号链接路径，后端/worker 使用同一解释器。
- 配置检查改用 canonical JSON，独立处理两栈环境与个人覆盖，未知不作隔离证明；新增开发模板，
  缺开发配置不再回退生产。上传默认对齐 `data/dev/uploads`，不自动搬迁历史文件。
- 保存 endpoint 使用异步软校验，固定日志不携带 URL/名称/异常原文；策略仍是告警而非硬拒绝。
- 游戏请求体预算对齐后端 502MiB（526385152 字节），普通路径和 30 秒读取边界不变。
- 停止入口 `--all` 统一清除外部 Compose 选择器，按显式开发/生产文件停止；修复 bash 3.2 空数组兼容；部署文档同步 526385152 字节与 5433 开发连接口径。
- 订正台账中的误关闭状态；功能未合入的事项恢复原编号跟踪，未借此实施其他 ASYNC/PRIV 功能。

验证以[当前测试状态](../testing/TEST_STATUS.md)为准。仅隔离合成回归，不代表真实服务、历史数据、
完整镜像或生产已验收；本批未部署、重启、迁移或变更真实配置。

## v2.2.2：AI 伙伴评分真正可用（2026-10-29 09:50 已部署）

2.2.1 的镜像构建于 2026-10-28 22:17，构建源是 `c0b44b6`；而 tag `2.2.1` 指向
`a3a5a54`，比镜像新 5 个提交。代码级特征已确认镜像里既没有评分修复
（`MODEL_HTTP_TIMEOUT_SECONDS`）也没有治理拆分（`classroom_queries.py`）。
所以 2.2.1 部署后用户访问评分仍是 504/502——**修复从未真正上线**。

本版把修复重新构建并验证到端到端 HTTP 200。

### 评分的三个独立故障（逐个修掉）

1. **`<think>` 思维链污染 JSON**（`5a4c86d`）
   Dify 的 DeepSeek 插件把推理写进 `<think>…</think>` 并与答案共用同一字符串。
   评分路径没接平台的 `assistant_answer_sanitizer`，`json.loads` 首字符是 `<`
   必然失败。改为统一走 sanitizer。

2. **网关 30 秒切断**（`0834433`）
   `@api` 通用 handler 的 `response_header_timeout 30s` 卡的是「等后端返回响应头」
   阶段——评分端点整段推理期间不发响应头，30s 一到 Caddy 就断开。
   实测评分耗时 24–43s，超过一半请求因此失败。
   给 `/api/v1/ai-partner/evaluate` 单独 handler，放宽到 120s。
   同时三层预算整体上调：httpx 20→75s、总预算 25→80s、Redis 锁 35→90s、
   前端 axios 65→110s（前端必须比后端宽，否则用户先看到 abort）。

3. **模型返回 5 个维度**（`e34270f`）
   模型偶尔把 suggestions 里一条塞进 `dimensions`，而 schema 是
   `min_length=4/max_length=4` → `ValidationError`。这是「有时能过有时 502」
   的根源。新增 `_normalize_dimensions`：按 key 白名单精确挑 4 项，
   多余项与重复 key 丢弃；**缺任何一项仍判无效**，不补 0 分糊过去。

另加 `_extract_json_object`：模型在 JSON 前后多写解释或包 ```json 围栏时，
用括号配对扫描（正确处理字符串内 `{}` 与转义）截出对象重试。

### 其它修复（相对 2.2.1 镜像）

- `5f6e815` 三个超基线文件真拆，governance errors 3 → 0
- `3bdb184` `alembic_version` 两条建表路径主键对齐（空库 bootstrap 原先无主键，
  会破坏单 head 前提）；用户页批量删除补确认弹窗与互斥

### 部署过程中发现的配置问题

- **服务器 `.env` 的 `REDIS_HOST=127.0.0.1`** 覆盖了 compose 默认值
  `wangsh-redis-1`，容器内 127.0.0.1 指向自己，Redis 连不上、健康检查 degraded。
  已改为 `wangsh-redis-1`。这也说明 compose 的默认值只在 `.env` 未设置时生效。

### 验证

- `tests/ai_partner`：**127 passed / 1 skipped**（新增 9 项覆盖 think 剥离、
  前后缀容忍、多余维度收敛、缺维度拒绝、重复 key 去重、超时预算嵌套）
- 网关合同 61 passed / 0 fail；根脚本 89 passed
- 生产端到端：**连续 3 次 `POST /api/v1/ai-partner/evaluate` 全部 HTTP 200**，
  返回 total=35、四维度齐全、6 条建议、evaluation_id 正常
- 数据完整性：**433 用户 / 55 表 / head `20261026_0001`**，与部署前完全一致
- 8 容器全 healthy

---

## v2.2.1：Dify 连续对话与评分修复、S4 缺陷、性能与前端体验（2026-10-28 23:39 已部署）

### 修复

- **AI 伙伴评分可用**：新增 `AGENT_TRUSTED_INTERNAL_ENDPOINTS` 受信内部端点白名单，
  四元组严格匹配（scheme + host + 显式 port + path 前缀）。此前 SSRF 检查把 Docker 内网
  `172.18.0.2` 判为私网，评分请求在发往 Dify 前就被拦（503）。`_is_disallowed_ip` 一行未改，
  未命中白名单的目标继续全拒。
  白名单打通后暴露了另外两个独立故障（`5a4c86d`）：Dify 把思维链和答案塞进同一个字符串
  （`<think>…</think>{json}`），而评分路径没接 `assistant_answer_sanitizer`，`json.loads`
  必然失败 → 502；以及三层超时倒挂（内层 httpx 20s < 外层 25s），而实测真实评分需
  22.5–34.1s → 504。现剥离思维链、并把预算改为 45s / 50s / 锁 60s 严格嵌套。
- **Dify 连续对话上下文**：流式对话此前只把最后一条 user 消息当 query，多轮第二轮上下文全丢
  （7 个应用连续追问全部失败）。本版做阶段一止血——把历史折叠进 query，双重上限
  （最近 4 轮 / 3000 字符），超出从最早一轮整轮丢弃。评分路径保持无状态。
- **用户唯一性**：双字段各命中不同用户时 `or_` 返回多行，`scalar_one_or_none()` 抛
  `MultipleResultsFound` → 500。两处加 `.order_by(User.id).limit(1)`。
- **用户导入**：非法 UTF-8 CSV 与损坏 xlsx 由 500 改为 400 并给出可操作提示；
  非法角色值不再静默降级成 `student`，改为行级 error。
  另补两处（`bda288b`、`bc7b4eb`）：xlsx 内部 XML 损坏抛的是 `ParseError`——它既不是
  `ValueError` 也不是 `OSError` 子类，此前漏在捕获清单外；且文件级失败时缺 `rollback`，
  前面已 flush 的行会被调用方后续 `commit` 写进库，造成「报了错却入库一半」。
- **移动端文章目录**：`SplitPanePage` 堆叠时 `gridTemplateRows` 只有一行却塞两个子元素，
  目录面板被压成 0px 完全不可见。改为两行 + 左侧 40vh 限高可滚
  （需 `alignSelf: start`，否则网格 stretch 会让内部列表仍滚不动）。
- **网关合同测试**：`c3a845a` 把 server 级 `write` 改成 `0` 后合同测试仍要求 `30s`，
  实测已失败。修正期望值并补反向断言。

### 配置影响

生产需要在 `.env` 增加：

```bash
AGENT_TRUSTED_INTERNAL_ENDPOINTS=http://docker-api-1:5001/v1
```

不配置则评分行为与修复前一致（仍 503）。白名单只放这一条，新增需走变更评审。

另有两项部署侧修正：`b6b3eaf` 补上 compose 对上述变量的透传（否则只在宿主 `.env` 里
生效、进不了容器），`6bff788` 修正该提交误删的 `AI_AGENT_MAX_OUTPUT_TOKENS`；
`8a42f22` 把 `REDIS_HOST` 从短名 `redis` 改为容器名 `wangsh-redis-1`——本栈 backend
同时加入 `docker_default` 网络以访问 Dify，而 Dify 也有一个名为 `redis` 的服务，
短名会被抢占，导致连到需要密码的 Dify Redis 并报 `Authentication required`。

### 性能优化（五项）

- **首屏 markdown-vendor 移出静态闭包**（`2a747ee`）：Entry JS 1041.3 KB → 594.2 KB（−43%），
  gzip 317.6 → 186.2 KB（−41%）。根因是两处叠加——入口 `import 'katex/dist/katex.min.css'`
  被判进 markdown-vendor，且 Rolldown 的 `manualChunks` 默认 `includeDependenciesRecursively`
  会把 react、react/jsx-runtime 递归吞进同一 chunk。改为 `output.codeSplitting.groups` +
  `priority`（react 100 > markdown 10）。只改 jsx-runtime 分组无效（实测过）。
- **导出改线程池**（`91cd134`）：pandas/openpyxl 是同步阻塞调用，直接写在 `async def` 里
  会卡住事件循环。实测 3000 行 + 样式：最大停顿 231ms → 47ms（5x）。
- **agent_analysis 加 LIMIT 5000**（`91cd134`）：原本 `content`（TEXT）数万条全文进内存，
  再 join 成字符串翻一倍。改为 `ORDER BY created_at DESC LIMIT 5000`，取回后 reversed()
  恢复升序，下游时间线语义不变。
- **学生端 `/classroom/active` 批量取作答**（`91cd134`）：原本每活动一次往返，
  改为 `IN` 一次查回。
- **SSE 连通后停轮询**（`2a747ee`）：`ClassroomPanel` 的 3s 轮询原本无条件启动，
  SSE 连上后仍在跑——一节课 45 分钟 × 每生 3s ≈ 每生 900 次请求。改为收到 `connected`
  停轮询、`onerror` 恢复。

### 前端体验（S5 三项重开发）

`9f84619` 大回滚删掉的三项，本版按当前代码状态重新实现（不是恢复原样）：

- **语义色彩 token 体系**（`2e5d002`）：新增 `frontend/src/lib/cssTokens.ts`，把
  `--ws-color-*` 解析成 TS 可用的具体色值，供 ECharts Canvas 等拿不到 CSS 变量的场景使用
  （`fillStyle = 'var(--ws-color-*)'` 会静默失败变黑，是踩过的真实坑）。配 2 个测试，
  其中 contract 测试守 TS 常量与 `index.css` 的一致性。
- **内容运行时懒加载**（`2e5d002`）：KaTeX / highlight.js / Mermaid / D3+Markmap 从
  `index.html` 的 7 个 `<script defer>`（gzip ≈1.37MB）改为 `contentRuntimeLoader.ts`
  在首次真正渲染时按需注入。首屏静态脚本请求 7 → 0。
- **AI Partner 独立入口**（`2e5d002`）：Caddyfile 为 `/games/ai-partner` 加了独立
  `try_files` 条目，该路径不再落到主 SPA 的 `index.html`，而是返回自己的
  `index.html`（实测 522B vs 主站 1508B）。
  注：此项只覆盖 `/games/ai-partner`，**不涉及** `/docs/` 等其它目录——
  `/docs/` 仍由 SPA 回退（实测返回 1508B，与 `/` 相同）。

### 工程治理（`9cdb9cd` 等）

governance errors 5 → 0，四项历史债务真正拆分而非登记豁免：

- `_apply_valid_import_rows` complexity 16 → 拆出 `_prepare_import_context`
- `build_assessment_export_xlsx` complexity 35 → 拆成 3 个辅助函数
- `course_selection_workbook.py` 706 行 → 抽 `workbook_types.py`，降为 617 行
- `selection_rules.py` 759 行 → 抽 `selection_capacity.py`，降为 680 行
- `matches_trusted_endpoint` complexity 18 → 拆出 `_parse_trusted_candidate`

### 已知局限

- Dify 连续对话只做到阶段一：每次仍是全新 query、不带 `conversation_id`，
  Dify 后台会话列表与统计会碎。终态方案见
  Dify 缺陷修复计划（正文已清理） 的阶段二。
- 双字段冲突只提示 id 最小的那个字段，不是精确语义（代码注释已说明取舍）。
- `docs/features/ASSESSMENT.md:74` 的 head 仍是过期的 `20261020_0001`，未在本版订正。

### 验证

- 本地门禁：根脚本 89 passed、文档合同 152 files / 703 links、版本一致性 2.2.1、
  compose 生产与 dev 均通过、网关合同 PASS、**governance errors=0**
- 后端：`tests/users` 36 passed、`tests/ai_agents` 350 passed、`tests/ai_partner`
  121 passed / 1 skipped、`tests/xbk`+`tests/assessment`+`tests/classroom` 合计
  **1755 passed / 125 skipped**（2026-10-29 实测；此前记的 1997 无法复现，已订正）
- 前端：`tsc --noEmit` 0 错误、`token:check:ci` 0 undefined / 2077 引用、
  S5+性能新增测试 52 项通过
- **生产部署**（2026-10-28 23:39）：六镜像 linux/amd64，digest 与 release-set 一致；
  `/api/health` 返回 `version=2.2.1`、`status=healthy`、database 与 redis 均 healthy；
  8 容器全 healthy；433 用户 / 55 表与部署前一致
- **评分链路 L3**（2026-10-29）：临时容器挂载修复代码 + 生产 env/网络跑真实评分两次，
  34.1s / 24.8s 均成功（total=51 / 36）。修复前同样调用分别止步于
  `JSONDecodeError`（502）与 20s `ReadTimeout`（504）
- **服务器 L3 仍待验证**：连续对话追问、SSE 80s 长连接

---

## v2.2.0：代码审查瘦身、热点归类与使用记录详情（2026-10-26 20:52 部署）

六镜像已发布并部署到生产（`/api/v1/health` 返回 `"version":"2.2.0"`、`environment: production`）；
源码标签 `2.2.0` 指向 `62d3976`（发布提交 `af8caec`）。部署准备与风险见
部署准备清单（2026-10-26）（正文已清理），发布后遗留项见
遗留待办（2026-10-27）（正文已清理）。

### 代码审查与瘦身（`cd868f8`）

- 删除 10 个零引用函数（`check_and_auto_end`、`analyze_fill_blank_stats`、`_build_dify_progress_log`、`_nonempty_chunks`、`call_llm_stream`、`cluster_terms`、`_parse_int`、`set_print_a4_landscape`、`_call_dify_stream`、`_call_openai_compatible_stream`），`llm_agent_base.py` 250→175 行；本批改动（含热点归类）累计 69 个文件，其中已跟踪部分净删 1,983 行。
- 三份重复的 LLM 调用合并为统一 `call_llm()`，抽出 `core/sse.py` 与 `xbk/import_errors.py`。
- 复杂度：`submit_answer` 复杂度 40→4、行数 222→44（抽出 `question_picker.py`）；前端 `Xbk/index.tsx` 1997→1279（抽出 `columns.tsx`、`XbkFilterBar.tsx`），GroupDiscussion 抽出 `DiscussionToolbar.tsx`。
- 性能：分类列表 SQL 7→3 次；echarts 改为按需注册，构建产物 1,035,150 B→584,082 B（省 43.6%）。
- 回归修复：echarts 按需注册先后漏 `RadarChart`/`RadarComponent` 与 `SVGRenderer`（雷达图空白、`var(--ws-*)` 失效导致全图全黑）；Reader 截断提示误放进目录大纲 Tab。

### 热点问题按教师提问逐条归类（`4ea3d69`）

即历史记录中的热点问题按教师提问归类（正文已清理）与
热点结果时间视图（正文已清理）两节所述内容（均记于 2026-10-24），本次随 2.2.0 发布上线；
多轮投票（默认 3 轮、上限 5 轮、一致率不足 2/3 标为待确认）也在发布代码中
（`hot_agent.py` 的 `VOTE_ROUNDS` / `merge_votes`）。
另修复验证中发现的教师提问编号重复（自动识别与手填各占一个 Tn）与分析详情接口 500
（ORM 对象写入 Redis 后无法通过响应校验）。

### 使用记录详情与入口嵌入式样式（`02805bc`、`76cb9c3`）

- 智能体使用记录详情：学生/智能体信息并排、窄屏纵向；对话按问答分段，回答支持 GFM Markdown；加载失败可回退到记录中保存的问答；空态区分加载失败/无搜索结果/暂无数据。
- 首页五个模块入口同排、信息技术入口两列，去掉胶囊底色、边框与阴影；加载骨架同步新布局。`76cb9c3` 把骨架屏硬编码像素改为 Tailwind 刻度以通过 ui-audit 门禁。

### 数据库与 CI

- 新增迁移 `20261026_0001`（`20261026_0001_idx_classroom_plan_items_activity`）：为 `znt_classroom_plan_items.activity_id` 建索引，服务 `ON DELETE CASCADE` 级联路径，60k 行基准 1.722ms→0.662ms。生产该表为 0 行，建索引毫秒级完成。升级后 head 为 `20261026_0001`。
- `448aa98` 让 CI 真正执行并发/迁移/token 轮换/KNN 采集等 118 个此前一律 skip 的用例（开启 `TEST_DATABASE_URL` 后 260 passed / 61 skipped）。
- 版本号六处配置同步到 2.2.0；`workflow-contracts.test.mjs` 漂移用例改为由当前版本派生 `${sourceVersion}-drift`，不再硬编码版本号。

### 验证与部署

- 发布前：后端 3646 passed / 123 skipped / 0 failed（专用测试库 + `alembic upgrade head`）、前端 779 passed、`tsc` 与治理 errors=0 通过；`ci-quality`（`0f2df61`）与 `markdown-quality`（`62d3976`）通过。
- 部署（2026-10-26 20:52，192.168.5.3）：六镜像全部切到 2.2.0 且 digest 与 Docker Hub 一致；迁移执行到 `20261026_0001`，索引已建成；数据 321 用户 / 3 文章 / 9 智能体与部署前一致；首页、信息技术、使用记录三页实测无溢出、无 console 错误；服务器旧镜像已清理。

> 待补：2.2.0 的 release-set 文件名与 SHA-256、六镜像 digest 对照表、部署前备份与离机证据目录，
> 本轮未能从仓库记录中核实（本地 `.codex/releases/` 已于 2026-11-01 清理），不在本文补写。
> 另：仓库有 git tag `2.2.0`，但 GitHub Releases 中没有 v2.2.0 发布页（`gh release view v2.2.0` 为 not found）。
