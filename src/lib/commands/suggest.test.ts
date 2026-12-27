import { describe, expect, it } from 'vitest';

import { commandChips } from '@/config/chips';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { withGame } from '@/lib/game/overlay';

import { completions } from './complete';
import { ctx, SNAPSHOT } from './fixtures';
import { suggest } from './suggest';

import type { CommandContext } from './types';

const FAILED = '--field-selector=status.phase=Failed';
const texts = (input: string, c: CommandContext = ctx()) => suggest(input, c).map(({ text }) => text);
const lines = (input: string, c: CommandContext = ctx()) => suggest(input, c).map(({ line }) => line);

const withProjects = (...slugs: string[]): CommandContext => {
  const [first] = SNAPSHOT.projects;
  if (!first) throw new Error('the fixture has no projects');
  const snapshot: ClusterSnapshot = {
    ...SNAPSHOT,
    projects: slugs.map((slug) => ({ ...first, slug })),
  };
  return ctx({ snapshot });
};

describe('suggest', () => {
  it('has nothing for an empty line', () => {
    expect(suggest('', ctx())).toEqual([]);
    expect(suggest('   ', ctx())).toEqual([]);
  });

  describe('whole commands', () => {
    it('have a plain name each', () => {
      expect(suggest('sc', ctx())[0]).toEqual({
        text: 'kubectl scale',
        name: 'Change how many copies run',
        line: 'kubectl scale',
      });
    });

    it('are found by any word in them, or in their plain name', () => {
      expect(texts('skills')[0]).toBe('kubectl top skills');
      expect(texts('copies')[0]).toBe('kubectl scale');
      expect(texts('RESTART')[0]).toBe('kubectl rollout restart');
    });

    it('put what starts with the letters first, then a word that does, then the rest', () => {
      const found = texts('de');
      const starts = found.findIndex((text) => !text.startsWith('kubectl de'));
      expect(starts).toBeGreaterThan(0);
      expect(found.slice(starts).some((text) => text.startsWith('kubectl de'))).toBe(false);
      expect(found.indexOf('kubectl get deployments')).toBeGreaterThanOrEqual(starts);
    });

    it.each(['k', 'ku', 'kubectl', 'kubectl ', 'k '])('are all there for %j', (input) => {
      expect(texts(input).slice(0, 4)).toEqual([
        'kubectl cluster-info',
        'kubectl get nodes',
        'kubectl get pods',
        'kubectl top skills',
      ]);
    });

    it('keep the program as it was typed', () => {
      expect(lines('k sc')[0]).toBe('k scale');
      expect(lines('kubectl sc')[0]).toBe('kubectl scale');
      expect(lines('cle')[0]).toBe('clear');
      expect(lines('k cle')[0]).toBe('k clear');
    });

    it('go away once the line is one of them, with nothing else to say', () => {
      expect(suggest('kubectl top skills', ctx())).toEqual([]);
      expect(suggest('help', ctx())).toEqual([]);
    });

    it('use the words on the buttons', () => {
      for (const { label, command } of commandChips().filter(({ group }) => group === 'section')) {
        const short = command.replace(' -n projects', '');
        expect(suggest(short.slice(0, -1), ctx()).find(({ text }) => text === `kubectl ${short}`)?.name).toBe(
          label,
        );
      }
    });

    it('leave out nothing Tab knows: every verb, every type after get and describe', () => {
      const inside = ctx({ pod: 'asktrace' });
      const known = [...texts('kubectl ', inside), ...texts('kubectl ')];
      const tab = ['kubectl ', 'kubectl get ', 'kubectl describe ', 'kubectl delete '].flatMap((line) =>
        completions(line, inside),
      );
      expect(tab.filter((line) => !known.some((text) => `kubectl ${text}`.includes(line)))).toEqual([]);
    });

    it('offer exit and decode only inside a pod', () => {
      expect(texts('exi')).toEqual([]);
      expect(texts('exi', ctx({ pod: 'asktrace' }))).toEqual(['kubectl exit']);
      expect(texts('decod', ctx({ pod: 'asktrace' }))).toEqual(['kubectl decode']);
    });
  });

  describe('names', () => {
    it('are found by letters anywhere in them, one word at a time', () => {
      const c = withProjects('asktrace', 'oct-data-api', 'oct-imaging-dashboard');
      expect(suggest('k scale oct', c)).toEqual([
        { text: 'deploy/oct-data-api', line: 'k scale deploy/oct-data-api' },
        { text: 'deploy/oct-imaging-dashboard', line: 'k scale deploy/oct-imaging-dashboard' },
      ]);
    });

    it('put a name that starts with the letters before one that has them inside', () => {
      const c = withProjects('meeting-notes', 'notes');
      expect(texts('k describe pod notes ', c)).toEqual([]);
      expect(texts('k describe pod note', c)).toEqual(['notes', 'meeting-notes']);
      // The part after the slash counts as the name.
      expect(texts('k scale note', c)).toEqual(['deploy/notes', 'deploy/meeting-notes']);
    });

    it('keep the order of my projects, featured ones first', () => {
      const c = withProjects('safehaven', 'asktrace', 'aws-iaas');
      expect(texts('k describe pod ', c)).toEqual(['safehaven', 'asktrace', 'aws-iaas']);
    });

    it('for scale are only what can scale, then the counts', () => {
      expect(texts('k scale ')).toEqual(['deploy/asktrace', 'deploy/deployment-gating-bot']);
      expect(texts('k scale deploy/asktrace ')).toEqual([1, 2, 3, 4].map((n) => `--replicas=${String(n)}`));
      expect(texts('k scale deploy/asktrace 3')).toEqual(['--replicas=3']);
      expect(texts('k scale deploy/asktrace --replicas=3 ')).toEqual([]);
    });

    it('come before a flag', () => {
      expect(texts('k delete pod ').at(-1)).toBe('--field-selector=status.phase=Failed');
    });

    it('put a skill of two words in quotes, so it stays one', () => {
      const [first] = SNAPSHOT.projects;
      if (!first) throw new Error('the fixture has no projects');
      const c = ctx({ snapshot: { ...SNAPSHOT, projects: [{ ...first, tech: ['GitHub Actions'] }] } });
      expect(lines('k get pods -l ', c)).toEqual(['k get pods -l "skill=GitHub Actions"']);
    });

    it('show for a command that needs one before the space after it', () => {
      expect(lines('k scale')).toEqual(['k scale deploy/asktrace', 'k scale deploy/deployment-gating-bot']);
      expect(texts('k rollout restart')).toContain('deploy/asktrace');
      expect(texts('k describe pod')).toContain('asktrace');
      expect(texts('k decode', ctx({ pod: 'asktrace' }))).toEqual(['asktrace']);
    });

    it('are never hidden by a whole command that starts the same', () => {
      expect(texts('k delete po ')).toEqual(texts('k delete pod '));
      expect(texts('k describe svc ')).toEqual(['asktrace', 'deployment-gating-bot', 'sohan']);
      expect(texts('k describe svc s')).toEqual(['sohan', 'asktrace']);
    });

    it('leave out what the command refuses', () => {
      const cordoned = {
        ...SNAPSHOT,
        nodes: SNAPSHOT.nodes.map((node) => ({ ...node, cordoned: node.name === 'mastercontrol' })),
      };
      const c = ctx({ snapshot: withGame(cordoned, { pods: {}, replicas: { asktrace: 2 } }) });
      expect(texts('k delete pod ', c)).toEqual(['asktrace', 'asktrace-r2', FAILED]);
      // Copies share the original's insides, and a project off the map has no container.
      expect(texts('k exec -it ', c)).toEqual(['asktrace', 'deployment-gating-bot']);
      expect(texts('k describe svc soh', ctx({ pod: 'asktrace' }))).toEqual([]);
      expect(texts('booth', ctx({ pod: 'asktrace' }))).toEqual([]);
    });

    it('match a skill of two words, with quotes or without', () => {
      const [first] = SNAPSHOT.projects;
      if (!first) throw new Error('the fixture has no projects');
      const c = ctx({ snapshot: { ...SNAPSHOT, projects: [{ ...first, tech: ['GitHub Actions', 'Go'] }] } });
      const found = ['k get pods -l "skill=GitHub Actions"'];
      for (const typed of ['github a', '"github a', '"skill=gith', "'skill=github a", 'skill=github'])
        expect(lines(`k get pods -l ${typed}`, c), typed).toEqual(found);
      expect(suggest('k get pods -l "skill=GitHub Actions" ', c)).toEqual([]);
      expect(suggest('k get pods -l skill=go ', c)).toEqual([]);
    });

    it('have the copies a pod runs, and what is inside the pod you are in', () => {
      const game = withGame(SNAPSHOT, { pods: {}, replicas: { asktrace: 2 } });
      expect(texts('k delete pod ask', ctx({ snapshot: game }))).toEqual(['asktrace', 'asktrace-r2']);
      expect(texts('k get cm ', ctx({ pod: 'asktrace' }))).toEqual(['asktrace-config']);
    });

    it('are none before the data is there, or for a word that is in no name', () => {
      expect(suggest('k scale ', ctx({ snapshot: undefined }))).toEqual([]);
      expect(suggest('k scale zzz', ctx())).toEqual([]);
      expect(suggest('nope x', ctx())).toEqual([]);
    });
  });
});
