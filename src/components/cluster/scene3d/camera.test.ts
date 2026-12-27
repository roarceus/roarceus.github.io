import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { BOOTH_SCALE, boothPlace } from '@/lib/scene/booth-place';
import { groupLines } from '@/lib/scene/groups';
import { freeArea, type Box, type Insets } from '@/lib/scene/insets';
import { sceneLayout, type Arrangement, type Vec3 } from '@/lib/scene/layout';
import { SUNSET } from '@/lib/scene/places';
import { SNAPSHOT } from '@/lib/scene/test-harbor';

import {
  actView,
  boothSideView,
  cameraLimits,
  farthest,
  focusView,
  homeView,
  islandAngle,
  overviewSlide,
  roomViews,
  setLens,
  shiftView,
} from './camera';
import { SKY } from './sea';

const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
const LAYOUT = sceneLayout(SNAPSHOT);
const LIGHTHOUSE = LAYOUT.controlPlane.position;
const NEWEST = LAYOUT.nodes[0]?.position ?? [0, 0, 0];
/** The lighthouse island at the waterline, and the top of its lamp room. */
const ISLAND: Vec3[] = [
  ...Array.from({ length: 24 }, (_, i): Vec3 => {
    const angle = (i / 12) * Math.PI;
    return [LIGHTHOUSE[0] + 13.8 * Math.sin(angle), 0, LIGHTHOUSE[2] + 13.8 * Math.cos(angle)];
  }),
  [LIGHTHOUSE[0], 21, LIGHTHOUSE[2]],
];

/** The camera at home, with the picture slid to the free area. */
function atHome(box: Box, insets: Insets, arrangement: Arrangement) {
  const view = homeView(LIGHTHOUSE, NEWEST, box, insets, arrangement);
  const camera = new PerspectiveCamera();
  setLens(camera, box.width / box.height, arrangement);
  camera.position.copy(view.position);
  camera.lookAt(view.target);
  shiftView(camera, freeArea(box, insets), box);
  camera.updateMatrixWorld();
  const at = (point: Vec3) => {
    const { x, y, z } = new Vector3(...point).project(camera);
    return { x: ((x + 1) / 2) * box.width, y: ((1 - y) / 2) * box.height, front: z < 1 };
  };
  return { ...view, distance: view.position.distanceTo(view.target), at };
}

const DOCK = 182;
const DETAILS = 396;
/** Every window from a small phone to a big desk, on its side too, with the cards folded and open. */
const PAGES: [string, Box, Insets, Arrangement][] = [
  ['320x568', { width: 320, height: 568 }, NONE, 'upright'],
  ['320x568, window open', { width: 320, height: 568 }, { ...NONE, bottom: 290 }, 'upright'],
  ['375x812', { width: 375, height: 812 }, NONE, 'upright'],
  ['375x812, window open', { width: 375, height: 812 }, { ...NONE, bottom: 400 }, 'upright'],
  ['768x1024', { width: 768, height: 1024 }, NONE, 'upright'],
  ['568x320', { width: 568, height: 320 }, NONE, 'wide'],
  ['812x375', { width: 812, height: 375 }, NONE, 'wide'],
  ['812x375, window open', { width: 812, height: 375 }, { ...NONE, right: 414 }, 'wide'],
  ['1024x700', { width: 1024, height: 700 }, { ...NONE, bottom: DOCK }, 'wide'],
  ['1024x700, all open', { width: 1024, height: 700 }, { ...NONE, right: DETAILS, bottom: 314 }, 'wide'],
  ['1280x800', { width: 1280, height: 800 }, { ...NONE, bottom: DOCK }, 'wide'],
  ['1280x800, details open', { width: 1280, height: 800 }, { ...NONE, right: DETAILS, bottom: DOCK }, 'wide'],
  ['1920x1080', { width: 1920, height: 1080 }, { ...NONE, bottom: DOCK }, 'wide'],
  ['2560x1440, details open', { width: 2560, height: 1440 }, { ...NONE, right: 444, bottom: 130 }, 'wide'],
];

describe('homeView (#343)', () => {
  it.each(PAGES)(
    'shows the whole lighthouse island in what the cards leave free at %s',
    (_, box, insets, arrangement) => {
      const { at } = atHome(box, insets, arrangement);
      const free = freeArea(box, insets);
      for (const point of ISLAND) {
        const { x, y, front } = at(point);
        expect(front).toBe(true);
        expect(Math.abs(x - free.cx)).toBeLessThanOrEqual(free.width / 2);
        expect(Math.abs(y - free.cy)).toBeLessThanOrEqual(free.height / 2);
      }
    },
  );

  it.each(PAGES.filter(([, , , arrangement]) => arrangement === 'wide'))(
    'has the sunset behind it at %s',
    (name, box, insets, arrangement) => {
      const { at } = atHome(box, insets, arrangement);
      const free = freeArea(box, insets);
      const sunset = at([500 * Math.sin(SUNSET), 20, -500 * Math.cos(SUNSET)]);
      expect(Math.abs(sunset.x - free.cx)).toBeLessThan(free.width / 2);
      // With every card open on a small desk, what's left is too low for the horizon.
      if (!name.includes('all open')) expect(sunset.y).toBeGreaterThan(0);
    },
  );

  it.each(PAGES.filter(([name]) => !name.includes('open')))(
    'looks from the same low place in every window with room at %s',
    (_, box, insets, arrangement) => {
      const { position, target, distance } = atHome(box, insets, arrangement);
      expect(target.toArray()).toEqual([0, arrangement === 'upright' ? 12 : 10, -6]);
      expect(position.y).toBeCloseTo(arrangement === 'upright' ? 36 : 25);
      expect(position.distanceTo(target)).toBeCloseTo(distance);
      expect(distance).toBeLessThan(71);
    },
  );

  it('shows the newest island beside the tower on an upright phone, which is too narrow for the sunset too', () => {
    for (const [, box, insets, arrangement] of PAGES.slice(0, 5)) {
      const { at } = atHome(box, insets, arrangement);
      const [newest, tower] = [at(NEWEST), at([LIGHTHOUSE[0], 10, LIGHTHOUSE[2]])];
      expect(newest.x).toBeGreaterThan(tower.x + box.width * 0.1);
      expect(newest.x).toBeLessThan(box.width);
    }
  });
});

describe('shiftView', () => {
  it('puts what the camera looks at in the middle of the free area, and back', () => {
    const box = { width: 400, height: 600 };
    const camera = new PerspectiveCamera();
    setLens(camera, 400 / 600);
    camera.position.set(0, 10, 10);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    shiftView(camera, { cx: 200, cy: 150 }, box);
    expect(new Vector3().project(camera).y).toBeCloseTo(0.5);
    expect(new Vector3().project(camera).x).toBeCloseTo(0);
    shiftView(camera, { cx: 100, cy: 300 }, box);
    expect(new Vector3().project(camera).x).toBeCloseTo(-0.5);
    shiftView(camera, { cx: 200, cy: 300 }, box);
    expect(new Vector3().project(camera).x).toBeCloseTo(0);
  });
});

describe('cameraLimits', () => {
  it('goes out until the whole harbor fits from above, and stops before the shore from low down (#343)', () => {
    expect(cameraLimits()).toEqual({ minDistance: 10, maxDistance: 190, maxPolarAngle: 1.42 });
    // Straight down, halfway, and level with the water.
    expect(farthest(0)).toBe(520);
    expect(farthest(0.35)).toBe(520);
    expect(farthest(Math.PI / 2)).toBeCloseTo(190);
    // How far to the side it can be is the same from anywhere, but for the cap.
    for (const polar of [0.8, 1, 1.42]) expect(farthest(polar) * Math.sin(polar)).toBeCloseTo(190);
  });

  it('comes closer inside a pod, whose room is smaller, and stays over its floor', () => {
    // Half as far again as the room's own view, so it never looks like a box in the dark.
    expect(cameraLimits(20)).toEqual({ minDistance: 6, maxDistance: 30, maxPolarAngle: 1.3 });
  });

  it("leaves the room's own view alone, so the glide doesn't end in a jump (#311)", () => {
    const { to } = roomViews(new Vector3(), new Vector3(0, 0, -1), new Vector3(), 1.6);
    const polar = to.position
      .clone()
      .sub(to.target)
      .angleTo(new Vector3(0, 1, 0));
    expect(polar).toBeLessThan(cameraLimits(100).maxPolarAngle);
  });
});

describe('focusView', () => {
  const position = new Vector3(-2, 27, 33);
  const target = new Vector3(-2, 0, -2);

  it.each([
    ['node', 62],
    ['pod', 39],
    ['component', 39],
    ['certificate', 32],
  ] as const)('looks at a %s from %s away, keeping the angle', (kind, distance) => {
    const object = new Vector3(6, 1, -4);
    const view = focusView(position, target, object, kind);
    expect(view.target.toArray()).toEqual([6, 1, -4]);
    const offset = view.position.clone().sub(view.target);
    expect(offset.length()).toBeCloseTo(distance);
    const direction = position.clone().sub(target).normalize();
    expect(offset.normalize().distanceTo(direction)).toBeCloseTo(0);
  });

  it('steps back by what the cards cover, so an object fills as much of the free area as ever', () => {
    const view = focusView(position, target, new Vector3(), 'pod', 'wide', 0.5);
    expect(view.position.length()).toBeCloseTo(78);
  });

  it('steps further back on an upright phone, so the whole node shows around a pod', () => {
    const view = focusView(position, target, new Vector3(), 'pod', 'upright');
    expect(view.position.length()).toBeCloseTo(62);
  });

  it('stays well above an object seen from low down', () => {
    const view = focusView(new Vector3(0, 2, 30), new Vector3(), new Vector3(4, 0, 0), 'node');
    expect(view.position.y).toBeCloseTo(62 * 0.35);
  });
});

describe('boothSideView (#354)', () => {
  const place = boothPlace(LAYOUT);
  const personal = LAYOUT.nodes.find(({ name }) => name === 'personal');
  if (!place || !personal?.pier) throw new Error('no booth');
  const { pier, position } = personal;
  const view = boothSideView(new Vector3(...position), pier.angle);
  /** A spot of the stall, as `booth-parts.ts` has it: x along the counter, z toward the ship. */
  const stall = (x: number, y: number, z: number): Vec3 =>
    new Vector3(x, y, z)
      .multiplyScalar(BOOTH_SCALE)
      .applyAxisAngle(new Vector3(0, 1, 0), place.angle)
      .add(new Vector3(...place.at))
      .toArray();
  const pods = LAYOUT.pods.filter(({ node }) => node === 'personal').map((pod) => pod.position);

  // The header above and the phone's window below, as measured in the browser.
  it.each([
    [390, 844, 103, 414],
    [375, 812, 103, 414],
    [320, 568, 107, 358],
  ])(
    'has the sign, the counter, and the pods between the header and the window at %sx%s',
    (width, height, top, bottom) => {
      const box = { width, height };
      const camera = new PerspectiveCamera();
      setLens(camera, width / height, 'upright');
      camera.position.copy(view.position);
      camera.lookAt(view.target);
      shiftView(camera, freeArea(box, { ...NONE, top, bottom }), box);
      camera.updateMatrixWorld();
      const spots: Vec3[] = [
        stall(-1.36, 3.98, 2.26),
        stall(1.36, 3.98, 2.26),
        stall(-2.6, 1.15, 1.7),
        stall(2.6, 1.15, 1.7),
        ...pods,
      ];
      expect(pods).toHaveLength(2);
      for (const spot of spots) {
        const { x, y } = new Vector3(...spot).project(camera);
        expect(Math.abs(x)).toBeLessThan(0.95);
        const down = ((1 - y) / 2) * height;
        expect(down).toBeGreaterThan(top);
        expect(down).toBeLessThan(height - bottom);
      }
    },
  );

  it('looks from the ship side of the pier, from further out than at another island', () => {
    const away = view.position.clone().sub(view.target);
    expect(away.length()).toBeCloseTo(70);
    expect(Math.atan2(away.x, away.z)).toBeCloseTo(pier.angle, 0);
    expect(view.position.y).toBeGreaterThan(25);
  });
});

describe('actView (#362)', () => {
  const angle = { position: new Vector3(0, 26, 0), target: new Vector3(0, 4, 60) };
  const pod = new Vector3(8, 3, 66);
  const away = (share: number) => {
    const view = actView(angle, pod, [0, 0, 60], share);
    return view.position.distanceTo(view.target);
  };

  it('looks between the pod and the middle of its island, a little nearer the middle', () => {
    const { target } = actView(angle, pod, [0, 0, 60], 1);
    expect(target.x).toBeCloseTo(3.2);
    expect(target.y).toBeCloseTo(3);
    expect(target.z).toBeCloseTo(62.4);
  });

  it('looks nearer the pod where the cards leave little room, so they never cover it', () => {
    expect(actView(angle, pod, [0, 0, 60], 0.1).target.x).toBeCloseTo(6.8);
  });

  it('is further out than a click on a pod, and further the less room the cards leave, up to a limit', () => {
    expect(away(1)).toBeCloseTo(56);
    expect(away(0.4)).toBeCloseTo(65);
    expect(away(0.1)).toBeCloseTo(70);
  });
});

describe('roomViews', () => {
  it("steps in to the pod at 7.2, keeping the angle (the concept's dive)", () => {
    const { approach } = roomViews(
      new Vector3(-2, 27, 33),
      new Vector3(-2, 0, -2),
      new Vector3(6, 1, -4),
      1.6,
    );
    expect(approach.target.toArray()).toEqual([6, 1, -4]);
    expect(approach.position.distanceTo(approach.target)).toBeCloseTo(7.2);
  });

  it("then backs out from (0, 3, 7) to the concept's view, looking just over the app box", () => {
    const { from, to } = roomViews(new Vector3(), new Vector3(0, 0, -1), new Vector3(), 1.6);
    expect(from.position.toArray()).toEqual([0, 3, 7]);
    expect(to.position.distanceTo(new Vector3(0, 6.6, 11.56))).toBeCloseTo(0);
    expect(from.target.toArray()).toEqual([0, 2.7, -1]);
    expect(to.target.toArray()).toEqual([0, 2.7, -1]);
  });

  it('backs out until the room fits what the cards leave free', () => {
    const { to } = roomViews(new Vector3(), new Vector3(0, 0, -1), new Vector3(), 1.6, { x: 0.5, y: 0.5 });
    expect(to.position.distanceTo(to.target)).toBeCloseTo(2 * Math.hypot(3.9, 12.56));
  });

  it.each([0.5, 0.75])(
    'backs out further in a narrow box (%s), until the board, the safe, and the barrel fit across',
    (aspect) => {
      const { to } = roomViews(new Vector3(), new Vector3(0, 0, -1), new Vector3(), aspect);
      const camera = new PerspectiveCamera();
      setLens(camera, aspect);
      camera.position.copy(to.position);
      camera.lookAt(to.target);
      camera.updateMatrixWorld();
      // The board's left edge, the safe's right one, and the barrel's.
      const corners = [new Vector3(-5.6, 3.3, -2), new Vector3(5.5, 2.25, -3), new Vector3(5.4, 0, 2.4)].map(
        (corner) => corner.project(camera),
      );
      expect(Math.max(...corners.map((corner) => Math.abs(corner.x)))).toBeLessThanOrEqual(0.95);
      // Along the same line as the concept's view.
      const direction = to.position.clone().sub(to.target).normalize();
      expect(direction.distanceTo(new Vector3(0, 3.9, 12.56).normalize())).toBeCloseTo(0);
    },
  );
});

describe('islandAngle (#343)', () => {
  it('looks at the lighthouse island as at home on a desk', () => {
    const box = { width: 1280, height: 800 };
    const insets = { ...NONE, bottom: DOCK };
    const home = homeView(LIGHTHOUSE, NEWEST, box, insets, 'wide');
    const view = islandAngle(LIGHTHOUSE);
    expect(view.position.distanceTo(home.position)).toBeLessThan(1e-6);
    expect(view.target.distanceTo(home.target)).toBeLessThan(1e-6);
  });

  it("looks at an island's front from the lighthouse's side, over the water", () => {
    for (const { position, front } of LAYOUT.nodes) {
      const view = islandAngle(LIGHTHOUSE, position);
      const [x, z] = [view.position.x - position[0], view.position.z - position[2]];
      const ahead = Math.atan2(x, z);
      expect(Math.cos(ahead - front)).toBeGreaterThan(0.94);
      expect(view.position.y).toBeGreaterThan(15);
    }
  });
});

describe('setLens', () => {
  it('sees the far side of the sky from as far out as the camera goes (#307)', () => {
    const camera = new PerspectiveCamera();
    setLens(camera, 1.6);
    expect(camera.far).toBeGreaterThan(SKY + farthest(0) + 20);
  });

  it('is wider on an upright phone', () => {
    const camera = new PerspectiveCamera();
    setLens(camera, 0.5, 'upright');
    expect(camera.fov).toBe(54);
    setLens(camera, 1.6);
    expect(camera.fov).toBe(42);
  });
});

describe('overviewSlide (#343)', () => {
  const HEADER = 112;
  const look = (box: Box, insets: Insets, arrangement: Arrangement, polar: number) => {
    const { target } = homeView(LIGHTHOUSE, NEWEST, box, insets, arrangement);
    const camera = new PerspectiveCamera();
    setLens(camera, box.width / box.height, arrangement);
    const distance = farthest(polar);
    const angle = SUNSET + 0.07;
    const across = distance * Math.sin(polar);
    camera.position
      .set(-Math.sin(angle) * across, distance * Math.cos(polar), Math.cos(angle) * across)
      .add(target);
    camera.lookAt(target);
    const { x, y } = overviewSlide(camera, distance, LAYOUT.nodes, box);
    const free = freeArea(box, insets);
    shiftView(camera, { cx: free.cx + x, cy: free.cy + y }, box);
    camera.updateMatrixWorld();
    return camera;
  };

  it.each([
    ['1280x800', { width: 1280, height: 800 }, { ...NONE, top: HEADER, bottom: 132 }, 'wide'],
    ['1920x1080', { width: 1920, height: 1080 }, { ...NONE, top: HEADER, bottom: 132 }, 'wide'],
    // The header is over the scene's box there, not in it.
    ['375x812', { width: 375, height: 600 }, NONE, 'upright'],
  ] as [string, Box, Insets, Arrangement][])(
    'shows every island and the lines around the kinds between the header and the cards from far above, at %s',
    (_, box, insets, arrangement) => {
      for (const polar of [0.02, 0.2, 0.4]) {
        const camera = look(box, insets, arrangement, polar);
        // The dashed lines around the kinds go around all of them.
        for (const [px, pz] of groupLines(LAYOUT, SNAPSHOT.nodes).flatMap(({ edge }) => edge)) {
          const seen = new Vector3(px, 0, pz).project(camera);
          const [x, y] = [((seen.x + 1) / 2) * box.width, ((1 - seen.y) / 2) * box.height];
          expect(x).toBeGreaterThan(0);
          expect(x).toBeLessThan(box.width);
          expect(y).toBeGreaterThan(insets.top);
          expect(y).toBeLessThan(box.height - insets.bottom);
        }
      }
    },
  );

  it('leaves the picture alone near the harbor, where the lighthouse is the middle', () => {
    const camera = new PerspectiveCamera();
    expect(overviewSlide(camera, 170, LAYOUT.nodes, { width: 1280, height: 800 })).toEqual({ x: 0, y: 0 });
  });

  it('slides smoothly all the way around, over the far islands too, from every height and distance', () => {
    const box = { width: 1670, height: 700 };
    const { target } = homeView(LIGHTHOUSE, NEWEST, box, NONE, 'wide');
    const camera = new PerspectiveCamera();
    setLens(camera, box.width / box.height, 'wide');
    const slideAt = (degrees: number, polar: number, distance: number) => {
      const angle = (degrees * Math.PI) / 180;
      camera.position.setFromSphericalCoords(distance, polar, angle).add(target);
      camera.lookAt(target);
      return overviewSlide(camera, distance, LAYOUT.nodes, box);
    };
    for (const polar of [0.05, 0.3, 0.6, 0.8, 1, 1.2, 1.42])
      for (const share of [0.9, 1]) {
        const distance = farthest(polar) * share;
        let last = slideAt(0, polar, distance);
        for (let degrees = 1; degrees <= 360; degrees++) {
          const next = slideAt(degrees, polar, distance);
          // A degree turns the picture by some 25 pixels itself.
          expect(Math.hypot(next.x - last.x, next.y - last.y)).toBeLessThan(6);
          expect(Math.abs(next.y)).toBeLessThan(box.height / 4);
          last = next;
        }
      }
  });
});
