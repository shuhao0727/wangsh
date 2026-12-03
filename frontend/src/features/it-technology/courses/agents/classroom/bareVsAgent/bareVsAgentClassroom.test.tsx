import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { BareVsAgentLesson } from "./BareVsAgentLesson";
import {
  BARE_AGENT_QUIZ_QUESTIONS,
  diagnoseCustomCampusQuestion,
  evaluateAgentArchitecture,
  FREE_QUIZ_PRESETS,
} from "./bareVsAgentEngine";

vi.mock("@hooks/useAuth", () => ({
  useOptionalAuth: () => ({ isLoading: false, isAuthenticated: false }),
}));

vi.mock("@/lib/toast", () => ({
  showMessage: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  },
}));

describe("第 0 课《裸模型 vs 智能体：刚出生的小智》引擎与五步课堂", () => {
  it("evaluateAgentArchitecture 随着四大构件补全准确率从 20% 单调提升到 100%", () => {
    const bare = evaluateAgentArchitecture([]);
    expect(bare.accuracyPct).toBe(20);
    expect(bare.hallucinationPct).toBe(80);
    expect(bare.solvedCount).toBe(0);

    const toolsOnly = evaluateAgentArchitecture(["perception", "tools"]);
    expect(toolsOnly.accuracyPct).toBe(60);
    expect(toolsOnly.solvedCount).toBe(2);

    const full = evaluateAgentArchitecture(["perception", "tools", "memory", "planning"]);
    expect(full.accuracyPct).toBe(100);
    expect(full.hallucinationPct).toBe(0);
    expect(full.solvedCount).toBe(4);
  });

  it("微检验题库共 5 道 4 选项题目且答对序列与选项结构有效", () => {
    expect(BARE_AGENT_QUIZ_QUESTIONS).toHaveLength(5);
    for (const q of BARE_AGENT_QUIZ_QUESTIONS) {
      expect(q.options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    }
    expect(BARE_AGENT_QUIZ_QUESTIONS.map((q) => q.answer).join("")).toBe("BDACB");
    expect(new Set(BARE_AGENT_QUIZ_QUESTIONS.map((q) => q.answer)).size).toBe(4);
  });

  it("走通 5 步课堂，记台账联动并可一键重置本课全部局部状态", () => {
    localStorage.clear();
    render(
      <MemoryRouter>
        <BareVsAgentLesson completed={false} onMarkComplete={vi.fn()} />
      </MemoryRouter>,
    );

    expect(screen.getByText(/刚出生的小智/)).toBeInTheDocument();
    expect(
      screen.getByText(
        "为什么裸大模型面对实时天气与精确算账常会一本正经地编造？加上感知、工具、记忆与规划四个构件后，智能体的执行链路发生了什么质变？",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "学生任务单" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /抓包！它在闭眼瞎编或算偏了/ }));
    expect(screen.getByText(/判别解析/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /2\s*小组探究/ }));
    expect(screen.getAllByText(/还缺构件：外部工具/)[0]).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "四构件完全体" }));
    expect(screen.getByText(/带着发现进入 ③ 理论讲解/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /3\s*理论讲解/ }));
    expect(screen.getByText(/裸大模型的三大先天盲区/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /4\s*试验探究/ }));
    fireEvent.click(screen.getByRole("button", { name: /裸聊 vs 智能体实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /记台账/ }));
    expect(screen.getByText(/实验台账（1）/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "外部工具" }));
    fireEvent.click(screen.getByRole("button", { name: /记台账/ }));
    expect(screen.getByText(/实验台账（2）/)).toBeInTheDocument();
    expect(screen.getByLabelText("基准实验 A")).toBeInTheDocument();
    expect(screen.getByLabelText("对比实验 B")).toBeInTheDocument();
    expect(screen.getByText(/第 0 课 · 裸模型 vs 智能体 · 双引擎模式/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /5\s*小组汇报/ }));
    expect(screen.getByText(/当堂微检验/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getByDisplayValue(/实验台账已记录 2 组/)).toBeInTheDocument();
    expect(screen.getAllByDisplayValue(/【我们的结论】/).length).toBeGreaterThanOrEqual(2);
    // 验证汇报卡 jumpSubTab 精准切回 Python 子页签
    fireEvent.click(screen.getByRole("button", { name: "去编程" }));
    expect(screen.getByText(/判断何时必须调用外部工具 detect_need_tool/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "重置本课状态" }));
    fireEvent.click(screen.getByRole("button", { name: /4\s*试验探究/ }));
    fireEvent.click(screen.getByRole("button", { name: /裸聊 vs 智能体实验室/ }));
    expect(screen.queryByText(/实验台账（/)).not.toBeInTheDocument();
  });

  it("Step 4 实验室「自由出题考小智」联动四大构件开关，暴露缺构件翻车原因并支持自定义算式与一键补齐", () => {
    expect(FREE_QUIZ_PRESETS).toHaveLength(5);

    const mathMissingTools = diagnoseCustomCampusQuestion("请计算 48 * 26 + 320 元", ["perception"]);
    expect(mathMissingTools.solved).toBe(false);
    expect(mathMissingTools.missingModules).toEqual(["tools"]);

    const mathSolved = diagnoseCustomCampusQuestion("请计算 48 * 26 + 320 元", ["perception", "tools"]);
    expect(mathSolved.solved).toBe(true);
    expect(mathSolved.agentReply).toContain("1568");

    const generalDiag = diagnoseCustomCampusQuestion("写两句运动会加油口号", []);
    expect(generalDiag.bareOnlyOk).toBe(true);
    expect(generalDiag.solved).toBe(true);

    localStorage.clear();
    render(
      <MemoryRouter>
        <BareVsAgentLesson completed={false} onMarkComplete={vi.fn()} />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /4\s*试验探究/ }));
    fireEvent.click(screen.getByRole("button", { name: /裸聊 vs 智能体实验室/ }));
    expect(screen.getByText(/自由出题考小智（缺构件翻车现场）/)).toBeInTheDocument();

    // 点选「精算账单」考题并关掉外部工具，验证当场暴露翻车诊断
    fireEvent.click(screen.getByRole("button", { name: "考题：精算账单" }));
    expect(screen.getAllByText(/1568/).length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole("button", { name: "外部工具" }));
    expect(screen.getByText(/缺构件翻车现场诊断/)).toBeInTheDocument();
    expect(screen.getByText(/缺少「外部工具」/)).toBeInTheDocument();

    // 一键补齐缺失构件恢复核验通过
    fireEvent.click(screen.getByRole("button", { name: /一键补齐本题缺失构件/ }));
    expect(screen.queryByText(/缺构件翻车现场诊断/)).not.toBeInTheDocument();

    // 自由输入自定义多步校园提问
    fireEvent.change(screen.getByLabelText("自由出题考小智输入框"), {
      target: { value: "帮我记住我对海鲜过敏，顺便查明天天气安排春游方案" },
    });
    expect(screen.getByText(/识别题型：多步复合安排/)).toBeInTheDocument();
  });
});
