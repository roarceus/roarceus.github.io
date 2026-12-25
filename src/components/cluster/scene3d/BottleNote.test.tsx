// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useCallback, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { $terminal } from '@/lib/state/terminal';

import { BottleNote } from './BottleNote';

const Scene = () => {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => {
    setOpen(false);
  }, []);
  return (
    <>
      <button
        onClick={() => {
          setOpen(true);
        }}
      >
        Read
      </button>
      {open && <BottleNote onClose={close} />}
    </>
  );
};
let opener: HTMLElement;
beforeEach(() => {
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
  $terminal.set({ entries: [], history: [], announcement: '' });
  render(<Scene />);
  opener = screen.getByRole('button', { name: 'Read' });
  opener.focus();
  fireEvent.click(opener);
});
afterEach(() => {
  cleanup();
  document.body.replaceChildren();
});
const note = () => screen.queryByRole('region', { name: SNAPSHOT.bottle.title });

describe('the message in the bottle', () => {
  it('has my words and the focus', () => {
    for (const line of [...SNAPSHOT.bottle.text, SNAPSHOT.bottle.signed])
      expect(screen.getByText(line)).toBeTruthy();
    expect(document.activeElement).toBe(note());
  });

  it('gives the focus back on Close', () => {
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(note()).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('leaves the focus nowhere when nothing had it, as at the helm', () => {
    cleanup();
    expect(document.activeElement).toBe(document.body);
    const heading = document.body.appendChild(document.createElement('h1'));
    [heading.id, heading.tabIndex] = ['cluster-heading', -1];
    const { unmount } = render(<BottleNote onClose={vi.fn()} />);
    expect(document.activeElement).toBe(note());
    unmount();
    // Else the next key to steer draws a ring around my name.
    expect(document.activeElement).toBe(document.body);
    heading.remove();
  });

  it('closes on Esc, before anyone else hears of it', () => {
    const heard = vi.fn((event: Event) => event.defaultPrevented);
    document.body.addEventListener('keydown', heard, { once: true });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(heard).toHaveReturnedWith(true);
    expect(note()).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('opens my contact form with Write back', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Write back' }));
    expect(note()).toBeNull();
    await vi.waitFor(() => {
      expect($terminal.get().entries.map(({ input }) => input)).toEqual(['kubectl apply -f contact.yaml']);
    });
  });
});
