import { describe, expect, it } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';

import {
  advanceBoot,
  BOOT_DONE,
  CLOSING,
  componentDelay,
  nodeDelay,
  podDelay,
  rise,
  shouldBoot,
  WATCH,
  watchFrame,
  watchLines,
} from './boot';
import { sceneLayout } from './layout';

const [first, ...rest] = SNAPSHOT.nodes;
if (!first) throw new Error('node');
/** The shared fixture with a past era added, as the real content has. */
const layout = sceneLayout({
  ...SNAPSHOT,
  nodes: [first, ...rest, { ...first, name: 'mumbai', cordoned: true, pods: [] }],
});

it('has a cordoned node to test', () => {
  expect(layout.nodes.some((node) => node.cordoned)).toBe(true);
});

describe('watchLines', () => {
  const lines = watchLines(layout);

  it('starts with the control plane and ends with the cluster', () => {
    expect(lines[0]).toEqual({ text: `${'control-plane'.padEnd(24)}Ready`, tone: 'ok' });
    expect(lines.at(-1)).toEqual({ text: `${'cluster sohan-cluster'.padEnd(24)}Ready`, tone: 'ok' });
  });

  it('lists every node from the snapshot in order, cordoned ones as SchedulingDisabled', () => {
    const nodes = lines.slice(1, -2);
    expect(nodes.map((line) => line.text.slice(0, 24).trim())).toEqual(
      layout.nodes.map((node) => `node/${node.name}`),
    );
    layout.nodes.forEach((node, i) => {
      expect(nodes[i]?.text.slice(24)).toBe(node.cordoned ? 'Ready,SchedulingDisabled' : 'Ready');
      expect(nodes[i]?.tone).toBe('ok');
    });
  });

  it('counts the scheduled pods, in the plain tone', () => {
    expect(lines.at(-2)).toEqual({ text: `${'pods'.padEnd(24)}${String(layout.pods.length)} scheduled` });
  });
});

describe('watchFrame', () => {
  const lines = watchLines(layout);

  it('shows the lines so far', () => {
    expect(watchFrame(lines, 0)).toEqual(lines.slice(0, 1));
    expect(watchFrame(lines, 2)).toEqual(lines.slice(0, 3));
  });

  it('keeps only the last five', () => {
    expect(watchFrame(lines, 6)).toEqual(lines.slice(2, 7));
  });
});

describe('the terminal text', () => {
  it('watches nodes, one line every 400ms', () => {
    expect(WATCH).toEqual({ input: 'kubectl get nodes --watch', every: 400 });
  });

  it('closes with the concept cluster-info lines', () => {
    expect(CLOSING).toEqual({
      input: 'kubectl cluster-info',
      lines: [
        { text: 'Kubernetes control plane is running', tone: 'ok' },
        { text: 'Try a chip below, or double-click a pod to step inside it' },
      ],
    });
  });
});

describe('rise', () => {
  it('is all but flat before its delay', () => {
    expect(rise(0, 0)).toBe(0.001);
    expect(rise(0.5, 0.6)).toBe(0.001);
  });

  it('eases up over 0.625s after its delay', () => {
    expect(rise(0.3125, 0)).toBeCloseTo(1 - 0.5 ** 3);
    expect(rise(0.625, 0)).toBe(1);
    expect(rise(3, 1)).toBe(1);
  });

  it('uses the concept delays', () => {
    expect(componentDelay(0)).toBeCloseTo(0.3);
    expect(componentDelay(3)).toBeCloseTo(0.6);
    expect(nodeDelay(0)).toBeCloseTo(0.6);
    expect(nodeDelay(2)).toBeCloseTo(1.04);
    expect(podDelay('asktrace')).toBeCloseTo(1.4 + (8 % 7) * 0.08);
    expect(podDelay('abcdefg')).toBeCloseTo(1.4);
  });
});

describe('advanceBoot', () => {
  it('runs at real time while the boot runs', () => {
    expect(advanceBoot(1, 0.016, true)).toBeCloseTo(1.016);
  });

  it('runs 8x faster once the boot has ended', () => {
    expect(advanceBoot(1, 0.016, false)).toBeCloseTo(1.128);
  });

  it('stops at the end, where everything has risen', () => {
    expect(advanceBoot(3.99, 0.05, true)).toBe(BOOT_DONE);
    expect(rise(BOOT_DONE, podDelay('a'.repeat(6)))).toBe(1);
  });
});

describe('shouldBoot', () => {
  const on = { flag: true, scene3d: true, reduced: false, run: false, seen: false };

  it('boots the 3D scene on a first visit', () => {
    expect(shouldBoot(on)).toBe(true);
  });

  it.each([
    ['the flag is off', { flag: false }],
    ['the 2D map shows', { scene3d: false }],
    ['motion is reduced', { reduced: true }],
    ['a ?run= link runs a command', { run: true }],
    ['it already ran this session', { seen: true }],
  ])('does not boot when %s', (_, change) => {
    expect(shouldBoot({ ...on, ...change })).toBe(false);
  });
});
