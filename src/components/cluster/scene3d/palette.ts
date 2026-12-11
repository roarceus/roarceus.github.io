/**
 * The scene's colors, read from the design tokens (SPEC §5: no raw hex in components). three.js
 * can't read CSS variables, so the scene reads them once when it starts.
 */
const TOKENS = {
  bg: 'scene-bg',
  ground: 'scene-ground',
  grid: 'scene-grid',
  platform: 'scene-platform',
  platformEdge: 'scene-platform-edge',
  controlPlane: 'scene-control-plane',
  component: 'scene-component',
  componentGlow: 'scene-component-glow',
  kubelet: 'scene-kubelet',
  link: 'scene-link',
  running: 'status-running',
  completed: 'status-completed',
  pending: 'status-pending',
  /** CrashLoopBackOff and Terminating (#238). */
  failed: 'status-failed',
  gold: 'scene-gold',
  goldGlow: 'scene-gold-glow',
  cordonedEdge: 'scene-cordoned-edge',
  podEdge: 'scene-pod-edge',
  packet: 'scene-packet',
  heartbeat: 'scene-heartbeat',
  /** A pod the skill filter matches. */
  lit: 'scene-lit',
  sky: 'scene-light-sky',
  sun: 'scene-light-sun',
  /** The selection, as on the 2D map. */
  selected: 'scene-platform-selected',
  edgeSelected: 'scene-edge-selected',
  componentSelected: 'scene-component-selected',
  accent: 'accent-soft',
  /** Inside a pod (#191): the ConfigMap, the Secret and its padlock, the Events, the floor and walls. */
  cfg: 'cfg',
  sec: 'sec',
  lock: 'scene-lock',
  events: 'scene-events',
  roomFloor: 'scene-room-floor',
  roomWall: 'scene-room-wall',
} as const;

/** CSS color strings, one per scene part. */
export type Palette = Record<keyof typeof TOKENS, string>;

/** Reads every scene color from `el`'s computed style. */
export function readPalette(el: Element): Palette {
  const style = getComputedStyle(el);
  return Object.fromEntries(
    Object.entries(TOKENS).map(([key, token]) => [key, style.getPropertyValue(`--${token}`).trim()]),
  ) as Palette;
}
