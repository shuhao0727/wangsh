import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@services";
import { showMessage } from "@/lib/toast";
import { CourseClassroomLayout } from "@/features/it-technology/classroom/CourseClassroomLayout";
import {
  rebalanceQuizOptions,
  type ClassroomLessonMeta,
  type ClassroomQuizQuestion,
} from "@/features/it-technology/classroom/types";
import MLLearningPage from "@/features/it-technology/courses/ml/LearningPage";
import { LessonHeaderBar } from "@/features/it-technology/classroom/LessonHeaderBar";
import { buildMlLessonWorksheet } from "@/features/it-technology/courses/ml/classroom/mlWorksheets";
import MLLegacyArchive from "@/features/it-technology/courses/ml/LegacyLearningArchive";
import AILegacyArchive from "@/features/it-technology/courses/ai/LegacyLearningArchive";
import AgentsLegacyArchive from "@/features/it-technology/courses/agents/LegacyLearningArchive";
import { AGENTS_BOOK, AGENTS_MINDMAP_NODE_TO_SLUG } from "@/features/it-technology/courses/agents/book";
import agentsMindmapMd from "@/features/it-technology/courses/agents/chapters/mindmap.md?raw";
import type * as MindMapViewerModule from "@/features/it-technology/learning/MindMapViewer";
import { resetContentRuntimeCache } from "@/lib/contentRuntimeLoader";

const mockAuthState = vi.hoisted(() => ({
  value: { isLoading: false, isAuthenticated: false } as {
    isLoading: boolean;
    isAuthenticated: boolean;
  } | null,
}));

vi.mock("@hooks/useAuth", () => ({
  useOptionalAuth: () => mockAuthState.value,
  default: () => mockAuthState.value,
}));

vi.mock("@/lib/toast", () => ({
  showMessage: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock("@/features/it-technology/learning/MindMapViewer", () => ({
  default: ({ markdown, onNodeClick }: { markdown: string; onNodeClick?: (text: string) => void }) => (
    <div>
      <div>{markdown}</div>
      {onNodeClick && (
        <>
          <button type="button" onClick={() => onNodeClick("强化学习")}>
            mock-node-强化学习
          </button>
          <button type="button" onClick={() => onNodeClick("GPT 系列")}>
            mock-node-GPT系列
          </button>
          <button type="button" onClick={() => onNodeClick("Prompt 工程")}>
            mock-node-Prompt工程
          </button>
          <button type="button" onClick={() => onNodeClick("RAG 检索增强生成")}>
            mock-node-RAG检索增强生成
          </button>
          <button type="button" onClick={() => onNodeClick("Supervisor-Worker 模式")}>
            mock-node-SupervisorWorker
          </button>
          <button type="button" onClick={() => onNodeClick("记忆系统")}>
            mock-node-记忆系统
          </button>
          <button type="button" onClick={() => onNodeClick("安全纵深防御")}>
            mock-node-安全纵深防御
          </button>
        </>
      )}
    </div>
  ),
}));

const LocationProbe = () => {
  const loc = useLocation();
  return <output data-testid="loc">{loc.pathname + loc.search}</output>;
};

const TEST_LESSONS: ClassroomLessonMeta[] = [
  {
    id: "lesson-a",
    number: 0,
    moduleGroup: "基础",
    title: "课程 A",
    shortTitle: "课程 A",
    subtitle: "副标题 A",
    scenarioTag: "基础",
    coreIdea: "核心思想 A",
    durationMinutes: 40,
    status: "ready",
    highlights: ["亮点 A"],
  },
  {
    id: "lesson-b",
    number: 1,
    moduleGroup: "进阶",
    title: "课程 B",
    shortTitle: "课程 B",
    subtitle: "副标题 B",
    scenarioTag: "进阶",
    coreIdea: "核心思想 B",
    durationMinutes: 40,
    status: "ready",
    highlights: ["亮点 B"],
  },
];

describe("classroom infrastructure contracts", () => {
  beforeEach(() => {
    localStorage.clear();
    mockAuthState.value = { isLoading: false, isAuthenticated: false };
    vi.clearAllMocks();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: vi.fn().mockResolvedValue([]),
      } as unknown as Response),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("rebalanceQuizOptions guarantees answer key exists even with <4 options and out-of-range targets", () => {
    const raw3: ClassroomQuizQuestion[] = [
      {
        id: "q1",
        prompt: "P1",
        options: [
          { key: "A", text: "wrong-1" },
          { key: "B", text: "right-1" },
          { key: "C", text: "wrong-2" },
        ],
        answer: "B",
        explanation: "exp1",
      },
      {
        id: "q2",
        prompt: "P2",
        options: [
          { key: "A", text: "right-2" },
          { key: "B", text: "wrong-3" },
          { key: "C", text: "wrong-4" },
        ],
        answer: "A",
        explanation: "exp2",
      },
      {
        id: "q3",
        prompt: "P3",
        options: [
          { key: "A", text: "right-3" },
          { key: "B", text: "wrong-5" },
        ],
        answer: "A",
        explanation: "exp3",
      },
    ];

    const rebalanced = rebalanceQuizOptions(raw3, ["D", "C", "D"]);
    expect(rebalanced[0].options.map((o) => o.key)).toEqual(["A", "B", "C"]);
    expect(rebalanced[0].options.some((o) => o.key === rebalanced[0].answer)).toBe(true);
    expect(rebalanced[0].options.find((o) => o.key === rebalanced[0].answer)?.text).toBe("right-1");

    expect(rebalanced[1].options.map((o) => o.key)).toEqual(["A", "B", "C"]);
    expect(rebalanced[1].answer).toBe("C");
    expect(rebalanced[1].options.find((o) => o.key === rebalanced[1].answer)?.text).toBe("right-2");

    expect(rebalanced[2].options.map((o) => o.key)).toEqual(["A", "B"]);
    expect(rebalanced[2].options.some((o) => o.key === rebalanced[2].answer)).toBe(true);
    expect(rebalanced[2].options.find((o) => o.key === rebalanced[2].answer)?.text).toBe("right-3");
  });

  it.each(["book", "knowledge", "experiments", "tools", "lab"] as const)(
    "renders legacy archive for ?tab=%s and returns to classroom via onBackToClassroom",
    (tab) => {
      render(
        <MemoryRouter initialEntries={[`/it-technology/ml?tab=${tab}`]}>
          <CourseClassroomLayout
            courseKey="ml"
            courseTitle="机器学习"
            courseIcon={<span>ML</span>}
            lessons={TEST_LESSONS}
            moduleGroups={["基础", "进阶"]}
            defaultLessonId="lesson-a"
            renderLesson={({ lesson }) => <div>课堂：{lesson.id}</div>}
            renderLegacyArchive={({ onBackToClassroom }) => (
              <button type="button" onClick={onBackToClassroom}>
                返回互动课堂
              </button>
            )}
          />
          <LocationProbe />
        </MemoryRouter>,
      );

      fireEvent.click(screen.getByRole("button", { name: "返回互动课堂" }));
      expect(screen.getByText("课堂：lesson-a")).toBeInTheDocument();
      expect(screen.getByTestId("loc")).toHaveTextContent("/it-technology/ml?lesson=lesson-a");
    },
  );

  it("canonicalizes invalid ?lesson=bad in updateStepUrl using activeLesson.id", () => {
    render(
      <MemoryRouter initialEntries={["/it-technology/ml?lesson=bad"]}>
        <CourseClassroomLayout
          courseKey="ml"
          courseTitle="机器学习"
          courseIcon={<span>ML</span>}
          lessons={TEST_LESSONS}
          moduleGroups={["基础", "进阶"]}
          defaultLessonId="lesson-a"
          renderLesson={({ lesson, onChangeStepUrl }) => (
            <button type="button" onClick={() => onChangeStepUrl("explore")}>
              {lesson.id}-step
            </button>
          )}
          renderLegacyArchive={() => null}
        />
        <LocationProbe />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "lesson-a-step" }));
    expect(screen.getByTestId("loc")).toHaveTextContent("/it-technology/ml?lesson=lesson-a&step=explore");
  });

  it("syncs guest completions on login and distinguishes local vs cloud toast accurately", async () => {
    localStorage.setItem("it_tech_classroom_progress_ml_v1", JSON.stringify({ "lesson-a": true }));
    const getSpy = vi.spyOn(api, "get").mockResolvedValue({
      data: { data: { completed_items: {} } },
    } as never);
    const postSpy = vi
      .spyOn(api, "post")
      .mockResolvedValueOnce({ data: {} } as never)
      .mockResolvedValueOnce({ data: {} } as never)
      .mockRejectedValueOnce(new Error("network"));

    const { rerender } = render(
      <MemoryRouter initialEntries={["/it-technology/ml?lesson=lesson-b"]}>
        <CourseClassroomLayout
          courseKey="ml"
          courseTitle="机器学习"
          courseIcon={<span>ML</span>}
          lessons={TEST_LESSONS}
          moduleGroups={["基础", "进阶"]}
          defaultLessonId="lesson-a"
          renderLesson={({ onMarkComplete }) => (
            <button type="button" onClick={() => onMarkComplete()}>
              完成本课
            </button>
          )}
          renderLegacyArchive={() => null}
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "完成本课" }));
    await waitFor(() => {
      expect(showMessage.success).toHaveBeenLastCalledWith("本课已在本地点亮完成（登录后可同步云端）");
    });
    expect(postSpy).not.toHaveBeenCalled();

    mockAuthState.value = { isLoading: false, isAuthenticated: true };
    rerender(
      <MemoryRouter initialEntries={["/it-technology/ml?lesson=lesson-b"]}>
        <CourseClassroomLayout
          courseKey="ml"
          courseTitle="机器学习"
          courseIcon={<span>ML</span>}
          lessons={TEST_LESSONS}
          moduleGroups={["基础", "进阶"]}
          defaultLessonId="lesson-a"
          renderLesson={({ onMarkComplete }) => (
            <button type="button" onClick={() => onMarkComplete()}>
              完成本课
            </button>
          )}
          renderLegacyArchive={() => null}
        />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getSpy).toHaveBeenCalledWith("/learning/progress/ml"));
    // 登录后自动补发本地已完成但云端缺失的课次
    await waitFor(() => expect(postSpy).toHaveBeenCalledTimes(1));
    expect(postSpy).toHaveBeenNthCalledWith(1, "/learning/progress/ml", {
      overall_percent: 100,
      completed_items: {
        "lesson:lesson-a": true,
        "lesson:lesson-b": true,
      },
    });

    fireEvent.click(screen.getByRole("button", { name: "完成本课" }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledTimes(2));
    expect(postSpy).toHaveBeenNthCalledWith(2, "/learning/progress/ml", {
      overall_percent: 100,
      completed_items: {
        "lesson:lesson-a": true,
        "lesson:lesson-b": true,
      },
    });
    await waitFor(() => {
      expect(showMessage.success).toHaveBeenLastCalledWith("本课已点亮完成并同步进度！");
    });

    fireEvent.click(screen.getByRole("button", { name: "完成本课" }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledTimes(3));
    await waitFor(() => {
      expect(showMessage.success).toHaveBeenLastCalledWith(
        "本课已在本地点亮完成（云端同步暂不可用，请稍后重试）",
      );
    });
  });

  it("auto-syncs unsynced local completions even before manual click and syncs when initial GET fails", async () => {
    localStorage.setItem("it_tech_classroom_progress_ai_v1", JSON.stringify({ "lesson-a": true }));
    mockAuthState.value = { isLoading: false, isAuthenticated: true };
    const getSpy = vi
      .spyOn(api, "get")
      .mockResolvedValueOnce({ data: { data: { completed_items: {} } } } as never)
      .mockRejectedValueOnce(new Error("get failed"));
    const postSpy = vi
      .spyOn(api, "post")
      .mockRejectedValueOnce(new Error("auto sync network error"))
      .mockResolvedValueOnce({ data: {} } as never);

    const { unmount } = render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=lesson-b"]}>
        <CourseClassroomLayout
          courseKey="ai"
          courseTitle="深度学习与大模型"
          courseIcon={<span>AI</span>}
          lessons={TEST_LESSONS}
          moduleGroups={["基础", "进阶"]}
          defaultLessonId="lesson-a"
          renderLesson={({ onMarkComplete }) => (
            <button type="button" onClick={() => onMarkComplete()}>
              完成本课
            </button>
          )}
          renderLegacyArchive={() => null}
        />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(postSpy).toHaveBeenCalledTimes(1));
    expect(postSpy).toHaveBeenNthCalledWith(1, "/learning/progress/ai", {
      overall_percent: 50,
      completed_items: { "lesson:lesson-a": true },
    });
    expect(showMessage.error).not.toHaveBeenCalled();
    unmount();

    // 即使初次 GET 失败（serverProgressLoaded 为 false），已登录点击完成仍应尝试上报并提示同步成功
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=lesson-b"]}>
        <CourseClassroomLayout
          courseKey="ai"
          courseTitle="深度学习与大模型"
          courseIcon={<span>AI</span>}
          lessons={TEST_LESSONS}
          moduleGroups={["基础", "进阶"]}
          defaultLessonId="lesson-a"
          renderLesson={({ onMarkComplete }) => (
            <button type="button" onClick={() => onMarkComplete()}>
              完成本课
            </button>
          )}
          renderLegacyArchive={() => null}
        />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getSpy).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: "完成本课" }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledTimes(2));
    await waitFor(() => {
      expect(showMessage.success).toHaveBeenLastCalledWith("本课已点亮完成并同步进度！");
    });
  });

  it("MLLearningPage falls back to default lesson 0 when ?lesson=unknown is given", async () => {
    render(
      <MemoryRouter initialEntries={["/it-technology/ml?lesson=unknown"]}>
        <MLLearningPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/你随手画一颗爱心/)).toBeInTheDocument();
  });

  it.each([
    ["ml", MLLegacyArchive],
    ["ai", AILegacyArchive],
    ["agents", AgentsLegacyArchive],
  ] as const)(
    "%s LegacyLearningArchive wires onBackToClassroom and never overwrites overall_percent with 0",
    async (moduleKey, Archive) => {
      mockAuthState.value = { isLoading: false, isAuthenticated: true };
      const getSpy = vi.spyOn(api, "get").mockResolvedValue({
        data: { data: { overall_percent: 42, completed_items: { "lesson:intro": true } } },
      } as never);
      vi.spyOn(api.client, "get").mockResolvedValue({ data: [] } as never);
      const postSpy = vi.spyOn(api, "post").mockResolvedValue({ data: {} } as never);
      const onBackToClassroom = vi.fn();

      render(
        <MemoryRouter initialEntries={[`/it-technology/${moduleKey}?tab=book`]}>
          <Archive embedded onBackToClassroom={onBackToClassroom} />
        </MemoryRouter>,
      );

      await waitFor(() => expect(getSpy).toHaveBeenCalledWith(`/learning/progress/${moduleKey}`));
      const saveBtn = await screen.findByRole("button", { name: "保存进度" });
      await waitFor(() => expect(saveBtn).toBeEnabled());

      fireEvent.click(saveBtn);
      await waitFor(() => expect(postSpy).toHaveBeenCalledTimes(1));
      const [, postedBody] = postSpy.mock.calls[0] as [string, Record<string, unknown>];
      expect(postedBody.overall_percent).toBe(42);

      fireEvent.click(screen.getByRole("button", { name: "返回互动课堂" }));
      expect(onBackToClassroom).toHaveBeenCalledTimes(1);
    },
  );

  it("ml LegacyLearningArchive omits overall_percent instead of sending bogus 0 when stages and percent are absent", async () => {
    mockAuthState.value = { isLoading: false, isAuthenticated: true };
    vi.spyOn(api, "get").mockResolvedValue({
      data: { data: { completed_items: { "lesson:rule-vs-ml": true } } },
    } as never);
    vi.spyOn(api.client, "get").mockResolvedValue({ data: [] } as never);
    const postSpy = vi.spyOn(api, "post").mockResolvedValue({ data: {} } as never);

    render(
      <MemoryRouter initialEntries={["/it-technology/ml?tab=book"]}>
        <MLLegacyArchive embedded />
      </MemoryRouter>,
    );

    const saveBtn = await screen.findByRole("button", { name: "保存进度" });
    await waitFor(() => expect(saveBtn).toBeEnabled());
    fireEvent.click(saveBtn);

    await waitFor(() => expect(postSpy).toHaveBeenCalledTimes(1));
    const [, postedBody] = postSpy.mock.calls[0] as [string, Record<string, unknown>];
    expect("overall_percent" in postedBody).toBe(false);
    expect("stages" in postedBody).toBe(false);
  });

  it("LessonHeaderBar renders 学生任务单 after 小组汇报 only when worksheet is provided", () => {
    const { rerender } = render(
      <LessonHeaderBar
        step="intro"
        onSelectStep={vi.fn()}
        projectorMode={false}
        onToggleProjector={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: "学生任务单" })).not.toBeInTheDocument();

    const ws = buildMlLessonWorksheet("knn", {
      draft: { groupName: "", members: "", section1: "", section2: "", section3: "" },
      cards: [],
      passedPythonLevels: [],
      quizQuestions: [],
      quizAnswers: {},
    });
    rerender(
      <LessonHeaderBar
        step="intro"
        onSelectStep={vi.fn()}
        projectorMode={false}
        onToggleProjector={vi.fn()}
        worksheet={ws}
      />,
    );

    const nav = screen.getByRole("navigation", { name: "五步课堂流程" });
    const buttons = Array.from(nav.querySelectorAll("button"));
    expect(buttons.map((b) => b.textContent?.trim())).toEqual([
      "1情景引入",
      "2小组探究",
      "3理论讲解",
      "4试验探究",
      "5小组汇报",
      "学生任务单",
    ]);
  });

  it("opens worksheet preview modal, switches blank/filled modes, and downloads real .docx", async () => {
    const ws = buildMlLessonWorksheet("knn", {
      draft: {
        groupName: "火箭二组",
        members: "王小明、李华",
        section1: "发现耐力和灵敏度轴区分度最好",
        section2: "归一化恢复到 93.8% 准确率",
        section3: "采集问卷要先检查异常点和单位",
      },
      cards: [{ label: "① 人机盲测 PK 战绩", value: "人 4 : 5 AI", sub: "已打热身赛", highlight: true }],
      passedPythonLevels: [1, 2],
      quizQuestions: [{ id: "q1", answer: "A" }],
      quizAnswers: { q1: "A" },
    });

    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => "blob:mock-worksheet-url");
    URL.revokeObjectURL = vi.fn();
    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      render(
        <LessonHeaderBar
          step="intro"
          onSelectStep={vi.fn()}
          projectorMode={false}
          onToggleProjector={vi.fn()}
          worksheet={ws}
        />,
      );

      fireEvent.click(screen.getByRole("button", { name: "学生任务单" }));

      expect(
        await screen.findByRole("heading", { name: "猜猜新同学是哪类运动达人" }),
      ).toBeInTheDocument();
      expect(screen.getByText(/任务一 ·/)).toBeInTheDocument();
      expect(screen.getByText(/任务五 ·/)).toBeInTheDocument();
      expect(screen.getByText("火箭二组")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "空白任务单" }));
      expect(screen.queryByText("火箭二组")).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "下载 Word (.docx)" }));
      await waitFor(() => {
        expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
        expect(anchorClickSpy).toHaveBeenCalledTimes(1);
        expect(showMessage.success).toHaveBeenCalledWith(
          "已生成并下载 Word 任务单：第01课-K近邻KNN-学生任务单-空白版.docx",
        );
      });

      fireEvent.click(screen.getByRole("button", { name: "带本堂实验记录版" }));
      expect(screen.getByText("火箭二组")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "下载 Word (.docx)" }));
      await waitFor(() => {
        expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
        expect(showMessage.success).toHaveBeenCalledWith(
          "已生成并下载 Word 任务单：第01课-K近邻KNN-学生任务单-本堂记录版.docx",
        );
      });
    } finally {
      anchorClickSpy.mockRestore();
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });

  it("blocks guest POST when clicking 保存进度 in ai LegacyLearningArchive", async () => {
    mockAuthState.value = { isLoading: false, isAuthenticated: false };
    const postSpy = vi.spyOn(api, "post");

    render(
      <MemoryRouter initialEntries={["/it-technology/ai?tab=book"]}>
        <AILegacyArchive embedded />
      </MemoryRouter>,
    );

    const saveBtn = await screen.findByRole("button", { name: "保存进度" });
    fireEvent.click(saveBtn);

    expect(postSpy).not.toHaveBeenCalled();
    expect(showMessage.warning).toHaveBeenCalledWith("请先登录后再同步云端学习进度");
  });

  it("maps ai LegacyLearningArchive mindmap node clicks to real AI_BOOK slugs", async () => {
    mockAuthState.value = { isLoading: false, isAuthenticated: false };
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/it-technology/ai?tab=knowledge"]}>
        <AILegacyArchive embedded />
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole("button", { name: "mock-node-强化学习" }));
    expect(await screen.findByText("第 6 / 18 章")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: /强化学习：让AI在"摸爬滚打"中成长/ })).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /学习地图/ }));
    await user.click(await screen.findByRole("button", { name: "mock-node-GPT系列" }));
    expect(await screen.findByText("第 10 / 18 章")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: /LLM预训练：吃下整个互联网/ })).toBeInTheDocument();
  });

  it("MindMapViewer triggers onNodeClick on g.markmap-node click without rebuilding Markmap on callback change", async () => {
    const { default: RealMindMapViewer } = await vi.importActual<typeof MindMapViewerModule>(
      "@/features/it-technology/learning/MindMapViewer",
    );

    const destroy = vi.fn();
    const fit = vi.fn().mockResolvedValue(undefined);
    let mountedSvg: SVGSVGElement | null = null;
    const setData = vi.fn().mockImplementation(async () => {
      if (!mountedSvg) return;
      const ns = "http://www.w3.org/2000/svg";
      const g1 = document.createElementNS(ns, "g");
      g1.setAttribute("class", "markmap-node");
      const circle = document.createElementNS(ns, "circle");
      const fo = document.createElementNS(ns, "foreignObject");
      const div = document.createElement("div");
      div.textContent = "GPT 系列";
      fo.appendChild(div);
      g1.appendChild(circle);
      g1.appendChild(fo);
      mountedSvg.appendChild(g1);

      const g2 = document.createElementNS(ns, "g");
      g2.setAttribute("class", "markmap-node");
      const text = document.createElementNS(ns, "text");
      text.textContent = "Transformer";
      g2.appendChild(text);
      mountedSvg.appendChild(g2);
    });
    const createMarkmap = vi.fn((svg: SVGSVGElement) => {
      mountedSvg = svg;
      return {
        destroy,
        fit,
        setData,
        state: { rect: { x1: 0, x2: 100, y1: 0, y2: 50 } },
      };
    });

    const svgBox = [0, 0, 600, 400] as const;
    vi.spyOn(SVGSVGElement.prototype, "getBoundingClientRect").mockReturnValue({
      x: svgBox[0],
      y: svgBox[1],
      left: svgBox[0],
      top: svgBox[1],
      width: svgBox[2],
      height: svgBox[3],
      right: svgBox[2],
      bottom: svgBox[3],
      toJSON: () => ({}),
    });

    Object.assign(window, {
      markmap: {
        Transformer: class {
          transform() {
            return { root: { content: "root" } };
          }
        },
        Markmap: { create: createMarkmap },
      },
    });

    const firstClick = vi.fn();
    const secondClick = vi.fn();

    try {
      const { container, rerender } = render(
        <RealMindMapViewer markdown="# Root" onNodeClick={firstClick} />,
      );

      await waitFor(() => expect(createMarkmap).toHaveBeenCalledTimes(1));
      const labelDiv = await waitFor(() => {
        const el = container.querySelector("g.markmap-node foreignObject div");
        expect(el).not.toBeNull();
        return el!;
      });

      const circleEl = container.querySelector("g.markmap-node circle")!;
      fireEvent.click(circleEl);
      expect(firstClick).not.toHaveBeenCalled();

      fireEvent.click(labelDiv);
      expect(firstClick).toHaveBeenCalledWith("GPT 系列");

      const secondNode = container.querySelectorAll("g.markmap-node")[1]!;
      fireEvent.click(secondNode);
      expect(firstClick).toHaveBeenCalledWith("Transformer");

      rerender(<RealMindMapViewer markdown="# Root" onNodeClick={secondClick} />);
      expect(createMarkmap).toHaveBeenCalledTimes(1);
      expect(destroy).not.toHaveBeenCalled();

      fireEvent.click(labelDiv);
      expect(secondClick).toHaveBeenCalledWith("GPT 系列");
    } finally {
      delete (window as { markmap?: unknown }).markmap;
      resetContentRuntimeCache();
    }
  });

  it("CourseClassroomLayout remembers the current non-default lesson when returning from archive and switches ready badges", () => {
    const renderedLessons: string[] = [];
    const { rerender } = render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=lesson-b"]}>
        <CourseClassroomLayout
          courseKey="ai"
          courseTitle="深度学习与大模型"
          courseIcon={<span>AI</span>}
          lessons={TEST_LESSONS}
          moduleGroups={["基础", "进阶"]}
          defaultLessonId="lesson-a"
          renderLesson={({ lesson }) => {
            renderedLessons.push(lesson.id);
            return <div data-testid="active-lesson">{lesson.id}</div>;
          }}
          renderLegacyArchive={({ onBackToClassroom }) => (
            <button type="button" onClick={onBackToClassroom}>
              返回课堂
            </button>
          )}
        />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("active-lesson")).toHaveTextContent("lesson-b");
    expect(screen.getAllByText("互动课 · 已上线")).toHaveLength(2);
    expect(screen.queryByText("标杆课 · 已上线")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "原课程资料归档" }));
    fireEvent.click(screen.getByRole("button", { name: "返回课堂" }));
    expect(screen.getByTestId("active-lesson")).toHaveTextContent("lesson-b");

    rerender(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=lesson-a"]}>
        <CourseClassroomLayout
          courseKey="agents"
          courseTitle="AI 智能体"
          courseIcon={<span>AG</span>}
          lessons={[TEST_LESSONS[0], { ...TEST_LESSONS[1], status: "planned" }]}
          moduleGroups={["基础", "进阶"]}
          defaultLessonId="lesson-a"
          renderLesson={({ lesson }) => <div data-testid="active-lesson">{lesson.id}</div>}
          renderLegacyArchive={() => null}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("标杆课 · 已上线")).toBeInTheDocument();
    expect(screen.getByText("待建设")).toBeInTheDocument();
  });

  it("ai LegacyLearningArchive omits obsolete tab=lab preview and maps ?tab=lab to 学习书", async () => {
    mockAuthState.value = { isLoading: false, isAuthenticated: false };
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?tab=lab"]}>
        <AILegacyArchive embedded />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "深度学习与大模型 · 资料归档" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /交互实验台/ })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /学习书/ })).toHaveAttribute("aria-selected", "true");
  });

  it("blocks guest POST and protected GETs in agents LegacyLearningArchive", async () => {
    mockAuthState.value = { isLoading: false, isAuthenticated: false };
    const getSpy = vi.spyOn(api, "get");
    const postSpy = vi.spyOn(api, "post");

    const { rerender } = render(
      <MemoryRouter initialEntries={["/it-technology/agents?tab=book"]}>
        <AgentsLegacyArchive embedded />
      </MemoryRouter>,
    );

    const saveBtn = await screen.findByRole("button", { name: "保存进度" });
    fireEvent.click(saveBtn);
    expect(getSpy).not.toHaveBeenCalled();
    expect(postSpy).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(showMessage.warning).toHaveBeenCalledWith("请先登录后再同步云端学习进度");

    mockAuthState.value = null;
    getSpy.mockResolvedValueOnce({ data: { data: {} } } as never);
    rerender(
      <MemoryRouter initialEntries={["/it-technology/agents?tab=book"]}>
        <AgentsLegacyArchive embedded />
      </MemoryRouter>,
    );

    const saveBtnNull = await screen.findByRole("button", { name: "保存进度" });
    fireEvent.click(saveBtnNull);
    expect(postSpy).not.toHaveBeenCalled();
  });

  it("agents LegacyLearningArchive omits obsolete tab=lab preview and maps ?tab=lab to 学习书", async () => {
    mockAuthState.value = { isLoading: false, isAuthenticated: false };
    render(
      <MemoryRouter initialEntries={["/it-technology/agents?tab=lab"]}>
        <AgentsLegacyArchive embedded />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "AI 智能体 · 课程资料归档" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /交互实验台/ })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /学习书/ })).toHaveAttribute("aria-selected", "true");
  });

  it("maps agents LegacyLearningArchive mindmap node clicks to real AGENTS_BOOK chapters without fallback to chapter 1", async () => {
    const validSlugs = new Set(AGENTS_BOOK.chapters.map((ch) => ch.slug));
    for (const [, slug] of Object.entries(AGENTS_MINDMAP_NODE_TO_SLUG)) {
      expect(validSlugs.has(slug)).toBe(true);
    }
    const headings = agentsMindmapMd
      .split("\n")
      .map((line) => line.replace(/^#{1,6}\s+/, "").trim())
      .filter(Boolean);
    expect(headings.length).toBeGreaterThanOrEqual(29);
    for (const heading of headings) {
      expect(AGENTS_MINDMAP_NODE_TO_SLUG[heading]).toBeDefined();
      expect(validSlugs.has(AGENTS_MINDMAP_NODE_TO_SLUG[heading])).toBe(true);
    }

    mockAuthState.value = { isLoading: false, isAuthenticated: false };
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/it-technology/agents?tab=knowledge"]}>
        <AgentsLegacyArchive embedded />
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole("button", { name: "mock-node-Prompt工程" }));
    expect(await screen.findByText("第 5 / 15 章")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: /工具使用：给 AI 装上"手"/ })).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /学习地图/ }));
    await user.click(await screen.findByRole("button", { name: "mock-node-RAG检索增强生成" }));
    expect(await screen.findByText("第 9 / 15 章")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: /RAG Agent：带图书馆的侦探/ })).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /学习地图/ }));
    await user.click(await screen.findByRole("button", { name: "mock-node-SupervisorWorker" }));
    expect(await screen.findByText("第 8 / 15 章")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: /多智能体协作：AI 也"开黑"/ })).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /学习地图/ }));
    await user.click(await screen.findByRole("button", { name: "mock-node-记忆系统" }));
    expect(await screen.findByText("第 4 / 15 章")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: /记忆系统：AI 的"备忘录"/ })).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /学习地图/ }));
    await user.click(await screen.findByRole("button", { name: "mock-node-安全纵深防御" }));
    expect(await screen.findByText("第 13 / 15 章")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: /安全边界：给 AI 上把锁/ })).toBeInTheDocument();
  });
});
