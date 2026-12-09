# PythonLab 功能架构与设计说明

> 状态：active
> Owner：pythonlab
> 最近复核：2026-12-08（Phase 1 + Phase 2 重构 + 教科版高中信息科技规范化升级，待合入发布）

---

## 一、定位与核心架构

PythonLab 是面向高中信息技术（教科版必修 1《数据与计算》+ 选择性必修 1《数据与数据结构》）的浏览器端 Python 教学与时间旅行调试实验室，采用「**浏览器本地 Pyodide Web Worker + 按需轻量后端 AI 辅助**」混合架构，不再依赖后端 Docker 容器、`debugpy` 或 WebSocket 长连接。

### 核心能力链路

| 能力域 | 实现位置 | 核心机制 |
|---|---|---|
| 运行与调试引擎 | [usePythonEngine.ts](../../frontend/src/features/python-lab/engine/usePythonEngine.ts)、[pyodide.worker.ts](../../frontend/src/lib/python/pyodide.worker.ts)、[pyodideConfig.ts](../../frontend/src/lib/python/pyodideConfig.ts) | 浏览器 Web Worker 加载带版本号的 `/pyodide/<version>/` 运行时；`sys.settrace` 记录执行轨迹支持时间旅行回放，并支持浏览器本地多用例自测验证（`runSelfChecks` / `__py_run_check_cases`） |
| 执行防护与交互输入 | [pyodideStdIo.ts](../../frontend/src/lib/python/pyodideStdIo.ts)、[pythonTracerSource.ts](../../frontend/src/lib/python/pythonTracerSource.ts) | 单次运行超时 `15s`（`RUN_TIMEOUT_MS`）、Trace 轨迹采样上限 `5000` 步 / `8s`（`DEFAULT_MAX_STEPS` / `TRACE_TIMEOUT_MS`）、本地自测上限 `30000` 步 / `6s`（`SELF_CHECK_TIMEOUT_MS`）；`SharedArrayBuffer` / `Atomics` 优先交互输入，降级支持预设 stdin |
| 报错翻译与终端 | [errorTranslator.ts](../../frontend/src/lib/python/errorTranslator.ts)、[PythonTerminalPanel.tsx](../../frontend/src/features/python-lab/terminal/PythonTerminalPanel.tsx) | 中文报错解释与定位提示；交互输入、输出检索 |
| 代码编辑器 | [MonacoPythonEditor.tsx](../../frontend/src/components/python/MonacoPythonEditor.tsx)、[LazyMonacoPythonEditor.tsx](../../frontend/src/components/python/LazyMonacoPythonEditor.tsx) | Monaco Python 编辑器、行断点高亮、行内变量注解、光标行同步与键盘焦点保护（[monacoKeyboardGuards.ts](../../frontend/src/components/python/monacoKeyboardGuards.ts)） |
| 内存与轨迹可视化 | [MemoryVisualizer.tsx](../../frontend/src/features/python-lab/visualizer/MemoryVisualizer.tsx)、[TraceTimelineBar.tsx](../../frontend/src/features/python-lab/visualizer/TraceTimelineBar.tsx)、[branchEval.ts](../../frontend/src/features/python-lab/flowchart/branchEval.ts) | 帧栈、作用域变量、单步判断框真假求值（`True → 是` / `False → 否`）与历史步骤时间轴（回到开头、上一步、自动慢放 0.5x/1x/2x、下一步、跳到断点） |
| 教科版 GB/T 1526 流程图 | [pythonAstFlowSource.ts](../../frontend/src/lib/python/pythonAstFlowSource.ts)、[FlowchartSvg.tsx](../../frontend/src/features/python-lab/flowchart/FlowchartSvg.tsx)、[layout.ts](../../frontend/src/features/python-lab/flowchart/layout.ts) | Pyodide AST 单向生成严格 GB/T 1526 规范流程图（直角处理框、唯一圆角起止框、全实线流程线、循环回边汇入判断框上方干线、`a = 12` 赋值与 `for range()` 初值/判断/步长展开），支持「教科版语义 / 原始代码」切换、可折叠国标图例与双向源码行联动 |
| 教科版积木与微实验 | [examples.ts](../../frontend/src/features/python-lab/curriculum/examples.ts)、[snippets.ts](../../frontend/src/features/python-lab/curriculum/snippets.ts)、[SnippetBar.tsx](../../frontend/src/features/python-lab/components/SnippetBar.tsx)、[ExampleDrawer.tsx](../../frontend/src/features/python-lab/components/ExampleDrawer.tsx)、[draftStorage.ts](../../frontend/src/features/python-lab/curriculum/draftStorage.ts) | 6 类 28 块教科版结构积木（支持分类浏览预览与光标缩进插入）；教科版 5 大模块 35 个微实验（27 典例演示 + 4 找错排错 + 4 填空自检）与浏览器本地多用例自测 |
| 教科版苏格拉底 AI 助教 | [AiTutorDrawer.tsx](../../frontend/src/features/python-lab/components/AiTutorDrawer.tsx)、[pythonlab.ts](../../frontend/src/services/pythonlab.ts) | 右侧抽屉结合当前任务、单步变量快照、报错与自测差异，按高中课标语法提供启发式解释、三层引导排错与优化 Diff 回滚 |

---

## 二、后端接口与安全边界（Phase 2 收口）

Phase 2 已全面下线后端 Docker 沙箱（`pythonlab-worker`、`pythonlab-sandbox`、`/var/run/docker.sock`、`backend/app/core/sandbox/`）、`sessions` / `ws` / `cfg` / `syntax` 路由及服务端流程图 AST 解析与代码生成接口，仅保留 7 个面向 AI 与教师/管理员配置的 `/api/v2/pythonlab/*` 接口（见 [flow/api.py](../../backend/app/api/pythonlab/flow/api.py) 与 [flow/ai_service.py](../../backend/app/api/pythonlab/flow/ai_service.py)）：

| 方法 | 路径 | 说明 | 认证 |
|---|---|---|---|
| `POST` | `/api/v2/pythonlab/optimize/code` | AI 代码优化建议，生成带 Diff/回滚标识的 `log_id` | 是 |
| `POST` | `/api/v2/pythonlab/optimize/apply/{log_id}` | 记录优化应用状态（仅记录所有者） | 是 |
| `GET` | `/api/v2/pythonlab/optimize/rollback/{log_id}` | 获取回滚所需的原始内容（仅记录所有者） | 是 |
| `GET` | `/api/v2/pythonlab/flow/prompt_template` | 读取 PythonLab 助教提示词模板 | 管理员 |
| `POST` | `/api/v2/pythonlab/flow/prompt_template` | 创建/更新自定义助教提示词模板 | 管理员 |
| `POST` | `/api/v2/pythonlab/ai/chat` | 对话式解释、排错与辅导 | 是 |
| `POST` | `/api/v2/pythonlab/flow/test_agent_connection` | 管理后台智能体连通性测试 | 管理员 |

关键安全护栏保留：
- **`PYLAB-IDOR-01`**：`optimize/apply/{log_id}` 与 `optimize/rollback/{log_id}` 均按调用者身份校验日志归属，禁止跨用户越权读取或操作。
- **`SSRF-FLOW-01`**：`flow/test_agent_connection` 出站前通过安全解析校验目标 URL，拒绝内网/环回与未授权私网目标（受信任内部端点白名单除外）。
- **保守优化规范**：`ai_service.py` 中的 `_ensure_conservative_code_optimization` 确保优化结果保持语义与输入输出契约稳定。

---

## 三、UI 交互约束与浏览器验证规范

1. **工具栏与时间轴按钮提示规范**：[TopToolbar.tsx](../../frontend/src/features/python-lab/components/TopToolbar.tsx) 与 [TraceTimelineBar.tsx](../../frontend/src/features/python-lab/visualizer/TraceTimelineBar.tsx) 中的紧凑调试按钮统一使用原生 `title` 与 `aria-label`，确保悬停提示与无障碍语义一致，避免悬浮弹层遮挡单步调试区域。
2. **全屏独立布局与预设分屏**：`/it-technology/python-lab` 从信息科技目录默认新标签页打开，脱离主站顶栏全屏运行，顶栏左侧提供返回目录链接；[PythonLabWorkspace.tsx](../../frontend/src/features/python-lab/PythonLabWorkspace.tsx) 默认采用「左侧上代码编辑区 + 下终端输出与输入，右侧独占完整高度显示自动流程图」布局（可切换至「内存与变量」或「流程图 + 变量」上下同看），并支持「标准教学 / 投屏演示 / 专注编程（全宽代码 + 下方终端）」三种预设与字号调节，适应教室大屏与学生桌面操作。
3. **双引擎真机验收**：涉及 PythonLab 工作区交互、Pyodide Worker 执行、时间旅行调试或 SVG 流程图的改动，需同步验证 Chrome 与 WebKit 双浏览器无报错、无横向溢出且断点/时间轴控件可交互。

---

## 四、已退役服务端沙箱历史说明

- 2026-12-08 Phase 1 + Phase 2 重构已彻底移除后端 `pythonlab-worker`、`pythonlab-sandbox` 镜像、`/var/run/docker.sock` 挂载、Celery 沙箱清理任务及终端/DAP WebSocket 端点；历史 2.2.x 已发布版本的镜像基线与冻结冒烟门禁参见 [DEPLOY.md](../operations/DEPLOY.md) 与 [CICD.md](../operations/CICD.md)。
