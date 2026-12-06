import type { Command, Line, Part } from './types';

/**
 * `help`, `kubectl help`, `kubectl --help`, and bare `kubectl`: the concept's five lines (L476). The
 * commands in them that run today are links; placeholders (`<name>`) and commands still to come (`exec`
 * in #106, the Stage 6 games) stay text until they exist.
 */

const LINES: [string, Line['tone']?][] = [
  ['about | get nodes | get pods | top skills | get certificates'],
  ['get achievements | logs updates | describe node|pod <name>'],
  ['exec -it <pod> -- sh   step inside a pod', 'ok'],
  ['get pods -l skill=<name> | delete pod | scale | chaos start'],
  ['apply -f contact.yaml | clear'],
];

const RUNS = new Set([
  'about',
  'get nodes',
  'get pods',
  'top skills',
  'get certificates',
  'get achievements',
  'logs updates',
  'apply -f contact.yaml',
  'clear',
]);

const part = (segment: string): Part =>
  RUNS.has(segment) ? { text: segment, run: segment === 'clear' ? 'clear' : `kubectl ${segment}` } : segment;

function line(text: string, tone: Line['tone']): Line {
  const parts = text.split(/( \| )/).map(part);
  return tone === undefined ? { text, parts } : { text, parts, tone };
}

export const help: Command = {
  verb: 'help',
  readOnly: true,
  needsData: false,
  // Inside a pod, help keeps the terminal there (the concept's).
  run: (_, { pod }) => ({ kind: 'lines', lines: LINES.map(([text, tone]) => line(text, tone)), pod }),
  complete: () => [],
};
