import { isEnabled } from '@/config/features';
import { site } from '@/config/site';

/**
 * GoatCounter page views and command events (stage-6 design §8). No third-party script: each count is
 * one request to `site.analytics.endpoint`, so the CSP allows only that origin. Nothing is sent with the
 * `analytics` flag off, in the fixtures build, on a preview base path, off the production origin, or
 * from a browser I opted out with `?count=off`. Command events name themselves with `eventPath`
 * (`events.ts`), which page views don't load.
 */

export function countUrl(path: string, { event }: { event: boolean }): string {
  const url = new URL(site.analytics.endpoint);
  url.searchParams.set('p', path);
  if (event) url.searchParams.set('e', 'true');
  // GoatCounter's own script adds this too, so no cache answers a count.
  url.searchParams.set('rnd', Math.random().toString(36).slice(2, 7) || '0');
  return url.href;
}

export const OPT_OUT_KEY = 'roarceus.count.off';

/**
 * Whether this browser is opted out. `?count=off` stores the opt-out and `?count=on` clears it, so I
 * open each once per browser. Storage that throws still honors the page's own `?count=off`.
 */
export function readOptOut(search: string): boolean {
  const asked = new URLSearchParams(search).get('count');
  try {
    if (asked === 'off') localStorage.setItem(OPT_OUT_KEY, '1');
    if (asked === 'on') localStorage.removeItem(OPT_OUT_KEY);
    return localStorage.getItem(OPT_OUT_KEY) === '1';
  } catch {
    return asked === 'off';
  }
}

function allowed(): boolean {
  return (
    isEnabled('analytics') &&
    !isEnabled('fixtures') &&
    import.meta.env.BASE_URL === '/' &&
    location.origin === site.url &&
    !readOptOut(location.search)
  );
}

/** Sends one count, or nothing (see the module comment). Never throws. */
export function count(path: string, options: { event: boolean }): void {
  try {
    if (!allowed()) return;
    const url = countUrl(path, options);
    // Older browsers lack sendBeacon; it also returns false when it won't queue the request.
    if ('sendBeacon' in navigator && navigator.sendBeacon(url)) return;
    new Image().src = url;
  } catch {
    // A blocked request or a missing API costs a count, never the page.
  }
}
