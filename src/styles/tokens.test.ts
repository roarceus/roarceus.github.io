import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { site } from '@/config/site';
import { contrastRatio } from '@/lib/utils/contrast';

const STYLES = join(process.cwd(), 'src', 'styles');
const tokensCss = readFileSync(join(STYLES, 'tokens.css'), 'utf8');
const globalCss = readFileSync(join(STYLES, 'global.css'), 'utf8');
/** The 2D map's CSS, from its three files, as the selectors the browser gets. */
const mapCss = ['ClusterMap', 'FlatIsland', 'FlatControlPlane']
  .map((name) => readFileSync(join(process.cwd(), 'src', 'components', 'cluster', `${name}.astro`), 'utf8'))
  .join('\n')
  .replaceAll(/:global\((.+)\) \{/g, '$1 {');

/** Custom properties declared in a stylesheet, by name without the leading dashes. */
function readTokens(css: string): Map<string, string> {
  const tokens = new Map<string, string>();
  for (const [, name = '', value = ''] of css.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) {
    tokens.set(name, value.trim());
  }
  return tokens;
}

const tokens = readTokens(tokensCss);

function color(name: string): string {
  const value = tokens.get(name);
  if (value === undefined) throw new Error(`Missing token --${name}`);
  return value;
}

const STATUSES = ['running', 'pending', 'failed', 'completed'] as const;
const SURFACES = ['bg', 'surface-1', 'chip', 'surface-2'] as const;
const SOFT_FILLS = STATUSES.map((status) => `status-${status}-soft`);

// WCAG 2.2 AA: 4.5:1 for normal text (1.4.3), 3:1 for UI component boundaries (1.4.11).
const TEXT_PAIRS: [string, string][] = [
  // The barges' names on the 2D map.
  ['text-muted', 'scene-flat-sea'],
  ...['text', 'text-muted'].flatMap((fg) =>
    [...SURFACES, ...SOFT_FILLS, 'accent-fill', 'scene-bg'].map((bg): [string, string] => [fg, bg]),
  ),
  ...[...SURFACES, 'accent-fill', 'scene-bg'].map((bg): [string, string] => ['accent-soft', bg]),
  ...STATUSES.map((status): [string, string] => [`status-${status}`, `status-${status}-soft`]),
  ...STATUSES.flatMap((status) =>
    [...SURFACES, 'scene-bg'].map((bg): [string, string] => [`status-${status}`, bg]),
  ),
  // Config, secret, and award text (panel rows, labels, the legend, the filter line).
  ...['cfg', 'sec', 'gold'].flatMap((fg) =>
    [...SURFACES, 'scene-bg'].map((bg): [string, string] => [fg, bg]),
  ),
  // Service labels, in the color of a request.
  ['scene-packet', 'bg'],
  // Dark text on the orange primary buttons, at rest and on hover.
  ['on-accent', 'primary'],
  ['on-accent', 'primary-hover'],
  // The booth's cards (#344): paper, fields, notes, and painted planks.
  ...['ink', 'faded', 'teal', 'stamp'].flatMap((fg) =>
    ['paper', 'field'].map((bg): [string, string] => [`scene-booth-${fg}`, `scene-booth-${bg}`]),
  ),
  ['scene-booth-paper', 'scene-booth-teal-dark'],
  ['scene-booth-note-ink', 'scene-booth-note'],
  ...['1', '2', '3', '4', '5', 'back'].map((plank): [string, string] => [
    `scene-booth-plank-ink-${plank}`,
    `scene-booth-plank-${plank}`,
  ]),
  // Node cards in the cluster scene carry text, links, and status pills.
  ...['text', 'accent-soft'].map((fg): [string, string] => [fg, 'scene-platform']),
];

const UI_PAIRS: [string, string][] = [
  // The line a postcard's name and email are written on.
  ['scene-booth-line', 'scene-booth-paper'],
  // Inputs are identified by their boundary, so it needs 3:1. The harbor's button outline passes too.
  ...['border-input', 'border-strong'].flatMap((fg) => SURFACES.map((bg): [string, string] => [fg, bg])),
  // Focus rings, selected borders, accent bars, and primary button fills.
  ...['accent-soft', 'accent', 'primary'].flatMap((fg) => SURFACES.map((bg): [string, string] => [fg, bg])),
];

// The 2D map's islands are light (#313), so what stands on them is told by its dark outline: that against the island,
// and the fill against that. Then the names in the water.
const FLAT_PAIRS: [string, string][] = [
  ...['flat-yard', 'flat-past-yard', 'lighthouse-yard'].map((yard): [string, string] => [
    'scene-bg',
    `scene-${yard}`,
  ]),
  ...[...STATUSES.map((status) => `status-${status}`), 'gold', 'scene-edge-selected'].map(
    (fill): [string, string] => [fill, 'scene-bg'],
  ),
  ['scene-lighthouse-iron', 'scene-lighthouse-yard'],
  ['scene-lit', 'scene-lighthouse-yard'],
];

// What the 2D map and the room tell apart by color: pods in each phase, components, and markers. Then what each
// thing in the room is known by: the app box, the chalk, the dial, the ring, and the logbook.
const MAP_PAIRS: [string, string][] = [
  ...STATUSES.map((status): [string, string] => [`status-${status}`, 'scene-platform']),
  ...['scene-component', 'scene-packet', 'accent-soft', 'gold', 'scene-edge-selected'].map(
    (fg): [string, string] => [fg, 'scene-platform'],
  ),
  ['status-running', 'scene-bg'],
  ['status-completed', 'scene-bg'],
  ['scene-room-chalk', 'scene-room-board'],
  ['scene-lock', 'scene-room-safe'],
  ['scene-ship-light', 'scene-bg'],
  ['scene-ship-light', 'scene-room-plank-dark'],
  // The focus stroke, on a platform and in the room.
  ['text', 'scene-bg'],
  ['text', 'scene-room-plank'],
  ['text', 'scene-room-wall'],
  ['text', 'scene-platform'],
];

/** `fg` at `alpha` over `bg`, as a hex color. */
function blend(fg: string, bg: string, alpha: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  const mixed = [1, 3, 5].map((i) => Math.round(channel(fg, i) * alpha + channel(bg, i) * (1 - alpha)));
  return `#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

/** The declarations the map's CSS has for `selector`. */
function mapRule(selector: string): string {
  const start = mapCss.indexOf(`  ${selector} {`);
  if (start === -1) throw new Error(`No rule for ${selector}`);
  return mapCss.slice(start).split('}')[0] ?? '';
}

/** A number the map's CSS sets on `selector`. */
function mapNumber(selector: string, property: string): number {
  const rule = mapRule(selector);
  const value = new RegExp(`\\b${property}: ([\\d.]+)`).exec(rule)?.[1];
  if (value === undefined) throw new Error(`No ${property} on ${selector}`);
  return Number(value);
}

// The harbor's palette under our names (ADR 0014, harbor gap audit §1, stage-8 plan Task 1).
const HARBOR: [string, string][] = [
  ['bg', '#07131b'],
  ['surface-1', '#0d1f28'],
  ['surface-2', '#13303c'],
  ['chip', '#12262f'],
  ['card', 'rgb(7 19 27 / 94%)'],
  ['border', '#2b4c59'],
  ['border-strong', '#5d8290'],
  ['border-input', '#60808c'],
  ['text', '#eef5f6'],
  ['text-muted', '#a9bfc6'],
  ['accent', '#ff8a4c'],
  ['primary', '#ff8a4c'],
  ['primary-hover', '#ff9d68'],
  ['on-accent', '#1f0d04'],
  ['accent-soft', '#ffb48f'],
  ['accent-fill', '#3a2012'],
  ['status-running', '#62d977'],
  ['status-pending', '#f2c14b'],
  ['status-failed', '#ff8078'],
  ['status-completed', '#a9c4e6'],
  ['status-running-soft', '#10301f'],
  ['status-pending-soft', '#2e2610'],
  ['status-failed-soft', '#3a1a1a'],
  ['status-completed-soft', '#182a36'],
  ['cfg', '#55d3a8'],
  ['sec', '#bbaeff'],
  ['gold', '#ebcb6d'],
  ['scene-bg', '#0b212b'],
  ['scene-gold', '#ebcb6d'],
  ['scene-packet', '#9fdcff'],
  ['scene-platform-edge', '#4a7382'],
  ['scene-component', '#2f93a3'],
  ['scene-edge-selected', '#ff8a4c'],
  ['scene-component-selected', '#ff8a4c'],
  ['scene-light-sky', '#a6d6e2'],
];

describe('design tokens', () => {
  it.each(HARBOR)('--%s is %s', (name, value) => {
    expect(color(name).toLowerCase()).toBe(value);
  });

  it.each(TEXT_PAIRS)('--%s on --%s meets 4.5:1 for text', (fg, bg) => {
    expect(contrastRatio(color(fg), color(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(UI_PAIRS)('--%s on --%s meets 3:1 for UI parts', (fg, bg) => {
    expect(contrastRatio(color(fg), color(bg))).toBeGreaterThanOrEqual(3);
  });

  it.each([...MAP_PAIRS, ...FLAT_PAIRS])('--%s on --%s meets 3:1 on the map', (fg, bg) => {
    expect(contrastRatio(color(fg), color(bg))).toBeGreaterThanOrEqual(3);
  });

  it('keeps the faded pods of a cordoned node at 3:1, by an outline that never fades (#264, #313)', () => {
    const faded = ".pod.faded[data-phase='completed'] .shape";
    const [outline, island] = [color('scene-bg'), color('scene-flat-past-yard')];
    expect(mapRule('.pod .shape')).toContain('stroke: var(--scene-bg);');
    expect(mapRule(faded)).not.toMatch(/[^-]opacity|stroke/);
    expect(contrastRatio(outline, island)).toBeGreaterThanOrEqual(3);
    const fill = blend(color('status-completed'), island, mapNumber(faded, 'fill-opacity'));
    expect(contrastRatio(fill, outline)).toBeGreaterThanOrEqual(3);
  });

  it.each([
    'radius-sm',
    'radius-md',
    'radius-lg',
    'duration-fast',
    'duration-ui',
    'duration-slow',
    'ease-out',
    'ease-in',
    'ease-standard',
    'z-sticky',
    'z-dock',
    'z-sheet',
    'z-overlay',
    'z-skip',
    'topbar-h',
    'jumpbar-h',
    'text-xs-fluid',
    'text-h2-fluid',
    'leading-tight',
    'leading-body',
    'scene-bg',
    'scene-platform',
    'scene-platform-edge',
    'scene-room-wall',
    'scene-room-frame',
    'scene-room-plank',
    'scene-haze',
    'scene-sea',
    'scene-component',
    'scene-lighthouse-cream',
    'scene-lighthouse-brick',
    'scene-beam',
    'scene-ring',
    'scene-flag-pole',
    'scene-gold',
    'scene-gold-glow',
    'scene-cordoned-edge',
    'scene-past-pod',
    'scene-smoke',
    'scene-foam',
    'scene-light-sky',
    'scene-light-sun',
    'scene-packet',
    'scene-edge-selected',
    'scene-component-selected',
  ])('defines --%s', (name) => {
    expect(tokens.has(name)).toBe(true);
  });

  it('gives the browser the page background as its theme color', () => {
    expect(site.themeColor).toBe(color('bg'));
  });

  // Orange is the visitor, the selection, and the main button; red, yellow, and green are pod status.
  it.each(['.component .shape', '.component .shape.ring', '.marker .shape', '.service .shape.ring'])(
    'draws %s on the map in neither orange nor a status color (ADR 0014)',
    (selector) => {
      expect(mapRule(selector)).not.toMatch(/--(accent|primary|status|scene-edge-selected)/);
    },
  );

  it.each(['.node[data-selected] .platform', '.cluster-map a[data-selected] .shape'])(
    'outlines %s on the map in the orange of the selection',
    (selector) => {
      expect(mapRule(selector)).toContain('stroke: var(--scene-edge-selected);');
    },
  );

  it('keeps z-index layers in order', () => {
    const layers = ['z-sticky', 'z-dock', 'z-sheet', 'z-overlay', 'z-skip'].map((name) =>
      Number(tokens.get(name)),
    );
    expect(layers).toEqual([...layers].sort((a, b) => a - b));
    expect(new Set(layers).size).toBe(layers.length);
  });

  it('only maps Tailwind theme names to tokens that exist', () => {
    const theme = /@theme inline\s*\{([^}]*)\}/.exec(globalCss)?.[1] ?? '';
    const referenced = [...theme.matchAll(/var\(--([\w-]+)\)/g)].map(([, name = '']) => name);
    expect(referenced.length).toBeGreaterThan(0);
    expect(referenced.filter((name) => !tokens.has(name))).toEqual([]);
  });

  it('never gives a color and a font size the same Tailwind name, since both make text-<name>', () => {
    const names = (kind: string) =>
      [...globalCss.matchAll(new RegExp(`^  --${kind}-([a-z0-9-]+):`, 'gm'))].map(([, name]) => name);
    const sizes = names('text').filter((name) => !name?.includes('--'));
    // The sizes the regex finds, so the check below can't pass on an empty list.
    expect(sizes).toContain('panel');
    expect(names('color').filter((name) => sizes.includes(name))).toEqual([]);
  });

  it('keeps scene tokens out of the Tailwind theme (ADR 0002)', () => {
    const theme = /@theme inline\s*\{([^}]*)\}/.exec(globalCss)?.[1] ?? '';
    expect(theme).not.toContain('--scene-');
  });
});
