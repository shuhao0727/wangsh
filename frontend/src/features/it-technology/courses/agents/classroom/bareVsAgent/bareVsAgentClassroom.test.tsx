import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { BareVsAgentLesson } from "./BareVsAgentLesson";
import {
  BARE_AGENT_QUIZ_QUESTIONS,
  evaluateAgentArchitecture,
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
    expect(screen.getByText(/第 0 课 · 裸模型 vs 智能体 · 双引擎模式/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /5\s*小组汇报/ }));
    expect(screen.getByText(/当堂微检验/)).toBeInTheDocument();
    // 验证汇报卡 jumpSubTab 精准切回 Python 子页签
    fireEvent.click(screen.getByRole("button", { name: "去编程" }));
    expect(screen.getByText(/判断何时必须调用外部工具 detect_need_tool/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "重置本课状态" }));
    fireEvent.click(screen.getByRole("button", { name: /4\s*试验探究/ }));
    fireEvent.click(screen.getByRole("button", { name: /裸聊 vs 智能体实验室/ }));
    expect(screen.queryByText(/实验台账（/)).not.toBeInTheDocument();
  });
});
