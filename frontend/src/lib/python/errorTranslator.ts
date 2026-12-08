export type FriendlyPythonError = {
  title: string;
  explanation: string;
  suggestion: string;
  rawType: string;
  rawMessage: string;
  line?: number;
};

type ErrorRule = {
  match: (rawType: string, rawMsg: string) => boolean;
  build: (rawType: string, rawMsg: string, line?: number) => FriendlyPythonError;
};

function extractQuotedName(msg: string): string | null {
  const m = msg.match(/'([^']+)'/);
  return m ? m[1] : null;
}

const ERROR_RULES: ErrorRule[] = [
  {
    match: (t) => t === "IndentationError" || t === "TabError",
    build: (rawType, rawMessage, line) => ({
      title: "缩进不规范",
      explanation: "Python 依靠行首空格数量划分代码块（如 if、for、def 内部），同一层级缩进不一致或混用了 Tab 与空格会触发此错误。",
      suggestion: "请统一使用 4 个空格缩进，并检查上一行末尾是否漏掉冒号 `:` 或多打/少打了空格。",
      rawType,
      rawMessage,
      line,
    }),
  },
  {
    match: (t) => t === "SyntaxError",
    build: (rawType, rawMessage, line) => {
      let suggestion = "请核对报错行及其上一行：检查括号 `()`/`[]` 是否成对闭合、中文引号/冒号是否误输成全角符号。";
      if (/expected ':'/i.test(rawMessage) || /invalid syntax/i.test(rawMessage)) {
        suggestion = "常见原因：`if` / `elif` / `else` / `for` / `while` / `def` 行尾漏写英文冒号 `:`，或把判断相等 `==` 写成了赋值 `=`。";
      } else if (/unterminated string/i.test(rawMessage) || /EOL while scanning/i.test(rawMessage)) {
        suggestion = "字符串引号没有成对闭合，请检查行尾是否漏了单引号或双引号。";
      } else if (/was never closed/i.test(rawMessage)) {
        suggestion = "左括号或左方括号没有闭合，请向后或向上检查配对括号。";
      }
      return {
        title: "语法有误（无法解析）",
        explanation: "代码写法不符合 Python 语法规则，程序还不能开始执行。",
        suggestion,
        rawType,
        rawMessage,
        line,
      };
    },
  },
  {
    match: (t) => t === "NameError",
    build: (rawType, rawMessage, line) => {
      const name = extractQuotedName(rawMessage);
      return {
        title: name ? `变量或函数「${name}」未定义` : "使用了未定义的名称",
        explanation: `Python 在当前作用域找不到名为 ${name ? `\`${name}\`` : "该"} 的变量或函数。`,
        suggestion: "请检查是否拼写错误、大小写不一致、忘记先赋值再使用，或忘记加引号把文本写成了字符串。",
        rawType,
        rawMessage,
        line,
      };
    },
  },
  {
    match: (t) => t === "UnboundLocalError",
    build: (rawType, rawMessage, line) => ({
      title: "局部变量未先赋值就被读取",
      explanation: "函数内给某个同名变量赋过值，但在这之前就尝试读取它，Python 会将其视为局部未初始化变量。",
      suggestion: "若想在函数内修改外部变量，请先考虑通过参数传入并 return 返回，或确认函数内已提前赋初值。",
      rawType,
      rawMessage,
      line,
    }),
  },
  {
    match: (t) => t === "TypeError",
    build: (rawType, rawMessage, line) => {
      let suggestion = "请用单步调试查看参与运算的变量类型（str / int / list），确保类型匹配后再操作。";
      if (/can only concatenate str/i.test(rawMessage) || /unsupported operand type/i.test(rawMessage)) {
        suggestion = "字符串和数字不能直接用 `+` 相加，请用 `str(...)` 转文本、用 `int(...)` / `float(...)` 转数字，或改用 `f\"{...}\"`。";
      } else if (/not subscriptable/i.test(rawMessage)) {
        suggestion = "只有列表、字符串、字典等容器才可以用 `[]` 取下标，整数或 None 不能写 `[i]`。";
      } else if (/not callable/i.test(rawMessage)) {
        suggestion = "不能把普通变量当函数加括号调用；请检查是否把变量命名为 `list`、`sum`、`input` 等覆盖了内置函数。";
      }
      return {
        title: "数据类型不匹配",
        explanation: "对某种类型的变量执行了它不支持的运算或调用。",
        suggestion,
        rawType,
        rawMessage,
        line,
      };
    },
  },
  {
    match: (t) => t === "ValueError",
    build: (rawType, rawMessage, line) => ({
      title: "数值或格式转换失败",
      explanation: "函数收到的参数类型虽对，但具体内容无法合法处理（例如把 `'abc'` 传给 `int()`）。",
      suggestion: "若使用了 `input()`，请检查输入数据是否包含非数字字符、多余空格或空行。",
      rawType,
      rawMessage,
      line,
    }),
  },
  {
    match: (t) => t === "IndexError",
    build: (rawType, rawMessage, line) => ({
      title: "列表或字符串下标越界",
      explanation: "访问的下标超出了序列的有效范围（合法下标从 `0` 到 `len(序列) - 1`）。",
      suggestion: "请检查循环条件中 `range(...)` 边界或 `nums[j + 1]` 等写法，可用单步调试观察下标变量的变化。",
      rawType,
      rawMessage,
      line,
    }),
  },
  {
    match: (t) => t === "KeyError",
    build: (rawType, rawMessage, line) => {
      const key = extractQuotedName(rawMessage);
      return {
        title: key ? `字典中不存在键「${key}」` : "字典键不存在",
        explanation: "使用 `d[key]` 直接读取时，字典里必须已经存在该键。",
        suggestion: "安全读取建议使用 `d.get(key, 默认值)`，或先用 `if key in d:` 判断。",
        rawType,
        rawMessage,
        line,
      };
    },
  },
  {
    match: (t) => t === "ZeroDivisionError",
    build: (rawType, rawMessage, line) => ({
      title: "除数不能为 0",
      explanation: "进行了除以 `0` 或对 `0` 取余数 `% 0` / 整除 `// 0` 的运算。",
      suggestion: "请检查分母变量的值，或在除法前加上 `if b != 0:` 保护。",
      rawType,
      rawMessage,
      line,
    }),
  },
  {
    match: (t) => t === "RecursionError",
    build: (rawType, rawMessage, line) => ({
      title: "递归层数过深（无限递归）",
      explanation: "函数自己调用自己超过了最大调用栈限制，没有正确触达终止条件。",
      suggestion: "请核对递归函数的终止条件（如 `if n <= 1: return 1`）以及每次递归是否让问题规模缩小。",
      rawType,
      rawMessage,
      line,
    }),
  },
  {
    match: (t) => t === "AttributeError",
    build: (rawType, rawMessage, line) => ({
      title: "对象没有这个属性或方法",
      explanation: "尝试访问对象不存在的方法或属性（常见如对整数或 None 调用 `.append()` / `.split()`）。",
      suggestion: "请确认变量当前的真实类型，并核对方法名拼写。",
      rawType,
      rawMessage,
      line,
    }),
  },
  {
    match: (t) => t === "ModuleNotFoundError" || t === "ImportError",
    build: (rawType, rawMessage, line) => ({
      title: "找不到要导入的模块",
      explanation: "当前纯浏览器运行环境内置了 Python 标准库（如 `math`、`random`、`collections`），未安装该第三方扩展库。",
      suggestion: "请检查模块名拼写是否正确，或改用 Python 标准库实现。",
      rawType,
      rawMessage,
      line,
    }),
  },
];

/**
 * 解析 Pyodide 返回的原始异常文本，提取异常类型、行号并生成中文教学提示。
 */
export function parseRawTraceback(rawError: string): {
  rawType: string;
  rawMessage: string;
  line?: number;
} {
  const text = String(rawError || "").trim();
  if (!text) {
    return { rawType: "Error", rawMessage: "运行出错" };
  }

  let line: number | undefined;
  const mainLineMatches = [...text.matchAll(/File "<main>", line (\d+)/g)];
  if (mainLineMatches.length > 0) {
    const parsed = Number(mainLineMatches[mainLineMatches.length - 1][1]);
    if (Number.isFinite(parsed) && parsed > 0) line = parsed;
  }

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const lastLine = lines[lines.length - 1] || text;
  const typeMatch = lastLine.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$/);
  if (typeMatch) {
    return {
      rawType: typeMatch[1],
      rawMessage: typeMatch[2] || typeMatch[1],
      line,
    };
  }
  return { rawType: "RuntimeError", rawMessage: lastLine, line };
}

export function translatePythonError(params: {
  rawType?: string;
  rawMessage?: string;
  rawText?: string;
  line?: number;
}): FriendlyPythonError {
  const parsed = params.rawText ? parseRawTraceback(params.rawText) : null;
  const rawType = params.rawType || parsed?.rawType || "RuntimeError";
  const rawMessage = params.rawMessage || parsed?.rawMessage || params.rawText || "运行出错";
  const line = params.line ?? parsed?.line;

  const rule = ERROR_RULES.find((r) => r.match(rawType, rawMessage));
  if (rule) {
    return rule.build(rawType, rawMessage, line);
  }

  return {
    title: `运行遇到 ${rawType}`,
    explanation: rawMessage,
    suggestion: "可使用「单步调试」逐行观察变量变化定位原因，或点击「问 AI 助教」获取排查提示。",
    rawType,
    rawMessage,
    line,
  };
}
