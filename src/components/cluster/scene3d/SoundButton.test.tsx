// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Harbor } from '@/lib/scene/sound';

import { FakeAudioContext } from '../../../../tests/support/audio';
import { SoundButton } from './SoundButton';

const KEY = 'roarceus.sound.v1';
const made: FakeAudioContext[] = [];
const sound = { stop: vi.fn(), playing: () => ['sea'] };
const startSound = vi.fn((_context: AudioContext, _read: () => Harbor | undefined) => sound);
let load = () => Promise.resolve({ startSound });
const read = () => undefined;

beforeEach(() => {
  localStorage.clear();
  made.length = 0;
  load = () => Promise.resolve({ startSound });
  vi.stubGlobal(
    'AudioContext',
    class extends FakeAudioContext {
      constructor() {
        super();
        made.push(this);
      }
    },
  );
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const show = () => render(<SoundButton read={read} load={() => load()} />);
const button = () => screen.getByRole('button', { name: 'Sound' });
const pressed = () => button().getAttribute('aria-pressed');
const status = () => screen.getByRole('status').textContent;
/** Lets the chunk arrive. */
const loaded = () => act(async () => Promise.resolve());

describe('SoundButton', () => {
  it('is off, and neither loads nor makes anything until it is pressed', async () => {
    show();
    expect(pressed()).toBe('false');
    fireEvent.pointerUp(window);
    fireEvent.keyDown(window, { key: 'a' });
    await loaded();
    expect(made).toHaveLength(0);
    expect(startSound).not.toHaveBeenCalled();
  });

  it('starts the audio in the press itself, before its code is there', async () => {
    show();
    fireEvent.click(button());
    expect(pressed()).toBe('true');
    expect(made[0]?.state).toBe('running');
    expect(startSound).not.toHaveBeenCalled();
    await loaded();
    expect(startSound).toHaveBeenCalledExactlyOnceWith(made[0], read);
    expect(localStorage.getItem(KEY)).toBe('on');
  });

  it('leaves no error behind when the audio closes before it is on, as Firefox reports it (#315)', async () => {
    const refused = Promise.reject(new Error('Closed before resume completed'));
    const caught = vi.spyOn(refused, 'catch');
    vi.spyOn(FakeAudioContext.prototype, 'resume').mockReturnValue(refused);
    load = () => Promise.reject(new Error('offline'));
    show();
    fireEvent.click(button());
    await loaded();
    expect(pressed()).toBe('false');
    expect(caught).toHaveBeenCalledOnce();
  });

  it('stops on the next press, and is off on the next visit', async () => {
    show();
    fireEvent.click(button());
    await loaded();
    fireEvent.click(button());
    expect(pressed()).toBe('false');
    expect(sound.stop).toHaveBeenCalledOnce();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('plays nothing when it is off again before its code came', async () => {
    show();
    fireEvent.click(button());
    fireEvent.click(button());
    await loaded();
    expect(startSound).not.toHaveBeenCalled();
    expect(made[0]?.state).toBe('closed');
  });

  it.each([
    ['a press', () => fireEvent.pointerUp(window)],
    // Safari doesn't always take the other for one.
    ['a click', () => fireEvent.click(window)],
    ['a key', () => fireEvent.keyDown(window, { key: 'Tab' })],
  ])('is on for whoever left it on, and starts with %s', async (_, first) => {
    localStorage.setItem(KEY, 'on');
    show();
    expect(pressed()).toBe('true');
    await loaded();
    expect(made).toHaveLength(0);
    first();
    await loaded();
    expect(startSound).toHaveBeenCalledOnce();
    fireEvent.pointerUp(window);
    fireEvent.keyDown(window, { key: 'a' });
    await loaded();
    expect(made).toHaveLength(1);
  });

  it('takes Esc for no start: a browser allows no sound after it', () => {
    localStorage.setItem(KEY, 'on');
    show();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(made).toHaveLength(0);
  });

  it('wakes audio that a phone call stopped with the next click', async () => {
    show();
    fireEvent.click(button());
    await loaded();
    if (made[0]) made[0].state = 'suspended';
    fireEvent.pointerUp(window);
    expect(made[0]?.state).toBe('running');
  });

  it('goes back to off and says so when its code does not load, but remembers the choice', async () => {
    vi.useFakeTimers();
    load = () => Promise.reject(new Error('offline'));
    show();
    expect(status()).toBe('');
    fireEvent.click(button());
    await loaded();
    expect(pressed()).toBe('false');
    expect(status()).toBe("Sound isn't available right now");
    expect(localStorage.getItem(KEY)).toBe('on');
    expect(made[0]?.state).toBe('closed');
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(status()).toBe('');
  });

  it('says it over the row, which stays at the bottom everywhere (#359)', async () => {
    load = () => Promise.reject(new Error('offline'));
    render(<SoundButton read={read} load={() => load()} />);
    fireEvent.click(button());
    await loaded();
    expect(screen.getByRole('status').className.split(' ')).toEqual(
      expect.arrayContaining(['absolute', 'bottom-full']),
    );
  });

  it('does the same when the audio or its code throws', async () => {
    startSound.mockImplementationOnce(() => {
      throw new Error('no');
    });
    show();
    fireEvent.click(button());
    await loaded();
    expect(pressed()).toBe('false');
    vi.stubGlobal('AudioContext', function broken() {
      throw new Error('no audio device');
    });
    fireEvent.click(button());
    expect(pressed()).toBe('false');
    expect(status()).toBe("Sound isn't available right now");
  });

  it('works for the visit when nothing can be stored', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    show();
    expect(pressed()).toBe('false');
    fireEvent.click(button());
    await loaded();
    expect(pressed()).toBe('true');
    expect(startSound).toHaveBeenCalledOnce();
  });

  it('is not there in a browser without Web Audio', () => {
    vi.stubGlobal('AudioContext', undefined);
    show();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('is silent once the scene goes', async () => {
    const { unmount } = show();
    fireEvent.click(button());
    await loaded();
    unmount();
    expect(sound.stop).toHaveBeenCalledOnce();
  });

  it('lets go of the focus after a mouse, and keeps it for the keyboard', () => {
    show();
    button().focus();
    fireEvent.click(button(), { detail: 1 });
    expect(document.activeElement).toBe(document.body);
    button().focus();
    fireEvent.click(button(), { detail: 0 });
    expect(document.activeElement).toBe(button());
  });
});
