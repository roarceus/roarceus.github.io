import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { contrastRatio } from '@/lib/utils/contrast';

const STYLES = join(process.cwd(), 'src', 'styles');
const tokensCss = readFileSync(join(STYLES, 'tokens.css'), 'utf8');
const globalCss = readFileSync(join(STYLES, 'global.css'), 'utf8');
const mapCss = readFileSync(join(process.cwd(), 'src', 'components', 'cluster', 'ClusterMap.astro'), 'utf8');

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
const SURFACES = ['bg', 'surface-1', 'surface-2'] as const;
const SOFT_FILLS = STATUSES.map((status) => `status-${status}-soft`);

// WCAG 2.2 AA: 4.5:1 for normal text (1.4.3), 3:1 for UI component boundaries (1.4.11).
const TEXT_PAIRS: [string, string][] = [
  ...['text', 'text-muted'].flatMap((fg) =>
    [...SURFACES, ...SOFT_FILLS, 'accent-fill', 'scene-bg'].map((bg): [string, string] => [fg, bg]),
  ),
  ...[...SURFACES, 'accent-fill', 'scene-bg'].map((bg): [string, string] => ['accent-soft', bg]),
  ...STATUSES.map((status): [string, string] => [`status-${status}`, `status-${status}-soft`]),
  ...STATUSES.flatMap((status) =>
    [...SURFACES, 'scene-bg'].map((bg): [string, string] => [`status-${status}`, bg]),
  ),
  // The concept's pill pairs: lighter text on the tinted fill.
  ['status-running-pill', 'status-running-soft'],
  ['status-failed-pill', 'status-failed-soft'],
  // Config, secret, and award text (panel rows, labels, the legend, the filter line).
  ...['cfg', 'sec', 'gold'].flatMap((fg) =>
    [...SURFACES, 'scene-bg'].map((bg): [string, string] => [fg, bg]),
  ),
  // White on primary buttons, at rest and on hover.
  ['on-accent', 'primary'],
  ['on-accent', 'primary-hover'],
  // Node cards in the cluster scene carry text, links, and status pills.
  ...['text', 'accent-soft'].flatMap((fg) =>
    ['scene-platform', 'scene-platform-selected'].map((bg): [string, string] => [fg, bg]),
  ),
];

const UI_PAIRS: [string, string][] = [
  // Inputs are identified by their boundary, so it needs 3:1. Text buttons and chips are identified
  // by their text and keep the concept's faint --border-strong (gap audit §6).
  ...[...SURFACES].map((bg): [string, string] => ['border-input', bg]),
  // Focus rings, selected borders, accent bars, and primary button fills.
  ...['accent-soft', 'accent', 'primary'].flatMap((fg) => SURFACES.map((bg): [string, string] => [fg, bg])),
];

// What the 2D map and the room tell apart by color: pods in each phase, components, markers, and tiles.
const MAP_PAIRS: [string, string][] = [
  ...STATUSES.map((status): [string, string] => [`status-${status}`, 'scene-platform']),
  ...['accent', 'accent-soft', 'cfg', 'sec', 'scene-edge-selected'].map((fg): [string, string] => [
    fg,
    'scene-platform',
  ]),
  // The focus stroke, on a platform and on a selected one.
  ['text', 'scene-platform'],
  ['text', 'scene-platform-selected'],
];

/** `fg` at `alpha` over `bg`, as a hex color. */
function blend(fg: string, bg: string, alpha: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  const mixed = [1, 3, 5].map((i) => Math.round(channel(fg, i) * alpha + channel(bg, i) * (1 - alpha)));
  return `#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

/** A number the map's CSS sets on `selector`. */
function mapNumber(selector: string, property: string): number {
  const rule = mapCss.slice(mapCss.indexOf(`${selector} {`)).split('}')[0] ?? '';
  const value = new RegExp(`\\b${property}: ([\\d.]+)`).exec(rule)?.[1];
  if (value === undefined) throw new Error(`No ${property} on ${selector}`);
  return Number(value);
}

// The concept's palette under our names (ADR 0007, gap audit §1). Only AA fixes may differ, and
// those live in their own tokens (--primary, --border-input), so these stay exact.
const CONCEPT: [string, string][] = [
  ['bg', '#0a0e14'],
  ['surface-1', '#111823'],
  ['surface-2', '#162030'],
  ['border', '#243145'],
  ['border-strong', '#33435c'],
  ['text', '#e7edf5'],
  ['text-muted', '#97a5b8'],
  ['accent', '#3d7bff'],
  ['accent-soft', '#8fb3ff'],
  ['status-running', '#3fb950'],
  ['status-pending', '#e3a12f'],
  ['status-failed', '#f2554b'],
  ['status-completed', '#9aabc3'],
  ['status-running-soft', '#11301c'],
  ['status-running-pill', '#7fe29d'],
  ['status-failed-soft', '#3a1414'],
  ['status-failed-pill', '#ff9a92'],
  ['cfg', '#2fbf8f'],
  ['sec', '#a594f9'],
  ['gold', '#d9b85c'],
  ['primary-hover', '#2f6aea'],
  ['scene-bg', '#0d121a'],
  ['scene-gold', '#d9b85c'],
  ['scene-platform-edge', '#34445e'],
  ['scene-platform-selected', '#0f2a5c'],
  ['scene-edge-selected', '#5b8fff'],
  ['scene-component-selected', '#2a55c8'],
  ['scene-packet', '#7aa7ff'],
];

// AA fixes: the smallest change from the concept that passes (gap audit §6).
const AA_FIXES: [string, string][] = [
  ['primary', '#3870e8'],
  ['border-input', '#606c80'],
];

describe('design tokens', () => {
  it.each([...CONCEPT, ...AA_FIXES])('--%s is %s', (name, value) => {
    expect(color(name).toLowerCase()).toBe(value);
  });

  it.each(TEXT_PAIRS)('--%s on --%s meets 4.5:1 for text', (fg, bg) => {
    expect(contrastRatio(color(fg), color(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(UI_PAIRS)('--%s on --%s meets 3:1 for UI parts', (fg, bg) => {
    expect(contrastRatio(color(fg), color(bg))).toBeGreaterThanOrEqual(3);
  });

  it.each(MAP_PAIRS)('--%s on --%s meets 3:1 on the map', (fg, bg) => {
    expect(contrastRatio(color(fg), color(bg))).toBeGreaterThanOrEqual(3);
  });

  it('keeps the faded pods of a cordoned node at 3:1 on its see-through platform (#264)', () => {
    const platform = blend(
      color('scene-platform'),
      color('scene-bg'),
      mapNumber('.node.cordoned .platform', 'fill-opacity'),
    );
    const pod = blend(
      color('status-completed'),
      platform,
      mapNumber(".pod.faded[data-phase='completed'] .shape", 'opacity'),
    );
    expect(contrastRatio(pod, platform)).toBeGreaterThanOrEqual(3);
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
    'scene-platform-selected',
    'scene-link',
    'scene-ground',
    'scene-grid',
    'scene-control-plane',
    'scene-component',
    'scene-component-glow',
    'scene-kubelet',
    'scene-gold',
    'scene-gold-glow',
    'scene-cordoned-edge',
    'scene-pod-edge',
    'scene-light-sky',
    'scene-light-sun',
    'scene-packet',
    'scene-edge-selected',
    'scene-component-selected',
    'scene-glow-running',
    'scene-glow-pending',
    'scene-glow-failed',
    'scene-duration-packet',
  ])('defines --%s', (name) => {
    expect(tokens.has(name)).toBe(true);
  });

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

  it('keeps scene tokens out of the Tailwind theme (ADR 0002)', () => {
    const theme = /@theme inline\s*\{([^}]*)\}/.exec(globalCss)?.[1] ?? '';
    expect(theme).not.toContain('--scene-');
  });
});
