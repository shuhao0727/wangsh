import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AILearningPage from "../../LearningPage";
import {
  buildSelfAttentionSandboxScript,
  computeSelfAttention,
  SELF_ATTN_QUIZ_QUESTIONS,
} from "./selfAttentionEngine";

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

describe("第 6 课《Transformer 自注意力》引擎与五步课堂", () => {
  it("每行权重总和为 1，语境切换可准确反转「苹果」与「它」焦点，因果遮罩屏蔽未来，d_k=64 ÷√d 防崩塌", () => {
    const fruit = computeSelfAttention("apple_fruit", {
      head: "semantic",
      useScaling: true,
      causalMask: false,
      dimSize: 16,
      focusQueryIdx: 0,
    });
    const sumRow0 = fruit.matrix[0].reduce((a, b) => a + b, 0);
    expect(sumRow0).toBeCloseTo(1.0, 5);
    expect(["甜", "好吃"]).toContain(fruit.rows[0].topKeyToken);

    const tech = computeSelfAttention("apple_tech", {
      head: "semantic",
      useScaling: true,
      causalMask: false,
      dimSize: 16,
      focusQueryIdx: 0,
    });
    expect(tech.rows[0].topKeyToken).toBe("手机");

    const heavy = computeSelfAttention("pronoun_heavy", {
      head: "semantic",
      useScaling: true,
      causalMask: false,
      dimSize: 16,
      focusQueryIdx: 4,
    });
    const small = computeSelfAttention("pronoun_small", {
      head: "semantic",
      useScaling: true,
      causalMask: false,
      dimSize: 16,
      focusQueryIdx: 4,
    });
    expect(heavy.rows[4].topKeyToken).toBe("奖杯");
    expect(small.rows[4].topKeyToken).toBe("箱子");

    const causal = computeSelfAttention("bank_river", {
      head: "semantic",
      useScaling: true,
      causalMask: true,
      dimSize: 16,
      focusQueryIdx: 2,
    });
    expect(causal.rows[2].keys[3].masked).toBe(true);
    expect(causal.rows[2].keys[3].weight).toBe(0);

    const noScale64 = computeSelfAttention("apple_fruit", {
      head: "semantic",
      useScaling: false,
      causalMask: false,
      dimSize: 64,
    });
    const scale64 = computeSelfAttention("apple_fruit", {
      head: "semantic",
      useScaling: true,
      causalMask: false,
      dimSize: 64,
    });
    expect(noScale64.rows[0].normalizedEntropy).toBeLessThan(0.15);
    expect(scale64.rows[0].normalizedEntropy).toBeGreaterThanOrEqual(0.35);
  });

  it("微检验题库包含 5 道 4 选项题目且键位全覆盖", () => {
    expect(SELF_ATTN_QUIZ_QUESTIONS).toHaveLength(5);
    for (const q of SELF_ATTN_QUIZ_QUESTIONS) {
      expect(q.options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    }
    expect(new Set(SELF_ATTN_QUIZ_QUESTIONS.map((q) => q.answer)).size).toBe(4);
  });

  it("通过 /it-technology/ai?lesson=self-attention 走通全 5 步课堂", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=self-attention"]}>
        <AILearningPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(
        "「苹果很好吃」和「苹果发新手机」里同一个词含义完全不同——自注意力机制怎样用 Q/K/V 权重消歧，为什么必须除以 √d_k 和加因果遮罩？",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/同样叫「苹果」/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "学生任务单" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /句 2：苹果 发布 新款/ }));
    fireEvent.click(screen.getByRole("button", { name: /带着疑问进入 ② 小组探究/ }));
    expect(screen.getByText(/Q·K 匹配与因果遮罩透视台/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /总结规律进 ③ 理论讲解/ }));
    expect(screen.getByText(/Q \/ K \/ V 图书馆检索比喻/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^4\s*试验探究$/ }));
    fireEvent.click(screen.getByRole("button", { name: /B\. 自注意力全景实验台/ }));
    fireEvent.click(screen.getByRole("button", { name: /保存配置与分布熵至台账/ }));
    fireEvent.click(screen.getByRole("button", { name: /^因果遮罩：/ }));
    fireEvent.click(screen.getByRole("button", { name: /保存配置与分布熵至台账/ }));
    expect(screen.getByLabelText("基准实验 A")).toBeInTheDocument();
    expect(screen.getByLabelText("对比实验 B")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /C\. 真 Python 代码接管/ }));
    expect(screen.getByText(/手写数值稳定 Softmax 归一化函数/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));
    expect(screen.getByText(/当堂微检验（5 题/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getAllByDisplayValue(/【实测数据】/).length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByDisplayValue(/【我们的结论】：/).length).toBeGreaterThanOrEqual(3);
  });

  it("Step 1 挂载不触发 Step 4 指代通关、微检验无错别字、单引号沙箱安全且重置清空局部状态", async () => {
    const q3 = SELF_ATTN_QUIZ_QUESTIONS.find((q) => q.id === "attn-q3");
    expect(q3).toBeDefined();
    expect(q3!.options.map((o) => o.text).join(" ")).toContain("神经网络");
    expect(q3!.options.map((o) => o.text).join(" ")).not.toContain("神经网路");

    const script = buildSelfAttentionSandboxScript(
      {
        sentence: "It's AI! \"q\" \\ end",
        queryToken: "It's",
        causalMask: false,
        tokens: ["It's", "AI"],
        weights: [0.6, 0.4],
      },
      "print(ATTN_STATE['sentence'])",
    );
    expect(script).toContain('ATTN_STATE = json.loads("');
    expect(script).not.toContain("json.loads('");

    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=self-attention"]}>
        <AILearningPage />
      </MemoryRouter>,
    );
    await screen.findByText(/同样叫「苹果」/);
    expect(localStorage.getItem("wangsh_ai_self_attn_classroom_v1")).not.toContain('"pronounHeavyDone":true');

    fireEvent.click(screen.getByRole("button", { name: /^4\s*试验探究$/ }));
    expect(screen.queryByRole("button", { name: /① 奖杯装不进箱子.*✓/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /① 奖杯装不进箱子/ }));
    expect(screen.getByRole("button", { name: /① 奖杯装不进箱子.*✓/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /关卡 2：救活 d_k=64 无缩放 Softmax 梯度崩塌/ }));
    fireEvent.click(screen.getByRole("button", { name: /当前未缩放（点此开启 ÷ √d_k）/ }));
    expect(screen.getByText(/通关！高维 Softmax 分布重新平衡/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /重置本课状态/ }));
    expect(screen.queryByRole("button", { name: /关卡 2：救活.*✓/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /① 奖杯装不进箱子.*✓/ })).not.toBeInTheDocument();
    expect(localStorage.getItem("wangsh_ai_self_attn_classroom_v1")).not.toContain('"pronounHeavyDone":true');
  });
});
