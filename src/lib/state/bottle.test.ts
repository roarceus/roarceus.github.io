import { beforeEach, describe, expect, it, vi } from 'vitest';

import { $booth } from './booth';
import { bottleNote } from './bottle';
import { $panelOpen } from './panel';
import { $selection } from './selection';
import { $terminalOpen } from './terminal';

const show = vi.fn<(open: boolean) => void>();
const note = bottleNote(show);
beforeEach(() => {
  $selection.set(undefined);
  note.close();
  show.mockClear();
});

describe('the message in the bottle', () => {
  it('folds the other cards and ends the booth as it opens', () => {
    $selection.set({ kind: 'node', name: 'personal' });
    $booth.set('hello');
    $panelOpen.set(true);
    note.open();
    expect(show).toHaveBeenCalledExactlyOnceWith(true);
    expect([$booth.get(), $panelOpen.get(), $terminalOpen.get()]).toEqual([undefined, false, false]);
    // What's selected stays.
    expect($selection.get()?.name).toBe('personal');
  });

  it('opens once, however often it is asked for', () => {
    note.open();
    note.open();
    expect(show).toHaveBeenCalledOnce();
  });

  it.each<[string, () => void]>([
    [
      'a selection',
      () => {
        $selection.set({ kind: 'node', name: 'mumbai' });
      },
    ],
    [
      'the details',
      () => {
        $panelOpen.set(true);
      },
    ],
    [
      'the terminal',
      () => {
        $terminalOpen.set(true);
      },
    ],
    [
      'the booth',
      () => {
        $booth.set('hello');
      },
    ],
  ])('closes for %s, once', (_what, moveOn) => {
    note.open();
    moveOn();
    expect(show.mock.calls).toEqual([[true], [false]]);
    note.close();
    expect(show).toHaveBeenCalledTimes(2);
  });
});
