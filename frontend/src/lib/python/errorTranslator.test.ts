import { describe, expect, it } from "vitest";
import { parseRawTraceback, translatePythonError } from "./errorTranslator";

describe("errorTranslator 中文报错翻译", () => {
  it("从 traceback 精确提取 <main> 最后行号与异常类型", () => {
    const tb = [
      "Traceback (most recent call last):",
      '  File "<main>", line 7, in <module>',
      '  File "<main>", line 3, in foo',
      "ZeroDivisionError: division by zero",
    ].join("\n");
    const parsed = parseRawTraceback(tb);
    expect(parsed.rawType).toBe("ZeroDivisionError");
    expect(parsed.rawMessage).toBe("division by zero");
    expect(parsed.line).toBe(3);
  });

  it("为高中常见错误提供清晰的中文标题与修改建议", () => {
    const nameErr = translatePythonError({
      rawType: "NameError",
      rawMessage: "name 'totl' is not defined",
      line: 4,
    });
    expect(nameErr.title).toContain("totl");
    expect(nameErr.line).toBe(4);
    expect(nameErr.suggestion).toContain("拼写");

    const idxErr = translatePythonError({
      rawType: "IndexError",
      rawMessage: "list index out of range",
      line: 5,
    });
    expect(idxErr.title).toContain("越界");

    const indentErr = translatePythonError({
      rawType: "IndentationError",
      rawMessage: "expected an indented block",
      line: 2,
    });
    expect(indentErr.title).toContain("缩进");

    const syntaxErr = translatePythonError({
      rawType: "SyntaxError",
      rawMessage: "expected ':'",
      line: 1,
    });
    expect(syntaxErr.suggestion).toContain("冒号");
  });

  it("未命中特定规则时安全兜底并保留原始消息", () => {
    const custom = translatePythonError({
      rawText: 'File "<main>", line 9\nCustomError: something wrong',
    });
    expect(custom.title).toContain("CustomError");
    expect(custom.explanation).toBe("something wrong");
    expect(custom.line).toBe(9);
  });
});
