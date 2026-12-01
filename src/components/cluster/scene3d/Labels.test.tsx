// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { createRef, Profiler } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Labels, type LabelFrame, type LabelItem, type LabelsHandle } from './Labels';

const ITEMS: readonly LabelItem[] = [
  { key: 'node:mastercontrol', text: 'mastercontrol', always: true },
  { key: 'node:oldjob', text: 'oldjob', note: 'SchedulingDisabled', always: true },
  {
    key: 'pod:asktrace',
    text: 'asktrace',
    prefix: 'pod/',
    detail: 'Running on mastercontrol',
    always: false,
  },
  { key: 'pod:later', text: 'later', always: false },
];

/** Anchors far apart, so nothing overlaps unless a test moves one. */
const HOME: Record<string, { x: number; y: number }> = {
  'node:mastercontrol': { x: 100, y: 100 },
  'node:oldjob': { x: 300, y: 100 },
  'pod:asktrace': { x: 100, y: 200 },
  'pod:later': { x: 300, y: 200 },
};

const frame = (
  extra: Partial<LabelFrame> = {},
  at: Record<string, { x: number; y: number }> = HOME,
): LabelFrame => ({
  width: 400,
  height: 300,
  project: (key) => {
    const point = at[key];
    return point && [{ ...point, front: true }];
  },
  selected: undefined,
  focused: undefined,
  reserved: [],
  ...extra,
});

function setup() {
  const handle = createRef<LabelsHandle>();
  const onRender = vi.fn();
  const view = render(
    <Profiler id="labels" onRender={onRender}>
      <Labels items={ITEMS} ref={handle} />
    </Profiler>,
  );
  const label = (key: string) => view.container.querySelector<HTMLElement>(`[data-label="${key}"]`);
  const shown = () =>
    [...view.container.querySelectorAll<HTMLElement>('[data-label]:not([data-hidden])')].map(
      (element) => element.dataset.label,
    );
  const update = (extra?: Partial<LabelFrame>, at?: Record<string, { x: number; y: number }>) => {
    if (!handle.current) throw new Error('no handle');
    handle.current.update(frame(extra, at));
  };
  return { label, shown, update, onRender, view };
}

beforeEach(() => {
  // happy-dom lays nothing out: every label measures 40x16.
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(40);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(16);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Labels', () => {
  it('renders every label hidden from assistive tech, and hidden until a frame places it', () => {
    const { view, shown } = setup();
    expect(view.container.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
    expect(view.container.querySelectorAll('[data-label]')).toHaveLength(4);
    expect(shown()).toEqual([]);
  });

  it('shows the node names on a frame, with the cordoned note', () => {
    const { shown, update, label } = setup();
    update();
    expect(shown()).toEqual(['node:mastercontrol', 'node:oldjob']);
    expect(label('node:oldjob')?.textContent).toBe('oldjobSchedulingDisabled');
    expect(label('node:mastercontrol')?.style.transform).toBe('translate(80px, 84px)');
  });

  it('adds the selected and the focused pods, each with its look', () => {
    const { shown, update, label } = setup();
    update({ selected: 'pod:asktrace', focused: 'pod:later' });
    expect(shown()).toEqual(['node:mastercontrol', 'node:oldjob', 'pod:asktrace', 'pod:later']);
    expect(label('pod:asktrace')?.dataset.look).toBe('selected');
    expect(label('pod:later')?.dataset.look).toBe('focused');
    expect(label('node:oldjob')?.dataset.look).toBe('plain');
  });

  it('hides a label again once its object loses focus', () => {
    const { shown, update } = setup();
    update({ focused: 'pod:later' });
    update();
    expect(shown()).not.toContain('pod:later');
  });

  it('lets the selection win over a node name it would overlap', () => {
    const { shown, update } = setup();
    update({ selected: 'pod:asktrace' }, { ...HOME, 'pod:asktrace': { x: 105, y: 104 } });
    expect(shown()).toEqual(['node:oldjob', 'pod:asktrace']);
  });

  it('moves a label to its next spot when the first is taken', () => {
    const { update, label } = setup();
    update({
      selected: 'pod:asktrace',
      project: (key) => {
        if (key === 'pod:asktrace') return [{ x: 100, y: 100, front: true }];
        if (key === 'node:mastercontrol') {
          return [
            { x: 100, y: 100, front: true },
            { x: 100, y: 150, front: true },
          ];
        }
        return undefined;
      },
    });
    expect(label('node:mastercontrol')?.style.transform).toBe('translate(80px, 134px)');
  });

  it('keeps labels off reserved areas', () => {
    const { shown, update } = setup();
    update({ reserved: [{ left: 250, top: 60, width: 150, height: 60 }] });
    expect(shown()).toEqual(['node:mastercontrol']);
  });

  it('never re-renders React for a frame', () => {
    const { update, onRender } = setup();
    const renders = onRender.mock.calls.length;
    for (let i = 0; i < 5; i += 1) update({ focused: i % 2 === 0 ? 'pod:later' : undefined });
    expect(onRender.mock.calls.length).toBe(renders);
  });

  describe('the floating label (4c)', () => {
    it('gives the selected pod its kind, phase, and node', () => {
      const { label, update } = setup();
      update({ selected: 'pod:asktrace' });
      const tag = label('pod:asktrace');
      expect(tag?.dataset.look).toBe('selected');
      expect(tag?.querySelector('[data-label-prefix]')?.textContent).toBe('pod/');
      expect(tag?.querySelector('[data-label-detail]')?.textContent).toBe('Running on mastercontrol');
    });

    it('measures the selected look, so the bigger label still stays inside the box', () => {
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
        return this.dataset.look === 'selected' ? 160 : 40;
      });
      const { label, update } = setup();
      // Hovered first: measured small.
      update({ focused: 'pod:asktrace' }, { ...HOME, 'pod:asktrace': { x: 395, y: 200 } });
      update({ selected: 'pod:asktrace' }, { ...HOME, 'pod:asktrace': { x: 395, y: 200 } });
      const x = Number(/translate\((-?\d+)px/.exec(label('pod:asktrace')?.style.transform ?? '')?.[1]);
      expect(x).toBeLessThanOrEqual(400 - 160);
    });
  });
});
