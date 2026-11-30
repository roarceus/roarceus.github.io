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
  },
  {
    key: 'component:etcd-control-plane',
    command: 'kubectl describe pod etcd-control-plane -n kube-system',
    label: 'control plane component etcd',
    name: 'pod/etcd',
  },
  {
    key: 'pod:asktrace',
    command: 'kubectl describe pod asktrace',
    label: 'pod asktrace, Running, on mastercontrol',
    name: 'pod/asktrace',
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
  it('is a labeled toolbar with one button per object, in order, named like the map', () => {
    setup();
    const toolbar = screen.getByRole('toolbar', { name: 'Scene objects' });
    const names = [...toolbar.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(OBJECTS.map((o) => o.label));
    expect(toolbar.textContent).toContain('pod/asktrace');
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

  it("runs the object's command on activation (Enter or a click)", () => {
    const { item, onRun } = setup();
    fireEvent.click(item(2));
    expect(onRun).toHaveBeenCalledExactlyOnceWith('kubectl describe pod asktrace');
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
