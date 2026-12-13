import type { ClusterSnapshot } from '@/lib/content/snapshot';

/**
 * Badges and "cluster explored" (stage-6 design §6). Pure: `lib/state/progress.ts` holds and stores
 * them. This runs at startup (the unlock hook in `run.ts`), so it stays small.
 */

export type BadgeName = 'first-command' | 'all-nodes' | 'survived-chaos' | 'easter-egg';

/** What `get` takes for the badges (design §6.1), lowercased: `badges`, `badge`, and `badges.game`. */
export const BADGE_TYPES: ReadonlySet<string> = new Set(['badges', 'badge', 'badges.game']);

/**
 * `delete badges --all` (#258), read the way `delete` reads its target: `badges`, or `badges/<name>`.
 * `run.ts` asks it before the run (a reset earns nothing); `--all=true` counts, as in kubectl.
 */
export function resetsBadges({
  verb,
  args,
  flags,
}: {
  verb?: string | undefined;
  args: string[];
  flags: Record<string, string | true>;
}): boolean {
  const all = flags.all === true || flags.all === 'true';
  return verb === 'delete' && all && BADGE_TYPES.has((args[0] ?? '').split('/')[0]?.toLowerCase() ?? '');
}

/** What a visitor has earned and which details they've opened, as stored (design §6.3). */
export interface Progress {
  badges: BadgeName[];
  seen: string[];
}

/**
 * SPEC's four, in `get badges` order. `line` prints once, on the unlock; `survived-chaos` has none,
 * since the restart prints the concept's line every time.
 */
export const BADGES: readonly { name: BadgeName; line?: string; hint: string }[] = [
  { name: 'first-command', line: 'badge unlocked: first command', hint: 'run any command' },
  { name: 'all-nodes', line: 'badge unlocked: viewed all nodes', hint: 'describe every node' },
  { name: 'survived-chaos', hint: 'restart a deployment' },
  { name: 'easter-egg', line: 'badge unlocked: found an easter egg', hint: 'not every command is kubectl' },
];

/** A badge's unlock line, as a terminal line (warn), or undefined for `survived-chaos`. */
export function unlockLine(name: BadgeName): { text: string; tone: 'warn' } | undefined {
  const line = BADGES.find((badge) => badge.name === name)?.line;
  return line === undefined ? undefined : { text: line, tone: 'warn' };
}

/**
 * Every key "cluster explored" counts (design §6.2): nodes, original pods (never game clones),
 * certificates, achievements, the updates, and stepping inside a pod.
 */
export const exploredKeys = (s: ClusterSnapshot): string[] => [
  ...s.nodes.map(({ name }) => `node/${name}`),
  ...s.projects.filter(({ cloneOf }) => cloneOf === undefined).map(({ slug }) => `pod/${slug}`),
  ...s.certifications.map(({ id }) => `certificate/${id}`),
  ...s.achievements.map(({ id }) => `achievement/${id}`),
  'updates',
  'interior',
];

const DETAILS = new Set(['node', 'pod', 'certificate', 'achievement']);

/**
 * The key a panel view (a `PanelTarget`) marks seen: a detail's, or the updates. Lists mark nothing.
 * Typed by shape, so this module imports nothing from `lib/commands` (which imports `Progress`).
 */
export function seenKey(target: { kind: string; name?: string } | undefined): string | undefined {
  if (target === undefined) return undefined;
  if (target.kind === 'updates') return 'updates';
  return DETAILS.has(target.kind) && target.name !== undefined ? `${target.kind}/${target.name}` : undefined;
}

/** Percent of the keys seen, rounded down. */
export function explored(seen: ReadonlySet<string>, s: ClusterSnapshot): number {
  const keys = exploredKeys(s);
  return Math.floor((100 * keys.filter((key) => seen.has(key)).length) / keys.length);
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === 'string'))] : [];

/**
 * Reads what storage held: bad JSON, unknown badges, and keys for content that's gone are dropped
 * (design §6.3).
 */
export function parseProgress(raw: string | null, s: ClusterSnapshot): Progress {
  let data: unknown;
  try {
    data = raw === null ? undefined : JSON.parse(raw);
  } catch {
    data = undefined;
  }
  const { badges, seen } = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
  const names = new Set<string>(BADGES.map(({ name }) => name));
  const keys = new Set(exploredKeys(s));
  return {
    badges: strings(badges).filter((name): name is BadgeName => names.has(name)),
    seen: strings(seen).filter((key) => keys.has(key)),
  };
}

/** What a run did that a badge rewards, apart from running at all. */
export interface RunEvent {
  restart?: boolean;
  egg?: boolean;
}

/** The badges a run earns that `progress` lacks, by design §6.1's rules. */
export function earned(progress: Progress, s: ClusterSnapshot, event: RunEvent): BadgeName[] {
  const seen = new Set(progress.seen);
  const rules: Record<BadgeName, boolean> = {
    'first-command': true,
    'all-nodes': s.nodes.every(({ name }) => seen.has(`node/${name}`)),
    'survived-chaos': event.restart === true,
    'easter-egg': event.egg === true,
  };
  return BADGES.map(({ name }) => name).filter((name) => rules[name] && !progress.badges.includes(name));
}
