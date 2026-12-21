/**
 * The scene's colors, read from the design tokens (SPEC §5: no raw hex in components). three.js
 * can't read CSS variables, so the scene reads them once when it starts.
 */
export const TOKENS = {
  bg: 'scene-bg',
  ground: 'scene-ground',
  platform: 'scene-platform',
  platformEdge: 'scene-platform-edge',
  /** The tanks' teal. */
  component: 'scene-component',
  lighthouseRock: 'scene-lighthouse-rock',
  lighthouseRim: 'scene-lighthouse-rim',
  lighthouseYard: 'scene-lighthouse-yard',
  lighthouseCream: 'scene-lighthouse-cream',
  lighthouseTeal: 'scene-lighthouse-teal',
  lighthouseIron: 'scene-lighthouse-iron',
  lighthouseLamp: 'scene-lighthouse-lamp',
  beam: 'scene-beam',
  tankBand: 'scene-tank-band',
  arrow: 'scene-arrow',
  ring: 'scene-ring',
  flagPole: 'scene-flag-pole',
  link: 'scene-link',
  running: 'status-running',
  completed: 'status-completed',
  pending: 'status-pending',
  /** CrashLoopBackOff and Terminating (#238). */
  failed: 'status-failed',
  gold: 'scene-gold',
  goldGlow: 'scene-gold-glow',
  pastPod: 'scene-past-pod',
  smoke: 'scene-smoke',
  smokeGlow: 'scene-smoke-glow',
  packet: 'scene-packet',
  heartbeat: 'scene-heartbeat',
  /** A pod the skill filter matches. */
  lit: 'scene-lit',
  sky: 'scene-light-sky',
  sun: 'scene-light-sun',
  seaLight: 'scene-light-sea',
  haze: 'scene-haze',
  skyTop: 'scene-sky-top',
  skyHigh: 'scene-sky-high',
  skyLow: 'scene-sky-low',
  skyDusk: 'scene-sky-dusk',
  skySunset: 'scene-sky-sunset',
  skyGlow: 'scene-sky-glow',
  sea: 'scene-sea',
  shallows: 'scene-shallows',
  sand: 'scene-sand',
  rock: 'scene-rock',
  grass: 'scene-grass',
  yard: 'scene-yard',
  yardRim: 'scene-yard-rim',
  mark: 'scene-mark',
  boulder: 'scene-boulder',
  trunk: 'scene-trunk',
  leaf: 'scene-leaf',
  leafLight: 'scene-leaf-light',
  pastShallows: 'scene-past-shallows',
  pastSand: 'scene-past-sand',
  pastRock: 'scene-past-rock',
  pastGrass: 'scene-past-grass',
  pastYard: 'scene-past-yard',
  pastYardRim: 'scene-past-yard-rim',
  pastMark: 'scene-past-mark',
  pastBoulder: 'scene-past-boulder',
  buoy: 'scene-buoy',
  crane: 'scene-crane',
  craneMast: 'scene-crane-mast',
  craneCab: 'scene-crane-cab',
  craneWeight: 'scene-crane-weight',
  craneCable: 'scene-crane-cable',
  wood: 'scene-wood',
  lamp: 'scene-lamp',
  hut: 'scene-hut',
  hutRoof: 'scene-hut-roof',
  hutDoor: 'scene-hut-door',
  hutLight: 'scene-hut-light',
  barge: 'scene-barge',
  bargeDeck: 'scene-barge-deck',
  foam: 'scene-foam',
  /** The selection, as on the 2D map. */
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
