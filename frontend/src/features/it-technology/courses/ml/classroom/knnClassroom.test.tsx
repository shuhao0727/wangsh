import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { knnApi } from "@/services/knn";
import {
  buildSandboxPreset,
  BUILTIN_CLASS_SAMPLES,
  DEFAULT_EXPERIMENT_CONFIG,
  evaluateLoocv,
  KNN_QUIZ_QUESTIONS,
  MYSTERY_STUDENTS,
  parseKnnCsv,
  predictKnnPoint,
  scanKCurve,
} from "./knnData";
import { countStep4Achievements } from "./knnProgress";
import { KnnInteractiveCanvas } from "./KnnInteractiveCanvas";
import { KnnLesson } from "./KnnLesson";
import { KnnRealLab } from "./KnnRealLab";
import MLLearningPage from "../LearningPage";

const mockAuthState = vi.hoisted(() => ({
  value: {
    isLoading: false,
    isAuthenticated: false,
    user: null as { role_code: string } | null,
  },
}));

vi.mock("@hooks/useAuth", () => ({
  useOptionalAuth: () => mockAuthState.value,
}));

vi.mock("@/lib/toast", () => ({
  showMessage: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  },
}));

  beforeEach(() => {
    mockAuthState.value = { isLoading: false, isAuthenticated: false, user: null };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

describe("KNN 高中选修课核心引擎（真实超参数 + 混淆矩阵 + 沙盒预设）", () => {
  it("量纲陷阱显著拉低准确率，Min-Max 与 Z-Score 均可恢复 85%+", () => {
    const rawTrap = evaluateLoocv(BUILTIN_CLASS_SAMPLES, {
      ...DEFAULT_EXPERIMENT_CONFIG,
      k: 5,
      featureScope: "6d",
      scaleTrap: true,
      normalize: false,
      scaling: "none",
    });
    const minmax = evaluateLoocv(BUILTIN_CLASS_SAMPLES, {
      ...DEFAULT_EXPERIMENT_CONFIG,
      k: 5,
      featureScope: "6d",
      scaleTrap: true,
      normalize: true,
      scaling: "minmax",
    });
    const zscore = evaluateLoocv(BUILTIN_CLASS_SAMPLES, {
      ...DEFAULT_EXPERIMENT_CONFIG,
      k: 5,
      featureScope: "6d",
      scaleTrap: true,
      normalize: true,
      scaling: "zscore",
    });
    expect(rawTrap.accuracy).toBeLessThan(65);
    expect(minmax.accuracy).toBeGreaterThanOrEqual(85);
    expect(zscore.accuracy).toBeGreaterThanOrEqual(85);

    // 动态切换量纲陷阱维度（例如炸 0 号特征「球类」）同样生效且可被归一化修复
    const trapDim0 = evaluateLoocv(BUILTIN_CLASS_SAMPLES, {
      ...DEFAULT_EXPERIMENT_CONFIG,
      k: 5,
      featureScope: "6d",
      scaleTrap: true,
      scaleTrapDim: 0,
      scaleTrapFactor: 2000,
      normalize: false,
      scaling: "none",
    });
    const trapDim0Fixed = evaluateLoocv(BUILTIN_CLASS_SAMPLES, {
      ...DEFAULT_EXPERIMENT_CONFIG,
      k: 5,
      featureScope: "6d",
      scaleTrap: true,
      scaleTrapDim: 0,
      scaleTrapFactor: 2000,
      normalize: true,
      scaling: "minmax",
    });
    expect(trapDim0.accuracy).toBeLessThan(70);
    expect(trapDim0Fixed.accuracy).toBeGreaterThanOrEqual(85);
  });

  it("4×4 混淆矩阵计数之和等于样本总数，且支持切比雪夫/距离加权/K 全程扫描", () => {
    const res = evaluateLoocv(BUILTIN_CLASS_SAMPLES, {
      ...DEFAULT_EXPERIMENT_CONFIG,
      k: 5,
      featureScope: "6d",
      metric: "chebyshev",
      voting: "distance",
    });
    const matrixSum = Object.values(res.confusionMatrix).reduce(
      (acc, row) => acc + Object.values(row).reduce((a, b) => a + b, 0),
      0,
    );
    expect(matrixSum).toBe(res.totalCount);
    expect(res.misclassifiedDetails.length).toBe(res.totalCount - res.correctCount);

    const scan = scanKCurve(BUILTIN_CLASS_SAMPLES, {
      ...DEFAULT_EXPERIMENT_CONFIG,
      featureScope: "6d",
    });
    expect(scan).toHaveLength(10);
    expect(scan[0].k).toBe(1);
    expect(scan[9].k).toBe(19);
  });

  it("自由造世界预设地形生成正确且支持 CSV 解析与成就统计", () => {
    expect(buildSandboxPreset("moons").length).toBeGreaterThan(10);
    expect(buildSandboxPreset("circles").length).toBeGreaterThan(10);
    expect(buildSandboxPreset("imbalanced").length).toBeGreaterThan(10);
    expect(buildSandboxPreset("checker").length).toBe(20);
    expect(buildSandboxPreset("empty")).toHaveLength(0);

    const csv = "no,f1,f2,f3,f4,f5,f6,label\n1,6,3,2,1,6,4,球类对抗\n2,1,2,6,2,2,6,耐力类";
    const parsed = parseKnnCsv(csv);
    expect(parsed).toHaveLength(2);
    expect(predictKnnPoint(MYSTERY_STUDENTS[0].features, BUILTIN_CLASS_SAMPLES, {
      ...DEFAULT_EXPERIMENT_CONFIG,
      k: 5,
      featureScope: "6d",
    }).predictedLabel).toBe("球类对抗");

    expect(
      countStep4Achievements({
        pk: { played: true, humanScore: 3, aiScore: 5, totalRounds: 5 },
        spyAttackWon: true,
        spyDefenseWon: true,
        scaleBombWon: true,
        scaleDefenseWon: true,
        sandboxVisited: true,
        labLogs: [],
        passedPythonLevels: [1],
      }),
    ).toBe(4);
  });
});

  it("KNN 微检验补足 5 题且 4 选项无最长偏倚", () => {
    expect(KNN_QUIZ_QUESTIONS).toHaveLength(5);
    const keys = new Set(KNN_QUIZ_QUESTIONS.map((question) => question.answer));
    expect(keys.size).toBeGreaterThanOrEqual(3);
    KNN_QUIZ_QUESTIONS.forEach((question) => {
      expect(question.options).toHaveLength(4);
      expect(question.options.some((option) => option.key === question.answer)).toBe(true);
    });
    const strictlyLongestCorrect = KNN_QUIZ_QUESTIONS.filter((question) => {
      const ans = question.options.find((option) => option.key === question.answer);
      const maxLen = Math.max(...question.options.map((option) => option.text.length));
      const longestCount = question.options.filter((option) => option.text.length === maxLen).length;
      return Boolean(ans && ans.text.length === maxLen && longestCount === 1);
    }).length;
    expect(strictlyLongestCorrect).toBeLessThanOrEqual(2);
  });

  it("KnnLesson 仅在教职工已登录时拉取冻结批次，游客与学生 0 次请求防 403", async () => {
    const listSpy = vi.spyOn(knnApi, "list").mockResolvedValue([
      {
        id: "b1",
        title: "高一1班",
        starts_at: "2026-01-01",
        ends_at: "2026-01-02",
        phase: "closed",
        state: "closed",
        created_at: "2026-01-01",
        expected: 30,
        submitted: 28,
        missing: 2,
        pending_refill: 0,
        frozen_at: "2026-01-02",
      },
    ]);

    mockAuthState.value = { isLoading: true, isAuthenticated: true, user: { role_code: "teacher" } };
    const { rerender } = render(<KnnLesson completed={false} onMarkComplete={vi.fn()} />);
    expect(listSpy).not.toHaveBeenCalled();

    mockAuthState.value = { isLoading: false, isAuthenticated: false, user: null };
    rerender(<KnnLesson completed={false} onMarkComplete={vi.fn()} />);
    expect(listSpy).not.toHaveBeenCalled();

    mockAuthState.value = { isLoading: false, isAuthenticated: true, user: { role_code: "student" } };
    rerender(<KnnLesson completed={false} onMarkComplete={vi.fn()} />);
    expect(listSpy).not.toHaveBeenCalled();

    mockAuthState.value = { isLoading: false, isAuthenticated: true, user: { role_code: "teacher" } };
    rerender(<KnnLesson completed={false} onMarkComplete={vi.fn()} />);
    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/高一1班 \(28人\)/)).toBeInTheDocument();
    });
  });

  it("理论第 2 页距离胶囊不与 Δx 标签或星标重叠，且 force2d 重置保持 2d", () => {
    const query = [4.2, 3, 3.6, 3, 3, 3];
    const cfg = { ...DEFAULT_EXPERIMENT_CONFIG, k: 1, xIndex: 0, yIndex: 2 };
    const pred = predictKnnPoint(query, BUILTIN_CLASS_SAMPLES, cfg);
    const { container } = render(
      <KnnInteractiveCanvas
        samples={BUILTIN_CLASS_SAMPLES}
        config={cfg}
        queryFeatures={query}
        queryLabelText="拖动我实时算"
        prediction={pred}
        showNeighbors
        showDistanceTriangle
      />,
    );
    const texts = Array.from(container.querySelectorAll("svg text"));
    const distText = texts.find((el) => el.textContent?.trim() === "1.0");
    const dxText = texts.find((el) => el.textContent?.includes("Δx = 0.8"));
    const qText = texts.find((el) => el.textContent?.trim() === "拖动我实时算");
    expect(distText).toBeTruthy();
    expect(dxText).toBeTruthy();
    expect(qText).toBeTruthy();
    const distX = Number(distText!.getAttribute("x"));
    const distY = Number(distText!.getAttribute("y"));
    const dxX = Number(dxText!.getAttribute("x"));
    const dxY = Number(dxText!.getAttribute("y"));
    const qX = Number(qText!.getAttribute("x"));
    const qY = Number(qText!.getAttribute("y"));
    const overlapsDx = Math.abs(distX - dxX) < 56 && Math.abs(distY - dxY) < 19;
    const overlapsQueryBadge = Math.abs(distX - qX) < 73 && Math.abs(distY - qY) < 20;
    expect(overlapsDx).toBe(false);
    expect(overlapsQueryBadge).toBe(false);

    render(
      <KnnRealLab
        samples={BUILTIN_CLASS_SAMPLES}
        myProfile={[4, 2, 3, 2, 3, 2]}
        onChangeMyProfile={vi.fn()}
        progress={{
          pk: { played: false, humanScore: 0, aiScore: 0, totalRounds: 5 },
          spyAttackWon: false,
          spyDefenseWon: false,
          scaleBombWon: false,
          scaleDefenseWon: false,
          sandboxVisited: true,
          labLogs: [],
          passedPythonLevels: [],
        }}
        onAddLog={vi.fn()}
        onDeleteLog={vi.fn()}
        force2d
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /重置为默认基准配置/ }));
    expect(screen.getByRole("button", { name: "6D 全部" })).toBeDisabled();
  });

  it("默认入口进入第 0 课序章，而不是跳过到 KNN", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ml"]}>
        <MLLearningPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/你随手画一颗爱心/)).toBeInTheDocument();
  });

describe("左分类目录 + 右游戏化五步课堂完整体验", () => {
  it("走通人机 PK 赛 → 数据侦探与清晰度分 → 理论讲解 → 攻防游戏/实验室/Python → 小组汇报", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ml?lesson=knn"]}>
        <MLLearningPage />
      </MemoryRouter>,
    );

    // 左侧 6 大模块 12 课分类目录
    expect(screen.getByText("监督学习")).toBeInTheDocument();
    expect(screen.getByText("无监督学习")).toBeInTheDocument();
    expect(screen.getByText("强化学习")).toBeInTheDocument();
    expect(screen.getByText(/典型算法竞技场/)).toBeInTheDocument();

    // 1. 情景引入：核心问题常驻 + 人机盲测 PK 赛打第 1 题
    expect(
      await screen.findByText(
        "只看身边最近的几位同学就能预测新同学的运动类型——邻居数 K、特征选择和单位量纲里，哪一项最容易让 KNN 翻车？",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/人机盲测热身赛/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /键 1.*球类对抗/ }));
    expect(screen.getByRole("button", { name: /下一位同学/ })).toBeInTheDocument();

    // 2. 小组探究：动态数据工作台 + 录入自己 + 分群清晰度 + 防同轴选择
    fireEvent.click(screen.getByRole("button", { name: /进入 ② 小组探究/ }));
    expect(screen.getAllByText(/分群清晰度/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("button", { name: /新增同学/ })).toBeInTheDocument();
    const xAxisSelect = screen.getByLabelText("选择横轴特征") as HTMLSelectElement;
    const yAxisSelect = screen.getByLabelText("选择纵轴特征") as HTMLSelectElement;
    fireEvent.change(xAxisSelect, { target: { value: "2" } });
    expect(xAxisSelect.value).not.toBe(yAxisSelect.value);

    // 3. 理论讲解 + 防同轴选择
    fireEvent.click(screen.getByRole("button", { name: /带着小组发现与疑问，进入 ③ 理论讲解/ }));
    expect(screen.getByRole("heading", { name: /01 · 把每位同学变成坐标系里的一个点/ })).toBeInTheDocument();
    const theoryXSelect = screen.getByLabelText("选择理论图解横轴") as HTMLSelectElement;
    const theoryYSelect = screen.getByLabelText("选择理论图解纵轴") as HTMLSelectElement;
    fireEvent.change(theoryXSelect, { target: { value: "2" } });
    expect(theoryXSelect.value).not.toBe(theoryYSelect.value);

    // 4. 试验探究：攻防游戏（自选维度单位炸弹 + 自由造世界送入实验室）→ 真实实验室 → Python 自由场
    fireEvent.click(screen.getByRole("button", { name: /4.*试验探究/ }));
    expect(screen.getByText(/卧底偷袭与防线/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /单位炸弹与拆弹/ }));
    fireEvent.click(screen.getByRole("button", { name: /^2000×$/ }));
    fireEvent.click(screen.getByRole("button", { name: /Min-Max 归一化/ }));

    fireEvent.click(screen.getByRole("button", { name: /自由造世界 & 送实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /同心圆/ }));

    // 一键将自创世界送入真实科学探究实验室并自动切换舞台
    fireEvent.click(screen.getByRole("button", { name: /把我的自创世界送入/ }));
    expect(screen.getByText(/实时在线预测台/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /4×4 混淆矩阵与错判解剖/ }));
    expect(screen.getByText(/4×4 混淆矩阵（行 = 真实类别/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /记入台账/ }));
    fireEvent.click(screen.getByRole("button", { name: /距离加权/ }));
    fireEvent.click(screen.getByRole("button", { name: /记入台账/ }));
    fireEvent.click(screen.getByRole("button", { name: /实验台账 \(2\)/ }));
    expect(screen.getByText(/控制变量对照（选任意两组实验看 Δ 变化）/)).toBeInTheDocument();

    // 切到真 Python 代码接管（折叠思路提示 + 查看参考写法）+ 自由试验场
    fireEvent.click(screen.getByRole("button", { name: /真 Python 代码接管/ }));
    expect(screen.getByText(/挑战 1 · 手写欧氏距离/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /需要思路提示？先自己想想再点/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /查看参考写法/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /自由 Python 试验场/ }));
    expect(screen.getByRole("button", { name: /运行我的 Python 实验/ })).toBeInTheDocument();

    // 5. 小组汇报：自动汇总刚才的攻防通关与实验室最高分 + 回填实测数据框架 + 5题微检验提示准确
    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));
    expect(screen.getByText(/量纲战✓/)).toBeInTheDocument();
    expect(screen.getByText(/造世界✓/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getByDisplayValue(/真实实验室已记录 2 组对照/)).toBeInTheDocument();
    expect(screen.getAllByDisplayValue(/【我们的结论】/).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/完成上方 2 道检验题/)).not.toBeInTheDocument();
    expect(screen.getByText(/选做自测 · 当堂微检验/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /完成本课并同步进度/ })).not.toBeDisabled();
  });
});
