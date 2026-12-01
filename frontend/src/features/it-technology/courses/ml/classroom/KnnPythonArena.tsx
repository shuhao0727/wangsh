import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Eye,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Terminal,
  Trophy,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { LazyMonacoPythonEditor } from "@/pages/Admin/ITTechnology/pythonLab/components/LazyMonacoPythonEditor";
import { PyodideLabEngine, type EngineStatus } from "../../../lab/PyodideLabEngine";
import {
  DEFAULT_EXPERIMENT_CONFIG,
  DIMENSION_META,
  evaluateLoocv,
  getDisplayFeatureValue,
} from "./knnData";
import type { KnnStudentSample } from "./types";

interface KnnPythonArenaProps {
  samples: KnnStudentSample[];
  myProfile: [number, number, number, number, number, number];
  passedLevels: number[];
  onPassLevel: (level: number) => void;
  dataNote?: string;
}

type ArenaTab = 1 | 2 | 3 | "sandbox";

interface LevelDef {
  level: 1 | 2 | 3;
  title: string;
  goal: string;
  targetHint: string;
  blankCode: string;
  solutionCode: string;
}

const LEVELS: LevelDef[] = [
  {
    level: 1,
    title: "挑战 1 · 手写欧氏距离 + 多数投票",
    goal: "补全 2 处核心代码，让你亲手写的 KNN 在当前全班数据上跑完留一法验证，追平系统基准！",
    targetHint: "填空①：(x - y) ** 2 ；填空②：ranked[:k]",
    blankCode: `# 【挑战 1】亲手写一个真正的 KNN 分类器，接管全班预测！
# CLASS_DATA: [(姓名, [球类,力量,耐力,技巧,团队,日常], 类型), ...]

def calc_distance(a, b):
    # 填空①：计算两点欧氏距离（差值平方求和再开根号）
    return sum(___ for x, y in zip(a, b)) ** 0.5

def my_knn_predict(train_rows, query_vec, k=5):
    ranked = sorted(
        (calc_distance(query_vec, vec), label)
        for _, vec, label in train_rows
    )
    # 填空②：切出距离最近的 k 个邻居
    neighbors = ___
    votes = {}
    for _, label in neighbors:
        votes[label] = votes.get(label, 0) + 1
    return max(votes, key=votes.get)
`,
    solutionCode: `# 【挑战 1 · 参考答案】欧氏距离 + 多数投票 KNN
def calc_distance(a, b):
    return sum((x - y) ** 2 for x, y in zip(a, b)) ** 0.5

def my_knn_predict(train_rows, query_vec, k=5):
    ranked = sorted(
        (calc_distance(query_vec, vec), label)
        for _, vec, label in train_rows
    )
    neighbors = ranked[:k]
    votes = {}
    for _, label in neighbors:
        votes[label] = votes.get(label, 0) + 1
    return max(votes, key=votes.get)
`,
  },
  {
    level: 2,
    title: "挑战 2 · 升级「距离加权投票」",
    goal: "将每人 1 票改为「越近的邻居权重越大：weight = 1 / (dist + 0.05)」，在全班数据上真跑验证！",
    targetHint: "填空①：1.0 / (dist + 0.05)",
    blankCode: `# 【挑战 2】升级投票规则：让更近的邻居拥有更高话语权！
def calc_distance(a, b):
    return sum((x - y) ** 2 for x, y in zip(a, b)) ** 0.5

def my_knn_predict(train_rows, query_vec, k=6):
    ranked = sorted(
        (calc_distance(query_vec, vec), label)
        for _, vec, label in train_rows
    )
    neighbors = ranked[:k]
    scores = {}
    for dist, label in neighbors:
        # 填空①：距离越近权重越大，加 0.05 防止距离为 0 时除以零
        weight = ___
        scores[label] = scores.get(label, 0.0) + weight
    return max(scores, key=scores.get)
`,
    solutionCode: `# 【挑战 2 · 参考答案】距离加权投票 KNN
def calc_distance(a, b):
    return sum((x - y) ** 2 for x, y in zip(a, b)) ** 0.5

def my_knn_predict(train_rows, query_vec, k=6):
    ranked = sorted(
        (calc_distance(query_vec, vec), label)
        for _, vec, label in train_rows
    )
    neighbors = ranked[:k]
    scores = {}
    for dist, label in neighbors:
        weight = 1.0 / (dist + 0.05)
        scores[label] = scores.get(label, 0.0) + weight
    return max(scores, key=scores.get)
`,
  },
  {
    level: 3,
    title: "挑战 3 · 手写 Min-Max 归一化破量纲陷阱",
    goal: "注入的是「耐力改按 0~14000 米计」的翻车数据。补全 Min-Max 归一化，把准确率拉回正常水平！",
    targetHint: "填空①：(row[1][j] - col_min) / span",
    blankCode: `# 【挑战 3】破解量纲陷阱：CLASS_DATA 的第 3 项（耐力）已被放大成 0~14000 米！
def min_max_normalize(rows):
    # rows: [(name, [f0..f5], label), ...]
    n_dims = len(rows[0][1])
    scaled_vecs = [[0.0] * n_dims for _ in rows]
    for j in range(n_dims):
        col = [r[1][j] for r in rows]
        col_min, col_max = min(col), max(col)
        span = (col_max - col_min) or 1.0
        for i, row in enumerate(rows):
            # 填空①：将第 j 列线性缩放到 [0, 1] 区间
            scaled_vecs[i][j] = ___
    return [(rows[i][0], scaled_vecs[i], rows[i][2]) for i in range(len(rows))]

def calc_distance(a, b):
    return sum((x - y) ** 2 for x, y in zip(a, b)) ** 0.5

def my_knn_predict(train_rows, query_vec, k=5):
    ranked = sorted(
        (calc_distance(query_vec, vec), label)
        for _, vec, label in train_rows
    )
    votes = {}
    for _, label in ranked[:k]:
        votes[label] = votes.get(label, 0) + 1
    return max(votes, key=votes.get)
`,
    solutionCode: `# 【挑战 3 · 参考答案】手写 Min-Max 归一化破量纲陷阱
def min_max_normalize(rows):
    n_dims = len(rows[0][1])
    scaled_vecs = [[0.0] * n_dims for _ in rows]
    for j in range(n_dims):
        col = [r[1][j] for r in rows]
        col_min, col_max = min(col), max(col)
        span = (col_max - col_min) or 1.0
        for i, row in enumerate(rows):
            scaled_vecs[i][j] = (row[1][j] - col_min) / span
    return [(rows[i][0], scaled_vecs[i], rows[i][2]) for i in range(len(rows))]

def calc_distance(a, b):
    return sum((x - y) ** 2 for x, y in zip(a, b)) ** 0.5

def my_knn_predict(train_rows, query_vec, k=5):
    ranked = sorted(
        (calc_distance(query_vec, vec), label)
        for _, vec, label in train_rows
    )
    votes = {}
    for _, label in ranked[:k]:
        votes[label] = votes.get(label, 0) + 1
    return max(votes, key=votes.get)
`,
  },
];

const SANDBOX_TEMPLATES: { id: string; label: string; code: string }[] = [
  {
    id: "predict_me",
    label: "预测「我自己」并列最近 5 位邻居",
    code: [
      "# 自由试验场：已自动注入 CLASS_DATA、MY_PROFILE 和 DIM_NAMES",
      'print("当前数据集人数:", len(CLASS_DATA))',
      'print("我的运动画像:", dict(zip(DIM_NAMES, MY_PROFILE)))',
      "",
      "def dist_l2(a, b):",
      "    return sum((x - y) ** 2 for x, y in zip(a, b)) ** 0.5",
      "",
      "ranked = sorted(",
      "    (dist_l2(MY_PROFILE, vec), name, label)",
      "    for name, vec, label in CLASS_DATA",
      ")",
      "K = 5",
      "print()",
      'print(f"离我最近的 {K} 位同学：")',
      "votes = {}",
      "for d, name, label in ranked[:K]:",
      '    print(f"  - {name:6s} | 类型: {label:6s} | 距离: {d:.2f}")',
      "    votes[label] = votes.get(label, 0) + 1",
      "",
      "best = max(votes, key=votes.get)",
      "print()",
      'print(f"=> KNN (K={K}) 预测结果：【{best}】")',
      'print(f"   票数分布: {votes}")',
      "",
    ].join("\n"),
  },
  {
    id: "sweep_k",
    label: "扫描 K=1~15 找当前数据最优 K",
    code: [
      "# 自由试验场：用纯 Python 扫描 K=1..15 的留一法准确率",
      "def dist_l2(a, b):",
      "    return sum((x - y) ** 2 for x, y in zip(a, b)) ** 0.5",
      "",
      "def loocv(k):",
      "    hit = 0",
      "    for i, (_, vec, true_label) in enumerate(CLASS_DATA):",
      "        ranked = sorted(",
      "            (dist_l2(vec, v), lbl)",
      "            for j, (_, v, lbl) in enumerate(CLASS_DATA)",
      "            if j != i",
      "        )",
      "        votes = {}",
      "        for _, lbl in ranked[:k]:",
      "            votes[lbl] = votes.get(lbl, 0) + 1",
      "        if max(votes, key=votes.get) == true_label:",
      "            hit += 1",
      "    return hit / len(CLASS_DATA) * 100.0",
      "",
      "best_k, best_acc = 1, -1.0",
      "for k in range(1, min(16, len(CLASS_DATA))):",
      "    acc = loocv(k)",
      '    bar = "█" * int(acc // 5)',
      '    print(f"K={k:2d} | {acc:5.1f}% | {bar}")',
      "    if acc > best_acc:",
      "        best_k, best_acc = k, acc",
      "",
      "print()",
      'print(f"最优结果：K={best_k} -> {best_acc:.1f}%")',
      "",
    ].join("\n"),
  },
  {
    id: "compare_metrics",
    label: "对比欧氏 L2 vs 曼哈顿 L1 vs 切比雪夫 L∞",
    code: [
      "# 自由试验场：一次对比 3 种距离公式在当前数据上的表现",
      "def dist_l2(a, b):",
      "    return sum((x - y) ** 2 for x, y in zip(a, b)) ** 0.5",
      "",
      "def dist_l1(a, b):",
      "    return sum(abs(x - y) for x, y in zip(a, b))",
      "",
      "def dist_linf(a, b):",
      "    return max(abs(x - y) for x, y in zip(a, b))",
      "",
      "metrics = {",
      '    "欧氏 L2  ": dist_l2,',
      '    "曼哈顿 L1": dist_l1,',
      '    "切比雪夫 ": dist_linf,',
      "}",
      "",
      "K = 5",
      "n = len(CLASS_DATA)",
      "for name, fn in metrics.items():",
      "    hit = 0",
      "    for i, (_, vec, true_label) in enumerate(CLASS_DATA):",
      "        ranked = sorted(",
      "            (fn(vec, v), lbl)",
      "            for j, (_, v, lbl) in enumerate(CLASS_DATA)",
      "            if j != i",
      "        )",
      "        votes = {}",
      "        for _, lbl in ranked[:K]:",
      "            votes[lbl] = votes.get(lbl, 0) + 1",
      "        if max(votes, key=votes.get) == true_label:",
      "            hit += 1",
      '    print(f"{name} (K={K}) -> {hit / n * 100:.1f}% ({hit}/{n})")',
      "",
    ].join("\n"),
  },
];

export const KnnPythonArena: React.FC<KnnPythonArenaProps> = ({
  samples,
  myProfile,
  passedLevels,
  onPassLevel,
  dataNote,
}) => {
  const [activeTab, setActiveTab] = useState<ArenaTab>(1);
  const [codeByTab, setCodeByTab] = useState<Record<string, string>>({
    "1": LEVELS[0].blankCode,
    "2": LEVELS[1].blankCode,
    "3": LEVELS[2].blankCode,
    sandbox: SANDBOX_TEMPLATES[0].code,
  });
  const [status, setStatus] = useState<EngineStatus>("idle");
  const [stdout, setStdout] = useState<string>("");
  const [errorText, setErrorText] = useState<string>("");
  const [lastPassed, setLastPassed] = useState<boolean>(false);

  const engineRef = useRef<PyodideLabEngine | null>(null);

  useEffect(() => {
    return () => {
      engineRef.current?.terminate();
      engineRef.current = null;
    };
  }, []);

  const isSandbox = activeTab === "sandbox";
  const currentDef = !isSandbox
    ? LEVELS.find((l) => l.level === activeTab) ?? LEVELS[0]
    : null;
  const currentCode = codeByTab[String(activeTab)] ?? "";

  const baselineAcc = useMemo(() => {
    if (activeTab === 1) {
      return evaluateLoocv(samples, { ...DEFAULT_EXPERIMENT_CONFIG, k: 5, featureScope: "6d" })
        .accuracy;
    }
    if (activeTab === 2) {
      return evaluateLoocv(samples, {
        ...DEFAULT_EXPERIMENT_CONFIG,
        k: 6,
        featureScope: "6d",
        voting: "distance",
      }).accuracy;
    }
    if (activeTab === 3) {
      return evaluateLoocv(samples, {
        ...DEFAULT_EXPERIMENT_CONFIG,
        k: 5,
        featureScope: "6d",
        scaleTrap: true,
        normalize: true,
        scaling: "minmax",
      }).accuracy;
    }
    return evaluateLoocv(samples, { ...DEFAULT_EXPERIMENT_CONFIG, k: 5, featureScope: "6d" })
      .accuracy;
  }, [samples, activeTab]);

  const handleRun = async () => {
    if (!isSandbox && currentCode.includes("___")) {
      setErrorText(
        "代码里还有未填完的「___」空缺，请先补全，或点击「填入参考答案」体验真跑全班评测。",
      );
      setStdout("");
      setLastPassed(false);
      return;
    }
    if (!engineRef.current) {
      engineRef.current = new PyodideLabEngine({ onStatusChange: setStatus });
    }
    setErrorText("");
    setStdout("");
    setLastPassed(false);

    const pyRows = samples.map((s) => [
      s.name,
      s.features.map((v, idx) =>
        activeTab === 3 ? getDisplayFeatureValue(v, idx, true, s.id) : v,
      ),
      s.label,
    ]);
    const dimNames = DIMENSION_META.map((d) => d.name);

    let script = "";
    if (isSandbox) {
      script = `
CLASS_DATA = ${JSON.stringify(pyRows)}
MY_PROFILE = ${JSON.stringify(myProfile)}
DIM_NAMES = ${JSON.stringify(dimNames)}
${currentCode}
`;
    } else {
      const passThreshold = Math.max(40, baselineAcc - 6);
      script = `
CLASS_DATA = ${JSON.stringify(pyRows)}
MY_PROFILE = ${JSON.stringify(myProfile)}
DIM_NAMES = ${JSON.stringify(dimNames)}
${currentCode}

# ── 全班留一法交叉验证评测脚本（真实调用你写的函数）──
eval_rows = min_max_normalize(CLASS_DATA) if ${activeTab === 3 ? "True" : "False"} else CLASS_DATA
k_val = ${activeTab === 2 ? 6 : 5}
correct = 0
errors = []
for i, (name, vec, true_label) in enumerate(eval_rows):
    train = eval_rows[:i] + eval_rows[i+1:]
    pred = my_knn_predict(train, vec, k=k_val)
    if pred == true_label:
        correct += 1
    else:
        errors.append((name, true_label, pred))

acc = correct / len(eval_rows) * 100.0
print(f"【评测报告】已用你的 Python 代码跑完全班 {len(eval_rows)} 人留一法验证")
print(f"你的代码准确率：{acc:.1f}% ({correct}/{len(eval_rows)})  |  系统参考基准：${baselineAcc.toFixed(1)}%")
if errors:
    print("错判样本（最多展示前 5 位）：")
    for n, t, p in errors[:5]:
        print(f"  - {n}: 真实={t} -> 你的代码预测={p}")
else:
    print("零错判！完美！")
if acc >= ${passThreshold.toFixed(1)}:
    print("__PASS_LEVEL__")
`;
    }

    const res = await engineRef.current.run(script, { helperName: "ml_lab" });
    if (!res.ok) {
      setErrorText(res.error || res.stderr || "Python 运行报错，请检查语法。");
      return;
    }
    if (isSandbox) {
      setStdout(res.stdout.trim() || "（运行成功，无 print 输出）");
      setLastPassed(false);
    } else {
      const passed = res.stdout.includes("__PASS_LEVEL__");
      setStdout(res.stdout.replace("__PASS_LEVEL__", "").trim());
      setLastPassed(passed);
      if (passed) {
        onPassLevel(activeTab);
      }
    }
  };

  return (
    <div className="space-y-5">
      {/* 3 关挑战 + 自由试验场 切换条 */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {LEVELS.map((lv) => {
          const active = activeTab === lv.level;
          const done = passedLevels.includes(lv.level);
          return (
            <button
              key={lv.level}
              type="button"
              onClick={() => {
                setActiveTab(lv.level);
                setStdout("");
                setErrorText("");
                setLastPassed(false);
              }}
              className={cn(
                "flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors",
                active
                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] hover:bg-[var(--ws-color-surface-2)]",
              )}
            >
              <div className="flex w-full items-center justify-between">
                <span className="font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
                  LEVEL {lv.level}
                </span>
                {done && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ws-color-success-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--ws-color-success)]">
                    <CheckCircle2 className="h-3 w-3" />
                    已通关
                  </span>
                )}
              </div>
              <div className="mt-1 text-xs font-semibold text-[var(--ws-color-text)]">
                {lv.title}
              </div>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => {
            setActiveTab("sandbox");
            setStdout("");
            setErrorText("");
            setLastPassed(false);
          }}
          className={cn(
            "flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors",
            isSandbox
              ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
              : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] hover:bg-[var(--ws-color-surface-2)]",
          )}
        >
          <div className="flex w-full items-center justify-between">
            <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[var(--ws-color-primary)]">
              <Sparkles className="h-3.5 w-3.5" />
              SANDBOX
            </span>
            <span className="rounded-full bg-[var(--ws-color-surface-2)] px-2 py-0.5 text-xs text-[var(--ws-color-text-secondary)]">
              自由编程
            </span>
          </div>
          <div className="mt-1 text-xs font-semibold text-[var(--ws-color-text)]">
            自由 Python 试验场（直连当前数据）
          </div>
        </button>
      </div>

      {dataNote && (
        <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-3 py-2 text-xs leading-relaxed text-[var(--ws-color-text-secondary)]">
          {dataNote}
        </div>
      )}

      {/* 主编辑与控制台 */}
      <div className="rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-3">
          <div className="space-y-1 text-xs">
            {isSandbox ? (
              <>
                <div className="font-semibold text-[var(--ws-color-text)]">
                  自由编写任意 Python 代码：已自动注入{" "}
                  <code className="rounded bg-[var(--ws-color-surface-2)] px-1 font-mono">
                    CLASS_DATA ({samples.length}人)
                  </code>
                  、
                  <code className="rounded bg-[var(--ws-color-surface-2)] px-1 font-mono">
                    MY_PROFILE ({JSON.stringify(myProfile)})
                  </code>
                  、
                  <code className="rounded bg-[var(--ws-color-surface-2)] px-1 font-mono">
                    DIM_NAMES
                  </code>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[var(--ws-color-text-tertiary)]">快速模板：</span>
                  {SANDBOX_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() =>
                        setCodeByTab((prev) => ({ ...prev, sandbox: tpl.code }))
                      }
                      className="rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2 py-0.5 text-xs font-medium text-[var(--ws-color-text-secondary)] hover:border-[var(--ws-color-primary)] hover:text-[var(--ws-color-primary)]"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="font-semibold text-[var(--ws-color-text)]">
                  {currentDef?.goal}
                </div>
                <div className="text-[var(--ws-color-text-tertiary)]">
                  提示：{currentDef?.targetHint}
                </div>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isSandbox && currentDef && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setCodeByTab((prev) => ({
                      ...prev,
                      [String(activeTab)]: currentDef.blankCode,
                    }))
                  }
                  className="h-8 gap-1 px-2.5 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>重置挖空</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setCodeByTab((prev) => ({
                      ...prev,
                      [String(activeTab)]: currentDef.solutionCode,
                    }))
                  }
                  className="h-8 gap-1 px-2.5 text-xs"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>填入参考答案</span>
                </Button>
              </>
            )}
            <Button
              type="button"
              size="sm"
              onClick={() => void handleRun()}
              disabled={status === "booting" || status === "running"}
              className="h-8 gap-1.5 px-4 text-xs font-semibold"
            >
              {status === "booting" || status === "running" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>
                {status === "booting"
                  ? "加载离线 Python..."
                  : status === "running"
                    ? "正在运行..."
                    : isSandbox
                      ? "运行我的 Python 实验"
                      : `运行并评测全班（${samples.length}人）`}
              </span>
            </Button>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-12">
          <div className="h-[360px] overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] lg:col-span-7">
            <LazyMonacoPythonEditor
              value={currentCode}
              onChange={(next) =>
                setCodeByTab((prev) => ({ ...prev, [String(activeTab)]: next }))
              }
              fontSize={13}
            />
          </div>

          <div className="flex flex-col rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-4 lg:col-span-5">
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[var(--ws-color-text)]">
              <span className="inline-flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
                {isSandbox ? "自由试验场输出（离线 Pyodide）" : "真实全班评测控制台（离线 Pyodide）"}
              </span>
              {!isSandbox && (
                <span className="font-mono font-normal tabular-nums text-[var(--ws-color-text-tertiary)]">
                  参考基准 {baselineAcc.toFixed(1)}%
                </span>
              )}
            </div>

            {errorText ? (
              <div className="rounded-md border border-red-200 bg-red-50 p-3 font-mono text-xs leading-relaxed text-red-700 whitespace-pre-wrap">
                {errorText}
              </div>
            ) : stdout ? (
              <div className="flex flex-1 flex-col gap-3">
                <pre className="m-0 flex-1 overflow-auto rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3 font-mono text-xs leading-relaxed text-[var(--ws-color-text)] whitespace-pre-wrap">
                  {stdout}
                </pre>
                {lastPassed && !isSandbox && (
                  <div className="flex items-center gap-2 rounded-md border border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] px-3 py-2 text-xs font-semibold text-[var(--ws-color-text)]">
                    <Trophy className="h-4 w-4 shrink-0 text-[var(--ws-color-success)]" />
                    <span>挑战 {activeTab} 通关！你的手写算法已成功接管全班评测！</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-1 items-center justify-center text-center text-xs leading-relaxed text-[var(--ws-color-text-tertiary)]">
                {isSandbox
                  ? "直接改写或点选上方模板后点击「运行我的 Python 实验」，实时操作当前动态数据集 CLASS_DATA 与你的画像 MY_PROFILE。"
                  : `补全代码后点击「运行并评测全班」，浏览器将用你亲手写的 Python 函数逐一预测当前 ${samples.length} 位同学并输出详细错判报告。`}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
