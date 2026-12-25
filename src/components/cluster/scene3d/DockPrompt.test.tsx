// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DockPrompt } from './DockPrompt';

afterEach(cleanup);

const setup = (dock = 'mumbai') => {
  const [onDock, onGone] = [vi.fn(), vi.fn()];
  const { unmount } = render(<DockPrompt dock={dock} onDock={onDock} onGone={onGone} />);
  // Hidden until the scene places it.
  const button = screen.getByRole('button', { hidden: true });
  return { onDock, onGone, unmount, button };
};

describe('DockPrompt', () => {
  it('docks at its island, which only its name says', () => {
    const { button, onDock } = setup();
    // The key cap isn't part of the name.
    button.querySelector('[aria-hidden]')?.remove();
    expect(button.textContent).toBe('Dock at mumbai');
    expect(button.getAttribute('aria-keyshortcuts')).toBe('E');
    fireEvent.click(button);
    expect(onDock).toHaveBeenCalledOnce();
  });

  it('reads the message by the bottle', () => {
    const { button, onDock } = setup('bottle');
    button.querySelector('[aria-hidden]')?.remove();
    expect(button.textContent).toBe('Read the message in the bottle');
    fireEvent.click(button);
    expect(onDock).toHaveBeenCalledOnce();
  });

  it('hands its focus on when it goes', () => {
    const { button, onGone, unmount } = setup();
    button.focus();
    unmount();
    expect(onGone).toHaveBeenCalledOnce();
  });

  it('takes no focus from anything else when it goes', () => {
    const { button, onGone, unmount } = setup();
    const prompt = document.body.appendChild(document.createElement('input'));
    button.focus();
    prompt.focus();
    unmount();
    expect(onGone).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(prompt);
    prompt.remove();
  });
});
