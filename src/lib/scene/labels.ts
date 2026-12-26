import type { GroupLine } from './groups';
import type { SceneLayout, Vec3 } from './layout';

/**
 * The 3D scene's labels (concept behavior inventory §4): text and tone per object. Nodes and certificates
 * always show while there's room; the control plane's parts once it's selected (#343); pods and achievements,
 * and any other, only for the selection, focus, or hover.
 */

export interface LabelItem {
  /** The object key (`pod:asktrace`), or the layout label's id for labels with no object. */
  key: string;
  text: string;
  tone:
    | 'node'
    | 'cordoned'
    | 'component'
    | 'certificate'
    | 'pod'
    | 'achievement'
    // The visitor's ship (#310).
    | 'you'
    // From above, the kinds of islands (#343).
    | 'group'
    // Inside a pod (#191): the ConfigMap, Secret, Service, and Events.
    | 'cfg'
    | 'sec'
    | 'svc'
    | 'evt';
  /** Which label keeps its place when two would overlap, lowest first; undefined: not always shown. */
  rank: number | undefined;
  /** A pod's phase, for the floating label while it's selected. */
  phase: SceneLayout['pods'][number]['phase'] | undefined;
}

const RANKS: Partial<Record<LabelItem['tone'], number>> = {
  // Only from above, where there's room, and before the names inside it.
  group: 0,
  node: 1,
  cordoned: 1,
  certificate: 2,
  component: 3,
  you: 4,
};

/** Layout label ids are `kind/id`; object keys are `kind:id`. */
const labelKey = (id: string): string => id.replace('/', ':');

/** Whether the control plane's part names show: once it, or one of its parts, is selected (#309). */
export function partsShown(selection: { kind: string; name: string } | undefined): boolean {
  return (
    selection?.kind === 'component' || (selection?.kind === 'node' && selection.name === 'control-plane')
  );
}

/**
 * Phones have no room for a past node's `SchedulingDisabled`; its details say it. The control plane's part names show
 * with `parts`: from the low home view they'd lie on the islands behind (#343). `you` adds the ship's name (#310), and
 * `groups` the tags of the kinds of islands (#343).
 */
export function labelItems(
  layout: Pick<SceneLayout, 'nodes' | 'pods' | 'labels'>,
  {
    phone = false,
    parts = false,
    you = false,
    groups = [],
  }: {
    phone?: boolean;
    parts?: boolean | undefined;
    you?: boolean;
    groups?: readonly Pick<GroupLine, 'key' | 'text'>[];
  } = {},
): LabelItem[] {
  const cordoned = new Set(layout.nodes.filter((node) => node.cordoned).map((node) => `node/${node.name}`));
  const phases = new Map(layout.pods.map((pod) => [`pod/${pod.slug}`, pod.phase]));
  const toneOf = (id: string): LabelItem['tone'] => {
    if (id === 'unscheduled' || id.startsWith('barge/') || cordoned.has(id)) return 'cordoned';
    return id.slice(0, id.indexOf('/')) as LabelItem['tone'];
  };
  const items = layout.labels.map(({ id, text }): LabelItem => {
    const tone = toneOf(id);
    return {
      key: labelKey(id),
      text: !phone && cordoned.has(id) ? `${text}  SchedulingDisabled` : text,
      tone,
      rank: tone === 'component' && !parts ? undefined : RANKS[tone],
      phase: phases.get(id),
    };
  });
  for (const { key, text } of groups)
    items.push({ key, text, tone: 'group', rank: RANKS.group, phase: undefined });
  if (you) items.push({ key: 'you', text: 'you', tone: 'you', rank: RANKS.you, phase: undefined });
  return items;
}

/**
 * The square around the lighthouse's lamp on the screen, which no name may cover (#359): from its middle, and a point
 * as far beside it as the lamp room is wide.
 */
export function lampBox(middle: { x: number; y: number }, beside: { x: number; y: number }) {
  const reach = Math.hypot(beside.x - middle.x, beside.y - middle.y);
  return { left: middle.x - reach, top: middle.y - reach, width: 2 * reach, height: 2 * reach };
}

/** How far a crowded control plane label may move outward; a certificate's, then further. */
const OUTWARD = 5.8;
const FURTHER = 9.2;
/** How far from the middle of the harbor a node's name moves when its neighbor's is in the way. */
const ASIDE = 6;
/** How far to either side of its island, as seen from the lighthouse: clear of the lamp on the narrowest phones (#359). */
const BESIDE = 12;
/** How far in front of a barge's middle its name may go, whichever way the barge lies. */
const BEFORE_BARGE = 9;
/** Over the pods of the island in front of it, from the camera's home angle. */
const OVER_PODS = 6;

/**
 * Where each label may go in the scene, best first. A live node's name goes under its platform, else a
 * little outward, else over its middle, else past its far edge (which can sit beside the next platform and read as its name),
 * else to either side. A
 * cordoned node's is long and its platform small, so it starts past the far edge, off the pods.
 */
export function labelSpots(layout: Pick<SceneLayout, 'nodes' | 'labels'>): Map<string, Vec3[]> {
  const nodes = new Map(layout.nodes.map((node) => [`node/${node.name}`, node]));
  return new Map(
    layout.labels.map(({ id, anchor, priority, fallbacks }) => {
      const node = nodes.get(id);
      if (node) {
        const [x, , z] = node.position;
        const [, y] = anchor;
        // As far behind it as the first spot is in front. A past one's goes there first, so over its pods.
        const far: Vec3 = [2 * x - anchor[0], node.cordoned ? OVER_PODS : y, 2 * z - anchor[2]];
        const over: Vec3 = [x, y, z];
        const aside: Vec3 = [anchor[0] + (x < 0 ? -ASIDE : ASIDE), y, anchor[2]];
        const reach = Math.hypot(x, z) || 1;
        const beside = (by: number): Vec3 => [anchor[0] - (z / reach) * by, y, anchor[2] + (x / reach) * by];
        if (node.cordoned) return [labelKey(id), [far, anchor, over]];
        return [labelKey(id), [anchor, aside, over, far, beside(BESIDE), beside(-BESIDE)]];
      }
      const spots: Vec3[] = [anchor];
      if (fallbacks) {
        spots.push(...fallbacks);
      } else if (id.startsWith('barge/')) {
        spots.push([anchor[0], 0, anchor[2] + BEFORE_BARGE]);
      } else if (priority === 3) {
        const [x, y, z] = anchor;
        spots.push([x + (x < 0 ? -OUTWARD : OUTWARD), y, z]);
        if (id.startsWith('certificate/')) spots.push([x + FURTHER, y, z]);
      }
      return [labelKey(id), spots];
    }),
  );
}
