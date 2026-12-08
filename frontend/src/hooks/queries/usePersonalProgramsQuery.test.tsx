import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  usePersonalProgramsNavStatus,
  usePersonalProgramsStatuses,
  useTogglePersonalProgram,
} from "./usePersonalProgramsQuery";
import { queryKeys } from "./queryKeys";
import * as registry from "@/features/personal-programs/registry";
import { featureFlagsApi } from "@/services/system/featureFlags";

vi.mock("@/services/system/featureFlags", () => ({
  featureFlagsApi: {
    getPublic: vi.fn(),
    save: vi.fn(),
  },
}));

function makeWrapper() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, Wrapper };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("usePersonalProgramsQuery", () => {
  it("loads program configs with publicModes and nav status", async () => {
    vi.spyOn(registry, "readAllPersonalProgramConfigs").mockResolvedValue({
      xbk: { status: "enabled", publicMode: "self_lookup" },
    });
    vi.mocked(featureFlagsApi.getPublic).mockResolvedValue({
      key: "personal_programs_nav_enabled",
      value: { enabled: false },
    });

    const { Wrapper } = makeWrapper();
    const { result: statusHook } = renderHook(() => usePersonalProgramsStatuses(), {
      wrapper: Wrapper,
    });
    const { result: navHook } = renderHook(() => usePersonalProgramsNavStatus(), {
      wrapper: Wrapper,
    });

    await waitFor(() => expect(statusHook.current.isPending).toBe(false));
    expect(statusHook.current.statuses).toEqual({ xbk: "enabled" });
    expect(statusHook.current.publicModes).toEqual({ xbk: "self_lookup" });
    await waitFor(() => expect(navHook.current.navHidden).toBe(true));
  });

  it("rolls back only the failing program entry on concurrent toggle failure", async () => {
    const { client, Wrapper } = makeWrapper();
    client.setQueryData(queryKeys.personalPrograms.configs(), {
      xbk: { status: "disabled", publicMode: "self_lookup" },
      other: { status: "enabled" },
    });
    vi.spyOn(registry, "savePersonalProgramConfig").mockRejectedValueOnce(
      new Error("forbidden"),
    );

    const { result } = renderHook(() => useTogglePersonalProgram(), {
      wrapper: Wrapper,
    });

    await expect(
      act(() =>
        result.current.mutateAsync({
          program: registry.PERSONAL_PROGRAMS[0],
          enabled: true,
          publicMode: "full_roster",
        }),
      ),
    ).rejects.toThrow("forbidden");

    expect(client.getQueryData(queryKeys.personalPrograms.configs())).toEqual({
      xbk: { status: "disabled", publicMode: "self_lookup" },
      other: { status: "enabled" },
    });
  });
});
