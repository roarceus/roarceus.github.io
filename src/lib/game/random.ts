import type { ClusterSnapshot } from '@/lib/content/snapshot';

/**
 * A small seeded generator (mulberry32, design §3), so `chaos start` picks a known pod in tests. Production
 * seeds it from the clock. Returns numbers in [0, 1).
 */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Phases a chaos pick skips: failing already, or a `delete pod` under way. */
const BUSY: ReadonlySet<string> = new Set(['CrashLoopBackOff', 'Terminating', 'ContainerCreating']);

/** The game's generator: seeded from the clock, and by `__game.seed(n)` in the fixtures build. */
let current = createRandom(Date.now());

/** The next number from the game's generator. */
export const gameRandom = (): number => current();

/** Restarts the game's generator from `seed`, so the next `chaos start` picks a known pod. */
export function seedRandom(seed: number): void {
  current = createRandom(seed);
}

/**
 * The pod `chaos start` breaks (design §3, §4): of the pods on Ready nodes (clones included) that aren't
 * already failing or mid-delete (my call: a delete would bring it back Running under the chaos line), sorted by slug, the one at `floor(rng() * n)`. Takes the live snapshot
 * (`withGame`), whose phases are the game's; undefined when every pod is already failing.
 */
export function pickChaosTarget(snapshot: ClusterSnapshot, rng: () => number): string | undefined {
  const candidates = snapshot.nodes
    .filter((node) => !node.cordoned)
    .flatMap((node) => node.pods)
    .filter((pod) => !BUSY.has(pod.phase))
    .map((pod) => pod.slug)
    .sort();
  return candidates[Math.floor(rng() * candidates.length)];
}
