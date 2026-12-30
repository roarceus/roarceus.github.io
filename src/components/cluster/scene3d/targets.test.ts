import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import type { ClusterNode, Pod } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { declutter } from '@/lib/scene/declutter';
import { freeArea, type Box, type Insets } from '@/lib/scene/insets';
import { labelItems, labelSpots } from '@/lib/scene/labels';
import { sceneLayout, type Arrangement, type Vec3 } from '@/lib/scene/layout';
import { finish } from '@/lib/scene/test-harbor';

import { buildScene } from './build';
import { focusView, homeView, islandAngle, setLens, shiftView } from './camera';
import { TOKENS, type Palette } from './palette';
import { createPicker, focusAt, homesOf, pickable, reachable, targetBox } from './pick';

/**
 * Target sizes (#309, WCAG 2.5.5): every control plane part and certificate picks from a square at least 44 pixels
 * across, at home at 1280x800, and on a phone once the island is selected. An award does at its own island, which
 * stands far off at home (#343): a click there glides the camera to it.
 */

const palette = Object.fromEntries(Object.keys(TOKENS).map((key) => [key, '#808080'])) as Palette;

const pods = (prefix: string, count: number): Pod[] =>
  Array.from({ length: count }, (_, i) => ({
    slug: `${prefix}-${String(i)}`,
    name: prefix,
    phase: 'Completed',
  }));
const node = (
  name: string,
  count: number,
  cordoned = false,
  role: ClusterNode['role'] = 'work',
): ClusterNode => ({
  name,
  label: name,
  role,
  cordoned,
  pods: pods(name, count),
});
const award = (id: string, at: string) => ({
  id,
  title: id,
  org: undefined,
  node: at,
  date: '2020-01',
  summary: '',
  link: undefined,
});

/** Shaped like today's content. */
const SNAPSHOT = {
  nodes: [
    node('northeastern', 5, false, 'education'),
    node('mastercontrol', 2),
    node('personal', 2, false, 'personal'),
    node('capgemini', 2),
    node('mumbai', 6, true, 'education'),
    node('sparks-foundation', 1, true),
  ],
  unscheduled: [],
  certifications: [
    { id: 'cka', name: 'Kubernetes Administrator (CKA)', issuer: 'x', status: 'issued', date: '2026-12' },
    { id: 'ckad', name: 'Kubernetes Application Developer (CKAD)', issuer: 'x', status: 'in-progress' },
  ],
  achievements: [
    award('labs-intern-award', 'mastercontrol'),
    award('star-award', 'capgemini'),
    award('best-final-year-project', 'mumbai'),
    award('sciencefest-first-place', 'mumbai'),
  ],
} as unknown as ClusterSnapshot;

const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
/** The scene fills the window; on the desk the folded bottom card covers its foot. */
const SIZES: [string, Box, Insets, Arrangement, boolean][] = [
  ['1280x800', { width: 1280, height: 800 }, { ...NONE, bottom: 182 }, 'wide', false],
  ['375x812', { width: 375, height: 812 }, NONE, 'upright', true],
  ['320x568', { width: 320, height: 568 }, NONE, 'upright', true],
];
const SIDE = 44;

describe('pick targets (#309)', () => {
  it.each(SIZES)(
    'gives every part, certificate, and award a square of its own at %s',
    (_, box, insets, arrangement, phone) => {
      const side = SIDE;
      const layout = sceneLayout(SNAPSHOT);
      const objects = finish(buildScene(layout, 'low', palette));
      objects.scene.updateMatrixWorld(true);
      const lighthouse = layout.controlPlane.position;
      const home = homeView(lighthouse, layout.nodes[0]?.position ?? lighthouse, box, insets, arrangement);
      const camera = new PerspectiveCamera();
      /** The camera at home, or glided to the island `key` is on: an award's, or on a phone any. */
      const look = (key: string) => {
        let view = home;
        const node = layout.markers.find((marker) => `${marker.kind}:${marker.id}` === key)?.node;
        const island = node === undefined ? objects.controlPlaneGround : objects.nodes.get(node);
        if (island && (phone || node !== undefined)) {
          const at = focusAt(island, `node:${node ?? 'control-plane'}`);
          const position = layout.nodes.find(({ name }) => name === node)?.position;
          const from = islandAngle(lighthouse, position);
          view = focusView(
            from.position,
            from.target,
            at,
            node === undefined ? 'control-plane' : 'node',
            arrangement,
            freeArea(box, insets).height / box.height,
          );
        }
        setLens(camera, box.width / box.height, arrangement);
        camera.position.copy(view.position);
        camera.lookAt(view.target);
        shiftView(camera, freeArea(box, insets), box);
        camera.updateMatrixWorld();
      };

      const keys = pickable(objects);
      const small = reachable(objects);
      const homes = homesOf(objects);
      const at = createPicker(
        camera,
        () => keys,
        () => small,
        () => homes,
      );
      const page = { left: 0, top: 0, ...box };
      /**
       * What each point picks for the current view, by its whole-pixel offset `x`, `y` from `origin`: neighboring
       * squares share most of their points.
       */
      let origin = { x: 0, y: 0 };
      let seen = new Map<number, string | undefined>();
      const pick = (x: number, y: number) => {
        const index = y * 100_000 + x;
        if (!seen.has(index)) seen.set(index, at(origin.x + x, origin.y + y, page));
        return seen.get(index);
      };
      const picks = (key: string, x: number, y: number) => {
        for (let dx = 0; dx <= side; dx += 4) {
          for (let dy = 0; dy <= side; dy += 4) if (pick(x + dx, y + dy) !== key) return false;
        }
        return true;
      };
      const missing: string[] = [];
      for (const [mesh, key] of small) {
        look(key);
        // Anywhere over where it's drawn, and the reach around it.
        const drawn = targetBox(mesh);
        let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
        for (let i = 0; i < 8; i++) {
          const corner = new Vector3(
            i & 1 ? drawn.max.x : drawn.min.x,
            i & 2 ? drawn.max.y : drawn.min.y,
            i & 4 ? drawn.max.z : drawn.min.z,
          ).project(camera);
          const [px, py] = [((corner.x + 1) / 2) * box.width, ((1 - corner.y) / 2) * box.height];
          [left, right, top, bottom] = [
            Math.min(left, px),
            Math.max(right, px),
            Math.min(top, py),
            Math.max(bottom, py),
          ];
        }
        origin = { x: left - 24 - side, y: top - 24 - side };
        seen = new Map();
        // Every square, nearest to the middle of what's drawn first: one that fits is usually there, so the search
        // stops after a few hundred picks rather than sweeping the reach from its corner (33 s under coverage).
        const [mx, my] = [(left + right) / 2 - origin.x - side / 2, (top + bottom) / 2 - origin.y - side / 2];
        const squares: [number, number][] = [];
        for (let x = 0; origin.x + x <= right + 24; x += 2) {
          for (let y = 0; origin.y + y <= bottom + 24; y += 2) squares.push([x, y]);
        }
        squares.sort(([ax, ay], [bx, by]) => Math.hypot(ax - mx, ay - my) - Math.hypot(bx - mx, by - my));
        if (!squares.some(([x, y]) => picks(key, x, y))) missing.push(key);
      }
      expect(missing).toEqual([]);
    },
    // Raycasts on a real scene: about a second alone, and several times that under coverage with every file at once.
    30_000,
  );
});

/**
 * The control plane's labels at home (and zoomed in on phones) as the page draws them: each one's bottom middle on
 * its anchor, with the sizes measured in the browser at 1280x800. The controller manager's name was hidden at home
 * on the desk, under the island's own (#309).
 */
const LABEL = {
  height: 22,
  width: {
    'node/control-plane': 112,
    'component/kube-controller-manager-control-plane': 137,
    'certificate/cka': 78,
    'certificate/ckad': 114,
  },
} as const;

describe('control plane labels (#309, #343)', () => {
  const WINDOWS = [
    SIZES[0],
    ['1024x700', { width: 1024, height: 700 }, { ...NONE, bottom: 182 }, 'wide', false],
    ['1920x1080', { width: 1920, height: 1080 }, { ...NONE, bottom: 182 }, 'wide', false],
    ['2560x1440', { width: 2560, height: 1440 }, { ...NONE, bottom: 182 }, 'wide', false],
  ] as typeof SIZES;
  /** The page's labels at home, or with the control plane selected. */
  function page(box: Box, insets: Insets, arrangement: Arrangement, selected: boolean) {
    const layout = sceneLayout(SNAPSHOT);
    const objects = finish(buildScene(layout, 'low', palette));
    objects.scene.updateMatrixWorld(true);
    const lighthouse = layout.controlPlane.position;
    const home = homeView(lighthouse, layout.nodes[0]?.position ?? lighthouse, box, insets, arrangement);
    const free = freeArea(box, insets);
    const at = focusAt(objects.controlPlaneGround, 'node:control-plane');
    const { position, target } = islandAngle(lighthouse);
    const view = selected
      ? focusView(position, target, at, 'control-plane', arrangement, free.height / box.height)
      : home;
    const camera = new PerspectiveCamera();
    setLens(camera, box.width / box.height, arrangement);
    camera.position.copy(view.position);
    camera.lookAt(view.target);
    shiftView(camera, free, box);
    camera.updateMatrixWorld();
    const place = (point: Vec3) => {
      const seen = new Vector3(...point).project(camera);
      return { x: ((seen.x + 1) / 2) * box.width, y: ((1 - seen.y) / 2) * box.height };
    };
    const boxOf = (id: string, width: number) => {
      const anchor = layout.labels.find((label) => label.id === id)?.anchor;
      if (!anchor) throw new Error(id);
      const { x, y } = place(anchor);
      return { left: x - width / 2, right: x + width / 2, top: y - LABEL.height, bottom: y };
    };
    return { layout, place, boxOf };
  }
  type Drawn = ReturnType<ReturnType<typeof page>['boxOf']>;
  const cover = (a: Drawn, b: Drawn) =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

  it.each(WINDOWS)(
    "keeps the controller manager's name clear of the island's and the flags' once it's selected, at %s",
    (_, box, insets, arrangement) => {
      const { layout, place, boxOf } = page(box, insets, arrangement, true);
      const free = box.height - insets.bottom;
      const id = 'component/kube-controller-manager-control-plane';
      const ring = boxOf(id, LABEL.width[id]);
      expect(ring.bottom).toBeLessThanOrEqual(free);
      // Under the wheel, not over its foot (#309).
      const wheel = layout.controlPlane.components.find(({ name }) => name.includes('controller-manager'));
      if (!wheel) throw new Error('no wheel');
      expect(ring.top).toBeGreaterThanOrEqual(place(wheel.position).y + 4);
      const overlapping = (['node/control-plane', 'certificate/cka', 'certificate/ckad'] as const).filter(
        (other) => {
          const found = boxOf(other, LABEL.width[other]);
          // A selected island's name stays over the window, and nothing else goes under it.
          const lift = other === 'node/control-plane' ? Math.max(0, found.bottom - free) : 0;
          return cover(ring, { ...found, top: found.top - lift, bottom: found.bottom - lift });
        },
      );
      expect(overlapping).toEqual([]);
    },
  );

  it.each([
    ...WINDOWS,
    ['375x812', { width: 375, height: 812 }, NONE, 'upright', true],
    ['320x568', { width: 320, height: 568 }, NONE, 'upright', true],
    // The folded card as the page draws it now, with room under it for the page's own edge.
    ['1280x800, folded card', { width: 1280, height: 800 }, { ...NONE, bottom: 132 }, 'wide', false],
    ['1024x700, folded card', { width: 1024, height: 700 }, { ...NONE, bottom: 132 }, 'wide', false],
    ['1920x1080, folded card', { width: 1920, height: 1080 }, { ...NONE, bottom: 132 }, 'wide', false],
    // And with the header over the top, which moves the picture down.
    ...([900, 1024, 1100, 1280, 1440, 1920, 2560] as const).map((width) => [
      `${String(width)} wide, under the header`,
      { width, height: Math.max(700, Math.round((width * 10) / 16)) },
      { ...NONE, top: width < 960 ? 149 : width < 1280 ? 129 : 115, bottom: 132 },
      'wide',
      false,
    ]),
    ['812x375', { width: 812, height: 375 }, NONE, 'wide', true],
  ] as typeof SIZES)(
    "shows the control plane's and both certificates' names at home, whatever else is named, at %s",
    (_, box, insets, arrangement, phone) => {
      const { layout, place } = page(box, insets, arrangement, false);
      const spots = labelSpots(layout);
      const candidates = labelItems(layout, { phone })
        .filter(({ rank }) => rank !== undefined)
        .map(({ key, text, rank = 0 }) => ({
          id: key,
          rank,
          // The page's font: about 7.3 pixels a letter, and the padding.
          width: text.length * 7.3 + 18,
          height: LABEL.height,
          spots: (spots.get(key) ?? []).map((spot) => ({ ...place(spot), front: true })),
        }));
      const shown = declutter(candidates, box, [
        { left: 0, top: box.height - insets.bottom, width: box.width, height: insets.bottom },
        // The legend over the desk's card, and the buttons across from it.
        ...(phone
          ? []
          : [
              // In two lines on a narrow page.
              box.width < 960
                ? { left: 24, top: box.height - insets.bottom - 62, width: 462, height: 50 }
                : { left: 24, top: box.height - insets.bottom - 42, width: 500, height: 28 },
              { left: box.width - 380, top: box.height - insets.bottom - 48, width: 356, height: 36 },
            ]),
      ]);
      expect([...shown.keys()]).toEqual(
        expect.arrayContaining(['node:control-plane', 'certificate:cka', 'certificate:ckad']),
      );
    },
  );
});
