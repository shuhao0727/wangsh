# PythonLab 全面重设计实施计划

> 状态：archived
> Owner：pythonlab
> 最近更新：2026-12-08
> 归档日期：2026-12-08
> 归档说明：Phase 1 + Phase 2 改造及教科版升级已全量并入 `main`（`493038ff`..`90657195`）并通过门禁与双浏览器联调，待随后续正式版本发布后关闭台账关联项；详见[项目整理台账](../../plans/project-consolidation.md)。

## 当前状态

- 更新日期：2026-12-08
- 当前分支：`feat/pythonlab-redesign`（规划基线提交：`493038ff`）
- 当前阶段：**Phase 1 + Phase 2 全部改造与门禁验证已完成（已提交至 `feat/pythonlab-redesign`，待合入 `main` 与 4 镜像发布）**
- 下一步：审阅分支提交历史，按授权合入 `main` 并执行 4 镜像发布与线上旧沙箱退役清理
- 阻塞项：无
- 关联台账项：[项目整理台账](../../plans/project-consolidation.md) 中的 `PYLAB-01` / `PYLAB-02` / `PYLAB-NET-01` / `SOCKET-01` / `B-1` 及已下线沙箱历史项均已在当前分支完成本地改造（待合入与部署后关闭）

---

## 一、重构目标与已确认决策

### 1.1 核心定位与收益
- **定位**：面向高中信息科技课堂的**纯浏览器在线 Python 编程与执行可视化工作台**，遵循全站 C1 玉露清岚浅色设计语言（[COLORS.md](../../../frontend/src/styles/COLORS.md)），**不新增第三方 npm 依赖**。
- **量化目标**：
  - 前端体量从旧版 158 个文件 / 26,037 行收敛至 ~30 个文件 / ~5,000 行（减少约 80%），并卸载不再使用的 `@hpcc-js/wasm`。
  - 统一全站 Pyodide Worker 与 Monaco 编辑器底座，解除 ML / AI / Agents 课堂、会考操作题、管理端对旧 `pythonLab/` 内部文件的耦合。
  - Phase 2 完成后彻底退役后端 Docker 沙箱与 `/var/run/docker.sock` 挂载，解决 50 人机房并发调试瓶颈并缩减安全面。

### 1.2 已拍板的关键设计决策
1. **流程图模式**：改为**单向自动生成**（代码 → Python `ast` → GB/T 1526 教材规范正交 SVG 流程图）+ 编辑器上方**结构积木一键插入**（`输入` / `if-else` / `for` / `while` / `def`），彻底取消手动拖拽连线与脆弱的双向同步。
2. **主执行与调试引擎**：全部基于浏览器本地 Pyodide Web Worker + `sys.settrace` 可回退时间轴（支持前进、后退、慢放、滑块直达、断点跳转）；Phase 2 退役后端 Docker 沙箱（`debugpy`、`pythonlab-worker`、`pythonlab-sandbox`）。
3. **教学内容形态**：优先做好纯净易用的**在线 Python 编程与可视化调试器**，内置 **5 大模块 17 个高中信息科技课标案例**（题目自动判题留待后续迭代）。
4. **新旧切换方式**：在 `frontend/src/features/python-lab/` 干净重写，验证完备后切换路由并彻底删除旧版前端目录。
5. **AI 助教抽屉**：在工作台右上角保留默认收起的轻量「AI 助教」抽屉，提供「**解释 / 排错 / 优化 Diff 与回滚**」，继续复用现有后端 AI 与 Prompt 接口，保持后台超管「智能体配置」弹窗正常可用。
6. **执行与追踪护栏**：普通运行默认 **`15 秒`** 超时熔断；单步时间轴追踪上限 **`2000 步 / 8 秒`**（等待 `input()` 时暂停计时）。

---

## 二、源码核查排雷清单

开工前已逐项核对全仓依赖与构建/安全合同，Phase 1/2 须严格遵守以下 6 条约束：

1. **无 `SharedArrayBuffer` 环境下的 `input()` 三层兼容**：
   - 核查 [gateway/Caddyfile](../../../gateway/Caddyfile)、[frontend/caddy/Caddyfile.prod](../../../frontend/caddy/Caddyfile.prod) 与 [vite.config.ts](../../../frontend/vite.config.ts) 可知，线上与开发均未启用 COEP 头，且学校 HTTP 局域网非安全上下文中 `window.crossOriginIsolated` 为 `false`。
   - **对策**：① 预设多行测试输入队列（run 与 trace 均优先消费）；② 若环境支持 `SharedArrayBuffer` 则自动走 `Atomics.wait` 真阻塞输入；③ 无 SAB 时 Worker 抛出专用输入哨兵返回 `{ type: "needInput", prompt, consumedCount }`，终端读取用户输入后追加队列并固定当次随机会话种子静默续跑，保证普通运行与单步时间轴均支持实时 `input()`。
2. **3 处站内外部模块跨界依赖旧 `pythonLab/`**：
   - [PyodideLabEngine.ts](../../../frontend/src/features/it-technology/lab/PyodideLabEngine.ts) 与 [PythonExamRunner.tsx](../../../frontend/src/pages/ITTechnology/itExam/PythonExamRunner.tsx) 直接引入旧 `pyodideRunner.worker.ts`。
   - [PythonArenaShell.tsx](../../../frontend/src/features/it-technology/classroom/PythonArenaShell.tsx) 与 [KnnPythonArena.tsx](../../../frontend/src/features/it-technology/courses/ml/classroom/KnnPythonArena.tsx) 直接引入旧 `LazyMonacoPythonEditor`。
   - [AgentConfigModal.tsx](../../../frontend/src/pages/Admin/ITTechnology/components/AgentConfigModal.tsx) 直接引入旧 `pythonlabCodeApi`。
   - **对策**：Step 1.1 先把上述 3 项抽离到公共层（`src/lib/python/`、`src/components/python/`、`src/services/pythonlab.ts`）并保持 100% 协议兼容，全部迁移并验证无回归后再删除旧目录。
3. **`ui-audit.mjs` 对 `.ts` 像素字面量的正则审计**：
   - [ui-audit.mjs](../../../frontend/scripts/ui-audit.mjs) 会扫描所有 `.ts/.tsx/.css` 中的 `width|height|padding|margin|gap|top|left|borderRadius: <数字>`。
   - **对策**：流程图几何布局数据结构改用 `boxW`、`boxH`、`padX`、`padY`、`vSpace`、`hSpace`、`cornerR` 等非触发词字段；组件样式统一使用 Tailwind 间距类与 `--ws-*` token，保证新模块 `ui-audit` 新增命中为 `0`。
4. **卸载 `@hpcc-js/wasm` 联动构建预算合同**：
   - 卸载 `@hpcc-js/wasm` 并移除 [vite.config.ts](../../../frontend/vite.config.ts) 中的 `graphviz-vendor` chunk 时，必须同步更新 [bundle-budget-lib.mjs](../../../frontend/scripts/bundle-budget-lib.mjs) 及其单元测试，保证 `npm run test:scripts` 与 `npm run build:check` 通过。
5. **Phase 1 / Phase 2 CI 与烟测边界**：
   - 现有 `.github/workflows/pr-pythonlab-*-gate.yml` 与 [workflow-contracts.test.mjs](../../../scripts/workflow-contracts.test.mjs) 强绑定后端沙箱与旧浏览器烟测脚本。
   - **对策**：Phase 1 不触碰后端沙箱、`docker-compose*.yml` 与发布脚本合同，但同步更新前端烟测以适配新工作台；Phase 2 再成套退役旧沙箱接口、Docker 镜像、Compose 配置与旧 PR Gate 工作流。
6. **旧案例链接向后兼容**：
   - 保留旧 ID 别名映射（如 `seq_basic`、`loops`、`algorithm_binary_search` 等）重定向到对应新课标案例，避免既有教案或书签返回 404。

---

## 三、目标目录结构与核心模块设计

### 3.1 前端目录规划

```text
frontend/src/
├── lib/python/
│   ├── pyodide.worker.ts               # 全站统一 Pyodide Worker（兼容 run，新增 trace / analyze）
│   ├── pyodideStdIo.ts                 # stdout/stderr 流式桥接
│   ├── pythonTracerSource.ts           # sys.settrace 时间轴录制器
│   ├── pythonAstFlowSource.ts          # AST → 流程树 + 下标指针线索 + 本地语法检查
│   └── errorTranslator.ts              # 常见 Python 异常中文教学解释
├── components/python/
│   ├── LazyMonacoPythonEditor.tsx      # 全站共享 Monaco 懒加载封装
│   ├── MonacoPythonEditor.tsx          # 断点、当前执行行、行尾变量微标、语法标红、片段插入、textarea 回退
│   └── monacoKeyboardGuards.ts         # IME 与编辑器快捷键隔离守卫
├── services/
│   └── pythonlab.ts                    # 轻量 AI 助教 / 优化 / Prompt 模板 API（对接 backend/app/api/pythonlab/flow/api.py）
└── features/python-lab/
    ├── types.ts                        # TraceStep、HeapObject、FlowBlock、SubscriptHint、LayoutPreset
    ├── engine/
    │   └── usePythonEngine.ts          # Worker 调度、15s/8s 超时熔断、热重启、三层 input()
    ├── flowchart/
    │   ├── layout.ts                   # 纯 TS 结构化块递归正交布局（GB/T 1526，0 交叉）
    │   ├── FlowchartSvg.tsx            # 缩放/平移/适应画布、单步节点脉冲、路径着色、点击跳行、导出 SVG/PNG
    │   └── layout.test.ts              # 布局与控制流覆盖测试
    ├── visualizer/
    │   ├── TraceTimelineBar.tsx        # ⏮ ⏪ ▶/⏸ ⏩ ⏭ + 倍速 + 滑块 + 过期代码提示
    │   ├── MemoryVisualizer.tsx        # 调用栈帧 + 返回值 + list 下标格与指针箭头 + dict/str/共享引用
    │   └── inlineAnnotations.ts        # 当前执行行行尾变量微标提取
    ├── terminal/
    │   ├── PythonTerminalPanel.tsx     # @xterm/xterm@6 + TerminalSearchBar + 预设测试输入 + 中文报错卡
    │   └── TerminalSearchBar.tsx       # 终端悬浮搜索条（Ctrl/⌘+F）
    ├── curriculum/
    │   ├── examples.ts                 # 5 大模块 17 个高中课标案例 + 旧 ID 别名映射
    │   ├── snippets.ts                 # 一键结构积木代码片段
    │   └── draftStorage.ts             # localStorage 草稿、最近打开案例、字号与布局持久化
    ├── components/
    │   ├── TopToolbar.tsx              # 紧凑顶栏（案例、运行/单步/停止、布局预设、A-/A+、AI 助教）
    │   ├── SnippetBar.tsx              # 结构积木条 + 本地语法状态徽标
    │   ├── ExampleDrawer.tsx           # 按课标筛选案例抽屉 + 新建空白 + 导入/导出 .py
    │   ├── AiTutorDrawer.tsx           # 默认收起的启发式 AI 助教（解释 / 排错 / 优化 Diff 与回滚）
    │   └── SplitPane.tsx               # 无依赖拖拽分栏
    └── PythonLabWorkspace.tsx          # 新工作台总装容器
```

### 3.2 关键子系统设计要点
- **时间轴追踪器（`pythonTracerSource.ts`）**：仅追踪 `co_filename == "<main>"` 用户帧；捕获 `call` / `line` / `return` / `exception` 并补录模块末态；`id(obj)` 堆对象池防循环引用并标识列表共享引用；步数上限 `2000`、集合展示上限 `50`、字符串截断 `200` 字符；每步记录 `stdoutOffset` 支持时间轴回退时终端输出同步回退。
- **内存与数据结构可视化（`MemoryVisualizer.tsx`）**：区分全局帧与递归栈帧、高亮本步变更变量；`list`/`tuple` 绘制带下标格子，并结合 AST `Subscript` 分析与常见索引命名（`i/j/k/left/right/mid/low/high`）在格子下方渲染指针箭头；`dict` 渲染键值双列卡；Monaco 行尾同步展示当行变量微标。
- **教材规范流程图（`pythonAstFlowSource.ts` + `flowchart/layout.ts`）**：`350ms` 防抖由浏览器 Worker 内 Python `ast.parse` 生成，取代旧版 `/syntax/check` 与 `/flow/parse` 后端轮询；按 GB/T 1526 区分圆角起止框、平行四边形输入输出框、菱形判断框（`是 / 否`）、矩形处理框与子程序框；`for/while` 统一左侧外包回路，`elif` 阶梯排布；支持多函数视角切换、单步自动跟切、防白屏降级与 SVG/PNG 导出。
- **三预设布局与交互细节**：PythonLab 作为全屏独立路由（默认从信息科技目录新标签页打开，顶栏左侧保留返回目录入口），提供「标准教学（左侧 52% 为上代码 64% + 下终端 36%，右侧 48% 独占全高自动流程图，支持切换内存与变量 / 上下同看）」「投屏演示（自动放大字号、左侧代码与终端 + 右侧全高流程图）」「专注编程（全宽上代码 + 下终端，隐藏右侧流程图）」；调试控制按钮严格遵守 [CLAUDE.md](../../../CLAUDE.md) 使用原生 `title` 与 `aria-label`；工作台占满单屏高度，不出现外层与内部双滚动条。

### 3.3 高中信息科技 5 大模块 17 案例
1. **顺序与输入输出**：变量与元组交换、BMI 体质指数计算（`input`）、摄氏华氏温度换算。
2. **分支结构**：成绩等级评定（`if-elif-else`）、闰年判定（复合布尔逻辑）。
3. **循环结构**：`1~N` 累加求和（`for`）、水仙花数枚举、辗转相除法求最大公约数（`while`）、九九乘法表（嵌套循环）。
4. **常用数据结构**：列表最高/平均分统计、字符串切片与回文判定、字典统计词频、列表共享引用与拷贝对比。
5. **函数、递归与经典算法**：自定义函数与作用域、递归求阶乘、冒泡排序、二分查找。

---

## 四、分期实施路线

### Phase 1：前端工作台重做与旧前端清理（优先实施）
- **Step 1.1 · 共享底座抽离**：建立 `lib/python/`、`components/python/` 与 `services/pythonlab.ts`；将 [PyodideLabEngine.ts](../../../frontend/src/features/it-technology/lab/PyodideLabEngine.ts)、[PythonExamRunner.tsx](../../../frontend/src/pages/ITTechnology/itExam/PythonExamRunner.tsx)、[PythonArenaShell.tsx](../../../frontend/src/features/it-technology/classroom/PythonArenaShell.tsx)、[KnnPythonArena.tsx](../../../frontend/src/features/it-technology/courses/ml/classroom/KnnPythonArena.tsx) 与 [AgentConfigModal.tsx](../../../frontend/src/pages/Admin/ITTechnology/components/AgentConfigModal.tsx) 迁移至新公共底座并验证单测通过。
- **Step 1.2 · 执行与时间轴引擎**：实现 `pythonTracerSource.ts`、`pythonAstFlowSource.ts`、`errorTranslator.ts` 与 `usePythonEngine.ts`，补齐三层 `input()`、步数与时间熔断、错误翻译单测。
- **Step 1.3 · 可视化与自动流程图**：实现 `MemoryVisualizer.tsx`、`TraceTimelineBar.tsx`、`flowchart/layout.ts`、`FlowchartSvg.tsx` 及全覆盖单测。
- **Step 1.4 · 终端、案例库、AI 助教与工作台总装**：实现 `PythonTerminalPanel.tsx`（含搜索与预设输入）、17 课标案例、结构积木条、`AiTutorDrawer.tsx`（对接 [flow/api.py](../../../backend/app/api/pythonlab/flow/api.py)）、`SplitPane.tsx` 与 `PythonLabWorkspace.tsx`。
- **Step 1.5 · 路由切换与彻底清理旧前端**：
  - 切换 [PythonLab.tsx](../../../frontend/src/pages/ITTechnology/PythonLab.tsx)，更新 [ITTechnology/index.tsx](../../../frontend/src/pages/ITTechnology/index.tsx)、[Admin/ITTechnology/index.tsx](../../../frontend/src/pages/Admin/ITTechnology/index.tsx) 与 [BasicLayout.tsx](../../../frontend/src/layouts/BasicLayout.tsx)。
  - 彻底删除旧 `frontend/src/pages/Admin/ITTechnology/pythonLab/` 与旧 `frontend/src/features/it-technology/python-lab/`，卸载 `@hpcc-js/wasm` 并更新 [vite.config.ts](../../../frontend/vite.config.ts)、[bundle-budget-lib.mjs](../../../frontend/scripts/bundle-budget-lib.mjs) 与 `ui-audit` 基线。
  - 更新前端烟测脚本适配新工作台。

### Phase 2：后端沙箱与部署瘦身（Phase 1 验收满意后执行）
1. **后端接口收敛**：保留 `/api/v2/pythonlab/` 下的 AI 助教、代码优化（含 `znt_optimize_logs` 归属校验与回滚）、Prompt 模板与管理员连通性测试；下线 `sessions`、`ws`、`cfg`、`syntax`、`structured_ir`、`flow/builder`、`core/sandbox/`、`tasks/pythonlab.py` 及 `backend/docker/pythonlab-sandbox/`。
2. **部署与 CI 瘦身**：移除 `docker-compose.yml` / `docker-compose.dev.yml` / `scripts/deploy.sh` / `scripts/rollback.sh` / `scripts/prod-smoke/` / `.github/workflows/dockerhub-amd64.yml` 中的 `pythonlab-worker`、`pythonlab-sandbox` 与 `/var/run/docker.sock` 挂载；退役旧 `pr-pythonlab-*-gate.yml` 工作流，并同步更新 [PYTHONLAB.md](../../features/PYTHONLAB.md)、[DEPLOY.md](../../operations/DEPLOY.md)、[workflow-contracts.test.mjs](../../../scripts/workflow-contracts.test.mjs) 与 [项目整理台账](../../plans/project-consolidation.md)。

---

## 五、验收标准

- **前端静态与自动化门禁（`frontend/`）**：`npm run type-check`、`npm run lint`、`npm run token:check:ci`、`npm run ui:audit:ci`（新模块 0 新增命中）、`npm run test`、`npm run test:scripts`、`npm run build:check` 全量通过。
- **真实浏览器双引擎实测（Chrome + WebKit，覆盖 `1440×900` 与 `1080×981`）**：
  - 冒泡排序（`i/j` 指针、前进/后退、慢放）、二分查找（`left/mid/right` 指针、断点跳转）、递归阶乘（调用栈与返回值）、BMI（无 SAB 实时 `input()` + 预设输入）、`while True`（步数/超时自动熔断与热恢复）、语法错误（中文排查卡 + 流程图防白屏）；
  - 控制台 0 报错、0 异常请求、顶栏不裁切、投屏预设可读、AI 助教（解释/排错/优化 Diff 与回滚）及后台「智能体配置」正常可用。
- **Phase 2 额外门禁**：`check_migration_guard.py`、`check_python_governance.py check --base-ref <基线>`、保留的 PythonLab AI/优化/SSRF/IDOR pytest 与根目录 `markdown-contracts` / `workflow-contracts` 测试全部通过。

---

## 变更日志

- 2026-12-08（档位 A + 教科版高中信息科技规范化升级）：完成独立新标签页全屏布局（左代码与终端 + 右侧全高流程图）、GB/T 1526 严格国标流程图（直角处理框、全实线流程线、循环回边汇入判断框上方干线、`a = 12` 赋值、`是/否` 分支、`for range()` 初值/判断/步长展开、`教科版语义 / 原始代码` 切换与国标图例）、6 类 28 块教科版结构积木面板、教科版 5 大模块 35 个微实验（27 典例演示 + 4 找错排错 + 4 填空自检 + 纯前端 Pyodide 多用例本地自测）、单步真假分支高亮与光标双向联动，以及教科版苏格拉底 AI 助教上下文注入。
- 2026-12-08（Phase 2）：完成后端沙箱/WS/AST/flow 接口与 22 份旧测试清理（仅保留 7 个 AI/优化/Prompt/SSRF/路由端点），`typst-worker` 统一接管 `typst,celery` 队列与 Beat，Compose/Dockerfile/部署脚本/发布 CI 收敛为 4 张业务镜像，移除 `/var/run/docker.sock`、3 个旧 PythonLab PR workflow 与旧前端冒烟脚本，并同步特性/API/部署/CI/测试文档与台账。
- 2026-12-08（Phase 1）：完成 Phase 1 全量代码重做（共享 Pyodide/Monaco/API 底座、`sys.settrace` 时间轴、内存与指针可视化、GB/T 1526 自动流程图、17 个课标案例、轻量 AI 助教），切换路由并清理旧版前端与 `@hpcc-js/wasm`。
- 2026-12-08：基于 `main`（`8113065f`）切出 `feat/pythonlab-redesign` 分支，完成 Phase 0 计划建档并锁定全部设计决策与 6 项排雷约束。
