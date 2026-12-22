// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { HelmButtons } from './HelmButtons';

afterEach(cleanup);

const setup = (props: { available?: boolean; steering?: boolean; dock?: string } = {}) => {
  const actions = { onHelm: vi.fn(), onDock: vi.fn() };
  const show = ({ available = true, steering = false, dock }: typeof props) => (
    <HelmButtons available={available} steering={steering} dock={dock} {...actions}>
      <button type="button">Pause motion</button>
    </HelmButtons>
  );
  const { rerender } = render(show(props));
  return {
    ...actions,
    update: (next: typeof props) => {
      rerender(show(next));
    },
  };
};

describe('HelmButtons', () => {
  it('takes the helm and leaves it with one button, which keeps its focus', () => {
    const { onHelm, update } = setup();
    const button = screen.getByRole('button', { name: 'Take the helm' });
    button.focus();
    fireEvent.click(button);
    expect(onHelm).toHaveBeenCalledOnce();
    update({ steering: true });
    expect(screen.getByRole('button', { name: 'Leave the helm' })).toBe(document.activeElement);
    expect(screen.queryByRole('button', { name: 'Take the helm' })).toBeNull();
  });

  it('has no helm to take inside a pod, where motion can still pause', () => {
    setup({ available: false });
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Pause motion']);
  });

  it('offers a dock by its island, with its key', () => {
    const { onDock, update } = setup({ steering: true });
    expect(screen.queryByRole('button', { name: /^Dock/ })).toBeNull();
    update({ steering: true, dock: 'northeastern' });
    const dock = screen.getByRole('button', { name: 'Dock at northeastern' });
    // What it shows: the island is only in its name.
    dock.querySelector('.sr-only')?.remove();
    expect(dock.textContent).toBe('Dock [E]');
    expect(dock.getAttribute('aria-keyshortcuts')).toBe('E');
    fireEvent.click(dock);
    expect(onDock).toHaveBeenCalledOnce();
  });

  it('says how to steer and which dock is in reach, in a live region that is always there', () => {
    const { update } = setup();
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('');
    update({ steering: true });
    expect(status.textContent).toMatch(/arrow keys/);
    update({ steering: true, dock: 'mumbai' });
    expect(status.textContent).toBe('mumbai is in reach. Press E to dock.');
    update({ steering: false });
    expect(status.textContent).toBe('');
  });

  it('moves focus on when the dock button it was on goes', () => {
    const { update } = setup({ steering: true, dock: 'mumbai' });
    screen.getByRole('button', { name: 'Dock at mumbai' }).focus();
    update({ steering: true });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Leave the helm' }));
  });

  it('leaves focus in the prompt when the dock it was on goes later', () => {
    const { update } = setup({ steering: true, dock: 'mumbai' });
    const prompt = document.body.appendChild(document.createElement('input'));
    const dock = screen.getByRole('button', { name: 'Dock at mumbai' });
    dock.focus();
    // A click on the water: focus goes nowhere, then to the prompt.
    dock.blur();
    prompt.focus();
    update({ steering: true });
    expect(document.activeElement).toBe(prompt);
    prompt.remove();
  });

  it('leaves focus alone when the dock goes and focus is elsewhere', () => {
    const { update } = setup({ steering: true, dock: 'mumbai' });
    update({ steering: true });
    expect(document.activeElement).toBe(document.body);
  });
});
