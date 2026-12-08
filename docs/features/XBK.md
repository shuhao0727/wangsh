# XBK 校本课选课系统

> 状态：active
> Owner：xbk
> 最近复核：2026-11-02

## 第一、二阶段未发布候选：统一裁决、统一工作簿与唯一约束（2026-09-14）

本节记录已进入源码并完成隔离生产等价验证的候选行为，不表示正常数据库已迁移，也不表示
生产环境已经发布。

> 状态更新（2026-10-20）：上述源码已随提交 `ce3f2b2`（"release WangSh 2.1..."）入库，并为
> `2.1.2` 发布提交 `296ba42` 的祖先；**当时（2026-09-27 验收时点）** `shuhao-Virtual-Machine`
> 生产栈的六个业务容器为 `2.1.2`，该次发布明确“未执行数据库迁移”（见
> [发布记录](../operations/RELEASE_NOTES.md)、[TEST_STATUS](../testing/TEST_STATUS.md)）。
> 该句仅描述 2026-10-20 的时点，生产此后已升级（见下方订正）。
>
> **订正（2026-11-05，alembic 官 API 复核）**：迁移库只有一个 head `20261026_0001`，
> 候选唯一索引 `20260914_0001_xbk_active_selection_unique`（`down_revision=20260910_0001_auth_authority`）
> **是该 head 的祖先**。生产 2.2.0 部署已把迁移执行到 `20261026_0001`（发布记录 2026-10-26 20:52），
> 因此**该索引已在生产库应用**。原文"仍不得视为已在生产库应用"已过时；核实方式为
> `ScriptDirectory.iterate_revisions(heads, 'base')`，未连生产库逐项验证索引存在性。

### 统一事务裁决与父对象守卫（R1/R2）

- 手工新增、改课、选课导入和软删除恢复统一进入事务裁决服务；同一学年、学期、学号
  最多保留一个有效选课位置。导入替换旧位置而不是新增第二条有效记录，同一批次为同一
  学生提交多个最终课程时整批拒绝。
- 课程容量按 `(year, term, course, roster.grade, roster.class_name)` 独立裁决，限额是每班
  容量，不是跨班总人数。学生转班或转年级时重验目标班容量。课程改为只面向指定年级时，按当前有效学生名册核对已有选课。存在其他年级或未分年级学生的有效选课时返回 `409`。
- 学生或课程存在任何历史选课关联时，拒绝修改会破坏关联的自然键。选课更新在取得锁后
  还会核对不可变源键；若等待期间记录已被并发修改，返回 `409` 并要求刷新。
- 候选唯一约束触发的数据库 `IntegrityError` 在手工新增/修改入口回滚并映射为 `409`，
  不应作为 `500` 暴露。上述保证只覆盖已接入统一服务的 writer；维护脚本、直接 SQL 和
  混合旧版本实例仍需在发布前逐项清点。

### 全班统一选课工作簿（R3）

- `course-selection` 导出按实际名册动态生成班级工作表，不写死班级数量；跨年级同名
  班级不会合并。班级表仅解锁学生课程代码输入格，剩余名额按本班计算，且不包含“顺序”列。
- **年级/班级筛选在 `course-selection` 导出中生效**：只生成匹配班级的工作表；筛选后无匹配名册时返回 422 而不是空工作簿。未设置筛选时仍导出全部班级，保持 R3 回导基线。因此带筛选导出的工作簿**不能**用于 R3 全班回导，整班回导前需清除年级/班级筛选。
- 隐藏的版本化元数据记录学年、学期、基线摘要、工作表映射、完整名册、基线课程及课程
  目录。解析器遍历全部班级页，校验身份、基线、课程代码和跨 Sheet 重复，并返回包含工作表、
  行、学生、课程、原因及建议的诊断。空白表示不变，`未选` 表示显式取消。
- 元数据表按行一次性遍历（`iter_rows(values_only=True)`），不得在 `read_only` 模式下逐格调用
  `ws.cell()`：该调用每次都从头重新解析整份 XML，1870 行名册会让确认阶段耗时数分钟。
  当前实现 1857 人名册的预览与确认均在 1 秒内完成。
- R3 已接入独立的管理员 multipart HTTP 预览/确认端点。预览使用当前服务器基线生成稳定
  `plan_id` 和服务器签名 `preview_token`；确认从同一工作簿恢复不可变导出合同，重新计算计划
  并匹配签名 token，随后在数据库锁内核验完整有效学生集合、课程代码/名称/限额及当前选课。
  完整原基线执行整批修改，完整目标状态幂等返回 `already_applied`；新增/缺失学生或课程、计划
  篡改、第三状态、部分应用或一名学生存在多条有效选课均整批拒绝。失败或任务取消时回滚。
- 现有 `POST /xbk/import/preview` 与 `POST /xbk/import` 不识别 R3 工作簿。工作簿显示的剩余名额
  只是导出快照，不预留名额；最终容量与唯一有效位置仍由确认事务裁决。2026-09-14 已在当前
  源码构建的一次性生产等价隔离环境中，通过完整产品 UI 导出真实工作簿，实际填写 XLSX 后再由
  产品 UI 选择文件上传；preview 返回 `200`，首次 confirm 返回 `applied`，并在 UI 选课总表看到结果。同一签名 confirm 请求重试返回
  `already_applied`；重新上传已应用的旧工作簿时，因导出基线过期在 preview 阶段返回 `422` 并
  安全拒绝。真实 PostgreSQL 终态回查未发现重复有效选课、课程超额或孤儿选课。
- 学年下拉在服务器仅返回历史学年、当前筛选学年不在选项中时曾显示空白；修复后已重建一次性
  生产等价隔离前端，并用真实 Chromium 复验当前学年可见、历史学年仍可选择，完整工作簿结果仍
  可查询。以上仅代表当前源码生产等价一次性环境通过，不代表代码已提交、系统已部署或生产环境
  已经修复。
- 已分别用 Microsoft Excel 和 WPS 实际打开、保存、关闭后重新解析测试工作簿；两者均保留
  工作表保护、课程代码输入格可编辑和 `veryHidden` 元数据页。Excel 会把标准
  `dataValidations` 改写为 `x14:dataValidations` 扩展，WPS 则保留标准 `dataValidations`；
  openpyxl 会警告不支持 Excel 的 x14 扩展，因此不得再用 openpyxl 保存 Excel 往返文件，
  否则可能移除验证规则。上述往返只验证文件兼容性，不等于 HTTP 回导或数据库写入已开放。

### PostgreSQL 候选迁移（R4）

- 候选 revision `20260914_0001_xbk_active_selection_unique` 拟为
  `(year, term, student_no)` 建立 `is_deleted IS FALSE` 的 PostgreSQL partial unique index
  `uq_xbk_selections_active_period_student`。
- upgrade 先以 `SHARE ROW EXCLUSIVE` 锁定 `xbk_selections`，再检查活跃重复；发现冲突即
  阻断并报告最多 20 个样本，不自动删除、合并或退选历史数据。downgrade 也取得同级写锁。
- 该 revision 已在回环地址的一次性 PostgreSQL 16、唯一测试数据库和隔离 schema 中完成
  `upgrade -> downgrade -> upgrade`。合成历史有效重复会阻断 upgrade，失败事务回滚且不留下
  半成品索引；显式处理合成重复后可以重新升级。真实 asyncpg 冲突能返回目标约束名，应用
  只把 `uq_xbk_selections_active_period_student` 识别为 R4 冲突，旧四字段唯一约束不被误判。
- 实际 partial unique index 已验证：同一学生、学年、学期不能保留两条有效选课，软删除记录
  不参与唯一限制；最后一个班级名额的并发竞争在锁后复核，只有一人成功，另一人返回 `409`。
- **以上均为一次性专库和合成数据验证，正常数据库未连接、未迁移，服务未部署。** 一次性
  容器、卷和环境文件已清理。正式发布仍须在批准的停写窗口内审计并处理真实重复数据、完成
  备份恢复准备，并按部署 owner 文档执行迁移。

## 历史重复数据人工裁决流程

### 背景与合同依据

- XBK 是「每生每学期一门选修」：候选迁移 `20260914_0001_xbk_active_selection_unique`
  为 `xbk_selections` 建立部分唯一索引
  `uq_xbk_selections_active_period_student (year, term, student_no) WHERE is_deleted IS FALSE`，
  即**同一学生、同一学年学期只能存在一条有效选课**。
- 迁移在 DDL 前先做重复预检，发现活跃重复即 `raise RuntimeError` 并整笔回滚，报告最多
  20 个样本；**不会自动删除、合并或退选历史数据**。这是刻意设计，不构成缺陷，不应绕过。
- 2026-09-15 生产只读预检发现 3 组历史有效重复选课：刘宇轩（150，课程 6/19）、
  陈子轩（438，课程 8/18）、朱子涵（728，课程 21/7）。**保留哪一门属于业务决定**，
  模型没有 `source` 字段，`created_at`/`updated_at` 不是业务权威，`is_deleted` 是唯一状态信号，
  代码无法推断正确记录。记录见
  [TEST_STATUS](../testing/TEST_STATUS.md)（2026-09-15 生产部署只读预检与恢复演练）。
- `TEST_STATUS.md` 明确要求：**必须由业务方明确每名学生保留哪一门，再在停写、备份和复核后
  处理；不得自动猜测或直接删除。** 本节所述工具即为此流程准备，工具本身不做任何裁决。

### 复核《校本上课》原始选课结果后的存疑：可能是「撞号」而非「单人重复」（2026-09-19）

> 本节是**证据与推断**，不是结论。3 组重复的实际性质仍须以生产库只读审计的逐行输出为准。

用 `Desktop/校本上课/03-学生选课结果_XBK导入.xlsx`（该目录为业务方提供的原始原料，
含 `学年/学期/年级/学号/姓名/课程代码`）复核上面 3 组，结果**并不支持「同一名学生录了两门课」**：

| 学生 | 原学号 | 权威导入结果 | 生产预检记录的重复对 |
|---|---|---|---|
| 刘宇轩 | 150 | `G2-150` → `G2-19` | 6 / 19 → 与 19 相符 |
| 陈子轩 | 438 | `G2-438` → `G2-21` | 8 / 18 → **21 不在其中** |
| 朱子涵 | 728 | `G2-728` → `G2-14` | 21 / 7 → **14 不在其中** |

关键事实：**原学号只在年级内唯一，跨年级会重复。** 同一份原料里 `150` 既是高一
`G1-150 周毅`、也是高二 `G2-150 刘宇轩`；`438`、`728` 同理（`G1-438 王靖达`、
`G1-728 白明旭`）。而唯一索引 `(year, term, student_no)` **不含 `grade`**，因此若库内
存的是**未加 `G1-`/`G2-` 前缀的原学号**，两名不同学生的记录会被判成同一人的重复。
这与 `Desktop/校本上课/08-数据来源与处理说明.md` 的提醒一致——正式导入前须确认
「数据库中没有同学年、学期的旧版本数据混入」。

**因此：删除任一行都可能抹掉另一名学生的有效选课。** 裁决前必须先跑只读审计，看逐行的
`grade` 与 `name`：
- 组内 `name`/`grade` **一致** → 才是真正的单人重复，按「保留一门」裁决；
- 组内 `name`/`grade` **不一致** → 是撞号，正确动作通常是**清理未加前缀的旧版本行**，
  而不是二选一，且须先确认权威导入是否已入库。

`audit_active_duplicates.py` 已针对这一点加固：明细 SQL 取出 `grade`，逐行打印
`年级`/`姓名`，并在同组姓名不一致时显式告警；导出 CSV 增加 `grade` 列。

### 两个脚本的用途与使用顺序

工具位于 `scripts/xbk/`，均要求显式提供连接串（`--dsn` 或环境变量 `XBK_DUPLICATE_DSN`），
**不读取项目 `.env`**；目标不是「回环地址 + 测试库名」时默认拒绝连接，必须
`--allow-production` 并交互确认。连接串中**出现任何查询参数**同样需要该开关：asyncpg 在
netloc 主机为空时会采纳 `?host=` / `?port=` / `?service=` 等参数，否则远端库可伪装成回环
测试库绕过守卫。

1. **`audit_active_duplicates.py` —— 只读裁决清单**
   - 查询 `is_deleted IS FALSE` 且 `(year, term, student_no)` 计数 > 1 的全部记录，
     逐组打印 `id, grade, student_no, name, year, term, course_code, course_name, created_at, updated_at`。
   - 组内 `name` 不一致时打印撞号告警（见上一节：唯一索引不含 `grade`，原学号跨年级会重复）。
   - 纯 SELECT，并在连接上启用 `default_transaction_read_only = on`（数据库级兜底）。
   - `--output <path.csv>` 导出裁决清单（含 `grade` 列）；`keep` 列留空，由业务方填写。
   - 退出码：`0` 无重复、`3` 发现重复（有待处理工作）、`2` 参数/连接错误。
2. **`resolve_active_duplicates.py` —— 按完整人工裁决执行软删除**
   - 只接受 `audit_active_duplicates.py` 导出的 `--decisions <CSV>`；不提供 `--keep`，
     因为 id 列表无法证明所有当前记录都经过人工复核，也无法发现业务内容已经变化。
   - CSV 必须保留 `year, term, student_no, id, grade, name, course_code, group_size`，并保留
     `course_name, created_at, updated_at`。核心业务字段以及完整微秒精度的
     `created_at/updated_at` 必须与锁内当前值严格一致；原记录缺失、出现新记录、组大小
     改变或每组不是恰好一条 `keep=yes` 时均拒绝继续。`course_name` 是课程目录派生的展示
     字段，仅供人工复核，不作为强一致安全指纹，因此单纯改课程展示名称不会使裁决过期。
   - CSV 表头会先执行去首尾空白和小写规范化；空表头或规范化后重复（例如
     `keep/Keep`、`name/" name"`）立即拒绝，禁止无法绑定的空列或 CSV 解析器静默覆盖列。
   - resolver 对每个当前重复组再次执行身份守卫：组内 `name` 或 `grade` 任一为空，或组内
     姓名/年级不完全一致，均按疑似撞号 fail-closed；普通 `keep` 二选一不得用于删除另一名
     学生的有效选课，必须先按正确身份清理旧学号数据。
   - **默认 dry-run**：不带 `--apply` 时在只读一致快照中执行同一套完整性/过期校验并
     打印计划，零写入；`--apply` 还需 `--confirm-stop-writes` 才执行。
   - 正式写入只在一个事务内按 **LOCK → 重读当前重复组和明细 → 验证完整且未过期的裁决
     → 软删除 → 提交前复核 → COMMIT** 执行。提交前必须证明每组恰好保留人工指定的
     原记录、其余计划行均已软删除、迁移同语义的重复检测查询返回空；任一提交前失败均
     抛错并整笔 rollback。事务显式执行 `start/commit`：若在 COMMIT 请求发出前失败，返回
     `5` 并回滚；若 `ConnectionDoesNotExistError`、`InterfaceError`、网络错误或超时发生在
     COMMIT 往返期间，则不能声称“未提交”，返回 **`6`（提交状态未知）**，必须重新只读
     audit 后再决定下一步。若提交前失败但显式 rollback 自身也无法确认，则返回 `5`、明确
     要求先做只读核对，不再声称“已回滚”。已确定结果后的连接关闭失败或超时只打印警告，
     不覆盖原退出码。

使用顺序固定为：**audit → 业务方在 CSV 标注 `keep` → 复核 → resolve dry-run →
停写/备份后 resolve `--apply --confirm-stop-writes` → 回查 → 执行迁移**。

执行时**不要用管道过滤脚本输出**（例如 `... | tail`）：退出码是本流程的判读依据
（`0` 成功、`1` 未预期的内部错误、`2` 参数/连接错误、`4` 裁决不完整、身份冲突或快照
过期、`5` COMMIT 请求发出前的写入/复核失败、`6` COMMIT 结果未知），
管道会吞掉退出码并让失败看起来像成功。如需留存证据，请整体重定向到文件：
`... > 输出.log 2>&1; echo "EXIT=$?"`。

### 停写、备份与复核要求

处理动作不是普通业务写入，必须按 [部署文档](../operations/DEPLOY.md) 的迁移前要求执行：

- 先做**只读预检**（`audit` 脚本）并留档重复组清单；
- 完成**可恢复备份**后再动数据；
- **停止并排空所有旧版 writer**（旧应用实例、维护脚本、直接 SQL），否则锁等待会失败或
  出现并发写入；`resolve` 在写锁获取超时（10 秒）时报错而非静默继续；
- 在**批准的维护窗口**内执行 `--apply`，并保留裁决 CSV、dry-run 输出与回查输出作为复核证据；
- 复核通过后再执行审核过的目标 revision；一次性隔离环境通过不构成正常数据库迁移授权。

> **验证环境限定**：上述行为已在 PostgreSQL 16（Homebrew 16.14，`--locale=C`）与项目锁定
> 依赖栈（asyncpg `0.31.0`、SQLAlchemy `2.0.46`、Alembic `1.18.3`，见 `backend/requirements.txt`）
> 上实测通过，与生产的 `postgres:16-alpine` 大版本及驱动栈一致。**未覆盖** macOS 与 alpine
> 之间 libc/排序规则（collation）的细微差异；若生产库的 `lc_collate` 与验证环境不同，
> 涉及文本排序的判定应在生产侧再做一次只读预检确认。

### 边界

- 工具只做「按裁决软删除多余有效记录」，**不修改保留记录的课程代码或自然键**，也不处理
  「97 个班级-课程组合超额、共超出 167 个位置」等历史数据治理项（那是另一项独立工作）。
- 软删除是可逆标记，但**不代替备份**；回滚仍需依赖停写窗口内的备份。

## 导入恢复与取消事务的责任边界

- 导入恢复软删除数据须保持目标行身份及其他学年/学期的数据不变；后段 SQL 失败后的 rollback、同 session 重试和取消清理是不同合同，不用单一“导入通过”概括。
- `import_data` 在预检以及写入/提交阶段分别捕获 `asyncio.CancelledError`，显式 `await db.rollback()` 后原样抛出取消，不转换为成功响应或普通 HTTP 错误。一次取消且清理未再受中断时，直接调用并保留 session 的调用方也能结束失败事务、再发起导入；没有修改自然键或数据迁移政策。
- 正常请求的真实 `get_db` 依赖退出仍经 `AsyncSession.__aexit__/close` 清理。R4 的 SQLite retained-caller 失败曾属于更强合同缺口，并不证明正常 HTTP 持久化损坏；R5 在此基础上补充 PostgreSQL/asyncpg 在途查询、父行锁等待和延迟提交内取消的维护回归，验证独立 reader、锁释放及重试。
- **重复取消与提交确认边界**：第二次 `Task.cancel()` 可中断 rollback；本函数不使用无界 shield 或吞掉取消来承诺绝对清理。保留 session 的调用方此时仍须在自身清理上下文中 rollback/close，再复用。维护用例另核验 rollback 被第二次取消中断后真实 ASGI 依赖退出的清理。数据库已经提交、但客户端未收到响应时，不能靠后续 rollback 撤回提交，也不能把“请求断开”等同于“导入未生效”。
- 真实 TCP 断连测试区分两条路径：已上传请求的客户端离开后，服务端可继续完成导入；显式服务端任务取消时，依赖退出结束未完成事务并可重试。测试中的显式取消不是声称 Uvicorn 会自动取消断连请求，也不改变当前请求生命周期策略。
- 维护入口：`backend/tests/xbk/test_r4_import_restore_transaction.py` 保留 SQLite 故障模型；`backend/tests/xbk/test_xbk_import_cancellation_pg.py` 仅允许专用 `postgresql+asyncpg` 测试库和唯一合成 schema，TCP 分支还要求显式分配回环端口。必须经清环境、禁 dotenv、限制连接与写路径的外部运行器执行，不能普通未隔离 pytest 直跑。动态结果与证据统一见 [TEST_STATUS](../testing/TEST_STATUS.md)。

### 导出文件与 Excel 客户端验收

应用导出采用同一筛选条件和显式文本单元格，保留前导零、长学号及以 `= + - @` 开头的字面文本；合成名册的 HTTP 导出产物与工作簿结构核验不能代替 Microsoft Excel 实际打开。通用导出的 `data` 与孤立选课 `diagnostics` 分表，后者不冒充有效名单；打印用分发表不要求具有通用导出相同的自动筛选布局。Excel 客户端实际打开、筛选与文本显示的本批证据由 [TEST_STATUS](../testing/TEST_STATUS.md) 统一记录，真实业务名册与大规模性能不由合成样本推断。

## 并发写入与父实体删除（2026-09-09）

- 手工创建、恢复、修改选课及导入 execute，按学生 SHARE → 课程 SHARE → 子行 UPDATE 的顺序持锁，并在等待后刷新 ORM、重验同期间有效父实体；同表按不可变 ID 排序，跨分块保持顺序。使用 SHARE 而非 KEY SHARE，避免软删除非键更新穿过检查。
- 父实体删除先锁父再级联；批量删除冻结目标 ID，后续只删除冻结集合，新插入父实体不被此次级联误纳入。原单行软删除与批量硬删除语义不变。
- **批量删除的年级范围统一按学生集合**：`scope=all` 与 `scope=selections` 对"属于本次筛选年级/班级的学生选课"删除结果一致，不再通过课程所属年级扩展删除范围（否则同一筛选换范围会多删其他年级学生对该课程的选课）。孤立选课（学生已不存在）仍按 `year`/`term` 与年级快照清理。
- preview 只是快照，不预留名额或承诺 execute 成功；execute 的严格校验失败或全部行无效时立即 rollback 释放预检锁。其他请求业务错误仍要求调用方结束事务。
- 保证限于 PostgreSQL READ COMMITTED 下使用此协议的合作入口。导入持锁至事务结束，删除可能等待；未做生产规模性能和混版本验证。没有新增 FK 或 schema migration，直接 SQL/旧代码绕过入口不受保证。
- **自然键更名仍待规则决定**：有关联选课时修改学号、课程代码或期间应拒绝还是事务同步迁移，不能由本次锁修复替用户决定；锁本身不能防止更名造成历史关联失联。真实名册与 Excel 实际打开仍独立验收。
- 测试结果统一见 [TEST_STATUS](../testing/TEST_STATUS.md)。

## 概述

XBK（校本课）模块是一个完整的校本课程选课管理系统。支持学生名单维护、课程目录管理、选课结果录入与分析，并提供 Excel 批量导入/导出功能。通过 Feature Flag 控制前台公开访问，非公开状态下仅管理员可操作（后端许可；当前前端页面在开关关闭时对所有人显示“未开放”，见“权限控制”）。

### 核心功能

- **学生管理**：学生名单的增删改查，支持按学年、学期、年级、班级筛选
- **课程管理**：校本课程目录维护，含课程代码、任课教师、限额、上课地点
- **选课管理**：学生选课记录录入与编辑，LEFT JOIN 方式确保全部学生可见（对应页面 Tab 文案为“选课记录”“选课总表”）
- **数据分析**：汇总统计、课程分布、班级分布、未选课/空选课学生查询
- **Excel 导入/导出**：模板下载、预览导入、PostgreSQL upsert 执行导入、三种导出格式
- **软删除**：学生、课程、选课数据使用 `is_deleted` 标记实现软删除；批量删除
  `DELETE /xbk/data` 是**物理删除**冻结集合（`backend/app/services/xbk/locking.py:43-51`），
  两者语义不同。
- **Feature Flag 公开控制**：通过 `xbk_public_enabled` 开关控制前台可见性（存放在
  `sys_feature_flags` 表，`value` 为 JSONB，读取 `value.enabled`）

---

## 架构设计

### 导入与导出职责边界

CSV/Excel 输入解析和预览/执行共同使用的整文件校验 helper 位于 `backend/app/api/endpoints/xbk/_import_parsing.py`；`import_export.py` 保留路由、事务编排和原子身份核验。无效行仍参与重复键/混合学期检查，身份冲突仍回滚整批；拆分不放宽校验或改变自然键更名规则。教师分布导出按查询、分组和工作表渲染拆分 helper，保持显式文本类型、CR/CRLF、自然班级次序及原页面方向。

### 数据模型

**核心表**（均使用软删除 `is_deleted`）：

- `xbk_students` (XbkStudent) -- 学生名单
- `xbk_courses` (XbkCourse) -- 课程目录
- `xbk_selections` (XbkSelection) -- 选课记录

三表均含 `created_at` / `updated_at`（`DateTime(timezone=True)`，`server_default=now()`，
`updated_at` 带 `onupdate`）；下表的“必填”以模型 `nullable` 为准。

**XbkStudent 字段**：

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | Integer | 主键，自增 |
| `year` | String(9) | 学年（如 `2026-2027`） |
| `term` | String(20) | 学期（上学期/下学期） |
| `grade` | String(20) | 年级（高一/高二），可空 |
| `class_name` | String(50) | 班级名称 |
| `student_no` | String(50) | 学号 |
| `name` | String(50) | 姓名 |
| `gender` | String(10) | 性别 |
| `is_deleted` | Boolean | 软删除标记 |

唯一约束：`(year, term, student_no)`；`year` 受连续学年 CHECK 约束。

**XbkCourse 字段**：

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | Integer | 主键，自增 |
| `year` | String(9) | 学年（如 `2026-2027`） |
| `term` | String(20) | 学期 |
| `grade` | String(20) | 适用年级，可空 |
| `course_code` | String(50) | 课程代码（如 12） |
| `course_name` | String(200) | 课程名称 |
| `teacher` | String(100) | 课程负责人/任课教师，可空 |
| `quota` | Integer | 限报人数，默认 0 |
| `location` | String(200) | 上课地点 |
| `is_deleted` | Boolean | 软删除标记 |

唯一约束：`(year, term, course_code)`；`year` 受连续学年 CHECK 约束。

**XbkSelection 字段**：

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | Integer | 主键，自增 |
| `year` | String(9) | 学年（如 `2026-2027`） |
| `term` | String(20) | 学期 |
| `grade` | String(20) | 年级，可空 |
| `student_no` | String(50) | 学号 |
| `name` | String(50) | 姓名快照，可空 |
| `course_code` | String(50) | 课程代码 |
| `is_deleted` | Boolean | 软删除标记 |

唯一约束：`(year, term, student_no, course_code)`；另在 PostgreSQL 上建部分唯一索引
`uq_xbk_selections_active_period_student (year, term, student_no) WHERE is_deleted IS FALSE`
（模型已登记，对应迁移 `20260914_0001_xbk_active_selection_unique`）。`year` 受连续学年 CHECK 约束。

### 筛选元数据

`GET /xbk/data/meta` 返回 `years`、`terms`、`classes` 三个字符串数组。省略 `scope` 时沿用原合同，三个数组均应用传入的 `year`、`term`、`grade`。

页面使用 `scope=filter`，每次加载发送一个请求，后端在一条元数据 SQL 中合并以下候选。

| 字段 | 数据来源 | 生效筛选 | 排序 |
|---|---|---|---|
| `years` | 学生、课程、选课三表 | 全局 | 学年降序 |
| `terms` | 学生、课程、选课三表 | 学年 | 学期升序 |
| `classes` | 学生名册 | 学年、学期、年级 | 班级名称升序，页面按班号自然排序 |

两种模式均仅取有效记录，按字段去重。未指定年级时包含年级为空的记录。无匹配候选的字段返回空数组。班级、关键词和分页变化只更新相关列表或统计，手动刷新和重试会重新读取元数据。

### 加载失败展示

统计或列表接口失败不等于没有业务数据：页面持续显示失败和重试入口，统计用横线表示未知，失败列表隐藏旧记录及分页；只有相关刷新请求全部成功才提示成功。筛选元数据加载失败时保留上次成功的候选和已选班级。元数据班级列表为空时，班级下拉沿用学生名册、未选课及休学页签已加载行中的班级，首次元数据请求失败时同样可用。成功加载后按现有候选校验已选班级。晚到的旧响应或错误均被忽略。

## 学年结构兼容与升级

当前代码要求三个 XBK 表的 `year` 为 `VARCHAR(9)`，既有整数年份数据库需通过
`20260908_0001_xbk_academic_year` 迁移升级。该迁移仅将 `2026` 等起始年份转换为
`2026-2027`，保留行身份、学期及关联键的其他部分；不把历史 `term="1"` 自动合并到
`上学期`。学期数据对账须另行确认业务规则。

开发容器热加载源码不等于升级数据库。若 `summary`、`meta`、`course-results` 同时报
`operator does not exist: integer = character varying`，先只读检查实际列类型和
`alembic_version`，不要通过返回空数据或临时截取请求年份规避结构不匹配。
备份、目标 revision 升级及回滚要求见
[部署文档的数据库迁移策略](../operations/DEPLOY.md#数据库迁移策略)。

### 虚拟行处理

选课管理（selections）和选课结果（course-results）端点使用 LEFT JOIN 确保所有学生都出现在结果中：

- **有选课记录的学生**：正常显示选课信息，支持 PUT/DELETE 操作
- **无选课记录的学生**：构造 `id=0` 的虚拟行，`course_code` 显示为 "休学或其他"
- **有选课记录但 course_code 为空的学生**：显示为 "未选"（`selections.py` 仅把空串映射为
  “未选”；“未有选择”这一写法在当前源码中不存在）

仅 `id > 0` 的真实记录支持编辑和删除操作。

### 权限控制

- **公开模式**（Feature Flag `xbk_public_enabled` 为 true）：所有用户（含未登录访客）可查看数据，管理员可编辑
- **非公开模式**：仅 `admin` / `super_admin` 角色可访问；前端 `/xbk` 与 `/personal-programs` 对齐后端口径，关闭态允许管理员直接进入维护并展示状态条，非管理员显示“暂未开放”并提供返回 `/personal-programs` 入口
- **配置异常门控**：公开开关读取失败时前端展示错误态与重试入口，不伪装为“未开放”
- 修改操作（增删改、导入导出）始终需要管理员权限，公开开关切换仅限 `super_admin`
  （`frontend/src/pages/Xbk/index.tsx`、`backend/app/api/endpoints/xbk/_common.py:24-37`、`backend/app/api/endpoints/xbk/public_config.py:19-28`）。

---

## API 端点

完整路径、认证要求和请求合同统一维护在
[API 文档](../development/API.md) 的“选课系统”章节，本功能文档不再复制端点表。

当前接口按学生、课程、选课、分析、批量操作、公开配置和导入导出拆分。公开读取仍受
`xbk_public_enabled` 控制，所有写操作始终要求管理员权限；导入导出的业务语义见下节。

---

## Excel 导入导出

### 导入流程

1. **模板下载**：`GET /xbk/import/template?scope=students|courses|selections`，标准列名为“学年”；导入仍兼容旧“年份”和英文 `year` 别名
2. **预览导入**：上传 Excel 文件，服务端逐行验证，返回 `total_rows`、`valid_rows`/`invalid_rows`、`columns`、`preview`（最多 10 行）和 `errors`（最多 50 条）详情
3. **执行导入**：
   - Students：`ON CONFLICT (year, term, student_no) DO UPDATE`（冲突更新带 `WHERE` 身份核验）
   - Courses：`ON CONFLICT (year, term, course_code) DO UPDATE`
   - Selections：不直接 upsert，改为进入 `apply_selection_mutations(..., replace_existing=True)` 统一裁决
   - 支持 `skip_invalid` 参数跳过无效行（API 默认 `True`，前端默认勾选“跳过错误行”）

### 导入校验与交互约定

- 推荐 `.xlsx`；CSV 支持 UTF-8（含 BOM）和 GB18030。学号、课程代码按文本读取，保留文本前导零。真正的旧版 `.xls` 需要 `xlrd`；当前 `backend/requirements.txt` 未声明该依赖，缺引擎时返回 400“当前环境不支持旧版 .xls，请另存为 .xlsx 或 CSV 后导入”（`backend/app/api/endpoints/xbk/import_export.py:97-98`）。
- 文件中非空的学年、学期、年级优先；缺列或空单元格使用页面筛选对应的 `year` / `term` / `grade` 默认值。最终学年和学期必须有值，年级仍可选。四位起始年份（如 `2026`）会规范化为 `2026-2027`，不连续区间（如 `2026-2028`）拒绝。
- **年级冲突整份拒绝**：导入页面所选年级与文件中有效行的显式年级不一致时，预览和执行均返回 422 及其原始文件行号。跳过格式错误或父记录无效的行后，仍按原文件行判定。CSV 引号内含换行时报告记录起始行。课程资格按当前名册年级与课程开设范围判定。已存在的课程或选课若显式年级与库中快照冲突，同样整份返回 422。文件未填写年级时保留已有值。页面默认值用于补齐新记录的缺失年级。
- **新增课程必须提供“各班限报人数”**：缺列或单元格为空时整份 422（含行号与字段名），不再把空值折成 `0`。已存在课程未提供该列时保留库中原限额，upsert 不会把 quota 清零。`quota = 0` 仍表示“不开放报名”，容量校验以 `used > 0` 拒绝，未实现“0 = 不限”。
- 单文件最多 10 MiB，Excel 解压后最多 50 MiB；最多 50,000 数据行、100 列。拒绝重复/别名冲突表头、无表头数据列、缺失必要列和损坏文件；行校验包含连续学年格式、非负整数限额、字段长度及空字符。
- 预检与执行共用校验规则。只有当前文件、导入类型和默认值对应的最新预检成功且存在有效行，才允许提交。严格模式存在无效行时不能提交；跳过错误行模式仅写有效行。切换文件或默认值会重新预检，过期请求不得覆盖当前结果。
- 上传预检失败后保留可见错误，可移除文件或重选（包括同名文件）重试；提交期间锁定范围、关闭和重复提交，成功后刷新列表。
- 严格模式在写入前完成整份文件校验，数据库异常回滚。单文件自然键重复时整份拒绝（422），不再末行覆盖；开启“跳过错误行”也不能绕过。学生自然键是 `(year, term, student_no)`，学号必须在同一学期跨班级、跨年级唯一，班内序号不能直接作为学号。课程按学年/学期/代码、选课按学年/学期/学号/课程代码判断重复。
- 单文件只能包含一个学年/学期组合（应用默认值和学年规范化后判断），混合时期返回 422，防止 Excel 学年列误写多个时期；单一时期的文件非空值仍优先于页面默认值。
- 学生预检及执行都检查现存自然键（包含软删除记录）：姓名不同或双方非空年级不一致时整份拒绝 422。同一学生允许重复导入更新班级/性别并恢复软删除记录；更正姓名/年级需明确编辑原记录，不用批量导入替换身份。执行学生 upsert 时还在 `ON CONFLICT DO UPDATE WHERE` 内重新核对姓名与非空年级，按与 Python strip 一致的空白规范化兼容历史记录；冲突未返回记录即拒绝并回滚整份文件，包括此前已写行，`skip_invalid` 不绕过。新增/更新计数仍依据写前快照，合法同键并发下计数不是精确的 INSERT/UPDATE 分类。
- 手工 POST/PUT 与导入共享写入字段校验：去首尾空白、必填/长度/NUL、可选空值及非负整型限额（拒绝布尔、小数、非有限数和超出数据库整数范围的数值）。不对历史输出模型追加写入约束。
- 选课手工写入、预检及执行均检查同学年、同学期、未删除的学生和课程；手工缺失父实体保持 404，导入作为带行号的无效行（严格模式 422，跳过模式不写该行）。空课程/“未选”规范为“未选”，只需有效学生，不要求创建虚假课程。
- **课程只面向其开设年级**：`xbk_courses.grade` 为空表示全年级可选；非空时仅同年级学生可选，跨年级写入在手工、预检和执行三处一律拒绝（409 / 行级错误）。姓名与年级快照不是关联键，但年级范围是硬性业务规则，不再放行跨年级选课。
- preview 的父实体校验仍是分批查询快照；手工写入与 execute 已按上文 SHARE 锁协议等待后重验，并持锁至事务结束，不能再视为无并发删除保护。该保证不是外键，也不覆盖绕过协议的其他入口、旧代码或直接 SQL。自然键改号拒绝还是级联迁移仍须另定合同；未迁移或修复真实名册。

### 删除与统计边界

- 批量删除必须明确学年和学期；有班级筛选时禁止删除“全部”或“选课目录”，以免删除其他班级共享课程。前端禁止相关选项并解释原因，不自动改变用户选中的删除范围。
- 删除学生/课程时同步删除同年份、学期自然键关联的选课数据；年级快照过期不应遗漏关联行。批量清理也覆盖当前范围内的空选课或孤立记录。
- 班级身份使用 `(grade, class_name)`，跨年级同名班级不合并。年级与班级筛选从有效学生名册解析实际作用域；不存在的年级/班级组合不返回该年级课程。
- 课程统计以有效课程目录为主表，因此 0 人课程仍显示，已删除课程和孤立课程代码不进入真实课程行。课程容量与限额校验口径一致：实际限额在 `selection_rules._capacity_used` 中按 `(课程, 学生年级, 班级)` 分桶、每桶独立与 `quota` 比较，因此 `allowed_total` 按“每个真实存在的分桶各一份 quota”累计，而不是简单的 `quota × 课程所属年级班级数`。响应新增 `capacity_basis` 标明口径：`per_grade_class`（课程已设年级）、`unset_grade`（课程年级为空，按名册全部年级班级分桶）、`cross_grade`（存在跨年级选课，额外计入学生所在分桶）。指定班级时该年级 `class_count` 按筛选后有效名册去重班级数计算，单一班级筛选下为 1。摘要课程数与相同筛选下的真实课程统计行数保持一致。
- 涉及学生的统计以有效学生名册为准，排除已删除或无有效学生的选课记录。无选课记录为“休学/其他”，课程代码为空串或导入标记“未选”的记录均为“未选”；统计合并这两种存量表示，不迁移或改写业务数据。未选列表、分析明细与导出保持一致；跨学期不能互相抵消。
- 编辑触发唯一键冲突时返回 409。更换已有记录的年份、学期、学号或课程代码仍需谨慎：自然键变更尚无统一级联迁移合同，不应当作无损改号工具。

### 导出文本安全

所有 XBK XLSX 导出在保存前将字符串单元格显式保存为文本类型及文本格式，保留前导零、原始空白与内容，不加单引号或删改公式前缀；数字计数仍是数字，既有应用数据验证保留。覆盖基础数据表及学生选课表、班级/教师分发表。工作簿结构回读不等于 Microsoft Excel 实际打开验收；历史文件不自动重写。

选课表（course-selection）的课程目录与班级工作表启用**编辑保护密码**：密码来自
`settings.XBK_EXPORT_SHEET_PASSWORD`（环境变量同名），当前默认值与本批次导出模板保持一致；
仅防止误改、不构成文件加密。生产部署应在 `.env` 覆盖该环境变量并定期轮换。

### 导入模板与字段约定

- 学生名单、课程目录、学生选课结果分别通过 `/xbk/import/template` 下载对应模板；第一张 `template` 工作表只放可导入表头，第二张“示例与说明”工作表用于解释字段规则，不参与导入。
- 学年必须使用 `xxxx-xxxx` 格式，例如 `2026-2027`；学号和课程代码按文本处理，避免前导零或长数字被 Excel 转换。
- 为避免不同年级的自然键冲突，建议学号使用年级前缀（例如 `G1-101`、`G2-101`），课程代码使用年级前缀和两位课程号（例如 `G1-09`、`G2-09`）。
- 课程目录的“各班限报人数”兼容原始字段别名“限报人数”和“课程人数”，并要求为非负整数。
- 导入顺序固定为：学生名单 → 课程目录 → 学生选课结果；选课结果中的学生和课程自然键必须已经存在于同学年、同学期的父记录中。

## 导出格式

- 表格导出必须明确学年与学期；同一个规范学年同时用于数据筛选和标题，缺失时禁止提交，不静默代入默认值。导出中禁止重复提交、修改条件或关闭弹窗。
- 通用 `/xbk/export` 只输出真正的 xlsx（openpyxl OOXML 字节），文件名固定 `.xlsx`。曾经的 `format=xls` 只改扩展名、不改字节，会被 Excel 判为“文件格式与扩展名不符”，现明确返回 400“不支持 .xls 导出，请使用 xlsx”。
- 普通 `selections` / `course_results` 的 `data` 导出**当前筛选全集，不限当前分页**：从有效学生名册出发，按同学年、同学期、学号 LEFT JOIN 有效选课。无有效选课（含只有软删除选课）也有一行，课程代码为 `休学或其他`；已有选课的空课程代码显示 `未选`，显式 `未选` 保留，多选保留多行，不按学生去重。
- `data` 的学年、学期、年级与班级筛选作用于当前有效名册；搜索匹配当前学号、姓名、班级，不因选课快照姓名、课程或教师额外混入主表。两个 scope 的导出年级均取名册当前值，NULL/空串显示为空，不回退选课快照。
- 姓名字段有意保留差异：`selections` 已有选课用选课姓名快照，虚拟行用当前名册姓名；`course_results` 始终用当前名册姓名。`selections` 页面列表的已有选课仍展示快照年级，故行集合/筛选一致**不等于列表与导出每个字段完全相等**。
- 无有效学生名册的有效选课（含学生已软删除）单列于 `diagnostics`，不混入 `data`，也不删除数据库记录。诊断表按选课快照学年、学期、年级筛选，保留快照姓名及旧搜索口径：学号、课程代码、快照姓名；`course_results` 还匹配课程名、教师、地点。指定非空班级筛选时，诊断表为空，因为孤立选课不能归入有效名册班级。
- 有有效学生但课程缺失/软删除的选课仍在 `data`，保留原课程代码；`course_results` 的课程名称按既有逻辑回退为 `未选`，不误归为名册孤立诊断。
- **两 sheet 兼容提醒**：这两个 scope 始终输出 `data`、`diagnostics`，空表也保留各 scope 的稳定列头，并同样应用样式与文本安全处理。原先只读第一 sheet 获取孤立诊断的消费者必须改读 `diagnostics`；主表搜索与行集合也已调整，不能宣称完全向后兼容或把两个 sheet 合并后当作页面列表。
- 主表与诊断表分别查询，不承诺并发写入时二者来自同一数据库快照；大名册性能、Excel 实际打开及最终镜像/浏览器下载另行验收，结果见 [TEST_STATUS](../testing/TEST_STATUS.md)。
- **course-selection**（学生选课表）：按名册与课程目录生成待填写的空白选课表，含课程代码/限额校验；课程目录及班级表启用工作表编辑保护，仅课程代码填写区域解锁；标题学年直接由规范 `year` 解析，前端不再单独提交 `yearStart` / `yearEnd`（后端 `GET /xbk/export/{export_type}` 仍保留这两个可选 query 参数用于覆盖标题年份，`backend/app/api/endpoints/xbk/exports.py:27-28`）
- **distribution**（各班分发表）：按班级分布的选课统计
- **teacher-distribution**（教师分发表）：按教师分布的选课统计

使用 pandas + openpyxl 生成，含格式化（表头样式、自动筛选、列宽自适应、冻结窗格）。
补充（2026-10-20 核对）：`course-selection`、`distribution`、`teacher-distribution` 三个构建器
均为纯 openpyxl 实现（`backend/app/services/xbk/exports/`），只有通用 `/xbk/export` 数据导出
与导入模板使用 pandas `ExcelWriter`；分发表显式设置 `auto_filter.ref = None`，即不启用自动筛选。

---

## 前端页面

### 管理后台

- `/xbk` -- XBK 唯一页面入口（`frontend/src/App.tsx`，BasicLayout）。页面同时承担公开查看
  与管理操作：未开启公开开关时仅管理员可直接进入并显示“当前前台未开放，仅管理员可见与维护”状态条
  （`super_admin` 另展示“前往程序管理”按钮），管理员可直接在同页面执行编辑与导入导出
  （`canEdit = auth.isAdmin()`）。仓库中**不存在** `/admin/xbk` 路由，原先记为该路径的写法已更正。
- `/admin/personal-programs` -- 个人程序入口管理页（仅 `super_admin`），基于统一注册表控制各独立程序的前台开放开关并提示隐私边界。

**6 个 Tab 页签**：

| Tab | 标识 | 功能 |
|-----|------|------|
| 选课总表 | `course_results` | 三表联合视图，展示学生-课程-教师完整信息 |
| 学生名册 | `students` | 学生名单 CRUD |
| 课程目录 | `courses` | 课程目录 CRUD |
| 选课记录 | `selections` | 选课记录 CRUD，含虚拟行 |
| 未选课 | `unselected` | 查询存在空课程选课记录的学生 |
| 休学/其他 | `suspended` | 查询完全没有选课记录的学生 |

### 公开页面

- `/personal-programs` -- 个人程序统一目录页（基于 `frontend/src/features/personal-programs/registry.ts`，面向 1 → N 扩展；非公开状态下对 `admin` / `super_admin` 显示“仅管理员可见”入口）
- `/xbk` -- 公开选课查看页面（BasicLayout，需 Feature Flag `xbk_public_enabled` 开启；关闭时非管理员显示“暂未开放”，管理员可直接进入维护）

### 核心组件

**位置**：`frontend/src/pages/Xbk/`

| 文件 | 说明 |
|------|------|
| `index.tsx` | 主页面，Tab 切换、筛选栏、数据表格、工具栏 |
| `types.ts` | TypeScript 类型定义 |
| `academicYear.ts` | 学年工具：当前学年推导、`YYYY-YYYY` 校验 |
| `className.ts` | 班级名称格式化工具（如 "高一(1)班"） |
| `components/XbkEditModal.tsx` | 新增/编辑弹窗（学生、课程、选课通用） |
| `components/XbkImportModal.tsx` | Excel 导入弹窗（预览 + 执行） |
| `components/XbkCourseSelectionWorkbookModal.tsx` | R3 全班统一选课工作簿上传（预览 + 确认） |
| `components/XbkExportModal.tsx` | Excel 导出弹窗（格式选择） |
| `components/XbkDeleteModal.tsx` | 批量删除弹窗 |
| `components/XbkAnalysisModal.tsx` | 数据分析弹窗（汇总 + 图表） |
| `hooks/useXbkFilters.ts` | 筛选状态管理 Hook |
| `hooks/useXbkPagination.ts` | 分页状态管理 Hook |

**服务层**：
- `frontend/src/services/xbk/data.ts` -- 数据 CRUD、导入导出与 R3 工作簿 API 封装
- `frontend/src/services/xbk/publicConfig.ts` -- 公开配置 API
- `frontend/src/services/xbk/index.ts` -- 统一导出入口

---

## 使用场景

### 场景 1：新学期选课准备

1. 管理员在管理后台切换到目标学年和学期
2. 导入学生名单（下载模板 -> 填写 -> 预览 -> 执行导入）
3. 导入课程目录（同上流程）
4. 设置 XBK 公开开关（可选，控制学生端是否可见）

### 场景 2：录入选课结果

1. 管理员在「选课记录」Tab 中逐条新增学生选课记录
2. 或通过 Excel 批量导入选课结果
3. 在「选课总表」Tab 中查看完整的学生-课程-教师映射

### 场景 3：分析选课数据

1. 打开数据分析弹窗，查看汇总统计（总人数、已选、未选、休学）
2. 查看课程分布：每门课的选课人数 vs 限额 vs 允许总人数
3. 查看班级分布：各班学生人数统计
4. 导出 Excel 报表（选课表 / 班级分发表 / 教师分发表）

### 场景 4：数据清理

1. 使用批量删除功能，按 scope（all/students/courses/selections）清理指定学年、学期的数据；
   该接口为物理删除，**不可通过 `is_deleted` 恢复**，执行前须备份
2. 单条删除仅做软删除（`is_deleted=True`），数据可恢复

---

## 相关文件

### 后端

- `backend/app/api/endpoints/xbk/__init__.py` -- 路由注册
- `backend/app/api/endpoints/xbk/_common.py` -- 共享依赖（权限校验、通用过滤）
- `backend/app/api/endpoints/xbk/students.py` -- 学生 CRUD
- `backend/app/api/endpoints/xbk/courses.py` -- 课程 CRUD
- `backend/app/api/endpoints/xbk/selections.py` -- 选课 CRUD + 选课结果查询
- `backend/app/api/endpoints/xbk/analysis.py` -- 数据分析端点
- `backend/app/api/endpoints/xbk/bulk_ops.py` -- 批量删除 + 元数据
- `backend/app/api/endpoints/xbk/public_config.py` -- 公开配置端点
- `backend/app/api/endpoints/xbk/import_export.py` -- 导入导出端点
- `backend/app/api/endpoints/xbk/_import_parsing.py` -- CSV/Excel 解析与表头/容量校验 helper
- `backend/app/api/endpoints/xbk/import_templates.py` -- 导入模板生成
- `backend/app/api/endpoints/xbk/course_selection_workbook.py` -- R3 工作簿 preview/confirm 端点
- `backend/app/api/endpoints/xbk/exports.py` -- 多表汇总导出端点
- `backend/app/models/xbk/` -- 数据模型
- `backend/app/schemas/xbk/` -- Pydantic schemas
- `backend/app/services/xbk/` -- 业务逻辑服务
- `backend/app/services/xbk/exports/` -- Excel 导出构建器
- `scripts/xbk/` -- 种子、导入样例、smoke 与历史重复数据审计/裁决脚本（详见 `scripts/xbk/README.md`）

### 前端

- `frontend/src/pages/Xbk/index.tsx` -- 管理主页
- `frontend/src/pages/Xbk/types.ts` -- 类型定义
- `frontend/src/pages/Xbk/components/` -- UI 组件
- `frontend/src/pages/Xbk/hooks/` -- 自定义 Hooks
- `frontend/src/services/xbk/data.ts` -- API 服务
- `frontend/src/services/xbk/publicConfig.ts` -- 公开配置 API

### 测试

- `backend/tests/xbk/test_xbk_students.py`
- `backend/tests/xbk/test_xbk_courses.py`
- `backend/tests/xbk/test_xbk_selections.py`
- `backend/tests/xbk/test_xbk_structure.py`
- `backend/tests/xbk/test_xbk_import_export_rules.py`
- `backend/tests/xbk/test_xbk_active_selection_migration_isolated.py` / `..._pg.py` -- R4 唯一索引迁移（隔离/PG）
- `backend/tests/xbk/test_xbk_duplicate_tool_decision_logic.py` -- 历史重复数据裁决脚本逻辑
- `backend/tests/xbk/test_course_selection_workbook_*.py` -- R3 工作簿解析、HTTP、并发与隔离应用
- `backend/tests/xbk/test_r4_import_restore_transaction.py` -- 导入恢复事务（SQLite 故障模型）

---

## 最佳实践

1. **先导学生再导课程**：选课导入依赖学生和课程已存在，先确保基础数据完整
2. **使用模板导入**：下载模板后填写，避免列名不匹配导致的导入错误
3. **预览后再执行**：导入前先预览，确认数据无误后再执行正式导入
4. **定期数据清理**：利用批量删除功能清理过期数据，注意必须指定学年和学期
5. **公开开关谨慎使用**：确认数据准备完毕后再开启 Feature Flag，避免学生看到不完整数据
6. **关注休学学生**：选课分析中 `suspended_count` 和 `unselected_count` 含义不同，休学学生（无任何选课记录）需要单独关注

---

## 相关文档

- [API 参考](../development/API.md)

### 文本导出的 XML writer 兼容边界

所有当前 XBK 导出须在填充工作表完成后执行 `force_text_cells` 或 `force_text_workbook`，数值统计保持数值。含 CR 的工作簿仅在该实例的 `save` 路径增加 ZIP XML 适配，将原始 CR 写为字符引用，避免无 lxml 时 CR/CRLF 在回读中归一成 LF；不修改全局 openpyxl writer。该保证限合法 XML/Excel 长度内文本，不承诺非法控制字符、write-only 工作簿或绕过实例直接调用底层保存函数。含 CR 会增加一次内存缓冲与重压缩，大名册峰值内存/耗时及真实 Excel 打开仍需验收。

### 批量调班边界（2026-10-31）

现有学生名册支持单行编辑和按合同导入更新。本批真实名册没有多选与批量调班动作，定向源码亦无该流程；原验收清单6.6按 XBK-01 保留功能缺口，不以批量导入更新班级冒充已实现该操作。

---

## 2026-12-08 个人程序与 XBK 重构补充（`feat/personal-programs-refactor`，本地分支待合入与迁移部署）

> **部署与迁移状态声明**：本节记录本工作树源码实现，**迁移 `20261208_0001_xbk_status_and_selection_unique` 尚未在生产数据库执行**，合入并发布时须按标准迁移流程先执行 Alembic 升级。

### A1. 学籍状态解耦与退课重选约束修复

- 新增候选迁移 `backend/alembic/versions/20261208_0001_xbk_status_and_selection_unique.py`（`down_revision = "20261206_0001"`）：
  1. 删除阻断退课后重选旧课的四列非部分唯一约束 `uq_xbk_selections_year_term_student_no_course_code`（同人同学期单条活跃选课继续由部分唯一索引 `uq_xbk_selections_active_period_student` 保障）；
  2. 为 `xbk_students` 增加 `status VARCHAR(20) NOT NULL DEFAULT 'active'` 及 CHECK 约束 `('active', 'suspended', 'exempt')`。
- “未选”（`status = 'active'` 且无非空有效选课）与“休学/免修”（`status IN ('suspended', 'exempt')`）彻底解耦：不再以“是否缺少选课行”推算休学，学生列表支持 `"状态"` 列（在读/休学/免修）；变更为休学或免修时自动级联软删除该学期原有效选课，改名同步更新活跃选课展示姓名，休学/免修学生不可直接分配课程（返回 `409`）。
- 修复导出精确 `class_name` 匹配（避免 `1班` 误命中 `11班`）及 `grade IS NULL` 全年级适用课程在年级筛选下的统计/列表可见性。

### A2. 分级公开访问与教职工只读开放

- `xbk_public_enabled` 与 `/api/v1/xbk/public-config` 扩展 `public_mode: "self_lookup" | "full_roster"`（默认 `"self_lookup"`）：
  - **`self_lookup`（推荐默认）**：未登录访客与学生仅可查看不含学生 PII 的课程目录/汇总统计，或通过 `POST /api/v1/xbk/public/lookup`（精确核对 `year + term + student_no + name`，双层滑窗限流防枚举）与 `GET /api/v1/xbk/public/my-selection` 查询本人选课结果；全校名册与明细端点返回 `403`。
  - **`full_roster`**：需超级管理员显式在 `/admin/personal-programs` 切换并确认风险提示，方允许匿名只读浏览全部名册与总表。
- 已认证 `teacher` 角色（`STAFF_ROLES`）在前台关闭（`enabled = false`）时也可进入只读工作台与统计分析视图；导入/导出/增删改及教务批量操作仍要求管理员权限（`require_admin`）。

### R3 v2 范围工作簿与教务高阶 API

- 选课工作簿导出升级为 v2（兼容 v1 导入解析）：`_xbk_meta` 记录 `scope_grade` 与 `scope_class`，支持按年级/班级范围导出与同范围直接回导校对，班级表课程目录带年级适用标记，预览阶段校验学生与所选课程年级匹配；`/xbk/course-selection-workbook/{preview,confirm}` 请求体预算统一调整为 12 MiB（`STANDARD_IMPORT_BUDGET`）。
- 新增教务高级接口：按学号选课/调课（`PUT /xbk/data/selections/by-student`）、批量选课/原子对调/按课改选/自动分配（`POST /xbk/data/selections/batch`）、批量转班与容量冲突裁决（`POST /xbk/data/students/batch-transfer`）、跨学期复制与自动升年级（`POST /xbk/data/periods/clone`）以及班级 × 课程容量热力矩阵（`GET /xbk/analysis/capacity-matrix`）。

### 前端工作台与个人程序改造

- **个人程序（`PERSONAL_PROGRAMS` 注册表）**：`/personal-programs` 与 `EntrySearch` 统一按实时开关与角色过滤，`/admin/personal-programs` 支持骨架屏、导航隐藏联动提示与 `self_lookup`/`full_roster` 模式切换，`useAuth` 仅在同浏览器存在 `settled` 会话标记时于个人程序子路径探测会话。
- **XBK C1 玉露清岚工作台**：主页面重构为门控壳层（`Xbk/index.tsx`）、公共自助查课视图（`XbkPublicLookupView`）与管理工作台（`XbkWorkbench` + `useXbkFilters` URL 双向同步 + TanStack Query `keepPreviousData`）；原分析弹窗改为内联工作区页签（`XbkAnalyticsView` + 懒加载 `XbkAnalyticsCharts` ECharts SVG 与容量热力矩阵）；工具栏收敛为“导入 / 导出 / 教务工具”分组菜单并新增多选批量选课/转班/学期复制操作（`XbkBatchOpsModal`）。
