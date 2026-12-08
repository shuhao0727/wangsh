import { api } from "../api";

export type XbkPublicMode = "self_lookup" | "full_roster";

export interface XbkPublicConfig {
  enabled: boolean;
  public_mode?: XbkPublicMode;
}

export const xbkPublicConfigApi = {
  get: async (): Promise<XbkPublicConfig> => {
    const res = await api.client.get("/xbk/public-config");
    return res.data as XbkPublicConfig;
  },
  set: async (
    payload: boolean | { enabled?: boolean; public_mode?: XbkPublicMode },
  ): Promise<XbkPublicConfig> => {
    const body = typeof payload === "boolean" ? { enabled: payload } : payload;
    const res = await api.client.put("/xbk/public-config", body);
    return res.data as XbkPublicConfig;
  },
};

