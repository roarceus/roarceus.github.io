import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as Run from '@/lib/commands/run';

const STEP = 'kubectl exec -it asktrace -- sh';
const reload = vi.fn();
const fetched = vi.fn();

/** The module as a newly loaded page has it. */
const page = async () => {
  vi.resetModules();
  return import('./reload');
};

beforeEach(() => {
  sessionStorage.clear();
  reload.mockReset();
  fetched.mockReset().mockResolvedValue({ ok: true });
  vi.stubGlobal('fetch', fetched);
  vi.stubGlobal('location', { href: 'https://example.test/base/', reload });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('an outdated page (#346)', () => {
  it('reloads past the cache, and the new page takes the command once', async () => {
    const old = await page();
    expect(await old.reloadInto(STEP)).toBe(true);
    expect(fetched).toHaveBeenCalledWith('https://example.test/base/', { cache: 'reload' });
    expect(reload).toHaveBeenCalledOnce();
    const fresh = await page();
    expect(fresh.takeResume()).toBe(STEP);
    expect(fresh.takeResume()).toBeUndefined();
  });

  it('comes back to the booth too (#344), and to nothing else that is described', async () => {
    const { RESUME, takeResume } = await page();
    sessionStorage.setItem(RESUME, 'kubectl describe svc sohan');
    expect(takeResume()).toBe('kubectl describe svc sohan');
    sessionStorage.setItem(RESUME, 'kubectl describe svc sohan-2');
    expect(takeResume()).toBeUndefined();
  });

  it('reloads once when it is asked twice', async () => {
    const { reloadInto } = await page();
    await reloadInto(STEP);
    expect(await reloadInto(STEP)).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('never reloads a page that is such a reload already', async () => {
    await (await page()).reloadInto(STEP);
    const fresh = await page();
    fresh.takeResume();
    expect(await fresh.reloadInto(STEP)).toBe(false);
    expect(reload).toHaveBeenCalledOnce();
  });

  it.each([
    ['offline', () => fetched.mockRejectedValue(new TypeError('Failed to fetch'))],
    ['when the page is gone', () => fetched.mockResolvedValue({ ok: false })],
    [
      'without storage, where it could not step inside',
      () =>
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
          throw new Error('blocked');
        }),
    ],
  ])('stays %s', async (_, set) => {
    set();
    const { reloadInto } = await page();
    expect(await reloadInto(STEP)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('starts as usual with nothing stored, without storage, or with any other command', async () => {
    const { RESUME, takeResume } = await page();
    expect(takeResume()).toBeUndefined();
    sessionStorage.setItem(RESUME, 'kubectl delete pod asktrace');
    expect(takeResume()).toBeUndefined();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(takeResume()).toBeUndefined();
  });
});

describe('a step inside whose commands are gone (#346)', () => {
  it.each([
    ['kubectl exec -it asktrace -- sh', 1],
    ['kubectl exit', 0],
  ])('%s asks for %i reloads', async (line, count) => {
    vi.resetModules();
    vi.doMock('@/lib/commands/run', async (original) => ({
      ...(await original<typeof Run>()),
      execute: () => Promise.reject(new TypeError('Failed to fetch dynamically imported module')),
    }));
    const [{ runCommand }, { $snapshot }, { SNAPSHOT }] = await Promise.all([
      import('./run'),
      import('./snapshot-loader'),
      import('@/lib/commands/fixtures'),
    ]);
    $snapshot.set({ status: 'ready', data: SNAPSHOT });
    await runCommand(line, 'link');
    expect(reload).toHaveBeenCalledTimes(count);
    vi.doUnmock('@/lib/commands/run');
  });
});
