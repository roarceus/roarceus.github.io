/**
 * A packet route's shape, apart from `packets.ts` (which builds routes from commands) so the command
 * results and the game's steps can name it without an import cycle. Types only.
 */

export type Component = 'apiserver' | 'etcd' | 'scheduler' | 'controller-manager';
export type Stop = 'kubectl' | Component | `kubelet/${string}`;

/** Dots and pulses with when each starts, in milliseconds after the command. */
export interface Route {
  dots: { stops: Stop[]; after: number }[];
  /** An object's key (`pod:asktrace`), or `control-plane`. */
  pulses: { key: string; after: number }[];
}
