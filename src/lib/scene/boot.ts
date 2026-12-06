import type { Line } from '@/lib/commands/types';

import type { SceneLayout } from './layout';

/**
 * The boot (SPEC §9, the concept's, inventory §7): the scene rises piece by piece while the terminal
 * watches the nodes come up. Pure: no three.js, no DOM, no timers.
 */

/** The watch the terminal shows during the boot. */
export const WATCH = { input: 'kubectl get nodes --watch', every: 400 } as const;

/** What the terminal shows when the boot ends, or is skipped without a command. */
export const CLOSING: { input: string; lines: Line[] } = {
  input: 'kubectl cluster-info',
  lines: [
    { text: 'Kubernetes control plane is running', tone: 'ok' },
    { text: 'Try a chip below, or double-click a pod to step inside it' },
  ],
};

const CLUSTER = 'sohan-cluster';
const NAME_WIDTH = 24;
/** The watch keeps this many lines. */
const SHOWN = 5;

function watchLine(name: string, status: string): Line {
  const text = `${name.padEnd(NAME_WIDTH)}${status}`;
  return status.startsWith('Ready') ? { text, tone: 'ok' } : { text };
}

/** Every line the watch prints, in order: the control plane, each node, the pods, the cluster. */
export function watchLines(layout: SceneLayout): Line[] {
  return [
    watchLine('control-plane', 'Ready'),
    ...layout.nodes.map((node) =>
      watchLine(`node/${node.name}`, node.cordoned ? 'Ready,SchedulingDisabled' : 'Ready'),
    ),
    watchLine('pods', `${String(layout.pods.length)} scheduled`),
    watchLine(`cluster ${CLUSTER}`, 'Ready'),
  ];
}

/** What the watch shows once line `index` has arrived: the last five so far. */
export function watchFrame(lines: Line[], index: number): Line[] {
  return lines.slice(Math.max(0, index + 1 - SHOWN), index + 1);
}

/** Each piece takes 1 / 1.6 seconds to rise. */
const RISE_RATE = 1.6;
/** Never quite zero, so three.js keeps a usable matrix. */
const FLAT = 0.001;
const easeOut = (x: number): number => 1 - (1 - x) ** 3;

/** How far up a piece is, 0.001 to 1, at boot time `t` (seconds) when it starts rising at `delay`. */
export function rise(t: number, delay: number): number {
  const x = Math.min(1, Math.max(0, (t - delay) * RISE_RATE));
  return Math.max(FLAT, easeOut(x));
}

/** The control plane rises first, at 0s; then the components, the nodes, and the pods. */
export const componentDelay = (index: number): number => 0.3 + index * 0.1;
export const nodeDelay = (index: number): number => 0.6 + index * 0.22;
export const podDelay = (name: string): number => 1.4 + (name.length % 7) * 0.08;

/** Boot time stops here, long after the last pod has risen. */
export const BOOT_DONE = 4;
/** Once the watch has ended, whatever is still rising finishes this much faster. */
const AFTER_WATCH = 8;

/** The next boot time after `dt` seconds. */
export function advanceBoot(t: number, dt: number, watching: boolean): number {
  return Math.min(BOOT_DONE, t + dt * (watching ? 1 : AFTER_WATCH));
}

export interface BootContext {
  /** The `bootSequence` flag. */
  flag: boolean;
  /** The 3D scene draws (no boot on the 2D map). */
  scene3d: boolean;
  reduced: boolean;
  /** A `?run=` link runs a command on load. */
  run: boolean;
  /** The boot already ran in this session. */
  seen: boolean;
}

export function shouldBoot({ flag, scene3d, reduced, run, seen }: BootContext): boolean {
  return flag && scene3d && !reduced && !run && !seen;
}
