// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Crumb } from '@/lib/scene/crumbs';

import { Crumbs } from './Crumbs';

const ROOT: Crumb = { text: 'sohan-cluster', command: 'kubectl get nodes', home: true };
const ITEMS: readonly Crumb[] = [
  ROOT,
  { text: 'mastercontrol', command: 'kubectl describe node mastercontrol' },
  { text: 'pod/asktrace', command: 'kubectl describe pod asktrace' },
];

function setup(items: readonly Crumb[] = ITEMS) {
  const onRun = vi.fn<(command: string) => void>();
  const onHome = vi.fn<() => void>();
  render(<Crumbs items={items} onRun={onRun} onHome={onHome} />);
  return { onRun, onHome };
}

afterEach(cleanup);

describe('Crumbs', () => {
  it('lists each part as a button in a labeled nav, the last one current', () => {
    setup();
    const nav = screen.getByRole('navigation', { name: 'Scene location' });
    const buttons = within(nav).getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual([
      'sohan-cluster',
      'mastercontrol',
      'pod/asktrace',
    ]);
    expect(buttons.map((button) => button.getAttribute('aria-current'))).toEqual([null, null, 'location']);
  });

  it('hides the separators from assistive tech', () => {
    setup();
    const nav = screen.getByRole('navigation');
    expect(nav.textContent).toBe('sohan-cluster/mastercontrol/pod/asktrace');
    const separators = nav.querySelectorAll('li > span');
    expect(separators).toHaveLength(2);
    for (const separator of separators) expect(separator.getAttribute('aria-hidden')).toBe('true');
  });

  it('runs a part command on click', () => {
    const { onRun, onHome } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'mastercontrol' }));
    expect(onRun).toHaveBeenCalledWith('kubectl describe node mastercontrol');
    expect(onHome).not.toHaveBeenCalled();
  });

  it('takes the camera home from the cluster part, and runs its command', () => {
    const { onRun, onHome } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'sohan-cluster' }));
    expect(onHome).toHaveBeenCalledOnce();
    expect(onRun).toHaveBeenCalledWith('kubectl get nodes');
  });

  it('marks the cluster current when it is the only part', () => {
    setup([ROOT]);
    expect(screen.getByRole('button', { name: 'sohan-cluster' }).getAttribute('aria-current')).toBe(
      'location',
    );
  });
});
