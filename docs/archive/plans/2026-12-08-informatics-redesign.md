# 信息学竞赛板块全面重构实施计划

> 状态：archived
> Owner：informatics
> 最近更新：2026-12-08
> 归档日期：2026-12-08
> 归档说明：Phase 1–4 代码与文档重构已全量并入 `main`（`634606ce`、`e29e21f4`）并通过门禁与双浏览器联调，待随后续正式版本发布；关联跟踪项见[项目整理台账](../../plans/project-consolidation.md)。

## 当前状态

- 更新日期：2026-12-08
- 当前分支：`feat/informatics-redesign`（基于 `main` `8113065f`，隔离工作树 `/Users/wsh/wangsh-informatics`）
- 当前阶段：**已完成 Phase 1–4 实施、桌面端居中留白调整及免登录公开阅览收口**
- 下一步：确认前后端测试、治理基线、UI/Token 审计、构建脚本及本地隔离真实预览全部通过
- 阻塞项：无
- 关联台账项：[项目整理台账](../../plans/project-consolidation.md) 中的 `INF-SYNC-01`（历史同步对账基础上进一步降复杂度与修复 P0/P1/P2 隐患）

---

## 一、已确认的重构目标与决策

1. **产品定位**：极致轻量讲义阅读空间——聚焦现有 Typst 讲义的加载速度、目录与正文搜索、桌面端阅读体验以及全链路代码精简，不新增题单/打卡等业务，不变更数据库表结构。
2. **内容生产与编译架构**：保留 GitHub 只读同步（`2-My-notes` 仓库零改动）+ 服务端 Typst 0.15 编译；确立 GitHub 为主源，彻底退役前端在线 Typst 编辑器，并将后端热点函数圈复杂度降到治理阈值以内。
3. **防传播与开放阅读策略**：保留纯 Canvas 渲染 + `no-copy`（禁右键/复制/打印），已登录正式账号阅读时叠加隐性水印；关闭公开 `/public/informatics/typst-notes/{id}/export.typ`、`/public/informatics/typst-notes/{id}/export.pdf` 与 `/public/informatics/typst-style*`；`/public/informatics/typst-notes/{id}/pdf` 对所有访客免登录开放已发布且已编译讲义的 `Content-Disposition: inline` + `ETag/304` 内联流式预览，未发布草稿与未编译讲义保持 `404`。
4. **Git 隔离策略**：通过独立工作树 `/Users/wsh/wangsh-informatics`（分支 `feat/informatics-redesign`）推进，不触碰主仓库工作区既有改动。

---

## 二、分期实施范围

### Phase 1：后端性能修复、防传播收口与复杂度重构
- 消除公开目录页对 `TypstAsset.content` BLOB 的全量加载与重复 SHA-256 计算；列表查询延迟加载 `compiled_pdf`，支持分类与正文搜索。
- 区分可重试传输错误与确定性 `TypstCompileError`，修复 Celery 失败回退吞错与 `typst:compile:miss` 双计，消除接口层同步阻塞与并发任务取消越权，修正样式/资源变更未失活编译缓存与 RFC 5987 下载头问题。
- 下线公开 `.typ` 源码与未鉴权导出接口，上线免登录公开的 `/public/informatics/typst-notes/{note_id}/pdf` 内联流式接口（仅返回已发布且已编译缓存，支持 `ETag / 304` 与 `FileResponse`），保持后台 15 条 `require_staff` 路由兼容。
- 移除 `startup.py` 中重复的进程内 GitHub 同步轮询（统一由 Celery Beat 调度），为同步笔记自动提取 `toc`，并将 `run_github_sync` / `compile_note_pdf` / `cleanup_unreferenced_pdfs` / `api_compile_pdf` / `get_task_status` 拆分降至治理基线阈值以下。

### Phase 2：PDF 虚拟引擎修复与极简 C1 阅读空间
- 重写 `PdfCanvasVirtualViewer.tsx`，解耦 PDF 加载与缩放重算、销毁旧 PDF 实例消除内存泄漏，支持可视页码回调与轻量防传播水印。
- 重构 `frontend/src/pages/Informatics/` 为统一 C1 模块化结构（`Reader.tsx` / `Detail.tsx` / 共享 `DocTreeSidebar`、`PdfStage`、`ZoomControls`、`useInformaticsPdf`），实现 `?note=<id>` URL 同步、桌面端居中留白三栏阅读布局、同步讲义大纲兜底、`no-copy` + 打印隐藏 + 免登录直接阅读，并保持 `ui-audit` 0 新增命中。

### Phase 3：后台重构与在线编辑器退役
- 移除前端在线 Typst 编辑器页面、测试与路由入口（`/admin/informatics/editor/*` 重定向回 `/admin/informatics`），对齐 `EntrySearch.tsx` 教师权限。
- 重建 `/admin/informatics` 为 GitHub 同步主控台，合并分类来源、接入 `pdf_ready` 真实状态、用 Celery 异步编译 + 轮询替代同步等待，并移除界面死配置 `delete_mode`。

### Phase 4：测试、文档与全量门禁
- 补充并更新前后端测试，同步 `INFORMATICS.md` 与 `API.md`，在隔离工作树运行前后端全量测试、迁移守卫、Python 治理（`--base-ref 8113065f`）、Token/UI 审计、Bundle 预算与 Markdown 合约检查。

---

## 变更日志

- 2026-12-08：按用户验收反馈收紧 `.informatics-reader` / `.informatics-detail` 桌面端最大宽度并在两侧留出呼吸边距（`width: min(calc(100% - 6rem), 80rem)`），同时移除 `/public/informatics/typst-notes/{note_id}/pdf` 与前端阅读器的登录/访客门槛，实现所有访客免登录直接浏览已发布讲义。
- 2026-12-08：基于 `main`（`8113065f`）建立 `/Users/wsh/wangsh-informatics` 工作树与 `feat/informatics-redesign` 分支，落盘重构计划并启动 Phase 1 实施。
- 2026-12-08：完成 Phase 1–4 代码与文档重构：
  - 后端拆分 `typst_assets.py`、`typst_note_queries.py`、`typst_compile_helpers.py`、`github_sync_helpers.py` 与 `github_sync_runner.py`，降低圈复杂度并移除对应基线债务；下线公开 `.typ`/`.pdf`/样式导出接口，落地 `require_registered_user` + `ETag/304` + `FileResponse` 流式接口 `/public/informatics/typst-notes/{note_id}/pdf`；修复 BLOB 读取、指标双计、资源/样式变更缓存失活、RFC 5987 下载头与事件循环阻塞，并清理 `startup.py` 重复同步轮询。
  - 前端重写 `PdfCanvasVirtualViewer.tsx` 解耦缩放与文档解析并释放 `PDFDocumentProxy`、增加账号隐性水印与可视页码回调；重构 `/informatics` 阅读空间与 `/informatics/:id` 详情页；退役在线编辑器页面并重建 `/admin/informatics` 运营控制台。
