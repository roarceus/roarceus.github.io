import { describe, expect, it } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';

import { BADGES, earned, exploredKeys, explored, parseProgress, seenKey, unlockLine } from './badges';

describe('BADGES (design §6.1)', () => {
  it('lists the four SPEC badges in table order, with their hints and once-only lines', () => {
    expect(BADGES).toEqual([
      { name: 'first-command', line: 'badge unlocked: first command', hint: 'run any command' },
      { name: 'all-nodes', line: 'badge unlocked: viewed all nodes', hint: 'describe every node' },
      { name: 'survived-chaos', hint: 'restart a deployment' },
      {
        name: 'easter-egg',
        line: 'badge unlocked: found an easter egg',
        hint: 'not every command is kubectl',
      },
    ]);
  });

  it('gives survived-chaos no line of its own: the restart prints the concept line every time', () => {
    expect(unlockLine('survived-chaos')).toBeUndefined();
    expect(unlockLine('first-command')).toEqual({ text: 'badge unlocked: first command', tone: 'warn' });
    expect(unlockLine('easter-egg')).toEqual({ text: 'badge unlocked: found an easter egg', tone: 'warn' });
  });
});

describe('exploredKeys (design §6.2)', () => {
  it('counts every node, original pod, certificate, achievement, plus updates and interior', () => {
    expect(exploredKeys(SNAPSHOT)).toEqual([
      'node/northeastern',
      'node/mastercontrol',
      'pod/asktrace',
      'pod/roarceus-github-io',
      'pod/deployment-gating-bot',
      ...SNAPSHOT.certifications.map(({ id }) => `certificate/${id}`),
      ...SNAPSHOT.achievements.map(({ id }) => `achievement/${id}`),
      'updates',
      'interior',
    ]);
  });

  it('leaves out game clones', () => {
    const [pod] = SNAPSHOT.projects;
    if (!pod) throw new Error('no pod');
    const scaled = {
      ...SNAPSHOT,
      projects: [...SNAPSHOT.projects, { ...pod, slug: 'asktrace-r2', cloneOf: 'asktrace' }],
    };
    expect(exploredKeys(scaled)).not.toContain('pod/asktrace-r2');
  });
});

describe('seenKey', () => {
  it('maps a detail view to its key', () => {
    expect(seenKey({ kind: 'node', name: 'northeastern' })).toBe('node/northeastern');
    expect(seenKey({ kind: 'pod', name: 'asktrace' })).toBe('pod/asktrace');
    expect(seenKey({ kind: 'certificate', name: 'cka' })).toBe('certificate/cka');
    expect(seenKey({ kind: 'achievement', name: 'hackathon-win' })).toBe('achievement/hackathon-win');
    expect(seenKey({ kind: 'updates' })).toBe('updates');
  });

  it('marks nothing for lists and other views', () => {
    for (const kind of [
      'projects',
      'experience',
      'skills',
      'certificates',
      'achievements',
      'badges',
    ] as const) {
      expect(seenKey({ kind })).toBeUndefined();
    }
    expect(seenKey({ kind: 'skill', name: 'go' })).toBeUndefined();
    expect(seenKey({ kind: 'component', name: 'etcd-control-plane' })).toBeUndefined();
    expect(seenKey({ kind: 'contact', name: 'hello' })).toBeUndefined();
    expect(seenKey(undefined)).toBeUndefined();
  });
});

describe('explored', () => {
  const total = exploredKeys(SNAPSHOT).length;

  it('is 0 with nothing seen and 100 with everything seen', () => {
    expect(explored(new Set(), SNAPSHOT)).toBe(0);
    expect(explored(new Set(exploredKeys(SNAPSHOT)), SNAPSHOT)).toBe(100);
  });

  it('rounds down', () => {
    const seen = new Set(exploredKeys(SNAPSHOT).slice(0, 1));
    expect(explored(seen, SNAPSHOT)).toBe(Math.floor(100 / total));
    const almost = new Set(exploredKeys(SNAPSHOT).slice(1));
    expect(explored(almost, SNAPSHOT)).toBe(Math.floor((100 * (total - 1)) / total));
    expect(explored(almost, SNAPSHOT)).toBeLessThan(100);
  });

  it('ignores keys that are not in the cluster', () => {
    expect(explored(new Set(['node/gone', 'pod/asktrace-r2', 'skills']), SNAPSHOT)).toBe(0);
  });
});

describe('parseProgress (design §6.3)', () => {
  it('reads badges and seen keys', () => {
    const raw = JSON.stringify({
      badges: ['first-command', 'all-nodes'],
      seen: ['node/northeastern', 'updates'],
    });
    expect(parseProgress(raw, SNAPSHOT)).toEqual({
      badges: ['first-command', 'all-nodes'],
      seen: ['node/northeastern', 'updates'],
    });
  });

  it('starts empty with nothing stored or bad JSON', () => {
    const empty = { badges: [], seen: [] };
    expect(parseProgress(null, SNAPSHOT)).toEqual(empty);
    expect(parseProgress('{not json', SNAPSHOT)).toEqual(empty);
    expect(parseProgress('null', SNAPSHOT)).toEqual(empty);
    expect(parseProgress('[1,2]', SNAPSHOT)).toEqual(empty);
    expect(parseProgress('{"badges": 5, "seen": "node/northeastern"}', SNAPSHOT)).toEqual(empty);
  });

  it('drops unknown badges, stale keys, non-strings, and repeats', () => {
    const raw = JSON.stringify({
      badges: ['first-command', 'speedrun', 7, 'first-command'],
      seen: ['node/northeastern', 'node/gone', 'pod/asktrace-r2', null, 'node/northeastern'],
      extra: true,
    });
    expect(parseProgress(raw, SNAPSHOT)).toEqual({ badges: ['first-command'], seen: ['node/northeastern'] });
  });
});

describe('earned (design §6.1 rules)', () => {
  const none = { badges: [], seen: [] };

  it('unlocks first-command on any run, once', () => {
    expect(earned(none, SNAPSHOT, {})).toEqual(['first-command']);
    expect(earned({ badges: ['first-command'], seen: [] }, SNAPSHOT, {})).toEqual([]);
  });

  it('unlocks all-nodes once every node is seen, cordoned ones included', () => {
    const held = { badges: ['first-command' as const], seen: ['node/northeastern'] };
    expect(earned(held, SNAPSHOT, {})).toEqual([]);
    const all = { ...held, seen: ['node/northeastern', 'node/mastercontrol'] };
    expect(earned(all, SNAPSHOT, {})).toEqual(['all-nodes']);
    expect(earned({ ...all, badges: ['first-command', 'all-nodes'] }, SNAPSHOT, {})).toEqual([]);
  });

  it('unlocks survived-chaos on a restart and easter-egg on an egg', () => {
    const held = { badges: ['first-command' as const], seen: [] };
    expect(earned(held, SNAPSHOT, { restart: true })).toEqual(['survived-chaos']);
    expect(earned(held, SNAPSHOT, { egg: true })).toEqual(['easter-egg']);
    expect(
      earned({ badges: ['first-command', 'survived-chaos'], seen: [] }, SNAPSHOT, { restart: true }),
    ).toEqual([]);
  });
});
