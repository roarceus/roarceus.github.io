import { describe, expect, it } from 'vitest';

import { bargePath, cranePath, PARKED, type CraneKey } from './crane';
import { LIFT_MS } from './lift';
import { ENDINGS, SECONDS, type SignalState } from './signal';
import { createEars, liftOf, SHOTS, type Cue, type Harbor } from './sound';

/** Between two looks at the harbor. */
const LOOK = 50;
const CLEAR: SignalState = { phase: 'clear', left: SECONDS, homeward: false, time: 0, ending: undefined };

const bay = ({ whale = false, seals = false, dolphins = false, gust = 0 } = {}): Harbor['bay'] => ({
  animals: {
    whale: { up: () => whale, spine: [{ x: whale ? 3 : -9, y: 0, a: 0 }] },
    seals: { all: [{ state: 'rest' }, { state: seals ? 'slide' : 'rest' }] },
    dolphins: { all: [{ seen: dolphins }] },
  },
  air: { gust: () => gust },
});

const REST: Harbor = {
  helm: false,
  docking: false,
  docks: 0,
  at: [0, 0, 0],
  boost: false,
  lifts: [],
  bay: bay(),
  signal: undefined,
  room: false,
  booth: false,
  note: false,
  badges: 0,
  failing: 0,
  still: false,
};

function setup(first: Partial<Harbor> = {}) {
  const ears = createEars();
  let now = 1000;
  let harbor = { ...REST, ...first };
  const levels: Record<string, number> = {};
  /** What plays, as whoever hears the cues knows it: loops, and one-time sounds until they're stopped. */
  const loops = new Set<string>();
  let place = 'harbor';
  const take = (cues: Cue[]) => {
    for (const cue of cues) {
      if (cue.do === 'set') levels[cue.what] = cue.to;
      else if (cue.do === 'place') place = cue.place;
      else if (cue.do === 'play') loops.add(cue.sound);
      else loops.delete(cue.sound);
    }
    return cues.flatMap((cue) => ('sound' in cue ? [`${cue.do} ${cue.sound}`] : []));
  };
  /** Changes the harbor and goes on for this long; what started and stopped. */
  const go = (change: Partial<Harbor> = {}, ms = LOOK) => {
    harbor = { ...harbor, ...change };
    const heard: string[] = [];
    for (let time = 0; time < ms; time += LOOK) {
      now += LOOK;
      heard.push(...take(ears.hear(now, harbor)));
    }
    return heard;
  };
  /** An ending's phase, second by second. */
  const signal = (state: Partial<SignalState>, seconds = 0) => {
    const heard: string[] = [];
    const from = state.time ?? 0;
    for (let time = from; time <= from + seconds; time += LOOK / 1000)
      heard.push(...go({ signal: { ...CLEAR, ...state, time } }));
    return heard;
  };
  const begun = take(ears.hear(now, harbor));
  return { go, signal, begun, levels, loops, place: () => place };
}

describe('the boom as a pod breaks (#367)', () => {
  it('comes with each one that breaks, motion or not, and never as one heals', () => {
    for (const still of [false, true]) {
      const { go } = setup({ still });
      expect(go({ failing: 1 })).toEqual(['play crash']);
      expect(go({}, SHOTS.crash)).toEqual([]);
      expect(go({ failing: 2 })).toEqual(['play crash']);
      expect(go({ failing: 0 }, SHOTS.crash)).toEqual([]);
    }
  });

  it('does not come for what was broken before the sound was on', () => {
    expect(setup({ failing: 2 }).begun).not.toContain('play crash');
  });
});

describe('the wind as a breeze passes (#371)', () => {
  it('swells with the gust and dies down to nothing after it, with no other sound', () => {
    const { go, levels, loops } = setup();
    expect(go({ bay: bay({ gust: 0.6 }) })).toEqual([]);
    expect(levels.breeze).toBe(0.6);
    go({ bay: bay({ gust: 1 }) });
    expect(levels.breeze).toBe(1);
    go({ bay: bay({ gust: 0 }) });
    expect(levels.breeze).toBe(0);
    expect(loops).toContain('wind');
  });

  it('stays as it is with no breeze to be seen: inside a container, or before the clouds are there', () => {
    const { go, levels } = setup();
    go({ bay: undefined });
    go({ bay: {} });
    go({ bay: bay({ gust: 1 }), room: true });
    expect(levels.breeze ?? 0).toBe(0);
  });
});

describe('the harbor at rest', () => {
  it('has the sea, the wind, and the music, each started once', () => {
    const { begun, go } = setup();
    expect(begun).toEqual(['play sea', 'play wind', 'play music']);
    expect(go({}, 3000)).toEqual([]);
  });

  it('says nothing of what was already so when the sound came on', () => {
    const { begun } = setup({
      docks: 3,
      badges: 4,
      note: true,
      lifts: ['in:asktrace'],
      bay: bay({ whale: true, seals: true, dolphins: true }),
    });
    expect(begun).toEqual(['play sea', 'play wind', 'play music']);
  });

  it('has an engine but no horn when the sound comes on at the helm', () => {
    expect(setup({ helm: true }).begun).toEqual(['play sea', 'play wind', 'play music', 'play engine']);
  });

  it('muffles inside a container, and has a radio at the booth', () => {
    const { go, place } = setup();
    go({ room: true });
    expect(place()).toBe('room');
    go({ room: false, booth: true });
    expect(place()).toBe('booth');
    go({ booth: false });
    expect(place()).toBe('harbor');
  });
});

describe('the ship', () => {
  it('sounds a long blast at the helm, then its engine, and only stops that when it is left', () => {
    const { go } = setup();
    expect(go({ helm: true })).toEqual(['play horn']);
    expect(go({}, 2000)).toEqual(['play engine']);
    expect(go({ helm: false })).toEqual(['stop engine']);
  });

  it('starts no engine for a helm left during the blast', () => {
    const { go } = setup();
    go({ helm: true });
    go({ helm: false });
    expect(go({}, 3000)).toEqual([]);
  });

  it('follows the speed and the boost', () => {
    const { go, levels } = setup({ helm: true });
    let x = 0;
    for (let i = 0; i < 60; i++) go({ at: [(x += 22 * (LOOK / 1000)), 0, 0] });
    expect(levels.speed).toBeCloseTo(1, 1);
    go({ boost: true });
    expect(levels.boost).toBe(1);
    go({ boost: false }, 3000);
    expect(levels).toMatchObject({ speed: expect.closeTo(0, 1) as number, boost: 0 });
  });

  it('has no horn with a boost', () => {
    expect(setup({ helm: true }).go({ boost: true }, 500)).toEqual([]);
  });

  it('sounds a short blast on Dock, and a thud once it lies there', () => {
    const { go } = setup({ helm: true });
    expect(go({ docking: true }, 3000)).toEqual(['play blast']);
    expect(go({ docking: false, helm: false, docks: 1 })).toEqual(['play thud', 'stop engine']);
  });

  it('has no thud when the visitor takes the ship back, or leaves the helm', () => {
    const { go } = setup({ helm: true });
    go({ docking: true }, 1000);
    expect(go({ docking: false }, 1000)).toEqual([]);
    go({ docking: true }, 1000);
    expect(go({ docking: false, helm: false }, 3000)).toEqual(['stop engine']);
  });

  it('with motion off, where it docks at once, still has its horn, but nothing that hits the pier', () => {
    const { go } = setup({ helm: true, still: true });
    expect(go({ helm: false, docks: 1 })).toEqual(['play blast', 'stop engine']);
  });

  it('takes a rebuilt scene, which counts from none again, for no dock', () => {
    expect(setup({ docks: 2 }).go({ docks: 0 })).toEqual([]);
  });
});

describe('the cranes', () => {
  it('sound with each lift, two at most', () => {
    const { go } = setup();
    expect(go({ lifts: ['in:a', 'out:b', 'in:c', 'in:d'] }, 1000)).toEqual(['play crane', 'play crane']);
  });

  it('have room for another once one is done, but never start late', () => {
    const { go } = setup();
    go({ lifts: ['in:a', 'in:b', 'barge:c'] }, LIFT_MS.in);
    expect(go({ lifts: ['barge:c'] }, 500)).toEqual([]);
    expect(go({ lifts: ['barge:c', 'in:d'] })).toEqual(['play crane']);
  });

  it('stop with a lift that is cut short, and not with one that ends', () => {
    const { go } = setup();
    go({ lifts: ['barge:a'] }, 1000);
    expect(go({ lifts: [] })).toEqual(['stop crane']);
    go({ lifts: ['out:b'] }, LIFT_MS.out);
    expect(go({ lifts: [] }, 500)).toEqual([]);
  });

  it('name the lift, so its own times count', () => {
    const cues = (() => {
      const ears = createEars();
      ears.hear(0, REST);
      return ears.hear(LOOK, { ...REST, lifts: ['barge:a'] });
    })();
    expect(cues).toEqual([{ do: 'play', sound: 'crane', id: 'barge:a' }]);
  });
});

describe('a lift', () => {
  it.each([
    ['in:a', cranePath('in', PARKED, PARKED, PARKED)],
    ['out:a', cranePath('out', PARKED, PARKED, PARKED)],
    ['barge:a', bargePath(PARKED, { ...PARKED, turn: 0 }, PARKED)],
  ] as [string, CraneKey[]][])('takes and lets go of its container when the crane does: %s', (id, path) => {
    const starts = path.map((_, i) => path.slice(0, i).reduce((sum, { ms }) => sum + ms, 0) / 1000);
    const first = path.findIndex(({ carrying }) => carrying);
    const last = path.findLastIndex(({ carrying }) => carrying);
    // Going out it's gone at the pier as soon as it gets there.
    const drop = id.startsWith('out') ? starts[last] : starts[last + 1];
    expect(liftOf(id).grip).toBeCloseTo(starts[first] ?? NaN);
    expect(liftOf(id).drop).toBeCloseTo(drop ?? NaN);
  });
});

describe('the animals', () => {
  it('are heard when they come, once a visit', () => {
    const { go } = setup();
    expect(go({ bay: bay({ whale: true }) }, 9000)).toEqual(['play whale']);
    expect(go({ bay: bay({ seals: true }) }, 9000)).toEqual(['play seals']);
    expect(go({ bay: bay() }, 9000)).toEqual([]);
  });

  it('have dolphins that dive and leap as one visit', () => {
    const { go } = setup();
    const heard = Array.from({ length: 8 }, () => [
      ...go({ bay: bay({ dolphins: true }) }, 900),
      ...go({ bay: bay() }, 900),
    ]).flat();
    expect(heard).toEqual(['play dolphins']);
    go({}, 20_000);
    expect(go({ bay: bay({ dolphins: true }) })).toEqual(['play dolphins']);
  });

  it('are silent once motion is off, in the middle of a sound too', () => {
    const { go, loops } = setup();
    go({}, 6000);
    go({ bay: bay({ whale: true, seals: true, dolphins: true }) });
    expect([...loops]).toEqual(expect.arrayContaining(['whale', 'seals', 'dolphins']));
    go({ still: true });
    expect([...loops]).toEqual(['sea', 'wind', 'music']);
    go({ bay: bay() }, 60_000);
    expect(go({ bay: bay({ whale: true }) }, 1000)).toEqual([]);
  });

  it('may not be there yet', () => {
    expect(setup({ bay: {} }).go({}, 1000)).toEqual([]);
  });
});

describe('the bottle and the badges', () => {
  it('sound when the message opens and a badge unlocks, with motion off too', () => {
    const { go } = setup({ still: true });
    expect(go({ note: true })).toEqual(['play bottle']);
    expect(go({ note: false })).toEqual([]);
    expect(go({ badges: 2 })).toEqual(['play badge']);
    expect(go({ badges: 0 }, 3000)).toEqual([]);
  });
});

describe('losing the connection', () => {
  const losing = (left: number, homeward = false) => ({ phase: 'losing', left, homeward }) as const;

  it('has a storm that rises with the countdown while the music sinks, and both go back with the ship', () => {
    const { signal, levels } = setup({ helm: true });
    expect(signal(losing(9))).toEqual(['play storm']);
    const early = levels.storm ?? 0;
    signal(losing(1));
    expect(levels.storm).toBeGreaterThan(early);
    expect(levels.storm).toBeCloseTo(0.9);
    expect(levels.hush).toBeCloseTo(0.9);
    signal(losing(6, true));
    expect(levels.storm).toBeCloseTo(0.4);
    expect(signal({})).toEqual(['stop storm']);
    expect(levels.hush).toBe(0);
  });

  it('keeps its storm when the helm is left, until the ship is back', () => {
    const { signal, go } = setup({ helm: true });
    signal(losing(5));
    expect(go({ helm: false }, 1000)).toEqual(['stop engine']);
  });

  it('is silent in the black, whatever just played', () => {
    const { signal, go, loops } = setup({ helm: true });
    signal(losing(0.1));
    go({ lifts: ['in:a'], note: true });
    signal({ phase: 'lost', left: 0, ending: 'beam' }, 2);
    expect([...loops]).toEqual([]);
    expect(go({ lifts: ['in:a', 'in:b'], badges: 1 }, 100)).toEqual([]);
  });

  const lose = (ending: 'beam' | 'ride' | 'cut') => {
    const all = setup({ helm: true, still: ending === 'cut' });
    all.signal(losing(0.1));
    const dark = all.signal({ phase: 'lost', left: 0, ending }, ENDINGS[ending].lost - 0.1);
    return { ...all, dark: dark.filter((cue) => cue.startsWith('play')) };
  };

  it("has the lighthouse's notes as its beam finds the ship, then the sea, and then the music", () => {
    const { dark, signal, go, loops } = lose('beam');
    expect(dark).toEqual(['play found']);
    expect(signal({ phase: 'beam', left: 0, ending: 'beam' }, ENDINGS.beam.back - 0.1)).toEqual([
      'play sea',
      'play wind',
    ]);
    signal({});
    go({}, 3000);
    expect([...loops]).toEqual(expect.arrayContaining(['sea', 'wind', 'music', 'engine']));
  });

  it("has the calf's call in the dark, then its tune, which plays out before the music comes back", () => {
    const { dark, signal, go, loops } = lose('ride');
    expect(dark).toEqual(['play call']);
    expect(signal({ phase: 'ride', left: 0, ending: 'ride' }, ENDINGS.ride.back - 0.1)).toEqual([
      'play ride',
      'play sea',
    ]);
    expect(signal({})).toEqual(['play wind', 'play engine']);
    go({}, 4000);
    expect(loops.has('music')).toBe(false);
    expect(go({}, 3000)).toEqual(['play music']);
  });

  it('is over at once when skipped, and so is what the rescue played', () => {
    const ride = lose('ride');
    ride.signal({ phase: 'ride', left: 0, ending: 'ride' }, 3);
    expect(ride.signal({})).toEqual(['stop ride', 'play wind', 'play music', 'play engine']);
    const dark = lose('beam');
    expect(dark.signal({})).toEqual(['stop found', 'play sea', 'play wind', 'play music', 'play engine']);
  });

  it("with motion off still has the lighthouse's notes once it is back", () => {
    const { dark, signal, go } = lose('cut');
    expect(dark).toEqual([]);
    expect(signal({})).toEqual(['play found', 'play sea', 'play wind', 'play engine']);
    expect(go({}, 7000)).toEqual(['play music']);
  });

  it('never blows the horn again for a helm that was only locked', () => {
    const { signal } = lose('beam');
    signal({ phase: 'beam', left: 0, ending: 'beam' }, 3.4);
    expect(signal({}, 2)).not.toContain('play horn');
  });

  it('has no storm inside a container', () => {
    const { signal, go } = setup();
    signal(losing(5));
    expect(go({ room: true })).toEqual(['stop storm']);
  });
});
