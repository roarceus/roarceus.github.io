import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import type { ClusterNode, Pod } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { freeArea, type Box, type Insets } from '@/lib/scene/insets';
import { sceneLayout, type Arrangement } from '@/lib/scene/layout';

import { buildScene } from './build';
import { focusView, homeView, phoneHome, setLens, shiftView } from './camera';
import { TOKENS, type Palette } from './palette';
import { createPicker, focusAt, homesOf, pickable, reachable, targetBox } from './pick';

/**
 * Target sizes (#309, WCAG 2.5.5): every control plane part, certificate, and award picks from a square at least 44
 * pixels across, at the home view at 1280x800. On a phone the lighthouse island is 94 pixels wide at home, too small
 * for six such squares, so a tap on an island glides the camera to it, and there they're 44 pixels or more.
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
  role: cordoned ? 'education' : role,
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
    node('northeastern', 5),
    node('mastercontrol', 2),
    node('personal', 2, false, 'personal'),
    node('capgemini', 2),
    node('mumbai', 6, true),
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
      const layout = sceneLayout(SNAPSHOT, arrangement);
      const objects = buildScene(layout, 'low', palette);
      objects.scene.updateMatrixWorld(true);
      const home = phone
        ? phoneHome(objects.extent, box, insets, arrangement)
        : homeView(objects.extent, box, insets);
      const camera = new PerspectiveCamera();
      /** The camera at home, or on a phone glided to the island `key` is on. */
      const look = (key: string) => {
        let view = { position: home.position, target: home.target };
        if (phone) {
          const node = layout.markers.find((marker) => `${marker.kind}:${marker.id}` === key)?.node;
          const island = node === undefined ? objects.controlPlaneGround : objects.nodes.get(node);
          if (island) {
            const at = focusAt(island, `node:${node ?? 'control-plane'}`);
            view = focusView(home.position, home.target, at, 'node', arrangement);
          }
        }
        setLens(camera, box.width / box.height, view.position.distanceTo(view.target));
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

describe('control plane labels (#309)', () => {
  it.each([
    SIZES[0],
    // Phones show the parts' names once the island is selected, with its details window open, which keeps the
    // island's name just over it: there's no room under the wheel then, so it's left out, as other labels that don't
    // fit, and the window lists the island's parts.
    ['1024x700', { width: 1024, height: 700 }, { ...NONE, bottom: 182 }, 'wide', false],
    ['1920x1080', { width: 1920, height: 1080 }, { ...NONE, bottom: 182 }, 'wide', false],
    ['2560x1440', { width: 2560, height: 1440 }, { ...NONE, bottom: 182 }, 'wide', false],
  ] as typeof SIZES)(
    "keeps the controller manager's name clear of the island's and the flags' at %s",
    (_, box, insets, arrangement, phone) => {
      const layout = sceneLayout(SNAPSHOT, arrangement);
      const objects = buildScene(layout, 'low', palette);
      objects.scene.updateMatrixWorld(true);
      const home = phone
        ? phoneHome(objects.extent, box, insets, arrangement)
        : homeView(objects.extent, box, insets);
      const view = phone
        ? focusView(
            home.position,
            home.target,
            focusAt(objects.controlPlaneGround, 'node:control-plane'),
            'node',
            arrangement,
          )
        : home;
      const camera = new PerspectiveCamera();
      setLens(camera, box.width / box.height, view.position.distanceTo(view.target));
      camera.position.copy(view.position);
      camera.lookAt(view.target);
      shiftView(camera, freeArea(box, insets), box);
      camera.updateMatrixWorld();
      const boxOf = (id: keyof typeof LABEL.width) => {
        const anchor = layout.labels.find((label) => label.id === id)?.anchor;
        if (!anchor) throw new Error(id);
        const at = new Vector3(...anchor).project(camera);
        const [x, y] = [((at.x + 1) / 2) * box.width, ((1 - at.y) / 2) * box.height];
        const width = LABEL.width[id];
        return { left: x - width / 2, right: x + width / 2, top: y - LABEL.height, bottom: y };
      };
      // A selected island's name stays over the window, and nothing else goes under it.
      const free = box.height - insets.bottom;
      const ring = boxOf('component/kube-controller-manager-control-plane');
      expect(ring.bottom).toBeLessThanOrEqual(free);
      // Under the wheel, not over its foot (#309).
      const wheel = layout.controlPlane.components.find(({ name }) => name.includes('controller-manager'));
      if (!wheel) throw new Error('no wheel');
      const foot = new Vector3(...wheel.position).project(camera);
      expect(ring.top).toBeGreaterThanOrEqual(((1 - foot.y) / 2) * box.height + 4);
      const overlapping = (['node/control-plane', 'certificate/cka', 'certificate/ckad'] as const).filter(
        (id) => {
          const found = boxOf(id);
          const lift = id === 'node/control-plane' ? Math.max(0, found.bottom - free) : 0;
          const other = { ...found, top: found.top - lift, bottom: found.bottom - lift };
          return (
            ring.left < other.right &&
            other.left < ring.right &&
            ring.top < other.bottom &&
            other.top < ring.bottom
          );
        },
      );
      expect(overlapping).toEqual([]);
    },
  );
});
