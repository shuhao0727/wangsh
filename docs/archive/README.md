# 归档文档

> 状态：active
> Owner：docs
> 最近复核：2026-12-08

本目录是 WangSh 历史文档的归档位置。归档内容用于追溯，不再指导当前开发、测试或
部署；当前入口见 [docs/README.md](../README.md)。

## 目录分组

归档正文按主题分子目录，新增时在下表登记：

| 目录 | 内容 |
|---|---|
| `reviews/` | 审计、复核和阶段总结 |
| `plans/` | 旧计划、旧台账及其决策依据 |
| `operations/` | 日期型部署清单和遗留记录 |
| `testing/` | 按日期保留的详细测试证据 |
| `releases/` | 早期发布说明与构建记录 |
| `scripts/` | 脚本退出与归档记录 |
| `features/` | 已退役功能的说明与 Prompt 归档 |

## 已归档正文

| 文件 | 内容 |
|---|---|
| [plans/2026-12-08-pythonlab-redesign.md](plans/2026-12-08-pythonlab-redesign.md) | PythonLab 纯浏览器 Pyodide 工作台与 Docker 沙箱退役实施计划（Phase 1/2 及教科版升级已并入 `main` 待发布，2026-12-08 归档） |
| [plans/2026-12-08-informatics-redesign.md](plans/2026-12-08-informatics-redesign.md) | 信息学竞赛板块极简 C1 阅读空间与同步控制台重构计划（Phase 1–4 已并入 `main` 待发布，2026-12-08 归档） |
| [plans/2026-11-18-site-remediation.md](plans/2026-11-18-site-remediation.md) | 全站功能整改计划与 2.2.11–2.2.13 发布编排（未结项已承接至当前台账，2026-12-08 归档） |
| [plans/2026-11-05-release-228-review-fixes.md](plans/2026-11-05-release-228-review-fixes.md) | 2.2.2→2.2.8 审查问题修复计划（阶段 1 已随 2.2.9/2.2.10 上线，未结项已承接至当前台账，2026-12-08 归档） |
| [testing/2026-12-03-release-233.md](testing/2026-12-03-release-233.md) | 2.3.3 直接升版生产切换（跳过 2.3.2）、CI 复核、配对备份、隔离迁移演练、Alembic `20261202_0001` 正式升级与切流健康核验 |
| [features/chain_agent.md](features/chain_agent.md) | 学生问题链分析 Agent 指令文档（随 AI 智能体板块 2026-12 瘦身重构退役归档） |
| [截至 2026-12-02 的测试批次记录](testing/2026-12-02-test-status-batches.md) | 原测试摘要全文，含三门课逐批验收、桌面 UI、发布与修复复验、历史门禁计数及未覆盖项 |
| [testing/2026-12-02-release-231.md](testing/2026-12-02-release-231.md) | 2.3.1 本地手工构建与生产切换、六镜像局域网传输、配对备份隔离恢复，以及 32 个交互课堂部署后验收 |
| [plans/2026-12-02-it-technology-interactive-labs.md](plans/2026-12-02-it-technology-interactive-labs.md) | 信息技术三门课 32 个交互情景实验台总方案（4 期全部完成，随 2.3.1 部署后归档） |
| [testing/2026-11-27-release-230.md](testing/2026-11-27-release-230.md) | 2.3.0 生产离线切换、Alembic 会考题库迁移、配对备份隔离恢复与增量验收 |
| [testing/2026-11-21-release-2213.md](testing/2026-11-21-release-2213.md) | 2.2.13 生产切换、配对备份恢复、服务验收和旧传输缓存整理 |
| [testing/2026-11-20-mac-2212-validation.md](testing/2026-11-20-mac-2212-validation.md) | 2.2.12 Mac Docker 六镜像、空卷权限修复、隔离功能验收和资源回收 |
| [testing/2026-11-02-maintenance-batches.md](testing/2026-11-02-maintenance-batches.md) | 2026-11-02 仓库整理各批次的检查结果与未采纳判断 |
| [testing/2026-11-04-release-226.md](testing/2026-11-04-release-226.md) | 2.2.6发布身份、接力候选验收、外网现场与部署准入阻断 |
| [testing/2026-11-06-release-2210.md](testing/2026-11-06-release-2210.md) | 2.2.10正式镜像OCI传输、部署工具平移与独立审查、合成栈双浏览器与双人调试（含调试容器断网核对）、配对备份与隔离恢复、生产切换与部署后检查 |
| [testing/2026-11-06-release-229.md](testing/2026-11-06-release-229.md) | 2.2.9正式镜像经OCI归档传输、合成栈双浏览器与双人调试、配对备份与隔离恢复、生产切换与部署后检查 |
| [testing/2026-11-04-release-228.md](testing/2026-11-04-release-228.md) | 2.2.8正式镜像验收、配对备份与隔离恢复、生产切换与部署后行为验收 |
| [operations/2026-11-04-backdoor-account-incident.md](operations/2026-11-04-backdoor-account-incident.md) | 服务器后门账号与挖矿程序事件的证据链、清除动作与复验结果 |
| [plans/2026-11-02-verification-and-backlog.md](plans/2026-11-02-verification-and-backlog.md) | 代码复核、真实环境验收与台账核验计划（2026-11-04 被四方对齐计划取代，2026-11-05 归档） |
| [plans/2026-11-04-local-changes-audit.md](plans/2026-11-04-local-changes-audit.md) | 本地 41 项未提交改动审核（stash→ff-only→pop 处置依据，2026-11-05 归档） |
| [reviews/2026-11-04-four-way-ledger-alignment.md](reviews/2026-11-04-four-way-ledger-alignment.md) | 本地/GitHub/DockerHub/服务器四方台账对齐盘点；约束内容已沉淀到 DEPLOY/RELEASE_NOTES/台账（2026-11-05 归档） |
| [reviews/2026-11-02-c-series-candidates.md](reviews/2026-11-02-c-series-candidates.md) | 2026-11-02 审查 59 个候选（C 系列）的编号、位置、机制与验证状态，供 DOC-01 追溯；不代表当前代码仍有该问题 |

当前未结事项统一见[项目整理台账](../plans/project-consolidation.md#未结事项)；
归档不表示已修复、已验收，也不延续历史操作授权。

## 归档规则

- 已完成的一次性计划、阶段分析和事故复盘可归档。
- 归档前必须把当前行为沉淀到 owner 文档。
- 没有唯一历史价值、没有引用且已有完整替代的临时记录可以直接删除。
- 只有真实引用或迁移窗口依赖旧路径时才保留短 redirect。

详细生命周期规则见
[DOCUMENTATION_RULES.md](../DOCUMENTATION_RULES.md)。

## 当前状态

2026-11-01 按用户要求清理了当时的全部归档正文，未保留备份。此前的整理包括 2026-10-31 重复旧稿退出、目录与历史分层，以及 2026-11-01 历史正文清理。追溯当时已提交的内容可查 Git 提交 `3d05b08` 及更早历史，未提交或未跟踪的旧正文已不可恢复。此后新增的归档列在上方“已归档正文”表中。

## 维护要求

- 新增归档时更新本页，不再新增第二份 archive summary。
- 仍有真实引用的高层旧路径才保留 redirect；owner 已完整承接且无引用的旧路径直接删除。
