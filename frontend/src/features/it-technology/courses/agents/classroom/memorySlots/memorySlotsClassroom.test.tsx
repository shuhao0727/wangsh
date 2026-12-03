import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MemorySlotsLesson } from "./MemorySlotsLesson";
import {
  applySlotUpdateCommand,
  DEFAULT_MEMORY_SLOTS,
  MEMORY_SLOTS_QUIZ_QUESTIONS,
  simulateMemoryWindow,
} from "./memorySlotsEngine";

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

describe("第 4 课《短期窗口 & 长期记忆》引擎与五步课堂", () => {
  it("滑窗 4 轮无长期槽位时会遗忘 T1 花生过敏并推高风险花生酱食物；开启置顶则既省 Token 又零失忆", () => {
    const leaky = simulateMemoryWindow({
      windowTurns: 4,
      pinLongTermSlots: false,
      slots: DEFAULT_MEMORY_SLOTS,
    });
    expect(leaky.turn1Evicted).toBe(true);
    expect(leaky.unsafeRecommendation).toBe(true);
    expect(leaky.allergyPreserved).toBe(false);

    const safe = simulateMemoryWindow({
      windowTurns: 4,
      pinLongTermSlots: true,
      slots: DEFAULT_MEMORY_SLOTS,
    });
    expect(safe.allergyPreserved).toBe(true);
    expect(safe.unsafeRecommendation).toBe(false);
    expect(safe.totalPromptTokens).toBeLessThan(safe.fullHistoryTokens);

    const updated = applySlotUpdateCommand(
      DEFAULT_MEMORY_SLOTS,
      "饮食更新：花生已脱敏，现在改对芒果过敏",
    );
    expect(updated.changedKey).toBe("allergy");
    expect(updated.next.allergy).toContain("芒果");
  });

  it("微检验题库共 5 道 4 选项题目且答案序列 DCABD 合法均衡", () => {
    expect(MEMORY_SLOTS_QUIZ_QUESTIONS).toHaveLength(5);
    for (const q of MEMORY_SLOTS_QUIZ_QUESTIONS) {
      expect(q.options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    }
    expect(MEMORY_SLOTS_QUIZ_QUESTIONS.map((q) => q.answer).join("")).toBe("DCABD");
    expect(new Set(MEMORY_SLOTS_QUIZ_QUESTIONS.map((q) => q.answer)).size).toBe(4);
  });

  it("走通 5 步课堂，支持 Step 3 四页微互动、实时横幅回退、双关通关与一键重置", () => {
    localStorage.clear();
    render(
      <MemoryRouter>
        <MemorySlotsLesson completed={false} onMarkComplete={vi.fn()} />
      </MemoryRouter>,
    );

    expect(
      screen.getByText(
        "聊过十几轮后智能体竟然忘了你花生过敏——有限上下文窗口为什么会「挤掉」关键事实？长期记忆槽位又该如何提取与更新覆盖？",
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /开启长期记忆槽位档案置顶/ }));
    expect(screen.getByText(/第 10 轮回答安全：长期槽位守护零失忆/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^2\s*小组探究$/ }));
    expect(screen.getByText(/三种上下文策略对比/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^3\s*理论讲解$/ }));
    expect(screen.getByText(/智能体「短期工作记忆 \+ 长期结构化档案」/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /02\s*短期滑窗 pop\(0\)/ }));
    fireEvent.click(screen.getByRole("button", { name: /追加 1 轮闲聊/ }));
    expect(screen.getByText(/已被挤出丢弃区（Evicted · 1 条）/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /04\s*记忆分层小自测/ }));
    expect(screen.getByText(/当堂互动快判/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^4\s*试验探究$/ }));
    fireEvent.change(screen.getByLabelText("关卡 1 滑窗大小"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: /长期记忆槽位置顶/ }));
    expect(screen.getByText(/闯关 1 已达成/)).toBeInTheDocument();

    // 实时横幅回退校验：关闭长期置顶后内部横幅必须实时回退
    fireEvent.click(screen.getByRole("button", { name: /长期记忆槽位置顶/ }));
    expect(screen.queryByText(/闯关 1 已达成/)).not.toBeInTheDocument();
    expect(screen.getByText(/尚未开启长期置顶/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /关卡 2：动态覆盖更新过敏记忆槽位/ }));
    fireEvent.click(screen.getByRole("button", { name: /更新忌口：花生好转，改对芒果过敏/ }));
    expect(screen.getByText(/闯关 2 已达成/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /自定义长期档案实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /置顶入长期档案/ }));
    fireEvent.click(screen.getByRole("button", { name: /记台账/ }));
    expect(screen.getByText(/实验台账（1）/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("实验室滑窗轮数"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: /记台账/ }));
    expect(screen.getByText(/实验台账（2）/)).toBeInTheDocument();
    expect(screen.getByLabelText("基准实验 A")).toBeInTheDocument();
    expect(screen.getByLabelText("对比实验 B")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^5\s*小组汇报$/ }));
    expect(screen.getByText(/当堂微检验/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getByDisplayValue(/实验台账已记录 2 组/)).toBeInTheDocument();
    expect(screen.getAllByDisplayValue(/【我们的结论】/).length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole("button", { name: /重置本课状态/ }));
    expect(screen.getByText(/第 10 轮回答事故/)).toBeInTheDocument();
  });
});
