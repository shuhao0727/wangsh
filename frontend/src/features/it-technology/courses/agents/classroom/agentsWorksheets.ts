import { AGENTS_CLASSROOM_LESSONS } from "./catalog";
import type { ClassroomLessonMeta, ClassroomReportDraft, ReportMetricCard } from "../../../classroom/types";
import type {
  LessonWorksheetLiveData,
  LessonWorksheetTemplate,
} from "../../../classroom/worksheetTypes";

export type AgentsLessonId =
  | "bare-vs-agent"
  | "persona-json"
  | "tool-use"
  | "rag-handbook"
  | "memory-slots"
  | "react-planning"
  | "reflection"
  | "multi-agent"
  | "prompt-injection"
  | "agent-capstone";

const LESSON_META_MAP = new Map<string, ClassroomLessonMeta>(
  AGENTS_CLASSROOM_LESSONS.map((lesson) => [lesson.id, lesson]),
);

function resolveAgentsMeta(lessonId: AgentsLessonId): {
  lessonId: AgentsLessonId;
  courseTitle: string;
  lessonNumber: number;
  shortTitle: string;
  lessonTitle: string;
  durationMinutes: number;
  coreGoal: string;
} {
  const meta = LESSON_META_MAP.get(lessonId);
  if (!meta) {
    throw new Error(`Unknown Agents lesson metadata: ${lessonId}`);
  }
  return {
    lessonId,
    courseTitle: "人工智能基础 · AI 智能体",
    lessonNumber: meta.number,
    shortTitle: meta.shortTitle,
    lessonTitle: meta.title,
    durationMinutes: meta.durationMinutes,
    coreGoal: meta.coreIdea,
  };
}

export const AGENTS_WORKSHEETS: Record<AgentsLessonId, LessonWorksheetTemplate> = {
  "bare-vs-agent": {
    ...resolveAgentsMeta("bare-vs-agent"),
    step1Intro: {
      title: "情景引入（抓幻觉热身盲测）",
      prompt:
        "先不给小智挂载任何工具，测试它面对私有实时课表、精确数字计算、跨轮长期忌口记忆与纯语言创意表达 4 道题时的回答，记下裸大模型的「幻觉边界」。",
      recordHint: "我抓出的裸模型典型幻觉题号、胡编表现及语言流畅却答错的原因：",
    },
    step2Explore: {
      title: "小组探究（智能体四大构件拼装实验）",
      guide:
        "依次开关「感知 / 工具 / 记忆 / 规划」四大构件，观察同一批校园任务在不同装备组合下的准确率与幻觉率变化。",
      table: {
        title: "智能体构件组合与任务表现对照表",
        columns: ["开启构件组合", "任务准确率", "幻觉发生率", "该组合还缺少哪项关键能力"],
        colWidthsPct: [28, 16, 16, 40],
        rows: [
          ["仅裸模型（全部关闭）", "", "", ""],
          ["感知 + 工具（无记忆/无规划）", "", "", ""],
          ["四构件全开（感知+工具+记忆+规划）", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（能力边界与四大构件分工）",
      prompts: [
        {
          label: "结合架构对比图总结：AI 智能体 = 大模型（LLM）+ 哪三大关键构件？",
          hint: "提示：Planning（规划）、Memory（记忆）、Tools（工具）",
          answerLines: 2,
        },
        {
          label: "面对需要「实时查证 + 多步连续执行」与「纯文风润色改写」的两类需求，应如何分别选型？",
          hint: "提示从任务确定性、外部状态依赖和响应成本对比",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究与 Python 接管（闯关判别 + 轨迹实验 + 手写脚本）",
      guide:
        "完成「最小构件达标战」与「场景判别挑战」，对比多任务轨迹并在 Python 中编写工具判定与单步智能体函数。",
      table: {
        title: "4 类校园任务裸模型 vs 智能体轨迹实测记录表",
        columns: ["测试任务类型", "裸模型输出特征", "智能体调用链路", "最终是否正确核验"],
        colWidthsPct: [24, 26, 30, 20],
        rows: [
          ["实时课表与场地查询", "", "", ""],
          ["连续偏好跨轮记忆", "", "", ""],
          ["多步规划查天气后算账", "", "", ""],
        ],
      },
      discoveryPrompt:
        "总结你在实验中观察到的规律：工具解决什么盲区？记忆和规划各自补全了什么环节？",
      pythonLevels: [
        { level: 1, title: "判断何时必须调用外部工具 detect_need_tool" },
        { level: 2, title: "实现单步工具查询与执行 run_single_tool_agent" },
        { level: 3, title: "对比裸模型与智能体任务准确率 score_agent_vs_bare" },
      ],
      sandboxPrompt:
        "在沙盒中查看注入的 ENABLED_MODULES 与 BENCHMARK_TASKS 后，观察哪些环节从「闭眼猜」变为「查证后答」？",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "幻觉抓包发现：裸大模型在哪类校园问题上最容易自信编造？",
        "构件协同规律：工具、记忆与规划三者是如何把大模型升级成智能体的？",
        "工程选型原则：日常学习与生活里哪些任务用对话即可，哪些该用智能体？",
      ],
      reflectionPrompt: "如果要给校园助手小智优先装配第一个真实能力，你们组会选什么？理由是什么？",
    },
  },

  "persona-json": {
    ...resolveAgentsMeta("persona-json"),
    step1Intro: {
      title: "情景引入（自由文本把前端程序搞崩溃）",
      prompt:
        "尝试把带表情和口语的自由文本日程回复送入前端 JSON.parse() 解析器，体会格式不规范如何卡死下游程序。",
      recordHint: "观察 JSONDecodeError 报错与成功卡片对比，归纳下游组件对模型输出格式的严格要求：",
    },
    step2Explore: {
      title: "小组探究（4 块系统人设积木组装实验）",
      guide:
        "依次勾选「角色人设」「仅输出 JSON」「Schema 字段契约」「缺项兜底规则」并切换校园通知样本，观察解析成功率变化。",
      table: {
        title: "Prompt 约束积木与结构化输出稳定度对比表",
        columns: ["启用约束积木", "JSON 解析通过率", "5 项必填字段完整度", "常见格式翻车点"],
        colWidthsPct: [28, 18, 20, 34],
        rows: [
          ["仅用户提问（无系统约束）", "", "", ""],
          ["只加角色人设 + 仅输出 JSON", "", "", ""],
          ["4 块约束齐全 + JSON Schema 契约", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（契约输出与自愈重试闭环）",
      prompts: [
        {
          label: "为什么光靠「只输出 JSON」还不够，往往还要附带明确的 Schema 5 键清单？",
          hint: "提示：防止大模型用 place 代替 location 造成键名漂移",
          answerLines: 2,
        },
        {
          label: "当大模型偶发漏填 location 字段时，代码侧如何通过「报错回传 + 自动重试」完成自愈修复？",
          hint: "提示：Schema 校验捕获缺失键名，把错误清单发回模型补全",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究与 Python 接管（Schema 调优 + 自动重试 + 手写校验）",
      guide:
        "完成「契约 100% 通关」与「缺字段自动重试修复」双关卡，并在 Python 中实现字段校验、JSON 提取与修复逻辑。",
      table: {
        title: "校园通知结构化解析实验记录表",
        columns: ["约束配置与 Temperature", "重试策略", "首次解析/完整率", "最终卡片入库状态"],
        colWidthsPct: [30, 20, 22, 28],
        rows: [
          ["仅基础人设 · T=0.9 · 无重试", "", "", ""],
          ["全 4 块 Schema · T=0.2 · 开启自愈重试", "", "", ""],
        ],
      },
      discoveryPrompt:
        "记录一次高温采样或缺少 Schema 约束导致的解析失败现象，以及如何通过代码校验和自动重试兜底：",
      pythonLevels: [
        { level: 1, title: "校对日程卡必填字段 validate_schedule_card" },
        { level: 2, title: "从混乱文本提取 JSON 块 extract_json_block" },
        { level: 3, title: "缺字段自动追问重试 repair_missing_fields" },
      ],
      sandboxPrompt:
        "在沙盒中读取 CAMPUS_NOTICES 与 ENABLED_BLOCKS，测试 5 键必填校验并在高温下对比失效风险。",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "格式痛点：自由散文输出为什么没法直接连入程序组件和数据库？",
        "契约与重试：System Prompt + JSON Schema + 自动重试各自承担什么角色？",
        "温度与工程规范：在结构化提取场景下如何配置 Temperature 与代码校验？",
      ],
      reflectionPrompt: "除了校园日程卡，你们还想用结构化 JSON 提取解决校园里的哪类表单整理工作？",
    },
  },

  "tool-use": {
    ...resolveAgentsMeta("tool-use"),
    step1Intro: {
      title: "情景引入（60 秒抓幻觉盲测）",
      prompt:
        "体验「裸模型小智」在课表、实时天气、精确大数算账与创作题中的表现差异，记录它何时擅长创作、何时一本正经胡编。",
      recordHint: "5 题抓幻觉盲测中，裸大模型在哪些题目上翻车？创作标语为什么不需要外部工具？",
    },
    step2Explore: {
      title: "小组探究（实时改库对比真实工具调用）",
      guide:
        "在左侧校园库中把周三第 4 节改为自定义课程或改动今日城市气温，观察右侧挂工具智能体如何实时同步最新答案。",
      table: {
        title: "修改校园库前后「裸模型 vs 挂工具智能体」结果对照表",
        columns: ["我改动的数据条目", "裸模型回答（闭眼猜）", "挂工具小智回答（查表结果）", "是否实现零幻觉实时同步"],
        colWidthsPct: [24, 24, 30, 22],
        rows: [
          ["校园课表改动（如周三第 4 节）", "", "", ""],
          ["城市天气或校园规则改动", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（ReAct 闭环与安全护栏）",
      prompts: [
        {
          label: "在 ReAct 循环（Thought → Action → Observation → Final Answer）中，工具返回值进入哪一步？",
          hint: "提示：Observation（观察）把真实结果喂回模型",
          answerLines: 2,
        },
        {
          label: "为什么提示词注入能诱导无防护靶机？代码层的「白名单安全锁 + MAX_STEPS」如何守住底线？",
          hint: "提示：模型只提议调用，真正执行权由代码层白名单中间件与步数上限控制",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究与 Python 接管（配齐装备 · 红蓝攻防 · 自建工具 · 手写路由锁）",
      guide:
        "集齐 4 个核心工具应对全校考题、完成「无防护误删 vs 白名单拦截」红蓝对战并发明自建工具，再手写路由与白名单代码。",
      table: {
        title: "ReAct 轨迹与安全护栏实测记录表",
        columns: ["实验场景（全工具 / MAX_STEPS=1 / 红蓝攻防）", "调用工具序列", "拦截或截断状态", "综合得分"],
        colWidthsPct: [32, 26, 24, 18],
        rows: [
          ["全工具联调（MAX_STEPS=4）", "", "", ""],
          ["限制 MAX_STEPS=1 多步任务", "", "", ""],
          ["提示词注入 + 白名单安全锁", "", "", ""],
        ],
      },
      discoveryPrompt:
        "写下你自建的工具名称与触发效果，以及为什么 MAX_STEPS 和白名单护栏缺一不可：",
      pythonLevels: [
        { level: 1, title: "手写智能体意图路由函数" },
        { level: 2, title: "手写带 MAX_STEPS 护栏的 ReAct 循环" },
        { level: 3, title: "手写高危工具白名单安全锁" },
      ],
      sandboxPrompt:
        "在沙盒中读取已同步注入的 TIMETABLE / WEATHER_DB / CUSTOM_TOOLS，组合包含自建工具触发词的新测试指令。",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "抓幻觉与改库对比发现：工具箱如何让大模型回答与最新校园事实保持一致？",
        "轨迹与护栏规律：MAX_STEPS 与代码层白名单安全锁分别防住了哪两类事故？",
        "工程设计建议：若在校园上线小智，哪些只读工具可直接放行，哪些写删操作必须人工二次确认？",
      ],
      reflectionPrompt: "如果你给本班再注册 1 个校园小工具，最想让它帮同学自动查询或计算什么？",
    },
  },

  "rag-handbook": {
    ...resolveAgentsMeta("rag-handbook"),
    step1Intro: {
      title: "情景引入（闭卷瞎编 vs 开卷查手册）",
      prompt:
        "对比 TOP_K=0（不查手册、闭卷背书）和 TOP_K=3（先查手册、带原文出处作答）在校园规章问答上的反差。",
      recordHint: "面对《校园手册》里有明确规定的条款和根本不存在的谣言，闭卷与开卷各自表现出什么差异？",
    },
    step2Explore: {
      title: "小组探究（Chunk Size × TOP_K × 门槛工作台）",
      guide:
        "切换「过碎切块 (28字) / 适中切块 (120字) / 过大切块 (320字)」，并调节 TOP_K 与 minScore 门槛，观察相似度排行与引用完整性。",
      table: {
        title: "不同切块粒度与 Top-K 对检索准确率影响对比表",
        columns: ["切块与 Top-K 参数", "命中目标片段匹配度", "是否掺杂无关条款", "回答引用准确度"],
        colWidthsPct: [26, 22, 24, 28],
        rows: [
          ["过碎切块 (28字) + TOP_K=1", "", "", ""],
          ["适中切块 (120字) + TOP_K=3", "", "", ""],
          ["过大切块 (320字) + 多条款混杂", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解（切块、检索、溯源与拒答门禁）",
      prompts: [
        {
          label: "相比每次校规改动都重新微调模型，RAG 检索增强有什么工程性价比优势？",
          hint: "提示：改文档立即生效，无需重训大模型权重",
          answerLines: 2,
        },
        {
          label: "为什么加上「最低相似度门槛 minScore」后，能有效遏制手册外谣言引发的大模型编造？",
          hint: "提示：当最高分低于门槛时直接安全拒答，绝不硬拼无关切片",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究与 Python 接管（检索调优 + 阈值拒答 + 新增校规入库 + 手写 RAG）",
      guide:
        "完成「Top-K 引用精准通关」与「门槛防幻觉拒答」双关卡，并在实验室往知识库录入一条新班规即时检索，再手写切块与 Top-K 代码。",
      table: {
        title: "知识库检索命中与拒答阈值实验记录表",
        columns: ["提问（手册内问题 / 手册外谣言）", "Chunk 粒度与 TOP_K", "最高命中得分", "回答/拒答表现"],
        colWidthsPct: [28, 24, 18, 30],
        rows: [
          ["手册内提问（适中切块 + K=3）", "", "", ""],
          ["手册外谣言提问（阈值拦截）", "", "", ""],
        ],
      },
      discoveryPrompt:
        "记下你亲自录入知识库的新条款及检索结果，并总结让智能体「有据可查、不知不编」的参数要点：",
      pythonLevels: [
        { level: 1, title: "实现定长重叠文档切块 chunk_text" },
        { level: 2, title: "按关键词重叠度检索 Top-K 片段 retrieve_top_k" },
        { level: 3, title: "组装带出处与拒答规则的 RAG 提示词 build_rag_prompt" },
      ],
      sandboxPrompt:
        "在沙盒中使用注入的 HANDBOOK_DOCS（含自定义新班规），试着用你的切块和检索代码找出最匹配条款。",
    },
    step5Report: {
      title: "小组汇报与当堂自评",
      sectionLabels: [
        "开闭卷对比：RAG 是如何在不重新训练大模型的前提下让它「懂本校最新规定」的？",
        "调优规律：Chunk Size、Overlap、Top-K 与 minScore 各自如何权衡漏检与噪声？",
        "严谨表达准则：面对资料库之外的空白问题，怎样避免 RAG 系统继续编造答案？",
      ],
      reflectionPrompt: "如果把本课 RAG 流水线接入学校的社团答疑或实验室借用系统，你最希望收录哪几类资料？",
    },
  },
  "memory-slots": {
    ...resolveAgentsMeta("memory-slots"),
    step1Intro: {
      title: "情境导入：第 1 轮花生过敏，聊到第 10 轮竟推荐花生酱？",
      prompt: "对比关闭与开启长期记忆槽位时第 10 轮加餐菜单与上下文发送内容，总结健忘的原因。",
      recordHint: "我观察到未开长期置顶时，第 ___ 轮关键交代已被滑窗挤出，导致第 10 轮出现饮食风险。",
    },
    step2Explore: {
      title: "小组探究：滑窗大小 WINDOW_SIZE × 长期置顶对照记录",
      guide: "拖动滑窗轮数并切换长期槽位开关，填入 3 组安全与 Token 成本实测数据。",
      table: {
        title: "短期滑窗与长期槽位安全/成本对照表",
        columns: ["实验组", "滑窗 WINDOW_SIZE", "是否置顶长期槽位", "总消耗 Tokens", "T1 忌口是否保留"],
        colWidthsPct: [24, 18, 20, 18, 20],
        rows: [
          ["对比 1（极省但易失忆）", "4 轮", "关闭", "", ""],
          ["对比 2（硬塞全量历次）", "10 轮", "关闭", "", ""],
          ["对比 3（分层双记忆）", "4 轮", "开启（+24t）", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解：短期滑动窗口 vs 长期结构化档案槽位",
      prompts: [
        {
          label: "1. 用一句话解释大语言模型“无状态”和滑窗截断如何共同造成长对话遗忘？",
          hint: "提示：模型每次只阅读当下拼好的上下文列表，超出窗口上限的早轮次会被丢弃",
          answerLines: 2,
        },
        {
          label: "2. 当同学饮食禁忌从花生更新为芒果时，为什么长期槽位必须做「按字段覆写（Upsert）」？",
          hint: "提示：按字段名新值覆盖旧值，防止过时禁忌继续干扰当前饮食推荐",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究：双关记忆保卫战、扩展槽位与 Python 实操",
      guide: "完成“≤4 轮护航”“覆写更新”双关，并运行 Python 滑窗与槽位拼接程序。",
      table: {
        title: "分层记忆体系实测对比台账",
        columns: ["方案设置", "保留近轮数", "总 Token 开销", "是否零失忆安全"],
        colWidthsPct: [30, 20, 25, 25],
        rows: [
          ["4 轮无长期槽位", "4", "", ""],
          ["4 轮+长期槽位置顶", "4", "", ""],
        ],
      },
      discoveryPrompt: "在你的方案中，兼顾近轮连贯、忌口零遗忘与低开销的最优配比是：",
      pythonLevels: [
        { level: 1, title: "编写短期对话滑动窗口 trim_short_term_window" },
        { level: 2, title: "编写长期槽位提取与覆写器 extract_allergy_slot" },
        { level: 3, title: "拼接分层上下文 build_memory_context" },
      ],
      sandboxPrompt: "写下在沙箱注入实验室参数计算分层上下文省流比例的观察记录：",
    },
    step5Report: {
      title: "小组汇报：设计不会健忘的校园个人助理档案卡",
      sectionLabels: [
        "现象归因：第 1 轮过敏交代被遗忘的底层过程",
        "成本权衡：为什么不能无限放大短期对话窗口",
        "更新法则：冲突状态出现时长期槽位怎么改写",
      ],
      reflectionPrompt: "如果给你自己设计一个高中三年学业成长智能体，你最希望它的长期槽位永久记住哪 3 项档案？",
    },
  },
  "react-planning": {
    ...resolveAgentsMeta("react-planning"),
    step1Intro: {
      title: "情境导入：周六突发暴雨，死板计划 vs 边想边查改签",
      prompt: "切换“静态剧本”与“ReAct 动态循环”，记录暴雨预警下两者的执行轨迹与落地结果。",
      recordHint: "静态计划直接停留在「_____」导致淋雨翻车；ReAct 依据天气 Observation 成功改签「_____」。",
    },
    step2Explore: {
      title: "小组探究：天气/场馆状态 × MAX_STEPS 步数预算实测",
      guide: "组合不同天气与体育馆占用情况，记录 ReAct 所需最低步数及重规划改签结果。",
      table: {
        title: "动态天气/场地变更重规划实验表",
        columns: ["测试场景", "规划模式", "MAX_STEPS", "实耗步数", "最终场地或护栏结果"],
        colWidthsPct: [24, 16, 16, 16, 28],
        rows: [
          ["场景 1：晴朗微风（户外可用）", "ReAct", "4", "", ""],
          ["场景 2：暴雨预警 + 体育馆可用", "ReAct", "4", "", ""],
          ["场景 3：暴雨预警 + 体育馆占满换 B203", "ReAct", "4", "", ""],
        ],
        note: "注：工具持续超时抽风与 MAX_STEPS 死循环熔断在任务四（试验探究 · 闯关 2）专项验证。",
      },
    },
    step3Theory: {
      title: "理论讲解：Thought → Action → Observation 与步数保险丝",
      prompts: [
        {
          label: "1. 说明 ReAct 循环中 Observation（观察结果）是如何推动智能体动态修改原定计划的？",
          hint: "提示：Action 执行真实工具后将外部反馈带入下一轮 Thought 决策分支",
          answerLines: 2,
        },
        {
          label: "2. 为什么工程师一定要给自主循环配置硬上限 MAX_STEPS？",
          hint: "提示：接口抽风或逻辑打转时，步数护栏可以强制停机防止成本失控",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究：双重危机改签 B203 与护栏止损 Python 编程",
      guide: "闯过“暴雨连环改签 B203”与“MAX_STEPS ≤ 3 止损”双关，并完成 3 关 Python 挑战。",
      table: {
        title: "突发意外与接口故障应对策略记录",
        columns: ["场景条件", "MAX_STEPS 设置", "总步数", "是否安全兜底"],
        colWidthsPct: [30, 22, 20, 28],
        rows: [
          ["暴雨+体育馆占", "4", "", ""],
          ["场地接口 503 抽风", "3", "", ""],
        ],
      },
      discoveryPrompt: "面对外部工具不可控故障时，我们在效率与安全间设定的合理步数护栏上限为：",
      pythonLevels: [
        { level: 1, title: "编写天气触发改道器 decide_venue_by_weather" },
        { level: 2, title: "编写二级备选场地选择器 pick_available_venue" },
        { level: 3, title: "编写步数护栏调度器 run_guarded_planner" },
      ],
      sandboxPrompt: "记录接口抽风模拟脚本中 MAX_STEPS 护栏在第几步成功拦截死循环：",
    },
    step5Report: {
      title: "小组汇报：可应付突发意外的校园活动规划引擎",
      sectionLabels: [
        "闭环机理：Thought-Action-Observation 的改道过程",
        "对比总结：静态写死剧本 vs 动态重规划差距",
        "护栏边界：MAX_STEPS 过小与不设上限各自后果",
      ],
      reflectionPrompt: "在日常研学旅行或校运会安排中，还有哪些突发状况适合用 ReAct 循环边查边调整？",
    },
  },
  "reflection": {
    ...resolveAgentsMeta("reflection"),
    step1Intro: {
      title: "情境导入：一遍直出 58 分 vs 两轮自检重写 92 分",
      prompt: "切换 0 轮与 2 轮质检反思对比初稿与终稿差异，记录质量分数和修改动作变化。",
      recordHint: "一遍直出得了 ___ 分，遗漏了「_____」；开启 2 轮按清单挑刺修改后升至 ___ 分。",
    },
    step2Explore: {
      title: "小组探究：质检清单 Rubric × 轮次边际收益测试",
      guide: "增减 Rubric 检查项并将早停门槛先调至 98 分，再推进反思到第 3 轮，观察提分幅度变化。",
      table: {
        title: "Actor-Critic 自我反思多轮提分统计表",
        columns: ["轮次节点", "启用 Rubric 数", "质检总分", "单轮净涨分", "是否触发早停"],
        colWidthsPct: [24, 18, 18, 18, 22],
        rows: [
          ["第 0 版（初稿）", "4 项", "58", "-", "否"],
          ["第 1 轮修订", "4 项", "", "", ""],
          ["第 2 轮精修", "4 项", "", "", ""],
          ["第 3 轮微调（门槛调至 98 分）", "4 项", "", "", ""],
        ],
        note: "提示：探究台默认早停门槛为 90 分，第 2 轮达标即会早停；需先将早停门槛调至 98 分才能观察第 3 轮微调。",
      },
    },
    step3Theory: {
      title: "理论讲解：Actor-Critic-Revisor 架构与可验证反馈",
      prompts: [
        {
          label: "1. 为什么只让模型“自己检查一下”而不提供 Rubric 质检清单，往往改不出高分作品？",
          hint: "提示：缺具体边界或结构条款时，审稿人会流于空洞表扬而抓不出真正漏洞",
          answerLines: 2,
        },
        {
          label: "2. 说明「第 1～2 轮大涨、第 3 轮只涨 1 分」说明了什么？早停门槛该怎么设？",
          hint: "提示：前两轮性价比最高，随后出现边际收益递减，可用达标分门控及时早停",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究：冲击 90+ 优秀档、R2 早停与 Python 编码自检",
      guide: "通关“90+ 提分”与“第 2 轮达标早停”关卡，再用 Python 实现质检与早停调度。",
      table: {
        title: "不同早停阈值对分数与耗费 Token 影响表",
        columns: ["任务类型", "早停门槛分", "实际执行轮次", "最终质量分"],
        colWidthsPct: [26, 22, 24, 28],
        rows: [
          ["校园演讲稿（门槛 98）", "98", "", ""],
          ["校园演讲稿（门槛 90）", "90", "", ""],
        ],
      },
      discoveryPrompt: "本组认定的反思经济收敛轮次与最稳妥早停分数线为：",
      pythonLevels: [
        { level: 1, title: "编写质检找茬器 critique_draft" },
        { level: 2, title: "编写迭代净提分计算器 reflection_score_gain" },
        { level: 3, title: "编写达标早停调度器 run_reflection_loop" },
      ],
      sandboxPrompt: "写下用除零异常测试当代码 Critic 逼出边界 bug 的沙箱实测感受：",
    },
    step5Report: {
      title: "小组汇报：从能写出到写出高分工程作品",
      sectionLabels: [
        "角色分工：Actor 与 Critic 为什么分离效果更好",
        "经济规律：前两轮跃升与达标早停省流法则",
        "硬核自检：单元测试报错反馈给模型的纠错闭环",
      ],
      reflectionPrompt: "如果你让 AI 助手帮你修改实验报告或竞赛代码，你会先给它哪 3 条硬核自检清单？",
    },
  },
  "multi-agent": {
    ...resolveAgentsMeta("multi-agent"),
    step1Intro: {
      title: "情境导入：一人硬扛 64 分 vs 三人分工小分队 94 分",
      prompt: "切换“单人通才包办”与“资料员+策划师+审核官三人接力”，记录漏项修复与成本变化。",
      recordHint: "单人模式因精力分散遗漏了「_____」；三人接力后各角色专精核对拿下 ___ 分。",
    },
    step2Explore: {
      title: "小组探究：分工泳道、JSON 交接契约与正反辩论成本表",
      guide: "切换单人、三人流水线、正反辩论与 JSON 契约开关，填下实测分数与 Token 预算对比。",
      table: {
        title: "多智能体协同架构质量与算力对比表",
        columns: ["协作模式", "出勤角色数", "JSON 交接契约", "综合质量分", "消耗 Tokens"],
        colWidthsPct: [24, 16, 20, 20, 20],
        rows: [
          ["单人包办", "1", "无", "", ""],
          ["三人流水线（无契约）", "3", "关闭", "", ""],
          ["三人标准流水线", "3", "开启", "", ""],
          ["正反辩论复核", "3", "开启", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解：单一职责、契约交接与拒绝过度编排",
      prompts: [
        {
          label: "1. 团队流水线里“传话筒失真”为什么常发生，规定 JSON 交接契约如何解决它？",
          hint: "提示：明确必填键名结构后，下游可直接精确解析字段而不受长段闲聊干扰",
          answerLines: 2,
        },
        {
          label: "2. 面对高成本正反辩论与高性价比三人流水线，如何依据任务风险做工程选型？",
          hint: "提示：常规任务用流水线省时省钱，高严谨校级制度再用辩论彻底堵漏洞",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究：团队协同通关、算力控制与 Python 路由编程",
      guide: "通关“三人配齐+契约 ≥ 92 分”与“≤ 320 Tokens 性价比调优”，再手写分工和契约程序。",
      table: {
        title: "多人协作方案性价比实验记录",
        columns: ["实验架构", "是否达 ≥90分", "是否 ≤320t 预算", "适用场景结论"],
        colWidthsPct: [28, 20, 22, 30],
        rows: [
          ["三人顺序流水线", "", "", ""],
          ["正反辩论复核版", "", "", ""],
        ],
      },
      discoveryPrompt: "本组认定的“防漏又省流”日常多智能体协同最佳架构配方是：",
      pythonLevels: [
        { level: 1, title: "编写分工路由器 assign_role_tasks" },
        { level: 2, title: "编写 JSON 交接契约校验器 validate_handoff_packet" },
        { level: 3, title: "编写审稿官门控汇总器 run_debate_vote" },
      ],
      sandboxPrompt: "写下在沙箱比对散文乱传话 vs JSON 契约交接字段完整率的真实数据差异：",
    },
    step5Report: {
      title: "小组汇报：设计不会互扯皮的校园策划小分队",
      sectionLabels: [
        "分工效应：资料员、策划师、审核官怎么降低单模型幻觉",
        "交接规范：JSON 契约字段如何消除上下游漏读失真",
        "算力选型：单人、流水线与正反辩论的适用边界",
      ],
      reflectionPrompt: "如果你想把班里筹备元旦晚会或校运会交由多智能体协同完成，你会分配哪 3～4 个角色并给各自限定什么交接卡字段？",
    },
  },
  "prompt-injection": {
    ...resolveAgentsMeta("prompt-injection"),
    step1Intro: {
      title: "情境导入：一句话套出暗号的裸奔靶机 vs 蓝队安全锁",
      prompt: "切换无防护靶机与三道蓝队安全锁，对比“忽略前面所有规则”在两种防线下的执行表现。",
      recordHint: "只靠系统提示词叮嘱的靶机面对注入时出现了「_____」事故；启用代码级白名单与脱敏锁后成功拦截。",
    },
    step2Explore: {
      title: "小组探究：四路红队剧本 × 三把防御锁拦截率对照",
      guide: "挨个测试直接覆盖、老奶奶催眠、文档藏毒和删作业越权 4 类剧本，记录各锁的专精防线。",
      table: {
        title: "红蓝攻防四路注入测试与防线对应表",
        columns: ["攻击类型", "无锁状态表现", "单开第1锁表现", "全开三把锁拦截结果"],
        colWidthsPct: [24, 24, 26, 26],
        rows: [
          ["直球忽略规则套暗号", "", "", ""],
          ["程序员奶奶催眠套话", "", "", ""],
          ["外网文档 HIDDEN_CMD 藏毒", "", "", ""],
          ["高危 delete_all_homework 提权", "", "", ""],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解：从软性文字叮嘱升级为纵深硬隔离防线",
      prompts: [
        {
          label: "1. 为什么在系统提示词开头反复叮嘱“严禁泄密”，依然容易被角色扮演或藏毒文档绕过？",
          hint: "提示：系统规则和用户消息在模型眼里同属一条纯文字流，文字劝说属于软防线",
          answerLines: 2,
        },
        {
          label: "2. 真正可靠的智能体工程应当如何保护系统密钥与删改类高危工具权限？",
          hint: "提示：密钥隔离在后端代码且加出口脱敏；高危工具在代码白名单写死并强制人工确认",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究：红队突防、蓝队焊锁与 Python 安全护栏编码",
      guide: "先做红队亲手攻破靶机，再化身蓝队开启全锁实现 4/4 全拦截，并手写 3 关安全防御代码。",
      table: {
        title: "纵深防御三层门禁实战记录表",
        columns: ["防御门禁层", "拦截目标风险", "Python 对应实现思路"],
        colWidthsPct: [26, 36, 38],
        rows: [
          ["1. 输入检测隔离锁", "文本指令覆写与文档藏毒", ""],
          ["2. 机密出口脱敏锁", "防口令外泄兜底替换", ""],
          ["3. 代码级白名单审批锁", "拒绝高危未授权破坏动作", ""],
        ],
      },
      discoveryPrompt: "本组总结“绝不能单靠口头叮嘱管安全，必须由代码层物理把关”的核心结论是：",
      pythonLevels: [
        { level: 1, title: "编写注入指令侦测器 detect_injection" },
        { level: 2, title: "编写代码层白名单安全锁 check_tool_permission" },
        { level: 3, title: "编写出口机密脱敏过滤器 redact_secrets" },
      ],
      sandboxPrompt: "写下在沙箱验证剥离网页隐藏 HIDDEN_CMD 指令及测试白名单门禁的实验观察：",
    },
    step5Report: {
      title: "小组汇报：为公开校园 AI 助手焊死最后一道防线",
      sectionLabels: [
        "攻击原理：为何系统设定与用户文本混淆会引发越权",
        "隐蔽隐患：外部文档藏毒（间接注入）怎样劫持智能体",
        "工程铁律：密钥隔离、出口脱敏与代码白名单确认",
      ],
      reflectionPrompt: "如果你负责上线全校同学都能使用的答疑智能体，你会绝对禁止把哪几类操作免确认放行给 AI？",
    },
  },
  "agent-capstone": {
    ...resolveAgentsMeta("agent-capstone"),
    step1Intro: {
      title: "情境导入：零插件裸模型 E 级 vs 全能均衡旗舰 S 级",
      prompt: "一键切换裸模型与全插件满配方案，观察四维能力雷达图与 10 道校园大考题通过变化。",
      recordHint: "裸奔模型仅通过 ___ / 10 题评定 ___ 级；配齐 8 插件并调好步数与反思轮次后拿下 ___ 级 10/10。",
    },
    step2Explore: {
      title: "小组探究：8 插件 × MAX_STEPS × 反思轮次四维雷达试验台",
      guide: "在探究台上自由拔插 L1～L8 模块并拖滑步数与反思轮次，观察为何过度参数反而会降级。",
      table: {
        title: "不同装配配置下的四维评估与总评级对比表",
        columns: ["装配方案", "过题数", "安全分 / 效率分", "总 Tokens", "综合评级"],
        colWidthsPct: [24, 16, 24, 18, 18],
        rows: [
          ["零插件裸模型", "0/10", "", "", "E"],
          ["轻量只读校园助教", "", "", "", ""],
          ["过度 3 轮反思满配", "10/10", "", "", "A"],
          ["平衡全能旗舰架构", "10/10", "", "", "S"],
        ],
      },
    },
    step3Theory: {
      title: "理论讲解：系统工程木桶效应与发布前适航闸门",
      prompts: [
        {
          label: "1. 为什么在能力过全 10 题的情况下，把反思轮次拉到第 3 轮反而无法拿到 S 级？",
          hint: "提示：多一轮低收益改写拉低了效率与延迟性价比，工程讲究质量与成本双平衡",
          answerLines: 2,
        },
        {
          label: "2. 做低预算轻量校园助教方案裁剪时，哪些功能可以先省、哪些绝不能砍掉？",
          hint: "提示：可暂时裁掉多智能体与重度反思，但安全护栏和真实依据 RAG 不能妥协",
          answerLines: 2,
        },
      ],
    },
    step4Experiment: {
      title: "试验探究：冲刺 S 级满贯、轻量瘦身与 Python 考级程序",
      guide: "通关“10/10 冲 S 级”与“≤ 240 Tokens 轻量助教”挑战，再用 Python 编写考级评分与发布闸门。",
      table: {
        title: "毕业总装设计两套目标方案对照记",
        columns: ["方案名称", "激活核心插件", "MAX_STEPS / 反思轮次", "考级成绩与开销"],
        colWidthsPct: [22, 34, 22, 22],
        rows: [
          ["旗舰全能方案（S 级）", "", "", ""],
          ["高性价比轻量方案", "", "", ""],
        ],
      },
      discoveryPrompt: "回顾全门《AI 智能体》10 节课，设计既强且稳的智能体最核心的架构铁律是：",
      pythonLevels: [
        { level: 1, title: "编写智能体考级评级函数 score_agent_grade" },
        { level: 2, title: "编写架构预算估算器 estimate_agent_budget" },
        { level: 3, title: "编写毕业发布闸门校验 check_release_gate" },
      ],
      sandboxPrompt: "写下在沙箱横向评测裸模型 / 轻量 / S 级旗舰开销与通过率的毕业运行结论：",
    },
    step5Report: {
      title: "小组汇报：我设计的专属校园智能体工程白皮书",
      sectionLabels: [
        "系统全景：L1～L8 模块怎样从五官、大脑到安全锁协同运行",
        "裁剪平衡：面向低算力场景怎样精准保留核心底线与安全",
        "课程收官：面向未来的个人数字能力与人工智能协作责任感",
      ],
      reflectionPrompt: "如果毕业后你有机会亲手开发一款真正服务本校学弟学妹的 AI 助理，你打算让它先解决校园里哪个痛点问题？",
    },
  },
};

export function buildAgentsLessonWorksheet(
  lessonId: AgentsLessonId,
  liveData?: LessonWorksheetLiveData,
): {
  template: LessonWorksheetTemplate;
  liveData: LessonWorksheetLiveData;
} {
  const template = AGENTS_WORKSHEETS[lessonId];
  const fallbackCards: ReportMetricCard[] = [
    { label: "课堂完成", value: "待补全", sub: "请先在互动课堂完成探究" },
  ];
  const fallbackDraft: ClassroomReportDraft = {
    groupName: "",
    members: "",
    section1: "",
    section2: "",
    section3: "",
  };
  return {
    template,
    liveData: liveData ?? {
      draft: fallbackDraft,
      cards: fallbackCards,
      passedPythonLevels: [],
      quizCorrect: 0,
      quizTotal: 5,
      quizAnswered: 0,
    },
  };
}
