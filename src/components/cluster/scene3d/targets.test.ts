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
        let found = false;
        for (let x = 0; origin.x + x <= right + 24 && !found; x += 2) {
          for (let y = 0; origin.y + y <= bottom + 24 && !found; y += 2) found = picks(key, x, y);
        }
        if (!found) missing.push(key);
      }
      expect(missing).toEqual([]);
    },
    // Thousands of raycasts on a real scene: about 3 s alone, 6 s and more under coverage with every file at once.
    30_000,
  );
});
