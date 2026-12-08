import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AILearningPage from "../../LearningPage";
import {
  buildTokenEmbedSandboxScript,
  cosineSimilarity,
  findNearestWords,
  runMiniBpe,
  solveWordAnalogy,
  TOKEN_EMBED_QUIZ_QUESTIONS,
  WORD_EMBEDDINGS,
} from "./tokenEmbedEngine";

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

describe("第 5 课《Token 分词 & 词向量》引擎与五步课堂", () => {
  it("BPE 将 strawberry 合并为 str/aw/berry 且经典词向量加减命中女王与东京", () => {
    const bpe0 = runMiniBpe("strawberry", 0);
    expect(bpe0.tokens.length).toBe(10);

    const bpeFull = runMiniBpe("strawberry", 25);
    expect(bpeFull.tokens.map((t) => t.text)).toEqual(["str", "aw", "berry"]);

    const royalty = solveWordAnalogy("国王", "男人", "女人");
    expect(royalty.bestWord).toBe("女王");

    const geo = solveWordAnalogy("北京", "中国", "日本");
    expect(geo.bestWord).toBe("东京");

    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1.0, 5);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0.0, 5);
  });

  it("微检验题库包含 5 道 4 选项题目且键位全覆盖", () => {
    expect(TOKEN_EMBED_QUIZ_QUESTIONS).toHaveLength(5);
    for (const q of TOKEN_EMBED_QUIZ_QUESTIONS) {
      expect(q.options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    }
    expect(new Set(TOKEN_EMBED_QUIZ_QUESTIONS.map((q) => q.answer)).size).toBe(4);
  });

  it("通过 /it-technology/ai?lesson=token-embedding 走通全 5 步课堂", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=token-embedding"]}>
        <AILearningPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(
        "连「strawberry 里有几个 r」都能数错的大模型，是怎么把句子拆成 Token 并在高维词向量空间里做语义推理的？",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/为什么经常数错 strawberry/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "学生任务单" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /透视大模型视野/ }));
    fireEvent.click(screen.getByRole("button", { name: /带着疑问进入 ② 小组探究/ }));
    expect(screen.getByText(/观察字符是如何一步步抱团成 Token/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /总结规律进 ③ 理论讲解/ }));
    expect(screen.getByText(/子词（Subword \/ Token）/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^4\s*试验探究$/ }));
    fireEvent.click(screen.getByRole("button", { name: /B\. 词向量语义星图/ }));
    fireEvent.click(screen.getByRole("button", { name: /保存算式对照至实验台账/ }));
    fireEvent.change(screen.getByLabelText("选择词 B"), { target: { value: "火箭" } });
    fireEvent.click(screen.getByRole("button", { name: /保存算式对照至实验台账/ }));
    expect(screen.getByLabelText("基准实验 A")).toBeInTheDocument();
    expect(screen.getByLabelText("对比实验 B")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /C\. 真 Python 代码接管/ }));
    expect(screen.getByText(/统计相邻字符对频次 most_frequent_pair/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));
    expect(screen.getByText(/当堂微检验（5 题/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getAllByDisplayValue(/【实测数据】/).length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByDisplayValue(/【我们的结论】：/).length).toBeGreaterThanOrEqual(3);
  });

  it("BPE 对 unhappiness 与 ChatGPT 2025 切分准确，且 6D/2D 簇内一致性与最近邻完全对齐", () => {
    const unhappy = runMiniBpe("unhappiness", 25);
    expect(unhappy.tokens.map((t) => t.text)).toEqual(["un", "happ", "iness"]);
    expect(unhappy.tokens.map((t) => t.tokenId)).toEqual([403, 31802, 2188]);

    const chat = runMiniBpe("ChatGPT 2025", 25);
    expect(chat.tokens.slice(0, 2).map((t) => t.text)).toEqual(["Chat", "GPT"]);
    expect(chat.tokens[0].tokenId).toBe(16047);

    const byWord = Object.fromEntries(WORD_EMBEDDINGS.map((w) => [w.word, w]));
    expect(cosineSimilarity(byWord["国王"].vec, byWord["女王"].vec)).toBeGreaterThan(0.7);
    expect(cosineSimilarity(byWord["男人"].vec, byWord["女人"].vec)).toBeGreaterThan(0.5);
    expect(cosineSimilarity(byWord["苹果"].vec, byWord["香蕉"].vec)).toBeGreaterThan(0.85);
    expect(Math.abs(cosineSimilarity(byWord["苹果"].vec, byWord["神经网络"].vec))).toBeLessThan(0.1);

    for (const item of WORD_EMBEDDINGS) {
      const nn6d = findNearestWords(item.word, 1)[0].entry.word;
      const nn2d = WORD_EMBEDDINGS.filter((other) => other.word !== item.word).sort((a, b) => {
        const da = Math.hypot((item.mapX - a.mapX) * 5.04, (item.mapY - a.mapY) * 2.32);
        const db = Math.hypot((item.mapX - b.mapX) * 5.04, (item.mapY - b.mapY) * 2.32);
        return da - db;
      })[0].word;
      expect(nn6d).toBe(nn2d);
    }
  });

  it("Step 1 挂载不触发 Step 4 通关、真实遮罩动态揭示，且支持单引号沙箱注入与状态解绑重置", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=token-embedding"]}>
        <AILearningPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/大模型真实视野已遮罩/)).toBeInTheDocument();
    expect(localStorage.getItem("wangsh_ai_token_embed_classroom_v1")).not.toContain('"analogyRoyaltyWon":true');

    fireEvent.click(screen.getByRole("button", { name: /unhappiness/ }));
    fireEvent.click(screen.getByRole("button", { name: /透视大模型视野/ }));
    expect(screen.getByText(/\[403, 31802, 2188\]/)).toBeInTheDocument();
    expect(screen.queryByText(/\[1923, 678, 11412\]/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^4\s*试验探究$/ }));
    const slider = screen.getByRole("slider");
    fireEvent.change(slider, { target: { value: "8" } });
    expect(screen.getByText(/通关！已把 strawberry 精准收束/)).toBeInTheDocument();
    fireEvent.change(slider, { target: { value: "0" } });
    expect(screen.queryByText(/通关！已把 strawberry 精准收束/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /关卡 1：把 strawberry 压到 ≤3 个子词 Token.*✓/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /关卡 2：完成王室与首都两组向量加减类比/ }));
    expect(screen.queryByRole("button", { name: /验证 1：国王 − 男人 \+ 女人.*✓/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /验证 1：国王 − 男人 \+ 女人/ }));
    expect(screen.getByRole("button", { name: /验证 1：国王 − 男人 \+ 女人.*✓/ })).toBeInTheDocument();

    const quoteBpe = runMiniBpe("It's AI! \"q\" \\ end", 15);
    const script = buildTokenEmbedSandboxScript(quoteBpe.tokens, { test: [1, 0] }, "print(len(CUR_TOKENS))");
    expect(script).toContain('CUR_TOKENS = json.loads("');
    expect(script).not.toContain("json.loads('");

    fireEvent.click(screen.getByRole("button", { name: /重置本课状态/ }));
    expect(screen.queryByRole("button", { name: /关卡 1：把 strawberry 压到 ≤3 个子词 Token.*✓/ })).not.toBeInTheDocument();
    expect(localStorage.getItem("wangsh_ai_token_embed_classroom_v1")).not.toContain('"analogyRoyaltyWon":true');
  });
});
