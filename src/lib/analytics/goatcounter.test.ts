import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as Features from '@/config/features';
import { site } from '@/config/site';

import { count, countUrl, OPT_OUT_KEY, readOptOut } from './goatcounter';

// The flags each test turns on: `analytics` alone is the production setup once it ships.
const flags = new Set<string>();
vi.mock('@/config/features', async (load) => {
  const actual = await load<typeof Features>();
  return { ...actual, isEnabled: (flag: string) => flags.has(flag) };
});

/** A store like the browser's, or one that throws (private mode, storage off). */
function stubStorage(store: Map<string, string> | 'throws') {
  const fail = () => {
    throw new Error('SecurityError');
  };
  vi.stubGlobal(
    'localStorage',
    store === 'throws'
      ? { getItem: fail, setItem: fail, removeItem: fail }
      : {
          getItem: (key: string) => store.get(key) ?? null,
          setItem: (key: string, value: string) => store.set(key, value),
          removeItem: (key: string) => store.delete(key),
        },
  );
}

describe('countUrl', () => {
  it('builds the GoatCounter count URL for the site code', () => {
    expect(site.analytics.endpoint).toBe(`https://${site.analytics.code}.goatcounter.com/count`);
    const url = new URL(countUrl('/projects/asktrace/', { event: false }));
    expect(url.origin + url.pathname).toBe('https://roarceus.goatcounter.com/count');
    expect(url.searchParams.get('p')).toBe('/projects/asktrace/');
    expect(url.searchParams.has('e')).toBe(false);
    expect(url.searchParams.get('rnd')).toMatch(/^[a-z0-9]+$/);
  });

  it('marks an event with e=true', () => {
    const url = new URL(countUrl('cmd/get-pods', { event: true }));
    expect(url.searchParams.get('p')).toBe('cmd/get-pods');
    expect(url.searchParams.get('e')).toBe('true');
  });
});

describe('readOptOut', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('?count=off opts this browser out and ?count=on opts it back in', () => {
    const store = new Map<string, string>();
    stubStorage(store);
    expect(readOptOut('')).toBe(false);
    expect(readOptOut('?count=off')).toBe(true);
    expect(store.get(OPT_OUT_KEY)).toBe('1');
    expect(readOptOut('?run=get+pods')).toBe(true);
    expect(readOptOut('?count=on')).toBe(false);
    expect(store.has(OPT_OUT_KEY)).toBe(false);
  });

  it('counts as opted out when storage throws and the page asked for off, and in on otherwise', () => {
    stubStorage('throws');
    expect(readOptOut('?count=off')).toBe(true);
    expect(readOptOut('')).toBe(false);
    expect(readOptOut('?count=on')).toBe(false);
  });
});

describe('count', () => {
  const beacon = vi.fn(() => true);
  const images: string[] = [];

  beforeEach(() => {
    flags.clear();
    flags.add('analytics');
    beacon.mockClear();
    images.length = 0;
    stubStorage(new Map());
    vi.stubGlobal('location', { origin: site.url, search: '' });
    vi.stubGlobal('navigator', { sendBeacon: beacon });
    vi.stubGlobal(
      'Image',
      class {
        set src(value: string) {
          images.push(value);
        }
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('sends one beacon on the production site with the flag on', () => {
    count('cmd/get-pods', { event: true });
    expect(beacon).toHaveBeenCalledTimes(1);
    const [url] = beacon.mock.calls[0] as unknown as [string];
    expect(new URL(url).searchParams.get('p')).toBe('cmd/get-pods');
    expect(images).toEqual([]);
  });

  it('falls back to an image request when sendBeacon is missing or refuses', () => {
    vi.stubGlobal('navigator', {});
    count('/', { event: false });
    beacon.mockReturnValueOnce(false);
    vi.stubGlobal('navigator', { sendBeacon: beacon });
    count('/updates/', { event: false });
    expect(images.map((src) => new URL(src).searchParams.get('p'))).toEqual(['/', '/updates/']);
  });

  it('sends nothing with the flag off', () => {
    flags.clear();
    count('cmd/get-pods', { event: true });
    expect(beacon).not.toHaveBeenCalled();
    expect(images).toEqual([]);
  });

  it('sends nothing in the fixtures build', () => {
    flags.add('fixtures');
    count('cmd/get-pods', { event: true });
    expect(beacon).not.toHaveBeenCalled();
  });

  it('sends nothing on a preview base path', () => {
    vi.stubEnv('BASE_URL', '/pr-253/');
    count('cmd/get-pods', { event: true });
    expect(beacon).not.toHaveBeenCalled();
  });

  it('sends nothing off the production origin (local builds, other hosts)', () => {
    vi.stubGlobal('location', { origin: 'http://localhost:4321', search: '' });
    count('/', { event: false });
    expect(beacon).not.toHaveBeenCalled();
  });

  it('sends nothing once this browser opted out, and again after it opts back in', () => {
    vi.stubGlobal('location', { origin: site.url, search: '?count=off' });
    count('/', { event: false });
    vi.stubGlobal('location', { origin: site.url, search: '' });
    count('cmd/get-pods', { event: true });
    expect(beacon).not.toHaveBeenCalled();
    vi.stubGlobal('location', { origin: site.url, search: '?count=on' });
    count('/', { event: false });
    expect(beacon).toHaveBeenCalledTimes(1);
  });

  it('never throws, even when sending fails', () => {
    vi.stubGlobal('navigator', {
      sendBeacon: () => {
        throw new TypeError('blocked');
      },
    });
    vi.stubGlobal('Image', undefined);
    expect(() => {
      count('/', { event: false });
    }).not.toThrow();
  });
});
