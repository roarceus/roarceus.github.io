import { atom, onMount } from 'nanostores';

import type { Line } from '@/lib/commands/types';
import {
  BADGES,
  earned,
  exploredKeys,
  parseProgress,
  unlockLine,
  type Progress,
  type RunEvent,
} from '@/lib/game/badges';

import { $snapshot } from './snapshot-loader';

/**
 * Badges and the explored list (stage-6 design §6.3): the only code that touches `localStorage` for
 * them, every access in try/catch. When storage fails (private mode, a full quota) the game works for
 * the visit and nothing is stored. Read once the cluster loads, since stale keys are checked against it.
 */

const KEY = 'roarceus.game.v1';

export const $progress = atom<Progress>({ badges: [], seen: [] });

let loaded = false;

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function write(progress: Progress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // Not stored: the visit keeps it in memory.
  }
}

/** Loads the stored progress once the cluster has loaded; false until then. */
function ready(): boolean {
  const data = $snapshot.get().data;
  if (!loaded && data) {
    $progress.set(parseProgress(read(), data));
    loaded = true;
  }
  return loaded;
}

// The panel's explored line reads it as soon as the cluster loads, before any command runs.
onMount($progress, () => $snapshot.subscribe(() => void ready()));

/** The progress so far, read from storage first if the cluster has loaded. */
export function progress(): Progress {
  ready();
  return $progress.get();
}

/**
 * `delete badges --all` (#258): clears the badges and the explored list, in memory and then in storage
 * (a throw leaves storage as it was, and the visit starts over in memory). Returns the badges it held,
 * in catalog order.
 */
export function resetProgress(): string[] {
  ready();
  const held = new Set<string>($progress.get().badges);
  const empty: Progress = { badges: [], seen: [] };
  $progress.set(empty);
  write(empty);
  // A reset before the cluster loaded must not have stale storage read in over it later.
  loaded = true;
  return BADGES.flatMap(({ name }) => (held.has(name) ? [name] : []));
}

/**
 * Marks `keys` seen and unlocks what the run earned (design §6.1). Returns the unlock lines to print
 * after the command's output; empty until the cluster loads. Stores only on a change.
 */
export function recordRun(keys: readonly string[], event: RunEvent): Line[] {
  const data = $snapshot.get().data;
  if (!ready() || !data) return [];
  const current = $progress.get();
  const valid = new Set(exploredKeys(data));
  const added = [...new Set(keys)].filter((key) => valid.has(key) && !current.seen.includes(key));
  const seen = [...current.seen, ...added];
  const badges = earned({ ...current, seen }, data, event);
  if (added.length === 0 && badges.length === 0) return [];
  const next = { badges: [...current.badges, ...badges], seen };
  $progress.set(next);
  write(next);
  return badges.flatMap((name) => unlockLine(name) ?? []);
}
