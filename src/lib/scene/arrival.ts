import type { Line } from '@/lib/commands/types';

/**
 * The arrival (SPEC §9, stage-8 #312): the visitor starts inside a container on the ship while the page loads. Four
 * door locks open as real loading steps finish, then the doors open and the camera flies out over the harbor.
 * Pure names and times, with no imports at run time: the page's head script is built from them (`hold.ts`), and the
 * build's config loads that with plain Node.
 */

export type EventReason = 'Scheduled' | 'Pulling' | 'Pulled' | 'Created' | 'Started';

/** On `<html>`: the phase, and how many locks are open. On the document: a request to end it, and the answer. */
export const ARRIVAL = {
  attribute: 'data-arrival',
  locks: 'data-locks',
  end: 'arrival:end',
  ended: 'arrival:ended',
  /** In sessionStorage once it has started, so a reload in the middle doesn't start it again. */
  seen: 'arrived',
} as const;

/** The lock each event opens. Pulling has none: nothing is done yet. */
export const LOCKS: Partial<Record<EventReason, number>> = {
  Scheduled: 1,
  Pulled: 2,
  Created: 3,
  Started: 4,
};

/** How long a lock takes to turn; the next one waits for it. */
export const TURN_MS = 220;
/** After this long the page says the download is still going. */
export const PATIENCE_MS = 6000;

/** The doors, then the flight, in seconds. */
export const DOORS_S = 0.6;
export const FLIGHT_S = 2.2;

/** What the terminal shows at the end. */
export const CLOSING: { input: string; lines: Line[] } = {
  input: 'kubectl cluster-info',
  lines: [
    { text: 'Kubernetes control plane is running', tone: 'ok' },
    { text: 'Try Explore below, or double-click a pod to step inside it' },
  ],
};
