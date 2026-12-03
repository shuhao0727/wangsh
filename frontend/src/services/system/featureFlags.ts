import { isAxiosError } from 'axios';
import { api, captureAuthRequestConfig } from '../api';

export interface FeatureFlag {
  id?: number;
  key: string;
  value: any;
  updated_at?: string;
}

const API_PREFIX = '/system';
const publicFlagsUrl = `${API_PREFIX}/public/feature-flags`;

type PublicFlags = Record<string, boolean | null>;
type PublicFlag = { key: string; value: { enabled?: boolean } };
type PublicFlagBatch = {
  config: ReturnType<typeof captureAuthRequestConfig>;
  request: Promise<PublicFlags>;
  legacyReads: Map<string, Promise<PublicFlag>>;
};

// Share only overlapping reads. A later navigation or retry reads the current settings.
let pending: PublicFlagBatch | undefined;

function readPublicFlags(): PublicFlagBatch {
  const config = captureAuthRequestConfig();
  if (pending?.config._authEpoch === config._authEpoch) return pending;

  const request = api.client.get<PublicFlags>(publicFlagsUrl, config)
    .then(({ data }) => {
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw new Error('公开开关响应格式错误');
      }
      return data;
    })
    .finally(() => {
      if (pending?.request === request) pending = undefined;
    });
  pending = { config, request, legacyReads: new Map() };
  return pending;
}

export const featureFlagsApi = {
  // 获取所有功能开关 (Admin)
  list: async () => {
    const response = await api.client.get<FeatureFlag[]>(`${API_PREFIX}/feature-flags`);
    return response.data;
  },

  // 获取单个功能开关 (Admin)
  get: async (key: string) => {
    const response = await api.client.get<FeatureFlag>(`${API_PREFIX}/feature-flags/${key}`);
    return response.data;
  },

  // 创建或更新功能开关 (Admin)
  save: async (data: FeatureFlag) => {
    const response = await api.client.post<FeatureFlag>(`${API_PREFIX}/feature-flags`, data);
    pending = undefined;
    return response.data;
  },

  getPublic: async (key: string): Promise<PublicFlag> => {
    const batch = readPublicFlags();
    let flags: PublicFlags;
    try {
      flags = await batch.request;
    } catch (error) {
      // On an older server, each distinct key in this batch uses its original endpoint once.
      if (!isAxiosError(error) || error.response?.status !== 404) throw error;
      let single = batch.legacyReads.get(key);
      if (!single) {
        single = api.client.get<PublicFlag>(`${publicFlagsUrl}/${encodeURIComponent(key)}`, batch.config)
          .then(({ data }) => data);
        batch.legacyReads.set(key, single);
      }
      return single;
    }
    if (!Object.hasOwn(flags, key)) {
      throw Object.assign(new Error('Public feature flag not found'), { status: 404 });
    }
    const enabled = flags[key];
    if (enabled === null) return { key, value: {} };
    if (typeof enabled !== 'boolean') throw new Error('公开开关值格式错误');
    return { key, value: { enabled } };
  }
};
