// The still pictures of the harbor (Stage 8, Task 12): `pnpm harbor`. Opens the fixtures build in Playwright's Chromium
// on this computer's GPU, with motion off, and saves
//   src/assets/harbor.webp                  the scene alone, for the plain view and the share cards
//   docs/assets/screenshot-dashboard.png    the page as it opens, for the README
// Two runs can differ by one step of a color in a few pixels (the GPU rounds), which nobody can see: then the old file
// stays, so a run with nothing new leaves no diff. After a new harbor.webp, run `pnpm og`: the cards show it too.
// `pnpm harbor --from dist` uses a fixtures build that's already there. `pnpm harbor --readme` makes only the README's: the
// plain view's picture and the share cards were approved without the clouds (#371), which a new harbor.webp would have.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { chromium } from '@playwright/test';

import { OUT, buildFixtures, serve } from './fixtures-site.mjs';

const ROOT = process.cwd();
/** A color channel may be this far off, of 255, before a picture counts as new. */
const SAME = 12;
/** The webp is made from this once, then made smaller for each screen by the build. */
const QUALITY = 0.95;
const PICTURES = [
  { file: 'src/assets/harbor.webp', type: 'image/webp', width: 2400, height: 900, sceneOnly: true },
  {
    file: 'docs/assets/screenshot-dashboard.png',
    type: 'image/png',
    width: 1440,
    height: 900,
    sceneOnly: false,
  },
];
const SCENE_ONLY = 'body * { visibility: hidden !important } canvas { visibility: visible !important }';
const GPU = { win32: 'd3d11', darwin: 'metal' }[process.platform] ?? 'gl';

const dataUrl = (type, bytes) => `data:${type};base64,${bytes.toString('base64')}`;

/** Opens the site and takes the picture as a PNG once all of the harbor is there. */
async function shoot(browser, url, { width, height, sceneOnly }) {
  const page = await browser.newPage({
    viewport: { width, height },
    reducedMotion: 'reduce',
    bypassCSP: true,
  });
  // The arrival card (#362) would stand over the harbor's corner.
  await page.addInitScript(() => {
    sessionStorage.setItem('card', '1');
  });
  await page.goto(url);
  const gpu = await page.evaluate(() => {
    const gl = globalThis.document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'none';
  });
  if (/none|swiftshader|llvmpipe/i.test(gpu)) throw new Error(`this needs a GPU, and Chromium has: ${gpu}`);
  // The bay, the landmarks, and the booth load after the first frame.
  await page.waitForFunction(() => {
    const scene = globalThis.__scene3d;
    return scene?.bay?.() && scene.landmarks?.() && scene.booth?.() && !scene.moving?.();
  });
  if (sceneOnly) await page.addStyleTag({ content: SCENE_ONLY });
  await page.evaluate(() => globalThis.document.fonts.ready);
  // The last things fade in, and the animals settle.
  await page.waitForTimeout(2500);
  const shot = await page.screenshot({ animations: 'disabled' });
  await page.close();
  return shot;
}

/** `shot` in the picture's own format, and how far it is from the file we have: 255 with no file or another size. */
async function compare(browser, shot, { file, type }) {
  const path = join(ROOT, file);
  const page = await browser.newPage();
  const result = await page.evaluate(
    async ({ now, before, type, quality }) => {
      const pixels = async (src) => {
        const image = new globalThis.Image();
        image.src = src;
        await image.decode();
        const canvas = globalThis.document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        return { canvas, data: context.getImageData(0, 0, canvas.width, canvas.height).data };
      };
      const encoded = (await pixels(now)).canvas.toDataURL(type, quality);
      if (!before) return { encoded, off: 255 };
      const [a, b] = await Promise.all([pixels(encoded), pixels(before)]);
      if (a.canvas.width !== b.canvas.width || a.canvas.height !== b.canvas.height)
        return { encoded, off: 255 };
      let off = 0;
      for (let i = 0; i < a.data.length; i++) off = Math.max(off, Math.abs(a.data[i] - b.data[i]));
      return { encoded, off };
    },
    {
      now: dataUrl('image/png', shot),
      before: existsSync(path) ? dataUrl(type, readFileSync(path)) : undefined,
      type,
      quality: QUALITY,
    },
  );
  await page.close();
  // A PNG loses nothing, and Playwright's own is the smaller one.
  const bytes = type === 'image/png' ? shot : Buffer.from(result.encoded.split(',')[1], 'base64');
  return { bytes, off: result.off };
}

async function main() {
  const pictures = process.argv.includes('--readme')
    ? PICTURES.filter((picture) => !picture.sceneOnly)
    : PICTURES;
  const from = process.argv.indexOf('--from');
  const dir = from === -1 ? OUT : resolve(process.argv[from + 1] ?? '');
  if (from === -1) buildFixtures();
  const site = await serve(dir);
  const browser = await chromium.launch({
    args: [`--use-angle=${GPU}`, '--enable-gpu', '--ignore-gpu-blocklist'],
  });
  try {
    await Promise.all(
      pictures.map(async (picture) => {
        const { bytes, off } = await compare(browser, await shoot(browser, site.url, picture), picture);
        if (off > SAME) writeFileSync(join(ROOT, picture.file), bytes);
        console.log(
          `harbor: ${picture.file} ${off > SAME ? `written (${String(bytes.length)} bytes)` : 'is the same'}`,
        );
      }),
    );
  } finally {
    await browser.close();
    site.close();
    if (from === -1) rmSync(OUT, { recursive: true, force: true });
  }
}

await main();
