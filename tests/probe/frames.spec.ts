import { test } from '@playwright/test';

// Temporary measurement for #322: removed before review.
interface Probe {
  __beats: [at: number, gap: number][];
  __frames: [at: number, work: number][];
}

for (const [width, height] of [
  [1280, 800],
  [1920, 1080],
] as const)
  test(`frames at ${String(width)}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      const beats: Probe['__beats'] = [];
      const frames: Probe['__frames'] = [];
      Object.assign(window, { __beats: beats, __frames: frames });
      let last = performance.now();
      setInterval(() => {
        const now = performance.now();
        beats.push([Math.round(now), Math.round(now - last)]);
        last = now;
      }, 20);
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (fn) =>
        raf((time) => {
          const start = performance.now();
          fn(time);
          frames.push([Math.round(start), Math.round(performance.now() - start)]);
        });
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width, height });
    await page.goto('./?run=kubectl%20get%20nodes');
    await page.locator('[data-scene3d="ready"]').waitFor();
    const input = page.getByRole('textbox', { name: 'Command' });
    await input.fill('kubectl describe pod asktrace');
    await input.press('Enter');
    await page.waitForTimeout(8000);
    const result = await page.evaluate(() => {
      const { __beats: beats, __frames: frames } = window as unknown as Probe;
      const canvas = document.querySelector<HTMLCanvasElement>('[data-scene3d] canvas');
      const gl = canvas?.getContext('webgl2');
      const info = gl?.getExtension('WEBGL_debug_renderer_info');
      const renderer: unknown = info && gl?.getParameter(info.UNMASKED_RENDERER_WEBGL);
      return {
        canvas: [canvas?.width, canvas?.height],
        renderer,
        longBeats: beats.filter(([, gap]) => gap > 150),
        frames: frames.length,
        gaps: frames.map(([at], i) => at - (frames[i - 1]?.[0] ?? at)).slice(-120),
        work: frames.map(([, work]) => work).slice(-120),
      };
    });
    console.log('PROBE', process.env.PROBE_DPR, width, JSON.stringify(result));
  });
