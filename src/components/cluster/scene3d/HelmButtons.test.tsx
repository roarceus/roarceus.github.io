// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { HelmButtons } from './HelmButtons';

afterEach(cleanup);

const setup = (props: { available?: boolean; steering?: boolean; dock?: string } = {}) => {
  const actions = { boosting: false, onHelm: vi.fn(), onBoost: vi.fn(), onLook: vi.fn() };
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

  it('has a boost only at the helm', () => {
    const { update } = setup();
    expect(screen.queryByRole('button', { name: 'Boost' })).toBeNull();
    update({ steering: true });
    expect(screen.getByRole('button', { name: 'Boost' })).toBeTruthy();
  });

  it('has no helm to take inside a pod, where motion can still pause', () => {
    setup({ available: false });
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Pause motion']);
  });

  it('says how to steer and which dock is in reach, in a live region that is always there', () => {
    const { update } = setup();
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('');
    update({ steering: true });
    expect(status.textContent).toMatch(/up arrow/);
    update({ steering: true, dock: 'mumbai' });
    expect(status.textContent).toBe('mumbai is in reach. Press Dock, or E, to dock.');
    update({ steering: false });
    expect(status.textContent).toBe('');
  });
});
