# AI 智能体板块重整与瘦身实施计划

> 状态：active
> Owner：ai-agents
> 最近更新：2026-12-08

## 当前状态

- 更新日期：2026-12-08
- 当前分支：`feat/ai-agents-redesign`（独立工作树 `/Users/wsh/orca/workspaces/wangsh/智能体板块`，规划基线 `main` `8113065f`）
- 当前阶段：**Phase 1 与 Phase 2 核心改造已落地并准备合入 `main`（待合入后联调验证与压测）**
- 下一步：合入 `main` 并完成空库迁移演练（`20261208_0002` / `20261208_0003`）与跨模块全量门禁，随后视课堂需求推进 Phase 3 教学增值与真实 PG 16 + Redis 7 并发/双浏览器实测
- 阻塞项：无（真机并发栈与 Chrome/WebKit 实测待合入联调窗口执行）
- 关联台账项：[项目整理台账](project-consolidation.md) 中的 `SSRF-ANA-01`、`PERF-01`、`HOT-01`、`DIFY-01`、`ACCEPT-02`、`ARCH-01`、`GD-JOIN-429-01`、`PRIV-02`/`PRIV-04` 及已随 2.2.9–2.4.2 落地待收口项

---

## 一、重整目标与已确认决策

### 1.1 现状盘点与量化目标

- **现状基线**：
  - 智能体板块核心代码约 **45,934 行**（后端 `17,311` 行 + 前端 `28,623` 行），占全站后端圈复杂度基线豁免的 **32 / 69（46.4%）**。
  - 前端存在 `GroupDiscussionWorkspace.tsx`（2,010 行）、`TaskAnalysisNewPage.tsx`（1,898 行）、`GroupDiscussionPanel.tsx`（1,209 行）、`AssessmentPanel.tsx`（1,138 行）等巨型组件。
  - 当前存在 50 人课堂并发连接池风险（SSE 逐帧查库与每客户端独占 Redis 连接）、安全与权限漏口（`/active` 泄密、CGNAT SSRF 绕过、任意 Celery `revoke`、角色边界冲突）以及投入重但使用率与准确率均偏低的深度分析包袱。
- **量化目标**：
  - 安全与 50 人并发底盘零 P0 隐患：堵死 `/ai-agents/active` 配置泄露、`100.64.0.0/10` CGNAT SSRF、任意 Celery `revoke`、SSE 逐帧查库与每客户端独占 Redis 连接。
  - 深度分析与历史冗余瘦身约 **35%–45%**，后端圈复杂度基线豁免净下降；前端单文件收敛至可维护尺度并遵循全站 C1 玉露清岚浅色主题（[COLORS.md](../../frontend/src/styles/COLORS.md)、[UI 规范](../ui/EMBEDDED_UI_STYLE_GUIDE.md)）。
  - 保障全站 AI 复用底座（PythonLab AI 助教、会考隐藏阅卷、自主测评出题与画像、课堂互动分析、AI 伙伴评分）零回归。

### 1.2 已拍板的关键决策

1. **深度分析大幅瘦身（使用频率不高）**：
   - 保留「使用记录精准检索与安全导出」以及修准后的轻量「热点问题时间轴（`hot_v2`）」。
   - 退役低使用率且契约断裂/结果失真的学生问题链（`chain_v2`、`chain_agent.py`、`ChainAnalysisResultPage.tsx`、`ChainBeamChart.tsx`）、多课时对比页（`TaskAnalysisComparePage.tsx`）、Legacy 任务单写入与 `analysis_compatibility.py` 双写、重复 `GET /trends`，以及零前端调用且未接 LLM 的 Celery `analysis_async.py` / `tasks/agent_analysis.py`（于 Phase 1 一步整包退役）。
   - 历史数据库表（`task_analyses`、`student_chain_analyses`）本轮不执行不可逆 `DROP`，保留历史数据备查。
2. **小组讨论权限统一收归 `admin` / `super_admin`**：
   - 前后端一致对 `teacher` 隐藏并拦截 `/admin/group-discussion` 与小组讨论管理/参与入口，同步更新 [ROLES.md](../../frontend/src/styles/ROLES.md)、`roleAccess.ts`、`App.tsx`、`Admin/Dashboard` 与学生端 `GroupDiscussionPanel.tsx`。
   - 移除学生端误调管理员接口的「成员」按钮（消除必现 403 缺陷）。
3. **三阶段推进策略**：
   - **Phase 1**：先做零数据库迁移止血（安全 + 50 人并发 + P0 故障 + 一步整包退役 `analysis_async` / 去 `POST /usage` 全库 `SCAN`）。
   - **Phase 2**：再做架构减负与底座统一（后端流式原子落库、智能体可见性字段、深度分析瘦身、巨型组件与前端服务层收口）。
   - **Phase 3**：按需推进高中信息科技课堂教学增值（重试/重新生成、代码高亮与一键跳 PythonLab、错题带题问助教、1024px 机房窄屏适配）。
4. **出站安全收口（关闭 `SSRF-ANA-01`）**：
   - `backend/app/services/agents/endpoint_security.py` 改用 `not ip.is_global` 判定，封堵 `100.64.0.0/10` 阿里云内网/CGNAT 绕过；`198.18.0.0/15` 与 `2001:2::/48` 仅在开发或显式开关下放行。
   - 分析类 LLM 出站统一收敛至带硬校验与 `follow_redirects=False` 的 `providers/`，内网受信目标统一维护在 `AGENT_TRUSTED_INTERNAL_ENDPOINTS`。
5. **保持精简依赖与规范约束**：
   - 不新增不必要的第三方依赖，保留全站懒加载边界（`markdown-vendor`、ECharts 等），遵循 C1 控件尺寸（`--ws-control-height: 32px`）。

---

## 二、源码核查排雷清单

开工前已逐项核对全仓依赖、测试合同与部署约束，各阶段改造须严格遵守以下 8 条边界：

1. **Markdown 合约硬编码 `chain_agent.md` 与文档统计**：
   - [check-markdown-contracts.mjs](../../scripts/check-markdown-contracts.mjs) 硬编码校验 [hot_agent.md](../features/assessment/hot_agent.md) 与 [chain_agent.md](../archive/features/chain_agent.md)（已随 Step 2.3 归档），且 `docs/testing/TEST_STATUS.md` 锁死 `files / links / 0 missing` 计数。
   - **对策**：Phase 2 退役 `chain_agent` 时，必须同步更新该检查脚本、对应脚本测试、[ASSESSMENT.md](../features/ASSESSMENT.md)、归档索引及 `TEST_STATUS.md`。
2. **后端路由/SSE 隔离测试与生产冒烟强绑定**：
   - `backend/tests/ai_agents/test_stream_session_asgi_isolated.py`、`test_sse_setup_error_status_asgi_isolated.py`、`test_async_analysis.py` 显式断言即将退役的分析与异步路由；`scripts/prod-smoke/run.py`（`group-discussion-flow`）与 `frontend/scripts/prod-smoke-ui.mjs`（`admin-group-discussion`）依赖管理员小组讨论路径。
   - **对策**：各期改动同步维护对应测试用例，确保隔离门禁与生产冒烟链不断裂。
3. **跨模块外键与隐藏智能体兼容边界**：
   - `znt_agents` 被 `classroom.activity`、`assessment.config/profile/config_agent`、`it_exam` 隐藏阅卷、`ai_partner`、`pythonlab` 复用；既有后台专用智能体依赖 `is_active=false` 躲避学生端展示。
   - **对策**：Phase 1 允许管理员对停用态智能体执行「测试连接」时，严格维持学生端只返回启用项；Phase 2 新增 `visibility` 字段迁移时，对既有 `is_active=false` 记录默认保持对学生不可见，绝不意外暴露后台阅卷/测试智能体。
4. **`v_conversations_with_deleted` 启动期位置列合同与历史表保全**：
   - `backend/app/core/startup.py` 启动时强校验视图列顺序。
   - **对策**：Phase 2 改造对话落库与聚合查询走 Alembic 迁移、提供完整 downgrade 回退并同步启动校验；历史 `task_analyses` / `student_chain_analyses` 表在退役路由期保留表结构不直接 `DROP`。
5. **`session_checked_stream` 节流与 `PERF-01` 退登断言**：
   - `backend/app/core/stream_session.py` 当前每吐一帧查一次 PG+Redis。
   - **对策**：改为按固定时间窗口（建议 5 秒）节流复核后，同步核对 `test_stream_session_asgi_isolated.py` 对退登终止帧数的断言，保证“退登后 5 秒内强制断流”与“低库压”兼得。
6. **小组讨论 SSE 接入 `core/pubsub.py` 的频道隔离与降级**：
   - `backend/app/core/pubsub.py` 自动追加 `sse:` 前缀实现单连接多路复用。
   - **对策**：改造 `group_discussion.py` 与 `group_discussion_public_config.py` 时须同步改造发布端（`session_service.py`、`group_discussion_public_config.py`）与订阅端，并保留 `GROUP_DISCUSSION_REDIS_ENABLED=false` 时的降级轮询与 5s 成员撤销复核。
7. **部署拓扑与多 Worker 边界**：
   - [docker-compose.yml](../../docker-compose.yml) 中 `typst-worker` 未挂载 `dify_network` 且无 `host.docker.internal`，且同 worker 内 `tasks/agent_analysis.py` 的 `asyncio.run` 与 `_async_runner.py` 存在事件循环冲突——退役 `tasks/agent_analysis.py` 可直接消除该隐患。
   - `_AGENT_CACHE` 与熔断器为进程内状态，Phase 2 须补提交后失效与 Redis 跨 worker 同步，避免 `UVICORN_WORKERS > 1` 失步。
8. **治理复杂度、UI 审计零回归与双工作树隔离**：
   - 后端改动须通过 `check_migration_guard.py` 与 `check_python_governance.py check --base-ref 8113065f`；前端拆分组件须保证 `ui:audit:ci`、`token:check:ci` 零新增命中。
   - 智能体开发固定在独立工作树 `/Users/wsh/orca/workspaces/wangsh/智能体板块`（`feat/ai-agents-redesign`），严禁覆盖主仓库 `/Users/wsh/wangsh` 的未提交工作区（详见 [CLAUDE.md](../../CLAUDE.md)）。

---

## 三、分期实施路线

### Phase 1：安全、50 人课堂并发与 P0 故障止血（0 数据库迁移，优先实施）

- **Step 1.1 · 安全与 RBAC 边界收口**
  - `backend/app/api/endpoints/agents/ai_agents/crud.py`：`GET /ai-agents/active` 改为最小学生 DTO（仅返回 `id/name/agent_name/agent_type/description/model_name/is_active`，不再返回 `system_prompt`、`api_endpoint`、`api_key_last4`、`has_api_key`）。
  - `backend/app/services/agents/endpoint_security.py`：`_is_disallowed_ip` 改用 `not ip.is_global`（保留 `ip.is_multicast`）封堵 `100.64.0.0/10` 等非公网段；`198.18.0.0/15` 与 `2001:2::/48` 收紧为仅 `DEBUG=True`（已核对 `.env.dev.example` 默认 `DEBUG=True` 兼容本机 Clash/Surge fake-ip）或显式 `AGENT_ALLOW_BENCHMARK_RANGES=True` 放行；`model_discovery.py` 补齐 `allow_trusted_internal=True` 与 `crud.py` 400 捕获；删除未使用的 `CodeGeneratorClient.generate_code()` 并在 `startup.py` 关闭该客户端。
  - `backend/app/services/agents/llm_agent_base.py`：补 `assert_agent_outbound_endpoint` 与显式 `follow_redirects=False`（关闭 `SSRF-ANA-01`）。
  - 一步整包退役 `backend/app/api/endpoints/agents/ai_agents/analysis_async.py` 与 `backend/app/tasks/agent_analysis.py`（同步从 `ai_agents.py`、`celery_app.py`、`docs/features/AI_AGENTS.md` 与对应旧单测移除）：零 DB 迁移且前端零调用，直接消除任意 Celery `revoke` 风险与 `typst-worker` 事件循环冲突，避免两阶段返工。
  - 小组讨论角色统一收归 `admin` / `super_admin`：更新 [ROLES.md](../../frontend/src/styles/ROLES.md)、`frontend/src/components/Auth/roleAccess.ts`、`frontend/src/App.tsx`（`/admin/group-discussion` 加 `guarded(ADMIN_ROLES, ...)`）、`frontend/src/pages/Admin/Dashboard/index.tsx`；学生端 `GroupDiscussionPanel.tsx` 移除面向学生的「成员」按钮（消除必现 403）并将 `localStorage` 键加上 `userId` 作用域防止机房换号串组。

- **Step 1.2 · 50 人课堂并发与连接池排雷**
  - `backend/app/core/stream_session.py`：为 `session_checked_stream` 增加基于 `time.monotonic()` 的节流窗口（默认 5 秒），避免每个 LLM token 帧都开新 PG 连接 + Redis GET，同时保留订阅前强校验与空闲定期复核，并将 `allowed_roles` 传入 `/ai-agents/stream`、`/group-discussion/stream`、`/public-config/stream`。
  - `backend/app/api/endpoints/agents/ai_agents/group_discussion.py`、`group_discussion_public_config.py`、`backend/app/services/agents/group_discussion/session_service.py`：将小组讨论与公共配置 SSE 全部迁移到 `backend/app/core/pubsub.py` 共享连接多路复用，彻底消除 75 人打爆 150 Redis 连接池的风险；坚持「Pub/Sub 通知驱动 + `after_id` 增量补拉（`maxsize=50` 满队列不依赖推送丢消息 / 触发重同步）」，对齐 `GROUP_DISCUSSION_REDIS_ENABLED` 与 `SSE_REDIS_PUBSUB_ENABLED` 开关语义；同步修复 `message_count` 原子 SQL 自增与移除成员后清理 Redis `join_lock`。
  - `backend/app/api/endpoints/agents/ai_agents/usage.py`：去掉 `POST /ai-agents/usage` 热路径全库 Redis `SCAN`（`cache.clear_pattern("agent_usage_stats:*")` 改用版本号键或 15–30s 短 TTL，消除 50 人课堂抖动）。
  - `backend/app/api/endpoints/agents/ai_agents/analysis_streams.py` 与 `backend/app/services/agents/group_discussion/analysis_service.py`：先读库并立即提交/关闭读会话后再 `await` 外部 LLM，落库时再开短事务，消除长达数分钟的 `idle in transaction`；分析 SSE 在 LLM 等待期间定时发送 `:keepalive` 心跳帧。
  - `backend/app/services/agents/chat_stream_helpers.py` & `providers/circuit_breaker.py`：熔断器仅统计上游传输故障/超时/5xx/429，不再因 `finish_reason=length`、`content_filter`、400/401 误熔断全班；恢复期改为半开单探针避免惊群。
  - `backend/app/services/agents/dify_concurrency.py` & `chat_stream_dify_helpers.py`：租约 Lua 脚本改用 Redis `TIME` 避免容器时钟漂移；将 `lost_task` 提到循环外避免每 TCP 分片建拆 2 个 Task；非流式 Dify 补接入租约或显式限流；同步评估把 `/ai-agents/stream` 基础单生频率限流（`app/utils/rate_limit.py`）提前至 Phase 1 末或 Phase 2 初落地。

- **Step 1.3 · P0 功能与数据失真修复**
  - `frontend/src/pages/AIAgents/hooks/useStreamEngine.ts`：正确解析 FastAPI 结构化 `detail` 对象与 422 数组，消除 `[object Object]`；补充 401 刷新重试与 `session_invalid` 联动 `notifyAuthExpired()`。
  - `frontend/src/pages/AIAgents/index.tsx`：发送 `contextMessages` 时排除 `welcome-*` 欢迎语与 `err-*`/未落库错误气泡（修复 Anthropic 首轮 400 与 Dify 首轮降级）；`persistUsage` 与 `loadAgents` 检查 `res.success`，删除触发 422 的 4 个硬编码假智能体，补同步 `isStreamingRef` 防连点，修复加载历史时欢迎画布闪烁。
  - `frontend/src/pages/AIAgents/ChatArea.tsx`：用 `useMemo` 按 `messageId` 建 Map 稳定 `workflowGroups` 引用恢复 `MessageBubble` 的 `React.memo`；流式输出期间用户上滚自动暂停吸底并显示「回到底部」按钮；清理约 90 行死代码旧工作流解析器与重复停止按钮。
  - `frontend/src/pages/AIAgents/AssessmentPanel.tsx` & `GroupDiscussionPanel.tsx`：为填空/讨论输入补中文输入法 `isComposing || e.key === "Process"` 守卫；取消简答题 `onBlur` 静默提交锁定，改由显式「保存」按钮控制；`ClassroomPanel.tsx` 修复 `setInterval` 每秒重建、`multiSelected.sort()` 原地变异与空多空数组可提交 Bug，且在小组讨论打开时改为非破坏性通知而非直接顶掉 SSE（注：将在 Phase 2 大拆的 `GroupDiscussionPanel.tsx` 与 `GroupDiscussionWorkspace.tsx` 在 Phase 1 仅做 P0 正确性与权限修复，不做二次 UI 结构改造）。
  - `frontend/src/hooks/queries/useAIAgentsQuery.ts`：对齐 `useAgentDataQuery.ts`，在 `!response.success` 时显式抛错，恢复 `/admin/ai-agents` 报错态、403 提示与批量删除真实失败感知。
  - `backend/app/services/agents/agent_deep_analysis.py` & `agent_analysis_events.py`：修复 `hot_v2` 超过 500 条时倒序截断未恢复正序导致的去重全错；下推 `message_type = 'question'` 与合理上限到 SQL，不再拉全量长 `answer` 跑分词；`_build_timeline` 改 `O(N)` 哈希分桶并加最大时间跨度校验。
  - `backend/app/services/agents/group_discussion/analysis_service.py` & `frontend/src/pages/Admin/GroupDiscussion/GroupDiscussionWorkspace.tsx`：修复自定义 `prompt` 覆盖丢弃讨论原文、跨系统分析丢弃参数，以及 `Asia/Shanghai` 8 小时时区漂移问题；修复切换会话时在途分析串写结果。
  - `backend/app/api/endpoints/agents/ai_agents/export.py` & `backend/app/utils/excel_safety.py`：修复连续提问 `pending_q` 覆盖丢题、补 `include_archived` 字段、加总行数上限、剥离非法 XML 控制字符并截断 32,767 字符单元格；`excel_safety.py` 改用 `ZIP_DEFLATED` 避免含 `\r` 时文件膨胀 5–10 倍。

---

### Phase 2：架构瘦身、底座统一与大文件拆解（含受控 Alembic 迁移）

- **Step 2.1 · 对话持久化收归后端（核心架构纠偏）**
  - 通过 Alembic 迁移新增轻量会话头表 `znt_conversation_sessions`（存 `(user_id, session_id)` 唯一归属、首问/末答摘要、轮次、状态、`prompt_tokens`/`completion_tokens`/`model_name` 及扩展位 `dify_conversation_id`），**不动 `znt_conversations` 既有列结构**以避开 `v_conversations_with_deleted` 视图位置合同高危区（附完整 downgrade 回退）。
  - 在 `POST /ai-agents/stream` 正常结束（或明确截断保留态）时由后端使用 `asyncio.shield` + 独立短会话原子落库；明确区分 `AgentDualEngineBar` 等无 `session_id` 的课堂演示流与正式持久化会话（以及用户主动停止时半截回答是否落库策略）；前端不再靠易丢/可伪造的 `POST /ai-agents/usage` 写入正式对话（过渡期对旧 `POST /usage` 补归属校验与去重，验证完备后退役）。
  - 重写 `agent_usage.py` 查询：淘汰 `MAX(CASE WHEN ...)` 字典序聚合、消除双 CTE 全表扫描与重复 JOIN、改为基于会话头表的准确首/末轮摘要、全轮关键词检索与精准统计。
  - 保留后续扩展 Dify `conversation_id` 的字段位（按需激活 `DIFY-01`）。

- **Step 2.2 · 智能体可见性拆分与配置管理精修**
  - 通过 Alembic 迁移为 `znt_agents` 增加 `visibility`（如 `student` / `backend_only`，既有 `is_active=true` 回填 `student`，既有 `is_active=false` 保持停用不外露），彻底解耦「启用/可测试」与「对学生对话页展示」。
  - 明确入口拆分与流式鉴权：`GET /ai-agents/active` 专供学生对话页与课程内嵌演示（仅返回 `is_active=true AND visibility='student'` 且最小 DTO）；后台所有智能体下拉（包括 `Admin/ClassroomInteraction`）统一改走管理端列表接口；同时 `POST /ai-agents/stream` 同步校验 `visibility`，防止学生猜 `agent_id` 越权调用后台专用智能体（IDOR）。
  - 允许管理员对停用/后台专用智能体执行「测试连接」与使用记录筛选；修复 `AgentForm.tsx` 三层过滤空值导致无法清空 `description`/`system_prompt`/`model_name` 与 `clear_api_key` 未接入问题；「查看 API 密钥」按钮仅对 `super_admin` 渲染且查看不写回表单脏状态；修复 `providers/common.py` 空端点静默回落全局 `OPENROUTER_API_KEY` 的误路由。
  - 修复 `_AGENT_CACHE` 先失效后提交竞态与 `use_cache=False` 反向回填问题，并通过 Redis pubsub 广播失效支持多 worker；修复 Anthropic/Volcengine 测试与模型发现 URL/Azure 正则遮蔽；删除重复模型发现端点与 `schemas/agents/ai_agent.py` 中 ~330 行重复漂移 schema。

- **Step 2.3 · 深度分析板块大瘦身**
  - **彻底退役**：
    - 后端：Legacy `TaskAnalysis` 写入路由与 `analysis_compatibility.py`、重复 `GET /trends`、`chain_agent.py`、`agent_chain_analysis.py` 及 `analysis.py` / `analysis_streams.py` 中的 `student-chains` 相关路由（保留历史表不 `DROP`；`analysis_async.py` 与 `tasks/agent_analysis.py` 已提前于 Phase 1 Step 1.1 退役）。
    - 前端：`ChainAnalysisResultPage.tsx`、`ChainBeamChart.tsx`、`TaskAnalysisComparePage.tsx`、`TaskAnalysisResultPage.tsx` 旧双路分发、`useNormalizedResult.ts`、`useBeamData.ts` 及 `normalize.ts` 中造假时间戳的兜底链；`AgentData/index.tsx` 收口为「使用记录」+「热点问题分析」双 Tab。
  - **收口与修准保留项**：
    - 统一 `llm_agent_base.py` 到 `providers/` + `chat_blocking.py`（共享重试、熔断、硬 SSRF、结构化错误，修 Anthropic `temperature`/`max_tokens`）。
    - 收敛 4 套时间分桶、4 套 Excel 构造器、2 套分词器为单一共享实现。
    - 修复 `hot_v2` 规则分类误判（礼貌提问「能不能」不再归入 Bloom 评价、`if` 课「如果」不再归入 Bloom 创造）、提示词回声分母膨胀，以及 `hot_agent.py` 批处理有界并发（`Semaphore(3)`）。
    - 同步更新 `scripts/check-markdown-contracts.mjs`、`scripts/markdown-contracts.test.mjs`、归档 `docs/features/assessment/chain_agent.md`、更新 [ASSESSMENT.md](../features/ASSESSMENT.md) 与 [AI_AGENTS.md](../features/AI_AGENTS.md)、清理对应旧测试。

- **Step 2.4 · 前端服务层收口与巨型组件拆解**
  - 将 `@services/agents`、`@services/znt/api`、`classroomApi.getActiveAgents` 收敛为单一 `services/agents/` 入口与统一错误提取/React Query key 失效策略，清理死代码（`importAgents`、`batchDeleteAgents`、`ZntMoxingStats`、`AgentErrorBoundary`、页内登录死弹窗）。
  - 拆分 `GroupDiscussionWorkspace.tsx`（2,010 行 → 会话列表/消息/成员/分析/弹窗子模块）、`TaskAnalysisNewPage.tsx`（1,898 行 → 仅保留精简热点创建表单并删除死 `goalFlags` 控件）、`GroupDiscussionPanel.tsx`（1,209 行）、`AIAgents/index.tsx`（952 行）、`AgentForm.tsx`（840 行）。
  - 补齐 `DiscussionDialogs.tsx` 缺失的 `<DialogDescription>`、替换无效 `prose` 类、统一 `32px` 控件高度与 `AdminFilterBar` 复用、将 `DetailModal.tsx` 的 `react-markdown` 恢复为懒加载边界、消除 `Admin/AIAgents` 与 `GroupDiscussion` 逐键无防抖请求及 `AgentData` `forceMount` 多 Tab 并发预取。

---

### Phase 3：高中信息科技课堂教学增值与治理收尾（按需迭代）

- **学生对话增值**：失败重试 / 重新生成、4000 字计数与超长历史保护、代码高亮 + **Python 代码块「在 PythonLab 中运行」一键跳转**、历史会话分页与检索（解除 `limit: 5` 上限）、非测验锁屏态支持从课堂回顾/测评结果「带错题问助教」。
- **机房适配与防护**：为 `ChatArea.css` 补 `1024px`/平板/窄屏响应式抽屉布局（避免固定侧栏 + Dock 挤压）；补齐 `/ai-agents/stream` 单生高阶日配额保护（基础频率限流已在 Phase 1 末/Phase 2 初先行评估落地）。
- **运维与台账收口**：补管理员编辑智能体/`reveal-api-key`/导出对话的审计日志；在真实开发栈/隔离环境完成 50 并发压测与真实上游模型/AI 伙伴评分抽验；同步清理 [project-consolidation.md](project-consolidation.md) 滞后台账。

---

## 四、验收标准

- **Phase 1 门禁**：
  - 后端：`pytest tests/ai_agents/ tests/group_discussion/`、`python scripts/check_migration_guard.py`、`python scripts/check_python_governance.py check --base-ref 8113065f`。
  - 前端：`npm run type-check`、`npm run lint`、`npm run token:check:ci`、`npm run ui:audit:ci`、`npm run test`、`npm run build:check`。
  - 并发实测：隔离 PG 16 + Redis 7 验证 50 并发 SSE 流式对话（复核查询降为每 5s 一次）与 75 客户端小组讨论 SSE（Redis 订阅连接数恒为频道数而非客户端数）。
  - 浏览器实测：Chrome + WebKit 验证流式错误提示、IME 填空、简答保存、学生小组讨论无 403、`teacher` 权限隔离。
- **Phase 2 门禁**：
  - 上述全部静态/单测门禁 + Alembic `upgrade/downgrade/upgrade` 演练 + `node scripts/check-markdown-contracts.mjs` + `node --test scripts/markdown-contracts.test.mjs` + `scripts/prod-smoke`（含 `group-discussion-flow` 与 UI 冒烟）+ 全站复用方回归（PythonLab AI 助教、会考隐藏阅卷、自主测评、课堂互动、AI 伙伴）。
- **Phase 3 门禁**：
  - 双视口（`1440×900` 与 `1024×768`）真实浏览器实测 + 真实模型/并发抽验记录入 `docs/testing/TEST_STATUS.md`。

---

## 变更日志

- 2026-12-08：完成 Phase 2 实施并准备分批合入 `main`：新增 `znt_conversation_sessions` 会话头表与流式原子落库（迁移重编为 `20261208_0002`）、`znt_agents.visibility` 可见性隔离（迁移重编为 `20261208_0003`）并同步 `bootstrap_db.py`、完成深度分析与巨型前端组件瘦身及 `chain_agent` 退役归档。
- 2026-12-08：完成 Phase 1（Step 1.1 安全/RBAC/退役 `analysis_async`、Step 1.2 50 人并发排雷、Step 1.3 前后端 P0 故障与数据失真修复）及本地全量单测与静态/构建门禁验证（待用户确认提交后推进 Phase 2）。
- 2026-12-08：评审收口 6 项实施细节（Phase 1 直接退役 analysis_async、前移 usage 缓存 clear_pattern 去 SCAN、明确 visibility 后端流式鉴权与管理端接口拆分、敲定 znt_conversation_sessions 会话头表与流式取消保护、对齐 pubsub 通知补拉与开关、收紧 Phase 1 大文件改动面），提交计划基线并启动 Phase 1。
- 2026-12-08：基于 `main`（`8113065f`）切出 `feat/ai-agents-redesign` 分支（独立工作树 `/Users/wsh/orca/workspaces/wangsh/智能体板块`），完成全链路评估与 Phase 0 重整瘦身计划建档，锁定深度分析瘦身、小组讨论收归 `admin/super_admin` 及三阶段实施路线。
