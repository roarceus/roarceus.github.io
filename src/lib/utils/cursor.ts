/**
 * The mouse cursors (#338): each shows what the thing under it does. Drawn in `styles/cursors/`, which
 * `styles/cursors.css` puts on `data-cursor` and on the kinds of links it can tell by themselves.
 */
export const CURSORS = [
  /** Nothing to click. */
  'arrow',
  /** Picks or shows something. */
  'hook',
  'text',
  /** Takes the helm. */
  'cap',
  /** Goes inside a pod. */
  'doors',
  /** Breaks something. */
  'storm',
  /** Repairs. */
  'ring',
  /** Stops, or docks. */
  'anchor',
  /** Speeds up, or grows. */
  'steam',
  'open',
  'shut',
  /** Goes forward, and back. */
  'ahead',
  'astern',
  /** The resume. */
  'chart',
  /** Writes to me. */
  'bottle',
  /** Another site. */
  'away',
  /** Dragging, and looking around at the helm. */
  'rope',
  'spyglass',
  /** Wait, and not now. */
  'glass',
  'closed',
] as const;

export type Cursor = (typeof CURSORS)[number];

/** What a command does, for whatever runs it. */
const VERBS: readonly [RegExp, Cursor][] = [
  [/^kubectl exec\b/, 'doors'],
  // Clearing out the failed pods is how the cluster heals (ADR 0012).
  [/^kubectl (delete .*status\.phase=Failed|rollout restart)\b/, 'ring'],
  [/^kubectl (delete|chaos)\b/, 'storm'],
  [/^kubectl scale\b/, 'steam'],
  [/^kubectl apply\b/, 'bottle'],
];

/** The cursor of a link or button that runs a command. */
export const cursorForRun = (run: string): Cursor => VERBS.find(([verb]) => verb.test(run))?.[1] ?? 'hook';
