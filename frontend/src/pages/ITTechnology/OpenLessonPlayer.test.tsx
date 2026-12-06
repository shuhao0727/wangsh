import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Presentation } from "lucide-react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import OpenLessonPlayer from "./OpenLessonPlayer";
import ITResourceDirectory from "./ITResourceDirectory";
import { openLessonsApi } from "@/services/it/openLessons";

describe("OpenLessonPlayer", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders hosted student iframe and integrated AI tutor drawer when tutor is bound", async () => {
    vi.spyOn(openLessonsApi, "getPublicDetail").mockResolvedValue({
      id: 10,
      code: "custom_demo",
      title: "运动数据采集公开课",
      subtitle: "双端互动",
      lesson_type: "package",
      package_version: 2,
      student_entry: "student.html",
      teacher_entry: "teacher.html",
      hosted_student_url: "/api/v1/it/open-lessons/hosted/custom_demo/student.html?v=2",
      hosted_teacher_url: "/api/v1/it/open-lessons/hosted/custom_demo/teacher.html?v=2",
      has_tutor: true,
      tutor_agent_name: "信息科技助教",
      active_batch_id: 1,
      active_batch_label: "默认场次",
    });

    const streamSpy = vi.spyOn(openLessonsApi, "streamTutorChat").mockImplementation(
      async (_code, _payload, callbacks) => {
        callbacks.onDelta("高中生每天建议进行 ");
        callbacks.onDelta("60 分钟中高强度运动。");
        callbacks.onDone?.("高中生每天建议进行 60 分钟中高强度运动。");
      },
    );

    render(
      <MemoryRouter initialEntries={["/it-technology/open-lesson/custom_demo"]}>
        <Routes>
          <Route path="/it-technology/open-lesson/:code" element={<OpenLessonPlayer />} />
        </Routes>
      </MemoryRouter>,
    );

    const frame = await screen.findByTitle("运动数据采集公开课");
    expect(frame).toHaveAttribute(
      "src",
      "/api/v1/it/open-lessons/hosted/custom_demo/student.html?v=2",
    );
    const sandboxAttr = frame.getAttribute("sandbox") || "";
    expect(sandboxAttr).toContain("allow-scripts");
    expect(sandboxAttr).not.toContain("allow-same-origin");

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "AI 助教" }));
    expect(screen.getByText("信息科技助教")).toBeInTheDocument();

    const textarea = screen.getByPlaceholderText(/输入你的问题/);
    await user.type(textarea, "高中生每天建议运动多久？");
    await user.click(screen.getByRole("button", { name: "发送" }));

    await waitFor(() => {
      expect(screen.getByText(/60 分钟中高强度运动/)).toBeInTheDocument();
    });
    expect(streamSpy).toHaveBeenCalledWith(
      "custom_demo",
      expect.objectContaining({ message: "高中生每天建议运动多久？" }),
      expect.any(Object),
      expect.any(AbortSignal),
    );
  });

  it("hides AI tutor button when lesson has no bound tutor", async () => {
    vi.spyOn(openLessonsApi, "getPublicDetail").mockResolvedValue({
      id: 11,
      code: "custom_plain",
      title: "纯互动演示课",
      lesson_type: "package",
      package_version: 1,
      student_entry: "student.html",
      hosted_student_url: "/api/v1/it/open-lessons/hosted/custom_plain/student.html?v=1",
      has_tutor: false,
      active_batch_id: 2,
      active_batch_label: "默认场次",
    });

    render(
      <MemoryRouter initialEntries={["/it-technology/open-lesson/custom_plain"]}>
        <Routes>
          <Route path="/it-technology/open-lesson/:code" element={<OpenLessonPlayer />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByTitle("纯互动演示课");
    expect(screen.queryByRole("button", { name: "AI 助教" })).not.toBeInTheDocument();
  });

  it("renders AI tutor badge and admin-only teacher link in default all-resources view", () => {
    render(
      <MemoryRouter initialEntries={["/it-technology"]}>
        <ITResourceDirectory
          resources={[
            {
              id: "custom_dual",
              flagKey: "it_game_lock_cracker_enabled",
              group: "lessons",
              title: "双端实时调查",
              meta: "互动调查",
              icon: Presentation,
              href: "/it-technology/open-lesson/custom_dual",
              newTab: true,
              hasTutor: true,
              teacherHref: "/it-technology/open-lesson/custom_dual/teacher",
            },
            {
              id: "custom_student_only",
              flagKey: "it_game_lock_cracker_enabled",
              group: "lessons",
              title: "单端体验课",
              meta: "体验课",
              icon: Presentation,
              href: "/it-technology/open-lesson/custom_student_only",
              newTab: true,
            },
          ]}
          progress={{}}
          onRollCall={() => {}}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText("AI 助教")).toBeInTheDocument();
    const teacherLink = screen.getByRole("link", { name: "双端实时调查 教师端" });
    expect(teacherLink).toHaveAttribute("href", "/it-technology/open-lesson/custom_dual/teacher");
    expect(screen.queryByRole("link", { name: "单端体验课 教师端" })).not.toBeInTheDocument();
  });
});
