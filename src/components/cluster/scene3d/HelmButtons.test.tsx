// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { HelmButtons, HelmCorner } from './HelmButtons';
import { PauseButton } from './PauseButton';

afterEach(cleanup);

const setup = (props: { available?: boolean; steering?: boolean; locked?: boolean; dock?: string } = {}) => {
  const actions = { boosting: false, onHelm: vi.fn(), onBoost: vi.fn(), onLook: vi.fn() };
  const show = ({ available = true, steering = false, locked, dock }: typeof props) => (
    <>
      <HelmCorner steering={steering && !(locked ?? false)} dock={dock} {...actions} />
      {available && <HelmButtons steering={steering} locked={locked ?? false} onHelm={actions.onHelm} />}
    </>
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

  it('lets go of the focus after a mouse, so no key to steer draws a ring', () => {
    const { onHelm } = setup({ steering: true });
    for (const name of ['Boost', 'Leave the helm']) {
      const button = screen.getByRole('button', { name });
      button.focus();
      fireEvent.click(button, { detail: 1 });
      expect(document.activeElement).toBe(document.body);
    }
    expect(onHelm).toHaveBeenCalledOnce();
  });

  it('has a boost only at the helm', () => {
    const { update } = setup();
    expect(screen.queryByRole('button', { name: 'Boost' })).toBeNull();
    update({ steering: true });
    expect(screen.getByRole('button', { name: 'Boost' })).toBeTruthy();
  });

  it('shows the keys at the helm, and what a finger does there, out of the reading order (#359)', () => {
    const { update } = setup();
    expect(document.body.textContent).toBe('Take the helm');
    update({ steering: true });
    const hint = document.querySelector('[data-keys]');
    expect(hint?.getAttribute('aria-hidden')).toBe('true');
    expect(hint?.textContent).toBe('WASDsteerEdockHold the water to steer');
    update({ steering: true, locked: true });
    expect(document.querySelector('[data-keys]')).toBeNull();
  });

  it('has no helm to take or leave while the connection is lost, and keeps its focus', () => {
    const { onHelm, update } = setup({ steering: true });
    const button = screen.getByRole('button', { name: 'Leave the helm' });
    button.focus();
    update({ steering: true, locked: true });
    expect(button.textContent).toBe('Take the helm');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    expect(onHelm).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Boost' })).toBeNull();
    update({ steering: true });
    expect(button.textContent).toBe('Leave the helm');
    fireEvent.click(button);
    expect(onHelm).toHaveBeenCalledOnce();
  });

  it('says that the message can be read beside the bottle, and nothing of a dock', () => {
    setup({ steering: true, dock: 'bottle' });
    expect(screen.getByRole('status').textContent).toBe(
      'A message in a bottle is in reach. Press Read, or E, to read it.',
    );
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

describe('PauseButton (#359)', () => {
  it('is an icon that says what it does, and keeps its focus', () => {
    const onPause = vi.fn();
    const { rerender } = render(<PauseButton paused={false} onPause={onPause} />);
    const button = screen.getByRole('button', { name: 'Pause motion' });
    expect(button.getAttribute('title')).toBe('Pause motion');
    expect(button.textContent).toBe('');
    button.focus();
    fireEvent.click(button);
    expect(onPause).toHaveBeenCalledWith(true);
    rerender(<PauseButton paused onPause={onPause} />);
    expect(screen.getByRole('button', { name: 'Resume motion' })).toBe(document.activeElement);
    fireEvent.click(button);
    expect(onPause).toHaveBeenCalledWith(false);
  });
});
