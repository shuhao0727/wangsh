export type CodeSnippet = {
  id: string;
  label: string;
  description: string;
  code: string;
};

export const PYTHON_CODE_SNIPPETS: CodeSnippet[] = [
  {
    id: "input",
    label: "+输入",
    description: "插入标准键盘输入与输出语句",
    code: 'val = input("请输入内容: ")\nprint("你输入了:", val)',
  },
  {
    id: "if-else",
    label: "+分支",
    description: "插入 if-else 双分支条件结构",
    code: 'if condition:\n    print("满足条件")\nelse:\n    print("不满足条件")',
  },
  {
    id: "for",
    label: "+for",
    description: "插入固定次数的 for 计数循环",
    code: "for i in range(5):\n    print(i)",
  },
  {
    id: "while",
    label: "+while",
    description: "插入带计数守卫的 while 条件循环",
    code: "n = 0\nwhile n < 5:\n    print(n)\n    n += 1",
  },
  {
    id: "list-loop",
    label: "+列表遍历",
    description: "插入带下标的列表遍历框架",
    code: "nums = [1, 2, 3, 4]\nfor i in range(len(nums)):\n    print(i, nums[i])",
  },
  {
    id: "def",
    label: "+函数",
    description: "插入自定义函数定义与调用模板",
    code: "def solve(x):\n    return x * 2\n\nprint(solve(5))",
  },
];
