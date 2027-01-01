import { ARRIVAL } from '../../src/lib/scene/arrival';
import { expect } from './fixtures';

import type { Page } from '@playwright/test';

/**
 * For the tests with motion that take up to 150 drawn frames from the first one on, the ship's, the cranes', and the pod
 * room's among them: a slow runner draws three a second (#335). Each wait inside a test keeps its own, shorter limit.
 */
export const LONG_MS = 90_000;

/**
 * The scene's first frame compiles its shaders, on the processor where there's no GPU: beside two other such pages
 * that took over 5 s (#335). The page's own 6 s limit has a test of its own.
 */
export const LOAD_MS = 15_000;

/** For `expect.poll` on something the scene does over a number of frames, in a test with `LONG_MS`. */
export const FRAMED = { timeout: 30_000 };

/**
 * `expect` with that room for every wait, for the page beside the scene too: React shows a card only between two frames,
 * and a slow runner took 2 s for each, so a card that was ready at once came after more than 5 s (#344).
 */
export const patient = expect.configure(FRAMED);

/** The 3D scene's own code. */
export const SCENE_CHUNK = /\/Scene3D\.[^/]*\.js$/;

/** Keeps the 3D chunk from answering until the returned function lets it through. */
export async function holdScene(page: Page): Promise<() => void> {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  await page.route(SCENE_CHUNK, async (route) => {
    await opened;
    // The page may be gone by then.
    await route.continue().catch(() => undefined);
  });
  return open;
}

/**
 * Waits for a step that takes a number of drawn frames, not seconds: `room` to be the pod we're inside, or, with
 * none, nothing to move or hang from a crane. It gives up after `ms`, or `frames` where those take longer: a slow CI
 * runner draws three a second (#308, #335).
 */
export async function drawnUntil(
  page: Page,
  what: string,
  limit: { ms: number; frames: number; room?: string },
): Promise<void> {
  // All in one call: each call to a busy page waits for a frame of its own.
  const done = await page.evaluate(
    ({ ms, frames, room }) =>
      new Promise<boolean>((resolve) => {
        const drawn = () => window.__scene3d?.frames?.().drawn ?? 0;
        const from = { frame: drawn(), time: performance.now() };
        const look = () => {
          const scene = window.__scene3d;
          const rests = () => !scene?.moving?.() && !scene?.state?.().lifting.length;
          if (room === undefined ? rests() : scene?.room?.() === room) resolve(true);
          else if (performance.now() - from.time > ms && drawn() - from.frame > frames) resolve(false);
          // Heartbeats fly most of the time: looked at often, or every look could land on one.
          else setTimeout(look, 50);
        };
        look();
      }),
    limit,
  );
  expect(done, what).toBe(true);
}

/** Waits until nothing moves but the sea and the gulls. A trip takes up to 30 frames, a drag's end 100. */
export const still = (page: Page) => drawnUntil(page, 'coming to rest', { ms: 10_000, frames: 150 });

/** Waits until the scene is inside `slug`: from a page that just drew that takes 13 to 22 frames on any computer. */
export const inRoom = (page: Page, slug: string) =>
  drawnUntil(page, `stepping into ${slug}`, { ms: 5000, frames: 40, room: slug });

/**
 * Opens as for a visitor who already saw the arrival in this session. For a test that installs the clock before the
 * page: the clock swaps the browser's frames for a timer, and on CI's software WebGL a whole flight drawn that way piles
 * up, so the page answers seconds late (#312).
 */
export const arrivedBefore = (page: Page) =>
  page.addInitScript((seen) => {
    try {
      sessionStorage.setItem(seen, '1');
    } catch {
      // No storage on this page, so no arrival either.
    }
  }, ARRIVAL.seen);

/**
 * Waits until the arrival is over (SPEC §9), which a test with motion gets on its first page: the harbor is there and
 * takes clicks. The flight is timed in seconds, so it takes as long on any computer.
 */
export const landed = (page: Page) =>
  expect(page.locator('html'), 'the arrival ends').not.toHaveAttribute('data-arrival', { timeout: 20_000 });

/**
 * Waits for the bay around the harbor (#339) and what stands on the islands (#343), which load after the first frame.
 * Where there's no GPU its shaders hold the page up for a second or so: a test that must catch something short in flight
 * starts after that.
 */
export const inTheBay = (page: Page) =>
  expect
    .poll(
      () =>
        page.evaluate(
          () => window.__scene3d?.bay?.() !== undefined && window.__scene3d.landmarks?.() === true,
        ),
      FRAMED,
    )
    .toBe(true);

/**
 * Waits until everything that loads after the harbor is there: the bay with its animals and its air, the landmarks, the
 * booth, and the plunger. They come one by one, and each draws a few frames. While one fades in, `__scene3d.bay()` is
 * undefined, so a test that reads the bay, or counts frames, starts after this (#383).
 */
export const allHere = (page: Page) =>
  expect
    .poll(
      () =>
        page.evaluate(() => {
          const scene = window.__scene3d;
          const bay = scene?.bay?.();
          return !!(bay?.animals && bay.air && scene?.landmarks?.() && scene.booth?.() && scene.plunger?.());
        }),
      { timeout: 60_000 },
    )
    .toBe(true);

/**
 * From here on the page's time moves at most a tenth of a second at once. Motion is timed in seconds, so where one frame
 * takes longer than a whole glide (900 ms), the camera jumps from its first frame to its last, and a test that acts
 * halfway never gets a halfway (#339).
 */
export const steadyTime = (page: Page) =>
  page.evaluate(() => {
    const real = performance.now.bind(performance);
    const frame = window.requestAnimationFrame.bind(window);
    let [time, last] = [real(), real()];
    const now = () => {
      const at = real();
      time += Math.min(100, at - last);
      last = at;
      return time;
    };
    performance.now = now;
    window.requestAnimationFrame = (draw) =>
      frame(() => {
        draw(now());
      });
  });

/** Where the middle of `key` is drawn on the page. */
export const screenOf = async (page: Page, key: string) => {
  const point = await page.evaluate((k) => window.__scene3d?.screen?.(k), key);
  if (!point) throw new Error(`${key} is not in the scene`);
  return point;
};

/**
 * The spot nearest where `key` is drawn that a click picks it at, with nothing over the scene there (a phone's
 * window): a part's middle can be behind a flag. The points `margin` around it pick it too, so a picture that
 * slides a little as a card settles still has it under the pointer.
 */
export const spotOf = async (page: Page, key: string, margin = 6) => {
  const middle = await screenOf(page, key);
  const spot = await page.evaluate(
    ({ x, y, want, margin: m }) => {
      const picks = (px: number, py: number) =>
        document.elementFromPoint(px, py)?.tagName === 'CANVAS' && window.__scene3d?.pick?.(px, py) === want;
      // Nearest first, and the first that picks is the answer: each point is a raycast, and CI's software
      // renderer took the whole grid past 30 s for the eleven keys of a test (#309).
      const offsets: [number, number][] = [];
      for (let dx = -200; dx <= 200; dx += 4) for (let dy = -200; dy <= 200; dy += 4) offsets.push([dx, dy]);
      offsets.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
      const around = [
        [0, 0],
        [-m, 0],
        [m, 0],
        [0, -m],
        [0, m],
      ];
      for (const [dx, dy] of offsets) {
        const [px, py] = [x + dx, y + dy];
        if (around.every(([ax = 0, ay = 0]) => picks(px + ax, py + ay))) return { x: px, y: py };
      }
      return undefined;
    },
    { ...middle, want: key, margin },
  );
  if (!spot) throw new Error(`nowhere picks ${key}`);
  return spot;
};
