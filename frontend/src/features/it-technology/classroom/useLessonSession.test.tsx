import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  normalizeClassroomState,
  useLessonStep,
  usePersistedLessonState,
  type ClassroomPersistedBase,
} from "./useLessonSession";

interface DemoLessonState extends ClassroomPersistedBase {
  introDone: boolean;
  labLogs: { id: string }[];
}

const DEFAULT_DEMO_STATE: DemoLessonState = {
  introDone: false,
  labLogs: [],
  passedPythonLevels: [],
  reportDraft: { groupName: "", members: "", section1: "", section2: "", section3: "" },
  quizAnswers: {},
};

describe("useLessonSession shared classroom base", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("normalizes partial/corrupt persisted payloads without dropping reportDraft keys", () => {
    const normalized = normalizeClassroomState(
      {
        introDone: true,
        labLogs: "corrupt" as unknown as { id: string }[],
        reportDraft: { groupName: "第一组" } as DemoLessonState["reportDraft"],
      },
      DEFAULT_DEMO_STATE,
    );
    expect(normalized.introDone).toBe(true);
    expect(normalized.labLogs).toEqual([]);
    expect(normalized.passedPythonLevels).toEqual([]);
    expect(normalized.reportDraft).toEqual({
      groupName: "第一组",
      members: "",
      section1: "",
      section2: "",
      section3: "",
    });
    expect(normalized.quizAnswers).toEqual({});
  });

  it("hydrates, persists updates, and resets persisted lesson state", () => {
    const key = "test_lesson_state_v1";
    window.localStorage.setItem(key, JSON.stringify({ introDone: true, passedPythonLevels: [1] }));

    const { result } = renderHook(() => usePersistedLessonState(key, DEFAULT_DEMO_STATE));
    expect(result.current[0].introDone).toBe(true);
    expect(result.current[0].passedPythonLevels).toEqual([1]);

    act(() => {
      result.current[1]((prev) => ({ ...prev, quizAnswers: { q1: "A" } }));
    });
    expect(JSON.parse(window.localStorage.getItem(key) || "{}")).toMatchObject({
      introDone: true,
      quizAnswers: { q1: "A" },
    });

    act(() => {
      result.current[2]();
    });
    expect(result.current[0]).toEqual(DEFAULT_DEMO_STATE);
  });

  it("syncs step with initialStep and invokes URL callback on goStep", () => {
    const onUrl = vi.fn();
    const onSideEffect = vi.fn();
    const { result, rerender } = renderHook(
      ({ initial }: { initial: "intro" | "explore" | "theory" | "experiment" | "report" }) =>
        useLessonStep(initial, onUrl, onSideEffect),
      { initialProps: { initial: "intro" as "intro" | "explore" | "theory" | "experiment" | "report" } },
    );

    expect(result.current[0]).toBe("intro");
    act(() => {
      result.current[1]("experiment", "lab");
    });
    expect(result.current[0]).toBe("experiment");
    expect(onUrl).toHaveBeenCalledWith("experiment");
    expect(onSideEffect).toHaveBeenCalledWith("experiment", "lab");

    rerender({ initial: "report" });
    expect(result.current[0]).toBe("report");
  });
});
