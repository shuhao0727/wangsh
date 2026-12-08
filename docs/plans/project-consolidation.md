# 当前项目待办台账

> 状态：active
> Owner：project-governance
> 最近复核：2026-12-08（PythonLab Phase 1/2 重设计本地改造待提交与合入部署）
> 归档条件：未结事项已关闭，或已转入有明确 owner 和关闭条件的后续台账。

## 当前状态

- 当前生产运行版本为 **2.3.3**（2026-12-03 16:45–16:46 由 `2.3.1` 跳过 `2.3.2` 直接切换，Alembic 已升至 `20261202_0001 (head)`，切流后六应用容器全 `healthy`、PG/Redis 原容器未动，回退版本 `2.3.1`；局域网只读接口、库行数、运行代码及 Playwright `1440×900` 6 路由验收全部通过，证据落盘 `post-switch-233.json`），详见[2.3.3 生产部署记录](../archive/testing/2026-12-03-release-233.md)。
- 流式会话核验、选课元数据和公共开关三项重复读取已随 `2.3.3` 上线生产；实测次数及整班并发待验见 PERF-01。

本页是项目未结事项的唯一台账。当前测试结果见[测试状态](../testing/TEST_STATUS.md)，
历史批次过程见[归档](../archive/README.md)。已闭环的条目不再保留在下方表格，
其依据随批次记录一并归档。

## 未结事项

| 编号 | 事项 | Owner | 关闭条件 |
|---|---|---|---|
| 全站功能复核（2026-11-18） | 测评快照、管理流权限复核、非预期写入、长任务恢复和交互正确性 | 各功能 owner | 按[专项计划](2026-11-18-site-remediation.md)逐项验收或登记延期依据；重合的既有事项仍用原编号 |
| IT-EXAM-01 | 会考复审复现暂存回执间隙丢答、最后一秒改答丢失、Office 回执后的暂存失败、Excel 错判和旧题库升级失配 | 会考维护 | 2026-11-22 本地修复中。按[复审修复范围](2026-11-18-site-remediation.md#会考与-typst-复审修复)确认答案、采分、母题状态和套卷开考结果 |
| INF-SYNC-01 | Typst GitHub 同步残余：无引用 PDF、空目录、软删除行与错位同步记录无回收，图片和编译环境变化不触发更新，定时同步未接入 | backend | **2026-11-27 已随 `2.3.0` 上线生产**：上线前已核实生产 `id=48`（`2.4-priority-queue`）对应同步源 `id=47` 已处于 `is_active=false`（`published=true, is_deleted=false`），不会被对账误删。待生产完成首次 `2.3.0` 同步对账并确认孤儿 PDF/空目录/超期软删残余回收清零后关闭 |
| SEC-03 | **后门事件遗留风险（用户已接受，留待审计追溯）**：入侵入口未定；SSH `passwordauthentication yes` 仍开启（爆破尝试多）；root/shuhao 密码与 Dify 历史凭据**不轮换**；未做全盘完整性校验；未做主机重装；应用数据保密性未验证 | ops + 安全责任人 | **2026-11-05 用户明确风险接受**：不轮换、保持密码认证、不重装。本项保留为记录，不因接受视为风险消除；若后续决定处置，另立行动项 |
| DOC-01 | 历史审计编号（C 系列等）仅为历史记录，不作为当前验收依据 | project-governance | **2026-11-05 用户确认退役**。**订正**：C 系列 14 个编号的定义**并非不可恢复**——59 个候选的编号/位置/机制/验证状态已提炼保存至[归档候选定义](../archive/reviews/2026-11-02-c-series-candidates.md)；多数已由 `fed2b8a` 等后续提交修复，引用前须按当前代码重新核实。退役不声称相关功能已验收 |
| PRIV-02 | 同意写入/撤回 API 与 `/privacy` 自助页已实现并记录审计；同意版本文本字段、AI 调用前强制校验和告知政策未完成 | backend + frontend | 工程侧"AI 调用前同意校验"属行为变更（未同意即阻断），需产品确认后再实施；版本文本随 PRIV-04 |
| PRIV-04 | 运营地区、责任人、渠道与保留期限未核 | ops + 运营责任人 | **2026-11-05 用户说明：运营方不存在隐私政策文本**。台账如实记录现状；如未来需要合规文本，由运营方另行提供，不在仓库虚构 |
| 管理员多端登录会话族 | 登录时复用会话族的条件需单独核对 | auth | **2026-12-03 已随 `2.3.3` 上线生产**：`reusable_multi_session_nonce` 改为仅复用仍有有效 refresh token 的会话族（调用 `family_is_active`）；原族 refresh 全撤销或全过期后重登会签发新 nonce，防止未到期旧 access 恢复资格。新增双场景隔离回归并通过 `ci-quality` `47066281958` 后端全量测试。 |
| AUTH-NAT-429-01 | 学校 NAT 共用出口下登录/刷新/语法检查互相 429：`auth.py` 原按 `login:{client_ip}` 每 2 秒 1 次、`refresh:{client_ip}` 每 5 秒 1 次、`pythonlab/syntax.py` 原按 `pythonlab-syntax:{client_ip}` 每 1 秒 1 次限流，学校出口（如 `223.108.53.36`）下多学生并发互相拦截 | auth + backend | **2026-12-03 已随 `2.3.3` 上线生产**：登录改为 `login:{client_ip}:{account_sha256[:16]}`（2 秒/同账号）、刷新改为 `refresh:{client_ip}:fam:{family}`（5 秒/同会话族，兜底令牌摘要），并在 `rate_limit.py` 新增 `check_window` 为登录、刷新及 `pythonlab/syntax/check` 统一提供 180 次/60 秒整 IP 滑动窗口保护；生产 `AUTH_USER_UNIQUE_PER_IP=False` 已核实。后端全量 CI 与真机开发栈并发实测通过；待学校真实 NAT 课堂观测无误杀 429 后关闭。 |
| GD-JOIN-429-01 | 小组讨论 `/join` 10 分钟 395 次 429（来自 3 个连接）：源码定位为三处叠加——`session_service.py` 冷却 429 文案与前端 `groupDiscussionJoinLock.ts` 正则失配导致倒计时横幅不显示，且 `GroupDiscussionPanel.tsx` 加入/创建按钮无在途防重入与冷却期禁用 | frontend + ai-agents | **2026-12-03 已随 `2.3.3` 上线生产**：后端冷却 429 附 `Retry-After` 并在 `/join` 路由补齐 `组号已锁定为 X 组`；前端 `parseJoinLockHint` 兼容新旧三种文案，加入/创建补在途防重入锁与冷却期按钮禁用（仅允许“返回原组”）。前后端回归与真机开发栈 Chrome 端到端实测通过；待课堂实测无异常 429 突发后关闭。 |
| IT 开关管理页状态 | 超级管理员刷新与保存重叠时，较早的完整列表响应可覆盖新状态；只读刷新部分失败时可能沿用失败项上次的状态 | frontend | **2026-12-03 已随 `2.3.3` 上线生产**：刷新与单项/批量保存双向互斥并增加请求序号防护，批量开启改用 `Promise.allSettled` 等待全部落定后再刷新；管理页刷新失败（含只读部分/全量失败及超管失败）不再沿用旧状态，失败项显示“未获取”并同步头部摘要计数。Vitest 12 项管理页用例、全量前端 1,424 项、`type-check`、ESLint 及 Chrome 合成延迟响应实测通过。 |
| PERF-01 | 开发态重复读取，索引另按实际执行计划评估 | frontend + backend + ops | 2026-12-03，三项已随 `2.3.3` 上线生产。相同合成数据下，SSE 首次复核至第十帧由 33 次 SELECT、22 次 Redis GET 降为各 11 次；选定学年学期的 XBK 元数据由 3 请求、21 次业务 SQL 降为各 1 次。退出后下一帧被拦截，8 种筛选组合结果与原实现相同。公共开关批量读取只查一次白名单。开发 StrictMode 下，访客首页、信息科技目录、普通管理员只读管理页的开关请求从 10、28、18 次分别降到 1 次。整班并发延迟未测。 |
| ARCH-01 | 大页面、重复业务、重型模块静默降级（ECharts 注册加固已完成，见 `frontend/src/lib/echarts.ts:19-42`） | 各模块 owner | 按实际触发的问题小范围处理；不按行数拆分，不做形式清单 |
| ACCEPT-02 | 窄屏响应式抽查与真实课堂并发未覆盖 | testing + 功能 owner | 窄屏按 UI 路线图断点（`UI_REDESIGN_ROADMAP.md:16`）逐页记录；并发场景与观测指标待真实课堂或压测环境（普通 admin、WebKit、前端产物来源已由 2.2.8 验收覆盖） |
| HOT-01 | 热点归类的 mock 只验证机制，真实课堂语义未验 | 教学使用方 + ai-agents | 填写教师提问标记，用获准真实记录抽查标签；不沿用旧课堂数量作当前事实 |
| DIFY-01 | `conversation_id` 阶段二涉及新表、迁移及隐私/归档联动，待取舍 | ai-agents + 数据 owner | 先确认是否实施；若实施再验会话隔离、迁移和上下文。阶段一为有界历史重放 |
| OPS-01（服务器清理） | 服务器临时脚本、样本与备份清理未见收尾证据（区别于 `PYTHONLAB.md` 的 OPS-01（debug 网络/DAP）） | release-ops | 核实待清理对象（脚本/样本/备份路径）与当前用途后，另按授权清理 |
| UI-02 | 入口与开关关系待定：首页无 ai-partner 游戏入口（AI 智能体入口存在）；feature flag 全关时 `/it-technology` 无应用入口 | frontend | **2026-11-05 默认：维持现状用名与入口**；开关关系与"AI 伙伴/AI 智能体"用名如需变更另行提出。前端失败态缺陷另见 UI-03 |
| UI-03 | 公开启动器把 flag 请求失败伪装为"管理员未开启"，错误/重试分支不可达；点名班级选择器把加载失败与教师 403 显示为空态 | frontend | 失败→错误态+重试；教师 403→"无权限"；保留 fail-closed |
| UI-04 | P3 【2.2.8 审查验收中发现，早于区间】`/admin/it-technology` 对 admin 开放（`IT_TECHNOLOGY_MANAGEMENT_ROLES = ADMIN_ROLES`），但 PythonLab 智能体配置弹窗打开时读 `GET /system/feature-flags`，该接口要求超级管理员（`feature_flags.py:58-61`），普通管理员得到 403、弹窗字段为空；保存同样需要超级管理员。2026-11-05 开发栈合成管理员实测 | frontend + 权限 | 老大决定：入口只对超级管理员显示，或放开该 flag 的读取；未决前维持现状 |
| XBK-01 | 名册页无勾选/批量调班动作；Excel 导入 upsert 可更新班级并经容量重验 | xbk + 产品 | **2026-11-05 默认：维持手工/导入路线**；**2026-12-08 `feat/personal-programs-refactor`（独立 worktree 已实现，待合入部署）**：后端新增 `POST /xbk/data/students/batch-transfer`（支持 `reject`/`unselect` 容量冲突策略与 `dry_run`），前端名册与选课总表支持多选勾选并联动 `XbkBatchOpsModal` 批量转班/选课/学期复制 |
| PYLAB-01 | 普通 Pyodide 运行路径无执行期限（手动停止/重置可用） | pythonlab + 产品 | **2026-11-05 默认：不设执行上限，保留现有手动停止**；验证停止控件后按此写关闭条件。如需期限另行提出；**2026-12-08 `feat/pythonlab-redesign`（分支已提交/未合入部署）**：Phase 1 已新增 `15s` 普通运行超时（`RUN_TIMEOUT_MS`）与 `2000 步 / 8s` trace 熔断及热重启能力，待合入并部署生产后按现状关闭 |
| PYLAB-02 | **多名学生无法同时调试**：调试容器固定发布宿主 `127.0.0.1:5678:5678`（`docker.py` debug 分支的 `-p`，`cd868f8` 引入，早于 2.2.2，生产 2.2.8 受影响），同机第二个调试容器 `docker run` 报 `port is already allocated`，学生看到"运行环境启动失败，请联系老师检查配置"。2026-11-05 provider 层真实 Docker 复现：u990001 成功、u990002 失败。**本地已修（`98f1c46`，已推送 origin/main）**：`-p 127.0.0.1::5678` + debugpy `--listen 127.0.0.1`（后者防修复后同 bridge 调试容器互连）；pytest 472/60 skipped；provider 层双用户同时启动、各自 DAP initialize 成功、仅回环监听 | pythonlab | 2026-11-05 开发栈两名合成学生同时调试 soak 各 6/6、三项 PythonLab smoke 通过。2026-11-06 随 2.2.9 部署（服务器合成栈双人调试 6/6 通过）；**在生产验证两名学生同时调试**后关闭；debug 容器网络隔离见下方 PYLAB-NET-01；**2026-12-08 `feat/pythonlab-redesign`（分支已提交/未合入部署）**：Phase 1 + Phase 2 已全面迁移至浏览器本地 Pyodide Web Worker 并移除 `pythonlab-worker`、`pythonlab-sandbox` 与 `/sessions`/`/ws`，合入部署后关闭 |
| PROGRAM-01 | 个人程序页实为 XBK 应用入口 | frontend + 产品 | **2026-11-05 默认：维持双入口现状**，保留作为未来独立程序统一入口；**2026-12-08 `feat/personal-programs-refactor`（独立 worktree 已实现，待合入部署）**：完成 `PERSONAL_PROGRAMS` 注册表、`EntrySearch` 实时状态联动、`/admin/personal-programs` 分级公开模式切换（`self_lookup`/`full_roster`）、及 XBK C1 工作台重构与自助查课视图 |
| DIANMING-01 | 随机点名无持久历史；教师调用名单接口固定 403（`DIANMING.md` 已记载教师—班级授权尚未建立） | it + 产品 | **2026-11-05 默认：记录=本次抽取结果，不持久化**；教师点名维持管理员专用并在台账注明。如需持久历史或教师授权另行提出 |
| WORKER-01 | ~~`user: "0:0"` 把 worker 提成 root~~ 已于 `09fb1db`（2026-11-03）移除，worker 改 appuser + `group_add`；`09fb1db` 已进入 2.2.6–2.2.8 构建源。**生产时间线**：2.2.2 部署期间 worker 为 root（`git show 2.2.2:docker-compose.yml` 第 314 行为 `user: "0:0"`），2.2.5/2.2.6/2.2.7 从未部署生产，2.2.8 切换后才以 appuser 运行。**2026-11-05 现场核验**：生产 `wangsh-pythonlab-worker` 实际 `User=1000:1000 GroupAdd=[0 984]`，与仓库定义一致 | ops + backend | **uid 提权部分已关闭**（2026-11-05）。残余 docker.sock 架构风险转入 SOCKET-01 |
| SOCKET-01 | backend 与 PythonLab worker 均挂载 `/var/run/docker.sock`（`docker-compose.yml:219/:328`，dev `:134/:252`）；socket 等于宿主 root 等价能力，是非 root 化后仍存在的架构风险 | ops + backend | 按[工程治理](../development/ENGINEERING_GOVERNANCE.md) 周期性审计表（每半年 Docker socket 复查）评估；若引入 socket 代理等缓解方案，先核实宿主兼容与授权；2026-11-19 本机只读核对：开发 Compose 的 6608、8000、5433、6379、8081 均发布到所有地址（IPv4/IPv6），不等于外网可达。需确认实际访问范围再调整，未改绑定或重启；**2026-12-08 `feat/pythonlab-redesign`（分支已提交/未合入部署）**：Phase 2 已从 Compose（prod/dev）、Dockerfile、部署与模拟脚本中彻底移除 `/var/run/docker.sock` 与 `pythonlab-worker`/`pythonlab-sandbox`，合入并部署生产确认无残留挂载后关闭 |
| OPS-06 | 隔离生产镜像模拟原用正式 Redis 容器名，曾导致后端 unhealthy | release-ops | 2026-11-19 本地修为私有模拟网络的 `redis` 服务地址，合成 canonical Compose 与脚本合同通过。2.2.11 镜像及无 socket 合成配置已通过预检，本机启动受审批阻塞。在获准的隔离环境完成模拟，确认空库迁移、Redis 健康与冒烟通过后关闭 |
| SSRF-FLOW-01 | **P1** 【2.2.8 审查】`/api/v2/pythonlab/flow/test_agent_connection` 只要求登录（`require_user`），请求体 `api_url` 不做出站校验、跟随重定向并回显上游响应体前 600 字；任何登录用户（含学生）可让服务器请求局域网/本机服务并读回。早于 2.2.2，生产 2.2.8 受影响 | backend + 安全 | **2026-11-05 老大选热修 + A+B；`d6375a3`，独立审查通过，已推送 origin/main**。开发栈 API 与浏览器验收通过。2026-11-05 生产只读核对：生效 flag 地址校验通过、不重定向。**2026-11-06 随 2.2.9 部署**，生产未登录调用返回 401 |
| PYLAB-NET-01 | P2 【2.2.8 审查】debug 容器在默认 bridge 且可出站，学生代码联网限制只靠工作区内可改写的 `sitecustomize`（PythonLab 文档 OPS-01） | pythonlab | 方案 C（`--network none`）已定，**2026-11-05 改为进 2.2.10**。**2026-11-06 已修（`a8fcb44`），随 2.2.10 部署生产**：debug 也 `--network none`、不发布宿主端口，DAP 端口门槛只对旧 TCP 会话保留；开发栈验收与独立审查通过（见[修复计划](2026-11-05-release-228-review-fixes.md)）。服务器合成栈正式镜像已验证（`NetworkMode=none`、无端口、容器内出站不可达）；生产出现真实调试会话后核对其容器 `NetworkMode=none`、无端口绑定，通过即关闭。仅记录：debug 仍 `--cap-add NET_BIND_SERVICE`，5678 大于 1024 用不到，下次改调试启动参数时一并去掉并做双浏览器回归；**2026-12-08 `feat/pythonlab-redesign`（分支已提交/未合入部署）**：Phase 2 已退役服务端 debug 容器与沙箱网络，改在浏览器本地 Pyodide Worker 执行，合入部署清理旧容器后关闭 |
| A-1 | P2 【2.2.8 审查】智能体"测试连接"校验拼接前的相对路径，2.2.5 起恒失败（`aeae945`） | ai-agents | **2026-11-05 `2d239cf`（已推送 origin/main），独立审查通过**；开发栈合成供应商桩下测试连接返回成功（API 与浏览器），**2026-11-06 已随 2.2.9 部署**，可关闭 |
| A-2 | P2 【2.2.8 审查】智能体出站客户端跟随重定向，绕过 SSRF 硬校验（含 Dify 流式与阻塞路径）；须与 A-1 同批 | ai-agents + 安全 | **2026-11-05 `2d239cf`（已推送 origin/main），六条路径不跟随重定向的断言通过（含 Dify 双候选地址），独立审查通过** |
| SSRF-ANA-01 | P3 【2.2.8 审查 A 组发现，早于区间】管理员分析功能（热点问题、学生思维链、任务分析）经 `llm_agent_base.call_llm` 出站，不调用 `assert_agent_outbound_endpoint`，只受保存时软校验约束；与对话、测试连接的硬校验口径不一致。入口均为 `require_admin`，httpx 默认不跟随重定向，非 200 只记日志不回显 | ai-agents + 安全 | 老大决定是否在 `call_llm` 出站前补同一硬校验（成本小，会让指向未列白名单内网地址的分析智能体开始失败）；AI_AGENTS 已订正口径 |
| FE-TEST-01 | 【2.2.8 审查】前端把智能体测试连接失败显示为"成功"（判定外层信封而非 `data.success`），早于区间 | frontend | **2026-11-05 `2d239cf`（已推送 origin/main），单测通过，独立审查通过**；开发栈真实浏览器验证通过（列表页与编辑弹窗），**2026-11-06 已随 2.2.9 部署**，可关闭 |
| C-R1 | P2 【2.2.8 审查】多课时对比图用全局最早时间做原点，跨天对比曲线挤到两端（`b9cbd53`） | frontend + ai-agents | 按老大选定口径修复，文档同步 |
| D3 | 【2.2.8 审查】发版前风险：`a129e14` 给仓库 compose 加 `name: wangsh`，服务器发布目录里的 `stop-dev.sh --all`/裸 `compose down` 可能作用于生产；任何从 main 发版的前置条件。**2026-11-05 老大拍板回退，`199c5e9`（已推送 origin/main）**。同日生产只读核对：发布目录无 `.env`、项目名由 `-p wangsh` 显式传入；2.2.8 compose 有 4 处 `:?` 必填守卫，发布目录里缺变量时 compose 先报错退出，D3 的实际增量风险小于原推断 | release-ops | 回退随 2.2.9 发布后关闭；旧目录残余风险见 OPS-07 |
| OPS-07 | 【2.2.8 审查】服务器旧目录 `/home/shuhao/wangsh` 目录名即 `wangsh`、有 `.env`、有 `stop-dev.sh`：在该目录误跑 `stop-dev.sh --all` 会以项目名 `wangsh`（生产项目）执行开发与生产两套 compose 的 `down --remove-orphans`，与 D3 无关、早于区间。2026-11-05 只读核对：该 `.env` 未设 `COMPOSE_PROJECT_NAME`；`--all` 的停止逻辑不做目标确认 | release-ops | **2026-11-16 已修，随 2.2.11 提交（`d16b782`）并发布六镜像/tag，生产待部署**：`stop-dev.sh` 在任何 compose down 前用 `docker compose config` 取 canonical 项目名，并检查同一项目是否有其他目录创建的容器；检测到或无法确定/查询失败即拒绝，需显式 `--include-prod`；`node --test scripts/stop-dev-compose.test.mjs` 10/10（本轮复跑）。真实 Docker 临时项目验证通过：跨目录拒绝、`--include-prod` 放行、真实 dev 容器 ID 不变。生产部署不改变该脚本在服务器旧目录的存在状态；服务器旧目录仍建议移除或改名该脚本 |
| SEC-TPL-01 | 【2.2.8 审查】生产密钥是否沿用 `.env.example` 历史模板值。**2026-11-05 只读核对（读生产 backend 容器实际环境，与 Git 历史全部模板值比对，未输出任何值）**：`SECRET_KEY`、`POSTGRES_PASSWORD`、`AGENT_API_KEY_ENCRYPTION_KEY` 未命中，加密密钥为合法 Fernet；**`SUPER_ADMIN_PASSWORD` 命中模板值，仓库为 PUBLIC**。**2026-11-27 生产只读核验（零明文输出）**：活跃超级管理员 `admin`（`id=1`）数据库密码哈希与容器环境变量 `SUPER_ADMIN_PASSWORD` 匹配（`db_hash_matches_env_template_pw=true`），确认生产超管实际登录密码仍为公开模板值；另核查代码当前无后台改密入口，且 `init_super_admin` 不覆盖已有账号哈希 | ops + 安全 | **2026-11-27 用户明确风险接受**：当前不改密、不轮换。本项保留为审计记录，不因接受视为风险消除；若后续决定改密或补受审计改密入口，另立行动项 |
| ENV-DEV-01 | 【2.2.8 审查】开发栈运行中的 worker 沙箱镜像为 `2.2.4`（两天前启动时的值），该 tag 在 Docker Hub 不存在，开发栈调试起不来。**订正**：`.env.dev` 文件此前已改为 `2.2.6`，只是开发栈未重建。2026-11-05 按老大授权改为 `2.2.8`（只改这一行） | 本机开发环境 | **2026-11-05 已完成**：重建后 worker/backend 沙箱镜像 2.2.8、生效连接 `postgres:5432` 与启动前核对一致，调试到断点由 PYLAB-02 开发栈验收覆盖；可移入已关闭。**2026-11-26 第 10 批复测**：当前开发 worker 指向 `2.2.8`，镜像没有 ARM64 版本，本机已补拉 AMD64 同版本镜像。首次失败后调试会话停在 `TERMINATING`，后续启动因归属状态待核对被拒绝，影响真实连续断点验收。**当天复验通过**：Chrome 和 WebKit 均完成真实三断点调试，旧测试归属记录在确认会话已过期、没有容器后归档。 |
| C-R2 | P3 【2.2.8 审查】对比页图例/Bloom 横轴/概览缺记录编号、Bloom 无桶汇总兜底；`AI_AGENTS.md:367` 表述过宽（`a129e14` 订正时写宽） | frontend | 三处补实现或订正文档 |
| B-1 | P3 【2.2.8 审查】终端附着被拒后启动状态卡在 starting 最多 10 秒才报通用文案（`ce78e0d`） | pythonlab | 致命关闭码立即失败并带原因，双浏览器验证；**2026-12-08 `feat/pythonlab-redesign`（分支已提交/未合入部署）**：Phase 1 + Phase 2 已下线服务端终端附着与 WS/DAP，改用浏览器本地 Pyodide Web Worker，合入部署后关闭 |
| A-3 | P3 【2.2.8 审查】缓存修复的回归测试未真正调用 `get_agent` | ai-agents | 补真实调用两次 `get_agent` 的测试 |
| A-4 | P3 【2.2.8 审查】`AGENT_API_KEY_ENCRYPTION_KEY` 只校验非空不校验 Fernet 格式 | backend | 启动校验实例化 Fernet；依赖 SEC-TPL-01 核对 |
| C-2 | P3 【2.2.8 审查】隐私面板缺撤回与保存失败测试 | frontend | 补两条用例 |
| D-1 | P3 仅记录 【2.2.8 审查】游戏上传在鉴权前放宽到 502MiB；带宽×30s 约束下不改 | gateway + backend | 仅记录，出现实际资源问题再处理 |
| D-R1 | 条件 P2 【2.2.8 审查】本地进程模式逐键回落读取根目录生产 `.env`，违反规则 7.0（全容器开发栈不受影响） | backend + 开发环境 | 本地进程模式不再读根 `.env` |
| D-R2 | P3 【2.2.8 审查】发布 workflow promote 不拒绝已存在的正式 tag；须先于任何发布 workflow 合入 | release-ops | **2026-11-05 `0fa64ca`（已推送 origin/main）**：构建前检查，已存在或无法确认即失败；执行式合同测试 + 6 种变异验证；针对性复核通过 |
| IT-LAB-01 | 信息技术三门课（ML/AI/Agents）交互实验台共 32 个情景分 4 期落地，同步修复 `ml/book.ts` 章节错位并把 AI/Agents 页对齐 C1 玉露清岚规范；详见[信息技术三门课交互实验台总方案](../archive/plans/2026-12-02-it-technology-interactive-labs.md) | it-technology | **2026-12-02 已关闭**：4 期全部完成（ML 12/12、AI 10/10、Agents 10/10），全量门禁与真机验收通过，随 `454e254a` 合入 main 并部署 2.3.1；[生产批次记录](../archive/testing/2026-12-02-release-231.md) |
| D-R3 | P3 【2.2.8 审查】`restore-db` 执行前不显示目标容器 | release-ops | 执行前打印目标容器与 `config_files` 标签 |
| CI-CADDY-01 | P3 【2.2.8 审查】Caddy `adapt --validate` 从未进 CI，发布门禁也不校验 | ci + gateway | 进 CI 且 `workflow_call` 下照常执行 |
| PYLAB-IDOR-01 | **P1** 【2026-11-16 审核新发现】`POST /api/v2/pythonlab/optimize/apply/{log_id}` 与 `GET /api/v2/pythonlab/optimize/rollback/{log_id}` 仅要求 `require_user`，服务层只按自增 `log_id` 查询，未校验 `OptimizeLog.user_id`；任何已登录账号可枚举 ID 读取他人 `original_content` 或把他人记录置为 applied。早于 2.2.2，生产 2.2.10 受影响 | pythonlab + 安全 | **2026-11-16 已修**：服务层按 `id + user_id` 查询，不匹配统一 404；补双用户 apply/rollback 回归；PythonLab 模块 419 passed / 3 skipped（排除已知自含收集用例）。真实开发栈 HTTP 验证通过（B 不能 apply/rollback A，A 不能访问 B）。已随 2.2.11 提交（`d16b782`）并发布六镜像/tag；生产部署后关闭 |
| PYLAB-WS-SYMLINK-01 | **P1** 【2026-11-16 深度审计】`backend/app/core/sandbox/docker.py:523-548` 的 `_prepare_workspace_files` 用 `Path.write_text` 写 `main.py`/`meta.json`/`.pythonlab_plain_run.sh`/`sitecustomize.py`，不检查已有符号链接；学生可在自己 rw workspace 放链接，worker 下次启动以 appuser 跟随写入其他 `u<id>` 工作区或 worker `/app`。可跨用户篡改/DoS；覆盖 worker `/app` 后由同一 worker 的课堂分析惰性导入执行，结合 docker.sock 达到宿主 root 等价（生产 compose 只读/挂载未核验） | pythonlab + 安全 | **2026-11-16 已修**：新增 `backend/app/core/sandbox/workspace_files.py`，临时文件放 workspace 父目录（学生容器不可见）并用 `os.replace` 替换目录项，拒绝 symlink workspace/非普通文件；补跨用户 main/meta/sitecustomize 链接与 workspace symlink 两个 pytest；PythonLab 430 passed / 3 skipped。已随 2.2.11 提交（`d16b782`）并发布六镜像/tag；部署后核对生产 worker 只读根文件系统与 docker.sock 暴露面；**2026-12-08 `feat/pythonlab-redesign` Phase 2（分支已提交/未合入部署）**：已整体下线对应后端模块，合入部署后自然退役关闭 |
| PYLAB-INPUT-LIMIT-01 | **P1** 【2026-11-16 深度审计】`backend/app/api/pythonlab/syntax.py:21-74` 公开 `syntax/check` 无鉴权、`code` 无长度上限，async handler 内同步 `ast.parse`；`cfg.py:156-164` 同样无上限且 `node_title` 近似 O(n²)。JSON 不受 RequestBudget 约束，Caddy 16MB；只读实测 1MB 约 756MB RSS、2MB 约 1.5GB，backend 限额 1024M。`docs/development/API.md:862` 标为需认证，与实现不符 | pythonlab + 安全 | **2026-11-16 已修**：syntax/cfg 256KB 上限（超限 413），CFG 2000 节点上限，AI messages 50 条/256KB、flow 256KB；AST/CFG 移入 `asyncio.to_thread` + 2 并发 semaphore；API.md 订正 syntax/check 为公开按 IP 限流；真实 dev HTTP 6/6（超限 413、正常 200），PythonLab 430 passed / 3 skipped，治理 errors=0。已随 2.2.11 提交（`d16b782`）并发布六镜像/tag；生产部署后关闭；**2026-12-08 `feat/pythonlab-redesign` Phase 2（分支已提交/未合入部署）**：已整体下线 `syntax`/`cfg` 等后端模块（保留 `ai/chat` / `optimize` 限制），合入部署后自然退役关闭 |
| PYLAB-WS-BUFFER-01 | **P1** 【2026-11-16 深度审计】`backend/app/api/pythonlab/ws/bridge.py:127-128、555-578、636-640` 的 DAP 缓冲 `self.buffer` 无条数/字节上限，首响应前所有非 request 帧也 append；限流只覆盖 `type=request`。已登录会话所有者可用 stdin/event 帧（单帧最高 4MB）堆积至 backend 1024M OOM。已有每会话 Redis 单写者锁和 `ws_buffer_append` 日志，但不阻止缓冲增长 | pythonlab | **2026-11-16 已修**：新增 `DapClientBufferMixin`，首响应前缓冲上限 8MB/2000 条，超限 1009 关闭；`bridge.py` 保持 763 行、治理 errors=0；3 个单测。真实 debug WS 会话未压测。已随 2.2.11 提交（`d16b782`）并发布六镜像/tag；生产部署后关闭；**2026-12-08 `feat/pythonlab-redesign` Phase 2（分支已提交/未合入部署）**：已整体下线对应后端 WS/DAP 模块，合入部署后自然退役关闭 |
| EXPORT-XLSX-FORMULA-01 | P2 【2026-11-16 深度审计】对话/测评/小组讨论导出把学生内容原样 `ws.append`（`ai_agents/export.py:167-202`、`assessment/export_service.py:116-120`、`group_discussion_admin.py:149`）；openpyxl 3.1.5 将以 `=` 开头的字符串写成公式。管理员打开导出文件可能触发 HYPERLINK/WEBSERVICE/DDE。XBK/KNN 已有 force_text_cells/csv_cell，三处未用 | backend + 安全 | **2026-11-16 已修**：`force_text_cells`/`force_text_workbook` 抽到 `app/utils/excel_safety.py`，XBK 改为 re-export；对话/热点/学生链、测评、小组讨论导出保存前统一调用；新增 `=HYPERLINK`/`=1+1` 真实 openpyxl 回归和静态调用合同。定向 1061 passed / 20 skipped。已随 2.2.11 提交（`d16b782`）并发布六镜像/tag；生产部署后关闭 |
| GD-SSE-REVOKE-01 | P2 【2026-11-16 深度审计】`backend/app/api/endpoints/agents/ai_agents/group_discussion.py:210-247` 的 SSE 只在建连时调 `ensure_session_view_access`，生成器只按 session_id 拉消息；学生退组/被移除后旧连接仍收消息，违反 `docs/development/API.md:638` 非成员 403 合同 | ai-agents | **2026-11-16 已修**：生成器每 5 秒用短会话重新执行 `ensure_session_view_access`，HTTPException 时发 `access_revoked` 并断流；补 fake pubsub/session 回归。定向 1061 passed / 20 skipped。已随 2.2.11 提交（`d16b782`）并发布六镜像/tag；生产部署后关闭 |
| GD-SSE-DB-01 | P2 【2026-11-16 深度审计】`group_discussion.py:215-247` 长流复用 `get_db` 请求级会话，StreamingResponse 期间不退出依赖栈，每个在线学生占一个池连接并长期 idle in transaction；课堂并发可能耗尽连接池。同类 `stream.py:70-88` 已在返回前 close | ai-agents + backend | **2026-11-16 已修**：返回 StreamingResponse 前 `await db.close()`；生成器每轮使用 `AsyncSessionLocal` 短会话，查询后立即归还；补静态合同与断流回归。定向 1061 passed / 20 skipped。已随 2.2.11 提交（`d16b782`）并发布六镜像/tag；生产部署后关闭 |
| GD-RENAME-01 | P2 【2026-11-16 深度审计】`group_discussion.py:172` 把 `set_group_name` 的 `None` 返回值赋给 `session`，随后访问 `session.id` 抛 AttributeError → 500；数据库已 commit 新组名，客户端却收到失败。`session_service.py:245-263` 签名 `-> None` | ai-agents | **2026-11-16 已修**：`set_group_name` commit 后 `refresh` 并返回 session，路由不再解引用 None；补创建者成功、非创建者 403 回归。定向 1061 passed / 20 skipped。已随 2.2.11 提交（`d16b782`）并发布六镜像/tag；生产部署后关闭 |
| USER-IMPORT-XLSX-01 | P2 【2026-11-16 深度审计】`backend/app/api/endpoints/management/users/import_service.py:92-100` 直接 `load_workbook`，未做 ZIP 条目/解压大小/压缩比预算；`read_only=True` 仍先解析 sharedStrings，高压缩比 10MiB XLSX 可展开数 GB，backend 1024M OOM。XBK 已有 `validate_xlsx_archive_budget`。仅 admin/super_admin 可触发 | backend + 安全 | **2026-11-16 已修**：`parse_xlsx_rows` 在 `load_workbook` 前调用 `validate_xlsx_archive_budget`，413 保留预算原因、其他归档错误映射 400；补超预算先于 openpyxl 的回归。定向 1061 passed / 20 skipped。已随 2.2.11 提交（`d16b782`）并发布六镜像/tag；生产部署后关闭 |
| ARTICLE-UPDATE-NULL-01 | P2 【2026-11-16 深度审计】`backend/app/services/articles/article.py:129-148` 更新用 `is not None` 过滤，显式 null 被当“未提供”；管理员清空分类/样式时前端发 null，数据库和响应仍保留旧值。`custom_css` 无编辑器，仅直接 API 受影响 | backend + frontend | **2026-11-16 已修**：`_article_update_values` 用 `model_fields_set` 区分未提交与显式 null；summary/custom_css/style_key/category_id 显式 null 清空，未提交字段保持；补单元回归与真实 dev HTTP 12/12（更新/回读）。定向 1061 passed / 20 skipped。已随 2.2.11 提交（`d16b782`）并发布六镜像/tag；生产部署后关闭 |
| GD-SSE-IDLE-REVOKE-01 | P2 【2026-11-17 复审】默认 Redis 空闲路径 `msg is None` 跳过成员复核，被移除成员的旧 SSE 不会断流 | ai-agents | **2026-11-17 已修**：`_check_group_discussion_access` 在 pubsub 等待前每 5 秒复核；每次取消息的 `_list_group_discussion_messages` 同会话再复核；补空闲/有消息两条回归。后端组合 1499 passed / 23 skipped。真实 dev SSE 空闲撤销验证通过。已随 2.2.11 提交（`d16b782`）并发布六镜像/tag；生产部署后关闭 |
| PYLAB-FLOW-LIMITS-01 | P2 【2026-11-17 复审】flow/parse 的 maxNodes/maxEdges/maxAstNodes/maxParseMs 由客户端控制，未接入 CPU 限流 | pythonlab | **2026-11-17 已修**：`_normalize_options` 服务端钳制到 2000/4000/50000/1500ms，非法整数返回 400；缓存键用规范化 options；`_build_flow` 走 `run_cpu`；补钳制/缓存/RecursionError 回归。后端组合 1499 passed / 23 skipped。真实 dev 3000 语句返回 2000 节点/truncated，超大 limits 在 1.5s 回退。已随 2.2.11 提交（`d16b782`）并发布六镜像/tag；生产部署后关闭；**2026-12-08 `feat/pythonlab-redesign` Phase 2（分支已提交/未合入部署）**：已整体下线 `flow/parse` 等对应后端模块，合入部署后自然退役关闭 |
| GD-SSE-CLIENT-REVOKE-01 | P3 【2026-11-17 复审】前端未消费 access_revoked，403 轮询不停止 | frontend | **2026-11-17 已修**：服务端改发 `event: access_revoked`；前端监听后提示并 `handleExit`；`listMessages` 标记 403，轮询停止；补 API/合同测试。前端 3 passed + type-check。已随 2.2.11 提交（`d16b782`）并发布六镜像/tag；生产部署后关闭 |
| PYLAB-SYNTAX-RECURSION-01 | P3 【2026-11-17 复审】公开 syntax/check 对长表达式链 RecursionError 返回 500 | pythonlab | **2026-11-17 已修**：`_check_syntax_sync` 捕获 RecursionError 返回结构化语法错误；补 13,000 项回归。后端组合 1499 passed / 23 skipped；真实 dev 验证通过。已随 2.2.11 提交（`d16b782`）并发布六镜像/tag；生产部署后关闭；**2026-12-08 `feat/pythonlab-redesign` Phase 2（分支已提交/未合入部署）**：已整体下线 `syntax/check` 后端模块，合入部署后自然退役关闭 |
| PYLAB-CFG-RECURSION-01 | P3 【2026-11-17 复审】约 500 层 elif 在 2000 节点上限前触发 RecursionError → 500 | pythonlab | **2026-11-17 已修**：`parse_cfg` 捕获 RecursionError 返回 413；补 600 层 elif 回归。后端组合 1499 passed / 23 skipped；真实 dev 验证通过。已随 2.2.11 提交（`d16b782`）并发布六镜像/tag；生产部署后关闭；**2026-12-08 `feat/pythonlab-redesign` Phase 2（分支已提交/未合入部署）**：已整体下线 `cfg` 后端模块，合入部署后自然退役关闭 |
| PYLAB-CPU-TEST-01 | P3 【2026-11-17 复审】2 并发 CPU 限制无行为测试 | pythonlab | **2026-11-17 已修**：新增 4 线程并发测试，断言峰值 2 且无第 3 个进入。后端组合 1499 passed / 23 skipped。已随 2.2.11 提交（`d16b782`）并发布六镜像/tag；生产部署后关闭；**2026-12-08 `feat/pythonlab-redesign` Phase 2（分支已提交/未合入部署）**：已整体下线 `cpu_limits` 等对应后端模块，合入部署后自然退役关闭 |
| GOV-BASELINE-04 | P3 【2026-11-17 复审】baseline 保留已删除的 `stream_group_discussion_messages.gen` 条目 | project-governance | **2026-11-17 已修**：删除失效条目；治理仍 errors=0 / warnings=42。已随 2.2.11 提交（`d16b782`）并发布六镜像/tag；生产部署后关闭 |
| EXPORT-FORMULA-TEST-01 | P3 【2026-11-17 复审】Excel 静态断言只证明“至少一处” force 调用 | backend + 安全 | **2026-11-17 已修**：断言 force 调用数等于 `wb.save` 数，覆盖三个导出工作簿。后端组合 1499 passed / 23 skipped。已随 2.2.11 提交（`d16b782`）并发布六镜像/tag；生产部署后关闭 |
| GD-CLIENT-404-01 | P2 【2026-11-17 复审】`GroupDiscussionPanel.tsx` 的兜底轮询只在 403 终止；`listMessages` 内部吞掉异常返回 `success:false`，调用方的 `.catch` 对任何 HTTP 错误都不可达。管理员删除讨论组（`core.py:126` 404）或学生本地残留旧 `gd_session_id` 时，前端每 3 秒发一次 404 且不回列表页 | frontend | **2026-11-17 已修**：`listMessages` 标记 404 为 `missing`；`loadMessages` 把 403/404 作为终态并统一 `handleExit`；轮询遇终态即停；临时失败按 3s→30s 退避。新增 API 与合同测试，前端 9 passed + type-check |
| PYLAB-WS-ORDER-01 | P2 【2026-11-17 复审】`docker.py` 先写 `ownership.claim`（`phase=creating`）再写工作区文件；`prepare_workspace_files` 最后才 `chmod 0o755`。学生（与 worker 同 UID 1000）把 `/workspace` 改成 0o500 或把 `main.py` 建成目录后，写入失败会留下 `creating` 归属记录，该学生后续启动一直被“运行环境归属状态待核对”拒绝 | pythonlab + 安全 | **2026-11-17 已修**：`prepare_workspace_files` 先恢复目录权限再写文件；新建与接管两条路径都改为先写工作区、后写归属记录。新增“只读工作区自愈”和“写入失败不留 creating 记录”两条回归，反向改动时均 FAILED。PythonLab 446 passed / 3 skipped；**2026-12-08 `feat/pythonlab-redesign` Phase 2（分支已提交/未合入部署）**：已整体下线对应后端沙箱模块，合入部署后自然退役关闭 |
| PYLAB-NODE-TITLE-01 | P2 【2026-11-17 复审】`node_title` / `_full_title` 对每个节点调 `ast.get_source_segment`（每次都重新切分整段源码），且复合语句的切片覆盖整段子树、无长度上限。实测 241KB 输入（60 层 if + 800 语句）：`/cfg/parse` 988ms / 14.6MB，`/flow/parse` 1002ms / 14.7MB；elif 链形状可到上百 MB。`_make_node` 在 `add_node` 截断后仍继续执行，CPU 不受 maxNodes 约束 | pythonlab | **2026-11-17 已修**：新增 `SourceText`（继承 `str`，一次建立行索引，换行口径与 `ast._splitlines_no_ff` 一致）与 `bounded_source_segment`；标题限 512、fullTitle 限 2048，截断加省略号。复测同一输入：`/cfg/parse` 12ms / 298KB，`/flow/parse` 14ms / 396KB。新增标题截断、CFG 响应有界、行索引与 `ast.get_source_segment` 逐节点一致三条回归；**2026-12-08 `feat/pythonlab-redesign` Phase 2（分支已提交/未合入部署）**：已整体下线 `cfg`/`flow/parse` 对应后端模块，合入部署后自然退役关闭 |
| PYLAB-OPT-VALIDATE-01 | P2 【2026-11-17 复审】flow/parse 的 options 校验四个缺口：①`_clamp_int` 接受 JSON `true`（`int(True)==1`，`maxParseMs: true` 变成 1ms 必然超时）；②不捕 `OverflowError`，JSON `1e400`/`Infinity` 经 `json.loads` 变 `inf` 后 500，且在限流计数之前；③`_normalize_options` 保留未知键，未知键进入 `options_hash` 使缓存键无限分裂（每个键缓存一份完整流程图，TTL 3600s）；④超时回退结果也写入缓存，一次瞬时超时会对所有用户固化一小时 | pythonlab | **2026-11-17 已修**：`_clamp_int` 拒绝 bool 并捕获 `OverflowError`；`_normalize_options` 只输出已知键；超时回退直接返回不写缓存。三条回归在旧逻辑下全部 FAILED。PythonLab 446 passed / 3 skipped；**2026-12-08 `feat/pythonlab-redesign` Phase 2（分支已提交/未合入部署）**：已整体下线 `flow/parse` 等对应后端模块，合入部署后自然退役关闭 |
| GD-SSE-DEPS-01 | P3 【2026-11-17 复审】`GroupDiscussionPanel.tsx` 的 SSE `useEffect` 依赖 `handleExit`/`loadMessages`，间接依赖 `[open, view, searchKeyword, filterDate, filterClass]`，筛选变化会触发 SSE 重连；`setTimeout(poll, 3000)` 的定时器卸载时未清理；面板关闭后 SSE/轮询继续运行 | frontend | **2026-11-17 已修**：回调经 ref 读取，依赖收敛为 `[open, isAuthenticated, view, sessionId, userId]`；`pollTimer` 由 `stopPolling` 在清理与 `access_revoked` 时清除；SSE 增加 `!open` 守卫。前端 9 passed + type-check |
| OPS-08 | P3 【2026-11-17 复审】`stop-dev.sh` 头部注释为 `3.1.0` 但横幅打印 `v3.0`；`--help` 示例仍写“含本机生产 Compose 栈”，未说明跨目录需 `--include-prod` | release-ops | **2026-11-17 已修**：版本号收敛为 `SCRIPT_VERSION` 单一来源，横幅与 `--help` 共用；示例改为“跨目录创建的同项目容器默认拒绝”。新增横幅与头部一致、帮助文案两条合同测试，`node --test scripts/stop-dev-compose.test.mjs` 10/10 |
| GOV-LEDGER-05 | P3 【2026-11-17 复审】台账 18 行（第 58、73–90 行附近）仍写“本地已修（未提交、未发布）……待提交发布”，而 2.2.11 已提交（`d16b782`）并发布六镜像/tag | project-governance | **2026-11-17 已修**：统一改为“已随 2.2.11 提交（`d16b782`）并发布六镜像/tag；生产部署后关闭” |
| GD-POLL-SIBLINGS-01 | 学生课堂和管理员详情失败后可能持续轮询 | frontend | 2026-11-19 本地修正终态停读、临时故障退避、重连补读和手动恢复；保留原小组讨论兼容，尚未发布 |

## 2026-11-02 逐项核验分类

分类：A 可工程闭环（无产品决策/真实数据）、B 需产品/用户决策、C 需真实数据/生产/外部、D 需设计实现。D 类已于 2026-11-03 修复并关闭；B/C 未实施。

> 注：本表是 2026-11-02 的历史快照（当时口径 B 类 12 行，含连带退役组），**不代表 2026-11-05 当前缺口**；当前状态以「未结事项」表为准。

| 编号 | 分类 | 当前证据与结论 |
|---|---|---|
| DOC-01 | B | 台账订正已做；其余原编号需逐项证据，不能以工作树删除关闭 |
| ACCEPT-01/03、OPS-02、COMMIT-01 | 退役 | 用户 2026-11-03 确认旧工作树验收/运行/提交材料无继续价值；记录退役，不声称功能已验收 |
| SSE-01 | D——已完成 | 学生端仅 `auth.isAdmin()` 时订阅；hook 增加 enabled，3 项测试通过 |
| RELEASE-01 | C | 2026-11-03 生产 2.2.2 已只读核准；2.2.5 因 CI 失败及 release-set/备份恢复证据未齐阻断，不以镜像存在代替准入 |
| PRIV-02 | B | 同意/撤回 API 与自助闭环需产品与合规确认 |
| PRIV-04 | B | 迁移、运营地区、责任人、渠道与保留期限需运营确认 |
| PERF-01 | C | 索引与性能候选需代表性负载实测 |
| UI-01 | B | 路线图页面族仍需用户逐页确认 |
| ARCH-01 | B | 大页面/重复业务/降级加固需模块级设计 |
| ACCEPT-02 | C | 仅完成 Chrome 登录页基础验收；WebKit/窄屏/admin/并发未覆盖 |
| HOT-01 | C | 需真实课堂记录抽查语义，mock 不足 |
| DIFY-01 | B | 阶段二新表/迁移/隐私联动待产品取舍 |
| OPS-01 | C | 服务器临时脚本、样本与备份需现场核实 |
| UI-02 | B | 首页无 AI 伙伴入口已由代码确认；feature flag 与登录页缓存需产品/复现 |
| XBK-01 | B | 批量调班流程未实现，需产品确认 |
| PYLAB-01 | B | 普通 Pyodide 死循环终止期限需产品确认 |
| PROGRAM-01 | B | 个人程序定位已确认为面向 1 -> N 独立应用入口，`feat/personal-programs-refactor` 落地可扩展注册表与门控闭环 |
| DIANMING-01 | B | 点名记录是否持久化需产品确认 |

A 类本轮无待改代码项；DIFY-02 已核验为非缺陷并关闭；D 类已于 2026-11-03 修复。B/C 类保留原编号、owner 与关闭条件，等待确认或真实数据。

## 已关闭（摘要）

以下事项已在对应批次修复或确认，详细依据见归档批次记录；不再单独占表。

- **PYLAB-03**（2026-11-06 关闭）：启动恢复路径 `_recovery_expected_config` 漏 `await`（`d972f5d` 引入，2.1.6–2.2.9 受影响），`900a8ab` 改回 `await` 并补走真实 Celery 任务的恢复测试（修复前失败），开发栈真实 Docker 恢复接管同一容器，随 2.2.10 部署生产，关闭条件全部满足。仅记录：真实 worker SIGKILL 加 broker 重投的端到端未重测；已因此进入 FAILED 的会话不会自动恢复。
- **LEDGER-01**（2026-11-04 关闭）：本地 `main` 落后与工作区 40 项未提交改动已清查——34 项内容与已发布 2.2.8 逐字节相同，stash→ff-only→pop 后仅提交 8 个文档为 `c795313` 并推送；`merge-base --is-ancestor 2d9dda0 HEAD` 为真。
- **LEDGER-02**（2026-11-04 关闭）：2.2.5 缺发布链路（无 workflow/staging tag/release-set，同提交 `ci-quality` 41592108696 为 failure），已在[发布记录](../operations/RELEASE_NOTES.md#历史发布留痕订正2026-11-04-核验)标注来源不可审计；不补推伪造发布。
- **LEDGER-03**（2026-11-04 关闭）：DockerHub 缺 2.2.2/2.2.3（六仓库 404）、2.2.1 镜像构建源早于 tag，已逐条标注；2.2.2 服务器本地镜像为唯一回滚副本，列入不可删红线。
- **SEC-01**（2026-11-04 关闭）：2026-05-18 植入的六项持久化（后门账号 `systemd`、sudoers、crontab、log.service、XMRig、sshdd.so rootkit）已全部清除并逐一复验，证据 `/root/security-remediation-20261104/`。遗留风险转入 SEC-03 跟踪。
- **SEC-02**（2026-11-04 关闭）：桌面 `.env`（旧版 Dify 配置副本）已归档为 `600 root:root` 并移除桌面副本；凭据轮换按 SEC-03 的用户风险接受处理。
- **OPS-04**（2026-11-04 关闭）：服务器冗余文件清理（`.npm` 248M、`2.2.7/incoming` 412M、`/tmp` 252 个目录、旧 vscode-server 1.5G、`/swapfile_extra` 16G、`btmp.1` 截断），磁盘 69G→51G；`/home/shuhao/dify`（670KB，属 Dify 项目）保留。
- **OPS-05**（2026-11-04 关闭）：三个无容器引用的旧数据库卷已删除（`wangsh_postgres_data` 111M、匿名卷 110M、`wangsh_redis_data` 45M）。**如实记录**：创建于 2026-02-15，最后写入 2026-10-28；已知的 2.2.0 生产部署为 2026-10-26 20:52（`release-226:49` 首次记录生产使用 bind 目录；bind 首次生效精确时点无单独记录）；**未做内容级独立备份**，仅记录文件数/字节数/时间边界/`PG_VERSION`/文件清单 sha256 到 `/root/security-remediation-20261104/deletion-20261104/deletion-metadata.json`；经用户确认删除。"迁移前快照"定性无法证实，不作结论。

- **RELEASE-01**（2026-11-04 关闭）：2.2.8 从 `2d9dda0` 完成发布与部署。六镜像按 digest 到齐、官方 registry 核验 `images=6`、本地 RepoDigest/amd64 一致；纯正式镜像隔离合成栈 Chrome/WebKit 各 4/4；停流配对备份（7 文件逐文件 SHA256）与隔离恢复（54 表/49 序列/2221 Redis 键/3 份业务归档全一致）通过；按服务切换后 `current -> 2.2.8/source`，PG/Redis ID/启动时间/挂载不变；专用合成 admin 部署后双浏览器各 4/4 并按精确 ID 停用软删除。证据见[批次记录](../archive/testing/2026-11-04-release-228.md)。**未覆盖**：长时间运行观察、真实课堂并发、回滚脚本实际触发；不据此宣称长期稳定。

- **DIFY-02**（2026-11-02 核验关闭）：`REACT_APP_DIFY_URL`/`config.difyUrl` 是首页外部 Dify 服务入口，默认 `http://wangsh.cn:6606`；它与前端 `WEB_PORT=6608` 不是同一含义，默认值保留，实际地址由部署配置决定。
- **ASYNC-01**（2026-11-03 修复）：混合列表改为 `union_all` 单 SQL 排序/分页，`total` 使用数据库 COUNT；SQLite 合成测试覆盖 skip 与全量总数。
- **ASYNC-02**（2026-11-03 修复）：`run_analysis_in_fresh_loop` 每任务结束/异常都 `engine.dispose()`，避免跨事件循环复用 asyncpg 连接；成功与异常回归通过。
- **PRIV-01 / PRIV-03**（2026-11-03 核心修复）：增加 `operation_id`、`data_scope` 与 REQUESTED/COMPLETED/FAILED 审计，删除与完成审计同事务，响应改为只承诺两类消息；24 项定向测试通过。**残余边界：导出仍内存组装，旧述游标/临时文件/64KiB 流式发送未实现，已在 GDPR owner 文档标明。**
- **AUTH-02**（2026-11-03 修复）：登录支持包含停用账号的凭据匹配；凭据正确但停用返回 403「账号已停用」，错误凭据仍 401；管理端重新认证仍只接受启用账号。
- **COMPARE-01**（2026-11-03 修复）：Bloom 缺失层级返回 `null`，时序使用 `bucket_start` 真实分钟并按最早桶对齐；3 项 helper 测试通过。
- **ACCEPT-01 / ACCEPT-03 / OPS-02 / COMMIT-01**（2026-11-03 用户确认退役）：旧 lucid 工作树的验收、运行与提交材料已退出，仓库无可核原始内容；记录退役理由，不再作为当前待办，也不据此宣称相关功能已验收。
- **SSE-01**（2026-11-03 修复）：`useAdminSSE` 增加 `enabled`；学生端仅管理员订阅 `/admin/stream`，管理员页面默认保持；3 项 hook 测试通过。
- **CI-01** `manualChunks` → `codeSplitting.groups` 断言已修，脚本 34/34 通过。
- **CLASS-01** 历史批次记录为课堂活动班级校验本地闭环（前端 19/19、后端 12/12）。2026-11-18 对照当前表单、启动与重开路径重开，当日本地完成修复与重验。Chrome、WebKit 均通过两班投放、长标题复制、无限时长和历史票数保留，活动行锁内草稿状态复查通过后端回归。
- **SCORE-01 / SCORE-02** AI 伙伴评分与提示去重已修。
- **2026-10-31 历史关闭集合**：COMPARE-01、ASSESS-01、ARTICLE-01、AUTH-02、UI-03、OPS-03、OPS-04、PYLAB-ENV-01、SCORE-02 曾被整体记录闭环；2026-11-02 曾核实 AUTH-02、COMPARE-01 不适用于当前实现并重新打开，二者已于 2026-11-03 修复关闭。其余仅保留当批记录，不据此宣称当前代码已验收。
- **ENV-01**：早期目录/密钥拆分是历史操作；本批按 canonical 服务数据源、物理路径和最终连接/密钥覆盖补启动守卫。缺生产配置仅做受限 dev-only，不宣称已验生产运行隔离。
- **SSRF-01**：保存路径已 await 异步软校验，日志不携带 URL/名称/异常原文；本批19项离线回归，不代表出站硬拒绝或完整 SSRF 闭环。
- **UPLOAD-01**：游戏请求体526385152字节覆盖502MiB multipart预算，普通16MB及30秒读取保留；本批38项静态合同通过，未验真代理上传。
- **C30/C59/C54组/C57/C14/C15/C35/C26/C36/C38/C40/C28/C41/C46（仅记录、未复核，不作为已关闭依据）**：本条保留在摘要仅为历史记录。原文仅记录“本批优先修复及必要回归已落盘；进程31项、根合同149项、端点19项与网关38项隔离通过；显式旧上传目录不迁移，真实进程/容器与数据库、生产未验”。全仓检索未见这些编号的定义、对应问题、修改文件与验证命令留存，任何人都不能据此认定对应当前代码已修复或已验收。升级条件：需重新给出编号定义、修改位置与验证命令并复核通过后，才可按已关闭处理。
- **ACCEPT-01 / ACCEPT-03 / DOC-01 / OPS-02 / COMMIT-01**：原文曾以 lucid 工作树删除认定失效；2026-11-02 订正为“历史材料退出，非事项自动取消”，已恢复跟踪边界。

## 变更日志

- 2026-11-22 登记 `IT-EXAM-01` 以及 `INF-SYNC-01` 复审缺陷，跟踪本地修复与验收。
- 2026-11-21 新增 `INF-SYNC-01`，登记 Typst 同步残余及对账回收方案。
- 2026-11-21 生产切到 2.2.13，回退保留 2.2.10；旧传输包与退役网关缓存已按身份清理。
- 2026-11-20 不停流准备完成摘要固定与旧版回退引用核对，2.2.13 正式镜像隔离验收待完成。
- 2026-11-20 登记仅限 2.2.13 的离线准入提案，保留在线核验失败记录和生产保护条件。
- 2026-11-20 生产候选及回退配置核对通过，登记官方 registry 连接超时和对外入口准入缺口。
- 2026-11-20 23:24 服务器正式摘要已到齐 6/6，预拉阻塞解除，未切换生产。
- 2026-11-20 登记 2.2.13 生产预拉缺三张及实际镜像层的 CDN 超时证据。
- 2026-11-20 发布 run `44753374959` 成功，六张正式镜像摘要复核通过，生产部署待执行。
- 2026-11-20 发布目标改为 2.2.13，旧版本补传暂停，服务器下载连通性留待新版部署前复核。
- 2026-11-20 重试后服务器仍只有一张 2.2.12 正式镜像，候选落盘和生产切换暂停。
- 2026-11-20 恢复生产 SSH 并通过数据目标检查，登记 2.2.12 镜像层下载超时与重试。
- 2026-11-20 登记 2.2.12 生产部署的 SSH 连通阻塞，保留停流前核对和恢复门禁。
- 2026-11-20 记录 2.2.12 正式镜像隔离验收通过，生产数据恢复与切换仍待核验。
- 2026-11-20 更新 2.2.12 发布结果，六张正式镜像摘要与平台已核验，隔离运行验收和生产切换仍待执行。
- 2026-11-20 更新 2.2.12 发布准备状态，两处本机验收修复和版本配置进入本地 `main` 工作区。
- 2026-11-19 `OPS-06` 补记正式镜像演练预检和审批阻塞，实际启动验收继续保留。
- 2026-11-18：登记全站复核计划，依据当前工作树重开 CLASS-01 并保留历史批次记录。

- 2026-11-17：2.2.11 六镜像与 tag 已发布：构建源 `15c818c`，ci-quality run 44002036552、dockerhub run 44002776220，release-set SHA256 `090ff2346c3735313a98fa4557a6c57c41d8928b2dee03cb4690e9c305f7b502`，tag `2.2.11` 对象 `bfce336`、peeled `15c818c`。生产仍为 2.2.10；SSH/6608 不可达，部署未执行。
- 2026-11-17：复审修复真实 dev 验证 14/14：SSE 空闲流被移除后收到 `event: access_revoked`；flow huge limits 返回 2000 节点/truncated，invalid limit 400；syntax/cfg/flow RecursionError 映射；测试用户/会话/成员 0 残留，health 200。未覆盖前端真实浏览器撤销 UI 与生产。
- 2026-11-17：复审 2026-11-16 未提交改动，确认 2 P2/6 P3 并全部本地修复：SSE 空闲复核、flow/parse 服务端钳制、前端 access_revoked/403、RecursionError 映射、CPU/Excel 测试、baseline 收口。后端组合 1499 passed / 23 skipped，前端 3 passed + type-check，治理 errors=0 / warnings=42。
- 2026-11-17：修完上轮复审遗留的 6 项细项（GD-CLIENT-404-01、PYLAB-WS-ORDER-01、PYLAB-NODE-TITLE-01、PYLAB-OPT-VALIDATE-01、GD-SSE-DEPS-01、OPS-08），并同步台账 18 行滞后状态（GOV-LEDGER-05）；同类轮询缺陷记为 GD-POLL-SIBLINGS-01 不动。节点标题按实测收敛：241KB 输入从 988ms/14.6MB 降到 12ms/298KB。
- 2026-11-16：修复 6 条 P2：Excel 导出统一文本化、用户导入 ZIP 预算、小组讨论 SSE 短会话/周期复核/改名返回 session、文章显式 null 清空。定向 1061 passed / 20 skipped，真实 dev HTTP 12/12，治理 errors=0 / warnings=42；未提交、未发布。
- 2026-11-16：深度审计确认 9 项未结问题（3 P1/6 P2）：PYLAB-WS-SYMLINK-01、PYLAB-INPUT-LIMIT-01、PYLAB-WS-BUFFER-01、EXPORT-XLSX-FORMULA-01、GD-SSE-REVOKE-01、GD-SSE-DB-01、GD-RENAME-01、USER-IMPORT-XLSX-01、ARTICLE-UPDATE-NULL-01；均已登记。3 条 P1 与 6 条 P2 均已同日本地修复（未提交、未发布）。
- 2026-11-16：真实开发栈验收：7 个 dev 容器（PG/Redis `data/dev/*`、backend 源码挂载并 reload）；越权与文章序列化 **31/31 HTTP 检查通过**；`stop-dev.sh --all` 跨目录拒绝、`--include-prod` 仅移除临时项目，真实 7 容器 ID 不变；测试日志/文章/分类 0 残留，4 个合成用户已清理。未覆盖生产、浏览器 UI、PythonLab 沙箱调试。
- 2026-11-16：按老大选择拆分 `articles.py`（766→563 行，重复文章序列化抽到 `presenters.py`）并收紧 `docker.py` 天花板至 658；两条 2026-11-15 到期的 file-size 例外移除。治理当前与 `--base-ref 154aae0` 均 **errors=0 / warnings=42**。
- 2026-11-16：审核新发现 PYLAB-IDOR-01（PythonLab 优化记录横向越权），本地修复并补双用户 apply/rollback 回归；OPS-07 为 `stop-dev.sh --all` 增加跨目录项目保护。均未提交、未发布；治理门禁因两条 2026-11-15 到期的 file-size 例外失败（`articles.py`、`docker.py`），与本次 diff 无关。
- 2026-11-06：按老大授权创建并原子推送两个附注 tag：`2.2.9 → 50f8c9f`、`2.2.10 → 154aae0`。GitHub API 核验远端标签对象、构建提交与附注内容一致；当前状态与发布记录已回填，历史“待授权”记录保留并补记。
- 2026-11-06：**2.2.10 部署生产**。14:13 停流配对快照、隔离恢复通过，按服务切换，PG/Redis 未重建，停流约 5 分 46 秒；部署后不登录检查通过。PYLAB-03 关闭；PYLAB-NET-01 余生产调试会话的网络核对。
- 2026-11-06：2.2.10 构建与部署前准备：构建源 `154aae0`（ci-quality run 42161748042 通过），发布 run 42162473928，release-set SHA256 `eeb55305dba1e95a6fb1f85c2473aa6abb602fed9acf0c5287008d5071c7d584`。服务器部署前准备完成：六镜像经 OCI 归档导入并逐 blob 校验；合成栈 Chrome/WebKit 各 4/4、两名合成学生同时调试各 6/6，调试容器 `NetworkMode=none`、无端口、容器内出站 `Network is unreachable`；冻结门禁五项为真；停流、切换待授权。部署工具由 2.2.9 平移并按 NET-01 手改，独立审查"可以执行"（9 条 P3 已改）。批次记录见 `docs/archive/testing/2026-11-06-release-2210.md`。
- 2026-11-06：老大授权提交、推送并触发发布构建：本文档先提交，版本号随后单独提交为 2.2.10 构建源（构建源提交号、发布 run 与 release-set 在部署记录中写明）。
- 2026-11-06：2.2.10 发版准备：版本号 2.2.9 → 2.2.10（与 `50f8c9f` 同一批 7 个文件、20 行，本地未提交）；版本一致性、workflow/env 合同、两份 compose 解析与镜像标签、`deploy.sh` 语法均通过。回填 PYLAB-03 推送后 ci-quality run 42155133967 通过：pytest 3819 passed / 123 skipped（python governance 两次 errors=0，frontend 879 例）。部署步骤写入计划；按代码核对切换与回滚影响（无迁移；回滚后 2.2.10 建的调试容器不能被 2.2.9 复用，等清理任务回收）。
- 2026-11-06：PYLAB-03 按老大授权提交为 `900a8ab`（代码与测试），随本文档提交一起推送 main；推送后 CI 结果在下次文档更新回填。未打 tag、未部署。
- 2026-11-06：老大决定 PYLAB-03 进 2.2.10 并在本会话修复：`_recovery_expected_config` 改回 `await`（`d972f5d` 拆分时丢失）；新增走真实 Celery 任务的恢复测试（plain/debug × 重试/重投递）与三种拒绝用例，修复前恢复用例均 FAILED，四种变异均被拦下；独立审查通过，三条 P3 测试意见已补；开发栈真实 Docker 恢复两种模式均接管同一容器与同一 generation，修复前写法在同一环境复现"工作区不兼容"。本地已修，未提交。
- 2026-11-06：按老大授权推送 main（`eed0e21..060bd13`，快进、未强推）；推送后 ci-quality run 42149242348 通过（python governance 两次 errors=0；干净 PostgreSQL 上 pytest 3812 passed / 123 skipped；frontend 120 文件 / 879 例；repo-config 通过），markdown-quality 通过。未打 tag、未部署。
- 2026-11-06：2026-11-06 07:48 老大用手机流量（不经操作机代理）打开 `https://wangsh.cn:6608` 正常；同一时段网关记录 47 个外部来源请求（200×45、401×1、429×1），确认外部入口经 2.2.9 网关可用。
- 2026-11-06：PYLAB-NET-01 提交为 `a8fcb44`，按老大授权快进合入本地 main（未推送、未打 tag、未部署）；提交前迁移守卫通过，治理检查当前与 `--base-ref 50f8c9f`（上次 CI 全绿）均 errors=0。
- 2026-11-06：PYLAB-NET-01（2.2.10）本地修复完成，开发栈验收与独立审查通过，未提交；审查中新登记 PYLAB-03（启动恢复路径漏 `await`，早于区间）。
- 2026-11-06：**2.2.9 部署生产**。07:26 停流配对快照、隔离恢复通过，按服务切换，PG/Redis 未重建，停流约 4.5 分钟；部署后不登录检查通过。SSRF-FLOW-01、A-1/A-2/FE-TEST-01、D-R2、D3、PYLAB-02 已随 2.2.9 上线，各条剩余的生产验证见对应行。
- 2026-11-05：版本切分改为热修切分：2.2.9 = 当前 main 内容；PYLAB-NET-01 进 2.2.10，2.2.9 部署后开发。
- 2026-11-05：2026-11-05 生产只读核对（老大授权；生产 backend 容器 2.2.8，相关 5 个文件与 2.2.8 源码 sha256 一致；只读事务、不输出密钥；只对解析为公网的地址发不带凭据、不跟随重定向的请求）：生效的 flow 地址来自 `python_lab_agent_config`（`ai_agent_config` 不存在），为公网模型服务商，新出站校验**通过**、**不重定向**；未删除的 9 个智能体**全部停用**（对话与测试连接都会拒绝停用智能体，当前不出站），其中 2 个通用智能体指向公网中转，校验通过、不重定向；7 个 Dify 指向受信内网白名单地址，校验通过，按规则不对内网发请求，重定向情况未核。结论：2.2.9 的出站硬校验与不跟随重定向不会让生产现有配置失效。
- 2026-11-05：`50bb866` 修复首次推送的 ci-quality 治理失败（A-2 引入的复杂度回归，行为不变、未调整基线）并推送。重跑 CI：**通过**（run 42039152655：python governance 两次 errors=0；干净 PostgreSQL 上 pytest 3809 passed / 123 skipped；repo-config、frontend-quality 通过）。
- 2026-11-05：2.2.8 审查修复 6 个提交已推送（`a129e14..759e49a` 快进）；未打 tag、未部署。推送后 markdown-quality 通过；ci-quality（run 42034193780）**失败**：python governance 报 `dify_test.py::run_dify_test` 复杂度 22 超过历史上限 21（`2d239cf` A-2 新增 3xx 分支引入，提交前漏跑治理检查），pytest 步骤因此未执行，repo-config 与 frontend-quality 通过。`50bb866` 修复并推送：`run_dify_test` 两处相同的成功响应抽为 `_dify_success_response`（22→18）；补跑 `--base-ref a129e14` 又发现 `run_agent_chat_blocking`、`stream_agent_chat` 同因 3xx 分支 18→19，3xx 判断分别并入非 200 处理（`_provider_failure`、既有 `_provider_error_frame`），恢复到 14 与 18；行为不变（阻塞路径另用 400+ 组合与拆分前逐例比对一致），未调整基线。重跑 CI：**通过**（run 42039152655：python governance 两次 errors=0；干净 PostgreSQL 上 pytest 3809 passed / 123 skipped；repo-config、frontend-quality 通过）。
- 2026-11-05：**2.2.8 审查已修条目按计划切分提交**（老大授权，只提交）：`d6375a3` SSRF-FLOW-01、`199c5e9` D3、`2d239cf` A-1/A-2/FE-TEST-01、`0fa64ca` D-R2、`98f1c46` PYLAB-02，加本文档提交；均未推送、未打 tag、未部署。联网核对 `origin/main` 为 `a129e14`。
- 2026-11-05：**2.2.8 审查修复开始执行**（老大按推荐拍板 8 项决策）。SSRF-FLOW-01 本地已修且独立审查通过；D3 已回退；D-R2 按审查意见改为执行式合同测试；A-1/A-2/FE-TEST-01 本地已修、审查进行中；SEC-TPL-01、D3 前提完成生产只读核对；全部未提交。详见[修复计划](2026-11-05-release-228-review-fixes.md)。
- 2026-11-05：**2.2.2→2.2.8 发布增量审查落账**。四组审查 + 独立复查 + 主 Agent 核证确认：区间内 P2 3 条（A-1、A-2、C-R1）、P3 8 条；范围外 P1 1 条（SSRF-FLOW-01）及 PYLAB-02、PYLAB-NET-01、D3 等。新增 21 条未结事项，详细方案入 active 计划 [2.2.2→2.2.8 审查问题修复计划](2026-11-05-release-228-review-fixes.md)（经一次独立审查与两次针对性复核）。PYLAB-02 本地已修（未提交）：宿主端口改由 Docker 分配 + debugpy 只听回环，pytest 472/60 skipped，provider 层双用户复验通过。
- 2026-11-05：**补齐两项未完成验证并随本批提交**。①独立只读审查重跑（配额恢复后）：11/11 通过、0 P1、5 P3（R-01/R-03/R-04 已修、R-02 随本批提交成立、R-05 已记录）；②真实 prod-smoke 两轮（2.2.8 正式镜像、`wangsh_sim` 隔离栈）：无桩首跑 11 PASS/2 WARN/1 FAIL、FAIL 时 `failures.md` 写入 1239B；补容器 loopback:11434 合成供应商桩后重跑 **12 PASS/2 WARN/0 FAIL、exit 0、`failures.md` 不生成**，D13 FAIL/非 FAIL 双分支均经真实运行确认。栈/卷/网络/工作区精确清理，开发栈 7 容器未变。新增 OPS-06（simulate 未传 REDIS_HOST 的既有缺口）。
- 2026-11-05：**执行审计决策批次（D1/D3/D6/D9/D12/D13/D14 + A-01/A-07）**。①D6 计分修正按 ASSESSMENT.md 合同合入：固定题逐题计分、仅自适应按知识点保留首轮（`scoring.py` + 测试 + 文档状态更新）；②D14 移除不可实例化的 k8s provider 注册、未知 provider 启动报错；③D13 prod-smoke 仅在 FAIL 时写 failures.md；④D1 stop-dev 帮助声明 `--all` 会停本机生产栈（行为未改）；⑤D3 仓库 compose 补 `name: wangsh`；⑥D9 `.env.dev` 补 `COOKIE_SECURE=false`/`AI_PARTNER_SCORING_AGENT_ID=`（消除对生产 .env 的静默回落）；⑦D12 四处 AI 榜单状态更新为"已发布、生产已配置评分智能体（只读核验）、真实模型行为未验收"；⑧A-01 修复烟测 404 判定文案并加防漂移合同测试；⑨A-07 env 模板占位路径清空。**过程中发现并修复一个 P1 回归**：清空 `.env.example` 必填键会使 CI 的 `docker compose config` 失败（`SECRET_KEY` 等有 `:?` 守卫），改为 `change_me` 占位——Compose 渲染通过、生产 `must_set` 启动即拒绝；同步更新原"模板密钥必须可直接使用"测试为新安全契约。**独立只读审查**（E1/E2 执行后委派）：11/11 项通过、0 个 P1、5 个 P3——R-01（防漂移测试收紧为 JSX 整段断言）、R-03（RELEASE_NOTES TTY 修复归属改为 `5e6c369`/2.2.7 合入、2.2.8 包含）、R-04（XBK "当前为 2.1.2" 加时点限定）已修；R-02（ASSESSMENT.md"已合入 main"随本批提交成立）随提交闭环；R-05（pytest 缓存与文档门禁的顺序冲突）在 TEST_STATUS 说明。D2（xbk 目标守卫）与 D16/D17/D18 维持记录不动。验证：后端 249 passed/20 skipped、治理 errors=0、根合同 91/91、compose 渲染 exit 0、烟测测试 4/4、文档门禁 115/730/0。
- 2026-11-05：**本地整理**。①订正 DOC-01：C 系列候选定义并非不可恢复，已从会话恢复检查点提炼为[归档候选定义](../archive/reviews/2026-11-02-c-series-candidates.md)；②清理 `/tmp` 下 1.9G 发布/候选临时目录（镜像 OCI tar、checkout、证据副本，均已在服务器或归档留证）；③删除 3 个已合入 main 的本地分支引用、`__pycache__`、`.DS_Store`、`backend/celerybeat-schedule`（运行中容器持有、可重建）；④`output/agent-reports/` 保留为本轮审核证据，不提交（git 忽略）。
- 2026-11-05：**D2 生产只读核验完成**（经局域网 192.168.5.3 实际连接，`wangsh.cn` 本机 DNS 仍被代理劫持）。确认：①生产 `docker-compose.production.json` 服务集含 postgres/redis 共 8 服务，其 pg/redis bind 指向 `2.2.0/source/data/{postgres,redis}`（与运行实例一致）；②生产 worker `User=1000:1000 GroupAdd=[0 984]`；③`/api/v1/health` 返回 2.2.8 healthy、DB/Redis healthy；④6607 端口在服务器本机 http/https 均无响应（000，与"SSH 端口"口径一致，Web 入口为 6608）。据此：P1-1 的生产风险由"条件性"变为"已确认服务集含 pg/redis"，`deploy.sh` 白名单为必要修复——**该修复目前只在仓库 main（未推送、未发布）**，生产 2.2.8 发布目录的脚本仍是旧版，下次生产发布前必须确认运行的是含白名单的版本，否则仍按 DEPLOY 禁令人工核对；WORKER-01 的 uid 部分关闭，残余 socket 风险登记为 SOCKET-01。用户明确：①不轮换服务器凭据、SSH 密码认证保持开启、不做主机重装（SEC-03 记为风险接受，不视为消除）；②批准 D2 生产只读核验包与 `deploy.sh` 发布服务白名单；③运营方不存在隐私政策文本（PRIV-04 按现状记录，不虚构）。同时按重审结论落账六项默认决策：PYLAB-01 不设执行上限、UI-02 维持现状、XBK-01 不新增批量调班、PROGRAM-01 维持双入口、DIANMING-01 记录不持久化、DOC-01 退役。新增 UI-03（前端失败态缺陷）。已关闭条目按维护规则移入摘要，WORKER-01 按真实生产时间线重写。

- 2026-11-04：**垃圾扫描与旧卷删除（OPS-05 关闭）**。清理 `/tmp` 一次性产物与孤立 vscode-server 版本约 515MB；经用户确认后删除三个无引用的旧数据库卷（`wangsh_postgres_data` 111M、匿名卷 110M、`wangsh_redis_data` 45M，共 266M），删前记录文件数/字节/时间边界/PG_VERSION/清单 sha256 到 `deletion-metadata.json` 并保留 3.4MB 的 SQLite 副本。`/tmp/weekly-school-archive-before.sqlite` 经只读核对确认是运维前副本（106 条记录），活库 `archive.sqlite`（139 条，容器使用中）未受影响，副本已删除。磁盘 69G→50G（本日累计 19G）。生产八容器 healthy、`/api/health` 2.2.8、十条红线 `ALL_PASS`。

- 2026-11-04：**处置服务器后门账号事件（SEC-01/SEC-02 关闭）**。确认 2026-05-18 植入后门（账号 `systemd` uid 1001 + sudoers NOPASSWD + root crontab `@reboot` + log.service + XMRig 挖矿程序 + sshdd.so LD_PRELOAD rootkit），2026-10-26 有一次来自 `77.239.124.120` 的成功密码登录。更早会话已隔离 rootkit 主体但遗漏账号与四项持久化（log.service 被加 immutable）。本次清除全部六项并逐一复验；桌面 `.env` 归档收紧。生产八容器 healthy、`/api/health` 2.2.8 未受影响。证据在 `/root/security-remediation-20261104/`。

- 2026-11-04：**完成 sudo 阶段清理**。删除 `/swapfile_extra`（16G，删前三重校验：未启用、fstab 无条目、无进程打开）与 `~/.vscode-server` 旧版，截断 `btmp.1`；磁盘 69G→51G（累计释放约 18.2G）。`/home/shuhao/dify` 经四种方法实测仅 670KB（审计所报 100MB 有误）且属 Dify 项目，决定保留。清理后十条红线复验 `ALL_PASS: true`，八容器 RestartCount 全 0、启动时间未变，生产 healthy/2.2.8。密码经 stdin 管道传入，未落盘、未入 argv、未进日志。

- 2026-11-04：**执行阶段一（对齐）与阶段二（服务器清理）**。本地 stash→ff-only→pop 后提交 `c795313` 并推送，LEDGER-01 关闭；LEDGER-02/03 的 2.2.5 链路缺失、2.2.2/2.2.3 未上 DockerHub、2.2.1 构建源偏差均已逐个核实并写入发布记录。服务器清理按白名单脚本执行，十条红线基线与清理后逐项复验一致（compose sha256、PG inode/mtime、回滚六镜像、悬空镜像、2.2.8 六镜像、容器集、配对备份 8 文件、PythonLab 工作区、活 swap）；`CURRENT_PRODUCTION.txt` 由 2.1.6 订正为 2.2.8 并保留 `.bak-20261104`。

- 2026-11-04：完成四方台账对齐盘点（本地/GitHub/DockerHub/服务器），两个独立只读审计交叉复核。发布链路五段一致；新增未结 LEDGER-01/02/03、SEC-01/02、OPS-04。现行计划转入四方对齐盘点（已于 2026-11-05 归档，约束内容沉淀到 DEPLOY/RELEASE_NOTES 与本台账），上一阶段计划 superseded。

- 2026-11-04：**2.2.8 部署生产并关闭 RELEASE-01**。六镜像按 digest 到齐 + 官方 registry 核验，纯正式镜像合成栈双浏览器各 4/4；停流配对备份与隔离恢复通过；按服务切换，PG/Redis 未重建；专用合成 admin 部署后各 4/4 并按精确 ID 清理；合成栈与临时通道收尾。未做长时间观察与回滚实测。

- 2026-11-04：TTY附着竞态本地实现完成，按Engine101及当前session ready门控恢复原Chrome/WebKit两场景，保留单路输出、世代与鉴权；后端191/JWT-WS78/前端295及类型构建治理通过。修复未提交发布，RELEASE-01仍等待正式源/registry/备份恢复及生产验收，不覆盖2.2.6。

- 2026-11-04：原始双浏览器调试失败保留；独立时序诊断与1.5秒附着对照支持TTY输出竞态，尚未修复，不修改原超时/断言刷绿。生产全部容器与current链接未变、API healthy；官方registry超时门禁保留，未停流或备份切换。

- 2026-11-04：完整合成smoke14项/13页UI通过，真实Chrome/WebKit普通debug均最终缺输出8，另多断点通过；独立WS诊断复现且terminal收到0帧，根因待核，不放宽超时。服务器registry门禁连接超时，RELEASE-01保留阻断，未停流/备份切换。

- 2026-11-04：用户确认接力续做2.2.6未完成验收部署；发布与远端标签复核、本机六镜像核准通过。外网SSH恢复，后续停用局域网；发现实际PG/Redis bind与备用production命名卷差异，RELEASE-01明确阻断直接启动，先保全真实目标并完成验收/备份恢复。

- 2026-11-03：修复PR全部六项CI成功并合入main，按用户授权准备2.2.6重建/发布/部署。保留2.2.5，is-docker仅更正实际2.2.1元数据；当前SSH连接失败，现场备份/恢复及切换未做，RELEASE-01仍开放。

- 2026-11-03：按用户授权提交推送本轮20文件修复与证据到现有PR；Chrome/WebKit及本地门禁通过不替代远端结果，RELEASE-01继续开放，已发2.2.5和生产不变。

- 2026-11-03：`9a9e54e` 后端远端3750通过；owner点击失败缺原报告，未定因。独立竞态/严格smoke/PDF缓解本地完成并经Chrome/WebKit验收，34包告警分类但未清零；临时资源清理完成，本轮差异未提交推送，RELEASE-01继续开放。

- 2026-11-03：RELEASE-01 PR首轮5项门禁通过，后端仅原子登录测试替身签名不匹配；补显式参数/True断言，36项隔离通过后按授权推送，仍待远端CI，不改生产逻辑或部署。

- 2026-11-03：按用户授权提交并推送门禁修复候选、发起PR；RELEASE-01仍等待修复候选的远端CI及发布准入证据，不据本地通过关闭。

- 2026-11-03：RELEASE-01 已知门禁本地修复完成：后端共享guard/身份投影、lock三个缺项与自含测试精确分离；相对基线/隔离回归/干净安装及八项前端命令通过，未放宽baseline。远端CI、修订候选及备份恢复仍未完成，安装audit报告保留待核，未提交推送/部署。

- 2026-11-03：RELEASE-01 发布前核对发现构建提交 CI 失败（治理回归 2 项、前端 lock 缺项），原 release-set 仍为 2.2.0；停止切换。局域网 22 直连与生产 2.2.2/healthy 已只读核准，订正头部旧“未推送/未连接生产”口径。

- 2026-11-03：新增 WORKER-01：PythonLab worker 的 Compose 运行身份与镜像、DEPLOY 约定不一致，需先核实 workspace 可写再改；同批完成 /health 脱敏、智能体端点核对脚本与 C 系列口径订正。
- 2026-11-03：订正 C30/C59/C54组/C57/C14/C15/C35/C26/C36/C38/C40/C28/C41/C46 条目为「仅记录、未复核」：全仓无这些编号的定义、修改位置与验证命令留存，原表述易被误读为已核验通过；补齐定义与验证后才可按已关闭处理。
- 2026-11-03：B 类按用户选择推进：历史项 ACCEPT-01/03、OPS-02、COMMIT-01 退役；PRIV-02 同意写入/撤回 API 与 `/privacy` 自助页实现（版本/调用前强制校验仍未完成）；UI/功能项暂不实施。
- 2026-11-03：D 类 6 项完成修复并关闭（ASYNC-01/02、PRIV-01/03、AUTH-02、COMPARE-01、SSE-01）；后端定向 24、前端相关 10、type-check 通过；PRIV 导出流式边界保留。
- 2026-11-02：阶段 C 完成 24 行台账核验与分类（D 6、B 12、C 5；DIFY-02 核验为非缺陷关闭）；A 类无待改代码项，B/C/D 等待确认或真实数据，未擅自实施。
- 2026-11-02：阶段 B 本机真实验收完成（健康/前端/数据库目标/浏览器/停止/二次启动/容器身份）；验收中发现并修复进程守卫 UTF-8 解码与无关进程误阻断问题，进程回归31→35。
- 2026-11-02：建立三阶段现行计划（代码复核 → 本机真实环境验收 → 台账核验与分批修复）；真实验收仅本机开发栈，不提交、不部署、不操作生产。
- 2026-11-02：完成本批15项代码/状态修复与隔离验收；恢复ASYNC/PRIV/AUTH/COMPARE等原编号，撤回工作树删除自动关闭推论；保留历史结果与真实环境未验边界。
- 2026-11-02：登记审查后高优先级修复范围、任务分支和隔离验收边界；现行计划集中于本页，保留原关闭摘要待证据订正。

## 历次状态快照

以下保留原记录中的日期、判断、授权和验证范围。

- 2026-12-02 `454e254a`（`2.3.1`）完成生产部署：六镜像为本地 `linux/amd64` 手工构建并推送 Docker Hub（`release-set.txt` SHA-256 `0ad547e0...fb0dc`），服务器经局域网 `docker save | load` 接收并逐层核验；配对备份（`paired-20261202-004919`）与隔离恢复通过后，以固定摘要离线 Compose 只替换六应用容器，PG/Redis 未动，停流约 1 分钟。局域网 `2.3.1 healthy`、匿名 401、三门课互动课 12/10/10 浏览器只读 0 报错、公开讲义 50/50 `pdf_ready`，回退版本为 `2.3.0`。本版随发布关闭 `IT-LAB-01`。[生产批次记录](../archive/testing/2026-12-02-release-231.md)
- 2026-11-27 `87b1438e`（`2.3.0`）六张正式镜像经 CI `45865859187` 与发布任务 `45865861273` 推送并核验（`release-set.txt` SHA-256 `e85397a5...`）。07:12:37–07:16:15（北京时间）完成生产受控离线切换：配对备份（`paired-20261127-071237`）、私有网络隔离恢复与 `20261026_0001 -> 20261121_0001` 迁移演练通过后替换六应用，PG/Redis 原容器未变。局域网 `2.3.0 healthy`、C1 玉露清岚界面、会考题库（1,439 题/52 套卷）与公开讲义 `pdf_ready` 均验证通过，回退版本为 `2.2.13`。随本次发布关闭 `UI-01`、`C-1`、`A-R1`。[生产批次记录](../archive/testing/2026-11-27-release-230.md)
- 2026-11-20 `59a7992` 的 Mac Docker 2.2.12 验收复现游戏上传失败。空上传卷未继承应用账号所有权，阻塞上传和下载闭环。镜像目录初始化已修正，新卷上传与下载闭环通过。
- 2026-11-20 Mac Docker 的连续烟测发现 PythonLab 旧会话残留 `TERMINATING`。现场日志确认 DAP 自动停止与显式停止重叠后，回收任务因请求编号改变而写回失败，后继启动又覆盖旧归属记录。已修复同一沙箱的停止结果写回与后继启动后的旧容器核验。Mac Docker 两种时序均通过，同账号三轮 DAP 与两种浏览器交互均零残留。三个本机镜像已更新。回收修复、上传权限修复和版本配置已随 `d851d84` 构建 2.2.12 六张正式镜像，Docker Hub 摘要和平台核验通过。六张正式镜像已通过业务与 Chrome/WebKit 隔离验收，专用资源零残留。SSH 已恢复，现网 2.2.10 与 PG/Redis 健康，已核对实际挂载和 AUTH。2.2.12 部署准备在首次拉取和有界重试后仍缺五张镜像。网关已核对，缺失镜像的 TLS 握手或下载超时。2.2.13 六张正式镜像已从 `52ec610` 重新发布并核对摘要；服务器换网并重试后正式镜像到齐 6/6，摘要与平台已核对。切换前生产为 2.2.10，新版候选和回退配置均已核对。在线门禁仍未通过，临时通道已关闭。2.2.13 不停流准备已锁定六张镜像并核对旧版回退配置，2.2.13 正式镜像的独立业务与双浏览器验收已通过。旧窗口工具绑定历史版本，试恢复清理失败时报告仍可能标为通过；停流前须适配本版启动和放流校验，并验证拒绝条件。上述缺口已在 2.2.13 窗口工具中适配。2026-11-21 完成配对备份、隔离恢复、六应用生产切换和旧缓存整理，局域网 2.2.13 健康，公网入口未验通。2.2.12 补传和服务器切换暂停。[2.2.12 发布记录](../operations/RELEASE_NOTES.md#2212-正式镜像发布)
- 2026-11-20 2.2.11 镜像已在服务器核验，R1 工作流及 CI 修复通过 GitHub 检查，合入 `main` 的 `7e56e9c`。`OPS-06` 待实际运行正式镜像验收，生产最后管理侧实测为 2.2.10 健康。[发布步骤](2026-11-18-site-remediation.md#2211-受控发布执行) · [R1 PR](https://github.com/shuhao0727/wangsh/pull/18)
- 2026-11-20 后端 CI 的讨论流 ASGI 修复已通过。全量测试跑完后仅选课预检的五个用例失败。旧名册夹具已补齐当前年级列，空课程未选和拒绝无效名册的断言通过。
- 2026-11-20 PythonLab 合并前复核发现普通终端可能先写 `TERMINATED`，批量停止也可能让同账号的两个 `TERMINATING` 会话彼此阻塞。整改 PR 内保留未确认回收的会话索引，并补验按沙箱实际归属停止的行为。
- 2026-11-19 PythonLab 追加隔离验证。真实 broker 停机返回可重试的 503，恢复后同会话确认回收。真实浏览器 DAP 因带 socket 的 API 预览被拦截仍待验。
- 2026-11-19 第四批本地整改和测量通过，进度见[全站功能整改计划](2026-11-18-site-remediation.md)。`C-1`、`GD-POLL-SIBLINGS-01`、`A-R1` 本地已修，未发布；`OPS-06` 模拟配置已修且通过渲染检查，未运行完整模拟。
- 2026-11-18 全站整改第一至第三批通过隔离验收，基线 `956e142` 含既有未提交改动。第三批 PythonLab 补验重启等待旧会话确认、批量清理保留索引和空闲 WebSocket 释放连接。真实 broker、Redis、远程 DAP 联调仍待专用栈安排；后续任务见[全站功能整改计划](2026-11-18-site-remediation.md)。
- 更新：2026-11-06；**2.2.10 已部署生产**（2026-11-06 14:19，构建源 `154aae0`，`current -> /home/shuhao/wangsh-releases/2.2.10/source`，[批次记录](../archive/testing/2026-11-06-release-2210.md)）：PYLAB-NET-01、PYLAB-03 随之上线，部署后不登录检查通过，操作机经域名入口 http 返回 2.2.10。2.2.9（构建源 `50f8c9f`，[批次记录](../archive/testing/2026-11-06-release-229.md)）保留为回滚目标，其部署后外部入口经老大手机流量访问确认可用。2.2.9、2.2.10 附注 tag 已创建并推送 `origin`，分别指向构建源 `50f8c9f`、`154aae0`，远端对象与附注核验一致。
- 2026-11-17：2.2.11 六镜像与 tag 已发布（构建源 `15c818c`，dockerhub run 44002776220，release-set SHA256 `090ff234...f7b502`，tag 对象 `bfce336`）。生产仍为 2.2.10；操作机到服务器 SSH 6607/22 握手被关闭、6608 空响应，停流/备份/切换未执行，待服务器通道恢复。
- 2026-11-17（本轮）：修完 2.2.11 复审遗留的 3 P2/3 P3 细项——小组讨论 404/403 终态与轮询退避、沙箱工作区权限与归属写入顺序、节点标题放大（实测 `/cfg/parse` 988ms/14.6MB → 12ms/298KB）、flow options 校验四缺口、SSE 依赖与定时器、`stop-dev.sh` 文案；另记录同类轮询缺陷。PythonLab 446 passed / 3 skipped，前端 9 passed + type-check，脚本合同 10/10。未提交。
- 2026-11-17：复审 2026-11-16 未提交改动，确认 2 P2/6 P3 并全部本地修复；后端组合 1499 passed / 23 skipped，前端 3 passed + type-check，治理 errors=0 / warnings=42。真实 dev 验证 14/14（SSE 空闲撤销、flow 钳制/truncated、syntax/cfg/flow RecursionError），测试数据 0 残留。已提交为 `15c818c`，随 2.2.11 发布六镜像/tag；生产待部署。
- 2026-11-16：本地修复 PYLAB-IDOR-01（PythonLab 优化记录横向越权）与 OPS-07（stop-dev.sh 跨目录项目保护），均未提交、未发布；治理门禁已恢复 **errors=0 / warnings=42**（`articles.py` 拆分至 563 行、`docker.py` 天花板降至 658，两条过期例外移除）。真实开发栈验收 **31/31 HTTP 检查通过**，`stop-dev.sh` 真实 Docker 跨目录拒绝与 `--include-prod` 放行通过，测试数据已清理。同日深度审计新增 9 项未结（3 P1/6 P2），详见未结表；3 条 P1 与 6 条 P2 均已本地修复。
- 现行计划：2026-11-04 四方对齐记录已完成处置，转入归档（见[计划索引](README.md)）；**2026-11-05 新增 active 专项计划**：[2.2.2→2.2.8 审查问题修复计划](2026-11-05-release-228-review-fixes.md)（2026-11-05 老大已按推荐拍板，执行中；已修条目已推送 origin/main，见计划当前状态）。未结事项仍以本台账为准。
- 安全：服务器后门事件六项持久化已清除；**用户 2026-11-05 明确接受遗留风险**（不轮换密码、SSH 密码认证保持开启、不做主机重装），SEC-03 记录该决定；应用数据保密性未验证。
- 边界：不绕过门禁、不覆盖已发 tag/镜像、不改业务数据或默认挂载、不清理回滚资源。
- 2.2.8 部署证据：[批次记录](../archive/testing/2026-11-04-release-228.md)；服务器 `/home/shuhao/wangsh-releases/2.2.8/{backups,evidence}`。未做长时间运行观察、真实课堂并发与回滚实测。
- PRIV 导出仍为内存组装；文档旧述的游标/临时文件/流式发送未实现，已在 GDPR owner 文档标明。

## 维护规则

- 新发现的问题登记到本表，沿用原编号；不新建平行台账。
- 条目闭环后移入「已关闭」并附一句依据，不长期占用未结表。
- 发现新问题先更新台账再动手，问题、影响、处置和是否阻塞一并写入。
