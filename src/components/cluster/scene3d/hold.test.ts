// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HOLD_MS, HOLD_SCRIPT, LOADING_MS } from './hold';

const root = document.documentElement;
const held = () => root.hasAttribute('data-hold3d');
const arriving = () => root.getAttribute('data-arrival');

/** Everything the script listens for, so one test's page doesn't answer in the next. */
let added: Parameters<Document['addEventListener']>[];

interface Visit {
  webgl2?: boolean;
  reduced?: boolean;
  search?: string;
  storage?: Partial<Storage>;
}

/** Runs the head script on a page, as a classic script in the head does. */
function visit({ webgl2 = true, reduced = false, search = '', storage = sessionStorage }: Visit = {}) {
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const run = new Function('window', 'document', 'matchMedia', 'location', 'sessionStorage', HOLD_SCRIPT) as (
    ...globals: unknown[]
  ) => void;
  run(
    webgl2 ? { WebGL2RenderingContext: true } : {},
    document,
    () => ({ matches: reduced }),
    { search },
    storage,
  );
}

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  added = [];
  const add = document.addEventListener.bind(document);
  vi.spyOn(document, 'addEventListener').mockImplementation(
    (...args: Parameters<Document['addEventListener']>) => {
      added.push(args);
      add(...args);
    },
  );
  document.body.replaceChildren(
    document
      .createRange()
      .createContextualFragment(
        '<h1 tabindex="-1">Name</h1><a href="#x">Plain view</a><div data-arrival-overlay><button data-arrival-skip><span>Skip</span></button></div>',
      ),
  );
});

afterEach(() => {
  for (const [type, listener] of added) document.removeEventListener(type, listener);
  vi.restoreAllMocks();
  vi.useRealTimers();
  Reflect.deleteProperty(document, 'hidden');
  for (const name of ['data-hold3d', 'data-arrival', 'data-locks']) root.removeAttribute(name);
});

describe('the hold on the 2D map', () => {
  it('holds the map back when the browser has WebGL2', () => {
    visit();
    expect(held()).toBe(true);
  });

  it('leaves the page alone without WebGL2', () => {
    visit({ webgl2: false });
    expect(held()).toBe(false);
    expect(arriving()).toBeNull();
  });

  it('lets the map show after 6 seconds on a page with no arrival, whatever 3D does', () => {
    visit({ reduced: true });
    vi.advanceTimersByTime(HOLD_MS - 1);
    expect(held()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(held()).toBe(false);
  });
});

describe('who gets the arrival', () => {
  it('starts it before the first paint, on a first visit', () => {
    visit();
    expect(arriving()).toBe('loading');
  });

  it.each<[string, Visit]>([
    ['reduced motion', { reduced: true }],
    ['a ?run= link', { search: '?run=kubectl+get+pods' }],
  ])('never with %s', (_, options) => {
    visit(options);
    expect(arriving()).toBeNull();
    // That visit doesn't use it up: the next one still gets it.
    expect(sessionStorage.getItem('arrived')).toBeNull();
  });

  it('plays once a session, a reload in the middle included', () => {
    visit();
    root.removeAttribute('data-arrival');
    visit();
    expect(arriving()).toBeNull();
  });

  it('counts storage that throws as not seen', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    visit({ storage: { getItem: blocked, setItem: blocked } });
    expect(arriving()).toBe('loading');
  });

  it('opens the first lock once the page is there', () => {
    visit();
    expect(root.dataset.locks).toBeUndefined();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect(root.dataset.locks).toBe('1');
  });
});

describe('ending it, before any island runs', () => {
  const ended = vi.fn();
  beforeEach(() => {
    ended.mockClear();
    document.addEventListener('arrival:ended', ended);
    visit();
  });

  it('ends on a click anywhere on Skip', () => {
    document.querySelector<HTMLElement>('[data-arrival-skip] span')?.click();
    expect(arriving()).toBeNull();
    expect(ended).toHaveBeenCalledOnce();
  });

  it('ends on Esc, and on no other key or click', () => {
    document.querySelector('a')?.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(arriving()).toBe('loading');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(arriving()).toBeNull();
  });

  it('ends when asked, once however often', () => {
    document.dispatchEvent(new Event('arrival:end'));
    document.dispatchEvent(new Event('arrival:end'));
    expect(ended).toHaveBeenCalledOnce();
  });

  it('gives a slow network 15 seconds, holding the map the whole time', () => {
    vi.advanceTimersByTime(LOADING_MS - 1);
    expect(arriving()).toBe('loading');
    expect(held()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(arriving()).toBeNull();
    expect(held()).toBe(false);
  });

  it('never cuts the flight short', () => {
    root.setAttribute('data-arrival', 'opening');
    vi.advanceTimersByTime(LOADING_MS);
    expect(arriving()).toBe('opening');
  });

  it('skipped early, waits for 3D like a repeat visit: 6 seconds from the start', () => {
    vi.advanceTimersByTime(2000);
    document.dispatchEvent(new Event('arrival:end'));
    expect(held()).toBe(true);
    vi.advanceTimersByTime(HOLD_MS - 2000);
    expect(held()).toBe(false);
  });

  it('skipped after those 6 seconds, shows the map at once', () => {
    vi.advanceTimersByTime(HOLD_MS + 1000);
    expect(held()).toBe(true);
    document.dispatchEvent(new Event('arrival:end'));
    expect(held()).toBe(false);
  });

  it('is over when the visitor comes back to the tab, but not when a background tab first shows', () => {
    setHidden(false);
    expect(arriving()).toBe('loading');
    setHidden(true);
    expect(arriving()).toBe('loading');
    setHidden(false);
    expect(arriving()).toBeNull();
  });

  it('hands the focus Skip had to my name, and leaves any other focus alone', () => {
    document.querySelector<HTMLElement>('[data-arrival-skip]')?.focus();
    document.dispatchEvent(new Event('arrival:end'));
    expect(document.activeElement).toBe(document.querySelector('h1'));
  });

  it('leaves focus elsewhere where it is', () => {
    document.querySelector('a')?.focus();
    document.dispatchEvent(new Event('arrival:end'));
    expect(document.activeElement).toBe(document.querySelector('a'));
  });
});
