import { useCallback, useEffect, useRef, useState } from 'react';

import type { Harbor } from '@/lib/scene/sound';

import { letGo, SCENE_BUTTON } from './scene-button';

import type { Sound } from './sound';

/** What's remembered: `on`, or nothing. */
const KEY = 'roarceus.sound.v1';
/** How long the line stays that says why it's off again, in ms. */
const SAID = 8000;

function remembered(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}
function remember(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, 'on');
    else localStorage.removeItem(KEY);
  } catch {
    // Not stored: it's on for this visit.
  }
}

interface Audio {
  context: AudioContext;
  /** Once its code is there. */
  sound?: Sound;
}

interface Props {
  /** How the harbor is now, or nothing while none is drawn. */
  read: () => Harbor | undefined;
  /** The buttons are at the scene's top, which phones do at my booth. */
  atTop?: boolean;
  /** The code that plays it, a chunk of its own. */
  load?: () => Promise<{ startSound: (context: AudioContext, read: Props['read']) => Sound }>;
}

/**
 * The harbor's sound, on and off (stage-8 #350): off until a visitor asks for it. A browser plays nothing before a click or a
 * key, so for whoever left it on it starts with their first one, anywhere on the page. Safari wants the audio started in the
 * event itself, so that never waits for the code.
 */
export function SoundButton({ read, atTop = false, load = () => import('./sound') }: Props) {
  const [on, setOn] = useState(remembered);
  const [failed, setFailed] = useState(false);
  const audioRef = useRef<Audio>(undefined);
  const loadRef = useRef(load);

  const stop = useCallback(() => {
    const { context, sound } = audioRef.current ?? {};
    audioRef.current = undefined;
    // It closes the audio itself, once it has faded.
    if (sound) sound.stop();
    else void context?.close();
  }, []);
  const start = useCallback(() => {
    if (audioRef.current) {
      // Something else took the audio meanwhile, as a phone call does.
      if (audioRef.current.context.state !== 'running') void audioRef.current.context.resume();
      return;
    }
    const fail = () => {
      stop();
      setOn(false);
      setFailed(true);
    };
    try {
      const context = new AudioContext();
      const mine: Audio = { context };
      audioRef.current = mine;
      void context.resume();
      loadRef
        .current()
        .then(({ startSound }) => {
          // Off again by now, or the scene is gone.
          if (audioRef.current === mine) mine.sound = startSound(context, read);
        })
        .catch(() => {
          if (audioRef.current === mine) fail();
        });
    } catch {
      fail();
    }
  }, [read, stop]);

  useEffect(() => {
    if (!on) return;
    const wake = (event: Event) => {
      if (!(event instanceof KeyboardEvent && event.key === 'Escape')) start();
    };
    const events = new AbortController();
    for (const type of ['pointerup', 'click', 'keydown'])
      window.addEventListener(type, wake, { signal: events.signal, capture: true });
    return () => {
      events.abort();
    };
  }, [on, start]);
  useEffect(() => stop, [stop]);
  useEffect(() => {
    if (!failed) return;
    const timer = setTimeout(() => {
      setFailed(false);
    }, SAID);
    return () => {
      clearTimeout(timer);
    };
  }, [failed]);
  useEffect(() => {
    const hook = window.__scene3d;
    if (!hook) return;
    hook.sound = () => ({
      audio: audioRef.current?.context.state,
      playing: audioRef.current?.sound?.playing() ?? [],
    });
    return () => {
      delete hook.sound;
    };
  }, []);

  if (typeof AudioContext === 'undefined') return null;
  return (
    <>
      <button
        type="button"
        aria-label="Sound"
        aria-pressed={on}
        title="Sound"
        data-cursor={on ? 'shut' : 'open'}
        onClick={(event) => {
          letGo(event);
          setOn(!on);
          setFailed(false);
          remember(!on);
          if (on) stop();
          else start();
        }}
        className={`relative justify-center ${SCENE_BUTTON}`}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-4.5 fill-none stroke-current stroke-2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />
          <path d={on ? 'M15.5 9a4.2 4.2 0 0 1 0 6M18.3 6.3a8 8 0 0 1 0 11.4' : 'm16 9.5 5 5m0-5-5 5'} />
        </svg>
      </button>
      <p
        role="status"
        className={
          failed
            ? `pointer-events-none absolute right-0 bottom-full my-2 ${atTop ? 'phone:top-full phone:bottom-auto' : ''} rounded-md border border-border-strong bg-(--card) px-3 py-2 font-sans text-[0.8125rem] text-text`
            : 'sr-only'
        }
      >
        {failed ? "Sound isn't available right now" : ''}
      </p>
    </>
  );
}
