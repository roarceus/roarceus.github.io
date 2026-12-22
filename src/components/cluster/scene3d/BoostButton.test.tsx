// @vitest-environment happy-dom
import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BoostButton } from './BoostButton';

afterEach(cleanup);

const setup = (boosting = false) => {
  const onBoost = vi.fn();
  render(<BoostButton boosting={boosting} onBoost={onBoost} />);
  const button = screen.getByRole('button');
  button.setPointerCapture = vi.fn();
  return { button, onBoost };
};

describe('BoostButton', () => {
  it('says what it does and its key', () => {
    const { button } = setup();
    expect(button.textContent).toBe('ShiftBoost');
    expect(button.getAttribute('aria-keyshortcuts')).toBe('Shift');
  });

  it.each(['pointerUp', 'pointerCancel', 'lostPointerCapture', 'blur'] as const)('boosts until %s', (end) => {
    const { button, onBoost } = setup();
    fireEvent.pointerDown(button, { button: 0, pointerId: 3 });
    expect(onBoost).toHaveBeenLastCalledWith(true);
    fireEvent[end](button, { pointerId: 3 });
    expect(onBoost).toHaveBeenLastCalledWith(false);
  });

  it('is held with Space or Enter too, and leaves other keys and buttons alone', () => {
    const { button, onBoost } = setup();
    for (const key of [' ', 'Enter']) {
      fireEvent.keyDown(button, { key });
      expect(onBoost).toHaveBeenLastCalledWith(true);
      fireEvent.keyUp(button, { key });
      expect(onBoost).toHaveBeenLastCalledWith(false);
    }
    onBoost.mockClear();
    fireEvent.keyDown(button, { key: 'w' });
    fireEvent.pointerDown(button, { button: 2 });
    expect(onBoost).not.toHaveBeenCalled();
  });

  it('opens no menu when a finger stays on it', () => {
    const { button } = setup();
    const menu = createEvent.contextMenu(button);
    fireEvent(button, menu);
    expect(menu.defaultPrevented).toBe(true);
  });

  it('lights up while the ship boosts, by key too', () => {
    expect(setup(true).button.hasAttribute('data-boosting')).toBe(true);
  });
});
