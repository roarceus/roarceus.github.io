import {
  cell,
  EYE,
  HANDLE,
  LENS,
  light,
  NEAR_SIDE,
  PITCH,
  rod,
  RODS,
  TURN,
  type CellPaint,
  type Face,
  type Point,
} from './cell';

/**
 * The container as an SVG (#312), in the page's HTML so it's there at the first paint, seen exactly as the 3D camera
 * sees the same faces. Runs at build time only (ClusterStage.astro). Its picture is 800 high, with the middle at 0, 0;
 * scaled by the box's height alone, it matches 3D at any width.
 */

const SCALE = 400 / Math.tan((LENS * Math.PI) / 360);
/** What's nearer than this is cut off, as the camera would. */
const NEAR = 0.13;
/** Nothing this far to a side ever shows; above or below, the picture ends. */
const EDGE = { x: 1100, y: 410 };

/** Where a point is from the eye: to the right, up, and away. */
function seen([x, y, z]: Point): Point {
  const [cos, sin] = [Math.cos(PITCH), Math.sin(PITCH)];
  const [ahead, up] = [x - EYE[0], y - EYE[1]];
  return [z, up * cos - ahead * sin, ahead * cos + up * sin];
}
const onScreen = ([x, y, away]: Point): [number, number] => [(x * SCALE) / away, (-y * SCALE) / away];
const project = (point: Point) => onScreen(seen(point));

/** A face's outline as a path, its `x` counted from `from`; undefined when none of it shows. */
function outline({ points }: Face, digits: number, from: number): string | undefined {
  const all = points.map(seen);
  const kept = all.flatMap((p, i) => {
    const q = all[(i + 1) % all.length] ?? p;
    const crosses = p[2] >= NEAR !== q[2] >= NEAR;
    const t = (NEAR - p[2]) / (q[2] - p[2]);
    const cut: Point = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, NEAR];
    return [...(p[2] >= NEAR ? [p] : []), ...(crosses ? [cut] : [])];
  });
  const at = kept.map(onScreen);
  if (at.length < 3) return undefined;
  const out = (test: (point: [number, number]) => boolean) => at.every(test);
  if (out(([x]) => Math.abs(x) > EDGE.x) || out(([, y]) => y > EDGE.y) || out(([, y]) => y < -EDGE.y))
    return undefined;
  return `M${at.map(([x, y]) => `${(x - from).toFixed(digits)} ${y.toFixed(digits)}`).join('L')}Z`;
}

interface Shape extends Pick<Face, 'color' | 'fade' | 'alpha'> {
  d: string;
}
/** Whole pixels are enough for the walls; the doors are smaller, so they get a decimal. */
const shapes = (faces: readonly Face[], digits = 1, from = 0): Shape[] =>
  faces.flatMap((face) => {
    const d = outline(face, digits, from);
    return d === undefined ? [] : [{ d, color: face.color, fade: face.fade, alpha: face.alpha }];
  });

/** How far away a face reaches, to draw the far ones first. */
const reach = ({ points }: Face) => Math.max(...points.map((point) => seen(point)[2]));

interface Stop {
  at: number;
  light: number;
}
/** The floor's or the ceiling's light, by height on the screen. */
const stops = (fade: 'floor' | 'ceiling', y: number): Stop[] =>
  Array.from({ length: 9 }, (_, i) => -1.2 + (i * 2.7) / 8)
    .map((x) => ({ at: project([x, y, 0])[1], light: light[fade](x) }))
    .sort((a, b) => a.at - b.at);

/** The picture's parts, back to front. */
export function drawing(paint: CellPaint) {
  const { shell, doors, keepers } = cell(paint);
  const isFrame = ({ points }: Face) => points.every(([x]) => x >= 1.4);
  const isLevel = ({ points: [[, y], ...more], fade }: Face) =>
    fade !== 'wall' && more.every((point) => point[1] === y);
  const farFirst = (faces: Face[]) => faces.sort((a, b) => reach(b) - reach(a));
  const room = shell.filter((face) => !isFrame(face));
  const upright = room.filter((face) => !isLevel(face));
  return {
    doors: shapes([...doors[-1], ...doors[1], ...shell.filter(isFrame), ...keepers]),
    room: shapes(
      [
        ...room.filter(isLevel),
        ...upright.filter(({ behind }) => behind),
        ...farFirst(upright.filter(({ behind, fade }) => !behind && fade === 'wall')),
        ...farFirst(upright.filter(({ behind, fade }) => !behind && fade !== 'wall')),
      ],
      0,
    ),
    light: {
      floor: stops('floor', 0.05),
      ceiling: stops('ceiling', 1.93),
      wall: Array.from({ length: 7 }, (_, i) => ({ at: i / 6, light: light.wall(1.93 - (i / 6) * 1.88) })),
    },
    rods: RODS.map((z) => {
      const way = z < 0 ? 1 : -1;
      const look = (state: 'locked' | 'open') => {
        const { fixed, arms } = rod(z, state, paint);
        return {
          fixed: shapes(fixed),
          arms: arms.map((faces) => {
            const x = project([NEAR_SIDE, faces[0]?.points[0][1] ?? 0, z])[0];
            return { x, shapes: shapes(faces, 1, x) };
          }),
        };
      };
      // A turned handle ends on the other side of its rod, a little nearer: this share of its locked length.
      const [middle] = project([NEAR_SIDE, 0.84, z]);
      const [locked] = project([NEAR_SIDE, 0.84, z + HANDLE * way]);
      const [open] = project([NEAR_SIDE - Math.sin(TURN) * HANDLE, 0.84, z + Math.cos(TURN) * HANDLE * way]);
      return { share: (open - middle) / (locked - middle), locked: look('locked'), open: look('open') };
    }),
  };
}

const FADES = { floor: 'cell-floor', ceiling: 'cell-ceiling', wall: 'cell-wall' } as const;

const markup = (list: readonly Shape[]) =>
  list
    .map(({ d, color, fade, alpha }) => {
      const see = alpha === undefined ? '' : ` fill-opacity="${String(alpha)}"`;
      return `<path d="${d}" fill="${color}"${see}/>${fade ? `<path d="${d}" fill="url(#${FADES[fade]})"/>` : ''}`;
    })
    .join('');

/** The picture as markup. The page's CSS shows it and turns its locks (Arrival.astro). */
export function cellSvg(paint: CellPaint): string {
  const { doors, room, light: lights, rods } = drawing(paint);
  const gradient = (fade: keyof typeof FADES) => {
    const list = lights[fade];
    const [from, to] = [list[0]?.at ?? 0, list.at(-1)?.at ?? 1];
    // A wall's light goes by its own box, the floor's and the ceiling's by the picture.
    const box =
      fade === 'wall'
        ? 'x1="0" x2="0" y1="0" y2="1"'
        : `gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${from.toFixed(0)}" y2="${to.toFixed(0)}"`;
    const marks = list.map(
      (stop) =>
        `<stop offset="${((stop.at - from) / (to - from)).toFixed(3)}" stop-color="${paint.dark}" stop-opacity="${(1 - stop.light).toFixed(2)}"/>`,
    );
    return `<linearGradient id="${FADES[fade]}" ${box}>${marks.join('')}</linearGradient>`;
  };
  const locks = rods.map(({ locked, open }, i) => {
    const look = (name: string, { fixed, arms }: typeof locked) =>
      `<g data-look="${name}">${markup(fixed)}${arms
        .map(
          (arm) => `<g transform="translate(${arm.x.toFixed(1)})"><g data-arm>${markup(arm.shapes)}</g></g>`,
        )
        .join('')}</g>`;
    return `<g data-lock="${String(i + 1)}">${look('locked', locked)}${look('open', open)}</g>`;
  });
  return [
    '<svg data-cell aria-hidden="true" viewBox="-400 -400 800 800">',
    `<defs>${gradient('floor')}${gradient('ceiling')}${gradient('wall')}</defs>`,
    `<path d="M-4000-400H4000V400H-4000Z" fill="${paint.dark}"/>`,
    markup(doors),
    markup(room),
    ...locks,
    '</svg>',
  ].join('');
}
