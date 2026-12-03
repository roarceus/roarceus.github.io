import { error, errorWithMatch } from './format';

import type { Command } from './types';

/** `kubectl top skills` (SPEC §7): the concept's 12 highest rated skills, as a `#` bar out of 10. */

const MAX_LEVEL = 5;
const TOP = 12;

const bar = (level: number): string =>
  `${'#'.repeat(level * 2).padEnd(MAX_LEVEL * 2, '.')} ${String(level)}/${String(MAX_LEVEL)}`;

/** Lists the pods that used it; a name with a space is quoted so it stays one selector. */
export const selectorRun = (name: string): string => {
  const selector = `skill=${name.toLowerCase()}`;
  return `kubectl get pods -l ${/\s/.test(selector) ? `"${selector}"` : selector}`;
};

export const top: Command = {
  verb: 'top',
  readOnly: true,
  needsData: true,
  run: (cmd, { snapshot }) => {
    const [resource] = cmd.args;
    if (resource === undefined)
      return error('error: you must specify a resource: skills', 'kubectl top skills');
    const lower = resource.toLowerCase();
    if (['nodes', 'node', 'no', 'pods', 'pod', 'po'].includes(lower)) {
      return error('error: Metrics API not available', 'kubectl top skills');
    }
    if (lower !== 'skills' && lower !== 'skill') {
      return errorWithMatch(
        `error: unknown command "${resource}" for "kubectl top"`,
        resource,
        ['skills'],
        () => 'kubectl top skills',
      );
    }
    return {
      kind: 'table',
      caption: cmd.raw,
      columns: [
        { key: 'skill', label: 'SKILL' },
        { key: 'level', label: 'LEVEL' },
      ],
      // Array sort is stable, so equal levels keep their content order.
      rows: snapshot.skills
        .flatMap(({ items }) => items)
        .flatMap(({ name, level }) => (level === undefined ? [] : [{ name, level }]))
        .sort((a, b) => b.level - a.level)
        .slice(0, TOP)
        .map(({ name, level }) => ({ skill: { text: name, run: selectorRun(name) }, level: bar(level) })),
    };
  },
  complete: (args) => (args.length <= 1 ? ['skills'] : []),
};
