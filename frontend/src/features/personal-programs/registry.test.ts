import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PERSONAL_PROGRAMS,
  readAllPersonalProgramConfigs,
  readAllPersonalProgramStatuses,
  readPersonalProgramConfig,
  readPersonalProgramEnabled,
  savePersonalProgramConfig,
  savePersonalProgramEnabled,
  type PersonalProgramDefinition,
} from "./registry";
import { featureFlagsApi } from "@/services/system/featureFlags";
import { xbkPublicConfigApi } from "@/services/xbk/publicConfig";

vi.mock("@/services/system/featureFlags", () => ({
  featureFlagsApi: {
    getPublic: vi.fn(),
    save: vi.fn(),
  },
}));

vi.mock("@/services/xbk/publicConfig", () => ({
  xbkPublicConfigApi: {
    get: vi.fn(),
  },
}));

describe("personal-programs registry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("keeps unique ids, flagKeys, and routes across PERSONAL_PROGRAMS", () => {
    const ids = PERSONAL_PROGRAMS.map((item) => item.id);
    const flagKeys = PERSONAL_PROGRAMS.map((item) => item.flagKey);
    const routes = PERSONAL_PROGRAMS.map((item) => item.route);

    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(flagKeys).size).toBe(flagKeys.length);
    expect(new Set(routes).size).toBe(routes.length);
    expect(PERSONAL_PROGRAMS[0]?.id).toBe("xbk");
  });

  it("reads public flags and maps enabled, disabled, and errors independently", async () => {
    const programs: PersonalProgramDefinition[] = [
      PERSONAL_PROGRAMS[0],
      {
        ...PERSONAL_PROGRAMS[0],
        id: "second",
        flagKey: "second_public_enabled",
        route: "/second",
        legacyReadFallback: undefined,
        readConfigFallback: undefined,
      },
      {
        ...PERSONAL_PROGRAMS[0],
        id: "broken",
        flagKey: "broken_public_enabled",
        route: "/broken",
        legacyReadFallback: undefined,
        readConfigFallback: undefined,
      },
    ];

    vi.mocked(featureFlagsApi.getPublic).mockImplementation(async (key) => {
      if (key === "xbk_public_enabled") return { key, value: { enabled: true } };
      if (key === "second_public_enabled") return { key, value: { enabled: false } };
      throw new Error("network error");
    });
    vi.mocked(xbkPublicConfigApi.get).mockResolvedValue({
      enabled: true,
      public_mode: "full_roster",
    });

    const statuses = await readAllPersonalProgramStatuses(programs);
    expect(statuses).toEqual({
      xbk: "enabled",
      second: "disabled",
      broken: "error",
    });

    const configs = await readAllPersonalProgramConfigs(programs);
    expect(configs).toEqual({
      xbk: { status: "enabled", publicMode: "full_roster" },
      second: { status: "disabled", publicMode: "self_lookup" },
      broken: { status: "error" },
    });
  });

  it("falls back to legacy endpoint only on 404 and propagates non-404 errors", async () => {
    const program = PERSONAL_PROGRAMS[0];

    vi.mocked(featureFlagsApi.getPublic).mockRejectedValueOnce(
      Object.assign(new Error("not found"), { status: 404 }),
    );
    vi.mocked(xbkPublicConfigApi.get).mockResolvedValueOnce({
      enabled: true,
      public_mode: "self_lookup",
    });

    await expect(readPersonalProgramEnabled(program)).resolves.toBe(true);
    expect(xbkPublicConfigApi.get).toHaveBeenCalledTimes(1);

    vi.mocked(featureFlagsApi.getPublic).mockRejectedValueOnce(
      Object.assign(new Error("not found"), { status: 404 }),
    );
    vi.mocked(xbkPublicConfigApi.get).mockResolvedValueOnce({
      enabled: false,
      public_mode: "full_roster",
    });
    await expect(readPersonalProgramConfig(program)).resolves.toEqual({
      enabled: false,
      publicMode: "full_roster",
    });

    vi.mocked(featureFlagsApi.getPublic).mockRejectedValueOnce({
      response: { status: 503 },
    });
    await expect(readPersonalProgramEnabled(program)).rejects.toMatchObject({
      response: { status: 503 },
    });
  });

  it("persists switch toggles and mode configs through featureFlagsApi.save", async () => {
    vi.mocked(featureFlagsApi.save).mockResolvedValueOnce({
      key: "xbk_public_enabled",
      value: { enabled: false },
    });
    const saved = await savePersonalProgramEnabled(PERSONAL_PROGRAMS[0], false);
    expect(saved).toBe(false);

    vi.mocked(featureFlagsApi.save).mockResolvedValueOnce({
      key: "xbk_public_enabled",
      value: { enabled: true, public_mode: "full_roster" },
    });
    const savedCfg = await savePersonalProgramConfig(PERSONAL_PROGRAMS[0], {
      enabled: true,
      publicMode: "full_roster",
    });
    expect(savedCfg).toEqual({ enabled: true, publicMode: "full_roster" });
  });
});
