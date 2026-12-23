import { POD } from './flat-plan';
import { DECK, type Arrangement } from './places';

import type { SceneLayout, Vec3 } from './layout';

/**
 * The layout on the 2D map (stage-8 #306): the islands stand where the scene's camera sees them, closer
 * together front to back, but each is drawn from straight above, so its pods stay far enough apart to
 * click. That leaves no water behind an island for its barge, so the map has its own spots for them.
 * Runs at build time only.
 */

interface Point {
  x: number;
  y: number;
}
/** A barge: its box, from the top left corner, and where its pods stand. */
interface FlatBarge extends Point {
  width: number;
  height: number;
  slots: Point[];
}
type Home = Pick<SceneLayout['nodes'][number], 'position'> & { cordoned?: boolean };

/** How much the map squashes depth; less on a phone, which has the height to spare. */
const TILT: Record<Arrangement, number> = { wide: 0.45, upright: 0.7 };
/**
 * The past islands stand in the corners of a wide screen, past the back row, so there their depth counts
 * less: the map fits the height better and draws bigger.
 */
const PAST: Record<Arrangement, number> = { wide: 0.6, upright: 1 };
/** Clear space between two islands. With more nodes than places, the map tilts less until they have it. */
const CLEAR = 1.5;
/** How far up height lifts things: a second-level pod covers about half of the one under it. */
const LIFT = 0.56;
/** A ground pod's middle, which isn't lifted. */
const REST = DECK + POD.size / 2;
/** How far in from a platform's corners a live kubelet stands. */
const INSIDE = 1.8;
/** Pods on a barge: the space each one gets, and the deck around them all. */
const CELL = { width: 3.7, height: 2.8, edge: 0.3 };

const r2 = (n: number) => Math.round(n * 100) / 100 + 0;

export function flatMap(layout: SceneLayout, arrangement: Arrangement) {
  const { controlPlane, nodes } = layout;
  let tilt = TILT[arrangement];
  let past = PAST[arrangement];
  /** The middle of an island (or of the lighthouse's). */
  const middle = ({ position: [x, , z], cordoned = false }: Home): Point => ({
    x: r2(x),
    y: r2(z * tilt * (cordoned ? past : 1)),
  });
  const apart = () => {
    const all = [controlPlane, ...nodes].map((each) => ({ ...middle(each), radius: each.radius }));
    return all.every((a, i) =>
      all.slice(i + 1).every((b) => Math.hypot(a.x - b.x, a.y - b.y) >= a.radius + b.radius + CLEAR),
    );
  };
  if (!apart()) past = 1;
  while (tilt < 1 && !apart()) tilt = Math.min(1, tilt + 0.05);

  /** Something on an island (or on the lighthouse's). */
  const on = (home: Home, [x, y, z]: Vec3): Point => ({
    x: r2(x),
    y: r2(middle(home).y + z - home.position[2] - Math.max(0, y - REST) * LIFT),
  });

  /**
   * A live kubelet's hut stands on the shore, which the map doesn't draw yet (Task 11), so its dot goes on the
   * platform's edge toward the lighthouse.
   */
  const kubelet = (node: SceneLayout['nodes'][number]): Point => {
    if (node.cordoned) return on(node, node.kubelet);
    const { x, y } = middle(node);
    const [dx, dz] = [
      controlPlane.position[0] - node.position[0],
      controlPlane.position[2] - node.position[2],
    ];
    const out = (node.radius - INSIDE) / Math.hypot(dx, dz);
    return { x: r2(x + dx * out), y: r2(y + dz * out) };
  };

  const bargeAt = (columns: number, left: number, top: number): FlatBarge => {
    const rows = 8 / columns;
    return {
      x: r2(left),
      y: r2(top),
      width: r2(columns * CELL.width + 2 * CELL.edge),
      height: r2(rows * CELL.height + 2 * CELL.edge),
      slots: Array.from({ length: 8 }, (_, i) => ({
        x: r2(left + CELL.edge + ((i % columns) + 0.5) * CELL.width),
        y: r2(top + CELL.edge + (Math.floor(i / columns) + 0.5) * CELL.height),
      })),
    };
  };
  /** Two rows of four right above a spot `radius` in size. */
  const above = ({ x, y }: Point, radius: number) =>
    bargeAt(4, x - 2 * CELL.width - CELL.edge, y - radius - CLEAR / 2 - 2 * CELL.height - 2 * CELL.edge);

  return {
    middle,
    on,
    kubelet,
    /** A live island's barge: beside it, toward the lighthouse, or above it in the phone's columns. */
    barge: (node: SceneLayout['nodes'][number]): FlatBarge | undefined => {
      if (!node.barge) return undefined;
      const { radius } = node;
      const { x, y } = middle(node);
      if (arrangement === 'upright') return above({ x, y }, radius);
      const width = 2 * CELL.width + 2 * CELL.edge;
      const beside = radius + CLEAR / 2;
      const left = x < 0 ? x + beside : x - beside - width;
      return bargeAt(2, left, y - 2 * CELL.height - CELL.edge);
    },
    /** Behind the lighthouse, for projects with no node. */
    raft: above(middle(controlPlane), controlPlane.radius),
  };
}
