import { Box3, Color, Mesh, Points, Sprite, Vector3, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';

import type { SceneLayout } from '@/lib/scene/layout';
import { BARGE, HUT, ISLAND, LIGHT, POD, REACH } from '@/lib/scene/places';

import { islandKit } from './islands';
import { TOKENS, type Palette } from './palette';

/** A different color for every part, so a test can find a part by its color. */
const palette = Object.fromEntries(
  Object.keys(TOKENS).map((key, i) => [key, `#${(0x100000 + i * 0x010305).toString(16)}`]),
) as Palette;

const R = 9.5;
const node = (more: Partial<SceneLayout['nodes'][number]> = {}): SceneLayout['nodes'][number] => ({
  name: 'acme',
  position: [20, 0, 10],
  radius: R,
  cordoned: false,
  // Beside the pier, as the layout puts it.
  kubelet: [28.55, HUT.light, 13.89],
  slots: [
    [20, 3.36, 10],
    [24.6, 3.36, 10],
  ],
  ground: 2,
  pier: { angle: 0.95, at: [0, 0, 0], length: REACH.pierTo(R) - REACH.pierFrom(R) },
  barge: undefined,
  crane: { at: [12.4, 0, 6.77], angle: 0 },
  front: 0,
  side: 1,
  trees: [
    { at: [11, 0, 14], size: 1.2 },
    { at: [27, 0, 3], size: 0.9 },
  ],
  ...more,
});
const past = () =>
  node({
    kubelet: [28.55, LIGHT, 13.89],
    cordoned: true,
    pier: undefined,
    crane: undefined,
    front: 0,
    trees: [],
  });

function build(which = node(), shadows = true) {
  const owned = new Set<{ dispose: () => void }>();
  const kit = islandKit(palette, shadows, (resource) => {
    owned.add(resource);
    return resource;
  });
  return { ...kit.island(which, 1), kit, owned };
}

function all<T extends Object3D>(root: Object3D, test: (o: Object3D) => o is T): T[] {
  const found: T[] = [];
  root.traverse((o) => {
    if (test(o)) found.push(o);
  });
  return found;
}
const meshes = (root: Object3D) => all(root, (o): o is Mesh => o instanceof Mesh);
const sprites = (root: Object3D) => all(root, (o): o is Sprite => o instanceof Sprite);
const points = (root: Object3D) => all(root, (o): o is Points => o instanceof Points);
/** Where a mesh has vertices of a color, from the island's middle. */
function spots(mesh: Mesh, color: string): Vector3[] {
  const wanted = new Color(color).getHex();
  const position = mesh.geometry.getAttribute('position');
  const colors = mesh.geometry.getAttribute('color');
  const found: Vector3[] = [];
  for (let i = 0; i < position.count; i++) {
    const at = new Color(colors.getX(i), colors.getY(i), colors.getZ(i)).getHex();
    if (at === wanted) found.push(new Vector3().fromBufferAttribute(position, i));
  }
  return found;
}

describe('islandKit', () => {
  it('draws all of an island in one mesh, but for what its crane moves, at its place', () => {
    const { group, body, crane } = build();
    expect(group.position.toArray()).toEqual([20, 0, 10]);
    const painted = meshes(group).filter((mesh) => mesh.geometry.hasAttribute('color'));
    expect(painted.filter((mesh) => mesh.parent !== crane?.group)).toEqual([body]);
    expect(crane?.group.parent).toBe(group);
    for (const part of ['sand', 'grass', 'yard', 'craneMast', 'wood', 'hut', 'leaf'] as const)
      expect(spots(body, palette[part]).length).toBeGreaterThan(0);
    expect(new Box3().setFromObject(body).max.y).toBeGreaterThan(13);
  });

  it('rings a cordoned island with ten buoys and gives it no crane, pier, or hut', () => {
    const { body, crane } = build(past());
    expect(crane).toBeUndefined();
    for (const part of ['crane', 'craneMast', 'wood', 'hut', 'leaf', 'sand', 'yard'] as const)
      expect(spots(body, palette[part])).toEqual([]);
    const buoys = spots(body, palette.buoy);
    const around = new Set(
      buoys.map(({ x, z }) => Math.round((((Math.atan2(x, z) * 180) / Math.PI + 360) % 360) / 36) % 10),
    );
    expect(around.size).toBe(10);
    for (const { x, z } of buoys) expect(Math.hypot(x, z)).toBeGreaterThan(R * 1.6);
    expect(spots(build().body, palette.buoy)).toEqual([]);
  });

  it('runs the pier out from the shore at its angle, as far as the ship moors', () => {
    const planks = spots(build().body, palette.wood);
    const along = planks.map(({ x, z }) => x * Math.sin(0.95) + z * Math.cos(0.95));
    const across = planks.map(({ x, z }) => Math.abs(x * Math.cos(0.95) - z * Math.sin(0.95)));
    expect(Math.min(...along)).toBeCloseTo(REACH.pierFrom(R), 1);
    expect(Math.max(...along)).toBeCloseTo(REACH.pierTo(R), 1);
    expect(Math.max(...across)).toBeLessThan(1.2);
  });

  it('puts the hut under its light, and on a past island a post', () => {
    const under = (which: SceneLayout['nodes'][number], color: string) => {
      const box = new Box3().setFromPoints(spots(build(which).body, color));
      return box.getCenter(new Vector3());
    };
    const hut = under(node(), palette.hutRoof);
    expect([hut.x, hut.z]).toEqual([expect.closeTo(8.55, 1), expect.closeTo(3.89, 1)]);
    const post = under(past(), palette.pastMark);
    expect(post.y).toBeGreaterThan(2);
    const light = (group: Object3D) =>
      sprites(group)[0]
        ?.position.toArray()
        .map((n) => Number(n.toFixed(2)));
    expect(light(build().group)).toEqual([8.55, HUT.light, 3.89]);
    expect(light(build(past()).group)).toEqual([8.55, LIGHT, 3.89]);
  });

  it('marks a place on the ground for every pod that stands there', () => {
    const marks = (ground: number) => spots(build(node({ ground })).body, palette.mark).length;
    expect(marks(2)).toBe(2 * marks(1));
  });

  it('draws those marks over the floor of the quay, on an island that grew too (#343)', () => {
    for (const radius of [ISLAND, ISLAND * 1.5]) {
      const { body } = build(node({ radius }));
      const top = (color: string) => Math.max(...spots(body, color).map(({ y }) => y));
      expect(top(palette.mark)).toBeGreaterThan(top(palette.yard));
    }
  });

  it('stands a tree where the layout has each, and none on a past island (#309)', () => {
    const leaves = (which: SceneLayout['nodes'][number]) => spots(build(which).body, palette.leaf);
    const one = leaves(node({ trees: [{ at: [11, 0, 14], size: 1.2 }] }));
    expect(one.length).toBeGreaterThan(0);
    for (const { x, z } of one) expect(Math.hypot(x - (11 - 20), z - (14 - 10))).toBeLessThan(1.2);
    expect(leaves(node())).toHaveLength(2 * one.length);
    expect(leaves(past())).toHaveLength(0);
  });

  it('lights the hut up on a heartbeat, then lets it fade, dimmer on a past island', () => {
    for (const which of [node(), past()]) {
      const { group, beat, ambient } = build(which);
      const [halo] = sprites(group);
      if (!halo) throw new Error('no light');
      const rest = halo.scale.x;
      beat();
      ambient(0);
      const bright = halo.scale.x;
      expect(bright).toBeGreaterThan(rest * 1.5);
      ambient(0.3);
      expect(halo.scale.x).toBeLessThan(bright);
      expect(halo.scale.x).toBeGreaterThan(rest);
      ambient(2);
      expect(halo.scale.x).toBeCloseTo(rest);
    }
    const opacity = (which: SceneLayout['nodes'][number]) => sprites(build(which).group)[0]?.material.opacity;
    expect(opacity(past())).toBeLessThan(opacity(node()) ?? 0);
  });

  it('hangs two lamps at the end of the pier', () => {
    const [lamps] = points(build().group);
    expect(lamps?.geometry.getAttribute('position').count).toBe(2);
    expect(points(build(past()).group)).toEqual([]);
  });

  it('outlines the island only while asked to', () => {
    const { outline, group } = build();
    expect(outline.visible).toBe(false);
    expect(outline.parent).toBe(group);
    outline.visible = true;
    const box = new Box3().setFromObject(outline).getSize(new Vector3());
    expect(box.z).toBeGreaterThan(R * 1.8);
    expect(box.y).toBeLessThan(1);
  });

  it('casts shadows only when asked to, and shares what islands have in common', () => {
    expect(build(node(), true).body.castShadow).toBe(true);
    expect(build(node(), false).body.castShadow).toBe(false);
    const { kit, body } = build();
    expect(kit.island(node(), 2).body.material).toBe(body.material);
    expect(kit.island(node(), 2).outline.material).toBe(kit.island(node(), 3).outline.material);
  });

  it('outlines an island along the edge of its own grass (#343)', () => {
    for (const seed of [0, 1.7, 5.1]) {
      const { outline } = build().kit.island(node(), seed);
      outline.updateMatrixWorld(true);
      const at = outline.geometry.getAttribute('position');
      const own = new Vector3();
      const radius = node().radius;
      for (let i = 0; i < at.count; i++) {
        own.fromBufferAttribute(at, i).applyMatrix4(outline.matrixWorld);
        const angle = Math.atan2(own.x, own.z);
        const edge =
          radius * 1.08 * (1 + 0.055 * Math.sin(angle * 3 + seed) + 0.035 * Math.sin(angle * 7 + seed * 2));
        expect(Math.abs(Math.hypot(own.x, own.z) - edge)).toBeLessThan(0.3);
      }
    }
  });

  it('builds a barge as big as the harbor keeps free for it, with room on deck for the waiting pods', () => {
    const { kit } = build();
    const barge = kit.barge();
    const box = new Box3().setFromObject(barge);
    const size = box.getSize(new Vector3());
    expect(box.max.y).toBeCloseTo(BARGE.deck, 1);
    expect(size.x).toBeCloseTo(BARGE.width);
    expect(size.z).toBeCloseTo(BARGE.depth);
    // Two rows of four, as `deckSlots` puts them.
    const deck = new Box3().setFromPoints(spots(barge, palette.bargeDeck)).getSize(new Vector3());
    expect(deck.x).toBeGreaterThan(3 * BARGE.across + POD.size * 1.6);
    expect(deck.z).toBeGreaterThan(BARGE.deep + POD.size);
    expect(kit.barge().geometry).toBe(barge.geometry);
  });
});
