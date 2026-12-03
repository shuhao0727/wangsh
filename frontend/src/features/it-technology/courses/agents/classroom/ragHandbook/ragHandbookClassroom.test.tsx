import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { RagHandbookLesson } from "./RagHandbookLesson";
import {
  DEFAULT_HANDBOOK_CLAUSES,
  RAG_CHALLENGE1_QUERIES,
  RAG_CHALLENGE2_RUMOR,
  RAG_HANDBOOK_QUIZ_QUESTIONS,
  runRagQuery,
} from "./ragHandbookEngine";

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

describe("第 3 课《知识库 RAG：给小智发校园手册》引擎与五步课堂", () => {
  it("TOP_K=0 返回闭卷猜测；适中切块精准命中；超低分谣言被阈值拦截拒答", () => {
    const closed = runRagQuery({
      query: RAG_CHALLENGE1_QUERIES[0].query,
      docs: DEFAULT_HANDBOOK_CLAUSES,
      chunkSize: "balanced",
      topK: 0,
      minScore: 0.3,
    });
    expect(closed.citationTitle).toBeNull();
    expect(closed.hits).toHaveLength(0);

    for (const q of RAG_CHALLENGE1_QUERIES) {
      const open = runRagQuery({
        query: q.query,
        docs: DEFAULT_HANDBOOK_CLAUSES,
        chunkSize: "balanced",
        topK: 3,
        minScore: 0.3,
      });
      expect(open.abstained).toBe(false);
      expect(open.hits[0].chunk.docId).toBe(q.expectedDocId);
    }

    const rumorBlocked = runRagQuery({
      query: RAG_CHALLENGE2_RUMOR,
      docs: DEFAULT_HANDBOOK_CLAUSES,
      chunkSize: "balanced",
      topK: 3,
      minScore: 0.3,
    });
    expect(rumorBlocked.abstained).toBe(true);
    expect(rumorBlocked.citationTitle).toBeNull();
  });

  it("微检验题库共 5 道 4 选项题目且答案序列 ACBDB 合法均衡", () => {
    expect(RAG_HANDBOOK_QUIZ_QUESTIONS).toHaveLength(5);
    for (const q of RAG_HANDBOOK_QUIZ_QUESTIONS) {
      expect(q.options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    }
    expect(RAG_HANDBOOK_QUIZ_QUESTIONS.map((q) => q.answer).join("")).toBe("ACBDB");
    expect(new Set(RAG_HANDBOOK_QUIZ_QUESTIONS.map((q) => q.answer)).size).toBe(4);
  });

  it("走通 5 步课堂，支持新增自定义班规实时检索及一键重置", () => {
    localStorage.clear();
    render(
      <MemoryRouter>
        <RagHandbookLesson completed={false} onMarkComplete={vi.fn()} />
      </MemoryRouter>,
    );

    expect(
      screen.getByText(
        "学校刚更新了借书上限与场馆时间，不重新训练模型，RAG 如何靠切块、Top-K 检索与拒答阈值让回答有据可查、超纲不编造？",
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /开卷查手册（TOP_K=3）/ }));
    expect(screen.getByText(/已附出处：《图书馆借阅规则》/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /2\s*小组探究/ }));
    expect(screen.getByText(/文档切块大小（Chunk Size）/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /3\s*理论讲解/ }));
    expect(screen.getByText(/RAG 检索增强全链路精讲/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /02\s*切块大小与重叠/ }));
    expect(screen.getByText(/适中 \+ Overlap/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /盲目切片/ }));
    expect(screen.getByText(/切太碎（28 字）/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /4\s*试验探究/ }));
    fireEvent.click(screen.getByRole("button", { name: /自建校园知识库实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /写入知识库并即时提问检验/ }));
    expect(screen.getByText(/根据《高二电脑房社团上机新规》原文/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /记台账/ }));
    expect(screen.getByText(/实验台账（1）/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("实验室 TOP_K"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: /记台账/ }));
    expect(screen.getByText(/实验台账（2）/)).toBeInTheDocument();
    expect(screen.getByLabelText("基准实验 A")).toBeInTheDocument();
    expect(screen.getByLabelText("对比实验 B")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /5\s*小组汇报/ }));
    expect(screen.getByText(/当堂微检验/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getByDisplayValue(/实验台账已记录 2 组/)).toBeInTheDocument();
    expect(screen.getAllByDisplayValue(/【我们的结论】/).length).toBeGreaterThanOrEqual(2);
    fireEvent.click(screen.getByRole("button", { name: "去编程" }));
    expect(screen.getByText(/实现定长重叠文档切块 chunk_text/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "重置本课状态" }));
    fireEvent.click(screen.getByRole("button", { name: /4\s*试验探究/ }));
    fireEvent.click(screen.getByRole("button", { name: /自建校园知识库实验室/ }));
    expect(screen.queryByText(/实验台账（/)).not.toBeInTheDocument();
  });
});
