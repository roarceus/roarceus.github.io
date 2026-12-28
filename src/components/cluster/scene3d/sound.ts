import {
  createEars,
  liftOf,
  SHOTS,
  type Harbor,
  type Levels,
  type Place,
  type Shot,
} from '@/lib/scene/sound';

import { harborSounds } from './sound-harbor';
import { createSoundKit } from './sound-kit';
import { startMusic } from './sound-music';

/**
 * The harbor's sound (stage-8 #350), a lazy chunk that only turning the sound on loads. `lib/scene/sound.ts` says what plays
 * when; this plays it. It asks for the harbor itself, several times a second, so a scene that draws nothing (motion is off,
 * or a slow computer) is still heard, and drawing never waits for it.
 */

/** Between two looks at the harbor, in ms. */
const LOOK = 50;
/** How loud all of it is, the harbor, and the music: as I set them on the listening page. */
const LEVEL = { all: 1.7, world: 0.35, music: 0.9 };
/** Open air: no filter that anyone hears. */
const OPEN = { wall: 18_000, thick: 18_000, thin: 20 };
/** Steel walls around everything, and a small radio for the music alone. */
const PLACES: Record<Place, typeof OPEN> = {
  harbor: OPEN,
  room: { ...OPEN, wall: 330, thick: 420 },
  booth: { ...OPEN, thick: 2700, thin: 520 },
};
/** The music in the storm: how dull it gets, and how quiet. */
const SUNK = { tone: 260, level: 0.25 };
/** Seconds for what stops by itself to fade, for what's cut short, and for a tab that hides. */
const FADE = { soft: 1.2, short: 0.3, hidden: 0.6 };
/** The echo of something cut short is gone for this long, in seconds. */
const ECHO = 3.2;

export interface Sound {
  /** For good: the audio closes once it has faded. */
  stop: () => void;
  /** What's heard now, for e2e. */
  playing: () => string[];
}

/** One thing that plays: `end` is when it's over, in ms of the audio's own time. */
interface Playing {
  sound: string;
  end: number;
  stop: (fade: number) => void;
  set?: ((a: number, b: number) => void) | undefined;
  step?: () => void;
}

export function startSound(ctx: AudioContext, read: () => Harbor | undefined): Sound {
  const kit = createSoundKit(ctx);
  const { gain, filter } = kit;
  const ease = (param: AudioParam, to: number, seconds: number) => {
    param.cancelScheduledValues(ctx.currentTime);
    param.setTargetAtTime(to, ctx.currentTime, seconds / 4);
  };

  // So the sum never clips.
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -9;
  limit.ratio.value = 12;
  limit.attack.value = 0.004;
  limit.release.value = 0.25;
  limit.connect(ctx.destination);
  const all = gain(LEVEL.all, limit);
  const wall = filter('lowpass', OPEN.wall, 0.4, all);
  const thick = filter('lowpass', OPEN.thick, 0.4, all);
  const thin = filter('highpass', OPEN.thin, 0.5, thick);
  const sunk = gain(1, gain(LEVEL.music, thin));
  /** A way out with its own echo, and nothing too low for any speaker. */
  const group = (to: AudioNode) => {
    const out = filter('highpass', 32, 0.5, to);
    const echo = gain(1, out);
    return { out, echo, room: kit.echo(echo) };
  };
  const ways = {
    world: group(gain(LEVEL.world, wall)),
    cue: group(all),
    music: group(sunk),
  };
  const { shots, loops } = harborSounds(kit);
  const dB = (trim: number) => 10 ** (trim / 20);

  const ears = createEars();
  const now = () => ctx.currentTime * 1000;
  let playing: (Playing & { id?: string | undefined })[] = [];
  const levels: Levels = { speed: 0, boost: 0, storm: 0, hush: 0, breeze: 0 };
  let place: Place = 'harbor';

  const follow = ({ sound, set }: Playing) => {
    if (sound === 'engine') set?.(levels.speed, levels.boost);
    if (sound === 'storm') set?.(levels.storm, 0);
    if (sound === 'wind') set?.(levels.breeze, 0);
  };
  const settle = () => {
    const to = PLACES[place];
    ease(wall.frequency, to.wall, 2);
    ease(thin.frequency, to.thin, 1.6);
    ease(thick.frequency, Math.min(to.thick, OPEN.thick * (SUNK.tone / OPEN.thick) ** levels.hush), 1.6);
    ease(sunk.gain, 1 - (1 - SUNK.level) * levels.hush, 1.6);
  };
  const shot = (sound: Shot | 'crane', id: string | undefined) => {
    const { trim, way, play } = shots[sound];
    const { out, echo, room } = ways[way];
    const own = kit.way(dB(trim), out, room);
    play(ctx.currentTime + 0.04, own, id);
    playing.push({
      sound,
      id,
      end: now() + (sound === 'crane' ? liftOf(id).ms : SHOTS[sound]),
      stop: (fade) => {
        ease(own.gain, 0, fade);
        // What already echoes goes with it, and the next sound has its echo again.
        ease(echo.gain, 0, fade);
        echo.gain.setTargetAtTime(1, ctx.currentTime + ECHO, 0.1);
      },
    });
  };
  const loop = (sound: 'music' | keyof typeof loops) => {
    if (sound === 'music') {
      const { out, room } = ways.music;
      playing.push({ sound, end: Infinity, ...startMusic(kit, kit.way(dB(-9), out, room)) });
      return;
    }
    const { trim, way, start } = loops[sound];
    const one = { sound, end: Infinity, ...start(gain(dB(trim), ways[way].out)) };
    follow(one);
    playing.push(one);
  };

  const listen = () => {
    const harbor = read();
    if (!harbor || ctx.state !== 'running' || document.hidden) return;
    playing = playing.filter(({ end }) => end > now());
    const black = harbor.signal?.phase === 'lost';
    const cues = ears.hear(now(), harbor);
    for (const cue of cues) {
      if (cue.do === 'set') levels[cue.what] = cue.to;
      else if (cue.do === 'place') place = cue.place;
      else if (cue.do === 'stop') {
        const { sound, id } = cue;
        const gone = playing.filter((one) => one.sound === sound && one.id === id);
        playing = playing.filter((one) => !gone.includes(one));
        // The rescue's music waits for silence; anything else may take its time, unless it was cut short.
        for (const { end, stop } of gone) stop(black || end !== Infinity ? FADE.short : FADE.soft);
      } else if (cue.sound in SHOTS || cue.sound === 'crane') shot(cue.sound as Shot | 'crane', cue.id);
      else loop(cue.sound as keyof typeof loops);
    }
    if (cues.some((cue) => cue.do === 'set' || cue.do === 'place')) {
      settle();
      playing.forEach(follow);
    }
    for (const { step } of playing) step?.();
  };
  const timer = setInterval(listen, LOOK);

  let rest: ReturnType<typeof setTimeout> | undefined;
  const onVisibility = () => {
    clearTimeout(rest);
    ease(all.gain, document.hidden ? 0 : LEVEL.all, FADE.hidden);
    if (document.hidden) rest = setTimeout(() => void ctx.suspend(), FADE.hidden * 1000);
    else void ctx.resume();
  };
  document.addEventListener('visibilitychange', onVisibility);

  return {
    playing: () => playing.map(({ sound }) => sound),
    stop: () => {
      clearInterval(timer);
      clearTimeout(rest);
      document.removeEventListener('visibilitychange', onVisibility);
      playing = [];
      ease(all.gain, 0, FADE.short);
      setTimeout(() => void ctx.close(), FADE.short * 1000);
    },
  };
}
