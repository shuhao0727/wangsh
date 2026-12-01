import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MLFullPage from "@/features/it-technology/courses/ml/LearningPage";
import AIFullPage from "@/features/it-technology/courses/ai/LearningPage";
import AgentsFullPage from "@/features/it-technology/courses/agents/LearningPage";
import MindmapGallery from "@/pages/MindmapGallery";
import { api } from "@services";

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
  },
}));

vi.mock("@/lib/mindmapRuntime", () => ({
  isMindmapEditorRuntimeAvailable: () => true,
  MINDMAP_EDITOR_UNAVAILABLE_MESSAGE: "unavailable",
}));

vi.mock("@/features/it-technology/learning/MindMapViewer", () => ({
  default: ({ markdown }: { markdown: string }) => <div>{markdown}</div>,
}));

const okResponse = (data: unknown = []) =>
  ({
    ok: true,
    status: 200,
    json: vi.fn().mockResolvedValue(data),
  }) as unknown as Response;

describe("guest and loading auth guards on IT courses and MindmapGallery", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    mockAuthState.value = { isLoading: false, isAuthenticated: false };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse([])));
    vi.spyOn(api.client, "get").mockResolvedValue({ data: [] } as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    ["ml", MLFullPage],
    ["ai", AIFullPage],
    ["agents", AgentsFullPage],
  ] as const)(
    "skips protected %s classroom progress APIs for loading/guest states and loads them after authentication",
    async (moduleKey, Page) => {
      mockAuthState.value = { isLoading: true, isAuthenticated: false };
      const { rerender } = render(
        <MemoryRouter initialEntries={[`/it-technology/${moduleKey}`]}>
          <Page />
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(fetch).not.toHaveBeenCalled();
        expect(api.client.get).not.toHaveBeenCalled();
      });

      mockAuthState.value = { isLoading: false, isAuthenticated: false };
      rerender(
        <MemoryRouter initialEntries={[`/it-technology/${moduleKey}`]}>
          <Page />
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(fetch).not.toHaveBeenCalled();
        expect(api.client.get).not.toHaveBeenCalled();
      });

      mockAuthState.value = { isLoading: false, isAuthenticated: true };
      rerender(
        <MemoryRouter initialEntries={[`/it-technology/${moduleKey}`]}>
          <Page />
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(vi.mocked(api.client.get)).toHaveBeenCalledWith(`/learning/progress/${moduleKey}`, undefined);
      });
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["ml", MLFullPage],
    ["ai", AIFullPage],
    ["agents", AgentsFullPage],
  ] as const)(
    "skips protected %s archive APIs (?tab=book) for loading/guest states and loads content + progress after authentication",
    async (moduleKey, Page) => {
      mockAuthState.value = { isLoading: true, isAuthenticated: false };
      const { rerender } = render(
        <MemoryRouter initialEntries={[`/it-technology/${moduleKey}?tab=book`]}>
          <Page />
        </MemoryRouter>,
      );

      expect(await screen.findByRole("button", { name: "保存进度" })).toBeInTheDocument();
      expect(fetch).not.toHaveBeenCalled();
      expect(api.client.get).not.toHaveBeenCalled();

      mockAuthState.value = { isLoading: false, isAuthenticated: false };
      rerender(
        <MemoryRouter initialEntries={[`/it-technology/${moduleKey}?tab=book`]}>
          <Page />
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(fetch).not.toHaveBeenCalled();
        expect(api.client.get).not.toHaveBeenCalled();
      });

      mockAuthState.value = { isLoading: false, isAuthenticated: true };
      rerender(
        <MemoryRouter initialEntries={[`/it-technology/${moduleKey}?tab=book`]}>
          <Page />
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes(`/api/v1/learning/content/${moduleKey}`))).toBe(true);
        expect(vi.mocked(api.client.get)).toHaveBeenCalledWith(`/learning/progress/${moduleKey}`, undefined);
      });
    },
  );

  it("loads public mindmaps without calling /my for guests, then loads /my when authenticated", async () => {
    mockAuthState.value = { isLoading: false, isAuthenticated: false };
    const { rerender } = render(
      <MemoryRouter initialEntries={["/mindmaps"]}>
        <MindmapGallery />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith("/api/v1/learning/mindmaps", expect.any(Object));
    });
    expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).endsWith("/my"))).toBe(false);

    mockAuthState.value = { isLoading: false, isAuthenticated: true };
    rerender(
      <MemoryRouter initialEntries={["/mindmaps"]}>
        <MindmapGallery />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).endsWith("/my"))).toBe(true);
    });
  });
});
