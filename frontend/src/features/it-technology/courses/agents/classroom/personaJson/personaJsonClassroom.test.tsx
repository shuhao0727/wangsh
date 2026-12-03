import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PersonaJsonLesson } from "./PersonaJsonLesson";
import {
  evaluateBatchExtraction,
  PERSONA_JSON_QUIZ_QUESTIONS,
} from "./personaJsonEngine";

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

describe("第 1 课《人设指令 & 规范输出：给小智定规矩》引擎与五步课堂", () => {
  it("evaluateBatchExtraction 验证仅角色不稳、契约全开且低温 100%、高温不稳、自愈重试可挽回漏字段", () => {
    const rawOnly = evaluateBatchExtraction(["role"], {
      retryOnError: false,
      injectMissingField: false,
      temperature: 0.3,
    });
    expect(rawOnly.parsePassPct).toBe(0);
    expect(rawOnly.finalSuccessPct).toBe(0);

    const highTempFull = evaluateBatchExtraction(["role", "jsonOnly", "schemaContract", "fallbackRule"], {
      retryOnError: false,
      injectMissingField: false,
      temperature: 0.9,
    });
    expect(highTempFull.parsePassPct).toBe(0);
    expect(highTempFull.schemaValidPct).toBe(0);

    const schemaFull = evaluateBatchExtraction(["role", "jsonOnly", "schemaContract", "fallbackRule"], {
      retryOnError: false,
      injectMissingField: false,
      temperature: 0.2,
    });
    expect(schemaFull.parsePassPct).toBe(100);
    expect(schemaFull.schemaValidPct).toBe(100);

    const faultNoRetry = evaluateBatchExtraction(["role", "jsonOnly", "schemaContract", "fallbackRule"], {
      retryOnError: false,
      injectMissingField: true,
      temperature: 0.2,
    });
    expect(faultNoRetry.finalSuccessPct).toBe(0);

    const faultWithRetry = evaluateBatchExtraction(["role", "jsonOnly", "schemaContract", "fallbackRule"], {
      retryOnError: true,
      injectMissingField: true,
      temperature: 0.2,
    });
    expect(faultWithRetry.finalSuccessPct).toBe(100);
    expect(faultWithRetry.results.every((r) => r.retryTriggered)).toBe(true);
  });

  it("微检验题库共 5 道 4 选项题目且答案序列 CADBC 合法均衡", () => {
    expect(PERSONA_JSON_QUIZ_QUESTIONS).toHaveLength(5);
    for (const q of PERSONA_JSON_QUIZ_QUESTIONS) {
      expect(q.options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    }
    expect(PERSONA_JSON_QUIZ_QUESTIONS.map((q) => q.answer).join("")).toBe("CADBC");
    expect(new Set(PERSONA_JSON_QUIZ_QUESTIONS.map((q) => q.answer)).size).toBe(4);
  });

  it("走通 5 步课堂，复现崩溃与自愈重试并支持底栏一键重置", () => {
    localStorage.clear();
    render(
      <MemoryRouter>
        <PersonaJsonLesson completed={false} onMarkComplete={vi.fn()} />
      </MemoryRouter>,
    );

    expect(
      screen.getByText(
        "只靠口头叮嘱大模型，输出仍是散漫闲聊导致程序解析崩溃——怎样用 System Prompt 与 JSON Schema 契约，配合缺字段重试把回答变成可靠数据？",
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /把这段输出喂给 UI 日程卡片解析器/ }));
    expect(screen.getByText(/JSON\.parse 解析崩溃/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /加人设 · 严格 JSON 输出/ }));
    fireEvent.click(screen.getByRole("button", { name: /把这段输出喂给 UI 日程卡片解析器/ }));
    expect(screen.getByText(/解析成功 · 校园日程卡片已自动入库/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /2\s*小组探究/ }));
    expect(screen.getByText(/勾选系统提示词（System Prompt）积木/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /3\s*理论讲解/ }));
    expect(screen.getByText(/System Prompt（系统指令层）/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /4\s*试验探究/ }));
    fireEvent.click(screen.getByRole("button", { name: /关卡 2：缺字段自愈重试救场/ }));
    fireEvent.click(screen.getByLabelText("开启「Schema 失败自动重试」自愈循环"));
    expect(screen.getByText(/挑战 2 通关！/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /温度 × 约束 × 重试实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /记台账/ }));
    expect(screen.getByText(/实验台账（1）/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("实验室采样温度"), { target: { value: "0.9" } });
    fireEvent.click(screen.getByRole("button", { name: /记台账/ }));
    expect(screen.getByText(/实验台账（2）/)).toBeInTheDocument();
    expect(screen.getByLabelText("基准实验 A")).toBeInTheDocument();
    expect(screen.getByLabelText("对比实验 B")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /真 Python 代码接管/ }));
    expect(screen.getByText(/校对日程卡必填字段 validate_schedule_card/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /5\s*小组汇报/ }));
    expect(screen.getByText(/当堂微检验/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getByDisplayValue(/实验台账已记录 2 组/)).toBeInTheDocument();
    expect(screen.getAllByDisplayValue(/【我们的结论】/).length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole("button", { name: "重置本课状态" }));
    fireEvent.click(screen.getByRole("button", { name: /4\s*试验探究/ }));
    expect(screen.queryByRole("button", { name: /关卡 2：.*✓/ })).not.toBeInTheDocument();
  });
});
