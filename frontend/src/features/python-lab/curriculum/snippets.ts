export type SnippetCategoryId =
  | "io"
  | "sequence"
  | "branch"
  | "loop"
  | "structure"
  | "algorithm";

export type SnippetCategory = {
  id: SnippetCategoryId;
  label: string;
  unit: string;
};

export type CodeSnippet = {
  id: string;
  category: SnippetCategoryId;
  unitTag: string;
  label: string;
  shortLabel?: string;
  description: string;
  featured?: boolean;
  code: string;
};

export const SNIPPET_CATEGORIES: SnippetCategory[] = [
  { id: "io", label: "输入与输出", unit: "必修1" },
  { id: "sequence", label: "变量与顺序", unit: "必修1" },
  { id: "branch", label: "选择结构", unit: "必修1" },
  { id: "loop", label: "循环结构", unit: "必修1" },
  { id: "structure", label: "常用数据结构", unit: "选必1" },
  { id: "algorithm", label: "函数与经典算法", unit: "选必1" },
];

export const PYTHON_CODE_SNIPPETS: CodeSnippet[] = [
  // 一、输入与输出（4）
  {
    id: "input-int",
    category: "io",
    unitTag: "必修1",
    label: "整数输入",
    shortLabel: "+input",
    description: "从键盘读入整数并输出提示",
    featured: true,
    code: 'n = int(input("请输入整数 n: "))\nprint("输入值为:", n)',
  },
  {
    id: "input-float",
    category: "io",
    unitTag: "必修1",
    label: "小数输入与保留两位",
    description: "读取浮点数并使用 round() 保留两位小数",
    code: 'val = float(input("请输入数值: "))\nprint("保留两位小数:", round(val, 2))',
  },
  {
    id: "input-multi",
    category: "io",
    unitTag: "必修1",
    label: "单行读入两个整数",
    description: "使用 split() 与 map() 读取同行两个数值",
    code: 'a, b = map(int, input("请输入两个整数(空格分隔): ").split())\nprint("两数之和:", a + b)',
  },
  {
    id: "print-out",
    category: "io",
    unitTag: "必修1",
    label: "标准打印输出",
    shortLabel: "+print",
    description: "输出运算结果与说明文字",
    featured: true,
    code: 'ans = 0\nprint("计算结果:", ans)',
  },

  // 二、变量与顺序运算（4）
  {
    id: "swap-tuple",
    category: "sequence",
    unitTag: "必修1",
    label: "两变量值交换",
    description: "Python 元组解包实现两数交换",
    code: "a, b = b, a",
  },
  {
    id: "digit-split",
    category: "sequence",
    unitTag: "必修1",
    label: "三位数数位拆分",
    description: "利用整除 // 与取余 % 提取百位、十位、个位",
    code: "bai = n // 100\nshi = n // 10 % 10\nge = n % 10",
  },
  {
    id: "sum-counter",
    category: "sequence",
    unitTag: "必修1",
    label: "累加器与计数器初始化",
    description: "算法循环前常用的总和与计数初值设置",
    code: "total = 0\ncnt = 0",
  },
  {
    id: "extrema-init",
    category: "sequence",
    unitTag: "必修1",
    label: "最值初值设定",
    description: "以序列首元素初始化最大、最小值打擂台变量",
    code: "max_val = nums[0]\nmin_val = nums[0]",
  },

  // 三、选择（分支）结构（4）
  {
    id: "if-single",
    category: "branch",
    unitTag: "必修1",
    label: "单分支 if",
    shortLabel: "+if",
    description: "满足条件时执行指定操作",
    featured: true,
    code: 'if cond:\n    print("满足条件")',
  },
  {
    id: "if-else",
    category: "branch",
    unitTag: "必修1",
    label: "双分支 if-else",
    shortLabel: "+if-else",
    description: "条件成立走「是」分支，否则走「否」分支",
    featured: true,
    code: 'if cond:\n    print("满足条件")\nelse:\n    print("不满足条件")',
  },
  {
    id: "if-elif-else",
    category: "branch",
    unitTag: "必修1",
    label: "多分支分段判定",
    description: "分段区间判定成绩等级或阶梯计费标准",
    code: 'if score >= 90:\n    level = "优秀"\nelif score >= 60:\n    level = "合格"\nelse:\n    level = "待提高"',
  },
  {
    id: "compound-cond",
    category: "branch",
    unitTag: "必修1",
    label: "复合逻辑条件（闰年）",
    description: "使用 and / or / != 组合多条件表达式",
    code: 'if (year % 4 == 0 and year % 100 != 0) or (year % 400 == 0):\n    print("是闰年")',
  },

  // 四、循环结构（5）
  {
    id: "for",
    category: "loop",
    unitTag: "必修1",
    label: "for 计数循环",
    shortLabel: "+for",
    description: "从 0 到 n-1 重复执行指定次数",
    featured: true,
    code: "for i in range(5):\n    print(i)",
  },
  {
    id: "for-sum",
    category: "loop",
    unitTag: "必修1",
    label: "区间累加循环",
    description: "闭区间 [1, n] 累加求模板",
    code: 'total = 0\nfor i in range(1, n + 1):\n    total += i\nprint("累加结果:", total)',
  },
  {
    id: "while",
    category: "loop",
    unitTag: "必修1",
    label: "while 条件循环",
    shortLabel: "+while",
    description: "先判断循环条件，再执行并更新步长",
    featured: true,
    code: "i = 1\nwhile i <= 5:\n    print(i)\n    i += 1",
  },
  {
    id: "flag-break",
    category: "loop",
    unitTag: "必修1",
    label: "标志变量 + break",
    description: "利用 bool 标志与 break 在判定成立时提前结束循环",
    code: "flag = True\nfor i in range(2, n):\n    if n % i == 0:\n        flag = False\n        break",
  },
  {
    id: "nested-for",
    category: "loop",
    unitTag: "必修1",
    label: "双重嵌套循环",
    description: "外层控制行、内层控制列的典型二维循环框架",
    code: 'for i in range(1, 5):\n    for j in range(1, i + 1):\n        print(str(j) + "*" + str(i) + "=" + str(i * j), end="  ")\n    print()',
  },

  // 五、常用数据结构（6）
  {
    id: "list-loop",
    category: "structure",
    unitTag: "选必1",
    label: "列表下标遍历",
    description: "用下标 i 同步追踪数组位置与元素值",
    code: 'nums = [12, 25, 18, 30]\nfor i in range(len(nums)):\n    print("下标:", i, "元素:", nums[i])',
  },
  {
    id: "list-append",
    category: "structure",
    unitTag: "选必1",
    label: "列表动态追加",
    description: "向列表尾部添加新元素并查询当前长度",
    code: 'items = []\nitems.append(10)\nprint("列表内容:", items, "长度:", len(items))',
  },
  {
    id: "ord-chr",
    category: "structure",
    unitTag: "必修1",
    label: "字符编码转换 ord/chr",
    description: "获取 ASCII 编码及计算字母表偏移字符",
    code: 'ch = "A"\ncode = ord(ch)\nprint(ch, "的编码为:", code, "右移3位:", chr(code + 3))',
  },
  {
    id: "dict-freq",
    category: "structure",
    unitTag: "选必1",
    label: "字典频次统计",
    description: "使用 in 判断字典键是否存在以统计出现次数",
    code: "counts = {}\nfor ch in text:\n    if ch in counts:\n        counts[ch] += 1\n    else:\n        counts[ch] = 1",
  },
  {
    id: "stack-ops",
    category: "structure",
    unitTag: "选必1",
    label: "栈（入栈 / 出栈）",
    description: "用列表 append() 与 pop() 模拟后进先出栈操作",
    code: 'stack = []\nstack.append(10)\ntop = stack.pop()\nprint("出栈元素:", top)',
  },
  {
    id: "queue-ops",
    category: "structure",
    unitTag: "选必1",
    label: "队列（入队 / 出队）",
    description: "用列表 append() 与 pop(0) 模拟先进先出队列",
    code: 'queue = []\nqueue.append("A01")\nhead = queue.pop(0)\nprint("队首出队:", head)',
  },

  // 六、函数与经典算法骨架（5）
  {
    id: "def",
    category: "algorithm",
    unitTag: "选必1",
    label: "自定义函数 def",
    shortLabel: "+def",
    description: "定义带参数和 return 返回值的自定义函数",
    featured: true,
    code: "def solve(x):\n    return x * 2\n\nprint(solve(5))",
  },
  {
    id: "seq-search",
    category: "algorithm",
    unitTag: "选必1",
    label: "顺序查找骨架",
    description: "从头到尾逐个比对目标值并返回首个匹配下标",
    code: "pos = -1\nfor i in range(len(arr)):\n    if arr[i] == target:\n        pos = i\n        break",
  },
  {
    id: "binary-search",
    category: "algorithm",
    unitTag: "选必1",
    label: "二分查找骨架",
    description: "有序列表折半缩小查找区间 [left, right]",
    code: "left, right = 0, len(arr) - 1\npos = -1\nwhile left <= right:\n    mid = (left + right) // 2\n    if arr[mid] == target:\n        pos = mid\n        break\n    elif arr[mid] < target:\n        left = mid + 1\n    else:\n        right = mid - 1",
  },
  {
    id: "bubble-sort",
    category: "algorithm",
    unitTag: "选必1",
    label: "冒泡排序骨架",
    description: "相邻两两比较并交换逆序元素",
    code: "n = len(arr)\nfor i in range(n - 1):\n    for j in range(n - 1 - i):\n        if arr[j] > arr[j + 1]:\n            arr[j], arr[j + 1] = arr[j + 1], arr[j]",
  },
  {
    id: "recursion-tpl",
    category: "algorithm",
    unitTag: "选必1",
    label: "递归函数骨架",
    description: "包含明确递归出口与递归调用的经典模板",
    code: "def f(n):\n    if n <= 1:\n        return 1\n    return n * f(n - 1)",
  },
];

export const FEATURED_SNIPPETS: CodeSnippet[] = PYTHON_CODE_SNIPPETS.filter(
  (s) => s.featured,
);
