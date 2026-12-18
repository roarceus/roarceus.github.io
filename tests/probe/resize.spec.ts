import { test } from '@playwright/test';
test('resize loop', async ({ page }) => {
  // The clock the fixture used to install, whose frames are timers.
  if (process.env.PROBE_CLOCK) await page.clock.setFixedTime('2026-01-15T12:00:00Z');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const log: string[] = [];
    Object.assign(window, { __software3d: true, __fpsWatch: { below: 1000, forMs: 200 }, __log: log });
    const name = (t: Element) =>
      `${t.tagName}.${t
        .getAttributeNames()
        .filter((a) => a.startsWith('data-'))
        .join(',')}|${(t.getAttribute('class') ?? '').slice(0, 30)}`;
    const RO = window.ResizeObserver;
    let inLoop = false;
    const seen = new Set<Element>();
    const now = () => String(Math.round(performance.now()));
    window.ResizeObserver = class extends RO {
      constructor(cb: ResizeObserverCallback) {
        super((entries, o) => {
          const live = [...seen].filter((e) => e.isConnected);
          const size = (e: Element) => {
            const r = getComputedStyle(e);
            return `${r.width}x${r.height}`;
          };
          const before = live.map(size);
          cb(entries, o);
          inLoop = true;
          setTimeout(() => {
            inLoop = false;
          }, 0);
          queueMicrotask(() => {
            queueMicrotask(() => {
              queueMicrotask(() => {
                const later = live.filter((e, i) => e.isConnected && size(e) !== before[i]);
                if (later.length) log.push(`      LATER ${later.map(name).join(' ; ')}`);
              });
            });
          });
          const changed = live.map((e, i) => [e, before[i], size(e)] as const).filter(([, a, b]) => a !== b);
          log.push(
            `${now()} ${entries.map((e) => `${name(e.target)} ${String(Math.round(e.contentRect.width))}x${String(Math.round(e.contentRect.height * 10) / 10)}`).join(' ; ')}${changed.map(([e, a, b]) => `\n      CHANGED ${name(e)} ${String(a)} -> ${b}`).join('')}`,
          );
        });
      }
      override observe(t: Element, opt?: ResizeObserverOptions) {
        seen.add(t);
        log.push(
          `${now()} observe ${inLoop ? `IN-LOOP ${String(new Error().stack).slice(0, 400)} ` : ''}${name(t)}`,
        );
        super.observe(t, opt);
      }
    };
    window.addEventListener('error', (e) => log.push(`${now()} !!! ${e.message}`));
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('./');
  await page.locator('[data-scene3d="ready"]').waitFor();
  const input = page.getByRole('textbox', { name: 'Command' });
  await input.fill('kubectl describe pod asktrace');
  await input.press('Enter');
  await page.locator('[data-renderer="svg"]').waitFor();
  await page.evaluate(() => {
    Reflect.deleteProperty(window, '__fpsWatch');
    (window as unknown as { __log: string[] }).__log.push('=== retry');
  });
  await page.getByRole('button', { name: 'Try 3D again' }).click();
  await page.locator('[data-renderer="webgl"]').waitFor();
  await page.waitForFunction(() => window.__scene3d?.gliding?.() === false);
  const log = await page.evaluate(() => (window as unknown as { __log: string[] }).__log);
  console.log(`RESULT ${errors.length ? 'ERR' : 'ok'}`);
  if (errors.length || process.env.PROBE_ALL) console.log(log.slice(log.indexOf('=== retry')).join('\n'));
});
