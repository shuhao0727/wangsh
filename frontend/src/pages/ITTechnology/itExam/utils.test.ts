import { describe, expect, it } from "vitest";
import {
  buildSubmitResponseFromDetail,
  isAttemptSettledOrClosedError,
  isQuestionAnswered,
  renderSafeHtml,
  stripTrailingInlineOptions,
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

describe("stripTrailingInlineOptions", () => {
  const chartOptions = [
    { label: "A", text: "柱状图" },
    { label: "B", text: "折线图" },
    { label: "C", text: "饼图" },
    { label: "D", text: "雷达图" },
  ];

  it("strips space-separated trailing inline options matching structured options", () => {
    const stem = "小王想对比展示各月的用电量变化趋势及占比，下列图表类型中最合适的是（ ）。A.柱状图 B.折线图 C.饼图 D.雷达图";
    expect(stripTrailingInlineOptions(stem, chartOptions)).toBe(
      "小王想对比展示各月的用电量变化趋势及占比，下列图表类型中最合适的是（ ）。",
    );
  });

  it("strips newline, fullwidth delimiter, enumeration comma, and semicolon formats", () => {
    const stemNewlines = [
      "下列最适合展示连续时间变化趋势的图表是（ ）。",
      "A、柱状图；",
      "B、折线图；",
      "C、饼图；",
      "D、雷达图。",
    ].join("\n");
    expect(stripTrailingInlineOptions(stemNewlines, chartOptions)).toBe(
      "下列最适合展示连续时间变化趋势的图表是（ ）。",
    );

    const stemFullwidth = "最合适的图表是（ ）\nＡ．柱状图  Ｂ．折线图  Ｃ．饼图  Ｄ．雷达图";
    expect(stripTrailingInlineOptions(stemFullwidth, chartOptions)).toBe("最合适的图表是（ ）");

    const stemParenLabels = "下列可选图表为：（A）柱状图 （B）折线图 （C）饼图 （D）雷达图";
    expect(stripTrailingInlineOptions(stemParenLabels, chartOptions)).toBe("下列可选图表为：");
  });

  it("strips HTML <br>/<p>/<strong> wrapped trailing inline options while keeping balanced HTML", () => {
    const stemBr = "下列图表类型中最合适的是（ ）。<br/>A. 柱状图  B. 折线图  C. 饼图  D. 雷达图";
    expect(stripTrailingInlineOptions(stemBr, chartOptions)).toBe("下列图表类型中最合适的是（ ）。");

    const stemSeparateP = "<p>下列图表类型中最合适的是（ ）。</p><p>A.柱状图 B.折线图 C.饼图 D.雷达图</p>";
    expect(stripTrailingInlineOptions(stemSeparateP, chartOptions)).toBe("<p>下列图表类型中最合适的是（ ）。</p>");

    const stemSharedP = "<p>下列图表类型中最合适的是（ ）。<br/>A.柱状图 B.折线图 C.饼图 D.雷达图</p>";
    expect(stripTrailingInlineOptions(stemSharedP, chartOptions)).toBe("<p>下列图表类型中最合适的是（ ）。</p>");

    const stemBold = "请选出合适图表：\n<strong>A.</strong>柱状图 <strong>B.</strong>折线图 <strong>C.</strong>饼图 <strong>D.</strong>雷达图";
    expect(stripTrailingInlineOptions(stemBold, chartOptions)).toBe("请选出合适图表：");

    const stemMdBold = "请选出合适图表：**A.** 柱状图 **B.** 折线图 **C.** 饼图 **D.** 雷达图";
    expect(stripTrailingInlineOptions(stemMdBold, chartOptions)).toBe("请选出合适图表：");
  });

  it("strips inline options with zero spaces between CJK options, code/operators, or parenthesized list", () => {
    const stemTight = "应选用（ ）。A.柱状图B.折线图C.饼图D.雷达图";
    expect(stripTrailingInlineOptions(stemTight, chartOptions)).toBe("应选用（ ）。");

    const codeOpts = [
      { label: "A", text: "**" },
      { label: "B", text: "//" },
      { label: "C", text: "x >= 10" },
      { label: "D", text: "C++" },
    ];
    const stemCode = "Python 中表示幂运算的符号是（ ）。A. `**` B. `//` C. x &gt;= 10 D. C++";
    expect(stripTrailingInlineOptions(stemCode, codeOpts)).toBe("Python 中表示幂运算的符号是（ ）。");

    const stemWrappedParen = "下列图表类型中最合适的是（A.柱状图 B.折线图 C.饼图 D.雷达图）。";
    expect(stripTrailingInlineOptions(stemWrappedParen, chartOptions)).toBe("下列图表类型中最合适的是（ ）。");

    const stemSpaceDelim = "最合适的图表是（ ）。\nA 柱状图  B 折线图  C 饼图  D 雷达图";
    expect(stripTrailingInlineOptions(stemSpaceDelim, chartOptions)).toBe("最合适的图表是（ ）。");

    const mixedWidthOpts = [
      { label: "A", text: "A. 局域网（LAN）" },
      { label: "B", text: "B. 广域网（WAN）" },
      { label: "C", text: "C. 城域网（MAN）" },
    ];
    const stemMixed = "校园网通常属于（ ）。A.局域网(LAN) B.广域网(WAN) C.城域网(MAN)";
    expect(stripTrailingInlineOptions(stemMixed, mixedWidthOpts)).toBe("校园网通常属于（ ）。");
  });

  it("strips only the trailing option list even when an earlier sentence mentions one option", () => {
    const stem = "小王先尝试了 A.柱状图，但发现不够直观，应改为（ ）。\nA.柱状图 B.折线图 C.饼图 D.雷达图";
    expect(stripTrailingInlineOptions(stem, chartOptions)).toBe(
      "小王先尝试了 A.柱状图，但发现不够直观，应改为（ ）。",
    );
  });

  it("preserves stems that mention A/B plans, Figure A, or non-matching option text", () => {
    const abPlan = "小明设计了 A/B 两种方案，如图 A 所示，请比较方案 A 与方案 B 的传输效率。";
    expect(stripTrailingInlineOptions(abPlan, chartOptions)).toBe(abPlan);

    const mismatchedText = "请从下列水果中选出最喜欢的：A.苹果 B.香蕉 C.橙子 D.西瓜";
    expect(stripTrailingInlineOptions(mismatchedText, chartOptions)).toBe(mismatchedText);

    const partialOptions = "下面先比较两种图表：A.柱状图 B.折线图";
    expect(stripTrailingInlineOptions(partialOptions, chartOptions)).toBe(partialOptions);

    const midSentence = "已知有 A.柱状图 B.折线图 C.饼图 D.雷达图 四种常见图表，请分析哪种最适合展示占比。";
    expect(stripTrailingInlineOptions(midSentence, chartOptions)).toBe(midSentence);

    const compareTwo = "请比较 A.柱状图与 B.折线图的区别";
    expect(
      stripTrailingInlineOptions(compareTwo, [
        { label: "A", text: "柱状图" },
        { label: "B", text: "折线图" },
      ]),
    ).toBe(compareTwo);
  });

  it("preserves stem when options < 2, tail contains an image, or stripping would empty the stem", () => {
    const stem = "请选择：A.柱状图 B.折线图";
    expect(stripTrailingInlineOptions(stem, [])).toBe(stem);
    expect(stripTrailingInlineOptions(stem, [{ label: "A", text: "柱状图" }])).toBe(stem);

    const onlyOptions = "A.柱状图 B.折线图 C.饼图 D.雷达图";
    expect(stripTrailingInlineOptions(onlyOptions, chartOptions)).toBe(onlyOptions);

    const withImage = "如图所示：<img src='/a.png' /> A.柱状图 B.折线图 C.饼图 D.雷达图";
    expect(stripTrailingInlineOptions(withImage, chartOptions)).toBe("如图所示：<img src='/a.png' />");

    const imageInsideTail = "请选择：A.柱状图 <img src='/b.png' /> B.折线图 C.饼图 D.雷达图";
    expect(stripTrailingInlineOptions(imageInsideTail, chartOptions)).toBe(imageInsideTail);
  });
});
