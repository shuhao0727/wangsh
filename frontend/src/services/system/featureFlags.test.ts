import { beforeEach, describe, expect, it, vi } from 'vitest';
import { featureFlagsApi } from './featureFlags';

const { get, post, identity } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  identity: { epoch: 0 },
}));
vi.mock('../api', () => ({
  api: { client: { get, post } },
  captureAuthRequestConfig: () => ({ _authEpoch: identity.epoch }),
}));

const listUrl = '/system/public/feature-flags';
const nav = 'articles_nav_enabled';
const exam = 'it_exam_enabled';

describe('public feature flag reads', () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    identity.epoch++;
  });

  it('shares one public request across keys and repeated readers, then reads fresh values', async () => {
    get.mockResolvedValueOnce({ data: { [nav]: false, [exam]: null } });
    const results = await Promise.all([nav, exam, nav].map(key => featureFlagsApi.getPublic(key)));
    expect(get.mock.calls.map(([url]) => url)).toEqual([listUrl]);
    expect(results).toEqual([
      { key: nav, value: { enabled: false } },
      { key: exam, value: {} },
      { key: nav, value: { enabled: false } },
    ]);
    get.mockResolvedValueOnce({ data: { [exam]: true } });
    expect(await featureFlagsApi.getPublic(exam)).toEqual({ key: exam, value: { enabled: true } });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('propagates a failed batch without fanning out and supports the next retry', async () => {
    const unavailable = Object.assign(new Error('unavailable'), { response: { status: 503 } });
    get.mockRejectedValueOnce(unavailable);
    const results = await Promise.allSettled([nav, exam].map(key => featureFlagsApi.getPublic(key)));
    expect(results).toEqual(Array(2).fill({ status: 'rejected', reason: unavailable }));
    expect(get.mock.calls.map(([url]) => url)).toEqual([listUrl]);
    get.mockResolvedValueOnce({ data: { [nav]: true } });
    expect((await featureFlagsApi.getPublic(nav)).value.enabled).toBe(true);
  });

  it('keeps an unsupported key distinct from an unset public flag', async () => {
    get.mockResolvedValueOnce({ data: { [nav]: null } });
    const [unset, unsupported] = await Promise.allSettled([nav, exam].map(key => featureFlagsApi.getPublic(key)));
    expect(unset).toEqual({ status: 'fulfilled', value: { key: nav, value: {} } });
    expect(unsupported).toMatchObject({ status: 'rejected', reason: { status: 404 } });
    expect(get.mock.calls.map(([url]) => url)).toEqual([listUrl]);
  });

  it('can read an older server through its original public endpoints', async () => {
    const notFound = Object.assign(new Error('not found'), { isAxiosError: true, response: { status: 404 } });
    get.mockImplementation(async (url: string) => {
      if (url === listUrl || url.endsWith('/' + exam)) throw notFound;
      return { data: { key: nav, value: { enabled: true } } };
    });
    const results = await Promise.allSettled([nav, exam, nav, exam].map(key => featureFlagsApi.getPublic(key)));
    expect(results).toEqual([
      { status: 'fulfilled', value: { key: nav, value: { enabled: true } } },
      { status: 'rejected', reason: notFound },
      { status: 'fulfilled', value: { key: nav, value: { enabled: true } } },
      { status: 'rejected', reason: notFound },
    ]);
    expect(get.mock.calls.map(([url]) => url)).toEqual([listUrl, listUrl + '/' + nav, listUrl + '/' + exam]);
  });

  it.each(['save', 'identity change'])('starts a new read after %s, even with an older request pending', async change => {
    let finishOld!: (response: unknown) => void;
    let finishNew!: (response: unknown) => void;
    get.mockReturnValueOnce(new Promise(resolve => { finishOld = resolve; }));
    get.mockReturnValueOnce(new Promise(resolve => { finishNew = resolve; }));
    const old = featureFlagsApi.getPublic(nav);
    if (change === 'save') {
      const flag = { key: nav, value: { enabled: true } };
      post.mockResolvedValueOnce({ data: flag });
      await featureFlagsApi.save(flag);
    } else {
      identity.epoch++;
    }
    const fresh = featureFlagsApi.getPublic(nav);
    finishOld({ data: { [nav]: false } });
    await old;
    const concurrent = featureFlagsApi.getPublic(exam);
    finishNew({ data: { [nav]: true, [exam]: true } });
    expect((await fresh).value.enabled).toBe(true);
    expect((await concurrent).value.enabled).toBe(true);
    expect(get.mock.calls.map(([url]) => url)).toEqual([listUrl, listUrl]);
  });
});
