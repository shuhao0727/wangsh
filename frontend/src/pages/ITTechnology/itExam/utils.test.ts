import { describe, expect, it } from "vitest";
import {
  buildSubmitResponseFromDetail,
  isAttemptSettledOrClosedError,
  isQuestionAnswered,
  renderSafeHtml,
} from "./utils";

describe("itExam utils", () => {
  it("preserves Python ** operator inside inline code and fenced code blocks without turning into <strong>", () => {
    const md = [
      "### 2. 算术运算",
      "- **`**`（幂运算）**：如 `2 ** 3 == 8`、`r ** 2`。",
      "> 例：计算 `a ** 3 + b ** 3`。",
      "```python",
      "area = 3.14 * r ** 2",
      "print(area)",
      "```",
    ].join("\n");
    const html = renderSafeHtml(md);
    expect(html).toContain("<code class=\"it-exam-inline-code\">**</code>");
    expect(html).toContain("<code class=\"it-exam-inline-code\">r ** 2</code>");
    expect(html).toContain("it-exam-example-box");
    expect(html).toContain("it-exam-example-badge");
    expect(html).toContain("<pre class=\"it-exam-md-code\"><code>area = 3.14 * r ** 2\nprint(area)</code></pre>");
  });

  it("detects empty multi-blank arrays as unanswered", () => {
    expect(isQuestionAnswered(["", "  "])).toBe(false);
    expect(isQuestionAnswered({ "1": ["", ""] })).toBe(false);
    expect(isQuestionAnswered({ "1": ["", "防火墙"] })).toBe(true);
    expect(isQuestionAnswered({ uploaded_filename: "" })).toBe(false);
    expect(isQuestionAnswered({ uploaded_filename: "a.xlsx" })).toBe(true);
  });

  it("detects settled/closed attempt errors only for 400/404 closed messages and ignores 5xx", () => {
    expect(
      isAttemptSettledOrClosedError({
        response: { status: 400, data: { detail: "该答卷已提交或已放弃，请勿重复交卷" } },
      }),
    ).toBe(true);
    expect(
      isAttemptSettledOrClosedError({
        response: { status: 400, data: { detail: "模考已超过规定时长，系统已按截止前草稿自动交卷结算，无法继续暂存" } },
      }),
    ).toBe(true);
    expect(
      isAttemptSettledOrClosedError({
        response: { status: 500, data: { detail: "该答卷已提交" } },
      }),
    ).toBe(false);
    expect(
      isAttemptSettledOrClosedError({
        response: { status: 400, data: { detail: "无法解析上传的操作题文件" } },
      }),
    ).toBe(false);
  });

  it("converts AttemptDetailResponse into SubmitAttemptResponse and grade/answer maps", () => {
    const out = buildSubmitResponseFromDetail({
      attempt_id: 99,
      title: "2026 模拟套卷 501",
      mode: "mock_paper",
      earned_score: 76,
      total_score: 100,
      duration_seconds: 2700,
      ai_summary: "【已超时自动按截止前云端草稿结算】本次得分 76/100 分。",
      section_breakdown: { choice: { earned: 40, total: 50 } },
      items: [
        {
          order: 1,
          question: {
            id: 1,
            section_type: "choice",
            question_type: "single",
            title: "题1",
            difficulty: 2,
            score: 2,
            stem_md: "题干",
            source_refs: [],
            appear_count: 1,
            has_asset: false,
            blank_labels: [],
          },
          student_answer: "A",
          grade: {
            question_id: 1,
            section_type: "choice",
            question_type: "single",
            earned_score: 2,
            max_score: 2,
            is_correct: true,
            feedback: "正确",
            analysis_md: "",
          },
        },
      ],
    });
    expect(out.paperResult.status).toBe("submitted");
    expect(out.paperResult.auto_settled_timeout).toBe(true);
    expect(out.paperResult.earned_score).toBe(76);
    expect(out.gradeMap[1]?.earned_score).toBe(2);
    expect(out.answers["1"]).toBe("A");
  });
});
