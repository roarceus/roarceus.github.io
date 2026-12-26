// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { $controlsHidden } from '@/lib/state/controls';

import { HideButtons } from './HideButtons';

beforeEach(() => {
  $controlsHidden.set(false);
});
afterEach(cleanup);

describe('HideButtons (#359)', () => {
  it('hides the buttons and shows them again, and keeps the focus', () => {
    render(<HideButtons />);
    const button = screen.getByRole('button', { name: 'Hide buttons' });
    button.focus();
    fireEvent.click(button);
    expect($controlsHidden.get()).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Show buttons' }));
    fireEvent.click(button);
    expect($controlsHidden.get()).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Hide buttons' }));
  });
});
