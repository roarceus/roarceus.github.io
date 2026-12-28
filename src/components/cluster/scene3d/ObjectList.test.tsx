// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SceneObject } from '@/lib/scene/objects';

import { ObjectList } from './ObjectList';

const OBJECTS: readonly SceneObject[] = [
  {
    key: 'node:mastercontrol',
    command: 'kubectl describe node mastercontrol',
    label: 'node mastercontrol, 1 pods',
    name: 'node/mastercontrol',
    detail: '1 pods',
  },
  {
    key: 'component:etcd-control-plane',
    command: 'kubectl describe pod etcd-control-plane -n kube-system',
    label: 'control plane component etcd',
    name: 'pod/etcd',
    detail: 'control plane component',
  },
  {
    key: 'pod:asktrace',
    command: 'kubectl describe pod asktrace',
    label: 'pod asktrace, Running, on mastercontrol',
    name: 'pod/asktrace',
    detail: 'Running, on mastercontrol',
  },
];

function setup() {
  const onFocus = vi.fn<(key: string | undefined) => void>();
  const onRun = vi.fn<(command: string) => void>();
  const view = render(
    <>
      <button type="button">before</button>
      <ObjectList objects={OBJECTS} onFocus={onFocus} onRun={onRun} />
      <button type="button">after</button>
    </>,
  );
  const items = () =>
    screen.getAllByRole('button').filter((b) => !['before', 'after'].includes(b.textContent));
  /** The object button at `index`; throws if it's missing. */
  const item = (index: number) => {
    const found = items()[index];
    if (!found) throw new Error(`no button ${String(index)}`);
    return found;
  };
  return { ...view, onFocus, onRun, items, item };
}

afterEach(cleanup);

describe('ObjectList', () => {
  it('is a labeled toolbar with one button per object, in order, keyed like the map', () => {
    setup();
    const toolbar = screen.getByRole('toolbar', { name: 'Scene objects' });
    const keys = [...toolbar.querySelectorAll('button')].map((b) => b.dataset.object);
    expect(keys).toEqual(OBJECTS.map((o) => o.key));
  });

  it('names each button by its visible text first, then the details (label in name)', () => {
    setup();
    expect(screen.getByRole('button', { name: 'pod/asktrace, Running, on mastercontrol' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'pod/etcd, control plane component' })).toBeDefined();
    for (const button of screen.getByRole('toolbar').querySelectorAll('button')) {
      expect(button.getAttribute('aria-label') ?? button.textContent).toMatch(
        new RegExp(`^${button.textContent}`),
      );
    }
  });

  it("says a pod's game phase in its name, as the map does (#238)", () => {
    render(
      <ObjectList
        objects={OBJECTS}
        phases={{ asktrace: 'CrashLoopBackOff', 'etcd-control-plane': 'Terminating' }}
        onFocus={vi.fn()}
        onRun={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('button', { name: 'pod/asktrace, CrashLoopBackOff, on mastercontrol' }),
    ).toBeDefined();
    // Only pods have a phase.
    expect(screen.getByRole('button', { name: 'pod/etcd, control plane component' })).toBeDefined();
  });

  it('takes one Tab stop: only the first button is in the tab order', () => {
    const { items } = setup();
    expect(items().map((b) => b.tabIndex)).toEqual([0, -1, -1]);
  });

  it('moves focus with the arrow keys and Home and End, and highlights what has focus', () => {
    const { item, onFocus } = setup();
    const [first, second, third] = [item(0), item(1), item(2)];
    first.focus();
    expect(onFocus).toHaveBeenLastCalledWith('node:mastercontrol');
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(second);
    expect(onFocus).toHaveBeenLastCalledWith('component:etcd-control-plane');
    fireEvent.keyDown(second, { key: 'End' });
    expect(document.activeElement).toBe(third);
    fireEvent.keyDown(third, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(third);
    fireEvent.keyDown(third, { key: 'Home' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(first);
  });

  it('keeps the last focused button as the Tab stop', () => {
    const { items, item } = setup();
    const first = item(0);
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(items().map((b) => b.tabIndex)).toEqual([-1, 0, -1]);
  });

  it('keeps the Tab stop on its object as rows come and go, or on the first once it goes (#249)', () => {
    const { items, item, rerender, onFocus, onRun } = setup();
    const list = (objects: readonly SceneObject[]) => (
      <>
        <button type="button">before</button>
        <ObjectList objects={objects} onFocus={onFocus} onRun={onRun} />
        <button type="button">after</button>
      </>
    );
    item(2).focus();
    const clone = { ...OBJECTS[0], key: 'pod:asktrace-r2', name: 'pod/asktrace-r2' } as SceneObject;
    rerender(list([clone, ...OBJECTS]));
    expect(items().map((b) => b.tabIndex)).toEqual([-1, -1, -1, 0]);
    rerender(list(OBJECTS.slice(0, 1)));
    expect(items().map((b) => b.tabIndex)).toEqual([0]);
  });

  it("runs the object's command on activation (Enter or a click)", () => {
    const { item, onRun } = setup();
    fireEvent.click(item(2));
    expect(onRun).toHaveBeenCalledExactlyOnceWith('kubectl describe pod asktrace', 'pod:asktrace');
  });

  it('clears the highlight when focus leaves the list, not when it moves inside', () => {
    const { item, onFocus } = setup();
    const [first, second] = [item(0), item(1)];
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(onFocus).not.toHaveBeenCalledWith(undefined);
    screen.getByRole('button', { name: 'after' }).focus();
    expect(onFocus).toHaveBeenLastCalledWith(undefined);
    expect(second.tabIndex).toBe(0);
  });

  it('is visually hidden until something in it has focus', () => {
    setup();
    const toolbar = screen.getByRole('toolbar');
    expect(toolbar.className).toContain('sr-only');
    expect(toolbar.className).toContain('focus-within:not-sr-only');
  });
});
